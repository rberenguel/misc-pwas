/* --- COURT SURFACES & PHYSICS CONFIGURATION --- */

export const SURFACES = {
  hard: {
    id: 'hard',
    name: 'HARD',
    flightDurationMult: 1.0,
    postBounceCarryMult: 1.0,
    topspinKickMult: 1.0,
    sliceSkidMult: 1.0,
    dropCarryMult: 1.0,
    sprintSpeedMult: 1.0,
    serveAceReachMult: 1.0,
    slideFactor: 0.0,
    momentumPenaltyMult: 1.0,
    persistentBallMarks: false,
    skidMarks: false,
    grassScuffs: false,
    accMods: {
      topspin: 0,
      slice: 0,
      flatServe: 0,
      drop: 0
    },
    artifactTheme: {
      bgTop: '#060911',
      bgMid: '#0a0e19',
      bgBot: '#05070e',
      courtTop: '#0a101d',
      courtMid: '#0f172a',
      courtBot: '#0a101d',
      accent: '#00f0ff',
      net: '#38bdf8',
      line: '#ffffff',
      tramline: 'rgba(255, 255, 255, 0.35)'
    }
  },

  clay: {
    id: 'clay',
    name: 'CLAY',
    // Slower court: longer rallies, high topspin bounce, brutal drops, sliding footwork
    flightDurationMult: 1.18,
    postBounceCarryMult: 0.90,
    topspinKickMult: 1.55,
    sliceSkidMult: 0.80,
    dropCarryMult: 0.72,
    sprintSpeedMult: 0.91,
    serveAceReachMult: 1.18,
    slideFactor: 0.24,
    momentumPenaltyMult: 1.15,
    persistentBallMarks: true,
    skidMarks: true,
    grassScuffs: false,
    accMods: {
      topspin: +0.04,
      slice: -0.02,
      flatServe: -0.05,
      drop: +0.04
    },
    artifactTheme: {
      bgTop: '#160605',
      bgMid: '#200907',
      bgBot: '#120504',
      courtTop: '#5b1811',
      courtMid: '#6b1d14',
      courtBot: '#54150f',
      accent: '#f97316',
      net: '#f5efe6',
      line: '#f8f3ec',
      tramline: 'rgba(248, 243, 236, 0.4)'
    }
  },

  grass: {
    id: 'grass',
    name: 'GRASS',
    // Fast low-bouncing court: lethal flat serves, knife slices skid low, sharp wrong-footing
    flightDurationMult: 0.86,
    postBounceCarryMult: 1.18,
    topspinKickMult: 0.72,
    sliceSkidMult: 1.55,
    dropCarryMult: 0.88,
    sprintSpeedMult: 1.02,
    serveAceReachMult: 0.86,
    slideFactor: 0.06,
    momentumPenaltyMult: 1.25,
    persistentBallMarks: false,
    skidMarks: false,
    grassScuffs: true,
    accMods: {
      topspin: -0.03,
      slice: +0.05,
      flatServe: +0.05,
      drop: +0.02
    },
    artifactTheme: {
      bgTop: '#040e08',
      bgMid: '#07170d',
      bgBot: '#030a06',
      courtTop: '#0e2d1a',
      courtMid: '#133a22',
      courtBot: '#0d2918',
      accent: '#4ade80',
      net: '#e2f5e9',
      line: '#f4fbf6',
      tramline: 'rgba(244, 251, 246, 0.38)'
    }
  }
};

export function normalizeSurfaceKey(raw) {
  if (!raw || typeof raw !== 'string') return 'hard';
  const key = raw.trim().toLowerCase();
  return SURFACES[key] ? key : 'hard';
}

export function getSurfaceFromUrl() {
  if (typeof window === 'undefined' || !window.location) return 'hard';
  try {
    const params = new URLSearchParams(window.location.search);
    const param = params.get('surface');
    if (param) return normalizeSurfaceKey(param);
  } catch (e) {}
  return 'hard';
}

export function getSurfaceConfig(surfaceKey = 'hard') {
  return SURFACES[normalizeSurfaceKey(surfaceKey)] || SURFACES.hard;
}

export function applySurfaceTheme(surfaceKey = 'hard') {
  const key = normalizeSurfaceKey(surfaceKey);
  if (typeof document !== 'undefined' && document.body) {
    document.body.dataset.surface = key;
    document.body.classList.remove('surface-hard', 'surface-clay', 'surface-grass');
    document.body.classList.add(`surface-${key}`);
  }
  return getSurfaceConfig(key);
}
