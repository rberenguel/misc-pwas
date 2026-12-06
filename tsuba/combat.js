import { BLADE_STATS, getUpgradeById, rollBetweenWaveOffer } from './upgrades.js';

const RONIN_ATTACKS = [
  { name: 'Kesa-giri', angle: Math.PI * 0.26, windup: 0.55, strike: 0.21, reach: 2.55, weight: 1.06, isThrust: false },
  { name: 'Gyaku-Kesa', angle: Math.PI * 0.74, windup: 0.55, strike: 0.21, reach: 2.55, weight: 1.06, isThrust: false },
  { name: 'Yoko Right', angle: 0.04, windup: 0.58, strike: 0.21, reach: 2.48, weight: 0.92, isThrust: false },
  { name: 'Yoko Left', angle: Math.PI - 0.04, windup: 0.58, strike: 0.21, reach: 2.48, weight: 0.92, isThrust: false },
  { name: 'Shomen', angle: Math.PI * 0.5, windup: 0.61, strike: 0.22, reach: 2.68, weight: 1.28, isThrust: false },
  { name: 'Kiri-age', angle: -Math.PI * 0.28, windup: 0.53, strike: 0.20, reach: 2.42, weight: 0.90, isThrust: false },
  { name: 'Tsuki', angle: Math.PI * 0.5, windup: 0.49, strike: 0.18, reach: 2.82, weight: 0.98, isThrust: true }
];

const YARI_ATTACKS = [
  { name: 'Yari Thrust', angle: Math.PI * 0.5, windup: 0.72, strike: 0.22, reach: 3.55, minReach: 1.92, weight: 1.15, isThrust: true, lungeSpeed: 4.3 },
  { name: 'Yari Thrust', angle: Math.PI * 0.5, windup: 0.72, strike: 0.22, reach: 3.55, minReach: 1.92, weight: 1.15, isThrust: true, lungeSpeed: 4.3 },
  { name: 'Yari Sweep R', angle: 0.04, windup: 0.78, strike: 0.24, reach: 3.25, minReach: 1.85, weight: 1.08, isThrust: false, lungeSpeed: 2.4 },
  { name: 'Yari Sweep L', angle: Math.PI - 0.04, windup: 0.78, strike: 0.24, reach: 3.25, minReach: 1.85, weight: 1.08, isThrust: false, lungeSpeed: 2.4 }
];

const ODACHI_ATTACKS = [
  { name: 'Odachi Shomen', angle: Math.PI * 0.5, windup: 0.88, strike: 0.27, reach: 3.15, weight: 1.72, isThrust: false, lungeSpeed: 3.1 },
  { name: 'Odachi Kesa', angle: Math.PI * 0.26, windup: 0.82, strike: 0.25, reach: 3.08, weight: 1.64, isThrust: false, lungeSpeed: 2.9 },
  { name: 'Odachi Gyaku-Kesa', angle: Math.PI * 0.74, windup: 0.82, strike: 0.25, reach: 3.08, weight: 1.64, isThrust: false, lungeSpeed: 2.9 },
  { name: 'Odachi Cleave R', angle: 0.05, windup: 0.80, strike: 0.25, reach: 3.02, weight: 1.58, isThrust: false, lungeSpeed: 2.7 },
  { name: 'Odachi Cleave L', angle: Math.PI - 0.05, windup: 0.80, strike: 0.25, reach: 3.02, weight: 1.58, isThrust: false, lungeSpeed: 2.7 }
];

const NITEN_PRIMARY_ATTACKS = [
  { name: 'Niten Kesa', angle: Math.PI * 0.26, windup: 0.54, strike: 0.20, reach: 2.48, weight: 0.96, isThrust: false, offhand: false, lungeSpeed: 3.8 },
  { name: 'Niten Gyaku-Kesa', angle: Math.PI * 0.74, windup: 0.54, strike: 0.20, reach: 2.48, weight: 0.96, isThrust: false, offhand: false, lungeSpeed: 3.8 },
  { name: 'Niten Yoko R', angle: 0.04, windup: 0.55, strike: 0.20, reach: 2.44, weight: 0.90, isThrust: false, offhand: false, lungeSpeed: 3.6 },
  { name: 'Niten Yoko L', angle: Math.PI - 0.04, windup: 0.55, strike: 0.20, reach: 2.44, weight: 0.90, isThrust: false, offhand: false, lungeSpeed: 3.6 }
];

const NITEN_OFFHAND_ATTACKS = [
  { name: 'Wakizashi Cut R', angle: Math.PI * 0.22, windup: 0.44, strike: 0.18, reach: 2.08, weight: 0.80, isThrust: false, offhand: true, lungeSpeed: 4.1 },
  { name: 'Wakizashi Cut L', angle: Math.PI * 0.78, windup: 0.44, strike: 0.18, reach: 2.08, weight: 0.80, isThrust: false, offhand: true, lungeSpeed: 4.1 },
  { name: 'Wakizashi Cross R', angle: 0.06, windup: 0.44, strike: 0.18, reach: 2.05, weight: 0.78, isThrust: false, offhand: true, lungeSpeed: 4.1 },
  { name: 'Wakizashi Cross L', angle: Math.PI - 0.06, windup: 0.44, strike: 0.18, reach: 2.05, weight: 0.78, isThrust: false, offhand: true, lungeSpeed: 4.1 }
];

const IAIDO_ATTACKS = [
  { name: 'Iai Kesa', angle: Math.PI * 0.24, windup: 0.45, strike: 0.18, reach: 2.78, weight: 1.20, isThrust: false, lungeSpeed: 5.5 },
  { name: 'Iai Gyaku-Kesa', angle: Math.PI * 0.76, windup: 0.45, strike: 0.18, reach: 2.78, weight: 1.20, isThrust: false, lungeSpeed: 5.5 },
  { name: 'Iai Yoko R', angle: 0.03, windup: 0.44, strike: 0.18, reach: 2.75, weight: 1.15, isThrust: false, lungeSpeed: 5.6 },
  { name: 'Iai Yoko L', angle: Math.PI - 0.03, windup: 0.44, strike: 0.18, reach: 2.75, weight: 1.15, isThrust: false, lungeSpeed: 5.6 }
];

export const ARCHETYPES = {
  ronin: {
    attacks: RONIN_ATTACKS,
    preferredMin: 1.72,
    preferredMax: 2.35,
    attackRange: 3.45,
    minReach: 0,
    recoveryDur: 0.42,
    retreatScale: 0.45,
    speedScale: 1.0,
    stances: ['chudan', 'jodan', 'hasso', 'waki'],
    defaultStance: 'chudan',
    comboChanceScale: 1.0,
    feintChanceScale: 1.0,
    blockScale: 1.0,
    idlePauseAdd: 0
  },
  yari: {
    attacks: YARI_ATTACKS,
    preferredMin: 2.45,
    preferredMax: 3.15,
    attackRange: 3.85,
    minReach: 1.92,
    recoveryDur: 0.68,
    retreatScale: 0.62,
    speedScale: 0.92,
    stances: ['yari'],
    defaultStance: 'yari',
    comboChanceScale: 0.15,
    feintChanceScale: 0.35,
    blockScale: 0.85,
    blockScaleClose: 0.22,
    idlePauseAdd: 0.06
  },
  odachi: {
    attacks: ODACHI_ATTACKS,
    preferredMin: 2.15,
    preferredMax: 2.85,
    attackRange: 3.55,
    minReach: 0,
    closeGuardDist: 1.88,
    recoveryDur: 0.72,
    retreatScale: 0.32,
    speedScale: 0.84,
    stances: ['jodan', 'hasso'],
    defaultStance: 'jodan',
    comboChanceScale: 0.08,
    feintChanceScale: 0.0,
    blockScale: 0.88,
    blockScaleClose: 0.45,
    idlePauseAdd: 0.12
  },
  niten: {
    attacks: NITEN_PRIMARY_ATTACKS,
    offhandAttacks: NITEN_OFFHAND_ATTACKS,
    preferredMin: 1.62,
    preferredMax: 2.22,
    attackRange: 3.25,
    minReach: 0,
    recoveryDur: 0.44,
    retreatScale: 0.42,
    speedScale: 1.08,
    stances: ['niten'],
    defaultStance: 'niten',
    comboChanceOverride: 0.82,
    feintChanceScale: 1.2,
    blockScale: 1.06,
    idlePauseAdd: -0.05
  },
  iaido: {
    attacks: IAIDO_ATTACKS,
    preferredMin: 2.05,
    preferredMax: 2.65,
    attackRange: 3.35,
    minReach: 0,
    recoveryDur: 0.76,
    retreatScale: 0.34,
    speedScale: 0.96,
    stances: ['iaido'],
    defaultStance: 'iaido',
    comboChanceScale: 0.0,
    feintChanceScale: 0.0,
    blockScale: 0.72,
    idlePauseAdd: 0.44
  }
};

const MIXED_POOL = ['ronin', 'ronin', 'odachi', 'niten', 'iaido'];

// Curated 10-wave progression (pure swordsmanship: Ronin -> Niten -> Odachi -> Iaido -> Bosses -> Kunai gauntlets)
export const VICTORY_WAVE = 10;

const WAVE_DEFS = [
  // Wave 1: Katana fundamentals
  { wave: 1, kanji: '壱', squad: ['ronin', 'ronin', 'ronin'], maxActive: 1, stepInDelay: 0.55, kunaiInterval: 0, flankSpread: 1.2 },
  // Wave 2: Niten twin-blade combos
  { wave: 2, kanji: '弐', squad: ['ronin', 'niten', 'niten'], maxActive: 1, stepInDelay: 0.52, kunaiInterval: 0, flankSpread: 1.3 },
  // Wave 3: Odachi heavy weight & redirection puzzle
  { wave: 3, kanji: '参', squad: ['ronin', 'odachi', 'odachi'], maxActive: 1, stepInDelay: 0.50, kunaiInterval: 0, flankSpread: 1.35 },
  // Wave 4: Iaido preview + mixed blades before the Iaido Master boss
  { wave: 4, kanji: '肆', squad: ['ronin', 'iaido', 'niten', 'odachi'], maxActive: 1, stepInDelay: 0.46, kunaiInterval: 0, flankSpread: 1.45 },
  // Wave 5: Boss — Iaido Master (2 vitals)
  {
    wave: 5,
    kanji: '居合',
    isBoss: true,
    boss: { id: 'iaido_master', kanji: '居合', archetype: 'iaido', vitals: 2 },
    squad: ['iaido'],
    maxActive: 1,
    stepInDelay: 0.6,
    kunaiInterval: 0,
    flankSpread: 0
  },
  // Wave 6: Mixed pressure + back-line kunai thrower
  { wave: 6, kanji: '陸', squad: ['ronin', 'niten', 'odachi', 'ronin'], maxActive: 1, stepInDelay: 0.42, kunaiInterval: 6.2, flankSpread: 1.65 },
  // Wave 7: 2v1 Duo Introduction! Twin & Iaido pressure
  { wave: 7, kanji: '漆', squad: ['ronin', 'niten', 'iaido', 'niten'], maxActive: 2, stepInDelay: 0.44, kunaiInterval: 6.4, flankSpread: 1.85 },
  // Wave 8: 2v1 Heavy flanking gauntlet
  { wave: 8, kanji: '捌', squad: ['odachi', 'ronin', 'iaido', 'odachi', 'niten'], maxActive: 2, stepInDelay: 0.40, kunaiInterval: 5.8, flankSpread: 2.1 },
  // Wave 9: 2v1 Master school rush
  { wave: 9, kanji: '玖', squad: ['iaido', 'niten', 'odachi', 'niten', 'iaido'], maxActive: 2, stepInDelay: 0.36, kunaiInterval: 5.2, flankSpread: 2.3 },
  // Wave 10: Boss — Kensei (Sword Saint, 3 vitals, adapts to your last 2 cut lines)
  {
    wave: 10,
    kanji: '剣聖',
    isBoss: true,
    boss: { id: 'kensei', kanji: '剣聖', archetype: 'niten', vitals: 3 },
    squad: ['niten'],
    maxActive: 1,
    stepInDelay: 0.6,
    kunaiInterval: 0,
    flankSpread: 0
  }
];

function getWaveDefinition(waveNum) {
  if (waveNum <= WAVE_DEFS.length) return WAVE_DEFS[waveNum - 1];

  // Endless waves 11+: recurring Boss every 5 waves (15, 20, 25...), 2v1 duo squads on regular waves
  if (waveNum % 5 === 0) {
    const cycle = Math.floor((waveNum - 15) / 5) % 3;
    const bossSpecs = [
      { id: 'warlord', kanji: '鬼神', archetype: 'odachi', vitals: 3 },
      { id: 'kensei', kanji: '剣聖', archetype: 'niten', vitals: 3 },
      { id: 'iaido_master', kanji: '居合', archetype: 'iaido', vitals: 3 }
    ];
    const boss = bossSpecs[cycle];
    return {
      wave: waveNum,
      kanji: boss.kanji,
      isBoss: true,
      boss,
      squad: [boss.archetype],
      maxActive: 1,
      stepInDelay: 0.55,
      kunaiInterval: 0,
      flankSpread: 0
    };
  }

  const extra = Math.min(3, Math.floor((waveNum - 10) / 3));
  const count = 5 + extra;
  const squad = [];
  for (let i = 0; i < count; i++) {
    squad.push(MIXED_POOL[Math.floor(Math.random() * MIXED_POOL.length)]);
  }
  return {
    wave: waveNum,
    kanji: `波${waveNum}`,
    isBoss: false,
    squad,
    maxActive: 2,
    stepInDelay: Math.max(0.28, 0.36 - (waveNum - 10) * 0.01),
    kunaiInterval: Math.max(3.6, 4.8 - (waveNum - 10) * 0.14),
    flankSpread: 2.4
  };
}

const ARENA_RADIUS = 6.9;
const MIN_SEPARATION = 1.38;
const ENEMY_SEPARATION = 1.48;
const MAX_FALLEN_BLADES = 72;

