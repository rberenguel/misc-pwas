/* --- LOCALSTORAGE SAVE / RESUME ENGINE --- */
import { CARD_LIBRARY } from './cards.js';
import { gameState } from './state.js';
import { getTournamentRound, DEFAULT_DRAW, OPPONENT_ROSTER } from './opponents.js';
import { normalizeSurfaceKey } from './surfaces.js';

const SAVE_KEY = 'spin_match_save_v1';
const TUTORIAL_KEY = 'spin_seen_tutorial_v1';

const SERIALIZED_KEYS = [
  'surface',
  'tournamentMode',
  'tournamentRound',
  'tournamentDraw',
  'tournamentHistory',
  'playerScore',
  'cpuScore',
  'playerGames',
  'cpuGames',
  'pointsPlayed',
  'currentServer',
  'serveAttempt',
  'turn',
  'playerCondition',
  'cpuCondition',
  'stamina',
  'maxStamina',
  'cpuStamina',
  'playerPos',
  'playerNormCoords',
  'cpuPos',
  'cpuNormCoords',
  'ballPos',
  'ballNormCoords',
  'playerMasterServeDeck',
  'playerMasterRallyDeck',
  'playerServeDeck',
  'playerServeDiscard',
  'playerRallyDeck',
  'playerRallyDiscard',
  'cpuServeDeck',
  'cpuServeDiscard',
  'cpuRallyDeck',
  'cpuRallyDiscard',
  'playerHand',
  'cpuHand',
  'rallyLength',
  'lastShotSpeed',
  'lastShotTag',
  'distanceMoved',
  'spinMomentum',
  'playerRecoveryDirX',
  'cpuRecoveryDirX',
  'playerLastSprintDirX',
  'cpuLastSprintDirX',
  'playerMomentumPenalty',
  'cpuMomentumPenalty',
  'playerStrokeWing',
  'cpuStrokeWing',
  'discardUsedThisTurn',
  'matchStats',
  'grassWear'
];

function sanitizeCardList(list) {
  if (!Array.isArray(list)) return [];
  return list.filter(k => typeof k === 'string' && Boolean(CARD_LIBRARY[k]));
}

export function hasSeenTutorial() {
  try {
    return localStorage.getItem(TUTORIAL_KEY) === '1';
  } catch (e) {
    return false;
  }
}

export function markTutorialSeen() {
  try {
    localStorage.setItem(TUTORIAL_KEY, '1');
  } catch (e) {}
}

export function saveGameState(extra = {}) {
  try {
    const payload = {
      version: 1,
      savedAt: Date.now(),
      pendingPhase: extra.pendingPhase || null
    };

    SERIALIZED_KEYS.forEach((key) => {
      payload[key] = gameState[key];
    });

    // Cap trail & shots cleanly so localStorage stays compact
    payload.gameTrail = Array.isArray(gameState.gameTrail)
      ? gameState.gameTrail.slice(-100)
      : [];
    payload.matchShots = Array.isArray(gameState.matchShots)
      ? gameState.matchShots.slice(-360)
      : [];

    // Avoid saving raw pixel ballPos object (we restore from ballNormCoords or cell id)
    if (payload.ballPos && typeof payload.ballPos === 'object') {
      payload.ballPos = null;
    }

    localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
    return true;
  } catch (e) {
    console.warn('[Storage] Failed to save game state:', e);
    return false;
  }
}

export function loadSavedSnapshot() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || data.version !== 1) return null;
    return data;
  } catch (e) {
    console.warn('[Storage] Failed to read saved state:', e);
    return null;
  }
}

export function getSavedRunSummary() {
  const data = loadSavedSnapshot();
  if (!data) return null;
  const round = getTournamentRound(data.tournamentRound || 0, data.tournamentDraw);
  const surface = normalizeSurfaceKey(data.surface || 'hard').toUpperCase();
  const pg = data.playerGames || 0;
  const cg = data.cpuGames || 0;
  return {
    roundCode: round.code,
    opponentName: round.opponent.name,
    surface,
    tournamentMode: data.tournamentMode || 'hard',
    gamesLabel: `${pg}-${cg}`,
    savedAt: data.savedAt || 0
  };
}

