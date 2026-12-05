import * as THREE from 'three';

// Exact 3D closest distance between line segments [p1, q1] and [p2, q2] (zero per-frame allocations)
const _d1 = new THREE.Vector3();
const _d2 = new THREE.Vector3();
const _r = new THREE.Vector3();
const _c1 = new THREE.Vector3();
const _c2 = new THREE.Vector3();

export function segmentToSegmentDist(p1, q1, p2, q2, outMid = null) {
  _d1.subVectors(q1, p1);
  _d2.subVectors(q2, p2);
  _r.subVectors(p1, p2);
  const a = _d1.dot(_d1);
  const e = _d2.dot(_d2);
  const f = _d2.dot(_r);
  const EPS = 1e-6;
  let s = 0;
  let t = 0;

  if (a <= EPS && e <= EPS) {
    if (outMid) outMid.copy(p1).add(p2).multiplyScalar(0.5);
    return p1.distanceTo(p2);
  }
  if (a <= EPS) {
    t = Math.max(0, Math.min(1, f / e));
  } else {
    const c = _d1.dot(_r);
    if (e <= EPS) {
      s = Math.max(0, Math.min(1, -c / a));
    } else {
      const b = _d1.dot(_d2);
      const denom = a * e - b * b;
      s = denom !== 0 ? Math.max(0, Math.min(1, (b * f - c * e) / denom)) : 0;
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = Math.max(0, Math.min(1, -c / a));
      } else if (t > 1) {
        t = 1;
        s = Math.max(0, Math.min(1, (b - c) / a));
      }
    }
  }

  _c1.copy(p1).addScaledVector(_d1, s);
  _c2.copy(p2).addScaledVector(_d2, t);
  if (outMid) outMid.copy(_c1).add(_c2).multiplyScalar(0.5);
  return _c1.distanceTo(_c2);
}

export function pointToSegment3DDist(pt, a, b) {
  _d1.subVectors(b, a);
  const lenSq = _d1.dot(_d1);
  if (lenSq < 1e-6) return pt.distanceTo(a);
  const t = Math.max(0, Math.min(1, _r.subVectors(pt, a).dot(_d1) / lenSq));
  return _c1.copy(a).addScaledVector(_d1, t).distanceTo(pt);
}

export class XRInputManager {
  constructor(scene, combat, callbacks = {}) {
    this.scene = scene;
    this.combat = combat;
    this.cb = callbacks;

    this.dominantHand = 'right'; // 'right' | 'left'
    this.lastClashHand = 'sword'; // 'sword' | 'offhand'
    this.moveVec = { x: 0, y: 0 };

    // Exposed properties matching DuelInput contract so combat.update() works cleanly
    this.guardActive = false;
    this.guardAngle = 0;
    this.guardOffsetX = 0;
    this.guardOffsetY = 0;
    this.guardStartTime = 0;

    // Blade motion state (primary + optional Twin Blades off-hand)
    this.blades = {
      primary: this._makeBladeTracker(),
      offhand: this._makeBladeTracker()
    };

    // Button / stick edge detection
    this._snapLatched = false;
    this._dashPressed = false;
    this._triggerPressed = { left: false, right: false };

    // Roomscale physical step sync (headset XZ inside xrRig)
    this._roomInit = false;
    this._prevHeadLocalX = 0;
    this._prevHeadLocalZ = 0;

    // Pre-allocated math scratch vectors
    this._camRight = new THREE.Vector3();
    this._camUp = new THREE.Vector3();
    this._camFwd = new THREE.Vector3();
    this._headLocalPos = new THREE.Vector3();
    this._torsoBot = new THREE.Vector3();
    this._torsoTop = new THREE.Vector3();
    this._clashMid = new THREE.Vector3();
    this._kunaiPos = new THREE.Vector3();
    this._tmpVel = new THREE.Vector3();
    this._tmpBladeDir = new THREE.Vector3();
    this._tmpEdgeDir = new THREE.Vector3();
    this._tmpWeapQuat = new THREE.Quaternion();

    this._bindControllers();
  }

