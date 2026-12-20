/**
 * GUĀN — Mild Generative Classical Chinese Soundtrack (Tone.js).
 * Adapted from the Tone.Sampler + Tone.Transport swing-groove architecture in `puja`,
 * voiced with silk-string zither (guzheng/koto), airy bamboo flute (xiao/shakuhachi),
 * temple woodblock (muyu), and ceremonial frontier war drums (tanggu/taiko).
 *
 * See ./audio/CREDITS.md for Tone.js and FluidR3_GM sample provenance.
 */

// Traditional Chinese Gong / Yu pentatonic chord pools centered on D (D, E, F#, A, B)
const PEACEFUL_CHORDS = [
  [50, 57, 62, 64, 66], // D3 A3 D4 E4 F#4 — warm open ground
  [50, 57, 59, 64, 69], // D3 A3 B3 E4 A4  — misty fifths
  [52, 59, 62, 66, 69], // E3 B3 D4 F#4 A4 — flowing canal
  [57, 62, 64, 69, 71], // A3 D4 E4 A4 B4  — courtyard twilight
];

const HIGH_CHORDS = [
  [62, 66, 69, 74, 76, 81], // D4 F#4 A4 D5 E5 A5
  [64, 69, 71, 76, 78, 83], // E4 A4 B4 E5 F#5 B5
];

// Tense minor pentatonic pools for steppe raid warnings & battles (B minor / A dorian)
const BATTLE_CHORDS = [
  [47, 54, 59, 62, 66], // B2 F#3 B3 D4 F#4
  [45, 52, 57, 62, 64], // A2 E3 A3 D4 E4
  [50, 57, 62, 64, 69], // D3 A3 D4 E4 A4
];

const KEY_DRIFT = [0, 0, 2, -2, 0, 5]; // Gentle modal drift across bars

// Calm, meditative tempo with light triplet swing (adapted from puja's AND_OFFSET = 2/3)
const BPM = 74;
const BEAT_SEC = 60 / BPM;
const AND_OFFSET = BEAT_SEC * (2 / 3);
const STORAGE_KEY = 'guan.music';
const VOLUME_KEY = 'guan.musicVol';

function midiToNote(midi) {
  if (typeof Tone !== 'undefined' && Tone.Frequency) {
    return new Tone.Frequency(midi, 'midi').toNote();
  }
  const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const oct = Math.floor(midi / 12) - 1;
  return `${names[((midi % 12) + 12) % 12]}${oct}`;
}

function safeTrigger(sampler, note, dur, when, vel = 0.7) {
  if (!sampler || !note) return;
  try {
    if (when !== undefined) sampler.triggerAttackRelease(note, dur, when, vel);
    else sampler.triggerAttackRelease(note, dur, undefined, vel);
  } catch {
    // Ignore transient Tone scheduling race on tab switch
  }
}

export class GuanMusic {
  constructor() {
    this.enabled = this.loadPreference();
    this.volume = this.loadVolume();
    this.muted = false;
    this.ready = false;
    this.starting = false;
    this.mood = 'peaceful'; // 'peaceful' | 'warning' | 'battle' | 'victory'
    this.pausedForHidden = false;

    this.masterGain = null;
    this.delayBus = null;
    this.koto = null;
    this.flute = null;
    this.woodblock = null;
    this.drum = null;
    this.loopHandle = null;

    // Generative phrase state
    this.beat = 0; // 0..7 (two 4-beat measures per phrase)
    this.barCount = 0;
    this.chordIndex = 0;
    this.transpose = 0;
    this.fluteCooldown = 2; // wait at least 2 phrases between flute swells
    this.lastKotoMidi = 62;
  }

  loadPreference() {
    try {
      const v = localStorage.getItem(STORAGE_KEY);
      if (v !== null) return v === '1';
    } catch {}
    return true;
  }

  savePreference() {
    try {
      localStorage.setItem(STORAGE_KEY, this.enabled ? '1' : '0');
    } catch {}
  }

  loadVolume() {
    try {
      const v = parseFloat(localStorage.getItem(VOLUME_KEY));
      if (Number.isFinite(v)) return Math.max(0, Math.min(1, v));
    } catch {}
    return 0.78;
  }

