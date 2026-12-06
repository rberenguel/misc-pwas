import { DuelScene } from './scene.js';
import { DuelInput } from './input.js';
import { CombatEngine } from './combat.js';
import { SoundEngine } from './audio.js';
import { getUpgradeById } from './upgrades.js';
import { renderRunScroll } from './scroll.js';
import { XRInputManager } from './xr-input.js';
import { XRUiManager } from './xr-ui.js';

const shellEl = document.getElementById('game-shell');
const sceneCanvas = document.getElementById('scene-canvas');
const fxCanvas = document.getElementById('fx-canvas');
const fxCtx = fxCanvas.getContext('2d');

const vignetteEl = document.getElementById('hit-vignette');
const bleedVignetteEl = document.getElementById('bleed-vignette');
const hudTop = document.getElementById('hud-top');
const hudPlayer = document.getElementById('hud-player');
const footworkZone = document.getElementById('footwork-zone');

const killCountEl = document.getElementById('kill-count');
const waveCountEl = document.getElementById('wave-count');
const bossVitalsEl = document.getElementById('boss-vitals');
const buildGlyphsEl = document.getElementById('build-glyphs');
const offerOverlay = document.getElementById('offer-overlay');
const offerHeadEl = document.getElementById('offer-head');
const offerCardsEl = document.getElementById('offer-cards');
const btnOfferPass = document.getElementById('btn-offer-pass');
const passBtnMain = document.getElementById('pass-btn-main');
const passBtnSub = document.getElementById('pass-btn-sub');
const staminaFillEl = document.getElementById('stamina-fill');
const staminaFatigueEl = document.getElementById('stamina-fatigue');
const staminaBleedEl = document.getElementById('stamina-bleed');
const installOverlay = document.getElementById('install-overlay');
const updateBanner = document.getElementById('update-banner');
const btnUpdateReload = document.getElementById('btn-update-reload');

const calloutLayer = document.getElementById('callout-layer');
const calloutJp = document.getElementById('callout-jp');
const quoteLayer = document.getElementById('quote-layer');
const quoteText = document.getElementById('quote-text');

const FIVE_RINGS_QUOTES = [
  'Perceive that which cannot be seen with the eye.',
  'In battle, if you make your opponent flinch, you have already won.',
  'There is timing in the whole life of the warrior.',
  'Do not let the enemy see your spirit.',
  'Do not think dishonestly. The Way is in training.',
  'From one thing, know ten thousand things.',
  'Step by step walk the thousand-mile road.',
  'Control your anger. If you hold anger toward others, they have control over you.',
  'You can only fight the way you practice.',
  'Do not have a favorite weapon. To become over-familiar with one weapon is as much a fault as not knowing it sufficiently.',
  'Think lightly of yourself and deeply of the world.',
  'When you cut, cut with your whole body, not merely the arm.',
  'There is no one Way to salvation; there is more than one path to the top of the mountain.',
  'In the Void is virtue, and no evil.',
  'Fixation is the way to death. Fluidity is the way to life.',
  'Today is victory over yourself of yesterday.',
  'Make your combat stance your everyday stance, and your everyday stance your combat stance.',
  'To win any battle, you must fight as if you are already dead.',
  'Do nothing which is of no use.',
  'When you have attained the Way of strategy, there will not be one thing you cannot see.'
];

let lastQuoteIdx = -1;
let quoteTimer = null;

function showFiveRingsQuote() {
  if (!quoteLayer || !quoteText) return;
  let idx = Math.floor(Math.random() * FIVE_RINGS_QUOTES.length);
  if (idx === lastQuoteIdx) idx = (idx + 1) % FIVE_RINGS_QUOTES.length;
  lastQuoteIdx = idx;

  clearTimeout(quoteTimer);
  quoteText.textContent = `“${FIVE_RINGS_QUOTES[idx]}”`;
  quoteLayer.classList.add('show');
  quoteTimer = setTimeout(() => quoteLayer.classList.remove('show'), 2900);
}

const menuOverlay = document.getElementById('menu-overlay');
const resultOverlay = document.getElementById('result-overlay');
const victoryOverlay = document.getElementById('victory-overlay');
const scrollOverlay = document.getElementById('scroll-overlay');
const scrollPreviewEl = document.getElementById('scroll-preview');
const resultWaveSub = document.getElementById('result-wave-sub');
const statKills = document.getElementById('stat-kills');
const statParries = document.getElementById('stat-parries');
const statTime = document.getElementById('stat-time');
const vicKills = document.getElementById('vic-kills');
const vicParries = document.getElementById('vic-parries');
const vicTime = document.getElementById('vic-time');
const recKillsEl = document.getElementById('rec-kills');
const recParriesEl = document.getElementById('rec-parries');
const recTimeEl = document.getElementById('rec-time');
const btnMute = document.getElementById('btn-mute');
const btnFullscreen = document.getElementById('btn-fullscreen');
const btnStart = document.getElementById('btn-start');
const modeToggleEl = document.querySelector('.mode-toggle');
const btnModeSolo = document.getElementById('btn-mode-solo');
const btnModeDuo = document.getElementById('btn-mode-duo');
let duelPausedInMenu = false;

const RECORDS_KEY = 'tsuba_records_v1';

function loadRecords() {
  try {
    const parsed = JSON.parse(localStorage.getItem(RECORDS_KEY) || '{}');
    return {
      kills: Array.isArray(parsed.kills) ? parsed.kills : [],
      parries: Array.isArray(parsed.parries) ? parsed.parries : [],
      time: Array.isArray(parsed.time) ? parsed.time : []
    };
  } catch (_) {
    return { kills: [], parries: [], time: [] };
  }
}

