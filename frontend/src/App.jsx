import React, { Suspense, lazy, useEffect, useState } from 'react';
import OpeningScreen from './components/OpeningScreen';
import MusicController from './components/MusicController';
import PersonalFinalScreen from './components/PersonalFinalScreen';
import { soundtrack } from './audio/soundtrack';

// Lazy-load heavy 3D WebGL scenes for snappy initial load
const ParticlePortraitScene = lazy(() => import('./scenes/ParticlePortraitScene'));
const Globe120Scene = lazy(() => import('./scenes/Globe120Scene'));
const GrandRevealScene = lazy(() => import('./scenes/GrandRevealScene'));

export default function App() {
  const [scene, setScene] = useState('opening'); // opening | portrait | globe | reveal | final
  const [skipPortraitAnim, setSkipPortraitAnim] = useState(false);
  const [loadProgress, setLoadProgress] = useState(5);
  const [isReady, setIsReady] = useState(false);
  const [lowPower, setLowPower] = useState(() => {
    if (typeof window === 'undefined') return false;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    const lowCores = (navigator.hardwareConcurrency || 8) <= 4;
    return Boolean(reduced || lowCores);
  });

  const [languages, setLanguages] = useState([]);
  const [layoutData, setLayoutData] = useState(null);
  const [atlasMeta, setAtlasMeta] = useState(null);
  const [loadError, setLoadError] = useState(null);

  // Preload 120-language dataset, portrait layout coordinates, word atlas & portrait PNGs
  useEffect(() => {
    let cancelled = false;

    const preloadImage = (url) =>
      new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(url);
        img.onerror = () => reject(new Error(`Failed to load ${url}`));
        img.src = url;
      });

    async function loadAll() {
      try {
        setLoadProgress(15);
        const langRes = await fetch('/data/birthday_120.json');
        if (!langRes.ok) throw new Error('Failed to load birthday_120.json');
        const langJson = await langRes.json();
        if (cancelled) return;
        setLanguages(langJson.languages || []);
        setLoadProgress(38);

        const [layoutRes, atlasRes] = await Promise.all([
          fetch('/generated/portrait_layout.json'),
          fetch('/generated/word_atlas.json'),
        ]);
        if (!layoutRes.ok || !atlasRes.ok) throw new Error('Failed to load portrait coordinates');
        const [layoutJson, atlasJson] = await Promise.all([layoutRes.json(), atlasRes.json()]);
        if (cancelled) return;
        setLayoutData(layoutJson);
        setAtlasMeta(atlasJson);
        setLoadProgress(68);

        await Promise.all([
          preloadImage('/generated/word_atlas.png'),
          preloadImage('/generated/portrait_gold.png'),
          preloadImage('/generated/portrait_monochrome.png'),
          preloadImage('/assets/character_portrait.webp'),
        ]);
        if (cancelled) return;
        setLoadProgress(100);
        setIsReady(true);
      } catch (err) {
        if (!cancelled) {
          setLoadError(err.message || 'Unable to load experience assets.');
        }
      }
    }

    loadAll();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleBeginExperience = async () => {
    await soundtrack.start();
    setSkipPortraitAnim(false);
    setScene('portrait');
  };

  const handleReplayAll = () => {
    setSkipPortraitAnim(false);
    soundtrack.seek(0);
    soundtrack.start();
    setScene('portrait');
  };

  const sceneFallback = (
    <div className="w-full min-h-screen bg-[#050505] flex flex-col items-center justify-center gap-4">
      <div className="w-10 h-10 rounded-full border-2 border-[#D4AF37]/30 border-t-[#F5D98A] animate-spin" />
      <p className="font-cinzel text-xs tracking-[0.28em] text-[#F5D98A]">LOADING 3D STAGE…</p>
    </div>
  );

  if (loadError) {
    return (
      <main className="w-full min-h-screen bg-[#050505] flex flex-col items-center justify-center p-6 text-center">
        <h1 className="font-cinzel text-2xl text-[#F5D98A] mb-2">Asset Initialization Error</h1>
        <p className="text-sm text-[#FFF8E7]/70 max-w-md">{loadError}</p>
      </main>
    );
  }

  return (
    <main className="relative w-full min-h-screen bg-[#050505] text-[#FFF8E7]">
      {/* Top Quick Navigation Pills once user has begun */}
      {scene !== 'opening' && (
        <nav
          className="fixed top-3 left-1/2 -translate-x-1/2 z-40 flex items-center gap-1 luxury-glass rounded-full px-1.5 py-1 max-w-[95vw] overflow-x-auto"
          aria-label="Experience Chapters"
        >
          {[
            { id: 'portrait', label: 'Portrait', onClick: () => { setSkipPortraitAnim(true); setScene('portrait'); } },
            { id: 'globe', label: '120 Globe', onClick: () => { soundtrack.setSection('globe'); setScene('globe'); } },
            { id: 'reveal', label: 'Reveal', onClick: () => setScene('reveal') },
            { id: 'final', label: 'Message', onClick: () => setScene('final') },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              className={`px-2.5 sm:px-3.5 py-1 rounded-full font-cinzel text-[9px] sm:text-[10px] tracking-[0.16em] uppercase whitespace-nowrap transition ${
                scene === item.id
                  ? 'bg-[#D4AF37]/28 text-[#FFF8E7] border border-[#F5D98A]/65'
                  : 'text-[#F5D98A]/75 hover:text-[#FFF8E7]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      )}

      {scene === 'opening' && (
        <OpeningScreen
          loadProgress={loadProgress}
          isReady={isReady}
          onBegin={handleBeginExperience}
        />
      )}

      {scene === 'portrait' && (
        <Suspense fallback={sceneFallback}>
          <ParticlePortraitScene
            layoutData={layoutData}
            atlasMeta={atlasMeta}
            languages={languages}
            lowPower={lowPower}
            skipIntroAnimation={skipPortraitAnim}
            onContinueToGlobe={() => {
              soundtrack.setSection('globe');
              setScene('globe');
            }}
            onAutoGrandReveal={() => setScene('reveal')}
          />
        </Suspense>
      )}

      {scene === 'globe' && (
        <Suspense fallback={sceneFallback}>
          <Globe120Scene
            languages={languages}
            lowPower={lowPower}
            onBackToPortrait={() => {
              setSkipPortraitAnim(true);
              setScene('portrait');
            }}
            onContinueToReveal={() => setScene('reveal')}
          />
        </Suspense>
      )}

      {scene === 'reveal' && (
        <Suspense fallback={sceneFallback}>
          <GrandRevealScene
            lowPower={lowPower}
            onContinue={() => setScene('final')}
          />
        </Suspense>
      )}

      {scene === 'final' && (
        <PersonalFinalScreen
          onReplay={handleReplayAll}
          onExploreLanguages={() => {
            soundtrack.setSection('globe');
            setScene('globe');
          }}
          onViewPortrait={() => {
            setSkipPortraitAnim(true);
            setScene('portrait');
          }}
        />
      )}

      {/* Persistent Audio Controller (visible once user enters experience) */}
      {scene !== 'opening' && (
        <MusicController
          lowPower={lowPower}
          onToggleLowPower={() => setLowPower((v) => !v)}
        />
      )}
    </main>
  );
}
