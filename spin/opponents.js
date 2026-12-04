/* --- TOURNAMENT LADDER & ROTATING OPPONENT ROSTER --- */

export const MATCHES_GAMES_TO_WIN = 3;

export const ROUND_META = [
  { index: 0, code: 'QF', label: 'QUARTERFINAL', tourSurface: 'hard', tier: 'qf' },
  { index: 1, code: 'SF', label: 'SEMIFINAL', tourSurface: 'clay', tier: 'sf' },
  { index: 2, code: 'FINAL', label: 'FINAL', tourSurface: 'grass', tier: 'final' }
];

export const OPPONENT_ROSTER = {
  // --- QF TIER (All-Court / Counterpunchers) ---
  agasio: {
    id: 'agasio',
    tier: 'qf',
    name: 'A. AGASIO',
    shortName: 'AGASIO',
    archetype: 'BASELINE STRIKER',
    serveDeck: ['flat_serve', 'flat_serve', 'slice_serve', 'slice_serve', 't_cannon_serve'],
    rallyDeck: [
      'crosscourt_drive', 'crosscourt_drive', 'topspin', 'topspin',
      'inside_out_laser', 'control_slice', 'disguised_drop', 'crosscourt_drive',
      'running_slap', 'emergency_slice'
    ],
    aiProfile: { aggression: 0.52, cornerThreshold: 0.70, dropBias: 0.22, sliceBias: 0.20, topspinBias: 0.45, firstServeRisk: 0.56 },
    skillMod: 0.0
  },
  murro: {
    id: 'murro',
    tier: 'qf',
    name: 'A. MURRO',
    shortName: 'MURRO',
    archetype: 'COUNTERPUNCHER',
    serveDeck: ['slice_serve', 'slice_serve', 'flat_serve', 'kick_twist_serve', 't_cannon_serve'],
    rallyDeck: [
      'crosscourt_drive', 'crosscourt_drive', 'control_slice', 'control_slice',
      'moonball_lob', 'moonball_lob', 'disguised_drop', 'topspin',
      'emergency_slice', 'control_slice'
    ],
    aiProfile: { aggression: 0.38, cornerThreshold: 0.74, dropBias: 0.38, sliceBias: 0.52, topspinBias: 0.30, firstServeRisk: 0.50 },
    skillMod: 0.0
  },
  henault: {
    id: 'henault',
    tier: 'qf',
    name: 'J. HENAULT',
    shortName: 'HENAULT',
    archetype: 'ALL-COURT CRAFT',
    serveDeck: ['slice_serve', 'slice_serve', 'kick_twist_serve', 'flat_serve', 'flat_serve'],
    rallyDeck: [
      'control_slice', 'control_slice', 'crosscourt_drive', 'crosscourt_drive',
      'topspin', 'topspin', 'disguised_drop', 'feather_drop',
      'moonball_lob', 'emergency_slice'
    ],
    aiProfile: { aggression: 0.48, cornerThreshold: 0.69, dropBias: 0.42, sliceBias: 0.55, topspinBias: 0.40, firstServeRisk: 0.58 },
    skillMod: 0.01
  },
  huwett: {
    id: 'huwett',
    tier: 'qf',
    name: 'L. HUWETT',
    shortName: 'HUWETT',
    archetype: 'RETRIEVER',
    serveDeck: ['slice_serve', 'slice_serve', 'flat_serve', 'flat_serve', 'kick_twist_serve'],
    rallyDeck: [
      'crosscourt_drive', 'crosscourt_drive', 'crosscourt_drive', 'topspin',
      'control_slice', 'control_slice', 'moonball_lob', 'disguised_drop',
      'emergency_slice', 'running_slap'
    ],
    aiProfile: { aggression: 0.42, cornerThreshold: 0.73, dropBias: 0.25, sliceBias: 0.35, topspinBias: 0.36, firstServeRisk: 0.52 },
    skillMod: 0.0
  },

  // --- SF TIER (Spin Grinders / Clay Masters) ---
  natal: {
    id: 'natal',
    tier: 'sf',
    name: 'R. NATAL',
    shortName: 'NATAL',
    archetype: 'HEAVY SPIN',
    serveDeck: ['kick_twist_serve', 'kick_twist_serve', 'slice_serve', 'slice_serve', 'flat_serve'],
    rallyDeck: [
      'heavy_looper', 'heavy_looper', 'topspin', 'topspin',
      'crosscourt_drive', 'disguised_drop', 'feather_drop', 'control_slice',
      'moonball_lob', 'emergency_slice'
    ],
    aiProfile: { aggression: 0.60, cornerThreshold: 0.66, dropBias: 0.52, sliceBias: 0.32, topspinBias: 0.82, firstServeRisk: 0.68 },
    skillMod: 0.02
  },
  borgen: {
    id: 'borgen',
    tier: 'sf',
    name: 'B. BORGEN',
    shortName: 'BORGEN',
    archetype: 'BASELINE METRONOME',
    serveDeck: ['kick_twist_serve', 'kick_twist_serve', 'flat_serve', 'slice_serve', 'slice_serve'],
    rallyDeck: [
      'heavy_looper', 'heavy_looper', 'heavy_looper', 'topspin',
      'crosscourt_drive', 'crosscourt_drive', 'moonball_lob', 'control_slice',
      'disguised_drop', 'emergency_slice'
    ],
    aiProfile: { aggression: 0.52, cornerThreshold: 0.68, dropBias: 0.30, sliceBias: 0.28, topspinBias: 0.85, firstServeRisk: 0.62 },
    skillMod: 0.02
  },
  kuertz: {
    id: 'kuertz',
    tier: 'sf',
    name: 'G. KUERTZ',
    shortName: 'KUERTZ',
    archetype: 'CLAY ARTIST',
    serveDeck: ['kick_twist_serve', 'slice_serve', 'slice_serve', 't_cannon_serve', 'flat_serve'],
    rallyDeck: [
      'heavy_looper', 'heavy_looper', 'topspin', 'feather_drop',
      'feather_drop', 'disguised_drop', 'control_slice', 'crosscourt_drive',
      'moonball_lob', 'emergency_slice'
    ],
    aiProfile: { aggression: 0.58, cornerThreshold: 0.65, dropBias: 0.65, sliceBias: 0.36, topspinBias: 0.72, firstServeRisk: 0.66 },
    skillMod: 0.02
  },
  swiatko: {
    id: 'swiatko',
    tier: 'sf',
    name: 'I. SWIATKO',
    shortName: 'SWIATKO',
    archetype: 'TEMPO GRINDER',
    serveDeck: ['kick_twist_serve', 'kick_twist_serve', 'flat_serve', 'slice_serve', 't_cannon_serve'],
    rallyDeck: [
      'heavy_looper', 'heavy_looper', 'topspin', 'topspin',
      'inside_out_laser', 'crosscourt_drive', 'disguised_drop', 'control_slice',
      'moonball_lob', 'emergency_slice'
    ],
    aiProfile: { aggression: 0.65, cornerThreshold: 0.65, dropBias: 0.38, sliceBias: 0.26, topspinBias: 0.80, firstServeRisk: 0.70 },
    skillMod: 0.02
  },

  // --- FINAL TIER (All-Time Bosses) ---
  federov: {
    id: 'federov',
    tier: 'final',
    name: 'R. FEDEROV',
    shortName: 'FEDEROV',
    archetype: 'MAESTRO',
    serveDeck: ['t_cannon_serve', 't_cannon_serve', 'slice_serve', 'slice_serve', 'flat_serve'],
    rallyDeck: [
      'inside_out_laser', 'inside_out_laser', 'control_slice', 'control_slice',
      'topspin', 'topspin', 'feather_drop', 'feather_drop',
      'crosscourt_drive', 'running_slap'
    ],
    aiProfile: { aggression: 0.76, cornerThreshold: 0.62, dropBias: 0.45, sliceBias: 0.72, topspinBias: 0.58, firstServeRisk: 0.80 },
    skillMod: 0.04
  },
  jokovin: {
    id: 'jokovin',
    tier: 'final',
    name: 'N. JOKOVIN',
    shortName: 'JOKOVIN',
    archetype: 'ELASTIC WALL',
    serveDeck: ['t_cannon_serve', 'slice_serve', 'slice_serve', 'flat_serve', 'kick_twist_serve'],
    rallyDeck: [
      'crosscourt_drive', 'crosscourt_drive', 'topspin', 'topspin',
      'inside_out_laser', 'control_slice', 'control_slice', 'feather_drop',
      'heavy_looper', 'moonball_lob'
    ],
    aiProfile: { aggression: 0.70, cornerThreshold: 0.64, dropBias: 0.42, sliceBias: 0.56, topspinBias: 0.65, firstServeRisk: 0.74 },
    skillMod: 0.04
  },
  sampran: {
    id: 'sampran',
    tier: 'final',
    name: 'P. SAMPRAN',
    shortName: 'SAMPRAN',
    archetype: 'SERVE CANNON',
    serveDeck: ['t_cannon_serve', 't_cannon_serve', 'flat_serve', 'flat_serve', 'slice_serve'],
    rallyDeck: [
      'inside_out_laser', 'inside_out_laser', 'topspin', 'topspin',
      'control_slice', 'control_slice', 'crosscourt_drive', 'feather_drop',
      'running_slap', 'running_slap'
    ],
    aiProfile: { aggression: 0.82, cornerThreshold: 0.60, dropBias: 0.30, sliceBias: 0.64, topspinBias: 0.52, firstServeRisk: 0.86 },
    skillMod: 0.04
  },
  graffen: {
    id: 'graffen',
    tier: 'final',
    name: 'S. GRAFFEN',
    shortName: 'GRAFFEN',
    archetype: 'SLICE & LASER',
    serveDeck: ['flat_serve', 'flat_serve', 'slice_serve', 'slice_serve', 't_cannon_serve'],
    rallyDeck: [
      'control_slice', 'control_slice', 'control_slice', 'inside_out_laser',
      'inside_out_laser', 'topspin', 'crosscourt_drive', 'feather_drop',
      'disguised_drop', 'running_slap'
    ],
    aiProfile: { aggression: 0.78, cornerThreshold: 0.62, dropBias: 0.36, sliceBias: 0.84, topspinBias: 0.54, firstServeRisk: 0.78 },
    skillMod: 0.04
  }
};

