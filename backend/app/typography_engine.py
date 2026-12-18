"""HarfBuzz + FreeType multilingual text shaping and glyph rasterization engine."""

from __future__ import annotations

import os
import re
from dataclasses import dataclass
from typing import Dict, List, Optional, Tuple

import freetype
import numpy as np
import uharfbuzz as hb
from fontTools.ttLib import TTFont

# Ordered font candidates per script (Windows + Linux Noto fallbacks)
SCRIPT_FONT_CANDIDATES: Dict[str, List[str]] = {
    "Latin": [
        "segoeuib.ttf", "segoeui.ttf", "georgia.ttf", "ARIALUNI.TTF",
        "NotoSans-Bold.ttf", "NotoSerif-Bold.ttf", "DejaVuSans-Bold.ttf",
    ],
    "Cyrillic": [
        "segoeuib.ttf", "segoeui.ttf", "georgia.ttf", "ARIALUNI.TTF",
        "NotoSans-Bold.ttf", "DejaVuSans-Bold.ttf",
    ],
    "Greek": [
        "segoeuib.ttf", "segoeui.ttf", "georgia.ttf", "ARIALUNI.TTF",
        "NotoSans-Bold.ttf", "DejaVuSans-Bold.ttf",
    ],
    "Arabic": [
        "segoeuib.ttf", "segoeui.ttf", "arialbd.ttf", "arial.ttf", "ARIALUNI.TTF",
        "NotoSansArabic-Bold.ttf", "NotoNaskhArabic-Bold.ttf",
    ],
    "Hebrew": [
        "segoeuib.ttf", "segoeui.ttf", "arialbd.ttf", "arial.ttf", "ARIALUNI.TTF",
        "NotoSansHebrew-Bold.ttf",
    ],
    "Devanagari": ["Nirmala.ttc", "NIRMALA.TTF", "ARIALUNI.TTF", "NotoSansDevanagari-Bold.ttf"],
    "Tamil": ["Nirmala.ttc", "NIRMALA.TTF", "ARIALUNI.TTF", "NotoSansTamil-Bold.ttf"],
    "Telugu": ["Nirmala.ttc", "NIRMALA.TTF", "NotoSansTelugu-Bold.ttf"],
    "Malayalam": ["Nirmala.ttc", "NIRMALA.TTF", "NotoSansMalayalam-Bold.ttf"],
    "Kannada": ["Nirmala.ttc", "NIRMALA.TTF", "NotoSansKannada-Bold.ttf"],
    "Bengali": ["Nirmala.ttc", "NIRMALA.TTF", "NotoSansBengali-Bold.ttf"],
    "Gujarati": ["Nirmala.ttc", "NIRMALA.TTF", "NotoSansGujarati-Bold.ttf"],
    "Gurmukhi": ["Nirmala.ttc", "NIRMALA.TTF", "NotoSansGurmukhi-Bold.ttf"],
    "Oriya": ["Nirmala.ttc", "NIRMALA.TTF", "NotoSansOriya-Bold.ttf"],
    "Sinhala": ["Nirmala.ttc", "NIRMALA.TTF", "NotoSansSinhala-Bold.ttf"],
    "Japanese": ["YuGothB.ttc", "msgothic.ttc", "ARIALUNI.TTF", "NotoSansCJK-Bold.ttc"],
    "Hangul": ["malgunbd.ttf", "malgun.ttf", "ARIALUNI.TTF", "NotoSansCJK-Bold.ttc"],
    "CJK": ["msyhbd.ttc", "msyh.ttc", "simsun.ttc", "ARIALUNI.TTF", "NotoSansCJK-Bold.ttc"],
    "Thai": ["LeelaUIb.ttf", "LeelawUI.ttf", "ARIALUNI.TTF", "NotoSansThai-Bold.ttf"],
    "Lao": ["LeelaUIb.ttf", "LeelawUI.ttf", "NotoSansLao-Bold.ttf"],
    "Khmer": ["LeelaUIb.ttf", "LeelawUI.ttf", "NotoSansKhmer-Bold.ttf"],
    "Myanmar": ["mmrtextb.ttf", "mmrtext.ttf", "NotoSansMyanmar-Bold.ttf"],
    "Tibetan": ["himalaya.ttf", "NotoSerifTibetan-Regular.ttf"],
    "Georgian": ["sylfaen.ttf", "segoeui.ttf", "NotoSansGeorgian-Bold.ttf"],
    "Armenian": ["sylfaen.ttf", "segoeui.ttf", "NotoSansArmenian-Bold.ttf"],
    "Ethiopic": ["ebrimabd.ttf", "ebrima.ttf", "NotoSansEthiopic-Bold.ttf"],
    "Cherokee": ["gadugib.ttf", "gadugi.ttf", "NotoSansCherokee-Bold.ttf"],
    "Thaana": ["mvboli.ttf", "NotoSansThaana-Bold.ttf"],
}

