/* --- CPU AI & OPPONENT HAND ENGINE --- */
import { CARD_LIBRARY, calculateDynamicAccuracy } from './cards.js';
import { COURT_CELLS } from './court.js';
import { gameState } from './state.js';
import { getTournamentRound } from './opponents.js';
import { getSurfaceConfig } from './surfaces.js';

function getActiveAiProfile() {
  const round = getTournamentRound(gameState.tournamentRound || 0, gameState.tournamentDraw);
  return (round && round.opponent && round.opponent.aiProfile) || {
    aggression: 0.5,
    cornerThreshold: 0.70,
    dropBias: 0.30,
    sliceBias: 0.35,
    topspinBias: 0.40,
    firstServeRisk: 0.60
  };
}

export function chooseCpuServe() {
  const isSecondServe = (gameState.serveAttempt === 2);
  const hand = Array.isArray(gameState.cpuHand) ? gameState.cpuHand.filter(k => k && CARD_LIBRARY[k]) : [];
  const profile = getActiveAiProfile();
  const surface = getSurfaceConfig(gameState.surface);

  let chosenKey = 'safe_kick_serve';

  if (isSecondServe) {
    // 2nd serve: prioritize safe serve, or kick_twist_serve on clay if aggressive
    if (hand.includes('kick_twist_serve') && surface.id === 'clay' && Math.random() < profile.aggression * 0.4) {
      chosenKey = 'kick_twist_serve';
    } else {
      chosenKey = hand.includes('safe_kick_serve') ? 'safe_kick_serve' : (hand[0] || 'safe_kick_serve');
    }
  } else {
    // 1st serve: score non-safe serves by surface fit & profile risk
    const nonSafe = hand.filter(k => k !== 'safe_kick_serve');
    if (nonSafe.length > 0 && Math.random() < profile.firstServeRisk) {
      let bestKey = nonSafe[0];
      let bestScore = -Infinity;
      nonSafe.forEach(k => {
        const card = CARD_LIBRARY[k];
        if (!card) return;
        const acc = calculateDynamicAccuracy(k, {
          surface: gameState.surface,
          isServe: true,
          serveAttempt: 1,
          stamina: gameState.cpuStamina ?? 3
        }).accuracy;
        let score = acc * 1.1 + (card.speed === 'fast' ? 0.14 : 0.06);
        if (surface.id === 'grass' && (k === 'flat_serve' || k === 't_cannon_serve' || k === 'slice_serve')) score += 0.14;
        if (surface.id === 'clay' && (k === 'kick_twist_serve' || k === 'slice_serve')) score += 0.14;
        score += (Math.random() - 0.5) * 0.18;
        if (score > bestScore) {
          bestScore = score;
          bestKey = k;
        }
      });
      chosenKey = bestKey;
    } else if (hand.length > 0) {
      chosenKey = hand[Math.floor(Math.random() * hand.length)];
    } else {
      chosenKey = 'safe_kick_serve';
    }
  }

  if (!chosenKey || !CARD_LIBRARY[chosenKey]) {
    chosenKey = 'safe_kick_serve';
  }

  gameState.cpuRevealedCard = chosenKey;
  gameState.cpuRevealedCardIndex = Array.isArray(gameState.cpuHand) ? gameState.cpuHand.indexOf(chosenKey) : null;
  console.log('[DEBUG] CPU selected serve card:', chosenKey);
  return chosenKey;
}

