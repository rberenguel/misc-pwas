/**
 * Procedural Web Audio soundscape for Gavina.
 * Wind rush, ocean surf, wave-skim spray hiss, wingbeat whoosh,
 * flow harmonic shimmer, and breakthrough chimes — zero audio assets.
 */

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export class FlightAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.ready = false;
    this.masterGain = null;
    this.noiseBuffer = null;

    // Continuous nodes
    this.windFilter = null;
    this.windGain = null;
    this.surfGain = null;
    this.skimGain = null;
    this.padGain = null;
  }

  unlock() {
    if (this.ready) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.85;
      this.masterGain.connect(this.ctx.destination);

      // Build 3-second seamless pink-ish noise buffer
      const sr = this.ctx.sampleRate;
      const len = sr * 3;
      this.noiseBuffer = this.ctx.createBuffer(1, len, sr);
      const data = this.noiseBuffer.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + w * 0.029;
        b1 = 0.985 * b1 + w * 0.032;
        b2 = 0.950 * b2 + w * 0.048;
        data[i] = (b0 + b1 + b2 + w * 0.14) * 0.65;
      }

      const makeLoopingNoise = () => {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        src.loop = true;
        src.start();
        return src;
      };

      // 1. Dynamic Wind Rush
      const windSrc = makeLoopingNoise();
      this.windFilter = this.ctx.createBiquadFilter();
      this.windFilter.type = 'bandpass';
      this.windFilter.frequency.value = 320;
      this.windFilter.Q.value = 1.35;
      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0.0001;
      windSrc.connect(this.windFilter);
      this.windFilter.connect(this.windGain);
      this.windGain.connect(this.masterGain);

      // 2. Ocean Surf Layer
      const surfSrc = makeLoopingNoise();
      const surfFilter = this.ctx.createBiquadFilter();
      surfFilter.type = 'lowpass';
      surfFilter.frequency.value = 240;
      this.surfGain = this.ctx.createGain();
      this.surfGain.gain.value = 0.0001;
      surfSrc.connect(surfFilter);
      surfFilter.connect(this.surfGain);
      this.surfGain.connect(this.masterGain);

      // 3. Wave-Skim Spray Hiss
      const skimSrc = makeLoopingNoise();
      const skimFilter = this.ctx.createBiquadFilter();
      skimFilter.type = 'bandpass';
      skimFilter.frequency.value = 2600;
      skimFilter.Q.value = 0.9;
      this.skimGain = this.ctx.createGain();
      this.skimGain.gain.value = 0.0001;
      skimSrc.connect(skimFilter);
      skimFilter.connect(this.skimGain);
      this.skimGain.connect(this.masterGain);

      // 4. Warm Flow / Cloud-Deck Harmonic Pad (D3 + A3 + E4)
      this.padGain = this.ctx.createGain();
      this.padGain.gain.value = 0.0001;
      const padFilter = this.ctx.createBiquadFilter();
      padFilter.type = 'lowpass';
      padFilter.frequency.value = 720;
      this.padGain.connect(padFilter);
      padFilter.connect(this.masterGain);

      const freqs = [146.83, 220.0, 329.63];
      freqs.forEach((f, idx) => {
        const osc = this.ctx.createOscillator();
        osc.type = idx === 0 ? 'sine' : 'triangle';
        osc.frequency.value = f;
        const g = this.ctx.createGain();
        g.gain.value = idx === 0 ? 0.42 : 0.24;
        osc.connect(g);
        g.connect(this.padGain);
        osc.start();
      });

      this.ready = true;
    } catch (_) {
      this.ready = false;
    }
  }

  setMuted(flag) {
    this.muted = flag;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(flag ? 0 : 0.85, this.ctx.currentTime, 0.06);
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  update(flight, active = true, elder = null) {
    if (!this.ready || !this.ctx) return;
    const now = this.ctx.currentTime;

    if (!active) {
      this.windGain.gain.setTargetAtTime(0.015, now, 0.2);
      this.surfGain.gain.setTargetAtTime(0.02, now, 0.2);
      this.skimGain.gain.setTargetAtTime(0.0001, now, 0.15);
      this.padGain.gain.setTargetAtTime(0.0001, now, 0.3);
      return;
    }

    const airspeed = flight.airspeed || flight.speed;
    const speedNorm = clamp((airspeed - 10) / 62, 0, 1);
    const cloudHush = flight.aboveClouds ? 0.65 : 1.0;

    // Wind pitch & rush rise dramatically in a stoop
    const windFreq = 210 + speedNorm * 950 + flight.tuck * 380;
    const windVol = (flight.inWater ? 0.02 : (0.04 + speedNorm * 0.28 + flight.tuck * 0.12)) * cloudHush;
    this.windFilter.frequency.setTargetAtTime(windFreq, now, 0.08);
    this.windGain.gain.setTargetAtTime(windVol, now, 0.08);

    // Surf grows warmer & closer near ocean swells
    const surfProx = clamp(1 - flight.altAboveWave / 38, 0, 1);
    const surfVol = 0.018 + surfProx * surfProx * 0.22;
    this.surfGain.gain.setTargetAtTime(surfVol, now, 0.12);

    // Crisp spray hiss when skimming inches above waves
    const skimVol = flight.skimming ? clamp((airspeed - 15) / 36, 0.25, 1) * 0.12 : 0.0001;
    this.skimGain.gain.setTargetAtTime(skimVol, now, 0.08);

    // Ethereal harmonic swell blooms with flow, Elder slipstream, above clouds, or Neuromancer Transcendence!
    const flowBloom = clamp((flight.flow - 0.3) / 0.7, 0, 1);
    const wakeBloom = elder ? elder.wakeStrength * 0.085 : 0;
    const cyberBloom = (flight.transcendence || 0) * 0.11;
    const padVol = Math.max(flowBloom * 0.075, wakeBloom, cyberBloom, flight.aboveClouds ? 0.075 : 0) + 0.0001;
    this.padGain.gain.setTargetAtTime(padVol, now, 0.35);
  }

  playFlap(strength = 0.8, fatigue = 0) {
    if (!this.ready || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.45;
    // Slightly deeper, heavier whoosh as wings tire
    const startFreq = 265 - fatigue * 70;
    const endFreq = 98 - fatigue * 24;
    filter.frequency.setValueAtTime(startFreq, now);
    filter.frequency.exponentialRampToValueAtTime(endFreq, now + 0.26);

    const g = this.ctx.createGain();
    const peak = 0.25 * clamp(strength, 0.4, 1.25);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(peak, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.29);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    src.start(now, Math.random() * 1.5, 0.32);
  }

  playGullCall(bright = false) {
    if (!this.ready || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const base = bright ? 1320 : 1080;

    // Two soft distant seagull cry glides
    [0, 0.24].forEach((offset, idx) => {
      const t0 = now + offset;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      const f0 = base * (idx === 0 ? 1.0 : 0.9);
      osc.frequency.setValueAtTime(f0 * 0.92, t0);
      osc.frequency.exponentialRampToValueAtTime(f0 * 1.18, t0 + 0.07);
      osc.frequency.exponentialRampToValueAtTime(f0 * 0.72, t0 + 0.22);

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = f0;
      bp.Q.value = 3.2;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.055, t0 + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.24);

      osc.connect(bp);
      bp.connect(g);
      g.connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.26);
    });
  }

  playSplash() {
    if (!this.ready || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.frequency.exponentialRampToValueAtTime(260, now + 0.55);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.28, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.62);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    src.start(now, Math.random(), 0.68);
  }

  playBump() {
    if (!this.ready || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(135, now);
    osc.frequency.exponentialRampToValueAtTime(62, now + 0.16);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  playArchChime() {
    if (!this.ready || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [440, 659.25]; // A4 + E5
    notes.forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const g = this.ctx.createGain();
      const t0 = now + i * 0.07;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.09, t0 + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.4);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + 1.45);
    });
  }

  playBreakthrough() {
    if (!this.ready || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [293.66, 440.0, 587.33, 659.25]; // D4, A4, D5, E5
    notes.forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const g = this.ctx.createGain();
      const t0 = now + i * 0.11;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.07, t0 + 0.08);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 2.2);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + 2.3);
    });
  }

  playSeaBell() {
    if (!this.ready || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    // Resonant weathered brass buoy bell (inharmonic metallic partials)
    const partials = [
      { f: 246.9, gain: 0.13, dec: 3.4 },
      { f: 498.5, gain: 0.09, dec: 2.6 },
      { f: 742.0, gain: 0.055, dec: 1.9 },
      { f: 1188.0, gain: 0.03, dec: 1.1 }
    ];
    partials.forEach((p) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = p.f;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(p.gain, now + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, now + p.dec);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + p.dec + 0.05);
    });
  }

  playFishCatch() {
    if (!this.ready || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    // Crisp surface splash snatch + bright silver glint harmonic
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1800, now);
    bp.frequency.exponentialRampToValueAtTime(720, now + 0.25);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.001, now);
    ng.gain.linearRampToValueAtTime(0.2, now + 0.02);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    src.connect(bp);
    bp.connect(ng);
    ng.connect(this.masterGain);
    src.start(now, Math.random(), 0.32);

    [587.33, 880.0].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const g = this.ctx.createGain();
      const t0 = now + i * 0.055;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.075, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.65);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.7);
    });
  }

  playStreamerSnap() {
    if (!this.ready || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 2.0;
    bp.frequency.setValueAtTime(920, now);
    bp.frequency.exponentialRampToValueAtTime(420, now + 0.16);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.14, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(now, Math.random(), 0.2);
  }

  playPerchSettle() {
    if (!this.ready || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    // Soft flutter settle
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 340;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.11, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(now, Math.random(), 0.25);
  }

  playBarrelRoll() {
    if (!this.ready || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    // Silky rising-and-falling aerodynamic corkscrew whoosh
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.9;
    bp.frequency.setValueAtTime(340, now);
    bp.frequency.exponentialRampToValueAtTime(1120, now + 0.32);
    bp.frequency.exponentialRampToValueAtTime(380, now + 0.68);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.22, now + 0.18);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(now, Math.random(), 0.76);
  }

  playTrickPing(chain = 1) {
    if (!this.ready || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    // Delicate Alto-style pentatonic note rising softly with unbroken flow chain
    const scale = [392.0, 440.0, 493.88, 587.33, 659.25, 783.99];
    const freq = scale[Math.min(scale.length - 1, Math.max(0, chain - 1))];
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.055, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.85);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.9);
  }

  playTranscendEnter() {
    if (!this.ready || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    // Deep, glassy Neuromancer / Vangelis synth fifths swell sweeping open through lowpass
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 3.2;
    lp.frequency.setValueAtTime(180, now);
    lp.frequency.exponentialRampToValueAtTime(2600, now + 1.35);
    lp.frequency.exponentialRampToValueAtTime(520, now + 3.2);
    lp.connect(this.masterGain);

    const freqs = [110.0, 164.81, 220.0, 329.63, 493.88];
    freqs.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      osc.type = idx < 2 ? 'sawtooth' : 'triangle';
      osc.frequency.value = f * (1 + (idx % 2 === 0 ? 0.003 : -0.003));
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(idx < 2 ? 0.032 : 0.028, now + 0.85);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 3.3);
      osc.connect(g);
      g.connect(lp);
      osc.start(now);
      osc.stop(now + 3.4);
    });
  }

  playPhaseThrough() {
    if (!this.ready || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    // Crystalline neon shiver when slicing straight through solid wireframe stone
    const notes = [587.33, 880.0, 1174.66, 1318.51];
    notes.forEach((f, i) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = f;
      const g = this.ctx.createGain();
      const t0 = now + i * 0.035;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.06, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.72);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.76);
    });
  }

  playWhaleSong() {
    if (!this.ready || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    // Haunting distant deep ocean whale resonance
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(118, now);
    osc.frequency.exponentialRampToValueAtTime(148, now + 0.75);
    osc.frequency.exponentialRampToValueAtTime(84, now + 2.8);

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 260;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.085, now + 0.55);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 3.1);

    osc.connect(lp);
    lp.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 3.2);
  }

  playPassageChime(kind = 'grotto') {
    if (!this.ready || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;

    if (kind === 'skygate') {
      // Airy high pentatonic wind-harp arpeggio near the clouds
      const notes = [440.0, 493.88, 587.33, 659.25, 880.0];
      notes.forEach((f, i) => {
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = f;
        const g = this.ctx.createGain();
        const t0 = now + i * 0.055;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(0.055, t0 + 0.025);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.4);
        osc.connect(g);
        g.connect(this.masterGain);
        osc.start(t0);
        osc.stop(t0 + 1.45);
      });
      return;
    }

    if (kind === 'hangar') {
      // Hollow iron-cathedral metallic sweep + resonant steel chord
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 3.2;
      bp.frequency.setValueAtTime(420, now);
      bp.frequency.exponentialRampToValueAtTime(160, now + 0.85);
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.001, now);
      ng.gain.linearRampToValueAtTime(0.16, now + 0.12);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
      src.connect(bp);
      bp.connect(ng);
      ng.connect(this.masterGain);
      src.start(now, Math.random(), 0.95);

      [164.81, 246.94, 496.0].forEach((f, i) => {
        const osc = this.ctx.createOscillator();
        osc.type = i === 0 ? 'triangle' : 'sine';
        osc.frequency.value = f;
        const g = this.ctx.createGain();
        const t0 = now + i * 0.05;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(0.065, t0 + 0.04);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.9);
        osc.connect(g);
        g.connect(this.masterGain);
        osc.start(t0);
        osc.stop(t0 + 2.0);
      });
      return;
    }

    if (kind === 'citadel') {
      // Sunlit hollow stone rotunda fifths echo
      const notes = [329.63, 493.88, 659.25];
      notes.forEach((f, i) => {
        const osc = this.ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.value = f;
        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 1400;
        const g = this.ctx.createGain();
        const t0 = now + i * 0.085;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(0.068, t0 + 0.05);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 2.1);
        osc.connect(lp);
        lp.connect(g);
        g.connect(this.masterGain);
        osc.start(t0);
        osc.stop(t0 + 2.2);
      });
      return;
    }

    // Sea Cave grotto: deep, warm echoing cavern chord
    const notes = [146.83, 220.0, 369.99];
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 680;
    lp.connect(this.masterGain);
    notes.forEach((f, i) => {
      const osc = this.ctx.createOscillator();
      osc.type = i === 0 ? 'sine' : 'triangle';
      osc.frequency.value = f;
      const g = this.ctx.createGain();
      const t0 = now + i * 0.09;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.075, t0 + 0.12);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 2.4);
      osc.connect(g);
      g.connect(lp);
      osc.start(t0);
      osc.stop(t0 + 2.5);
    });
  }
}