// Closest distance from point (px, py) to line segment (x0, y0)-(x1, y1)
function pointToSegmentDist(px, py, x0, y0, x1, y1) {
  const vx = x1 - x0;
  const vy = y1 - y0;
  const lenSq = vx * vx + vy * vy;
  if (lenSq < 1e-4) return Math.hypot(px - x0, py - y0);
  const t = Math.max(0, Math.min(1, ((px - x0) * vx + (py - y0) * vy) / lenSq));
  return Math.hypot(px - (x0 + t * vx), py - (y0 + t * vy));
}

export class CombatEngine {
  constructor(callbacks) {
    this.cb = callbacks;
    this._duoOverride = null;
    this.xrMode = false;
    this.xrHeadYaw = Math.PI;
    this.reset();
  }

  _readDuoParam() {
    try {
      const search = typeof window !== 'undefined' && window.location ? window.location.search : '';
      const params = new URLSearchParams(search);
      const d = params.get('duo') ?? params.get('pair');
      return d !== null && d !== '0' && d !== 'false';
    } catch (_) {
      return false;
    }
  }

  _readBladeParam() {
    try {
      const search = typeof window !== 'undefined' && window.location ? window.location.search : '';
      const params = new URLSearchParams(search);
      const raw = (params.get('blade') || '').trim().toLowerCase();
      if (raw && Object.prototype.hasOwnProperty.call(BLADE_STATS, raw)) {
        return raw;
      }
      const b = params.get('bokken');
      if (b !== null && b !== '0' && b !== 'false') return 'bokken';
    } catch (_) {
      // ignore invalid URL params
    }
    return 'katana';
  }

  setDuoMode(enabled) {
    this._duoOverride = Boolean(enabled);
    this.duoMode = this._duoOverride;
  }

  reset() {
    clearTimeout(this._endTimer);
    this.duoMode = this._duoOverride !== null ? this._duoOverride : this._readDuoParam();
    this.active = false;
    this.finished = false;
    this.paused = false;
    this.endlessMode = false;
    this.victoryTriggered = false;
    this.elapsed = 0;
    this.hitStop = 0;
    this.cameraShake = 0;
    this.parryZoom = 0;
    this.deathT = 0;
    this.deathElapsed = 0;
    this.spiritT = 0;
    this.deathSide = 1;
    this.kills = 0;
    this.wave = 1;
    this.waveDef = getWaveDefinition(1);
    this.stats = { parries: 0, hits: 0 };

    this.enemies = [];
    this.enemy = null;
    this.waitingLine = [];
    this.fallenBlades = [];
    this.projectiles = [];
    this.pendingOffer = null;
    this.nextWarriorTimer = 0;
    this.waveBreakTimer = 0;
    this.kunaiTimer = 0;
    this.targetSwitchTimer = 0;
    this.attackCooldownGlobal = 0;
    this._projSeq = 1;
    this._enemySeq = 1;
    this.pivotTimer = 0;
    this._traceSampleTimer = 0;
    this.runTrace = {
      arenaRadius: ARENA_RADIUS,
      playerPath: [{ x: 0, z: 3.3, dash: false }],
      enemyPaths: [], // array of { isBoss, archetype, points: [{x, z}] }
      slashes: [],    // { x, z, dirX, dirZ, lethal, isBoss }
      parries: [],    // { x, z, quality }
      blood: [],      // { x, z, dirX, dirZ, intensity, isPlayer }
      deathPos: null
    };

    this.player = {
      x: 0,
      z: 3.3,
      vx: 0,
      vz: 0,
      hp: 1,
      stamina: 100,
      maxStamina: 100, // Permanently drops with wounds (blood loss)
      fatigue: 0,      // Separate temporary tiredness from hard swings & dashes (cleared by Resting between waves)
      staminaRegenDelay: 0,
      action: 'idle', // idle | slash | thrust | parryRecoil
      actionT: 0,
      actionDur: 0.37,
      slashAngle: 0,
      slashPower: 1,
      slashCurvature: 0,
      tip: { x: 0.08, y: 0.16 }, // live brush-like 2D normalized sword tip (-1..+1)
      slashFrom: { x: 0.08, y: 0.16 },
      slashStart: { x: -0.6, y: 0.5 },
      slashEnd: { x: 0.6, y: -0.5 },
      chamberFrac: 0.22,
      pendingStroke: null,
      queuedSlash: null,
      queuedThrust: null,
      slashGeom: null, // screen-space segment or point for invisible hit-zone check
      slashResolved: false,
      guardActive: false,
      guardBladeAngle: 0,
      guardOffsetX: 0,
      guardOffsetY: 0,
      guardStartTime: 0,
      dashTimer: 0,
      dashCooldown: 0,
      lungeBoost: 0,
      counterWindow: 0,
      swallowTimer: 0,
      swallowAngle: 0,
      isSwallowCut: false,
      invuln: 0,
      bladeBlood: 0,
      stepAccum: 0,
      build: {
        blade: this._readBladeParam(),
        passives: [],
        mushinReady: false
      }
    };

    this._setupWave(1, true);
    this.distance = Math.hypot(this.player.x - this.enemy.x, this.player.z - this.enemy.z);
  }

  _hasPassive(id) {
    return Boolean(this.player?.build?.passives?.includes(id));
  }

  _bladeStats() {
    return BLADE_STATS[this.player?.build?.blade || 'katana'] || BLADE_STATS.katana;
  }

  _breathCap() {
    const p = this.player;
    return Math.max(0, p.maxStamina - Math.min(p.fatigue || 0, Math.max(0, p.maxStamina - 18)));
  }

  _addFatigue(amount) {
    const p = this.player;
    const maxFatigue = Math.min(48, Math.max(0, p.maxStamina - 18));
    p.fatigue = Math.min(maxFatigue, (p.fatigue || 0) + amount);
    const cap = this._breathCap();
    if (p.stamina > cap) p.stamina = cap;
  }

  applyUpgrade(id) {
    const up = getUpgradeById(id);
    const p = this.player;
    if (up) {
      if (up.slot === 'blade' && up.bladeId) {
        p.build.blade = up.bladeId;
      } else if (up.slot === 'passive') {
        if (!p.build.passives.includes(up.id)) {
          p.build.passives.push(up.id);
        }
      } else if (up.id === 'bind_wounds') {
        p.maxStamina = 100;
        p.fatigue = 0;
        p.stamina = 100;
        p.bladeBlood = 0;
        this.cb.onCallout?.('癒', 'gold');
      }
      this.cb.onBuildChange?.(p.build, up);
    }
    this.pendingOffer = null;
    this.paused = false;
    p.action = 'idle';
    p.actionT = 0;
    p.queuedSlash = null;
    p.pendingStroke = null;
    p.guardActive = false;
    this.waveBreakTimer = 0.35;
  }

  skipUpgrade() {
    const p = this.player;
    // Catching your breath instead of taking a slip clears all accumulated tiredness!
    p.fatigue = 0;
    p.stamina = p.maxStamina;
    this.pendingOffer = null;
    this.paused = false;
    p.action = 'idle';
    p.actionT = 0;
    p.queuedSlash = null;
    p.pendingStroke = null;
    p.guardActive = false;
    this.waveBreakTimer = 0.35;
  }

  _getArch(name) {
    return ARCHETYPES[name] || ARCHETYPES.ronin;
  }

  _difficulty() {
    // Smooth wave + kill scaling (continues gracefully into Endless Waves 11+)
    const w = this.wave - 1;
    const bossBoost = this.enemy?.isBoss ? 0.06 : 0;
    const isDuoFight = this._aliveEnemies().length > 1;
    return {
      windupScale: Math.max(0.76, 1.10 - w * 0.026 - bossBoost) * (isDuoFight ? 1.22 : 1.0),
      aggression: Math.min(0.98, 0.68 + w * 0.025 + bossBoost) * (isDuoFight ? 0.72 : 1.0),
      blockChance: Math.min(0.62, 0.34 + w * 0.024 + bossBoost) * (isDuoFight ? 0.62 : 1.0),
      feintChance: (w >= 2 ? Math.min(0.30, (w - 1) * 0.032) : 0) * (isDuoFight ? 0.40 : 1.0),
      comboChance: Math.min(0.62, 0.22 + w * 0.035) * (isDuoFight ? 0.45 : 1.0),
      speed: Math.min(3.15, 2.38 + w * 0.065) * (isDuoFight ? 0.84 : 1.0)
    };
  }

  _desiredActiveCount() {
    if (!this.waveDef) return 1;
    if (this.waveDef.isBoss) return 1;
    if (this.duoMode) return 2;
    return this.waveDef.maxActive || 1;
  }

  _distTo(e) {
    if (!e) return 99;
    return Math.hypot(this.player.x - e.x, this.player.z - e.z);
  }

  _aliveEnemies() {
    return this.enemies.filter((e) => e.state !== 'defeated');
  }

  _isBlockedByAlly(e) {
    const p = this.player;
    const distE = this._distTo(e);
    for (const ally of this.enemies) {
      if (ally === e || ally.state === 'defeated') continue;
      const distA = this._distTo(ally);
      if (distA >= distE - 0.12) continue;
      const perp = pointToSegmentDist(ally.x, ally.z, e.x, e.z, p.x, p.z);
      if (perp < 0.92) return true;
    }
    return false;
  }

  _selectPrimaryTarget() {
    const alive = this._aliveEnemies();
    if (alive.length === 0) return;

    // Sticky focus: NEVER yank the player's aim away mid-duel or mid-swing!
    // Only auto-acquire a new target when the current target has been felled.
    if (!this.enemy || this.enemy.state === 'defeated' || !alive.includes(this.enemy)) {
      let best = alive[0];
      let bestD = this._distTo(best);
      for (let i = 1; i < alive.length; i++) {
        const d = this._distTo(alive[i]);
        if (d < bestD) { best = alive[i]; bestD = d; }
      }
      this.enemy = best;
      this.targetSwitchTimer = 0.45;
    }
  }

  // Intentional "waist twist" triggered by tapping the lower footwork zone (or Tab/Q/E)
  playerPivot() {
    if (!this.active || this.finished || this.paused) return false;
    const others = this._aliveEnemies().filter((e) => e !== this.enemy);
    if (others.length === 0) return false;

    // Prefer an actively winding-up rival if there are multiple; otherwise pick closest partner
    let next = others.find((e) => e.state === 'windup' || e.state === 'strike') || others[0];
    if (others.length > 1 && next === others[0]) {
      let bestD = this._distTo(next);
      for (let i = 1; i < others.length; i++) {
        const d = this._distTo(others[i]);
        if (d < bestD) { next = others[i]; bestD = d; }
      }
    }

    this.enemy = next;
    this.pivotTimer = 0.28;
    this.targetSwitchTimer = 0;
    this.distance = this._distTo(this.enemy);
    this.cb.onPivot?.(next);
    return true;
  }

  _setupWave(waveNum, isInitial = false) {
    this.wave = waveNum;
    this.waveDef = getWaveDefinition(waveNum);
    this.projectiles = [];
    this.waitingLine = [];
    this.enemies = [];
    this.nextWarriorTimer = 0;
    this.attackCooldownGlobal = 0;
    this.kunaiTimer = this.waveDef.kunaiInterval > 0 ? this.waveDef.kunaiInterval * 0.72 : 0;

    const squad = this.waveDef.squad;
    const activeCount = Math.min(squad.length, this._desiredActiveCount());

    // Direction away from player across the courtyard center so new waves approach from across the ring
    let awayX = -this.player.x;
    let awayZ = -this.player.z;
    const awayLen = Math.hypot(awayX, awayZ);
    if (awayLen < 0.25) {
      awayX = 0;
      awayZ = -1;
    } else {
      awayX /= awayLen;
      awayZ /= awayLen;
    }
    const baseAngle = Math.atan2(awayZ, awayX);

    if (activeCount === 1) {
      const ex = isInitial ? 0 : Math.cos(baseAngle) * 3.8;
      const ez = isInitial ? -2.0 : Math.sin(baseAngle) * 3.8;
      const first = this._createEnemy(ex, ez, squad[0] || 'ronin', this.waveDef.boss || null, 1, false);
      this.enemies.push(first);
    } else {
      // Spawn duo side-by-side in a clean V-formation so both are immediately visible & non-overlapping!
      const offsets = [-0.48, 0.48];
      const spawnR = isInitial ? 2.6 : 3.9;
      for (let i = 0; i < activeCount; i++) {
        const a = baseAngle + offsets[i];
        const ex = isInitial ? Math.sin(offsets[i]) * 2.1 : Math.cos(a) * spawnR;
        const ez = isInitial ? -2.1 : Math.sin(a) * spawnR;
        const e = this._createEnemy(ex, ez, squad[i] || 'ronin', null, i === 0 ? -1 : 1, true);
        // Stagger initial attack timers slightly so they open in a crisp 1-2 rhythm
        e.stateTimer += i * 0.65;
        e.stateDur = e.stateTimer;
        this.enemies.push(e);
      }
    }
    this.enemy = this.enemies[0];

    // Array remaining warriors in this wave along the courtyard perimeter
    const rest = squad.slice(activeCount);
    const spread = this.waveDef.flankSpread || 1.3;
    for (let i = 0; i < rest.length; i++) {
      const t = rest.length === 1 ? 0 : (i / (rest.length - 1)) - 0.5;
      const a = baseAngle + t * spread;
      const r = isInitial ? 5.2 : (5.3 + Math.abs(t) * 0.85);
      const archetype = rest[i];
      const arch = this._getArch(archetype);
      this.waitingLine.push({
        x: Math.cos(a) * r,
        z: Math.sin(a) * r,
        archetype,
        stance: arch.defaultStance
      });
    }

    if (!isInitial) {
      this.targetSwitchTimer = 0.95;
      this.cb.onNextWarrior?.(this.enemy.archetype, this.enemy);
      this.cb.onWaveStart?.(this.wave, this.waveDef);
    }
  }

  continueEndless() {
    this.endlessMode = true;
    this.paused = false;
    this.waveBreakTimer = 0.35;
  }

