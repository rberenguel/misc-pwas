/**
 * GUĀN — Main Controller: Wires GuanSim, Washi GuanScene, Hanko Seals,
 * Relic Choice Modals, Hidden Veins, Play-Area Rotation & Desktop/Mobile Controls.
 */

import { BIOME, BIOME_INFO, getPieceCellsAt, hexToWorld, hexKey, getDepthZone } from './hex.js';
import { GuanSim, ROLES } from './sim.js';
import { GuanScene } from './scene.js';
import { GuanAudio } from './audio.js';
import { GuanMusic } from './music.js';
import { renderHankoSealCanvas } from './washi.js';
import { createStore, del as idbDel, get as idbGet, set as idbSet } from './libs/idb-keyval.js';

const saveStore = createStore('guan-frontier-db', 'saves');
const SAVE_KEY = 'current-game';

const canvas = document.getElementById('gl-canvas');
const calloutLayer = document.getElementById('callout-layer');

const ui = {
  btnBrand: document.getElementById('btn-brand'),
  brandSealSlot: document.getElementById('brand-seal-slot'),
  modalSealSlot: document.getElementById('modal-seal-slot'),
  relicSealSlot: document.getElementById('relic-seal-slot'),
  endSealSlot: document.getElementById('end-seal-slot'),
  waveBox: document.getElementById('wave-box'),
  waveLabel: document.getElementById('wave-label'),
  waveFill: document.getElementById('wave-fill'),
  steleStrip: document.getElementById('stele-strip'),
  pillGrain: document.getElementById('pill-grain'),
  resGrain: document.getElementById('res-grain'),
  resGrainCap: document.getElementById('res-grain-cap'),
  rateGrain: document.getElementById('rate-grain'),
  pillStone: document.getElementById('pill-stone'),
  resStone: document.getElementById('res-stone'),
  resStoneCap: document.getElementById('res-stone-cap'),
  rateStone: document.getElementById('rate-stone'),
  pillJade: document.getElementById('pill-jade'),
  resJade: document.getElementById('res-jade'),
  resJadeCap: document.getElementById('res-jade-cap'),
  pillCinnabar: document.getElementById('pill-cinnabar'),
  resCinnabar: document.getElementById('res-cinnabar'),
  pillStarIron: document.getElementById('pill-star-iron'),
  resStarIron: document.getElementById('res-star-iron'),
  btnCelestialForge: document.getElementById('btn-celestial-forge'),
  celestialForgeCost: document.getElementById('celestial-forge-cost'),
  pillPop: document.getElementById('pill-pop'),
  resPop: document.getElementById('res-pop'),
  resPopCap: document.getElementById('res-popcap'),
  resTowers: document.getElementById('res-towers'),
  raidBanner: document.getElementById('raid-banner'),
  raidBannerText: document.getElementById('raid-banner-text'),
  draftTray: document.getElementById('draft-tray'),
  draftCards: document.getElementById('draft-cards'),
  btnTrayExpand: document.getElementById('btn-tray-expand'),
  btnTrayCollapse: document.getElementById('btn-tray-collapse'),
  btnRotateMobile: document.getElementById('btn-rotate-mobile'),
  rotBadgeMobile: document.getElementById('rot-badge-mobile'),
  rerollCost: document.getElementById('reroll-cost'),
  btnRecruit: document.getElementById('btn-recruit'),
  recruitLabel: document.getElementById('recruit-label'),
  recruitCost: document.getElementById('recruit-cost'),
  btnJadeRite: document.getElementById('btn-jade-rite'),
  jadeRiteCost: document.getElementById('jade-rite-cost'),
  btnSwapTiles: document.getElementById('btn-swap-tiles'),
  swapBtnLabel: document.getElementById('swap-btn-label'),
  swapBtnCost: document.getElementById('swap-btn-cost'),
  lancerRow: document.getElementById('lancer-row'),
  btnSummonLancer: document.getElementById('btn-summon-lancer'),
  btnDismissLancer: document.getElementById('btn-dismiss-lancer'),
  lancerBtnLabel: document.getElementById('lancer-btn-label'),
  lancerBtnCost: document.getElementById('lancer-btn-cost'),
  btnLancerBanner: document.getElementById('btn-lancer-banner'),
  lancerBannerLabel: document.getElementById('lancer-banner-label'),
  lancerBannerSub: document.getElementById('lancer-banner-sub'),
  btnPatchHole: document.getElementById('btn-patch-hole'),
  patchCount: document.getElementById('patch-count'),
  previewPill: document.getElementById('preview-pill'),
  touchConfirm: document.getElementById('touch-confirm'),
  btnTouchStake: document.getElementById('btn-touch-stake'),
  btnTouchRotate: document.getElementById('btn-touch-rotate'),
  btnTouchCancel: document.getElementById('btn-touch-cancel'),
  legendCard: document.getElementById('legend-card'),
  btnPause: document.getElementById('btn-pause'),
  btnSpeed: document.getElementById('btn-speed'),
  btnCenter: document.getElementById('btn-center'),
  btnSaveIo: document.getElementById('btn-save-io'),
  btnHelp: document.getElementById('btn-help'),
  btnMute: document.getElementById('btn-mute'),
  audioPopover: document.getElementById('audio-popover'),
  ledgerPopover: document.getElementById('ledger-popover'),
  ledgerBody: document.getElementById('ledger-body'),
  btnLedgerClose: document.getElementById('btn-ledger-close'),
  btnMuteAll: document.getElementById('btn-mute-all'),
  btnMusic: document.getElementById('btn-music'),
  btnSfx: document.getElementById('btn-sfx'),
  volMusic: document.getElementById('vol-music'),
  volMusicVal: document.getElementById('vol-music-val'),
  volSfx: document.getElementById('vol-sfx'),
  volSfxVal: document.getElementById('vol-sfx-val'),
  btnRotate: document.getElementById('btn-rotate'),
  btnReroll: document.getElementById('btn-reroll'),
  btnRally: document.getElementById('btn-rally'),
  rallyText: document.getElementById('rally-text'),
  titleOverlay: document.getElementById('title-overlay'),
  btnResume: document.getElementById('btn-resume'),
  btnStartLong: document.getElementById('btn-start-long'),
  btnStartFast: document.getElementById('btn-start-fast'),
  btnZen: document.getElementById('btn-zen'),
  btnImportTitle: document.getElementById('btn-import-title'),
  relicOverlay: document.getElementById('relic-overlay'),
  relicEyebrow: document.getElementById('relic-eyebrow'),
  relicTitle: document.getElementById('relic-title'),
  relicStory: document.getElementById('relic-story'),
  relicChoices: document.getElementById('relic-choices'),
  victoryRibbon: document.getElementById('victory-ribbon'),
  btnOpenChronicle: document.getElementById('btn-open-chronicle'),
  endOverlay: document.getElementById('end-overlay'),
  endEyebrow: document.getElementById('end-eyebrow'),
  endTitle: document.getElementById('end-title'),
  endStats: document.getElementById('end-stats'),
  endMetrics: document.getElementById('end-metrics'),
  endWonders: document.getElementById('end-wonders'),
  endSeals: document.getElementById('end-seals'),
  btnWatchFireworks: document.getElementById('btn-watch-fireworks'),
  btnEndless: document.getElementById('btn-endless'),
  btnRestart: document.getElementById('btn-restart'),
  ioOverlay: document.getElementById('io-overlay'),
  ioSealSlot: document.getElementById('io-seal-slot'),
  ioSummary: document.getElementById('io-summary'),
  ioExportSection: document.getElementById('io-export-section'),
  btnExportFile: document.getElementById('btn-export-file'),
  btnCopySave: document.getElementById('btn-copy-save'),
  btnImportFile: document.getElementById('btn-import-file'),
  ioFileInput: document.getElementById('io-file-input'),
  ioTextarea: document.getElementById('io-textarea'),
  btnImportText: document.getElementById('btn-import-text'),
  btnIoClose: document.getElementById('btn-io-close'),
  ioStatus: document.getElementById('io-status'),
};

// Stamp real hand-carved tsuba vermilion hanko seals into the HUD & splash!
ui.brandSealSlot.appendChild(renderHankoSealCanvas('關', { size: 28, seed: 12 }));
ui.modalSealSlot.appendChild(renderHankoSealCanvas('關', { size: 58, seed: 24 }));
ui.ioSealSlot.appendChild(renderHankoSealCanvas('書', { size: 52, color: '#2b5478', inverted: true, seed: 41 }));

const audio = new GuanAudio();
const music = new GuanMusic();
const _unlockAudioOnly = audio.unlock.bind(audio);
audio.unlock = () => {
  _unlockAudioOnly();
  music.unlock();
};
function syncAudioControlsUi() {
  const mOn = music.isEnabled() && !music.muted;
  const sOn = !audio.muted && audio.getVolume() > 0.001;
  const mPct = Math.round(music.getVolume() * 100);
  const sPct = Math.round(audio.getVolume() * 100);
  if (ui.volMusic) ui.volMusic.value = String(mPct);
  if (ui.volMusicVal) ui.volMusicVal.textContent = mOn ? `${mPct}%` : 'Off';
  if (ui.btnMusic) ui.btnMusic.classList.toggle('off', !mOn);
  if (ui.volSfx) ui.volSfx.value = String(sPct);
  if (ui.volSfxVal) ui.volSfxVal.textContent = sOn ? `${sPct}%` : 'Off';
  if (ui.btnSfx) ui.btnSfx.classList.toggle('off', !sOn);
  const allMuted = !mOn && !sOn;
  if (ui.btnMute) {
    ui.btnMute.textContent = allMuted ? '🔇' : sOn ? '🔊' : '♪';
  }
  if (ui.btnMuteAll) {
    ui.btnMuteAll.textContent = allMuted ? 'Unmute All' : 'Mute All';
  }
}
syncAudioControlsUi();
const scene = new GuanScene(canvas, calloutLayer);

const sim = new GuanSim({
  onEvent(type, payload) {
    switch (type) {
      case 'rotate':
        audio.playRotate();
        renderDraftTray();
        scheduleSave();
        break;
      case 'select':
        audio.playSelect();
        renderDraftTray();
        break;
      case 'reroll':
        audio.playRotate();
        renderDraftTray();
        scheduleSave();
        break;
      case 'place':
        audio.playPlace(payload.synergies?.length > 0);
        music.onPlace(payload.synergies?.length > 0);
        renderDraftTray();
        scheduleSave();
        break;
      case 'tile_built':
        audio.playTileBuilt();
        scheduleSave();
        break;
      case 'arrow_fire':
        audio.playArrow();
        break;
      case 'raids_unlocked':
      case 'raid_warning':
      case 'wave_start':
      case 'rally_on':
        audio.playHorn();
        scheduleSave();
        break;
      case 'wave_cleared':
        audio.playWaveCleared();
        scheduleSave();
        break;
      case 'stele_connected':
      case 'stele_completed':
        audio.playStele();
        music.onStele();
        renderDraftTray();
        scheduleSave();
        break;
      case 'relic_event':
        audio.playStele();
        showRelicModal(payload.relic);
        saveNow();
        break;
      case 'relic_resolved':
        audio.playWaveCleared();
        renderDraftTray();
        renderSteleAndSealsStrip();
        saveNow();
        break;
      case 'role_change':
        scheduleSave();
        break;
      case 'victory':
        saveNow();
        startVictoryCelebration(payload?.kind || sim.victoryKind || 'steles');
        break;
      case 'game_over':
        clearSavedGame();
        showEndModal(false);
        break;
    }
  },
});

sim.paused = true;
let started = false;
let hasSavedGame = false;
let saveDebounceTimer = null;
let autoSaveAccum = 0;
let victoryRevealTimer = null;

function buildSavePayload() {
  return {
    app: 'guan',
    formatVersion: 1,
    exportedAt: new Date().toISOString(),
    sim: sim.exportState(),
    cam: { x: scene.camGoalX, z: scene.camGoalZ, zoom: scene.zoomGoal },
  };
}

function encodeSaveCode(payload) {
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return 'GUAN1:' + btoa(bin);
}

