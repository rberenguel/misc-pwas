const ATTACK_TEMPLATES = [
  { name: 'Kesa-giri', angle: Math.PI * 0.26, windup: 0.55, strike: 0.21, reach: 2.55, weight: 1.06, isThrust: false },
  { name: 'Gyaku-Kesa', angle: Math.PI * 0.74, windup: 0.55, strike: 0.21, reach: 2.55, weight: 1.06, isThrust: false },
  { name: 'Yoko Right', angle: 0.04, windup: 0.58, strike: 0.21, reach: 2.48, weight: 0.92, isThrust: false },
  { name: 'Yoko Left', angle: Math.PI - 0.04, windup: 0.58, strike: 0.21, reach: 2.48, weight: 0.92, isThrust: false },
  { name: 'Shomen', angle: Math.PI * 0.5, windup: 0.61, strike: 0.22, reach: 2.68, weight: 1.28, isThrust: false },
  { name: 'Kiri-age', angle: -Math.PI * 0.28, windup: 0.53, strike: 0.20, reach: 2.42, weight: 0.90, isThrust: false },
  { name: 'Tsuki', angle: Math.PI * 0.5, windup: 0.49, strike: 0.18, reach: 2.82, weight: 0.98, isThrust: true }
];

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
    this.active = false;
    this.finished = false;
    this.elapsed = 0;
    this.hitStop = 0;
    this.cameraShake = 0;
    this.parryZoom = 0;
    this.deathT = 0;
    this.deathSide = 1;
    this.kills = 0;
    this.stats = { parries: 0, hits: 0 };

    this.waitingLine = [];
    this.fallenBlades = [];
    this.nextWarriorTimer = 0;
    this.targetSwitchTimer = 0;

    this.player = {
      x: 0,
      z: 3.3,
      vx: 0,
      vz: 0,
      hp: 1,
      stamina: 100,
      maxStamina: 100, // Permanently drops with every cut taken (death by a thousand cuts)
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
      stepAccum: 0
    };

    this._initWaitingLine();
    this._spawnActiveEnemy(0, -2.0);
    this.distance = Math.hypot(this.player.x - this.enemy.x, this.player.z - this.enemy.z);
  }

  _difficulty() {
    // Gentle, realistic escalation as you fell more samurai
    const k = Math.min(14, this.kills);
    return {
      windupScale: Math.max(0.82, 1.12 - k * 0.018),
      aggression: Math.min(0.92, 0.68 + k * 0.016),
      blockChance: Math.min(0.56, 0.34 + k * 0.016),
      feintChance: k >= 3 ? Math.min(0.24, (k - 2) * 0.022) : 0,
      comboChance: Math.min(0.55, 0.22 + k * 0.024),
      speed: Math.min(3.0, 2.35 + k * 0.045)
    };
  }

  _initWaitingLine() {
    this.waitingLine = [];
    const reserveCount = 5;
    const spacing = 1.4;
    for (let i = 0; i < reserveCount; i++) {
      const offsetIdx = i - (reserveCount - 1) * 0.5;
      this.waitingLine.push({
        x: offsetIdx * spacing,
        z: -5.0 - Math.abs(offsetIdx) * 0.3,
        stance: ['chudan', 'jodan', 'hasso', 'waki'][i % 4]
      });
    }
  }

  _refillWaitingLine() {
    // Keep 5 warriors visibly arrayed along the far side of the courtyard relative to player
    while (this.waitingLine.length < 5) {
      const dirX = -this.player.x;
      const dirZ = -this.player.z;
      const len = Math.hypot(dirX, dirZ) || 1;
      const baseAngle = Math.atan2(dirZ / len, dirX / len);
      const spread = (Math.random() - 0.5) * 1.45;
      const a = baseAngle + spread;
      const r = 5.4 + Math.random() * 1.2;
      this.waitingLine.push({
        x: Math.cos(a) * r,
        z: Math.sin(a) * r,
        stance: ['chudan', 'jodan', 'hasso', 'waki'][Math.floor(Math.random() * 4)]
      });
    }
  }

  _spawnActiveEnemy(x, z) {
    // Approaching samurai hold Chudan (center point forward) so blind tap-thrusts are naturally parried
    this.enemy = {
      x,
      z,
      vx: 0,
      vz: 0,
      wounds: 0,
      stance: 'chudan',
      state: 'idle',
      stateTimer: 1.15,
      stateDur: 1.15,
      stateT: 0,
      currentAttack: null,
      attackResolved: false,
      comboLeft: 0,
      strafeDir: Math.random() < 0.5 ? -1 : 1,
      strafeTimer: 1.15,
      feinted: false,
      deflectAngle: 0,
      deflectRiposte: false,
      lastPlayerAngle: null,
      repeatCount: 0
    };
  }

  start() {
    this.active = true;
    this.finished = false;
  }

  _screenToTip(x, y) {
    const w = window.innerWidth || 390;
    const h = (window.innerHeight || 844) * 0.78; // blade zone height
    const nx = Math.max(-1, Math.min(1, ((x / w) - 0.5) * 2.1));
    const ny = Math.max(-1, Math.min(1, (0.5 - (y / h)) * 2.1));
    return { x: nx, y: ny };
  }

  playerSlash(stroke) {
    if (!this.active || this.finished) return;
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
    const exhaustion = Math.max(0, 1 - p.stamina / 48);
    const bloodLoss = Math.max(0, 1 - p.maxStamina / 100);
    const strain = Math.min(1, exhaustion * 0.72 + bloodLoss * 0.55);

    const startTip = this._screenToTip(stroke.x0, stroke.y0);
    const endTip = this._screenToTip(stroke.x1, stroke.y1);
    const chamberDist = Math.hypot(startTip.x - p.tip.x, startTip.y - p.tip.y);
    const cutDist = Math.max(0.35, Math.hypot(endTip.x - startTip.x, endTip.y - startTip.y));

    // Real travel time: if the blade tip is already at the start of the slash, chambering is instant;
    // if it has to swing across from the opposite side first, it takes real time & momentum!
    const chamberTime = Math.min(0.24, 0.04 + chamberDist * 0.11) * (1 + strain * 0.55);
    const cleaveTime = Math.max(0.24, Math.min(0.36, 0.34 - stroke.power * 0.05 + cutDist * 0.04)) * (1 + strain * 0.52);

    const cost = 12 + stroke.power * 16.5 + chamberDist * 6;
    p.stamina = Math.max(0, p.stamina - cost);
    // Cumulative arm/lung wear from swinging hard through a whole school of samurai
    if (stroke.power > 0.85) {
      p.maxStamina = Math.max(12, p.maxStamina - (stroke.power - 0.75) * 1.6);
    }
    p.staminaRegenDelay = 1.15 + bloodLoss * 0.45;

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
    if (!this.active || this.finished) return;
    const p = this.player;
    if (p.action === 'slash' && p.actionT < 0.80) return;
    if (p.action === 'thrust' && p.actionT < 0.78) return;
    if (p.action === 'parryRecoil' && p.actionT < 0.74) return;

    const exhaustion = Math.max(0, 1 - p.stamina / 48);
    const bloodLoss = Math.max(0, 1 - p.maxStamina / 100);
    const strain = Math.min(1, exhaustion * 0.72 + bloodLoss * 0.55);

    p.stamina = Math.max(0, p.stamina - 16);
    p.staminaRegenDelay = 1.05 + bloodLoss * 0.35;

    p.action = 'thrust';
    p.actionT = 0;
    p.actionDur = 0.38 + strain * 0.24;
    p.slashAngle = Math.PI * 0.5;
    p.slashPower = (1.0 + p.lungeBoost * 0.4) * (1 - strain * 0.45);
    p.pendingStroke = null;
    p.slashGeom = pos
      ? { type: 'point', x: pos.x, y: pos.y }
      : { type: 'point', x: window.innerWidth * 0.5, y: window.innerHeight * 0.42 };
    p.slashResolved = false;

    this._impulsePlayerForward(1.45 * (1 - strain * 0.4));
    this.cb.onPlayerSwing?.(p.slashPower);
  }

  playerDash(strafeDir, forwardDir) {
    if (!this.active || this.finished) return;
    const p = this.player;
    if (p.dashCooldown > 0 || p.stamina < 8) return;

    p.stamina = Math.max(0, p.stamina - 15);
    p.staminaRegenDelay = Math.max(p.staminaRegenDelay, 0.48);

    const toEnemyX = this.enemy.x - p.x;
    const toEnemyZ = this.enemy.z - p.z;
    const dist = Math.max(0.01, Math.hypot(toEnemyX, toEnemyZ));
    const fwdX = toEnemyX / dist;
    const fwdZ = toEnemyZ / dist;
    const rightX = -fwdZ;
    const rightZ = fwdX;

    const speed = forwardDir > 0.3 ? 8.2 : 7.0;
    p.vx = (fwdX * forwardDir + rightX * strafeDir) * speed;
    p.vz = (fwdZ * forwardDir + rightZ * strafeDir) * speed;
    p.dashTimer = 0.2;
    p.dashCooldown = 0.44;
    if (forwardDir > 0.3) {
      p.lungeBoost = 1.0;
    } else {
      p.invuln = Math.max(p.invuln, 0.16);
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
    const curveLeverage = isCurvedRedirect ? 0.30 : 0;
    const angleLeverage = cross * 0.42 + oppose * 0.18;

    const playerMomentum = (stroke.power * (0.68 + angleLeverage) + fwdMomentum + curveLeverage) * approachBonus;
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

    e.attackResolved = true;
    e.state = 'recover';
    e.stateDur = 0.24;
    e.stateTimer = 0.24;
    e.stateT = 0;

    p.action = 'parryRecoil';
    p.actionT = 0;
    p.actionDur = 0.15;

    this.stats.parries += 1;
    this.hitStop = 0.036;
    this.cameraShake = 0.34;
    this.cb.onParry?.('glance');
    this.cb.onCallout?.('流し', 'subtle');
  }

  _triggerHeavyPushback() {
    const p = this.player;
    const e = this.enemy;

    e.attackResolved = true;
    e.state = 'recover';
    e.stateDur = 0.18;
    e.stateTimer = 0.18;
    e.stateT = 0;

    // Shove player back a step from the heavy steel clash
    this._impulsePlayerForward(-2.8);
    p.action = 'parryRecoil';
    p.actionT = 0;
    p.actionDur = 0.22;

    this.hitStop = 0.05;
    this.cameraShake = 0.62;
    this.cb.onParry?.('heavy');
    this.cb.onCallout?.('鍔迫', 'red');
  }

  _triggerPerfectParry() {
    const p = this.player;
    const e = this.enemy;

    e.attackResolved = true;
    e.state = 'parried';
    e.stateDur = 0.60;
    e.stateTimer = 0.60;
    e.stateT = 0;
    e.comboLeft = 0;
    e.parryDir = Math.cos(p.slashAngle) >= 0 ? -1 : 1;

    p.action = 'parryRecoil';
    p.actionT = 0;
    p.actionDur = 0.14;
    p.counterWindow = 0.66;
    // Economy of motion: using the rival's momentum in a clean parry saves your breath
    p.stamina = Math.min(p.maxStamina, p.stamina + 7);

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

    if (this.hitStop > 0) {
      this.hitStop -= dt;
      return;
    }

    if (!this.finished) {
      this.elapsed += dt;
    } else if (this.player.hp <= 0) {
      this.deathT = Math.min(1, this.deathT + dt / 1.05);
    }

    if (this.nextWarriorTimer > 0) {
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
        this._spawnActiveEnemy(next.x, next.z);
        this.targetSwitchTimer = 0.85;
        this._refillWaitingLine();
        this.cb.onNextWarrior?.();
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
    this._resolveArenaConstraints();

    this.distance = Math.hypot(p.x - this.enemy.x, p.z - this.enemy.z);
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
      const baseRegen = p.guardActive ? 4.5 : moving ? 10.5 : 14.5;
      // Recovery slows further as you accumulate kills and blood loss
      const longFightDrag = Math.max(0.55, 1 - this.kills * 0.025);
      p.stamina = Math.min(p.maxStamina, p.stamina + dt * baseRegen * longFightDrag);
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

      const bloodLoss = Math.max(0, 1 - p.maxStamina / 100);
      const exhaustion = Math.max(0, 1 - p.stamina / 40);
      const speedMult = (p.guardActive ? 0.58 : 1.0) * (1 - bloodLoss * 0.30 - exhaustion * 0.22);
      const fwdSpeed = mv.y > 0 ? 3.7 : 2.75;
      const strafeSpeed = 3.0;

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
      if (!p.slashResolved && p.actionT >= 0.44) {
        p.slashResolved = true;
        this._resolvePlayerAttackHit();
      }
    }

    // Fire buffered next swipe cleanly as soon as follow-through clears
    if (p.queuedSlash && p.actionT >= 0.82) {
      const next = p.queuedSlash;
      p.queuedSlash = null;
      p.action = 'idle';
      p.actionT = 0;
      this.playerSlash(next);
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

    if (geom.type === 'polyline' && geom.points && geom.points.length >= 2) {
      let best = Infinity;
      for (let i = 1; i < geom.points.length; i++) {
        const a = geom.points[i - 1];
        const b = geom.points[i];
        const d = pointToSegmentDist(cx, cy, a.x, a.y, b.x, b.y);
        if (d < best) best = d;
      }
      const norm = best / (minDim * distScale);
      if (norm <= 0.145) return 'vital';
      if (norm <= 0.30) return 'glance';
      return 'miss';
    } else if (geom.type === 'segment') {
      const d = pointToSegmentDist(cx, cy, geom.x0, geom.y0, geom.x1, geom.y1);
      const norm = d / (minDim * distScale);
      if (norm <= 0.145) return 'vital';
      if (norm <= 0.30) return 'glance';
      return 'miss';
    } else {
      // Point thrust (Tsuki) requires tighter placement
      const d = Math.hypot(cx - geom.x, cy - geom.y);
      const norm = d / (minDim * distScale);
      if (norm <= 0.10) return 'vital';
      if (norm <= 0.21) return 'glance';
      return 'miss';
    }
  }

  _enemyGuardCovers(p) {
    const e = this.enemy;
    if (p.action === 'thrust') {
      // Approaching or chudan/jodan samurai naturally guard the center line against blind taps
      return e.stance === 'chudan' || e.stance === 'jodan';
    }
    const dx = Math.cos(p.slashAngle);
    const dy = Math.sin(p.slashAngle);
    if (e.stance === 'jodan') return dy > 0.35;
    if (e.stance === 'hasso') return dx > 0.32;
    if (e.stance === 'waki') return dx < -0.32 || dy < -0.3;
    return Math.abs(dy) < 0.38;
  }

  _resolvePlayerAttackHit() {
    const p = this.player;
    const e = this.enemy;
    if (e.state === 'defeated') return;

    const baseReach = p.action === 'thrust' ? 2.55 : 2.52;
    const effectiveReach = baseReach + p.lungeBoost * 0.45;
    if (this.distance > effectiveReach) return;

    // Check invisible hit area first — wide swipes miss cleanly!
    const zone = this._evaluateHitZone(p.slashGeom);
    if (zone === 'miss') return;

    const diff = this._difficulty();
    const isRepeat = e.lastPlayerAngle !== null && Math.cos(p.slashAngle - e.lastPlayerAngle) > 0.78;
    e.repeatCount = isRepeat ? e.repeatCount + 1 : 0;
    e.lastPlayerAngle = p.slashAngle;

    const enemyVulnerable =
      e.state === 'parried' ||
      e.state === 'stagger' ||
      e.state === 'recover' ||
      e.state === 'strike' ||
      (e.state === 'windup' && e.stateT < 0.42);

    if (!enemyVulnerable) {
      const covered = this._enemyGuardCovers(p);
      let parryProb;
      if (p.action === 'thrust') {
        // Blindly clicking/tapping an approaching enemy gets parried off their guard!
        parryProb = covered ? 0.90 : 0.72;
      } else {
        parryProb = covered
          ? Math.min(0.95, 0.56 + diff.blockChance * 0.65)
          : Math.max(0.08, diff.blockChance * 0.42);
      }
      if (e.repeatCount >= 1) parryProb = Math.min(0.96, parryProb + 0.32 * e.repeatCount);
      if (p.lungeBoost > 0.45 && p.action !== 'thrust') parryProb *= 0.8;
      // Deliberate curved cut (e.g., right -> down -> up) hooks around their guard!
      if (Math.abs(p.slashCurvature || 0) >= 0.45 && p.action === 'slash') parryProb *= 0.52;

      if (Math.random() < parryProb) {
        const cleanRead = covered || e.repeatCount >= 1 || p.action === 'thrust';

        e.state = 'deflect';
        e.stateDur = 0.25;
        e.stateTimer = 0.25;
        e.stateT = 0;
        e.currentAttack = null;
        e.deflectAngle = p.action === 'thrust' ? 0.38 : (p.slashAngle + Math.PI * 0.5);
        e.deflectRiposte = cleanRead && Math.random() < (0.30 + diff.aggression * 0.45);

        p.action = 'parryRecoil';
        p.actionT = 0;
        p.actionDur = 0.15;

        this.hitStop = 0.05;
        this.cameraShake = 0.36;
        this.cb.onParry?.(cleanRead);
        return;
      }
    }

    // Contact made! Vital core = lethal; side glance = non-lethal shallow wound
    const isRiposte = e.state === 'parried' || p.counterWindow > 0;
    const isLethal = zone === 'vital' || isRiposte || e.wounds >= 1;
    p.counterWindow = 0;
    this.stats.hits += 1;

    const sprayDx = e.x - p.x;
    const sprayDz = e.z - p.z;
    const sprayLen = Math.hypot(sprayDx, sprayDz) || 1;

    if (!isLethal) {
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
      this.cb.onEnemyHit?.(false, e.x, e.z, sprayDx / sprayLen, sprayDz / sprayLen, p.slashAngle);
      this.cb.onCallout?.('浅手', 'subtle');
      return;
    }

    // Lethal cut — samurai bisects along your exact slashAngle, blood pools, blade stays planted
    e.state = 'defeated';
    this.kills += 1;
    p.bladeBlood = Math.min(1, p.bladeBlood + 0.55);
    this.hitStop = isRiposte ? 0.075 : 0.055;
    this.cameraShake = isRiposte ? 0.72 : 0.48;
    this.cb.onEnemyHit?.(true, e.x, e.z, sprayDx / sprayLen, sprayDz / sprayLen, p.slashAngle);

    const yaw = Math.atan2(p.x - e.x, p.z - e.z);
    this.fallenBlades.push({ x: e.x, z: e.z, yaw });
    if (this.fallenBlades.length > MAX_FALLEN_BLADES) {
      this.fallenBlades.shift();
    }

    this.nextWarriorTimer = 0.5;
    this.cb.onCallout?.('斬', 'gold');
  }

  _updateEnemy(dt) {
    const e = this.enemy;
    const p = this.player;
    if (e.state === 'defeated' || this.finished) return;

    const diff = this._difficulty();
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
        const stances = ['chudan', 'jodan', 'hasso', 'waki'];
        e.stance = dist > 2.8 ? 'chudan' : stances[Math.floor(Math.random() * stances.length)];
      }

      // Rival senses when you're retreating or winded and hunts you down relentlessly
      const hunting = dist > 2.55 || p.stamina < 36;
      let moveFwd = 0;
      if (dist > 2.35) moveFwd = hunting ? 1.24 : 1.0;
      else if (dist < 1.72) moveFwd = -0.45;
      else moveFwd = hunting ? 0.42 : 0.22;

      const spd = diff.speed * (hunting ? 1.12 : 1.0);
      e.vx += ((fwdX * moveFwd * spd + rightX * e.strafeDir * spd * 0.55) - e.vx) * Math.min(1, dt * 6);
      e.vz += ((fwdZ * moveFwd * spd + rightZ * e.strafeDir * spd * 0.55) - e.vz) * Math.min(1, dt * 6);

      if (hunting) e.stateTimer -= dt * 0.35;
      if (e.stateTimer <= 0 && dist < 3.45) {
        this._startEnemyAttack();
      }
    } else if (e.state === 'windup') {
      e.stateTimer -= dt;
      e.stateT = 1 - Math.max(0, e.stateTimer / e.stateDur);

      const press = dist > 1.9 ? 1.5 : 0.2;
      e.vx += (fwdX * press - e.vx) * Math.min(1, dt * 7);
      e.vz += (fwdZ * press - e.vz) * Math.min(1, dt * 7);

      if (!e.feinted && e.stateT > 0.42 && e.stateT < 0.56 && Math.random() < diff.feintChance * dt * 8) {
        e.feinted = true;
        const nextAtk = ATTACK_TEMPLATES[Math.floor(Math.random() * ATTACK_TEMPLATES.length)];
        e.currentAttack = nextAtk;
        e.stateTimer = nextAtk.windup * diff.windupScale * 0.65;
        e.stateDur = e.stateTimer;
        e.stateT = 0.2;
        this.cb.onEnemyGlint?.();
      }

      if (e.stateTimer <= 0) {
        e.state = 'strike';
        e.stateDur = e.currentAttack.strike;
        e.stateTimer = e.stateDur;
        e.stateT = 0;
        e.attackResolved = false;
        e.vx = fwdX * (e.currentAttack.isThrust ? 5.2 : 3.6);
        e.vz = fwdZ * (e.currentAttack.isThrust ? 5.2 : 3.6);
        this.cb.onEnemySwing?.();
      }
    } else if (e.state === 'strike') {
      e.stateTimer -= dt;
      e.stateT = 1 - Math.max(0, e.stateTimer / e.stateDur);
      e.vx *= Math.pow(0.18, dt);
      e.vz *= Math.pow(0.18, dt);

      if (!e.attackResolved && e.stateT >= 0.62) {
        e.attackResolved = true;
        this._resolveEnemyAttackHit();
      }

      if (e.stateTimer <= 0) {
        if (e.comboLeft > 0 && dist < 3.1 && !this.finished) {
          e.comboLeft -= 1;
          this._startEnemyAttack(true);
        } else {
          e.state = 'recover';
          e.stateDur = 0.42;
          e.stateTimer = 0.42;
          e.stateT = 0;
        }
      }
    } else if (e.state === 'deflect') {
      e.stateTimer -= dt;
      e.stateT = 1 - Math.max(0, e.stateTimer / e.stateDur);
      e.vx *= Math.pow(0.08, dt);
      e.vz *= Math.pow(0.08, dt);

      if (e.stateTimer <= 0) {
        if (e.deflectRiposte && dist < 3.0 && !this.finished) {
          e.deflectRiposte = false;
          this._startEnemyAttack(true);
        } else {
          e.state = 'idle';
          e.stateDur = 0.36;
          e.stateTimer = 0.36;
          const stances = ['chudan', 'jodan', 'hasso', 'waki'].filter((s) => s !== e.stance);
          e.stance = stances[Math.floor(Math.random() * stances.length)];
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
        e.stateDur = (0.48 + Math.random() * 0.65) / diff.aggression;
        e.stateTimer = e.stateDur;
      }
    }

    e.x += e.vx * dt;
    e.z += e.vz * dt;
  }

  _startEnemyAttack(isCombo = false) {
    const e = this.enemy;
    const diff = this._difficulty();
    const tpl = ATTACK_TEMPLATES[Math.floor(Math.random() * ATTACK_TEMPLATES.length)];
    e.currentAttack = tpl;
    e.state = 'windup';
    const scale = diff.windupScale * (isCombo ? 0.84 : 1.0);
    e.stateDur = tpl.windup * scale;
    e.stateTimer = e.stateDur;
    e.stateT = 0;
    e.attackResolved = false;
    e.feinted = false;
    if (!isCombo) {
      e.comboLeft = Math.random() < diff.comboChance ? 1 : 0;
    }
    this.cb.onEnemyGlint?.();
  }

  _resolveEnemyAttackHit() {
    const p = this.player;
    const e = this.enemy;
    const atk = e.currentAttack;
    if (!atk) return;

    if (this.distance > atk.reach || p.invuln > 0) return;

    if (p.guardActive) {
      const guardLine = p.guardBladeAngle + Math.PI * 0.5;
      const aligned = atk.isThrust
        ? true
        : Math.abs(Math.sin(guardLine - atk.angle)) >= 0.36;

      if (aligned) {
        const heldMs = performance.now() - p.guardStartTime;
        if (heldMs <= 210) {
          this._triggerPerfectParry();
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
    p.maxStamina = Math.max(0, p.maxStamina - bleed);
    p.stamina = Math.max(0, Math.min(p.maxStamina, p.stamina - bleed * 1.1));
    p.staminaRegenDelay = 0.9;

    const hitDx = p.x - e.x;
    const hitDz = p.z - e.z;
    const hitLen = Math.hypot(hitDx, hitDz) || 1;

    this.hitStop = 0.075;
    this.cameraShake = 0.92;
    this.cb.onPlayerHit?.(p.x, p.z, hitDx / hitLen, hitDz / hitLen, bleed);

    if (p.maxStamina <= 0) {
      p.hp = 0;
      this.finished = true;
      this.deathT = 0;
      this.deathSide = (atk && Math.cos(atk.angle) >= 0) ? 1 : -1;
      this.cb.onCallout?.('敗', 'red');
      clearTimeout(this._endTimer);
      this._endTimer = setTimeout(() => {
        if (this.finished) this.cb.onDuelEnd?.();
      }, 1350);
    } else {
      this.cb.onCallout?.('深手', 'red');
    }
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
