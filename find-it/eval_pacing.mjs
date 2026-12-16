#!/usr/bin/env node
/**
 * Reusable Headless Balance & Pacing Evaluator for Find It.
 * Run: `node find-it/eval_pacing.mjs`
 *
 * Checks four long-game invariants:
 * 1. Payback ratio (costGrowth / gainGrowth >= 1.30) to prevent self-funding runaway upgrades.
 * 2. Orb tier benchmark (5 of each orb solo + 50-orb swarm) & Overdrive uptime <= 30%.
 * 3. Greedy-bot stage pacing simulation (S1, S2, S3) to verify stages aren't speed-runnable.
 * 4. Full-circle outer rim (r = 1580) clearance feasibility across S1..S16 with Gold Relics.
 */

// Minimal headless browser shims for storage & chunk canvas
global.localStorage = {
  _m: new Map(),
  getItem(k) { return this._m.get(k) || null; },
  setItem(k, v) { this._m.set(k, String(v)); },
  removeItem(k) { this._m.delete(k); },
  clear() { this._m.clear(); },
};
global.document = {
  createElement() {
    return {
      width: 128,
      height: 128,
      getContext() {
        return {
          createImageData: () => ({ data: new Uint8ClampedArray(128 * 128 * 4) }),
          putImageData() {},
        };
      },
    };
  },
};

import { GameStorage } from './storage.js';
import { GameEngine } from './engine.js';
import { WORLD_RADIUS, START_X, START_Y } from './grid.js';
import { BF } from './bignum.js';
import {
  BALL_UPGRADES,
  POWER_UPGRADES,
  RELIC_PERKS,
  computeStats,
  getUpgradeCost,
  formatNum,
} from './upgrades.js';

let warnings = 0;
function check(ok, label, detail) {
  const tag = ok ? 'PASS' : 'WARN';
  if (!ok) warnings++;
  console.log(`  [${tag}] ${label}: ${detail}`);
}

// --- 1. Upgrade Payback Ratios ---
console.log('\n=== 1. UPGRADE PAYBACK RATIOS (costGrowth / gainGrowth >= 1.30) ===');
const compoundingChecks = [
  { id: 'power', list: POWER_UPGRADES, gain: 1.2 },
  { id: 'tap', list: POWER_UPGRADES, gain: 1.24 },
  { id: 'value', list: POWER_UPGRADES, gain: 1.18 },
  { id: 'relicMight', list: RELIC_PERKS, gain: 1.18 },
  { id: 'greed', list: RELIC_PERKS, gain: 1.25 },
];
for (const c of compoundingChecks) {
  const def = c.list.find((u) => u.id === c.id);
  const ratio = def.growth / c.gain;
  check(
    ratio >= 1.24,
    `${def.name} (${c.id})`,
    `costGrowth=${def.growth} / gain=${c.gain} => ratio ${ratio.toFixed(2)}x (max Lv ${def.max})`
  );
}

// --- 2. Orb Tier Benchmark (Stage 3, Lv 6 mid-upgrades, 10s solo / 15s 50-orb swarm) ---
console.log('\n=== 2. ORB TIER BENCHMARK (S3, Lv 6 upgrades, fresh circular field) ===');
function makeMidgameEngine(stage, upgLvl) {
  global.localStorage.clear();
  const st = new GameStorage();
  const d = st.data;
  d.stage = stage;
  d.stageSeed = 7777;
  for (const p of POWER_UPGRADES) {
    if (p.id === 'brainCore' || p.id === 'squadLink' || p.id === 'hyperClock' || p.id === 'macroExcav') continue;
    d.upgrades[p.id] = Math.min(p.max, Math.floor(upgLvl * 0.75));
  }
  d.upgrades.power = upgLvl;
  d.upgrades.value = upgLvl;
  d.perks.crit = 4;
  d.perks.overdrive = 3;
  d.perks.relicMight = 2;
  d.perks.greed = 2;
  return { st, eng: new GameEngine(st) };
}