function parseSaveText(rawText) {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) throw new Error('No save data provided.');
  let jsonStr = trimmed;
  if (trimmed.startsWith('GUAN1:')) {
    const b64 = trimmed.slice(6).replace(/\s+/g, '');
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    jsonStr = new TextDecoder().decode(bytes);
  }
  const parsed = JSON.parse(jsonStr);
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Save file is not a valid JSON object.');
  }
  // Accept either full envelope { sim, cam } or a bare sim export object
  const simState = parsed.sim && Array.isArray(parsed.sim.tiles)
    ? parsed.sim
    : Array.isArray(parsed.tiles)
      ? parsed
      : null;
  if (!simState || simState.tiles.length === 0) {
    throw new Error('Not a valid GUĀN frontier save.');
  }
  return { sim: simState, cam: parsed.cam || null };
}

let ioWasPaused = false;
function isIoModalOpen() {
  return ui.ioOverlay && !ui.ioOverlay.classList.contains('hidden');
}

function isTitleModalOpen() {
  return ui.titleOverlay && !ui.titleOverlay.classList.contains('hidden');
}

function setIoStatus(msg, isError = false) {
  if (!ui.ioStatus) return;
  if (!msg) {
    ui.ioStatus.classList.add('hidden');
    ui.ioStatus.textContent = '';
    return;
  }
  ui.ioStatus.textContent = msg;
  ui.ioStatus.className = `io-status ${isError ? 'err' : 'ok'}`;
}

function openIoModal() {
  ioWasPaused = sim.paused;
  if (started) sim.paused = true;
  setIoStatus('');
  ui.ioTextarea.value = '';
  const canExport = started || hasSavedGame;
  ui.ioExportSection.classList.toggle('hidden', !canExport);
  if (canExport) {
    const act = sim.getFrontierAct().label;
    ui.ioSummary.textContent = `${act} · ${sim.tiles.size} hexes · Wave ${sim.waveNumber} · ${sim.villagers.length} workers · ${sim.lancers.length} Lancers`;
  } else {
    ui.ioSummary.textContent = 'Load a previously exported .guan.json file or paste a GUAN1: save code below.';
  }
  ui.ioOverlay.classList.remove('hidden');
}

function closeIoModal() {
  ui.ioOverlay.classList.add('hidden');
  if (started && !sim.pendingRelicChoice && !isTitleModalOpen()) {
    sim.paused = ioWasPaused;
  }
}

function applyImportedPlaythrough(rawText) {
  const { sim: simState, cam } = parseSaveText(rawText);
  if (!sim.importState(simState)) {
    throw new Error('Save version or structure could not be loaded.');
  }
  audio.unlock();
  started = true;
  hasSavedGame = true;
  if (cam && Number.isFinite(cam.x) && Number.isFinite(cam.z)) {
    scene.camX = scene.camGoalX = cam.x;
    scene.camZ = scene.camGoalZ = cam.z;
    scene.zoom = scene.zoomGoal = Number.isFinite(cam.zoom) ? cam.zoom : 1.02;
  } else {
    scene.centerCamera();
  }
  scene.lastMapVersion = -1;
  scene.lastVeinSig = '';
  scene.deathAnims = [];
  scene.hitSparks = [];
  scene.raiderPrev.clear();
  scene.villagerPrev.clear();

  ui.titleOverlay.classList.add('hidden');
  ui.endOverlay.classList.add('hidden');
  ui.ioOverlay.classList.add('hidden');
  if (sim.pendingRelicChoice) {
    sim.paused = true;
    showRelicModal(sim.pendingRelicChoice);
  } else {
    ui.relicOverlay.classList.add('hidden');
    sim.paused = false;
  }
  renderDraftTray();
  renderSteleAndSealsStrip();
  updateHud();
  saveNow();
  audio.playStele();
}

function saveNow() {
  if (!started || sim.gameOver) return;
  try {
    idbSet(SAVE_KEY, buildSavePayload(), saveStore).catch(() => {});
  } catch {
    // Ignore storage quota/private-mode errors cleanly
  }
}

function scheduleSave() {
  if (!started || sim.gameOver) return;
  if (saveDebounceTimer) clearTimeout(saveDebounceTimer);
  saveDebounceTimer = setTimeout(() => {
    saveDebounceTimer = null;
    saveNow();
  }, 350);
}

function clearSavedGame() {
  hasSavedGame = false;
  if (ui.btnResume) ui.btnResume.classList.add('hidden');
  try {
    idbDel(SAVE_KEY, saveStore).catch(() => {});
  } catch {}
}

async function loadSavedGameOnBoot() {
  try {
    const saved = await idbGet(SAVE_KEY, saveStore);
    if (!saved || !saved.sim || saved.sim.gameOver) return;
    if (sim.importState(saved.sim)) {
      sim.paused = true;
      hasSavedGame = true;
      if (saved.cam) {
        scene.camX = scene.camGoalX = saved.cam.x || 0;
        scene.camZ = scene.camGoalZ = saved.cam.z || 0;
        scene.zoom = scene.zoomGoal = saved.cam.zoom || 1.02;
      }
      scene.lastMapVersion = -1;
      const modeName = sim.mode === 'zen' ? 'ZEN' : sim.mode === 'fast' ? 'FAST' : 'LONG FRONTIER';
      ui.btnResume.textContent = `RESUME ${modeName} · ${sim.tiles.size} HEXES`;
      ui.btnResume.classList.remove('hidden');
      ui.btnStartLong.classList.remove('primary-btn');
      ui.btnStartLong.classList.add('secondary-btn');
      renderDraftTray();
      renderSteleAndSealsStrip();
      updateHud();
    }
  } catch {
    // Ignore IndexedDB unavailability
  }
}

function openTitleMenu() {
  if (ui.audioPopover && !ui.audioPopover.classList.contains('hidden')) {
    ui.audioPopover.classList.add('hidden');
    ui.btnMute.classList.remove('active');
  }
  if (ui.ledgerPopover && !ui.ledgerPopover.classList.contains('hidden')) {
    setLedgerOpen(false);
  }
  if (started && !sim.gameOver) {
    sim.paused = true;
    hasSavedGame = true;
    saveNow();
    const modeName = sim.mode === 'zen' ? 'ZEN' : sim.mode === 'fast' ? 'FAST' : 'LONG FRONTIER';
    ui.btnResume.textContent = `RESUME ${modeName} · ${sim.tiles.size} HEXES`;
    ui.btnResume.classList.remove('hidden');
    ui.btnStartLong.classList.remove('primary-btn');
    ui.btnStartLong.classList.add('secondary-btn');
  } else if (sim.gameOver) {
    ui.btnResume.classList.add('hidden');
    ui.btnStartLong.classList.add('primary-btn');
    ui.btnStartLong.classList.remove('secondary-btn');
  }
  ui.titleOverlay.classList.remove('hidden');
  updateHud();
  audio.playSelect();
}

function resumeSavedGame() {
  if (!hasSavedGame) return;
  audio.unlock();
  started = true;
  ui.titleOverlay.classList.add('hidden');
  ui.endOverlay.classList.add('hidden');
  if (sim.pendingRelicChoice) {
    sim.paused = true;
    showRelicModal(sim.pendingRelicChoice);
  } else if (sim.victory && !sim.endless) {
    sim.paused = true;
    startVictoryCelebration();
  } else {
    sim.paused = false;
  }
  renderDraftTray();
  renderSteleAndSealsStrip();
  audio.playSelect();
}

window.addEventListener('visibilitychange', () => {
  music.setHidden(document.hidden);
  if (document.visibilityState === 'hidden') saveNow();
});
window.addEventListener('pagehide', () => saveNow());
window.addEventListener('beforeunload', () => saveNow());

let hoverHex = null;
let touchPreviewHex = null;
const activePointers = new Map();
let isDragging = false;
let isDraggingPiece = false;
let hadPreviewOnDown = false;
let cardDragState = null;
let dragMoved = false;
let dragButton = 0;
let lastPtrX = 0;
let lastPtrY = 0;
let lastPinchDist = null;
let lastPinchMid = null;
const TOUCH_DRAG_LIFT_PX = 52;
const keysHeld = new Set();

function hasPlacementSelected() {
  return (sim.selectedDraftIdx >= 0 && Boolean(sim.draft[sim.selectedDraftIdx])) || Boolean(sim.patchMode);
}

function drawMiniPiece(canvasEl, piece) {
  const ctx = canvasEl.getContext('2d');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = 60;
  const h = 52;
  canvasEl.width = w * dpr;
  canvasEl.height = h * dpr;
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, w, h);

  // Matches fixed flat-top isometric scroll projection 1-to-1!
  const ySquash = 0.72;
  const cells = getPieceCellsAt(piece, 0, 0);
  const pts = cells.map((c) => {
    const wp = hexToWorld(c.q, c.r, 1);
    return {
      x: wp.x,
      y: wp.z * ySquash,
      biome: c.biome,
    };
  });

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }

  const spanX = Math.max(2.2, maxX - minX + 2.2);
  const spanY = Math.max(2.0, maxY - minY + 2.0);
  const scale = Math.min((w - 8) / spanX, (h - 8) / spanY);
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;

  for (const p of pts) {
    const sx = w * 0.5 + (p.x - cx) * scale;
    const sy = h * 0.5 + (p.y - cy) * scale;
    const r = scale * 0.92;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      const vx = sx + Math.cos(a) * r;
      const vy = sy + Math.sin(a) * r * ySquash;
      if (i === 0) ctx.moveTo(vx, vy);
      else ctx.lineTo(vx, vy);
    }
    ctx.closePath();
    ctx.fillStyle = BIOME_INFO[p.biome].color;
    ctx.fill();
    ctx.strokeStyle = '#33281d';
    ctx.lineWidth = 1.25;
    ctx.stroke();

    ctx.fillStyle = 'rgba(255, 250, 238, 0.80)';
    if (p.biome === BIOME.HAMLET) {
      ctx.fillRect(sx - 2, sy - 2, 4, 4);
    } else if (p.biome === BIOME.RIDGE) {
      ctx.beginPath();
      ctx.moveTo(sx, sy - 3);
      ctx.lineTo(sx + 3, sy + 2.5);
      ctx.lineTo(sx - 3, sy + 2.5);
      ctx.closePath();
      ctx.fill();
    } else if (p.biome === BIOME.WATER) {
      ctx.fillRect(sx - 3, sy - 0.8, 6, 1.6);
    }
  }
}

function renderDraftTray() {
  ui.draftCards.innerHTML = '';
  sim.draft.forEach((piece, idx) => {
    const card = document.createElement('div');
    const affordable = sim.stone >= piece.stoneCost;
    card.className = 'draft-card'
      + (!sim.patchMode && !sim.lancerBannerMode && idx === sim.selectedDraftIdx ? ' selected' : '')
      + (!affordable ? ' unaffordable' : '');

    const mini = document.createElement('canvas');
    mini.className = 'draft-canvas';
    drawMiniPiece(mini, piece);

    const meta = document.createElement('div');
    meta.className = 'draft-meta';
    meta.innerHTML = `
      <div class="draft-title">${piece.title}</div>
      <div class="draft-tag">${piece.tag}</div>
      <div class="draft-cost ${piece.stoneCost === 0 ? 'free' : ''}">
        ${piece.stoneCost === 0 ? 'FREE' : `<span class="dot stone"></span>${piece.stoneCost}<span class="cost-unit"> Stone</span>`}
      </div>
    `;

    const hotkey = document.createElement('span');
    hotkey.className = 'draft-hotkey';
    hotkey.textContent = String(idx + 1);

    card.appendChild(hotkey);
    card.appendChild(mini);
    card.appendChild(meta);
    card.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType !== 'touch') return;
      audio.unlock();
      cardDragState = {
        pointerId: e.pointerId,
        idx,
        startX: e.clientX,
        startY: e.clientY,
        startedDrag: false,
        pointerType: e.pointerType,
      };
    });
    ui.draftCards.appendChild(card);
  });

  const selPiece = sim.draft[sim.selectedDraftIdx];
  if (selPiece) {
    ui.btnRotate.textContent = `↻ 60° (${selPiece.rotation + 1}/6)`;
    ui.btnRotate.disabled = false;
    if (ui.btnRotateMobile) ui.btnRotateMobile.disabled = false;
    if (ui.rotBadgeMobile) ui.rotBadgeMobile.textContent = `${selPiece.rotation + 1}/6`;
  } else {
    ui.btnRotate.textContent = '↻ 60°';
    ui.btnRotate.disabled = true;
    if (ui.btnRotateMobile) ui.btnRotateMobile.disabled = true;
    if (ui.rotBadgeMobile) ui.rotBadgeMobile.textContent = '—';
  }

  const anyAffordable = sim.draft.some((p) => p.stoneCost <= sim.stone);
  ui.rerollCost.innerHTML = anyAffordable
    ? '<span class="dot grain"></span><span class="cost-val">2</span><span class="cost-unit"> Grain</span>'
    : 'Free';
}

