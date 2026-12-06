// TSUBA — Physical Sumi-e Scroll PNG Artifact Renderer
// Inspired by 23ag1/ink-wash-painting-skill (Xuan-paper fiber diffusion, edge darkening,
// qibi pressed entry, cefeng side-tip offset core, feibai flying white) and
// ShinMegamiBoson/claude-learns-to-paint (subtractive optical pigment absorption).

function makeRng(seed) {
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

function valueNoise2D(x, y) {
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

function paperTooth(x, y) {
  const n1 = valueNoise2D(x * 0.085, y * 0.085);
  const n2 = valueNoise2D(x * 0.28 + 19.3, y * 0.28 - 7.1);
  return n1 * 0.62 + n2 * 0.38;
}

// --- PHYSICAL XUAN-PAPER CAPILLARY DIFFUSION & OPTICAL ABSORPTION FIELD ---
class XuanPaperField {
  constructor(simW, simH, fullW, fullH, seed) {
    this.w = simW;
    this.h = simH;
    this.sx = simW / fullW;
    this.sy = simH / fullH;
    const n = simW * simH;

    // 4 wet pigment channels (sumi black, aizome indigo, rokusho pine-jade, cinnabar blood) + water wetness + dried edge-darkening + fiber height
    this.sumi = new Float32Array(n);
    this.indigo = new Float32Array(n);
    this.jade = new Float32Array(n);
    this.blood = new Float32Array(n);
    this.wet = new Float32Array(n);
    this.edgeSumi = new Float32Array(n);
    this.edgeIndigo = new Float32Array(n);
    this.edgeJade = new Float32Array(n);
    this.edgeBlood = new Float32Array(n);
    this.fiber = new Float32Array(n);

    // Precompute anisotropic Xuan paper fiber ridges (slight horizontal mulberry grain + fine tooth)
    const ox = (seed & 255) * 0.37;
    const oy = ((seed >> 8) & 255) * 0.51;
    for (let y = 0; y < simH; y++) {
      const row = y * simW;
      for (let x = 0; x < simW; x++) {
        const coarse = valueNoise2D(x * 0.06 + ox, y * 0.14 + oy);
        const fine = valueNoise2D(x * 0.34 - oy, y * 0.34 + ox);
        const ridge = valueNoise2D(x * 0.025 + ox, y * 0.22 + oy);
        this.fiber[row + x] = coarse * 0.45 + fine * 0.32 + ridge * 0.23;
      }
    }
  }

  deposit(fullX, fullY, fullRadius, { sumi = 0, indigo = 0, jade = 0, blood = 0, wet = 0.65, maxCap = 3.2 }) {
    const cx = fullX * this.sx;
    const cy = fullY * this.sy;
    const r = Math.max(1.2, fullRadius * this.sx);
    const r2 = r * r;
    const x0 = Math.max(1, Math.floor(cx - r - 1));
    const x1 = Math.min(this.w - 2, Math.ceil(cx + r + 1));
    const y0 = Math.max(1, Math.floor(cy - r - 1));
    const y1 = Math.min(this.h - 2, Math.ceil(cy + r + 1));

    for (let y = y0; y <= y1; y++) {
      const dy = y - cy;
      const dy2 = dy * dy;
      const row = y * this.w;
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx;
        const d2 = dx * dx + dy2;
        if (d2 >= r2) continue;
        const t = 1 - Math.sqrt(d2) / r;
        const falloff = t * t * (3 - 2 * t);
        const idx = row + x;
        // Pigment settles slightly deeper into paper valleys (granulation!)
        const valley = 0.72 + (1 - this.fiber[idx]) * 0.56;
        const k = falloff * valley;
        if (sumi > 0) this.sumi[idx] = Math.min(maxCap, this.sumi[idx] + sumi * k);
        if (indigo > 0) this.indigo[idx] = Math.min(Math.min(3.0, maxCap), this.indigo[idx] + indigo * k);
        if (jade > 0) this.jade[idx] = Math.min(Math.min(3.0, maxCap), this.jade[idx] + jade * k);
        if (blood > 0) this.blood[idx] = Math.min(3.4, this.blood[idx] + blood * k);
        if (wet > 0) this.wet[idx] = Math.min(1.0, Math.max(this.wet[idx], wet * falloff));
      }
    }
  }

  // Simulate multi-step capillary water spread, anisotropic fiber wicking, and drying edge-darkening!
  diffuse(steps = 12) {
    const w = this.w;
    const h = this.h;
    const n = w * h;
    const nextSumi = new Float32Array(n);
    const nextIndigo = new Float32Array(n);
    const nextJade = new Float32Array(n);
    const nextBlood = new Float32Array(n);
    const nextWet = new Float32Array(n);

    for (let s = 0; s < steps; s++) {
      nextSumi.set(this.sumi);
      nextIndigo.set(this.indigo);
      nextJade.set(this.jade);
      nextBlood.set(this.blood);
      nextWet.set(this.wet);

      for (let y = 1; y < h - 1; y++) {
        const row = y * w;
        for (let x = 1; x < w - 1; x++) {
          const i = row + x;
          const wt = this.wet[i];
          if (wt < 0.04) continue;

          // Anisotropic Xuan fiber wicking: flows faster along paper valleys & slightly wider horizontally
          const fCenter = this.fiber[i];
          const wL = (1.12 - this.fiber[i - 1]) * 0.28;
          const wR = (1.12 - this.fiber[i + 1]) * 0.28;
          const wU = (1.02 - this.fiber[i - w]) * 0.22;
          const wD = (1.02 - this.fiber[i + w]) * 0.22;
          const wSum = wL + wR + wU + wD;

          const rate = wt * (0.22 + (1 - fCenter) * 0.14);
          const dryMask = this.wet[i - 1] < 0.08 || this.wet[i + 1] < 0.08 || this.wet[i - w] < 0.08 || this.wet[i + w] < 0.08;

          // Water spreads & evaporates slowly
          const dWet = wt * 0.18;
          nextWet[i] = Math.max(0, nextWet[i] - dWet - 0.055);
          const wetOut = dWet / wSum;
          nextWet[i - 1] += wetOut * wL;
          nextWet[i + 1] += wetOut * wR;
          nextWet[i - w] += wetOut * wU;
          nextWet[i + w] += wetOut * wD;

          // Pigment carries outward with capillary flow; extra settles at the drying boundary (edge darkening!)
          const sc = this.sumi[i];
          if (sc > 0.004) {
            const flow = sc * rate;
            nextSumi[i] -= flow;
            const f = flow / wSum;
            nextSumi[i - 1] += f * wL;
            nextSumi[i + 1] += f * wR;
            nextSumi[i - w] += f * wU;
            nextSumi[i + w] += f * wD;
            if (dryMask) this.edgeSumi[i] += sc * 0.032;
          }

          const ic = this.indigo[i];
          if (ic > 0.004) {
            const flow = ic * rate * 1.08;
            nextIndigo[i] -= flow;
            const f = flow / wSum;
            nextIndigo[i - 1] += f * wL;
            nextIndigo[i + 1] += f * wR;
            nextIndigo[i - w] += f * wU;
            nextIndigo[i + w] += f * wD;
            if (dryMask) this.edgeIndigo[i] += ic * 0.042;
          }

          const jc = this.jade[i];
          if (jc > 0.004) {
            const flow = jc * rate * 1.08;
            nextJade[i] -= flow;
            const f = flow / wSum;
            nextJade[i - 1] += f * wL;
            nextJade[i + 1] += f * wR;
            nextJade[i - w] += f * wU;
            nextJade[i + w] += f * wD;
            if (dryMask) this.edgeJade[i] += jc * 0.042;
          }

          const bc = this.blood[i];
          if (bc > 0.004) {
            const flow = bc * rate * 1.12;
            nextBlood[i] -= flow;
            const f = flow / wSum;
            nextBlood[i - 1] += f * wL;
            nextBlood[i + 1] += f * wR;
            nextBlood[i - w] += f * wU;
            nextBlood[i + w] += f * wD;
            if (dryMask) this.edgeBlood[i] += bc * 0.048;
          }
        }
      }

      this.sumi.set(nextSumi);
      this.indigo.set(nextIndigo);
      this.jade.set(nextJade);
      this.blood.set(nextBlood);
      this.wet.set(nextWet);
    }
  }

  // Render optical subtractive ink absorption (sumi + indigo + jade; blood is layered cleanly above paths!)
  toAbsorbedCanvas() {
    const c = document.createElement('canvas');
    c.width = this.w;
    c.height = this.h;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(this.w, this.h);
    const d = img.data;
    const n = this.w * this.h;

    for (let i = 0; i < n; i++) {
      const s = this.sumi[i] + this.edgeSumi[i] * 1.35;
      const ind = this.indigo[i] + this.edgeIndigo[i] * 1.45;
      const jd = this.jade[i] + this.edgeJade[i] * 1.45;
      const total = s + ind + jd;
      const idx = i * 4;
      if (total < 0.004) {
        d[idx] = 255;
        d[idx + 1] = 255;
        d[idx + 2] = 255;
        d[idx + 3] = 255;
        continue;
      }

      // Granulation: carbon & mineral pigment pools deeper in low paper valleys
      const gran = 0.86 + (1 - this.fiber[i]) * 0.30;
      const sv = s * gran;
      const iv = ind * gran;
      const jv = jd * gran;

      // Optical transmittance per channel (multiplied onto warm washi paper!)
      const tr = Math.exp(-(sv * 1.95 + iv * 2.25 + jv * 2.38));
      const tg = Math.exp(-(sv * 2.02 + iv * 1.38 + jv * 0.72));
      const tb = Math.exp(-(sv * 2.12 + iv * 0.62 + jv * 1.48));

      d[idx] = Math.max(8, Math.min(255, Math.round(tr * 255)));
      d[idx + 1] = Math.max(6, Math.min(255, Math.round(tg * 255)));
      d[idx + 2] = Math.max(6, Math.min(255, Math.round(tb * 255)));
      d[idx + 3] = 255;
    }

    ctx.putImageData(img, 0, 0);
    return c;
  }

  // Separate translucent arterial crimson wash layered ABOVE movement paths so blood never vanishes into dark sumi
  toBloodOverlayCanvas() {
    const c = document.createElement('canvas');
    c.width = this.w;
    c.height = this.h;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(this.w, this.h);
    const d = img.data;
    const n = this.w * this.h;

    for (let i = 0; i < n; i++) {
      const b = this.blood[i] + this.edgeBlood[i] * 1.65;
      const idx = i * 4;
      if (b < 0.012) {
        d[idx] = 0;
        d[idx + 1] = 0;
        d[idx + 2] = 0;
        d[idx + 3] = 0;
        continue;
      }

      const gran = 0.84 + (1 - this.fiber[i]) * 0.34;
      const bv = b * gran;
      // Smooth lacquer-like opacity: soft crimson edges, rich saturated arterial core that gleams over dark ink
      const alpha = Math.min(0.84, 1 - Math.exp(-bv * 1.55));
      const depth = Math.min(1, bv / 1.45);
      const r = Math.round(164 - depth * 56); // 164 (bright cinnabar edge) -> 108 (deep arterial core)
      const g = Math.round(24 - depth * 13);
      const bl = Math.round(24 - depth * 10);

      d[idx] = r;
      d[idx + 1] = g;
      d[idx + 2] = bl;
      d[idx + 3] = Math.round(alpha * 255);
    }

    ctx.putImageData(img, 0, 0);
    return c;
  }
}

function drawWashiPaper(ctx, w, h, rng) {
  // 1. Warm aged Xuan / Washi rice-paper base
  const bg = ctx.createRadialGradient(w * 0.48, h * 0.44, w * 0.08, w * 0.5, h * 0.5, h * 0.72);
  bg.addColorStop(0.0, '#f3ecdc');
  bg.addColorStop(0.58, '#e6dac0');
  bg.addColorStop(1.0, '#ccb894');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // 2. Organic tea-aged cloud patches
  for (let i = 0; i < 18; i++) {
    const cx = rng() * w;
    const cy = rng() * h;
    const r = 120 + rng() * 280;
    const g = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
    const warm = rng() < 0.5;
    g.addColorStop(0, warm ? 'rgba(156, 120, 72, 0.05)' : 'rgba(255, 250, 238, 0.06)');
    g.addColorStop(1, 'rgba(156, 120, 72, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  }

  // 3. Delicate horizontal sugeta bamboo laid-paper screen lines
  ctx.strokeStyle = 'rgba(116, 92, 58, 0.03)';
  ctx.lineWidth = 1;
  for (let y = 0; y < h; y += 5) {
    ctx.beginPath();
    ctx.moveTo(0, y + (rng() - 0.5) * 0.7);
    ctx.lineTo(w, y + (rng() - 0.5) * 0.7);
    ctx.stroke();
  }

  // 4. Embedded kozo mulberry fibers
  ctx.lineCap = 'round';
  for (let i = 0; i < 460; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const len = 6 + rng() * 26;
    const a = rng() * Math.PI * 2;
    const bend = (rng() - 0.5) * 8;
    const mx = x + Math.cos(a) * len * 0.5 - Math.sin(a) * bend;
    const my = y + Math.sin(a) * len * 0.5 + Math.cos(a) * bend;
    const ex = x + Math.cos(a) * len;
    const ey = y + Math.sin(a) * len;

    ctx.strokeStyle = rng() < 0.55
      ? `rgba(255, 251, 240, ${0.14 + rng() * 0.22})`
      : `rgba(128, 100, 64, ${0.06 + rng() * 0.11})`;
    ctx.lineWidth = 0.5 + rng() * 0.9;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(mx, my, ex, ey);
    ctx.stroke();
  }

  // 5. Fine mineral speckles & soft aged border vignette
  for (let i = 0; i < 2000; i++) {
    const x = rng() * w;
    const y = rng() * h;
    ctx.fillStyle = rng() < 0.65
      ? `rgba(110, 86, 54, ${0.03 + rng() * 0.055})`
      : `rgba(255, 252, 244, ${0.05 + rng() * 0.075})`;
    ctx.fillRect(x, y, 1.4, 1.4);
  }

  const frame = ctx.createRadialGradient(w * 0.5, h * 0.48, w * 0.34, w * 0.5, h * 0.5, h * 0.72);
  frame.addColorStop(0, 'rgba(72, 48, 22, 0)');
  frame.addColorStop(1, 'rgba(62, 40, 18, 0.22)');
  ctx.fillStyle = frame;
  ctx.fillRect(0, 0, w, h);
}

function sampleSmoothSpline(points, stepPx = 3.5) {
  if (!points || points.length === 0) return [];
  if (points.length === 1) return [points[0]];

  const out = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];

    const segDist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const steps = Math.max(1, Math.ceil(segDist / stepPx));
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const x = 0.5 * (
        (2 * p1.x) +
        (-p0.x + p2.x) * t +
        (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
        (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3
      );
      const y = 0.5 * (
        (2 * p1.y) +
        (-p0.y + p2.y) * t +
        (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
        (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3
      );
      out.push({ x, y, dash: Boolean(p1.dash || p2.dash), speed: segDist });
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

// Build the Zen Ensō spine once so both the wet Xuan-paper diffusion AND crisp feibai bristles align identically!
function buildEnsoSpine(cx, cy, R, waveReached, rng) {
  const startAngle = -Math.PI * 0.74 + (rng() - 0.5) * 0.24;
  const sweepFrac = Math.min(1.02, 0.86 + Math.min(10, waveReached) * 0.016);
  const totalAngle = Math.PI * 2 * sweepFrac;
  const steps = 250;
  const phase1 = rng() * Math.PI * 2;
  const phase2 = rng() * Math.PI * 2;
  const spine = [];

  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const a = startAngle + u * totalAngle;
    const wobble = Math.sin(u * Math.PI * 2.1 + phase1) * 9.5 + Math.cos(u * Math.PI * 4.3 + phase2) * 3.8;
    const tailLift = u > 0.80 ? Math.pow((u - 0.80) / 0.20, 1.55) * 16 : 0;
    const r = R + wobble + tailLift;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;

    // Qibi (pressed entry) -> bold confident cefeng belly -> tapering lifted exit
    let width;
    if (u < 0.055) {
      const k = u / 0.055;
      width = 28 + Math.sin(k * Math.PI * 0.5) * 18;
    } else if (u < 0.62) {
      width = 46 - (u - 0.055) * 11 + Math.sin(u * Math.PI * 2.6) * 4.2;
    } else {
      const k = (u - 0.62) / 0.38;
      width = Math.max(9, 40 * (1 - k * 0.66));
    }
    spine.push({ x, y, a, u, width });
  }

  for (let i = 0; i <= steps; i++) {
    const prev = spine[Math.max(0, i - 1)];
    const next = spine[Math.min(steps, i + 1)];
    const tx = next.x - prev.x;
    const ty = next.y - prev.y;
    const len = Math.hypot(tx, ty) || 1;
    spine[i].nx = -ty / len;
    spine[i].ny = tx / len;
    spine[i].tx = tx / len;
    spine[i].ty = ty / len;
  }
  return spine;
}

// Deposit the wet qibi press-down & cefeng (side-tip) offset ink belly into the Xuan diffusion field
function depositEnsoWetInk(field, spine, rng) {
  const n = spine.length;
  // Heavy qibi pressed-entry pool at the start of the stroke
  const head = spine[2];
  field.deposit(head.x - head.tx * 8, head.y - head.ty * 8, head.width * 1.08, {
    sumi: 0.92,
    wet: 0.95
  });

  for (let i = 0; i < Math.floor(n * 0.78); i++) {
    const pt = spine[i];
    const u = pt.u;
    const wetSupply = u < 0.48 ? 1.0 : Math.max(0, 1 - (u - 0.48) / 0.32);
    if (wetSupply <= 0.02) continue;

    // Cefeng (side-tip brushwork): darkest ink concentrated along the inner edge (-0.28 * width),
    // lighter translucent wash spreading across the outer belly (+0.20 * width)
    const innerX = pt.x - pt.nx * pt.width * 0.28;
    const innerY = pt.y - pt.ny * pt.width * 0.28;
    field.deposit(innerX, innerY, pt.width * 0.68, {
      sumi: 0.38 * wetSupply,
      wet: 0.84 * wetSupply
    });

    const outerX = pt.x + pt.nx * pt.width * 0.18;
    const outerY = pt.y + pt.ny * pt.width * 0.18;
    field.deposit(outerX, outerY, pt.width * 0.76, {
      sumi: 0.16 * wetSupply * (0.7 + rng() * 0.45),
      wet: 0.72 * wetSupply
    });
  }
}

// Crisp high-res dry-brush feibai ("flying white") & cefeng bristles painted right over the diffused wash
function paintEnsoFeibaiBristles(ctx, spine, rng) {
  const steps = spine.length - 1;
  const numHairs = 128;
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.lineCap = 'round';

  for (let h = 0; h < numHairs; h++) {
    const raw = (h / (numHairs - 1)) * 2 - 1;
    // Skew bristle density slightly toward the cefeng inner spine (-0.25)
    const lateral = Math.sign(raw) * Math.pow(Math.abs(raw), 0.85) + (rng() - 0.5) * 0.05;
    // Inner cefeng edge stays ink-loaded longer; outer belly dries into dramatic flying-white streaks earlier!
    const cefengBias = (1 - lateral) * 0.14;
    const dryPoint = 0.48 + cefengBias + (1 - Math.abs(lateral)) * 0.22 + (rng() - 0.5) * 0.24;
    const fadeSpan = 0.18 + rng() * 0.24;
    const hairWidth = (1.1 + rng() * 2.2) * (1.12 - Math.abs(lateral) * 0.34);
    const hairSeed = rng() * 120;
    const splayAmp = Math.abs(lateral) > 0.6 ? (Math.sign(lateral) * rng() * 0.30) : (rng() - 0.5) * 0.08;
    const startIdx = Math.floor(rng() * 4);
    const endIdx = Math.min(steps, Math.floor(steps * (0.64 + rng() * 0.36)));

    let prevX = null;
    let prevY = null;
    for (let i = startIdx; i <= endIdx; i++) {
      const pt = spine[i];
      const u = pt.u;
      const streakNoise = valueNoise2D(u * 13 + hairSeed, h * 0.67);
      const inkLevel = Math.max(0, Math.min(1, 1 - (u - dryPoint) / fadeSpan));

      const lift = u > 0.68 ? (u - 0.68) / 0.32 : 0;
      const offset = (lateral + splayAmp * lift) * pt.width * (0.96 + (streakNoise - 0.5) * 0.12);
      const hx = pt.x + pt.nx * offset;
      const hy = pt.y + pt.ny * offset;

      const tooth = paperTooth(hx, hy);
      // Continuous flying-white dropout along paper ridges as the brush lifts & runs dry
      const visible = inkLevel > 0.05 && (inkLevel * 0.76 + streakNoise * 0.34 + tooth * 0.16 > 0.58);

      if (visible && prevX !== null) {
        const tailTaper = u > 0.84 ? Math.max(0.22, 1 - (u - 0.84) / 0.16) : 1.0;
        const alpha = Math.min(0.84, (0.22 + 0.58 * inkLevel) * (0.72 + 0.28 * tooth) * tailTaper);
        ctx.strokeStyle = `rgba(22, 19, 17, ${alpha.toFixed(3)})`;
        ctx.lineWidth = Math.max(0.65, hairWidth * (0.55 + 0.55 * inkLevel) * tailTaper);
        ctx.beginPath();
        ctx.moveTo(prevX, prevY);
        ctx.lineTo(hx, hy);
        ctx.stroke();
      }
      prevX = hx;
      prevY = hy;
    }
  }

  // Tangential dry-tail sumi flick droplets
  for (let i = 0; i < 16; i++) {
    const idx = Math.floor(steps * (0.70 + rng() * 0.29));
    const pt = spine[idx];
    const scatter = (rng() - 0.5) * pt.width * 2.5;
    const fwd = (rng() - 0.15) * 36;
    const dx = pt.x + pt.nx * scatter + pt.tx * fwd;
    const dy = pt.y + pt.ny * scatter + pt.ty * fwd;
    const dr = 0.8 + rng() * 2.5;
    ctx.fillStyle = `rgba(20, 17, 15, ${(0.28 + rng() * 0.45).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(dx, dy, dr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function depositPathWetInk(field, samples, { channel, amount, radius, wet, ageMin = 1.0, ageMax = 1.0, maxCap = 1.48 }) {
  if (!samples || samples.length < 2) return;
  for (let i = 0; i < samples.length; i += 2) {
    const pt = samples[i];
    const frac = i / (samples.length - 1);
    const taper = frac < 0.06 ? 0.55 + (frac / 0.06) * 0.45 : frac > 0.88 ? Math.max(0.35, 1 - (frac - 0.88) / 0.12) : 1.0;
    const dashScale = pt.dash ? 0.62 : 1.0;
    const age = ageMin + (ageMax - ageMin) * Math.pow(frac, 1.35);
    const payload = { wet: wet * (pt.dash ? 0.5 : 1.0) * (0.55 + 0.45 * age), maxCap };
    payload[channel] = amount * taper * dashScale * age;
    field.deposit(pt.x, pt.y, radius * taper * dashScale * (0.78 + 0.22 * age), payload);
  }
}

function paintCrispPathBristles(ctx, samples, opts, rng) {
  if (!samples || samples.length < 2) return;
  const {
    rgb = [20, 18, 16],
    numHairs = 26,
    radius = 9,
    baseAlpha = 0.46,
    inkDecay = 0.0007,
    kasureBoost = 1.1,
    splatterChance = 0.0,
    ageMin = 1.0,
    ageMax = 1.0
  } = opts;

  const [cr, cg, cb] = rgb;
  const hairs = [];
  const start = samples[0];
  for (let i = 0; i < numHairs; i++) {
    const a = rng() * Math.PI * 2;
    const r = Math.pow(rng(), 0.6) * radius;
    const ox = Math.cos(a) * r;
    const oy = Math.sin(a) * r;
    hairs.push({
      ox, oy,
      x: start.x + ox, y: start.y + oy,
      px: start.x + ox, py: start.y + oy,
      ink: 0.72 + rng() * 0.36,
      weight: 0.65 + rng() * 1.1
    });
  }

  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.lineCap = 'round';
  const total = samples.length;

  for (let idx = 1; idx < total; idx++) {
    const pt = samples[idx];
    const prev = samples[idx - 1];
    const frac = idx / (total - 1);
    const stepLen = Math.hypot(pt.x - prev.x, pt.y - prev.y);
    const age = ageMin + (ageMax - ageMin) * Math.pow(frac, 1.35);

    let pressure = 1.0;
    if (frac < 0.07) pressure *= 0.45 + (frac / 0.07) * 0.55;
    if (frac > 0.84) pressure *= Math.max(0.22, 1 - ((frac - 0.84) / 0.16) * 0.78);
    if (pt.dash) pressure *= 0.62;

    const dryness = Math.min(1.4, (pt.dash ? 0.55 : 0) + (stepLen * 0.028) * kasureBoost + (1 - age) * 0.38);

    if (splatterChance > 0 && age > 0.42 && (pt.dash || dryness > 0.68) && rng() < splatterChance * age) {
      const ang = Math.atan2(pt.y - prev.y, pt.x - prev.x) + (rng() - 0.5) * 1.0;
      const dist = radius * (0.9 + rng() * 2.4);
      ctx.fillStyle = `rgba(${cr},${cg},${cb},${((0.24 + rng() * 0.35) * age).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(pt.x + Math.cos(ang) * dist, pt.y + Math.sin(ang) * dist, 0.8 + rng() * 2.0, 0, Math.PI * 2);
      ctx.fill();
    }

    for (let i = 0; i < hairs.length; i++) {
      const h = hairs[i];
      h.px = h.x;
      h.py = h.y;
      const spread = pressure * (1 + dryness * 0.15) * (0.78 + 0.22 * age);
      h.x += (pt.x + h.ox * spread - h.x) * 0.58;
      h.y += (pt.y + h.oy * spread - h.y) * 0.58;
      h.ink = Math.max(0.14, h.ink - inkDecay * (1 + dryness * 0.7));

      const tooth = paperTooth(h.x, h.y);
      const threshold = Math.max(0, (1 - h.ink) * 0.72 + dryness * 0.22 - 0.25);
      if (tooth < threshold) continue;

      const alpha = Math.min(0.76, baseAlpha * h.ink * (0.55 + tooth * 0.5) * age);
      if (alpha < 0.015) continue;
      ctx.strokeStyle = `rgba(${cr},${cg},${cb},${alpha.toFixed(3)})`;
      ctx.lineWidth = Math.max(0.55, h.weight * (0.62 + pressure * 0.48) * (0.74 + 0.26 * age));
      ctx.beginPath();
      ctx.moveTo(h.px, h.py);
      ctx.lineTo(h.x, h.y);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function depositBloodIntoField(field, x, y, dirX, dirZ, intensity, isPlayer, rng) {
  field.deposit(x, y, (18 + rng() * 10) * intensity, {
    blood: (isPlayer ? 0.95 : 0.78) * intensity,
    wet: Math.min(0.95, 0.72 * intensity)
  });
  const baseAngle = Math.atan2(dirZ, dirX);
  const splashes = 3 + Math.floor(intensity * 3);
  for (let i = 0; i < splashes; i++) {
    const a = baseAngle + (rng() - 0.5) * 0.9;
    const dist = (10 + rng() * 34) * intensity;
    field.deposit(x + Math.cos(a) * dist, y + Math.sin(a) * dist, (7 + rng() * 9) * Math.sqrt(intensity), {
      blood: 0.46 * intensity,
      wet: 0.55
    });
  }
}

function paintCrispBloodDroplets(ctx, x, y, dirX, dirZ, intensity, isPlayer, rng) {
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  const baseAngle = Math.atan2(dirZ, dirX);
  const count = Math.floor(8 + 16 * intensity);
  for (let i = 0; i < count; i++) {
    const a = baseAngle + (rng() - 0.5) * 1.15;
    const dist = (8 + rng() * 72) * intensity;
    const dx = x + Math.cos(a) * dist;
    const dy = y + Math.sin(a) * dist;
    const rx = (1.5 + rng() * 4.4) * Math.sqrt(intensity);
    const ry = rx * (0.34 + rng() * 0.44);

    ctx.save();
    ctx.translate(dx, dy);
    ctx.rotate(a);
    ctx.fillStyle = rng() < 0.52
      ? `rgba(${isPlayer ? 106 : 126}, 14, 18, ${(0.64 + rng() * 0.26).toFixed(3)})`
      : `rgba(164, 24, 26, ${(0.52 + rng() * 0.30).toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

// Physical razor slice cut right through the dried washi paper & ink where you slashed!
function drawPaperSlice(ctx, x, y, dirX, dirZ, lethal, isBoss, rng) {
  const halfLen = isBoss ? (60 + rng() * 18) : lethal ? (40 + rng() * 18) : (22 + rng() * 10);
  const nx = -dirZ;
  const ny = dirX;
  const x0 = x - dirX * halfLen;
  const y0 = y - dirZ * halfLen;
  const x1 = x + dirX * halfLen;
  const y1 = y + dirZ * halfLen;
  const bow = (rng() - 0.5) * (lethal ? 10 : 5);
  const mx = x + nx * bow;
  const my = y + ny * bow;

  ctx.save();
  ctx.lineCap = 'round';

  // 1. Subtle recessed shadow lip
  ctx.strokeStyle = `rgba(38, 24, 14, ${lethal ? 0.32 : 0.18})`;
  ctx.lineWidth = lethal ? 4.4 : 2.6;
  ctx.beginPath();
  ctx.moveTo(x0 + nx * 1.4, y0 + ny * 1.4);
  ctx.quadraticCurveTo(mx + nx * 1.6, my + ny * 1.6, x1 + nx * 1.4, y1 + ny * 1.4);
  ctx.stroke();

  // 2. Bright raised torn-washi fiber lip exposing pale raw paper through the soaked ink
  ctx.strokeStyle = `rgba(253, 248, 236, ${lethal ? 0.92 : 0.74})`;
  ctx.lineWidth = lethal ? 2.5 : 1.5;
  ctx.beginPath();
  ctx.moveTo(x0 - nx * 1.4, y0 - ny * 1.4);
  ctx.quadraticCurveTo(mx - nx * 1.6, my - ny * 1.6, x1 - nx * 1.4, y1 - ny * 1.4);
  ctx.stroke();

  // 3. Razor-sharp dark inner fissure slit
  const slitGrad = ctx.createLinearGradient(x0, y0, x1, y1);
  slitGrad.addColorStop(0.0, 'rgba(32, 20, 12, 0)');
  slitGrad.addColorStop(0.18, `rgba(24, 15, 10, ${lethal ? 0.92 : 0.72})`);
  slitGrad.addColorStop(0.82, `rgba(24, 15, 10, ${lethal ? 0.92 : 0.72})`);
  slitGrad.addColorStop(1.0, 'rgba(32, 20, 12, 0)');
  ctx.strokeStyle = slitGrad;
  ctx.lineWidth = lethal ? 1.8 : 1.1;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.quadraticCurveTo(mx, my, x1, y1);
  ctx.stroke();

  // 4. Delicate torn kozo paper fibers lifting off the slit edge
  const fibers = lethal ? 10 : 4;
  for (let i = 0; i < fibers; i++) {
    const t = 0.14 + rng() * 0.72;
    const omt = 1 - t;
    const fx = omt * omt * x0 + 2 * omt * t * mx + t * t * x1;
    const fy = omt * omt * y0 + 2 * omt * t * my + t * t * y1;
    const side = rng() < 0.5 ? 1 : -1;
    const flen = 3.2 + rng() * 6.8;
    ctx.strokeStyle = 'rgba(253, 248, 236, 0.80)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(fx + (nx * side + (rng() - 0.5) * 0.7) * flen, fy + (ny * side + (rng() - 0.5) * 0.7) * flen);
    ctx.stroke();
  }

  ctx.restore();
}

function drawParrySpark(ctx, x, y, rng) {
  ctx.save();
  const rays = 3 + Math.floor(rng() * 3);
  for (let i = 0; i < rays; i++) {
    const a = rng() * Math.PI * 2;
    const d0 = 3 + rng() * 4;
    const d1 = d0 + 6 + rng() * 14;
    ctx.strokeStyle = `rgba(176, 124, 34, ${(0.44 + rng() * 0.36).toFixed(3)})`;
    ctx.lineWidth = 1.0 + rng() * 1.1;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * d0, y + Math.sin(a) * d0);
    ctx.lineTo(x + Math.cos(a) * d1, y + Math.sin(a) * d1);
    ctx.stroke();
  }
  ctx.restore();
}

function drawHankoSeal(ctx, cx, cy, size, rng) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.045);

  const half = size * 0.5;
  ctx.fillStyle = '#9f231b';
  ctx.strokeStyle = '#9f231b';
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.roundRect(-half, -half, size, size, 6);
  ctx.stroke();

  ctx.font = `700 ${Math.round(size * 0.58)}px "Hiragino Mincho ProN", "Yu Mincho", Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('鍔', 0, 2);

  // Paper-tooth dry specks inside the vermilion stamp
  ctx.fillStyle = 'rgba(235, 222, 198, 0.55)';
  for (let i = 0; i < 42; i++) {
    const sx = (rng() - 0.5) * (size - 4);
    const sy = (rng() - 0.5) * (size - 4);
    ctx.fillRect(sx, sy, 1.8 + rng() * 2.2, 1.4 + rng() * 1.8);
  }
  ctx.restore();
}

// Crisp minimalist sumi-e ink glyphs paired with kanji on the colophon stats line
function drawStatGlyph(ctx, kind, cx, cy) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (kind === 'wave') {
    // Two curling ukiyo-e / brushstroke wave crests
    ctx.strokeStyle = 'rgba(54, 42, 30, 0.86)';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(-10, 3);
    ctx.bezierCurveTo(-6, -7, 0, -7, 3, -1);
    ctx.bezierCurveTo(5, 3, 9, 2, 10, -2);
    ctx.stroke();

    ctx.lineWidth = 1.6;
    ctx.strokeStyle = 'rgba(54, 42, 30, 0.66)';
    ctx.beginPath();
    ctx.moveTo(-9, 8);
    ctx.bezierCurveTo(-4, 1, 2, 1, 5, 5);
    ctx.bezierCurveTo(7, 8, 10, 7, 11, 4);
    ctx.stroke();
  } else if (kind === 'victory') {
    // Vermilion rising crest for Victory
    ctx.strokeStyle = 'rgba(158, 36, 28, 0.90)';
    ctx.fillStyle = 'rgba(158, 36, 28, 0.85)';
    ctx.beginPath();
    ctx.arc(0, 0, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 6.5, Math.sin(a) * 6.5);
      ctx.lineTo(Math.cos(a) * 10, Math.sin(a) * 10);
      ctx.stroke();
    }
  } else if (kind === 'cuts') {
    // Diagonal curved katana blade + tiny tsuba handguard + crimson nick
    ctx.strokeStyle = 'rgba(46, 36, 26, 0.90)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-9, 9);
    ctx.quadraticCurveTo(0, -1, 10, -9);
    ctx.stroke();
    // Hilt & tsuba guard
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-7, 3);
    ctx.lineTo(-2, 8);
    ctx.stroke();
    // Subtle crimson slash glint at the edge
    ctx.fillStyle = 'rgba(154, 30, 26, 0.85)';
    ctx.beginPath();
    ctx.arc(6.5, -2.5, 2.0, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'parry') {
    // Crisp 4-point shiny steel clash glint in burnished gold + bright core
    ctx.fillStyle = 'rgba(182, 126, 28, 0.94)';
    ctx.beginPath();
    const outer = 11.2;
    const inner = 2.5;
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const r = i % 2 === 0 ? outer : inner;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();

    // Diagonal secondary micro-rays for extra steel sparkle
    ctx.strokeStyle = 'rgba(182, 126, 28, 0.62)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 4; i++) {
      const a = Math.PI * 0.25 + (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 3.2, Math.sin(a) * 3.2);
      ctx.lineTo(Math.cos(a) * 6.8, Math.sin(a) * 6.8);
      ctx.stroke();
    }

    // Warm ivory highlight pin at center
    ctx.fillStyle = 'rgba(255, 249, 224, 0.95)';
    ctx.beginPath();
    ctx.arc(0, 0, 2.0, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'time') {
    // Minimalist ink hourglass
    ctx.strokeStyle = 'rgba(68, 52, 36, 0.82)';
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.moveTo(-6, -8);
    ctx.lineTo(6, -8);
    ctx.moveTo(-6, 8);
    ctx.lineTo(6, 8);
    ctx.moveTo(-5, -8);
    ctx.lineTo(5, 8);
    ctx.moveTo(5, -8);
    ctx.lineTo(-5, 8);
    ctx.stroke();
  }

  ctx.restore();
}

export function renderRunScroll(combat, quote = '') {
  const W = 1200;
  const H = 1500;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const seed = Math.floor((combat.elapsed || 1) * 1000) ^ (combat.kills * 7919) ^ (combat.stats.parries * 104729) ^ (combat.wave * 313);
  const rng = makeRng(seed);

  // 1. Hand-made Xuan / Washi rice paper base
  drawWashiPaper(ctx, W, H, rng);

  const cx = W * 0.5;
  const cy = 635;
  const ensoR = 428;
  const trace = combat.runTrace || {};
  const arenaR = trace.arenaRadius || 6.9;
  const scale = (ensoR * 0.84) / arenaR;
  const toCanvas = (pt) => ({
    x: cx + pt.x * scale,
    y: cy + pt.z * scale,
    dash: Boolean(pt.dash)
  });

  // 2. Physical Xuan-paper wet capillary diffusion & optical pigment absorption (360 x 450 grid)
  const field = new XuanPaperField(360, 450, W, H, seed);
  const ensoSpine = buildEnsoSpine(cx, cy, ensoR, combat.wave || 1, rng);
  depositEnsoWetInk(field, ensoSpine, rng);

  const smoothEnemyPaths = [];
  let hasDuoPaths = false;
  let hasSoloPaths = false;
  let totalPathSamples = 0;
  for (const ep of (trace.enemyPaths || [])) {
    if (!ep.points || ep.points.length < 2) continue;
    const smooth = sampleSmoothSpline(ep.points.map(toCanvas), 4.0);
    const isDuo = Boolean(ep.isDuo);
    if (isDuo) hasDuoPaths = true;
    else hasSoloPaths = true;
    totalPathSamples += smooth.length;
    smoothEnemyPaths.push({ ep, smooth, isDuo });
  }

  let smoothPlayer = null;
  if (trace.playerPath && trace.playerPath.length >= 2) {
    smoothPlayer = sampleSmoothSpline(trace.playerPath.map(toCanvas), 3.5);
    totalPathSamples += smoothPlayer.length;
  }

  // Adaptive ink thinning + chronological "old ink" fading so epic 30+ kill Victory runs stay airy & calligraphic!
  const crowding = Math.max(0, Math.min(1, (totalPathSamples - 450) / 2200));
  const densityScale = 1.0 - crowding * 0.58; // 1.0 on short duels -> 0.42 on massive runs
  const radiusScale = 1.0 - crowding * 0.28;  // 1.0 -> 0.72 thinner strokes on dense runs
  const hairScale = 1.0 - crowding * 0.36;    // fewer stacked bristles so center never turns into a black slab
  const pathWetCap = 1.55 - crowding * 0.45;  // soft sumi ceiling inside arena (Ensō still hits full 3.2!)

  const enemyCount = smoothEnemyPaths.length;
  for (let i = 0; i < enemyCount; i++) {
    const item = smoothEnemyPaths[i];
    const { ep, smooth, isDuo } = item;
    const eProg = enemyCount > 1 ? i / (enemyCount - 1) : 1;
    // Older rivals fade softly into misty usuzumi washes; recent rivals & bosses stay crisp
    const minFloor = 1.0 - crowding * 0.80;
    const baseAge = minFloor + (1 - minFloor) * Math.pow(eProg, 1.45);
    item.age = Math.min(1.0, baseAge + (ep.isBoss ? 0.18 : 0));

    depositPathWetInk(field, smooth, {
      channel: isDuo ? 'jade' : 'indigo',
      amount: (ep.isBoss ? 0.38 : 0.26) * densityScale,
      radius: (ep.isBoss ? 13.5 : 9.5) * radiusScale,
      wet: 0.74,
      ageMin: item.age * 0.82,
      ageMax: item.age,
      maxCap: pathWetCap
    });
  }

  const playerAgeMin = 1.0 - crowding * 0.82;
  if (smoothPlayer) {
    depositPathWetInk(field, smoothPlayer, {
      channel: 'sumi',
      amount: 0.32 * densityScale,
      radius: 10.5 * radiusScale,
      wet: 0.64,
      ageMin: playerAgeMin,
      ageMax: 1.0,
      maxCap: pathWetCap
    });
  }

  for (const b of (trace.blood || [])) {
    const p = toCanvas(b);
    depositBloodIntoField(field, p.x, p.y, b.dirX || 0, b.dirZ || 1, b.intensity || 1, Boolean(b.isPlayer), rng);
  }
  if (trace.deathPos) {
    const dp = toCanvas(trace.deathPos);
    depositBloodIntoField(field, dp.x, dp.y, 0, 1, 1.35, true, rng);
  }

  // Run multi-step anisotropic fiber diffusion + drying perimeter edge-darkening!
  field.diffuse(13);

  // Composite optically-absorbed wet movement/Ensō ink onto the rice paper via multiply
  const wetCanvas = field.toAbsorbedCanvas();
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(wetCanvas, 0, 0, W, H);
  ctx.restore();

  // 3. High-resolution crisp cefeng & feibai dry-brush hairs over the diffused wet wash
  paintEnsoFeibaiBristles(ctx, ensoSpine, rng);

  for (const { ep, smooth, isDuo, age } of smoothEnemyPaths) {
    const rgb = isDuo
      ? (ep.duoSlot ? [34, 98, 64] : [22, 74, 52])
      : (ep.isBoss ? [18, 42, 82] : [32, 66, 108]);
    paintCrispPathBristles(ctx, smooth, {
      rgb,
      numHairs: Math.max(8, Math.round((ep.isBoss ? 26 : 16) * hairScale)),
      radius: (ep.isBoss ? 10.5 : 7.2) * radiusScale,
      baseAlpha: (ep.isBoss ? 0.36 : 0.28) * (0.48 + 0.52 * densityScale),
      inkDecay: 0.0008,
      kasureBoost: 0.85,
      ageMin: age * 0.82,
      ageMax: age
    }, rng);
  }

  if (smoothPlayer) {
    paintCrispPathBristles(ctx, smoothPlayer, {
      rgb: [18, 16, 14],
      numHairs: Math.max(12, Math.round(26 * hairScale)),
      radius: 9.2 * radiusScale,
      baseAlpha: 0.42 * (0.48 + 0.52 * densityScale),
      inkDecay: 0.00045,
      kasureBoost: 1.2,
      splatterChance: 0.08 * densityScale,
      ageMin: playerAgeMin,
      ageMax: 1.0
    }, rng);
  }

  // 4. Arterial crimson blood wash + crisp directional spray droplets layered CLEANLY ABOVE the dried movement ink!
  const bloodCanvas = field.toBloodOverlayCanvas();
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(bloodCanvas, 0, 0, W, H);
  ctx.restore();

  for (const b of (trace.blood || [])) {
    const p = toCanvas(b);
    paintCrispBloodDroplets(ctx, p.x, p.y, b.dirX || 0, b.dirZ || 1, b.intensity || 1, Boolean(b.isPlayer), rng);
  }
  if (trace.deathPos) {
    const dp = toCanvas(trace.deathPos);
    paintCrispBloodDroplets(ctx, dp.x, dp.y, 0, 1, 1.25, true, rng);
  }

  // 5. Antique-gold parry flicks where steel met cleanly
  for (const pr of (trace.parries || [])) {
    const p = toCanvas(pr);
    drawParrySpark(ctx, p.x, p.y, rng);
  }

  // 6. Physical razor slices cut right through the dried paper & soaked ink
  for (const sl of (trace.slashes || [])) {
    const p = toCanvas(sl);
    drawPaperSlice(ctx, p.x, p.y, sl.dirX || 1, sl.dirZ || 0, Boolean(sl.lethal), Boolean(sl.isBoss), rng);
  }

  // 7. Minimalist Japanese Colophon & Vermilion Hanko Seal
  const baseY = 1235;
  ctx.fillStyle = 'rgba(26, 20, 16, 0.88)';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.font = '700 44px "Hiragino Mincho ProN", "Yu Mincho", Georgia, serif';
  ctx.fillText('T S U B A', 110, baseY);

  // Hand-drawn ink stat glyphs paired with kanji + figures so every metric reads at a glance
  const isVictory = Boolean(combat.victoryTriggered && combat.player.hp > 0);
  const statItems = [
    { kind: isVictory ? 'victory' : 'wave', text: isVictory ? '勝 VICTORY' : `波 ${combat.wave || 1}` },
    { kind: 'cuts', text: `斬 ${combat.kills || 0}` },
    { kind: 'parry', text: `見切 ${combat.stats?.parries || 0}` },
    { kind: 'time', text: `${(combat.elapsed || 0).toFixed(1)}s` }
  ];
  const statY = baseY + 46;
  ctx.font = '600 22px -apple-system, BlinkMacSystemFont, "SF Pro Display", sans-serif';
  let curX = 110;
  for (let i = 0; i < statItems.length; i++) {
    const item = statItems[i];
    if (i > 0) {
      ctx.fillStyle = 'rgba(92, 74, 54, 0.50)';
      ctx.fillText('·', curX, statY);
      curX += ctx.measureText('·').width + 18;
    }
    drawStatGlyph(ctx, item.kind, curX + 10, statY - 7);
    curX += 28;
    ctx.fillStyle = 'rgba(72, 54, 38, 0.86)';
    ctx.fillText(item.text, curX, statY);
    curX += ctx.measureText(item.text).width + 18;
  }

  ctx.fillStyle = 'rgba(84, 68, 52, 0.64)';
  ctx.font = '500 17px -apple-system, BlinkMacSystemFont, "SF Pro Display", sans-serif';
  const legend = hasDuoPaths && hasSoloPaths
    ? 'Sumi: You   ·   Indigo: 1v1   ·   Pine: 2v1   ·   Cuts & Blood: Steel met'
    : hasDuoPaths
      ? 'Sumi: Your steps   ·   Pine: 2v1 Rivals   ·   Cuts & Blood: Steel met'
      : 'Sumi: Your steps   ·   Indigo: Rivals   ·   Cuts & Blood: Steel met';
  ctx.fillText(legend, 110, baseY + 84);

  if (quote) {
    ctx.fillStyle = 'rgba(46, 36, 26, 0.72)';
    ctx.font = 'italic 22px Georgia, "Iowan Old Style", serif';
    ctx.fillText(`“${quote}”`, 110, baseY + 140, W - 260);
  }

  drawHankoSeal(ctx, W - 155, baseY + 34, 88, rng);

  return canvas;
}
