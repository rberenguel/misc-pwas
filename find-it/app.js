/**
 * Main entry point for Find It (v2: 1024x1024 Fog-of-War, Pan & Zoom, Tap-to-Deploy).
 */

import { GameStorage } from './storage.js';
import { GameEngine, BALL_COLORS, BALL_RADIUS, BRAIN_MODES } from './engine.js';
import { STAGE_THEMES, getLegendaryName } from './grid.js';
import { BF, ZERO } from './bignum.js';
import { PixiRenderer } from './renderer.js';
import { SoundEngine } from './audio.js';
import {
  BALL_UPGRADES,
  POWER_UPGRADES,
  RELIC_PERKS,
  getUpgradeCost,
  getPerkCost,
  getUpgradeDetails,
  formatNum,
  formatDuration,
} from './upgrades.js';

// DOM references
const stageWrap = document.getElementById('stage-wrap');
const pixiCanvas = document.getElementById('pixi-canvas');
const hudPixels = document.getElementById('hud-pixels');
const hudDps = document.getElementById('hud-dps');
const hudGold = document.getElementById('hud-gold');
const hudStage = document.getElementById('hud-stage');
const hudTheme = document.getElementById('hud-theme');
const hudProgressFill = document.getElementById('hud-progress-fill');
const goldenStatus = document.getElementById('golden-status');
const goldenStatusText = document.getElementById('golden-status-text');
const btnNextStage = document.getElementById('btn-next-stage');
const btnBrains = document.getElementById('btn-brains');
const brainsCountEl = document.getElementById('brains-count');
const btnOverdrive = document.getElementById('btn-overdrive');
const odFill = document.getElementById('od-fill');
const odLabel = document.getElementById('od-label');
const tapHint = document.getElementById('tap-hint');

const placementBanner = document.getElementById('placement-banner');
const placementDot = document.getElementById('placement-dot');
const placementText = document.getElementById('placement-text');
const btnPlacementAuto = document.getElementById('btn-placement-auto');
const btnCamCenter = document.getElementById('btn-cam-center');
const btnCamFit = document.getElementById('btn-cam-fit');

const upgradeListEl = document.getElementById('upgrade-list');
const tabBtns = Array.from(document.querySelectorAll('.tab-btn'));

const btnMute = document.getElementById('btn-mute');
const btnSettings = document.getElementById('btn-settings');
const settingsModal = document.getElementById('settings-modal');
const btnSettingsClose = document.getElementById('btn-settings-close');
const modalStatsEl = document.getElementById('modal-stats');
const modalLegendariesEl = document.getElementById('modal-legendaries');
const chkReducedShake = document.getElementById('chk-reduced-shake');
const btnResetSave = document.getElementById('btn-reset-save');

const upgradeModal = document.getElementById('upgrade-modal');
const upgModalSwatch = document.getElementById('upg-modal-swatch');
const upgModalName = document.getElementById('upg-modal-name');
const upgModalMeta = document.getElementById('upg-modal-meta');
const upgModalDesc = document.getElementById('upg-modal-desc');
const btnUpgBuy = document.getElementById('btn-upg-buy');
const btnUpgClose = document.getElementById('btn-upg-close');
const btnUpgResume = document.getElementById('btn-upg-resume');

const nextStageModal = document.getElementById('next-stage-modal');
const nextStageTitle = document.getElementById('next-stage-title');
const nextStageSub = document.getElementById('next-stage-sub');
const nextStageGain = document.getElementById('next-stage-gain');
const nextStageLoss = document.getElementById('next-stage-loss');
const btnNextStageClose = document.getElementById('btn-next-stage-close');
const btnNextStageCancel = document.getElementById('btn-next-stage-cancel');
const btnNextStageConfirm = document.getElementById('btn-next-stage-confirm');

const brainsModal = document.getElementById('brains-modal');
const brainsModalSub = document.getElementById('brains-modal-sub');
const brainsToolbarEl = document.getElementById('brains-toolbar');
const brainsListEl = document.getElementById('brains-list');
const btnBrainsClose = document.getElementById('btn-brains-close');
const btnBrainsDone = document.getElementById('btn-brains-done');

const discoveryBanner = document.getElementById('discovery-banner');
const discoveryBadge = document.getElementById('discovery-badge');
const discoveryTitle = document.getElementById('discovery-title');
const discoverySub = document.getElementById('discovery-sub');

const offlineToast = document.getElementById('offline-toast');
const offlineDetail = document.getElementById('offline-detail');
const offlineClose = document.getElementById('offline-close');

const updateBanner = document.getElementById('update-banner');
const updateLink = document.getElementById('update-link');
const updateClose = document.getElementById('update-close');

// Core systems
const storage = new GameStorage();
const sound = new SoundEngine();
const engine = new GameEngine(storage);
const renderer = new PixiRenderer(pixiCanvas, stageWrap);

sound.setMuted(storage.data.prefs.muted);
btnMute.classList.toggle('muted', storage.data.prefs.muted);
renderer.reducedShake = storage.data.prefs.reducedShake;
if (chkReducedShake) chkReducedShake.checked = storage.data.prefs.reducedShake;

let activeTab = 'orbs';
let brainsModalOpen = false;
let inspectedUpgrade = null; // { category, id } when Upgrade Inspector modal is open
let nextStageConfirmOpen = false;
let resetArmed = false;
let discoveryTimer = null;
let nudgeTimer = null;
let hasInteracted = false;

// --- Service Worker Registration & Update Flow ---
if ('serviceWorker' in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js')
      .then((reg) => {
        reg.addEventListener('updatefound', () => {
          const next = reg.installing;
          if (!next) return;
          next.addEventListener('statechange', () => {
            if (
              hadController &&
              (next.state === 'installed' || next.state === 'activated') &&
              updateBanner
            ) {
              updateBanner.classList.remove('hidden');
            }
          });
        });
      })
      .catch(() => {});
  });
}

