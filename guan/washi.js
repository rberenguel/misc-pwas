/**
 * GUĀN — Two-Constant Kubelka–Munk Watercolor Engine, Cold-Press Washi Paper & Vermilion Seals.
 * Uses the exact 9-pigment Kubelka–Munk optical constants from extras/aquarelle/pigments.json
 * (Curtis et al. 1997 two-constant glazing + per-pigment granulation + capillary tide-lines)
 * paired with ~/code/tsuba/scroll.js's mulberry-fiber paper & vermilion hanko seals.
 */

export function makeRng(seed) {
  let s = (seed >>> 0) || 1337;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(ix, iy) {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export function valueNoise2D(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

// --- TWO-CONSTANT KUBELKA–MUNK PIGMENT PHYSICS (Curtis 1997 + aquarelle/pigments.json) ---
export const ARCHES_PAPER_RGB = [0.972, 0.956, 0.922];

const RAW_PIGMENTS = {
  french_ultramarine: { rw: [0.11, 0.21, 0.72],  rb: [0.025, 0.045, 0.19], granulation: 0.75 },
  phthalo_blue:       { rw: [0.05, 0.42, 0.76],  rb: [0.012, 0.085, 0.17], granulation: 0.15 },
  hansa_yellow:       { rw: [0.95, 0.86, 0.10],  rb: [0.22, 0.18, 0.025],  granulation: 0.12 },
  yellow_ochre:       { rw: [0.85, 0.64, 0.20],  rb: [0.40, 0.27, 0.075],  granulation: 0.55 },
  alizarin_crimson:   { rw: [0.74, 0.10, 0.19],  rb: [0.16, 0.022, 0.042], granulation: 0.18 },
  burnt_sienna:       { rw: [0.68, 0.27, 0.11],  rb: [0.24, 0.085, 0.035], granulation: 0.65 },
  viridian:           { rw: [0.11, 0.56, 0.44],  rb: [0.028, 0.14, 0.11],  granulation: 0.70 },
  paynes_grey:        { rw: [0.13, 0.16, 0.23],  rb: [0.032, 0.040, 0.058],granulation: 0.45 },
  titanium_white:     { rw: [0.985, 0.980, 0.968], rb: [0.895, 0.885, 0.870], granulation: 0.06 },
};

function invertKMChannel(rw, rb) {
  const a = 0.5 * (rw + (rb - rw + 1) / rb);
  const b = Math.sqrt(Math.max(1e-8, a * a - 1));
  const arg = (b * b - (a - rw) * (a - 1)) / (b * (1 - rw));
  const S = (1 / b) * 0.5 * Math.log((arg + 1) / Math.max(1e-8, arg - 1));
  const K = S * (a - 1);
  return { K, S, a, b };
}

export const KM_PIGMENTS = {};
for (const [id, p] of Object.entries(RAW_PIGMENTS)) {
  KM_PIGMENTS[id] = {
    granulation: p.granulation,
    ch: [
      invertKMChannel(p.rw[0], p.rb[0]),
      invertKMChannel(p.rw[1], p.rb[1]),
      invertKMChannel(p.rw[2], p.rb[2]),
    ],
  };
}

/**
 * Composite a single Kubelka–Munk pigment glaze of thickness `x` over background reflectance `rBg[3]`.
 */
export function compositeKMGlaze(rBg, pigmentId, x) {
  if (x <= 1e-4) return rBg;
  const p = KM_PIGMENTS[pigmentId];
  const out = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    const { S, a, b } = p.ch[c];
    const bsx = Math.min(18, b * S * x);
    const sh = Math.sinh(bsx);
    const ch = Math.cosh(bsx);
    const denom = a * sh + b * ch;
    const R = sh / denom;
    const T = b / denom;
    const bg = rBg[c];
    out[c] = R + (T * T * bg) / Math.max(1e-6, 1 - R * bg);
  }
  return out;
}

/**
 * Curtis (1997) shallow-water wet-edge diffusion field for a single painterly hex wash!
 * Tracks pigment concentration + wetness + cold-press paper valley height + drying tide-line edge accumulation.
 */
export class AquarelleWashField {
  constructor(size, seed) {
    this.w = size;
    this.h = size;
    const n = size * size;
    this.height = new Float32Array(n); // Cold-press paper tooth (0 = valley, 1 = peak)
    this.wet = new Float32Array(n);
    this.layers = []; // [{ pigmentId, conc: Float32Array, edge: Float32Array }]

    const ox = (seed & 255) * 0.37;
    const oy = ((seed >> 8) & 255) * 0.51;
    for (let y = 0; y < size; y++) {
      const row = y * size;
      for (let x = 0; x < size; x++) {
        const coarse = valueNoise2D(x * 0.09 + ox, y * 0.09 + oy);
        const mid = valueNoise2D(x * 0.24 - oy, y * 0.24 + ox);
        const fine = valueNoise2D(x * 0.55 + ox, y * 0.55 - oy);
        this.height[row + x] = coarse * 0.44 + mid * 0.36 + fine * 0.20;
      }
    }
  }

  addLayer(pigmentId) {
    const n = this.w * this.h;
    const layer = {
      pigmentId,
      granulation: KM_PIGMENTS[pigmentId].granulation,
      conc: new Float32Array(n),
      edge: new Float32Array(n),
    };
    this.layers.push(layer);
    return layer;
  }

  depositStroke(layer, cx, cy, radius, amount, maxCap = 0.85) {
    const r2 = radius * radius;
    const x0 = Math.max(1, Math.floor(cx - radius - 1));
    const x1 = Math.min(this.w - 2, Math.ceil(cx + radius + 1));
    const y0 = Math.max(1, Math.floor(cy - radius - 1));
    const y1 = Math.min(this.h - 2, Math.ceil(cy + radius + 1));

    for (let y = y0; y <= y1; y++) {
      const dy = y - cy;
      const dy2 = dy * dy;
      const row = y * this.w;
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx;
        const d2 = dx * dx + dy2;
        if (d2 >= r2) continue;
        const t = 1 - Math.sqrt(d2) / radius;
        const falloff = t * t * (3 - 2 * t);
        const i = row + x;
        // Pigment settles into valleys according to real pigment granulation!
        const valley = 1 - layer.granulation * 0.42 + (1 - this.height[i]) * layer.granulation * 0.84;
        layer.conc[i] = Math.min(maxCap, layer.conc[i] + amount * falloff * valley);
        this.wet[i] = Math.min(1.0, Math.max(this.wet[i], 0.82 * falloff));
      }
    }
  }

  diffuse(steps = 9) {
    const w = this.w;
    const h = this.h;
    const n = w * h;
    const nextWet = new Float32Array(n);
    const nextBufs = this.layers.map(() => new Float32Array(n));

    for (let s = 0; s < steps; s++) {
      nextWet.set(this.wet);
      for (let l = 0; l < this.layers.length; l++) nextBufs[l].set(this.layers[l].conc);

      for (let y = 1; y < h - 1; y++) {
        const row = y * w;
        for (let x = 1; x < w - 1; x++) {
          const i = row + x;
          const wt = this.wet[i];
          if (wt < 0.04) continue;

          // Capillary flow toward paper valleys + outward drying tide-lines
          const wL = 1.08 - this.height[i - 1] * 0.5;
          const wR = 1.08 - this.height[i + 1] * 0.5;
          const wU = 1.08 - this.height[i - w] * 0.5;
          const wD = 1.08 - this.height[i + w] * 0.5;
          const wSum = wL + wR + wU + wD;

          const dryEdge =
            this.wet[i - 1] < 0.14 ||
            this.wet[i + 1] < 0.14 ||
            this.wet[i - w] < 0.14 ||
            this.wet[i + w] < 0.14;

          const dWet = wt * 0.16;
          nextWet[i] = Math.max(0, nextWet[i] - dWet - 0.055);
          const wo = dWet / wSum;
          nextWet[i - 1] += wo * wL;
          nextWet[i + 1] += wo * wR;
          nextWet[i - w] += wo * wU;
          nextWet[i + w] += wo * wD;

          for (let l = 0; l < this.layers.length; l++) {
            const layer = this.layers[l];
            const c = layer.conc[i];
            if (c < 0.002) continue;
            // High-granulation pigments settle earlier into valleys; low-granulation flow further to tide-lines
            const mobility = wt * (0.24 - layer.granulation * 0.08);
            const flow = c * mobility;
            nextBufs[l][i] -= flow;
            const fo = flow / wSum;
            nextBufs[l][i - 1] += fo * wL;
            nextBufs[l][i + 1] += fo * wR;
            nextBufs[l][i - w] += fo * wU;
            nextBufs[l][i + w] += fo * wD;
            if (dryEdge) layer.edge[i] += c * 0.055;
          }
        }
      }

      this.wet.set(nextWet);
      for (let l = 0; l < this.layers.length; l++) this.layers[l].conc.set(nextBufs[l]);
    }
  }

  renderToImageData(ctx) {
    const img = ctx.createImageData(this.w, this.h);
    const d = img.data;
    const n = this.w * this.h;

    for (let i = 0; i < n; i++) {
      // Arches 300gsm cold-press paper modulated slightly by tooth height
      const tooth = 0.965 + this.height[i] * 0.055;
      let rgb = [
        Math.min(1, ARCHES_PAPER_RGB[0] * tooth),
        Math.min(1, ARCHES_PAPER_RGB[1] * tooth),
        Math.min(1, ARCHES_PAPER_RGB[2] * tooth),
      ];

      for (let l = 0; l < this.layers.length; l++) {
        const layer = this.layers[l];
        const x = layer.conc[i] + layer.edge[i] * 1.45;
        if (x > 0.003) {
          rgb = compositeKMGlaze(rgb, layer.pigmentId, x);
        }
      }

      const idx = i * 4;
      d[idx] = Math.round(Math.min(1, Math.max(0, rgb[0])) * 255);
      d[idx + 1] = Math.round(Math.min(1, Math.max(0, rgb[1])) * 255);
      d[idx + 2] = Math.round(Math.min(1, Math.max(0, rgb[2])) * 255);
      d[idx + 3] = 255;
    }
    return img;
  }
}

/**
 * Seamless tileable high-DPI Arches/Xuan Washi paper canvas (512x512).
 */
export function createTileableWashiCanvas(size = 512, seed = 8842) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const rng = makeRng(seed);

  // Arches 300gsm luminous warm paper base
  ctx.fillStyle = '#f3ece0';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 18; i++) {
    const cx = rng() * size;
    const cy = rng() * size;
    const r = 48 + rng() * 96;
    const warm = rng() < 0.5;
    const col0 = warm ? 'rgba(164, 128, 78, 0.04)' : 'rgba(255, 253, 245, 0.06)';
    const col1 = 'rgba(164, 128, 78, 0)';
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const px = cx + ox;
        const py = cy + oy;
        if (px + r < 0 || px - r > size || py + r < 0 || py - r > size) continue;
        const g = ctx.createRadialGradient(px, py, r * 0.1, px, py, r);
        g.addColorStop(0, col0);
        g.addColorStop(1, col1);
        ctx.fillStyle = g;
        ctx.fillRect(px - r, py - r, r * 2, r * 2);
      }
    }
  }

  // Delicate laid-paper screen lines
  ctx.strokeStyle = 'rgba(116, 92, 58, 0.04)';
  ctx.lineWidth = 1;
  for (let y = 0; y < size; y += 4) {
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(size, y + 0.5);
    ctx.stroke();
  }

  // Crisp kozo mulberry fibers (seamlessly wrapped!)
  ctx.lineCap = 'round';
  for (let i = 0; i < 340; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const len = 7 + rng() * 20;
    const a = rng() * Math.PI * 2;
    const bend = (rng() - 0.5) * 6;
    const light = rng() < 0.55;
    ctx.strokeStyle = light
      ? `rgba(255, 253, 246, ${0.22 + rng() * 0.25})`
      : `rgba(126, 98, 62, ${0.07 + rng() * 0.10})`;
    ctx.lineWidth = 0.6 + rng() * 0.8;

    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const sx = x + ox;
        const sy = y + oy;
        if (sx < -28 || sx > size + 28 || sy < -28 || sy > size + 28) continue;
        const mx = sx + Math.cos(a) * len * 0.5 - Math.sin(a) * bend;
        const my = sy + Math.sin(a) * len * 0.5 + Math.cos(a) * bend;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.quadraticCurveTo(mx, my, sx + Math.cos(a) * len, sy + Math.sin(a) * len);
        ctx.stroke();
      }
    }
  }

  // Subtle mineral tooth speckles
  for (let i = 0; i < 1400; i++) {
    const x = rng() * size;
    const y = rng() * size;
    ctx.fillStyle = rng() < 0.62
      ? `rgba(112, 88, 56, ${0.032 + rng() * 0.05})`
      : `rgba(255, 253, 248, ${0.06 + rng() * 0.08})`;
    ctx.fillRect(x, y, 1.2, 1.2);
  }

  return c;
}

