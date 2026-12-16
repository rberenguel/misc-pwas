/**
 * Upgrade definitions, formulas, and number formatting for Find It (v4: 10M Pixels).
 * - 10 distinct Orb archetypes
 * - 20 Power upgrades
 * - 10 permanent Gold Relic Perks
 */

import { BF } from './bignum.js';

export function formatNum(n) {
  return BF.from(n).format();
}

export function formatDuration(sec) {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s % 60}s`;
  return `${s}s`;
}

export const BALL_UPGRADES = [
  {
    id: 'bouncer',
    name: 'Bouncer',
    tag: 'Kinetic Bot',
    desc: 'Agile bot that chips blocks on impact.',
    color: '#fb923c',
    baseCost: 8,
    growth: 1.4,
    max: 30,
  },
  {
    id: 'cutter',
    name: 'Cutter',
    tag: 'Razor Disc',
    desc: 'Slices straight through broken blocks into the next layer.',
    color: '#fb7185',
    baseCost: 42,
    growth: 1.46,
    max: 18,
  },
  {
    id: 'smasher',
    name: 'Smasher',
    tag: 'Seismic Hammer',
    desc: 'Heavy bot that splashes shockwave damage into surrounding blocks.',
    color: '#fbbf24',
    baseCost: 130,
    growth: 1.5,
    max: 14,
  },
  {
    id: 'arc',
    name: 'Arc',
    tag: 'Chain Lightning',
    desc: 'Discharges jagged lightning across nearby frontier blocks.',
    color: '#60a5fa',
    baseCost: 320,
    growth: 1.54,
    max: 12,
  },
  {
    id: 'corroder',
    name: 'Corroder',
    tag: 'Acid Spore',
    desc: 'Infects hit blocks with spreading corrosion.',
    color: '#a3e635',
    baseCost: 680,
    growth: 1.56,
    max: 10,
  },
  {
    id: 'laser',
    name: 'Laser',
    tag: 'Plasma Beam',
    desc: 'Fires a piercing beam deep into the wall on every bounce.',
    color: '#38bdf8',
    baseCost: 1500,
    growth: 1.58,
    max: 10,
  },
  {
    id: 'drill',
    name: 'Drill',
    tag: 'Deep Borer',
    desc: 'Bores straight through solid rock before deflecting.',
    color: '#f472b6',
    baseCost: 3400,
    growth: 1.6,
    max: 10,
  },
  {
    id: 'nova',
    name: 'Nova',
    tag: 'Fusion Core',
    desc: 'Charges on each bounce and detonates a huge radial crater.',
    color: '#f97316',
    baseCost: 7800,
    growth: 1.62,
    max: 8,
  },
  {
    id: 'splitter',
    name: 'Splitter',
    tag: 'Prism Swarm',
    desc: 'Breaking blocks spawns mini-sparks that chip nearby walls.',
    color: '#c084fc',
    baseCost: 18000,
    growth: 1.65,
    max: 8,
  },
  {
    id: 'vortex',
    name: 'Vortex',
    tag: 'Singularity',
    desc: 'Drifting gravity bot that continuously chews a ring around itself.',
    color: '#2dd4bf',
    baseCost: 42000,
    growth: 1.68,
    max: 6,
  },
];

export const POWER_UPGRADES = [
  {
    id: 'power',
    name: 'Impact Power',
    tag: '+20% DMG',
    desc: 'Increases erosion damage of all bots.',
    color: '#f97316',
    baseCost: 18,
    growth: 1.62,
    max: 30,
  },
  {
    id: 'speed',
    name: 'Velocity',
    tag: '+10% SPD',
    desc: 'Boosts movement speed of all bots.',
    color: '#38bdf8',
    baseCost: 15,
    growth: 1.46,
    max: 25,
  },
  {
    id: 'tap',
    name: 'Touch Chisel',
    tag: '+24% Tap',
    desc: 'Stronger manual tap carving on lit blocks.',
    color: '#f43f5e',
    baseCost: 18,
    growth: 1.54,
    max: 25,
  },
  {
    id: 'value',
    name: 'Pixel Purity',
    tag: '×1.18 px',
    desc: 'Compounds pixels earned from every mined block.',
    color: '#facc15',
    baseCost: 40,
    growth: 1.78,
    max: 25,
  },
  {
    id: 'radius',
    name: 'Splash Radius',
    tag: '+Splash',
    desc: 'Adds & widens splash erosion on bot impacts.',
    color: '#e879f9',
    baseCost: 55,
    growth: 1.66,
    max: 14,
  },
  {
    id: 'veinBonus',
    name: 'Vein Resonance',
    tag: '+50% Vein',
    desc: 'Extra pixel payout from glowing mineral veins.',
    color: '#fde047',
    baseCost: 75,
    growth: 1.55,
    max: 15,
  },
  {
    id: 'tapSplash',
    name: 'Chisel Shockwave',
    tag: '+Tap Area',
    desc: 'Manual taps splash damage onto adjacent lit blocks.',
    color: '#fb7185',
    baseCost: 90,
    growth: 1.65,
    max: 10,
  },
  {
    id: 'critDmg',
    name: 'Crit Amplifier',
    tag: '+0.6× Crit',
    desc: 'Increases critical hit damage multiplier.',
    color: '#ec4899',
    baseCost: 110,
    growth: 1.58,
    max: 15,
  },
  {
    id: 'pierce',
    name: 'Razor Edge',
    tag: '+1 Pierce',
    desc: 'Extra penetration charges for Cutters & Drills.',
    color: '#f43f5e',
    baseCost: 150,
    growth: 1.72,
    max: 10,
  },
  {
    id: 'shockSize',
    name: 'Seismic Core',
    tag: '+25% Blast',
    desc: 'Widens Smasher & Nova shockwave craters.',
    color: '#fbbf24',
    baseCost: 220,
    growth: 1.68,
    max: 10,
  },
  {
    id: 'comboMult',
    name: 'Momentum Chain',
    tag: '+Combo px',
    desc: 'Rapid consecutive breaks ramp up pixel yield.',
    color: '#fb923c',
    baseCost: 280,
    growth: 1.6,
    max: 12,
  },
  {
    id: 'arcJumps',
    name: 'High Voltage',
    tag: '+1 Jump',
    desc: 'More lightning jumps & reach for Arc bots.',
    color: '#60a5fa',
    baseCost: 420,
    growth: 1.7,
    max: 10,
  },
  {
    id: 'echoStrike',
    name: 'Kinetic Echo',
    tag: '+4.5% Double',
    desc: 'Chance for any bot impact to strike twice.',
    color: '#34d399',
    baseCost: 520,
    growth: 1.68,
    max: 10,
  },
  {
    id: 'acidSpread',
    name: 'Virulent Strain',
    tag: '+35% Acid',
    desc: 'Faster Corroder acid DPS and wider spread.',
    color: '#a3e635',
    baseCost: 800,
    growth: 1.66,
    max: 12,
  },
  {
    id: 'wallBreaker',
    name: 'Deep Breacher',
    tag: '+25% Deep',
    desc: 'Bonus damage against tougher outer-biome strata.',
    color: '#94a3b8',
    baseCost: 1200,
    growth: 1.62,
    max: 15,
  },
  {
    id: 'odPower',
    name: 'Overdrive Surge',
    tag: '+Boost',
    desc: 'Stronger speed & pixel multiplier during Overdrive.',
    color: '#c084fc',
    baseCost: 1600,
    growth: 1.68,
    max: 10,
  },
  {
    id: 'laserLen',
    name: 'Beam Focus',
    tag: '+Length',
    desc: 'Longer piercing plasma beams for Laser bots.',
    color: '#38bdf8',
    baseCost: 2400,
    growth: 1.7,
    max: 10,
  },
  {
    id: 'novaCharge',
    name: 'Fast Fusion',
    tag: '+Nova Rate',
    desc: 'Nova bots detonate faster with stronger blasts.',
    color: '#f97316',
    baseCost: 6000,
    growth: 1.72,
    max: 8,
  },
  {
    id: 'splitCount',
    name: 'Prism Shards',
    tag: '+1 Spark',
    desc: 'More mini-sparks & longer life for Splitter bots.',
    color: '#c084fc',
    baseCost: 14000,
    growth: 1.75,
    max: 8,
  },
  {
    id: 'vortexPull',
    name: 'Event Horizon',
    tag: '+Aura',
    desc: 'Wider, stronger gravity chew radius for Vortex bots.',
    color: '#2dd4bf',
    baseCost: 32000,
    growth: 1.76,
    max: 8,
  },
  {
    id: 'brainCore',
    name: 'Automation Brain',
    tag: '+1 Brain',
    desc: 'Late-game AI core that steers a bot or squad (BFS Widen, DFS Push, Anchor Circle, Hunter, Sweep).',
    color: '#38bdf8',
    baseCost: 38000,
    growth: 2.35,
    max: 10,
  },
  {
    id: 'squadLink',
    name: 'Squad Relay',
    tag: '+Squad Cap',
    desc: 'Links more bots per Automation Brain (max Lv 10 commands entire fleet).',
    color: '#a78bfa',
    baseCost: 62000,
    growth: 2.3,
    max: 10,
  },
  {
    id: 'hyperClock',
    name: 'Hyper-Clock',
    tag: '+25% Clock',
    desc: 'Accelerates excavation simulation speed for deep full-map clears.',
    color: '#34d399',
    baseCost: 52000,
    growth: 2.25,
    max: 12,
  },
  {
    id: 'macroExcav',
    name: 'Macro-Excavator',
    tag: '+Macro AoE',
    desc: 'Late-game seismic bore amplifier widening every bot carve radius for full-circle clears.',
    color: '#fb7185',
    baseCost: 125000,
    growth: 2.35,
    max: 8,
  },
];

export const RELIC_PERKS = [
  {
    id: 'relicMight',
    name: 'Relic Might',
    tag: '×1.18 DMG',
    desc: 'Permanent compounding multiplier to all orb & tap damage.',
    color: '#f97316',
    baseCost: 3,
    growth: 1.62,
    max: 35,
  },
  {
    id: 'crit',
    name: 'Prismatic Crit',
    tag: '+4% Crit',
    desc: 'Chance for critical damage & bonus pixel burst.',
    color: '#fb7185',
    baseCost: 2,
    growth: 1.62,
    max: 10,
  },
  {
    id: 'sonar',
    name: 'Deep Sonar',
    tag: '+Range',
    desc: 'Wider radar pulses reveal buried Relics & Legendary finds.',
    color: '#38bdf8',
    baseCost: 2,
    growth: 1.48,
    max: 25,
  },
  {
    id: 'greed',
    name: 'Excavator Greed',
    tag: '×1.25 Yield',
    desc: 'Permanent compounding multiplier to all pixel & relic rewards.',
    color: '#facc15',
    baseCost: 3,
    growth: 1.55,
    max: 30,
  },
  {
    id: 'overdrive',
    name: 'Overdrive Core',
    tag: '+Charge',
    desc: 'Overdrive charges faster and lasts longer.',
    color: '#c084fc',
    baseCost: 3,
    growth: 1.62,
    max: 10,
  },
  {
    id: 'offline',
    name: 'Idle Matrix',
    tag: '+10% Idle',
    desc: 'Boosts offline virtual px yield and max cap.',
    color: '#4ade80',
    baseCost: 2,
    growth: 1.58,
    max: 8,
  },
  {
    id: 'relicLuck',
    name: 'Relic Magnet',
    tag: '+1 Gold ✦',
    desc: 'Bonus Gold ✦ from every Relic & Legendary find.',
    color: '#fbbf24',
    baseCost: 4,
    growth: 1.56,
    max: 20,
  },
  {
    id: 'cheapOrbs',
    name: 'Bot Foundry',
    tag: '-6% Cost',
    desc: 'Permanently reduces the pixel cost of all Bots.',
    color: '#fb923c',
    baseCost: 4,
    growth: 1.52,
    max: 25,
  },
  {
    id: 'cheapPower',
    name: 'Power Efficiency',
    tag: '-6% Cost',
    desc: 'Permanently reduces the pixel cost of all Power upgrades.',
    color: '#60a5fa',
    baseCost: 4,
    growth: 1.52,
    max: 25,
  },
  {
    id: 'goldenSight',
    name: 'Relic Compass',
    tag: 'Beacon',
    desc: 'Periodically pulses a beacon toward the Legendary artifact.',
    color: '#fde047',
    baseCost: 5,
    growth: 1.8,
    max: 5,
  },
  {
    id: 'starterBoost',
    name: 'Head Start',
    tag: '+1 Bot',
    desc: 'Grants extra Bouncers queued at the start of every new stage.',
    color: '#2dd4bf',
    baseCost: 6,
    growth: 1.85,
    max: 6,
  },
  {
    id: 'chronoDrive',
    name: 'Chrono Drive',
    tag: '+20% Clock',
    desc: 'Permanent excavation clock multiplier for clearing huge circular sites.',
    color: '#34d399',
    baseCost: 12,
    growth: 1.75,
    max: 12,
  },
  {
    id: 'autoBoost',
    name: 'Auto-Overdrive',
    tag: 'Auto ⚡',
    desc: 'Automatically triggers Overdrive when full (+18% charge rate per extra level).',
    color: '#c084fc',
    baseCost: 14,
    growth: 1.85,
    max: 5,
  },
];

export function getUpgradeCost(def, level, saveData = null) {
  const effectiveLvl = def.id === 'bouncer' ? Math.max(0, level - 1) : level;
  let discount = 1;
  let stageCostMult = BF.from(1);
  if (saveData) {
    const stage = Math.max(1, saveData.stage || 1);
    stageCostMult = BF.pow(2.4, stage - 1);
    if (saveData.perks) {
      const isBall = BALL_UPGRADES.some((b) => b.id === def.id);
      const perkLvl = isBall ? saveData.perks.cheapOrbs || 0 : saveData.perks.cheapPower || 0;
      discount = Math.pow(0.94, perkLvl);
    }
  }
  const raw = stageCostMult.mul(BF.pow(def.growth, effectiveLvl)).mul(def.baseCost * discount).floor();
  return raw.gtZero() ? raw : BF.from(1);
}

export function getPerkCost(def, level) {
  return Math.floor(def.baseCost * Math.pow(def.growth, level));
}

export function getUpgradeDetails(category, def, saveData) {
  const stats = computeStats(saveData);
  const u = saveData.upgrades;
  const p = saveData.perks;
  const id = def.id;

  if (category === 'ball') {
    const notes = {
      bouncer: `Agile dig-bot that ricochets off cavern walls and chips away soil blocks. After buying, drag back inside carved space to sling it in any direction.`,
      cutter: `High-speed rotary saw bot. When it breaks a block, it slices straight through into the next layer (currently ${stats.cutterPierce} pierces before bouncing).`,
      smasher: `Heavy seismic hammer bot. Every impact sends a shockwave across surrounding blocks (blast scale ${(stats.shockMult * 100).toFixed(0)}%).`,
      arc: `Charged probe that fires jagged chain lightning on impact, jumping across ${stats.arcJumps} nearby blocks (preferring mineral veins & relics).`,
      corroder: `Acid spore bot that coats hit blocks in dissolving corrosion. Spreads organically for 2–4 hops and then dissipates cleanly.`,
      laser: `Plasma beam bot that fires a straight piercing beam ${stats.laserLen} blocks deep into the wall on every bounce.`,
      drill: `Heavy deep-boring drone. Tunnels straight forward through ${stats.drillPierce} consecutive solid blocks (with gradual torque falloff) before deflecting.`,
      nova: `Fusion core bot that charges on each bounce. Every ${stats.novaHitsNeeded} impacts it detonates a massive radial crater (${stats.novaDmgMult.toFixed(1)}× damage).`,
      splitter: `Prism swarm bot. Breaking a block spawns ${stats.splitCount} temporary mini-sparks (lasting ${stats.splitLife.toFixed(1)}s) that zip around chipping extra walls.`,
      vortex: `Slow singularity drone that continuously chews a pulsing gravity ring (${stats.vortexRadius.toFixed(1)}-block radius) around itself as it drifts.`,
    };
    return notes[id] || def.desc;
  }

  if (category === 'power') {
    const notes = {
      power: `Multiplies erosion damage of all dig-bots by +20% per level. Current base damage: ${formatNum(stats.damage)} per hit.`,
      speed: `Increases movement speed of all dig-bots by +14% per level. Current speed multiplier: ${(stats.speedMult * 100).toFixed(0)}%.`,
      tap: `Makes manual taps on lit frontier blocks hit harder (+24% per level). Current tap damage: ${formatNum(stats.tapDamage)}.`,
      value: `Compounds pixels (px) earned from every broken block by ×1.18 per level. Current total yield multiplier: ${formatNum(stats.valueMult)}×.`,
      radius: `Adds splash erosion around orb impacts so hits chip neighboring blocks too. Current splash radius: ${stats.splashRadius > 0 ? stats.splashRadius.toFixed(2) + ' blocks' : 'single block'}.`,
      veinBonus: `Boosts pixel payout from glowing mineral veins by +50% per level. Current vein bonus: ${stats.veinMult.toFixed(1)}×.`,
      tapSplash: `Lets manual taps splash damage onto adjacent lit blocks. Current tap splash: ${stats.tapSplash > 0 ? stats.tapSplash.toFixed(2) + ' blocks' : 'single block'}.`,
      critDmg: `Increases critical hit damage multiplier by +0.6× per level. Current crit damage: ${stats.critMult.toFixed(1)}×.`,
      pierce: `Adds +1 penetration charge to both Cutters and Drills before they bounce. Current bonus: +${stats.pierceBonus}.`,
      shockSize: `Expands the blast radius of Smasher and Nova shockwaves by +25% per level. Current scale: ${(stats.shockMult * 100).toFixed(0)}%.`,
      comboMult: `Rapid consecutive block breaks build a Momentum Chain (up to 40 stacks), boosting pixel yield. Current bonus: +${(stats.comboBonusPerStack * 100).toFixed(0)}% per stack.`,
      arcJumps: `Adds +1 chain lightning jump and extends jump reach for Arc bots. Current jumps: ${stats.arcJumps} (range ${stats.arcRange.toFixed(1)} blocks).`,
      echoStrike: `Gives every orb impact a chance to trigger an instant free double-hit. Current echo chance: ${(stats.echoChance * 100).toFixed(0)}%.`,
      acidSpread: `Boosts Corroder acid damage (+35%/lvl) and spread chance while still dissipating cleanly. Current acid DPS: ${(stats.acidDpsMult * 100).toFixed(0)}%.`,
      wallBreaker: `Deals +25% bonus damage per level against high-HP deep outer-biome strata. Current deep bonus: ${(stats.deepBreachMult * 100).toFixed(0)}%.`,
      odPower: `Strengthens Overdrive frenzy speed and pixel yield. Current Overdrive: ${stats.odSpeedMult.toFixed(1)}× speed & ${stats.odYieldMult.toFixed(1)}× px.`,
      laserLen: `Extends Laser bot piercing beams by +2 blocks per level. Current beam length: ${stats.laserLen} blocks.`,
      novaCharge: `Reduces bounces needed for Nova detonation and boosts blast damage. Current: every ${stats.novaHitsNeeded} hits for ${stats.novaDmgMult.toFixed(1)}× dmg.`,
      splitCount: `Spawns more mini-sparks from Splitter bots and extends their lifetime. Current: ${stats.splitCount} sparks for ${stats.splitLife.toFixed(1)}s.`,
      vortexPull: `Widens and strengthens the continuous gravity-chew aura around Vortex bots. Current radius: ${stats.vortexRadius.toFixed(1)} blocks.`,
      brainCore: `Unlocks an Automation Brain core (currently ${stats.maxBrains}). Open 🧠 Brains to assign bots/squads to Widen (BFS), Deep Push (DFS), Anchor Circle, Follow Squad, Relic/Vein Hunt, or Rim Sweep.`,
      squadLink: `Expands how many bots each Automation Brain can command simultaneously as a Squad Group (Lv 10 covers all 126 bots). Current squad size: ${stats.squadCap >= 126 ? 'ALL' : stats.squadCap} bot${stats.squadCap > 1 ? 's' : ''}/brain.`,
      hyperClock: `Accelerates excavation simulation clock speed by +25% per level. Current total clock speed: ${stats.simSpeedMult.toFixed(2)}×.`,
      macroExcav: `Adds +0.35 global carve radius per level to all bots & Vortex auras for late-game full-circle excavation. Current bonus: +${stats.macroSplash.toFixed(2)} blocks.`,
    };
    return notes[id] || def.desc;
  }

  // Relic Perks
  const notes = {
    relicMight: `Permanent compounding ×1.18 multiplier per level to all bot and tap damage across all dig sites (level ${p.relicMight || 0}, current ${formatNum(BF.pow(1.18, p.relicMight || 0))}×).`,
    crit: `Permanent +4% chance for any hit to deal ${stats.critMult.toFixed(1)}× damage and 1.5× pixels. Current crit chance: ${(stats.critChance * 100).toFixed(0)}%.`,
    sonar: `Widens the proximity sonar radar that pings when you dig near buried Relics or the Legendary Artifact. Current range: ${stats.sonarRadius} blocks.`,
    greed: `Permanent compounding ×1.25 multiplier per level to all mined pixels and relic payouts across all dig sites (level ${p.greed || 0}).`,
    overdrive: `Charges the Overdrive bar 12% faster and extends Overdrive duration (+0.8s/lvl). Current duration: ${stats.overdriveDuration.toFixed(1)}s.`,
    offline: `Increases offline virtual px efficiency (+10%/lvl) and extends the max away cap by +2 hours per level (current cap: ${8 + (p.offline || 0) * 2}h).`,
    relicLuck: `Awards +${stats.relicGoldBonus} bonus Gold ✦ every time you unearth a Relic or Legendary Artifact.`,
    cheapOrbs: `Permanently reduces the pixel cost of all Bot purchases by 6% per level (compounding).`,
    cheapPower: `Permanently reduces the pixel cost of all Power upgrades by 6% per level (compounding).`,
    goldenSight: `Periodically emits a golden beacon pulse at the dig site's Legendary Artifact so you can steer bots toward it.`,
    starterBoost: `Grants +${stats.starterBonusOrbs} extra Bouncer dig-bots queued at the start of every new dig site.`,
    chronoDrive: `Permanent +20% excavation clock speed per level (stacks with Hyper-Clock). Current total clock: ${stats.simSpeedMult.toFixed(2)}×.`,
    autoBoost: `Unlocks automatic Overdrive triggering (toggleable in 🧠 Brains) and adds +18% Overdrive charge speed per extra level (Lv ${p.autoBoost || 0}/5).`,
  };
  return notes[id] || def.desc;
}

