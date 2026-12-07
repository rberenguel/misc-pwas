/**
 * The Elder Gull — an autonomous master flyer roaming the Gavina archipelago.
 *
 * No menus, no tutorial popups, no fail screens. Spot its long golden ribbon
 * wheeling over the coast, close into its wake, and it peels into a live
 * sequence of real physical maneuvers (ridge soaring, thermal spirals, stoops,
 * arch threading, wave-skims) that teach by example and test your wing craft.
 */

import { getWaveHeight, WIND } from './flight.js';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export const ELDER_TIERS = [
  {
    name: 'The Outcast',
    whisperTitle: 'Matched the Wing',
    whisperLine: 'Follow the curve of the wind, not the weight of your wings.',
    baseSpeed: 23.5,
    maxSpeed: 34,
    syncTime: 11.5,
    palette: null
  },
  {
    name: 'The Thermal Dancer',
    whisperTitle: 'Born of the Updraft',
    whisperLine: 'Why beat the air when the sky itself is rising?',
    baseSpeed: 25.5,
    maxSpeed: 40,
    syncTime: 13.5,
    palette: 1 // Migdia
  },
  {
    name: 'The Falcon’s Lesson',
    whisperTitle: 'Speed Is Pure Grace',
    whisperLine: 'Fold your wingtips back and let gravity speak.',
    baseSpeed: 28,
    maxSpeed: 54,
    syncTime: 14.5,
    palette: 2 // Capvespre
  },
  {
    name: 'The Needle',
    whisperTitle: 'Between Stone and Sea',
    whisperLine: 'A single feather’s tilt separates the cliff from freedom.',
    baseSpeed: 30,
    maxSpeed: 52,
    syncTime: 15.5,
    palette: null
  },
  {
    name: 'The Endless Horizon',
    whisperTitle: 'No Limits',
    whisperLine: 'You have learned what the flock never dared to dream.',
    baseSpeed: 32,
    maxSpeed: 62,
    syncTime: 17.0,
    palette: 3 // Lluna
  }
];

const TIER_STORAGE_KEY = 'gavina_elder_tier_v1';

export class ElderGull {
  constructor() {
    this.tier = this._loadTier();
    this.eventQueue = [];
    this.reset({ x: 0, y: 22, z: 46 });
  }

  _loadTier() {
    try {
      const v = parseInt(localStorage.getItem(TIER_STORAGE_KEY) || '0', 10);
      return Number.isFinite(v) ? clamp(v, 0, ELDER_TIERS.length - 1) : 0;
    } catch (_) {
      return 0;
    }
  }

  _saveTier() {
    try {
      localStorage.setItem(TIER_STORAGE_KEY, String(this.tier));
    } catch (_) {}
  }

  consumeEvents() {
    if (this.eventQueue.length === 0) return [];
    const out = this.eventQueue;
    this.eventQueue = [];
    return out;
  }

  reset(playerPos = { x: 0, y: 22, z: 46 }) {
    this.time = 0;
    this.state = 'wheeling'; // 'wheeling' | 'running' | 'celebrate'
    this.stateTime = 0;

    // Start visibly wheeling just ahead & right of the opening hero arch
    this.anchor = { x: playerPos.x + 14, y: 27, z: playerPos.z - 54 };
    this.wheelAngle = 0.4;
    this.wheelRadius = 26;

    this.pos = { x: this.anchor.x + 26, y: 27, z: this.anchor.z };
    this.yaw = Math.PI * 0.5;
    this.pitch = 0;
    this.roll = 0.35;
    this.speed = 22;

    // Articulation state for 3D rig
    this.tuck = 0;
    this.flare = 0;
    this.flapPhase = 0;
    this.flapping = false;

    // Live chase waypoints & player sync / slipstream state
    this.waypoints = [];
    this.wpIndex = 0;
    this.sync = 0;              // 0..1 chase mastery completion
    this.inWake = false;        // player currently inside slipstream cone
    this.wakeStrength = 0;      // 0..1 aerodynamic draft intensity
    this.distToPlayer = 999;
    this.relocateCooldown = 0;
  }

