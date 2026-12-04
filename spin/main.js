/* --- MAIN CONTROLLER & GAME LOOP --- */
import {
  CARD_LIBRARY,
  calculateDynamicAccuracy,
  computeNextSpinMomentum
} from './cards.js';
import {
  toggleAudio,
  playServeHit,
  playRallyHit,
  playBounce,
  playFaultSound,
  playErrorSound,
  playWinnerSound
} from './audio.js';
import {
  getSurfaceFromUrl,
  getSurfaceConfig,
  applySurfaceTheme,
  normalizeSurfaceKey
} from './surfaces.js';
import {
  MATCHES_GAMES_TO_WIN,
  TOURNAMENT_ROUNDS,
  generateTournamentDraw,
  getTournamentRound,
  getRoundSurface
} from './opponents.js';
import {
  saveGameState,
  loadSavedSnapshot,
  getSavedRunSummary,
  restoreGameStateFromSave,
  clearSavedGameState,
  hasSeenTutorial,
  markTutorialSeen
} from './storage.js';
import {
  COURT_CELLS,
  getCellCenter,
  renderEntities,
  highlightTarget,
  clearTargetHighlights,
  getSpeedConfig,
  getNetCoords,
  getOutOfBoundsCoords,
  getReboundCoords,
  getServeReturnPosition,
  getServeReturnCoords,
  getServeSetupPositions,
  getShotLandingCoords,
  getPostBounceCoords,
  getReceiverMovementTarget,
  moveEntityTo,
  triggerNetShake,
  triggerStrokeArc,
  animateBallTo,
  animateWinnerBall,
  spawnBounceMark,
  spawnPersistentBallMark,
  spawnSkidMarks,
  clearSurfaceMarks,
  recordGrassWear,
  renderGrassWearLayer,
  getEntityCoords,
  getNearestCell,
  calculateHitterRecovery,
  calculateReachability,
  stageToNormalizedCoords,
  normalizedToStageCoords
} from './court.js';
import {
  gameState,
  resetPlayerDecks,
  resetCpuDecks,
  refreshDecksForNewGame,
  getPlayerCardCopyCount,
  drawPlayerHand,
  drawCpuHand,
  onPlayerCardPlayed,
  onCpuCardPlayed,
  grantSituationalSmash,
  cleanUpPointHand
} from './state.js';
import {
  chooseCpuServe,
  chooseCpuRally
} from './ai.js';
import {
  updateUI,
  setFeed,
  openPostGameDraftModal,
  openHowToPlayModal,
  openSplashScreen,
  openMatchResultModal
} from './ui.js';
import {
  recordMatchShot,
  updateLastShotOutcome
} from './artifact.js';

let sessionEpoch = 0;

// Setup info / how to play button
const infoBtn = document.getElementById('info-btn');
if (infoBtn) {
  infoBtn.addEventListener('click', () => {
    openHowToPlayModal(null, {
      onMainMenu: () => {
        showSplash();
      }
    });
  });
}

// Setup audio toggle button
const audioBtn = document.getElementById('audio-btn');
if (audioBtn) {
  audioBtn.addEventListener('click', () => {
    const enabled = toggleAudio();
    audioBtn.textContent = enabled ? 'SND: ON' : 'SND: OFF';
    audioBtn.classList.toggle('active', enabled);
  });
}

function getLegalServeTarget(server) {
  const isDeuce = (gameState.pointsPlayed % 2 === 0);
  if (server === '1P') {
    return isDeuce ? 'c-opp-sv-l' : 'c-opp-sv-r';
  } else {
    return isDeuce ? 'c-ply-sv-l' : 'c-ply-sv-r';
  }
}

function setPlayerCoords(coords) {
  gameState.playerCoords = coords;
  gameState.playerNormCoords = coords ? stageToNormalizedCoords(coords) : null;
}

function setCpuCoords(coords) {
  gameState.cpuCoords = coords;
  gameState.cpuNormCoords = coords ? stageToNormalizedCoords(coords) : null;
}

function setBallStatePos(pos) {
  gameState.ballPos = pos;
  if (pos && typeof pos === 'object' && typeof pos.x === 'number') {
    gameState.ballNormCoords = stageToNormalizedCoords(pos);
  } else {
    gameState.ballNormCoords = null;
  }
}

/* --- POINT INITIALIZATION --- */
export function initPoint(isSecondServe = false) {
  const epoch = sessionEpoch;
  clearSelection();
  gameState.selectedCardKey = null;
  gameState.selectedCardIndex = null;
  gameState.cpuRevealedCard = null;
  gameState.cpuRevealedCardIndex = null;
  gameState.cpuCondition = 'NEUTRAL';
  gameState.cpuStamina = 3;
  gameState.spinMomentum = 0;
  gameState.playerRecoveryDirX = 0;
  gameState.cpuRecoveryDirX = 0;
  gameState.playerLastSprintDirX = 0;
  gameState.cpuLastSprintDirX = 0;
  gameState.playerMomentumPenalty = null;
  gameState.cpuMomentumPenalty = null;

  if (!isSecondServe) {
    cleanUpPointHand();
    gameState.serveAttempt = 1;
    gameState.rallyLength = 0;
    gameState.distanceMoved = 0;
    gameState.lastShotSpeed = 'normal';
    gameState.lastShotTag = 'SERVE';
  }

  const isDeuce = (gameState.pointsPlayed % 2 === 0);
  const oppShort = getTournamentRound(gameState.tournamentRound || 0, gameState.tournamentDraw).opponent.shortName;

  if (gameState.currentServer === '1P') {
    gameState.turn = '1P';
    gameState.playerCondition = 'SERVE';
    gameState.stamina = 3;

    drawPlayerHand(true);
    drawCpuHand(false);

    setFeed(
      `${isSecondServe ? 'SECOND SERVE' : 'FIRST SERVE'} (1P)`,
      "",
      { record: false }
    );
    updateUI(selectCard);

    const setup = getServeSetupPositions('1P', isDeuce);
    gameState.playerPos = setup.playerPos;
    setPlayerCoords(setup.playerCoords);
    gameState.cpuPos = setup.cpuPos;
    setCpuCoords(setup.cpuCoords);
    setBallStatePos(setup.ballCoords);
    renderEntities(gameState.playerCoords, gameState.cpuCoords, setup.ballCoords, true);
    saveGameState();
  } else {
    // CPU Serving
    gameState.turn = 'TRANSIT';
    gameState.playerCondition = 'NEUTRAL';
    gameState.stamina = 3;

    drawCpuHand(true);
    // Draw incoming player rally hand ready for return
    drawPlayerHand(false);

    updateUI(selectCard);

    const setup = getServeSetupPositions('CPU', isDeuce);
    gameState.playerPos = setup.playerPos;
    setPlayerCoords(setup.playerCoords);
    gameState.cpuPos = setup.cpuPos;
    setCpuCoords(setup.cpuCoords);
    setBallStatePos(setup.ballCoords);
    renderEntities(gameState.playerCoords, gameState.cpuCoords, setup.ballCoords, true);
    setFeed(`${oppShort} serving...`, "", { record: false });
    saveGameState();
    setTimeout(() => {
      if (epoch !== sessionEpoch) return;
      executeCpuServe();
    }, 850);
  }
}

function selectCard(cardKey, handIndex = null) {
  gameState.selectedCardKey = cardKey;
  gameState.selectedCardIndex = (typeof handIndex === 'number')
    ? handIndex
    : gameState.playerHand.indexOf(cardKey);
  gameState.previewCornerTarget = false;
  updateUI(selectCard);
  clearTargetHighlights();

  const card = CARD_LIBRARY[cardKey];
  if (!card) return;

  setFeed(card.name.toUpperCase(), card.desc || "", { record: false });

  if (gameState.playerCondition === 'SERVE') {
    const target = getLegalServeTarget('1P');
    highlightTarget(target, executePlayerShot);
  } else {
    const playerCell = COURT_CELLS[gameState.playerPos];
    const isPlayerAtNet = Boolean(playerCell && playerCell.depth === 0);

    const onCornerEnter = (id) => {
      if (COURT_CELLS[id]?.isCorner) {
        gameState.previewCornerTarget = true;
        updateUI(selectCard);
      }
    };
    const onCornerLeave = (id) => {
      if (COURT_CELLS[id]?.isCorner && gameState.previewCornerTarget) {
        gameState.previewCornerTarget = false;
        updateUI(selectCard);
      }
    };

    Object.keys(COURT_CELLS).forEach((id) => {
      const cell = COURT_CELLS[id];
      if (cell.half === 'opp') {
        const isNet = cell.depth === 0;
        const isFrontcourtSide = isNet && (cell.col === 0 || cell.col === 2);
        if (card.targets === 'any') {
          highlightTarget(id, executePlayerShot, onCornerEnter, onCornerLeave);
        } else if (card.targets === 'deep' && (!isNet || (isPlayerAtNet && isFrontcourtSide && card.tag !== 'RESET'))) {
          highlightTarget(id, executePlayerShot, onCornerEnter, onCornerLeave);
        } else if (card.targets === 'short' && isNet) {
          highlightTarget(id, executePlayerShot, onCornerEnter, onCornerLeave);
        }
      }
    });
  }
}

