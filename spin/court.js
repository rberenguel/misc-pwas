/* --- COURT GEOMETRY & ENTITY RENDERER --- */
import { getSurfaceConfig } from './surfaces.js';

export const COURT_CELLS = {
  // CPU half (Top)
  'c-opp-dp-l': { col: 0, depth: 1, half: 'opp', label: 'OP-BL' },
  'c-opp-dp-c': { col: 1, depth: 1, half: 'opp', label: 'OP-BC' },
  'c-opp-dp-r': { col: 2, depth: 1, half: 'opp', label: 'OP-BR' },
  'c-opp-sv-l': { col: 0, depth: 0, half: 'opp', label: 'OP-SL' },
  'c-opp-sv-c': { col: 1, depth: 0, half: 'opp', label: 'OP-SC' },
  'c-opp-sv-r': { col: 2, depth: 0, half: 'opp', label: 'OP-SR' },
  'c-opp-cn-l': { col: 0, depth: 1, half: 'opp', isCorner: true, parentId: 'c-opp-dp-l', label: 'OP-CN-L' },
  'c-opp-cn-r': { col: 2, depth: 1, half: 'opp', isCorner: true, parentId: 'c-opp-dp-r', label: 'OP-CN-R' },
  'c-opp-scn-l': { col: 0, depth: 0, half: 'opp', isCorner: true, isFrontCorner: true, parentId: 'c-opp-sv-l', label: 'OP-SCN-L' },
  'c-opp-scn-r': { col: 2, depth: 0, half: 'opp', isCorner: true, isFrontCorner: true, parentId: 'c-opp-sv-r', label: 'OP-SCN-R' },

  // Player half (Bottom)
  'c-ply-sv-l': { col: 0, depth: 0, half: 'ply', label: '1P-SL' },
  'c-ply-sv-c': { col: 1, depth: 0, half: 'ply', label: '1P-SC' },
  'c-ply-sv-r': { col: 2, depth: 0, half: 'ply', label: '1P-SR' },
  'c-ply-dp-l': { col: 0, depth: 1, half: 'ply', label: '1P-BL' },
  'c-ply-dp-c': { col: 1, depth: 1, half: 'ply', label: '1P-BC' },
  'c-ply-dp-r': { col: 2, depth: 1, half: 'ply', label: '1P-BR' },
  'c-ply-cn-l': { col: 0, depth: 1, half: 'ply', isCorner: true, parentId: 'c-ply-dp-l', label: '1P-CN-L' },
  'c-ply-cn-r': { col: 2, depth: 1, half: 'ply', isCorner: true, parentId: 'c-ply-dp-r', label: '1P-CN-R' },
  'c-ply-scn-l': { col: 0, depth: 0, half: 'ply', isCorner: true, isFrontCorner: true, parentId: 'c-ply-sv-l', label: '1P-SCN-L' },
  'c-ply-scn-r': { col: 2, depth: 0, half: 'ply', isCorner: true, isFrontCorner: true, parentId: 'c-ply-sv-r', label: '1P-SCN-R' }
};

export function getSpeedConfig(speed, surfaceKey = 'hard', cardKey = '') {
  const surface = getSurfaceConfig(surfaceKey);
  let baseDuration = 620;
  let timing = 'cubic-bezier(0.2, 0.8, 0.25, 1)';

  switch (speed) {
    case 'fast':
      baseDuration = 380;
      timing = 'cubic-bezier(0.12, 0.85, 0.3, 1)';
      break;
    case 'slow':
      baseDuration = 920;
      timing = 'cubic-bezier(0.25, 0.85, 0.45, 1)';
      break;
    case 'normal':
    default:
      baseDuration = 620;
      timing = 'cubic-bezier(0.2, 0.8, 0.25, 1)';
      break;
  }

  let mult = surface.flightDurationMult;
  if (cardKey === 'control_slice') {
    // Low-skidding knife slice drives flatter through grass/hard, slows slightly on clay grit
    mult *= surface.id === 'grass' ? 0.90 : (surface.id === 'clay' ? 1.04 : 0.96);
  }

  return {
    duration: Math.round(baseDuration * mult),
    timing
  };
}

export function getCellCenter(id) {
  if (!id) return { x: 0, y: 0 };
  if (typeof id === 'object' && typeof id.x === 'number' && typeof id.y === 'number') {
    return id;
  }
  const el = document.getElementById(id);
  if (!el) return { x: 0, y: 0 };
  const rect = el.getBoundingClientRect();
  const stageEl = document.getElementById('court-stage');
  const stageRect = stageEl ? stageEl.getBoundingClientRect() : { left: 0, top: 0 };
  return {
    x: rect.left - stageRect.left + rect.width / 2,
    y: rect.top - stageRect.top + rect.height / 2
  };
}

export function getCourtStageCoords() {
  const courtEl = document.getElementById('court');
  const stageEl = document.getElementById('court-stage');
  if (!courtEl || !stageEl) return { left: 0, top: 0, right: 300, bottom: 360, width: 300, height: 360 };
  const c = courtEl.getBoundingClientRect();
  const s = stageEl.getBoundingClientRect();
  return {
    left: c.left - s.left,
    top: c.top - s.top,
    right: c.right - s.left,
    bottom: c.bottom - s.top,
    width: c.width,
    height: c.height
  };
}

export function stageToNormalizedCoords(coords) {
  if (!coords || typeof coords.x !== 'number' || typeof coords.y !== 'number') return null;
  const court = getCourtStageCoords();
  if (!court || court.width <= 0 || court.height <= 0) return null;
  return {
    x: (coords.x - court.left) / court.width,
    y: (coords.y - court.top) / court.height
  };
}

export function normalizedToStageCoords(norm) {
  if (!norm || typeof norm.x !== 'number' || typeof norm.y !== 'number') return null;
  const court = getCourtStageCoords();
  return {
    x: court.left + norm.x * court.width,
    y: court.top + norm.y * court.height
  };
}

export function getNetCoords(hitterPosId, targetPosId) {
  const court = getCourtStageCoords();
  const netEl = document.querySelector('.net-separator');
  const stageEl = document.getElementById('court-stage');
  let y = court.top + court.height / 2;
  if (netEl && stageEl) {
    const nr = netEl.getBoundingClientRect();
    const sr = stageEl.getBoundingClientRect();
    y = nr.top - sr.top + nr.height / 2;
  }

  const hCoords = getCellCenter(hitterPosId);
  const tCoords = getCellCenter(targetPosId);
  const dy = tCoords.y - hCoords.y;
  let t = 0.5;
  if (Math.abs(dy) > 0.001) {
    t = (y - hCoords.y) / dy;
  }
  t = Math.max(0.15, Math.min(0.85, t));
  const x = hCoords.x + t * (tCoords.x - hCoords.x);
  return { x, y };
}

