/**
 * Original Cinematic Soundtrack & Sound-Effect Engine (Web Audio API).
 * Features:
 * - Soft felt-piano arpeggios, warm atmospheric string pads, deep bass impacts,
 *   celesta/sparkle chimes, vortex whooshes, and celebratory D-major climax.
 * - Real-time FFT telemetry (bass/mid/high/energy) for visual synchronization.
 * - Never autoplays before explicit user interaction.
 */

const TOTAL_DURATION = 96; // seconds full loopable cinematic arc

const NOTE = {
  D2: 73.42,
  A2: 110.0,
  B2: 123.47,
  G2: 98.0,
  D3: 146.83,
  E3: 164.81,
  Fs3: 185.0,
  G3: 196.0,
  A3: 220.0,
  B3: 246.94,
  Cs4: 277.18,
  D4: 293.66,
  E4: 329.63,
  Fs4: 369.99,
  G4: 392.0,
  A4: 440.0,
  B4: 493.88,
  Cs5: 554.37,
  D5: 587.33,
  E5: 659.25,
  Fs5: 739.99,
  A5: 880.0,
};

const CHORDS = [
  { root: NOTE.D2, pad: [NOTE.D3, NOTE.A3, NOTE.E4, NOTE.Fs4], arp: [NOTE.D4, NOTE.A4, NOTE.E5, NOTE.Fs5, NOTE.A4, NOTE.E4] },
  { root: NOTE.B2, pad: [NOTE.B2, NOTE.Fs3, NOTE.D4, NOTE.A4], arp: [NOTE.D4, NOTE.Fs4, NOTE.B4, NOTE.D5, NOTE.Fs4, NOTE.A4] },
  { root: NOTE.G2, pad: [NOTE.G3, NOTE.D4, NOTE.Fs4, NOTE.B4], arp: [NOTE.G4, NOTE.B4, NOTE.D5, NOTE.Fs5, NOTE.D5, NOTE.B4] },
  { root: NOTE.A2, pad: [NOTE.A2, NOTE.E3, NOTE.Cs4, NOTE.E4], arp: [NOTE.A3, NOTE.E4, NOTE.Cs5, NOTE.E5, NOTE.A4, NOTE.Cs4] },
];

class CinematicSoundtrack {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.musicGain = null;
    this.reverbNode = null;
    this.analyser = null;
    this.freqData = null;

    this.isPlaying = false;
    this.isMuted = false;
    this.volume = 0.72;
    this.elapsed = 0;
    this.lastTick = 0;
    this.stepTimer = null;
    this.stepIndex = 0;
    this.currentSection = 'opening';
    this.listeners = new Set();
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  _emit() {
    const state = this.getState();
    this.listeners.forEach((fn) => fn(state));
  }

  _ensureContext() {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    const compressor = this.ctx.createDynamicsCompressor();
    compressor.threshold.value = -12;
    compressor.knee.value = 16;
    compressor.ratio.value = 3.2;

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.isMuted ? 0 : this.volume;

    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 1.35;

    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 256;
    this.analyser.smoothingTimeConstant = 0.82;
    this.freqData = new Uint8Array(this.analyser.frequencyBinCount);

    // Synthesize 3.4s lush stereo hall impulse response
    const sampleRate = this.ctx.sampleRate;
    const len = Math.floor(sampleRate * 3.4);
    const impulse = this.ctx.createBuffer(2, len, sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const decay = Math.pow(1 - i / len, 2.7);
        data[i] = (Math.random() * 2 - 1) * decay * 0.45;
      }
    }
    this.reverbNode = this.ctx.createConvolver();
    this.reverbNode.buffer = impulse;

    const wetGain = this.ctx.createGain();
    wetGain.gain.value = 0.38;
    const dryGain = this.ctx.createGain();
    dryGain.gain.value = 0.92;

    this.musicGain.connect(dryGain);
    this.musicGain.connect(this.reverbNode);
    this.reverbNode.connect(wetGain);

