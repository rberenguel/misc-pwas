/**
 * GUĀN — Axial Hex Math, 10 One-Sided Tetrahexes, Biome Synergy Detection,
 * Waterway Route Finding (for Canal Boats), and Cavalry/Villager Pathfinding.
 */

export const HEX_RADIUS = 1.0;
export const SQRT3 = Math.sqrt(3);

export const BIOME = {
  ROAD: 'road',       // Ochre loess path — fast villager & pikeman movement
  PASTURE: 'pasture', // Jade millet field — harvests grain; 3+ -> Granary; +Water -> 2× Irrigated
  WATER: 'water',     // Celadon canal/river — blocks steppe cavalry, irrigates, floats canal boats
  RIDGE: 'ridge',     // Ink-slate rock wall — blocks cavalry & quarries stone; 2+ -> Watchtower
  HAMLET: 'hamlet',   // Terracotta village — +2 worker cap & spawns workers; 2+ -> Walled Courtyard
};

export const BIOME_INFO = {
  [BIOME.ROAD]:    { name: 'Road',    color: '#cbb286', topHex: 0xcbb286, sideHex: 0x917a54, role: 'Fast path & frontier reach' },
  [BIOME.PASTURE]: { name: 'Pasture', color: '#7ea664', topHex: 0x7ea664, sideHex: 0x567443, role: 'Grain; 3+ = Granary; +Canal = 2×' },
  [BIOME.WATER]:   { name: 'Canal',   color: '#4c8e99', topHex: 0x4c8e99, sideHex: 0x31616a, role: 'Blocks wraiths, irrigates & floats boats' },
  [BIOME.RIDGE]:   { name: 'Ridge',   color: '#6e737b', topHex: 0x6e737b, sideHex: 0x494d54, role: 'Wall & Stone; 2+ = Watchtower' },
  [BIOME.HAMLET]:  { name: 'Hamlet',  color: '#c26045', topHex: 0xc26045, sideHex: 0x873f2c, role: '+2 Worker cap & spawns workers' },
};

/**
 * A Fire Upon the Deep-inspired Radial Depth Zones:
 *  Zone 1 (<= 7):  Inner Pass — safe hearthland & first hidden Jade veins
 *  Zone 2 (<= 14): Jade Steppe — rich Jade veins, Ruins & Steles
 *  Zone 3 (<= 20): Deep Frontier — Cinnabar veins & Antiquities of the World
 */
export function getDepthZone(q, r) {
  const d = hexDist(0, 0, q, r);
  if (d <= 8) return { zone: 1, name: 'Inner Pass' };
  if (d <= 18) return { zone: 2, name: 'Jade Steppe' };
  return { zone: 3, name: 'Deep Frontier' };
}

/**
 * Deterministically seed hidden geological veins across the 20-hex frontier.
 * "They were always there — we just couldn't see them yet!"
 * Returns Map<hexKey, { q, r, kind: 'jade' | 'cinnabar', tier: 1 | 2 }>.
 */
/**
 * Deterministic infinite hidden geological vein lookup:
 * "They were always there — we just couldn't see them yet!"
 * Works for ANY (q, r) across an unbounded frontier.
 */
export function getVeinAt(q, r, seed = 8842, blockedKeys = null) {
  const k = hexKey(q, r);
  if (blockedKeys && blockedKeys.has(k)) return null;

  // Guarantee 2 Jade veins right under / beside the starting settlement so the Jade Sight reveal hits home!
  if ((q === 0 && r === -1) || (q === 2 && r === 0)) {
    return { q, r, kind: 'jade', tier: 1 };
  }

  const d = hexDist(0, 0, q, r);
  if (d < 2) return null;

  // Deterministic 2D integer hash -> [0, 1)
  let n = Math.imul(q + 31337, 374761393) + Math.imul(r - 19283, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  const roll = ((n ^ (n >>> 16)) >>> 0) / 4294967296;

  if (d <= 14 && roll < 0.045) {
    return { q, r, kind: 'jade', tier: 1 };
  }
  if (d >= 8 && roll < 0.042) {
    return { q, r, kind: 'iron', tier: 2 };
  }
  if (d >= 14 && roll >= 0.042 && roll < 0.070) {
    return { q, r, kind: 'star_iron', tier: 3 };
  }
  if (d > 14 && roll >= 0.070 && roll < 0.098) {
    return { q, r, kind: 'jade', tier: 1 };
  }
  return null;
}

export function generateHiddenVeins(seed = 8842, blockedKeys = new Set(), initialRadius = 24) {
  const veins = new Map();
  for (let q = -initialRadius; q <= initialRadius; q++) {
    for (let r = -initialRadius; r <= initialRadius; r++) {
      if (hexDist(0, 0, q, r) > initialRadius) continue;
      const v = getVeinAt(q, r, seed, blockedKeys);
      if (v) veins.set(hexKey(q, r), v);
    }
  }
  return veins;
}

// 6 axial neighbor directions in CCW order (flat-top hexes)
export const HEX_DIRS = [
  { q: 1, r: 0 },   // 0: SE (+30°)
  { q: 1, r: -1 },  // 1: NE (-30°)
  { q: 0, r: -1 },  // 2: N  (-90°)
  { q: -1, r: 0 },  // 3: NW (-150°)
  { q: -1, r: 1 },  // 4: SW (+150°)
  { q: 0, r: 1 },   // 5: S  (+90°)
];

export function hexKey(q, r) {
  return `${q},${r}`;
}

export function parseHexKey(key) {
  const i = key.indexOf(',');
  return { q: Number(key.slice(0, i)), r: Number(key.slice(i + 1)) };
}

export function hexDist(q1, r1, q2, r2) {
  const dq = q1 - q2;
  const dr = r1 - r2;
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) * 0.5;
}

export function hexNeighbors(q, r) {
  return HEX_DIRS.map((d) => ({ q: q + d.q, r: r + d.r }));
}

