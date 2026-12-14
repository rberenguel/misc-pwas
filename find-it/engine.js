/**
 * Core Simulation Engine for Find It (v4: 10M Pixels, 10 Orbs, 20 Power Upgrades, 10 Relic Perks).
 * - Persists & restores exact carved pixel field, ball positions/velocities, and discovered relics.
 * - Corroder acid decays by generation so it eats organic pockets and dissipates cleanly.
 */

import { PixelGrid, GRID_W, GRID_H, START_X, START_Y, WORLD_CX, WORLD_CY, WORLD_RADIUS } from './grid.js';
import { BF, ZERO } from './bignum.js';
import {
  computeStats,
  BALL_UPGRADES,
  POWER_UPGRADES,
  RELIC_PERKS,
  getUpgradeCost,
  getPerkCost,
} from './upgrades.js';

export const BALL_COLORS = {
  bouncer: 0xfb923c,
  cutter: 0xfb7185,
  smasher: 0xfbbf24,
  arc: 0x60a5fa,
  corroder: 0xa3e635,
  laser: 0x38bdf8,
  drill: 0xf472b6,
  nova: 0xf97316,
  splitter: 0xc084fc,
  vortex: 0x2dd4bf,
};

const BALL_BASE_SPEED = {
  bouncer: 2.1,
  cutter: 2.6,
  smasher: 1.65,
  arc: 2.3,
  corroder: 1.95,
  laser: 2.2,
  drill: 2.25,
  nova: 1.85,
  splitter: 2.45,
  vortex: 1.35,
};

