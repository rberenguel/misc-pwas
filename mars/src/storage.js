/*
 * LocalStorage persistence for custom warriors and arena settings
 */
import { BUILTIN_WARRIORS } from './warriors.js';

const KEY_CUSTOM = 'mars_custom_warriors_v1';
const KEY_CONFIG = 'mars_config_v1';
const KEY_CHALLENGES = 'mars_challenges_v1';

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
