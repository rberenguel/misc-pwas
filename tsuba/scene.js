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

  const glint = createGlintSprite();
  glint.position.set(0.04, 0.84, 0);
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

let _sharedGlintTex = null;
function getGlintTexture() {
  if (_sharedGlintTex) return _sharedGlintTex;
  const glintCanvas = document.createElement('canvas');
  glintCanvas.width = 64;
  glintCanvas.height = 64;
  const gctx = glintCanvas.getContext('2d');
  const grad = gctx.createRadialGradient(32, 32, 1, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.24, 'rgba(255,220,130,0.92)');
  grad.addColorStop(0.55, 'rgba(255,105,65,0.35)');
  grad.addColorStop(1, 'rgba(255,80,50,0)');
  gctx.fillStyle = grad;
  gctx.fillRect(0, 0, 64, 64);
  gctx.strokeStyle = 'rgba(255,248,220,0.9)';
  gctx.lineWidth = 2;
  gctx.beginPath();
  gctx.moveTo(4, 32);
  gctx.lineTo(60, 32);
  gctx.moveTo(32, 4);
  gctx.lineTo(32, 60);
  gctx.stroke();
  _sharedGlintTex = new THREE.CanvasTexture(glintCanvas);
  return _sharedGlintTex;
}

let _sharedLanternTex = null;
function getLanternGlowTexture() {
  if (_sharedLanternTex) return _sharedLanternTex;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, 'rgba(255, 200, 110, 0.72)');
  g.addColorStop(0.4, 'rgba(255, 148, 60, 0.28)');
  g.addColorStop(1, 'rgba(255, 120, 40, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  _sharedLanternTex = new THREE.CanvasTexture(c);
  return _sharedLanternTex;
}

function createGlintSprite() {
  const glintMat = new THREE.SpriteMaterial({
    map: getGlintTexture(),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const glint = new THREE.Sprite(glintMat);
  glint.scale.set(0.55, 0.55, 1);
  return glint;
}

function disposeObject3D(root) {
  if (!root) return;
  const disposedGeo = new Set();
  root.traverse((obj) => {
    if (obj.geometry && !disposedGeo.has(obj.geometry)) {
      disposedGeo.add(obj.geometry);
      obj.geometry.dispose();
    }
    if (obj.material) {
      if (Array.isArray(obj.material)) {
        for (const m of obj.material) m.dispose();
      } else {
        obj.material.dispose();
      }
    }
  });
}

export function buildYari({ accentColor = 0xc8d2de, bladeColor = 0xf4f8ff, wrapColor = 0x2b241d } = {}) {
  const group = new THREE.Group();

  // Long dark lacquered wooden shaft (grip centered at y = 0, butt at -0.82, neck at +1.22)
  const shaftMat = new THREE.MeshStandardMaterial({
    color: wrapColor,
    roughness: 0.78,
    metalness: 0.14
  });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.018, 2.04, 8), shaftMat);
  shaft.position.y = 0.20;
  group.add(shaft);

  const metalAccent = new THREE.MeshStandardMaterial({
    color: accentColor,
    roughness: 0.32,
    metalness: 0.86
  });

  // Iron end-cap (ishizuki)
  const buttCap = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.014, 0.09, 8), metalAccent);
  buttCap.position.y = -0.83;
  group.add(buttCap);

  // Metal ferrule collar + dark crimson binding bands right below the spearhead
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.019, 0.11, 10), metalAccent);
  collar.position.y = 1.22;
  group.add(collar);

  const bandMat = new THREE.MeshStandardMaterial({ color: 0x7d1c1e, roughness: 0.72, metalness: 0.1 });
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.023, 0.07, 10), bandMat);
  band.position.y = 1.12;
  group.add(band);

  // Gleaming tapered diamond-section silver spearhead
  const bladeMat = new THREE.MeshPhysicalMaterial({
    color: bladeColor,
    metalness: 0.86,
    roughness: 0.18,
    roughnessMap: getHamonRoughnessTexture(),
    clearcoat: 0.55,
    clearcoatRoughness: 0.06,
    reflectivity: 1.0,
    envMapIntensity: 1.45,
    emissive: 0x203044,
    emissiveIntensity: 0.12
  });
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.038, 0.48, 4), bladeMat);
  head.scale.set(0.88, 1.0, 0.30);
  head.position.y = 1.50;
  group.add(head);

  const glint = createGlintSprite();
  glint.position.set(0, 1.54, 0);
  group.add(glint);

  const tipAnchor = new THREE.Object3D();
  tipAnchor.position.set(0, 1.74, 0);
  group.add(tipAnchor);

  const baseAnchor = new THREE.Object3D();
  baseAnchor.position.set(0, 1.22, 0);
  group.add(baseAnchor);

  return { group, blade: head, bladeMat, glint, tipAnchor, baseAnchor };
}

export function buildOdachi({ accentColor = 0xd88c3a, bladeColor = 0xf4f8ff, wrapColor = 0x2a1814 } = {}) {
  const group = new THREE.Group();

  const handleMat = new THREE.MeshStandardMaterial({
    color: wrapColor,
    roughness: 0.84,
    metalness: 0.12
  });
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.024, 0.42, 10), handleMat);
  handle.position.y = -0.21;
  handle.scale.set(1.18, 1, 0.72);
  group.add(handle);

  const metalAccent = new THREE.MeshStandardMaterial({
    color: accentColor,
    roughness: 0.34,
    metalness: 0.85
  });
  const pommel = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.028, 10), metalAccent);
  pommel.position.y = -0.425;
  group.add(pommel);

  const tsuba = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.015, 18), metalAccent);
  tsuba.position.y = 0.005;
  tsuba.scale.set(1.08, 1, 0.92);
  group.add(tsuba);

  const habaki = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.042, 0.02), metalAccent);
  habaki.position.y = 0.03;
  group.add(habaki);

  const bladeMat = new THREE.MeshPhysicalMaterial({
    color: bladeColor,
    metalness: 0.84,
    roughness: 0.22,
    roughnessMap: getHamonRoughnessTexture(),
    clearcoat: 0.42,
    clearcoatRoughness: 0.06,
    reflectivity: 1.0,
    envMapIntensity: 1.2,
    emissive: 0x241d1c,
    emissiveIntensity: 0.10
  });
  // Towering 1.55x oversized curved blade
  const blade = new THREE.Mesh(createCurvedBladeGeometry(1.56, 0.055, 0.013, 0.105), bladeMat);
  blade.position.y = 0.038;
  group.add(blade);

  const glint = createGlintSprite();
  glint.position.set(0.08, 1.30, 0);
  group.add(glint);

  const tipAnchor = new THREE.Object3D();
  tipAnchor.position.set(0.10, 1.60, 0);
  group.add(tipAnchor);

  const baseAnchor = new THREE.Object3D();
  baseAnchor.position.set(0, 0.20, 0);
  group.add(baseAnchor);

  return { group, blade, bladeMat, glint, tipAnchor, baseAnchor };
}

export function buildWakizashi({ accentColor = 0xc9524a, bladeColor = 0xf4f8ff, wrapColor = 0x241422 } = {}) {
  const group = new THREE.Group();

  const handleMat = new THREE.MeshStandardMaterial({
    color: wrapColor,
    roughness: 0.84,
    metalness: 0.12
  });
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.017, 0.20, 10), handleMat);
  handle.position.y = -0.10;
  handle.scale.set(1.12, 1, 0.72);
  group.add(handle);

  const metalAccent = new THREE.MeshStandardMaterial({
    color: accentColor,
    roughness: 0.34,
    metalness: 0.85
  });
  const tsuba = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.010, 16), metalAccent);
  tsuba.position.y = 0.004;
  group.add(tsuba);

  const bladeMat = new THREE.MeshPhysicalMaterial({
    color: bladeColor,
    metalness: 0.84,
    roughness: 0.22,
    roughnessMap: getHamonRoughnessTexture(),
    clearcoat: 0.4,
    clearcoatRoughness: 0.06,
    reflectivity: 1.0,
    envMapIntensity: 1.15,
    emissive: 0x221c2a,
    emissiveIntensity: 0.09
  });
  const blade = new THREE.Mesh(createCurvedBladeGeometry(0.68, 0.032, 0.008, 0.036), bladeMat);
  blade.position.y = 0.025;
  group.add(blade);

  const glint = createGlintSprite();
  glint.position.set(0.03, 0.56, 0);
  group.add(glint);

  const tipAnchor = new THREE.Object3D();
  tipAnchor.position.set(0.035, 0.70, 0);
  group.add(tipAnchor);

  const baseAnchor = new THREE.Object3D();
  baseAnchor.position.set(0, 0.10, 0);
  group.add(baseAnchor);

  return { group, blade, bladeMat, glint, tipAnchor, baseAnchor };
}

let _sharedOakTex = null;
function getOakWoodTexture() {
  if (_sharedOakTex) return _sharedOakTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 512;
  const ctx = c.getContext('2d');
  // Rich Japanese akagashi (red oak) base
  const base = ctx.createLinearGradient(0, 0, 128, 0);
  base.addColorStop(0.0, '#6e4220');
  base.addColorStop(0.45, '#925d32');
  base.addColorStop(0.75, '#7e4d26');
  base.addColorStop(1.0, '#5e3518');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 128, 512);

  // Longitudinal oak grain fibers
  for (let i = 0; i < 95; i++) {
    const x = (i * 17.3) % 128;
    const dark = i % 3 !== 0;
    ctx.strokeStyle = dark ? 'rgba(46, 22, 8, 0.24)' : 'rgba(196, 140, 82, 0.18)';
    ctx.lineWidth = 0.8 + (i % 4) * 0.55;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    for (let y = 32; y <= 512; y += 32) {
      const wave = Math.sin(y * 0.022 + i * 0.7) * 2.4;
      ctx.lineTo(x + wave, y);
    }
    ctx.stroke();
  }
  _sharedOakTex = new THREE.CanvasTexture(c);
  _sharedOakTex.wrapS = THREE.RepeatWrapping;
  _sharedOakTex.wrapT = THREE.RepeatWrapping;
  _sharedOakTex.colorSpace = THREE.SRGBColorSpace;
  return _sharedOakTex;
}