export function restoreGameStateFromSave(snapshot) {
  if (!snapshot) return false;

  gameState.surface = normalizeSurfaceKey(snapshot.surface || 'hard');
  gameState.tournamentMode = (snapshot.tournamentMode === 'tour')
    ? 'tour'
    : normalizeSurfaceKey(snapshot.tournamentMode || snapshot.surface || 'hard');
  gameState.tournamentRound = Math.max(0, Math.min(2, Number(snapshot.tournamentRound) || 0));
  const isValidDrawEntry = (entry) => (
    (typeof entry === 'string' && Boolean(OPPONENT_ROSTER[entry])) ||
    (entry && typeof entry === 'object' && typeof entry.name === 'string' && Array.isArray(entry.serveDeck) && Array.isArray(entry.rallyDeck))
  );
  gameState.tournamentDraw = (Array.isArray(snapshot.tournamentDraw) && snapshot.tournamentDraw.length === 3 && snapshot.tournamentDraw.every(isValidDrawEntry))
    ? [...snapshot.tournamentDraw]
    : [...DEFAULT_DRAW];
  gameState.tournamentHistory = Array.isArray(snapshot.tournamentHistory) ? snapshot.tournamentHistory : [];

  gameState.playerScore = Number(snapshot.playerScore) || 0;
  gameState.cpuScore = Number(snapshot.cpuScore) || 0;
  gameState.playerGames = Number(snapshot.playerGames) || 0;
  gameState.cpuGames = Number(snapshot.cpuGames) || 0;
  gameState.pointsPlayed = Number(snapshot.pointsPlayed) || 0;
  gameState.currentServer = snapshot.currentServer === '1P' ? '1P' : 'CPU';
  gameState.serveAttempt = snapshot.serveAttempt === 2 ? 2 : 1;
  gameState.turn = snapshot.turn || '1P';
  gameState.playerCondition = snapshot.playerCondition || 'NEUTRAL';
  gameState.cpuCondition = snapshot.cpuCondition || 'NEUTRAL';
  gameState.stamina = typeof snapshot.stamina === 'number' ? snapshot.stamina : 3;
  gameState.maxStamina = typeof snapshot.maxStamina === 'number' ? snapshot.maxStamina : 3;
  gameState.cpuStamina = typeof snapshot.cpuStamina === 'number' ? snapshot.cpuStamina : 3;

  gameState.selectedCardKey = null;
  gameState.selectedCardIndex = null;
  gameState.justDrawnCardIndex = null;
  gameState.cpuRevealedCard = null;
  gameState.cpuRevealedCardIndex = null;

  gameState.playerPos = snapshot.playerPos || 'c-ply-dp-l';
  gameState.playerNormCoords = snapshot.playerNormCoords || null;
  gameState.playerCoords = null;
  gameState.cpuPos = snapshot.cpuPos || 'c-opp-dp-r';
  gameState.cpuNormCoords = snapshot.cpuNormCoords || null;
  gameState.cpuCoords = null;
  gameState.ballPos = snapshot.ballPos || null;
  gameState.ballNormCoords = snapshot.ballNormCoords || null;

  const masterServe = sanitizeCardList(snapshot.playerMasterServeDeck);
  const masterRally = sanitizeCardList(snapshot.playerMasterRallyDeck);
  if (masterServe.length > 0) gameState.playerMasterServeDeck = masterServe;
  if (masterRally.length > 0) gameState.playerMasterRallyDeck = masterRally;

  gameState.playerServeDeck = sanitizeCardList(snapshot.playerServeDeck);
  gameState.playerServeDiscard = sanitizeCardList(snapshot.playerServeDiscard);
  gameState.playerRallyDeck = sanitizeCardList(snapshot.playerRallyDeck);
  gameState.playerRallyDiscard = sanitizeCardList(snapshot.playerRallyDiscard);
  gameState.cpuServeDeck = sanitizeCardList(snapshot.cpuServeDeck);
  gameState.cpuServeDiscard = sanitizeCardList(snapshot.cpuServeDiscard);
  gameState.cpuRallyDeck = sanitizeCardList(snapshot.cpuRallyDeck);
  gameState.cpuRallyDiscard = sanitizeCardList(snapshot.cpuRallyDiscard);
  gameState.playerHand = sanitizeCardList(snapshot.playerHand);
  gameState.cpuHand = sanitizeCardList(snapshot.cpuHand);

  gameState.rallyLength = Number(snapshot.rallyLength) || 0;
  gameState.lastShotSpeed = snapshot.lastShotSpeed || 'normal';
  gameState.lastShotTag = snapshot.lastShotTag || 'SERVE';
  gameState.distanceMoved = Number(snapshot.distanceMoved) || 0;
  gameState.spinMomentum = Number(snapshot.spinMomentum) || 0;
  gameState.playerRecoveryDirX = Number(snapshot.playerRecoveryDirX) || 0;
  gameState.cpuRecoveryDirX = Number(snapshot.cpuRecoveryDirX) || 0;
  gameState.playerLastSprintDirX = Number(snapshot.playerLastSprintDirX) || 0;
  gameState.cpuLastSprintDirX = Number(snapshot.cpuLastSprintDirX) || 0;
  gameState.playerMomentumPenalty = snapshot.playerMomentumPenalty || null;
  gameState.cpuMomentumPenalty = snapshot.cpuMomentumPenalty || null;
  gameState.playerStrokeWing = snapshot.playerStrokeWing || 'FOREHAND';
  gameState.cpuStrokeWing = snapshot.cpuStrokeWing || 'FOREHAND';
  gameState.discardUsedThisTurn = Boolean(snapshot.discardUsedThisTurn);
  gameState.discardMode = false;

  gameState.gameTrail = Array.isArray(snapshot.gameTrail) ? snapshot.gameTrail : [];
  gameState.matchShots = Array.isArray(snapshot.matchShots) ? snapshot.matchShots : [];
  gameState.grassWear = Array.isArray(snapshot.grassWear) ? snapshot.grassWear : [];
  gameState.matchStats = snapshot.matchStats || {
    playerAces: 0,
    cpuAces: 0,
    playerWinners: 0,
    cpuWinners: 0,
    playerErrors: 0,
    cpuErrors: 0,
    longestRally: 0,
    totalShots: 0
  };

  return true;
}

export function clearSavedGameState() {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch (e) {}
}