// Flat-top axial to 3D world XZ plane
export function hexToWorld(q, r, radius = HEX_RADIUS) {
  return {
    x: radius * 1.5 * q,
    z: radius * SQRT3 * (r + q * 0.5),
  };
}

// 3D world XZ to nearest axial hex
export function worldToHex(x, z, radius = HEX_RADIUS) {
  const qf = ((2 / 3) * x) / radius;
  const rf = ((-1 / 3) * x + (SQRT3 / 3) * z) / radius;
  return axialRound(qf, rf);
}

export function axialRound(qf, rf) {
  const sf = -qf - rf;
  let q = Math.round(qf);
  let r = Math.round(rf);
  let s = Math.round(sf);
  const qDiff = Math.abs(q - qf);
  const rDiff = Math.abs(r - rf);
  const sDiff = Math.abs(s - sf);
  if (qDiff > rDiff && qDiff > sDiff) {
    q = -r - s;
  } else if (rDiff > sDiff) {
    r = -q - s;
  }
  return { q, r };
}

/**
 * Rotate axial coord by steps * 60° CLOCKWISE (on flat-top XZ where +Z is down/south).
 * (1,0) [+30°] -> (0,1) [+90°] -> (-1,1) [+150°] -> (-1,0) [-150°] -> (0,-1) [-90°] -> (1,-1) [-30°].
 */
export function rotateHex(q, r, steps) {
  const s = ((steps % 6) + 6) % 6;
  let cq = q;
  let cr = r;
  for (let i = 0; i < s; i++) {
    const nq = -cr;
    const nr = cq + cr;
    cq = nq;
    cr = nr;
  }
  return { q: cq, r: cr };
}

/**
 * All 10 one-sided 4-hex polyhexes (Hextris tetrahexes), centered near (0,0).
 */
export const TETRAHEX_SHAPES = [
  { id: 'bar',      name: 'Causeway',  cells: [{ q: -1, r: 0 }, { q: 0, r: 0 }, { q: 1, r: 0 }, { q: 2, r: 0 }] },
  { id: 'arch',     name: 'Crescent',  cells: [{ q: -1, r: 0 }, { q: 0, r: 0 }, { q: 1, r: -1 }, { q: 1, r: -2 }] },
  { id: 'worm_s',   name: 'Meander',   cells: [{ q: -1, r: 0 }, { q: 0, r: 0 }, { q: 1, r: -1 }, { q: 2, r: -1 }] },
  { id: 'worm_z',   name: 'Serpent',   cells: [{ q: -1, r: 0 }, { q: 0, r: 0 }, { q: 0, r: 1 }, { q: 1, r: 1 }] },
  { id: 'pistol_l', name: 'Spur',      cells: [{ q: -1, r: 0 }, { q: 0, r: 0 }, { q: 1, r: 0 }, { q: 1, r: -1 }] },
  { id: 'pistol_r', name: 'Hook',      cells: [{ q: -1, r: 0 }, { q: 0, r: 0 }, { q: 1, r: 0 }, { q: 0, r: 1 }] },
  { id: 'tri',      name: 'Crossroad', cells: [{ q: 0, r: 0 }, { q: 1, r: 0 }, { q: 0, r: -1 }, { q: -1, r: 1 }] },
  { id: 'diamond',  name: 'Bastion',   cells: [{ q: 0, r: 0 }, { q: 1, r: 0 }, { q: 1, r: -1 }, { q: 0, r: -1 }] },
  { id: 'bend_l',   name: 'Elbow',     cells: [{ q: -1, r: 0 }, { q: 0, r: 0 }, { q: 1, r: 0 }, { q: 2, r: -1 }] },
  { id: 'bend_r',   name: 'Wing',      cells: [{ q: -1, r: 0 }, { q: 0, r: 0 }, { q: 1, r: 0 }, { q: 1, r: 1 }] },
];

/**
 * Curated biome templates grouped by category (`defense` | `economy` | `terrain`)
 * so the 3-card draft always offers reliable Ridge/Stone protection alongside food, canals & hamlets.
 */
