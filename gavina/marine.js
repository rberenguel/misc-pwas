import * as THREE from 'three';
import { getWaveHeight } from './flight.js';

/**
 * Living sea actors for Gavina:
 * - Surfacing Cel/Ink Whales with tall rising mist spouts (rideable updrafts!)
 * - Leaping Dolphin Pods arcing gracefully over the swells
 * - Shimmering Fish Boils (stoop/skim through to snatch a fish & refill wing stamina!)
 */

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export class MarineLife {
  constructor(scene, toonGrad, outlineMat, edgeMat, foamMat) {
    this.scene = scene;
    this.toonGrad = toonGrad;
    this.outlineMat = outlineMat;
    this.edgeMat = edgeMat;
    this.foamMat = foamMat;
    this.time = 0;

    // Shared query outputs consumed by flight.js
    this.updrafts = [];   // temporary whale-spout thermals
    this.fishBoils = [];  // active catchable fish boils
    this.whales = [];     // active whale positions for discovery & audio

    this._buildWhales();
    this._buildDolphinPods();
    this._buildFishBoils();
  }

  _addOutline(mesh, pad = 1.07) {
    const out = new THREE.Mesh(mesh.geometry, this.outlineMat);
    out.scale.setScalar(pad);
    mesh.add(out);
    return out;
  }

  _buildWhales() {
    this.whaleActors = [];
    const whaleBodyMat = new THREE.MeshToonMaterial({
      color: 0x263547,
      gradientMap: this.toonGrad,
      flatShading: true
    });
    const whaleBellyMat = new THREE.MeshToonMaterial({
      color: 0xd8dfd9,
      gradientMap: this.toonGrad,
      flatShading: true
    });
    const spoutMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.52,
      side: THREE.DoubleSide,
      depthWrite: false
    });

    // 2 majestic roaming whales: one starts in sight port-ahead of opening vista, one further out
    const seeds = [
      { x: -135, z: -215, yaw: 0.45, phase: 2.2 },
      { x: 260, z: -340, yaw: -1.1, phase: 11.5 }
    ];

    for (let i = 0; i < seeds.length; i++) {
      const s = seeds[i];
      const root = new THREE.Group();
      root.rotation.order = 'YXZ';

      // Sculpted low-poly cel whale (~26m long)
      const bodyGeo = new THREE.OctahedronGeometry(4.2, 1);
      bodyGeo.scale(0.95, 0.78, 3.1);
      const body = new THREE.Mesh(bodyGeo, whaleBodyMat);
      this._addOutline(body, 1.05);
      root.add(body);

      // Pale grooved belly
      const bellyGeo = new THREE.OctahedronGeometry(3.8, 1);
      bellyGeo.scale(0.86, 0.48, 2.75);
      const belly = new THREE.Mesh(bellyGeo, whaleBellyMat);
      belly.position.set(0, -1.5, -0.4);
      root.add(belly);

      // Broad dorsal ridge & pectoral fins
      const finGeo = new THREE.BoxGeometry(7.2, 0.38, 2.2);
      const finL = new THREE.Mesh(finGeo, whaleBodyMat);
      finL.position.set(-4.6, -1.1, -2.5);
      finL.rotation.set(0, 0.35, -0.3);
      this._addOutline(finL, 1.08);
      root.add(finL);

      const finR = new THREE.Mesh(finGeo, whaleBodyMat);
      finR.position.set(4.6, -1.1, -2.5);
      finR.rotation.set(0, -0.35, 0.3);
      this._addOutline(finR, 1.08);
      root.add(finR);

      // Iconic tail fluke (articulated pitch!)
      const tailPivot = new THREE.Group();
      tailPivot.position.set(0, 0.2, 11.2);
      const peduncle = new THREE.Mesh(new THREE.ConeGeometry(1.9, 6.5, 5).rotateX(Math.PI / 2), whaleBodyMat);
      peduncle.position.set(0, 0, 2.8);
      this._addOutline(peduncle, 1.07);
      tailPivot.add(peduncle);

      const fluke = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.32, 2.8), whaleBodyMat);
      fluke.position.set(0, 0.1, 5.8);
      this._addOutline(fluke, 1.07);
      tailPivot.add(fluke);
      root.add(tailPivot);

      // Tall misty blowhole spout plume (visible from afar + acts as a rising thermal!)
      const spoutGroup = new THREE.Group();
      const plume1 = new THREE.Mesh(new THREE.ConeGeometry(3.2, 28, 7, 1, true), spoutMat);
      plume1.rotation.x = Math.PI; // widens upward!
      plume1.position.y = 14;
      spoutGroup.add(plume1);

      const plume2 = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 1.2, 34, 7, 1, true), spoutMat);
      plume2.position.y = 19;
      spoutGroup.add(plume2);

      // Surface foam halo around surfacing whale
      const wakeRing = new THREE.Mesh(new THREE.RingGeometry(6.5, 11.5, 14).rotateX(-Math.PI / 2), this.foamMat);
      this.scene.add(wakeRing);
      this.scene.add(spoutGroup);
      this.scene.add(root);

      this.whaleActors.push({
        id: `whale_${i}`,
        root,
        tailPivot,
        spoutGroup,
        wakeRing,
        x: s.x,
        z: s.z,
        yaw: s.yaw,
        phase: s.phase,
        spouting: false,
        spoutStrength: 0,
        songCooldown: 0
      });
    }
  }

  _buildDolphinPods() {
    this.pods = [];
    const dolMat = new THREE.MeshToonMaterial({
      color: 0x3b586e,
      gradientMap: this.toonGrad,
      flatShading: true
    });
    const bodyGeo = new THREE.ConeGeometry(0.42, 3.2, 5);
    bodyGeo.rotateX(-Math.PI / 2);
    const dorsalGeo = new THREE.BoxGeometry(0.14, 0.65, 0.75);
    const flukeGeo = new THREE.BoxGeometry(1.15, 0.12, 0.55);

    const podSeeds = [
      { x: 56, z: -24, yaw: -0.6 },
      { x: -95, z: -165, yaw: 0.8 },
      { x: 165, z: -230, yaw: 2.1 }
    ];

    for (let p = 0; p < podSeeds.length; p++) {
      const members = [];
      for (let m = 0; m < 4; m++) {
        const g = new THREE.Group();
        g.rotation.order = 'YXZ';
        const b = new THREE.Mesh(bodyGeo, dolMat);
        this._addOutline(b, 1.1);
        g.add(b);
        const d = new THREE.Mesh(dorsalGeo, dolMat);
        d.position.set(0, 0.42, 0.1);
        g.add(d);
        const f = new THREE.Mesh(flukeGeo, dolMat);
        f.position.set(0, 0, 1.5);
        g.add(f);
        this.scene.add(g);
        members.push({
          mesh: g,
          offSide: (m - 1.5) * 3.2,
          offBack: (m % 2) * 3.8,
          leapOffset: m * 0.65
        });
      }
      this.pods.push({
        x: podSeeds[p].x,
        z: podSeeds[p].z,
        yaw: podSeeds[p].yaw,
        turnPhase: p * 2.1,
        members
      });
    }
  }

  _buildFishBoils() {
    this.boilActors = [];
    const ringGeo = new THREE.RingGeometry(4.2, 5.6, 16);
    ringGeo.rotateX(-Math.PI / 2);
    const innerRingGeo = new THREE.RingGeometry(1.6, 2.5, 12);
    innerRingGeo.rotateX(-Math.PI / 2);
    const fishGeo = new THREE.OctahedronGeometry(0.28, 0);
    fishGeo.scale(0.55, 0.55, 1.9);

    const silverMat = new THREE.MeshBasicMaterial({ color: 0xf0f8ff });
    const glintRingMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const birdMat = new THREE.MeshBasicMaterial({ color: 0xfaf8f2 });
    const miniBirdGeo = new THREE.BoxGeometry(1.75, 0.08, 0.42);

    const startSpots = [
      { x: 24, z: -28 },
      { x: -34, z: -96 },
      { x: 78, z: -58 },
      { x: -12, z: -156 },
      { x: 118, z: -128 },
      { x: -92, z: -72 }
    ];

    for (let i = 0; i < startSpots.length; i++) {
      const group = new THREE.Group();
      const outer = new THREE.Mesh(ringGeo, glintRingMat.clone());
      const inner = new THREE.Mesh(innerRingGeo, glintRingMat.clone());
      group.add(outer, inner);

      // 8 leaping silver fish glints inside the boil
      const fishes = [];
      for (let f = 0; f < 8; f++) {
        const fm = new THREE.Mesh(fishGeo, silverMat);
        group.add(fm);
        fishes.push({
          mesh: fm,
          ang: (f / 8) * Math.PI * 2,
          rad: 1.2 + (f % 3) * 1.35,
          phase: f * 0.92 + i
        });
      }

      // 2 tiny wheeling seabirds telegraphing the boil from afar!
      const spotters = new THREE.Group();
      spotters.position.y = 11.5;
      for (let b = 0; b < 2; b++) {
        const bm = new THREE.Mesh(miniBirdGeo, birdMat);
        const a = b * Math.PI;
        bm.position.set(Math.cos(a) * 6.5, b * 2.2, Math.sin(a) * 6.5);
        bm.rotation.y = -a;
        spotters.add(bm);
      }
      group.add(spotters);

      this.scene.add(group);
      this.boilActors.push({
        id: `boil_${i}`,
        group,
        outer,
        inner,
        fishes,
        spotters,
        x: startSpots[i].x,
        z: startSpots[i].z,
        active: true,
        respawnTimer: 0,
        phase: i * 1.4
      });
    }
  }

  catchBoil(boilId, playerPos, playerYaw) {
    const b = this.boilActors.find((item) => item.id === boilId);
    if (!b || !b.active) return;
    b.active = false;
    b.group.visible = false;
    b.respawnTimer = 14 + Math.random() * 8;
    // Queue respawn far ahead of the player so the ocean stays rich
    const fwdX = -Math.sin(playerYaw);
    const fwdZ = -Math.cos(playerYaw);
    const side = (Math.random() - 0.5) * 260;
    const ahead = 160 + Math.random() * 190;
    b.x = playerPos.x + fwdX * ahead - fwdZ * side;
    b.z = playerPos.z + fwdZ * ahead + fwdX * side;
  }

  update(dt, playerPos, playerYaw, flightTime) {
    this.time += dt;
    this.updrafts.length = 0;
    this.fishBoils.length = 0;
    this.whales.length = 0;

    const fwdX = -Math.sin(playerYaw);
    const fwdZ = -Math.cos(playerYaw);

    // --- 1. Update Surfacing Whales & Spout Thermals ---
    for (let i = 0; i < this.whaleActors.length; i++) {
      const w = this.whaleActors[i];
      w.phase += dt;
      w.songCooldown = Math.max(0, w.songCooldown - dt);

      // Keep whales gently within ~520m of player so you encounter them naturally while roaming
      const distP = Math.hypot(w.x - playerPos.x, w.z - playerPos.z);
      if (distP > 540) {
        const side = (i === 0 ? -1 : 1) * (95 + Math.random() * 110);
        const ahead = 240 + Math.random() * 140;
        w.x = playerPos.x + fwdX * ahead - fwdZ * side;
        w.z = playerPos.z + fwdZ * ahead + fwdX * side;
        w.yaw = playerYaw + (Math.random() - 0.5) * 1.4;
      }

      // Slow majestic cruising
      const speed = 5.2;
      w.yaw += Math.sin(w.phase * 0.14 + i) * 0.08 * dt;
      w.x += -Math.sin(w.yaw) * speed * dt;
      w.z += -Math.cos(w.yaw) * speed * dt;

      // 22-second surfacing cycle: glides deep -> rises smoothly -> blows tall mist spout -> fluke dive!
      const cycle = (w.phase % 22) / 22; // 0..1
      const waveY = getWaveHeight(w.x, w.z, flightTime);
      let depthOffset = -11.5;
      let pitch = 0;
      let spoutAmt = 0;

      if (cycle < 0.48) {
        // Surfacing arc!
        const u = cycle / 0.48; // 0..1
        const arc = Math.sin(u * Math.PI);
        depthOffset = -9.5 + arc * 11.4; // peaks at +1.9m above wave!
        pitch = Math.cos(u * Math.PI) * 0.28;
        // Blow tall spout near the crest of the surfacing arc
        if (u > 0.24 && u < 0.72) {
          spoutAmt = Math.sin(((u - 0.24) / 0.48) * Math.PI);
        }
      } else if (cycle < 0.58) {
        // Graceful tail-fluke dive
        const u = (cycle - 0.48) / 0.1;
        depthOffset = -9.5 - u * 3.0;
        pitch = -0.35 * (1 - u);
      }

      w.root.visible = depthOffset > -10.5;
      w.root.position.set(w.x, waveY + depthOffset, w.z);
      w.root.rotation.set(pitch, w.yaw, Math.sin(w.phase * 0.8) * 0.04);
      w.tailPivot.rotation.x = Math.sin(w.phase * 1.4) * 0.26;

      // Blowhole spout visual & rideable updraft!
      const blowX = w.x - Math.sin(w.yaw) * 7.5;
      const blowZ = w.z - Math.cos(w.yaw) * 7.5;
      w.spoutStrength = spoutAmt;
      w.spouting = spoutAmt > 0.15;

      w.spoutGroup.visible = spoutAmt > 0.05;
      if (w.spoutGroup.visible) {
        w.spoutGroup.position.set(blowX, waveY + 1.5, blowZ);
        w.spoutGroup.scale.set(0.6 + spoutAmt * 0.65, 0.25 + spoutAmt * 1.25, 0.6 + spoutAmt * 0.65);
        w.spoutGroup.rotation.y += dt * 1.4;

        this.updrafts.push({
          x: blowX,
          z: blowZ,
          radius: 20,
          bottomY: 1,
          topY: 74,
          strength: 12.5 * spoutAmt,
          isWhaleSpout: true
        });
      }

      const wakeVis = clamp((depthOffset + 4.5) / 5.5, 0, 1);
      w.wakeRing.visible = wakeVis > 0.04;
      if (w.wakeRing.visible) {
        w.wakeRing.position.set(w.x, waveY + 0.35, w.z);
        w.wakeRing.scale.setScalar(0.85 + wakeVis * 0.55);
      }

      this.whales.push({
        id: w.id,
        x: w.x,
        z: w.z,
        surfaced: depthOffset > -2.5,
        spouting: w.spouting,
        actor: w
      });
    }

    // --- 2. Update Leaping Dolphin Pods ---
    for (let p = 0; p < this.pods.length; p++) {
      const pod = this.pods[p];
      pod.turnPhase += dt;

      const distP = Math.hypot(pod.x - playerPos.x, pod.z - playerPos.z);
      if (distP > 440) {
        const side = (Math.random() - 0.5) * 280;
        const ahead = 140 + Math.random() * 160;
        pod.x = playerPos.x + fwdX * ahead - fwdZ * side;
        pod.z = playerPos.z + fwdZ * ahead + fwdX * side;
        pod.yaw = playerYaw + (Math.random() - 0.5) * 1.8;
      }

      pod.yaw += Math.sin(pod.turnPhase * 0.45) * 0.25 * dt;
      const spd = 11.5;
      const fx = -Math.sin(pod.yaw);
      const fz = -Math.cos(pod.yaw);
      const rx = Math.cos(pod.yaw);
      const rz = -Math.sin(pod.yaw);
      pod.x += fx * spd * dt;
      pod.z += fz * spd * dt;

      for (const m of pod.members) {
        const mx = pod.x - fx * m.offBack + rx * m.offSide;
        const mz = pod.z - fz * m.offBack + rz * m.offSide;
        const wy = getWaveHeight(mx, mz, flightTime);
        // Periodic parabolic breach out of the waves!
        const c = ((this.time * 0.55 + m.leapOffset) % 2.4) / 2.4;
        if (c < 0.46) {
          const u = c / 0.46; // 0..1 leap arc
          const h = Math.sin(u * Math.PI) * 3.8 - 0.6;
          const pitch = Math.cos(u * Math.PI) * 0.85;
          m.mesh.visible = true;
          m.mesh.position.set(mx, wy + h, mz);
          m.mesh.rotation.set(pitch, pod.yaw, 0);
        } else {
          m.mesh.visible = false;
        }
      }
    }

    // --- 3. Update Shimmering Fish Boils ---
    for (let i = 0; i < this.boilActors.length; i++) {
      const b = this.boilActors[i];
      if (!b.active) {
        b.respawnTimer -= dt;
        if (b.respawnTimer <= 0) {
          b.active = true;
          b.group.visible = true;
        }
        continue;
      }

      // Reposition distant boils ahead of the player
      const distP = Math.hypot(b.x - playerPos.x, b.z - playerPos.z);
      if (distP > 420) {
        const side = (Math.random() - 0.5) * 280;
        const ahead = 140 + Math.random() * 180;
        b.x = playerPos.x + fwdX * ahead - fwdZ * side;
        b.z = playerPos.z + fwdZ * ahead + fwdX * side;
      }

      const wy = getWaveHeight(b.x, b.z, flightTime);
      b.group.position.set(b.x, wy + 0.25, b.z);

      const pulse = (this.time * 0.9 + b.phase) % 1;
      b.outer.scale.setScalar(0.75 + pulse * 0.65);
      b.outer.material.opacity = (1 - pulse) * 0.72;
      const pulse2 = (pulse + 0.5) % 1;
      b.inner.scale.setScalar(0.65 + pulse2 * 0.85);
      b.inner.material.opacity = (1 - pulse2) * 0.75;

      b.spotters.rotation.y += dt * 1.15;

      for (const f of b.fishes) {
        const u = ((this.time * 2.1 + f.phase) % 1.4) / 1.4;
        if (u < 0.55) {
          const arc = Math.sin((u / 0.55) * Math.PI);
          f.mesh.visible = true;
          f.mesh.position.set(
            Math.cos(f.ang + this.time * 0.5) * f.rad,
            arc * 1.65,
            Math.sin(f.ang + this.time * 0.5) * f.rad
          );
          f.mesh.rotation.set(Math.cos((u / 0.55) * Math.PI) * 0.9, f.ang, 0);
        } else {
          f.mesh.visible = false;
        }
      }

      this.fishBoils.push({
        id: b.id,
        x: b.x,
        y: wy,
        z: b.z,
        radius: 6.8
      });
    }
  }
}
