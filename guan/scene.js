/**
 * GUĀN — Locked-Isometric Painterly Watercolor & Sumi-e Ink Scroll Renderer.
 *
 * Pure HiDPI Xuan/Arches paper canvas powered by Kubelka–Munk pigment washes (`ink-brush.js`),
 * 3D-to-2D projected animated sumi-e ink rigs (`ink-rigs.js`), live Builder paint-up animations
 * tied to `tile.buildProgress`, and poetic ink-dissolve death animations.
 */

import {
  BIOME,
  BIOME_INFO,
  hexDist,
  hexKey,
  hexNeighbors,
  hexToWorld,
  worldToHex,
} from './hex.js';
import { createTileableWashiCanvas, makeRng } from './washi.js';
import {
  ISO_SCALE,
  ISO_Y_SQUASH,
  kmRgbCss,
  paintBrushStroke,
  paintGreatWallSegment,
  paintHexBlueprint,
  paintHexIllustration,
  paintImperialCityAvenue,
  paintJadeVeinMarker,
  paintLandmark,
  paintMergedBiomeWashes,
  paintRazedHex,
  paintSilkRoadSegment,
  paintWatercolorWash,
  worldToIso,
} from './ink-brush.js';
import {
  InkTrailBuffer,
  paintImperialLancer,
  paintInkSampan,
  paintInkVillager,
  paintRallyPennant,
  paintSpectralSiegeCart,
  paintVillagerDeath,
  paintWraithDeath,
  paintWraithHorseman,
} from './ink-rigs.js';

function numHexToCss(n, fallback = '#1e8c62') {
  if (typeof n === 'string') return n;
  if (typeof n !== 'number') return fallback;
  return '#' + n.toString(16).padStart(6, '0');
}

export class GuanScene {
  constructor(canvas, calloutLayer) {
    this.canvas = canvas;
    this.calloutLayer = calloutLayer;
    this.ctx = canvas.getContext('2d');

    // Crisp seamless 512x512 Arches/Xuan paper tile + reusable offscreen biome-merge & static terrain caches
    this.washiTile = createTileableWashiCanvas(512, 8842);
    this.washLayer = document.createElement('canvas');
    this.bgCache = document.createElement('canvas');
    this.bgCacheCtx = this.bgCache.getContext('2d');
    this.bgCacheKey = '';
    this.terrainCache = document.createElement('canvas');
    this.terrainCacheCtx = this.terrainCache.getContext('2d');
    this.terrainCacheKey = '';
    this.washiPattern = null;
    this.washiPatternCtx = null;
    this.isMobile = typeof window !== 'undefined'
      && (Boolean(window.matchMedia && window.matchMedia('(pointer: coarse)').matches)
        || Math.min(window.innerWidth || 999, window.innerHeight || 999) <= 820);

    // Fixed isometric scroll camera (pan + smooth zoom; no board rotation)
    this.camX = 0;
    this.camZ = 0;
    this.camGoalX = 0;
    this.camGoalZ = 0;
    this.zoom = 1.02;
    this.zoomGoal = 1.02;
    this.camYawGoal = Math.PI * 0.5; // Fixed orientation reference
    this.maxPanRadius = 40;

    this.width = 960;
    this.height = 640;
    this.dpr = 1;

    // Brush looseness (delicate gongbi scroll feel)
    this.looseness = 0.14;

    // Animation & transient state
    this.animClock = 0;
    this.lastMapVersion = -1;
    this.lastVeinSig = '';
    this.tileAppearAt = new Map();
    this.trails = new InkTrailBuffer(340);
    this.villagerPrev = new Map();
    this.raiderPrev = new Map();
    this.deathAnims = []; // { kind: 'wraith' | 'villager', x, z, heading, role, isHeavy, age, maxAge, seed }
    this.hitSparks = [];  // { x, z, color, age, maxAge, seed }
    this.callouts = [];   // { el, x, z, age, life }
    this.previewBadges = [];
    this.trailAccum = new Map();
    this.fireworks = {
      active: false,
      ambient: false,
      rockets: [],
      bursts: [],
      lanterns: [],
      launchSites: [],
      spawnTimer: 0,
      lanternTimer: 0,
      onBurst: null,
    };

    // Cached distant frontier scenery (hills & steppe grass tufts in world space)
    this.bgHills = this.generateDistantHills();
    this.bgGrass = this.generateSteppeGrass();

    this.resize();
  }

