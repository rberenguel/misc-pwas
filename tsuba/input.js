export class DuelInput {
  constructor(shellEl, callbacks) {
    this.shell = shellEl;
    this.cb = callbacks;
    this.enabled = false;

    // Blade pointer state
    this.bladeId = null;
    this.bladeStart = null;
    this.bladeLast = null;
    this.bladeSlashed = false;
    this.bladeHoldTimer = null;
    this.strokePoints = [];
    this.strokeArcLen = 0;
    this.guardActive = false;
    this.rightGuardActive = false;
    this.guardAngle = 0; // radians: blade orientation on screen
    this.guardOffsetX = 0;
    this.guardOffsetY = 0;
    this.guardStartTime = 0;

    // Live ink swipe trail points for 2D overlay
    this.trail = [];

    // Footwork pointer state
    this.footId = null;
    this.footOrigin = null;
    this.footStartTime = 0;
    this.footMaxDist = 0;
    this.footVec = { x: 0, y: 0 }; // x: strafe (-1..1), y: forward (-1..1, +1 = charge)

    // Keyboard state
    this.keys = new Set();

    // DOM elements for virtual thumbstick
    this.stickBase = document.getElementById('stick-base');
    this.stickKnob = document.getElementById('stick-knob');

    this._bindEvents();
  }

  setEnabled(flag) {
    this.enabled = flag;
    if (!flag) {
      this._releaseBlade();
      this._releaseFoot();
      this.keys.clear();
    }
  }

  _isFootZone(clientY, pointerType) {
    if (pointerType === 'mouse') return false;
    return clientY >= window.innerHeight * 0.78;
  }

  _bindEvents() {
    // Suppress browser context menu on desktop so right-click blocks cleanly
    this.shell.addEventListener('contextmenu', (e) => {
      if (this.enabled) e.preventDefault();
    });

    this.shell.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      if (e.target.closest('button')) return;
      e.preventDefault();

      // Desktop right-click: instant guard/block (tracks mouse position for high vs. side guard)
      if (e.pointerType === 'mouse' && e.button === 2) {
        this.rightGuardActive = true;
        this.guardActive = true;
        this.guardStartTime = performance.now();
        this._updateGuardFromPos(e.clientX, e.clientY);
        return;
      }

      // Safety release if a previous pointer went stale without firing pointerup on mobile
      const now = performance.now();
      if (this.bladeId !== null && this.bladeLast && now - this.bladeLast.t > 1400 && !this.guardActive) {
        this._releaseBlade();
      }
      if (this.footId !== null && now - this.footStartTime > 8000) {
        this._releaseFoot();
      }

      if (this._isFootZone(e.clientY, e.pointerType) && this.footId === null) {
        this._startFoot(e);
      } else if (this.bladeId === null) {
        this._startBlade(e);
      }
    }, { passive: false });

    // Bind move/up/cancel on window so dragging outside the viewport or onto iOS bezels never drops the gesture
    window.addEventListener('pointermove', (e) => {
      if (!this.enabled) return;
      if (this.rightGuardActive && e.pointerType === 'mouse') {
        this._updateGuardFromPos(e.clientX, e.clientY);
      }
      if (e.pointerId === this.footId) {
        e.preventDefault();
        this._moveFoot(e);
      } else if (e.pointerId === this.bladeId) {
        e.preventDefault();
        this._moveBlade(e);
      }
    }, { passive: false });

    const endHandler = (e) => {
      if (this.rightGuardActive && e.pointerType === 'mouse' && (e.button === 2 || (e.buttons & 2) === 0)) {
        this.rightGuardActive = false;
        if (this.bladeId === null) this.guardActive = false;
      }
      if (e.pointerId === this.footId) {
        this._endFoot(e);
      } else if (e.pointerId === this.bladeId) {
        this._endBlade(e);
      }
    };
    window.addEventListener('pointerup', endHandler);
    window.addEventListener('pointercancel', endHandler);
    window.addEventListener('blur', () => {
      this.rightGuardActive = false;
      this._releaseBlade();
      this._releaseFoot();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.rightGuardActive = false;
        this._releaseBlade();
        this._releaseFoot();
      }
    });

    // Prevent iOS Safari pinch-zoom without hijacking PointerEvents
    document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });

    // Desktop keyboard controls: movement (WASD / Arrows + Space/Shift to dash + Tab/Q/E to pivot in 2v1)
    window.addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      const code = e.code;
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight', 'Tab'].includes(code)) {
        e.preventDefault();
      }
      if ((code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight') && !this.keys.has(code)) {
        const mv = this.getMoveVector();
        const fx = mv.x;
        const fy = (mv.x === 0 && mv.y === 0) ? 1 : mv.y;
        this.cb.onDash?.(fx, fy);
      } else if ((code === 'Tab' || code === 'KeyQ' || code === 'KeyE') && !this.keys.has(code)) {
        this.cb.onPivot?.();
      }
      this.keys.add(code);
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
  }

  _wrapAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  _analyzeStroke(instSpeed) {
    const pts = this.strokePoints;
    const first = pts[0];
    const last = pts[pts.length - 1];
    const midIdx = Math.max(1, Math.floor(pts.length * 0.45));
    const mid = pts[midIdx] || last;

    const overallAngle = Math.atan2(last.y - first.y, last.x - first.x);
    const entryAngle = pts.length >= 3
      ? Math.atan2(mid.y - first.y, mid.x - first.x)
      : overallAngle;
    const exitAngle = pts.length >= 3 && Math.hypot(last.x - mid.x, last.y - mid.y) > 14
      ? Math.atan2(last.y - mid.y, last.x - mid.x)
      : overallAngle;

    const curvature = this._wrapAngle(exitAngle - entryAngle);
    const elapsed = Math.max(18, last.t - first.t);
    const avgSpeed = this.strokeArcLen / elapsed;
    const speed = Math.max(avgSpeed, (instSpeed || 0) * 0.85);
    // Real momentum scaling: slow drag = weak (~0.42), fast decisive whip = strong (~1.45)
    const power = Math.min(1.48, Math.max(0.42, speed * 0.92));

    // Use overall swipe direction for straight swipes so top-left -> bottom-right always reads cleanly;
    // use exitAngle when the user intentionally hooks/curves the stroke.
    const primaryAngle = Math.abs(curvature) >= 0.55 ? exitAngle : overallAngle;

    return {
      angle: primaryAngle,
      entryAngle,
      overallAngle,
      curvature,
      speed,
      power,
      x0: first.x,
      y0: first.y,
      x1: last.x,
      y1: last.y,
      points: pts.slice()
    };
  }

  _startBlade(e) {
    const now = performance.now();
    this.bladeId = e.pointerId;
    if (e.pointerType === 'mouse' && this.shell.setPointerCapture) {
      try { this.shell.setPointerCapture(e.pointerId); } catch (_) {}
    }
    this.bladeStart = { x: e.clientX, y: e.clientY, t: now };
    this.bladeLast = { x: e.clientX, y: e.clientY, t: now };
    this.bladeSlashed = false;
    this.strokePoints = [{ x: e.clientX, y: e.clientY, t: now }];
    this.strokeArcLen = 0;
    this.trail.push({ x: e.clientX, y: e.clientY, t: now, fresh: true });

    clearTimeout(this.bladeHoldTimer);
    this.bladeHoldTimer = setTimeout(() => {
      if (this.bladeId === e.pointerId && !this.bladeSlashed && this.strokeArcLen < 14) {
        this.guardActive = true;
        this.guardStartTime = performance.now();
        this._updateGuardFromPos(this.bladeLast.x, this.bladeLast.y);
      }
    }, 105);
  }

  _updateGuardFromPos(x, y) {
    const cx = window.innerWidth * 0.5;
    const cy = window.innerHeight * 0.42;
    const nx = Math.max(-1, Math.min(1, (x - cx) / (window.innerWidth * 0.42)));
    const ny = Math.max(-1, Math.min(1, (cy - y) / (window.innerHeight * 0.32)));
    this.guardOffsetX = nx;
    this.guardOffsetY = ny;
    // Intuitive guard orientation:
    // - Hold TOP -> horizontal overhead blade (blocks Shomen & downward cuts)
    // - Hold LEFT/RIGHT/CENTER -> upright vertical blade (blocks horizontal Yoko & diagonal cuts)
    if (ny > 0.45) {
      this.guardAngle = Math.PI * 0.5;
    } else {
      this.guardAngle = -nx * 0.24;
    }
  }

  _moveBlade(e) {
    const now = performance.now();
    const x = e.clientX;
    const y = e.clientY;
    const dxTotal = x - this.bladeStart.x;
    const dyTotal = y - this.bladeStart.y;
    const distTotal = Math.hypot(dxTotal, dyTotal);

    const dxStep = x - this.bladeLast.x;
    const dyStep = y - this.bladeLast.y;
    const stepDist = Math.hypot(dxStep, dyStep);
    const dtStep = Math.max(4, now - this.bladeLast.t);
    const instSpeed = stepDist / dtStep; // px/ms

    this.bladeLast = { x, y, t: now };
    if (stepDist >= 3) {
      this.strokeArcLen += stepDist;
      this.strokePoints.push({ x, y, t: now });
      if (this.strokePoints.length > 32) this.strokePoints.shift();
    }

    if (!this.guardActive || instSpeed > 0.65) {
      this.trail.push({ x, y, t: now, fresh: false });
      if (this.trail.length > 26) this.trail.shift();
    }

    // Snappy mid-drag trigger for fast decisive whips (gives room for curved arcs before firing)
    if (!this.bladeSlashed && this.strokeArcLen >= 68 && instSpeed >= 0.52) {
      clearTimeout(this.bladeHoldTimer);
      this.guardActive = false;
      this.bladeSlashed = true;
      this.cb.onSlash?.(this._analyzeStroke(instSpeed));
      return;
    }

    if (this.guardActive) {
      this._updateGuardFromPos(x, y);
      // Whipping out of guard converts cleanly into an immediate counter-slash
      if (instSpeed > 0.65 && stepDist > 12) {
        this.guardActive = false;
        this.bladeSlashed = true;
        this.strokePoints = [
          { x: x - dxStep * 2, y: y - dyStep * 2, t: now - dtStep * 2 },
          { x, y, t: now }
        ];
        this.strokeArcLen = stepDist * 2;
        this.cb.onSlash?.(this._analyzeStroke(instSpeed));
      }
    }
  }

  _endBlade(e) {
    const now = performance.now();
    clearTimeout(this.bladeHoldTimer);

    if (!this.bladeSlashed && this.bladeStart) {
      const dx = e.clientX - this.bladeStart.x;
      const dy = e.clientY - this.bladeStart.y;
      const dist = Math.hypot(dx, dy);
      const elapsed = now - this.bladeStart.t;

      if ((this.strokeArcLen >= 24 || dist >= 24) && !this.guardActive) {
        this.strokePoints.push({ x: e.clientX, y: e.clientY, t: now });
        this.cb.onSlash?.(this._analyzeStroke(0));
      } else if (dist < 24 && elapsed < 220) {
        this.cb.onThrust?.({ x: e.clientX, y: e.clientY });
      }
    }

    this._releaseBlade();
  }

  _releaseBlade() {
    clearTimeout(this.bladeHoldTimer);
    this.bladeId = null;
    this.bladeStart = null;
    this.bladeLast = null;
    this.bladeSlashed = false;
    this.strokePoints = [];
    this.strokeArcLen = 0;
    if (!this.rightGuardActive) this.guardActive = false;
  }

  _startFoot(e) {
    this.footId = e.pointerId;
    this.footOrigin = { x: e.clientX, y: e.clientY };
    this.footStartTime = performance.now();
    this.footMaxDist = 0;
    this.footVec = { x: 0, y: 0 };

    this.stickBase.style.left = `${e.clientX}px`;
    this.stickBase.style.top = `${e.clientY}px`;
    this.stickKnob.style.transform = 'translate(0px, 0px)';
    this.stickBase.classList.remove('hidden');
  }

  _moveFoot(e) {
    if (!this.footOrigin) return;
    const maxR = 46;
    const dx = e.clientX - this.footOrigin.x;
    const dy = e.clientY - this.footOrigin.y;
    const dist = Math.hypot(dx, dy);
    if (dist > this.footMaxDist) this.footMaxDist = dist;
    const clamped = Math.min(dist, maxR);
    const angle = Math.atan2(dy, dx);
    const kx = Math.cos(angle) * clamped;
    const ky = Math.sin(angle) * clamped;

    this.stickKnob.style.transform = `translate(${kx}px, ${ky}px)`;
    this.footVec.x = kx / maxR;      // +1 = circle right
    this.footVec.y = -ky / maxR;     // +1 = charge forward (up on screen)
  }

  _endFoot(e) {
    if (this.footOrigin) {
      const elapsed = performance.now() - this.footStartTime;
      const dx = e.clientX - this.footOrigin.x;
      const dy = e.clientY - this.footOrigin.y;
      const dist = Math.hypot(dx, dy);
      // Quick flick in footwork pad = Charge Lunge / Backstep / Sidestep Dash
      if (elapsed < 240 && dist > 26) {
        const len = Math.max(1, dist);
        this.cb.onDash?.(dx / len, -dy / len);
      } else if (elapsed < 230 && dist <= 18 && this.footMaxDist <= 22) {
        // Quick tap in footwork pad = Waist-twist Pivot onto the other rival in 2v1!
        this.cb.onPivot?.();
      }
    }
    this._releaseFoot();
  }

  _releaseFoot() {
    this.footId = null;
    this.footOrigin = null;
    this.footMaxDist = 0;
    this.footVec = { x: 0, y: 0 };
    this.stickBase.classList.add('hidden');
  }

  getMoveVector() {
    let x = this.footVec.x;
    let y = this.footVec.y;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) y += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) y -= 1;
    const mag = Math.hypot(x, y);
    if (mag > 1) {
      x /= mag;
      y /= mag;
    }
    return { x, y };
  }

  pruneTrail(now) {
    while (this.trail.length > 0 && now - this.trail[0].t > 170) {
      this.trail.shift();
    }
  }
}