DEFAULT_SEARCH_DIRS = [
    r"C:\Windows\Fonts",
    "/usr/share/fonts",
    "/usr/local/share/fonts",
    os.path.join(os.path.dirname(os.path.dirname(__file__)), "fonts"),
]


@dataclass
class ShapedGlyph:
    gid: int
    x_advance: float
    y_advance: float
    x_offset: float
    y_offset: float


class FontRegistry:
    """Resolves, caches, and shapes multilingual strings with zero missing glyphs."""

    def __init__(self, extra_dirs: Optional[List[str]] = None) -> None:
        self.search_dirs = list(extra_dirs or []) + DEFAULT_SEARCH_DIRS
        self._file_index: Dict[str, str] = {}
        self._build_index()
        self._cmaps: Dict[str, set[int]] = {}
        self._hb_fonts: Dict[Tuple[str, int], hb.Font] = {}
        self._hb_faces: Dict[str, hb.Face] = {}
        self._ft_faces: Dict[str, freetype.Face] = {}

    def _build_index(self) -> None:
        for base in self.search_dirs:
            if not os.path.isdir(base):
                continue
            for root, _, files in os.walk(base):
                for fn in files:
                    low = fn.lower()
                    if low.endswith((".ttf", ".otf", ".ttc")):
                        if low not in self._file_index:
                            self._file_index[low] = os.path.join(root, fn)

    def _find_font_path(self, filename: str) -> Optional[str]:
        return self._file_index.get(filename.lower())

    def _get_cmap(self, path: str) -> set[int]:
        if path not in self._cmaps:
            kw = {"fontNumber": 0} if path.lower().endswith(".ttc") else {}
            tt = TTFont(path, **kw)
            cmap = tt.getBestCmap() or {}
            self._cmaps[path] = set(cmap.keys())
            tt.close()
        return self._cmaps[path]

    def resolve_font(self, script: str, text: str) -> str:
        cands = (
            SCRIPT_FONT_CANDIDATES.get(script, [])
            + SCRIPT_FONT_CANDIDATES["Latin"]
            + ["Nirmala.ttc", "ARIALUNI.TTF", "segoeui.ttf"]
        )
        chars = [ord(ch) for ch in text if not ch.isspace()]
        for fn in cands:
            path = self._find_font_path(fn)
            if not path:
                continue
            try:
                cmap = self._get_cmap(path)
                if all(c in cmap for c in chars):
                    return path
            except Exception:
                continue
        # Fallback: scan indexed fonts for full coverage
        for path in self._file_index.values():
            try:
                cmap = self._get_cmap(path)
                if all(c in cmap for c in chars):
                    return path
            except Exception:
                continue
        raise RuntimeError(f"No font found covering script={script!r}, text={text!r}")

    def _get_hb_font(self, path: str, px_size: int) -> hb.Font:
        key = (path, px_size)
        if key not in self._hb_fonts:
            if path not in self._hb_faces:
                blob = hb.Blob.from_file_path(path)
                self._hb_faces[path] = hb.Face(blob, 0)
            hb_font = hb.Font(self._hb_faces[path])
            scale = px_size * 64
            hb_font.scale = (scale, scale)
            self._hb_fonts[key] = hb_font
        return self._hb_fonts[key]

    def _get_ft_face(self, path: str) -> freetype.Face:
        if path not in self._ft_faces:
            self._ft_faces[path] = freetype.Face(path, 0)
        return self._ft_faces[path]

    @staticmethod
    def _split_bidi_runs(text: str, rtl: bool) -> List[Tuple[str, str]]:
        """Split string into directional visual runs (left-to-right order)."""
        if not rtl:
            return [(text, "ltr")]
        # Detect ASCII/Latin runs (such as 'DD') embedded in RTL greeting
        tokens = re.findall(r"[A-Za-z0-9]+|[^A-Za-z0-9]+", text)
        runs: List[Tuple[str, str]] = []
        for tok in tokens:
            if re.fullmatch(r"[A-Za-z0-9]+", tok):
                runs.append((tok, "ltr"))
            else:
                runs.append((tok, "rtl"))
        # Visual order for an RTL paragraph reverses the logical run sequence
        runs.reverse()
        return runs

    def shape_text(self, text: str, script: str, rtl: bool, px_size: int) -> Tuple[str, List[ShapedGlyph]]:
        """Shape text using HarfBuzz and verify all glyph IDs are non-zero."""
        font_path = self.resolve_font(script, text)
        hb_font = self._get_hb_font(font_path, px_size)
        runs = self._split_bidi_runs(text, rtl)

        shaped: List[ShapedGlyph] = []
        for run_text, direction in runs:
            buf = hb.Buffer()
            buf.add_str(run_text)
            buf.guess_segment_properties()
            buf.direction = direction
            hb.shape(hb_font, buf)
            infos = buf.glyph_infos
            positions = buf.glyph_positions
            for info, pos in zip(infos, positions):
                if info.codepoint == 0:
                    raise ValueError(
                        f"Missing glyph (.notdef) for {run_text!r} using font {font_path}"
                    )
                shaped.append(
                    ShapedGlyph(
                        gid=info.codepoint,
                        x_advance=pos.x_advance / 64.0,
                        y_advance=pos.y_advance / 64.0,
                        x_offset=pos.x_offset / 64.0,
                        y_offset=pos.y_offset / 64.0,
                    )
                )
        return font_path, shaped

    def rasterize_word(
        self,
        text: str,
        script: str,
        rtl: bool,
        px_size: int,
        pad: int = 4,
    ) -> np.ndarray:
        """Render shaped text into a tightly cropped uint8 alpha bitmap."""
        font_path, glyphs = self.shape_text(text, script, rtl, px_size)
        ft_face = self._get_ft_face(font_path)
        ft_face.set_pixel_sizes(0, px_size)

        pen_x = 0.0
        pen_y = 0.0
        placed: List[Tuple[int, int, np.ndarray]] = []

        for g in glyphs:
            ft_face.load_glyph(g.gid, freetype.FT_LOAD_RENDER | freetype.FT_LOAD_TARGET_NORMAL)
            slot = ft_face.glyph
            bmp = slot.bitmap
            if bmp.width > 0 and bmp.rows > 0:
                arr = np.array(bmp.buffer, dtype=np.uint8).reshape(bmp.rows, bmp.width)
                gx = int(round(pen_x + g.x_offset + slot.bitmap_left))
                gy = int(round(pen_y - g.y_offset - slot.bitmap_top))
                placed.append((gx, gy, arr))
            pen_x += g.x_advance
            pen_y -= g.y_advance

        if not placed:
            return np.zeros((px_size, px_size), dtype=np.uint8)

        min_x = min(gx for gx, _, _ in placed) - pad
        min_y = min(gy for _, gy, _ in placed) - pad
        max_x = max(gx + arr.shape[1] for gx, _, arr in placed) + pad
        max_y = max(gy + arr.shape[0] for _, gy, arr in placed) + pad

        w = max(1, max_x - min_x)
        h = max(1, max_y - min_y)
        canvas = np.zeros((h, w), dtype=np.uint8)

        for gx, gy, arr in placed:
            x0 = gx - min_x
            y0 = gy - min_y
            ah, aw = arr.shape
            sub = canvas[y0 : y0 + ah, x0 : x0 + aw]
            np.maximum(sub, arr, out=sub)

        return canvas


def validate_all_languages(langs: List[dict]) -> List[dict]:
    """Validate that all 120 languages shape cleanly with zero missing glyphs."""
    reg = FontRegistry()
    results = []
    for item in langs:
        font_path, glyphs = reg.shape_text(
            item["native_greeting"], item["script"], bool(item.get("rtl", False)), 24
        )
        results.append(
            {
                "id": item["id"],
                "language": item["language"],
                "iso": item["iso"],
                "font": os.path.basename(font_path),
                "glyph_count": len(glyphs),
            }
        )
    return results
