import { WingInput } from './input.js';
import { FlightEngine, BREAKTHROUGHS } from './flight.js';
import { ElderGull, ELDER_TIERS } from './elder.js';
import { GavinaScene, PALETTES } from './scene.js';
import { FlightAudio } from './audio.js';
import { FlightStorage, BIOME_CATALOG } from './storage.js';

const stageEl = document.getElementById('stage');
const sceneCanvas = document.getElementById('scene-canvas');
const guidesCanvas = document.getElementById('guides-canvas');
const guidesCtx = guidesCanvas.getContext('2d');

const installOverlay = document.getElementById('install-overlay');
const titleOverlay = document.getElementById('title-overlay');
const cornerControls = document.getElementById('corner-controls');
const btnFly = document.getElementById('btn-fly');
const btnReset = document.getElementById('btn-reset');
const btnMute = document.getElementById('btn-mute');
const btnMenu = document.getElementById('btn-menu');
const btnPalette = document.getElementById('btn-palette');
const flightLogEl = document.getElementById('flight-log');
const logRecordsEl = document.getElementById('log-records');
const logTotalsEl = document.getElementById('log-totals');
const biomeListEl = document.getElementById('biome-list');
const breakthroughListEl = document.getElementById('breakthrough-list');
const btnClearLog = document.getElementById('btn-clear-log');
const paletteBarEl = document.getElementById('palette-bar');
const whisperLayer = document.getElementById('whisper-layer');
const whisperTitle = document.getElementById('whisper-title');
const whisperLine = document.getElementById('whisper-line');
const featCallout = document.getElementById('feat-callout');
const featLabel = document.getElementById('feat-label');
const featMeta = document.getElementById('feat-meta');
const takeoffHint = document.getElementById('takeoff-hint');
const multitouchNote = document.getElementById('multitouch-note');
const updateBanner = document.getElementById('update-banner');
const updateLink = document.getElementById('update-link');
const updateClose = document.getElementById('update-close');

const storage = new FlightStorage();
const scene = new GavinaScene(sceneCanvas);
const flight = new FlightEngine();
const elder = new ElderGull();
const input = new WingInput(stageEl);
const audio = new FlightAudio();

// Hydrate unlocked breakthroughs, Elder tier & saved preferences from storage
flight.unlocked = new Set(storage.data.breakthroughs);
elder.tier = storage.data.elderTier;

let started = false;
let paused = true;
let manualPalettePicked = storage.data.prefs.manualPalette;
let flightElapsed = 0;
let autoSaveTimer = 0;
let clearArmed = false;

scene.setPalette(storage.data.prefs.paletteIndex);
audio.setMuted(storage.data.prefs.muted);
btnMute?.classList.toggle('muted', storage.data.prefs.muted);

// --- iOS Require Install Gate (from tsuba) ---
(function checkIosInstallGate() {
  const ua = navigator.userAgent || '';
  const isIos = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isStandalone = window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
  if (isIos && !isStandalone && installOverlay) {
    titleOverlay.classList.add('hidden');
    installOverlay.classList.remove('hidden');
  }
})();

// --- Single-touch device notice (dual-wing requires multitouch or keyboard) ---
(function checkMultitouchSupport() {
  const maxPts = typeof navigator.maxTouchPoints === 'number' ? navigator.maxTouchPoints : 0;
  const isCoarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  if (multitouchNote && maxPts === 1 && isCoarse) {
    multitouchNote.classList.remove('hidden');
  }
})();

// --- Service Worker Registration & Update Banner ---
if ('serviceWorker' in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').then((reg) => {
      reg.addEventListener('updatefound', () => {
        const next = reg.installing;
        if (!next) return;
        next.addEventListener('statechange', () => {
          if (hadController && next.state === 'activated' && updateBanner) {
            updateBanner.classList.remove('hidden');
          }
        });
      });
    }).catch(() => {});
  });
}

updateLink?.addEventListener('click', (e) => {
  e.preventDefault();
  window.location.reload();
});
updateClose?.addEventListener('click', () => {
  updateBanner?.classList.add('hidden');
});

