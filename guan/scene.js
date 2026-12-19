/**
 * GUĀN — Washi Paper & Sumi-e Ink Isometric Three.js Renderer.
 * Uses real XuanPaperField capillary textures & drawWashiPaper from washi.js (ported from tsuba/scroll.js).
 * Renders granulated mineral-pigment 3D hexes, dynamic rivers & toy sampans, jet-black sumi wraith horsemen,
 * hidden Jade/Cinnabar veins (revealed by Vein Sight), Steles, and Buried Relics / Antiquities of the World.
 */

import * as THREE from 'three';
import {
  BIOME,
  BIOME_INFO,
  HEX_DIRS,
  HEX_RADIUS,
  hexToWorld,
  worldToHex,
  hexDist,
  hexKey,
} from './hex.js';
import {
  createTileableWashiCanvas,
  createPainterlyHexCanvas,
} from './washi.js';

const ROLE_HAT_COLORS = {
  harvest:  0x3f7836, // Pine jade
  build:    0x9e6e24, // Burnished ochre
  garrison: 0xa8261e, // Vermilion seal red
  scholar:  0x226875, // Aizome indigo-teal
};

function makeHexPrismGeo(radius, height) {
  const g = new THREE.CylinderGeometry(radius, radius, height, 6);
  g.rotateY(Math.PI / 6);
  return g;
}

function makeHexOutlineGeo(radius) {
  const pts = [];
  for (let i = 0; i <= 6; i++) {
    const a = (i * Math.PI) / 3;
    pts.push(new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius));
  }
  return new THREE.BufferGeometry().setFromPoints(pts);
}

function makeRingGeo(innerR, outerR, segs = 36) {
  const g = new THREE.RingGeometry(innerR, outerR, segs);
  g.rotateX(-Math.PI / 2);
  return g;
}