export function buildBokken({ isPlayer = false } = {}) {
  const group = new THREE.Group();
  const oakTex = getOakWoodTexture();

  // Carved oiled oak wood (continuous grain across hilt & wooden blade)
  const woodMat = new THREE.MeshPhysicalMaterial({
    color: 0xc88d58,
    map: oakTex,
    metalness: 0.04,
    roughness: 0.54,
    clearcoat: isPlayer ? 0.32 : 0.18,
    clearcoatRoughness: 0.34,
    emissive: 0x2e1808,
    emissiveIntensity: isPlayer ? 0.24 : 0.10
  });

  // Oval-section carved oak handle
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.022, 0.31, 10), woodMat);
  handle.position.y = -0.155;
  handle.scale.set(1.18, 1, 0.74);
  group.add(handle);

  // Matte dark leather/horn tsuba ring
  const tsubaMat = new THREE.MeshStandardMaterial({
    color: 0x261a12,
    roughness: 0.80,
    metalness: 0.06
  });
  const tsuba = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.011, 16), tsubaMat);
  tsuba.position.y = 0.008;
  tsuba.scale.set(1.06, 1, 0.90);
  group.add(tsuba);

  // Slightly thicker carved curved wooden blade (oak bokken silhouette!)
  const blade = new THREE.Mesh(createCurvedBladeGeometry(1.06, 0.041, 0.016, 0.056), woodMat);
  blade.position.y = 0.025;
  group.add(blade);

  const glint = createGlintSprite();
  glint.position.set(0.04, 0.85, 0);
  glint.material.opacity = 0;
  group.add(glint);

  const tipAnchor = new THREE.Object3D();
  tipAnchor.position.set(0.05, 1.08, 0);
  group.add(tipAnchor);

  const baseAnchor = new THREE.Object3D();
  baseAnchor.position.set(0.0, 0.14, 0);
  group.add(baseAnchor);

  return { group, blade, bladeMat: woodMat, glint, tipAnchor, baseAnchor };
}

const ARCHETYPE_VISUALS = {
  ronin:  { smokeTint: [0.15, 0.17, 0.26], accentColor: 0xd4a44a, wrapColor: 0x20293d },
  yari:   { smokeTint: [0.22, 0.26, 0.32], accentColor: 0xc8d2de, wrapColor: 0x2b241d },
  odachi: { smokeTint: [0.26, 0.17, 0.13], accentColor: 0xd88c3a, wrapColor: 0x2a1814 },
  niten:  { smokeTint: [0.26, 0.13, 0.23], accentColor: 0xc9524a, wrapColor: 0x241422 },
  iaido:  { smokeTint: [0.27, 0.24, 0.18], accentColor: 0xe6c878, wrapColor: 0x1c1c1e }
};

function getArchetypeVisual(archetype) {
  return ARCHETYPE_VISUALS[archetype] || ARCHETYPE_VISUALS.ronin;
}

function buildKunai() {
  const group = new THREE.Group();

  const bladeMat = new THREE.MeshPhysicalMaterial({
    color: 0xf4f8ff,
    metalness: 0.9,
    roughness: 0.14,
    emissive: 0x3a2c1c,
    emissiveIntensity: 0.28
  });
  // Pointed diamond kunai blade aligned along +Z (flight direction)
  const blade = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.24, 4), bladeMat);
  blade.rotation.x = Math.PI * 0.5;
  blade.scale.set(1.0, 1.0, 0.32);
  blade.position.z = 0.08;
  group.add(blade);

  const gripMat = new THREE.MeshStandardMaterial({ color: 0x241a18, roughness: 0.8 });
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.012, 0.12, 6), gripMat);
  grip.rotation.x = Math.PI * 0.5;
  grip.position.z = -0.09;
  group.add(grip);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.024, 0.005, 6, 12),
    new THREE.MeshStandardMaterial({ color: 0xd4a44a, metalness: 0.85, roughness: 0.3 })
  );
  ring.position.z = -0.17;
  group.add(ring);

  // Subtle bright glint so an incoming kunai reads unmistakably against the twilight courtyard
  const glint = createGlintSprite();
  glint.scale.set(0.38, 0.38, 1);
  glint.material.opacity = 0.72;
  glint.position.z = 0.12;
  group.add(glint);

  return { group, glint };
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

function buildSmokeBody(count = 110, dimmed = false, tint = [0.15, 0.17, 0.26]) {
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

  return { points, geo, mat, particles, dimmed, tint };
}

function updateSmokeBody(smoke, dt, time) {
  const pos = smoke.geo.attributes.position.array;
  const col = smoke.geo.attributes.color.array;
  const dim = smoke.dimmed ? 0.68 : 1.0;
  const [tr, tg, tb] = smoke.tint || [0.15, 0.17, 0.26];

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

    const baseR = (tr + 0.11 * edgeFade) * dim;
    const baseG = (tg + 0.12 * edgeFade) * dim;
    const baseB = (tb + 0.14 * edgeFade) * dim;
    col[idx] = baseR + p.crimson * 0.44;
    col[idx + 1] = baseG * (1 - p.crimson * 0.82);
    col[idx + 2] = baseB * (1 - p.crimson * 0.82);
  }

  smoke.geo.attributes.position.needsUpdate = true;
  smoke.geo.attributes.color.needsUpdate = true;
}

export function buildSamuraiRig(style = {}, archetype = 'ronin', isBoss = false, isXR = false) {
  const vis = getArchetypeVisual(archetype);
  const accentColor = isBoss ? 0xf2c05a : (vis.accentColor || style.accentColor || 0xd4a44a);
  const wrapColor = vis.wrapColor || style.armorColor || 0x1b2232;

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // Soft ground shadow so 3D distance (maai) stays readable
  const shadowDisc = new THREE.Mesh(
    new THREE.CircleGeometry(isBoss ? 0.54 : archetype === 'odachi' ? 0.48 : 0.42, 24),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: isBoss ? 0.44 : 0.34, depthWrite: false })
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.015;
  root.add(shadowDisc);

  // Living, shape-shifting sumi-e smoke swirl (leaner count in stereo VR for locked Quest 2 72Hz)
  const bossTint = isBoss
    ? [Math.min(0.45, vis.smokeTint[0] + 0.10), Math.min(0.32, vis.smokeTint[1] + 0.03), Math.max(0.08, vis.smokeTint[2] - 0.04)]
    : vis.smokeTint;
  const puffCount = isXR ? (isBoss ? 116 : 84) : (isBoss ? 148 : 112);
  const smoke = buildSmokeBody(puffCount, false, bossTint);
  if (isBoss) {
    smoke.points.scale.set(1.12, 1.10, 1.12);
    smoke.mat.size = 0.54;
    smoke.mat.opacity = 0.74;
  }
  body.add(smoke.points);

  // Primary floating weapon stands cleanly IN FRONT of the smoke swirl
  const swordPivot = new THREE.Group();
  swordPivot.position.set(0, 1.24, 0.38);
  body.add(swordPivot);

  const bossScale = isBoss ? 1.08 : 1.0;
  let katana;
  if (archetype === 'yari') {
    katana = buildYari({ accentColor, bladeColor: 0xf4f8ff, wrapColor });
    katana.group.scale.setScalar(1.06 * bossScale);
    katana.group.position.set(0, 0, 0);
  } else if (archetype === 'odachi') {
    katana = buildOdachi({ accentColor, bladeColor: 0xf4f8ff, wrapColor });
    katana.group.scale.setScalar(1.06 * bossScale);
    katana.group.position.set(0, -0.14, 0);
  } else {
    katana = buildKatana({ accentColor, bladeColor: 0xf4f8ff, wrapColor });
    katana.group.scale.setScalar(1.16 * bossScale);
    katana.group.position.set(0, -0.12, 0);
  }
  swordPivot.add(katana.group);

  // Off-hand Wakizashi for Niten (twin-blade) archetype
  let offhandPivot = null;
  let offhandWeapon = null;
  if (archetype === 'niten') {
    offhandPivot = new THREE.Group();
    offhandPivot.position.set(0.38, 1.08, 0.34);
    body.add(offhandPivot);
    offhandWeapon = buildWakizashi({ accentColor, bladeColor: 0xf0f4ff, wrapColor });
    offhandWeapon.group.scale.setScalar(1.12 * bossScale);
    offhandWeapon.group.position.set(0, -0.08, 0);
    offhandPivot.add(offhandWeapon.group);
  }

  return {
    root,
    body,
    smoke,
    archetype,
    isBoss,
    swordPivot,
    katana,
    offhandPivot,
    offhandWeapon
  };
}

export class DuelScene {
  constructor(canvas) {
    this.canvas = canvas;
    this.isMobile = Boolean(
      window.matchMedia?.('(pointer: coarse)').matches ||
      /iPhone|iPad|iPod|Android/i.test(navigator.userAgent || '')
    );
    // Avoid pinning mobile GPU clocks to max boost; cap mobile DPR to 1.5 (44% fewer shaded pixels on OLED)
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'default' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.isMobile ? 1.5 : 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.localClippingEnabled = true;
    this.renderer.xr.enabled = true;
    this.renderer.xr.setReferenceSpaceType('local-floor');

    this.slicedRemains = [];
    this._frameCount = 0;
    this._tmpPBase = new THREE.Vector3();
    this._tmpPTip = new THREE.Vector3();
    this._tmpOBase = new THREE.Vector3();
    this._tmpOTip = new THREE.Vector3();
    this._tmpEBase = new THREE.Vector3();
    this._tmpETip = new THREE.Vector3();
    this._tmpTrans = new THREE.Vector3();
    this._tmpProj = new THREE.Vector3();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0d101b);
    this.scene.fog = new THREE.FogExp2(0x131522, 0.048);

    // XR Rig parents camera + Quest controllers (stays at world origin in 2D mode)
    this.xrRig = new THREE.Group();
    this.scene.add(this.xrRig);

    // Portrait-friendly FOV
    this.baseFov = window.innerHeight > window.innerWidth ? 60 : 50;
    this.camera = new THREE.PerspectiveCamera(this.baseFov, window.innerWidth / window.innerHeight, 0.08, 90);
    this.xrRig.add(this.camera);

    // WebXR controllers & natural katana grip mounts (Quest 2 Touch controllers)
    this.xrController0 = this.renderer.xr.getController(0);
    this.xrController1 = this.renderer.xr.getController(1);
    this.xrGrip0 = this.renderer.xr.getControllerGrip(0);
    this.xrGrip1 = this.renderer.xr.getControllerGrip(1);
    this.xrRig.add(this.xrController0, this.xrController1, this.xrGrip0, this.xrGrip1);
    this._xrHandByIdx = [null, null];
    this.xrController0.addEventListener('connected', (ev) => {
      this._xrHandByIdx[0] = ev.data?.handedness || null;
    });
    this.xrController1.addEventListener('connected', (ev) => {
      this._xrHandByIdx[1] = ev.data?.handedness || null;
    });