function clearSelection() {
  gameState.selectedCardKey = null;
  gameState.selectedCardIndex = null;
  gameState.previewCornerTarget = false;
  clearTargetHighlights();
}

/* --- IN-FLIGHT TRACKING & REACHABILITY ENGINE --- */
function startInFlightMovement(receiver, targetId, ballCoords, duration, isServe = false, incomingSpeed = 'normal', incomingTag = 'RALLY') {
  const currentPosId = (receiver === 'CPU') ? gameState.cpuPos : gameState.playerPos;
  const targetInfo = getReceiverMovementTarget(receiver, currentPosId, targetId, ballCoords, isServe, incomingSpeed, gameState.spinMomentum || 0);
  const entityId = (receiver === 'CPU') ? 'cpu-entity' : 'player-entity';
  const isCornerTarget = Boolean(COURT_CELLS[targetId]?.isCorner);

  if (receiver === '1P') {
    gameState.playerStrokeWing = targetInfo.strokeWing;
  } else {
    gameState.cpuStrokeWing = targetInfo.strokeWing;
  }

  // Measure reachability from defender's current actual position
  const currentCoords = (receiver === 'CPU' ? gameState.cpuCoords : gameState.playerCoords)
    || getEntityCoords(entityId)
    || getCellCenter(currentPosId);

  // Evaluate directional momentum penalty (wrong-footed against recovery vs. side-to-side whiplash)
  const moveDx = targetInfo.coords.x - currentCoords.x;
  const recoveryDirX = (receiver === 'CPU') ? gameState.cpuRecoveryDirX : gameState.playerRecoveryDirX;
  const lastSprintDirX = (receiver === 'CPU') ? gameState.cpuLastSprintDirX : gameState.playerLastSprintDirX;
  let momentumPenalty = null;

  if (!isServe && Math.abs(moveDx) > 22) {
    const moveDir = Math.sign(moveDx);
    if (recoveryDirX !== 0 && moveDir === -recoveryDirX) {
      // Ball hit behind the recovering player — must brake and reverse direction!
      momentumPenalty = 'WRONG_FOOTED';
    } else if (lastSprintDirX !== 0 && Math.abs(moveDx) > 45 && moveDir === -lastSprintDirX) {
      // Yanked wide to the opposite side after a wide sprint!
      momentumPenalty = 'WHIPLASH';
    }
  }

  const nextSprintDirX = (!isServe && Math.abs(moveDx) > 28) ? Math.sign(moveDx) : 0;
  if (receiver === 'CPU') {
    gameState.cpuMomentumPenalty = momentumPenalty;
    gameState.cpuLastSprintDirX = nextSprintDirX;
    gameState.cpuRecoveryDirX = 0;
  } else {
    gameState.playerMomentumPenalty = momentumPenalty;
    gameState.playerLastSprintDirX = nextSprintDirX;
    gameState.playerRecoveryDirX = 0;
  }

  const stamina = (receiver === 'CPU') ? (gameState.cpuStamina ?? 3) : gameState.stamina;
  const condition = (receiver === 'CPU') ? gameState.cpuCondition : gameState.playerCondition;
  const surface = getSurfaceConfig(gameState.surface);
  const reach = calculateReachability(receiver, currentCoords, targetInfo.coords, duration, stamina, condition, isServe, incomingTag, isCornerTarget, momentumPenalty, gameState.surface);

  console.log(`[DEBUG] Reachability check for ${receiver}:`, {
    surface: surface.id,
    distPx: reach.distPx,
    maxCoverable: reach.maxCoverable,
    canReach: reach.canReach,
    isWinner: reach.isWinner,
    incomingTag,
    isCornerTarget,
    spinMomentum: gameState.spinMomentum,
    momentumPenalty,
    resultingCondition: reach.resultingCondition
  });

  // Human reaction / split-step beat before launching into the sprint
  const reactionDelay = isServe
    ? Math.min(55, Math.round(duration * 0.10))
    : (momentumPenalty === 'WRONG_FOOTED'
      ? Math.min(68, Math.round(duration * 0.11))
      : Math.min(48, Math.round(duration * 0.08)));

  // If reachable, destination is targetInfo.coords (at the ball).
  // If unreachable, defender sprints towards the ball but can only cover maxCoverable distance, staying stranded!
  let destination;
  if (reach.canReach) {
    destination = targetInfo.coords;
  } else {
    const dx = targetInfo.coords.x - currentCoords.x;
    const dy = targetInfo.coords.y - currentCoords.y;
    const dist = Math.hypot(dx, dy) || 1;
    const rawRatio = (incomingTag === 'PUNISH') ? Math.min(0.45, (reach.maxCoverable / dist) * 0.5) : (reach.maxCoverable / dist);
    const ratio = Math.max(0.12, Math.min(0.68, rawRatio));
    destination = {
      x: currentCoords.x + ratio * dx,
      y: currentCoords.y + ratio * dy
    };
  }

  // Velocity-based travel time with human acceleration, top-speed stride, and deceleration/slide
  const travelDist = Math.hypot(destination.x - currentCoords.x, destination.y - currentCoords.y);
  const physicalMs = Math.round(travelDist / (reach.sprintSpeed || 0.35));
  const isHardBrake = Boolean(momentumPenalty || !reach.canReach || (reach.resultingCondition === 'SCRAMBLE' && travelDist >= 72));
  const isSlideMove = surface.slideFactor > 0 && (travelDist >= 82 || (isHardBrake && travelDist >= 58));
  const slideTailMs = isSlideMove ? Math.round(physicalMs * surface.slideFactor) : 0;
  const maxMoveWindow = Math.max(120, Math.round(duration * (isSlideMove ? 1.04 : 0.94)) - reactionDelay);
  const moveDuration = travelDist < 6
    ? 95
    : Math.max(135, Math.min(maxMoveWindow, Math.round(physicalMs * 1.08) + slideTailMs));
  const moveMode = isSlideMove
    ? 'slide'
    : (travelDist < 48 ? 'step' : 'sprint');
  const wrongFootDirX = (momentumPenalty === 'WRONG_FOOTED')
    ? recoveryDirX
    : (momentumPenalty === 'WHIPLASH' ? lastSprintDirX : 0);

  if (receiver === 'CPU') {
    setCpuCoords(destination);
    gameState.cpuPos = reach.canReach ? targetInfo.cellId : getNearestCell(destination, 'opp');
  } else {
    setPlayerCoords(destination);
    gameState.playerPos = reach.canReach ? targetInfo.cellId : getNearestCell(destination, 'ply');
  }

  moveEntityTo(entityId, destination, moveDuration, {
    mode: moveMode,
    delay: reactionDelay,
    wrongFootDirX
  });

  if (isSlideMove || (surface.grassScuffs && isHardBrake)) {
    const skidDelay = reactionDelay + Math.round(moveDuration * 0.48);
    const startSnap = { x: currentCoords.x, y: currentCoords.y };
    const endSnap = { x: destination.x, y: destination.y };
    const surfaceSnap = gameState.surface;
    setTimeout(() => {
      spawnSkidMarks(startSnap, endSnap, surfaceSnap, isHardBrake);
    }, skidDelay);
  }

  // Wimbledon-style gradual cumulative turf wear where players plant and brake on Grass
  if (surface.grassScuffs) {
    const wearWeight = isHardBrake ? 0.055 : (travelDist >= 40 ? 0.032 : 0.018);
    const destSnap = { x: destination.x, y: destination.y };
    const surfaceSnap = gameState.surface;
    setTimeout(() => {
      recordGrassWear(gameState.grassWear, destSnap, wearWeight, surfaceSnap);
    }, reactionDelay + Math.round(moveDuration * 0.78));
  }

  return reach;
}