updateLink?.addEventListener('click', (e) => {
  e.preventDefault();
  engine.persistWorldState(renderer);
  window.location.reload();
});
updateClose?.addEventListener('click', () => {
  updateBanner?.classList.add('hidden');
});

// --- Offline Earnings Check ---
(function checkOfflineProgress() {
  const { elapsedSec, earned } = storage.computeOfflineEarnings();
  if (earned.gtZero() && offlineToast && offlineDetail) {
    storage.data.pixels = storage.data.pixels.add(earned);
    storage.data.totalPixels = storage.data.totalPixels.add(earned);
    storage.save(true);
    offlineDetail.textContent = `+${formatNum(earned)} virtual px (${formatDuration(elapsedSec)} away)`;
    offlineToast.classList.remove('hidden');
  }
})();

offlineClose?.addEventListener('click', () => {
  sound.unlock();
  sound.playUpgrade();
  offlineToast?.classList.add('hidden');
});

// --- Discovery Banner ---
function showDiscovery(badge, title, sub) {
  if (!discoveryBanner) return;
  discoveryBadge.textContent = badge;
  discoveryTitle.textContent = title;
  discoverySub.textContent = sub;
  discoveryBanner.classList.add('show');
  clearTimeout(discoveryTimer);
  discoveryTimer = setTimeout(() => {
    discoveryBanner.classList.remove('show');
  }, 3000);
}

function syncPauseState() {
  engine.paused = Boolean(brainsModalOpen || inspectedUpgrade || nextStageConfirmOpen);
}

// --- Automation Brains & Squad Groups Modal ---
function renderBrainsModal() {
  if (!brainsListEl) return;
  const d = storage.data;
  const stats = engine.getStats();
  const brains = engine.getBrains();
  const { counts } = engine.getBrainAssignments(stats);
  const totalAssigned = counts.reduce((a, b) => a + b, 0);
  const capStr = stats.squadCap >= 126 ? 'ALL' : String(stats.squadCap);

  if (brainsModalSub) {
    brainsModalSub.textContent = `${brains.length} Brain${brains.length === 1 ? '' : 's'} · ${totalAssigned}/${engine.balls.length} bots · Cap ${capStr} · Clock ${stats.simSpeedMult.toFixed(2)}×`;
  }

  // Toolbar: Blueprints (persist across stages) + Auto-Overdrive policy toggle
  if (brainsToolbarEl) {
    brainsToolbarEl.innerHTML = '';
    if (brains.length > 0) {
      const saveBpBtn = document.createElement('button');
      saveBpBtn.type = 'button';
      saveBpBtn.className = 'brain-mini-btn';
      saveBpBtn.textContent = 'Save Blueprint';
      saveBpBtn.addEventListener('click', () => {
        engine.saveBrainBlueprint();
        renderBrainsModal();
      });
      brainsToolbarEl.appendChild(saveBpBtn);

      const bpCount = (d.brainBlueprint || []).length;
      if (bpCount > 0) {
        const loadBpBtn = document.createElement('button');
        loadBpBtn.type = 'button';
        loadBpBtn.className = 'brain-mini-btn on';
        loadBpBtn.textContent = `Load Blueprint (${bpCount})`;
        loadBpBtn.addEventListener('click', () => {
          engine.applyBrainBlueprint();
          renderBrainsModal();
        });
        brainsToolbarEl.appendChild(loadBpBtn);
      }
    }

    if (stats.autoBoostUnlocked) {
      const autoOn = d.prefs.autoBoostEnabled !== false;
      const autoBtn = document.createElement('button');
      autoBtn.type = 'button';
      autoBtn.className = 'brain-mini-btn' + (autoOn ? ' on' : '');
      autoBtn.textContent = `Auto-Boost ⚡: ${autoOn ? 'ON' : 'OFF'}`;
      autoBtn.addEventListener('click', () => {
        storage.setPrefs({ autoBoostEnabled: !autoOn });
        renderBrainsModal();
      });
      brainsToolbarEl.appendChild(autoBtn);
    }
  }

  brainsListEl.innerHTML = '';
  if (brains.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'brains-empty';
    const bpCount = (d.brainBlueprint || []).length;
    empty.textContent =
      `No Automation Brains yet. Buy "Automation Brain" in the Power tab (late-game) to program bot squads for BFS Widen, DFS Push, Anchor Circle, Follow Squad pipelines, Relic/Vein Hunt, or Rim Sweep.${bpCount > 0 ? ` (${bpCount}-slot Blueprint saved and will auto-apply as you unlock Brains.)` : ''}`;
    brainsListEl.appendChild(empty);
    return;
  }

  brains.forEach((br, idx) => {
    const modeInfo = BRAIN_MODES.find((m) => m.id === br.mode) || BRAIN_MODES[0];
    const bStat = engine.brainStats[idx] || { bps: 0, dps: ZERO };
    const row = document.createElement('div');
    row.className = 'brain-row' + (br.enabled ? '' : ' inactive');

    const head = document.createElement('div');
    head.className = 'brain-row-head';
    head.innerHTML =
      `<span>Brain #${idx + 1}</span>` +
      `<span class="brain-telemetry mono">${bStat.bps.toFixed(1)} blk/s · ${formatNum(bStat.dps)}/s</span>` +
      `<span class="brain-badge mono">${counts[idx]}/${capStr}</span>`;

    const controls = document.createElement('div');
    controls.className = 'brain-controls';

    const targetSel = document.createElement('select');
    targetSel.className = 'brain-select';
    targetSel.innerHTML =
      `<option value="any">Any Bot</option>` +
      `<option value="unassigned">All Unassigned</option>` +
      BALL_UPGRADES.map((b) => `<option value="${b.id}">${b.name}s</option>`).join('');
    targetSel.value = br.targetType || 'any';
    targetSel.addEventListener('change', () => {
      engine.updateBrain(idx, { targetType: targetSel.value });
      renderBrainsModal();
    });

    const modeSel = document.createElement('select');
    modeSel.className = 'brain-select';
    modeSel.innerHTML = BRAIN_MODES.map((m) => `<option value="${m.id}">${m.label}</option>`).join('');
    modeSel.value = br.mode || 'widen';
    modeSel.addEventListener('change', () => {
      const nextMode = modeSel.value;
      const patch = { mode: nextMode };
      if (nextMode === 'follow' && br.followIdx === idx) {
        patch.followIdx = idx === 0 && brains.length > 1 ? 1 : 0;
      }
      engine.updateBrain(idx, patch);
      renderBrainsModal();
    });

    controls.append(targetSel, modeSel);

    if (br.mode === 'follow' && brains.length > 1) {
      const followSel = document.createElement('select');
      followSel.className = 'brain-select';
      followSel.style.gridColumn = '1 / -1';
      followSel.innerHTML = brains
        .map((_, fi) => (fi === idx ? '' : `<option value="${fi}">Follow Brain #${fi + 1}</option>`))
        .join('');
      followSel.value = String(br.followIdx === idx ? (idx === 0 ? 1 : 0) : br.followIdx || 0);
      followSel.addEventListener('change', () => {
        engine.updateBrain(idx, { followIdx: Number(followSel.value) });
        renderBrainsModal();
      });
      controls.appendChild(followSel);
    }

    const foot = document.createElement('div');
    foot.className = 'brain-row-foot';

    const descSpan = document.createElement('span');
    descSpan.textContent = modeInfo.desc;

    const btnWrap = document.createElement('div');
    btnWrap.style.display = 'flex';
    btnWrap.style.gap = '4px';
    btnWrap.style.flexShrink = '0';

    if (br.mode === 'circle') {
      const anchorBtn = document.createElement('button');
      anchorBtn.type = 'button';
      anchorBtn.className = 'brain-mini-btn';
      anchorBtn.textContent = 'Re-Anchor';
      anchorBtn.addEventListener('click', () => {
        engine.reanchorBrain(idx);
        renderBrainsModal();
      });
      btnWrap.appendChild(anchorBtn);
    }

    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'brain-mini-btn' + (br.enabled ? ' on' : '');
    toggleBtn.textContent = br.enabled ? 'ON' : 'OFF';
    toggleBtn.addEventListener('click', () => {
      engine.updateBrain(idx, { enabled: !br.enabled });
      renderBrainsModal();
    });
    btnWrap.appendChild(toggleBtn);

    foot.append(descSpan, btnWrap);
    row.append(head, controls, foot);
    brainsListEl.appendChild(row);
  });
}

