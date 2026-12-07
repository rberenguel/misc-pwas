/**
 * Realistic-within-reason aerodynamic gull flight model for Gavina.
 *
 * Core principles:
 * - True energy conservation (altitude <-> airspeed) and v^2 aerodynamic lift:
 *   in calm dead air you genuinely glide downward (~10:1) and must work for height.
 * - Flapping delivers unmistakable thrust + climb lift, while sustained heavy
 *   flapping builds diegetic wing fatigue that recovers quickly when gliding/soaring.
 * - Prevailing coastal wind creates windward ridge lift along cliff walls,
 *   turbulent leeward sink, wave-slope ground-effect lift, and thermal columns.
 * - Water takeoff requires 2-3 rhythmic strokes to build liftoff airspeed.
 */

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Smooth deadzone + gentle power curve so tiny natural thumb offsets stay rock-steady
 * while deliberate tilts carve smooth, graceful arcs.
 */
function shapedAxis(val, deadzone, maxVal, power = 1.45) {
  const abs = Math.abs(val);
  if (abs <= deadzone) return 0;
  const norm = clamp((abs - deadzone) / Math.max(0.01, maxVal - deadzone), 0, 1);
  return Math.sign(val) * Math.pow(norm, power);
}

/**
 * Exact wave surface height shared with scene.js ocean vertex shader.
 */
export function getWaveHeight(x, z, t) {
  return (
    Math.sin(x * 0.032 + z * 0.018 + t * 0.85) * 1.15 +
    Math.sin(x * -0.021 + z * 0.041 + t * 1.15) * 0.65 +
    Math.sin((x + z) * 0.068 - t * 1.55) * 0.25
  );
}

/**
 * Analytical ocean surface slope (dH/dx, dH/dz) for wave-slope soaring.
 */
export function getWaveSlope(x, z, t) {
  const c1 = Math.cos(x * 0.032 + z * 0.018 + t * 0.85) * 1.15;
  const c2 = Math.cos(x * -0.021 + z * 0.041 + t * 1.15) * 0.65;
  const c3 = Math.cos((x + z) * 0.068 - t * 1.55) * 0.25;
  return {
    dx: c1 * 0.032 - c2 * 0.021 + c3 * 0.068,
    dz: c1 * 0.018 + c2 * 0.041 + c3 * 0.068
  };
}

// Steady coastal breeze blowing toward (-X, -Z) (from SE toward NW)
export const WIND = {
  x: -4.2,
  z: -2.8,
  speed: Math.hypot(-4.2, -2.8),
  dirX: -4.2 / Math.hypot(-4.2, -2.8),
  dirZ: -2.8 / Math.hypot(-4.2, -2.8)
};

export const BREAKTHROUGHS = [
  {
    id: 'wingbeat',
    title: 'First Wingbeat',
    line: 'A seagull is an unlimited idea of freedom.',
    palette: null
  },
  {
    id: 'skim',
    title: 'Skim the Swells',
    line: 'Inches above the salt spray, the wave face carries your wings.',
    palette: 1 // Migdia
  },
  {
    id: 'updraft',
    title: 'Caught the Updraft',
    line: 'Rest your wings; let the cliff wind do the climbing.',
    palette: null
  },
  {
    id: 'stoop',
    title: 'The Stoop',
    line: 'Fold the wingtips in, and speed becomes stillness.',
    palette: 2 // Capvespre
  },
  {
    id: 'arch',
    title: 'Thread the Needle',
    line: 'Not a feather out of place between stone and sea.',
    palette: null
  },
  {
    id: 'clouds',
    title: 'Above the Deck',
    line: 'The higher a gull flies, the farther it sees.',
    palette: 3 // Lluna
  },
  {
    id: 'flock',
    title: 'The Flock Follows',
    line: 'Five shadows peel off the cliff to ride your wake.',
    palette: null
  },
  {
    id: 'perch',
    title: 'High Perch',
    line: 'Even the restless wind pauses on the stone.',
    palette: null
  },
  {
    id: 'fish',
    title: 'Silver Catch',
    line: 'A flash of silver plucked cleanly from the swell.',
    palette: null
  },
  {
    id: 'bell',
    title: 'The Iron Bell',
    line: 'Brass over salt water—a wingtip close enough to ring it.',
    palette: null
  },
  {
    id: 'whale',
    title: 'Deep Leviathan',
    line: 'A giant breathes below, and the sea itself lifts your wings.',
    palette: null
  },
  {
    id: 'cloud_spire',
    title: 'Crown of the Sky',
    line: 'Above the cloud deck, on the highest needle of the coast.',
    palette: null
  },
  {
    id: 'barrel_roll',
    title: 'The Snap Roll',
    line: 'A twist of one wingtip, and the sky turns beneath you.',
    palette: null
  }
];

const STORAGE_KEY = 'gavina_breakthroughs_v1';

export class FlightEngine {
  constructor() {
    this.time = 0;
    this.unlocked = this._loadUnlocked();
    this.eventQueue = [];
    this.reset();
  }