const PIECE_TEMPLATES = [
  {
    title: 'Border Rampart',
    tag: 'Wall + Quarry',
    category: 'defense',
    stoneCost: 2,
    biomes: [BIOME.RIDGE, BIOME.RIDGE, BIOME.ROAD, BIOME.PASTURE],
    preferredShapes: ['pistol_l', 'pistol_r', 'bar', 'bend_l', 'bend_r'],
    weight: 18,
  },
  {
    title: 'Stone Crag',
    tag: 'Wall + Tower',
    category: 'defense',
    stoneCost: 3,
    biomes: [BIOME.RIDGE, BIOME.RIDGE, BIOME.PASTURE, BIOME.ROAD],
    preferredShapes: ['pistol_l', 'pistol_r', 'diamond', 'arch', 'bend_l', 'bend_r'],
    weight: 16,
  },
  {
    title: 'Frontier Bastion',
    tag: 'Heavy Fort',
    category: 'defense',
    stoneCost: 4,
    biomes: [BIOME.RIDGE, BIOME.RIDGE, BIOME.WATER, BIOME.RIDGE],
    preferredShapes: ['arch', 'bar', 'bend_l', 'bend_r', 'tri'],
    weight: 10,
  },
  {
    title: 'River Valley',
    tag: 'Food + Moat',
    category: 'economy',
    stoneCost: 2,
    biomes: [BIOME.PASTURE, BIOME.PASTURE, BIOME.WATER, BIOME.ROAD],
    preferredShapes: ['worm_s', 'worm_z', 'arch', 'pistol_l', 'pistol_r'],
    weight: 20,
  },
  {
    title: 'Millet Terrace',
    tag: 'Granary Push',
    category: 'economy',
    stoneCost: 2,
    biomes: [BIOME.PASTURE, BIOME.PASTURE, BIOME.PASTURE, BIOME.ROAD],
    preferredShapes: ['diamond', 'tri', 'pistol_l', 'pistol_r', 'worm_s'],
    weight: 16,
  },
  {
    title: 'Canal Sluice',
    tag: 'River + Boats',
    category: 'terrain',
    stoneCost: 1,
    biomes: [BIOME.WATER, BIOME.WATER, BIOME.PASTURE, BIOME.ROAD],
    preferredShapes: ['bar', 'arch', 'worm_s', 'worm_z', 'bend_l'],
    weight: 18,
  },
  {
    title: 'Border Hamlet',
    tag: '+2 Workers',
    category: 'economy',
    stoneCost: 2,
    biomes: [BIOME.HAMLET, BIOME.ROAD, BIOME.PASTURE, BIOME.RIDGE],
    preferredShapes: ['tri', 'diamond', 'pistol_l', 'pistol_r'],
    weight: 24,
  },
  {
    title: 'River Village',
    tag: 'Hamlet + Canal',
    category: 'economy',
    stoneCost: 1,
    biomes: [BIOME.HAMLET, BIOME.WATER, BIOME.ROAD, BIOME.PASTURE],
    preferredShapes: ['worm_s', 'worm_z', 'pistol_l', 'pistol_r', 'bend_l'],
    weight: 16,
  },
  {
    title: 'Imperial Road',
    tag: 'Free · Reach',
    category: 'terrain',
    stoneCost: 0,
    biomes: [BIOME.ROAD, BIOME.ROAD, BIOME.RIDGE, BIOME.PASTURE],
    preferredShapes: ['bar', 'worm_s', 'worm_z', 'bend_l', 'bend_r'],
    weight: 16,
  },
  {
    title: 'Courtyard Ward',
    tag: 'City + Wall',
    category: 'economy',
    stoneCost: 3,
    biomes: [BIOME.HAMLET, BIOME.HAMLET, BIOME.RIDGE, BIOME.WATER],
    preferredShapes: ['diamond', 'pistol_l', 'pistol_r', 'tri'],
    weight: 18,
  },
];

let nextPieceUid = 1;

function pickWeighted(list, rng) {
  let total = 0;
  for (const item of list) total += item.weight;
  let roll = rng() * total;
  for (const item of list) {
    roll -= item.weight;
    if (roll <= 0) return item;
  }
  return list[list.length - 1];
}

export function generateDraftPiece(rng = Math.random, opts = {}) {
  const { forceFree = false, forceCategory = null, forceBiome = null, excludeTitles = [] } = opts;
  let pool = PIECE_TEMPLATES;
  if (forceFree) {
    pool = PIECE_TEMPLATES.filter((t) => t.stoneCost === 0);
  } else if (forceBiome) {
    const bPool = PIECE_TEMPLATES.filter(
      (t) => t.biomes.includes(forceBiome) && !excludeTitles.includes(t.title)
    );
    pool = bPool.length > 0 ? bPool : PIECE_TEMPLATES.filter((t) => t.biomes.includes(forceBiome));
  } else if (forceCategory) {
    const catPool = PIECE_TEMPLATES.filter(
      (t) => t.category === forceCategory && !excludeTitles.includes(t.title)
    );
    pool = catPool.length > 0 ? catPool : PIECE_TEMPLATES.filter((t) => t.category === forceCategory);
  } else {
    const filtered = PIECE_TEMPLATES.filter((t) => !excludeTitles.includes(t.title));
    if (filtered.length > 0) pool = filtered;
  }
  const tpl = pickWeighted(pool, rng);
  const shapeId = tpl.preferredShapes[Math.floor(rng() * tpl.preferredShapes.length)];
  const shape = TETRAHEX_SHAPES.find((s) => s.id === shapeId) || TETRAHEX_SHAPES[0];

  // Keep full 6-step unique orientation period (never reverse singleton onto center of 'tri')
  const biomes = [...tpl.biomes];
  if (rng() < 0.5 && shape.id !== 'tri') biomes.reverse();

  const cells = shape.cells.map((c, idx) => ({
    q: c.q,
    r: c.r,
    biome: biomes[idx],
  }));

  return {
    uid: nextPieceUid++,
    title: tpl.title,
    tag: tpl.tag,
    category: tpl.category,
    shapeName: shape.name,
    stoneCost: tpl.stoneCost,
    rotation: Math.floor(rng() * 6),
    cells,
  };
}

export function getPieceCellsAt(piece, anchorQ, anchorR, rotationOverride = null) {
  const rot = rotationOverride !== null ? rotationOverride : piece.rotation;
  return piece.cells.map((c) => {
    const rc = rotateHex(c.q, c.r, rot);
    return {
      q: anchorQ + rc.q,
      r: anchorR + rc.r,
      biome: c.biome,
    };
  });
}

/**
 * Evaluate emergent biome features across all active (non-destroyed) tiles.
 */
