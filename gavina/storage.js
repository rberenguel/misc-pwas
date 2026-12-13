/**
 * Persistent Flight Log & Preferences for Gavina (localStorage).
 * Tracks breakthroughs, Elder mastery progress, explored coastal regions,
 * lifetime counts, personal flight records, and user preferences.
 */

const LOG_KEY = 'gavina_flight_log_v1';
const LEGACY_BT_KEY = 'gavina_breakthroughs_v1';
const LEGACY_TIER_KEY = 'gavina_elder_tier_v1';

export const BIOME_CATALOG = [
  { id: 'shoals', label: 'Archway Shoals' },
  { id: 'cathedral', label: 'Basalt Cathedral' },
  { id: 'rust_reef', label: 'Rust Reef' },
  { id: 'whale_sea', label: 'Whale Sea' },
  { id: 'cloud_spire', label: 'Cloud Spire' }
];

function defaultLog() {
  return {
    version: 1,
    updatedAt: 0,
    breakthroughs: [],
    elderTier: 0,
    elderRuns: 0,
    biomes: ['shoals'],
    totals: {
      flightSec: 0,
      distanceM: 0,
      arches: 0,
      interiors: 0,
      fish: 0,
      bells: 0,
      streamers: 0,
      perches: 0,
      rolls: 0,
      phases: 0,
      whales: 0
    },
    records: {
      topSpeedKt: 0,
      maxAltM: 0,
      longestSkimSec: 0
    },
    prefs: {
      paletteIndex: 0,
      manualPalette: false,
      muted: false
    }
  };
}

export class FlightStorage {
  constructor() {
    this.data = this._load();
    this._dirty = false;
  }

  _load() {
    const base = defaultLog();
    try {
      const raw = localStorage.getItem(LOG_KEY);
      if (raw) {
        const p = JSON.parse(raw);
        if (p && typeof p === 'object') {
          base.updatedAt = Number(p.updatedAt) || 0;
          base.breakthroughs = Array.isArray(p.breakthroughs) ? [...new Set(p.breakthroughs)] : [];
          base.elderTier = Math.max(0, Math.min(4, Number(p.elderTier) || 0));
          base.elderRuns = Math.max(0, Number(p.elderRuns) || 0);
          base.biomes = Array.isArray(p.biomes) && p.biomes.length
            ? [...new Set(p.biomes)]
            : ['shoals'];

          if (p.totals && typeof p.totals === 'object') {
            for (const k of Object.keys(base.totals)) {
              base.totals[k] = Math.max(0, Number(p.totals[k]) || 0);
            }
          }
          if (p.records && typeof p.records === 'object') {
            for (const k of Object.keys(base.records)) {
              base.records[k] = Math.max(0, Number(p.records[k]) || 0);
            }
          }
          if (p.prefs && typeof p.prefs === 'object') {
            base.prefs.paletteIndex = Math.max(0, Math.min(3, Number(p.prefs.paletteIndex) || 0));
            base.prefs.manualPalette = Boolean(p.prefs.manualPalette);
            base.prefs.muted = Boolean(p.prefs.muted);
          }
          return base;
        }
      }

      // Migrate any legacy keys from earlier prototype sessions
      const oldBt = JSON.parse(localStorage.getItem(LEGACY_BT_KEY) || '[]');
      if (Array.isArray(oldBt)) base.breakthroughs = [...new Set(oldBt)];
      const oldTier = parseInt(localStorage.getItem(LEGACY_TIER_KEY) || '0', 10);
      if (Number.isFinite(oldTier) && oldTier > 0) base.elderTier = Math.min(4, oldTier);
    } catch (_) {}
    return base;
  }

  save(force = false) {
    if (!force && !this._dirty) return;
    this.data.updatedAt = Date.now();
    this._dirty = false;
    try {
      localStorage.setItem(LOG_KEY, JSON.stringify(this.data));
      localStorage.setItem(LEGACY_BT_KEY, JSON.stringify(this.data.breakthroughs));
      localStorage.setItem(LEGACY_TIER_KEY, String(this.data.elderTier));
    } catch (_) {}
  }

  hasProgress() {
    return (
      this.data.totals.flightSec >= 5 ||
      this.data.breakthroughs.length > 0 ||
      this.data.elderRuns > 0 ||
      this.data.totals.arches > 0 ||
      this.data.totals.interiors > 0 ||
      this.data.totals.fish > 0
    );
  }

  unlockBreakthrough(id) {
    if (!this.data.breakthroughs.includes(id)) {
      this.data.breakthroughs.push(id);
      this._dirty = true;
      this.save(true);
    }
  }

  recordBiome(biomeId) {
    if (!biomeId) return;
    if (!this.data.biomes.includes(biomeId)) {
      this.data.biomes.push(biomeId);
      this._dirty = true;
      this.save(true);
    }
  }

  increment(key, amount = 1) {
    if (key in this.data.totals) {
      this.data.totals[key] += amount;
      this._dirty = true;
    }
  }

  recordElderComplete(newTier) {
    this.data.elderRuns += 1;
    if (newTier > this.data.elderTier) {
      this.data.elderTier = newTier;
    }
    this._dirty = true;
    this.save(true);
  }

  sampleFlight(dt, flight, biomeId) {
    if (!flight.inWater && !flight.perched) {
      this.data.totals.flightSec += dt;
      this.data.totals.distanceM += Math.hypot(flight.vx || 0, flight.vz || 0) * dt;
      this._dirty = true;
    }

    const kt = (flight.airspeed || flight.speed || 0) * 1.94384;
    if (kt > this.data.records.topSpeedKt) {
      this.data.records.topSpeedKt = Math.round(kt);
      this._dirty = true;
    }
    if (flight.pos.y > this.data.records.maxAltM) {
      this.data.records.maxAltM = Math.round(flight.pos.y);
      this._dirty = true;
    }
    if (flight.skimStreak > this.data.records.longestSkimSec) {
      this.data.records.longestSkimSec = Number(flight.skimStreak.toFixed(1));
      this._dirty = true;
    }

    if (biomeId) this.recordBiome(biomeId);
  }

  setPrefs(partial) {
    Object.assign(this.data.prefs, partial);
    this._dirty = true;
    this.save(true);
  }

  resetAll() {
    this.data = defaultLog();
    this._dirty = true;
    try {
      localStorage.removeItem(LOG_KEY);
      localStorage.removeItem(LEGACY_BT_KEY);
      localStorage.removeItem(LEGACY_TIER_KEY);
    } catch (_) {}
  }
}