  _createEnemy(x, z, archetype = 'ronin', bossSpec = null, flankSide = 1, isDuo = false) {
    const arch = this._getArch(archetype);
    const maxVitals = bossSpec ? bossSpec.vitals : 1;
    const e = {
      id: this._enemySeq++,
      x,
      z,
      vx: 0,
      vz: 0,
      wounds: 0,
      archetype,
      isBoss: Boolean(bossSpec),
      isDuo: Boolean(isDuo),
      bossId: bossSpec ? bossSpec.id : null,
      bossKanji: bossSpec ? bossSpec.kanji : null,
      maxVitals,
      vitals: maxVitals,
      bossPhase: 1,
      stance: arch.defaultStance,
      state: 'idle',
      stateTimer: (bossSpec ? 1.35 : 1.10) + (arch.idlePauseAdd || 0),
      stateDur: (bossSpec ? 1.35 : 1.10) + (arch.idlePauseAdd || 0),
      stateT: 0,
      currentAttack: null,
      lastAttackAngle: null,
      attackResolved: false,
      comboLeft: 0,
      flankSide: flankSide || (Math.random() < 0.5 ? -1 : 1),
      strafeDir: flankSide || (Math.random() < 0.5 ? -1 : 1),
      strafeTimer: 1.15,
      feinted: false,
      deflectAngle: 0,
      deflectRiposte: false,
      deflectStreak: 0,
      isRiposteAttack: false,
      lastPlayerAngle: null,
      recentPlayerAngles: [],
      repeatCount: 0,
      _trace: null
    };
    if (this.runTrace) {
      e._trace = {
        isBoss: Boolean(bossSpec),
        isDuo: Boolean(isDuo),
        duoSlot: flankSide >= 0 ? 1 : 0,
        archetype,
        points: [{ x, z }]
      };
      this.runTrace.enemyPaths.push(e._trace);
    }
    return e;
  }

  _spawnActiveEnemy(x, z, archetype = 'ronin', bossSpec = null) {
    const e = this._createEnemy(x, z, archetype, bossSpec, Math.random() < 0.5 ? -1 : 1);
    this.enemies = [e];
    this.enemy = e;
    return e;
  }

  start() {
    this.active = true;
    this.finished = false;
    this.paused = false;
    this.cb.onWaveStart?.(this.wave, this.waveDef);
  }

  _screenToTip(x, y) {
    const w = window.innerWidth || 390;
    const h = (window.innerHeight || 844) * 0.78; // blade zone height
    const nx = Math.max(-1, Math.min(1, ((x / w) - 0.5) * 2.1));
    const ny = Math.max(-1, Math.min(1, (0.5 - (y / h)) * 2.1));
    return { x: nx, y: ny };
  }

  playerSlash(stroke) {
    if (!this.active || this.finished || this.paused) return;
    const p = this.player;
    // Buffer swipes made during late follow-through instead of silently dropping mobile touches!
    if ((p.action === 'slash' && p.actionT < 0.80) ||
        (p.action === 'thrust' && p.actionT < 0.78) ||
        (p.action === 'parryRecoil' && p.actionT < 0.74)) {
      if (p.actionT >= 0.42) {
        p.queuedSlash = stroke;
      }
      return;
    }

    p.queuedSlash = null;
    p.queuedThrust = null;
    const bs = this._bladeStats();
    const emptyLungs = p.stamina < 10;
    const exhaustion = Math.max(0, 1 - p.stamina / 48);
    const bloodLoss = Math.max(0, 1 - p.maxStamina / 100);
    const strain = Math.min(1, exhaustion * 0.72 + bloodLoss * 0.55);

    const startTip = this._screenToTip(stroke.x0, stroke.y0);
    const endTip = this._screenToTip(stroke.x1, stroke.y1);
    const chamberDist = Math.hypot(startTip.x - p.tip.x, startTip.y - p.tip.y);
    const cutDist = Math.max(0.35, Math.hypot(endTip.x - startTip.x, endTip.y - startTip.y));

    const chamberMult = bs.chamberMult * (this._hasPassive('glass_edge') ? 0.78 : 1.0);
    const cleaveMult = this._hasPassive('glass_edge') ? 0.76 : 1.0;
    const emptyDrag = emptyLungs ? 1.26 : 1.0;

    // Real travel time: Mushin zeroes out chamber time right after a clean parry!
    let chamberTime;
    if (p.build.mushinReady) {
      chamberTime = 0.015;
      p.build.mushinReady = false;
    } else {
      chamberTime = Math.min(0.30, (0.04 + chamberDist * 0.11) * chamberMult) * (1 + strain * 0.45) * emptyDrag;
    }
    const cleaveTime = Math.max(0.18, Math.min(0.42, (0.34 - stroke.power * 0.05 + cutDist * 0.04) * cleaveMult)) * (1 + strain * 0.42) * emptyDrag;

    const costMult = bs.staminaCostMult;
    const cost = (11 + stroke.power * 15 + chamberDist * 5.5) * costMult;
    p.stamina = Math.max(0, p.stamina - cost);
    p.exhaustedSwing = emptyLungs;
    // Tiredness (fatigue) builds separately from blood loss when swinging hard or on empty lungs
    if (stroke.power > 0.78 || emptyLungs) {
      this._addFatigue((emptyLungs ? 1.8 : 0.9 + (stroke.power - 0.78) * 1.1) * bs.staminaCostMult);
    }
    // Only the cursed Muramasa bleeds your maxStamina on swings (normal swings only spend breath!)
    if (bs.selfBleedOnSwing > 0) {
      p.maxStamina = Math.max(8, p.maxStamina - bs.selfBleedOnSwing);
      p.stamina = Math.min(p.stamina, this._breathCap());
    }
    p.staminaRegenDelay = 0.85 + bloodLoss * 0.35 + (emptyLungs ? 0.25 : 0);

    p.action = 'slash';
    p.actionT = 0;
    p.actionDur = chamberTime + cleaveTime;
    p.chamberFrac = Math.max(0.10, Math.min(0.45, chamberTime / p.actionDur));
    p.slashFrom = { x: p.tip.x, y: p.tip.y };
    p.slashStart = startTip;
    p.slashEnd = endTip;
    p.slashAngle = stroke.angle;
    p.slashPower = (stroke.power + p.lungeBoost * 0.45) * (1 - strain * 0.48);
    p.slashCurvature = stroke.curvature || 0;
    // Swallow Reversal (Tsubame-Gaeshi): swiping back right after an enemy blocks your cut breaks their guard!
    if (this._hasPassive('swallow_reversal') && p.swallowTimer > 0 && Math.cos(stroke.angle - p.swallowAngle) < -0.25) {
      p.isSwallowCut = true;
      p.swallowTimer = 0;
    } else {
      p.isSwallowCut = false;
    }
    p.pendingStroke = { ...stroke, power: stroke.power * (1 - strain * 0.46) };
    p.slashGeom = {
      type: 'polyline',
      x0: stroke.x0,
      y0: stroke.y0,
      x1: stroke.x1,
      y1: stroke.y1,
      points: stroke.points
    };
    p.slashResolved = false;

    this.cb.onPlayerSwing?.(p.slashPower);
  }

  playerThrust(pos = null) {
    if (!this.active || this.finished || this.paused) return;
    const p = this.player;
    if ((p.action === 'slash' && p.actionT < 0.80) ||
        (p.action === 'thrust' && p.actionT < 0.72) ||
        (p.action === 'parryRecoil' && p.actionT < 0.70)) {
      if (p.actionT >= 0.42) {
        p.queuedThrust = pos || { x: window.innerWidth * 0.5, y: window.innerHeight * 0.42 };
      }
      return;
    }

    p.queuedThrust = null;
    p.queuedSlash = null;
    const bs = this._bladeStats();
    const emptyLungs = p.stamina < 10;
    const exhaustion = Math.max(0, 1 - p.stamina / 48);
    const bloodLoss = Math.max(0, 1 - p.maxStamina / 100);
    const strain = Math.min(1, exhaustion * 0.65 + bloodLoss * 0.45);

    p.stamina = Math.max(0, p.stamina - 16 * bs.staminaCostMult);
    p.exhaustedSwing = emptyLungs;
    if (emptyLungs) {
      this._addFatigue(1.4 * bs.staminaCostMult);
    }
    if (bs.selfBleedOnSwing > 0) {
      p.maxStamina = Math.max(8, p.maxStamina - bs.selfBleedOnSwing);
      p.stamina = Math.min(p.stamina, this._breathCap());
    }
    p.staminaRegenDelay = 0.86 + bloodLoss * 0.30 + (emptyLungs ? 0.24 : 0);

    // Straight Tsuki thrust: razor-fast punish & riposte finisher (not a blind windup interrupt!)
    const targetOpen = Boolean(
      p.counterWindow > 0 ||
      (this.enemy && (this.enemy.state === 'parried' || this.enemy.state === 'stagger' || this.enemy.state === 'recover'))
    );
    p.action = 'thrust';
    p.actionT = 0;
    p.actionDur = (0.25 + strain * 0.14) * (this._hasPassive('glass_edge') ? 0.78 : 1.0) * (emptyLungs ? 1.26 : 1.0);
    p.slashAngle = Math.PI * 0.5;
    p.slashPower = (1.05 + p.lungeBoost * 0.4) * (1 - strain * 0.38);
    p.pendingStroke = null;
    p.slashGeom = pos
      ? { type: 'point', x: pos.x, y: pos.y }
      : { type: 'point', x: window.innerWidth * 0.5, y: window.innerHeight * 0.42 };
    p.slashResolved = false;

    const lungeImpulse = targetOpen ? 1.65 : 1.05;
    this._impulsePlayerForward(lungeImpulse * (1 - strain * 0.35));
    this.cb.onPlayerSwing?.(p.slashPower);
  }

  playerDash(strafeDir, forwardDir) {
    if (!this.active || this.finished || this.paused) return;
    const p = this.player;
    const dashCost = 15;
    if (p.dashCooldown > 0 || p.stamina < Math.min(8, dashCost)) return;

    p.stamina = Math.max(0, p.stamina - dashCost);
    this._addFatigue(1.3);
    p.staminaRegenDelay = Math.max(p.staminaRegenDelay, 0.48);

    let fwdX, fwdZ;
    if (this.xrMode) {
      fwdX = Math.sin(this.xrHeadYaw);
      fwdZ = Math.cos(this.xrHeadYaw);
    } else {
      const toEnemyX = this.enemy.x - p.x;
      const toEnemyZ = this.enemy.z - p.z;
      const dist = Math.max(0.01, Math.hypot(toEnemyX, toEnemyZ));
      fwdX = toEnemyX / dist;
      fwdZ = toEnemyZ / dist;
    }
    const rightX = -fwdZ;
    const rightZ = fwdX;

    const bs = this._bladeStats();
    const speedMult = bs.moveSpeedMult;
    const speed = (forwardDir > 0.3 ? 8.2 : 7.0) * speedMult;
    p.vx = (fwdX * forwardDir + rightX * strafeDir) * speed;
    p.vz = (fwdZ * forwardDir + rightZ * strafeDir) * speed;
    p.dashTimer = 0.2;
    p.dashCooldown = 0.44;
    if (forwardDir > 0.3) {
      p.lungeBoost = 1.0;
    } else {
      p.invuln = Math.max(p.invuln, 0.16);
    }
    this.cb.onDash?.();
  }

  _impulsePlayerForward(impulse) {
    const p = this.player;
    const dx = this.enemy.x - p.x;
    const dz = this.enemy.z - p.z;
    const d = Math.max(0.01, Math.hypot(dx, dz));
    p.vx += (dx / d) * impulse;
    p.vz += (dz / d) * impulse;
  }

  _getPlayerBodyMomentum() {
    const p = this.player;
    const dx = this.enemy.x - p.x;
    const dz = this.enemy.z - p.z;
    const d = Math.max(0.01, Math.hypot(dx, dz));
    const fwdX = dx / d;
    const fwdZ = dz / d;
    const rightX = -fwdZ;
    const rightZ = fwdX;
    return {
      fwd: p.vx * fwdX + p.vz * fwdZ,       // + stepping/charging in, - retreating
      strafe: p.vx * rightX + p.vz * rightZ // lateral circling momentum
    };
  }