/* --- HITTER DYNAMIC RECOVERY ENGINE --- */
function startHitterRecovery(hitter, cardTag = 'RALLY', cardKey = '', condition = 'NEUTRAL', shotDuration = 620) {
  const is1P = (hitter === '1P');
  const entityId = is1P ? 'player-entity' : 'cpu-entity';
  const currentCoords = (is1P ? gameState.playerCoords : gameState.cpuCoords)
    || getEntityCoords(entityId)
    || getCellCenter(is1P ? gameState.playerPos : gameState.cpuPos);

  const surface = getSurfaceConfig(gameState.surface);
  const recovery = calculateHitterRecovery(hitter, currentCoords, condition, cardTag, cardKey);
  const recDist = Math.hypot(recovery.coords.x - currentCoords.x, recovery.coords.y - currentCoords.y);
  const recoverySpeed = 0.34 * surface.sprintSpeedMult;
  const recoveryDuration = recDist < 6
    ? 90
    : Math.max(120, Math.min(Math.round(shotDuration * 0.82), Math.round(recDist / recoverySpeed)));
  const recoveredCell = getNearestCell(recovery.coords, is1P ? 'ply' : 'opp');
  const recDx = recovery.coords.x - currentCoords.x;
  const recoveryDirX = Math.abs(recDx) > 18 ? Math.sign(recDx) : 0;

  console.log(`[DEBUG] Hitter recovery for ${hitter}:`, {
    ratio: recovery.ratio,
    targetCoords: recovery.coords,
    recoveredCell,
    recoveryDirX,
    cardKey,
    condition
  });

  if (is1P) {
    setPlayerCoords(recovery.coords);
    gameState.playerPos = recoveredCell;
    gameState.playerRecoveryDirX = recoveryDirX;
  } else {
    setCpuCoords(recovery.coords);
    gameState.cpuPos = recoveredCell;
    gameState.cpuRecoveryDirX = recoveryDirX;
  }

  const recoveryDelay = 85; // Natural follow-through pause before pushing off to recover
  moveEntityTo(entityId, recovery.coords, recoveryDuration, {
    mode: 'recovery',
    delay: recoveryDelay
  });

  // Subtle turf wear on Grass at baseline recovery stance and serve push-off
  if (surface.grassScuffs) {
    const startSnap = { x: currentCoords.x, y: currentCoords.y };
    const recSnap = { x: recovery.coords.x, y: recovery.coords.y };
    const surfaceSnap = gameState.surface;
    if (cardTag === 'SERVE') {
      recordGrassWear(gameState.grassWear, startSnap, 0.024, surfaceSnap);
    }
    setTimeout(() => {
      recordGrassWear(gameState.grassWear, recSnap, 0.020, surfaceSnap);
    }, recoveryDelay + recoveryDuration);
  }
}

