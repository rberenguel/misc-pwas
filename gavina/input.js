/**
 * Dual-thumb wing input controller for Gavina.
 *
 * Left half of landscape screen  -> left wing
 * Right half of landscape screen -> right wing
 *
 * - Vertical (Y): wing angle (tilt L/R to bank, sweep down to flap, lift high to flare)
 * - Horizontal inward pinch (X toward center): retract / fold wings tight for a speed dive!
 *   Pinching just one thumb inward shortens that wing for a razor-sharp falcon tuck-bank.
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

    // Vertical velocity of each wing (units/sec, negative = moving down)
    this.velL = 0;
    this.velR = 0;

    // Active pointer tracking (left/right half)
    this.leftPointerId = null;
    this.rightPointerId = null;
    this.leftActive = false;
    this.rightActive = false;

    // Peak & trough tracking for natural rhythmic flapping anywhere on the rail
    this.peakL = 0;
    this.peakR = 0;
    this.troughL = 0;
    this.troughR = 0;
    this.lastDownStrokeL = -10;
    this.lastDownStrokeR = -10;
    this.lastFlapTime = -10;
    this.strokeArmedL = true;
    this.strokeArmedR = true;

    // Tuck (pinch inward or hold low) & flare
    this.lowHoldTime = 0;
    this.tuck = 0;
    this.flare = 0;

    // Consumed per-frame flap events
    this.pendingFlap = 0;
    this.pendingSideKick = 0;

    // Keyboard state for desktop play/testing
    this.keys = new Set();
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
    // Outer ergonomic thumb zones (<= 17% left, >= 83% right) = full open wingspan (0).
    // Sliding / pinching inward toward center (42% left, 58% right) = fully folded wing (1).
    if (isLeft) {
      return clamp((nx - 0.17) / (0.42 - 0.17), 0, 1);
    }
    return clamp((0.83 - nx) / (0.83 - 0.58), 0, 1);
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
        this.retractLTarget = ret;
        this.peakL = Math.max(val, 0.08);
        this.troughL = val;
        this.strokeArmedL = true;
      } else if (!isLeft && this.rightPointerId === null) {
        this.rightPointerId = e.pointerId;
        this.rightActive = true;
        this.rightTarget = val;
        this.retractRTarget = ret;
        this.peakR = Math.max(val, 0.08);
        this.troughR = val;
        this.strokeArmedR = true;
      }
    };

    const onPointerMove = (e) => {
      if (!this.enabled) return;
      if (e.pointerId === this.leftPointerId) {
        e.preventDefault();
        const val = this._clientYToWing(e.clientY);
        this.leftTarget = val;
        this.retractLTarget = this._clientXToRetract(e.clientX, true);
        if (val > this.peakL) this.peakL = val;
        if (val < this.troughL) this.troughL = val;
      } else if (e.pointerId === this.rightPointerId) {
        e.preventDefault();
        const val = this._clientYToWing(e.clientY);
        this.rightTarget = val;
        this.retractRTarget = this._clientXToRetract(e.clientX, false);
        if (val > this.peakR) this.peakR = val;
        if (val < this.troughR) this.troughR = val;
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
        this._triggerFlap(1.0);
      }
      this.keys.add(code);
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
  }

  _triggerFlap(strength) {
    const dtSince = this.time - this.lastFlapTime;
    if (dtSince < 0.22) return;
    const rhythm = dtSince < 0.36 ? 0.65 : dtSince > 0.48 ? 1.08 : 0.92;
    this.pendingFlap = Math.max(this.pendingFlap, clamp(strength * rhythm, 0.4, 1.2));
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

    let kbL = null;
    let kbR = null;
    let kbRetL = null;
    let kbRetR = null;
    const k = this.keys;

    // Holding Space pumps rhythmic flaps on desktop
    if (k.has('Space') && (this.time - this.lastFlapTime) >= 0.44) {
      this._triggerFlap(0.95);
    }

    // Shift = full inward pinch wing retraction (speed dive!)
    const kbPinch = k.has('ShiftLeft') || k.has('ShiftRight');
    if (kbPinch) {
      kbRetL = 1.0;
      kbRetR = 1.0;
    }

    if (k.has('KeyF') || k.has('KeyE')) {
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

    const desiredL = this.leftActive ? this.leftTarget : (kbL !== null ? kbL : 0);
    const desiredR = this.rightActive ? this.rightTarget : (kbR !== null ? kbR : 0);
    const desiredRetL = this.leftActive ? this.retractLTarget : (kbRetL !== null ? kbRetL : 0);
    const desiredRetR = this.rightActive ? this.retractRTarget : (kbRetR !== null ? kbRetR : 0);

    const rateL = (this.leftActive || kbL !== null) ? 15 : 4.2;
    const rateR = (this.rightActive || kbR !== null) ? 15 : 4.2;

    const prevL = this.left;
    const prevR = this.right;

    this.left += (desiredL - this.left) * (1 - Math.exp(-rateL * dt));
    this.right += (desiredR - this.right) * (1 - Math.exp(-rateR * dt));
    this.retractL += (desiredRetL - this.retractL) * (1 - Math.exp(-11 * dt));
    this.retractR += (desiredRetR - this.retractR) * (1 - Math.exp(-11 * dt));

    const instVelL = (this.left - prevL) / Math.max(0.004, dt);
    const instVelR = (this.right - prevR) / Math.max(0.004, dt);
    this.velL += (instVelL - this.velL) * (1 - Math.exp(-16 * dt));
    this.velR += (instVelR - this.velR) * (1 - Math.exp(-16 * dt));

    // Re-arm downstroke whenever thumb lifts >= 0.16 above trough
    if (!this.strokeArmedL && this.left - this.troughL > 0.16 && this.velL > 0.2) {
      this.strokeArmedL = true;
      this.peakL = this.left;
    }
    if (!this.strokeArmedR && this.right - this.troughR > 0.16 && this.velR > 0.2) {
      this.strokeArmedR = true;
      this.peakR = this.right;
    }
    if (this.strokeArmedL && this.left > this.peakL) this.peakL = this.left;
    if (this.strokeArmedR && this.right > this.peakR) this.peakR = this.right;

    // Downstroke flaps only fire when wings aren't heavily folded/retracted
    const dropL = this.peakL - this.left;
    const dropR = this.peakR - this.right;
    const hasL = this.leftActive || kbL !== null;
    const hasR = this.rightActive || kbR !== null;

    if (hasL && this.retractL < 0.6 && this.strokeArmedL && this.velL < -1.1 && dropL > 0.2) {
      this.strokeArmedL = false;
      this.lastDownStrokeL = this.time;
      this.troughL = this.left;
      this.peakL = this.left;
      if (this.time - this.lastDownStrokeR < 0.22) {
        const amp = clamp((dropL + dropR) * 0.78, 0.5, 1.18);
        this._triggerFlap(amp);
      } else if (!hasR || this.velR > -0.35) {
        this.pendingSideKick = clamp(this.pendingSideKick + 0.65, -1, 1);
      }
    }

    if (hasR && this.retractR < 0.6 && this.strokeArmedR && this.velR < -1.1 && dropR > 0.2) {
      this.strokeArmedR = false;
      this.lastDownStrokeR = this.time;
      this.troughR = this.right;
      this.peakR = this.right;
      if (this.time - this.lastDownStrokeL < 0.22) {
        const amp = clamp((dropL + dropR) * 0.78, 0.5, 1.18);
        this._triggerFlap(amp);
      } else if (!hasL || this.velL > -0.35) {
        this.pendingSideKick = clamp(this.pendingSideKick - 0.65, -1, 1);
      }
    }

    // Tuck / Speed Dive: driven primarily by pinching BOTH thumbs inward (retractL + retractR),
    // with secondary support for holding both thumbs low!
    const avgRetract = (this.retractL + this.retractR) * 0.5;
    const avgY = (this.left + this.right) * 0.5;
    const symY = 1 - clamp(Math.abs(this.left - this.right) * 0.75, 0, 1);
    const holdingLow = this.left < -0.52 && this.right < -0.52;

    if (holdingLow) {
      this.lowHoldTime += dt;
    } else {
      this.lowHoldTime = Math.max(0, this.lowHoldTime - dt * 5.0);
    }

    const lowTuck = holdingLow && (this.lowHoldTime > 0.2 || currentPitch < -0.3)
      ? clamp((-avgY - 0.48) / 0.45, 0, 0.75) * (0.65 + 0.35 * symY)
      : 0;

    const tuckTarget = clamp(Math.max(avgRetract, lowTuck), 0, 1);
    this.tuck += (tuckTarget - this.tuck) * (1 - Math.exp(-8.5 * dt));

    // Flare: both wings raised high while spread wide (not pinched inward)
    const spreadGate = clamp(1 - avgRetract * 1.4, 0, 1);
    const flareTarget = (this.left > 0.3 && this.right > 0.3)
      ? clamp((avgY - 0.3) / 0.58, 0, 1) * (0.6 + 0.4 * symY) * spreadGate
      : 0;
    this.flare += (flareTarget - this.flare) * (1 - Math.exp(-7.5 * dt));
  }
}