export function chooseCpuRally() {
  const hand = Array.isArray(gameState.cpuHand) ? gameState.cpuHand.filter(k => k && CARD_LIBRARY[k]) : [];
  const pCoord = COURT_CELLS[gameState.playerPos] || { col: 1, depth: 1 };
  const cpuCoord = COURT_CELLS[gameState.cpuPos] || { col: 1, depth: 1 };
  const cpuStamina = gameState.cpuStamina ?? 3;
  const profile = getActiveAiProfile();
  const surface = getSurfaceConfig(gameState.surface);

  // Filter playable cards by stamina
  const playable = hand.filter(k => {
    const c = CARD_LIBRARY[k];
    return c && cpuStamina >= c.cost;
  });

  const available = playable.length > 0 ? playable : ['safe_drive'];
  const openSide = pCoord.col === 0 ? 'r' : (pCoord.col === 2 ? 'l' : (Math.random() < 0.5 ? 'l' : 'r'));

  // Helper to evaluate accuracy for a candidate card & corner risk
  const evalAcc = (cardKey, isCornerTarget = false) => calculateDynamicAccuracy(cardKey, {
    surface: gameState.surface,
    distanceMoved: gameState.distanceMoved,
    incomingSpeed: gameState.lastShotSpeed,
    rallyLength: gameState.rallyLength,
    stamina: cpuStamina,
    playerCondition: gameState.cpuCondition,
    isServe: false,
    strokeWing: gameState.cpuStrokeWing || 'FOREHAND',
    isCornerTarget,
    spinMomentum: gameState.spinMomentum || 0,
    momentumPenalty: gameState.cpuMomentumPenalty || null
  }).accuracy;

  let chosenKey = available[0] || 'safe_drive';
  let targetId = 'c-ply-dp-c';

  if (gameState.cpuCondition === 'OPPORTUNITY') {
    if (available.includes('smash_winner')) {
      chosenKey = 'smash_winner';
    } else {
      const attacks = available.filter(k =>
        k === 'inside_out_laser' || k === 'topspin' || k === 'heavy_looper' || k === 'crosscourt_drive'
      );
      chosenKey = attacks.length > 0 ? attacks[0] : available[0];
    }

    const chosenCard = CARD_LIBRARY[chosenKey] || CARD_LIBRARY['safe_drive'];
    if (chosenCard.targets === 'short') {
      targetId = Math.random() < 0.45 ? `c-ply-scn-${openSide}` : `c-ply-sv-${openSide}`;
    } else if (cpuCoord.depth === 0 && Math.random() < 0.45) {
      targetId = `c-ply-sv-${openSide}`;
    } else if (evalAcc(chosenKey, true) >= profile.cornerThreshold && Math.random() < 0.55) {
      targetId = `c-ply-cn-${openSide}`;
    } else {
      targetId = `c-ply-dp-${openSide}`;
    }
  } else if (gameState.cpuCondition === 'SCRAMBLE') {
    // Under pressure: prioritize high-margin defensive resets or pace-absorbing knife slice
    const defOptions = available.filter(k =>
      k === 'moonball_lob' || k === 'emergency_slice' || k === 'control_slice' || k === 'safe_drive'
    );
    const pool = defOptions.length > 0 ? defOptions : available;
    let bestKey = pool[0];
    let bestScore = -Infinity;
    pool.forEach(k => {
      let score = evalAcc(k, false);
      if (k === 'moonball_lob') score += 0.10;
      if (k === 'control_slice' && surface.id === 'grass') score += 0.10;
      score += (Math.random() - 0.5) * 0.12;
      if (score > bestScore) {
        bestScore = score;
        bestKey = k;
      }
    });
    chosenKey = bestKey;
    const chosenCard = CARD_LIBRARY[chosenKey] || CARD_LIBRARY['safe_drive'];
    targetId = chosenCard.targets === 'short' ? `c-ply-sv-${openSide}` : 'c-ply-dp-c';
  } else {
    // Neutral / In-Position: score every available card by accuracy, surface fit, spin synergy, and archetype profile
    let bestKey = available[0];
    let bestScore = -Infinity;
    const uniqueAvail = [...new Set(available)];

    uniqueAvail.forEach(k => {
      const c = CARD_LIBRARY[k];
      if (!c) return;
      const acc = evalAcc(k, false);
      let score = acc * 1.15;

      // Archetype & tactical preference
      if (c.targets === 'short') {
        // Drops shine when player is pinned deep (especially on clay or after topspin pushback)
        if (pCoord.depth === 1) {
          score += profile.dropBias * 0.35 + (surface.id === 'clay' ? 0.14 : 0.04);
          if ((gameState.spinMomentum || 0) >= 2) score += 0.10;
        } else {
          score -= 0.45; // Don't drop-shot a player standing at the net!
        }
      } else if (k === 'control_slice') {
        score += profile.sliceBias * 0.25;
        if (surface.id === 'grass') score += 0.16;
        if (gameState.lastShotSpeed === 'fast') score += 0.14; // Absorb pace!
        if (pCoord.col === 0) score += 0.06; // Slice to 1P's backhand
      } else if (k === 'topspin' || k === 'heavy_looper' || k === 'inside_out_laser') {
        score += profile.topspinBias * 0.22 + profile.aggression * 0.18;
        if (surface.id === 'clay' && (k === 'topspin' || k === 'heavy_looper')) score += 0.14;
        if (k === 'inside_out_laser' && gameState.cpuStrokeWing === 'INSIDE_OUT_FOREHAND') score += 0.20;
      } else if (k === 'running_slap') {
        score -= 0.18; // Avoid desperation slap when in position
      } else if (k === 'emergency_slice' || k === 'moonball_lob') {
        score -= 0.14; // Avoid giving opponent free overhead smashes from neutral!
      }

      // Slight stamina preservation bonus when stamina is low
      if (cpuStamina <= 2 && c.cost === 1) score += 0.06;

      // Controlled randomness so CPU stays unpredictable
      score += (Math.random() - 0.5) * 0.22;

      if (score > bestScore) {
        bestScore = score;
        bestKey = k;
      }
    });

    chosenKey = bestKey;
    const chosenCard = CARD_LIBRARY[chosenKey] || CARD_LIBRARY['safe_drive'];

    if (chosenCard.targets === 'short') {
      const cornerAcc = evalAcc(chosenKey, true);
      targetId = (cornerAcc >= profile.cornerThreshold && Math.random() < 0.45)
        ? `c-ply-scn-${openSide}`
        : `c-ply-sv-${openSide}`;
    } else if (cpuCoord.depth === 0 && chosenCard.tag !== 'RESET' && Math.random() < 0.4) {
      targetId = `c-ply-sv-${openSide}`;
    } else {
      const cornerAcc = evalAcc(chosenKey, true);
      const wantsCorner = (chosenCard.tag === 'ATTACK' || chosenKey === 'crosscourt_drive' || chosenKey === 'control_slice' || chosenKey === 'heavy_looper')
        && cornerAcc >= profile.cornerThreshold
        && Math.random() < (0.20 + profile.aggression * 0.35);

      if (wantsCorner) {
        targetId = `c-ply-cn-${openSide}`;
      } else {
        const possibleTargets = ['c-ply-dp-l', 'c-ply-dp-r', 'c-ply-dp-c'];
        possibleTargets.sort((a, b) => {
          const da = Math.abs((COURT_CELLS[a]?.col || 1) - pCoord.col) + Math.abs((COURT_CELLS[a]?.depth || 1) - pCoord.depth);
          const db = Math.abs((COURT_CELLS[b]?.col || 1) - pCoord.col) + Math.abs((COURT_CELLS[b]?.depth || 1) - pCoord.depth);
          return db - da; // Furthest first
        });
        // Occasionally go behind the recovering player (wrong-footing!)
        if (gameState.playerRecoveryDirX !== 0 && Math.random() < profile.aggression * 0.45) {
          const behindCol = gameState.playerRecoveryDirX > 0 ? 'l' : 'r';
          targetId = `c-ply-dp-${behindCol}`;
        } else {
          targetId = possibleTargets[0];
        }
      }
    }
  }

  if (!chosenKey || !CARD_LIBRARY[chosenKey]) {
    chosenKey = 'safe_drive';
  }

  gameState.cpuRevealedCard = chosenKey;
  gameState.cpuRevealedCardIndex = Array.isArray(gameState.cpuHand) ? gameState.cpuHand.indexOf(chosenKey) : null;
  console.log('[DEBUG] CPU selected rally shot:', chosenKey, 'target:', targetId);
  return { cardKey: chosenKey, targetId };
}
