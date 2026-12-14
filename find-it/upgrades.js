/**
 * Upgrade definitions, formulas, and number formatting for Find It (v4: 10M Pixels).
 * - 10 distinct Orb archetypes
 * - 20 Power upgrades
 * - 10 permanent Gold Relic Perks
 */

export function formatNum(n) {
  if (!Number.isFinite(n)) return '0';
  const abs = Math.abs(n);
  if (abs < 1000) return Math.floor(n).toString();
  if (abs < 1e6) return (n / 1e3).toFixed(abs < 1e4 ? 2 : 1).replace(/\.0+$/, '') + 'K';
  if (abs < 1e9) return (n / 1e6).toFixed(abs < 1e7 ? 2 : 1).replace(/\.0+$/, '') + 'M';
  if (abs < 1e12) return (n / 1e9).toFixed(abs < 1e10 ? 2 : 1).replace(/\.0+$/, '') + 'B';
  if (abs < 1e15) return (n / 1e12).toFixed(abs < 1e13 ? 2 : 1).replace(/\.0+$/, '') + 'T';
  if (abs < 1e18) return (n / 1e15).toFixed(abs < 1e16 ? 2 : 1).replace(/\.0+$/, '') + 'Qa';
  if (abs < 1e21) return (n / 1e18).toFixed(abs < 1e19 ? 2 : 1).replace(/\.0+$/, '') + 'Qi';
  return n.toExponential(2).replace('+', '');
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
    tag: 'Kinetic Orb',
    desc: 'Agile orb that chips blocks on impact.',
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
    desc: 'Heavy orb that splashes shockwave damage into surrounding blocks.',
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
    desc: 'Drifting gravity orb that continuously chews a ring around itself.',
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
    tag: '+38% DMG',
    desc: 'Increases erosion damage of all orbs.',
    color: '#f97316',
    baseCost: 12,
    growth: 1.44,
    max: 40,
  },
  {
    id: 'speed',
    name: 'Velocity',
    tag: '+14% SPD',
    desc: 'Boosts movement speed of all orbs.',
    color: '#38bdf8',
    baseCost: 15,
    growth: 1.46,
    max: 25,
  },
  {
    id: 'tap',
    name: 'Touch Chisel',
    tag: '+Tap DMG',
    desc: 'Stronger manual tap carving on lit blocks.',
    color: '#f43f5e',
    baseCost: 15,
    growth: 1.42,
    max: 30,
  },
  {
    id: 'value',
    name: 'Pixel Purity',
    tag: '×1.38 px',
    desc: 'Exponentially multiplies pixels earned from every mined block.',
    color: '#facc15',
    baseCost: 30,
    growth: 1.54,
    max: 30,
  },
  {
    id: 'radius',
    name: 'Splash Radius',
    tag: '+Splash',
    desc: 'Adds & widens splash erosion on orb impacts.',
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
    desc: 'More lightning jumps & reach for Arc orbs.',
    color: '#60a5fa',
    baseCost: 420,
    growth: 1.7,
    max: 10,
  },
  {
    id: 'echoStrike',
    name: 'Kinetic Echo',
    tag: '+8% Double',
    desc: 'Chance for any orb impact to strike twice.',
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
    tag: '+2 Length',
    desc: 'Longer piercing plasma beams for Laser orbs.',
    color: '#38bdf8',
    baseCost: 2400,
    growth: 1.7,
    max: 10,
  },
  {
    id: 'novaCharge',
    name: 'Fast Fusion',
    tag: '+Nova Rate',
    desc: 'Nova orbs detonate faster with stronger blasts.',
    color: '#f97316',
    baseCost: 6000,
    growth: 1.72,
    max: 8,
  },
  {
    id: 'splitCount',
    name: 'Prism Shards',
    tag: '+1 Spark',
    desc: 'More mini-sparks & longer life for Splitter orbs.',
    color: '#c084fc',
    baseCost: 14000,
    growth: 1.75,
    max: 8,
  },
  {
    id: 'vortexPull',
    name: 'Event Horizon',
    tag: '+Aura',
    desc: 'Wider, stronger gravity chew radius for Vortex orbs.',
    color: '#2dd4bf',
    baseCost: 32000,
    growth: 1.76,
    max: 8,
  },
  {
    id: 'deflectorCap',
    name: 'Deflector Bays',
    tag: '+1 Pad',
    desc: 'Allows placing an extra bounce Deflector in caverns.',
    color: '#38bdf8',
    baseCost: 45,
    growth: 2.1,
    max: 6,
  },
  {
    id: 'deflectorCd',
    name: 'Fast Capacitors',
    tag: '-12% CD',
    desc: 'Recharges bounced Deflector pads faster.',
    color: '#67e8f9',
    baseCost: 65,
    growth: 1.65,
    max: 10,
  },
];