export function getOutOfBoundsCoords(hitterPosId, targetPosId, errorType = 'long') {
  const court = getCourtStageCoords();
  const hCoords = getCellCenter(hitterPosId);
  const tCoords = getCellCenter(targetPosId);

  if (errorType === 'long') {
    const dx = tCoords.x - hCoords.x;
    const dy = tCoords.y - hCoords.y;
    const isHittingUp = dy < 0; // towards CPU
    const outY = isHittingUp ? (court.top - 28) : (court.bottom + 28);
    const scale = Math.abs((outY - hCoords.y) / (dy || 1));
    const outX = Math.max(court.left - 15, Math.min(court.right + 15, hCoords.x + dx * scale));
    return { x: outX, y: outY };
  } else if (errorType === 'wide-left') {
    return { x: court.left - 28, y: tCoords.y };
  } else { // wide-right
    return { x: court.right + 28, y: tCoords.y };
  }
}

export function getReboundCoords(landingPos, fromPos, reboundDist = 75) {
  const court = getCourtStageCoords();
  const landing = (typeof landingPos === 'object' && landingPos !== null && 'x' in landingPos)
    ? landingPos
    : getCellCenter(landingPos);
  const from = (typeof fromPos === 'object' && fromPos !== null && 'x' in fromPos)
    ? fromPos
    : getCellCenter(fromPos);

  const dx = landing.x - from.x;
  const dy = landing.y - from.y;
  const dist = Math.hypot(dx, dy) || 1;
  const ux = dx / dist;
  const uy = dy / dist;

  // Project ray to the end of the court (past baseline or sideline)
  const targetY = uy < 0 ? (court.top - 24) : (court.bottom + 24);
  const distToEndY = Math.abs(uy) > 0.05 ? Math.abs((targetY - landing.y) / uy) : reboundDist;
  let effectiveDist = Math.max(reboundDist, distToEndY);

  if (Math.abs(ux) > 0.05) {
    const targetX = ux < 0 ? (court.left - 24) : (court.right + 24);
    const distToEndX = Math.abs((targetX - landing.x) / ux);
    effectiveDist = Math.min(effectiveDist, Math.max(reboundDist, distToEndX));
  }

  return {
    x: landing.x + ux * effectiveDist,
    y: landing.y + uy * effectiveDist
  };
}

export function triggerNetShake() {
  const netEl = document.querySelector('.net-separator');
  if (!netEl) return;
  netEl.classList.remove('net-hit');
  void netEl.offsetWidth; // force reflow
  netEl.classList.add('net-hit');
  setTimeout(() => netEl.classList.remove('net-hit'), 350);
}

export function triggerStrokeArc(entityId, strokeWing = 'FOREHAND') {
  const el = document.getElementById(entityId);
  if (!el) return;

  const isCPU = (entityId === 'cpu-entity');
  const isBH = (strokeWing === 'BACKHAND');

  const animClass = isCPU
    ? (isBH ? 'swing-cpu-backhand' : 'swing-cpu-forehand')
    : (isBH ? 'swing-backhand' : 'swing-forehand');

  el.classList.remove('swing-forehand', 'swing-backhand', 'swing-cpu-forehand', 'swing-cpu-backhand');
  void el.offsetWidth; // Force CSS reflow to re-trigger
  el.classList.add(animClass);
  setTimeout(() => {
    el.classList.remove(animClass);
  }, 290);
}

export function getShotLandingCoords(targetId, cardKey = '', isServe = false, spinMomentum = 0) {
  const el = document.getElementById(targetId);
  const stageEl = document.getElementById('court-stage');
  if (!el || !stageEl) return getCellCenter(targetId);

  const rect = el.getBoundingClientRect();
  const stageRect = stageEl.getBoundingClientRect();
  const cell = COURT_CELLS[targetId];
  const isCorner = Boolean(cell && cell.isCorner);

  const centerX = rect.left - stageRect.left + rect.width / 2;
  const centerY = rect.top - stageRect.top + rect.height / 2;
  const maxOffsetX = isCorner ? Math.max(3, rect.width * 0.22) : Math.max(8, rect.width * 0.32);
  const maxOffsetY = isCorner ? Math.max(3, rect.height * 0.22) : Math.max(6, rect.height * 0.28);

  let offsetX = (Math.random() - 0.5) * 2 * maxOffsetX;
  let offsetY = (Math.random() - 0.5) * 2 * maxOffsetY;

  if (isCorner) {
    const cornerDirX = (cell.col === 0) ? -1 : 1;
    if (cell.isFrontCorner) {
      // Front drop pocket: land tight near the net and sideline
      const netDirY = (cell.half === 'ply') ? -1 : 1;
      offsetX = cornerDirX * (maxOffsetX * 0.25) + (Math.random() - 0.5) * (maxOffsetX * 0.35);
      offsetY = netDirY * (maxOffsetY * 0.25) + (Math.random() - 0.5) * (maxOffsetY * 0.30);
    } else {
      // Deep corner pocket: bounce in the front-inner part so post-bounce carry exits through the corner
      const cornerDirY = (cell.half === 'ply') ? 1 : -1;
      offsetX = cornerDirX * (maxOffsetX * 0.25) + (Math.random() - 0.5) * (maxOffsetX * 0.35);
      offsetY = -cornerDirY * (maxOffsetY * 0.15) + (Math.random() - 0.5) * (maxOffsetY * 0.35);
    }
  } else if (isServe) {
    const tDir = (cell && cell.col === 0) ? 1 : -1;
    const deepDir = (cell && cell.half === 'ply') ? 1 : -1;
    if (cardKey === 't_cannon_serve') {
      // Paint the center T line so post-bounce trajectory cuts sharply toward the middle
      offsetX = tDir * (maxOffsetX * (1.15 + Math.random() * 0.55));
      offsetY = deepDir * (maxOffsetY * 0.55) + (Math.random() - 0.5) * (maxOffsetY * 0.25);
    } else if (cardKey === 'slice_serve' || cardKey === 'kick_twist_serve') {
      // Slice / twist kick serve pulls wide toward the outer sideline
      offsetX = -tDir * (maxOffsetX * (0.25 + Math.random() * 0.45));
      offsetY = deepDir * (maxOffsetY * 0.15) + (Math.random() - 0.5) * (maxOffsetY * 0.25);
    } else if (cardKey === 'flat_serve') {
      // Flat serve targets either the T corner or the wide corner
      const goT = Math.random() < 0.55;
      offsetX = goT
        ? tDir * (maxOffsetX * (0.95 + Math.random() * 0.55))
        : -tDir * (maxOffsetX * (0.10 + Math.random() * 0.40));
      offsetY = deepDir * (maxOffsetY * 0.55) + (Math.random() - 0.5) * (maxOffsetY * 0.25);
    } else {
      // Safe kick serve lands comfortably in the middle of the box
      offsetX = tDir * (maxOffsetX * 0.45) + (Math.random() - 0.5) * (maxOffsetX * 0.25);
      offsetY = deepDir * (maxOffsetY * 0.25) + (Math.random() - 0.5) * (maxOffsetY * 0.25);
    }
  } else {
    const baseDir = (cell && cell.half === 'ply') ? 1 : -1;
    if (cardKey === 'disguised_drop' || cardKey === 'feather_drop') {
      const netDir = -baseDir;
      offsetY = netDir * (maxOffsetY * 0.78) + (Math.random() - 0.5) * (maxOffsetY * 0.18);
    } else if (cardKey === 'emergency_slice') {
      // Weak defensive floater bounces shallow near the service line
      const netDir = -baseDir;
      offsetY = netDir * (maxOffsetY * 0.85) + (Math.random() - 0.5) * (maxOffsetY * 0.15);
    } else if (cardKey === 'crosscourt_drive' || cardKey === 'topspin' || cardKey === 'inside_out_laser' || cardKey === 'heavy_looper') {
      // Bounces mid-deep inside the court before kicking through to the baseline
      offsetY = baseDir * (maxOffsetY * 0.15) + (Math.random() - 0.5) * (maxOffsetY * 0.25);
    } else if (cardKey === 'control_slice') {
      // Slice bounces shorter/shallower in the box
      offsetY = -baseDir * (maxOffsetY * 0.45) + (Math.random() - 0.5) * (maxOffsetY * 0.25);
    } else {
      // Neutral rally / lob bounce inside the backcourt cell
      offsetY = -baseDir * (maxOffsetY * 0.08) + (Math.random() - 0.5) * (maxOffsetY * 0.25);
    }

    // Accumulated spin shifts bounce depth
    if (cell && cell.depth === 1 && spinMomentum !== 0) {
      offsetY += baseDir * (spinMomentum * 3.0);
    }
  }

  const padX = isCorner ? 4 : 8;
  const padY = isCorner ? 4 : 6;
  const clampedX = Math.max(rect.left - stageRect.left + padX, Math.min(rect.right - stageRect.left - padX, centerX + offsetX));
  const clampedY = Math.max(rect.top - stageRect.top + padY, Math.min(rect.bottom - stageRect.top - padY, centerY + offsetY));

  return { x: clampedX, y: clampedY };
}

