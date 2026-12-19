/**
 * GUĀN — 3D-to-2D Projected Animated Sumi-e Ink Character Rigs & Fading Ink Trail Buffer.
 *
 * Every moving figure (galloping Nazgûl-inspired spectral steppe horse + hooded wraith rider,
 * striding frontier villager, lunging pikeman, and gliding canal sampan) is animated as a genuine
 * 3D articulated skeleton, projected into our fixed isometric camera space, depth-sorted limb-by-limb,
 * and painted directly onto the Xuan paper with tapered calligraphic sumi-e brushstrokes.
 */

import { ISO_Y_SQUASH, kmRgbCss, paintBrushStroke, paintWatercolorWash } from './ink-brush.js';
import { makeRng } from './washi.js';

/**
 * Project a 3D local rig point (lx = forward, ly = up, lz = right) rotated by `heading`
 * into 2D fixed isometric screen space matching `worldToIso`.
 */
export function projectRigPoint(lx, ly, lz, heading, ox, oy, scale) {
  const ch = Math.cos(heading);
  const sh = Math.sin(heading);
  const wx = lx * ch - lz * sh;
  const wz = lx * sh + lz * ch;
  return {
    x: ox + wx * scale,
    y: oy + wz * scale * ISO_Y_SQUASH - ly * scale * 0.92,
    depth: wz,
    wx,
    wz,
  };
}

/**
 * Fading Ink Trail Buffer: records transient hoof smudges, wraith cloak smoke wisps,
 * villager footsteps, and sampan water ripples in world space that gently bleed and
 * dissolve back into the Xuan paper.
 */
export class InkTrailBuffer {
  constructor(maxItems = 260) {
    this.maxItems = maxItems;
    this.items = [];
  }

  emit({
    wx,
    wz,
    wy = 0,
    heading = 0,
    kind = 'hoof',
    radius = 0.14,
    alpha = 0.32,
    maxLife = 1.35,
    color = null,
    seed = Math.floor(Math.random() * 9999),
  }) {
    if (this.items.length >= this.maxItems) {
      this.items.shift();
    }
    this.items.push({
      wx,
      wz,
      wy,
      heading,
      kind,
      radius,
      alpha,
      life: 0,
      maxLife,
      color,
      seed,
    });
  }