export function computeStats(saveData) {
  const u = saveData.upgrades;
  const p = saveData.perks;
  const stageIdx = Math.max(0, (saveData.stage || 1) - 1);
  // Permanent Dig Mastery + Relic Might keep deeper sites & the outer rim conquerable without single-stage runaway
  const stageDmgMastery = BF.pow(1.45, stageIdx);
  const relicMightMult = BF.pow(1.18, p.relicMight || 0);
  const greedMult = BF.pow(1.25, p.greed || 0);
  const valueMult = BF.pow(1.18, u.value || 0).mul(greedMult);

  const squadCaps = [1, 2, 4, 6, 9, 13, 18, 25, 35, 50, 126];
  const squadCap = squadCaps[Math.min(squadCaps.length - 1, u.squadLink || 0)];
  const macroSplash = (u.macroExcav || 0) * 0.35;
  const baseSplash = (u.radius || 0) > 0 ? 0.65 + (u.radius - 1) * 0.16 : 0;
  const autoBoostLvl = p.autoBoost || 0;

  return {
    damage: stageDmgMastery.mul(relicMightMult).mul(BF.pow(1.2, u.power || 0)),
    speedMult: 1 + (u.speed || 0) * 0.1,
    splashRadius: baseSplash + macroSplash,
    macroSplash,
    tapDamage: stageDmgMastery.mul(relicMightMult).mul(BF.pow(1.24, u.tap || 0)).mul(1.6),
    tapSplash: (u.tapSplash || 0) > 0 ? 0.8 + (u.tapSplash - 1) * 0.2 : 0,
    valueMult,
    veinMult: 1 + (u.veinBonus || 0) * 0.35,
    critChance: Math.min(0.45, 0.04 + (p.crit || 0) * 0.04),
    critMult: 2.0 + (u.critDmg || 0) * 0.3,
    pierceBonus: u.pierce || 0,
    cutterPierce: Math.min(5, 1 + Math.floor((u.pierce || 0) * 0.4)),
    drillPierce: Math.min(7, 3 + Math.floor((u.pierce || 0) * 0.45)),
    shockMult: 1 + (u.shockSize || 0) * 0.12,
    arcJumps: 2 + Math.floor((u.arcJumps || 0) * 0.6),
    arcRange: 2.8 + (u.arcJumps || 0) * 0.35,
    acidDpsMult: 1 + (u.acidSpread || 0) * 0.22,
    acidSpreadChance: Math.min(0.75, 0.42 + (u.acidSpread || 0) * 0.03),
    laserLen: 3 + Math.floor((u.laserLen || 0) * 1.2),
    novaHitsNeeded: Math.max(4, 8 - Math.floor((u.novaCharge || 0) / 2)),
    novaDmgMult: 1.9 + (u.novaCharge || 0) * 0.28,
    splitCount: 2 + Math.floor((u.splitCount || 0) / 2),
    splitLife: 1.5 + (u.splitCount || 0) * 0.22,
    vortexRadius: 1.35 + (u.vortexPull || 0) * 0.15 + macroSplash * 0.65,
    vortexDpsMult: 1.0 + (u.vortexPull || 0) * 0.18,
    deepBreachMult: 1 + (u.wallBreaker || 0) * 0.18,
    comboBonusPerStack: (u.comboMult || 0) * 0.012,
    echoChance: Math.min(0.45, (u.echoStrike || 0) * 0.045),
    odSpeedMult: 1.55 + (u.odPower || 0) * 0.08,
    odYieldMult: 1.45 + (u.odPower || 0) * 0.12,
    sonarRadius: 8 + (p.sonar || 0) * 4,
    overdriveDuration: 6.0 + (p.overdrive || 0) * 0.8,
    overdriveChargeMult: (1 + (p.overdrive || 0) * 0.12) * (1 + Math.max(0, autoBoostLvl - 1) * 0.18),
    autoBoostUnlocked: autoBoostLvl > 0,
    relicGoldBonus: p.relicLuck || 0,
    goldenSightLevel: p.goldenSight || 0,
    starterBonusOrbs: p.starterBoost || 0,
    maxBrains: u.brainCore || 0,
    squadCap,
    simSpeedMult: (1 + (u.hyperClock || 0) * 0.25) * (1 + (p.chronoDrive || 0) * 0.2),
  };
}