// --- Quiet Breakthrough Whisper Queue ---
const whisperQueue = [];
let whisperBusy = false;

function queueWhisper(title, line) {
  whisperQueue.push({ title, line });
  if (!whisperBusy) flushWhisper();
}

function flushWhisper() {
  if (whisperQueue.length === 0) {
    whisperBusy = false;
    return;
  }
  whisperBusy = true;
  const item = whisperQueue.shift();
  whisperTitle.textContent = item.title;
  whisperLine.textContent = `“${item.line}”`;
  whisperLayer.classList.add('show');
  setTimeout(() => {
    whisperLayer.classList.remove('show');
    setTimeout(flushWhisper, 900);
  }, 4200);
}

// --- Subtle Alto-Style Repeatable Feat Callouts & Flow Chain ---
let featTimer = null;
let chainCount = 0;
let lastFeatTime = -99;

function showFeat(label, detail = '', playPing = true) {
  if (!featCallout || !featLabel || !featMeta) return;
  const nowSec = performance.now() * 0.001;
  if (nowSec - lastFeatTime < 7.5) {
    chainCount++;
  } else {
    chainCount = 1;
  }
  lastFeatTime = nowSec;

  if (playPing) {
    audio.playTrickPing(chainCount);
  }

  const parts = [];
  if (detail) parts.push(detail);
  if (chainCount >= 2) parts.push(`flow ×${chainCount}`);

  featLabel.textContent = label;
  featMeta.textContent = parts.length ? `· ${parts.join(' · ')}` : '';
  featCallout.classList.remove('show');
  // Trigger fresh gentle rise animation on back-to-back feats
  void featCallout.offsetWidth;
  featCallout.classList.add('show');

  clearTimeout(featTimer);
  featTimer = setTimeout(() => {
    featCallout.classList.remove('show');
  }, 1900);
}

function formatDuration(sec) {
  const s = Math.floor(sec || 0);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return m > 0 ? `${m}m ${r}s` : `${r}s`;
}

function renderFlightLog() {
  const d = storage.data;
  const showLog = started || storage.hasProgress();
  flightLogEl?.classList.toggle('hidden', !showLog);
  if (!showLog) return;

  if (logRecordsEl) {
    const distKm = (d.totals.distanceM / 1000).toFixed(1);
    logRecordsEl.innerHTML =
      `<span>peak <strong>${d.records.topSpeedKt || '—'} kt</strong></span>` +
      `<span>max alt <strong>${d.records.maxAltM || '—'} m</strong></span>` +
      `<span>best skim <strong>${d.records.longestSkimSec ? `${d.records.longestSkimSec}s` : '—'}</strong></span>` +
      `<span>flown <strong>${distKm} km</strong> · ${formatDuration(d.totals.flightSec)}</span>`;
  }

  if (logTotalsEl) {
    const tierLabel = `${d.elderTier + 1}/${ELDER_TIERS.length}`;
    logTotalsEl.innerHTML =
      `<span>arches <strong>${d.totals.arches}</strong></span>` +
      `<span>passages <strong>${d.totals.interiors}</strong></span>` +
      `<span>fish <strong>${d.totals.fish}</strong></span>` +
      `<span>bells <strong>${d.totals.bells}</strong></span>` +
      `<span>perches <strong>${d.totals.perches}</strong></span>` +
      `<span>rolls <strong>${d.totals.rolls}</strong></span>` +
      `<span>elder <strong>${tierLabel}</strong></span>`;
  }

  if (biomeListEl) {
    biomeListEl.innerHTML = '';
    for (const b of BIOME_CATALOG) {
      const chip = document.createElement('span');
      const seen = d.biomes.includes(b.id);
      chip.className = 'bt-chip biome' + (seen ? ' unlocked' : '');
      chip.textContent = seen ? b.label : '· · ·';
      biomeListEl.appendChild(chip);
    }
  }

  if (breakthroughListEl) {
    breakthroughListEl.innerHTML = '';
    for (const bt of BREAKTHROUGHS) {
      const chip = document.createElement('span');
      const isUnlocked = d.breakthroughs.includes(bt.id);
      chip.className = 'bt-chip' + (isUnlocked ? ' unlocked' : '');
      chip.textContent = isUnlocked ? bt.title : '· · ·';
      breakthroughListEl.appendChild(chip);
    }
  }

  clearArmed = false;
  if (btnClearLog) {
    btnClearLog.textContent = 'clear log';
    btnClearLog.classList.remove('armed');
  }
}

