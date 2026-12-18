import React, { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { Sparkles, Crown } from 'lucide-react';

export default function OpeningScreen({ loadProgress, isReady, onBegin }) {
  const containerRef = useRef(null);
  const canvasRef = useRef(null);
  const cardRef = useRef(null);
  const line1Ref = useRef(null);
  const line2Ref = useRef(null);
  const ddRef = useRef(null);
  const btnWrapRef = useRef(null);
  const [introComplete, setIntroComplete] = useState(false);

  // Floating golden dust & soft radial glow canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let animId = 0;
    let w = (canvas.width = window.innerWidth);
    let h = (canvas.height = window.innerHeight);

    const onResize = () => {
      w = canvas.width = window.innerWidth;
      h = canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', onResize);

    const particles = Array.from({ length: 110 }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: Math.random() * 1.9 + 0.45,
      vx: (Math.random() - 0.5) * 0.24,
      vy: -Math.random() * 0.32 - 0.06,
      phase: Math.random() * Math.PI * 2,
      speed: Math.random() * 0.02 + 0.008,
    }));

    const render = () => {
      ctx.clearRect(0, 0, w, h);
      const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, 10, w * 0.5, h * 0.5, Math.max(w, h) * 0.55);
      grad.addColorStop(0, 'rgba(212, 175, 55, 0.11)');
      grad.addColorStop(0.45, 'rgba(109, 72, 28, 0.04)');
      grad.addColorStop(1, 'rgba(5, 5, 5, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.phase += p.speed;
        if (p.y < -10) p.y = h + 10;
        if (p.x < -10) p.x = w + 10;
        if (p.x > w + 10) p.x = -10;
        const alpha = 0.2 + 0.6 * (0.5 + 0.5 * Math.sin(p.phase));
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(245, 217, 138, ${alpha.toFixed(3)})`;
        ctx.fill();
      }
      animId = requestAnimationFrame(render);
    };
    render();
    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  // GSAP cinematic entrance
  useEffect(() => {
    const ctx = gsap.context(() => {
      const tl = gsap.timeline({
        onComplete: () => setIntroComplete(true),
      });
      tl.fromTo(
        cardRef.current,
        { opacity: 0, scale: 0.96 },
        { opacity: 1, scale: 1, duration: 0.9, ease: 'power3.out' }
      )
        .fromTo(
          line1Ref.current,
          { opacity: 0, y: 18 },
          { opacity: 1, y: 0, duration: 1.2, ease: 'power3.out' },
          '-=0.4'
        )
        .to({}, { duration: 0.55 })
        .fromTo(
          line2Ref.current,
          { opacity: 0, y: 14 },
          { opacity: 1, y: 0, duration: 1.1, ease: 'power3.out' }
        )
        .fromTo(
          ddRef.current,
          { opacity: 0, scale: 0.88, y: 14 },
          { opacity: 1, scale: 1, y: 0, duration: 1.2, ease: 'power4.out' },
          '-=0.35'
        )
        .fromTo(
          btnWrapRef.current,
          { opacity: 0, y: 14 },
          { opacity: 1, y: 0, duration: 0.9, ease: 'power2.out' },
          '-=0.45'
        );
    }, containerRef);

    return () => ctx.revert();
  }, []);

  const ringRadius = 25;
  const circumference = 2 * Math.PI * ringRadius;
  const dashOffset = circumference * (1 - Math.min(1, loadProgress / 100));

  return (
    <section
      ref={containerRef}
      className="fixed inset-0 w-full h-full flex items-center justify-center p-4 sm:p-6 overflow-y-auto bg-[#050505]"
      aria-label="Opening Introduction"
    >
      <canvas ref={canvasRef} className="fixed inset-0 w-full h-full pointer-events-none" />

      {/* Centered Luxury Glassmorphic Stage Card */}
      <div
        ref={cardRef}
        className="relative z-10 w-full max-w-2xl luxury-stage-card rounded-3xl px-6 py-8 sm:px-12 sm:py-12 text-center flex flex-col items-center gap-5 my-auto"
      >
        {/* Gold Corner Filigree Accents */}
        <span className="pointer-events-none absolute top-3.5 left-3.5 w-6 h-6 border-t-2 border-l-2 border-[#D4AF37]/65 rounded-tl-lg" />
        <span className="pointer-events-none absolute top-3.5 right-3.5 w-6 h-6 border-t-2 border-r-2 border-[#D4AF37]/65 rounded-tr-lg" />
        <span className="pointer-events-none absolute bottom-3.5 left-3.5 w-6 h-6 border-b-2 border-l-2 border-[#D4AF37]/65 rounded-bl-lg" />
        <span className="pointer-events-none absolute bottom-3.5 right-3.5 w-6 h-6 border-b-2 border-r-2 border-[#D4AF37]/65 rounded-br-lg" />

        {/* Subtle Top Emblem */}
        <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full border border-[#D4AF37]/30 bg-[#D4AF37]/10">
          <Crown className="w-3.5 h-3.5 text-[#F5D98A]" />
          <span className="font-cinzel text-[10px] tracking-[0.3em] text-[#F5D98A] uppercase">
            A Luxury Birthday Tribute
          </span>
        </div>

        <p
          ref={line1Ref}
          className="font-cinzel text-xs sm:text-sm md:text-base tracking-[0.22em] text-[#F5D98A]/95 uppercase leading-relaxed"
        >
          SOME PEOPLE ARE SPECIAL.
          <br />
          SOME DAYS ARE UNFORGETTABLE.
        </p>

        <p
          ref={line2Ref}
          className="font-editorial italic text-lg sm:text-xl md:text-2xl tracking-wide text-[#FFF8E7]/85"
        >
          AND TODAY, THE WORLD CELEBRATES ONE PERSON.
        </p>

        {/* Sculpted Name: DIVYA DHARSHAN - (DD) */}
        <div ref={ddRef} className="relative py-2 select-none w-full">
          <div className="absolute inset-0 blur-3xl bg-[#D4AF37]/18 rounded-full scale-95 pointer-events-none" />
          <p className="relative font-cinzel text-lg sm:text-2xl md:text-3xl font-bold tracking-[0.26em] text-gold-gradient uppercase">
            DIVYA DHARSHAN
          </p>
          <h1
            className="relative font-cinzel font-black text-5xl sm:text-7xl md:text-8xl tracking-[0.18em] text-gold-3d mt-1"
            style={{
              textShadow:
                '0 1px 0 #8d6024, 0 2px 0 #6d481c, 0 3px 0 #4d3212, 0 12px 35px rgba(212, 175, 55, 0.35)',
            }}
          >
            (DD)
          </h1>
          <div className="mt-3 h-px w-48 mx-auto bg-gradient-to-r from-transparent via-[#D4AF37]/75 to-transparent" />
          <p className="mt-2.5 font-cinzel text-[10px] sm:text-[11px] tracking-[0.32em] text-[#D4AF37]/85 uppercase">
            120 Languages · One Typographic Portrait
          </p>
        </div>

        {/* Circular Animated Loading Indicator + Begin Button */}
        <div ref={btnWrapRef} className="flex flex-col items-center gap-4 pt-1">
          <div className="relative flex items-center justify-center">
            <svg width="64" height="64" className="-rotate-90" aria-hidden="true">
              <circle
                cx="32"
                cy="32"
                r={ringRadius}
                fill="none"
                stroke="rgba(212, 175, 55, 0.16)"
                strokeWidth="2.2"
              />
              <circle
                cx="32"
                cy="32"
                r={ringRadius}
                fill="none"
                stroke="#F5D98A"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                style={{ transition: 'stroke-dashoffset 0.35s ease' }}
              />
            </svg>
            <span className="absolute font-cinzel text-[11px] tracking-widest text-[#F5D98A] tabular-nums">
              {Math.round(loadProgress)}%
            </span>
          </div>

          <button
            type="button"
            disabled={!isReady}
            onClick={onBegin}
            className={`luxury-btn ${
              !isReady ? 'opacity-50 cursor-not-allowed' : 'gold-ring-pulse'
            }`}
          >
            <Sparkles className="w-4 h-4 text-[#F5D98A]" />
            <span>{isReady ? 'BEGIN THE EXPERIENCE' : 'PREPARING PORTRAIT'}</span>
          </button>

          <p className="text-xs sm:text-sm text-[#FFF8E7]/55 tracking-wide font-editorial max-w-sm">
            {introComplete && isReady
              ? 'Click to activate cinematic audio & 120-language reconstruction'
              : 'Loading 120-language typographic coordinates & WebGL atlas…'}
          </p>
        </div>
      </div>
    </section>
  );
}