/* --- 1P SHOT EXECUTION --- */
function executePlayerShot(targetId) {
  const card = CARD_LIBRARY[gameState.selectedCardKey];
  if (!card) return;

  const selectedKey = gameState.selectedCardKey;
  const selectedIdx = gameState.selectedCardIndex;
  gameState.previewCornerTarget = false;
  clearTargetHighlights();
  gameState.turn = 'TRANSIT';
  gameState.stamina -= card.cost;
  const isCornerTarget = Boolean(COURT_CELLS[targetId]?.isCorner);
  const incomingSpin = gameState.spinMomentum || 0;

  // Nuance dynamic accuracy check
  const copyCount = getPlayerCardCopyCount(selectedKey);
  const isFrontCorner = Boolean(COURT_CELLS[targetId]?.isFrontCorner);
  const nuanceContext = {
    surface: gameState.surface || 'hard',
    distanceMoved: gameState.distanceMoved,
    incomingSpeed: gameState.lastShotSpeed,
    rallyLength: gameState.rallyLength,
    stamina: gameState.stamina + card.cost,
    playerCondition: gameState.playerCondition,
    isServe: gameState.playerCondition === 'SERVE',
    serveAttempt: gameState.serveAttempt,
    strokeWing: gameState.playerStrokeWing || 'FOREHAND',
    isCornerTarget,
    spinMomentum: incomingSpin,
    momentumPenalty: gameState.playerMomentumPenalty || null,
    copyCount
  };
  const dynamicAcc = calculateDynamicAccuracy(selectedKey, nuanceContext);

  console.log('[DEBUG] 1P Shot executed:', card.name, 'Copies:', copyCount, 'Target:', targetId, 'Spin:', incomingSpin, 'Momentum:', gameState.playerMomentumPenalty, 'Dynamic Accuracy:', dynamicAcc);

  const ballStart = getEntityCoords('ball-entity') || gameState.playerCoords || getCellCenter(gameState.playerPos);
  const isServe = (card.tag === 'SERVE' || gameState.playerCondition === 'SERVE');

  const roll = Math.random();
  if (roll > dynamicAcc.accuracy) {
    // Shot execution failure
    onPlayerCardPlayed(selectedKey, selectedIdx);
    updateUI(selectCard);

    if (isServe) playServeHit(); else playRallyHit(card.speed === 'fast');
    triggerStrokeArc('player-entity', gameState.playerStrokeWing || 'FOREHAND');

    // Error distribution biased by corner target or heavy accumulated spin (slice -> net, topspin -> long)
    const errRand = Math.random();
    const wideSide = COURT_CELLS[targetId].col === 0 ? 'wide-left' : 'wide-right';
    let errorType;
    if (isFrontCorner) {
      errorType = errRand < 0.55 ? 'net' : wideSide;
    } else if (isCornerTarget) {
      errorType = errRand < 0.15 ? 'net' : (errRand < 0.575 ? 'long' : wideSide);
    } else if (!isServe && incomingSpin <= -2) {
      errorType = errRand < 0.68 ? 'net' : (errRand < 0.84 ? 'long' : wideSide);
    } else if (!isServe && incomingSpin >= 2) {
      errorType = errRand < 0.30 ? 'net' : (errRand < 0.78 ? 'long' : wideSide);
    } else {
      errorType = errRand < 0.5 ? 'net' : (errRand < 0.75 ? 'long' : wideSide);
    }

    if (errorType === 'net') {
      const netCoords = getNetCoords(gameState.playerCoords || gameState.playerPos, targetId);
      recordMatchShot({
        hitter: '1P',
        cardKey: selectedKey,
        speed: card.speed,
        tag: card.tag,
        from: ballStart,
        bounce: netCoords,
        to: netCoords,
        outcome: isServe ? 'fault' : 'error'
      });
      animateBallTo(netCoords, 280, 'ease-out', () => {
        triggerNetShake();
        playFaultSound();
        const dropCoords = { x: netCoords.x, y: netCoords.y + 10 };
        animateBallTo(dropCoords, 180, 'ease-in', () => {
          if (isServe) {
            if (gameState.serveAttempt === 1) {
              setFeed("FAULT!", "1st serve into the net. Second serve.");
              gameState.serveAttempt = 2;
              setTimeout(() => initPoint(true), 1100);
            } else {
              setFeed("DOUBLE FAULT!", "Second serve dumped into the net. Point to CPU.");
              setTimeout(() => registerPointWin('CPU', '1P Double Fault (Net).'), 900);
            }
          } else {
            setFeed("UNFORCED ERROR!", "Shot dumped into the net. Point to CPU.");
            setTimeout(() => registerPointWin('CPU', `1P error into the net with ${card.name}.`), 900);
          }
        });
      });
      return;
    } else {
      // Long or wide
      const outCoords = getOutOfBoundsCoords(gameState.playerCoords || gameState.playerPos, targetId, errorType);
      recordMatchShot({
        hitter: '1P',
        cardKey: selectedKey,
        speed: card.speed,
        tag: card.tag,
        from: ballStart,
        bounce: outCoords,
        to: outCoords,
        outcome: isServe ? 'fault' : 'error'
      });
      const speedCfg = getSpeedConfig(card.speed, gameState.surface, selectedKey);
      animateBallTo(outCoords, speedCfg.duration, speedCfg.timing, () => {
        spawnBounceMark(outCoords);
        spawnPersistentBallMark(outCoords, ballStart, selectedKey, gameState.surface);
        playBounce();
        playErrorSound();
        if (isServe) {
          if (gameState.serveAttempt === 1) {
            setFeed("FAULT!", errorType === 'long' ? "1st serve long past service line. Second serve." : "1st serve wide. Second serve.");
            gameState.serveAttempt = 2;
            setTimeout(() => initPoint(true), 1100);
          } else {
            setFeed("DOUBLE FAULT!", errorType === 'long' ? "Second serve long past the box. Point to CPU." : "Second serve wide. Point to CPU.");
            setTimeout(() => registerPointWin('CPU', '1P Double Fault (Out).'), 900);
          }
        } else {
          setFeed("OUT!", errorType === 'long' ? "Shot sailed long over baseline. Point to CPU." : "Shot sprayed wide past sideline. Point to CPU.");
          setTimeout(() => registerPointWin('CPU', `1P error with ${card.name} (Out).`), 900);
        }
      });
      return;
    }
  }

  // Shot succeeded: update accumulated spin momentum
  onPlayerCardPlayed(selectedKey, selectedIdx);
  gameState.spinMomentum = computeNextSpinMomentum(incomingSpin, selectedKey, gameState.surface);
  const speedCfg = getSpeedConfig(card.speed, gameState.surface, selectedKey);

  if (isServe) {
    playServeHit();
  } else {
    playRallyHit(card.speed === 'fast');
  }
  triggerStrokeArc('player-entity', gameState.playerStrokeWing || 'FOREHAND');

  setFeed(`1P: ${card.name} ──► ${targetId.replace('c-opp-', '').toUpperCase()}`, `Speed: ${card.speed.toUpperCase()}`);
  setBallStatePos(targetId);
  updateUI(selectCard);

  // Measure initial distance before in-flight tracking
  const initialPosId = gameState.cpuPos;
  const curCell = COURT_CELLS[initialPosId];
  const tgtCell = COURT_CELLS[targetId];
  const initialDist = Math.abs(tgtCell.col - curCell.col) + Math.abs(tgtCell.depth - curCell.depth);

  const landingCoords = getShotLandingCoords(targetId, card.id, isServe, gameState.spinMomentum);

  if (isServe) {
    const serveReturn = getServeReturnCoords('CPU', targetId, landingCoords, ballStart, card.id);
    const shotVector = { from: ballStart, to: serveReturn.coords };
    const reach = startInFlightMovement('CPU', serveReturn.cellId, serveReturn.coords, speedCfg.duration, true, card.speed, card.tag);
    startHitterRecovery('1P', card.tag, card.id, gameState.playerCondition, speedCfg.duration);
    const endCoords = (reach && reach.isWinner)
      ? getReboundCoords(landingCoords, ballStart, 85)
      : serveReturn.coords;

    recordMatchShot({
      hitter: '1P',
      cardKey: card.id,
      speed: card.speed,
      tag: card.tag,
      from: ballStart,
      bounce: landingCoords,
      to: endCoords,
      outcome: (reach && reach.isWinner) ? 'ace' : 'rally'
    });

    animateWinnerBall(ballStart, landingCoords, endCoords, speedCfg.duration, () => {
      spawnPersistentBallMark(landingCoords, ballStart, card.id, gameState.surface);
      playBounce();
    }, () => {
      const servePressureDist = (card.id === 'slice_serve' || card.id === 't_cannon_serve' || card.id === 'kick_twist_serve') ? 1 : 0;
      resolveShotArrival('CPU', serveReturn.cellId, card.speed, card.tag, servePressureDist, initialPosId, reach, shotVector, true, card.id);
    });
    return;
  }

  const isSmashSetup = (card.tag === 'RESET' || card.tag === 'DEFENSE' || (curCell && curCell.depth === 0 && card.speed !== 'fast' && card.id !== 'control_slice'));
  const strikeCoords = isSmashSetup
    ? landingCoords
    : getPostBounceCoords(landingCoords, ballStart, targetId, card.id, card.speed, gameState.spinMomentum, gameState.surface);
  const shotVector = { from: ballStart, to: strikeCoords };

  // In-flight movement with real reachability check toward the strike point (post-bounce except for smashes)
  const reach = startInFlightMovement('CPU', targetId, strikeCoords, speedCfg.duration, false, card.speed, card.tag);

  // Hitter recovery: 1P immediately begins recovering toward baseline center
  startHitterRecovery('1P', card.tag, card.id, gameState.playerCondition, speedCfg.duration);

  const isWinnerShot = ((reach && reach.isWinner) || card.tag === 'PUNISH');

  recordMatchShot({
    hitter: '1P',
    cardKey: card.id,
    speed: card.speed,
    tag: card.tag,
    from: ballStart,
    bounce: landingCoords,
    to: isWinnerShot ? getReboundCoords(landingCoords, ballStart, 75) : strikeCoords,
    outcome: isWinnerShot ? 'winner' : 'rally'
  });

  if (isWinnerShot) {
    // Unreturnable Winner: Single smooth continuous flight -> bounce -> rebound (NO PAUSE!)
    const reboundCoords = getReboundCoords(landingCoords, ballStart, 75);
    animateWinnerBall(ballStart, landingCoords, reboundCoords, speedCfg.duration, () => {
      spawnPersistentBallMark(landingCoords, ballStart, card.id, gameState.surface);
      playBounce();
    }, () => {
      resolveShotArrival('CPU', targetId, card.speed, card.tag, initialDist, initialPosId, reach, shotVector, true, card.id);
    });
  } else if (isSmashSetup) {
    // Smash setup: receiver intercepts right on the bounce/high point
    animateBallTo(landingCoords, speedCfg.duration, speedCfg.timing, () => {
      resolveShotArrival('CPU', targetId, card.speed, card.tag, initialDist, initialPosId, reach, shotVector, false, card.id);
    });
  } else {
    // Standard rally shot: bounces at landingCoords then rises/decelerates to strikeCoords where receiver hits it
    animateWinnerBall(ballStart, landingCoords, strikeCoords, speedCfg.duration, () => {
      spawnPersistentBallMark(landingCoords, ballStart, card.id, gameState.surface);
      playBounce();
    }, () => {
      resolveShotArrival('CPU', targetId, card.speed, card.tag, initialDist, initialPosId, reach, shotVector, true, card.id);
    });
  }
}