    // Natural Quest 2 Touch katana grip:
    // -Y=-PI/2 aligns the katana's curved cutting edge (-X local) straight FORWARD (-Z along knuckles)
    // -X=-1.02 rad (-58 deg) pitches the blade forward & slightly up like a real ergonomic tsuka hold!
    this.xrSwordMount = new THREE.Group();
    this.xrSwordMount.position.set(0, 0.01, -0.02);
    this.xrSwordMount.rotation.set(-1.02, -Math.PI * 0.5, 0);
    this.xrOffhandMount = new THREE.Group();
    this.xrOffhandMount.position.set(0, 0.01, -0.02);
    this.xrOffhandMount.rotation.set(-1.02, -Math.PI * 0.5, 0);

    // World-space physical steel hosts that follow the controller mounts with weapon-weighted inertia
    this.xrPhysicalSword = new THREE.Group();
    this.xrPhysicalSword.visible = false;
    this.xrPhysicalOffhand = new THREE.Group();
    this.xrPhysicalOffhand.visible = false;
    this.scene.add(this.xrPhysicalSword, this.xrPhysicalOffhand);
    this._xrPhysInit = false;
    this._xrTargetPos = new THREE.Vector3();
    this._xrTargetQuat = new THREE.Quaternion();
    this._xrRecoilQuat = new THREE.Quaternion();
    this._xrRecoilTimer = 0;
    this._xrBlockedEnemy = null;
    this._xrBlockSide = 1;
    this._xrBlockTimer = 0;

    this.xrDominantHand = 'right';
    this.xrInput = null;
    this.xrUi = null;

    this.sparks = new SparkSystem(this.scene);
    this.playerRibbon = new SlashRibbon(this.scene, 0xfff3d4, 14);
    this.playerOffhandRibbon = new SlashRibbon(this.scene, 0xfff3d4, 14);
    this.enemyRigMap = new Map();
    this._xrBladeSegPool = [];

    this.lanternHalos = [];
    this.bambooMesh = null;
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

  isXRPresenting() {
    return Boolean(this.renderer?.xr?.isPresenting);
  }

  getXRSwordController() {
    const ctrls = [this.xrController0, this.xrController1];
    let swordIdx = this._xrHandByIdx.indexOf(this.xrDominantHand);
    if (swordIdx === -1) swordIdx = this.xrDominantHand === 'right' ? 1 : 0;
    return ctrls[swordIdx];
  }

  syncXRControllerHandedness(dominantHand = this.xrDominantHand) {
    this.xrDominantHand = dominantHand === 'left' ? 'left' : 'right';
    const grips = [this.xrGrip0, this.xrGrip1];
    let swordIdx = this._xrHandByIdx.indexOf(this.xrDominantHand);
    if (swordIdx === -1) swordIdx = this.xrDominantHand === 'right' ? 1 : 0;
    const offIdx = swordIdx === 0 ? 1 : 0;

    grips[swordIdx].add(this.xrSwordMount);
    grips[offIdx].add(this.xrOffhandMount);
    if (this.xrUi) {
      this.xrUi.attachWristTo(grips[offIdx]);
      this.xrUi.attachPointerTo(this.getXRSwordController());
    }
  }

  triggerXRSwordRecoil(strength = 0.28, enemy = null) {
    if (!this.isXRPresenting()) return;
    // Brief physical bounce-back around local spine axis when steel clashes off a guard
    const side = enemy ? (Math.cos(enemy.deflectAngle || 0) >= 0 ? 1 : -1) : 1;
    this._xrRecoilQuat.setFromEuler(new THREE.Euler(0, side * strength * 0.65, -strength));
    this.xrPhysicalSword.quaternion.multiply(this._xrRecoilQuat);
    this._xrRecoilTimer = 0.26;
    if (enemy && enemy.state === 'deflect') {
      this._xrBlockedEnemy = enemy;
      this._xrBlockSide = side;
      this._xrBlockTimer = 0.45;
    }
  }

  isXRBladeRecoiling() {
    return this._xrRecoilTimer > 0 || this._xrBlockTimer > 0;
  }

  _updateXRPhysicalBlades(dt) {
    this.xrRig.updateMatrixWorld(true);
    this._xrRecoilTimer = Math.max(0, this._xrRecoilTimer - dt);
    this._xrBlockTimer = Math.max(0, this._xrBlockTimer - dt);

    const bladeId = this.playerBladeId || 'katana';
    // Real blade heft: Katana trails wrist with ~1.2kg inertia; Bokken is nimble oak; Wakizashi is fastest; Nodachi feels massive
    const posRate = bladeId === 'wakizashi' ? 13.5 : bladeId === 'bokken' ? 10.2 : bladeId === 'nodachi' ? 6.0 : 8.5;
    const maxAng = bladeId === 'wakizashi' ? 5.8 : bladeId === 'bokken' ? 4.3 : bladeId === 'nodachi' ? 2.5 : 3.6;
    const rotRate = bladeId === 'wakizashi' ? 9.2 : bladeId === 'bokken' ? 6.8 : bladeId === 'nodachi' ? 4.0 : 5.8;

    const stepPhysical = (mount, phys, isOffhand) => {
      mount.getWorldPosition(this._xrTargetPos);
      mount.getWorldQuaternion(this._xrTargetQuat);
      if (!this._xrPhysInit) {
        phys.position.copy(this._xrTargetPos);
        phys.quaternion.copy(this._xrTargetQuat);
        return;
      }

      // If deflected by an enemy guard, keep the 3D sword physically blocked outside their torso guard radius
      // until the player pulls their real hand clear or the deflect window expires!
      if (!isOffhand && this._xrBlockedEnemy) {
        const be = this._xrBlockedEnemy;
        if (be.state === 'defeated') {
          this._xrBlockedEnemy = null;
          this._xrBlockTimer = 0;
        } else {
          const dx = this._xrTargetPos.x - be.x;
          const dz = this._xrTargetPos.z - be.z;
          const handDist = Math.hypot(dx, dz);
          if (handDist > 0.92 && this._xrBlockTimer <= 0) {
            this._xrBlockedEnemy = null;
          } else if (handDist < 0.86) {
            const nx = handDist > 0.001 ? dx / handDist : 0;
            const nz = handDist > 0.001 ? dz / handDist : 1;
            const rx = -nz * this._xrBlockSide;
            const rz = nx * this._xrBlockSide;
            // Hold sword hilt/blade cleanly pushed out & deflected to the side of their guard
            this._xrTargetPos.x = be.x + nx * 0.86 + rx * 0.16;
            this._xrTargetPos.z = be.z + nz * 0.86 + rz * 0.16;
            this._xrRecoilQuat.setFromEuler(new THREE.Euler(0, this._xrBlockSide * 0.42, -0.35));
            this._xrTargetQuat.multiply(this._xrRecoilQuat);
          }
        }
      }

      const pAlpha = 1 - Math.exp(-(isOffhand ? 13.0 : posRate) * dt);
      phys.position.lerp(this._xrTargetPos, pAlpha);
      // Allow smooth physical lag up to 30cm behind rapid hand whips without harsh snapping
      const drift = phys.position.distanceTo(this._xrTargetPos);
      if (drift > 0.30) {
        phys.position.sub(this._xrTargetPos).multiplyScalar(0.30 / drift).add(this._xrTargetPos);
      }

      // Weighted angular velocity cap gives authentic katana steel mass
      const cap = (isOffhand ? 5.8 : maxAng) * (this._xrRecoilTimer > 0 && !isOffhand ? 0.45 : 1.0);
      const rAlpha = 1 - Math.exp(-(isOffhand ? 9.0 : rotRate) * dt);
      const angleToTarget = phys.quaternion.angleTo(this._xrTargetQuat);
      const maxStep = cap * dt;
      if (angleToTarget > 1e-4) {
        const t = Math.min(rAlpha, maxStep / angleToTarget);
        phys.quaternion.slerp(this._xrTargetQuat, Math.min(1, t));
      }
    };

    stepPhysical(this.xrSwordMount, this.xrPhysicalSword, false);
    if (this.playerOffhandWeapon) {
      stepPhysical(this.xrOffhandMount, this.xrPhysicalOffhand, true);
    }
    this._xrPhysInit = true;
    this.xrPhysicalSword.updateMatrixWorld(true);
    if (this.playerOffhandWeapon) this.xrPhysicalOffhand.updateMatrixWorld(true);
  }

  setXRPresenting(flag) {
    this._xrPhysInit = false;
    if (flag) {
      this.xrRig.position.set(0, 0, 0);
      this.xrRig.rotation.set(0, 0, 0);
      this.syncXRControllerHandedness(this.xrDominantHand);
      this._mountPlayerBladesForCurrentMode();
      this.playerRibbon.clear();
      this.playerOffhandRibbon.clear();
    } else {
      this.xrRig.position.set(0, 0, 0);
      this.xrRig.rotation.set(0, 0, 0);
      this.cameraInitialized = false;
      this._mountPlayerBladesForCurrentMode();
      this.playerRibbon.clear();
      this.playerOffhandRibbon.clear();
      this.resize();
    }
  }

  _mountPlayerBladesForCurrentMode() {
    const inXR = this.isXRPresenting();
    this.xrPhysicalSword.visible = inXR;
    this.xrPhysicalOffhand.visible = inXR && this.playerBladeId === 'niten';
    if (this.playerKatana) {
      if (inXR) {
        this.xrPhysicalSword.add(this.playerKatana.group);
        this.playerKatana.group.position.set(0, 0.16, 0);
        this.playerKatana.group.rotation.set(0, 0, 0);
        this.playerWeaponAnchor.visible = false;
      } else {
        this.playerWeaponAnchor.add(this.playerKatana.group);
        this.playerKatana.group.position.set(0, 0, 0);
        this.playerWeaponAnchor.position.set(0.26, -0.34, -0.68);
        this.playerWeaponAnchor.visible = true;
      }
    }
    if (this.playerOffhandWeapon) {
      if (inXR) {
        this.xrPhysicalOffhand.add(this.playerOffhandWeapon.group);
        this.playerOffhandWeapon.group.position.set(0, 0.12, 0);
        this.playerOffhandWeapon.group.rotation.set(0, 0, 0);
        this.playerOffhandAnchor.visible = false;
      } else {
        this.playerOffhandAnchor.add(this.playerOffhandWeapon.group);
        this.playerOffhandWeapon.group.position.set(0, 0, 0);
        this.playerOffhandAnchor.visible = this.playerBladeId === 'niten';
      }
    }
  }