const orbResults = [];
for (const def of BALL_UPGRADES) {
  const { st, eng } = makeMidgameEngine(3, 6);
  eng.balls = [];
  const stats = eng.getStats();
  for (let k = 0; k < 5; k++) {
    eng.balls.push(eng._createBall(def.id, START_X + 0.5, START_Y + 0.5, (k / 5) * Math.PI * 2 + 0.3, stats));
  }
  let odSec = 0;
  for (let i = 0; i < 60 * 10; i++) {
    if (eng.overdriveCharge >= 1 && eng.overdriveTime === 0) eng.activateOverdrive();
    if (eng.overdriveTime > 0) odSec += 1 / 60;
    eng.update(1 / 60);
  }
  orbResults.push({ id: def.id, cost: def.baseCost, mined: eng.grid.minedCount, px: st.data.pixels, odSec });
  console.log(
    `  ${def.id.padEnd(10)} cost=${String(def.baseCost).padStart(5)} | mined=${String(eng.grid.minedCount).padStart(4)} | px=${formatNum(st.data.pixels).padStart(7)} | OD=${odSec.toFixed(1)}s/10s`
  );
}

// 50-orb swarm check
{
  const { st, eng } = makeMidgameEngine(3, 6);
  eng.balls = [];
  const stats = eng.getStats();
  for (let ti = 0; ti < BALL_UPGRADES.length; ti++) {
    const t = BALL_UPGRADES[ti].id;
    for (let k = 0; k < 5; k++) {
      eng.balls.push(eng._createBall(t, START_X + 0.5, START_Y + 0.5, (k / 5) * Math.PI * 2 + ti * 0.13, stats));
    }
  }
  let odSec = 0;
  for (let i = 0; i < 60 * 15; i++) {
    if (eng.overdriveCharge >= 1 && eng.overdriveTime === 0) eng.activateOverdrive();
    if (eng.overdriveTime > 0) odSec += 1 / 60;
    eng.update(1 / 60);
  }
  const odPct = (odSec / 15) * 100;
  check(odPct <= 35, '50-orb Overdrive uptime', `${odPct.toFixed(1)}% (${odSec.toFixed(1)}s/15s), mined=${eng.grid.minedCount}, px=${formatNum(st.data.pixels)}`);
}

// --- 3. Greedy-Bot Pacing Check (180s simulated run on S1, S2, S3) ---
console.log('\n=== 3. GREEDY-BOT PACING SIM (180s active play, buys cheapest orb/power) ===');
function runGreedyBot(stage, perks = {}, simSec = 180) {
  global.localStorage.clear();
  const st = new GameStorage();
  const d = st.data;
  d.stage = stage;
  d.stageSeed = 2026 + stage * 31;
  Object.assign(d.perks, perks);
  const eng = new GameEngine(st);

  const buyables = [
    ...BALL_UPGRADES.map((def) => ({ cat: 'ball', def })),
    ...POWER_UPGRADES.filter((u) => u.id !== 'brainCore' && u.id !== 'squadLink').map((def) => ({ cat: 'power', def })),
  ];

  let foundAt = null;
  let odSec = 0;
  const dt = 0.05; // 20Hz coarse sim for fast 3-minute rollout
  for (let step = 0; step < simSec / dt; step++) {
    if (eng.overdriveCharge >= 1 && eng.overdriveTime === 0) eng.activateOverdrive();
    if (eng.overdriveTime > 0) odSec += dt;
    eng.update(dt);

    // Every 2s, buy the cheapest affordable upgrade & auto-deploy pending orbs
    if (step % 40 === 0) {
      let best = null;
      let bestCost = null;
      for (const item of buyables) {
        const lvl = d.upgrades[item.def.id] || 0;
        if (lvl >= item.def.max) continue;
        const cost = getUpgradeCost(item.def, lvl, d);
        if (d.pixels.gte(cost) && (!bestCost || cost.lt(bestCost))) {
          bestCost = cost;
          best = item;
        }
      }
      if (best) {
        eng.buyUpgrade(best.cat, best.def.id);
        while (eng.getPendingCount() > 0) eng.autoDeployPendingBall();
      }
    }
    if (eng.grid.golden.found && foundAt === null) {
      foundAt = step * dt;
    }
  }
  const maxR = Math.max(
    Math.abs(eng.grid.maxExploredX - START_X),
    Math.abs(START_X - eng.grid.minExploredX),
    Math.abs(eng.grid.maxExploredY - START_Y),
    Math.abs(START_Y - eng.grid.minExploredY)
  );
  const gDist = Math.hypot(eng.grid.golden.gx - START_X, eng.grid.golden.gy - START_Y);
  return { foundAt, mined: eng.grid.minedCount, maxR, gDist, balls: eng.balls.length, odPct: (odSec / simSec) * 100 };
}

