/**
 * GUĀN — Organic Classical Frontier Sound Effects (Web Audio physical/acoustic synthesis).
 * Zero electronic arcade beeps: bamboo & Weiqi wood taps, parchment stamp thuds, feathered bow whooshes,
 * mountain bronze war horns, temple bells (zhōng), and festival paper-cracker bursts — all harmonized
 * in D pentatonic with GuanMusic.
 */

const SFX_VOL_KEY = 'guan.sfxVol';
const SFX_MUTE_KEY = 'guan.sfxMuted';

export class GuanAudio {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.noiseBuffer = null;
    this.volume = this.loadVolume();
    this.muted = this.loadMuted();
    this.lastArrowAt = 0;
    this.lastFireworkAt = 0;
  }

  loadVolume() {
    try {
      const v = parseFloat(localStorage.getItem(SFX_VOL_KEY));
      if (Number.isFinite(v)) return Math.max(0, Math.min(1, v));
    } catch {}
    return 0.55;
  }

  loadMuted() {
    try {
      return localStorage.getItem(SFX_MUTE_KEY) === '1';
    } catch {}
    return false;
  }

  getVolume() {
    return this.volume;
  }

  effectiveGain() {
    return this.muted || this.volume <= 0.001 ? 0 : Math.pow(this.volume, 1.45);
  }

  syncGain() {
    if (!this.masterGain || !this.ctx) return;
    const target = this.effectiveGain();
    try {
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.03);
    } catch {
      this.masterGain.gain.value = target;
    }
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, Number(v) || 0));
    if (this.volume > 0.001 && this.muted) this.muted = false;
    try {
      localStorage.setItem(SFX_VOL_KEY, String(this.volume));
      localStorage.setItem(SFX_MUTE_KEY, this.muted ? '1' : '0');
    } catch {}
    this.syncGain();
    return this.volume;
  }

  setMuted(flag) {
    this.muted = Boolean(flag);
    try {
      localStorage.setItem(SFX_MUTE_KEY, this.muted ? '1' : '0');
    } catch {}
    this.syncGain();
    return this.muted;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        this.ctx = new AC();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.effectiveGain();
        this.masterGain.connect(this.ctx.destination);
        this.buildNoiseBuffer();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  buildNoiseBuffer() {
    if (!this.ctx) return;
    const len = Math.floor(this.ctx.sampleRate * 1.2);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
  }

  toggleMute() {
    return this.setMuted(!this.muted);
  }

  isAudible() {
    return !this.muted && this.volume > 0.001 && Boolean(this.ctx) && Boolean(this.masterGain);
  }

  // --- Organic Acoustic Primitives ---

  /** Filtered noise burst (paper brush, arrow air-whoosh, wood mallet transient, firework crackle) */
  noiseBurst({ dur = 0.05, freq = 1200, freqEnd = null, q = 1.4, type = 'bandpass', peak = 0.06, delay = 0, attack = 0.004 } = {}) {
    if (!this.isAudible() || !this.noiseBuffer) return;
    const t0 = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const offset = Math.random() * 0.6;

    const filt = this.ctx.createBiquadFilter();
    filt.type = type;
    filt.frequency.setValueAtTime(freq, t0);
    if (freqEnd !== null) {
      filt.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t0 + dur);
    }
    filt.Q.value = q;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    src.connect(filt);
    filt.connect(g);
    g.connect(this.masterGain);
    src.start(t0, offset, dur + 0.03);
  }

  /** Wooden percussion tap (Weiqi stone, bamboo tally, temple clapper) */
  woodTap({ freq = 760, freqEnd = null, dur = 0.045, peak = 0.07, delay = 0 } = {}) {
    if (!this.isAudible()) return;
    const t0 = this.ctx.currentTime + delay;
    // Crisp dry click transient
    this.noiseBurst({ dur: 0.012, freq: freq * 2.1, q: 2.2, peak: peak * 0.45, delay, attack: 0.0015 });
    // Short resonant woody cavity
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    osc.frequency.exponentialRampToValueAtTime(freqEnd || freq * 0.72, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t0);
    osc.stop(t0 + dur + 0.015);
  }

  /** Deep ceremonial skin drum thump (tanggu / taiko body) */
  drumThump({ freq = 118, freqEnd = 46, dur = 0.28, peak = 0.14, delay = 0 } = {}) {
    if (!this.isAudible()) return;
    const t0 = this.ctx.currentTime + delay;
    this.noiseBurst({ dur: 0.025, freq: 380, freqEnd: 140, q: 1.0, type: 'lowpass', peak: peak * 0.35, delay, attack: 0.002 });
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    osc.frequency.exponentialRampToValueAtTime(freqEnd, t0 + dur * 0.7);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  /** Authentic temple bronze bell (zhōng) using inharmonic bell partial ratios */
  templeBell(baseFreq = 293.66, { dur = 1.65, peak = 0.055, delay = 0 } = {}) {
    if (!this.isAudible()) return;
    const t0 = this.ctx.currentTime + delay;
    // Soft felt mallet knock
    this.noiseBurst({ dur: 0.022, freq: baseFreq * 1.8, q: 1.8, peak: peak * 0.4, delay, attack: 0.002 });
    // Classic bronze bell overtone ratios (fundamental, octave, minor 10th shimmer, bright upper ring)
    const partials = [
      [1.0,   1.0,  1.0],
      [2.0,   0.42, 0.72],
      [2.756, 0.22, 0.50],
      [4.07,  0.10, 0.32],
    ];
    for (const [ratio, amp, decayScale] of partials) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq * ratio, t0);
      const pDur = dur * decayScale;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(peak * amp, t0 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + pDur);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + pDur + 0.03);
    }
  }

  // --- Game Event Sound Effects ---

  /** Light bamboo fan-turn click */
  playRotate() {
    this.woodTap({ freq: 1120, freqEnd: 820, dur: 0.030, peak: 0.055 });
    this.noiseBurst({ dur: 0.035, freq: 2400, freqEnd: 1500, q: 1.2, peak: 0.022 });
  }

  /** Crisp Weiqi stone / wooden tally tap */
  playSelect() {
    this.woodTap({ freq: 820, freqEnd: 610, dur: 0.032, peak: 0.052 });
  }

  /** Tactile seal-stamp onto Xuan paper + gentle temple bell shimmer on synergy */
  playPlace(hasSynergy = false) {
    this.drumThump({ freq: 138, freqEnd: 62, dur: 0.14, peak: 0.10 });
    this.noiseBurst({ dur: 0.055, freq: 1600, freqEnd: 780, q: 0.9, peak: 0.035, delay: 0.006 });
    if (hasSynergy) {
      this.templeBell(587.33, { dur: 1.05, peak: 0.036, delay: 0.05 }); // D5 delicate chime
    }
  }

  playTileBuilt() {
    // Intentionally silent so background tile finishes never interrupt the ambient score
  }

  /** Feathered arrow air-whoosh + damped wooden bowstring release (zero electronic beep!) */
  playArrow() {
    if (!this.isAudible()) return;
    const now = performance.now();
    if (now - this.lastArrowAt < 130) return;
    this.lastArrowAt = now;
    const jitter = 0.88 + Math.random() * 0.24;
    // Feathered arrow whoosh through air
    this.noiseBurst({
      dur: 0.075,
      freq: 2200 * jitter,
      freqEnd: 780 * jitter,
      q: 1.6,
      peak: 0.042,
      attack: 0.008,
    });
    // Subtle wooden bowstring snap
    this.woodTap({ freq: 260 * jitter, freqEnd: 145 * jitter, dur: 0.042, peak: 0.030 });
  }

  /** Ancient mountain bronze war horn (hào) + distant skin war drum */
  playHorn() {
    if (!this.isAudible()) return;
    const t0 = this.ctx.currentTime;
    this.drumThump({ freq: 105, freqEnd: 44, dur: 0.42, peak: 0.14, delay: 0 });
    this.drumThump({ freq: 98, freqEnd: 42, dur: 0.45, peak: 0.10, delay: 0.34 });

    // Filtered low bronze horn reed (D2 = 73.42 Hz + A2 = 110 Hz) with gentle breath swell
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(190, t0);
    filt.frequency.exponentialRampToValueAtTime(480, t0 + 0.32);
    filt.frequency.exponentialRampToValueAtTime(210, t0 + 1.25);
    filt.Q.value = 1.6;

    const hornGain = this.ctx.createGain();
    hornGain.gain.setValueAtTime(0.0001, t0);
    hornGain.gain.exponentialRampToValueAtTime(0.075, t0 + 0.22);
    hornGain.gain.setValueAtTime(0.068, t0 + 0.78);
    hornGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.32);

    filt.connect(hornGain);
    hornGain.connect(this.masterGain);

    for (const [fStart, fMain, type] of [
      [69.5, 73.42, 'sawtooth'], // D2 scoop-in
      [105.0, 110.0, 'triangle'], // A2 fifth body
    ]) {
      const osc = this.ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(fStart, t0);
      osc.frequency.exponentialRampToValueAtTime(fMain, t0 + 0.18);
      osc.connect(filt);
      osc.start(t0);
      osc.stop(t0 + 1.36);
    }
  }

  /** Temple bronze bell toll on Stele or Relic milestone */
  playStele() {
    this.templeBell(293.66, { dur: 1.9, peak: 0.062, delay: 0 });    // D4
    this.templeBell(440.0,  { dur: 1.6, peak: 0.044, delay: 0.22 }); // A4
  }

  /** Peaceful double courtyard bell when a raid is repelled */
  playWaveCleared() {
    this.templeBell(440.0,  { dur: 1.3, peak: 0.045, delay: 0 });    // A4
    this.templeBell(587.33, { dur: 1.6, peak: 0.050, delay: 0.20 }); // D5
  }

  /** Soft dull wooden knock (polite invalid placement / insufficient resources) */
  playError() {
    this.woodTap({ freq: 225, freqEnd: 135, dur: 0.060, peak: 0.068 });
  }

  /** Imperial temple bells + ceremonial skin drum strikes on Victory */
  playVictoryFanfare() {
    if (!this.isAudible()) return;
    this.drumThump({ freq: 112, freqEnd: 46, dur: 0.45, peak: 0.15, delay: 0.0 });
    this.drumThump({ freq: 124, freqEnd: 52, dur: 0.35, peak: 0.12, delay: 0.22 });
    this.drumThump({ freq: 112, freqEnd: 44, dur: 0.50, peak: 0.16, delay: 0.46 });
    this.templeBell(293.66, { dur: 2.4, peak: 0.065, delay: 0.05 }); // D4
    this.templeBell(440.0,  { dur: 2.2, peak: 0.055, delay: 0.36 }); // A4
    this.templeBell(587.33, { dur: 2.6, peak: 0.060, delay: 0.72 }); // D5
  }

  /** Authentic distant festival paper firework pop & crackle (zero sine chimes!) */
  playFireworkBurst(grand = false) {
    if (!this.isAudible()) return;
    const now = performance.now();
    if (now - this.lastFireworkAt < 130) return;
    this.lastFireworkAt = now;

    // Distant air-thump detonation
    this.drumThump({
      freq: grand ? 120 : 145,
      freqEnd: 40,
      dur: grand ? 0.28 : 0.21,
      peak: grand ? 0.12 : 0.085,
    });

    // Organic paper-cracker fizzle & ember crackles
    const pops = grand ? 5 : 3;
    for (let i = 0; i < pops; i++) {
      const d = 0.02 + i * (0.045 + Math.random() * 0.035);
      this.noiseBurst({
        dur: 0.04 + Math.random() * 0.05,
        freq: 2600 + Math.random() * 2400,
        freqEnd: 1100,
        q: 1.5,
        type: 'highpass',
        peak: (grand ? 0.038 : 0.026) * (1 - i * 0.12),
        delay: d,
        attack: 0.002,
      });
    }
  }
}