function saveAndRenderRecords(run) {
  const rec = loadRecords();
  const insertTop3 = (list, key) => {
    const next = [...list, run].sort((a, b) => b[key] - a[key]).slice(0, 3);
    return next;
  };
  rec.kills = insertTop3(rec.kills, 'kills');
  rec.parries = insertTop3(rec.parries, 'parries');
  rec.time = insertTop3(rec.time, 'time');
  try {
    localStorage.setItem(RECORDS_KEY, JSON.stringify(rec));
  } catch (_) {}

  const renderCol = (el, list, fmt) => {
    if (!el) return;
    el.innerHTML = '';
    for (let i = 0; i < 3; i++) {
      const li = document.createElement('li');
      const item = list[i];
      if (item) {
        if (item.id === run.id) li.classList.add('current');
        li.innerHTML = `<span>#${i + 1}</span><strong>${fmt(item)}</strong>`;
      } else {
        li.innerHTML = `<span>#${i + 1}</span><strong>—</strong>`;
      }
      el.appendChild(li);
    }
  };

  renderCol(recKillsEl, rec.kills, (r) => `${r.kills}`);
  renderCol(recParriesEl, rec.parries, (r) => `${r.parries}`);
  renderCol(recTimeEl, rec.time, (r) => `${r.time.toFixed(1)}s`);
}

let calloutTimer = null;
let clashFlashes = [];
let vignetteTimer = null;

const sound = new SoundEngine();
const scene = new DuelScene(sceneCanvas);