  getActiveEnemyBladeSegments(state) {
    const out = [];
    const list = Array.isArray(state.enemies) && state.enemies.length > 0
      ? state.enemies
      : (state.enemy ? [state.enemy] : []);
    let poolIdx = 0;
    const allocSlot = () => {
      if (!this._xrBladeSegPool[poolIdx]) {
        this._xrBladeSegPool[poolIdx] = { enemy: null, base: new THREE.Vector3(), tip: new THREE.Vector3() };
      }
      return this._xrBladeSegPool[poolIdx++];
    };

    for (const en of list) {
      if (!en || en.state === 'defeated') continue;
      const entry = this.enemyRigMap.get(en.id ?? 0);
      if (!entry) continue;
      const weap = (en.currentAttack?.offhand && entry.rig.offhandWeapon)
        ? entry.rig.offhandWeapon
        : entry.rig.katana;
      if (weap?.baseAnchor && weap?.tipAnchor) {
        const slot = allocSlot();
        slot.enemy = en;
        weap.baseAnchor.getWorldPosition(slot.base);
        weap.tipAnchor.getWorldPosition(slot.tip);
        out.push(slot);
      }
    }
    return out;
  }

  resize() {
    if (this.isXRPresenting()) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.baseFov = h > w ? 60 : 50;
    this.camera.fov = this.baseFov;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.isMobile ? 1.5 : 2));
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

    // Lean lighting (no unused shadow pass, no 4 per-pixel lantern PointLights)
    const hemi = new THREE.HemisphereLight(0x90a4d4, 0x45342c, 1.45);
    this.scene.add(hemi);

    const moonLight = new THREE.DirectionalLight(0xffcb8c, 2.05);
    moonLight.position.set(8, 13, -12);
    this.scene.add(moonLight);

    this.moonLight = moonLight;

    // Cool front-side specular rim light so blades gleam clearly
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
    this._cMuramasaBase = new THREE.Color(0xc42026);
    this._cMuramasaFresh = new THREE.Color(0x820c12);
    this._cMuramasaEmissive = new THREE.Color(0x8e1018);
    this._cBokkenBase = new THREE.Color(0xc88d58);
    this._cBokkenScuff = new THREE.Color(0x8c5632);
    this._cBokkenEmissive = new THREE.Color(0x2e1808);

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

    // Fast Lambert courtyard ground (saves per-pixel PBR + envMap lookups across the entire screen)
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(32, 48),
      new THREE.MeshLambertMaterial({ map: gTex })
    );
    ground.rotation.x = -Math.PI / 2;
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

    // Optional Maai Ring gravel overlays (shown only when player carries the Maai Ring kata)
    const makeMaaiRing = (color, opacity) => {
      const m = new THREE.Mesh(
        new THREE.RingGeometry(0.975, 1.0, 64),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false })
      );
      m.rotation.x = -Math.PI / 2;
      m.position.y = 0.018;
      m.visible = false;
      this.scene.add(m);
      return m;
    };
    this.playerMaaiRing = makeMaaiRing(0xeab962, 0.34);
    this.enemyMaaiRing = makeMaaiRing(0xd94638, 0.32);
    this.yariDeadRing = makeMaaiRing(0xaac8e8, 0.28);

    // Torii gate silhouette in background (fast Lambert)
    const torii = new THREE.Group();
    const toriiMat = new THREE.MeshLambertMaterial({ color: 0x3b1718 });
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

    // Stone Lanterns (Toro) around ring — warm glow halo sprites instead of 4 expensive PointLights
    const stoneMat = new THREE.MeshLambertMaterial({ color: 0x2f333e });
    const lanternBoxMat = new THREE.MeshBasicMaterial({ color: 0xffb85c });
    const lanternTex = getLanternGlowTexture();
    const lanternAngles = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75];
    for (const a of lanternAngles) {
      const lx = Math.cos(a) * 8.4;
      const lz = Math.sin(a) * 8.4;
      const lGroup = new THREE.Group();
      lGroup.position.set(lx, 0, lz);
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 1.35, 6), stoneMat);
      pillar.position.y = 0.675;
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.3, 0.32), lanternBoxMat);
      box.position.y = 1.5;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.28, 6), stoneMat);
      roof.position.y = 1.8;
      lGroup.add(pillar, box, roof);
      this.scene.add(lGroup);

      const haloMat = new THREE.SpriteMaterial({
        map: lanternTex,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const haloSprite = new THREE.Sprite(haloMat);
      haloSprite.position.set(lx, 1.55, lz);
      haloSprite.scale.set(2.6, 2.6, 1);
      this.scene.add(haloSprite);
      this.lanternHalos.push({ sprite: haloSprite, mat: haloMat, phase: Math.random() * 10 });
    }

    // Bamboo silhouettes batched into a single InstancedMesh (42 draw calls -> 1 draw call!)
    const bambooCount = 42;
    const bambooGeo = new THREE.CylinderGeometry(0.045, 0.068, 1.0, 6);
    const bambooMat = new THREE.MeshLambertMaterial({ color: 0x16221c });
    const bambooMesh = new THREE.InstancedMesh(bambooGeo, bambooMat, bambooCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < bambooCount; i++) {
      const angle = (i / bambooCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.12;
      const rad = 10.2 + Math.random() * 7.5;
      const height = 5.5 + Math.random() * 5.5;
      dummy.position.set(Math.cos(angle) * rad, height * 0.5, Math.sin(angle) * rad);
      dummy.rotation.set(0, 0, (Math.random() - 0.5) * 0.08);
      dummy.scale.set(1, height, 1);
      dummy.updateMatrix();
      bambooMesh.setMatrixAt(i, dummy.matrix);
    }
    bambooMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(bambooMesh);
    this.bambooMesh = bambooMesh;

    // Floating dusk petals / embers
    const pCount = 56;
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

    this.playerOffhandAnchor = new THREE.Group();
    this.camera.add(this.playerOffhandAnchor);
    this.playerOffhandAnchor.position.set(-0.34, -0.44, -0.58);
    this.playerOffhandAnchor.visible = false;

    this.playerBladeId = 'katana';
    this.setPlayerBlade('katana');
  }

  setPlayerBlade(bladeId = 'katana') {
    this.playerBladeId = bladeId;
    for (const host of [this.playerWeaponAnchor, this.xrSwordMount, this.xrPhysicalSword]) {
      if (!host) continue;
      while (host.children.length > 0) {
        const ch = host.children[0];
        host.remove(ch);
        disposeObject3D(ch);
      }
    }
    for (const host of [this.playerOffhandAnchor, this.xrOffhandMount, this.xrPhysicalOffhand]) {
      if (!host) continue;
      while (host.children.length > 0) {
        const ch = host.children[0];
        host.remove(ch);
        disposeObject3D(ch);
      }
    }
    this.playerOffhandAnchor.visible = false;
    this.playerOffhandWeapon = null;
    if (this.playerRibbon) this.playerRibbon.clear();
    if (this.playerOffhandRibbon) this.playerOffhandRibbon.clear();

    if (bladeId === 'nodachi') {
      this.playerKatana = buildOdachi({
        accentColor: 0xe3b154,
        bladeColor: 0xf8fbff,
        wrapColor: 0x1a1512
      });
      this.playerKatana.group.scale.setScalar(0.90);
    } else if (bladeId === 'wakizashi') {
      this.playerKatana = buildWakizashi({
        accentColor: 0xe3b154,
        bladeColor: 0xf8fbff,
        wrapColor: 0x161922
      });
      this.playerKatana.group.scale.setScalar(1.06);
    } else if (bladeId === 'bokken') {
      this.playerKatana = buildBokken({ isPlayer: true });
    } else if (bladeId === 'muramasa') {
      this.playerKatana = buildKatana({
        accentColor: 0xb8221a,
        bladeColor: 0xc42026,
        wrapColor: 0x1a080a,
        isPlayer: true
      });
      this.playerKatana.bladeMat.emissive.setHex(0x8e1018);
      this.playerKatana.bladeMat.emissiveIntensity = 0.48;
    } else {
      this.playerKatana = buildKatana({
        accentColor: bladeId === 'niten' ? 0xd96858 : 0xe3b154,
        bladeColor: 0xf8fbff,
        wrapColor: 0x161922,
        isPlayer: true
      });
      if (bladeId === 'niten') {
        const off = buildWakizashi({
          accentColor: 0xd96858,
          bladeColor: 0xf4f8ff,
          wrapColor: 0x161922
        });
        off.group.scale.setScalar(0.88);
        this.playerOffhandWeapon = off;
      }
    }

    this._mountPlayerBladesForCurrentMode();
  }

  _clearEnemyRigs() {
    if (!this.enemyRigMap) return;
    for (const entry of this.enemyRigMap.values()) {
      this.scene.remove(entry.rig.root);
      disposeObject3D(entry.rig.root);
      if (entry.ribbon?.mesh) {
        this.scene.remove(entry.ribbon.mesh);
        disposeObject3D(entry.ribbon.mesh);
      }
    }
    this.enemyRigMap.clear();
    this.enemyRig = null;
  }

  _syncActiveEnemyRigs(state) {
    const list = Array.isArray(state.enemies) && state.enemies.length > 0
      ? state.enemies
      : (state.enemy ? [state.enemy] : []);
    const aliveIds = new Set();

    for (const en of list) {
      if (!en || en.state === 'defeated') continue;
      const key = en.id ?? 0;
      aliveIds.add(key);
      if (!this.enemyRigMap.has(key)) {
        const rig = buildSamuraiRig(this.currentStyle || {}, en.archetype || 'ronin', Boolean(en.isBoss), this.isXRPresenting());
        rig.root.position.set(en.x, 0, en.z);
        this.scene.add(rig.root);
        const ribbon = new SlashRibbon(this.scene, 0xff9b7a, 14);
        this.enemyRigMap.set(key, { rig, ribbon, archetype: en.archetype, isBoss: Boolean(en.isBoss) });
      }
    }

    for (const [id, entry] of this.enemyRigMap.entries()) {
      if (!aliveIds.has(id)) {
        this.scene.remove(entry.rig.root);
        disposeObject3D(entry.rig.root);
        if (entry.ribbon?.mesh) {
          this.scene.remove(entry.ribbon.mesh);
          disposeObject3D(entry.ribbon.mesh);
        }
        this.enemyRigMap.delete(id);
      }
    }

    const primaryId = state.enemy?.id ?? 0;
    this.enemyRig = this.enemyRigMap.get(primaryId)?.rig || null;
  }

  setOpponentStyle(style, archetype = 'ronin', isBoss = false) {
    this.currentStyle = style || {};
    this._clearEnemyRigs();

    if (this.waitingLineGroup) {
      this.scene.remove(this.waitingLineGroup);
      disposeObject3D(this.waitingLineGroup);
    }
    this.waitingLineGroup = new THREE.Group();
    this.waitingMeshes = [];
    this.scene.add(this.waitingLineGroup);

    if (this.fallenGroup) {
      this.scene.remove(this.fallenGroup);
      disposeObject3D(this.fallenGroup);
    }
    this.fallenGroup = new THREE.Group();
    this.fallenCount = 0;
    this.scene.add(this.fallenGroup);

    if (this.projectileGroup) {
      this.scene.remove(this.projectileGroup);
      disposeObject3D(this.projectileGroup);
    }
    this.projectileGroup = new THREE.Group();
    this.projectileMeshes = new Map();
    this.scene.add(this.projectileGroup);

    // Clear any lingering dispersed smoke on reset
    for (const s of this.slicedRemains) {
      this.scene.remove(s.root);
      disposeObject3D(s.root);
    }
    this.slicedRemains = [];

    this.playerRibbon.clear();
    this.clearBlood();
    this.cameraInitialized = false;
  }

  setEnemyArchetype(_archetype = 'ronin', _isBoss = false) {
    // Active enemy rigs are managed dynamically per enemy.id by _syncActiveEnemyRigs()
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

  clearEnemyScars(enemyId = null) {
    const rig = (enemyId != null && this.enemyRigMap?.get(enemyId)?.rig) || null;
    if (!rig || !rig.smoke) return;
    for (const p of rig.smoke.particles) {
      p.ox = p.oy = p.oz = 0;
      p.vx = p.vy = p.vz = 0;
      p.crimson = 0;
    }
  }

  addGlanceScar(slashAngle, heavy = false, enemyId = null) {
    const rig = (enemyId != null && this.enemyRigMap?.get(enemyId)?.rig) || this.enemyRig;
    if (!rig || !rig.smoke) return;
    // Localized wound: narrow band on a graze; deeper, wider crimson parting on a boss vital-break
    const dx = Math.cos(slashAngle);
    const dy = -Math.sin(slashAngle);
    const nx = -dy;
    const ny = dx;
    const pos = rig.smoke.geo.attributes.position.array;
    const band = heavy ? 0.30 : 0.20;
    const force = heavy ? 2.4 : 1.4;
    const stain = heavy ? 0.92 : 0.55;

    for (let i = 0; i < rig.smoke.particles.length; i++) {
      const p = rig.smoke.particles[i];
      const px = pos[i * 3];
      const py = pos[i * 3 + 1] - 1.06;
      const perpDist = Math.abs(px * nx + py * ny);
      if (perpDist < band) {
        const proximity = 1 - perpDist / band;
        const side = (px * nx + py * ny) >= 0 ? 1 : -1;
        p.vx += (side * nx * force - dx * 0.9) * proximity;
        p.vy += (side * ny * force + dy * 0.6) * proximity;
        p.vz += (Math.random() - 0.5) * (heavy ? 1.4 : 0.9) * proximity;
        p.crimson = Math.max(p.crimson, stain * proximity);
      }
    }
  }

  spawnSlicedMantle(worldX, worldZ, yaw, slashAngle, enemyId = null) {
    // Pixel-exact surgical slice through the swirling smoke using opposing WebGL clipping planes!
    // Even soft smoke puffs are sliced razor-straight along your exact cut line as if solid.
    const rig = (enemyId != null && this.enemyRigMap?.get(enemyId)?.rig) || this.enemyRig;
    const activeCam = this.isXRPresenting() ? this.renderer.xr.getCamera() : this.camera;
    const camRight = new THREE.Vector3();
    const camUp = new THREE.Vector3();
    const camFwd = new THREE.Vector3();
    activeCam.matrixWorld.extractBasis(camRight, camUp, camFwd);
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

    const srcArr = rig?.smoke?.geo?.attributes?.position?.array;
    const count = srcArr ? Math.floor(srcArr.length / 3) : 112;
    const basePos = new Float32Array(count * 3);
    const baseCol = new Float32Array(count * 3);
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);

    const [tr, tg, tb] = rig?.smoke?.tint || [0.15, 0.17, 0.26];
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

      // Subtle crimson tint right along the surgical cut seam, preserving archetype smoke color
      const signedD = (wx - cutOrigin.x) * cutNormal.x + (wy - cutOrigin.y) * cutNormal.y + (wz - cutOrigin.z) * cutNormal.z;
      const seamHot = Math.abs(signedD) < 0.14 ? 0.55 : 0;
      baseCol[i * 3] = (tr + 0.07) + seamHot * 0.65;
      baseCol[i * 3 + 1] = (tg + 0.07) * (1 - seamHot * 0.5);
      baseCol[i * 3 + 2] = (tb + 0.08) * (1 - seamHot * 0.5);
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
        disposeObject3D(s.root);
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
        this._tmpTrans.set(ux, uy, uz);
        s.upperPlane.translate(this._tmpTrans);
        s.upperVel.multiplyScalar(damp);

        const lx = s.lowerVel.x * dt;
        const ly = s.lowerVel.y * dt;
        const lz = s.lowerVel.z * dt;
        s.lowerPts.position.x += lx;
        s.lowerPts.position.y += ly;
        s.lowerPts.position.z += lz;
        this._tmpTrans.set(lx, ly, lz);
        s.lowerPlane.translate(this._tmpTrans);
        s.lowerVel.multiplyScalar(damp);
      }

      // Hold opacity cleanly during the slide, then dissolve softly at the end
      const fade = s.age < 0.65 ? 1.0 : Math.max(0, 1 - (s.age - 0.65) / (s.maxAge - 0.65));
      s.upperMat.opacity = fade * 0.78;
      s.lowerMat.opacity = fade * 0.78;
    }
  }

  _buildWaitingFigure(archetype = 'ronin', phase = 0) {
    const vis = getArchetypeVisual(archetype);
    const g = new THREE.Group();
    const smoke = buildSmokeBody(30, true, vis.smokeTint);
    g.add(smoke.points);

    if (archetype === 'yari') {
      const y = buildYari({ accentColor: vis.accentColor, bladeColor: 0xcbd6e6, wrapColor: vis.wrapColor });
      y.group.scale.setScalar(0.96);
      y.group.position.set(-0.28, 1.02, 0.22);
      y.group.rotation.set(0.22, -0.05, 0.12);
      g.add(y.group);
    } else if (archetype === 'odachi') {
      const o = buildOdachi({ accentColor: vis.accentColor, bladeColor: 0xcbd6e6, wrapColor: vis.wrapColor });
      o.group.scale.setScalar(0.96);
      o.group.position.set(0.06, 1.52, 0.26);
      o.group.rotation.set(-0.22, 0, 0.08);
      g.add(o.group);
    } else if (archetype === 'niten') {
      const k = buildKatana({ accentColor: vis.accentColor, bladeColor: 0xcbd6e6, wrapColor: vis.wrapColor });
      k.group.scale.setScalar(1.0);
      k.group.position.set(-0.28, 1.28, 0.30);
      k.group.rotation.set(0.40, 0.10, -0.25);
      g.add(k.group);

      const w = buildWakizashi({ accentColor: vis.accentColor, bladeColor: 0xcbd6e6, wrapColor: vis.wrapColor });
      w.group.scale.setScalar(1.0);
      w.group.position.set(0.32, 1.04, 0.32);
      w.group.rotation.set(0.60, -0.10, 0.38);
      g.add(w.group);
    } else if (archetype === 'iaido') {
      const k = buildKatana({ accentColor: vis.accentColor, bladeColor: 0xcbd6e6, wrapColor: vis.wrapColor });
      k.group.scale.setScalar(1.02);
      k.group.position.set(0.32, 0.86, 0.20);
      k.group.rotation.set(1.15, -0.32, 1.25);
      g.add(k.group);
    } else {
      const k = buildKatana({ accentColor: vis.accentColor, bladeColor: 0xcbd6e6, wrapColor: vis.wrapColor });
      k.group.scale.setScalar(1.02);
      k.group.position.set(0.12, 1.18, 0.34);
      k.group.rotation.set(0.55, -0.06, -0.08);
      g.add(k.group);
    }

    return { group: g, smoke, archetype, phase };
  }

  _syncLineVisuals(state) {
    // Sync waiting line of samurai behind the active challenger (matching each warrior's weapon archetype!)
    const want = state.waitingLine ? state.waitingLine.length : 0;
    let needsRebuild = this.waitingMeshes.length !== want;
    if (!needsRebuild) {
      for (let i = 0; i < want; i++) {
        if (this.waitingMeshes[i].archetype !== (state.waitingLine[i].archetype || 'ronin')) {
          needsRebuild = true;
          break;
        }
      }
    }
    if (needsRebuild) {
      while (this.waitingLineGroup.children.length > 0) {
        const ch = this.waitingLineGroup.children[0];
        this.waitingLineGroup.remove(ch);
        disposeObject3D(ch);
      }
      this.waitingMeshes = [];
      for (let i = 0; i < want; i++) {
        const arch = state.waitingLine[i].archetype || 'ronin';
        const fig = this._buildWaitingFigure(arch, i * 1.3);
        this.waitingLineGroup.add(fig.group);
        this.waitingMeshes.push(fig);
      }
    }

    const updateBgSmoke = (this._frameCount & 1) === 0;
    for (let i = 0; i < want; i++) {
      const w = state.waitingLine[i];
      const m = this.waitingMeshes[i];
      m.group.position.set(w.x, Math.sin(this.time * 2.1 + m.phase) * 0.035, w.z);
      m.group.rotation.y = Math.atan2(state.player.x - w.x, state.player.z - w.z);
      if (m.smoke && updateBgSmoke) updateSmokeBody(m.smoke, 0.032, this.time + m.phase);
    }

    // Sync fallen weapons embedded in the courtyard gravel (accumulating battlefield of katanas, spears & odachis!)
    const fallen = state.fallenBlades || [];
    while (this.fallenCount < fallen.length) {
      const f = fallen[this.fallenCount];
      const arch = f.archetype || 'ronin';
      const vis = getArchetypeVisual(arch);
      const tilt = (Math.random() - 0.5) * 0.24;

      if (f.isPlayer) {
        // Player's own dropped sword lying flat on the gravel where they fell
        const k = arch === 'nodachi'
          ? buildOdachi({ accentColor: 0xe3b154, bladeColor: 0xf4f8ff, wrapColor: 0x161922 })
          : arch === 'wakizashi'
            ? buildWakizashi({ accentColor: 0xe3b154, bladeColor: 0xf4f8ff, wrapColor: 0x161922 })
            : arch === 'bokken'
              ? buildBokken({ isPlayer: true })
              : buildKatana({
                accentColor: arch === 'muramasa' ? 0xb8221a : 0xe3b154,
                bladeColor: arch === 'muramasa' ? 0xc42026 : 0xf4f8ff,
                wrapColor: arch === 'muramasa' ? 0x1a080a : 0x161922
              });
        if (arch === 'muramasa' && k.bladeMat) {
          k.bladeMat.emissive.setHex(0x8e1018);
          k.bladeMat.emissiveIntensity = 0.42;
        }
        k.group.position.set(f.x, 0.045, f.z);
        k.group.rotation.set(Math.PI * 0.5, f.yaw + 0.45, 0.35);
        this.fallenGroup.add(k.group);
      } else if (arch === 'yari') {
        const y = buildYari({ accentColor: vis.accentColor, bladeColor: 0xaab4c4, wrapColor: vis.wrapColor });
        y.group.position.set(f.x, 1.34, f.z);
        y.group.rotation.set(Math.PI - 0.14 + tilt * 0.6, f.yaw, 0.12 + tilt * 0.5);
        this.fallenGroup.add(y.group);
      } else if (arch === 'odachi') {
        const o = buildOdachi({ accentColor: vis.accentColor, bladeColor: 0xaab4c4, wrapColor: vis.wrapColor });
        o.group.position.set(f.x, 1.12, f.z);
        o.group.rotation.set(Math.PI - 0.16 + tilt, f.yaw, 0.12 + tilt * 0.5);
        this.fallenGroup.add(o.group);
      } else if (arch === 'niten') {
        const pair = new THREE.Group();
        const k = buildKatana({ accentColor: vis.accentColor, bladeColor: 0xaab4c4, wrapColor: vis.wrapColor });
        k.group.position.set(-0.08, 0.72, 0);
        k.group.rotation.set(Math.PI - 0.18 + tilt, 0, 0.22);
        const w = buildWakizashi({ accentColor: vis.accentColor, bladeColor: 0xaab4c4, wrapColor: vis.wrapColor });
        w.group.position.set(0.10, 0.48, 0.04);
        w.group.rotation.set(Math.PI - 0.14 - tilt, 0.3, -0.24);
        pair.add(k.group, w.group);
        pair.position.set(f.x, 0, f.z);
        pair.rotation.y = f.yaw;
        this.fallenGroup.add(pair);
      } else {
        const k = buildKatana({ accentColor: vis.accentColor, bladeColor: 0xaab4c4, wrapColor: vis.wrapColor });
        k.group.position.set(f.x, 0.72, f.z);
        k.group.rotation.set(Math.PI - 0.16 + tilt, f.yaw, 0.14 + tilt * 0.5);
        this.fallenGroup.add(k.group);
      }
      this.fallenCount++;
    }
  }

  _syncProjectiles(state) {
    if (!this.projectileGroup || !this.projectileMeshes) return;
    const list = state.projectiles || [];
    const aliveIds = new Set();

    for (const pr of list) {
      aliveIds.add(pr.id);
      let entry = this.projectileMeshes.get(pr.id);
      if (!entry) {
        entry = buildKunai();
        this.projectileGroup.add(entry.group);
        this.projectileMeshes.set(pr.id, entry);
      }
      entry.group.position.set(pr.x, pr.y, pr.z);
      const yaw = Math.atan2(pr.vx, pr.vz);
      entry.group.rotation.set(pr.deflected ? pr.spin : 0, yaw, pr.spin);
      entry.glint.material.opacity = pr.deflected ? 0.25 : 0.78;
    }

    for (const [id, entry] of this.projectileMeshes.entries()) {
      if (!aliveIds.has(id)) {
        this.projectileGroup.remove(entry.group);
        disposeObject3D(entry.group);
        this.projectileMeshes.delete(id);
      }
    }
  }

  updateVisuals(dt, state) {
    this.time += dt;
    this._frameCount++;

    // Dynamic dusk -> blood-moon night progression as kills climb
    const duskT = Math.min(1, (state.kills || 0) / 14);
    this.scene.background.lerpColors(this._cBgDusk, this._cBgBlood, duskT);
    this.scene.fog.color.lerpColors(this._cFogDusk, this._cFogBlood, duskT);
    this.moonMat.color.lerpColors(this._cMoonDusk, this._cMoonBlood, duskT);
    this.haloMoonMat.opacity = 0.22 + duskT * 0.16;
    this.moonLight.color.lerpColors(this._cLightDusk, this._cLightBlood, duskT);

    // Blood sheen on standard steel; Muramasa keeps crimson-forged glow; Bokken stays warm carved oak!
    const blood = Math.min(1, state.player.bladeBlood || 0);
    if (this.playerBladeId === 'muramasa') {
      this.playerKatana.bladeMat.color.lerpColors(this._cMuramasaBase, this._cMuramasaFresh, blood * 0.75);
      this.playerKatana.bladeMat.emissive.copy(this._cMuramasaEmissive);
      this.playerKatana.bladeMat.emissiveIntensity = 0.44 + Math.sin(this.time * 3.4) * 0.10 + blood * 0.22;
    } else if (this.playerBladeId === 'bokken') {
      this.playerKatana.bladeMat.color.lerpColors(this._cBokkenBase, this._cBokkenScuff, blood * 0.45);
      this.playerKatana.bladeMat.emissive.copy(this._cBokkenEmissive);
      this.playerKatana.bladeMat.emissiveIntensity = 0.24;
    } else {
      this.playerKatana.bladeMat.color.lerpColors(this._cBladeClean, this._cBladeBlood, blood * 0.65);
      this.playerKatana.bladeMat.emissive.lerpColors(this._cEmissiveClean, this._cEmissiveBlood, blood * 0.7);
      this.playerKatana.bladeMat.emissiveIntensity = 0.22 + blood * 0.18;
    }

    // Maai Ring gravel reach overlays (only visible when player owns Maai Ring kata)
    const showMaai = Boolean(state.active && !state.finished && state.player.build?.passives?.includes('maai_ring'));
    if (this.playerMaaiRing && this.enemyMaaiRing && this.yariDeadRing) {
      if (showMaai) {
        const pBlade = state.player.build?.blade || 'katana';
        const pReach = pBlade === 'nodachi' ? 3.06 : pBlade === 'wakizashi' ? 2.08 : pBlade === 'bokken' ? 2.58 : pBlade === 'muramasa' ? 2.58 : pBlade === 'niten' ? 2.46 : 2.52;
        this.playerMaaiRing.visible = true;
        this.playerMaaiRing.position.set(state.player.x, 0.018, state.player.z);
        this.playerMaaiRing.scale.setScalar(pReach);

        const eAlive = state.enemy && state.enemy.state !== 'defeated';
        this.enemyMaaiRing.visible = eAlive;
        if (eAlive) {
          const eArch = state.enemy.archetype || 'ronin';
          const eReach = eArch === 'yari' ? 3.55 : eArch === 'odachi' ? 3.15 : eArch === 'iaido' ? 2.78 : eArch === 'niten' ? 2.48 : 2.55;
          this.enemyMaaiRing.position.set(state.enemy.x, 0.018, state.enemy.z);
          this.enemyMaaiRing.scale.setScalar(eReach);

          this.yariDeadRing.visible = eArch === 'yari';
          if (eArch === 'yari') {
            this.yariDeadRing.position.set(state.enemy.x, 0.019, state.enemy.z);
            this.yariDeadRing.scale.setScalar(1.92);
          }
        } else {
          this.yariDeadRing.visible = false;
        }
      } else {
        this.playerMaaiRing.visible = false;
        this.enemyMaaiRing.visible = false;
        this.yariDeadRing.visible = false;
      }
    }

    // Flicker cheap lantern glow sprites & sway instanced bamboo grove (1 draw call)
    for (const l of this.lanternHalos) {
      const flick = Math.sin(this.time * 5.2 + l.phase) * 0.07 + Math.sin(this.time * 13.7 + l.phase) * 0.03;
      l.mat.opacity = 0.74 + flick;
      const s = 2.55 + flick * 1.4;
      l.sprite.scale.set(s, s, 1);
    }
    if (this.bambooMesh) {
      this.bambooMesh.rotation.z = Math.sin(this.time * 0.85) * 0.012;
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

    // Update camera position (or comfort-safe XR Rig in WebXR!)
    const p = state.player;
    const e = state.enemy;
    const inXR = this.isXRPresenting();
    const activeEnemies = Array.isArray(state.enemies) && state.enemies.length > 0
      ? state.enemies
      : (state.enemy ? [state.enemy] : []);

    if (inXR) {
      // Comfort-safe WebXR rig: ZERO camera shake, ZERO FOV kicks, ZERO death head-roll!
      // Align rig so real physical headset position matches (p.x, p.z) in courtyard world space.
      const rigYaw = this.xrRig.rotation.y;
      const cosR = Math.cos(rigYaw);
      const sinR = Math.sin(rigYaw);
      const lx = this.camera.position.x;
      const lz = this.camera.position.z;
      const worldHeadOffX = lx * cosR + lz * sinR;
      const worldHeadOffZ = -lx * sinR + lz * cosR;
      this.xrRig.position.set(p.x - worldHeadOffX, 0, p.z - worldHeadOffZ);
      this.scene.fog.density = state.finished ? 0.032 : 0.048;
      this.lookYaw = state.xrHeadYaw ?? this.lookYaw;
      this._updateXRPhysicalBlades(dt);
    } else {
      const moveMag = Math.hypot(p.vx, p.vz);
      const bob = state.finished ? 0 : Math.sin(this.time * 10.5) * Math.min(moveMag, 3.5) * 0.014;
      const shakeX = (Math.random() - 0.5) * state.cameraShake * 0.12;
      const shakeY = (Math.random() - 0.5) * state.cameraShake * 0.12;

      const dxLook = e.x - p.x;
      const dzLook = e.z - p.z;
      const horizDist = Math.max(0.01, Math.hypot(dxLook, dzLook));
      let desiredYaw = Math.atan2(dxLook, dzLook);
      const desiredPitch = Math.atan2(1.32 - 1.56, horizDist);

      // Soft dual-framing in 2v1: gently lean toward the second rival, strictly capped to <= 28%
      // of the real horizontal half-FOV so your locked rival NEVER drifts out of sword alignment!
      const aliveList = Array.isArray(state.enemies)
        ? state.enemies.filter((en) => en && en.state !== 'defeated')
        : [];
      const hasDuo = aliveList.length > 1;
      if (hasDuo && !state.finished) {
        const other = aliveList.find((en) => en !== e);
        if (other) {
          const otherYaw = Math.atan2(other.x - p.x, other.z - p.z);
          let sep = otherYaw - desiredYaw;
          while (sep > Math.PI) sep -= Math.PI * 2;
          while (sep < -Math.PI) sep += Math.PI * 2;
          const absSep = Math.abs(sep);
          if (absSep < 1.35) {
            const vHalfRad = THREE.MathUtils.degToRad(this.camera.fov * 0.5);
            const hHalfRad = Math.atan(Math.tan(vHalfRad) * this.camera.aspect);
            const maxLean = hHalfRad * 0.28;
            const fade = Math.max(0, 1 - Math.max(0, absSep - 0.85) / 0.50);
            const lean = Math.min(absSep * 0.18, maxLean) * fade;
            desiredYaw += Math.sign(sep) * lean;
          }
        }
      }

      if (!this.cameraInitialized) {
        this.lookYaw = desiredYaw;
        this.lookPitch = desiredPitch;
        this.cameraInitialized = true;
      } else {
        // Shortest angular delta so the camera spins smoothly around to the next opponent
        let dYaw = desiredYaw - this.lookYaw;
        while (dYaw > Math.PI) dYaw -= Math.PI * 2;
        while (dYaw < -Math.PI) dYaw += Math.PI * 2;

        // Tight tracking during active movement/circling so sword never lags behind the rival;
        // crisp turn on manual pivot, smooth acquire on wave transitions.
        const turnSpeed = state.pivotTimer > 0 ? 15.0 : state.targetSwitchTimer > 0 ? 4.5 : 24.0;
        const alpha = 1 - Math.exp(-turnSpeed * dt);
        this.lookYaw += dYaw * alpha;
        this.lookPitch += (desiredPitch - this.lookPitch) * alpha;
      }

      const lookDirX = Math.sin(this.lookYaw) * Math.cos(this.lookPitch);
      const lookDirY = Math.sin(this.lookPitch);
      const lookDirZ = Math.cos(this.lookYaw) * Math.cos(this.lookPitch);

      if (state.finished && p.hp <= 0) {
        // Phase 1: Collapse viewport to the gravel as if really slain (gravity drop + side roll + thud settle)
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
        const floorX = p.x + shakeX + side * fall * 0.24;
        const floorY = 1.56 * (1 - fall) + 0.16 * fall + shakeY;
        const floorZ = p.z;
        const floorLookX = floorX + lookDirX * 3;
        const floorLookY = floorY + (lookDirY + fall * 0.18) * 3;
        const floorLookZ = floorZ + lookDirZ * 3;

        // Phase 2: Spirit floats gently upward above the courtyard to look down over all the bloodspill & fallen blades
        const spRaw = Math.max(0, Math.min(1, state.spiritT || 0));
        const s = spRaw * spRaw * (3 - 2 * spRaw); // smooth cubic ease-in-out

        if (s > 0.001) {
          // Ease fog slightly so the crimson pools & planted weapons read vividly from above
          this.scene.fog.density = 0.048 - s * 0.022;

          // Center the slow spirit orbit cleanly over the blood-soaked courtyard
          const focusX = p.x * 0.28;
          const focusZ = p.z * 0.28;
          const driftTime = Math.max(0, (state.deathElapsed || 0) - 1.15);
          const orbitAngle = this.lookYaw + Math.PI + driftTime * 0.09;
          const orbitRad = 4.2;

          const aerialX = focusX + Math.sin(orbitAngle) * orbitRad;
          const aerialY = 9.8;
          const aerialZ = focusZ + Math.cos(orbitAngle) * orbitRad;

          const camX = floorX + (aerialX - floorX) * s;
          const camY = floorY + (aerialY - floorY) * s;
          const camZ = floorZ + (aerialZ - floorZ) * s;

          const lx = floorLookX + (focusX - floorLookX) * s;
          const ly = floorLookY + (0.04 - floorLookY) * s;
          const lz = floorLookZ + (focusZ - floorLookZ) * s;

          this.camera.position.set(camX, camY, camZ);
          this.camera.lookAt(lx, ly, lz);
          this.camera.rotateZ(side * fall * 1.18 * (1 - s));
        } else {
          this.scene.fog.density = 0.048;
          this.camera.position.set(floorX, floorY, floorZ);
          this.camera.lookAt(floorLookX, floorLookY, floorLookZ);
          this.camera.rotateZ(side * fall * 1.18);
        }
      } else {
        this.scene.fog.density = 0.048;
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

      // Dynamic FOV kick on charge/lunge + subtle +5.5 deg width in 2v1 so both rivals breathe in portrait view
      const duoFovBoost = hasDuo && !state.finished ? 5.5 : 0;
      const targetFov = this.baseFov + duoFovBoost + p.lungeBoost * 8.0 - state.parryZoom * 5.0;
      if (Math.abs(targetFov - this.camera.fov) > 0.02) {
        this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 12);
        this.camera.updateProjectionMatrix();
      }

      // Project every alive rival's real 3D torso to 2D screen coordinates for direct screen-space slashing
      this.camera.updateMatrixWorld(true);
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      for (const en of activeEnemies) {
        if (!en || en.state === 'defeated') continue;
        this._tmpProj.set(en.x, 1.24, en.z).project(this.camera);
        const sx = (this._tmpProj.x * 0.5 + 0.5) * vw;
        const sy = (-this._tmpProj.y * 0.5 + 0.5) * vh;
        en._screenX = sx;
        en._screenY = sy;
        en._onScreen = this._tmpProj.z > -1 && this._tmpProj.z < 1 &&
          sx >= -48 && sx <= vw + 48 && sy >= -48 && sy <= vh + 48;
      }

      // Update First-Person Player Katana (in XR, the real Quest controller drives the katana directly)
      this._updatePlayerKatana(dt, state);
    }

    // Sync & update all active Rival Samurai Rigs (1v1 or 2v1 duo), Waiting Line, Projectiles & Sliced Remains
    this._syncActiveEnemyRigs(state);
    for (const en of activeEnemies) {
      if (!en || en.state === 'defeated') continue;
      const entry = this.enemyRigMap.get(en.id ?? 0);
      if (entry) this._updateEnemyRig(entry.rig, en, dt, state);
    }
    this._syncLineVisuals(state);
    this._syncProjectiles(state);
    this._updateSlicedRemains(dt);

    // Update 3D Sparks
    this.sparks.update(dt);

    // Update Slash Ribbons (reuse pre-allocated vectors to avoid per-frame GC)
    this.playerKatana.baseAnchor.getWorldPosition(this._tmpPBase);
    this.playerKatana.tipAnchor.getWorldPosition(this._tmpPTip);
    const pSlashing = inXR
      ? Boolean(this.xrInput?.blades?.primary?.swinging)
      : (p.action === 'slash' && p.actionT >= (p.chamberFrac || 0.2) && p.actionT < 0.94);
    const ribbonColor = this.playerBladeId === 'muramasa'
      ? (p.lungeBoost > 0.25 ? 0xff5436 : 0xe8242c)
      : this.playerBladeId === 'bokken'
        ? (p.lungeBoost > 0.25 ? 0xf5d18e : 0xdcb474)
        : (p.lungeBoost > 0.25 ? 0xffd37a : 0xeaf4ff);
    this.playerRibbon.sample(this._tmpPBase, this._tmpPTip, pSlashing, ribbonColor);

    if (inXR && this.playerBladeId === 'niten' && this.playerOffhandWeapon) {
      this.playerOffhandWeapon.baseAnchor.getWorldPosition(this._tmpOBase);
      this.playerOffhandWeapon.tipAnchor.getWorldPosition(this._tmpOTip);
      const oSlashing = Boolean(this.xrInput?.blades?.offhand?.swinging);
      this.playerOffhandRibbon.sample(this._tmpOBase, this._tmpOTip, oSlashing, 0xeaf4ff);
    } else if (this.playerOffhandRibbon) {
      this.playerOffhandRibbon.clear();
    }

    for (const en of activeEnemies) {
      if (!en || en.state === 'defeated') continue;
      const entry = this.enemyRigMap.get(en.id ?? 0);
      if (!entry) continue;
      const activeEnemyWeapon = (en.currentAttack?.offhand && entry.rig.offhandWeapon)
        ? entry.rig.offhandWeapon
        : entry.rig.katana;
      activeEnemyWeapon.baseAnchor.getWorldPosition(this._tmpEBase);
      activeEnemyWeapon.tipAnchor.getWorldPosition(this._tmpETip);
      const eSlashing = en.state === 'strike';
      const eRibbonColor = en.archetype === 'odachi' ? 0xffa65c : en.archetype === 'yari' ? 0xd0e4ff : en.archetype === 'iaido' ? 0xffe49c : 0xff7b5c;
      entry.ribbon.sample(this._tmpEBase, this._tmpETip, eSlashing, eRibbonColor);
    }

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
      // Hide first-person held blades once the spirit floats away from the fallen body
      const departed = (state.spiritT || 0) > 0.14;
      anchor.visible = !departed;
      if (this.playerOffhandAnchor) {
        this.playerOffhandAnchor.visible = !departed && this.playerBladeId === 'niten';
      }
      if (departed) return;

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
      if (this.playerOffhandAnchor?.visible) {
        this.playerOffhandAnchor.position.y += ((-0.75 - drop * 0.6) - this.playerOffhandAnchor.position.y) * rate;
      }
      return;
    }
    anchor.visible = true;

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
      // Instant straight dart forward (minimal 8% coil, snappy full extension, crisp return)
      const poke = t < 0.08
        ? -(t / 0.08) * 0.05
        : Math.sin(Math.pow((t - 0.08) / 0.92, 0.58) * Math.PI);
      hiltX = 0.04;
      hiltY = -halfH * 0.64 + poke * 0.16;
      hiltZ = -0.44 - poke * 0.56;
      bladeDir = new THREE.Vector3(-0.04, 0.20, -0.98).normalize();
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
    const baseRate = p.action === 'slash' ? 34 : p.action === 'thrust' ? 38 : 10;
    const rate = Math.min(1, dt * baseRate * (1 - strain * 0.24));

    anchor.position.x += (hiltX - anchor.position.x) * rate;
    anchor.position.y += (hiltY - anchor.position.y) * rate;
    anchor.position.z += (hiltZ - anchor.position.z) * rate;
    k.quaternion.slerp(targetQuat, rate);

    // Actively animate Twin Blades off-hand Wakizashi so it moves naturally with stance, guard & cuts
    if (this.playerOffhandAnchor?.visible && this.playerOffhandWeapon) {
      const offAnchor = this.playerOffhandAnchor;
      const offGroup = this.playerOffhandWeapon.group;
      let ox, oy, oz, offDir;

      if (p.guardActive) {
        // Crossed twin-blade guard!
        ox = -halfW * 0.52;
        oy = -halfH * 0.56;
        oz = -0.58;
        offDir = new THREE.Vector3(0.55, 0.78, -0.30).normalize();
      } else if (p.action === 'slash') {
        // Dynamic counter-balance tucked low-left as main blade cleaves
        const drive = Math.sin(Math.min(1, p.actionT) * Math.PI);
        ox = -halfW * 0.86 - drive * 0.08;
        oy = -halfH * 0.86 + drive * 0.14;
        oz = -0.52 + drive * 0.06;
        offDir = new THREE.Vector3(0.32 + drive * 0.28, 0.65 - drive * 0.18, -0.68).normalize();
      } else {
        // Low-left breathing stance tucked cleanly out of center vision
        ox = -halfW * 0.84 - tip.x * 0.04;
        oy = -halfH * 0.92 - 0.04 + idleSway * 1.1 - strain * 0.04;
        oz = -0.46;
        offDir = new THREE.Vector3(0.36, 0.62 + idleSway * 1.4, -0.70).normalize();
      }

      const offQuat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), offDir);
      const oRate = Math.min(1, dt * (p.guardActive ? 18 : 12));
      offAnchor.position.x += (ox - offAnchor.position.x) * oRate;
      offAnchor.position.y += (oy - offAnchor.position.y) * oRate;
      offAnchor.position.z += (oz - offAnchor.position.z) * oRate;
      offGroup.quaternion.slerp(offQuat, oRate);
    }
  }

  _updateEnemyRig(rig, e, dt, state) {
    const p = state.player;
    if (!rig || !e) return;

    // Hide active rig once defeated so it doesn't overlap the planted blade in fallenGroup
    rig.root.visible = e.state !== 'defeated';
    if (!rig.root.visible) return;

    rig.root.position.set(e.x, 0, e.z);
    // Face player (+Z points toward player, +X points to player's left)
    const yaw = Math.atan2(p.x - e.x, p.z - e.z);
    rig.root.rotation.y = yaw;

    // Living shape-shifting smoke vortex (phase-offset per rival so duo smoke swirls organically!)
    const phaseOff = ((e.id || 0) * 1.73) % 6.28;
    const hover = Math.sin(this.time * 2.4 + phaseOff) * 0.04;
    if (rig.smoke) {
      updateSmokeBody(rig.smoke, dt, this.time + phaseOff);
    }

    // Target floating primary weapon transform in rival local space
    const arch = e.archetype || 'ronin';
    let sx = 0.06;
    let sy = 1.24 + hover;
    let sz = 0.38;
    let rx = 0.52;
    let ry = -0.18;
    let rz = -0.24;
    let glintOpacity = 0;

    // Off-hand Wakizashi target transform (for Niten twin-blade archetype)
    let ox = 0.38;
    let oy = 1.08 + hover;
    let oz = 0.16;
    let orx = 0.62;
    let ory = 0.14;
    let orz = 0.40;

    const atk = e.currentAttack;
    const dirX = atk ? Math.cos(atk.angle) : 1;
    const dirY = atk ? Math.sin(atk.angle) : 0.6;
    const isOffhandAtk = Boolean(atk && atk.offhand && rig.offhandPivot);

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

      ox = -side * 0.50 * amp * knock;
      oy = 1.12 + 0.12 * amp * knock;
      oz = 0.05 - 0.22 * amp * knock;
      orx = 0.42 - 0.5 * amp * knock;
      ory = side * 0.4 * amp * knock;
      orz = -side * 0.75 * amp * knock;
    } else if (e.state === 'windup' && atk) {
      const t = Math.min(1, e.stateT);
      const ease = 1 - Math.pow(1 - t, 2);

      if (isOffhandAtk) {
        // Main katana holds steady flank guard while off-hand wakizashi chambers
        sx = -0.46;
        sy = 1.38 + hover;
        sz = 0.04;
        rx = 0.26;
        ry = 0.22;
        rz = -0.34;

        ox = dirX * 0.54 * ease;
        oy = 1.22 + dirY * 0.36 * ease;
        oz = -0.14 * ease;
        orx = 0.30 - dirY * 0.38 * ease;
        ory = dirX * 0.42 * ease;
        orz = (atk.angle - Math.PI * 0.5) * ease;
      } else if (arch === 'yari') {
        if (atk.isThrust) {
          // Draw the long spear shaft straight back, silver tip dead-center
          sx = -0.06 * (1 - ease);
          sy = 1.24;
          sz = -0.82 * ease;
          rx = Math.PI * 0.5;
          ry = 0;
          rz = 0;
        } else {
          // Wide horizontal spear sweep chambered to the flank
          sx = dirX * 0.42 * ease;
          sy = 1.18;
          sz = -0.32 * ease;
          rx = Math.PI * 0.48;
          ry = dirX * 0.98 * ease;
          rz = 0;
        }
      } else if (arch === 'iaido') {
        // Coiled stillness low at the hip with a brief hilt glint before exploding out
        sx = 0.42;
        sy = 0.82;
        sz = -0.14 * ease;
        rx = 1.18;
        ry = -0.38;
        rz = 1.38;
        glintOpacity = t > 0.58 ? Math.min(0.85, (t - 0.58) * 2.2) : 0;
      } else if (arch === 'odachi') {
        // Heavy towering heave far behind the shoulder
        sx = dirX * 0.72 * ease;
        sy = 1.46 + dirY * 0.52 * ease;
        sz = -0.26 * ease;
        rx = 0.12 - dirY * 0.55 * ease;
        ry = dirX * 0.48 * ease;
        rz = (atk.angle - Math.PI * 0.5) * ease;
      } else if (atk.isThrust) {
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
    } else if (e.state === 'strike' && atk) {
      const t = Math.min(1, e.stateT);
      const ease = 1 - Math.pow(1 - t, 3);
      const sweep = 1 - ease * 2; // +1 -> -1

      if (isOffhandAtk) {
        sx = -0.44;
        sy = 1.36;
        sz = 0.06;
        rx = 0.30;
        ry = 0.20;
        rz = -0.32;

        ox = dirX * 0.60 * sweep;
        oy = 1.24 + dirY * 0.40 * sweep;
        oz = 0.18 + Math.sin(t * Math.PI) * 0.46;
        orx = 0.96 + Math.sin(t * Math.PI) * 0.38;
        ory = dirX * 0.48 * sweep;
        orz = (atk.angle - Math.PI * 0.5) - (1 - sweep) * 0.32;
      } else if (arch === 'yari') {
        if (atk.isThrust) {
          const poke = Math.sin(t * Math.PI);
          sx = 0;
          sy = 1.24;
          sz = -0.68 + poke * 1.42;
          rx = Math.PI * 0.5;
          ry = 0;
          rz = 0;
        } else {
          sx = dirX * 0.44 * sweep;
          sy = 1.18;
          sz = -0.18 + Math.sin(t * Math.PI) * 0.42;
          rx = Math.PI * 0.48;
          ry = dirX * 1.05 * sweep;
          rz = 0;
        }
      } else if (arch === 'odachi') {
        sx = dirX * 0.74 * sweep;
        sy = 1.36 + dirY * 0.54 * sweep;
        sz = 0.16 + Math.sin(t * Math.PI) * 0.56;
        rx = 1.02 + Math.sin(t * Math.PI) * 0.46;
        ry = dirX * 0.55 * sweep;
        rz = (atk.angle - Math.PI * 0.5) - (1 - sweep) * 0.38;
      } else if (atk.isThrust) {
        const poke = Math.sin(t * Math.PI);
        sx = 0;
        sy = 1.34;
        sz = -0.25 + poke * 1.05;
        rx = Math.PI * 0.5;
        ry = 0;
        rz = 0;
      } else {
        // Whip across the 3D cut plane from origin to end
        sx = dirX * 0.62 * sweep;
        sy = 1.32 + dirY * 0.46 * sweep;
        sz = 0.14 + Math.sin(t * Math.PI) * 0.48;
        rx = 0.95 + Math.sin(t * Math.PI) * 0.42;
        ry = dirX * 0.5 * sweep;
        rz = (atk.angle - Math.PI * 0.5) - (1 - sweep) * 0.35;
      }
    } else if (e.state === 'deflect') {
      // Physically snap the floating weapon across the player's cut line to intercept steel!
      const t = Math.min(1, e.stateT);
      const kick = Math.sin(t * Math.PI);
      sx = 0.0;
      sy = 1.32 + kick * 0.06;
      sz = 0.42 - kick * 0.14;
      rx = arch === 'yari' ? 0.68 : 0.22;
      ry = 0.0;
      rz = (e.deflectAngle - Math.PI * 0.5) + kick * 0.18;
      glintOpacity = 0;
    } else if (e.state === 'recover') {
      if (arch === 'yari') {
        sx = -0.26;
        sy = 0.94;
        sz = 0.14;
        rx = 1.62;
        ry = 0.24;
        rz = -0.28;
      } else if (arch === 'odachi') {
        sx = -0.34;
        sy = 0.86;
        sz = 0.24;
        rx = 1.28;
        ry = 0.26;
        rz = -0.52;
      } else if (arch === 'iaido') {
        // Brief zanshin follow-through held wide after the flash draw
        sx = -0.46;
        sy = 1.10;
        sz = 0.28;
        rx = 1.02;
        ry = 0.38;
        rz = -0.64;
      } else {
        sx = -0.28;
        sy = 1.05;
        sz = 0.22;
        rx = 0.92;
        ry = 0.2;
        rz = -0.45;
      }
    } else {
      // Classic kenjutsu & archetype guard stances expressed purely through the floating weapon(s)
      if (e.stance === 'yari') {
        sx = -0.28;
        sy = 1.08 + hover;
        sz = -0.14;
        rx = 1.26;
        ry = -0.14;
        rz = 0.06;
      } else if (e.stance === 'niten') {
        sx = -0.36;
        sy = 1.44 + hover;
        sz = 0.08;
        rx = 0.34;
        ry = 0.16;
        rz = -0.28;
      } else if (e.stance === 'iaido') {
        // Low-tucked hip posture — eerie stillness
        sx = 0.36;
        sy = 0.86 + hover * 0.35;
        sz = 0.02;
        rx = 1.12;
        ry = -0.32;
        rz = 1.32;
      } else if (e.stance === 'jodan') {
        sx = 0.0;
        sy = (arch === 'odachi' ? 1.80 : 1.72) + hover;
        sz = -0.04;
        rx = arch === 'odachi' ? -0.38 : -0.32;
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

    if (rig.offhandPivot) {
      const op = rig.offhandPivot;
      op.position.x += (ox - op.position.x) * rate;
      op.position.y += (oy - op.position.y) * rate;
      op.position.z += ((oz + 0.24) - op.position.z) * rate;
      op.rotation.x += (orx - op.rotation.x) * rate;
      op.rotation.y += (ory - op.rotation.y) * rate;
      op.rotation.z += (orz - op.rotation.z) * rate;
    }

    rig.katana.glint.material.opacity = glintOpacity;
    if (rig.offhandWeapon) {
      rig.offhandWeapon.glint.material.opacity = 0;
    }
  }

  getClashPoint(state) {
    // Midpoint in front of camera between player and rival
    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    return this.camera.position.clone().addScaledVector(dir, Math.min(1.25, state.distance * 0.52)).add(new THREE.Vector3(0, -0.12, 0));
  }
}