/**
 * Computes the post-bounce strike coordinates where the ball carries after hitting landingCoords.
 * Also aligns landingCoords.x if the post-bounce trajectory is clamped by the sideline so
 * (fromCoords -> landingCoords -> strikeCoords) is strictly collinear.
 */
export function getPostBounceCoords(landingCoords, fromCoords, targetId, cardKey = '', speed = 'normal', spinMomentum = 0, surfaceKey = 'hard') {
  const surface = getSurfaceConfig(surfaceKey);
  const court = getCourtStageCoords();
  const cell = COURT_CELLS[targetId];
  const is1PTarget = Boolean(cell && cell.half === 'ply');
  const isDeepCell = Boolean(cell && cell.depth === 1);

  const from = (typeof fromCoords === 'object' && fromCoords !== null && 'x' in fromCoords)
    ? fromCoords
    : getCellCenter(fromCoords);
  const landing = (typeof landingCoords === 'object' && landingCoords !== null && 'x' in landingCoords)
    ? landingCoords
    : getCellCenter(targetId);

  let carryDist = 38;
  if (cardKey === 'feather_drop') {
    carryDist = 11 * surface.dropCarryMult;
  } else if (cardKey === 'disguised_drop') {
    carryDist = 15 * surface.dropCarryMult;
  } else if (cardKey === 'emergency_slice') {
    carryDist = 24 * surface.postBounceCarryMult;
  } else if (cardKey === 'control_slice') {
    // Low-skidding knife slice bites and drives through the turf (especially lethal on Grass)
    carryDist = 34 * surface.sliceSkidMult;
  } else if (cardKey === 'moonball_lob' || cardKey === 'heavy_looper') {
    carryDist = 41 * surface.postBounceCarryMult;
  } else if (speed === 'fast') {
    carryDist = 46 * surface.postBounceCarryMult;
  } else if (speed === 'normal') {
    carryDist = 38 * surface.postBounceCarryMult;
  }

  if (isDeepCell && spinMomentum !== 0) {
    const spinScale = spinMomentum > 0 ? surface.topspinKickMult : surface.sliceSkidMult;
    carryDist = Math.max(18, carryDist + spinMomentum * 4.5 * spinScale);
  }

  const dx = landing.x - from.x;
  const dy = landing.y - from.y;
  const dist = Math.hypot(dx, dy) || 1;
  const t = (dist + carryDist) / dist;

  const rawStrikeX = from.x + dx * t;
  const rawStrikeY = from.y + dy * t;

  const padX = (cell && cell.isCorner) ? 5 : 10;
  const deepKickPad = Math.max(0, spinMomentum * 3 * surface.topspinKickMult);
  const minTop = (!is1PTarget && isDeepCell) ? (court.top - 14 - deepKickPad) : (court.top + 8);
  const maxBottom = (is1PTarget && isDeepCell) ? (court.bottom + 14 + deepKickPad) : (court.bottom - 8);

  const strikeX = Math.max(court.left + padX, Math.min(court.right - padX, rawStrikeX));
  const strikeY = Math.max(minTop, Math.min(maxBottom, rawStrikeY));

  // Keep landing.x collinear with (from -> strike) so the ball never kinks at the bounce
  if (Math.abs(strikeY - from.y) > 1) {
    const ratioY = (landing.y - from.y) / (strikeY - from.y);
    landing.x = from.x + (strikeX - from.x) * ratioY;
  }

  return {
    x: strikeX,
    y: strikeY
  };
}

export function getReceiverMovementTarget(receiver, currentPosId, targetId, ballCoords, isServe = false, incomingSpeed = 'normal', spinMomentum = 0) {
  const is1P = (receiver === '1P');
  const cell = COURT_CELLS[targetId];
  const col = cell ? cell.col : 1;

  let strokeWing = 'FOREHAND';
  let offsetX = 0;
  // ballCoords is already the post-bounce strike point; stand slightly behind it
  const offsetY = is1P ? 4 : -4;

  if (is1P) {
    // 1P right-handed: col 0 is Backhand wing, col 2 is Forehand wing, col 1 is center
    if (col === 0) {
      if (incomingSpeed === 'slow') {
        // Slow ball: step around backhand into an Inside-Out Forehand drive!
        strokeWing = 'INSIDE_OUT_FOREHAND';
        offsetX = -20; // Position to the LEFT of the ball
      } else {
        // Fast or normal ball: jammed on Backhand
        strokeWing = 'BACKHAND';
        offsetX = 18; // Position to the RIGHT of the ball
      }
    } else {
      // col 1 or 2: natural Forehand
      strokeWing = 'FOREHAND';
      offsetX = -18; // Position to the LEFT of the ball
    }
  } else {
    // CPU right-handed (top): col 0 is Forehand wing, col 2 is Backhand wing
    if (col === 2) {
      if (incomingSpeed === 'slow') {
        // Step around to forehand
        strokeWing = 'INSIDE_OUT_FOREHAND';
        offsetX = 20; // Position to the RIGHT of the ball (screen space)
      } else {
        // Jammed on Backhand
        strokeWing = 'BACKHAND';
        offsetX = -18; // Position to the LEFT of the ball (screen space)
      }
    } else {
      // col 0 or 1: natural Forehand
      strokeWing = 'FOREHAND';
      offsetX = 18; // Position to the RIGHT of the ball (screen space)
    }
  }

  const court = getCourtStageCoords();
  // Allow receiver to stand behind the baseline to meet deep post-bounce balls
  const minTop = !is1P ? (court.top - 18) : (court.top + 8);
  const maxBottom = is1P ? (court.bottom + 18) : (court.bottom - 8);
  const clampedX = Math.max(court.left + 12, Math.min(court.right - 12, ballCoords.x + offsetX));
  const clampedY = Math.max(minTop, Math.min(maxBottom, ballCoords.y + offsetY));

  return {
    cellId: (cell && cell.parentId) ? cell.parentId : targetId,
    strokeWing,
    coords: {
      x: clampedX,
      y: clampedY
    }
  };
}