function syncPaletteButtons() {
  if (!paletteBarEl) return;
  const btns = paletteBarEl.querySelectorAll('.pal-btn');
  btns.forEach((b) => {
    const idx = Number(b.dataset.palette);
    b.classList.toggle('active', idx === scene.paletteIndex);
  });
}

function applyPalette(idx, isManual = false) {
  if (isManual) manualPalettePicked = true;
  scene.setPalette(idx);
  syncPaletteButtons();
  storage.setPrefs({ paletteIndex: scene.paletteIndex, manualPalette: manualPalettePicked });
}

// --- Start / Pause / Relaunch ---
function startFlight() {
  audio.unlock();
  started = true;
  paused = false;
  titleOverlay.classList.add('hidden');
  cornerControls.classList.remove('hidden');
  btnFly.textContent = 'RESUME';
  btnReset.classList.remove('hidden');
  paletteBarEl.classList.remove('hidden');
  input.setEnabled(true);
  renderFlightLog();
  syncPaletteButtons();
}

function openMenu() {
  paused = true;
  input.setEnabled(false);
  storage.save(true);
  renderFlightLog();
  syncPaletteButtons();
  titleOverlay.classList.remove('hidden');
}

function relaunch() {
  storage.save(true);
  flight.reset();
  elder.reset(flight.pos);
  scene.resetVisuals(flight);
  startFlight();
}

btnFly.addEventListener('click', startFlight);
btnReset.addEventListener('click', relaunch);
btnMenu.addEventListener('click', () => {
  if (paused) startFlight();
  else openMenu();
});
btnMute.addEventListener('click', () => {
  audio.unlock();
  const muted = audio.toggleMute();
  btnMute.classList.toggle('muted', muted);
  storage.setPrefs({ muted });
});
btnPalette.addEventListener('click', () => {
  applyPalette((scene.paletteIndex + 1) % PALETTES.length, true);
});
btnClearLog?.addEventListener('click', () => {
  if (!clearArmed) {
    clearArmed = true;
    btnClearLog.textContent = 'tap again to clear';
    btnClearLog.classList.add('armed');
    return;
  }
  storage.resetAll();
  flight.unlocked = new Set();
  elder.tier = 0;
  manualPalettePicked = false;
  applyPalette(0, false);
  renderFlightLog();
});

paletteBarEl.addEventListener('click', (e) => {
  const btn = e.target.closest('.pal-btn');
  if (!btn) return;
  applyPalette(Number(btn.dataset.palette), true);
});

window.addEventListener('pagehide', () => storage.save(true));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) storage.save(true);
});

// Show Flight Log immediately on returning title screen if player already has progress
renderFlightLog();
syncPaletteButtons();

window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && started) {
    e.preventDefault();
    if (paused) startFlight();
    else openMenu();
  } else if (e.code === 'KeyM' && !e.repeat) {
    audio.unlock();
    const muted = audio.toggleMute();
    btnMute.classList.toggle('muted', muted);
    storage.setPrefs({ muted });
  } else if (e.code === 'KeyC' && !e.repeat) {
    applyPalette((scene.paletteIndex + 1) % PALETTES.length, true);
  } else if (e.code === 'KeyR' && started && !paused && !e.repeat) {
    relaunch();
  }
});

// --- Whisper-faint Edge Wing Guides (fades away cleanly in flight) ---
function resizeGuides() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  guidesCanvas.width = Math.floor(window.innerWidth * dpr);
  guidesCanvas.height = Math.floor(window.innerHeight * dpr);
  guidesCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

window.addEventListener('resize', () => {
  scene.handleResize();
  resizeGuides();
});
resizeGuides();