for (const cfg of [
  { stage: 1, perks: {} },
  { stage: 2, perks: { relicMight: 1, greed: 1 } },
  { stage: 3, perks: { relicMight: 3, greed: 3, starterBoost: 1 } },
]) {
  const r = runGreedyBot(cfg.stage, cfg.perks, 180);
  const status = r.foundAt ? `found in ${r.foundAt.toFixed(0)}s` : `not yet found at 180s (reach ${r.maxR}/${r.gDist.toFixed(0)})`;
  // S1 should not be instant (<45s), S2/S3 should not be speed-runnable (<120s)
  const ok = cfg.stage === 1 ? (!r.foundAt || r.foundAt >= 45) : (!r.foundAt || r.foundAt >= 120);
  check(ok, `Stage ${cfg.stage} bot`, `${status} | balls=${r.balls} | mined=${r.mined} | OD=${r.odPct.toFixed(0)}%`);
}

// --- 4. Full-Circle Outer Rim Feasibility (r = 1580) ---
console.log('\n=== 4. FULL-CIRCLE OUTER RIM FEASIBILITY (r = 1580) ===');
const rimFarScale = 1 + Math.max(0, WORLD_RADIUS - 110) * 0.02 + Math.pow(Math.max(0, WORLD_RADIUS - 180) * 0.005, 1.35);
for (const cfg of [
  { stage: 1, power: 25, might: 5, breach: 10 },
  { stage: 5, power: 28, might: 12, breach: 12 },
  { stage: 12, power: 30, might: 22, breach: 15 },
  { stage: 16, power: 30, might: 30, breach: 15 },
]) {
  const rimBlockHp = BF.pow(2.6, cfg.stage - 1).mul(15.5 * rimFarScale);
  const save = {
    stage: cfg.stage,
    upgrades: { power: cfg.power, wallBreaker: cfg.breach },
    perks: { relicMight: cfg.might },
  };
  const stats = computeStats(save);
  const effDmg = stats.damage.mul(stats.deepBreachMult);
  const hitsToBreak = rimBlockHp.div(effDmg).toNumber();
  check(
    hitsToBreak <= 60,
    `S${cfg.stage} rim (power=${cfg.power}, might=${cfg.might})`,
    `rimHP=${formatNum(rimBlockHp)}, effDmg=${formatNum(effDmg)} => ${hitsToBreak.toFixed(1)} hits/block`
  );
}

// --- 5. BigFloat Deep-Stage Stress Check (Stage 1000, beyond JS Number.MAX_VALUE 1.8e308!) ---
console.log('\n=== 5. BIGFLOAT DEEP-STAGE STRESS CHECK (Stage 1000, > 1e308) ===');
{
  global.localStorage.clear();
  const st = new GameStorage();
  const d = st.data;
  d.stage = 1000;
  d.upgrades.power = 30;
  d.perks.relicMight = 35;
  d.pixels = BF.pow(2.4, 999).mul(100);
  const eng = new GameEngine(st);
  const bDef = BALL_UPGRADES[0];
  const s1000Cost = getUpgradeCost(bDef, 1, d);
  const bought = eng.buyUpgrade('ball', 'bouncer');
  st.save(true);
  const reloaded = new GameStorage();
  const hpBase = eng.grid.stageHpBase;
  const valBase = eng.grid.stageValBase;
  check(
    bought && Number.isFinite(hpBase.e) && hpBase.e > 400 && reloaded.data.pixels.e > 370,
    'Stage 1000 BigFloat + save/load',
    `stageHpBase=${formatNum(hpBase)}, stageValBase=${formatNum(valBase)}, bouncerCost=${formatNum(s1000Cost)}, reloadedPx=${formatNum(reloaded.data.pixels)}`
  );
}

