/**
 * GUĀN — Main Controller: Wires GuanSim, Washi GuanScene, Hanko Seals,
 * Relic Choice Modals, Hidden Veins, Play-Area Rotation & Desktop/Mobile Controls.
 */

import { BIOME, BIOME_INFO, getPieceCellsAt, hexToWorld, hexKey, getDepthZone } from './hex.js';
import { GuanSim, ROLES } from './sim.js';
import { GuanScene } from './scene.js';
import { GuanAudio } from './audio.js';
import { renderHankoSealCanvas } from './washi.js';

const canvas = document.getElementById('gl-canvas');
const calloutLayer = document.getElementById('callout-layer');

const ui = {
  brandSealSlot: document.getElementById('brand-seal-slot'),
  modalSealSlot: document.getElementById('modal-seal-slot'),
  relicSealSlot: document.getElementById('relic-seal-slot'),
  endSealSlot: document.getElementById('end-seal-slot'),
  waveBox: document.getElementById('wave-box'),
  waveLabel: document.getElementById('wave-label'),
  waveFill: document.getElementById('wave-fill'),
  steleStrip: document.getElementById('stele-strip'),
  resGrain: document.getElementById('res-grain'),
  resGrainNext: document.getElementById('res-grain-next'),
  resStone: document.getElementById('res-stone'),
  pillJade: document.getElementById('pill-jade'),
  resJade: document.getElementById('res-jade'),
  pillCinnabar: document.getElementById('pill-cinnabar'),
  resCinnabar: document.getElementById('res-cinnabar'),
  resPop: document.getElementById('res-pop'),
  resPopCap: document.getElementById('res-popcap'),
  resTowers: document.getElementById('res-towers'),
  raidBanner: document.getElementById('raid-banner'),
  raidBannerText: document.getElementById('raid-banner-text'),
  draftCards: document.getElementById('draft-cards'),
  rerollCost: document.getElementById('reroll-cost'),
  btnJadeRite: document.getElementById('btn-jade-rite'),
  previewPill: document.getElementById('preview-pill'),
  touchConfirm: document.getElementById('touch-confirm'),
  btnTouchStake: document.getElementById('btn-touch-stake'),
  btnTouchRotate: document.getElementById('btn-touch-rotate'),
  btnTouchCancel: document.getElementById('btn-touch-cancel'),
  legendCard: document.getElementById('legend-card'),
  btnCamLeft: document.getElementById('btn-cam-left'),
  btnCamRight: document.getElementById('btn-cam-right'),
  btnPause: document.getElementById('btn-pause'),
  btnSpeed: document.getElementById('btn-speed'),
  btnCenter: document.getElementById('btn-center'),
  btnHelp: document.getElementById('btn-help'),
  btnMute: document.getElementById('btn-mute'),
  btnRotate: document.getElementById('btn-rotate'),
  btnReroll: document.getElementById('btn-reroll'),
  btnRally: document.getElementById('btn-rally'),
  rallyText: document.getElementById('rally-text'),
  titleOverlay: document.getElementById('title-overlay'),
  btnStartLong: document.getElementById('btn-start-long'),
  btnStartFast: document.getElementById('btn-start-fast'),
  btnZen: document.getElementById('btn-zen'),
  relicOverlay: document.getElementById('relic-overlay'),
  relicEyebrow: document.getElementById('relic-eyebrow'),
  relicTitle: document.getElementById('relic-title'),
  relicStory: document.getElementById('relic-story'),
  relicChoices: document.getElementById('relic-choices'),
  endOverlay: document.getElementById('end-overlay'),
  endTitle: document.getElementById('end-title'),
  endStats: document.getElementById('end-stats'),
  btnEndless: document.getElementById('btn-endless'),
  btnRestart: document.getElementById('btn-restart'),
};

// Stamp real hand-carved tsuba vermilion hanko seals into the HUD & splash!
ui.brandSealSlot.appendChild(renderHankoSealCanvas('關', { size: 28, seed: 12 }));
ui.modalSealSlot.appendChild(renderHankoSealCanvas('關', { size: 58, seed: 24 }));

