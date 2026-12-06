/**
 * Dual-thumb wing input controller for Gavina.
 *
 * Left half of landscape screen  -> left wing  [-1 (low/tuck) .. +1 (high/flare)]
 * Right half of landscape screen -> right wing [-1 (low/tuck) .. +1 (high/flare)]
 *
 * Sweeping both thumbs downward triggers a rhythmic wingbeat (flap).
 * Pulling both thumbs low and holding folds wings into a high-speed stoop (tuck).
 * Pushing both thumbs high flares the wings to swoop upward or airbrake.
 * Lifting thumbs gently returns to neutral level cruise glide.
 */

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export class WingInput {
  constructor(targetEl) {
    this.el = targetEl;
    this.enabled = false;

    // Raw & smoothed wing values in [-1, 1]
    this.leftTarget = 0;
    this.rightTarget = 0;
    this.left = 0;
    this.right = 0;

    // Vertical velocity of each wing (units/sec, negative = moving down)
    this.velL = 0;
    this.velR = 0;

    // Active pointer tracking (left/right half)
    this.leftPointerId = null;
    this.rightPointerId = null;
    this.leftActive = false;
    this.rightActive = false;
    this.leftScreenY = 0.56;
    this.rightScreenY = 0.56;

    // Peak tracking for stroke depth & flap cadence
    this.peakL = 0;
    this.peakR = 0;
    this.lastDownStrokeL = -10;
    this.lastDownStrokeR = -10;
    this.lastFlapTime = -10;
    this.strokeArmedL = true;
    this.strokeArmedR = true;

    // Tuck hold timer (distinguishes brief flap sweep from intentional stoop tuck)
    this.lowHoldTime = 0;
    this.tuck = 0;
    this.flare = 0;

    // Consumed per-frame flap events
    this.pendingFlap = 0;       // 0..1.2 symmetric flap strength
    this.pendingSideKick = 0;   // -1 (right wing stroke -> turn left) .. +1 (left wing stroke -> turn right)

    // Keyboard state for desktop play/testing
    this.keys = new Set();
    this.kbFlapPulse = 0;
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
      this.lowHoldTime = 0;
    }
  }

  _clientYToWing(clientY) {
    const h = Math.max(1, window.innerHeight);
    const normY = clientY / h;
    // Ergonomic neutral rests slightly below screen center in landscape (56% down)
    const neutral = 0.56;
    const topEdge = 0.14;
    const botEdge = 0.88;
    if (normY <= neutral) {
      return clamp((neutral - normY) / (neutral - topEdge), 0, 1);
    }
    return -clamp((normY - neutral) / (botEdge - neutral), 0, 1);
  }

  _bindEvents() {
    const onPointerDown = (e) => {
      if (!this.enabled) return;
      if (e.target && e.target.closest && e.target.closest('button, .overlay')) return;
      e.preventDefault();
      this.hasTouched = true;

      const isLeft = e.clientX < window.innerWidth * 0.5;
      const val = this._clientYToWing(e.clientY);

      if (isLeft && this.leftPointerId === null) {
        this.leftPointerId = e.pointerId;
        this.leftActive = true;
        this.leftTarget = val;
        this.leftScreenY = clamp(e.clientY / Math.max(1, window.innerHeight), 0.06, 0.94);
        this.peakL = Math.max(val, 0.05);
        this.strokeArmedL = true;
      } else if (!isLeft && this.rightPointerId === null) {
        this.rightPointerId = e.pointerId;
        this.rightActive = true;
        this.rightTarget = val;
        this.rightScreenY = clamp(e.clientY / Math.max(1, window.innerHeight), 0.06, 0.94);
        this.peakR = Math.max(val, 0.05);
        this.strokeArmedR = true;
      }
    };

    const onPointerMove = (e) => {
      if (!this.enabled) return;
      if (e.pointerId === this.leftPointerId) {
        e.preventDefault();
        const val = this._clientYToWing(e.clientY);
        this.leftTarget = val;
        this.leftScreenY = clamp(e.clientY / Math.max(1, window.innerHeight), 0.06, 0.94);
        if (val > this.peakL) this.peakL = val;
      } else if (e.pointerId === this.rightPointerId) {
        e.preventDefault();
        const val = this._clientYToWing(e.clientY);
        this.rightTarget = val;
        this.rightScreenY = clamp(e.clientY / Math.max(1, window.innerHeight), 0.06, 0.94);
        if (val > this.peakR) this.peakR = val;
      }
    };

    const onPointerEnd = (e) => {
      if (e.pointerId === this.leftPointerId) {
        this.leftPointerId = null;
        this.leftActive = false;
      } else if (e.pointerId === this.rightPointerId) {
        this.rightPointerId = null;
        this.rightActive = false;
      }
    };

    this.el.addEventListener('pointerdown', onPointerDown, { passive: false });
    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerEnd);
    window.addEventListener('pointercancel', onPointerEnd);

    // Prevent iOS Safari pinch/scroll gestures on the canvas
    this.el.addEventListener('touchstart', (e) => {
      if (this.enabled) e.preventDefault();
    }, { passive: false });
    this.el.addEventListener('touchmove', (e) => {
      if (this.enabled) e.preventDefault();
    }, { passive: false });

    // Desktop keyboard controls
    window.addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      const code = e.code;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
        e.preventDefault();
      }
      if (code === 'Space' && !e.repeat) {
        this._triggerFlap(0.95);
        this.kbFlapPulse = 0.28;
      }
      this.keys.add(code);
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
  }

  _triggerFlap(strength) {
    const dtSince = this.time - this.lastFlapTime;
    if (dtSince < 0.24) return;
    // Rhythm bonus: steady gull wingbeats (~0.42s - 0.9s apart) feel fuller than rapid spam
    const rhythm = dtSince < 0.38 ? 0.68 : 1.0;
    this.pendingFlap = Math.max(this.pendingFlap, clamp(strength * rhythm, 0.35, 1.15));
    this.lastFlapTime = this.time;
  }

  consumeFlap() {
    const f = this.pendingFlap;
    this.pendingFlap = 0;
    return f;
  }

  consumeSideKick() {
    const k = this.pendingSideKick;
    this.pendingSideKick = 0;
    return k;
  }

  update(dt, currentPitch = 0) {
    this.time += dt;

    // Keyboard wing overrides (only when touch isn't holding that wing)
    let kbL = null;
    let kbR = null;
    const k = this.keys;

    if (k.has('ShiftLeft') || k.has('ShiftRight')) {
      kbL = -0.95;
      kbR = -0.95;
    } else if (k.has('KeyF') || k.has('KeyE')) {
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

      // One-hand convenience bank keys (A/D or Left/Right)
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

    if (this.kbFlapPulse > 0) {
      this.kbFlapPulse = Math.max(0, this.kbFlapPulse - dt);
    }

    const desiredL = this.leftActive ? this.leftTarget : (kbL !== null ? kbL : 0);
    const desiredR = this.rightActive ? this.rightTarget : (kbR !== null ? kbR : 0);

    // Smooth response: snappy while actively holding, gentle self-leveling when released
    const rateL = (this.leftActive || kbL !== null) ? 14 : 4.2;
    const rateR = (this.rightActive || kbR !== null) ? 14 : 4.2;

    const prevL = this.left;
    const prevR = this.right;

    this.left += (desiredL - this.left) * (1 - Math.exp(-rateL * dt));
    this.right += (desiredR - this.right) * (1 - Math.exp(-rateR * dt));

    const instVelL = (this.left - prevL) / Math.max(0.004, dt);
    const instVelR = (this.right - prevR) / Math.max(0.004, dt);
    this.velL += (instVelL - this.velL) * (1 - Math.exp(-16 * dt));
    this.velR += (instVelR - this.velR) * (1 - Math.exp(-16 * dt));

    // Re-arm downstroke once wing lifts back up
    if (this.left > -0.05 && this.velL > 0.25) {
      this.strokeArmedL = true;
      this.peakL = Math.max(this.peakL, this.left);
    }
    if (this.right > -0.05 && this.velR > 0.25) {
      this.strokeArmedR = true;
      this.peakR = Math.max(this.peakR, this.right);
    }

    // Detect intentional downward wing sweeps (touch/pointer)
    const dropL = this.peakL - this.left;
    const dropR = this.peakR - this.right;

    if (this.leftActive && this.strokeArmedL && this.velL < -1.25 && dropL > 0.24) {
      this.strokeArmedL = false;
      this.lastDownStrokeL = this.time;
      this.peakL = this.left;
      if (this.time - this.lastDownStrokeR < 0.2) {
        const amp = clamp((dropL + dropR) * 0.72, 0.45, 1.15);
        this._triggerFlap(amp);
      } else if (!this.rightActive || this.velR > -0.4) {
        // Solo left-wing downstroke -> gentle upward kick + turn right
        this.pendingSideKick = clamp(this.pendingSideKick + 0.55, -1, 1);
      }
    }

    if (this.rightActive && this.strokeArmedR && this.velR < -1.25 && dropR > 0.24) {
      this.strokeArmedR = false;
      this.lastDownStrokeR = this.time;
      this.peakR = this.right;
      if (this.time - this.lastDownStrokeL < 0.2) {
        const amp = clamp((dropL + dropR) * 0.72, 0.45, 1.15);
        this._triggerFlap(amp);
      } else if (!this.leftActive || this.velL > -0.4) {
        // Solo right-wing downstroke -> gentle upward kick + turn left
        this.pendingSideKick = clamp(this.pendingSideKick - 0.55, -1, 1);
      }
    }

    // Also allow symmetric rapid sweep even if starting from mid-neutral
    const bothSweepingDown =
      this.leftActive && this.rightActive &&
      this.velL < -1.45 && this.velR < -1.45 &&
      (dropL + dropR) > 0.36;
    if (bothSweepingDown) {
      this._triggerFlap(clamp((dropL + dropR) * 0.8, 0.55, 1.12));
      this.peakL = this.left;
      this.peakR = this.right;
      this.strokeArmedL = false;
      this.strokeArmedR = false;
    }

    // Tuck detection: both wings held low (with short dwell so flaps don't jerk into dive)
    const avg = (this.left + this.right) * 0.5;
    const sym = 1 - clamp(Math.abs(this.left - this.right) * 0.75, 0, 1);
    const holdingLow = this.left < -0.42 && this.right < -0.42;
    const kbTuck = k.has('ShiftLeft') || k.has('ShiftRight');

    if (holdingLow || kbTuck) {
      this.lowHoldTime += dt;
    } else {
      this.lowHoldTime = Math.max(0, this.lowHoldTime - dt * 4.5);
    }

    const dwellReady = kbTuck || this.lowHoldTime > 0.13 || currentPitch < -0.25;
    const tuckTarget = (holdingLow || kbTuck) && dwellReady
      ? clamp((-avg - 0.38) / 0.52, 0, 1) * (0.65 + 0.35 * sym)
      : 0;
    this.tuck += (tuckTarget - this.tuck) * (1 - Math.exp(-7.5 * dt));

    // Flare detection: both wings held high
    const flareTarget = (this.left > 0.32 && this.right > 0.32)
      ? clamp((avg - 0.32) / 0.58, 0, 1) * (0.6 + 0.4 * sym)
      : 0;
    this.flare += (flareTarget - this.flare) * (1 - Math.exp(-7.0 * dt));
  }
}
