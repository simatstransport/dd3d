"""Uniform-size, high-detail 120-language typographic portrait generator."""

from __future__ import annotations

import json
import math
import os
import random
from dataclasses import dataclass
from typing import Dict, List, Optional, Tuple

import cv2
import numpy as np
from PIL import Image

from .face_detection import FaceAnalysis, analyze_portrait
from .image_processing import PortraitFields, compute_portrait_fields, save_diagnostic_mask
from .typography_engine import FontRegistry

GOLD_BG = np.array([5, 5, 5], dtype=np.float32)
GOLD_BRONZE = np.array([109, 72, 28], dtype=np.float32)       # #6D481C
GOLD_METALLIC = np.array([212, 175, 55], dtype=np.float32)    # #D4AF37
GOLD_CHAMPAGNE = np.array([245, 217, 138], dtype=np.float32)  # #F5D98A
GOLD_WARM_WHITE = np.array([255, 248, 231], dtype=np.float32) # #FFF8E7

STAGE_BY_REGION = {
    "hair": 1,
    "forehead": 2,
    "eyebrows": 2,
    "eyes": 3,
    "irises": 3,
    "nose": 4,
    "cheeks": 4,
    "lips": 5,
    "jawline": 5,
    "neck": 6,
    "chain": 6,
    "collar": 6,
}


@dataclass
class PlacedWord:
    id: int
    lang_id: int
    language: str
    iso: str
    native_greeting: str
    english_translation: str
    render_text: str
    rtl: bool
    cx: float
    cy: float
    w: float
    h: float
    angle: float
    font_size: int
    region: str
    stage: int
    lum: float
    color_hex: str


def _gold_ramp(lum: np.ndarray) -> np.ndarray:
    """Map luminance [0..1] (H, W) -> RGB float32 [0..255] luxury gold palette."""
    l = np.clip(lum, 0.0, 1.0)[..., None]
    out = np.zeros((*lum.shape, 3), dtype=np.float32)

    t1 = np.clip(l / 0.18, 0.0, 1.0)
    c1 = GOLD_BG * (1.0 - t1) + (GOLD_BRONZE * 0.72) * t1

    t2 = np.clip((l - 0.18) / 0.34, 0.0, 1.0)
    c2 = (GOLD_BRONZE * 0.72) * (1.0 - t2) + GOLD_METALLIC * t2

    t3 = np.clip((l - 0.52) / 0.28, 0.0, 1.0)
    c3 = GOLD_METALLIC * (1.0 - t3) + GOLD_CHAMPAGNE * t3

    t4 = np.clip((l - 0.80) / 0.20, 0.0, 1.0)
    c4 = GOLD_CHAMPAGNE * (1.0 - t4) + GOLD_WARM_WHITE * t4

    out = np.where(l <= 0.18, c1, out)
    out = np.where((l > 0.18) & (l <= 0.52), c2, out)
    out = np.where((l > 0.52) & (l <= 0.80), c3, out)
    out = np.where(l > 0.80, c4, out)
    return out


def _rgb_to_hex(rgb: np.ndarray) -> str:
    r, g, b = [int(np.clip(round(v), 0, 255)) for v in rgb]
    return f"#{r:02X}{g:02X}{b:02X}"


def _region_at_point(x: int, y: int, rmasks_scaled: Dict[str, np.ndarray]) -> str:
    for name in ("chain", "eyes", "eyebrows", "lips", "nose", "jawline", "forehead", "cheeks", "hair", "neck", "collar"):
        if rmasks_scaled[name][y, x] > 127:
            return name
    return "cheeks"