  generateDistantHills() {
    const rng = makeRng(4049);
    const hills = [];
    // Soft ring of distant shan-shui mountain silhouettes framing multiple exploration radii
    for (let ring = 0; ring < 3; ring++) {
      const count = 8 + ring * 4;
      const baseR = 9.5 + ring * 9.0;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + (rng() - 0.5) * 0.35;
        const r = baseR + (rng() - 0.5) * 3.0;
        hills.push({
          x: Math.cos(a) * r * 1.25,
          z: Math.sin(a) * r,
          w: 4.0 + rng() * 3.0,
          h: 1.3 + rng() * 1.0,
          layers: rng() < 0.65 ? 2 : 1,
          seed: 700 + ring * 100 + i * 13,
        });
      }
    }
    return hills;
  }

  generateSteppeGrass() {
    const rng = makeRng(9091);
    const tufts = [];
    for (let i = 0; i < 140; i++) {
      const a = rng() * Math.PI * 2;
      const r = 3.5 + Math.sqrt(rng()) * 26;
      tufts.push({
        x: Math.cos(a) * r * 1.2,
        z: Math.sin(a) * r,
        blades: 3 + Math.floor(rng() * 2),
        seed: i * 17 + 3,
      });
    }
    return tufts;
  }

  resize() {
    const rect = this.canvas.parentElement
      ? this.canvas.parentElement.getBoundingClientRect()
      : { width: window.innerWidth, height: window.innerHeight };
    this.width = Math.max(200, Math.floor(rect.width || window.innerWidth));
    this.height = Math.max(200, Math.floor(rect.height || window.innerHeight));
    this.isMobile = typeof window !== 'undefined'
      && (Boolean(window.matchMedia && window.matchMedia('(pointer: coarse)').matches)
        || Math.min(this.width, this.height) <= 820);
    // Cap mobile DPR to 1.5 (sharp on phones, 44% fewer pixels to shade -> dramatically cooler!)
    this.dpr = Math.min(window.devicePixelRatio || 1, this.isMobile ? 1.5 : 2);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (this.washLayer) {
      this.washLayer.width = this.canvas.width;
      this.washLayer.height = this.canvas.height;
    }
    if (this.bgCache) {
      this.bgCache.width = this.canvas.width;
      this.bgCache.height = this.canvas.height;
      this.bgCacheKey = '';
    }
    if (this.terrainCache) {
      this.terrainCache.width = this.canvas.width;
      this.terrainCache.height = this.canvas.height;
      this.terrainCacheKey = '';
    }
  }

  getScale() {
    return ISO_SCALE * this.zoom;
  }

  getOrigin() {
    const scale = this.getScale();
    return {
      cx: this.width * 0.5 - this.camX * scale,
      cy: this.height * 0.5 - this.camZ * scale * ISO_Y_SQUASH,
    };
  }

  centerCamera() {
    this.camGoalX = 0;
    this.camGoalZ = 0;
    this.zoomGoal = this.width < 680 ? 0.84 : 1.04;
  }

  // Kept as no-ops for safety
  rotateCameraStep() {}
  orbitCameraByRadians() {}

  zoomBy(factor) {
    // Matches old Three.js convention: factor > 1 zooms OUT, factor < 1 zooms IN
    this.zoomGoal = Math.max(0.42, Math.min(2.25, this.zoomGoal / factor));
  }

  panByScreenDelta(dx, dy) {
    const scale = this.getScale();
    this.camGoalX -= dx / scale;
    this.camGoalZ -= dy / (scale * ISO_Y_SQUASH);
    this.clampCameraGoal();
  }

  panByKeys(panX, panY, dt) {
    if (panX === 0 && panY === 0) return;
    const speed = (11.5 / Math.max(0.5, this.zoom)) * dt;
    this.camGoalX += panX * speed;
    this.camGoalZ += panY * speed;
    this.clampCameraGoal();
  }

  clampCameraGoal() {
    const len = Math.hypot(this.camGoalX, this.camGoalZ);
    if (len > this.maxPanRadius) {
      const k = this.maxPanRadius / len;
      this.camGoalX *= k;
      this.camGoalZ *= k;
    }
  }

  screenToWorld(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const scale = this.getScale();
    const { cx, cy } = this.getOrigin();
    return {
      wx: (sx - cx) / scale,
      wz: (sy - cy) / (scale * ISO_Y_SQUASH),
    };
  }

  screenToHex(clientX, clientY) {
    const { wx, wz } = this.screenToWorld(clientX, clientY);
    return worldToHex(wx, wz, 1);
  }

  worldToScreen(wx, wy, wz) {
    const scale = this.getScale();
    const { cx, cy } = this.getOrigin();
    const p = worldToIso(wx, wz, wy, scale);
    return { x: cx + p.x, y: cy + p.y };
  }

  clearTransientState() {
    this.tileAppearAt.clear();
    this.trails.clear();
    this.villagerPrev.clear();
    this.raiderPrev.clear();
    this.deathAnims.length = 0;
    this.hitSparks.length = 0;
    this.trailAccum.clear();
    for (const c of this.callouts) c.el.remove();
    this.callouts.length = 0;
    this.clearPreviewBadges();
    this.stopVictoryFireworks();
    this.bgCacheKey = '';
    this.terrainCacheKey = '';
  }

  /**
   * Smoothly pan & zoom out to frame the player's entire settlement & Imperial Cities for the victory celebration.
   */
  frameSettlementForVictory(sim) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    let sumX = 0;
    let sumZ = 0;
    let count = 0;

    for (const [k, t] of sim.tiles.entries()) {
      if (!t.built || t.destroyed) continue;
      const wp = hexToWorld(t.q, t.r, 1);
      if (wp.x < minX) minX = wp.x;
      if (wp.x > maxX) maxX = wp.x;
      if (wp.z < minZ) minZ = wp.z;
      if (wp.z > maxZ) maxZ = wp.z;
      const f = sim.features.get(k);
      const w = f?.cityCenter ? 5 : f?.imperialCity ? 2.5 : t.biome === BIOME.HAMLET ? 2 : 1;
      sumX += wp.x * w;
      sumZ += wp.z * w;
      count += w;
    }

    if (count > 0) {
      this.camGoalX = sumX / count;
      this.camGoalZ = sumZ / count - 0.6;
      const spanX = Math.max(8, (maxX - minX) + 7);
      const spanZ = Math.max(8, (maxZ - minZ) + 8);
      const fitX = (this.width * 0.78) / (spanX * ISO_SCALE);
      const fitZ = (this.height * 0.72) / (spanZ * ISO_SCALE * ISO_Y_SQUASH);
      this.zoomGoal = Math.max(0.46, Math.min(1.02, Math.min(fitX, fitZ)));
    }
  }

  /**
   * Launch celebratory painterly Chinese fireworks & rising sky lanterns over all Cities, Hamlets & Steles!
   */
  startVictoryFireworks(sim, onBurst = null) {
    const fw = this.fireworks;
    fw.active = true;
    fw.ambient = false;
    fw.rockets.length = 0;
    fw.bursts.length = 0;
    fw.lanterns.length = 0;
    fw.launchSites = [];
    fw.onBurst = onBurst;
    fw.spawnTimer = 0.12;
    fw.lanternTimer = 0.08;

    const sites = [];
    for (const [k, t] of sim.tiles.entries()) {
      if (!t.built || t.destroyed) continue;
      const f = sim.features.get(k);
      if (f?.cityCenter) {
        const wp = hexToWorld(t.q, t.r, 1);
        sites.push({ x: wp.x, z: wp.z, grand: true, weight: 4 });
      } else if (f?.imperialCity || f?.courtyard || t.biome === BIOME.HAMLET) {
        const wp = hexToWorld(t.q, t.r, 1);
        sites.push({ x: wp.x, z: wp.z, grand: Boolean(f?.imperialCity), weight: f?.imperialCity ? 2 : 1 });
      }
    }
    for (const st of sim.steles || []) {
      if (st.completed) {
        const wp = hexToWorld(st.q, st.r, 1);
        sites.push({ x: wp.x, z: wp.z, grand: true, weight: 1.5 });
      }
    }
    if (sites.length === 0) {
      sites.push({ x: 0, z: 0, grand: true, weight: 2 });
    }
    fw.launchSites = sites;

    // Immediate opening salvo across cities + first wave of rising sky lanterns!
    const openingSalvo = Math.min(6, Math.max(3, sites.length));
    for (let i = 0; i < openingSalvo; i++) {
      const site = sites[i % sites.length];
      this.spawnFireworkRocket(site, i * 0.14);
    }
    for (let i = 0; i < Math.min(10, Math.max(4, sites.length)); i++) {
      const site = sites[Math.floor(Math.random() * sites.length)];
      this.spawnSkyLantern(site);
    }
  }

  setFireworksAmbient(ambient = true) {
    this.fireworks.ambient = Boolean(ambient);
  }

  stopVictoryFireworks() {
    const fw = this.fireworks;
    if (!fw) return;
    fw.active = false;
    fw.ambient = false;
    fw.rockets.length = 0;
    fw.bursts.length = 0;
    fw.lanterns.length = 0;
    fw.launchSites = [];
    fw.onBurst = null;
  }

  pickFireworkSite() {
    const sites = this.fireworks.launchSites;
    if (!sites || sites.length === 0) return { x: 0, z: 0, grand: true };
    let totalW = 0;
    for (const s of sites) totalW += s.weight || 1;
    let r = Math.random() * totalW;
    for (const s of sites) {
      r -= s.weight || 1;
      if (r <= 0) return s;
    }
    return sites[0];
  }

  spawnFireworkRocket(site, delay = 0) {
    const palettes = [
      { outer: '#c93420', inner: '#f0b62a', wash: 'rgba(205, 58, 34, 0.24)' }, // Imperial Vermilion & Gold
      { outer: '#d4951c', inner: '#fbe07a', wash: 'rgba(218, 158, 34, 0.25)' }, // Imperial Gold Willow
      { outer: '#1f8a65', inner: '#eab536', wash: 'rgba(34, 144, 106, 0.22)' }, // Celadon Jade & Gold
      { outer: '#d04c38', inner: '#f8cb64', wash: 'rgba(212, 82, 58, 0.22)' }, // Cinnabar Peony
      { outer: '#286496', inner: '#f0bc3c', wash: 'rgba(44, 102, 154, 0.20)' }, // Lapis & Gold Leaf
    ];
    const pal = palettes[Math.floor(Math.random() * palettes.length)];
    const jitterX = (Math.random() - 0.5) * 0.9;
    const jitterZ = (Math.random() - 0.5) * 0.9;
    this.fireworks.rockets.push({
      x: site.x + jitterX,
      z: site.z + jitterZ,
      y: 0.45,
      vx: (Math.random() - 0.5) * 0.65,
      vz: (Math.random() - 0.5) * 0.45,
      vy: 4.4 + Math.random() * 1.4,
      targetY: (site.grand ? 3.8 : 3.0) + Math.random() * 1.6,
      delay,
      grand: Boolean(site.grand),
      pal,
      trail: [],
    });
  }

  spawnSkyLantern(site) {
    this.fireworks.lanterns.push({
      x: site.x + (Math.random() - 0.5) * 1.6,
      z: site.z + (Math.random() - 0.5) * 1.6,
      y: 0.55 + Math.random() * 0.5,
      vy: 0.55 + Math.random() * 0.35,
      swayPhase: Math.random() * Math.PI * 2,
      swayAmp: 0.22 + Math.random() * 0.24,
      age: 0,
      maxAge: 6.5 + Math.random() * 3.5,
      scale: 0.8 + Math.random() * 0.45,
    });
  }

  spawnFireworkBurst(rocket) {
    const fw = this.fireworks;
    const sparks = [];
    const outerCount = rocket.grand ? 28 : 20;
    const style = Math.random() < 0.35 ? 'willow' : 'peony';

    for (let i = 0; i < outerCount; i++) {
      const ang = (i / outerCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.16;
      const spd = (rocket.grand ? 2.5 : 1.95) * (0.72 + Math.random() * 0.45);
      const lift = (Math.random() - 0.25) * 1.3;
      sparks.push({
        x: rocket.x,
        y: rocket.y,
        z: rocket.z,
        px: rocket.x,
        py: rocket.y,
        pz: rocket.z,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd * 0.72 + lift,
        vz: Math.sin(ang) * spd * 0.55,
        color: i % 4 === 0 ? rocket.pal.inner : rocket.pal.outer,
        width: style === 'willow' ? 1.8 : 2.2,
        drag: style === 'willow' ? 0.94 : 0.915,
        grav: style === 'willow' ? 1.55 : 1.05,
        twinkle: Math.random() * Math.PI * 2,
      });
    }

    // Double-ring gold inner crown on Grand Imperial City bursts!
    if (rocket.grand) {
      const innerCount = 14;
      for (let i = 0; i < innerCount; i++) {
        const ang = (i / innerCount) * Math.PI * 2 + 0.15;
        const spd = 1.15 * (0.8 + Math.random() * 0.35);
        sparks.push({
          x: rocket.x,
          y: rocket.y,
          z: rocket.z,
          px: rocket.x,
          py: rocket.y,
          pz: rocket.z,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd * 0.75 + 0.35,
          vz: Math.sin(ang) * spd * 0.45,
          color: rocket.pal.inner,
          width: 1.7,
          drag: 0.90,
          grav: 0.85,
          twinkle: Math.random() * Math.PI * 2,
        });
      }
    }

    fw.bursts.push({
      x: rocket.x,
      y: rocket.y,
      z: rocket.z,
      age: 0,
      maxAge: style === 'willow' ? 1.85 : 1.45,
      grand: rocket.grand,
      pal: rocket.pal,
      sparks,
    });

    if (fw.onBurst && !fw.ambient) {
      fw.onBurst(rocket.grand);
    }
  }

  updateFireworks(dt) {
    const fw = this.fireworks;
    if (!fw || (!fw.active && fw.rockets.length === 0 && fw.bursts.length === 0 && fw.lanterns.length === 0)) {
      return;
    }

    if (fw.active && fw.launchSites.length > 0) {
      fw.spawnTimer -= dt;
      if (fw.spawnTimer <= 0) {
        const site = this.pickFireworkSite();
        this.spawnFireworkRocket(site, 0);
        // Occasional twin volley during the main finale!
        if (!fw.ambient && Math.random() < 0.42) {
          this.spawnFireworkRocket(this.pickFireworkSite(), 0.12);
        }
        fw.spawnTimer = fw.ambient
          ? 0.85 + Math.random() * 0.65
          : 0.28 + Math.random() * 0.32;
      }

      fw.lanternTimer -= dt;
      if (fw.lanternTimer <= 0 && fw.lanterns.length < 22) {
        this.spawnSkyLantern(this.pickFireworkSite());
        fw.lanternTimer = fw.ambient ? 1.1 : 0.42;
      }
    }

    // Advance ascending rockets
    for (let i = fw.rockets.length - 1; i >= 0; i--) {
      const r = fw.rockets[i];
      if (r.delay > 0) {
        r.delay -= dt;
        continue;
      }
      r.trail.push({ x: r.x, y: r.y, z: r.z });
      if (r.trail.length > 9) r.trail.shift();
      r.x += r.vx * dt;
      r.z += r.vz * dt;
      r.y += r.vy * dt;
      r.vy *= Math.pow(0.55, dt);
      if (r.y >= r.targetY || r.vy < 0.9) {
        this.spawnFireworkBurst(r);
        fw.rockets.splice(i, 1);
      }
    }

    // Advance peony/willow bursts
    for (let i = fw.bursts.length - 1; i >= 0; i--) {
      const b = fw.bursts[i];
      b.age += dt;
      if (b.age >= b.maxAge) {
        fw.bursts.splice(i, 1);
        continue;
      }
      for (const sp of b.sparks) {
        sp.px = sp.x;
        sp.py = sp.y;
        sp.pz = sp.z;
        const dragStep = Math.pow(sp.drag, dt * 60);
        sp.vx *= dragStep;
        sp.vy = sp.vy * dragStep - sp.grav * dt;
        sp.vz *= dragStep;
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.z += sp.vz * dt;
      }
    }

    // Advance rising sky lanterns
    for (let i = fw.lanterns.length - 1; i >= 0; i--) {
      const l = fw.lanterns[i];
      l.age += dt;
      if (l.age >= l.maxAge) {
        fw.lanterns.splice(i, 1);
        continue;
      }
      l.y += l.vy * dt;
      l.x += Math.sin(l.age * 1.15 + l.swayPhase) * l.swayAmp * dt;
    }
  }

  paintFireworks(ctx, cx, cy, scale) {
    const fw = this.fireworks;
    if (!fw || (fw.rockets.length === 0 && fw.bursts.length === 0 && fw.lanterns.length === 0)) {
      return;
    }
    const s = scale / 44;

    // 1. Floating warm paper Sky Lanterns (孔明燈)
    for (const l of fw.lanterns) {
      const t = l.age / l.maxAge;
      const alpha = t < 0.12 ? t / 0.12 : Math.max(0, 1 - (t - 0.12) / 0.88);
      const iso = worldToIso(l.x, l.z, l.y, scale);
      const sx = cx + iso.x;
      const sy = cy + iso.y;
      const r = 6.5 * s * l.scale;

      ctx.save();
      ctx.globalAlpha = alpha * 0.88;
      // Soft amber lantern glow on Xuan paper
      const glow = ctx.createRadialGradient(sx, sy, 0.5, sx, sy, r * 2.4);
      glow.addColorStop(0, 'rgba(248, 196, 78, 0.48)');
      glow.addColorStop(1, 'rgba(235, 132, 42, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(sx, sy, r * 2.4, 0, Math.PI * 2);
      ctx.fill();

      // Delicate paper lantern silhouette (warm cinnabar/gold dome)
      ctx.fillStyle = '#f2b84b';
      ctx.strokeStyle = 'rgba(138, 46, 22, 0.72)';
      ctx.lineWidth = Math.max(0.8, 1.0 * s);
      ctx.beginPath();
      ctx.ellipse(sx, sy, r * 0.65, r * 0.85, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Tiny warm wick glow at base
      ctx.fillStyle = '#fff5cc';
      ctx.beginPath();
      ctx.arc(sx, sy + r * 0.35, Math.max(1.2, r * 0.26), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 2. Rising firework rockets (delicate ink-and-gold comets)
    for (const r of fw.rockets) {
      if (r.delay > 0) continue;
      ctx.save();
      if (r.trail.length > 1) {
        for (let i = 1; i < r.trail.length; i++) {
          const a = r.trail[i - 1];
          const b = r.trail[i];
          const pa = worldToIso(a.x, a.z, a.y, scale);
          const pb = worldToIso(b.x, b.z, b.y, scale);
          const frac = i / r.trail.length;
          ctx.strokeStyle = i > r.trail.length - 3 ? r.pal.inner : 'rgba(92, 68, 40, 0.45)';
          ctx.globalAlpha = frac * 0.75;
          ctx.lineWidth = (0.8 + frac * 1.5) * s;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(cx + pa.x, cy + pa.y);
          ctx.lineTo(cx + pb.x, cy + pb.y);
          ctx.stroke();
        }
      }
      const tip = worldToIso(r.x, r.z, r.y, scale);
      ctx.globalAlpha = 0.95;
      ctx.fillStyle = r.pal.inner;
      ctx.beginPath();
      ctx.arc(cx + tip.x, cy + tip.y, Math.max(1.6, 2.3 * s), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 3. Painterly Watercolor & Gold-Leaf Firework Bursts
    for (const b of fw.bursts) {
      const t = b.age / b.maxAge;
      const centerIso = worldToIso(b.x, b.z, b.y, scale);
      const bx = cx + centerIso.x;
      const by = cy + centerIso.y;

      // Soft pigment wash halo blooming onto the paper at detonation
      if (t < 0.65) {
        const haloFrac = t / 0.65;
        const haloR = (16 + haloFrac * (b.grand ? 76 : 54)) * s;
        ctx.save();
        ctx.globalAlpha = (1 - haloFrac) * (1 - haloFrac) * 0.95;
        const grad = ctx.createRadialGradient(bx, by, 1, bx, by, haloR);
        grad.addColorStop(0, b.pal.wash);
        grad.addColorStop(0.55, b.pal.wash);
        grad.addColorStop(1, 'rgba(246, 239, 224, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(bx, by, haloR, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Calligraphic arching sparks with gold-leaf ember tips
      const sparkAlpha = t < 0.15 ? 1.0 : Math.max(0, 1 - Math.pow((t - 0.15) / 0.85, 1.35));
      ctx.save();
      ctx.lineCap = 'round';
      for (const sp of b.sparks) {
        const p0 = worldToIso(sp.px, sp.pz, sp.py, scale);
        const p1 = worldToIso(sp.x, sp.z, sp.y, scale);
        const x0 = cx + p0.x;
        const y0 = cy + p0.y;
        const x1 = cx + p1.x;
        const y1 = cy + p1.y;
        // Extend tail slightly backward along velocity so streaks stay graceful even at 60fps
        const tx = x1 - (x1 - x0) * 4.5;
        const ty = y1 - (y1 - y0) * 4.5;
        const twinkle = t > 0.55 ? (0.55 + 0.45 * Math.sin(this.animClock * 18 + sp.twinkle)) : 1;

        ctx.strokeStyle = sp.color;
        ctx.globalAlpha = sparkAlpha * twinkle * 0.92;
        ctx.lineWidth = Math.max(0.85, sp.width * (1 - t * 0.45) * s);
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(x1, y1);
        ctx.stroke();

        // Warm gold-leaf ember bead at tip
        ctx.fillStyle = '#fff3c4';
        ctx.globalAlpha = sparkAlpha * twinkle * 0.85;
        ctx.beginPath();
        ctx.arc(x1, y1, Math.max(0.9, 1.55 * (1 - t * 0.4) * s), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  clearPreviewBadges() {
    for (const el of this.previewBadges) el.remove();
    this.previewBadges = [];
  }

  addPreviewBadge(wx, wy, wz, text, styleKind) {
    if (!this.calloutLayer) return;
    const sp = this.worldToScreen(wx, wy, wz);
    const el = document.createElement('div');
    el.className = `preview-badge ${styleKind}`;
    el.textContent = text;
    el.style.transform = `translate(${sp.x}px, ${sp.y}px) translate(-50%, -100%)`;
    this.calloutLayer.appendChild(el);
    this.previewBadges.push(el);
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

  // --- BACKGROUND XUAN PAPER, DISTANT HILLS & CARTOGRAPHER TICKS ---
  paintBackground(ctx, sim, cx, cy, scale) {
    // 1. Crisp seamless Xuan paper tiled at native DPR aligned to camera pan (cached pattern!)
    if (!this.washiPattern || this.washiPatternCtx !== ctx) {
      this.washiPattern = ctx.createPattern(this.washiTile, 'repeat');
      this.washiPatternCtx = ctx;
    }
    const pat = this.washiPattern;
    ctx.save();
    const ox = ((cx % 512) + 512) % 512;
    const oy = ((cy % 512) + 512) % 512;
    ctx.translate(ox, oy);
    ctx.fillStyle = pat;
    ctx.fillRect(-512, -512, this.width + 1024, this.height + 1024);
    ctx.restore();

    // Subtle warm scroll vignette along outer screen margin
    const vig = ctx.createRadialGradient(
      this.width * 0.5, this.height * 0.5, Math.min(this.width, this.height) * 0.36,
      this.width * 0.5, this.height * 0.5, Math.max(this.width, this.height) * 0.74
    );
    vig.addColorStop(0, 'rgba(130, 96, 56, 0)');
    vig.addColorStop(1, 'rgba(122, 88, 48, 0.13)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, this.width, this.height);

    // 2. Distant misty shan-shui hills on unclaimed outer parchment
    const padX = 160;
    const padY = 120;
    for (const h of this.bgHills) {
      // Skip hills that have been built over as the player expands
      const hh = worldToHex(h.x, h.z, 1);
      if (sim.tiles.has(hexKey(hh.q, hh.r))) continue;

      const p = worldToIso(h.x, h.z, 0, scale);
      const sx = cx + p.x;
      const sy = cy + p.y;
      const rw = h.w * scale;
      const rh = h.h * scale;
      if (sx + rw < -padX || sx - rw > this.width + padX || sy + rh < -padY || sy - rh > this.height + padY) {
        continue;
      }

      for (let l = 0; l < h.layers; l++) {
        const offX = (l - 0.5) * rw * 0.24;
        const offY = l * rh * 0.16;
        const pts = [];
        const segs = 10;
        for (let i = 0; i <= segs; i++) {
          const u = i / segs;
          const arch = Math.sin(u * Math.PI);
          const ridge = Math.pow(arch, 1.35) * (1 + Math.sin(u * 9 + h.seed + l) * 0.14);
          pts.push({
            x: sx + offX + (u - 0.5) * rw,
            y: sy + offY - ridge * rh,
          });
        }

        ctx.save();
        ctx.globalCompositeOperation = 'multiply';
        const grad = ctx.createLinearGradient(sx, sy - rh, sx, sy + rh * 0.22);
        grad.addColorStop(0, kmRgbCss([['french_ultramarine', 0.12], ['paynes_grey', 0.11]], 0.36));
        grad.addColorStop(0.65, kmRgbCss([['yellow_ochre', 0.07], ['paynes_grey', 0.06]], 0.15));
        grad.addColorStop(1, 'rgba(244, 237, 222, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(pts[0].x, sy + rh * 0.2);
        for (const pt of pts) ctx.lineTo(pt.x, pt.y);
        ctx.lineTo(pts[pts.length - 1].x, sy + rh * 0.2);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        paintBrushStroke(ctx, pts, {
          width: (1.4 - l * 0.25) * (scale / 44),
          color: 'rgba(66, 60, 54, 0.22)',
          looseness: this.looseness + 0.12,
          seed: h.seed + l,
        });
      }
    }

    // 3. Delicate dry-brush steppe grass tufts on unclaimed paper
    const s = scale / 44;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(0.7, 0.85 * s);
    for (const g of this.bgGrass) {
      const gh = worldToHex(g.x, g.z, 1);
      if (sim.tiles.has(hexKey(gh.q, gh.r))) continue;
      const p = worldToIso(g.x, g.z, 0, scale);
      const gx = cx + p.x;
      const gy = cy + p.y;
      if (gx < -20 || gx > this.width + 20 || gy < -20 || gy > this.height + 20) continue;

      const rng = makeRng(g.seed);
      ctx.strokeStyle = `rgba(116, 102, 74, ${(0.17 + rng() * 0.12).toFixed(2)})`;
      for (let b = 0; b < g.blades; b++) {
        const lean = (b - (g.blades - 1) * 0.5) * 3.0 * s + (rng() - 0.5) * 1.2 * s;
        const bh = (3.8 + rng() * 4.2) * s;
        ctx.beginPath();
        ctx.moveTo(gx + lean * 0.4, gy);
        ctx.quadraticCurveTo(gx + lean * 0.8, gy - bh * 0.6, gx + lean * 1.25, gy - bh);
        ctx.stroke();
      }
    }
    ctx.restore();

    // 4. Viewport-culled ultra-delicate cartographer hex corner ticks
    const minWx = (-cx - scale * 2) / scale;
    const maxWx = (this.width - cx + scale * 2) / scale;
    const minWz = (-cy - scale * 2) / (scale * ISO_Y_SQUASH);
    const maxWz = (this.height - cy + scale * 2) / (scale * ISO_Y_SQUASH);
    const minQ = Math.floor(minWx / 1.5) - 1;
    const maxQ = Math.ceil(maxWx / 1.5) + 1;
    const tickRadius = Math.max(12, sim.maxTileHexDist + 7);

    ctx.save();
    ctx.strokeStyle = 'rgba(98, 78, 54, 0.21)';
    ctx.lineWidth = Math.max(0.75, 0.9 * s);
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let q = minQ; q <= maxQ; q++) {
      const rMin = Math.floor(minWz / Math.sqrt(3) - q * 0.5) - 1;
      const rMax = Math.ceil(maxWz / Math.sqrt(3) - q * 0.5) + 1;
      for (let r = rMin; r <= rMax; r++) {
        if (hexDist(0, 0, q, r) > tickRadius) continue;
        const wp = hexToWorld(q, r, 1);
        const sx = cx + wp.x * scale;
        const sy = cy + wp.z * scale * ISO_Y_SQUASH;
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3;
          const vx = sx + Math.cos(a) * scale;
          const vy = sy + Math.sin(a) * scale * ISO_Y_SQUASH;
          const dx = Math.cos(a) * 2.3 * s;
          const dy = Math.sin(a) * 2.3 * s * ISO_Y_SQUASH;
          ctx.moveTo(vx - dx, vy - dy);
          ctx.lineTo(vx + dx * 0.35, vy + dy * 0.35);
        }
      }
    }
    ctx.stroke();
    ctx.restore();
  }

  // --- REVEALED HIDDEN VEINS (VIEWPORT-CULLED) ---
  paintVisibleVeins(ctx, sim, cx, cy, scale) {
    if (sim.veinSight < 1) return;
    const minWx = (-cx - scale * 2) / scale;
    const maxWx = (this.width - cx + scale * 2) / scale;
    const minWz = (-cy - scale * 2) / (scale * ISO_Y_SQUASH);
    const maxWz = (this.height - cy + scale * 2) / (scale * ISO_Y_SQUASH);
    const minQ = Math.floor(minWx / 1.5) - 1;
    const maxQ = Math.ceil(maxWx / 1.5) + 1;

    for (let q = minQ; q <= maxQ; q++) {
      const rMin = Math.floor(minWz / Math.sqrt(3) - q * 0.5) - 1;
      const rMax = Math.ceil(maxWz / Math.sqrt(3) - q * 0.5) + 1;
      for (let r = rMin; r <= rMax; r++) {
        const v = sim.getVein(q, r);
        if (!v || v.tier > sim.veinSight) continue;
        paintJadeVeinMarker(ctx, q, r, cx, cy, scale, this.animClock, v.kind);
      }
    }
  }

  // --- RAID PREVIEW ROUTES & EDGE WARNING BEACONS (ALL INCOMING FRONTS!) ---
  paintRaidRoute(ctx, sim, cx, cy, scale) {
    if (!sim.raidsUnlocked || (!sim.warningFired && !sim.waveActive)) return;
    const routes = sim.getRaidPreviewPaths ? sim.getRaidPreviewPaths() : [];
    if (routes.length === 0) return;
    const s = scale / 44;

    for (const { sector, pts } of routes) {
      if (pts && pts.length >= 2) {
        const screenPts = pts.map((p) => {
          const iso = worldToIso(p.x, p.z, 0, scale);
          return { x: cx + iso.x, y: cy + iso.y };
        });

        ctx.save();
        ctx.strokeStyle = 'rgba(176, 34, 24, 0.52)';
        ctx.lineWidth = 2.0 * s;
        ctx.setLineDash([7 * s, 5 * s]);
        ctx.lineDashOffset = -this.animClock * 24 * s;
        ctx.beginPath();
        ctx.moveTo(screenPts[0].x, screenPts[0].y);
        for (let i = 1; i < screenPts.length; i++) {
          ctx.lineTo(screenPts[i].x, screenPts[i].y);
        }
        ctx.stroke();
        ctx.setLineDash([]);

        // Pulsing vermilion directional chevron dots along each route
        for (let i = 0; i < screenPts.length; i += 2) {
          const pulse = 0.40 + 0.55 * (0.5 + 0.5 * Math.sin(this.animClock * 4.5 - i * 0.7));
          ctx.fillStyle = `rgba(182, 34, 24, ${pulse.toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(screenPts[i].x, screenPts[i].y, 2.8 * s, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Compass warning chevron at EVERY incoming raid sector edge
      if (sector) {
        const ang = sector.angle;
        const baseDist = Math.max(11, (sim.maxTileHexDist + 3.2) * 1.48);
        const pulseD = baseDist + Math.sin(this.animClock * 5.5) * 0.45;
        const iso = worldToIso(Math.cos(ang) * pulseD, Math.sin(ang) * pulseD, 0, scale);
        const bx = Math.max(36, Math.min(this.width - 36, cx + iso.x));
        const by = Math.max(66, Math.min(this.height - 96, cy + iso.y));
        const screenAng = Math.atan2(-Math.sin(ang) * ISO_Y_SQUASH, -Math.cos(ang));

        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(screenAng);
        ctx.fillStyle = `rgba(176, 32, 24, ${(0.68 + 0.25 * Math.sin(this.animClock * 6)).toFixed(2)})`;
        ctx.beginPath();
        ctx.moveTo(11, 0);
        ctx.lineTo(-7, -7);
        ctx.lineTo(-3, 0);
        ctx.lineTo(-7, 7);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }
  }

  // --- PLACEMENT PREVIEW & SYNERGY RINGS + BADGES ---
  paintPlacementPreview(ctx, preview, sim, cx, cy, scale) {
    this.clearPreviewBadges();
    if (!preview) return;
    const s = scale / 44;
    const pulse = 0.5 + 0.5 * Math.sin(this.animClock * 5.5);

    const previewWashRecipe = {
      [BIOME.PASTURE]: [['viridian', 0.22], ['hansa_yellow', 0.24]],
      [BIOME.WATER]:   [['phthalo_blue', 0.28], ['viridian', 0.14]],
      [BIOME.RIDGE]:   [['paynes_grey', 0.30], ['french_ultramarine', 0.14]],
      [BIOME.HAMLET]:  [['burnt_sienna', 0.28], ['alizarin_crimson', 0.14]],
      [BIOME.ROAD]:    [['yellow_ochre', 0.26], ['burnt_sienna', 0.10]],
    };

    for (const c of preview.cells) {
      const wp = hexToWorld(c.q, c.r, 1);
      const iso = worldToIso(wp.x, wp.z, 0, scale);
      const sx = cx + iso.x;
      const sy = cy + iso.y;

      // Soft translucent watercolor preview wash
      const recipe = !preview.valid
        ? [['alizarin_crimson', 0.42]]
        : preview.isPatch
          ? [['hansa_yellow', 0.24], ['viridian', 0.20]]
          : (previewWashRecipe[c.biome] || [['yellow_ochre', 0.22]]);
      paintWatercolorWash(ctx, sx, sy, scale * 0.94, scale * ISO_Y_SQUASH * 0.94, recipe, {
        alpha: preview.valid ? 0.52 + pulse * 0.10 : 0.45,
        seed: Math.abs(c.q * 41 + c.r * 97) + 9,
        looseness: this.looseness,
        tideLine: false,
      });

      // Crisp calligraphic hex border
      ctx.save();
      ctx.strokeStyle = preview.valid ? 'rgba(38, 28, 20, 0.85)' : 'rgba(176, 30, 24, 0.90)';
      ctx.lineWidth = (preview.valid ? 1.8 : 2.0) * s;
      if (!preview.valid) ctx.setLineDash([5 * s, 3 * s]);
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        const vx = sx + Math.cos(a) * scale * 0.95;
        const vy = sy + Math.sin(a) * scale * ISO_Y_SQUASH * 0.95;
        if (i === 0) ctx.moveTo(vx, vy);
        else ctx.lineTo(vx, vy);
      }
      ctx.closePath();
      ctx.stroke();
      ctx.setLineDash([]);

      // Delicate preview biome emblem inside each valid cell so players know every hex at a glance!
      if (preview.valid) {
        ctx.fillStyle = 'rgba(34, 26, 20, 0.72)';
        ctx.strokeStyle = 'rgba(34, 26, 20, 0.78)';
        ctx.lineWidth = 1.4 * s;
        if (preview.isPatch) {
          // Random Hole-Filler single-hex emblem (❖ + ?)
          ctx.font = `700 ${Math.round(14 * s)}px "Hiragino Mincho ProN", Georgia, serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = 'rgba(130, 82, 16, 0.90)';
          ctx.fillText('❖', sx, sy);
        } else if (c.biome === BIOME.HAMLET) {
          ctx.beginPath();
          ctx.moveTo(sx - 9 * s, sy + 1 * s);
          ctx.quadraticCurveTo(sx, sy - 7 * s, sx + 9 * s, sy + 1 * s);
          ctx.closePath();
          ctx.fill();
        } else if (c.biome === BIOME.RIDGE) {
          ctx.beginPath();
          ctx.moveTo(sx - 10 * s, sy + 4 * s);
          ctx.lineTo(sx - 2 * s, sy - 7 * s);
          ctx.lineTo(sx + 4 * s, sy - 1 * s);
          ctx.lineTo(sx + 10 * s, sy + 4 * s);
          ctx.stroke();
        } else if (c.biome === BIOME.PASTURE) {
          for (const ox of [-5, 0, 5]) {
            ctx.beginPath();
            ctx.moveTo(sx + ox * s, sy + 4 * s);
            ctx.lineTo(sx + (ox + 1.5) * s, sy - 4 * s);
            ctx.stroke();
          }
        } else if (c.biome === BIOME.WATER) {
          ctx.strokeStyle = 'rgba(252, 249, 240, 0.88)';
          ctx.beginPath();
          ctx.moveTo(sx - 8 * s, sy);
          ctx.quadraticCurveTo(sx - 3 * s, sy - 3 * s, sx, sy);
          ctx.quadraticCurveTo(sx + 3 * s, sy + 3 * s, sx + 8 * s, sy);
          ctx.stroke();
        } else if (c.biome === BIOME.ROAD) {
          ctx.beginPath();
          ctx.ellipse(sx - 4 * s, sy + 1 * s, 3.5 * s, 2.0 * s, 0, 0, Math.PI * 2);
          ctx.ellipse(sx + 4 * s, sy - 2 * s, 3.0 * s, 1.8 * s, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    if (!preview.valid || !preview.effects) return;

    const bowMult = (sim.boons.bow ? 1.35 : 1.0) * (sim.boons.brassOptics ? 1.25 : 1.0);
    for (const eff of preview.effects) {
      const wp = hexToWorld(eff.q, eff.r, 1);
      const iso = worldToIso(wp.x, wp.z, 0, scale);
      const sx = cx + iso.x;
      const sy = cy + iso.y;

      if (eff.kind === 'watchtower' || eff.kind === 'fortified_tower' || eff.kind === 'fortified_upgrade') {
        const isFort = eff.kind !== 'watchtower';
        const r = (isFort ? 7.6 : 6.2) * bowMult;
        ctx.save();
        ctx.strokeStyle = `rgba(168, 38, 30, ${(0.34 + pulse * 0.16).toFixed(2)})`;
        ctx.lineWidth = 1.6 * s;
        ctx.setLineDash([7 * s, 5 * s]);
        ctx.beginPath();
        ctx.ellipse(sx, sy, r * scale, r * scale * ISO_Y_SQUASH, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
        this.addPreviewBadge(wp.x, 1.15, wp.z, eff.label, 'tower');
      } else if (eff.kind === 'granary') {
        this.drawSynergyRing(ctx, sx, sy, scale, '#b8841c', 0.78);
        this.addPreviewBadge(wp.x, 0.95, wp.z, eff.label, 'granary');
      } else if (eff.kind === 'irrigated') {
        this.drawSynergyRing(ctx, sx, sy, scale, '#2c7a48', 0.60 + pulse * 0.28);
        this.addPreviewBadge(wp.x, 0.80, wp.z, eff.label, 'crop');
      } else if (eff.kind === 'courtyard') {
        this.drawSynergyRing(ctx, sx, sy, scale, '#a8482c', 0.72);
        this.addPreviewBadge(wp.x, 0.90, wp.z, eff.label, 'hamlet');
      } else if (eff.kind === 'stele' || eff.kind === 'relic') {
        this.addPreviewBadge(wp.x, 1.45, wp.z, eff.label, eff.kind === 'relic' ? 'relic' : 'stele');
      } else if (eff.kind === 'jade' || eff.kind === 'cinnabar') {
        this.addPreviewBadge(wp.x, 0.85, wp.z, eff.label, eff.kind);
      }
    }

    if (preview.steleLinks) {
      ctx.save();
      ctx.strokeStyle = 'rgba(168, 38, 30, 0.78)';
      ctx.lineWidth = 1.7 * s;
      ctx.setLineDash([4 * s, 3 * s]);
      for (const link of preview.steleLinks) {
        const from = hexToWorld(link.fromQ, link.fromR, 1);
        const to = hexToWorld(link.stele.q, link.stele.r, 1);
        const p1 = worldToIso(from.x, from.z, 0.2, scale);
        const p2 = worldToIso(to.x, to.z, 0.6, scale);
        ctx.beginPath();
        ctx.moveTo(cx + p1.x, cy + p1.y);
        ctx.lineTo(cx + p2.x, cy + p2.y);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  drawSynergyRing(ctx, sx, sy, scale, color, alpha) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = 2.0 * (scale / 44);
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      const vx = sx + Math.cos(a) * scale * 0.86;
      const vy = sy + Math.sin(a) * scale * ISO_Y_SQUASH * 0.86;
      if (i === 0) ctx.moveTo(vx, vy);
      else ctx.lineTo(vx, vy);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  // --- PROJECTILE ARROWS & SIEGE BOULDERS ---
  paintArrows(ctx, sim, cx, cy, scale) {
    const s = scale / 44;
    for (const a of sim.arrows) {
      const t = a.t;
      const arcH = a.isBoulder ? 3.2 : a.fromPlayer ? 1.75 : 0.85;
      const wx = a.sx + (a.tx - a.sx) * t;
      const wz = a.sz + (a.tz - a.sz) * t;
      const wy = a.sy + (0.25 - a.sy) * t + Math.sin(t * Math.PI) * arcH;

      const pt = Math.max(0, t - 0.08);
      const pwx = a.sx + (a.tx - a.sx) * pt;
      const pwz = a.sz + (a.tz - a.sz) * pt;
      const pwy = a.sy + (0.25 - a.sy) * pt + Math.sin(pt * Math.PI) * arcH;

      const head = worldToIso(wx, wz, wy, scale);
      const tail = worldToIso(pwx, pwz, pwy, scale);

      ctx.save();
      if (a.isBoulder) {
        // High-arcing burning charcoal siege boulder with smoky ink tail!
        ctx.strokeStyle = 'rgba(42, 34, 30, 0.36)';
        ctx.lineWidth = 3.2 * s;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx + tail.x, cy + tail.y);
        ctx.lineTo(cx + head.x, cy + head.y);
        ctx.stroke();

        ctx.fillStyle = '#241c1a';
        ctx.beginPath();
        ctx.arc(cx + head.x, cy + head.y, 4.0 * s, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#e0421e';
        ctx.beginPath();
        ctx.arc(cx + head.x, cy + head.y - 0.8 * s, 2.0 * s, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.lineCap = 'round';
        ctx.strokeStyle = a.fromPlayer ? 'rgba(42, 30, 18, 0.90)' : 'rgba(176, 30, 24, 0.92)';
        ctx.lineWidth = (a.fromPlayer ? 1.8 : 2.1) * s;
        ctx.beginPath();
        ctx.moveTo(cx + tail.x, cy + tail.y);
        ctx.lineTo(cx + head.x, cy + head.y);
        ctx.stroke();

        // Tiny gold/crimson arrowhead glint
        ctx.fillStyle = a.fromPlayer ? '#d49a1e' : '#df2e22';
        ctx.beginPath();
        ctx.arc(cx + head.x, cy + head.y, 1.8 * s, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // --- TRACK DEATHS, TRAILS & FX EVENTS ---
  updateTransientEffects(sim, dt) {
    // 1. Detect newly slain wraiths & fallen villagers for ink death animations!
    const aliveRaiders = new Set();
    for (const r of sim.raiders) {
      aliveRaiders.add(r.id);
      const heading = Math.atan2(r.vz || 0, r.vx || 1);
      this.raiderPrev.set(r.id, {
        x: r.x,
        z: r.z,
        heading,
        kind: r.kind,
      });

      // Emit crisp ground-only hoof smudge trails behind galloping wraiths
      if (!sim.paused) {
        const key = `r_${r.id}`;
        const acc = (this.trailAccum.get(key) || 0) + dt * sim.speed;
        if (acc >= 0.095) {
          this.trailAccum.set(key, 0);
          this.trails.emit({
            wx: r.x - Math.cos(heading) * 0.14,
            wz: r.z - Math.sin(heading) * 0.14,
            heading,
            kind: 'hoof',
            radius: 0.065,
            alpha: 0.25,
            maxLife: 1.25,
          });
        } else {
          this.trailAccum.set(key, acc);
        }
      }
    }
    for (const [id, prev] of this.raiderPrev.entries()) {
      if (!aliveRaiders.has(id)) {
        this.deathAnims.push({
          kind: 'wraith',
          x: prev.x,
          z: prev.z,
          heading: prev.heading,
          isHeavy: prev.kind === 'lancer',
          age: 0,
          maxAge: 0.95,
          seed: id * 37 + 19,
        });
        this.raiderPrev.delete(id);
        this.trailAccum.delete(`r_${id}`);
      }
    }

    const aliveVillagers = new Set();
    for (const v of sim.villagers) {
      aliveVillagers.add(v.id);
      this.villagerPrev.set(v.id, {
        x: v.x,
        z: v.z,
        role: v.isPikeman ? 'pikeman' : v.role,
      });

      // Faint warm-sepia footsteps behind walking workers
      if (!sim.paused && v.state === 'moving') {
        const key = `v_${v.id}`;
        const acc = (this.trailAccum.get(key) || 0) + dt * sim.speed;
        if (acc >= 0.26) {
          this.trailAccum.set(key, 0);
          this.trails.emit({
            wx: v.x,
            wz: v.z,
            heading: Math.PI * 0.5 - (v.facing || 0),
            kind: 'foot',
            radius: 0.036,
            alpha: 0.14,
            maxLife: 0.85,
          });
        } else {
          this.trailAccum.set(key, acc);
        }
      }
    }
    for (const [id, prev] of this.villagerPrev.entries()) {
      if (!aliveVillagers.has(id)) {
        this.deathAnims.push({
          kind: 'villager',
          x: prev.x,
          z: prev.z,
          role: prev.role,
          age: 0,
          maxAge: 1.45,
          seed: id * 53 + 11,
        });
        this.villagerPrev.delete(id);
        this.trailAccum.delete(`v_${id}`);
      }
    }

    // Warm sepia hoof smudges behind galloping Imperial Jade Lancers
    for (const l of sim.lancers || []) {
      if (!sim.paused) {
        const key = `l_${l.id}`;
        const acc = (this.trailAccum.get(key) || 0) + dt * sim.speed;
        if (acc >= 0.11) {
          this.trailAccum.set(key, 0);
          const heading = Math.atan2(l.vz || 0, l.vx || 1);
          this.trails.emit({
            wx: l.x - Math.cos(heading) * 0.14,
            wz: l.z - Math.sin(heading) * 0.14,
            heading,
            kind: 'hoof',
            radius: 0.058,
            alpha: 0.20,
            maxLife: 1.15,
            color: 'rgba(92, 74, 52, 0.26)',
          });
        } else {
          this.trailAccum.set(key, acc);
        }
      }
    }

    // Canal boat wakes
    for (const b of sim.boats) {
      if (!sim.paused) {
        const key = `b_${b.id}`;
        const acc = (this.trailAccum.get(key) || 0) + dt * sim.speed;
        if (acc >= 0.28) {
          this.trailAccum.set(key, 0);
          const heading = Math.PI * 0.5 - (b.heading || 0);
          this.trails.emit({
            wx: b.x - Math.cos(heading) * 0.14,
            wz: b.z - Math.sin(heading) * 0.14,
            heading,
            kind: 'wake',
            radius: 0.08,
            alpha: 0.36,
            maxLife: 1.15,
          });
        } else {
          this.trailAccum.set(key, acc);
        }
      }
    }

    // 2. Consume sim FX events (callouts, hit sparks, build sparkles)
    const events = sim.consumeFxEvents();
    for (const ev of events) {
      if (ev.type === 'callout') {
        this.spawnCallout(ev.x, ev.z, ev.text, ev.color);
      } else if (ev.type === 'hit' || ev.type === 'build_done') {
        this.hitSparks.push({
          x: ev.x,
          z: ev.z,
          color: ev.type === 'build_done' ? '#b8841c' : numHexToCss(ev.color, '#b8261e'),
          age: 0,
          maxAge: ev.type === 'build_done' ? 0.55 : 0.35,
          seed: Math.floor(Math.random() * 9999),
        });
      }
    }

    // 3. Advance trails, death animations, hit sparks & floating DOM callouts
    const effDt = sim.paused ? 0 : dt * sim.speed;
    this.trails.update(effDt);

    for (let i = this.deathAnims.length - 1; i >= 0; i--) {
      this.deathAnims[i].age += dt;
      if (this.deathAnims[i].age >= this.deathAnims[i].maxAge) {
        this.deathAnims.splice(i, 1);
      }
    }
    for (let i = this.hitSparks.length - 1; i >= 0; i--) {
      this.hitSparks[i].age += dt;
      if (this.hitSparks[i].age >= this.hitSparks[i].maxAge) {
        this.hitSparks.splice(i, 1);
      }
    }
    this.updateFireworks(dt);
    for (let i = this.callouts.length - 1; i >= 0; i--) {
      const c = this.callouts[i];
      c.age += dt;
      if (c.age >= c.life) {
        c.el.remove();
        this.callouts.splice(i, 1);
        continue;
      }
      const sp = this.worldToScreen(c.x, 0.75 + c.age * 0.75, c.z);
      c.el.style.transform = `translate(${sp.x}px, ${sp.y}px) translate(-50%, -50%)`;
      c.el.style.opacity = String(Math.min(1, (1 - c.age / c.life) * 1.4));
    }
  }

  // --- MAIN RENDER FRAME ---
  render(sim, preview, dt) {
    // Handle clean game reset
    if (this.lastMapVersion === -1 && sim.mapVersion >= 0) {
      this.clearTransientState();
      this.lastMapVersion = sim.mapVersion;
    }

    // Expand camera pan bounds dynamically as the player explores outward
    this.maxPanRadius = Math.max(36, sim.maxTileHexDist * 1.9 + 20);

    // Smooth camera lerp with tight snap so static terrain cache locks immediately once pan/zoom settles!
    const k = Math.min(1, dt * 10);
    this.camX += (this.camGoalX - this.camX) * k;
    this.camZ += (this.camGoalZ - this.camZ) * k;
    this.zoom += (this.zoomGoal - this.zoom) * k;
    if (Math.abs(this.camGoalX - this.camX) < 0.0008) this.camX = this.camGoalX;
    if (Math.abs(this.camGoalZ - this.camZ) < 0.0008) this.camZ = this.camGoalZ;
    if (Math.abs(this.zoomGoal - this.zoom) < 0.0006) this.zoom = this.zoomGoal;

    if (!sim.paused) {
      this.animClock += dt * sim.speed;
    } else {
      // Keep subtle ambient animations (smoke, waves, charms) breathing gently even on title/pause
      this.animClock += dt * 0.25;
    }

    this.updateTransientEffects(sim, dt);

    const ctx = this.ctx;
    const scale = this.getScale();
    const s = scale / 44;
    const { cx, cy } = this.getOrigin();

    // 1. Collect visible tiles & sort back-to-front (north to south)
    const visibleTiles = [];
    const pad = scale * 2.2;
    for (const [key, tile] of sim.tiles.entries()) {
      if (!this.tileAppearAt.has(key)) {
        this.tileAppearAt.set(key, this.animClock);
      }
      const wp = hexToWorld(tile.q, tile.r, 1);
      const sx = cx + wp.x * scale;
      const sy = cy + wp.z * scale * ISO_Y_SQUASH;
      if (sx < -pad || sx > this.width + pad || sy < -pad || sy > this.height + pad) continue;
      visibleTiles.push({ key, tile, wp, sx, sy });
    }
    visibleTiles.sort((a, b) => a.wp.z - b.wp.z);

    // Compute per-tile bloom & inkFrac (live Builder paint-up for land; swift auto-bloom for Water!)
    const tilePaintState = new Map();
    const washItems = [];
    let anyTileBlooming = false;
    for (const item of visibleTiles) {
      const { key, tile } = item;
      if (tile.destroyed) {
        tilePaintState.set(key, { destroyed: true, bloom: 0, inkFrac: 0, prog: 0 });
        continue;
      }
      let prog = 1;
      if (!tile.built) {
        // Real-time Builder paint-up tied directly to tile.buildProgress (0 -> 100)!
        prog = Math.max(0, Math.min(1, (tile.buildProgress || 0) / 100));
      } else {
        // Built tiles (Water placed immediately, or initial starting tiles) bloom gracefully when first seen
        const elapsed = Math.max(0, this.animClock - (this.tileAppearAt.get(key) || 0));
        prog = Math.min(1, elapsed / 0.85);
      }
      const rawBloom = Math.min(1, prog / 0.56);
      const bloom = rawBloom > 0 ? 1 - Math.pow(1 - rawBloom, 2.2) : 0;
      const inkFrac = prog > 0.24 ? Math.min(1, (prog - 0.24) / 0.76) : 0;
      tilePaintState.set(key, { destroyed: false, bloom, inkFrac, prog });
      if (bloom > 0.01) {
        washItems.push({ tile, f: sim.features.get(key), bloom });
        if (bloom < 0.999) {
          anyTileBlooming = true;
        }
      }
    }

    const paintRelayArcs = (targetCtx) => {
      targetCtx.save();
      targetCtx.strokeStyle = 'rgba(184, 118, 28, 0.28)';
      targetCtx.lineWidth = 1.2 * s;
      targetCtx.setLineDash([4 * s, 4 * s]);
      for (const [k, f] of sim.features.entries()) {
        if (!f?.relayPeers || f.relayPeers.length === 0) continue;
        const tA = sim.tiles.get(k);
        if (!tA || !tA.built || tA.destroyed) continue;
        const pA = worldToIso(hexToWorld(tA.q, tA.r, 1).x, hexToWorld(tA.q, tA.r, 1).z, 0.6, scale);
        for (const peer of f.relayPeers) {
          const tB = sim.tiles.get(hexKey(peer.q, peer.r));
          if (!tB || !tB.built || tB.destroyed) continue;
          const pB = worldToIso(hexToWorld(tB.q, tB.r, 1).x, hexToWorld(tB.q, tB.r, 1).z, 0.6, scale);
          const mx = (cx + pA.x + cx + pB.x) * 0.5;
          const my = (cy + pA.y + cy + pB.y) * 0.5 - 12 * s;
          targetCtx.beginPath();
          targetCtx.moveTo(cx + pA.x, cy + pA.y);
          targetCtx.quadraticCurveTo(mx, my, cx + pB.x, cy + pB.y);
          targetCtx.stroke();
        }
      }
      targetCtx.setLineDash([]);
      targetCtx.restore();
    };

    // PASS 1:
    // - `bgCache` caches Xuan paper + vignette + distant hills + steppe grass + hex ticks (rebakes ONLY on pan/zoom/map change).
    // - During the few seconds a Builder is brushing a new tile (`anyTileBlooming`), we blit `bgCache` and paint
    //   merged watercolor washes live at full continuous floating-point smoothness (zero quantization!).
    // - On all steady frames (`!anyTileBlooming`), `terrainCache` holds bg + all 5 merged biome washes + relay arcs
    //   as ONE single fast `drawImage` blit!
    const bgKey = `${sim.mapVersion}|${this.width}x${this.height}@${this.dpr}|${Math.round(cx * 2)},${Math.round(cy * 2)},${Math.round(scale * 10)}`;
    if (this.bgCache && this.bgCacheCtx) {
      if (bgKey !== this.bgCacheKey) {
        this.bgCacheCtx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        this.paintBackground(this.bgCacheCtx, sim, cx, cy, scale);
        this.bgCacheKey = bgKey;
      }
      if (anyTileBlooming) {
        // Full smooth continuous brush-in animation while a tile is actively blooming!
        ctx.drawImage(this.bgCache, 0, 0, this.width, this.height);
        paintMergedBiomeWashes(ctx, this.washLayer, washItems, cx, cy, scale, {
          looseness: this.looseness,
          viewW: this.width,
          viewH: this.height,
          dpr: this.dpr,
        });
        paintRelayArcs(ctx);
      } else if (this.terrainCache && this.terrainCacheCtx) {
        const steadyKey = `${bgKey}|w${washItems.length}`;
        if (steadyKey !== this.terrainCacheKey) {
          const tctx = this.terrainCacheCtx;
          tctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
          tctx.drawImage(this.bgCache, 0, 0, this.width, this.height);
          paintMergedBiomeWashes(tctx, this.washLayer, washItems, cx, cy, scale, {
            looseness: this.looseness,
            viewW: this.width,
            viewH: this.height,
            dpr: this.dpr,
          });
          paintRelayArcs(tctx);
          this.terrainCacheKey = steadyKey;
        }
        ctx.drawImage(this.terrainCache, 0, 0, this.width, this.height);
      }
    } else {
      this.paintBackground(ctx, sim, cx, cy, scale);
      paintMergedBiomeWashes(ctx, this.washLayer, washItems, cx, cy, scale, {
        looseness: this.looseness,
        viewW: this.width,
        viewH: this.height,
        dpr: this.dpr,
      });
      paintRelayArcs(ctx);
    }

    // Dynamic overlays over static terrain: Razed Plots & Unbuilt Blueprints
    for (const item of visibleTiles) {
      const { key, tile, sx, sy } = item;
      const st = tilePaintState.get(key);
      if (st.destroyed) {
        paintRazedHex(ctx, tile.q, tile.r, cx, cy, scale, {
          priority: sim.priorityRepairKey === key,
          time: this.animClock,
          looseness: this.looseness,
        });
        continue;
      }
      if (!tile.built) {
        paintHexBlueprint(ctx, tile.q, tile.r, cx, cy, scale, st.prog);
        if (st.prog < 0.16) {
          ctx.save();
          ctx.fillStyle = BIOME_INFO[tile.biome]?.color || '#9a8460';
          ctx.globalAlpha = 0.55 * (1 - st.prog / 0.16);
          ctx.beginPath();
          ctx.arc(sx, sy, 4.2 * s, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    }

    // Subtle golden dashed shimmer inside remaining gaps of a closed Great Wall Celestial City ring!
    const cc = sim.celestialCityStatus;
    if (cc?.ringClosed && !sim.celestialCityVictory && cc.gapKeys.length > 0 && (cc.gapKeys.length <= 12 || sim.patchMode)) {
      const pulse = 0.55 + 0.35 * Math.sin(this.animClock * 3.6);
      ctx.save();
      ctx.strokeStyle = `rgba(186, 126, 22, ${pulse.toFixed(2)})`;
      ctx.fillStyle = `rgba(232, 184, 62, ${(0.10 * pulse).toFixed(3)})`;
      ctx.lineWidth = 1.6 * s;
      ctx.setLineDash([4 * s, 3 * s]);
      for (const gk of cc.gapKeys) {
        const [gq, gr] = gk.split(',').map(Number);
        const wp = hexToWorld(gq, gr, 1);
        const gsx = cx + wp.x * scale;
        const gsy = cy + wp.z * scale * ISO_Y_SQUASH;
        if (gsx < -pad || gsx > this.width + pad || gsy < -pad || gsy > this.height + pad) continue;
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3;
          const vx = gsx + Math.cos(a) * scale * 0.90;
          const vy = gsy + Math.sin(a) * scale * 0.90 * ISO_Y_SQUASH;
          if (i === 0) ctx.moveTo(vx, vy);
          else ctx.lineTo(vx, vy);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.restore();
    }

    // 3. Revealed Hidden Veins, Raid Route Preview & Ground Ink Trails
    this.paintVisibleVeins(ctx, sim, cx, cy, scale);
    this.paintRaidRoute(ctx, sim, cx, cy, scale);
    this.trails.render(ctx, cx, cy, scale);

    // 4. Placement Preview Wash & Synergy Rings (underneath buildings/units or subtly over paper)
    this.paintPlacementPreview(ctx, preview, sim, cx, cy, scale);

    // Highlight selected tile when in Jade Tile Swap mode!
    if (sim.swapMode && sim.swapFirstKey) {
      const sel = sim.tiles.get(sim.swapFirstKey);
      if (sel) {
        const iso = worldToIso(hexToWorld(sel.q, sel.r, 1).x, hexToWorld(sel.q, sel.r, 1).z, 0, scale);
        const pulse = 0.72 + 0.28 * Math.sin(this.animClock * 5.2);
        ctx.save();
        ctx.strokeStyle = `rgba(27, 110, 82, ${(0.92 * pulse).toFixed(2)})`;
        ctx.fillStyle = `rgba(38, 168, 116, ${(0.18 * pulse).toFixed(2)})`;
        ctx.lineWidth = 2.6 * s;
        ctx.beginPath();
        ctx.ellipse(cx + iso.x, cy + iso.y + 1 * s, scale * 0.86, scale * ISO_Y_SQUASH * 0.86, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // PASS 2: Depth-Sorted Illustrated Buildings, Landmarks, Boats, Workers, Pikemen, Wraiths & Deaths
    const drawables = [];

    // Continuous Great Wall (長城) ramparts, Imperial City (京城) avenues & Silk Road (絲路) highways!
    for (const item of visibleTiles) {
      const { key, tile, wp } = item;
      const st = tilePaintState.get(key);
      if (st.destroyed || st.inkFrac <= 0.35) continue;
      const f = sim.features.get(key);
      if (!f?.greatWall && !f?.imperialCity && !f?.silkRoad) continue;
      for (const n of hexNeighbors(tile.q, tile.r)) {
        const nk = hexKey(n.q, n.r);
        if (nk <= key) continue;
        const nt = sim.tiles.get(nk);
        const nf = sim.features.get(nk);
        if (!nt || !nt.built || nt.destroyed) continue;
        const nwp = hexToWorld(nt.q, nt.r, 1);
        if (f.greatWall && nf?.greatWall) {
          drawables.push({
            z: (wp.z + nwp.z) * 0.5 - 0.025,
            draw: () => {
              paintGreatWallSegment(ctx, tile, nt, cx, cy, scale, {
                looseness: this.looseness,
                seed: Math.abs((tile.q * 31 + tile.r * 17) ^ (nt.q * 53 + nt.r * 29)) + 700,
              });
            },
          });
        } else if (f.imperialCity && nf?.imperialCity) {
          drawables.push({
            z: (wp.z + nwp.z) * 0.5 - 0.05,
            draw: () => {
              paintImperialCityAvenue(ctx, tile, nt, cx, cy, scale, {
                seed: Math.abs((tile.q * 19 + tile.r * 41) ^ (nt.q * 23 + nt.r * 37)) + 300,
              });
            },
          });
        } else if (f.silkRoad && nf?.silkRoad) {
          drawables.push({
            z: (wp.z + nwp.z) * 0.5 - 0.06,
            draw: () => {
              paintSilkRoadSegment(ctx, tile, nt, cx, cy, scale, {
                seed: Math.abs((tile.q * 29 + tile.r * 13) ^ (nt.q * 43 + nt.r * 19)) + 500,
              });
            },
          });
        }
      }
    }

    for (const item of visibleTiles) {
      const { key, tile, wp, sx, sy } = item;
      const st = tilePaintState.get(key);
      if (st.destroyed || st.inkFrac <= 0.01) continue;
      const f = sim.features.get(key);
      const manned = Boolean(f?.watchtower && tile.occupants && tile.occupants.length > 0);
      const isPrioTower = Boolean(f?.watchtower && sim.priorityTowers.has(key));

      drawables.push({
        z: wp.z - 0.02,
        draw: () => {
          if (isPrioTower) {
            const pulse = 0.65 + 0.35 * Math.sin(this.animClock * 4.5);
            ctx.save();
            ctx.strokeStyle = `rgba(176, 36, 26, ${(0.80 * pulse).toFixed(2)})`;
            ctx.lineWidth = 1.8 * s;
            ctx.beginPath();
            ctx.ellipse(sx, sy + 2 * s, scale * 0.72, scale * ISO_Y_SQUASH * 0.72, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }

          paintHexIllustration(ctx, tile, f, sim.tiles, cx, cy, scale, {
            inkFrac: st.inkFrac,
            looseness: this.looseness,
            time: this.animClock,
            manned,
          });

          // Subtle tile damage bar when a built wall/hamlet is taking raid damage
          if (tile.built && tile.hp < tile.maxHp * 0.96) {
            const frac = Math.max(0, tile.hp / tile.maxHp);
            const bw = 22 * s;
            ctx.save();
            ctx.fillStyle = 'rgba(34, 26, 20, 0.30)';
            ctx.fillRect(sx - bw * 0.5, sy + 14 * s, bw, 2.4 * s);
            ctx.fillStyle = '#b8261e';
            ctx.fillRect(sx - bw * 0.5, sy + 14 * s, bw * frac, 2.4 * s);
            ctx.restore();
          }
        },
      });
    }

    // Ancient Steles (Withered Chinese Scroll Trees)
    for (const st of sim.steles) {
      const wp = hexToWorld(st.q, st.r, 1);
      const sx = cx + wp.x * scale;
      const sy = cy + wp.z * scale * ISO_Y_SQUASH;
      if (sx < -pad || sx > this.width + pad || sy < -pad || sy > this.height + pad) continue;
      const col = numHexToCss(st.color, '#1e8c62');
      drawables.push({
        z: wp.z,
        draw: () => {
          paintLandmark(ctx, 'stele', st.q, st.r, cx, cy, scale, {
            time: this.animClock,
            looseness: this.looseness,
            color: col,
          });
          // Delicate study progress ring while Scholars decipher this tree shrine
          if (st.connected && !st.completed) {
            this.drawProgressArc(ctx, sx, sy + 2 * s, 26 * s, st.progress / 100, col);
          } else if (st.completed) {
            ctx.save();
            ctx.strokeStyle = col;
            ctx.globalAlpha = 0.48;
            ctx.lineWidth = 1.6 * s;
            ctx.beginPath();
            ctx.ellipse(sx, sy + 2 * s, 26 * s, 26 * s * ISO_Y_SQUASH, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }
        },
      });
    }

    // Buried Relics & Chain-Revealed Antiquities (Overgrown Frontier Ruin Gates)
    for (const rel of sim.relics) {
      if (!rel.discovered) continue;
      const wp = hexToWorld(rel.q, rel.r, 1);
      const sx = cx + wp.x * scale;
      const sy = cy + wp.z * scale * ISO_Y_SQUASH;
      if (sx < -pad || sx > this.width + pad || sy < -pad || sy > this.height + pad) continue;
      const accent = rel.isAntiquity ? '#b8841c' : '#a8261e';
      drawables.push({
        z: wp.z,
        draw: () => {
          if (rel.isAntiquity && !rel.excavated) {
            // Subtle golden shimmer beneath Antiquities of the World
            const pulse = 0.5 + 0.5 * Math.sin(this.animClock * 2.6 + rel.q);
            ctx.save();
            ctx.strokeStyle = `rgba(184, 132, 28, ${(0.35 + pulse * 0.25).toFixed(2)})`;
            ctx.lineWidth = 1.8 * s;
            ctx.beginPath();
            ctx.ellipse(sx, sy + 2 * s, 30 * s, 30 * s * ISO_Y_SQUASH, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }
          paintLandmark(ctx, 'ruin', rel.q, rel.r, cx, cy, scale, {
            time: this.animClock,
            looseness: this.looseness,
            color: accent,
            sizeMult: rel.isAntiquity ? 1.18 : 1.0,
          });
          if (rel.connected && !rel.excavated) {
            this.drawProgressArc(ctx, sx, sy + 2 * s, 27 * s, rel.progress / 100, accent);
          }
        },
      });
    }

    // Gliding Canal Sampan Boats
    for (const b of sim.boats) {
      drawables.push({
        z: b.z + 0.08,
        draw: () => {
          const iso = worldToIso(b.x, b.z, 0, scale);
          paintInkSampan(ctx, cx + iso.x, cy + iso.y, scale, {
            heading: Math.PI * 0.5 - (b.heading || 0),
            time: this.animClock,
            looseness: this.looseness,
            seed: b.id * 29 + 7,
          });
        },
      });
    }

    // Villagers, Builders & Border Pikemen
    for (const v of sim.villagers) {
      drawables.push({
        z: v.z + 0.10,
        draw: () => {
          let elevY = 0;
          if (v.state === 'garrisoned' && v.garrisonKey) {
            const f = sim.features.get(v.garrisonKey);
            elevY = f?.fortified ? 0.68 : 0.52;
          }
          const iso = worldToIso(v.x, v.z, elevY, scale);
          const ox = cx + iso.x;
          const oy = cy + iso.y;
          const action = v.state === 'fighting'
            ? 'fight'
            : v.state === 'working'
              ? 'work'
              : v.state === 'moving'
                ? 'walk'
                : 'idle';

          paintInkVillager(ctx, ox, oy, scale, {
            heading: Math.PI * 0.5 - (v.facing || 0),
            phase: action === 'work'
              ? (this.animClock * 0.72 + v.id * 0.17) % 1
              : action === 'fight'
                ? (this.animClock * 1.05 + v.id * 0.23) % 1
                : ((v.bobPhase || 0) / (Math.PI * 2)) % 1,
            role: v.isPikeman ? 'pikeman' : v.role,
            carry: v.carry || 'none',
            action,
            looseness: this.looseness,
            time: this.animClock,
            seed: v.id * 41 + 3,
          });

          // Tiny jade HP bar when wounded
          if (v.hp < v.maxHp * 0.96) {
            const bw = 14 * s;
            const frac = Math.max(0, v.hp / v.maxHp);
            ctx.save();
            ctx.fillStyle = 'rgba(34, 26, 20, 0.30)';
            ctx.fillRect(ox - bw * 0.5, oy - 22 * s, bw, 2.1 * s);
            ctx.fillStyle = '#2d7d46';
            ctx.fillRect(ox - bw * 0.5, oy - 22 * s, bw * frac, 2.1 * s);
            ctx.restore();
          }
        },
      });
    }

    // Imperial Jade Lancers (player's off-map elite cavalry!)
    for (const l of sim.lancers || []) {
      drawables.push({
        z: l.z + 0.14,
        draw: () => {
          const iso = worldToIso(l.x, l.z, 0, scale);
          const heading = Math.atan2(l.vz || 0, l.vx || 1);
          paintImperialLancer(ctx, cx + iso.x, cy + iso.y, scale, {
            heading,
            phase: ((l.gallopPhase || 0) / (Math.PI * 2)) % 1,
            speed: l.isMoving === false
              ? 0.0
              : (l.state === 'charge' || l.state === 'sweep' ? 1.0 : 0.65),
            charging: l.state === 'charge',
            looseness: this.looseness,
            time: this.animClock,
            seed: l.id * 67 + 17,
            hpFrac: Math.max(0, l.hp / l.maxHp),
          });
        },
      });
    }

    // Planted Jade Rally Pennant (⚑) directing Imperial Lancers
    if (sim.lancerBanner) {
      drawables.push({
        z: sim.lancerBanner.z + 0.05,
        draw: () => {
          const iso = worldToIso(sim.lancerBanner.x, sim.lancerBanner.z, 0, scale);
          paintRallyPennant(ctx, cx + iso.x, cy + iso.y, scale, this.animClock, false);
        },
      });
    }

    // Ghost Rally Pennant cursor when in Lancer Banner placement mode
    if (sim.lancerBannerMode && this.hoverWorld) {
      drawables.push({
        z: this.hoverWorld.wz + 0.06,
        draw: () => {
          const iso = worldToIso(this.hoverWorld.wx, this.hoverWorld.wz, 0, scale);
          paintRallyPennant(ctx, cx + iso.x, cy + iso.y, scale, this.animClock, true);
        },
      });
    }

    // Galloping Spectral Wraith Horsemen, War-Banners, Mist-Weavers & Spectral Siege Carts
    for (const r of sim.raiders) {
      drawables.push({
        z: r.z + 0.14,
        draw: () => {
          const iso = worldToIso(r.x, r.z, 0, scale);
          const heading = Math.atan2(r.vz || 0, r.vx || 1);
          if (r.kind === 'siege') {
            paintSpectralSiegeCart(ctx, cx + iso.x, cy + iso.y, scale, {
              heading,
              phase: ((r.gallopPhase || 0) / (Math.PI * 2)) % 1,
              firing: r.fireAnim || 0,
              looseness: this.looseness + 0.04,
              time: this.animClock,
              seed: r.id * 59 + 13,
              hpFrac: Math.max(0, r.hp / r.maxHp),
            });
          } else {
            const variant = r.kind === 'lancer' || r.kind === 'banner' || r.kind === 'mist'
              ? r.kind
              : 'skirmisher';
            paintWraithHorseman(ctx, cx + iso.x, cy + iso.y, scale, {
              heading,
              phase: ((r.gallopPhase || 0) / (Math.PI * 2)) % 1,
              speed: 1.0,
              variant,
              looseness: this.looseness + 0.05,
              time: this.animClock,
              seed: r.id * 59 + 13,
              hpFrac: Math.max(0, r.hp / r.maxHp),
            });
          }
        },
      });
    }

    // Poetic Wraith & Villager Death Animations
    for (const d of this.deathAnims) {
      drawables.push({
        z: d.z + 0.12,
        draw: () => {
          const iso = worldToIso(d.x, d.z, 0, scale);
          const prog = d.age / d.maxAge;
          if (d.kind === 'wraith') {
            paintWraithDeath(ctx, cx + iso.x, cy + iso.y, scale, prog, {
              heading: d.heading,
              isHeavy: d.isHeavy,
              seed: d.seed,
            });
          } else {
            paintVillagerDeath(ctx, cx + iso.x, cy + iso.y, scale, prog, {
              role: d.role,
              seed: d.seed,
            });
          }
        },
      });
    }

    drawables.sort((a, b) => a.z - b.z);
    for (const d of drawables) d.draw();

    // 5. Flying Arrows & Brief Calligraphic Hit/Build Sparks on top
    this.paintArrows(ctx, sim, cx, cy, scale);

    for (const sp of this.hitSparks) {
      const t = sp.age / sp.maxAge;
      const iso = worldToIso(sp.x, sp.z, 0.35 + t * 0.25, scale);
      const sx = cx + iso.x;
      const sy = cy + iso.y;
      ctx.save();
      ctx.strokeStyle = sp.color;
      ctx.globalAlpha = Math.max(0, 1 - t);
      ctx.lineWidth = 1.4 * s;
      const r = (4 + t * 11) * s;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 6. Celebratory Victory Fireworks & Sky Lanterns soaring above your cities!
    this.paintFireworks(ctx, cx, cy, scale);
  }

  drawProgressArc(ctx, sx, sy, radius, frac, color) {
    const f = Math.max(0, Math.min(1, frac));
    ctx.save();
    ctx.strokeStyle = 'rgba(48, 38, 28, 0.20)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(sx, sy, radius, radius * ISO_Y_SQUASH, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = color;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(sx, sy, radius, radius * ISO_Y_SQUASH, 0, -Math.PI * 0.5, -Math.PI * 0.5 + f * Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}
