/**
 * Persistent Save & Preferences for Find It (localStorage).
 * v4: 10M-pixel (3200x3200) lazy world + full pixel-field, ball-position, and camera persistence!
 */

import { BALL_UPGRADES, POWER_UPGRADES, RELIC_PERKS } from './upgrades.js';
import { BF, ZERO } from './bignum.js';

const SAVE_KEY = 'find_it_save_v4';
const FIELD_KEY = 'find_it_field_v4';

export function createDefaultSave() {
  const upgrades = {};
  for (const b of BALL_UPGRADES) upgrades[b.id] = b.id === 'bouncer' ? 1 : 0;
  for (const p of POWER_UPGRADES) upgrades[p.id] = 0;

  const perks = {};
  for (const r of RELIC_PERKS) perks[r.id] = 0;

  return {
    version: 4,
    updatedAt: Date.now(),
    pixels: ZERO,
    totalPixels: ZERO,
    gold: 0,
    totalGold: 0,
    stage: 1,
    goldenFoundCount: 0,
    relicsFoundCount: 0,
    stageClearedCount: 0,
    upgrades,
    perks,
    pendingBalls: [],
    lastDps: ZERO,
    stageSeed: Math.floor(Math.random() * 1e9),
    goldenFoundThisStage: false,
    foundRelicIds: [],
    legendaryFinds: [],
    savedBalls: null, // [{ type, x, y, vx, vy }]
    brains: [], // [{ id, mode, targetType, followIdx, enabled, anchorX, anchorY }]
    brainBlueprint: [], // Persisted across stages: [{ mode, targetType, followIdx, enabled }]
    savedCamera: null, // { x, y, zoom }
    prefs: {
      muted: false,
      reducedShake: false,
      autoBoostEnabled: true,
    },
  };
}

export class GameStorage {
  constructor() {
    this.data = this._load();
    this._dirty = false;
  }

