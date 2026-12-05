import * as THREE from 'three';
import { pointToSegment3DDist } from './xr-input.js';

function disposeGroup(group) {
  if (!group) return;
  group.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m.map) m.map.dispose();
        m.dispose();
      }
    }
  });
}

function makeOfudaTexture(card) {
  const c = document.createElement('canvas');
  c.width = 320;
  c.height = 460;
  const ctx = c.getContext('2d');

  // Aged washi paper background
  const isOver = card.kind === 'overloaded';
  const isDef = card.kind === 'defective';
  const grad = ctx.createLinearGradient(0, 0, 320, 460);
  if (isDef) {
    grad.addColorStop(0, '#cfc7b8');
    grad.addColorStop(1, '#a99f8e');
  } else if (isOver) {
    grad.addColorStop(0, '#ead9bf');
    grad.addColorStop(1, '#c9ab88');
  } else {
    grad.addColorStop(0, '#f0e4cc');
    grad.addColorStop(1, '#d4bf99');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 320, 460);

  // Subtle double paper border
  ctx.strokeStyle = isOver ? 'rgba(136, 28, 22, 0.72)' : 'rgba(42, 32, 22, 0.45)';
  ctx.lineWidth = 4;
  ctx.strokeRect(14, 14, 292, 432);
  ctx.lineWidth = 1.5;
  ctx.strokeRect(22, 22, 276, 416);

  // Vermilion seal stamp top-right
  ctx.strokeStyle = isDef ? '#4d463c' : '#9f231b';
  ctx.fillStyle = isDef ? '#4d463c' : '#9f231b';
  ctx.lineWidth = 3;
  ctx.strokeRect(244, 34, 42, 42);
  ctx.font = '700 24px "Hiragino Mincho ProN", Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(card.seal || '印', 265, 56);

  // Main Kanji
  ctx.fillStyle = isOver ? '#7c1812' : '#1c1612';
  ctx.font = '700 62px "Hiragino Mincho ProN", "Yu Mincho", Georgia, serif';
  ctx.fillText(card.kanji || '', 160, 148);

  // Name
  ctx.fillStyle = '#2a2018';
  ctx.font = '700 26px -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText((card.name || '').toUpperCase(), 160, 206);

  // Rule
  ctx.strokeStyle = 'rgba(42, 32, 22, 0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(64, 232);
  ctx.lineTo(256, 232);
  ctx.stroke();

  // Pros & cons
  let y = 276;
  ctx.font = '600 21px -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillStyle = '#241c14';
  for (const pro of (card.pros || [])) {
    ctx.fillText(pro, 160, y, 252);
    y += 34;
  }
  ctx.fillStyle = '#8b231b';
  for (const con of (card.cons || [])) {
    ctx.fillText(`− ${con}`, 160, y, 252);
    y += 34;
  }

  // Footer hint
  ctx.fillStyle = 'rgba(54, 42, 30, 0.56)';
  ctx.font = '600 16px -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText('SLASH TO CLAIM', 160, 412);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makePlaqueTexture(title, sub = '', tone = 'gold') {
  const c = document.createElement('canvas');
  c.width = 420;
  c.height = 140;
  const ctx = c.getContext('2d');

  ctx.fillStyle = tone === 'red' ? 'rgba(34, 12, 14, 0.92)' : 'rgba(16, 18, 26, 0.92)';
  ctx.fillRect(0, 0, 420, 140);
  ctx.strokeStyle = tone === 'gold' ? 'rgba(234, 185, 98, 0.85)' : tone === 'red' ? 'rgba(224, 92, 74, 0.85)' : 'rgba(220, 226, 238, 0.55)';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 412, 132);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = tone === 'gold' ? '#f4d898' : '#f2ece1';
  ctx.font = '800 34px -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText(title, 210, sub ? 54 : 72);

  if (sub) {
    ctx.fillStyle = 'rgba(242, 236, 225, 0.68)';
    ctx.font = '500 20px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(sub, 210, 98);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeResultHeaderTexture(heading, sub, statsLine) {
  const c = document.createElement('canvas');
  c.width = 640;
  c.height = 240;
  const ctx = c.getContext('2d');

  ctx.fillStyle = 'rgba(12, 14, 22, 0.88)';
  ctx.fillRect(0, 0, 640, 240);
  ctx.strokeStyle = 'rgba(234, 185, 98, 0.55)';
  ctx.lineWidth = 3;
  ctx.strokeRect(4, 4, 632, 232);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f2ece1';
  ctx.font = '800 48px "Hiragino Mincho ProN", Georgia, serif';
  ctx.fillText(heading, 320, 64);

  ctx.fillStyle = 'rgba(234, 185, 98, 0.85)';
  ctx.font = '600 24px -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText(sub, 320, 122);

  ctx.fillStyle = 'rgba(242, 236, 225, 0.86)';
  ctx.font = '600 26px -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText(statsLine, 320, 182);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class XRUiManager {
  constructor(scene, callbacks = {}) {
    this.scene = scene;
    this.cb = callbacks;

    this.root = new THREE.Group();
    this.root.visible = false;
    this.scene.scene.add(this.root);

    // 1. Off-hand wrist breath/fatigue/bleed gauge
    this._wristCanvas = document.createElement('canvas');
    this._wristCanvas.width = 256;
    this._wristCanvas.height = 76;
    this._wristCtx = this._wristCanvas.getContext('2d');
    this._wristTex = new THREE.CanvasTexture(this._wristCanvas);
    this._wristTex.colorSpace = THREE.SRGBColorSpace;
    this.wristMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.16, 0.048),
      new THREE.MeshBasicMaterial({ map: this._wristTex, transparent: true, side: THREE.DoubleSide, depthTest: false })
    );
    this.wristMesh.renderOrder = 10;
    this.wristMesh.position.set(0, 0.055, 0.03);
    this.wristMesh.rotation.set(-0.75, 0, 0);
    this._wristSig = '';

    // 2. Floating Kanji Callout sprite
    this._calloutCanvas = document.createElement('canvas');
    this._calloutCanvas.width = 256;
    this._calloutCanvas.height = 128;
    this._calloutCtx = this._calloutCanvas.getContext('2d');
    this._calloutTex = new THREE.CanvasTexture(this._calloutCanvas);
    this._calloutTex.colorSpace = THREE.SRGBColorSpace;
    this.calloutMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.46, 0.23),
      new THREE.MeshBasicMaterial({ map: this._calloutTex, transparent: true, opacity: 0, depthWrite: false, depthTest: false })
    );
    this.calloutMesh.renderOrder = 12;
    this.calloutMesh.visible = false;
    this.root.add(this.calloutMesh);
    this._calloutLife = 0;
    this._calloutMax = 0.65;

    // 3. Comfort VR Hit Vignette ring (brief crimson edge pulse instead of camera shake)
    this._vigMesh = this._buildVignetteMesh();
    this.scene.camera.add(this._vigMesh);
    this._vigFlash = 0;

    // 4. Interactive slashable 3D containers (between-wave ofuda cards & Fallen/Victory slate)
    this.offerGroup = null;
    this.offerItems = []; // { mesh, center: Vector3, radius, action: fn }
    this.endGroup = null;
    this.endItems = [];
    this._interactCooldown = 0;

    this._tmpHeadPos = new THREE.Vector3();
    this._tmpHeadDir = new THREE.Vector3();
    this._tmpRight = new THREE.Vector3();
    this._tmpCenter = new THREE.Vector3();
  }

  _buildVignetteMesh() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(128, 128, 62, 128, 128, 126);
    g.addColorStop(0, 'rgba(155, 16, 18, 0)');
    g.addColorStop(0.68, 'rgba(155, 16, 18, 0.16)');
    g.addColorStop(1, 'rgba(130, 8, 12, 0.78)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    const tex = new THREE.CanvasTexture(c);
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0,
      depthTest: false,
      depthWrite: false
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.46), mat);
    mesh.position.set(0, 0, -0.22);
    mesh.renderOrder = 20;
    mesh.visible = false;
    return mesh;
  }

  setVisible(flag) {
    this.root.visible = Boolean(flag);
    this._vigMesh.visible = Boolean(flag);
    this.wristMesh.visible = Boolean(flag);
    if (!flag) {
      this.clearOffer();
      this.clearEndSlate();
    }
  }

  attachWristTo(controllerGroup) {
    if (!controllerGroup) return;
    if (this.wristMesh.parent !== controllerGroup) {
      controllerGroup.add(this.wristMesh);
    }
  }

  flashHit() {
    this._vigFlash = 0.85;
  }

  showCallout(jp, tone = 'gold') {
    if (!this.scene.isXRPresenting()) return;
    const ctx = this._calloutCtx;
    ctx.clearRect(0, 0, 256, 128);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 72px "Hiragino Mincho ProN", "Yu Mincho", Georgia, serif';
    ctx.fillStyle = tone === 'red' ? '#ff6b57' : tone === 'subtle' ? '#d8dee8' : '#eab962';
    ctx.shadowColor = 'rgba(0,0,0,0.85)';
    ctx.shadowBlur = 12;
    ctx.fillText(jp, 128, 66);
    this._calloutTex.needsUpdate = true;

    const xrCam = this.scene.renderer.xr.getCamera();
    xrCam.getWorldPosition(this._tmpHeadPos);
    xrCam.getWorldDirection(this._tmpHeadDir);
    this._tmpHeadDir.y = 0;
    if (this._tmpHeadDir.lengthSq() < 1e-4) this._tmpHeadDir.set(0, 0, -1);
    this._tmpHeadDir.normalize();

    this.calloutMesh.position.copy(this._tmpHeadPos).addScaledVector(this._tmpHeadDir, 1.85);
    this.calloutMesh.position.y = Math.max(1.25, this._tmpHeadPos.y + 0.16);
    this.calloutMesh.lookAt(this._tmpHeadPos.x, this.calloutMesh.position.y, this._tmpHeadPos.z);
    this.calloutMesh.visible = true;
    this._calloutLife = this._calloutMax;
  }

  _placeInFrontOfHead(group, dist = 1.15, yOffset = -0.14) {
    const xrCam = this.scene.renderer.xr.getCamera();
    xrCam.getWorldPosition(this._tmpHeadPos);
    xrCam.getWorldDirection(this._tmpHeadDir);
    this._tmpHeadDir.y = 0;
    if (this._tmpHeadDir.lengthSq() < 1e-4) this._tmpHeadDir.set(0, 0, -1);
    this._tmpHeadDir.normalize();

    group.position.copy(this._tmpHeadPos).addScaledVector(this._tmpHeadDir, dist);
    group.position.y = Math.max(0.95, this._tmpHeadPos.y + yOffset);
    group.lookAt(this._tmpHeadPos.x, group.position.y, this._tmpHeadPos.z);
  }

  showOffer(cards, clearedWave, tired = false) {
    this.clearOffer();
    if (!this.scene.isXRPresenting()) return;

    const g = new THREE.Group();
    this._placeInFrontOfHead(g, 1.08, -0.06);
    this.root.add(g);
    this.offerGroup = g;
    this.offerItems = [];
    this._interactCooldown = 0.45; // brief guard so the lethal kill follow-through doesn't instantly slice a card!

    const spacing = 0.48;
    for (let i = 0; i < cards.length; i++) {
      const card = cards[i];
      const tex = makeOfudaTexture(card);
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(0.36, 0.52),
        new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide })
      );
      const offsetX = cards.length === 1 ? 0 : (i - (cards.length - 1) * 0.5) * spacing;
      mesh.position.set(offsetX, 0.08, 0);
      mesh.rotation.y = -offsetX * 0.25;
      g.add(mesh);
      this.offerItems.push({
        mesh,
        radius: 0.26,
        action: () => this.cb.onSelectOffer?.(card.id)
      });
    }

    // Lower REST / PASS slip
    const passTex = makePlaqueTexture(tired ? 'REST · 息' : 'PASS · 退', tired ? 'Slash to clear tiredness' : 'Slash to skip', 'muted');
    const passMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.42, 0.14),
      new THREE.MeshBasicMaterial({ map: passTex, transparent: true, side: THREE.DoubleSide })
    );
    passMesh.position.set(0, -0.32, 0.04);
    g.add(passMesh);
    this.offerItems.push({
      mesh: passMesh,
      radius: 0.18,
      action: () => this.cb.onPassOffer?.()
    });
  }

  clearOffer() {
    if (this.offerGroup) {
      this.root.remove(this.offerGroup);
      disposeGroup(this.offerGroup);
      this.offerGroup = null;
    }
    this.offerItems = [];
  }

  showEndSlate(combat, isVictory = false) {
    this.clearEndSlate();
    if (!this.scene.isXRPresenting()) return;

    const g = new THREE.Group();
    this._placeInFrontOfHead(g, 1.18, -0.04);
    this.root.add(g);
    this.endGroup = g;
    this.endItems = [];
    this._interactCooldown = 0.55;

    const heading = isVictory ? '勝  VICTORY' : '敗  FALLEN';
    const sub = isVictory ? 'Wave 10 · Kensei Felled' : `Wave ${combat.wave || 1}`;
    const stats = `斬 ${combat.kills || 0}   ·   見切 ${combat.stats?.parries || 0}   ·   ${(combat.elapsed || 0).toFixed(1)}s`;
    const headMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.76, 0.28),
      new THREE.MeshBasicMaterial({ map: makeResultHeaderTexture(heading, sub, stats), transparent: true, side: THREE.DoubleSide })
    );
    headMesh.position.set(0, 0.22, 0);
    g.add(headMesh);

    const primaryLabel = isVictory ? 'ENDLESS' : 'AGAIN';
    const primaryMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.38, 0.14),
      new THREE.MeshBasicMaterial({ map: makePlaqueTexture(primaryLabel, 'Slash to fight', 'gold'), transparent: true, side: THREE.DoubleSide })
    );
    primaryMesh.position.set(-0.22, -0.10, 0.03);
    g.add(primaryMesh);
    this.endItems.push({
      mesh: primaryMesh,
      radius: 0.18,
      action: () => (isVictory ? this.cb.onEndless?.() : this.cb.onRematch?.())
    });

    const scrollMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.38, 0.14),
      new THREE.MeshBasicMaterial({ map: makePlaqueTexture('SCROLL · 画', 'Exit VR to save', 'muted'), transparent: true, side: THREE.DoubleSide })
    );
    scrollMesh.position.set(0.22, -0.10, 0.03);
    g.add(scrollMesh);
    this.endItems.push({
      mesh: scrollMesh,
      radius: 0.18,
      action: () => this.cb.onExitToScroll?.()
    });
  }

  clearEndSlate() {
    if (this.endGroup) {
      this.root.remove(this.endGroup);
      disposeGroup(this.endGroup);
      this.endGroup = null;
    }
    this.endItems = [];
  }

  _updateWristGauge(combat) {
    const p = combat.player;
    const stam = Math.round(Math.max(0, Math.min(100, p.stamina)));
    const bleed = Math.round(Math.max(0, Math.min(100, 100 - p.maxStamina)));
    const fat = Math.round(Math.max(0, Math.min(100 - bleed, p.fatigue || 0)));
    const sig = `${combat.wave}:${combat.kills}:${stam}:${fat}:${bleed}`;
    if (sig === this._wristSig) return;
    this._wristSig = sig;

    const ctx = this._wristCtx;
    ctx.clearRect(0, 0, 256, 76);

    ctx.fillStyle = 'rgba(10, 12, 18, 0.78)';
    ctx.beginPath();
    ctx.roundRect(2, 2, 252, 72, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(234, 185, 98, 0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Top row: Wave + Kills
    ctx.fillStyle = '#f2ece1';
    ctx.font = '700 20px "Hiragino Mincho ProN", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`波 ${combat.wave}   ·   斬 ${combat.kills}`, 16, 25);

    // Bottom bar: Breath (gold) | Fatigue (ash) | Wound Blood (crimson)
    const bx = 14, by = 48, bw = 228, bh = 12;
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(bx, by, bw, bh);

    ctx.fillStyle = stam < 32 ? '#e07a42' : '#eab962';
    ctx.fillRect(bx, by, bw * (stam / 100), bh);

    if (fat > 0) {
      const fx = bx + bw * (1 - (bleed + fat) / 100);
      ctx.fillStyle = 'rgba(154, 164, 182, 0.62)';
      ctx.fillRect(fx, by, bw * (fat / 100), bh);
    }
    if (bleed > 0) {
      const rx = bx + bw * (1 - bleed / 100);
      ctx.fillStyle = 'rgba(195, 38, 28, 0.85)';
      ctx.fillRect(rx, by, bw * (bleed / 100), bh);
    }

    this._wristTex.needsUpdate = true;
  }

  _checkSlashableItems(items, blade, triggerPressed) {
    if (!items || items.length === 0 || !blade || !blade.init) return false;
    const isSlashing = blade.speed >= 1.05;
    if (!isSlashing && !triggerPressed) return false;

    for (const item of items) {
      item.mesh.getWorldPosition(this._tmpCenter);
      const dist = pointToSegment3DDist(this._tmpCenter, blade.base, blade.tip);
      if (dist <= item.radius) {
        item.action();
        return true;
      }
    }
    return false;
  }

  update(dt, combat, xrInput) {
    if (!this.scene.isXRPresenting()) return;
    this._interactCooldown = Math.max(0, this._interactCooldown - dt);

    // 1. Update wrist gauge
    this._updateWristGauge(combat);

    // 2. Fade floating kanji callout
    if (this._calloutLife > 0) {
      this._calloutLife -= dt;
      const frac = Math.max(0, this._calloutLife / this._calloutMax);
      this.calloutMesh.material.opacity = Math.min(1, frac * 1.4);
      this.calloutMesh.position.y += dt * 0.14;
      if (this._calloutLife <= 0) this.calloutMesh.visible = false;
    }

    // 3. Comfort crimson vignette (pulse on hit + gentle distress breath)
    this._vigFlash = Math.max(0, this._vigFlash - dt * 2.8);
    const bloodLoss = Math.max(0, 1 - (combat.player.maxStamina ?? 100) / 100);
    const baseVig = bloodLoss > 0.25 ? (bloodLoss - 0.25) * 0.5 : 0;
    this._vigMesh.material.opacity = Math.min(0.85, Math.max(baseVig, this._vigFlash));

    // 4. Gently float interactive 3D cards & check katana slash selection
    const t = this.scene.time || 0;
    if (this.offerGroup) {
      for (let i = 0; i < this.offerItems.length; i++) {
        const it = this.offerItems[i];
        it.mesh.position.y += Math.sin(t * 2.6 + i * 1.4) * dt * 0.012;
      }
    }

    if (this._interactCooldown <= 0 && xrInput) {
      const blade = xrInput.getPrimaryBladeState();
      const trig = xrInput.consumeSwordTriggerPress();
      if (this.offerItems.length > 0 && this._checkSlashableItems(this.offerItems, blade, trig)) {
        xrInput.pulsePreset('card');
        this.clearOffer();
      } else if (this.endItems.length > 0 && this._checkSlashableItems(this.endItems, blade, trig)) {
        xrInput.pulsePreset('card');
        this.clearEndSlate();
      }
    }
  }
}