function drawWingGuides() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  guidesCtx.clearRect(0, 0, w, h);

  if (!started || paused) return;

  // Fade gently after the player has been flying for a few seconds, brighten slightly while touching
  const introAlpha = Math.max(0, 1 - flightElapsed / 14) * 0.28;
  const activeAlphaL = input.leftActive ? 0.34 : 0.06;
  const activeAlphaR = input.rightActive ? 0.34 : 0.06;
  const alphaL = Math.max(introAlpha, activeAlphaL);
  const alphaR = Math.max(introAlpha, activeAlphaR);

  const isCyber = (flight.transcendence || 0) > 0.35;
  const isDark = Boolean(PALETTES[scene.paletteIndex].darkTheme) || isCyber;
  const strokeRgb = isCyber ? '0, 245, 255' : (isDark ? '244, 239, 230' : '24, 28, 34');

  const topY = h * 0.16;
  const botY = h * 0.86;
  const neutralY = h * 0.56;
  const margin = Math.max(22, w * 0.038);

  const wingToY = (val) => {
    if (val >= 0) return neutralY - val * (neutralY - topY);
    return neutralY - val * (botY - neutralY);
  };

  const drawRail = (x, val, retract, alpha, isLeft) => {
    guidesCtx.save();
    // Subtle diegetic cue: rail gently tints warm amber only when wings get tired
    const tired = Math.max(0, (0.55 - flight.energy) / 0.55);
    const boostAlpha = Math.max(alpha, tired * 0.42, retract * 0.35);
    guidesCtx.strokeStyle = tired > 0.15
      ? `rgba(217, 107, 43, ${(boostAlpha + 0.12).toFixed(3)})`
      : `rgba(${strokeRgb}, ${boostAlpha.toFixed(3)})`;
    guidesCtx.fillStyle = `rgba(${strokeRgb}, ${Math.min(0.68, boostAlpha * 1.45).toFixed(3)})`;
    guidesCtx.lineWidth = 1.5;
    guidesCtx.lineCap = 'round';

    // Subtle curved thumb arc along outer screen margin
    const curve = isLeft ? 10 : -10;
    guidesCtx.beginPath();
    guidesCtx.moveTo(x, topY);
    guidesCtx.quadraticCurveTo(x + curve, neutralY, x, botY);
    guidesCtx.stroke();

    // Subtle wing-freshness segment along lower-to-upper rail when effort is spent
    if (flight.energy < 0.92) {
      const energyTop = botY - (botY - topY) * flight.energy;
      guidesCtx.save();
      guidesCtx.strokeStyle = tired > 0.2
        ? `rgba(217, 107, 43, ${(0.35 + tired * 0.35).toFixed(3)})`
        : `rgba(${strokeRgb}, ${(boostAlpha * 1.3).toFixed(3)})`;
      guidesCtx.lineWidth = 3.0;
      guidesCtx.beginPath();
      guidesCtx.moveTo(x, botY);
      guidesCtx.lineTo(x, energyTop);
      guidesCtx.stroke();
      guidesCtx.restore();
    }

    // Faint neutral glide tick
    guidesCtx.beginPath();
    guidesCtx.moveTo(x + curve * 0.5 - 4, neutralY);
    guidesCtx.lineTo(x + curve * 0.5 + 4, neutralY);
    guidesCtx.stroke();

    // Current wing position marker (slides inward toward center as thumb pinches to fold wing!)
    const dir = isLeft ? 1 : -1;
    const py = wingToY(val);
    const t = (py - topY) / Math.max(1, botY - topY);
    const pinchOffset = dir * retract * Math.min(48, w * 0.065);
    const px = x + 2 * (1 - t) * t * curve + pinchOffset;
    guidesCtx.beginPath();
    guidesCtx.arc(px, py, 4.5, 0, Math.PI * 2);
    guidesCtx.fill();

    // Subtle wing-bar indicator pointing inward (visibly shortens as you retract/fold!)
    const barLen = 15 * (1 - retract * 0.6);
    guidesCtx.beginPath();
    guidesCtx.moveTo(px, py);
    guidesCtx.lineTo(px + dir * barLen, py - val * 5);
    guidesCtx.stroke();

    guidesCtx.restore();
  };

  drawRail(margin, flight.wingL, flight.retractL || 0, alphaL, true);
  drawRail(w - margin, flight.wingR, flight.retractR || 0, alphaR, false);

  // Hairline golden slipstream resonance arc at top edge ONLY while chasing the Elder
  if (elder.state === 'running' && elder.sync > 0.02) {
    const barW = Math.min(220, w * 0.28);
    const bx = (w - barW) * 0.5;
    const by = 14;
    guidesCtx.save();
    guidesCtx.strokeStyle = `rgba(${strokeRgb}, 0.18)`;
    guidesCtx.lineWidth = 2;
    guidesCtx.lineCap = 'round';
    guidesCtx.beginPath();
    guidesCtx.moveTo(bx, by);
    guidesCtx.lineTo(bx + barW, by);
    guidesCtx.stroke();

    guidesCtx.strokeStyle = elder.inWake ? 'rgba(242, 185, 75, 0.92)' : 'rgba(242, 185, 75, 0.58)';
    guidesCtx.lineWidth = elder.inWake ? 3 : 2;
    guidesCtx.beginPath();
    guidesCtx.moveTo(bx, by);
    guidesCtx.lineTo(bx + barW * elder.sync, by);
    guidesCtx.stroke();
    guidesCtx.restore();
  }
}

