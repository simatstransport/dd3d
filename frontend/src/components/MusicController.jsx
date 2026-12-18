import React, { useEffect, useState } from 'react';
import { Volume2, VolumeX, Play, Pause, Sparkles, Zap } from 'lucide-react';
import { soundtrack } from '../audio/soundtrack';

export default function MusicController({ lowPower, onToggleLowPower }) {
  const [audioState, setAudioState] = useState(soundtrack.getState());
  const [bars, setBars] = useState([0.2, 0.3, 0.4, 0.3, 0.25, 0.35, 0.2]);

  useEffect(() => {
    const unsub = soundtrack.subscribe(setAudioState);
    let raf = 0;
    const tick = () => {
      const tel = soundtrack.getTelemetry();
      const t = performance.now() * 0.004;
      setBars([
        Math.min(1, 0.18 + tel.bass * 0.9 + Math.sin(t) * 0.08),
        Math.min(1, 0.22 + tel.mid * 0.95 + Math.cos(t * 1.2) * 0.08),
        Math.min(1, 0.25 + tel.energy * 1.1 + Math.sin(t * 1.5) * 0.1),
        Math.min(1, 0.22 + tel.high * 1.05 + Math.cos(t * 1.7) * 0.08),
        Math.min(1, 0.2 + tel.mid * 0.85 + Math.sin(t * 1.9) * 0.07),
        Math.min(1, 0.18 + tel.bass * 0.8 + Math.cos(t * 1.1) * 0.06),
      ]);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      unsub();
      cancelAnimationFrame(raf);
    };
  }, []);

  const fmt = (sec) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  return (
    <aside
      className="fixed bottom-3 left-3 right-3 md:bottom-4 md:left-6 md:right-auto md:w-auto max-w-[calc(100vw-24px)] z-50 luxury-glass rounded-full px-3 sm:px-4 py-2 flex items-center justify-between gap-2 sm:gap-3 md:gap-4"
      aria-label="Soundtrack Controller"
    >
      {/* Play / Pause */}
      <button
        type="button"
        onClick={() => soundtrack.togglePlay()}
        className="w-8 h-8 rounded-full flex items-center justify-center border border-[#D4AF37]/40 bg-[#D4AF37]/15 text-[#F5D98A] hover:bg-[#D4AF37]/30 transition"
        aria-label={audioState.isPlaying ? 'Pause music' : 'Play music'}
        title={audioState.isPlaying ? 'Pause soundtrack' : 'Play soundtrack'}
      >
        {audioState.isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
      </button>

      {/* Audio-Reactive Spectrum */}
      <div className="hidden sm:flex items-end gap-[3px] h-5 px-1" aria-hidden="true">
        {bars.map((v, i) => (
          <span
            key={i}
            className="w-[3px] rounded-full bg-gradient-to-t from-[#6D481C] via-[#D4AF37] to-[#FFF8E7]"
            style={{
              height: `${Math.round((audioState.isPlaying ? v : 0.18) * 18 + 3)}px`,
              transition: 'height 80ms linear',
            }}
          />
        ))}
      </div>

      {/* Progress Scrubber */}
      <div className="flex items-center gap-1.5 sm:gap-2 flex-1 md:flex-initial min-w-0 md:w-32">
        <span className="text-[10px] font-cinzel text-[#F5D98A]/80 tabular-nums">
          {fmt(audioState.currentTime)}
        </span>
        <input
          type="range"
          min={0}
          max={audioState.duration}
          step={0.5}
          value={audioState.currentTime}
          onChange={(e) => soundtrack.seek(e.target.value)}
          className="gold-slider w-full"
          aria-label="Audio progress"
        />
      </div>

      {/* Mute & Volume */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => soundtrack.toggleMute()}
          className="text-[#F5D98A] hover:text-[#FFF8E7] transition p-1"
          aria-label={audioState.isMuted ? 'Unmute audio' : 'Mute audio'}
          title={audioState.isMuted ? 'Unmute' : 'Mute'}
        >
          {audioState.isMuted || audioState.volume === 0 ? (
            <VolumeX className="w-4 h-4" />
          ) : (
            <Volume2 className="w-4 h-4" />
          )}
        </button>
        <input
          type="range"
          min={0}
          max={1}
          step={0.02}
          value={audioState.isMuted ? 0 : audioState.volume}
          onChange={(e) => soundtrack.setVolume(e.target.value)}
          className="gold-slider w-14 hidden sm:block"
          aria-label="Volume"
        />
      </div>

      {/* Low-Power Particle Mode Toggle */}
      <button
        type="button"
        onClick={onToggleLowPower}
        className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[10px] font-cinzel tracking-wider transition ${
          lowPower
            ? 'border-[#F5D98A]/60 bg-[#D4AF37]/20 text-[#FFF8E7]'
            : 'border-[#D4AF37]/25 text-[#F5D98A]/75 hover:border-[#D4AF37]/60'
        }`}
        title="Toggle reduced-particle performance mode"
      >
        {lowPower ? <Zap className="w-3 h-3" /> : <Sparkles className="w-3 h-3" />}
        <span>{lowPower ? 'LITE FX' : 'ULTRA FX'}</span>
      </button>
    </aside>
  );
}