export function getServeReturnPosition(receiver, serveTargetId) {
  const tgt = COURT_CELLS[serveTargetId];
  const col = tgt ? tgt.col : 1;
  const colLetter = col === 0 ? 'l' : (col === 1 ? 'c' : 'r');
  return receiver === 'CPU' ? `c-opp-dp-${colLetter}` : `c-ply-dp-${colLetter}`;
}

export function getServeReturnCoords(receiver, serveTargetId, bounceCoords, fromCoords, cardKey = '') {
  const returnCellId = getServeReturnPosition(receiver, serveTargetId);
  const returnCenter = getCellCenter(returnCellId);
  const tgt = COURT_CELLS[serveTargetId];
  const tDir = (tgt && tgt.col === 0) ? 1 : -1; // +1 toward center T on left box, -1 on right box
  const court = getCourtStageCoords();
  const is1P = (receiver === '1P');
  const from = (typeof fromCoords === 'object' && fromCoords !== null && 'x' in fromCoords)
    ? fromCoords
    : getCellCenter(fromCoords);
  const bounce = (typeof bounceCoords === 'object' && bounceCoords !== null && 'x' in bounceCoords)
    ? bounceCoords
    : getCellCenter(serveTargetId);

  const returnY = is1P ? (court.bottom + 2) : (court.top - 2);
  let targetReturnX;

  if (cardKey === 't_cannon_serve') {
    // Fires sharply down the center T away from the returner
    targetReturnX = returnCenter.x + tDir * (36 + Math.random() * 24);
  } else if (cardKey === 'flat_serve') {
    // Targets either the T or wide corner
    const dir = Math.random() < 0.55 ? tDir : -tDir;
    targetReturnX = returnCenter.x + dir * (30 + Math.random() * 26);
  } else if (cardKey === 'slice_serve' || cardKey === 'kick_twist_serve') {
    // Slices / kicks wide toward the sideline
    targetReturnX = returnCenter.x - tDir * (34 + Math.random() * 22);
  } else {
    // Safe kick serve lands comfortably near the returner
    targetReturnX = returnCenter.x + (Math.random() - 0.5) * 20;
  }

  const padX = (cardKey === 'slice_serve' || cardKey === 'kick_twist_serve') ? 2 : 8;
  const returnX = Math.max(court.left + padX, Math.min(court.right - padX, targetReturnX));

  // Keep bounce.x strictly collinear on the line from server -> receiver so the bounce mark never drifts left/right
  if (Math.abs(returnY - from.y) > 1) {
    const ratioY = (bounce.y - from.y) / (returnY - from.y);
    bounce.x = from.x + (returnX - from.x) * ratioY;
  }

  return {
    cellId: returnCellId,
    coords: { x: returnX, y: returnY }
  };
}

export function getServeSetupPositions(server = '1P', isDeuce = true) {
  const court = getCourtStageCoords();
  const playerCellId = (server === '1P')
    ? (isDeuce ? 'c-ply-dp-r' : 'c-ply-dp-l')
    : (isDeuce ? 'c-ply-dp-l' : 'c-ply-dp-r');
  const cpuCellId = (server === '1P')
    ? (isDeuce ? 'c-opp-dp-l' : 'c-opp-dp-r')
    : (isDeuce ? 'c-opp-dp-r' : 'c-opp-dp-l');

  const pCenter = getCellCenter(playerCellId);
  const cCenter = getCellCenter(cpuCellId);

  const playerCoords = {
    x: pCenter.x,
    y: court.bottom + 8
  };
  const cpuCoords = {
    x: cCenter.x,
    y: court.top - 8
  };

  const ballCoords = (server === '1P')
    ? { x: playerCoords.x + (isDeuce ? -6 : 6), y: playerCoords.y - 8 }
    : { x: cpuCoords.x + (isDeuce ? -6 : 6), y: cpuCoords.y + 8 };

  return {
    playerPos: playerCellId,
    playerCoords,
    cpuPos: cpuCellId,
    cpuCoords,
    ballCoords
  };
}

export function getEntityCoords(entityId) {
  const el = document.getElementById(entityId);
  if (!el) return null;
  const left = parseFloat(el.style.left);
  const top = parseFloat(el.style.top);
  if (!isNaN(left) && !isNaN(top)) {
    return { x: left, y: top };
  }
  return null;
}

export function getNearestCell(coords, half = 'ply') {
  if (!coords) return half === 'ply' ? 'c-ply-dp-c' : 'c-opp-dp-c';
  let nearestId = half === 'ply' ? 'c-ply-dp-c' : 'c-opp-dp-c';
  let minDist = Infinity;
  for (const [id, cell] of Object.entries(COURT_CELLS)) {
    if (cell.half === half && !cell.isCorner) {
      const center = getCellCenter(id);
      const d = Math.hypot(coords.x - center.x, coords.y - center.y);
      if (d < minDist) {
        minDist = d;
        nearestId = id;
      }
    }
  }
  return nearestId;
}

