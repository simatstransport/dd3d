import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import gsap from 'gsap';
import {
  ChevronLeft,
  ChevronRight,
  Globe2,
  Search,
  Shuffle,
  Sparkles,
  ArrowRight,
  ArrowLeft,
} from 'lucide-react';
import { soundtrack } from '../audio/soundtrack';

function latLngToVec3(lat, lng, radius = 1.0) {
  const phi = (90 - lat) * (Math.PI / 180);
  const theta = (lng + 180) * (Math.PI / 180);
  const x = -radius * Math.sin(phi) * Math.cos(theta);
  const z = radius * Math.sin(phi) * Math.sin(theta);
  const y = radius * Math.cos(phi);
  return new THREE.Vector3(x, y, z);
}

function createEarthTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  // Deep obsidian ocean
  const oceanGrad = ctx.createLinearGradient(0, 0, 0, 512);
  oceanGrad.addColorStop(0, '#09090b');
  oceanGrad.addColorStop(0.5, '#070a10');
  oceanGrad.addColorStop(1, '#09090b');
  ctx.fillStyle = oceanGrad;
  ctx.fillRect(0, 0, 1024, 512);

  // Stylized dark-gold continental silhouettes (rough artistic landmass polygons)
  const continents = [
    // North America
    [[140, 110], [270, 95], [320, 145], [270, 215], [235, 255], [195, 235], [155, 175]],
    // South America
    [[265, 270], [335, 285], [360, 345], [315, 435], [280, 445], [265, 360]],
    // Europe
    [[475, 110], [565, 105], [575, 170], [520, 185], [475, 165]],
    // Africa
    [[475, 195], [570, 200], [605, 270], [565, 375], [520, 390], [490, 305], [460, 245]],
    // Asia
    [[570, 95], [780, 100], [855, 155], [820, 240], [725, 275], [645, 255], [585, 200]],
    // Australia
    [[775, 325], [860, 330], [870, 395], [790, 400]],
    // Greenland
    [[345, 55], [420, 50], [405, 105], [350, 95]],
  ];

  ctx.fillStyle = 'rgba(109, 72, 28, 0.42)';
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.55)';
  ctx.lineWidth = 1.6;
  for (const poly of continents) {
    ctx.beginPath();
    poly.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Subtle gold graticule lines
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.14)';
  ctx.lineWidth = 0.8;
  for (let lon = 0; lon <= 1024; lon += 64) {
    ctx.beginPath();
    ctx.moveTo(lon, 0);
    ctx.lineTo(lon, 512);
    ctx.stroke();
  }
  for (let lat = 0; lat <= 512; lat += 42.66) {
    ctx.beginPath();
    ctx.moveTo(0, lat);
    ctx.lineTo(1024, lat);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export default function Globe120Scene({
  languages,
  lowPower,
  onBackToPortrait,
  onContinueToReveal,
}) {
  const mountRef = useRef(null);
  const globeGroupRef = useRef(null);
  const markerMeshesRef = useRef([]);
  const activeBeaconRef = useRef(null);

  const [selectedIdx, setSelectedIdx] = useState(0);
  const [search, setSearch] = useState('');
  const [webglFailed, setWebglFailed] = useState(false);

  const selectedLang = languages[selectedIdx] || languages[0];

  const filteredLanguages = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return languages;
    return languages.filter(
      (l) =>
        l.language.toLowerCase().includes(q) ||
        l.iso.toLowerCase().includes(q) ||
        l.country.toLowerCase().includes(q) ||
        l.native_greeting.toLowerCase().includes(q) ||
        l.script.toLowerCase().includes(q)
    );
  }, [languages, search]);

  const selectLanguageByIndex = (idx) => {
    const clamped = ((idx % languages.length) + languages.length) % languages.length;
    setSelectedIdx(clamped);
    soundtrack.triggerSfx('chime');
  };

  // Focus globe onto selected language coordinates
  useEffect(() => {
    if (!globeGroupRef.current || !selectedLang) return;
    const targetTheta = -((selectedLang.lng + 90) * (Math.PI / 180));
    const targetPhi = THREE.MathUtils.clamp((selectedLang.lat * Math.PI) / 180 * 0.65, -0.75, 0.75);

    gsap.to(globeGroupRef.current.rotation, {
      y: targetTheta,
      x: targetPhi,
      duration: 1.25,
      ease: 'power3.out',
    });

    if (activeBeaconRef.current) {
      const pos = latLngToVec3(selectedLang.lat, selectedLang.lng, 1.44);
      activeBeaconRef.current.position.copy(pos);
      activeBeaconRef.current.lookAt(pos.clone().multiplyScalar(2));
    }

    markerMeshesRef.current.forEach((m, i) => {
      const isSel = i === selectedIdx;
      m.scale.setScalar(isSel ? 2.1 : 1.0);
      m.material.color.setHex(isSel ? 0xfff8e7 : 0xd4af37);
    });
  }, [selectedIdx, selectedLang]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: !lowPower, alpha: true, powerPreference: 'high-performance' });
    } catch {
      setWebglFailed(true);
      return;
    }

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, lowPower ? 1.25 : 2));
    renderer.setSize(w, h);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 100);
    camera.position.set(0, 0.15, 4.35);

    scene.add(new THREE.AmbientLight(0xfff8e7, 0.7));
    const keyLight = new THREE.DirectionalLight(0xf5d98a, 2.2);
    keyLight.position.set(4, 3, 5);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x6d481c, 1.4);
    rimLight.position.set(-4, -2, -3);
    scene.add(rimLight);

    // Cosmic Starfield
    const starCount = lowPower ? 600 : 1400;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const r = 10 + Math.random() * 18;
      const u = Math.random();
      const v = Math.random();
      const theta = 2 * Math.PI * u;
      const phi = Math.acos(2 * v - 1);
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      starPos[i * 3 + 2] = r * Math.cos(phi);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0xf5d98a,
      size: 0.045,
      transparent: true,
      opacity: 0.7,
    });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);

    // Globe Group
    const globeGroup = new THREE.Group();
    globeGroupRef.current = globeGroup;
    scene.add(globeGroup);

    const earthTex = createEarthTexture();
    const earthGeo = new THREE.SphereGeometry(1.4, 64, 64);
    const earthMat = new THREE.MeshStandardMaterial({
      map: earthTex,
      roughness: 0.55,
      metalness: 0.35,
      emissive: new THREE.Color(0x1f1406),
      emissiveIntensity: 0.35,
    });
    const earthMesh = new THREE.Mesh(earthGeo, earthMat);
    globeGroup.add(earthMesh);

    // Atmospheric Fresnel Glow Shell
    const atmoGeo = new THREE.SphereGeometry(1.48, 48, 48);
    const atmoMat = new THREE.ShaderMaterial({
      transparent: true,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      uniforms: {},
      vertexShader: `
        varying vec3 vNormal;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 vNormal;
        void main() {
          float intensity = pow(0.66 - dot(vNormal, vec3(0.0, 0.0, 1.0)), 3.2);
          gl_FragColor = vec4(0.83, 0.68, 0.22, 1.0) * intensity * 0.9;
        }
      `,
    });
    globeGroup.add(new THREE.Mesh(atmoGeo, atmoMat));

    // Golden Orbital Rings
    const ringConfigs = [
      { radius: 1.78, tiltX: 0.45, tiltZ: 0.22, opacity: 0.36 },
      { radius: 1.98, tiltX: -0.6, tiltZ: -0.35, opacity: 0.24 },
      { radius: 2.18, tiltX: 1.15, tiltZ: 0.12, opacity: 0.16 },
    ];
    const rings = ringConfigs.map((cfg) => {
      const rGeo = new THREE.TorusGeometry(cfg.radius, 0.0045, 12, 140);
      const rMat = new THREE.MeshBasicMaterial({
        color: 0xf5d98a,
        transparent: true,
        opacity: cfg.opacity,
      });
      const ring = new THREE.Mesh(rGeo, rMat);
      ring.rotation.x = cfg.tiltX;
      ring.rotation.z = cfg.tiltZ;
      scene.add(ring);
      return ring;
    });

    // 120 Language Pins on Globe
    const pinGeo = new THREE.SphereGeometry(0.022, 10, 10);
    markerMeshesRef.current = languages.map((lang, idx) => {
      const pinMat = new THREE.MeshBasicMaterial({
        color: idx === 0 ? 0xfff8e7 : 0xd4af37,
      });
      const pin = new THREE.Mesh(pinGeo, pinMat);
      pin.position.copy(latLngToVec3(lang.lat, lang.lng, 1.415));
      pin.userData = { index: idx };
      globeGroup.add(pin);
      return pin;
    });

    // Animated light arcs connecting global regions
    const arcGroup = new THREE.Group();
    globeGroup.add(arcGroup);
    for (let i = 0; i < 18; i++) {
      const a = languages[(i * 7) % languages.length];
      const b = languages[(i * 13 + 5) % languages.length];
      const p1 = latLngToVec3(a.lat, a.lng, 1.41);
      const p2 = latLngToVec3(b.lat, b.lng, 1.41);
      const mid = p1.clone().add(p2).multiplyScalar(0.5).normalize().multiplyScalar(1.75 + (i % 3) * 0.12);
      const curve = new THREE.QuadraticBezierCurve3(p1, mid, p2);
      const curveGeo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(32));
      const curveMat = new THREE.LineBasicMaterial({
        color: 0xf5d98a,
        transparent: true,
        opacity: 0.24,
      });
      arcGroup.add(new THREE.Line(curveGeo, curveMat));
    }

    // Active Pulsing Beacon Ring
    const beaconGeo = new THREE.RingGeometry(0.045, 0.068, 32);
    const beaconMat = new THREE.MeshBasicMaterial({
      color: 0xfff8e7,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
    });
    const beacon = new THREE.Mesh(beaconGeo, beaconMat);
    activeBeaconRef.current = beacon;
    globeGroup.add(beacon);

    // Drag to rotate + click pin raycasting
    let dragging = false;
    let prevX = 0;
    let prevY = 0;
    let movedDist = 0;
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();

    const onDown = (e) => {
      dragging = true;
      movedDist = 0;
      prevX = e.clientX;
      prevY = e.clientY;
    };
    const onMove = (e) => {
      if (!dragging) return;
      const dx = e.clientX - prevX;
      const dy = e.clientY - prevY;
      movedDist += Math.hypot(dx, dy);
      globeGroup.rotation.y += dx * 0.0055;
      globeGroup.rotation.x = THREE.MathUtils.clamp(globeGroup.rotation.x + dy * 0.004, -1.1, 1.1);
      prevX = e.clientX;
      prevY = e.clientY;
    };
    const onUp = (e) => {
      if (dragging && movedDist < 6) {
        const rect = renderer.domElement.getBoundingClientRect();
        pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(markerMeshesRef.current);
        if (hits.length > 0) {
          selectLanguageByIndex(hits[0].object.userData.index);
        }
      }
      dragging = false;
    };

    renderer.domElement.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);

    const onResize = () => {
      const nw = container.clientWidth || window.innerWidth;
      const nh = container.clientHeight || window.innerHeight;
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    };
    window.addEventListener('resize', onResize);

    let raf = 0;
    const clock = new THREE.Clock();
    const animate = () => {
      const dt = clock.getDelta();
      const t = clock.getElapsedTime();
      const tel = soundtrack.getTelemetry();

      if (!dragging) {
        globeGroup.rotation.y += dt * 0.08;
      }
      stars.rotation.y += dt * 0.015;
      rings[0].rotation.z += dt * 0.12;
      rings[1].rotation.y -= dt * 0.09;
      rings[2].rotation.x += dt * 0.06;

      if (activeBeaconRef.current) {
        const pulse = 1.0 + 0.35 * Math.sin(t * 4.5) + tel.bass * 0.4;
        activeBeaconRef.current.scale.setScalar(pulse);
      }

      renderer.render(scene, camera);
      raf = requestAnimationFrame(animate);
    };
    animate();

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.dispose();
      earthTex.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [languages, lowPower]);

  return (
    <section
      className="relative w-full min-h-screen bg-[#050505] overflow-hidden flex flex-col justify-between pb-20 md:pb-6"
      aria-label="120-Language Rotating Earth"
    >
      {/* Top Header */}
      <header className="relative z-20 flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 md:px-10 pt-14 md:pt-14">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackToPortrait}
            className="luxury-btn-ghost"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Portrait</span>
          </button>
          <div>
            <p className="font-cinzel text-[10px] tracking-[0.28em] text-[#D4AF37] uppercase">
              Global Celebration
            </p>
            <h2 className="font-cinzel text-base md:text-xl text-gold-gradient tracking-wider">
              120 LANGUAGES AROUND THE WORLD
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="luxury-glass px-4 py-1.5 rounded-full font-cinzel text-xs md:text-sm tracking-[0.2em] text-[#F5D98A]">
            {String(selectedIdx + 1).padStart(2, '0')} / {String(languages.length).padStart(3, '0')}
          </div>
          <button type="button" onClick={onContinueToReveal} className="luxury-btn py-2.5 px-5 text-[11px]">
            <span>GRAND REVEAL</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* Main Split Stage: 3D Globe + Interactive Language Explorer */}
      <div className="relative z-10 flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 px-5 md:px-10 py-4 items-center">
        {/* Left/Center 3D Earth */}
        <div className="lg:col-span-7 relative flex flex-col items-center justify-center">
          <div className="relative w-full h-[36vh] sm:h-[46vh] lg:h-[70vh] flex items-center justify-center">
            {!webglFailed ? (
              <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />
            ) : (
              <div className="w-64 h-64 rounded-full border border-[#D4AF37]/50 flex flex-col items-center justify-center luxury-glass">
                <Globe2 className="w-16 h-16 text-[#D4AF37] mb-3" />
                <p className="font-cinzel text-xs tracking-widest text-[#F5D98A]">
                  {selectedLang.country}
                </p>
              </div>
            )}
          </div>

          {/* Active Greeting Card */}
          {selectedLang && (
            <div className="w-full max-w-lg mt-2 lg:mt-0 lg:absolute lg:bottom-2 lg:left-1/2 lg:-translate-x-1/2 luxury-glass rounded-2xl p-3.5 md:p-5 text-center pointer-events-auto">
              <div className="flex items-center justify-center gap-2 text-xs font-cinzel tracking-[0.22em] text-[#D4AF37] uppercase mb-1">
                <span>{selectedLang.flag}</span>
                <span>{selectedLang.language}</span>
                <span>·</span>
                <span>{selectedLang.country}</span>
              </div>
              <p
                dir={selectedLang.rtl ? 'rtl' : 'ltr'}
                className="font-playfair text-xl sm:text-2xl md:text-3xl text-[#FFF8E7] leading-snug my-1.5"
              >
                {selectedLang.native_greeting}
              </p>
              <p className="font-editorial italic text-sm text-[#F5D98A]/80">
                “{selectedLang.english_translation}” · Script: {selectedLang.script}
              </p>
            </div>
          )}
        </div>

        {/* Right: Browse / Search / Controls */}
        <div className="lg:col-span-5 luxury-glass rounded-2xl p-4 md:p-5 flex flex-col gap-3.5 max-h-[68vh]">
          {/* Next / Prev / Random */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => selectLanguageByIndex(selectedIdx - 1)}
              className="luxury-btn-ghost flex-1"
              aria-label="Previous language"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Prev</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const rand = Math.floor(Math.random() * languages.length);
                selectLanguageByIndex(rand);
              }}
              className="luxury-btn-ghost flex-1"
              aria-label="Random greeting"
            >
              <Shuffle className="w-3.5 h-3.5" />
              <span>Random</span>
            </button>
            <button
              type="button"
              onClick={() => selectLanguageByIndex(selectedIdx + 1)}
              className="luxury-btn-ghost flex-1"
              aria-label="Next language"
            >
              <span>Next</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Search */}
          <div className="relative">
            <Search className="w-4 h-4 text-[#D4AF37]/75 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search any of 120 languages, country or script…"
              className="w-full bg-[#050505]/70 border border-[#D4AF37]/30 rounded-full pl-10 pr-4 py-2 text-sm text-[#FFF8E7] placeholder:text-[#FFF8E7]/40 focus:outline-none focus:border-[#F5D98A]"
              aria-label="Search language"
            />
          </div>

          {/* Scrollable 120 Language Directory */}
          <div className="overflow-y-auto luxury-scroll pr-1 space-y-1.5 flex-1 min-h-[210px]">
            {filteredLanguages.map((lang) => {
              const realIdx = lang.id - 1;
              const active = realIdx === selectedIdx;
              return (
                <button
                  key={lang.id}
                  type="button"
                  onClick={() => selectLanguageByIndex(realIdx)}
                  className={`w-full text-left px-3.5 py-2.5 rounded-xl border transition flex items-center justify-between gap-3 ${
                    active
                      ? 'border-[#F5D98A]/75 bg-[#D4AF37]/18 shadow-[0_0_20px_rgba(212,175,55,0.2)]'
                      : 'border-[#D4AF37]/12 bg-white/[0.02] hover:border-[#D4AF37]/40 hover:bg-[#D4AF37]/8'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-cinzel text-[10px] text-[#D4AF37] tabular-nums">
                        {String(lang.id).padStart(2, '0')}
                      </span>
                      <span className="text-xs font-cinzel text-[#F5D98A] truncate">
                        {lang.flag} {lang.language}
                      </span>
                      <span className="text-[10px] text-[#FFF8E7]/45 uppercase">{lang.iso}</span>
                    </div>
                    <p
                      dir={lang.rtl ? 'rtl' : 'ltr'}
                      className="text-sm text-[#FFF8E7]/90 truncate mt-0.5"
                    >
                      {lang.native_greeting}
                    </p>
                  </div>
                  {active && <Sparkles className="w-3.5 h-3.5 text-[#F5D98A] shrink-0" />}
                </button>
              );
            })}
            {filteredLanguages.length === 0 && (
              <p className="text-center text-sm text-[#FFF8E7]/50 py-8">
                No matching language found for “{search}”.
              </p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