function makePainterlyTex(kind, seed, maxAniso) {
  const canvas = createPainterlyHexCanvas(kind, seed);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

/**
 * Lightweight animated watercolor-bloom material: bleeds pigment organically from hex center
 * across crisp Xuan paper with a subtle advancing wet-edge darkening halo (0 -> 1 over ~0.85s).
 */
function makeWatercolorBloomMaterial(tex, seedPhase) {
  const mat = new THREE.MeshLambertMaterial({ map: tex });
  mat.userData.bloomUniform = { value: 0.0 };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uBloom = mat.userData.bloomUniform;
    shader.uniforms.uPhase = { value: seedPhase };
    shader.fragmentShader =
      `uniform float uBloom;
       uniform float uPhase;
       float guanHash(vec2 p) {
         return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
       }
       float guanNoise(vec2 p) {
         vec2 i = floor(p);
         vec2 f = fract(p);
         f = f * f * (3.0 - 2.0 * f);
         return mix(
           mix(guanHash(i), guanHash(i + vec2(1.0, 0.0)), f.x),
           mix(guanHash(i + vec2(0.0, 1.0)), guanHash(i + vec2(1.0, 1.0)), f.x),
           f.y
         );
       }\n` + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
       vec2 gv = vMapUv - vec2(0.5);
       float n1 = guanNoise(vMapUv * 9.0 + uPhase);
       float n2 = guanNoise(vMapUv * 21.0 - uPhase * 1.7);
       float dist = length(gv) * 2.0 + (n1 * 0.65 + n2 * 0.35 - 0.5) * 0.28;
       float front = uBloom * 1.38;
       float mask = 1.0 - smoothstep(front - 0.14, front, dist);
       // Wet watercolor edge darkening along the advancing front
       float wetEdge = smoothstep(front - 0.18, front - 0.05, dist) * mask * (1.0 - smoothstep(0.82, 1.0, uBloom));
       vec3 paperCol = vec3(0.945, 0.905, 0.825);
       diffuseColor.rgb = mix(paperCol, diffuseColor.rgb * (1.0 - wetEdge * 0.18), mask);`
    );
  };
  return mat;
}

const DIR_ANGLES = HEX_DIRS.map((d) => {
  const wp = hexToWorld(d.q, d.r, 1);
  return Math.atan2(wp.z, wp.x);
});

export class GuanScene {
  constructor(canvas, calloutLayer) {
    this.canvas = canvas;
    this.calloutLayer = calloutLayer;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    // Warm aged Xuan paper background matching tsuba/scroll.js!
    this.renderer.setClearColor(0xdfd1b6, 1);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();

    // Rotatable isometric orthographic camera aligned symmetrically to flat-top hexes
    this.frustumSize = 21;
    this.targetFrustumSize = 21;
    this.camTarget = new THREE.Vector3(0, 0, 0);
    this.camGoal = new THREE.Vector3(0, 0, 0);
    this.camYaw = Math.PI / 2;
    this.camYawGoal = Math.PI / 2;
    this.maxPanRadius = 38;

    const aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight);
    this.camera = new THREE.OrthographicCamera(
      (-this.frustumSize * aspect) / 2,
      (this.frustumSize * aspect) / 2,
      this.frustumSize / 2,
      -this.frustumSize / 2,
      -100,
      200
    );
    this.updateCameraTransform();

    this.raycaster = new THREE.Raycaster();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

    // Warm luminous daylight over Xuan paper (keeps watercolor washes bright & vivid!)
    const hemi = new THREE.HemisphereLight(0xffffff, 0xe8dcc4, 1.28);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfffaf0, 0.52);
    sun.position.set(22, 38, 18);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 110;
    const d = 32;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0008;
    this.scene.add(sun);

    const rim = new THREE.DirectionalLight(0xc8dce4, 0.18);
    rim.position.set(-22, 16, -20);
    this.scene.add(rim);

    // Shared geometries
    this.geo = {
      hexRoad:         makeHexPrismGeo(HEX_RADIUS * 0.96, 0.18),
      hexPasture:      makeHexPrismGeo(HEX_RADIUS * 0.96, 0.20),
      hexWater:        makeHexPrismGeo(HEX_RADIUS * 0.96, 0.12),
      hexRidge:        makeHexPrismGeo(HEX_RADIUS * 0.96, 0.42),
      hexHamlet:       makeHexPrismGeo(HEX_RADIUS * 0.96, 0.24),
      hexGhost:        makeHexPrismGeo(HEX_RADIUS * 0.94, 0.18),
      hexOutline:      makeHexOutlineGeo(HEX_RADIUS * 0.965),
      hexOutlineSmall: makeHexOutlineGeo(HEX_RADIUS * 0.80),
      box:  new THREE.BoxGeometry(1, 1, 1),
      cone: new THREE.ConeGeometry(0.5, 1, 4),
      octa: new THREE.OctahedronGeometry(0.24, 0),
      beam: new THREE.CylinderGeometry(0.32, 0.44, 4.2, 8, 1, true),
    };

    const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.maxAniso = maxAniso;

    // 3 hand-painted watercolor variations per biome (top cap texture + clean complementary mineral side!)
    this.biomeVariants = {};
    const variantDefs = [
      { key: BIOME.ROAD,        kind: 'road',             side: 0xc2a87c, seeds: [101, 102, 103] },
      { key: BIOME.PASTURE,     kind: 'pasture',          side: 0x7ba064, seeds: [201, 202, 203] },
      { key: 'pastureIrrigated',kind: 'pastureIrrigated', side: 0x7ca658, seeds: [211, 212, 213] },
      { key: BIOME.WATER,       kind: 'water',            side: 0x528f9a, seeds: [301, 302, 303] },
      { key: BIOME.RIDGE,       kind: 'ridge',            side: 0x787d85, seeds: [401, 402, 403] },
      { key: BIOME.HAMLET,      kind: 'hamlet',           side: 0xc47258, seeds: [501, 502, 503] },
      { key: 'razed',           kind: 'razed',            side: 0x6a6158, seeds: [601, 602, 603] },
    ];
    for (const vd of variantDefs) {
      const sideMat = new THREE.MeshLambertMaterial({ color: vd.side });
      this.biomeVariants[vd.key] = vd.seeds.map((sd) => {
        const tex = makePainterlyTex(vd.kind, sd, maxAniso);
        const topMat = new THREE.MeshLambertMaterial({ map: tex });
        return { tex, sideMat, topMat, pair: [sideMat, topMat, sideMat] };
      });
    }

    // Shared accent materials
    this.mats = {
      [BIOME.WATER]:    new THREE.MeshLambertMaterial({ color: 0x69a8b2 }),
      waterBank:        new THREE.MeshLambertMaterial({ color: 0x486e75 }),
      waterFlow:        new THREE.MeshBasicMaterial({ color: 0xfbf7ec, transparent: true, opacity: 0.72 }),
      sumiRim:          new THREE.LineBasicMaterial({ color: 0x4a3b2c, transparent: true, opacity: 0.34 }),
      darkRoof:         new THREE.MeshLambertMaterial({ color: 0x2f2c29 }),
      wood:             new THREE.MeshLambertMaterial({ color: 0x94613b }),
      woodDark:         new THREE.MeshLambertMaterial({ color: 0x5e3c22 }),
      gold:             new THREE.MeshLambertMaterial({ color: 0xdca834 }),
      stoneBlock:       new THREE.MeshLambertMaterial({ color: 0x94989e }),
      towerStone:       new THREE.MeshLambertMaterial({ color: 0x585d66 }),
      beaconLit:        new THREE.MeshBasicMaterial({ color: 0xe66a24 }),
      beaconOff:        new THREE.MeshLambertMaterial({ color: 0x5a5650 }),
      ivory:            new THREE.MeshLambertMaterial({ color: 0xfaf5e8 }),
      sumiRobe:         new THREE.MeshLambertMaterial({ color: 0x2d2620 }),
      pikeShaft:        new THREE.MeshLambertMaterial({ color: 0x664124 }),
      pikeBlade:        new THREE.MeshBasicMaterial({ color: 0x353c45 }),
      boatHull:         new THREE.MeshLambertMaterial({ color: 0x764928 }),
      boatSail:         new THREE.MeshLambertMaterial({ color: 0xfcf7ea }),
      wraithSteed:      new THREE.MeshLambertMaterial({ color: 0x1a1718, transparent: true, opacity: 0.88 }),
      wraithCloak:      new THREE.MeshLambertMaterial({ color: 0x100e0f, transparent: true, opacity: 0.94 }),
      wraithGlow:       new THREE.MeshBasicMaterial({ color: 0xb8201b }),
      wraithAura:       new THREE.MeshBasicMaterial({ color: 0x282120, transparent: true, opacity: 0.22 }),
      arrowPlayer:      new THREE.MeshBasicMaterial({ color: 0x2b2218 }),
      arrowEnemy:       new THREE.MeshBasicMaterial({ color: 0xb8201b }),
      steleBody:        new THREE.MeshLambertMaterial({ color: 0x353330 }),
      ruinStone:        new THREE.MeshLambertMaterial({ color: 0x7c7366 }),
      antiquityBronze:  new THREE.MeshLambertMaterial({ color: 0x9e7430 }),
      jadeCrystal:      new THREE.MeshBasicMaterial({ color: 0x1e966c }),
      cinnabarCrystal:  new THREE.MeshBasicMaterial({ color: 0xc2281e }),
    };

    // Scene groups
    this.steppeGroup = new THREE.Group();
    this.veinGroup = new THREE.Group();
    this.tileGroup = new THREE.Group();
    this.steleGroup = new THREE.Group();
    this.relicGroup = new THREE.Group();
    this.boatGroup = new THREE.Group();
    this.raidRouteGroup = new THREE.Group();
    this.entityGroup = new THREE.Group();
    this.arrowGroup = new THREE.Group();
    this.previewGroup = new THREE.Group();
    this.fxGroup = new THREE.Group();
    this.scene.add(
      this.steppeGroup,
      this.veinGroup,
      this.tileGroup,
      this.steleGroup,
      this.relicGroup,
      this.boatGroup,
      this.raidRouteGroup,
      this.entityGroup,
      this.arrowGroup,
      this.previewGroup,
      this.fxGroup
    );

    this.tileMeshes = new Map();
    this.steleMeshes = new Map();
    this.relicMeshes = new Map();
    this.villagerMeshes = new Map();
    this.raiderMeshes = new Map();
    this.boatMeshes = new Map();
    this.arrowMeshes = [];
    this.particles = [];
    this.callouts = [];
    this.previewBadges = [];
    this.lastMapVersion = -1;
    this.lastVeinSig = '';
    this.lastRaidRouteVersion = -1;
    this.animClock = 0;

    this.raidBeacon = this.createRaidBeacon();
    this.scene.add(this.raidBeacon);

    this.buildWashiScrollBackdrop();
    this.resize();
  }

  buildWashiScrollBackdrop() {
    // 1. Razor-sharp high-DPI repeating Xuan paper across a vast 600x600 world (~42 texels/unit!)
    const paperCanvas = createTileableWashiCanvas(512, 8842);
    const paperTex = new THREE.CanvasTexture(paperCanvas);
    paperTex.colorSpace = THREE.SRGBColorSpace;
    paperTex.wrapS = THREE.RepeatWrapping;
    paperTex.wrapT = THREE.RepeatWrapping;
    paperTex.repeat.set(50, 50);
    paperTex.anisotropy = this.maxAniso;

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(600, 600),
      new THREE.MeshLambertMaterial({ map: paperTex })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.02;
    ground.receiveShadow = true;
    this.steppeGroup.add(ground);

    // 2. Crisp 3D vector cartographer's dashed compass rings for the 3 Radial Depth Zones (never blurry!)
    const zoneRings = [
      { radius: 12.2, segs: 96, opacity: 0.22 }, // Inner Pass
      { radius: 24.0, segs: 128, opacity: 0.26 }, // Jade Steppe
      { radius: 36.0, segs: 160, opacity: 0.28 }, // Deep Frontier
    ];
    for (const zr of zoneRings) {
      const pts = [];
      for (let i = 0; i < zr.segs; i += 2) {
        const a1 = (i / zr.segs) * Math.PI * 2;
        const a2 = ((i + 0.65) / zr.segs) * Math.PI * 2;
        pts.push(
          Math.cos(a1) * zr.radius, 0.01, Math.sin(a1) * zr.radius,
          Math.cos(a2) * zr.radius, 0.01, Math.sin(a2) * zr.radius
        );
      }
      const rg = new THREE.BufferGeometry();
      rg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      const rm = new THREE.LineBasicMaterial({ color: 0x6b563c, transparent: true, opacity: zr.opacity });
      this.steppeGroup.add(new THREE.LineSegments(rg, rm));
    }

    // 3. Delicate sumi-ink hex lattice inked gently onto the Xuan paper (radius 24)
    const linePts = [];
    const r = HEX_RADIUS * 0.965;
    for (let q = -24; q <= 24; q++) {
      for (let rr = -24; rr <= 24; rr++) {
        if (hexDist(0, 0, q, rr) > 24) continue;
        const wp = hexToWorld(q, rr);
        for (let i = 0; i < 6; i++) {
          const a1 = (i * Math.PI) / 3;
          const a2 = ((i + 1) * Math.PI) / 3;
          linePts.push(
            wp.x + Math.cos(a1) * r, 0.005, wp.z + Math.sin(a1) * r,
            wp.x + Math.cos(a2) * r, 0.005, wp.z + Math.sin(a2) * r
          );
        }
      }
    }
    const gridGeo = new THREE.BufferGeometry();
    gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePts, 3));
    const gridMat = new THREE.LineBasicMaterial({
      color: 0x4c3c2a,
      transparent: true,
      opacity: 0.14,
    });
    this.steppeGroup.add(new THREE.LineSegments(gridGeo, gridMat));
  }

  createRaidBeacon() {
    const g = new THREE.Group();
    const chevronShape = new THREE.Shape();
    chevronShape.moveTo(0, 1.15);
    chevronShape.lineTo(0.95, -0.7);
    chevronShape.lineTo(0, -0.25);
    chevronShape.lineTo(-0.95, -0.7);
    chevronShape.closePath();
    const geom = new THREE.ShapeGeometry(chevronShape);
    geom.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(
      geom,
      new THREE.MeshBasicMaterial({
        color: 0xa8221b,
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
      })
    );
    g.add(mesh);
    g.visible = false;
    return g;
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.updateCameraFrustum();
  }

  updateCameraFrustum() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    const aspect = w / Math.max(1, h);
    this.camera.left = (-this.frustumSize * aspect) / 2;
    this.camera.right = (this.frustumSize * aspect) / 2;
    this.camera.top = this.frustumSize / 2;
    this.camera.bottom = -this.frustumSize / 2;
    this.camera.updateProjectionMatrix();
  }

  updateCameraTransform() {
    const horizDist = 42.0;
    const height = 40.5;
    this.camera.position.set(
      this.camTarget.x + Math.cos(this.camYaw) * horizDist,
      height,
      this.camTarget.z + Math.sin(this.camYaw) * horizDist
    );
    this.camera.lookAt(this.camTarget);
  }

  rotateCameraStep(dir = 1) {
    this.camYawGoal += dir * (Math.PI / 3);
  }

  orbitCameraByRadians(deltaRad) {
    this.camYawGoal += deltaRad;
  }

  panByScreenDelta(dxPx, dyPx) {
    const h = Math.max(1, this.canvas.clientHeight);
    const unitsPerPx = this.frustumSize / h;
    const rightX = Math.sin(this.camYaw);
    const rightZ = -Math.cos(this.camYaw);
    const downX = Math.cos(this.camYaw);
    const downZ = Math.sin(this.camYaw);

    const moveRight = -dxPx * unitsPerPx;
    const moveDown = -dyPx * unitsPerPx * 1.48;
    const lim = this.maxPanRadius;

    this.camGoal.x = THREE.MathUtils.clamp(this.camGoal.x + moveRight * rightX + moveDown * downX, -lim, lim);
    this.camGoal.z = THREE.MathUtils.clamp(this.camGoal.z + moveRight * rightZ + moveDown * downZ, -lim, lim);
  }

  panByKeys(rx, ry, dt) {
    if (rx === 0 && ry === 0) return;
    const speed = this.frustumSize * 0.78 * dt;
    const rightX = Math.sin(this.camYaw);
    const rightZ = -Math.cos(this.camYaw);
    const downX = Math.cos(this.camYaw);
    const downZ = Math.sin(this.camYaw);
    const lim = this.maxPanRadius;
    this.camGoal.x = THREE.MathUtils.clamp(this.camGoal.x + (rx * rightX + ry * downX) * speed, -lim, lim);
    this.camGoal.z = THREE.MathUtils.clamp(this.camGoal.z + (rx * rightZ + ry * downZ) * speed, -lim, lim);
  }

  zoomBy(factor) {
    this.targetFrustumSize = THREE.MathUtils.clamp(this.targetFrustumSize * factor, 10.5, 48);
  }

  centerCamera() {
    this.camGoal.set(0, 0, 0);
    this.targetFrustumSize = 21;
    this.camYawGoal = Math.PI / 2;
  }

  screenToHex(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera({ x: ndcX, y: ndcY }, this.camera);
    const hit = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(this.groundPlane, hit)) {
      return worldToHex(hit.x, hit.z);
    }
    return null;
  }

  worldToScreen(x, y, z) {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    return {
      x: (v.x * 0.5 + 0.5) * w,
      y: (-v.y * 0.5 + 0.5) * h,
    };
  }

  /**
   * Render revealed hidden Jade & Cinnabar Veins ("always there beneath the earth!").
   * Completely invisible while sim.veinSight === 0.
   */
  syncVeins(sim) {
    const centerHex = worldToHex(this.camTarget.x, this.camTarget.z);
    const sig = `${sim.veinSight}:${sim.mapVersion}:${Math.round(centerHex.q / 4)},${Math.round(centerHex.r / 4)}`;
    if (this.lastVeinSig === sig) {
      // Gentle shimmer
      for (const ch of this.veinGroup.children) {
        if (ch.userData.crystal) {
          ch.userData.crystal.rotation.y = this.animClock * 0.9 + ch.userData.phase;
        }
      }
      return;
    }
    this.lastVeinSig = sig;

    while (this.veinGroup.children.length > 0) {
      this.veinGroup.remove(this.veinGroup.children[0]);
    }
    if (sim.veinSight < 1) return;

    const scanR = 22;
    for (let dq = -scanR; dq <= scanR; dq++) {
      for (let dr = -scanR; dr <= scanR; dr++) {
        if (hexDist(0, 0, dq, dr) > scanR) continue;
        const q = centerHex.q + dq;
        const r = centerHex.r + dr;
        const vein = sim.getVein(q, r);
        if (!vein || vein.tier > sim.veinSight) continue;

        const wp = hexToWorld(q, r);
        const tile = sim.tiles.get(hexKey(q, r));
        const baseY = tile && tile.built ? (tile.biome === BIOME.RIDGE ? 0.44 : 0.24) : 0.04;
        const isJade = vein.kind === 'jade';
        const col = isJade ? 0x1e8c66 : 0xb5241c;

        const g = new THREE.Group();
        g.position.set(wp.x, baseY, wp.z);

        const ring = new THREE.Mesh(
          makeRingGeo(0.54, 0.72, 6),
          new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: tile ? 0.55 : 0.38 })
        );
        ring.rotation.y = Math.PI / 6;
        g.add(ring);

        const crystal = new THREE.Mesh(this.geo.octa, isJade ? this.mats.jadeCrystal : this.mats.cinnabarCrystal);
        crystal.scale.set(0.65, 0.95, 0.65);
        crystal.position.set(0.32, 0.20, -0.26);
        g.userData.crystal = crystal;
        g.userData.phase = q * 0.7 + r * 1.1;
        g.add(crystal);

        this.veinGroup.add(g);
      }
    }
  }

  syncTiles(sim) {
    if (this.lastMapVersion === sim.mapVersion) {
      this.animateTiles(sim);
      return;
    }
    this.lastMapVersion = sim.mapVersion;

    while (this.tileGroup.children.length > 0) {
      this.tileGroup.remove(this.tileGroup.children[0]);
    }
    this.tileMeshes.clear();

    for (const [key, tile] of sim.tiles.entries()) {
      const f = sim.features.get(key) || {};
      const g = this.buildTileMesh(tile, f, sim.tiles, sim.priorityTowers.has(key), sim.time);
      const wp = hexToWorld(tile.q, tile.r);
      g.position.set(wp.x, 0, wp.z);
      this.tileGroup.add(g);
      this.tileMeshes.set(key, g);
    }
  }

  buildTileMesh(tile, f, tileMap, isPriorityTower = false, nowTime = 0) {
    const g = new THREE.Group();
    g.userData = { tileKey: tile.key };

    // Staked land blueprint (Water starts built immediately so no builder floats on water!)
    if (!tile.built) {
      const base = new THREE.Mesh(
        this.geo.hexWater,
        new THREE.MeshBasicMaterial({
          color: BIOME_INFO[tile.biome].topHex,
          transparent: true,
          opacity: 0.36,
        })
      );
      base.position.y = 0.05;
      g.add(base);

      const outline = new THREE.Line(
        this.geo.hexOutline,
        new THREE.LineBasicMaterial({ color: 0x3b2e20 })
      );
      outline.position.y = 0.12;
      g.add(outline);

      const inner = new THREE.Line(
        this.geo.hexOutlineSmall,
        new THREE.LineBasicMaterial({ color: 0xa8261e, transparent: true, opacity: 0.65 })
      );
      inner.position.y = 0.13;
      g.add(inner);

      const prog = new THREE.Mesh(
        this.geo.box,
        new THREE.MeshBasicMaterial({ color: BIOME_INFO[tile.biome].sideHex })
      );
      prog.scale.set(0.32, 0.05, 0.32);
      prog.position.y = 0.14;
      g.userData.progBar = prog;
      g.add(prog);
      return g;
    }

    let baseGeo = this.geo.hexRoad;
    let baseH = 0.18;
    let variantKey = tile.biome;

    if (tile.biome === BIOME.PASTURE) {
      baseGeo = this.geo.hexPasture;
      baseH = 0.20;
      if (f.irrigated) variantKey = 'pastureIrrigated';
    } else if (tile.biome === BIOME.WATER) {
      baseGeo = this.geo.hexWater;
      baseH = 0.12;
    } else if (tile.biome === BIOME.RIDGE) {
      baseGeo = this.geo.hexRidge;
      baseH = 0.42;
    } else if (tile.biome === BIOME.HAMLET) {
      baseGeo = this.geo.hexHamlet;
      baseH = 0.24;
    }

    if (tile.destroyed) {
      variantKey = 'razed';
    }

    const variants = this.biomeVariants[variantKey] || this.biomeVariants[BIOME.ROAD];
    const vIdx = Math.abs(tile.q * 7 + tile.r * 13) % variants.length;
    const chosen = variants[vIdx];

    // If freshly placed/built (< 0.85s), animate an organic watercolor pigment bloom across the hex!
    const freshAge = nowTime - (tile.builtAt ?? tile.placedAt);
    let matArray = chosen.pair;
    let bloomMat = null;
    if (nowTime > 0.2 && freshAge >= 0 && freshAge < 0.85) {
      bloomMat = makeWatercolorBloomMaterial(chosen.tex, (tile.q * 3.1 + tile.r * 5.7) % 17.0);
      bloomMat.userData.bloomUniform.value = Math.min(1, freshAge / 0.85);
      matArray = [chosen.sideMat, bloomMat, chosen.sideMat];
    }

    const base = new THREE.Mesh(baseGeo, matArray);
    base.position.y = baseH * 0.5;
    base.receiveShadow = true;
    base.castShadow = true;
    g.add(base);
    g.userData.baseMesh = base;
    if (bloomMat) {
      g.userData.bloomMat = bloomMat;
      g.userData.staticPair = chosen.pair;
      g.userData.bloomStart = tile.builtAt ?? tile.placedAt;
    }

    // Delicate hand-inked sumi rim around non-water tiles (woodblock clarity on washi!)
    if (tile.biome !== BIOME.WATER) {
      const rim = new THREE.Line(this.geo.hexOutline, this.mats.sumiRim);
      rim.position.y = baseH + 0.008;
      g.add(rim);
    }

    const hpBar = new THREE.Mesh(
      this.geo.box,
      new THREE.MeshBasicMaterial({ color: tile.destroyed ? 0xc48c20 : 0xb5241c })
    );
    hpBar.scale.set(0.85, 0.06, 0.1);
    hpBar.position.set(0, baseH + 0.18, 0);
    hpBar.visible = false;
    g.userData.hpBar = hpBar;
    g.add(hpBar);

    if (tile.destroyed) {
      for (let i = 0; i < 3; i++) {
        const r = new THREE.Mesh(this.geo.box, this.mats.stoneBlock);
        r.scale.set(0.22, 0.14, 0.22);
        r.position.set((i - 1) * 0.26, baseH + 0.06, (i % 2 - 0.5) * 0.2);
        r.rotation.y = i * 0.8;
        g.add(r);
      }
      const repairOutline = new THREE.Line(
        this.geo.hexOutlineSmall,
        new THREE.LineBasicMaterial({ color: 0xb87618, transparent: true, opacity: 0.65 })
      );
      repairOutline.position.y = baseH + 0.04;
      g.userData.repairOutline = repairOutline;
      g.add(repairOutline);
      return g;
    }

    if (tile.biome === BIOME.ROAD) {
      const paver = new THREE.Mesh(this.geo.box, new THREE.MeshLambertMaterial({ color: 0xb69c72 }));
      paver.scale.set(0.34, 0.035, 0.34);
      paver.position.y = baseH + 0.01;
      paver.rotation.y = Math.PI / 4;
      g.add(paver);
    }

    if (tile.biome === BIOME.WATER) {
      this.buildDynamicWaterDetails(g, tile, tileMap, baseH);
    }

    if (tile.biome === BIOME.PASTURE) {
      if (f.granary) {
        const plinth = new THREE.Mesh(this.geo.box, this.mats.wood);
        plinth.scale.set(0.62, 0.32, 0.62);
        plinth.rotation.y = Math.PI / 4;
        plinth.position.y = baseH + 0.16;
        plinth.castShadow = true;
        g.add(plinth);

        const roof1 = new THREE.Mesh(this.geo.cone, this.mats.darkRoof);
        roof1.scale.set(1.04, 0.28, 1.04);
        roof1.position.y = baseH + 0.43;
        roof1.castShadow = true;
        g.add(roof1);

        const finial = new THREE.Mesh(this.geo.box, this.mats.gold);
        finial.scale.set(0.11, 0.11, 0.11);
        finial.rotation.y = Math.PI / 4;
        finial.position.y = baseH + 0.59;
        g.add(finial);
      } else {
        const tuftMat = f.irrigated ? this.mats.gold : new THREE.MeshLambertMaterial({ color: 0x5c8442 });
        const offsets = [[-0.28, -0.2], [0.25, -0.22], [-0.22, 0.24], [0.28, 0.2]];
        for (const [ox, oz] of offsets) {
          const tuft = new THREE.Mesh(this.geo.box, tuftMat);
          tuft.scale.set(0.15, f.irrigated ? 0.19 : 0.11, 0.15);
          tuft.position.set(ox, baseH + (f.irrigated ? 0.095 : 0.055), oz);
          g.add(tuft);
        }
      }
    }

    if (tile.biome === BIOME.HAMLET) {
      const body = new THREE.Mesh(this.geo.box, this.mats.ivory);
      body.scale.set(f.courtyard ? 0.66 : 0.52, 0.28, f.courtyard ? 0.66 : 0.52);
      body.rotation.y = Math.PI / 4;
      body.position.y = baseH + 0.14;
      body.castShadow = true;
      g.add(body);

      const roof = new THREE.Mesh(this.geo.cone, this.mats.darkRoof);
      roof.scale.set(f.courtyard ? 1.06 : 0.86, 0.27, f.courtyard ? 1.06 : 0.86);
      roof.position.y = baseH + 0.40;
      roof.castShadow = true;
      g.add(roof);

      if (f.courtyard) {
        const lantern = new THREE.Mesh(this.geo.box, this.mats.beaconLit);
        lantern.scale.set(0.11, 0.11, 0.11);
        lantern.position.set(0, baseH + 0.56, 0);
        g.add(lantern);
      }
    }

    if (tile.biome === BIOME.RIDGE) {
      if (f.watchtower) {
        this.buildSleekWatchtower(g, baseH, f.fortified, isPriorityTower);
      } else {
        const wall = new THREE.Mesh(this.geo.box, this.mats.towerStone);
        wall.scale.set(0.72, 0.22, 0.28);
        wall.position.set(0, baseH + 0.11, -0.14);
        wall.castShadow = true;
        g.add(wall);

        const block1 = new THREE.Mesh(this.geo.box, this.mats.stoneBlock);
        block1.scale.set(0.22, 0.16, 0.22);
        block1.position.set(-0.22, baseH + 0.08, 0.26);
        g.add(block1);

        const block2 = new THREE.Mesh(this.geo.box, this.mats.stoneBlock);
        block2.scale.set(0.18, 0.14, 0.18);
        block2.position.set(0.2, baseH + 0.07, 0.24);
        g.add(block2);
      }
    }

    return g;
  }

  buildSleekWatchtower(g, baseH, fortified, isPriority = false) {
    const shaftH = fortified ? 0.72 : 0.54;
    const shaftW = fortified ? 0.42 : 0.36;

    if (isPriority) {
      const halo = new THREE.Mesh(
        makeRingGeo(0.72, 0.88, 6),
        new THREE.MeshBasicMaterial({ color: 0xb8241c, transparent: true, opacity: 0.88 })
      );
      halo.rotation.y = Math.PI / 6;
      halo.position.y = baseH + 0.03;
      g.add(halo);
    }

    const plinth = new THREE.Mesh(this.geo.box, this.mats.towerStone);
    plinth.scale.set(shaftW + 0.14, 0.12, shaftW + 0.14);
    plinth.rotation.y = Math.PI / 4;
    plinth.position.y = baseH + 0.06;
    plinth.castShadow = true;
    g.add(plinth);

    const shaft = new THREE.Mesh(this.geo.box, this.mats.towerStone);
    shaft.scale.set(shaftW, shaftH, shaftW);
    shaft.rotation.y = Math.PI / 4;
    shaft.position.y = baseH + 0.12 + shaftH * 0.5;
    shaft.castShadow = true;
    g.add(shaft);

    const deckY = baseH + 0.12 + shaftH;
    const deck = new THREE.Mesh(this.geo.box, this.mats.darkRoof);
    deck.scale.set(shaftW + 0.18, 0.08, shaftW + 0.18);
    deck.rotation.y = Math.PI / 4;
    deck.position.y = deckY + 0.03;
    deck.castShadow = true;
    g.add(deck);

    if (fortified) {
      const eave = new THREE.Mesh(this.geo.cone, this.mats.darkRoof);
      eave.scale.set(0.80, 0.20, 0.80);
      eave.position.y = deckY + 0.23;
      g.add(eave);
    }

    const brazier = new THREE.Mesh(this.geo.box, this.mats.beaconOff);
    brazier.scale.set(0.11, 0.11, 0.11);
    brazier.rotation.y = Math.PI / 4;
    brazier.position.y = deckY + (fortified ? 0.35 : 0.13);
    g.userData.brazier = brazier;
    g.add(brazier);
  }

  buildDynamicWaterDetails(g, tile, tileMap, baseH) {
    const waterDirs = [];
    const landDirs = [];

    for (let d = 0; d < 6; d++) {
      const n = HEX_DIRS[d];
      const nt = tileMap.get(hexKey(tile.q + n.q, tile.r + n.r));
      if (nt && nt.built && !nt.destroyed) {
        if (nt.biome === BIOME.WATER) waterDirs.push(d);
        else landDirs.push(d);
      }
    }

    const ripples = [];
    for (const d of waterDirs) {
      const ang = DIR_ANGLES[d];
      const arm = new THREE.Mesh(this.geo.box, this.mats[BIOME.WATER]);
      arm.scale.set(0.92, baseH, 0.72);
      arm.position.set(Math.cos(ang) * 0.46, baseH * 0.5, Math.sin(ang) * 0.46);
      arm.rotation.y = -ang;
      arm.receiveShadow = true;
      g.add(arm);

      const flow = new THREE.Mesh(this.geo.box, this.mats.waterFlow);
      flow.scale.set(0.46, 0.02, 0.09);
      flow.position.set(Math.cos(ang) * 0.42, baseH + 0.015, Math.sin(ang) * 0.42);
      flow.rotation.y = -ang;
      flow.userData = { baseDist: 0.42, ang };
      ripples.push(flow);
      g.add(flow);
    }

    if (waterDirs.length === 0) {
      const ripple = new THREE.Mesh(this.geo.box, this.mats.waterFlow);
      ripple.scale.set(0.48, 0.02, 0.10);
      ripple.position.y = baseH + 0.015;
      ripples.push(ripple);
      g.add(ripple);
    }
    g.userData.ripples = ripples;

    for (const d of landDirs) {
      const ang = DIR_ANGLES[d];
      const edgeDist = HEX_RADIUS * 0.80;
      const curb = new THREE.Mesh(this.geo.box, this.mats.waterBank);
      curb.scale.set(0.08, 0.055, 0.82);
      curb.position.set(Math.cos(ang) * edgeDist, baseH + 0.02, Math.sin(ang) * edgeDist);
      curb.rotation.y = -ang;
      g.add(curb);
    }

    const landSet = new Set(landDirs);
    let straightDir = -1;
    for (const d of landDirs) {
      if (landSet.has((d + 3) % 6)) {
        straightDir = d;
        break;
      }
    }

    if (straightDir !== -1) {
      const ang = DIR_ANGLES[straightDir];
      const bridge = new THREE.Group();
      bridge.rotation.y = -ang;

      const deck = new THREE.Mesh(this.geo.box, this.mats.wood);
      deck.scale.set(1.58, 0.06, 0.28);
      deck.position.y = baseH + 0.055;
      deck.castShadow = true;
      bridge.add(deck);

      for (const rz of [-0.13, 0.13]) {
        const rail = new THREE.Mesh(this.geo.box, this.mats.woodDark);
        rail.scale.set(1.52, 0.05, 0.035);
        rail.position.set(0, baseH + 0.095, rz);
        bridge.add(rail);
      }
      g.add(bridge);
    } else if (landDirs.length >= 2 && waterDirs.length >= 1) {
      let pair = null;
      for (const d of landDirs) {
        if (landSet.has((d + 2) % 6)) {
          pair = [d, (d + 2) % 6];
          break;
        }
      }
      if (pair) {
        const pier = new THREE.Mesh(this.geo.box, this.mats.woodDark);
        pier.scale.set(0.28, 0.08, 0.28);
        pier.position.y = baseH + 0.04;
        g.add(pier);

        for (const d of pair) {
          const ang = DIR_ANGLES[d];
          const span = new THREE.Mesh(this.geo.box, this.mats.wood);
          span.scale.set(0.84, 0.055, 0.24);
          span.position.set(Math.cos(ang) * 0.42, baseH + 0.055, Math.sin(ang) * 0.42);
          span.rotation.y = -ang;
          span.castShadow = true;
          g.add(span);
        }
      }
    }
  }

  animateTiles(sim) {
    this.animClock += 0.03;
    for (const [key, g] of this.tileMeshes.entries()) {
      const tile = sim.tiles.get(key);
      if (!tile) continue;

      const age = sim.time - tile.placedAt;
      if (age >= 0 && age < 0.28) {
        const t = age / 0.28;
        const s = 0.35 + 0.65 * Math.min(1, t * 1.15);
        g.scale.set(1, s, 1);
      } else if (g.scale.y !== 1) {
        g.scale.set(1, 1, 1);
      }

      // Advance animated watercolor bloom on freshly placed/finished hexes!
      if (g.userData.bloomMat) {
        const bAge = sim.time - g.userData.bloomStart;
        const p = Math.min(1, Math.max(0, bAge / 0.85));
        g.userData.bloomMat.userData.bloomUniform.value = p;
        if (p >= 1) {
          g.userData.baseMesh.material = g.userData.staticPair;
          g.userData.bloomMat.dispose();
          g.userData.bloomMat = null;
        }
      }

      if (!tile.built && g.userData.progBar) {
        const p = Math.max(0.05, tile.buildProgress / 100);
        g.userData.progBar.scale.y = p * 0.55;
        g.userData.progBar.position.y = 0.14 + p * 0.275;
      }

      if (g.userData.repairOutline) {
        const isPrio = sim.priorityRepairKey === tile.key;
        g.userData.repairOutline.material.opacity = isPrio
          ? 0.65 + Math.sin(this.animClock * 4) * 0.3
          : tile.hp > 2
            ? 0.85
            : 0.40;
      }

      if (g.userData.brazier) {
        const manned = tile.occupants.length > 0;
        g.userData.brazier.material = manned ? this.mats.beaconLit : this.mats.beaconOff;
        if (manned) {
          const s = 0.115 + Math.sin(this.animClock * 3.5 + tile.q) * 0.018;
          g.userData.brazier.scale.set(s, s * 1.15, s);
        } else {
          g.userData.brazier.scale.set(0.10, 0.10, 0.10);
        }
      }

      if (g.userData.ripples) {
        for (const r of g.userData.ripples) {
          if (r.userData && r.userData.ang !== undefined) {
            const slide = Math.sin(this.animClock * 1.4 + tile.q + tile.r) * 0.12;
            const d = r.userData.baseDist + slide;
            r.position.x = Math.cos(r.userData.ang) * d;
            r.position.z = Math.sin(r.userData.ang) * d;
          } else {
            r.position.x = Math.sin(this.animClock + tile.q * 0.9 + tile.r) * 0.14;
          }
        }
      }

      if (g.userData.hpBar) {
        const rebuildingRazed = tile.destroyed && tile.hp > 2;
        const damagedBuilt = tile.built && !tile.destroyed && tile.hp < tile.maxHp * 0.96;
        g.userData.hpBar.visible = rebuildingRazed || damagedBuilt;
        if (rebuildingRazed) {
          const pct = Math.min(1, tile.hp / (tile.maxHp * 0.65));
          g.userData.hpBar.scale.x = Math.max(0.08, pct * 0.85);
        } else if (damagedBuilt) {
          g.userData.hpBar.scale.x = Math.max(0.06, (tile.hp / tile.maxHp) * 0.85);
        }
      }
    }
  }

  syncSteles(sim, t) {
    for (const stele of sim.steles) {
      let g = this.steleMeshes.get(stele.key);
      if (!g) {
        g = new THREE.Group();
        const wp = hexToWorld(stele.q, stele.r);
        g.position.set(wp.x, 0, wp.z);

        const base = new THREE.Mesh(this.geo.hexHamlet, this.mats.steleBody);
        base.position.y = 0.12;
        g.add(base);

        const pillar = new THREE.Mesh(this.geo.box, this.mats.steleBody);
        pillar.scale.set(0.38, 1.75, 0.24);
        pillar.position.y = 1.0;
        pillar.castShadow = true;
        g.add(pillar);

        const seal = new THREE.Mesh(
          this.geo.octa,
          new THREE.MeshBasicMaterial({ color: stele.color })
        );
        seal.scale.set(0.85, 1.15, 0.85);
        seal.position.y = 2.15;
        g.userData.seal = seal;
        g.add(seal);

        const ring = new THREE.Mesh(
          makeRingGeo(0.74, 0.90, 24),
          new THREE.MeshBasicMaterial({
            color: stele.color,
            transparent: true,
            opacity: 0.45,
          })
        );
        ring.position.y = 0.26;
        g.userData.ring = ring;
        g.add(ring);

        this.steleGroup.add(g);
        this.steleMeshes.set(stele.key, g);
      }

      g.userData.seal.rotation.y = t * 1.4;
      g.userData.seal.position.y = 2.15 + Math.sin(t * 2.5 + stele.q) * 0.08;
      g.userData.ring.material.opacity = stele.completed
        ? 0.92
        : stele.connected
          ? 0.55 + Math.sin(t * 4) * 0.25
          : 0.32;
    }
  }

  /**
   * Render Buried Ruins & Chain-Revealed Antiquities of the World out on the Xuan-paper frontier!
   */
  syncRelics(sim, t) {
    for (const rel of sim.relics) {
      let g = this.relicMeshes.get(rel.key);
      if (!rel.discovered) {
        if (g) g.visible = false;
        continue;
      }

      if (!g) {
        g = new THREE.Group();
        const wp = hexToWorld(rel.q, rel.r);
        g.position.set(wp.x, 0, wp.z);

        const isAnt = rel.isAntiquity;
        const plinth = new THREE.Mesh(
          this.geo.hexHamlet,
          isAnt ? this.mats.antiquityBronze : this.mats.ruinStone
        );
        plinth.position.y = 0.12;
        plinth.castShadow = true;
        g.add(plinth);

        // Weathered twin stone gate pillars (or grand bronze pagoda frame for Antiquities!)
        const pH = isAnt ? 1.35 : 0.78;
        for (const ox of [-0.30, 0.30]) {
          const col = new THREE.Mesh(this.geo.box, isAnt ? this.mats.antiquityBronze : this.mats.ruinStone);
          col.scale.set(0.14, pH, 0.14);
          col.position.set(ox, 0.22 + pH * 0.5, 0);
          col.castShadow = true;
          g.add(col);
        }
        const lintel = new THREE.Mesh(this.geo.box, this.mats.darkRoof);
        lintel.scale.set(isAnt ? 0.96 : 0.78, 0.12, 0.24);
        lintel.position.set(0, 0.24 + pH, 0);
        g.add(lintel);

        // Floating vermilion-gold relic seal gem
        const gemCol = isAnt ? 0xb5241c : 0xc88a1e;
        const gem = new THREE.Mesh(this.geo.octa, new THREE.MeshBasicMaterial({ color: gemCol }));
        gem.scale.set(isAnt ? 1.0 : 0.72, isAnt ? 1.3 : 0.95, isAnt ? 1.0 : 0.72);
        gem.position.y = 0.60 + pH;
        g.userData.gem = gem;
        g.userData.gemBaseY = 0.60 + pH;
        g.add(gem);

        if (isAnt) {
          const beam = new THREE.Mesh(
            this.geo.beam,
            new THREE.MeshBasicMaterial({
              color: 0xc28a24,
              transparent: true,
              opacity: 0.14,
              side: THREE.DoubleSide,
              depthWrite: false,
            })
          );
          beam.position.y = 2.4;
          g.userData.beam = beam;
          g.add(beam);
        }

        const ring = new THREE.Mesh(
          makeRingGeo(0.74, 0.92, 6),
          new THREE.MeshBasicMaterial({ color: gemCol, transparent: true, opacity: 0.55 })
        );
        ring.rotation.y = Math.PI / 6;
        ring.position.y = 0.26;
        g.userData.ring = ring;
        g.add(ring);

        this.relicGroup.add(g);
        this.relicMeshes.set(rel.key, g);
      }

      g.visible = true;
      g.userData.gem.visible = !rel.excavated;
      if (!rel.excavated) {
        g.userData.gem.rotation.y = t * 1.8;
        g.userData.gem.position.y = g.userData.gemBaseY + Math.sin(t * 3 + rel.q) * 0.08;
      }
      g.userData.ring.material.opacity = rel.excavated
        ? 0.18
        : rel.connected
          ? 0.65 + Math.sin(t * 4.5) * 0.25
          : 0.42;
    }
  }

  syncVillagers(sim) {
    const alive = new Set();
    for (const v of sim.villagers) {
      alive.add(v.id);
      let g = this.villagerMeshes.get(v.id);
      if (!g) {
        g = new THREE.Group();
        // Crisp ink-trimmed villager silhouette that reads sharply on bright washi paper!
        const robe = new THREE.Mesh(this.geo.box, this.mats.sumiRobe);
        robe.scale.set(0.20, 0.36, 0.20);
        robe.position.y = 0.18;
        robe.castShadow = true;
        g.add(robe);

        const sash = new THREE.Mesh(this.geo.box, this.mats.ivory);
        sash.scale.set(0.21, 0.14, 0.21);
        sash.position.y = 0.25;
        g.add(sash);

        const hatMat = new THREE.MeshLambertMaterial({ color: ROLE_HAT_COLORS[v.role] });
        const hat = new THREE.Mesh(this.geo.cone, hatMat);
        hat.scale.set(0.40, 0.15, 0.40);
        hat.position.y = 0.43;
        g.userData.hat = hat;
        g.add(hat);

        const carry = new THREE.Mesh(this.geo.box, this.mats.gold);
        carry.scale.set(0.16, 0.16, 0.16);
        carry.position.set(0, 0.56, 0);
        carry.visible = false;
        g.userData.carry = carry;
        g.add(carry);

        const pikeGroup = new THREE.Group();
        const shaft = new THREE.Mesh(this.geo.box, this.mats.pikeShaft);
        shaft.scale.set(0.04, 0.88, 0.04);
        shaft.position.set(0.14, 0.44, 0.04);
        pikeGroup.add(shaft);
        const blade = new THREE.Mesh(this.geo.cone, this.mats.pikeBlade);
        blade.scale.set(0.11, 0.24, 0.11);
        blade.position.set(0.14, 0.96, 0.04);
        pikeGroup.add(blade);
        pikeGroup.visible = false;
        g.userData.pike = pikeGroup;
        g.add(pikeGroup);

        const vhp = new THREE.Mesh(this.geo.box, new THREE.MeshBasicMaterial({ color: 0x3b8c42 }));
        vhp.scale.set(0.36, 0.04, 0.05);
        vhp.position.set(0, 0.78, 0);
        vhp.visible = false;
        g.userData.hp = vhp;
        g.add(vhp);

        this.entityGroup.add(g);
        this.villagerMeshes.set(v.id, g);
      }

      let baseY = 0.22;
      if (v.state === 'garrisoned' && v.garrisonKey) {
        const f = sim.features.get(v.garrisonKey);
        baseY = f?.fortified ? 1.28 : 1.10;
      } else {
        const t = sim.tiles.get(hexKey(v.q, v.r));
        if (t && !t.destroyed && t.biome === BIOME.RIDGE) baseY = 0.44;
        else if (t && !t.destroyed && t.biome === BIOME.WATER) baseY = 0.18;
      }
      const bob = v.state === 'moving' ? Math.abs(Math.sin(v.bobPhase)) * 0.07 : 0;
      g.position.set(v.x, baseY + bob, v.z);
      g.rotation.y = v.facing || 0;

      g.userData.hat.material.color.setHex(ROLE_HAT_COLORS[v.role] || 0x222222);

      g.userData.pike.visible = Boolean(v.isPikeman);
      if (v.isPikeman) {
        const thrust = v.state === 'fighting' ? 0.65 + Math.sin(this.animClock * 8 + v.id) * 0.35 : 0.18;
        g.userData.pike.rotation.x = thrust;
      }

      const hpRatio = v.hp / v.maxHp;
      g.userData.hp.visible = hpRatio < 0.96;
      if (g.userData.hp.visible) {
        g.userData.hp.scale.x = Math.max(0.04, hpRatio * 0.36);
      }

      if (v.carry) {
        g.userData.carry.visible = true;
        if (v.carry === 'grain') g.userData.carry.material = this.mats.gold;
        else if (v.carry === 'stone') g.userData.carry.material = this.mats.stoneBlock;
        else if (v.carry === 'jade') g.userData.carry.material = this.mats.jadeCrystal;
        else if (v.carry === 'cinnabar') g.userData.carry.material = this.mats.cinnabarCrystal;
      } else {
        g.userData.carry.visible = false;
      }
    }

    for (const [id, g] of this.villagerMeshes.entries()) {
      if (!alive.has(id)) {
        this.entityGroup.remove(g);
        this.villagerMeshes.delete(id);
      }
    }
  }

  syncRaiders(sim) {
    const alive = new Set();
    for (const r of sim.raiders) {
      alive.add(r.id);
      let g = this.raiderMeshes.get(r.id);
      if (!g) {
        g = new THREE.Group();
        const isLancer = r.kind === 'lancer';

        const aura = new THREE.Mesh(makeRingGeo(0.08, isLancer ? 0.54 : 0.44, 12), this.mats.wraithAura);
        aura.position.y = 0.04;
        g.add(aura);

        const horse = new THREE.Mesh(this.geo.box, this.mats.wraithSteed);
        horse.scale.set(0.25, 0.24, 0.62);
        horse.position.y = 0.28;
        horse.castShadow = true;
        g.add(horse);

        const head = new THREE.Mesh(this.geo.box, this.mats.wraithSteed);
        head.scale.set(0.14, 0.22, 0.20);
        head.position.set(0, 0.44, 0.28);
        head.rotation.x = 0.35;
        g.add(head);

        const horseEye = new THREE.Mesh(this.geo.box, this.mats.wraithGlow);
        horseEye.scale.set(0.15, 0.038, 0.05);
        horseEye.position.set(0, 0.48, 0.35);
        g.add(horseEye);

        // Sumi-black hooded Nazgûl silhouette on cream Xuan paper!
        const cloakBody = new THREE.Mesh(this.geo.cone, this.mats.wraithCloak);
        cloakBody.scale.set(isLancer ? 0.54 : 0.45, isLancer ? 0.58 : 0.48, isLancer ? 0.54 : 0.45);
        cloakBody.rotation.y = Math.PI / 4;
        cloakBody.position.set(0, isLancer ? 0.62 : 0.56, -0.02);
        cloakBody.castShadow = true;
        g.add(cloakBody);

        const cloakTail = new THREE.Mesh(this.geo.box, this.mats.wraithCloak);
        cloakTail.scale.set(0.18, 0.14, 0.48);
        cloakTail.position.set(0, 0.46, -0.32);
        cloakTail.rotation.x = -0.35;
        g.userData.cloakTail = cloakTail;
        g.add(cloakTail);

        const eyes = new THREE.Mesh(this.geo.box, this.mats.wraithGlow);
        eyes.scale.set(0.12, 0.04, 0.05);
        eyes.position.set(0, isLancer ? 0.72 : 0.65, 0.08);
        g.add(eyes);

        if (isLancer) {
          const crown = new THREE.Mesh(this.geo.cone, this.mats.wraithGlow);
          crown.scale.set(0.18, 0.22, 0.18);
          crown.position.set(0, 0.94, -0.02);
          g.add(crown);

          const lance = new THREE.Mesh(this.geo.box, this.mats.wraithGlow);
          lance.scale.set(0.045, 0.045, 0.96);
          lance.position.set(0.16, 0.54, 0.36);
          g.add(lance);
        } else {
          const pennant = new THREE.Mesh(this.geo.box, this.mats.wraithGlow);
          pennant.scale.set(0.04, 0.38, 0.22);
          pennant.position.set(0.12, 0.72, -0.16);
          g.add(pennant);
        }

        const hp = new THREE.Mesh(this.geo.box, new THREE.MeshBasicMaterial({ color: 0xb8201b }));
        hp.scale.set(0.55, 0.05, 0.06);
        hp.position.set(0, 1.16, 0);
        g.userData.hp = hp;
        g.add(hp);

        this.entityGroup.add(g);
        this.raiderMeshes.set(r.id, g);
      }

      const glideY = 0.12 + Math.sin(r.gallopPhase * 0.7) * 0.08;
      g.position.set(r.x, glideY, r.z);
      g.rotation.y = Math.atan2(r.vx, r.vz);
      g.rotation.x = Math.sin(r.gallopPhase * 0.7) * 0.08;
      if (g.userData.cloakTail) {
        g.userData.cloakTail.rotation.x = -0.35 + Math.sin(r.gallopPhase) * 0.16;
      }

      const hpRatio = Math.max(0.05, r.hp / r.maxHp);
      g.userData.hp.visible = hpRatio < 0.99;
      g.userData.hp.scale.x = hpRatio * 0.55;
    }

    for (const [id, g] of this.raiderMeshes.entries()) {
      if (!alive.has(id)) {
        this.entityGroup.remove(g);
        this.raiderMeshes.delete(id);
      }
    }
  }

  syncArrows(sim) {
    while (this.arrowMeshes.length < sim.arrows.length) {
      const m = new THREE.Mesh(this.geo.box, this.mats.arrowPlayer);
      m.scale.set(0.05, 0.05, 0.42);
      this.arrowGroup.add(m);
      this.arrowMeshes.push(m);
    }

    for (let i = 0; i < this.arrowMeshes.length; i++) {
      const m = this.arrowMeshes[i];
      if (i >= sim.arrows.length) {
        m.visible = false;
        continue;
      }
      const a = sim.arrows[i];
      m.visible = true;
      m.material = a.fromPlayer ? this.mats.arrowPlayer : this.mats.arrowEnemy;

      const t = a.t;
      const arcH = a.fromPlayer ? 1.85 : 0.9;
      const x = THREE.MathUtils.lerp(a.sx, a.tx, t);
      const z = THREE.MathUtils.lerp(a.sz, a.tz, t);
      const y = THREE.MathUtils.lerp(a.sy, 0.25, t) + Math.sin(t * Math.PI) * arcH;
      m.position.set(x, y, z);

      const nt = Math.min(1, t + 0.04);
      const nx = THREE.MathUtils.lerp(a.sx, a.tx, nt);
      const nz = THREE.MathUtils.lerp(a.sz, a.tz, nt);
      const ny = THREE.MathUtils.lerp(a.sy, 0.25, nt) + Math.sin(nt * Math.PI) * arcH;
      m.lookAt(nx, ny, nz);
    }
  }

  renderPlacementPreview(preview, sim) {
    while (this.previewGroup.children.length > 0) {
      this.previewGroup.remove(this.previewGroup.children[0]);
    }
    this.clearPreviewBadges();
    if (!preview) return;

    const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.006);
    const liftY = 0.22 + pulse * 0.04;

    for (const c of preview.cells) {
      const wp = hexToWorld(c.q, c.r);
      const cellGroup = new THREE.Group();
      cellGroup.position.set(wp.x, liftY, wp.z);

      const biomeColor = BIOME_INFO[c.biome].topHex;
      const slabColor = preview.valid ? biomeColor : 0xc23832;
      const slabH = c.biome === BIOME.RIDGE ? 0.34 : c.biome === BIOME.WATER ? 0.12 : 0.20;

      const hexMesh = new THREE.Mesh(
        c.biome === BIOME.RIDGE ? this.geo.hexRidge : this.geo.hexGhost,
        new THREE.MeshLambertMaterial({
          color: slabColor,
          transparent: true,
          opacity: preview.valid ? 0.82 : 0.48,
        })
      );
      hexMesh.position.y = slabH * 0.5;
      cellGroup.add(hexMesh);

      const outline = new THREE.Line(
        this.geo.hexOutline,
        new THREE.LineBasicMaterial({ color: preview.valid ? 0x261d14 : 0xa81f1a })
      );
      outline.position.y = slabH + 0.03;
      cellGroup.add(outline);

      if (preview.valid) {
        const topY = slabH;
        if (c.biome === BIOME.HAMLET) {
          const roof = new THREE.Mesh(this.geo.cone, new THREE.MeshBasicMaterial({ color: 0x262422, transparent: true, opacity: 0.85 }));
          roof.scale.set(0.75, 0.26, 0.75);
          roof.position.y = topY + 0.20;
          cellGroup.add(roof);
        } else if (c.biome === BIOME.RIDGE) {
          const wall = new THREE.Mesh(this.geo.box, new THREE.MeshBasicMaterial({ color: 0x3b4048, transparent: true, opacity: 0.75 }));
          wall.scale.set(0.62, 0.20, 0.26);
          wall.position.y = topY + 0.12;
          cellGroup.add(wall);
        } else if (c.biome === BIOME.PASTURE) {
          const tuft = new THREE.Mesh(this.geo.box, new THREE.MeshBasicMaterial({ color: 0xd4a438, transparent: true, opacity: 0.88 }));
          tuft.scale.set(0.32, 0.14, 0.32);
          tuft.position.y = topY + 0.08;
          cellGroup.add(tuft);
        } else if (c.biome === BIOME.WATER) {
          const wave = new THREE.Mesh(this.geo.box, new THREE.MeshBasicMaterial({ color: 0xf7f2e4, transparent: true, opacity: 0.8 }));
          wave.scale.set(0.65, 0.04, 0.14);
          wave.position.y = topY + 0.03;
          cellGroup.add(wave);
        } else if (c.biome === BIOME.ROAD) {
          const paver = new THREE.Mesh(this.geo.box, new THREE.MeshBasicMaterial({ color: 0x7c6340, transparent: true, opacity: 0.75 }));
          paver.scale.set(0.34, 0.04, 0.34);
          paver.rotation.y = Math.PI / 4;
          paver.position.y = topY + 0.03;
          cellGroup.add(paver);
        }
      }

      this.previewGroup.add(cellGroup);
    }

    if (!preview.valid || !preview.effects) return;

    const bowMult = (sim.boons.bow ? 1.35 : 1.0) * (sim.boons.brassOptics ? 1.25 : 1.0);

    for (const eff of preview.effects) {
      const wp = hexToWorld(eff.q, eff.r);

      if (eff.kind === 'watchtower' || eff.kind === 'fortified_tower' || eff.kind === 'fortified_upgrade') {
        const isFort = eff.kind !== 'watchtower';
        const r = (isFort ? 8.2 : 6.6) * bowMult;

        const rangeRing = new THREE.Mesh(
          makeRingGeo(r - 0.14, r, 48),
          new THREE.MeshBasicMaterial({
            color: 0xa8261e,
            transparent: true,
            opacity: 0.26 + pulse * 0.12,
          })
        );
        rangeRing.position.set(wp.x, 0.28, wp.z);
        this.previewGroup.add(rangeRing);

        const holoMat = new THREE.MeshBasicMaterial({
          color: 0x3b352e,
          transparent: true,
          opacity: 0.55 + pulse * 0.2,
        });
        const spire = new THREE.Mesh(this.geo.box, holoMat);
        spire.scale.set(0.36, isFort ? 0.76 : 0.58, 0.36);
        spire.rotation.y = Math.PI / 4;
        spire.position.set(wp.x, 0.54 + (isFort ? 0.38 : 0.29) + pulse * 0.07, wp.z);
        this.previewGroup.add(spire);

        this.addPreviewBadge(wp.x, 1.55, wp.z, eff.label, 'tower');
      } else if (eff.kind === 'granary') {
        const ring = new THREE.Mesh(
          makeRingGeo(0.72, 0.92, 6),
          new THREE.MeshBasicMaterial({ color: 0xb8841c, transparent: true, opacity: 0.75 })
        );
        ring.rotation.y = Math.PI / 6;
        ring.position.set(wp.x, 0.32, wp.z);
        this.previewGroup.add(ring);
        this.addPreviewBadge(wp.x, 1.25, wp.z, eff.label, 'granary');
      } else if (eff.kind === 'irrigated') {
        const ring = new THREE.Mesh(
          makeRingGeo(0.68, 0.90, 6),
          new THREE.MeshBasicMaterial({ color: 0x2c7a48, transparent: true, opacity: 0.6 + pulse * 0.3 })
        );
        ring.rotation.y = Math.PI / 6;
        ring.position.set(wp.x, 0.32, wp.z);
        this.previewGroup.add(ring);
        this.addPreviewBadge(wp.x, 0.95, wp.z, eff.label, 'crop');
      } else if (eff.kind === 'courtyard') {
        const ring = new THREE.Mesh(
          makeRingGeo(0.72, 0.92, 6),
          new THREE.MeshBasicMaterial({ color: 0xa8482c, transparent: true, opacity: 0.65 })
        );
        ring.rotation.y = Math.PI / 6;
        ring.position.set(wp.x, 0.34, wp.z);
        this.previewGroup.add(ring);
        this.addPreviewBadge(wp.x, 1.1, wp.z, eff.label, 'hamlet');
      } else if (eff.kind === 'stele' || eff.kind === 'relic') {
        this.addPreviewBadge(wp.x, 2.2, wp.z, eff.label, eff.kind === 'relic' ? 'relic' : 'stele');
      } else if (eff.kind === 'jade' || eff.kind === 'cinnabar') {
        this.addPreviewBadge(wp.x, 1.05, wp.z, eff.label, eff.kind);
      }
    }

    if (preview.steleLinks) {
      for (const link of preview.steleLinks) {
        const from = hexToWorld(link.fromQ, link.fromR);
        const to = hexToWorld(link.stele.q, link.stele.r);
        const pts = [
          new THREE.Vector3(from.x, 0.45, from.z),
          new THREE.Vector3(to.x, 1.2, to.z),
        ];
        const line = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(pts),
          new THREE.LineBasicMaterial({ color: 0xa8261e })
        );
        this.previewGroup.add(line);
      }
    }
  }

  clearPreviewBadges() {
    for (const el of this.previewBadges) el.remove();
    this.previewBadges = [];
  }

  addPreviewBadge(x, y, z, text, styleKind) {
    if (!this.calloutLayer) return;
    const sp = this.worldToScreen(x, y, z);
    const el = document.createElement('div');
    el.className = `preview-badge ${styleKind}`;
    el.textContent = text;
    el.style.transform = `translate(${sp.x}px, ${sp.y}px) translate(-50%, -100%)`;
    this.calloutLayer.appendChild(el);
    this.previewBadges.push(el);
  }

  updateRaidBeacon(sim, t) {
    const show = sim.raidsUnlocked && (sim.warningFired || sim.waveActive);
    this.raidBeacon.visible = show;
    if (!show) return;
    const angle = sim.nextSector.angle;
    const baseDist = Math.max(14, (sim.maxTileHexDist + 4) * 1.55);
    const pulse = baseDist + Math.sin(t * 6) * 0.55;
    this.raidBeacon.position.set(Math.cos(angle) * pulse, 0.35, Math.sin(angle) * pulse);
    this.raidBeacon.rotation.y = -angle - Math.PI / 2;
    this.raidBeacon.children[0].material.opacity = 0.65 + Math.sin(t * 7) * 0.25;
  }

  consumeAndUpdateFx(sim, dt) {
    const events = sim.consumeFxEvents();
    for (const ev of events) {
      if (ev.type === 'callout') {
        this.spawnCallout(ev.x, ev.z, ev.text, ev.color);
      } else if (ev.type === 'wisp' || ev.type === 'dust' || ev.type === 'splash') {
        const col = ev.type === 'wisp'
          ? (Math.random() < 0.35 ? 0x9c201a : 0x262220)
          : ev.type === 'splash'
            ? 0x5ba8b5
            : 0x8a785c;
        this.spawnParticle(
          ev.x + (Math.random() - 0.5) * 0.30,
          ev.type === 'wisp' ? 0.28 : 0.16,
          ev.z + (Math.random() - 0.5) * 0.30,
          col,
          ev.type === 'wisp' ? 0.16 : 0.18,
          ev.type === 'wisp' ? 0.85 : 0.55,
          false,
          ev.type === 'wisp'
        );
      } else if (ev.type === 'hit' || ev.type === 'raider_die' || ev.type === 'build_done') {
        const count = ev.type === 'raider_die' ? 10 : 4;
        const col =
          ev.type === 'raider_die'
            ? 0x241e1d
            : ev.type === 'build_done'
              ? BIOME_INFO[ev.biome]?.topHex || 0xa67c24
              : ev.color || 0xa8261e;
        for (let i = 0; i < count; i++) {
          this.spawnParticle(ev.x, 0.45, ev.z, col, 0.2, 0.65, true, ev.type === 'raider_die');
        }
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.fxGroup.remove(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      if (p.floatUp) {
        p.vy += 0.35 * dt;
      } else {
        p.vy -= 3.2 * dt;
        if (p.mesh.position.y < 0.05) p.mesh.position.y = 0.05;
      }
      const s = p.size * (1 - p.age / p.life);
      p.mesh.scale.set(s, s, s);
    }

    for (let i = this.callouts.length - 1; i >= 0; i--) {
      const c = this.callouts[i];
      c.age += dt;
      if (c.age >= c.life) {
        c.el.remove();
        this.callouts.splice(i, 1);
        continue;
      }
      const sp = this.worldToScreen(c.x, 0.8 + c.age * 0.9, c.z);
      c.el.style.transform = `translate(${sp.x}px, ${sp.y}px) translate(-50%, -50%)`;
      c.el.style.opacity = String(Math.min(1, (1 - c.age / c.life) * 1.4));
    }
  }

  spawnParticle(x, y, z, colorHex, size, life, burst = false, floatUp = false) {
    if (this.particles.length > 130) return;
    const mesh = new THREE.Mesh(
      this.geo.box,
      new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: floatUp,
        opacity: floatUp ? 0.58 : 1,
      })
    );
    mesh.position.set(x, y, z);
    mesh.scale.set(size, size, size);
    this.fxGroup.add(mesh);
    const a = Math.random() * Math.PI * 2;
    const sp = burst ? 1.4 + Math.random() * 1.6 : 0.25 + Math.random() * 0.35;
    this.particles.push({
      mesh,
      vx: Math.cos(a) * sp,
      vy: floatUp ? 0.55 + Math.random() * 0.55 : burst ? 1.6 + Math.random() * 1.5 : 0.7,
      vz: Math.sin(a) * sp,
      size,
      age: 0,
      life,
      floatUp,
    });
  }

  spawnCallout(x, z, text, color = '#4a3518') {
    if (!this.calloutLayer) return;
    const el = document.createElement('div');
    el.className = 'world-callout';
    el.textContent = text;
    el.style.color = color;
    this.calloutLayer.appendChild(el);
    this.callouts.push({ el, x, z, age: 0, life: 2.2 });
  }

  syncBoats(sim) {
    const alive = new Set();
    for (const b of sim.boats) {
      alive.add(b.id);
      let g = this.boatMeshes.get(b.id);
      if (!g) {
        g = new THREE.Group();
        const hull = new THREE.Mesh(this.geo.box, this.mats.boatHull);
        hull.scale.set(0.24, 0.09, 0.56);
        hull.position.y = 0.05;
        hull.castShadow = true;
        g.add(hull);

        const mast = new THREE.Mesh(this.geo.box, this.mats.woodDark);
        mast.scale.set(0.03, 0.42, 0.03);
        mast.position.set(0, 0.26, 0.02);
        g.add(mast);

        const sail = new THREE.Mesh(this.geo.box, this.mats.boatSail);
        sail.scale.set(0.04, 0.30, 0.26);
        sail.position.set(0.02, 0.30, 0.04);
        sail.rotation.y = 0.25;
        g.add(sail);

        const cargo = new THREE.Mesh(this.geo.box, this.mats.gold);
        cargo.scale.set(0.14, 0.12, 0.14);
        cargo.position.set(0, 0.14, -0.14);
        g.userData.cargo = cargo;
        g.add(cargo);

        this.boatGroup.add(g);
        this.boatMeshes.set(b.id, g);
      }

      const bob = Math.sin(this.animClock * 2.2 + b.id) * 0.02;
      g.position.set(b.x, 0.13 + bob, b.z);
      g.rotation.y = b.heading;
      g.rotation.z = Math.sin(this.animClock * 1.8 + b.id) * 0.06;
      g.userData.cargo.material = b.cargo === 'grain' ? this.mats.gold : this.mats.stoneBlock;
    }

    for (const [id, g] of this.boatMeshes.entries()) {
      if (!alive.has(id)) {
        this.boatGroup.remove(g);
        this.boatMeshes.delete(id);
      }
    }
  }

  syncRaidRoute(sim) {
    const show = sim.raidsUnlocked && (sim.warningFired || sim.waveActive);
    this.raidRouteGroup.visible = show;
    if (!show) return;

    const sig = `${sim.mapVersion}:${sim.nextSector.name}`;
    if (this.lastRaidRouteVersion !== sig) {
      this.lastRaidRouteVersion = sig;
      while (this.raidRouteGroup.children.length > 0) {
        this.raidRouteGroup.remove(this.raidRouteGroup.children[0]);
      }

      const pts = sim.getRaidPreviewPath();
      if (pts.length >= 2) {
        const linePts = pts.map((p) => new THREE.Vector3(p.x, 0.30, p.z));
        const line = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(linePts),
          new THREE.LineBasicMaterial({ color: 0xa82018, transparent: true, opacity: 0.72 })
        );
        this.raidRouteGroup.add(line);

        for (let i = 0; i < pts.length; i += 2) {
          const bead = new THREE.Mesh(
            this.geo.box,
            new THREE.MeshBasicMaterial({ color: 0xb8241c, transparent: true, opacity: 0.85 })
          );
          bead.scale.set(0.18, 0.06, 0.18);
          bead.rotation.y = Math.PI / 4;
          bead.position.set(pts[i].x, 0.32, pts[i].z);
          bead.userData.stepIdx = i;
          this.raidRouteGroup.add(bead);
        }
      }
    }

    for (const child of this.raidRouteGroup.children) {
      if (child.userData.stepIdx !== undefined) {
        const wave = 0.40 + 0.60 * Math.sin(this.animClock * 4 - child.userData.stepIdx * 0.65);
        child.material.opacity = wave;
      }
    }
  }

  render(sim, preview, dt) {
    // Expand camera pan bounds dynamically as the player sprawls outward endlessly!
    this.maxPanRadius = Math.max(36, sim.maxTileHexDist * 1.9 + 20);

    const k = Math.min(1, dt * 10);
    this.camTarget.lerp(this.camGoal, k);
    this.camYaw += (this.camYawGoal - this.camYaw) * k;
    if (Math.abs(this.frustumSize - this.targetFrustumSize) > 0.02) {
      this.frustumSize += (this.targetFrustumSize - this.frustumSize) * k;
      this.updateCameraFrustum();
    }
    this.updateCameraTransform();

    this.syncTiles(sim);
    this.syncVeins(sim);
    this.syncSteles(sim, sim.time);
    this.syncRelics(sim, sim.time);
    this.syncBoats(sim);
    this.syncRaidRoute(sim);
    this.syncVillagers(sim);
    this.syncRaiders(sim);
    this.syncArrows(sim);
    this.renderPlacementPreview(preview, sim);
    this.updateRaidBeacon(sim, sim.time);
    this.consumeAndUpdateFx(sim, dt);

    this.renderer.render(this.scene, this.camera);
  }
}