function openBrainsModal() {
  brainsModalOpen = true;
  syncPauseState();
  renderBrainsModal();
  brainsModal?.classList.remove('hidden');
}

function closeBrainsModal() {
  brainsModalOpen = false;
  brainsModal?.classList.add('hidden');
  syncPauseState();
  syncHud();
}

btnBrains?.addEventListener('click', () => {
  sound.unlock();
  openBrainsModal();
});
btnBrainsClose?.addEventListener('click', closeBrainsModal);
btnBrainsDone?.addEventListener('click', closeBrainsModal);
brainsModal?.addEventListener('click', (e) => {
  if (e.target === brainsModal) closeBrainsModal();
});

function getUpgradeDef(category, id) {
  if (category === 'perk') return RELIC_PERKS.find((p) => p.id === id);
  const list = category === 'ball' ? BALL_UPGRADES : POWER_UPGRADES;
  return list.find((u) => u.id === id);
}

function refreshUpgradeModal() {
  if (!inspectedUpgrade || !upgradeModal) return;
  const { category, id } = inspectedUpgrade;
  const def = getUpgradeDef(category, id);
  if (!def) {
    closeUpgradeModal();
    return;
  }
  const d = storage.data;
  const isGold = category === 'perk';
  const lvl = isGold ? d.perks[id] || 0 : d.upgrades[id] || 0;
  const isMax = lvl >= def.max;
  const cost = isMax ? 0 : isGold ? getPerkCost(def, lvl) : getUpgradeCost(def, lvl, d);
  const canAfford = !isMax && (isGold ? d.gold >= cost : d.pixels.gte(cost));

  if (upgModalSwatch) upgModalSwatch.style.background = def.color;
  if (upgModalName) upgModalName.textContent = def.name;
  if (upgModalMeta) upgModalMeta.textContent = `Lv ${lvl}/${def.max} · ${def.tag}`;
  if (upgModalDesc) upgModalDesc.textContent = getUpgradeDetails(category, def, d);
  if (btnUpgBuy) {
    btnUpgBuy.className = 'upg-modal-buy mono' + (isGold ? ' gold-cost' : '');
    btnUpgBuy.disabled = !canAfford;
    btnUpgBuy.textContent = isMax
      ? 'MAXED'
      : isGold
        ? `Upgrade · ✦ ${formatNum(cost)}`
        : category === 'ball'
          ? `Deploy · ${formatNum(cost)} px`
          : `Upgrade · ${formatNum(cost)} px`;
  }
}

function openUpgradeModal(category, id) {
  inspectedUpgrade = { category, id };
  syncPauseState();
  refreshUpgradeModal();
  upgradeModal?.classList.remove('hidden');
}

function closeUpgradeModal() {
  inspectedUpgrade = null;
  upgradeModal?.classList.add('hidden');
  syncPauseState();
}