const TIER_POOLS = {
  qf: ['agasio', 'murro', 'henault', 'huwett'],
  sf: ['natal', 'borgen', 'kuertz', 'swiatko'],
  final: ['federov', 'jokovin', 'sampran', 'graffen']
};

// Procedural Tour Qualifiers & Wildcards (filler & occasional Cinderella upset runs)
const QUALIFIER_INITIALS = ['A', 'C', 'D', 'E', 'F', 'H', 'J', 'K', 'L', 'M', 'O', 'P', 'R', 'S', 'T', 'V'];
const QUALIFIER_SURNAMES = [
  'MORETI', 'KOVAL', 'LINDEN', 'DUVAL', 'TANAKA', 'FERRIS', 'SALAZAR', 'BRENNER',
  'SANTOS', 'VARGA', 'CASTEL', 'HOLM', 'ROCCA', 'MEYER', 'PEREZ', 'BAUER',
  'KLEIN', 'SATO', 'COSTA', 'NOVOTNY', 'ROSSI', 'DELGADO', 'BECK', 'SOREN'
];

const QUALIFIER_ARCHETYPES = [
  {
    archetype: 'QUALIFIER · PUSHER',
    serveDeck: ['slice_serve', 'slice_serve', 'flat_serve', 'flat_serve', 'slice_serve'],
    rallyDeck: [
      'crosscourt_drive', 'crosscourt_drive', 'crosscourt_drive', 'moonball_lob',
      'moonball_lob', 'control_slice', 'control_slice', 'emergency_slice',
      'disguised_drop', 'topspin'
    ],
    aiProfile: { aggression: 0.28, cornerThreshold: 0.78, dropBias: 0.22, sliceBias: 0.42, topspinBias: 0.22, firstServeRisk: 0.42 }
  },
  {
    archetype: 'QUALIFIER · SERVE BOT',
    serveDeck: ['t_cannon_serve', 't_cannon_serve', 'flat_serve', 'flat_serve', 'slice_serve'],
    rallyDeck: [
      'topspin', 'topspin', 'running_slap', 'running_slap',
      'crosscourt_drive', 'crosscourt_drive', 'control_slice', 'emergency_slice',
      'disguised_drop', 'moonball_lob'
    ],
    aiProfile: { aggression: 0.62, cornerThreshold: 0.68, dropBias: 0.16, sliceBias: 0.22, topspinBias: 0.48, firstServeRisk: 0.85 }
  },
  {
    archetype: 'QUALIFIER · JUNK-BALLER',
    serveDeck: ['slice_serve', 'slice_serve', 'kick_twist_serve', 'flat_serve', 'slice_serve'],
    rallyDeck: [
      'control_slice', 'control_slice', 'control_slice', 'disguised_drop',
      'disguised_drop', 'moonball_lob', 'crosscourt_drive', 'crosscourt_drive',
      'emergency_slice', 'topspin'
    ],
    aiProfile: { aggression: 0.36, cornerThreshold: 0.74, dropBias: 0.58, sliceBias: 0.72, topspinBias: 0.20, firstServeRisk: 0.50 }
  },
  {
    archetype: 'QUALIFIER · FLAT BASHER',
    serveDeck: ['flat_serve', 'flat_serve', 't_cannon_serve', 'slice_serve', 'flat_serve'],
    rallyDeck: [
      'topspin', 'topspin', 'topspin', 'crosscourt_drive',
      'crosscourt_drive', 'running_slap', 'running_slap', 'control_slice',
      'disguised_drop', 'emergency_slice'
    ],
    aiProfile: { aggression: 0.68, cornerThreshold: 0.66, dropBias: 0.18, sliceBias: 0.18, topspinBias: 0.60, firstServeRisk: 0.72 }
  },
  {
    archetype: 'WILDCARD · TOUCH',
    serveDeck: ['kick_twist_serve', 'slice_serve', 'slice_serve', 'flat_serve', 'flat_serve'],
    rallyDeck: [
      'disguised_drop', 'disguised_drop', 'feather_drop', 'control_slice',
      'control_slice', 'crosscourt_drive', 'crosscourt_drive', 'topspin',
      'moonball_lob', 'emergency_slice'
    ],
    aiProfile: { aggression: 0.44, cornerThreshold: 0.71, dropBias: 0.66, sliceBias: 0.50, topspinBias: 0.30, firstServeRisk: 0.56 }
  }
];

