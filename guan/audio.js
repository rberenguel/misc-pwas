/**
 * GUĀN — Procedural Web Audio Sound Effects (harmonized in D pentatonic with GuanMusic).
 */

// D Major / B Minor pentatonic (D4, E4, F#4, A4, B4, D5, E5, F#5) — matches classical soundtrack!
const PENTA = [293.66, 329.63, 369.99, 440.0, 493.88, 587.33, 659.25, 739.99];
const SFX_VOL_KEY = 'guan.sfxVol';
const SFX_MUTE_KEY = 'guan.sfxMuted';

export class GuanAudio {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.volume = this.loadVolume();
    this.muted = this.loadMuted();
    this.lastArrowAt = 0;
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
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  toggleMute() {
    return this.setMuted(!this.muted);
  }

  tone(freq, dur, type = 'triangle', gainPeak = 0.06, delay = 0) {
    if (this.muted || this.volume <= 0.001 || !this.ctx || !this.masterGain) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gainPeak, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  playRotate() {
    this.tone(PENTA[3], 0.07, 'triangle', 0.032);
  }

  playSelect() {
    this.tone(PENTA[4], 0.06, 'sine', 0.028);
  }

  playPlace(hasSynergy = false) {
    this.tone(PENTA[0], 0.12, 'triangle', 0.052);
    this.tone(PENTA[2], 0.14, 'triangle', 0.042, 0.045);
    if (hasSynergy) {
      this.tone(PENTA[3], 0.22, 'sine', 0.048, 0.09);
      this.tone(PENTA[5], 0.28, 'sine', 0.045, 0.14);
    }
  }

  playTileBuilt() {
    // Intentionally silent so background tile completions/rebuilds never interrupt the ambient score
  }

  playArrow() {
    const now = performance.now();
    if (now - this.lastArrowAt < 110) return;
    this.lastArrowAt = now;
    this.tone(540 + Math.random() * 120, 0.05, 'sawtooth', 0.016);
  }

  playHorn() {
    if (this.muted || this.volume <= 0.001 || !this.ctx) return;
    // Deep steppe frontier war horn (D2 + A2 fifth, harmonized with D pentatonic)
    this.tone(110, 0.9, 'sawtooth', 0.048, 0);
    this.tone(146.83, 0.85, 'triangle', 0.042, 0.05);
  }

  playStele() {
    this.tone(PENTA[0], 0.35, 'sine', 0.055, 0);
    this.tone(PENTA[2], 0.35, 'sine', 0.055, 0.1);
    this.tone(PENTA[3], 0.4, 'sine', 0.06, 0.2);
    this.tone(PENTA[5], 0.55, 'triangle', 0.06, 0.32);
  }

  playWaveCleared() {
    this.tone(PENTA[2], 0.2, 'triangle', 0.05, 0);
    this.tone(PENTA[3], 0.25, 'triangle', 0.05, 0.09);
    this.tone(PENTA[5], 0.35, 'sine', 0.055, 0.18);
  }

  playError() {
    this.tone(155, 0.09, 'sawtooth', 0.032);
  }

  playVictoryFanfare() {
    if (this.muted || this.volume <= 0.001 || !this.ctx) return;
    // Regal ascending D-pentatonic guzheng & bronze bell fanfare
    const notes = [
      [PENTA[0], 0.00, 0.45, 'triangle', 0.06],
      [PENTA[2], 0.11, 0.45, 'triangle', 0.06],
      [PENTA[3], 0.22, 0.48, 'triangle', 0.065],
      [PENTA[5], 0.34, 0.65, 'sine',     0.07],
      [PENTA[6], 0.48, 0.70, 'sine',     0.06],
      [PENTA[7], 0.64, 1.10, 'triangle', 0.07],
      [PENTA[5] * 2, 0.80, 1.25, 'sine', 0.05],
    ];
    for (const [f, d, dur, typ, g] of notes) {
      this.tone(f, dur, typ, g, d);
    }
  }

  playFireworkBurst(grand = false) {
    if (this.muted || this.volume <= 0.001 || !this.ctx || !this.masterGain) return;
    const now = performance.now();
    if (now - (this.lastFireworkAt || 0) < 120) return;
    this.lastFireworkAt = now;

    // Warm distant festival thump (low pitch-dropping sine)
    const t0 = this.ctx.currentTime;
    const boom = this.ctx.createOscillator();
    const bg = this.ctx.createGain();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(grand ? 135 : 160, t0);
    boom.frequency.exponentialRampToValueAtTime(48, t0 + 0.16);
    bg.gain.setValueAtTime(0.0001, t0);
    bg.gain.exponentialRampToValueAtTime(grand ? 0.068 : 0.044, t0 + 0.01);
    bg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);
    boom.connect(bg);
    bg.connect(this.masterGain);
    boom.start(t0);
    boom.stop(t0 + 0.25);

    // Delicate shimmering pentatonic spark chimes
    const sparkCount = grand ? 3 : 2;
    for (let i = 0; i < sparkCount; i++) {
      const f = PENTA[4 + Math.floor(Math.random() * 4)] * (grand && i === 0 ? 2 : 1.5);
      this.tone(f, 0.28 + Math.random() * 0.18, 'sine', grand ? 0.03 : 0.022, 0.02 + i * 0.045);
    }
  }
}