  update(dt) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.life += dt;
      if (it.kind === 'cloak' || it.kind === 'ember') {
        // Spectral cloak wisps curl slightly upward & drift softly
        it.wy += dt * 0.14;
        it.wx += Math.cos(it.heading + Math.PI) * dt * 0.12;
        it.wz += Math.sin(it.heading + Math.PI) * dt * 0.12;
      }
      if (it.life >= it.maxLife) {
        this.items.splice(i, 1);
      }
    }
  }

  clear() {
    this.items.length = 0;
  }

  render(ctx, centerX, centerY, scale) {
    if (this.items.length === 0) return;
    ctx.save();
    for (const it of this.items) {
      const t = Math.min(1, it.life / it.maxLife);
      const fade = Math.pow(1 - t, 1.45);
      const sx = centerX + it.wx * scale;
      const sy = centerY + it.wz * scale * ISO_Y_SQUASH - it.wy * scale * 0.92;
      const spread = 1 + t * (it.kind === 'wake' ? 1.4 : 0.45);
      const rx = it.radius * scale * spread;
      const ry = rx * ISO_Y_SQUASH;
      const a = it.alpha * fade;
      if (a < 0.01) continue;

      if (it.kind === 'hoof') {
        // Calligraphic dry-brush hoof smudge + subtle kick stroke in the dust
        ctx.fillStyle = it.color || `rgba(26, 22, 20, ${a.toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(sx, sy, rx, ry * 0.72, Math.atan2(Math.sin(it.heading) * ISO_Y_SQUASH, Math.cos(it.heading)), 0, Math.PI * 2);
        ctx.fill();

        const dx = -Math.cos(it.heading) * rx * 1.9;
        const dy = -Math.sin(it.heading) * rx * 1.9 * ISO_Y_SQUASH;
        ctx.strokeStyle = `rgba(38, 32, 28, ${(a * 0.75).toFixed(3)})`;
        ctx.lineWidth = Math.max(0.8, scale * 0.025);
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + dx, sy + dy);
        ctx.stroke();
      } else if (it.kind === 'cloak') {
        // Smoky drifting sumi-ink mist droplet trailing behind spectral riders
        ctx.fillStyle = it.color || `rgba(24, 20, 24, ${(a * 0.85).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(sx, sy, rx * 1.35, ry * 0.95, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (it.kind === 'ember') {
        // Tiny crimson wraith ember dissolving into the air
        ctx.fillStyle = `rgba(186, 36, 26, ${(a * 0.95).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(1.1, rx * 0.42), 0, Math.PI * 2);
        ctx.fill();
      } else if (it.kind === 'foot') {
        // Ultra-faint warm-sepia villager footstep fading into paper
        ctx.fillStyle = `rgba(66, 52, 38, ${a.toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(sx, sy, rx * 0.8, ry * 0.65, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (it.kind === 'wake') {
        // Delicate white-gouache & indigo canal wake ripple behind sampans
        ctx.strokeStyle = `rgba(246, 243, 234, ${(a * 0.95).toFixed(3)})`;
        ctx.lineWidth = Math.max(0.9, scale * 0.024);
        ctx.beginPath();
        ctx.ellipse(sx, sy, rx * 1.15, ry * 1.05, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}

/**
 * Cubic Hermite interpolation on t in [0, 1] with exact endpoint positions & derivatives.
 */
function hermite(t, p0, p1, v0, v1) {
  const t2 = t * t;
  const t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * p0
    + (t3 - 2 * t2 + t) * v0
    + (-2 * t3 + 3 * t2) * p1
    + (t3 - t2) * v1;
}

/**
 * Evaluate a single 3-segment equine leg (socket -> knee/hock -> fetlock -> hoof)
 * using a C1-continuous, pre-retracting Muybridge gallop hoof trajectory + 2-bone leg fold.
 *
 * Key to fluid galloping with zero "pause" on landing:
 *  - Stance (u in [0, 0.34]): steady backward ground sweep matching forward travel speed.
 *  - Swing  (u in [0.34, 1]): smooth rear push-off -> high folded knee/hock recovery ->
 *    forward reach -> pre-touchdown backward retraction so the hoof is ALREADY sweeping
 *    backward as it kisses the ground!
 */
function evalHorseLeg(isFront, sideSign, cycle, speed, time = 0, seed = 0) {
  const u = ((cycle % 1) + 1) % 1;
  const amp = speed <= 0.08 ? 0 : (0.25 + 0.75 * speed);
  const socket = isFront
    ? { x: 0.26, y: 0.45, z: sideSign * 0.070 }
    : { x: -0.28, y: 0.48, z: sideSign * 0.072 };

  let hx, hy;
  if (speed <= 0.08) {
    // Standing proud at rest on planted hooves, with an occasional right-forehoof paw!
    const stanceX = isFront
      ? (sideSign > 0 ? socket.x + 0.05 : socket.x - 0.01)
      : (sideSign > 0 ? socket.x - 0.04 : socket.x + 0.02);
    hx = stanceX;
    hy = 0.012;
    if (isFront && sideSign > 0) {
      const pawPeriod = 4.6 + (seed % 7) * 0.35;
      const pawT = ((time + (seed % 19) * 0.41) % pawPeriod) / 1.15;
      if (pawT < 1) {
        const pawArc = Math.sin(pawT * Math.PI);
        hx += pawArc * 0.14;
        hy += pawArc * 0.085;
      }
    }
  } else {

    // Parametric hoof trajectory in local (x, y)
    const stanceFrac = 0.34;
    const swingFrac = 1 - stanceFrac;
    const xTouch = (isFront ? 0.56 : -0.02) * amp + (1 - amp) * socket.x;
    const xLift  = (isFront ? -0.02 : -0.62) * amp + (1 - amp) * socket.x;
    const groundVel = (xLift - xTouch) / stanceFrac; // Constant backward velocity during stance (units / cycle)
    const maxLift = (isFront ? 0.23 : 0.21) * amp;

    if (u < stanceFrac) {
      // Ground-drive sweep: smooth constant backward pull, zero braking or snapping
      const t = u / stanceFrac;
      hx = xTouch + (xLift - xTouch) * t;
      // Gently kiss ground through mid-stance, lifting smoothly at both ends
      hy = 0.012 + 0.018 * Math.pow(2 * t - 1, 2);
    } else {
      // Airborne recovery: kick back slightly on push-off, sweep swiftly forward, then RETRACT backward before touchdown!
      const t = (u - stanceFrac) / swingFrac;
      // Match exact cycle-derivatives at t=0 and t=1 -> 100% C1 continuous!
      const v0 = groundVel * swingFrac;
      const v1 = groundVel * swingFrac;
      hx = hermite(t, xLift, xTouch, v0, v1);
      // Asymmetric lift arc: brisk rear lift-off, highest fold at t ~ 0.42, smooth descent into touchdown
      const liftArc = Math.sin(t * Math.PI) * (0.85 + 0.30 * Math.cos(t * Math.PI - 0.5));
      hy = 0.030 + Math.max(0, liftArc) * maxLift;
    }
  }

  // Analytical 2-bone equine limb bend (socket -> knee/hock -> fetlock -> hoof)
  // Upper bone = L1, lower cannon bone = L2; bend direction bends naturally backward (-x) for both
  // foreleg knee folding under chest and hindleg hock driving behind!
  const L1 = isFront ? 0.26 : 0.28;
  const L2 = isFront ? 0.26 : 0.28;
  const dx = hx - socket.x;
  const dy = hy - socket.y;
  const rawDist = Math.hypot(dx, dy);
  const maxReach = (L1 + L2) * 0.985;
  const minReach = Math.abs(L1 - L2) + 0.06;
  const dist = Math.max(minReach, Math.min(maxReach, rawDist));

  // Scale hoof inward only if geometry exceeds max leg reach
  const reachScale = rawDist > 1e-4 ? dist / rawDist : 1;
  const fx = socket.x + dx * reachScale;
  const fy = socket.y + dy * reachScale;

  // Law of cosines for knee/hock hinge angle
  const cosA = Math.max(-1, Math.min(1, (L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist)));
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  const ux = (fx - socket.x) / dist;
  const uy = (fy - socket.y) / dist;

  // Choose bend normal pointing toward -x (backward for hock & folded fore-knee):
  // Perpendicular to (ux, uy) is (-uy, ux) or (uy, -ux). Since uy < 0 (leg points downward),
  // (uy, -ux) has negative x component -> bends cleanly backward!
  // For the foreleg at full forward extension, keep knee very slightly forward/straight; during fold bend backward.
  const bendSign = isFront ? 0.85 : 1.0;
  const nx = uy * bendSign;
  const ny = -ux * bendSign;

  const jointX = socket.x + (ux * cosA + nx * sinA) * L1;
  const jointY = socket.y + (uy * cosA + ny * sinA) * L1;

  // Fetlock sits 76% down the lower cannon bone with slight flexible pastern angle toward hoof
  const fetlockX = jointX + (fx - jointX) * 0.76 - 0.018 * amp;
  const fetlockY = jointY + (fy - jointY) * 0.76;

  const midZ = sideSign * 0.088;
  return {
    pts: [
      socket,
      { x: jointX, y: jointY, z: midZ },
      { x: fetlockX, y: fetlockY, z: midZ },
      { x: fx, y: fy, z: midZ },
    ],
    hoof: { x: fx, y: fy, z: midZ },
  };
}

/**
 * Fast 2D Andrew's monotone-chain convex hull for projecting a 3D lofted torso
 * into a single seamless, laterally flattened silhouette (zero circle seams!).
 */
function convexHull2D(points) {
  if (points.length <= 3) return points;
  const pts = points.slice().sort((a, b) => (a.x !== b.x ? a.x - b.x : a.y - b.y));
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

/**
 * Paint a living 3D-to-2D galloping spectral steppe horse + hooded Nazgûl-inspired wraith rider
 * using expressive calligraphic sumi-e ink strokes.
 *
 * Calibrated to game hex scale (~0.62 hexes long) so horses feel imposing vs. tiny villagers
 * while staying proportional to hex buildings & watchtowers.
 */
export function paintWraithHorseman(ctx, ox, oy, scale, {
  heading = 0,
  phase = 0,
  speed = 1.0,
  variant = 'skirmisher', // 'skirmisher' | 'lancer' | 'banner' | 'mist'
  looseness = 0.20,
  time = 0,
  seed = 101,
  hpFrac = 1.0,
} = {}) {
  const isHeavy = variant === 'lancer';
  const isBanner = variant === 'banner';
  const isMist = variant === 'mist';
  // True game-proportional rig scale (about half the original oversized draft)
  const rigScale = scale * (isHeavy || isBanner ? 0.63 : isMist ? 0.58 : 0.54);
  const s = rigScale / 44;
  const p = ((phase % 1) + 1) % 1;
  const gRad = p * Math.PI * 2;
  const amp = 0.2 + 0.8 * speed;

  // Spine vertical heave & pitch during gallop suspension vs. gather
  const heave = (Math.sin(gRad) * 0.065 + 0.03) * amp;
  const pitch = Math.cos(gRad) * 0.13 * amp;
  const neckNod = Math.sin(gRad - 0.8) * 0.065 * amp;

  const P = (lx, ly, lz, pitchMix = 1.0) => {
    const pm = pitch * pitchMix;
    const hm = heave * pitchMix;
    const dx = lx;
    const dy = ly - 0.50;
    const cp = Math.cos(pm);
    const sp = Math.sin(pm);
    const rlx = dx * cp - dy * sp;
    const rly = 0.50 + dx * sp + dy * cp + hm;
    return projectRigPoint(rlx, rly, lz, heading, ox, oy, rigScale);
  };

  // Unpitched ground-relative projection for shadows & hooves
  const PG = (lx, ly, lz) => projectRigPoint(lx, ly, lz, heading, ox, oy, rigScale);

  // 1. Soft misty spectral ink shadow wash beneath the galloping horse
  const shadowScale = 1 - heave * 1.4;
  const groundC = PG(0.02, 0, 0);
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  const sAng = Math.atan2(Math.sin(heading) * ISO_Y_SQUASH, Math.cos(heading));
  ctx.fillStyle = `rgba(32, 26, 28, ${(0.20 * shadowScale).toFixed(3)})`;
  ctx.beginPath();
  ctx.ellipse(
    groundC.x,
    groundC.y + 1.5 * s,
    rigScale * 0.54 * shadowScale,
    rigScale * 0.24 * shadowScale,
    sAng,
    0,
    Math.PI * 2
  );
  ctx.fill();
  ctx.restore();

  // Subtle tactical aura ring for War-Banner (+20% horde aura) and Mist-Weaver (arrow shroud)
  if (isBanner) {
    const pulse = 0.88 + Math.sin(time * 4.2 + seed) * 0.12;
    ctx.save();
    ctx.strokeStyle = `rgba(182, 34, 24, ${(0.30 * pulse).toFixed(3)})`;
    ctx.lineWidth = 1.5 * s;
    ctx.setLineDash([5 * s, 4 * s]);
    ctx.beginPath();
    ctx.ellipse(groundC.x, groundC.y + 1.5 * s, scale * 1.45, scale * 1.45 * ISO_Y_SQUASH, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  } else if (isMist) {
    const pulse = 0.85 + Math.sin(time * 2.8 + seed) * 0.15;
    ctx.save();
    const grad = ctx.createRadialGradient(
      groundC.x, groundC.y, scale * 0.18,
      groundC.x, groundC.y, scale * 1.65
    );
    grad.addColorStop(0, `rgba(116, 146, 166, ${(0.24 * pulse).toFixed(3)})`);
    grad.addColorStop(0.65, `rgba(156, 178, 192, ${(0.14 * pulse).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(156, 178, 192, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(groundC.x, groundC.y + 1.5 * s, scale * 1.65, scale * 1.65 * ISO_Y_SQUASH, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(104, 138, 158, ${(0.34 * pulse).toFixed(3)})`;
    ctx.lineWidth = 1.2 * s;
    ctx.setLineDash([4 * s, 5 * s]);
    ctx.stroke();
    ctx.restore();
  }

  // 2. Compute all 4 articulated equine legs using the EXACT same body pitch/heave at the sockets!
  const legSpecs = [
    { isFront: false, side: -1, offset: 0.00, id: 0 },
    { isFront: false, side: +1, offset: 0.18, id: 1 },
    { isFront: true,  side: -1, offset: 0.52, id: 2 },
    { isFront: true,  side: +1, offset: 0.72, id: 3 },
  ];

  const legs = legSpecs.map((spec) => {
    const leg = evalHorseLeg(spec.isFront, spec.side, (p + spec.offset) % 1, speed, time, seed);
    // Socket moves 100% locked to the pitched torso; knee blends 45%; fetlock/hoof stay ground-true
    const proj = leg.pts.map((pt, idx) => {
      const mix = idx === 0 ? 1.0 : idx === 1 ? 0.45 : idx === 2 ? 0.12 : 0.0;
      return P(pt.x, pt.y, pt.z, mix);
    });
    const avgDepth = (proj[0].depth + proj[1].depth + proj[2].depth) / 3;
    return { ...spec, proj, avgDepth };
  });

  const farLegs = legs.filter((l) => l.avgDepth < 0).sort((a, b) => a.avgDepth - b.avgDepth);
  const nearLegs = legs.filter((l) => l.avgDepth >= 0).sort((a, b) => a.avgDepth - b.avgDepth);

  // Draw a sleek, anatomically continuous leg flush with the horse's body (zero detached bars!)
  const drawLeg = (leg, isNear) => {
    const [p0, p1, p2, p3] = leg.proj;
    const upperCol = isNear ? 'rgba(20, 17, 20, 0.95)' : 'rgba(54, 48, 52, 0.74)';
    const lowerCol = isNear ? 'rgba(15, 13, 16, 0.96)' : 'rgba(46, 40, 44, 0.76)';

    // Smoothly tapered upper limb emerging flush from inside shoulder/haunch into knee/hock
    paintBrushStroke(ctx, [p0, p1], {
      width: (leg.isFront ? 3.5 : 4.2) * s * (isHeavy ? 1.08 : 1.0),
      color: upperCol,
      taperStart: 0.92,
      taperEnd: 0.46,
      looseness: looseness * 0.55,
      seed: seed + leg.id * 11,
    });
    // Smooth joint cap at knee/hock so bend never pinches or breaks
    ctx.save();
    ctx.fillStyle = upperCol;
    ctx.beginPath();
    ctx.arc(p1.x, p1.y, 1.35 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Slender sinewy lower cannon bone -> fetlock -> hoof
    paintBrushStroke(ctx, [p1, p2, p3], {
      width: 2.05 * s,
      color: lowerCol,
      taperStart: 0.78,
      taperEnd: 0.52,
      looseness: looseness * 0.45,
      seed: seed + leg.id * 11 + 3,
    });
    // Crisp dark ink hoof dot
    ctx.save();
    ctx.fillStyle = lowerCol;
    ctx.beginPath();
    ctx.arc(p3.x, p3.y, 1.35 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  // Draw far-side legs behind horse barrel
  for (const leg of farLegs) drawLeg(leg, false);

  // 3. Flowing ink tail (3 sweeping Xu Beihong dry-brush ribbons whipping behind the croup)
  for (let ti = 0; ti < 3; ti++) {
    const tailPts = [];
    const segs = 5;
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const waveY = Math.sin(gRad - u * 3.8 + ti * 0.9) * (0.06 + u * 0.09);
      const waveZ = Math.cos(gRad * 0.5 + u * 3.1 + ti * 1.4) * (0.03 + u * 0.08);
      tailPts.push(P(
        -0.40 - u * (0.40 + ti * 0.06),
        0.54 - u * 0.14 + waveY + (ti - 1) * 0.03,
        waveZ + (ti - 1) * 0.035
      ));
    }
    paintBrushStroke(ctx, tailPts, {
      width: (3.0 - ti * 0.65) * s,
      color: ti === 0 ? 'rgba(18, 16, 18, 0.90)' : `rgba(38, 34, 38, ${(0.62 - ti * 0.14).toFixed(2)})`,
      taperStart: 0.85,
      taperEnd: 0.06,
      looseness: looseness + 0.30,
      bristles: 2,
      seed: seed + 40 + ti,
    });
  }

  // 4. Sculpted TRUE-3D Laterally-Flattened Equine Torso (Unified Lofted Silhouette Hull!)
  // Project 5 sleek ribcage cross-sections (laterally narrow rz, deeper athletic chest/haunches ry)
  // and trace ONE unified smooth silhouette hull — zero visible circles or overlapping seams at any angle!
  const ribStations = [
    { lx: -0.39, cy: 0.49, ry: 0.105, rz: 0.082 }, // Tapered croup rear
    { lx: -0.25, cy: 0.49, ry: 0.138, rz: 0.102 }, // Muscular hindquarters
    { lx: -0.02, cy: 0.47, ry: 0.125, rz: 0.094 }, // Sleek athletic barrel
    { lx:  0.22, cy: 0.49, ry: 0.148, rz: 0.106 }, // Deep chest / shoulders
    { lx:  0.37, cy: 0.47, ry: 0.104, rz: 0.080 }, // Tapered chest front
  ];
  const cloud = [];
  const ringSteps = 12;
  for (const st of ribStations) {
    for (let k = 0; k < ringSteps; k++) {
      const a = (k / ringSteps) * Math.PI * 2;
      cloud.push(P(st.lx, st.cy + Math.sin(a) * st.ry, Math.cos(a) * st.rz));
    }
  }
  const hull = convexHull2D(cloud);
  if (hull.length >= 3) {
    ctx.save();
    ctx.fillStyle = 'rgba(20, 17, 20, 0.94)';
    ctx.beginPath();
    const n = hull.length;
    const firstMidX = (hull[n - 1].x + hull[0].x) * 0.5;
    const firstMidY = (hull[n - 1].y + hull[0].y) * 0.5;
    ctx.moveTo(firstMidX, firstMidY);
    for (let i = 0; i < n; i++) {
      const curr = hull[i];
      const next = hull[(i + 1) % n];
      ctx.quadraticCurveTo(curr.x, curr.y, (curr.x + next.x) * 0.5, (curr.y + next.y) * 0.5);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Connective side-profile ink contours along spine & belly for crisp calligraphic silhouette
  const croupTop = P(-0.34, 0.60, 0);
  const croupBack = P(-0.43, 0.49, 0);
  const backMid = P(-0.04, 0.55, 0);
  const withers = P(0.24, 0.62, 0);
  const chestFront = P(0.40, 0.47, 0);
  const brisket = P(0.24, 0.35, 0);
  const belly = P(-0.06, 0.36, 0);
  const flank = P(-0.28, 0.38, 0);

  // Subtle smoky silver-grey highlight along barrel spine so form reads cleanly at every angle
  ctx.save();
  ctx.strokeStyle = 'rgba(202, 194, 184, 0.24)';
  ctx.lineWidth = 1.5 * s;
  ctx.beginPath();
  ctx.moveTo(croupTop.x, croupTop.y);
  ctx.quadraticCurveTo(backMid.x, backMid.y + 1.0 * s, withers.x, withers.y);
  ctx.stroke();
  ctx.restore();

  paintBrushStroke(ctx, [croupBack, croupTop, backMid, withers], {
    width: 3.4 * s,
    color: 'rgba(16, 14, 16, 0.94)',
    taperStart: 0.7,
    taperEnd: 0.85,
    looseness: looseness * 0.7,
    seed: seed + 51,
  });
  paintBrushStroke(ctx, [withers, chestFront, brisket, belly, flank], {
    width: 2.9 * s,
    color: 'rgba(22, 19, 22, 0.90)',
    taperStart: 0.8,
    taperEnd: 0.4,
    looseness: looseness * 0.65,
    seed: seed + 52,
  });

  // 5. Arching Neck, Horse Skull, Ears & Streaming Ink Mane
  const neckBase = P(0.28, 0.56, 0);
  const neckCrest = P(0.45, 0.76 + neckNod * 0.5, 0);
  const poll = P(0.56, 0.87 + neckNod, 0);
  const muzzle = P(0.75, 0.67 + neckNod * 1.15, 0);
  const jaw = P(0.58, 0.68 + neckNod * 0.85, 0);
  const earL = P(0.54, 0.96 + neckNod, -0.045);
  const earR = P(0.54, 0.96 + neckNod, +0.045);

  // Tapered muscular neck
  paintBrushStroke(ctx, [neckBase, neckCrest, poll], {
    width: 7.4 * s,
    color: 'rgba(20, 17, 20, 0.95)',
    taperStart: 1.0,
    taperEnd: 0.56,
    looseness: looseness * 0.7,
    seed: seed + 55,
  });

  // Tapered noble equine head (poll -> muzzle, jaw accent, pricked ears)
  paintBrushStroke(ctx, [poll, muzzle], {
    width: 4.9 * s,
    color: 'rgba(16, 14, 16, 0.96)',
    taperStart: 0.95,
    taperEnd: 0.36,
    looseness: looseness * 0.45,
    seed: seed + 56,
  });
  paintBrushStroke(ctx, [jaw, muzzle], {
    width: 2.6 * s,
    color: 'rgba(22, 18, 22, 0.90)',
    taperStart: 0.85,
    taperEnd: 0.35,
    looseness: looseness * 0.4,
    seed: seed + 57,
  });
  // Pricked ears
  paintBrushStroke(ctx, [poll, earL], { width: 1.5 * s, color: 'rgba(18, 16, 18, 0.94)', taperEnd: 0.15, looseness: 0.1, seed: seed + 58 });
  paintBrushStroke(ctx, [poll, earR], { width: 1.5 * s, color: 'rgba(18, 16, 18, 0.94)', taperEnd: 0.15, looseness: 0.1, seed: seed + 59 });

  // Flowing mane strokes streaming back from neck crest
  for (let mi = 0; mi < 3; mi++) {
    const mu = mi / 2;
    const mx = 0.34 + mu * 0.18;
    const my = 0.68 + mu * 0.16 + neckNod * mu;
    const mStart = P(mx, my, 0);
    const mMid = P(mx - 0.14, my + 0.04 + Math.sin(gRad + mi) * 0.04, (mi - 1) * 0.04);
    const mEnd = P(mx - 0.27, my - 0.02 + Math.sin(gRad + mi + 1.1) * 0.05, (mi - 1) * 0.07);
    paintBrushStroke(ctx, [mStart, mMid, mEnd], {
      width: 2.1 * s,
      color: 'rgba(26, 22, 26, 0.72)',
      taperStart: 0.8,
      taperEnd: 0.08,
      looseness: looseness + 0.25,
      seed: seed + 61 + mi,
    });
  }

  // Faint crimson spectral glint on the horse's eye
  const eyePt = P(0.61, 0.80 + neckNod, Math.sin(heading) >= 0 ? -0.045 : 0.045);
  ctx.save();
  ctx.fillStyle = 'rgba(208, 42, 30, 0.85)';
  ctx.beginPath();
  ctx.arc(eyePt.x, eyePt.y, 1.05 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 6. Near-side legs in front of torso
  for (const leg of nearLegs) drawLeg(leg, true);

  // 7. Shadowy Hooded Wraith Rider (Nazgûl-like hunched steppe phantom!)
  const riderBob = Math.sin(gRad - 0.4) * 0.03 * amp;
  const seat = P(0.02, 0.58 + riderBob, 0);
  const torsoTop = P(0.14, 0.88 + riderBob, 0);
  const hoodBack = P(0.10, 1.06 + riderBob, 0);
  const hoodTip = P(0.24, 1.04 + riderBob, 0);
  const shoulderL = P(0.12, 0.85 + riderBob, -0.14);
  const shoulderR = P(0.12, 0.85 + riderBob, +0.14);

  // Billowing tattered spectral cloak streaming behind the rider (3 layered sumi-e ribbons)
  for (let ci = 0; ci < 3; ci++) {
    const zOff = (ci - 1) * 0.11;
    const cloakPts = [];
    const segs = 5;
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const flutterY = Math.sin(time * 8.5 - u * 4.5 + ci * 1.4 + seed) * (0.04 + u * 0.08);
      const flutterZ = Math.cos(time * 6.2 - u * 3.8 + ci * 1.9 + seed) * (0.03 + u * 0.09);
      cloakPts.push(P(
        0.10 - u * (0.64 + (ci === 1 ? 0.16 : 0)),
        0.86 - u * (0.20 + ci * 0.04) + flutterY + riderBob,
        zOff * (1 + u * 0.8) + flutterZ
      ));
    }
    paintBrushStroke(ctx, cloakPts, {
      width: (ci === 1 ? 6.2 : 4.2) * s,
      color: ci === 1 ? 'rgba(18, 15, 20, 0.84)' : 'rgba(32, 26, 34, 0.64)',
      taperStart: 0.9,
      taperEnd: 0.05,
      looseness: looseness + 0.35,
      bristles: 2,
      seed: seed + 80 + ci,
    });
  }

  // Draped hooded cloak silhouette (broad dark shoulders tapering to pointed wraith cowl)
  ctx.save();
  ctx.fillStyle = 'rgba(14, 12, 16, 0.94)';
  ctx.beginPath();
  ctx.moveTo(seat.x - 4 * s, seat.y + 2 * s);
  ctx.lineTo(shoulderL.x, shoulderL.y);
  ctx.quadraticCurveTo(hoodBack.x, hoodBack.y - 2 * s, hoodTip.x, hoodTip.y);
  ctx.lineTo(shoulderR.x, shoulderR.y);
  ctx.lineTo(seat.x + 4 * s, seat.y + 2 * s);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  paintBrushStroke(ctx, [seat, torsoTop, hoodBack, hoodTip], {
    width: 4.8 * s,
    color: 'rgba(10, 8, 12, 0.96)',
    taperStart: 0.95,
    taperEnd: 0.30,
    looseness: looseness * 0.55,
    seed: seed + 86,
  });

  // Glowing vermilion (or ghostly pale-indigo for Mist-Weaver) wraith eye-slit peering from inside the dark hood!
  const cowlEye = P(0.21, 0.98 + riderBob, 0);
  ctx.save();
  ctx.fillStyle = isMist ? '#5ea4c8' : '#d6281c';
  ctx.beginPath();
  ctx.arc(cowlEye.x, cowlEye.y, 1.75 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = isMist ? '#dcf6ff' : '#ff9860';
  ctx.beginPath();
  ctx.arc(cowlEye.x, cowlEye.y, 0.75 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 8. Variant Weaponry: Banner Standard | Mist Censer | Crowned Lance | Composite Horse-Bow
  if (isBanner) {
    // Tall lacquered steppe war-standard pole rising high above the rider
    const poleBase = P(0.06, 0.56 + riderBob, 0.16);
    const poleMid = P(0.08, 1.28 + riderBob, 0.16);
    const poleTop = P(0.10, 2.02 + riderBob, 0.16);
    paintBrushStroke(ctx, [poleBase, poleMid, poleTop], {
      width: 2.2 * s,
      color: 'rgba(22, 16, 16, 0.96)',
      taperStart: 0.9,
      taperEnd: 0.35,
      looseness: looseness * 0.25,
      seed: seed + 91,
    });
    // Cross-bar & twin yak-tail horsehair tassels at the finial
    const barL = P(0.04, 1.92 + riderBob, 0.04);
    const barR = P(0.14, 1.92 + riderBob, 0.28);
    paintBrushStroke(ctx, [barL, barR], {
      width: 1.7 * s,
      color: 'rgba(28, 22, 20, 0.95)',
      taperStart: 0.6,
      taperEnd: 0.6,
      looseness: 0.1,
      seed: seed + 92,
    });
    // Wide billowing vermilion-and-charcoal war-banner streaming behind
    for (let bi = 0; bi < 3; bi++) {
      const yOff = bi * 0.15;
      const bPts = [];
      for (let i = 0; i <= 5; i++) {
        const u = i / 5;
        bPts.push(P(
          0.10 - u * 0.76,
          1.88 - yOff - u * 0.12 + Math.sin(time * 9.5 - u * 4.8 + bi * 0.7 + seed) * 0.08 * u + riderBob,
          0.16 + Math.cos(time * 7.2 - u * 3.5 + bi) * 0.06 * u
        ));
      }
      paintBrushStroke(ctx, bPts, {
        width: (bi === 1 ? 5.6 : 3.8) * s,
        color: bi === 1 ? 'rgba(182, 30, 22, 0.92)' : 'rgba(148, 22, 18, 0.80)',
        taperStart: 0.95,
        taperEnd: 0.12,
        looseness: looseness + 0.18,
        seed: seed + 93 + bi,
      });
    }
    // Gold war-ring finial atop the banner pole
    ctx.save();
    ctx.strokeStyle = '#d49a24';
    ctx.lineWidth = 1.4 * s;
    ctx.beginPath();
    ctx.arc(poleTop.x, poleTop.y - 1.5 * s, 2.5 * s, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  } else if (isMist) {
    // Gnarled shamanic censer staff emitting pale indigo ink-mist coils
    const staffBot = P(0.08, 0.56 + riderBob, 0.16);
    const staffTop = P(0.24, 1.48 + riderBob, 0.18);
    paintBrushStroke(ctx, [staffBot, staffTop], {
      width: 1.9 * s,
      color: 'rgba(32, 40, 48, 0.92)',
      taperStart: 0.8,
      taperEnd: 0.45,
      looseness: looseness * 0.4,
      seed: seed + 91,
    });
    // Hanging iron incense censer glowing with misty teal embers
    const censerPt = P(0.28, 1.38 + riderBob + Math.sin(time * 4 + seed) * 0.03, 0.20);
    ctx.save();
    ctx.fillStyle = '#38586e';
    ctx.beginPath();
    ctx.arc(censerPt.x, censerPt.y, 2.6 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#9fe2f5';
    ctx.beginPath();
    ctx.arc(censerPt.x, censerPt.y, 1.2 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // Swirling sumi-e mist ribbons rising from the censer
    for (let mi = 0; mi < 2; mi++) {
      const mPts = [];
      for (let i = 0; i <= 5; i++) {
        const u = i / 5;
        mPts.push(P(
          0.26 - u * 0.55,
          1.40 + u * 0.34 + Math.sin(time * 5.0 - u * 4.2 + mi * 2.1 + seed) * 0.09 + riderBob,
          0.18 + Math.cos(time * 4.4 - u * 3.6 + mi) * 0.12
        ));
      }
      paintBrushStroke(ctx, mPts, {
        width: (mi === 0 ? 4.4 : 3.2) * s,
        color: mi === 0 ? 'rgba(136, 172, 192, 0.54)' : 'rgba(186, 210, 224, 0.42)',
        taperStart: 0.4,
        taperEnd: 0.05,
        looseness: looseness + 0.3,
        seed: seed + 95 + mi,
      });
    }
  } else if (isHeavy) {
    // Jagged iron Nazgûl-like crown spikes above the hood
    for (let k = -1; k <= 1; k++) {
      const cb = P(0.15 + k * 0.03, 1.07 + riderBob, k * 0.04);
      const ct = P(0.16 + k * 0.04, 1.19 + (k === 0 ? 0.04 : 0) + riderBob, k * 0.05);
      paintBrushStroke(ctx, [cb, ct], {
        width: 1.5 * s,
        color: 'rgba(26, 22, 26, 0.95)',
        taperStart: 0.9,
        taperEnd: 0.1,
        looseness: 0.1,
        seed: seed + 90 + k,
      });
    }
    // Long couched steppe war-lance with fluttering vermilion pennant
    const lanceButt = P(-0.32, 0.74 + riderBob, 0.18);
    const lanceHand = P(0.26, 0.84 + riderBob, 0.18);
    const lanceTip = P(1.18, 0.98 + riderBob, 0.16);
    paintBrushStroke(ctx, [lanceButt, lanceHand, lanceTip], {
      width: 2.0 * s,
      color: 'rgba(20, 16, 16, 0.95)',
      taperStart: 0.75,
      taperEnd: 0.25,
      looseness: looseness * 0.3,
      seed: seed + 95,
    });
    // Fluttering vermilion war-pennant ribbon behind the lance tip
    const penPts = [];
    for (let i = 0; i <= 4; i++) {
      const u = i / 4;
      penPts.push(P(
        0.96 - u * 0.38,
        0.95 - u * 0.06 + Math.sin(time * 11 - u * 4 + seed) * 0.06 * u + riderBob,
        0.16 + Math.cos(time * 9 - u * 3) * 0.04 * u
      ));
    }
    paintBrushStroke(ctx, penPts, {
      width: 3.1 * s,
      color: 'rgba(176, 34, 24, 0.90)',
      taperStart: 0.9,
      taperEnd: 0.08,
      looseness: looseness + 0.15,
      seed: seed + 96,
    });
  } else {
    // Recurved Mongolian composite horse-bow held ready in front of the rider
    const handF = P(0.38, 0.84 + riderBob, 0.12);
    const bowTop = P(0.32, 1.08 + riderBob, 0.14);
    const bowBot = P(0.32, 0.62 + riderBob, 0.14);
    paintBrushStroke(ctx, [bowTop, handF, bowBot], {
      width: 1.8 * s,
      color: 'rgba(34, 22, 16, 0.92)',
      taperStart: 0.5,
      taperEnd: 0.5,
      looseness: looseness * 0.25,
      seed: seed + 98,
    });
    // Crisp bowstring & arrow glint
    ctx.save();
    ctx.strokeStyle = 'rgba(72, 62, 54, 0.55)';
    ctx.lineWidth = 0.8 * s;
    ctx.beginPath();
    ctx.moveTo(bowTop.x, bowTop.y);
    ctx.lineTo(bowBot.x, bowBot.y);
    ctx.stroke();
    ctx.restore();
  }

  // Subtle wounded vermilion ink-bleed mark if damaged
  if (hpFrac < 0.99) {
    const barW = 22 * s;
    const bx = ox - barW * 0.5;
    const by = oy - rigScale * 1.18;
    ctx.save();
    ctx.fillStyle = 'rgba(32, 26, 22, 0.28)';
    ctx.fillRect(bx, by, barW, 2.5 * s);
    ctx.fillStyle = '#b8241c';
    ctx.fillRect(bx, by, barW * Math.max(0, hpFrac), 2.5 * s);
    ctx.restore();
  }
}

/**
 * Paint an Act III Spectral Siege Cart (traction trebuchet / Huíhuí Pào timber engine)
 * creeping across the wasteland on iron-rimmed ink wheels, with a swinging throwing arm
 * that snaps forward to hurl burning charcoal boulders at distant Watchtowers.
 */
export function paintSpectralSiegeCart(ctx, ox, oy, scale, {
  heading = 0,
  phase = 0,
  firing = 0, // 0..1 recoil/throw animation when launching a boulder
  looseness = 0.20,
  time = 0,
  seed = 404,
  hpFrac = 1.0,
} = {}) {
  const rigScale = scale * 0.76;
  const s = rigScale / 44;
  const P = (lx, ly, lz) => projectRigPoint(lx, ly, lz, heading, ox, oy, rigScale);

  // 1. Heavy rectangular ink ground shadow beneath the timber chassis
  const groundC = P(0, 0, 0);
  const sAng = Math.atan2(Math.sin(heading) * ISO_Y_SQUASH, Math.cos(heading));
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = 'rgba(28, 22, 22, 0.26)';
  ctx.beginPath();
  ctx.ellipse(groundC.x, groundC.y + 2 * s, rigScale * 0.64, rigScale * 0.34, sAng, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Helper for spoked ink wheels at local chassis corners
  const wheelRot = phase * Math.PI * 2;
  const drawWheel = (lx, lz, wSeed) => {
    const c = P(lx, 0.20, lz);
    const r = 7.4 * s;
    ctx.save();
    ctx.strokeStyle = 'rgba(20, 16, 16, 0.95)';
    ctx.lineWidth = 2.4 * s;
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, r, r * 0.78, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(64, 48, 38, 0.85)';
    ctx.lineWidth = 1.2 * s;
    for (let k = 0; k < 4; k++) {
      const a = wheelRot + (k * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(c.x - Math.cos(a) * r * 0.9, c.y - Math.sin(a) * r * 0.7);
      ctx.lineTo(c.x + Math.cos(a) * r * 0.9, c.y + Math.sin(a) * r * 0.7);
      ctx.stroke();
    }
    ctx.fillStyle = '#a8261a';
    ctx.beginPath();
    ctx.arc(c.x, c.y, 1.8 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  // Sort wheels by isometric depth so far wheels draw behind the timber frame
  const wheelSpecs = [
    { lx: -0.34, lz: -0.30, id: 1 },
    { lx: 0.34, lz: -0.30, id: 2 },
    { lx: -0.34, lz: 0.30, id: 3 },
    { lx: 0.34, lz: 0.30, id: 4 },
  ].map((w) => ({ ...w, depth: P(w.lx, 0.20, w.lz).depth })).sort((a, b) => a.depth - b.depth);

  // Far-side wheels
  for (const w of wheelSpecs.slice(0, 2)) drawWheel(w.lx, w.lz, seed + w.id);

  // 2. Heavy dark-charred timber deck & crossbeams
  const fl = P(0.46, 0.24, -0.26);
  const fr = P(0.46, 0.24, 0.26);
  const br = P(-0.46, 0.24, 0.26);
  const bl = P(-0.46, 0.24, -0.26);

  ctx.save();
  ctx.fillStyle = 'rgba(38, 30, 26, 0.92)';
  ctx.beginPath();
  ctx.moveTo(fl.x, fl.y);
  ctx.lineTo(fr.x, fr.y);
  ctx.lineTo(br.x, br.y);
  ctx.lineTo(bl.x, bl.y);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  paintBrushStroke(ctx, [fl, fr, br, bl, fl], {
    width: 2.6 * s,
    color: 'rgba(18, 14, 14, 0.96)',
    taperStart: 0.85,
    taperEnd: 0.85,
    looseness: looseness * 0.35,
    seed: seed + 10,
  });

  // 3. Tall A-frame timber trestle supporting the trebuchet axle
  const axleL = P(0.04, 0.96, -0.18);
  const axleR = P(0.04, 0.96, 0.18);
  const axleC = P(0.04, 0.96, 0);

  // Far A-frame struts
  paintBrushStroke(ctx, [P(-0.34, 0.26, -0.24), axleL, P(0.36, 0.26, -0.24)], {
    width: 3.1 * s,
    color: 'rgba(26, 20, 18, 0.94)',
    taperStart: 0.9,
    taperEnd: 0.9,
    looseness: looseness * 0.3,
    seed: seed + 14,
  });

  // 4. Pivoting traction-trebuchet throwing arm (cocks back at rest, snaps high forward on firing)
  const throwSnap = firing > 0 ? Math.sin(Math.min(1, firing) * Math.PI) : 0;
  // Arm angle: resting cocked back (~-0.38 rad), snapping forward/upward (+1.35 rad)
  const armAngle = -0.35 + throwSnap * 1.55 + Math.sin(time * 2.4 + seed) * 0.04;
  const armBackLen = 0.88;
  const armFrontLen = 0.44;
  const armTail = P(
    0.04 - Math.cos(armAngle) * armBackLen,
    0.96 + Math.sin(armAngle) * armBackLen,
    0
  );
  const armTip = P(
    0.04 + Math.cos(armAngle) * armFrontLen,
    0.96 - Math.sin(armAngle) * armFrontLen,
    0
  );

  // Hanging traction ropes on the short pulling end (Chinese Huíhuí / Xūanfēng Pào silhouette!)
  for (let ri = -1; ri <= 1; ri++) {
    const ropeEnd = P(
      0.04 + Math.cos(armAngle) * armFrontLen - 0.08 + ri * 0.08,
      0.34,
      ri * 0.08
    );
    paintBrushStroke(ctx, [armTip, ropeEnd], {
      width: 1.2 * s,
      color: 'rgba(72, 60, 48, 0.78)',
      taperStart: 0.8,
      taperEnd: 0.4,
      looseness: 0.2,
      seed: seed + 20 + ri,
    });
  }

  // Main long throwing beam
  paintBrushStroke(ctx, [armTail, axleC, armTip], {
    width: 3.6 * s,
    color: 'rgba(20, 15, 14, 0.98)',
    taperStart: 0.55,
    taperEnd: 0.95,
    looseness: looseness * 0.25,
    seed: seed + 24,
  });

  // Glowing burning charcoal boulder cradled in the sling when cocked!
  if (throwSnap < 0.45) {
    ctx.save();
    ctx.fillStyle = '#241a18';
    ctx.beginPath();
    ctx.arc(armTail.x, armTail.y, 4.2 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e0421e';
    ctx.beginPath();
    ctx.arc(armTail.x, armTail.y - 0.8 * s, 2.2 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Near A-frame struts & horizontal axle beam
  paintBrushStroke(ctx, [P(-0.34, 0.26, 0.24), axleR, P(0.36, 0.26, 0.24)], {
    width: 3.3 * s,
    color: 'rgba(22, 16, 15, 0.96)',
    taperStart: 0.9,
    taperEnd: 0.9,
    looseness: looseness * 0.3,
    seed: seed + 28,
  });
  paintBrushStroke(ctx, [axleL, axleR], {
    width: 2.8 * s,
    color: 'rgba(130, 32, 22, 0.90)',
    taperStart: 0.8,
    taperEnd: 0.8,
    looseness: 0.1,
    seed: seed + 29,
  });

  // Ghostly hooded ink crew silhouette hunched by the traction ropes
  const crewBase = P(0.24, 0.28, 0.08);
  const crewHead = P(0.26, 0.64, 0.08);
  paintBrushStroke(ctx, [crewBase, crewHead], {
    width: 4.5 * s,
    color: 'rgba(18, 15, 20, 0.88)',
    taperStart: 0.95,
    taperEnd: 0.35,
    looseness: 0.25,
    seed: seed + 32,
  });
  ctx.save();
  ctx.fillStyle = '#d6281c';
  ctx.beginPath();
  ctx.arc(crewHead.x + 0.8 * s, crewHead.y + 1.0 * s, 1.3 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Near-side wheels in front of the chassis
  for (const w of wheelSpecs.slice(2)) drawWheel(w.lx, w.lz, seed + w.id);

  // Wounded vermilion HP bar
  if (hpFrac < 0.99) {
    const barW = 28 * s;
    const bx = ox - barW * 0.5;
    const by = oy - rigScale * 1.48;
    ctx.save();
    ctx.fillStyle = 'rgba(32, 26, 22, 0.32)';
    ctx.fillRect(bx, by, barW, 3.0 * s);
    ctx.fillStyle = '#b8241c';
    ctx.fillRect(bx, by, barW * Math.max(0, hpFrac), 3.0 * s);
    ctx.restore();
  }
}

// Role mineral-wash tints (computed through Kubelka–Munk pigments over Arches paper)
const ROLE_HAT_RECIPES = {
  harvest:  [['viridian', 0.26], ['hansa_yellow', 0.22]],
  build:    [['yellow_ochre', 0.36], ['burnt_sienna', 0.18]],
  garrison: [['alizarin_crimson', 0.34], ['burnt_sienna', 0.18]],
  pikeman:  [['alizarin_crimson', 0.44], ['paynes_grey', 0.20]],
  scholar:  [['french_ultramarine', 0.30], ['viridian', 0.18]],
};

/**
 * Paint a delicate 3D-to-2D articulated Ink Villager or Pikeman on the Xuan paper.
 */
export function paintInkVillager(ctx, ox, oy, scale, {
  heading = 0,
  phase = 0,
  role = 'harvest', // 'harvest' | 'build' | 'garrison' | 'pikeman' | 'scholar'
  carry = 'none',   // 'none' | 'grain' | 'stone' | 'jade' | 'scroll'
  action = 'walk',  // 'walk' | 'work' | 'fight' | 'idle'
  looseness = 0.15,
  time = 0,
  seed = 202,
} = {}) {
  const rigScale = scale * 0.50;
  const s = rigScale / 44;
  const isPike = role === 'pikeman';
  const pRad = phase * Math.PI * 2;
  const stride = action === 'walk' ? Math.sin(pRad) : action === 'fight' ? Math.sin(pRad) * 0.45 : 0;
  const bob = action === 'walk' ? Math.abs(Math.cos(pRad)) * 0.045 : action === 'work' ? Math.sin(pRad * 2) * 0.04 : 0;
  const lean = action === 'fight' ? 0.10 + Math.max(0, Math.sin(pRad)) * 0.12 : action === 'work' ? 0.08 : 0.04;

  const P = (lx, ly, lz) => projectRigPoint(lx, ly, lz, heading, ox, oy, rigScale);

  // 1. Delicate ground contact shadow wash
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = 'rgba(48, 38, 30, 0.18)';
  ctx.beginPath();
  ctx.ellipse(ox, oy + 1 * s, 9.5 * s, 9.5 * s * ISO_Y_SQUASH, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 2. Depth-sorted striding ink legs
  const legData = [-1, 1].map((side) => {
    const swing = stride * side * 0.16;
    const lift = action === 'walk' ? Math.max(0, Math.cos(pRad + (side < 0 ? 0 : Math.PI))) * 0.07 : 0;
    const hip = P(0, 0.24 + bob, side * 0.065);
    const foot = P(swing, 0.01 + lift, side * 0.07);
    return { side, hip, foot, depth: (hip.depth + foot.depth) * 0.5 };
  }).sort((a, b) => a.depth - b.depth);

  for (const l of legData) {
    paintBrushStroke(ctx, [l.hip, l.foot], {
      width: 2.3 * s,
      color: l.depth < 0 ? 'rgba(54, 46, 38, 0.78)' : 'rgba(26, 22, 18, 0.94)',
      taperStart: 0.9,
      taperEnd: 0.55,
      looseness: looseness * 0.5,
      seed: seed + (l.side < 0 ? 1 : 2),
    });
  }

  // 3. Swaying Chinese Tunic / Robe Body
  const waistL = P(-0.02, 0.20 + bob, -0.10);
  const waistR = P(-0.02, 0.20 + bob, +0.10);
  const neck = P(lean, 0.48 + bob, 0);
  const shL = P(lean * 0.8, 0.44 + bob, -0.11);
  const shR = P(lean * 0.8, 0.44 + bob, +0.11);

  const robeFill = isPike
    ? kmRgbCss([['paynes_grey', 0.45], ['burnt_sienna', 0.14]], 0.92)
    : role === 'scholar'
      ? kmRgbCss([['french_ultramarine', 0.24], ['paynes_grey', 0.16]], 0.90)
      : kmRgbCss([['yellow_ochre', 0.16], ['paynes_grey', 0.12]], 0.90);

  ctx.save();
  ctx.fillStyle = robeFill;
  ctx.beginPath();
  ctx.moveTo(waistL.x, waistL.y);
  ctx.lineTo(shL.x, shL.y);
  ctx.lineTo(neck.x, neck.y);
  ctx.lineTo(shR.x, shR.y);
  ctx.lineTo(waistR.x, waistR.y);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Crisp calligraphic tunic contour + sash accent
  paintBrushStroke(ctx, [waistL, shL, neck, shR, waistR], {
    width: 1.7 * s,
    color: 'rgba(28, 22, 18, 0.90)',
    looseness: looseness * 0.45,
    seed: seed + 5,
  });

  if (isPike || role === 'garrison') {
    // Vermilion silk waist sash fluttering slightly behind
    const sashA = P(-0.04, 0.27 + bob, -0.09);
    const sashB = P(0.06, 0.27 + bob, 0.09);
    paintBrushStroke(ctx, [sashA, sashB], {
      width: 2.3 * s,
      color: 'rgba(176, 36, 26, 0.90)',
      looseness: looseness * 0.4,
      seed: seed + 6,
    });
  }

  // 4. Arms, Carried Cargo, Builder's Calligraphy Brush, or Long Lunging Halberd Pike!
  const isWorkingBuilder = role === 'build' && action === 'work';
  const armSwing = action === 'walk' ? -stride * 0.14 : action === 'work' ? Math.sin(pRad * 2) * 0.14 : 0;
  const handL = P(lean + 0.15 + (carry !== 'none' ? 0.05 : armSwing), 0.34 + bob, -0.11);
  const handR = P(lean + 0.15 + (carry !== 'none' ? 0.05 : -armSwing), 0.34 + bob, +0.11);

  if (isWorkingBuilder) {
    // Builder painting the frontier tile up with a long bamboo calligraphy brush!
    const sweep = Math.sin(pRad * 2) * 0.22;
    const dip = Math.cos(pRad * 2) * 0.06;
    const gripL = P(lean + 0.14, 0.36 + bob, -0.05 + sweep * 0.35);
    const gripR = P(lean + 0.22, 0.34 + bob, 0.06 + sweep * 0.45);
    const handleTop = P(lean + 0.04, 0.56 + bob, -0.06 + sweep * 0.15);
    const brushTip = P(lean + 0.40 + dip, 0.04, 0.08 + sweep);

    paintBrushStroke(ctx, [shL, gripL], { width: 1.7 * s, color: 'rgba(34, 26, 20, 0.88)', looseness: looseness * 0.4, seed: seed + 15 });
    paintBrushStroke(ctx, [shR, gripR], { width: 1.7 * s, color: 'rgba(34, 26, 20, 0.88)', looseness: looseness * 0.4, seed: seed + 16 });
    // Bamboo brush shaft
    paintBrushStroke(ctx, [handleTop, gripL, gripR, brushTip], {
      width: 1.8 * s,
      color: 'rgba(92, 62, 28, 0.94)',
      taperStart: 0.55,
      taperEnd: 0.75,
      looseness: looseness * 0.25,
      seed: seed + 17,
    });
    // Ink-loaded goat-hair brush tuft touching the paper
    ctx.save();
    ctx.fillStyle = 'rgba(24, 20, 20, 0.94)';
    ctx.beginPath();
    ctx.ellipse(brushTip.x, brushTip.y + 1.2 * s, 2.4 * s, 3.2 * s, sweep * 1.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (isPike) {
    // Thrust lunge along heading when fighting!
    const thrust = action === 'fight' ? Math.max(0, Math.sin(pRad)) * 0.28 : 0.04;
    const pikeButt = P(-0.28 + thrust, 0.28 + bob, 0.13);
    const pikeGrip = P(0.16 + thrust, 0.36 + bob, 0.12);
    const pikeTip = P(0.70 + thrust, 0.52 + bob - thrust * 0.16, 0.10);

    paintBrushStroke(ctx, [shR, pikeGrip], { width: 1.9 * s, color: 'rgba(28, 22, 18, 0.88)', looseness: looseness * 0.4, seed: seed + 10 });
    paintBrushStroke(ctx, [pikeButt, pikeGrip, pikeTip], {
      width: 1.9 * s,
      color: 'rgba(46, 32, 20, 0.94)',
      taperStart: 0.75,
      taperEnd: 0.4,
      looseness: looseness * 0.2,
      seed: seed + 11,
    });
    // Gleaming ink-wash steel halberd spearhead + crimson silk tassel
    const bladeEnd = P(0.84 + thrust, 0.56 + bob - thrust * 0.18, 0.095);
    paintBrushStroke(ctx, [pikeTip, bladeEnd], {
      width: 3.0 * s,
      color: 'rgba(232, 236, 238, 0.95)',
      taperStart: 0.9,
      taperEnd: 0.1,
      looseness: 0.05,
      seed: seed + 12,
    });
    paintBrushStroke(ctx, [pikeTip, bladeEnd], {
      width: 1.2 * s,
      color: 'rgba(34, 38, 42, 0.92)',
      taperStart: 0.8,
      taperEnd: 0.1,
      looseness: 0.05,
      seed: seed + 13,
    });
    // Crimson spear tassel fluttering just beneath the blade
    const tasEnd = P(0.62 + thrust, 0.41 + bob + Math.sin(time * 9 + seed) * 0.04, 0.11);
    paintBrushStroke(ctx, [pikeTip, tasEnd], {
      width: 2.4 * s,
      color: 'rgba(182, 34, 24, 0.92)',
      taperStart: 0.9,
      taperEnd: 0.12,
      looseness: looseness + 0.2,
      seed: seed + 14,
    });
  } else {
    paintBrushStroke(ctx, [shL, handL], { width: 1.7 * s, color: 'rgba(34, 26, 20, 0.86)', looseness: looseness * 0.4, seed: seed + 15 });
    paintBrushStroke(ctx, [shR, handR], { width: 1.7 * s, color: 'rgba(34, 26, 20, 0.86)', looseness: looseness * 0.4, seed: seed + 16 });

    if (carry !== 'none') {
      const cPt = P(lean + 0.22, 0.36 + bob, 0);
      ctx.save();
      if (carry === 'grain') {
        // Golden millet sheaf bundle
        ctx.fillStyle = kmRgbCss([['hansa_yellow', 0.45], ['yellow_ochre', 0.28]], 0.95);
        ctx.strokeStyle = 'rgba(72, 50, 20, 0.82)';
        ctx.lineWidth = 1.0 * s;
        ctx.beginPath();
        ctx.ellipse(cPt.x, cPt.y, 5.2 * s, 3.6 * s, -0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (carry === 'stone') {
        // Small dark-ink slate rocks (unobtrusive, matching quarry stones)
        ctx.fillStyle = 'rgba(30, 28, 30, 0.90)';
        ctx.beginPath();
        ctx.ellipse(cPt.x - 1.5 * s, cPt.y + 0.6 * s, 3.0 * s, 2.1 * s, -0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(50, 48, 52, 0.86)';
        ctx.beginPath();
        ctx.ellipse(cPt.x + 2.0 * s, cPt.y - 0.8 * s, 2.3 * s, 1.7 * s, 0.3, 0, Math.PI * 2);
        ctx.fill();
      } else if (carry === 'jade' || carry === 'iron' || carry === 'cinnabar' || carry === 'star_iron') {
        // Luminous jade, burnished iron, or celestial star-iron crystal prism
        ctx.fillStyle = carry === 'star_iron' ? '#2d4c96' : (carry === 'iron' || carry === 'cinnabar') ? '#7c5330' : '#1e8c62';
        ctx.strokeStyle = carry === 'star_iron' ? 'rgba(246, 208, 92, 0.95)' : 'rgba(244, 248, 240, 0.85)';
        ctx.lineWidth = 1.0 * s;
        ctx.beginPath();
        ctx.moveTo(cPt.x, cPt.y - 5.5 * s);
        ctx.lineTo(cPt.x + 3.8 * s, cPt.y);
        ctx.lineTo(cPt.x, cPt.y + 4.5 * s);
        ctx.lineTo(cPt.x - 3.8 * s, cPt.y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (carry === 'scroll') {
        // Rolled ivory imperial scroll with vermilion ribbon
        ctx.fillStyle = '#f5ecd8';
        ctx.strokeStyle = 'rgba(42, 32, 22, 0.85)';
        ctx.lineWidth = 0.9 * s;
        ctx.fillRect(cPt.x - 4.8 * s, cPt.y - 2.2 * s, 9.6 * s, 4.4 * s);
        ctx.strokeRect(cPt.x - 4.8 * s, cPt.y - 2.2 * s, 9.6 * s, 4.4 * s);
        ctx.fillStyle = '#b8261e';
        ctx.fillRect(cPt.x - 0.9 * s, cPt.y - 2.4 * s, 1.8 * s, 4.8 * s);
      }
      ctx.restore();
    }
  }

  // 5. Head & Iconic Conical Bamboo Douli Hat (tinted subtly per role via Kubelka–Munk pigment)
  const head = P(lean + 0.02, 0.54 + bob, 0);
  const hatApex = P(lean + 0.02, 0.68 + bob, 0);
  const brimL = P(lean + 0.02, 0.56 + bob, -0.22);
  const brimR = P(lean + 0.02, 0.56 + bob, +0.22);
  const brimF = P(lean + 0.22, 0.55 + bob, 0);
  const brimB = P(lean - 0.18, 0.57 + bob, 0);

  // Subtle ink head dot under brim
  ctx.save();
  ctx.fillStyle = 'rgba(34, 26, 20, 0.85)';
  ctx.beginPath();
  ctx.arc(head.x, head.y, 2.8 * s, 0, Math.PI * 2);
  ctx.fill();

  // Conical bamboo hat wash
  const recipe = ROLE_HAT_RECIPES[role] || ROLE_HAT_RECIPES.harvest;
  const rx = 9.8 * s;
  const ry = 9.8 * s * ISO_Y_SQUASH * 0.82;
  ctx.fillStyle = kmRgbCss(recipe, 0.94);
  ctx.beginPath();
  ctx.moveTo(head.x - rx, head.y - 0.5 * s);
  ctx.quadraticCurveTo(hatApex.x - rx * 0.25, hatApex.y + 1.5 * s, hatApex.x, hatApex.y);
  ctx.quadraticCurveTo(hatApex.x + rx * 0.25, hatApex.y + 1.5 * s, head.x + rx, head.y - 0.5 * s);
  ctx.ellipse(head.x, head.y - 0.5 * s, rx, ry, 0, 0, Math.PI);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Delicate hand-inked hat crown & rim
  paintBrushStroke(ctx, [
    { x: head.x - rx, y: head.y - 0.5 * s },
    { x: hatApex.x, y: hatApex.y },
    { x: head.x + rx, y: head.y - 0.5 * s },
  ], { width: 1.5 * s, color: 'rgba(26, 20, 16, 0.92)', looseness: looseness * 0.35, seed: seed + 20 });

  ctx.save();
  ctx.strokeStyle = 'rgba(26, 20, 16, 0.72)';
  ctx.lineWidth = 1.0 * s;
  ctx.beginPath();
  ctx.ellipse(head.x, head.y - 0.5 * s, rx, ry, 0, 0, Math.PI);
  ctx.stroke();
  ctx.restore();

  // Ignore unused brim helper vars lint-cleanly by using subtle top-knot finial for pikeman/scholar
  if (isPike) {
    ctx.save();
    ctx.fillStyle = '#b8241c';
    ctx.beginPath();
    ctx.arc(hatApex.x, hatApex.y - 1.2 * s, 1.8 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (role === 'scholar') {
    void brimL; void brimR; void brimF; void brimB;
    ctx.save();
    ctx.fillStyle = '#d49a1e';
    ctx.beginPath();
    ctx.arc(hatApex.x, hatApex.y - 1.0 * s, 1.5 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

/**
 * Paint a delicate 3D-to-2D gliding Canal Sampan boat with ribbed bamboo junk sail,
 * tiny seated boatman, cargo bundle, and pale-gouache wake curls.
 */
export function paintInkSampan(ctx, ox, oy, scale, {
  heading = 0,
  time = 0,
  looseness = 0.15,
  seed = 303,
} = {}) {
  const rigScale = scale * 0.56;
  const s = rigScale / 44;
  const rock = Math.sin(time * 2.6 + seed) * 0.03;
  const P = (lx, ly, lz) => projectRigPoint(lx, ly + rock, lz, heading, ox, oy, rigScale);

  // Soft water-reflection wash beneath hull
  const bow = P(0.46, 0.10, 0);
  const stern = P(-0.44, 0.12, 0);
  const midL = P(0.02, 0.03, -0.17);
  const midR = P(0.02, 0.03, +0.17);
  const botMid = P(0.02, -0.02, 0);

  // Animated V-wake curls trailing astern
  for (const side of [-1, 1]) {
    const w0 = P(-0.36, 0, side * 0.11);
    const w1 = P(-0.62, 0, side * 0.28);
    const w2 = P(-0.84, 0, side * 0.42);
    paintBrushStroke(ctx, [w0, w1, w2], {
      width: 1.5 * s,
      color: 'rgba(246, 244, 236, 0.68)',
      taperStart: 0.7,
      taperEnd: 0.05,
      looseness: looseness * 0.5,
      seed: seed + (side < 0 ? 1 : 2),
    });
  }

  // Timber hull fill (warm burnt-sienna + ochre wash)
  ctx.save();
  ctx.fillStyle = kmRgbCss([['burnt_sienna', 0.42], ['yellow_ochre', 0.24]], 0.94);
  ctx.beginPath();
  ctx.moveTo(stern.x, stern.y);
  ctx.quadraticCurveTo(midL.x, midL.y, bow.x, bow.y);
  ctx.quadraticCurveTo(midR.x, midR.y, stern.x, stern.y);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Crisp upturned gunwale ink strokes
  paintBrushStroke(ctx, [stern, midL, bow], {
    width: 1.8 * s,
    color: 'rgba(32, 22, 16, 0.92)',
    looseness: looseness * 0.4,
    seed: seed + 4,
  });
  paintBrushStroke(ctx, [stern, midR, bow], {
    width: 1.8 * s,
    color: 'rgba(32, 22, 16, 0.92)',
    looseness: looseness * 0.4,
    seed: seed + 5,
  });
  void botMid;

  // Cargo grain sack amidships
  const cargo = P(0.14, 0.10, 0);
  ctx.save();
  ctx.fillStyle = kmRgbCss([['hansa_yellow', 0.38], ['yellow_ochre', 0.26]], 0.94);
  ctx.strokeStyle = 'rgba(54, 38, 22, 0.78)';
  ctx.lineWidth = 0.9 * s;
  ctx.beginPath();
  ctx.ellipse(cargo.x, cargo.y, 4.2 * s, 3.0 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Tiny seated boatman at stern with conical bamboo hat
  const boatman = P(-0.24, 0.20, 0);
  ctx.save();
  ctx.fillStyle = 'rgba(32, 26, 22, 0.88)';
  ctx.beginPath();
  ctx.arc(boatman.x, boatman.y + 2 * s, 2.6 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = kmRgbCss([['yellow_ochre', 0.26]], 0.95);
  ctx.beginPath();
  ctx.moveTo(boatman.x - 5.2 * s, boatman.y + 0.5 * s);
  ctx.lineTo(boatman.x, boatman.y - 3.6 * s);
  ctx.lineTo(boatman.x + 5.2 * s, boatman.y + 0.5 * s);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(32, 24, 18, 0.85)';
  ctx.lineWidth = 0.85 * s;
  ctx.stroke();
  ctx.restore();

  // Tall bamboo mast & gently billowing ribbed Chinese junk sail!
  const billow = 0.09 + Math.sin(time * 2.2 + seed) * 0.025;
  const mastBase = P(0.02, 0.08, 0);
  const mastTop = P(0.00, 0.72, 0);
  const sailTopB = P(-0.22, 0.66, 0.04);
  const sailTopF = P(0.22, 0.62, 0.02);
  const sailMidB = P(-0.26, 0.42, billow);
  const sailMidF = P(0.25, 0.39, billow * 0.8);
  const sailBotB = P(-0.22, 0.20, 0.03);
  const sailBotF = P(0.22, 0.19, 0.02);

  paintBrushStroke(ctx, [mastBase, mastTop], {
    width: 1.5 * s,
    color: 'rgba(42, 30, 20, 0.90)',
    looseness: looseness * 0.25,
    seed: seed + 10,
  });

  // Cream Xuan-cloth sail panel
  ctx.save();
  ctx.fillStyle = 'rgba(249, 242, 224, 0.94)';
  ctx.beginPath();
  ctx.moveTo(sailTopB.x, sailTopB.y);
  ctx.lineTo(sailTopF.x, sailTopF.y);
  ctx.quadraticCurveTo(sailMidF.x, sailMidF.y, sailBotF.x, sailBotF.y);
  ctx.lineTo(sailBotB.x, sailBotB.y);
  ctx.quadraticCurveTo(sailMidB.x, sailMidB.y, sailTopB.x, sailTopB.y);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Sail border + signature horizontal bamboo battens
  paintBrushStroke(ctx, [sailTopB, sailTopF, sailMidF, sailBotF, sailBotB, sailMidB, sailTopB], {
    width: 1.25 * s,
    color: 'rgba(46, 36, 26, 0.84)',
    looseness: looseness * 0.3,
    seed: seed + 11,
  });
  for (let bi = 1; bi <= 3; bi++) {
    const u = bi / 4;
    const bL = P(-0.24, 0.20 + u * 0.45, billow * Math.sin(u * Math.PI));
    const bR = P(0.23, 0.19 + u * 0.43, billow * 0.85 * Math.sin(u * Math.PI));
    paintBrushStroke(ctx, [bL, bR], {
      width: 0.95 * s,
      color: 'rgba(72, 54, 36, 0.62)',
      looseness: looseness * 0.2,
      seed: seed + 12 + bi,
    });
  }
}

/**
 * Wraith Horseman Death Animation ("Pòmo Splashed-Ink Burst & Dissolving Smoke"):
 * Calligraphic ink droplets burst along momentum, brief vermilion eye-flash fades,
 * and dark sumi-ink smoke wisps curl upward and dissolve back into the Xuan paper.
 */
export function paintWraithDeath(ctx, ox, oy, scale, progress, {
  heading = 0,
  isHeavy = false,
  seed = 901,
} = {}) {
  const t = Math.max(0, Math.min(1, progress));
  if (t >= 1) return;
  const s = (scale / 44) * (isHeavy ? 1.15 : 1.0);
  const rng = makeRng(seed);
  const fade = Math.pow(1 - t, 1.35);

  ctx.save();
  // 1. Expanding sumi-ink puddle soaking gently into the paper
  const soakR = (6 + t * 18) * s;
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = `rgba(24, 20, 24, ${(0.34 * fade).toFixed(3)})`;
  ctx.beginPath();
  ctx.ellipse(ox, oy + 2 * s, soakR, soakR * ISO_Y_SQUASH, heading * 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 2. Splashed-ink (pòmo) momentum streaks & droplets scattering outward
  const burst = 1 - Math.pow(1 - t, 2.6);
  for (let i = 0; i < 7; i++) {
    const a = heading + (rng() - 0.5) * 2.4;
    const dist = (8 + rng() * 24) * s * burst;
    const dx = Math.cos(a) * dist;
    const dy = Math.sin(a) * dist * ISO_Y_SQUASH - (4 + rng() * 10) * s * Math.sin(t * Math.PI);
    const r = (1.6 + rng() * 2.6) * s * (1 - t * 0.55);
    ctx.save();
    ctx.fillStyle = i === 0 ? `rgba(182, 34, 24, ${(0.85 * Math.max(0, 1 - t * 2.1)).toFixed(3)})` : `rgba(20, 16, 20, ${(0.82 * fade).toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(ox + dx, oy + dy, r * 1.4, r * 0.85, a, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 3. Curling sumi-ink smoke wisps rising and dissolving back into blank parchment
  for (let w = 0; w < 3; w++) {
    const wOff = (w - 1) * 7 * s;
    const rise = (6 + t * (26 + w * 5)) * s;
    const pts = [];
    for (let k = 0; k <= 4; k++) {
      const u = k / 4;
      pts.push({
        x: ox + wOff + Math.sin(t * 6 + u * 3.5 + w * 1.7) * (3 + u * 5) * s,
        y: oy - rise * u - t * 4 * s,
      });
    }
    paintBrushStroke(ctx, pts, {
      width: (2.8 - w * 0.4) * s,
      color: `rgba(26, 22, 26, ${(0.52 * fade).toFixed(3)})`,
      taperStart: 0.7,
      taperEnd: 0.08,
      looseness: 0.45,
      seed: seed + 30 + w,
    });
  }

  // 4. Sharp fading vermilion spark where the wraith's cowl-eye extinguishes
  if (t < 0.42) {
    const sparkFade = 1 - t / 0.42;
    ctx.save();
    ctx.fillStyle = `rgba(208, 42, 28, ${(0.88 * sparkFade).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(ox, oy - 12 * s - t * 10 * s, (3.4 * sparkFade) * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

/**
 * Villager / Pikeman Death Animation ("Fallen Conical Hat & Sepia Wash"):
 * Respectful, poetic scroll animation: the figure dissolves into a soft sepia ink wash
 * while their role-tinted bamboo hat tumbles gently sideways and fades back into the paper.
 */
export function paintVillagerDeath(ctx, ox, oy, scale, progress, {
  role = 'harvest',
  seed = 950,
} = {}) {
  const t = Math.max(0, Math.min(1, progress));
  if (t >= 1) return;
  const s = (scale * 0.50) / 44;
  const fade = t < 0.55 ? 1 : Math.pow(1 - (t - 0.55) / 0.45, 1.3);
  const tumble = Math.min(1, t / 0.38);
  const easeOut = 1 - Math.pow(1 - tumble, 2.5);
  const dir = (seed % 2 === 0) ? 1 : -1;

  // 1. Soft sepia ink-wash ring settling onto the earth
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = `rgba(68, 52, 38, ${(0.22 * fade).toFixed(3)})`;
  ctx.beginPath();
  ctx.ellipse(ox, oy + 2 * s, (10 + t * 8) * s, (10 + t * 8) * s * ISO_Y_SQUASH, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 2. Role-tinted conical bamboo hat tumbling gently to rest on the ground
  const hx = ox + dir * easeOut * 11 * s;
  const hy = oy - (1 - easeOut) * 14 * s + Math.sin(tumble * Math.PI) * -5 * s + 2 * s;
  const rot = dir * easeOut * 0.52;
  const recipe = ROLE_HAT_RECIPES[role] || ROLE_HAT_RECIPES.harvest;
  const rx = 9.5 * s;
  const ry = 9.5 * s * ISO_Y_SQUASH * 0.82;

  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(rot);
  ctx.globalAlpha = 0.92 * fade;
  ctx.fillStyle = kmRgbCss(recipe, 0.95);
  ctx.beginPath();
  ctx.moveTo(-rx, 0);
  ctx.quadraticCurveTo(-rx * 0.25, -5.5 * s, 0, -7.2 * s);
  ctx.quadraticCurveTo(rx * 0.25, -5.5 * s, rx, 0);
  ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(28, 22, 18, 0.82)';
  ctx.lineWidth = 1.15 * s;
  ctx.stroke();
  ctx.restore();

  // 3. Single delicate vermilion petal drifting briefly upward
  if (t < 0.78) {
    const pf = 1 - t / 0.78;
    const px = ox - dir * 5 * s + Math.sin(t * 7 + seed) * 5 * s;
    const py = oy - 6 * s - t * 18 * s;
    ctx.save();
    ctx.fillStyle = `rgba(176, 38, 28, ${(0.72 * pf).toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(px, py, 2.2 * s, 1.3 * s, t * 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

/**
 * Paint a noble 3D-to-2D galloping Imperial Jade Lancer (player's elite off-map cavalry!).
 * Luminous ivory-parchment warhorse with sumi ink contours, jade-lacquered armor, gold finial,
 * and fluttering jade-and-gold silk lance pennant — unmistakably distinct from black wraiths.
 */
export function paintImperialLancer(ctx, ox, oy, scale, {
  heading = 0,
  phase = 0,
  speed = 1.0,
  charging = false,
  looseness = 0.14,
  time = 0,
  seed = 601,
  hpFrac = 1.0,
} = {}) {
  const rigScale = scale * 0.62;
  const s = rigScale / 44;
  const p = ((phase % 1) + 1) % 1;
  const gRad = p * Math.PI * 2;
  const atRest = speed <= 0.08;
  const amp = atRest ? 0 : (0.2 + 0.8 * speed);

  const heave = atRest ? Math.sin(time * 1.9 + seed) * 0.012 : (Math.sin(gRad) * 0.065 + 0.03) * amp;
  const pitch = atRest ? 0 : Math.cos(gRad) * 0.13 * amp;
  const neckNod = atRest ? Math.sin(time * 1.5 + seed) * 0.032 : Math.sin(gRad - 0.8) * 0.065 * amp;

  const P = (lx, ly, lz, pitchMix = 1.0) => {
    const pm = pitch * pitchMix;
    const hm = heave * pitchMix;
    const dx = lx;
    const dy = ly - 0.50;
    const cp = Math.cos(pm);
    const sp = Math.sin(pm);
    const rlx = dx * cp - dy * sp;
    const rly = 0.50 + dx * sp + dy * cp + hm;
    return projectRigPoint(rlx, rly, lz, heading, ox, oy, rigScale);
  };
  const PG = (lx, ly, lz) => projectRigPoint(lx, ly, lz, heading, ox, oy, rigScale);

  // 1. Subtle ground contact shadow + faint jade aura when charging
  const shadowScale = 1 - heave * 1.4;
  const groundC = PG(0.02, 0, 0);
  const sAng = Math.atan2(Math.sin(heading) * ISO_Y_SQUASH, Math.cos(heading));
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = `rgba(54, 46, 36, ${(0.18 * shadowScale).toFixed(3)})`;
  ctx.beginPath();
  ctx.ellipse(groundC.x, groundC.y + 1.5 * s, rigScale * 0.52 * shadowScale, rigScale * 0.23 * shadowScale, sAng, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  if (charging) {
    ctx.save();
    ctx.strokeStyle = 'rgba(30, 140, 98, 0.38)';
    ctx.lineWidth = 1.4 * s;
    ctx.beginPath();
    ctx.ellipse(groundC.x, groundC.y + 1 * s, rigScale * 0.62, rigScale * 0.30, sAng, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 2. Articulated 4-beat gallop legs (warm ivory-grey upper legs + dark slate hooves)
  const legSpecs = [
    { isFront: false, side: -1, offset: 0.00, id: 0 },
    { isFront: false, side: +1, offset: 0.18, id: 1 },
    { isFront: true,  side: -1, offset: 0.52, id: 2 },
    { isFront: true,  side: +1, offset: 0.72, id: 3 },
  ];
  const legs = legSpecs.map((spec) => {
    const leg = evalHorseLeg(spec.isFront, spec.side, (p + spec.offset) % 1, speed, time, seed);
    const proj = leg.pts.map((pt, idx) => {
      const mix = idx === 0 ? 1.0 : idx === 1 ? 0.45 : idx === 2 ? 0.12 : 0.0;
      return P(pt.x, pt.y, pt.z, mix);
    });
    const avgDepth = (proj[0].depth + proj[1].depth + proj[2].depth) / 3;
    return { ...spec, proj, avgDepth };
  });

  const farLegs = legs.filter((l) => l.avgDepth < 0).sort((a, b) => a.avgDepth - b.avgDepth);
  const nearLegs = legs.filter((l) => l.avgDepth >= 0).sort((a, b) => a.avgDepth - b.avgDepth);

  const drawLeg = (leg, isNear) => {
    const [p0, p1, p2, p3] = leg.proj;
    const upperCol = isNear ? 'rgba(214, 204, 186, 0.96)' : 'rgba(176, 166, 148, 0.86)';
    const outlineCol = isNear ? 'rgba(46, 38, 30, 0.86)' : 'rgba(72, 62, 52, 0.66)';
    paintBrushStroke(ctx, [p0, p1], {
      width: (leg.isFront ? 3.8 : 4.5) * s,
      color: outlineCol,
      taperStart: 0.92,
      taperEnd: 0.48,
      looseness: looseness * 0.4,
      seed: seed + leg.id * 11,
    });
    paintBrushStroke(ctx, [p0, p1], {
      width: (leg.isFront ? 2.4 : 3.0) * s,
      color: upperCol,
      taperStart: 0.88,
      taperEnd: 0.44,
      looseness: looseness * 0.35,
      seed: seed + leg.id * 11 + 1,
    });
    paintBrushStroke(ctx, [p1, p2, p3], {
      width: 2.0 * s,
      color: outlineCol,
      taperStart: 0.78,
      taperEnd: 0.52,
      looseness: looseness * 0.35,
      seed: seed + leg.id * 11 + 3,
    });
    ctx.save();
    ctx.fillStyle = 'rgba(34, 30, 28, 0.94)';
    ctx.beginPath();
    ctx.arc(p3.x, p3.y, 1.4 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  for (const leg of farLegs) drawLeg(leg, false);

  // 3. Flowing pale-silver ink tail
  for (let ti = 0; ti < 2; ti++) {
    const tailPts = [];
    for (let i = 0; i <= 5; i++) {
      const u = i / 5;
      const waveY = Math.sin(gRad - u * 3.8 + ti * 1.1) * (0.05 + u * 0.08);
      const waveZ = Math.cos(gRad * 0.5 + u * 3.0 + ti * 1.3) * (0.03 + u * 0.07);
      tailPts.push(P(-0.40 - u * (0.38 + ti * 0.05), 0.54 - u * 0.14 + waveY, waveZ + (ti - 0.5) * 0.03));
    }
    paintBrushStroke(ctx, tailPts, {
      width: (2.6 - ti * 0.6) * s,
      color: ti === 0 ? 'rgba(110, 102, 92, 0.78)' : 'rgba(232, 224, 206, 0.86)',
      taperStart: 0.85,
      taperEnd: 0.08,
      looseness: looseness + 0.25,
      seed: seed + 40 + ti,
    });
  }

  // 4. Unified laterally-flattened luminous IVORY warhorse torso (same sleek 3D lofted hull!)
  const ribStations = [
    { lx: -0.39, cy: 0.49, ry: 0.105, rz: 0.082 },
    { lx: -0.25, cy: 0.49, ry: 0.138, rz: 0.102 },
    { lx: -0.02, cy: 0.47, ry: 0.125, rz: 0.094 },
    { lx:  0.22, cy: 0.49, ry: 0.148, rz: 0.106 },
    { lx:  0.37, cy: 0.47, ry: 0.104, rz: 0.080 },
  ];
  const cloud = [];
  for (const st of ribStations) {
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      cloud.push(P(st.lx, st.cy + Math.sin(a) * st.ry, Math.cos(a) * st.rz));
    }
  }
  const hull = convexHull2D(cloud);
  if (hull.length >= 3) {
    ctx.save();
    ctx.fillStyle = '#f5eedc';
    ctx.strokeStyle = 'rgba(40, 32, 24, 0.88)';
    ctx.lineWidth = 1.65 * s;
    ctx.beginPath();
    const n = hull.length;
    ctx.moveTo((hull[n - 1].x + hull[0].x) * 0.5, (hull[n - 1].y + hull[0].y) * 0.5);
    for (let i = 0; i < n; i++) {
      const curr = hull[i];
      const next = hull[(i + 1) % n];
      ctx.quadraticCurveTo(curr.x, curr.y, (curr.x + next.x) * 0.5, (curr.y + next.y) * 0.5);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Jade-green imperial silk saddlecloth draped cleanly over the middle barrel
  const sadF = P(0.14, 0.55, 0);
  const sadB = P(-0.18, 0.55, 0);
  const sadL = P(-0.02, 0.41, -0.10);
  const sadR = P(-0.02, 0.41, +0.10);
  ctx.save();
  ctx.fillStyle = kmRgbCss([['viridian', 0.46], ['hansa_yellow', 0.16]], 0.94);
  ctx.beginPath();
  ctx.moveTo(sadF.x, sadF.y);
  ctx.lineTo(sadR.x, sadR.y);
  ctx.lineTo(sadB.x, sadB.y);
  ctx.lineTo(sadL.x, sadL.y);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#c89624';
  ctx.lineWidth = 1.1 * s;
  ctx.stroke();
  ctx.restore();

  // 5. Arching Ivory Neck, Head, Pricked Ears & Jade Caparison Bridle
  const neckBase = P(0.28, 0.56, 0);
  const neckCrest = P(0.45, 0.76 + neckNod * 0.5, 0);
  const poll = P(0.56, 0.87 + neckNod, 0);
  const muzzle = P(0.75, 0.67 + neckNod * 1.15, 0);
  const earL = P(0.54, 0.96 + neckNod, -0.042);
  const earR = P(0.54, 0.96 + neckNod, +0.042);

  paintBrushStroke(ctx, [neckBase, neckCrest, poll], { width: 8.2 * s, color: 'rgba(40, 32, 24, 0.88)', taperStart: 1.0, taperEnd: 0.56, looseness: looseness * 0.4, seed: seed + 54 });
  paintBrushStroke(ctx, [neckBase, neckCrest, poll], { width: 6.2 * s, color: '#f5eedc', taperStart: 0.96, taperEnd: 0.52, looseness: looseness * 0.35, seed: seed + 55 });
  paintBrushStroke(ctx, [poll, muzzle], { width: 5.4 * s, color: 'rgba(40, 32, 24, 0.90)', taperStart: 0.95, taperEnd: 0.36, looseness: looseness * 0.3, seed: seed + 56 });
  paintBrushStroke(ctx, [poll, muzzle], { width: 3.6 * s, color: '#f5eedc', taperStart: 0.9, taperEnd: 0.32, looseness: looseness * 0.25, seed: seed + 57 });
  paintBrushStroke(ctx, [poll, earL], { width: 1.4 * s, color: 'rgba(40, 32, 24, 0.90)', taperEnd: 0.15, looseness: 0.08, seed: seed + 58 });
  paintBrushStroke(ctx, [poll, earR], { width: 1.4 * s, color: 'rgba(40, 32, 24, 0.90)', taperEnd: 0.15, looseness: 0.08, seed: seed + 59 });

  for (const leg of nearLegs) drawLeg(leg, true);

  // 6. Jade-Armored Imperial Lancer Rider + Golden-Jade Conical Helm & Crimson Plume!
  const riderBob = Math.sin(gRad - 0.4) * 0.03 * amp;
  const seat = P(0.02, 0.58 + riderBob, 0);
  const torsoTop = P(0.13, 0.88 + riderBob, 0);
  const shL = P(0.11, 0.85 + riderBob, -0.13);
  const shR = P(0.11, 0.85 + riderBob, +0.13);
  const head = P(0.16, 0.98 + riderBob, 0);
  const helmApex = P(0.16, 1.12 + riderBob, 0);

  // Flowing jade-green officer cloak behind shoulders
  const cloakPts = [];
  for (let i = 0; i <= 4; i++) {
    const u = i / 4;
    cloakPts.push(P(
      0.08 - u * 0.55,
      0.84 - u * 0.18 + Math.sin(time * 8 - u * 4 + seed) * (0.03 + u * 0.06) + riderBob,
      Math.cos(time * 6 - u * 3 + seed) * 0.05 * u
    ));
  }
  paintBrushStroke(ctx, cloakPts, {
    width: 4.8 * s,
    color: 'rgba(26, 126, 88, 0.84)',
    taperStart: 0.9,
    taperEnd: 0.10,
    looseness: looseness + 0.25,
    seed: seed + 80,
  });

  // Lacquered jade lamellar armor torso
  ctx.save();
  ctx.fillStyle = '#1b6f50';
  ctx.strokeStyle = 'rgba(30, 24, 18, 0.92)';
  ctx.lineWidth = 1.3 * s;
  ctx.beginPath();
  ctx.moveTo(seat.x - 3.6 * s, seat.y + 1.5 * s);
  ctx.lineTo(shL.x, shL.y);
  ctx.lineTo(torsoTop.x, torsoTop.y);
  ctx.lineTo(shR.x, shR.y);
  ctx.lineTo(seat.x + 3.6 * s, seat.y + 1.5 * s);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Conical gold-rimmed imperial cavalry helm + fluttering vermilion horsehair crest
  const hrx = 7.4 * s;
  const hry = 7.4 * s * ISO_Y_SQUASH * 0.82;
  ctx.save();
  ctx.fillStyle = '#d4a438';
  ctx.strokeStyle = 'rgba(32, 24, 16, 0.92)';
  ctx.lineWidth = 1.2 * s;
  ctx.beginPath();
  ctx.moveTo(head.x - hrx, head.y);
  ctx.lineTo(helmApex.x, helmApex.y);
  ctx.lineTo(head.x + hrx, head.y);
  ctx.ellipse(head.x, head.y, hrx, hry, 0, 0, Math.PI);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  const plumeEnd = P(-0.08, 1.15 + Math.sin(time * 10 + seed) * 0.05 + riderBob, 0);
  paintBrushStroke(ctx, [helmApex, plumeEnd], {
    width: 2.3 * s,
    color: 'rgba(182, 36, 26, 0.92)',
    taperStart: 0.9,
    taperEnd: 0.1,
    looseness: looseness + 0.15,
    seed: seed + 88,
  });

  // 7. Long Couched Imperial Lance with Fluttering Jade & Gold Swallowtail Pennant!
  const lanceButt = P(-0.34, 0.74 + riderBob, 0.17);
  const lanceHand = P(0.26, 0.82 + riderBob, 0.17);
  const lanceTip = P(1.22, charging ? 0.86 + riderBob : 1.02 + riderBob, 0.15);
  paintBrushStroke(ctx, [lanceButt, lanceHand, lanceTip], {
    width: 2.0 * s,
    color: 'rgba(54, 38, 22, 0.95)',
    taperStart: 0.75,
    taperEnd: 0.22,
    looseness: looseness * 0.2,
    seed: seed + 95,
  });
  // Gleaming steel spearhead
  const tipEnd = P(1.36, charging ? 0.86 + riderBob : 1.05 + riderBob, 0.15);
  paintBrushStroke(ctx, [lanceTip, tipEnd], {
    width: 2.8 * s,
    color: '#e8ecee',
    taperStart: 0.9,
    taperEnd: 0.1,
    looseness: 0.05,
    seed: seed + 96,
  });
  // Fluttering jade silk war-pennant
  const penPts = [];
  for (let i = 0; i <= 4; i++) {
    const u = i / 4;
    penPts.push(P(
      1.02 - u * 0.42,
      (charging ? 0.86 : 0.99) - u * 0.05 + Math.sin(time * 11 - u * 4 + seed) * 0.06 * u + riderBob,
      0.15 + Math.cos(time * 9 - u * 3) * 0.04 * u
    ));
  }
  paintBrushStroke(ctx, penPts, {
    width: 3.4 * s,
    color: 'rgba(26, 146, 102, 0.94)',
    taperStart: 0.9,
    taperEnd: 0.08,
    looseness: looseness + 0.15,
    seed: seed + 97,
  });

  // Jade HP bar when wounded
  if (hpFrac < 0.98) {
    const barW = 24 * s;
    const bx = ox - barW * 0.5;
    const by = oy - rigScale * 1.18;
    ctx.save();
    ctx.fillStyle = 'rgba(32, 26, 22, 0.28)';
    ctx.fillRect(bx, by, barW, 2.6 * s);
    ctx.fillStyle = hpFrac < 0.35 ? '#d49a1e' : '#1e8c62';
    ctx.fillRect(bx, by, barW * Math.max(0, hpFrac), 2.6 * s);
    ctx.restore();
  }
}

/**
 * Planted Jade Silk Rally Pennant (⚑) in the steppe directing Imperial Lancers!
 */
export function paintRallyPennant(ctx, ox, oy, scale, time = 0, ghost = false) {
  const s = scale / 44;
  ctx.save();
  if (ghost) ctx.globalAlpha = 0.62;

  // Soft jade compass circle on the ground
  const pulse = 0.6 + 0.4 * Math.sin(time * 3.6);
  ctx.strokeStyle = `rgba(26, 138, 96, ${(0.52 * pulse).toFixed(2)})`;
  ctx.lineWidth = 1.4 * s;
  ctx.setLineDash([4 * s, 3 * s]);
  ctx.beginPath();
  ctx.ellipse(ox, oy + 1 * s, 18 * s, 18 * s * ISO_Y_SQUASH, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Planted bamboo lance-pole
  paintBrushStroke(ctx, [
    { x: ox, y: oy + 2 * s },
    { x: ox, y: oy - 30 * s },
  ], { width: 1.9 * s, color: 'rgba(46, 32, 20, 0.94)', looseness: 0.08, seed: 808 });

  // Gold finial tip
  ctx.fillStyle = '#d49a1e';
  ctx.beginPath();
  ctx.arc(ox, oy - 31.5 * s, 2.2 * s, 0, Math.PI * 2);
  ctx.fill();

  // Fluttering jade silk pennant with vermilion trim
  const w1 = Math.sin(time * 6.5) * 2.4 * s;
  const w2 = Math.sin(time * 6.5 - 1.3) * 3.8 * s;
  paintBrushStroke(ctx, [
    { x: ox + 1 * s, y: oy - 27 * s },
    { x: ox + 11 * s, y: oy - 26 * s + w1 },
    { x: ox + 22 * s, y: oy - 24 * s + w2 },
  ], { width: 6.2 * s, color: 'rgba(26, 138, 96, 0.92)', taperStart: 0.95, taperEnd: 0.14, looseness: 0.18, seed: 809 });
  paintBrushStroke(ctx, [
    { x: ox + 1 * s, y: oy - 27 * s },
    { x: ox + 11 * s, y: oy - 26 * s + w1 },
    { x: ox + 19 * s, y: oy - 24.5 * s + w2 * 0.8 },
  ], { width: 1.5 * s, color: 'rgba(182, 36, 26, 0.85)', taperStart: 0.8, taperEnd: 0.1, looseness: 0.12, seed: 810 });

  ctx.restore();
}

export { paintWatercolorWash, makeRng };
