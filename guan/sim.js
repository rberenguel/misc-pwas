/**
 * GUĀN — Real-Time Settlement, Autonomous Villager/Pikeman, Canal Boat & Steppe Horde Simulation.
 */

import {
  BIOME,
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

export const ROLES = ['harvest', 'build', 'garrison', 'scholar'];

const STELE_DEFS = [
  { id: 'bow',     q: 6,  r: -7, name: 'Stele of the Hornbow',  boon: '+35% Watchtower range & arrow damage', color: 0xb88424 },
  { id: 'earth',   q: -7, r: 1,  name: 'Stele of Rammed Earth', boon: '+50% wall durability & rebuild speed', color: 0xa44e32 },
  { id: 'sluice',  q: 7,  r: -1, name: 'Stele of Canal Locks',  boon: '+50% Pasture yield & faster births',   color: 0x2c7a7e },
  { id: 'courier', q: -5, r: 8,  name: 'Stele of Swift Riders', boon: '+35% villager & pikeman speed',        color: 0x4b7f3e },
];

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
    story: 'A collapsed armillary tower still points toward deep strata in the outer frontier. Its bronze tablets speak of crimson Cinnabar seams far beyond the Inner Pass.',
    choices: [
      {
        id: 'deep_sight',
        title: 'Chart the Deep Veins',
        desc: 'Unlock Deep Sight (reveals Cinnabar Veins — each Cinnabar mined adds +8% tower & pikeman power) & reveal The Obsidian Gate.',
      },
      {
        id: 'brass_optics',
        title: 'Regrind Watchtower Lenses',
        desc: 'Unlock Deep Sight, permanently extend Watchtower range +25%, and reveal The Obsidian Gate.',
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
        desc: 'Pikemen deal +40% damage against spectral horsemen (+2 Jade).',
      },
      {
        id: 'raise_banner',
        title: 'Raise the Ancestral Banner',
        desc: '+2 Villagers immediately & +3 permanent Worker cap (+2 Jade).',
      },
    ],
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
        desc: '+4 Jade & spectral wraith horsemen suffer -20% HP permanently.',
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
        desc: '+5 Jade, +3 Cinnabar, and +30% durability on all walls and Hamlets.',
      },
      {
        id: 'study_gate',
        title: 'Transcribe the Gate Script',
        desc: '+7 Jade, +2 Cinnabar, and Scholars excavate & study 50% faster.',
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
    this.endless = false;

    this.grain = 6;
    this.stone = 8;
    this.jade = 0;
    this.cinnabar = 0;
    this.veinSight = 0; // 0 = hidden, 1 = Jade Sight, 2 = Deep Cinnabar Sight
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

    this.steles = STELE_DEFS.map((d) => ({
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
    this.arrows = [];
    this.fxEvents = [];

    this.raidThreshold = this.mode === 'fast' ? 10 : 14;
    this.raidsUnlocked = false;
    this.waveNumber = 0;
    this.waveActive = false;
    this.waveTimer = this.mode === 'fast' ? 45 : 85;
    this.waveDuration = this.waveTimer;
    this.nextSector = this.pickNextSector();
    this.warningFired = false;

    this.draft = [];
    this.selectedDraftIdx = 0;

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
    // Water/Canals appear immediately (so builders never float on water hammering it);
    // Land plots start as staked blueprints constructed by Builders!
    const startsBuilt = isStarter || biome === BIOME.WATER;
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

  pickNextSector() {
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
    this.selectedDraftIdx = 0;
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
    if (idx >= 0 && idx < this.draft.length) {
      this.selectedDraftIdx = idx;
      this.emit('select');
    }
  }

  previewPiece(anchorQ, anchorR) {
    const piece = this.draft[this.selectedDraftIdx];
    if (!piece) return null;
    const cells = getPieceCellsAt(piece, anchorQ, anchorR);
    // Unbounded expansion in Long & Zen modes! Fast mode stays a compact 16-hex arena.
    const maxR = this.mode === 'fast' ? 16 : Infinity;
    const check = validatePlacement(cells, this.tiles, this.landmarkKeys, maxR);
    const affordable = this.stone >= piece.stoneCost;
    const valid = check.valid && affordable;
    const reason = !affordable ? `Need ${piece.stoneCost} Stone` : check.reason;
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
      reason,
      synergies: diff.tags,
      effects: diff.effects,
      steleLinks: diff.steleLinks,
      afterFeatures: diff.afterFeatures,
    };
  }

  invokeJadeRite() {
    if (this.jade < 3) return { ok: false, reason: 'Need 3 Jade' };
    this.jade -= 3;
    for (const v of this.villagers) v.hp = v.maxHp;
    for (const t of this.tiles.values()) {
      t.destroyed = false;
      t.hp = t.maxHp;
    }
    const p = this.draft[this.selectedDraftIdx];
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
        this.jade += 5;
        this.cinnabar += 3;
        break;
      case 'study_gate':
        this.boons.studyFast = true;
        this.jade += 7;
        this.cinnabar += 2;
        break;
      case 'imperial_paddies':
        this.boons.imperialPaddies = true;
        this.jade += 4;
        break;
      case 'jade_barges':
        this.boons.jadeBarges = true;
        this.jade += 3;
        break;
    }

    if (this.veinSight > prevSight) {
      const msg = this.veinSight === 1
        ? '◆ Jade Sight Unlocked! Hidden Jade Veins revealed beneath the earth!'
        : '◆ Deep Sight Unlocked! Crimson Cinnabar Veins revealed in the outer steppe!';
      this.pushFx('callout', { x: 0, z: 0, text: msg, color: this.veinSight === 1 ? '#1e7858' : '#a8281e' });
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

    const { piece, cells, synergies } = preview;
    this.stone -= piece.stoneCost;
    this.totalPiecesPlaced++;

    for (const c of cells) {
      this.addTile(c.q, c.r, c.biome, false);
    }

    // Replace used card with natural variety (only nudge toward free/ridge if completely missing)
    const remaining = this.draft.filter((_, i) => i !== this.selectedDraftIdx);
    const existingTitles = remaining.map((p) => p.title);
    const hasAnyRidge = remaining.some((p) => p.cells.some((c) => c.biome === BIOME.RIDGE));
    const hasFree = remaining.some((p) => p.stoneCost === 0);

    const opts = { excludeTitles: existingTitles };
    if (!hasFree && this.stone < 2) opts.forceFree = true;
    else if (!hasAnyRidge && Math.random() < 0.65) opts.forceCategory = 'defense';

    this.draft[this.selectedDraftIdx] = generateDraftPiece(Math.random, opts);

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
  getThreatPoint() {
    if (this.raiders.length > 0) {
      let sx = 0;
      let sz = 0;
      for (const r of this.raiders) {
        sx += r.x;
        sz += r.z;
      }
      return { x: sx / this.raiders.length, z: sz / this.raiders.length };
    }
    if (this.raidsUnlocked && this.warningFired) {
      return {
        x: Math.cos(this.nextSector.angle) * 14,
        z: Math.sin(this.nextSector.angle) * 14,
      };
    }
    return null;
  }

  /**
   * Release archers from lower-priority/rear towers so they immediately redeploy
   * to player-prioritized towers or frontline towers facing the incoming raid!
   */
  redeployGarrisonToFrontline() {
    const threat = this.getThreatPoint();
    if (!threat && this.priorityTowers.size === 0) return;

    // Score every built Watchtower (lower score = higher priority!)
    const scoreTower = (t) => {
      const isPrio = this.priorityTowers.has(t.key) ? -1000 : 0;
      if (!threat) return isPrio;
      const wp = hexToWorld(t.q, t.r);
      return isPrio + Math.hypot(wp.x - threat.x, wp.z - threat.z);
    };

    const towers = [...this.tiles.values()].filter(
      (t) => t.built && !t.destroyed && this.features.get(t.key)?.watchtower
    );
    if (towers.length <= 1) return;

    // Check if any high-priority tower has open slots while a lower-priority tower has archers
    towers.sort((a, b) => scoreTower(a) - scoreTower(b));

    for (let hi = 0; hi < towers.length; hi++) {
      const front = towers[hi];
      const fCap = this.features.get(front.key)?.fortified ? 2 : 1;
      while (front.occupants.length < fCap) {
        // Find lowest-priority tower (from the back of sorted list) that has an occupant
        let donor = null;
        for (let lo = towers.length - 1; lo > hi; lo--) {
          if (towers[lo].occupants.length > 0) {
            donor = towers[lo];
            break;
          }
        }
        if (!donor) break;
        const vid = donor.occupants.pop();
        const v = this.villagers.find((x) => x.id === vid);
        if (!v) break;
        v.garrisonKey = front.key;
        front.occupants.push(v.id);
        this.sendVillagerTo(v, front.q, front.r, front.key, 'garrison');
      }
    }
  }

  recomputeWorld(isInitial = false) {
    const activeMap = new Map();
    for (const [k, t] of this.tiles.entries()) {
      if (t.built && !t.destroyed) activeMap.set(k, t);
    }
    this.features = computeTileFeatures(activeMap);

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

    // Rebuild cavalry flow-field dynamically around current frontier extent
    this.cavalryFlow = buildCavalryFlowField(this.tiles, Math.min(48, Math.max(20, maxD + 10)));
    this.mapVersion++;
  }

  getRaidPreviewPath() {
    if (!this.raidsUnlocked || (!this.warningFired && !this.waveActive)) return [];
    const spawnR = Math.max(22, (this.maxTileHexDist + 7) * 1.65);
    return traceCavalryPreviewPath(this.nextSector.angle, this.cavalryFlow, spawnR, 30);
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
        cap += f?.courtyard ? 3 : 2;
      }
    }
    return cap;
  }

  getSpawnGrainCost() {
    let base = 5 + Math.floor(this.villagers.length * 1.15);
    if (this.boons.sluice) base *= 0.78;
    if (this.boons.bellHearth) base *= 0.78;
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
    const v = {
      id: this.nextEntityId++,
      x: wp.x + Math.cos(jitterAngle) * 0.25,
      z: wp.z + Math.sin(jitterAngle) * 0.25,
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

    const { totalSlots } = this.getWatchtowerStats();
    const pop = this.villagers.length;
    // Rally fills all Watchtower slots PLUS spawns at least 2–3 Pikemen to intercept raiders!
    const targetGarrison = Math.min(pop, Math.max(totalSlots + 2, Math.ceil(pop * 0.7)));
    this.savedQuotas = { ...this.roleQuotas };

    const remaining = Math.max(0, pop - targetGarrison);
    this.roleQuotas = {
      garrison: targetGarrison,
      build: Math.ceil(remaining * 0.6),
      harvest: Math.floor(remaining * 0.4),
      scholar: 0,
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
    this.updatePopulationGrowth();
    this.updateBoats(dt);
    this.updateVillagers(dt);
    this.updateWatchtowers(dt);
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

  deliverBoatCargo(boat, x, z) {
    const amt = this.boons.grandBarges ? 2 : 1;
    if (boat.cargo === 'grain') {
      this.grain += amt;
      this.pushFx('callout', { x, z, text: `⛵ +${amt} Grain`, color: '#8f6514' });
      boat.cargo = 'stone';
    } else {
      this.stone += amt;
      this.pushFx('callout', { x, z, text: `⛵ +${amt} Stone`, color: '#454e59' });
      boat.cargo = 'grain';
    }
    if (this.boons.jadeBarges) {
      this.jade += 1;
      this.pushFx('callout', { x: x + 0.3, z: z - 0.3, text: '◆ +1 Jade', color: '#1b6e52' });
    }
  }

  updatePopulationGrowth() {
    const cap = this.getPopCap();
    const cost = this.getSpawnGrainCost();
    if (this.villagers.length < cap && this.grain >= cost) {
      const hamlets = [...this.tiles.values()].filter((t) => t.built && !t.destroyed && t.biome === BIOME.HAMLET);
      if (hamlets.length > 0) {
        const h = hamlets[Math.floor(Math.random() * hamlets.length)];
        this.grain -= cost;
        this.spawnVillager(h.q, h.r);
        this.rebalanceVillagerRoles();
        const wp = hexToWorld(h.q, h.r);
        this.pushFx('callout', { x: wp.x, z: wp.z, text: '+1 Villager', color: '#f3d08a' });
        this.emit('villager_born');
      }
    }
  }

  updateWaves(dt) {
    if (this.zenMode) return; // Zen Mode: peaceful endless frontier builder!

    if (!this.raidsUnlocked) {
      if (this.getRichness() >= this.raidThreshold) {
        this.raidsUnlocked = true;
        this.waveDuration = this.mode === 'fast' ? 45 : 90 + Math.round(Math.random() * 25);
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
      if (!this.warningFired && this.waveTimer <= 18) {
        this.warningFired = true;
        this.redeployGarrisonToFrontline();
        this.emit('raid_warning', { wave: this.waveNumber + 1, sector: this.nextSector });
      }
      if (this.waveTimer <= 0) {
        this.spawnWave();
      }
    } else if (this.raiders.length === 0) {
      this.waveActive = false;
      this.warningFired = false;
      const rewardStone = 2 + Math.min(4, Math.floor(this.waveNumber / 2));
      const rewardGrain = 2 + Math.min(3, Math.floor(this.waveNumber / 3));
      this.stone += rewardStone;
      this.grain += rewardGrain;
      if (this.mode === 'fast') {
        this.waveDuration = Math.max(36, 56 - this.waveNumber * 2.2);
      } else {
        const depth = this.getMaxDepthReached();
        const base = Math.max(58, 98 - depth * 10 - this.waveNumber * 2);
        this.waveDuration = Math.round(base * (0.85 + Math.random() * 0.35));
      }
      this.waveTimer = this.waveDuration;
      this.nextSector = this.pickNextSector();
      this.emit('wave_cleared', {
        wave: this.waveNumber,
        rewardStone,
        rewardGrain,
      });
    }
  }

  spawnWave() {
    this.waveNumber++;
    this.waveActive = true;
    const baseCount = 3 + Math.round(this.waveNumber * 1.75);
    const lancerCount = this.waveNumber >= 2 ? Math.floor((this.waveNumber + 1) / 2) : 0;

    const sectors = [this.nextSector];
    if (this.waveNumber >= 4) {
      const alt = SECTOR_NAMES[(SECTOR_NAMES.indexOf(this.nextSector) + 2) % SECTOR_NAMES.length];
      sectors.push(alt);
    }

    const depthMult = 1 + (this.getMaxDepthReached() - 1) * 0.18;
    const bellDebuff = this.boons.bellToll ? 0.8 : 1.0;
    const spawnBaseDist = Math.max(22, (this.maxTileHexDist + 7) * 1.65);

    const total = baseCount + lancerCount;
    for (let i = 0; i < total; i++) {
      const sector = sectors[i % sectors.length];
      const isLancer = i >= baseCount;
      const spread = (Math.random() - 0.5) * 0.65;
      const angle = sector.angle + spread;
      const dist = spawnBaseDist + Math.random() * 4.5;
      const x = Math.cos(angle) * dist;
      const z = Math.sin(angle) * dist;
      const h = worldToHex(x, z);
      const hpVal = Math.round((isLancer ? 135 + this.waveNumber * 18 : 68 + this.waveNumber * 12) * depthMult * bellDebuff);

      this.raiders.push({
        id: this.nextEntityId++,
        kind: isLancer ? 'lancer' : 'archer',
        x,
        z,
        vx: -Math.cos(angle),
        vz: -Math.sin(angle),
        q: h.q,
        r: h.r,
        hp: hpVal,
        maxHp: hpVal,
        speed: isLancer ? 2.15 : 2.7,
        damage: Math.round((isLancer ? 28 : 18) * depthMult),
        range: isLancer ? 1.4 : 1.65,
        attackCooldown: 0.35 + Math.random() * 0.4,
        hurtFlash: 0,
        gallopPhase: Math.random() * Math.PI * 2,
        dustTimer: 0,
      });
    }

    this.redeployGarrisonToFrontline();
    this.emit('wave_start', { wave: this.waveNumber, count: total, sector: this.nextSector });
  }

  updateVillagers(dt) {
    const speedMult = this.boons.courier ? 1.35 : 1.0;

    for (const v of this.villagers) {
      if (v.hurtFlash > 0) v.hurtFlash = Math.max(0, v.hurtFlash - dt * 4);
      if (v.attackCooldown > 0) v.attackCooldown = Math.max(0, v.attackCooldown - dt);
      v.bobPhase += dt * 10;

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

      // ACTIVE PIKEMAN INTERCEPT! Any Garrison worker not perched on a tower actively hunts raiders!
      if (v.role === 'garrison') {
        v.isPikeman = true;
        if (this.raiders.length > 0 && v.taskType !== 'garrison') {
          this.tickPikemanCombat(v, dt, speedMult);
          continue;
        }
      } else {
        v.isPikeman = false;
      }

      if (v.state === 'moving') {
        if (!v.path || v.path.length === 0) {
          this.onVillagerArrived(v);
          continue;
        }
        const nextNode = v.path[0];
        const dest = hexToWorld(nextNode.q, nextNode.r);
        const dx = dest.x - v.x;
        const dz = dest.z - v.z;
        const d = Math.hypot(dx, dz);

        const tileHere = this.tiles.get(hexKey(v.q, v.r));
        let tileSpeed = 2.65;
        if (tileHere?.biome === BIOME.ROAD) tileSpeed = 3.65;
        else if (tileHere?.biome === BIOME.WATER) tileSpeed = 1.45;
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
  }

  /**
   * Frontier Pikeman defensive AI: strictly stays ON CLAIMED MAP TILES (never steps
   * into the dark no-man's-land!). Marches along your tiles to the border hex nearest
   * the incoming wraith horsemen and holds the line with pike thrusts.
   */
  tickPikemanCombat(v, dt, speedMult) {
    let target = null;
    let bestD = Infinity;
    for (const r of this.raiders) {
      const d = Math.hypot(r.x - v.x, r.z - v.z);
      if (d < bestD) {
        bestD = d;
        target = r;
      }
    }
    if (!target) {
      v.state = 'idle';
      return;
    }

    const dx = target.x - v.x;
    const dz = target.z - v.z;
    const d = Math.hypot(dx, dz) || 1;
    v.facing = Math.atan2(dx, dz);

    // Pike reach across the settlement edge = 1.65 units (can stab riders at the border without leaving the map!)
    if (d <= 1.65) {
      v.state = 'fighting';
      if (v.attackCooldown <= 0) {
        v.attackCooldown = 0.82;
        const cinnMult = 1 + this.cinnabar * 0.08;
        const dmg = Math.round((this.boons.bow ? 27 : 22) * (this.boons.reforgePikes ? 1.4 : 1.0) * cinnMult);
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

    // Find the claimed land hex closest to the target raider and walk there ONLY along claimed tiles!
    let bestTile = null;
    let bestTileD = Infinity;
    for (const t of this.tiles.values()) {
      if (t.biome === BIOME.WATER) continue;
      const wp = hexToWorld(t.q, t.r);
      const td = Math.hypot(wp.x - target.x, wp.z - target.z);
      if (td < bestTileD) {
        bestTileD = td;
        bestTile = t;
      }
    }
    if (!bestTile) return;

    // Recompute on-map path when needed
    if (v.targetKey !== bestTile.key || !v.path || v.path.length === 0) {
      v.targetKey = bestTile.key;
      v.path = findVillagerPath(v.q, v.r, bestTile.q, bestTile.r, this.tiles, this.steleKeys, this.features);
    }

    if (v.path.length > 0) {
      const nextNode = v.path[0];
      const dest = hexToWorld(nextNode.q, nextNode.r);
      const mdx = dest.x - v.x;
      const mdz = dest.z - v.z;
      const md = Math.hypot(mdx, mdz);
      const tileHere = this.tiles.get(hexKey(v.q, v.r));
      const baseSpd = tileHere?.biome === BIOME.ROAD ? 3.8 : 2.95;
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
    } else {
      // Holding the border tile — wait in defensive stance facing the wraiths!
      v.state = 'fighting';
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
      // Patrol perimeter as a Pikeman (ready to intercept!)
      const perimeter = this.findPerimeterPatrolTile(v.q, v.r);
      if (perimeter) {
        this.sendVillagerTo(v, perimeter.q, perimeter.r, perimeter.key, 'patrol');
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

    // 3. Build role -> raise emergent building scaffolding & rebuild Razed/damaged plots!
    if (v.role === 'build') {
      const buildSite = this.findNearestBuildOrRepair(v.q, v.r);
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

    const anyBuild = this.findNearestBuildOrRepair(v.q, v.r);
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
        this.grain += v.carryAmount;
        this.pushFx('callout', { x: v.x, z: v.z, text: `+${v.carryAmount} Grain`, color: '#8a6212' });
      } else if (v.carry === 'stone') {
        this.stone += v.carryAmount;
        this.pushFx('callout', { x: v.x, z: v.z, text: `+${v.carryAmount} Stone`, color: '#454e59' });
      } else if (v.carry === 'jade') {
        this.jade += v.carryAmount;
        this.pushFx('callout', { x: v.x, z: v.z, text: `◆ +${v.carryAmount} Jade`, color: '#1b6e52' });
      } else if (v.carry === 'cinnabar') {
        this.cinnabar += v.carryAmount;
        this.pushFx('callout', { x: v.x, z: v.z, text: `◆ +${v.carryAmount} Cinnabar`, color: '#a8281e' });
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
      const mult = this.boons.earth ? 1.5 : 1.0;

      // 1. Construct staked land blueprint
      if (!tile.built) {
        tile.buildProgress = Math.min(100, tile.buildProgress + 36 * mult * dt);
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

      // 2. Rebuild razed or damaged plot briskly!
      if (tile.destroyed || tile.hp < tile.maxHp) {
        tile.hp = Math.min(tile.maxHp, tile.hp + 62 * mult * dt);
        if (tile.destroyed && tile.hp >= tile.maxHp * 0.65) {
          tile.destroyed = false;
          if (this.priorityRepairKey === tile.key) this.priorityRepairKey = null;
          this.recomputeWorld(false);
          const wp = hexToWorld(tile.q, tile.r);
          this.pushFx('build_done', { x: wp.x, z: wp.z, biome: tile.biome });
          this.pushFx('callout', { x: wp.x, z: wp.z, text: '⚒ Rebuilt!', color: '#a8e878' });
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
      let workDuration = 3.8;
      if (f?.irrigated) workDuration *= 0.62;
      if (f?.granary) workDuration *= 0.72;
      if (this.boons.sluice) workDuration *= 0.7;
      if (this.boons.imperialPaddies) workDuration *= 0.72;

      v.workTimer += dt;
      if (v.workTimer >= workDuration) {
        v.carry = 'grain';
        v.carryAmount = f?.irrigated || f?.granary ? 2 : 1;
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
      if (v.workTimer >= 5.2) {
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
      const rate = (relic.isAntiquity ? 4.8 : 7.5) * (this.boons.studyFast ? 1.5 : 1.0);
      relic.progress = Math.min(100, relic.progress + rate * dt);
      if (relic.progress >= 100 && !this.pendingRelicChoice) {
        this.pendingRelicChoice = relic;
        this.paused = true;
        this.emit('relic_event', { relic });
        v.state = 'idle';
      }
      return;
    }

    if (v.taskType === 'study') {
      const stele = this.steles.find((s) => s.key === v.targetKey);
      if (!stele || stele.completed || !stele.connected) {
        v.state = 'idle';
        return;
      }
      stele.progress = Math.min(100, stele.progress + 3.6 * (this.boons.studyFast ? 1.5 : 1.0) * dt);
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
    const threat = this.getThreatPoint();
    let best = null;
    let bestScore = Infinity;

    for (const [k, t] of this.tiles.entries()) {
      if (!t.built || t.destroyed) continue;
      const f = this.features.get(k);
      if (!f?.watchtower) continue;
      const cap = f.fortified ? 2 : 1;
      if (t.occupants.length >= cap) continue;

      const prioBonus = this.priorityTowers.has(k) ? -1000 : 0;
      const wp = hexToWorld(t.q, t.r);
      let score;
      if (threat) {
        // Threat-first! Fill towers closest to the raid front (spread across frontline towers first)
        score = prioBonus + Math.hypot(wp.x - threat.x, wp.z - threat.z) * 2.2 + t.occupants.length * 4 + hexDist(q, r, t.q, t.r) * 0.2;
      } else {
        // Calm period: fill priority towers first, else closest open tower
        score = prioBonus + hexDist(q, r, t.q, t.r) + t.occupants.length * 3;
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

  findNearestBuildOrRepair(q, r) {
    if (this.priorityRepairKey) {
      const pt = this.tiles.get(this.priorityRepairKey);
      if (pt && (!pt.built || pt.destroyed || pt.hp < pt.maxHp * 0.95)) {
        return pt;
      }
      this.priorityRepairKey = null;
    }

    let best = null;
    let bestScore = Infinity;
    for (const t of this.tiles.values()) {
      const needsWork = !t.built || t.destroyed || t.hp < t.maxHp * 0.92;
      if (!needsWork) continue;
      const urgency = !t.built ? 0 : t.destroyed ? 1.0 : 3.5;
      const score = hexDist(q, r, t.q, t.r) + urgency;
      if (score < bestScore) {
        bestScore = score;
        best = t;
      }
    }
    return best;
  }

  findBestGatherSite(q, r) {
    const preferStone = this.stone < this.grain * 0.9 || this.stone < 5;
    const pastures = [];
    const quarries = [];
    const veinSites = [];
    for (const [k, t] of this.tiles.entries()) {
      if (!t.built || t.destroyed) continue;
      if (this.veinSight >= 1 && t.biome !== BIOME.WATER) {
        const vein = this.getVein(t.q, t.r);
        if (vein && vein.tier <= this.veinSight) veinSites.push(t);
      }
      if (t.biome === BIOME.PASTURE) pastures.push(t);
      else if (t.biome === BIOME.RIDGE) {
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
        (carryKind === 'grain' && f?.granary);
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

    const bowMult = (this.boons.bow ? 1.35 : 1.0) * (this.boons.brassOptics ? 1.25 : 1.0);
    const cinnMult = 1 + this.cinnabar * 0.08;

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
      const range = (f.fortified ? 8.2 : 6.6) * bowMult;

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
        const dmg = Math.round((f.fortified ? 25 : 19) * (this.boons.bow ? 1.35 : 1.0) * cinnMult);
        t.fireCooldown = (f.fortified ? 0.80 : 1.02) / Math.pow(archers, 0.72);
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

  isWaterAt(x, z) {
    const h = worldToHex(x, z);
    const t = this.tiles.get(hexKey(h.q, h.r));
    return Boolean(t && !t.destroyed && t.biome === BIOME.WATER);
  }

  updateRaiders(dt) {
    for (let i = this.raiders.length - 1; i >= 0; i--) {
      const r = this.raiders[i];
      if (r.hurtFlash > 0) r.hurtFlash = Math.max(0, r.hurtFlash - dt * 4);
      if (r.attackCooldown > 0) r.attackCooldown = Math.max(0, r.attackCooldown - dt);
      r.gallopPhase += dt * 13;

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
        r.vx = dx / d;
        r.vz = dz / d;

        if (r.attackCooldown <= 0) {
          r.attackCooldown = r.kind === 'lancer' ? 1.10 : 1.40;
          this.arrows.push({
            fromPlayer: false,
            sx: r.x,
            sy: 0.55,
            sz: r.z,
            tx: attackTarget.x,
            tz: attackTarget.z,
            t: 0,
            duration: 0.26,
            damage: r.damage,
            targetType: attackTarget.type,
            targetKey: attackTarget.key,
            targetId: attackTarget.id,
          });
        }
        continue;
      }

      // Follow the cavalry terrain-funnel flow-field (strictly routes AROUND Canals & Ridges!)
      const nextCell = this.cavalryFlow.next.get(hexKey(r.q, r.r));
      let gx = 0;
      let gz = 0;
      if (nextCell) {
        const wp = hexToWorld(nextCell.q, nextCell.r);
        gx = wp.x;
        gz = wp.z;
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
        if (od > 0.01 && od < 1.05) {
          const push = (1.05 - od) * 1.4;
          sepX += (ox / od) * push;
          sepZ += (oz / od) * push;
        }
      }

      let moveX = dirX + sepX * 0.55;
      let moveZ = dirZ + sepZ * 0.55;
      const ml = Math.hypot(moveX, moveZ) || 1;
      moveX /= ml;
      moveZ /= ml;

      let speed = r.speed;
      if (curTile && !curTile.destroyed && curTile.biome === BIOME.RIDGE) speed *= 0.22;
      else if (curTile && !curTile.destroyed && curTile.biome === BIOME.ROAD) speed *= 1.15;

      const nx = r.x + moveX * speed * dt;
      const nz = r.z + moveZ * speed * dt;

      // Hard Water barrier: horses NEVER ride onto a Canal! Slide along dry steppe instead.
      if (!this.isWaterAt(nx, nz)) {
        r.x = nx;
        r.z = nz;
      } else if (!this.isWaterAt(r.x + dirX * speed * dt, r.z + dirZ * speed * dt)) {
        r.x += dirX * speed * dt;
        r.z += dirZ * speed * dt;
      }
      r.vx = moveX;
      r.vz = moveZ;
    }
  }

  findRaiderAttackTarget(r) {
    // 1. Prioritize engaging Pikemen or nearby non-garrisoned villagers
    let bestVillager = null;
    let bestVD = r.range + 0.35;
    for (const v of this.villagers) {
      if (v.state === 'garrisoned') continue;
      const d = Math.hypot(v.x - r.x, v.z - r.z);
      if (d < bestVD) {
        bestVD = d;
        bestVillager = v;
      }
    }
    if (bestVillager) {
      return { type: 'villager', id: bestVillager.id, x: bestVillager.x, z: bestVillager.z };
    }

    // 2. Adjacent land tile within melee/bank range (cannot shoot across a river!)
    let bestTile = null;
    let bestScore = Infinity;
    for (const t of this.tiles.values()) {
      if (!t.built || t.destroyed || t.biome === BIOME.WATER) continue;
      const wp = hexToWorld(t.q, t.r);
      const d = Math.hypot(wp.x - r.x, wp.z - r.z);
      if (d <= r.range + 0.35) {
        // Also verify midpoint isn't across a river hex!
        if (this.isWaterAt((r.x + wp.x) * 0.5, (r.z + wp.z) * 0.5)) continue;
        let prio = 0;
        if (t.biome === BIOME.HAMLET) prio = -1.2;
        else if (t.biome === BIOME.PASTURE) prio = -0.8;
        else if (t.biome === BIOME.RIDGE) prio = r.kind === 'lancer' ? -1.4 : 0.3;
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
        hit.hp -= a.damage;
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
      if (a.targetType === 'villager') {
        const v = this.villagers.find((x) => x.id === a.targetId);
        if (v && v.state !== 'garrisoned') {
          v.hp -= a.damage;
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
            t.hp = 0;
            t.destroyed = true;
            for (const vid of [...t.occupants]) {
              const v = this.villagers.find((x) => x.id === vid);
              if (v) {
                v.garrisonKey = null;
                v.state = 'idle';
              }
            }
            t.occupants = [];
            this.recomputeWorld(false);
            this.pushFx('callout', { x: a.tx, z: a.tz, text: 'Razed! (BUILD to repair)', color: '#f06a6a' });
            this.emit('tile_razed', { tile: t });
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

    if (!this.victory && !this.endless && this.steles.every((s) => s.completed)) {
      this.victory = true;
      this.paused = true;
      this.emit('victory');
    }
  }
}
