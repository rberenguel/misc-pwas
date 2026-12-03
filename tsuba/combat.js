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
    recoveryDur: 0.72,
    retreatScale: 0.32,
    speedScale: 0.84,
    stances: ['jodan', 'hasso'],
    defaultStance: 'jodan',
    comboChanceScale: 0.08,
    feintChanceScale: 0.0,
    blockScale: 0.88,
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

const MIXED_POOL = ['ronin', 'ronin', 'yari', 'odachi', 'niten', 'iaido'];

// Curated 10-wave progression (Waves 1-4 introduce weapons, 5 & 10 are Bosses, 6-9 mix pressure + kunai)
export const VICTORY_WAVE = 10;

const WAVE_DEFS = [
  // Wave 1: Katana fundamentals
  { wave: 1, kanji: '壱', squad: ['ronin', 'ronin', 'ronin'], stepInDelay: 0.55, kunaiInterval: 0, flankSpread: 1.2 },
  // Wave 2: Yari spear spacing & close-in puzzle
  { wave: 2, kanji: '弐', squad: ['ronin', 'yari', 'yari'], stepInDelay: 0.52, kunaiInterval: 0, flankSpread: 1.3 },
  // Wave 3: Odachi heavy weight & redirection puzzle
  { wave: 3, kanji: '参', squad: ['ronin', 'odachi', 'odachi'], stepInDelay: 0.50, kunaiInterval: 0, flankSpread: 1.35 },
  // Wave 4: Niten twin blades + spear mix
  { wave: 4, kanji: '肆', squad: ['ronin', 'niten', 'yari', 'niten'], stepInDelay: 0.46, kunaiInterval: 0, flankSpread: 1.45 },
  // Wave 5: Boss — Iaido Master (2 vitals)
  {
    wave: 5,
    kanji: '居合',
    isBoss: true,
    boss: { id: 'iaido_master', kanji: '居合', archetype: 'iaido', vitals: 2 },
    squad: ['iaido'],
    stepInDelay: 0.6,
    kunaiInterval: 0,
    flankSpread: 0
  },
  // Wave 6: Mixed pressure + back-line kunai thrower
  { wave: 6, kanji: '陸', squad: ['ronin', 'yari', 'odachi', 'ronin'], stepInDelay: 0.42, kunaiInterval: 6.2, flankSpread: 1.65 },
  // Wave 7: Fast duals & ambush iaido + kunai
  { wave: 7, kanji: '漆', squad: ['niten', 'iaido', 'yari', 'niten'], stepInDelay: 0.36, kunaiInterval: 5.5, flankSpread: 1.85 },
  // Wave 8: Heavy flanking gauntlet + kunai
  { wave: 8, kanji: '捌', squad: ['odachi', 'iaido', 'yari', 'odachi', 'niten'], stepInDelay: 0.34, kunaiInterval: 5.0, flankSpread: 2.1 },
  // Wave 9: Master school rush + kunai
  { wave: 9, kanji: '玖', squad: ['iaido', 'niten', 'odachi', 'yari', 'iaido'], stepInDelay: 0.30, kunaiInterval: 4.5, flankSpread: 2.3 },
  // Wave 10: Boss — Kensei (Sword Saint, 3 vitals, adapts to your last 2 cut lines)
  {
    wave: 10,
    kanji: '剣聖',
    isBoss: true,
    boss: { id: 'kensei', kanji: '剣聖', archetype: 'niten', vitals: 3 },
    squad: ['niten'],
    stepInDelay: 0.6,
    kunaiInterval: 0,
    flankSpread: 0
  }
];

function getWaveDefinition(waveNum) {
  if (waveNum <= WAVE_DEFS.length) return WAVE_DEFS[waveNum - 1];

  // Endless waves 11+: recurring Boss every 5 waves (15, 20, 25...), escalating squads + kunai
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
    stepInDelay: Math.max(0.24, 0.30 - (waveNum - 10) * 0.01),
    kunaiInterval: Math.max(3.1, 4.3 - (waveNum - 10) * 0.14),
    flankSpread: 2.4
  };
}