export function computeTileFeatures(tileMap) {
  const features = new Map();
  const visited = new Set();

  for (const [key] of tileMap.entries()) {
    features.set(key, {
      irrigated: false,
      granary: false,
      watchtower: false,
      fortified: false,
      quarry: false,
      courtyard: false,
      imperialCity: false,
      cityCenter: false,
      citySize: 0,
      bridge: false,
      greatWall: false,
      wallGate: false,
      wallSize: 0,
      imperialTerrace: false,
      terraceSize: 0,
      silkRoad: false,
      postStation: false,
      silkRoadSize: 0,
      clusterSize: 1,
      clusterId: 0,
    });
  }

  let nextClusterId = 1;

  for (const [key, tile] of tileMap.entries()) {
    if (visited.has(key)) continue;
    const biome = tile.biome;
    const queue = [key];
    const cluster = [];
    visited.add(key);

    while (queue.length > 0) {
      const currKey = queue.shift();
      const curr = tileMap.get(currKey);
      cluster.push({ key: currKey, tile: curr });
      for (const n of hexNeighbors(curr.q, curr.r)) {
        const nk = hexKey(n.q, n.r);
        if (!visited.has(nk)) {
          const nt = tileMap.get(nk);
          if (nt && nt.biome === biome) {
            visited.add(nk);
            queue.push(nk);
          }
        }
      }
    }

    const cid = nextClusterId++;
    const size = cluster.length;
    cluster.sort((a, b) => (a.tile.q - b.tile.q) || (a.tile.r - b.tile.r));

    for (const item of cluster) {
      const f = features.get(item.key);
      f.clusterSize = size;
      f.clusterId = cid;
    }

    if (biome === BIOME.PASTURE && size >= 3) {
      const granaryCount = Math.floor(size / 3);
      let avgQ = 0;
      let avgR = 0;
      for (const item of cluster) {
        avgQ += item.tile.q;
        avgR += item.tile.r;
      }
      avgQ /= size;
      avgR /= size;
      const byCenter = [...cluster].sort((a, b) => {
        const da = (a.tile.q - avgQ) ** 2 + (a.tile.r - avgR) ** 2;
        const db = (b.tile.q - avgQ) ** 2 + (b.tile.r - avgR) ** 2;
        return da - db || a.tile.q - b.tile.q || a.tile.r - b.tile.r;
      });
      for (let i = 0; i < granaryCount; i++) {
        features.get(byCenter[i].key).granary = true;
      }
      if (size >= 6) {
        for (const item of cluster) {
          const f = features.get(item.key);
          f.imperialTerrace = true;
          f.terraceSize = size;
        }
      }
    }

    if (biome === BIOME.RIDGE) {
      if (size === 1) {
        features.get(cluster[0].key).quarry = true;
      } else {
        // Spaced beacon towers along walls: 2-4 ridges = 1 tower, 5-7 = 2 towers, 8+ = 3 towers
        const towerCount = Math.max(1, Math.floor((size + 1) / 3));
        const chosen = new Set();
        for (let i = 0; i < towerCount; i++) {
          const idx = Math.min(size - 1, Math.floor(((i + 0.5) * size) / towerCount));
          chosen.add(idx);
        }
        cluster.forEach((item, idx) => {
          const f = features.get(item.key);
          if (chosen.has(idx)) {
            f.watchtower = true;
            if (size >= 3) f.fortified = true;
          } else {
            f.quarry = true;
          }
          // The Great Wall (長城): strictly 9+ connected Ridges (Roads can NEVER fake a wall!)
          if (size >= 9) {
            f.greatWall = true;
            f.wallSize = size;
          }
        });
      }
    }

    if (biome === BIOME.HAMLET && size >= 2) {
      for (const item of cluster) {
        features.get(item.key).courtyard = true;
      }
      if (size >= 6) {
        let avgQ = 0;
        let avgR = 0;
        for (const item of cluster) {
          avgQ += item.tile.q;
          avgR += item.tile.r;
        }
        avgQ /= size;
        avgR /= size;
        const byCenter = [...cluster].sort((a, b) => {
          const da = (a.tile.q - avgQ) ** 2 + (a.tile.r - avgR) ** 2;
          const db = (b.tile.q - avgQ) ** 2 + (b.tile.r - avgR) ** 2;
          return da - db || a.tile.q - b.tile.q || a.tile.r - b.tile.r;
        });
        for (const item of cluster) {
          const f = features.get(item.key);
          f.imperialCity = true;
          f.citySize = size;
        }
        features.get(byCenter[0].key).cityCenter = true;
      }
    }
  }

  for (const [key, tile] of tileMap.entries()) {
    const f = features.get(key);
    let waterAdj = 0;
    let landAdj = 0;
    let ridgeAdj = 0;
    let roadAdj = 0;
    let hamletAdj = 0;
    const roadDirs = [];
    for (let d = 0; d < 6; d++) {
      const n = HEX_DIRS[d];
      const nt = tileMap.get(hexKey(tile.q + n.q, tile.r + n.r));
      if (!nt) continue;
      if (nt.biome === BIOME.WATER) waterAdj++;
      else {
        landAdj++;
        if (nt.biome === BIOME.RIDGE) ridgeAdj++;
        if (nt.biome === BIOME.ROAD) {
          roadAdj++;
          roadDirs.push(d);
        }
        if (nt.biome === BIOME.HAMLET) hamletAdj++;
      }
    }
    if (tile.biome === BIOME.PASTURE && waterAdj > 0) f.irrigated = true;
    if (f.watchtower && waterAdj > 0) f.fortified = true;
    if (tile.biome === BIOME.WATER && landAdj >= 2) f.bridge = true;
    // Step 3 Emergent Buildings:
    // Scholar Pavilion (Shūyuàn): Hamlet nestled between mountain (Ridge) & water (Canal)!
    if (tile.biome === BIOME.HAMLET && waterAdj > 0 && ridgeAdj > 0) f.pavilion = true;
    // Imperial Stable: deliberate cavalry paddock — Pasture (non-Granary) touching 3+ Roads, or 2+ Roads & a Hamlet!
    if (tile.biome === BIOME.PASTURE && !f.granary && (roadAdj >= 3 || (roadAdj >= 2 && hamletAdj >= 1))) {
      f.stable = true;
    }
    // Great Wall Gate (關門): a Great Wall Ridge (non-Watchtower) flanked by Roads on two NON-ADJACENT sides!
    if (tile.biome === BIOME.RIDGE && f.greatWall && !f.watchtower && roadDirs.length >= 2) {
      let hasCrossing = false;
      for (let i = 0; i < roadDirs.length && !hasCrossing; i++) {
        for (let j = i + 1; j < roadDirs.length; j++) {
          const diff = Math.abs(roadDirs[i] - roadDirs[j]);
          const circ = Math.min(diff, 6 - diff);
          if (circ >= 2) {
            hasCrossing = true;
            break;
          }
        }
      }
      if (hasCrossing) f.wallGate = true;
    }
  }

  // The Silk Road (絲路): 7+ connected Roads, seamlessly passing through Great Wall Gates (關門)!
  const silkVisited = new Set();
  for (const [key, tile] of tileMap.entries()) {
    const f0 = features.get(key);
    if (silkVisited.has(key) || (tile.biome !== BIOME.ROAD && !f0?.wallGate)) continue;
    const q = [key];
    const comp = [];
    const roadItems = [];
    silkVisited.add(key);
    while (q.length > 0) {
      const ck = q.shift();
      const ct = tileMap.get(ck);
      comp.push(ck);
      if (ct.biome === BIOME.ROAD) roadItems.push({ key: ck, tile: ct });
      for (const n of hexNeighbors(ct.q, ct.r)) {
        const nk = hexKey(n.q, n.r);
        if (silkVisited.has(nk)) continue;
        const nt = tileMap.get(nk);
        const nf = features.get(nk);
        if (nt && (nt.biome === BIOME.ROAD || nf?.wallGate)) {
          silkVisited.add(nk);
          q.push(nk);
        }
      }
    }
    if (roadItems.length >= 7) {
      let avgQ = 0;
      let avgR = 0;
      for (const item of roadItems) {
        avgQ += item.tile.q;
        avgR += item.tile.r;
      }
      avgQ /= roadItems.length;
      avgR /= roadItems.length;
      roadItems.sort((a, b) => {
        const da = (a.tile.q - avgQ) ** 2 + (a.tile.r - avgR) ** 2;
        const db = (b.tile.q - avgQ) ** 2 + (b.tile.r - avgR) ** 2;
        return da - db || a.tile.q - b.tile.q || a.tile.r - b.tile.r;
      });
      for (const ck of comp) {
        const cf = features.get(ck);
        cf.silkRoad = true;
        cf.silkRoadSize = roadItems.length;
      }
      features.get(roadItems[0].key).postStation = true;
    }
  }

  // Beacon Relay Chain: Watchtowers within 6 hexes of another Watchtower link signals!
  const towerKeys = [];
  for (const [k, f] of features.entries()) {
    if (f.watchtower) towerKeys.push(k);
  }
  for (let i = 0; i < towerKeys.length; i++) {
    const tA = tileMap.get(towerKeys[i]);
    const fA = features.get(towerKeys[i]);
    for (let j = i + 1; j < towerKeys.length; j++) {
      const tB = tileMap.get(towerKeys[j]);
      const fB = features.get(towerKeys[j]);
      if (hexDist(tA.q, tA.r, tB.q, tB.r) <= 6) {
        fA.beaconRelay = true;
        fB.beaconRelay = true;
        if (!fA.relayPeers) fA.relayPeers = [];
        fA.relayPeers.push({ q: tB.q, r: tB.r });
      }
    }
  }

  return features;
}