  _makeBladeTracker() {
    return {
      init: false,
      base: new THREE.Vector3(),
      tip: new THREE.Vector3(),
      prevTip: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      smoothVel: new THREE.Vector3(),
      prevDir: new THREE.Vector3(),
      arcLen: 0,
      speed: 0,
      swinging: false,
      whooshCooldown: 0,
      hitCooldowns: new Map(), // enemyId -> remaining seconds
      disarmedEnemies: new Set(), // enemyIds that deflected/clashed this swing — must pull blade clear (>0.72m) to re-arm!
      rearmTimer: 0,
      parryCooldown: 0
    };
  }

  _bindControllers() {
    const controllers = [this.scene.xrController0, this.scene.xrController1];
    for (const ctrl of controllers) {
      if (!ctrl) continue;
      ctrl.addEventListener('connected', () => {
        this.scene.syncXRControllerHandedness(this.dominantHand);
      });
    }
  }

  // Always read live XRInputSource directly from the active session by exact handedness!
  _getLiveSource(handedness) {
    const session = this.scene.renderer?.xr?.getSession?.();
    if (!session || !session.inputSources) return null;
    for (const src of session.inputSources) {
      if (src && src.handedness === handedness && src.gamepad) return src;
    }
    return null;
  }

  setDominantHand(hand) {
    this.dominantHand = hand === 'left' ? 'left' : 'right';
    this.scene.syncXRControllerHandedness(this.dominantHand);
  }

  resetSessionTracking() {
    this._roomInit = false;
    this.moveVec.x = 0;
    this.moveVec.y = 0;
    this.guardActive = false;
    this.lastClashHand = 'sword';
    this._snapLatched = false;
    this._dashPressed = false;
    this._triggerPressed.left = false;
    this._triggerPressed.right = false;
    for (const tr of [this.blades.primary, this.blades.offhand]) {
      tr.init = false;
      tr.speed = 0;
      tr.arcLen = 0;
      tr.swinging = false;
      tr.hitCooldowns.clear();
      tr.disarmedEnemies.clear();
      tr.rearmTimer = 0;
      tr.parryCooldown = 0;
      tr.whooshCooldown = 0;
    }
  }

  getMoveVector() {
    return this.moveVec;
  }

  // Trigger Quest 2 controller haptic impulse on the EXACT hand requested ('sword', 'offhand', or 'both')
  pulse(target = 'sword', intensity = 0.75, durationMs = 45) {
    const swordSide = this.dominantHand;
    const offSide = swordSide === 'right' ? 'left' : 'right';
    const sides = target === 'both'
      ? ['left', 'right']
      : target === 'offhand'
        ? [offSide]
        : [swordSide];

    for (const side of sides) {
      const src = this._getLiveSource(side);
      const gp = src && src.gamepad;
      if (!gp) continue;
      const amp = Math.max(0, Math.min(1, intensity));
      try {
        if (gp.hapticActuators && gp.hapticActuators.length > 0 && gp.hapticActuators[0].pulse) {
          gp.hapticActuators[0].pulse(amp, durationMs);
        } else if (gp.vibrationActuator && gp.vibrationActuator.playEffect) {
          gp.vibrationActuator.playEffect('dual-rumble', {
            duration: durationMs,
            strongMagnitude: amp,
            weakMagnitude: amp * 0.75
          });
        }
      } catch (_) {}
    }
  }

