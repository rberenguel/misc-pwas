/*
 * High-DPI Core Visualizer — renders directly from WASM shared memory
 * Supports pinch-to-zoom, two-finger pan, wheel zoom, and breakpoint markers.
 */
import { WARRIOR_PALETTE } from './mars-engine.js';

const EVT_DEATH = 5;

export class CoreVisualizer {
  constructor(canvas, engine, onSelectCell, onZoomChange) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.engine = engine;
    this.onSelectCell = onSelectCell;
    this.onZoomChange = onZoomChange;

    this.cols = 100;
    this.rows = 80;
    this.selectedAddr = -1;
    this.breakpoints = new Set();
    this.imageData = null;
    this.pixels32 = null;

    // Zoom & pan state (normalized in canvas pixel coordinates)
    this.zoom = 1;
    this.panX = 0;
    this.panY = 0;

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
    this._clampPan();
  }

  resetZoom() {
    this.zoom = 1;
    this.panX = 0;
    this.panY = 0;
    if (this.onZoomChange) this.onZoomChange(1);
    this.render();
  }

  _clampPan() {
    const cw = this.canvas.width || 1;
    const ch = this.canvas.height || 1;
    const maxPanX = 0;
    const minPanX = cw - cw * this.zoom;
    const maxPanY = 0;
    const minPanY = ch - ch * this.zoom;
    this.panX = Math.max(minPanX, Math.min(maxPanX, this.panX));
    this.panY = Math.max(minPanY, Math.min(maxPanY, this.panY));
  }

  _zoomAt(newZoom, clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = this.canvas.width / rect.width;
    const cx = (clientX - rect.left) * dpr;
    const cy = (clientY - rect.top) * dpr;

    const clamped = Math.max(1, Math.min(6, newZoom));
    const ratio = clamped / this.zoom;
    this.panX = cx - (cx - this.panX) * ratio;
    this.panY = cy - (cy - this.panY) * ratio;
    this.zoom = clamped;
    this._clampPan();
    if (this.onZoomChange) this.onZoomChange(this.zoom);
    this.render();
  }

  _pickCell(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = this.canvas.width / rect.width;
    const px = (clientX - rect.left) * dpr;
    const py = (clientY - rect.top) * dpr;

    const worldX = (px - this.panX) / (this.canvas.width * this.zoom);
    const worldY = (py - this.panY) / (this.canvas.height * this.zoom);
    if (worldX < 0 || worldX >= 1 || worldY < 0 || worldY >= 1) return;

    const col = Math.floor(worldX * this.cols);
    const row = Math.floor(worldY * this.rows);
    const addr = row * this.cols + col;
    if (addr >= 0 && addr < this.engine.coresize) {
      this.selectedAddr = addr;
      if (this.onSelectCell) this.onSelectCell(addr);
    }
  }

  _setupPointer() {
    const active = new Map();
    let pinchStartDist = 0;
    let pinchStartZoom = 1;
    let lastMid = null;
    let singleMoved = false;

    const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

    this.canvas.addEventListener('pointerdown', (e) => {
      this.canvas.setPointerCapture(e.pointerId);
      active.set(e.pointerId, { x: e.clientX, y: e.clientY });
      singleMoved = false;

      if (active.size === 2) {
        const [p1, p2] = Array.from(active.values());
        pinchStartDist = Math.max(10, dist(p1, p2));
        pinchStartZoom = this.zoom;
        lastMid = mid(p1, p2);
      } else if (active.size === 1) {
        this._pickCell(e.clientX, e.clientY);
      }
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (!active.has(e.pointerId)) return;
      const prev = active.get(e.pointerId);
      active.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (active.size === 2) {
        const [p1, p2] = Array.from(active.values());
        const d = Math.max(10, dist(p1, p2));
        const m = mid(p1, p2);
        const targetZoom = pinchStartZoom * (d / pinchStartDist);
        if (lastMid) {
          const rect = this.canvas.getBoundingClientRect();
          const dpr = this.canvas.width / (rect.width || 1);
          this.panX += (m.x - lastMid.x) * dpr;
          this.panY += (m.y - lastMid.y) * dpr;
        }
        lastMid = m;
        this._zoomAt(targetZoom, m.x, m.y);
      } else if (active.size === 1) {
        const dx = e.clientX - prev.x;
        const dy = e.clientY - prev.y;
        if (this.zoom > 1.02 && (singleMoved || Math.hypot(dx, dy) > 4)) {
          singleMoved = true;
          const rect = this.canvas.getBoundingClientRect();
          const dpr = this.canvas.width / (rect.width || 1);
          this.panX += dx * dpr;
          this.panY += dy * dpr;
          this._clampPan();
          this.render();
        } else {
          this._pickCell(e.clientX, e.clientY);
        }
      }
    });

    const end = (e) => {
      active.delete(e.pointerId);
      if (active.size < 2) lastMid = null;
    };
    this.canvas.addEventListener('pointerup', end);
    this.canvas.addEventListener('pointercancel', end);

    // Trackpad / mouse wheel zoom
    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
      this._zoomAt(this.zoom * factor, e.clientX, e.clientY);
    }, { passive: false });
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

    const bgEmpty = 0xFF14100D;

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
        buf[i] = 0xFFFFFFFF;
        continue;
      }

      if (e === EVT_DEATH && h > 40) {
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
          const v = 18 + (h >> 2);
          buf[i] = (0xFF << 24) | ((v + 12) << 16) | ((v + 4) << 8) | v;
        }
        continue;
      }

      const pal = WARRIOR_PALETTE[(o - 1) & 3].rgb;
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

    ctx.fillStyle = '#08090D';
    ctx.fillRect(0, 0, cw, ch);

    ctx.save();
    ctx.translate(this.panX, this.panY);
    ctx.scale(this.zoom, this.zoom);

    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.offscreen, 0, 0, cw, ch);

    const cellW = cw / this.cols;
    const cellH = ch / this.rows;
    const effCellW = cellW * this.zoom;
    const effCellH = cellH * this.zoom;

    if (effCellW >= 5 && effCellH >= 5) {
      ctx.strokeStyle = 'rgba(8, 9, 13, 0.55)';
      ctx.lineWidth = 1 / this.zoom;
      ctx.beginPath();
      for (let c = 1; c < this.cols; c++) {
        const x = c * cellW;
        ctx.moveTo(x, 0);
        ctx.lineTo(x, ch);
      }
      for (let r = 1; r < this.rows; r++) {
        const y = r * cellH;
        ctx.moveTo(0, y);
        ctx.lineTo(cw, y);
      }
      ctx.stroke();
    }

    // Draw breakpoint markers (amber-red rings)
    if (this.breakpoints.size > 0) {
      ctx.strokeStyle = '#FBBF24';
      ctx.lineWidth = Math.max(1.5, (window.devicePixelRatio || 1) * 1.5) / this.zoom;
      for (const bp of this.breakpoints) {
        if (bp < 0 || bp >= coresize) continue;
        const col = bp % this.cols;
        const row = Math.floor(bp / this.cols);
        ctx.strokeRect(col * cellW, row * cellH, cellW, cellH);
      }
    }

    // Draw selected cell reticle
    if (this.selectedAddr >= 0 && this.selectedAddr < coresize) {
      const col = this.selectedAddr % this.cols;
      const row = Math.floor(this.selectedAddr / this.cols);
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = Math.max(2, Math.round(window.devicePixelRatio || 1)) / this.zoom;
      ctx.strokeRect(col * cellW - 0.5 / this.zoom, row * cellH - 0.5 / this.zoom, cellW + 1 / this.zoom, cellH + 1 / this.zoom);
    }

    ctx.restore();
  }
}
