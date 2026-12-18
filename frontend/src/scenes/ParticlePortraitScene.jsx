import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import gsap from 'gsap';
import {
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Globe2,
  Sparkles,
  Contrast,
  SkipForward,
  X,
} from 'lucide-react';
import { soundtrack } from '../audio/soundtrack';

const STAGE_LABELS = [
  { maxT: 3, stage: 'STAGE I · GOLDEN DUST AWAKENS' },
  { maxT: 6, stage: 'STAGE II · COSMIC VORTEX' },
  { maxT: 9, stage: 'STAGE III · 120-LANGUAGE WISHES MATERIALIZE' },
  { maxT: 16, stage: 'STAGE IV · UNIFORM WORDS SCULPT HIS FACE' },
  { maxT: 18.8, stage: 'STAGE V · GOLDEN SCANNING BEAM' },
  { maxT: 21.2, stage: 'STAGE VI · 120 LANGUAGES. ONE FACE.' },
  { maxT: 27.6, stage: 'SPOTLIGHT · ENGLISH & TAMIL WISHES' },
  { maxT: 32, stage: 'COMPLETE · PREPARING GRAND REVEAL' },
];

export default function ParticlePortraitScene({
  layoutData,
  atlasMeta,
  languages,
  lowPower,
  skipIntroAnimation = false,
  onContinueToGlobe,
  onAutoGrandReveal,
}) {
  const mountRef = useRef(null);
  const portraitWrapRef = useRef(null);
  const spotlightAnchorRef = useRef(null);
  const spotlightCardRef = useRef(null);

  const [timelineSec, setTimelineSec] = useState(skipIntroAnimation ? 21 : 0);
  const [animDone, setAnimDone] = useState(skipIntroAnimation);
  const [zoomSpotlightActive, setZoomSpotlightActive] = useState(false);
  const zoomSpotlightActiveRef = useRef(false);
  zoomSpotlightActiveRef.current = zoomSpotlightActive;
  const [variant, setVariant] = useState('gold'); // 'gold' | 'monochrome'
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [hoveredWord, setHoveredWord] = useState(null);
  const [clickedWord, setClickedWord] = useState(null);
  const [hoverScreenPos, setHoverScreenPos] = useState({ x: 0, y: 0 });
  const [webglFailed, setWebglFailed] = useState(false);
  const [replayNonce, setReplayNonce] = useState(0);

  const animDoneRef = useRef(animDone);
  animDoneRef.current = animDone;
  const variantRef = useRef(variant);
  variantRef.current = variant;
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const panRef = useRef(pan);
  panRef.current = pan;
  const camTargetRef = useRef({ x: 0, y: 0, z: 5.15 });
  const autoFlowRef = useRef(!skipIntroAnimation);

  const langById = useMemo(() => {
    const m = new Map();
    for (const l of languages) m.set(l.id, l);
    return m;
  }, [languages]);

  const atlasByLangId = useMemo(() => {
    const m = new Map();
    for (const e of atlasMeta?.entries || []) m.set(e.lang_id, e);
    return m;
  }, [atlasMeta]);

  const currentStageLabel = useMemo(() => {
    for (const s of STAGE_LABELS) {
      if (timelineSec <= s.maxT) return s.stage;
    }
    return STAGE_LABELS[STAGE_LABELS.length - 1].stage;
  }, [timelineSec]);

  const findNearestWord = (px, py) => {
    const words = layoutData?.words;
    if (!words || !words.length) return null;
    let best = null;
    let bestD2 = 0.0018;
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      const dx = w.px - px;
      const dy = w.py - py;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = w;
      }
    }
    return best;
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container || !layoutData || !atlasMeta) return;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !lowPower,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      setAnimDone(true);
      return;
    }

    const cw = container.clientWidth || window.innerWidth;
    const ch = container.clientHeight || window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, lowPower ? 1.25 : 2));
    renderer.setSize(cw, ch);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x050505);

    const camera = new THREE.PerspectiveCamera(44, cw / ch, 0.1, 80);
    camera.position.set(0, 0, 5.15);

    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(cw, ch),
      lowPower ? 0.22 : 0.32,
      0.38,
      0.42
    );
    composer.addPass(bloomPass);

    const texLoader = new THREE.TextureLoader();
    const atlasTex = texLoader.load('/generated/word_atlas.png');
    atlasTex.colorSpace = THREE.SRGBColorSpace;
    atlasTex.minFilter = THREE.LinearMipmapLinearFilter;
    atlasTex.magFilter = THREE.LinearFilter;

    const goldPortraitTex = texLoader.load('/generated/portrait_gold.png');
    goldPortraitTex.colorSpace = THREE.SRGBColorSpace;
    goldPortraitTex.minFilter = THREE.LinearMipmapLinearFilter;
    goldPortraitTex.magFilter = THREE.LinearFilter;

    const monoPortraitTex = texLoader.load('/generated/portrait_monochrome.png');
    monoPortraitTex.colorSpace = THREE.SRGBColorSpace;
    monoPortraitTex.minFilter = THREE.LinearMipmapLinearFilter;
    monoPortraitTex.magFilter = THREE.LinearFilter;

    const PORTRAIT_H = 3.75;
    const aspect = layoutData.aspect || 0.75;
    const PORTRAIT_W = PORTRAIT_H * aspect;

    // --- 0. Subtle Initial Rays (fades to pure #050505 dark background before face completes) ---
    const rayGeo = new THREE.PlaneGeometry(14, 10);
    const rayMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uIntensity: { value: 0.0 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uIntensity;
        varying vec2 vUv;
        void main() {
          vec2 p = vUv - 0.5;
          float r = length(p);
          float ang = atan(p.y, p.x);
          float rays = 0.5 + 0.5 * sin(ang * 8.0 + uTime * 0.35);
          float glow = exp(-r * 4.5) * (0.5 + 0.5 * rays);
          vec3 col = mix(vec3(0.35, 0.22, 0.08), vec3(0.83, 0.69, 0.22), glow);
          gl_FragColor = vec4(col, glow * uIntensity * 0.28);
        }
      `,
    });
    const rayMesh = new THREE.Mesh(rayGeo, rayMat);
    rayMesh.position.z = -2.2;
    scene.add(rayMesh);

    // --- 1. BackgroundDustParticles (kept delicate & sparse against deep #050505 black) ---
    const bgCount = lowPower ? 450 : 950;
    const bgPos = new Float32Array(bgCount * 3);
    const bgSeed = new Float32Array(bgCount * 3);
    for (let i = 0; i < bgCount; i++) {
      bgPos[i * 3] = (Math.random() - 0.5) * 11;
      bgPos[i * 3 + 1] = (Math.random() - 0.5) * 7.5;
      bgPos[i * 3 + 2] = (Math.random() - 0.5) * 6 - 0.8;
      bgSeed[i * 3] = 0.4 + Math.random() * 1.4;
      bgSeed[i * 3 + 1] = Math.random() * Math.PI * 2;
      bgSeed[i * 3 + 2] = 0.25 + Math.random() * 0.55;
    }
    const bgGeo = new THREE.BufferGeometry();
    bgGeo.setAttribute('position', new THREE.BufferAttribute(bgPos, 3));
    bgGeo.setAttribute('aSeed', new THREE.BufferAttribute(bgSeed, 3));
    const bgMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
        uAudio: { value: 0.1 },
      },
      vertexShader: `
        attribute vec3 aSeed;
        uniform float uTime;
        uniform float uAudio;
        varying float vAlpha;
        void main() {
          vec3 p = position;
          p.y += sin(uTime * 0.3 + aSeed.y) * 0.15;
          p.x += cos(uTime * 0.22 + aSeed.y * 1.3) * 0.12;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = (aSeed.x * 11.0 * (1.0 + uAudio * 0.4)) / max(1.0, -mv.z);
          float twinkle = 0.4 + 0.6 * sin(uTime * (1.4 + aSeed.z * 1.8) + aSeed.y);
          vAlpha = aSeed.z * twinkle;
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          float soft = pow(1.0 - d * 2.0, 2.4);
          vec3 col = mix(vec3(0.83, 0.69, 0.22), vec3(1.0, 0.96, 0.85), soft);
          gl_FragColor = vec4(col, soft * vAlpha * uOpacity);
        }
      `,
    });
    const bgDust = new THREE.Points(bgGeo, bgMat);
    scene.add(bgDust);

    // --- 2. GoldenVortexParticles ---
    const vortexCount = lowPower ? 750 : 1800;
    const vData = new Float32Array(vortexCount * 4);
    const vDummyPos = new Float32Array(vortexCount * 3);
    for (let i = 0; i < vortexCount; i++) {
      vData[i * 4] = 0.25 + Math.random() * 2.9;
      vData[i * 4 + 1] = Math.random() * Math.PI * 2;
      vData[i * 4 + 2] = (Math.random() - 0.5) * 3.8;
      vData[i * 4 + 3] = 0.6 + Math.random() * 1.4;
    }
    const vGeo = new THREE.BufferGeometry();
    vGeo.setAttribute('position', new THREE.BufferAttribute(vDummyPos, 3));
    vGeo.setAttribute('aVortex', new THREE.BufferAttribute(vData, 4));
    const vMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uVortexMix: { value: 0 },
        uPullIn: { value: 0 },
        uOpacity: { value: 0 },
      },
      vertexShader: `
        attribute vec4 aVortex;
        uniform float uTime;
        uniform float uVortexMix;
        uniform float uPullIn;
        varying float vGlow;
        void main() {
          float r = aVortex.x * (1.0 - uPullIn * 0.78);
          float ang = aVortex.y + uTime * aVortex.w * (0.45 + uVortexMix * 1.85);
          vec3 p = vec3(
            cos(ang) * r,
            aVortex.z * (1.0 - uPullIn * 0.45) + sin(ang * 2.0) * 0.18,
            sin(ang) * r * 0.65
          );
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = (15.0 * (0.6 + 0.5 * uVortexMix)) / max(1.0, -mv.z);
          vGlow = 0.45 + 0.55 * sin(ang + uTime * 2.0);
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        varying float vGlow;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          float soft = pow(1.0 - d * 2.0, 2.2);
          vec3 col = mix(vec3(0.83, 0.69, 0.22), vec3(1.0, 0.94, 0.75), soft);
          gl_FragColor = vec4(col, soft * vGlow * uOpacity);
        }
      `,
    });
    const vortexPoints = new THREE.Points(vGeo, vMat);
    scene.add(vortexPoints);

    // --- 3. WordFormationParticles (Uniform size, HarfBuzz Word Atlas) ---
    const allWords = layoutData.words || [];
    const wordStep = lowPower ? Math.max(1, Math.floor(allWords.length / 950)) : 1;
    const words = allWords.filter((_, idx) => idx % wordStep === 0);
    const wCount = words.length;

    const baseQuad = new THREE.PlaneGeometry(1, 1);
    const instGeo = new THREE.InstancedBufferGeometry();
    instGeo.index = baseQuad.index;
    instGeo.attributes.position = baseQuad.attributes.position;
    instGeo.attributes.uv = baseQuad.attributes.uv;
    instGeo.instanceCount = wCount;

    const aStartPos = new Float32Array(wCount * 3);
    const aTargetPos = new Float32Array(wCount * 3);
    const aSizeAngle = new Float32Array(wCount * 3);
    const aUvRect = new Float32Array(wCount * 4);
    const aStageSeed = new Float32Array(wCount * 3);
    const aColor = new Float32Array(wCount * 3);

    const tmpCol = new THREE.Color();
    for (let i = 0; i < wCount; i++) {
      const w = words[i];
      const ang = Math.random() * Math.PI * 2;
      const rad = 1.6 + Math.random() * 3.2;
      aStartPos[i * 3] = Math.cos(ang) * rad;
      aStartPos[i * 3 + 1] = (Math.random() - 0.5) * 4.2;
      aStartPos[i * 3 + 2] = Math.sin(ang) * rad * 0.9;

      aTargetPos[i * 3] = w.nx * PORTRAIT_H;
      aTargetPos[i * 3 + 1] = w.ny * PORTRAIT_H;
      aTargetPos[i * 3 + 2] = 0.0;

      // Uniform typography scale matching portrait_gold.png
      const worldW = Math.max(0.06, w.nw * PORTRAIT_H);
      const worldH = Math.max(0.018, w.nh * PORTRAIT_H);
      aSizeAngle[i * 3] = worldW;
      aSizeAngle[i * 3 + 1] = worldH;
      aSizeAngle[i * 3 + 2] = 0.0;

      const entry = atlasByLangId.get(w.lang_id) || atlasMeta.entries[0];
      aUvRect[i * 4] = entry.u0;
      aUvRect[i * 4 + 1] = entry.v0;
      aUvRect[i * 4 + 2] = entry.u1 - entry.u0;
      aUvRect[i * 4 + 3] = entry.v1 - entry.v0;

      aStageSeed[i * 3] = (w.stage - 1) / 5.0;
      aStageSeed[i * 3 + 1] = Math.random();
      aStageSeed[i * 3 + 2] = w.lum;

      tmpCol.set(w.color || '#F5D98A');
      aColor[i * 3] = tmpCol.r;
      aColor[i * 3 + 1] = tmpCol.g;
      aColor[i * 3 + 2] = tmpCol.b;
    }

    instGeo.setAttribute('aStartPos', new THREE.InstancedBufferAttribute(aStartPos, 3));
    instGeo.setAttribute('aTargetPos', new THREE.InstancedBufferAttribute(aTargetPos, 3));
    instGeo.setAttribute('aSizeAngle', new THREE.InstancedBufferAttribute(aSizeAngle, 3));
    instGeo.setAttribute('aUvRect', new THREE.InstancedBufferAttribute(aUvRect, 4));
    instGeo.setAttribute('aStageSeed', new THREE.InstancedBufferAttribute(aStageSeed, 3));
    instGeo.setAttribute('aColor', new THREE.InstancedBufferAttribute(aColor, 3));

    const wordMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uAtlas: { value: atlasTex },
        uTime: { value: 0 },
        uAppear: { value: 0 },
        uAssemble: { value: 0 },
        uScanY: { value: 3.0 },
        uScanActive: { value: 0 },
        uFadeOutWords: { value: 1.0 },
        uMonochrome: { value: 0.0 },
      },
      vertexShader: `
        attribute vec3 aStartPos;
        attribute vec3 aTargetPos;
        attribute vec3 aSizeAngle;
        attribute vec4 aUvRect;
        attribute vec3 aStageSeed;
        attribute vec3 aColor;

        uniform float uTime;
        uniform float uAppear;
        uniform float uAssemble;
        uniform float uScanY;
        uniform float uScanActive;

        varying vec2 vUv;
        varying vec3 vColor;
        varying float vAlpha;
        varying float vScanGlow;

        float easeOutCubic(float t) {
          float f = 1.0 - t;
          return 1.0 - f * f * f;
        }

        void main() {
          float stageDelay = aStageSeed.x * 0.48 + aStageSeed.y * 0.14;
          float localT = clamp((uAssemble - stageDelay) / 0.38, 0.0, 1.0);
          float e = easeOutCubic(localT);

          float swirlAngle = (1.0 - e) * (uTime * 0.65 + aStageSeed.y * 6.283);
          vec3 swirledStart = vec3(
            aStartPos.x * cos(swirlAngle) - aStartPos.z * sin(swirlAngle),
            aStartPos.y + sin(uTime * 0.9 + aStageSeed.y * 10.0) * 0.14 * (1.0 - e),
            aStartPos.x * sin(swirlAngle) + aStartPos.z * cos(swirlAngle)
          );

          vec3 mid = mix(swirledStart, aTargetPos, 0.5) + vec3(
            sin(aStageSeed.y * 12.0) * 0.4,
            0.3 * cos(aStageSeed.y * 9.0),
            0.45
          ) * (1.0 - e);

          vec3 posA = mix(swirledStart, mid, e);
          vec3 posB = mix(mid, aTargetPos, e);
          vec3 center = mix(posA, posB, e);

          float scaleMul = mix(1.6, 1.0, e);
          float rot = mix((aStageSeed.y - 0.5) * 1.1, aSizeAngle.z, e);

          vec2 quadPos = position.xy * aSizeAngle.xy * scaleMul;
          float cr = cos(rot);
          float sr = sin(rot);
          vec2 rotated = vec2(
            quadPos.x * cr - quadPos.y * sr,
            quadPos.x * sr + quadPos.y * cr
          );

          vec3 finalPos = center + vec3(rotated, 0.0);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(finalPos, 1.0);

          vUv = aUvRect.xy + uv * aUvRect.zw;
          vColor = aColor;

          float appearGate = smoothstep(0.0, 0.4, uAppear - aStageSeed.y * 0.35);
          vAlpha = appearGate * (0.28 + 0.72 * max(aStageSeed.z, e * 0.85));

          float scanDist = abs(center.y - uScanY);
          vScanGlow = uScanActive * exp(-scanDist * 7.5);
        }
      `,
      fragmentShader: `
        uniform sampler2D uAtlas;
        uniform float uFadeOutWords;
        uniform float uMonochrome;
        varying vec2 vUv;
        varying vec3 vColor;
        varying float vAlpha;
        varying float vScanGlow;

        void main() {
          vec4 tex = texture2D(uAtlas, vUv);
          float a = tex.a * vAlpha * uFadeOutWords;
          if (a < 0.015) discard;
          vec3 monoCol = vec3(dot(vColor, vec3(0.299, 0.587, 0.114)));
          vec3 baseCol = mix(vColor, monoCol, uMonochrome);
          vec3 scanCol = mix(baseCol, vec3(1.0, 0.97, 0.88), vScanGlow * 0.95);
          gl_FragColor = vec4(scanCol * (1.0 + vScanGlow * 1.2), a);
        }
      `,
    });
    const wordMesh = new THREE.Mesh(instGeo, wordMat);
    wordMesh.frustumCulled = false;
    scene.add(wordMesh);

    // --- 4. FacialHighlightParticles ---
    const hlCount = lowPower ? 220 : 600;
    const hlPos = new Float32Array(hlCount * 3);
    const hlPhase = new Float32Array(hlCount);
    for (let i = 0; i < hlCount; i++) {
      const w = words[Math.floor(Math.random() * wCount)] || { nx: 0, ny: 0 };
      hlPos[i * 3] = w.nx * PORTRAIT_H + (Math.random() - 0.5) * 0.05;
      hlPos[i * 3 + 1] = w.ny * PORTRAIT_H + (Math.random() - 0.5) * 0.05;
      hlPos[i * 3 + 2] = 0.05 + Math.random() * 0.08;
      hlPhase[i] = Math.random() * Math.PI * 2;
    }
    const hlGeo = new THREE.BufferGeometry();
    hlGeo.setAttribute('position', new THREE.BufferAttribute(hlPos, 3));
    hlGeo.setAttribute('aPhase', new THREE.BufferAttribute(hlPhase, 1));
    const hlMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 }, uScanY: { value: 3.0 }, uScanActive: { value: 0 } },
      vertexShader: `
        attribute float aPhase;
        uniform float uTime;
        uniform float uScanY;
        uniform float uScanActive;
        varying float vSpark;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          float s = 0.5 + 0.5 * sin(uTime * 3.0 + aPhase);
          float scan = uScanActive * exp(-abs(position.y - uScanY) * 8.0);
          gl_PointSize = (9.0 * s + 14.0 * scan) / max(1.0, -mv.z);
          vSpark = s * 0.5 + scan * 1.1;
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        varying float vSpark;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          float soft = pow(1.0 - d * 2.0, 2.6);
          gl_FragColor = vec4(1.0, 0.92, 0.68, soft * vSpark * uOpacity);
        }
      `,
    });
    const highlightPoints = new THREE.Points(hlGeo, hlMat);
    scene.add(highlightPoints);

    // --- 5. GoldenLightTrails ---
    const trailCount = lowPower ? 100 : 240;
    const trailPos = new Float32Array(trailCount * 3);
    const trailSeed = new Float32Array(trailCount * 2);
    for (let i = 0; i < trailCount; i++) {
      trailSeed[i * 2] = 0.6 + Math.random() * 2.0;
      trailSeed[i * 2 + 1] = Math.random() * Math.PI * 2;
    }
    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3));
    trailGeo.setAttribute('aTrail', new THREE.BufferAttribute(trailSeed, 2));
    const trailMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 } },
      vertexShader: `
        attribute vec2 aTrail;
        uniform float uTime;
        varying float vA;
        void main() {
          float ang = aTrail.y + uTime * 2.4;
          vec3 p = vec3(cos(ang) * aTrail.x, sin(ang * 0.7) * 1.4, sin(ang) * aTrail.x * 0.5);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = 13.0 / max(1.0, -mv.z);
          vA = 0.5 + 0.5 * sin(ang * 3.0);
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        varying float vA;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          gl_FragColor = vec4(0.96, 0.85, 0.54, pow(1.0 - d * 2.0, 2.2) * vA * uOpacity);
        }
      `,
    });
    const lightTrails = new THREE.Points(trailGeo, trailMat);
    scene.add(lightTrails);

    // --- 6. Completed Razor-Sharp Uniform Typographic Portrait Plane (NO circle!) ---
    const pPlaneGeo = new THREE.PlaneGeometry(PORTRAIT_W, PORTRAIT_H);
    const pPlaneMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uGoldTex: { value: goldPortraitTex },
        uMonoTex: { value: monoPortraitTex },
        uMixMono: { value: 0.0 },
        uOpacity: { value: 0.0 },
        uScanY: { value: 3.0 },
        uScanActive: { value: 0.0 },
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform sampler2D uGoldTex;
        uniform sampler2D uMonoTex;
        uniform float uMixMono;
        uniform float uOpacity;
        uniform float uScanY;
        uniform float uScanActive;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          vec3 gCol = texture2D(uGoldTex, vUv).rgb;
          vec3 mCol = texture2D(uMonoTex, vUv).rgb;
          vec3 col = mix(gCol, mCol, uMixMono);
          float scanBand = uScanActive * exp(-abs(vWorldPos.y - uScanY) * 14.0);
          col += vec3(1.0, 0.94, 0.72) * scanBand * 0.55;
          float lum = max(col.r, max(col.g, col.b));
          float alpha = smoothstep(0.015, 0.06, lum) * uOpacity;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    const portraitPlane = new THREE.Mesh(pPlaneGeo, pPlaneMat);
    portraitPlane.position.z = 0.04;
    scene.add(portraitPlane);

    // Horizontal Luminous Scanning Bar Mesh
    const scanBarGeo = new THREE.PlaneGeometry(PORTRAIT_W * 1.15, 0.045);
    const scanBarMat = new THREE.MeshBasicMaterial({
      color: 0xfff8e7,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const scanBar = new THREE.Mesh(scanBarGeo, scanBarMat);
    scanBar.position.z = 0.14;
    scene.add(scanBar);

    // --- 7. FinalSparkleParticles (delicate ambient embers around edges, never hiding face) ---
    const spCount = lowPower ? 80 : 200;
    const spPos = new Float32Array(spCount * 3);
    for (let i = 0; i < spCount; i++) {
      spPos[i * 3] = (Math.random() - 0.5) * 5.2;
      spPos[i * 3 + 1] = (Math.random() - 0.5) * 4.2;
      spPos[i * 3 + 2] = 0.18 + Math.random() * 0.5;
    }
    const spGeo = new THREE.BufferGeometry();
    spGeo.setAttribute('position', new THREE.BufferAttribute(spPos, 3));
    const spMat = new THREE.PointsMaterial({
      color: 0xf5d98a,
      size: 0.024,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const finalSparkles = new THREE.Points(spGeo, spMat);
    scene.add(finalSparkles);

    // Showcase zoom target (English & Tamil words on his face)
    const sz = layoutData.showcase_zoom || { nx: 0.017, ny: 0.155 };
    const zoomWorldX = sz.nx * PORTRAIT_H;
    const zoomWorldY = sz.ny * PORTRAIT_H;

    // --- GSAP Master Timeline: Reconstruction + 5s Tamil/English Zoom + Auto Grand Reveal ---
    const tlState = { sec: 0 };
    const tl = gsap.timeline({
      onUpdate: () => {
        setTimelineSec(tlState.sec);
      },
    });

    if (skipIntroAnimation) {
      bgMat.uniforms.uOpacity.value = 0.28;
      rayMat.uniforms.uIntensity.value = 0.0;
      wordMat.uniforms.uAppear.value = 1.0;
      wordMat.uniforms.uAssemble.value = 1.0;
      wordMat.uniforms.uFadeOutWords.value = 0.0;
      pPlaneMat.uniforms.uOpacity.value = 1.0;
      spMat.opacity = 0.32;
      hlMat.uniforms.uOpacity.value = 0.0;
      tlState.sec = 21;
      setTimelineSec(21);
      setAnimDone(true);
    } else {
      soundtrack.setSection('dust');

      tl.to(tlState, { sec: 31, duration: 31, ease: 'none' }, 0)
        // 0-3s: Pure black -> Golden dust awakens
        .to(bgMat.uniforms.uOpacity, { value: 0.85, duration: 2.6, ease: 'power2.out' }, 0.1)
        .to(rayMat.uniforms.uIntensity, { value: 0.45, duration: 2.5, ease: 'power2.inOut' }, 0.5)

        // 3-6s: Vortex & trails
        .add(() => soundtrack.setSection('vortex'), 3.0)
        .to(vMat.uniforms.uOpacity, { value: 0.85, duration: 1.4, ease: 'power2.out' }, 3.0)
        .to(vMat.uniforms.uVortexMix, { value: 1.0, duration: 3.0, ease: 'power1.inOut' }, 3.0)
        .to(trailMat.uniforms.uOpacity, { value: 0.7, duration: 1.6 }, 3.4)

        // 6-9s: Words materialize out of dust
        .add(() => soundtrack.triggerSfx('sparkle'), 6.2)
        .add(() => soundtrack.triggerSfx('sparkle'), 7.4)
        .to(wordMat.uniforms.uAppear, { value: 1.0, duration: 2.5, ease: 'power2.out' }, 6.0)
        .to(vMat.uniforms.uPullIn, { value: 1.0, duration: 4.5, ease: 'power2.inOut' }, 6.5)

        // 9-16s: Words fly into uniform portrait rows & fade background dark for max contrast
        .to(wordMat.uniforms.uAssemble, { value: 1.0, duration: 7.0, ease: 'power2.inOut' }, 9.0)
        .to(rayMat.uniforms.uIntensity, { value: 0.0, duration: 3.5, ease: 'power2.out' }, 11.5)
        .to(bgMat.uniforms.uOpacity, { value: 0.28, duration: 3.5, ease: 'power2.out' }, 13.0)
        .to(hlMat.uniforms.uOpacity, { value: 0.65, duration: 2.0 }, 12.0)
        .to(vMat.uniforms.uOpacity, { value: 0.0, duration: 2.5 }, 13.0)
        .to(trailMat.uniforms.uOpacity, { value: 0.0, duration: 2.2 }, 13.5)

        // 16-18.8s: Golden Scanning Beam
        .add(() => soundtrack.setSection('scan'), 16.0)
        .to(wordMat.uniforms.uScanActive, { value: 1.0, duration: 0.3 }, 16.0)
        .to(pPlaneMat.uniforms.uScanActive, { value: 1.0, duration: 0.3 }, 16.0)
        .to(hlMat.uniforms.uScanActive, { value: 1.0, duration: 0.3 }, 16.0)
        .to(scanBarMat, { opacity: 0.85, duration: 0.3 }, 16.0)
        .fromTo(
          wordMat.uniforms.uScanY,
          { value: PORTRAIT_H * 0.56 },
          {
            value: -PORTRAIT_H * 0.56,
            duration: 2.7,
            ease: 'power1.inOut',
            onUpdate: () => {
              const y = wordMat.uniforms.uScanY.value;
              pPlaneMat.uniforms.uScanY.value = y;
              hlMat.uniforms.uScanY.value = y;
              scanBar.position.y = y;
            },
          },
          16.0
        )
        // Crossfade cleanly from instanced atlas words to razor-sharp uniform portrait plane
        .to(pPlaneMat.uniforms.uOpacity, { value: 1.0, duration: 1.8, ease: 'power2.inOut' }, 17.0)
        .to(wordMat.uniforms.uFadeOutWords, { value: 0.0, duration: 1.6, ease: 'power2.out' }, 17.4)
        .to(hlMat.uniforms.uOpacity, { value: 0.0, duration: 1.4 }, 18.0)
        .to(scanBarMat, { opacity: 0.0, duration: 0.5 }, 18.5)
        .to(wordMat.uniforms.uScanActive, { value: 0.0, duration: 0.4 }, 18.6)
        .to(pPlaneMat.uniforms.uScanActive, { value: 0.0, duration: 0.4 }, 18.6)
        .to(hlMat.uniforms.uScanActive, { value: 0.0, duration: 0.4 }, 18.6)

        // 19s: Settled full portrait
        .add(() => {
          soundtrack.setSection('portrait');
          setAnimDone(true);
        }, 19.0)
        .to(spMat, { opacity: 0.34, duration: 1.6 }, 19.0)

        // 21.2s -> 27.6s: Zoom into Tamil & English greetings at their EXACT portrait location,
        // pop the magnified badge out from that spot for 5 seconds, shrink it back in, then zoom out!
        .add(() => {
          if (!autoFlowRef.current) return;
          setZoomSpotlightActive(true);
          soundtrack.triggerSfx('chime');
          requestAnimationFrame(() => {
            if (spotlightCardRef.current) {
              gsap.fromTo(
                spotlightCardRef.current,
                { opacity: 0, scale: 0.25, y: -12 },
                { opacity: 1, scale: 1, y: 0, duration: 0.75, ease: 'back.out(1.6)', delay: 0.55 }
              );
            }
          });
        }, 21.2)
        .to(
          camTargetRef.current,
          { x: zoomWorldX, y: zoomWorldY - 0.14, z: 1.55, duration: 1.25, ease: 'power3.inOut' },
          21.2
        )
        // Shrink spotlight back into the exact face coordinates right before zooming out
        .add(() => {
          if (spotlightCardRef.current) {
            gsap.to(spotlightCardRef.current, {
              opacity: 0,
              scale: 0.25,
              y: -12,
              duration: 0.55,
              ease: 'power2.in',
            });
          }
        }, 27.0)
        // Hold 5 full seconds (22.45 -> 27.45), then zoom smoothly back to full portrait
        .to(
          camTargetRef.current,
          { x: 0, y: 0, z: 5.15, duration: 1.35, ease: 'power3.inOut' },
          27.55
        )
        .add(() => {
          setZoomSpotlightActive(false);
        }, 28.25)
        // 30.6s: Automatically trigger Grand Birthday Reveal!
        .add(() => {
          if (autoFlowRef.current && onAutoGrandReveal) {
            onAutoGrandReveal();
          }
        }, 30.6);
    }

    const onResize = () => {
      const nw = container.clientWidth || window.innerWidth;
      const nh = container.clientHeight || window.innerHeight;
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
      composer.setSize(nw, nh);
    };
    window.addEventListener('resize', onResize);

    let raf = 0;
    const clock = new THREE.Clock();
    const projVec = new THREE.Vector3();
    const animate = () => {
      const t = clock.getElapsedTime();
      const tel = soundtrack.getTelemetry();

      rayMat.uniforms.uTime.value = t;
      bgMat.uniforms.uTime.value = t;
      bgMat.uniforms.uAudio.value = tel.energy;
      vMat.uniforms.uTime.value = t;
      wordMat.uniforms.uTime.value = t;
      hlMat.uniforms.uTime.value = t;
      trailMat.uniforms.uTime.value = t;

      const targetMono = variantRef.current === 'monochrome' ? 1.0 : 0.0;
      pPlaneMat.uniforms.uMixMono.value += (targetMono - pPlaneMat.uniforms.uMixMono.value) * 0.14;
      wordMat.uniforms.uMonochrome.value = pPlaneMat.uniforms.uMixMono.value;

      bloomPass.strength = (lowPower ? 0.16 : 0.24) + tel.bass * 0.16;

      if (autoFlowRef.current) {
        camera.position.x += (camTargetRef.current.x - camera.position.x) * 0.1;
        camera.position.y += (camTargetRef.current.y - camera.position.y) * 0.1;
        camera.position.z += (camTargetRef.current.z - camera.position.z) * 0.1;
        camera.lookAt(camera.position.x * 0.96, camera.position.y * 0.96, 0);
      } else {
        const zTarget = animDoneRef.current ? 5.15 / zoomRef.current : 5.15;
        const pxTarget = animDoneRef.current ? -panRef.current.x * 0.004 : Math.sin(t * 0.3) * 0.08;
        const pyTarget = animDoneRef.current ? panRef.current.y * 0.004 : Math.cos(t * 0.22) * 0.05;
        camera.position.z += (zTarget - camera.position.z) * 0.1;
        camera.position.x += (pxTarget - camera.position.x) * 0.1;
        camera.position.y += (pyTarget - camera.position.y) * 0.1;
        camera.lookAt(pxTarget * 0.65, pyTarget * 0.65, 0);
      }

      // Project exact 3D portrait coordinate of Tamil & English onto screen
      if (zoomSpotlightActiveRef.current && spotlightAnchorRef.current) {
        const rect = container.getBoundingClientRect();
        projVec.set(zoomWorldX, zoomWorldY, 0.04).project(camera);
        const sx = rect.left + (projVec.x * 0.5 + 0.5) * rect.width;
        const sy = rect.top + (-projVec.y * 0.5 + 0.5) * rect.height;
        spotlightAnchorRef.current.style.left = `${sx.toFixed(1)}px`;
        spotlightAnchorRef.current.style.top = `${sy.toFixed(1)}px`;
      }

      finalSparkles.rotation.y = Math.sin(t * 0.14) * 0.06;

      composer.render();
      raf = requestAnimationFrame(animate);
    };
    animate();

    return () => {
      cancelAnimationFrame(raf);
      tl.kill();
      window.removeEventListener('resize', onResize);
      atlasTex.dispose();
      goldPortraitTex.dispose();
      monoPortraitTex.dispose();
      baseQuad.dispose();
      instGeo.dispose();
      pPlaneGeo.dispose();
      rayGeo.dispose();
      bgGeo.dispose();
      vGeo.dispose();
      hlGeo.dispose();
      trailGeo.dispose();
      scanBarGeo.dispose();
      spGeo.dispose();
      composer.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [layoutData, atlasMeta, lowPower, replayNonce, skipIntroAnimation, atlasByLangId, onAutoGrandReveal]);

  const handlePointerMove = (e) => {
    if (!animDone || zoomSpotlightActive || !portraitWrapRef.current) return;
    const rect = portraitWrapRef.current.getBoundingClientRect();
    const aspect = layoutData?.aspect || 0.75;
    const planeH = rect.height * 0.76 * zoom;
    const planeW = planeH * aspect;
    const cx = rect.left + rect.width / 2 + pan.x;
    const cy = rect.top + rect.height / 2 + pan.y;
    const px = (e.clientX - (cx - planeW / 2)) / planeW;
    const py = (e.clientY - (cy - planeH / 2)) / planeH;

    if (px < 0 || px > 1 || py < 0 || py > 1) {
      setHoveredWord(null);
      return;
    }
    const found = findNearestWord(px, py);
    setHoveredWord(found);
    setHoverScreenPos({ x: e.clientX, y: e.clientY });
  };

  const handlePointerClick = () => {
    if (animDone && hoveredWord) {
      autoFlowRef.current = false;
      setClickedWord(hoveredWord);
      soundtrack.triggerSfx('chime');
    }
  };

  const handleSkipAnimation = () => {
    autoFlowRef.current = false;
    setZoomSpotlightActive(false);
    setReplayNonce((n) => n + 1);
    setAnimDone(true);
    setTimelineSec(21);
    soundtrack.setSection('portrait');
  };

  const handleReplay = () => {
    autoFlowRef.current = true;
    setClickedWord(null);
    setHoveredWord(null);
    setZoomSpotlightActive(false);
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setAnimDone(false);
    setTimelineSec(0);
    setReplayNonce((n) => n + 1);
  };

  const clickedLangInfo = clickedWord ? langById.get(clickedWord.lang_id) : null;
  const showcaseInfo = layoutData?.showcase_zoom;

  return (
    <section
      ref={portraitWrapRef}
      onMouseMove={handlePointerMove}
      onClick={handlePointerClick}
      className="relative w-full min-h-screen bg-[#050505] overflow-hidden select-none"
      aria-label="120-Language Typographic Portrait Reconstruction"
    >
      {!webglFailed ? (
        <div ref={mountRef} className="absolute inset-0 w-full h-full" />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center p-6">
          <img
            src={variant === 'gold' ? '/generated/portrait_gold.png' : '/generated/portrait_monochrome.png'}
            alt="120-language typographic portrait of DD"
            style={{ transform: `scale(${zoom}) translate(${pan.x}px, ${pan.y}px)` }}
            className="max-h-[84vh] w-auto object-contain transition-transform duration-300"
          />
        </div>
      )}

      {/* Top Status & Controls */}
      <div className="relative z-20 flex flex-wrap items-center justify-between gap-2.5 px-4 sm:px-6 md:px-10 pt-14 md:pt-14 pointer-events-none">
        <div className="pointer-events-auto">
          <p className="font-cinzel text-[10px] md:text-[11px] tracking-[0.28em] text-[#D4AF37] uppercase">
            {currentStageLabel}
          </p>
          <div className="mt-1.5 flex items-center gap-3">
            <div className="w-36 sm:w-52 h-[2px] bg-[#D4AF37]/20 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#6D481C] via-[#D4AF37] to-[#FFF8E7]"
                style={{ width: `${Math.min(100, (timelineSec / 31) * 100)}%` }}
              />
            </div>
            <span className="font-cinzel text-[11px] text-[#F5D98A] tabular-nums">
              {Math.min(31, Math.floor(timelineSec))}s
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2.5 pointer-events-auto">
          {!animDone && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleSkipAnimation();
              }}
              className="luxury-btn-ghost"
            >
              <SkipForward className="w-3.5 h-3.5" />
              <span>Skip Intro</span>
            </button>
          )}

          {animDone && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  autoFlowRef.current = false;
                  setVariant((v) => (v === 'gold' ? 'monochrome' : 'gold'));
                  soundtrack.triggerSfx('chime');
                }}
                className="luxury-btn-ghost"
              >
                <Contrast className="w-3.5 h-3.5" />
                <span>{variant === 'gold' ? 'GOLD EDITION' : 'MONOCHROME'}</span>
              </button>

              <div
                className="hidden sm:flex items-center gap-1 luxury-glass rounded-full px-2 py-1"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => {
                    autoFlowRef.current = false;
                    setZoomSpotlightActive(false);
                    setZoom((z) => Math.max(1, Number((z - 0.5).toFixed(1))));
                  }}
                  className="p-1.5 text-[#F5D98A] hover:text-[#FFF8E7]"
                  aria-label="Zoom out"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="font-cinzel text-[11px] text-[#FFF8E7] px-1 tabular-nums">
                  {zoom.toFixed(1)}x
                </span>
                <button
                  type="button"
                  onClick={() => {
                    autoFlowRef.current = false;
                    setZoomSpotlightActive(false);
                    setZoom((z) => Math.min(3.5, Number((z + 0.5).toFixed(1))));
                  }}
                  className="p-1.5 text-[#F5D98A] hover:text-[#FFF8E7]"
                  aria-label="Zoom in"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleReplay();
                }}
                className="luxury-btn-ghost"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Replay</span>
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  autoFlowRef.current = false;
                  onContinueToGlobe();
                }}
                className="luxury-btn py-2.5 px-5 text-[11px]"
              >
                <Globe2 className="w-3.5 h-3.5" />
                <span>120-LANGUAGE GLOBE</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* 5-Second Tamil & English Pop-Out Anchored Directly at Exact Word Location on Face */}
      {zoomSpotlightActive && showcaseInfo && (
        <div
          ref={spotlightAnchorRef}
          className="pointer-events-none fixed z-30"
          style={{ left: '50%', top: '44%', transform: 'translate(-50%, 0)' }}
        >
          {/* Glowing pinpoint box directly over the Tamil & English text on his cheek */}
          <div className="mx-auto -mt-4 w-36 sm:w-44 h-7 rounded-md border border-[#F5D98A]/90 bg-[#D4AF37]/10 shadow-[0_0_24px_rgba(245,217,138,0.65)]" />
          {/* Luminous vertical stem connecting exact spot to popped callout */}
          <div className="mx-auto w-px h-5 bg-gradient-to-b from-[#F5D98A] to-[#D4AF37]/40" />

          {/* Popped-out larger display card */}
          <div
            ref={spotlightCardRef}
            className="w-[88vw] max-w-md luxury-stage-card rounded-2xl px-5 py-4 sm:px-7 sm:py-5 text-center border border-[#F5D98A]/80 shadow-[0_0_65px_rgba(212,175,55,0.48)]"
          >
            <p className="font-cinzel text-[9px] sm:text-[10px] tracking-[0.28em] text-[#D4AF37] uppercase mb-2">
              Located on His Portrait · Tamil &amp; English
            </p>
            <div className="space-y-2">
              <div>
                <span className="font-cinzel text-[9px] tracking-[0.24em] text-[#F5D98A]/75 uppercase block">
                  தமிழ் · Tamil
                </span>
                <p className="text-xl sm:text-3xl font-bold text-[#FFF8E7] drop-shadow-[0_0_16px_rgba(245,217,138,0.7)]">
                  {showcaseInfo.tamil}
                </p>
              </div>
              <div className="h-px w-32 mx-auto bg-gradient-to-r from-transparent via-[#D4AF37]/60 to-transparent" />
              <div>
                <span className="font-cinzel text-[9px] tracking-[0.24em] text-[#F5D98A]/75 uppercase block">
                  English
                </span>
                <p className="font-playfair text-lg sm:text-2xl font-semibold text-gold-gradient">
                  {showcaseInfo.english}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Reveal Caption Overlay */}
      {animDone && !zoomSpotlightActive && (
        <div className="pointer-events-none fixed bottom-20 md:bottom-8 right-5 md:right-10 z-20 text-right max-w-sm">
          <p className="font-cinzel text-xs md:text-sm tracking-[0.25em] text-gold-gradient uppercase leading-relaxed">
            120 LANGUAGES.
            <br />
            ONE FACE.
            <br />
            ONE SPECIAL DAY.
          </p>
          <p className="font-editorial italic text-xs text-[#FFF8E7]/65 mt-1">
            Hover or click any word on DD’s portrait to inspect its language
          </p>
        </div>
      )}

      {/* Hover Tooltip */}
      {animDone && !zoomSpotlightActive && hoveredWord && !clickedWord && (
        <div
          className="fixed z-30 pointer-events-none luxury-glass rounded-xl px-3.5 py-2.5 max-w-[270px]"
          style={{
            left: Math.min(window.innerWidth - 285, hoverScreenPos.x + 18),
            top: Math.max(70, hoverScreenPos.y - 40),
          }}
        >
          <div className="flex items-center justify-between gap-3 text-[10px] font-cinzel tracking-widest text-[#D4AF37] uppercase">
            <span>{hoveredWord.language}</span>
            <span className="text-[#FFF8E7]/50">{hoveredWord.region}</span>
          </div>
          <p dir={hoveredWord.rtl ? 'rtl' : 'ltr'} className="text-base text-[#FFF8E7] font-medium mt-1">
            {hoveredWord.native_greeting}
          </p>
          <p className="font-editorial italic text-xs text-[#F5D98A]/80 mt-0.5">
            {hoveredWord.english_translation} · Click to expand
          </p>
        </div>
      )}

      {/* Clicked Word Modal */}
      {clickedWord && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          onClick={(e) => {
            e.stopPropagation();
            setClickedWord(null);
          }}
        >
          <div
            className="luxury-glass rounded-2xl p-6 md:p-8 max-w-md w-full text-center relative"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setClickedWord(null)}
              className="absolute top-4 right-4 text-[#F5D98A]/70 hover:text-[#FFF8E7]"
              aria-label="Close greeting dialog"
            >
              <X className="w-5 h-5" />
            </button>
            <div className="inline-flex items-center gap-2 text-xs font-cinzel tracking-[0.24em] text-[#D4AF37] uppercase mb-2">
              <Sparkles className="w-3.5 h-3.5" />
              <span>
                {clickedLangInfo?.flag || ''} {clickedWord.language} ({clickedWord.iso})
              </span>
            </div>
            <p
              dir={clickedWord.rtl ? 'rtl' : 'ltr'}
              className="font-playfair text-2xl sm:text-3xl text-[#FFF8E7] my-3 leading-snug"
            >
              {clickedWord.native_greeting}
            </p>
            <p className="font-editorial italic text-lg text-[#F5D98A]">
              “{clickedWord.english_translation}”
            </p>
            <div className="mt-4 pt-3 border-t border-[#D4AF37]/20 flex justify-center gap-4 text-[11px] font-cinzel tracking-widest text-[#FFF8E7]/60 uppercase">
              <span>Region: {clickedWord.region}</span>
              <span>·</span>
              <span>{clickedLangInfo?.country || 'Global'}</span>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