function resizeFx() {
  const maxDpr = scene.isMobile ? 1.5 : 2;
  const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
  fxCanvas.width = Math.floor(window.innerWidth * dpr);
  fxCanvas.height = Math.floor(window.innerHeight * dpr);
  fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
resizeFx();
window.addEventListener('resize', resizeFx);

function vibrate(pattern) {
  if (navigator.vibrate) {
    try { navigator.vibrate(pattern); } catch (_) {}
  }
}

function showCallout(jp, tone = 'gold') {
  clearTimeout(calloutTimer);
  calloutJp.textContent = jp;
  if (tone === 'red') calloutJp.style.color = '#ff6b57';
  else if (tone === 'subtle') calloutJp.style.color = '#d8dee8';
  else calloutJp.style.color = '#eab962';
  calloutLayer.classList.add('show');
  calloutTimer = setTimeout(() => calloutLayer.classList.remove('show'), 560);
}

function flashVignette(type = 'hit') {
  clearTimeout(vignetteTimer);
  vignetteEl.classList.toggle('parry', type === 'parry');
  vignetteEl.style.opacity = type === 'parry' ? '0.62' : '0.9';
  vignetteTimer = setTimeout(() => {
    vignetteEl.style.opacity = '0';
  }, type === 'parry' ? 130 : 210);
}

function addClashFlash(x, y, size = 76, color = '#fff2c2') {
  clashFlashes.push({ x, y, size, color, life: 0.22, maxLife: 0.22 });
}

const combat = new CombatEngine({
  onPlayerSwing(power) {
    sound.playWhoosh(power, false);
  },
  onEnemySwing() {
    sound.playWhoosh(1.05, true);
  },
  onEnemyGlint() {
    sound.playGlint();
  },
  onDash() {
    sound.playDash();
    vibrate(14);
    if (scene.isXRPresenting()) xrInput.pulsePreset('dash');
  },
  onPivot() {
    sound.playStep(0.75);
    vibrate(10);
  },
  onStep(intensity) {
    sound.playStep(intensity);
  },
  onParry(quality, clashPoint = null, enemy = null) {
    const isPerfect = quality === 'perfect' || quality === true;
    const isHeavy = quality === 'heavy';
    const isGlance = quality === 'glance';
    sound.playParry(quality);
    const pt = clashPoint || scene.getClashPoint(combat);
    scene.sparks.burst(pt, isPerfect ? 46 : isHeavy ? 32 : 20, isPerfect ? 'parry' : 'block');
    if (scene.isXRPresenting()) {
      scene.triggerXRSwordRecoil(isHeavy ? 0.40 : isPerfect ? 0.24 : 0.32, enemy);
      xrInput.pulsePreset(isPerfect ? 'parry-perfect' : isHeavy ? 'parry-heavy' : isGlance ? 'parry-glance' : 'deflect');
      return;
    }
    addClashFlash(
      window.innerWidth * 0.5,
      window.innerHeight * 0.42,
      isPerfect ? 104 : isHeavy ? 82 : 58,
      isPerfect ? '#fff5cc' : isHeavy ? '#ff8e5c' : '#ffba66'
    );
    if (isPerfect) {
      flashVignette('parry');
      vibrate(26);
    } else if (isHeavy) {
      vibrate([22, 16, 22]);
    } else {
      vibrate(14);
    }
  },
  onNextWarrior(archetype, enemy) {
    scene.setEnemyArchetype(archetype, Boolean(enemy && enemy.isBoss));
    scene.clearEnemyScars();
    sound.playGlint();
  },
  onWaveStart(wave, waveDef) {
    if (waveCountEl) waveCountEl.textContent = String(wave);
    if (wave > 1) {
      sound.playTaiko();
    }
    if (waveDef && waveDef.isBoss) {
      showCallout(waveDef.kanji || '達人', 'red');
      vibrate([24, 24, 34]);
    } else if (waveDef && waveDef.kanji && wave > 1) {
      showCallout(waveDef.kanji, 'gold');
    }
  },
  onKunaiThrow() {
    sound.playGlint();
    sound.playWhoosh(0.85, true);
  },
  onKunaiDeflect(x, y, z) {
    sound.playParry('glance');
    scene.sparks.burst({ x, y, z }, 26, 'parry');
    if (scene.isXRPresenting()) {
      xrInput.pulsePreset('kunai');
      return;
    }
    addClashFlash(window.innerWidth * 0.5, window.innerHeight * 0.44, 72, '#fff5cc');
    flashVignette('parry');
    vibrate(18);
  },
  onEnemyHit(isLethal, x, z, dirX, dirZ, slashAngle = 0.5, isBossVitalBreak = false, enemyId = null, hitPoint = null) {
    sound.playCut(isLethal || isBossVitalBreak);
    const pt = hitPoint || scene.getClashPoint(combat);
    scene.sparks.burst(pt, isLethal ? 28 : isBossVitalBreak ? 20 : 7, 'blood');
    scene.addBloodSplatter(x, z, dirX, dirZ, isLethal ? 1.25 : isBossVitalBreak ? 0.95 : 0.42);
    if (isLethal) {
      const yaw = Math.atan2(combat.player.x - x, combat.player.z - z);
      scene.spawnSlicedMantle(x, z, yaw, slashAngle, enemyId);
      if (scene.isXRPresenting()) {
        xrInput.pulsePreset('cut-lethal');
      } else {
        addClashFlash(window.innerWidth * 0.5, window.innerHeight * 0.42, 110, '#ff9d7a');
        vibrate([26, 18, 30]);
        showFiveRingsQuote();
      }
    } else if (isBossVitalBreak) {
      scene.addGlanceScar(slashAngle, true, enemyId);
      if (scene.isXRPresenting()) {
        xrInput.pulsePreset('cut-lethal');
      } else {
        addClashFlash(window.innerWidth * 0.5, window.innerHeight * 0.42, 92, '#ffd68a');
        vibrate([24, 14, 24]);
      }
    } else {
      scene.addGlanceScar(slashAngle, false, enemyId);
      if (scene.isXRPresenting()) {
        xrInput.pulsePreset('cut-glance');
      } else {
        vibrate(16);
      }
    }
  },
  onOfferChoices(cards, clearedWave) {
    if (scene.isXRPresenting()) {
      const tired = (combat.player.fatigue || 0) >= 2;
      xrUi.showOffer(cards, clearedWave, tired);
    } else {
      showOfferOverlay(cards, clearedWave);
    }
  },
  onBuildChange(build, upgrade) {
    if (upgrade && upgrade.slot === 'blade' && upgrade.bladeId) {
      scene.setPlayerBlade(upgrade.bladeId);
    }
    renderBuildGlyphs(build);
  },
  onVictory() {
    sound.playTaiko();
    if (scene.isXRPresenting()) {
      xrUi.showEndSlate(combat, true);
    } else {
      showVictory();
    }
    input.setEnabled(false);
  },
  onPlayerHit(x, z, dirX, dirZ) {
    if (combat.player.maxStamina <= 0) {
      sound.playDeath();
    } else {
      sound.playCut(true);
    }
    scene.addBloodSplatter(x, z, dirX, dirZ, 0.95);
    if (scene.isXRPresenting()) {
      xrUi.flashHit();
      xrInput.pulsePreset('player-hit');
      return;
    }
    flashVignette('hit');
    vibrate([45, 25, 45]);
  },
  onCallout(jp, tone) {
    if (scene.isXRPresenting()) {
      xrUi.showCallout(jp, tone);
    } else {
      showCallout(jp, tone);
    }
  },
  onDuelEnd() {
    sound.playTaiko();
    if (scene.isXRPresenting()) {
      xrUi.showEndSlate(combat, false);
    } else {
      showResult();
    }
    input.setEnabled(false);
  }
});

// WebXR 6DoF Input & Diegetic 3D UI (idle & zero-cost unless in immersive-vr session)
let activeXrSession = null;
let pendingExitToScroll = false;

const xrInput = new XRInputManager(scene, combat, {
  onSwingWhoosh(power) {
    sound.playWhoosh(power, false);
  }
});
const xrUi = new XRUiManager(scene, {
  onSelectOffer(cardId) {
    sound.playGlint();
    combat.applyUpgrade(cardId);
  },
  onPassOffer() {
    combat.skipUpgrade();
  },
  onRematch() {
    startXRDuel();
  },
  onEndless() {
    combat.continueEndless();
    sound.playTaiko();
  },
  onExitToScroll() {
    pendingExitToScroll = true;
    activeXrSession?.end().catch(() => {});
  }
});
scene.xrInput = xrInput;
scene.xrUi = xrUi;

const input = new DuelInput(shellEl, {
  onSlash(slash) {
    combat.playerSlash(slash);
  },
  onThrust(pos) {
    combat.playerThrust(pos);
  },
  onDash(sx, fy) {
    combat.playerDash(sx, fy);
  },
  onPivot() {
    combat.playerPivot();
  }
});

const BLADE_SEAL_META = {
  nodachi: { seal: '野', kind: 'overloaded' },
  wakizashi: { seal: '脇', kind: 'blade' },
  niten: { seal: '二', kind: 'blade' },
  muramasa: { seal: '呪', kind: 'overloaded' },
  bokken: { seal: '木', kind: 'blade' }
};

function renderBuildGlyphs(build) {
  if (!buildGlyphsEl) return;
  buildGlyphsEl.innerHTML = '';
  const items = [];
  if (build && build.blade && build.blade !== 'katana' && BLADE_SEAL_META[build.blade]) {
    items.push(BLADE_SEAL_META[build.blade]);
  }
  if (build && Array.isArray(build.passives)) {
    for (const id of build.passives) {
      const up = getUpgradeById(id);
      if (up) items.push({ seal: up.kanji.charAt(0), kind: up.kind });
    }
  }
  buildGlyphsEl.classList.toggle('hidden', items.length === 0);
  for (const it of items) {
    const el = document.createElement('span');
    el.className = `build-seal ${it.kind || ''}`.trim();
    el.textContent = it.seal;
    buildGlyphsEl.appendChild(el);
  }
}

function showOfferOverlay(cards, clearedWave) {
  if (!offerOverlay || !offerCardsEl) return;
  input.setEnabled(false);
  if (offerHeadEl) offerHeadEl.textContent = `波 ${clearedWave} · 選`;
  offerCardsEl.innerHTML = '';

  for (const card of cards) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `ofuda-card ${card.kind || ''}`.trim();

    const whatHtml = card.what ? `<div class="ofuda-what">· ${card.what}</div>` : '';
    const prosHtml = (card.pros || []).map((t) => `<div class="ofuda-pro">+ ${t}</div>`).join('');
    const consHtml = (card.cons || []).map((t) => `<div class="ofuda-con">− ${t}</div>`).join('');

    btn.innerHTML = `
      <div class="ofuda-seal">${card.seal || '印'}</div>
      <div class="ofuda-kanji">${card.kanji}</div>
      <div class="ofuda-name">${card.name}</div>
      <div class="ofuda-rule"></div>
      <div class="ofuda-lines">${whatHtml}${prosHtml}${consHtml}</div>
    `;

    btn.addEventListener('click', () => {
      offerOverlay.classList.add('hidden');
      sound.playGlint();
      vibrate(18);
      combat.applyUpgrade(card.id);
      input.setEnabled(true);
    });
    offerCardsEl.appendChild(btn);
  }

  if (passBtnMain && passBtnSub) {
    const tired = (combat.player.fatigue || 0) >= 2;
    passBtnMain.textContent = tired ? 'REST · 息' : 'PASS · 退';
    passBtnSub.textContent = tired ? 'Clear tiredness' : 'Keep current stance';
  }
  offerOverlay.classList.remove('hidden');
}

