/**
 * Aerodynamic gull flight model, ocean wave field, diegetic flow,
 * and Jonathan Livingston Seagull breakthroughs.
 */

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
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
    line: 'Inches above the salt spray, the sea carries your wings.',
    palette: 1 // Migdia (bright noon)
  },
  {
    id: 'updraft',
    title: 'Caught the Updraft',
    line: 'Let the cliff wind do the climbing.',
    palette: null
  },
  {
    id: 'stoop',
    title: 'The Stoop',
    line: 'Fold the wingtips in, and speed becomes stillness.',
    palette: 2 // Capvespre (golden hour)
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
    palette: 3 // Lluna (moonlit sea)
  },
  {
    id: 'flock',
    title: 'The Flock Follows',
    line: 'Five shadows peel off the cliff to ride your wake.',
    palette: null
  }
];

const STORAGE_KEY = 'gavina_breakthroughs_v1';

export class FlightEngine {
  constructor() {
    this.time = 0;
    this.unlocked = this._loadUnlocked();
    this.eventQueue = []; // { type: 'flap'|'splash'|'arch'|'breakthrough'|'takeoff'|'bump', ... }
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
    // Launch smoothly above coastal swells facing a scenic sea arch ahead (-Z)
    this.pos = { x: 0, y: 24, z: 42 };
    this.yaw = 0;
    this.pitch = -0.04;
    this.roll = 0;
    this.speed = 25;
    this.vy = 0;

    // Wing articulation state
    this.wingL = 0;
    this.wingR = 0;
    this.tuck = 0;
    this.flare = 0;
    this.flapTimer = 0;
    this.flapDuration = 0.44;
    this.flapStrength = 0;

    // Environmental & flow telemetry
    this.waveY = 0;
    this.altAboveWave = 24;
    this.inWater = false;
    this.waterTime = 0;
    this.skimming = false;
    this.skimStreak = 0;
    this.inUpdraft = false;
    this.draftStrength = 0;
    this.updraftNoFlapClimb = 0;
    this.nearCliff = false;
    this.aboveClouds = false;

    // Stoop -> flare tracking
    this.peakDiveSpeed = 0;
    this.diveWindowTimer = 0;

    // Diegetic flow (0..1) and companion flock count (0..5)
    this.flow = 0.08;
    this.flockCount = 0;
    this.flapCount = 0;
    this.archesThreaded = 0;
    this.lastArchIds = new Map();
    this.bumpCooldown = 0;
  }

