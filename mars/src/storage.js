/*
 * LocalStorage persistence for custom warriors and arena settings
 */
import { BUILTIN_WARRIORS } from './warriors.js';

const KEY_CUSTOM = 'mars_custom_warriors_v1';
const KEY_CONFIG = 'mars_config_v1';
const KEY_CHALLENGES = 'mars_challenges_v1';
const KEY_HILL = 'mars_hill_v1';

export function loadClearedChallenges() {
  try {
    const raw = localStorage.getItem(KEY_CHALLENGES);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveClearedChallenge(id, stats) {
  try {
    const map = loadClearedChallenges();
    map[id] = stats;
    localStorage.setItem(KEY_CHALLENGES, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export function loadHillHistory() {
  try {
    const raw = localStorage.getItem(KEY_HILL);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveHillHistory(entries) {
  try {
    localStorage.setItem(KEY_HILL, JSON.stringify(entries.slice(0, 20)));
  } catch {
    // ignore
  }
}

export function exportAllData() {
  return {
    app: 'mars-corewar',
    version: 1,
    exportedAt: new Date().toISOString(),
    customWarriors: loadCustomWarriors(),
    challenges: loadClearedChallenges(),
    hillHistory: loadHillHistory(),
    config: loadConfig()
  };
}

export function importAllData(json) {
  if (!json || typeof json !== 'object') throw new Error('Invalid JSON backup.');
  let importedWarriors = 0;
  if (Array.isArray(json.customWarriors)) {
    const existing = loadCustomWarriors();
    const byId = new Map(existing.map((w) => [w.id, w]));
    for (const w of json.customWarriors) {
      if (w && typeof w.code === 'string') {
        const id = w.id || ('custom-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6));
        byId.set(id, {
          id,
          name: (w.name || 'Imported').slice(0, 48),
          author: w.author || 'Imported',
          archetype: 'Custom',
          description: w.description || 'Imported from JSON backup.',
          code: w.code
        });
        importedWarriors++;
      }
    }
    saveCustomWarriors(Array.from(byId.values()));
  }
  if (json.challenges && typeof json.challenges === 'object') {
    const merged = { ...loadClearedChallenges(), ...json.challenges };
    localStorage.setItem(KEY_CHALLENGES, JSON.stringify(merged));
  }
  if (Array.isArray(json.hillHistory)) {
    saveHillHistory(json.hillHistory);
  }
  if (json.config && typeof json.config === 'object') {
    saveConfig({ ...loadConfig(), ...json.config });
  }
  return { importedWarriors };
}

export function loadCustomWarriors() {
  try {
    const raw = localStorage.getItem(KEY_CUSTOM);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomWarriors(list) {
  try {
    localStorage.setItem(KEY_CUSTOM, JSON.stringify(list));
  } catch {
    // ignore quota errors
  }
}

export function getAllWarriors() {
  const custom = loadCustomWarriors().map((w) => ({ ...w, custom: true }));
  const builtins = BUILTIN_WARRIORS.map((w) => ({ ...w, custom: false }));
  return [...custom, ...builtins];
}

export function loadConfig() {
  const defaults = {
    coresize: 8000,
    maxCycles: 80000,
    maxProcesses: 8000,
    warriorCount: 2,
    slots: ['silk', 'stone', 'mice', 'dwarf'],
    speedLevel: 55
  };
  try {
    const raw = localStorage.getItem(KEY_CONFIG);
    if (!raw) return defaults;
    return { ...defaults, ...JSON.parse(raw) };
  } catch {
    return defaults;
  }
}

export function saveConfig(cfg) {
  try {
    localStorage.setItem(KEY_CONFIG, JSON.stringify(cfg));
  } catch {
    // ignore
  }
}