/**
 * Paint a crisp 256x256 Kubelka–Munk watercolor hex tile with real pigment recipes
 * from pigments.json, natural wet-on-wet granulation, tide-line darkening, and feibai brushwork!
 */
export function createPainterlyHexCanvas(kind, seed = 101) {
  const size = 256;
  const simSize = 96;
  const rng = makeRng(seed);

  // Real 2-constant Kubelka–Munk pigment glaze recipes per biome!
  const RECIPES = {
    road: [
      { id: 'yellow_ochre', amount: 0.34, cap: 0.52 },
      { id: 'burnt_sienna', amount: 0.09, cap: 0.16 },
    ],
    pasture: [
      { id: 'hansa_yellow', amount: 0.36, cap: 0.54 },
      { id: 'viridian',     amount: 0.30, cap: 0.48 },
    ],
    pastureIrrigated: [
      { id: 'hansa_yellow', amount: 0.52, cap: 0.72 },
      { id: 'viridian',     amount: 0.32, cap: 0.50 },
      { id: 'yellow_ochre', amount: 0.12, cap: 0.22 },
    ],
    water: [
      { id: 'phthalo_blue',       amount: 0.32, cap: 0.52 },
      { id: 'viridian',           amount: 0.18, cap: 0.32 },
      { id: 'french_ultramarine', amount: 0.16, cap: 0.30 },
    ],
    ridge: [
      { id: 'paynes_grey',        amount: 0.26, cap: 0.44 },
      { id: 'french_ultramarine', amount: 0.18, cap: 0.32 },
      { id: 'burnt_sienna',       amount: 0.08, cap: 0.14 },
    ],
    hamlet: [
      { id: 'burnt_sienna',     amount: 0.36, cap: 0.56 },
      { id: 'alizarin_crimson', amount: 0.14, cap: 0.24 },
      { id: 'yellow_ochre',     amount: 0.18, cap: 0.30 },
    ],
    razed: [
      { id: 'paynes_grey',  amount: 0.52, cap: 0.78 },
      { id: 'burnt_sienna', amount: 0.18, cap: 0.32 },
    ],
  };

  const recipe = RECIPES[kind] || RECIPES.road;
  const field = new AquarelleWashField(simSize, seed);

  for (const spec of recipe) {
    const layer = field.addLayer(spec.id);
    // Sweep 5–6 organic wet-on-wet watercolor pools across the hex
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + (rng() - 0.5) * 0.7;
      const dist = i === 0 ? 0 : 12 + rng() * 24;
      const px = simSize * 0.5 + Math.cos(a) * dist;
      const py = simSize * 0.5 + Math.sin(a) * dist;
      const rad = 28 + rng() * 18;
      const amt = spec.amount * (0.68 + rng() * 0.52);
      field.depositStroke(layer, px, py, rad, amt, spec.cap);
    }
  }
  field.diffuse(9);

  // Upscale diffused K-M glaze cleanly onto the 256x256 tile canvas
  const lowC = document.createElement('canvas');
  lowC.width = simSize;
  lowC.height = simSize;
  const lowCtx = lowC.getContext('2d');
  lowCtx.putImageData(field.renderToImageData(lowCtx), 0, 0);

  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(lowC, 0, 0, size, size);

  // Subtle dried watercolor capillary tide-line around the hex margin
  const tideGrad = ctx.createRadialGradient(size * 0.5, size * 0.5, size * 0.30, size * 0.5, size * 0.5, size * 0.52);
  tideGrad.addColorStop(0.0, 'rgba(60, 44, 28, 0)');
  tideGrad.addColorStop(0.78, 'rgba(60, 44, 28, 0)');
  tideGrad.addColorStop(1.0, 'rgba(54, 40, 26, 0.22)');
  ctx.fillStyle = tideGrad;
  ctx.fillRect(0, 0, size, size);

  // Crisp hand-painted dry-brush (feibai) & opaque Titanium White gouache accents per biome!
  ctx.save();
  ctx.lineCap = 'round';
  if (kind === 'pasture' || kind === 'pastureIrrigated') {
    for (let i = 0; i < 18; i++) {
      const bx = 42 + rng() * (size - 84);
      const by = 42 + rng() * (size - 84);
      ctx.strokeStyle = kind === 'pastureIrrigated'
        ? `rgba(218, 174, 34, ${0.42 + rng() * 0.25})`
        : `rgba(42, 98, 52, ${0.28 + rng() * 0.24})`;
      ctx.lineWidth = 1.7 + rng() * 1.2;
      ctx.beginPath();
      ctx.moveTo(bx, by + 7);
      ctx.quadraticCurveTo(bx + (rng() - 0.5) * 6, by, bx + (rng() - 0.5) * 8, by - 8);
      ctx.stroke();
    }
  } else if (kind === 'water') {
    for (let i = 0; i < 10; i++) {
      const bx = 34 + rng() * (size - 68);
      const by = 38 + rng() * (size - 76);
      const w = 18 + rng() * 24;
      // Opaque Titanium White gouache crests + deep Phthalo shadows
      ctx.strokeStyle = i % 2 === 0
        ? 'rgba(252, 249, 242, 0.62)'
        : 'rgba(22, 82, 118, 0.30)';
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.moveTo(bx - w * 0.5, by);
      ctx.bezierCurveTo(bx - w * 0.15, by - 5, bx + w * 0.15, by + 5, bx + w * 0.5, by);
      ctx.stroke();
    }
  } else if (kind === 'ridge') {
    for (let i = 0; i < 15; i++) {
      const bx = 38 + rng() * (size - 76);
      const by = 38 + rng() * (size - 76);
      const len = 14 + rng() * 24;
      const a = -0.5 + (rng() - 0.5) * 0.6;
      ctx.strokeStyle = i % 3 === 0
        ? 'rgba(252, 248, 238, 0.42)'
        : `rgba(38, 46, 58, ${0.26 + rng() * 0.22})`;
      ctx.lineWidth = 2.0 + rng() * 1.8;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + Math.cos(a) * len, by + Math.sin(a) * len);
      ctx.stroke();
    }
  } else if (kind === 'road') {
    for (let i = 0; i < 20; i++) {
      const bx = 40 + rng() * (size - 80);
      const by = 40 + rng() * (size - 80);
      ctx.fillStyle = rng() < 0.5 ? 'rgba(148, 102, 46, 0.20)' : 'rgba(254, 249, 238, 0.32)';
      ctx.beginPath();
      ctx.ellipse(bx, by, 4 + rng() * 6, 2.5 + rng() * 4, rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'hamlet') {
    ctx.strokeStyle = 'rgba(136, 44, 24, 0.22)';
    ctx.lineWidth = 1.4;
    for (let g = 52; g < size - 40; g += 26) {
      ctx.beginPath();
      ctx.moveTo(36, g);
      ctx.lineTo(size - 36, g + (rng() - 0.5) * 4);
      ctx.stroke();
    }
  } else if (kind === 'razed') {
    for (let i = 0; i < 16; i++) {
      const bx = 36 + rng() * (size - 72);
      const by = 36 + rng() * (size - 72);
      ctx.strokeStyle = 'rgba(28, 22, 18, 0.38)';
      ctx.lineWidth = 2.4 + rng() * 2;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + (rng() - 0.5) * 28, by + (rng() - 0.5) * 28);
      ctx.stroke();
    }
  }
  ctx.restore();

  return c;
}