function renderSteleAndSealsStrip() {
  ui.steleStrip.innerHTML = '';
  for (const s of sim.steles) {
    const pip = document.createElement('div');
    pip.className = 'stele-pip' + (s.completed ? ' done' : s.connected ? ' connected' : '');
    pip.title = `${s.name}: ${s.boon}`;
    const pctText = s.completed ? '★' : s.connected ? `${Math.floor(s.progress)}%` : '·';
    pip.innerHTML = `<span class="diamond"></span><span class="st-pct">${pctText}</span>`;
    ui.steleStrip.appendChild(pip);
  }
  for (const seal of sim.collectedSeals) {
    const chop = renderHankoSealCanvas(seal.kanji, {
      size: 22,
      color: seal.isAntiquity ? '#9e6814' : '#a8261e',
      inverted: true,
      seed: seal.kanji.charCodeAt(0),
    });
    chop.className = 'collector-chop';
    chop.title = `Excavated: ${seal.name}`;
    ui.steleStrip.appendChild(chop);
  }
  const cc = sim.celestialCityStatus;
  if (cc?.ringClosed || sim.celestialCityVictory) {
    const pill = document.createElement('div');
    pill.className = 'celestial-pip' + (sim.celestialCityVictory || cc?.complete ? ' done' : '');
    if (sim.celestialCityVictory || cc?.complete) {
      pill.textContent = '天城 ★';
      pill.title = `The Celestial Walled City Complete (${cc?.interiorSize || 45}+ enclosed flawless hexes)`;
    } else if (!cc.hasImperialCity) {
      pill.textContent = `天城 · Need 京城`;
      pill.title = `Great Wall encloses ${cc.interiorSize} hexes — build an Imperial City (6+ Hamlets) inside and seal ${cc.gapKeys.length} gap${cc.gapKeys.length === 1 ? '' : 's'}!`;
    } else {
      const g = cc.gapKeys.length;
      pill.textContent = `天城 · ${g} gap${g === 1 ? '' : 's'}`;
      pill.title = `The Celestial Walled City (${cc.interiorSize} enclosed hexes): seal ${g} remaining interior gap${g === 1 ? '' : 's'} for Grand Victory!`;
    }
    ui.steleStrip.appendChild(pill);
  }
}

let lastSteleSig = '';