  _tryActiveSwipeParry(stroke) {
    const p = this.player;
    // Check whichever active rival is currently swinging at us (prioritizing primary target)
    const candidates = [this.enemy, ...this.enemies.filter((o) => o !== this.enemy)];
    let e = null;
    let atk = null;
    let dist = 99;
    for (const cand of candidates) {
      if (!cand || cand.state === 'defeated') continue;
      const ca = cand.currentAttack;
      if (!ca || cand.attackResolved) continue;
      const cd = this._distTo(cand);
      if (cd > ca.reach + 0.85) continue;
      const inWin =
        (cand.state === 'windup' && cand.stateT >= 0.45) ||
        (cand.state === 'strike' && cand.stateT <= 0.80);
      if (!inWin) continue;
      e = cand;
      atk = ca;
      dist = cd;
      break;
    }
    if (!e || !atk) return false;

    if (atk.minReach && dist < atk.minReach) {
      if (!atk.isThrust || (e.state === 'strike' && (e.strikeStartDist ?? dist) < atk.minReach)) {
        return false;
      }
    }

    // Must cross near either the attacking rival's screen torso OR screen center so fast strafing never drops a valid parry
    const hitEnemy = this._scoreHitZone(p.slashGeom, e, true);
    const hitCenter = this._scoreHitZone(p.slashGeom, null, true);
    if (hitEnemy.norm > 0.44 && hitCenter.norm > 0.40) return false;

    // Parrying an incoming blade naturally turns your body into the clash on steel contact!
    if (this.enemy !== e) {
      this.enemy = e;
      this.pivotTimer = 0.28;
      this.targetSwitchTimer = 0;
    }

    const curv = Math.abs(stroke.curvature || 0);
    const isCurvedRedirect = curv >= 0.45; // e.g., right -> down -> up hooking/scooping the blade

    let cross, oppose, dot;
    if (atk.isThrust) {
      // Thrust travels into the screen: must beat it cleanly sideways (horizontal/diagonal across center)
      cross = Math.abs(Math.cos(stroke.angle));
      oppose = 0;
      dot = 0;
      if (cross < 0.55 && !isCurvedRedirect) return false;
    } else {
      const diff = stroke.angle - atk.angle;
      dot = Math.cos(diff);
      cross = Math.abs(Math.sin(diff));
      oppose = Math.max(0, -dot);

      // Swiping in the SAME direction as the incoming blade chases it — fails to parry!
      if (dot > 0.42 && !isCurvedRedirect) return false;
      // Too shallow / oblique to catch steel cleanly
      if (cross < 0.50 && oppose < 0.72 && !isCurvedRedirect) return false;
    }

    // Origin-side check: did our blade approach from the incoming side of their cut or late behind it?
    const w = window.innerWidth;
    const h = window.innerHeight;
    let approachBonus = 1.0;
    if (!atk.isThrust) {
      const ex = Math.cos(atk.angle);
      const ey = Math.sin(atk.angle);
      const refX = (typeof e._screenX === 'number' && e._onScreen !== false) ? e._screenX : w * 0.5;
      const refY = (typeof e._screenY === 'number' && e._onScreen !== false) ? e._screenY : h * 0.42;
      // Vector from enemy cut origin toward rival center vs where our stroke started
      const startRelX = (stroke.x0 - refX) / Math.min(w, h);
      const startRelY = (stroke.y0 - refY) / Math.min(w, h);
      const alongEnemy = startRelX * ex + startRelY * ey;
      // Starting on the incoming half (alongEnemy < 0.15) intercepts earlier with stronger leverage
      approachBonus = alongEnemy < 0.15 ? 1.08 : 0.84;
    }

    // Factor in real character body momentum (stepping in vs retreating vs circling)
    const body = this._getPlayerBodyMomentum();
    const fwdMomentum = Math.max(-0.32, Math.min(0.42, body.fwd * 0.095)) + p.lungeBoost * 0.25;
    const strafeBonus = Math.min(0.16, Math.abs(body.strafe) * 0.04);

    // Curved redirection (e.g., right -> down -> up) or clean perpendicular cross-parry redirects heavy steel
    // off-line instead of absorbing its full mass head-on (real uke-nagashi against Odachi!).
    const bs = this._bladeStats();
    const curveLeverage = isCurvedRedirect ? 0.30 : 0;
    const angleLeverage = cross * 0.42 + oppose * 0.18;

    const rawWeight = atk.weight || 1.0;
    const cleanRedirect = isCurvedRedirect || cross >= 0.72;
    const effectiveWeight = (rawWeight > 1.25 && cleanRedirect)
      ? 1.0 + (rawWeight - 1.0) * 0.12
      : rawWeight;

    const playerMomentum = (stroke.power * (0.68 + angleLeverage) + fwdMomentum + curveLeverage) * approachBonus * bs.parryLeverage;
    const enemyMomentum = effectiveWeight * (e.state === 'strike' ? 1.12 : 0.94);
    const clashRatio = playerMomentum / enemyMomentum;

    const sharpTiming =
      (e.state === 'windup' && e.stateT >= 0.66) ||
      (e.state === 'strike' && e.stateT <= 0.62);

    // 1. TRUE STAGGER PARRY: clean perpendicular angle, curved redirect, OR strong head-on beat + sharp timing
    if ((cross >= 0.70 || isCurvedRedirect || (oppose >= 0.82 && clashRatio >= 1.08)) && clashRatio >= 0.90 && sharpTiming) {
      this._triggerPerfectParry(e);
      return true;
    }

    // 2. FORCED SIDE GLANCE: oblique angle, lighter momentum, or slightly off timing — blade skids safely aside, NO stagger!
    if (cross >= 0.50 || isCurvedRedirect || (clashRatio + strafeBonus) >= 0.66) {
      this._triggerSideGlance(e);
      return true;
    }

    // 3. HEAVY PUSHBACK: head-on clash while overpowered (e.g. retreating / slow swipe into Shomen)
    this._triggerHeavyPushback(e);
    return true;
  }

  _triggerSideGlance(target = this.enemy, clashPoint = null) {
    const p = this.player;
    const e = target || this.enemy;
    const bs = this._bladeStats();

    e.attackResolved = true;
    e.state = 'recover';
    e.stateDur = bs.parryKnockback ? 0.42 : 0.24;
    e.stateTimer = e.stateDur;
    e.stateT = 0;
    this.attackCooldownGlobal = Math.max(this.attackCooldownGlobal, 0.36);

    if (bs.parryKnockback) {
      const dx = e.x - p.x;
      const dz = e.z - p.z;
      const d = Math.hypot(dx, dz) || 1;
      e.vx = (dx / d) * 3.8;
      e.vz = (dz / d) * 3.8;
    }

    if (bs.zeroParryRecoil || this.xrMode) {
      p.action = 'idle';
      p.actionT = 0;
    } else {
      p.action = 'parryRecoil';
      p.actionT = 0;
      p.actionDur = 0.15;
    }
    p.stamina = Math.min(this._breathCap(), p.stamina + 5);

    this.stats.parries += 1;
    this.hitStop = 0.036;
    this.cameraShake = 0.34;
    this.cb.onParry?.('glance', clashPoint);
    this.cb.onCallout?.('流し', 'subtle');
  }

  _triggerHeavyPushback(target = this.enemy, clashPoint = null) {
    const p = this.player;
    const e = target || this.enemy;
    const bs = this._bladeStats();

    e.attackResolved = true;
    e.state = 'recover';
    e.stateDur = bs.parryKnockback ? 0.36 : 0.18;
    e.stateTimer = e.stateDur;
    e.stateT = 0;
    this.attackCooldownGlobal = Math.max(this.attackCooldownGlobal, 0.42);

    if (bs.parryKnockback) {
      const dx = e.x - p.x;
      const dz = e.z - p.z;
      const d = Math.hypot(dx, dz) || 1;
      e.vx = (dx / d) * 3.4;
      e.vz = (dz / d) * 3.4;
    }

    // Shove player back a step from the heavy steel clash (resisted by Iron Tsuba, or skipped in VR comfort)
    if (!this._hasPassive('iron_tsuba') && !this.xrMode) {
      this._impulsePlayerForward(-2.8);
    }
    if (bs.zeroParryRecoil || this.xrMode) {
      p.action = 'idle';
      p.actionT = 0;
    } else {
      p.action = 'parryRecoil';
      p.actionT = 0;
      p.actionDur = 0.22;
    }

    this.hitStop = 0.05;
    this.cameraShake = 0.62;
    this.cb.onParry?.('heavy', clashPoint);
    this.cb.onCallout?.('鍔迫', 'red');
  }

  _triggerPerfectParry(target = this.enemy, clashPoint = null) {
    const p = this.player;
    const e = target || this.enemy;
    const bs = this._bladeStats();

    const wasHeavy = (e.currentAttack?.weight || 1.0) >= 1.5;
    const kuzushiBonus = this._hasPassive('kuzushi') ? 0.48 : 0;
    const bladeStaggerBonus = bs.parryStaggerBonus || 0;
    const extraStagger = kuzushiBonus + bladeStaggerBonus;

    e.attackResolved = true;
    e.state = 'parried';
    e.stateDur = (wasHeavy ? 0.76 : 0.60) + extraStagger;
    e.stateTimer = e.stateDur;
    e.stateT = 0;
    e.comboLeft = 0;
    e.parryDir = Math.cos(p.slashAngle) >= 0 ? -1 : 1;
    this.attackCooldownGlobal = Math.max(this.attackCooldownGlobal, 0.50);

    // Bokken knocks parried rivals back with heavy oak force; steel redirection pulls heavy Odachi into counter range!
    if (bs.parryKnockback) {
      const dx = e.x - p.x;
      const dz = e.z - p.z;
      const d = Math.hypot(dx, dz) || 1;
      const knock = d < 2.25 ? 3.8 : 1.8;
      e.vx = (dx / d) * knock;
      e.vz = (dz / d) * knock;
    } else if (wasHeavy) {
      const dx = p.x - e.x;
      const dz = p.z - e.z;
      const d = Math.hypot(dx, dz) || 1;
      if (d > 1.95) {
        e.vx = (dx / d) * 2.1;
        e.vz = (dz / d) * 2.1;
      }
      if (!this.xrMode && d > 2.35) {
        this._impulsePlayerForward(1.35);
      }
    }

    if (bs.zeroParryRecoil || this.xrMode) {
      p.action = 'idle';
      p.actionT = 0;
    } else {
      p.action = 'parryRecoil';
      p.actionT = 0;
      p.actionDur = 0.14;
    }
    p.counterWindow = (wasHeavy ? 0.80 : 0.66) + extraStagger;
    // Mushin (No-Mind): zero chamber time on next counter-cut + extra breath recovery
    const hasMushin = this._hasPassive('mushin');
    if (hasMushin) {
      p.build.mushinReady = true;
    }
    p.stamina = Math.min(this._breathCap(), p.stamina + (hasMushin ? 18 : 10));

    this.stats.parries += 1;
    this.hitStop = 0.058;
    this.cameraShake = 0.56;
    this.parryZoom = 0.9;
    if (this.runTrace) {
      this.runTrace.parries.push({ x: (p.x + e.x) * 0.5, z: (p.z + e.z) * 0.5, quality: 'perfect' });
    }

    this.cb.onParry?.('perfect', clashPoint);
    this.cb.onCallout?.('見切り', 'gold');
  }

  // --- WebXR 6DoF Physical Blade Entry Points ---
  xrDeflectKunai(pr) {
    if (!pr || pr.deflected || this.finished) return false;
    const p = this.player;
    const side = Math.random() < 0.5 ? 1 : -1;
    const speed = Math.hypot(pr.vx, pr.vz) || 9;
    const nx = pr.vx / speed;
    const nz = pr.vz / speed;
    pr.vx = (-nx * 0.55 - nz * side * 0.85) * speed * 1.15;
    pr.vz = (-nz * 0.55 + nx * side * 0.85) * speed * 1.15;
    pr.vy = 2.6;
    pr.deflected = true;
    pr.life = 0.48;

    const kunaiBreath = this._hasPassive('iron_tsuba') ? 10 : 4;
    p.stamina = Math.min(this._breathCap(), p.stamina + kunaiBreath);
    this.stats.parries += 1;
    this.hitStop = 0.024;
    this.cb.onKunaiDeflect?.(pr.x, pr.y, pr.z);
    this.cb.onCallout?.('弾', 'gold');
    return true;
  }

  xrBladeParry(target, { angle = 0, power = 1.0, clashPoint = null } = {}) {
    if (!this.active || this.finished || this.paused || !target || target.state === 'defeated') return false;
    const atk = target.currentAttack;
    if (!atk || target.attackResolved) return false;

    const p = this.player;
    p.slashAngle = angle;

    let cross, oppose, dot;
    if (atk.isThrust) {
      cross = Math.abs(Math.cos(angle));
      oppose = 0;
      dot = 0;
      if (cross < 0.40) return false;
    } else {
      const diff = angle - atk.angle;
      dot = Math.cos(diff);
      cross = Math.abs(Math.sin(diff));
      oppose = Math.max(0, -dot);
      if (dot > 0.55) return false;
      if (cross < 0.40 && oppose < 0.60) return false;
    }

    const bs = this._bladeStats();
    const body = this._getPlayerBodyMomentum();
    const fwdMomentum = Math.max(-0.25, Math.min(0.40, body.fwd * 0.09)) + p.lungeBoost * 0.25;
    const rawWeight = atk.weight || 1.0;
    const effectiveWeight = (rawWeight > 1.25 && cross >= 0.62)
      ? 1.0 + (rawWeight - 1.0) * 0.15
      : rawWeight;
    const playerMomentum = (power * (0.76 + cross * 0.38 + oppose * 0.16) + fwdMomentum) * bs.parryLeverage;
    const enemyMomentum = effectiveWeight * (target.state === 'strike' ? 1.08 : 0.92);
    const clashRatio = playerMomentum / enemyMomentum;

    const sharpTiming =
      (target.state === 'windup' && target.stateT >= 0.55) ||
      (target.state === 'strike' && target.stateT <= 0.72);

    if ((cross >= 0.58 || (oppose >= 0.75 && clashRatio >= 1.0)) && clashRatio >= 0.82 && sharpTiming) {
      this._triggerPerfectParry(target, clashPoint);
      return true;
    }
    if (cross >= 0.42 || clashRatio >= 0.62) {
      this._triggerSideGlance(target, clashPoint);
      return true;
    }
    this._triggerHeavyPushback(target, clashPoint);
    return true;
  }

  xrBladeHit(target, { slashAngle = 0, power = 1.0, isThrust = false, zone = 'vital', hitPoint = null } = {}) {
    if (!this.active || this.finished || this.paused || !target || target.state === 'defeated') return;
    const p = this.player;
    const bs = this._bladeStats();
    const emptyLungs = p.stamina < 10;
    const costMult = bs.staminaCostMult;
    const cost = (8 + power * 8.5) * costMult;
    p.stamina = Math.max(0, p.stamina - cost);
    p.exhaustedSwing = emptyLungs;
    if (emptyLungs) this._addFatigue(1.2 * bs.staminaCostMult);
    if (bs.selfBleedOnSwing > 0) {
      p.maxStamina = Math.max(8, p.maxStamina - bs.selfBleedOnSwing);
      p.stamina = Math.min(p.stamina, this._breathCap());
    }
    p.staminaRegenDelay = 0.62;
    p.slashAngle = slashAngle;
    p.slashPower = power;
    p.slashCurvature = 0;
    if (!isThrust && this._hasPassive('swallow_reversal') && p.swallowTimer > 0 && Math.cos(slashAngle - p.swallowAngle) < -0.25) {
      p.isSwallowCut = true;
      p.swallowTimer = 0;
    } else {
      p.isSwallowCut = false;
    }

    const prevAction = p.action;
    p.action = isThrust ? 'thrust' : 'slash';
    const dist = this._distTo(target);
    const effectiveReach = (isThrust ? bs.thrustReach : bs.reach) + 0.35;
    const outcome = this._resolveHitAgainstTarget(target, zone, dist, effectiveReach, hitPoint);
    if (p.action === 'slash' || p.action === 'thrust') {
      p.action = prevAction === 'parryRecoil' ? 'idle' : prevAction;
    }
    return outcome;
  }