btnUpgClose?.addEventListener('click', closeUpgradeModal);
btnUpgResume?.addEventListener('click', closeUpgradeModal);
upgradeModal?.addEventListener('click', (e) => {
  if (e.target === upgradeModal) closeUpgradeModal();
});
btnUpgBuy?.addEventListener('click', () => {
  if (!inspectedUpgrade) return;
  sound.unlock();
  const { category, id } = inspectedUpgrade;
  const bought = engine.buyUpgrade(category, id);
  if (bought) {
    sound.playUpgrade();
    renderUpgrades();
    syncPlacementUi();
    syncHud();
    if (category === 'ball') {
      // Close immediately so player can sling-deploy the newly bought orb!
      closeUpgradeModal();
    } else {
      refreshUpgradeModal();
    }
  }
});

function syncPlacementUi(customMsg = null) {
  const pendingType = engine.getPendingBallType();
  const count = engine.getPendingCount();
  if (!pendingType) {
    placementBanner?.classList.add('hidden');
    stageWrap?.classList.remove('placing');
    return;
  }
  const def = BALL_UPGRADES.find((u) => u.id === pendingType);
  const label = def ? def.name : pendingType;
  const color = def ? def.color : '#5eead4';
  if (placementDot) {
    placementDot.style.background = color;
    placementDot.style.boxShadow = `0 0 8px ${color}`;
  }
  if (placementText) {
    if (customMsg) {
      placementText.textContent = customMsg;
    } else {
      placementText.textContent =
        count > 1
          ? `Drag back to aim ${label} (${count} ready)`
          : `Drag back in carved space to aim ${label}`;
    }
  }
  if (btnPlacementAuto) btnPlacementAuto.textContent = 'Auto';
  placementBanner?.classList.remove('hidden');
  stageWrap?.classList.add('placing');
}

btnPlacementAuto?.addEventListener('click', (e) => {
  e.stopPropagation();
  sound.unlock();
  const res = engine.autoDeployPendingBall();
  if (res.ok) {
    sound.playUpgrade();
    syncPlacementUi();
  }
});

// --- Camera Quick Controls ---
btnCamCenter?.addEventListener('click', () => {
  sound.unlock();
  renderer.focusStartPocket(false);
});

btnCamFit?.addEventListener('click', () => {
  sound.unlock();
  renderer.fitExplored(engine.grid, false);
});

// --- Upgrade Tray Rendering ---
function renderUpgrades() {
  const d = storage.data;
  let items;
  let category;
  let isGold = false;

  if (activeTab === 'orbs') {
    items = BALL_UPGRADES;
    category = 'ball';
  } else if (activeTab === 'power') {
    items = POWER_UPGRADES;
    category = 'power';
  } else {
    items = RELIC_PERKS;
    category = 'perk';
    isGold = true;
  }

  upgradeListEl.innerHTML = '';
  for (const def of items) {
    const lvl = isGold ? d.perks[def.id] || 0 : d.upgrades[def.id] || 0;
    const isMax = lvl >= def.max;
    const cost = isMax ? 0 : isGold ? getPerkCost(def, lvl) : getUpgradeCost(def, lvl, d);
    const canAfford = !isMax && (isGold ? d.gold >= cost : d.pixels.gte(cost));

    const card = document.createElement('div');
    card.className = 'upg-card';
    card.dataset.category = category;
    card.dataset.id = def.id;

    const left = document.createElement('div');
    left.className = 'upg-left';

    const swatch = document.createElement('div');
    swatch.className = 'upg-swatch';
    swatch.style.background = def.color;

    const info = document.createElement('div');
    info.className = 'upg-info';

    const titleRow = document.createElement('div');
    titleRow.className = 'upg-title-row';

    const nameEl = document.createElement('span');
    nameEl.className = 'upg-name';
    nameEl.textContent = def.name;

    const lvlEl = document.createElement('span');
    lvlEl.className = 'upg-lvl mono';
    lvlEl.textContent = `${lvl}/${def.max}`;

    titleRow.append(nameEl, lvlEl);

    const descEl = document.createElement('div');
    descEl.className = 'upg-desc';
    descEl.textContent = def.desc;

    info.append(titleRow, descEl);
    left.append(swatch, info);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'upg-buy mono' + (isGold ? ' gold-cost' : '');
    btn.dataset.category = category;
    btn.dataset.id = def.id;
    btn.disabled = !canAfford;
    btn.textContent = isMax ? 'MAX' : isGold ? `✦ ${formatNum(cost)}` : `${formatNum(cost)} px`;

    card.append(left, btn);
    upgradeListEl.appendChild(card);
  }
}

function updateUpgradeAffordability() {
  const d = storage.data;
  const btns = upgradeListEl.querySelectorAll('.upg-buy');
  btns.forEach((btn) => {
    const cat = btn.dataset.category;
    const id = btn.dataset.id;
    if (cat === 'perk') {
      const def = RELIC_PERKS.find((p) => p.id === id);
      const lvl = d.perks[id] || 0;
      if (!def || lvl >= def.max) {
        btn.disabled = true;
        return;
      }
      btn.disabled = d.gold < getPerkCost(def, lvl);
    } else {
      const list = cat === 'ball' ? BALL_UPGRADES : POWER_UPGRADES;
      const def = list.find((u) => u.id === id);
      const lvl = d.upgrades[id] || 0;
      if (!def || lvl >= def.max) {
        btn.disabled = true;
        return;
      }
      btn.disabled = d.pixels.lt(getUpgradeCost(def, lvl, d));
    }
  });
}

upgradeListEl.addEventListener('click', (e) => {
  const btn = e.target.closest('.upg-buy');
  if (btn) {
    if (btn.disabled) return;
    sound.unlock();
    const bought = engine.buyUpgrade(btn.dataset.category, btn.dataset.id);
    if (bought) {
      sound.playUpgrade();
      renderUpgrades();
      syncPlacementUi();
    }
    return;
  }
  const card = e.target.closest('.upg-card');
  if (card && card.dataset.category && card.dataset.id) {
    sound.unlock();
    openUpgradeModal(card.dataset.category, card.dataset.id);
  }
});