export const RELIC_PERKS = [
  {
    id: 'crit',
    name: 'Prismatic Crit',
    tag: '+6% Crit',
    desc: 'Chance for critical damage & double pixel burst.',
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
    growth: 1.58,
    max: 10,
  },
  {
    id: 'greed',
    name: 'Excavator Greed',
    tag: '×1.45 Yield',
    desc: 'Permanent compounding multiplier to all pixel & relic rewards.',
    color: '#facc15',
    baseCost: 3,
    growth: 1.68,
    max: 14,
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
    growth: 1.75,
    max: 8,
  },
  {
    id: 'cheapOrbs',
    name: 'Orb Foundry',
    tag: '-6% Cost',
    desc: 'Permanently reduces the pixel cost of all Orbs.',
    color: '#fb923c',
    baseCost: 4,
    growth: 1.7,
    max: 10,
  },
  {
    id: 'cheapPower',
    name: 'Power Efficiency',
    tag: '-6% Cost',
    desc: 'Permanently reduces the pixel cost of all Power upgrades.',
    color: '#60a5fa',
    baseCost: 4,
    growth: 1.7,
    max: 10,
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
    tag: '+1 Orb',
    desc: 'Grants extra Bouncers queued at the start of every new stage.',
    color: '#2dd4bf',
    baseCost: 6,
    growth: 1.85,
    max: 6,
  },
];

export function getUpgradeCost(def, level, saveData = null) {
  const effectiveLvl = def.id === 'bouncer' ? Math.max(0, level - 1) : level;
  let discount = 1;
  let stageCostMult = 1;
  if (saveData) {
    const stage = Math.max(1, saveData.stage || 1);
    stageCostMult = Math.pow(2.4, stage - 1);
    if (saveData.perks) {
      const isBall = BALL_UPGRADES.some((b) => b.id === def.id);
      const perkLvl = isBall ? saveData.perks.cheapOrbs || 0 : saveData.perks.cheapPower || 0;
      discount = Math.pow(0.94, perkLvl);
    }
  }
  return Math.max(1, Math.floor(def.baseCost * stageCostMult * Math.pow(def.growth, effectiveLvl) * discount));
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
      cutter: `High-speed rotary saw bot. When it breaks a block, it slices straight through into the next layer (currently ${2 + stats.pierceBonus} pierces before bouncing).`,
      smasher: `Heavy seismic hammer bot. Every impact sends a shockwave across surrounding blocks (blast scale ${(stats.shockMult * 100).toFixed(0)}%).`,
      arc: `Charged probe that fires jagged chain lightning on impact, jumping across ${stats.arcJumps} nearby blocks (preferring mineral veins & relics).`,
      corroder: `Acid spore bot that coats hit blocks in dissolving corrosion. Spreads organically for 2–4 hops and then dissipates cleanly.`,
      laser: `Plasma beam bot that fires a straight piercing beam ${stats.laserLen} blocks deep into the wall on every bounce.`,
      drill: `Heavy deep-boring drone. Tunnels straight forward through ${4 + stats.pierceBonus} consecutive solid blocks before deflecting.`,
      nova: `Fusion core bot that charges on each bounce. Every ${stats.novaHitsNeeded} impacts it detonates a massive radial crater (${stats.novaDmgMult.toFixed(1)}× damage).`,
      splitter: `Prism swarm bot. Breaking a block spawns ${stats.splitCount} temporary mini-sparks (lasting ${stats.splitLife.toFixed(1)}s) that zip around chipping extra walls.`,
      vortex: `Slow singularity drone that continuously chews a pulsing gravity ring (${stats.vortexRadius.toFixed(1)}-block radius) around itself as it drifts.`,
    };
    return notes[id] || def.desc;
  }

  if (category === 'power') {
    const notes = {
      power: `Multiplies erosion damage of all dig-bots by +38% per level. Current base damage: ${stats.damage.toFixed(1)} per hit.`,
      speed: `Increases movement speed of all dig-bots by +14% per level. Current speed multiplier: ${(stats.speedMult * 100).toFixed(0)}%.`,
      tap: `Makes manual taps on lit frontier blocks hit harder (+40% per level). Current tap damage: ${stats.tapDamage.toFixed(1)}.`,
      value: `Exponentially multiplies pixels (px) earned from every broken block by ×1.38 per level. Current total yield multiplier: ${stats.valueMult.toFixed(2)}×.`,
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
      deflectorCap: `Increases how many single-use bounce Deflector pads you can hold at once. Current capacity: ${stats.maxDeflectors} pads.`,
      deflectorCd: `Recharges consumed Deflector pad slots 12% faster per level. Current recharge time: ${stats.deflectorCooldown.toFixed(1)}s.`,
    };
    return notes[id] || def.desc;
  }

  // Relic Perks
  const notes = {
    crit: `Permanent +6% chance for any hit to deal ${stats.critMult.toFixed(1)}× damage and double pixels. Current crit chance: ${(stats.critChance * 100).toFixed(0)}%.`,
    sonar: `Widens the proximity sonar radar that pings when you dig near buried Relics or the Legendary Artifact. Current range: ${stats.sonarRadius} blocks.`,
    greed: `Permanent compounding ×1.45 multiplier per level to all mined pixels and relic payouts across all dig sites (level ${p.greed || 0}).`,
    overdrive: `Charges the Overdrive bar 20% faster and extends Overdrive duration (+1.2s/lvl). Current duration: ${stats.overdriveDuration.toFixed(1)}s.`,
    offline: `Increases offline virtual px efficiency (+10%/lvl) and extends the max away cap by +2 hours per level (current cap: ${8 + (p.offline || 0) * 2}h).`,
    relicLuck: `Awards +${stats.relicGoldBonus} bonus Gold ✦ every time you unearth a Relic or Legendary Artifact.`,
    cheapOrbs: `Permanently reduces the pixel cost of all Orb purchases by 6% per level (compounding).`,
    cheapPower: `Permanently reduces the pixel cost of all Power upgrades by 6% per level (compounding).`,
    goldenSight: `Periodically emits a golden beacon pulse at the dig site's Legendary Artifact so you can steer toward it with Deflectors.`,
    starterBoost: `Grants +${stats.starterBonusOrbs} extra Bouncer dig-bots queued at the start of every new dig site.`,
  };
  return notes[id] || def.desc;
}