    dryGain.connect(compressor);
    wetGain.connect(compressor);
    compressor.connect(this.masterGain);
    this.masterGain.connect(this.analyser);
    this.analyser.connect(this.ctx.destination);
  }

  _unlockMobileAudio() {
    if (!this.ctx) return;
    try {
      // Play a 1-frame buffer synchronously inside user gesture to unlock iOS/Android Web Audio
      const silent = this.ctx.createBuffer(1, 1, this.ctx.sampleRate);
      const src = this.ctx.createBufferSource();
      src.buffer = silent;
      src.connect(this.ctx.destination);
      src.start(0);
    } catch {
      // ignore if context not ready
    }
  }

  start() {
    this._ensureContext();
    if (!this.ctx) return;
    this._unlockMobileAudio();
    if (this.ctx.state !== 'running') {
      this.ctx.resume().catch(() => {});
    }
    if (!this._unlockBound && typeof window !== 'undefined') {
      this._unlockBound = true;
      const resumeOnTap = () => {
        if (this.ctx && this.isPlaying && this.ctx.state !== 'running') {
          this._unlockMobileAudio();
          this.ctx.resume().catch(() => {});
        }
      };
      window.addEventListener('touchstart', resumeOnTap, { passive: true });
      window.addEventListener('pointerdown', resumeOnTap, { passive: true });
    }
    if (this.isPlaying) return;
    this.isPlaying = true;
    this.lastTick = performance.now();
    this._scheduleLoop();
    this._emit();
  }

  pause() {
    if (!this.isPlaying) return;
    this.isPlaying = false;
    if (this.stepTimer) {
      clearInterval(this.stepTimer);
      this.stepTimer = null;
    }
    this._emit();
  }

  togglePlay() {
    if (this.isPlaying) {
      this.pause();
    } else {
      this.start();
    }
  }

  setMuted(muted) {
    this.isMuted = Boolean(muted);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.isMuted ? 0 : this.volume, this.ctx.currentTime, 0.06);
    }
    this._emit();
  }

  toggleMute() {
    this.setMuted(!this.isMuted);
  }

  setVolume(val) {
    this.volume = Math.max(0, Math.min(1, Number(val)));
    if (this.volume > 0 && this.isMuted) {
      this.isMuted = false;
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.isMuted ? 0 : this.volume, this.ctx.currentTime, 0.05);
    }
    this._emit();
  }

  seek(seconds) {
    this.elapsed = Math.max(0, Math.min(TOTAL_DURATION, Number(seconds)));
    this.stepIndex = Math.floor(this.elapsed / 0.5);
    this._emit();
  }

  setSection(section) {
    this.currentSection = section;
    if (!this.ctx || !this.isPlaying) return;
    if (section === 'vortex') this.triggerSfx('whoosh');
    if (section === 'scan') this.triggerSfx('impact');
    if (section === 'reveal') this.triggerSfx('climax');
    if (section === 'globe') this.triggerSfx('chime');
  }

  _playPianoNote(freq, gainAmt = 0.14, duration = 2.6, panVal = 0) {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();
    const pan = this.ctx.createStereoPanner();

    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, now);
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 2, now);

    const osc2Gain = this.ctx.createGain();
    osc2Gain.gain.value = 0.2;

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(3200, now);
    filter.frequency.exponentialRampToValueAtTime(820, now + duration);

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(gainAmt * 1.45, now + 0.02);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    pan.pan.value = panVal;

    osc1.connect(filter);
    osc2.connect(osc2Gain);
    osc2Gain.connect(filter);
    filter.connect(env);
    env.connect(pan);
    pan.connect(this.musicGain);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + duration + 0.05);
    osc2.stop(now + duration + 0.05);
  }

  _playStringPad(freqs, gainAmt = 0.075, duration = 4.6) {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(650, now);
    filter.frequency.linearRampToValueAtTime(1450, now + duration * 0.45);
    filter.frequency.linearRampToValueAtTime(700, now + duration);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(gainAmt, now + 1.35);
    env.gain.setValueAtTime(gainAmt * 0.9, now + duration - 1.4);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    filter.connect(env);
    env.connect(this.musicGain);

    freqs.forEach((f, idx) => {
      const o1 = this.ctx.createOscillator();
      const o2 = this.ctx.createOscillator();
      o1.type = 'sawtooth';
      o2.type = 'sawtooth';
      o1.frequency.value = f;
      o2.frequency.value = f * 1.004; // warm string chorus detune
      const g = this.ctx.createGain();
      g.gain.value = idx === 0 ? 0.28 : 0.18;
      o1.connect(g);
      o2.connect(g);
      g.connect(filter);
      o1.start(now);
      o2.start(now);
      o1.stop(now + duration + 0.05);
      o2.stop(now + duration + 0.05);
    });
  }

  _playSubBass(freq, gainAmt = 0.24, duration = 3.8) {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const oscHarm = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    const harmGain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    // Add octave-above overtone so phone speakers clearly reproduce the warm bassline
    oscHarm.type = 'triangle';
    oscHarm.frequency.setValueAtTime(freq * 2, now);
    harmGain.gain.value = 0.42;

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(gainAmt, now + 0.2);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(env);
    oscHarm.connect(harmGain);
    harmGain.connect(env);
    env.connect(this.musicGain);
    osc.start(now);
    oscHarm.start(now);
    osc.stop(now + duration + 0.05);
    oscHarm.stop(now + duration + 0.05);
  }

  triggerSfx(kind) {
    if (!this.ctx || !this.musicGain || this.isMuted) return;
    const now = this.ctx.currentTime;
    if (kind === 'chime') {
      const notes = [NOTE.D5, NOTE.Fs5, NOTE.A5];
      notes.forEach((f, i) => {
        setTimeout(() => this._playPianoNote(f, 0.075, 1.8, (i - 1) * 0.45), i * 85);
      });
    } else if (kind === 'sparkle') {
      const f = [NOTE.A4, NOTE.Cs5, NOTE.E5, NOTE.Fs5, NOTE.A5][Math.floor(Math.random() * 5)];
      this._playPianoNote(f, 0.055, 1.4, (Math.random() - 0.5) * 1.2);
    } else if (kind === 'whoosh') {
      const len = Math.floor(this.ctx.sampleRate * 2.2);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.Q.value = 2.4;
      filt.frequency.setValueAtTime(140, now);
      filt.frequency.exponentialRampToValueAtTime(1600, now + 1.5);
      filt.frequency.exponentialRampToValueAtTime(320, now + 2.2);
      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.001, now);
      env.gain.linearRampToValueAtTime(0.11, now + 1.1);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 2.2);
      src.connect(filt);
      filt.connect(env);
      env.connect(this.musicGain);
      src.start(now);
    } else if (kind === 'impact' || kind === 'climax') {
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(kind === 'climax' ? 110 : 88, now);
      osc.frequency.exponentialRampToValueAtTime(34, now + 1.4);
      env.gain.setValueAtTime(kind === 'climax' ? 0.42 : 0.28, now);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 1.8);
      osc.connect(env);
      env.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 1.85);
      if (kind === 'climax') {
        this._playStringPad([NOTE.D3, NOTE.Fs3, NOTE.A3, NOTE.D4, NOTE.Fs4, NOTE.A4], 0.12, 5.5);
        [NOTE.D5, NOTE.Fs5, NOTE.A5].forEach((f, i) => {
          setTimeout(() => this._playPianoNote(f, 0.12, 3.2, (i - 1) * 0.4), i * 110);
        });
      }
    } else if (kind === 'firework') {
      const len = Math.floor(this.ctx.sampleRate * 0.65);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'highpass';
      filt.frequency.value = 900;
      const env = this.ctx.createGain();
      env.gain.value = 0.08;
      src.connect(filt);
      filt.connect(env);
      env.connect(this.musicGain);
      src.start(now);
      this._playPianoNote(NOTE.A5, 0.045, 1.0, (Math.random() - 0.5) * 1.4);
    }
  }

  _scheduleLoop() {
    if (this.stepTimer) clearInterval(this.stepTimer);
    this._tickStep();
    this.stepTimer = setInterval(() => {
      if (!this.isPlaying) return;
      const now = performance.now();
      const dt = (now - this.lastTick) / 1000;
      this.lastTick = now;
      this.elapsed = (this.elapsed + dt) % TOTAL_DURATION;
      this._tickStep();
      this._emit();
    }, 500);
  }

  _tickStep() {
    const chordIdx = Math.floor(this.stepIndex / 8) % CHORDS.length;
    const chord = CHORDS[chordIdx];
    const barPos = this.stepIndex % 8;

    // Intensity ramps across the 25s reconstruction & climax
    const intensity =
      this.currentSection === 'reveal'
        ? 1.0
        : this.currentSection === 'portrait'
        ? 0.85
        : this.currentSection === 'globe'
        ? 0.72
        : 0.6;

    if (barPos === 0) {
      this._playSubBass(chord.root, 0.24 * intensity, 4.1);
      this._playStringPad(chord.pad, 0.11 * intensity, 4.2);
    }

    const arpNote = chord.arp[barPos % chord.arp.length];
    const pan = Math.sin(this.stepIndex * 0.7) * 0.45;
    this._playPianoNote(arpNote, 0.16 * intensity, 2.5, pan);

    if (barPos === 3 || barPos === 7) {
      this._playPianoNote(arpNote * 0.5, 0.11 * intensity, 2.8, -pan * 0.6);
    }

    this.stepIndex += 1;
  }

  getTelemetry() {
    if (!this.analyser || !this.freqData || !this.isPlaying || this.isMuted) {
      return { bass: 0.12, mid: 0.12, high: 0.1, energy: 0.12 };
    }
    this.analyser.getByteFrequencyData(this.freqData);
    const avg = (start, end) => {
      let s = 0;
      for (let i = start; i < end; i++) s += this.freqData[i];
      return s / Math.max(1, (end - start) * 255);
    };
    const bass = avg(0, 8);
    const mid = avg(8, 32);
    const high = avg(32, 96);
    return {
      bass,
      mid,
      high,
      energy: bass * 0.5 + mid * 0.35 + high * 0.15,
    };
  }

  getState() {
    return {
      isPlaying: this.isPlaying,
      isMuted: this.isMuted,
      volume: this.volume,
      currentTime: this.elapsed,
      duration: TOTAL_DURATION,
      section: this.currentSection,
    };
  }
}

export const soundtrack = new CinematicSoundtrack();
