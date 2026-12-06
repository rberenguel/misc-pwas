import { WingInput } from './input.js';
import { FlightEngine, BREAKTHROUGHS } from './flight.js';
import { GavinaScene, PALETTES } from './scene.js';
import { FlightAudio } from './audio.js';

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
const breakthroughListEl = document.getElementById('breakthrough-list');
const paletteBarEl = document.getElementById('palette-bar');
const whisperLayer = document.getElementById('whisper-layer');
const whisperTitle = document.getElementById('whisper-title');
const whisperLine = document.getElementById('whisper-line');
const takeoffHint = document.getElementById('takeoff-hint');
const multitouchNote = document.getElementById('multitouch-note');
const updateBanner = document.getElementById('update-banner');
const updateLink = document.getElementById('update-link');
const updateClose = document.getElementById('update-close');

const scene = new GavinaScene(sceneCanvas);
const flight = new FlightEngine();
const input = new WingInput(stageEl);
const audio = new FlightAudio();

let started = false;
let paused = true;
let manualPalettePicked = false;
let flightElapsed = 0;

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

function renderBreakthroughJournal() {
  if (!breakthroughListEl) return;
  breakthroughListEl.innerHTML = '';
  for (const bt of BREAKTHROUGHS) {
    const chip = document.createElement('span');
    const isUnlocked = flight.unlocked.has(bt.id);
    chip.className = 'bt-chip' + (isUnlocked ? ' unlocked' : '');
    chip.textContent = isUnlocked ? bt.title : '· · ·';
    breakthroughListEl.appendChild(chip);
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
  breakthroughListEl.classList.remove('hidden');
  paletteBarEl.classList.remove('hidden');
  input.setEnabled(true);
  renderBreakthroughJournal();
  syncPaletteButtons();
}

function openMenu() {
  paused = true;
  input.setEnabled(false);
  renderBreakthroughJournal();
  syncPaletteButtons();
  titleOverlay.classList.remove('hidden');
}

function relaunch() {
  flight.reset();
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
});
btnPalette.addEventListener('click', () => {
  applyPalette((scene.paletteIndex + 1) % PALETTES.length, true);
});

paletteBarEl.addEventListener('click', (e) => {
  const btn = e.target.closest('.pal-btn');
  if (!btn) return;
  applyPalette(Number(btn.dataset.palette), true);
});

window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && started) {
    e.preventDefault();
    if (paused) startFlight();
    else openMenu();
  } else if (e.code === 'KeyM' && !e.repeat) {
    audio.unlock();
    const muted = audio.toggleMute();
    btnMute.classList.toggle('muted', muted);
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

  const isDark = Boolean(PALETTES[scene.paletteIndex].darkTheme);
  const strokeRgb = isDark ? '244, 239, 230' : '24, 28, 34';

  const topY = h * 0.16;
  const botY = h * 0.86;
  const neutralY = h * 0.56;
  const margin = Math.max(22, w * 0.038);

  const wingToY = (val) => {
    if (val >= 0) return neutralY - val * (neutralY - topY);
    return neutralY - val * (botY - neutralY);
  };

  const drawRail = (x, val, alpha, isLeft) => {
    guidesCtx.save();
    guidesCtx.strokeStyle = `rgba(${strokeRgb}, ${alpha.toFixed(3)})`;
    guidesCtx.fillStyle = `rgba(${strokeRgb}, ${Math.min(0.65, alpha * 1.45).toFixed(3)})`;
    guidesCtx.lineWidth = 1.5;
    guidesCtx.lineCap = 'round';

    // Subtle curved thumb arc along outer screen margin
    const curve = isLeft ? 10 : -10;
    guidesCtx.beginPath();
    guidesCtx.moveTo(x, topY);
    guidesCtx.quadraticCurveTo(x + curve, neutralY, x, botY);
    guidesCtx.stroke();

    // Faint neutral glide tick
    guidesCtx.beginPath();
    guidesCtx.moveTo(x + curve * 0.5 - 4, neutralY);
    guidesCtx.lineTo(x + curve * 0.5 + 4, neutralY);
    guidesCtx.stroke();

    // Current wing position marker
    const py = wingToY(val);
    const t = (py - topY) / Math.max(1, botY - topY);
    const px = x + 2 * (1 - t) * t * curve;
    guidesCtx.beginPath();
    guidesCtx.arc(px, py, 4.5, 0, Math.PI * 2);
    guidesCtx.fill();

    // Subtle wing-bar indicator pointing inward
    const dir = isLeft ? 1 : -1;
    guidesCtx.beginPath();
    guidesCtx.moveTo(px, py);
    guidesCtx.lineTo(px + dir * 14, py - val * 5);
    guidesCtx.stroke();

    guidesCtx.restore();
  };

  drawRail(margin, flight.wingL, alphaL, true);
  drawRail(w - margin, flight.wingR, alphaR, false);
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
    flight.update(dt, input, scene.worldQuery);

    // Handle flight events (audio, splash FX, breakthroughs)
    const events = flight.consumeEvents();
    for (const ev of events) {
      if (ev.type === 'flap') {
        audio.playFlap(ev.strength);
      } else if (ev.type === 'splash') {
        audio.playSplash();
        scene.spawnSplashBurst(ev.x, ev.y, ev.z);
      } else if (ev.type === 'bump') {
        audio.playBump();
      } else if (ev.type === 'arch') {
        audio.playArchChime();
      } else if (ev.type === 'breakthrough') {
        audio.playBreakthrough();
        queueWhisper(ev.breakthrough.title, ev.breakthrough.line);
        if (ev.breakthrough.palette !== null && !manualPalettePicked) {
          applyPalette(ev.breakthrough.palette, false);
        }
      }
    }

    // Show subtle takeoff hint only when bobbing in waves
    takeoffHint.classList.toggle('hidden', !flight.inWater);
  } else {
    takeoffHint.classList.add('hidden');
  }

  scene.update(dt, flight, !started);
  audio.update(flight, isFlying);
  drawWingGuides();
}

// Expose lightweight debug handle for inspection
window.__GAVINA__ = { flight, input, scene, audio, startFlight, applyPalette };

scene.renderer.setAnimationLoop(loop);
