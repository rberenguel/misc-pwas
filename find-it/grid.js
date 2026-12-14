/**
 * Lazy 10M-Pixel (3200x3200) Chunked World with Lit-Edge Fog of War & Field Persistence.
 * - 25x25 grid of 128x128 chunks (10,240,000 total pixels).
 * - Chunks are generated on demand when accessed (instant boot, tiny RAM footprint).
 * - Supports compact delta/RLE export & import of carved pixels for localStorage persistence.
 */

import { BF, ONE } from './bignum.js';

export const GRID_W = 3200;
export const GRID_H = 3200;
export const CHUNK_SIZE = 128;
export const CHUNKS_X = GRID_W / CHUNK_SIZE; // 25
export const CHUNKS_Y = GRID_H / CHUNK_SIZE; // 25
export const START_X = GRID_W >> 1; // 1600
export const START_Y = GRID_H >> 1; // 1600
export const WORLD_CX = START_X + 0.5;
export const WORLD_CY = START_Y + 0.5;
export const WORLD_RADIUS = 1580;
const WORLD_RADIUS_SQ = WORLD_RADIUS * WORLD_RADIUS;
const WORLD_CELL_COUNT = Math.floor(Math.PI * WORLD_RADIUS_SQ);

export const STAGE_THEMES = [
  {
    name: 'Loam & Clay',
    layers: ['#7c5338', '#b55b38', '#d49a47', '#c7bda6', '#4c566a'],
    vein: '#f5c542',
  },
  {
    name: 'Red Canyon',
    layers: ['#9a3b24', '#c76432', '#dea750', '#d8cab2', '#3d3b43'],
    vein: '#fde047',
  },
  {
    name: 'Chalk & Flint',
    layers: ['#4d3e35', '#8c7d6b', '#d4cfc2', '#5b6773', '#2f3a45'],
    vein: '#7dd3fc',
  },
  {
    name: 'Sunken Silt',
    layers: ['#4f5d52', '#3b7869', '#bf985e', '#c8d1bc', '#2e3f4f'],
    vein: '#5eead4',
  },
  {
    name: 'Volcanic Ash',
    layers: ['#59504b', '#8f837a', '#a8442a', '#d4a024', '#2c2836'],
    vein: '#fb923c',
  },
  {
    name: 'Royal Tomb',
    layers: ['#c79c5e', '#2f4b7c', '#b55138', '#e0dbd0', '#393e46'],
    vein: '#facc15',
  },
];

const RELIC_TEMPLATES = [
  { name: 'Clay Amphora', rgb: [224, 114, 72], hex: 0xe07248 },
  { name: 'Bronze Astrolabe', rgb: [232, 176, 68], hex: 0xe8b044 },
  { name: 'Jade Scarab', rgb: [52, 211, 153], hex: 0x34d399 },
  { name: 'Obsidian Mask', rgb: [167, 139, 250], hex: 0xa78bfa },
  { name: 'Sun Medallion', rgb: [251, 191, 36], hex: 0xfbbf24 },
  { name: 'Fossil Ammonite', rgb: [214, 211, 209], hex: 0xd6d3d1 },
  { name: 'Ivory Compass', rgb: [125, 211, 252], hex: 0x7dd3fc },
  { name: 'Lapis Tablet', rgb: [96, 165, 250], hex: 0x60a5fa },
];

export const LEGENDARY_FINDS = [
  'The Sun Idol',
  'The Sunken Crown',
  'The Flint Astrolabe',
  'The Tide Scarab',
  'The Amber Heart',
  "The Pharaoh's Seal",
  'The Jade Tablet',
  'The Star Compass',
  'The Obsidian Mask',
  'The Brass Orrery',
  'The Ivory Chalice',
  'The Origin Relic',
];

const LEGENDARY_ADJ = [
  'Abyssal', 'Gilded', 'Ashen', 'Verdant', 'Solar', 'Lunar',
  'Crimson', 'Cobalt', 'Ancient', 'Whispering', 'Fractured', 'Radiant',
  'Hollow', 'Weathered', 'Crystalline', 'Forgotten', 'Molten', 'Tidal',
  'Astral', 'Ebon', 'Shrouded', 'Buried', 'Runed', 'Wandering',
];

const LEGENDARY_MOD = [
  'Sun', 'Flint', 'Jade', 'Brass', 'Ochre', 'Quartz',
  'Salt', 'Storm', 'Star', 'Bone', 'Coral', 'Basalt',
  'Copper', 'Glass', 'Ember', 'Rift', 'Vein', 'Dusk',
  'Dawn', 'Moss', 'Frost', 'Echo', 'Lapis', 'Onyx',
];

const LEGENDARY_NOUN = [
  'Idol', 'Crown', 'Astrolabe', 'Scarab', 'Heart', 'Seal',
  'Tablet', 'Compass', 'Mask', 'Orrery', 'Chalice', 'Relic',
  'Spindle', 'Scepter', 'Key', 'Lens', 'Censer', 'Prism',
  'Diadem', 'Signet', 'Totem', 'Vessel', 'Lantern', 'Monolith',
];

