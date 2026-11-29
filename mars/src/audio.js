/*
 * MARS Optional Web Audio Soundscape (inspired by misc-pwas synth style)
 * Muted by default; rate-limited micro-tones mapped to Core War events.
 */

let audioEnabled = false;
let audioCtx = null;
let lastTickMs = 0;

// Clean minor pentatonic frequencies (Hz)
const SCALE = [220, 261.63, 293.66, 329.63, 392.0, 440, 523.25, 587.33, 659.25];

export function initAudio() {
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) audioCtx = new Ctx();
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
}

export function isAudioEnabled() {
  return audioEnabled;
}

export function toggleAudio() {
  initAudio();
  audioEnabled = !audioEnabled;
  if (audioEnabled) playTone(523.25, 0.08, 'sine', 0.08);
  return audioEnabled;
}

export function playTone(freq, dur, type = 'sine', gainLevel = 0.08) {
  if (!audioEnabled || !audioCtx) return;
  try {
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(gainLevel, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + dur);
  } catch {
    // ignore audio context errors
  }
}

/* Rate-limited live battle micro-sonification */
export function playBattlePulse({ pc = 0, coresize = 8000, deltaProcs = 0, writes = 0 }) {
  if (!audioEnabled || !audioCtx) return;
  const now = performance.now();
  if (now - lastTickMs < 65) return;
  lastTickMs = now;

  const idx = Math.floor(((pc % coresize) / coresize) * SCALE.length) % SCALE.length;
  if (deltaProcs > 0) {
    // Process split (SPL): bright subtle chime
    playTone(SCALE[idx] * 1.5, 0.06, 'triangle', 0.055);
  } else if (deltaProcs < 0) {
    // Process died (DAT): crisp low thump
    playTone(110, 0.12, 'sawtooth', 0.07);
  } else if (writes > 0) {
    // Memory write ripple
    playTone(SCALE[idx], 0.045, 'sine', 0.035);
  }
}

export function playBreakpointHit() {
  playTone(659.25, 0.09, 'triangle', 0.09);
}

export function playRoundEnd(hasWinner) {
  if (!audioEnabled || !audioCtx) return;
  if (hasWinner) {
    playTone(329.63, 0.14, 'triangle', 0.09);
    setTimeout(() => playTone(440, 0.16, 'triangle', 0.09), 80);
    setTimeout(() => playTone(659.25, 0.24, 'sine', 0.10), 160);
  } else {
    playTone(261.63, 0.18, 'sine', 0.08);
    setTimeout(() => playTone(220, 0.24, 'sine', 0.08), 100);
  }
}