  _load() {
    const base = createDefaultSave();
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return base;
      const p = JSON.parse(raw);
      if (!p || typeof p !== 'object') return base;

      base.updatedAt = Number(p.updatedAt) || Date.now();
      base.pixels = BF.from(p.pixels).max(ZERO);
      base.totalPixels = BF.from(p.totalPixels).max(ZERO);
      base.gold = Math.max(0, Number(p.gold) || 0);
      base.totalGold = Math.max(0, Number(p.totalGold) || 0);
      base.stage = Math.max(1, Math.floor(Number(p.stage) || 1));
      base.goldenFoundCount = Math.max(0, Math.floor(Number(p.goldenFoundCount) || 0));
      base.relicsFoundCount = Math.max(0, Math.floor(Number(p.relicsFoundCount) || 0));
      base.stageClearedCount = Math.max(0, Math.floor(Number(p.stageClearedCount) || 0));
      base.lastDps = BF.from(p.lastDps).max(ZERO);
      base.stageSeed = Number.isFinite(Number(p.stageSeed)) ? Number(p.stageSeed) : base.stageSeed;
      base.goldenFoundThisStage = Boolean(p.goldenFoundThisStage);

      if (Array.isArray(p.foundRelicIds)) {
        base.foundRelicIds = p.foundRelicIds.filter((x) => Number.isInteger(x) && x >= 0);
      }
      if (Array.isArray(p.legendaryFinds)) {
        base.legendaryFinds = [...new Set(p.legendaryFinds.filter((x) => typeof x === 'string'))];
      }

      const validBalls = new Set(BALL_UPGRADES.map((b) => b.id));
      if (Array.isArray(p.pendingBalls)) {
        base.pendingBalls = p.pendingBalls.filter((t) => validBalls.has(t));
      }

      if (Array.isArray(p.savedBalls)) {
        base.savedBalls = p.savedBalls.filter(
          (b) =>
            b &&
            validBalls.has(b.type) &&
            Number.isFinite(b.x) &&
            Number.isFinite(b.y) &&
            Number.isFinite(b.vx) &&
            Number.isFinite(b.vy)
        );
      }

      const validModes = new Set(['widen', 'push', 'circle', 'follow', 'hunter', 'sweep']);
      if (Array.isArray(p.brains)) {
        base.brains = p.brains
          .filter((br) => br && typeof br === 'object')
          .map((br, idx) => ({
            id: typeof br.id === 'string' ? br.id : `brain_${idx + 1}`,
            mode: validModes.has(br.mode) ? br.mode : 'widen',
            targetType:
              br.targetType === 'any' || br.targetType === 'unassigned' || validBalls.has(br.targetType)
                ? br.targetType
                : 'any',
            followIdx: Number.isInteger(br.followIdx) && br.followIdx >= 0 ? br.followIdx : 0,
            enabled: br.enabled !== false,
            anchorX: Number.isFinite(Number(br.anchorX)) ? Number(br.anchorX) : null,
            anchorY: Number.isFinite(Number(br.anchorY)) ? Number(br.anchorY) : null,
          }));
      }
      if (Array.isArray(p.brainBlueprint)) {
        base.brainBlueprint = p.brainBlueprint
          .filter((bp) => bp && typeof bp === 'object')
          .map((bp) => ({
            mode: validModes.has(bp.mode) ? bp.mode : 'widen',
            targetType:
              bp.targetType === 'any' || bp.targetType === 'unassigned' || validBalls.has(bp.targetType)
                ? bp.targetType
                : 'any',
            followIdx: Number.isInteger(bp.followIdx) && bp.followIdx >= 0 ? bp.followIdx : 0,
            enabled: bp.enabled !== false,
          }));
      }

      if (
        p.savedCamera &&
        Number.isFinite(p.savedCamera.x) &&
        Number.isFinite(p.savedCamera.y) &&
        Number.isFinite(p.savedCamera.zoom)
      ) {
        base.savedCamera = p.savedCamera;
      }

      if (p.upgrades && typeof p.upgrades === 'object') {
        for (const k of Object.keys(base.upgrades)) {
          const val = Math.floor(Number(p.upgrades[k]));
          if (Number.isFinite(val) && val >= 0) {
            base.upgrades[k] = k === 'bouncer' ? Math.max(1, val) : val;
          }
        }
      }
      if (p.perks && typeof p.perks === 'object') {
        for (const k of Object.keys(base.perks)) {
          const val = Math.floor(Number(p.perks[k]));
          if (Number.isFinite(val) && val >= 0) base.perks[k] = val;
        }
      }
      if (p.prefs && typeof p.prefs === 'object') {
        base.prefs.muted = Boolean(p.prefs.muted);
        base.prefs.reducedShake = Boolean(p.prefs.reducedShake);
        base.prefs.autoBoostEnabled = p.prefs.autoBoostEnabled !== false;
      }
    } catch (_) {}
    return base;
  }

  markDirty() {
    this._dirty = true;
  }

  save(force = false) {
    if (!force && !this._dirty) return;
    this.data.updatedAt = Date.now();
    this._dirty = false;
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.data));
    } catch (_) {}
  }

  saveField(fieldPayload) {
    if (!fieldPayload) return;
    try {
      localStorage.setItem(FIELD_KEY, JSON.stringify(fieldPayload));
    } catch (_) {}
  }

  loadField() {
    try {
      const raw = localStorage.getItem(FIELD_KEY);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch (_) {
      return null;
    }
  }

  clearField() {
    try {
      localStorage.removeItem(FIELD_KEY);
    } catch (_) {}
  }

  computeOfflineEarnings() {
    const now = Date.now();
    const elapsedSec = Math.floor((now - (this.data.updatedAt || now)) / 1000);
    const dps = BF.from(this.data.lastDps);
    if (elapsedSec < 30 || !dps.gtZero()) {
      return { elapsedSec: 0, earned: ZERO };
    }
    const maxHours = 8 + (this.data.perks.offline || 0) * 2;
    const cappedSec = Math.min(elapsedSec, maxHours * 3600);
    const efficiency = 0.45 + (this.data.perks.offline || 0) * 0.1;
    const earned = dps.mul(cappedSec * Math.min(1, efficiency)).floor();
    return { elapsedSec: cappedSec, earned };
  }

  setPrefs(partial) {
    Object.assign(this.data.prefs, partial);
    this._dirty = true;
    this.save(true);
  }

  resetAll() {
    this.data = createDefaultSave();
    this._dirty = true;
    try {
      localStorage.removeItem(SAVE_KEY);
      localStorage.removeItem(FIELD_KEY);
    } catch (_) {}
    this.save(true);
  }
}