export function getLegendaryName(stage) {
  const s = Math.max(1, Math.floor(stage || 1));
  if (s <= LEGENDARY_FINDS.length) {
    return LEGENDARY_FINDS[s - 1];
  }
  const nA = LEGENDARY_ADJ.length;   // 24
  const nM = LEGENDARY_MOD.length;   // 24
  const nN = LEGENDARY_NOUN.length;  // 24
  const twoWordCap = nA * nN;        // 576 unique "The <Adj> <Noun>"
  const threeWordCap = nA * nM * nN; // 13,824 unique "The <Adj> <Mod> <Noun>"

  const idx = s - LEGENDARY_FINDS.length - 1;
  if (idx < twoWordCap) {
    // Bijective coprime shuffle so consecutive stages vary both adjective and noun
    const k = (idx * 173 + 11) % twoWordCap;
    const a = k % nA;
    const n = Math.floor(k / nA);
    return `The ${LEGENDARY_ADJ[a]} ${LEGENDARY_NOUN[n]}`;
  }

  const idx3 = idx - twoWordCap;
  const era = Math.floor(idx3 / threeWordCap);
  const k3 = ((idx3 % threeWordCap) * 4099 + 37) % threeWordCap; // gcd(4099, 13824) = 1
  const a = k3 % nA;
  const m = Math.floor(k3 / nA) % nM;
  const n = Math.floor(k3 / (nA * nM));
  const base = `The ${LEGENDARY_ADJ[a]} ${LEGENDARY_MOD[m]} ${LEGENDARY_NOUN[n]}`;
  return era > 0 ? `${base} · Era ${era + 1}` : base;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function packABGR(r, g, b, a = 255) {
  return (((a & 255) << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255)) >>> 0;
}

const CARVED_FLOOR_ABGR = packABGR(22, 18, 16, 255);
const ACID_ABGR = packABGR(163, 230, 53, 255);

export const CELL_NORMAL = 0;
export const CELL_VEIN = 1;
export const CELL_RELIC = 2;
export const CELL_GOLDEN = 3;

export class PixelGrid {
  constructor() {
    this.w = GRID_W;
    this.h = GRID_H;
    this.size = this.w * this.h; // 10,240,000

    this.chunks = new Array(CHUNKS_X * CHUNKS_Y).fill(null);
    this.dirtyChunks = new Set();
    this.activeAcid = new Map(); // globalIdx -> remainingSeconds

    this.relics = [];
    this.relicsByChunk = new Map();
    this.golden = null;

    this.totalSolid = WORLD_CELL_COUNT - 1;
    this.remainingSolid = WORLD_CELL_COUNT - 1;
    this.minedCount = 0;
    this.revealedCount = 0;
    this.fieldDirty = false;

    this.minExploredX = START_X - 2;
    this.maxExploredX = START_X + 3;
    this.minExploredY = START_Y - 2;
    this.maxExploredY = START_Y + 3;

    this.stage = 1;
    this.seed = 1337;
    this.stageHpBase = ONE;
    this.stageValBase = ONE;
    this.theme = STAGE_THEMES[0];
    this._genParams = null;
  }

  generate(stage = 1, seed = 1337) {
    this.stage = stage;
    this.seed = seed >>> 0;
    this.theme = STAGE_THEMES[(stage - 1) % STAGE_THEMES.length];
    const rand = mulberry32(this.seed ^ (stage * 2654435761));

    // Clear all chunks so they regenerate lazily for the new stage/seed
    this.chunks.fill(null);
    this.dirtyChunks.clear();
    this.activeAcid.clear();
    this.relics = [];
    this.relicsByChunk.clear();
    this.golden = null;

    const stageHpBase = BF.pow(2.6, stage - 1);
    const stageValBase = BF.pow(1.9, stage - 1);
    this.stageHpBase = stageHpBase;
    this.stageValBase = stageValBase;

    this._genParams = {
      f1: 0.16 + rand() * 0.08,
      f2: 0.14 + rand() * 0.08,
      p1: rand() * Math.PI * 2,
      p2: rand() * Math.PI * 2,
      patternMode: (stage - 1) % 3,
      stageHpBase,
      stageValBase,
      palettes: STAGE_THEMES.map((t) => ({
        layers: t.layers.map(hexToRgb),
        vein: hexToRgb(t.vein),
      })),
      baseThemeIdx: (stage - 1) % STAGE_THEMES.length,
    };

    // Place 28 Buried Relics across 6 expanding rings from center out into the 10M world
    const rings = [
      { count: 4, minR: 5, maxR: 12, goldMult: 1 },
      { count: 4, minR: 16, maxR: 32, goldMult: 1.5 },
      { count: 5, minR: 40, maxR: 80, goldMult: 2.2 },
      { count: 5, minR: 95, maxR: 190, goldMult: 3.2 },
      { count: 5, minR: 220, maxR: 460, goldMult: 4.8 },
      { count: 5, minR: 520, maxR: 1100, goldMult: 7.0 },
    ];
    let relicId = 0;
    for (const ring of rings) {
      for (let i = 0; i < ring.count; i++) {
        const ang = (i / ring.count) * Math.PI * 2 + rand() * 0.75;
        const dist = ring.minR + rand() * (ring.maxR - ring.minR);
        const rx = Math.max(4, Math.min(GRID_W - 5, Math.round(START_X + Math.cos(ang) * dist)));
        const ry = Math.max(4, Math.min(GRID_H - 5, Math.round(START_Y + Math.sin(ang) * dist)));
        const tpl = RELIC_TEMPLATES[relicId % RELIC_TEMPLATES.length];
        const relic = {
          id: relicId++,
          name: tpl.name,
          gx: rx,
          gy: ry,
          x: rx + 0.5,
          y: ry + 0.5,
          rgb: tpl.rgb,
          hex: tpl.hex,
          hp: 3.2 * ring.goldMult,
          val: 20 * ring.goldMult,
          found: false,
          goldReward: Math.max(1, Math.round(ring.goldMult * (1 + (stage - 1) * 0.45))),
          pixelReward: stageValBase.mul(90 * ring.goldMult).floor(),
        };
        this.relics.push(relic);
        const cIdx = (ry >> 7) * CHUNKS_X + (rx >> 7);
        if (!this.relicsByChunk.has(cIdx)) this.relicsByChunk.set(cIdx, []);
        this.relicsByChunk.get(cIdx).push(relic);
      }
    }

    // Place the Dig Site's Legendary Artifact progressively deeper as stages advance
    const gAng = rand() * Math.PI * 2;
    const sIdx = stage - 1;
    const baseMinDist = 26 + sIdx * 22 + sIdx * sIdx * 4.5;
    const distSpread = 18 + Math.min(60, sIdx * 6);
    const gDist = Math.min(1150, baseMinDist + rand() * distSpread);
    const gx = Math.max(8, Math.min(GRID_W - 9, Math.round(START_X + Math.cos(gAng) * gDist)));
    const gy = Math.max(8, Math.min(GRID_H - 9, Math.round(START_Y + Math.sin(gAng) * gDist)));
    this.golden = {
      name: getLegendaryName(stage),
      gx,
      gy,
      x: gx + 0.5,
      y: gy + 0.5,
      cIdx: (gy >> 7) * CHUNKS_X + (gx >> 7),
      hp: 10.5 * (1 + gDist * 0.012),
      val: 60,
      found: false,
      goldReward: Math.max(4, Math.floor(4 + (stage - 1) * 1.25)),
      pixelReward: stageValBase.mul(360).floor(),
    };

    this.totalSolid = WORLD_CELL_COUNT - 1;
    this.remainingSolid = WORLD_CELL_COUNT - 1;
    this.minedCount = 0;
    this.revealedCount = 0;
    this.minExploredX = START_X - 2;
    this.maxExploredX = START_X + 3;
    this.minExploredY = START_Y - 2;
    this.maxExploredY = START_Y + 3;
    this.fieldDirty = false;

    // Carve ONLY the single 1x1 starting pixel at (1600, 1600)
    const startChunk = this._getChunk(START_X >> 7, START_Y >> 7);
    const lIdx = ((START_Y & 127) << 7) | (START_X & 127);
    startChunk.solid[lIdx] = 0;
    startChunk.hp[lIdx] = 0;
    startChunk.carvedCount = 1;
    this.revealAroundCarved(START_X, START_Y);
  }

  /**
   * Lazily generate a 128x128 chunk's strata, biomes, veins, and embedded relics.
   */
  _getChunk(cx, cy) {
    if (cx < 0 || cy < 0 || cx >= CHUNKS_X || cy >= CHUNKS_Y) return null;
    const cIdx = cy * CHUNKS_X + cx;
    let chunk = this.chunks[cIdx];
    if (chunk) return chunk;

    const n = CHUNK_SIZE * CHUNK_SIZE;
    const solid = new Uint8Array(n);
    const light = new Uint8Array(n);
    const hp = new Float64Array(n);
    const maxHp = new Float64Array(n);
    const value = new Float64Array(n);
    const kind = new Uint8Array(n);
    const baseColor = new Uint32Array(n);
    const rgbHex = new Uint32Array(n);
    solid.fill(1);

    const gp = this._genParams;
    const xBase = cx * CHUNK_SIZE;
    const yBase = cy * CHUNK_SIZE;

    const sinX = new Float32Array(CHUNK_SIZE);
    const veinSinX = new Float32Array(CHUNK_SIZE);
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      const gx = xBase + lx;
      sinX[lx] = Math.sin(gx * gp.f1 + gp.p1) * 0.34;
      veinSinX[lx] = Math.sin(gx * 0.31 + gp.p1);
    }

    let hash = (this.seed ^ Math.imul(cIdx + 1, 2654435761)) >>> 0;

    for (let ly = 0; ly < CHUNK_SIZE; ly++) {
      const gy = yBase + ly;
      const dy = gy - START_Y;
      const dy2 = dy * dy;
      const cyWave = Math.cos(gy * gp.f2 + gp.p2) * 0.34;
      const vCos = Math.cos(gy * 0.29 + gp.p2);
      const rowOff = ly << 7;

      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const lIdx = rowOff | lx;
        const gx = xBase + lx;
        const dx = gx - START_X;
        const dist = Math.sqrt(dx * dx + dy2);

        // Radial biomes shift palette every ~95 cells outward across the 3200x3200 map
        const biomeBand = Math.floor(dist / 95);
        const palObj = gp.palettes[(gp.baseThemeIdx + biomeBand) % gp.palettes.length];
        const palLen = palObj.layers.length;

        const depthT = Math.min(1, dist / 130);
        const farScale = 1 + Math.max(0, dist - 110) * 0.02 + Math.pow(Math.max(0, dist - 180) * 0.005, 1.35);
        const wave = sinX[lx] + cyWave;

        let bandVal;
        if (gp.patternMode === 0) {
          bandVal = (dist * 0.065 + wave + 4) % 1;
        } else if (gp.patternMode === 1) {
          bandVal = (gy * 0.07 + dist * 0.03 + wave + 4) % 1;
        } else {
          bandVal = ((Math.abs(dx) + Math.abs(dy)) * 0.055 + wave + 4) % 1;
        }
        if (bandVal < 0) bandVal += 1;

        const layerIdx = Math.min(palLen - 1, (bandVal * palLen) | 0);
        const pal = palObj.layers[layerIdx];
        const isVein = veinSinX[lx] * vCos > 0.86 && dist > 3;

        hash = (Math.imul(hash ^ lIdx, 1664525) + 1013904223) >>> 0;
        const grain = ((hash >>> 24) & 31) - 16;

        let r = isVein ? palObj.vein[0] : pal[0] + grain;
        let g = isVein ? palObj.vein[1] : pal[1] + grain;
        let b = isVein ? palObj.vein[2] : pal[2] + grain;
        if (r < 0) r = 0; else if (r > 255) r = 255;
        if (g < 0) g = 0; else if (g > 255) g = 255;
        if (b < 0) b = 0; else if (b > 255) b = 255;

        // Store stage-normalized HP & value in Float64 chunk buffers (engine scales by BigFloat stageHpBase/stageValBase)
        const cellHp = (1.8 + depthT * 11.5 + layerIdx * 0.55) * farScale * (isVein ? 1.55 : 1);
        const cellVal = (1 + depthT * 5.2 + layerIdx * 0.5) * (1 + Math.max(0, dist - 140) * 0.012) * (isVein ? 3.5 : 1);

        hp[lIdx] = cellHp;
        maxHp[lIdx] = cellHp;
        value[lIdx] = cellVal;
        kind[lIdx] = isVein ? CELL_VEIN : CELL_NORMAL;
        baseColor[lIdx] = ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
        rgbHex[lIdx] = (r << 16) | (g << 8) | b;
      }
    }

    // Stamp any buried relics located in this chunk
    const chunkRelics = this.relicsByChunk.get(cIdx);
    if (chunkRelics) {
      for (const rel of chunkRelics) {
        const lIdx = ((rel.gy & 127) << 7) | (rel.gx & 127);
        kind[lIdx] = CELL_RELIC;
        hp[lIdx] = rel.hp;
        maxHp[lIdx] = rel.hp;
        value[lIdx] = rel.val;
        baseColor[lIdx] = packABGR(rel.rgb[0], rel.rgb[1], rel.rgb[2], 255);
        rgbHex[lIdx] = rel.hex;
      }
    }

    // Stamp the Golden Pixel if it lies in this chunk
    if (this.golden && this.golden.cIdx === cIdx) {
      const lIdx = ((this.golden.gy & 127) << 7) | (this.golden.gx & 127);
      kind[lIdx] = CELL_GOLDEN;
      hp[lIdx] = this.golden.hp;
      maxHp[lIdx] = this.golden.hp;
      value[lIdx] = this.golden.val;
      baseColor[lIdx] = packABGR(255, 224, 64, 255);
      rgbHex[lIdx] = 0xffe040;
    }

    chunk = {
      cx,
      cy,
      cIdx,
      solid,
      light,
      hp,
      maxHp,
      value,
      kind,
      baseColor,
      rgbHex,
      carvedCount: 0,
      canvas: null,
      ctx: null,
      imageData: null,
      pixels32: null,
    };
    this.chunks[cIdx] = chunk;
    return chunk;
  }

  _ensureChunkCanvas(chunk) {
    if (chunk.canvas) return;
    chunk.canvas = document.createElement('canvas');
    chunk.canvas.width = CHUNK_SIZE;
    chunk.canvas.height = CHUNK_SIZE;
    chunk.ctx = chunk.canvas.getContext('2d', { willReadFrequently: false });
    chunk.imageData = chunk.ctx.createImageData(CHUNK_SIZE, CHUNK_SIZE);
    chunk.pixels32 = new Uint32Array(chunk.imageData.data.buffer);
  }

  _renderCellColor(chunk, lIdx, gx, gy) {
    const lv = chunk.light[lIdx];
    if (lv === 0) {
      if (chunk.pixels32 && chunk.pixels32[lIdx] !== 0) {
        chunk.pixels32[lIdx] = 0;
        this.dirtyChunks.add(chunk.cIdx);
      }
      return;
    }
    this._ensureChunkCanvas(chunk);

    let abgr;
    if (!chunk.solid[lIdx]) {
      abgr = CARVED_FLOOR_ABGR;
    } else if (this.activeAcid.has(gy * GRID_W + gx)) {
      abgr = lv === 2 ? ACID_ABGR : packABGR(42, 62, 16, 255);
    } else {
      const base = chunk.baseColor[lIdx];
      let r = base & 255;
      let g = (base >> 8) & 255;
      let b = (base >> 16) & 255;

      const maxH = chunk.maxHp[lIdx];
      if (maxH > 0 && chunk.hp[lIdx] < maxH) {
        const dmgRatio = 1 - chunk.hp[lIdx] / maxH;
        r = Math.min(255, r + Math.floor(dmgRatio * 68));
        g = Math.min(255, g + Math.floor(dmgRatio * 68));
        b = Math.min(255, b + Math.floor(dmgRatio * 68));
      }
      if (lv === 1) {
        r = (r * 62) >> 8;
        g = (g * 62) >> 8;
        b = (b * 62) >> 8;
      }
      abgr = packABGR(r, g, b, 255);
    }

    if (chunk.pixels32[lIdx] !== abgr) {
      chunk.pixels32[lIdx] = abgr;
      this.dirtyChunks.add(chunk.cIdx);
    }
  }

  flushDirtyChunks() {
    if (this.dirtyChunks.size === 0) return [];
    const updated = [];
    for (const cIdx of this.dirtyChunks) {
      const chunk = this.chunks[cIdx];
      if (!chunk || !chunk.canvas) continue;
      chunk.ctx.putImageData(chunk.imageData, 0, 0);
      updated.push(chunk);
    }
    this.dirtyChunks.clear();
    return updated;
  }

  revealAroundCarved(cx, cy) {
    const x0 = Math.max(0, cx - 2);
    const x1 = Math.min(GRID_W - 1, cx + 2);
    const y0 = Math.max(0, cy - 2);
    const y1 = Math.min(GRID_H - 1, cy + 2);

    if (x0 < this.minExploredX) this.minExploredX = x0;
    if (x1 + 1 > this.maxExploredX) this.maxExploredX = x1 + 1;
    if (y0 < this.minExploredY) this.minExploredY = y0;
    if (y1 + 1 > this.maxExploredY) this.maxExploredY = y1 + 1;

    for (let y = y0; y <= y1; y++) {
      const dy = y - cy;
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx;
        const d2 = dx * dx + dy * dy;
        if (d2 > 5) continue;
        if (!this.isInsideWorld(x, y)) continue;
        const newLight = d2 <= 2 ? 2 : 1;
        const chunk = this._getChunk(x >> 7, y >> 7);
        const lIdx = ((y & 127) << 7) | (x & 127);
        if (newLight > chunk.light[lIdx]) {
          if (chunk.light[lIdx] === 0) this.revealedCount++;
          chunk.light[lIdx] = newLight;
          this._renderCellColor(chunk, lIdx, x, y);
        } else if (x === cx && y === cy) {
          this._renderCellColor(chunk, lIdx, x, y);
        }
      }
    }
  }

  isInsideWorld(x, y) {
    if (x < 0 || y < 0 || x >= GRID_W || y >= GRID_H) return false;
    const dx = x + 0.5 - WORLD_CX;
    const dy = y + 0.5 - WORLD_CY;
    return dx * dx + dy * dy <= WORLD_RADIUS_SQ;
  }

  isSolid(x, y) {
    if (!this.isInsideWorld(x, y)) return true;
    const chunk = this.chunks[(y >> 7) * CHUNKS_X + (x >> 7)];
    if (!chunk) return true; // ungenerated chunks are solid rock
    return chunk.solid[((y & 127) << 7) | (x & 127)] === 1;
  }

  isRevealed(x, y) {
    if (!this.isInsideWorld(x, y)) return false;
    const chunk = this.chunks[(y >> 7) * CHUNKS_X + (x >> 7)];
    if (!chunk) return false;
    return chunk.light[((y & 127) << 7) | (x & 127)] > 0;
  }

  findNearestCarved(gx, gy, maxDist = 4) {
    const ix = Math.floor(gx);
    const iy = Math.floor(gy);
    if (ix >= 1 && ix < GRID_W - 1 && iy >= 1 && iy < GRID_H - 1) {
      if (this.isRevealed(ix, iy) && !this.isSolid(ix, iy)) {
        return {
          x: Math.max(ix + 0.2, Math.min(ix + 0.8, gx)),
          y: Math.max(iy + 0.2, Math.min(iy + 0.8, gy)),
        };
      }
    }
    let best = null;
    let bestD2 = maxDist * maxDist + 1;
    const x0 = Math.max(1, ix - maxDist);
    const x1 = Math.min(GRID_W - 2, ix + maxDist);
    const y0 = Math.max(1, iy - maxDist);
    const y1 = Math.min(GRID_H - 2, iy + maxDist);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (!this.isRevealed(x, y) || this.isSolid(x, y)) continue;
        const dx = x + 0.5 - gx;
        const dy = y + 0.5 - gy;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestD2) {
          bestD2 = d2;
          best = { x: x + 0.5, y: y + 0.5 };
        }
      }
    }
    return best;
  }

  damageCell(x, y, dmg, valueMult = 1, applyAcid = false, veinMult = 1, deepBreachMult = 1) {
    if (!this.isInsideWorld(x, y)) return null;
    const chunk = this._getChunk(x >> 7, y >> 7);
    if (!chunk) return null;
    const lIdx = ((y & 127) << 7) | (x & 127);
    if (!chunk.solid[lIdx]) return null;

    // Deep Breacher bonus scales against tougher outer-biome blocks
    const effDmg = chunk.maxHp[lIdx] > 5 ? dmg * deepBreachMult : dmg;
    chunk.hp[lIdx] -= effDmg;
    const colorHex = chunk.rgbHex[lIdx];
    const cellKind = chunk.kind[lIdx];
    const gIdx = y * GRID_W + x;

    if (chunk.hp[lIdx] <= 0) {
      chunk.solid[lIdx] = 0;
      chunk.hp[lIdx] = 0;
      chunk.carvedCount++;
      this.activeAcid.delete(gIdx);
      this.remainingSolid = Math.max(0, this.remainingSolid - 1);
      this.minedCount++;
      this.fieldDirty = true;

      this.revealAroundCarved(x, y);

      let relicFound = null;
      let goldenFound = null;

      if (cellKind === CELL_RELIC) {
        const list = this.relicsByChunk.get(chunk.cIdx);
        if (list) {
          for (const r of list) {
            if (!r.found && r.gx === x && r.gy === y) {
              r.found = true;
              relicFound = r;
              break;
            }
          }
        }
      } else if (cellKind === CELL_GOLDEN && this.golden && !this.golden.found && this.golden.gx === x && this.golden.gy === y) {
        this.golden.found = true;
        goldenFound = this.golden;
      }

      const kindMult = cellKind === CELL_VEIN ? veinMult : 1;
      return {
        broken: true,
        pixels: chunk.value[lIdx] * valueMult * kindMult,
        colorHex,
        kind: cellKind,
        relicFound,
        goldenFound,
      };
    } else {
      if (chunk.light[lIdx] === 0) {
        chunk.light[lIdx] = 2;
        this.revealedCount++;
      }
      if (applyAcid && this.activeAcid.size < 220) {
        const gen = typeof applyAcid === 'number' ? applyAcid : 2;
        const existing = this.activeAcid.get(gIdx);
        if (!existing || existing.gen < gen) {
          this.activeAcid.set(gIdx, { timer: 2.2, gen });
        }
      }
      this._renderCellColor(chunk, lIdx, x, y);
      return {
        broken: false,
        pixels: 0,
        colorHex,
        kind: cellKind,
        relicFound: null,
        goldenFound: null,
      };
    }
  }

  erodeAtCell(cx, cy, splashRadius, dmg, valueMult = 1, applyAcid = false, veinMult = 1, deepBreachMult = 1) {
    let totalPixels = 0;
    let brokenCount = 0;
    let sampleColor = 0xffffff;
    const discoveries = [];

    const primary = this.damageCell(cx, cy, dmg, valueMult, applyAcid, veinMult, deepBreachMult);
    if (primary) {
      sampleColor = primary.colorHex;
      if (primary.broken) {
        brokenCount++;
        totalPixels += primary.pixels;
        if (primary.relicFound) discoveries.push({ type: 'relic', item: primary.relicFound });
        if (primary.goldenFound) discoveries.push({ type: 'golden', item: primary.goldenFound });
      }
    }

    if (splashRadius > 0.1) {
      const rCeil = Math.ceil(splashRadius);
      const r2 = splashRadius * splashRadius;
      const x0 = Math.max(1, cx - rCeil);
      const x1 = Math.min(GRID_W - 2, cx + rCeil);
      const y0 = Math.max(1, cy - rCeil);
      const y1 = Math.min(GRID_H - 2, cy + rCeil);

      for (let y = y0; y <= y1; y++) {
        const dy = y - cy;
        for (let x = x0; x <= x1; x++) {
          if (x === cx && y === cy) continue;
          const dx = x - cx;
          const d2 = dx * dx + dy * dy;
          if (d2 > r2) continue;
          if (!this.isSolid(x, y)) continue;
          const falloff = Math.max(0.35, 1 - Math.sqrt(d2) / (splashRadius + 0.6));
          const res = this.damageCell(x, y, dmg * falloff, valueMult, applyAcid, veinMult, deepBreachMult);
          if (!res) continue;
          if (res.broken) {
            brokenCount++;
            totalPixels += res.pixels;
            if (res.relicFound) discoveries.push({ type: 'relic', item: res.relicFound });
            if (res.goldenFound) discoveries.push({ type: 'golden', item: res.goldenFound });
          }
        }
      }
    }

    return {
      totalPixels,
      brokenCount,
      primaryBroken: Boolean(primary && primary.broken),
      sampleColor,
      discoveries,
    };
  }

  findNearestSolid(cx, cy, maxDist, excludeSet) {
    const r = Math.ceil(maxDist);
    const x0 = Math.max(1, Math.floor(cx - r));
    const x1 = Math.min(GRID_W - 2, Math.ceil(cx + r));
    const y0 = Math.max(1, Math.floor(cy - r));
    const y1 = Math.min(GRID_H - 2, Math.ceil(cy + r));

    let bestIdx = -1;
    let bestX = 0;
    let bestY = 0;
    let bestScore = Infinity;

    for (let y = y0; y <= y1; y++) {
      const dy = y - cy;
      for (let x = x0; x <= x1; x++) {
        const gIdx = y * GRID_W + x;
        if (excludeSet.has(gIdx) || !this.isSolid(x, y)) continue;
        const dx = x - cx;
        const d2 = dx * dx + dy * dy;
        if (d2 > maxDist * maxDist || d2 < 0.5) continue;
        const chunk = this.chunks[(y >> 7) * CHUNKS_X + (x >> 7)];
        const isSpecial = chunk && chunk.kind[((y & 127) << 7) | (x & 127)] > CELL_NORMAL;
        const score = d2 * (isSpecial ? 0.4 : 1);
        if (score < bestScore) {
          bestScore = score;
          bestIdx = gIdx;
          bestX = x;
          bestY = y;
        }
      }
    }
    if (bestIdx < 0) return null;
    return { idx: bestIdx, x: bestX, y: bestY };
  }

  tickAcid(dt, acidDps, valueMult, spreadChance = 0.5, veinMult = 1, deepBreachMult = 1) {
    if (this.activeAcid.size === 0) return null;
    let totalPixels = 0;
    let brokenCount = 0;
    let samplePos = null;
    const discoveries = [];
    const toSpread = [];

    for (const [gIdx, state] of this.activeAcid.entries()) {
      const x = gIdx % GRID_W;
      const y = (gIdx / GRID_W) | 0;
      if (!this.isSolid(x, y)) {
        this.activeAcid.delete(gIdx);
        continue;
      }
      const res = this.damageCell(x, y, acidDps * dt, valueMult, false, veinMult, deepBreachMult);
      state.timer -= dt;

      if (res && res.broken) {
        brokenCount++;
        totalPixels += res.pixels;
        samplePos = { x: x + 0.5, y: y + 0.5 };
        if (res.relicFound) discoveries.push({ type: 'relic', item: res.relicFound });
        if (res.goldenFound) discoveries.push({ type: 'golden', item: res.goldenFound });
        // Only spread if potency generation remains — dissipates cleanly at gen 0!
        const nextGen = state.gen - 1;
        if (nextGen > 0 && this.activeAcid.size + toSpread.length < 220) {
          toSpread.push([x + 1, y, nextGen], [x - 1, y, nextGen], [x, y + 1, nextGen], [x, y - 1, nextGen]);
        }
      } else if (state.timer <= 0) {
        this.activeAcid.delete(gIdx);
        const chunk = this.chunks[(y >> 7) * CHUNKS_X + (x >> 7)];
        if (chunk) this._renderCellColor(chunk, ((y & 127) << 7) | (x & 127), x, y);
      } else {
        const chunk = this.chunks[(y >> 7) * CHUNKS_X + (x >> 7)];
        if (chunk) this._renderCellColor(chunk, ((y & 127) << 7) | (x & 127), x, y);
      }
    }

    for (const [nx, ny, nextGen] of toSpread) {
      if (nx <= 1 || ny <= 1 || nx >= GRID_W - 2 || ny >= GRID_H - 2) continue;
      const nIdx = ny * GRID_W + nx;
      if (!this.isSolid(nx, ny) || this.activeAcid.has(nIdx)) continue;
      if (Math.random() > spreadChance) continue;
      this.activeAcid.set(nIdx, { timer: 1.6, gen: nextGen });
      const chunk = this._getChunk(nx >> 7, ny >> 7);
      if (chunk) this._renderCellColor(chunk, ((ny & 127) << 7) | (nx & 127), nx, ny);
    }

    if (brokenCount === 0 && discoveries.length === 0) return null;
    return { totalPixels, brokenCount, samplePos, discoveries };
  }

  /**
   * Compactly serialize all carved pixels across modified chunks for localStorage persistence.
   * Uses delta-encoded sparse indices for lightly carved chunks, and RLE for heavily carved chunks.
   */
  exportFieldState() {
    const chunksOut = [];
    for (let cIdx = 0; cIdx < this.chunks.length; cIdx++) {
      const chunk = this.chunks[cIdx];
      if (!chunk || chunk.carvedCount === 0) continue;
      const solid = chunk.solid;
      const len = solid.length;

      if (chunk.carvedCount <= 450) {
        const deltas = [];
        let prev = 0;
        for (let i = 0; i < len; i++) {
          if (solid[i] === 0) {
            deltas.push(i - prev);
            prev = i;
          }
        }
        chunksOut.push([cIdx, 0, deltas]); // mode 0 = delta-encoded carved indices
      } else {
        const rle = [solid[0]];
        let cur = solid[0];
        let run = 0;
        for (let i = 0; i < len; i++) {
          if (solid[i] === cur) {
            run++;
          } else {
            rle.push(run);
            cur = solid[i];
            run = 1;
          }
        }
        rle.push(run);
        chunksOut.push([cIdx, 1, rle]); // mode 1 = RLE solid bitmask
      }
    }

    this.fieldDirty = false;
    return {
      v: 4,
      stage: this.stage,
      seed: this.seed,
      chunks: chunksOut,
    };
  }

  /**
   * Restore previously carved pixels and rebuild lit-edge fog of war identically.
   */
  importFieldState(state, foundRelicIds = [], goldenFound = false) {
    if (!state || state.v !== 4 || state.stage !== this.stage || (state.seed >>> 0) !== this.seed) {
      return false;
    }
    if (!Array.isArray(state.chunks)) return false;

    const foundSet = new Set(foundRelicIds || []);
    for (const r of this.relics) {
      if (foundSet.has(r.id)) r.found = true;
    }
    if (this.golden && goldenFound) {
      this.golden.found = true;
    }

    const startChunk = this._getChunk(START_X >> 7, START_Y >> 7);
    const startLIdx = ((START_Y & 127) << 7) | (START_X & 127);

    let carvedCells = [];
    for (const entry of state.chunks) {
      const [cIdx, mode, data] = entry;
      const cx = cIdx % CHUNKS_X;
      const cy = (cIdx / CHUNKS_X) | 0;
      const chunk = this._getChunk(cx, cy);
      if (!chunk || !Array.isArray(data)) continue;

      const xBase = cx * CHUNK_SIZE;
      const yBase = cy * CHUNK_SIZE;

      if (mode === 0) {
        let pos = 0;
        for (let k = 0; k < data.length; k++) {
          pos += data[k];
          if (pos < 0 || pos >= chunk.solid.length) continue;
          if (chunk.solid[pos] === 1) {
            chunk.solid[pos] = 0;
            chunk.hp[pos] = 0;
            chunk.carvedCount++;
            if (!(chunk === startChunk && pos === startLIdx)) {
              this.minedCount++;
              this.remainingSolid = Math.max(0, this.remainingSolid - 1);
            }
          }
          carvedCells.push([xBase + (pos & 127), yBase + (pos >> 7)]);
        }
      } else if (mode === 1) {
        let cur = data[0];
        let pos = 0;
        for (let k = 1; k < data.length; k++) {
          const run = data[k];
          if (cur === 0) {
            for (let j = 0; j < run && pos < chunk.solid.length; j++, pos++) {
              if (chunk.solid[pos] === 1) {
                chunk.solid[pos] = 0;
                chunk.hp[pos] = 0;
                chunk.carvedCount++;
                if (!(chunk === startChunk && pos === startLIdx)) {
                  this.minedCount++;
                  this.remainingSolid = Math.max(0, this.remainingSolid - 1);
                }
              }
              carvedCells.push([xBase + (pos & 127), yBase + (pos >> 7)]);
            }
          } else {
            pos += run;
          }
          cur = 1 - cur;
        }
      }
    }

    // Re-light the exact lit-edge fog of war around all restored carved pixels
    for (let i = 0; i < carvedCells.length; i++) {
      this.revealAroundCarved(carvedCells[i][0], carvedCells[i][1]);
    }
    this.fieldDirty = false;
    return true;
  }

  getClearRatio() {
    if (this.totalSolid <= 0) return 1;
    return this.minedCount / this.totalSolid;
  }
}