tabBtns.forEach((tab) => {
  tab.addEventListener('click', () => {
    sound.unlock();
    activeTab = tab.dataset.tab;
    tabBtns.forEach((b) => {
      const active = b === tab;
      b.classList.toggle('active', active);
      b.setAttribute('aria-selected', String(active));
    });
    renderUpgrades();
  });
});

// --- HUD Sync ---
function syncHud() {
  const d = storage.data;
  hudPixels.textContent = formatNum(d.pixels);
  hudDps.textContent = `${formatNum(engine.currentDps)}/s`;
  hudGold.textContent = formatNum(d.gold);
  hudStage.textContent = `S${d.stage}`;
  hudTheme.textContent = engine.grid.theme.name;

  const pct = Math.min(100, engine.grid.getClearRatio() * 100);
  hudProgressFill.style.width = `${Math.max(pct, engine.grid.minedCount > 0 ? 1.5 : 0).toFixed(1)}%`;

  const minedStr = `${formatNum(engine.grid.minedCount)} carved`;
  const targetName = engine.grid.golden?.name || 'Legendary Relic';
  const goldenFound = Boolean(engine.grid.golden?.found || d.goldenFoundThisStage);
  goldenStatus.classList.toggle('found', goldenFound);
  goldenStatusText.textContent = goldenFound
    ? `${targetName} Found · ${minedStr}`
    : `Find ${targetName} · ${minedStr}`;
  btnNextStage.classList.toggle('hidden', !goldenFound);

  if (brainsCountEl && btnBrains) {
    const brains = engine.getBrains();
    const activeCount = brains.filter((b) => b.enabled).length;
    brainsCountEl.textContent = brains.length > 0 ? `${activeCount}/${brains.length}` : '0';
    btnBrains.classList.toggle('active', activeCount > 0);
  }

  if (engine.overdriveTime > 0) {
    btnOverdrive.disabled = true;
    btnOverdrive.classList.remove('ready');
    btnOverdrive.classList.add('active');
    odFill.style.width = '100%';
    odLabel.textContent = `⚡ ${engine.overdriveTime.toFixed(1)}s`;
  } else {
    btnOverdrive.classList.remove('active');
    const chargePct = Math.floor(engine.overdriveCharge * 100);
    odFill.style.width = `${chargePct}%`;
    const isReady = engine.overdriveCharge >= 1;
    btnOverdrive.disabled = !isReady;
    btnOverdrive.classList.toggle('ready', isReady);
    odLabel.textContent = isReady ? '⚡ BOOST!' : `⚡ ${chargePct}%`;
  }

  updateUpgradeAffordability();
}

// --- Stage Controls & Settings Modal ---
function openNextStageModal() {
  const d = storage.data;
  const nextNum = d.stage + 1;
  const nextTheme = STAGE_THEMES[(nextNum - 1) % STAGE_THEMES.length];
  const nextTarget = getLegendaryName(nextNum);
  const stats = engine.getStats();

  const totalOrbs = BALL_UPGRADES.reduce((sum, u) => sum + (d.upgrades[u.id] || 0), 0);
  const totalPowerLvls = POWER_UPGRADES.reduce((sum, u) => sum + (d.upgrades[u.id] || 0), 0);
  const curMastery = BF.pow(1.45, Math.max(0, d.stage - 1));
  const nextMastery = BF.pow(1.45, nextNum - 1);
  const sIdx = nextNum - 1;
  const minDist = Math.min(1150, Math.round(26 + sIdx * 22 + sIdx * sIdx * 4.5));
  const maxDist = Math.min(1150, Math.round(minDist + 18 + Math.min(60, sIdx * 6)));

  if (nextStageTitle) nextStageTitle.textContent = `ADVANCE TO SITE ${nextNum}`;
  if (nextStageSub) nextStageSub.textContent = `${nextTheme.name} · Target: ${nextTarget}`;

  if (nextStageGain) {
    const startOrbsNote = stats.starterBonusOrbs > 0
      ? ` + ${stats.starterBonusOrbs} Head Start Bouncer${stats.starterBonusOrbs > 1 ? 's' : ''}`
      : '';
    const gainItems = [
      `Keep all Gold ✦ (${formatNum(d.gold)}), Relic Perks${startOrbsNote}, & Legendary Finds`,
      `Permanent Dig Mastery: ${formatNum(curMastery)}× → ${formatNum(nextMastery)}× base DMG`,
      `Richer strata: ×1.9 base pixel yield per block`,
    ];
    nextStageGain.innerHTML = gainItems.map((t) => `<li>${t}</li>`).join('');
  }

  if (nextStageLoss) {
    const lossItems = [
      `Unspent pixels reset (${formatNum(d.pixels)} px → 0)`,
      `Bots reset (${totalOrbs} → 1 Bouncer${stats.starterBonusOrbs > 0 ? ` + ${stats.starterBonusOrbs} queued` : ''}) & Power upgrades reset (${totalPowerLvls} → 0)`,
      `Tougher site: ×2.6 rock HP, ×2.4 upgrade costs, target ~${minDist}–${maxDist} blocks out`,
    ];
    nextStageLoss.innerHTML = lossItems.map((t) => `<li>${t}</li>`).join('');
  }

  if (btnNextStageConfirm) btnNextStageConfirm.textContent = `Advance to S${nextNum} →`;
  nextStageConfirmOpen = true;
  syncPauseState();
  nextStageModal?.classList.remove('hidden');
}

function closeNextStageModal() {
  nextStageConfirmOpen = false;
  nextStageModal?.classList.add('hidden');
  syncPauseState();
}

btnNextStage.addEventListener('click', () => {
  sound.unlock();
  openNextStageModal();
});

btnNextStageClose?.addEventListener('click', closeNextStageModal);
btnNextStageCancel?.addEventListener('click', closeNextStageModal);
nextStageModal?.addEventListener('click', (e) => {
  if (e.target === nextStageModal) closeNextStageModal();
});

