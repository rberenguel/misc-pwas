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
}
