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
    this.sources = { left: null, right: null };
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
    this._headWorldDir = new THREE.Vector3();
    this._headLocalPos = new THREE.Vector3();
    this._torsoBot = new THREE.Vector3();
    this._torsoTop = new THREE.Vector3();
    this._clashMid = new THREE.Vector3();
    this._kunaiPos = new THREE.Vector3();
    this._tmpVel = new THREE.Vector3();
    this._tmpBladeDir = new THREE.Vector3();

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
      speed: 0,
      swinging: false,
      whooshCooldown: 0,
      hitCooldowns: new Map(), // enemyId -> remaining seconds
      parryCooldown: 0
    };
  }

  _bindControllers() {
    const controllers = [this.scene.xrController0, this.scene.xrController1];
    for (const ctrl of controllers) {
      if (!ctrl) continue;
      ctrl.addEventListener('connected', (ev) => {
        const src = ev.data;
        if (src && (src.handedness === 'left' || src.handedness === 'right')) {
          this.sources[src.handedness] = src;
        }
        this.scene.syncXRControllerHandedness(this.dominantHand);
      });
      ctrl.addEventListener('disconnected', (ev) => {
        const src = ev.data;
        if (src && (src.handedness === 'left' || src.handedness === 'right')) {
          if (this.sources[src.handedness] === src) this.sources[src.handedness] = null;
        }
      });
    }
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
    this._snapLatched = false;
    this._dashPressed = false;
    for (const tr of [this.blades.primary, this.blades.offhand]) {
      tr.init = false;
      tr.speed = 0;
      tr.swinging = false;
      tr.hitCooldowns.clear();
      tr.parryCooldown = 0;
      tr.whooshCooldown = 0;
    }
  }

  getMoveVector() {
    return this.moveVec;
  }

  // Trigger Quest 2 controller haptic impulse on sword, offhand, or both controllers
  pulse(target = 'sword', intensity = 0.75, durationMs = 45) {
    const swordSide = this.dominantHand;
    const offSide = swordSide === 'right' ? 'left' : 'right';
    const sides = target === 'both'
      ? ['left', 'right']
      : target === 'offhand'
        ? [offSide]
        : [swordSide];

    for (const side of sides) {
      const src = this.sources[side];
      const gp = src && src.gamepad;
      if (!gp) continue;
      try {
        if (gp.hapticActuators && gp.hapticActuators.length > 0 && gp.hapticActuators[0].pulse) {
          gp.hapticActuators[0].pulse(Math.max(0, Math.min(1, intensity)), durationMs);
        } else if (gp.vibrationActuator && gp.vibrationActuator.playEffect) {
          gp.vibrationActuator.playEffect('dual-rumble', {
            duration: durationMs,
            strongMagnitude: Math.max(0, Math.min(1, intensity)),
            weakMagnitude: Math.max(0, Math.min(1, intensity * 0.75))
          });
        }
      } catch (_) {}
    }
  }

  pulsePreset(kind) {
    switch (kind) {
      case 'parry-perfect':
        this.pulse('sword', 0.96, 60);
        this.pulse('offhand', 0.32, 28);
        break;
      case 'parry-heavy':
        this.pulse('sword', 1.0, 125);
        this.pulse('offhand', 0.65, 90);
        break;
      case 'parry-glance':
        this.pulse('sword', 0.62, 38);
        break;
      case 'deflect':
        this.pulse('sword', 0.72, 48);
        break;
      case 'cut-lethal':
        this.pulse('sword', 0.85, 44);
        break;
      case 'cut-glance':
        this.pulse('sword', 0.44, 26);
        break;
      case 'kunai':
        this.pulse('sword', 0.70, 30);
        break;
      case 'card':
        this.pulse('sword', 0.56, 32);
        break;
      case 'player-hit':
        this.pulse('both', 0.95, 165);
        break;
      case 'dash':
        this.pulse('offhand', 0.32, 26);
        break;
      default:
        this.pulse('sword', 0.5, 30);
    }
  }

  // Expose live primary blade segment & velocity for slashable 3D UI cards
  getPrimaryBladeState() {
    return this.blades.primary;
  }

  // Returns true on rising edge of sword-hand trigger (accessible backup for clicking 3D VR cards)
  consumeSwordTriggerPress() {
    const src = this.sources[this.dominantHand];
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
    this._camFwd.negate(); // camera forward points along -Z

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

    // 3. Read Quest controller thumbsticks & buttons
    const swordSide = this.dominantHand;
    const moveSide = swordSide === 'right' ? 'left' : 'right';
    const moveGp = this.sources[moveSide]?.gamepad;
    const swordGp = this.sources[swordSide]?.gamepad;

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

    // 4. Track primary katana (and Twin Blades off-hand wakizashi if equipped)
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
      tr.speed = 0;
      tr.init = true;
      return;
    }

    tr.vel.subVectors(tr.tip, tr.prevTip).divideScalar(dt);
    tr.prevTip.copy(tr.tip);
    tr.smoothVel.lerp(tr.vel, Math.min(1, dt * 28));
    tr.speed = tr.smoothVel.length();
    tr.swinging = tr.speed > 1.85;
    tr.whooshCooldown = Math.max(0, tr.whooshCooldown - dt);
    tr.parryCooldown = Math.max(0, tr.parryCooldown - dt);

    for (const [id, cd] of tr.hitCooldowns.entries()) {
      const next = cd - dt;
      if (next <= 0) tr.hitCooldowns.delete(id);
      else tr.hitCooldowns.set(id, next);
    }

    // Audible blade whoosh on brisk physical swings
    if (this.combat.active && !this.combat.paused && !this.combat.finished &&
        tr.speed > 3.1 && tr.whooshCooldown <= 0) {
      tr.whooshCooldown = 0.28;
      this.cb.onSwingWhoosh?.(Math.min(1.4, tr.speed / 4.2));
    }

    // Combat interactions only while actively dueling
    if (!this.combat.active || this.combat.paused || this.combat.finished) {
      if (isPrimary) this.guardActive = false;
      return;
    }

    // Blade axis direction
    this._tmpBladeDir.subVectors(tr.tip, tr.base).normalize();

    // 4a. Automatic physical held-guard from real wrist orientation (zero button needed!)
    if (isPrimary) {
      const steady = tr.speed < 1.35;
      // Check if blade is raised in front of player (above waist height ~0.82m)
      const bladeMidY = (tr.base.y + tr.tip.y) * 0.5;
      const raised = bladeMidY > 0.80;
      if (steady && raised) {
        if (!this.guardActive) {
          this.guardStartTime = performance.now();
        }
        this.guardActive = true;
        // Project blade orientation onto player's visual plane -> exact guardBladeAngle for combat.js!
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
          this.combat.xrDeflectKunai(pr);
          this.pulsePreset('kunai');
        }
      }
    }

    // 4c. Real 3D blade-to-blade parry against attacking rivals!
    if (tr.parryCooldown <= 0 && tr.speed >= 1.35) {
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
          const power = Math.min(1.5, Math.max(0.55, tr.speed * 0.30));
          const clashPt = this._clashMid.clone();
          const didParry = this.combat.xrBladeParry(en, { angle, power, clashPoint: clashPt });
          if (didParry) {
            tr.parryCooldown = 0.24;
            tr.hitCooldowns.set(en.id, 0.24);
            return;
          }
        }
      }
    }

    // 4d. Real 3D blade-vs-enemy torso cutting & thrusting!
    const velNorm = this._tmpVel.copy(tr.smoothVel).divideScalar(Math.max(0.001, tr.speed));
    const thrustAlign = this._tmpBladeDir.dot(velNorm);
    const isThrust = thrustAlign > 0.72 && tr.speed >= 1.55;
    const canCut = isThrust || tr.speed >= 2.05;
    if (!canCut) return;

    for (const en of this.combat.enemies) {
      if (!en || en.state === 'defeated') continue;
      if (tr.hitCooldowns.has(en.id)) continue;

      this._torsoBot.set(en.x, 0.35, en.z);
      this._torsoTop.set(en.x, 1.72, en.z);
      const hitDist = segmentToSegmentDist(tr.base, tr.tip, this._torsoBot, this._torsoTop, this._clashMid);
      if (hitDist <= 0.56) {
        const sx = tr.smoothVel.dot(this._camRight);
        const sy = -tr.smoothVel.dot(this._camUp);
        const slashAngle = isThrust ? Math.PI * 0.5 : Math.atan2(sy, sx);
        const power = Math.min(1.48, Math.max(0.55, tr.speed * 0.28));
        const zone = hitDist <= 0.38 ? 'vital' : 'glance';
        tr.hitCooldowns.set(en.id, 0.28);
        this.combat.xrBladeHit(en, {
          slashAngle,
          power,
          isThrust,
          zone,
          hitPoint: this._clashMid.clone()
        });
        break;
      }
    }
  }
}
