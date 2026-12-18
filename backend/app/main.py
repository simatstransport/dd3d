"""FastAPI backend serving the 120-language dataset, typographic portraits, and static frontend."""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from .portrait_generator import generate_typographic_portraits

ROOT_DIR = Path(__file__).resolve().parents[2]
TRANSLATIONS_PATH = ROOT_DIR / "translations" / "birthday_120.json"
GENERATED_DIR = ROOT_DIR / "generated"
ASSETS_DIR = ROOT_DIR / "assets"
MODEL_PATH = ROOT_DIR / "backend" / "models" / "face_landmarker.task"
FRONTEND_DIST = ROOT_DIR / "frontend" / "dist"


def resolve_source_portrait() -> Path:
    candidates = [
        ROOT_DIR / "image" / "Confident Studio Portrait with Gold Chain.png",
        ROOT_DIR / "image" / "Confident Studio Portrait with Gold Chain.webp",
        ASSETS_DIR / "character_portrait.webp",
    ]
    for c in candidates:
        if c.exists():
            return c
    raise FileNotFoundError("Primary character portrait not found in image/ or assets/.")


app = FastAPI(
    title="Happy Birthday DD — 120-Language Typographic Portrait API",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health() -> dict:
    return {
        "status": "ok",
        "portraits_ready": (GENERATED_DIR / "portrait_gold.png").exists()
        and (GENERATED_DIR / "portrait_monochrome.png").exists()
        and (GENERATED_DIR / "portrait_layout.json").exists(),
    }


@app.get("/api/languages")
def get_languages(q: Optional[str] = Query(default=None, description="Search language or greeting")) -> dict:
    if not TRANSLATIONS_PATH.exists():
        raise HTTPException(status_code=404, detail="translations/birthday_120.json not found")
    with open(TRANSLATIONS_PATH, encoding="utf-8") as f:
        data = json.load(f)
    if q:
        ql = q.strip().lower()
        filtered = [
            item
            for item in data["languages"]
            if ql in item["language"].lower()
            or ql in item["iso"].lower()
            or ql in item["native_greeting"].lower()
            or ql in item["country"].lower()
        ]
        return {"target_name": data["target_name"], "total_languages": len(filtered), "languages": filtered}
    return data


@app.get("/api/portrait/layout")
def get_portrait_layout() -> FileResponse:
    p = GENERATED_DIR / "portrait_layout.json"
    if not p.exists():
        raise HTTPException(status_code=404, detail="portrait_layout.json not generated yet")
    return FileResponse(p, media_type="application/json")


@app.post("/api/portrait/generate")
def trigger_generation() -> JSONResponse:
    src = resolve_source_portrait()
    stats = generate_typographic_portraits(
        str(src),
        str(TRANSLATIONS_PATH),
        str(MODEL_PATH),
        str(GENERATED_DIR),
    )
    return JSONResponse({"status": "generated", "stats": stats})


if GENERATED_DIR.exists():
    app.mount("/generated", StaticFiles(directory=str(GENERATED_DIR)), name="generated")
if ASSETS_DIR.exists():
    app.mount("/assets-src", StaticFiles(directory=str(ASSETS_DIR)), name="assets-src")

# Serve built React frontend in production / Docker
if FRONTEND_DIST.exists():
    app.mount("/", StaticFiles(directory=str(FRONTEND_DIST), html=True), name="frontend")