  update(dt, input) {
    if (!this.active) return;

    this.cameraShake = Math.max(0, this.cameraShake - dt * 4.5);
    this.parryZoom = Math.max(0, this.parryZoom - dt * 5.0);
    this.targetSwitchTimer = Math.max(0, this.targetSwitchTimer - dt);
    this.pivotTimer = Math.max(0, this.pivotTimer - dt);
    this.attackCooldownGlobal = Math.max(0, this.attackCooldownGlobal - dt);

    if (this.paused) return;

    if (this.hitStop > 0) {
      this.hitStop -= dt;
      return;
    }

    if (!this.finished) {
      this.elapsed += dt;
    } else if (this.player.hp <= 0) {
      this.deathElapsed += dt;
      this.deathT = Math.min(1, this.deathElapsed / 1.0);
      this.spiritT = Math.max(0, Math.min(1, (this.deathElapsed - 1.15) / 2.8));
    }

    if (this.waveBreakTimer > 0 && !this.finished) {
      this.waveBreakTimer -= dt;
      if (this.waveBreakTimer <= 0) {
        this._setupWave(this.wave + 1, false);
      }
    }

    if (this.nextWarriorTimer > 0 && !this.finished) {
      this.nextWarriorTimer -= dt;
      if (this.nextWarriorTimer <= 0 && this.waitingLine.length > 0) {
        let bestIdx = 0;
        let bestDist = Infinity;
        for (let i = 0; i < this.waitingLine.length; i++) {
          const w = this.waitingLine[i];
          const d = Math.hypot(w.x - this.player.x, w.z - this.player.z);
          if (d < bestDist) {
            bestDist = d;
            bestIdx = i;
          }
        }
        const next = this.waitingLine.splice(bestIdx, 1)[0];
        // Prune defeated slots before adding the stepping-in warrior
        const alive = this._aliveEnemies();
        const usedSide = alive.length > 0 ? (alive[0].flankSide || 1) : 1;
        const isDuoWave = this._desiredActiveCount() > 1;
        const spawned = this._createEnemy(next.x, next.z, next.archetype, null, -usedSide, isDuoWave);
        this.enemies = [...alive, spawned];
        if (alive.length === 0) {
          this.enemy = spawned;
          this.targetSwitchTimer = 0.85;
        }
        // If we still need another fighter for duo mode, queue the next step-in
        if (this.waitingLine.length > 0 && this.enemies.length < this._desiredActiveCount()) {
          this.nextWarriorTimer = this.waveDef?.stepInDelay || 0.45;
        }
        this.cb.onNextWarrior?.(spawned.archetype, spawned);
      }
    }

    const p = this.player;
    p.guardActive = input.guardActive && (p.action === 'idle' || p.actionT >= 0.72);
    if (p.guardActive && p.action !== 'idle') {
      p.action = 'idle';
      p.actionT = 0;
    }
    p.guardBladeAngle = input.guardAngle;
    p.guardOffsetX = input.guardOffsetX;
    p.guardOffsetY = input.guardOffsetY;
    p.guardStartTime = input.guardStartTime;

    this._updatePlayerMovement(dt, input.getMoveVector());
    this._updatePlayerAction(dt);
    for (const e of this.enemies) {
      this._updateEnemy(e, dt);
    }
    this._updateProjectiles(dt);
    this._resolveArenaConstraints();
    this._selectPrimaryTarget();

    this.distance = this._distTo(this.enemy);

    // Lightweight movement telemetry for the end-of-run Sumi-e Scroll export
    if (!this.finished && this.runTrace) {
      this._traceSampleTimer += dt;
      if (this._traceSampleTimer >= 0.075) {
        this._traceSampleTimer = 0;
        const pp = this.runTrace.playerPath;
        const lastP = pp[pp.length - 1];
        if (!lastP || Math.hypot(p.x - lastP.x, p.z - lastP.z) >= 0.16) {
          pp.push({ x: p.x, z: p.z, dash: p.dashTimer > 0 });
        }
        for (const e of this.enemies) {
          if (!e || e.state === 'defeated' || !e._trace) continue;
          const ep = e._trace.points;
          const lastE = ep[ep.length - 1];
          if (!lastE || Math.hypot(e.x - lastE.x, e.z - lastE.z) >= 0.18) {
            ep.push({ x: e.x, z: e.z });
          }
        }
      }
    }
  }

