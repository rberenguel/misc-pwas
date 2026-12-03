// TSUBA Phase 3 — Between-Wave Offerings (Blades, Kata, Overloaded Curses, Defective Slips & Triage)

export const BLADE_STATS = {
  katana: {
    reach: 2.52,
    thrustReach: 2.92,
    chamberMult: 1.0,
    staminaCostMult: 1.0,
    moveSpeedMult: 1.0,
    parryLeverage: 1.0,
    guardSinMin: 0.36,
    zeroParryRecoil: false,
    vitalNorm: 0.145,
    grazeLethal: false,
    selfBleedOnSwing: 0
  },
  nodachi: {
    reach: 3.06,
    thrustReach: 3.45,
    chamberMult: 1.32,
    staminaCostMult: 1.28,
    moveSpeedMult: 0.94,
    parryLeverage: 1.35,
    guardSinMin: 0.36,
    zeroParryRecoil: false,
    vitalNorm: 0.145,
    grazeLethal: false,
    selfBleedOnSwing: 0
  },
  wakizashi: {
    reach: 2.08,
    thrustReach: 2.45,
    chamberMult: 0.55,
    staminaCostMult: 0.70,
    moveSpeedMult: 1.18,
    parryLeverage: 0.75,
    guardSinMin: 0.36,
    zeroParryRecoil: false,
    vitalNorm: 0.145,
    grazeLethal: false,
    selfBleedOnSwing: 0
  },
  niten: {
    reach: 2.46,
    thrustReach: 2.86,
    chamberMult: 0.92,
    staminaCostMult: 1.0,
    moveSpeedMult: 1.04,
    parryLeverage: 1.04,
    guardSinMin: 0.20,
    zeroParryRecoil: true,
    vitalNorm: 0.112,
    grazeLethal: false,
    selfBleedOnSwing: 0
  },
  muramasa: {
    reach: 2.58,
    thrustReach: 2.98,
    chamberMult: 0.94,
    staminaCostMult: 1.05,
    moveSpeedMult: 1.02,
    parryLeverage: 1.08,
    guardSinMin: 0.36,
    zeroParryRecoil: false,
    vitalNorm: 0.145,
    grazeLethal: true,
    selfBleedOnSwing: 2.4
  }
};

export const UPGRADE_CATALOG = [
  // --- BLADE REPLACEMENTS ---
  {
    id: 'blade_nodachi',
    bladeId: 'nodachi',
    slot: 'blade',
    kind: 'overloaded',
    seal: '刀',
    kanji: '野太刀',
    name: 'Nodachi',
    pros: ['Long, crushing blade'],
    cons: ['Heavy & slow']
  },
  {
    id: 'blade_wakizashi',
    bladeId: 'wakizashi',
    slot: 'blade',
    kind: 'blade',
    seal: '刀',
    kanji: '脇差',
    name: 'Wakizashi',
    pros: ['Swift blade & steps'],
    cons: ['Short, light reach']
  },
  {
    id: 'blade_niten',
    bladeId: 'niten',
    slot: 'blade',
    kind: 'blade',
    seal: '二',
    kanji: '二天',
    name: 'Twin Blades',
    pros: ['Wide guard · no recoil'],
    cons: ['Narrow lethal line']
  },
  {
    id: 'blade_muramasa',
    bladeId: 'muramasa',
    slot: 'blade',
    kind: 'overloaded',
    seal: '呪',
    kanji: '村正',
    name: 'Muramasa',
    pros: ['Even grazes kill'],
    cons: ['Every swing bleeds you']
  },

  // --- CLEAN KATA (PASSIVES) ---
  {
    id: 'maai_ring',
    slot: 'passive',
    kind: 'kata',
    seal: '型',
    kanji: '間合',
    name: 'Maai Ring',
    pros: ['See blade reach'],
    cons: []
  },
  {
    id: 'kaze_step',
    slot: 'passive',
    kind: 'kata',
    seal: '型',
    kanji: '風歩',
    name: 'Kaze Step',
    pros: ['Dash cancels swings'],
    cons: []
  },
  {
    id: 'mushin',
    slot: 'passive',
    kind: 'kata',
    seal: '型',
    kanji: '無心',
    name: 'Mushin',
    pros: ['Parries prime instant cuts'],
    cons: []
  },
  {
    id: 'iron_tsuba',
    slot: 'passive',
    kind: 'kata',
    seal: '型',
    kanji: '鉄鍔',
    name: 'Iron Tsuba',
    pros: ['Unshakeable guard'],
    cons: []
  },

  // --- OVERLOADED / FORBIDDEN ENHANCEMENTS (Strong power at a steep cost) ---
  {
    id: 'blood_drinker',
    slot: 'passive',
    kind: 'overloaded',
    seal: '狂',
    kanji: '吸血',
    name: 'Blood-Drinker',
    pros: ['Kills heal your blood'],
    cons: ['Stillness stops breath']
  },
  {
    id: 'glass_edge',
    slot: 'passive',
    kind: 'overloaded',
    seal: '狂',
    kanji: '薄刃',
    name: 'Glass Edge',
    pros: ['Faster, longer cuts'],
    cons: ['Wounds bleed deeper']
  },
  {
    id: 'fury_breath',
    slot: 'passive',
    kind: 'overloaded',
    seal: '狂',
    kanji: '鬼気',
    name: 'Fury Breath',
    pros: ['Low breath breaks guards'],
    cons: ['Breath recovers slower']
  },
  {
    id: 'tunnel_gaze',
    slot: 'passive',
    kind: 'overloaded',
    seal: '狂',
    kanji: '一点',
    name: 'Tunnel Gaze',
    pros: ['Slower enemy strikes'],
    cons: ['Slower retreat']
  },

  // --- DEFECTIVE / HARMFUL SLIPS (Destrier-style traps — Pass if wise!) ---
  {
    id: 'chipped_edge',
    slot: 'passive',
    kind: 'defective',
    seal: '疵',
    kanji: '刃毀',
    name: 'Chipped Edge',
    pros: ['Heavier clashes'],
    cons: ['Clean cuts may only graze']
  },
  {
    id: 'lead_sandals',
    slot: 'passive',
    kind: 'defective',
    seal: '厄',
    kanji: '鉛履',
    name: 'Lead Sandals',
    pros: ['Cannot be pushed back'],
    cons: ['Heavy, slow steps']
  },
  {
    id: 'rusted_scabbard',
    slot: 'passive',
    kind: 'defective',
    seal: '疵',
    kanji: '錆鞘',
    name: 'Rusted Scabbard',
    pros: ['Instant breath'],
    cons: ['Sluggish draw']
  },

  // --- BLEED TRIAGE (Repeatable) ---
  {
    id: 'bind_wounds',
    slot: 'triage',
    kind: 'triage',
    seal: '癒',
    kanji: '手当て',
    name: 'Bind Wounds',
    pros: ['Heal blood & breath'],
    cons: []
  }
];

