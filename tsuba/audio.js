const SAMPLE_FILES = {
  clangs: [
    './sfx/clang-1.mp3',
    './sfx/clang-2.mp3',
    './sfx/clash-1.mp3',
    './sfx/clash-2.mp3',
    './sfx/clash-3.mp3'
  ],
  grunts: [
    './sfx/grunt-1.mp3',
    './sfx/grunt-2.mp3',
    './sfx/grunt-3.mp3',
    './sfx/grunt-4.mp3'
  ],
  die: ['./sfx/die.mp3'],
  wind: ['./sfx/wind.mp3']
};

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.noiseBuffer = null;
    this.samples = { clangs: [], grunts: [], die: [], wind: [] };
    this.samplesLoading = false;
    this.windGain = null;
    this.windStarted = false;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this._createNoiseBuffer();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    if (!this.samplesLoading) {
      this.samplesLoading = true;
      this._loadSamples();
    }
    this._syncWindMute();
  }

  setMuted(flag) {
    this.muted = flag;
    this._syncWindMute();
  }

  _syncWindMute() {
    if (!this.windGain || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.windGain.gain.cancelScheduledValues(t);
    this.windGain.gain.setTargetAtTime(this.muted ? 0.0 : 0.16, t, 0.3);
  }

  async _loadSamples() {
    if (!this.ctx) return;
    const loadGroup = async (key, urls) => {
      const results = await Promise.all(
        urls.map(async (url) => {
          try {
            const resp = await fetch(url);
            if (!resp.ok) return null;
            const arr = await resp.arrayBuffer();
            return await this.ctx.decodeAudioData(arr);
          } catch (_) {
            return null;
          }
        })
      );
      this.samples[key] = results.filter(Boolean);
      if (key === 'wind' && this.samples.wind.length > 0 && !this.windStarted) {
        this._startWindLoop();
      }
    };

    await Promise.all(
      Object.entries(SAMPLE_FILES).map(([k, urls]) => loadGroup(k, urls))
    );
  }

  _startWindLoop() {
    if (!this.ctx || !this.samples.wind.length || this.windStarted) return;
    this.windStarted = true;
    const src = this.ctx.createBufferSource();
    src.buffer = this.samples.wind[0];
    src.loop = true;

    const gain = this.ctx.createGain();
    gain.gain.value = this.muted ? 0 : 0.16;

    src.connect(gain);
    gain.connect(this.ctx.destination);
    src.start();
    this.windGain = gain;
  }

  _createNoiseBuffer() {
    const sr = this.ctx.sampleRate;
    const len = sr * 1.5;
    const buf = this.ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
  }

  _ready() {
    return !this.muted && this.ctx && this.ctx.state === 'running';
  }

  _playBuffer(buf, { gain = 0.7, rate = 1.0 } = {}) {
    if (!this._ready() || !buf) return false;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = this.ctx.createGain();
    g.gain.value = gain;
    src.connect(g);
    g.connect(this.ctx.destination);
    src.start();
    return true;
  }

  _pick(list) {
    if (!list || !list.length) return null;
    return list[Math.floor(Math.random() * list.length)];
  }

  playWhoosh(power = 1.0, isEnemy = false) {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    const baseFreq = isEnemy ? 480 : 600;
    filter.frequency.setValueAtTime(baseFreq * 0.65, t);
    filter.frequency.exponentialRampToValueAtTime(baseFreq * (1.65 + power * 0.65), t + 0.09);
    filter.frequency.exponentialRampToValueAtTime(240, t + 0.28);
    filter.Q.value = 3.0;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.20 * Math.min(1.3, power), t + 0.055);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.29);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(t);
    src.stop(t + 0.30);
  }

  // quality: 'perfect' (crisp ringing clang) | 'glance' (light scrape/deflect) | 'heavy' (low overpowered clang)
  playParry(quality = 'perfect') {
    if (!this._ready()) return;
    if (quality === true) quality = 'perfect';
    if (quality === false) quality = 'glance';

    const buf = this._pick(this.samples.clangs);
    if (buf) {
      if (quality === 'perfect') {
        this._playBuffer(buf, { gain: 0.85, rate: 1.02 + Math.random() * 0.12 });
      } else if (quality === 'heavy') {
        this._playBuffer(buf, { gain: 0.92, rate: 0.78 + Math.random() * 0.10 });
      } else {
        this._playBuffer(buf, { gain: 0.48, rate: 1.16 + Math.random() * 0.14 });
      }
      return;
    }

    // Fallback metallic synth if samples are still loading
    const t = this.ctx.currentTime;
    const freqs = quality === 'heavy' ? [540, 1020, 1710] : [1220, 2480, 3810];
    freqs.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.11 / (1 + idx * 0.5), t);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.38);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.40);
    });
  }

  playCut(heavy = false) {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;

    // Crisp razor blade slice
    const slice = this.ctx.createBufferSource();
    slice.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(heavy ? 2800 : 2400, t);
    bp.frequency.exponentialRampToValueAtTime(620, t + 0.12);
    bp.Q.value = 1.2;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.001, t);
    ng.gain.linearRampToValueAtTime(heavy ? 0.28 : 0.18, t + 0.012);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
    slice.connect(bp);
    bp.connect(ng);
    ng.connect(this.ctx.destination);
    slice.start(t);
    slice.stop(t + 0.14);

    // Pair with a real combat grunt sample
    const grunt = this._pick(this.samples.grunts);
    if (grunt) {
      this._playBuffer(grunt, {
        gain: heavy ? 0.62 : 0.38,
        rate: heavy ? (0.86 + Math.random() * 0.14) : (0.98 + Math.random() * 0.14)
      });
    }
  }

  playDeath() {
    if (!this._ready()) return;
    const dieBuf = this._pick(this.samples.die);
    if (dieBuf) {
      this._playBuffer(dieBuf, { gain: 0.78, rate: 0.96 + Math.random() * 0.08 });
    } else {
      this.playCut(true);
    }
  }

  playStep(intensity = 0.6) {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(620 + Math.random() * 260, t);
    bp.Q.value = 1.5;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.06 * Math.min(1.2, intensity), t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.ctx.destination);
    src.start(t);
    src.stop(t + 0.095);
  }

  playHeartbeat(intensity = 0.5) {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    const vol = 0.15 * Math.min(1, intensity);
    [0, 0.17].forEach((offset, idx) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(idx === 0 ? 64 : 54, t + offset);
      osc.frequency.exponentialRampToValueAtTime(30, t + offset + 0.13);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t + offset);
      g.gain.linearRampToValueAtTime(vol * (idx === 0 ? 1 : 0.72), t + offset + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.15);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t + offset);
      osc.stop(t + offset + 0.16);
    });
  }

  playGlint() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(3600, t);
    hp.frequency.exponentialRampToValueAtTime(2200, t + 0.075);
    hp.Q.value = 2.0;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.04, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.08);
    src.connect(hp);
    hp.connect(g);
    g.connect(this.ctx.destination);
    src.start(t);
    src.stop(t + 0.09);
  }

  playDash() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'bandpass';
    lp.frequency.setValueAtTime(420, t);
    lp.frequency.exponentialRampToValueAtTime(190, t + 0.14);
    lp.Q.value = 1.4;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.18, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    src.connect(lp);
    lp.connect(g);
    g.connect(this.ctx.destination);
    src.start(t);
    src.stop(t + 0.16);
  }

  playTaiko() {
    if (!this._ready()) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(112, t);
    osc.frequency.exponentialRampToValueAtTime(46, t + 0.55);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.42, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.68);
  }
}
