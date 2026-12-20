/**
 * GUĀN — Delicate Gongbi & Sumi-e Calligraphic Brush Engine + Painterly Isometric Hex & Building Renderer.
 * Zero 3D extruded polygons: every hex wash, shan-shui mountain, tiled courtyard, granary pavilion,
 * watchtower, winding canal, arched wooden bridge, and distant hill is painted directly onto
 * crisp Xuan/Arches paper with organic Kubelka–Munk washes and progressive ink-stroke animation.
 */

import { BIOME, HEX_DIRS, hexKey, hexToWorld } from './hex.js';
import { ARCHES_PAPER_RGB, compositeKMGlaze, makeRng } from './washi.js';

// Fixed isometric projection constants (flat-top hexes, subtle handscroll slant)
export const ISO_SCALE = 44;   // Pixels per world unit at 1x zoom
export const ISO_Y_SQUASH = 0.62; // Classic readable isometric foreshortening

export function worldToIso(wx, wz, wy = 0, scale = ISO_SCALE) {
  return {
    x: wx * scale,
    y: wz * scale * ISO_Y_SQUASH - wy * scale * 0.92,
  };
}

export function hexToIso(q, r, scale = ISO_SCALE) {
  const wp = hexToWorld(q, r, 1);
  return worldToIso(wp.x, wp.z, 0, scale);
}

// Memoize Kubelka–Munk pigment recipes -> CSS color strings (avoids recomputing 38-band spectral math every frame!)
const KM_CSS_CACHE = new Map();

// Compute a single CSS rgb() string from Kubelka–Munk pigment recipe over Arches paper
export function kmRgbCss(recipe, alpha = 1) {
  const aKey = alpha >= 0.999 ? 1000 : Math.round(alpha * 250);
  let key = `${aKey}|`;
  for (let i = 0; i < recipe.length; i++) {
    const [id, thickness] = recipe[i];
    key += `${id}:${Math.round(thickness * 1000)};`;
  }
  const hit = KM_CSS_CACHE.get(key);
  if (hit) return hit;

  let rgb = [...ARCHES_PAPER_RGB];
  for (const [id, thickness] of recipe) {
    rgb = compositeKMGlaze(rgb, id, thickness);
  }
  const r = Math.round(Math.min(1, Math.max(0, rgb[0])) * 255);
  const g = Math.round(Math.min(1, Math.max(0, rgb[1])) * 255);
  const b = Math.round(Math.min(1, Math.max(0, rgb[2])) * 255);
  const css = alpha < 0.999 ? `rgba(${r},${g},${b},${alpha.toFixed(3)})` : `rgb(${r},${g},${b})`;
  if (KM_CSS_CACHE.size > 1200) KM_CSS_CACHE.clear();
  KM_CSS_CACHE.set(key, css);
  return css;
}

/**
 * Paint a genuine calligraphic tapered stroke along a 2D point list.
 * Supports progressive animation (`drawFrac` 0..1), pressed entry (`qibi`),
 * dry-brush parallel bristles (`feibai`), and a `looseness` parameter (0 = crisp gongbi, 1 = expressive sumi-e).
 */