btnOfferPass?.addEventListener('click', () => {
  if (offerOverlay) offerOverlay.classList.add('hidden');
  combat.skipUpgrade();
  input.setEnabled(true);
});

function isFullscreenActive() {
  return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
}

function requestDesktopFullscreen() {
  if (scene.isMobile || isFullscreenActive()) return;
  const target = shellEl || document.documentElement;
  const req = target.requestFullscreen || target.webkitRequestFullscreen || document.documentElement.requestFullscreen;
  if (!req) return;
  try {
    const res = req.call(target);
    if (res && typeof res.catch === 'function') res.catch(() => {});
  } catch (_) {}
}

function toggleDesktopFullscreen() {
  if (isFullscreenActive()) {
    const exit = document.exitFullscreen || document.webkitExitFullscreen;
    if (exit) {
      try {
        const res = exit.call(document);
        if (res && typeof res.catch === 'function') res.catch(() => {});
      } catch (_) {}
    }
  } else {
    requestDesktopFullscreen();
  }
}

let wasFullscreen = false;
function handleFullscreenChange() {
  const nowFs = isFullscreenActive();
  scene.resize();
  resizeFx();
  // If desktop player exits fullscreen via Esc mid-duel, pause cleanly so they don't eat a free hit
  if (wasFullscreen && !nowFs && combat.active && !combat.paused && !combat.finished && !combat.victoryTriggered) {
    showMenu();
  }
  wasFullscreen = nowFs;
}
document.addEventListener('fullscreenchange', handleFullscreenChange);
document.addEventListener('webkitfullscreenchange', handleFullscreenChange);

function startDuel() {
  sound.unlock();
  requestDesktopFullscreen();
  duelPausedInMenu = false;
  if (btnStart) btnStart.textContent = 'DRAW';
  if (modeToggleEl) modeToggleEl.classList.remove('hidden');

  combat.reset();
  scene.setPlayerBlade(combat.player.build.blade || 'katana');
  scene.setOpponentStyle({ armorColor: 0x20293d, accentColor: 0xd4a44a }, combat.enemy.archetype, combat.enemy.isBoss);
  renderBuildGlyphs(combat.player.build);

  killCountEl.textContent = '0';
  if (waveCountEl) waveCountEl.textContent = '1';
  updateHud();

  menuOverlay.classList.add('hidden');
  resultOverlay.classList.add('hidden');
  if (victoryOverlay) victoryOverlay.classList.add('hidden');
  if (offerOverlay) offerOverlay.classList.add('hidden');
  if (scrollOverlay) scrollOverlay.classList.add('hidden');
  hudTop.classList.remove('hidden');
  hudPlayer.classList.remove('hidden');
  footworkZone.classList.remove('hidden');

  combat.start();
  input.setEnabled(true);
  sound.playTaiko();
}

function resumeDuel() {
  requestDesktopFullscreen();
  duelPausedInMenu = false;
  if (btnStart) btnStart.textContent = 'DRAW';
  if (modeToggleEl) modeToggleEl.classList.remove('hidden');

  menuOverlay.classList.add('hidden');
  hudTop.classList.remove('hidden');
  hudPlayer.classList.remove('hidden');
  footworkZone.classList.remove('hidden');
  renderBuildGlyphs(combat.player.build);

  if (combat.pendingOffer && offerOverlay) {
    offerOverlay.classList.remove('hidden');
  } else {
    combat.paused = false;
    input.setEnabled(true);
  }
}

function showMenu() {
  const canPause = Boolean(combat.active && !combat.finished && !combat.victoryTriggered);
  if (canPause) {
    duelPausedInMenu = true;
    combat.paused = true;
    if (btnStart) btnStart.textContent = 'RESUME';
    if (modeToggleEl) modeToggleEl.classList.add('hidden');
  } else {
    duelPausedInMenu = false;
    combat.active = false;
    if (btnStart) btnStart.textContent = 'DRAW';
    if (modeToggleEl) modeToggleEl.classList.remove('hidden');
  }

  input.setEnabled(false);
  menuOverlay.classList.remove('hidden');
  resultOverlay.classList.add('hidden');
  if (victoryOverlay) victoryOverlay.classList.add('hidden');
  if (offerOverlay) offerOverlay.classList.add('hidden');
  if (scrollOverlay) scrollOverlay.classList.add('hidden');
  if (buildGlyphsEl) buildGlyphsEl.classList.add('hidden');
  hudTop.classList.add('hidden');
  hudPlayer.classList.add('hidden');
  footworkZone.classList.add('hidden');
}

function showVictory() {
  if (!victoryOverlay) return;
  if (vicKills) vicKills.textContent = String(combat.kills);
  if (vicParries) vicParries.textContent = String(combat.stats.parries);
  if (vicTime) vicTime.textContent = `${combat.elapsed.toFixed(1)}s`;
  victoryOverlay.classList.remove('hidden');
}

function continueEndless() {
  requestDesktopFullscreen();
  if (victoryOverlay) victoryOverlay.classList.add('hidden');
  combat.continueEndless();
  input.setEnabled(true);
  sound.playTaiko();
}