export function calculateHitterRecovery(hitter, currentCoords, condition = 'NEUTRAL', cardTag = 'RALLY', cardKey = '') {
  const is1P = (hitter === '1P');
  const baselineCenterId = is1P ? 'c-ply-dp-c' : 'c-opp-dp-c';
  const centerCoords = getCellCenter(baselineCenterId);
  const start = currentCoords || centerCoords;

  if (condition === 'SERVE' || cardTag === 'SERVE') {
    // Serving player recovers ~78% toward baseline center mark so deep returns to the open side can apply pressure
    const court = getCourtStageCoords();
    const centerX = court.left + court.width / 2;
    const baseY = is1P ? (court.bottom - 10) : (court.top + 10);
    return {
      coords: {
        x: start.x + 0.78 * (centerX - start.x),
        y: baseY
      },
      ratio: 0.78
    };
  }

  let ratioX = 0.85; // standard neutral recovery reaches baseline center column
  let ratioY = 0.85;

  if (cardTag === 'RESET' || cardKey === 'moonball_lob') {
    // High hanging lob: buys full recovery to baseline center even out of scramble
    ratioX = 0.96;
    ratioY = 0.96;
  } else if (cardKey === 'emergency_slice' || cardTag === 'DEFENSE') {
    // High-arc defensive chip: buys strong recovery back into center
    ratioX = 0.78;
    ratioY = 0.78;
  } else if (cardKey === 'control_slice' || cardKey === 'heavy_looper') {
    // Slow floating slice / high looper: plenty of time to recover to center
    ratioX = 0.88;
    ratioY = 0.88;
  } else if (cardKey === 'disguised_drop' || cardKey === 'feather_drop') {
    // Touch drop: recovers laterally toward center while staying slightly closer in depth
    ratioX = 0.78;
    ratioY = 0.50;
  } else if (condition === 'OPPORTUNITY') {
    // Aggressive attack balance
    ratioX = 0.85;
    ratioY = 0.80;
  } else if (condition === 'SCRAMBLE') {
    if (cardTag === 'HAIL-MARY' || cardKey === 'running_slap' || cardKey === 'topspin' || cardKey === 'inside_out_laser') {
      // Desperate fast gamble on the run: limited recovery
      ratioX = 0.42;
      ratioY = 0.42;
    } else {
      // Controlled rally return while stretched: recovers into center territory
      ratioX = 0.68;
      ratioY = 0.68;
    }
  }

  const recX = start.x + ratioX * (centerCoords.x - start.x);
  const recY = start.y + ratioY * (centerCoords.y - start.y);

  return {
    coords: { x: recX, y: recY },
    ratio: ratioX
  };
}

export function calculateReachability(receiver, defenderCoords, targetCoords, duration = 620, stamina = 3, condition = 'NEUTRAL', isServe = false, incomingTag = 'RALLY', isCornerTarget = false, momentumPenalty = null, surfaceKey = 'hard') {
  const surface = getSurfaceConfig(surfaceKey);
  const distPx = Math.hypot(targetCoords.x - defenderCoords.x, targetCoords.y - defenderCoords.y);

  if (isServe) {
    // Fast serves leave a tight reaction window; scaled by surface (Clay expands reach, Grass tightens it)
    const fastServeCutoff = Math.round(405 * surface.flightDurationMult);
    const baseServeCoverable = (duration <= fastServeCutoff) ? 33 : 40;
    const serveMaxCoverable = Math.round(baseServeCoverable * surface.serveAceReachMult);
    const serveSprintSpeed = 0.24 * surface.sprintSpeedMult;
    const serveSprintDur = Math.round(distPx / serveSprintSpeed);

    if (distPx > serveMaxCoverable) {
      return {
        canReach: false,
        isWinner: true,
        distPx: Math.round(distPx),
        maxCoverable: serveMaxCoverable,
        endCoords: targetCoords,
        sprintSpeed: serveSprintSpeed,
        sprintDuration: Math.max(120, Math.min(duration, serveSprintDur)),
        resultingCondition: 'SCRAMBLE'
      };
    }
    const isStretchedServe = distPx > serveMaxCoverable * 0.75;
    return {
      canReach: true,
      isWinner: false,
      distPx: Math.round(distPx),
      maxCoverable: serveMaxCoverable,
      endCoords: targetCoords,
      sprintSpeed: serveSprintSpeed,
      sprintDuration: Math.max(110, Math.min(duration, serveSprintDur)),
      resultingCondition: isStretchedServe ? 'SCRAMBLE' : 'IN_POSITION'
    };
  }

  // Base sprint speed in px/ms scaled by court surface traction
  const baseSpeed = 0.48 * surface.sprintSpeedMult;

  let staminaMod = 1.0;
  if (stamina >= 2) staminaMod = 1.04;
  else if (stamina === 1) staminaMod = 0.96;
  else staminaMod = 0.86;

  let condMod = 1.0;
  if (condition === 'SCRAMBLE') condMod = 0.85;
  else if (condition === 'OPPORTUNITY') condMod = 1.10;

  let momentumMod = 1.0;
  if (momentumPenalty === 'WRONG_FOOTED') {
    momentumMod = Math.max(0.76, 1 - 0.12 * surface.momentumPenaltyMult);
  } else if (momentumPenalty === 'WHIPLASH') {
    momentumMod = Math.max(0.84, 1 - 0.07 * surface.momentumPenaltyMult);
  }

  const sprintSpeed = baseSpeed * staminaMod * condMod * momentumMod;
  const rawMaxCoverable = duration * sprintSpeed;
  // Corner targets tighten the effective reach window (punishing defenders out of position)
  const maxCoverable = isCornerTarget ? (rawMaxCoverable * 0.86) : rawMaxCoverable;
  const sprintDuration = Math.round(distPx / (sprintSpeed || 0.25));

  if (distPx > maxCoverable || incomingTag === 'PUNISH') {
    // Unreachable or Punish Smash: Clean Winner!
    return {
      canReach: false,
      isWinner: true,
      distPx: Math.round(distPx),
      maxCoverable: Math.round(maxCoverable),
      endCoords: targetCoords,
      sprintSpeed,
      sprintDuration,
      resultingCondition: 'SCRAMBLE'
    };
  }

  // Reachable! Corner targets or wrong-footing stretch the defender earlier
  let stretchThreshold = isCornerTarget ? 0.48 : 0.72;
  if (momentumPenalty === 'WRONG_FOOTED') stretchThreshold -= 0.08;
  else if (momentumPenalty === 'WHIPLASH') stretchThreshold -= 0.05;

  const isStretched = (distPx > stretchThreshold * maxCoverable);
  return {
    canReach: true,
    isWinner: false,
    distPx: Math.round(distPx),
    maxCoverable: Math.round(maxCoverable),
    endCoords: targetCoords,
    sprintSpeed,
    sprintDuration,
    resultingCondition: isStretched ? 'SCRAMBLE' : 'IN_POSITION'
  };
}

const activeEntityAnimations = new Map();

export function cancelEntityMovement(entityId) {
  const anim = activeEntityAnimations.get(entityId);
  if (anim) {
    if (anim.rafId) cancelAnimationFrame(anim.rafId);
    if (anim.timerId) clearTimeout(anim.timerId);
    activeEntityAnimations.delete(entityId);
  }
}

/**
 * C2-smooth human velocity profile: starts at v=0, accelerates smoothly over `accelFrac`,
 * cruises at top speed, then decelerates smoothly to v=0 over `decelFrac`.
 * Returns exact normalized displacement in [0, 1].
 */