/**
 * Detect connected Canal waterways linking 2+ distinct Hubs (Hamlets or Granaries)
 * so we can float charming toy sampan boats along those exact river hexes!
 * Returns array of { id, path: [{q, r}...] }.
 */
export function findWaterwayRoutes(tileMap, features) {
  const waterVisited = new Set();
  const routes = [];

  for (const [key, tile] of tileMap.entries()) {
    if (tile.destroyed || tile.biome !== BIOME.WATER || waterVisited.has(key)) continue;

    // BFS this connected water body
    const comp = new Map();
    const q = [tile];
    waterVisited.add(key);
    comp.set(key, tile);

    while (q.length > 0) {
      const cur = q.shift();
      for (const n of hexNeighbors(cur.q, cur.r)) {
        const nk = hexKey(n.q, n.r);
        if (waterVisited.has(nk)) continue;
        const nt = tileMap.get(nk);
        if (nt && !nt.destroyed && nt.biome === BIOME.WATER) {
          waterVisited.add(nk);
          comp.set(nk, nt);
          q.push(nt);
        }
      }
    }

    if (comp.size < 2) continue;

    // Find all distinct docking water hexes adjacent to a Hamlet or Granary
    const dockHubs = []; // { waterKey, hubKey }
    const seenHubs = new Set();
    for (const [wk, wt] of comp.entries()) {
      for (const n of hexNeighbors(wt.q, wt.r)) {
        const nk = hexKey(n.q, n.r);
        if (seenHubs.has(nk)) continue;
        const nt = tileMap.get(nk);
        if (!nt || nt.destroyed) continue;
        const nf = features.get(nk);
        const isHub = nt.biome === BIOME.HAMLET || Boolean(nf?.granary);
        if (isHub) {
          seenHubs.add(nk);
          dockHubs.push({ waterKey: wk, hubKey: nk, q: wt.q, r: wt.r });
        }
      }
    }

    // Need at least 2 distinct hubs touching this waterway, on distinct water hexes (or len >= 2)
    if (dockHubs.length >= 2) {
      // Pick the two farthest dock hexes along the waterway
      let bestPair = null;
      let bestPath = null;
      for (let i = 0; i < dockHubs.length; i++) {
        for (let j = i + 1; j < dockHubs.length; j++) {
          const path = bfsWaterPath(dockHubs[i].waterKey, dockHubs[j].waterKey, comp);
          if (path && path.length >= 2 && (!bestPath || path.length > bestPath.length)) {
            bestPath = path;
            bestPair = [dockHubs[i].hubKey, dockHubs[j].hubKey];
          }
        }
      }
      if (bestPath) {
        routes.push({
          id: bestPair.sort().join('->'),
          path: bestPath,
        });
      }
    }
  }

  return routes;
}

