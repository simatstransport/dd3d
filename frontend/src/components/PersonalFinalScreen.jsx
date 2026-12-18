import React, { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { RotateCcw, Globe2, Eye, Share2, Check, Crown } from 'lucide-react';

export default function PersonalFinalScreen({
  onReplay,
  onExploreLanguages,
  onViewPortrait,
}) {
  const wrapRef = useRef(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const ctx = gsap.context(() => {
      const tl = gsap.timeline();
      tl.fromTo(
        '.portrait-emerge',
        { opacity: 0, scale: 0.9, y: 20 },
        { opacity: 1, scale: 1, y: 0, duration: 1.0, ease: 'power3.out' }
      ).fromTo(
        '.msg-line',
        { opacity: 0, y: 18, filter: 'blur(4px)' },
        {
          opacity: 1,
          y: 0,
          filter: 'blur(0px)',
          duration: 0.85,
          stagger: 0.22,
          ease: 'power3.out',
        },
        '-=0.35'
      );
    }, wrapRef);
    return () => ctx.revert();
  }, []);

  const handleShare = async () => {
    const shareData = {
      title: 'HAPPY BIRTHDAY DIVYA DHARSHAN (DD) — 120-Language Typographic Portrait',
      text: '120 languages, one face, one unforgettable birthday celebration for Divya Dharshan (DD).',
      url: window.location.href,
    };
    if (navigator.share) {
      try {
        await navigator.share(shareData);
        return;
      } catch {
        // fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2600);
    } catch {
      setCopied(true);
      setTimeout(() => setCopied(false), 2600);
    }
  };

  return (
    <section
      ref={wrapRef}
      className="relative w-full min-h-screen bg-[#050505] px-4 sm:px-6 pt-16 sm:pt-20 pb-28 sm:pb-32 flex flex-col items-center justify-center overflow-y-auto"
      aria-label="Personal Birthday Message and Final Screen"
    >
      <div
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 25%, rgba(212, 175, 55, 0.1), rgba(5, 5, 5, 0.98) 65%)',
        }}
      />

      <div className="relative z-10 w-full max-w-2xl mx-auto flex flex-col items-center text-center gap-5 sm:gap-6">
        {/* Centered, Compact Luxury Gold Framed Portrait with Symmetric Padding */}
        <div className="portrait-emerge flex flex-col items-center w-full">
          <div className="relative w-52 sm:w-60 mx-auto p-3 sm:p-3.5 rounded-2xl gold-frame bg-gradient-to-b from-[#1d160c] to-[#080705] flex flex-col items-center">
            <div className="w-full overflow-hidden rounded-xl border border-[#D4AF37]/40 aspect-[3/4]">
              <img
                src="/assets/character_portrait.webp"
                alt="Divya Dharshan (DD) studio portrait"
                className="w-full h-full object-cover object-top block"
              />
            </div>
            <div className="pt-3 pb-0.5 flex items-center justify-center gap-1.5 w-full">
              <Crown className="w-3 h-3 text-[#D4AF37] shrink-0" />
              <p className="font-cinzel text-[9px] sm:text-[10px] tracking-[0.2em] sm:tracking-[0.24em] text-[#F5D98A] uppercase whitespace-nowrap">
                DIVYA DHARSHAN · (DD)
              </p>
            </div>
          </div>
        </div>

        {/* Cinematic Animated Personal Message Card Below */}
        <div className="w-full luxury-stage-card rounded-3xl px-5 py-6 sm:px-10 sm:py-9 flex flex-col items-center gap-4 sm:gap-5">
          <p className="msg-line font-cinzel text-[11px] tracking-[0.32em] text-[#D4AF37] uppercase">
            A Personal Wish
          </p>

          <blockquote className="font-editorial text-lg sm:text-xl md:text-2xl leading-relaxed text-[#FFF8E7]/95 space-y-3.5 max-w-xl">
            <p className="msg-line italic text-[#F5D98A]">
              “To someone whose presence makes life more special,
            </p>
            <p className="msg-line">
              May every dream become a reality,
              <br />
              every journey bring success,
              <br />
              and every moment bring happiness.
            </p>
            <p className="msg-line">
              120 languages may have different words,
              <br />
              but today they all share one beautiful wish.
            </p>
            <p className="msg-line font-cinzel text-lg sm:text-2xl tracking-[0.16em] text-gold-gradient font-bold pt-1">
              HAPPY BIRTHDAY, DIVYA DHARSHAN (DD)!”
            </p>
          </blockquote>

          <div className="msg-line h-px w-48 bg-gradient-to-r from-transparent via-[#D4AF37]/65 to-transparent" />

          <div className="msg-line space-y-1.5">
            <p className="font-cinzel text-[10px] sm:text-xs tracking-[0.24em] text-[#F5D98A]/90 uppercase">
              120 LANGUAGES. ONE FACE. ONE UNFORGETTABLE CELEBRATION.
            </p>
            <h2 className="font-cinzel font-black text-2xl sm:text-3xl md:text-4xl tracking-[0.15em] text-gold-3d">
              HAPPY BIRTHDAY DD
            </h2>
          </div>

          <div className="msg-line flex flex-wrap items-center justify-center gap-2.5 sm:gap-3 pt-2 w-full">
            <button type="button" onClick={onReplay} className="luxury-btn w-full sm:w-auto max-w-full !tracking-[0.14em] sm:!tracking-[0.2em]">
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span>REPLAY EXPERIENCE</span>
            </button>

            <button
              type="button"
              onClick={onExploreLanguages}
              className="luxury-btn-ghost py-2.5 px-4 w-full sm:w-auto max-w-full !tracking-[0.12em] sm:!tracking-[0.16em]"
            >
              <Globe2 className="w-3.5 h-3.5 shrink-0" />
              <span>EXPLORE 120 LANGUAGES</span>
            </button>

            <button
              type="button"
              onClick={onViewPortrait}
              className="luxury-btn-ghost py-2.5 px-4 w-full sm:w-auto max-w-full !tracking-[0.12em] sm:!tracking-[0.16em]"
            >
              <Eye className="w-3.5 h-3.5 shrink-0" />
              <span>VIEW TYPOGRAPHIC PORTRAIT</span>
            </button>

            <button
              type="button"
              onClick={handleShare}
              className="luxury-btn-ghost py-2.5 px-4 w-full sm:w-auto max-w-full !tracking-[0.12em] sm:!tracking-[0.16em]"
            >
              {copied ? <Check className="w-3.5 h-3.5 shrink-0 text-[#F5D98A]" /> : <Share2 className="w-3.5 h-3.5 shrink-0" />}
              <span>{copied ? 'LINK COPIED' : 'SHARE'}</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
