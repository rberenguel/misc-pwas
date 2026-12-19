/**
 * GUĀN — Infinite Procedural Frontier Artifact Naming & Endless Outer Relic Generator.
 *
 * Uses the bijective coprime shuffle architecture from `misc-pwas/find-it/grid.js`
 * (24×24 = 576 two-word names + 24×24×24 = 13,824 three-word names + Era suffixes)
 * tailored to early-Chinese frontier scroll relics, Antiquities, and Mending Stones.
 */

import { hexKey } from './hex.js';
import { makeRng } from './washi.js';

const ARTIFACT_ADJ = [
  'Sunken', 'Whispering', 'Weathered', 'Gilded', 'Ashen', 'Verdant',
  'Lunar', 'Crimson', 'Ebon', 'Forgotten', 'Fractured', 'Luminous',
  'Hollow', 'Crystalline', 'Shrouded', 'Buried', 'Imperial', 'Wandering',
  'Silent', 'Mossy', 'Celestial', 'Carved', 'Ancient', 'Veiled',
];

const ARTIFACT_MOD = [
  'Jade', 'Bronze', 'Lacquer', 'Inkstone', 'Ivory', 'Amber',
  'Dragon', 'Lotus', 'Cloud', 'Star', 'River', 'Steppe',
  'Iron', 'Silk', 'Ochre', 'Frost', 'Dusk', 'Dawn',
  'Ember', 'Basalt', 'Bamboo', 'Phoenix', 'Seal', 'Scroll',
];

const ARTIFACT_NOUN = [
  'Bell', 'Mirror', 'Censer', 'Astrolabe', 'Compass', 'Tablet',
  'Seal', 'Vessel', 'Chalice', 'Lantern', 'Drum', 'Chime',
  'Armillary', 'Scroll', 'Plaque', 'Urn', 'Scepter', 'Mask',
  'Diadem', 'Gate', 'Stele', 'Pagoda', 'Loom', 'Orrery',
];

const ARTIFACT_KANJI = [
  '鐘', '鏡', '爐', '儀', '盤', '碑',
  '印', '鼎', '爵', '燈', '鼓', '磬',
  '渾', '卷', '匾', '壺', '圭', '面',
  '冠', '門', '柱', '塔', '機', '樞',
];

const STORY_TEMPLATES = [
  (name, zone) => `Half-submerged beneath drifted loess in the ${zone}, your scholars brush dust from ${name}. Fine seal-script curls across its rim, humming faintly against the wind.`,
  (name, zone) => `Behind collapsed masonry on the edge of the ${zone} lies ${name}, sealed inside a lacquered cedar vault untouched since an older dynasty held this pass.`,
  (name, zone) => `Following faint ley-lines across the ${zone}, your expedition uncovers ${name} resting atop a carved plinth of dark river-stone.`,
  (name, zone) => `Wind-scoured flagstones in the ${zone} conceal a sunken archive chamber holding ${name}, wrapped in faded silk and smelling of pine smoke.`,
];

/**
 * Deterministic infinite unique artifact naming (ported from find-it/grid.js bijective coprime shuffle).
 */
export function getFrontierArtifactName(index) {
  const idx = Math.max(0, Math.floor(index || 0));
  const nA = ARTIFACT_ADJ.length; // 24
  const nM = ARTIFACT_MOD.length; // 24
  const nN = ARTIFACT_NOUN.length; // 24
  const twoWordCap = nA * nN;        // 576
  const threeWordCap = nA * nM * nN; // 13,824

  if (idx < twoWordCap) {
    const k = (idx * 173 + 11) % twoWordCap;
    const a = k % nA;
    const n = Math.floor(k / nA);
    return {
      name: `The ${ARTIFACT_ADJ[a]} ${ARTIFACT_NOUN[n]}`,
      kanji: ARTIFACT_KANJI[n],
    };
  }

  const idx3 = idx - twoWordCap;
  const era = Math.floor(idx3 / threeWordCap);
  const k3 = ((idx3 % threeWordCap) * 4099 + 37) % threeWordCap; // gcd(4099, 13824) = 1
  const a = k3 % nA;
  const m = Math.floor(k3 / nA) % nM;
  const n = Math.floor(k3 / (nA * nM));
  const base = `The ${ARTIFACT_ADJ[a]} ${ARTIFACT_MOD[m]} ${ARTIFACT_NOUN[n]}`;
  return {
    name: era > 0 ? `${base} · Era ${era + 1}` : base,
    kanji: ARTIFACT_KANJI[n],
  };
}

/**
 * Convert polar angle & hex radius into an integer axial (q, r) coordinate on that ring.
 */
function polarToAxialOnRing(angle, radius) {
  const wx = Math.cos(angle) * radius * 1.5;
  const wz = Math.sin(angle) * radius * 1.5;
  const qf = (2 / 3) * wx;
  const rf = (-1 / 3) * wx + (Math.sqrt(3) / 3) * wz;
  const sf = -qf - rf;
  let q = Math.round(qf);
  let r = Math.round(rf);
  let s = Math.round(sf);
  const qd = Math.abs(q - qf);
  const rd = Math.abs(r - rf);
  const sd = Math.abs(s - sf);
  if (qd > rd && qd > sd) q = -r - s;
  else if (rd > sd) r = -q - s;
  return { q, r };
}

