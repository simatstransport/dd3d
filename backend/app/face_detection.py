"""Facial landmark detection and anatomical region mask generation using MediaPipe and OpenCV."""

from __future__ import annotations

import os
from dataclasses import dataclass
from typing import Dict, Tuple

import cv2
import mediapipe as mp
import numpy as np
from mediapipe.tasks import python as mp_python
from mediapipe.tasks.python import vision as mp_vision

# Standard MediaPipe FaceMesh landmark index groups
FACE_OVAL_IDX = [
    10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288,
    397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136,
    172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109,
]
LEFT_EYE_IDX = [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246]
RIGHT_EYE_IDX = [362, 382, 381, 380, 374, 373, 390, 249, 263, 466, 388, 387, 386, 385, 384, 398]
LEFT_IRIS_IDX = [468, 469, 470, 471, 472]
RIGHT_IRIS_IDX = [473, 474, 475, 476, 477]
LEFT_EYEBROW_IDX = [70, 63, 105, 66, 107, 55, 65, 52, 53, 46]
RIGHT_EYEBROW_IDX = [336, 296, 334, 293, 300, 276, 283, 282, 295, 285]
OUTER_LIPS_IDX = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185]
NOSE_BRIDGE_IDX = [168, 6, 197, 195, 5, 4]
NOSE_LOWER_IDX = [98, 97, 2, 326, 327, 294, 278, 344, 440, 275, 4, 45, 220, 115, 48, 64]
JAWLINE_IDX = [234, 93, 132, 58, 172, 136, 150, 149, 176, 148, 152, 377, 400, 378, 379, 365, 397, 288, 361, 323, 454]
FOREHEAD_IDX = [10, 338, 297, 332, 284, 251, 301, 293, 334, 296, 336, 9, 107, 66, 105, 63, 70, 21, 54, 103, 67, 109]


@dataclass
class FaceAnalysis:
    width: int
    height: int
    landmarks_px: np.ndarray  # (478, 2)
    region_masks: Dict[str, np.ndarray]  # uint8 [0..255] masks
    subject_mask: np.ndarray  # full portrait person mask
    face_box: Tuple[int, int, int, int]


def _poly_mask(h: int, w: int, pts: np.ndarray, dilate_px: int = 0) -> np.ndarray:
    mask = np.zeros((h, w), dtype=np.uint8)
    if len(pts) >= 3:
        cv2.fillPoly(mask, [pts.astype(np.int32)], 255)
    if dilate_px > 0:
        k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (dilate_px * 2 + 1, dilate_px * 2 + 1))
        mask = cv2.dilate(mask, k)
    return mask


def _polyline_mask(h: int, w: int, pts: np.ndarray, thickness: int) -> np.ndarray:
    mask = np.zeros((h, w), dtype=np.uint8)
    if len(pts) >= 2:
        cv2.polylines(mask, [pts.astype(np.int32)], False, 255, thickness=thickness, lineType=cv2.LINE_AA)
    return mask