function showResult() {
  const run = {
    id: Date.now() + Math.random(),
    kills: combat.kills,
    parries: combat.stats.parries,
    time: Number(combat.elapsed.toFixed(1))
  };
  if (resultWaveSub) resultWaveSub.textContent = `Wave ${combat.wave}`;
  statKills.textContent = String(run.kills);
  statParries.textContent = String(run.parries);
  statTime.textContent = `${run.time.toFixed(1)}s`;
  saveAndRenderRecords(run);
  resultOverlay.classList.remove('hidden');
}

let lastScrollCanvas = null;
let lastScrollBlob = null;
let lastScrollFile = null;

function openRunScroll() {
  if (!scrollOverlay || !scrollPreviewEl) return;
  const quote = lastQuoteIdx >= 0
    ? FIVE_RINGS_QUOTES[lastQuoteIdx]
    : FIVE_RINGS_QUOTES[Math.floor(Math.random() * FIVE_RINGS_QUOTES.length)];
  lastScrollCanvas = renderRunScroll(combat, quote);
  lastScrollBlob = null;
  lastScrollFile = null;
  scrollPreviewEl.src = lastScrollCanvas.toDataURL('image/png');
  scrollOverlay.classList.remove('hidden');

  // Pre-build PNG blob/File immediately while user views the scroll so tapping Save invokes
  // iOS navigator.share() synchronously within the tap gesture (avoids iOS NotAllowedError & blob fallback!)
  lastScrollCanvas.toBlob((blob) => {
    if (!blob) return;
    lastScrollBlob = blob;
    try {
      // Minimal File without forcing a custom filename or share title (extra title/text causes iOS to bundle a .txt file!)
      lastScrollFile = new File([blob], 'tsuba.png', { type: 'image/png' });
    } catch (_) {
      lastScrollFile = null;
    }
  }, 'image/png');
}