/* --- CPU SERVE & SHOT ENGINE --- */
function executeCpuServe() {
  const chosenKey = chooseCpuServe() || 'safe_kick_serve';
  const card = CARD_LIBRARY[chosenKey] || CARD_LIBRARY['safe_kick_serve'];
  const targetId = getLegalServeTarget('CPU');
  const preShotStamina = gameState.cpuStamina ?? 3;
  gameState.cpuStamina = Math.max(0, preShotStamina - card.cost);

  updateUI(selectCard);

  const ballStart = getEntityCoords('ball-entity') || gameState.cpuCoords || getCellCenter(gameState.cpuPos);

  const oppSkillMod = getTournamentRound(gameState.tournamentRound || 0, gameState.tournamentDraw).opponent.skillMod || 0;
  const nuanceContext = {
    surface: gameState.surface || 'hard',
    distanceMoved: 0,
    incomingSpeed: 'normal',
    rallyLength: 0,
    stamina: preShotStamina,
    playerCondition: 'SERVE',
    isServe: true,
    serveAttempt: gameState.serveAttempt,
    skillMod: oppSkillMod
  };
  const dynamicAcc = calculateDynamicAccuracy(chosenKey, nuanceContext);

  if (Math.random() > dynamicAcc.accuracy) {
    onCpuCardPlayed(chosenKey, gameState.cpuRevealedCardIndex);
    playServeHit();
    triggerStrokeArc('cpu-entity', 'FOREHAND');
    const errRand = Math.random();
    const errorType = errRand < 0.5 ? 'net' : (errRand < 0.75 ? 'long' : (COURT_CELLS[targetId].col === 0 ? 'wide-left' : 'wide-right'));

    if (errorType === 'net') {
      const netCoords = getNetCoords(gameState.cpuCoords || gameState.cpuPos, targetId);
      recordMatchShot({
        hitter: 'CPU',
        cardKey: chosenKey,
        speed: card.speed,
        tag: card.tag,
        from: ballStart,
        bounce: netCoords,
        to: netCoords,
        outcome: 'fault'
      });
      animateBallTo(netCoords, 280, 'ease-out', () => {
        triggerNetShake();
        playFaultSound();
        const dropCoords = { x: netCoords.x, y: netCoords.y - 10 };
        animateBallTo(dropCoords, 180, 'ease-in', () => {
          if (gameState.serveAttempt === 1) {
            setFeed("CPU: FAULT", "CPU serve into the net. Moving to 2nd serve.");
            gameState.serveAttempt = 2;
            setTimeout(() => initPoint(true), 1100);
          } else {
            setFeed("CPU: DOUBLE FAULT!", "CPU 2nd serve dumped into net! Point to 1P.");
            setTimeout(() => registerPointWin('1P', "CPU Double Fault (Net)."), 900);
          }
        });
      });
      return;
    } else {
      const outCoords = getOutOfBoundsCoords(gameState.cpuCoords || gameState.cpuPos, targetId, errorType);
      recordMatchShot({
        hitter: 'CPU',
        cardKey: chosenKey,
        speed: card.speed,
        tag: card.tag,
        from: ballStart,
        bounce: outCoords,
        to: outCoords,
        outcome: 'fault'
      });
      const speedCfg = getSpeedConfig(card.speed, gameState.surface, chosenKey);
      animateBallTo(outCoords, speedCfg.duration, speedCfg.timing, () => {
        spawnBounceMark(outCoords);
        spawnPersistentBallMark(outCoords, ballStart, chosenKey, gameState.surface);
        playBounce();
        playErrorSound();
        if (gameState.serveAttempt === 1) {
          setFeed("CPU: FAULT", errorType === 'long' ? "CPU serve long past service box. 2nd serve." : "CPU serve wide. 2nd serve.");
          gameState.serveAttempt = 2;
          setTimeout(() => initPoint(true), 1100);
        } else {
          setFeed("CPU: DOUBLE FAULT!", errorType === 'long' ? "CPU 2nd serve out long! Point to 1P." : "CPU 2nd serve wide! Point to 1P.");
          setTimeout(() => registerPointWin('1P', "CPU Double Fault (Out)."), 900);
        }
      });
      return;
    }
  }

  // Shot succeeded
  onCpuCardPlayed(chosenKey, gameState.cpuRevealedCardIndex);
  gameState.spinMomentum = computeNextSpinMomentum(0, chosenKey, gameState.surface);
  playServeHit();
  triggerStrokeArc('cpu-entity', 'FOREHAND');
  const speedCfg = getSpeedConfig(card.speed, gameState.surface, chosenKey);
  setFeed(`CPU: ${card.name} ──► ${targetId.replace('c-ply-', '').toUpperCase()}`, "Incoming serve!");
  setBallStatePos(targetId);

  const initialPosId = gameState.playerPos;
  const landingCoords = getShotLandingCoords(targetId, chosenKey, true, gameState.spinMomentum);
  const serveReturn = getServeReturnCoords('1P', targetId, landingCoords, ballStart, chosenKey);
  const shotVector = { from: ballStart, to: serveReturn.coords };

  // Trigger player movement along the baseline to receive the serve after the bounce
  const reach = startInFlightMovement('1P', serveReturn.cellId, serveReturn.coords, speedCfg.duration, true, card.speed, 'SERVE');

  // Hitter recovery: CPU server immediately recovers to baseline center
  startHitterRecovery('CPU', 'SERVE', chosenKey, 'SERVE', speedCfg.duration);

  const endCoords = (reach && reach.isWinner)
    ? getReboundCoords(landingCoords, ballStart, 85)
    : serveReturn.coords;

  recordMatchShot({
    hitter: 'CPU',
    cardKey: chosenKey,
    speed: card.speed,
    tag: card.tag,
    from: ballStart,
    bounce: landingCoords,
    to: endCoords,
    outcome: (reach && reach.isWinner) ? 'ace' : 'rally'
  });

  // Animate serve through service-box bounce to baseline return spot (or past baseline on an Ace)
  animateWinnerBall(ballStart, landingCoords, endCoords, speedCfg.duration, () => {
    spawnPersistentBallMark(landingCoords, ballStart, chosenKey, gameState.surface);
    playBounce();
  }, () => {
    const servePressureDist = (chosenKey === 'slice_serve' || chosenKey === 't_cannon_serve') ? 1 : 0;
    resolveShotArrival('1P', serveReturn.cellId, card.speed, 'SERVE', servePressureDist, initialPosId, reach, shotVector, true, chosenKey);
  });
}

