import * as THREE from 'three';
import { getWaveHeight, WIND } from './flight.js';
import { MarineLife } from './marine.js';

export const PALETTES = [
  {
    name: 'Alba',
    darkTheme: false,
    skyZenith: 0x8eaec2,
    skyHorizon: 0xede6d6,
    fog: 0xe6dfd0,
    sunColor: 0xf4c486,
    sunHalo: 0xf2d7ae,
    sunDir: new THREE.Vector3(0.32, 0.24, -0.92).normalize(),
    seaDeep: 0x355b6d,
    seaLit: 0x578799,
    seaFoam: 0xf6f3ea,
    rock: 0xe2dbcc,
    rockAccent: 0xc9bfa8,
    ink: 0x181c22,
    cloud: 0xfaf7f0,
    ambient: 0xfaf4e8,
    light: 0xfff3de
  },
  {
    name: 'Migdia',
    darkTheme: false,
    skyZenith: 0x4f90c4,
    skyHorizon: 0xe4eff5,
    fog: 0xdceaf2,
    sunColor: 0xfff6d1,
    sunHalo: 0xf7f2dc,
    sunDir: new THREE.Vector3(-0.22, 0.56, -0.8).normalize(),
    seaDeep: 0x1d5478,
    seaLit: 0x3b86ab,
    seaFoam: 0xffffff,
    rock: 0xf0ede4,
    rockAccent: 0xd6d1c4,
    ink: 0x141a22,
    cloud: 0xffffff,
    ambient: 0xf2f7fc,
    light: 0xffffff
  },
  {
    name: 'Capvespre',
    darkTheme: false,
    skyZenith: 0x373c64,
    skyHorizon: 0xf0b27a,
    fog: 0xe5a877,
    sunColor: 0xeb6444,
    sunHalo: 0xf29a6b,
    sunDir: new THREE.Vector3(-0.36, 0.16, -0.92).normalize(),
    seaDeep: 0x26344d,
    seaLit: 0x52617d,
    seaFoam: 0xfae6d2,
    rock: 0xd6a689,
    rockAccent: 0xb37f6b,
    ink: 0x17131c,
    cloud: 0xf7cdb0,
    ambient: 0xf7d8c2,
    light: 0xffc699
  },
  {
    name: 'Lluna',
    darkTheme: true,
    skyZenith: 0x0b101d,
    skyHorizon: 0x1c283d,
    fog: 0x182336,
    sunColor: 0xf2e4bf,
    sunHalo: 0x3b4861,
    sunDir: new THREE.Vector3(0.18, 0.28, -0.94).normalize(),
    seaDeep: 0x0c1421,
    seaLit: 0x1f334a,
    seaFoam: 0xd9e4ee,
    rock: 0x73859c,
    rockAccent: 0x4c5d73,
    ink: 0x070a10,
    cloud: 0xa4b3c7,
    ambient: 0x8ea4c2,
    light: 0xe6eefc
  }
];

