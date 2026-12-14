/**
 * PixiJS v8 Chunked World Renderer for Find It.
 * - Chunky nearest-neighbor 128x128 pixel chunks with frustum culling.
 * - Smooth anti-aliased sprite textures for perfectly round orbs at every zoom level.
 * - Screen-space overlay for crisp shockwave rings, trails, lightning, and slingshot aim preview.
 */

import { GRID_W, GRID_H, CHUNK_SIZE, CHUNKS_X, CHUNKS_Y, START_X, START_Y, WORLD_CX, WORLD_CY, WORLD_RADIUS } from './grid.js';

const MAX_PARTICLES = 360;
const MAX_POPUPS = 18;
const BALL_TEX_SIZE = 64;

function makeSquareTexture(PIXI) {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 4;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 4, 4);
  const src = new PIXI.CanvasSource({ resource: c, scaleMode: 'nearest' });
  return new PIXI.Texture({ source: src });
}

function makeGlowTexture(PIXI) {
  const c = document.createElement('canvas');
  c.width = 48;
  c.height = 48;
  const ctx = c.getContext('2d');
  const grad = ctx.createRadialGradient(24, 24, 1, 24, 24, 24);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 48, 48);
  const src = new PIXI.CanvasSource({ resource: c, scaleMode: 'linear' });
  return new PIXI.Texture({ source: src });
}

function makeCircleBallTexture(PIXI) {
  const s = BALL_TEX_SIZE;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');
  const cx = s * 0.5;
  const cy = s * 0.5;
  const r = s * 0.46;

  // Machined gunmetal outer chassis bezel
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = '#252b36';
  ctx.fill();

  // Inner armor shell (tinted to orb color)
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.84, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  // Subtle vertical chassis seam
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.12, cy - r * 0.78);
  ctx.lineTo(cx - r * 0.12, cy + r * 0.78);
  ctx.strokeStyle = 'rgba(20, 24, 32, 0.45)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Forward-facing robot optic visor housing (points +X, rotated by velocity angle)
  ctx.beginPath();
  ctx.arc(cx + r * 0.34, cy, r * 0.28, 0, Math.PI * 2);
  ctx.fillStyle = '#141820';
  ctx.fill();

  // Glowing robot optic lens
  ctx.beginPath();
  ctx.arc(cx + r * 0.38, cy, r * 0.15, 0, Math.PI * 2);
  ctx.fillStyle = '#f8fafc';
  ctx.fill();

  const src = new PIXI.CanvasSource({ resource: c, scaleMode: 'linear' });
  return new PIXI.Texture({ source: src });
}

function makeSmasherBallTexture(PIXI) {
  const s = BALL_TEX_SIZE;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');
  const cx = s * 0.5;
  const cy = s * 0.5;
  const r = s * 0.46;

  // Heavy industrial bumper ring
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = '#1f242e';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.86, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  // Dark inner reactor core
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.46, 0, Math.PI * 2);
  ctx.fillStyle = '#141820';
  ctx.fill();

  // Bright central sensor LED
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.2, 0, Math.PI * 2);
  ctx.fillStyle = '#f8fafc';
  ctx.fill();

  // 4 cardinal chassis rivets
  ctx.fillStyle = 'rgba(20, 24, 32, 0.55)';
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * r * 0.66, cy + Math.sin(a) * r * 0.66, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }

  const src = new PIXI.CanvasSource({ resource: c, scaleMode: 'linear' });
  return new PIXI.Texture({ source: src });
}