function executeCpuRally() {
  const { cardKey, targetId } = chooseCpuRally();
  const validKey = (cardKey && CARD_LIBRARY[cardKey]) ? cardKey : 'safe_drive';
  const card = CARD_LIBRARY[validKey];
  const isCornerTarget = Boolean(COURT_CELLS[targetId]?.isCorner);
  const isFrontCorner = Boolean(COURT_CELLS[targetId]?.isFrontCorner);
  const incomingSpin = gameState.spinMomentum || 0;
  const preShotStamina = gameState.cpuStamina ?? 3;
  gameState.cpuStamina = Math.max(0, preShotStamina - card.cost);

  updateUI(selectCard);

  const oppSkillMod = getTournamentRound(gameState.tournamentRound || 0, gameState.tournamentDraw).opponent.skillMod || 0;
  const nuanceContext = {
    surface: gameState.surface || 'hard',
    distanceMoved: gameState.distanceMoved,
    incomingSpeed: gameState.lastShotSpeed,
    rallyLength: gameState.rallyLength,
    stamina: preShotStamina,
    playerCondition: gameState.cpuCondition,
    isServe: false,
    strokeWing: gameState.cpuStrokeWing || 'FOREHAND',
    isCornerTarget,
    spinMomentum: incomingSpin,
    momentumPenalty: gameState.cpuMomentumPenalty || null,
    skillMod: oppSkillMod
  };
  const dynamicAcc = calculateDynamicAccuracy(validKey, nuanceContext);

  console.log('[DEBUG] CPU Shot executed:', card.name, 'Target:', targetId, 'Spin:', incomingSpin, 'Momentum:', gameState.cpuMomentumPenalty, 'Dynamic Accuracy:', dynamicAcc);

  const ballStart = getEntityCoords('ball-entity') || gameState.cpuCoords || getCellCenter(gameState.cpuPos);

  if (Math.random() > dynamicAcc.accuracy) {
    onCpuCardPlayed(validKey, gameState.cpuRevealedCardIndex);
    playRallyHit(card.speed === 'fast');
    triggerStrokeArc('cpu-entity', gameState.cpuStrokeWing || 'FOREHAND');
    const errRand = Math.random();
    const wideSide = COURT_CELLS[targetId].col === 0 ? 'wide-left' : 'wide-right';
    let errorType;
    if (isFrontCorner) {
      errorType = errRand < 0.55 ? 'net' : wideSide;
    } else if (isCornerTarget) {
      errorType = errRand < 0.15 ? 'net' : (errRand < 0.575 ? 'long' : wideSide);
    } else if (incomingSpin <= -2) {
      errorType = errRand < 0.68 ? 'net' : (errRand < 0.84 ? 'long' : wideSide);
    } else if (incomingSpin >= 2) {
      errorType = errRand < 0.30 ? 'net' : (errRand < 0.78 ? 'long' : wideSide);
    } else {
      errorType = errRand < 0.5 ? 'net' : (errRand < 0.75 ? 'long' : wideSide);
    }

    if (errorType === 'net') {
      const netCoords = getNetCoords(gameState.cpuCoords || gameState.cpuPos, targetId);
      recordMatchShot({
        hitter: 'CPU',
        cardKey: validKey,
        speed: card.speed,
        tag: card.tag,
        from: ballStart,
        bounce: netCoords,
        to: netCoords,
        outcome: 'error'
      });
      animateBallTo(netCoords, 280, 'ease-out', () => {
        triggerNetShake();
        playFaultSound();
        const dropCoords = { x: netCoords.x, y: netCoords.y - 10 };
        animateBallTo(dropCoords, 180, 'ease-in', () => {
          setFeed("CPU UNFORCED ERROR!", `CPU dumped the ${card.name} into the net! Point to 1P.`);
          setTimeout(() => registerPointWin('1P', `CPU error into net with ${card.name}.`), 900);
        });
      });
      return;
    } else {
      const outCoords = getOutOfBoundsCoords(gameState.cpuCoords || gameState.cpuPos, targetId, errorType);
      recordMatchShot({
        hitter: 'CPU',
        cardKey: validKey,
        speed: card.speed,
        tag: card.tag,
        from: ballStart,
        bounce: outCoords,
        to: outCoords,
        outcome: 'error'
      });
      const speedCfg = getSpeedConfig(card.speed, gameState.surface, validKey);
      animateBallTo(outCoords, speedCfg.duration, speedCfg.timing, () => {
        spawnBounceMark(outCoords);
        spawnPersistentBallMark(outCoords, ballStart, validKey, gameState.surface);
        playBounce();
        playErrorSound();
        setFeed("CPU OUT!", errorType === 'long' ? `CPU ${card.name} long past baseline! Point to 1P.` : `CPU ${card.name} sprayed wide! Point to 1P.`);
        setTimeout(() => registerPointWin('1P', `CPU error with ${card.name} (Out).`), 900);
      });
      return;
    }
  }

  // Shot succeeded: update accumulated spin momentum
  onCpuCardPlayed(validKey, gameState.cpuRevealedCardIndex);
  gameState.spinMomentum = computeNextSpinMomentum(incomingSpin, validKey, gameState.surface);
  playRallyHit(card.speed === 'fast');
  triggerStrokeArc('cpu-entity', gameState.cpuStrokeWing || 'FOREHAND');
  const speedCfg = getSpeedConfig(card.speed, gameState.surface, validKey);
  setFeed(`CPU: ${card.name} ──► ${targetId.replace('c-ply-', '').toUpperCase()}`, `Speed: ${card.speed.toUpperCase()}`);
  setBallStatePos(targetId);

  // Measure initial distance before in-flight tracking
  const initialPosId = gameState.playerPos;
  const curCell = COURT_CELLS[initialPosId];
  const tgtCell = COURT_CELLS[targetId];
  const initialDist = Math.abs(tgtCell.col - curCell.col) + Math.abs(tgtCell.depth - curCell.depth);

  const landingCoords = getShotLandingCoords(targetId, validKey, false, gameState.spinMomentum);
  const isSmashSetup = (card.tag === 'RESET' || card.tag === 'DEFENSE' || (curCell && curCell.depth === 0 && card.speed !== 'fast' && validKey !== 'control_slice'));
  const strikeCoords = isSmashSetup
    ? landingCoords
    : getPostBounceCoords(landingCoords, ballStart, targetId, validKey, card.speed, gameState.spinMomentum, gameState.surface);
  const shotVector = { from: ballStart, to: strikeCoords };

  // Trigger player movement toward the post-bounce strike point (or bounce point on smash setups)
  const reach = startInFlightMovement('1P', targetId, strikeCoords, speedCfg.duration, false, card.speed, card.tag);

  // Hitter recovery: CPU immediately begins recovering toward baseline center
  startHitterRecovery('CPU', card.tag, validKey, gameState.cpuCondition, speedCfg.duration);

  // Animate ball from its current position on court through bounce to strike/rebound coords
  const isWinnerShot = (reach && reach.isWinner) || card.tag === 'PUNISH';

  recordMatchShot({
    hitter: 'CPU',
    cardKey: validKey,
    speed: card.speed,
    tag: card.tag,
    from: ballStart,
    bounce: landingCoords,
    to: isWinnerShot ? getReboundCoords(landingCoords, ballStart, 75) : strikeCoords,
    outcome: isWinnerShot ? 'winner' : 'rally'
  });

  if (isWinnerShot) {
    const reboundCoords = getReboundCoords(landingCoords, ballStart, 75);
    animateWinnerBall(ballStart, landingCoords, reboundCoords, speedCfg.duration, () => {
      spawnPersistentBallMark(landingCoords, ballStart, validKey, gameState.surface);
      playBounce();
    }, () => {
      resolveShotArrival('1P', targetId, card.speed, card.tag, initialDist, initialPosId, reach, shotVector, true, validKey);
    });
  } else if (isSmashSetup) {
    animateBallTo(landingCoords, speedCfg.duration, speedCfg.timing, () => {
      resolveShotArrival('1P', targetId, card.speed, card.tag, initialDist, initialPosId, reach, shotVector, false, validKey);
    });
  } else {
    animateWinnerBall(ballStart, landingCoords, strikeCoords, speedCfg.duration, () => {
      spawnPersistentBallMark(landingCoords, ballStart, validKey, gameState.surface);
      playBounce();
    }, () => {
      resolveShotArrival('1P', targetId, card.speed, card.tag, initialDist, initialPosId, reach, shotVector, true, validKey);
    });
  }
}

/* --- ARRIVAL, REACHABILITY & WINNER ENGINE --- */
function resolveShotArrival(receiver, targetId, shotSpeed, incomingTag, initialDist, initialPosId, reachResult, shotVector, alreadyRebounded = false, incomingCardKey = '') {
  const currentPosId = receiver === 'CPU' ? gameState.cpuPos : gameState.playerPos;
  const rec = COURT_CELLS[initialPosId || currentPosId];
  const tgt = COURT_CELLS[targetId];
  const isCornerTarget = Boolean(tgt && tgt.isCorner);
  const gridDist = (initialDist !== undefined) ? initialDist : (Math.abs(tgt.col - rec.col) + Math.abs(tgt.depth - rec.depth));
  const isServe = (incomingTag === 'SERVE');
  const isUnreachable = Boolean(reachResult && reachResult.isWinner);
  const isCleanWinner = isUnreachable || (!isServe && incomingTag === 'PUNISH');

  // Compute effective movement effort from actual reachability when available
  let dist = gridDist;
  if (!isServe && reachResult && reachResult.maxCoverable > 0) {
    const effortRatio = reachResult.distPx / reachResult.maxCoverable;
    if (effortRatio > 0.72) dist = 2;
    else if (effortRatio > 0.35) dist = 1;
    else dist = 0;
  }

  // Deep corner targets count as +1 effective distance unit further away from the defender
  if (!isServe && isCornerTarget) {
    dist += 1;
  }

  // Clean Winner / Ace Check via Reachability Engine
  if (isCleanWinner) {
    const winner = (receiver === 'CPU') ? '1P' : 'CPU';

    // Defender stays stranded at their sprint reach on court (no sudden teleport)
    const defEntity = (receiver === 'CPU') ? 'cpu-entity' : 'player-entity';
    const defPos = getEntityCoords(defEntity);
    if (defPos) {
      if (receiver === 'CPU') {
        setCpuCoords(defPos);
        gameState.cpuPos = getNearestCell(defPos, 'opp');
      } else {
        setPlayerCoords(defPos);
        gameState.playerPos = getNearestCell(defPos, 'ply');
      }
    }

    playWinnerSound();
    updateLastShotOutcome(isServe ? 'ace' : 'winner');
    if (isServe) {
      setFeed("ACE!", `${winner} fired an unreturnable Ace!`);
    } else {
      setFeed("CLEAN WINNER!", `${winner} hit an unreturnable winner${isCornerTarget ? ' into the corner pocket' : ' past the court'}!`);
    }

    const epoch = sessionEpoch;
    setTimeout(() => {
      if (epoch !== sessionEpoch) return;
      registerPointWin(winner, isServe ? "Ace." : "Unreturnable winner.");
    }, 450);
    return;
  }

  // Update position & rally nuance tracking
  gameState.rallyLength++;
  gameState.lastShotSpeed = shotSpeed;
  gameState.lastShotTag = incomingTag;
  gameState.distanceMoved = dist;
  if (shotVector && shotVector.to) {
    setBallStatePos(shotVector.to);
  }

  if (!alreadyRebounded) {
    if (shotVector && shotVector.to) {
      spawnBounceMark(shotVector.to);
      spawnPersistentBallMark(shotVector.to, shotVector.from, incomingCardKey, gameState.surface);
    }
    playBounce();
  }

  const isScramble = !isServe && (
    (reachResult && reachResult.resultingCondition === 'SCRAMBLE')
    || (!reachResult && dist >= 2)
    || (isCornerTarget && dist >= 2)
    || (tgt.depth === 0 && incomingTag === 'TOUCH')
  );

  const resolvedCellId = (tgt && tgt.parentId) ? tgt.parentId : targetId;
  // Defenders require additional stamina expenditure to return balls struck cleanly into the corners
  const cornerStaminaTax = (!isServe && isCornerTarget && dist >= 2) ? 1 : 0;

  const wasAtNet = Boolean(COURT_CELLS[initialPosId]?.depth === 0);
  const isHighBall = (incomingTag === 'RESET' || incomingTag === 'DEFENSE');
  const isNetSmashSetup = !isServe && !isScramble && wasAtNet && shotSpeed !== 'fast' && incomingCardKey !== 'control_slice';
  const isOpportunity = !isServe && (isHighBall || isNetSmashSetup);

  if (receiver === 'CPU') {
    gameState.cpuPos = resolvedCellId;
    gameState.cpuCondition = isOpportunity ? 'OPPORTUNITY' : (isScramble ? 'SCRAMBLE' : 'IN_POSITION');
    gameState.cpuStamina = Math.max(1, (isScramble ? 2 : 3) - cornerStaminaTax);
    drawCpuHand(false);
    const isCpuAtNet = Boolean(COURT_CELLS[gameState.cpuPos]?.depth === 0);
    if (isOpportunity || (isCpuAtNet && !isScramble)) {
      grantSituationalSmash('CPU');
    }
    const epoch = sessionEpoch;
    setTimeout(() => {
      if (epoch !== sessionEpoch) return;
      executeCpuRally();
    }, 180);
  } else {
    // 1P Receives
    gameState.playerPos = resolvedCellId;

    if (isOpportunity) {
      enterPlayerTurn('OPPORTUNITY', 3, dist, shotSpeed, incomingTag);
      setFeed(isHighBall ? "HIGH BALL — SMASH OPPORTUNITY!" : "NET INTERCEPT — SMASH OPPORTUNITY!", "");
    } else if (isScramble) {
      const nextStamina = Math.max(1, 2 - cornerStaminaTax);
      enterPlayerTurn('SCRAMBLE', nextStamina, dist, shotSpeed, incomingTag);
      setFeed(isCornerTarget ? "CORNER SCRAMBLE!" : "DEFENSIVE SCRAMBLE!", isCornerTarget ? "Pinned in deep corner (+1 dist / stamina tax)!" : "");
    } else {
      const nextStamina = Math.max(1, 3 - cornerStaminaTax);
      enterPlayerTurn('IN_POSITION', nextStamina, dist, shotSpeed, incomingTag);
      setFeed("In Position", "", { record: false });
    }
  }
}