function updateHud() {
  const grainCap = sim.getGrainCap();
  const stoneCap = sim.getStoneCap();
  const spawnCost = sim.getSpawnGrainCost();

  const flow = sim.getResourceFlowRates();
  const formatRate = (net) => {
    const rounded = Math.round(net * 10) / 10;
    if (Math.abs(rounded) < 0.05) return { text: '±0', cls: 'flat' };
    const absTxt = Number.isInteger(Math.abs(rounded)) ? `${Math.abs(rounded)}` : Math.abs(rounded).toFixed(1);
    return rounded > 0 ? { text: `+${absTxt}`, cls: 'pos' } : { text: `−${absTxt}`, cls: 'neg' };
  };

  ui.resGrain.textContent = sim.grain;
  ui.resGrainCap.textContent = `/${grainCap}`;
  if (ui.rateGrain) {
    const r = formatRate(flow.grainNet);
    ui.rateGrain.textContent = r.text;
    ui.rateGrain.className = `rate ${r.cls}`;
  }
  if (ui.pillGrain) {
    ui.pillGrain.classList.toggle('full', sim.grain >= grainCap);
    ui.pillGrain.classList.toggle('low-rations', Boolean(sim.lowRations));
    const bInfo = flow.birthInfo;
    const birthPart = flow.grainBirthsOut > 0.2 ? ` · Births −${flow.grainBirthsOut.toFixed(1)}/20s` : '';
    const needGranary = bInfo.canGrow && bInfo.blockedByCap ? ` · Build a Granary (need ${bInfo.triggerAt} cap for next worker!)` : '';
    ui.pillGrain.title = `Click for full Resource Ledger · Grain ${sim.grain}/${grainCap} · In +${flow.grainIn.toFixed(1)}/20s · Rations −${flow.grainOut.toFixed(1)}/20s${birthPart} · Net ${flow.grainNet >= 0 ? '+' : ''}${flow.grainNet.toFixed(1)}/20s (Next worker: ${spawnCost}${needGranary})`;
  }

  if (ui.ledgerPopover && !ui.ledgerPopover.classList.contains('hidden') && ui.ledgerBody) {
    const rb = flow.rations;
    const bi = flow.birthInfo;
    const fmt = (n) => `${n >= 0 ? '+' : '−'}${Math.abs(n).toFixed(1)}`;
    const rationParts = [];
    if (rb.garrison > 0.01) rationParts.push(`Garrison −${rb.garrison.toFixed(1)}`);
    if (rb.scholars > 0.01) rationParts.push(`Scholars −${rb.scholars.toFixed(1)}`);
    if (rb.lancers > 0.01) rationParts.push(`Lancers −${rb.lancers.toFixed(1)}`);
    const cityNote = sim.getImperialCityCount() > 0 ? ' (Imperial City −25%)' : '';
    const birthNote = !bi.canGrow
      ? `Housing full (${bi.pop}/${bi.popCap}) — build Hamlets to expand population.`
      : bi.blockedByCap
        ? `Need ${bi.cost} Grain cap to recruit next Citizen — build a Granary!`
        : `Population is state-controlled: use 👤 Recruit Citizen (−${bi.cost} Grain · Housing ${bi.pop}/${bi.popCap}).`;

    ui.ledgerBody.innerHTML = `
      <div class="ledger-sec">
        <div class="ledger-sec-head"><span>🌾 Grain</span><span>${sim.grain} / ${grainCap}</span></div>
        <div class="ledger-line pos"><span>Harvest, Boats &amp; Caravans</span><b>+${flow.grainIn.toFixed(1)}</b></div>
        <div class="ledger-line neg"><span>Rations${cityNote}</span><b>−${flow.grainOut.toFixed(1)}</b></div>
        ${rationParts.length > 0 ? `<div class="ledger-note">${rationParts.join(' · ')}</div>` : ''}
        <div class="ledger-line ${flow.grainNet >= 0 ? 'pos' : 'neg'}"><span><b>Net / 20s</b></span><b>${fmt(flow.grainNet)}</b></div>
        <div class="ledger-note ${bi.canGrow && bi.blockedByCap ? 'warn' : ''}">${birthNote}</div>
      </div>
      <div class="ledger-sec">
        <div class="ledger-sec-head"><span>🪨 Stone</span><span>${sim.stone} / ${stoneCap}</span></div>
        <div class="ledger-line pos"><span>Quarries, Boats &amp; Caravans</span><b>+${flow.stoneIn.toFixed(1)}</b></div>
        <div class="ledger-line neg"><span>Watchtower Upkeep</span><b>−${flow.stoneOut.toFixed(1)}</b></div>
        <div class="ledger-line ${flow.stoneNet >= 0 ? 'pos' : 'neg'}"><span><b>Net / 20s</b></span><b>${fmt(flow.stoneNet)}</b></div>
        <div class="ledger-note">Watchtowers store +3/+5 Stone and consume 0.15–0.25/20s (−40% on Great Wall). Staking &amp; rebuilds draw directly from stockpile.</div>
      </div>
    `;
  }

  ui.resStone.textContent = sim.stone;
  ui.resStoneCap.textContent = `/${stoneCap}`;
  if (ui.rateStone) {
    const r = formatRate(flow.stoneNet);
    ui.rateStone.textContent = r.text;
    ui.rateStone.className = `rate ${r.cls}`;
  }
  if (ui.pillStone) {
    ui.pillStone.classList.toggle('full', sim.stone >= stoneCap);
    ui.pillStone.classList.toggle('low-rations', Boolean(sim.lowStoneUpkeep));
    ui.pillStone.title = `Stone ${sim.stone}/${stoneCap} · Income +${flow.stoneIn.toFixed(1)}/20s · Tower upkeep −${flow.stoneOut.toFixed(1)}/20s · Net ${flow.stoneNet >= 0 ? '+' : ''}${flow.stoneNet.toFixed(1)}/20s${sim.lowStoneUpkeep ? ' · LOW STONE (Towers −25% dmg!)' : ''}`;
  }

  const popCap = sim.getPopCap();
  const canRecruit = sim.villagers.length < popCap && sim.grain >= spawnCost;
  ui.resPop.textContent = sim.villagers.length;
  ui.resPopCap.textContent = `/${popCap}`;
  if (ui.pillPop) {
    ui.pillPop.classList.toggle('can-recruit', canRecruit);
    ui.pillPop.title = sim.villagers.length >= popCap
      ? `Citizens ${sim.villagers.length}/${popCap} (Housing full — build Hamlets)`
      : `Citizens ${sim.villagers.length}/${popCap} — click to recruit +1 Citizen (${spawnCost} Grain)`;
  }
  if (ui.btnRecruit) {
    const atPopCap = sim.villagers.length >= popCap;
    ui.btnRecruit.disabled = !canRecruit;
    if (ui.recruitLabel) ui.recruitLabel.textContent = `Recruit Citizen (${sim.villagers.length}/${popCap})`;
    if (ui.recruitCost) {
      ui.recruitCost.innerHTML = atPopCap
        ? 'FULL'
        : `<span class="dot grain"></span><span class="cost-val">${spawnCost}</span><span class="cost-unit"> Grain</span>`;
    }
    ui.btnRecruit.title = atPopCap
      ? 'At housing cap — build more Hamlets or Imperial Cities'
      : `Recruit +1 Citizen at a Hamlet for ${spawnCost} Grain`;
  }

  const showJade = sim.veinSight >= 1 || sim.jade > 0 || sim.lancers.length > 0;
  const jadeCap = sim.getJadeCap();
  ui.pillJade.classList.toggle('hidden', !showJade);
  ui.pillJade.classList.toggle('full', sim.jade >= jadeCap);
  ui.resJade.textContent = sim.jade;
  if (ui.resJadeCap) ui.resJadeCap.textContent = `/${jadeCap}`;
  ui.pillJade.title = `Jade ${sim.jade}/${jadeCap} (Vault cap = 1.5× most expensive Jade purchase) — Rites, Tile Swaps & Lancers`;
  const inBattle = sim.waveActive || sim.raiders.length > 0;
  const riteCost = sim.getJadeRiteCost();
  ui.btnJadeRite.classList.toggle('hidden', !showJade);
  ui.btnJadeRite.disabled = sim.jade < riteCost || inBattle;
  if (ui.jadeRiteCost) ui.jadeRiteCost.innerHTML = `${riteCost}<span class="cost-unit"> Jade</span>`;
  ui.btnJadeRite.title = inBattle
    ? 'Cannot invoke Jade Rite during battle'
    : `Spend ${riteCost} Jade: heal workers, restore razed plots & make selected piece Free (cost increases with each rite)`;

  if (ui.btnSwapTiles) {
    const swapCost = sim.getTileSwapJadeCost();
    ui.btnSwapTiles.classList.toggle('hidden', !showJade);
    ui.btnSwapTiles.classList.toggle('active', Boolean(sim.swapMode));
    ui.btnSwapTiles.disabled = !sim.swapMode && sim.jade < swapCost;
    if (sim.swapMode) {
      ui.swapBtnLabel.textContent = sim.swapFirstKey ? 'Pick 2nd tile…' : 'Pick 1st tile…';
      ui.swapBtnCost.innerHTML = 'Esc<span class="cost-unit"> cancel</span>';
    } else {
      ui.swapBtnLabel.textContent = 'Swap Tiles';
      ui.swapBtnCost.innerHTML = `${swapCost}<span class="cost-unit"> Jade</span>`;
    }
  }

  // Imperial Jade Lancers (unlocked with Jade Sight)
  if (ui.lancerRow && ui.btnSummonLancer) {
    ui.lancerRow.classList.toggle('hidden', !showJade);
    const lCost = sim.getNextLancerJadeCost();
    const maxL = sim.getMaxLancers();
    const stCount = sim.getStableCount();
    const forgeExtra = sim.extraLancerCap || 0;
    ui.lancerBtnLabel.textContent = `Jade Lancer (${sim.lancers.length}/${maxL})`;
    ui.lancerBtnCost.innerHTML = lCost === null ? 'MAX' : `${lCost}<span class="cost-unit"> Jade</span>`;
    ui.btnSummonLancer.disabled = lCost === null || sim.jade < lCost;
    ui.btnSummonLancer.title = `Imperial Jade Lancer (${sim.lancers.length}/${maxL} cap = 2 base + ${stCount} Stable${stCount === 1 ? '' : 's'}${forgeExtra ? ` + ${forgeExtra} Forge` : ''}) · Eats 1.4 Grain/20s`;
    if (ui.btnDismissLancer) {
      ui.btnDismissLancer.classList.toggle('hidden', sim.lancers.length === 0);
      if (sim.lancers.length > 0) {
        const refund = sim.getDismissLancerJadeRefund();
        ui.btnDismissLancer.title = `Dismiss 1 Imperial Jade Lancer (+${refund} Jade refund, frees 1.4 Grain/20s upkeep)`;
      }
    }
  }
  if (ui.btnLancerBanner) {
    const hasLancers = sim.lancers.length > 0;
    ui.btnLancerBanner.classList.toggle('hidden', !hasLancers);
    ui.btnLancerBanner.classList.toggle('active', sim.lancerBannerMode);
    if (sim.lancerBannerMode) {
      ui.lancerBannerLabel.textContent = 'Click anywhere…';
      ui.lancerBannerSub.innerHTML = 'Esc<span class="cost-unit"> cancel</span>';
    } else if (sim.lancerBanner) {
      ui.lancerBannerLabel.textContent = 'Move Pennant';
      ui.lancerBannerSub.textContent = 'Active';
    } else {
      ui.lancerBannerLabel.textContent = 'Direct Lancers';
      ui.lancerBannerSub.textContent = 'Auto';
    }
  }

  const showIron = sim.veinSight >= 2 || sim.cinnabar > 0;
  ui.pillCinnabar.classList.toggle('hidden', !showIron);
  ui.resCinnabar.textContent = sim.cinnabar;
  const ironPct = Math.round((sim.getIronPowerMult() - 1) * 100);
  ui.pillCinnabar.title = `Iron ${sim.cinnabar} (+${ironPct}% Watchtower, Pikeman & Lancer damage, diminishing returns)`;

  const showStar = sim.veinSight >= 3 || sim.starIron > 0;
  if (ui.pillStarIron) ui.pillStarIron.classList.toggle('hidden', !showStar);
  if (ui.resStarIron) ui.resStarIron.textContent = sim.starIron || 0;
  if (ui.btnCelestialForge) {
    const forgeCost = sim.getCelestialForgeCost();
    ui.btnCelestialForge.classList.toggle('hidden', !showStar);
    ui.btnCelestialForge.disabled = (sim.starIron || 0) < forgeCost || inBattle;
    if (ui.celestialForgeCost) ui.celestialForgeCost.textContent = `${forgeCost} ★`;
    ui.btnCelestialForge.title = inBattle
      ? 'Cannot invoke Celestial Forge during battle'
      : `Spend ${forgeCost} Star-Iron: +1 Max Jade Lancer cap, +2 Hole Patches & temper all Lancers +40 HP (+2 ★ each forge)`;
  }

  const hasPatch = sim.patchTokens > 0;
  ui.btnPatchHole.classList.toggle('hidden', !hasPatch);
  ui.btnPatchHole.classList.toggle('active', hasPatch && sim.patchMode);
  if (ui.patchCount) ui.patchCount.textContent = `×${sim.patchTokens}`;

  const tw = sim.getWatchtowerStats();
  ui.resTowers.textContent = `${tw.manned}/${tw.totalSlots}`;

  // Sync adaptive classical music mood with frontier state
  if (sim.victory && !sim.endless) {
    music.setMood('victory');
  } else if (sim.waveActive || sim.raiders.length > 0) {
    music.setMood('battle');
  } else if (sim.warningFired) {
    music.setMood('warning');
  } else {
    music.setMood('peaceful');
  }

  // Top Status Bar (driven by Frontier Act & depth!)
  const actInfo = sim.getFrontierAct();
  if (sim.zenMode) {
    const rich = sim.getRichness();
    ui.waveBox.className = 'wave-box peaceful';
    ui.waveLabel.textContent = `ZEN · ${actInfo.label} · RICHNESS ${rich}`;
    ui.waveFill.style.width = '100%';
    ui.raidBanner.classList.add('hidden');
  } else if (!sim.raidsUnlocked) {
    const rich = sim.getRichness();
    const pct = Math.min(100, (rich / sim.raidThreshold) * 100);
    ui.waveBox.className = 'wave-box peaceful';
    ui.waveLabel.textContent = `PEACEFUL · RICHNESS ${rich} / ${sim.raidThreshold}`;
    ui.waveFill.style.width = `${pct}%`;
    ui.raidBanner.classList.add('hidden');
  } else if (sim.waveActive) {
    ui.waveBox.className = 'wave-box active';
    ui.waveLabel.textContent = `WAVE ${sim.waveNumber} · ${sim.raiders.length} WRAITHS`;
    ui.waveFill.style.width = '100%';
    ui.raidBanner.classList.remove('hidden');
    ui.raidBannerText.textContent = `STEPPE HORDE RAIDING (${sim.raiders.length} RIDERS)`;
  } else {
    const secs = Math.max(0, Math.ceil(sim.waveTimer));
    const pct = Math.min(100, Math.max(0, (1 - sim.waveTimer / sim.waveDuration) * 100));
    ui.waveFill.style.width = `${pct}%`;
    if (sim.warningFired) {
      const incoming = sim.getIncomingSectors();
      const sectorNames = incoming.map((s) => s.name).join(' & ');
      const hasBreach = incoming.some((s) => s.isBreach);
      ui.waveBox.className = 'wave-box warning';
      ui.waveLabel.textContent = hasBreach
        ? `BREACH RAID IN ${secs}s · ${sectorNames}`
        : `WRAITHS IN ${secs}s · ${sectorNames}`;
      ui.raidBanner.classList.remove('hidden');
      ui.raidBannerText.textContent = hasBreach
        ? `WALL BREACH! HORDE PRESSING THE ${sectorNames} (${secs}s)`
        : `HOOFBEATS FROM THE ${sectorNames} (${secs}s)`;
    } else {
      ui.waveBox.className = 'wave-box';
      ui.waveLabel.textContent = `${actInfo.label} · NEXT RAID ~${secs}s`;
      ui.raidBanner.classList.add('hidden');
    }
  }

  const cc = sim.celestialCityStatus;
  const ccSig = sim.celestialCityVictory
    ? 'done'
    : cc?.ringClosed
      ? `${cc.interiorSize}:${cc.hasImperialCity ? 1 : 0}:${cc.gapKeys.length}`
      : 'none';
  const steleSig = sim.steles.map((s) => `${s.connected}:${s.completed}:${Math.floor(s.progress)}`).join('|') + '#' + sim.collectedSeals.length + '@' + ccSig;
  if (steleSig !== lastSteleSig) {
    lastSteleSig = steleSig;
    renderSteleAndSealsStrip();
  }

  const razedCount = sim.getRazedCount();
  for (const role of ROLES) {
    const count = sim.roleQuotas[role];
    const countEl = document.getElementById(`count-${role}`);
    const pipsEl = document.getElementById(`pips-${role}`);
    if (countEl) countEl.textContent = count;
    if (pipsEl && pipsEl.dataset.count !== String(count)) {
      pipsEl.dataset.count = String(count);
      pipsEl.innerHTML = '';
      const tens = Math.floor(count / 10);
      const fives = Math.floor((count % 10) / 5);
      const ones = count % 5;
      for (let i = 0; i < tens; i++) {
        const el = document.createElement('span');
        el.className = 'worker-pip ten';
        el.textContent = '十';
        el.title = '10 workers';
        pipsEl.appendChild(el);
      }
      for (let i = 0; i < fives; i++) {
        const el = document.createElement('span');
        el.className = 'worker-pip five';
        el.textContent = '正';
        el.title = '5 workers';
        pipsEl.appendChild(el);
      }
      for (let i = 0; i < ones; i++) {
        const el = document.createElement('span');
        el.className = 'worker-pip one';
        el.title = '1 worker';
        pipsEl.appendChild(el);
      }
    }
  }

  const buildSub = document.getElementById('sub-build');
  if (buildSub) {
    buildSub.textContent = razedCount > 0 ? `Rebuild ${razedCount} razed!` : 'Stake & Rebuild';
    buildSub.style.color = razedCount > 0 ? '#a8261e' : '';
  }

  const rations = sim.getRationBreakdown();
  const fmtRation = (v) => (Number.isInteger(v) ? `${v}` : v.toFixed(1));

  const garrisonSub = document.getElementById('sub-garrison');
  if (garrisonSub) {
    const milRate = rations.garrison + rations.lancers;
    if (sim.lowRations) {
      garrisonSub.textContent = '⚠ LOW RATIONS (−30% pwr)';
      garrisonSub.style.color = '#a8261e';
    } else if (milRate >= 0.5) {
      garrisonSub.textContent = `Towers & Pikes · −${fmtRation(milRate)}🌾/20s`;
      garrisonSub.style.color = milRate >= 3 ? '#8c5316' : '';
    } else {
      garrisonSub.textContent = 'Towers & Pikemen';
      garrisonSub.style.color = '';
    }
  }

  const scholarSub = document.getElementById('sub-scholar');
  const scholarCard = document.querySelector('.role-card[data-role="scholar"]');
  const scholarsIdle = sim.roleQuotas.scholar > 0 && !sim.hasActiveScholarWork();
  if (scholarCard) scholarCard.classList.toggle('idle-notice', scholarsIdle);
  if (scholarSub) {
    if (sim.lowRations) {
      scholarSub.textContent = '⚠ LOW RATIONS (−30% spd)';
      scholarSub.style.color = '#a8261e';
    } else if (scholarsIdle) {
      scholarSub.textContent = rations.scholars >= 0.2
        ? `Idle (no sites) · −${fmtRation(rations.scholars)}🌾/20s`
        : 'Idle · expand to Ruin/Stele';
      scholarSub.style.color = '#9a5812';
    } else if (rations.scholars >= 0.4) {
      scholarSub.textContent = `Ruins & Steles · −${fmtRation(rations.scholars)}🌾/20s`;
      scholarSub.style.color = rations.scholars >= 1.6 ? '#8c5316' : '';
    } else {
      scholarSub.textContent = 'Ruins & Steles';
      scholarSub.style.color = '';
    }
  }

  ui.btnRally.classList.toggle('hidden', sim.zenMode);
  ui.btnRally.classList.toggle('active', sim.rallyActive);
  ui.btnRally.classList.toggle('alert', !sim.rallyActive && sim.raidsUnlocked && (sim.warningFired || sim.waveActive));
  ui.rallyText.textContent = sim.rallyActive ? 'STAND DOWN' : 'CALL TO ARMS';

  ui.btnPause.textContent = sim.paused ? '▶' : '⏸';
  ui.btnPause.classList.toggle('active', sim.paused);
  ui.btnSpeed.textContent = `${sim.speed}×`;
  ui.btnSpeed.classList.toggle('active', sim.speed > 1);

  const cards = ui.draftCards.children;
  for (let i = 0; i < cards.length; i++) {
    const p = sim.draft[i];
    if (p) {
      cards[i].classList.toggle('unaffordable', sim.stone < p.stoneCost);
    }
  }
}