async function saveRunScroll() {
  if (!lastScrollCanvas) return;

  // Prefer native System Share Sheet synchronously (pure { files: [file] } — no title/text so iOS saves a clean image only!)
  if (lastScrollFile && typeof navigator.share === 'function') {
    const canShareFiles = !navigator.canShare || navigator.canShare({ files: [lastScrollFile] });
    if (canShareFiles) {
      try {
        await navigator.share({ files: [lastScrollFile] });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
  }

  // Fallback if blob wasn't ready yet on ultra-fast tap
  const blob = lastScrollBlob || await new Promise((resolve) => lastScrollCanvas.toBlob(resolve, 'image/png'));
  if (!blob) return;

  if (typeof navigator.share === 'function') {
    try {
      const file = new File([blob], 'tsuba.png', { type: 'image/png' });
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file] });
        return;
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }

  // Desktop fallback: direct PNG download (never force a filename download on iOS/mobile)
  if (!scene.isMobile) {
    const filename = `tsuba-wave${combat.wave || 1}-${combat.kills || 0}felled.png`;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
}

btnStart?.addEventListener('click', () => {
  if (duelPausedInMenu) resumeDuel();
  else startDuel();
});
document.getElementById('btn-rematch').addEventListener('click', startDuel);
document.getElementById('btn-endless')?.addEventListener('click', continueEndless);
document.getElementById('btn-victory-again')?.addEventListener('click', startDuel);
document.getElementById('btn-result-scroll')?.addEventListener('click', openRunScroll);
document.getElementById('btn-victory-scroll')?.addEventListener('click', openRunScroll);
document.getElementById('btn-scroll-save')?.addEventListener('click', saveRunScroll);
document.getElementById('btn-scroll-close')?.addEventListener('click', () => {
  if (scrollOverlay) scrollOverlay.classList.add('hidden');
});
document.getElementById('btn-menu').addEventListener('click', showMenu);

let loadedAppVersion = '';

function syncModeToggleUi() {
  const isDuo = Boolean(combat.duoMode);
  if (btnModeSolo) {
    btnModeSolo.classList.toggle('active', !isDuo);
    btnModeSolo.setAttribute('aria-checked', String(!isDuo));
  }
  if (btnModeDuo) {
    btnModeDuo.classList.toggle('active', isDuo);
    btnModeDuo.setAttribute('aria-checked', String(isDuo));
  }
  const vEl = document.getElementById('app-version');
  if (vEl && loadedAppVersion) {
    vEl.textContent = isDuo ? `v${loadedAppVersion} · DUO` : `v${loadedAppVersion}`;
  }
}

function selectDuelMode(isDuo) {
  combat.setDuoMode(isDuo);
  if (!combat.active) {
    combat.reset();
    scene.setOpponentStyle({ armorColor: 0x20293d, accentColor: 0xd4a44a }, combat.enemy.archetype, combat.enemy.isBoss);
  }
  syncModeToggleUi();
  vibrate(10);
}

btnModeSolo?.addEventListener('click', () => selectDuelMode(false));
btnModeDuo?.addEventListener('click', () => selectDuelMode(true));
syncModeToggleUi();

const btnChangelogToggle = document.getElementById('btn-changelog-toggle');
const changelogDrawer = document.getElementById('changelog-drawer');
btnChangelogToggle?.addEventListener('click', () => {
  if (!changelogDrawer) return;
  const open = changelogDrawer.classList.toggle('hidden') === false;
  btnChangelogToggle.setAttribute('aria-expanded', String(open));
});

btnMute.addEventListener('click', () => {
  sound.setMuted(!sound.muted);
  btnMute.textContent = sound.muted ? '🔇' : '🔊';
});

btnFullscreen?.addEventListener('click', toggleDesktopFullscreen);

window.addEventListener('keydown', (e) => {
  if (e.code !== 'Escape') return;
  if (scrollOverlay && !scrollOverlay.classList.contains('hidden')) {
    scrollOverlay.classList.add('hidden');
    return;
  }
  if (duelPausedInMenu) {
    resumeDuel();
  } else if (combat.active && !combat.paused && !combat.finished && !combat.victoryTriggered) {
    showMenu();
  }
});

let heartbeatTimer = 0;

let lastBossPipSig = '';

function updateHud(dt = 0.016) {
  if (!combat.active) {
    if (bleedVignetteEl) bleedVignetteEl.style.opacity = '0';
    if (bossVitalsEl) bossVitalsEl.classList.add('hidden');
    return;
  }
  const p = combat.player;
  const e = combat.enemy;
  killCountEl.textContent = String(combat.kills);
  if (waveCountEl) waveCountEl.textContent = String(combat.wave);

  // Minimalist diamond pips only during Boss encounters (zero bars or labels)
  if (bossVitalsEl) {
    const showBoss = Boolean(e && e.isBoss && e.state !== 'defeated' && e.maxVitals > 1);
    bossVitalsEl.classList.toggle('hidden', !showBoss);
    if (showBoss) {
      const sig = `${e.maxVitals}:${e.vitals}`;
      if (sig !== lastBossPipSig) {
        lastBossPipSig = sig;
        bossVitalsEl.innerHTML = '';
        for (let i = 0; i < e.maxVitals; i++) {
          const pip = document.createElement('span');
          pip.className = i < e.vitals ? 'boss-pip full' : 'boss-pip';
          bossVitalsEl.appendChild(pip);
        }
      }
    } else {
      lastBossPipSig = '';
    }
  }
  const bleedPct = Math.max(0, Math.min(100, 100 - p.maxStamina));
  const fatiguePct = Math.max(0, Math.min(100 - bleedPct, p.fatigue || 0));
  staminaFillEl.style.width = `${Math.max(0, Math.min(100, p.stamina))}%`;
  staminaFillEl.classList.toggle('low', p.stamina < 32);
  if (staminaFatigueEl) {
    staminaFatigueEl.style.right = `${bleedPct}%`;
    staminaFatigueEl.style.width = `${fatiguePct}%`;
  }
  staminaBleedEl.style.width = `${bleedPct}%`;

  // Persistent peripheral crimson darkening + heartbeat/breathing when winded or bloodied
  const bloodLoss = Math.max(0, 1 - p.maxStamina / 100);
  const lowStam = Math.max(0, 1 - p.stamina / 35);
  const distress = Math.max(bloodLoss, lowStam * 0.8);

  if (bleedVignetteEl) {
    const spiritFade = Math.max(0, 1 - (combat.spiritT || 0) * 1.4);
    const baseOpacity = bloodLoss > 0.18 ? (bloodLoss - 0.18) * 0.82 : 0;
    const pulse = distress > 0.45 ? Math.sin(performance.now() * 0.0065) * 0.1 * distress : 0;
    bleedVignetteEl.style.opacity = String(Math.max(0, Math.min(0.85, (baseOpacity + pulse) * spiritFade)));
  }

  if (!combat.finished && !combat.paused && distress > 0.42) {
    heartbeatTimer -= dt;
    if (heartbeatTimer <= 0) {
      sound.playHeartbeat(distress);
      heartbeatTimer = Math.max(0.58, 1.18 - distress * 0.55);
    }
  } else {
    heartbeatTimer = 0.2;
  }
}

let fxHasPixels = false;

function drawFxOverlay(dt, now) {
  const w = window.innerWidth;
  const h = window.innerHeight;

  const e = combat.enemy;
  const attacker = (Array.isArray(combat.enemies)
    ? combat.enemies.find((en) => en && en.state !== 'defeated' && en.currentAttack && (en.state === 'windup' || en.state === 'strike'))
    : null) || e;
  const hasTelegraph = Boolean(
    combat.active && attacker && attacker.currentAttack && (attacker.state === 'windup' || attacker.state === 'strike') &&
    (attacker.state === 'strike' || attacker.stateT > 0.44)
  );
  const hasKunai = Boolean(combat.active && combat.projectiles && combat.projectiles.some((pr) => !pr.deflected));

  // Peripheral flank shimmer when a second active rival circles outside portrait view
  const flankCues = [];
  if (combat.active && !combat.finished && Array.isArray(combat.enemies) && combat.enemies.length > 1) {
    const p = combat.player;
    const lookYaw = scene.lookYaw || 0;
    const fwdX = Math.sin(lookYaw);
    const fwdZ = Math.cos(lookYaw);
    const rightX = -fwdZ;
    const rightZ = fwdX;
    for (const other of combat.enemies) {
      if (!other || other === e || other.state === 'defeated') continue;
      const dx = other.x - p.x;
      const dz = other.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.05) continue;
      const fwdDot = (dx * fwdX + dz * fwdZ) / d;
      const sideDot = (dx * rightX + dz * rightZ) / d;
      if (fwdDot < 0.72 || Math.abs(sideDot) > 0.42) {
        const offAxis = Math.min(1, Math.max(Math.abs(sideDot), (0.72 - fwdDot) * 0.9));
        const prox = Math.max(0, Math.min(1, 1 - (d - 1.8) / 4.2));
        const hot = other.state === 'windup' || other.state === 'strike' || d < 2.95;
        flankCues.push({
          side: sideDot >= 0 ? 1 : -1,
          intensity: Math.max(0.22, offAxis * (0.45 + prox * 0.55)),
          hot
        });
      }
    }
  }
  const hasFlankCue = flankCues.length > 0;

  input.pruneTrail(now);
  const hasTrail = input.trail.length >= 2;
  const hasFlashes = clashFlashes.length > 0;

  if (!hasTelegraph && !hasKunai && !hasFlankCue && !hasTrail && !hasFlashes) {
    if (fxHasPixels) {
      fxCtx.clearRect(0, 0, w, h);
      fxHasPixels = false;
    }
    return;
  }

  fxCtx.clearRect(0, 0, w, h);
  fxHasPixels = true;

  // 0. Subtle peripheral edge crescent when a second active rival flanks off-screen
  if (hasFlankCue) {
    const pulse = 0.88 + Math.sin(now * 0.008) * 0.12;
    for (const cue of flankCues) {
      const ex = cue.side > 0 ? w : 0;
      const ey = h * 0.44;
      const rx = Math.min(44, w * 0.11);
      const ry = h * 0.20;
      const alpha = Math.min(0.62, cue.intensity * (cue.hot ? 0.58 : 0.38) * pulse);
      fxCtx.save();
      fxCtx.translate(ex, ey);
      fxCtx.scale(1, ry / rx);
      const grad = fxCtx.createRadialGradient(0, 0, rx * 0.08, 0, 0, rx);
      if (cue.hot) {
        grad.addColorStop(0, `rgba(236, 108, 68, ${alpha})`);
        grad.addColorStop(0.55, `rgba(210, 72, 48, ${alpha * 0.42})`);
        grad.addColorStop(1, 'rgba(180, 48, 36, 0)');
      } else {
        grad.addColorStop(0, `rgba(128, 168, 232, ${alpha})`);
        grad.addColorStop(0.55, `rgba(88, 126, 198, ${alpha * 0.4})`);
        grad.addColorStop(1, 'rgba(60, 92, 160, 0)');
      }
      fxCtx.fillStyle = grad;
      fxCtx.beginPath();
      fxCtx.arc(0, 0, rx, 0, Math.PI * 2);
      fxCtx.fill();
      fxCtx.restore();
    }
  }

  // 1. Subtle steel-glint telegraph anchored on whichever rival is actually swinging!
  if (hasTelegraph) {
    const atk = attacker.currentAttack;
    const t = attacker.state === 'windup' ? attacker.stateT : 1;
    const hasProj = typeof attacker._screenX === 'number' && typeof attacker._screenY === 'number' && attacker._onScreen !== false;
    const cx = hasProj ? Math.max(42, Math.min(w - 42, attacker._screenX)) : w * 0.5;
    const cy = hasProj ? Math.max(80, Math.min(h * 0.72, attacker._screenY)) : h * 0.42;
    const alpha = attacker.state === 'strike'
      ? (1 - attacker.stateT) * 0.45
      : Math.min(0.42, (t - 0.44) * 0.78);

    fxCtx.save();
    if (atk.isThrust) {
      const r = 16 + (1 - Math.min(1, t)) * 22;
      fxCtx.strokeStyle = `rgba(255, 224, 150, ${alpha})`;
      fxCtx.lineWidth = 1.6;
      fxCtx.beginPath();
      fxCtx.arc(cx, cy, r, 0, Math.PI * 2);
      fxCtx.stroke();
    } else {
      const len = Math.min(w, h) * 0.24;
      const dx = Math.cos(atk.angle) * len;
      const dy = Math.sin(atk.angle) * len;

      const grad = fxCtx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);
      grad.addColorStop(0, 'rgba(255, 240, 180, 0)');
      grad.addColorStop(0.5, `rgba(255, 228, 165, ${alpha})`);
      grad.addColorStop(1, 'rgba(255, 130, 95, 0)');

      fxCtx.strokeStyle = grad;
      fxCtx.lineWidth = 2;
      fxCtx.lineCap = 'round';
      fxCtx.beginPath();
      fxCtx.moveTo(cx - dx, cy - dy);
      fxCtx.lineTo(cx + dx, cy + dy);
      fxCtx.stroke();
    }
    fxCtx.restore();
  }

  // 1b. Subtle incoming kunai spark cue (fair warning for off-axis back-line throws in Waves 6+)
  if (hasKunai) {
    const p = combat.player;
    const lookYaw = scene.lookYaw || 0;
    const fwdX = Math.sin(lookYaw);
    const fwdZ = Math.cos(lookYaw);
    const rightX = -fwdZ;
    const rightZ = fwdX;
    for (const pr of combat.projectiles) {
      if (pr.deflected) continue;
      const dx = pr.x - p.x;
      const dz = pr.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d > 7.5 || d < 0.4) continue;
      const sideDot = (dx * rightX + dz * rightZ) / Math.max(0.01, d);
      const ix = Math.max(26, Math.min(w - 26, w * 0.5 + sideDot * w * 0.46));
      const iy = h * 0.43;
      const urgency = Math.max(0, Math.min(1, 1 - d / 7.5));
      const r = 4 + urgency * 6;
      fxCtx.save();
      const grad = fxCtx.createRadialGradient(ix, iy, 0, ix, iy, r * 2.2);
      grad.addColorStop(0, `rgba(255, 244, 200, ${0.4 + urgency * 0.55})`);
      grad.addColorStop(0.5, `rgba(255, 195, 110, ${0.2 + urgency * 0.3})`);
      grad.addColorStop(1, 'rgba(255, 160, 80, 0)');
      fxCtx.fillStyle = grad;
      fxCtx.beginPath();
      fxCtx.arc(ix, iy, r * 2.2, 0, Math.PI * 2);
      fxCtx.fill();
      fxCtx.restore();
    }
  }

  // 2. Player live swipe ink trail
  const trail = input.trail;
  if (hasTrail) {
    fxCtx.save();
    fxCtx.lineCap = 'round';
    fxCtx.lineJoin = 'round';
    for (let i = 1; i < trail.length; i++) {
      const a = trail[i - 1];
      const b = trail[i];
      if (b.fresh) continue;
      const age = (now - b.t) / 170;
      const fade = Math.max(0, 1 - age);
      const frac = i / trail.length;
      fxCtx.strokeStyle = combat.player.lungeBoost > 0.3
        ? `rgba(255, 218, 128, ${fade * 0.9})`
        : `rgba(244, 248, 255, ${fade * 0.85})`;
      fxCtx.lineWidth = Math.max(1.5, frac * 9.5 * fade);
      fxCtx.beginPath();
      fxCtx.moveTo(a.x, a.y);
      fxCtx.lineTo(b.x, b.y);
      fxCtx.stroke();
    }
    fxCtx.restore();
  }

  // 3. Soft radial steel-clash light bloom (lets the real 3D sparks carry the impact without 2D asterisks)
  for (let i = clashFlashes.length - 1; i >= 0; i--) {
    const f = clashFlashes[i];
    f.life -= dt;
    if (f.life <= 0) {
      clashFlashes.splice(i, 1);
      continue;
    }
    const t = f.life / f.maxLife;
    const r = f.size * (1.2 - t * 0.35);
    fxCtx.save();
    fxCtx.globalAlpha = t * 0.42;
    const grad = fxCtx.createRadialGradient(f.x, f.y, 0, f.x, f.y, r);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.35, f.color);
    grad.addColorStop(1, 'rgba(255, 220, 160, 0)');
    fxCtx.fillStyle = grad;
    fxCtx.beginPath();
    fxCtx.arc(f.x, f.y, r, 0, Math.PI * 2);
    fxCtx.fill();
    fxCtx.restore();
  }
}