/**
 * Hand-carved vermilion hanko / collector seal (adapted from tsuba/scroll.js drawCollectorSeal)
 */
export function renderHankoSealCanvas(kanji, {
  size = 64,
  color = '#a6261d',
  inverted = true,
  shape = 'square',
  seed = 42,
} = {}) {
  const c = document.createElement('canvas');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  c.width = size * dpr;
  c.height = size * dpr;
  const ctx = c.getContext('2d');
  ctx.scale(dpr, dpr);

  const rng = makeRng(seed);
  const cx = size * 0.5;
  const cy = size * 0.5;
  const w = size * 0.84;
  const h = size * 0.84;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((rng() - 0.5) * 0.08 - 0.02);

  const trace = (inset = 0) => {
    const rw = w - inset * 2;
    const rh = h - inset * 2;
    ctx.beginPath();
    if (shape === 'circle') {
      ctx.arc(0, 0, rw * 0.5, 0, Math.PI * 2);
    } else {
      ctx.roundRect(-rw * 0.5, -rh * 0.5, rw, rh, 5);
    }
  };

  if (inverted) {
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.92;
    trace(0);
    ctx.fill();
    ctx.globalAlpha = 1.0;

    ctx.strokeStyle = 'rgba(244, 236, 218, 0.58)';
    ctx.lineWidth = 1.2;
    trace(3.2);
    ctx.stroke();
  } else {
    ctx.fillStyle = 'rgba(248, 242, 228, 0.55)';
    trace(0);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.6;
    trace(0);
    ctx.stroke();
    ctx.lineWidth = 1.0;
    trace(4.0);
    ctx.stroke();
  }

  const chars = Array.from(kanji || '關');
  const fontSize = chars.length > 1 ? Math.round(size * 0.34) : Math.round(size * 0.50);
  ctx.font = `700 ${fontSize}px "Hiragino Mincho ProN", "Yu Mincho", "Songti SC", Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = inverted ? '#f4ecda' : color;
  if (chars.length === 1) {
    ctx.fillText(chars[0], 0, 1);
  } else {
    const step = fontSize * 1.02;
    const startY = -((chars.length - 1) * step) * 0.5 + 1;
    chars.forEach((ch, idx) => ctx.fillText(ch, 0, startY + idx * step));
  }

  ctx.fillStyle = 'rgba(238, 226, 202, 0.45)';
  for (let i = 0; i < 16; i++) {
    ctx.fillRect((rng() - 0.5) * (w - 4), (rng() - 0.5) * (h - 4), 1.2 + rng() * 1.3, 1.0 + rng() * 1.2);
  }

  ctx.restore();
  return c;
}
