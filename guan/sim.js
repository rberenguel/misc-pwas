/**
 * GUĀN — Real-Time Settlement, Autonomous Villager/Pikeman, Canal Boat & Steppe Horde Simulation.
 */

import {
  BIOME,
  BIOME_INFO,
  hexKey,
  hexDist,
  hexNeighbors,
  hexToWorld,
  worldToHex,
  getDepthZone,
  getVeinAt,
  generateDraftPiece,
  getPieceCellsAt,
  computeTileFeatures,
  findWaterwayRoutes,
  validatePlacement,
  previewPlacementSynergies,
  buildCavalryFlowField,
  traceCavalryPreviewPath,
  findVillagerPath,
} from './hex.js';
import { generateOuterFrontierRing } from './relics.js';

export const ROLES = ['harvest', 'build', 'garrison', 'scholar'];

const STELE_DEFS_FAST = [
  { id: 'bow',     q: 6,   r: -7,  name: 'Stele of the Hornbow',  boon: '+35% Watchtower range & arrow damage', color: 0xb88424 },
  { id: 'earth',   q: -7,  r: 1,   name: 'Stele of Rammed Earth', boon: '+50% wall durability & rebuild speed', color: 0xa44e32 },
  { id: 'sluice',  q: 7,   r: -1,  name: 'Stele of Canal Locks',  boon: '+50% Pasture yield & faster births',   color: 0x2c7a7e },
  { id: 'courier', q: -5,  r: 8,   name: 'Stele of Swift Riders', boon: '+35% villager & pikeman speed',        color: 0x4b7f3e },
];

// Long Frontier & Zen staggered expedition: 2 Mid-Frontier steles (r 9-10) + 2 Deep Frontier steles (r 14)
const STELE_DEFS_LONG = [
  { id: 'bow',     q: 8,   r: -14, name: 'Stele of the Hornbow',  boon: '+35% Watchtower range & arrow damage', color: 0xb88424 },
  { id: 'earth',   q: -10, r: 2,   name: 'Stele of Rammed Earth', boon: '+50% wall durability & rebuild speed', color: 0xa44e32 },
  { id: 'sluice',  q: 9,   r: -1,  name: 'Stele of Canal Locks',  boon: '+50% Pasture yield & faster births',   color: 0x2c7a7e },
  { id: 'courier', q: 5,   r: 9,   name: 'Stele of Swift Riders', boon: '+35% villager & pikeman speed',        color: 0x4b7f3e },
];

function getSteleDefsForMode(mode) {
  return mode === 'fast' ? STELE_DEFS_FAST : STELE_DEFS_LONG;
}

// Stellaris-style Buried Relics & Chain-Revealed Antiquities of the World!
const RELIC_DEFS = [
  {
    id: 'compass',
    q: 4, r: -1,
    kanji: '玉',
    name: "The Geomancer's Compass",
    isAntiquity: false,
    discovered: true,
    story: 'Beneath weathered flagstones, your scholars unearth a bronze lodestone spoon engraved with subterranean ley lines. Holding it over the parchment reveals shimmering seams of uncut Jade that were beneath your pass all along.',
    choices: [
      {
        id: 'attune_jade',
        title: 'Attune the Jade Needle',
        desc: 'Unlock Jade Sight (reveals hidden Jade Veins for workers to mine) & reveal The Sunken Bronze Bell in the Jade Steppe.',
      },
      {
        id: 'survey_pass',
        title: 'Survey & Reinforce',
        desc: 'Unlock Jade Sight, gain +4 Stone & +1 Villager immediately, and reveal The Sunken Bronze Bell.',
      },
    ],
  },
  {
    id: 'observatory',
    q: -5, r: -1,
    kanji: '星',
    name: 'Ruined Star Observatory',
    isAntiquity: false,
    discovered: true,
    story: 'A collapsed armillary tower still points toward deep strata in the outer frontier. Its bronze tablets chart rich seams of frontier Iron beneath the steppe.',
    choices: [
      {
        id: 'deep_sight',
        title: 'Chart the Iron Veins',
        desc: 'Unlock Iron Sight (reveals Iron Veins — each Iron mined adds +8% tower, pikeman & lancer power) & reveal The Obsidian Gate.',
      },
      {
        id: 'brass_optics',
        title: 'Regrind Watchtower Lenses',
        desc: 'Unlock Iron Sight, permanently extend Watchtower range +25%, and reveal The Obsidian Gate.',
      },
    ],
  },
  {
    id: 'sluice_ledger',
    q: -2, r: 6,
    kanji: '舟',
    name: 'Forgotten Sluice Ledger',
    isAntiquity: false,
    discovered: true,
    story: 'Oilskin scrolls sealed inside a brick cistern detail ancient Grand Canal lockworks and imperial river barges.',
    choices: [
      {
        id: 'grand_barges',
        title: 'Enact the Canal Charter',
        desc: 'Canal Trade Boats deliver double cargo (+2 Grain / +2 Stone) & reveal The Lotus Aqueduct.',
      },
      {
        id: 'river_guard',
        title: 'Arm the River Militia',
        desc: 'Pikemen gain +35 max HP & faster stride, plus reveal The Lotus Aqueduct.',
      },
    ],
  },
  {
    id: 'armory',
    q: 3, r: 5,
    kanji: '戟',
    name: 'Terracotta Armory',
    isAntiquity: false,
    discovered: true,
    story: 'Rows of silent clay halberdiers stand guard over racks of bronze polearms untouched for centuries.',
    choices: [
      {
        id: 'reforge_pikes',
        title: 'Reforge the Bronze Halberds',
        desc: 'Pikemen deal +40% damage against steppe horsemen (+2 Jade).',
      },
      {
        id: 'raise_banner',
        title: 'Raise the Ancestral Banner',
        desc: '+2 Villagers immediately & +3 permanent Worker cap (+2 Jade).',
      },
    ],
  },
  // --- HOLE-FILLER RELICS (Quick-excavate shrines granting 1-hex random Hole Patches for OCD satisfaction!) ---
  {
    id: 'patch_stone_ne',
    q: 2, r: -5,
    kanji: '補',
    name: 'Mending Boundary Stone',
    isAntiquity: false,
    isPatchRelic: true,
    patchGrant: 2,
    discovered: true,
    story: 'A surveyor’s boundary marker stacked with spare loam tablets — enough to mend two single-hex gaps.',
    choices: [],
  },
  {
    id: 'patch_kiln_sw',
    q: -4, r: 4,
    kanji: '填',
    name: "Surveyor's Clay Kiln",
    isAntiquity: false,
    isPatchRelic: true,
    patchGrant: 2,
    discovered: true,
    story: 'An abandoned imperial kiln brimming with earth-seals ready to patch awkward frontier holes.',
    choices: [],
  },
  {
    id: 'patch_loess_se',
    q: 6, r: 3,
    kanji: '平',
    name: 'Loess Terracer Cache',
    isAntiquity: false,
    isPatchRelic: true,
    patchGrant: 3,
    discovered: true,
    story: 'Carved wooden leveling rods and sealed loam jars left by ancient cartographers.',
    choices: [],
  },
  // --- CHAIN-REVEALED ANTIQUITIES OF THE WORLD (Outer Frontier & Beyond!) ---
  {
    id: 'bronze_bell',
    q: 11, r: -5,
    kanji: '鐘',
    name: 'Antiquity: The Sunken Bronze Bell',
    isAntiquity: true,
    discovered: false,
    story: 'Half-buried in the Jade Steppe sits an immense dynasty bell cast with cloud-scroll reliefs. Its chime carries across leagues of parchment.',
    choices: [
      {
        id: 'bell_hearth',
        title: 'Hang Above the Hearth',
        desc: '+4 Jade, +2 Villagers, and faster worker growth across all Hamlets.',
      },
      {
        id: 'bell_toll',
        title: 'Toll Against the Dark',
        desc: '+4 Jade & steppe horsemen suffer -20% HP permanently.',
      },
    ],
  },
  {
    id: 'obsidian_gate',
    q: -13, r: -2,
    kanji: '門',
    name: 'Antiquity: The Obsidian Gate',
    isAntiquity: true,
    discovered: false,
    story: 'In the Deep Frontier stands a monolithic black gate carved before any living record. Beyond it, the wraiths gather in silence.',
    choices: [
      {
        id: 'seal_gate',
        title: 'Seal the Outer Threshold',
        desc: 'Unlock Star-Iron Sight (Tier 3 veins), gain +5 Jade, +3 Iron, +2 Star-Iron & +30% wall durability.',
      },
      {
        id: 'study_gate',
        title: 'Transcribe the Gate Script',
        desc: 'Unlock Star-Iron Sight, gain +7 Jade, +2 Iron, +2 Star-Iron & Scholars work 50% faster.',
      },
    ],
  },
  {
    id: 'lotus_aqueduct',
    q: -6, r: 14,
    kanji: '蓮',
    name: 'Antiquity: The Lotus Aqueduct',
    isAntiquity: true,
    discovered: false,
    story: 'Tiered marble channels feed crystal mountain water out into the arid southern steppe.',
    choices: [
      {
        id: 'imperial_paddies',
        title: 'Flood the Imperial Terraces',
        desc: '+4 Jade & all Pastures harvest 40% faster.',
      },
      {
        id: 'jade_barges',
        title: 'Charter Jade River Barges',
        desc: '+3 Jade & Canal Trade Boats now also ferry +1 Jade on deliveries!',
      },
    ],
  },
];

const SECTOR_NAMES = [
  { name: 'EAST',       angle: 0 },
  { name: 'SOUTH-EAST', angle: Math.PI / 3 },
  { name: 'SOUTH-WEST', angle: (2 * Math.PI) / 3 },
  { name: 'WEST',       angle: Math.PI },
  { name: 'NORTH-WEST', angle: (-2 * Math.PI) / 3 },
  { name: 'NORTH-EAST', angle: -Math.PI / 3 },
];

