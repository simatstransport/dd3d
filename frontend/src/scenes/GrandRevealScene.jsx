import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { FontLoader } from 'three/examples/jsm/loaders/FontLoader.js';
import { TextGeometry } from 'three/examples/jsm/geometries/TextGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import gentilisFontData from 'three/examples/fonts/gentilis_bold.typeface.json';
import gsap from 'gsap';
import { ArrowRight, Sparkles } from 'lucide-react';
import { soundtrack } from '../audio/soundtrack';

export default function GrandRevealScene({ lowPower, autoReturnDelayMs = 6800, onContinue }) {
  const mountRef = useRef(null);
  const [revealReady, setRevealReady] = useState(false);
  const [webglFailed, setWebglFailed] = useState(false);

  useEffect(() => {
    soundtrack.setSection('reveal');
    const readyTimer = setTimeout(() => setRevealReady(true), 3200);
    const autoReturnTimer = autoReturnDelayMs
      ? setTimeout(() => onContinue?.(), autoReturnDelayMs)
      : null;

    const container = mountRef.current;
    if (!container) {
      return () => {
        clearTimeout(readyTimer);
        if (autoReturnTimer) clearTimeout(autoReturnTimer);
      };
    }

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: !lowPower, powerPreference: 'high-performance' });
    } catch {
      setWebglFailed(true);
      return () => {
        clearTimeout(readyTimer);
        if (autoReturnTimer) clearTimeout(autoReturnTimer);
      };
    }

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    const isNarrow = w / h < 0.85;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, lowPower ? 1.25 : 2));
    renderer.setSize(w, h);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x050505);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

    const camera = new THREE.PerspectiveCamera(45, w / h, 0.1, 100);

    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(w, h),
      lowPower ? 0.45 : 0.72,
      0.5,
      0.32
    );
    composer.addPass(bloomPass);

    const key = new THREE.DirectionalLight(0xfff8e7, 2.8);
    key.position.set(4, 6, 8);
    scene.add(key);

    const goldSpot = new THREE.PointLight(0xd4af37, 28, 30);
    goldSpot.position.set(0, 1.5, 4.5);
    scene.add(goldSpot);

    const rim = new THREE.DirectionalLight(0xf5d98a, 2.0);
    rim.position.set(-6, -3, -4);
    scene.add(rim);

    // Extruded 3D Metallic Gold Typography
    const loader = new FontLoader();
    const font = loader.parse(gentilisFontData);

    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xf5d98a,
      metalness: 0.94,
      roughness: 0.16,
      envMapIntensity: 1.8,
      emissive: new THREE.Color(0x3b2608),
      emissiveIntensity: 0.35,
    });

    const titleGroup = new THREE.Group();
    titleGroup.position.y = isNarrow ? 0.75 : 0.25;
    scene.add(titleGroup);

    const geosToDispose = [];
    let topMeshes = [];

    if (isNarrow) {
      // Stack "HAPPY" over "BIRTHDAY" on mobile portrait so letters stay large and never clip edges
      const g1 = new TextGeometry('HAPPY', {
        font,
        size: 0.64,
        depth: 0.16,
        curveSegments: 12,
        bevelEnabled: true,
        bevelThickness: 0.025,
        bevelSize: 0.018,
        bevelSegments: 4,
      });
      g1.center();
      const m1 = new THREE.Mesh(g1, goldMat);
      m1.position.set(0, 2.15, 0);
      m1.scale.setScalar(0.001);
      titleGroup.add(m1);

      const g2 = new TextGeometry('BIRTHDAY', {
        font,
        size: 0.64,
        depth: 0.16,
        curveSegments: 12,
        bevelEnabled: true,
        bevelThickness: 0.025,
        bevelSize: 0.018,
        bevelSegments: 4,
      });
      g2.center();
      const m2 = new THREE.Mesh(g2, goldMat);
      m2.position.set(0, 1.25, 0);
      m2.scale.setScalar(0.001);
      titleGroup.add(m2);

      geosToDispose.push(g1, g2);
      topMeshes = [m1, m2];
    } else {
      const hbGeo = new TextGeometry('HAPPY BIRTHDAY', {
        font,
        size: 0.62,
        depth: 0.18,
        curveSegments: 12,
        bevelEnabled: true,
        bevelThickness: 0.03,
        bevelSize: 0.02,
        bevelSegments: 4,
      });
      hbGeo.center();
      const hbMesh = new THREE.Mesh(hbGeo, goldMat);
      hbMesh.position.set(0, 1.7, 0);
      hbMesh.scale.setScalar(0.001);
      titleGroup.add(hbMesh);
      geosToDispose.push(hbGeo);
      topMeshes = [hbMesh];
    }

    const ddGeo = new TextGeometry('DD', {
      font,
      size: isNarrow ? 1.85 : 2.2,
      depth: 0.38,
      curveSegments: 16,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.04,
      bevelSegments: 5,
    });
    ddGeo.center();
    const ddMesh = new THREE.Mesh(ddGeo, goldMat);
    ddMesh.position.set(0, isNarrow ? -0.45 : -0.15, 0);
    ddMesh.scale.setScalar(0.001);
    titleGroup.add(ddMesh);
    geosToDispose.push(ddGeo);

    // Measure full-scale bounding box width to compute exact non-clipping camera Z
    topMeshes.forEach((m) => m.scale.setScalar(1));
    ddMesh.scale.setScalar(1);
    const fullBox = new THREE.Box3().setFromObject(titleGroup);
    const fullWidth = Math.max(4.0, fullBox.max.x - fullBox.min.x);
    topMeshes.forEach((m) => m.scale.setScalar(0.001));
    ddMesh.scale.setScalar(0.001);

    const computeIdealZ = (vw, vh) => {
      const aspect = vw / Math.max(1, vh);
      const hFovHalfTan = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * aspect;
      // Leave ~16% horizontal margin on each side
      return Math.max(9.2, (fullWidth * 0.66) / Math.max(0.18, hFovHalfTan));
    };

    const targetZ2 = computeIdealZ(w, h);
    const targetZ1 = targetZ2 + 1.2;
    camera.position.set(0, 0.15, targetZ2 + 3.2);

    // Particles & Confetti
    const pCount = lowPower ? 1000 : 2400;
    const pPos = new Float32Array(pCount * 3);
    const pVel = new Float32Array(pCount * 3);
    const pCol = new Float32Array(pCount * 3);
    const pPalette = [
      new THREE.Color(0xfff8e7),
      new THREE.Color(0xf5d98a),
      new THREE.Color(0xd4af37),
      new THREE.Color(0x6d481c),
    ];

    for (let i = 0; i < pCount; i++) {
      const r = 1.45 * Math.cbrt(Math.random());
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      pPos[i * 3] = r * Math.sin(ph) * Math.cos(th);
      pPos[i * 3 + 1] = r * Math.sin(ph) * Math.sin(th);
      pPos[i * 3 + 2] = r * Math.cos(ph);

      const speed = 1.8 + Math.random() * 5.0;
      pVel[i * 3] = Math.sin(ph) * Math.cos(th) * speed;
      pVel[i * 3 + 1] = Math.sin(ph) * Math.sin(th) * speed + 1.2;
      pVel[i * 3 + 2] = Math.cos(ph) * speed;

      const c = pPalette[i % pPalette.length];
      pCol[i * 3] = c.r;
      pCol[i * 3 + 1] = c.g;
      pCol[i * 3 + 2] = c.b;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
    const pMat = new THREE.PointsMaterial({
      size: 0.085,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const particles = new THREE.Points(pGeo, pMat);
    scene.add(particles);

    const cCount = lowPower ? 160 : 360;
    const confettiGeo = new THREE.PlaneGeometry(0.08, 0.16);
    const confettiMat = new THREE.MeshBasicMaterial({
      color: 0xf5d98a,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    });
    const confettiMesh = new THREE.InstancedMesh(confettiGeo, confettiMat, cCount);
    const cData = Array.from({ length: cCount }, () => ({
      x: (Math.random() - 0.5) * 14,
      y: 4 + Math.random() * 10,
      z: (Math.random() - 0.5) * 8,
      vy: 0.8 + Math.random() * 1.4,
      rx: Math.random() * Math.PI,
      ry: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 4,
    }));
    scene.add(confettiMesh);

    let exploded = false;
    const tl = gsap.timeline();
    tl.to(camera.position, { z: targetZ1, duration: 2.0, ease: 'power2.inOut' })
      .add(() => {
        exploded = true;
        soundtrack.triggerSfx('firework');
      }, 0.7)
      .to(
        topMeshes.map((m) => m.scale),
        { x: 1, y: 1, z: 1, duration: 1.4, stagger: 0.18, ease: 'back.out(1.4)' },
        1.0
      )
      .to(ddMesh.scale, { x: 1, y: 1, z: 1, duration: 1.6, ease: 'elastic.out(1, 0.65)' }, 2.0)
      .add(() => {
        soundtrack.triggerSfx('firework');
      }, 2.3)
      .to(camera.position, { z: targetZ2, y: 0.05, duration: 2.4, ease: 'power2.out' }, 2.1);

    const fwInterval = setInterval(() => {
      if (!exploded) return;
      soundtrack.triggerSfx('firework');
      const ox = (Math.random() - 0.5) * 6;
      const oy = 1 + Math.random() * 3.2;
      const oz = (Math.random() - 0.5) * 3 - 1;
      const posAttr = pGeo.getAttribute('position');
      for (let i = 0; i < Math.min(300, pCount); i++) {
        const idx = Math.floor(Math.random() * pCount);
        posAttr.array[idx * 3] = ox;
        posAttr.array[idx * 3 + 1] = oy;
        posAttr.array[idx * 3 + 2] = oz;
        const th = Math.random() * Math.PI * 2;
        const ph = Math.acos(2 * Math.random() - 1);
        const sp = 2.2 + Math.random() * 4.5;
        pVel[idx * 3] = Math.sin(ph) * Math.cos(th) * sp;
        pVel[idx * 3 + 1] = Math.sin(ph) * Math.sin(th) * sp;
        pVel[idx * 3 + 2] = Math.cos(ph) * sp;
      }
      posAttr.needsUpdate = true;
    }, 2800);

    const onResize = () => {
      const nw = container.clientWidth || window.innerWidth;
      const nh = container.clientHeight || window.innerHeight;
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      camera.position.z = computeIdealZ(nw, nh);
      renderer.setSize(nw, nh);
      composer.setSize(nw, nh);
    };
    window.addEventListener('resize', onResize);

    let raf = 0;
    const clock = new THREE.Clock();
    const dummy = new THREE.Object3D();

    const animate = () => {
      const dt = Math.min(0.05, clock.getDelta());
      const t = clock.getElapsedTime();
      const tel = soundtrack.getTelemetry();

      camera.position.x = Math.sin(t * 0.42) * 0.35;
      camera.lookAt(0, 0.1, 0);
      bloomPass.strength = (lowPower ? 0.38 : 0.6) + tel.bass * 0.4;
      goldSpot.intensity = 24 + tel.energy * 24;

      titleGroup.rotation.y = Math.sin(t * 0.45) * 0.08;

      if (exploded) {
        const posAttr = pGeo.getAttribute('position');
        for (let i = 0; i < pCount; i++) {
          const i3 = i * 3;
          pVel[i3 + 1] -= 1.8 * dt;
          pVel[i3] *= 0.992;
          pVel[i3 + 2] *= 0.992;
          posAttr.array[i3] += pVel[i3] * dt;
          posAttr.array[i3 + 1] += pVel[i3 + 1] * dt;
          posAttr.array[i3 + 2] += pVel[i3 + 2] * dt;
        }
        posAttr.needsUpdate = true;

        for (let i = 0; i < cCount; i++) {
          const c = cData[i];
          c.y -= c.vy * dt;
          c.rx += c.vr * dt;
          c.ry += c.vr * 0.7 * dt;
          if (c.y < -5.5) {
            c.y = 6.5;
            c.x = (Math.random() - 0.5) * 14;
          }
          dummy.position.set(c.x + Math.sin(t + i) * 0.25, c.y, c.z);
          dummy.rotation.set(c.rx, c.ry, 0);
          dummy.updateMatrix();
          confettiMesh.setMatrixAt(i, dummy.matrix);
        }
        confettiMesh.instanceMatrix.needsUpdate = true;
      }

      composer.render();
      raf = requestAnimationFrame(animate);
    };
    animate();

    return () => {
      clearTimeout(readyTimer);
      if (autoReturnTimer) clearTimeout(autoReturnTimer);
      clearInterval(fwInterval);
      cancelAnimationFrame(raf);
      tl.kill();
      window.removeEventListener('resize', onResize);
      geosToDispose.forEach((g) => g.dispose());
      goldMat.dispose();
      pGeo.dispose();
      pMat.dispose();
      confettiGeo.dispose();
      confettiMat.dispose();
      pmrem.dispose();
      composer.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [lowPower, autoReturnDelayMs, onContinue]);

  return (
    <section
      className="relative w-full min-h-screen bg-[#050505] overflow-hidden flex flex-col items-center justify-end pb-24 sm:pb-16"
      aria-label="Grand Birthday Reveal"
    >
      {!webglFailed ? (
        <div ref={mountRef} className="absolute inset-0 w-full h-full" />
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6">
          <p className="font-cinzel text-2xl md:text-4xl tracking-[0.3em] text-gold-gradient mb-3">
            HAPPY BIRTHDAY
          </p>
          <h2 className="font-cinzel font-black text-7xl md:text-9xl text-gold-3d">DD</h2>
        </div>
      )}

      <div
        className={`relative z-20 flex flex-col items-center gap-2.5 text-center px-5 transition-all duration-1000 ${
          revealReady ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-6 pointer-events-none'
        }`}
      >
        <p className="font-cinzel text-xs sm:text-base tracking-[0.28em] text-gold-gradient uppercase">
          DIVYA DHARSHAN · (DD)
        </p>
        <p className="font-editorial italic text-sm sm:text-lg text-[#F5D98A]/90 tracking-wide">
          <Sparkles className="w-3.5 h-3.5 inline mr-1.5 text-[#D4AF37]" />
          120 voices united across the globe for you
        </p>
        <button type="button" onClick={onContinue} className="luxury-btn gold-ring-pulse">
          <span>READ PERSONAL MESSAGE</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </section>
  );
}