const audio = new GuanAudio();
const scene = new GuanScene(canvas, calloutLayer);

const sim = new GuanSim({
  onEvent(type, payload) {
    switch (type) {
      case 'rotate':
        audio.playRotate();
        renderDraftTray();
        break;
      case 'select':
        audio.playSelect();
        renderDraftTray();
        break;
      case 'reroll':
        audio.playRotate();
        renderDraftTray();
        break;
      case 'place':
        audio.playPlace(payload.synergies?.length > 0);
        renderDraftTray();
        break;
      case 'tile_built':
        audio.playTileBuilt();
        break;
      case 'arrow_fire':
        audio.playArrow();
        break;
      case 'raids_unlocked':
      case 'raid_warning':
      case 'wave_start':
      case 'rally_on':
        audio.playHorn();
        break;
      case 'wave_cleared':
        audio.playWaveCleared();
        break;
      case 'stele_connected':
      case 'stele_completed':
        audio.playStele();
        renderDraftTray();
        break;
      case 'relic_event':
        audio.playStele();
        showRelicModal(payload.relic);
        break;
      case 'relic_resolved':
        audio.playWaveCleared();
        renderDraftTray();
        renderSteleAndSealsStrip();
        break;
      case 'victory':
        audio.playStele();
        showEndModal(true);
        break;
      case 'game_over':
        showEndModal(false);
        break;
    }
  },
});

sim.paused = true;
let started = false;

let hoverHex = null;
let touchPreviewHex = null;
const activePointers = new Map();
let isDragging = false;
let dragMoved = false;
let dragButton = 0;
let lastPtrX = 0;
let lastPtrY = 0;
let lastPinchDist = null;
let lastPinchAngle = null;
const keysHeld = new Set();