const BY_ID = new Map(UPGRADE_CATALOG.map((u) => [u.id, u]));

export function getUpgradeById(id) {
  return BY_ID.get(id) || null;
}

function pickRandom(arr, excludeIds) {
  const pool = arr.filter((u) => !excludeIds.has(u.id));
  if (pool.length === 0) return null;
  return pool[Math.floor(Math.random() * pool.length)];
}

/**
 * Decides whether to offer a between-wave pair of faded washi cards (returns null to skip silently).
 * - Wave 1: always offers (teaches the system right away)
 * - Pre-boss waves (4, 9, 14...): always offers Bleed Triage vs Major Blade/Overloaded choice
 * - Post-boss waves (5, 10, 15...): always offers a strong Master pair (no pure defects)
 * - Other waves: ~75% chance of an offering; regular pools include Overloaded & occasional Defective traps
 */
export function rollBetweenWaveOffer(waveCleared, player) {
  const isPreBoss = (waveCleared % 5) === 4;
  const isPostBoss = (waveCleared % 5) === 0;

  // Keep pacing brisk & unpredictable: ~25% of non-milestone waves offer nothing at all
  if (waveCleared > 1 && !isPreBoss && !isPostBoss && Math.random() < 0.25) {
    return null;
  }

  const owned = new Set(player.build?.passives || []);
  const currentBlade = player.build?.blade || 'katana';
  const exclude = new Set(owned);
  for (const u of UPGRADE_CATALOG) {
    if (u.slot === 'blade' && u.bladeId === currentBlade) exclude.add(u.id);
  }

  const blades = UPGRADE_CATALOG.filter((u) => u.slot === 'blade');
  const katas = UPGRADE_CATALOG.filter((u) => u.kind === 'kata');
  const overloaded = UPGRADE_CATALOG.filter((u) => u.kind === 'overloaded' && u.slot === 'passive');
  const defectives = UPGRADE_CATALOG.filter((u) => u.kind === 'defective');
  const triage = BY_ID.get('bind_wounds');

  const cards = [];

  if (isPreBoss) {
    // Classic Destrier-style Bleed Triage dilemma right before Iaido Master / Kensei / Warlord
    if (player.maxStamina < 95) {
      cards.push(triage);
      exclude.add(triage.id);
    }
    const majorPool = [...blades, ...overloaded, ...katas];
    while (cards.length < 2) {
      const c = pickRandom(majorPool, exclude);
      if (!c) break;
      cards.push(c);
      exclude.add(c.id);
    }
    return cards.length > 0 ? cards : null;
  }

  if (isPostBoss) {
    // Reward after felling a Master: strong blade or clean/overloaded kata (no defective traps)
    const first = pickRandom([...blades, ...overloaded], exclude) || pickRandom(katas, exclude);
    if (first) {
      cards.push(first);
      exclude.add(first.id);
    }
    const second = pickRandom([...katas, ...overloaded, ...blades], exclude);
    if (second) {
      cards.push(second);
      exclude.add(second.id);
    }
    return cards.length > 0 ? cards : null;
  }

  // Regular wave offering: mix blades, katas, overloaded trade-offs, occasional triage if badly bleeding,
  // and Destrier-style defective slips (~24% chance on one card) so PASS is a real tactical choice!
  const needsHeal = player.maxStamina <= 68 && Math.random() < 0.45;
  if (needsHeal) {
    cards.push(triage);
    exclude.add(triage.id);
  }

  while (cards.length < 2) {
    const r = Math.random();
    let pick = null;
    if (r < 0.24 && waveCleared >= 2) {
      pick = pickRandom(defectives, exclude);
    } else if (r < 0.56) {
      pick = pickRandom(overloaded, exclude);
    } else if (r < 0.80) {
      pick = pickRandom(blades, exclude);
    } else {
      pick = pickRandom(katas, exclude);
    }
    if (!pick) {
      pick = pickRandom([...katas, ...overloaded, ...blades, ...defectives], exclude);
    }
    if (!pick) break;
    cards.push(pick);
    exclude.add(pick.id);
  }

  return cards.length > 0 ? cards : null;
}