export function evaluateHumanProgress(u, accelFrac = 0.32, decelFrac = 0.32) {
  if (u <= 0) return 0;
  if (u >= 1) return 1;

  const a = Math.max(0.05, Math.min(0.49, accelFrac));
  const d = Math.max(0.05, Math.min(0.65, decelFrac));
  const totalRamp = a + d;
  const effA = totalRamp > 0.96 ? (a / totalRamp) * 0.96 : a;
  const effD = totalRamp > 0.96 ? (d / totalRamp) * 0.96 : d;
  const cruise = 1 - effA - effD;
  const vMax = 1 / (0.5 * effA + cruise + 0.5 * effD);

  if (u < effA) {
    return 0.5 * vMax * (u - (effA / Math.PI) * Math.sin((Math.PI * u) / effA));
  }
  const distAccel = 0.5 * vMax * effA;
  if (u <= 1 - effD) {
    return distAccel + vMax * (u - effA);
  }
  const distBeforeDecel = distAccel + vMax * cruise;
  const w = u - (1 - effD);
  return distBeforeDecel + 0.5 * vMax * (w + (effD / Math.PI) * Math.sin((Math.PI * w) / effD));
}

/**
 * Animates a player/CPU entity using human kinematic acceleration, cruise, braking/sliding,
 * subtle lateral footwork arc, and optional wrong-footed inertia drift.
 */
export function moveEntityTo(entityId, cellId, duration = 350, options = {}) {
  const el = document.getElementById(entityId);
  if (!el || !cellId) return;
  const target = getCellCenter(cellId);
  if (!target) return;

  cancelEntityMovement(entityId);

  // Backwards compatibility if a CSS timing string was passed as 4th arg
  const opts = (typeof options === 'string') ? {} : (options || {});
  const mode = opts.mode || 'sprint'; // 'sprint' | 'slide' | 'recovery' | 'step'
  const delayMs = Math.max(0, opts.delay || 0);
  const wrongFootDirX = opts.wrongFootDirX || 0;
  const isTopHalf = (entityId === 'cpu-entity');

  if (duration <= 0) {
    el.style.transition = 'none';
    el.style.left = `${target.x}px`;
    el.style.top = `${target.y}px`;
    return;
  }

  const startAnimation = () => {
    // Begin from the entity's actual current on-screen position (smooth mid-stride interruption)
    const curLeft = parseFloat(el.style.left);
    const curTop = parseFloat(el.style.top);
    const startX = Number.isFinite(curLeft) ? curLeft : target.x;
    const startY = Number.isFinite(curTop) ? curTop : target.y;

    const dx = target.x - startX;
    const dy = target.y - startY;
    const dist = Math.hypot(dx, dy);

    if (dist < 1.5 && wrongFootDirX === 0) {
      el.style.transition = 'none';
      el.style.left = `${target.x}px`;
      el.style.top = `${target.y}px`;
      activeEntityAnimations.delete(entityId);
      return;
    }

    // Choose human acceleration & deceleration profile by footwork type
    let accelFrac = 0.32;
    let decelFrac = 0.30;
    if (mode === 'slide') {
      // Explosive burst then long clay slide deceleration
      accelFrac = 0.22;
      decelFrac = 0.56;
    } else if (mode === 'recovery') {
      // Smooth athletic jog out of follow-through, soft settle into center
      accelFrac = 0.36;
      decelFrac = 0.46;
    } else if (mode === 'step' || dist < 48) {
      // Quick split-step adjustment and crisp plant
      accelFrac = 0.38;
      decelFrac = 0.44;
    }

    // Subtle organic baseline bow on wide lateral runs (humans arc slightly rather than glide on rails)
    const lateralArcMag = (mode !== 'recovery' && Math.abs(dx) > 55)
      ? Math.min(4.5, Math.abs(dx) * 0.024) * (isTopHalf ? -1 : 1)
      : 0;

    // Wrong-footed momentum carry: brief ~5-8px drift in the old direction before braking and reversing
    const wrongFootMag = wrongFootDirX !== 0
      ? wrongFootDirX * Math.min(8.5, Math.max(4.5, dist * 0.055))
      : 0;

    el.style.transition = 'none';
    const startTime = performance.now();
    const animState = { rafId: null, timerId: null };
    activeEntityAnimations.set(entityId, animState);

    const step = (now) => {
      const elapsed = now - startTime;
      const u = Math.min(1, elapsed / duration);
      const s = evaluateHumanProgress(u, accelFrac, decelFrac);

      let x = startX + dx * s;
      let y = startY + dy * s;

      // Apply subtle lateral footwork arc
      if (lateralArcMag !== 0) {
        y += Math.sin(Math.PI * s) * lateralArcMag;
      }

      // Apply brief wrong-footed inertia carry & brake at launch (zero at u=0 and u=1)
      if (wrongFootMag !== 0 && u < 0.85) {
        const tau = 0.11;
        const impulse = (u / tau) * Math.exp(1 - u / tau) * (1 - u) * (1 - u);
        x += wrongFootMag * impulse;
      }

      el.style.left = `${x.toFixed(2)}px`;
      el.style.top = `${y.toFixed(2)}px`;

      if (u < 1) {
        animState.rafId = requestAnimationFrame(step);
      } else {
        el.style.left = `${target.x}px`;
        el.style.top = `${target.y}px`;
        activeEntityAnimations.delete(entityId);
      }
    };

    animState.rafId = requestAnimationFrame(step);
  };

  if (delayMs > 0) {
    const animState = { rafId: null, timerId: null };
    animState.timerId = setTimeout(startAnimation, delayMs);
    activeEntityAnimations.set(entityId, animState);
  } else {
    startAnimation();
  }
}

export function clearSurfaceMarks(clearWear = false) {
  const layer = document.getElementById('surface-marks-layer');
  if (!layer) return;
  if (clearWear) {
    layer.innerHTML = '';
    return;
  }
  // Sweep temporary/per-game marks (clay ball scuffs, clay skids, turf scuffs) while keeping cumulative grass wear canvas
  layer.querySelectorAll('.clay-ball-mark, .clay-skid-mark, .grass-ball-scuff, .grass-brake-scuff').forEach(el => el.remove());
}

/**
 * Accumulates organic Wimbledon-style brown turf wear at a player's footwork location on Grass.
 * Wear builds gradually across the whole match wherever players serve, rally, and brake.
 */
export function recordGrassWear(wearList, stageCoords, weight = 0.14, surfaceKey = 'hard') {
  const surface = getSurfaceConfig(surfaceKey);
  if (!surface.grassScuffs || !Array.isArray(wearList) || !stageCoords) return;

  const norm = stageToNormalizedCoords(stageCoords);
  if (!norm) return;

  // Allow slight wear right behind the baselines (serve/rally stance) within court bounds
  if (norm.x < -0.06 || norm.x > 1.06 || norm.y < -0.10 || norm.y > 1.10) return;

  // Bucket into a soft organic grid so overlapping steps darken the same turf patch naturally
  const gx = Math.round(norm.x / 0.038);
  const gy = Math.round(norm.y / 0.032);
  const key = `${gx}:${gy}`;

  let spot = wearList.find(s => s.key === key);
  if (!spot) {
    spot = {
      key,
      x: Math.max(-0.04, Math.min(1.04, norm.x + (Math.random() - 0.5) * 0.014)),
      y: Math.max(-0.08, Math.min(1.08, norm.y + (Math.random() - 0.5) * 0.012)),
      r: 0.055 + Math.random() * 0.022,
      w: 0
    };
    wearList.push(spot);
  }

  spot.w = Math.min(1, spot.w + weight);
  renderGrassWearLayer(wearList, surfaceKey);
}