// --- Main Animation Loop ---
let lastTime = performance.now();

function loop(now) {
  const dt = Math.min(0.05, Math.max(0.004, (now - lastTime) / 1000));
  lastTime = now;

  if (document.hidden) return;

  const isFlying = started && !paused;

  if (isFlying) {
    flightElapsed += dt;
    autoSaveTimer += dt;
    elder.update(dt, flight, scene.worldQuery);
    flight.update(dt, input, scene.worldQuery, {
      active: elder.inWake,
      strength: elder.wakeStrength
    });

    // Continuously sample distance, time, personal records & visited biomes
    storage.sampleFlight(dt, flight, scene.getBiomeAt(flight.pos.x, flight.pos.z));
    if (autoSaveTimer >= 4.0) {
      autoSaveTimer = 0;
      storage.save();
    }

    // Handle flight events (audio, splash FX, breakthroughs, & persistent totals)
    const events = flight.consumeEvents();
    for (const ev of events) {
      if (ev.type === 'flap') {
        audio.playFlap(ev.strength, ev.fatigue || 0);
      } else if (ev.type === 'water_stroke') {
        scene.spawnSpray(ev.x, ev.y + 0.3, ev.z, (Math.random() - 0.5) * 6, 3.2, (Math.random() - 0.5) * 6, 1.0, 0.55);
      } else if (ev.type === 'splash') {
        audio.playSplash();
        scene.spawnSplashBurst(ev.x, ev.y, ev.z);
        chainCount = 0;
      } else if (ev.type === 'bump') {
        audio.playBump();
      } else if (ev.type === 'arch') {
        audio.playArchChime();
        storage.increment('arches');
        storage.save(true);
        showFeat('Arch Threaded', `×${storage.data.totals.arches}`, false);
      } else if (ev.type === 'passage') {
        audio.playPassageChime(ev.kind);
        storage.increment('interiors');
        storage.save(true);
        showFeat(ev.label || 'Passage', `×${storage.data.totals.interiors}`, false);
      } else if (ev.type === 'perch') {
        audio.playPerchSettle();
        storage.increment('perches');
        storage.save(true);
        showFeat('Perched', ev.label || 'spire', true);
      } else if (ev.type === 'bell_ring') {
        audio.playSeaBell();
        scene.triggerBellRing(ev.bell);
        storage.increment('bells');
        storage.save(true);
        showFeat('Iron Bell', `×${storage.data.totals.bells}`, false);
      } else if (ev.type === 'streamer_graze') {
        audio.playStreamerSnap();
        scene.triggerStreamerBurst(ev.x, ev.y, ev.z, ev.streamer);
        storage.increment('streamers');
        showFeat('Pennants', '', true);
      } else if (ev.type === 'fish_catch') {
        audio.playFishCatch();
        scene.triggerFishCatch(ev.boilId, ev.x, ev.y, ev.z, flight.pos, flight.yaw);
        storage.increment('fish');
        storage.save(true);
        showFeat('Silver Catch', `×${storage.data.totals.fish}`, false);
      } else if (ev.type === 'barrel_roll_start') {
        audio.playBarrelRoll();
      } else if (ev.type === 'barrel_roll_done') {
        storage.increment('rolls');
        storage.save(true);
        showFeat('Barrel Roll', `×${storage.data.totals.rolls}`, true);
      } else if (ev.type === 'skim_tick') {
        showFeat('Wave Skim', `${ev.seconds.toFixed(1)}s`, true);
      } else if (ev.type === 'stoop_pullout') {
        showFeat('Stoop', `${ev.speedKt} kt`, true);
      } else if (ev.type === 'updraft_climb') {
        showFeat('Updraft Climb', `+${ev.gainedM}m`, true);
      } else if (ev.type === 'cloud_break') {
        showFeat('Above the Clouds', '', true);
      } else if (ev.type === 'transcend_enter') {
        audio.playTranscendEnter();
        showFeat('Being There', 'cyberspace', false);
      } else if (ev.type === 'phase_rock') {
        audio.playPhaseThrough();
        scene.spawnSplashBurst(ev.x, ev.y, ev.z);
        storage.increment('phases');
        storage.save(true);
        showFeat('Phase Through', `×${storage.data.totals.phases}`, false);
      } else if (ev.type === 'whale_song') {
        audio.playWhaleSong();
        storage.increment('whales');
        showFeat('Leviathan', '', false);
      } else if (ev.type === 'breakthrough') {
        audio.playBreakthrough();
        storage.unlockBreakthrough(ev.breakthrough.id);
        queueWhisper(ev.breakthrough.title, ev.breakthrough.line);
        if (ev.breakthrough.palette !== null && !manualPalettePicked) {
          applyPalette(ev.breakthrough.palette, false);
        }
      }
    }

    // Handle autonomous Elder events
    const elderEvents = elder.consumeEvents();
    for (const ev of elderEvents) {
      if (ev.type === 'elder_engage') {
        audio.playGullCall(false);
      } else if (ev.type === 'elder_relocated') {
        scene.resetElderRibbons();
      } else if (ev.type === 'elder_complete') {
        audio.playBreakthrough();
        audio.playGullCall(true);
        storage.recordElderComplete(elder.tier);
        queueWhisper(ev.tierInfo.whisperTitle, ev.tierInfo.whisperLine);
        if (ev.tierInfo.palette !== null && !manualPalettePicked) {
          applyPalette(ev.tierInfo.palette, false);
        }
      }
    }

    // Show subtle takeoff/launch hint only when bobbing on waves or perched
    if (flight.inWater) {
      takeoffHint.textContent = 'sweep both thumbs down (or space) to launch';
      takeoffHint.classList.remove('hidden');
    } else if (flight.perched) {
      takeoffHint.textContent = 'flap to launch · hold low (or shift) to dive off';
      takeoffHint.classList.remove('hidden');
    } else {
      takeoffHint.classList.add('hidden');
    }
  } else {
    takeoffHint.classList.add('hidden');
  }

  // Keep top whispers & ghost controls crisp white during dark palettes OR Neuromancer Transcendence!
  const cyberDark = (flight.transcendence || 0) > 0.35;
  document.body.classList.toggle('theme-dark', Boolean(PALETTES[scene.paletteIndex].darkTheme) || cyberDark);

  scene.update(dt, flight, !started, elder);
  audio.update(flight, isFlying, elder);
  drawWingGuides();
}

// Expose lightweight debug handle for inspection
window.__GAVINA__ = { flight, elder, storage, input, scene, audio, startFlight, applyPalette };

scene.renderer.setAnimationLoop(loop);