  _buildRunRoute(player, worldQuery) {
    const t = this.tier;
    const pts = [];
    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);

    // Helper: pick nearest unused world feature roughly ahead
    const findFeature = (list, minDist, maxDist) => {
      if (!list || list.length === 0) return null;
      let best = null;
      let bestScore = Infinity;
      for (const item of list) {
        const dx = item.x - this.pos.x;
        const dz = item.z - this.pos.z;
        const d = Math.hypot(dx, dz);
        if (d < minDist || d > maxDist) continue;
        const dot = (dx * fwdX + dz * fwdZ) / Math.max(1, d);
        const score = d * (1.25 - dot * 0.45);
        if (score < bestScore) {
          bestScore = score;
          best = item;
        }
      }
      return best;
    };

    const arch = findFeature(worldQuery?.arches, 40, 320);
    const thermal = findFeature(worldQuery?.updrafts, 35, 280);
    const ridge = findFeature(worldQuery?.ridges, 45, 300);

    // Build an expressive, physical maneuver sequence matched to current Tier
    if (t === 0) {
      // Tier 0: Graceful coastal carve -> wave-skim -> thread an arch (if nearby)
      if (arch) {
        pts.push({ x: arch.x - arch.nx * 36, y: arch.centerY + 4, z: arch.z - arch.nz * 36, mode: 'glide', speed: 24 });
        pts.push({ x: arch.x + arch.nx * 36, y: arch.centerY + 2, z: arch.z + arch.nz * 36, mode: 'glide', speed: 27 });
      }
      const p1x = this.pos.x + fwdX * 150 - fwdZ * 55;
      const p1z = this.pos.z + fwdZ * 150 + fwdX * 55;
      pts.push({ x: p1x, y: 6.5, z: p1z, mode: 'skim', speed: 27 });
      pts.push({ x: p1x + fwdX * 130 + fwdZ * 45, y: 24, z: p1z + fwdZ * 130 - fwdX * 45, mode: 'glide', speed: 25 });
    } else if (t === 1) {
      // Tier 1: Spiral climb in a thermal or windward cliff ridge -> soaring glide
      if (thermal) {
        const r = Math.min(16, thermal.radius * 0.6);
        pts.push({ x: thermal.x + r, y: 24, z: thermal.z, mode: 'glide', speed: 24 });
        pts.push({ x: thermal.x, y: 42, z: thermal.z + r, mode: 'climb', speed: 23 });
        pts.push({ x: thermal.x - r, y: 60, z: thermal.z, mode: 'climb', speed: 23 });
        pts.push({ x: thermal.x, y: 76, z: thermal.z - r, mode: 'climb', speed: 24 });
        pts.push({ x: thermal.x + fwdX * 140, y: 34, z: thermal.z + fwdZ * 140, mode: 'stoop', speed: 38 });
      } else if (ridge) {
        pts.push({ x: ridge.x + ridge.nx * (ridge.halfThick + 12) - ridge.tx * ridge.halfLen * 0.7, y: 26, z: ridge.z + ridge.nz * (ridge.halfThick + 12) - ridge.tz * ridge.halfLen * 0.7, mode: 'climb', speed: 25 });
        pts.push({ x: ridge.x + ridge.nx * (ridge.halfThick + 12) + ridge.tx * ridge.halfLen * 0.8, y: ridge.topY + 14, z: ridge.z + ridge.nz * (ridge.halfThick + 12) + ridge.tz * ridge.halfLen * 0.8, mode: 'climb', speed: 27 });
      } else {
        pts.push({ x: this.pos.x + fwdX * 120, y: 68, z: this.pos.z + fwdZ * 120, mode: 'climb', speed: 25 });
        pts.push({ x: this.pos.x + fwdX * 260, y: 12, z: this.pos.z + fwdZ * 260, mode: 'stoop', speed: 39 });
      }
    } else if (t === 2) {
      // Tier 2: High climb -> dramatic tucked Stoop down to 5m -> dramatic flare climb!
      const cx = this.pos.x + fwdX * 110;
      const cz = this.pos.z + fwdZ * 110;
      pts.push({ x: cx, y: 82, z: cz, mode: 'climb', speed: 26 });
      pts.push({ x: cx + fwdX * 115 - fwdZ * 35, y: 5.5, z: cz + fwdZ * 115 + fwdX * 35, mode: 'stoop', speed: 52 });
      pts.push({ x: cx + fwdX * 225 - fwdZ * 20, y: 48, z: cz + fwdZ * 225 + fwdX * 20, mode: 'flare', speed: 32 });
    } else if (t === 3) {
      // Tier 3: Tight low-level arch thread & rapid wave-skimming slalom
      if (arch) {
        pts.push({ x: arch.x - arch.nx * 44, y: arch.centerY + 2, z: arch.z - arch.nz * 44, mode: 'stoop', speed: 42 });
        pts.push({ x: arch.x + arch.nx * 44, y: Math.max(6, arch.centerY - 3), z: arch.z + arch.nz * 44, mode: 'skim', speed: 44 });
      }
      const sx = this.pos.x + fwdX * 180;
      const sz = this.pos.z + fwdZ * 180;
      pts.push({ x: sx - fwdZ * 75, y: 5.5, z: sz + fwdX * 75, mode: 'skim', speed: 40 });
      pts.push({ x: sx + fwdX * 110 + fwdZ * 65, y: 28, z: sz + fwdZ * 110 - fwdX * 65, mode: 'glide', speed: 36 });
    } else {
      // Tier 4+: Above-the-clouds climb -> thunderous stoop through cloud deck -> arch/skim
      const hx = this.pos.x + fwdX * 130;
      const hz = this.pos.z + fwdZ * 130;
      pts.push({ x: hx, y: 118, z: hz, mode: 'climb', speed: 29 });
      pts.push({ x: hx + fwdX * 135, y: 7.0, z: hz + fwdZ * 135, mode: 'stoop', speed: 60 });
      if (arch) {
        pts.push({ x: arch.x - arch.nx * 32, y: arch.centerY, z: arch.z - arch.nz * 32, mode: 'glide', speed: 44 });
        pts.push({ x: arch.x + arch.nx * 48, y: arch.centerY + 18, z: arch.z + arch.nz * 48, mode: 'flare', speed: 36 });
      } else {
        pts.push({ x: hx + fwdX * 260, y: 58, z: hz + fwdZ * 260, mode: 'flare', speed: 35 });
      }
    }

