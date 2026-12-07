/**
 * Dual-thumb wing input controller for Gavina.
 *
 * Left half of landscape screen  -> left wing
 * Right half of landscape screen -> right wing
 *
 * Key design fix (no up/down cancellation!):
 * - Pushing thumbs DOWN (vel < 0) generates direct, continuous flapping power
 *   every frame (downPowerL / downPowerR). Lifting thumbs UP feathers the wings
 *   cleanly with zero braking and zero downward pitch cancellation!
 * - While actively flapping (flapActivity > 0), vertical thumb motion goes into
 *   flapping thrust/lift instead of pitching into dives or slamming airbrake flare.
 * - Holding thumbs STEADY engages pose controls:
 *     hold high  -> flare / pull-up swoop
 *     hold level -> cruise glide
 *     tilt L/R   -> bank & carve (works both while gliding and while flapping!)
 *     pinch inward toward center -> retract/shorten wings into a speed dive!
 */

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export class WingInput {
  constructor(targetEl) {
    this.el = targetEl;
    this.enabled = false;

    // Raw & smoothed wing vertical values in [-1, 1]
    this.leftTarget = 0;
    this.rightTarget = 0;
    this.left = 0;
    this.right = 0;

    // Independent wing retraction (0 = full wide wingspan at edges, 1 = pinched inward / folded)
    this.retractLTarget = 0;
    this.retractRTarget = 0;
    this.retractL = 0;
    this.retractR = 0;

    // Smoothed vertical velocity (units/sec, negative = pushing wing DOWN)
    this.velL = 0;
    this.velR = 0;

    // Continuous downstroke power (0..1 per wing) & active-flapping envelope (0..1)
    this.downPowerL = 0;
    this.downPowerR = 0;
    this.flapActivity = 0;    // 1 while actively pumping wings, decays smoothly when holding steady
    this.downstrokeAudioCooldown = 0;
    this.pendingStrokeSound = 0;

    // Active pointer tracking (left/right half)
    this.leftPointerId = null;
    this.rightPointerId = null;
    this.leftActive = false;
    this.rightActive = false;

    // Pose outputs (suppressed cleanly while actively flapping!)
    this.highHoldTime = 0;
    this.lowHoldTime = 0;
    this.tuck = 0;
    this.flare = 0;

    // Discrete flap pulse (for desktop Space key), single-wing torque, & barrel roll trigger
    this.pendingFlap = 0;
    this.pendingSideKick = 0;
    this.pendingRoll = 0; // +1 = left barrel roll, -1 = right barrel roll
    this.extremeBankHold = 0;
    this.extremeBankDir = 0;
    this.lastTapLeft = -10;
    this.lastTapRight = -10;
    this.rollTriggerCooldown = 0;

    // Keyboard state for desktop play/testing
    this.keys = new Set();
    this.lastKbFlapTime = -10;
    this.hasTouched = false;
    this.time = 0;

    this._bindEvents();
  }

  setEnabled(flag) {
    this.enabled = flag;
    if (!flag) {
      this.leftPointerId = null;
      this.rightPointerId = null;
      this.leftActive = false;
      this.rightActive = false;
      this.keys.clear();
      this.highHoldTime = 0;
      this.lowHoldTime = 0;
      this.downPowerL = 0;
      this.downPowerR = 0;
      this.flapActivity = 0;
    }
  }

  _clientYToWing(clientY) {
    const h = Math.max(1, window.innerHeight);
    const normY = clientY / h;
    const neutral = 0.56;
    const topEdge = 0.14;
    const botEdge = 0.88;
    if (normY <= neutral) {
      return clamp((neutral - normY) / (neutral - topEdge), 0, 1);
    }
    return -clamp((normY - neutral) / (botEdge - neutral), 0, 1);
  }

  _clientXToRetract(clientX, isLeft) {
    const w = Math.max(1, window.innerWidth);
    const nx = clientX / w;
    // Outer ergonomic thumb zones (<= 22% left, >= 78% right) = full wingspan (0).
    // Sliding / pinching inward toward center (44% left, 56% right) = folded speed dive (1).
    if (isLeft) {
      return clamp((nx - 0.22) / (0.44 - 0.22), 0, 1);
    }
    return clamp((0.78 - nx) / (0.78 - 0.56), 0, 1);
  }

  _bindEvents() {
    const onPointerDown = (e) => {
      if (!this.enabled) return;
      if (e.target && e.target.closest && e.target.closest('button, .overlay')) return;
      e.preventDefault();
      this.hasTouched = true;

      const isLeft = e.clientX < window.innerWidth * 0.5;
      const val = this._clientYToWing(e.clientY);
      const ret = this._clientXToRetract(e.clientX, isLeft);

      if (isLeft && this.leftPointerId === null) {
        this.leftPointerId = e.pointerId;
        this.leftActive = true;
        this.leftTarget = val;
        // Snap left close to touch point so touching down doesn't create a fake velocity spike
        this.left = val;
        this.velL = 0;
        this.retractLTarget = ret;
      } else if (!isLeft && this.rightPointerId === null) {
        this.rightPointerId = e.pointerId;
        this.rightActive = true;
        this.rightTarget = val;
        this.right = val;
        this.velR = 0;
        this.retractRTarget = ret;
      }
    };

    const onPointerMove = (e) => {
      if (!this.enabled) return;
      if (e.pointerId === this.leftPointerId) {
        e.preventDefault();
        this.leftTarget = this._clientYToWing(e.clientY);
        this.retractLTarget = this._clientXToRetract(e.clientX, true);
      } else if (e.pointerId === this.rightPointerId) {
        e.preventDefault();
        this.rightTarget = this._clientYToWing(e.clientY);
        this.retractRTarget = this._clientXToRetract(e.clientX, false);
      }
    };

    const onPointerEnd = (e) => {
      if (e.pointerId === this.leftPointerId) {
        this.leftPointerId = null;
        this.leftActive = false;
        this.retractLTarget = 0;
      } else if (e.pointerId === this.rightPointerId) {
        this.rightPointerId = null;
        this.rightActive = false;
        this.retractRTarget = 0;
      }
    };

    this.el.addEventListener('pointerdown', onPointerDown, { passive: false });
    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerEnd);
    window.addEventListener('pointercancel', onPointerEnd);

    this.el.addEventListener('touchstart', (e) => {
      if (this.enabled) e.preventDefault();
    }, { passive: false });
    this.el.addEventListener('touchmove', (e) => {
      if (this.enabled) e.preventDefault();
    }, { passive: false });

    window.addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      const code = e.code;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
        e.preventDefault();
      }
      if (code === 'Space' && !e.repeat) {
        this._triggerKbFlap(1.0);
      }
      // Barrel roll shortcuts: Z / X or double-tap A/Left or D/Right
      if (!e.repeat && this.rollTriggerCooldown <= 0) {
        if (code === 'KeyZ') {
          this.pendingRoll = 1;
          this.rollTriggerCooldown = 0.78;
        } else if (code === 'KeyX') {
          this.pendingRoll = -1;
          this.rollTriggerCooldown = 0.78;
        } else if (code === 'KeyA' || code === 'ArrowLeft') {
          if (this.time - this.lastTapLeft < 0.3) {
            this.pendingRoll = 1;
            this.rollTriggerCooldown = 0.78;
            this.lastTapLeft = -10;
          } else {
            this.lastTapLeft = this.time;
          }
        } else if (code === 'KeyD' || code === 'ArrowRight') {
          if (this.time - this.lastTapRight < 0.3) {
            this.pendingRoll = -1;
            this.rollTriggerCooldown = 0.78;
            this.lastTapRight = -10;
          } else {
            this.lastTapRight = this.time;
          }
        }
      }
      this.keys.add(code);
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
  }

  _triggerKbFlap(strength) {
    const dtSince = this.time - this.lastKbFlapTime;
    if (dtSince < 0.24) return;
    this.pendingFlap = Math.max(this.pendingFlap, clamp(strength, 0.5, 1.15));
    this.flapActivity = 1.0;
    this.lastKbFlapTime = this.time;
  }

  consumeFlap() {
    const f = this.pendingFlap;
    this.pendingFlap = 0;
    return f;
  }

  consumeStrokeSound() {
    const s = this.pendingStrokeSound;
    this.pendingStrokeSound = 0;
    return s;
  }

  consumeSideKick() {
    const k = this.pendingSideKick;
    this.pendingSideKick = 0;
    return k;
  }

  consumeRoll() {
    const r = this.pendingRoll;
    this.pendingRoll = 0;
    return r;
  }

  update(dt, currentPitch = 0) {
    this.time += dt;
    this.downstrokeAudioCooldown = Math.max(0, this.downstrokeAudioCooldown - dt);
    this.rollTriggerCooldown = Math.max(0, this.rollTriggerCooldown - dt);

    let kbL = null;
    let kbR = null;
    let kbRetL = null;
    let kbRetR = null;
    const k = this.keys;

    // Holding Space pumps steady rhythmic flaps on desktop
    if (k.has('Space') && (this.time - this.lastKbFlapTime) >= 0.44) {
      this._triggerKbFlap(0.95);
    }

    // Shift = full inward pinch wing retraction (speed dive)
    const kbPinch = k.has('ShiftLeft') || k.has('ShiftRight');
    if (kbPinch) {
      kbRetL = 1.0;
      kbRetR = 1.0;
    }

    const kbFlare = k.has('KeyF') || k.has('KeyE');
    if (kbFlare) {
      kbL = 0.92;
      kbR = 0.92;
    } else {
      let l = 0;
      let r = 0;
      let usedL = false;
      let usedR = false;

      if (k.has('KeyW') || k.has('KeyQ')) { l += 0.85; usedL = true; }
      if (k.has('KeyS')) { l -= 0.85; usedL = true; }
      if (k.has('ArrowUp') || k.has('KeyI') || k.has('KeyP')) { r += 0.85; usedR = true; }
      if (k.has('ArrowDown') || k.has('KeyK') || k.has('KeyL')) { r -= 0.85; usedR = true; }

      if (k.has('KeyA') || k.has('ArrowLeft')) {
        l -= 0.72;
        r += 0.72;
        usedL = true;
        usedR = true;
      }
      if (k.has('KeyD') || k.has('ArrowRight')) {
        l += 0.72;
        r -= 0.72;
        usedL = true;
        usedR = true;
      }

      if (usedL) kbL = clamp(l, -1, 1);
      if (usedR) kbR = clamp(r, -1, 1);
    }

    const hasL = this.leftActive || kbL !== null;
    const hasR = this.rightActive || kbR !== null;
    const desiredL = this.leftActive ? this.leftTarget : (kbL !== null ? kbL : 0);
    const desiredR = this.rightActive ? this.rightTarget : (kbR !== null ? kbR : 0);
    const desiredRetL = this.leftActive ? this.retractLTarget : (kbRetL !== null ? kbRetL : 0);
    const desiredRetR = this.rightActive ? this.retractRTarget : (kbRetR !== null ? kbRetR : 0);

    // Weighted, smooth tracking so thumb micro-jitter never twitches the gull
    const rateL = hasL ? 14 : 3.8;
    const rateR = hasR ? 14 : 3.8;

    const prevL = this.left;
    const prevR = this.right;

    this.left += (desiredL - this.left) * (1 - Math.exp(-rateL * dt));
    this.right += (desiredR - this.right) * (1 - Math.exp(-rateR * dt));
    this.retractL += (desiredRetL - this.retractL) * (1 - Math.exp(-8.5 * dt));
    this.retractR += (desiredRetR - this.retractR) * (1 - Math.exp(-8.5 * dt));

    // Only measure active user-driven vertical velocity (releasing thumbs back to 0 must NOT trigger flaps!)
    const instVelL = hasL ? (this.left - prevL) / Math.max(0.004, dt) : 0;
    const instVelR = hasR ? (this.right - prevR) / Math.max(0.004, dt) : 0;
    this.velL += (instVelL - this.velL) * (1 - Math.exp(-15 * dt));
    this.velR += (instVelR - this.velR) * (1 - Math.exp(-15 * dt));

    // --- Continuous Aerodynamic Downstroke Power! ---
    // Pushing a spread wing DOWN (vel < -0.22) generates direct, continuous thrust & lift.
    // Lifting a wing UP (vel > 0) is a clean feathered recovery stroke (0 power, 0 penalty!).
    const spreadL = clamp(1 - this.retractL * 1.15, 0, 1);
    const spreadR = clamp(1 - this.retractR * 1.15, 0, 1);

    const rawDownL = hasL ? clamp((-this.velL - 0.2) / 2.0, 0, 1.35) * spreadL : 0;
    const rawDownR = hasR ? clamp((-this.velR - 0.2) / 2.0, 0, 1.35) * spreadR : 0;

    // Slight smooth sustain so each downstroke feels full-bodied and meaty
    this.downPowerL += (rawDownL - this.downPowerL) * (1 - Math.exp(-(rawDownL > this.downPowerL ? 24 : 9) * dt));
    this.downPowerR += (rawDownR - this.downPowerR) * (1 - Math.exp(-(rawDownR > this.downPowerR ? 24 : 9) * dt));

    // Any active vertical wing pumping raises flapActivity (prevents up/down from triggering flare/dive!)
    const vertMotion = (hasL ? Math.abs(this.velL) : 0) + (hasR ? Math.abs(this.velR) : 0);
    const activeDown = this.downPowerL + this.downPowerR;
    if (activeDown > 0.2 || vertMotion > 1.05) {
      this.flapActivity = clamp(this.flapActivity + dt * 7.5, 0, 1);
    } else {
      this.flapActivity = Math.max(0, this.flapActivity - dt * 2.1);
    }

    // Trigger natural feathered wingbeat audio whoosh on crisp downstroke onset
    if (activeDown > 0.4 && this.downstrokeAudioCooldown <= 0) {
      this.pendingStrokeSound = clamp(activeDown * 0.65, 0.45, 1.15);
      this.downstrokeAudioCooldown = 0.34;
    }

    // Only apply solo-wing yaw pivot when ONE wing is clearly stroking and the other is still
    const soloL = this.downPowerL > 0.65 && this.downPowerR < 0.15;
    const soloR = this.downPowerR > 0.65 && this.downPowerL < 0.15;
    if (soloL) {
      this.pendingSideKick = clamp(this.downPowerL * 0.45, 0, 0.65);
    } else if (soloR) {
      this.pendingSideKick = -clamp(this.downPowerR * 0.45, 0, 0.65);
    }

    // --- Steady-Pose Detection (Tuck & Flare) ---
    // Holding thumbs steady for a beat enters Flare (high) or Dive-Tuck (low).
    // Pinching thumbs INWARD (retractL/retractR) works INSTANTLY anytime for a speed dive!
    const avgRetract = (this.retractL + this.retractR) * 0.5;
    const avgY = (this.left + this.right) * 0.5;
    const symY = 1 - clamp(Math.abs(this.left - this.right) * 0.75, 0, 1);
    const isSteady = this.flapActivity < 0.28 && vertMotion < 0.85;

    const holdingLow = hasL && hasR && this.left < -0.5 && this.right < -0.5 && isSteady;
    if (holdingLow) {
      this.lowHoldTime += dt;
    } else {
      this.lowHoldTime = Math.max(0, this.lowHoldTime - dt * 5.0);
    }

    const lowTuck = (this.lowHoldTime > 0.26 || (holdingLow && currentPitch < -0.35))
      ? clamp((-avgY - 0.48) / 0.45, 0, 0.75) * (0.65 + 0.35 * symY)
      : 0;

    // Inward thumb pinch immediately retracts wings into a speed dive
    const tuckTarget = clamp(Math.max(avgRetract, lowTuck), 0, 1);
    this.tuck += (tuckTarget - this.tuck) * (1 - Math.exp(-9.0 * dt));

    // Holding both spread thumbs HIGH & STEADY engages Flare (never fires during flap upstrokes!)
    const holdingHigh = (kbFlare || (hasL && hasR && this.left > 0.36 && this.right > 0.36 && isSteady));
    if (holdingHigh) {
      this.highHoldTime += dt;
    } else {
      this.highHoldTime = Math.max(0, this.highHoldTime - dt * 6.0);
    }

    const spreadGate = clamp(1 - avgRetract * 1.4, 0, 1);
    const flareReady = kbFlare || this.highHoldTime > 0.16;
    const flareTarget = (holdingHigh && flareReady)
      ? clamp((avgY - 0.32) / 0.58, 0, 1) * (0.65 + 0.35 * symY) * spreadGate
      : 0;
    this.flare += (flareTarget - this.flare) * (1 - Math.exp(-8.5 * dt));

    // --- Touch Barrel Roll Triggers ---
    // 1) Pinch ONE thumb sharply inward toward center while keeping the other wing open (snap tuck-roll!)
    // 2) Or push thumbs to full extreme opposite heights (one all the way up, one all the way down) briefly
    if (this.rollTriggerCooldown <= 0 && hasL && hasR) {
      const onePinchL = this.retractL > 0.62 && this.retractR < 0.2;
      const onePinchR = this.retractR > 0.62 && this.retractL < 0.2;
      if (onePinchL) {
        this.pendingRoll = 1;
        this.rollTriggerCooldown = 0.88;
      } else if (onePinchR) {
        this.pendingRoll = -1;
        this.rollTriggerCooldown = 0.88;
      } else {
        const diff = this.right - this.left;
        if (Math.abs(diff) > 1.48 && this.flapActivity < 0.35) {
          const dir = diff > 0 ? 1 : -1;
          if (dir === this.extremeBankDir) {
            this.extremeBankHold += dt;
          } else {
            this.extremeBankDir = dir;
            this.extremeBankHold = dt;
          }
          if (this.extremeBankHold > 0.22) {
            this.pendingRoll = dir;
            this.rollTriggerCooldown = 0.92;
            this.extremeBankHold = 0;
          }
        } else {
          this.extremeBankHold = 0;
        }
      }
    }
  }
}