  _loadUnlocked() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      return new Set(Array.isArray(raw) ? raw : []);
    } catch (_) {
      return new Set();
    }
  }

  _saveUnlocked() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify([...this.unlocked]));
    } catch (_) {}
  }

  _unlock(id) {
    if (this.unlocked.has(id)) return;
    this.unlocked.add(id);
    this._saveUnlocked();
    const bt = BREAKTHROUGHS.find((b) => b.id === id);
    if (bt) {
      this.eventQueue.push({ type: 'breakthrough', breakthrough: bt });
    }
  }

  consumeEvents() {
    if (this.eventQueue.length === 0) return [];
    const out = this.eventQueue;
    this.eventQueue = [];
    return out;
  }

  reset() {
    // Launch smoothly at coastal glide height facing the hero sea arch (-Z)
    this.pos = { x: 0, y: 20, z: 46 };
    this.yaw = 0;
    this.pitch = -0.05;
    this.roll = 0;
    this.visualRoll = 0;
    this.barrelRollDir = 0;
    this.barrelRollT = 0;
    this.barrelRollDuration = 0.72;
    this.barrelOffsetX = 0;
    this.barrelOffsetY = 0;

    // 3D ground velocity vector & derived airspeed
    this.vx = 0;
    this.vy = -0.8;
    this.vz = -18.5;
    this.speed = 18.5;
    this.airspeed = 18.5;

    // Wing articulation & physical effort
    this.wingL = 0;
    this.wingR = 0;
    this.wingVelL = 0;
    this.wingVelR = 0;
    this.retractL = 0;
    this.retractR = 0;
    this.tuck = 0;
    this.flare = 0;
    this.flapActivity = 0;
    this.flapTimer = 0;
    this.flapDuration = 0.46;
    this.flapStrength = 0;
    this.flapHeave = 0;      // subtle camera vertical pulse per stroke
    this.waterSprayTimer = 0;
    this.energy = 1.0;       // 1.0 = fresh wings, 0.0 = winded (recovers fast while soaring!)
    this.stallAmount = 0;    // 0..1 aerodynamic stall warning feel

    // Environmental & flow telemetry
    this.waveY = 0;
    this.altAboveWave = 22;
    this.inWater = false;
    this.waterTime = 0;
    this.perched = false;
    this.perchTarget = null;
    this.nearbyPerch = null;
    this.perchTime = 0;
    this.perchCooldown = 0;
    this.skimming = false;
    this.skimStreak = 0;
    this.nextSkimMilestone = 3.0;
    this.inUpdraft = false;
    this.draftStrength = 0;
    this.updraftNoFlapClimb = 0;
    this.nextUpdraftMilestone = 16;
    this.nearCliff = false;
    this.aboveClouds = false;
    this.wasAboveClouds = false;

    // Stoop -> flare tracking
    this.peakDiveSpeed = 0;
    this.diveWindowTimer = 0;

    // Diegetic flow (0..1) and companion flock count (0..5)
    this.flow = 0.06;
    this.flockCount = 0;
    this.flapCount = 0;
    this.archesThreaded = 0;
    this.fishCaught = 0;
    this.lastArchIds = new Map();
    this.lastBellIds = new Map();
    this.lastStreamerIds = new Map();
    this.bumpCooldown = 0;
  }

  /**
   * Step true lift/drag/wind/effort aerodynamics.
   * worldQuery provides: { obstacles, arches, updrafts, ridges }
   * slipstream (optional): { active: bool, strength: 0..1 } from the Elder's wake
   */
  update(dt, input, worldQuery, slipstream = null) {
    this.time += dt;
    this.bumpCooldown = Math.max(0, this.bumpCooldown - dt);
    this.perchCooldown = Math.max(0, this.perchCooldown - dt);
    this.flapHeave *= Math.exp(-9.0 * dt);

    input.update(dt, this.pitch);

    const flapImpulse = input.consumeFlap();
    const strokeSound = input.consumeStrokeSound ? input.consumeStrokeSound() : 0;
    const sideKick = input.consumeSideKick();
    const rollCmd = input.consumeRoll ? input.consumeRoll() : 0;

    this.wingL = input.left;
    this.wingR = input.right;
    this.wingVelL = input.velL || 0;
    this.wingVelR = input.velR || 0;
    this.retractL = input.retractL || 0;
    this.retractR = input.retractR || 0;
    this.tuck = input.tuck;
    this.flare = input.flare;

    // Continuous downstroke power from thumb sweeps (0..1.35)
    const continuousDown = ((input.downPowerL || 0) + (input.downPowerR || 0)) * 0.5;
    const kbActivity = this.flapTimer > 0 ? 1 : 0;
    this.flapActivity = Math.max(input.flapActivity || 0, kbActivity);

    this.waveY = getWaveHeight(this.pos.x, this.pos.z, this.time);

    // --- Perched on a Lighthouse, Spire, or Boat Mast! ---
    if (this.perched && this.perchTarget) {
      this.perchTime += dt;
      const p = this.perchTarget;
      // Track moving perches (e.g. rocking trawler mast)
      if (p.getPos) {
        const live = p.getPos(this.time);
        this.pos.x = live.x;
        this.pos.y = live.y;
        this.pos.z = live.z;
      } else {
        this.pos.x = p.x;
        this.pos.y = p.y;
        this.pos.z = p.z;
      }

      // Gently turn on the perch with L/R thumbs to pick launch heading
      const wingDiff = shapedAxis(this.wingR - this.wingL, 0.16, 1.8, 1.35);
      this.yaw += wingDiff * 1.15 * dt;
      this.pitch += (0.04 - this.pitch) * (1 - Math.exp(-6.0 * dt));
      this.roll += (0 - this.roll) * (1 - Math.exp(-6.0 * dt));
      this.speed = 0;
      this.airspeed = WIND.speed;
      this.vy = 0;
      this.altAboveWave = Math.max(0, this.pos.y - this.waveY);
      this.stallAmount = 0;
      this.skimming = false;
      this.inUpdraft = false;
      // Wings recover rapidly to 100% while perched!
      this.energy = clamp(this.energy + dt * 0.55, 0, 1);

      const fwdX = -Math.sin(this.yaw);
      const fwdZ = -Math.cos(this.yaw);

      // Launch option 1: Flap (touch downstroke OR Space) cleanly off the perch!
      if (flapImpulse > 0 || (this.perchTime > 0.25 && continuousDown > 0.32)) {
        const pwr = Math.max(0.88, flapImpulse, continuousDown);
        this.perched = false;
        this.perchTarget = null;
        this.perchCooldown = 1.6;
        this.pos.x += fwdX * 2.2;
        this.pos.y += 1.3;
        this.pos.z += fwdZ * 2.2;
        this.speed = 21.5;
        this.airspeed = 21.5;
        this.pitch = 0.18;
        this.vy = 6.5;
        if (flapImpulse > 0) {
          this.flapTimer = this.flapDuration;
          this.flapStrength = pwr;
        }
        this.flapHeave = 0.25;
        this.eventQueue.push({ type: 'flap', strength: pwr, fatigue: 0 });
        this.eventQueue.push({ type: 'perch_launch', mode: 'flap' });
        return;
      }

      // Launch option 2: Pull both thumbs low (tuck) to tip off the ledge into a dive-launch!
      if (this.perchTime > 0.35 && this.tuck > 0.45) {
        this.perched = false;
        this.perchTarget = null;
        this.perchCooldown = 1.6;
        this.pos.x += fwdX * 3.0;
        this.pos.y += 0.4;
        this.pos.z += fwdZ * 3.0;
        this.speed = 26.0;
        this.airspeed = 26.0;
        this.pitch = -0.58;
        this.vy = -5.5;
        this.eventQueue.push({ type: 'perch_launch', mode: 'dive' });
        return;
      }
      return;
    }

    // --- Handle Wingbeats (Desktop Space Discrete + Touch Continuous Downstroke) ---
    // Fresh wings give full crisp power; tired wings still keep >= 52% power so you're never stranded
    const freshness = 0.52 + 0.48 * Math.sqrt(this.energy);

    if (flapImpulse > 0) {
      const effectivePower = flapImpulse * freshness;
      this.flapDuration = 0.42 + (1 - this.energy) * 0.1;
      this.flapTimer = this.flapDuration;
      this.flapStrength = effectivePower;
      this.flapHeave = 0.28 * effectivePower;
      this.flapCount++;
      this.updraftNoFlapClimb = 0;
      this.energy = clamp(this.energy - 0.10 * clamp(flapImpulse, 0.4, 1.2), 0, 1);

      this.eventQueue.push({
        type: 'flap',
        strength: effectivePower,
        fatigue: 1 - this.energy
      });
      if (this.flapCount === 1) this._unlock('wingbeat');

      if (this.inWater) {
        const fwdX = -Math.sin(this.yaw);
        const fwdZ = -Math.cos(this.yaw);
        this.speed = Math.min(18, this.speed + 7.4 * effectivePower);
        this.vx = fwdX * this.speed;
        this.vz = fwdZ * this.speed;
        this.eventQueue.push({ type: 'water_stroke', x: this.pos.x, y: this.waveY, z: this.pos.z });
      }
    }

    // Continuous touch downstroke audio, effort drain & camera heave!
    if (continuousDown > 0.08) {
      this.updraftNoFlapClimb = 0;
      this.energy = clamp(this.energy - continuousDown * 0.28 * dt, 0, 1);
      this.flapHeave = Math.max(this.flapHeave, continuousDown * freshness * 0.22);
    }
    if (strokeSound > 0) {
      this.flapCount++;
      this.eventQueue.push({
        type: 'flap',
        strength: strokeSound * freshness,
        fatigue: 1 - this.energy
      });
      if (this.flapCount === 1) this._unlock('wingbeat');
    }

    if (this.flapTimer > 0) {
      this.flapTimer = Math.max(0, this.flapTimer - dt);
    }

    // --- Bobbing / Taxiing on Ocean Swells (Reliable Takeoff at Any Rhythm!) ---
    if (this.inWater) {
      this.waterTime += dt;
      this.waterSprayTimer = Math.max(0, this.waterSprayTimer - dt);

      const wingDiff = shapedAxis(this.wingR - this.wingL, 0.16, 1.8, 1.35);
      this.yaw += (wingDiff * 0.95 - sideKick * 0.55) * dt;

      // Continuous downstroke pushes strongly across the swells!
      if (continuousDown > 0.08) {
        this.speed = Math.min(18, this.speed + continuousDown * freshness * 19.5 * dt);
        if (this.waterSprayTimer <= 0 && continuousDown > 0.28) {
          this.waterSprayTimer = 0.22;
          this.eventQueue.push({ type: 'water_stroke', x: this.pos.x, y: this.waveY, z: this.pos.z });
        }
      }

      // Gentle water drag so momentum carries smoothly across upstrokes between wingbeats!
      this.speed += (1.6 - this.speed) * (1 - Math.exp(-0.52 * dt));

      // Liftoff cleanly once run speed builds (~2 comfortable strokes!)
      if (this.speed >= 10.6) {
        this.inWater = false;
        this.waterTime = 0;
        this.pos.y = this.waveY + 1.55;
        this.speed = Math.max(16.8, this.speed + 5.2);
        this.airspeed = this.speed;
        this.pitch = 0.22;
        this.vy = 7.4;
        this.eventQueue.push({ type: 'takeoff' });
        return;
      }

      const fwdX = -Math.sin(this.yaw);
      const fwdZ = -Math.cos(this.yaw);
      this.vx = fwdX * this.speed;
      this.vz = fwdZ * this.speed;
      this.pos.x += this.vx * dt;
      this.pos.z += this.vz * dt;
      this.waveY = getWaveHeight(this.pos.x, this.pos.z, this.time);
      this.pos.y = this.waveY + 0.32 + Math.sin(this.time * 3.4) * 0.08;
      this.pitch += (0.14 - this.pitch) * (1 - Math.exp(-4.0 * dt));
      this.roll += (wingDiff * 0.16 - this.roll) * (1 - Math.exp(-5.0 * dt));

      if (continuousDown < 0.08) {
        this.energy = clamp(this.energy + dt * 0.34, 0, 1);
      }
      this.flow = Math.max(0, this.flow - dt * 0.22);
      this.skimming = false;
      this.skimStreak = 0;
      this.altAboveWave = 0;
      this.stallAmount = 0;
      this.airspeed = this.speed;
      this.flockCount = Math.floor(this.flow * 5.2);
      return;
    }

    // --- 1. Roll, Differential Wing Retraction & Weighted Coordinated Carve ---
    // Deadzone + smooth curve prevents jitter from natural thumb height differences!
    const shapedDiff = shapedAxis(this.wingR - this.wingL, 0.15, 1.75, 1.45);
    const shapedRetractDiff = shapedAxis(this.retractL - this.retractR, 0.12, 1.0, 1.3);
    const flapStabilize = 1 - 0.38 * this.flapActivity;
    const tuckSteerDamp = 1 - 0.25 * this.tuck;
    const maxRoll = 0.96; // ~55 deg graceful deep carve (weighted, never twitchy)
    const rollTarget = clamp((shapedDiff * 0.88 + shapedRetractDiff * 0.65) * flapStabilize * tuckSteerDamp, -maxRoll, maxRoll);
    this.roll += (rollTarget - this.roll) * (1 - Math.exp(-4.2 * dt));

    const turnAuthority = clamp(this.airspeed / 22, 0.45, 1.28);
    const yawRate = Math.sin(this.roll) * 1.05 * turnAuthority - sideKick * 0.55;
    this.yaw += yawRate * dt;

    // --- 1b. Acrobatic 360° Barrel Roll ---
    if (rollCmd !== 0 && this.barrelRollDir === 0 && this.airspeed > 15.5 && this.altAboveWave > 4.2) {
      this.barrelRollDir = rollCmd;
      this.barrelRollT = 0;
      this.speed = Math.min(76, this.speed + 3.2);
      this.flow = clamp(this.flow + 0.24, 0, 1);
      this.eventQueue.push({ type: 'barrel_roll_start', dir: rollCmd });
    }

    if (this.barrelRollDir !== 0) {
      this.barrelRollT += dt / this.barrelRollDuration;
      if (this.barrelRollT >= 1.0) {
        const doneDir = this.barrelRollDir;
        this.barrelRollDir = 0;
        this.barrelRollT = 0;
        this.barrelOffsetX = 0;
        this.barrelOffsetY = 0;
        this.visualRoll = this.roll;
        this.eventQueue.push({ type: 'barrel_roll_done', dir: doneDir });
        this._unlock('barrel_roll');
      } else {
        // Smooth ease-in-out full 360° rotation + subtle corkscrew helical arc!
        const u = this.barrelRollT;
        const ease = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
        const angle = ease * Math.PI * 2;
        this.visualRoll = this.roll + this.barrelRollDir * angle;
        const corkscrewR = 0.85 * Math.sin(u * Math.PI);
        this.barrelOffsetX = -this.barrelRollDir * Math.sin(angle) * corkscrewR;
        this.barrelOffsetY = (1 - Math.cos(angle)) * corkscrewR * 0.55;
      }
    } else {
      this.visualRoll = this.roll;
      this.barrelOffsetX = 0;
      this.barrelOffsetY = 0;
    }

    // --- 2. Pitch Control (Decoupled During Flapping + Weighted Inertia) ---
    const avgWing = shapedAxis((this.wingL + this.wingR) * 0.5, 0.12, 1.0, 1.3);
    const steadyWeight = clamp(1 - this.flapActivity * 1.2, 0, 1);

    // While flapping: hold clean positive climbing/cruising attitude regardless of thumb Y!
    // While holding steady: smooth weighted pitch trim, flare, & dive-tuck.
    let pitchTarget = -0.055 * steadyWeight + this.flapActivity * 0.13;
    pitchTarget += avgWing * 0.28 * steadyWeight;
    pitchTarget -= this.tuck * 0.88;

    const flareAuthority = clamp((this.airspeed - 11) / 22, 0.15, 1.15);
    // If flaring right above a perch summit, keep pitch gentle so you settle onto it instead of rocketing over it!
    const perchBrake = this.nearbyPerch && this.nearbyPerch.horiz < this.nearbyPerch.radius + 12 && this.flare > 0.12;
    pitchTarget += this.flare * (perchBrake ? 0.12 : 0.68) * flareAuthority;

    pitchTarget -= Math.abs(Math.sin(this.roll)) * 0.11 * steadyWeight;

    // Active wingbeats lift the nose gently into the climb
    if (this.flapTimer > 0) {
      const u = 1 - this.flapTimer / this.flapDuration;
      pitchTarget += Math.sin(u * Math.PI) * 0.14 * this.flapStrength;
    }
    if (continuousDown > 0.1) {
      pitchTarget += continuousDown * freshness * 0.1;
    }

    // True aerodynamic stall below ~15 m/s airspeed (less nose-drop while actively flapping out of stall!)
    const STALL_SPEED = 15.0;
    const stallTarget = clamp((STALL_SPEED - this.airspeed) / 6.0, 0, 1);
    this.stallAmount += (stallTarget - this.stallAmount) * (1 - Math.exp(-5.0 * dt));

    if (this.stallAmount > 0.05 && this.flapActivity < 0.35) {
      pitchTarget = Math.min(pitchTarget, 0.04 - this.stallAmount * 0.56);
    }

    pitchTarget = clamp(pitchTarget, -1.12, 0.82);
    const pitchRate = this.flare > 0.35 ? 4.2 : 3.2;
    this.pitch += (pitchTarget - this.pitch) * (1 - Math.exp(-pitchRate * dt));

    // --- 3. True Airspeed, Lift (v^2), Drag & Continuous/Discrete Wingbeat Power ---
    const GRAVITY = 15.8;
    const avgRetract = (this.retractL + this.retractR) * 0.5;
    const foldAmount = Math.max(this.tuck, avgRetract);
    const wingSpread = 1 - 0.78 * foldAmount;
    const altAboveWave = Math.max(0, this.pos.y - this.waveY);
    const groundEffect = clamp(1 - altAboveWave / 5.4, 0, 1);

    const cosP = Math.cos(this.pitch);
    const sinP = Math.sin(this.pitch);
    const fx = -Math.sin(this.yaw) * cosP;
    const fy = sinP;
    const fz = -Math.cos(this.yaw) * cosP;

    const headwind = -(fx * WIND.x + fz * WIND.z);
    const targetAirspeed = Math.max(5.5, this.speed + headwind * 0.42);
    this.airspeed += (targetAirspeed - this.airspeed) * (1 - Math.exp(-6.0 * dt));

    const cdParasitic = 0.022 * (0.11 + 0.89 * wingSpread) + this.flare * 0.044;
    const parasiticDrag = cdParasitic * this.airspeed * this.airspeed * 0.165;

    const bankLoad = 1 / Math.max(0.42, Math.cos(this.roll));
    const inducedDrag = (1 - 0.55 * groundEffect) * (2.1 * bankLoad) / Math.max(7, this.airspeed * 0.45);

    const gravityAlongPath = -GRAVITY * Math.sin(this.pitch);

    // Combined Wingbeat Thrust & Climb Lift (both desktop Space & continuous touch downstroke!)
    const thrustEff = clamp(1.28 - (this.airspeed - 12) / 16, 0.14, 1.38);
    const liftEff = clamp(1.28 - (this.airspeed - 12) / 30, 0.28, 1.38);

    let flapThrust = 0;
    let flapLift = 0;
    if (this.flapTimer > 0) {
      const u = 1 - this.flapTimer / this.flapDuration;
      const env = u < 0.62 ? Math.sin((u / 0.62) * Math.PI) : 0;
      flapThrust += env * this.flapStrength * 28.0 * thrustEff;
      flapLift += env * this.flapStrength * 23.0 * liftEff;
    }
    if (continuousDown > 0.04) {
      // Direct continuous downstroke thrust & climb lift — upstroke gives 0 penalty!
      const pwr = continuousDown * freshness;
      flapThrust += pwr * 28.0 * thrustEff;
      flapLift += pwr * 17.5 * liftEff;
    }

    const wakeDraft = slipstream && slipstream.strength > 0 ? slipstream.strength : 0;
    this.inSlipstream = wakeDraft > 0.14;
    const slipstreamThrust = wakeDraft * 3.8;
    const slipstreamLift = wakeDraft * 2.8;

    this.speed += (gravityAlongPath - parasiticDrag * (1 - 0.32 * wakeDraft) - inducedDrag + flapThrust + slipstreamThrust) * dt;
    this.speed = clamp(this.speed, 6.5, 78);

    // --- 4. Aerodynamic Lift vs. Gravity (No Phantom Antigravity While Coasting!) ---
    const V_REF = 20.5;
    const liftRatio = Math.pow(this.airspeed / V_REF, 2) * wingSpread * Math.max(0.32, Math.cos(this.roll));
    const flareLiftBonus = this.flare * clamp((this.airspeed - 13) / 18, 0, 1.45) * 0.82;
    const effectiveLift = (liftRatio + flareLiftBonus) * (1 - 0.6 * this.stallAmount);

    // Upper cap stays low (+1.2) during level/neutral glide so you can't levitate forever;
    // flaring at high speed opens the cap (+15) for dramatic dive-to-climb swoops!
    const liftForce = clamp((effectiveLift - 1.0) * 6.4, -13.5, 1.2 + this.flare * 14.0);
    const baseSink = (1.65 + 1.25 * Math.abs(Math.sin(this.roll))) * (1 - 0.68 * groundEffect);

    // Wave-slope soaring cushion near swells (stretches glide, doesn't grant perpetual flight)
    let waveSlopeLift = 0;
    if (altAboveWave < 5.6) {
      const slope = getWaveSlope(this.pos.x, this.pos.z, this.time);
      const windUpSlope = -(slope.dx * WIND.dirX + slope.dz * WIND.dirZ);
      const speedCushion = clamp((this.airspeed - 14) / 14, 0, 1.1);
      waveSlopeLift = groundEffect * groundEffect * (1.8 * speedCushion + Math.max(0, windUpSlope) * 12.5);
    }

    // Thermal columns + Windward Cliff Ridge Lift + Leeward Sink
    let updraftLift = 0;
    let leewardSink = 0;
    let nearCliff = false;
    if (worldQuery) {
      // Thermal columns & point ridge updrafts
      for (let i = 0; i < worldQuery.updrafts.length; i++) {
        const u = worldQuery.updrafts[i];
        const dx = this.pos.x - u.x;
        const dz = this.pos.z - u.z;
        const distSq = dx * dx + dz * dz;
        if (distSq < u.radius * u.radius && this.pos.y < u.topY && this.pos.y > u.bottomY) {
          const dist = Math.sqrt(distSq);
          const falloff = 1 - dist / u.radius;
          // Spread wings catch lift; tucked wings slice straight through
          const lift = u.strength * (0.42 + 0.58 * falloff) * (0.25 + 0.75 * wingSpread);
          if (lift > updraftLift) updraftLift = lift;
        }
      }

      // Coastal cliff ridge walls: strong updraft on windward side, mild sink on leeward side!
      if (worldQuery.ridges) {
        for (let i = 0; i < worldQuery.ridges.length; i++) {
          const r = worldQuery.ridges[i];
          if (this.pos.y > r.topY + 28 || this.pos.y < 1) continue;
          const dx = this.pos.x - r.x;
          const dz = this.pos.z - r.z;
          const along = dx * r.tx + dz * r.tz;
          if (Math.abs(along) > r.halfLen + 14) continue;
          const across = dx * r.nx + dz * r.nz; // positive = windward face
          const absAcross = Math.abs(across);
          if (absAcross < r.halfThick + 24) {
            nearCliff = true;
            if (across > 0) {
              // Windward face -> strong smooth ridge lift!
              const prox = clamp(1 - (across - r.halfThick) / 24, 0, 1);
              const rLift = (7.5 + 5.5 * prox) * (0.3 + 0.7 * wingSpread);
              if (rLift > updraftLift) updraftLift = rLift;
            } else {
              // Leeward rotor shadow -> gentle sink
              const prox = clamp(1 - (absAcross - r.halfThick) / 18, 0, 1);
              leewardSink = Math.max(leewardSink, 2.2 * prox);
            }
          }
        }
      }
    }

    this.draftStrength += (updraftLift - this.draftStrength) * (1 - Math.exp(-5.0 * dt));
    this.inUpdraft = this.draftStrength > 2.2;

    // Wing stamina recovers quickly whenever NOT actively flapping — fastest when soaring in updrafts or slipstream!
    if (this.flapTimer <= 0 && continuousDown < 0.08) {
      const soarBonus = (this.inUpdraft || this.skimming || this.inSlipstream) ? 0.27 : 0.14;
      this.energy = clamp(this.energy + soarBonus * dt, 0, 1);
    }

    // Integrate 3D world velocity (including gentle wind drift)
    this.vx = fx * this.speed + WIND.x * 0.28;
    this.vz = fz * this.speed + WIND.z * 0.28;
    const targetVy =
      fy * this.speed +
      liftForce +
      flapLift +
      this.draftStrength +
      waveSlopeLift +
      slipstreamLift -
      baseSink -
      leewardSink;
    this.vy += (targetVy - this.vy) * (1 - Math.exp(-7.5 * dt));

    this.pos.x += this.vx * dt;
    this.pos.y += this.vy * dt;
    this.pos.z += this.vz * dt;

    // Soft stratospheric ceiling
    if (this.pos.y > 185) {
      this.pos.y = 185;
      if (this.pitch > 0) this.pitch *= 0.88;
    }

    // --- 5. Terrain Grazing, Arch Threading, & Deflection ---
    if (worldQuery) {
      for (let i = 0; i < worldQuery.obstacles.length; i++) {
        const ob = worldQuery.obstacles[i];
        if (this.pos.y > ob.topY + 2.5 || this.pos.y < ob.bottomY - 2) continue;
        const dx = this.pos.x - ob.x;
        const dz = this.pos.z - ob.z;
        const dist = Math.hypot(dx, dz);
        const hFrac = clamp((this.pos.y - ob.bottomY) / Math.max(1, ob.topY - ob.bottomY), 0, 1);
        const effR = ob.rBottom + (ob.rTop - ob.rBottom) * hFrac;

        if (dist < effR + 10.5) nearCliff = true;
        if (dist < effR + 1.35) {
          const nx = dist > 0.01 ? dx / dist : 1;
          const nz = dist > 0.01 ? dz / dist : 0;
          this.pos.x = ob.x + nx * (effR + 1.6);
          this.pos.z = ob.z + nz * (effR + 1.6);
          const awayYaw = Math.atan2(-nx, -nz);
          let diff = awayYaw - this.yaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          this.yaw += diff * 0.48;
          this.speed = Math.max(14, this.speed * 0.76);
          if (this.bumpCooldown <= 0) {
            this.bumpCooldown = 0.6;
            this.eventQueue.push({ type: 'bump' });
          }
        }
      }

      // Ridge wall collision box check
      if (worldQuery.ridges) {
        for (let i = 0; i < worldQuery.ridges.length; i++) {
          const r = worldQuery.ridges[i];
          if (this.pos.y > r.topY + 1.2 || this.pos.y < -2) continue;
          const dx = this.pos.x - r.x;
          const dz = this.pos.z - r.z;
          const along = dx * r.tx + dz * r.tz;
          const across = dx * r.nx + dz * r.nz;
          if (Math.abs(along) < r.halfLen + 1.2 && Math.abs(across) < r.halfThick + 1.5) {
            const side = across >= 0 ? 1 : -1;
            const push = r.halfThick + 1.8 - Math.abs(across);
            this.pos.x += r.nx * side * push;
            this.pos.z += r.nz * side * push;
            this.speed = Math.max(14, this.speed * 0.78);
            if (this.bumpCooldown <= 0) {
              this.bumpCooldown = 0.6;
              this.eventQueue.push({ type: 'bump' });
            }
          }
        }
      }

      // Sea Arch Threading check
      for (let i = 0; i < worldQuery.arches.length; i++) {
        const arch = worldQuery.arches[i];
        const lastHit = this.lastArchIds.get(arch.id) || -99;
        if (this.time - lastHit < 4.0) continue;

        const dx = this.pos.x - arch.x;
        const dy = this.pos.y - arch.centerY;
        const dz = this.pos.z - arch.z;
        const along = dx * arch.nx + dz * arch.nz;
        const across = dx * arch.tx + dz * arch.tz;
        if (Math.abs(along) < 4.5 && Math.abs(across) < arch.halfSpan && Math.abs(dy) < arch.halfHeight) {
          this.lastArchIds.set(arch.id, this.time);
          this.archesThreaded++;
          this.flow = clamp(this.flow + 0.34, 0, 1);
          this.speed = Math.min(76, this.speed + 5.0);
          this.energy = clamp(this.energy + 0.25, 0, 1);
          this.eventQueue.push({ type: 'arch', x: arch.x, y: arch.centerY, z: arch.z });
          this._unlock('arch');
        }
      }

      // Perch Landing & Flare-Assisted Approach (lighthouses, sea stacks, arches, masts, Cloud Spire)
      this.nearbyPerch = null;
      if (this.perchCooldown <= 0 && worldQuery.perches) {
        let bestP = null;
        let bestDist = 46;
        for (let i = 0; i < worldQuery.perches.length; i++) {
          const p = worldQuery.perches[i];
          const pt = p.getPos ? p.getPos(this.time) : p;
          const dx = this.pos.x - pt.x;
          const dz = this.pos.z - pt.z;
          const dy = this.pos.y - pt.y;
          const horiz = Math.hypot(dx, dz);
          const dist3 = Math.hypot(horiz, dy);
          if (dist3 < bestDist) {
            bestDist = dist3;
            bestP = { p, pt, dx, dy, dz, horiz, dist: dist3 };
          }
        }

        if (bestP) {
          const r = bestP.p.radius || 3.2;
          this.nearbyPerch = {
            x: bestP.pt.x,
            y: bestP.pt.y,
            z: bestP.pt.z,
            radius: r,
            horiz: bestP.horiz,
            dist: bestP.dist,
            label: bestP.p.label || 'spire'
          };

          // Gentle flare-assisted approach braking: flaring near a summit pulls you cleanly toward landing!
          if (this.flare > 0.12 && bestP.horiz < r + 11.5 && bestP.dy > -2.5 && bestP.dy < 10.5) {
            const pull = clamp(this.flare * 3.8 * dt, 0, 0.22);
            this.pos.x += (bestP.pt.x - this.pos.x) * pull;
            this.pos.z += (bestP.pt.z - this.pos.z) * pull;
            this.pos.y += (bestP.pt.y + 0.5 - this.pos.y) * pull * 1.1;
            this.speed *= Math.exp(-2.8 * dt);
          }

          const slowEnough = this.flare > 0.12 || (this.airspeed < 26.5 && this.tuck < 0.2);
          if (slowEnough && bestP.horiz < r + 5.2 && bestP.dy > -2.0 && bestP.dy < 5.6) {
            this.perched = true;
            this.perchTarget = bestP.p;
            this.nearbyPerch = null;
            this.perchTime = 0;
            this.pos.x = bestP.pt.x;
            this.pos.y = bestP.pt.y;
            this.pos.z = bestP.pt.z;
            this.speed = 0;
            this.vy = 0;
            this.eventQueue.push({ type: 'perch', label: bestP.p.label || 'spire' });
            this._unlock('perch');
            if (bestP.p.isCloudSpire) {
              this._unlock('cloud_spire');
            }
            return;
          }
        }
      }

      // Bell Buoy Proximity Graze (ring the brass sea bell!)
      if (worldQuery.bells) {
        for (let i = 0; i < worldQuery.bells.length; i++) {
          const b = worldQuery.bells[i];
          const lastHit = this.lastBellIds.get(b.id) || -99;
          if (this.time - lastHit < 4.5) continue;
          const dist = Math.hypot(this.pos.x - b.x, this.pos.z - b.z);
          if (dist < 10.5 && this.pos.y < 15.5) {
            this.lastBellIds.set(b.id, this.time);
            this.flow = clamp(this.flow + 0.24, 0, 1);
            this.energy = clamp(this.energy + 0.16, 0, 1);
            this.eventQueue.push({ type: 'bell_ring', bell: b });
            this._unlock('bell');
          }
        }
      }

      // Arch / Cliff Cloth Streamer Graze (ruffle pennants & burst ribbon confetti!)
      if (worldQuery.streamers) {
        for (let i = 0; i < worldQuery.streamers.length; i++) {
          const st = worldQuery.streamers[i];
          const lastHit = this.lastStreamerIds.get(st.id) || -99;
          if (this.time - lastHit < 3.5) continue;
          const dx = this.pos.x - st.x;
          const dy = this.pos.y - st.y;
          const dz = this.pos.z - st.z;
          const horiz = Math.hypot(dx, dz);
          if (horiz < st.radius && Math.abs(dy) < 5.5) {
            this.lastStreamerIds.set(st.id, this.time);
            this.flow = clamp(this.flow + 0.2, 0, 1);
            this.eventQueue.push({ type: 'streamer_graze', streamer: st, x: this.pos.x, y: this.pos.y, z: this.pos.z });
          }
        }
      }

      // Shimmering Fish Boil Catch (skim or stoop cleanly across the surface ring!)
      if (worldQuery.fishBoils) {
        for (let i = 0; i < worldQuery.fishBoils.length; i++) {
          const boil = worldQuery.fishBoils[i];
          const dist = Math.hypot(this.pos.x - boil.x, this.pos.z - boil.z);
          const altOverBoil = this.pos.y - boil.y;
          if (dist < boil.radius + 1.5 && altOverBoil < 4.6) {
            this.fishCaught++;
            this.energy = 1.0; // instant full wing stamina!
            this.speed = Math.min(74, this.speed + 6.5);
            this.flow = clamp(this.flow + 0.3, 0, 1);
            this.eventQueue.push({ type: 'fish_catch', boilId: boil.id, x: boil.x, y: boil.y, z: boil.z });
            this._unlock('fish');
          }
        }
      }

      // Surfacing Whale Encounter (ride spout or soar close over the leviathan!)
      if (worldQuery.whales) {
        for (let i = 0; i < worldQuery.whales.length; i++) {
          const w = worldQuery.whales[i];
          if (!w.surfaced && !w.spouting) continue;
          const dist = Math.hypot(this.pos.x - w.x, this.pos.z - w.z);
          if (dist < 62 && this.pos.y < 80) {
            if (w.actor && w.actor.songCooldown <= 0) {
              w.actor.songCooldown = 18;
              this.eventQueue.push({ type: 'whale_song' });
            }
            if (dist < 42) {
              this._unlock('whale');
            }
          }
        }
      }
    }

    this.nearCliff = nearCliff;

    // --- 6. Wave Surface Contact & Ground-Effect Skimming ---
    this.waveY = getWaveHeight(this.pos.x, this.pos.z, this.time);
    this.altAboveWave = this.pos.y - this.waveY;

    if (this.altAboveWave <= 0.45) {
      // Fast shallow graze skips once at a speed cost; slow or steep contact genuinely splashes down!
      if (this.pitch > -0.16 && this.airspeed > 19.5 && this.tuck < 0.4 && this.vy > -2.6) {
        this.pos.y = this.waveY + 0.8;
        this.pitch = Math.max(this.pitch, 0.04);
        this.vy = Math.max(this.vy, 1.2);
        this.speed = Math.max(12, this.speed - 2.4);
      } else {
        this.inWater = true;
        this.pos.y = this.waveY + 0.32;
        this.vy = 0;
        this.speed = Math.min(this.speed, 6.0);
        this.eventQueue.push({ type: 'splash', x: this.pos.x, y: this.waveY, z: this.pos.z });
        return;
      }
    }

    this.skimming = this.altAboveWave < 5.4 && this.airspeed > 16;
    if (this.skimming) {
      this.skimStreak += dt;
      if (this.skimStreak >= this.nextSkimMilestone) {
        this.eventQueue.push({ type: 'skim_tick', seconds: Number(this.skimStreak.toFixed(1)) });
        this.nextSkimMilestone += 4.0;
        this.flow = clamp(this.flow + 0.14, 0, 1);
      }
      if (this.skimStreak >= 3.8) {
        this._unlock('skim');
      }
    } else {
      if (this.skimStreak > 0) {
        this.skimStreak = Math.max(0, this.skimStreak - dt * 1.8);
        if (this.skimStreak < 1.0) this.nextSkimMilestone = 3.0;
      }
    }

    // --- 7. Breakthroughs, Repeatable Feats & Flow ---
    if (this.airspeed > 39 && this.tuck > 0.35) {
      this.peakDiveSpeed = Math.max(this.peakDiveSpeed, this.airspeed);
      this.diveWindowTimer = 3.2;
    } else if (this.diveWindowTimer > 0) {
      this.diveWindowTimer -= dt;
      if (this.peakDiveSpeed > 40 && this.pitch > 0.2 && this.altAboveWave < 36) {
        const speedKt = Math.round(this.peakDiveSpeed * 1.94384);
        this.eventQueue.push({ type: 'stoop_pullout', speedKt });
        if (this.peakDiveSpeed > 46) {
          this._unlock('stoop');
        }
        this.flow = clamp(this.flow + 0.28, 0, 1);
        this.peakDiveSpeed = 0;
        this.diveWindowTimer = 0;
      }
    }

    if (this.inUpdraft && this.vy > 1.0) {
      this.updraftNoFlapClimb += this.vy * dt;
      if (this.updraftNoFlapClimb >= this.nextUpdraftMilestone) {
        this.eventQueue.push({ type: 'updraft_climb', gainedM: Math.round(this.updraftNoFlapClimb) });
        this.nextUpdraftMilestone += 18;
        this.flow = clamp(this.flow + 0.14, 0, 1);
        this._unlock('updraft');
      }
    } else if (!this.inUpdraft && this.updraftNoFlapClimb > 0 && this.flapTimer > 0) {
      this.updraftNoFlapClimb = 0;
      this.nextUpdraftMilestone = 16;
    }

    this.aboveClouds = this.pos.y > 112;
    if (this.aboveClouds && !this.wasAboveClouds) {
      this.eventQueue.push({ type: 'cloud_break' });
      this._unlock('clouds');
    }
    this.wasAboveClouds = this.aboveClouds;

    let flowDelta = -0.028;
    if (this.skimming) flowDelta += 0.14;
    if (this.nearCliff && this.airspeed > 18) flowDelta += 0.15;
    if (this.inUpdraft) flowDelta += 0.11;
    if (this.inSlipstream) flowDelta += 0.16;
    if (this.airspeed > 44) flowDelta += 0.085;
    if (this.aboveClouds) flowDelta += 0.055;

    this.flow = clamp(this.flow + flowDelta * dt, 0, 1);
    this.flockCount = Math.min(5, Math.floor(this.flow * 5.6));
    if (this.flockCount >= 5) {
      this._unlock('flock');
    }
  }
}
