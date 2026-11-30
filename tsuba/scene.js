import * as THREE from 'three';

function createCurvedBladeGeometry(length = 1.02, width = 0.040, thickness = 0.012, curve = 0.055) {
  const segs = 16;
  // 2 width segments create a real katana shinogi (beveled ridge) so both flat bevels catch contrasting silver reflections!
  const geom = new THREE.BoxGeometry(width, length, thickness, 2, segs, 1);
  const pos = geom.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) + length * 0.5; // 0 at base, length at tip
    const t = y / length;
    let x = pos.getX(i);
    let z = pos.getZ(i);

    const tipTaper = t > 0.82 ? Math.max(0.06, 1 - (t - 0.82) / 0.18) : 1 - t * 0.16;
    const isCenterRidge = Math.abs(x) < width * 0.15;
    const isCuttingEdge = x < -width * 0.15;

    x *= tipTaper;
    if (isCenterRidge) {
      // Raised shinogi ridge along the middle of the blade
      z *= 1.45 * (1 - t * 0.42);
    } else if (isCuttingEdge) {
      // Razor-thin leading cutting edge
      z *= 0.12 * (1 - t * 0.45);
    } else {
      // Spine (mune)
      z *= 0.92 * (1 - t * 0.45);
    }

    const bend = curve * t * t;
    pos.setXYZ(i, x + bend, y, z);
  }
  geom.computeVertexNormals();
  return geom;
}

let _sharedHamonTex = null;
function getHamonRoughnessTexture() {
  if (_sharedHamonTex) return _sharedHamonTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 512;
  const ctx = c.getContext('2d');
  // Base polished steel roughness (dark = very shiny mirror)
  ctx.fillStyle = '#222222';
  ctx.fillRect(0, 0, 128, 512);
  // Subtle vertical forging polish grain
  for (let i = 0; i < 90; i++) {
    const x = Math.random() * 128;
    ctx.fillStyle = `rgba(255,255,255,${0.03 + Math.random() * 0.05})`;
    ctx.fillRect(x, 0, 1.5, 512);
  }
  // Wavy traditional hamon temper line along the cutting edge (slightly frosted satin sheen)
  ctx.beginPath();
  ctx.moveTo(0, 0);
  for (let y = 0; y <= 512; y += 8) {
    const wave = 34 + Math.sin(y * 0.065) * 9 + Math.sin(y * 0.17) * 4;
    ctx.lineTo(wave, y);
  }
  ctx.lineTo(0, 512);
  ctx.closePath();
  const grad = ctx.createLinearGradient(0, 0, 48, 0);
  grad.addColorStop(0, 'rgba(210,210,210,0.42)');
  grad.addColorStop(0.65, 'rgba(245,245,245,0.58)');
  grad.addColorStop(1, 'rgba(34,34,34,0)');
  ctx.fillStyle = grad;
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  _sharedHamonTex = tex;
  return tex;
}