/**
 * Renders cumulative brown earth wear patches onto a crisp canvas inside #surface-marks-layer.
 */
export function renderGrassWearLayer(wearList, surfaceKey = 'hard') {
  const surface = getSurfaceConfig(surfaceKey);
  const layer = getSurfaceMarksLayer();
  if (!layer) return;

  let canvas = document.getElementById('grass-wear-canvas');
  if (!surface.grassScuffs || !Array.isArray(wearList) || wearList.length === 0) {
    if (canvas) canvas.remove();
    return;
  }

  const stageEl = document.getElementById('court-stage');
  if (!stageEl) return;
  const stageRect = stageEl.getBoundingClientRect();
  const court = getCourtStageCoords();
  if (stageRect.width <= 0 || stageRect.height <= 0 || court.width <= 0 || court.height <= 0) return;

  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.id = 'grass-wear-canvas';
    layer.prepend(canvas);
  }

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const targetW = Math.round(stageRect.width * dpr);
  const targetH = Math.round(stageRect.height * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, stageRect.width, stageRect.height);

  // Clip wear tightly to the grass court + small baseline apron so it stays inside the turf
  ctx.save();
  ctx.beginPath();
  ctx.rect(court.left, court.top - 8, court.width, court.height + 16);
  ctx.clip();

  drawGrassWearSpots(ctx, wearList, court.left, court.top, court.width, court.height);
  ctx.restore();
}

/**
 * Shared renderer for Wimbledon-style worn brown grass patches (used on live court & Match Artifact).
 */