  pulsePreset(kind, handOverride = null) {
    const h = handOverride || this.lastClashHand || 'sword';
    switch (kind) {
      case 'parry-perfect':
        this.pulse(h, 0.98, 65);
        break;
      case 'parry-heavy':
        this.pulse(h, 1.0, 130);
        break;
      case 'parry-glance':
        this.pulse(h, 0.65, 42);
        break;
      case 'deflect':
        this.pulse(h, 0.78, 52);
        break;
      case 'cut-lethal':
        this.pulse(h, 0.88, 48);
        break;
      case 'cut-glance':
        this.pulse(h, 0.45, 28);
        break;
      case 'kunai':
        this.pulse(h, 0.72, 32);
        break;
      case 'card':
        this.pulse('sword', 0.48, 26);
        break;
      case 'player-hit':
        this.pulse('both', 0.95, 165);
        break;
      case 'dash':
        this.pulse('offhand', 0.30, 24);
        break;
      default:
        this.pulse(h, 0.5, 30);
    }
  }

  // Returns true on rising edge of sword-hand index trigger (used for pointer-ray clicking 3D VR cards/menus)
  consumeSwordTriggerPress() {
    const src = this._getLiveSource(this.dominantHand);
    const pressed = Boolean(src?.gamepad?.buttons?.[0]?.pressed);
    const rising = pressed && !this._triggerPressed[this.dominantHand];
    this._triggerPressed[this.dominantHand] = pressed;
    return rising;
  }

  update(dt) {
    if (!this.scene.isXRPresenting()) return;
    const safeDt = Math.max(0.004, Math.min(0.05, dt));

    // 1. Read real headset world orientation (360-degree physical rotation works natively!)
    const xrCam = this.scene.renderer.xr.getCamera();
    xrCam.updateMatrixWorld(true);
    xrCam.matrixWorld.extractBasis(this._camRight, this._camUp, this._camFwd);
    this._camFwd.negate();

    const headYaw = Math.atan2(this._camFwd.x, this._camFwd.z);
    this.combat.xrHeadYaw = headYaw;

    // 2. Sync physical roomscale steps into combat.player.x / z so real footwork dodges cuts & draws on scroll
    this._headLocalPos.copy(this.scene.camera.position);
    if (!this._roomInit) {
      this._prevHeadLocalX = this._headLocalPos.x;
      this._prevHeadLocalZ = this._headLocalPos.z;
      this._roomInit = true;
    } else if (this.combat.active && !this.combat.paused && !this.combat.finished) {
      const dlx = this._headLocalPos.x - this._prevHeadLocalX;
      const dlz = this._headLocalPos.z - this._prevHeadLocalZ;
      this._prevHeadLocalX = this._headLocalPos.x;
      this._prevHeadLocalZ = this._headLocalPos.z;

      const rigYaw = this.scene.xrRig.rotation.y;
      const cosR = Math.cos(rigYaw);
      const sinR = Math.sin(rigYaw);
      const dwx = dlx * cosR + dlz * sinR;
      const dwz = -dlx * sinR + dlz * cosR;
      if (Math.hypot(dwx, dwz) < 0.65) {
        this.combat.player.x += dwx;
        this.combat.player.z += dwz;
      }
    } else {
      this._prevHeadLocalX = this._headLocalPos.x;
      this._prevHeadLocalZ = this._headLocalPos.z;
    }

    // 3. Read live Quest controller thumbsticks & buttons
    const swordSide = this.dominantHand;
    const moveSide = swordSide === 'right' ? 'left' : 'right';
    const moveGp = this._getLiveSource(moveSide)?.gamepad;
    const swordGp = this._getLiveSource(swordSide)?.gamepad;

    if (moveGp && moveGp.axes) {
      const rawX = moveGp.axes.length >= 4 ? moveGp.axes[2] : (moveGp.axes[0] || 0);
      const rawY = moveGp.axes.length >= 4 ? moveGp.axes[3] : (moveGp.axes[1] || 0);
      const dead = 0.16;
      const mx = Math.abs(rawX) > dead ? rawX : 0;
      const my = Math.abs(rawY) > dead ? -rawY : 0; // stick forward is -1
      const mag = Math.hypot(mx, my);
      this.moveVec.x = mag > 1 ? mx / mag : mx;
      this.moveVec.y = mag > 1 ? my / mag : my;

      // Dash on off-hand stick click (btn 3), grip squeeze (btn 1), or primary thumb button (btn 4)
      const dashDown = Boolean(
        moveGp.buttons?.[3]?.pressed ||
        moveGp.buttons?.[1]?.pressed ||
        moveGp.buttons?.[4]?.pressed
      );
      if (dashDown && !this._dashPressed && this.combat.active && !this.combat.paused && !this.combat.finished) {
        const fx = this.moveVec.x;
        const fy = (Math.abs(fx) < 0.1 && Math.abs(this.moveVec.y) < 0.1) ? 1 : this.moveVec.y;
        this.combat.playerDash(fx, fy);
      }
      this._dashPressed = dashDown;
    } else {
      this.moveVec.x = 0;
      this.moveVec.y = 0;
    }

    // Optional 30-deg snap-turn on sword-hand stick (physical 360 turning always works natively too!)
    if (swordGp && swordGp.axes) {
      const turnX = swordGp.axes.length >= 4 ? swordGp.axes[2] : (swordGp.axes[0] || 0);
      if (!this._snapLatched && Math.abs(turnX) > 0.72) {
        this._snapLatched = true;
        const step = (turnX > 0 ? -1 : 1) * THREE.MathUtils.degToRad(30);
        this.scene.xrRig.rotation.y += step;
      } else if (this._snapLatched && Math.abs(turnX) < 0.34) {
        this._snapLatched = false;
      }
    }

    // 4. Track physical-inertia primary katana (and Twin Blades off-hand wakizashi if equipped)
    this._updateBladeTracker(this.blades.primary, this.scene.playerKatana, safeDt, true);
    if (this.scene.playerBladeId === 'niten' && this.scene.playerOffhandWeapon) {
      this._updateBladeTracker(this.blades.offhand, this.scene.playerOffhandWeapon, safeDt, false);
    } else {
      this.blades.offhand.init = false;
      this.blades.offhand.swinging = false;
    }
  }

