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
  },
  {
    id: 'transcendence',
    title: 'Being There',
    line: 'Perfect speed, my son, is being there.',
    palette: null
  },
  {
    id: 'phase_rock',
    title: 'Beyond Stone',
    line: 'Solid rock is only an idea you have not yet flown through.',
    palette: null
  },
  {
    id: 'grotto',
    title: 'The Grotto',
    line: 'In the shadow of the cliff, a hidden sky opens overhead.',
    palette: null
  },
  {
    id: 'citadel',
    title: 'Hollow Citadel',
    line: 'Stone walls built against the tide, now open to the wings.',
    palette: null
  },
  {
    id: 'hangar',
    title: 'Iron Cathedral',
    line: 'Beneath rusted ribs, the old sea-hangar echoes your wings.',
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

  /**
   * Add flow with variety scaling (prevents spamming one move like barrel rolls
   * to instantly reach Transcendence) and gentle high-end resistance.
   */
  _addFlow(baseAmount, actionKey = null) {
    let mult = 1.0;
    if (actionKey) {
      if (actionKey === this.lastFlowAction) {
        this.repeatActionCount++;
        mult = this.repeatActionCount === 1 ? 0.42 : 0.16;
      } else {
        this.lastFlowAction = actionKey;
        this.repeatActionCount = 0;
      }
    }
    this.flow = clamp(this.flow + baseAmount * mult, 0, 1);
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
    this.landing = false;
    this.landingT = 0;
    this.landingDuration = 0.48;
    this.landingStartPos = null;
    this.landingStartRoll = 0;
    this.landingStartPitch = 0;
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

    // Diegetic flow (0..1), companion flock (0..5), Radiant Flight & Neuromancer Transcendence!
    this.flow = 0.04;
    this.lastFlowAction = null;
    this.repeatActionCount = 0;
    this.radiant = 0;          // 0..1 silver-gull grace (flow >= 0.66)
    this.transcendent = false; // hysteresis latch for JLS Part 3 "Being There" Neuromancer mode
    this.transcendence = 0;    // 0..1 smooth visual & physical crossfade into cyberspace!
    this.transcendHold = 0;
    this.phaseCooldown = 0;
    this.flockCount = 0;
    this.flapCount = 0;
    this.archesThreaded = 0;
    this.fishCaught = 0;
    this.lastArchIds = new Map();
    this.lastPassageIds = new Map();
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
    this.phaseCooldown = Math.max(0, this.phaseCooldown - dt);
    this.flapHeave *= Math.exp(-9.0 * dt);

    input.update(dt, this.pitch, this.inWater);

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

    // Continuous symmetric two-wing downstroke power (pulling one thumb down is pure banking!)
    const continuousDown = input.flapPower !== undefined
      ? input.flapPower
      : ((input.downPowerL || 0) + (input.downPowerR || 0)) * 0.5;
    const kbActivity = this.flapTimer > 0 ? 1 : 0;
    this.flapActivity = Math.max(input.flapActivity || 0, kbActivity);

    this.waveY = getWaveHeight(this.pos.x, this.pos.z, this.time);

    // --- Smooth 0.48s Animated Landing Touchdown (Zero Abrupt Teleport!) ---
    if (this.landing && this.perchTarget) {
      this.landingT += dt / this.landingDuration;
      const p = this.perchTarget;
      const pt = p.getPos ? p.getPos(this.time) : p;
      const u = clamp(this.landingT, 0, 1);
      // Smooth cubic-out glide down onto the stone
      const ease = 1 - Math.pow(1 - u, 3);
      const sp = this.landingStartPos;
      this.pos.x = sp.x + (pt.x - sp.x) * ease;
      this.pos.z = sp.z + (pt.z - sp.z) * ease;
      // Gentle arched touchdown curve that settles cleanly onto the summit
      this.pos.y = sp.y + (pt.y - sp.y) * ease + Math.sin(u * Math.PI) * 0.45;
      this.roll = this.landingStartRoll * (1 - ease);
      this.visualRoll = this.roll;
      // Classic gull landing flare: pitch nose up briefly to brake, then settle level
      const flareArch = Math.sin(u * Math.PI) * 0.32;
      this.pitch = this.landingStartPitch * (1 - ease) + flareArch + 0.04 * ease;
      this.speed *= Math.exp(-6.5 * dt);
      this.airspeed = this.speed;
      this.vy = 0;
      this.altAboveWave = Math.max(0, this.pos.y - this.waveY);

      if (u >= 1) {
        this.landing = false;
        this.perched = true;
        this.perchTime = 0;
        this.pos.x = pt.x;
        this.pos.y = pt.y;
        this.pos.z = pt.z;
        this.speed = 0;
        this.roll = 0;
        this.visualRoll = 0;
        this.eventQueue.push({ type: 'perch', label: p.label || 'spire' });
        this._unlock('perch');
        if (p.isCloudSpire) {
          this._unlock('cloud_spire');
        }
      }
      return;
    }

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
        this.pos.y = this.waveY + 1.35;
        this.speed = Math.max(18.0, this.speed + 6.2);
        this.airspeed = this.speed;
        this.pitch = 0.13;
        this.vy = 4.2;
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

      // Resting on the waves smoothly exits Transcendence
      if (this.transcendent) {
        this.transcendent = false;
        this.eventQueue.push({ type: 'transcend_exit' });
      }
      this.transcendence = Math.max(0, this.transcendence - dt * 1.4);
      this.radiant = Math.max(0, this.radiant - dt * 1.4);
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
      this._addFlow(0.11, 'roll');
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

    // --- 2. True Bird Pitch Control (Forward Sweep = Pull Up/Zoom-Climb, Back Sweep = Dive) ---
    // Linear, immediate pitch response past a small deadzone so thumbs UP/DOWN feels crystal clear!
    const avgWing = shapedAxis((this.wingL + this.wingR) * 0.5, 0.08, 1.0, 1.0);
    const diveSweep = Math.max(0, -avgWing) * (1 - this.flapActivity * 0.75);
    const climbSweep = Math.max(0, avgWing) * (1 - this.flapActivity * 0.75);

    // Clear, unmistakable pitch authority:
    // - Thumbs UP (+): sweeps wings forward & fans tail -> clean nose-up climb (up to +37 deg)
    // - Thumbs DOWN (-): sweeps wings sleekly back -> immediate clean dive (up to -41 deg)
    // - Flapping: level beats drive forward speed; high beats climb; low beats sprint flat!
    const steadyPitch = -0.045 + (avgWing >= 0 ? avgWing * 0.68 : avgWing * 0.72);
    const flapPitch = 0.035 + (avgWing >= 0 ? avgWing * 0.28 : avgWing * 0.14);
    const flapBlend = clamp(this.flapActivity * 0.72, 0, 0.72);
    let pitchTarget = steadyPitch * (1 - flapBlend) + flapPitch * flapBlend;
    pitchTarget -= this.tuck * 0.85;

    // Top-edge Flare adapts naturally to airspeed:
    // - High dive speed (> 23 m/s): dramatic zoom-climb swoop
    // - Cruise / approach speed (<= 23 m/s): controllable cupped-wing airbrake for perching!
    const swoopFactor = clamp((this.airspeed - 22) / 18, 0, 1);
    const brakePitch = 0.10 + swoopFactor * 0.38;
    const perchBrake = this.nearbyPerch && this.nearbyPerch.horiz < this.nearbyPerch.radius + 14 && this.flare > 0.15;
    pitchTarget += this.flare * (perchBrake ? 0.08 : brakePitch);

    pitchTarget -= Math.abs(Math.sin(this.roll)) * 0.10 * (1 - flapBlend);

    // Subtle physical nose nod per wingbeat
    if (this.flapTimer > 0) {
      const u = 1 - this.flapTimer / this.flapDuration;
      pitchTarget += Math.sin(u * Math.PI) * 0.075 * this.flapStrength;
    }
    if (continuousDown > 0.1) {
      pitchTarget += continuousDown * freshness * 0.055;
    }

    // True aerodynamic stall below ~14.5 m/s (vanishes completely in Transcendence!)
    const stallThreshold = (15.0 - this.flare * 4.5) * (1 - this.transcendence * 0.85);
    const stallTarget = clamp((stallThreshold - this.airspeed) / 5.5, 0, 1) * (1 - this.transcendence);
    this.stallAmount += (stallTarget - this.stallAmount) * (1 - Math.exp(-5.0 * dt));

    if (this.stallAmount > 0.05 && this.flapActivity < 0.35) {
      pitchTarget = Math.min(pitchTarget, 0.04 - this.stallAmount * 0.56);
    }

    pitchTarget = clamp(pitchTarget, -1.12, 0.88);
    const pitchRate = (this.flare > 0.3 || diveSweep > 0.2 || climbSweep > 0.2) ? 4.8 : 3.6;
    this.pitch += (pitchTarget - this.pitch) * (1 - Math.exp(-pitchRate * dt));

    // --- 3. True Airspeed, Lift (v^2), Drag & Continuous/Discrete Wingbeat Power ---
    const GRAVITY = 15.8;
    const avgRetract = (this.retractL + this.retractR) * 0.5;
    const foldAmount = Math.max(this.tuck, avgRetract);
    // Sweeping wings back in a thumb-down dive trims drag cleanly so dives genuinely build energy!
    const wingSpread = (1 - 0.78 * foldAmount) * (1 - 0.42 * diveSweep);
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

    // Strong progressive airbrake drag ONLY on top-edge flare (normal pull-up climbs stay sleek!)
    const flowDragRelief = 1 - this.radiant * 0.22 - this.transcendence * 0.56;
    const diveStreamline = 1 - clamp(-this.pitch / 0.7, 0, 1) * 0.32;
    const cdParasitic = (0.022 * (0.11 + 0.89 * wingSpread) * flowDragRelief * diveStreamline) + this.flare * 0.095;
    const parasiticDrag = cdParasitic * this.airspeed * this.airspeed * 0.165;
    // Extra linear airbrake bleed at slow approach speeds when actively flaring at top edge
    const flareLinearBrake = this.flare * clamp((this.airspeed - 9.5) / 14, 0, 1) * 4.8;

    const bankLoad = 1 / Math.max(0.42, Math.cos(this.roll));
    const inducedDrag = (1 - 0.55 * groundEffect) * (1 - 0.65 * this.transcendence) * (2.1 * bankLoad) / Math.max(7, this.airspeed * 0.45);

    const gravityAlongPath = -GRAVITY * Math.sin(this.pitch);

    // Combined Wingbeat Power: real gull outer-wing propulsion drives strong forward airspeed
    // up to ~39-41 m/s! Level beats surge forward; pumping higher channels more energy into climb.
    const thrustEff = clamp(1.36 - (this.airspeed - 12) / 25, 0.14, 1.40);
    const liftEff = clamp(1.25 - (this.airspeed - 12) / 28, 0.25, 1.32);
    const climbBias = clamp((avgWing + 0.15) / 0.85, 0, 1); // 0 = level/low sprint, 1 = high climb beats
    const sprintBoost = 1.18 - climbBias * 0.22; // level beats push harder forward
    const liftShare = 0.56 + climbBias * 0.56;   // high beats lift steeper

    let flapThrust = 0;
    let flapLift = 0;
    if (this.flapTimer > 0) {
      const u = 1 - this.flapTimer / this.flapDuration;
      const env = u < 0.62 ? Math.sin((u / 0.62) * Math.PI) : 0;
      flapThrust += env * this.flapStrength * 37.0 * thrustEff * sprintBoost;
      flapLift += env * this.flapStrength * 6.8 * liftEff * liftShare;
    }
    if (continuousDown > 0.04) {
      const pwr = continuousDown * freshness;
      flapThrust += pwr * 37.0 * thrustEff * sprintBoost;
      flapLift += pwr * 5.6 * liftEff * liftShare;
    }

    const wakeDraft = slipstream && slipstream.strength > 0 ? slipstream.strength : 0;
    this.inSlipstream = wakeDraft > 0.14;
    const slipstreamThrust = wakeDraft * 3.8;
    const slipstreamLift = wakeDraft * 2.8;

    // Thought-Speed warp acceleration when pinching inward inside Neuromancer Transcendence!
    const warpThrust = this.transcendence * (2.6 + this.tuck * 14.5) * (1 - this.flare);
    const maxSpeed = 78 + this.transcendence * 20;

    this.speed += (gravityAlongPath - parasiticDrag * (1 - 0.32 * wakeDraft) - flareLinearBrake - inducedDrag + flapThrust + slipstreamThrust + warpThrust) * dt;
    this.speed = clamp(this.speed, 6.5, maxSpeed);

    // --- 4. Aerodynamic Lift vs. Gravity (Authentic Energy Zoom-Climb & Clean Dives!) ---
    const V_REF = 20.5;
    const liftRatio = Math.pow(this.airspeed / V_REF, 2) * wingSpread * Math.max(0.32, Math.cos(this.roll));
    const flareHoverCushion = this.flare * clamp((this.airspeed - 8.5) / 10, 0, 1) * 0.42;
    const flareSwoopBonus = this.flare * swoopFactor * clamp((this.airspeed - 20) / 18, 0, 1.4) * 0.88;
    const pitchLiftBonus = Math.max(0, this.pitch) * clamp((this.airspeed - 15.5) / 14, 0, 1.45) * 0.84;
    const effectiveLift = (liftRatio + pitchLiftBonus + flareHoverCushion + flareSwoopBonus) * (1 - 0.6 * this.stallAmount);

    // Upper cap opens smoothly when pulling nose UP with airspeed (zoom-climb!) or flaring out of a stoop!
    const speedClimbCap = Math.max(0, this.pitch) * clamp((this.airspeed - 15.5) / 13, 0, 1.5) * 11.2;
    const liftForce = clamp((effectiveLift - 1.0) * 6.4, -13.5, 1.6 + speedClimbCap + this.flare * swoopFactor * 14.5);
    // Radiant & Transcendence grant effortless buoyant glide across cyberspace!
    const baseSink = (1.55 + 1.15 * Math.abs(Math.sin(this.roll))) * (1 - 0.68 * groundEffect) * (1 - this.radiant * 0.35 - this.transcendence * 0.62);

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
              const rLift = (10.5 + 6.5 * prox) * (0.35 + 0.65 * wingSpread);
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

    // Wing stamina recovers quickly whenever NOT actively flapping — infinite in Transcendence!
    if (this.transcendence > 0.5) {
      this.energy = clamp(this.energy + 0.8 * dt, 0, 1);
    } else if (this.flapTimer <= 0 && continuousDown < 0.08) {
      const soarBonus = (this.inUpdraft || this.skimming || this.inSlipstream || this.radiant > 0.3) ? 0.30 : 0.14;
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
    this.vy += (targetVy - this.vy) * (1 - Math.exp(-11.5 * dt));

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
          // JLS Part 3: In Neuromancer Transcendence, solid rock is an illusion — PHASE STRAIGHT THROUGH!
          if (this.transcendence > 0.55) {
            if (this.phaseCooldown <= 0) {
              this.phaseCooldown = 1.6;
              this._addFlow(0.06, 'phase');
              this.speed = Math.min(96, this.speed + 4.0);
              this.eventQueue.push({ type: 'phase_rock', x: this.pos.x, y: this.pos.y, z: this.pos.z });
              this._unlock('phase_rock');
            }
            continue;
          }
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
            if (this.transcendence > 0.55) {
              if (this.phaseCooldown <= 0) {
                this.phaseCooldown = 1.6;
                this._addFlow(0.06, 'phase');
                this.eventQueue.push({ type: 'phase_rock', x: this.pos.x, y: this.pos.y, z: this.pos.z });
                this._unlock('phase_rock');
              }
              continue;
            }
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
          this._addFlow(0.16, 'arch');
          this.speed = Math.min(76, this.speed + 5.0);
          this.energy = clamp(this.energy + 0.25, 0, 1);
          this.eventQueue.push({ type: 'arch', x: arch.x, y: arch.centerY, z: arch.z });
          this._unlock('arch');
        }
      }

      // Fly-Through Exploration Interiors (Sea Caves, Hollow Rotundas, Seaplane Hangars, Sky Gates!)
      if (worldQuery.passages) {
        for (let i = 0; i < worldQuery.passages.length; i++) {
          const ps = worldQuery.passages[i];
          const lastHit = this.lastPassageIds.get(ps.id) || -99;
          if (this.time - lastHit < 5.5) continue;
          const dx = this.pos.x - ps.x;
          const dy = this.pos.y - ps.y;
          const dz = this.pos.z - ps.z;
          const horiz = Math.hypot(dx, dz);
          if (horiz < ps.radius && Math.abs(dy) < ps.halfHeight) {
            this.lastPassageIds.set(ps.id, this.time);
            this._addFlow(ps.flowGain || 0.20, ps.kind || 'passage');
            this.speed = Math.min(78, this.speed + 4.5);
            this.energy = clamp(this.energy + 0.35, 0, 1);
            this.eventQueue.push({
              type: 'passage',
              kind: ps.kind,
              label: ps.label,
              x: ps.x,
              y: ps.y,
              z: ps.z
            });
            if (ps.breakthroughId) {
              this._unlock(ps.breakthroughId);
            }
          }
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
          // Intentional landing requires actively braking (flare > 0.25) or deliberately slow airspeed (< 15.5)
          const intentionalSlow = (this.flare > 0.25 && this.airspeed < 19.0) || (this.airspeed < 15.5 && this.tuck < 0.15);
          this.nearbyPerch = {
            x: bestP.pt.x,
            y: bestP.pt.y,
            z: bestP.pt.z,
            radius: r,
            horiz: bestP.horiz,
            dist: bestP.dist,
            ready: intentionalSlow,
            label: bestP.p.label || 'spire'
          };

          // Gentle flare-braking guidance ONLY when actively flaring near the summit (never yanks fast gliders!)
          if (this.flare > 0.25 && bestP.horiz < r + 12.0 && bestP.dy > -2.0 && bestP.dy < 10.0) {
            this.speed *= Math.exp(-2.4 * dt);
            if (this.airspeed < 19.5) {
              const pull = clamp(this.flare * 2.4 * dt, 0, 0.12);
              this.pos.x += (bestP.pt.x - this.pos.x) * pull;
              this.pos.z += (bestP.pt.z - this.pos.z) * pull;
            }
          }

          // Enter silky 0.48s animated landing touchdown instead of abruptly snapping!
          if (intentionalSlow && bestP.horiz < r + 4.4 && bestP.dy > -1.5 && bestP.dy < 5.2) {
            this.landing = true;
            this.landingT = 0;
            this.landingStartPos = { x: this.pos.x, y: this.pos.y, z: this.pos.z };
            this.landingStartRoll = this.roll;
            this.landingStartPitch = this.pitch;
            this.perchTarget = bestP.p;
            this.nearbyPerch = null;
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
            this._addFlow(0.13, 'bell');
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
            this._addFlow(0.07, 'pennants');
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
            this._addFlow(0.16, 'fish');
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
        this._addFlow(0.09, 'skim');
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
        this._addFlow(0.18, 'stoop');
        this.peakDiveSpeed = 0;
        this.diveWindowTimer = 0;
      }
    }

    if (this.inUpdraft && this.vy > 1.0) {
      this.updraftNoFlapClimb += this.vy * dt;
      if (this.updraftNoFlapClimb >= this.nextUpdraftMilestone) {
        this.eventQueue.push({ type: 'updraft_climb', gainedM: Math.round(this.updraftNoFlapClimb) });
        this.nextUpdraftMilestone += 18;
        this._addFlow(0.09, 'updraft');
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

    // Steady continuous flow buildup (capped so overlapping bonuses never spike instantly,
    // while gentle calm-air decay lets varied coastal chains reach Radiant & Transcendence!)
    let flowGain = 0;
    if (this.skimming) flowGain += 0.048;
    if (this.nearCliff && this.airspeed > 18) flowGain += 0.042;
    if (this.inUpdraft) flowGain += 0.04;
    if (this.inSlipstream) flowGain += 0.068;
    if (this.airspeed > 44) flowGain += 0.036;
    if (this.aboveClouds) flowGain += 0.028;
    flowGain = Math.min(0.095, flowGain);

    const baseDecay = this.transcendent ? 0.028 : 0.010;
    const brakeDecay = (this.transcendent && this.flare > 0.55) ? 0.16 : 0;
    const flowDelta = flowGain - baseDecay - brakeDecay;

    this.flow = clamp(this.flow + flowDelta * dt, 0, 1);
    this.flockCount = Math.min(5, Math.floor(this.flow * 5.6));
    if (this.flockCount >= 5) {
      this._unlock('flock');
    }

    // --- 8. Radiant Flight & Neuromancer Transcendence ("Being There") ---
    const radTarget = clamp((this.flow - 0.58) / 0.24, 0, 1);
    this.radiant += (radTarget - this.radiant) * (1 - Math.exp(-2.2 * dt));

    if (!this.transcendent) {
      if (this.flow >= 0.84) {
        this.transcendHold += dt;
        if (this.transcendHold >= 0.55) {
          this.transcendent = true;
          this.transcendHold = 0;
          this.eventQueue.push({ type: 'transcend_enter' });
          this._unlock('transcendence');
        }
      } else {
        this.transcendHold = Math.max(0, this.transcendHold - dt * 0.9);
      }
    } else if (this.flow < 0.45) {
      this.transcendent = false;
      this.eventQueue.push({ type: 'transcend_exit' });
    }

    const trTarget = this.transcendent ? 1 : 0;
    const trRate = this.transcendent ? 1.5 : 1.1;
    this.transcendence += (trTarget - this.transcendence) * (1 - Math.exp(-trRate * dt));
  }
}