function bfsWaterPath(startKey, goalKey, waterComp) {
  if (startKey === goalKey) return [parseHexKey(startKey)];
  const queue = [startKey];
  const prev = new Map([[startKey, null]]);
  while (queue.length > 0) {
    const cur = queue.shift();
    if (cur === goalKey) {
      const out = [];
      let k = cur;
      while (k) {
        out.push(parseHexKey(k));
        k = prev.get(k);
      }
      out.reverse();
      return out;
    }
    const ct = waterComp.get(cur);
    for (const n of hexNeighbors(ct.q, ct.r)) {
      const nk = hexKey(n.q, n.r);
      if (waterComp.has(nk) && !prev.has(nk)) {
        prev.set(nk, cur);
        queue.push(nk);
      }
    }
  }
  return null;
}

export function validatePlacement(cells, tileMap, landmarkKeys, maxRadius = Infinity) {
  let touchesBuilt = false;
  let touchesUnbuilt = false;
  let touchesRazed = false;
  for (const c of cells) {
    if (Number.isFinite(maxRadius) && hexDist(0, 0, c.q, c.r) > maxRadius) {
      return { valid: false, reason: 'Outside frontier bounds' };
    }
    const k = hexKey(c.q, c.r);
    if (tileMap.has(k)) {
      return { valid: false, reason: 'Overlaps existing tile' };
    }
    if (landmarkKeys.has(k)) {
      return { valid: false, reason: 'Cannot build on top of a Landmark' };
    }
    if (!touchesBuilt) {
      for (const n of hexNeighbors(c.q, c.r)) {
        const nt = tileMap.get(hexKey(n.q, n.r));
        if (!nt) continue;
        if (nt.built && !nt.destroyed) {
          touchesBuilt = true;
          break;
        }
        if (!nt.built) touchesUnbuilt = true;
        else if (nt.destroyed) touchesRazed = true;
      }
    }
  }
  if (!touchesBuilt) {
    if (touchesUnbuilt) return { valid: false, reason: 'Wait for adjacent tile to finish building' };
    if (touchesRazed) return { valid: false, reason: 'Rebuild adjacent razed tile first' };
    return { valid: false, reason: 'Must connect to built settlement' };
  }
  return { valid: true, reason: '' };
}