  _updateBladeTracker(tr, weapon, dt, isPrimary) {
    if (!weapon || !weapon.baseAnchor || !weapon.tipAnchor) return;

    weapon.baseAnchor.getWorldPosition(tr.base);
    weapon.tipAnchor.getWorldPosition(tr.tip);

    if (!tr.init) {
      tr.prevTip.copy(tr.tip);
      tr.vel.set(0, 0, 0);
      tr.smoothVel.set(0, 0, 0);
      tr.prevDir.set(0, 0, 0);
      tr.arcLen = 0;
      tr.speed = 0;
      tr.init = true;
      return;
    }

    // Subtract player body locomotion velocity so walking forward with a static blade NEVER fakes swing speed or arc!
    tr.vel.subVectors(tr.tip, tr.prevTip).divideScalar(dt);
    tr.vel.x -= this.combat.player.vx || 0;
    tr.vel.z -= this.combat.player.vz || 0;
    tr.prevTip.copy(tr.tip);
    tr.smoothVel.lerp(tr.vel, Math.min(1, dt * 20));
    tr.speed = tr.smoothVel.length();
    const relStep = tr.speed * dt;

    const recoiling = isPrimary && this.scene.isXRBladeRecoiling();
    tr.rearmTimer = Math.max(0, tr.rearmTimer - dt);

    // Suppress arc/velocity accumulation during recoil spring-back so springing back to your hand NEVER fakes a second cut!
    if (recoiling || tr.rearmTimer > 0) {
      tr.arcLen = 0;
      tr.prevDir.set(0, 0, 0);
    } else if (tr.speed >= 1.35) {
      this._tmpVel.copy(tr.smoothVel).divideScalar(tr.speed);
      if (tr.prevDir.lengthSq() > 0.5 && this._tmpVel.dot(tr.prevDir) < 0.30) {
        // Reversed swing direction -> start fresh arc
        tr.arcLen = relStep;
      } else {
        tr.arcLen = Math.min(2.4, tr.arcLen + relStep);
      }
      tr.prevDir.copy(this._tmpVel);
    } else {
      tr.arcLen = Math.max(0, tr.arcLen - dt * 2.6);
      if (tr.arcLen <= 0.01) tr.prevDir.set(0, 0, 0);
    }

    tr.swinging = !recoiling && tr.rearmTimer <= 0 && tr.speed > 2.3 && tr.arcLen > 0.22;
    tr.whooshCooldown = Math.max(0, tr.whooshCooldown - dt);
    tr.parryCooldown = Math.max(0, tr.parryCooldown - dt);

    for (const [id, cd] of tr.hitCooldowns.entries()) {
      const next = cd - dt;
      if (next <= 0) tr.hitCooldowns.delete(id);
      else tr.hitCooldowns.set(id, next);
    }

    // Re-arm against a deflected enemy ONLY after the player physically pulls the blade clear (>0.72m) & rearmTimer expires!
    if (tr.disarmedEnemies.size > 0 && tr.rearmTimer <= 0 && !recoiling) {
      for (const id of Array.from(tr.disarmedEnemies)) {
        const en = this.combat.enemies.find((x) => x && x.id === id && x.state !== 'defeated');
        if (!en) {
          tr.disarmedEnemies.delete(id);
          continue;
        }
        this._torsoBot.set(en.x, 0.45, en.z);
        this._torsoTop.set(en.x, 1.44, en.z);
        const clearDist = segmentToSegmentDist(tr.base, tr.tip, this._torsoBot, this._torsoTop);
        if (clearDist > 0.72) {
          tr.disarmedEnemies.delete(id);
        }
      }
    }

    // Audible blade whoosh on committed physical swings
    if (this.combat.active && !this.combat.paused && !this.combat.finished &&
        tr.speed > 2.9 && tr.arcLen > 0.24 && tr.whooshCooldown <= 0) {
      tr.whooshCooldown = 0.30;
      this.cb.onSwingWhoosh?.(Math.min(1.4, tr.speed / 4.0));
    }

    // Combat interactions only while actively dueling
    if (!this.combat.active || this.combat.paused || this.combat.finished) {
      if (isPrimary) this.guardActive = false;
      return;
    }

    const handKey = isPrimary ? 'sword' : 'offhand';
    this._tmpBladeDir.subVectors(tr.tip, tr.base).normalize();

    // 4a. Automatic physical held-guard from real wrist orientation (zero button needed!)
    if (isPrimary) {
      const steady = tr.speed < 1.35;
      const bladeMidY = (tr.base.y + tr.tip.y) * 0.5;
      const raised = bladeMidY > 0.80;
      if (steady && raised) {
        if (!this.guardActive) {
          this.guardStartTime = performance.now();
        }
        this.guardActive = true;
        const bx = this._tmpBladeDir.dot(this._camRight);
        const by = -this._tmpBladeDir.dot(this._camUp);
        const bladeScreenAngle = Math.atan2(by, bx);
        this.guardAngle = bladeScreenAngle - Math.PI * 0.5;
      } else {
        this.guardActive = false;
      }
    }

    // 4b. Deflect flying kunai physically out of mid-air!
    if (this.combat.projectiles && this.combat.projectiles.length > 0) {
      for (const pr of this.combat.projectiles) {
        if (pr.deflected) continue;
        this._kunaiPos.set(pr.x, pr.y, pr.z);
        const dKunai = pointToSegment3DDist(this._kunaiPos, tr.base, tr.tip);
        if (dKunai < 0.44) {
          this.lastClashHand = handKey;
          this.combat.xrDeflectKunai(pr);
          this.pulsePreset('kunai', handKey);
        }
      }
    }

    // 4c. Real 3D blade-to-blade parry against attacking rivals!
    if (tr.parryCooldown <= 0 && tr.speed >= 1.35 && tr.arcLen >= 0.14) {
      const enemyBlades = this.scene.getActiveEnemyBladeSegments(this.combat);
      for (const eb of enemyBlades) {
        const en = eb.enemy;
        if (!en || en.state === 'defeated' || !en.currentAttack || en.attackResolved) continue;
        const inWin =
          (en.state === 'windup' && en.stateT >= 0.36) ||
          (en.state === 'strike' && en.stateT <= 0.86);
        if (!inWin) continue;

        const segDist = segmentToSegmentDist(tr.base, tr.tip, eb.base, eb.tip, this._clashMid);
        if (segDist <= 0.62) {
          const sx = tr.smoothVel.dot(this._camRight);
          const sy = -tr.smoothVel.dot(this._camUp);
          const angle = Math.atan2(sy, sx);
          const power = Math.min(1.5, Math.max(0.55, tr.speed * 0.32));
          const clashPt = this._clashMid.clone();
          this.lastClashHand = handKey;
          const didParry = this.combat.xrBladeParry(en, { angle, power, clashPoint: clashPt });
          if (didParry) {
            tr.parryCooldown = 0.26;
            tr.hitCooldowns.set(en.id, 0.26);
            tr.arcLen = 0;
            tr.rearmTimer = 0.20;
            return;
          }
        }
      }
    }

    // 4d. Committed 3D cutting & thrusting (requires real weighted swing arc + sharp cutting-edge alignment!)
    const velNorm = this._tmpVel.copy(tr.smoothVel).divideScalar(Math.max(0.001, tr.speed));
    const thrustAlign = this._tmpBladeDir.dot(velNorm);
    const isThrust = thrustAlign > 0.84 && tr.speed >= 2.55 && tr.arcLen >= 0.38;

    // Blade cutting edge is local -X on buildKatana/buildOdachi/buildWakizashi
    weapon.group.getWorldQuaternion(this._tmpWeapQuat);
    this._tmpEdgeDir.set(-1, 0, 0).applyQuaternion(this._tmpWeapQuat).normalize();
    const edgeAlign = Math.abs(this._tmpEdgeDir.dot(velNorm));
    const isCommittedCut = tr.speed >= 2.65 && tr.arcLen >= 0.58 && edgeAlign >= 0.56;

    if (recoiling || tr.rearmTimer > 0) return;
    if (!isThrust && !isCommittedCut) return;

    for (const en of this.combat.enemies) {
      if (!en || en.state === 'defeated') continue;
      if (tr.hitCooldowns.has(en.id) || tr.disarmedEnemies.has(en.id)) continue;

      // Core torso/chest cylinder (prevents effortless over-the-guard head-poking)
      this._torsoBot.set(en.x, 0.45, en.z);
      this._torsoTop.set(en.x, 1.44, en.z);
      const hitDist = segmentToSegmentDist(tr.base, tr.tip, this._torsoBot, this._torsoTop, this._clashMid);
      if (hitDist <= 0.48) {
        const sx = tr.smoothVel.dot(this._camRight);
        const sy = -tr.smoothVel.dot(this._camUp);
        const slashAngle = isThrust ? Math.PI * 0.5 : Math.atan2(sy, sx);
        const power = Math.min(1.48, Math.max(0.55, tr.speed * 0.25));
        const zone = hitDist <= 0.32 ? 'vital' : 'glance';
        tr.hitCooldowns.set(en.id, 0.38);
        tr.arcLen = 0;
        this.lastClashHand = handKey;
        const outcome = this.combat.xrBladeHit(en, {
          slashAngle,
          power,
          isThrust,
          zone,
          hitPoint: this._clashMid.clone()
        });
        // Hard 1-swing = 1-contact lock: deflected or glancing swings stay disarmed until you pull your blade completely clear!
        if (outcome === 'deflected' || outcome === 'glance') {
          tr.disarmedEnemies.add(en.id);
          tr.rearmTimer = outcome === 'deflected' ? 0.36 : 0.24;
        }
        break;
      }
    }
  }
}