btnNextStageConfirm?.addEventListener('click', () => {
  sound.unlock();
  closeNextStageModal();
  sound.playDiscovery(false);
  renderer.resetChunkSprites();
  engine.nextStage();
  renderer.focusStartPocket(true);
  renderUpgrades();
  syncPlacementUi();
  syncHud();
});

btnOverdrive.addEventListener('click', () => {
  sound.unlock();
  if (engine.activateOverdrive()) {
    sound.playOverdrive();
    renderer.addShake(1.6);
  }
});

btnMute.addEventListener('click', () => {
  sound.unlock();
  const muted = sound.toggleMute();
  btnMute.classList.toggle('muted', muted);
  storage.setPrefs({ muted });
});

function renderModalStats() {
  const d = storage.data;
  const rows = [
    ['Dig Site', `Site ${d.stage}`],
    ['World Area', 'Ø 3160 Circle (7.8M)'],
    ['Lifetime Pixels', formatNum(d.totalPixels)],
    ['Legendaries Found', String(d.goldenFoundCount)],
    ['Relics Uncovered', String(d.relicsFoundCount)],
    ['Total Gold ✦', formatNum(d.totalGold)],
  ];
  modalStatsEl.innerHTML = rows
    .map(([label, val]) => `<div class="stat-box"><span>${label}</span><strong class="mono">${val}</strong></div>`)
    .join('');

  if (modalLegendariesEl) {
    const finds = d.legendaryFinds || [];
    modalLegendariesEl.classList.toggle('hidden', finds.length === 0);
    modalLegendariesEl.innerHTML = finds
      .map((name) => `<span class="legendary-chip">★ ${name}</span>`)
      .join('');
  }
}

btnSettings.addEventListener('click', () => {
  sound.unlock();
  resetArmed = false;
  btnResetSave.textContent = 'Reset Progress';
  btnResetSave.classList.remove('armed');
  renderModalStats();
  settingsModal.classList.remove('hidden');
});

btnSettingsClose.addEventListener('click', () => {
  settingsModal.classList.add('hidden');
});

settingsModal.addEventListener('click', (e) => {
  if (e.target === settingsModal) settingsModal.classList.add('hidden');
});

chkReducedShake?.addEventListener('change', () => {
  renderer.reducedShake = chkReducedShake.checked;
  storage.setPrefs({ reducedShake: chkReducedShake.checked });
});

btnResetSave.addEventListener('click', () => {
  if (!resetArmed) {
    resetArmed = true;
    btnResetSave.textContent = 'Tap again to wipe';
    btnResetSave.classList.add('armed');
    return;
  }
  storage.resetAll();
  renderer.resetChunkSprites();
  engine.overdriveCharge = 0;
  engine.overdriveTime = 0;
  engine.currentDps = ZERO;
  engine.initStage(1, storage.data.stageSeed, true, false);
  renderer.focusStartPocket(true);
  renderUpgrades();
  syncPlacementUi();
  syncHud();
  settingsModal.classList.add('hidden');
});

// --- Smooth Mobile Touch Pan, Pinch-to-Zoom, Slingshot Aim, Wheel Zoom, and Tap ---
const pointers = new Map();
let gestureWasPan = false;
let gestureWasPinch = false;
let prevPinchDist = 0;
let prevPinchMidX = 0;
let prevPinchMidY = 0;
let aimState = null;
const TAP_MOVE_THRESHOLD = 9;

function clearAim() {
  aimState = null;
  renderer.setAimPreview(null);
}

function getPinchMetrics() {
  const pts = Array.from(pointers.values());
  const a = pts[0];
  const b = pts[1];
  return {
    dist: Math.hypot(b.x - a.x, b.y - a.y),
    midX: (a.x + b.x) * 0.5,
    midY: (a.y + b.y) * 0.5,
  };
}

pixiCanvas.addEventListener('pointerdown', (e) => {
  sound.unlock();
  pixiCanvas.setPointerCapture?.(e.pointerId);
  pointers.set(e.pointerId, {
    x: e.clientX,
    y: e.clientY,
    startX: e.clientX,
    startY: e.clientY,
  });

  if (pointers.size === 1) {
    gestureWasPan = false;
    gestureWasPinch = false;

    if (engine.getPendingCount() > 0) {
      const pt = renderer.screenToGrid(e.clientX, e.clientY);
      const spot = pt.inside ? engine.grid.findNearestCarved(pt.x, pt.y, 2.5) : null;
      if (spot) {
        const pendingType = engine.getPendingBallType();
        aimState = {
          pointerId: e.pointerId,
          gx: spot.x,
          gy: spot.y,
          startClientX: e.clientX,
          startClientY: e.clientY,
          angle: null,
          hasDirection: false,
          type: pendingType,
        };
        renderer.setAimPreview({
          x: spot.x,
          y: spot.y,
          radius: BALL_RADIUS[pendingType] || 0.11,
          colorHex: BALL_COLORS[pendingType] || 0xfb923c,
          hasDirection: false,
          dirX: 0,
          dirY: 0,
          pullRatio: 0,
          pullPx: 0,
        });
      }
    }
  } else if (pointers.size === 2) {
    clearAim();
    gestureWasPinch = true;
    gestureWasPan = true;
    const m = getPinchMetrics();
    prevPinchDist = m.dist;
    prevPinchMidX = m.midX;
    prevPinchMidY = m.midY;
  }
});