  _updateProjectiles(dt) {
    const p = this.player;
    const e = this.enemy;

    // Periodic back-line kunai throws in Waves 6+ (only while another warrior waits on the rim & duel is active)
    if (!this.finished && this.waveDef && this.waveDef.kunaiInterval > 0 &&
        this.waitingLine.length > 0 && this._aliveEnemies().length > 0 && !e.isBoss && this.waveBreakTimer <= 0) {
      this.kunaiTimer -= dt;
      if (this.kunaiTimer <= 0) {
        this.kunaiTimer = this.waveDef.kunaiInterval * (0.85 + Math.random() * 0.3);
        const candidates = this.waitingLine.filter((w) => Math.hypot(w.x - p.x, w.z - p.z) > 3.2);
        const thrower = candidates.length > 0
          ? candidates[Math.floor(Math.random() * candidates.length)]
          : this.waitingLine[0];
        if (thrower) {
          const dx = p.x - thrower.x;
          const dz = p.z - thrower.z;
          const len = Math.max(0.01, Math.hypot(dx, dz));
          const speed = 8.4 + Math.min(2.2, (this.wave - 6) * 0.28);
          const proj = {
            id: this._projSeq++,
            x: thrower.x + (dx / len) * 0.45,
            y: 1.38,
            z: thrower.z + (dz / len) * 0.45,
            vx: (dx / len) * speed,
            vz: (dz / len) * speed,
            vy: 0,
            spin: 0,
            life: 2.8,
            deflected: false
          };
          this.projectiles.push(proj);
          this.cb.onKunaiThrow?.(proj);
        }
      }
    }

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.life -= dt;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      pr.z += pr.vz * dt;
      pr.spin += dt * (pr.deflected ? 28 : 16);

      if (pr.life <= 0 || pr.y < 0.05) {
        this.projectiles.splice(i, 1);
        continue;
      }

      if (pr.deflected || this.finished) continue;

      const d = Math.hypot(pr.x - p.x, pr.z - p.z);
      const slashing = p.action === 'slash' && p.actionT >= 0.06 && p.actionT <= 0.88;
      if (d < 2.35 && (p.guardActive || slashing)) {
        // Deflect the kunai cleanly out of the air!
        const side = Math.random() < 0.5 ? 1 : -1;
        const speed = Math.hypot(pr.vx, pr.vz) || 9;
        const nx = pr.vx / speed;
        const nz = pr.vz / speed;
        pr.vx = (-nx * 0.55 - nz * side * 0.85) * speed * 1.15;
        pr.vz = (-nz * 0.55 + nx * side * 0.85) * speed * 1.15;
        pr.vy = 2.6;
        pr.deflected = true;
        pr.life = 0.48;

        const kunaiBreath = this._hasPassive('iron_tsuba') ? 10 : 4;
        p.stamina = Math.min(this._breathCap(), p.stamina + kunaiBreath);
        this.stats.parries += 1;
        this.hitStop = 0.026;
        this.cameraShake = 0.24;
        this.cb.onKunaiDeflect?.(pr.x, pr.y, pr.z);
        this.cb.onCallout?.('弾', 'gold');
        continue;
      }

      if (d < 0.52) {
        if (p.invuln <= 0) {
          const hitLen = Math.hypot(pr.vx, pr.vz) || 1;
          this._applyPlayerDamage(12, pr.vx / hitLen, pr.vz / hitLen, Math.atan2(pr.vz, pr.vx));
          this.projectiles.splice(i, 1);
        }
      }
    }
  }

  _updatePlayerMovement(dt, mv) {
    const p = this.player;
    p.dashCooldown = Math.max(0, p.dashCooldown - dt);
    p.invuln = Math.max(0, p.invuln - dt);
    p.counterWindow = Math.max(0, p.counterWindow - dt);
    p.swallowTimer = Math.max(0, (p.swallowTimer || 0) - dt);
    p.staminaRegenDelay = Math.max(0, p.staminaRegenDelay - dt);

    // Slow, earned stamina recovery when you stop swinging and create space
    if (!this.finished && p.staminaRegenDelay <= 0 && p.action === 'idle') {
      const moving = Math.hypot(mv.x, mv.y) > 0.25;
      const baseRegen = p.guardActive ? 6.0 : moving ? 13.5 : 18.5;
      // Recovery slows further as you accumulate kills and blood loss
      const longFightDrag = Math.max(0.62, 1 - this.kills * 0.02);
      p.stamina = Math.min(this._breathCap(), p.stamina + dt * baseRegen * longFightDrag);
    }

    if (p.dashTimer > 0) {
      p.dashTimer -= dt;
      p.vx *= Math.pow(0.22, dt);
      p.vz *= Math.pow(0.22, dt);
    } else {
      let fwdX, fwdZ;
      if (this.xrMode) {
        // In WebXR, stick movement follows real headset yaw so 360-degree turning in place works naturally!
        fwdX = Math.sin(this.xrHeadYaw);
        fwdZ = Math.cos(this.xrHeadYaw);
      } else {
        const toEnemyX = this.enemy.x - p.x;
        const toEnemyZ = this.enemy.z - p.z;
        const d = Math.max(0.01, Math.hypot(toEnemyX, toEnemyZ));
        fwdX = toEnemyX / d;
        fwdZ = toEnemyZ / d;
      }
      const rightX = -fwdZ;
      const rightZ = fwdX;

      const bs = this._bladeStats();
      const bloodLoss = Math.max(0, 1 - p.maxStamina / 100);
      const exhaustion = Math.max(0, 1 - p.stamina / 40);
      const speedMult = (p.guardActive ? 0.58 : 1.0) * bs.moveSpeedMult * (1 - bloodLoss * 0.30 - exhaustion * 0.22);
      const tunnelSlow = this._hasPassive('tunnel_gaze') ? 0.75 : 1.0;
      const fwdSpeed = mv.y > 0 ? 3.7 : 2.75 * tunnelSlow;
      const strafeSpeed = 3.0 * tunnelSlow;

      const tvx = (fwdX * mv.y * fwdSpeed + rightX * mv.x * strafeSpeed) * speedMult;
      const tvz = (fwdZ * mv.y * fwdSpeed + rightZ * mv.x * strafeSpeed) * speedMult;
      const accel = Math.min(1, dt * 11);
      p.vx += (tvx - p.vx) * accel;
      p.vz += (tvz - p.vz) * accel;

      if (mv.y > 0.55 && !p.guardActive) {
        p.lungeBoost = Math.min(0.85, p.lungeBoost + dt * 1.4);
      } else {
        p.lungeBoost = Math.max(0, p.lungeBoost - dt * 2.4);
      }
    }

    p.x += p.vx * dt;
    p.z += p.vz * dt;

    // Gravel footstep cadence synced to real stride distance
    const spd = Math.hypot(p.vx, p.vz);
    if (!this.finished && spd > 0.6 && p.dashTimer <= 0) {
      p.stepAccum += spd * dt;
      if (p.stepAccum >= 0.88) {
        p.stepAccum = 0;
        this.cb.onStep?.(Math.min(1.1, spd / 3.2));
      }
    }
    // Blood on blade slowly drips off when pausing between fights
    if (p.bladeBlood > 0 && p.action === 'idle') {
      p.bladeBlood = Math.max(0, p.bladeBlood - dt * 0.035);
    }
  }

  _updatePlayerAction(dt) {
    const p = this.player;
    if (p.action === 'idle') {
      // Brush-like live tip tracking when holding guard; gentle natural rest when idle
      if (p.guardActive) {
        const rate = Math.min(1, dt * 10);
        p.tip.x += (p.guardOffsetX - p.tip.x) * rate;
        p.tip.y += (p.guardOffsetY - p.tip.y) * rate;
      }
      return;
    }

    p.actionT += dt / p.actionDur;

    if (p.action === 'slash') {
      const cf = p.chamberFrac || 0.22;
      // Allow defensive steel interception early once the blade starts moving into the clash plane
      if (!p.slashResolved && p.pendingStroke && p.actionT >= 0.08 && p.actionT <= 0.78) {
        if (this._tryActiveSwipeParry(p.pendingStroke)) {
          p.slashResolved = true;
          return;
        }
      }
      if (p.actionT < cf) {
        // Phase 1: Tip physically moves from current position to the start of the slash
        const u = Math.min(1, p.actionT / cf);
        const ease = 1 - Math.pow(1 - u, 2);
        p.tip.x = p.slashFrom.x + (p.slashStart.x - p.slashFrom.x) * ease;
        p.tip.y = p.slashFrom.y + (p.slashStart.y - p.slashFrom.y) * ease;
      } else {
        // Phase 2: Tip cleaves directly along your painted stroke from slashStart -> slashEnd
        const u = Math.min(1, (p.actionT - cf) / Math.max(0.01, 1 - cf));
        const ease = 1 - Math.pow(1 - u, 2.3);
        p.tip.x = p.slashStart.x + (p.slashEnd.x - p.slashStart.x) * ease;
        p.tip.y = p.slashStart.y + (p.slashEnd.y - p.slashStart.y) * ease;

        // Offensive cut lands as the tip crosses mid-stroke
        if (!p.slashResolved && u >= 0.42) {
          p.slashResolved = true;
          this._resolvePlayerAttackHit();
        }
      }
    } else if (p.action === 'thrust') {
      if (!p.slashResolved && p.actionT >= 0.28) {
        p.slashResolved = true;
        this._resolvePlayerAttackHit();
      }
    }

    // Fire buffered next swipe or tap-thrust cleanly as soon as follow-through clears
    if (p.queuedSlash && p.actionT >= 0.82) {
      const next = p.queuedSlash;
      p.queuedSlash = null;
      p.queuedThrust = null;
      p.action = 'idle';
      p.actionT = 0;
      this.playerSlash(next);
      return;
    }
    if (p.queuedThrust && p.actionT >= 0.76) {
      const next = p.queuedThrust;
      p.queuedThrust = null;
      p.action = 'idle';
      p.actionT = 0;
      this.playerThrust(next);
      return;
    }

    if (p.actionT >= 1) {
      p.action = 'idle';
      p.actionT = 0;
      p.pendingStroke = null;
    }
  }

  // Invisible anatomical hit-zone check against a rival's real projected screen torso
  _scoreHitZone(geom, target = this.enemy, allowOffscreen = false) {
    if (!geom) return { zone: 'vital', norm: 0 };
    const w = window.innerWidth;
    const h = window.innerHeight;
    const minDim = Math.min(w, h);

    if (target && target._onScreen === false && !allowOffscreen) {
      return { zone: 'miss', norm: 99 };
    }

    const useProjected = target && typeof target._screenX === 'number' && typeof target._screenY === 'number' && target._onScreen !== false;
    const rawCx = useProjected ? target._screenX : w * 0.5;
    const rawCy = useProjected ? target._screenY : h * 0.45;
    // Clamp projected center slightly when allowOffscreen (locked target / parry) so momentary edge drift never drops hits
    const cx = allowOffscreen ? Math.max(w * 0.14, Math.min(w * 0.86, rawCx)) : rawCx;
    const cy = allowOffscreen ? Math.max(h * 0.18, Math.min(h * 0.72, rawCy)) : rawCy;
    const dist = target ? this._distTo(target) : this.distance;
    const distScale = Math.max(0.72, Math.min(1.38, 2.15 / Math.max(1.2, dist)));
    const vitalLimit = this._bladeStats().vitalNorm;

    if (geom.type === 'polyline' && geom.points && geom.points.length >= 2) {
      let best = Infinity;
      for (let i = 1; i < geom.points.length; i++) {
        const a = geom.points[i - 1];
        const b = geom.points[i];
        const d = pointToSegmentDist(cx, cy, a.x, a.y, b.x, b.y);
        if (d < best) best = d;
      }
      const norm = best / (minDim * distScale);
      if (norm <= vitalLimit) return { zone: 'vital', norm };
      if (norm <= 0.30) return { zone: 'glance', norm };
      return { zone: 'miss', norm };
    } else if (geom.type === 'segment') {
      const d = pointToSegmentDist(cx, cy, geom.x0, geom.y0, geom.x1, geom.y1);
      const norm = d / (minDim * distScale);
      if (norm <= vitalLimit) return { zone: 'vital', norm };
      if (norm <= 0.30) return { zone: 'glance', norm };
      return { zone: 'miss', norm };
    } else {
      // Point thrust (Tsuki): matches rival torso silhouette cleanly so tapping directly on the enemy lands
      const d = Math.hypot(cx - geom.x, cy - geom.y);
      const norm = d / (minDim * distScale);
      if (norm <= vitalLimit) return { zone: 'vital', norm };
      if (norm <= 0.28) return { zone: 'glance', norm };
      return { zone: 'miss', norm };
    }
  }

  _evaluateHitZone(geom, target = this.enemy, allowOffscreen = false) {
    return this._scoreHitZone(geom, target, allowOffscreen).zone;
  }

  _enemyGuardCovers(p, target = this.enemy) {
    const e = target || this.enemy;
    const dist = this._distTo(e);
    if (p.action === 'thrust') {
      if (e.stance === 'yari') return dist >= 2.05;
      if (e.stance === 'niten') return true;
      if (e.stance === 'iaido') return false;
      // Approaching or chudan/jodan samurai naturally guard the center line against blind taps
      return e.stance === 'chudan' || e.stance === 'jodan';
    }
    const dx = Math.cos(p.slashAngle);
    const dy = Math.sin(p.slashAngle);
    if (e.stance === 'yari') return dist >= 2.05 && Math.abs(dy) < 0.28;
    if (e.stance === 'niten') return Math.abs(dy) < 0.42 || Math.abs(dx) > 0.55;
    if (e.stance === 'iaido') return dy < -0.25;
    if (e.stance === 'jodan') return dy > 0.35;
    if (e.stance === 'hasso') return dx > 0.32;
    if (e.stance === 'waki') return dx < -0.32 || dy < -0.3;
    return Math.abs(dy) < 0.38;
  }

  _resolvePlayerAttackHit() {
    const p = this.player;
    const bs = this._bladeStats();
    const baseReach = p.action === 'thrust' ? bs.thrustReach : bs.reach;
    const lungeMult = this._hasPassive('glass_edge') ? 0.56 : 0.45;
    const effectiveReach = baseReach + p.lungeBoost * lungeMult;

    // Test every alive rival in reach against where your finger actually sliced/tapped on screen!
    const alive = this._aliveEnemies();
    let e = null;
    let zone = 'miss';
    let bestScore = Infinity;
    let dist = 99;
    for (const cand of alive) {
      const cd = this._distTo(cand);
      if (cd > effectiveReach) continue;
      // Locked target stays hittable even during rapid close-range strafing; unfocused partner must be visibly on screen
      const res = this._scoreHitZone(p.slashGeom, cand, cand === this.enemy);
      if (res.zone === 'miss') continue;
      // Slight tie-break preference for current focused target if both scores are equal
      const tieBias = cand === this.enemy ? -0.025 : 0;
      const score = res.norm + tieBias;
      if (score < bestScore) {
        bestScore = score;
        e = cand;
        zone = res.zone;
        dist = cd;
      }
    }
    if (!e || zone === 'miss') return;
    this._resolveHitAgainstTarget(e, zone, dist, effectiveReach, null);
  }

  _resolveHitAgainstTarget(e, zone, dist, effectiveReach, hitPoint = null) {
    const p = this.player;
    const bs = this._bladeStats();
    const diff = this._difficulty();
    const arch = this._getArch(e.archetype);
    const isRepeat = e.lastPlayerAngle !== null && Math.cos(p.slashAngle - e.lastPlayerAngle) > 0.78;
    // Kensei (Sword Saint) remembers your last 2 cut lines and adapts his guard to mirror & intercept repeats!
    const kenseiAdapted = e.bossId === 'kensei' && e.recentPlayerAngles &&
      e.recentPlayerAngles.some((prev) => Math.cos(p.slashAngle - prev) > 0.80);
    e.repeatCount = isRepeat ? e.repeatCount + 1 : 0;
    e.lastPlayerAngle = p.slashAngle;
    if (e.recentPlayerAngles) {
      e.recentPlayerAngles.push(p.slashAngle);
      if (e.recentPlayerAngles.length > 2) e.recentPlayerAngles.shift();
    }

    const exhausted = Boolean(p.exhaustedSwing);
    const isThrust = p.action === 'thrust';
    const isSwallow = Boolean(p.isSwallowCut && !isThrust && !exhausted);
    const isOneCut = Boolean(this._hasPassive('one_cut') && !isThrust && !exhausted);
    p.isSwallowCut = false;
    const thrustIntoAttack = isThrust && (e.state === 'windup' || e.state === 'strike');
    const enemyVulnerable =
      isSwallow ||
      isOneCut ||
      e.state === 'parried' ||
      e.state === 'stagger' ||
      e.state === 'recover' ||
      p.counterWindow > 0 ||
      (!isThrust && !exhausted && e.state === 'strike') ||
      (!isThrust && !exhausted && !e.isRiposteAttack && e.state === 'windup' && e.stateT < 0.36);

    if (!enemyVulnerable) {
      const covered = this._enemyGuardCovers(p, e);
      const closeGuardCutoff = arch.closeGuardDist || (arch.minReach ? arch.minReach + 0.14 : 0);
      const closeDeadZone = closeGuardCutoff > 0 && dist < closeGuardCutoff;
      const isDuoFight = this._aliveEnemies().length > 1;
      let parryProb;
      if (this.xrMode && isThrust) {
        // In VR, poking an un-staggered rival is ALWAYS deflected off their steel (Tsuki = riposte/punish finisher!)
        parryProb = 1.0;
      } else {
        if (exhausted) {
          // Slashing on empty breath is slow & telegraphed — rivals easily deflect and counter!
          parryProb = 0.95;
        } else if (isThrust) {
          // Tsuki is a timed finisher on open/staggered rivals — blind taps into guard or windups get slapped aside!
          if (thrustIntoAttack) {
            parryProb = 0.98;
          } else {
            parryProb = covered ? 0.96 : 0.88;
          }
        } else {
          parryProb = covered
            ? Math.min(0.95, 0.56 + diff.blockChance * 0.65)
            : Math.max(0.08, diff.blockChance * 0.42);
        }
        if (e.repeatCount >= 1) parryProb = Math.min(0.99, parryProb + 0.32 * e.repeatCount);
        if (kenseiAdapted) parryProb = Math.min(0.96, parryProb + 0.34);
        if (!exhausted && p.lungeBoost > 0.45 && !isThrust) parryProb *= 0.8;
        // Deliberate curved cut (e.g., right -> down -> up) hooks around their guard!
        if (!exhausted && Math.abs(p.slashCurvature || 0) >= 0.45 && p.action === 'slash') parryProb *= 0.52;

        // Archetype guard modifier (e.g., Odachi / Yari lose guard leverage if you step inside their arc!)
        const bScale = (closeDeadZone && !isThrust) ? (arch.blockScaleClose ?? 0.25) : (arch.blockScale ?? 1.0);
        if (!exhausted && !isThrust) parryProb *= bScale;

        // In 2v1, individual rivals guard slightly less tightly against slashes so decisive cuts can thin the pair
        if (!exhausted && !isThrust && isDuoFight) {
          parryProb *= 0.72;
        }
      }

      if (Math.random() < parryProb) {
        const cleanRead = exhausted || covered || e.repeatCount >= 1 || kenseiAdapted || isThrust;
        e.deflectStreak = (e.deflectStreak || 0) + 1;

        if (!thrustIntoAttack) {
          e.state = 'deflect';
          e.stateDur = 0.24;
          e.stateTimer = e.stateDur;
          e.stateT = 0;
          e.currentAttack = null;
          e.deflectAngle = isThrust ? 0.38 : (p.slashAngle + Math.PI * 0.5);
          // Punish slash-spam & tap-thrust spam: repeated thrusts or exhausted swings trigger an immediate riposte!
          const forceRiposte = exhausted || e.deflectStreak >= 3 || (isThrust && (e.repeatCount >= 1 || e.deflectStreak >= 2));
          const riposteChance = (0.32 + diff.aggression * 0.40) * (isDuoFight ? 0.52 : 1.0);
          e.deflectRiposte = (!closeDeadZone || isThrust) && (forceRiposte || (cleanRead && Math.random() < riposteChance));
        }

        // Getting cleanly deflected jars your wrists slightly (poking into an active swing fails to halt it!)
        if (!isThrust && this._hasPassive('swallow_reversal')) {
          p.swallowTimer = 0.92;
          p.swallowAngle = p.slashAngle;
        }
        p.stamina = Math.max(0, p.stamina - (isThrust ? 7 : 4));
        p.staminaRegenDelay = Math.max(p.staminaRegenDelay, exhausted ? 0.95 : isThrust ? 0.85 : 0.65);
        p.action = 'parryRecoil';
        p.actionT = 0;
        p.actionDur = exhausted ? 0.22 : isThrust ? 0.24 : 0.16;
        p.queuedSlash = null;
        p.queuedThrust = null;
        if (exhausted) {
          this._impulsePlayerForward(-1.4);
          this.cb.onCallout?.('息切れ', 'red');
        }

        this.hitStop = 0.05;
        this.cameraShake = exhausted ? 0.52 : 0.36;
        this.cb.onParry?.(exhausted ? 'heavy' : cleanRead, hitPoint, e);
        return 'deflected';
      }
    }

    e.deflectStreak = 0;

    // Contact made! Vital core = lethal (or 1 boss vital); side glance = non-lethal shallow wound
    const isRiposte = e.state === 'parried' || p.counterWindow > 0;
    const isVitalStrike = zone === 'vital' || isRiposte || e.wounds >= 1 || bs.grazeLethal;
    p.counterWindow = 0;
    this.stats.hits += 1;

    const sprayDx = e.x - p.x;
    const sprayDz = e.z - p.z;
    const sprayLen = Math.hypot(sprayDx, sprayDz) || 1;
    const fwdX = sprayDx / sprayLen;
    const fwdZ = sprayDz / sprayLen;
    const rightX = -fwdZ;
    const rightZ = fwdX;
    // Project screen-space slash angle into top-down arena plane for authentic paper slices!
    const sCos = Math.cos(p.slashAngle);
    const sSin = Math.sin(p.slashAngle);
    let cutX = rightX * sCos + fwdX * sSin * 0.55;
    let cutZ = rightZ * sCos + fwdZ * sSin * 0.55;
    const cutLen = Math.hypot(cutX, cutZ) || 1;
    cutX /= cutLen;
    cutZ /= cutLen;

    if (!isVitalStrike) {
      // Side glance — non-lethal shallow cut
      e.wounds += 1;
      p.bladeBlood = Math.min(1, p.bladeBlood + (bs.nonLethalFirstHit ? 0.08 : 0.25));
      e.state = 'stagger';
      e.stateDur = bs.nonLethalFirstHit ? 0.52 : 0.32;
      e.stateTimer = e.stateDur;
      e.stateT = 0;
      e.parryDir = Math.cos(p.slashAngle) >= 0 ? -1 : 1;
      e.currentAttack = null;
      this.hitStop = 0.032;
      this.cameraShake = 0.26;
      if (this.runTrace && !bs.nonLethalFirstHit) {
        this.runTrace.slashes.push({ x: e.x, z: e.z, dirX: cutX, dirZ: cutZ, lethal: false, isBoss: false });
        this.runTrace.blood.push({ x: e.x, z: e.z, dirX: fwdX, dirZ: fwdZ, intensity: 0.45, isPlayer: false });
      }
      this.cb.onEnemyHit?.(false, e.x, e.z, fwdX, fwdZ, p.slashAngle, false, e.id, hitPoint);
      this.cb.onCallout?.(bs.nonLethalFirstHit ? '打' : '浅手', 'subtle');
      return 'glance';
    }

    // Bokken (oak sword): first clean hit cracks & staggers heavily without bisecting — second clean hit defeats!
    if (bs.nonLethalFirstHit && e.wounds === 0) {
      e.wounds = 1;
      e.state = 'stagger';
      e.stateDur = 0.82;
      e.stateTimer = 0.82;
      e.stateT = 0;
      e.parryDir = Math.cos(p.slashAngle) >= 0 ? -1 : 1;
      e.currentAttack = null;
      e.comboLeft = 0;
      e.vx = fwdX * 3.1;
      e.vz = fwdZ * 3.1;
      this.hitStop = 0.062;
      this.cameraShake = 0.54;
      this.cb.onEnemyHit?.(false, e.x, e.z, fwdX, fwdZ, p.slashAngle, true, e.id, hitPoint);
      this.cb.onCallout?.(isSwallow ? '燕' : '打', 'gold');
      return 'crack';
    }

    // Multi-vital Boss: break 1 vital, knock back into next phase without bisecting yet!
    if (e.isBoss && e.vitals > 1) {
      e.vitals -= 1;
      e.wounds = 0;
      e.bossPhase = (e.maxVitals - e.vitals) + 1;
      e.state = 'stagger';
      e.stateDur = 0.56;
      e.stateTimer = 0.56;
      e.stateT = 0;
      e.parryDir = Math.cos(p.slashAngle) >= 0 ? -1 : 1;
      e.currentAttack = null;
      e.comboLeft = 0;
      // Knock boss back cleanly so they shift into their next phase rather than getting stun-locked
      e.vx = fwdX * 4.2;
      e.vz = fwdZ * 4.2;

      p.bladeBlood = Math.min(1, p.bladeBlood + 0.45);
      this.hitStop = 0.07;
      this.cameraShake = 0.65;
      if (this.runTrace) {
        this.runTrace.slashes.push({ x: e.x, z: e.z, dirX: cutX, dirZ: cutZ, lethal: true, isBoss: true });
        this.runTrace.blood.push({ x: e.x, z: e.z, dirX: fwdX, dirZ: fwdZ, intensity: 0.95, isPlayer: false });
      }
      this.cb.onEnemyHit?.(false, e.x, e.z, fwdX, fwdZ, p.slashAngle, true, e.id, hitPoint);
      this.cb.onCallout?.('破', 'gold');
      return 'vital';
    }

    // Lethal cut — samurai bisects along your exact slashAngle, blood pools, blade stays planted
    e.vitals = 0;
    e.state = 'defeated';
    this.kills += 1;
    p.bladeBlood = Math.min(1, p.bladeBlood + 0.55);
    // Felling a rival restores wound blood (+10% in 2v1 duo, +5% in 1v1)
    const killHeal = (e.isDuo || this._desiredActiveCount() > 1) ? 10 : 5;
    p.maxStamina = Math.min(100, p.maxStamina + killHeal);
    p.stamina = Math.min(this._breathCap(), p.stamina + killHeal);
    this.hitStop = isRiposte ? 0.075 : 0.055;
    this.cameraShake = isRiposte ? 0.72 : 0.48;
    if (this.runTrace) {
      this.runTrace.slashes.push({ x: e.x, z: e.z, dirX: cutX, dirZ: cutZ, lethal: true, isBoss: Boolean(e.isBoss) });
      this.runTrace.blood.push({ x: e.x, z: e.z, dirX: fwdX, dirZ: fwdZ, intensity: e.isBoss ? 1.55 : 1.15, isPlayer: false });
    }
    this.cb.onEnemyHit?.(true, e.x, e.z, fwdX, fwdZ, p.slashAngle, false, e.id, hitPoint);
    if (isSwallow) {
      this.cb.onCallout?.('燕', 'gold');
    }

    // Zanshin (Killing Presence): felling a rival shocks & briefly staggers nearby rivals in 2v1!
    if (this._hasPassive('zanshin')) {
      let shocked = false;
      for (const other of this.enemies) {
        if (other === e || other.state === 'defeated') continue;
        const odx = other.x - p.x;
        const odz = other.z - p.z;
        const od = Math.hypot(odx, odz) || 1;
        other.state = 'stagger';
        other.stateDur = 0.85;
        other.stateTimer = 0.85;
        other.stateT = 0;
        other.currentAttack = null;
        other.attackResolved = true;
        other.comboLeft = 0;
        other.vx = (odx / od) * 2.2;
        other.vz = (odz / od) * 2.2;
        shocked = true;
      }
      if (shocked) {
        this.hitStop = Math.max(this.hitStop, 0.085);
        this.cb.onCallout?.('残心', 'gold');
      }
    }

    // Wide horizontal cleave can also clip & stagger a second rival standing right inside the arc!
    if (p.action === 'slash' && Math.abs(Math.cos(p.slashAngle)) > 0.55) {
      for (const other of this.enemies) {
        if (other === e || other.state === 'defeated') continue;
        const odx = other.x - p.x;
        const odz = other.z - p.z;
        const od = Math.hypot(odx, odz);
        if (od <= effectiveReach + 0.15) {
          const dot = (odx * fwdX + odz * fwdZ) / Math.max(0.01, od);
          if (dot > 0.65) {
            other.state = 'stagger';
            other.stateDur = 0.36;
            other.stateTimer = 0.36;
            other.stateT = 0;
            other.currentAttack = null;
            other.vx = (odx / Math.max(0.01, od)) * 2.6;
            other.vz = (odz / Math.max(0.01, od)) * 2.6;
          }
        }
      }
    }

    const yaw = Math.atan2(p.x - e.x, p.z - e.z);
    this.fallenBlades.push({ x: e.x, z: e.z, yaw, archetype: e.archetype });
    if (this.fallenBlades.length > MAX_FALLEN_BLADES) {
      this.fallenBlades.shift();
    }

    this.cb.onCallout?.('斬', 'gold');

    const remainingAlive = this._aliveEnemies();
    if (remainingAlive.length > 0) {
      // Pivot cleanly onto the surviving duo partner with a brief zanshin beat so you aren't insta-jumped mid-turn
      this.attackCooldownGlobal = Math.max(this.attackCooldownGlobal, 0.48);
      this._selectPrimaryTarget();
    }

    if (this.waitingLine.length > 0) {
      if (this.nextWarriorTimer <= 0 && remainingAlive.length < this._desiredActiveCount()) {
        const baseDelay = this.waveDef?.stepInDelay || 0.5;
        this.nextWarriorTimer = remainingAlive.length > 0 ? Math.max(0.85, baseDelay) : baseDelay;
      }
    } else if (remainingAlive.length === 0) {
      // Wave Cleared!
      this.projectiles = [];
      if (this.wave === VICTORY_WAVE && !this.endlessMode) {
        this.victoryTriggered = true;
        this.paused = true;
        this.cb.onWaveClear?.(this.wave, true);
        clearTimeout(this._endTimer);
        this._endTimer = setTimeout(() => {
          if (this.victoryTriggered && !this.finished) this.cb.onVictory?.();
        }, 900);
      } else {
        const offer = rollBetweenWaveOffer(this.wave, p, this.duoMode);
        this.cb.onWaveClear?.(this.wave, false);
        if (offer && offer.length > 0 && this.cb.onOfferChoices) {
          this.pendingOffer = offer;
          this.paused = true;
          clearTimeout(this._endTimer);
          const clearedWave = this.wave;
          this._endTimer = setTimeout(() => {
            if (this.pendingOffer && !this.finished) {
              this.cb.onOfferChoices?.(this.pendingOffer, clearedWave);
            }
          }, 720);
        } else {
          // On silent waves with no offering, catching a brief breath shaves off a bit of tiredness
          p.fatigue = Math.max(0, (p.fatigue || 0) - 8);
          this.waveBreakTimer = 1.45;
        }
      }
    }
    return 'vital';
  }

  _updateEnemy(e, dt) {
    const p = this.player;
    if (!e || e.state === 'defeated' || this.finished) return;

    const diff = this._difficulty();
    const arch = this._getArch(e.archetype);
    const toPlayerX = p.x - e.x;
    const toPlayerZ = p.z - e.z;
    const dist = Math.max(0.01, Math.hypot(toPlayerX, toPlayerZ));
    const fwdX = toPlayerX / dist;
    const fwdZ = toPlayerZ / dist;
    const rightX = -fwdZ;
    const rightZ = fwdX;

    const aliveCount = this._aliveEnemies().length;
    const isFlanker = aliveCount > 1 && e !== this.enemy;
    const blockedByAlly = aliveCount > 1 && this._isBlockedByAlly(e);
    const otherAttacking = aliveCount > 1 && this.enemies.some(
      (o) => o !== e && o.state !== 'defeated' && (o.state === 'windup' || o.state === 'strike')
    );

    if (e.state === 'idle') {
      // Flanker ticks attack readiness slightly slower and respects Musashi's line-up blocking
      const timerRate = isFlanker ? 0.68 : 1.0;
      e.stateTimer -= dt * timerRate;
      e.strafeTimer -= dt;
      if (e.strafeTimer <= 0) {
        e.strafeDir = isFlanker ? (e.flankSide || 1) : (Math.random() < 0.5 ? -1 : 1);
        e.strafeTimer = 0.95 + Math.random() * 1.2;
        if (arch.stances.length > 1) {
          e.stance = dist > arch.preferredMax + 0.45
            ? arch.defaultStance
            : arch.stances[Math.floor(Math.random() * arch.stances.length)];
        } else {
          e.stance = arch.defaultStance;
        }
      }

      // Rival senses when you're retreating or winded and adjusts maai for their weapon
      const hunting = dist > arch.preferredMax + 0.25 || p.stamina < 36;
      const insideDeadZone = arch.minReach > 0 && dist < arch.minReach;
      let moveFwd = 0;
      let strafeMult = 0.55;
      let strafeSign = e.strafeDir;

      if (blockedByAlly || isFlanker) {
        // Vector math in player-centric frame so flanker genuinely orbits OUTWARD to player's side (58-88 deg)
        // Note: right = (-fwdZ, fwdX) is enemy's right (player's LEFT), so -sideSign moves outward away from primary!
        const primary = this.enemy;
        const pToPrimX = primary.x - p.x;
        const pToPrimZ = primary.z - p.z;
        const pToPrimLen = Math.max(0.01, Math.hypot(pToPrimX, pToPrimZ));
        const pToMeX = e.x - p.x;
        const pToMeZ = e.z - p.z;
        const pToMeLen = Math.max(0.01, Math.hypot(pToMeX, pToMeZ));

        const cross = (pToPrimX * pToMeZ - pToPrimZ * pToMeX) / (pToPrimLen * pToMeLen);
        const cosAng = (pToPrimX * pToMeX + pToPrimZ * pToMeZ) / (pToPrimLen * pToMeLen);
        // Keep persistent flankSide when nearly collinear so they don't flip-flop behind an ally
        const sideSign = Math.abs(cross) > 0.08 ? (cross >= 0 ? 1 : -1) : (e.flankSide || 1);
        e.flankSide = sideSign;

        if (blockedByAlly) {
          // Musashi's "line them up": back rival peels cleanly outward to clear a lane around their ally
          moveFwd = dist > arch.preferredMax + 0.8 ? 0.35 : -0.10;
          strafeMult = 1.12;
          strafeSign = -sideSign;
        } else {
          const flankDist = arch.preferredMax + 0.25;
          moveFwd = dist > flankDist + 0.3 ? 0.92 : dist < arch.preferredMin ? -0.42 : 0.14;
          if (cosAng > 0.48) {
            // Angle < ~61 deg: orbit briskly outward toward player's flank!
            strafeMult = 1.02;
            strafeSign = -sideSign;
          } else if (cosAng < -0.05) {
            // Angle > ~93 deg: ease back into readable side-flank pocket (no cheap 180 deg blind-spot backstab)
            strafeMult = 0.55;
            strafeSign = sideSign;
          } else {
            // Inside 61-93 deg flanking pocket: menace at the periphery and look for an opening
            strafeMult = 0.28;
            strafeSign = -sideSign;
          }
        }
      } else if (insideDeadZone) {
        moveFwd = -(arch.retreatScale || 0.62);
        strafeMult = 0.35;
      } else if (e.archetype === 'iaido' && dist <= arch.preferredMax + 0.25 && dist >= arch.preferredMin - 0.15) {
        // Iaido duelist freezes in eerie stillness right at draw range before exploding into a cut
        moveFwd = 0.04;
        strafeMult = 0.12;
      } else if (dist > arch.preferredMax) {
        moveFwd = hunting ? 1.24 : 1.0;
      } else if (dist < arch.preferredMin) {
        moveFwd = -(arch.retreatScale || 0.45);
      } else {
        moveFwd = hunting ? 0.42 : 0.22;
      }

      const spd = diff.speed * (arch.speedScale || 1.0) * (hunting && !insideDeadZone && !isFlanker ? 1.10 : 1.0);
      e.vx += ((fwdX * moveFwd * spd + rightX * strafeSign * spd * strafeMult) - e.vx) * Math.min(1, dt * 6);
      e.vz += ((fwdZ * moveFwd * spd + rightZ * strafeSign * spd * strafeMult) - e.vz) * Math.min(1, dt * 6);

      if (hunting && !insideDeadZone && !isFlanker && e.archetype !== 'iaido') e.stateTimer -= dt * 0.35;

      // Coordinated attack token: never launch two frame-identical simultaneous cuts!
      const canAttack = !otherAttacking && this.attackCooldownGlobal <= 0 && !blockedByAlly && !insideDeadZone;
      if (e.stateTimer <= 0 && dist < arch.attackRange && canAttack) {
        this._startEnemyAttack(e);
      }
    } else if (e.state === 'windup') {
      e.stateTimer -= dt;
      e.stateT = 1 - Math.max(0, e.stateTimer / e.stateDur);

      let press = dist > 1.9 ? 1.5 : 0.2;
      if (e.archetype === 'yari') {
        press = dist > 2.8 ? 1.0 : dist < 2.2 ? -0.35 : 0.1;
      } else if (e.archetype === 'iaido') {
        press = 0.12; // coiled stillness until the instant draw-lunge
      } else if (e.archetype === 'odachi') {
        press = dist > 2.4 ? 1.1 : 0.15;
      }
      e.vx += (fwdX * press - e.vx) * Math.min(1, dt * 7);
      e.vz += (fwdZ * press - e.vz) * Math.min(1, dt * 7);

      const bossFeintBoost = e.isBoss && e.bossPhase >= 2 ? 0.22 : 0;
      const feintProb = diff.feintChance * (arch.feintChanceScale ?? 1.0) + bossFeintBoost;
      if (!e.feinted && feintProb > 0 && e.stateT > 0.42 && e.stateT < 0.56 && Math.random() < feintProb * dt * 8) {
        e.feinted = true;
        const pool = arch.attacks;
        const nextAtk = pool[Math.floor(Math.random() * pool.length)];
        e.currentAttack = nextAtk;
        e.stateTimer = nextAtk.windup * diff.windupScale * 0.65;
        e.stateDur = e.stateTimer;
        e.stateT = 0.2;
        this.cb.onEnemyGlint?.();
      }

      if (e.stateTimer <= 0) {
        e.state = 'strike';
        e.stateDur = e.currentAttack.strike;
        e.stateTimer = e.stateDur;
        e.stateT = 0;
        e.strikeStartDist = dist;
        e.attackResolved = false;
        const lunge = e.currentAttack.lungeSpeed ?? (e.currentAttack.isThrust ? 5.2 : 3.6);
        e.vx = fwdX * lunge;
        e.vz = fwdZ * lunge;
        this.cb.onEnemySwing?.();
      }
    } else if (e.state === 'strike') {
      e.stateTimer -= dt;
      e.stateT = 1 - Math.max(0, e.stateTimer / e.stateDur);
      e.vx *= Math.pow(0.18, dt);
      e.vz *= Math.pow(0.18, dt);

      if (!e.attackResolved && e.stateT >= 0.62) {
        e.attackResolved = true;
        this._resolveEnemyAttackHit(e);
      }

      if (e.stateTimer <= 0) {
        const comboRange = e.archetype === 'niten' ? 2.55 : 3.1;
        if (e.comboLeft > 0 && dist < comboRange && !this.finished) {
          e.comboLeft -= 1;
          this._startEnemyAttack(e, true);
        } else {
          e.state = 'recover';
          const rec = (arch.recoveryDur || 0.42) + (aliveCount > 1 ? 0.10 : 0);
          e.stateDur = rec;
          e.stateTimer = rec;
          e.stateT = 0;
          this.attackCooldownGlobal = Math.max(this.attackCooldownGlobal, aliveCount > 1 ? 0.72 : 0.40);
        }
      }
    } else if (e.state === 'deflect') {
      e.stateTimer -= dt;
      e.stateT = 1 - Math.max(0, e.stateTimer / e.stateDur);
      e.vx *= Math.pow(0.08, dt);
      e.vz *= Math.pow(0.08, dt);

      if (e.stateTimer <= 0) {
        if (e.deflectRiposte && dist < arch.attackRange && !otherAttacking && !this.finished) {
          e.deflectRiposte = false;
          this._startEnemyAttack(e, true, true);
        } else {
          e.state = 'idle';
          e.deflectStreak = 0;
          e.stateDur = 0.36;
          e.stateTimer = 0.36;
          if (arch.stances.length > 1) {
            const stances = arch.stances.filter((s) => s !== e.stance);
            e.stance = stances[Math.floor(Math.random() * stances.length)] || arch.defaultStance;
          } else {
            e.stance = arch.defaultStance;
          }
        }
      }
    } else if (e.state === 'recover' || e.state === 'parried' || e.state === 'stagger') {
      e.stateTimer -= dt;
      e.stateT = 1 - Math.max(0, e.stateTimer / e.stateDur);
      e.vx *= Math.pow(0.1, dt);
      e.vz *= Math.pow(0.1, dt);

      if (e.stateTimer <= 0) {
        e.state = 'idle';
        e.currentAttack = null;
        e.isRiposteAttack = false;
        e.deflectStreak = 0;
        const pauseAdd = (e.bossId === 'iaido_master' && e.bossPhase >= 2) ? 0.22 : (arch.idlePauseAdd || 0);
        e.stateDur = (0.48 + Math.random() * 0.65) / diff.aggression + pauseAdd;
        e.stateTimer = e.stateDur;
      }
    }

    e.x += e.vx * dt;
    e.z += e.vz * dt;
  }

  _startEnemyAttack(target = this.enemy, isCombo = false, isRiposte = false) {
    const e = target || this.enemy;
    const diff = this._difficulty();
    const arch = this._getArch(e.archetype);

    let tpl;
    if (isCombo && arch.offhandAttacks && arch.offhandAttacks.length > 0) {
      // Niten off-hand wakizashi follow-up always arrives from the opposite horizontal line!
      const prevCos = e.lastAttackAngle !== null ? Math.cos(e.lastAttackAngle) : 1;
      const opposite = arch.offhandAttacks.filter((a) => Math.cos(a.angle) * prevCos <= 0.1);
      const pool = opposite.length > 0 ? opposite : arch.offhandAttacks;
      tpl = pool[Math.floor(Math.random() * pool.length)];
    } else if (e.bossId === 'kensei' && e.bossPhase >= 2 && !isCombo && Math.random() < 0.35) {
      // Kensei Phase 2/3 weaves blinding Iaido lunging cuts into his Niten repertoire
      tpl = IAIDO_ATTACKS[Math.floor(Math.random() * IAIDO_ATTACKS.length)];
    } else if (isCombo && e.bossId === 'iaido_master') {
      // Iaido Master Phase 2 follow-up reverses side!
      const prevCos = e.lastAttackAngle !== null ? Math.cos(e.lastAttackAngle) : 1;
      const opposite = IAIDO_ATTACKS.filter((a) => Math.cos(a.angle) * prevCos <= 0.1);
      const pool = opposite.length > 0 ? opposite : IAIDO_ATTACKS;
      tpl = pool[Math.floor(Math.random() * pool.length)];
    } else {
      const pool = arch.attacks;
      tpl = pool[Math.floor(Math.random() * pool.length)];
    }

    e.currentAttack = tpl;
    e.lastAttackAngle = tpl.angle;
    e.isRiposteAttack = Boolean(isRiposte);
    if (isRiposte) e.deflectStreak = 0;
    e.state = 'windup';
    const bossPhaseScale = e.isBoss && e.bossPhase >= 2 ? (e.bossPhase >= 3 ? 0.88 : 0.93) : 1.0;
    const tunnelSlow = this._hasPassive('tunnel_gaze') ? 1.22 : 1.0;
    const scale = diff.windupScale * bossPhaseScale * tunnelSlow * (isRiposte ? 0.92 : isCombo ? 0.88 : 1.0);
    e.stateDur = tpl.windup * scale;
    e.stateTimer = e.stateDur;
    e.stateT = 0;
    e.attackResolved = false;
    e.feinted = false;
    if (!isCombo) {
      if (e.bossId === 'kensei') {
        e.comboLeft = e.bossPhase >= 3 ? (Math.random() < 0.5 ? 2 : 1) : (Math.random() < 0.85 ? 1 : 0);
      } else if (e.bossId === 'iaido_master' && e.bossPhase >= 2) {
        e.comboLeft = Math.random() < 0.45 ? 1 : 0;
      } else if (e.bossId === 'warlord' && e.bossPhase >= 2) {
        e.comboLeft = Math.random() < 0.55 ? 1 : 0;
      } else {
        const cProb = arch.comboChanceOverride !== undefined
          ? arch.comboChanceOverride
          : diff.comboChance * (arch.comboChanceScale ?? 1.0);
        e.comboLeft = Math.random() < cProb ? 1 : 0;
      }
    }
    this.cb.onEnemyGlint?.();
  }

  _applyPlayerDamage(rawBleed, dirX, dirZ, angleForFall = 0) {
    const p = this.player;
    let bleed = this._hasPassive('glass_edge') ? Math.round(rawBleed * 1.45) : rawBleed;
    if (this._hasPassive('one_cut')) {
      bleed = Math.max(bleed, p.maxStamina);
    }
    p.maxStamina = Math.max(0, p.maxStamina - bleed);
    p.fatigue = Math.min(p.fatigue || 0, Math.max(0, p.maxStamina - 18));
    p.stamina = Math.max(0, Math.min(this._breathCap(), p.stamina - bleed * 1.1));
    p.staminaRegenDelay = 0.9;

    this.hitStop = 0.075;
    this.cameraShake = 0.92;
    if (this.runTrace) {
      this.runTrace.blood.push({ x: p.x, z: p.z, dirX, dirZ, intensity: 0.95, isPlayer: true });
    }
    this.cb.onPlayerHit?.(p.x, p.z, dirX, dirZ, bleed);

    if (p.maxStamina <= 0) {
      p.hp = 0;
      this.finished = true;
      this.deathT = 0;
      this.deathElapsed = 0;
      this.spiritT = 0;
      this.deathSide = Math.cos(angleForFall) >= 0 ? 1 : -1;
      if (this.runTrace) {
        this.runTrace.deathPos = { x: p.x, z: p.z };
      }
      const dropYaw = Math.atan2(this.enemy.x - p.x, this.enemy.z - p.z);
      this.fallenBlades.push({
        x: p.x,
        z: p.z,
        yaw: dropYaw,
        archetype: p.build?.blade || 'katana',
        isPlayer: true
      });
      this.cb.onCallout?.('敗', 'red');
      clearTimeout(this._endTimer);
      this._endTimer = setTimeout(() => {
        if (this.finished) this.cb.onDuelEnd?.();
      }, 1350);
    } else {
      this.cb.onCallout?.('深手', 'red');
    }
  }

  _resolveEnemyAttackHit(target = this.enemy) {
    const p = this.player;
    const e = target || this.enemy;
    const atk = e.currentAttack;
    if (!atk) return;

    const dist = this._distTo(e);
    if (dist > atk.reach || p.invuln > 0) return;

    if (p.guardActive) {
      const bs = this._bladeStats();
      const guardLine = p.guardBladeAngle + Math.PI * 0.5;
      const aligned = atk.isThrust
        ? true
        : Math.abs(Math.sin(guardLine - atk.angle)) >= bs.guardSinMin;

      if (aligned) {
        const heldMs = performance.now() - p.guardStartTime;
        const perfectMs = this._hasPassive('iron_tsuba') ? 290 : 210;
        if (heldMs <= perfectMs) {
          this._triggerPerfectParry(e);
          return;
        }
        // Heavy weapons (Odachi) shove back a static held guard and tax stamina (resisted by Iron Tsuba)
        if ((atk.weight || 1.0) >= 1.5 && !this._hasPassive('iron_tsuba')) {
          p.stamina = Math.max(0, p.stamina - 16);
          p.staminaRegenDelay = Math.max(p.staminaRegenDelay, 0.75);
          this._impulsePlayerForward(-2.4);
          this.hitStop = 0.05;
          this.cameraShake = 0.58;
          this.cb.onParry?.('heavy');
          this.cb.onCallout?.('鍔迫', 'red');
          return;
        }
        this.hitStop = 0.04;
        this.cameraShake = 0.36;
        this.cb.onParry?.(false);
        return;
      }
    }

    // Death by a thousand cuts: every wound permanently bleeds down maxStamina (slightly softer per cut in 2v1)
    const baseBleed = this._aliveEnemies().length > 1 ? 18 : 22;
    const bleed = Math.round(baseBleed * (atk.weight || 1.0));
    const hitDx = p.x - e.x;
    const hitDz = p.z - e.z;
    const hitLen = Math.hypot(hitDx, hitDz) || 1;
    this._applyPlayerDamage(bleed, hitDx / hitLen, hitDz / hitLen, atk ? atk.angle : 0);
  }

  _resolveArenaConstraints() {
    const p = this.player;
    const alive = this._aliveEnemies();

    // 1. Player vs every alive rival separation
    for (const e of alive) {
      const dx = p.x - e.x;
      const dz = p.z - e.z;
      const d = Math.hypot(dx, dz);
      if (d < MIN_SEPARATION && d > 0.001) {
        const push = (MIN_SEPARATION - d) * 0.5;
        const nx = dx / d;
        const nz = dz / d;
        p.x += nx * push;
        p.z += nz * push;
        e.x -= nx * push;
        e.z -= nz * push;
      }
    }

    // 2. Enemy vs Enemy solid separation so duo rivals NEVER overlap in 3D space!
    for (let i = 0; i < alive.length; i++) {
      for (let j = i + 1; j < alive.length; j++) {
        const a = alive[i];
        const b = alive[j];
        const dx = a.x - b.x;
        const dz = a.z - b.z;
        const d = Math.hypot(dx, dz);
        if (d < ENEMY_SEPARATION) {
          const nx = d > 0.001 ? dx / d : 1;
          const nz = d > 0.001 ? dz / d : 0;
          const push = (ENEMY_SEPARATION - d) * 0.5;
          a.x += nx * push;
          a.z += nz * push;
          b.x -= nx * push;
          b.z -= nz * push;
        }
      }
    }

    // 3. Keep everyone inside the dueling ring
    for (const f of [p, ...alive]) {
      const r = Math.hypot(f.x, f.z);
      if (r > ARENA_RADIUS) {
        f.x = (f.x / r) * ARENA_RADIUS;
        f.z = (f.z / r) * ARENA_RADIUS;
      }
    }
  }
}