  /**
   * Step flight aerodynamics.
   * worldQuery provides: { obstacles, arches, updrafts }
   */
  update(dt, input, worldQuery) {
    this.time += dt;
    this.bumpCooldown = Math.max(0, this.bumpCooldown - dt);

    input.update(dt, this.pitch);

    const flapImpulse = input.consumeFlap();
    const sideKick = input.consumeSideKick();

    this.wingL = input.left;
    this.wingR = input.right;
    this.tuck = input.tuck;
    this.flare = input.flare;

    // Current wave height under the bird
    this.waveY = getWaveHeight(this.pos.x, this.pos.z, this.time);

    // Handle active flap envelope
    if (flapImpulse > 0) {
      this.flapTimer = this.flapDuration;
      this.flapStrength = flapImpulse;
      this.flapCount++;
      this.updraftNoFlapClimb = 0;
      this.eventQueue.push({ type: 'flap', strength: flapImpulse });

      if (this.flapCount === 1) {
        this._unlock('wingbeat');
      }

      // Take off cleanly if bobbing in the water
      if (this.inWater) {
        this.inWater = false;
        this.waterTime = 0;
        this.pos.y = this.waveY + 1.6;
        this.speed = Math.max(19, this.speed + 12);
        this.pitch = 0.24;
        this.vy = 7.5;
        this.eventQueue.push({ type: 'takeoff' });
      }
    }

    if (this.flapTimer > 0) {
      this.flapTimer = Math.max(0, this.flapTimer - dt);
    }

    // Bobbing gently on waves after splashdown (no Game Over!)
    if (this.inWater) {
      this.waterTime += dt;
      this.speed += (3.5 - this.speed) * (1 - Math.exp(-3.0 * dt));
      this.pos.x += -Math.sin(this.yaw) * this.speed * dt;
      this.pos.z += -Math.cos(this.yaw) * this.speed * dt;
      this.pos.y = this.waveY + 0.32 + Math.sin(this.time * 3.2) * 0.08;
      this.pitch += (0.12 - this.pitch) * (1 - Math.exp(-4.0 * dt));
      this.roll += (0 - this.roll) * (1 - Math.exp(-5.0 * dt));
      this.flow = Math.max(0, this.flow - dt * 0.22);
      this.skimming = false;
      this.skimStreak = 0;
      this.altAboveWave = 0;
      this.flockCount = Math.floor(this.flow * 5.2);
      return;
    }

    // --- 1. Roll & Coordinated Carve ---
    // Left thumb lower than right thumb -> positive roll (left wing dips) -> carve left (yaw increases)
    const wingDiff = this.wingR - this.wingL; // [-2..2]
    const tuckSteerDamp = 1 - 0.35 * this.tuck;
    const maxRoll = 1.18; // ~68 deg exhilarating bank
    const rollTarget = clamp(wingDiff * 0.72 * tuckSteerDamp, -maxRoll, maxRoll);
    this.roll += (rollTarget - this.roll) * (1 - Math.exp(-6.8 * dt));

    // Coordinated yaw rate scales with sin(roll) and feels crisp at cruise & high speed
    const speedAuthority = clamp(this.speed / 22, 0.55, 1.55);
    const yawRate = Math.sin(this.roll) * 1.48 * speedAuthority - sideKick * 0.65;
    this.yaw += yawRate * dt;

    // --- 2. Pitch Control (Tuck to Dive, Flare to Swoop, Neutral to Glide) ---
    const avgWing = (this.wingL + this.wingR) * 0.5;
    let pitchTarget = -0.035; // gentle natural glide nose-down trim

    // Slight pitch response to avg wing height even before full tuck/flare
    pitchTarget += avgWing * 0.34;
    // Deep tuck pitches aggressively into a stoop
    pitchTarget -= this.tuck * 0.76;
    // Flare pitches steeply upward when carrying speed, gentler when slow
    const flareAuthority = clamp((this.speed - 11) / 26, 0.25, 1.15);
    pitchTarget += this.flare * 0.68 * flareAuthority;

    // Steep banking naturally lowers nose slightly (realistic turn energy)
    pitchTarget -= Math.abs(Math.sin(this.roll)) * 0.11;

    // Gentle stall nose-drop if airspeed gets very slow
    if (this.speed < 13.5) {
      const stallFactor = clamp((13.5 - this.speed) / 7.5, 0, 1);
      pitchTarget = Math.min(pitchTarget, -0.35 * stallFactor);
    }

    pitchTarget = clamp(pitchTarget, -1.08, 0.88);
    const pitchRate = this.flare > 0.35 ? 5.6 : 4.2;
    this.pitch += (pitchTarget - this.pitch) * (1 - Math.exp(-pitchRate * dt));

    // --- 3. Airspeed & Energy Conservation (Altitude <-> Speed) ---
    const GRAVITY = 16.0;
    const wingSpread = 1 - 0.7 * this.tuck;

    // Drag drops dramatically when wings are tucked, rises sharply on airbrake flare
    const baseDrag = 0.0082 * (0.28 + 0.72 * wingSpread) + this.flare * 0.015;
    // Induced drag drops in ground effect!
    const altAboveWave = Math.max(0, this.pos.y - this.waveY);
    const groundEffect = clamp(1 - altAboveWave / 6.2, 0, 1);
    const inducedDrag = (1 - 0.65 * groundEffect) * (0.42 / Math.max(10, this.speed));

    const dragAccel = baseDrag * this.speed * this.speed * 0.11 + inducedDrag * 2.2;
    const gravityAlongPath = -GRAVITY * Math.sin(this.pitch);

    // Smooth flap power pulse (sin envelope across flapDuration)
    let flapThrust = 0;
    let flapLift = 0;
    if (this.flapTimer > 0) {
      const u = 1 - this.flapTimer / this.flapDuration;
      const env = Math.sin(u * Math.PI);
      const lowSpeedBoost = clamp(1.35 - this.speed / 48, 0.28, 1.35);
      flapThrust = env * this.flapStrength * 22.0 * lowSpeedBoost;
      flapLift = env * this.flapStrength * 14.5 * lowSpeedBoost;
    }

    // Subtle natural soaring breeze keeps level glide alive & pleasurable
    const soaringTrim = (1 - this.tuck) * (1 - this.flare) * 1.45;

    this.speed += (gravityAlongPath - dragAccel + flapThrust + soaringTrim) * dt;
    this.speed = clamp(this.speed, 9.5, 78);

    // --- 4. Environment Forces: Ridge Lift, Thermals, Ground Effect ---
    let updraftLift = 0;
    let nearCliff = false;
    if (worldQuery) {
      // Check thermal columns & cliff ridge lift
      for (let i = 0; i < worldQuery.updrafts.length; i++) {
        const u = worldQuery.updrafts[i];
        const dx = this.pos.x - u.x;
        const dz = this.pos.z - u.z;
        const distSq = dx * dx + dz * dz;
        if (distSq < u.radius * u.radius && this.pos.y < u.topY && this.pos.y > u.bottomY) {
          const dist = Math.sqrt(distSq);
          const falloff = 1 - dist / u.radius;
          const lift = u.strength * (0.4 + 0.6 * falloff) * (0.35 + 0.65 * wingSpread);
          if (lift > updraftLift) updraftLift = lift;
        }
      }
    }

    this.draftStrength += (updraftLift - this.draftStrength) * (1 - Math.exp(-5.0 * dt));
    this.inUpdraft = this.draftStrength > 1.8;

    // Gentle glide sink rate (cancelled by ground effect, thermals, or flaps)
    const glideSink = (0.72 + 0.65 * Math.abs(Math.sin(this.roll))) * (1 - 0.92 * groundEffect) * (1 - this.tuck * 0.4);
    const groundCushion = groundEffect * groundEffect * clamp(this.speed / 22, 0.4, 1.4) * 3.4;

    // Forward flight vector from (yaw, pitch)
    const cosP = Math.cos(this.pitch);
    const sinP = Math.sin(this.pitch);
    const fx = -Math.sin(this.yaw) * cosP;
    const fy = sinP;
    const fz = -Math.cos(this.yaw) * cosP;

    const vx = fx * this.speed;
    const vz = fz * this.speed;
    const rawVy = fy * this.speed + flapLift + this.draftStrength + groundCushion - glideSink;
    this.vy += (rawVy - this.vy) * (1 - Math.exp(-8.0 * dt));

    this.pos.x += vx * dt;
    this.pos.y += this.vy * dt;
    this.pos.z += vz * dt;

    // Soft altitude ceiling (thin stratospheric air gently levels pitch)
    if (this.pos.y > 185) {
      this.pos.y = 185;
      if (this.pitch > 0) this.pitch *= 0.9;
    }

    // --- 5. Terrain Grazing, Arch Threading, & Gentle Deflection ---
    if (worldQuery) {
      // Obstacles (cylindrical/conical sea stacks & arch pillars)
      for (let i = 0; i < worldQuery.obstacles.length; i++) {
        const ob = worldQuery.obstacles[i];
        if (this.pos.y > ob.topY + 2.5 || this.pos.y < ob.bottomY - 2) continue;
        const dx = this.pos.x - ob.x;
        const dz = this.pos.z - ob.z;
        const dist = Math.hypot(dx, dz);
        // Tapered radius for natural rocky spires
        const hFrac = clamp((this.pos.y - ob.bottomY) / Math.max(1, ob.topY - ob.bottomY), 0, 1);
        const effR = ob.rBottom + (ob.rTop - ob.rBottom) * hFrac;

        if (dist < effR + 9.5) {
          nearCliff = true;
        }
        if (dist < effR + 1.35) {
          // Smooth wing-deflection bounce (keeps peaceful JLS flow, no harsh death!)
          const nx = dist > 0.01 ? dx / dist : 1;
          const nz = dist > 0.01 ? dz / dist : 0;
          this.pos.x = ob.x + nx * (effR + 1.55);
          this.pos.z = ob.z + nz * (effR + 1.55);
          // Steer smoothly away along tangent
          const awayYaw = Math.atan2(-nx, -nz);
          let diff = awayYaw - this.yaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          this.yaw += diff * 0.45;
          this.speed = Math.max(16, this.speed * 0.78);
          if (this.bumpCooldown <= 0) {
            this.bumpCooldown = 0.6;
            this.eventQueue.push({ type: 'bump' });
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
        // Project onto arch local axes (normal = through-axis, side = span-axis)
        const along = dx * arch.nx + dz * arch.nz;
        const across = dx * arch.tx + dz * arch.tz;
        if (Math.abs(along) < 4.5 && Math.abs(across) < arch.halfSpan && Math.abs(dy) < arch.halfHeight) {
          this.lastArchIds.set(arch.id, this.time);
          this.archesThreaded++;
          this.flow = clamp(this.flow + 0.34, 0, 1);
          this.speed = Math.min(76, this.speed + 5.5);
          this.eventQueue.push({ type: 'arch', x: arch.x, y: arch.centerY, z: arch.z });
          this._unlock('arch');
        }
      }
    }

    this.nearCliff = nearCliff;

    // --- 6. Wave Surface Contact & Ground-Effect Skimming ---
    this.waveY = getWaveHeight(this.pos.x, this.pos.z, this.time);
    this.altAboveWave = this.pos.y - this.waveY;

    if (this.altAboveWave <= 0.45) {
      // If skimming gently at shallow angle, bounce/skip gracefully! Only splash down on steep plunge or stall
      if (this.pitch > -0.22 && this.speed > 17 && this.tuck < 0.5) {
        this.pos.y = this.waveY + 0.85;
        this.pitch = Math.max(this.pitch, 0.05);
        this.vy = Math.max(this.vy, 1.8);
      } else {
        this.inWater = true;
        this.pos.y = this.waveY + 0.32;
        this.vy = 0;
        this.eventQueue.push({ type: 'splash', x: this.pos.x, y: this.waveY, z: this.pos.z });
        return;
      }
    }

    this.skimming = this.altAboveWave < 5.6 && this.speed > 18;
    if (this.skimming) {
      this.skimStreak += dt;
      if (this.skimStreak >= 3.8) {
        this._unlock('skim');
      }
    } else {
      this.skimStreak = Math.max(0, this.skimStreak - dt * 1.5);
    }

    // --- 7. Stoop, Updraft, Cloud Deck, & Flow Progression ---
    if (this.speed > 47 && this.tuck > 0.4) {
      this.peakDiveSpeed = Math.max(this.peakDiveSpeed, this.speed);
      this.diveWindowTimer = 3.2;
    } else if (this.diveWindowTimer > 0) {
      this.diveWindowTimer -= dt;
      if (this.peakDiveSpeed > 50 && this.pitch > 0.22 && this.altAboveWave < 28) {
        this._unlock('stoop');
        this.flow = clamp(this.flow + 0.26, 0, 1);
        this.peakDiveSpeed = 0;
        this.diveWindowTimer = 0;
      }
    }

    if (this.inUpdraft && this.vy > 1.5) {
      this.updraftNoFlapClimb += this.vy * dt;
      if (this.updraftNoFlapClimb >= 18) {
        this._unlock('updraft');
      }
    }

    this.aboveClouds = this.pos.y > 112;
    if (this.aboveClouds) {
      this._unlock('clouds');
    }

    // Diegetic flow builds from proximity & pure soaring grace
    let flowDelta = -0.024;
    if (this.skimming) flowDelta += 0.13;
    if (this.nearCliff && this.speed > 20) flowDelta += 0.14;
    if (this.inUpdraft) flowDelta += 0.085;
    if (this.speed > 44) flowDelta += 0.08;
    if (this.aboveClouds) flowDelta += 0.05;

    this.flow = clamp(this.flow + flowDelta * dt, 0, 1);
    this.flockCount = Math.min(5, Math.floor(this.flow * 5.6));
    if (this.flockCount >= 5) {
      this._unlock('flock');
    }
  }
}