    this.waypoints = pts;
    this.wpIndex = 0;
  }

  _relocateAhead(player, worldQuery) {
    const fwdX = -Math.sin(player.yaw);
    const fwdZ = -Math.cos(player.yaw);
    // Prefer a nearby arch or thermal ahead of the player so the Elder feels rooted in the coast
    let ax = player.pos.x + fwdX * 135 + (Math.random() - 0.5) * 60;
    let az = player.pos.z + fwdZ * 135 + (Math.random() - 0.5) * 60;
    let ay = Math.max(22, Math.min(52, player.pos.y + 8));

    if (worldQuery?.arches) {
      for (const a of worldQuery.arches) {
        const dx = a.x - player.pos.x;
        const dz = a.z - player.pos.z;
        const d = Math.hypot(dx, dz);
        if (d > 85 && d < 240 && (dx * fwdX + dz * fwdZ) > 0) {
          ax = a.x;
          az = a.z;
          ay = a.centerY + 12;
          break;
        }
      }
    }

    this.anchor = { x: ax, y: ay, z: az };
    this.pos.x = ax + this.wheelRadius;
    this.pos.y = ay;
    this.pos.z = az;
    this.wheelAngle = 0;
    this.state = 'wheeling';
    this.stateTime = 0;
    this.sync = 0;
    this.relocateCooldown = 6.0;
    this.eventQueue.push({ type: 'elder_relocated' });
  }

  update(dt, player, worldQuery) {
    this.time += dt;
    this.stateTime += dt;
    this.relocateCooldown = Math.max(0, this.relocateCooldown - dt);

    const tierCfg = ELDER_TIERS[this.tier];
    const dxP = player.pos.x - this.pos.x;
    const dyP = player.pos.y - this.pos.y;
    const dzP = player.pos.z - this.pos.z;
    this.distToPlayer = Math.hypot(dxP, dyP, dzP);

    // --- Slipstream Draft Detection (Aerodynamic wake directly behind Elder's wings!) ---
    const efX = -Math.sin(this.yaw);
    const efZ = -Math.cos(this.yaw);
    // Vector from Elder to Player
    const alongBack = -(dxP * efX + dzP * efZ); // positive when player is behind Elder
    const lateral = Math.abs(dxP * (-efZ) + dzP * efX);
    const vertGap = Math.abs(dyP);

    const inCone = !player.inWater && alongBack > 4.0 && alongBack < 30.0 && lateral < 11.5 && vertGap < 8.5;
    const wakeTarget = inCone
      ? clamp(1 - lateral / 11.5, 0, 1) * clamp(1 - Math.abs(alongBack - 13) / 17, 0.2, 1)
      : 0;
    this.wakeStrength += (wakeTarget - this.wakeStrength) * (1 - Math.exp(-7.0 * dt));
    this.inWake = this.wakeStrength > 0.14;

    // --- State Machine ---
    let targetPos = null;
    let desiredSpeed = tierCfg.baseSpeed;
    let desiredTuck = 0;
    let desiredFlare = 0;

    if (this.state === 'wheeling') {
      // Relocate gracefully ahead if the player wandered far away
      if (this.distToPlayer > 360 && this.relocateCooldown <= 0) {
        this._relocateAhead(player, worldQuery);
      }

      // Lazy, majestic coastal circling around anchor landmark
      this.wheelAngle += (tierCfg.baseSpeed * 0.78 / this.wheelRadius) * dt;
      targetPos = {
        x: this.anchor.x + Math.cos(this.wheelAngle) * this.wheelRadius,
        y: this.anchor.y + Math.sin(this.time * 0.7) * 3.0,
        z: this.anchor.z + Math.sin(this.wheelAngle) * this.wheelRadius
      };
      desiredSpeed = 20.5;

      // Player approaches close -> Elder cries out & peels into a live run!
      if (!player.inWater && this.distToPlayer < 38 && this.stateTime > 1.8) {
        this.state = 'running';
        this.stateTime = 0;
        this.sync = 0.08;
        this._buildRunRoute(player, worldQuery);
        this.eventQueue.push({ type: 'elder_engage', tier: this.tier, name: tierCfg.name });
      }
    } else if (this.state === 'running') {
      if (this.wpIndex >= this.waypoints.length) {
        this._buildRunRoute(player, worldQuery);
      }
      const wp = this.waypoints[this.wpIndex];
      targetPos = wp;

      // Rubber-band gently so the Elder stays thrilling and readable — fast enough to demand
      // real soaring/stooping, without vanishing unfairly if you miss one beat
      const catchupBias = clamp((42 - this.distToPlayer) / 36, -0.22, 0.25);
      desiredSpeed = clamp(wp.speed * (1 + catchupBias * 0.45), 19, tierCfg.maxSpeed);

      if (wp.mode === 'stoop') desiredTuck = 0.92;
      if (wp.mode === 'flare') desiredFlare = 0.8;

      const distWp = Math.hypot(wp.x - this.pos.x, wp.y - this.pos.y, wp.z - this.pos.z);
      if (distWp < 22) {
        this.wpIndex++;
      }

      // Build mastery Sync while staying in the Elder's line (bonus speed in tight slipstream!)
      if (!player.inWater && this.distToPlayer < 52) {
        const rate = (this.inWake ? 1.55 : 0.92) / tierCfg.syncTime;
        this.sync = clamp(this.sync + rate * dt, 0, 1);
      } else {
        this.sync = Math.max(0, this.sync - dt * 0.09);
      }

      // Completed the run!
      if (this.sync >= 1.0) {
        this.state = 'celebrate';
        this.stateTime = 0;
        const completed = ELDER_TIERS[this.tier];
        this.eventQueue.push({
          type: 'elder_complete',
          tier: this.tier,
          tierInfo: completed
        });
        if (this.tier < ELDER_TIERS.length - 1) {
          this.tier++;
          this._saveTier();
        }
      } else if (this.distToPlayer > 175 || (player.inWater && this.distToPlayer > 95)) {
        // Player fell far behind -> settle calmly back into wheeling ahead (no Fail screen!)
        this.anchor = {
          x: this.pos.x,
          y: clamp(this.pos.y, 24, 52),
          z: this.pos.z
        };
        this.state = 'wheeling';
        this.stateTime = 0;
        this.sync = 0;
      }
    } else if (this.state === 'celebrate') {
      // Joyful upward spiral flare before peeling ahead for the next tier
      this.wheelAngle += 1.45 * dt;
      targetPos = {
        x: player.pos.x + Math.cos(this.wheelAngle) * 32,
        y: Math.min(130, player.pos.y + 18 + this.stateTime * 5),
        z: player.pos.z + Math.sin(this.wheelAngle) * 32
      };
      desiredSpeed = 28;
      desiredFlare = 0.35;
      if (this.stateTime > 4.2) {
        this._relocateAhead(player, worldQuery);
      }
    }

    // --- Smooth Bird-Like Steering Toward Target ---
    if (targetPos) {
      const tx = targetPos.x - this.pos.x;
      const ty = targetPos.y - this.pos.y;
      const tz = targetPos.z - this.pos.z;
      const horiz = Math.max(0.01, Math.hypot(tx, tz));

      const desiredYaw = Math.atan2(-tx, -tz);
      const yawDiff = wrapAngle(desiredYaw - this.yaw);
      const maxTurn = this.state === 'running' ? 1.85 : 1.15;
      const yawStep = clamp(yawDiff * 2.2, -maxTurn, maxTurn);
      this.yaw = wrapAngle(this.yaw + yawStep * dt);

      const desiredPitch = clamp(Math.atan2(ty, horiz), -0.92, 0.72);
      this.pitch += (desiredPitch - this.pitch) * (1 - Math.exp(-3.8 * dt));

      const desiredRoll = clamp(yawDiff * 1.15, -1.05, 1.05);
      this.roll += (desiredRoll - this.roll) * (1 - Math.exp(-5.0 * dt));
    }

    this.speed += (desiredSpeed - this.speed) * (1 - Math.exp(-2.4 * dt));
    this.tuck += (desiredTuck - this.tuck) * (1 - Math.exp(-5.0 * dt));
    this.flare += (desiredFlare - this.flare) * (1 - Math.exp(-5.0 * dt));

    // Integrate Elder flight path (keep safely above ocean swells)
    const cosP = Math.cos(this.pitch);
    const fx = -Math.sin(this.yaw) * cosP;
    const fy = Math.sin(this.pitch);
    const fz = -Math.cos(this.yaw) * cosP;

    this.pos.x += (fx * this.speed + WIND.x * 0.2) * dt;
    this.pos.y += fy * this.speed * dt;
    this.pos.z += (fz * this.speed + WIND.z * 0.2) * dt;

    const waveH = getWaveHeight(this.pos.x, this.pos.z, this.time);
    if (this.pos.y < waveH + 3.8) {
      this.pos.y = waveH + 3.8;
      if (this.pitch < 0) this.pitch *= 0.6;
    }

    // Authentic intermittent wingbeat cadence (flaps while climbing/accelerating, glides while stooping/soaring)
    const needsFlap = (this.pitch > 0.14 || this.speed < 23) && this.tuck < 0.25;
    this.flapping = needsFlap;
    if (needsFlap) {
      this.flapPhase += dt * 7.8;
    } else {
      // Smoothly return wings to level soar
      const nearestZero = Math.round(this.flapPhase / (Math.PI * 2)) * Math.PI * 2;
      this.flapPhase += (nearestZero - this.flapPhase) * (1 - Math.exp(-6.0 * dt));
    }
  }
}
