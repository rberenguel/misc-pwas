/*
 * High-DPI Core Visualizer — renders directly from WASM shared memory
 */
import { WARRIOR_PALETTE } from './mars-engine.js';

const EVT_DEATH = 5;

export class CoreVisualizer {
  constructor(canvas, engine, onSelectCell) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.engine = engine;
    this.onSelectCell = onSelectCell;

    this.cols = 100;
    this.rows = 80;
    this.selectedAddr = -1;
    this.imageData = null;
    this.pixels32 = null;

    // Offscreen 1:1 cell buffer for crisp pixel-art scaling without blur
    this.offscreen = document.createElement('canvas');
    this.offCtx = this.offscreen.getContext('2d', { alpha: false });

    this._setupPointer();
    this.resize();
  }

  _computeGrid(coresize, width, height) {
    const aspect = width > 0 && height > 0 ? width / height : 1.25;
    if (coresize === 8000) {
      if (aspect < 0.95) return { cols: 80, rows: 100 };
      if (aspect > 1.45) return { cols: 125, rows: 64 };
      return { cols: 100, rows: 80 };
    }
    if (coresize === 800) {
      return aspect < 0.95 ? { cols: 25, rows: 32 } : { cols: 40, rows: 20 };
    }
    const cols = Math.max(16, Math.round(Math.sqrt(coresize * aspect)));
    const rows = Math.ceil(coresize / cols);
    return { cols, rows };
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const w = Math.floor(rect.width * dpr);
    const h = Math.floor(rect.height * dpr);

    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }

    const { cols, rows } = this._computeGrid(this.engine.coresize, rect.width, rect.height);
    if (cols !== this.cols || rows !== this.rows || !this.imageData) {
      this.cols = cols;
      this.rows = rows;
      this.offscreen.width = cols;
      this.offscreen.height = rows;
      this.imageData = this.offCtx.createImageData(cols, rows);
      this.pixels32 = new Uint32Array(this.imageData.data.buffer);
    }
  }

  _setupPointer() {
    let dragging = false;
    const pick = (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const x = (e.clientX - rect.left) / rect.width;
      const y = (e.clientY - rect.top) / rect.height;
      if (x < 0 || x >= 1 || y < 0 || y >= 1) return;
      const col = Math.floor(x * this.cols);
      const row = Math.floor(y * this.rows);
      const addr = row * this.cols + col;
      if (addr >= 0 && addr < this.engine.coresize) {
        this.selectedAddr = addr;
        if (this.onSelectCell) this.onSelectCell(addr);
      }
    };

    this.canvas.addEventListener('pointerdown', (e) => {
      dragging = true;
      this.canvas.setPointerCapture(e.pointerId);
      pick(e);
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (dragging) pick(e);
    });
    const end = () => { dragging = false; };
    this.canvas.addEventListener('pointerup', end);
    this.canvas.addEventListener('pointercancel', end);
  }

  render() {
    if (!this.pixels32) this.resize();
    if (!this.pixels32) return;

    const coresize = this.engine.coresize;
    const owner = this.engine.visOwner;
    const heat = this.engine.visHeat;
    const evt = this.engine.visEvent;
    const pc = this.engine.visPc;
    const buf = this.pixels32;
    const total = this.cols * this.rows;

    // Little-endian ABGR packed colors
    const bgEmpty = 0xFF14100D; // deep obsidian (#0D1014)

    for (let i = 0; i < total; i++) {
      if (i >= coresize) {
        buf[i] = 0xFF0D0908;
        continue;
      }

      const o = owner[i];
      const h = heat[i];
      const p = pc[i];
      const e = evt[i];

      if (p !== 0) {
        // Active process head: crisp luminous white-tinted core
        buf[i] = 0xFFFFFFFF;
        continue;
      }

      if (e === EVT_DEATH && h > 40) {
        // DAT kill flash: sharp crimson/white flare
        const r = Math.min(255, 190 + (h >> 2));
        const g = Math.min(255, 40 + (h >> 2));
        const b = Math.min(255, 65 + (h >> 2));
        buf[i] = (0xFF << 24) | (b << 16) | (g << 8) | r;
        continue;
      }

      if (o === 0) {
        if (h === 0) {
          buf[i] = bgEmpty;
        } else {
          // Subtle scanner read ripple on empty core
          const v = 18 + (h >> 2);
          buf[i] = (0xFF << 24) | ((v + 12) << 16) | ((v + 4) << 8) | v;
        }
        continue;
      }

      const pal = WARRIOR_PALETTE[(o - 1) & 3].rgb;
      // Base resting brightness + heat bloom
      const boost = h / 255;
      const base = 0.36 + 0.64 * boost;
      const whiteMix = boost > 0.72 ? (boost - 0.72) * 1.4 : 0;

      const r = Math.min(255, (pal[0] * base + 255 * whiteMix) | 0);
      const g = Math.min(255, (pal[1] * base + 255 * whiteMix) | 0);
      const b = Math.min(255, (pal[2] * base + 255 * whiteMix) | 0);
      buf[i] = (0xFF << 24) | (b << 16) | (g << 8) | r;
    }

    this.offCtx.putImageData(this.imageData, 0, 0);

    const ctx = this.ctx;
    const cw = this.canvas.width;
    const ch = this.canvas.height;

    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.offscreen, 0, 0, cw, ch);

    // Subtle crisp matrix gridlines when cells are large enough
    const cellW = cw / this.cols;
    const cellH = ch / this.rows;
    if (cellW >= 5 && cellH >= 5) {
      ctx.strokeStyle = 'rgba(8, 9, 13, 0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let c = 1; c < this.cols; c++) {
        const x = Math.round(c * cellW) + 0.5;
        ctx.moveTo(x, 0);
        ctx.lineTo(x, ch);
      }
      for (let r = 1; r < this.rows; r++) {
        const y = Math.round(r * cellH) + 0.5;
        ctx.moveTo(0, y);
        ctx.lineTo(cw, y);
      }
      ctx.stroke();
    }

    // Draw selected cell reticle
    if (this.selectedAddr >= 0 && this.selectedAddr < coresize) {
      const col = this.selectedAddr % this.cols;
      const row = Math.floor(this.selectedAddr / this.cols);
      const rx = col * cellW;
      const ry = row * cellH;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = Math.max(2, Math.round(window.devicePixelRatio || 1));
      ctx.strokeRect(rx - 1, ry - 1, cellW + 2, cellH + 2);
    }
  }
}