// Load version directly from manifest.json for the initial menu
(function loadManifestVersion() {
  const el = document.getElementById('app-version');
  if (!el) return;
  fetch('./manifest.json')
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (data && data.version) {
        loadedAppVersion = data.version;
        syncModeToggleUi();
      }
    })
    .catch(() => {});
})();

// iOS Require Install gate (forces standalone Home Screen launch on iPhone/iPad Safari)
(function checkIosInstallGate() {
  const ua = navigator.userAgent || '';
  const isIos = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isStandalone = window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
  if (isIos && !isStandalone && installOverlay) {
    menuOverlay.classList.add('hidden');
    installOverlay.classList.remove('hidden');
  }
})();

// Service Worker registration & update banner
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').then((reg) => {
      reg.addEventListener('updatefound', () => {
        const next = reg.installing;
        if (!next) return;
        next.addEventListener('statechange', () => {
          if (next.state === 'installed' && navigator.serviceWorker.controller && updateBanner) {
            updateBanner.classList.remove('hidden');
          }
        });
      });
    }).catch(() => {});
  });
}

btnUpdateReload?.addEventListener('click', () => window.location.reload());

// --- WebXR Session Boot & Handedness Toggle (Meta Quest Browser) ---
const vrControlsEl = document.getElementById('vr-controls');
const btnEnterVr = document.getElementById('btn-enter-vr');
const btnHandRight = document.getElementById('btn-hand-right');
const btnHandLeft = document.getElementById('btn-hand-left');

