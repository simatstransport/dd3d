# HAPPY BIRTHDAY DD — 120-Language Typographic Portrait Experience

A luxury, cinematic 3D birthday web experience where **DD's actual portrait** is reconstructed purely from **2,399+ HarfBuzz-shaped birthday greetings across 120 distinct languages**—without any underlying photo layer.

## Core Architecture

- **Primary Character Reference**: `image/Confident Studio Portrait with Gold Chain.png` (and `assets/character_portrait.webp`).
- **120-Language Verified Dataset**: `translations/birthday_120.json` containing 120 unique languages with ISO codes, scripts, RTL flags, native greetings, English translations, and globe coordinates.
- **Python Typographic Portrait Engine (`backend/app/`)**:
  - `face_detection.py`: MediaPipe 478-landmark `FaceLandmarker` + OpenCV studio silhouette, hair, eyes, irises, eyebrows, nose, lips, jawline, neck, gold chain, and collar segmentation.
  - `image_processing.py`: CLAHE luminance sculpting, Scharr detail density map, and structure-tensor contour-following tangent orientation field.
  - `typography_engine.py`: Genuine `uharfbuzz` + `freetype-py` + `fontTools` multilingual shaper & glyph verifier (0 missing glyphs across all 120 languages, full Indic complex shaping and Arabic/Hebrew/Thaana RTL support).
  - `portrait_generator.py`: Multi-pass collision-free typographic packer outputting:
    - `generated/portrait_gold.png` (2172×2896 Luxury Gold edition)
    - `generated/portrait_monochrome.png` (2172×2896 Monochrome edition)
    - `generated/portrait_mask.png` (luminance & anatomical contour mask)
    - `generated/portrait_layout.json` (2,399 exact placed word coordinates, angles, stages, and metadata)
    - `generated/word_atlas.png` + `word_atlas.json` (HarfBuzz-shaped 120-language WebGL texture atlas)
- **Luxury React + Three.js + GSAP Frontend (`frontend/src/`)**:
  - `OpeningScreen.jsx`: Floating golden dust, circular asset preloader, 3D gold `DD` title, user-initiated audio trigger.
  - `ParticlePortraitScene.jsx`: 25-second 6-system WebGL particle reconstruction (`BackgroundDustParticles`, `GoldenVortexParticles`, `WordFormationParticles` via `InstancedBufferGeometry`, `FacialHighlightParticles`, `GoldenLightTrails`, `FinalSparkleParticles`), horizontal golden scanning beam, Gold/Monochrome edition toggle, zoom/pan, and hover/click word inspection.
  - `Globe120Scene.jsx`: Interactive 3D rotating Earth with 120 pinned language beacons, `01 / 120` counter, search, next/prev/random navigation, and orbital light arcs.
  - `GrandRevealScene.jsx`: Extruded 3D metallic `HAPPY BIRTHDAY` and `DD` typography with `UnrealBloomPass`, fireworks, and golden confetti.
  - `PersonalFinalScreen.jsx`: Framed original portrait, personal message, Replay / Explore 120 Languages / View Typographic Portrait / Share actions.
  - `audio/soundtrack.js`: Original Web Audio API cinematic soundtrack (felt piano, atmospheric strings, hall reverb, sub-bass impacts, and real-time FFT telemetry synced to particles & bloom).

## Local Development

### 1. Regenerate Portraits (Optional — pre-generated in `generated/`)
```bash
pip install -r backend/requirements.txt
python -c "from backend.app.portrait_generator import generate_typographic_portraits; print(generate_typographic_portraits('image/Confident Studio Portrait with Gold Chain.png', 'translations/birthday_120.json', 'backend/models/face_landmarker.task', 'generated'))"
```

### 2. Run Backend API
```bash
uvicorn backend.app.main:app --host 0.0.0.0 --port 8000
```

### 3. Run Frontend Dev Server
```bash
cd frontend
npm install
npm run dev
```

## Deployment

### Vercel (One-Command / Git Import)
`vercel.json` builds `frontend/` into `frontend/dist` with all pre-rendered high-res portraits, WebGL word atlas, and 120-language JSON served statically:
```bash
npx vercel --prod
```

### Docker (Containerized Full-Stack)
```bash
docker build -t happy-birthday-dd .
docker run -p 8000:8000 happy-birthday-dd
```
Open `http://localhost:8000`.