function enterPlayerTurn(state, stamina, distanceMoved, incomingSpeed, incomingTag) {
  console.log('[DEBUG] enterPlayerTurn called:', { state, stamina, distanceMoved, incomingSpeed });
  gameState.turn = '1P';
  gameState.playerCondition = state;
  gameState.stamina = stamina;
  gameState.distanceMoved = distanceMoved;
  gameState.lastShotSpeed = incomingSpeed;
  gameState.lastShotTag = incomingTag;

  // Draw or refresh player's rally hand
  drawPlayerHand(false);

  // If in opportunity state or positioned at the net (non-scramble), ensure smash_winner is in hand
  const isPlayerAtNet = Boolean(COURT_CELLS[gameState.playerPos]?.depth === 0);
  if (state === 'OPPORTUNITY' || (isPlayerAtNet && state !== 'SCRAMBLE')) {
    grantSituationalSmash('1P');
  }

  updateUI(selectCard);
  saveGameState();
}

/* --- TOURNAMENT & MATCH LIFECYCLE --- */
function resetMatchForRound(roundIndex, { keepPlayerMasterDeck = true } = {}) {
  gameState.tournamentRound = Math.max(0, Math.min(TOURNAMENT_ROUNDS.length - 1, roundIndex || 0));
  gameState.surface = getRoundSurface(gameState.tournamentMode, gameState.tournamentRound);
  applySurfaceTheme(gameState.surface);

  gameState.playerScore = 0;
  gameState.cpuScore = 0;
  gameState.playerGames = 0;
  gameState.cpuGames = 0;
  gameState.pointsPlayed = 0;
  gameState.currentServer = 'CPU';
  gameState.serveAttempt = 1;
  gameState.turn = 'TRANSIT';
  gameState.gameTrail = [];
  gameState.matchShots = [];
  // In a Grass tournament, turf wear accumulates across rounds (QF fresh -> FINAL worn baselines!)
  const preserveGrassAcrossRounds = (gameState.tournamentMode === 'grass' && gameState.tournamentRound > 0 && keepPlayerMasterDeck);
  if (!preserveGrassAcrossRounds) {
    gameState.grassWear = [];
  }
  gameState.matchStats = {
    playerAces: 0,
    cpuAces: 0,
    playerWinners: 0,
    cpuWinners: 0,
    playerErrors: 0,
    cpuErrors: 0,
    longestRally: 0,
    totalShots: 0
  };

  clearSurfaceMarks(!preserveGrassAcrossRounds);
  if (preserveGrassAcrossRounds) {
    renderGrassWearLayer(gameState.grassWear, gameState.surface);
  }
  if (!keepPlayerMasterDeck) {
    resetPlayerDecks();
  }
  refreshDecksForNewGame();
}

/* --- SCORING & SET ROTATION (FIRST TO 3 GAMES, NORMAL ADVANTAGE) --- */
function registerPointWin(winner, reason = "") {
  const epoch = sessionEpoch;
  const roundInfo = getTournamentRound(gameState.tournamentRound || 0, gameState.tournamentDraw);
  const oppShort = roundInfo.opponent.shortName;

  if (winner === '1P') {
    gameState.playerScore++;
  } else {
    gameState.cpuScore++;
  }
  gameState.pointsPlayed++;

  const p = gameState.playerScore;
  const c = gameState.cpuScore;
  const isGameWon = (p >= 4 || c >= 4) && Math.abs(p - c) >= 2;

  if (isGameWon) {
    const pWon = p > c;
    if (pWon) {
      gameState.playerGames = (gameState.playerGames || 0) + 1;
    } else {
      gameState.cpuGames = (gameState.cpuGames || 0) + 1;
    }

    const isMatchWon = (gameState.playerGames >= MATCHES_GAMES_TO_WIN || gameState.cpuGames >= MATCHES_GAMES_TO_WIN);

    gameState.turn = 'OVER';
    setFeed(
      isMatchWon
        ? (pWon ? `MATCH TO 1P!` : `MATCH TO ${oppShort}!`)
        : (pWon ? `GAME TO 1P!` : `GAME TO ${oppShort}!`),
      isMatchWon ? `${reason} (${gameState.playerGames}-${gameState.cpuGames})` : `${reason} Preparing deck tweak...`
    );
    updateUI();

    if (isMatchWon) {
      const roundIdx = gameState.tournamentRound || 0;
      const isChampion = pWon && (roundIdx >= TOURNAMENT_ROUNDS.length - 1);

      if (!Array.isArray(gameState.tournamentHistory)) gameState.tournamentHistory = [];
      const existingIdx = gameState.tournamentHistory.findIndex(h => h.roundIndex === roundIdx);
      const record = {
        roundIndex: roundIdx,
        roundCode: roundInfo.code,
        opponentName: roundInfo.opponent.name,
        surface: gameState.surface,
        playerGames: gameState.playerGames,
        cpuGames: gameState.cpuGames,
        won: pWon
      };
      if (existingIdx >= 0) gameState.tournamentHistory[existingIdx] = record;
      else gameState.tournamentHistory.push(record);

      if (isChampion) {
        clearSavedGameState();
      } else {
        saveGameState();
      }

      setTimeout(() => {
        if (epoch !== sessionEpoch) return;
        openMatchResultModal({
          pWon,
          isChampion,
          reason,
          onNextRound: () => {
            openPostGameDraftModal(true, reason, (draftRes) => {
              sessionEpoch++;
              resetMatchForRound(roundIdx + 1, { keepPlayerMasterDeck: true });
              saveGameState();
              initPoint();
              if (draftRes && draftRes.swapped) {
                const addedName = CARD_LIBRARY[draftRes.added]?.name || draftRes.added;
                const removedName = CARD_LIBRARY[draftRes.removed]?.name || draftRes.removed;
                setFeed(
                  `DECK UPDATED: +${addedName.toUpperCase()} (×${draftRes.newCopyCount})`,
                  `Replaced ${removedName} · ${getTournamentRound(gameState.tournamentRound, gameState.tournamentDraw).code} starting`
                );
              }
            });
          },
          onRematch: () => {
            sessionEpoch++;
            resetMatchForRound(roundIdx, { keepPlayerMasterDeck: true });
            saveGameState();
            initPoint();
          },
          onNewTournament: () => {
            clearSavedGameState();
            showSplash();
          }
        });
      }, 650);
      return;
    }

    saveGameState();
    setTimeout(() => {
      if (epoch !== sessionEpoch) return;
      openPostGameDraftModal(pWon, reason, (draftRes) => {
        gameState.playerScore = 0;
        gameState.cpuScore = 0;
        gameState.pointsPlayed = 0;
        gameState.currentServer = gameState.currentServer === '1P' ? 'CPU' : '1P';
        clearSurfaceMarks(false);
        refreshDecksForNewGame();
        saveGameState();
        initPoint();
        if (draftRes && draftRes.swapped) {
          const addedName = CARD_LIBRARY[draftRes.added]?.name || draftRes.added;
          const removedName = CARD_LIBRARY[draftRes.removed]?.name || draftRes.removed;
          setFeed(
            `DECK UPDATED: +${addedName.toUpperCase()} (×${draftRes.newCopyCount})`,
            `Replaced ${removedName} · Next game starting`
          );
        }
      });
    }, 600);
    return;
  }

  setFeed(winner === '1P' ? "POINT TO 1P" : `POINT TO ${oppShort}`, reason);
  updateUI();
  saveGameState();

  setTimeout(() => {
    if (epoch !== sessionEpoch) return;
    initPoint();
  }, 1100);
}