function setDominantHandUi(hand) {
  const isLeft = hand === 'left';
  xrInput.setDominantHand(isLeft ? 'left' : 'right');
  if (btnHandRight) {
    btnHandRight.classList.toggle('active', !isLeft);
    btnHandRight.setAttribute('aria-checked', String(!isLeft));
  }
  if (btnHandLeft) {
    btnHandLeft.classList.toggle('active', isLeft);
    btnHandLeft.setAttribute('aria-checked', String(isLeft));
  }
}

btnHandRight?.addEventListener('click', () => setDominantHandUi('right'));
btnHandLeft?.addEventListener('click', () => setDominantHandUi('left'));

function startXRDuel() {
  xrUi.clearOffer();
  xrUi.clearEndSlate();
  xrInput.resetSessionTracking();
  combat.xrMode = true;
  combat.reset();
  scene.setPlayerBlade(combat.player.build.blade || 'katana');
  scene.setOpponentStyle({ armorColor: 0x20293d, accentColor: 0xd4a44a }, combat.enemy.archetype, combat.enemy.isBoss);
  scene.syncXRControllerHandedness(xrInput.dominantHand);
  combat.start();
  sound.playTaiko();
}

async function enterVRSession() {
  if (!navigator.xr || activeXrSession) return;
  sound.unlock();
  try {
    const session = await navigator.xr.requestSession('immersive-vr', {
      optionalFeatures: ['local-floor', 'bounded-floor']
    });
    activeXrSession = session;
    pendingExitToScroll = false;
    input.setEnabled(false);
    menuOverlay.classList.add('hidden');
    resultOverlay.classList.add('hidden');
    if (victoryOverlay) victoryOverlay.classList.add('hidden');
    if (offerOverlay) offerOverlay.classList.add('hidden');
    if (scrollOverlay) scrollOverlay.classList.add('hidden');
    hudTop.classList.add('hidden');
    hudPlayer.classList.add('hidden');
    footworkZone.classList.add('hidden');
    if (buildGlyphsEl) buildGlyphsEl.classList.add('hidden');

    session.addEventListener('end', () => {
      activeXrSession = null;
      combat.xrMode = false;
      scene.setXRPresenting(false);
      xrUi.setVisible(false);
      xrInput.resetSessionTracking();
      if (pendingExitToScroll) {
        pendingExitToScroll = false;
        showResult();
        openRunScroll();
      } else {
        showMenu();
      }
    });

    await scene.renderer.xr.setSession(session);
    scene.setXRPresenting(true);
    xrUi.setVisible(true);
    startXRDuel();
  } catch (_) {
    activeXrSession = null;
  }
}

btnEnterVr?.addEventListener('click', enterVRSession);

if (navigator.xr && typeof navigator.xr.isSessionSupported === 'function') {
  navigator.xr.isSessionSupported('immersive-vr')
    .then((supported) => {
      if (supported && vrControlsEl) vrControlsEl.classList.remove('hidden');
    })
    .catch(() => {});
}

let lastTime = performance.now();
function loop(now) {
  const tNow = typeof now === 'number' ? now : performance.now();

  if (scene.isXRPresenting()) {
    const dt = Math.min(0.05, Math.max(0.004, (tNow - lastTime) / 1000));
    lastTime = tNow;
    xrInput.update(dt);
    combat.update(dt, xrInput);
    scene.updateVisuals(dt, combat);
    xrUi.update(dt, combat, xrInput);
    return;
  }

  if (document.hidden) {
    lastTime = tNow;
    return;
  }

  // Keep active combat & spirit ascent smooth at 60fps; throttle menus/cards to ~8fps and settled overhead orbit to ~15fps
  const isSettledOrbit = combat.finished && (combat.spiritT || 0) >= 1;
  const idleOverlay = !combat.active || combat.paused;
  const minInterval = idleOverlay ? 125 : isSettledOrbit ? 66 : 15.4;
  if (tNow - lastTime < minInterval) return;

  const dt = Math.min(0.05, (tNow - lastTime) / 1000);
  lastTime = tNow;

  combat.update(dt, input);
  scene.updateVisuals(dt, combat);
  updateHud(dt);
  drawFxOverlay(dt, tNow);
}

if (combat.player.build.blade && combat.player.build.blade !== 'katana') {
  scene.setPlayerBlade(combat.player.build.blade);
}

scene.renderer.setAnimationLoop(loop);