export const BALL_RADIUS = {
  bouncer: 0.11,
  cutter: 0.12,
  smasher: 0.145,
  arc: 0.115,
  corroder: 0.12,
  laser: 0.115,
  drill: 0.125,
  nova: 0.14,
  splitter: 0.11,
  vortex: 0.15,
};

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export class GameEngine {
  constructor(storage) {
    this.storage = storage;
    this.grid = new PixelGrid();
    this.balls = [];
    this.sparks = [];
    this.deflectors = [];
    this.deflectorCooldowns = []; // recharge timers (sec) for consumed deflectors
    this.events = [];
    this.paused = false;

    this.overdriveCharge = 0;
    this.overdriveTime = 0;
    this.comboStacks = 0;
    this.comboTimer = 0;

    this._dpsAccum = ZERO;
    this._dpsTimer = 0;
    this.currentDps = BF.from(storage.data.lastDps);
    this._sonarCooldown = 0;
    this._compassTimer = 0;
    this._tapCooldown = 0;

    this.initStage(storage.data.stage, storage.data.stageSeed, false, true);
  }

  initStage(stageNum, seed, resetGoldenFlag = true, tryRestoreField = false) {
    const d = this.storage.data;
    d.stage = stageNum;
    d.stageSeed = seed >>> 0;
    if (resetGoldenFlag) {
      d.goldenFoundThisStage = false;
      d.foundRelicIds = [];
      d.savedBalls = null;
      d.savedDeflectors = [];
      d.savedCamera = null;
      this.storage.clearField();
    }
    this.balls = [];
    this.sparks = [];
    this.deflectors = [];
    this.deflectorCooldowns = [];
    this.grid.generate(stageNum, d.stageSeed);

    let restoredField = false;
    if (tryRestoreField) {
      const savedField = this.storage.loadField();
      if (savedField) {
        restoredField = this.grid.importFieldState(
          savedField,
          d.foundRelicIds || [],
          Boolean(d.goldenFoundThisStage)
        );
      }
    }

    if (restoredField && Array.isArray(d.savedBalls) && d.savedBalls.length > 0) {
      this._restoreSavedBalls(d.savedBalls);
    } else {
      this._spawnExistingBallsInStartCell();
    }

    if (restoredField && Array.isArray(d.savedDeflectors) && d.savedDeflectors.length > 0) {
      const cd = this.getStats().deflectorCooldown;
      for (const df of d.savedDeflectors) {
        this.deflectors.push({
          id: Math.random().toString(36).slice(2, 9),
          x: df.x,
          y: df.y,
          angle: df.angle,
          halfLen: 0.9,
          cooldown: 0,
          maxCooldown: cd,
          flash: 0,
        });
      }
    }

    this.emit({ type: 'stage_ready', stage: stageNum, theme: this.grid.theme, restoredField });
  }

  nextStage() {
    const d = this.storage.data;
    const nextNum = d.stage + 1;
    const newSeed = Math.floor(Math.random() * 1e9);

    // Prestige-style stage reset: fresh dig starts with 1 Bouncer (+ Head Start perk), 0 px, and
    // reset Power upgrades, while keeping permanent Gold ✦, Relic Perks, Legendary log, & Dig Mastery.
    d.pixels = ZERO;
    d.pendingBalls = [];
    for (const def of BALL_UPGRADES) {
      d.upgrades[def.id] = def.id === 'bouncer' ? 1 : 0;
    }
    for (const def of POWER_UPGRADES) {
      d.upgrades[def.id] = 0;
    }
    this.overdriveCharge = 0;
    this.overdriveTime = 0;
    this.comboStacks = 0;
    this.comboTimer = 0;
    this.currentDps = ZERO;

    // Head Start relic perk queues extra Bouncers on new stages
    const bonusOrbs = this.getStats().starterBonusOrbs;
    if (bonusOrbs > 0) {
      for (let i = 0; i < bonusOrbs; i++) {
        d.upgrades.bouncer = Math.min(30, (d.upgrades.bouncer || 1) + 1);
        d.pendingBalls.push('bouncer');
      }
    }
    this.initStage(nextNum, newSeed, true, false);
    this.storage.markDirty();
    this.storage.save(true);
  }

  _restoreSavedBalls(savedList) {
    const stats = this.getStats();
    for (const s of savedList) {
      const spot = this.grid.findNearestCarved(s.x, s.y, 4) || { x: START_X + 0.5, y: START_Y + 0.5 };
      const ang = Math.atan2(s.vy, s.vx);
      const b = this._createBall(s.type, spot.x, spot.y, Number.isFinite(ang) ? ang : null, stats);
      this.balls.push(b);
    }
    if (this.balls.length === 0) {
      this.balls.push(this._createBall('bouncer', START_X + 0.5, START_Y + 0.5, null, stats));
    }
  }

  _spawnExistingBallsInStartCell() {
    const u = this.storage.data.upgrades;
    const stats = this.getStats();
    const pendingCounts = {};
    for (const t of this.storage.data.pendingBalls || []) {
      pendingCounts[t] = (pendingCounts[t] || 0) + 1;
    }

    for (const def of BALL_UPGRADES) {
      const t = def.id;
      const owned = u[t] || 0;
      const toSpawn = Math.max(0, owned - (pendingCounts[t] || 0));
      for (let i = 0; i < toSpawn; i++) {
        const ox = (Math.random() - 0.5) * 0.36;
        const oy = (Math.random() - 0.5) * 0.36;
        this.balls.push(this._createBall(t, START_X + 0.5 + ox, START_Y + 0.5 + oy, null, stats));
      }
    }
    if (this.balls.length === 0) {
      this.balls.push(this._createBall('bouncer', START_X + 0.5, START_Y + 0.5, null, stats));
    }
  }

  _createBall(type, x, y, launchAngle = null, stats = null) {
    const baseAngles = [0.62, 0.94, 2.2, 2.52, 3.76, 4.08, 5.34, 5.66];
    const angle =
      typeof launchAngle === 'number' && Number.isFinite(launchAngle)
        ? launchAngle
        : baseAngles[Math.floor(Math.random() * baseAngles.length)] + (Math.random() - 0.5) * 0.25;
    const spd = BALL_BASE_SPEED[type] || 2.25;
    const pierceBonus = stats ? stats.pierceBonus : 0;
    return {
      id: Math.random().toString(36).slice(2, 9),
      type,
      x,
      y,
      vx: Math.cos(angle) * spd,
      vy: Math.sin(angle) * spd,
      radius: BALL_RADIUS[type] || 0.11,
      color: BALL_COLORS[type] || 0xfb923c,
      spin: 0,
      pierceLeft: type === 'cutter' ? (stats ? stats.cutterPierce : 1) : type === 'drill' ? (stats ? stats.drillPierce : 3) : 0,
      drillStep: 0,
      novaHits: 0,
      vortexTick: 0,
      trail: [],
      hitFlash: 0,
    };
  }

  /**
   * Snapshot active ball positions + carved pixel field into storage.
   */
  persistWorldState(camera = null) {
    const d = this.storage.data;
    d.savedBalls = this.balls.map((b) => ({
      type: b.type,
      x: Number(b.x.toFixed(3)),
      y: Number(b.y.toFixed(3)),
      vx: Number(b.vx.toFixed(3)),
      vy: Number(b.vy.toFixed(3)),
    }));
    d.foundRelicIds = this.grid.relics.filter((r) => r.found).map((r) => r.id);
    d.savedDeflectors = this.deflectors.map((df) => ({
      x: Number(df.x.toFixed(3)),
      y: Number(df.y.toFixed(3)),
      angle: Number(df.angle.toFixed(4)),
    }));
    if (camera) {
      d.savedCamera = {
        x: Number(camera.camX.toFixed(2)),
        y: Number(camera.camY.toFixed(2)),
        zoom: Number(camera.zoom.toFixed(2)),
      };
    }
    this.storage.saveField(this.grid.exportFieldState());
    this.storage.save(true);
  }

  getPendingBallType() {
    const q = this.storage.data.pendingBalls;
    return q && q.length > 0 ? q[0] : null;
  }

  getPendingCount() {
    return (this.storage.data.pendingBalls || []).length;
  }

  deployPendingBall(gx, gy, launchAngle = null) {
    const q = this.storage.data.pendingBalls;
    if (!q || q.length === 0) return { ok: false, reason: 'none' };

    const spot = this.grid.findNearestCarved(gx, gy, 4);
    if (!spot) {
      return { ok: false, reason: 'unrevealed' };
    }

    const type = q.shift();
    const ball = this._createBall(type, spot.x, spot.y, launchAngle, this.getStats());
    this.balls.push(ball);
    this.storage.markDirty();
    this.persistWorldState();

    this.emit({
      type: 'ball_deployed',
      ballType: type,
      x: spot.x,
      y: spot.y,
      colorHex: ball.color,
      remainingPending: q.length,
    });
    return { ok: true, x: spot.x, y: spot.y, ballType: type, vx: ball.vx, vy: ball.vy };
  }

  autoDeployPendingBall() {
    return this.deployPendingBall(START_X + 0.5, START_Y + 0.5);
  }

  getAvailableDeflectors() {
    const maxDf = this.getStats().maxDeflectors;
    return Math.max(0, maxDf - this.deflectors.length - this.deflectorCooldowns.length);
  }

  getNextDeflectorReadySec() {
    if (this.deflectorCooldowns.length === 0) return 0;
    return Math.min(...this.deflectorCooldowns);
  }

  /**
   * Place an angled single-use bounce Deflector in carved space.
   * Consumed upon bounce, then its slot recharges over deflectorCooldown seconds.
   */
  placeDeflector(gx, gy, angle = 0) {
    if (this.getAvailableDeflectors() <= 0) {
      return { ok: false, reason: 'cooldown' };
    }
    const spot = this.grid.findNearestCarved(gx, gy, 3);
    if (!spot) return { ok: false, reason: 'unrevealed' };

    const stats = this.getStats();
    const def = {
      id: Math.random().toString(36).slice(2, 9),
      x: spot.x,
      y: spot.y,
      angle: Number.isFinite(angle) ? angle : 0,
      halfLen: 0.9,
      cooldown: 0,
      maxCooldown: stats.deflectorCooldown,
      flash: 0.6,
    };
    this.deflectors.push(def);
    this.storage.markDirty();
    this.persistWorldState();
    this.emit({ type: 'deflector_placed', x: def.x, y: def.y, angle: def.angle });
    return { ok: true, deflector: def };
  }

  removeDeflectorNear(gx, gy, maxDist = 1.0) {
    let bestIdx = -1;
    let bestD = maxDist;
    for (let i = 0; i < this.deflectors.length; i++) {
      const df = this.deflectors[i];
      const d = Math.hypot(df.x - gx, df.y - gy);
      if (d < bestD) {
        bestD = d;
        bestIdx = i;
      }
    }
    if (bestIdx >= 0) {
      this.deflectors.splice(bestIdx, 1);
      this.storage.markDirty();
      this.persistWorldState();
      return true;
    }
    return false;
  }

  _checkDeflectorBounce(b, stats) {
    if (this.deflectors.length === 0) return false;
    const hitDist = b.radius + 0.085;
    const hitDist2 = hitDist * hitDist;

    for (let i = 0; i < this.deflectors.length; i++) {
      const df = this.deflectors[i];
      const cosA = Math.cos(df.angle);
      const sinA = Math.sin(df.angle);
      const ax = df.x - cosA * df.halfLen;
      const ay = df.y - sinA * df.halfLen;
      const bx = df.x + cosA * df.halfLen;
      const by = df.y + sinA * df.halfLen;

      const abx = bx - ax;
      const aby = by - ay;
      const abLen2 = abx * abx + aby * aby || 1;
      const t = clamp(((b.x - ax) * abx + (b.y - ay) * aby) / abLen2, 0, 1);
      const qx = ax + abx * t;
      const qy = ay + aby * t;

      const dx = b.x - qx;
      const dy = b.y - qy;
      const d2 = dx * dx + dy * dy;
      if (d2 >= hitDist2) continue;

      let nx = -sinA;
      let ny = cosA;
      if (dx * nx + dy * ny < 0) {
        nx = -nx;
        ny = -ny;
      }

      const dot = b.vx * nx + b.vy * ny;
      if (dot < 0) {
        b.vx -= 2 * dot * nx;
        b.vy -= 2 * dot * ny;
      } else {
        const spd = Math.hypot(b.vx, b.vy) || 2;
        b.vx = nx * spd;
        b.vy = ny * spd;
      }

      const pen = hitDist - Math.sqrt(Math.max(1e-8, d2));
      b.x += nx * (pen + 0.02);
      b.y += ny * (pen + 0.02);
      b.hitFlash = 1;

      // Consume the deflector on bounce & start slot recharge cooldown
      this.deflectors.splice(i, 1);
      this.deflectorCooldowns.push(stats.deflectorCooldown);
      this.storage.markDirty();
      this.emit({ type: 'deflector_bounce', x: qx, y: qy, angle: df.angle });
      return true;
    }
    return false;
  }

  emit(ev) {
    this.events.push(ev);
  }

  consumeEvents() {
    if (this.events.length === 0) return [];
    const out = this.events;
    this.events = [];
    return out;
  }

  getStats() {
    return computeStats(this.storage.data);
  }

  activateOverdrive() {
    if (this.overdriveCharge < 1 || this.overdriveTime > 0) return false;
    const stats = this.getStats();
    this.overdriveCharge = 0;
    this.overdriveTime = stats.overdriveDuration;
    this.emit({ type: 'overdrive_start', duration: stats.overdriveDuration });
    return true;
  }

  buyUpgrade(category, id) {
    const d = this.storage.data;
    if (category === 'perk') {
      const def = RELIC_PERKS.find((p) => p.id === id);
      if (!def) return false;
      const lvl = d.perks[id] || 0;
      if (lvl >= def.max) return false;
      const cost = getPerkCost(def, lvl);
      if (d.gold < cost) return false;
      d.gold -= cost;
      d.perks[id] = lvl + 1;
      this.storage.markDirty();
      this.storage.save(true);
      this.emit({ type: 'upgrade_bought', category, id, level: lvl + 1 });
      return true;
    }

    const list = category === 'ball' ? BALL_UPGRADES : POWER_UPGRADES;
    const def = list.find((u) => u.id === id);
    if (!def) return false;
    const lvl = d.upgrades[id] || 0;
    if (lvl >= def.max) return false;
    const cost = getUpgradeCost(def, lvl, d);
    if (d.pixels.lt(cost)) return false;

    d.pixels = d.pixels.subFloorZero(cost);
    d.upgrades[id] = lvl + 1;

    if (category === 'ball') {
      if (!Array.isArray(d.pendingBalls)) d.pendingBalls = [];
      d.pendingBalls.push(id);
      this.emit({ type: 'ball_pending', ballType: id, pendingCount: d.pendingBalls.length });
    }

    this.storage.markDirty();
    this.storage.save(true);
    this.emit({ type: 'upgrade_bought', category, id, level: lvl + 1 });
    return true;
  }

  _toRelDmg(dmgBF) {
    return dmgBF.div(this.grid.stageHpBase).toNumber();
  }

  _toBigPixels(relPx, valMultBF) {
    if (!relPx || relPx <= 0) return ZERO;
    return this.grid.stageValBase.mul(relPx).mul(valMultBF);
  }

  applyTouchChisel(gx, gy) {
    if (this._tapCooldown > 0) return false;
    const cx = Math.floor(gx);
    const cy = Math.floor(gy);
    if (!this.grid.isRevealed(cx, cy)) return false;

    this._tapCooldown = 0.04;
    const stats = this.getStats();
    const odMult = this.overdriveTime > 0 ? stats.odYieldMult : 1;
    const isCrit = Math.random() < stats.critChance;
    const relDmg = this._toRelDmg(stats.tapDamage) * (isCrit ? stats.critMult : 1) * (this.overdriveTime > 0 ? 1.8 : 1);
    const scalarVal = (isCrit ? 1.5 : 1) * odMult * this._getComboMult(stats);

    const res = this.grid.erodeAtCell(
      cx,
      cy,
      stats.tapSplash,
      relDmg,
      scalarVal,
      false,
      stats.veinMult,
      stats.deepBreachMult
    );

    for (const b of this.balls) {
      const dx = gx - b.x;
      const dy = gy - b.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 0.25 && dist < 8) {
        b.vx += (dx / dist) * 1.4;
        b.vy += (dy / dist) * 1.4;
      }
    }

    this.emit({
      type: 'tap_hit',
      x: cx + 0.5,
      y: cy + 0.5,
      radius: Math.max(0.55, stats.tapSplash + 0.5),
      colorHex: res.brokenCount > 0 ? res.sampleColor : 0xfb923c,
      brokenCount: res.brokenCount,
      isCrit,
    });

    if (res.brokenCount > 0) this._bumpCombo(res.brokenCount);
    if (res.totalPixels > 0) {
      this._awardPixels(this._toBigPixels(res.totalPixels, stats.valueMult));
      this._addOverdrive(0.012 * res.brokenCount, true);
    }
    this._handleDiscoveries(res.discoveries);
    this._checkSonar(cx + 0.5, cy + 0.5, stats.sonarRadius);
    return true;
  }

  _bumpCombo(broken) {
    this.comboStacks = Math.min(25, this.comboStacks + broken);
    this.comboTimer = 1.6;
  }

  _getComboMult(stats) {
    if (stats.comboBonusPerStack <= 0 || this.comboStacks <= 0) return 1;
    return 1 + this.comboStacks * stats.comboBonusPerStack;
  }

  _awardPixels(amount) {
    const amt = BF.from(amount);
    if (!amt.gtZero()) return;
    this.storage.data.pixels = this.storage.data.pixels.add(amt);
    this.storage.data.totalPixels = this.storage.data.totalPixels.add(amt);
    this._dpsAccum = this._dpsAccum.add(amt);
    this.storage.markDirty();
  }

  _addOverdrive(delta, isManual = false) {
    if (this.overdriveTime > 0) return;
    const stats = this.getStats();
    // Scale passive charge down with fleet size so large swarms don't keep Overdrive permanently active
    const fleetDamp = isManual ? 1 : 1 / (1 + Math.max(0, this.balls.length - 1) * 0.16);
    this.overdriveCharge = Math.min(1, this.overdriveCharge + delta * stats.overdriveChargeMult * fleetDamp);
  }

  _handleDiscoveries(discoveries) {
    if (!discoveries || discoveries.length === 0) return;
    const stats = this.getStats();
    const d = this.storage.data;

    for (const disc of discoveries) {
      if (disc.type === 'relic') {
        const goldAmt = disc.item.goldReward + stats.relicGoldBonus;
        const pxReward = BF.from(disc.item.pixelReward).mul(stats.valueMult).mul(0.5).floor();
        d.gold += goldAmt;
        d.totalGold += goldAmt;
        d.relicsFoundCount += 1;
        this._awardPixels(pxReward);
        this._addOverdrive(0.3);
        this.persistWorldState();
        this.emit({
          type: 'relic_found',
          x: disc.item.x,
          y: disc.item.y,
          name: disc.item.name,
          hex: disc.item.hex,
          gold: goldAmt,
          pixels: pxReward,
        });
      } else if (disc.type === 'golden') {
        const goldAmt = disc.item.goldReward + stats.relicGoldBonus;
        const pxReward = BF.from(disc.item.pixelReward).mul(stats.valueMult).mul(0.6).floor();
        d.gold += goldAmt;
        d.totalGold += goldAmt;
        d.goldenFoundCount += 1;
        d.goldenFoundThisStage = true;
        if (disc.item.name) {
          if (!Array.isArray(d.legendaryFinds)) d.legendaryFinds = [];
          if (!d.legendaryFinds.includes(disc.item.name)) {
            d.legendaryFinds.push(disc.item.name);
          }
        }
        this._awardPixels(pxReward);
        this._addOverdrive(0.6);
        this.persistWorldState();
        this.emit({
          type: 'golden_found',
          name: disc.item.name || 'Legendary Relic',
          x: disc.item.x,
          y: disc.item.y,
          gold: goldAmt,
          pixels: pxReward,
        });
      }
    }
  }

  _checkSonar(x, y, sonarRadius) {
    if (this._sonarCooldown > 0) return;
    const r2 = sonarRadius * sonarRadius;

    const g = this.grid.golden;
    if (g && !g.found) {
      const d2 = (g.x - x) * (g.x - x) + (g.y - y) * (g.y - y);
      if (d2 <= r2) {
        this._sonarCooldown = 0.9;
        this.emit({ type: 'sonar_ping', x: g.x, y: g.y, hex: 0xffd700, isGolden: true });
        return;
      }
    }
    for (const rel of this.grid.relics) {
      if (rel.found) continue;
      const d2 = (rel.x - x) * (rel.x - x) + (rel.y - y) * (rel.y - y);
      if (d2 <= r2) {
        this._sonarCooldown = 0.9;
        this.emit({ type: 'sonar_ping', x: rel.x, y: rel.y, hex: rel.hex, isGolden: false });
        return;
      }
    }
  }

  _findSubCellCollision(b) {
    const r = b.radius;
    const r2 = r * r;
    const ix = Math.floor(b.x);
    const iy = Math.floor(b.y);

    let best = null;
    let bestPen = 0;

    for (let cy = iy - 1; cy <= iy + 1; cy++) {
      for (let cx = ix - 1; cx <= ix + 1; cx++) {
        if (!this.grid.isSolid(cx, cy)) continue;
        const qx = clamp(b.x, cx, cx + 1);
        const qy = clamp(b.y, cy, cy + 1);
        const dx = b.x - qx;
        const dy = b.y - qy;
        const d2 = dx * dx + dy * dy;
        if (d2 >= r2) continue;

        let nx, ny, pen;
        if (d2 > 1e-10) {
          const dist = Math.sqrt(d2);
          nx = dx / dist;
          ny = dy / dist;
          pen = r - dist;
        } else {
          const dl = b.x - cx;
          const dr = cx + 1 - b.x;
          const dt = b.y - cy;
          const db = cy + 1 - b.y;
          const m = Math.min(dl, dr, dt, db);
          if (m === dl) { nx = -1; ny = 0; pen = r + dl; }
          else if (m === dr) { nx = 1; ny = 0; pen = r + dr; }
          else if (m === dt) { nx = 0; ny = -1; pen = r + dt; }
          else { nx = 0; ny = 1; pen = r + db; }
        }

        if (pen > bestPen) {
          bestPen = pen;
          best = { cx, cy, nx, ny, pen, hitX: qx, hitY: qy };
        }
      }
    }
    return best;
  }

  update(dt) {
    if (this.paused) return;
    const stats = this.getStats();
    if (this._sonarCooldown > 0) this._sonarCooldown -= dt;
    if (this._tapCooldown > 0) this._tapCooldown -= dt;

    for (const df of this.deflectors) {
      if (df.flash > 0) df.flash = Math.max(0, df.flash - dt * 5);
    }
    for (let i = this.deflectorCooldowns.length - 1; i >= 0; i--) {
      this.deflectorCooldowns[i] -= dt;
      if (this.deflectorCooldowns[i] <= 0) {
        this.deflectorCooldowns.splice(i, 1);
      }
    }

    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.comboStacks = 0;
    }

    // Golden Compass Relic Perk: periodic directional ping toward the Golden Pixel
    if (stats.goldenSightLevel > 0 && this.grid.golden && !this.grid.golden.found) {
      this._compassTimer += dt;
      const interval = Math.max(2.5, 9 - stats.goldenSightLevel * 1.3);
      if (this._compassTimer >= interval) {
        this._compassTimer = 0;
        const g = this.grid.golden;
        this.emit({ type: 'sonar_ping', x: g.x, y: g.y, hex: 0xfde047, isGolden: true });
      }
    }

    if (this.overdriveTime > 0) {
      this.overdriveTime = Math.max(0, this.overdriveTime - dt);
      if (this.overdriveTime === 0) {
        this.emit({ type: 'overdrive_end' });
      }
    }

    const odSpeed = this.overdriveTime > 0 ? stats.odSpeedMult : 1;
    const odYield = this.overdriveTime > 0 ? stats.odYieldMult : 1;

    // 1. Update main orbs
    for (const b of this.balls) {
      const targetSpeed = (BALL_BASE_SPEED[b.type] || 2.25) * stats.speedMult * odSpeed;
      const curSpd = Math.hypot(b.vx, b.vy) || 1;
      const blend = 1 - Math.exp(-dt * 5);
      const newSpd = curSpd + (targetSpeed - curSpd) * blend;
      b.vx = (b.vx / curSpd) * newSpd;
      b.vy = (b.vy / curSpd) * newSpd;

      b.spin += dt * (b.type === 'cutter' || b.type === 'vortex' ? 16 : 6);
      if (b.hitFlash > 0) b.hitFlash = Math.max(0, b.hitFlash - dt * 7);

      // Vortex orb continuously chews solid blocks within its aura ring!
      if (b.type === 'vortex') {
        b.vortexTick += dt;
        if (b.vortexTick >= 0.36) {
          b.vortexTick = 0;
          const vScalar = odYield * this._getComboMult(stats);
          const vRes = this.grid.erodeAtCell(
            Math.floor(b.x),
            Math.floor(b.y),
            stats.vortexRadius,
            this._toRelDmg(stats.damage) * 0.58 * stats.vortexDpsMult,
            vScalar,
            false,
            stats.veinMult,
            stats.deepBreachMult
          );
          if (vRes.brokenCount > 0) {
            this._bumpCombo(vRes.brokenCount);
            this._awardPixels(this._toBigPixels(vRes.totalPixels, stats.valueMult));
            this._addOverdrive(0.004 * vRes.brokenCount);
            this.emit({
              type: 'vortex_pulse',
              x: b.x,
              y: b.y,
              radius: stats.vortexRadius,
              colorHex: 0x2dd4bf,
            });
            this._handleDiscoveries(vRes.discoveries);
          }
        }
      }

      const moveDist = newSpd * dt;
      const steps = Math.max(1, Math.min(16, Math.ceil(moveDist / 0.055)));
      const subDt = dt / steps;

      for (let s = 0; s < steps; s++) {
        b.x += b.vx * subDt;
        b.y += b.vy * subDt;

        // Smooth radial reflection off the circular play-area rim (with anti-tangent inward nudge)
        const bdx = b.x - WORLD_CX;
        const bdy = b.y - WORLD_CY;
        const maxR = WORLD_RADIUS - b.radius - 0.02;
        const dist2 = bdx * bdx + bdy * bdy;
        if (dist2 > maxR * maxR) {
          const dist = Math.sqrt(dist2) || 1;
          const nx = -bdx / dist;
          const ny = -bdy / dist;
          b.x = WORLD_CX - nx * maxR;
          b.y = WORLD_CY - ny * maxR;
          const dot = b.vx * nx + b.vy * ny;
          if (dot < 0) {
            b.vx -= 2 * dot * nx;
            b.vy -= 2 * dot * ny;
          }
          // Prevent endless shallow wall-skimming along the curved rim
          const spd = Math.hypot(b.vx, b.vy) || 1;
          if ((b.vx * nx + b.vy * ny) / spd < 0.16) {
            b.vx = b.vx * 0.9 + nx * spd * 0.36;
            b.vy = b.vy * 0.9 + ny * spd * 0.36;
          }
        }

        if (this._checkDeflectorBounce(b, stats)) {
          break;
        }

        const hit = this._findSubCellCollision(b);
        if (hit) {
          this._handleBallImpact(b, hit, stats, odYield);
          break;
        }
      }

      b.trail.push({ x: b.x, y: b.y });
      if (b.trail.length > (this.overdriveTime > 0 ? 12 : 7)) {
        b.trail.shift();
      }
    }

    // 2. Update temporary mini-sparks (from Splitter orbs)
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.life -= dt;
      if (sp.life <= 0) {
        this.sparks.splice(i, 1);
        continue;
      }
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      const sdx = sp.x - WORLD_CX;
      const sdy = sp.y - WORLD_CY;
      const sMaxR = WORLD_RADIUS - 0.1;
      if (sdx * sdx + sdy * sdy > sMaxR * sMaxR) {
        const sd = Math.hypot(sdx, sdy) || 1;
        const nx = -sdx / sd;
        const ny = -sdy / sd;
        sp.x = WORLD_CX - nx * sMaxR;
        sp.y = WORLD_CY - ny * sMaxR;
        const dot = sp.vx * nx + sp.vy * ny;
        if (dot < 0) {
          sp.vx -= 2 * dot * nx;
          sp.vy -= 2 * dot * ny;
        }
      }
      const hit = this._findSubCellCollision(sp);
      if (hit) {
        const spScalar = odYield * this._getComboMult(stats);
        const res = this.grid.erodeAtCell(
          hit.cx,
          hit.cy,
          0,
          this._toRelDmg(stats.damage) * 0.85,
          spScalar,
          false,
          stats.veinMult,
          stats.deepBreachMult
        );
        sp.x += hit.nx * (hit.pen + 0.01);
        sp.y += hit.ny * (hit.pen + 0.01);
        const dot = sp.vx * hit.nx + sp.vy * hit.ny;
        if (dot < 0) {
          sp.vx -= 2 * dot * hit.nx;
          sp.vy -= 2 * dot * hit.ny;
        }
        if (res.brokenCount > 0) {
          this._bumpCombo(res.brokenCount);
          this._awardPixels(this._toBigPixels(res.totalPixels, stats.valueMult));
          this.emit({
            type: 'ball_hit',
            ballType: 'splitter',
            x: hit.hitX,
            y: hit.hitY,
            colorHex: res.sampleColor,
            brokenCount: res.brokenCount,
            isCrit: false,
          });
          this._handleDiscoveries(res.discoveries);
        }
      }
    }

    // 3. Tick dissipating Corroder acid
    const acidRes = this.grid.tickAcid(
      dt,
      this._toRelDmg(stats.damage) * 1.2 * stats.acidDpsMult * odYield,
      odYield * this._getComboMult(stats),
      stats.acidSpreadChance,
      stats.veinMult,
      stats.deepBreachMult
    );
    if (acidRes) {
      if (acidRes.brokenCount > 0) this._bumpCombo(acidRes.brokenCount);
      if (acidRes.totalPixels > 0) {
        this._awardPixels(this._toBigPixels(acidRes.totalPixels, stats.valueMult));
        this._addOverdrive(0.0035 * acidRes.brokenCount);
      }
      if (acidRes.samplePos) {
        this.emit({
          type: 'acid_pop',
          x: acidRes.samplePos.x,
          y: acidRes.samplePos.y,
          count: Math.min(6, acidRes.brokenCount * 2),
        });
      }
      this._handleDiscoveries(acidRes.discoveries);
    }

    this._dpsTimer += dt;
    if (this._dpsTimer >= 1.0) {
      const sample = this._dpsAccum.div(this._dpsTimer);
      this.currentDps = this.currentDps.mul(0.65).add(sample.mul(0.35));
      this.storage.data.lastDps = this.currentDps;
      this._dpsAccum = ZERO;
      this._dpsTimer = 0;
    }
  }

  _handleBallImpact(b, hit, stats, odYield) {
    b.hitFlash = 1;
    const isCrit = Math.random() < stats.critChance;
    const critMult = isCrit ? stats.critMult : 1;
    const isEcho = stats.echoChance > 0 && Math.random() < stats.echoChance;
    const valMult = (isCrit ? 1.5 : 1) * odYield * this._getComboMult(stats);
    const baseDmg = this._toRelDmg(stats.damage) * critMult * (isEcho ? 1.65 : 1);

    let res;
    let reflect = true;

    if (b.type === 'bouncer') {
      res = this.grid.erodeAtCell(
        hit.cx, hit.cy, stats.splashRadius * 0.8, baseDmg * 0.95, valMult, false, stats.veinMult, stats.deepBreachMult
      );
    } else if (b.type === 'cutter') {
      const cutFalloff = Math.max(0.6, 1 - (b.drillStep || 0) * 0.12);
      res = this.grid.erodeAtCell(
        hit.cx, hit.cy, stats.splashRadius * 0.35, baseDmg * 1.05 * cutFalloff, valMult, false, stats.veinMult, stats.deepBreachMult
      );
      if (b.pierceLeft > 0 && res.primaryBroken) {
        b.pierceLeft--;
        b.drillStep = (b.drillStep || 0) + 1;
        reflect = false;
      } else {
        b.pierceLeft = stats.cutterPierce;
        b.drillStep = 0;
      }
    } else if (b.type === 'smasher') {
      const smashRad = (0.95 + stats.splashRadius * 0.45) * stats.shockMult;
      res = this.grid.erodeAtCell(
        hit.cx, hit.cy, smashRad, baseDmg * 1.15, valMult, false, stats.veinMult, stats.deepBreachMult
      );
      this.emit({ type: 'shockwave', x: hit.hitX, y: hit.hitY, radius: smashRad * 1.35, colorHex: 0xfbbf24 });
    } else if (b.type === 'arc') {
      res = this.grid.erodeAtCell(
        hit.cx, hit.cy, stats.splashRadius * 0.45, baseDmg * 0.9, valMult, false, stats.veinMult, stats.deepBreachMult
      );
      const visited = new Set([hit.cy * GRID_W + hit.cx]);
      const chainPoints = [{ x: hit.cx + 0.5, y: hit.cy + 0.5 }];
      let cx = hit.cx;
      let cy = hit.cy;
      for (let j = 0; j < stats.arcJumps; j++) {
        const next = this.grid.findNearestSolid(cx, cy, stats.arcRange + stats.splashRadius * 0.5, visited);
        if (!next) break;
        visited.add(next.idx);
        chainPoints.push({ x: next.x + 0.5, y: next.y + 0.5 });
        const arcRes = this.grid.erodeAtCell(
          next.x, next.y, 0, baseDmg * 0.72, valMult, false, stats.veinMult, stats.deepBreachMult
        );
        res.totalPixels += arcRes.totalPixels;
        res.brokenCount += arcRes.brokenCount;
        res.discoveries.push(...arcRes.discoveries);
        cx = next.x;
        cy = next.y;
      }
      if (chainPoints.length > 1) {
        this.emit({ type: 'lightning', points: chainPoints });
      }
    } else if (b.type === 'corroder') {
      // Seed finite-generation acid (gen = 2..4) so it dissolves organic pockets and dissipates!
      const acidGen = 2 + Math.min(2, Math.floor((this.storage.data.upgrades.acidSpread || 0) / 4));
      const acidRad = Math.max(0.75, 0.75 + stats.splashRadius * 0.4);
      res = this.grid.erodeAtCell(
        hit.cx, hit.cy, acidRad, baseDmg * 0.75, valMult, acidGen, stats.veinMult, stats.deepBreachMult
      );
    } else if (b.type === 'laser') {
      // Pierce a straight plasma beam into the wall along the impact direction (clamped >= 0.28x so deep steps never heal!)
      const dirX = -hit.nx;
      const dirY = -hit.ny;
      const len = stats.laserLen;
      res = { totalPixels: 0, brokenCount: 0, primaryBroken: false, sampleColor: 0x38bdf8, discoveries: [] };
      const visited = new Set();
      let endX = hit.hitX;
      let endY = hit.hitY;
      for (let step = 0; step < len; step++) {
        const tx = Math.floor(hit.cx + 0.5 + dirX * step);
        const ty = Math.floor(hit.cy + 0.5 + dirY * step);
        const key = ty * GRID_W + tx;
        if (visited.has(key)) continue;
        visited.add(key);
        endX = tx + 0.5;
        endY = ty + 0.5;
        const beamFalloff = Math.max(0.28, 1.0 - step * 0.065);
        const rCell = this.grid.damageCell(
          tx, ty, baseDmg * beamFalloff, valMult, false, stats.veinMult, stats.deepBreachMult
        );
        if (rCell) {
          res.sampleColor = rCell.colorHex;
          if (rCell.broken) {
            res.brokenCount++;
            res.totalPixels += rCell.pixels;
            if (rCell.relicFound) res.discoveries.push({ type: 'relic', item: rCell.relicFound });
            if (rCell.goldenFound) res.discoveries.push({ type: 'golden', item: rCell.goldenFound });
          }
        }
      }
      this.emit({ type: 'laser_beam', x1: hit.hitX, y1: hit.hitY, x2: endX, y2: endY, colorHex: 0x38bdf8 });
    } else if (b.type === 'drill') {
      // Heavy focused borer: high single-target torque to punch cleanly through tough strata
      const torqueFalloff = Math.max(0.85, 1 - (b.drillStep || 0) * 0.06);
      res = this.grid.erodeAtCell(
        hit.cx, hit.cy, stats.splashRadius * 0.35, baseDmg * 1.65 * torqueFalloff, valMult, false, stats.veinMult, stats.deepBreachMult
      );
      if (b.pierceLeft > 0 && res.primaryBroken) {
        b.pierceLeft--;
        b.drillStep = (b.drillStep || 0) + 1;
        reflect = false;
      } else {
        b.pierceLeft = stats.drillPierce;
        b.drillStep = 0;
      }
    } else if (b.type === 'nova') {
      b.novaHits = (b.novaHits || 0) + 1;
      if (b.novaHits >= stats.novaHitsNeeded) {
        b.novaHits = 0;
        const novaRad = (1.65 + stats.splashRadius * 0.65) * stats.shockMult;
        res = this.grid.erodeAtCell(
          hit.cx, hit.cy, novaRad, baseDmg * stats.novaDmgMult, valMult, false, stats.veinMult, stats.deepBreachMult
        );
        this.emit({ type: 'shockwave', x: hit.hitX, y: hit.hitY, radius: novaRad * 1.4, colorHex: 0xf97316 });
      } else {
        res = this.grid.erodeAtCell(
          hit.cx, hit.cy, stats.splashRadius * 0.35, baseDmg * 0.75, valMult, false, stats.veinMult, stats.deepBreachMult
        );
      }
    } else if (b.type === 'splitter') {
      res = this.grid.erodeAtCell(
        hit.cx, hit.cy, stats.splashRadius * 0.45, baseDmg * 1.05, valMult, false, stats.veinMult, stats.deepBreachMult
      );
      if (res.brokenCount > 0 && this.sparks.length < 64) {
        const count = stats.splitCount;
        for (let k = 0; k < count; k++) {
          const ang = Math.atan2(hit.ny, hit.nx) + (Math.random() - 0.5) * 2.2;
          const spd = 3.4 * stats.speedMult;
          this.sparks.push({
            x: hit.hitX + hit.nx * 0.08,
            y: hit.hitY + hit.ny * 0.08,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            radius: 0.065,
            color: 0xe879f9,
            life: stats.splitLife,
          });
        }
      }
    } else if (b.type === 'vortex') {
      res = this.grid.erodeAtCell(
        hit.cx, hit.cy, Math.max(0.95, stats.vortexRadius * 0.5), baseDmg * 0.95, valMult, false, stats.veinMult, stats.deepBreachMult
      );
    }

    if (reflect) {
      b.x += hit.nx * (hit.pen + 0.004);
      b.y += hit.ny * (hit.pen + 0.004);
      const dot = b.vx * hit.nx + b.vy * hit.ny;
      if (dot < 0) {
        b.vx -= 2 * dot * hit.nx;
        b.vy -= 2 * dot * hit.ny;
      }
      const ang = Math.atan2(b.vy, b.vx) + (Math.random() - 0.5) * 0.18;
      const spd = Math.hypot(b.vx, b.vy);
      b.vx = Math.cos(ang) * spd;
      b.vy = Math.sin(ang) * spd;
    }

    if (res) {
      if (res.brokenCount > 0) this._bumpCombo(res.brokenCount);
      if (res.totalPixels > 0) {
        this._awardPixels(this._toBigPixels(res.totalPixels, stats.valueMult));
        this._addOverdrive(0.0045 * res.brokenCount);
      }
      this.emit({
        type: 'ball_hit',
        ballType: b.type,
        x: hit.hitX,
        y: hit.hitY,
        colorHex: res.sampleColor,
        brokenCount: res.brokenCount,
        isCrit,
      });
      this._handleDiscoveries(res.discoveries);
    }
    this._checkSonar(hit.cx + 0.5, hit.cy + 0.5, stats.sonarRadius);
  }
}
