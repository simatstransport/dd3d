"""Image processing, luminance sculpting, and contour-flow field computation."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Dict

import cv2
import numpy as np

from .face_detection import FaceAnalysis


@dataclass
class PortraitFields:
    width: int
    height: int
    luminance: np.ndarray  # float32 [0..1], sculpted tonal value for typography brightness
    raw_gray: np.ndarray  # float32 [0..1]
    detail_map: np.ndarray  # float32 [0..1], high around eyes/lips/nose/edges -> smaller denser text
    importance_map: np.ndarray  # float32 [0..1], priority weight for region packing
    flow_angle: np.ndarray  # float32 radians [-pi/2, pi/2], tangent along facial contours
    edge_boost: np.ndarray  # float32 [0..1], crisp contour highlights


def compute_portrait_fields(
    image_bgr: np.ndarray,
    face: FaceAnalysis,
    target_size: tuple[int, int] | None = None,
) -> PortraitFields:
    """Compute sculpted luminance, detail, importance, and flow-angle fields."""
    if target_size is not None and (target_size[0] != face.width or target_size[1] != face.height):
        tw, th = target_size
        img = cv2.resize(image_bgr, (tw, th), interpolation=cv2.INTER_LANCZOS4)
        subj = cv2.resize(face.subject_mask, (tw, th), interpolation=cv2.INTER_LINEAR)
        rmasks = {
            k: cv2.resize(v, (tw, th), interpolation=cv2.INTER_LINEAR)
            for k, v in face.region_masks.items()
        }
    else:
        tw, th = face.width, face.height
        img = image_bgr
        subj = face.subject_mask
        rmasks = face.region_masks

    # Perceptual luminance
    lab = cv2.cvtColor(img, cv2.COLOR_BGR2LAB)
    l_ch = lab[:, :, 0].astype(np.float32) / 255.0
    raw_gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY).astype(np.float32) / 255.0

    # Local contrast enhancement (CLAHE) blended with natural studio lighting
    clahe = cv2.createCLAHE(clipLimit=2.2, tileGridSize=(12, 12))
    l_clahe = clahe.apply(lab[:, :, 0]).astype(np.float32) / 255.0
    lum = 0.58 * l_ch + 0.42 * l_clahe

    # Studio S-curve for dramatic chiaroscuro: preserve deep shadows & luminous highlights
    lum = np.clip((lum - 0.04) / 0.92, 0.0, 1.0)
    lum = np.power(lum, 0.88)

    # Zero out background completely outside subject silhouette
    subj_f = (subj.astype(np.float32) / 255.0)
    subj_soft = cv2.GaussianBlur(subj_f, (9, 9), 2.5)
    lum *= subj_soft

    # Boost key facial landmarks & gold chain highlights so features pop with clarity
    def _f(name: str) -> np.ndarray:
        return rmasks[name].astype(np.float32) / 255.0

    eyes_f = _f("eyes")
    irises_f = _f("irises")
    brows_f = _f("eyebrows")
    lips_f = _f("lips")
    nose_f = _f("nose")
    jaw_f = _f("jawline")
    chain_f = _f("chain")
    hair_f = _f("hair")
    collar_f = _f("collar")

    # Multi-scale edge / detail map via Scharr gradient + Laplacian
    gx = cv2.Scharr(raw_gray, cv2.CV_32F, 1, 0) / 16.0
    gy = cv2.Scharr(raw_gray, cv2.CV_32F, 0, 1) / 16.0
    grad_mag = np.sqrt(gx * gx + gy * gy)
    grad_norm = np.clip(grad_mag / (np.percentile(grad_mag, 98.5) + 1e-5), 0.0, 1.0)
    grad_smooth = cv2.GaussianBlur(grad_norm, (11, 11), 3.0)

    # High-detail zones force smaller, tightly packed typography
    detail_map = np.clip(
        0.45 * grad_smooth
        + 0.90 * eyes_f
        + 0.70 * brows_f
        + 0.75 * lips_f
        + 0.65 * nose_f
        + 0.50 * jaw_f
        + 0.85 * chain_f,
        0.0,
        1.0,
    )

    # Importance map controls placement density and luminance emphasis
    importance_map = np.clip(
        0.35 * subj_f
        + 0.65 * _f("face_oval")
        + 0.95 * eyes_f
        + 0.75 * brows_f
        + 0.80 * lips_f
        + 0.75 * nose_f
        + 0.60 * jaw_f
        + 0.55 * hair_f
        + 0.90 * chain_f
        + 0.15 * collar_f,
        0.0,
        1.0,
    )

    # Boost luminous edges (hair rim light, eye sclera, nose ridge, lip highlight, gold chain)
    edge_boost = np.clip(grad_norm * 0.8 + chain_f * 0.6, 0.0, 1.0)
    # Keep eye pupils/irises dark inside so the eyes have deep expressive contrast, while eyelids/sclera stay bright
    lum = np.clip(lum + 0.18 * edge_boost * subj_f + 0.22 * chain_f * raw_gray, 0.0, 1.0)
    lum = np.where(irises_f > 0.5, lum * 0.55, lum)

    # Structure tensor for smooth contour-following text orientation
    jxx = cv2.GaussianBlur(gx * gx, (31, 31), 9.0)
    jxy = cv2.GaussianBlur(gx * gy, (31, 31), 9.0)
    jyy = cv2.GaussianBlur(gy * gy, (31, 31), 9.0)

    # Dominant gradient direction -> tangent is perpendicular (+pi/2)
    grad_angle = 0.5 * np.arctan2(2.0 * jxy, jxx - jyy)
    tangent_angle = grad_angle + (np.pi / 2.0)

    # Wrap tangent angle to [-pi/2, pi/2] so text is always upright/readable (never upside-down)
    # Note: double-angle averaging keeps orientation smooth across pi/2 boundaries
    coherence = np.sqrt((jxx - jyy) ** 2 + 4.0 * jxy ** 2) / (jxx + jyy + 1e-5)
    c2 = np.cos(2.0 * tangent_angle) * coherence
    s2 = np.sin(2.0 * tangent_angle) * coherence
    c2_s = cv2.GaussianBlur(c2, (41, 41), 12.0)
    s2_s = cv2.GaussianBlur(s2, (41, 41), 12.0)
    flow_angle = 0.5 * np.arctan2(s2_s, c2_s)

    # Blend gently toward horizontal in flat regions & clamp max tilt for aesthetic readability (~ +/- 38 deg)
    weight = np.clip(np.sqrt(c2_s ** 2 + s2_s ** 2) * 1.6, 0.0, 1.0)
    flow_angle = flow_angle * weight
    flow_angle = np.clip(flow_angle, -0.68, 0.68)

    return PortraitFields(
        width=tw,
        height=th,
        luminance=lum.astype(np.float32),
        raw_gray=raw_gray.astype(np.float32),
        detail_map=detail_map.astype(np.float32),
        importance_map=importance_map.astype(np.float32),
        flow_angle=flow_angle.astype(np.float32),
        edge_boost=edge_boost.astype(np.float32),
    )


def save_diagnostic_mask(fields: PortraitFields, face: FaceAnalysis, out_path: str) -> None:
    """Save a crisp grayscale luminance + anatomical feature mask image."""
    tw, th = fields.width, fields.height
    vis = np.clip(fields.luminance * 255.0, 0, 255).astype(np.uint8)
    # Blend subtle anatomical contour lines so portrait_mask.png clearly shows facial structure
    contours_vis = np.zeros((th, tw), dtype=np.uint8)
    for k in ("eyes", "eyebrows", "nose", "lips", "jawline"):
        m = cv2.resize(face.region_masks[k], (tw, th), interpolation=cv2.INTER_LINEAR)
        edges = cv2.Canny(m, 80, 160)
        contours_vis = cv2.bitwise_or(contours_vis, edges)
    out = np.clip(vis.astype(np.int32) + (contours_vis.astype(np.int32) // 3), 0, 255).astype(np.uint8)
    cv2.imwrite(out_path, out)