export function computeStats(saveData) {
  const u = saveData.upgrades;
  const p = saveData.perks;
  const stageIdx = Math.max(0, (saveData.stage || 1) - 1);
  // Permanent Dig Mastery keeps starting pocket breakable on deeper sites while rock HP (2.6^s) still outpaces it
  const stageDmgMastery = Math.pow(1.45, stageIdx);
  const greedMult = Math.pow(1.45, p.greed || 0);
  const valueMult = Math.pow(1.38, u.value || 0) * greedMult;

  return {
    damage: 1 * stageDmgMastery * Math.pow(1.38, u.power || 0),
    speedMult: 1 + (u.speed || 0) * 0.14,
    splashRadius: (u.radius || 0) > 0 ? 0.85 + (u.radius - 1) * 0.28 : 0,
    tapDamage: 1.6 * stageDmgMastery * Math.pow(1.4, u.tap || 0),
    tapSplash: (u.tapSplash || 0) > 0 ? 0.9 + (u.tapSplash - 1) * 0.25 : 0,
    valueMult,
    veinMult: 1 + (u.veinBonus || 0) * 0.5,
    critChance: Math.min(0.7, 0.05 + (p.crit || 0) * 0.06),
    critMult: 3 + (u.critDmg || 0) * 0.6,
    pierceBonus: u.pierce || 0,
    shockMult: 1 + (u.shockSize || 0) * 0.25,
    arcJumps: 3 + (u.arcJumps || 0),
    arcRange: 3.2 + (u.arcJumps || 0) * 0.45,
    acidDpsMult: 1 + (u.acidSpread || 0) * 0.35,
    acidSpreadChance: Math.min(0.92, 0.55 + (u.acidSpread || 0) * 0.04),
    laserLen: 4 + (u.laserLen || 0) * 2,
    novaHitsNeeded: Math.max(2, 6 - Math.floor((u.novaCharge || 0) / 2)),
    novaDmgMult: 2.2 + (u.novaCharge || 0) * 0.45,
    splitCount: 2 + Math.floor((u.splitCount || 0) / 2),
    splitLife: 1.6 + (u.splitCount || 0) * 0.3,
    vortexRadius: 1.6 + (u.vortexPull || 0) * 0.3,
    vortexDpsMult: 1.1 + (u.vortexPull || 0) * 0.35,
    deepBreachMult: 1 + (u.wallBreaker || 0) * 0.25,
    comboBonusPerStack: (u.comboMult || 0) * 0.03,
    echoChance: Math.min(0.8, (u.echoStrike || 0) * 0.08),
    odSpeedMult: 2.1 + (u.odPower || 0) * 0.14,
    odYieldMult: 2.0 + (u.odPower || 0) * 0.25,
    sonarRadius: 8 + (p.sonar || 0) * 4,
    overdriveDuration: 7.5 + (p.overdrive || 0) * 1.2,
    overdriveChargeMult: 1 + (p.overdrive || 0) * 0.2,
    relicGoldBonus: p.relicLuck || 0,
    goldenSightLevel: p.goldenSight || 0,
    starterBonusOrbs: p.starterBoost || 0,
    maxDeflectors: 2 + (u.deflectorCap || 0),
    deflectorCooldown: Math.max(1.8, 8.0 * Math.pow(0.88, u.deflectorCd || 0)),
  };
}