function clampStat(val, min, max) {
  return Math.max(min, Math.min(max, Number(val.toFixed(2))));
}

/**
 * Procedurally generates a tour qualifier / wildcard opponent for a given round tier.
 * Lower-round qualifiers act as slightly looser tour filler; rare SF/FINAL qualifiers
 * represent hot Cinderella upset runs with boosted poise.
 */
export function generateProceduralOpponent(tier = 'qf', usedSurnames = new Set()) {
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const availableSurnames = QUALIFIER_SURNAMES.filter(s => !usedSurnames.has(s));
  const surname = pick(availableSurnames.length > 0 ? availableSurnames : QUALIFIER_SURNAMES);
  usedSurnames.add(surname);

  const initial = pick(QUALIFIER_INITIALS);
  const template = pick(QUALIFIER_ARCHETYPES);

  // Subtle per-player stat jitter so every qualifier feels slightly unique
  const jitter = () => (Math.random() - 0.5) * 0.14;
  const tierAggBoost = tier === 'final' ? 0.12 : (tier === 'sf' ? 0.06 : 0);
  const tierSkill = tier === 'final'
    ? 0.025
    : (tier === 'sf' ? 0.005 : Number((-0.035 + Math.random() * 0.03).toFixed(3)));

  return {
    id: `q_${surname.toLowerCase()}_${Math.floor(Math.random() * 900 + 100)}`,
    tier,
    isQualifier: true,
    name: `${initial}. ${surname}`,
    shortName: surname,
    archetype: tier === 'qf' ? template.archetype : 'UPSET QUALIFIER',
    serveDeck: [...template.serveDeck],
    rallyDeck: [...template.rallyDeck],
    aiProfile: {
      aggression: clampStat(template.aiProfile.aggression + tierAggBoost + jitter(), 0.22, 0.86),
      cornerThreshold: clampStat(template.aiProfile.cornerThreshold - tierAggBoost * 0.5 + jitter() * 0.5, 0.58, 0.82),
      dropBias: clampStat(template.aiProfile.dropBias + jitter(), 0.10, 0.78),
      sliceBias: clampStat(template.aiProfile.sliceBias + jitter(), 0.12, 0.82),
      topspinBias: clampStat(template.aiProfile.topspinBias + jitter(), 0.14, 0.85),
      firstServeRisk: clampStat(template.aiProfile.firstServeRisk + tierAggBoost * 0.5 + jitter(), 0.35, 0.90)
    },
    skillMod: tierSkill
  };
}

