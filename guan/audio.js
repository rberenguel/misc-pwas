/**
 * GUĀN — Procedural Web Audio Pentatonic Soundscape (guzheng plucks, war horn, bow twangs).
 */

const PENTA = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25];

export class GuanAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.lastArrowAt = 0;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  tone(freq, dur, type = 'triangle', gainPeak = 0.08, delay = 0) {
    if (this.muted || !this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gainPeak, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  playRotate() {
    this.tone(PENTA[3], 0.08, 'triangle', 0.045);
  }

  playSelect() {
    this.tone(PENTA[4], 0.07, 'sine', 0.04);
  }

  playPlace(hasSynergy = false) {
    this.tone(PENTA[0], 0.14, 'triangle', 0.08);
    this.tone(PENTA[2], 0.16, 'triangle', 0.06, 0.045);
    if (hasSynergy) {
      this.tone(PENTA[4], 0.24, 'sine', 0.07, 0.09);
      this.tone(PENTA[5], 0.32, 'sine', 0.065, 0.14);
    }
  }

  playTileBuilt() {
    const f = PENTA[2 + Math.floor(Math.random() * 4)];
    this.tone(f, 0.12, 'sine', 0.035);
  }

  playArrow() {
    const now = performance.now();
    if (now - this.lastArrowAt < 95) return;
    this.lastArrowAt = now;
    this.tone(540 + Math.random() * 120, 0.055, 'sawtooth', 0.022);
  }

  playHorn() {
    if (this.muted || !this.ctx) return;
    // Deep steppe frontier war horn (low sawtooth + fifth)
    this.tone(110, 0.9, 'sawtooth', 0.06, 0);
    this.tone(164.81, 0.85, 'triangle', 0.05, 0.05);
  }

  playStele() {
    this.tone(PENTA[0], 0.35, 'sine', 0.07, 0);
    this.tone(PENTA[2], 0.35, 'sine', 0.07, 0.1);
    this.tone(PENTA[4], 0.4, 'sine', 0.08, 0.2);
    this.tone(PENTA[5], 0.55, 'triangle', 0.08, 0.32);
  }

  playWaveCleared() {
    this.tone(PENTA[2], 0.2, 'triangle', 0.065, 0);
    this.tone(PENTA[4], 0.25, 'triangle', 0.065, 0.09);
    this.tone(PENTA[5], 0.35, 'sine', 0.07, 0.18);
  }

  playError() {
    this.tone(155, 0.1, 'sawtooth', 0.04);
  }

  playVictoryFanfare() {
    if (this.muted || !this.ctx) return;
    // Regal ascending pentatonic guzheng & bronze bell fanfare
    const notes = [
      [PENTA[0], 0.00, 0.45, 'triangle', 0.075],
      [PENTA[2], 0.11, 0.45, 'triangle', 0.075],
      [PENTA[3], 0.22, 0.48, 'triangle', 0.08],
      [PENTA[5], 0.34, 0.65, 'sine',     0.085],
      [PENTA[6], 0.48, 0.70, 'sine',     0.075],
      [PENTA[7], 0.64, 1.10, 'triangle', 0.09],
      [PENTA[5] * 2, 0.80, 1.25, 'sine', 0.065],
    ];
    for (const [f, d, dur, typ, g] of notes) {
      this.tone(f, dur, typ, g, d);
    }
  }

  playFireworkBurst(grand = false) {
    if (this.muted || !this.ctx) return;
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
    bg.gain.exponentialRampToValueAtTime(grand ? 0.085 : 0.055, t0 + 0.01);
    bg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);
    boom.connect(bg);
    bg.connect(this.ctx.destination);
    boom.start(t0);
    boom.stop(t0 + 0.25);

    // Delicate shimmering pentatonic spark chimes
    const sparkCount = grand ? 3 : 2;
    for (let i = 0; i < sparkCount; i++) {
      const f = PENTA[4 + Math.floor(Math.random() * 4)] * (grand && i === 0 ? 2 : 1.5);
      this.tone(f, 0.28 + Math.random() * 0.18, 'sine', grand ? 0.036 : 0.026, 0.02 + i * 0.045);
    }
  }
}