function describeExistingHex(hex) {
  if (!hex) return null;
  const key = hexKey(hex.q, hex.r);

  const relic = sim.relics.find((r) => r.key === key && r.discovered);
  if (relic) {
    if (relic.excavated) return `◈ ${relic.name} (Excavated)`;
    if (relic.connected) return `◈ ${relic.name} (${Math.floor(relic.progress)}%) — SCHOLARS excavating`;
    if (relic.isPatchRelic) return `❖ ${relic.name} — Expand to touch & assign SCHOLARS for +${relic.patchGrant || 2} Single-Hex Hole Patches`;
    return `◈ ${relic.name} — Expand tiles to touch this ${relic.isAntiquity ? 'Antiquity' : 'Ruin'}, then assign SCHOLARS`;
  }

  const stele = sim.steles.find((s) => s.key === key);
  if (stele) {
    if (stele.completed) return `★ ${stele.name} (Deciphered) — ${stele.boon}`;
    if (stele.connected) return `✦ ${stele.name} (${Math.floor(stele.progress)}%) — Assign SCHOLARS (${stele.boon})`;
    return `✦ ${stele.name} — Expand tiles to touch it, then assign SCHOLARS (${stele.boon})`;
  }

  const t = sim.tiles.get(key);
  if (!t) return null;

  if (t.destroyed) {
    return t.rebuildPaid
      ? '⚒ Rebuilding razed plot (Stone paid) — BUILD workers restoring'
      : '⚒ Razed plot — click to prioritize rebuild (costs 1 Stone · assign BUILD workers)';
  }
  if (!t.built) return `⚒ Building ${BIOME_INFO[t.biome].name} (${Math.floor(t.buildProgress)}%) — constructed by BUILD workers`;

  const vein = sim.veinSight >= 1 ? sim.getVein(hex.q, hex.r) : null;
  const veinTag = vein && vein.tier <= sim.veinSight
    ? (vein.kind === 'jade'
      ? ' · ◆ Jade Vein (HARVEST mines Jade!)'
      : vein.kind === 'star_iron'
        ? ' · ★ Star-Iron Vein (HARVEST mines Star-Iron!)'
        : ' · ◆ Iron Vein (HARVEST mines Iron!)')
    : '';

  const f = sim.features.get(key) || {};
  switch (t.biome) {
    case BIOME.RIDGE:
      if (f.watchtower) {
        const cap = f.fortified ? 2 : 1;
        const stoneCapAdd = f.fortified ? 5 : 3;
        const prio = sim.priorityTowers.has(key) ? '★ PRIORITY ' : '';
        const relayTag = f.beaconRelay ? ' · ✦ Beacon Relay (+15% range)' : '';
        const wallTag = f.greatWall ? ' · 長城 Great Wall (+20% dmg, −40% Stone upkeep)' : '';
        const label = f.greatWall ? 'Gatehouse Bastion' : `${f.fortified ? 'Fortified ' : ''}Watchtower`;
        return `🗼 ${prio}${label} (${t.occupants.length}/${cap} archers · +${stoneCapAdd} Stone cap${relayTag}${wallTag}) — Click to toggle Priority Garrison${veinTag}`;
      }
      if (f.wallGate) {
        return `關門 Great Wall Pass Gate (+60% HP · Bridges Silk Road & lets your armies pass freely while barring wraiths!${f.silkRoad ? ' · 絲路 Silk Road' : ''})${veinTag}`;
      }
      if (f.greatWall) {
        return `長城 Great Wall Rampart (+60% HP · Road-speed parapet · −55% Pikeman arrow dmg · Roads on opposite sides → Pass Gate)${veinTag}`;
      }
      return `⛏ Stone Quarry & Wall — HARVEST mines Stone · 2+ Ridges → Watchtower · 9+ → Great Wall${veinTag}`;
    case BIOME.PASTURE: {
      const tTag = f.imperialTerrace ? ' · 皇田 Imperial Terraces (+50% harvest, +1 Grain/trip, +2 cap)' : '';
      if (f.granary) return `🏛 Granary (+6 Grain cap${f.irrigated ? ' · Irrigated 2×' : ''}${tTag}) — Grain storehouse · Link via Canal → Trade Boat${veinTag}`;
      if (f.stable) return `🐎 Imperial Stable (+1 Lancer cap, −1 Jade cost, 2× Lancer heal${f.irrigated ? ' · Irrigated 2×' : ''}${tTag})${veinTag}`;
      if (f.imperialTerrace) return `皇田 Imperial Rice Terrace (+50% harvest, +1 Grain/trip, +2 Grain cap${f.irrigated ? ' · Irrigated 2×' : ''})${veinTag}`;
      if (f.irrigated) return `✦ Irrigated Pasture (2× Grain) — Boosted by Canal · 3+ → Granary · 6+ → Imperial Terraces${veinTag}`;
      return `🌾 Pasture — HARVEST gathers Grain · +Canal = 2× · 3+ → Granary · 6+ → Imperial Terraces${veinTag}`;
    }
    case BIOME.WATER:
      return '🌊 Canal — Blocks steppe horsemen · Doubles adjacent Pastures · Link 2 Hamlets/Granaries → Trade Boat';
    case BIOME.HAMLET:
      if (f.cityCenter) return `京城 Imperial City Hall (${f.citySize} hexes · +4 Pop/+4 Grain/+3 Stone · −25% Rations, −20% Birth, +25% Build, +15% Scholar)${veinTag}`;
      if (f.pavilion) return `★ Scholar Pavilion (+35% Scholar speed · +${f.imperialCity ? 4 : f.courtyard ? 3 : 2} Pop cap${f.imperialCity ? ' · 京城 Imperial City' : ''})${veinTag}`;
      if (f.imperialCity) return `京城 Imperial City Ward (+4 Pop, +4 Grain, +3 Stone · −25% Rations & +25% Build guilds)${veinTag}`;
      return (f.courtyard
        ? '🏯 Walled Courtyard (+3 Worker cap) — 6+ Hamlets → Imperial City'
        : '🏠 Hamlet (+2 Worker cap) — Breeds workers · +Canal & Ridge → Scholar Pavilion · 6+ → Imperial City') + veinTag;
    case BIOME.ROAD:
      if (f.postStation) {
        return `絲路 Silk Road Post-Station (${f.silkRoadSize} hexes · +30% swift stride · Caravan delivers +1🌾 +1🪨 +1◆ every 30s)${veinTag}`;
      }
      if (f.silkRoad) {
        return `絲路 The Silk Road (+30% speed over Roads · Caravan tribute every 30s · Crosses Great Wall via Pass Gates)${veinTag}`;
      }
      return `🛤 Imperial Road — Workers & Pikemen move 40% faster · 7+ Roads → Silk Road · Place on both sides of Great Wall → Pass Gate${veinTag}`;
    default:
      return BIOME_INFO[t.biome]?.role || null;
  }
}

function updatePreviewUi(preview, activeHex) {
  if (!started || sim.gameOver || sim.pendingRelicChoice) {
    ui.previewPill.classList.add('hidden');
    ui.touchConfirm.classList.add('hidden');
    return;
  }

  if (sim.swapMode) {
    const cost = sim.getTileSwapJadeCost();
    const first = sim.swapFirstKey ? sim.tiles.get(sim.swapFirstKey) : null;
    ui.previewPill.classList.remove('hidden', 'invalid');
    ui.touchConfirm.classList.add('hidden');
    ui.previewPill.textContent = first
      ? `⇄ Selected ${BIOME_INFO[first.biome].name} — click a 2nd built tile to swap (${cost} Jade · Esc cancel)`
      : `⇄ Swap Mode — click 1st built tile to reorder (${cost} Jade · Esc cancel)`;
    return;
  }

  if (activeHex) {
    const info = describeExistingHex(activeHex);
    if (info) {
      ui.previewPill.classList.remove('hidden', 'invalid');
      ui.previewPill.textContent = info;
      ui.touchConfirm.classList.add('hidden');
      return;
    }
  }

  if (!preview) {
    if (started && hasPlacementSelected() && scene.isMobile && !sim.pendingRelicChoice) {
      const selP = sim.draft[sim.selectedDraftIdx];
      ui.previewPill.classList.remove('hidden', 'invalid');
      ui.previewPill.textContent = sim.patchMode
        ? '❖ Drag on map to place Hole Patch · ✕ cancel'
        : `✋ Drag to position ${selP?.title || 'piece'} · Tap map to rotate · ✕ cancel`;
      ui.touchConfirm.classList.remove('hidden');
      ui.btnTouchStake.disabled = true;
      return;
    }
    ui.previewPill.classList.add('hidden');
    ui.touchConfirm.classList.add('hidden');
    return;
  }

  ui.previewPill.classList.remove('hidden');
  if (!preview.valid) {
    ui.previewPill.classList.add('invalid');
    ui.previewPill.textContent = preview.reason;
  } else {
    ui.previewPill.classList.remove('invalid');
    const effCost = preview.effectiveCost ?? preview.piece.stoneCost;
    const surchargeTxt = preview.surcharge > 0 ? ` · ${preview.zoneName} +${preview.surcharge}` : '';
    const costLabel = effCost === 0 ? 'Free' : `${effCost} Stone${surchargeTxt}`;
    if (preview.synergies.length > 0) {
      ui.previewPill.textContent = `✓ ${preview.synergies.join('  ·  ')}${preview.surcharge > 0 ? ` (${costLabel})` : ''}`;
    } else {
      ui.previewPill.textContent = `✓ Stake ${preview.piece.title} (${costLabel})`;
    }
  }

  if (touchPreviewHex) {
    ui.touchConfirm.classList.remove('hidden');
    ui.btnTouchStake.disabled = !preview.valid;
  } else {
    ui.touchConfirm.classList.add('hidden');
  }
}

function showRelicModal(relic) {
  ui.relicSealSlot.innerHTML = '';
  ui.relicSealSlot.appendChild(
    renderHankoSealCanvas(relic.kanji, {
      size: 58,
      color: relic.isAntiquity ? '#9e6814' : '#a8261e',
      inverted: true,
      seed: relic.kanji.charCodeAt(0) + 7,
    })
  );
  ui.relicEyebrow.textContent = relic.isAntiquity ? 'ANTIQUITY OF THE WORLD UNEARTHED' : 'BURIED RUIN EXCAVATED';
  ui.relicTitle.textContent = relic.name;
  ui.relicStory.textContent = relic.story;
  ui.relicChoices.innerHTML = '';

  for (const ch of relic.choices) {
    const btn = document.createElement('button');
    btn.className = 'relic-choice-btn';
    btn.innerHTML = `<div class="relic-choice-title">${ch.title}</div><div class="relic-choice-desc">${ch.desc}</div>`;
    btn.addEventListener('click', () => {
      audio.unlock();
      ui.relicOverlay.classList.add('hidden');
      sim.resolveRelicChoice(ch.id);
    });
    ui.relicChoices.appendChild(btn);
  }
  ui.relicOverlay.classList.remove('hidden');
}