const ARENA_RADIUS = 6.9;
const MIN_SEPARATION = 1.38;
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
    this.reset();
  }

  reset() {
    clearTimeout(this._endTimer);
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
    this.deathSide = 1;
    this.kills = 0;
    this.wave = 1;
    this.waveDef = getWaveDefinition(1);
    this.stats = { parries: 0, hits: 0 };

    this.waitingLine = [];
    this.fallenBlades = [];
    this.projectiles = [];
    this.pendingOffer = null;
    this.nextWarriorTimer = 0;
    this.waveBreakTimer = 0;
    this.kunaiTimer = 0;
    this.targetSwitchTimer = 0;
    this._projSeq = 1;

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
      invuln: 0,
      bladeBlood: 0,
      stepAccum: 0,
      build: {
        blade: 'katana',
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
        if (up.id === 'rusted_scabbard') {
          p.stamina = Math.min(this._breathCap(), p.stamina + 10);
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
    return {
      windupScale: Math.max(0.76, 1.10 - w * 0.026 - bossBoost),
      aggression: Math.min(0.98, 0.68 + w * 0.025 + bossBoost),
      blockChance: Math.min(0.62, 0.34 + w * 0.024 + bossBoost),
      feintChance: w >= 2 ? Math.min(0.30, (w - 1) * 0.032) : 0,
      comboChance: Math.min(0.62, 0.22 + w * 0.035),
      speed: Math.min(3.15, 2.38 + w * 0.065)
    };
  }

  _setupWave(waveNum, isInitial = false) {
    this.wave = waveNum;
    this.waveDef = getWaveDefinition(waveNum);
    this.projectiles = [];
    this.waitingLine = [];
    this.nextWarriorTimer = 0;
    this.kunaiTimer = this.waveDef.kunaiInterval > 0 ? this.waveDef.kunaiInterval * 0.72 : 0;

    const squad = this.waveDef.squad;
    const firstArch = squad[0] || 'ronin';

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

    const ex = isInitial ? 0 : Math.cos(baseAngle) * 3.8;
    const ez = isInitial ? -2.0 : Math.sin(baseAngle) * 3.8;
    this._spawnActiveEnemy(ex, ez, firstArch, this.waveDef.boss || null);

    // Array remaining warriors in this wave along the courtyard perimeter
    const rest = squad.slice(1);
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

  _spawnActiveEnemy(x, z, archetype = 'ronin', bossSpec = null) {
    const arch = this._getArch(archetype);
    const maxVitals = bossSpec ? bossSpec.vitals : 1;
    this.enemy = {
      x,
      z,
      vx: 0,
      vz: 0,
      wounds: 0,
      archetype,
      isBoss: Boolean(bossSpec),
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
      strafeDir: Math.random() < 0.5 ? -1 : 1,
      strafeTimer: 1.15,
      feinted: false,
      deflectAngle: 0,
      deflectRiposte: false,
      deflectStreak: 0,
      isRiposteAttack: false,
      lastPlayerAngle: null,
      recentPlayerAngles: [],
      repeatCount: 0
    };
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

    const chamberMult = bs.chamberMult * (this._hasPassive('rusted_scabbard') ? 1.30 : 1.0) * (this._hasPassive('glass_edge') ? 0.78 : 1.0);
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

    const costMult = bs.staminaCostMult * (this._hasPassive('chipped_edge') ? 1.18 : 1.0);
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
    const regenDelayMult = this._hasPassive('fury_breath') ? 2.0 : 1.0;
    p.staminaRegenDelay = (0.85 + bloodLoss * 0.35 + (emptyLungs ? 0.25 : 0)) * regenDelayMult;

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

    p.stamina = Math.max(0, p.stamina - 13 * bs.staminaCostMult);
    p.exhaustedSwing = emptyLungs;
    if (emptyLungs) {
      this._addFatigue(1.4 * bs.staminaCostMult);
    }
    if (bs.selfBleedOnSwing > 0) {
      p.maxStamina = Math.max(8, p.maxStamina - bs.selfBleedOnSwing);
      p.stamina = Math.min(p.stamina, this._breathCap());
    }
    p.staminaRegenDelay = (0.78 + bloodLoss * 0.30 + (emptyLungs ? 0.22 : 0)) * (this._hasPassive('fury_breath') ? 2.0 : 1.0);

    // Straight Tsuki thrust: fastest, sharpest line in swordsmanship!
    p.action = 'thrust';
    p.actionT = 0;
    p.actionDur = (0.24 + strain * 0.14) * (this._hasPassive('glass_edge') ? 0.78 : 1.0) * (emptyLungs ? 1.26 : 1.0);
    p.slashAngle = Math.PI * 0.5;
    p.slashPower = (1.05 + p.lungeBoost * 0.4) * (1 - strain * 0.38);
    p.pendingStroke = null;
    p.slashGeom = pos
      ? { type: 'point', x: pos.x, y: pos.y }
      : { type: 'point', x: window.innerWidth * 0.5, y: window.innerHeight * 0.42 };
    p.slashResolved = false;

    this._impulsePlayerForward(1.65 * (1 - strain * 0.35));
    this.cb.onPlayerSwing?.(p.slashPower);
  }

  playerDash(strafeDir, forwardDir) {
    if (!this.active || this.finished || this.paused) return;
    const p = this.player;
    const dashCost = 15 + (this._hasPassive('lead_sandals') ? 10 : 0);
    if (p.dashCooldown > 0 || p.stamina < Math.min(8, dashCost)) return;

    p.stamina = Math.max(0, p.stamina - dashCost);
    this._addFatigue(1.3);
    p.staminaRegenDelay = Math.max(p.staminaRegenDelay, 0.48);

    // Kaze Step: dash cleanly cancels swing / recoil recovery!
    const hasKaze = this._hasPassive('kaze_step');
    if (hasKaze && p.action !== 'idle') {
      p.action = 'idle';
      p.actionT = 0;
      p.queuedSlash = null;
    }

    const toEnemyX = this.enemy.x - p.x;
    const toEnemyZ = this.enemy.z - p.z;
    const dist = Math.max(0.01, Math.hypot(toEnemyX, toEnemyZ));
    const fwdX = toEnemyX / dist;
    const fwdZ = toEnemyZ / dist;
    const rightX = -fwdZ;
    const rightZ = fwdX;

    const bs = this._bladeStats();
    const speedMult = bs.moveSpeedMult * (this._hasPassive('lead_sandals') ? 0.80 : 1.0);
    const speed = (forwardDir > 0.3 ? 8.2 : 7.0) * speedMult;
    p.vx = (fwdX * forwardDir + rightX * strafeDir) * speed;
    p.vz = (fwdZ * forwardDir + rightZ * strafeDir) * speed;
    p.dashTimer = 0.2;
    p.dashCooldown = hasKaze ? 0.28 : 0.44;
    if (forwardDir > 0.3) {
      p.lungeBoost = 1.0;
    } else {
      p.invuln = Math.max(p.invuln, hasKaze ? 0.26 : 0.16);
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
    const e = this.enemy;
    const atk = e.currentAttack;
    if (!atk || e.attackResolved) return false;
    if (this.distance > atk.reach + 0.85) return false;
    // Inside a polearm sweep's close-range dead zone (or already inside before a thrust launched),
    // the spearhead is past you — let your cut hit the wielder instead!
    if (atk.minReach && this.distance < atk.minReach) {
      if (!atk.isThrust || (e.state === 'strike' && (e.strikeStartDist ?? this.distance) < atk.minReach)) {
        return false;
      }
    }

    const inParryWindow =
      (e.state === 'windup' && e.stateT >= 0.45) ||
      (e.state === 'strike' && e.stateT <= 0.80);
    if (!inParryWindow) return false;

    // Must actually cross near the combat clash zone (not swiping off in a corner)
    const zone = this._evaluateHitZone(p.slashGeom);
    if (zone === 'miss') return false;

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
      // Vector from enemy cut origin toward screen center vs where our stroke started
      const startRelX = (stroke.x0 - w * 0.5) / Math.min(w, h);
      const startRelY = (stroke.y0 - h * 0.42) / Math.min(w, h);
      const alongEnemy = startRelX * ex + startRelY * ey;
      // Starting on the incoming half (alongEnemy < 0.15) intercepts earlier with stronger leverage
      approachBonus = alongEnemy < 0.15 ? 1.08 : 0.84;
    }

    // Factor in real character body momentum (stepping in vs retreating vs circling)
    const body = this._getPlayerBodyMomentum();
    const fwdMomentum = Math.max(-0.32, Math.min(0.42, body.fwd * 0.095)) + p.lungeBoost * 0.25;
    const strafeBonus = Math.min(0.16, Math.abs(body.strafe) * 0.04);

    // Curved redirection (e.g., right -> down -> up) converts angular path into leverage
    const bs = this._bladeStats();
    const curveLeverage = isCurvedRedirect ? 0.30 : 0;
    const angleLeverage = cross * 0.42 + oppose * 0.18;
    const chipBoost = this._hasPassive('chipped_edge') ? 1.10 : 1.0;

    const playerMomentum = (stroke.power * (0.68 + angleLeverage) + fwdMomentum + curveLeverage) * approachBonus * bs.parryLeverage * chipBoost;
    const enemyMomentum = (atk.weight || 1.0) * (e.state === 'strike' ? 1.12 : 0.94);
    const clashRatio = playerMomentum / enemyMomentum;

    const sharpTiming =
      (e.state === 'windup' && e.stateT >= 0.66) ||
      (e.state === 'strike' && e.stateT <= 0.62);

    // 1. TRUE STAGGER PARRY: clean perpendicular angle, curved redirect, OR strong head-on beat + sharp timing
    if ((cross >= 0.70 || isCurvedRedirect || (oppose >= 0.82 && clashRatio >= 1.08)) && clashRatio >= 0.90 && sharpTiming) {
      this._triggerPerfectParry();
      return true;
    }

    // 2. FORCED SIDE GLANCE: oblique angle, lighter momentum, or slightly off timing — blade skids safely aside, NO stagger!
    if (cross >= 0.50 || isCurvedRedirect || (clashRatio + strafeBonus) >= 0.66) {
      this._triggerSideGlance();
      return true;
    }

    // 3. HEAVY PUSHBACK: head-on clash while overpowered (e.g. retreating / slow swipe into Shomen)
    this._triggerHeavyPushback();
    return true;
  }

  _triggerSideGlance() {
    const p = this.player;
    const e = this.enemy;
    const bs = this._bladeStats();

    e.attackResolved = true;
    e.state = 'recover';
    e.stateDur = 0.24;
    e.stateTimer = 0.24;
    e.stateT = 0;

    if (bs.zeroParryRecoil) {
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
    this.cb.onParry?.('glance');
    this.cb.onCallout?.('流し', 'subtle');
  }

  _triggerHeavyPushback() {
    const p = this.player;
    const e = this.enemy;
    const bs = this._bladeStats();

    e.attackResolved = true;
    e.state = 'recover';
    e.stateDur = 0.18;
    e.stateTimer = 0.18;
    e.stateT = 0;

    // Shove player back a step from the heavy steel clash (resisted by Iron Tsuba or Lead Sandals)
    if (!this._hasPassive('iron_tsuba') && !this._hasPassive('lead_sandals')) {
      this._impulsePlayerForward(-2.8);
    }
    if (bs.zeroParryRecoil) {
      p.action = 'idle';
      p.actionT = 0;
    } else {
      p.action = 'parryRecoil';
      p.actionT = 0;
      p.actionDur = 0.22;
    }

    this.hitStop = 0.05;
    this.cameraShake = 0.62;
    this.cb.onParry?.('heavy');
    this.cb.onCallout?.('鍔迫', 'red');
  }

  _triggerPerfectParry() {
    const p = this.player;
    const e = this.enemy;
    const bs = this._bladeStats();

    e.attackResolved = true;
    e.state = 'parried';
    e.stateDur = 0.60;
    e.stateTimer = 0.60;
    e.stateT = 0;
    e.comboLeft = 0;
    e.parryDir = Math.cos(p.slashAngle) >= 0 ? -1 : 1;

    if (bs.zeroParryRecoil) {
      p.action = 'idle';
      p.actionT = 0;
    } else {
      p.action = 'parryRecoil';
      p.actionT = 0;
      p.actionDur = 0.14;
    }
    p.counterWindow = 0.66;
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

    this.cb.onParry?.('perfect');
    this.cb.onCallout?.('見切り', 'gold');
  }

  update(dt, input) {
    if (!this.active) return;

    this.cameraShake = Math.max(0, this.cameraShake - dt * 4.5);
    this.parryZoom = Math.max(0, this.parryZoom - dt * 5.0);
    this.targetSwitchTimer = Math.max(0, this.targetSwitchTimer - dt);

    if (this.paused) return;

    if (this.hitStop > 0) {
      this.hitStop -= dt;
      return;
    }

    if (!this.finished) {
      this.elapsed += dt;
    } else if (this.player.hp <= 0) {
      this.deathT = Math.min(1, this.deathT + dt / 1.05);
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
        this._spawnActiveEnemy(next.x, next.z, next.archetype, null);
        this.targetSwitchTimer = 0.85;
        this.cb.onNextWarrior?.(next.archetype, this.enemy);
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
    this._updateEnemy(dt);
    this._updateProjectiles(dt);
    this._resolveArenaConstraints();

    this.distance = Math.hypot(p.x - this.enemy.x, p.z - this.enemy.z);
  }

  _updateProjectiles(dt) {
    const p = this.player;
    const e = this.enemy;

    // Periodic back-line kunai throws in Waves 6+ (only while another warrior waits on the rim & duel is active)
    if (!this.finished && this.waveDef && this.waveDef.kunaiInterval > 0 &&
        this.waitingLine.length > 0 && e.state !== 'defeated' && !e.isBoss && this.waveBreakTimer <= 0) {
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
    p.staminaRegenDelay = Math.max(0, p.staminaRegenDelay - dt);

    // Slow, earned stamina recovery when you stop swinging and create space
    if (!this.finished && p.staminaRegenDelay <= 0 && p.action === 'idle') {
      const moving = Math.hypot(mv.x, mv.y) > 0.25;
      // Blood-Drinker: standing still no longer regenerates breath!
      const idleRegen = this._hasPassive('blood_drinker') ? 0 : 18.5;
      const baseRegen = p.guardActive ? 6.0 : moving ? 13.5 : idleRegen;
      // Recovery slows further as you accumulate kills and blood loss
      const longFightDrag = Math.max(0.62, 1 - this.kills * 0.02);
      p.stamina = Math.min(this._breathCap(), p.stamina + dt * baseRegen * longFightDrag);
    }

    if (p.dashTimer > 0) {
      p.dashTimer -= dt;
      p.vx *= Math.pow(0.22, dt);
      p.vz *= Math.pow(0.22, dt);
    } else {
      const toEnemyX = this.enemy.x - p.x;
      const toEnemyZ = this.enemy.z - p.z;
      const d = Math.max(0.01, Math.hypot(toEnemyX, toEnemyZ));
      const fwdX = toEnemyX / d;
      const fwdZ = toEnemyZ / d;
      const rightX = -fwdZ;
      const rightZ = fwdX;

      const bs = this._bladeStats();
      const bloodLoss = Math.max(0, 1 - p.maxStamina / 100);
      const exhaustion = Math.max(0, 1 - p.stamina / 40);
      const sandalPenalty = this._hasPassive('lead_sandals') ? 0.78 : 1.0;
      const speedMult = (p.guardActive ? 0.58 : 1.0) * bs.moveSpeedMult * sandalPenalty * (1 - bloodLoss * 0.30 - exhaustion * 0.22);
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

  // Invisible anatomical hit-zone check relative to rival's center of mass on screen
  _evaluateHitZone(geom) {
    if (!geom) return 'vital';
    const w = window.innerWidth;
    const h = window.innerHeight;
    const minDim = Math.min(w, h);
    // Camera looks directly at (e.x, 1.32, e.z), projecting rival core near screen center
    const cx = w * 0.5;
    const cy = h * 0.45;
    const distScale = Math.max(0.72, Math.min(1.38, 2.15 / Math.max(1.2, this.distance)));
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
      if (norm <= vitalLimit) return 'vital';
      if (norm <= 0.30) return 'glance';
      return 'miss';
    } else if (geom.type === 'segment') {
      const d = pointToSegmentDist(cx, cy, geom.x0, geom.y0, geom.x1, geom.y1);
      const norm = d / (minDim * distScale);
      if (norm <= vitalLimit) return 'vital';
      if (norm <= 0.30) return 'glance';
      return 'miss';
    } else {
      // Point thrust (Tsuki): matches rival torso silhouette cleanly so tapping directly on the enemy lands
      const d = Math.hypot(cx - geom.x, cy - geom.y);
      const norm = d / (minDim * distScale);
      if (norm <= vitalLimit) return 'vital';
      if (norm <= 0.28) return 'glance';
      return 'miss';
    }
  }

  _enemyGuardCovers(p) {
    const e = this.enemy;
    if (p.action === 'thrust') {
      if (e.stance === 'yari') return this.distance >= 2.05;
      if (e.stance === 'niten') return true;
      if (e.stance === 'iaido') return false;
      // Approaching or chudan/jodan samurai naturally guard the center line against blind taps
      return e.stance === 'chudan' || e.stance === 'jodan';
    }
    const dx = Math.cos(p.slashAngle);
    const dy = Math.sin(p.slashAngle);
    if (e.stance === 'yari') return this.distance >= 2.05 && Math.abs(dy) < 0.28;
    if (e.stance === 'niten') return Math.abs(dy) < 0.42 || Math.abs(dx) > 0.55;
    if (e.stance === 'iaido') return dy < -0.25;
    if (e.stance === 'jodan') return dy > 0.35;
    if (e.stance === 'hasso') return dx > 0.32;
    if (e.stance === 'waki') return dx < -0.32 || dy < -0.3;
    return Math.abs(dy) < 0.38;
  }

  _resolvePlayerAttackHit() {
    const p = this.player;
    const e = this.enemy;
    if (e.state === 'defeated') return;

    const bs = this._bladeStats();
    const baseReach = p.action === 'thrust' ? bs.thrustReach : bs.reach;
    const lungeMult = this._hasPassive('glass_edge') ? 0.56 : 0.45;
    const effectiveReach = baseReach + p.lungeBoost * lungeMult;
    if (this.distance > effectiveReach) return;

    // Check invisible hit area first — wide swipes miss cleanly!
    const zone = this._evaluateHitZone(p.slashGeom);
    if (zone === 'miss') return;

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
    const enemyVulnerable =
      e.state === 'parried' ||
      e.state === 'stagger' ||
      e.state === 'recover' ||
      (!exhausted && e.state === 'strike') ||
      (!exhausted && !e.isRiposteAttack && e.state === 'windup' && e.stateT < 0.42);

    if (!enemyVulnerable) {
      const covered = this._enemyGuardCovers(p);
      let parryProb;
      if (exhausted) {
        // Slashing on empty breath is slow & telegraphed — rivals easily deflect and counter!
        parryProb = 0.95;
      } else if (p.action === 'thrust') {
        // Blindly clicking/tapping an approaching enemy gets parried off their guard!
        parryProb = covered ? 0.90 : 0.72;
      } else {
        parryProb = covered
          ? Math.min(0.95, 0.56 + diff.blockChance * 0.65)
          : Math.max(0.08, diff.blockChance * 0.42);
      }
      if (e.repeatCount >= 1) parryProb = Math.min(0.96, parryProb + 0.32 * e.repeatCount);
      if (kenseiAdapted) parryProb = Math.min(0.96, parryProb + 0.34);
      if (!exhausted && p.lungeBoost > 0.45 && p.action !== 'thrust') parryProb *= 0.8;
      // Deliberate curved cut (e.g., right -> down -> up) hooks around their guard!
      if (!exhausted && Math.abs(p.slashCurvature || 0) >= 0.45 && p.action === 'slash') parryProb *= 0.52;

      // Archetype guard modifier (e.g., Yari spear cannot effectively parry inside its < 2.05m dead zone)
      const closeDeadZone = arch.minReach && this.distance < arch.minReach + 0.14;
      const bScale = closeDeadZone ? (arch.blockScaleClose ?? 0.25) : (arch.blockScale ?? 1.0);
      if (!exhausted) parryProb *= bScale;

      // Fury Breath: below 50 stamina (but not completely empty!), desperate cuts tear through guards
      if (!exhausted && this._hasPassive('fury_breath') && p.stamina < 50) {
        parryProb *= 0.22;
      }

      if (Math.random() < parryProb) {
        const cleanRead = exhausted || covered || e.repeatCount >= 1 || kenseiAdapted || p.action === 'thrust';
        e.deflectStreak = (e.deflectStreak || 0) + 1;

        e.state = 'deflect';
        e.stateDur = 0.24;
        e.stateTimer = e.stateDur;
        e.stateT = 0;
        e.currentAttack = null;
        e.deflectAngle = p.action === 'thrust' ? 0.38 : (p.slashAngle + Math.PI * 0.5);
        // Punish endless slash-spam: 3rd consecutive deflect OR any exhausted swing ripostes cleanly!
        const forceRiposte = exhausted || e.deflectStreak >= 3;
        e.deflectRiposte = !closeDeadZone && (forceRiposte || (cleanRead && Math.random() < (0.32 + diff.aggression * 0.40)));

        // Getting cleanly deflected jars your wrists slightly
        p.stamina = Math.max(0, p.stamina - 4);
        p.staminaRegenDelay = Math.max(p.staminaRegenDelay, exhausted ? 0.95 : 0.65);
        p.action = 'parryRecoil';
        p.actionT = 0;
        p.actionDur = exhausted ? 0.22 : 0.16;
        p.queuedSlash = null;
        if (exhausted) {
          this._impulsePlayerForward(-1.4);
          this.cb.onCallout?.('息切れ', 'red');
        }

        this.hitStop = 0.05;
        this.cameraShake = exhausted ? 0.52 : 0.36;
        this.cb.onParry?.(exhausted ? 'heavy' : cleanRead);
        return;
      }
    }

    e.deflectStreak = 0;

    // Contact made! Vital core = lethal (or 1 boss vital); side glance = non-lethal shallow wound
    const isRiposte = e.state === 'parried' || p.counterWindow > 0;
    let isVitalStrike = zone === 'vital' || isRiposte || e.wounds >= 1 || bs.grazeLethal;
    // Defective Chipped Edge: 25% of clean vital strikes fail to bite deeply and only graze!
    if (isVitalStrike && !isRiposte && !bs.grazeLethal && e.wounds === 0 &&
        this._hasPassive('chipped_edge') && Math.random() < 0.25) {
      isVitalStrike = false;
    }
    p.counterWindow = 0;
    this.stats.hits += 1;

    const sprayDx = e.x - p.x;
    const sprayDz = e.z - p.z;
    const sprayLen = Math.hypot(sprayDx, sprayDz) || 1;

    if (!isVitalStrike) {
      // Side glance — non-lethal shallow cut
      e.wounds += 1;
      p.bladeBlood = Math.min(1, p.bladeBlood + 0.25);
      e.state = 'stagger';
      e.stateDur = 0.32;
      e.stateTimer = 0.32;
      e.stateT = 0;
      e.parryDir = Math.cos(p.slashAngle) >= 0 ? -1 : 1;
      e.currentAttack = null;
      this.hitStop = 0.032;
      this.cameraShake = 0.26;
      this.cb.onEnemyHit?.(false, e.x, e.z, sprayDx / sprayLen, sprayDz / sprayLen, p.slashAngle, false);
      this.cb.onCallout?.('浅手', 'subtle');
      return;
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
      e.vx = (sprayDx / sprayLen) * 4.2;
      e.vz = (sprayDz / sprayLen) * 4.2;

      p.bladeBlood = Math.min(1, p.bladeBlood + 0.45);
      this.hitStop = 0.07;
      this.cameraShake = 0.65;
      this.cb.onEnemyHit?.(false, e.x, e.z, sprayDx / sprayLen, sprayDz / sprayLen, p.slashAngle, true);
      this.cb.onCallout?.('破', 'gold');
      return;
    }

    // Lethal cut — samurai bisects along your exact slashAngle, blood pools, blade stays planted
    e.vitals = 0;
    e.state = 'defeated';
    this.kills += 1;
    p.bladeBlood = Math.min(1, p.bladeBlood + 0.55);
    // Blood-Drinker: felling a rival stitches back +10 bled maxStamina!
    if (this._hasPassive('blood_drinker')) {
      p.maxStamina = Math.min(100, p.maxStamina + 10);
      p.stamina = Math.min(p.maxStamina, p.stamina + 10);
    }
    this.hitStop = isRiposte ? 0.075 : 0.055;
    this.cameraShake = isRiposte ? 0.72 : 0.48;
    this.cb.onEnemyHit?.(true, e.x, e.z, sprayDx / sprayLen, sprayDz / sprayLen, p.slashAngle, false);

    const yaw = Math.atan2(p.x - e.x, p.z - e.z);
    this.fallenBlades.push({ x: e.x, z: e.z, yaw, archetype: e.archetype });
    if (this.fallenBlades.length > MAX_FALLEN_BLADES) {
      this.fallenBlades.shift();
    }

    this.cb.onCallout?.('斬', 'gold');

    if (this.waitingLine.length > 0) {
      this.nextWarriorTimer = this.waveDef?.stepInDelay || 0.5;
    } else {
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
        const offer = rollBetweenWaveOffer(this.wave, p);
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
  }

  _updateEnemy(dt) {
    const e = this.enemy;
    const p = this.player;
    if (e.state === 'defeated' || this.finished) return;

    const diff = this._difficulty();
    const arch = this._getArch(e.archetype);
    const toPlayerX = p.x - e.x;
    const toPlayerZ = p.z - e.z;
    const dist = Math.max(0.01, Math.hypot(toPlayerX, toPlayerZ));
    const fwdX = toPlayerX / dist;
    const fwdZ = toPlayerZ / dist;
    const rightX = -fwdZ;
    const rightZ = fwdX;

    if (e.state === 'idle') {
      e.stateTimer -= dt;
      e.strafeTimer -= dt;
      if (e.strafeTimer <= 0) {
        e.strafeDir = Math.random() < 0.5 ? -1 : 1;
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

      if (insideDeadZone) {
        // Yari spearman caught inside dead zone slowly backsteps to reclaim spear maai (slower than player charge!)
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

      const spd = diff.speed * (arch.speedScale || 1.0) * (hunting && !insideDeadZone ? 1.10 : 1.0);
      e.vx += ((fwdX * moveFwd * spd + rightX * e.strafeDir * spd * strafeMult) - e.vx) * Math.min(1, dt * 6);
      e.vz += ((fwdZ * moveFwd * spd + rightZ * e.strafeDir * spd * strafeMult) - e.vz) * Math.min(1, dt * 6);

      if (hunting && !insideDeadZone && e.archetype !== 'iaido') e.stateTimer -= dt * 0.35;
      if (e.stateTimer <= 0 && dist < arch.attackRange && !insideDeadZone) {
        this._startEnemyAttack();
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

      // If you charge straight into a cocked Yari spear thrust, they release immediately to impale your charge!
      let earlySpearRelease = false;
      if (e.archetype === 'yari' && e.currentAttack?.isThrust && e.stateT >= 0.35 && dist < 2.45) {
        const body = this._getPlayerBodyMomentum();
        if (body.fwd > 1.0 && Math.abs(body.strafe) < 2.2) {
          earlySpearRelease = true;
        }
      }

      if (e.stateTimer <= 0 || earlySpearRelease) {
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

      const atk = e.currentAttack;
      const impaledCharging = Boolean(
        atk && atk.isThrust && e.stateT >= 0.24 && dist < 2.25 &&
        (e.strikeStartDist ?? dist) >= (atk.minReach || 0)
      );
      if (!e.attackResolved && (e.stateT >= 0.62 || impaledCharging)) {
        e.attackResolved = true;
        this._resolveEnemyAttackHit();
      }

      if (e.stateTimer <= 0) {
        const comboRange = e.archetype === 'niten' ? 2.55 : 3.1;
        if (e.comboLeft > 0 && dist < comboRange && !this.finished) {
          e.comboLeft -= 1;
          this._startEnemyAttack(true);
        } else {
          e.state = 'recover';
          const rec = arch.recoveryDur || 0.42;
          e.stateDur = rec;
          e.stateTimer = rec;
          e.stateT = 0;
        }
      }
    } else if (e.state === 'deflect') {
      e.stateTimer -= dt;
      e.stateT = 1 - Math.max(0, e.stateTimer / e.stateDur);
      e.vx *= Math.pow(0.08, dt);
      e.vz *= Math.pow(0.08, dt);

      if (e.stateTimer <= 0) {
        if (e.deflectRiposte && dist < arch.attackRange && !(arch.minReach && dist < arch.minReach) && !this.finished) {
          e.deflectRiposte = false;
          this._startEnemyAttack(true, true);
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

  _startEnemyAttack(isCombo = false, isRiposte = false) {
    const e = this.enemy;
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
    const tunnelSlow = this._hasPassive('tunnel_gaze') ? 1.14 : 1.0;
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
    const bleed = this._hasPassive('glass_edge') ? Math.round(rawBleed * 1.45) : rawBleed;
    p.maxStamina = Math.max(0, p.maxStamina - bleed);
    p.fatigue = Math.min(p.fatigue || 0, Math.max(0, p.maxStamina - 18));
    p.stamina = Math.max(0, Math.min(this._breathCap(), p.stamina - bleed * 1.1));
    p.staminaRegenDelay = 0.9;

    this.hitStop = 0.075;
    this.cameraShake = 0.92;
    this.cb.onPlayerHit?.(p.x, p.z, dirX, dirZ, bleed);

    if (p.maxStamina <= 0) {
      p.hp = 0;
      this.finished = true;
      this.deathT = 0;
      this.deathSide = Math.cos(angleForFall) >= 0 ? 1 : -1;
      this.cb.onCallout?.('敗', 'red');
      clearTimeout(this._endTimer);
      this._endTimer = setTimeout(() => {
        if (this.finished) this.cb.onDuelEnd?.();
      }, 1350);
    } else {
      this.cb.onCallout?.('深手', 'red');
    }
  }

  _resolveEnemyAttackHit() {
    const p = this.player;
    const e = this.enemy;
    const atk = e.currentAttack;
    if (!atk) return;

    if (this.distance > atk.reach || p.invuln > 0) return;
    // Close-range dead zone:
    // - For wide sweeps (!isThrust), stepping inside < minReach dodges past the spearhead cleanly.
    // - For straight thrusts (isThrust), only safe if you were ALREADY inside before the thrust launched;
    //   charging face-first into an oncoming spear thrust impales you!
    if (atk.minReach && this.distance < atk.minReach) {
      if (!atk.isThrust || (e.strikeStartDist ?? this.distance) < atk.minReach) {
        return;
      }
    }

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
          this._triggerPerfectParry();
          return;
        }
        // Heavy weapons (Odachi) shove back a static held guard and tax stamina (resisted by Iron Tsuba / Lead Sandals)
        if ((atk.weight || 1.0) >= 1.5 && !this._hasPassive('iron_tsuba')) {
          p.stamina = Math.max(0, p.stamina - 16);
          p.staminaRegenDelay = Math.max(p.staminaRegenDelay, 0.75);
          if (!this._hasPassive('lead_sandals')) {
            this._impulsePlayerForward(-2.4);
          }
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

    // Death by a thousand cuts: every wound permanently bleeds down maxStamina
    const bleed = Math.round(22 * (atk.weight || 1.0));
    const hitDx = p.x - e.x;
    const hitDz = p.z - e.z;
    const hitLen = Math.hypot(hitDx, hitDz) || 1;
    this._applyPlayerDamage(bleed, hitDx / hitLen, hitDz / hitLen, atk ? atk.angle : 0);
  }

  _resolveArenaConstraints() {
    const p = this.player;
    const e = this.enemy;

    const dx = p.x - e.x;
    const dz = p.z - e.z;
    const d = Math.hypot(dx, dz);
    if (d < MIN_SEPARATION && d > 0.001 && e.state !== 'defeated') {
      const push = (MIN_SEPARATION - d) * 0.5;
      const nx = dx / d;
      const nz = dz / d;
      p.x += nx * push;
      p.z += nz * push;
      e.x -= nx * push;
      e.z -= nz * push;
    }

    for (const f of [p, e]) {
      const r = Math.hypot(f.x, f.z);
      if (r > ARENA_RADIUS) {
        f.x = (f.x / r) * ARENA_RADIUS;
        f.z = (f.z / r) * ARENA_RADIUS;
      }
    }
  }
}