pixiCanvas.addEventListener('pointermove', (e) => {
  const rec = pointers.get(e.pointerId);
  if (!rec) return;

  const dx = e.clientX - rec.x;
  const dy = e.clientY - rec.y;
  rec.x = e.clientX;
  rec.y = e.clientY;

  if (pointers.size >= 2) {
    const m = getPinchMetrics();
    if (prevPinchDist > 4 && m.dist > 4) {
      renderer.panByScreen(m.midX - prevPinchMidX, m.midY - prevPinchMidY);
      renderer.zoomAtScreen(m.dist / prevPinchDist, m.midX, m.midY);
    }
    prevPinchDist = m.dist;
    prevPinchMidX = m.midX;
    prevPinchMidY = m.midY;
    if (!hasInteracted) {
      hasInteracted = true;
      tapHint?.classList.add('fade');
    }
    return;
  }

  // Active slingshot aim: drag opposite the desired launch direction
  if (aimState && e.pointerId === aimState.pointerId) {
    const pullX = aimState.startClientX - e.clientX;
    const pullY = aimState.startClientY - e.clientY;
    const dist = Math.hypot(pullX, pullY);
    if (dist >= 8) {
      aimState.hasDirection = true;
      aimState.angle = Math.atan2(pullY, pullX);
      renderer.setAimPreview({
        x: aimState.gx,
        y: aimState.gy,
        radius: BALL_RADIUS[aimState.type] || 0.11,
        colorHex: BALL_COLORS[aimState.type] || 0xfb923c,
        hasDirection: true,
        dirX: pullX / dist,
        dirY: pullY / dist,
        pullRatio: Math.min(1, dist / 72),
        pullPx: dist,
      });
    } else {
      aimState.hasDirection = false;
      aimState.angle = null;
      renderer.setAimPreview({
        x: aimState.gx,
        y: aimState.gy,
        radius: BALL_RADIUS[aimState.type] || 0.11,
        colorHex: BALL_COLORS[aimState.type] || 0xfb923c,
        hasDirection: false,
        dirX: 0,
        dirY: 0,
        pullRatio: 0,
        pullPx: 0,
      });
    }
    if (!hasInteracted) {
      hasInteracted = true;
      tapHint?.classList.add('fade');
    }
    return;
  }

  const totalDist = Math.hypot(rec.x - rec.startX, rec.y - rec.startY);
  if (!gestureWasPan && totalDist >= TAP_MOVE_THRESHOLD) {
    gestureWasPan = true;
  }
  if (gestureWasPan) {
    renderer.panByScreen(dx, dy);
    if (!hasInteracted) {
      hasInteracted = true;
      tapHint?.classList.add('fade');
    }
  }
});

function handleTapAt(clientX, clientY) {
  const pt = renderer.screenToGrid(clientX, clientY);
  if (!pt.inside) return;

  if (!hasInteracted) {
    hasInteracted = true;
    tapHint?.classList.add('fade');
  }

  if (engine.getPendingCount() > 0) {
    const res = engine.deployPendingBall(pt.x, pt.y);
    if (res.ok) {
      sound.playUpgrade();
      syncPlacementUi();
    } else {
      syncPlacementUi('Tap inside revealed space!');
      placementBanner?.classList.add('nudge');
      clearTimeout(nudgeTimer);
      nudgeTimer = setTimeout(() => {
        placementBanner?.classList.remove('nudge');
        syncPlacementUi();
      }, 1100);
    }
    return;
  }

  engine.applyTouchChisel(pt.x, pt.y);
}

function handlePointerEnd(e) {
  const rec = pointers.get(e.pointerId);
  if (!rec) return;
  pointers.delete(e.pointerId);

  if (aimState && e.pointerId === aimState.pointerId) {
    const { gx, gy, angle, hasDirection } = aimState;
    clearAim();
    const res = engine.deployPendingBall(gx, gy, hasDirection ? angle : null);
    if (res.ok) {
      sound.playUpgrade();
      syncPlacementUi();
    }
    return;
  }

  if (pointers.size === 0 && !gestureWasPan && !gestureWasPinch) {
    handleTapAt(e.clientX, e.clientY);
  } else if (pointers.size === 1) {
    const remaining = pointers.values().next().value;
    remaining.startX = remaining.x;
    remaining.startY = remaining.y;
    gestureWasPan = true;
  }
}

pixiCanvas.addEventListener('pointerup', handlePointerEnd);
pixiCanvas.addEventListener('pointercancel', (e) => {
  if ((aimState && e.pointerId === aimState.pointerId) || (defDrag && e.pointerId === defDrag.pointerId)) {
    clearAim();
  }
  pointers.delete(e.pointerId);
});

pixiCanvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.14 : 1 / 1.14;
    renderer.zoomAtScreen(factor, e.clientX, e.clientY);
    if (!hasInteracted) {
      hasInteracted = true;
      tapHint?.classList.add('fade');
    }
  },
  { passive: false }
);

// --- Robust Mobile Rotation & Resize Recovery ---
let resizeTimer1 = null;
let resizeTimer2 = null;

function scheduleResize() {
  renderer.handleResize();
  clearTimeout(resizeTimer1);
  clearTimeout(resizeTimer2);
  resizeTimer1 = setTimeout(() => renderer.handleResize(), 120);
  resizeTimer2 = setTimeout(() => renderer.handleResize(), 360);
}

window.addEventListener('resize', scheduleResize);
window.addEventListener('orientationchange', scheduleResize);
window.visualViewport?.addEventListener('resize', scheduleResize);

// --- Lifecycle Persistence (saves full pixel field, balls & camera) ---
window.addEventListener('pagehide', () => engine.persistWorldState(renderer));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) engine.persistWorldState(renderer);
});