function formatChronicleTime(secs) {
  const total = Math.max(0, Math.floor(secs || 0));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function clearVictoryTimer() {
  if (victoryRevealTimer) {
    clearTimeout(victoryRevealTimer);
    victoryRevealTimer = null;
  }
}

let activeVictoryKind = 'steles';

function startVictoryCelebration(kind = null) {
  activeVictoryKind = kind || sim.victoryKind || 'steles';
  clearVictoryTimer();
  ui.endOverlay.classList.add('hidden');
  if (ui.victoryRibbon) {
    const sealEl = ui.victoryRibbon.querySelector('.victory-ribbon-seal');
    const txtEl = ui.victoryRibbon.querySelector('.victory-ribbon-text');
    if (sealEl) sealEl.textContent = activeVictoryKind === 'celestial_city' ? '天' : '勝';
    if (txtEl) {
      txtEl.textContent = activeVictoryKind === 'celestial_city'
        ? 'THE CELESTIAL WALLED CITY STANDS COMPLETE · THE EMPIRE CELEBRATES'
        : 'ALL FOUR STELES DECIPHERED · THE FRONTIER CELEBRATES';
    }
    ui.victoryRibbon.classList.remove('hidden');
  }
  audio.playVictoryFanfare();
  music.onVictory();
  scene.frameSettlementForVictory(sim);
  scene.startVictoryFireworks(sim, (grand) => audio.playFireworkBurst(grand));
  victoryRevealTimer = setTimeout(() => {
    victoryRevealTimer = null;
    if (sim.victory && !sim.gameOver) {
      showEndModal(true, activeVictoryKind);
    }
  }, 6200);
}

function showEndModal(isVictory, kind = null) {
  const vKind = kind || activeVictoryKind || sim.victoryKind || 'steles';
  const isCelestial = isVictory && vKind === 'celestial_city';
  clearVictoryTimer();
  if (ui.victoryRibbon) ui.victoryRibbon.classList.add('hidden');
  ui.endOverlay.classList.toggle('victory-mode', isVictory);

  ui.endSealSlot.innerHTML = '';
  ui.endSealSlot.appendChild(
    renderHankoSealCanvas(isCelestial ? '天' : isVictory ? '勝' : '破', {
      size: 62,
      color: isVictory ? '#9e6814' : '#a8261e',
      inverted: true,
      seed: isCelestial ? 108 : isVictory ? 99 : 13,
    })
  );
  ui.endOverlay.classList.remove('hidden');

  if (isVictory) {
    scene.setFireworksAmbient(true);
    if (ui.endEyebrow) {
      ui.endEyebrow.textContent = isCelestial
        ? 'GRAND ARCHITECTURAL VICTORY · IMPERIAL CHRONICLE'
        : 'IMPERIAL CHRONICLE · FRONTIER SECURED';
      ui.endEyebrow.classList.remove('hidden');
    }
    if (isCelestial) {
      const sz = sim.celestialCityStatus?.interiorSize || 45;
      ui.endTitle.textContent = 'THE CELESTIAL WALLED CITY';
      ui.endStats.textContent = `Your unbroken Great Wall encloses ${sz} flawless hexes around an Imperial City — an eternal marvel of the realm.`;
    } else {
      ui.endTitle.textContent = 'ALL FOUR STELES DECIPHERED';
      ui.endStats.textContent = 'Lanterns rise across the frontier pass — your realm endures in the imperial chronicles.';
    }

    // Rich 6-plaque frontier metrics
    let builtHexes = 0;
    let greatWallHexes = 0;
    let imperialCities = 0;
    let hasTerraces = false;
    let hasSilkRoad = false;
    for (const [k, t] of sim.tiles.entries()) {
      if (!t.built || t.destroyed) continue;
      builtHexes++;
      const f = sim.features.get(k);
      if (f?.greatWall) greatWallHexes++;
      if (f?.cityCenter) imperialCities++;
      if (f?.imperialTerrace) hasTerraces = true;
      if (f?.silkRoad) hasSilkRoad = true;
    }

    if (ui.endMetrics) {
      const metrics = [
        [String(sim.waveNumber), 'Waves Withstood'],
        [sim.raidersDefeated.toLocaleString(), 'Horsemen Defeated'],
        [String(builtHexes), 'Claimed Hexes'],
        [sim.lancers.length > 0 ? `${sim.villagers.length} + ${sim.lancers.length}🐎` : String(sim.villagers.length), 'Citizens & Lancers'],
        [String(sim.collectedSeals.length), 'Relics Unearthed'],
        [formatChronicleTime(sim.time), 'Campaign Time'],
      ];
      ui.endMetrics.innerHTML = metrics
        .map(([val, lbl]) => `<div class="end-metric"><div class="end-metric-val">${val}</div><div class="end-metric-lbl">${lbl}</div></div>`)
        .join('');
      ui.endMetrics.classList.remove('hidden');
    }

    if (ui.endWonders) {
      const wonders = [];
      if (sim.celestialCityVictory || sim.celestialCityStatus?.complete) {
        wonders.push(`天城 Celestial Walled City (${sim.celestialCityStatus?.interiorSize || 45}+ hexes)`);
      }
      if (imperialCities > 0) wonders.push(`京城 Imperial ${imperialCities > 1 ? `Cities ×${imperialCities}` : 'City'}`);
      if (greatWallHexes > 0) wonders.push(`長城 The Great Wall (${greatWallHexes} hexes)`);
      if (hasTerraces) wonders.push('皇田 Imperial Terraces');
      if (hasSilkRoad) wonders.push('絲路 The Silk Road');
      if (sim.boats.length > 0) wonders.push(`⛵ Canal Fleet ×${sim.boats.length}`);
      if (wonders.length > 0) {
        ui.endWonders.innerHTML = wonders.map((w) => `<span class="end-wonder-tag">${w}</span>`).join('');
        ui.endWonders.classList.remove('hidden');
      } else {
        ui.endWonders.classList.add('hidden');
      }
    }

    if (ui.endSeals) {
      ui.endSeals.innerHTML = '';
      if (sim.collectedSeals.length > 0) {
        for (const seal of sim.collectedSeals) {
          const c = renderHankoSealCanvas(seal.kanji, {
            size: 32,
            color: seal.isAntiquity ? '#9e6814' : '#a8261e',
            inverted: true,
            seed: seal.kanji.charCodeAt(0) + 11,
          });
          c.title = seal.name;
          ui.endSeals.appendChild(c);
        }
        ui.endSeals.classList.remove('hidden');
      } else {
        ui.endSeals.classList.add('hidden');
      }
    }

    if (ui.btnWatchFireworks) ui.btnWatchFireworks.classList.remove('hidden');
    ui.btnEndless.classList.remove('hidden');
  } else {
    scene.stopVictoryFireworks();
    if (ui.endEyebrow) ui.endEyebrow.classList.add('hidden');
    if (ui.endMetrics) ui.endMetrics.classList.add('hidden');
    if (ui.endWonders) ui.endWonders.classList.add('hidden');
    if (ui.endSeals) ui.endSeals.classList.add('hidden');
    if (ui.btnWatchFireworks) ui.btnWatchFireworks.classList.add('hidden');
    ui.endTitle.textContent = 'THE PASS HAS FALLEN';
    ui.endStats.textContent = `Survived ${sim.waveNumber} waves · ${sim.raidersDefeated} wraiths defeated · ${sim.collectedSeals.length} relics unearthed · ${sim.steles.filter((s) => s.completed).length}/4 Steles.`;
    ui.btnEndless.classList.add('hidden');
  }
}

function startMode(mode) {
  audio.unlock();
  clearVictoryTimer();
  scene.stopVictoryFireworks();
  sim.reset({ mode });
  started = true;
  sim.paused = false;
  ui.titleOverlay.classList.add('hidden');
  ui.relicOverlay.classList.add('hidden');
  ui.endOverlay.classList.add('hidden');
  if (ui.victoryRibbon) ui.victoryRibbon.classList.add('hidden');
  scene.lastMapVersion = -1;
  scene.lastVeinSig = '';
  scene.centerCamera();
  renderDraftTray();
  renderSteleAndSealsStrip();
  audio.playStele();
  saveNow();
}

ui.btnBrand?.addEventListener('click', () => openTitleMenu());
ui.titleOverlay.addEventListener('click', (e) => {
  if (e.target === ui.titleOverlay && started && !sim.gameOver) {
    resumeSavedGame();
  }
});
ui.btnResume.addEventListener('click', () => resumeSavedGame());
ui.btnStartLong.addEventListener('click', () => startMode('long'));
ui.btnStartFast.addEventListener('click', () => startMode('fast'));
ui.btnZen.addEventListener('click', () => startMode('zen'));
ui.btnImportTitle.addEventListener('click', () => openIoModal());
ui.btnSaveIo.addEventListener('click', () => openIoModal());
ui.btnIoClose.addEventListener('click', () => closeIoModal());

ui.ioOverlay.addEventListener('click', (e) => {
  if (e.target === ui.ioOverlay) closeIoModal();
});

ui.btnExportFile.addEventListener('click', () => {
  try {
    const payload = buildSavePayload();
    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const modeTag = sim.mode || 'long';
    const filename = `guan-${modeTag}-w${sim.waveNumber}-${sim.tiles.size}hex.guan.json`;
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setIoStatus(`Downloaded ${filename}`);
    audio.playSelect();
  } catch (err) {
    setIoStatus(`Export failed: ${err.message}`, true);
  }
});

ui.btnCopySave.addEventListener('click', async () => {
  try {
    const code = encodeSaveCode(buildSavePayload());
    ui.ioTextarea.value = code;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(code);
      setIoStatus(`Copied save code (${code.length.toLocaleString()} chars) to clipboard!`);
    } else {
      ui.ioTextarea.select();
      setIoStatus('Save code placed in box — press Ctrl/Cmd+C to copy.');
    }
    audio.playSelect();
  } catch (err) {
    setIoStatus(`Copy failed: ${err.message}`, true);
  }
});

ui.btnImportFile.addEventListener('click', () => {
  ui.ioFileInput.value = '';
  ui.ioFileInput.click();
});

ui.ioFileInput.addEventListener('change', async () => {
  const file = ui.ioFileInput.files && ui.ioFileInput.files[0];
  if (!file) return;
  try {
    const text = await file.text();
    applyImportedPlaythrough(text);
  } catch (err) {
    setIoStatus(`Import failed: ${err.message}`, true);
    audio.playError();
  }
});

ui.btnImportText.addEventListener('click', () => {
  try {
    applyImportedPlaythrough(ui.ioTextarea.value);
  } catch (err) {
    setIoStatus(`Import failed: ${err.message}`, true);
    audio.playError();
  }
});

ui.btnRestart.addEventListener('click', () => startMode(sim.mode));

if (ui.btnOpenChronicle) {
  ui.btnOpenChronicle.addEventListener('click', () => {
    audio.unlock();
    audio.playSelect();
    showEndModal(true);
  });
}

if (ui.btnWatchFireworks) {
  ui.btnWatchFireworks.addEventListener('click', () => {
    audio.unlock();
    audio.playSelect();
    ui.endOverlay.classList.add('hidden');
    if (ui.victoryRibbon) ui.victoryRibbon.classList.remove('hidden');
    scene.setFireworksAmbient(false);
    if (!scene.fireworks.active) {
      scene.startVictoryFireworks(sim, (grand) => audio.playFireworkBurst(grand));
    }
  });
}

ui.btnEndless.addEventListener('click', () => {
  clearVictoryTimer();
  scene.stopVictoryFireworks();
  sim.endless = true;
  sim.paused = false;
  if (ui.victoryRibbon) ui.victoryRibbon.classList.add('hidden');
  ui.endOverlay.classList.add('hidden');
  saveNow();
});

ui.btnCenter.addEventListener('click', () => {
  scene.centerCamera();
});

ui.btnPause.addEventListener('click', () => {
  if (sim.pendingRelicChoice) return;
  sim.paused = !sim.paused;
});

ui.btnSpeed.addEventListener('click', () => {
  sim.speed = sim.speed === 1 ? 2 : 1;
});

ui.btnHelp.addEventListener('click', () => {
  ui.legendCard.classList.toggle('hidden');
  ui.btnHelp.classList.toggle('active', !ui.legendCard.classList.contains('hidden'));
});

function toggleMuteAll() {
  audio.unlock();
  const anyOn = (music.isEnabled() && !music.muted) || (!audio.muted && audio.getVolume() > 0.001);
  if (anyOn) {
    audio.setMuted(true);
    music.setMuted(true);
  } else {
    audio.setMuted(false);
    music.setMuted(false);
    if (!music.enabled) music.setEnabled(true);
    if (music.getVolume() <= 0.01) music.setVolume(0.78);
    if (audio.getVolume() <= 0.01) audio.setVolume(0.55);
  }
  syncAudioControlsUi();
}