export function buildKatana({ accentColor = 0xc9933b, bladeColor = 0xf4f7fc, wrapColor = 0x1a1e28, isPlayer = false } = {}) {
  const group = new THREE.Group();

  // Tsuka (handle)
  const handleMat = new THREE.MeshStandardMaterial({
    color: wrapColor,
    roughness: 0.85,
    metalness: 0.12
  });
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.02, 0.28, 10), handleMat);
  handle.position.y = -0.14;
  handle.scale.set(1.15, 1, 0.72);
  group.add(handle);

  // Kashira (pommel cap)
  const metalAccent = new THREE.MeshStandardMaterial({
    color: accentColor,
    roughness: 0.35,
    metalness: 0.85
  });
  const pommel = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.022, 10), metalAccent);
  pommel.position.y = -0.285;
  group.add(pommel);

  // Tsuba (handguard)
  const tsuba = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.012, 18), metalAccent);
  tsuba.position.y = 0.004;
  tsuba.scale.set(1.08, 1, 0.92);
  group.add(tsuba);

  // Habaki (blade collar)
  const habaki = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.032, 0.016), metalAccent);
  habaki.position.y = 0.024;
  group.add(habaki);

  // Mirror-polished cold forged steel blade with subtle wavy hamon temper line
  const bladeMat = new THREE.MeshPhysicalMaterial({
    color: bladeColor,
    metalness: isPlayer ? 0.90 : 0.82,
    roughness: isPlayer ? 0.08 : 0.24,
    roughnessMap: getHamonRoughnessTexture(),
    clearcoat: isPlayer ? 1.0 : 0.35,
    clearcoatRoughness: 0.05,
    reflectivity: 1.0,
    envMapIntensity: isPlayer ? 2.85 : 1.05,
    emissive: 0x1c2838,
    emissiveIntensity: isPlayer ? 0.22 : 0.08
  });
  const blade = new THREE.Mesh(createCurvedBladeGeometry(1.04, 0.038, 0.009, 0.058), bladeMat);
  blade.position.y = 0.03;
  group.add(blade);

  // Glint flare mesh near tip (activated during enemy attack windups)
  const glintCanvas = document.createElement('canvas');
  glintCanvas.width = 128;
  glintCanvas.height = 128;
  const gctx = glintCanvas.getContext('2d');
  const grad = gctx.createRadialGradient(64, 64, 2, 64, 64, 60);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.22, 'rgba(255,220,130,0.92)');
  grad.addColorStop(0.55, 'rgba(255,105,65,0.35)');
  grad.addColorStop(1, 'rgba(255,80,50,0)');
  gctx.fillStyle = grad;
  gctx.fillRect(0, 0, 128, 128);
  gctx.strokeStyle = 'rgba(255,248,220,0.9)';
  gctx.lineWidth = 4;
  gctx.beginPath();
  gctx.moveTo(8, 64);
  gctx.lineTo(120, 64);
  gctx.moveTo(64, 8);
  gctx.lineTo(64, 120);
  gctx.stroke();

  const glintTex = new THREE.CanvasTexture(glintCanvas);
  const glintMat = new THREE.SpriteMaterial({
    map: glintTex,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const glint = new THREE.Sprite(glintMat);
  glint.position.set(0.04, 0.84, 0);
  glint.scale.set(0.55, 0.55, 1);
  group.add(glint);

  // Tip anchor for ribbon trail & world clash point
  const tipAnchor = new THREE.Object3D();
  tipAnchor.position.set(0.05, 1.05, 0);
  group.add(tipAnchor);

  const baseAnchor = new THREE.Object3D();
  baseAnchor.position.set(0.0, 0.14, 0);
  group.add(baseAnchor);

  return { group, blade, bladeMat, glint, tipAnchor, baseAnchor };
}

class SlashRibbon {
  constructor(scene, color = 0xfff0cc, maxSegments = 14) {
    this.maxSegments = maxSegments;
    this.points = [];
    const vertCount = maxSegments * 2;
    this.positions = new Float32Array(vertCount * 3);
    this.alphas = new Float32Array(vertCount);
    const indices = [];
    for (let i = 0; i < maxSegments - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setIndex(indices);

    this.material = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  sample(basePos, tipPos, active, colorHex) {
    if (colorHex !== undefined) this.material.color.setHex(colorHex);
    if (active) {
      this.points.unshift({ base: basePos.clone(), tip: tipPos.clone() });
      if (this.points.length > this.maxSegments) this.points.pop();
    } else if (this.points.length > 0) {
      this.points.pop();
      if (this.points.length > 0) this.points.pop();
    }

    if (this.points.length < 2) {
      this.mesh.visible = false;
      return;
    }

    this.mesh.visible = true;
    const last = this.points[this.points.length - 1];
    for (let i = 0; i < this.maxSegments; i++) {
      const p = this.points[i] || last;
      const idx = i * 6;
      this.positions[idx] = p.base.x;
      this.positions[idx + 1] = p.base.y;
      this.positions[idx + 2] = p.base.z;
      this.positions[idx + 3] = p.tip.x;
      this.positions[idx + 4] = p.tip.y;
      this.positions[idx + 5] = p.tip.z;
    }
    this.geometry.attributes.position.needsUpdate = true;
    this.material.opacity = Math.min(0.5, (this.points.length / this.maxSegments) * 0.55);
  }

  clear() {
    this.points.length = 0;
    this.mesh.visible = false;
  }
}

class SparkSystem {
  constructor(scene, maxParticles = 140) {
    this.max = maxParticles;
    this.particles = [];
    const positions = new Float32Array(maxParticles * 3);
    const colors = new Float32Array(maxParticles * 3);
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.PointsMaterial({
      size: 0.11,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.points = new THREE.Points(this.geometry, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  burst(origin, count = 34, type = 'parry') {
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= this.max) this.particles.shift();
      const speed = (type === 'parry' ? 4.8 : type === 'blood' ? 3.2 : 2.8) * (0.4 + Math.random() * 0.9);
      const theta = Math.random() * Math.PI * 2;
      const phi = (Math.random() - 0.3) * Math.PI;
      const vx = Math.cos(theta) * Math.cos(phi) * speed;
      const vy = Math.sin(phi) * speed + (type === 'parry' ? 1.8 : 0.8);
      const vz = Math.sin(theta) * Math.cos(phi) * speed;

      let r = 1.0, g = 0.88, b = 0.48;
      if (type === 'parry') {
        const hot = Math.random();
        r = 1.0;
        g = 0.72 + hot * 0.28;
        b = 0.28 + hot * 0.62;
      } else if (type === 'block') {
        r = 1.0; g = 0.65; b = 0.25;
      } else if (type === 'blood') {
        r = 0.46; g = 0.015; b = 0.025;
      }

      this.particles.push({
        x: origin.x + (Math.random() - 0.5) * 0.12,
        y: origin.y + (Math.random() - 0.5) * 0.12,
        z: origin.z + (Math.random() - 0.5) * 0.12,
        vx, vy, vz,
        r, g, b,
        life: 0.28 + Math.random() * 0.34,
        maxLife: 0.62
      });
    }
  }

  update(dt) {
    const pos = this.geometry.attributes.position.array;
    const col = this.geometry.attributes.color.array;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy -= 9.5 * dt;
      p.vx *= 0.97;
      p.vz *= 0.97;
      p.x += p.vx * dt;
      p.y = Math.max(0.04, p.y + p.vy * dt);
      p.z += p.vz * dt;
    }

    for (let i = 0; i < this.max; i++) {
      const idx = i * 3;
      if (i < this.particles.length) {
        const p = this.particles[i];
        const fade = Math.max(0, p.life / p.maxLife);
        pos[idx] = p.x;
        pos[idx + 1] = p.y;
        pos[idx + 2] = p.z;
        col[idx] = p.r * fade;
        col[idx + 1] = p.g * fade;
        col[idx + 2] = p.b * fade;
      } else {
        pos[idx] = 0;
        pos[idx + 1] = -100;
        pos[idx + 2] = 0;
      }
    }
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.color.needsUpdate = true;
  }
}

// "No form makes a form": Pure living sumi-e smoke swirl hinting at torso, crown & billowing sleeves
let _smokeTex = null;

function getSmokePuffTexture() {
  if (_smokeTex) return _smokeTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
  g.addColorStop(0.0, 'rgba(255, 255, 255, 0.88)');
  g.addColorStop(0.35, 'rgba(220, 226, 240, 0.46)');
  g.addColorStop(0.7, 'rgba(160, 170, 195, 0.14)');
  g.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  _smokeTex = new THREE.CanvasTexture(c);
  return _smokeTex;
}

function buildSmokeBody(count = 110, dimmed = false) {
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const particles = [];

  const armCount = Math.floor(count * 0.34); // ~17% left sleeve/arm, ~17% right sleeve/arm
  const coreCount = count - armCount;

  for (let i = 0; i < count; i++) {
    if (i < coreCount) {
      // Core torso & drifting crown wisp
      const hNorm = Math.random(); // 0 = hem, 0.78 = shoulders, 1.0 = crown/head mist
      let baseRadius;
      if (hNorm < 0.42) {
        baseRadius = 0.30 - hNorm * 0.28; // flared lower hakama mist
      } else if (hNorm < 0.80) {
        baseRadius = 0.18 + Math.sin(((hNorm - 0.42) / 0.38) * Math.PI) * 0.16; // chest/shoulders
      } else {
        baseRadius = 0.14 * (1 - (hNorm - 0.80) / 0.24); // soft head crown
      }
      particles.push({
        kind: 'core',
        hNorm,
        angle: Math.random() * Math.PI * 2,
        angSpeed: (0.85 + Math.random() * 1.1) * (Math.random() < 0.5 ? 1 : -1),
        riseSpeed: 0.11 + Math.random() * 0.13,
        baseRadius: Math.max(0.04, baseRadius) * (0.68 + Math.random() * 0.52),
        phase: Math.random() * Math.PI * 2,
        ox: 0, oy: 0, oz: 0,
        vx: 0, vy: 0, vz: 0,
        crimson: 0
      });
    } else {
      // Left & right billowing sleeve / arm smoke tendrils extending out from the shoulders
      const side = (i % 2 === 0) ? 1 : -1;
      particles.push({
        kind: 'arm',
        side,
        armT: Math.random(), // 0 = shoulder joint, 1 = drifting sleeve/hand tip
        flowSpeed: 0.22 + Math.random() * 0.20,
        angle: Math.random() * Math.PI * 2,
        angSpeed: (1.2 + Math.random() * 1.2) * side,
        baseRadius: 0.06 + Math.random() * 0.08,
        phase: Math.random() * Math.PI * 2,
        ox: 0, oy: 0, oz: 0,
        vx: 0, vy: 0, vz: 0,
        crimson: 0
      });
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const mat = new THREE.PointsMaterial({
    size: dimmed ? 0.38 : 0.48,
    map: getSmokePuffTexture(),
    vertexColors: true,
    transparent: true,
    opacity: dimmed ? 0.34 : 0.66,
    depthWrite: false
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;

  return { points, geo, mat, particles, dimmed };
}

function updateSmokeBody(smoke, dt, time) {
  const pos = smoke.geo.attributes.position.array;
  const col = smoke.geo.attributes.color.array;
  const dim = smoke.dimmed ? 0.68 : 1.0;

  for (let i = 0; i < smoke.particles.length; i++) {
    const p = smoke.particles[i];
    p.angle += p.angSpeed * dt;

    // Damped recovery after a glancing slash parts the smoke
    p.ox += p.vx * dt;
    p.oy += p.vy * dt;
    p.oz += p.vz * dt;
    const damp = Math.pow(0.06, dt);
    p.vx *= damp;
    p.vy *= damp;
    p.vz *= damp;
    p.ox *= Math.pow(0.18, dt);
    p.oy *= Math.pow(0.18, dt);
    p.oz *= Math.pow(0.18, dt);
    p.crimson = Math.max(0, p.crimson - dt * 0.65);

    let px, py, pz, edgeFade;
    if (p.kind === 'core') {
      p.hNorm += p.riseSpeed * dt;
      if (p.hNorm > 1.0) p.hNorm -= 1.0;
      const y = 0.08 + p.hNorm * 1.66;
      const morph = 1.0 + Math.sin(time * 1.8 + p.phase + p.hNorm * 4.0) * 0.22;
      const r = p.baseRadius * morph;
      const swayX = Math.sin(time * 1.2 + p.hNorm * 2.5) * 0.055;
      const swayZ = Math.cos(time * 1.1 + p.hNorm * 2.2) * 0.045;
      px = Math.cos(p.angle) * r + swayX + p.ox;
      py = y + p.oy;
      pz = Math.sin(p.angle) * r * 0.72 + swayZ - 0.06 + p.oz;
      edgeFade = Math.sin(p.hNorm * Math.PI);
    } else {
      // Drifting smoke arm/sleeve arching out & slightly forward from each shoulder
      p.armT += p.flowSpeed * dt;
      if (p.armT > 1.0) p.armT -= 1.0;
      const t = p.armT;
      const wave = Math.sin(time * 2.1 + p.phase + t * 3.2) * 0.065;
      const cx = p.side * (0.22 + t * 0.34);
      const cy = 1.38 - t * 0.44 + wave;
      const cz = -0.02 + t * 0.20 + Math.cos(time * 1.7 + p.phase) * 0.04;
      const r = p.baseRadius * (1.0 - t * 0.35);
      px = cx + Math.cos(p.angle) * r + p.ox;
      py = cy + Math.sin(p.angle) * r + p.oy;
      pz = cz + Math.sin(p.angle + 1.2) * r + p.oz;
      edgeFade = Math.sin(t * Math.PI) * 0.9;
    }

    const idx = i * 3;
    pos[idx] = px;
    pos[idx + 1] = py;
    pos[idx + 2] = pz;

    const baseR = (0.15 + 0.11 * edgeFade) * dim;
    const baseG = (0.17 + 0.12 * edgeFade) * dim;
    const baseB = (0.26 + 0.15 * edgeFade) * dim;
    col[idx] = baseR + p.crimson * 0.44;
    col[idx + 1] = baseG * (1 - p.crimson * 0.82);
    col[idx + 2] = baseB * (1 - p.crimson * 0.82);
  }

  smoke.geo.attributes.position.needsUpdate = true;
  smoke.geo.attributes.color.needsUpdate = true;
}

export function buildSamuraiRig(style = {}) {
  const {
    armorColor = 0x1b2232,
    accentColor = 0xd4a44a
  } = style;

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // Soft ground shadow so 3D distance (maai) stays readable
  const shadowDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.42, 24),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.34, depthWrite: false })
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.015;
  root.add(shadowDisc);

  // Living, shape-shifting sumi-e smoke swirl with drifting sleeve/arm wisps (no hat, no solid mesh)
  const smoke = buildSmokeBody(112, false);
  body.add(smoke.points);

  // Floating Katana stands cleanly IN FRONT of the smoke swirl
  const swordPivot = new THREE.Group();
  swordPivot.position.set(0, 1.24, 0.38);
  body.add(swordPivot);

  const katana = buildKatana({
    accentColor,
    bladeColor: 0xf4f8ff,
    wrapColor: armorColor
  });
  katana.group.scale.setScalar(1.16);
  katana.group.position.set(0, -0.12, 0);
  swordPivot.add(katana.group);

  return {
    root,
    body,
    smoke,
    swordPivot,
    katana
  };
}

export class DuelScene {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.localClippingEnabled = true;

    this.slicedRemains = [];

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0d101b);
    this.scene.fog = new THREE.FogExp2(0x131522, 0.048);

    // Portrait-friendly FOV
    this.baseFov = window.innerHeight > window.innerWidth ? 60 : 50;
    this.camera = new THREE.PerspectiveCamera(this.baseFov, window.innerWidth / window.innerHeight, 0.08, 90);
    this.scene.add(this.camera);

    this.sparks = new SparkSystem(this.scene);
    this.playerRibbon = new SlashRibbon(this.scene, 0xfff3d4, 14);
    this.enemyRibbon = new SlashRibbon(this.scene, 0xff9b7a, 14);

    this.lanternLights = [];
    this.bambooStalks = [];
    this.petals = null;
    this.time = 0;
    this.lookYaw = Math.PI; // smoothly tracks yaw toward active rival without snapping
    this.lookPitch = -0.06;
    this.cameraInitialized = false;

    this._buildEnvironment();
    this._buildPlayerWeapon();

    this.enemyRig = null;
    this.setOpponentStyle({});

    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.baseFov = h > w ? 60 : 50;
    this.camera.fov = this.baseFov;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  _buildSteelEnvMap() {
    // High-contrast cool silver/chrome studio reflection dome (no golden/yellow cast on steel!)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new THREE.Scene();

    const domeGeo = new THREE.SphereGeometry(20, 24, 16);
    const envCanvas = document.createElement('canvas');
    envCanvas.width = 512;
    envCanvas.height = 256;
    const ctx = envCanvas.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0.0, '#182438');
    g.addColorStop(0.24, '#7d98c4');
    g.addColorStop(0.38, '#eef5ff'); // bright cool-silver upper gleam band
    g.addColorStop(0.46, '#2a3852');
    g.addColorStop(0.56, '#dce8fa'); // crisp horizon chrome reflection strip
    g.addColorStop(0.68, '#1b2230');
    g.addColorStop(1.0, '#0c1018');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 256);

    // Crisp white-silver specular reflection streaks all around the dome
    ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
    ctx.fillRect(40, 58, 95, 28);
    ctx.fillRect(210, 44, 120, 34);
    ctx.fillRect(380, 62, 95, 26);
    ctx.fillStyle = 'rgba(220, 238, 255, 0.85)';
    ctx.fillRect(110, 124, 140, 22);
    ctx.fillRect(310, 118, 130, 24);

    const envTex = new THREE.CanvasTexture(envCanvas);
    envTex.colorSpace = THREE.SRGBColorSpace;
    const domeMat = new THREE.MeshBasicMaterial({ map: envTex, side: THREE.BackSide });
    envScene.add(new THREE.Mesh(domeGeo, domeMat));

    this.scene.environment = pmrem.fromScene(envScene, 0.015).texture;
    pmrem.dispose();
  }

  _buildEnvironment() {
    this._buildSteelEnvMap();

    // Lighting
    const hemi = new THREE.HemisphereLight(0x90a4d4, 0x3d2e28, 1.35);
    this.scene.add(hemi);

    const moonLight = new THREE.DirectionalLight(0xffcb8c, 2.0);
    moonLight.position.set(8, 13, -12);
    moonLight.castShadow = true;
    moonLight.shadow.mapSize.set(1024, 1024);
    moonLight.shadow.camera.near = 1;
    moonLight.shadow.camera.far = 36;
    const d = 10;
    moonLight.shadow.camera.left = -d;
    moonLight.shadow.camera.right = d;
    moonLight.shadow.camera.top = d;
    moonLight.shadow.camera.bottom = -d;
    this.scene.add(moonLight);

    this.moonLight = moonLight;

    // Cool front-side specular rim light so both samurai armor and blades gleam clearly
    const rim = new THREE.DirectionalLight(0x9bc0ff, 1.35);
    rim.position.set(-6, 7, 11);
    this.scene.add(rim);

    // Crisp cool-white camera-mounted steel specular key light so the beveled ridge gleams ice-silver
    const camFill = new THREE.PointLight(0xeef6ff, 2.4, 6.5, 1.2);
    camFill.position.set(0.45, 0.55, 0.15);
    this.camera.add(camFill);

    // Low dusk moon (gradually deepens into blood-moon night as kills accumulate)
    this.moonMat = new THREE.MeshBasicMaterial({ color: 0xf4a95a, fog: false });
    const moon = new THREE.Mesh(new THREE.CircleGeometry(4.2, 32), this.moonMat);
    moon.position.set(0, 7.2, -32);
    this.scene.add(moon);

    this.haloMoonMat = new THREE.MeshBasicMaterial({ color: 0xc95238, transparent: true, opacity: 0.22, fog: false });
    const halo = new THREE.Mesh(new THREE.CircleGeometry(7.6, 32), this.haloMoonMat);
    halo.position.set(0, 7.2, -32.2);
    this.scene.add(halo);

    // Pre-allocated dusk -> blood-moon palette colors
    this._cBgDusk = new THREE.Color(0x0d101b);
    this._cBgBlood = new THREE.Color(0x0a050a);
    this._cFogDusk = new THREE.Color(0x131522);
    this._cFogBlood = new THREE.Color(0x1c0a10);
    this._cMoonDusk = new THREE.Color(0xf4a95a);
    this._cMoonBlood = new THREE.Color(0xcf3828);
    this._cLightDusk = new THREE.Color(0xffcb8c);
    this._cLightBlood = new THREE.Color(0xe06a58);
    this._cBladeClean = new THREE.Color(0xf5f8ff);
    this._cBladeBlood = new THREE.Color(0x9e3638);
    this._cEmissiveClean = new THREE.Color(0x3b4d68);
    this._cEmissiveBlood = new THREE.Color(0x5c1418);

    // Ground courtyard with procedural gravel/stone canvas texture
    const gCanvas = document.createElement('canvas');
    gCanvas.width = 512;
    gCanvas.height = 512;
    const ctx = gCanvas.getContext('2d');
    ctx.fillStyle = '#1b1d24';
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 6500; i++) {
      const v = 22 + Math.floor(Math.random() * 28);
      ctx.fillStyle = `rgb(${v},${v},${v + 6})`;
      ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
    }
    // Subtle concentric Zen rake rings
    ctx.strokeStyle = 'rgba(230,210,180,0.06)';
    ctx.lineWidth = 2;
    for (let r = 30; r < 250; r += 16) {
      ctx.beginPath();
      ctx.arc(256, 256, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    const gTex = new THREE.CanvasTexture(gCanvas);
    gTex.wrapS = gTex.wrapT = THREE.RepeatWrapping;
    gTex.repeat.set(4, 4);

    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(32, 48),
      new THREE.MeshStandardMaterial({ map: gTex, roughness: 0.94, metalness: 0.06 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Persistent 1:1 dark arterial blood decal layer over the gravel courtyard (-10..+10m)
    this.bloodCanvas = document.createElement('canvas');
    this.bloodCanvas.width = 1024;
    this.bloodCanvas.height = 1024;
    this.bloodCtx = this.bloodCanvas.getContext('2d');
    this.bloodTex = new THREE.CanvasTexture(this.bloodCanvas);
    this.bloodTex.colorSpace = THREE.SRGBColorSpace;
    const bloodPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(20, 20),
      new THREE.MeshBasicMaterial({
        map: this.bloodTex,
        transparent: true,
        depthWrite: false
      })
    );
    bloodPlane.rotation.x = -Math.PI / 2;
    bloodPlane.position.y = 0.012;
    this.scene.add(bloodPlane);

    // Dueling ring border
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(7.2, 7.42, 64),
      new THREE.MeshBasicMaterial({ color: 0xd4a454, transparent: true, opacity: 0.38, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.01;
    this.scene.add(ring);

    // Torii gate silhouette in background
    const torii = new THREE.Group();
    const toriiMat = new THREE.MeshStandardMaterial({ color: 0x3b1718, roughness: 0.78 });
    const postGeo = new THREE.CylinderGeometry(0.18, 0.22, 4.6, 10);
    const pL = new THREE.Mesh(postGeo, toriiMat);
    pL.position.set(-2.1, 2.3, 0);
    const pR = new THREE.Mesh(postGeo, toriiMat);
    pR.position.set(2.1, 2.3, 0);
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.32, 0.36), toriiMat);
    topBar.position.set(0, 4.55, 0);
    const subBar = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.22, 0.24), toriiMat);
    subBar.position.set(0, 3.85, 0);
    torii.add(pL, pR, topBar, subBar);
    torii.position.set(0, 0, -14.5);
    this.scene.add(torii);

    // Stone Lanterns (Toro) around ring
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x2f333e, roughness: 0.9 });
    const lanternAngles = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75];
    for (const a of lanternAngles) {
      const lx = Math.cos(a) * 8.4;
      const lz = Math.sin(a) * 8.4;
      const lGroup = new THREE.Group();
      lGroup.position.set(lx, 0, lz);
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 1.35, 6), stoneMat);
      pillar.position.y = 0.675;
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.3, 0.32), new THREE.MeshBasicMaterial({ color: 0xffb85c }));
      box.position.y = 1.5;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.28, 6), stoneMat);
      roof.position.y = 1.8;
      lGroup.add(pillar, box, roof);
      this.scene.add(lGroup);

      const light = new THREE.PointLight(0xff9c42, 2.2, 9.5, 1.8);
      light.position.set(lx, 1.55, lz);
      this.scene.add(light);
      this.lanternLights.push({ light, phase: Math.random() * 10 });
    }

    // Bamboo silhouettes around perimeter
    const bambooMat = new THREE.MeshStandardMaterial({ color: 0x16221c, roughness: 0.8 });
    for (let i = 0; i < 42; i++) {
      const angle = (i / 42) * Math.PI * 2 + (Math.random() - 0.5) * 0.12;
      const rad = 10.2 + Math.random() * 7.5;
      const height = 5.5 + Math.random() * 5.5;
      const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.068, height, 6), bambooMat);
      stalk.position.set(Math.cos(angle) * rad, height * 0.5, Math.sin(angle) * rad);
      stalk.rotation.z = (Math.random() - 0.5) * 0.08;
      this.scene.add(stalk);
      this.bambooStalks.push({ mesh: stalk, baseZ: stalk.rotation.z, phase: Math.random() * Math.PI * 2 });
    }

    // Floating dusk petals / embers
    const pCount = 90;
    const pPos = new Float32Array(pCount * 3);
    this.petalData = [];
    for (let i = 0; i < pCount; i++) {
      const x = (Math.random() - 0.5) * 20;
      const y = 0.4 + Math.random() * 6.5;
      const z = (Math.random() - 0.5) * 20;
      pPos[i * 3] = x;
      pPos[i * 3 + 1] = y;
      pPos[i * 3 + 2] = z;
      this.petalData.push({ vx: 0.35 + Math.random() * 0.45, vy: -0.22 - Math.random() * 0.25, phase: Math.random() * 6.28 });
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    this.petals = new THREE.Points(
      pGeo,
      new THREE.PointsMaterial({ color: 0xf4b69c, size: 0.075, transparent: true, opacity: 0.65, depthWrite: false })
    );
    this.scene.add(this.petals);
  }

  _buildPlayerWeapon() {
    this.playerWeaponAnchor = new THREE.Group();
    this.camera.add(this.playerWeaponAnchor);

    this.playerKatana = buildKatana({
      accentColor: 0xe3b154,
      bladeColor: 0xf8fbff,
      wrapColor: 0x161922,
      isPlayer: true
    });
    this.playerWeaponAnchor.add(this.playerKatana.group);
    // Default chudan framing
    this.playerWeaponAnchor.position.set(0.26, -0.34, -0.68);
  }

  setOpponentStyle(style) {
    this.currentStyle = style || {};
    if (this.enemyRig) {
      this.scene.remove(this.enemyRig.root);
    }
    this.enemyRig = buildSamuraiRig(this.currentStyle);
    this.scene.add(this.enemyRig.root);

    if (this.waitingLineGroup) this.scene.remove(this.waitingLineGroup);
    this.waitingLineGroup = new THREE.Group();
    this.waitingMeshes = [];
    this.scene.add(this.waitingLineGroup);

    if (this.fallenGroup) this.scene.remove(this.fallenGroup);
    this.fallenGroup = new THREE.Group();
    this.fallenCount = 0;
    this.scene.add(this.fallenGroup);

    // Clear any lingering dispersed smoke on reset
    for (const s of this.slicedRemains) {
      this.scene.remove(s.root);
    }
    this.slicedRemains = [];

    this.playerRibbon.clear();
    this.enemyRibbon.clear();
    this.clearBlood();
    this.cameraInitialized = false;
  }

  clearBlood() {
    if (!this.bloodCtx) return;
    this.bloodCtx.clearRect(0, 0, this.bloodCanvas.width, this.bloodCanvas.height);
    this.bloodTex.needsUpdate = true;
  }

  addBloodSplatter(worldX, worldZ, dirX = 0, dirZ = 1, intensity = 1.0) {
    if (!this.bloodCtx) return;
    const ctx = this.bloodCtx;
    const size = this.bloodCanvas.width;
    const cx = ((worldX + 10) / 20) * size;
    const cy = ((worldZ + 10) / 20) * size;
    const baseAngle = Math.atan2(dirZ, dirX);

    // 1. Deep, dark wet arterial pool (only on substantial/lethal cuts; grazing cuts leave just small drops)
    if (intensity >= 0.7) {
      const poolR = (16 + Math.random() * 14) * intensity;
      const grad = ctx.createRadialGradient(cx, cy, poolR * 0.08, cx, cy, poolR);
      grad.addColorStop(0, `rgba(42, 2, 4, ${Math.min(0.95, 0.82 * intensity)})`);
      grad.addColorStop(0.55, `rgba(72, 4, 7, ${Math.min(0.88, 0.68 * intensity)})`);
      grad.addColorStop(1, 'rgba(48, 2, 5, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, poolR, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Crisp dark-crimson directional spray streaks & fine droplets (never washed-out pink)
    const drops = Math.floor(6 + 18 * intensity);
    for (let i = 0; i < drops; i++) {
      const spread = (Math.random() - 0.5) * 1.25;
      const a = baseAngle + spread;
      const dist = (6 + Math.random() * 78) * intensity;
      const dx = cx + Math.cos(a) * dist;
      const dy = cy + Math.sin(a) * dist;
      const rx = (1.6 + Math.random() * 4.4) * Math.sqrt(intensity);
      const ry = rx * (0.32 + Math.random() * 0.42);
      const dark = Math.random() < 0.55;

      ctx.save();
      ctx.translate(dx, dy);
      ctx.rotate(a);
      ctx.fillStyle = dark
        ? `rgba(44, 2, 5, ${0.72 + Math.random() * 0.24})`
        : `rgba(86, 5, 9, ${0.65 + Math.random() * 0.25})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    this.bloodTex.needsUpdate = true;
  }

  clearEnemyScars() {
    if (!this.enemyRig || !this.enemyRig.smoke) return;
    for (const p of this.enemyRig.smoke.particles) {
      p.ox = p.oy = p.oz = 0;
      p.vx = p.vy = p.vz = 0;
      p.crimson = 0;
    }
  }

  addGlanceScar(slashAngle) {
    if (!this.enemyRig || !this.enemyRig.smoke) return;
    // Localized grazing wound: only part & subtly redden the narrow band of smoke where the blade grazed
    const dx = Math.cos(slashAngle);
    const dy = -Math.sin(slashAngle);
    const nx = -dy;
    const ny = dx;
    const pos = this.enemyRig.smoke.geo.attributes.position.array;

    for (let i = 0; i < this.enemyRig.smoke.particles.length; i++) {
      const p = this.enemyRig.smoke.particles[i];
      const px = pos[i * 3];
      const py = pos[i * 3 + 1] - 1.06;
      // Perpendicular distance from the grazing slash line across the torso
      const perpDist = Math.abs(px * nx + py * ny);
      if (perpDist < 0.20) {
        const proximity = 1 - perpDist / 0.20;
        const side = (px * nx + py * ny) >= 0 ? 1 : -1;
        p.vx += (side * nx * 1.4 - dx * 0.8) * proximity;
        p.vy += (side * ny * 1.4 + dy * 0.6) * proximity;
        p.vz += (Math.random() - 0.5) * 0.9 * proximity;
        p.crimson = Math.max(p.crimson, 0.55 * proximity);
      }
    }
  }

  spawnSlicedMantle(worldX, worldZ, yaw, slashAngle) {
    // Pixel-exact surgical slice through the swirling smoke using opposing WebGL clipping planes!
    // Even soft smoke puffs are sliced razor-straight along your exact cut line as if solid.
    const camRight = new THREE.Vector3();
    const camUp = new THREE.Vector3();
    const camFwd = new THREE.Vector3();
    this.camera.matrixWorld.extractBasis(camRight, camUp, camFwd);
    camFwd.negate();

    const dx = Math.cos(slashAngle);
    const dy = -Math.sin(slashAngle);
    const cutDir = new THREE.Vector3()
      .addScaledVector(camRight, dx)
      .addScaledVector(camUp, dy)
      .normalize();
    const cutNormal = new THREE.Vector3().crossVectors(cutDir, camFwd).normalize();
    if (cutNormal.y < 0) cutNormal.negate();

    const cutOrigin = new THREE.Vector3(worldX, 1.06, worldZ);
    const upperPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(cutNormal, cutOrigin);
    const lowerPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(cutNormal.clone().negate(), cutOrigin);

    const srcArr = this.enemyRig?.smoke?.geo?.attributes?.position?.array;
    const count = srcArr ? Math.floor(srcArr.length / 3) : 112;
    const basePos = new Float32Array(count * 3);
    const baseCol = new Float32Array(count * 3);
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);

    for (let i = 0; i < count; i++) {
      let lx, ly, lz;
      if (srcArr) {
        lx = srcArr[i * 3];
        ly = srcArr[i * 3 + 1];
        lz = srcArr[i * 3 + 2];
      } else {
        const a = Math.random() * Math.PI * 2;
        lx = Math.cos(a) * 0.25;
        ly = 0.1 + Math.random() * 1.5;
        lz = Math.sin(a) * 0.22;
      }
      const wx = worldX + lx * cosY + lz * sinY;
      const wy = ly;
      const wz = worldZ - lx * sinY + lz * cosY;

      basePos[i * 3] = wx;
      basePos[i * 3 + 1] = wy;
      basePos[i * 3 + 2] = wz;

      // Subtle crimson tint right along the surgical cut seam
      const signedD = (wx - cutOrigin.x) * cutNormal.x + (wy - cutOrigin.y) * cutNormal.y + (wz - cutOrigin.z) * cutNormal.z;
      const seamHot = Math.abs(signedD) < 0.14 ? 0.55 : 0;
      baseCol[i * 3] = 0.22 + seamHot * 0.65;
      baseCol[i * 3 + 1] = 0.24 * (1 - seamHot * 0.5);
      baseCol[i * 3 + 2] = 0.34 * (1 - seamHot * 0.5);
    }

    const sharedGeo = new THREE.BufferGeometry();
    sharedGeo.setAttribute('position', new THREE.BufferAttribute(basePos, 3));
    sharedGeo.setAttribute('color', new THREE.BufferAttribute(baseCol, 3));

    const upperMat = new THREE.PointsMaterial({
      size: 0.50,
      map: getSmokePuffTexture(),
      vertexColors: true,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      clippingPlanes: [upperPlane]
    });
    const lowerMat = new THREE.PointsMaterial({
      size: 0.50,
      map: getSmokePuffTexture(),
      vertexColors: true,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      clippingPlanes: [lowerPlane]
    });

    const upperPts = new THREE.Points(sharedGeo, upperMat);
    const lowerPts = new THREE.Points(sharedGeo, lowerMat);
    upperPts.frustumCulled = false;
    lowerPts.frustumCulled = false;

    const root = new THREE.Group();
    root.add(upperPts, lowerPts);
    this.scene.add(root);

    // Rigid cohesive slide along the exact cut plane (like slicing solid marble/ink!)
    const upperVel = cutDir.clone().multiplyScalar(0.85).addScaledVector(cutNormal, 0.72);
    const lowerVel = cutNormal.clone().multiplyScalar(-0.34).addScaledVector(cutDir, -0.18);

    this.slicedRemains.push({
      root,
      upperPts,
      lowerPts,
      upperMat,
      lowerMat,
      upperPlane,
      lowerPlane,
      upperVel,
      lowerVel,
      age: 0,
      maxAge: 1.45
    });
  }

  _updateSlicedRemains(dt) {
    for (let i = this.slicedRemains.length - 1; i >= 0; i--) {
      const s = this.slicedRemains[i];
      s.age += dt;
      if (s.age >= s.maxAge) {
        this.scene.remove(s.root);
        this.slicedRemains.splice(i, 1);
        continue;
      }

      // Brief 110ms Kurosawa zanshin pause, then the two razor-cut smoke halves slide cleanly apart
      if (s.age > 0.11) {
        const damp = Math.pow(0.45, dt);
        const ux = s.upperVel.x * dt;
        const uy = s.upperVel.y * dt;
        const uz = s.upperVel.z * dt;
        s.upperPts.position.x += ux;
        s.upperPts.position.y += uy;
        s.upperPts.position.z += uz;
        s.upperPlane.translate(new THREE.Vector3(ux, uy, uz));
        s.upperVel.multiplyScalar(damp);

        const lx = s.lowerVel.x * dt;
        const ly = s.lowerVel.y * dt;
        const lz = s.lowerVel.z * dt;
        s.lowerPts.position.x += lx;
        s.lowerPts.position.y += ly;
        s.lowerPts.position.z += lz;
        s.lowerPlane.translate(new THREE.Vector3(lx, ly, lz));
        s.lowerVel.multiplyScalar(damp);
      }

      // Hold opacity cleanly during the slide, then dissolve softly at the end
      const fade = s.age < 0.65 ? 1.0 : Math.max(0, 1 - (s.age - 0.65) / (s.maxAge - 0.65));
      s.upperMat.opacity = fade * 0.78;
      s.lowerMat.opacity = fade * 0.78;
    }
  }

  _syncLineVisuals(state) {
    // Sync waiting line of samurai behind the active challenger
    const want = state.waitingLine ? state.waitingLine.length : 0;
    if (this.waitingMeshes.length !== want) {
      while (this.waitingLineGroup.children.length > 0) {
        this.waitingLineGroup.remove(this.waitingLineGroup.children[0]);
      }
      this.waitingMeshes = [];
      for (let i = 0; i < want; i++) {
        const g = new THREE.Group();
        const smoke = buildSmokeBody(44, true);
        g.add(smoke.points);

        const k = buildKatana({
          accentColor: this.currentStyle.accentColor || 0xd4a44a,
          bladeColor: 0xcbd6e6,
          wrapColor: this.currentStyle.armorColor || 0x20293d
        });
        k.group.scale.setScalar(1.02);
        k.group.position.set(0.12, 1.18, 0.34);
        k.group.rotation.set(0.55, -0.06, -0.08);
        g.add(k.group);

        this.waitingLineGroup.add(g);
        this.waitingMeshes.push({ group: g, blade: k.group, smoke, phase: i * 1.3 });
      }
    }

    for (let i = 0; i < want; i++) {
      const w = state.waitingLine[i];
      const m = this.waitingMeshes[i];
      m.group.position.set(w.x, Math.sin(this.time * 2.1 + m.phase) * 0.035, w.z);
      m.group.rotation.y = Math.atan2(state.player.x - w.x, state.player.z - w.z);
      if (m.smoke) updateSmokeBody(m.smoke, 0.016, this.time + m.phase);
    }

    // Sync fallen blades embedded tip-first in the courtyard gravel (accumulating field!)
    const fallen = state.fallenBlades || [];
    while (this.fallenCount < fallen.length) {
      const f = fallen[this.fallenCount];
      const k = buildKatana({
        accentColor: this.currentStyle.accentColor || 0xd4a44a,
        bladeColor: 0xaab4c4,
        wrapColor: this.currentStyle.armorColor || 0x20293d
      });
      // Slight natural tilt variation so the graveyard of blades looks organic
      const tilt = (Math.random() - 0.5) * 0.24;
      k.group.position.set(f.x, 0.72, f.z);
      k.group.rotation.set(Math.PI - 0.16 + tilt, f.yaw, 0.14 + tilt * 0.5);
      this.fallenGroup.add(k.group);
      this.fallenCount++;
    }
  }

  updateVisuals(dt, state) {
    this.time += dt;

    // Dynamic dusk -> blood-moon night progression as kills climb
    const duskT = Math.min(1, (state.kills || 0) / 14);
    this.scene.background.lerpColors(this._cBgDusk, this._cBgBlood, duskT);
    this.scene.fog.color.lerpColors(this._cFogDusk, this._cFogBlood, duskT);
    this.moonMat.color.lerpColors(this._cMoonDusk, this._cMoonBlood, duskT);
    this.haloMoonMat.opacity = 0.22 + duskT * 0.16;
    this.moonLight.color.lerpColors(this._cLightDusk, this._cLightBlood, duskT);

    // Subtle crimson blood sheen on player's katana blade after clean cuts
    const blood = Math.max(0, Math.min(1, state.player.bladeBlood || 0));
    this.playerKatana.bladeMat.color.lerpColors(this._cBladeClean, this._cBladeBlood, blood * 0.65);
    this.playerKatana.bladeMat.emissive.lerpColors(this._cEmissiveClean, this._cEmissiveBlood, blood * 0.7);

    // Flicker lanterns & sway bamboo
    for (const l of this.lanternLights) {
      l.light.intensity = 2.0 + Math.sin(this.time * 5.2 + l.phase) * 0.25 + Math.sin(this.time * 13.7 + l.phase) * 0.1;
    }
    for (const b of this.bambooStalks) {
      b.mesh.rotation.z = b.baseZ + Math.sin(this.time * 0.9 + b.phase) * 0.024;
    }

    // Drift petals
    const pArr = this.petals.geometry.attributes.position.array;
    for (let i = 0; i < this.petalData.length; i++) {
      const d = this.petalData[i];
      pArr[i * 3] += (d.vx + Math.sin(this.time + d.phase) * 0.15) * dt;
      pArr[i * 3 + 1] += d.vy * dt;
      pArr[i * 3 + 2] += Math.cos(this.time * 0.7 + d.phase) * 0.18 * dt;
      if (pArr[i * 3 + 1] < 0.05) {
        pArr[i * 3 + 1] = 6.2;
        pArr[i * 3] = (Math.random() - 0.5) * 18;
        pArr[i * 3 + 2] = (Math.random() - 0.5) * 18;
      }
    }
    this.petals.geometry.attributes.position.needsUpdate = true;

    // Update camera position & smoothly spin gaze toward active rival (no instant teleport snap!)
    const p = state.player;
    const e = state.enemy;
    const moveMag = Math.hypot(p.vx, p.vz);
    const bob = state.finished ? 0 : Math.sin(this.time * 10.5) * Math.min(moveMag, 3.5) * 0.014;
    const shakeX = (Math.random() - 0.5) * state.cameraShake * 0.12;
    const shakeY = (Math.random() - 0.5) * state.cameraShake * 0.12;

    const dxLook = e.x - p.x;
    const dzLook = e.z - p.z;
    const horizDist = Math.max(0.01, Math.hypot(dxLook, dzLook));
    const desiredYaw = Math.atan2(dxLook, dzLook);
    const desiredPitch = Math.atan2(1.32 - 1.56, horizDist);

    if (!this.cameraInitialized) {
      this.lookYaw = desiredYaw;
      this.lookPitch = desiredPitch;
      this.cameraInitialized = true;
    } else {
      // Shortest angular delta so the camera spins smoothly around to the next opponent
      let dYaw = desiredYaw - this.lookYaw;
      while (dYaw > Math.PI) dYaw -= Math.PI * 2;
      while (dYaw < -Math.PI) dYaw += Math.PI * 2;

      // Slower, deliberate cinematic turn when acquiring the next samurai; responsive tracking during duel
      const turnSpeed = state.targetSwitchTimer > 0 ? 3.4 : 9.5;
      const alpha = 1 - Math.exp(-turnSpeed * dt);
      this.lookYaw += dYaw * alpha;
      this.lookPitch += (desiredPitch - this.lookPitch) * alpha;
    }

    const lookDirX = Math.sin(this.lookYaw) * Math.cos(this.lookPitch);
    const lookDirY = Math.sin(this.lookPitch);
    const lookDirZ = Math.cos(this.lookYaw) * Math.cos(this.lookPitch);

    if (state.finished && p.hp <= 0) {
      // Collapse viewport to the gravel as if really slain (gravity drop + side roll + thud settle)
      const t = Math.min(1, state.deathT || 0);
      let fall;
      if (t < 0.76) {
        const u = t / 0.76;
        fall = u * u * (2.2 - 1.2 * u);
      } else {
        const u = (t - 0.76) / 0.24;
        fall = 1.0 - Math.sin(u * Math.PI) * 0.045;
      }
      const side = state.deathSide || 1;
      const camY = 1.56 * (1 - fall) + 0.16 * fall;
      const camX = p.x + shakeX + side * fall * 0.24;
      const camZ = p.z;

      this.camera.position.set(camX, camY + shakeY, camZ);
      this.camera.lookAt(camX + lookDirX * 3, camY + (lookDirY + fall * 0.18) * 3, camZ + lookDirZ * 3);
      this.camera.rotateZ(side * fall * 1.18);
    } else {
      // Subtle whole-body torso torque & dip when driving a katana cut
      let bodyDip = 0;
      let bodyRoll = 0;
      if (p.action === 'slash') {
        const drive = Math.sin(Math.max(0, (p.actionT - 0.18) / 0.82) * Math.PI);
        bodyDip = -drive * 0.048;
        bodyRoll = -Math.cos(p.slashAngle) * drive * 0.055;
      }
      const camX = p.x + shakeX;
      const camY = 1.56 + bob + bodyDip + shakeY;
      const camZ = p.z;
      this.camera.position.set(camX, camY, camZ);
      this.camera.lookAt(camX + lookDirX * 3, camY + lookDirY * 3, camZ + lookDirZ * 3);
      if (bodyRoll !== 0) this.camera.rotateZ(bodyRoll);
    }

    // Dynamic FOV kick on charge/lunge
    const targetFov = this.baseFov + p.lungeBoost * 8.0 - state.parryZoom * 5.0;
    this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 12);
    this.camera.updateProjectionMatrix();

    // Update First-Person Player Katana
    this._updatePlayerKatana(dt, state);

    // Update Rival Samurai Rig, Waiting Line & Sliced Remains
    this._updateEnemyRig(dt, state);
    this._syncLineVisuals(state);
    this._updateSlicedRemains(dt);

    // Update 3D Sparks
    this.sparks.update(dt);

    // Update Slash Ribbons
    const pBase = new THREE.Vector3();
    const pTip = new THREE.Vector3();
    this.playerKatana.baseAnchor.getWorldPosition(pBase);
    this.playerKatana.tipAnchor.getWorldPosition(pTip);
    const pSlashing = p.action === 'slash' && p.actionT >= (p.chamberFrac || 0.2) && p.actionT < 0.94;
    this.playerRibbon.sample(pBase, pTip, pSlashing, p.lungeBoost > 0.25 ? 0xffd37a : 0xeaf4ff);

    const eBase = new THREE.Vector3();
    const eTip = new THREE.Vector3();
    this.enemyRig.katana.baseAnchor.getWorldPosition(eBase);
    this.enemyRig.katana.tipAnchor.getWorldPosition(eTip);
    const eSlashing = e.state === 'strike';
    this.enemyRibbon.sample(eBase, eTip, eSlashing, 0xff7b5c);

    this.renderer.render(this.scene, this.camera);
  }

  _updatePlayerKatana(dt, state) {
    const p = state.player;
    const anchor = this.playerWeaponAnchor;
    const k = this.playerKatana.group;

    const bloodLoss = Math.max(0, 1 - (p.maxStamina ?? 100) / 100);
    const exhaustion = Math.max(0, 1 - (p.stamina ?? 100) / 45);
    const strain = Math.min(1, exhaustion * 0.6 + bloodLoss * 0.65);
    const idleSway = Math.sin(this.time * (2.2 + strain * 1.4)) * (0.012 + strain * 0.016);

    if (state.finished && p.hp <= 0) {
      const drop = Math.min(1, (state.deathT || 0) * 1.35);
      const tx = 0.25 + drop * 0.3;
      const ty = -0.64 - drop * 0.55;
      const tz = -0.34 - drop * 0.2;
      const targetQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.44 - drop * 0.9, 0.08, 0.1 + drop * 1.1));
      const rate = Math.min(1, dt * 8);
      anchor.position.x += (tx - anchor.position.x) * rate;
      anchor.position.y += (ty - anchor.position.y) * rate;
      anchor.position.z += (tz - anchor.position.z) * rate;
      k.quaternion.slerp(targetQuat, rate);
      return;
    }

    const tip = p.tip || { x: 0.08, y: 0.16 };
    const planeZ = -0.82 - p.lungeBoost * 0.10;
    const halfH = Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5)) * Math.abs(planeZ);
    const halfW = halfH * this.camera.aspect;

    let hiltX, hiltY, hiltZ, bladeDir;

    if (p.action === 'slash') {
      // Full 143° visible katana arc in the exact swipe direction (dx, dy):
      // Top -> Bottom: blade lifts straight UP overhead and chops 143° all the way DOWN!
      // Top-Left -> Bottom-Right: blade lifts UP-LEFT and cleaves 143° all the way DOWN-RIGHT!
      const dx = Math.cos(p.slashAngle);
      const dy = -Math.sin(p.slashAngle); // 3D +Y is up
      const cf = p.chamberFrac || 0.22;

      let s;
      if (p.actionT < cf) {
        // Chamber: lift/draw blade cleanly to the start side (-1.0)
        const u = Math.min(1, p.actionT / cf);
        s = -0.55 - Math.sin(u * Math.PI * 0.5) * 0.45; // -> -1.0
      } else {
        // Cleave: accelerate through 143° from start (-1.0) -> end (+1.0)
        const u = Math.min(1, (p.actionT - cf) / Math.max(0.01, 1 - cf));
        const ease = 1 - Math.pow(1 - u, 2.3);
        s = -1.0 + ease * 2.0; // -1.0 -> +1.0
      }

      const swingAngle = s * 1.25; // -72° -> +72° (143° total sweep)
      const sinA = Math.sin(swingAngle);
      const cosA = Math.cos(swingAngle);

      // Keep pivot cleanly inside the frustum at z ~ -0.78 so the entire overhead/diagonal arc is unmistakable
      hiltX = dx * s * halfW * 0.52;
      hiltY = dy * s * halfH * 0.52 - 0.08;
      hiltZ = -0.74 - cosA * 0.14;

      bladeDir = new THREE.Vector3(dx * sinA, dy * sinA, -cosA).normalize();
    } else if (p.action === 'thrust') {
      const t = Math.min(1, p.actionT);
      const poke = t < 0.22 ? -(t / 0.22) * 0.14 : Math.sin(((t - 0.22) / 0.78) * Math.PI);
      hiltX = 0.04;
      hiltY = -halfH * 0.68 + poke * 0.12;
      hiltZ = -0.42 - poke * 0.46;
      bladeDir = new THREE.Vector3(-0.04, 0.22, -0.97).normalize();
    } else if (p.action === 'parryRecoil') {
      const bounce = Math.sin(Math.min(1, p.actionT) * Math.PI);
      hiltX = 0.08;
      hiltY = -halfH * 0.72 + bounce * 0.14;
      hiltZ = -0.42 + bounce * 0.10;
      bladeDir = new THREE.Vector3(tip.x * 0.45, 0.48 + bounce * 0.25, -0.78).normalize();
    } else if (p.guardActive) {
      // Visible defensive guard: upright vertical steel on left/right/center, horizontal overhead at top
      const gx = p.guardOffsetX || 0;
      const gy = p.guardOffsetY || 0;
      if (Math.abs(p.guardBladeAngle) > 1.0) {
        // Horizontal overhead guard (against Shomen)
        hiltX = -0.34;
        hiltY = 0.20;
        hiltZ = -0.62;
        bladeDir = new THREE.Vector3(0.95, 0.08, -0.28).normalize();
      } else {
        // Upright defensive steel positioned on the side you're guarding (blocks Yoko side swipes!)
        hiltX = gx * halfW * 0.55;
        hiltY = -halfH * 0.72 + gy * 0.14;
        hiltZ = -0.58;
        bladeDir = new THREE.Vector3(-Math.sin(p.guardBladeAngle) * 0.55, 0.92, -0.32).normalize();
      }
    } else {
      // Chudan / Brush rest: hilt rests low at waist, blade tip tracks p.tip smoothly
      hiltX = -tip.x * 0.06;
      hiltY = -halfH * 0.92 - 0.10 - strain * 0.05;
      hiltZ = -0.32;
      const tipX = tip.x * halfW * 0.95;
      const tipY = tip.y * halfH * 0.85 + idleSway - strain * 0.08;
      bladeDir = new THREE.Vector3(tipX - hiltX, tipY - hiltY, planeZ - hiltZ).normalize();
    }

    const targetQuat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), bladeDir);
    const baseRate = p.action === 'slash' ? 34 : p.action === 'thrust' ? 20 : 10;
    const rate = Math.min(1, dt * baseRate * (1 - strain * 0.24));

    anchor.position.x += (hiltX - anchor.position.x) * rate;
    anchor.position.y += (hiltY - anchor.position.y) * rate;
    anchor.position.z += (hiltZ - anchor.position.z) * rate;
    k.quaternion.slerp(targetQuat, rate);
  }

  _updateEnemyRig(dt, state) {
    const e = state.enemy;
    const p = state.player;
    const rig = this.enemyRig;

    // Hide active rig once defeated so it doesn't overlap the planted blade in fallenGroup
    rig.root.visible = e.state !== 'defeated';
    if (!rig.root.visible) return;

    rig.root.position.set(e.x, 0, e.z);
    // Face player (+Z points toward player, +X points to player's left)
    const yaw = Math.atan2(p.x - e.x, p.z - e.z);
    rig.root.rotation.y = yaw;

    // Living shape-shifting smoke vortex (no hat, pure form from mist)
    const hover = Math.sin(this.time * 2.4) * 0.04;
    if (rig.smoke) {
      updateSmokeBody(rig.smoke, dt, this.time);
    }

    // Target floating katana transform in rival local space (cleanly in front of mask/ink at z ~ 0.38!)
    let sx = 0.06;
    let sy = 1.24 + hover;
    let sz = 0.38;
    let rx = 0.52;
    let ry = -0.18;
    let rz = -0.24;
    let glintOpacity = 0;

    const atk = e.currentAttack;
    const dirX = atk ? Math.cos(atk.angle) : 1;
    const dirY = atk ? Math.sin(atk.angle) : 0.6;

    if (e.state === 'defeated') {
      sx = 0.0;
      sy = 0.72;
      sz = 0.1;
      rx = Math.PI - 0.18;
      ry = 0.3;
      rz = 0.12;
    } else if (e.state === 'parried' || e.state === 'stagger') {
      // Weighted knock-aside along deflection direction, then smooth recovery — no cartoon jitter
      const t = Math.min(1, e.stateT);
      const knock = Math.sin(Math.pow(t, 0.65) * Math.PI);
      const side = e.parryDir || -1;
      const amp = e.state === 'parried' ? 1.0 : 0.62;
      sx = side * 0.56 * amp * knock;
      sy = 1.26 + 0.18 * amp * knock;
      sz = 0.14 - 0.32 * amp * knock;
      rx = 0.45 - 0.68 * amp * knock;
      ry = -side * 0.48 * amp * knock;
      rz = side * 0.92 * amp * knock;
    } else if (e.state === 'windup' && atk) {
      const t = Math.min(1, e.stateT);
      const ease = 1 - Math.pow(1 - t, 2);
      if (atk.isThrust) {
        // Drawn straight back, tip aimed directly at player
        sx = 0.0;
        sy = 1.34;
        sz = -0.34 * ease;
        rx = Math.PI * 0.5;
        ry = 0;
        rz = 0;
      } else {
        // Pull cleanly to the exact origin side of the cut line
        sx = dirX * 0.58 * ease;
        sy = 1.32 + dirY * 0.44 * ease;
        sz = -0.18 * ease;
        rx = 0.25 - dirY * 0.45 * ease;
        ry = dirX * 0.45 * ease;
        rz = (atk.angle - Math.PI * 0.5) * ease;
      }
      glintOpacity = 0;
    } else if (e.state === 'strike' && atk) {
      const t = Math.min(1, e.stateT);
      const ease = 1 - Math.pow(1 - t, 3);
      if (atk.isThrust) {
        const poke = Math.sin(t * Math.PI);
        sx = 0;
        sy = 1.34;
        sz = -0.25 + poke * 1.05;
        rx = Math.PI * 0.5;
        ry = 0;
        rz = 0;
      } else {
        // Whip across the 3D cut plane from origin to end
        const sweep = 1 - ease * 2; // +1 -> -1
        sx = dirX * 0.62 * sweep;
        sy = 1.32 + dirY * 0.46 * sweep;
        sz = 0.14 + Math.sin(t * Math.PI) * 0.48;
        rx = 0.95 + Math.sin(t * Math.PI) * 0.42;
        ry = dirX * 0.5 * sweep;
        rz = (atk.angle - Math.PI * 0.5) - (1 - sweep) * 0.35;
      }
    } else if (e.state === 'deflect') {
      // Physically snap the floating katana across the player's cut line to intercept steel!
      const t = Math.min(1, e.stateT);
      const kick = Math.sin(t * Math.PI);
      sx = 0.0;
      sy = 1.32 + kick * 0.06;
      sz = 0.42 - kick * 0.14;
      rx = 0.22;
      ry = 0.0;
      rz = (e.deflectAngle - Math.PI * 0.5) + kick * 0.18;
      glintOpacity = 0;
    } else if (e.state === 'recover') {
      sx = -0.28;
      sy = 1.05;
      sz = 0.22;
      rx = 0.92;
      ry = 0.2;
      rz = -0.45;
    } else {
      // Classic kenjutsu guard stances expressed purely through the floating blade
      if (e.stance === 'jodan') {
        sx = 0.0;
        sy = 1.72 + hover;
        sz = -0.04;
        rx = -0.32;
        ry = 0;
        rz = 0.08;
      } else if (e.stance === 'hasso') {
        sx = -0.42;
        sy = 1.48 + hover;
        sz = 0.02;
        rx = 0.14;
        ry = 0.22;
        rz = -0.35;
      } else if (e.stance === 'waki') {
        sx = 0.44;
        sy = 1.06 + hover;
        sz = -0.1;
        rx = 0.85;
        ry = -0.3;
        rz = 0.72;
      } else {
        // Chudan (center point aimed at your throat)
        sx = 0.04;
        sy = 1.24 + hover;
        sz = 0.18;
        rx = 0.68;
        ry = -0.06;
        rz = -0.08;
      }
    }

    const rate = Math.min(1, dt * (e.state === 'strike' || e.state === 'deflect' ? 32 : 14));
    const sp = rig.swordPivot;
    sp.position.x += (sx - sp.position.x) * rate;
    sp.position.y += (sy - sp.position.y) * rate;
    sp.position.z += ((sz + 0.24) - sp.position.z) * rate;
    sp.rotation.x += (rx - sp.rotation.x) * rate;
    sp.rotation.y += (ry - sp.rotation.y) * rate;
    sp.rotation.z += (rz - sp.rotation.z) * rate;

    rig.katana.glint.material.opacity = glintOpacity;
  }

  getClashPoint(state) {
    // Midpoint in front of camera between player and rival
    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    return this.camera.position.clone().addScaledVector(dir, Math.min(1.25, state.distance * 0.52)).add(new THREE.Vector3(0, -0.12, 0));
  }
}