// --- Event Bridge (Engine -> Pixi VFX + Audio) ---
function processEngineEvents() {
  const events = engine.consumeEvents();
  for (const ev of events) {
    if (ev.type === 'ball_hit') {
      if (ev.brokenCount > 0) {
        renderer.spawnParticles(ev.x, ev.y, ev.colorHex, Math.min(12, 4 + ev.brokenCount * 3), {
          speed: ev.isCrit ? 4.4 : 2.8,
          size: ev.isCrit ? 0.16 : 0.12,
        });
        if (ev.isCrit) {
          renderer.spawnParticles(ev.x, ev.y, 0xffffff, 6, { speed: 3.8, size: 0.28, isGlow: true, gravity: 1.0 });
          renderer.spawnPopup(ev.x, ev.y - 0.35, 'CRIT!', '#fef08a', 0.9);
        }
        if (ev.ballType === 'smasher') {
          sound.playSmash();
          renderer.addShake(2.2);
        } else if (ev.ballType === 'arc') {
          sound.playArc();
        } else {
          sound.playChip(ev.isCrit);
        }
      } else {
        // Subtle chip sparks even on non-fatal wall impacts
        renderer.spawnParticles(ev.x, ev.y, ev.colorHex, 3, {
          speed: 2.0,
          size: 0.08,
          life: 0.24,
        });
        sound.playChip(false);
      }
    } else if (ev.type === 'ball_deployed') {
      renderer.spawnRing(ev.x, ev.y, 1.35, ev.colorHex, 0.38, 0.08);
      renderer.spawnParticles(ev.x, ev.y, ev.colorHex, 14, {
        speed: 3.2,
        size: 0.22,
        isGlow: true,
        gravity: 0.8,
      });
      syncPlacementUi();
    } else if (ev.type === 'tap_hit') {
      renderer.spawnRing(ev.x, ev.y, ev.radius * 1.15, ev.isCrit ? 0xfacc15 : 0xfb923c, 0.24, 0.07);
      renderer.spawnParticles(ev.x, ev.y, ev.colorHex, ev.brokenCount > 0 ? 10 : 4, {
        speed: 3.4,
        size: 0.13,
      });
      sound.playChip(ev.isCrit);
    } else if (ev.type === 'shockwave') {
      renderer.spawnRing(ev.x, ev.y, ev.radius, ev.colorHex, 0.34, 0.11);
    } else if (ev.type === 'lightning') {
      renderer.spawnLightning(ev.points);
    } else if (ev.type === 'laser_beam') {
      renderer.spawnBeam(ev.x1, ev.y1, ev.x2, ev.y2, ev.colorHex);
      sound.playArc();
    } else if (ev.type === 'vortex_pulse') {
      renderer.spawnRing(ev.x, ev.y, ev.radius, ev.colorHex, 0.36, 0.08);
    } else if (ev.type === 'deflector_bounce') {
      sound.playDeflectorPing();
      renderer.spawnRing(ev.x, ev.y, 1.2, 0x38bdf8, 0.28, 0.08);
      renderer.spawnParticles(ev.x, ev.y, 0x7dd3fc, 10, { speed: 3.4, size: 0.14, isGlow: true, gravity: 0.8 });
    } else if (ev.type === 'acid_pop') {
      renderer.spawnParticles(ev.x, ev.y, 0xa3e635, ev.count, {
        speed: 1.4,
        size: 0.18,
        gravity: -1.4,
        isGlow: true,
        life: 0.42,
      });
      sound.playAcid();
    } else if (ev.type === 'sonar_ping') {
      renderer.spawnRing(ev.x, ev.y, ev.isGolden ? 2.8 : 1.9, ev.hex, 0.72, 0.09);
    } else if (ev.type === 'relic_found') {
      sound.playDiscovery(false);
      renderer.addShake(3.0);
      renderer.spawnRing(ev.x, ev.y, 3.2, ev.hex, 0.6, 0.14);
      renderer.spawnParticles(ev.x, ev.y, ev.hex, 26, { speed: 5.2, size: 0.28, isGlow: true, gravity: 1.8, life: 0.7 });
      renderer.spawnPopup(ev.x, ev.y - 0.5, `✦ +${ev.gold}`, '#facc15', 1.15);
      showDiscovery('✦', ev.name, `+${ev.gold} Gold · +${formatNum(ev.pixels)} px`);
      renderUpgrades();
    } else if (ev.type === 'golden_found') {
      sound.playDiscovery(true);
      renderer.addShake(4.2);
      renderer.spawnRing(ev.x, ev.y, 5.2, 0xfacc15, 0.85, 0.18);
      renderer.spawnRing(ev.x, ev.y, 3.2, 0xffffff, 0.6, 0.12);
      renderer.spawnParticles(ev.x, ev.y, 0xfacc15, 44, { speed: 6.4, size: 0.34, isGlow: true, gravity: 1.4, life: 0.95 });
      const label = ev.name || 'Legendary Relic';
      renderer.spawnPopup(ev.x, ev.y - 0.6, `★ ${label.toUpperCase()}!`, '#fef08a', 1.25);
      showDiscovery('★', `${label} Unearthed!`, `+${ev.gold} Gold · Next Dig Site unlocked`);
      renderUpgrades();
    }
  }
}

// --- Boot & 60 FPS Loop ---
async function boot() {
  await renderer.init(engine.grid);
  if (storage.data.savedCamera) {
    const c = storage.data.savedCamera;
    renderer.setCamera(c.x, c.y, c.zoom);
  }
  renderUpgrades();
  syncPlacementUi();
  syncHud();

  let lastTime = performance.now();
  let hudTimer = 0;
  let saveTimer = 0;

  function frame(now) {
    requestAnimationFrame(frame);
    if (document.hidden) {
      lastTime = now;
      return;
    }
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;

    engine.update(dt);
    processEngineEvents();
    renderer.render(dt, engine);

    hudTimer += dt;
    if (hudTimer >= 0.12) {
      hudTimer = 0;
      syncHud();
    }

    saveTimer += dt;
    if (saveTimer >= 5.0) {
      saveTimer = 0;
      if (engine.grid.fieldDirty || storage._dirty) {
        engine.persistWorldState(renderer);
      }
    }
  }

  requestAnimationFrame(frame);
}

boot().catch((err) => {
  console.error('Find It boot error:', err);
});

window.__FIND_IT__ = { engine, renderer, storage, sound, syncHud, renderUpgrades, syncPlacementUi };