ui.btnMute.addEventListener('click', (e) => {
  e.stopPropagation();
  audio.unlock();
  if (ui.audioPopover) {
    const open = ui.audioPopover.classList.toggle('hidden');
    ui.btnMute.classList.toggle('active', !open);
    syncAudioControlsUi();
  } else {
    toggleMuteAll();
  }
});

if (ui.btnMuteAll) {
  ui.btnMuteAll.addEventListener('click', () => toggleMuteAll());
}

if (ui.btnMusic) {
  ui.btnMusic.addEventListener('click', () => {
    audio.unlock();
    if (music.muted) {
      music.setMuted(false);
      music.setEnabled(true);
    } else {
      music.toggleEnabled();
    }
    syncAudioControlsUi();
  });
}

if (ui.btnSfx) {
  ui.btnSfx.addEventListener('click', () => {
    audio.unlock();
    audio.toggleMute();
    syncAudioControlsUi();
  });
}

if (ui.volMusic) {
  ui.volMusic.addEventListener('input', () => {
    audio.unlock();
    music.setMuted(false);
    music.setVolume(Number(ui.volMusic.value) / 100);
    syncAudioControlsUi();
  });
}

if (ui.volSfx) {
  ui.volSfx.addEventListener('input', () => {
    audio.unlock();
    audio.setVolume(Number(ui.volSfx.value) / 100);
    syncAudioControlsUi();
  });
  ui.volSfx.addEventListener('change', () => {
    audio.playSelect();
  });
}

function setLedgerOpen(open) {
  if (!ui.ledgerPopover) return;
  ui.ledgerPopover.classList.toggle('hidden', !open);
  if (ui.pillGrain) ui.pillGrain.classList.toggle('inspecting', open);
  if (ui.pillStone) ui.pillStone.classList.toggle('inspecting', open);
  if (open) {
    if (ui.audioPopover) {
      ui.audioPopover.classList.add('hidden');
      ui.btnMute.classList.remove('active');
    }
    updateHud();
  }
}

for (const pill of [ui.pillGrain, ui.pillStone]) {
  if (!pill) continue;
  pill.addEventListener('click', (e) => {
    e.stopPropagation();
    audio.unlock();
    const isClosed = ui.ledgerPopover && ui.ledgerPopover.classList.contains('hidden');
    setLedgerOpen(Boolean(isClosed));
  });
}

if (ui.btnLedgerClose) {
  ui.btnLedgerClose.addEventListener('click', () => setLedgerOpen(false));
}

document.addEventListener('pointerdown', (e) => {
  if (ui.audioPopover && !ui.audioPopover.classList.contains('hidden')) {
    if (!ui.audioPopover.contains(e.target) && e.target !== ui.btnMute) {
      ui.audioPopover.classList.add('hidden');
      ui.btnMute.classList.remove('active');
    }
  }
  if (ui.ledgerPopover && !ui.ledgerPopover.classList.contains('hidden')) {
    if (
      !ui.ledgerPopover.contains(e.target) &&
      !ui.pillGrain?.contains(e.target) &&
      !ui.pillStone?.contains(e.target)
    ) {
      setLedgerOpen(false);
    }
  }
});

function setTrayExpanded(expanded) {
  if (!ui.draftTray) return;
  ui.draftTray.classList.toggle('expanded', Boolean(expanded));
}

if (ui.btnTrayExpand) {
  ui.btnTrayExpand.addEventListener('click', () => {
    audio.unlock();
    audio.playSelect();
    setTrayExpanded(true);
  });
}

if (ui.btnTrayCollapse) {
  ui.btnTrayCollapse.addEventListener('click', () => {
    audio.unlock();
    audio.playSelect();
    setTrayExpanded(false);
  });
}

if (ui.btnRotateMobile) {
  ui.btnRotateMobile.addEventListener('click', () => {
    audio.unlock();
    sim.rotateSelectedPiece(1);
    updateHud();
  });
}

ui.btnRotate.addEventListener('click', () => {
  audio.unlock();
  sim.rotateSelectedPiece(1);
  updateHud();
});

ui.btnReroll.addEventListener('click', () => {
  audio.unlock();
  const res = sim.rerollDraft();
  if (!res.ok) audio.playError();
  updateHud();
});

const handleRecruitCitizen = () => {
  audio.unlock();
  const res = sim.recruitVillager();
  if (!res.ok) audio.playError();
  else {
    audio.playSelect();
    saveNow();
  }
  updateHud();
};

if (ui.btnRecruit) {
  ui.btnRecruit.addEventListener('click', handleRecruitCitizen);
}
if (ui.pillPop) {
  ui.pillPop.addEventListener('click', handleRecruitCitizen);
}

ui.btnJadeRite.addEventListener('click', () => {
  audio.unlock();
  const res = sim.invokeJadeRite();
  if (!res.ok) audio.playError();
  else setTrayExpanded(false);
  updateHud();
});

if (ui.btnSwapTiles) {
  ui.btnSwapTiles.addEventListener('click', () => {
    audio.unlock();
    const ok = sim.toggleSwapMode();
    if (!ok && !sim.swapMode) audio.playError();
    else {
      audio.playSelect();
      if (sim.swapMode) setTrayExpanded(false);
    }
    renderDraftTray();
    updateHud();
  });
}

if (ui.btnCelestialForge) {
  ui.btnCelestialForge.addEventListener('click', () => {
    audio.unlock();
    const res = sim.invokeCelestialForge();
    if (!res.ok) audio.playError();
    else {
      setTrayExpanded(false);
      saveNow();
    }
    updateHud();
  });
}

ui.btnSummonLancer.addEventListener('click', () => {
  audio.unlock();
  const res = sim.summonJadeLancer();
  if (!res.ok) audio.playError();
  else saveNow();
  updateHud();
});

if (ui.btnDismissLancer) {
  ui.btnDismissLancer.addEventListener('click', () => {
    audio.unlock();
    if (sim.dismissJadeLancer()) {
      audio.playSelect();
      saveNow();
      updateHud();
    }
  });
}

ui.btnLancerBanner.addEventListener('click', () => {
  audio.unlock();
  if (sim.lancerBanner && !sim.lancerBannerMode) {
    // Clicking when pennant is active lets you move it (or right-click to clear)
    sim.toggleLancerBannerMode(true);
  } else {
    sim.toggleLancerBannerMode();
  }
  if (sim.lancerBannerMode) setTrayExpanded(false);
  renderDraftTray();
  updateHud();
});
ui.btnLancerBanner.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  audio.unlock();
  sim.clearLancerBanner();
  renderDraftTray();
  updateHud();
});

ui.btnPatchHole.addEventListener('click', () => {
  audio.unlock();
  sim.togglePatchMode();
  if (sim.patchMode) setTrayExpanded(false);
  renderDraftTray();
  updateHud();
});

ui.btnRally.addEventListener('click', () => {
  audio.unlock();
  sim.toggleRallyHorn();
  updateHud();
});

ui.btnTouchStake.addEventListener('click', () => {
  audio.unlock();
  if (!touchPreviewHex) return;
  const res = sim.placeSelectedPiece(touchPreviewHex.q, touchPreviewHex.r);
  if (res.ok) touchPreviewHex = null;
  else audio.playError();
  updateHud();
});

ui.btnTouchRotate.addEventListener('click', () => {
  audio.unlock();
  sim.rotateSelectedPiece(1);
  updateHud();
});

ui.btnTouchCancel.addEventListener('click', () => {
  touchPreviewHex = null;
  isDraggingPiece = false;
  if (sim.patchMode) sim.togglePatchMode(false);
  if (sim.selectedDraftIdx >= 0) sim.selectDraft(-1);
  renderDraftTray();
  updateHud();
});

document.querySelectorAll('.step-btn').forEach((btn) => {
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    audio.unlock();
    sim.adjustRoleQuota(btn.dataset.role, Number(btn.dataset.delta));
    updateHud();
  });
});

document.querySelectorAll('.role-card').forEach((card) => {
  card.addEventListener('click', () => {
    audio.unlock();
    sim.adjustRoleQuota(card.dataset.role, 1);
    updateHud();
  });
  card.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    audio.unlock();
    sim.adjustRoleQuota(card.dataset.role, -1);
    updateHud();
  });
});

// Global drag-from-piece-card handler: tap card to select/rotate, or press & drag straight onto the map!
window.addEventListener('pointermove', (e) => {
  if (!cardDragState || e.pointerId !== cardDragState.pointerId) return;
  const dist = Math.hypot(e.clientX - cardDragState.startX, e.clientY - cardDragState.startY);
  if (!cardDragState.startedDrag && dist > 10) {
    cardDragState.startedDrag = true;
    sim.selectDraft(cardDragState.idx);
    setTrayExpanded(false);
    isDraggingPiece = true;
    renderDraftTray();
    updateHud();
  }
  if (cardDragState.startedDrag) {
    const isTouch = cardDragState.pointerType === 'touch';
    const liftY = isTouch ? TOUCH_DRAG_LIFT_PX : 0;
    const h = scene.screenToHex(e.clientX, e.clientY - liftY);
    if (h) {
      if (isTouch) touchPreviewHex = h;
      else hoverHex = h;
    }
  }
});

window.addEventListener('pointerup', (e) => {
  if (!cardDragState || e.pointerId !== cardDragState.pointerId) return;
  const st = cardDragState;
  cardDragState = null;

  if (st.startedDrag) {
    isDraggingPiece = false;
    const isTouch = st.pointerType === 'touch';
    const trayRect = ui.draftTray ? ui.draftTray.getBoundingClientRect() : null;
    const droppedOnTray = Boolean(
      trayRect &&
      e.clientX >= trayRect.left - 4 &&
      e.clientX <= trayRect.right + 4 &&
      e.clientY >= trayRect.top - 4 &&
      e.clientY <= trayRect.bottom + 4
    );
    if (droppedOnTray) {
      touchPreviewHex = null;
      sim.selectDraft(-1);
      renderDraftTray();
    } else if (isTouch) {
      if (touchPreviewHex) audio.playSelect();
    } else if (hoverHex) {
      // Desktop mouse drag-and-drop: stake immediately if valid, otherwise keep selected for hover/rotate!
      const prev = sim.previewPiece(hoverHex.q, hoverHex.r);
      if (prev && prev.valid) {
        const res = sim.placeSelectedPiece(hoverHex.q, hoverHex.r);
        if (res.ok) hoverHex = null;
      } else {
        audio.playSelect();
      }
    }
    updateHud();
  } else {
    // Clean tap on piece card: select it (or rotate 60° if already selected!)
    if (sim.selectedDraftIdx === st.idx) {
      sim.rotateSelectedPiece(1);
    } else {
      sim.selectDraft(st.idx);
    }
    renderDraftTray();
    updateHud();
  }
});

window.addEventListener('pointercancel', (e) => {
  if (cardDragState && e.pointerId === cardDragState.pointerId) {
    cardDragState = null;
    isDraggingPiece = false;
  }
});

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

canvas.addEventListener('pointerdown', (e) => {
  audio.unlock();
  // Tapping the open scroll automatically collapses the expanded mobile action sheet
  if (ui.draftTray && ui.draftTray.classList.contains('expanded')) {
    setTrayExpanded(false);
  }
  canvas.setPointerCapture(e.pointerId);
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });

  if (activePointers.size === 2) {
    const [p1, p2] = [...activePointers.values()];
    lastPinchDist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    lastPinchMid = { x: (p1.x + p2.x) * 0.5, y: (p1.y + p2.y) * 0.5 };
    isDraggingPiece = false;
    isDragging = false;
    dragMoved = true;
    return;
  }

  // On touch, when a piece (or Hole Patch) is selected:
  // - If preview is already placed, a quick tap rotates 60° in place; dragging > 7px glides it smoothly!
  // - If no preview is placed yet, first touch immediately places it above your finger!
  if (
    e.pointerType === 'touch' &&
    started &&
    !sim.pendingRelicChoice &&
    !sim.lancerBannerMode &&
    !sim.swapMode &&
    hasPlacementSelected()
  ) {
    isDraggingPiece = true;
    isDragging = false;
    dragMoved = false;
    hadPreviewOnDown = Boolean(touchPreviewHex);
    if (!hadPreviewOnDown) {
      const h = scene.screenToHex(e.clientX, e.clientY - TOUCH_DRAG_LIFT_PX);
      if (h) touchPreviewHex = h;
    }
    lastPtrX = e.clientX;
    lastPtrY = e.clientY;
    return;
  }

  isDraggingPiece = false;
  isDragging = true;
  dragMoved = false;
  dragButton = e.button;
  lastPtrX = e.clientX;
  lastPtrY = e.clientY;
});