export class GuanSim {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    this.reset();
  }

  emit(type, payload = {}) {
    if (this.callbacks.onEvent) {
      this.callbacks.onEvent(type, payload);
    }
  }

  reset(opts = {}) {
    this.mode = opts.mode || (opts.zenMode ? 'zen' : 'long'); // 'long' | 'fast' | 'zen'
    this.zenMode = this.mode === 'zen';
    this.worldSeed = opts.seed || 8842;
    this.time = 0;
    this.paused = false;
    this.speed = 1;
    this.gameOver = false;
    this.victory = false;
    this.victoryKind = null; // 'steles' | 'celestial_city'
    this.celestialCityVictory = false;
    this.celestialCityStatus = null;
    this.endless = false;

    this.grain = 6;
    this.stone = 8;
    this.jade = 0;
    this.cinnabar = 0; // Backing counter for Tier 2 Iron (kept key name compatible with existing saves)
    this.starIron = 0; // Tier 3 Deep Frontier Star-Iron!
    this.extraLancerCap = 0;
    this.rationTimer = 0;
    this.rationCarry = 0;
    this.lowRations = false;
    this.stoneUpkeepCarry = 0;
    this.lowStoneUpkeep = false;
    this.grainEarnedLog = [];
    this.grainBirthsLog = [];
    this.stoneEarnedLog = [];
    this.flowSampleAge = 0;
    this.caravanTimer = 0;
    this.lastFullCalloutAt = { grain: -99, stone: -99, jade: -99 };
    this.patchTokens = 0;
    this.patchMode = false;
    this.tileSwapsUsed = 0;
    this.jadeRitesUsed = 0;
    this.celestialForgesUsed = 0;
    this.swapMode = false;
    this.swapFirstKey = null;
    this.veinSight = 0; // 0 = hidden, 1 = Jade Sight, 2 = Iron Sight, 3 = Star-Iron Sight
    this.pendingRelicChoice = null;
    this.collectedSeals = [];
    this.totalPiecesPlaced = 0;
    this.raidersDefeated = 0;

    this.tiles = new Map();
    this.features = new Map();
    this.cavalryFlow = { dist: new Map(), next: new Map() };
    this.boats = [];
    this.priorityRepairKey = null;
    this.priorityTowers = new Set();
    this.maxTileHexDist = 4;
    this.mapVersion = 1;

    this.steles = getSteleDefsForMode(this.mode).map((d) => ({
      ...d,
      key: hexKey(d.q, d.r),
      connected: false,
      progress: 0,
      completed: false,
    }));
    this.steleKeys = new Set(this.steles.map((s) => s.key));

    this.relics = RELIC_DEFS.map((d) => ({
      ...d,
      key: hexKey(d.q, d.r),
      connected: false,
      progress: 0,
      excavated: false,
    }));
    this.relicKeys = new Set(this.relics.map((r) => r.key));
    this.landmarkKeys = new Set([...this.steleKeys, ...this.relicKeys]);
    this.generatedOuterRings = 0;

    this.boons = {
      bow: false,
      earth: false,
      sluice: false,
      courier: false,
      brassOptics: false,
      grandBarges: false,
      jadeBarges: false,
      riverGuard: false,
      reforgePikes: false,
      extraCap: 0,
      bellHearth: false,
      bellToll: false,
      sealGate: false,
      studyFast: false,
      imperialPaddies: false,
    };

    this.villagers = [];
    this.nextEntityId = 1;
    this.roleQuotas = {
      harvest: 2,
      build: 1,
      garrison: this.zenMode ? 0 : 1,
      scholar: this.zenMode ? 2 : 1,
    };
    this.savedQuotas = null;
    this.rallyActive = false;

    this.raiders = [];
    this.lancers = [];
    this.lancerBanner = null;
    this.lancerBannerMode = false;
    this.arrows = [];
    this.fxEvents = [];

    this.raidThreshold = this.mode === 'fast' ? 18 : 26;
    this.raidsUnlocked = false;
    this.waveNumber = 0;
    this.waveActive = false;
    this.waveTimer = this.mode === 'fast' ? 78 : 85;
    this.waveDuration = this.waveTimer;
    this.redeployTimer = 0;
    this.lastWallBreach = null;
    this.nextSector = this.pickNextSector();
    this.warningFired = false;

    this.draft = [];
    this.selectedDraftIdx = -1;

    this.initStartingSettlement();
    this.refillDraft();
    this.recomputeWorld(true);

    for (let i = 0; i < 5; i++) {
      this.spawnVillager(0, 0);
    }
    this.rebalanceVillagerRoles();
  }

  getVein(q, r) {
    return getVeinAt(q, r, this.worldSeed, this.landmarkKeys);
  }

  initStartingSettlement() {
    const starters = [
      { q: 0,  r: 0,  biome: BIOME.HAMLET },
      { q: 1,  r: 0,  biome: BIOME.ROAD },
      { q: 0,  r: -1, biome: BIOME.PASTURE },
      { q: -1, r: 0,  biome: BIOME.PASTURE },
      { q: -1, r: 1,  biome: BIOME.WATER },
      { q: 1,  r: -1, biome: BIOME.RIDGE },
      { q: 2,  r: -1, biome: BIOME.RIDGE },
    ];
    for (const s of starters) {
      this.addTile(s.q, s.r, s.biome, true);
    }
  }

  addTile(q, r, biome, isStarter = false) {
    const key = hexKey(q, r);
    const maxHp = this.getBaseMaxHp(biome);
    // Only starter tiles begin built; newly staked Water hexes stay pending until connected
    // to a built, intact tile (so players can't chain blueprints off floating unbuilt water tips)!
    const startsBuilt = isStarter;
    const tile = {
      q,
      r,
      key,
      biome,
      built: startsBuilt,
      buildProgress: startsBuilt ? 100 : 0,
      hp: startsBuilt ? maxHp : maxHp * 0.45,
      maxHp,
      destroyed: false,
      placedAt: this.time,
      flash: 0,
      fireCooldown: 0,
      occupants: [],
    };
    this.tiles.set(key, tile);
    return tile;
  }

  getBaseMaxHp(biome) {
    const mult = (this.boons?.earth ? 1.5 : 1.0) * (this.boons?.sealGate ? 1.3 : 1.0);
    switch (biome) {
      case BIOME.RIDGE: return Math.round(240 * mult);
      case BIOME.HAMLET: return Math.round(180 * mult);
      case BIOME.WATER: return Math.round(300 * mult);
      default: return Math.round(130 * mult);
    }
  }

  getSectorForAngle(angle) {
    let best = SECTOR_NAMES[0];
    let bestDiff = Infinity;
    for (const s of SECTOR_NAMES) {
      const diff = Math.abs(Math.atan2(Math.sin(angle - s.angle), Math.cos(angle - s.angle)));
      if (diff < bestDiff) {
        bestDiff = diff;
        best = s;
      }
    }
    return best;
  }

  getActiveWallBreaches() {
    const breaches = [];
    for (const t of this.tiles.values()) {
      if (!t.destroyed || t.biome !== BIOME.RIDGE) continue;
      const wp = hexToWorld(t.q, t.r);
      const angle = Math.atan2(wp.z, wp.x);
      const sec = this.getSectorForAngle(angle);
      breaches.push({
        key: t.key,
        q: t.q,
        r: t.r,
        x: wp.x,
        z: wp.z,
        angle,
        sectorName: sec.name,
        breachedAt: t.breachedAt || 0,
      });
    }
    breaches.sort((a, b) => (b.breachedAt - a.breachedAt) || (hexDist(0, 0, a.q, a.r) - hexDist(0, 0, b.q, b.r)));
    return breaches;
  }

  getPrimaryBreachTarget() {
    if (this.lastWallBreach) {
      const t = this.tiles.get(this.lastWallBreach.key);
      if (t && t.destroyed && t.biome === BIOME.RIDGE) {
        return this.lastWallBreach;
      }
    }
    const active = this.getActiveWallBreaches();
    this.lastWallBreach = active.length > 0 ? active[0] : null;
    return this.lastWallBreach;
  }

  pickNextSector() {
    const breach = this.getPrimaryBreachTarget();
    if (breach) {
      const match = SECTOR_NAMES.find((s) => s.name === breach.sectorName);
      if (match) return match;
    }
    const idx = Math.floor(Math.random() * SECTOR_NAMES.length);
    return SECTOR_NAMES[idx];
  }

  refillDraft() {
    while (this.draft.length < 3) {
      const existingTitles = this.draft.map((p) => p.title);
      const hasAnyRidge = this.draft.some((p) => p.cells.some((c) => c.biome === BIOME.RIDGE));
      const hasEconomy = this.draft.some((p) => p.category === 'economy');
      const hasFree = this.draft.some((p) => p.stoneCost === 0);

      const opts = { excludeTitles: existingTitles };
      // Balanced opening / reroll: 1 economy, 1 terrain/water, 1 flexible (only force ridge if totally absent)
      if (this.draft.length === 0 && !hasEconomy) {
        opts.forceCategory = 'economy';
      } else if (this.draft.length === 1) {
        opts.forceCategory = 'terrain';
      } else if (!hasAnyRidge) {
        opts.forceCategory = 'defense';
      } else if (!hasFree && this.stone < 2) {
        opts.forceFree = true;
      }

      this.draft.push(generateDraftPiece(Math.random, opts));
    }
  }

  rerollDraft() {
    const anyAffordable = this.draft.some((p) => p.stoneCost <= this.stone);
    if (anyAffordable && this.grain < 2) {
      return { ok: false, reason: 'Need 2 Grain to redraw' };
    }
    if (anyAffordable) {
      this.grain -= 2;
    }
    this.draft = [];
    this.refillDraft();
    this.selectedDraftIdx = -1;
    this.emit('reroll');
    return { ok: true };
  }

  rotateSelectedPiece(dir = 1) {
    const piece = this.draft[this.selectedDraftIdx];
    if (!piece) return;
    piece.rotation = (piece.rotation + dir + 6) % 6;
    this.emit('rotate');
  }

  selectDraft(idx) {
    if (idx === -1 || idx === null) {
      this.selectedDraftIdx = -1;
      this.emit('select');
      return;
    }
    if (idx >= 0 && idx < this.draft.length) {
      this.patchMode = false;
      this.lancerBannerMode = false;
      this.swapMode = false;
      this.swapFirstKey = null;
      this.selectedDraftIdx = idx;
      this.emit('select');
    }
  }

  togglePatchMode(force = null) {
    if (this.patchTokens <= 0) {
      this.patchMode = false;
      return false;
    }
    this.lancerBannerMode = false;
    this.swapMode = false;
    this.swapFirstKey = null;
    this.patchMode = force === null ? !this.patchMode : Boolean(force);
    this.emit('select');
    return this.patchMode;
  }

  getTileSwapJadeCost() {
    return 3 + Math.floor((this.tileSwapsUsed || 0) / 3);
  }

  getJadeRiteCost() {
    return 3 + Math.floor((this.jadeRitesUsed || 0) * 1.5);
  }

  getCelestialForgeCost() {
    return 3 + (this.celestialForgesUsed || 0) * 2;
  }

  /**
   * Dynamic Jade Vault Cap: 1.5x the most expensive Jade purchase currently available
   * (Jade Rite, Tile Swap, or next Imperial Jade Lancer) so Jade stays meaningful!
   */
  getJadeCap() {
    const n = this.lancers.length;
    const nextLancerCost = this.getNextLancerJadeCost() ?? this.getLancerJadeCostForIndex(n);
    const maxBuyable = Math.max(3, this.getJadeRiteCost(), this.getTileSwapJadeCost(), nextLancerCost);
    return Math.ceil(maxBuyable * 1.5);
  }

  addJade(amount) {
    if (amount <= 0) return 0;
    const cap = this.getJadeCap();
    const added = Math.max(0, Math.min(amount, Math.max(0, cap - this.jade)));
    this.jade += added;
    return added;
  }

  toggleSwapMode(force = null) {
    const next = force === null ? !this.swapMode : Boolean(force);
    if (next && this.jade < this.getTileSwapJadeCost()) {
      this.swapMode = false;
      this.swapFirstKey = null;
      return false;
    }
    this.patchMode = false;
    this.lancerBannerMode = false;
    this.swapMode = next;
    this.swapFirstKey = null;
    this.emit('select');
    return this.swapMode;
  }

  handleSwapClick(q, r) {
    const key = hexKey(q, r);
    const tile = this.tiles.get(key);
    if (!tile || !tile.built || tile.destroyed) {
      return { ok: false, reason: 'Select a built, intact tile to swap' };
    }
    if (!this.swapFirstKey) {
      this.swapFirstKey = key;
      this.emit('select');
      return { ok: true, step: 1, tile };
    }
    if (this.swapFirstKey === key) {
      this.swapFirstKey = null;
      this.emit('select');
      return { ok: true, step: 0 };
    }
    return this.swapTiles(this.swapFirstKey, key);
  }

  swapTiles(keyA, keyB) {
    const tA = this.tiles.get(keyA);
    const tB = this.tiles.get(keyB);
    if (!tA || !tB || !tA.built || !tB.built || tA.destroyed || tB.destroyed) {
      return { ok: false, reason: 'Both tiles must be built and intact' };
    }
    if (tA.biome === tB.biome) {
      return { ok: false, reason: 'Pick two different biomes to swap' };
    }
    const cost = this.getTileSwapJadeCost();
    if (this.jade < cost) {
      return { ok: false, reason: `Need ${cost} Jade` };
    }
    this.jade -= cost;
    this.tileSwapsUsed = (this.tileSwapsUsed || 0) + 1;
    this.swapMode = false;
    this.swapFirstKey = null;

    // Release any garrisoned archers perched on either tile so they reassign cleanly
    for (const t of [tA, tB]) {
      for (const vid of [...(t.occupants || [])]) {
        const v = this.villagers.find((x) => x.id === vid);
        if (v) {
          v.garrisonKey = null;
          v.state = 'idle';
        }
      }
      t.occupants = [];
    }

    const oldA = tA.biome;
    const oldB = tB.biome;
    tA.biome = oldB;
    tB.biome = oldA;

    for (const t of [tA, tB]) {
      const frac = t.maxHp > 0 ? Math.min(1, t.hp / t.maxHp) : 1;
      t.maxHp = this.getBaseMaxHp(t.biome);
      t.hp = Math.max(10, Math.round(t.maxHp * frac));
      t.builtAt = this.time;
    }

    // Gently step any villager off a tile that just turned into Water onto adjacent land!
    for (const v of this.villagers) {
      const vk = hexKey(v.q, v.r);
      const under = this.tiles.get(vk);
      if (under && under.biome === BIOME.WATER && (vk === keyA || vk === keyB)) {
        const other = vk === keyA ? tB : tA;
        let safe = other.biome !== BIOME.WATER ? other : null;
        if (!safe) {
          for (const n of hexNeighbors(under.q, under.r)) {
            const nt = this.tiles.get(hexKey(n.q, n.r));
            if (nt && nt.built && !nt.destroyed && nt.biome !== BIOME.WATER) {
              safe = nt;
              break;
            }
          }
        }
        if (safe) {
          const wp = hexToWorld(safe.q, safe.r);
          v.q = safe.q;
          v.r = safe.r;
          v.x = wp.x + (v.jitterX || 0);
          v.z = wp.z + (v.jitterZ || 0);
          v.path = [];
          v.state = 'idle';
        }
      }
    }

    this.recomputeWorld(false);
    const wpA = hexToWorld(tA.q, tA.r);
    const wpB = hexToWorld(tB.q, tB.r);
    this.pushFx('callout', {
      x: (wpA.x + wpB.x) * 0.5,
      z: (wpA.z + wpB.z) * 0.5,
      text: `⇄ Swapped ${BIOME_INFO[oldA].name} ↔ ${BIOME_INFO[oldB].name} (−${cost} Jade)`,
      color: '#1b6e52',
    });
    this.emit('stele_completed');
    return { ok: true, step: 2, cost };
  }

  getStableCount() {
    let stableCount = 0;
    for (const f of this.features.values()) {
      if (f?.stable) stableCount++;
    }
    return stableCount;
  }

  getIronPowerMult() {
    // Smooth logarithmic diminishing returns so Iron stays valuable without exploding into 7x+ one-shots:
    // 1 Iron -> +17%, 5 Iron -> +56%, 20 Iron -> +114%, 78 Iron -> +184%
    return 1 + 0.55 * Math.log1p(Math.max(0, this.cinnabar) * 0.35);
  }

  getMaxLancers() {
    const s = this.getStableCount();
    // Base 2 + 1 for each of the first 3 Stables (= 5) + 1 per 2 extra Stables beyond 3 + Celestial Forge
    const stableBonus = Math.min(3, s) + Math.floor(Math.max(0, s - 3) / 2);
    return 2 + stableBonus + (this.extraLancerCap || 0);
  }

  getLancerJadeCostForIndex(n) {
    const hasStable = this.getStableCount() > 0;
    // Escalating cost: 5, 9, 14, 20, 27, 35, 44, 54... (−1 Jade with a Stable)
    const base = 5 + n * 4 + Math.floor((n * (n - 1)) / 2);
    return Math.max(4, base - (hasStable ? 1 : 0));
  }

  getNextLancerJadeCost() {
    const n = this.lancers.length;
    if (n >= this.getMaxLancers()) return null;
    return this.getLancerJadeCostForIndex(n);
  }

  /**
   * Dismissing a Lancer refunds the *previous* tier's cost (or 2 Jade for the 1st Lancer),
   * so hiring & dismissing on waves remains modestly costly in Jade (losing 3, 4, 5, 6, 7... Jade).
   */
  getDismissLancerJadeRefund() {
    const count = this.lancers.length;
    if (count <= 0) return 0;
    if (count === 1) return 2;
    return this.getLancerJadeCostForIndex(count - 2);
  }

  getImperialCityCount() {
    let count = 0;
    for (const [k, t] of this.tiles.entries()) {
      if (t.built && !t.destroyed && this.features.get(k)?.cityCenter) count++;
    }
    return count;
  }

  getRationBreakdown() {
    if (this.zenMode) return { garrison: 0, scholars: 0, lancers: 0, total: 0 };
    let garrisonCount = 0;
    let scholarCount = 0;
    for (const v of this.villagers) {
      if (v.role === 'garrison') garrisonCount++;
      else if (v.role === 'scholar') scholarCount++;
    }
    // Imperial City logistics discount: −25% Grain Rations upkeep!
    const cityMult = this.getImperialCityCount() > 0 ? 0.75 : 1.0;
    const garrison = garrisonCount * 0.25 * cityMult;
    const scholars = scholarCount * 0.20 * cityMult;
    const lancers = this.lancers.length * 1.40 * cityMult;
    return { garrison, scholars, lancers, total: garrison + scholars + lancers };
  }

  getRationRatePerCycle() {
    return this.getRationBreakdown().total;
  }

  getTowerStoneUpkeepPerCycle() {
    if (this.zenMode) return 0;
    let total = 0;
    for (const [k, t] of this.tiles.entries()) {
      if (!t.built || t.destroyed) continue;
      const f = this.features.get(k);
      if (f?.watchtower) {
        const base = f.fortified ? 0.25 : 0.15;
        // Watchtowers integrated into The Great Wall cost −40% Stone upkeep!
        total += f.greatWall ? base * 0.60 : base;
      }
    }
    return total;
  }

  recordResourceEarned(kind, amount) {
    if (amount <= 0) return;
    const log = kind === 'grain' ? this.grainEarnedLog : this.stoneEarnedLog;
    if (!log) return;
    log.push({ t: this.time, amt: amount });
  }

  getResourceFlowRates() {
    const windowSec = 40;
    const cutoff = this.time - windowSec;
    if (this.grainEarnedLog) {
      while (this.grainEarnedLog.length > 0 && this.grainEarnedLog[0].t < cutoff) {
        this.grainEarnedLog.shift();
      }
    }
    if (this.grainBirthsLog) {
      while (this.grainBirthsLog.length > 0 && this.grainBirthsLog[0].t < cutoff) {
        this.grainBirthsLog.shift();
      }
    }
    if (this.stoneEarnedLog) {
      while (this.stoneEarnedLog.length > 0 && this.stoneEarnedLog[0].t < cutoff) {
        this.stoneEarnedLog.shift();
      }
    }

    const sampleSpan = Math.min(windowSec, Math.max(8, this.flowSampleAge || 0));
    const measuredGrain = (this.grainEarnedLog || []).reduce((s, e) => s + e.amt, 0) * (20 / sampleSpan);
    const measuredBirths = this.villagers.length < this.getPopCap()
      ? (this.grainBirthsLog || []).reduce((s, e) => s + e.amt, 0) * (20 / sampleSpan)
      : 0;
    const measuredStone = (this.stoneEarnedLog || []).reduce((s, e) => s + e.amt, 0) * (20 / sampleSpan);

    // Smooth analytical baseline for immediate accuracy on boot/load, blending into 100% measured flow
    let harvesters = 0;
    for (const v of this.villagers) {
      if (v.role === 'harvest') harvesters++;
    }
    let pastures = 0;
    let irrigated = 0;
    let quarries = 0;
    for (const [k, t] of this.tiles.entries()) {
      if (!t.built || t.destroyed) continue;
      const f = this.features.get(k);
      if (t.biome === BIOME.PASTURE) {
        pastures++;
        if (f?.irrigated || f?.granary) irrigated++;
      } else if (t.biome === BIOME.RIDGE && (f?.quarry || !f?.watchtower)) {
        quarries++;
      }
    }
    const boatBonus = this.boats.length * (this.boons.grandBarges ? 1.4 : 0.7);
    const grainShare = quarries > 0 ? 0.62 : 1.0;
    const stoneShare = pastures > 0 ? 0.38 : 1.0;
    const irrRatio = pastures > 0 ? irrigated / pastures : 0;
    const estGrain = (pastures > 0 ? harvesters * grainShare * (1.8 + irrRatio * 1.1) : 0) + boatBonus;
    const estStone = (quarries > 0 ? harvesters * stoneShare * 1.55 : 0) + boatBonus;

    const w = Math.min(1, (this.flowSampleAge || 0) / 30);
    const grainIn = estGrain * (1 - w) + measuredGrain * w;
    const stoneIn = estStone * (1 - w) + measuredStone * w;
    const rations = this.getRationBreakdown();
    const grainOut = rations.total;
    const grainBirthsOut = 0;
    const stoneOut = this.getTowerStoneUpkeepPerCycle();

    return {
      grainIn,
      grainOut,
      grainBirthsOut,
      grainSteadyNet: grainIn - grainOut,
      grainNet: grainIn - grainOut,
      stoneIn,
      stoneOut,
      stoneNet: stoneIn - stoneOut,
      rations,
      birthInfo: this.getBirthTriggerInfo(),
    };
  }

  getBirthTriggerInfo() {
    const cap = this.getPopCap();
    const cost = this.getSpawnGrainCost();
    return {
      pop: this.villagers.length,
      popCap: cap,
      canGrow: this.villagers.length < cap,
      cost,
      reserve: 0,
      triggerAt: cost,
      blockedByCap: cost > this.getGrainCap(),
    };
  }

  dismissJadeLancer() {
    if (this.lancers.length === 0) return false;
    // Dismiss the most wounded Lancer first (or newest if equal)
    let idx = this.lancers.length - 1;
    let lowestHp = this.lancers[idx].hp;
    for (let i = 0; i < this.lancers.length; i++) {
      if (this.lancers[i].hp < lowestHp) {
        lowestHp = this.lancers[i].hp;
        idx = i;
      }
    }
    const refund = this.getDismissLancerJadeRefund();
    const [removed] = this.lancers.splice(idx, 1);
    this.jade += refund;
    if (this.lancers.length === 0) {
      this.lancerBanner = null;
      this.lancerBannerMode = false;
    }
    this.pushFx('callout', {
      x: removed.x,
      z: removed.z,
      text: `🐎 Lancer Dismissed (+${refund} Jade)`,
      color: '#5c4d3e',
    });
    this.emit('select');
    return true;
  }

  invokeCelestialForge() {
    if (this.waveActive || this.raiders.length > 0) {
      return { ok: false, reason: 'Cannot invoke Celestial Forge during battle' };
    }
    const cost = this.getCelestialForgeCost();
    if ((this.starIron || 0) < cost) return { ok: false, reason: `Need ${cost} Star-Iron` };
    this.starIron -= cost;
    this.celestialForgesUsed = (this.celestialForgesUsed || 0) + 1;
    this.extraLancerCap = (this.extraLancerCap || 0) + 1;
    this.patchTokens += 2;
    for (const v of this.villagers) v.hp = v.maxHp;
    for (const l of this.lancers) {
      l.maxHp += 40;
      l.hp = l.maxHp;
    }
    for (const t of this.tiles.values()) {
      t.destroyed = false;
      t.rebuildPaid = false;
      t.hp = t.maxHp;
    }
    this.lastWallBreach = null;
    this.recomputeWorld(false);
    this.pushFx('callout', { x: 0, z: 0, text: '★ Celestial Forge: +1 Lancer Cap, +2 Hole Patches & Pass Tempered!', color: '#2d4c96' });
    this.emit('stele_completed');
    return { ok: true };
  }

  summonJadeLancer() {
    const cost = this.getNextLancerJadeCost();
    if (cost === null) return { ok: false, reason: `Max ${this.getMaxLancers()} Imperial Lancers` };
    if (this.jade < cost) return { ok: false, reason: `Need ${cost} Jade` };
    this.jade -= cost;

    const hamlets = [...this.tiles.values()].filter((t) => t.built && !t.destroyed && t.biome === BIOME.HAMLET);
    const home = hamlets[0] || { q: 0, r: 0 };
    const wp = hexToWorld(home.q, home.r);
    const ang = this.lancers.length * 2.1 + 0.5;
    const lx = wp.x + Math.cos(ang) * 0.6;
    const lz = wp.z + Math.sin(ang) * 0.6;

    const baseHp = 135 + Math.max(1, this.waveNumber) * 26 + (this.extraLancerCap || 0) * 40;
    const lancer = {
      id: this.nextEntityId++,
      x: lx,
      z: lz,
      vx: Math.cos(ang),
      vz: Math.sin(ang),
      hp: baseHp,
      maxHp: baseHp,
      speed: 2.85,
      state: 'patrol', // 'patrol' | 'charge' | 'sweep' | 'retreat'
      sweepTimer: 0,
      sweepAngle: ang,
      chargeCooldown: 0,
      targetRaiderId: null,
      gallopPhase: Math.random() * Math.PI * 2,
      patrolAngle: ang,
    };
    this.lancers.push(lancer);
    this.pushFx('callout', { x: lx, z: lz, text: '🐎 Imperial Jade Lancer Mustered!', color: '#1b6e52' });
    this.emit('stele_completed');
    return { ok: true, lancer };
  }

  toggleLancerBannerMode(force = null) {
    if (this.lancers.length === 0) {
      this.lancerBannerMode = false;
      return false;
    }
    this.patchMode = false;
    this.swapMode = false;
    this.swapFirstKey = null;
    this.lancerBannerMode = force === null ? !this.lancerBannerMode : Boolean(force);
    this.emit('select');
    return this.lancerBannerMode;
  }

  setLancerBanner(wx, wz) {
    if (this.lancers.length === 0) return false;
    this.lancerBanner = { x: wx, z: wz, placedAt: this.time };
    this.lancerBannerMode = false;
    this.pushFx('callout', { x: wx, z: wz, text: '⚑ Lancers Rallying!', color: '#1b6e52' });
    this.emit('select');
    return true;
  }

  clearLancerBanner() {
    this.lancerBanner = null;
    this.lancerBannerMode = false;
    this.emit('select');
  }

  previewPiece(anchorQ, anchorR) {
    if (this.patchMode && this.patchTokens > 0) {
      const cells = [{ q: anchorQ, r: anchorR, biome: BIOME.ROAD }];
      const maxR = this.mode === 'fast' ? 16 : Infinity;
      const check = validatePlacement(cells, this.tiles, this.landmarkKeys, maxR);
      return {
        isPatch: true,
        piece: { title: 'Random Hole Patch', stoneCost: 0 },
        cells,
        valid: check.valid,
        affordable: true,
        reason: check.reason,
        synergies: check.valid ? ['Fills 1-hex gap with a random biome'] : [],
        effects: [],
        steleLinks: [],
        afterFeatures: null,
      };
    }

    const piece = this.draft[this.selectedDraftIdx];
    if (!piece) return null;
    const cells = getPieceCellsAt(piece, anchorQ, anchorR);
    // Unbounded expansion in Long & Zen modes! Fast mode stays a compact 16-hex arena.
    const maxR = this.mode === 'fast' ? 16 : Infinity;
    const check = validatePlacement(cells, this.tiles, this.landmarkKeys, maxR);
    const pricing = this.getEffectivePieceCost(piece, cells);
    const affordable = this.stone >= pricing.cost;
    const valid = check.valid && affordable;
    const surchargeNote = pricing.surcharge > 0 ? ` (${pricing.zoneName} +${pricing.surcharge})` : '';
    const reason = !affordable ? `Need ${pricing.cost} Stone${surchargeNote}` : check.reason;
    const diff = check.valid
      ? previewPlacementSynergies(
          cells,
          this.tiles,
          this.features,
          this.steles,
          this.relics,
          (q, r) => this.getVein(q, r),
          this.veinSight
        )
      : { tags: [], effects: [], steleLinks: [], afterFeatures: null };
    return {
      piece,
      cells,
      valid,
      affordable,
      effectiveCost: pricing.cost,
      surcharge: pricing.surcharge,
      zoneName: pricing.zoneName,
      reason,
      synergies: diff.tags,
      effects: diff.effects,
      steleLinks: diff.steleLinks,
      afterFeatures: diff.afterFeatures,
    };
  }

  invokeJadeRite() {
    if (this.waveActive || this.raiders.length > 0) {
      return { ok: false, reason: 'Cannot invoke Jade Rite during battle' };
    }
    const cost = this.getJadeRiteCost();
    if (this.jade < cost) return { ok: false, reason: `Need ${cost} Jade` };
    this.jade -= cost;
    this.jadeRitesUsed = (this.jadeRitesUsed || 0) + 1;
    for (const v of this.villagers) v.hp = v.maxHp;
    for (const t of this.tiles.values()) {
      t.destroyed = false;
      t.rebuildPaid = false;
      t.hp = t.maxHp;
    }
    this.lastWallBreach = null;
    const p = this.draft[this.selectedDraftIdx]
      || this.draft.reduce((best, cur) => (!best || cur.stoneCost > best.stoneCost ? cur : best), null);
    if (p) p.stoneCost = 0;
    this.recomputeWorld(false);
    this.pushFx('callout', { x: 0, z: 0, text: '◆ Jade Rite: Pass Restored & Piece Blessed!', color: '#1b6e52' });
    this.emit('stele_completed');
    return { ok: true };
  }

  resolveRelicChoice(choiceId) {
    const relic = this.pendingRelicChoice;
    if (!relic) return;
    relic.excavated = true;
    this.pendingRelicChoice = null;
    this.paused = false;

    this.collectedSeals.push({ kanji: relic.kanji, name: relic.name, isAntiquity: relic.isAntiquity });
    this.patchTokens += 1;

    const revealById = (id) => {
      const target = this.relics.find((r) => r.id === id);
      if (target && !target.discovered) {
        target.discovered = true;
        const wp = hexToWorld(target.q, target.r);
        this.pushFx('callout', { x: wp.x, z: wp.z, text: `◈ ${target.name} Revealed!`, color: '#a8281e' });
      }
    };

    const prevSight = this.veinSight;
    switch (choiceId) {
      case 'attune_jade':
        this.veinSight = Math.max(this.veinSight, 1);
        this.jade += 2;
        revealById('bronze_bell');
        break;
      case 'survey_pass':
        this.veinSight = Math.max(this.veinSight, 1);
        this.stone += 4;
        this.spawnVillager(0, 0);
        this.rebalanceVillagerRoles();
        revealById('bronze_bell');
        break;
      case 'deep_sight':
        this.veinSight = Math.max(this.veinSight, 2);
        this.cinnabar += 1;
        revealById('obsidian_gate');
        break;
      case 'brass_optics':
        this.veinSight = Math.max(this.veinSight, 2);
        this.boons.brassOptics = true;
        revealById('obsidian_gate');
        break;
      case 'grand_barges':
        this.boons.grandBarges = true;
        revealById('lotus_aqueduct');
        break;
      case 'river_guard':
        this.boons.riverGuard = true;
        this.rebalanceVillagerRoles();
        revealById('lotus_aqueduct');
        break;
      case 'reforge_pikes':
        this.boons.reforgePikes = true;
        this.jade += 2;
        break;
      case 'raise_banner':
        this.boons.extraCap += 3;
        this.jade += 2;
        this.spawnVillager(0, 0);
        this.spawnVillager(0, 0);
        this.rebalanceVillagerRoles();
        break;
      case 'bell_hearth':
        this.boons.bellHearth = true;
        this.jade += 4;
        this.spawnVillager(0, 0);
        this.spawnVillager(0, 0);
        this.rebalanceVillagerRoles();
        break;
      case 'bell_toll':
        this.boons.bellToll = true;
        this.jade += 4;
        break;
      case 'seal_gate':
        this.boons.sealGate = true;
        this.veinSight = Math.max(this.veinSight, 3);
        this.jade += 5;
        this.cinnabar += 3;
        this.starIron += 2;
        break;
      case 'study_gate':
        this.boons.studyFast = true;
        this.veinSight = Math.max(this.veinSight, 3);
        this.jade += 7;
        this.cinnabar += 2;
        this.starIron += 2;
        break;
      case 'imperial_paddies':
        this.boons.imperialPaddies = true;
        this.jade += 4;
        break;
      case 'jade_barges':
        this.boons.jadeBarges = true;
        this.jade += 3;
        break;
      default: {
        // Handle infinite procedural outer frontier relic choices!
        const ch = (relic.choices || []).find((c) => c.id === choiceId);
        if (ch?.kind === 'proc_forge') {
          this.jade += ch.jadeAmt || 3;
          this.cinnabar += ch.ironAmt || 2;
          if (ch.starAmt) this.starIron = (this.starIron || 0) + ch.starAmt;
          this.veinSight = Math.max(this.veinSight, 3);
        } else if (ch?.kind === 'proc_chronicle') {
          this.jade += ch.jadeAmt || 2;
          if (ch.starAmt) this.starIron = (this.starIron || 0) + ch.starAmt;
          this.boons.extraCap += 2;
          this.spawnVillager(0, 0);
          this.spawnVillager(0, 0);
          this.rebalanceVillagerRoles();
        }
        break;
      }
    }

    if (this.veinSight > prevSight) {
      const msg = this.veinSight === 1
        ? '◆ Jade Sight Unlocked! Hidden Jade Veins revealed beneath the earth!'
        : this.veinSight === 2
          ? '◆ Iron Sight Unlocked! Frontier Iron Veins revealed in the Jade Steppe!'
          : '★ Star-Iron Sight Unlocked! Celestial meteoric seams shimmer in the Deep Frontier!';
      const col = this.veinSight === 1 ? '#1e7858' : this.veinSight === 2 ? '#7c5330' : '#2d4c96';
      this.pushFx('callout', { x: 0, z: 0, text: msg, color: col });
    }

    this.recomputeWorld(false);
    this.emit('relic_resolved', { relic, choiceId });
  }

  placeSelectedPiece(anchorQ, anchorR) {
    if (this.gameOver) return { ok: false, reason: 'Game over' };
    const preview = this.previewPiece(anchorQ, anchorR);
    if (!preview || !preview.valid) {
      return { ok: false, reason: preview?.reason || 'Invalid placement' };
    }

    // 1-Hex Random Hole-Filler Patch placement
    if (preview.isPatch) {
      this.patchTokens = Math.max(0, this.patchTokens - 1);
      if (this.patchTokens <= 0) this.patchMode = false;
      const pool = [BIOME.PASTURE, BIOME.ROAD, BIOME.HAMLET, BIOME.WATER, BIOME.RIDGE];
      const biome = pool[Math.floor(Math.random() * pool.length)];
      this.addTile(anchorQ, anchorR, biome, false);
      this.totalPiecesPlaced++;
      this.recomputeWorld(false);
      const wp = hexToWorld(anchorQ, anchorR);
      const label = BIOME_INFO[biome]?.name || biome;
      this.pushFx('callout', { x: wp.x, z: wp.z, text: `❖ Hole Filled: ${label}!`, color: '#1b6e52' });
      this.emit('place', { piece: preview.piece, cells: [{ q: anchorQ, r: anchorR, biome }], synergies: [`Hole Filled: ${label}`] });
      return { ok: true, synergies: [`Hole Filled: ${label}`] };
    }

    const { piece, cells, synergies } = preview;
    const costToPay = preview.effectiveCost ?? piece.stoneCost;
    this.stone = Math.max(0, this.stone - costToPay);
    this.totalPiecesPlaced++;

    for (const c of cells) {
      this.addTile(c.q, c.r, c.biome, false);
    }

    // Replace used card with natural variety (only nudge toward free/ridge if completely missing)
    const remaining = this.draft.filter((_, i) => i !== this.selectedDraftIdx);
    const existingTitles = remaining.map((p) => p.title);
    const hasAnyRidge = remaining.some((p) => p.cells.some((c) => c.biome === BIOME.RIDGE));
    const hasAnyHamlet = remaining.some((p) => p.cells.some((c) => c.biome === BIOME.HAMLET));
    const hasFree = remaining.some((p) => p.stoneCost === 0);
    const needsHousing = this.villagers.length >= this.getPopCap() - 1;

    const opts = { excludeTitles: existingTitles };
    if (!hasFree && this.stone < 2) opts.forceFree = true;
    else if (needsHousing && !hasAnyHamlet && Math.random() < 0.60) opts.forceBiome = BIOME.HAMLET;
    else if (!hasAnyRidge && Math.random() < 0.65) opts.forceCategory = 'defense';

    this.draft[this.selectedDraftIdx] = generateDraftPiece(Math.random, opts);
    this.selectedDraftIdx = -1;

    this.recomputeWorld(false);

    const wp = hexToWorld(anchorQ, anchorR);
    if (synergies.length > 0) {
      this.pushFx('callout', { x: wp.x, z: wp.z, text: synergies.join(' · '), color: '#f4d37a' });
      this.emit('synergy', { synergies });
    }
    this.emit('place', { piece, cells, synergies });
    return { ok: true, synergies };
  }

  /**
   * Clicking an existing razed plot prioritizes it for immediate Builder reconstruction!
   */
  /**
   * Clicking an existing razed plot prioritizes rebuilding it;
   * Clicking a built Watchtower toggles manual Priority Garrison on that tower!
   */
  interactExistingTileAt(q, r) {
    const key = hexKey(q, r);
    const t = this.tiles.get(key);
    if (!t) return false;

    if (t.destroyed || (t.built && t.hp < t.maxHp * 0.95)) {
      this.priorityRepairKey = key;
      const wp = hexToWorld(q, r);
      this.pushFx('callout', { x: wp.x, z: wp.z, text: '⚒ Priority Rebuild', color: '#f4d37a' });
      if (this.roleQuotas.build === 0 && this.villagers.length > 0) {
        this.adjustRoleQuota('build', 1);
      }
      this.wakeBuildersForRebuild();
      return true;
    }

    const f = this.features.get(key);
    if (t.built && !t.destroyed && f?.watchtower) {
      const wp = hexToWorld(q, r);
      if (this.priorityTowers.has(key)) {
        this.priorityTowers.delete(key);
        this.pushFx('callout', { x: wp.x, z: wp.z, text: 'Tower Priority Cleared', color: '#b8b09e' });
      } else {
        this.priorityTowers.add(key);
        this.pushFx('callout', { x: wp.x, z: wp.z, text: '★ Priority Garrison!', color: '#f5d472' });
      }
      this.redeployGarrisonToFrontline();
      this.mapVersion++;
      return true;
    }

    return false;
  }

  /**
   * Compute the active threat point (average raider position during wave, or incoming sector edge during warning).
   */
  /**
   * Frontier Act driven by exploration depth & Relics disturbed (not just elapsed time!).
   * Act 1: Inner Pass (calm probing single-front raids)
   * Act 2: Jade Steppe (dual-front raids + War-Banner Riders)
   * Act 3: Deep Frontier (Mist-Weavers, Siege Carts & deep outer Antiquities)
   */
  hasActiveScholarWork() {
    if (this.relics.some((r) => r.discovered && r.connected && !r.excavated)) return true;
    if (this.steles.some((s) => s.connected && !s.completed)) return true;
    return false;
  }

  getScholarSpeedMult() {
    let pavilions = 0;
    for (const [k, t] of this.tiles.entries()) {
      if (t.built && !t.destroyed && this.features.get(k)?.pavilion) pavilions++;
    }
    const cityBonus = 1 + this.getImperialCityCount() * 0.15;
    const fastBonus = this.mode === 'fast' ? 1.25 : 1.0;
    const rationMult = this.lowRations ? 0.70 : 1.0;
    return (this.boons.studyFast ? 1.5 : 1.0) * (1 + pavilions * 0.35) * cityBonus * fastBonus * rationMult;
  }

  hasBeaconRelay() {
    for (const [k, t] of this.tiles.entries()) {
      if (t.built && !t.destroyed && this.features.get(k)?.beaconRelay) return true;
    }
    return false;
  }

  getFrontierAct() {
    const depth = this.getMaxDepthReached();
    const excavated = this.relics.filter((r) => r.excavated && !r.isPatchRelic).length;
    const effectiveWave = this.waveActive ? this.waveNumber : this.waveNumber + 1;
    let deepTiles = 0;
    for (const t of this.tiles.values()) {
      if (t.built && !t.destroyed && getDepthZone(t.q, t.r).zone >= 3) deepTiles++;
    }
    if (effectiveWave >= 8 && (deepTiles >= 8 || excavated >= 6)) {
      return { act: 3, label: 'ACT III · DEEP FRONTIER' };
    }
    if (effectiveWave >= 4 && (depth >= 2 || excavated >= 3)) {
      return { act: 2, label: 'ACT II · JADE STEPPE' };
    }
    return { act: 1, label: 'ACT I · INNER PASS' };
  }

  /**
   * Scaling Relic excavation hardness: each completed Relic/Antiquity raises future hardness by +18%,
   * making multiple Scholars and Scholar Pavilions genuinely valuable in long runs!
   */
  getExcavationHardnessMult() {
    const done = this.relics.filter((r) => r.excavated && !r.isPatchRelic).length;
    return Math.pow(1.18, done);
  }

  /**
   * Procedurally populate endless outer rings of frontier Ruins, Mending Stones & Antiquities
   * as the player expands further across the parchment!
   */
  ensureProceduralOuterRings() {
    const horizon = this.maxTileHexDist + 10;
    while (horizon >= 15 + (this.generatedOuterRings + 1) * 6) {
      this.generatedOuterRings++;
      const occupied = new Set([...this.tiles.keys(), ...this.landmarkKeys]);
      const ringRelics = generateOuterFrontierRing(this.generatedOuterRings, this.worldSeed, occupied);
      for (const rel of ringRelics) {
        this.relics.push(rel);
        this.relicKeys.add(rel.key);
        this.landmarkKeys.add(rel.key);
      }
    }
  }

  /**
   * Return all active/incoming raid sectors:
   * - Act I stays single-front (unless Fast mode Wave 4+)
   * - Act II+ splits into 2 angled fronts!
   */
  getIncomingSectors() {
    const idx = Math.max(0, SECTOR_NAMES.findIndex((s) => s.name === this.nextSector?.name));
    const baseMain = SECTOR_NAMES[idx] || SECTOR_NAMES[0];
    const activeBreaches = this.getActiveWallBreaches();
    const primaryBreach = this.getPrimaryBreachTarget();
    const decorateSector = (sec) => {
      if (primaryBreach && sec.name === primaryBreach.sectorName) {
        return { ...sec, angle: primaryBreach.angle, isBreach: true, breachKey: primaryBreach.key };
      }
      const other = activeBreaches.find((b) => b.sectorName === sec.name);
      if (other) {
        return { ...sec, angle: other.angle, isBreach: true, breachKey: other.key };
      }
      return sec;
    };
    const main = decorateSector(baseMain);
    const effectiveWave = this.waveActive ? this.waveNumber : this.waveNumber + 1;
    const act = this.getFrontierAct().act;
    const otherBreachedSector = (excludeNames) => {
      const b = activeBreaches.find((x) => !excludeNames.has(x.sectorName));
      if (!b) return null;
      const s = SECTOR_NAMES.find((item) => item.name === b.sectorName);
      return s ? decorateSector(s) : null;
    };
    // Never hit the player with multiple simultaneous fronts during the early waves!
    const tripleFront = act >= 3 && effectiveWave >= 10 && this.tiles.size >= 85;
    if (tripleFront) {
      const used = new Set([main.name]);
      const sec2 = otherBreachedSector(used) || decorateSector(SECTOR_NAMES[(idx + 2) % SECTOR_NAMES.length]);
      used.add(sec2.name);
      const fallback3 = SECTOR_NAMES[(idx + 4) % SECTOR_NAMES.length];
      const sec3 = otherBreachedSector(used)
        || decorateSector(used.has(fallback3.name) ? SECTOR_NAMES[(idx + 3) % SECTOR_NAMES.length] : fallback3);
      return [main, sec2, sec3];
    }
    const dualFront = (effectiveWave >= 4 && act >= 2) || (this.mode === 'fast' && effectiveWave >= 6);
    if (dualFront) {
      const used = new Set([main.name]);
      const alt = otherBreachedSector(used) || decorateSector(SECTOR_NAMES[(idx + 2) % SECTOR_NAMES.length]);
      return [main, alt];
    }
    return [main];
  }

  /**
   * Return all active threat points (every active raider or all incoming warning sectors)
   * so simultaneous multi-front attacks split Garrison across BOTH flanks instead of averaging to (0,0)!
   */
  getThreatPoints() {
    if (this.raiders.length > 0) {
      return this.raiders.map((r) => ({ x: r.x, z: r.z }));
    }
    if (this.raidsUnlocked && this.warningFired) {
      const dist = Math.max(14, (this.maxTileHexDist + 4) * 1.45);
      return this.getIncomingSectors().map((sec) => ({
        x: Math.cos(sec.angle) * dist,
        z: Math.sin(sec.angle) * dist,
      }));
    }
    return [];
  }

  /**
   * Nearest distance from a Watchtower tile to ANY active threat front.
   */
  getTowerThreatDist(t, threats) {
    if (!threats || threats.length === 0) return Infinity;
    const wp = hexToWorld(t.q, t.r);
    let minD = Infinity;
    for (const th of threats) {
      const d = Math.hypot(wp.x - th.x, wp.z - th.z);
      if (d < minD) minD = d;
    }
    return minD;
  }

  /**
   * Relative-frontline helper: computes the closest Watchtower distance to each active threat
   * so frontline towers on EVERY incoming flank are always recognized (even when a warning marker
   * is 25+ units out in the steppe on a huge map!), while rear towers on quiet flanks stay free.
   */
  computeFrontlineTowerBounds(towers, threats) {
    if (!threats || threats.length === 0 || !towers || towers.length === 0) return [];
    return threats.map((th) => {
      let minD = Infinity;
      for (const t of towers) {
        const wp = hexToWorld(t.q, t.r);
        const d = Math.hypot(wp.x - th.x, wp.z - th.z);
        if (d < minD) minD = d;
      }
      return { th, minD };
    });
  }

  isTowerNearFront(t, range, frontBounds) {
    if (!frontBounds || frontBounds.length === 0) return true;
    const wp = hexToWorld(t.q, t.r);
    for (const fb of frontBounds) {
      const d = Math.hypot(wp.x - fb.th.x, wp.z - fb.th.z);
      if (d <= Math.max(range + 8.5, fb.minD + 9.5)) return true;
    }
    return false;
  }

  /**
   * Multi-front Garrison Redeployment:
   * - First assigns ANY free/un-garrisoned Garrison workers (including Pikemen & Call-to-Arms recruits)
   *   into open threatened frontline Watchtowers BEFORE leaving anyone on the ground as a Pikeman!
   * - Splits archers across ALL threatened flanks (1 archer on each threatened tower before 2nd slots).
   * - Pulls archers out of distant rear towers into open frontline towers.
   */
  redeployGarrisonToFrontline() {
    const threats = this.getThreatPoints();

    const towers = [...this.tiles.values()].filter(
      (t) => t.built && !t.destroyed && this.features.get(t.key)?.watchtower
    );

    if (towers.length > 0) {
      const bowMult = (this.boons.bow ? 1.35 : 1.0) * (this.boons.brassOptics ? 1.25 : 1.0);
      const frontBounds = this.computeFrontlineTowerBounds(towers, threats);

      const towerInfo = towers.map((t) => {
        const f = this.features.get(t.key);
        const cap = f?.fortified ? 2 : 1;
        const range = (f?.fortified ? 7.2 : 5.8) * bowMult * (f?.beaconRelay ? 1.15 : 1.0);
        const threatD = this.getTowerThreatDist(t, threats);
        const inRange = threats.length > 0 && threatD <= range + 2.0;
        const nearFront = threats.length === 0 || this.isTowerNearFront(t, range, frontBounds);
        const isPrio = this.priorityTowers.has(t.key);
        return { t, cap, range, threatD, inRange, nearFront, isPrio };
      });

      // 1. During an active raid/warning, release archers from distant rear towers so they can
      //    staff open frontline Watchtowers (or hold the threatened wall as Pikemen if all frontline towers are full!)
      if (threats.length > 0) {
        for (const info of towerInfo) {
          if (!info.nearFront && !info.isPrio && info.t.occupants.length > 0) {
            for (const vid of [...info.t.occupants]) {
              const v = this.villagers.find((x) => x.id === vid);
              if (v) {
                this.releaseGarrison(v);
                v.taskType = null;
                v.state = 'idle';
              }
            }
          }
        }
      }

      const demandScore = (info, nextSlotIdx) => {
        const prioBonus = info.isPrio ? -1000 : 0;
        const rangeBonus = info.inRange ? -40 : 0;
        const rearPenalty = !info.nearFront && !info.isPrio ? 200 : 0;
        const crowdPenalty = nextSlotIdx * 24;
        const distTerm = Number.isFinite(info.threatD) ? info.threatD : 0;
        return prioBonus + rangeBonus + rearPenalty + crowdPenalty + distTerm;
      };

      // 2. IMMEDIATELY staff open frontline (or priority) Watchtowers using ANY un-garrisoned Garrison workers!
      const freeGarrison = this.villagers.filter(
        (v) => v.role === 'garrison' && !v.garrisonKey && v.state !== 'garrisoned'
      );
      while (freeGarrison.length > 0) {
        let bestNeed = null;
        let bestNeedScore = Infinity;
        for (const info of towerInfo) {
          if (info.t.occupants.length >= info.cap) continue;
          if (threats.length > 0 && !info.nearFront && !info.isPrio) continue;
          const sc = demandScore(info, info.t.occupants.length);
          if (sc < bestNeedScore) {
            bestNeedScore = sc;
            bestNeed = info;
          }
        }
        if (!bestNeed) break;

        // Pick the closest available Garrison worker to this open frontline Watchtower
        let bestIdx = 0;
        let bestDist = Infinity;
        for (let i = 0; i < freeGarrison.length; i++) {
          const d = hexDist(freeGarrison[i].q, freeGarrison[i].r, bestNeed.t.q, bestNeed.t.r);
          if (d < bestDist) {
            bestDist = d;
            bestIdx = i;
          }
        }
        const [v] = freeGarrison.splice(bestIdx, 1);
        v.garrisonKey = bestNeed.t.key;
        v.isPikeman = false;
        bestNeed.t.occupants.push(v.id);
        this.sendVillagerTo(v, bestNeed.t.q, bestNeed.t.r, bestNeed.t.key, 'garrison');
      }

      // 3. Rebalance remaining staffed towers if an actively threatened tower still needs archers
      if (towers.length > 1 && (threats.length > 0 || this.priorityTowers.size > 0)) {
        const donorScore = (info) => {
          if (info.t.occupants.length === 0) return -Infinity;
          const prioKeep = info.isPrio ? -1000 : 0;
          const activeKeep = info.inRange ? (info.t.occupants.length > 1 ? -12 : -50) : 0;
          const distTerm = Number.isFinite(info.threatD) ? info.threatD : 0;
          return prioKeep + activeKeep + distTerm + (info.t.occupants.length > 1 ? 18 : 0);
        };

        for (let moves = 0; moves < towers.length * 2; moves++) {
          let bestNeed = null;
          let bestNeedScore = Infinity;
          for (const info of towerInfo) {
            if (info.t.occupants.length >= info.cap) continue;
            if (threats.length > 0 && !info.nearFront && !info.isPrio) continue;
            const sc = demandScore(info, info.t.occupants.length);
            if (sc < bestNeedScore) {
              bestNeedScore = sc;
              bestNeed = info;
            }
          }
          if (!bestNeed) break;

          let bestDonor = null;
          let bestDonorScore = -Infinity;
          for (const info of towerInfo) {
            if (info === bestNeed || info.t.occupants.length === 0) continue;
            const sc = donorScore(info);
            if (sc > bestDonorScore) {
              bestDonorScore = sc;
              bestDonor = info;
            }
          }
          if (!bestDonor) break;

          const donorCurrentSlotScore = demandScore(bestDonor, bestDonor.t.occupants.length - 1);
          if (bestNeedScore + 3.0 >= donorCurrentSlotScore) break;

          const vid = bestDonor.t.occupants.pop();
          const v = this.villagers.find((x) => x.id === vid);
          if (!v) break;
          v.garrisonKey = bestNeed.t.key;
          bestNeed.t.occupants.push(v.id);
          this.sendVillagerTo(v, bestNeed.t.q, bestNeed.t.r, bestNeed.t.key, 'garrison');
        }
      }
    }

    // Pre-deploy Pikemen to the exact landing borders of ALL incoming raid fronts during warning!
    if (this.raiders.length === 0) {
      const landingTiles = [];
      const routes = this.getRaidPreviewPaths();
      for (const rt of routes) {
        if (!rt.pts || rt.pts.length === 0) continue;
        for (const p of rt.pts) {
          const h = worldToHex(p.x, p.z);
          const t = this.tiles.get(hexKey(h.q, h.r));
          if (t && t.built && !t.destroyed && t.biome !== BIOME.WATER) {
            // Pick the strongest defensive hex (Great Wall / Ridge / Hamlet) near the landing zone
            // instead of marching Pikemen out onto expendable flat Pastures/Roads in front of the wall!
            const bestFort = this.findBestDefenseTileNear(p.x, p.z) || t;
            if (!landingTiles.some((x) => x.key === bestFort.key)) landingTiles.push(bestFort);
            break;
          }
        }
      }
      if (landingTiles.length > 0) {
        const pikemen = this.villagers.filter((v) => v.role === 'garrison' && v.state !== 'garrisoned' && v.taskType !== 'garrison');
        pikemen.forEach((pk, idx) => {
          const destTile = landingTiles[idx % landingTiles.length];
          this.sendVillagerTo(pk, destTile.q, destTile.r, destTile.key, 'patrol');
        });
      }
    }
  }

  /**
   * Tactical terrain scoring for Pikemen (lower = better!):
   * - Real walls (The Great Wall & Ridges) hold Pikemen behind battlements instead of walking out
   *   onto exposed Pastures/Roads in front of the wall.
   * - On an unwalled flank (just Pastures/Roads in front of a Hamlet), Pikemen step straight onto
   *   the threatened Pasture/Road to fight instead of standing passively back on the Hamlet!
   * - Directly threatened Hamlets (d < 2.2) still draw Pikemen forward to protect them.
   */
  scorePikemanDefenseTile(t, targetX, targetZ) {
    const wp = hexToWorld(t.q, t.r);
    const d = Math.hypot(wp.x - targetX, wp.z - targetZ);
    const f = this.features.get(t.key);
    let terrainBias = 0;
    if (f?.greatWall) terrainBias = -2.8;
    else if (t.biome === BIOME.RIDGE) terrainBias = -1.8;
    else if (t.biome === BIOME.HAMLET) terrainBias = d < 2.2 ? -1.8 : -0.4;
    else if (f?.granary || f?.stable) terrainBias = -0.3;
    return d + terrainBias;
  }

  findBestDefenseTileNear(targetX, targetZ) {
    let best = null;
    let bestScore = Infinity;
    for (const t of this.tiles.values()) {
      if (!t.built || t.destroyed || t.biome === BIOME.WATER) continue;
      const sc = this.scorePikemanDefenseTile(t, targetX, targetZ);
      if (sc < bestScore) {
        bestScore = sc;
        best = t;
      }
    }
    return best;
  }

  /**
   * Find the best defensive tile for a Pikeman to guard (preferring Great Wall, Ridges, and
   * valuable Hamlets facing incoming fronts rather than expendable Pastures/Roads outside walls).
   */
  findBestPikemanGuardTile(v) {
    const threats = this.getThreatPoints();
    if (threats.length > 0) {
      const myThreat = threats[v.id % threats.length];
      return this.findBestDefenseTileNear(myThreat.x, myThreat.z);
    }

    // During peace, patrol Great Wall / Ridge / Hamlet border tiles rather than outer dirt roads!
    const candidates = [];
    for (const t of this.tiles.values()) {
      if (!t.built || t.destroyed || t.biome === BIOME.WATER) continue;
      const f = this.features.get(t.key);
      if (f?.greatWall || t.biome === BIOME.RIDGE || t.biome === BIOME.HAMLET) {
        candidates.push(t);
      }
    }
    if (candidates.length === 0) {
      for (const t of this.tiles.values()) {
        if (t.built && !t.destroyed && t.biome !== BIOME.WATER) candidates.push(t);
      }
    }
    if (candidates.length === 0) return null;

    candidates.sort((a, b) => hexDist(v.q, v.r, a.q, a.r) - hexDist(v.q, v.r, b.q, b.r));
    const pool = candidates.slice(0, Math.min(4, candidates.length));
    return pool[v.id % pool.length];
  }

  recomputeWorld(isInitial = false) {
    // Flood any pending Water hexes that are now adjacent to a built, intact tile!
    // (Keeps Water effortless without letting floating Water tips support build-ahead chaining.)
    let flooded = true;
    while (flooded) {
      flooded = false;
      for (const t of this.tiles.values()) {
        if (t.built || t.destroyed || t.biome !== BIOME.WATER) continue;
        for (const n of hexNeighbors(t.q, t.r)) {
          const nt = this.tiles.get(hexKey(n.q, n.r));
          if (nt && nt.built && !nt.destroyed) {
            t.built = true;
            t.buildProgress = 100;
            t.hp = t.maxHp;
            t.builtAt = this.time;
            flooded = true;
            break;
          }
        }
      }
    }

    const hadGreatWall = [...this.features.values()].some((f) => f?.greatWall);
    const hadImperialCity = [...this.features.values()].some((f) => f?.imperialCity);
    const hadTerrace = [...this.features.values()].some((f) => f?.imperialTerrace);
    const hadSilkRoad = [...this.features.values()].some((f) => f?.silkRoad);
    const activeMap = new Map();
    for (const [k, t] of this.tiles.entries()) {
      if (t.built && !t.destroyed) activeMap.set(k, t);
    }
    this.features = computeTileFeatures(activeMap);

    // Great Wall durability bonus (+60% max HP) & grand macro-synergy milestone callouts!
    let hasGreatWall = false;
    let wallBannerPos = null;
    let hasImperialCity = false;
    let cityBannerPos = null;
    let hasTerrace = false;
    let terracePos = null;
    let hasSilkRoad = false;
    let silkPos = null;
    for (const [k, t] of activeMap.entries()) {
      const f = this.features.get(k);
      if (t.biome === BIOME.RIDGE) {
        const targetMax = Math.round(this.getBaseMaxHp(BIOME.RIDGE) * (f?.greatWall ? 1.6 : 1.0));
        if (t.maxHp !== targetMax) {
          const frac = t.maxHp > 0 ? Math.min(1, t.hp / t.maxHp) : 1;
          t.maxHp = targetMax;
          t.hp = Math.round(targetMax * frac);
        }
      }
      if (f?.greatWall) {
        hasGreatWall = true;
        if (!wallBannerPos) wallBannerPos = hexToWorld(t.q, t.r);
      }
      if (f?.cityCenter) {
        hasImperialCity = true;
        cityBannerPos = hexToWorld(t.q, t.r);
      }
      if (f?.imperialTerrace) {
        hasTerrace = true;
        if (!terracePos) terracePos = hexToWorld(t.q, t.r);
      }
      if (f?.postStation) {
        hasSilkRoad = true;
        silkPos = hexToWorld(t.q, t.r);
      }
    }
    if (!isInitial && !hadGreatWall && hasGreatWall && wallBannerPos) {
      this.pushFx('callout', {
        x: wallBannerPos.x,
        z: wallBannerPos.z,
        text: '長城 THE GREAT WALL RISES!',
        color: '#a8261e',
      });
      this.emit('stele_completed');
    }
    if (!isInitial && !hadImperialCity && hasImperialCity && cityBannerPos) {
      this.pushFx('callout', {
        x: cityBannerPos.x,
        z: cityBannerPos.z,
        text: '京城 IMPERIAL CITY RISES! (−25% Rations, +25% Build)',
        color: '#9e5d14',
      });
      this.emit('stele_completed');
    }
    if (!isInitial && !hadTerrace && hasTerrace && terracePos) {
      this.pushFx('callout', {
        x: terracePos.x,
        z: terracePos.z,
        text: '皇田 IMPERIAL TERRACES! (+50% Harvest, +1 Grain/trip)',
        color: '#2b7042',
      });
      this.emit('stele_completed');
    }
    if (!isInitial && !hadSilkRoad && hasSilkRoad && silkPos) {
      this.pushFx('callout', {
        x: silkPos.x,
        z: silkPos.z,
        text: '絲路 THE SILK ROAD OPENS! (+30% Speed & Caravan Tribute)',
        color: '#8f6214',
      });
      this.emit('stele_completed');
    }

    // Check Stele connections
    for (const stele of this.steles) {
      let connected = false;
      for (const n of hexNeighbors(stele.q, stele.r)) {
        const nt = this.tiles.get(hexKey(n.q, n.r));
        if (nt && nt.built && !nt.destroyed) {
          connected = true;
          break;
        }
      }
      if (connected && !stele.connected) {
        stele.connected = true;
        const wp = hexToWorld(stele.q, stele.r);
        this.pushFx('callout', { x: wp.x, z: wp.z, text: `✦ ${stele.name} Connected!`, color: '#1c6d73' });
        this.emit('stele_connected', { stele });
      }
    }

    // Check Buried Relic / Antiquity connections
    for (const relic of this.relics) {
      if (!relic.discovered) continue;
      let connected = false;
      for (const n of hexNeighbors(relic.q, relic.r)) {
        const nt = this.tiles.get(hexKey(n.q, n.r));
        if (nt && nt.built && !nt.destroyed) {
          connected = true;
          break;
        }
      }
      if (connected && !relic.connected) {
        relic.connected = true;
        const wp = hexToWorld(relic.q, relic.r);
        this.pushFx('callout', { x: wp.x, z: wp.z, text: `◈ ${relic.name} Reached! (Assign SCHOLARS)`, color: '#9e261c' });
        this.emit('stele_connected', { stele: relic });
      }
    }

    // Sync toy canal boats on connected waterways linking 2+ Hamlets/Granaries!
    const routes = findWaterwayRoutes(activeMap, this.features);
    const oldById = new Map(this.boats.map((b) => [b.routeId, b]));
    const nextBoats = [];
    for (const route of routes) {
      const existing = oldById.get(route.id);
      if (existing) {
        existing.path = route.path;
        existing.segIdx = Math.min(existing.segIdx, Math.max(0, route.path.length - 2));
        nextBoats.push(existing);
      } else {
        const start = hexToWorld(route.path[0].q, route.path[0].r);
        nextBoats.push({
          id: this.nextEntityId++,
          routeId: route.id,
          path: route.path,
          segIdx: 0,
          t: 0,
          dir: 1, // 1 = forward, -1 = backward
          x: start.x,
          z: start.z,
          heading: 0,
          cargo: 'grain',
        });
        if (!isInitial) {
          this.pushFx('callout', { x: start.x, z: start.z, text: '⛵ Canal Trade Boat!', color: '#86e8ef' });
        }
      }
    }
    this.boats = nextBoats;

    // Track dynamic frontier extent so flow-field & camera expand endlessly with your pass!
    let maxD = 4;
    for (const t of this.tiles.values()) {
      const d = hexDist(0, 0, t.q, t.r);
      if (d > maxD) maxD = d;
    }
    this.maxTileHexDist = maxD;
    this.ensureProceduralOuterRings();

    // Rebuild cavalry flow-field dynamically around current frontier extent
    this.cavalryFlow = buildCavalryFlowField(this.tiles, Math.min(48, Math.max(20, maxD + 10)), this.features);
    // Clamp Grain & Stone cleanly to physical storage capacity (e.g. if a Granary or Watchtower is razed)
    if (this.tiles.size > 0) {
      this.grain = Math.min(this.grain, this.getGrainCap());
      this.stone = Math.min(this.stone, this.getStoneCap());
    }
    this.computeCelestialCityStatus(isInitial);
    this.mapVersion++;
  }

  /**
   * Detect The Celestial Walled City (天城) grand architectural victory:
   * - A closed continuous Great Wall (長城) loop enclosing 45+ interior hexes
   * - Contains an Imperial City (京城) inside the ring
   * - Zero empty/unbuilt/razed gaps inside (Steles & Ruin shrines count as sacred enclosed grounds)
   */
  computeCelestialCityStatus(isInitial = false) {
    const prevRing = Boolean(this.celestialCityStatus?.ringClosed);
    const wallSet = new Set();
    let minQ = Infinity;
    let maxQ = -Infinity;
    let minR = Infinity;
    let maxR = -Infinity;

    for (const [k, t] of this.tiles.entries()) {
      if (!t.built || t.destroyed) continue;
      if (this.features.get(k)?.greatWall) {
        wallSet.add(k);
        if (t.q < minQ) minQ = t.q;
        if (t.q > maxQ) maxQ = t.q;
        if (t.r < minR) minR = t.r;
        if (t.r > maxR) maxR = t.r;
      }
    }

    if (wallSet.size < 12) {
      this.celestialCityStatus = null;
      return;
    }

    const loQ = minQ - 2;
    const hiQ = maxQ + 2;
    const loR = minR - 2;
    const hiR = maxR + 2;
    // Safety cap on enormous sprawling maps
    if ((hiQ - loQ + 1) * (hiR - loR + 1) > 12000) {
      this.celestialCityStatus = null;
      return;
    }

    // Exterior flood-fill outside the Great Wall
    const outside = new Set();
    const startKey = hexKey(loQ, loR);
    outside.add(startKey);
    const queue = [{ q: loQ, r: loR }];
    let qHead = 0;

    while (qHead < queue.length) {
      const cur = queue[qHead++];
      for (const n of hexNeighbors(cur.q, cur.r)) {
        if (n.q < loQ || n.q > hiQ || n.r < loR || n.r > hiR) continue;
        const nk = hexKey(n.q, n.r);
        if (outside.has(nk) || wallSet.has(nk)) continue;
        outside.add(nk);
        queue.push({ q: n.q, r: n.r });
      }
    }

    // Collect strictly enclosed interior hexes
    const enclosedSet = new Set();
    const enclosedCoords = [];
    for (let q = minQ; q <= maxQ; q++) {
      for (let r = minR; r <= maxR; r++) {
        const k = hexKey(q, r);
        if (!outside.has(k) && !wallSet.has(k)) {
          enclosedSet.add(k);
          enclosedCoords.push({ q, r, key: k });
        }
      }
    }

    if (enclosedCoords.length < 45) {
      this.celestialCityStatus = null;
      return;
    }

    // Group enclosed hexes into connected districts and pick the grandest qualifying interior!
    const seen = new Set();
    let bestRegion = null;
    for (const cell of enclosedCoords) {
      if (seen.has(cell.key)) continue;
      seen.add(cell.key);
      const comp = [cell];
      let head = 0;
      while (head < comp.length) {
        const cur = comp[head++];
        for (const n of hexNeighbors(cur.q, cur.r)) {
          const nk = hexKey(n.q, n.r);
          if (!enclosedSet.has(nk) || seen.has(nk)) continue;
          seen.add(nk);
          comp.push({ q: n.q, r: n.r, key: nk });
        }
      }
      if (comp.length < 45) continue;
      let hasImperialCity = false;
      const gapKeys = [];
      for (const item of comp) {
        const t = this.tiles.get(item.key);
        const f = this.features.get(item.key);
        if (t && t.built && !t.destroyed) {
          if (f?.imperialCity) hasImperialCity = true;
        } else if (!this.landmarkKeys.has(item.key)) {
          gapKeys.push(item.key);
        }
      }
      const cand = {
        ringClosed: true,
        interiorSize: comp.length,
        wallSize: wallSet.size,
        hasImperialCity,
        gapKeys,
        complete: hasImperialCity && gapKeys.length === 0,
      };
      if (
        !bestRegion ||
        (cand.complete && !bestRegion.complete) ||
        (cand.hasImperialCity && !bestRegion.hasImperialCity) ||
        cand.interiorSize > bestRegion.interiorSize
      ) {
        bestRegion = cand;
      }
    }

    this.celestialCityStatus = bestRegion;

    if (!isInitial && bestRegion && !prevRing && !this.celestialCityVictory) {
      const msg = !bestRegion.hasImperialCity
        ? `天城 Great Wall Ring Closed (${bestRegion.interiorSize} hexes)! Build an Imperial City inside`
        : bestRegion.gapKeys.length > 0
          ? `天城 Great Wall Ring Closed! Seal ${bestRegion.gapKeys.length} gap${bestRegion.gapKeys.length === 1 ? '' : 's'} for Celestial City Victory`
          : `天城 The Celestial Walled City stands complete!`;
      this.pushFx('callout', { x: 0, z: 0, text: msg, color: '#9e5d14' });
      this.emit('stele_connected');
    }
  }

  getRaidPreviewPaths() {
    if (!this.raidsUnlocked || (!this.warningFired && !this.waveActive)) return [];
    const spawnR = Math.max(22, (this.maxTileHexDist + 7) * 1.65);
    return this.getIncomingSectors().map((sec) => ({
      sector: sec,
      pts: traceCavalryPreviewPath(sec.angle, this.cavalryFlow, spawnR, 30),
    }));
  }

  getRaidPreviewPath() {
    const all = this.getRaidPreviewPaths();
    return all.length > 0 ? all[0].pts : [];
  }

  getMaxDepthReached() {
    let maxZ = 1;
    for (const t of this.tiles.values()) {
      if (!t.built || t.destroyed) continue;
      const z = getDepthZone(t.q, t.r).zone;
      if (z > maxZ) maxZ = z;
    }
    return maxZ;
  }

  getPopCap() {
    let cap = 4 + (this.boons?.extraCap || 0);
    for (const [k, t] of this.tiles.entries()) {
      if (!t.built || t.destroyed) continue;
      if (t.biome === BIOME.HAMLET) {
        const f = this.features.get(k);
        cap += f?.imperialCity ? 4 : f?.courtyard ? 3 : 2;
      }
    }
    return cap;
  }

  getGrainCap() {
    let cap = 4;
    for (const [k, t] of this.tiles.entries()) {
      if (!t.built || t.destroyed) continue;
      const f = this.features.get(k);
      if (t.biome === BIOME.HAMLET) cap += f?.imperialCity ? 4 : f?.courtyard ? 3 : 2;
      else if (t.biome === BIOME.PASTURE) {
        if (f?.granary) cap += 6;
        if (f?.imperialTerrace) cap += 2;
      }
    }
    return cap;
  }

  getStoneCap() {
    let cap = 4;
    for (const [k, t] of this.tiles.entries()) {
      if (!t.built || t.destroyed) continue;
      const f = this.features.get(k);
      if (t.biome === BIOME.HAMLET) cap += f?.imperialCity ? 3 : f?.courtyard ? 2 : 1;
      else if (f?.watchtower) cap += f.fortified ? 5 : 3;
    }
    return cap;
  }

  getEffectivePieceCost(piece, cells) {
    if (!piece || piece.stoneCost === 0) {
      return { cost: 0, surcharge: 0, zoneName: null };
    }
    let maxZone = 1;
    let zoneName = null;
    for (const c of cells) {
      const z = getDepthZone(c.q, c.r);
      if (z.zone > maxZone) {
        maxZone = z.zone;
        zoneName = z.name;
      }
    }
    const surcharge = maxZone === 3 ? 2 : maxZone === 2 ? 1 : 0;
    return { cost: piece.stoneCost + surcharge, surcharge, zoneName };
  }

  getSpawnGrainCost() {
    let base = 5 + Math.floor(this.villagers.length * 1.15);
    if (this.boons.sluice) base *= 0.78;
    if (this.boons.bellHearth) base *= 0.78;
    if (this.getImperialCityCount() > 0) base *= 0.80;
    return Math.max(4, Math.round(base));
  }

  getWatchtowerStats() {
    let totalTowers = 0;
    let totalSlots = 0;
    let manned = 0;
    for (const [k, t] of this.tiles.entries()) {
      if (!t.built || t.destroyed) continue;
      const f = this.features.get(k);
      if (f?.watchtower) {
        totalTowers++;
        totalSlots += f.fortified ? 2 : 1;
        manned += t.occupants.length;
      }
    }
    return { totalTowers, totalSlots, manned };
  }

  getRazedCount() {
    let count = 0;
    for (const t of this.tiles.values()) {
      if (t.destroyed) count++;
    }
    return count;
  }

  getRichness() {
    let builtCount = 0;
    let buildingBonus = 0;
    for (const [k, t] of this.tiles.entries()) {
      if (!t.built || t.destroyed) continue;
      builtCount++;
      const f = this.features.get(k);
      if (f?.granary) buildingBonus += 3;
      if (f?.watchtower) buildingBonus += 2;
      if (f?.courtyard) buildingBonus += 1;
    }
    const expandedTiles = Math.max(0, builtCount - 7);
    const extraVillagers = Math.max(0, this.villagers.length - 5) * 2;
    const stelesConnected = this.steles.filter((s) => s.connected).length * 4;
    return Math.max(0, expandedTiles + Math.max(0, buildingBonus - 2) + extraVillagers + stelesConnected);
  }

  spawnVillager(q, r) {
    const wp = hexToWorld(q, r);
    const jitterAngle = Math.random() * Math.PI * 2;
    const id = this.nextEntityId++;
    const spotAng = id * 2.3999632 + (Math.random() - 0.5) * 0.45;
    const spotRad = 0.20 + (id % 3) * 0.065;
    const jx = Math.cos(spotAng) * spotRad;
    const jz = Math.sin(spotAng) * spotRad;
    const v = {
      id,
      x: wp.x + jx,
      z: wp.z + jz,
      jitterX: jx,
      jitterZ: jz,
      q,
      r,
      hp: 110,
      maxHp: 110,
      role: 'harvest',
      state: 'idle',
      path: [],
      targetKey: null,
      carry: null,
      carryAmount: 1,
      workTimer: 0,
      garrisonKey: null,
      isPikeman: false,
      attackCooldown: 0,
      facing: 0,
      hurtFlash: 0,
      bobPhase: Math.random() * Math.PI * 2,
    };
    this.villagers.push(v);
    return v;
  }

  adjustRoleQuota(role, delta) {
    if (!ROLES.includes(role)) return;
    const pop = this.villagers.length;
    if (delta > 0) {
      const sum = ROLES.reduce((acc, r) => acc + this.roleQuotas[r], 0);
      if (sum < pop) {
        this.roleQuotas[role]++;
      } else {
        const stealOrder = ['harvest', 'build', 'scholar', 'garrison'].filter((r) => r !== role);
        stealOrder.sort((a, b) => this.roleQuotas[b] - this.roleQuotas[a]);
        const donor = stealOrder.find((r) => this.roleQuotas[r] > 0);
        if (donor) {
          this.roleQuotas[donor]--;
          this.roleQuotas[role]++;
        }
      }
    } else if (delta < 0 && this.roleQuotas[role] > 0) {
      this.roleQuotas[role]--;
      const fallback = role === 'harvest' ? 'build' : 'harvest';
      this.roleQuotas[fallback]++;
    }
    this.rallyActive = false;
    this.savedQuotas = null;
    this.rebalanceVillagerRoles();
    this.emit('role_change');
  }

  toggleRallyHorn() {
    if (this.rallyActive && this.savedQuotas) {
      this.roleQuotas = { ...this.savedQuotas };
      this.savedQuotas = null;
      this.rallyActive = false;
      this.rebalanceVillagerRoles();
      this.emit('rally_off');
      return false;
    }

    const threats = this.getThreatPoints();
    let closestTowerDist = Infinity;
    const builtTowers = [];
    for (const [k, t] of this.tiles.entries()) {
      if (!t.built || t.destroyed) continue;
      const f = this.features.get(k);
      if (!f?.watchtower) continue;
      const td = threats.length > 0 ? this.getTowerThreatDist(t, threats) : 0;
      if (td < closestTowerDist) closestTowerDist = td;
      builtTowers.push({ k, f, td });
    }
    let frontlineSlots = 0;
    for (const tw of builtTowers) {
      const relevant = threats.length === 0 || this.priorityTowers.has(tw.k) || tw.td <= closestTowerDist + 9.5;
      if (relevant) frontlineSlots += tw.f.fortified ? 2 : 1;
    }

    const pop = this.villagers.length;
    this.savedQuotas = { ...this.roleQuotas };

    // War-footing balance: strong Garrison, substantial Harvest to sustain rations/upkeep,
    // a small dedicated Build crew for repairs, and a modest Scholar detachment if sites are active!
    const targetGarrison = Math.min(pop, Math.max(frontlineSlots + 4, Math.ceil(pop * 0.52)));
    const remaining = Math.max(0, pop - targetGarrison);
    const razedCount = this.getRazedCount();
    const targetBuild = remaining > 0
      ? Math.min(remaining, Math.max(1, Math.min(5, Math.ceil(pop * 0.08) + Math.min(3, razedCount))))
      : 0;
    const afterBuild = Math.max(0, remaining - targetBuild);
    const targetScholar = (afterBuild > 0 && this.hasActiveScholarWork())
      ? Math.min(afterBuild, Math.max(1, Math.min(this.savedQuotas.scholar || 2, Math.ceil(pop * 0.12))))
      : 0;
    const targetHarvest = Math.max(0, afterBuild - targetScholar);

    this.roleQuotas = {
      garrison: targetGarrison,
      harvest: targetHarvest,
      build: targetBuild,
      scholar: targetScholar,
    };
    this.rallyActive = true;
    this.rebalanceVillagerRoles();
    this.redeployGarrisonToFrontline();
    this.emit('rally_on');
    return true;
  }

  rebalanceVillagerRoles() {
    const pop = this.villagers.length;
    let sum = ROLES.reduce((acc, r) => acc + this.roleQuotas[r], 0);
    while (sum < pop) {
      this.roleQuotas.harvest++;
      sum++;
    }
    while (sum > pop) {
      let biggest = 'harvest';
      for (const r of ROLES) {
        if (this.roleQuotas[r] > this.roleQuotas[biggest]) biggest = r;
      }
      if (this.roleQuotas[biggest] > 0) {
        this.roleQuotas[biggest]--;
        sum--;
      } else break;
    }

    const counts = { harvest: 0, build: 0, garrison: 0, scholar: 0 };
    for (const v of this.villagers) counts[v.role]++;

    for (const role of ROLES) {
      while (counts[role] < this.roleQuotas[role]) {
        const donorRole = ROLES.find((r) => counts[r] > this.roleQuotas[r]);
        if (!donorRole) break;
        const cand =
          this.villagers.find((v) => v.role === donorRole && v.state === 'idle') ||
          this.villagers.find((v) => v.role === donorRole && v.state !== 'garrisoned') ||
          this.villagers.find((v) => v.role === donorRole);
        if (!cand) break;
        this.releaseGarrison(cand);
        cand.role = role;
        cand.isPikeman = role === 'garrison';
        cand.maxHp = role === 'garrison' ? 125 : 95;
        if (role === 'garrison') cand.hp = Math.max(cand.hp, 110);
        cand.state = 'idle';
        cand.path = [];
        cand.targetKey = null;
        counts[donorRole]--;
        counts[role]++;
      }
    }

    for (const v of this.villagers) {
      v.isPikeman = v.role === 'garrison' && v.state !== 'garrisoned';
      v.maxHp = v.role === 'garrison' ? 125 : 95;
    }
  }

  releaseGarrison(v) {
    if (v.garrisonKey) {
      const t = this.tiles.get(v.garrisonKey);
      if (t) {
        t.occupants = t.occupants.filter((id) => id !== v.id);
      }
      v.garrisonKey = null;
    }
  }

  pushFx(type, data) {
    this.fxEvents.push({ type, ...data });
  }

  consumeFxEvents() {
    const out = this.fxEvents;
    this.fxEvents = [];
    return out;
  }

  step(rawDt) {
    if (this.paused || this.gameOver) return;
    const dt = Math.min(rawDt, 0.05) * this.speed;
    this.time += dt;

    this.updateWaves(dt);
    this.updateArmyRations(dt);
    this.updateSilkRoadCaravans(dt);
    this.updateBoats(dt);
    this.updateVillagers(dt);
    this.updateWatchtowers(dt);
    this.updateLancers(dt);
    this.updateRaiders(dt);
    this.updateArrows(dt);
    this.updateTiles(dt);
    this.checkEndConditions();
  }

  updateTiles(dt) {
    for (const t of this.tiles.values()) {
      if (t.flash > 0) t.flash = Math.max(0, t.flash - dt * 3);
      if (t.fireCooldown > 0) t.fireCooldown = Math.max(0, t.fireCooldown - dt);
    }
  }

  /**
   * Standing Army, Scholar & Watchtower Logistics Upkeep (every 20s):
   * - Grain Rations: Garrison (0.25), Scholars (0.20), Imperial Lancers (0.75).
   *   If Grain would go negative, unpaid specialists auto-demobilize back to Harvesters
   *   in strict priority order: Scholars first -> Garrison next -> Lancers last!
   * - Watchtower Stone Upkeep: 0.15 Stone/20s per Watchtower (0.25 if Fortified).
   */
  updateArmyRations(dt) {
    this.flowSampleAge = (this.flowSampleAge || 0) + dt;
    if (this.zenMode) {
      this.lowRations = false;
      this.lowStoneUpkeep = false;
      return;
    }

    const grainRate = this.getRationRatePerCycle();
    const stoneRate = this.getTowerStoneUpkeepPerCycle();

    // Smooth recovery if player harvests enough Grain/Stone or stands down troops
    if (this.lowRations && (grainRate <= 0 || this.grain >= Math.max(2, Math.ceil(grainRate)))) {
      this.lowRations = false;
    }
    if (this.lowStoneUpkeep && (stoneRate <= 0 || this.stone >= Math.max(2, Math.ceil(stoneRate)))) {
      this.lowStoneUpkeep = false;
    }

    if (grainRate <= 0 && stoneRate <= 0) {
      this.rationTimer = 0;
      return;
    }

    this.rationTimer += dt;
    if (this.rationTimer < 20) return;
    this.rationTimer -= 20;

    const hamlets = [...this.tiles.values()].filter((t) => t.built && !t.destroyed && t.biome === BIOME.HAMLET);
    const home = hamlets[0] ? hexToWorld(hamlets[0].q, hamlets[0].r) : { x: 0, z: 0 };

    // 1. Grain Rations + Auto-Demobilization if Grain would go negative!
    if (grainRate > 0) {
      this.rationCarry = (this.rationCarry || 0) + grainRate;
      const due = Math.floor(this.rationCarry);
      if (due > 0) {
        this.rationCarry -= due;
        if (this.grain >= due) {
          this.grain -= due;
          this.lowRations = false;
          if (due >= 2) {
            this.pushFx('callout', {
              x: home.x,
              z: home.z,
              text: `−${due} Grain (Rations)`,
              color: '#8c6522',
            });
          }
        } else {
          let shortfall = due - this.grain;
          this.grain = 0;
          this.lowRations = true;

          // Never strip troops off the walls during an active raid or raid warning!
          const inBattle = this.waveActive || this.warningFired;
          let demobScholars = 0;
          let demobGarrison = 0;
          let demobLancers = 0;
          let rolesChanged = false;

          if (!inBattle) {
            // Demobilize gradually (max 2 Scholars, max 2 Garrison, max 1 Lancer per 20s cycle)
            // so a temporary dip never wipes out your entire Garrison in one tick!
            while (shortfall > 0 && this.roleQuotas.scholar > 0 && demobScholars < 2) {
              this.roleQuotas.scholar--;
              this.roleQuotas.harvest++;
              demobScholars++;
              rolesChanged = true;
              shortfall -= 0.20;
            }
            while (shortfall > 0 && this.roleQuotas.garrison > 0 && demobGarrison < 2) {
              this.roleQuotas.garrison--;
              this.roleQuotas.harvest++;
              demobGarrison++;
              rolesChanged = true;
              shortfall -= 0.25;
            }
            if (rolesChanged) {
              if (this.rallyActive && demobGarrison > 0) this.rallyActive = false;
              this.rebalanceVillagerRoles();
              this.emit('role_change');
            }
            if (shortfall > 0 && this.lancers.length > 0) {
              this.dismissJadeLancer();
              demobLancers++;
            }
          }

          const parts = [];
          if (demobScholars > 0) parts.push(`${demobScholars} Scholar${demobScholars > 1 ? 's' : ''}`);
          if (demobGarrison > 0) parts.push(`${demobGarrison} Garrison`);
          if (demobLancers > 0) parts.push(`${demobLancers} Lancer`);
          const msg = parts.length > 0
            ? `🌾 Out of Grain: ${parts.join(' + ')} → Harvesters!`
            : '⚠ Low Rations! (−30% Army & Scholars)';
          this.pushFx('callout', {
            x: home.x,
            z: home.z,
            text: msg,
            color: '#a8261e',
          });
        }
      }
    }

    // 2. Watchtower Stone Upkeep (keeps Stone Quarries relevant late-game!)
    if (stoneRate > 0) {
      this.stoneUpkeepCarry = (this.stoneUpkeepCarry || 0) + stoneRate;
      const stoneDue = Math.floor(this.stoneUpkeepCarry);
      if (stoneDue > 0) {
        this.stoneUpkeepCarry -= stoneDue;
        if (this.stone >= stoneDue) {
          this.stone -= stoneDue;
          this.lowStoneUpkeep = false;
        } else {
          this.stone = 0;
          this.lowStoneUpkeep = true;
          this.pushFx('callout', {
            x: home.x,
            z: home.z + 0.45,
            text: '⚠ Low Stone: Towers −25% dmg!',
            color: '#6b4226',
          });
        }
      }
    }
  }

  /**
   * Silk Road / Imperial Highway Caravan Tribute (every 30s per 7+ Road highway post-station):
   * Delivers +1 Grain, +1 Stone (and +1 Jade if Jade Sight is active & vault has space)!
   */
  updateSilkRoadCaravans(dt) {
    const stations = [];
    for (const [k, t] of this.tiles.entries()) {
      if (t.built && !t.destroyed && this.features.get(k)?.postStation) {
        stations.push(t);
      }
    }
    if (stations.length === 0) return;

    this.caravanTimer = (this.caravanTimer || 0) + dt;
    if (this.caravanTimer < 30) return;
    this.caravanTimer -= 30;

    for (const st of stations) {
      const wp = hexToWorld(st.q, st.r);
      const gCap = this.getGrainCap();
      const sCap = this.getStoneCap();
      const gAdd = Math.max(0, Math.min(1, gCap - this.grain));
      const sAdd = Math.max(0, Math.min(1, sCap - this.stone));
      this.grain += gAdd;
      this.stone += sAdd;
      this.recordResourceEarned('grain', 1);
      this.recordResourceEarned('stone', 1);
      let jadeTxt = '';
      if (this.veinSight >= 1) {
        const jAdd = this.addJade(1);
        if (jAdd > 0) jadeTxt = ' +1◆';
      }
      if (gAdd > 0 || sAdd > 0 || jadeTxt) {
        this.pushFx('callout', {
          x: wp.x,
          z: wp.z,
          text: `絲路 Caravan: +${gAdd}🌾 +${sAdd}🪨${jadeTxt}`,
          color: '#8f6214',
        });
      }
    }
  }

  /**
   * Glide toy canal sampans between water-connected Hamlets & Granaries,
   * awarding bonus Grain/Stone trade deliveries on each dock!
   */
  updateBoats(dt) {
    for (const b of this.boats) {
      if (!b.path || b.path.length < 2) continue;
      const fromIdx = b.dir === 1 ? b.segIdx : b.segIdx + 1;
      const toIdx = b.dir === 1 ? b.segIdx + 1 : b.segIdx;
      const a = hexToWorld(b.path[fromIdx].q, b.path[fromIdx].r);
      const c = hexToWorld(b.path[toIdx].q, b.path[toIdx].r);

      b.t += dt * 0.52;
      if (b.t >= 1) {
        b.t = 0;
        b.segIdx += b.dir;
        if (b.segIdx >= b.path.length - 1) {
          b.segIdx = b.path.length - 2;
          b.dir = -1;
          this.deliverBoatCargo(b, c.x, c.z);
        } else if (b.segIdx < 0) {
          b.segIdx = 0;
          b.dir = 1;
          this.deliverBoatCargo(b, c.x, c.z);
        }
      }

      const fIdx = b.dir === 1 ? b.segIdx : b.segIdx + 1;
      const tIdx = b.dir === 1 ? b.segIdx + 1 : b.segIdx;
      const p1 = hexToWorld(b.path[fIdx].q, b.path[fIdx].r);
      const p2 = hexToWorld(b.path[tIdx].q, b.path[tIdx].r);
      b.x = p1.x + (p2.x - p1.x) * b.t;
      b.z = p1.z + (p2.z - p1.z) * b.t;
      b.heading = Math.atan2(p2.x - p1.x, p2.z - p1.z);
    }
  }

  maybePushFullCallout(kind, x, z, text, color) {
    if (!this.lastFullCalloutAt) this.lastFullCalloutAt = { grain: -99, stone: -99, jade: -99 };
    const last = this.lastFullCalloutAt[kind] ?? -99;
    if (this.time - last < 12) return;
    this.lastFullCalloutAt[kind] = this.time;
    this.pushFx('callout', { x, z, text, color });
  }

  deliverBoatCargo(boat, x, z) {
    const amt = this.boons.grandBarges ? 2 : 1;
    if (boat.cargo === 'grain') {
      const cap = this.getGrainCap();
      const added = Math.max(0, Math.min(amt, cap - this.grain));
      this.grain += added;
      this.recordResourceEarned('grain', amt);
      if (added > 0) {
        this.pushFx('callout', { x, z, text: `⛵ +${added} Grain`, color: '#8f6514' });
      } else {
        this.maybePushFullCallout('grain', x, z, '⛵ Grain Full', '#9c6820');
      }
      boat.cargo = 'stone';
    } else {
      const cap = this.getStoneCap();
      const added = Math.max(0, Math.min(amt, cap - this.stone));
      this.stone += added;
      this.recordResourceEarned('stone', amt);
      if (added > 0) {
        this.pushFx('callout', { x, z, text: `⛵ +${added} Stone`, color: '#454e59' });
      } else {
        this.maybePushFullCallout('stone', x, z, '⛵ Stone Full', '#6c6252');
      }
      boat.cargo = 'grain';
    }
    if (this.boons.jadeBarges) {
      const addedJ = this.addJade(1);
      if (addedJ > 0) {
        this.pushFx('callout', { x: x + 0.3, z: z - 0.3, text: '◆ +1 Jade', color: '#1b6e52' });
      } else {
        this.maybePushFullCallout('jade', x + 0.3, z - 0.3, '◆ Jade Full', '#5c6b63');
      }
    }
  }

  /**
   * State-controlled Citizen recruitment: player chooses when to spend Grain to muster a new worker!
   */
  recruitVillager() {
    const cap = this.getPopCap();
    if (this.villagers.length >= cap) {
      return { ok: false, reason: 'At housing cap — build Hamlets' };
    }
    const cost = this.getSpawnGrainCost();
    if (this.grain < cost) {
      return { ok: false, reason: `Need ${cost} Grain` };
    }
    const hamlets = [...this.tiles.values()].filter((t) => t.built && !t.destroyed && t.biome === BIOME.HAMLET);
    if (hamlets.length === 0) {
      return { ok: false, reason: 'Need an intact Hamlet' };
    }
    const h = hamlets[Math.floor(Math.random() * hamlets.length)];
    this.grain -= cost;
    this.spawnVillager(h.q, h.r);
    this.rebalanceVillagerRoles();
    const wp = hexToWorld(h.q, h.r);
    this.pushFx('callout', { x: wp.x, z: wp.z, text: `+1 Citizen (−${cost}🌾)`, color: '#f3d08a' });
    this.emit('villager_born');
    return { ok: true, cost };
  }

  updatePopulationGrowth() {
    // Population growth is now controlled directly by the player via recruitVillager().
  }

  updateWaves(dt) {
    if (this.zenMode) return; // Zen Mode: peaceful endless frontier builder!

    if (!this.raidsUnlocked) {
      if (this.getRichness() >= this.raidThreshold) {
        this.raidsUnlocked = true;
        this.waveDuration = this.mode === 'fast' ? 78 : 115 + Math.round(Math.random() * 25);
        this.waveTimer = this.waveDuration;
        this.pushFx('callout', {
          x: 0,
          z: 0,
          text: 'Your prosperity stirs the outer steppe…',
          color: '#9e261c',
        });
        this.emit('raids_unlocked');
      }
      return;
    }

    if (!this.waveActive) {
      this.waveTimer -= dt;
      const warnLead = this.hasBeaconRelay() ? 26 : 18;
      if (!this.warningFired && this.waveTimer <= warnLead) {
        // If a wall breach is currently open, lock the incoming raid straight onto that breach!
        const breach = this.getPrimaryBreachTarget();
        if (breach) {
          const bSec = SECTOR_NAMES.find((s) => s.name === breach.sectorName);
          if (bSec) this.nextSector = bSec;
        }
        this.warningFired = true;
        this.redeployGarrisonToFrontline();
        this.emit('raid_warning', { wave: this.waveNumber + 1, sector: this.nextSector, isBreach: Boolean(breach) });
      }
      if (this.waveTimer <= 0) {
        this.spawnWave();
      }
    } else if (this.raiders.length === 0) {
      this.waveActive = false;
      this.warningFired = false;
      this.wakeBuildersForRebuild();
      const rewardStone = 2 + Math.min(4, Math.floor(this.waveNumber / 2));
      const rewardGrain = 2 + Math.min(3, Math.floor(this.waveNumber / 3));
      this.stone = Math.min(this.getStoneCap(), this.stone + rewardStone);
      this.grain = Math.min(this.getGrainCap(), this.grain + rewardGrain);
      if (this.mode === 'fast') {
        const recoveryBonus = this.villagers.length <= 4 ? 35 : this.villagers.length <= 6 ? 16 : 0;
        this.waveDuration = Math.round(Math.max(54, 78 - this.waveNumber * 2.0)) + recoveryBonus;
        if (recoveryBonus >= 35) {
          this.pushFx('callout', { x: 0, z: 0, text: 'The steppe falls quiet — rebuild your pass', color: '#5c4b3c' });
        }
      } else {
        const depth = this.getMaxDepthReached();
        const base = Math.max(62, 102 - depth * 9 - this.waveNumber * 1.8);
        // Breathing room after a brutal near-wipe so a comeback is genuinely possible!
        const recoveryBonus = this.villagers.length <= 4 ? 45 : this.villagers.length <= 6 ? 20 : 0;
        this.waveDuration = Math.round(base * (0.88 + Math.random() * 0.30)) + recoveryBonus;
        if (recoveryBonus >= 45) {
          this.pushFx('callout', { x: 0, z: 0, text: 'The steppe falls quiet — rebuild your pass', color: '#5c4b3c' });
        }
      }
      this.waveTimer = this.waveDuration;
      this.nextSector = this.pickNextSector();
      this.lancerBanner = null;
      this.emit('wave_cleared', {
        wave: this.waveNumber,
        rewardStone,
        rewardGrain,
      });
    } else {
      // Mid-wave garrison rebalancing: when one flank clears or new threats close in, shift archers!
      this.redeployTimer = (this.redeployTimer || 0) + dt;
      if (this.redeployTimer >= 2.0) {
        this.redeployTimer = 0;
        this.redeployGarrisonToFrontline();
      }
    }
  }

  spawnWave() {
    this.waveNumber++;
    this.waveActive = true;
    const act = this.getFrontierAct().act;
    const excavated = this.relics.filter((r) => r.excavated && !r.isPatchRelic).length;
    const effectiveTier = this.mode === 'fast'
      ? Math.min(this.waveNumber, Math.max(2, act * 3 + excavated + 1))
      : Math.min(this.waveNumber, act * 3 + excavated) + Math.floor(this.waveNumber * 0.35);

    const empireScale = Math.min(8, Math.floor(Math.max(0, this.tiles.size - 40) / 40));
    const baseCount = Math.min(34, 3 + Math.round(effectiveTier * 0.95) + empireScale);
    const lancerCount = (act >= 2 || this.waveNumber >= 3) ? Math.min(12, Math.floor(effectiveTier / 2.2)) : 0;

    const sectors = this.getIncomingSectors();

    // Smooth high-wave scaling (never explodes exponentially at Wave 25-40+!)
    const w = Math.max(1, this.waveNumber);
    const fastEarlyCushion = this.mode === 'fast' && w <= 4 ? 0.84 : 1.0;
    const hpWaveMult = (1 + (w - 1) * 0.11) * (1 + (act - 1) * 0.14) * fastEarlyCushion;
    const dmgWaveMult = (1 + Math.min(w - 1, 20) * 0.065 + Math.max(0, w - 21) * 0.025) * (1 + (act - 1) * 0.10);
    const bellDebuff = this.boons.bellToll ? 0.8 : 1.0;
    const spawnBaseDist = Math.max(22, (this.maxTileHexDist + 7) * 1.65);

    // Steppe Adaptation: large Jade Lancer fleets draw out a capped squad of Dread Lancers (max 4!)
    const dreadCount = this.lancers.length >= 3
      ? Math.min(4, Math.floor(this.lancers.length / 3))
      : 0;
    const bannerCount = act >= 2 ? 1 + (act >= 3 && this.waveNumber >= 8 ? 1 : 0) + (sectors.length >= 3 ? 1 : 0) : 0;
    const mistCount = act >= 3 ? 1 + (this.waveNumber >= 14 ? 1 : 0) : 0;
    const siegeCount = act >= 3 ? Math.min(4, 1 + Math.floor(Math.max(0, this.waveNumber - 6) / 6)) : 0;

    const pushRaider = (kind, sector, angleOff, distOff, extra = {}) => {
      const spreadScale = sector.isBreach ? 0.45 : 1.0;
      const angle = sector.angle + angleOff * spreadScale;
      const dist = spawnBaseDist + distOff;
      const x = Math.cos(angle) * dist;
      const z = Math.sin(angle) * dist;
      const h = worldToHex(x, z);

      let baseHp = 56 + Math.min(effectiveTier, 24) * 5;
      let spd = 1.95;
      let dmg = 15;
      let rng = 1.75;
      if (kind === 'lancer') {
        baseHp = 110 + Math.min(effectiveTier, 24) * 8; spd = 1.62; dmg = 22; rng = 1.45;
      } else if (kind === 'banner') {
        baseHp = 130 + Math.min(effectiveTier, 24) * 8; spd = 1.68; dmg = 16; rng = 1.70;
      } else if (kind === 'mist') {
        baseHp = 105 + Math.min(effectiveTier, 24) * 7; spd = 1.78; dmg = 13; rng = 1.90;
      } else if (kind === 'siege') {
        baseHp = 320 + Math.min(effectiveTier, 24) * 18; spd = 0.88; dmg = 34; rng = 9.2;
      }
      if (extra.isDread) {
        baseHp *= 1.25;
        dmg *= 1.15;
        spd = 1.95;
        rng = 1.55;
      }
      const hpVal = Math.round(baseHp * hpWaveMult * bellDebuff);
      const r = {
        id: this.nextEntityId++,
        kind,
        x,
        z,
        vx: -Math.cos(angle),
        vz: -Math.sin(angle),
        q: h.q,
        r: h.r,
        hp: hpVal,
        maxHp: hpVal,
        speed: spd,
        damage: Math.round(dmg * dmgWaveMult),
        range: rng,
        attackCooldown: 0.35 + Math.random() * 0.4,
        hurtFlash: 0,
        gallopPhase: Math.random() * Math.PI * 2,
        dustTimer: 0,
        fireAnim: 0,
        isDread: Boolean(extra.isDread),
        escortOfId: extra.escortOfId || null,
        escortSide: extra.escortSide || 0,
      };
      this.raiders.push(r);
      return r;
    };

    // Weight spawning toward breached sectors so hordes visibly pile through open wall gaps!
    const weightedSectors = [];
    for (const s of sectors) {
      weightedSectors.push(s);
      if (s.isBreach && sectors.length > 1) weightedSectors.push(s);
    }

    let idx = 0;
    for (let i = 0; i < baseCount; i++) {
      pushRaider('archer', weightedSectors[idx++ % weightedSectors.length], (Math.random() - 0.5) * 0.65, Math.random() * 4.5);
    }
    for (let i = 0; i < lancerCount; i++) {
      pushRaider('lancer', weightedSectors[idx++ % weightedSectors.length], (Math.random() - 0.5) * 0.60, Math.random() * 4.0);
    }
    for (let i = 0; i < dreadCount; i++) {
      pushRaider('lancer', weightedSectors[idx++ % weightedSectors.length], (Math.random() - 0.5) * 0.55, Math.random() * 3.0, { isDread: true });
    }
    for (let i = 0; i < bannerCount; i++) {
      pushRaider('banner', sectors[i % sectors.length], (Math.random() - 0.5) * 0.35, 1.5 + Math.random() * 2.0);
    }
    for (let i = 0; i < mistCount; i++) {
      pushRaider('mist', sectors[i % sectors.length], (Math.random() - 0.5) * 0.35, 1.0 + Math.random() * 2.0);
    }
    // Escorted Spectral Siege Columns: spawn in line with the horde + 2 Heavy Wraith Escorts pacing beside each cart!
    for (let i = 0; i < siegeCount; i++) {
      const sec = sectors[i % sectors.length];
      const angOff = (Math.random() - 0.5) * 0.32;
      const siege = pushRaider('siege', sec, angOff, 1.2 + Math.random() * 1.5);
      for (const side of [-1, 1]) {
        pushRaider('lancer', sec, angOff + side * 0.06, 0.8, {
          escortOfId: siege.id,
          escortSide: side,
          isDread: false,
        });
      }
    }

    this.redeployGarrisonToFrontline();
    this.emit('wave_start', { wave: this.waveNumber, count: this.raiders.length, sector: this.nextSector });
  }

  updateVillagers(dt) {
    const speedMult = this.boons.courier ? 1.35 : 1.0;

    for (const v of this.villagers) {
      if (v.hurtFlash > 0) v.hurtFlash = Math.max(0, v.hurtFlash - dt * 4);
      if (v.attackCooldown > 0) v.attackCooldown = Math.max(0, v.attackCooldown - dt);
      v.bobPhase += dt * 4.2;

      // Gentle passive healing when no raiders are right next to them
      if (v.hp < v.maxHp && this.raiders.length === 0) {
        v.hp = Math.min(v.maxHp, v.hp + 10 * dt);
      }

      const curHex = worldToHex(v.x, v.z);
      v.q = curHex.q;
      v.r = curHex.r;

      if (v.state === 'garrisoned') {
        v.isPikeman = false;
        const tower = this.tiles.get(v.garrisonKey);
        if (
          !tower ||
          !tower.built ||
          tower.destroyed ||
          !this.features.get(tower.key)?.watchtower ||
          v.role !== 'garrison'
        ) {
          this.releaseGarrison(v);
          v.state = 'idle';
        } else {
          const wp = hexToWorld(tower.q, tower.r);
          const slotIdx = tower.occupants.indexOf(v.id);
          const off = slotIdx === 1 ? 0.20 : -0.16;
          v.x += (wp.x + off - v.x) * Math.min(1, dt * 8);
          v.z += (wp.z + off * 0.5 - v.z) * Math.min(1, dt * 8);
        }
        continue;
      }

      // ACTIVE GARRISON: Always claim an open frontline Watchtower FIRST before fighting on foot as a Pikeman!
      if (v.role === 'garrison') {
        if (this.raiders.length > 0 && v.taskType !== 'garrison') {
          if (!v.garrisonKey) {
            v.towerCheckTimer = (v.towerCheckTimer || 0) - dt;
            if (v.towerCheckTimer <= 0) {
              v.towerCheckTimer = 0.85;
              const openTower = this.findOpenWatchtower(v.q, v.r);
              if (openTower) {
                openTower.occupants.push(v.id);
                v.garrisonKey = openTower.key;
                v.isPikeman = false;
                this.sendVillagerTo(v, openTower.q, openTower.r, openTower.key, 'garrison');
                continue;
              }
            }
          }
          v.isPikeman = true;
          this.tickPikemanCombat(v, dt, speedMult);
          continue;
        }
        v.isPikeman = v.taskType !== 'garrison';
      } else {
        v.isPikeman = false;
      }

      if (v.state === 'moving') {
        if (!v.path || v.path.length === 0) {
          this.onVillagerArrived(v);
          continue;
        }
        const nextNode = v.path[0];
        const baseDest = hexToWorld(nextNode.q, nextNode.r);
        const dest = { x: baseDest.x + (v.jitterX || 0), z: baseDest.z + (v.jitterZ || 0) };
        const dx = dest.x - v.x;
        const dz = dest.z - v.z;
        const d = Math.hypot(dx, dz);

        const tileHere = this.tiles.get(hexKey(v.q, v.r));
        const featHere = tileHere ? this.features.get(tileHere.key) : null;
        const isMilitaryMarch = v.role === 'garrison' && (v.taskType === 'garrison' || this.warningFired || this.waveActive);
        let tileSpeed = isMilitaryMarch ? 1.22 : 0.58;
        if (featHere?.silkRoad) tileSpeed = isMilitaryMarch ? 2.10 : 1.12;
        else if (tileHere?.biome === BIOME.ROAD || featHere?.greatWall) tileSpeed = isMilitaryMarch ? 1.65 : 0.84;
        else if (tileHere?.biome === BIOME.WATER) tileSpeed = isMilitaryMarch ? 0.65 : 0.36;
        const stepDist = tileSpeed * speedMult * dt;

        if (d > 0.01) v.facing = Math.atan2(dx, dz);

        if (d <= stepDist + 0.08) {
          v.x = dest.x;
          v.z = dest.z;
          v.path.shift();
          if (v.path.length === 0) {
            this.onVillagerArrived(v);
          }
        } else {
          v.x += (dx / d) * stepDist;
          v.z += (dz / d) * stepDist;
        }
        continue;
      }

      if (v.state === 'working') {
        this.tickVillagerWork(v, dt);
        continue;
      }

      this.assignVillagerTask(v);
    }

    // Gentle soft-body separation so multiple builders/harvesters/pikemen on one tile never stack into 1!
    for (let i = 0; i < this.villagers.length; i++) {
      const a = this.villagers[i];
      if (a.state === 'garrisoned') continue;
      for (let j = i + 1; j < this.villagers.length; j++) {
        const b = this.villagers[j];
        if (b.state === 'garrisoned') continue;
        const dx = a.x - b.x;
        const dz = a.z - b.z;
        const d = Math.hypot(dx, dz);
        const minSep = 0.42;
        if (d < minSep) {
          const ang = d > 0.001 ? Math.atan2(dz, dx) : (a.id * 1.9 + b.id);
          const push = (minSep - d) * Math.min(0.35, dt * 2.4);
          const px = Math.cos(ang) * push;
          const pz = Math.sin(ang) * push;
          const ah = worldToHex(a.x + px, a.z + pz);
          if (this.tiles.has(hexKey(ah.q, ah.r))) {
            a.x += px;
            a.z += pz;
          }
          const bh = worldToHex(b.x - px, b.z - pz);
          if (this.tiles.has(hexKey(bh.q, bh.r))) {
            b.x -= px;
            b.z -= pz;
          }
        }
      }
    }
  }

  /**
   * Frontier Pikeman defensive AI: strictly stays ON CLAIMED MAP TILES (never steps
   * into the dark no-man's-land!). Marches along your tiles to the border hex nearest
   * the incoming wraith horsemen and holds the line with pike thrusts.
   */
  tickPikemanCombat(v, dt, speedMult) {
    // 1. Pick highest-priority threat: spread Pikemen across multiple raiders & both fronts!
    const claimedByOthers = new Map();
    for (const o of this.villagers) {
      if (o === v || !o.isPikeman || !o.engageRaiderId) continue;
      claimedByOthers.set(o.engageRaiderId, (claimedByOthers.get(o.engageRaiderId) || 0) + 1);
    }

    let target = null;
    let bestScore = Infinity;
    for (const r of this.raiders) {
      const distToMe = Math.hypot(r.x - v.x, r.z - v.z);
      const crowdPenalty = (claimedByOthers.get(r.id) || 0) * 3.8;
      const stickyBonus = v.engageRaiderId === r.id ? -1.8 : 0;
      const score = distToMe + crowdPenalty + stickyBonus;
      if (score < bestScore) {
        bestScore = score;
        target = r;
      }
    }
    if (!target) {
      v.engageRaiderId = null;
      v.state = 'idle';
      return;
    }
    v.engageRaiderId = target.id;

    const dx = target.x - v.x;
    const dz = target.z - v.z;
    const d = Math.hypot(dx, dz) || 1;
    v.facing = Math.atan2(dx, dz);

    // Pike reach across the settlement edge = 1.95 units (skewers closing horsemen!)
    if (d <= 1.95) {
      v.state = 'fighting';
      if (v.attackCooldown <= 0) {
        v.attackCooldown = 0.90;
        const cinnMult = this.getIronPowerMult();
        const rationMult = this.lowRations ? 0.70 : 1.0;
        const dmg = Math.round((this.boons.bow ? 22 : 18) * (this.boons.reforgePikes ? 1.35 : 1.0) * cinnMult * rationMult);
        target.hp -= dmg;
        target.hurtFlash = 1;
        this.pushFx('hit', { x: target.x, z: target.z, color: 0xffe49c });
        this.emit('arrow_fire');
        if (target.hp <= 0) {
          this.raiders = this.raiders.filter((r) => r.id !== target.id);
          this.raidersDefeated++;
          this.pushFx('raider_die', { x: target.x, z: target.z });
          this.emit('raider_down');
        }
      }
      return;
    }

    // Pick the strongest defensive hex (preferring Great Wall, Ridges & valuable Hamlets
    // over expendable flat Pastures/Roads outside the wall!)
    let bestTile = this.findBestDefenseTileNear(target.x, target.z);
    if (!bestTile) return;
    const bestTileScore = this.scorePikemanDefenseTile(bestTile, target.x, target.z);

    // Hysteresis: keep current target tile unless the new tile is meaningfully stronger (eliminates zig-zagging!)
    const curTargetTile = v.targetKey ? this.tiles.get(v.targetKey) : null;
    if (curTargetTile && curTargetTile.built && !curTargetTile.destroyed && curTargetTile.biome !== BIOME.WATER) {
      const curScore = this.scorePikemanDefenseTile(curTargetTile, target.x, target.z);
      if (curScore <= bestTileScore + 0.95) {
        bestTile = curTargetTile;
      }
    }

    // Recompute on-map path only when target tile actually changes
    if (v.targetKey !== bestTile.key || ((!v.path || v.path.length === 0) && hexKey(v.q, v.r) !== bestTile.key)) {
      v.targetKey = bestTile.key;
      v.path = findVillagerPath(v.q, v.r, bestTile.q, bestTile.r, this.tiles, this.steleKeys, this.features);
    }

    if (v.path.length > 0) {
      const nextNode = v.path[0];
      const baseDest = hexToWorld(nextNode.q, nextNode.r);
      const dest = { x: baseDest.x + (v.jitterX || 0), z: baseDest.z + (v.jitterZ || 0) };
      const mdx = dest.x - v.x;
      const mdz = dest.z - v.z;
      const md = Math.hypot(mdx, mdz);
      const tileHere = this.tiles.get(hexKey(v.q, v.r));
      const featHere = tileHere ? this.features.get(tileHere.key) : null;
      // Brisk military march speed on Silk Road highways, Roads & Great Wall battlement walkways!
      const baseSpd = featHere?.silkRoad
        ? 1.95
        : (tileHere?.biome === BIOME.ROAD || featHere?.greatWall) ? 1.55 : 1.15;
      const step = baseSpd * speedMult * dt;
      if (md > 0.01) v.facing = Math.atan2(mdx, mdz);

      if (md <= step + 0.08) {
        v.x = dest.x;
        v.z = dest.z;
        v.path.shift();
      } else {
        const nx = v.x + (mdx / md) * step;
        const nz = v.z + (mdz / md) * step;
        const nh = worldToHex(nx, nz);
        if (this.tiles.has(hexKey(nh.q, nh.r))) {
          v.x = nx;
          v.z = nz;
        }
      }
      v.state = 'moving';
      return;
    }

    // Already on the border hex: step up to its outer edge (still strictly inside claimed land!)
    const tileCenter = hexToWorld(bestTile.q, bestTile.r);
    const toRx = target.x - tileCenter.x;
    const toRz = target.z - tileCenter.z;
    const toRLen = Math.hypot(toRx, toRz) || 1;
    const edgeX = tileCenter.x + (toRx / toRLen) * 0.62;
    const edgeZ = tileCenter.z + (toRz / toRLen) * 0.62;
    const edx = edgeX - v.x;
    const edz = edgeZ - v.z;
    const ed = Math.hypot(edx, edz);
    if (ed > 0.07) {
      const step = 1.15 * speedMult * dt;
      const nx = v.x + (edx / ed) * Math.min(step, ed);
      const nz = v.z + (edz / ed) * Math.min(step, ed);
      const nh = worldToHex(nx, nz);
      if (this.tiles.has(hexKey(nh.q, nh.r))) {
        v.x = nx;
        v.z = nz;
      }
      v.state = 'moving';
    } else if (d <= 2.65) {
      // Modest short-range border javelin toss to harass kiting horse-archers (cannot replace Watchtowers!)
      v.state = 'fighting';
      if (v.attackCooldown <= 0) {
        v.attackCooldown = 1.55;
        const cinnMult = this.getIronPowerMult();
        const rationMult = this.lowRations ? 0.70 : 1.0;
        const dmg = Math.round((this.boons.bow ? 13 : 10) * (this.boons.reforgePikes ? 1.3 : 1.0) * cinnMult * rationMult);
        this.arrows.push({
          fromPlayer: true,
          sx: v.x,
          sy: 0.42,
          sz: v.z,
          tx: target.x,
          tz: target.z,
          t: 0,
          duration: 0.25,
          damage: dmg,
          targetId: target.id,
        });
        this.emit('arrow_fire');
      }
    } else {
      v.state = 'idle';
    }
  }

  assignVillagerTask(v) {
    if (v.carry) {
      const drop = this.findNearestDropoff(v.q, v.r, v.carry);
      if (drop) {
        this.sendVillagerTo(v, drop.q, drop.r, drop.key, 'deliver');
        return;
      }
      v.carry = null;
    }

    // 1. Garrison role -> fill open completed Watchtower, else patrol as Pikeman!
    if (v.role === 'garrison') {
      const tower = this.findOpenWatchtower(v.q, v.r);
      if (tower) {
        tower.occupants.push(v.id);
        v.garrisonKey = tower.key;
        this.sendVillagerTo(v, tower.q, tower.r, tower.key, 'garrison');
        return;
      }
      // Guard the threatened frontier edge as a Pikeman (pre-positioned for incoming raids!)
      const guardTile = this.findBestPikemanGuardTile(v);
      if (guardTile) {
        if (hexKey(v.q, v.r) !== guardTile.key) {
          this.sendVillagerTo(v, guardTile.q, guardTile.r, guardTile.key, 'patrol');
        }
        return;
      }
    }

    // 2. Scholar role -> excavate connected Ruins/Antiquities first, then decipher Steles!
    if (v.role === 'scholar') {
      const relic = this.findConnectedRelic(v.q, v.r);
      if (relic) {
        const adj = this.findAdjacentBuiltTile(relic.q, relic.r);
        if (adj) {
          this.sendVillagerTo(v, adj.q, adj.r, relic.key, 'excavate');
          return;
        }
      }
      const stele = this.findConnectedStele(v.q, v.r);
      if (stele) {
        const adj = this.findAdjacentBuiltTile(stele.q, stele.r);
        if (adj) {
          this.sendVillagerTo(v, adj.q, adj.r, stele.key, 'study');
          return;
        }
      }
    }

    // 3. Build role -> raise emergent building scaffolding & rebuild Razed/damaged plots in parallel!
    if (v.role === 'build') {
      const buildSite = this.findNearestBuildOrRepair(v.q, v.r, v);
      if (buildSite) {
        this.sendVillagerTo(v, buildSite.q, buildSite.r, buildSite.key, 'build');
        return;
      }
    }

    // 4. Harvest role (and general fallback for idle builders/scholars)
    const gatherSite = this.findBestGatherSite(v.q, v.r);
    if (gatherSite) {
      this.sendVillagerTo(v, gatherSite.q, gatherSite.r, gatherSite.key, gatherSite.kind);
      return;
    }

    const anyBuild = this.findNearestBuildOrRepair(v.q, v.r, v);
    if (anyBuild) {
      this.sendVillagerTo(v, anyBuild.q, anyBuild.r, anyBuild.key, 'build');
      return;
    }

    const builtTiles = [...this.tiles.values()].filter((t) => !t.destroyed && t.biome !== BIOME.WATER);
    if (builtTiles.length > 0) {
      const rand = builtTiles[Math.floor(Math.random() * builtTiles.length)];
      this.sendVillagerTo(v, rand.q, rand.r, rand.key, 'wander');
    }
  }

  sendVillagerTo(v, goalQ, goalR, targetKey, taskType) {
    v.taskType = taskType;
    v.targetKey = targetKey;
    v.path = findVillagerPath(v.q, v.r, goalQ, goalR, this.tiles, this.steleKeys, this.features);
    v.state = 'moving';
  }

  onVillagerArrived(v) {
    if (v.taskType === 'garrison') {
      const t = this.tiles.get(v.garrisonKey);
      if (t && t.built && !t.destroyed && this.features.get(t.key)?.watchtower) {
        v.state = 'garrisoned';
        v.isPikeman = false;
      } else {
        this.releaseGarrison(v);
        v.state = 'idle';
      }
      return;
    }

    if (v.taskType === 'deliver') {
      if (v.carry === 'grain') {
        const cap = this.getGrainCap();
        const added = Math.max(0, Math.min(v.carryAmount, cap - this.grain));
        this.grain += added;
        this.recordResourceEarned('grain', v.carryAmount);
        if (added > 0) {
          this.pushFx('callout', { x: v.x, z: v.z, text: `+${added} Grain`, color: '#8a6212' });
        } else {
          this.maybePushFullCallout('grain', v.x, v.z, 'Grain Full', '#9c6820');
        }
      } else if (v.carry === 'stone') {
        const cap = this.getStoneCap();
        const added = Math.max(0, Math.min(v.carryAmount, cap - this.stone));
        this.stone += added;
        this.recordResourceEarned('stone', v.carryAmount);
        if (added > 0) {
          this.pushFx('callout', { x: v.x, z: v.z, text: `+${added} Stone`, color: '#454e59' });
        } else {
          this.maybePushFullCallout('stone', v.x, v.z, 'Stone Full', '#6c6252');
        }
      } else if (v.carry === 'jade') {
        const added = this.addJade(v.carryAmount);
        if (added > 0) {
          this.pushFx('callout', { x: v.x, z: v.z, text: `◆ +${added} Jade`, color: '#1b6e52' });
        } else {
          this.maybePushFullCallout('jade', v.x, v.z, '◆ Jade Full', '#5c6b63');
        }
      } else if (v.carry === 'iron' || v.carry === 'cinnabar') {
        this.cinnabar += v.carryAmount;
        this.pushFx('callout', { x: v.x, z: v.z, text: `◆ +${v.carryAmount} Iron`, color: '#7c5330' });
      } else if (v.carry === 'star_iron') {
        this.starIron += v.carryAmount;
        this.pushFx('callout', { x: v.x, z: v.z, text: `★ +${v.carryAmount} Star-Iron`, color: '#2d4c96' });
      }
      v.carry = null;
      v.carryAmount = 1;
      v.state = 'idle';
      return;
    }

    if (v.taskType === 'wander' || v.taskType === 'patrol') {
      v.state = 'idle';
      return;
    }

    v.state = 'working';
    v.workTimer = 0;
  }

  tickVillagerWork(v, dt) {
    if (v.taskType === 'build') {
      const tile = this.tiles.get(v.targetKey);
      if (!tile) {
        v.state = 'idle';
        return;
      }
      const mult = (this.boons.earth ? 1.5 : 1.0)
        * (this.getImperialCityCount() > 0 ? 1.25 : 1.0)
        * (this.mode === 'fast' ? 1.2 : 1.0);

      // 1. Construct staked land blueprint
      if (!tile.built) {
        tile.buildProgress = Math.min(100, tile.buildProgress + 13 * mult * dt);
        tile.hp = Math.min(tile.maxHp, tile.hp + (tile.maxHp * 0.55 * dt) / 2.8);
        if (tile.buildProgress >= 100) {
          tile.built = true;
          tile.builtAt = this.time;
          tile.destroyed = false;
          tile.maxHp = this.getBaseMaxHp(tile.biome);
          tile.hp = tile.maxHp;
          this.recomputeWorld(false);
          const wp = hexToWorld(tile.q, tile.r);
          this.pushFx('build_done', { x: wp.x, z: wp.z, biome: tile.biome });
          this.emit('tile_built', { tile });
          v.state = 'idle';
        }
        return;
      }

      // 2. Rebuild razed (costs 1 Stone once started!) or repair damaged plot
      if (tile.destroyed || tile.hp < tile.maxHp) {
        if (tile.destroyed && !tile.rebuildPaid) {
          if (this.stone < 1) {
            v.state = 'idle';
            return;
          }
          this.stone -= 1;
          tile.rebuildPaid = true;
          const wp = hexToWorld(tile.q, tile.r);
          this.pushFx('callout', { x: wp.x, z: wp.z, text: '−1 Stone (Rebuild)', color: '#5c4d3e' });
        }
        tile.hp = Math.min(tile.maxHp, tile.hp + 48 * mult * dt);
        if (tile.destroyed && tile.hp >= tile.maxHp * 0.65) {
          tile.destroyed = false;
          tile.rebuildPaid = false;
          if (this.priorityRepairKey === tile.key) this.priorityRepairKey = null;
          if (tile.biome === BIOME.RIDGE && this.lastWallBreach?.key === tile.key) {
            this.lastWallBreach = this.getActiveWallBreaches()[0] || null;
          }
          this.recomputeWorld(false);
          const wp = hexToWorld(tile.q, tile.r);
          this.pushFx('build_done', { x: wp.x, z: wp.z, biome: tile.biome });
          this.pushFx('callout', { x: wp.x, z: wp.z, text: '⚒ Rebuilt!', color: '#2b7042' });
          this.emit('tile_built', { tile });
        }
        if (tile.hp >= tile.maxHp) {
          v.state = 'idle';
        }
        return;
      }

      v.state = 'idle';
      return;
    }

    if (v.taskType === 'harvest_grain') {
      const tile = this.tiles.get(v.targetKey);
      if (!tile || !tile.built || tile.destroyed || tile.biome !== BIOME.PASTURE) {
        v.state = 'idle';
        return;
      }
      const f = this.features.get(tile.key);
      let workDuration = 5.4;
      if (f?.irrigated) workDuration *= 0.62;
      if (f?.granary) workDuration *= 0.72;
      if (f?.imperialTerrace) workDuration *= 0.66;
      if (this.boons.sluice) workDuration *= 0.7;
      if (this.boons.imperialPaddies) workDuration *= 0.72;

      v.workTimer += dt;
      if (v.workTimer >= workDuration) {
        v.carry = 'grain';
        v.carryAmount = (f?.irrigated || f?.granary ? 2 : 1) + (f?.imperialTerrace ? 1 : 0);
        v.state = 'idle';
      }
      return;
    }

    if (v.taskType === 'harvest_stone') {
      const tile = this.tiles.get(v.targetKey);
      if (!tile || !tile.built || tile.destroyed || tile.biome !== BIOME.RIDGE) {
        v.state = 'idle';
        return;
      }
      v.workTimer += dt;
      if (v.workTimer >= 4.0) {
        v.carry = 'stone';
        v.carryAmount = 1;
        v.state = 'idle';
      }
      return;
    }

    if (v.taskType === 'harvest_vein') {
      const tile = this.tiles.get(v.targetKey);
      const vein = tile ? this.getVein(tile.q, tile.r) : null;
      if (!tile || !tile.built || tile.destroyed || !vein || vein.tier > this.veinSight) {
        v.state = 'idle';
        return;
      }
      v.workTimer += dt;
      if (v.workTimer >= 9.5) {
        v.carry = vein.kind;
        v.carryAmount = 1;
        v.state = 'idle';
      }
      return;
    }

    if (v.taskType === 'excavate') {
      const relic = this.relics.find((r) => r.key === v.targetKey);
      if (!relic || relic.excavated || !relic.connected || this.pendingRelicChoice) {
        v.state = 'idle';
        return;
      }
      const baseRate = relic.isPatchRelic ? 4.5 : relic.isAntiquity ? 1.7 : 2.8;
      const hardness = relic.isPatchRelic ? 1.0 : this.getExcavationHardnessMult();
      const rate = (baseRate / hardness) * this.getScholarSpeedMult();
      relic.progress = Math.min(100, relic.progress + rate * dt);
      if (relic.progress >= 100 && !this.pendingRelicChoice) {
        if (relic.isPatchRelic) {
          relic.excavated = true;
          const grant = relic.patchGrant || 2;
          this.patchTokens += grant;
          this.collectedSeals.push({ kanji: relic.kanji, name: relic.name, isAntiquity: false });
          const wp = hexToWorld(relic.q, relic.r);
          this.pushFx('callout', { x: wp.x, z: wp.z, text: `❖ +${grant} Hole Patches!`, color: '#7d560f' });
          this.emit('relic_resolved', { relic, choiceId: 'patch_grant' });
          v.state = 'idle';
        } else {
          this.pendingRelicChoice = relic;
          this.paused = true;
          this.emit('relic_event', { relic });
          v.state = 'idle';
        }
      }
      return;
    }

    if (v.taskType === 'study') {
      const stele = this.steles.find((s) => s.key === v.targetKey);
      if (!stele || stele.completed || !stele.connected) {
        v.state = 'idle';
        return;
      }
      stele.progress = Math.min(100, stele.progress + 1.4 * this.getScholarSpeedMult() * dt);
      if (stele.progress >= 100) {
        stele.completed = true;
        this.boons[stele.id] = true;
        if (stele.id === 'earth') {
          for (const t of this.tiles.values()) {
            const newMax = this.getBaseMaxHp(t.biome);
            const ratio = t.hp / t.maxHp;
            t.maxHp = newMax;
            t.hp = Math.min(newMax, Math.round(newMax * Math.max(ratio, 0.75)));
          }
        }
        const wp = hexToWorld(stele.q, stele.r);
        this.pushFx('callout', { x: wp.x, z: wp.z, text: `★ ${stele.name}!`, color: '#ffe07a' });
        this.emit('stele_completed', { stele });
        v.state = 'idle';
      }
      return;
    }

    v.state = 'idle';
  }

  findOpenWatchtower(q, r) {
    const threats = this.getThreatPoints();
    const bowMult = (this.boons.bow ? 1.35 : 1.0) * (this.boons.brassOptics ? 1.25 : 1.0);
    const allTowers = [...this.tiles.values()].filter(
      (t) => t.built && !t.destroyed && this.features.get(t.key)?.watchtower
    );
    const frontBounds = this.computeFrontlineTowerBounds(allTowers, threats);
    let best = null;
    let bestScore = Infinity;

    for (const t of allTowers) {
      const f = this.features.get(t.key);
      const cap = f.fortified ? 2 : 1;
      if (t.occupants.length >= cap) continue;

      const isPrio = this.priorityTowers.has(t.key);
      const prioBonus = isPrio ? -1000 : 0;
      let score;
      if (threats.length > 0) {
        const range = (f.fortified ? 7.2 : 5.8) * bowMult * (f.beaconRelay ? 1.15 : 1.0);
        if (!isPrio && !this.isTowerNearFront(t, range, frontBounds)) continue;
        const minThreatD = this.getTowerThreatDist(t, threats);
        score = prioBonus + minThreatD * 2.0 + t.occupants.length * 24 + hexDist(q, r, t.q, t.r) * 0.35;
      } else {
        // Calm period: fill priority towers first, else closest open tower
        score = prioBonus + hexDist(q, r, t.q, t.r) + t.occupants.length * 8;
      }

      if (score < bestScore) {
        bestScore = score;
        best = t;
      }
    }
    return best;
  }

  findPerimeterPatrolTile(q, r) {
    const outer = [];
    for (const t of this.tiles.values()) {
      if (!t.built || t.destroyed || t.biome === BIOME.WATER) continue;
      const hasOpenEdge = hexNeighbors(t.q, t.r).some((n) => !this.tiles.has(hexKey(n.q, n.r)));
      if (hasOpenEdge) outer.push(t);
    }
    if (outer.length === 0) return null;
    return outer[Math.floor(Math.random() * outer.length)];
  }

  findConnectedRelic(q, r) {
    let best = null;
    let bestD = Infinity;
    for (const rel of this.relics) {
      if (!rel.discovered || !rel.connected || rel.excavated) continue;
      const d = hexDist(q, r, rel.q, rel.r);
      if (d < bestD) {
        bestD = d;
        best = rel;
      }
    }
    return best;
  }

  findConnectedStele(q, r) {
    let best = null;
    let bestD = Infinity;
    for (const s of this.steles) {
      if (!s.connected || s.completed) continue;
      const d = hexDist(q, r, s.q, s.r);
      if (d < bestD) {
        bestD = d;
        best = s;
      }
    }
    return best;
  }

  findAdjacentBuiltTile(q, r) {
    for (const n of hexNeighbors(q, r)) {
      const t = this.tiles.get(hexKey(n.q, n.r));
      if (t && t.built && !t.destroyed) return t;
    }
    return null;
  }

  /**
   * Immediately wake Builders who are wandering, doing fallback harvesting (empty-handed),
   * or building a fresh blueprint when urgent razed plots need parallel reconstruction!
   */
  wakeBuildersForRebuild() {
    for (const v of this.villagers) {
      if (v.role !== 'build' || v.carry) continue;
      if (v.taskType === 'build') {
        const t = this.tiles.get(v.targetKey);
        // Only interrupt a Builder if they're working on an unbuilt blueprint (not already repairing a razed tile)
        if (t && !t.built && !t.destroyed) {
          v.state = 'idle';
          v.path = [];
        }
      } else if (v.taskType !== 'deliver') {
        v.state = 'idle';
        v.path = [];
      }
    }
  }

  /**
   * Parallel, proximity-aware Builder assignment:
   * 1. Razed tiles ALWAYS outrank new blueprints (Hamlets > Great Wall/Towers > Pastures > Quarries > Roads).
   * 2. Counts Builders already heading to / working on each tile so 12 Builders fan out across
   *    12 different razed tiles simultaneously instead of dogpiling 1 tile at a time!
   * 3. Strong proximity weight (hexDist * 1.35) so each Builder fixes the nearest breach first.
   * 4. Avoids sending Builders directly into active raiders still camping on a razed tile.
   */
  findNearestBuildOrRepair(q, r, selfVillager = null) {
    const canWorkTile = (t) => {
      if (!t) return false;
      if (!t.built) return t.biome !== BIOME.WATER;
      if (t.destroyed) return Boolean(t.rebuildPaid) || this.stone >= 1;
      return t.hp < t.maxHp * 0.92;
    };

    // Count how many OTHER Builders are already assigned to each tile for true parallelization!
    const claimedCounts = new Map();
    for (const o of this.villagers) {
      if (o === selfVillager) continue;
      if (o.taskType === 'build' && o.targetKey && (o.state === 'moving' || o.state === 'working')) {
        claimedCounts.set(o.targetKey, (claimedCounts.get(o.targetKey) || 0) + 1);
      }
    }

    // Clear stale priorityRepairKey if already restored
    if (this.priorityRepairKey) {
      const pt = this.tiles.get(this.priorityRepairKey);
      if (!pt || (pt.built && !pt.destroyed && pt.hp >= pt.maxHp * 0.95)) {
        this.priorityRepairKey = null;
      }
    }

    const stoneCritical = this.stone <= 2;
    const grainCritical = this.grain < this.getSpawnGrainCost() * 0.6;

    const isWallRidgeOrGate = (t) => {
      if (t.biome !== BIOME.RIDGE && t.biome !== BIOME.ROAD) return false;
      let adjRidges = 0;
      for (const n of hexNeighbors(t.q, t.r)) {
        const nt = this.tiles.get(hexKey(n.q, n.r));
        if (nt && nt.biome === BIOME.RIDGE) adjRidges++;
      }
      return adjRidges >= 2;
    };

    const tilePriority = (t) => {
      const isPrio = this.priorityRepairKey && t.key === this.priorityRepairKey;
      const prioBonus = isPrio ? -24 : 0;

      if (t.destroyed) {
        const paidBonus = t.rebuildPaid ? -3 : 0;
        if (t.biome === BIOME.HAMLET) return 0 + paidBonus + prioBonus;
        if (isWallRidgeOrGate(t)) return (stoneCritical ? 7 : 4) + paidBonus + prioBonus;
        if (t.biome === BIOME.PASTURE) return (grainCritical ? 3 : 6) + paidBonus + prioBonus;
        if (t.biome === BIOME.RIDGE) return (stoneCritical ? 3 : 8) + paidBonus + prioBonus;
        return 14 + paidBonus + prioBonus; // Razed standalone Road
      }
      if (!t.built) {
        // New blueprints always wait until nearby razed tiles are claimed!
        return (t.biome === BIOME.HAMLET ? 20 : 24) + prioBonus;
      }
      // Minor hull repairs on intact damaged tiles (lowest urgency)
      return (t.biome === BIOME.HAMLET || isWallRidgeOrGate(t) ? 28 : 36) + prioBonus;
    };

    let best = null;
    let bestScore = Infinity;
    for (const t of this.tiles.values()) {
      if (!canWorkTile(t)) continue;
      const claimed = claimedCounts.get(t.key) || 0;
      const isPrio = this.priorityRepairKey && t.key === this.priorityRepairKey;
      // Spread Builders across separate razed tiles (allow 2-3 on player-clicked priority!)
      const crowdPenalty = claimed * (isPrio ? 10 : 19);

      // Avoid marching Builders straight into active wraiths camping on top of a razed hex
      let dangerPenalty = 0;
      if (this.raiders.length > 0) {
        const wp = hexToWorld(t.q, t.r);
        for (const rd of this.raiders) {
          if (Math.hypot(rd.x - wp.x, rd.z - wp.z) < 3.4) {
            dangerPenalty = 22;
            break;
          }
        }
      }

      const distPenalty = hexDist(q, r, t.q, t.r) * 1.35;
      const score = tilePriority(t) + distPenalty + crowdPenalty + dangerPenalty;
      if (score < bestScore) {
        bestScore = score;
        best = t;
      }
    }
    return best;
  }

  findBestGatherSite(q, r) {
    const grainFull = this.grain >= this.getGrainCap();
    const stoneFull = this.stone >= this.getStoneCap();
    const jadeFull = this.jade >= this.getJadeCap();
    const preferStone = !stoneFull && (grainFull || this.stone < this.grain * 0.9 || this.stone < 5);
    const pastures = [];
    const quarries = [];
    const veinSites = [];
    for (const [k, t] of this.tiles.entries()) {
      if (!t.built || t.destroyed) continue;
      if (this.veinSight >= 1 && t.biome !== BIOME.WATER) {
        const vein = this.getVein(t.q, t.r);
        if (vein && vein.tier <= this.veinSight && !(vein.kind === 'jade' && jadeFull)) veinSites.push(t);
      }
      if (!grainFull && t.biome === BIOME.PASTURE) pastures.push(t);
      else if (!stoneFull && t.biome === BIOME.RIDGE) {
        const f = this.features.get(k);
        if (f?.quarry || !f?.watchtower) quarries.push(t);
      }
    }

    const pickClosest = (arr, kind) => {
      if (arr.length === 0) return null;
      let best = arr[0];
      let bestScore = Infinity;
      for (const t of arr) {
        const f = this.features.get(t.key);
        const bonus = kind === 'harvest_grain' && f?.irrigated ? -2.2 : 0;
        const score = hexDist(q, r, t.q, t.r) + bonus + Math.random() * 1.4;
        if (score < bestScore) {
          bestScore = score;
          best = t;
        }
      }
      return { q: best.q, r: best.r, key: best.key, kind };
    };

    if (veinSites.length > 0 && Math.random() < 0.34) {
      return pickClosest(veinSites, 'harvest_vein');
    }
    if (preferStone && quarries.length > 0) return pickClosest(quarries, 'harvest_stone');
    if (pastures.length > 0) return pickClosest(pastures, 'harvest_grain');
    if (quarries.length > 0) return pickClosest(quarries, 'harvest_stone');
    return null;
  }

  findNearestDropoff(q, r, carryKind) {
    let best = null;
    let bestD = Infinity;
    for (const [k, t] of this.tiles.entries()) {
      if (!t.built || t.destroyed) continue;
      const f = this.features.get(k);
      const validDrop =
        t.biome === BIOME.HAMLET ||
        (carryKind === 'grain' && f?.granary) ||
        (carryKind === 'stone' && f?.watchtower);
      if (!validDrop) continue;
      const d = hexDist(q, r, t.q, t.r);
      if (d < bestD) {
        bestD = d;
        best = t;
      }
    }
    return best;
  }

  updateWatchtowers(dt) {
    if (this.raiders.length === 0) return;

    const bowMult = (this.boons.bow ? 1.35 : 1.0) * (this.boons.brassOptics ? 1.25 : 1.0) * (1 + (this.starIron || 0) * 0.08);
    const cinnMult = this.getIronPowerMult();

    for (const [k, t] of this.tiles.entries()) {
      if (!t.built || t.destroyed) continue;
      const f = this.features.get(k);
      if (!f?.watchtower) continue;

      const archers = t.occupants.filter((id) => {
        const v = this.villagers.find((x) => x.id === id);
        return v && v.state === 'garrisoned';
      }).length;
      if (archers === 0) continue;
      if (t.fireCooldown > 0) continue;

      const wp = hexToWorld(t.q, t.r);
      const relayMult = f.beaconRelay ? 1.15 : 1.0;
      const range = (f.fortified ? 7.6 : 6.2) * bowMult * relayMult;

      let target = null;
      let bestD = range;
      for (const r of this.raiders) {
        const d = Math.hypot(r.x - wp.x, r.z - wp.z);
        if (d < bestD) {
          bestD = d;
          target = r;
        }
      }

      if (target) {
        const stoneMult = this.lowStoneUpkeep ? 0.75 : 1.0;
        const wallDmgMult = f.greatWall ? 1.20 : 1.0;
        const dmg = Math.round((f.fortified ? 22 : 16) * (this.boons.bow ? 1.35 : 1.0) * cinnMult * stoneMult * wallDmgMult);
        const rationSlow = this.lowRations ? 1.55 : 1.0;
        t.fireCooldown = ((f.fortified ? 0.95 : 1.15) / Math.pow(archers, 0.72)) * rationSlow;
        this.arrows.push({
          fromPlayer: true,
          sx: wp.x,
          sy: f.fortified ? 1.35 : 1.15,
          sz: wp.z,
          tx: target.x + target.vx * 0.22,
          tz: target.z + target.vz * 0.22,
          t: 0,
          duration: Math.max(0.22, bestD / 16),
          damage: dmg,
          targetId: target.id,
        });
        this.emit('arrow_fire');
      }
    }
  }

  /**
   * Imperial Jade Lancer Hit-and-Run Cavalry AI:
   * - Rides freely off-map across the steppe (avoiding Canals) to intercept raids early.
   * - Executes thunderous lance charges -> sweeps through with momentum -> arcs wide -> wheels back!
   * - Retreats to nearest Hamlet to recover when < 30% HP so expensive Jade cavalry don't suicide.
   * - Follows player's optional Jade Rally Pennant when planted!
   */
  updateLancers(dt) {
    if (this.lancers.length === 0) return;

    const waveTier = Math.max(1, this.waveNumber);
    const cinnMult = this.getIronPowerMult();
    const pikeBonus = this.boons.reforgePikes ? 1.25 : 1.0;
    const rationMult = this.lowRations ? 0.70 : 1.0;
    // Lancer power scales proportionally with wave so they support early waves without solo-wiping them,
    // while growing formidable enough to hunt Act III Siege Carts & War-Banners!
    const chargeDmg = Math.round((26 + waveTier * 11) * cinnMult * pikeBonus * rationMult);
    const cleaveDmg = Math.round((10 + waveTier * 6) * cinnMult * pikeBonus * rationMult);
    const targetMaxHp = 135 + waveTier * 26 + (this.extraLancerCap || 0) * 40;

    const stepHorse = (l, dirX, dirZ, speed) => {
      const inWater = this.isUnbridgedWaterAt(l.x, l.z);
      const step = speed * (inWater ? 0.58 : 1.0) * dt;
      const candidates = [
        [dirX, dirZ],
        [dirX * 0.766 - dirZ * 0.643, dirX * 0.643 + dirZ * 0.766],
        [dirX * 0.766 + dirZ * 0.643, -dirX * 0.643 + dirZ * 0.766],
        [-dirZ, dirX],
        [dirZ, -dirX],
      ];
      let moved = false;
      let chosenX = dirX;
      let chosenZ = dirZ;
      for (const [cx, cz] of candidates) {
        const tx = l.x + cx * step;
        const tz = l.z + cz * step;
        if (!this.isUnbridgedWaterAt(tx, tz)) {
          l.x = tx;
          l.z = tz;
          chosenX = cx;
          chosenZ = cz;
          moved = true;
          break;
        }
      }
      // Never let a friendly Imperial Lancer freeze inside water or a narrow canal pocket:
      // if already wading or completely hemmed in, ford steadily toward the steer target!
      if (!moved) {
        const fordStep = speed * 0.55 * dt;
        l.x += dirX * fordStep;
        l.z += dirZ * fordStep;
        chosenX = dirX;
        chosenZ = dirZ;
        moved = true;
      }
      const blend = Math.min(1, dt * (moved ? 8.0 : 2.5));
      l.vx += (chosenX - l.vx) * blend;
      l.vz += (chosenZ - l.vz) * blend;
      const vl = Math.hypot(l.vx, l.vz) || 1;
      l.vx /= vl;
      l.vz /= vl;
      l.isMoving = moved;
      if (moved) l.gallopPhase += dt * (inWater ? 8.5 : 12.5);
    };

    const steerHorseToward = (l, gx, gz, speed) => {
      const wp = this.findLancerSteerTarget(l, gx, gz, dt);
      const sx = wp.x - l.x;
      const sz = wp.z - l.z;
      const sd = Math.hypot(sx, sz) || 1;
      stepHorse(l, sx / sd, sz / sd, speed);
    };

    for (let li = 0; li < this.lancers.length; li++) {
      const l = this.lancers[li];
      l.isMoving = false;
      if (l.maxHp < targetMaxHp) {
        const gain = targetMaxHp - l.maxHp;
        l.maxHp = targetMaxHp;
        l.hp = Math.min(l.maxHp, l.hp + gain);
      }
      if (l.chargeCooldown > 0) l.chargeCooldown = Math.max(0, l.chargeCooldown - dt);
      if (l.sweepTimer > 0) l.sweepTimer = Math.max(0, l.sweepTimer - dt);

      // 1. Retreat to nearest intact Hamlet to heal if badly wounded (< 30% HP)
      if (l.hp < l.maxHp * 0.30) {
        l.state = 'retreat';
      } else if (l.state === 'retreat' && l.hp >= l.maxHp * 0.88) {
        l.state = 'patrol';
      }

      if (l.state === 'retreat') {
        // Retreat to nearest Imperial Stable (2x faster healing!) or Hamlet
        const stables = [...this.tiles.values()].filter((t) => t.built && !t.destroyed && this.features.get(t.key)?.stable);
        const hamlets = [...this.tiles.values()].filter((t) => t.built && !t.destroyed && t.biome === BIOME.HAMLET);
        const havens = stables.length > 0 ? stables : hamlets;
        let home = { x: 0, z: 0 };
        let bestHD = Infinity;
        for (const h of havens) {
          const wp = hexToWorld(h.q, h.r);
          const hd = Math.hypot(wp.x - l.x, wp.z - l.z);
          if (hd < bestHD) { bestHD = hd; home = wp; }
        }
        const dx = home.x - l.x;
        const dz = home.z - l.z;
        const d = Math.hypot(dx, dz);
        if (d > 1.2) {
          steerHorseToward(l, home.x, home.z, l.speed * 1.05);
        } else {
          const baseHeal = stables.length > 0 ? 54 : 28;
          const healRate = baseHeal * (this.lowRations ? 0.5 : 1.0);
          l.hp = Math.min(l.maxHp, l.hp + healRate * dt);
          l.isMoving = false;
        }
        continue;
      }

      // 2. Sweep-through recovery phase right after a lance strike (prevents getting onslaughted!)
      if (l.state === 'sweep' && l.sweepTimer > 0) {
        // Gentle wide arc away from pack center while carrying full gallop speed
        l.sweepAngle += (li % 2 === 0 ? 1 : -1) * dt * 1.15;
        stepHorse(l, Math.cos(l.sweepAngle), Math.sin(l.sweepAngle), l.speed * 1.05);
        continue;
      }

      // 3. Active Raiders -> Pick priority target (Banner flank first, else snipe Siege Carts/Banners/Mist-Weavers!)
      if (this.raiders.length > 0) {
        let target = null;
        let bestScore = Infinity;
        for (const r of this.raiders) {
          const distMe = Math.hypot(r.x - l.x, r.z - l.z);
          const bannerTerm = this.lancerBanner
            ? Math.hypot(r.x - this.lancerBanner.x, r.z - this.lancerBanner.z) * 2.2
            : 0;
          // Jade Lancers instinctively hunt high-value support threats (Siege Carts, War-Banners, Mist-Weavers)!
          const priorityBonus = r.kind === 'siege' ? -7.5 : (r.kind === 'banner' || r.kind === 'mist') ? -4.5 : 0;
          // Spread multiple Lancers across different riders / opposite fronts
          const takenPenalty = this.lancers.some((o) => o !== l && o.targetRaiderId === r.id) ? 6.5 : 0;
          const sc = distMe + bannerTerm + priorityBonus + takenPenalty;
          if (sc < bestScore) {
            bestScore = sc;
            target = r;
          }
        }

        if (target) {
          l.state = 'charge';
          l.targetRaiderId = target.id;
          const dx = target.x - l.x;
          const dz = target.z - l.z;
          const d = Math.hypot(dx, dz) || 1;
          const dirX = dx / d;
          const dirZ = dz / d;

          if (d <= 1.35 && l.chargeCooldown <= 0) {
            // Lance charge + tight trample cleave: Siege Carts resist cavalry charges (−45%) and ignore stagger/knockback!
            const killed = [];
            for (const enemy of this.raiders) {
              const ed = Math.hypot(enemy.x - target.x, enemy.z - target.z);
              if (enemy === target || ed <= 1.55) {
                const rawDmg = enemy === target ? chargeDmg : cleaveDmg;
                const finalDmg = enemy.kind === 'siege' ? Math.round(rawDmg * 0.55) : rawDmg;
                enemy.hp -= finalDmg;
                enemy.hurtFlash = 1;
                if (enemy.kind !== 'siege') {
                  // Brief stagger & knockback so Lancer breaks light formations (heavy Siege Carts hold firm!)
                  enemy.attackCooldown = Math.max(enemy.attackCooldown, 0.55);
                  const pushD = enemy === target ? 0.80 : 0.55;
                  const kx = enemy.x + dirX * pushD;
                  const kz = enemy.z + dirZ * pushD;
                  if (!this.isWaterAt(kx, kz)) {
                    enemy.x = kx;
                    enemy.z = kz;
                  }
                }
                this.pushFx('hit', { x: enemy.x, z: enemy.z, color: 0x26a874 });
                if (enemy.hp <= 0) killed.push(enemy);
              }
            }
            this.emit('arrow_fire');
            if (killed.length > 0) {
              const deadIds = new Set(killed.map((k) => k.id));
              this.raiders = this.raiders.filter((r) => !deadIds.has(r.id));
              this.raidersDefeated += killed.length;
              for (const dead of killed) {
                this.pushFx('raider_die', { x: dead.x, z: dead.z });
                this.emit('raider_down');
              }
            }
            // Carry momentum straight through & wheel wide for 1.25s before next pass
            l.state = 'sweep';
            l.sweepTimer = 1.25;
            l.chargeCooldown = 1.55;
            l.sweepAngle = Math.atan2(dirZ, dirX) + (li % 2 === 0 ? 0.48 : -0.48);
            stepHorse(l, Math.cos(l.sweepAngle), Math.sin(l.sweepAngle), l.speed * 1.12);
          } else {
            steerHorseToward(l, target.x, target.z, l.speed);
          }
          continue;
        }
      }

      // 4. Calm / Warning Patrol (heal gently + guard Rally Pennant or ride out toward incoming warning front!)
      l.state = 'patrol';
      l.targetRaiderId = null;
      if (l.hp < l.maxHp) l.hp = Math.min(l.maxHp, l.hp + 14 * dt);

      let goalX, goalZ;
      let faceAngle = null;
      if (this.lancerBanner) {
        const orbitA = this.time * 0.55 + li * 2.1;
        goalX = this.lancerBanner.x + Math.cos(orbitA) * 1.6;
        goalZ = this.lancerBanner.z + Math.sin(orbitA) * 1.6;
      } else if (this.raidsUnlocked && this.warningFired) {
        // Fan out cleanly along the threatened perimeter and stand ready facing the horizon!
        const sectors = this.getIncomingSectors();
        const sec = sectors[li % sectors.length];
        const rankIdx = Math.floor(li / sectors.length);
        const spreadA = ((rankIdx % 5) - 2) * 0.13 * (rankIdx === 0 ? 0 : 1);
        const guardDist = Math.max(6.5, (this.maxTileHexDist + 1.8) * 1.45);
        goalX = Math.cos(sec.angle + spreadA) * guardDist;
        goalZ = Math.sin(sec.angle + spreadA) * guardDist;
        faceAngle = sec.angle;
      } else {
        // Leisurely patrol ring around the outer edge of the pass
        l.patrolAngle = (l.patrolAngle || 0) + dt * 0.16 * (li % 2 === 0 ? 1 : -1);
        const patrolR = Math.max(5.5, (this.maxTileHexDist + 1.5) * 1.38);
        goalX = Math.cos(l.patrolAngle) * patrolR;
        goalZ = Math.sin(l.patrolAngle) * patrolR;
      }

      const dx = goalX - l.x;
      const dz = goalZ - l.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.35) {
        steerHorseToward(l, goalX, goalZ, l.speed * (this.warningFired ? 0.92 : 0.52));
      } else {
        // Stand at rest (gentle breathing + occasional front-hoof paw), facing outward toward the incoming raid!
        l.isMoving = false;
        if (faceAngle !== null) {
          const tx = Math.cos(faceAngle);
          const tz = Math.sin(faceAngle);
          const blend = Math.min(1, dt * 4.0);
          l.vx += (tx - l.vx) * blend;
          l.vz += (tz - l.vz) * blend;
          const vl = Math.hypot(l.vx, l.vz) || 1;
          l.vx /= vl;
          l.vz /= vl;
        }
      }
    }
  }

  isWaterAt(x, z) {
    const h = worldToHex(x, z);
    const t = this.tiles.get(hexKey(h.q, h.r));
    return Boolean(t && !t.destroyed && t.biome === BIOME.WATER);
  }

  /** Friendly Imperial Lancers can ride freely over our own wooden Canal Bridges! */
  isUnbridgedWaterAt(x, z) {
    const h = worldToHex(x, z);
    const k = hexKey(h.q, h.r);
    const t = this.tiles.get(k);
    if (!t || t.destroyed || t.biome !== BIOME.WATER) return false;
    return !this.features.get(k)?.bridge;
  }

  /**
   * Fast bounded hex A* detour for Imperial Lancers when unbridged canals lie between them and their goal.
   * Dry land & friendly Bridges cost 1.0; unbridged Water costs 9.0 (fordable if completely enclosed, never trapped!).
   */
  findLancerSteerTarget(l, goalX, goalZ, dt) {
    const segLen = Math.hypot(goalX - l.x, goalZ - l.z);
    if (segLen < 1.2) {
      l.navPath = null;
      return { x: goalX, z: goalZ };
    }

    // Fast straight-line check: skip pathfinding completely if no unbridged water blocks the path!
    let blocked = this.isUnbridgedWaterAt(l.x, l.z);
    if (!blocked) {
      const samples = Math.min(8, Math.max(2, Math.ceil(segLen / 1.1)));
      for (let i = 1; i <= samples; i++) {
        const u = i / (samples + 1);
        if (this.isUnbridgedWaterAt(l.x + (goalX - l.x) * u, l.z + (goalZ - l.z) * u)) {
          blocked = true;
          break;
        }
      }
    }
    if (!blocked) {
      l.navPath = null;
      return { x: goalX, z: goalZ };
    }

    const startH = worldToHex(l.x, l.z);
    const goalH = worldToHex(goalX, goalZ);
    const startKey = hexKey(startH.q, startH.r);
    const goalKey = hexKey(goalH.q, goalH.r);
    if (startKey === goalKey) return { x: goalX, z: goalZ };

    l.navTimer = Math.max(0, (l.navTimer || 0) - dt);
    if (!l.navPath || l.navPath.length === 0 || l.navGoalKey !== goalKey || l.navTimer <= 0) {
      const boundR = Math.max(this.maxTileHexDist + 9, hexDist(0, 0, startH.q, startH.r) + 4, hexDist(0, 0, goalH.q, goalH.r) + 4);
      const open = [{ q: startH.q, r: startH.r, g: 0, f: hexDist(startH.q, startH.r, goalH.q, goalH.r) }];
      const gScore = new Map([[startKey, 0]]);
      const cameFrom = new Map();
      let foundKey = null;
      let closestKey = startKey;
      let closestH = hexDist(startH.q, startH.r, goalH.q, goalH.r);
      let iters = 0;

      while (open.length > 0 && iters < 220) {
        iters++;
        let bestIdx = 0;
        for (let i = 1; i < open.length; i++) {
          if (open[i].f < open[bestIdx].f) bestIdx = i;
        }
        const curr = open.splice(bestIdx, 1)[0];
        const ck = hexKey(curr.q, curr.r);
        if (ck === goalKey) {
          foundKey = ck;
          break;
        }
        const hGoal = hexDist(curr.q, curr.r, goalH.q, goalH.r);
        if (hGoal < closestH) {
          closestH = hGoal;
          closestKey = ck;
        }

        for (const n of hexNeighbors(curr.q, curr.r)) {
          if (hexDist(0, 0, n.q, n.r) > boundR) continue;
          const nk = hexKey(n.q, n.r);
          const nt = this.tiles.get(nk);
          let stepCost = 1.0;
          if (nt && !nt.destroyed && nt.biome === BIOME.WATER) {
            stepCost = this.features.get(nk)?.bridge ? 1.05 : 9.0;
          }
          const ng = curr.g + stepCost;
          if (ng < (gScore.get(nk) ?? Infinity)) {
            gScore.set(nk, ng);
            cameFrom.set(nk, ck);
            open.push({
              q: n.q,
              r: n.r,
              g: ng,
              f: ng + hexDist(n.q, n.r, goalH.q, goalH.r),
            });
          }
        }
      }

      const endKey = foundKey || closestKey;
      const path = [];
      let cur = endKey;
      while (cur && cur !== startKey) {
        const [pq, pr] = cur.split(',').map(Number);
        path.push(hexToWorld(pq, pr));
        cur = cameFrom.get(cur);
      }
      path.reverse();
      l.navPath = path;
      l.navGoalKey = goalKey;
      l.navTimer = 0.55;
    }

    while (l.navPath && l.navPath.length > 0) {
      const wp = l.navPath[0];
      if (Math.hypot(wp.x - l.x, wp.z - l.z) < 0.95) {
        l.navPath.shift();
      } else {
        return wp;
      }
    }
    return { x: goalX, z: goalZ };
  }

  updateRaiders(dt) {
    for (let i = this.raiders.length - 1; i >= 0; i--) {
      const r = this.raiders[i];
      if (r.hurtFlash > 0) r.hurtFlash = Math.max(0, r.hurtFlash - dt * 4);
      if (r.attackCooldown > 0) r.attackCooldown = Math.max(0, r.attackCooldown - dt);
      if (r.fireAnim > 0) r.fireAnim = Math.max(0, r.fireAnim - dt * 2.2);
      r.gallopPhase += dt * (r.kind === 'siege' ? 3.8 : 11.5);

      // War-Banner Rider rally aura (+20% speed & +20% damage to nearby wraiths!)
      const hasBannerAura = this.raiders.some(
        (b) => b.kind === 'banner' && Math.hypot(b.x - r.x, b.z - r.z) <= 4.5
      );

      const h = worldToHex(r.x, r.z);
      r.q = h.q;
      r.r = h.r;
      const curTile = this.tiles.get(hexKey(r.q, r.r));

      r.dustTimer -= dt;
      if (r.dustTimer <= 0) {
        r.dustTimer = 0.19;
        this.pushFx('wisp', { x: r.x, z: r.z });
      }

      const attackTarget = this.findRaiderAttackTarget(r);

      if (attackTarget) {
        const dx = attackTarget.x - r.x;
        const dz = attackTarget.z - r.z;
        const d = Math.hypot(dx, dz) || 1;
        // Smooth heading turn toward target (prevents sudden snapping/shaking)
        const blend = Math.min(1, dt * 8);
        r.vx += (dx / d - r.vx) * blend;
        r.vz += (dz / d - r.vz) * blend;
        const vl = Math.hypot(r.vx, r.vz) || 1;
        r.vx /= vl;
        r.vz /= vl;

        if (r.attackCooldown <= 0) {
          r.attackCooldown = r.kind === 'siege' ? 3.5 : r.kind === 'lancer' ? 1.10 : 1.40;
          if (r.kind === 'siege') r.fireAnim = 1.0;
          const dmgOut = Math.round(r.damage * (hasBannerAura ? 1.2 : 1.0));
          this.arrows.push({
            fromPlayer: false,
            isBoulder: r.kind === 'siege',
            isDread: Boolean(r.isDread),
            sx: r.x,
            sy: r.kind === 'siege' ? 0.85 : 0.55,
            sz: r.z,
            tx: attackTarget.x,
            tz: attackTarget.z,
            t: 0,
            duration: r.kind === 'siege' ? 0.85 : 0.26,
            damage: dmgOut,
            targetType: attackTarget.type,
            targetKey: attackTarget.key,
            targetId: attackTarget.id,
          });
        }
        continue;
      }

      // Escort Wraith Lancers pace beside their assigned Siege Cart (and intercept nearby Jade Lancers!)
      // Dread Lancers actively hunt Imperial Jade Lancers within 7.5 units on the open steppe!
      let gx = 0;
      let gz = 0;
      let steeredCustom = false;
      if (r.isDread && this.lancers.length > 0) {
        let bestL = null;
        let bestLD = 7.5;
        for (const l of this.lancers) {
          const ld = Math.hypot(l.x - r.x, l.z - r.z);
          if (ld < bestLD) { bestLD = ld; bestL = l; }
        }
        if (bestL) {
          gx = bestL.x;
          gz = bestL.z;
          steeredCustom = true;
        }
      }
      if (!steeredCustom && r.escortOfId) {
        const cart = this.raiders.find((c) => c.id === r.escortOfId);
        if (cart) {
          // Intercept any Jade Lancer threatening the Siege Cart within 5.5 units
          let threatL = null;
          let threatD = 5.5;
          for (const l of this.lancers) {
            const ld = Math.hypot(l.x - cart.x, l.z - cart.z);
            if (ld < threatD) { threatD = ld; threatL = l; }
          }
          if (threatL) {
            gx = threatL.x;
            gz = threatL.z;
          } else {
            const perpX = -(cart.vz || 0) * (r.escortSide || 1) * 1.45;
            const perpZ = (cart.vx || 1) * (r.escortSide || 1) * 1.45;
            gx = cart.x + (cart.vx || 0) * 1.1 + perpX;
            gz = cart.z + (cart.vz || 0) * 1.1 + perpZ;
          }
          steeredCustom = true;
        } else {
          r.escortOfId = null;
        }
      }

      if (!steeredCustom) {
        // Follow the cavalry terrain-funnel flow-field (routes cleanly across unbuilt/razed plots & around Canals!)
        const nextCell = this.cavalryFlow.next.get(hexKey(r.q, r.r));
        if (nextCell) {
          const wp = hexToWorld(nextCell.q, nextCell.r);
          gx = wp.x;
          gz = wp.z;
        } else {
          // Fallback: steer toward nearest intact built land tile (never blind 0,0 across a river!)
          let bestT = null;
          let bestTD = Infinity;
          for (const t of this.tiles.values()) {
            if (!t.built || t.destroyed || t.biome === BIOME.WATER) continue;
            const wp = hexToWorld(t.q, t.r);
            const td = Math.hypot(wp.x - r.x, wp.z - r.z);
            if (td < bestTD) {
              bestTD = td;
              bestT = wp;
            }
          }
          if (bestT) {
            gx = bestT.x;
            gz = bestT.z;
          }
        }
      }
      const dx = gx - r.x;
      const dz = gz - r.z;
      const d = Math.hypot(dx, dz) || 1;
      const dirX = dx / d;
      const dirZ = dz / d;

      let sepX = 0;
      let sepZ = 0;
      for (const other of this.raiders) {
        if (other === r) continue;
        const ox = r.x - other.x;
        const oz = r.z - other.z;
        const od = Math.hypot(ox, oz);
        if (od > 0.01 && od < 0.95) {
          const push = (0.95 - od) * 1.1;
          sepX += (ox / od) * push;
          sepZ += (oz / od) * push;
        }
      }

      let moveX = dirX + sepX * 0.45;
      let moveZ = dirZ + sepZ * 0.45;
      const ml = Math.hypot(moveX, moveZ) || 1;
      moveX /= ml;
      moveZ /= ml;

      let speed = r.speed * (hasBannerAura ? 1.20 : 1.0);
      if (curTile && curTile.built && !curTile.destroyed && curTile.biome === BIOME.RIDGE) speed *= 0.22;
      else if (curTile && curTile.built && !curTile.destroyed && curTile.biome === BIOME.ROAD) speed *= 1.15;

      const step = speed * dt;
      // Smooth dry-land stepping with tangential wall-sliding around Canal corners (zero wedging or shaking!)
      const candidates = [
        [moveX, moveZ],
        [dirX, dirZ],
        [dirX * 0.766 - dirZ * 0.643, dirX * 0.643 + dirZ * 0.766],  // +40° slide
        [dirX * 0.766 + dirZ * 0.643, -dirX * 0.643 + dirZ * 0.766], // -40° slide
        [-dirZ, dirX],  // +90° tangent
        [dirZ, -dirX],  // -90° tangent
      ];

      let moved = false;
      let chosenX = dirX;
      let chosenZ = dirZ;
      for (const [cx, cz] of candidates) {
        const tx = r.x + cx * step;
        const tz = r.z + cz * step;
        if (!this.isWaterAt(tx, tz)) {
          r.x = tx;
          r.z = tz;
          chosenX = cx;
          chosenZ = cz;
          moved = true;
          break;
        }
      }

      // Smooth heading transition (only turn smoothly toward actual movement direction -> zero jitter/shaking!)
      const turnBlend = Math.min(1, dt * (moved ? 7.5 : 2.0));
      r.vx += (chosenX - r.vx) * turnBlend;
      r.vz += (chosenZ - r.vz) * turnBlend;
      const vl = Math.hypot(r.vx, r.vz) || 1;
      r.vx /= vl;
      r.vz /= vl;
      if (!moved) {
        // Don't frantically gallop in place if completely pinned
        r.gallopPhase -= dt * 8.5;
      }
    }
  }

  /**
   * True if this raider is standing in a wall breach or its cavalry flow path
   * passes straight through an open razed Ridge breach within 6 steps without crossing intact walls.
   */
  hasOpenWallBreachAhead(r) {
    const curKey = hexKey(r.q, r.r);
    const curTile = this.tiles.get(curKey);
    const firstNext = this.cavalryFlow.next.get(curKey);
    if (curTile && curTile.destroyed && curTile.biome === BIOME.RIDGE) {
      const nextT = firstNext ? this.tiles.get(hexKey(firstNext.q, firstNext.r)) : null;
      if (!nextT || nextT.destroyed || nextT.biome !== BIOME.RIDGE) {
        return true;
      }
    }
    let step = firstNext;
    for (let i = 0; i < 6 && step; i++) {
      const sk = hexKey(step.q, step.r);
      const st = this.tiles.get(sk);
      if (st && st.biome === BIOME.RIDGE) {
        if (st.destroyed) return true;
        if (st.built) return false;
      }
      step = this.cavalryFlow.next.get(sk);
    }
    return false;
  }

  findRaiderAttackTarget(r) {
    // Spectral Siege Carts specifically bombard Watchtowers & Hamlets from long range (7.8 units)!
    if (r.kind === 'siege') {
      let bestFort = null;
      let bestScore = Infinity;
      for (const [k, t] of this.tiles.entries()) {
        if (!t.built || t.destroyed || t.biome === BIOME.WATER) continue;
        const wp = hexToWorld(t.q, t.r);
        const d = Math.hypot(wp.x - r.x, wp.z - r.z);
        if (d <= r.range) {
          const f = this.features.get(k);
          const prio = f?.watchtower ? -4.0 : t.biome === BIOME.HAMLET ? -2.0 : 1.0;
          const sc = d + prio;
          if (sc < bestScore) {
            bestScore = sc;
            bestFort = { type: 'tile', key: t.key, x: wp.x, z: wp.z };
          }
        }
      }
      return bestFort;
    }

    // 1. Prioritize engaging nearby Imperial Lancers, Pikemen, or non-garrisoned villagers
    let bestUnit = null;
    let bestVD = r.range + 0.35;
    for (const l of this.lancers) {
      const d = Math.hypot(l.x - r.x, l.z - r.z);
      if (d < bestVD) {
        bestVD = d;
        bestUnit = { type: 'lancer', id: l.id, x: l.x, z: l.z };
      }
    }
    for (const v of this.villagers) {
      if (v.state === 'garrisoned') continue;
      const d = Math.hypot(v.x - r.x, v.z - r.z);
      if (d < bestVD) {
        bestVD = d;
        bestUnit = { type: 'villager', id: v.id, x: v.x, z: v.z };
      }
    }
    if (bestUnit) {
      return bestUnit;
    }

    // 2. Adjacent built land tile within melee/bank range (cannot shoot across a river!)
    // If an open wall breach lies directly along our flow path, ignore flanking intact Ridge walls
    // so the horde pours through the breach into the interior Hamlets & Pastures!
    const breachAhead = this.hasOpenWallBreachAhead(r);
    let bestTile = null;
    let bestScore = Infinity;
    const tileRange = Math.max(r.range + 0.35, 1.88);
    for (const t of this.tiles.values()) {
      if (!t.built || t.destroyed || t.biome === BIOME.WATER) continue;
      if (breachAhead && (t.biome === BIOME.RIDGE || t.biome === BIOME.ROAD)) continue;
      const wp = hexToWorld(t.q, t.r);
      const d = Math.hypot(wp.x - r.x, wp.z - r.z);
      if (d <= tileRange) {
        // Also verify midpoint isn't across a river hex!
        if (this.isWaterAt((r.x + wp.x) * 0.5, (r.z + wp.z) * 0.5)) continue;
        let prio = 0;
        if (t.biome === BIOME.HAMLET) prio = -1.6;
        else if (t.biome === BIOME.PASTURE) prio = -0.9;
        else if (t.biome === BIOME.RIDGE) prio = r.kind === 'lancer' ? -0.5 : 0.3;
        else prio = 0.8;
        const score = d + prio;
        if (score < bestScore) {
          bestScore = score;
          bestTile = { type: 'tile', key: t.key, x: wp.x, z: wp.z };
        }
      }
    }
    return bestTile;
  }

  updateArrows(dt) {
    for (let i = this.arrows.length - 1; i >= 0; i--) {
      const a = this.arrows[i];
      a.t += dt / a.duration;
      if (a.t >= 1) {
        this.resolveArrowImpact(a);
        this.arrows.splice(i, 1);
      }
    }
  }

  resolveArrowImpact(a) {
    if (a.fromPlayer) {
      let hit = this.raiders.find((r) => r.id === a.targetId);
      if (!hit) {
        hit = this.raiders.find((r) => Math.hypot(r.x - a.tx, r.z - a.tz) < 1.3);
      }
      if (hit) {
        // Mist-Weaver shroud: enemy wraiths within 3.6 units of a Mist-Weaver take -35% arrow damage!
        const shrouded = this.raiders.some(
          (m) => m.kind === 'mist' && Math.hypot(m.x - hit.x, m.z - hit.z) <= 3.6
        );
        const finalDmg = Math.max(1, Math.round(a.damage * (shrouded ? 0.65 : 1.0)));
        hit.hp -= finalDmg;
        hit.hurtFlash = 1;
        this.pushFx('hit', { x: hit.x, z: hit.z, color: 0xf6d365 });
        if (hit.hp <= 0) {
          this.raiders = this.raiders.filter((r) => r.id !== hit.id);
          this.raidersDefeated++;
          this.pushFx('raider_die', { x: hit.x, z: hit.z });
          this.emit('raider_down');
        }
      }
    } else {
      if (a.targetType === 'lancer') {
        const l = this.lancers.find((x) => x.id === a.targetId);
        if (l) {
          // Jade-armored Imperial cavalry deflect 45% of normal arrows at gallop (25% standing),
          // and Dread Lancers partially pierce Jade armor (68% damage).
          const deflect = a.isDread ? 0.68 : (l.state === 'sweep' || l.state === 'charge' ? 0.55 : 0.75);
          const dmg = Math.max(1, Math.round(a.damage * deflect));
          l.hp -= dmg;
          this.pushFx('hit', { x: l.x, z: l.z, color: 0xe64848 });
          if (l.hp <= 0) {
            this.lancers = this.lancers.filter((x) => x.id !== l.id);
            this.pushFx('callout', { x: l.x, z: l.z, text: 'Imperial Lancer Fallen!', color: '#a8261e' });
            this.emit('villager_lost');
          }
        }
      } else if (a.targetType === 'villager') {
        const v = this.villagers.find((x) => x.id === a.targetId);
        if (v && v.state !== 'garrisoned') {
          // Border Pikemen brace against arrows (−28% flat, −45% Ridge, −55% on The Great Wall!)
          let incoming = a.damage;
          if (v.isPikeman) {
            const kUnder = hexKey(v.q, v.r);
            const tileUnder = this.tiles.get(kUnder);
            const featUnder = this.features.get(kUnder);
            const mult = featUnder?.greatWall ? 0.45 : tileUnder?.biome === BIOME.RIDGE ? 0.55 : 0.72;
            incoming = Math.max(1, Math.round(incoming * mult));
          }
          v.hp -= incoming;
          v.hurtFlash = 1;
          this.pushFx('hit', { x: v.x, z: v.z, color: 0xe64848 });
          if (v.hp <= 0) {
            this.releaseGarrison(v);
            this.villagers = this.villagers.filter((x) => x.id !== v.id);
            this.rebalanceVillagerRoles();
            this.emit('villager_lost');
          }
        }
      } else if (a.targetType === 'tile') {
        const t = this.tiles.get(a.targetKey);
        if (t && !t.destroyed) {
          t.hp -= a.damage;
          t.flash = 1;
          this.pushFx('hit', { x: a.tx, z: a.tz, color: 0xe64848 });
          if (t.hp <= 0) {
            const wasWall = t.biome === BIOME.RIDGE;
            const wasGreatWall = Boolean(this.features.get(t.key)?.greatWall);
            t.hp = 0;
            t.destroyed = true;
            t.rebuildPaid = false;
            if (wasWall) {
              t.breachedAt = this.time;
              const wp = hexToWorld(t.q, t.r);
              const angle = Math.atan2(wp.z, wp.x);
              const sec = this.getSectorForAngle(angle);
              this.lastWallBreach = {
                key: t.key,
                q: t.q,
                r: t.r,
                x: wp.x,
                z: wp.z,
                angle,
                sectorName: sec.name,
                breachedAt: this.time,
              };
            }
            for (const vid of [...t.occupants]) {
              const v = this.villagers.find((x) => x.id === vid);
              if (v) {
                v.garrisonKey = null;
                v.state = 'idle';
              }
            }
            t.occupants = [];
            this.recomputeWorld(false);
            this.wakeBuildersForRebuild();
            this.pushFx('callout', {
              x: a.tx,
              z: a.tz,
              text: wasGreatWall
                ? 'Great Wall Breached! Hordes pressing here'
                : wasWall
                  ? 'Wall Breached! Hordes will press here'
                  : 'Razed! (BUILD to repair)',
              color: '#f06a6a',
            });
            this.emit('tile_razed', { tile: t, wasWall });
          }
        }
      }
    }
  }

  checkEndConditions() {
    if (this.villagers.length === 0) {
      this.gameOver = true;
      this.emit('game_over');
      return;
    }
    const intactHamlets = [...this.tiles.values()].filter(
      (t) => t.built && !t.destroyed && t.biome === BIOME.HAMLET
    ).length;
    if (intactHamlets === 0) {
      this.gameOver = true;
      this.emit('game_over');
      return;
    }

    // Grand Architectural Victory: The Celestial Walled City (triggers before Steles OR during Endless!)
    if (!this.celestialCityVictory && this.celestialCityStatus?.complete) {
      this.celestialCityVictory = true;
      this.victory = true;
      this.victoryKind = 'celestial_city';
      this.paused = true;
      this.emit('victory', {
        kind: 'celestial_city',
        interiorSize: this.celestialCityStatus.interiorSize,
      });
      return;
    }

    if (!this.victory && !this.endless && this.steles.every((s) => s.completed)) {
      this.victory = true;
      this.victoryKind = 'steles';
      this.paused = true;
      this.emit('victory', { kind: 'steles' });
    }
  }

  /**
   * Export complete, JSON-cloneable snapshot of the active frontier for IndexedDB auto-save.
   */
  exportState() {
    return {
      version: 1,
      savedAt: Date.now(),
      mode: this.mode,
      zenMode: this.zenMode,
      worldSeed: this.worldSeed,
      time: this.time,
      speed: this.speed,
      gameOver: this.gameOver,
      victory: this.victory,
      victoryKind: this.victoryKind || null,
      celestialCityVictory: Boolean(this.celestialCityVictory),
      endless: this.endless,
      grain: this.grain,
      stone: this.stone,
      jade: this.jade,
      cinnabar: this.cinnabar,
      starIron: this.starIron || 0,
      extraLancerCap: this.extraLancerCap || 0,
      rationTimer: this.rationTimer || 0,
      rationCarry: this.rationCarry || 0,
      lowRations: Boolean(this.lowRations),
      stoneUpkeepCarry: this.stoneUpkeepCarry || 0,
      lowStoneUpkeep: Boolean(this.lowStoneUpkeep),
      patchTokens: this.patchTokens,
      patchMode: this.patchMode,
      tileSwapsUsed: this.tileSwapsUsed || 0,
      jadeRitesUsed: this.jadeRitesUsed || 0,
      celestialForgesUsed: this.celestialForgesUsed || 0,
      veinSight: this.veinSight,
      pendingRelicChoiceId: this.pendingRelicChoice ? this.pendingRelicChoice.id : null,
      collectedSeals: this.collectedSeals.map((s) => ({ ...s })),
      totalPiecesPlaced: this.totalPiecesPlaced,
      raidersDefeated: this.raidersDefeated,
      boons: { ...this.boons },
      nextEntityId: this.nextEntityId,
      roleQuotas: { ...this.roleQuotas },
      savedQuotas: this.savedQuotas ? { ...this.savedQuotas } : null,
      rallyActive: this.rallyActive,
      priorityRepairKey: this.priorityRepairKey,
      priorityTowers: [...this.priorityTowers],
      raidThreshold: this.raidThreshold,
      raidsUnlocked: this.raidsUnlocked,
      waveNumber: this.waveNumber,
      waveActive: this.waveActive,
      waveTimer: this.waveTimer,
      waveDuration: this.waveDuration,
      warningFired: this.warningFired,
      lastWallBreach: this.lastWallBreach ? { ...this.lastWallBreach } : null,
      nextSector: this.nextSector ? { ...this.nextSector } : null,
      draft: this.draft.map((p) => ({
        ...p,
        cells: p.cells.map((c) => ({ ...c })),
      })),
      selectedDraftIdx: this.selectedDraftIdx,
      tiles: [...this.tiles.values()].map((t) => ({
        ...t,
        occupants: [...(t.occupants || [])],
      })),
      steles: this.steles.map((s) => ({
        id: s.id,
        q: s.q,
        r: s.r,
        connected: s.connected,
        progress: s.progress,
        completed: s.completed,
      })),
      generatedOuterRings: this.generatedOuterRings || 0,
      relics: this.relics.map((r) => (r.procedural ? { ...r } : {
        id: r.id,
        discovered: r.discovered,
        connected: r.connected,
        progress: r.progress,
        excavated: r.excavated,
      })),
      villagers: this.villagers.map((v) => ({
        ...v,
        path: (v.path || []).map((n) => ({ q: n.q, r: n.r })),
      })),
      raiders: this.raiders.map((r) => ({ ...r })),
      lancers: this.lancers.map(({ navPath, navGoalKey, navTimer, ...l }) => ({ ...l })),
      lancerBanner: this.lancerBanner ? { ...this.lancerBanner } : null,
      boats: this.boats.map((b) => ({
        ...b,
        path: (b.path || []).map((n) => ({ q: n.q, r: n.r })),
      })),
      arrows: this.arrows.map((a) => ({ ...a })),
    };
  }

  /**
   * Restore a previously exported IndexedDB frontier snapshot cleanly.
   */
  importState(data) {
    if (!data || data.version !== 1 || !Array.isArray(data.tiles) || data.tiles.length === 0) {
      return false;
    }

    this.mode = data.mode || 'long';
    this.zenMode = Boolean(data.zenMode);
    this.worldSeed = data.worldSeed || 8842;
    this.time = data.time || 0;
    this.paused = false;
    this.speed = data.speed || 1;
    this.gameOver = Boolean(data.gameOver);
    this.victory = Boolean(data.victory);
    this.victoryKind = data.victoryKind || (this.victory ? 'steles' : null);
    this.celestialCityVictory = Boolean(data.celestialCityVictory);
    this.celestialCityStatus = null;
    this.endless = Boolean(data.endless);

    this.grain = data.grain ?? 6;
    this.stone = data.stone ?? 8;
    this.jade = data.jade ?? 0;
    this.cinnabar = data.cinnabar ?? 0;
    this.starIron = data.starIron ?? 0;
    this.extraLancerCap = data.extraLancerCap ?? 0;
    this.rationTimer = data.rationTimer ?? 0;
    this.rationCarry = data.rationCarry ?? 0;
    this.lowRations = Boolean(data.lowRations);
    this.stoneUpkeepCarry = data.stoneUpkeepCarry ?? 0;
    this.lowStoneUpkeep = Boolean(data.lowStoneUpkeep);
    this.grainEarnedLog = [];
    this.grainBirthsLog = [];
    this.stoneEarnedLog = [];
    this.flowSampleAge = 0;
    this.patchTokens = data.patchTokens ?? 0;
    this.patchMode = Boolean(data.patchMode && this.patchTokens > 0);
    this.tileSwapsUsed = data.tileSwapsUsed ?? 0;
    this.jadeRitesUsed = data.jadeRitesUsed ?? 0;
    this.celestialForgesUsed = data.celestialForgesUsed ?? (this.extraLancerCap || 0);
    this.swapMode = false;
    this.swapFirstKey = null;
    this.veinSight = data.veinSight ?? 0;
    this.collectedSeals = Array.isArray(data.collectedSeals) ? data.collectedSeals.map((s) => ({ ...s })) : [];
    this.totalPiecesPlaced = data.totalPiecesPlaced || 0;
    this.raidersDefeated = data.raidersDefeated || 0;
    this.nextEntityId = data.nextEntityId || 100;

    this.boons = {
      bow: false,
      earth: false,
      sluice: false,
      courier: false,
      brassOptics: false,
      grandBarges: false,
      jadeBarges: false,
      riverGuard: false,
      reforgePikes: false,
      extraCap: 0,
      bellHearth: false,
      bellToll: false,
      sealGate: false,
      studyFast: false,
      imperialPaddies: false,
      ...(data.boons || {}),
    };

    this.roleQuotas = {
      harvest: 2,
      build: 1,
      garrison: 1,
      scholar: 1,
      ...(data.roleQuotas || {}),
    };
    this.savedQuotas = data.savedQuotas ? { ...data.savedQuotas } : null;
    this.rallyActive = Boolean(data.rallyActive);
    this.priorityRepairKey = data.priorityRepairKey || null;
    this.priorityTowers = new Set(Array.isArray(data.priorityTowers) ? data.priorityTowers : []);

    this.raidThreshold = data.raidThreshold ?? (this.mode === 'fast' ? 18 : 26);
    this.raidsUnlocked = Boolean(data.raidsUnlocked);
    this.waveNumber = data.waveNumber || 0;
    this.waveActive = Boolean(data.waveActive);
    this.waveTimer = data.waveTimer ?? 85;
    this.waveDuration = data.waveDuration ?? 85;
    this.warningFired = Boolean(data.warningFired);
    this.lastWallBreach = data.lastWallBreach ? { ...data.lastWallBreach } : null;
    this.nextSector = data.nextSector ? { ...data.nextSector } : this.pickNextSector();

    // Restore map tiles
    this.tiles = new Map();
    for (const t of data.tiles) {
      const key = t.key || hexKey(t.q, t.r);
      this.tiles.set(key, {
        ...t,
        key,
        occupants: Array.isArray(t.occupants) ? [...t.occupants] : [],
      });
    }

    // Merge saved stele & relic progress back onto canonical definitions (forward-compatible!)
    // Legacy saves without saved stele q/r fall back to STELE_DEFS_FAST so existing maps never shift under built tiles.
    const steleById = new Map((data.steles || []).map((s) => [s.id, s]));
    const hasSavedCoords = (data.steles || []).some((s) => Number.isFinite(s.q) && Number.isFinite(s.r));
    const baseSteleDefs = hasSavedCoords ? getSteleDefsForMode(this.mode) : STELE_DEFS_FAST;
    this.steles = baseSteleDefs.map((d) => {
      const saved = steleById.get(d.id);
      const q = saved && Number.isFinite(saved.q) ? saved.q : d.q;
      const r = saved && Number.isFinite(saved.r) ? saved.r : d.r;
      return {
        ...d,
        q,
        r,
        key: hexKey(q, r),
        connected: saved ? Boolean(saved.connected) : false,
        progress: saved ? saved.progress || 0 : 0,
        completed: saved ? Boolean(saved.completed) : false,
      };
    });
    this.steleKeys = new Set(this.steles.map((s) => s.key));

    this.generatedOuterRings = data.generatedOuterRings || 0;
    const relicById = new Map((data.relics || []).map((r) => [r.id, r]));
    this.relics = RELIC_DEFS.map((d) => {
      const saved = relicById.get(d.id);
      return {
        ...d,
        key: hexKey(d.q, d.r),
        discovered: saved ? Boolean(saved.discovered) : Boolean(d.discovered),
        connected: saved ? Boolean(saved.connected) : false,
        progress: saved ? saved.progress || 0 : 0,
        excavated: saved ? Boolean(saved.excavated) : false,
      };
    });
    for (const saved of data.relics || []) {
      if (saved.procedural && !this.relics.some((r) => r.id === saved.id)) {
        this.relics.push({ ...saved });
      }
    }
    this.relicKeys = new Set(this.relics.map((r) => r.key));
    this.landmarkKeys = new Set([...this.steleKeys, ...this.relicKeys]);
    this.pendingRelicChoice = data.pendingRelicChoiceId
      ? this.relics.find((r) => r.id === data.pendingRelicChoiceId) || null
      : null;

    // Restore draft pieces
    this.draft = Array.isArray(data.draft) && data.draft.length > 0
      ? data.draft.map((p) => ({ ...p, cells: p.cells.map((c) => ({ ...c })) }))
      : [];
    if (this.draft.length === 0) this.refillDraft();
    this.selectedDraftIdx = Math.min(this.draft.length - 1, Math.max(-1, data.selectedDraftIdx ?? -1));

    // Restore live units, boats & projectiles
    this.villagers = (data.villagers || []).map((v) => ({
      ...v,
      path: Array.isArray(v.path) ? v.path.map((n) => ({ q: n.q, r: n.r })) : [],
    }));
    this.raiders = (data.raiders || []).map((r) => ({ ...r }));
    this.lancers = (data.lancers || []).map((l) => ({
      ...l,
      maxHp: Math.max(360, l.maxHp || 360),
      hp: Math.min(Math.max(360, l.maxHp || 360), l.hp || 360),
      speed: Math.max(3.05, l.speed || 3.05),
    }));
    this.lancerBanner = data.lancerBanner ? { ...data.lancerBanner } : null;
    this.lancerBannerMode = false;
    this.boats = (data.boats || []).map((b) => ({
      ...b,
      path: Array.isArray(b.path) ? b.path.map((n) => ({ q: n.q, r: n.r })) : [],
    }));
    this.arrows = (data.arrows || []).map((a) => ({ ...a }));
    this.fxEvents = [];

    this.recomputeWorld(false);
    return true;
  }
}