function makeCutterBallTexture(PIXI) {
  const s = BALL_TEX_SIZE;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');
  const cx = s * 0.5;
  const cy = s * 0.5;
  ctx.beginPath();
  for (let k = 0; k < 12; k++) {
    const ang = (k * Math.PI) / 6;
    const rad = k % 2 === 0 ? s * 0.48 : s * 0.28;
    const x = cx + Math.cos(ang) * rad;
    const y = cy + Math.sin(ang) * rad;
    if (k === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  // Dark metallic hub + optic center
  ctx.beginPath();
  ctx.arc(cx, cy, s * 0.18, 0, Math.PI * 2);
  ctx.fillStyle = '#181e28';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, s * 0.08, 0, Math.PI * 2);
  ctx.fillStyle = '#f8fafc';
  ctx.fill();

  const src = new PIXI.CanvasSource({ resource: c, scaleMode: 'linear' });
  return new PIXI.Texture({ source: src });
}

export class PixiRenderer {
  constructor(canvas, containerEl) {
    this.canvas = canvas;
    this.containerEl = containerEl;
    this.PIXI = window.PIXI;
    this.app = null;

    this.world = null;
    this.chunkLayer = null;
    this.borderGfx = null;
    this.particleLayer = null;
    this.popupLayer = null;

    // Screen-space layers so circles, trails, rings, and aim lines never suffer low-poly scaling
    this.screenLayer = null;
    this.screenTrailsGfx = null;
    this.ballSpriteLayer = null;
    this.screenFxGfx = null;

    this.chunkSprites = new Array(CHUNKS_X * CHUNKS_Y).fill(null);
    this.chunkSources = new Array(CHUNKS_X * CHUNKS_Y).fill(null);
    this.ballSprites = new Map(); // ball.id -> { halo, body }

    this.particles = [];
    this.particleCursor = 0;
    this.rings = [];
    this.bolts = [];
    this.beams = [];
    this.popups = [];
    this.popupCursor = 0;
    this.aimPreview = null;
    this.deflectorPreview = null;

    this.viewW = 360;
    this.viewH = 480;

    this.camX = START_X + 0.5;
    this.camY = START_Y + 0.5;
    this.zoom = 30;
    this.targetCamX = START_X + 0.5;
    this.targetCamY = START_Y + 0.5;
    this.targetZoom = 30;
    this._cameraAnimating = false;

    this.shake = 0;
    this.reducedShake = false;
    this.time = 0;
    this._shakeX = 0;
    this._shakeY = 0;
  }

  async init(grid) {
    const PIXI = this.PIXI;
    if (!PIXI) {
      throw new Error('PixiJS failed to load');
    }

    this.app = new PIXI.Application();
    const rect = this.containerEl.getBoundingClientRect();
    this.viewW = Math.max(1, Math.floor(rect.width || window.innerWidth));
    this.viewH = Math.max(1, Math.floor(rect.height || window.innerHeight));

    await this.app.init({
      canvas: this.canvas,
      width: this.viewW,
      height: this.viewH,
      backgroundColor: 0x040303,
      backgroundAlpha: 1,
      antialias: false,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
      powerPreference: 'high-performance',
    });

    // World container (grid-space, nearest-neighbor chunky pixels)
    this.world = new PIXI.Container();
    this.app.stage.addChild(this.world);

    this.chunkLayer = new PIXI.Container();
    this.world.addChild(this.chunkLayer);

    this.borderGfx = new PIXI.Graphics();
    this.borderGfx.circle(WORLD_CX, WORLD_CY, WORLD_RADIUS);
    this.borderGfx.stroke({ width: 2.0, color: 0x334155, alpha: 0.75 });
    this.world.addChild(this.borderGfx);

    this.particleLayer = new PIXI.Container();
    this.world.addChild(this.particleLayer);

    this.popupLayer = new PIXI.Container();
    this.world.addChild(this.popupLayer);

    // Screen-space overlay for perfectly smooth balls, trails, rings & slingshot aim
    this.screenLayer = new PIXI.Container();
    this.app.stage.addChild(this.screenLayer);

    this.screenTrailsGfx = new PIXI.Graphics();
    this.screenLayer.addChild(this.screenTrailsGfx);

    this.ballSpriteLayer = new PIXI.Container();
    this.screenLayer.addChild(this.ballSpriteLayer);

    this.screenFxGfx = new PIXI.Graphics();
    this.screenLayer.addChild(this.screenFxGfx);

    this.squareTex = makeSquareTexture(PIXI);
    this.glowTex = makeGlowTexture(PIXI);
    this.circleTex = makeCircleBallTexture(PIXI);
    this.smasherTex = makeSmasherBallTexture(PIXI);
    this.cutterTex = makeCutterBallTexture(PIXI);

    for (let i = 0; i < MAX_PARTICLES; i++) {
      const sprite = new PIXI.Sprite(this.squareTex);
      sprite.anchor.set(0.5);
      sprite.visible = false;
      this.particleLayer.addChild(sprite);
      this.particles.push({
        sprite,
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        life: 0,
        maxLife: 1,
        size: 0.1,
        gravity: 3.2,
        isGlow: false,
      });
    }

    for (let i = 0; i < MAX_POPUPS; i++) {
      const txt = new PIXI.Text({
        text: '',
        style: {
          fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", sans-serif',
          fontSize: 18,
          fontWeight: '700',
          fill: '#ffffff',
          stroke: { color: '#030506', width: 3.5 },
        },
      });
      txt.anchor.set(0.5);
      txt.visible = false;
      this.popupLayer.addChild(txt);
      this.popups.push({
        txt,
        active: false,
        x: 0,
        y: 0,
        vy: -1.6,
        life: 0,
        maxLife: 1,
      });
    }

    this._syncDirtyChunks(grid);
    this.focusStartPocket(true);
  }

  setAimPreview(aim) {
    this.aimPreview = aim;
  }

  setDeflectorPreview(preview) {
    this.deflectorPreview = preview;
  }

  setCamera(x, y, zoom) {
    this.camX = x;
    this.camY = y;
    this.zoom = zoom;
    this.targetCamX = x;
    this.targetCamY = y;
    this.targetZoom = zoom;
    this._cameraAnimating = false;
    this._clampCamera();
    this._applyCameraTransform();
  }

  resetChunkSprites() {
    for (let i = 0; i < this.chunkSprites.length; i++) {
      if (this.chunkSprites[i]) {
        this.chunkLayer.removeChild(this.chunkSprites[i]);
        this.chunkSprites[i].destroy({ texture: true });
        this.chunkSprites[i] = null;
      }
      this.chunkSources[i] = null;
    }
  }

  getMinZoom() {
    const diam = WORLD_RADIUS * 2 + 48;
    return Math.min(this.viewW / diam, this.viewH / diam);
  }

  getMaxZoom() {
    return Math.max(88, Math.min(this.viewW, this.viewH) / 4);
  }

  _clampCamera() {
    const minZ = this.getMinZoom();
    const maxZ = this.getMaxZoom();
    this.zoom = Math.max(minZ, Math.min(maxZ, this.zoom));
    this.targetZoom = Math.max(minZ, Math.min(maxZ, this.targetZoom));

    const maxCamR = WORLD_RADIUS + 24;
    const clampPt = (x, y) => {
      const dx = x - WORLD_CX;
      const dy = y - WORLD_CY;
      const d = Math.hypot(dx, dy);
      if (d > maxCamR) {
        const s = maxCamR / d;
        return [WORLD_CX + dx * s, WORLD_CY + dy * s];
      }
      return [x, y];
    };
    [this.camX, this.camY] = clampPt(this.camX, this.camY);
    [this.targetCamX, this.targetCamY] = clampPt(this.targetCamX, this.targetCamY);
  }

  focusStartPocket(instant = false) {
    const desired = Math.min(this.viewW, this.viewH) / 12;
    const z = Math.max(this.getMinZoom(), Math.min(this.getMaxZoom(), desired));
    this.targetCamX = START_X + 0.5;
    this.targetCamY = START_Y + 0.5;
    this.targetZoom = z;
    if (instant) {
      this.camX = this.targetCamX;
      this.camY = this.targetCamY;
      this.zoom = z;
      this._cameraAnimating = false;
    } else {
      this._cameraAnimating = true;
    }
    this._applyCameraTransform();
  }

  fitExplored(grid, instant = false) {
    const w = Math.max(10, grid.maxExploredX - grid.minExploredX + 4);
    const h = Math.max(10, grid.maxExploredY - grid.minExploredY + 4);
    const cx = (grid.minExploredX + grid.maxExploredX) * 0.5;
    const cy = (grid.minExploredY + grid.maxExploredY) * 0.5;
    const z = Math.min(this.viewW / w, this.viewH / h) * 0.88;
    const clampedZ = Math.max(this.getMinZoom(), Math.min(this.getMaxZoom(), z));
    this.targetCamX = cx;
    this.targetCamY = cy;
    this.targetZoom = clampedZ;
    if (instant) {
      this.camX = cx;
      this.camY = cy;
      this.zoom = clampedZ;
      this._cameraAnimating = false;
    } else {
      this._cameraAnimating = true;
    }
    this._clampCamera();
    this._applyCameraTransform();
  }

  panByScreen(dx, dy) {
    this._cameraAnimating = false;
    this.camX -= dx / this.zoom;
    this.camY -= dy / this.zoom;
    this.targetCamX = this.camX;
    this.targetCamY = this.camY;
    this._clampCamera();
    this._applyCameraTransform();
  }

  zoomAtScreen(factor, clientX, clientY) {
    this._cameraAnimating = false;
    const before = this.screenToGrid(clientX, clientY);
    const rect = this.canvas.getBoundingClientRect();
    const lx = clientX - rect.left;
    const ly = clientY - rect.top;

    this.zoom = Math.max(this.getMinZoom(), Math.min(this.getMaxZoom(), this.zoom * factor));
    this.targetZoom = this.zoom;

    this.camX = before.x - (lx - this.viewW * 0.5) / this.zoom;
    this.camY = before.y - (ly - this.viewH * 0.5) / this.zoom;
    this.targetCamX = this.camX;
    this.targetCamY = this.camY;

    this._clampCamera();
    this._applyCameraTransform();
  }

  handleResize() {
    if (!this.app || !this.containerEl) return;
    const rect = this.containerEl.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width));
    const h = Math.max(1, Math.floor(rect.height));
    this.viewW = w;
    this.viewH = h;
    this.app.renderer.resize(w, h);
    this._clampCamera();
    this._applyCameraTransform();
  }

  _applyCameraTransform(shakeX = 0, shakeY = 0) {
    this._shakeX = shakeX;
    this._shakeY = shakeY;
    if (!this.world) return;
    this.world.scale.set(this.zoom);
    const px = this.viewW * 0.5 - this.camX * this.zoom + shakeX;
    const py = this.viewH * 0.5 - this.camY * this.zoom + shakeY;
    this.world.position.set(px, py);
  }

  worldToScreenX(gx) {
    return this.viewW * 0.5 + (gx - this.camX) * this.zoom + this._shakeX;
  }

  worldToScreenY(gy) {
    return this.viewH * 0.5 + (gy - this.camY) * this.zoom + this._shakeY;
  }

  screenToGrid(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const lx = clientX - rect.left;
    const ly = clientY - rect.top;
    const gx = this.camX + (lx - this.viewW * 0.5) / this.zoom;
    const gy = this.camY + (ly - this.viewH * 0.5) / this.zoom;
    const dx = gx - WORLD_CX;
    const dy = gy - WORLD_CY;
    return {
      x: gx,
      y: gy,
      inside: dx * dx + dy * dy <= WORLD_RADIUS * WORLD_RADIUS,
    };
  }

  _syncDirtyChunks(grid) {
    const PIXI = this.PIXI;
    const updated = grid.flushDirtyChunks();
    for (const chunk of updated) {
      const cIdx = chunk.cIdx;
      let src = this.chunkSources[cIdx];
      if (!src) {
        src = new PIXI.CanvasSource({
          resource: chunk.canvas,
          scaleMode: 'nearest',
        });
        const tex = new PIXI.Texture({ source: src });
        const sprite = new PIXI.Sprite(tex);
        sprite.position.set(chunk.cx * CHUNK_SIZE, chunk.cy * CHUNK_SIZE);
        sprite.width = CHUNK_SIZE;
        sprite.height = CHUNK_SIZE;
        this.chunkLayer.addChild(sprite);
        this.chunkSources[cIdx] = src;
        this.chunkSprites[cIdx] = sprite;
      } else {
        src.update();
      }
    }
  }

  _cullChunks() {
    const halfW = (this.viewW * 0.5) / this.zoom + 8;
    const halfH = (this.viewH * 0.5) / this.zoom + 8;
    const minX = this.camX - halfW;
    const maxX = this.camX + halfW;
    const minY = this.camY - halfH;
    const maxY = this.camY + halfH;

    for (let cy = 0; cy < CHUNKS_Y; cy++) {
      const y0 = cy * CHUNK_SIZE;
      const y1 = y0 + CHUNK_SIZE;
      const yVis = y1 >= minY && y0 <= maxY;
      for (let cx = 0; cx < CHUNKS_X; cx++) {
        const sp = this.chunkSprites[cy * CHUNKS_X + cx];
        if (!sp) continue;
        if (!yVis) {
          sp.visible = false;
          continue;
        }
        const x0 = cx * CHUNK_SIZE;
        const x1 = x0 + CHUNK_SIZE;
        sp.visible = x1 >= minX && x0 <= maxX;
      }
    }
  }

  _syncBallSprites(balls, isOverdrive) {
    const PIXI = this.PIXI;
    const aliveIds = new Set();

    for (const b of balls) {
      aliveIds.add(b.id);
      let pair = this.ballSprites.get(b.id);
      if (!pair) {
        const halo = new PIXI.Sprite(this.glowTex);
        halo.anchor.set(0.5);
        halo.blendMode = 'add';
        const tex =
          b.type === 'cutter' || b.type === 'drill'
            ? this.cutterTex
            : b.type === 'smasher' || b.type === 'vortex'
              ? this.smasherTex
              : this.circleTex;
        const body = new PIXI.Sprite(tex);
        body.anchor.set(0.5);
        this.ballSpriteLayer.addChild(halo, body);
        pair = { halo, body };
        this.ballSprites.set(b.id, pair);
      }

      const sx = this.worldToScreenX(b.x);
      const sy = this.worldToScreenY(b.y);
      const screenR = Math.max(2.5, b.radius * this.zoom);

      // Halo glow only during Overdrive frenzy (keep normal orbs crisp and clean)
      if (isOverdrive) {
        pair.halo.visible = true;
        pair.halo.position.set(sx, sy);
        pair.halo.tint = 0xfde047;
        pair.halo.alpha = 0.42;
        const haloDiam = screenR * 3.2;
        pair.halo.width = haloDiam;
        pair.halo.height = haloDiam;
      } else {
        pair.halo.visible = false;
      }

      // Smooth circular robot body sprite oriented along velocity (or spinning for rotary bots)
      pair.body.position.set(sx, sy);
      pair.body.tint = b.hitFlash > 0.25 ? 0xffffff : b.color;
      const bodyDiam = screenR * 2.18;
      pair.body.width = bodyDiam;
      pair.body.height = bodyDiam;
      pair.body.rotation =
        b.type === 'cutter' || b.type === 'drill' || b.type === 'vortex'
          ? b.spin
          : Math.atan2(b.vy, b.vx);
    }

    // Remove sprites for balls no longer in engine (e.g. stage reset)
    for (const [id, pair] of this.ballSprites.entries()) {
      if (!aliveIds.has(id)) {
        this.ballSpriteLayer.removeChild(pair.halo, pair.body);
        pair.halo.destroy();
        pair.body.destroy();
        this.ballSprites.delete(id);
      }
    }
  }

  spawnParticles(x, y, colorHex, count = 6, opts = {}) {
    const speed = opts.speed ?? 2.8;
    const size = opts.size ?? 0.12;
    const life = opts.life ?? 0.38;
    const gravity = opts.gravity ?? 3.6;
    const isGlow = Boolean(opts.isGlow);

    for (let i = 0; i < count; i++) {
      const p = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;

      const ang = Math.random() * Math.PI * 2;
      const spd = speed * (0.35 + Math.random() * 0.85);

      p.active = true;
      p.x = x + (Math.random() - 0.5) * 0.16;
      p.y = y + (Math.random() - 0.5) * 0.16;
      p.vx = Math.cos(ang) * spd;
      p.vy = Math.sin(ang) * spd - (opts.upBias ?? 0.45);
      p.life = life * (0.65 + Math.random() * 0.55);
      p.maxLife = p.life;
      p.size = size * (0.7 + Math.random() * 0.65);
      p.gravity = gravity;
      p.isGlow = isGlow;

      p.sprite.texture = isGlow ? this.glowTex : this.squareTex;
      p.sprite.tint = colorHex;
      p.sprite.blendMode = isGlow ? 'add' : 'normal';
      p.sprite.position.set(p.x, p.y);
      p.sprite.alpha = 1;
      p.sprite.visible = true;
    }
  }

  spawnRing(x, y, maxRadius, colorHex, duration = 0.34, lineWidth = 0.08) {
    this.rings.push({
      x,
      y,
      maxRadius,
      colorHex,
      life: duration,
      maxLife: duration,
      lineWidth,
    });
  }

  spawnLightning(points) {
    this.bolts.push({
      points,
      life: 0.16,
      maxLife: 0.16,
    });
  }

  spawnBeam(x1, y1, x2, y2, colorHex = 0x38bdf8) {
    this.beams.push({
      x1,
      y1,
      x2,
      y2,
      colorHex,
      life: 0.18,
      maxLife: 0.18,
    });
  }

  spawnPopup(x, y, text, color = '#ffffff', scale = 1) {
    const p = this.popups[this.popupCursor];
    this.popupCursor = (this.popupCursor + 1) % MAX_POPUPS;

    p.active = true;
    p.x = Math.max(1, Math.min(GRID_W - 1, x));
    p.y = Math.max(1, Math.min(GRID_H - 1, y));
    p.vy = -1.6;
    p.life = 1.0;
    p.maxLife = 1.0;

    p.txt.text = text;
    p.txt.style.fill = color;
    p.txt.position.set(p.x, p.y);
    const zoomComp = Math.max(0.015, Math.min(1.5, 0.95 / this.zoom));
    p.txt.scale.set(zoomComp * scale);
    p.txt.alpha = 1;
    p.txt.visible = true;
  }

  addShake(amount) {
    if (this.reducedShake) return;
    this.shake = Math.min(5.0, Math.max(this.shake, amount));
  }

  render(dt, engine) {
    if (!this.app) return;
    this.time += dt;

    if (this._cameraAnimating) {
      const k = 1 - Math.exp(-dt * 9);
      this.camX += (this.targetCamX - this.camX) * k;
      this.camY += (this.targetCamY - this.camY) * k;
      this.zoom += (this.targetZoom - this.zoom) * k;
      if (
        Math.abs(this.targetCamX - this.camX) < 0.05 &&
        Math.abs(this.targetCamY - this.camY) < 0.05 &&
        Math.abs(this.targetZoom - this.zoom) < 0.05
      ) {
        this.camX = this.targetCamX;
        this.camY = this.targetCamY;
        this.zoom = this.targetZoom;
        this._cameraAnimating = false;
      }
      this._clampCamera();
    }

    let sx = 0;
    let sy = 0;
    if (this.shake > 0.02) {
      sx = (Math.random() - 0.5) * 2 * this.shake;
      sy = (Math.random() - 0.5) * 2 * this.shake;
      this.shake *= Math.exp(-dt * 18);
    } else {
      this.shake = 0;
    }
    this._applyCameraTransform(sx, sy);

    this._syncDirtyChunks(engine.grid);
    this._cullChunks();

    const isOverdrive = engine.overdriveTime > 0;

    // Screen-space ball trails
    this.screenTrailsGfx.clear();
    for (const b of engine.balls) {
      const tr = b.trail;
      if (tr.length > 1) {
        const screenR = Math.max(2.5, b.radius * this.zoom);
        for (let i = 1; i < tr.length; i++) {
          const t = i / tr.length;
          const col = isOverdrive ? 0xfef08a : b.color;
          this.screenTrailsGfx.moveTo(this.worldToScreenX(tr[i - 1].x), this.worldToScreenY(tr[i - 1].y));
          this.screenTrailsGfx.lineTo(this.worldToScreenX(tr[i].x), this.worldToScreenY(tr[i].y));
          this.screenTrailsGfx.stroke({
            width: Math.max(1.2, screenR * t * 1.1),
            color: col,
            alpha: t * 0.42,
            cap: 'round',
          });
        }
      }
    }

    // Smooth anti-aliased sprite orbs
    this._syncBallSprites(engine.balls, isOverdrive);

    // Particles (world-space square chips & soft glows)
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        p.sprite.visible = false;
        continue;
      }
      p.vy += p.gravity * dt;
      p.vx *= 1 - dt * 2.2;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const t = p.life / p.maxLife;
      p.sprite.position.set(p.x, p.y);
      p.sprite.alpha = t;
      const baseDiv = p.isGlow ? 48 : 4;
      const sc = (p.size / baseDiv) * (0.4 + 0.6 * t);
      p.sprite.scale.set(sc);
    }

    // Screen-space crisp rings, chain lightning & slingshot aim preview
    this.screenFxGfx.clear();

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      if (r.life <= 0) {
        this.rings.splice(i, 1);
        continue;
      }
      const prog = 1 - r.life / r.maxLife;
      const curR = (0.1 + (r.maxRadius - 0.1) * (1 - Math.pow(1 - prog, 3))) * this.zoom;
      this.screenFxGfx.circle(this.worldToScreenX(r.x), this.worldToScreenY(r.y), curR);
      this.screenFxGfx.stroke({
        width: Math.max(1.2, r.lineWidth * this.zoom * (1 - prog * 0.6)),
        color: r.colorHex,
        alpha: (1 - prog) * 0.85,
      });
    }

    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.life -= dt;
      if (b.life <= 0) {
        this.bolts.splice(i, 1);
        continue;
      }
      const alpha = b.life / b.maxLife;
      const pts = b.points;
      for (let j = 0; j < pts.length - 1; j++) {
        const ax = this.worldToScreenX(pts[j].x);
        const ay = this.worldToScreenY(pts[j].y);
        const cx = this.worldToScreenX(pts[j + 1].x);
        const cy = this.worldToScreenY(pts[j + 1].y);
        const jitter = Math.max(3, 0.28 * this.zoom);
        const mx = (ax + cx) * 0.5 + (Math.random() - 0.5) * jitter;
        const my = (ay + cy) * 0.5 + (Math.random() - 0.5) * jitter;
        this.screenFxGfx.moveTo(ax, ay);
        this.screenFxGfx.lineTo(mx, my);
        this.screenFxGfx.lineTo(cx, cy);
        this.screenFxGfx.stroke({ width: 3.2, color: 0x93c5fd, alpha: alpha * 0.65 });
        this.screenFxGfx.moveTo(ax, ay);
        this.screenFxGfx.lineTo(mx, my);
        this.screenFxGfx.lineTo(cx, cy);
        this.screenFxGfx.stroke({ width: 1.4, color: 0xffffff, alpha });
      }
    }

    // Piercing Laser Beams
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const bm = this.beams[i];
      bm.life -= dt;
      if (bm.life <= 0) {
        this.beams.splice(i, 1);
        continue;
      }
      const alpha = bm.life / bm.maxLife;
      const x1 = this.worldToScreenX(bm.x1);
      const y1 = this.worldToScreenY(bm.y1);
      const x2 = this.worldToScreenX(bm.x2);
      const y2 = this.worldToScreenY(bm.y2);
      this.screenFxGfx.moveTo(x1, y1);
      this.screenFxGfx.lineTo(x2, y2);
      this.screenFxGfx.stroke({ width: 5 * alpha, color: bm.colorHex, alpha: alpha * 0.55, cap: 'round' });
      this.screenFxGfx.moveTo(x1, y1);
      this.screenFxGfx.lineTo(x2, y2);
      this.screenFxGfx.stroke({ width: 2 * alpha, color: 0xffffff, alpha, cap: 'round' });
    }

    // Splitter Mini-Sparks
    if (engine.sparks && engine.sparks.length > 0) {
      for (const sp of engine.sparks) {
        const sxp = this.worldToScreenX(sp.x);
        const syp = this.worldToScreenY(sp.y);
        const sr = Math.max(1.8, sp.radius * this.zoom);
        this.screenFxGfx.circle(sxp, syp, sr);
        this.screenFxGfx.fill({ color: sp.color, alpha: Math.min(1, sp.life * 2) });
      }
    }

    // When paused (e.g. placing a Deflector), show each robot ball's velocity trajectory + arrowhead
    if (engine.paused && engine.balls && engine.balls.length > 0) {
      for (const b of engine.balls) {
        const spd = Math.hypot(b.vx, b.vy);
        if (spd < 1e-4) continue;
        const ux = b.vx / spd;
        const uy = b.vy / spd;

        // Raymarch up to 3.2 grid cells (stopping cleanly at the next solid block)
        let travel = 0;
        const maxTravel = 3.2;
        const step = 0.12;
        while (travel < maxTravel) {
          const nx = b.x + ux * (travel + step);
          const ny = b.y + uy * (travel + step);
          if (engine.grid.isSolid(Math.floor(nx), Math.floor(ny))) break;
          travel += step;
        }
        const drawLen = Math.max(0.75, travel);
        const ex = b.x + ux * drawLen;
        const ey = b.y + uy * drawLen;

        const sx1 = this.worldToScreenX(b.x);
        const sy1 = this.worldToScreenY(b.y);
        const sx2 = this.worldToScreenX(ex);
        const sy2 = this.worldToScreenY(ey);
        const screenDist = Math.hypot(sx2 - sx1, sy2 - sy1);
        if (screenDist < 6) continue;

        // Crisp dotted trajectory line
        const dots = Math.max(3, Math.min(10, Math.floor(screenDist / 9)));
        for (let d = 1; d <= dots; d++) {
          const t = d / (dots + 1);
          const dxp = sx1 + (sx2 - sx1) * t;
          const dyp = sy1 + (sy2 - sy1) * t;
          this.screenFxGfx.circle(dxp, dyp, 2.0);
          this.screenFxGfx.fill({ color: b.color, alpha: 0.85 });
        }

        // Sharp arrowhead at the tip
        const headLen = Math.max(7, Math.min(12, screenDist * 0.28));
        const ang = Math.atan2(sy2 - sy1, sx2 - sx1);
        const lx = sx2 - Math.cos(ang - 0.5) * headLen;
        const ly = sy2 - Math.sin(ang - 0.5) * headLen;
        const rx = sx2 - Math.cos(ang + 0.5) * headLen;
        const ry = sy2 - Math.sin(ang + 0.5) * headLen;
        this.screenFxGfx.moveTo(lx, ly);
        this.screenFxGfx.lineTo(sx2, sy2);
        this.screenFxGfx.lineTo(rx, ry);
        this.screenFxGfx.stroke({ width: 2.2, color: 0xffffff, alpha: 0.92, cap: 'round', join: 'round' });
      }
    }

    // Placed Deflector Pads (active glow vs cooling-down recharge bar)
    if (engine.deflectors && engine.deflectors.length > 0) {
      for (const df of engine.deflectors) {
        const cosA = Math.cos(df.angle);
        const sinA = Math.sin(df.angle);
        const ax = this.worldToScreenX(df.x - cosA * df.halfLen);
        const ay = this.worldToScreenY(df.y - sinA * df.halfLen);
        const bx = this.worldToScreenX(df.x + cosA * df.halfLen);
        const by = this.worldToScreenY(df.y + sinA * df.halfLen);
        const cx = this.worldToScreenX(df.x);
        const cy = this.worldToScreenY(df.y);

        const ready = df.cooldown <= 0;
        const barW = Math.max(3.5, 0.16 * this.zoom);

        // Base metallic rail
        this.screenFxGfx.moveTo(ax, ay);
        this.screenFxGfx.lineTo(bx, by);
        this.screenFxGfx.stroke({
          width: barW + 2,
          color: 0x0f172a,
          alpha: 0.85,
          cap: 'round',
        });

        if (ready) {
          const col = df.flash > 0.2 ? 0xffffff : 0x38bdf8;
          this.screenFxGfx.moveTo(ax, ay);
          this.screenFxGfx.lineTo(bx, by);
          this.screenFxGfx.stroke({ width: barW, color: col, alpha: 0.95, cap: 'round' });
          // End cap bolts
          this.screenFxGfx.circle(ax, ay, barW * 0.55);
          this.screenFxGfx.circle(bx, by, barW * 0.55);
          this.screenFxGfx.fill({ color: 0xe0f2fe, alpha: 0.95 });
        } else {
          // Dim track + live center-out recharge progress bar
          this.screenFxGfx.moveTo(ax, ay);
          this.screenFxGfx.lineTo(bx, by);
          this.screenFxGfx.stroke({ width: barW, color: 0x475569, alpha: 0.5, cap: 'round' });

          const prog = Math.max(0, Math.min(1, 1 - df.cooldown / (df.maxCooldown || 8)));
          const rLen = df.halfLen * prog;
          const rx1 = this.worldToScreenX(df.x - cosA * rLen);
          const ry1 = this.worldToScreenY(df.y - sinA * rLen);
          const rx2 = this.worldToScreenX(df.x + cosA * rLen);
          const ry2 = this.worldToScreenY(df.y + sinA * rLen);
          this.screenFxGfx.moveTo(rx1, ry1);
          this.screenFxGfx.lineTo(rx2, ry2);
          this.screenFxGfx.stroke({ width: barW * 0.75, color: 0xf59e0b, alpha: 0.85, cap: 'round' });
        }

        // Subtle center tick showing bounce normal
        const nx = -sinA * Math.max(5, 0.25 * this.zoom);
        const ny = cosA * Math.max(5, 0.25 * this.zoom);
        this.screenFxGfx.moveTo(cx - nx, cy - ny);
        this.screenFxGfx.lineTo(cx + nx, cy + ny);
        this.screenFxGfx.stroke({ width: 1.2, color: ready ? 0x7dd3fc : 0x64748b, alpha: 0.55 });
      }
    }

    // Live Deflector Placement Preview (while paused & dragging angle)
    if (this.deflectorPreview) {
      const dp = this.deflectorPreview;
      const cosA = Math.cos(dp.angle);
      const sinA = Math.sin(dp.angle);
      const halfLen = 0.9;
      const ax = this.worldToScreenX(dp.x - cosA * halfLen);
      const ay = this.worldToScreenY(dp.y - sinA * halfLen);
      const bx = this.worldToScreenX(dp.x + cosA * halfLen);
      const by = this.worldToScreenY(dp.y + sinA * halfLen);
      const cx = this.worldToScreenX(dp.x);
      const cy = this.worldToScreenY(dp.y);
      const barW = Math.max(4, 0.17 * this.zoom);

      this.screenFxGfx.moveTo(ax, ay);
      this.screenFxGfx.lineTo(bx, by);
      this.screenFxGfx.stroke({ width: barW, color: 0x38bdf8, alpha: 0.95, cap: 'round' });
      // Double-sided normal guide lines
      const nLen = Math.max(12, 0.55 * this.zoom);
      const nx = -sinA * nLen;
      const ny = cosA * nLen;
      this.screenFxGfx.moveTo(cx - nx, cy - ny);
      this.screenFxGfx.lineTo(cx + nx, cy + ny);
      this.screenFxGfx.stroke({ width: 1.5, color: 0xfde047, alpha: 0.85 });
    }

    // Slingshot aim preview (anchor orb + dotted launch line opposite drag + subtle pullback tether)
    if (this.aimPreview) {
      const a = this.aimPreview;
      const ax = this.worldToScreenX(a.x);
      const ay = this.worldToScreenY(a.y);
      const orbR = Math.max(4, a.radius * this.zoom);

      // Anchor halo & preview circle
      this.screenFxGfx.circle(ax, ay, orbR * 2.2);
      this.screenFxGfx.stroke({ width: 1.5, color: a.colorHex, alpha: 0.65 });
      this.screenFxGfx.circle(ax, ay, orbR);
      this.screenFxGfx.fill({ color: a.colorHex, alpha: 0.95 });

      if (a.hasDirection) {
        // Dotted launch trajectory in the forward (opposite-of-drag) direction
        const lineLen = 26 + a.pullRatio * 64;
        const dotCount = 8;
        for (let i = 1; i <= dotCount; i++) {
          const t = i / dotCount;
          const px = ax + a.dirX * lineLen * t;
          const py = ay + a.dirY * lineLen * t;
          const dotR = Math.max(1.5, (1 - t * 0.45) * 3.0);
          this.screenFxGfx.circle(px, py, dotR);
          this.screenFxGfx.fill({ color: 0xffffff, alpha: (1 - t * 0.4) * 0.92 });
        }

        // Subtle pullback tether toward finger
        const pullLen = Math.min(72, a.pullPx);
        this.screenFxGfx.moveTo(ax, ay);
        this.screenFxGfx.lineTo(ax - a.dirX * pullLen, ay - a.dirY * pullLen);
        this.screenFxGfx.stroke({ width: 1.5, color: a.colorHex, alpha: 0.4 });
      }
    }

    for (let i = 0; i < MAX_POPUPS; i++) {
      const p = this.popups[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        p.txt.visible = false;
        continue;
      }
      p.y += p.vy * dt;
      p.vy *= 1 - dt * 2.5;
      p.txt.position.set(p.x, p.y);
      p.txt.alpha = Math.min(1, (p.life / p.maxLife) * 1.6);
    }
  }
}