// Surface helper for live switching via URL (?surface=clay|grass|hard) or console window.surface('clay')
export function setActiveSurface(surfaceKey) {
  const key = normalizeSurfaceKey(surfaceKey);
  gameState.surface = key;
  applySurfaceTheme(key);
  clearSurfaceMarks(true);
  renderGrassWearLayer(gameState.grassWear, key);
  updateUI(selectCard);
  console.log(`[DEBUG] Court surface set to: ${key.toUpperCase()}`);
  return key;
}

if (typeof window !== 'undefined') {
  window.surface = setActiveSurface;
}

function startNewTournament(mode = 'hard') {
  sessionEpoch++;
  clearSavedGameState();
  gameState.tournamentMode = mode === 'tour' ? 'tour' : normalizeSurfaceKey(mode);
  gameState.tournamentDraw = generateTournamentDraw();
  gameState.tournamentHistory = [];
  resetMatchForRound(0, { keepPlayerMasterDeck: false });

  const launchMatch = () => {
    markTutorialSeen();
    saveGameState();
    initPoint();
  };

  if (!hasSeenTutorial()) {
    openHowToPlayModal(launchMatch);
  } else {
    launchMatch();
  }
}

function resumeSavedTournament() {
  const snapshot = loadSavedSnapshot();
  if (!snapshot) {
    startNewTournament(gameState.tournamentMode || 'hard');
    return;
  }

  sessionEpoch++;
  restoreGameStateFromSave(snapshot);
  applySurfaceTheme(gameState.surface);
  clearSurfaceMarks(true);
  renderGrassWearLayer(gameState.grassWear, gameState.surface);

  const isMatchAlreadyOver = (gameState.playerGames >= MATCHES_GAMES_TO_WIN || gameState.cpuGames >= MATCHES_GAMES_TO_WIN);
  if (isMatchAlreadyOver) {
    const pWon = gameState.playerGames > gameState.cpuGames;
    const roundIdx = gameState.tournamentRound || 0;
    const isChampion = pWon && (roundIdx >= TOURNAMENT_ROUNDS.length - 1);
    updateUI(selectCard);
    openMatchResultModal({
      pWon,
      isChampion,
      reason: 'Saved match concluded.',
      onNextRound: () => {
        openPostGameDraftModal(true, '', () => {
          sessionEpoch++;
          resetMatchForRound(roundIdx + 1, { keepPlayerMasterDeck: true });
          saveGameState();
          initPoint();
        });
      },
      onRematch: () => {
        sessionEpoch++;
        resetMatchForRound(roundIdx, { keepPlayerMasterDeck: true });
        saveGameState();
        initPoint();
      },
      onNewTournament: () => {
        clearSavedGameState();
        showSplash();
      }
    });
    return;
  }

  // If saved cleanly on player's turn with a valid hand, resume right in place!
  if (gameState.turn === '1P' && gameState.playerHand.length > 0) {
    const pCoords = gameState.playerNormCoords
      ? normalizedToStageCoords(gameState.playerNormCoords)
      : getCellCenter(gameState.playerPos);
    const cCoords = gameState.cpuNormCoords
      ? normalizedToStageCoords(gameState.cpuNormCoords)
      : getCellCenter(gameState.cpuPos);
    const bTarget = gameState.ballNormCoords
      ? normalizedToStageCoords(gameState.ballNormCoords)
      : (gameState.ballPos || pCoords);

    setPlayerCoords(pCoords);
    setCpuCoords(cCoords);
    setBallStatePos(bTarget);
    renderEntities(pCoords, cCoords, bTarget, true);
    setFeed(
      gameState.playerCondition === 'SERVE' ? `SERVE (1P)` : 'MATCH RESUMED',
      '',
      { record: false }
    );
    updateUI(selectCard);
    return;
  }

  // Otherwise restart cleanly from the current serve
  initPoint(gameState.serveAttempt === 2);
}

function showSplash() {
  sessionEpoch++;
  clearSelection();

  const urlParams = (typeof window !== 'undefined' && window.location)
    ? new URLSearchParams(window.location.search)
    : null;
  const hasExplicitSurface = Boolean(urlParams && urlParams.get('surface'));
  const savedSummary = getSavedRunSummary();

  const initialMode = hasExplicitSurface
    ? getSurfaceFromUrl()
    : (savedSummary ? savedSummary.tournamentMode : 'hard');

  applySurfaceTheme(getRoundSurface(initialMode, 0));

  openSplashScreen({
    initialMode,
    savedSummary,
    onPreviewSurface: (surfKey) => {
      applySurfaceTheme(surfKey);
    },
    onContinue: () => {
      resumeSavedTournament();
    },
    onNewTournament: (chosenMode) => {
      startNewTournament(chosenMode);
    },
    onHowToPlay: () => {
      openHowToPlayModal();
    }
  });
}

// iOS Require Install gate (forces standalone Home Screen launch on iPhone/iPad Safari)
function checkIosInstallGate() {
  const ua = navigator.userAgent || '';
  const isIos = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isStandalone = window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
  const installOverlay = document.getElementById('install-overlay');
  if (isIos && !isStandalone && installOverlay) {
    installOverlay.style.display = 'flex';
    return true;
  }
  return false;
}

// Initial boot
function boot() {
  resetPlayerDecks();
  resetCpuDecks();
  if (checkIosInstallGate()) return;
  showSplash();
}

if (document.readyState === 'loading') {
  window.addEventListener('load', boot);
} else {
  boot();
}

window.addEventListener('resize', () => {
  if (gameState.playerNormCoords) {
    gameState.playerCoords = normalizedToStageCoords(gameState.playerNormCoords);
  }
  if (gameState.cpuNormCoords) {
    gameState.cpuCoords = normalizedToStageCoords(gameState.cpuNormCoords);
  }
  let ballTarget = gameState.ballPos;
  if (gameState.ballNormCoords) {
    ballTarget = normalizedToStageCoords(gameState.ballNormCoords);
    gameState.ballPos = ballTarget;
  }
  renderEntities(gameState.playerCoords || gameState.playerPos, gameState.cpuCoords || gameState.cpuPos, ballTarget, true);
  renderGrassWearLayer(gameState.grassWear, gameState.surface);
});