def generate_word_atlas(
    langs: List[dict],
    reg: FontRegistry,
    out_png: str,
    out_json: str,
    cell_w: int = 512,
    cell_h: int = 96,
    cols: int = 8,
    px_size: int = 38,
) -> dict:
    """Render all 120 greetings into a single HarfBuzz-shaped transparent PNG atlas for WebGL."""
    rows = math.ceil(len(langs) / cols)
    atlas_w = cols * cell_w
    atlas_h = rows * cell_h
    atlas = np.zeros((atlas_h, atlas_w, 4), dtype=np.uint8)
    entries = []

    for idx, item in enumerate(langs):
        col = idx % cols
        row = idx // cols
        x0 = col * cell_w
        y0 = row * cell_h

        bmp = reg.rasterize_word(
            item["native_greeting"],
            item["script"],
            bool(item.get("rtl", False)),
            px_size,
            pad=4,
        )
        bh, bw = bmp.shape
        max_w = cell_w - 16
        max_h = cell_h - 14
        scale = min(max_w / max(1, bw), max_h / max(1, bh), 1.0)
        if scale < 1.0:
            nw = max(1, int(round(bw * scale)))
            nh = max(1, int(round(bh * scale)))
            bmp = cv2.resize(bmp, (nw, nh), interpolation=cv2.INTER_AREA)
            bh, bw = bmp.shape

        px = x0 + (cell_w - bw) // 2
        py = y0 + (cell_h - bh) // 2
        atlas[py : py + bh, px : px + bw, 0] = 255
        atlas[py : py + bh, px : px + bw, 1] = 255
        atlas[py : py + bh, px : px + bw, 2] = 255
        atlas[py : py + bh, px : px + bw, 3] = bmp

        entries.append(
            {
                "lang_id": item["id"],
                "iso": item["iso"],
                "language": item["language"],
                "atlas_index": idx,
                "u0": px / atlas_w,
                "v0": 1.0 - (py + bh) / atlas_h,
                "u1": (px + bw) / atlas_w,
                "v1": 1.0 - py / atlas_h,
                "aspect": bw / max(1, bh),
            }
        )

    Image.fromarray(atlas, mode="RGBA").save(out_png, optimize=True)
    meta = {
        "atlas_width": atlas_w,
        "atlas_height": atlas_h,
        "cell_width": cell_w,
        "cell_height": cell_h,
        "cols": cols,
        "rows": rows,
        "entries": entries,
    }
    with open(out_json, "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=2)
    return meta


def generate_typographic_portraits(
    portrait_path: str,
    translations_path: str,
    model_path: str,
    out_dir: str,
    target_w: int = 2172,
    target_h: int = 2896,
    seed: int = 42,
) -> dict:
    """
    Generate ultra-detailed, uniform-font-size 120-language typographic portraits.
    Every greeting renders at the exact same refined typographic size along tightly
    spaced rows, sculpted pixel-by-pixel by the portrait's true facial luminance & sharp edges.
    """
    os.makedirs(out_dir, exist_ok=True)
    rng = random.Random(seed)

    img_bgr = cv2.imread(portrait_path)
    if img_bgr is None:
        raise FileNotFoundError(f"Cannot read portrait image: {portrait_path}")

    with open(translations_path, encoding="utf-8") as f:
        langs: List[dict] = json.load(f)["languages"]

    face = analyze_portrait(img_bgr, model_path)
    fields: PortraitFields = compute_portrait_fields(img_bgr, face, target_size=(target_w, target_h))
    save_diagnostic_mask(fields, face, os.path.join(out_dir, "portrait_mask.png"))

    subj_scaled = cv2.resize(face.subject_mask, (target_w, target_h), interpolation=cv2.INTER_LINEAR)
    rmasks_scaled = {
        k: cv2.resize(v, (target_w, target_h), interpolation=cv2.INTER_LINEAR)
        for k, v in face.region_masks.items()
    }

    reg = FontRegistry()

    # Uniform premium typographic size across the entire portrait
    UNIFORM_FONT_PX = 14
    ROW_STEP_PX = 12
    WORD_GAP_PX = 5

    # Pre-rasterize all 120 languages at the exact uniform font size
    word_bmps: Dict[int, np.ndarray] = {}
    for item in langs:
        bmp = reg.rasterize_word(
            item["native_greeting"],
            item["script"],
            bool(item.get("rtl", False)),
            UNIFORM_FONT_PX,
            pad=1,
        )
        # Normalize vertical height subtly so extreme tall scripts fit cleanly within row pitch
        bh, bw = bmp.shape
        if bh > 19:
            scale = 19.0 / bh
            bmp = cv2.resize(bmp, (max(1, int(round(bw * scale))), 19), interpolation=cv2.INTER_AREA)
        word_bmps[item["id"]] = bmp

    # Also build a sharp detail luminance map directly from the high-res source portrait
    img_hi = cv2.resize(img_bgr, (target_w, target_h), interpolation=cv2.INTER_LANCZOS4)
    gray_hi = cv2.cvtColor(img_hi, cv2.COLOR_BGR2GRAY).astype(np.float32) / 255.0
    # Gentle unsharp mask on gray_hi so eyes, brows, lashes, nostrils, lips, curls & gold chain are razor sharp
    blur_hi = cv2.GaussianBlur(gray_hi, (0, 0), sigmaX=3.2)
    sharp_gray = np.clip(gray_hi + 0.55 * (gray_hi - blur_hi), 0.0, 1.0)
    # Blend perceptual studio luminance with crisp high-res detail
    tone_map = np.clip(0.62 * sharp_gray + 0.38 * fields.luminance, 0.0, 1.0)
    # Preserve deep darks (shirt, hair shadows, pupils, nostrils, eyebrows) & radiant highlights
    tone_map = np.power(tone_map, 0.94)
    subj_soft = cv2.GaussianBlur(subj_scaled.astype(np.float32) / 255.0, (7, 7), 1.5)
    tone_map *= subj_soft

    # Boost gold chain & eye catchlights slightly for unmistakable likeness
    chain_f = rmasks_scaled["chain"].astype(np.float32) / 255.0
    irises_f = rmasks_scaled["irises"].astype(np.float32) / 255.0
    tone_map = np.clip(tone_map + 0.18 * chain_f * sharp_gray, 0.0, 1.0)
    tone_map = np.where(irises_f > 0.45, tone_map * 0.55, tone_map)

    glyph_alpha = np.zeros((target_h, target_w), dtype=np.float32)
    placed_words: List[PlacedWord] = []

    # Balanced cycler over all 120 languages
    lang_by_id = {item["id"]: item for item in langs}
    lang_order = list(langs)
    rng.shuffle(lang_order)
    cursor = 0
    lang_counts = {item["id"]: 0 for item in langs}

    # Find the ideal showcase row on DD's right cheek/temple (bright well-lit facial area)
    # so Tamil (id=2) and English (id=1) sit clearly side-by-side for the 5s zoom spotlight!
    fx0, fy0, fx1, fy1 = [v * 2 for v in face.face_box]  # scaled 2x
    showcase_y = int(fy0 + (fy1 - fy0) * 0.42)
    showcase_x = int(fx0 + (fx1 - fx0) * 0.28)
    showcase_placed = False
    tamil_showcase_word: Optional[PlacedWord] = None
    english_showcase_word: Optional[PlacedWord] = None

    def next_lang() -> dict:
        nonlocal cursor
        item = lang_order[cursor % len(lang_order)]
        cursor += 1
        if cursor % len(lang_order) == 0:
            rng.shuffle(lang_order)
        return item

    # Continuous horizontal typographic scanlines across the subject silhouette
    # Slight brick-style horizontal stagger per row creates natural seamless weaving
    for row_idx, y_center in enumerate(range(14, target_h - 14, ROW_STEP_PX)):
        # Quick check if this row intersects the subject mask at all
        row_band = subj_scaled[max(0, y_center - 4) : min(target_h, y_center + 5), :]
        fg_xs = np.where(np.max(row_band, axis=0) > 90)[0]
        if len(fg_xs) == 0:
            continue

        x_min_row = int(fg_xs[0])
        x_max_row = int(fg_xs[-1])
        x_cursor = max(8, x_min_row - ((row_idx * 37) % 90))

        is_showcase_row = (not showcase_placed) and abs(y_center - showcase_y) <= ROW_STEP_PX // 2

        while x_cursor < min(target_w - 8, x_max_row):
            # Force English + Tamil side-by-side on the showcase cheek location
            if is_showcase_row and x_cursor >= showcase_x - 30 and not showcase_placed:
                pair = [lang_by_id[1], lang_by_id[2]]  # English, then Tamil right beside it
                for p_item in pair:
                    bmp = word_bmps[p_item["id"]]
                    bh, bw = bmp.shape
                    x0 = x_cursor
                    y0 = y_center - bh // 2
                    if x0 + bw < target_w - 4 and y0 >= 0 and y0 + bh < target_h:
                        alpha_f = bmp.astype(np.float32) / 255.0
                        sub_ga = glyph_alpha[y0 : y0 + bh, x0 : x0 + bw]
                        np.maximum(sub_ga, alpha_f, out=sub_ga)
                        cx = x0 + bw / 2.0
                        cy = float(y_center)
                        mean_lum = float(np.mean(tone_map[y0 : y0 + bh, x0 : x0 + bw]))
                        rgb = _gold_ramp(np.array([[mean_lum]], dtype=np.float32))[0, 0]
                        reg_name = _region_at_point(int(cx), int(cy), rmasks_scaled)
                        pw = PlacedWord(
                            id=len(placed_words) + 1,
                            lang_id=p_item["id"],
                            language=p_item["language"],
                            iso=p_item["iso"],
                            native_greeting=p_item["native_greeting"],
                            english_translation=p_item["english_translation"],
                            render_text=p_item["native_greeting"],
                            rtl=bool(p_item.get("rtl", False)),
                            cx=cx,
                            cy=cy,
                            w=float(bw),
                            h=float(bh),
                            angle=0.0,
                            font_size=UNIFORM_FONT_PX,
                            region=reg_name,
                            stage=STAGE_BY_REGION.get(reg_name, 4),
                            lum=mean_lum,
                            color_hex=_rgb_to_hex(rgb),
                        )
                        placed_words.append(pw)
                        lang_counts[p_item["id"]] += 1
                        if p_item["id"] == 1:
                            english_showcase_word = pw
                        else:
                            tamil_showcase_word = pw
                        x_cursor += bw + WORD_GAP_PX
                showcase_placed = True
                continue

            # Skip pure background stretches quickly
            if subj_scaled[y_center, min(target_w - 1, x_cursor + 12)] < 80:
                x_cursor += 16
                continue

            item = next_lang()
            bmp = word_bmps[item["id"]]
            bh, bw = bmp.shape
            x0 = x_cursor
            y0 = y_center - bh // 2
            x1 = x0 + bw
            y1 = y0 + bh
            if x1 >= target_w - 4 or y0 < 0 or y1 >= target_h:
                break

            # Only keep words that have meaningful overlap with the subject silhouette
            subj_patch = subj_scaled[y0:y1, x0:x1]
            if float((subj_patch > 90).mean()) < 0.35:
                x_cursor += 18
                continue

            alpha_f = bmp.astype(np.float32) / 255.0
            # Softly mask glyphs by subject silhouette so shoulders/hair edges stay razor-clean
            mask_patch = subj_soft[y0:y1, x0:x1]
            alpha_masked = alpha_f * mask_patch

            sub_ga = glyph_alpha[y0:y1, x0:x1]
            np.maximum(sub_ga, alpha_masked, out=sub_ga)

            cx = min(target_w - 1.0, x0 + bw / 2.0)
            cy = float(y_center)
            ink = alpha_masked > 0.15
            mean_lum = float(np.mean(tone_map[y0:y1, x0:x1][ink])) if ink.any() else float(tone_map[int(cy), int(cx)])
            rgb = _gold_ramp(np.array([[mean_lum]], dtype=np.float32))[0, 0]
            reg_name = _region_at_point(int(cx), int(cy), rmasks_scaled)
            lang_counts[item["id"]] += 1

            placed_words.append(
                PlacedWord(
                    id=len(placed_words) + 1,
                    lang_id=item["id"],
                    language=item["language"],
                    iso=item["iso"],
                    native_greeting=item["native_greeting"],
                    english_translation=item["english_translation"],
                    render_text=item["native_greeting"],
                    rtl=bool(item.get("rtl", False)),
                    cx=cx,
                    cy=cy,
                    w=float(bw),
                    h=float(bh),
                    angle=0.0,
                    font_size=UNIFORM_FONT_PX,
                    region=reg_name,
                    stage=STAGE_BY_REGION.get(reg_name, 6),
                    lum=mean_lum,
                    color_hex=_rgb_to_hex(rgb),
                )
            )
            x_cursor += bw + WORD_GAP_PX

    missing_ids = [lid for lid, cnt in lang_counts.items() if cnt == 0]

    # --- Crisp Pure-Typography Sculpting (NO photo underneath, NO muddy bloom halo!) ---
    # Notice: inside the subject, glyphs carry the exact local pixel tone_map so every
    # subtle facial shadow, eye iris, eyelash, brow, nostril, lip & hair curl stays 100% faithful.
    # For very dim regions inside the subject (like black shirt), give a faint readable floor
    # so words remain legible when zoomed in while preserving dark studio contrast.
    sculpted_lum = np.where(
        glyph_alpha > 0.01,
        np.clip(tone_map * 1.15 + 0.025 * subj_soft, 0.0, 1.0),
        0.0,
    )

    # VERSION 1: MONOCHROME (#050505 black + crisp white/silver typography)
    mono_fg = np.clip(sculpted_lum * 255.0, 0.0, 255.0)
    mono_val = np.clip(5.0 * (1.0 - glyph_alpha) + mono_fg * glyph_alpha, 0.0, 255.0).astype(np.uint8)
    mono_rgb = np.stack([mono_val, mono_val, mono_val], axis=-1)
    Image.fromarray(mono_rgb, mode="RGB").save(os.path.join(out_dir, "portrait_monochrome.png"), optimize=True)

    # VERSION 2: LUXURY GOLD (#050505 black + bronze/gold/champagne/warm-white typography)
    gold_fg = _gold_ramp(sculpted_lum)
    alpha_3 = glyph_alpha[..., None]
    gold_rgb = np.clip(GOLD_BG * (1.0 - alpha_3) + gold_fg * alpha_3, 0.0, 255.0).astype(np.uint8)
    Image.fromarray(gold_rgb, mode="RGB").save(os.path.join(out_dir, "portrait_gold.png"), optimize=True)

    atlas_meta = generate_word_atlas(
        langs,
        reg,
        os.path.join(out_dir, "word_atlas.png"),
        os.path.join(out_dir, "word_atlas.json"),
    )

    aspect = target_w / target_h
    showcase_zoom = None
    if english_showcase_word and tamil_showcase_word:
        mid_cx = (english_showcase_word.cx + tamil_showcase_word.cx) * 0.5
        mid_cy = (english_showcase_word.cy + tamil_showcase_word.cy) * 0.5
        showcase_zoom = {
            "px": round(mid_cx / target_w, 5),
            "py": round(mid_cy / target_h, 5),
            "nx": round((mid_cx / target_w - 0.5) * aspect, 5),
            "ny": round(0.5 - (mid_cy / target_h), 5),
            "english": english_showcase_word.native_greeting,
            "tamil": tamil_showcase_word.native_greeting,
        }

    layout_payload = {
        "width": target_w,
        "height": target_h,
        "aspect": aspect,
        "uniform_font_px": UNIFORM_FONT_PX,
        "total_words": len(placed_words),
        "languages_represented": sum(1 for c in lang_counts.values() if c > 0),
        "showcase_zoom": showcase_zoom,
        "words": [
            {
                "id": pw.id,
                "lang_id": pw.lang_id,
                "language": pw.language,
                "iso": pw.iso,
                "native_greeting": pw.native_greeting,
                "english_translation": pw.english_translation,
                "render_text": pw.render_text,
                "rtl": pw.rtl,
                "nx": round((pw.cx / target_w - 0.5) * aspect, 5),
                "ny": round(0.5 - (pw.cy / target_h), 5),
                "nw": round((pw.w / target_w) * aspect, 5),
                "nh": round(pw.h / target_h, 5),
                "px": round(pw.cx / target_w, 5),
                "py": round(pw.cy / target_h, 5),
                "angle": round(pw.angle, 4),
                "font_size": pw.font_size,
                "region": pw.region,
                "stage": pw.stage,
                "lum": round(pw.lum, 3),
                "color": pw.color_hex,
            }
            for pw in placed_words
        ],
    }
    with open(os.path.join(out_dir, "portrait_layout.json"), "w", encoding="utf-8") as f:
        json.dump(layout_payload, f, ensure_ascii=False)

    return {
        "total_words": len(placed_words),
        "languages_represented": layout_payload["languages_represented"],
        "atlas_entries": len(atlas_meta["entries"]),
        "missing_lang_ids": missing_ids,
        "showcase_zoom": showcase_zoom,
    }