export function previewPlacementSynergies(cells, tileMap, _currentFeatures, steles, relics = [], getVeinFn = null, veinSight = 0) {
  const beforeMap = new Map();
  for (const [k, t] of tileMap.entries()) {
    if (!t.destroyed) beforeMap.set(k, t);
  }
  const beforeFeatures = computeTileFeatures(beforeMap);
  const beforeRoutes = findWaterwayRoutes(beforeMap, beforeFeatures).length;

  const afterMap = new Map(beforeMap);
  const newKeys = new Set();
  for (const c of cells) {
    const k = hexKey(c.q, c.r);
    afterMap.set(k, { q: c.q, r: c.r, biome: c.biome, built: true, destroyed: false });
    newKeys.add(k);
  }
  const afterFeatures = computeTileFeatures(afterMap);
  const afterRoutes = findWaterwayRoutes(afterMap, afterFeatures).length;

  let newTowers = 0;
  let newFortified = 0;
  let newGranaries = 0;
  let newIrrigated = 0;
  let newCourtyards = 0;
  let claimsJade = 0;
  let claimsCinnabar = 0;
  const effects = [];

  for (const c of cells) {
    if (getVeinFn && veinSight >= 1) {
      const v = getVeinFn(c.q, c.r);
      if (v && v.tier <= veinSight && c.biome !== BIOME.WATER) {
        if (v.kind === 'jade') {
          claimsJade++;
          effects.push({ q: c.q, r: c.r, key: hexKey(c.q, c.r), isNeighbor: false, kind: 'jade', label: '◆ JADE VEIN' });
        } else if (v.kind === 'iron' || v.kind === 'cinnabar') {
          claimsCinnabar++;
          effects.push({ q: c.q, r: c.r, key: hexKey(c.q, c.r), isNeighbor: false, kind: 'cinnabar', label: '◆ IRON VEIN' });
        } else if (v.kind === 'star_iron') {
          claimsCinnabar++;
          effects.push({ q: c.q, r: c.r, key: hexKey(c.q, c.r), isNeighbor: false, kind: 'jade', label: '★ STAR-IRON VEIN' });
        }
      }
    }
  }

  for (const [k, nf] of afterFeatures.entries()) {
    const of = beforeFeatures.get(k);
    const tile = afterMap.get(k);
    const isNeighbor = !newKeys.has(k);

    if (nf.watchtower && (!of || !of.watchtower)) {
      newTowers++;
      effects.push({
        q: tile.q, r: tile.r, key: k, isNeighbor,
        kind: nf.fortified ? 'fortified_tower' : 'watchtower',
        label: nf.fortified ? '▲ FORTIFIED TOWER' : '▲ WATCHTOWER',
      });
    } else if (nf.watchtower && nf.fortified && of && of.watchtower && !of.fortified) {
      newFortified++;
      effects.push({
        q: tile.q, r: tile.r, key: k, isNeighbor,
        kind: 'fortified_upgrade',
        label: '▲ FORTIFIED (2×)',
      });
    }

    if (nf.granary && (!of || !of.granary)) {
      newGranaries++;
      effects.push({
        q: tile.q, r: tile.r, key: k, isNeighbor,
        kind: 'granary',
        label: '▲ GRANARY',
      });
    }

    if (nf.irrigated && (!of || !of.irrigated)) {
      newIrrigated++;
      effects.push({
        q: tile.q, r: tile.r, key: k, isNeighbor,
        kind: 'irrigated',
        label: '✦ 2× CROPS',
      });
    }

    if (nf.courtyard && (!of || !of.courtyard)) {
      newCourtyards++;
      if (isNeighbor) {
        effects.push({
          q: tile.q, r: tile.r, key: k, isNeighbor,
          kind: 'courtyard',
          label: '▲ COURTYARD',
        });
      }
    }

    if (nf.pavilion && (!of || !of.pavilion)) {
      effects.push({ q: tile.q, r: tile.r, key: k, isNeighbor, kind: 'stele', label: '★ SCHOLAR PAVILION (+35%)' });
    }
    if (nf.stable && (!of || !of.stable)) {
      effects.push({ q: tile.q, r: tile.r, key: k, isNeighbor, kind: 'granary', label: '🐎 IMPERIAL STABLE' });
    }
    if (nf.beaconRelay && (!of || !of.beaconRelay)) {
      effects.push({ q: tile.q, r: tile.r, key: k, isNeighbor, kind: 'tower', label: '✦ BEACON RELAY (+15%)' });
    }
    if (nf.wallGate && (!of || !of.wallGate)) {
      effects.push({ q: tile.q, r: tile.r, key: k, isNeighbor, kind: 'fortified_tower', label: '關門 GREAT WALL GATE' });
    }
    if (nf.greatWall && (!of || !of.greatWall)) {
      effects.push({ q: tile.q, r: tile.r, key: k, isNeighbor, kind: 'fortified_tower', label: '長城 THE GREAT WALL' });
    }
    if (nf.imperialCity && (!of || !of.imperialCity)) {
      effects.push({ q: tile.q, r: tile.r, key: k, isNeighbor, kind: 'courtyard', label: '京城 IMPERIAL CITY' });
    }
    if (nf.imperialTerrace && (!of || !of.imperialTerrace)) {
      effects.push({ q: tile.q, r: tile.r, key: k, isNeighbor, kind: 'granary', label: '皇田 IMPERIAL TERRACES' });
    }
    if (nf.silkRoad && (!of || !of.silkRoad)) {
      effects.push({ q: tile.q, r: tile.r, key: k, isNeighbor, kind: 'stele', label: '絲路 THE SILK ROAD' });
    }
  }

  const steleLinks = [];
  for (const stele of steles) {
    if (stele.connected) continue;
    for (const n of hexNeighbors(stele.q, stele.r)) {
      const nk = hexKey(n.q, n.r);
      if (newKeys.has(nk)) {
        steleLinks.push({ fromQ: n.q, fromR: n.r, stele });
        effects.push({
          q: stele.q, r: stele.r, key: stele.key, isNeighbor: true,
          kind: 'stele',
          label: '✦ CONNECTS STELE',
        });
        break;
      }
    }
  }

  let connectsRelic = false;
  for (const relic of relics) {
    if (!relic.discovered || relic.connected || relic.excavated) continue;
    for (const n of hexNeighbors(relic.q, relic.r)) {
      const nk = hexKey(n.q, n.r);
      if (newKeys.has(nk)) {
        connectsRelic = true;
        steleLinks.push({ fromQ: n.q, fromR: n.r, stele: relic });
        effects.push({
          q: relic.q, r: relic.r, key: relic.key, isNeighbor: true,
          kind: 'relic',
          label: relic.isAntiquity ? '◈ ANTIQUITY SITE' : '◈ EXCAVATE RUIN',
        });
        break;
      }
    }
  }

  const newWaterway = afterRoutes > beforeRoutes;

  const tags = [];
  if (connectsRelic) tags.push('◈ Connects Ruin!');
  if (steleLinks.length > 0 && !connectsRelic) tags.push('✦ Connects Stele!');
  if (claimsJade > 0) tags.push(`◆ +${claimsJade} Jade Vein`);
  if (claimsCinnabar > 0) tags.push(`◆ +${claimsCinnabar} Mineral Vein`);
  if (newTowers > 0) tags.push(`+${newTowers} Watchtower`);
  if (newFortified > 0) tags.push(`+${newFortified} Fortified`);
  if (newGranaries > 0) tags.push(`+${newGranaries} Granary`);
  if (newIrrigated > 0) tags.push(`+${newIrrigated} Irrigated (2×)`);
  if (newCourtyards > 0) tags.push('+Courtyard');
  if (effects.some((e) => e.label.includes('IMPERIAL TERRACES'))) tags.unshift('皇田 IMPERIAL TERRACES!');
  if (effects.some((e) => e.label.includes('THE SILK ROAD'))) tags.unshift('絲路 THE SILK ROAD!');
  if (effects.some((e) => e.label.includes('GREAT WALL GATE'))) tags.unshift('關門 Great Wall Gate!');
  if (effects.some((e) => e.label.includes('IMPERIAL CITY'))) tags.unshift('京城 IMPERIAL CITY!');
  if (effects.some((e) => e.label.includes('THE GREAT WALL'))) tags.unshift('長城 THE GREAT WALL!');
  if (effects.some((e) => e.label.includes('SCHOLAR PAVILION'))) tags.push('★ Scholar Pavilion (+35%)');
  if (effects.some((e) => e.label.includes('IMPERIAL STABLE'))) tags.push('🐎 Imperial Stable');
  if (effects.some((e) => e.label.includes('BEACON RELAY'))) tags.push('✦ Beacon Relay');
  if (newWaterway) tags.push('⛵ Canal Trade Boat!');

  return { tags, effects, steleLinks, afterFeatures };
}

/**
 * Dijkstra flow-field for Steppe Cavalry riding toward the settlement.
 * - WATER / CANALS are IMPASSABLE to cavalry (cost = Infinity, never traversed)!
 *   Horses MUST ride all the way around rivers/canals!
 * - RIDGES are heavy barriers (cost = 18.0), strongly funneling cavalry around walls!
 * - Open steppe & Roads: cost 1.0.
 */