function createToonGradientMap() {
  const data = new Uint8Array([
    165, 165, 165, 255, // crisp cel shadow
    224, 224, 224, 255, // mid tone
    255, 255, 255, 255  // sunlit highlight
  ]);
  const tex = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function hash2D(cx, cz, salt = 0) {
  let h = (cx * 374761393 + cz * 668265263 + salt * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function makeRng(cx, cz) {
  let s = ((cx * 73856093) ^ (cz * 19349663) ^ 0x9e3779b9) >>> 0;
  if (s === 0) s = 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

class WingRibbon {
  constructor(maxPts, maxWidth, color) {
    this.maxPts = maxPts;
    this.maxWidth = maxWidth;
    this.points = [];
    const vertCount = maxPts * 2;
    this.positions = new Float32Array(vertCount * 3);
    this.alphas = new Float32Array(vertCount);

    const indices = [];
    for (let i = 0; i < maxPts - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphas, 1));
    this.geometry.setIndex(indices);
    this.geometry.setDrawRange(0, 0);

    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uColor: { value: new THREE.Color(color) },
        uOpacity: { value: 0.55 }
      },
      vertexShader: `
        attribute float aAlpha;
        varying float vAlpha;
        void main() {
          vAlpha = aAlpha;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying float vAlpha;
        void main() {
          gl_FragColor = vec4(uColor, vAlpha * uOpacity);
        }
      `
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
  }

  reset() {
    this.points.length = 0;
    this.geometry.setDrawRange(0, 0);
  }

  push(worldPos, rightVec, widthScale, opacity) {
    this.points.unshift({
      x: worldPos.x,
      y: worldPos.y,
      z: worldPos.z,
      rx: rightVec.x,
      ry: rightVec.y,
      rz: rightVec.z
    });
    if (this.points.length > this.maxPts) this.points.pop();

    const n = this.points.length;
    if (n < 2) {
      this.geometry.setDrawRange(0, 0);
      return;
    }

    for (let i = 0; i < n; i++) {
      const p = this.points[i];
      const t = 1 - i / (n - 1);
      const halfW = this.maxWidth * widthScale * t * 0.5;
      const vi = i * 6;
      this.positions[vi] = p.x - p.rx * halfW;
      this.positions[vi + 1] = p.y - p.ry * halfW;
      this.positions[vi + 2] = p.z - p.rz * halfW;
      this.positions[vi + 3] = p.x + p.rx * halfW;
      this.positions[vi + 4] = p.y + p.ry * halfW;
      this.positions[vi + 5] = p.z + p.rz * halfW;

      const fade = t * t;
      this.alphas[i * 2] = fade;
      this.alphas[i * 2 + 1] = fade;
    }

    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.aAlpha.needsUpdate = true;
    this.geometry.setDrawRange(0, (n - 1) * 6);
    this.material.uniforms.uOpacity.value = opacity;
  }
}

export class GavinaScene {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;

    this.scene = new THREE.Scene();
    this.fog = new THREE.FogExp2(PALETTES[0].fog, 0.00205);
    this.scene.fog = this.fog;

    this.camera = new THREE.PerspectiveCamera(
      60,
      window.innerWidth / Math.max(1, window.innerHeight),
      0.25,
      2400
    );

    this.toonGrad = createToonGradientMap();

    // Shared cel/ink materials updated dynamically on palette shift
    this.inkColor = new THREE.Color(PALETTES[0].ink);
    this.outlineMat = new THREE.MeshBasicMaterial({
      color: this.inkColor,
      side: THREE.BackSide
    });
    this.edgeMat = new THREE.LineBasicMaterial({
      color: this.inkColor,
      transparent: true,
      opacity: 0.82
    });
    this.rockMat = new THREE.MeshToonMaterial({
      color: PALETTES[0].rock,
      gradientMap: this.toonGrad,
      flatShading: true
    });
    this.rockAccentMat = new THREE.MeshToonMaterial({
      color: PALETTES[0].rockAccent,
      gradientMap: this.toonGrad,
      flatShading: true
    });
    this.foamRingMat = new THREE.MeshBasicMaterial({
      color: PALETTES[0].seaFoam,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide
    });
    this.cloudMat = new THREE.MeshToonMaterial({
      color: PALETTES[0].cloud,
      gradientMap: this.toonGrad,
      flatShading: true
    });
    this.thermalLineMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false
    });

    // Lighting
    this.ambientLight = new THREE.AmbientLight(PALETTES[0].ambient, 0.92);
    this.scene.add(this.ambientLight);

    this.sunLight = new THREE.DirectionalLight(PALETTES[0].light, 1.05);
    this.sunLight.position.copy(PALETTES[0].sunDir).multiplyScalar(300);
    this.scene.add(this.sunLight);

    // Palette crossfade state
    this.paletteIndex = 0;
    this.activePalette = this._clonePalette(PALETTES[0]);
    this.targetPalette = PALETTES[0];

    // Build core scene layers
    this._buildSkyDome();
    this._buildOcean();
    this._buildGull();
    this._buildWaterShadow();
    this._buildPerchHalo();
    this._buildElderRig();
    this._buildRibbons();
    this._buildSprayPool();
    this._buildWindStreaks();
    this._buildCloudDeck();
    this._buildFlock();

    // Living ocean actors (surfacing whales, leaping dolphins, shimmering fish boils)
    this.marine = new MarineLife(this.scene, this.toonGrad, this.outlineMat, this.edgeMat, this.foamRingMat);

    // Chunked procedural coastal archipelago
    this.chunkSize = 230;
    this.chunks = new Map();
    this.worldQuery = {
      obstacles: [],
      arches: [],
      passages: [],
      updrafts: [],
      ridges: [],
      perches: [],
      bells: [],
      streamers: [],
      fishBoils: [],
      whales: []
    };
    this.staticUpdrafts = [];
    this.lastChunkX = null;
    this.lastChunkZ = null;

    // Camera smoothing state
    this.camPos = new THREE.Vector3(0, 27, 51);
    this.camLook = new THREE.Vector3(0, 24, 30);
    this.camRoll = 0;
    this.time = 0;

    // Temp vectors
    this._v1 = new THREE.Vector3();
    this._v2 = new THREE.Vector3();
    this._v3 = new THREE.Vector3();
    this._right = new THREE.Vector3();

    this.updateChunks(0, 42);
    this.handleResize();
  }

  _clonePalette(p) {
    return {
      skyZenith: new THREE.Color(p.skyZenith),
      skyHorizon: new THREE.Color(p.skyHorizon),
      fog: new THREE.Color(p.fog),
      sunColor: new THREE.Color(p.sunColor),
      sunHalo: new THREE.Color(p.sunHalo),
      sunDir: p.sunDir.clone(),
      seaDeep: new THREE.Color(p.seaDeep),
      seaLit: new THREE.Color(p.seaLit),
      seaFoam: new THREE.Color(p.seaFoam),
      rock: new THREE.Color(p.rock),
      rockAccent: new THREE.Color(p.rockAccent),
      ink: new THREE.Color(p.ink),
      cloud: new THREE.Color(p.cloud),
      ambient: new THREE.Color(p.ambient),
      light: new THREE.Color(p.light)
    };
  }

  setPalette(index) {
    const idx = ((index % PALETTES.length) + PALETTES.length) % PALETTES.length;
    this.paletteIndex = idx;
    this.targetPalette = PALETTES[idx];
    document.body.classList.toggle('theme-dark', Boolean(this.targetPalette.darkTheme));
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', '#' + new THREE.Color(this.targetPalette.skyHorizon).getHexString());
    }
    return this.targetPalette;
  }

  _lerpPalette(dt) {
    const a = this.activePalette;
    const t = this.targetPalette;
    const k = 1 - Math.exp(-1.5 * dt);

    a.skyZenith.lerp(new THREE.Color(t.skyZenith), k);
    a.skyHorizon.lerp(new THREE.Color(t.skyHorizon), k);
    a.fog.lerp(new THREE.Color(t.fog), k);
    a.sunColor.lerp(new THREE.Color(t.sunColor), k);
    a.sunHalo.lerp(new THREE.Color(t.sunHalo), k);
    a.sunDir.lerp(t.sunDir, k).normalize();
    a.seaDeep.lerp(new THREE.Color(t.seaDeep), k);
    a.seaLit.lerp(new THREE.Color(t.seaLit), k);
    a.seaFoam.lerp(new THREE.Color(t.seaFoam), k);
    a.rock.lerp(new THREE.Color(t.rock), k);
    a.rockAccent.lerp(new THREE.Color(t.rockAccent), k);
    a.ink.lerp(new THREE.Color(t.ink), k);
    a.cloud.lerp(new THREE.Color(t.cloud), k);
    a.ambient.lerp(new THREE.Color(t.ambient), k);
    a.light.lerp(new THREE.Color(t.light), k);

    // Apply to scene uniforms & materials
    this.fog.color.copy(a.fog);
    this.ambientLight.color.copy(a.ambient);
    this.sunLight.color.copy(a.light);
    this.sunLight.position.copy(a.sunDir).multiplyScalar(300);

    this.rockMat.color.copy(a.rock);
    this.rockAccentMat.color.copy(a.rockAccent);
    this.foamRingMat.color.copy(a.seaFoam);
    this.cloudMat.color.copy(a.cloud);
    this.inkColor.copy(a.ink);
    this.outlineMat.color.copy(a.ink);
    this.edgeMat.color.copy(a.ink);

    const su = this.skyMat.uniforms;
    su.uZenith.value.copy(a.skyZenith);
    su.uHorizon.value.copy(a.skyHorizon);
    su.uFog.value.copy(a.fog);
    su.uSunColor.value.copy(a.sunColor);
    su.uSunHalo.value.copy(a.sunHalo);
    su.uSunDir.value.copy(a.sunDir);
    su.uInk.value.copy(a.ink);

    const ou = this.oceanMat.uniforms;
    ou.uDeep.value.copy(a.seaDeep);
    ou.uLit.value.copy(a.seaLit);
    ou.uFoam.value.copy(a.seaFoam);
    ou.uFog.value.copy(a.fog);
    ou.uSunDir.value.copy(a.sunDir);
    ou.uSunColor.value.copy(a.sunColor);
    ou.uInk.value.copy(a.ink);
  }

  _applyFlowVisuals(cyber, radiant) {
    // Smoothly morph Moebius cel/ink coast -> Radiant Silver -> Full Neuromancer Cyberspace!
    const c = Math.max(0, Math.min(1, cyber || 0));
    const r = Math.max(0, Math.min(1, radiant || 0));

    this.skyMat.uniforms.uCyber.value = c;
    this.oceanMat.uniforms.uCyber.value = c;

    if (c > 0.005 || r > 0.005) {
      const a = this.activePalette;
      const cyberFog = new THREE.Color(0x07061a);
      const cyberCyan = new THREE.Color(0x00f5ff);
      const cyberMagenta = new THREE.Color(0xff2bd6);
      const cyberGlass = new THREE.Color(0x0b1026);
      const cyberCloud = new THREE.Color(0x1f1442);

      this.fog.color.copy(a.fog).lerp(cyberFog, c);
      this.oceanMat.uniforms.uFog.value.copy(this.fog.color);
      this.skyMat.uniforms.uFog.value.copy(this.fog.color);

      // Sea stacks, arches, cliffs, & spires dissolve into hollow translucent dark-glass ICE wireframes!
      this.rockMat.color.copy(a.rock).lerp(cyberGlass, c);
      this.rockAccentMat.color.copy(a.rockAccent).lerp(cyberGlass, c);
      const isTranslucent = c > 0.04;
      if (this.rockMat.transparent !== isTranslucent) {
        this.rockMat.transparent = isTranslucent;
        this.rockAccentMat.transparent = isTranslucent;
        this.rockMat.needsUpdate = true;
        this.rockAccentMat.needsUpdate = true;
      }
      this.rockMat.opacity = 1 - c * 0.78;
      this.rockAccentMat.opacity = 1 - c * 0.78;
      this.rockMat.depthWrite = c < 0.25;
      this.rockAccentMat.depthWrite = c < 0.25;

      // Crisp EdgesGeometry lines ignite into blazing electric cyan wireframes!
      this.edgeMat.color.copy(a.ink).lerp(cyberCyan, c);
      this.edgeMat.opacity = 0.82 + c * 0.18;

      // Gull outlines shift from charcoal ink -> radiant silver -> glowing neon cyan
      this.outlineMat.color.copy(a.ink).lerp(new THREE.Color(0x2a3548), r * 0.4).lerp(cyberCyan, c);

      // Gull plumage shifts ivory -> pure silver-white -> chrome vector construct with magenta wingtips!
      if (this.gullWhiteMat && this.gullTipMat) {
        this.gullWhiteMat.color.setHex(0xfaf8f2)
          .lerp(new THREE.Color(0xffffff), r * 0.8)
          .lerp(new THREE.Color(0xe6ffff), c);
        this.gullTipMat.color.setHex(0x222730)
          .lerp(new THREE.Color(0x6e8599), r * 0.35)
          .lerp(cyberMagenta, c);
      }

      // Thermals ignite magenta, wind streaks ignite electric cyan, foam collars glow cyan
      this.thermalLineMat.color.setHex(0xffffff).lerp(cyberMagenta, c);
      this.thermalLineMat.opacity = 0.34 + r * 0.14 + c * 0.48;
      this.windStreakMat.color.setHex(0xffffff).lerp(cyberCyan, c);
      this.windStreakMat.opacity = 0.28 + r * 0.14 + c * 0.5;
      this.foamRingMat.color.copy(a.seaFoam).lerp(cyberCyan, c);
      this.cloudMat.color.copy(a.cloud).lerp(new THREE.Color(0x9a4dff), c);
      this.cloudMat.wireframe = c > 0.35;
      if (this.cloudMat.transparent !== isTranslucent) {
        this.cloudMat.transparent = isTranslucent;
        this.cloudMat.needsUpdate = true;
      }
      this.cloudMat.opacity = 1 - c * 0.55;
    } else if (this.rockMat.transparent) {
      this.rockMat.transparent = false;
      this.rockAccentMat.transparent = false;
      this.rockMat.opacity = 1;
      this.rockAccentMat.opacity = 1;
      this.rockMat.depthWrite = true;
      this.rockAccentMat.depthWrite = true;
      this.rockMat.needsUpdate = true;
      this.rockAccentMat.needsUpdate = true;
      this.cloudMat.wireframe = false;
      this.cloudMat.transparent = false;
      this.cloudMat.opacity = 1;
      this.cloudMat.needsUpdate = true;
      this.thermalLineMat.color.setHex(0xffffff);
      this.thermalLineMat.opacity = 0.34;
      this.windStreakMat.color.setHex(0xffffff);
      this.windStreakMat.opacity = 0.28;
      if (this.gullWhiteMat && this.gullTipMat) {
        this.gullWhiteMat.color.setHex(0xfaf8f2);
        this.gullTipMat.color.setHex(0x222730);
      }
    }
  }

  _buildSkyDome() {
    const geo = new THREE.SphereGeometry(2000, 36, 22);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uZenith: { value: new THREE.Color(PALETTES[0].skyZenith) },
        uHorizon: { value: new THREE.Color(PALETTES[0].skyHorizon) },
        uFog: { value: new THREE.Color(PALETTES[0].fog) },
        uSunColor: { value: new THREE.Color(PALETTES[0].sunColor) },
        uSunHalo: { value: new THREE.Color(PALETTES[0].sunHalo) },
        uSunDir: { value: PALETTES[0].sunDir.clone() },
        uInk: { value: new THREE.Color(PALETTES[0].ink) },
        uCyber: { value: 0 }
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uZenith;
        uniform vec3 uHorizon;
        uniform vec3 uFog;
        uniform vec3 uSunColor;
        uniform vec3 uSunHalo;
        uniform vec3 uSunDir;
        uniform vec3 uInk;
        uniform float uCyber;
        varying vec3 vDir;

        float hash21(vec2 p) {
          p = fract(p * vec2(234.34, 435.345));
          p += dot(p, p + 34.23);
          return fract(p.x * p.y);
        }

        void main() {
          vec3 d = normalize(vDir);
          float h = clamp(d.y, 0.0, 1.0);
          // Subtle graphic cel sky gradient + seamless lower-hemisphere fog blend for high-altitude flight
          float band = smoothstep(0.0, 0.72, pow(h, 0.72));
          vec3 col = mix(uHorizon, uZenith, band);
          float lowerFog = smoothstep(0.025, -0.045, d.y);
          col = mix(col, uFog, lowerFog);

          // Graphic oversized sun/moon disc & flat outer halo (tsuba nod)
          float sunDot = dot(d, normalize(uSunDir));
          float halo = smoothstep(0.976, 0.978, sunDot);
          float disc = smoothstep(0.9922, 0.9935, sunDot);
          float rim = smoothstep(0.9912, 0.9922, sunDot) - disc;

          col = mix(col, uSunHalo, halo * 0.42);
          col = mix(col, uSunColor, disc);
          col = mix(col, uInk, rim * 0.3);

          // Full Neuromancer Cyberspace Sky Crossfade!
          if (uCyber > 0.005) {
            vec3 voidCol = mix(vec3(0.08, 0.03, 0.16), vec3(0.015, 0.02, 0.06), smoothstep(0.0, 0.55, h));
            voidCol = mix(voidCol, vec3(0.027, 0.024, 0.102), lowerFog);
            // Electric magenta-cyan horizon laser glow
            float hGlow = exp(-abs(d.y) * 14.0);
            voidCol += vec3(0.85, 0.12, 0.72) * hGlow * 0.55;
            voidCol += vec3(0.0, 0.95, 1.0) * smoothstep(0.018, 0.0, abs(d.y)) * 0.65;

            // Concentric glowing cyan & magenta geometric rings around the sun!
            float ring1 = smoothstep(0.0022, 0.0, abs(sunDot - 0.9925));
            float ring2 = smoothstep(0.0018, 0.0, abs(sunDot - 0.978));
            float ring3 = smoothstep(0.0015, 0.0, abs(sunDot - 0.958));
            voidCol += vec3(1.0, 0.2, 0.84) * (disc * 0.75 + ring1 * 0.95);
            voidCol += vec3(0.0, 0.96, 1.0) * (ring2 * 0.9 + ring3 * 0.55);

            // Subtle cyberspace data-stars in upper void
            vec2 starUv = floor(vec2(atan(d.z, d.x) * 42.0, d.y * 55.0));
            float star = step(0.992, hash21(starUv)) * smoothstep(0.12, 0.35, h);
            voidCol += vec3(0.55, 0.95, 1.0) * star * 0.8;

            col = mix(col, voidCol, uCyber);
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `
    });
    this.skyMesh = new THREE.Mesh(geo, this.skyMat);
    this.skyMesh.frustumCulled = false;
    this.scene.add(this.skyMesh);
  }

  _buildOcean() {
    // Circular radial polar ocean disc (radius 1550m, dense near bird -> seamless horizon at ANY altitude!)
    this.oceanRadius = 1550;
    const rings = 62;
    const sectors = 72;
    const verts = [0, 0, 0];
    const indices = [];

    for (let r = 1; r <= rings; r++) {
      const u = r / rings;
      // Non-linear radial spacing: crisp dense waves near the gull, wide infinite sweep toward horizon
      const rad = this.oceanRadius * Math.pow(u, 1.55);
      for (let s = 0; s < sectors; s++) {
        const ang = (s / sectors) * Math.PI * 2;
        verts.push(Math.cos(ang) * rad, 0, Math.sin(ang) * rad);
      }
    }

    // Center fan
    for (let s = 0; s < sectors; s++) {
      const next = (s + 1) % sectors;
      indices.push(0, 1 + next, 1 + s);
    }
    // Concentric quads
    for (let r = 1; r < rings; r++) {
      const rowA = 1 + (r - 1) * sectors;
      const rowB = 1 + r * sectors;
      for (let s = 0; s < sectors; s++) {
        const next = (s + 1) % sectors;
        const a0 = rowA + s;
        const a1 = rowA + next;
        const b0 = rowB + s;
        const b1 = rowB + next;
        indices.push(a0, a1, b0, a1, b1, b0);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setIndex(indices);

    this.oceanMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uDeep: { value: new THREE.Color(PALETTES[0].seaDeep) },
        uLit: { value: new THREE.Color(PALETTES[0].seaLit) },
        uFoam: { value: new THREE.Color(PALETTES[0].seaFoam) },
        uFog: { value: new THREE.Color(PALETTES[0].fog) },
        uSunDir: { value: PALETTES[0].sunDir.clone() },
        uSunColor: { value: new THREE.Color(PALETTES[0].sunColor) },
        uInk: { value: new THREE.Color(PALETTES[0].ink) },
        uFogDensity: { value: 0.00205 },
        uCyber: { value: 0 }
      },
      vertexShader: `
        uniform float uTime;
        uniform float uCyber;
        varying vec3 vWorldPos;
        varying float vWaveH;
        varying vec3 vNormal;

        float waveH(vec2 p, float t) {
          return sin(p.x * 0.032 + p.y * 0.018 + t * 0.85) * 1.15
               + sin(p.x * -0.021 + p.y * 0.041 + t * 1.15) * 0.65
               + sin((p.x + p.y) * 0.068 - t * 1.55) * 0.25;
        }

        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          // Smoothly flatten distant waves past 600m so the far horizon stays razor-clean
          float radialDist = length(position.xz);
          float distDamp = 1.0 - smoothstep(420.0, 1200.0, radialDist);
          float amp = mix(1.0, 0.24, uCyber) * distDamp;
          float h = waveH(wp.xz, uTime) * amp;
          wp.y = h;

          // Analytical partial derivatives for clean cel normals
          float eps = 0.6;
          float hx = waveH(wp.xz + vec2(eps, 0.0), uTime) * amp;
          float hz = waveH(wp.xz + vec2(0.0, eps), uTime) * amp;
          vec3 n = normalize(vec3(h - hx, eps, h - hz));

          vWorldPos = wp.xyz;
          vWaveH = h;
          vNormal = n;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uDeep;
        uniform vec3 uLit;
        uniform vec3 uFoam;
        uniform vec3 uFog;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uInk;
        uniform float uFogDensity;
        uniform float uTime;
        uniform float uCyber;

        varying vec3 vWorldPos;
        varying float vWaveH;
        varying vec3 vNormal;

        void main() {
          vec3 n = normalize(vNormal);
          vec3 sun = normalize(uSunDir);
          vec3 viewDir = normalize(cameraPosition - vWorldPos);

          // 2-step cel sea shading
          float ndl = dot(n, sun);
          float celLit = smoothstep(0.18, 0.23, ndl);
          vec3 col = mix(uDeep, uLit, celLit);

          // Crisp woodblock/ligne-claire wave contour lines
          float contourPhase = sin(vWorldPos.x * 0.065 + vWorldPos.z * 0.115 + uTime * 0.95 + vWaveH * 2.4);
          float inkLine = smoothstep(0.96, 0.988, contourPhase);
          col = mix(col, uInk, inkLine * 0.22);

          // Crisp thin whitecap foam streaks along swell crests
          float ripple = sin(vWorldPos.x * 0.24 - vWorldPos.z * 0.19 + uTime * 1.4) * 0.16;
          float crest = smoothstep(1.52, 1.62, vWaveH + ripple);
          col = mix(col, uFoam, crest * 0.88);

          // Crisp graphic sun glint strips on water
          vec3 halfV = normalize(sun + viewDir);
          float spec = pow(max(dot(n, halfV), 0.0), 72.0);
          float celSpec = smoothstep(0.55, 0.62, spec);
          col = mix(col, uSunColor, celSpec * 0.52);

          // Neuromancer Cyberspace Glowing Vector Grid Sea!
          if (uCyber > 0.005) {
            vec2 coord = vWorldPos.xz / 12.0;
            vec2 grid = abs(fract(coord - 0.5) - 0.5) / max(fwidth(coord), vec2(0.001));
            float line = 1.0 - min(min(grid.x, grid.y), 1.0);

            vec2 majorCoord = vWorldPos.xz / 60.0;
            vec2 majorGrid = abs(fract(majorCoord - 0.5) - 0.5) / max(fwidth(majorCoord), vec2(0.001));
            float majorLine = 1.0 - min(min(majorGrid.x, majorGrid.y), 1.0);

            // Scrolling neon pulse wave across the cyberspace matrix
            float scan = smoothstep(0.92, 1.0, sin(vWorldPos.z * 0.045 + uTime * 3.5));

            vec3 cyberSea = vec3(0.02, 0.03, 0.09);
            cyberSea += vec3(0.0, 0.92, 1.0) * line * 0.72;
            cyberSea += vec3(1.0, 0.18, 0.84) * majorLine * 0.92;
            cyberSea += vec3(0.45, 0.95, 1.0) * scan * line * 0.65;
            cyberSea += vec3(1.0, 0.2, 0.84) * celSpec * 0.4;

            col = mix(col, cyberSea, uCyber);
          }

          // Smooth circular radial horizon dissolve so NO edge or corner is EVER visible at high altitude!
          float dist = length(cameraPosition - vWorldPos);
          float horizDist = length(vWorldPos.xz - cameraPosition.xz);
          float expFog = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
          float radialFade = smoothstep(620.0, 1460.0, horizDist);
          float fogFactor = clamp(max(expFog, radialFade), 0.0, 1.0);
          col = mix(col, uFog, fogFactor);

          gl_FragColor = vec4(col, 1.0);
        }
      `
    });

    this.oceanMesh = new THREE.Mesh(geo, this.oceanMat);
    this.oceanMesh.frustumCulled = false;
    this.scene.add(this.oceanMesh);
  }

  _addInkOutline(mesh, padScale = 1.07) {
    const out = new THREE.Mesh(mesh.geometry, this.outlineMat);
    out.scale.setScalar(padScale);
    mesh.add(out);
    return out;
  }

  _buildGull() {
    this.gull = new THREE.Group();
    this.gull.rotation.order = 'YXZ';

    const whiteMat = new THREE.MeshToonMaterial({
      color: 0xfaf8f2,
      gradientMap: this.toonGrad,
      flatShading: true
    });
    const wingTipMat = new THREE.MeshToonMaterial({
      color: 0x222730,
      gradientMap: this.toonGrad,
      flatShading: true
    });
    this.gullWhiteMat = whiteMat;
    this.gullTipMat = wingTipMat;
    const beakMat = new THREE.MeshToonMaterial({
      color: 0xe6a23c,
      gradientMap: this.toonGrad,
      flatShading: true
    });

    // Streamlined double-tapered gull fuselage (broad chest at wing shoulders, sleek taper to tail & neck)
    const chestGeo = new THREE.OctahedronGeometry(0.42, 1);
    chestGeo.scale(0.84, 0.64, 2.35);
    const bodyMesh = new THREE.Mesh(chestGeo, whiteMat);
    bodyMesh.position.set(0, 0.0, -0.05);
    this._addInkOutline(bodyMesh, 1.08);
    this.gull.add(bodyMesh);

    // Chest / head smoothly merged forward
    const headGeo = new THREE.DodecahedronGeometry(0.24, 0);
    headGeo.scale(0.88, 0.84, 1.18);
    const headMesh = new THREE.Mesh(headGeo, whiteMat);
    headMesh.position.set(0, 0.08, -0.96);
    this._addInkOutline(headMesh, 1.1);
    this.gull.add(headMesh);

    // Golden-ochre beak
    const beakGeo = new THREE.ConeGeometry(0.072, 0.42, 4);
    beakGeo.rotateX(-Math.PI / 2);
    const beakMesh = new THREE.Mesh(beakGeo, beakMat);
    beakMesh.position.set(0, 0.05, -1.28);
    this._addInkOutline(beakMesh, 1.15);
    this.gull.add(beakMesh);

    // Articulated Tail Fan (spreads on flare)
    this.tailPivot = new THREE.Group();
    this.tailPivot.position.set(0, 0.02, 0.72);
    const tailGeo = new THREE.BoxGeometry(0.68, 0.055, 0.68);
    // Taper front of tail fan slightly
    const tPos = tailGeo.attributes.position;
    for (let i = 0; i < tPos.count; i++) {
      if (tPos.getZ(i) < 0) tPos.setX(i, tPos.getX(i) * 0.36);
    }
    tailGeo.computeVertexNormals();
    const tailMesh = new THREE.Mesh(tailGeo, whiteMat);
    tailMesh.position.set(0, 0, 0.32);
    this._addInkOutline(tailMesh, 1.08);
    this.tailPivot.add(tailMesh);
    this.gull.add(this.tailPivot);

    // Helper for two-segment articulated wing (inner arm + outer dark primary wingtip)
    const makeWing = (side) => {
      // side = -1 (left, -X) or +1 (right, +X); anchored slightly inside chest so zero shoulder gap
      const innerPivot = new THREE.Group();
      innerPivot.position.set(side * 0.14, 0.06, -0.2);

      const innerLen = 1.56;
      const innerGeo = new THREE.BoxGeometry(innerLen, 0.075, 0.68);
      const ip = innerGeo.attributes.position;
      for (let i = 0; i < ip.count; i++) {
        const x = ip.getX(i);
        const z = ip.getZ(i);
        const isTip = (side < 0 ? x < 0 : x > 0);
        if (isTip) {
          ip.setZ(i, z * 0.78 + 0.08); // gentle backward sweep
          ip.setY(i, ip.getY(i) * 0.72);
        }
      }
      innerGeo.computeVertexNormals();
      const innerMesh = new THREE.Mesh(innerGeo, whiteMat);
      innerMesh.position.set(side * innerLen * 0.5, 0, 0.02);
      this._addInkOutline(innerMesh, 1.06);
      innerPivot.add(innerMesh);

      // Outer primary wing (articulated wrist joint!)
      const outerPivot = new THREE.Group();
      outerPivot.position.set(side * innerLen, 0, 0.08);

      const outerLen = 1.38;
      const outerGeo = new THREE.BoxGeometry(outerLen, 0.055, 0.52);
      const op = outerGeo.attributes.position;
      for (let i = 0; i < op.count; i++) {
        const x = op.getX(i);
        const z = op.getZ(i);
        const isTip = (side < 0 ? x < 0 : x > 0);
        if (isTip) {
          op.setZ(i, z * 0.24 + 0.26); // sleek swept-back gull wingtip
          op.setY(i, op.getY(i) * 0.5);
        }
      }
      outerGeo.computeVertexNormals();
      const outerMesh = new THREE.Mesh(outerGeo, wingTipMat);
      outerMesh.position.set(side * outerLen * 0.5, 0, 0.04);
      this._addInkOutline(outerMesh, 1.08);
      outerPivot.add(outerMesh);

      // Exact tip marker for wingtip air-ribbons
      const tipMarker = new THREE.Object3D();
      tipMarker.position.set(side * outerLen, 0, 0.28);
      outerPivot.add(tipMarker);

      innerPivot.add(outerPivot);
      this.gull.add(innerPivot);

      return { innerPivot, outerPivot, tipMarker };
    };

    this.leftWingRig = makeWing(-1);
    this.rightWingRig = makeWing(1);

    this.scene.add(this.gull);
  }

  _buildRibbons() {
    this.ribbonL = new WingRibbon(42, 0.22, 0xffffff);
    this.ribbonR = new WingRibbon(42, 0.22, 0xffffff);
    this.scene.add(this.ribbonL.mesh);
    this.scene.add(this.ribbonR.mesh);
  }

  _buildWaterShadow() {
    // Crisp dark gull silhouette projected straight down onto ocean swells for height perception
    const shape = new THREE.Shape();
    shape.moveTo(0, 0.9);
    shape.lineTo(0.28, 0.22);
    shape.lineTo(2.8, -0.05);
    shape.lineTo(2.4, -0.45);
    shape.lineTo(0.25, -0.35);
    shape.lineTo(0.32, -1.05);
    shape.lineTo(-0.32, -1.05);
    shape.lineTo(-0.25, -0.35);
    shape.lineTo(-2.4, -0.45);
    shape.lineTo(-2.8, -0.05);
    shape.lineTo(-0.28, 0.22);
    shape.closePath();

    const geo = new THREE.ShapeGeometry(shape);
    geo.rotateX(-Math.PI / 2);
    this.shadowMat = new THREE.MeshBasicMaterial({
      color: 0x0b121c,
      transparent: true,
      opacity: 0.4,
      depthWrite: false
    });
    this.waterShadow = new THREE.Mesh(geo, this.shadowMat);
    this.waterShadow.frustumCulled = false;
    this.scene.add(this.waterShadow);
  }

  _buildPerchHalo() {
    // Subtle diegetic cel landing ring shown on the nearest summit/mast when you fly close
    const geo = new THREE.RingGeometry(0.85, 1.0, 20);
    geo.rotateX(-Math.PI / 2);
    this.perchHaloMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    this.perchHalo = new THREE.Mesh(geo, this.perchHaloMat);
    this.perchHalo.visible = false;
    this.perchHalo.frustumCulled = false;
    this.scene.add(this.perchHalo);
  }

  _buildWindStreaks() {
    // Subtle 3D cel wind dashes drifting in prevailing wind & rising inside updrafts
    const count = 64;
    this.windBox = 110;
    this.windHeight = 68;
    const geo = new THREE.BoxGeometry(0.06, 0.06, 1.0);
    this.windStreakMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.28,
      depthWrite: false
    });
    this.windMesh = new THREE.InstancedMesh(geo, this.windStreakMat, count);
    this.windMesh.frustumCulled = false;
    this.windParticles = [];
    this.windDummy = new THREE.Object3D();

    for (let i = 0; i < count; i++) {
      this.windParticles.push({
        x: (Math.random() - 0.5) * this.windBox,
        y: (Math.random() - 0.5) * this.windHeight,
        z: (Math.random() - 0.5) * this.windBox,
        len: 1.8 + Math.random() * 2.8,
        speedMul: 0.8 + Math.random() * 0.5
      });
    }
    this.scene.add(this.windMesh);
  }

  _buildElderRig() {
    // The Elder Gull: slightly larger, warm ivory & vermilion-gold primary feathers, long golden ribbon
    this.elderGroup = new THREE.Group();
    this.elderGroup.rotation.order = 'YXZ';
    this.elderGroup.scale.setScalar(1.22);

    const ivoryMat = new THREE.MeshToonMaterial({
      color: 0xfff8e8,
      gradientMap: this.toonGrad,
      flatShading: true
    });
    const goldTipMat = new THREE.MeshToonMaterial({
      color: 0xd96b2b,
      gradientMap: this.toonGrad,
      flatShading: true
    });
    const crestMat = new THREE.MeshToonMaterial({
      color: 0xf4bd4f,
      gradientMap: this.toonGrad,
      flatShading: true
    });

    const bodyGeo = new THREE.OctahedronGeometry(0.42, 1);
    bodyGeo.scale(0.82, 0.62, 2.45);
    const body = new THREE.Mesh(bodyGeo, ivoryMat);
    this._addInkOutline(body, 1.08);
    this.elderGroup.add(body);

    const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), ivoryMat);
    head.position.set(0, 0.08, -0.98);
    this._addInkOutline(head, 1.1);
    this.elderGroup.add(head);

    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.45, 4).rotateX(-Math.PI / 2), crestMat);
    beak.position.set(0, 0.05, -1.32);
    this._addInkOutline(beak, 1.14);
    this.elderGroup.add(beak);

    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.05, 0.72), goldTipMat);
    tail.position.set(0, 0.02, 1.02);
    this._addInkOutline(tail, 1.08);
    this.elderGroup.add(tail);

    const makeElderWing = (side) => {
      const innerPivot = new THREE.Group();
      innerPivot.position.set(side * 0.14, 0.06, -0.2);
      const inner = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.07, 0.66), ivoryMat);
      inner.position.set(side * 0.81, 0, 0.04);
      this._addInkOutline(inner, 1.06);
      innerPivot.add(inner);

      const outerPivot = new THREE.Group();
      outerPivot.position.set(side * 1.62, 0, 0.1);
      const outer = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.055, 0.48), goldTipMat);
      outer.position.set(side * 0.76, 0, 0.12);
      this._addInkOutline(outer, 1.08);
      outerPivot.add(outer);

      const tip = new THREE.Object3D();
      tip.position.set(side * 1.52, 0, 0.28);
      outerPivot.add(tip);

      innerPivot.add(outerPivot);
      this.elderGroup.add(innerPivot);
      return { innerPivot, outerPivot, tip };
    };

    this.elderWingL = makeElderWing(-1);
    this.elderWingR = makeElderWing(1);
    this.elderTailMarker = new THREE.Object3D();
    this.elderTailMarker.position.set(0, 0.02, 1.35);
    this.elderGroup.add(this.elderTailMarker);

    this.scene.add(this.elderGroup);

    // Long unmistakable golden slipstream ribbon streaming across the horizon
    this.elderMainRibbon = new WingRibbon(78, 0.75, 0xf2b94b);
    this.elderRibbonL = new WingRibbon(44, 0.2, 0xffe49e);
    this.elderRibbonR = new WingRibbon(44, 0.2, 0xffe49e);
    this.scene.add(this.elderMainRibbon.mesh);
    this.scene.add(this.elderRibbonL.mesh);
    this.scene.add(this.elderRibbonR.mesh);
  }

  _buildSprayPool() {
    const count = 90;
    const geo = new THREE.OctahedronGeometry(0.24, 0);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 });
    this.sprayMesh = new THREE.InstancedMesh(geo, mat, count);
    this.sprayMesh.frustumCulled = false;
    this.sprayPool = [];
    const dummy = new THREE.Object3D();
    dummy.scale.setScalar(0);
    dummy.updateMatrix();
    for (let i = 0; i < count; i++) {
      this.sprayMesh.setMatrixAt(i, dummy.matrix);
      this.sprayPool.push({
        active: false,
        x: 0, y: 0, z: 0,
        vx: 0, vy: 0, vz: 0,
        life: 0, maxLife: 0.7, scale: 1
      });
    }
    this.sprayCursor = 0;
    this.sprayDummy = dummy;
    this.scene.add(this.sprayMesh);
  }

  spawnSpray(x, y, z, vx, vy, vz, scale = 1, maxLife = 0.75) {
    const p = this.sprayPool[this.sprayCursor];
    this.sprayCursor = (this.sprayCursor + 1) % this.sprayPool.length;
    p.active = true;
    p.x = x; p.y = y; p.z = z;
    p.vx = vx; p.vy = vy; p.vz = vz;
    p.life = maxLife;
    p.maxLife = maxLife;
    p.scale = scale;
  }

  spawnSplashBurst(x, y, z) {
    for (let i = 0; i < 24; i++) {
      const ang = (i / 24) * Math.PI * 2 + Math.random() * 0.3;
      const spd = 4 + Math.random() * 7;
      this.spawnSpray(
        x + Math.cos(ang) * 0.6,
        y + 0.3,
        z + Math.sin(ang) * 0.6,
        Math.cos(ang) * spd,
        3.5 + Math.random() * 5.5,
        Math.sin(ang) * spd,
        1.1 + Math.random() * 1.1,
        0.85 + Math.random() * 0.4
      );
    }
  }

  _buildCloudDeck() {
    this.clouds = [];
    this.cloudSpan = 960;
    const puffGeo = new THREE.IcosahedronGeometry(1, 1);
    // Flatten puff slightly for graphic Moebius cloud silhouette
    puffGeo.scale(1.65, 0.58, 1.35);

    for (let i = 0; i < 34; i++) {
      const cluster = new THREE.Group();
      const puffs = 2 + (i % 3);
      for (let j = 0; j < puffs; j++) {
        const m = new THREE.Mesh(puffGeo, this.cloudMat);
        const s = 12 + hash2D(i, j, 11) * 18;
        m.scale.set(s, s * (0.7 + hash2D(i, j, 12) * 0.35), s * 0.85);
        m.position.set(
          (j - (puffs - 1) * 0.5) * 18,
          (hash2D(i, j, 13) - 0.5) * 4,
          (hash2D(i, j, 14) - 0.5) * 12
        );
        cluster.add(m);
      }
      const bx = (hash2D(i, 1, 21) - 0.5) * this.cloudSpan;
      const bz = (hash2D(i, 2, 22) - 0.5) * this.cloudSpan;
      const by = 96 + hash2D(i, 3, 23) * 20;
      cluster.position.set(bx, by, bz);
      this.scene.add(cluster);
      this.clouds.push({ mesh: cluster, bx, by, bz, drift: 1.4 + hash2D(i, 4, 24) * 1.8 });
    }
  }

  _buildFlock() {
    this.flock = [];
    const whiteMat = new THREE.MeshToonMaterial({
      color: 0xfaf8f2,
      gradientMap: this.toonGrad,
      flatShading: true
    });
    const wingGeo = new THREE.BoxGeometry(1.45, 0.05, 0.42);
    const bodyGeo = new THREE.ConeGeometry(0.2, 1.2, 5);
    bodyGeo.rotateX(-Math.PI / 2);

    const offsets = [
      { side: -1, back: 7.5, out: 6.5, up: 1.4 },
      { side: 1, back: 8.5, out: 7.0, up: 0.9 },
      { side: -1, back: 14.0, out: 12.2, up: 2.6 },
      { side: 1, back: 15.0, out: 12.8, up: 2.0 },
      { side: -1, back: 20.5, out: 18.0, up: 3.5 }
    ];

    for (let i = 0; i < offsets.length; i++) {
      const g = new THREE.Group();
      g.rotation.order = 'YXZ';
      const b = new THREE.Mesh(bodyGeo, whiteMat);
      this._addInkOutline(b, 1.12);
      g.add(b);

      const wL = new THREE.Group();
      const wmL = new THREE.Mesh(wingGeo, whiteMat);
      wmL.position.set(-0.72, 0, 0);
      this._addInkOutline(wmL, 1.09);
      wL.add(wmL);
      g.add(wL);

      const wR = new THREE.Group();
      const wmR = new THREE.Mesh(wingGeo, whiteMat);
      wmR.position.set(0.72, 0, 0);
      this._addInkOutline(wmR, 1.09);
      wR.add(wmR);
      g.add(wR);

      g.visible = false;
      this.scene.add(g);
      this.flock.push({
        group: g,
        wL,
        wR,
        offset: offsets[i],
        presence: 0,
        phase: i * 1.37,
        pos: new THREE.Vector3(0, 40, 80)
      });
    }
  }

  // --- Chunked Procedural Archipelago ---
  _addRockEdges(mesh) {
    const edges = new THREE.EdgesGeometry(mesh.geometry, 26);
    const lines = new THREE.LineSegments(edges, this.edgeMat);
    mesh.add(lines);
  }

  _createSeaStack(group, x, z, rBottom, rTop, height, seed, chunkData) {
    const radialSegs = 6 + Math.floor(seed * 3);
    const geo = new THREE.CylinderGeometry(rTop, rBottom, height, radialSegs, 3);
    // Faceted organic rock crags
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const ang = Math.atan2(vz, vx);
      const jitter = 1 + Math.sin(ang * 3 + seed * 17 + vy * 0.08) * 0.14
                       + Math.cos(ang * 5 - seed * 23) * 0.08;
      pos.setX(i, vx * jitter);
      pos.setZ(i, vz * jitter);
    }
    geo.computeVertexNormals();

    const mesh = new THREE.Mesh(geo, seed > 0.55 ? this.rockAccentMat : this.rockMat);
    mesh.position.set(x, height * 0.5 - 3, z);
    this._addRockEdges(mesh);
    group.add(mesh);

    // Crisp white surf foam collar around rock base
    const collarGeo = new THREE.RingGeometry(rBottom * 0.96, rBottom * 1.24, radialSegs + 4);
    collarGeo.rotateX(-Math.PI / 2);
    const collar = new THREE.Mesh(collarGeo, this.foamRingMat);
    collar.position.set(x, 0.45, z);
    group.add(collar);

    chunkData.obstacles.push({
      x,
      z,
      bottomY: -4,
      topY: height - 3,
      rBottom: rBottom * 1.06,
      rTop: rTop * 1.06
    });

    // Windward ridge lift envelope alongside taller sea stacks + summit perch
    if (height > 24) {
      chunkData.updrafts.push({
        x: x + rBottom * 0.75,
        z: z + rBottom * 0.45,
        radius: rBottom + 18,
        bottomY: 2,
        topY: height + 26,
        strength: 6.5
      });
      chunkData.perches.push({
        id: `stack_${Math.round(x)}_${Math.round(z)}`,
        x,
        y: height - 2.6,
        z,
        radius: Math.max(2.5, rTop * 0.85),
        label: 'sea stack'
      });
    }
  }

  _createSeaArch(group, x, z, yaw, halfSpan, height, id, chunkData) {
    const archGroup = new THREE.Group();
    archGroup.position.set(x, 0, z);
    archGroup.rotation.y = yaw;

    const pierR = 7.5;
    const pierGeo = new THREE.CylinderGeometry(pierR * 0.72, pierR * 1.15, height, 6, 2);
    const pierL = new THREE.Mesh(pierGeo, this.rockMat);
    pierL.position.set(-halfSpan - pierR * 0.55, height * 0.5 - 3, 0);
    this._addRockEdges(pierL);
    archGroup.add(pierL);

    const pierRMesh = new THREE.Mesh(pierGeo, this.rockMat);
    pierRMesh.position.set(halfSpan + pierR * 0.55, height * 0.5 - 3, 0);
    this._addRockEdges(pierRMesh);
    archGroup.add(pierRMesh);

    // Carved stone bridge lintel overhead
    const spanW = (halfSpan + pierR * 0.85) * 2;
    const beamH = 7.5;
    const beamGeo = new THREE.BoxGeometry(spanW, beamH, 10.5, 4, 2, 2);
    const bp = beamGeo.attributes.position;
    for (let i = 0; i < bp.count; i++) {
      const bx = bp.getX(i);
      const by = bp.getY(i);
      // Natural arch curve underneath
      const normX = bx / (spanW * 0.5);
      const archLift = (1 - normX * normX) * 4.5;
      bp.setY(i, by + archLift);
    }
    beamGeo.computeVertexNormals();
    const beam = new THREE.Mesh(beamGeo, this.rockAccentMat);
    beam.position.set(0, height - 3.5, 0);
    this._addRockEdges(beam);
    archGroup.add(beam);

    // Surf collars under both piers
    const cGeo = new THREE.RingGeometry(pierR * 1.0, pierR * 1.38, 10);
    cGeo.rotateX(-Math.PI / 2);
    const cL = new THREE.Mesh(cGeo, this.foamRingMat);
    cL.position.set(-halfSpan - pierR * 0.55, 0.45, 0);
    const cR = new THREE.Mesh(cGeo, this.foamRingMat);
    cR.position.set(halfSpan + pierR * 0.55, 0.45, 0);
    archGroup.add(cL, cR);

    group.add(archGroup);

    // Register world-space pier obstacles & threading portal
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const tx = cosY;
    const tz = -sinY;
    const nx = sinY;
    const nz = cosY;
    const offset = halfSpan + pierR * 0.55;

    chunkData.obstacles.push(
      {
        x: x - tx * offset,
        z: z - tz * offset,
        bottomY: -4,
        topY: height + 3,
        rBottom: pierR * 1.1,
        rTop: pierR * 0.82
      },
      {
        x: x + tx * offset,
        z: z + tz * offset,
        bottomY: -4,
        topY: height + 3,
        rBottom: pierR * 1.1,
        rTop: pierR * 0.82
      }
    );

    chunkData.arches.push({
      id,
      x,
      z,
      centerY: (height - 4) * 0.5,
      halfSpan: halfSpan - 1.2,
      halfHeight: (height - 6) * 0.46,
      nx,
      nz,
      tx,
      tz
    });
    // Perchable top crown of every stone sea arch!
    chunkData.perches.push({
      id: `arch_top_${id}`,
      x,
      y: height + 5.0,
      z,
      radius: 4.5,
      label: 'sea arch'
    });
  }

  _createThermalColumn(group, x, z, radius, topY, chunkData) {
    // Delicate rising cel wind-ribbon spirals (subtle diegetic cue for thermals)
    const thermalGroup = new THREE.Group();
    thermalGroup.position.set(x, 0, z);

    for (let s = 0; s < 3; s++) {
      const pts = [];
      const baseAngle = (s / 3) * Math.PI * 2;
      const segs = 28;
      for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        const ang = baseAngle + u * Math.PI * 2.2;
        const r = radius * (0.35 + 0.3 * Math.sin(u * Math.PI));
        pts.push(new THREE.Vector3(Math.cos(ang) * r, 4 + u * (topY - 6), Math.sin(ang) * r));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const tube = new THREE.TubeGeometry(curve, 44, 0.11, 3, false);
      const mesh = new THREE.Mesh(tube, this.thermalLineMat);
      thermalGroup.add(mesh);
    }

    group.add(thermalGroup);
    chunkData.thermals.push(thermalGroup);
    chunkData.updrafts.push({
      x,
      z,
      radius: radius * 1.2,
      bottomY: 1,
      topY,
      strength: 14.5
    });
  }

  _createLighthouse(group, x, z, baseH, chunkData) {
    // Minimalist Moebius red-and-white coastal lighthouse atop a rock headland
    this._createSeaStack(group, x, z, 17, 11, baseH, 0.4, chunkData);

    const towerMat = new THREE.MeshToonMaterial({
      color: 0xfaf7f0,
      gradientMap: this.toonGrad,
      flatShading: true
    });
    const bandMat = new THREE.MeshToonMaterial({
      color: 0xc94a3a,
      gradientMap: this.toonGrad,
      flatShading: true
    });

    const lh = new THREE.Group();
    lh.position.set(x, baseH - 3.5, z);

    const t1 = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 3.0, 14, 8), towerMat);
    t1.position.y = 7;
    this._addRockEdges(t1);
    lh.add(t1);

    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(2.38, 2.66, 4.2, 8), bandMat);
    stripe.position.y = 7.5;
    lh.add(stripe);

    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.85, 2.8, 8), new THREE.MeshBasicMaterial({ color: 0xffe49c }));
    lantern.position.y = 15.2;
    this._addRockEdges(lantern);
    lh.add(lantern);

    const cap = new THREE.Mesh(new THREE.ConeGeometry(2.3, 2.4, 8), bandMat);
    cap.position.y = 17.8;
    this._addRockEdges(cap);
    lh.add(cap);

    group.add(lh);

    // Perchable lighthouse lantern finial!
    chunkData.perches.push({
      id: `lh_${Math.round(x)}_${Math.round(z)}`,
      x,
      y: baseH - 3.5 + 19.35,
      z,
      radius: 2.6,
      label: 'lighthouse'
    });
  }

  _createBellBuoy(group, x, z, id, chunkData) {
    // Weathered iron & vermilion floating sea bell buoy (graze close to ring!)
    const buoy = new THREE.Group();
    buoy.position.set(x, 0.5, z);

    const redMat = new THREE.MeshToonMaterial({ color: 0xc24334, gradientMap: this.toonGrad, flatShading: true });
    const ironMat = new THREE.MeshToonMaterial({ color: 0x2c333d, gradientMap: this.toonGrad, flatShading: true });
    const brassMat = new THREE.MeshToonMaterial({ color: 0xe6b44c, gradientMap: this.toonGrad, flatShading: true });

    const base = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.8, 1.9, 8), redMat);
    base.position.y = 0.6;
    this._addRockEdges(base);
    buoy.add(base);

    // 4-leg iron bell tower frame
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.2, 5.4, 0.2), ironMat);
      leg.position.set(Math.cos(a) * 1.15, 3.9, Math.sin(a) * 1.15);
      leg.rotation.z = Math.cos(a) * 0.16;
      leg.rotation.x = -Math.sin(a) * 0.16;
      buoy.add(leg);
    }

    const crown = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 0.5, 8), redMat);
    crown.position.y = 6.5;
    this._addRockEdges(crown);
    buoy.add(crown);

    // Hanging brass sea bell inside lattice
    const bellMesh = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1.4, 8), brassMat);
    bellMesh.position.y = 4.6;
    this._addRockEdges(bellMesh);
    buoy.add(bellMesh);

    const collar = new THREE.Mesh(new THREE.RingGeometry(2.9, 4.1, 12).rotateX(-Math.PI / 2), this.foamRingMat);
    collar.position.y = 0.12;
    buoy.add(collar);

    // Expanding acoustic ring shown when grazed!
    const pulseMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const pulseRing = new THREE.Mesh(new THREE.RingGeometry(3.2, 4.2, 18).rotateX(-Math.PI / 2), pulseMat);
    pulseRing.position.y = 0.55;
    buoy.add(pulseRing);

    group.add(buoy);
    const record = {
      id,
      x,
      z,
      mesh: buoy,
      bellMesh,
      pulseRing,
      pulseMat,
      ringTimer: 0,
      phase: x * 0.13 + z * 0.09
    };
    chunkData.bells.push(record);
    chunkData.perches.push({
      id: `perch_${id}`,
      x,
      y: 7.2,
      z,
      radius: 2.0,
      label: 'bell buoy',
      getPos: (t) => ({
        x,
        y: getWaveHeight(x, z, t) + 7.25,
        z
      })
    });
  }

  _createArchStreamers(group, x, y, z, yaw, halfSpan, id, chunkData) {
    // Festive weathered cloth pennants draped across an arch opening (ruffle wildly when grazed!)
    const holder = new THREE.Group();
    holder.position.set(x, y, z);
    holder.rotation.y = yaw;

    const colors = [0xe8b24c, 0xc94a3a, 0xfaf6ec, 0x3b6e82];
    const flags = [];
    const flagGeo = new THREE.ConeGeometry(0.68, 1.65, 3);
    flagGeo.rotateX(Math.PI);

    const count = 9;
    for (let i = 0; i < count; i++) {
      const u = (i + 1) / (count + 1); // 0..1 across span
      const lx = (u - 0.5) * halfSpan * 1.92;
      const sag = -Math.sin(u * Math.PI) * 3.2;
      const mat = new THREE.MeshToonMaterial({
        color: colors[i % colors.length],
        gradientMap: this.toonGrad,
        flatShading: true
      });
      const flag = new THREE.Mesh(flagGeo, mat);
      flag.position.set(lx, sag - 0.7, 0);
      holder.add(flag);
      flags.push({ mesh: flag, phase: i * 0.7 });
    }

    // Thin catenary rope
    const ropePts = [];
    for (let i = 0; i <= 10; i++) {
      const u = i / 10;
      ropePts.push(new THREE.Vector3((u - 0.5) * halfSpan * 2.05, -Math.sin(u * Math.PI) * 3.2, 0));
    }
    const ropeGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ropePts), 14, 0.08, 3, false);
    holder.add(new THREE.Mesh(ropeGeo, this.outlineMat));

    group.add(holder);
    chunkData.streamers.push({
      id,
      x,
      y: y - 2.2,
      z,
      radius: halfSpan + 1.5,
      flags,
      ruffle: 0
    });
  }

  _createShipwreck(group, x, z, yaw, chunkData) {
    // Rust Reef biome: tilted cel/ink freighter hull + broken perchable mast jutting from white surf!
    const wreck = new THREE.Group();
    wreck.position.set(x, 0, z);
    wreck.rotation.y = yaw;

    const rustMat = new THREE.MeshToonMaterial({ color: 0x8f4634, gradientMap: this.toonGrad, flatShading: true });
    const hullDarkMat = new THREE.MeshToonMaterial({ color: 0x383d46, gradientMap: this.toonGrad, flatShading: true });
    const deckMat = new THREE.MeshToonMaterial({ color: 0xc9bfa8, gradientMap: this.toonGrad, flatShading: true });

    // Listing broken hull tilted into the sea
    const hullPivot = new THREE.Group();
    hullPivot.rotation.set(0.24, 0, 0.28);

    const hull = new THREE.Mesh(new THREE.BoxGeometry(11.5, 9.5, 36), rustMat);
    hull.position.set(0, 2.2, 0);
    this._addRockEdges(hull);
    hullPivot.add(hull);

    const bridge = new THREE.Mesh(new THREE.BoxGeometry(8.5, 7.5, 9.2), deckMat);
    bridge.position.set(0, 9.8, 7.5);
    this._addRockEdges(bridge);
    hullPivot.add(bridge);

    const funnel = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.8, 6.2, 7), hullDarkMat);
    funnel.position.set(0, 15.2, 8.2);
    this._addRockEdges(funnel);
    hullPivot.add(funnel);

    // Tall broken crane mast (tricky perch!)
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.55, 22, 6), hullDarkMat);
    mast.position.set(0, 14.5, -8.5);
    this._addRockEdges(mast);
    hullPivot.add(mast);

    const mastTip = new THREE.Object3D();
    mastTip.position.set(0, 25.8, -8.5);
    hullPivot.add(mastTip);

    wreck.add(hullPivot);

    // Wide churning reef foam ring
    const foam = new THREE.Mesh(new THREE.RingGeometry(15, 21, 14).rotateX(-Math.PI / 2), this.foamRingMat);
    foam.position.y = 0.35;
    wreck.add(foam);

    group.add(wreck);
    wreck.updateMatrixWorld(true);
    const tipWorld = new THREE.Vector3();
    mastTip.getWorldPosition(tipWorld);

    chunkData.obstacles.push({
      x,
      z,
      bottomY: -4,
      topY: 16,
      rBottom: 15,
      rTop: 10
    });
    chunkData.perches.push({
      id: `wreck_mast_${Math.round(x)}_${Math.round(z)}`,
      x: tipWorld.x,
      y: tipWorld.y,
      z: tipWorld.z,
      radius: 2.5,
      label: 'shipwreck mast'
    });
  }

  _createCloudSpire(group, x, z, chunkData) {
    // Macro landmark visible from >1km away: a 152m monumental cel stone needle piercing ABOVE the cloud deck!
    const height = 154;
    const rBottom = 30;
    const rTop = 7.5;
    const geo = new THREE.CylinderGeometry(rTop, rBottom, height, 7, 7);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const ang = Math.atan2(vz, vx);
      const stepShelf = 1 + Math.sin(vy * 0.09) * 0.08 + Math.cos(ang * 3 + vy * 0.05) * 0.12;
      pos.setX(i, vx * stepShelf);
      pos.setZ(i, vz * stepShelf);
    }
    geo.computeVertexNormals();

    const spire = new THREE.Mesh(geo, this.rockMat);
    spire.position.set(x, height * 0.5 - 4, z);
    this._addRockEdges(spire);
    group.add(spire);

    // Dramatic wide surf collar
    const collar = new THREE.Mesh(new THREE.RingGeometry(rBottom * 0.96, rBottom * 1.35, 14).rotateX(-Math.PI / 2), this.foamRingMat);
    collar.position.set(x, 0.5, z);
    group.add(collar);

    // Massive spiral wind updraft wrapping the Cloud Spire so you can climb all the way above the clouds!
    this._createThermalColumn(group, x, z, 42, height + 24, chunkData);

    // Serene crown flock of 6 gulls wheeling peacefully around the summit above the clouds!
    const crownPivot = new THREE.Group();
    crownPivot.position.set(x, height + 2, z);
    const gullMat = new THREE.MeshBasicMaterial({ color: 0xfaf8f2 });
    const miniGeo = new THREE.BoxGeometry(2.1, 0.08, 0.48);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const g = new THREE.Mesh(miniGeo, gullMat);
      g.position.set(Math.cos(a) * (18 + (i % 2) * 6), (i % 3) * 3.5, Math.sin(a) * (18 + (i % 2) * 6));
      g.rotation.y = -a;
      crownPivot.add(g);
    }
    group.add(crownPivot);
    chunkData.thermals.push(crownPivot); // reuses gentle rotation update!

    chunkData.obstacles.push({
      x,
      z,
      bottomY: -4,
      topY: height - 4,
      rBottom: rBottom * 1.05,
      rTop: rTop * 1.05
    });
    chunkData.perches.push({
      id: 'cloud_spire_summit',
      x,
      y: height - 3.4,
      z,
      radius: rTop + 1.5,
      isCloudSpire: true,
      label: 'Cloud Spire'
    });
  }

  getBiomeAt(x, z) {
    const cx = Math.round(x / this.chunkSize);
    const cz = Math.round(z / this.chunkSize);
    return this._getBiome(cx, cz);
  }

  _getBiome(cx, cz) {
    if (cx === 0 && cz === 0) return 'shoals';
    if (cx === -1 && cz === -2) return 'cloud_spire';
    // Smooth macro-regions using low-frequency chunk coordinates (2x2+ chunk blocks)
    const rx = Math.floor(cx / 2);
    const rz = Math.floor(cz / 2);
    const v = hash2D(rx, rz, 77);
    if (v < 0.28) return 'cathedral';
    if (v < 0.52) return 'rust_reef';
    if (v < 0.72) return 'whale_sea';
    return 'shoals';
  }

  _createCliffRidge(group, x, z, halfLen, height, chunkData) {
    // Elongated headland cliff aligned crosswise to coastal WIND so windward face lifts strongly!
    const windwardNx = -WIND.dirX; // faces INTO oncoming wind
    const windwardNz = -WIND.dirZ;
    const tx = -windwardNz;
    const tz = windwardNx;
    const yaw = Math.atan2(tx, tz);
    const halfThick = 11;

    const geo = new THREE.BoxGeometry(halfThick * 2, height, halfLen * 2, 3, 4, 6);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const topFrac = (vy + height * 0.5) / height;
      const taper = 1 - topFrac * 0.36;
      const endFrac = Math.abs(vz) / halfLen;
      const crag = 1 + Math.sin(vz * 0.09 + vy * 0.11) * 0.14;
      pos.setX(i, vx * taper * crag);
      pos.setY(i, vy - endFrac * endFrac * height * 0.22);
    }
    geo.computeVertexNormals();

    const mesh = new THREE.Mesh(geo, this.rockMat);
    mesh.position.set(x, height * 0.5 - 3, z);
    mesh.rotation.y = yaw;
    this._addRockEdges(mesh);
    group.add(mesh);

    // Subtle rising white wind-wisps hugging the windward cliff face so you can read ridge lift
    const wispGroup = new THREE.Group();
    for (let s = -1; s <= 1; s++) {
      const pts = [];
      for (let i = 0; i <= 10; i++) {
        const u = i / 10;
        const along = s * halfLen * 0.45 + Math.sin(u * 4 + s) * 3;
        const out = halfThick + 6 + (1 - u) * 7;
        pts.push(new THREE.Vector3(
          x + tx * along + windwardNx * out,
          4 + u * (height + 16),
          z + tz * along + windwardNz * out
        ));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const tube = new THREE.TubeGeometry(curve, 18, 0.09, 3, false);
      wispGroup.add(new THREE.Mesh(tube, this.thermalLineMat));
    }
    group.add(wispGroup);

    chunkData.ridges.push({
      x,
      z,
      topY: height - 3,
      halfLen,
      halfThick,
      nx: windwardNx,
      nz: windwardNz,
      tx,
      tz
    });
  }

  _createFishingBoat(group, x, z, yaw, chunkData) {
    // Chapter 1 JLS coastal trawler bobbing on swells with circling white gulls overhead
    const boatGroup = new THREE.Group();
    boatGroup.position.set(x, 0.5, z);
    boatGroup.rotation.y = yaw;

    const hullMat = new THREE.MeshToonMaterial({ color: 0x6b3e2e, gradientMap: this.toonGrad, flatShading: true });
    const cabinMat = new THREE.MeshToonMaterial({ color: 0xf4efe4, gradientMap: this.toonGrad, flatShading: true });
    const gullMat = new THREE.MeshBasicMaterial({ color: 0xfaf8f2 });

    const hull = new THREE.Mesh(new THREE.BoxGeometry(5.6, 2.2, 14.5), hullMat);
    hull.position.y = 0.6;
    this._addRockEdges(hull);
    boatGroup.add(hull);

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(3.8, 3.0, 4.4), cabinMat);
    cabin.position.set(0, 2.9, -1.8);
    this._addRockEdges(cabin);
    boatGroup.add(cabin);

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 8.5, 5), this.outlineMat);
    mast.position.set(0, 5.4, 2.4);
    boatGroup.add(mast);

    const wake = new THREE.Mesh(new THREE.RingGeometry(7.2, 9.0, 12).rotateX(-Math.PI / 2), this.foamRingMat);
    wake.position.y = 0.1;
    boatGroup.add(wake);

    // 3 distant coastal gulls wheeling lazily over the trawler
    const gullsPivot = new THREE.Group();
    gullsPivot.position.y = 14;
    const miniGeo = new THREE.BoxGeometry(1.9, 0.08, 0.45);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const g = new THREE.Mesh(miniGeo, gullMat);
      g.position.set(Math.cos(a) * (10 + i * 3), i * 2.5, Math.sin(a) * (10 + i * 3));
      g.rotation.y = -a;
      gullsPivot.add(g);
    }
    boatGroup.add(gullsPivot);

    group.add(boatGroup);
    chunkData.boats.push({ mesh: boatGroup, gulls: gullsPivot, x, z, phase: x * 0.07 });
    chunkData.obstacles.push({
      x,
      z,
      bottomY: -2,
      topY: 9.2,
      rBottom: 7.5,
      rTop: 5.5
    });
    // Perchable rocking trawler mast!
    chunkData.perches.push({
      id: `boat_mast_${Math.round(x)}_${Math.round(z)}`,
      x,
      y: 10.6,
      z,
      radius: 2.2,
      label: 'trawler mast',
      getPos: (t) => {
        const wy = getWaveHeight(x, z, t);
        const mx = Math.sin(yaw) * 2.4;
        const mz = Math.cos(yaw) * 2.4;
        return { x: x + mx, y: wy + 10.4, z: z + mz };
      }
    });
  }

  _createSeaCave(group, x, z, yaw, id, chunkData) {
    // Vaulted coastal headland sea cave with an open sunlit central skylight oculus & rising thermal!
    const cave = new THREE.Group();
    cave.position.set(x, 0, z);
    cave.rotation.y = yaw;

    const wallOffsetX = 16.5;
    const wallH = 29;
    const wallLen = 58;

    const makeWall = (side) => {
      const geo = new THREE.BoxGeometry(11.5, wallH, wallLen, 2, 3, 5);
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const vx = p.getX(i);
        const vy = p.getY(i);
        const vz = p.getZ(i);
        const topF = (vy + wallH * 0.5) / wallH;
        const endF = Math.abs(vz) / (wallLen * 0.5);
        const crag = 1 + Math.sin(vz * 0.14 + vy * 0.18 + side) * 0.13;
        // Gently lean upper wall inward to form a natural sea-cave vault
        const inward = -side * topF * 2.4;
        p.setX(i, vx * (1 - topF * 0.25) * crag + inward);
        p.setY(i, vy - endF * endF * 3.8);
      }
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, this.rockMat);
      mesh.position.set(side * wallOffsetX, wallH * 0.5 - 3, 0);
      this._addRockEdges(mesh);
      cave.add(mesh);

      // Surf collar along base of each headland cliff
      const cGeo = new THREE.RingGeometry(6.5, 9.8, 10);
      cGeo.rotateX(-Math.PI / 2);
      const cFront = new THREE.Mesh(cGeo, this.foamRingMat);
      cFront.position.set(side * wallOffsetX, 0.45, -18);
      const cBack = new THREE.Mesh(cGeo, this.foamRingMat);
      cBack.position.set(side * wallOffsetX, 0.45, 18);
      cave.add(cFront, cBack);
    };
    makeWall(-1);
    makeWall(1);

    // Front & back arched rock vaults leaving a dramatic ~18m open skylight oculus in the center!
    const roofGeo = new THREE.BoxGeometry(40, 8.2, 20, 4, 2, 2);
    const rp = roofGeo.attributes.position;
    for (let i = 0; i < rp.count; i++) {
      const rx = rp.getX(i);
      const ry = rp.getY(i);
      const nx = rx / 20;
      const archCurve = (1 - nx * nx) * 5.2;
      rp.setY(i, ry + archCurve);
    }
    roofGeo.computeVertexNormals();
    const roofFront = new THREE.Mesh(roofGeo, this.rockAccentMat);
    roofFront.position.set(0, wallH - 4.8, -19);
    this._addRockEdges(roofFront);
    const roofBack = new THREE.Mesh(roofGeo, this.rockAccentMat);
    roofBack.position.set(0, wallH - 4.8, 19);
    this._addRockEdges(roofBack);
    cave.add(roofFront, roofBack);

    // Warm glowing cavern guide lanterns along inner rock ledges
    const lanternMat = new THREE.MeshBasicMaterial({ color: 0xffe08a });
    const lanternGeo = new THREE.OctahedronGeometry(0.95, 0);
    for (const side of [-1, 1]) {
      for (const lz of [-21, 0, 21]) {
        const lamp = new THREE.Mesh(lanternGeo, lanternMat);
        lamp.position.set(side * 10.6, 8.8, lz);
        this._addInkOutline(lamp, 1.18);
        cave.add(lamp);
      }
    }

    group.add(cave);

    // World-space transforms for side-wall obstacles (keeping central 20m corridor 100% open!)
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const toWorld = (lx, lz) => ({
      wx: x + lx * cosY + lz * sinY,
      wz: z - lx * sinY + lz * cosY
    });

    for (const side of [-1, 1]) {
      for (const lz of [-18, 0, 18]) {
        const p = toWorld(side * wallOffsetX, lz);
        chunkData.obstacles.push({
          x: p.wx,
          z: p.wz,
          bottomY: -4,
          topY: wallH - 1,
          rBottom: 6.4,
          rTop: 5.4
        });
      }
    }

    // Sunlit thermal pouring up out of the central cave skylight (fly straight through OR spiral up & out!)
    this._createThermalColumn(group, x, z, 11.5, 96, chunkData);

    // Perchable headland crowns above front & back cave mouths
    const crownF = toWorld(0, -19);
    chunkData.perches.push({
      id: `cave_top_${id}`,
      x: crownF.wx,
      y: wallH + 4.4,
      z: crownF.wz,
      radius: 4.5,
      label: 'sea cave crown'
    });

    chunkData.passages.push({
      id,
      x,
      y: 11.5,
      z,
      radius: 13.5,
      halfHeight: 11.5,
      kind: 'grotto',
      label: 'Sea Cave',
      breakthroughId: 'grotto',
      flowGain: 0.20
    });
  }

  _createAqueductRuins(group, x, z, yaw, id, chunkData) {
    // Mediterranean coastal ruin: Hollow 4-Window Circular Rotunda + 3-Span Stone Sea Aqueduct!
    const ruin = new THREE.Group();
    ruin.position.set(x, 0, z);
    ruin.rotation.y = yaw;

    const rotR = 17.5;
    const rotH = 32;

    // 4 stout curved stone corner piers framing 4 giant open arched flight windows (N/S/E/W)
    const pierGeo = new THREE.BoxGeometry(6.8, rotH, 7.6);
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const px = Math.cos(ang) * rotR;
      const pz = Math.sin(ang) * rotR;
      const pier = new THREE.Mesh(pierGeo, this.rockMat);
      pier.position.set(px, rotH * 0.5 - 3, pz);
      pier.rotation.y = -ang;
      this._addRockEdges(pier);
      ruin.add(pier);

      const collar = new THREE.Mesh(new THREE.RingGeometry(4.8, 7.2, 8).rotateX(-Math.PI / 2), this.foamRingMat);
      collar.position.set(px, 0.45, pz);
      ruin.add(collar);
    }

    // Circular upper stone entablature ring with completely open sky oculus overhead!
    const ringSegs = 12;
    const lintelGeo = new THREE.BoxGeometry(11.5, 6.2, 5.2);
    for (let i = 0; i < ringSegs; i++) {
      const ang = (i / ringSegs) * Math.PI * 2;
      const seg = new THREE.Mesh(lintelGeo, this.rockAccentMat);
      seg.position.set(Math.cos(ang) * rotR, rotH - 4.2, Math.sin(ang) * rotR);
      seg.rotation.y = -ang + Math.PI * 0.5;
      this._addRockEdges(seg);
      ruin.add(seg);
    }

    // Warm sunlit brazier beacon floating on a low ruin plinth inside the flooded rotunda
    const brazier = new THREE.Mesh(
      new THREE.OctahedronGeometry(1.4, 0),
      new THREE.MeshBasicMaterial({ color: 0xffd578 })
    );
    brazier.position.set(0, 3.8, 0);
    this._addInkOutline(brazier, 1.15);
    ruin.add(brazier);

    // 3-Span Stone Sea Aqueduct extending from the rotunda along local +X
    const aqH = 24;
    const aqPierGeo = new THREE.BoxGeometry(4.8, aqH, 5.4);
    for (let s = 1; s <= 3; s++) {
      const px = rotR + s * 22;
      const ap = new THREE.Mesh(aqPierGeo, this.rockMat);
      ap.position.set(px, aqH * 0.5 - 3, 0);
      this._addRockEdges(ap);
      ruin.add(ap);

      const cf = new THREE.Mesh(new THREE.RingGeometry(3.4, 5.2, 8).rotateX(-Math.PI / 2), this.foamRingMat);
      cf.position.set(px, 0.45, 0);
      ruin.add(cf);
    }
    const channel = new THREE.Mesh(new THREE.BoxGeometry(70, 4.6, 5.8), this.rockAccentMat);
    channel.position.set(rotR + 34, aqH - 2.2, 0);
    this._addRockEdges(channel);
    ruin.add(channel);

    group.add(ruin);

    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const toWorld = (lx, lz) => ({
      wx: x + lx * cosY + lz * sinY,
      wz: z - lx * sinY + lz * cosY
    });

    // Register ONLY the 4 corner piers & aqueduct piers as obstacles so the rotunda interior & spans stay wide open!
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const wp = toWorld(Math.cos(ang) * rotR, Math.sin(ang) * rotR);
      chunkData.obstacles.push({
        x: wp.wx,
        z: wp.wz,
        bottomY: -4,
        topY: rotH,
        rBottom: 4.4,
        rTop: 4.2
      });
    }
    for (let s = 1; s <= 3; s++) {
      const wp = toWorld(rotR + s * 22, 0);
      chunkData.obstacles.push({
        x: wp.wx,
        z: wp.wz,
        bottomY: -4,
        topY: aqH + 1,
        rBottom: 3.4,
        rTop: 3.2
      });
    }

    // Center aqueduct span also acts as a threadable arch with fluttering cloth pennants!
    const midSpan = toWorld(rotR + 33, 0);
    const nx = sinY;
    const nz = cosY;
    const tx = cosY;
    const tz = -sinY;
    chunkData.arches.push({
      id: `${id}_aq`,
      x: midSpan.wx,
      z: midSpan.wz,
      centerY: (aqH - 5) * 0.5,
      halfSpan: 9.5,
      halfHeight: (aqH - 6) * 0.45,
      nx,
      nz,
      tx,
      tz
    });
    this._createArchStreamers(group, midSpan.wx, aqH - 6.0, midSpan.wz, yaw, 9.2, `${id}_st`, chunkData);

    // Perch on the sunlit rotunda crown pier
    const rimPerch = toWorld(Math.cos(Math.PI / 4) * rotR, Math.sin(Math.PI / 4) * rotR);
    chunkData.perches.push({
      id: `ruin_rim_${id}`,
      x: rimPerch.wx,
      y: rotH - 0.8,
      z: rimPerch.wz,
      radius: 3.6,
      label: 'citadel rim'
    });

    chunkData.passages.push({
      id,
      x,
      y: 14,
      z,
      radius: 14.5,
      halfHeight: 14.5,
      kind: 'citadel',
      label: 'Hollow Citadel',
      breakthroughId: 'citadel',
      flowGain: 0.20
    });
  }

  _createSeaHangar(group, x, z, yaw, id, chunkData) {
    // Rust Reef cavernous open-ended Seaplane Drydock Hangar straddling the water on iron pilings!
    const hangar = new THREE.Group();
    hangar.position.set(x, 0, z);
    hangar.rotation.y = yaw;

    const rustMat = new THREE.MeshToonMaterial({ color: 0x8f4634, gradientMap: this.toonGrad, flatShading: true });
    const steelMat = new THREE.MeshToonMaterial({ color: 0x3b4450, gradientMap: this.toonGrad, flatShading: true });
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xffd27a });

    const halfW = 14.5;
    const wallH = 17.5;
    const len = 54;

    // Corrugated weathered side walls & pilings
    for (const side of [-1, 1]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(2.8, wallH, len), rustMat);
      wall.position.set(side * halfW, wallH * 0.5 + 1.2, 0);
      this._addRockEdges(wall);
      hangar.add(wall);

      // Timber/steel inner docking catwalk
      const walk = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.7, len - 4), steelMat);
      walk.position.set(side * (halfW - 2.2), 2.4, 0);
      hangar.add(walk);

      // Surf collars under outer pilings
      const cf = new THREE.Mesh(new THREE.RingGeometry(3.2, 5.2, 8).rotateX(-Math.PI / 2), this.foamRingMat);
      cf.position.set(side * halfW, 0.4, -20);
      const cb = new THREE.Mesh(new THREE.RingGeometry(3.2, 5.2, 8).rotateX(-Math.PI / 2), this.foamRingMat);
      cb.position.set(side * halfW, 0.4, 20);
      hangar.add(cf, cb);
    }

    // 5 dramatic arched industrial iron ribs + split vaulted roof plates (skylight slits let sunbeams inside!)
    for (let r = -2; r <= 2; r++) {
      const rz = r * 12;
      // Left & right pitched rafters meeting at central apex
      const rafterL = new THREE.Mesh(new THREE.BoxGeometry(16.2, 1.5, 1.8), steelMat);
      rafterL.position.set(-halfW * 0.5, wallH + 3.4, rz);
      rafterL.rotation.z = 0.28;
      this._addRockEdges(rafterL);
      hangar.add(rafterL);

      const rafterR = new THREE.Mesh(new THREE.BoxGeometry(16.2, 1.5, 1.8), steelMat);
      rafterR.position.set(halfW * 0.5, wallH + 3.4, rz);
      rafterR.rotation.z = -0.28;
      this._addRockEdges(rafterR);
      hangar.add(rafterR);

      // Warm hanging industrial dock lantern at apex
      const lamp = new THREE.Mesh(new THREE.OctahedronGeometry(0.85, 0), lampMat);
      lamp.position.set(0, wallH + 3.8, rz);
      hangar.add(lamp);
    }

    // Translucent/gapped roof sheathing panels (front & back bays covered, center bay open skylight!)
    for (const rz of [-18, 18]) {
      for (const side of [-1, 1]) {
        const plate = new THREE.Mesh(new THREE.BoxGeometry(15.6, 0.65, 13.5), this.rockAccentMat);
        plate.position.set(side * halfW * 0.5, wallH + 4.1, rz);
        plate.rotation.z = -side * 0.28;
        this._addRockEdges(plate);
        hangar.add(plate);
      }
    }

    // Derelict cel seaplane hull floating gently in the flooded bay floor
    const hull = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.2, 13.5), this.rockMat);
    hull.position.set(2.5, 1.2, 3);
    hull.rotation.y = 0.14;
    this._addRockEdges(hull);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(13.5, 0.45, 2.8), rustMat);
    wing.position.set(2.5, 2.9, 1.5);
    wing.rotation.y = 0.14;
    this._addRockEdges(wing);
    hangar.add(hull, wing);

    group.add(hangar);

    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const toWorld = (lx, lz) => ({
      wx: x + lx * cosY + lz * sinY,
      wz: z - lx * sinY + lz * cosY
    });

    for (const side of [-1, 1]) {
      for (const lz of [-18, 0, 18]) {
        const wp = toWorld(side * (halfW + 0.5), lz);
        chunkData.obstacles.push({
          x: wp.wx,
          z: wp.wz,
          bottomY: -3,
          topY: wallH + 3,
          rBottom: 3.4,
          rTop: 3.2
        });
      }
    }

    const roofPerch = toWorld(0, -18);
    chunkData.perches.push({
      id: `hangar_roof_${id}`,
      x: roofPerch.wx,
      y: wallH + 6.4,
      z: roofPerch.wz,
      radius: 3.8,
      label: 'hangar ridge'
    });

    chunkData.passages.push({
      id,
      x,
      y: 10.5,
      z,
      radius: 13.5,
      halfHeight: 10.0,
      kind: 'hangar',
      label: 'Iron Cathedral',
      breakthroughId: 'hangar',
      flowGain: 0.20
    });
  }

  _createSkyGate(group, x, y, z, yaw, id, chunkData) {
    // High-altitude Moebius wind-harp / torii Sky Gate suspended near the cloud deck!
    const gate = new THREE.Group();
    gate.position.set(x, y, z);
    gate.rotation.y = yaw;

    const frameMat = new THREE.MeshToonMaterial({ color: 0xf6efe0, gradientMap: this.toonGrad, flatShading: true });
    const vermilionMat = new THREE.MeshToonMaterial({ color: 0xc94a3a, gradientMap: this.toonGrad, flatShading: true });
    const goldMat = new THREE.MeshBasicMaterial({ color: 0xf4c464 });

    const halfW = 14.5;
    const halfH = 11.5;

    // Twin tapered wind-harp vertical spars
    const sparGeo = new THREE.CylinderGeometry(0.45, 0.72, halfH * 2.2, 6);
    const sparL = new THREE.Mesh(sparGeo, frameMat);
    sparL.position.set(-halfW, 0, 0);
    this._addRockEdges(sparL);
    const sparR = new THREE.Mesh(sparGeo, frameMat);
    sparR.position.set(halfW, 0, 0);
    this._addRockEdges(sparR);
    gate.add(sparL, sparR);

    // Sweeping upper double lintel beams
    const topBeam = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2.65, 1.35, 1.4), vermilionMat);
    topBeam.position.set(0, halfH + 1.2, 0);
    this._addRockEdges(topBeam);
    const subBeam = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2.2, 0.72, 0.9), frameMat);
    subBeam.position.set(0, halfH - 2.2, 0);
    this._addRockEdges(subBeam);
    gate.add(topBeam, subBeam);

    // Glowing golden sun-ring emblem at crown so the gate gleams clearly against clouds
    const sunRing = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.34, 6, 18), goldMat);
    sunRing.position.set(0, halfH + 4.4, 0);
    gate.add(sunRing);

    // Hanging wind-streamers beneath the spars
    for (const side of [-1, 1]) {
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.45, 8.5, 4), vermilionMat);
      tail.position.set(side * halfW, -halfH - 5.2, 0);
      tail.rotation.x = Math.PI;
      gate.add(tail);
    }

    group.add(gate);

    // Fluttering cloth pennants across the high sky gate!
    this._createArchStreamers(group, x, y + halfH - 2.6, z, yaw, halfW - 0.8, `${id}_st`, chunkData);

    chunkData.passages.push({
      id,
      x,
      y,
      z,
      radius: 16.5,
      halfHeight: 13.5,
      kind: 'skygate',
      label: 'Sky Gate',
      breakthroughId: null,
      flowGain: 0.18
    });
  }

  _buildChunk(cx, cz) {
    const group = new THREE.Group();
    const ox = cx * this.chunkSize;
    const oz = cz * this.chunkSize;
    const biome = this._getBiome(cx, cz);
    const chunkData = {
      group,
      biome,
      obstacles: [],
      arches: [],
      passages: [],
      updrafts: [],
      thermals: [],
      ridges: [],
      boats: [],
      perches: [],
      bells: [],
      streamers: []
    };

    if (cx === 0 && cz === 0) {
      // Opening hero coastal vista: sea arch, bell buoy, cliff ridge, Sea Cave, Hollow Citadel, Sky Gate, trawler, lighthouse
      this._createSeaArch(group, 0, -68, 0.08, 15.5, 29, 'hero-arch', chunkData);
      this._createArchStreamers(group, 0, 21.5, -68, 0.08, 15.5, 'hero-streamers', chunkData);
      this._createBellBuoy(group, 22, -108, 'hero-bell', chunkData);
      this._createSeaCave(group, -18, -176, 0.18, 'hero-grotto', chunkData);
      this._createAqueductRuins(group, -142, -32, 0.35, 'hero-citadel', chunkData);
      this._createCliffRidge(group, -82, -112, 42, 44, chunkData);
      this._createSeaStack(group, -62, -38, 20, 8.5, 44, 0.25, chunkData);
      this._createSeaStack(group, 68, -94, 24, 11, 56, 0.72, chunkData);
      this._createThermalColumn(group, -46, -12, 22, 118, chunkData);
      this._createThermalColumn(group, 48, -118, 24, 126, chunkData);
      this._createSkyGate(group, 48, 78, -118, 0.35, 'hero-skygate', chunkData);
      this._createFishingBoat(group, 96, -42, 0.55, chunkData);
      this._createLighthouse(group, 92, -162, 28, chunkData);
    } else if (biome === 'cloud_spire') {
      // The Cloud Spire sanctuary: monumental 154m stone needle + twin orbiting high-altitude Sky Gates!
      this._createCloudSpire(group, ox, oz, chunkData);
      this._createSeaArch(group, ox + 68, oz + 54, 0.7, 16, 32, 'spire-arch', chunkData);
      this._createArchStreamers(group, ox + 68, 24.5, oz + 54, 0.7, 16, 'spire-streamers', chunkData);
      this._createSkyGate(group, ox + 46, 86, oz - 28, 0.9, 'spire-gate-mid', chunkData);
      this._createSkyGate(group, ox - 42, 126, oz + 24, -0.6, 'spire-gate-high', chunkData);
      this._createBellBuoy(group, ox - 64, oz + 62, 'spire-bell', chunkData);
    } else {
      const rng = makeRng(cx, cz);
      const placed = [];

      const farEnough = (px, pz, minD) => {
        for (const p of placed) {
          if (Math.hypot(px - p.x, pz - p.z) < minD) return false;
        }
        return true;
      };

      if (biome === 'cathedral') {
        // The Basalt Cathedral: dense towering needles (52-92m) + Sea Caves + canyon arches + high Sky Gates
        if (rng() < 0.55) {
          const gx = ox + (rng() - 0.5) * this.chunkSize * 0.45;
          const gz = oz + (rng() - 0.5) * this.chunkSize * 0.45;
          this._createSeaCave(group, gx, gz, rng() * Math.PI, `cave_${cx}_${cz}`, chunkData);
          placed.push({ x: gx, z: gz });
        } else if (rng() < 0.85) {
          const ax = ox + (rng() - 0.5) * this.chunkSize * 0.45;
          const az = oz + (rng() - 0.5) * this.chunkSize * 0.45;
          const yaw = rng() * Math.PI;
          const halfSpan = 14 + rng() * 5;
          const height = 36 + rng() * 18;
          this._createSeaArch(group, ax, az, yaw, halfSpan, height, `arch_${cx}_${cz}`, chunkData);
          this._createArchStreamers(group, ax, height - 7.5, az, yaw, halfSpan, `st_${cx}_${cz}`, chunkData);
          placed.push({ x: ax, z: az });
        }
        const pillars = 4 + Math.floor(rng() * 3);
        for (let i = 0; i < pillars; i++) {
          const sx = ox + (rng() - 0.5) * this.chunkSize * 0.84;
          const sz = oz + (rng() - 0.5) * this.chunkSize * 0.84;
          if (!farEnough(sx, sz, 56)) continue;
          const rBottom = 10 + rng() * 8;
          const rTop = rBottom * (0.52 + rng() * 0.25);
          const height = 52 + rng() * 44;
          this._createSeaStack(group, sx, sz, rBottom, rTop, height, rng(), chunkData);
          placed.push({ x: sx, z: sz });
        }
        this._createThermalColumn(group, ox, oz, 28, 136, chunkData);
        if (rng() < 0.65) {
          this._createSkyGate(group, ox, 86 + rng() * 26, oz, rng() * Math.PI, `sg_${cx}_${cz}`, chunkData);
        }
      } else if (biome === 'rust_reef') {
        // The Rust Reef: cavernous Seaplane Hangars, tilted shipwrecks, broken masts & bell buoys
        if (rng() < 0.72) {
          const hx = ox + (rng() - 0.5) * this.chunkSize * 0.42;
          const hz = oz + (rng() - 0.5) * this.chunkSize * 0.42;
          this._createSeaHangar(group, hx, hz, rng() * Math.PI, `hangar_${cx}_${cz}`, chunkData);
          placed.push({ x: hx, z: hz });
        }
        const wrecks = 1 + (rng() < 0.45 ? 1 : 0);
        for (let w = 0; w < wrecks; w++) {
          const wx = ox + (rng() - 0.5) * this.chunkSize * 0.65;
          const wz = oz + (rng() - 0.5) * this.chunkSize * 0.65;
          if (!farEnough(wx, wz, 72)) continue;
          this._createShipwreck(group, wx, wz, rng() * Math.PI * 2, chunkData);
          placed.push({ x: wx, z: wz });
        }
        const bx = ox + (rng() - 0.5) * this.chunkSize * 0.72;
        const bz = oz + (rng() - 0.5) * this.chunkSize * 0.72;
        if (farEnough(bx, bz, 44)) {
          this._createBellBuoy(group, bx, bz, `bell_${cx}_${cz}`, chunkData);
          placed.push({ x: bx, z: bz });
        }
        for (let i = 0; i < 2; i++) {
          const sx = ox + (rng() - 0.5) * this.chunkSize * 0.82;
          const sz = oz + (rng() - 0.5) * this.chunkSize * 0.82;
          if (!farEnough(sx, sz, 56)) continue;
          this._createSeaStack(group, sx, sz, 11 + rng() * 10, 4 + rng() * 4, 16 + rng() * 20, rng(), chunkData);
          placed.push({ x: sx, z: sz });
        }
        if (rng() < 0.65) {
          this._createThermalColumn(group, ox + (rng() - 0.5) * 90, oz + (rng() - 0.5) * 90, 22, 112, chunkData);
        }
      } else if (biome === 'whale_sea') {
        // Open Whale Sea: wide rolling swells, lone bell buoys, trawlers & high-altitude Sky Gates
        if (rng() < 0.65) {
          this._createBellBuoy(group, ox + (rng() - 0.5) * 110, oz + (rng() - 0.5) * 110, `bell_${cx}_${cz}`, chunkData);
        }
        if (rng() < 0.35) {
          this._createFishingBoat(group, ox + (rng() - 0.5) * 120, oz + (rng() - 0.5) * 120, rng() * Math.PI * 2, chunkData);
        }
        if (rng() < 0.45) {
          const tx = ox + (rng() - 0.5) * 100;
          const tz = oz + (rng() - 0.5) * 100;
          this._createThermalColumn(group, tx, tz, 24, 118, chunkData);
          if (rng() < 0.65) {
            this._createSkyGate(group, tx, 78 + rng() * 22, tz, rng() * Math.PI, `sg_${cx}_${cz}`, chunkData);
          }
        }
      } else {
        // Archway Shoals: Hollow Citadel ruins, Sea Caves, arches with pennants, cliff ridges, lighthouses & trawlers
        const featureRoll = rng();
        if (featureRoll < 0.28) {
          const rx = ox + (rng() - 0.5) * this.chunkSize * 0.35;
          const rz = oz + (rng() - 0.5) * this.chunkSize * 0.35;
          this._createAqueductRuins(group, rx, rz, rng() * Math.PI, `citadel_${cx}_${cz}`, chunkData);
          placed.push({ x: rx, z: rz });
        } else if (featureRoll < 0.52) {
          const gx = ox + (rng() - 0.5) * this.chunkSize * 0.45;
          const gz = oz + (rng() - 0.5) * this.chunkSize * 0.45;
          this._createSeaCave(group, gx, gz, rng() * Math.PI, `cave_${cx}_${cz}`, chunkData);
          placed.push({ x: gx, z: gz });
        } else if (featureRoll < 0.85) {
          const ax = ox + (rng() - 0.5) * this.chunkSize * 0.55;
          const az = oz + (rng() - 0.5) * this.chunkSize * 0.55;
          const yaw = rng() * Math.PI;
          const halfSpan = 13 + rng() * 6;
          const height = 24 + rng() * 14;
          this._createSeaArch(group, ax, az, yaw, halfSpan, height, `arch_${cx}_${cz}`, chunkData);
          if (rng() < 0.7) {
            this._createArchStreamers(group, ax, height - 7.2, az, yaw, halfSpan, `st_${cx}_${cz}`, chunkData);
          }
          placed.push({ x: ax, z: az });
        }
        if (rng() < 0.42) {
          const rx = ox + (rng() - 0.5) * this.chunkSize * 0.58;
          const rz = oz + (rng() - 0.5) * this.chunkSize * 0.58;
          if (farEnough(rx, rz, 82)) {
            this._createCliffRidge(group, rx, rz, 34 + rng() * 18, 30 + rng() * 20, chunkData);
            placed.push({ x: rx, z: rz });
          }
        }
        if (rng() < 0.22) {
          const lx = ox + (rng() - 0.5) * this.chunkSize * 0.7;
          const lz = oz + (rng() - 0.5) * this.chunkSize * 0.7;
          if (farEnough(lx, lz, 68)) {
            this._createLighthouse(group, lx, lz, 24 + rng() * 14, chunkData);
            placed.push({ x: lx, z: lz });
          }
        }
        if (rng() < 0.35) {
          const bx = ox + (rng() - 0.5) * this.chunkSize * 0.72;
          const bz = oz + (rng() - 0.5) * this.chunkSize * 0.72;
          if (farEnough(bx, bz, 50)) {
            this._createBellBuoy(group, bx, bz, `bell_${cx}_${cz}`, chunkData);
            placed.push({ x: bx, z: bz });
          }
        }
        if (rng() < 0.25) {
          const bx = ox + (rng() - 0.5) * this.chunkSize * 0.72;
          const bz = oz + (rng() - 0.5) * this.chunkSize * 0.72;
          if (farEnough(bx, bz, 60)) {
            this._createFishingBoat(group, bx, bz, rng() * Math.PI * 2, chunkData);
            placed.push({ x: bx, z: bz });
          }
        }
        const stackCount = 2 + Math.floor(rng() * 2);
        for (let i = 0; i < stackCount; i++) {
          const sx = ox + (rng() - 0.5) * this.chunkSize * 0.82;
          const sz = oz + (rng() - 0.5) * this.chunkSize * 0.82;
          if (!farEnough(sx, sz, 62)) continue;
          const rBottom = 13 + rng() * 14;
          const rTop = rBottom * (0.28 + rng() * 0.35);
          const height = 22 + rng() * 52;
          this._createSeaStack(group, sx, sz, rBottom, rTop, height, rng(), chunkData);
          placed.push({ x: sx, z: sz });
        }
        const thermals = 1 + (rng() < 0.45 ? 1 : 0);
        for (let t = 0; t < thermals; t++) {
          const tx = ox + (rng() - 0.5) * this.chunkSize * 0.8;
          const tz = oz + (rng() - 0.5) * this.chunkSize * 0.8;
          if (!farEnough(tx, tz, 42)) continue;
          this._createThermalColumn(group, tx, tz, 20 + rng() * 9, 112 + rng() * 28, chunkData);
          if (t === 0 && rng() < 0.42) {
            this._createSkyGate(group, tx, 78 + rng() * 24, tz, rng() * Math.PI, `sg_${cx}_${cz}`, chunkData);
          }
        }
      }
    }

    this.scene.add(group);
    return chunkData;
  }

  _disposeChunk(chunk) {
    this.scene.remove(chunk.group);
    chunk.group.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
    });
  }

  updateChunks(px, pz) {
    const cx = Math.round(px / this.chunkSize);
    const cz = Math.round(pz / this.chunkSize);
    if (cx === this.lastChunkX && cz === this.lastChunkZ) return;
    this.lastChunkX = cx;
    this.lastChunkZ = cz;

    const range = 3; // Circular ~700m radius archipelago (zero square grid outline from high altitude!)
    const needed = new Set();
    for (let dx = -range; dx <= range; dx++) {
      for (let dz = -range; dz <= range; dz++) {
        if (dx * dx + dz * dz > 9) continue;
        const key = `${cx + dx},${cz + dz}`;
        needed.add(key);
        if (!this.chunks.has(key)) {
          this.chunks.set(key, this._buildChunk(cx + dx, cz + dz));
        }
      }
    }

    for (const [key, chunk] of this.chunks.entries()) {
      if (!needed.has(key)) {
        this._disposeChunk(chunk);
        this.chunks.delete(key);
      }
    }

    // Rebuild flat active collision/arch/passage/updraft/ridge/perch/bell/streamer query arrays
    this.worldQuery.obstacles.length = 0;
    this.worldQuery.arches.length = 0;
    this.worldQuery.passages.length = 0;
    this.staticUpdrafts.length = 0;
    this.worldQuery.ridges.length = 0;
    this.worldQuery.perches.length = 0;
    this.worldQuery.bells.length = 0;
    this.worldQuery.streamers.length = 0;
    for (const chunk of this.chunks.values()) {
      for (const o of chunk.obstacles) this.worldQuery.obstacles.push(o);
      for (const a of chunk.arches) this.worldQuery.arches.push(a);
      for (const ps of chunk.passages) this.worldQuery.passages.push(ps);
      for (const u of chunk.updrafts) this.staticUpdrafts.push(u);
      for (const r of chunk.ridges) this.worldQuery.ridges.push(r);
      for (const p of chunk.perches) this.worldQuery.perches.push(p);
      for (const b of chunk.bells) this.worldQuery.bells.push(b);
      for (const s of chunk.streamers) this.worldQuery.streamers.push(s);
    }
    this._syncDynamicWorldQuery();
  }

  _syncDynamicWorldQuery() {
    this.worldQuery.updrafts.length = 0;
    for (let i = 0; i < this.staticUpdrafts.length; i++) {
      this.worldQuery.updrafts.push(this.staticUpdrafts[i]);
    }
    for (let i = 0; i < this.marine.updrafts.length; i++) {
      this.worldQuery.updrafts.push(this.marine.updrafts[i]);
    }
    this.worldQuery.fishBoils = this.marine.fishBoils;
    this.worldQuery.whales = this.marine.whales;
  }

  triggerBellRing(bell) {
    if (!bell) return;
    bell.ringTimer = 2.4;
    this.spawnSplashBurst(bell.x, getWaveHeight(bell.x, bell.z, this.time) + 0.4, bell.z);
  }

  triggerStreamerBurst(x, y, z, streamer) {
    if (streamer) streamer.ruffle = 2.2;
    for (let i = 0; i < 16; i++) {
      this.spawnSpray(
        x + (Math.random() - 0.5) * 4,
        y + (Math.random() - 0.5) * 2,
        z + (Math.random() - 0.5) * 4,
        (Math.random() - 0.5) * 9,
        1.5 + Math.random() * 4.5,
        (Math.random() - 0.5) * 9,
        0.9 + Math.random() * 0.7,
        0.9 + Math.random() * 0.4
      );
    }
  }

  triggerFishCatch(boilId, x, y, z, playerPos, playerYaw) {
    this.marine.catchBoil(boilId, playerPos, playerYaw);
    this.spawnSplashBurst(x, y + 0.3, z);
  }

  resetVisuals(flight) {
    this.ribbonL.reset();
    this.ribbonR.reset();
    this.elderMainRibbon.reset();
    this.elderRibbonL.reset();
    this.elderRibbonR.reset();
    this.updateChunks(flight.pos.x, flight.pos.z);
    this.camPos.set(flight.pos.x, flight.pos.y + 3.4, flight.pos.z + 9.5);
    this.camLook.set(flight.pos.x, flight.pos.y, flight.pos.z - 12);
    this.camRoll = 0;
  }

  resetElderRibbons() {
    this.elderMainRibbon.reset();
    this.elderRibbonL.reset();
    this.elderRibbonR.reset();
  }

  handleResize() {
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  update(dt, flight, isTitleOrbit = false, elder = null) {
    this.time += dt;
    this._lerpPalette(dt);
    this._applyFlowVisuals(flight.transcendence || 0, flight.radiant || 0);
    this.updateChunks(flight.pos.x, flight.pos.z);

    // Keep circular radial ocean disc centered smoothly beneath the bird (waves evaluate in world XZ!)
    this.oceanMesh.position.set(flight.pos.x, 0, flight.pos.z);
    this.oceanMat.uniforms.uTime.value = flight.time;

    // Keep sky dome centered on camera
    this.skyMesh.position.copy(this.camera.position);

    // Animate rising thermal wind-ribbons, trawlers, bell buoys, and arch cloth pennants
    for (const chunk of this.chunks.values()) {
      for (const th of chunk.thermals) {
        th.rotation.y += dt * 0.42;
      }
      for (const b of chunk.boats) {
        const wy = getWaveHeight(b.x, b.z, flight.time);
        b.mesh.position.y = wy + 0.35;
        b.mesh.rotation.z = Math.sin(flight.time * 1.1 + b.phase) * 0.07;
        b.mesh.rotation.x = Math.cos(flight.time * 0.85 + b.phase) * 0.04;
        b.gulls.rotation.y += dt * 0.65;
      }
      for (const bell of chunk.bells) {
        const wy = getWaveHeight(bell.x, bell.z, flight.time);
        bell.mesh.position.y = wy + 0.35;
        let sway = 0.09;
        if (bell.ringTimer > 0) {
          bell.ringTimer = Math.max(0, bell.ringTimer - dt);
          const u = 1 - bell.ringTimer / 2.4;
          sway = 0.09 + (1 - u) * 0.32;
          bell.bellMesh.rotation.z = Math.sin(this.time * 16) * (1 - u) * 0.55;
          bell.pulseRing.scale.setScalar(1 + u * 6.5);
          bell.pulseMat.opacity = (1 - u) * 0.75;
        } else {
          bell.bellMesh.rotation.z = Math.sin(flight.time * 1.7 + bell.phase) * 0.08;
          bell.pulseMat.opacity = 0;
        }
        bell.mesh.rotation.z = Math.sin(flight.time * 1.45 + bell.phase) * sway;
        bell.mesh.rotation.x = Math.cos(flight.time * 1.15 + bell.phase) * sway * 0.65;
      }
      for (const st of chunk.streamers) {
        st.ruffle = Math.max(0, st.ruffle - dt * 1.1);
        const amp = 0.22 + st.ruffle * 0.48;
        const freq = 3.8 + st.ruffle * 8.5;
        for (const f of st.flags) {
          f.mesh.rotation.x = 0.3 + Math.sin(this.time * freq + f.phase) * amp;
          f.mesh.rotation.z = Math.cos(this.time * (freq * 0.8) + f.phase) * amp * 0.6;
        }
      }
    }

    // Update living ocean (surfacing whales, leaping dolphins, shimmering fish boils)
    this.marine.update(dt, flight.pos, flight.yaw, flight.time);
    this._syncDynamicWorldQuery();

    // Wrap cel cloud deck seamlessly around the bird
    const halfSpan = this.cloudSpan * 0.5;
    for (let i = 0; i < this.clouds.length; i++) {
      const c = this.clouds[i];
      c.bx += c.drift * dt;
      const wx = flight.pos.x + ((((c.bx - flight.pos.x) % this.cloudSpan) + this.cloudSpan + halfSpan) % this.cloudSpan - halfSpan);
      const wz = flight.pos.z + ((((c.bz - flight.pos.z) % this.cloudSpan) + this.cloudSpan + halfSpan) % this.cloudSpan - halfSpan);
      c.mesh.position.set(wx, c.by, wz);
    }

    // --- 3D Wind Streamlines (show prevailing breeze, rising updrafts, & stoop speed) ---
    const halfWB = this.windBox * 0.5;
    const halfWH = this.windHeight * 0.5;
    const windPitch = flight.inUpdraft ? 0.55 : 0.0;
    const windYaw = Math.atan2(-WIND.dirX, -WIND.dirZ);
    const speedStretch = 1 + Math.max(0, (flight.airspeed - 20) / 36) * 2.1;

    for (let i = 0; i < this.windParticles.length; i++) {
      const wp = this.windParticles[i];
      wp.x += WIND.x * 1.8 * wp.speedMul * dt;
      wp.z += WIND.z * 1.8 * wp.speedMul * dt;
      if (flight.inUpdraft) wp.y += 7.5 * wp.speedMul * dt;

      const rx = flight.pos.x + ((((wp.x - flight.pos.x) % this.windBox) + this.windBox + halfWB) % this.windBox - halfWB);
      const ry = Math.max(flight.waveY + 1.2, flight.pos.y + ((((wp.y - flight.pos.y) % this.windHeight) + this.windHeight + halfWH) % this.windHeight - halfWH));
      const rz = flight.pos.z + ((((wp.z - flight.pos.z) % this.windBox) + this.windBox + halfWB) % this.windBox - halfWB);

      this.windDummy.position.set(rx, ry, rz);
      this.windDummy.rotation.set(windPitch, windYaw, 0);
      this.windDummy.scale.set(1, 1, wp.len * speedStretch);
      this.windDummy.updateMatrix();
      this.windMesh.setMatrixAt(i, this.windDummy.matrix);
    }
    this.windMesh.instanceMatrix.needsUpdate = true;

    // --- Position & Articulate Seagull (1:1 Wing Mirroring + 360° Barrel Roll Corkscrew + Stall Buffet) ---
    const rVecX = Math.cos(flight.yaw);
    const rVecZ = -Math.sin(flight.yaw);
    const bOffX = flight.barrelOffsetX || 0;
    const bOffY = flight.barrelOffsetY || 0;
    this.gull.position.set(
      flight.pos.x + rVecX * bOffX,
      flight.pos.y + bOffY,
      flight.pos.z + rVecZ * bOffX
    );
    this.gull.rotation.set(
      flight.pitch,
      flight.yaw,
      flight.visualRoll !== undefined ? flight.visualRoll : flight.roll
    );

    // Flap phase (phase-lagged inner/outer gull wingbeat)
    let flapInner = 0;
    let flapOuter = 0;
    if (flight.flapTimer > 0) {
      const u = 1 - flight.flapTimer / flight.flapDuration;
      const amp = 0.72 * Math.min(1.2, flight.flapStrength);
      flapInner = Math.sin(u * Math.PI * 2 - 0.35) * amp;
      flapOuter = Math.sin(u * Math.PI * 2 - 0.95) * amp * 1.18;
    }

    const idleFlex = Math.sin(this.time * 2.1) * 0.04;
    const stallBuffet = (flight.stallAmount || 0) * Math.sin(this.time * 34) * 0.09;

    // Fold wings cleanly when perched, or flutter briskly into folded rest during 0.48s touchdown!
    if (flight.perched) {
      const breathe = Math.sin(this.time * 2.2) * 0.025;
      this.leftWingRig.innerPivot.scale.set(0.72, 1, 1);
      this.leftWingRig.outerPivot.scale.set(0.78, 1, 1);
      this.rightWingRig.innerPivot.scale.set(0.72, 1, 1);
      this.rightWingRig.outerPivot.scale.set(0.78, 1, 1);
      this.leftWingRig.innerPivot.rotation.set(0.15, 1.15, 0.38 + breathe);
      this.leftWingRig.outerPivot.rotation.set(0, 0.38, -0.32);
      this.rightWingRig.innerPivot.rotation.set(0.15, -1.15, -0.38 - breathe);
      this.rightWingRig.outerPivot.rotation.set(0, -0.38, 0.32);
      this.tailPivot.rotation.x = 0.14;
      this.tailPivot.scale.set(0.75, 1, 1);
    } else if (flight.landing) {
      // Smooth braking flutter (first 65%) -> graceful wing fold into perch (last 35%)!
      const u = Math.min(1, Math.max(0, flight.landingT || 0));
      const fold = Math.max(0, (u - 0.52) / 0.48);
      const flutter = Math.sin(u * Math.PI * 5.0) * (1 - u) * 0.42;
      this.leftWingRig.innerPivot.scale.set(1 - fold * 0.28, 1, 1);
      this.leftWingRig.outerPivot.scale.set(1 - fold * 0.22, 1, 1);
      this.rightWingRig.innerPivot.scale.set(1 - fold * 0.28, 1, 1);
      this.rightWingRig.outerPivot.scale.set(1 - fold * 0.22, 1, 1);
      this.leftWingRig.innerPivot.rotation.set(0.32 * (1 - fold) + 0.15 * fold, fold * 1.15, flutter + fold * 0.38);
      this.leftWingRig.outerPivot.rotation.set(0, fold * 0.38, -flutter * 0.6 - fold * 0.32);
      this.rightWingRig.innerPivot.rotation.set(0.32 * (1 - fold) + 0.15 * fold, -fold * 1.15, -flutter - fold * 0.38);
      this.rightWingRig.outerPivot.rotation.set(0, -fold * 0.38, flutter * 0.6 + fold * 0.32);
      this.tailPivot.rotation.x = -0.38 * (1 - fold) + 0.14 * fold;
      this.tailPivot.scale.set(1.45 - fold * 0.7, 1, 1);
    } else {
      const foldL = Math.max(flight.retractL || 0, flight.tuck * 0.9);
      const foldR = Math.max(flight.retractR || 0, flight.tuck * 0.9);

      // Real-bird aerodynamic posture!
      // - Symmetric thumbs UP -> wings sweep FORWARD + tail fans DOWN (pull-up / zoom-climb)
      // - Symmetric thumbs DOWN -> wings sweep sleekly BACK + tail folds straight (dive!)
      // - Differential L/R -> crisp banking wing tilt
      // - Active pumping -> full dynamic up/down flapping strokes + flexible outer primary whip!
      const avgW = (flight.wingL + flight.wingR) * 0.5;
      const bankDiff = (flight.wingR - flight.wingL) * 0.5;
      const flapMix = Math.min(1, flight.flapActivity || 0);
      const steadyPose = 1 - flapMix * 0.65;
      const climbPose = Math.max(0, avgW) * steadyPose;
      const divePose = Math.max(0, -avgW) * steadyPose;

      const velL = Math.max(-4, Math.min(4, flight.wingVelL || 0));
      const velR = Math.max(-4, Math.min(4, flight.wingVelR || 0));

      // Vertical wing angle expresses live flapping + banking + subtle soaring gull arch (never frozen straight up/down!)
      const symVert = avgW * (0.14 + flapMix * 0.54);
      const lAngle = -(symVert - bankDiff * 0.56) - flapInner - idleFlex + stallBuffet;
      const rAngle = (symVert + bankDiff * 0.56) + flapInner + idleFlex - stallBuffet;
      // Outer wingtip trails behind vertical wing velocity like flexible gull feathers
      const whipL = velL * 0.14;
      const whipR = -velR * 0.14;

      // Physically shorten wings during inward pinch stoop (and subtly tuck span in a thumb-down dive)
      const spanL = 1 - foldL * 0.34 - divePose * 0.08;
      const spanR = 1 - foldR * 0.34 - divePose * 0.08;
      this.leftWingRig.innerPivot.scale.set(spanL, 1, 1);
      this.leftWingRig.outerPivot.scale.set(1 - foldL * 0.24 - divePose * 0.06, 1, 1);
      this.rightWingRig.innerPivot.scale.set(spanR, 1, 1);
      this.rightWingRig.outerPivot.scale.set(1 - foldR * 0.24 - divePose * 0.06, 1, 1);

      // Sweeping wings FORWARD on climb/flare and BACK on dive/stoop!
      const innerSweepL = foldL * 0.92 + divePose * 0.44 - climbPose * 0.22 - flight.flare * 0.16;
      const outerSweepL = foldL * 0.68 + divePose * 0.38 - climbPose * 0.14 - flight.flare * 0.10;
      const innerSweepR = foldR * 0.92 + divePose * 0.44 - climbPose * 0.22 - flight.flare * 0.16;
      const outerSweepR = foldR * 0.68 + divePose * 0.38 - climbPose * 0.14 - flight.flare * 0.10;

      // Subtle gull M-curve arch on outer primaries during sleek dives
      const diveArch = divePose * 0.18;

      this.leftWingRig.innerPivot.rotation.set(
        flight.flare * 0.26 + climbPose * 0.16 - divePose * 0.10,
        innerSweepL,
        lAngle + foldL * 0.26 + diveArch * 0.45
      );
      this.leftWingRig.outerPivot.rotation.set(
        0,
        outerSweepL,
        -flapOuter * 0.55 + whipL - (symVert * 0.2) - foldL * 0.34 - diveArch
      );

      this.rightWingRig.innerPivot.rotation.set(
        flight.flare * 0.26 + climbPose * 0.16 - divePose * 0.10,
        -innerSweepR,
        rAngle - foldR * 0.26 - diveArch * 0.45
      );
      this.rightWingRig.outerPivot.rotation.set(
        0,
        -outerSweepR,
        flapOuter * 0.55 + whipR + (symVert * 0.2) + foldR * 0.34 + diveArch
      );

      // Bird tail acts as a clear visible pitch elevator: fans & drops on pull-up, folds sleek on dive!
      this.tailPivot.rotation.x = -climbPose * 0.32 - flight.flare * 0.34 + divePose * 0.16 + flight.tuck * 0.16;
      this.tailPivot.scale.set(
        Math.max(0.55, 1 + climbPose * 0.36 + flight.flare * 0.44 - divePose * 0.24 - flight.tuck * 0.24),
        1,
        1
      );
    }
    this.gull.updateMatrixWorld(true);

    // --- Projected Cel Gull Shadow on Ocean Waves ---
    const shY = getWaveHeight(flight.pos.x, flight.pos.z, flight.time);
    const alt = Math.max(0, flight.pos.y - shY);
    const shVis = flight.inWater ? 0 : Math.max(0, 1 - alt / 48);
    this.waterShadow.visible = shVis > 0.02;
    if (this.waterShadow.visible) {
      this.waterShadow.position.set(flight.pos.x, shY + 0.22, flight.pos.z);
      this.waterShadow.rotation.y = flight.yaw;
      const shScale = (0.95 + alt * 0.032) * (1 - flight.tuck * 0.38);
      this.waterShadow.scale.set(shScale, 1, 0.95 + alt * 0.02);
      this.shadowMat.opacity = shVis * shVis * 0.44;
    }

    // --- Subtle Diegetic Landing Halo on Nearest Summit/Mast ---
    // Faint white when cruising fast; tightens & glows warm gold once you airbrake into landing speed!
    if (!flight.perched && !flight.landing && !flight.inWater && flight.nearbyPerch) {
      const np = flight.nearbyPerch;
      const prox = Math.max(0, 1 - np.dist / 46);
      this.perchHalo.visible = prox > 0.05;
      if (this.perchHalo.visible) {
        const pulse = 1 + Math.sin(this.time * (np.ready ? 5.5 : 3.2)) * 0.07;
        const sizeScale = np.ready ? 0.85 : 1.15;
        this.perchHalo.position.set(np.x, np.y + 0.18, np.z);
        this.perchHalo.scale.setScalar(Math.max(2.0, np.radius) * sizeScale * pulse);
        this.perchHaloMat.color.setHex(np.ready ? 0xf5cc68 : 0xffffff);
        this.perchHaloMat.opacity = prox * (np.ready ? 0.82 : 0.24);
      }
    } else {
      this.perchHalo.visible = false;
    }

    // --- Wingtip Air-Ribbons (gold in slipstream, electric cyan + hot magenta in Neuromancer Transcendence!) ---
    const speedFactor = Math.max(0, Math.min(1, (flight.airspeed - 18) / 38));
    const bankFactor = Math.abs(Math.sin(flight.roll));
    const wakeGlow = elder ? elder.wakeStrength : 0;
    const rollBoost = flight.barrelRollDir ? 0.55 : 0;
    const cyber = flight.transcendence || 0;
    const ribbonVis = flight.inWater
      ? 0
      : Math.min(0.98, 0.08 + speedFactor * 0.48 + bankFactor * 0.22 + flight.flow * 0.35 + wakeGlow * 0.45 + rollBoost + cyber * 0.45);

    this.ribbonL.material.uniforms.uColor.value
      .setRGB(1.0, 1.0 - wakeGlow * 0.18, 1.0 - wakeGlow * 0.62)
      .lerp(new THREE.Color(0x00f5ff), cyber);
    this.ribbonR.material.uniforms.uColor.value
      .setRGB(1.0, 1.0 - wakeGlow * 0.18, 1.0 - wakeGlow * 0.62)
      .lerp(new THREE.Color(0xff2bd6), cyber);

    this._right.set(1, 0, 0).applyQuaternion(this.gull.quaternion);
    this.leftWingRig.tipMarker.getWorldPosition(this._v1);
    this.rightWingRig.tipMarker.getWorldPosition(this._v2);

    if (!flight.inWater && !flight.perched) {
      const wScale = 0.65 + flight.flow * 0.75 + speedFactor * 0.5 + wakeGlow * 0.45;
      this.ribbonL.push(this._v1, this._right, wScale, ribbonVis);
      this.ribbonR.push(this._v2, this._right, wScale, ribbonVis);
    } else if (flight.perched) {
      this.ribbonL.reset();
      this.ribbonR.reset();
    }

    // --- Animate Autonomous Elder Gull & Golden Horizon Ribbon ---
    if (elder) {
      this.elderGroup.visible = true;
      this.elderGroup.position.set(elder.pos.x, elder.pos.y, elder.pos.z);
      this.elderGroup.rotation.set(elder.pitch, elder.yaw, elder.roll);

      const eBeat = Math.sin(elder.flapPhase) * 0.52;
      const eOuterBeat = Math.sin(elder.flapPhase - 0.65) * 0.42;
      const eSweep = elder.tuck * 0.76 - elder.flare * 0.14;

      this.elderWingL.innerPivot.rotation.set(elder.flare * 0.22, eSweep, -eBeat + elder.tuck * 0.24);
      this.elderWingL.outerPivot.rotation.set(0, elder.tuck * 0.52, -eOuterBeat - elder.tuck * 0.32);
      this.elderWingR.innerPivot.rotation.set(elder.flare * 0.22, -eSweep, eBeat - elder.tuck * 0.24);
      this.elderWingR.outerPivot.rotation.set(0, -elder.tuck * 0.52, eOuterBeat + elder.tuck * 0.32);
      this.elderGroup.updateMatrixWorld(true);

      this._v3.set(1, 0, 0).applyQuaternion(this.elderGroup.quaternion);
      this.elderTailMarker.getWorldPosition(this._v1);
      const syncBoost = elder.state === 'running' ? (0.55 + elder.sync * 0.45) : 0.42;
      this.elderMainRibbon.push(this._v1, this._v3, 0.9 + elder.sync * 0.65, syncBoost);

      this.elderWingL.tip.getWorldPosition(this._v1);
      this.elderWingR.tip.getWorldPosition(this._v2);
      this.elderRibbonL.push(this._v1, this._v3, 0.8 + elder.wakeStrength * 0.6, 0.32 + elder.sync * 0.45);
      this.elderRibbonR.push(this._v2, this._v3, 0.8 + elder.wakeStrength * 0.6, 0.32 + elder.sync * 0.45);
    } else {
      this.elderGroup.visible = false;
    }

    // --- Wave-Skim Spray Particles ---
    if (flight.skimming && Math.random() < 0.82) {
      const fx = -Math.sin(flight.yaw);
      const fz = -Math.cos(flight.yaw);
      const side = Math.random() < 0.5 ? -1 : 1;
      const sx = flight.pos.x + this._right.x * side * (1.2 + Math.random() * 1.1);
      const sz = flight.pos.z + this._right.z * side * (1.2 + Math.random() * 1.1);
      const wy = getWaveHeight(sx, sz, flight.time);
      this.spawnSpray(
        sx,
        wy + 0.35,
        sz,
        this._right.x * side * (2.5 + Math.random() * 2.5) - fx * 3,
        1.8 + Math.random() * 2.4,
        this._right.z * side * (2.5 + Math.random() * 2.5) - fz * 3,
        0.75 + Math.random() * 0.65,
        0.55 + Math.random() * 0.35
      );
    }

    // Update spray particle pool
    for (let i = 0; i < this.sprayPool.length; i++) {
      const p = this.sprayPool[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        this.sprayDummy.scale.setScalar(0);
        this.sprayDummy.updateMatrix();
        this.sprayMesh.setMatrixAt(i, this.sprayDummy.matrix);
        continue;
      }
      p.vy -= 9.5 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const u = p.life / p.maxLife;
      this.sprayDummy.position.set(p.x, p.y, p.z);
      this.sprayDummy.scale.setScalar(p.scale * u);
      this.sprayDummy.updateMatrix();
      this.sprayMesh.setMatrixAt(i, this.sprayDummy.matrix);
    }
    this.sprayMesh.instanceMatrix.needsUpdate = true;

    // --- Companion Flock Gulls ---
    const fwdX = -Math.sin(flight.yaw);
    const fwdZ = -Math.cos(flight.yaw);
    const rightX = Math.cos(flight.yaw);
    const rightZ = -Math.sin(flight.yaw);

    for (let i = 0; i < this.flock.length; i++) {
      const f = this.flock[i];
      const want = i < flight.flockCount && !flight.inWater ? 1 : 0;
      f.presence += (want - f.presence) * (1 - Math.exp(-1.2 * dt));
      f.group.visible = f.presence > 0.03;
      if (!f.group.visible) continue;

      const spreadOut = f.offset.out + (1 - f.presence) * 24;
      const tx = flight.pos.x - fwdX * f.offset.back + rightX * f.offset.side * spreadOut;
      const ty = Math.max(flight.waveY + 3.5, flight.pos.y + f.offset.up + (1 - f.presence) * 14 + Math.sin(this.time * 1.4 + f.phase) * 0.9);
      const tz = flight.pos.z - fwdZ * f.offset.back + rightZ * f.offset.side * spreadOut;

      f.pos.lerp(this._v3.set(tx, ty, tz), 1 - Math.exp(-2.8 * dt));
      f.group.position.copy(f.pos);
      f.group.rotation.set(
        flight.pitch * 0.8,
        flight.yaw,
        flight.roll * 0.85 + Math.sin(this.time * 1.1 + f.phase) * 0.08
      );
      const beat = Math.sin(this.time * 5.2 + f.phase) * (flight.speed < 24 ? 0.34 : 0.07);
      f.wL.rotation.z = -beat;
      f.wR.rotation.z = beat;
      f.group.scale.setScalar(0.75 * Math.min(1, f.presence * 1.6));
    }

    // --- Dynamic Chase Camera ---
    if (isTitleOrbit) {
      // Gentle scenic glide orbit for the title screen
      const orbitAng = Math.sin(this.time * 0.22) * 0.45;
      this.camera.position.set(
        flight.pos.x + Math.sin(orbitAng) * 9.5,
        flight.pos.y + 3.2,
        flight.pos.z + Math.cos(orbitAng) * 9.5
      );
      this.camera.lookAt(flight.pos.x, flight.pos.y + 0.6, flight.pos.z - 22);
      this.camera.fov += (58 - this.camera.fov) * (1 - Math.exp(-4 * dt));
      this.camera.updateProjectionMatrix();
    } else if (flight.perched) {
      // Calm scenic overlook camera gently drifting behind your perched gull
      const drift = Math.sin(flight.perchTime * 0.32) * 0.42;
      const camYaw = flight.yaw + drift;
      const targetCamX = flight.pos.x + Math.sin(camYaw) * 8.2;
      const targetCamY = flight.pos.y + 2.6;
      const targetCamZ = flight.pos.z + Math.cos(camYaw) * 8.2;
      this.camPos.lerp(this._v1.set(targetCamX, targetCamY, targetCamZ), 1 - Math.exp(-3.2 * dt));
      this.camLook.lerp(
        this._v2.set(flight.pos.x + fwdX * 18, flight.pos.y + 0.4, flight.pos.z + fwdZ * 18),
        1 - Math.exp(-4.0 * dt)
      );
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      this.camRoll += (0 - this.camRoll) * (1 - Math.exp(-4.0 * dt));
      this.camera.fov += (54 - this.camera.fov) * (1 - Math.exp(-3.0 * dt));
      this.camera.updateProjectionMatrix();
    } else {
      const distBack = 8.4 + flight.tuck * 2.2 - flight.flare * 1.1;
      const heightUp = 2.55 - flight.pitch * 2.45 + (flight.inWater ? 0.8 : 0);

      // Desired behind-bird camera position
      const targetCamX = flight.pos.x - fwdX * distBack + rightX * Math.sin(flight.roll) * 1.4;
      const targetCamY = Math.max(flight.waveY + 1.5, flight.pos.y + heightUp);
      const targetCamZ = flight.pos.z - fwdZ * distBack + rightZ * Math.sin(flight.roll) * 1.4;

      this.camPos.lerp(this._v1.set(targetCamX, targetCamY, targetCamZ), 1 - Math.exp(-6.5 * dt));

      // Look smoothly ahead of the gull along its flight vector so climbs & dives read unmistakably!
      const lookAhead = 22;
      const lx = flight.pos.x + fwdX * lookAhead;
      const ly = flight.pos.y + Math.sin(flight.pitch) * lookAhead * 0.82 + 0.5;
      const lz = flight.pos.z + fwdZ * lookAhead;
      this.camLook.lerp(this._v2.set(lx, ly, lz), 1 - Math.exp(-9.0 * dt));

      // Subtle dive wind vibration & visceral wingbeat vertical heave
      const stoopShake = Math.max(0, (flight.airspeed - 46) / 28) * 0.15;
      const heave = (flight.flapHeave || 0) * 0.85;
      this.camera.position.set(
        this.camPos.x + (Math.random() - 0.5) * stoopShake,
        this.camPos.y - heave + (Math.random() - 0.5) * stoopShake,
        this.camPos.z
      );
      this.camera.lookAt(this.camLook);

      // Gentle horizon tilt (partial roll follow so banking feels exhilarating without nausea)
      this.camRoll += (-flight.roll * 0.24 - this.camRoll) * (1 - Math.exp(-5.0 * dt));
      this.camera.rotateZ(this.camRoll);

      // Dynamic FOV widens in high-speed stoops & Thought-Speed Cyberspace warp!
      const targetFov = 58 + Math.max(0, (flight.airspeed - 20) / 52) * 20 + flight.tuck * 4 + (flight.transcendence || 0) * 8;
      this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-4.5 * dt));
      this.camera.updateProjectionMatrix();
    }

    this.renderer.render(this.scene, this.camera);
  }
}