/**
 * Generate an entire procedural outer ring of endless frontier landmarks at `ringIndex` (1, 2, 3...)
 * corresponding to radii 16, 22, 28, 34, ...
 * Includes procedural Antiquities of the World, Ruins, and Mending Hole-Filler Stones!
 */
export function generateOuterFrontierRing(ringIndex, worldSeed, occupiedKeys) {
  const radius = 15 + ringIndex * 6; // Ring 1 = r21, Ring 2 = r27, Ring 3 = r33...
  const rng = makeRng(worldSeed + ringIndex * 7919 + 313);
  const count = 4 + Math.min(3, Math.floor(ringIndex / 2)); // 4–7 landmarks per expanding outer ring
  const results = [];
  const baseOffset = (ringIndex - 1) * 7;

  for (let i = 0; i < count; i++) {
    const baseAngle = ((i + 0.35 + (ringIndex % 2) * 0.45) / count) * Math.PI * 2;
    const jitter = (rng() - 0.5) * 0.42;
    const dist = radius + Math.round((rng() - 0.5) * 2);
    let pos = polarToAxialOnRing(baseAngle + jitter, dist);
    let key = hexKey(pos.q, pos.r);

    // Avoid colliding with any existing landmark or claimed tile
    let tries = 0;
    while (occupiedKeys.has(key) && tries < 8) {
      pos = { q: pos.q + 1, r: pos.r - (tries % 2) };
      key = hexKey(pos.q, pos.r);
      tries++;
    }
    if (occupiedKeys.has(key)) continue;
    occupiedKeys.add(key);

    const artIndex = baseOffset + i;
    const isPatchRelic = i % 3 === 2;
    const isAntiquity = !isPatchRelic && (i === 0 || rng() < 0.45);
    const zoneLabel = dist >= 22 ? 'Far Horizon' : 'Deep Frontier';

    if (isPatchRelic) {
      const patchGrant = 2 + Math.min(2, Math.floor(ringIndex / 2));
      const { name, kanji } = getFrontierArtifactName(artIndex + 300);
      results.push({
        id: `proc_patch_${ringIndex}_${i}`,
        q: pos.q,
        r: pos.r,
        key,
        kanji: ['補', '填', '平'][i % 3],
        name: `Mending Cache: ${name}`,
        isAntiquity: false,
        isPatchRelic: true,
        patchGrant,
        procedural: true,
        ringIndex,
        discovered: true,
        connected: false,
        progress: 0,
        excavated: false,
        story: `Surveyor vaults beneath ${name} yield ${patchGrant} single-hex earth seals.`,
        choices: [],
      });
      void kanji;
    } else {
      const { name, kanji } = getFrontierArtifactName(artIndex);
      const storyFn = STORY_TEMPLATES[(ringIndex + i) % STORY_TEMPLATES.length];
      const jadeAmt = (isAntiquity ? 4 : 2) + Math.min(4, ringIndex);
      const ironAmt = (isAntiquity ? 3 : 2) + Math.min(3, Math.floor(ringIndex / 2));
      const starAmt = isAntiquity ? 2 + Math.min(3, Math.floor(ringIndex / 2)) : 1;

      results.push({
        id: `proc_relic_${ringIndex}_${i}`,
        q: pos.q,
        r: pos.r,
        key,
        kanji,
        name: isAntiquity ? `Antiquity: ${name}` : name,
        isAntiquity,
        isPatchRelic: false,
        procedural: true,
        ringIndex,
        discovered: true,
        connected: false,
        progress: 0,
        excavated: false,
        story: storyFn(name, zoneLabel),
        choices: [
          {
            id: `proc_forge_${ringIndex}_${i}`,
            kind: 'proc_forge',
            jadeAmt,
            ironAmt,
            starAmt,
            title: isAntiquity ? 'Temper with Celestial Fire' : 'Recover the Relic Hoard',
            desc: `Gain +${jadeAmt} Jade, +${ironAmt} Iron${starAmt > 0 ? `, +${starAmt} Star-Iron` : ''}, +1 Hole Patch & unlock Star-Iron Sight if not yet seen.`,
          },
          {
            id: `proc_chronicle_${ringIndex}_${i}`,
            kind: 'proc_chronicle',
            jadeAmt: Math.max(2, jadeAmt - 1),
            starAmt: starAmt + 1,
            title: 'Enshrine in the Imperial Archive',
            desc: `Gain +${Math.max(2, jadeAmt - 1)} Jade, +${starAmt + 1} Star-Iron, +2 Villagers & +2 permanent Worker cap (+1 Hole Patch).`,
          },
        ],
      });
    }
  }

  return results;
}