export function buildCavalryFlowField(tileMap, arenaRadius = 23, features = null) {
  const dist = new Map();
  const next = new Map();
  const pq = [];

  for (const [key, tile] of tileMap.entries()) {
    if (!tile.built || tile.destroyed || tile.biome === BIOME.WATER) continue;
    let seedCost = null;
    if (tile.biome === BIOME.HAMLET) seedCost = 0;
    else if (tile.biome === BIOME.PASTURE) seedCost = 0.6;
    if (seedCost !== null) {
      dist.set(key, seedCost);
      pq.push({ q: tile.q, r: tile.r, cost: seedCost });
    }
  }

  if (pq.length === 0) {
    for (const [key, tile] of tileMap.entries()) {
      if (tile.built && !tile.destroyed && tile.biome !== BIOME.WATER) {
        dist.set(key, 0);
        pq.push({ q: tile.q, r: tile.r, cost: 0 });
      }
    }
  }

  const stepCost = (q, r) => {
    const t = tileMap.get(hexKey(q, r));
    // Empty steppe, unbuilt blueprints, and razed ruins are all freely rideable!
    if (!t || !t.built || t.destroyed) return 1.0;
    switch (t.biome) {
      case BIOME.WATER: return Infinity; // Hard barrier: steppe cavalry CANNOT cross rivers!
      case BIOME.RIDGE: return features?.get(hexKey(q, r))?.greatWall ? 34.0 : 18.0; // Great Wall funnels hordes dramatically!
      case BIOME.ROAD: return 0.9;
      case BIOME.PASTURE: return 1.3;
      case BIOME.HAMLET: return 1.3;
      default: return 1.0;
    }
  };

  while (pq.length > 0) {
    let bestIdx = 0;
    for (let i = 1; i < pq.length; i++) {
      if (pq[i].cost < pq[bestIdx].cost) bestIdx = i;
    }
    const curr = pq.splice(bestIdx, 1)[0];
    const ck = hexKey(curr.q, curr.r);
    if (curr.cost > (dist.get(ck) ?? Infinity)) continue;

    for (const n of hexNeighbors(curr.q, curr.r)) {
      if (hexDist(0, 0, n.q, n.r) > arenaRadius) continue;
      const sc = stepCost(n.q, n.r);
      if (!Number.isFinite(sc)) continue; // Impassable river!
      const nk = hexKey(n.q, n.r);
      const c = curr.cost + sc;
      if (c < (dist.get(nk) ?? Infinity)) {
        dist.set(nk, c);
        next.set(nk, { q: curr.q, r: curr.r });
        pq.push({ q: n.q, r: n.r, cost: c });
      }
    }
  }

  return { dist, next };
}

/**
 * Trace a sample path along the cavalry flow-field from an incoming compass angle
 * so the player can visually see how Rivers and Ridges bend the horde's charge!
 */
export function traceCavalryPreviewPath(sectorAngle, cavalryFlow, spawnWorldRadius = 26.5, maxSteps = 30) {
  const startX = Math.cos(sectorAngle) * spawnWorldRadius;
  const startZ = Math.sin(sectorAngle) * spawnWorldRadius;
  let cur = worldToHex(startX, startZ);
  let tries = 0;
  while (!cavalryFlow.next.has(hexKey(cur.q, cur.r)) && tries < 12) {
    const wp = hexToWorld(cur.q, cur.r);
    cur = worldToHex(wp.x * 0.88, wp.z * 0.88);
    tries++;
  }

  const pts = [];
  const seen = new Set();
  for (let i = 0; i < maxSteps; i++) {
    const k = hexKey(cur.q, cur.r);
    if (seen.has(k)) break;
    seen.add(k);
    pts.push(hexToWorld(cur.q, cur.r));
    const nxt = cavalryFlow.next.get(k);
    if (!nxt) break;
    cur = nxt;
  }
  return pts;
}

/**
 * Shortest path for a Villager / Pikeman walking within the settlement.
 * Roads are fastest (0.65), Water is slow (2.5 — only crossed via bridges), Land = 1.0.
 */
export function findVillagerPath(startQ, startR, goalQ, goalR, tileMap, steleKeys = null, features = null) {
  const startKey = hexKey(startQ, startR);
  const goalKey = hexKey(goalQ, goalR);
  if (startKey === goalKey) return [{ q: goalQ, r: goalR }];

  const open = [{ q: startQ, r: startR, g: 0, f: hexDist(startQ, startR, goalQ, goalR) }];
  const gScore = new Map([[startKey, 0]]);
  const cameFrom = new Map();

  while (open.length > 0) {
    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) {
      if (open[i].f < open[bestIdx].f) bestIdx = i;
    }
    const curr = open.splice(bestIdx, 1)[0];
    const ck = hexKey(curr.q, curr.r);
    if (ck === goalKey) {
      const path = [];
      let cur = ck;
      while (cur && cur !== startKey) {
        path.push(parseHexKey(cur));
        cur = cameFrom.get(cur);
      }
      path.reverse();
      return path;
    }

    for (const n of hexNeighbors(curr.q, curr.r)) {
      const nk = hexKey(n.q, n.r);
      const tile = tileMap.get(nk);
      const isGoalStele = nk === goalKey && steleKeys && steleKeys.has(nk);
      if (!tile && !isGoalStele) continue;

      let moveCost = 1.0;
      if (tile) {
        if (tile.biome === BIOME.ROAD) moveCost = features?.get(nk)?.silkRoad ? 0.48 : 0.65;
        else if (tile.biome === BIOME.WATER) {
          // Cross bridged canals reasonably; strongly avoid unbridged open water so workers don't walk on water
          const hasBridge = features?.get(nk)?.bridge;
          moveCost = hasBridge ? 1.8 : 14.0;
        } else if (tile.biome === BIOME.RIDGE) {
          // Great Wall Gates pass through at full Road/Silk Road speed; battlements stride at near-Road speed!
          const rf = features?.get(nk);
          moveCost = rf?.wallGate ? (rf.silkRoad ? 0.48 : 0.65) : rf?.greatWall ? 0.70 : 1.25;
        }
      }

      const ng = curr.g + moveCost;
      if (ng < (gScore.get(nk) ?? Infinity)) {
        gScore.set(nk, ng);
        cameFrom.set(nk, ck);
        open.push({
          q: n.q,
          r: n.r,
          g: ng,
          f: ng + hexDist(n.q, n.r, goalQ, goalR) * 0.65,
        });
      }
    }
  }

  return [{ q: goalQ, r: goalR }];
}