canvas.addEventListener('pointermove', (e) => {
  if (activePointers.has(e.pointerId)) {
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });
  }

  if (activePointers.size === 2) {
    const [p1, p2] = [...activePointers.values()];
    const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const mid = { x: (p1.x + p2.x) * 0.5, y: (p1.y + p2.y) * 0.5 };
    if (lastPinchDist && dist > 10) scene.zoomBy(lastPinchDist / dist);
    if (lastPinchMid) scene.panByScreenDelta(mid.x - lastPinchMid.x, mid.y - lastPinchMid.y);
    lastPinchDist = dist;
    lastPinchMid = mid;
    dragMoved = true;
    return;
  }

  if (isDraggingPiece) {
    if (!dragMoved && Math.hypot(e.clientX - lastPtrX, e.clientY - lastPtrY) > 7) {
      dragMoved = true;
    }
    if (dragMoved || !hadPreviewOnDown) {
      const h = scene.screenToHex(e.clientX, e.clientY - TOUCH_DRAG_LIFT_PX);
      if (h) touchPreviewHex = h;
    }
    return;
  }

  if (isDragging) {
    const dx = e.clientX - lastPtrX;
    const dy = e.clientY - lastPtrY;
    if (Math.hypot(dx, dy) > 5 || dragMoved) {
      dragMoved = true;
      scene.panByScreenDelta(dx, dy);
    }
    lastPtrX = e.clientX;
    lastPtrY = e.clientY;
  }

  if (e.pointerType !== 'touch') {
    hoverHex = scene.screenToHex(e.clientX, e.clientY);
    scene.hoverWorld = scene.screenToWorld(e.clientX, e.clientY);
  }
});

canvas.addEventListener('pointerup', (e) => {
  activePointers.delete(e.pointerId);
  if (activePointers.size < 2) {
    lastPinchDist = null;
    lastPinchMid = null;
  }
  if (isDraggingPiece) {
    if (activePointers.size === 0) isDraggingPiece = false;
    if (!dragMoved && hadPreviewOnDown && sim.selectedDraftIdx >= 0 && !sim.patchMode) {
      // Quick tap on map while a piece is positioned -> rotate 60° right in place!
      sim.rotateSelectedPiece(1);
    } else if (touchPreviewHex) {
      audio.playSelect();
    }
    hadPreviewOnDown = false;
    updateHud();
    return;
  }
  if (!isDragging) return;
  if (activePointers.size === 0) isDragging = false;

  if (!dragMoved && started && !sim.pendingRelicChoice) {
    // Lancer Rally Pennant placement mode: click anywhere on scroll or outer steppe!
    if (sim.lancerBannerMode && dragButton === 0) {
      const wp = scene.screenToWorld(e.clientX, e.clientY);
      sim.setLancerBanner(wp.wx, wp.wz);
      audio.playSelect();
      renderDraftTray();
      scheduleSave();
      updateHud();
      return;
    }
    if (sim.lancerBannerMode && dragButton === 2) {
      sim.clearLancerBanner();
      renderDraftTray();
      updateHud();
      return;
    }
    // Jade Tile Swap mode: click 1st built tile, then 2nd built tile to exchange biomes!
    if (sim.swapMode) {
      if (dragButton === 2) {
        sim.toggleSwapMode(false);
        renderDraftTray();
        updateHud();
        return;
      }
      const hex = scene.screenToHex(e.clientX, e.clientY);
      if (hex) {
        const res = sim.handleSwapClick(hex.q, hex.r);
        if (res.ok) {
          if (res.step === 2) {
            audio.playStele();
            saveNow();
          } else {
            audio.playSelect();
          }
          renderDraftTray();
        } else {
          audio.playError();
        }
        updateHud();
      }
      return;
    }
    if (e.pointerType === 'touch') {
      const h = scene.screenToHex(e.clientX, e.clientY);
      if (!h) return;
      if (sim.interactExistingTileAt(h.q, h.r)) {
        touchPreviewHex = null;
        audio.playSelect();
        updateHud();
      }
    } else if (dragButton === 2) {
      if (sim.selectedDraftIdx >= 0) sim.rotateSelectedPiece(1);
    } else if (dragButton === 0) {
      const h = scene.screenToHex(e.clientX, e.clientY);
      if (h) {
        if (sim.interactExistingTileAt(h.q, h.r)) {
          audio.playSelect();
          updateHud();
          return;
        }
        if (hasPlacementSelected()) {
          const res = sim.placeSelectedPiece(h.q, h.r);
          if (res.ok) {
            hoverHex = null;
            touchPreviewHex = null;
          } else {
            audio.playError();
          }
          updateHud();
        }
      }
    }
  }
});

canvas.addEventListener('pointercancel', (e) => {
  activePointers.delete(e.pointerId);
  isDragging = false;
  isDraggingPiece = false;
  lastPinchDist = null;
  lastPinchMid = null;
});

canvas.addEventListener('pointerleave', () => {
  hoverHex = null;
  scene.hoverWorld = null;
});

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const factor = e.deltaY > 0 ? 1.09 : 0.92;
  scene.zoomBy(factor);
}, { passive: false });

window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (isIoModalOpen()) {
    if (k === 'escape') closeIoModal();
    return;
  }
  if (isTitleModalOpen()) {
    if (k === 'escape' && started && !sim.gameOver) {
      resumeSavedGame();
    } else if (!started && (k === 'enter' || k === ' ')) {
      if (hasSavedGame) ui.btnResume.click();
      else ui.btnStartLong.click();
    }
    return;
  }
  keysHeld.add(k);

  if (!started) {
    if (k === 'enter' || k === ' ') {
      if (hasSavedGame) ui.btnResume.click();
      else ui.btnStartLong.click();
    }
    return;
  }
  if (sim.pendingRelicChoice) return;

  if (e.metaKey || e.ctrlKey || e.altKey) return;

  if (k === 'r') {
    if (!e.repeat && sim.selectedDraftIdx >= 0) {
      audio.unlock();
      sim.rotateSelectedPiece(1);
      updateHud();
    }
  } else if (k === '1' || k === '2' || k === '3') {
    if (e.repeat) return;
    audio.unlock();
    const idx = Number(k) - 1;
    // Pressing the already-selected number key puts the piece back down; otherwise selects it!
    if (sim.selectedDraftIdx === idx && !sim.patchMode && !sim.swapMode && !sim.lancerBannerMode) {
      sim.selectDraft(-1);
      touchPreviewHex = null;
    } else {
      sim.selectDraft(idx);
    }
    renderDraftTray();
    updateHud();
  } else if (k === ' ') {
    e.preventDefault();
    sim.paused = !sim.paused;
    updateHud();
  } else if (k === 'g') {
    if (!sim.zenMode) {
      audio.unlock();
      sim.toggleRallyHorn();
      updateHud();
    }
  } else if (k === 'c') {
    scene.centerCamera();
  } else if (k === 'm') {
    toggleMuteAll();
  } else if (k === '?') {
    ui.btnHelp.click();
  } else if (k === 'escape') {
    if (ui.audioPopover && !ui.audioPopover.classList.contains('hidden')) {
      ui.audioPopover.classList.add('hidden');
      ui.btnMute.classList.remove('active');
    }
    if (ui.ledgerPopover && !ui.ledgerPopover.classList.contains('hidden')) {
      setLedgerOpen(false);
    }
    touchPreviewHex = null;
    isDraggingPiece = false;
    if (sim.selectedDraftIdx >= 0) {
      sim.selectDraft(-1);
      renderDraftTray();
    }
    if (sim.patchMode) {
      sim.togglePatchMode(false);
      renderDraftTray();
    }
    if (sim.lancerBannerMode) {
      sim.toggleLancerBannerMode(false);
      renderDraftTray();
    }
    if (sim.swapMode) {
      sim.toggleSwapMode(false);
      renderDraftTray();
    }
    updateHud();
  }
});

window.addEventListener('keyup', (e) => {
  keysHeld.delete(e.key.toLowerCase());
});

window.addEventListener('resize', () => scene.resize());

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

renderDraftTray();
renderSteleAndSealsStrip();
updateHud();
loadSavedGameOnBoot();

let lastTime = performance.now();
let lastRenderAt = 0;
let hudAccum = 0;
function frame(now) {
  requestAnimationFrame(frame);

  // Adaptive frame pacing: prevents 120Hz ProMotion & mobile thermal throttling while preserving silky pan/fireworks!
  const interacting = isDragging || isDraggingPiece || Boolean(cardDragState) || activePointers.size > 0 || keysHeld.size > 0;
  const celebrating = Boolean(scene.fireworks && scene.fireworks.active);
  let targetMs;
  if (scene.isMobile) {
    targetMs = (sim.paused && !celebrating && !interacting)
      ? 80   // ~12 fps when idle/paused on mobile
      : (interacting || celebrating)
        ? 22 // ~45 fps during touch pan/zoom or fireworks
        : 33; // ~30 fps steady gameplay (massive battery & heat savings!)
  } else {
    targetMs = (sim.paused && !celebrating && !interacting)
      ? 50   // ~20 fps when paused on desktop
      : 15.5; // cap at 60 fps even on 120Hz displays
  }

  if (now - lastRenderAt < targetMs) return;
  const rawDt = Math.max(0, (now - lastTime) / 1000);
  lastTime = now;
  lastRenderAt = now;
  const dt = Math.min(0.08, rawDt);

  let panX = 0;
  let panY = 0;
  if (keysHeld.has('d') || keysHeld.has('arrowright')) panX += 1;
  if (keysHeld.has('a') || keysHeld.has('arrowleft')) panX -= 1;
  if (keysHeld.has('s') || keysHeld.has('arrowdown')) panY += 1;
  if (keysHeld.has('w') || keysHeld.has('arrowup')) panY -= 1;
  scene.panByKeys(panX, panY, dt);

  // Step simulation in <=0.05s substeps so 30fps mobile runs at exact 1:1 speed with 60fps desktop!
  if (dt > 0.05) {
    sim.step(dt * 0.5);
    sim.step(dt * 0.5);
  } else {
    sim.step(dt);
  }

  if (started && !sim.paused && !sim.gameOver) {
    autoSaveAccum += dt;
    if (autoSaveAccum >= 4.0) {
      autoSaveAccum = 0;
      saveNow();
    }
  }

  const activeHex = touchPreviewHex || (!isDragging ? hoverHex : null);
  const hoveringOccupied = activeHex
    ? sim.tiles.has(hexKey(activeHex.q, activeHex.r)) ||
      sim.steleKeys.has(hexKey(activeHex.q, activeHex.r)) ||
      sim.relics.some((r) => r.discovered && r.key === hexKey(activeHex.q, activeHex.r))
    : false;
  const preview = started && activeHex && !hoveringOccupied && !sim.pendingRelicChoice && !sim.lancerBannerMode && !sim.swapMode
    ? sim.previewPiece(activeHex.q, activeHex.r)
    : null;

  scene.render(sim, preview, dt);
  updatePreviewUi(preview, activeHex);

  // Throttle heavy DOM HUD updates to ~6 Hz (immediate updates already run on user clicks/events)
  hudAccum += dt;
  if (hudAccum >= 0.16) {
    hudAccum = 0;
    updateHud();
  }
}

requestAnimationFrame(frame);