export function drawGrassWearSpots(ctx, wearList, courtX, courtY, courtW, courtH) {
  if (!ctx || !Array.isArray(wearList) || wearList.length === 0) return;

  wearList.forEach(spot => {
    const w = Math.max(0, Math.min(1, spot.w || 0));
    if (w < 0.06) return;

    const cx = courtX + spot.x * courtW;
    const cy = courtY + spot.y * courtH;
    const radius = (spot.r || 0.062) * courtW * (0.72 + w * 0.45);

    // Gradual progression: pristine green -> subtle olive thinning -> dusty Wimbledon baseline earth
    const coreAlpha = Math.min(0.54, (w - 0.04) * 0.52);
    const midAlpha = Math.min(0.30, (w - 0.04) * 0.28);

    const grad = ctx.createRadialGradient(cx, cy, radius * 0.08, cx, cy, radius);
    if (w < 0.42) {
      grad.addColorStop(0, `rgba(114, 96, 52, ${coreAlpha.toFixed(3)})`);
      grad.addColorStop(0.55, `rgba(88, 80, 40, ${midAlpha.toFixed(3)})`);
      grad.addColorStop(1, 'rgba(88, 80, 40, 0)');
    } else {
      grad.addColorStop(0, `rgba(116, 84, 48, ${coreAlpha.toFixed(3)})`);
      grad.addColorStop(0.45, `rgba(130, 100, 56, ${midAlpha.toFixed(3)})`);
      grad.addColorStop(0.78, `rgba(96, 84, 44, ${(midAlpha * 0.42).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(96, 84, 44, 0)');
    }

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
  });
}

function getSurfaceMarksLayer() {
  let layer = document.getElementById('surface-marks-layer');
  if (!layer) {
    const stageEl = document.getElementById('court-stage');
    if (!stageEl) return null;
    layer = document.createElement('div');
    layer.id = 'surface-marks-layer';
    stageEl.appendChild(layer);
  }
  return layer;
}

function trimLayerMarks(layer, selector, maxCount) {
  const nodes = layer.querySelectorAll(selector);
  if (nodes.length > maxCount) {
    for (let i = 0; i < nodes.length - maxCount; i++) {
      nodes[i].remove();
    }
  }
}

/**
 * Leaves a persistent surface impact mark on Clay (no persistent ball marks on Grass/Hard).
 */
export function spawnPersistentBallMark(pos, fromPos = null, cardKey = '', surfaceKey = 'hard') {
  const surface = getSurfaceConfig(surfaceKey);
  if (!surface.persistentBallMarks) return;
  if (!pos) return;

  const coords = (typeof pos === 'object' && pos !== null && 'x' in pos) ? pos : getCellCenter(pos);
  if (!coords) return;
  const layer = getSurfaceMarksLayer();
  if (!layer) return;

  const from = fromPos
    ? ((typeof fromPos === 'object' && fromPos !== null && 'x' in fromPos) ? fromPos : getCellCenter(fromPos))
    : null;

  let angleDeg = 0;
  if (from) {
    angleDeg = Math.atan2(coords.y - from.y, coords.x - from.x) * (180 / Math.PI);
  }

  // Clay ball mark: elongated dug-in red-clay oval with chalky dust rim
  const isSkidBall = (cardKey === 'control_slice' || cardKey === 'flat_serve' || cardKey === 't_cannon_serve' || cardKey === 'slice_serve' || cardKey === 'inside_out_laser');
  const isDrop = (cardKey === 'disguised_drop' || cardKey === 'feather_drop');
  const markLen = isSkidBall ? 15 : (isDrop ? 8 : 11);
  const markWid = isDrop ? 7 : 6;

  const el = document.createElement('div');
  el.className = 'clay-ball-mark';
  el.style.left = `${coords.x}px`;
  el.style.top = `${coords.y}px`;
  el.style.width = `${markLen}px`;
  el.style.height = `${markWid}px`;
  el.style.transform = `translate(-50%, -50%) rotate(${angleDeg.toFixed(1)}deg)`;
  layer.appendChild(el);
  trimLayerMarks(layer, '.clay-ball-mark', 46);
}

/**
 * Spawns directional footwork slide / skid marks on Clay.
 */
export function spawnSkidMarks(fromPos, toPos, surfaceKey = 'hard', isBrake = false) {
  const surface = getSurfaceConfig(surfaceKey);
  if (!surface.skidMarks) return;
  if (!fromPos || !toPos) return;

  const dx = toPos.x - fromPos.x;
  const dy = toPos.y - fromPos.y;
  const dist = Math.hypot(dx, dy);
  if (dist < (isBrake ? 58 : 82)) return;

  const layer = getSurfaceMarksLayer();
  if (!layer) return;

  const angleDeg = Math.atan2(dy, dx) * (180 / Math.PI);

  // Subtle shoe slide across the final braking stretch
  const slideLen = Math.min(30, Math.max(14, Math.round(dist * (isBrake ? 0.26 : 0.20))));
  const ux = dx / dist;
  const uy = dy / dist;
  const midX = toPos.x - ux * (slideLen * 0.55);
  const midY = toPos.y - uy * (slideLen * 0.55);

  const skid = document.createElement('div');
  skid.className = `clay-skid-mark ${isBrake ? 'hard-brake' : ''}`;
  skid.style.left = `${midX}px`;
  skid.style.top = `${midY}px`;
  skid.style.width = `${slideLen}px`;
  skid.style.transform = `translate(-50%, -50%) rotate(${angleDeg.toFixed(1)}deg)`;
  layer.appendChild(skid);
  trimLayerMarks(layer, '.clay-skid-mark', 14);
}

export function spawnBounceMark(pos) {
  const stageEl = document.getElementById('court-stage');
  if (!stageEl || !pos) return;
  const coords = (typeof pos === 'object' && pos !== null && 'x' in pos) ? pos : getCellCenter(pos);
  if (!coords) return;

  const mark = document.createElement('div');
  mark.className = 'bounce-mark';
  mark.style.left = `${coords.x}px`;
  mark.style.top = `${coords.y}px`;
  stageEl.appendChild(mark);

  setTimeout(() => {
    mark.remove();
  }, 440);
}

export function animateBallTo(pos, duration = 600, timing = 'cubic-bezier(0.2, 0.8, 0.25, 1)', onComplete = null) {
  const ballEl = document.getElementById('ball-entity');
  if (!ballEl) return;
  const targetCoords = (typeof pos === 'object' && pos !== null && 'x' in pos) ? pos : getCellCenter(pos);
  if (!targetCoords) return;

  ballEl.style.display = 'block';
  void ballEl.offsetWidth; // Ensure current left/top are committed before applying transition
  ballEl.style.transition = `left ${duration}ms ${timing}, top ${duration}ms ${timing}, transform ${duration}ms ease-out`;
  ballEl.style.left = `${targetCoords.x}px`;
  ballEl.style.top = `${targetCoords.y}px`;

  if (onComplete) {
    setTimeout(onComplete, duration);
  }
}

export function animateWinnerBall(startCoords, landingCoords, reboundCoords, flightDuration = 600, onBounce = null, onComplete = null) {
  const ballEl = document.getElementById('ball-entity');
  if (!ballEl) return;

  const start = (typeof startCoords === 'object' && startCoords !== null && 'x' in startCoords)
    ? startCoords
    : getCellCenter(startCoords);
  const landing = (typeof landingCoords === 'object' && landingCoords !== null && 'x' in landingCoords)
    ? landingCoords
    : getCellCenter(landingCoords);
  const rebound = (typeof reboundCoords === 'object' && reboundCoords !== null && 'x' in reboundCoords)
    ? reboundCoords
    : getCellCenter(reboundCoords);

  const d1 = Math.hypot(landing.x - start.x, landing.y - start.y) || 1;
  const d2 = Math.hypot(rebound.x - landing.x, rebound.y - landing.y) || 1;
  // Pre-bounce is fast linear flight; post-bounce loses pace off the turf and decelerates to strike height
  const bounceOffset = Math.min(0.70, Math.max(0.45, d1 / (d1 + d2 * 1.85)));
  const totalDuration = Math.round(flightDuration * 1.12);
  const bounceDelay = Math.max(80, Math.round(totalDuration * bounceOffset));
  const postDuration = Math.max(80, totalDuration - bounceDelay);

  ballEl.style.display = 'block';
  ballEl.style.transition = 'none';
  ballEl.style.left = `${start.x}px`;
  ballEl.style.top = `${start.y}px`;
  void ballEl.offsetWidth; // Commit start position

  // Phase 1: Fast linear flight from racket to bounce point
  ballEl.style.transition = `left ${bounceDelay}ms linear, top ${bounceDelay}ms linear`;
  ballEl.style.left = `${landing.x}px`;
  ballEl.style.top = `${landing.y}px`;

  // Phase 2: Ground impact + post-bounce deceleration to strike/rebound point
  setTimeout(() => {
    spawnBounceMark(landing);
    if (onBounce) onBounce();
    void ballEl.offsetWidth;
    ballEl.style.transition = `left ${postDuration}ms cubic-bezier(0.15, 0.78, 0.32, 1), top ${postDuration}ms cubic-bezier(0.15, 0.78, 0.32, 1)`;
    ballEl.style.left = `${rebound.x}px`;
    ballEl.style.top = `${rebound.y}px`;
  }, bounceDelay);

  if (typeof onComplete === 'function') {
    setTimeout(onComplete, totalDuration);
  }
}

export function renderEntities(playerPos, cpuPos, ballPos, instantBall = false) {
  if (playerPos) {
    cancelEntityMovement('player-entity');
    const pCoords = getCellCenter(playerPos);
    const playerEl = document.getElementById('player-entity');
    if (playerEl) {
      playerEl.style.transition = 'none';
      playerEl.style.left = `${pCoords.x}px`;
      playerEl.style.top = `${pCoords.y}px`;
    }
  }

  if (cpuPos) {
    cancelEntityMovement('cpu-entity');
    const cCoords = getCellCenter(cpuPos);
    const cpuEl = document.getElementById('cpu-entity');
    if (cpuEl) {
      cpuEl.style.transition = 'none';
      cpuEl.style.left = `${cCoords.x}px`;
      cpuEl.style.top = `${cCoords.y}px`;
    }
  }

  // Only update or hide ball if ballPos is explicitly provided (not undefined)
  if (ballPos !== undefined) {
    const ballEl = document.getElementById('ball-entity');
    if (ballEl) {
      if (ballPos) {
        const bCoords = (typeof ballPos === 'object' && ballPos !== null && 'x' in ballPos)
          ? ballPos
          : getCellCenter(ballPos);
        if (instantBall) {
          ballEl.style.transition = 'none';
        }
        ballEl.style.display = 'block';
        ballEl.style.left = `${bCoords.x}px`;
        ballEl.style.top = `${bCoords.y}px`;
        if (instantBall) {
          requestAnimationFrame(() => {
            ballEl.style.transition = '';
          });
        }
      } else {
        ballEl.style.display = 'none';
      }
    }
  }
}

export function clearTargetHighlights() {
  document.querySelectorAll('.cell').forEach((el) => {
    el.classList.remove('selectable-target');
    el.onclick = null;
    el.onmouseenter = null;
    el.onmouseleave = null;
  });
}

export function highlightTarget(id, onSelect, onHoverEnter = null, onHoverLeave = null) {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.add('selectable-target');
  el.onclick = (e) => {
    if (e) e.stopPropagation();
    if (typeof onSelect === 'function') {
      onSelect(id);
    }
  };
  if (typeof onHoverEnter === 'function') {
    el.onmouseenter = () => onHoverEnter(id);
  }
  if (typeof onHoverLeave === 'function') {
    el.onmouseleave = () => onHoverLeave(id);
  }
}