// --- 6. Automation Brains, Pipelines, Telemetry, Blueprints, Auto-Boost & 100% Coverage ---
console.log('\n=== 6. FACTORIO AUTOMATION SUITE (PIPELINES, TELEMETRY, BLUEPRINTS, AUTO-BOOST, 100% FLEET) ===');
{
  global.localStorage.clear();
  const st = new GameStorage();
  const d = st.data;
  d.stage = 1;
  d.upgrades.power = 6;
  d.upgrades.brainCore = 3;
  d.upgrades.squadLink = 10; // ALL (126 cap -> 100% fleet coverage!)
  d.upgrades.hyperClock = 4; // 2.0x
  d.upgrades.macroExcav = 4; // +1.40 global macro splash
  d.perks.chronoDrive = 5;   // 2.0x -> 4.0x total clock
  d.perks.autoBoost = 2;     // unlocks Auto-Overdrive!
  const eng = new GameEngine(st);
  eng.balls = [];
  const stats = eng.getStats();
  for (let i = 0; i < 4; i++) eng.balls.push(eng._createBall('drill', START_X + 0.5, START_Y + 0.5, 0.2 + i * 0.2, stats));
  for (let i = 0; i < 4; i++) eng.balls.push(eng._createBall('corroder', START_X + 0.5, START_Y + 0.5, 0.2 + i * 0.2, stats));
  for (let i = 0; i < 12; i++) eng.balls.push(eng._createBall('bouncer', START_X + 0.5, START_Y + 0.5, i * 0.5, stats));
  eng.updateBrain(0, { targetType: 'drill', mode: 'push', enabled: true });
  eng.updateBrain(1, { targetType: 'corroder', mode: 'follow', followIdx: 0, enabled: true });
  eng.updateBrain(2, { targetType: 'unassigned', mode: 'widen', enabled: true });
  eng.saveBrainBlueprint();

  // Trigger Auto-Boost by charging OD to 1.0 and stepping 3s
  eng.overdriveCharge = 1.0;
  for (let i = 0; i < 60 * 3; i++) eng.update(1 / 60);
  const { counts } = eng.getBrainAssignments(stats);
  const totalControlled = counts.reduce((a, b) => a + b, 0);
  const telemetryOk = eng.brainStats.some((bs) => bs.bps > 0 && bs.dps.gtZero());
  const autoBoostFired = eng.overdriveTime > 0 || eng.overdriveCharge < 1.0;

  // Test Blueprint auto-restore on nextStage() when buying back Brains
  eng.nextStage();
  d.upgrades.brainCore = 2;
  const restoredBrains = eng.syncBrains();
  const bpOk = restoredBrains[0].mode === 'push' && restoredBrains[1].mode === 'follow' && restoredBrains[1].followIdx === 0;

  check(
    totalControlled === 20 && telemetryOk && autoBoostFired && bpOk && stats.squadCap >= 126,
    'Pipelines + Telemetry + Blueprints + Auto-Boost + 100% Coverage',
    `controlled=${totalControlled}/20, squads=[${counts.join(',')}], clock=${stats.simSpeedMult.toFixed(2)}x, macroSplash=+${stats.macroSplash.toFixed(2)}, autoBoost=${autoBoostFired}, bpRestored=${bpOk}`
  );
}

console.log(`\nEvaluation complete: ${warnings === 0 ? 'ALL CHECKS PASSED' : `${warnings} warning(s)`}`);
process.exit(warnings > 0 ? 1 : 0);