export function paintBrushStroke(ctx, pts, {
  width = 2.0,
  color = 'rgba(34, 26, 20, 0.86)',
  drawFrac = 1.0,
  taperStart = 0.45,
  taperEnd = 0.20,
  looseness = 0.15,
  bristles = 1,
  seed = 17,
} = {}) {
  if (!pts || pts.length < 2 || drawFrac <= 0.01) return;

  // Resample & trim polyline to `drawFrac` of total arc length
  const cumLen = [0];
  let totalLen = 0;
  for (let i = 1; i < pts.length; i++) {
    totalLen += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    cumLen.push(totalLen);
  }
  if (totalLen < 0.5) return;

  const targetLen = totalLen * Math.min(1, drawFrac);
  const steps = Math.max(3, Math.ceil(targetLen / 4.5));
  const samples = [];
  let seg = 0;
  for (let s = 0; s <= steps; s++) {
    const d = (s / steps) * targetLen;
    while (seg < cumLen.length - 2 && cumLen[seg + 1] < d) seg++;
    const segLen = Math.max(1e-4, cumLen[seg + 1] - cumLen[seg]);
    const t = Math.min(1, Math.max(0, (d - cumLen[seg]) / segLen));
    samples.push({
      x: pts[seg].x + (pts[seg + 1].x - pts[seg].x) * t,
      y: pts[seg].y + (pts[seg + 1].y - pts[seg].y) * t,
      u: s / steps,
    });
  }

  const rng = makeRng(seed);
  const wScale = 1 + looseness * 0.65;
  const jitterAmt = looseness * 1.6;

  // Build tapered ribbon polygon (top & bottom edges offset along normal)
  const left = [];
  const right = [];
  for (let i = 0; i < samples.length; i++) {
    const p = samples[i];
    const prev = samples[Math.max(0, i - 1)];
    const next = samples[Math.min(samples.length - 1, i + 1)];
    const tx = next.x - prev.x;
    const ty = next.y - prev.y;
    const tl = Math.hypot(tx, ty) || 1;
    const nx = -ty / tl;
    const ny = tx / tl;

    // Calligraphic pressure envelope: pressed qibi start -> full belly -> tapered exit
    let env = 1.0;
    if (p.u < 0.14) env = taperStart + (1 - taperStart) * (p.u / 0.14);
    else if (p.u > 0.72) env = taperEnd + (1 - taperEnd) * ((1 - p.u) / 0.28);
    // Slight organic breath along stroke
    const breathe = 1 + Math.sin(p.u * Math.PI * 3 + seed) * (0.08 + looseness * 0.18);
    const hw = width * 0.5 * wScale * env * breathe;
    const j = (rng() - 0.5) * jitterAmt;

    left.push({ x: p.x + nx * (hw + j), y: p.y + ny * (hw + j) });
    right.push({ x: p.x - nx * (hw - j), y: p.y - ny * (hw - j) });
  }

  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(left[0].x, left[0].y);
  for (let i = 1; i < left.length; i++) ctx.lineTo(left[i].x, left[i].y);
  for (let i = right.length - 1; i >= 0; i--) ctx.lineTo(right[i].x, right[i].y);
  ctx.closePath();
  ctx.fill();

  // Optional feibai dry-brush side bristles when looseness > 0.25 or bristles > 1
  const extraBristles = Math.max(0, bristles - 1) + (looseness > 0.35 ? 2 : 0);
  if (extraBristles > 0) {
    ctx.strokeStyle = color;
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.38;
    for (let b = 0; b < extraBristles; b++) {
      const off = (rng() - 0.5) * width * (1.1 + looseness);
      ctx.lineWidth = Math.max(0.5, width * 0.22);
      ctx.beginPath();
      for (let i = 0; i < samples.length; i++) {
        const p = samples[i];
        if (rng() < looseness * 0.22) continue; // Dry-brush skip!
        const x = p.x + off;
        const y = p.y + off * 0.6;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }
  ctx.restore();
}

/**
 * Paint an organic multi-layer Kubelka–Munk watercolor wash blob with soft pigment granulation
 * and a delicate Curtis capillary tide-line edge!
 */
export function paintWatercolorWash(ctx, cx, cy, rx, ry, recipe, {
  alpha = 0.72,
  bloom = 1.0,
  seed = 101,
  looseness = 0.15,
  tideLine = true,
} = {}) {
  if (bloom <= 0.01) return;
  const rng = makeRng(seed);
  const eased = 1 - Math.pow(1 - Math.min(1, bloom), 2.4);
  const curRx = rx * eased;
  const curRy = ry * eased;

  const baseColor = kmRgbCss(recipe, alpha);
  const deeperRecipe = recipe.map(([id, t]) => [id, t * 1.42]);
  const tideColor = kmRgbCss(deeperRecipe, alpha * (0.45 + (1 - eased) * 0.35));

  // Build organic irregular watercolor contour (18-vertex perturbed ellipse)
  const traceBlob = (ox, oy, sx, sy, phaseSeed) => {
    const verts = 20;
    const pts = [];
    for (let i = 0; i < verts; i++) {
      const a = (i / verts) * Math.PI * 2;
      const wobble =
        1.0 +
        Math.sin(a * 3 + phaseSeed) * (0.06 + looseness * 0.09) +
        Math.cos(a * 5 - phaseSeed * 1.7) * (0.04 + looseness * 0.06) +
        Math.sin(a * 7 + phaseSeed * 0.6) * 0.025;
      pts.push({
        x: cx + ox + Math.cos(a) * curRx * sx * wobble,
        y: cy + oy + Math.sin(a) * curRy * sy * wobble,
      });
    }
    ctx.beginPath();
    for (let i = 0; i < verts; i++) {
      const p0 = pts[i];
      const p1 = pts[(i + 1) % verts];
      const mx = (p0.x + p1.x) * 0.5;
      const my = (p0.y + p1.y) * 0.5;
      if (i === 0) ctx.moveTo(mx, my);
      else ctx.quadraticCurveTo(p0.x, p0.y, mx, my);
    }
    ctx.closePath();
  };

  ctx.save();
  // Layer 1: Wide airy base wash (multiply so Xuan paper fibers shine right through!)
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = baseColor;
  traceBlob(0, 0, 1.0, 1.0, seed * 0.7);
  ctx.fill();

  // Layer 2: Offset wet-on-wet secondary pigment pool for natural tonal depth
  const ox = (rng() - 0.5) * curRx * 0.34;
  const oy = (rng() - 0.5) * curRy * 0.34;
  ctx.fillStyle = kmRgbCss(recipe, alpha * 0.48);
  traceBlob(ox, oy, 0.72, 0.74, seed * 1.9 + 2.1);
  ctx.fill();

  // Layer 3: Subtle capillary tide-line along the wet outer rim
  if (tideLine) {
    ctx.strokeStyle = tideColor;
    ctx.lineWidth = 1.6 + looseness * 1.4;
    traceBlob(0, 0, 0.99, 0.99, seed * 0.7);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Paint airy distant shan-shui (mountain & mist) landscape washes & subtle grass tufts
 * across the unclaimed frontier paper so the surrounding no-man's-land feels like a real scroll!
 */
export function paintFrontierLandscape(ctx, centerX, centerY, scale, looseness = 0.15) {
  const rng = makeRng(4049);

  // 1. Soft misty distant hills ringing the perimeter (pale Payne's Grey + Ultramarine + Yellow Ochre)
  const hills = [
    { x: -7.8, z: -5.2, w: 4.8, h: 1.6, layers: 2 },
    { x: 6.2,  z: -6.0, w: 5.4, h: 1.9, layers: 2 },
    { x: -8.4, z: 3.4,  w: 4.2, h: 1.3, layers: 1 },
    { x: 8.0,  z: 4.0,  w: 4.6, h: 1.5, layers: 2 },
    { x: 0.4,  z: -7.4, w: 6.2, h: 2.1, layers: 2 },
  ];

  for (let hi = 0; hi < hills.length; hi++) {
    const h = hills[hi];
    const p = worldToIso(h.x, h.z, 0, scale);
    const sx = centerX + p.x;
    const sy = centerY + p.y;
    const rw = h.w * scale;
    const rh = h.h * scale;

    for (let l = 0; l < h.layers; l++) {
      const offX = (l - 0.5) * rw * 0.25;
      const offY = l * rh * 0.16;
      const pts = [];
      const segs = 14;
      for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        const arch = Math.sin(u * Math.PI);
        const ridge = Math.pow(arch, 1.35) * (1 + Math.sin(u * 9 + hi * 2.1 + l) * 0.14);
        pts.push({
          x: sx + offX + (u - 0.5) * rw,
          y: sy + offY - ridge * rh,
        });
      }

      // Soft vertical-fading mountain wash
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      const grad = ctx.createLinearGradient(sx, sy - rh, sx, sy + rh * 0.25);
      grad.addColorStop(0, kmRgbCss([['french_ultramarine', 0.13], ['paynes_grey', 0.12]], 0.42));
      grad.addColorStop(0.65, kmRgbCss([['yellow_ochre', 0.08], ['paynes_grey', 0.07]], 0.18));
      grad.addColorStop(1, 'rgba(244, 237, 222, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, sy + rh * 0.2);
      for (const pt of pts) ctx.lineTo(pt.x, pt.y);
      ctx.lineTo(pts[pts.length - 1].x, sy + rh * 0.2);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Whisper-light calligraphic mountain crest line
      paintBrushStroke(ctx, pts, {
        width: 1.5 - l * 0.3,
        color: 'rgba(66, 60, 54, 0.26)',
        looseness: looseness + 0.15,
        seed: 700 + hi * 13 + l,
      });
    }
  }

  // 2. Delicate dry-brush steppe grass tufts scattered softly across the unclaimed parchment
  for (let i = 0; i < 42; i++) {
    const a = rng() * Math.PI * 2;
    const dist = 3.8 + rng() * 6.5;
    const p = worldToIso(Math.cos(a) * dist * 1.4, Math.sin(a) * dist, 0, scale);
    const gx = centerX + p.x;
    const gy = centerY + p.y;
    const blades = 3 + Math.floor(rng() * 2);
    ctx.save();
    ctx.strokeStyle = `rgba(116, 102, 74, ${(0.18 + rng() * 0.14).toFixed(2)})`;
    ctx.lineWidth = 0.9;
    ctx.lineCap = 'round';
    for (let b = 0; b < blades; b++) {
      const lean = (b - (blades - 1) * 0.5) * 3.2 + (rng() - 0.5) * 1.5;
      const bh = 4 + rng() * 4.5;
      ctx.beginPath();
      ctx.moveTo(gx + lean * 0.4, gy);
      ctx.quadraticCurveTo(gx + lean * 0.8, gy - bh * 0.6, gx + lean * 1.3, gy - bh);
      ctx.stroke();
    }
    ctx.restore();
  }
}

/**
 * Draw ultra-delicate cartographer's hex corner ticks on the Xuan paper
 * (shows the hex tiling cleanly without rigid computer-grid lines!).
 */
export function paintCartographerHexTicks(ctx, centerX, centerY, radiusHexes, scale) {
  ctx.save();
  ctx.strokeStyle = 'rgba(98, 78, 54, 0.20)';
  ctx.lineWidth = 0.9;
  ctx.lineCap = 'round';

  for (let q = -radiusHexes; q <= radiusHexes; q++) {
    for (let r = -radiusHexes; r <= radiusHexes; r++) {
      if ((Math.abs(q) + Math.abs(r) + Math.abs(q + r)) * 0.5 > radiusHexes) continue;
      const c = hexToIso(q, r, scale);
      const sx = centerX + c.x;
      const sy = centerY + c.y;
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        const vx = sx + Math.cos(a) * scale;
        const vy = sy + Math.sin(a) * scale * ISO_Y_SQUASH;
        // Tiny delicate corner crosshair tick
        const dx = Math.cos(a) * 2.4;
        const dy = Math.sin(a) * 2.4 * ISO_Y_SQUASH;
        ctx.beginPath();
        ctx.moveTo(vx - dx, vy - dy);
        ctx.lineTo(vx + dx * 0.35, vy + dy * 0.35);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

const BIOME_WASH_RECIPES = {
  [BIOME.ROAD]:     [['yellow_ochre', 0.28], ['burnt_sienna', 0.06]],
  [BIOME.PASTURE]:  [['hansa_yellow', 0.30], ['viridian', 0.26]],
  irrigated:        [['hansa_yellow', 0.48], ['viridian', 0.28], ['yellow_ochre', 0.10]],
  [BIOME.WATER]:    [['phthalo_blue', 0.30], ['viridian', 0.18], ['french_ultramarine', 0.14]],
  [BIOME.RIDGE]:    [['paynes_grey', 0.22], ['french_ultramarine', 0.15], ['burnt_sienna', 0.06]],
  [BIOME.HAMLET]:   [['burnt_sienna', 0.26], ['yellow_ochre', 0.16], ['alizarin_crimson', 0.08]],
};

function traceOrganicBlob(ctx, sx, sy, rx, ry, seed, looseness) {
  const verts = 20;
  const pts = [];
  const wobble = 0.075 + looseness * 0.075;
  for (let i = 0; i < verts; i++) {
    const a = (i / verts) * Math.PI * 2;
    const n = Math.sin(a * 3 + seed * 1.1) * wobble * 0.65
      + Math.cos(a * 5 - seed * 0.7) * wobble * 0.35;
    pts.push({
      x: sx + Math.cos(a) * rx * (1 + n),
      y: sy + Math.sin(a) * ry * (1 + n),
    });
  }
  ctx.beginPath();
  for (let i = 0; i < verts; i++) {
    const p0 = pts[i];
    const p1 = pts[(i + 1) % verts];
    const mx = (p0.x + p1.x) * 0.5;
    const my = (p0.y + p1.y) * 0.5;
    if (i === 0) ctx.moveTo((pts[verts - 1].x + p0.x) * 0.5, (pts[verts - 1].y + p0.y) * 0.5);
    ctx.quadraticCurveTo(p0.x, p0.y, mx, my);
  }
  ctx.closePath();
}

/**
 * LAYER 1 OF TILE RENDERING (UNIFIED BIOME MERGE):
 * Renders all visible hexes of each biome onto an offscreen wash layer using source-over so
 * adjacent same-biome tiles fuse wet-into-wet into ONE seamless watercolor island with zero
 * doubled-up overlap lenses and capillary tide-lines ONLY along the true exterior shore!
 */
export function paintMergedBiomeWashes(ctx, layerCanvas, items, centerX, centerY, scale, {
  looseness = 0.15,
  viewW = 0,
  viewH = 0,
  dpr = 1,
} = {}) {
  if (!items || items.length === 0 || !layerCanvas) return;
  const wctx = layerCanvas.getContext('2d');
  const order = [BIOME.ROAD, BIOME.PASTURE, BIOME.RIDGE, BIOME.HAMLET, BIOME.WATER];
  const byBiome = new Map();
  for (const b of order) byBiome.set(b, []);
  for (const it of items) {
    if (it.bloom <= 0.01) continue;
    const arr = byBiome.get(it.tile.biome);
    if (arr) arr.push(it);
  }

  const rxBase = scale * 1.04;
  const ryBase = scale * ISO_Y_SQUASH * 1.04;

  for (const biome of order) {
    const group = byBiome.get(biome);
    if (!group || group.length === 0) continue;

    const recipe = BIOME_WASH_RECIPES[biome] || BIOME_WASH_RECIPES[BIOME.ROAD];
    const fillCol = kmRgbCss(recipe, 1.0);
    const tideRecipe = recipe.map(([id, t]) => [id, t * 1.38]);
    const tideCol = kmRgbCss(tideRecipe, 1.0);
    const poolRecipe = recipe.map(([id, t]) => [id, t * 1.24]);
    const poolCol = kmRgbCss(poolRecipe, 0.34);
    const irrigCol = kmRgbCss(BIOME_WASH_RECIPES.irrigated, 0.62);

    // Precompute screen positions & lookup for seamless same-biome neighbor bridges
    const itemMap = new Map();
    const geom = [];
    for (const it of group) {
      const c = hexToIso(it.tile.q, it.tile.r, scale);
      const sx = centerX + c.x;
      const sy = centerY + c.y;
      const seed = Math.abs(it.tile.q * 73856093 ^ it.tile.r * 19349663) % 9973 + 11;
      const entry = { ...it, sx, sy, seed, rx: rxBase * it.bloom, ry: ryBase * it.bloom };
      geom.push(entry);
      itemMap.set(hexKey(it.tile.q, it.tile.r), entry);
    }

    // Collect undirected same-biome neighbor bridges so connected hexes merge with zero pinch!
    const bridges = [];
    for (const g of geom) {
      for (let d = 0; d < 3; d++) {
        const dir = HEX_DIRS[d];
        const nb = itemMap.get(hexKey(g.tile.q + dir.q, g.tile.r + dir.r));
        if (!nb) continue;
        const mb = Math.min(g.bloom, nb.bloom);
        if (mb < 0.30) continue;
        bridges.push({
          mx: (g.sx + nb.sx) * 0.5,
          my: (g.sy + nb.sy) * 0.5,
          rx: scale * 0.66 * mb,
          ry: scale * ISO_Y_SQUASH * 0.66 * mb,
          ang: Math.atan2(nb.sy - g.sy, nb.sx - g.sx),
        });
      }
    }

    // Clear reusable offscreen wash canvas
    wctx.setTransform(1, 0, 0, 1, 0, 0);
    wctx.clearRect(0, 0, layerCanvas.width, layerCanvas.height);
    wctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    wctx.globalCompositeOperation = 'source-over';
    wctx.globalAlpha = 1.0;

    // Step 1: Slightly larger outer capillary tide-line silhouette
    wctx.fillStyle = tideCol;
    for (const g of geom) {
      traceOrganicBlob(wctx, g.sx, g.sy, g.rx * 1.032, g.ry * 1.032, g.seed, looseness);
      wctx.fill();
    }
    for (const br of bridges) {
      wctx.beginPath();
      wctx.ellipse(br.mx, br.my, br.rx * 1.05, br.ry * 1.05, br.ang, 0, Math.PI * 2);
      wctx.fill();
    }

    // Step 2: Main unified watercolor body (covers all interior tide-lines -> zero internal seams!)
    wctx.fillStyle = fillCol;
    for (const g of geom) {
      traceOrganicBlob(wctx, g.sx, g.sy, g.rx * 0.992, g.ry * 0.992, g.seed, looseness);
      wctx.fill();
    }
    for (const br of bridges) {
      wctx.beginPath();
      wctx.ellipse(br.mx, br.my, br.rx, br.ry, br.ang, 0, Math.PI * 2);
      wctx.fill();
    }

    // Step 3: Gentle wet-on-wet radial pigment pooling strictly inside the unified biome island!
    wctx.globalCompositeOperation = 'source-atop';
    for (const g of geom) {
      const rng = makeRng(g.seed + 5);
      const px = g.sx + (rng() - 0.5) * g.rx * 0.38;
      const py = g.sy + (rng() - 0.5) * g.ry * 0.38;
      const pr = Math.max(4, g.rx * 0.85);
      const grad = wctx.createRadialGradient(px, py, pr * 0.1, px, py, pr);
      grad.addColorStop(0, biome === BIOME.PASTURE && g.f?.irrigated ? irrigCol : poolCol);
      grad.addColorStop(1, 'rgba(244, 237, 222, 0)');
      wctx.fillStyle = grad;
      wctx.beginPath();
      wctx.ellipse(px, py, pr, pr * ISO_Y_SQUASH, 0, 0, Math.PI * 2);
      wctx.fill();
    }

    // Step 4: Glaze the entire unified biome island onto the Xuan paper ONCE with multiply!
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha = biome === BIOME.WATER ? 0.84 : 0.72;
    ctx.drawImage(layerCanvas, 0, 0, viewW || layerCanvas.width / dpr, viewH || layerCanvas.height / dpr);
    ctx.restore();
  }
}

/**
 * LAYER 1 OF TILE RENDERING (Single-hex fallback): Paint the soft organic Kubelka–Munk watercolor
 * terrain wash for an individual hex tile.
 */
export function paintHexTerrainWash(ctx, tile, f, centerX, centerY, scale, {
  bloom = 1.0,
  looseness = 0.15,
} = {}) {
  const c = hexToIso(tile.q, tile.r, scale);
  const sx = centerX + c.x;
  const sy = centerY + c.y;
  const seed = Math.abs(tile.q * 73856093 ^ tile.r * 19349663) % 9973 + 11;

  const rx = scale * 1.04;
  const ry = scale * ISO_Y_SQUASH * 1.04;

  const key = tile.biome === BIOME.PASTURE && f?.irrigated ? 'irrigated' : tile.biome;
  paintWatercolorWash(ctx, sx, sy, rx, ry, BIOME_WASH_RECIPES[key] || BIOME_WASH_RECIPES[BIOME.ROAD], {
    alpha: tile.biome === BIOME.WATER ? 0.84 : 0.72,
    bloom,
    seed,
    looseness,
    tideLine: true,
  });
}

/**
 * LAYER 2 OF TILE RENDERING: Paint delicate calligraphic sumi-e ink details & illustrated buildings
 * directly onto the painted hex — progressively drawing in (`inkFrac`: 0 -> 1)!
 */
export function paintHexIllustration(ctx, tile, f, tileMap, centerX, centerY, scale, {
  inkFrac = 1.0,
  looseness = 0.15,
  time = 0,
  manned = false,
} = {}) {
  if (inkFrac <= 0.01) return;
  const c = hexToIso(tile.q, tile.r, scale);
  const sx = centerX + c.x;
  const sy = centerY + c.y;
  const seed = Math.abs(tile.q * 92821 ^ tile.r * 68917) % 8191 + 5;
  const rng = makeRng(seed);
  const ink = 'rgba(34, 26, 20, 0.86)';
  const softInk = 'rgba(48, 38, 28, 0.56)';
  const s = scale / 44; // Normalize brush widths to scale

  if (tile.biome === BIOME.ROAD) {
    // Delicate hand-inked stepping stones & travel path dashes
    for (let i = 0; i < 6; i++) {
      if (i / 6 > inkFrac) break;
      const ox = (rng() - 0.5) * 32 * s;
      const oy = (rng() - 0.5) * 18 * s;
      const w = (4 + rng() * 5) * s;
      const h = (2.2 + rng() * 2.5) * s;
      ctx.save();
      ctx.strokeStyle = 'rgba(84, 62, 38, 0.42)';
      ctx.fillStyle = 'rgba(246, 238, 220, 0.45)';
      ctx.lineWidth = 0.9 * s;
      ctx.beginPath();
      ctx.ellipse(sx + ox, sy + oy, w, h, (rng() - 0.5) * 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    if (f?.postStation) {
      paintSilkPostStation(ctx, sx, sy, s, inkFrac, looseness, time, seed);
    }
    return;
  }

  if (tile.biome === BIOME.WATER) {
    // Seamless watercolor bridges & wave-curl calligraphy!
    const waterDirs = [];
    const landDirs = [];
    for (let d = 0; d < 6; d++) {
      const n = HEX_DIRS[d];
      const nt = tileMap.get(hexKey(tile.q + n.q, tile.r + n.r));
      if (nt && nt.built && !nt.destroyed) {
        if (nt.biome === BIOME.WATER) waterDirs.push(d);
        else landDirs.push(d);
      }
    }

    // (Water merges seamlessly with adjacent water hexes in Pass 1 via paintMergedBiomeWashes!)
    void waterDirs;

    // Graceful Song-dynasty water wave curls flowing slowly sideways with soft edge fade!
    for (let i = 0; i < 4; i++) {
      const oy = (i - 1.5) * 8.2 * s;
      // Continuous slow sideways drift wrapping cleanly across the hex with smooth fade-in / fade-out
      const phase = ((time * (0.11 + (i % 2) * 0.025) + i * 0.27 + (tile.q * 0.19 + tile.r * 0.31)) % 1 + 1) % 1;
      const edgeFade = Math.sin(phase * Math.PI);
      const ox = (phase - 0.5) * 34 * s;
      const w = (12 + (i % 2) * 4) * s;
      const ripple = Math.sin(time * 1.1 + i * 1.7 + tile.q) * 0.9 * s;
      const pts = [
        { x: sx + ox - w * 0.5,  y: sy + oy + ripple * 0.4 },
        { x: sx + ox - w * 0.16, y: sy + oy - 2.2 * s - ripple * 0.5 },
        { x: sx + ox + w * 0.16, y: sy + oy + 1.9 * s + ripple * 0.5 },
        { x: sx + ox + w * 0.5,  y: sy + oy - 0.6 * s },
      ];
      const baseAlpha = i % 2 === 0 ? 0.74 : 0.40;
      const a = (baseAlpha * edgeFade * inkFrac).toFixed(3);
      if (edgeFade > 0.04) {
        paintBrushStroke(ctx, pts, {
          width: 1.25 * s,
          color: i % 2 === 0 ? `rgba(252, 249, 240, ${a})` : `rgba(22, 68, 92, ${a})`,
          drawFrac: inkFrac,
          looseness: looseness * 0.55,
          seed: seed + i * 7,
        });
      }
    }

    // Arched illustrated timber footbridge if opposite land banks exist!
    const landSet = new Set(landDirs);
    let bridgeDir = -1;
    for (const d of landDirs) {
      if (landSet.has((d + 3) % 6)) {
        bridgeDir = d;
        break;
      }
    }
    if (bridgeDir !== -1 && inkFrac > 0.35) {
      const bf = Math.min(1, (inkFrac - 0.35) / 0.65);
      const n1 = HEX_DIRS[bridgeDir];
      const n2 = HEX_DIRS[(bridgeDir + 3) % 6];
      const p1 = hexToIso(tile.q + n1.q, tile.r + n1.r, scale);
      const p2 = hexToIso(tile.q + n2.q, tile.r + n2.r, scale);
      const x1 = sx + (centerX + p1.x - sx) * 0.44;
      const y1 = sy + (centerY + p1.y - sy) * 0.44;
      const x2 = sx + (centerX + p2.x - sx) * 0.44;
      const y2 = sy + (centerY + p2.y - sy) * 0.44;
      const mx = (x1 + x2) * 0.5;
      const my = (y1 + y2) * 0.5 - 6.5 * s; // Graceful upward arch!

      // Warm timber deck wash
      paintBrushStroke(ctx, [{ x: x1, y: y1 }, { x: mx, y: my }, { x: x2, y: y2 }], {
        width: 7.0 * s,
        color: kmRgbCss([['burnt_sienna', 0.42], ['yellow_ochre', 0.32]], 0.92),
        drawFrac: bf,
        taperStart: 0.85,
        taperEnd: 0.85,
        looseness: looseness * 0.4,
        seed: seed + 91,
      });
      // Delicate inked handrails
      paintBrushStroke(ctx, [{ x: x1, y: y1 - 3.5 * s }, { x: mx, y: my - 4.2 * s }, { x: x2, y: y2 - 3.5 * s }], {
        width: 1.4 * s,
        color: ink,
        drawFrac: bf,
        looseness: looseness * 0.4,
        seed: seed + 92,
      });
      paintBrushStroke(ctx, [{ x: x1, y: y1 + 2.8 * s }, { x: mx, y: my + 2.4 * s }, { x: x2, y: y2 + 2.8 * s }], {
        width: 1.3 * s,
        color: ink,
        drawFrac: bf,
        looseness: looseness * 0.4,
        seed: seed + 93,
      });
    }
    return;
  }

  if (tile.biome === BIOME.PASTURE) {
    // Imperial Rice Terraces (皇田 · 6+ Pastures): sweeping stepped contour pools beneath everything!
    if (f?.imperialTerrace && inkFrac > 0.2) {
      ctx.save();
      const a = Math.min(1, (inkFrac - 0.18) / 0.5);
      for (let ti = 0; ti < 4; ti++) {
        const yOff = (ti - 1.5) * 6.5 * s;
        const w = (24 - Math.abs(ti - 1.5) * 3.5) * s;
        ctx.fillStyle = ti % 2 === 0
          ? `rgba(116, 178, 152, ${(0.24 * a).toFixed(3)})`
          : `rgba(218, 176, 62, ${(0.22 * a).toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(sx - w, sy + yOff + 2.2 * s);
        ctx.quadraticCurveTo(sx, sy + yOff - 3.6 * s, sx + w, sy + yOff + 2.0 * s);
        ctx.quadraticCurveTo(sx, sy + yOff + 1.2 * s, sx - w, sy + yOff + 2.2 * s);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = `rgba(42, 92, 54, ${(0.34 * a).toFixed(3)})`;
        ctx.lineWidth = 0.95 * s;
        ctx.stroke();
      }
      ctx.restore();
    }

    if (f?.granary) {
      paintGranaryPavilion(ctx, sx, sy, s, inkFrac, looseness, seed);
    } else if (f?.stable) {
      paintImperialStable(ctx, sx, sy, s, inkFrac, looseness, seed);
    } else {
      // Delicate terraced rice paddy contour arcs + golden millet wisps
      const arcCount = f?.imperialTerrace ? 0 : 2;
      for (let t = 0; t < arcCount; t++) {
        const yOff = (t - 0.5) * 11 * s;
        const pts = [
          { x: sx - 20 * s, y: sy + yOff + 2 * s },
          { x: sx, y: sy + yOff - 2.5 * s },
          { x: sx + 20 * s, y: sy + yOff + 1.5 * s },
        ];
        paintBrushStroke(ctx, pts, {
          width: 1.0 * s,
          color: f?.irrigated ? 'rgba(34, 102, 108, 0.34)' : 'rgba(56, 92, 42, 0.30)',
          drawFrac: inkFrac,
          looseness,
          seed: seed + t * 11,
        });
      }
      const tuftCount = f?.imperialTerrace ? 10 : f?.irrigated ? 9 : 6;
      const tuftCol = (f?.irrigated || f?.imperialTerrace) ? 'rgba(186, 134, 20, 0.88)' : 'rgba(48, 94, 42, 0.68)';
      for (let i = 0; i < tuftCount; i++) {
        if (i / tuftCount > inkFrac) break;
        const tx = sx + (rng() - 0.5) * 38 * s;
        const ty = sy + (rng() - 0.5) * 20 * s;
        for (let b = -1; b <= 1; b++) {
          paintBrushStroke(ctx, [
            { x: tx + b * 1.6 * s, y: ty + 2 * s },
            { x: tx + b * 3.0 * s, y: ty - (5 + rng() * 3.5) * s },
          ], {
            width: 1.15 * s,
            color: tuftCol,
            taperStart: 0.7,
            taperEnd: 0.15,
            looseness: looseness * 0.5,
            seed: seed + i * 5 + b,
          });
        }
      }
    }
    return;
  }

  if (tile.biome === BIOME.HAMLET) {
    if (f?.cityCenter) {
      paintImperialCityHall(ctx, sx, sy, s, inkFrac, looseness, time, seed);
    } else if (f?.pavilion) {
      paintScholarPavilion(ctx, sx, sy, s, inkFrac, looseness, time, seed);
    } else {
      paintCourtyardHamlet(ctx, sx, sy, s, Boolean(f?.courtyard), inkFrac, looseness, seed);
    }
    return;
  }

  if (tile.biome === BIOME.RIDGE) {
    // Paint illustrated shan-shui mountain rock silhouette behind Watchtower, Great Wall, or Quarry!
    paintShanShuiRidge(ctx, sx, sy, s, f?.greatWall ? inkFrac * 0.78 : inkFrac, looseness, seed);
    if (f?.greatWall) {
      if (f.watchtower) {
        paintGreatWallBastion(ctx, sx, sy - 3 * s, s, manned, inkFrac, looseness, time, seed);
      } else if (f.wallGate) {
        paintGreatWallGate(ctx, sx, sy - 1 * s, s, true, inkFrac, looseness, time, seed);
      } else {
        paintGreatWallTurret(ctx, sx, sy + 1 * s, s, inkFrac, looseness, seed);
      }
    } else if (f?.watchtower) {
      paintBeaconWatchtower(ctx, sx, sy - 4 * s, s, Boolean(f.fortified), manned, inkFrac, looseness, time, seed);
    } else {
      // Unobtrusive small dark-ink slate rocks nestled cleanly in the foreground foothills below the ridge
      const rRng = makeRng(seed + 77);
      const rocks = [
        { ox: -12 + (rRng() - 0.5) * 6, oy: 10.5 + rRng() * 2.5, rx: 2.9, ry: 1.8, rot: -0.25 },
        { ox: -7 + (rRng() - 0.5) * 5,  oy: 12.2 + rRng() * 2.0, rx: 1.9, ry: 1.3, rot: 0.2 },
        { ox: 9 + (rRng() - 0.5) * 7,   oy: 10.2 + rRng() * 2.5, rx: 2.5, ry: 1.6, rot: 0.3 },
      ];
      ctx.save();
      for (let i = 0; i < rocks.length; i++) {
        if ((i + 0.3) / rocks.length > inkFrac) break;
        const rk = rocks[i];
        ctx.fillStyle = i === 1 ? 'rgba(46, 44, 46, 0.70)' : 'rgba(30, 28, 30, 0.82)';
        ctx.beginPath();
        ctx.ellipse(sx + rk.ox * s, sy + rk.oy * s, rk.rx * s, rk.ry * s, rk.rot, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }
}

/**
 * Single continuous non-overlapping bounded mountain ridge generator
 * (adapted from the user's generative-art `generateRidge` bounding-triangle algorithm,
 * with per-tile peak-count, steepness, and left/right mirror randomization).
 */
function generateMountainRidge(left, right, bottom, rng) {
  const randRange = (lo, hi) => lo + rng() * (hi - lo);
  const span = right - left;
  // Vary between dramatic 1-2 grand peaks or 3 asymmetric crags per tile
  const beats = rng() < 0.45 ? 3 : 5;
  const peakSpan = span / beats;
  // Steeper shan-shui vertical lift so peaks fill the upper tile generously!
  const heightMult = randRange(1.05, 1.42);
  const mirror = rng() < 0.5;
  const cx = (left + right) * 0.5;

  const raw = [{ x: left, y: bottom }];
  let up = true;
  let rise = bottom;
  let ridgeLeft = left;
  let finished = false;

  while (ridgeLeft < right && !finished) {
    const next = up
      ? randRange(0.62 * peakSpan, 1.08 * peakSpan)
      : randRange(0.24 * peakSpan, 0.48 * peakSpan);
    ridgeLeft += next;
    if (up) {
      rise -= next;
      up = false;
    } else {
      rise += next;
      up = true;
    }
    // Pull cleanly to the right 45° bounding-triangle edge and finish!
    if (bottom - rise > right - ridgeLeft) {
      finished = true;
      const mid = (rise + bottom - (right - ridgeLeft)) * 0.5;
      const diff = mid - rise;
      rise += diff;
      ridgeLeft -= diff;
    }
    if (ridgeLeft < right - 1) {
      raw.push({ x: ridgeLeft, y: rise });
    }
  }
  raw.push({ x: right, y: bottom });

  // Apply steepness lift & optional left/right mirror for strong tile-to-tile variety
  const mapped = raw.map((pt) => {
    const x = mirror ? cx * 2 - pt.x : pt.x;
    const h = (bottom - pt.y) * heightMult;
    // Cap peak height cleanly inside upper tile margin
    const clampedH = Math.min(span * 0.56, h);
    return { x, y: bottom - clampedH };
  });
  if (mirror) mapped.reverse();
  return mapped;
}

/**
 * Illustrated Shan-Shui Chinese Mountain Ridge — tall, varied per tile, lifted cleanly above
 * foreground rocks, with clipped fading wash and broken inner spine ribs (zero overlapping peaks!).
 */
function paintShanShuiRidge(ctx, sx, sy, s, inkFrac, looseness, seed) {
  const rng = makeRng(seed + 31);
  const jitterX = (rng() - 0.5) * 4 * s;
  const halfW = (28 + rng() * 5) * s;
  const left = sx + jitterX - halfW;
  const right = sx + jitterX + halfW;
  // Sit comfortably in the upper-middle of the hex, leaving sy+9..13 clear for foreground pebbles!
  const bottom = sy + (4.5 + (rng() - 0.5) * 2.5) * s;
  const ridge = generateMountainRidge(left, right, bottom, rng);
  if (ridge.length < 3) return;

  // Find highest peak for gradient bounds
  let minY = bottom;
  for (const pt of ridge) if (pt.y < minY) minY = pt.y;

  // 1. Clipped mountain body wash + broken inner ridge facets (all strictly inside the single silhouette!)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(ridge[0].x, ridge[0].y);
  for (let i = 1; i < ridge.length; i++) ctx.lineTo(ridge[i].x, ridge[i].y);
  ctx.closePath();
  ctx.clip();

  // Soft vertical-fading indigo-slate watercolor wash dissolving completely before bottom (no hard flat cutoff!)
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  const g = ctx.createLinearGradient(sx, minY, sx, bottom);
  g.addColorStop(0, kmRgbCss([['paynes_grey', 0.44], ['french_ultramarine', 0.25]], 0.80 * inkFrac));
  g.addColorStop(0.58, kmRgbCss([['paynes_grey', 0.22], ['yellow_ochre', 0.08]], 0.36 * inkFrac));
  g.addColorStop(0.92, 'rgba(244, 237, 222, 0.02)');
  g.addColorStop(1, 'rgba(244, 237, 222, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(left - 2, minY - 2, right - left + 4, bottom - minY + 4);
  ctx.restore();

  // Identify peak vertices (local minima in Y) and paint broken inner ridge spines + shadow facets!
  const shadowRight = rng() < 0.7; // Slight lighting variety across crags
  for (let i = 1; i < ridge.length - 1; i++) {
    const prev = ridge[i - 1];
    const curr = ridge[i];
    const next = ridge[i + 1];
    if (curr.y < prev.y && curr.y < next.y) {
      const peakH = bottom - curr.y;
      if (peakH < 6 * s) continue;
      const dir = shadowRight ? -1 : 1;
      const spineDrop = peakH * (0.62 + rng() * 0.18);
      const spineEnd = { x: curr.x + dir * spineDrop * (0.55 + rng() * 0.2), y: curr.y + spineDrop };
      const spineMid = {
        x: curr.x + dir * spineDrop * 0.28,
        y: curr.y + spineDrop * 0.46,
      };

      // Subtle shaded slope polygon fading out toward bottom
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      const sg = ctx.createLinearGradient(curr.x, curr.y, curr.x, bottom);
      sg.addColorStop(0, kmRgbCss([['paynes_grey', 0.28]], 0.34 * inkFrac));
      sg.addColorStop(0.85, 'rgba(244, 237, 222, 0)');
      ctx.fillStyle = sg;
      const sidePt = shadowRight ? next : prev;
      ctx.beginPath();
      ctx.moveTo(curr.x, curr.y);
      ctx.lineTo(sidePt.x, sidePt.y);
      ctx.lineTo(sidePt.x, bottom);
      ctx.lineTo(spineEnd.x, bottom);
      ctx.lineTo(spineEnd.x, spineEnd.y);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Calligraphic broken inner ridge spine
      paintBrushStroke(ctx, [curr, spineMid, spineEnd], {
        width: 1.45 * s,
        color: 'rgba(34, 32, 36, 0.64)',
        drawFrac: inkFrac,
        taperStart: 0.85,
        taperEnd: 0.10,
        looseness: looseness + 0.06,
        seed: seed + i * 23,
      });

      // Short broken side-rib tick strokes branching into the shadowed face (fupicun rock fractures!)
      for (let b = 0; b < 2; b++) {
        const u = 0.28 + b * 0.34;
        const bx = curr.x + (spineEnd.x - curr.x) * u;
        const by = curr.y + (spineEnd.y - curr.y) * u;
        const tickLen = (4.5 + rng() * 4.0) * s * (1 - b * 0.26);
        paintBrushStroke(ctx, [
          { x: bx, y: by },
          { x: bx - dir * tickLen * 0.75, y: by + tickLen * 0.72 },
        ], {
          width: 1.1 * s,
          color: 'rgba(40, 38, 44, 0.48)',
          drawFrac: inkFrac,
          taperStart: 0.75,
          taperEnd: 0.1,
          looseness: looseness + 0.05,
          seed: seed + i * 37 + b,
        });
      }
    }
  }
  ctx.restore();

  // 2. Crisp continuous outer calligraphic skyline stroke (zero crossings!)
  paintBrushStroke(ctx, ridge, {
    width: 1.9 * s,
    color: 'rgba(30, 26, 26, 0.86)',
    drawFrac: inkFrac,
    taperStart: 0.22,
    taperEnd: 0.22,
    looseness: looseness + 0.06,
    seed: seed + 17,
  });
}

/**
 * Illustrated Chinese Courtyard Hamlet (sweeping curved dark-tile eaves, paper walls, vermilion door!)
 */
function paintCourtyardHamlet(ctx, sx, sy, s, isCourtyard, inkFrac, looseness, seed) {
  const w = (isCourtyard ? 26 : 21) * s;
  const h = (isCourtyard ? 11 : 9.5) * s;
  const baseY = sy + 6 * s;

  // Soft ink ground grounding wash beneath the eaves
  paintWatercolorWash(ctx, sx, baseY + 1 * s, w * 0.65, 6 * s, [['paynes_grey', 0.16]], {
    alpha: 0.35 * inkFrac,
    seed: seed + 3,
    tideLine: false,
  });

  // Whitewashed plaster walls
  if (inkFrac > 0.25) {
    const a = Math.min(1, (inkFrac - 0.25) / 0.4);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = '#f6efe0';
    ctx.fillRect(sx - w * 0.44, baseY - h, w * 0.88, h);
    // Warm timber pillars + vermilion doorway
    ctx.fillStyle = '#a82c20';
    ctx.fillRect(sx - 2.6 * s, baseY - h * 0.62, 5.2 * s, h * 0.62);
    ctx.restore();
  }

  // Ink wall outline & timber posts
  paintBrushStroke(ctx, [
    { x: sx - w * 0.44, y: baseY - h },
    { x: sx - w * 0.44, y: baseY },
    { x: sx + w * 0.44, y: baseY },
    { x: sx + w * 0.44, y: baseY - h },
  ], { width: 1.3 * s, color: 'rgba(38, 28, 20, 0.82)', drawFrac: inkFrac, looseness: looseness * 0.5, seed: seed + 10 });

  // Sweeping upturned curved Chinese tiled roof!
  const drawRoof = (ry, rw, rh, rSeed) => {
    const eaveL = { x: sx - rw * 0.64, y: ry + 2.2 * s };
    const peakL = { x: sx - rw * 0.22, y: ry - rh };
    const peakR = { x: sx + rw * 0.22, y: ry - rh };
    const eaveR = { x: sx + rw * 0.64, y: ry + 2.2 * s };

    // Dark sumi-indigo tiled roof wash
    if (inkFrac > 0.3) {
      ctx.save();
      ctx.fillStyle = kmRgbCss([['paynes_grey', 0.68], ['french_ultramarine', 0.25]], 0.90 * Math.min(1, (inkFrac - 0.3) / 0.5));
      ctx.beginPath();
      ctx.moveTo(eaveL.x, eaveL.y);
      ctx.quadraticCurveTo(sx - rw * 0.35, ry - rh * 0.25, peakL.x, peakL.y);
      ctx.lineTo(peakR.x, peakR.y);
      ctx.quadraticCurveTo(sx + rw * 0.35, ry - rh * 0.25, eaveR.x, eaveR.y);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Sweeping calligraphic roof ridge & upturned wingtips!
    paintBrushStroke(ctx, [
      { x: eaveL.x - 1.5 * s, y: eaveL.y - 1.5 * s },
      eaveL,
      { x: sx, y: ry + 1.0 * s },
      eaveR,
      { x: eaveR.x + 1.5 * s, y: eaveR.y - 1.5 * s },
    ], { width: 1.8 * s, color: 'rgba(26, 22, 18, 0.92)', drawFrac: inkFrac, looseness: looseness * 0.5, seed: rSeed });

    paintBrushStroke(ctx, [
      { x: peakL.x - 1.5 * s, y: peakL.y - 1.0 * s },
      peakL,
      peakR,
      { x: peakR.x + 1.5 * s, y: peakR.y - 1.0 * s },
    ], { width: 1.7 * s, color: 'rgba(26, 22, 18, 0.92)', drawFrac: inkFrac, looseness: looseness * 0.5, seed: rSeed + 1 });
  };

  drawRoof(baseY - h, w, 8.5 * s, seed + 20);
  if (isCourtyard) {
    drawRoof(baseY - h - 7.5 * s, w * 0.70, 6.5 * s, seed + 30);
    // Warm glowing paper lantern under eaves
    ctx.save();
    ctx.fillStyle = '#d95326';
    ctx.beginPath();
    ctx.arc(sx, baseY - h + 3 * s, 2.2 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

/**
 * Illustrated Tiered Wooden Granary Pavilion
 */
function paintGranaryPavilion(ctx, sx, sy, s, inkFrac, looseness, seed) {
  const baseY = sy + 7 * s;
  const w = 22 * s;
  const h = 11 * s;

  // Warm cedar timber body
  if (inkFrac > 0.25) {
    ctx.save();
    ctx.fillStyle = kmRgbCss([['burnt_sienna', 0.34], ['yellow_ochre', 0.38]], 0.92);
    ctx.fillRect(sx - w * 0.42, baseY - h, w * 0.84, h);
    // Stacked golden millet sacks beside doorway
    ctx.fillStyle = '#d8a62e';
    ctx.beginPath();
    ctx.arc(sx - 6 * s, baseY - 2 * s, 3 * s, 0, Math.PI * 2);
    ctx.arc(sx + 6 * s, baseY - 2 * s, 3 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  paintBrushStroke(ctx, [
    { x: sx - w * 0.42, y: baseY - h },
    { x: sx - w * 0.42, y: baseY },
    { x: sx + w * 0.42, y: baseY },
    { x: sx + w * 0.42, y: baseY - h },
  ], { width: 1.3 * s, color: 'rgba(38, 28, 20, 0.84)', drawFrac: inkFrac, looseness: looseness * 0.5, seed: seed + 1 });

  // Sweeping pagoda granary roof + golden finial
  const ry = baseY - h;
  const tipY = ry - 11.5 * s;
  if (inkFrac > 0.3) {
    ctx.save();
    ctx.fillStyle = kmRgbCss([['paynes_grey', 0.58], ['burnt_sienna', 0.16]], 0.90);
    ctx.beginPath();
    ctx.moveTo(sx - w * 0.68, ry + 1.5 * s);
    ctx.quadraticCurveTo(sx - w * 0.18, ry - 4 * s, sx, tipY);
    ctx.quadraticCurveTo(sx + w * 0.18, ry - 4 * s, sx + w * 0.68, ry + 1.5 * s);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  paintBrushStroke(ctx, [
    { x: sx - w * 0.72, y: ry - 0.8 * s },
    { x: sx - w * 0.65, y: ry + 1.5 * s },
    { x: sx, y: tipY },
    { x: sx + w * 0.65, y: ry + 1.5 * s },
    { x: sx + w * 0.72, y: ry - 0.8 * s },
  ], { width: 1.7 * s, color: 'rgba(26, 22, 18, 0.90)', drawFrac: inkFrac, looseness: looseness * 0.5, seed: seed + 2 });

  // Gold finial orb
  ctx.save();
  ctx.fillStyle = '#d49a1e';
  ctx.beginPath();
  ctx.arc(sx, tipY - 2 * s, 2.2 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Illustrated Imperial Stable (Pasture + 2 Roads): Cedar horse-shelter with timber paddock fence & jade banner
 */
function paintImperialStable(ctx, sx, sy, s, inkFrac, looseness, seed) {
  const baseY = sy + 6 * s;
  const w = 24 * s;
  const h = 10 * s;

  // Timber paddock fence rails curving in front
  paintBrushStroke(ctx, [
    { x: sx - 16 * s, y: baseY + 5 * s },
    { x: sx - 6 * s, y: baseY + 8 * s },
    { x: sx + 8 * s, y: baseY + 8 * s },
    { x: sx + 16 * s, y: baseY + 4 * s },
  ], { width: 1.2 * s, color: 'rgba(84, 58, 30, 0.78)', drawFrac: inkFrac, looseness: looseness * 0.4, seed: seed + 4 });

  // Open timber stable posts & warm wood shed back
  if (inkFrac > 0.25) {
    ctx.save();
    ctx.fillStyle = kmRgbCss([['burnt_sienna', 0.32], ['yellow_ochre', 0.34]], 0.90);
    ctx.fillRect(sx - w * 0.42, baseY - h, w * 0.84, h);
    // Warm hay stall shadows
    ctx.fillStyle = 'rgba(42, 30, 18, 0.72)';
    ctx.fillRect(sx - 7 * s, baseY - h * 0.65, 5.5 * s, h * 0.65);
    ctx.fillRect(sx + 1.5 * s, baseY - h * 0.65, 5.5 * s, h * 0.65);
    ctx.restore();
  }
  paintBrushStroke(ctx, [
    { x: sx - w * 0.44, y: baseY },
    { x: sx - w * 0.44, y: baseY - h },
    { x: sx + w * 0.44, y: baseY - h },
    { x: sx + w * 0.44, y: baseY },
  ], { width: 1.3 * s, color: 'rgba(42, 30, 20, 0.86)', drawFrac: inkFrac, looseness: looseness * 0.4, seed: seed + 5 });

  // Sweeping jade-trimmed timber roof
  const ry = baseY - h;
  if (inkFrac > 0.3) {
    ctx.save();
    ctx.fillStyle = kmRgbCss([['viridian', 0.38], ['paynes_grey', 0.36]], 0.92);
    ctx.beginPath();
    ctx.moveTo(sx - w * 0.66, ry + 1.5 * s);
    ctx.quadraticCurveTo(sx - w * 0.2, ry - 4 * s, sx, ry - 8.5 * s);
    ctx.quadraticCurveTo(sx + w * 0.2, ry - 4 * s, sx + w * 0.66, ry + 1.5 * s);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  paintBrushStroke(ctx, [
    { x: sx - w * 0.70, y: ry - 0.5 * s },
    { x: sx - w * 0.60, y: ry + 1.5 * s },
    { x: sx, y: ry - 8.5 * s },
    { x: sx + w * 0.60, y: ry + 1.5 * s },
    { x: sx + w * 0.70, y: ry - 0.5 * s },
  ], { width: 1.65 * s, color: 'rgba(26, 22, 18, 0.90)', drawFrac: inkFrac, looseness: looseness * 0.45, seed: seed + 6 });
}

/**
 * Illustrated Scholar Pavilion (Shūyuàn — Hamlet touching Canal & Ridge):
 * Graceful two-tiered indigo-tiled pavilion with warm glowing study lantern!
 */
function paintScholarPavilion(ctx, sx, sy, s, inkFrac, looseness, time, seed) {
  const baseY = sy + 6 * s;
  const w1 = 23 * s;
  const h1 = 9 * s;
  const w2 = 16 * s;
  const h2 = 7.5 * s;

  // Ground plaster story + vermilion doorway
  if (inkFrac > 0.22) {
    ctx.save();
    ctx.fillStyle = '#f6efe0';
    ctx.fillRect(sx - w1 * 0.42, baseY - h1, w1 * 0.84, h1);
    ctx.fillStyle = '#a82c20';
    ctx.fillRect(sx - 2.3 * s, baseY - h1 * 0.6, 4.6 * s, h1 * 0.6);
    ctx.restore();
  }
  paintBrushStroke(ctx, [
    { x: sx - w1 * 0.42, y: baseY - h1 },
    { x: sx - w1 * 0.42, y: baseY },
    { x: sx + w1 * 0.42, y: baseY },
    { x: sx + w1 * 0.42, y: baseY - h1 },
  ], { width: 1.25 * s, color: 'rgba(34, 26, 20, 0.85)', drawFrac: inkFrac, looseness: looseness * 0.4, seed: seed + 1 });

  // Lower upturned indigo eave
  const r1y = baseY - h1;
  paintBrushStroke(ctx, [
    { x: sx - w1 * 0.66, y: r1y - 1.2 * s },
    { x: sx - w1 * 0.56, y: r1y + 1.0 * s },
    { x: sx + w1 * 0.56, y: r1y + 1.0 * s },
    { x: sx + w1 * 0.66, y: r1y - 1.2 * s },
  ], { width: 2.2 * s, color: kmRgbCss([['french_ultramarine', 0.45], ['paynes_grey', 0.45]], 0.94), drawFrac: inkFrac, looseness: looseness * 0.4, seed: seed + 2 });

  // Second story study room + warm golden lantern glow
  const y2 = r1y - 1.5 * s;
  if (inkFrac > 0.42) {
    ctx.save();
    ctx.fillStyle = '#f6efe0';
    ctx.fillRect(sx - w2 * 0.40, y2 - h2, w2 * 0.80, h2);
    const glow = 0.72 + 0.28 * Math.sin(time * 3.2 + seed);
    ctx.fillStyle = `rgba(234, 174, 52, ${glow.toFixed(2)})`;
    ctx.fillRect(sx - 2.4 * s, y2 - h2 * 0.72, 4.8 * s, h2 * 0.45);
    ctx.restore();
  }
  paintBrushStroke(ctx, [
    { x: sx - w2 * 0.40, y: y2 },
    { x: sx - w2 * 0.40, y: y2 - h2 },
    { x: sx + w2 * 0.40, y: y2 - h2 },
    { x: sx + w2 * 0.40, y: y2 },
  ], { width: 1.15 * s, color: 'rgba(34, 26, 20, 0.85)', drawFrac: inkFrac, looseness: looseness * 0.4, seed: seed + 3 });

  // Upper swept indigo scholar-pagoda roof + jade finial
  const r2y = y2 - h2;
  const tipY = r2y - 9.5 * s;
  if (inkFrac > 0.45) {
    ctx.save();
    ctx.fillStyle = kmRgbCss([['french_ultramarine', 0.46], ['paynes_grey', 0.42]], 0.94);
    ctx.beginPath();
    ctx.moveTo(sx - w2 * 0.72, r2y + 1.2 * s);
    ctx.quadraticCurveTo(sx - w2 * 0.18, r2y - 3.5 * s, sx, tipY);
    ctx.quadraticCurveTo(sx + w2 * 0.18, r2y - 3.5 * s, sx + w2 * 0.72, r2y + 1.2 * s);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  paintBrushStroke(ctx, [
    { x: sx - w2 * 0.78, y: r2y - 1.0 * s },
    { x: sx - w2 * 0.68, y: r2y + 1.2 * s },
    { x: sx, y: tipY },
    { x: sx + w2 * 0.68, y: r2y + 1.2 * s },
    { x: sx + w2 * 0.78, y: r2y - 1.0 * s },
  ], { width: 1.55 * s, color: 'rgba(24, 20, 18, 0.90)', drawFrac: inkFrac, looseness: looseness * 0.4, seed: seed + 4 });

  ctx.save();
  ctx.fillStyle = '#1e8c62';
  ctx.beginPath();
  ctx.arc(sx, tipY - 1.8 * s, 2.0 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Grand Imperial City Hall / Drum Tower (京城 鼓樓) crowning a 6+ Hamlet capital!
 * Raised limestone terrace, vermilion colonnade, golden-ochre & indigo double-tiered imperial roof,
 * and swaying crimson court lanterns.
 */
function paintImperialCityHall(ctx, sx, sy, s, inkFrac, looseness, time, seed) {
  const baseY = sy + 9 * s;
  const plinthW = 30 * s;
  const plinthH = 5.5 * s;
  const w1 = 24 * s;
  const h1 = 9.5 * s;
  const w2 = 16.5 * s;
  const h2 = 7.0 * s;

  if (inkFrac > 0.16) {
    ctx.save();
    // Soft ink grounding shadow
    ctx.fillStyle = 'rgba(42, 30, 22, 0.22)';
    ctx.beginPath();
    ctx.ellipse(sx, baseY + 1.5 * s, plinthW * 0.56, 5.2 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    // Raised stepped white-stone imperial terrace
    ctx.fillStyle = '#e9dfc9';
    ctx.fillRect(sx - plinthW * 0.5, baseY - plinthH, plinthW, plinthH);
    ctx.strokeStyle = 'rgba(34, 26, 20, 0.85)';
    ctx.lineWidth = 1.15 * s;
    ctx.strokeRect(sx - plinthW * 0.5, baseY - plinthH, plinthW, plinthH);

    // First story vermilion colonnade + warm ivory hall
    const y1 = baseY - plinthH;
    ctx.fillStyle = '#a82a1e';
    ctx.fillRect(sx - w1 * 0.45, y1 - h1, w1 * 0.90, h1);
    ctx.fillStyle = '#f8f0dc';
    ctx.fillRect(sx - w1 * 0.30, y1 - h1 * 0.82, w1 * 0.60, h1 * 0.82);
    ctx.fillStyle = '#8c1e16';
    ctx.fillRect(sx - 3.2 * s, y1 - h1 * 0.68, 6.4 * s, h1 * 0.68);
    ctx.restore();
  }

  // Sweeping golden-ochre lower imperial eaves
  const r1y = baseY - plinthH - h1;
  if (inkFrac > 0.28) {
    ctx.save();
    ctx.fillStyle = kmRgbCss([['yellow_ochre', 0.46], ['hansa_yellow', 0.24], ['burnt_sienna', 0.12]], 0.96);
    ctx.beginPath();
    ctx.moveTo(sx - w1 * 0.72, r1y + 1.8 * s);
    ctx.quadraticCurveTo(sx - w1 * 0.25, r1y - 4.0 * s, sx - w2 * 0.42, r1y - 5.2 * s);
    ctx.lineTo(sx + w2 * 0.42, r1y - 5.2 * s);
    ctx.quadraticCurveTo(sx + w1 * 0.25, r1y - 4.0 * s, sx + w1 * 0.72, r1y + 1.8 * s);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  paintBrushStroke(ctx, [
    { x: sx - w1 * 0.78, y: r1y - 0.6 * s },
    { x: sx - w1 * 0.68, y: r1y + 1.8 * s },
    { x: sx + w1 * 0.68, y: r1y + 1.8 * s },
    { x: sx + w1 * 0.78, y: r1y - 0.6 * s },
  ], { width: 1.8 * s, color: 'rgba(30, 22, 16, 0.92)', drawFrac: inkFrac, looseness: looseness * 0.35, seed: seed + 12 });

  // Upper palace story + glowing golden-vermilion imperial roof
  const y2 = r1y - 4.6 * s;
  if (inkFrac > 0.42) {
    ctx.save();
    ctx.fillStyle = '#a82a1e';
    ctx.fillRect(sx - w2 * 0.42, y2 - h2, w2 * 0.84, h2);
    ctx.fillStyle = '#f4d168';
    ctx.fillRect(sx - 2.6 * s, y2 - h2 * 0.75, 5.2 * s, h2 * 0.50);
    ctx.restore();
  }

  const r2y = y2 - h2;
  const tipY = r2y - 9.5 * s;
  if (inkFrac > 0.48) {
    ctx.save();
    ctx.fillStyle = kmRgbCss([['yellow_ochre', 0.48], ['hansa_yellow', 0.28], ['alizarin_crimson', 0.10]], 0.96);
    ctx.beginPath();
    ctx.moveTo(sx - w2 * 0.78, r2y + 1.6 * s);
    ctx.quadraticCurveTo(sx - w2 * 0.22, r2y - 4.0 * s, sx - 2.5 * s, tipY);
    ctx.lineTo(sx + 2.5 * s, tipY);
    ctx.quadraticCurveTo(sx + w2 * 0.22, r2y - 4.0 * s, sx + w2 * 0.78, r2y + 1.6 * s);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  paintBrushStroke(ctx, [
    { x: sx - w2 * 0.84, y: r2y - 0.8 * s },
    { x: sx - w2 * 0.74, y: r2y + 1.6 * s },
    { x: sx - 2.5 * s, y: tipY },
    { x: sx + 2.5 * s, y: tipY },
    { x: sx + w2 * 0.74, y: r2y + 1.6 * s },
    { x: sx + w2 * 0.84, y: r2y - 0.8 * s },
  ], { width: 1.75 * s, color: 'rgba(26, 20, 14, 0.94)', drawFrac: inkFrac, looseness: looseness * 0.35, seed: seed + 16 });

  // Twin swaying vermilion court lanterns under the lower eaves!
  if (inkFrac > 0.75) {
    const sway = Math.sin(time * 2.8 + seed) * 1.1 * s;
    ctx.save();
    for (const side of [-1, 1]) {
      const lx = sx + side * w1 * 0.58 + sway * 0.4;
      const ly = r1y + 4.4 * s;
      ctx.fillStyle = '#cf2a1e';
      ctx.beginPath();
      ctx.ellipse(lx, ly, 1.9 * s, 2.5 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fce078';
      ctx.beginPath();
      ctx.arc(lx, ly, 0.8 * s, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

/**
 * Subtle warm terracotta-stone paved ward avenue linking adjacent Imperial City Hamlets
 * so a 6+ Hamlet cluster reads as one unified Chang'an-style walled capital!
 */
export function paintImperialCityAvenue(ctx, tileA, tileB, centerX, centerY, scale, { seed = 303 } = {}) {
  const s = scale / 44;
  const pA = hexToIso(tileA.q, tileA.r, scale);
  const pB = hexToIso(tileB.q, tileB.r, scale);
  const ax = centerX + pA.x;
  const ay = centerY + pA.y + 5 * s;
  const bx = centerX + pB.x;
  const by = centerY + pB.y + 5 * s;

  ctx.save();
  ctx.strokeStyle = 'rgba(154, 72, 42, 0.24)';
  ctx.lineWidth = 6.2 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(bx, by);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(246, 236, 212, 0.56)';
  ctx.lineWidth = 3.2 * s;
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(bx, by);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(72, 44, 30, 0.24)';
  ctx.lineWidth = 0.85 * s;
  ctx.setLineDash([2.5 * s, 3.5 * s]);
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(bx, by);
  ctx.stroke();
  ctx.restore();
}

/**
 * Continuous paved Imperial Highway / Silk Road (絲路) segment linking 7+ connected Roads!
 */
export function paintSilkRoadSegment(ctx, tileA, tileB, centerX, centerY, scale, { seed = 505 } = {}) {
  const s = scale / 44;
  const pA = hexToIso(tileA.q, tileA.r, scale);
  const pB = hexToIso(tileB.q, tileB.r, scale);
  const ax = centerX + pA.x;
  const ay = centerY + pA.y + 3 * s;
  const bx = centerX + pB.x;
  const by = centerY + pB.y + 3 * s;

  ctx.save();
  // Warm carved sandstone curb border
  ctx.strokeStyle = 'rgba(92, 66, 36, 0.42)';
  ctx.lineWidth = 7.4 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(bx, by);
  ctx.stroke();

  // Bright imperial ochre-sandstone flagstone causeway
  ctx.strokeStyle = 'rgba(244, 232, 200, 0.86)';
  ctx.lineWidth = 5.0 * s;
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(bx, by);
  ctx.stroke();

  // Delicate center courier carriage ruts
  ctx.strokeStyle = 'rgba(154, 112, 54, 0.45)';
  ctx.lineWidth = 1.0 * s;
  ctx.setLineDash([3.5 * s, 3.0 * s]);
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(bx, by);
  ctx.stroke();

  // Tiny vermilion milepost marker at midpoint
  const mx = (ax + bx) * 0.5;
  const my = (ay + by) * 0.5;
  ctx.setLineDash([]);
  ctx.fillStyle = '#a8261e';
  ctx.fillRect(mx + 3.4 * s, my - 3.6 * s, 1.8 * s, 3.8 * s);
  ctx.restore();
}

/**
 * Timber Silk Road Courier Post-Station (驛站 Yìzhàn) with fluttering golden caravan pennant!
 */
function paintSilkPostStation(ctx, sx, sy, s, inkFrac, looseness, time, seed) {
  if (inkFrac <= 0.22) return;
  const baseY = sy + 6 * s;
  const w = 18 * s;
  const h = 8.5 * s;

  ctx.save();
  ctx.globalAlpha = Math.min(1, (inkFrac - 0.18) / 0.5);
  // Open timber relay pavilion
  ctx.fillStyle = '#f4ebd4';
  ctx.fillRect(sx - w * 0.38, baseY - h, w * 0.76, h);
  ctx.fillStyle = '#6c4824';
  ctx.fillRect(sx - w * 0.42, baseY - h, 2.0 * s, h);
  ctx.fillRect(sx + w * 0.42 - 2.0 * s, baseY - h, 2.0 * s, h);

  // Sweeping warm-ochre courier roof
  const ry = baseY - h;
  ctx.fillStyle = kmRgbCss([['yellow_ochre', 0.44], ['burnt_sienna', 0.24]], 0.94);
  ctx.beginPath();
  ctx.moveTo(sx - w * 0.64, ry + 1.5 * s);
  ctx.quadraticCurveTo(sx - w * 0.18, ry - 3.2 * s, sx, ry - 6.8 * s);
  ctx.quadraticCurveTo(sx + w * 0.18, ry - 3.2 * s, sx + w * 0.64, ry + 1.5 * s);
  ctx.closePath();
  ctx.fill();

  // Tall courier banner pole + fluttering golden silk pennant!
  const poleX = sx + w * 0.54;
  ctx.strokeStyle = 'rgba(42, 30, 18, 0.92)';
  ctx.lineWidth = 1.3 * s;
  ctx.beginPath();
  ctx.moveTo(poleX, baseY);
  ctx.lineTo(poleX, ry - 11.5 * s);
  ctx.stroke();

  const flutter = Math.sin(time * 5.0 + seed) * 1.6 * s;
  ctx.strokeStyle = '#d49a1e';
  ctx.lineWidth = 2.4 * s;
  ctx.beginPath();
  ctx.moveTo(poleX, ry - 10.5 * s);
  ctx.quadraticCurveTo(poleX + 4.5 * s, ry - 9.0 * s + flutter * 0.5, poleX + 8.5 * s, ry - 7.5 * s + flutter);
  ctx.stroke();
  ctx.restore();

  paintBrushStroke(ctx, [
    { x: sx - w * 0.68, y: ry - 0.3 * s },
    { x: sx - w * 0.60, y: ry + 1.5 * s },
    { x: sx, y: ry - 6.8 * s },
    { x: sx + w * 0.60, y: ry + 1.5 * s },
    { x: sx + w * 0.68, y: ry - 0.3 * s },
  ], { width: 1.5 * s, color: 'rgba(28, 22, 16, 0.90)', drawFrac: inkFrac, looseness: looseness * 0.35, seed: seed + 9 });
}

/**
 * Slender Illustrated Frontier Beacon Watchtower (烽火台) with curling smoke when manned!
 */
function paintBeaconWatchtower(ctx, sx, sy, s, fortified, manned, inkFrac, looseness, time, seed) {
  const baseY = sy + 8 * s;
  const h = (fortified ? 30 : 23) * s;
  const botW = (fortified ? 15 : 13) * s;
  const topW = (fortified ? 11 : 9.5) * s;

  // Tapering stone masonry wash
  if (inkFrac > 0.2) {
    ctx.save();
    ctx.fillStyle = kmRgbCss([['paynes_grey', 0.36], ['yellow_ochre', 0.14]], 0.92);
    ctx.beginPath();
    ctx.moveTo(sx - botW * 0.5, baseY);
    ctx.lineTo(sx - topW * 0.5, baseY - h);
    ctx.lineTo(sx + topW * 0.5, baseY - h);
    ctx.lineTo(sx + botW * 0.5, baseY);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Crisp calligraphic tapering tower walls & stone courses
  paintBrushStroke(ctx, [
    { x: sx - botW * 0.5, y: baseY },
    { x: sx - topW * 0.5, y: baseY - h },
    { x: sx + topW * 0.5, y: baseY - h },
    { x: sx + botW * 0.5, y: baseY },
  ], { width: 1.5 * s, color: 'rgba(28, 24, 20, 0.88)', drawFrac: inkFrac, looseness: looseness * 0.5, seed: seed + 50 });

  // Overhanging timber parapet & battlements
  const deckY = baseY - h;
  paintBrushStroke(ctx, [
    { x: sx - topW * 0.78, y: deckY },
    { x: sx + topW * 0.78, y: deckY },
  ], { width: 3.2 * s, color: 'rgba(56, 38, 22, 0.92)', drawFrac: inkFrac, looseness: looseness * 0.4, seed: seed + 51 });

  if (fortified) {
    // Graceful pagoda watch-roof above the parapet
    const ry = deckY - 6 * s;
    paintBrushStroke(ctx, [
      { x: sx - topW * 0.95, y: ry + 1.5 * s },
      { x: sx, y: ry - 7 * s },
      { x: sx + topW * 0.95, y: ry + 1.5 * s },
    ], { width: 2.2 * s, color: 'rgba(28, 24, 20, 0.90)', drawFrac: inkFrac, looseness: looseness * 0.5, seed: seed + 52 });
  }

  // Beacon flame & delicate curling ink smoke wisp when manned!
  if (manned && inkFrac > 0.7) {
    const flameY = deckY - (fortified ? 15 : 4.5) * s;
    const flick = Math.sin(time * 7 + seed) * 1.2 * s;

    // Curling wolf-smoke (烽烟) brushstroke drifting upward!
    const smokePts = [];
    for (let i = 0; i <= 5; i++) {
      const u = i / 5;
      smokePts.push({
        x: sx + Math.sin(time * 2.2 + u * 4 + seed) * (2.5 + u * 4) * s + u * 6 * s,
        y: flameY - 3 * s - u * 16 * s,
      });
    }
    paintBrushStroke(ctx, smokePts, {
      width: 2.2 * s,
      color: 'rgba(64, 58, 54, 0.30)',
      taperStart: 0.35,
      taperEnd: 0.9,
      looseness: 0.4,
      seed: seed + 60,
    });

    // Warm vermilion-gold brazier flame
    ctx.save();
    ctx.fillStyle = '#d9481e';
    ctx.beginPath();
    ctx.arc(sx, flameY, 3.0 * s + flick * 0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f6c84c';
    ctx.beginPath();
    ctx.arc(sx, flameY - 0.6 * s, 1.5 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

/**
 * Paint a continuous crenellated Great Wall (長城) stone rampart segment draping
 * across two connected Great Wall Ridge hexes like a Song/Ming ink scroll!
 */
export function paintGreatWallSegment(ctx, tileA, tileB, centerX, centerY, scale, {
  looseness = 0.15,
  seed = 707,
} = {}) {
  const s = scale / 44;
  const pA = hexToIso(tileA.q, tileA.r, scale);
  const pB = hexToIso(tileB.q, tileB.r, scale);
  const ax = centerX + pA.x;
  const ay = centerY + pA.y + 3 * s;
  const bx = centerX + pB.x;
  const by = centerY + pB.y + 3 * s;

  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy);
  if (len < 4) return;

  // Detect steep/vertical (North-South) hex-to-hex segments where pure vertical extrusion collapses to a line!
  const isVertical = Math.abs(dx) < Math.abs(dy) * 0.42;
  if (isVertical) {
    // Draw a broad, substantial isometric N-S crenellated stone causeway with shaded east wall face!
    const topY = Math.min(ay, by) - 2.5 * s;
    const botY = Math.max(ay, by) - 2.5 * s;
    const topX = ay < by ? ax : bx;
    const botX = ay < by ? bx : ax;
    const halfW = 4.2 * s;
    const steps = 6;
    const leftPts = [];
    const rightPts = [];
    const midPts = [];
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      // Gentle S-curve hugging the mountain spine
      const sway = Math.sin(u * Math.PI) * 1.6 * s;
      const cx = topX + (botX - topX) * u + sway;
      const cy = topY + (botY - topY) * u;
      midPts.push({ x: cx, y: cy });
      leftPts.push({ x: cx - halfW, y: cy });
      rightPts.push({ x: cx + halfW, y: cy });
    }

    ctx.save();
    // Soft ink grounding shadow along the east (right) slope
    ctx.strokeStyle = 'rgba(34, 28, 24, 0.22)';
    ctx.lineWidth = 4.0 * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(rightPts[0].x + 1.8 * s, rightPts[0].y + 1.0 * s);
    for (let i = 1; i <= steps; i++) ctx.lineTo(rightPts[i].x + 1.8 * s, rightPts[i].y + 1.0 * s);
    ctx.stroke();

    // Main sunlit stone parapet walkway (left to right)
    ctx.fillStyle = kmRgbCss([['yellow_ochre', 0.20], ['paynes_grey', 0.20]], 0.96);
    ctx.beginPath();
    ctx.moveTo(leftPts[0].x, leftPts[0].y);
    for (let i = 1; i <= steps; i++) ctx.lineTo(leftPts[i].x, leftPts[i].y);
    for (let i = steps; i >= 0; i--) ctx.lineTo(rightPts[i].x, rightPts[i].y);
    ctx.closePath();
    ctx.fill();

    // Shaded eastern masonry batter wall along the right strip
    ctx.fillStyle = 'rgba(42, 36, 32, 0.20)';
    ctx.beginPath();
    ctx.moveTo(midPts[0].x + 0.6 * s, midPts[0].y);
    for (let i = 1; i <= steps; i++) ctx.lineTo(midPts[i].x + 0.6 * s, midPts[i].y);
    for (let i = steps; i >= 0; i--) ctx.lineTo(rightPts[i].x, rightPts[i].y);
    ctx.closePath();
    ctx.fill();

    // Subtle transverse stone flagstone steps & side merlon notches (no ladder bars!)
    const segSpan = botY - topY;
    const notchCount = Math.max(3, Math.floor(segSpan / (7.5 * s)));
    ctx.strokeStyle = 'rgba(48, 40, 32, 0.34)';
    ctx.lineWidth = 0.85 * s;
    for (let i = 1; i < notchCount; i++) {
      const u = i / notchCount;
      const sway = Math.sin(u * Math.PI) * 1.6 * s;
      const cx = topX + (botX - topX) * u + sway;
      const cy = topY + segSpan * u;
      ctx.beginPath();
      ctx.moveTo(cx - halfW + 1.2 * s, cy);
      ctx.lineTo(cx + halfW - 1.2 * s, cy);
      ctx.stroke();
    }

    // Crisp outer battlement merlon nubs along both stone rims
    ctx.fillStyle = '#ece2cc';
    ctx.strokeStyle = 'rgba(26, 20, 16, 0.88)';
    ctx.lineWidth = 0.95 * s;
    for (let i = 0; i < notchCount; i++) {
      const u = (i + 0.5) / notchCount;
      const sway = Math.sin(u * Math.PI) * 1.6 * s;
      const cx = topX + (botX - topX) * u + sway;
      const cy = topY + segSpan * u;
      ctx.fillRect(cx - halfW - 0.9 * s, cy - 1.6 * s, 2.0 * s, 3.2 * s);
      ctx.strokeRect(cx - halfW - 0.9 * s, cy - 1.6 * s, 2.0 * s, 3.2 * s);
      ctx.fillRect(cx + halfW - 1.1 * s, cy - 1.6 * s, 2.0 * s, 3.2 * s);
      ctx.strokeRect(cx + halfW - 1.1 * s, cy - 1.6 * s, 2.0 * s, 3.2 * s);
    }
    ctx.restore();

    paintBrushStroke(ctx, leftPts, {
      width: 1.55 * s,
      color: 'rgba(24, 20, 18, 0.90)',
      looseness: looseness * 0.35,
      seed: seed + 1,
    });
    paintBrushStroke(ctx, rightPts, {
      width: 1.65 * s,
      color: 'rgba(24, 20, 18, 0.88)',
      looseness: looseness * 0.35,
      seed: seed + 2,
    });
    return;
  }

  // Gentle upward mountain-saddle arch along horizontal & diagonal ramparts
  const mx = (ax + bx) * 0.5;
  const my = (ay + by) * 0.5 - 5.0 * s;
  const wallH = 7.8 * s;

  const evalCurve = (u) => {
    const inv = 1 - u;
    return {
      x: inv * inv * ax + 2 * inv * u * mx + u * u * bx,
      y: inv * inv * ay + 2 * inv * u * my + u * u * by,
    };
  };

  const steps = 8;
  const botPts = [];
  const topPts = [];
  for (let i = 0; i <= steps; i++) {
    const pt = evalCurve(i / steps);
    botPts.push(pt);
    topPts.push({ x: pt.x, y: pt.y - wallH });
  }

  // 1. Soft ink grounding shadow under the stone rampart base
  ctx.save();
  ctx.strokeStyle = 'rgba(34, 28, 24, 0.22)';
  ctx.lineWidth = 5.5 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(ax, ay + 1.8 * s);
  ctx.quadraticCurveTo(mx, my + 1.8 * s, bx, by + 1.8 * s);
  ctx.stroke();

  // 2. Warm weathered limestone & ash-ochre masonry body
  ctx.fillStyle = kmRgbCss([['yellow_ochre', 0.20], ['paynes_grey', 0.22]], 0.96);
  ctx.beginPath();
  ctx.moveTo(botPts[0].x, botPts[0].y);
  for (let i = 1; i <= steps; i++) ctx.lineTo(botPts[i].x, botPts[i].y);
  for (let i = steps; i >= 0; i--) ctx.lineTo(topPts[i].x, topPts[i].y);
  ctx.closePath();
  ctx.fill();

  // Subtle shaded lower masonry course for dimensional solidity
  ctx.fillStyle = 'rgba(42, 36, 32, 0.16)';
  ctx.beginPath();
  ctx.moveTo(botPts[0].x, botPts[0].y);
  for (let i = 1; i <= steps; i++) ctx.lineTo(botPts[i].x, botPts[i].y);
  for (let i = steps; i >= 0; i--) ctx.lineTo(botPts[i].x, botPts[i].y - wallH * 0.42);
  ctx.closePath();
  ctx.fill();

  // 3. Crenellated battlements (merlons) along the top parapet crest!
  const merlonCount = Math.max(4, Math.floor(len / (6.8 * s)));
  const mw = Math.max(2.4 * s, (len / merlonCount) * 0.46);
  const mh = 2.8 * s;
  ctx.fillStyle = '#e8dec8';
  ctx.strokeStyle = 'rgba(28, 22, 18, 0.88)';
  ctx.lineWidth = 1.05 * s;
  for (let i = 0; i < merlonCount; i++) {
    const u = (i + 0.5) / merlonCount;
    const pt = evalCurve(u);
    ctx.fillRect(pt.x - mw * 0.5, pt.y - wallH - mh, mw, mh);
    ctx.strokeRect(pt.x - mw * 0.5, pt.y - wallH - mh, mw, mh);
  }

  // Subtle vertical masonry ashlar seam ticks along the wall face
  ctx.strokeStyle = 'rgba(48, 40, 32, 0.34)';
  ctx.lineWidth = 0.8 * s;
  for (let i = 1; i < merlonCount; i++) {
    const pt = evalCurve(i / merlonCount);
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y - wallH * 0.85);
    ctx.lineTo(pt.x, pt.y - wallH * 0.15);
    ctx.stroke();
  }
  ctx.restore();

  // 4. Crisp hand-brushed calligraphic parapet rim & foundation outline
  paintBrushStroke(ctx, topPts, {
    width: 1.5 * s,
    color: 'rgba(24, 20, 18, 0.90)',
    looseness: looseness * 0.35,
    seed: seed + 1,
  });
  paintBrushStroke(ctx, botPts, {
    width: 1.65 * s,
    color: 'rgba(26, 22, 18, 0.86)',
    looseness: looseness * 0.4,
    seed: seed + 2,
  });
}

/**
 * Fortified Great Wall Pass Gate (關門 Guānmén): Road passing through Ridges / The Great Wall!
 * Heavy arched limestone passway allowing friendly workers & armies through while barring wraiths.
 */
function paintGreatWallGate(ctx, sx, sy, s, isGreatWall, inkFrac, looseness, time, seed) {
  if (inkFrac <= 0.2) return;
  const baseY = sy + 7.5 * s;
  const w = (isGreatWall ? 25 : 21) * s;
  const h = (isGreatWall ? 14.5 : 12.5) * s;

  ctx.save();
  ctx.globalAlpha = Math.min(1, (inkFrac - 0.15) / 0.5);
  // Broad stone gate piers flanking the open pass arch
  ctx.fillStyle = kmRgbCss([['yellow_ochre', 0.22], ['paynes_grey', 0.25]], 0.96);
  ctx.fillRect(sx - w * 0.5, baseY - h, w, h);

  // Open sandstone pass arch tunnel (warm glowing path inside so it reads immediately as a doorway!)
  ctx.fillStyle = '#382a20';
  ctx.beginPath();
  ctx.arc(sx, baseY - 4.8 * s, 5.2 * s, Math.PI, 0);
  ctx.lineTo(sx + 5.2 * s, baseY);
  ctx.lineTo(sx - 5.2 * s, baseY);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#d8c296';
  ctx.beginPath();
  ctx.arc(sx, baseY - 4.0 * s, 3.6 * s, Math.PI, 0);
  ctx.lineTo(sx + 3.6 * s, baseY);
  ctx.lineTo(sx - 3.6 * s, baseY);
  ctx.closePath();
  ctx.fill();

  // Vermilion pass plaque ("關") above the arch + parapet merlons
  ctx.fillStyle = '#a8261e';
  ctx.fillRect(sx - 3.8 * s, baseY - h + 1.8 * s, 7.6 * s, 3.4 * s);

  const deckY = baseY - h;
  ctx.fillStyle = '#eee5d0';
  ctx.strokeStyle = 'rgba(26, 20, 16, 0.88)';
  ctx.lineWidth = 0.95 * s;
  for (let i = -2; i <= 2; i++) {
    ctx.fillRect(sx + i * 4.4 * s - 1.5 * s, deckY - 2.6 * s, 3.0 * s, 2.6 * s);
    ctx.strokeRect(sx + i * 4.4 * s - 1.5 * s, deckY - 2.6 * s, 3.0 * s, 2.6 * s);
  }

  // Sweeping pass gatehouse eaves atop the gate
  if (isGreatWall) {
    const ry = deckY - 7.0 * s;
    ctx.fillStyle = '#a82a1e';
    ctx.fillRect(sx - 6.5 * s, deckY - 7.0 * s, 13.0 * s, 4.6 * s);
    ctx.fillStyle = kmRgbCss([['paynes_grey', 0.62], ['alizarin_crimson', 0.16]], 0.95);
    ctx.beginPath();
    ctx.moveTo(sx - 13.2 * s, ry + 1.8 * s);
    ctx.quadraticCurveTo(sx - 4 * s, ry - 3 * s, sx, ry - 6.8 * s);
    ctx.quadraticCurveTo(sx + 4 * s, ry - 3 * s, sx + 13.2 * s, ry + 1.8 * s);
    ctx.closePath();
    ctx.fill();
    // Fluttering vermilion pass banner on the right corner
    const flutter = Math.sin(time * 5.2 + seed) * 1.4 * s;
    ctx.strokeStyle = '#b8241c';
    ctx.lineWidth = 1.8 * s;
    ctx.beginPath();
    ctx.moveTo(sx + 10.5 * s, ry + 1.5 * s);
    ctx.quadraticCurveTo(sx + 13 * s, ry + 4 * s, sx + 11.5 * s + flutter, ry + 7.5 * s);
    ctx.stroke();
  }
  ctx.restore();

  paintBrushStroke(ctx, [
    { x: sx - w * 0.5, y: baseY },
    { x: sx - w * 0.5, y: baseY - h },
    { x: sx + w * 0.5, y: baseY - h },
    { x: sx + w * 0.5, y: baseY },
  ], { width: 1.55 * s, color: 'rgba(26, 20, 16, 0.92)', drawFrac: inkFrac, looseness: looseness * 0.35, seed: seed + 14 });
}

/**
 * Compact square crenellated parapet turret capping non-watchtower Great Wall bends & ridges.
 */
function paintGreatWallTurret(ctx, sx, sy, s, inkFrac, looseness, seed) {
  if (inkFrac <= 0.18) return;
  const w = 13.5 * s;
  const h = 11.0 * s;
  const baseY = sy + 4.5 * s;

  ctx.save();
  ctx.globalAlpha = Math.min(1, (inkFrac - 0.15) / 0.5);
  ctx.fillStyle = kmRgbCss([['yellow_ochre', 0.22], ['paynes_grey', 0.24]], 0.96);
  ctx.fillRect(sx - w * 0.5, baseY - h, w, h);
  ctx.fillStyle = 'rgba(42, 36, 32, 0.18)';
  ctx.fillRect(sx - w * 0.5, baseY - h * 0.38, w, h * 0.38);

  // Three crisp merlons crowning the turret
  const mw = 3.0 * s;
  const mh = 2.6 * s;
  ctx.fillStyle = '#ece2cc';
  ctx.strokeStyle = 'rgba(26, 20, 16, 0.88)';
  ctx.lineWidth = 1.0 * s;
  for (let i = -1; i <= 1; i++) {
    const mx = sx + i * 4.4 * s - mw * 0.5;
    ctx.fillRect(mx, baseY - h - mh, mw, mh);
    ctx.strokeRect(mx, baseY - h - mh, mw, mh);
  }
  ctx.restore();

  paintBrushStroke(ctx, [
    { x: sx - w * 0.5, y: baseY },
    { x: sx - w * 0.5, y: baseY - h },
    { x: sx + w * 0.5, y: baseY - h },
    { x: sx + w * 0.5, y: baseY },
  ], { width: 1.45 * s, color: 'rgba(26, 22, 18, 0.90)', drawFrac: inkFrac, looseness: looseness * 0.35, seed: seed + 11 });
}

/**
 * Grand Gatehouse Bastion (關樓 Guānlóu): Watchtower embedded in The Great Wall!
 * Wider stepped stone masonry bastion, arched frontier gate, vermilion-trimmed twin eaves,
 * and twin signal braziers when manned.
 */
function paintGreatWallBastion(ctx, sx, sy, s, manned, inkFrac, looseness, time, seed) {
  const baseY = sy + 9 * s;
  const botW = 24 * s;
  const midW = 19 * s;
  const h1 = 16 * s;
  const h2 = 11 * s;

  // 1. Broad tapered Great Wall gatehouse masonry plinth + dark arched pass gate
  if (inkFrac > 0.18) {
    ctx.save();
    ctx.fillStyle = kmRgbCss([['yellow_ochre', 0.22], ['paynes_grey', 0.26]], 0.96);
    ctx.beginPath();
    ctx.moveTo(sx - botW * 0.5, baseY);
    ctx.lineTo(sx - midW * 0.5, baseY - h1);
    ctx.lineTo(sx + midW * 0.5, baseY - h1);
    ctx.lineTo(sx + botW * 0.5, baseY);
    ctx.closePath();
    ctx.fill();

    // Dark arched stone pass tunnel
    ctx.fillStyle = '#241c1a';
    ctx.beginPath();
    ctx.arc(sx, baseY - 3.8 * s, 3.6 * s, Math.PI, 0);
    ctx.lineTo(sx + 3.6 * s, baseY);
    ctx.lineTo(sx - 3.6 * s, baseY);
    ctx.closePath();
    ctx.fill();

    // Crenellated stone gallery merlons at deck height
    const deckY = baseY - h1;
    ctx.fillStyle = '#eee5d0';
    ctx.strokeStyle = 'rgba(26, 20, 16, 0.86)';
    ctx.lineWidth = 0.95 * s;
    for (let i = -2; i <= 2; i++) {
      ctx.fillRect(sx + i * 4.2 * s - 1.5 * s, deckY - 2.6 * s, 3.0 * s, 2.6 * s);
      ctx.strokeRect(sx + i * 4.2 * s - 1.5 * s, deckY - 2.6 * s, 3.0 * s, 2.6 * s);
    }

    // Upper vermilion-pillared watch pavilion atop the bastion
    const pavY = deckY - 2.5 * s;
    ctx.fillStyle = '#a42a1e';
    ctx.fillRect(sx - 7.0 * s, pavY - h2, 14.0 * s, h2);
    ctx.fillStyle = '#f5ecd9';
    ctx.fillRect(sx - 4.8 * s, pavY - h2 * 0.85, 9.6 * s, h2 * 0.65);
    ctx.restore();
  }

  paintBrushStroke(ctx, [
    { x: sx - botW * 0.5, y: baseY },
    { x: sx - midW * 0.5, y: baseY - h1 },
    { x: sx + midW * 0.5, y: baseY - h1 },
    { x: sx + botW * 0.5, y: baseY },
  ], { width: 1.6 * s, color: 'rgba(24, 20, 18, 0.92)', drawFrac: inkFrac, looseness: looseness * 0.4, seed: seed + 50 });

  // 2. Sweeping imperial dark-slate & vermilion curved gatehouse roof
  const ry = baseY - h1 - 2.5 * s - h2;
  const tipY = ry - 8.5 * s;
  if (inkFrac > 0.35) {
    ctx.save();
    ctx.fillStyle = kmRgbCss([['paynes_grey', 0.65], ['alizarin_crimson', 0.16]], 0.95);
    ctx.beginPath();
    ctx.moveTo(sx - 13.5 * s, ry + 2.0 * s);
    ctx.quadraticCurveTo(sx - 5.5 * s, ry - 3.5 * s, sx - 3.2 * s, tipY);
    ctx.lineTo(sx + 3.2 * s, tipY);
    ctx.quadraticCurveTo(sx + 5.5 * s, ry - 3.5 * s, sx + 13.5 * s, ry + 2.0 * s);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  paintBrushStroke(ctx, [
    { x: sx - 14.8 * s, y: ry - 0.5 * s },
    { x: sx - 12.8 * s, y: ry + 2.0 * s },
    { x: sx - 3.2 * s, y: tipY },
    { x: sx + 3.2 * s, y: tipY },
    { x: sx + 12.8 * s, y: ry + 2.0 * s },
    { x: sx + 14.8 * s, y: ry - 0.5 * s },
  ], { width: 1.85 * s, color: 'rgba(22, 18, 16, 0.94)', drawFrac: inkFrac, looseness: looseness * 0.4, seed: seed + 54 });

  // 3. Twin flaming signal braziers + wolf-smoke when manned!
  if (manned && inkFrac > 0.7) {
    const flameY = baseY - h1 - 4.5 * s;
    for (const side of [-1, 1]) {
      const fx = sx + side * 10.5 * s;
      const flick = Math.sin(time * 7.5 + seed + side) * 1.1 * s;
      const smokePts = [];
      for (let i = 0; i <= 4; i++) {
        const u = i / 4;
        smokePts.push({
          x: fx + Math.sin(time * 2.4 + u * 4 + seed + side) * (2 + u * 3.5) * s + u * 5 * s,
          y: flameY - 3 * s - u * 15 * s,
        });
      }
      paintBrushStroke(ctx, smokePts, {
        width: 2.0 * s,
        color: 'rgba(64, 58, 54, 0.28)',
        taperStart: 0.35,
        taperEnd: 0.9,
        looseness: 0.4,
        seed: seed + 62 + side,
      });
      ctx.save();
      ctx.fillStyle = '#d9481e';
      ctx.beginPath();
      ctx.arc(fx, flameY, 2.7 * s + flick * 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f6c84c';
      ctx.beginPath();
      ctx.arc(fx, flameY - 0.5 * s, 1.3 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}

/**
 * Illustrated Ancient Imperial Stele (古碑) & Overgrown Frontier Ruin Paifang Gate (古牌坊)
 * Drawn in delicate gongbi ink-and-wash matching the scroll's curved eaves & shan-shui brushwork.
 */
export function paintLandmark(ctx, kind, q, r, centerX, centerY, scale, {
  time = 0,
  looseness = 0.15,
  color = '#1e8c62',
  sizeMult = 1.0,
} = {}) {
  const c = hexToIso(q, r, scale);
  const sx = centerX + c.x;
  const sy = centerY + c.y;
  const s = (scale / 44) * sizeMult;
  const seed = Math.abs(q * 31 + r * 97) + 17;

  if (kind === 'stele') {
    // ANCIENT WITHERED CHINESE SCROLL TREE (古樹 — Li Cheng / Guo Xi crab-claw pine & scholar rock!)
    // 1. Airy mossy ochre-jade ground wash beneath the gnarled roots
    paintWatercolorWash(ctx, sx, sy + 3 * s, scale * 0.68, scale * ISO_Y_SQUASH * 0.56, [
      ['yellow_ochre', 0.15],
      ['viridian', 0.10],
    ], { alpha: 0.48, seed, looseness, tideLine: false });

    // 2. Low weathered scholar's rock (太湖石) nestled beside the roots
    ctx.save();
    ctx.fillStyle = kmRgbCss([['paynes_grey', 0.26], ['yellow_ochre', 0.14]], 0.90);
    ctx.beginPath();
    ctx.moveTo(sx - 13 * s, sy + 4 * s);
    ctx.quadraticCurveTo(sx - 12 * s, sy - 3 * s, sx - 6 * s, sy - 4 * s);
    ctx.quadraticCurveTo(sx - 2 * s, sy - 2 * s, sx - 1 * s, sy + 4 * s);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    paintBrushStroke(ctx, [
      { x: sx - 13 * s, y: sy + 4 * s },
      { x: sx - 11.5 * s, y: sy - 2 * s },
      { x: sx - 6 * s, y: sy - 4 * s },
      { x: sx - 1.5 * s, y: sy + 3.5 * s },
    ], { width: 1.15 * s, color: 'rgba(42, 36, 30, 0.80)', looseness: looseness + 0.1, seed: seed + 1 });

    // 3. Exposed gnarled roots gripping the earth
    for (const [rx, ry, sd] of [[-7, 5.5, 2], [4, 6, 3], [10, 4, 4]]) {
      paintBrushStroke(ctx, [
        { x: sx + 1 * s, y: sy + 1 * s },
        { x: sx + rx * 0.6 * s, y: sy + (ry * 0.6) * s },
        { x: sx + rx * s, y: sy + ry * s },
      ], { width: 1.9 * s, color: 'rgba(46, 34, 24, 0.88)', taperStart: 0.9, taperEnd: 0.15, looseness: looseness + 0.12, seed: seed + sd });
    }

    // 4. Sweeping, bent, weathered calligraphic trunk (leans gracefully left, then twists up-right!)
    const trunkPts = [
      { x: sx + 1 * s, y: sy + 2.5 * s },
      { x: sx - 3.5 * s, y: sy - 6 * s },
      { x: sx - 1.5 * s, y: sy - 14 * s },
      { x: sx + 4.5 * s, y: sy - 21 * s },
      { x: sx + 9.5 * s, y: sy - 24 * s },
    ];
    paintBrushStroke(ctx, trunkPts, {
      width: 4.2 * s,
      color: 'rgba(38, 28, 20, 0.94)',
      taperStart: 1.0,
      taperEnd: 0.25,
      looseness: looseness + 0.18,
      bristles: 2,
      seed: seed + 5,
    });

    // 5. Classic Song-dynasty angular "crab-claw" (蟹爪) withered boughs stretching asymmetrically!
    // Left overhanging weathered bough (sweeps wide out over the scholar rock)
    paintBrushStroke(ctx, [
      { x: sx - 2.2 * s, y: sy - 11.5 * s },
      { x: sx - 10 * s, y: sy - 14.5 * s },
      { x: sx - 16.5 * s, y: sy - 12.2 * s },
      { x: sx - 20.5 * s, y: sy - 15.0 * s },
    ], { width: 2.2 * s, color: 'rgba(40, 30, 22, 0.90)', taperStart: 0.9, taperEnd: 0.12, looseness: looseness + 0.15, seed: seed + 6 });
    // Bare gnarled deadwood twig reaching upward-left
    paintBrushStroke(ctx, [
      { x: sx - 10 * s, y: sy - 14.5 * s },
      { x: sx - 13 * s, y: sy - 20.5 * s },
      { x: sx - 16 * s, y: sy - 22.8 * s },
    ], { width: 1.3 * s, color: 'rgba(48, 38, 28, 0.84)', taperStart: 0.8, taperEnd: 0.1, looseness: looseness + 0.2, seed: seed + 7 });

    // Right sweeping upper bough + withered forked tip
    paintBrushStroke(ctx, [
      { x: sx + 3.2 * s, y: sy - 19 * s },
      { x: sx + 12.5 * s, y: sy - 18.5 * s },
      { x: sx + 18.5 * s, y: sy - 21.5 * s },
    ], { width: 1.9 * s, color: 'rgba(40, 30, 22, 0.88)', taperStart: 0.88, taperEnd: 0.12, looseness: looseness + 0.16, seed: seed + 8 });
    paintBrushStroke(ctx, [
      { x: sx + 9.5 * s, y: sy - 24 * s },
      { x: sx + 6.5 * s, y: sy - 29 * s },
      { x: sx + 10.5 * s, y: sy - 31.5 * s },
    ], { width: 1.25 * s, color: 'rgba(48, 38, 28, 0.82)', taperStart: 0.8, taperEnd: 0.1, looseness: looseness + 0.18, seed: seed + 9 });

    // 6. Sparse, airy ancient pine-needle clusters (leaving weathered bare twigs visible!)
    const tufts = [
      [-18.5, -15.5, 5.2, 2.8],
      [-12.0, -16.8, 4.4, 2.5],
      [16.5,  -22.2, 5.4, 2.8],
      [9.5,   -25.2, 4.6, 2.6],
      [11.5,  -31.0, 3.8, 2.2],
    ];
    for (let i = 0; i < tufts.length; i++) {
      const [tx, ty, rx, ry] = tufts[i];
      paintWatercolorWash(ctx, sx + tx * s, sy + ty * s, rx * s, ry * s, [
        ['viridian', 0.26],
        ['paynes_grey', 0.18],
      ], { alpha: 0.66, seed: seed + 20 + i, looseness, tideLine: false });
      // Tiny ink pine-needle strokes (dianye) over wash
      ctx.save();
      ctx.strokeStyle = 'rgba(28, 44, 34, 0.68)';
      ctx.lineWidth = 0.85 * s;
      for (let k = -2; k <= 2; k++) {
        ctx.beginPath();
        ctx.moveTo(sx + tx * s, sy + (ty + 0.8) * s);
        ctx.lineTo(sx + (tx + k * 1.9) * s, sy + (ty - 1.8 - (2 - Math.abs(k)) * 0.5) * s);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 7. Delicate hanging jade talisman swaying gently from the overhanging left bough!
    const sway = Math.sin(time * 2.5 + q + r) * 2.0 * s;
    const cordX = sx - 13.5 * s;
    const cordY = sy - 13.2 * s;
    const charmX = cordX + sway;
    const charmY = cordY + 6.8 * s;

    ctx.save();
    ctx.strokeStyle = 'rgba(66, 52, 38, 0.72)';
    ctx.lineWidth = 0.8 * s;
    ctx.beginPath();
    ctx.moveTo(cordX, cordY);
    ctx.lineTo(charmX, charmY);
    ctx.stroke();

    // Soft pulsing jade aura around the hanging charm
    const pulse = 0.55 + 0.45 * Math.sin(time * 2.4 + q);
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.34 * pulse;
    ctx.lineWidth = 1.1 * s;
    ctx.beginPath();
    ctx.arc(charmX, charmY + 1.5 * s, (4.2 + pulse * 1.8) * s, 0, Math.PI * 2);
    ctx.stroke();

    // Small circular jade bi-disc charm
    ctx.globalAlpha = 0.92;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(charmX, charmY + 1.5 * s, 2.3 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f3ece0';
    ctx.beginPath();
    ctx.arc(charmX, charmY + 1.5 * s, 0.75 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else {
    // OVERGROWN ANCIENT FRONTIER RUIN PAIFANG ARCHWAY (古牌坊)
    // 1. Soft weathered earth & moss wash + scattered fallen masonry stones
    paintWatercolorWash(ctx, sx, sy + 3 * s, scale * 0.68, scale * ISO_Y_SQUASH * 0.58, [
      ['yellow_ochre', 0.16],
      ['burnt_sienna', 0.10],
      ['viridian', 0.08],
    ], { alpha: 0.50, seed: seed + 20, looseness, tideLine: false });

    // Fallen carved stone blocks & grass tufts beside the ruined archway
    for (const [fx, fy, fw, fh] of [[-13, 5, 5.5, 2.8], [13, 3, 4.8, 2.4], [9, 6.5, 3.6, 2.0]]) {
      ctx.save();
      ctx.fillStyle = kmRgbCss([['paynes_grey', 0.28], ['yellow_ochre', 0.14]], 0.88);
      ctx.strokeStyle = 'rgba(42, 34, 26, 0.72)';
      ctx.lineWidth = 0.85 * s;
      ctx.fillRect(sx + fx * s, sy + fy * s, fw * s, fh * s);
      ctx.strokeRect(sx + fx * s, sy + fy * s, fw * s, fh * s);
      ctx.restore();
    }

    // 2. Stepped stone bases + two slender weathered stone pillars (right pillar subtly leaning!)
    const baseL = { x: sx - 8.5 * s, y: sy + 3 * s };
    const topL  = { x: sx - 8.2 * s, y: sy - 14.5 * s };
    const baseR = { x: sx + 8.5 * s, y: sy + 3 * s };
    const topR  = { x: sx + 9.2 * s, y: sy - 13.5 * s };

    for (const [b, t, sd] of [[baseL, topL, 31], [baseR, topR, 32]]) {
      paintBrushStroke(ctx, [b, t], {
        width: 2.8 * s,
        color: 'rgba(54, 46, 38, 0.90)',
        taperStart: 0.95,
        taperEnd: 0.82,
        looseness: looseness * 0.5,
        seed: seed + sd,
      });
      // Stepped stone drum footing
      ctx.save();
      ctx.fillStyle = kmRgbCss([['paynes_grey', 0.30]], 0.92);
      ctx.fillRect(b.x - 2.6 * s, b.y - 1.5 * s, 5.2 * s, 3.0 * s);
      ctx.restore();
    }

    // Horizontal stone transom beam & weathered wooden plaque
    paintBrushStroke(ctx, [
      { x: topL.x - 3 * s, y: topL.y + 3.2 * s },
      { x: topR.x + 2 * s, y: topR.y + 3.0 * s },
    ], { width: 2.1 * s, color: 'rgba(58, 46, 34, 0.88)', looseness: looseness * 0.4, seed: seed + 33 });

    // 3. Swept curved Chinese pagoda archway roof (left eave intact & upturned, right eave chipped/weathered!)
    const ridgeY = sy - 19.5 * s;
    ctx.save();
    ctx.fillStyle = kmRgbCss([['paynes_grey', 0.44], ['burnt_sienna', 0.14]], 0.90);
    ctx.beginPath();
    ctx.moveTo(sx - 15 * s, sy - 14.5 * s);
    ctx.quadraticCurveTo(sx - 7 * s, sy - 16 * s, sx - 1 * s, ridgeY);
    ctx.lineTo(sx + 6.5 * s, ridgeY + 1.2 * s);
    ctx.quadraticCurveTo(sx + 10.5 * s, sy - 15 * s, sx + 12.5 * s, sy - 13.2 * s);
    ctx.lineTo(sx + 10.5 * s, sy - 11.8 * s);
    ctx.lineTo(sx - 12.5 * s, sy - 12.5 * s);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Crisp upturned roof eave silhouette + moss touch on the broken right corner
    paintBrushStroke(ctx, [
      { x: sx - 15.8 * s, y: sy - 15.8 * s },
      { x: sx - 13.5 * s, y: sy - 13.6 * s },
      { x: sx - 1.0 * s, y: ridgeY },
      { x: sx + 7.2 * s, y: ridgeY + 1.4 * s },
      { x: sx + 12.8 * s, y: sy - 13.0 * s },
    ], { width: 1.55 * s, color: 'rgba(28, 24, 20, 0.90)', looseness: looseness * 0.45, seed: seed + 34 });

    paintWatercolorWash(ctx, sx + 7.5 * s, sy - 15.5 * s, 4.5 * s, 2.8 * s, [
      ['viridian', 0.28],
      ['hansa_yellow', 0.14],
    ], { alpha: 0.65, seed: seed + 35, looseness, tideLine: false });

    // 4. Fluttering vermilion silk seal ribbon hanging beneath the central lintel!
    const sway = Math.sin(time * 3.1 + q + r) * 2.4 * s;
    const sway2 = Math.sin(time * 3.1 + q + r - 1.1) * 3.8 * s;
    paintBrushStroke(ctx, [
      { x: sx, y: sy - 11.5 * s },
      { x: sx + sway * 0.5, y: sy - 6.8 * s },
      { x: sx + sway2, y: sy - 2.0 * s },
    ], {
      width: 2.1 * s,
      color: 'rgba(176, 36, 26, 0.90)',
      taperStart: 0.85,
      taperEnd: 0.25,
      looseness: looseness + 0.12,
      seed: seed + 36,
    });
  }
}

/**
 * Delicate surveyor's blueprint outline for unbuilt land hexes (fades away as builder paints the tile up!)
 */
export function paintHexBlueprint(ctx, q, r, centerX, centerY, scale, progress = 0) {
  const alpha = Math.max(0, 1 - progress * 1.15);
  if (alpha <= 0.02) return;
  const c = hexToIso(q, r, scale);
  const sx = centerX + c.x;
  const sy = centerY + c.y;
  const s = scale / 44;

  ctx.save();
  ctx.strokeStyle = `rgba(116, 86, 54, ${(0.50 * alpha).toFixed(3)})`;
  ctx.lineWidth = 1.15 * s;
  ctx.setLineDash([4.5 * s, 3.5 * s]);
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    const vx = sx + Math.cos(a) * scale * 0.92;
    const vy = sy + Math.sin(a) * scale * ISO_Y_SQUASH * 0.92;
    if (i === 0) ctx.moveTo(vx, vy);
    else ctx.lineTo(vx, vy);
  }
  ctx.closePath();
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

/**
 * Revealed Underground Jade, Iron, or Star-Iron Vein Seam shimmering delicately through the Xuan paper!
 */
export function paintJadeVeinMarker(ctx, q, r, centerX, centerY, scale, time = 0, kind = 'jade') {
  const c = hexToIso(q, r, scale);
  const sx = centerX + c.x;
  const sy = centerY + c.y;
  const s = scale / 44;
  const pulse = 0.65 + 0.35 * Math.sin(time * 2.8 + q + r);
  const isStar = kind === 'star_iron';
  const isIron = kind === 'iron' || kind === 'cinnabar';

  ctx.save();
  ctx.strokeStyle = isStar
    ? `rgba(46, 78, 152, ${(0.52 * pulse).toFixed(2)})`
    : isIron
      ? `rgba(118, 76, 38, ${(0.48 * pulse).toFixed(2)})`
      : `rgba(26, 132, 92, ${(0.45 * pulse).toFixed(2)})`;
  ctx.lineWidth = (isStar ? 1.6 : 1.4) * s;
  ctx.setLineDash([4 * s, 3 * s]);
  ctx.beginPath();
  ctx.ellipse(sx, sy, 22 * s, 22 * s * ISO_Y_SQUASH, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Delicate faceted mineral crystal cluster at corner
  const cx = sx + 13 * s;
  const cy = sy - 7 * s;
  ctx.fillStyle = isStar ? '#2d4c96' : isIron ? '#7c5330' : '#1e8c62';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 8 * s);
  ctx.lineTo(cx + 4 * s, cy - 2 * s);
  ctx.lineTo(cx + 2 * s, cy + 3 * s);
  ctx.lineTo(cx - 3 * s, cy + 2 * s);
  ctx.lineTo(cx - 4 * s, cy - 3 * s);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = isStar ? 'rgba(246, 208, 92, 0.90)' : 'rgba(248, 245, 232, 0.72)';
  ctx.lineWidth = (isStar ? 1.15 : 0.9) * s;
  ctx.stroke();
  ctx.restore();
}

/**
 * Razed / Charred Frontier Hex Plot (soft ashy sumi wash + scorched brush slashes + optional Priority Rebuild ring)
 */
export function paintRazedHex(ctx, q, r, centerX, centerY, scale, {
  priority = false,
  time = 0,
  looseness = 0.20,
} = {}) {
  const c = hexToIso(q, r, scale);
  const sx = centerX + c.x;
  const sy = centerY + c.y;
  const s = scale / 44;
  const seed = Math.abs(q * 613 + r * 997) + 41;

  paintWatercolorWash(ctx, sx, sy, scale * 0.95, scale * ISO_Y_SQUASH * 0.95, [
    ['paynes_grey', 0.36],
    ['burnt_sienna', 0.14],
  ], { alpha: 0.62, seed, looseness: looseness + 0.15 });

  // Charred timber / rubble brush strokes
  paintBrushStroke(ctx, [
    { x: sx - 13 * s, y: sy - 5 * s },
    { x: sx + 11 * s, y: sy + 6 * s },
  ], { width: 2.0 * s, color: 'rgba(26, 20, 18, 0.76)', looseness: looseness + 0.25, seed: seed + 1 });
  paintBrushStroke(ctx, [
    { x: sx - 10 * s, y: sy + 6 * s },
    { x: sx + 12 * s, y: sy - 4 * s },
  ], { width: 1.7 * s, color: 'rgba(34, 26, 22, 0.68)', looseness: looseness + 0.25, seed: seed + 2 });

  if (priority) {
    const pulse = 0.65 + 0.35 * Math.sin(time * 5.2);
    ctx.save();
    ctx.strokeStyle = `rgba(176, 36, 26, ${(0.82 * pulse).toFixed(2)})`;
    ctx.lineWidth = 2.0 * s;
    ctx.setLineDash([5 * s, 3 * s]);
    ctx.beginPath();
    ctx.ellipse(sx, sy, scale * 0.84, scale * ISO_Y_SQUASH * 0.84, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }
}