export const DEFAULT_DRAW = ['agasio', 'natal', 'federov'];

/**
 * Generates a fresh 3-round draw mixing procedural tour qualifiers/wildcards with legends:
 * - QF: 62% procedural tour qualifier (filler / stylistic test), 38% QF legend
 * - SF: 20% Cinderella upset qualifier, 80% SF legend
 * - FINAL: 8% miracle wildcard finalist, 92% FINAL legend
 */
export function generateTournamentDraw() {
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const usedSurnames = new Set();

  const qfOpp = Math.random() < 0.62
    ? generateProceduralOpponent('qf', usedSurnames)
    : pick(TIER_POOLS.qf);

  const sfOpp = Math.random() < 0.20
    ? generateProceduralOpponent('sf', usedSurnames)
    : pick(TIER_POOLS.sf);

  const finalOpp = Math.random() < 0.08
    ? generateProceduralOpponent('final', usedSurnames)
    : pick(TIER_POOLS.final);

  return [qfOpp, sfOpp, finalOpp];
}

export function resolveOpponentEntry(entry, fallbackIndex = 0) {
  if (typeof entry === 'string' && OPPONENT_ROSTER[entry]) {
    return OPPONENT_ROSTER[entry];
  }
  if (entry && typeof entry === 'object' && entry.name && Array.isArray(entry.serveDeck) && Array.isArray(entry.rallyDeck)) {
    return entry;
  }
  return OPPONENT_ROSTER[DEFAULT_DRAW[fallbackIndex]] || OPPONENT_ROSTER.agasio;
}

export function getTournamentRounds(drawEntries = DEFAULT_DRAW) {
  const safeDraw = (Array.isArray(drawEntries) && drawEntries.length === 3) ? drawEntries : DEFAULT_DRAW;
  return ROUND_META.map((meta, idx) => ({
    ...meta,
    opponent: resolveOpponentEntry(safeDraw[idx], idx)
  }));
}

export const TOURNAMENT_ROUNDS = getTournamentRounds(DEFAULT_DRAW);

export function getTournamentRound(roundIndex = 0, drawEntries = DEFAULT_DRAW) {
  const rounds = getTournamentRounds(drawEntries);
  const clamped = Math.max(0, Math.min(rounds.length - 1, roundIndex || 0));
  return rounds[clamped];
}

export function getRoundSurface(tournamentMode = 'hard', roundIndex = 0) {
  if (tournamentMode === 'tour') {
    return ROUND_META[Math.max(0, Math.min(ROUND_META.length - 1, roundIndex || 0))].tourSurface;
  }
  if (tournamentMode === 'clay' || tournamentMode === 'grass' || tournamentMode === 'hard') {
    return tournamentMode;
  }
  return 'hard';
}