function drawMiniPiece(canvasEl, piece, yaw = scene.camYawGoal) {
  const ctx = canvasEl.getContext('2d');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = 60;
  const h = 52;
  canvasEl.width = w * dpr;
  canvasEl.height = h * dpr;
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, w, h);

  const sinY = Math.sin(yaw);
  const cosY = Math.cos(yaw);

  const cells = getPieceCellsAt(piece, 0, 0);
  const pts = cells.map((c) => {
    const wp = hexToWorld(c.q, c.r, 1);
    return {
      x: wp.x * sinY - wp.z * cosY,
      y: wp.x * cosY + wp.z * sinY,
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
  const spanY = Math.max(2.2, maxY - minY + 2.2);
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
      const dx = Math.cos(a);
      const dz = Math.sin(a);
      const vx = sx + (dx * sinY - dz * cosY) * r;
      const vy = sy + (dx * cosY + dz * sinY) * r;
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
      + (idx === sim.selectedDraftIdx ? ' selected' : '')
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
        ${piece.stoneCost === 0 ? 'FREE' : `<span class="dot stone"></span>${piece.stoneCost} Stone`}
      </div>
    `;

    card.appendChild(mini);
    card.appendChild(meta);
    card.addEventListener('click', () => {
      audio.unlock();
      if (sim.selectedDraftIdx === idx) {
        sim.rotateSelectedPiece(1);
      } else {
        sim.selectDraft(idx);
      }
    });
    ui.draftCards.appendChild(card);
  });

  const selPiece = sim.draft[sim.selectedDraftIdx];
  if (selPiece) {
    ui.btnRotate.textContent = `↻ 60° (${selPiece.rotation + 1}/6)`;
  }

  const anyAffordable = sim.draft.some((p) => p.stoneCost <= sim.stone);
  ui.rerollCost.innerHTML = anyAffordable
    ? '<span class="dot grain"></span>2 Grain'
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
}

let lastSteleSig = '';

function updateHud() {
  ui.resGrain.textContent = sim.grain;
  ui.resGrainNext.textContent = `/${sim.getSpawnGrainCost()}`;
  ui.resStone.textContent = sim.stone;
  ui.resPop.textContent = sim.villagers.length;
  ui.resPopCap.textContent = `/${sim.getPopCap()}`;

  const showJade = sim.veinSight >= 1 || sim.jade > 0;
  ui.pillJade.classList.toggle('hidden', !showJade);
  ui.resJade.textContent = sim.jade;
  ui.btnJadeRite.classList.toggle('hidden', !showJade);
  ui.btnJadeRite.disabled = sim.jade < 3;

  const showCinn = sim.veinSight >= 2 || sim.cinnabar > 0;
  ui.pillCinnabar.classList.toggle('hidden', !showCinn);
  ui.resCinnabar.textContent = sim.cinnabar;

  const tw = sim.getWatchtowerStats();
  ui.resTowers.textContent = `${tw.manned}/${tw.totalSlots}`;

  // Top Status Bar
  const depthInfo = getDepthZone(sim.maxTileHexDist, 0);
  if (sim.zenMode) {
    const rich = sim.getRichness();
    ui.waveBox.className = 'wave-box peaceful';
    ui.waveLabel.textContent = `ZEN · ${depthInfo.name.toUpperCase()} · RICHNESS ${rich}`;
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
    ui.raidBannerText.textContent = `SPECTRAL HORDE RAIDING (${sim.raiders.length} RIDERS)`;
  } else {
    const secs = Math.max(0, Math.ceil(sim.waveTimer));
    const pct = Math.min(100, Math.max(0, (1 - sim.waveTimer / sim.waveDuration) * 100));
    ui.waveFill.style.width = `${pct}%`;
    if (sim.warningFired) {
      ui.waveBox.className = 'wave-box warning';
      ui.waveLabel.textContent = `WRAITHS IN ${secs}s · ${sim.nextSector.name}`;
      ui.raidBanner.classList.remove('hidden');
      ui.raidBannerText.textContent = `SPECTRAL HOOFBEATS FROM THE ${sim.nextSector.name} (${secs}s)`;
    } else {
      ui.waveBox.className = 'wave-box';
      ui.waveLabel.textContent = `${depthInfo.name.toUpperCase()} · NEXT RAID ~${secs}s`;
      ui.raidBanner.classList.add('hidden');
    }
  }

  const steleSig = sim.steles.map((s) => `${s.connected}:${s.completed}:${Math.floor(s.progress)}`).join('|') + '#' + sim.collectedSeals.length;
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
    if (pipsEl && pipsEl.children.length !== count) {
      pipsEl.innerHTML = '';
      for (let i = 0; i < count; i++) {
        const pip = document.createElement('span');
        pip.className = 'worker-pip';
        pipsEl.appendChild(pip);
      }
    }
  }

  const buildSub = document.getElementById('sub-build');
  if (buildSub) {
    buildSub.textContent = razedCount > 0 ? `Rebuild ${razedCount} razed!` : 'Stake & Rebuild';
    buildSub.style.color = razedCount > 0 ? '#a8261e' : '';
  }

  ui.btnRally.classList.toggle('hidden', sim.zenMode);
  ui.btnRally.classList.toggle('active', sim.rallyActive);
  ui.btnRally.classList.toggle('alert', !sim.rallyActive && sim.raidsUnlocked && (sim.warningFired || sim.waveActive));
  ui.rallyText.textContent = sim.rallyActive ? 'STAND DOWN' : 'RALLY TOWERS';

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

  if (t.destroyed) return '⚒ Razed plot — click to prioritize rebuild (assign BUILD workers)';
  if (!t.built) return `⚒ Building ${BIOME_INFO[t.biome].name} (${Math.floor(t.buildProgress)}%) — constructed by BUILD workers`;

  const vein = sim.veinSight >= 1 ? sim.getVein(hex.q, hex.r) : null;
  const veinTag = vein && vein.tier <= sim.veinSight
    ? (vein.kind === 'jade' ? ' · ◆ Jade Vein (HARVEST mines Jade!)' : ' · ◆ Cinnabar Vein (HARVEST mines Cinnabar!)')
    : '';

  const f = sim.features.get(key) || {};
  switch (t.biome) {
    case BIOME.RIDGE:
      if (f.watchtower) {
        const cap = f.fortified ? 2 : 1;
        const prio = sim.priorityTowers.has(key) ? '★ PRIORITY ' : '';
        return `🗼 ${prio}${f.fortified ? 'Fortified ' : ''}Watchtower (${t.occupants.length}/${cap} archers) — Click to toggle Priority Garrison${veinTag}`;
      }
      return `⛏ Stone Quarry & Wall — HARVEST mines Stone · 2+ Ridges → Watchtower${veinTag}`;
    case BIOME.PASTURE:
      if (f.granary) return `🏛 Granary${f.irrigated ? ' (Irrigated 2×)' : ''} — Local Grain dropoff · Link via Canal → Trade Boat${veinTag}`;
      if (f.irrigated) return `✦ Irrigated Pasture (2× Grain) — Boosted by Canal · 3+ → Granary${veinTag}`;
      return `🌾 Pasture — HARVEST gathers Grain · +Canal = 2× · 3+ → Granary${veinTag}`;
    case BIOME.WATER:
      return '🌊 Canal — Blocks spectral horsemen · Doubles adjacent Pastures · Link 2 Hamlets/Granaries → Trade Boat';
    case BIOME.HAMLET:
      return (f.courtyard
        ? '🏯 Walled Courtyard (+3 Worker cap) — Stores resources & breeds workers from Grain'
        : '🏠 Hamlet (+2 Worker cap) — Breeds workers from Grain · 2+ → Courtyard') + veinTag;
    case BIOME.ROAD:
      return `🛤 Imperial Road — Workers & Pikemen move 40% faster${veinTag}`;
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
    if (preview.synergies.length > 0) {
      ui.previewPill.textContent = `✓ ${preview.synergies.join('  ·  ')}`;
    } else {
      ui.previewPill.textContent = `✓ Stake ${preview.piece.title} (${preview.piece.stoneCost === 0 ? 'Free' : `${preview.piece.stoneCost} Stone`})`;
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

function showEndModal(isVictory) {
  ui.endSealSlot.innerHTML = '';
  ui.endSealSlot.appendChild(
    renderHankoSealCanvas(isVictory ? '勝' : '破', {
      size: 58,
      color: isVictory ? '#9e6814' : '#a8261e',
      inverted: true,
      seed: isVictory ? 99 : 13,
    })
  );
  ui.endOverlay.classList.remove('hidden');
  if (isVictory) {
    ui.endTitle.textContent = 'ALL FOUR STELES DECIPHERED';
    ui.endStats.textContent = `Your pass withstood ${sim.waveNumber} wraith waves, defeated ${sim.raidersDefeated} horsemen, unearthed ${sim.collectedSeals.length} relics, and staked ${sim.totalPiecesPlaced} frontier tracts.`;
    ui.btnEndless.classList.remove('hidden');
  } else {
    ui.endTitle.textContent = 'THE PASS HAS FALLEN';
    ui.endStats.textContent = `Survived ${sim.waveNumber} waves · ${sim.raidersDefeated} wraiths defeated · ${sim.collectedSeals.length} relics unearthed · ${sim.steles.filter((s) => s.completed).length}/4 Steles.`;
    ui.btnEndless.classList.add('hidden');
  }
}

function startMode(mode) {
  audio.unlock();
  sim.reset({ mode });
  started = true;
  sim.paused = false;
  ui.titleOverlay.classList.add('hidden');
  ui.relicOverlay.classList.add('hidden');
  ui.endOverlay.classList.add('hidden');
  scene.lastMapVersion = -1;
  scene.lastVeinSig = '';
  scene.centerCamera();
  renderDraftTray();
  renderSteleAndSealsStrip();
  audio.playStele();
}

ui.btnStartLong.addEventListener('click', () => startMode('long'));
ui.btnStartFast.addEventListener('click', () => startMode('fast'));
ui.btnZen.addEventListener('click', () => startMode('zen'));

ui.btnRestart.addEventListener('click', () => startMode(sim.mode));

ui.btnEndless.addEventListener('click', () => {
  sim.endless = true;
  sim.paused = false;
  ui.endOverlay.classList.add('hidden');
});

ui.btnCamLeft.addEventListener('click', () => {
  scene.rotateCameraStep(-1);
  renderDraftTray();
});
ui.btnCamRight.addEventListener('click', () => {
  scene.rotateCameraStep(1);
  renderDraftTray();
});
ui.btnCenter.addEventListener('click', () => {
  scene.centerCamera();
  renderDraftTray();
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

ui.btnMute.addEventListener('click', () => {
  audio.unlock();
  const m = audio.toggleMute();
  ui.btnMute.textContent = m ? '🔇' : '🔊';
});

ui.btnRotate.addEventListener('click', () => {
  audio.unlock();
  sim.rotateSelectedPiece(1);
});

ui.btnReroll.addEventListener('click', () => {
  audio.unlock();
  const res = sim.rerollDraft();
  if (!res.ok) audio.playError();
});

ui.btnJadeRite.addEventListener('click', () => {
  audio.unlock();
  const res = sim.invokeJadeRite();
  if (!res.ok) audio.playError();
});

ui.btnRally.addEventListener('click', () => {
  audio.unlock();
  sim.toggleRallyHorn();
});

ui.btnTouchStake.addEventListener('click', () => {
  audio.unlock();
  if (!touchPreviewHex) return;
  const res = sim.placeSelectedPiece(touchPreviewHex.q, touchPreviewHex.r);
  if (res.ok) touchPreviewHex = null;
  else audio.playError();
});

ui.btnTouchRotate.addEventListener('click', () => {
  audio.unlock();
  sim.rotateSelectedPiece(1);
});

ui.btnTouchCancel.addEventListener('click', () => {
  touchPreviewHex = null;
});

document.querySelectorAll('.step-btn').forEach((btn) => {
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    audio.unlock();
    sim.adjustRoleQuota(btn.dataset.role, Number(btn.dataset.delta));
  });
});

document.querySelectorAll('.role-card').forEach((card) => {
  card.addEventListener('click', () => {
    audio.unlock();
    sim.adjustRoleQuota(card.dataset.role, 1);
  });
  card.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    audio.unlock();
    sim.adjustRoleQuota(card.dataset.role, -1);
  });
});

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

canvas.addEventListener('pointerdown', (e) => {
  audio.unlock();
  canvas.setPointerCapture(e.pointerId);
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });

  if (activePointers.size === 2) {
    const [p1, p2] = [...activePointers.values()];
    lastPinchDist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    lastPinchAngle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
    dragMoved = true;
    return;
  }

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
    const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
    if (lastPinchDist && dist > 10) scene.zoomBy(lastPinchDist / dist);
    if (lastPinchAngle !== null) {
      let da = angle - lastPinchAngle;
      if (da > Math.PI) da -= Math.PI * 2;
      if (da < -Math.PI) da += Math.PI * 2;
      scene.orbitCameraByRadians(-da);
      renderDraftTray();
    }
    lastPinchDist = dist;
    lastPinchAngle = angle;
    dragMoved = true;
    return;
  }

  if (isDragging) {
    const dx = e.clientX - lastPtrX;
    const dy = e.clientY - lastPtrY;
    if (Math.hypot(dx, dy) > 5 || dragMoved) {
      dragMoved = true;
      if (dragButton === 2 || e.shiftKey) {
        scene.orbitCameraByRadians(dx * 0.0085);
        renderDraftTray();
      } else {
        scene.panByScreenDelta(dx, dy);
      }
    }
    lastPtrX = e.clientX;
    lastPtrY = e.clientY;
  }

  if (e.pointerType !== 'touch') {
    hoverHex = scene.screenToHex(e.clientX, e.clientY);
  }
});

canvas.addEventListener('pointerup', (e) => {
  activePointers.delete(e.pointerId);
  if (activePointers.size < 2) {
    lastPinchDist = null;
    lastPinchAngle = null;
  }
  if (!isDragging) return;
  if (activePointers.size === 0) isDragging = false;

  if (!dragMoved && started && !sim.pendingRelicChoice) {
    if (e.pointerType === 'touch') {
      const h = scene.screenToHex(e.clientX, e.clientY);
      if (!h) return;
      if (sim.interactExistingTileAt(h.q, h.r)) {
        touchPreviewHex = null;
        audio.playSelect();
        return;
      }
      if (touchPreviewHex && touchPreviewHex.q === h.q && touchPreviewHex.r === h.r) {
        const res = sim.placeSelectedPiece(h.q, h.r);
        if (res.ok) touchPreviewHex = null;
        else audio.playError();
      } else {
        touchPreviewHex = h;
        audio.playSelect();
      }
    } else if (dragButton === 2) {
      sim.rotateSelectedPiece(1);
    } else if (dragButton === 0) {
      const h = scene.screenToHex(e.clientX, e.clientY);
      if (h) {
        if (sim.interactExistingTileAt(h.q, h.r)) {
          audio.playSelect();
          return;
        }
        const res = sim.placeSelectedPiece(h.q, h.r);
        if (res.ok) {
          hoverHex = null;
        } else {
          audio.playError();
        }
      }
    }
  }
});

canvas.addEventListener('pointercancel', (e) => {
  activePointers.delete(e.pointerId);
  isDragging = false;
  lastPinchDist = null;
  lastPinchAngle = null;
});

canvas.addEventListener('pointerleave', () => {
  hoverHex = null;
});

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const factor = e.deltaY > 0 ? 1.09 : 0.92;
  scene.zoomBy(factor);
}, { passive: false });

window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  keysHeld.add(k);

  if (!started) {
    if (k === 'enter' || k === ' ') ui.btnStartLong.click();
    return;
  }
  if (sim.pendingRelicChoice) return;

  if (k === 'r') {
    if (!e.repeat) sim.rotateSelectedPiece(1);
  } else if (k === 'q') {
    if (!e.repeat) {
      scene.rotateCameraStep(-1);
      renderDraftTray();
    }
  } else if (k === 'e') {
    if (!e.repeat) {
      scene.rotateCameraStep(1);
      renderDraftTray();
    }
  } else if (k === '1') {
    sim.selectDraft(0);
  } else if (k === '2') {
    sim.selectDraft(1);
  } else if (k === '3') {
    sim.selectDraft(2);
  } else if (k === ' ') {
    e.preventDefault();
    sim.paused = !sim.paused;
  } else if (k === 'g') {
    if (!sim.zenMode) sim.toggleRallyHorn();
  } else if (k === 'c') {
    scene.centerCamera();
    renderDraftTray();
  } else if (k === 'm') {
    ui.btnMute.click();
  } else if (k === '?') {
    ui.btnHelp.click();
  } else if (k === 'escape') {
    touchPreviewHex = null;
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

let lastTime = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  let panX = 0;
  let panY = 0;
  if (keysHeld.has('d') || keysHeld.has('arrowright')) panX += 1;
  if (keysHeld.has('a') || keysHeld.has('arrowleft')) panX -= 1;
  if (keysHeld.has('s') || keysHeld.has('arrowdown')) panY += 1;
  if (keysHeld.has('w') || keysHeld.has('arrowup')) panY -= 1;
  scene.panByKeys(panX, panY, dt);

  sim.step(dt);

  const activeHex = touchPreviewHex || (!isDragging ? hoverHex : null);
  const hoveringOccupied = activeHex
    ? sim.tiles.has(hexKey(activeHex.q, activeHex.r)) ||
      sim.steleKeys.has(hexKey(activeHex.q, activeHex.r)) ||
      sim.relics.some((r) => r.discovered && r.key === hexKey(activeHex.q, activeHex.r))
    : false;
  const preview = started && activeHex && !hoveringOccupied && !sim.pendingRelicChoice
    ? sim.previewPiece(activeHex.q, activeHex.r)
    : null;

  scene.render(sim, preview, dt);
  updatePreviewUi(preview, activeHex);
  updateHud();

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