def analyze_portrait(image_bgr: np.ndarray, model_path: str) -> FaceAnalysis:
    """Detect facial landmarks and build anatomical + silhouette masks."""
    h, w = image_bgr.shape[:2]
    image_rgb = cv2.cvtColor(image_bgr, cv2.COLOR_BGR2RGB)

    if not os.path.exists(model_path):
        raise FileNotFoundError(f"MediaPipe FaceLandmarker model not found: {model_path}")

    base_options = mp_python.BaseOptions(model_asset_path=model_path)
    options = mp_vision.FaceLandmarkerOptions(
        base_options=base_options,
        output_face_blendshapes=False,
        output_facial_transformation_matrixes=False,
        num_faces=1,
    )
    with mp_vision.FaceLandmarker.create_from_options(options) as landmarker:
        mp_image = mp.Image(image_format=mp.ImageFormat.SRGB, data=image_rgb)
        result = landmarker.detect(mp_image)

    if not result.face_landmarks:
        raise RuntimeError("No face detected in portrait image.")

    lm = result.face_landmarks[0]
    pts = np.array([[p.x * w, p.y * h] for p in lm], dtype=np.float32)

    # Bounding box of face oval
    oval_pts = pts[FACE_OVAL_IDX]
    fx0, fy0 = np.min(oval_pts, axis=0).astype(int)
    fx1, fy1 = np.max(oval_pts, axis=0).astype(int)
    fw = fx1 - fx0
    fh = fy1 - fy0

    # Individual anatomical masks
    face_oval_mask = _poly_mask(h, w, oval_pts, dilate_px=4)
    eyes_mask = cv2.bitwise_or(
        _poly_mask(h, w, pts[LEFT_EYE_IDX], dilate_px=int(fw * 0.032)),
        _poly_mask(h, w, pts[RIGHT_EYE_IDX], dilate_px=int(fw * 0.032)),
    )
    irises_mask = cv2.bitwise_or(
        _poly_mask(h, w, pts[LEFT_IRIS_IDX], dilate_px=3),
        _poly_mask(h, w, pts[RIGHT_IRIS_IDX], dilate_px=3),
    )
    eyebrows_mask = cv2.bitwise_or(
        _poly_mask(h, w, pts[LEFT_EYEBROW_IDX], dilate_px=int(fw * 0.025)),
        _poly_mask(h, w, pts[RIGHT_EYEBROW_IDX], dilate_px=int(fw * 0.025)),
    )
    lips_mask = _poly_mask(h, w, pts[OUTER_LIPS_IDX], dilate_px=int(fw * 0.025))
    nose_mask = cv2.bitwise_or(
        _polyline_mask(h, w, pts[NOSE_BRIDGE_IDX], thickness=max(10, int(fw * 0.065))),
        _poly_mask(h, w, pts[NOSE_LOWER_IDX], dilate_px=int(fw * 0.028)),
    )
    jawline_mask = _polyline_mask(h, w, pts[JAWLINE_IDX], thickness=max(12, int(fw * 0.055)))
    forehead_mask = _poly_mask(h, w, pts[FOREHEAD_IDX], dilate_px=6)

    # Cheeks = face oval minus eyes/eyebrows/nose/lips/forehead
    cheeks_mask = face_oval_mask.copy()
    for sub in (eyes_mask, eyebrows_mask, nose_mask, lips_mask, forehead_mask):
        cheeks_mask = cv2.subtract(cheeks_mask, sub)

    # Subject silhouette: studio black background is near-zero luminance
    gray = cv2.cvtColor(image_bgr, cv2.COLOR_BGR2GRAY)
    max_ch = np.max(image_bgr, axis=2)
    fg = (max_ch > 10).astype(np.uint8) * 255
    # Clean noise and close interior dark hair/shirt regions
    k_close = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (25, 25))
    k_open = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9))
    fg = cv2.morphologyEx(fg, cv2.MORPH_CLOSE, k_close)
    fg = cv2.morphologyEx(fg, cv2.MORPH_OPEN, k_open)
    # Keep largest connected component containing the face center
    num_labels, labels, stats, _ = cv2.connectedComponentsWithStats(fg)
    cx, cy = int((fx0 + fx1) / 2), int((fy0 + fy1) / 2)
    target_label = labels[cy, cx]
    if target_label == 0 and num_labels > 1:
        target_label = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
    subject_mask = ((labels == target_label).astype(np.uint8)) * 255
    # Fill any internal holes inside subject
    contours, _ = cv2.findContours(subject_mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    subject_mask = np.zeros((h, w), dtype=np.uint8)
    cv2.drawContours(subject_mask, contours, -1, 255, thickness=cv2.FILLED)

    # Hair mask: subject above eyes/forehead + around sides of upper head (not face oval)
    hair_region = np.zeros((h, w), dtype=np.uint8)
    hair_bottom_y = int(fy0 + fh * 0.58)
    hair_region[:hair_bottom_y, :] = 255
    hair_mask = cv2.bitwise_and(subject_mask, hair_region)
    hair_mask = cv2.subtract(hair_mask, face_oval_mask)
    # Include top forehead hairline edge inside hair mask slightly
    hair_mask = cv2.bitwise_and(hair_mask, cv2.dilate(hair_mask, np.ones((5, 5), np.uint8)))

    # Neck & Gold Chain & Collar region: below chin (fy1 - 15) inside subject_mask
    chin_y = int(pts[152][1])
    neck_region = np.zeros((h, w), dtype=np.uint8)
    neck_region[max(0, chin_y - 12):, :] = 255
    lower_body_mask = cv2.bitwise_and(subject_mask, neck_region)
    lower_body_mask = cv2.subtract(lower_body_mask, face_oval_mask)

    # Gold chain detection: high-saturation gold hue + local bright ridge (excludes smooth warm skin)
    hsv = cv2.cvtColor(image_bgr, cv2.COLOR_BGR2HSV)
    blur_g = cv2.GaussianBlur(gray.astype(np.float32), (15, 15), 4.0)
    ridge = (gray.astype(np.float32) - blur_g) > 12.0
    gold_hsv = (
        (hsv[:, :, 0] >= 15)
        & (hsv[:, :, 0] <= 32)
        & (hsv[:, :, 1] >= 125)
        & (hsv[:, :, 2] >= 120)
        & ridge
    ).astype(np.uint8) * 255
    chain_zone = np.zeros((h, w), dtype=np.uint8)
    chain_zone[chin_y + int(fh * 0.15):min(h, chin_y + int(fh * 0.95)), max(0, fx0 - int(fw * 0.28)):min(w, fx1 + int(fw * 0.28))] = 255
    chain_mask = cv2.bitwise_and(gold_hsv, chain_zone)
    chain_mask = cv2.dilate(chain_mask, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))

    # Neck skin vs shirt collar
    skin_zone = np.zeros((h, w), dtype=np.uint8)
    skin_zone[chin_y - 12:min(h, chin_y + int(fh * 0.9)), :] = 255
    bright_neck = (gray > 42).astype(np.uint8) * 255
    neck_mask = cv2.bitwise_and(lower_body_mask, cv2.bitwise_and(skin_zone, bright_neck))
    collar_mask = cv2.subtract(lower_body_mask, neck_mask)

    region_masks = {
        "hair": hair_mask,
        "forehead": forehead_mask,
        "eyebrows": eyebrows_mask,
        "eyes": eyes_mask,
        "irises": irises_mask,
        "nose": nose_mask,
        "cheeks": cheeks_mask,
        "lips": lips_mask,
        "jawline": jawline_mask,
        "neck": neck_mask,
        "chain": chain_mask,
        "collar": collar_mask,
        "face_oval": face_oval_mask,
    }

    return FaceAnalysis(
        width=w,
        height=h,
        landmarks_px=pts,
        region_masks=region_masks,
        subject_mask=subject_mask,
        face_box=(fx0, fy0, fx1, fy1),
    )