  getVolume() {
    return this.volume;
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, Number(v) || 0));
    if (this.volume > 0.001 && !this.enabled) {
      this.enabled = true;
      this.savePreference();
    }
    try {
      localStorage.setItem(VOLUME_KEY, String(this.volume));
    } catch {}
    this.syncTransport();
    return this.volume;
  }

  isEnabled() {
    return this.enabled && this.volume > 0.001;
  }

  isActive() {
    return this.enabled && !this.muted && !this.pausedForHidden && this.volume > 0.001;
  }

  targetGain() {
    if (!this.isActive()) return 0;
    return Math.pow(this.volume, 1.35) * 1.15;
  }

  setEnabled(flag) {
    this.enabled = Boolean(flag);
    this.savePreference();
    this.syncTransport();
    return this.enabled;
  }

  toggleEnabled() {
    return this.setEnabled(!this.enabled);
  }

  setMuted(flag) {
    this.muted = Boolean(flag);
    this.syncTransport();
  }

  setHidden(hidden) {
    this.pausedForHidden = Boolean(hidden);
    this.syncTransport();
  }

  setMood(nextMood) {
    if (this.mood === nextMood) return;
    this.mood = nextMood;
    if (nextMood === 'battle' || nextMood === 'warning') {
      this.chordIndex = 0;
    }
  }

  syncTransport() {
    if (!this.ready || typeof Tone === 'undefined') return;
    const active = this.isActive();
    const gainVal = this.targetGain();
    if (this.masterGain) {
      try {
        this.masterGain.gain.rampTo(gainVal, 0.18);
      } catch {
        this.masterGain.gain.value = gainVal;
      }
    }
    try {
      if (active) {
        if (Tone.Transport.state !== 'started') {
          Tone.Transport.start();
        }
      } else if (Tone.Transport.state === 'started') {
        Tone.Transport.pause();
      }
    } catch {}
  }

  unlock() {
    if (typeof Tone === 'undefined') return;
    if (this.ready) {
      Tone.start().catch(() => {});
      this.syncTransport();
      return;
    }
    if (this.starting) return;
    this.starting = true;

    Tone.start()
      .catch(() => {})
      .finally(() => {
        try {
          this.masterGain = new Tone.Gain(this.targetGain()).toDestination();
          // Light courtyard echo (low CPU on mobile, warm acoustic space for silk strings & flute)
          this.delayBus = new Tone.FeedbackDelay({
            delayTime: BEAT_SEC * 0.75,
            feedback: 0.22,
            wet: 0.18,
          }).connect(this.masterGain);

          let loaded = 0;
          const total = 4;
          const onOneLoaded = () => {
            loaded++;
            if (loaded >= total && !this.ready) {
              this.ready = true;
              this.startLoop();
              this.syncTransport();
            }
          };

          this.koto = new Tone.Sampler({
            attack: 0.005,
            release: 1.4,
            volume: -6,
            baseUrl: './audio/samples/koto/',
            urls: {
              D3: 'D3.mp3',
              A3: 'A3.mp3',
              D4: 'D4.mp3',
              A4: 'A4.mp3',
              D5: 'D5.mp3',
              A5: 'A5.mp3',
            },
            onload: onOneLoaded,
          }).connect(this.delayBus);

          this.flute = new Tone.Sampler({
            attack: 0.28,
            release: 1.8,
            volume: -11,
            baseUrl: './audio/samples/flute/',
            urls: {
              D4: 'D4.mp3',
              A4: 'A4.mp3',
              D5: 'D5.mp3',
              A5: 'A5.mp3',
            },
            onload: onOneLoaded,
          }).connect(this.delayBus);

          this.woodblock = new Tone.Sampler({
            attack: 0,
            release: 0.22,
            volume: -16,
            baseUrl: './audio/samples/woodblock/',
            urls: {
              C5: 'C5.mp3',
              G5: 'G5.mp3',
            },
            onload: onOneLoaded,
          }).connect(this.masterGain);

          this.drum = new Tone.Sampler({
            attack: 0,
            release: 0.65,
            volume: -8,
            baseUrl: './audio/samples/drum/',
            urls: {
              C2: 'C2.mp3',
              G2: 'G2.mp3',
            },
            onload: onOneLoaded,
          }).connect(this.masterGain);
        } catch {
          this.starting = false;
        }
      });
  }

  startLoop() {
    if (this.loopHandle !== null || typeof Tone === 'undefined') return;
    this.loopHandle = Tone.Transport.scheduleRepeat((time) => this.tickBeat(time), BEAT_SEC);
  }

  getActiveChord() {
    if (this.mood === 'battle' || this.mood === 'warning') {
      return BATTLE_CHORDS[this.chordIndex % BATTLE_CHORDS.length];
    }
    const useHigh = this.mood === 'victory' || (this.barCount % 4 === 3 && Math.random() < 0.55);
    const pool = useHigh ? HIGH_CHORDS : PEACEFUL_CHORDS;
    return pool[this.chordIndex % pool.length];
  }

  pickMelodicMidi(chord) {
    // Prefer gentle stepwise motion near the previous note so phrases feel lyrical rather than random leaps
    let best = chord[Math.floor(Math.random() * chord.length)] + this.transpose;
    if (Math.random() < 0.65) {
      const sorted = [...chord]
        .map((m) => m + this.transpose)
        .sort((a, b) => Math.abs(a - this.lastKotoMidi) - Math.abs(b - this.lastKotoMidi));
      const pick = sorted[Math.min(sorted.length - 1, Math.floor(Math.random() * 3))];
      if (pick !== undefined) best = pick;
    }
    this.lastKotoMidi = best;
    return best;
  }

  /**
   * One beat of the mild generative East Asian score.
   * 8-beat phrase with triplet-swung offbeats (AND_OFFSET = 2/3 beat) and generous silence.
   */
  tickBeat(time) {
    if (!this.isActive() || !this.ready) return;

    const b = this.beat;
    if (b === 0) {
      this.barCount++;
      // Rotate chord softly every 2 bars, drift mode occasionally every 6 bars
      if (this.barCount % 2 === 0) {
        this.chordIndex = (this.chordIndex + 1 + (Math.random() < 0.35 ? 1 : 0)) % 4;
      }
      if (this.barCount % 6 === 0 && this.mood === 'peaceful') {
        this.transpose = KEY_DRIFT[Math.floor(this.barCount / 6) % KEY_DRIFT.length];
      } else if (this.mood === 'battle' || this.mood === 'warning') {
        this.transpose = 0;
      }
      if (this.fluteCooldown > 0) this.fluteCooldown--;
    }

    const chord = this.getActiveChord();
    const isBattle = this.mood === 'battle';
    const isWarning = this.mood === 'warning';
    const isVictory = this.mood === 'victory';

    // 1. Guzheng / Koto silk-string zither — sparse, breathing pentatonic phrases
    const strongBeat = b === 0 || b === 2 || b === 4 || b === 6;
    const pluckChance = isVictory ? 0.85 : isBattle ? 0.68 : strongBeat ? 0.56 : 0.22;
    if (Math.random() < pluckChance) {
      const midi = this.pickMelodicMidi(chord);
      const dur = isBattle ? 0.65 + Math.random() * 0.55 : 1.15 + Math.random() * 1.1;
      const vel = (strongBeat ? 0.68 : 0.48) * (0.85 + Math.random() * 0.25);
      safeTrigger(this.koto, midiToNote(midi), dur, time, vel);

      // Gentle root-fifth warmth on downbeat 0
      if (b === 0 && !isBattle && Math.random() < 0.45) {
        safeTrigger(this.koto, midiToNote(chord[0] + this.transpose), 1.8, time + 0.04, 0.42);
      }
    }

    // Swung offbeat grace pluck (triplet 2/3 feel adapted from puja — subtle & unhurried!)
    const swingChance = isVictory ? 0.55 : isBattle ? 0.42 : (b === 1 || b === 5) ? 0.28 : 0.10;
    if (Math.random() < swingChance) {
      const graceMidi = chord[Math.floor(Math.random() * chord.length)] + this.transpose;
      safeTrigger(this.koto, midiToNote(graceMidi), 0.75, time + AND_OFFSET, 0.36);
    }

    // 2. Bamboo Flute (Xiao / Shakuhachi) — rare misty sustained breath in peaceful & victory moments
    if (!isBattle && !isWarning && (b === 0 || b === 4) && this.fluteCooldown <= 0 && Math.random() < 0.34) {
      const hiPool = chord.filter((m) => m >= 62);
      const base = hiPool.length > 0 ? hiPool[Math.floor(Math.random() * hiPool.length)] : 69;
      const midi = Math.max(62, Math.min(81, base + this.transpose));
      safeTrigger(this.flute, midiToNote(midi), 2.4 + Math.random() * 1.2, time + 0.06, 0.55);
      this.fluteCooldown = isVictory ? 1 : 2 + Math.floor(Math.random() * 2);
    }

    // 3. Temple Woodblock (Muyu) — whisper-soft meditative pulse with gentle swing
    if (!isBattle) {
      if (b === 0 && Math.random() < 0.65) {
        safeTrigger(this.woodblock, 'C5', 0.18, time, 0.45);
      } else if ((b === 2 || b === 6) && Math.random() < 0.38) {
        safeTrigger(this.woodblock, 'G5', 0.14, time + AND_OFFSET, 0.30);
      }
    } else if (b % 2 === 1 && Math.random() < 0.45) {
      safeTrigger(this.woodblock, 'G5', 0.12, time, 0.36);
    }

    // 4. Frontier War Drum (Tanggu / Taiko) — distant heartbeat on warning, steady pulse in battle
    if (isWarning) {
      if (b === 0 || b === 4) {
        safeTrigger(this.drum, 'C2', 0.7, time, 0.42);
      }
    } else if (isBattle) {
      if (b === 0 || b === 4) {
        safeTrigger(this.drum, 'C2', 0.75, time, 0.72);
      } else if (b === 2) {
        safeTrigger(this.drum, 'G2', 0.45, time + AND_OFFSET, 0.48);
      } else if (b === 6 && Math.random() < 0.7) {
        safeTrigger(this.drum, 'G2', 0.45, time, 0.52);
      }
    }

    this.beat = (this.beat + 1) % 8;
  }

  // --- Subtle Musical Accents Linked to Frontier Events ---

  onPlace(hasSynergy = false) {
    if (!this.isActive() || !this.ready || !this.koto) return;
    const chord = this.getActiveChord();
    const now = typeof Tone !== 'undefined' ? Tone.now() : undefined;
    const base = chord[Math.floor(Math.random() * chord.length)] + this.transpose;
    safeTrigger(this.koto, midiToNote(base), 0.9, now, 0.48);
    if (hasSynergy && now !== undefined) {
      const top = chord[chord.length - 1] + this.transpose;
      safeTrigger(this.koto, midiToNote(top), 1.1, now + 0.085, 0.52);
      safeTrigger(this.koto, midiToNote(top + 5), 1.35, now + 0.17, 0.46);
    }
  }

  onStele() {
    if (!this.isActive() || !this.ready || !this.koto) return;
    const now = typeof Tone !== 'undefined' ? Tone.now() : undefined;
    if (now === undefined) return;
    const notes = [62, 66, 69, 74, 76].map((m) => m + this.transpose);
    notes.forEach((m, i) => {
      safeTrigger(this.koto, midiToNote(m), 1.5, now + i * 0.095, 0.56);
    });
    if (this.flute) {
      safeTrigger(this.flute, midiToNote(74 + this.transpose), 2.4, now + 0.18, 0.60);
    }
  }

  onVictory() {
    this.setMood('victory');
    if (!this.isActive() || !this.ready || !this.koto) return;
    const now = typeof Tone !== 'undefined' ? Tone.now() : undefined;
    if (now === undefined) return;
    const cascade = [50, 57, 62, 64, 66, 69, 74, 76, 81];
    cascade.forEach((m, i) => {
      safeTrigger(this.koto, midiToNote(m), 1.8, now + i * 0.08, 0.62);
    });
    if (this.flute) {
      safeTrigger(this.flute, 'D5', 3.0, now + 0.35, 0.65);
    }
  }
}
