import { DuelScene } from './scene.js';
import { DuelInput } from './input.js';
import { CombatEngine } from './combat.js';
import { SoundEngine } from './audio.js';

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
const staminaFillEl = document.getElementById('stamina-fill');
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
const statKills = document.getElementById('stat-kills');
const statParries = document.getElementById('stat-parries');
const statTime = document.getElementById('stat-time');
const recKillsEl = document.getElementById('rec-kills');
const recParriesEl = document.getElementById('rec-parries');
const recTimeEl = document.getElementById('rec-time');
const btnMute = document.getElementById('btn-mute');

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
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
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
  },
  onStep(intensity) {
    sound.playStep(intensity);
  },
  onParry(quality) {
    const isPerfect = quality === 'perfect' || quality === true;
    const isHeavy = quality === 'heavy';
    sound.playParry(quality);
    const pt = scene.getClashPoint(combat);
    scene.sparks.burst(pt, isPerfect ? 46 : isHeavy ? 32 : 20, isPerfect ? 'parry' : 'block');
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
  onNextWarrior() {
    scene.clearEnemyScars();
    sound.playGlint();
  },
  onEnemyHit(isLethal, x, z, dirX, dirZ, slashAngle = 0.5) {
    sound.playCut(isLethal);
    const pt = scene.getClashPoint(combat);
    scene.sparks.burst(pt, isLethal ? 28 : 7, 'blood');
    scene.addBloodSplatter(x, z, dirX, dirZ, isLethal ? 1.25 : 0.42);
    if (isLethal) {
      const yaw = Math.atan2(combat.player.x - x, combat.player.z - z);
      scene.spawnSlicedMantle(x, z, yaw, slashAngle);
      addClashFlash(window.innerWidth * 0.5, window.innerHeight * 0.42, 110, '#ff9d7a');
      vibrate([26, 18, 30]);
      showFiveRingsQuote();
    } else {
      scene.addGlanceScar(slashAngle);
      vibrate(16);
    }
  },
  onPlayerHit(x, z, dirX, dirZ) {
    if (combat.player.maxStamina <= 0) {
      sound.playDeath();
    } else {
      sound.playCut(true);
    }
    scene.addBloodSplatter(x, z, dirX, dirZ, 0.95);
    flashVignette('hit');
    vibrate([45, 25, 45]);
  },
  onCallout(jp, tone) {
    showCallout(jp, tone);
  },
  onDuelEnd() {
    sound.playTaiko();
    showResult();
    input.setEnabled(false);
  }
});

const input = new DuelInput(shellEl, {
  onSlash(slash) {
    combat.playerSlash(slash);
  },
  onThrust(pos) {
    combat.playerThrust(pos);
  },
  onDash(sx, fy) {
    combat.playerDash(sx, fy);
  }
});

function startDuel() {
  sound.unlock();
  combat.reset();
  scene.setOpponentStyle({ armorColor: 0x20293d, accentColor: 0xd4a44a });

  killCountEl.textContent = '0';
  updateHud();

  menuOverlay.classList.add('hidden');
  resultOverlay.classList.add('hidden');
  hudTop.classList.remove('hidden');
  hudPlayer.classList.remove('hidden');
  footworkZone.classList.remove('hidden');

  combat.start();
  input.setEnabled(true);
  sound.playTaiko();
}

function showMenu() {
  combat.active = false;
  input.setEnabled(false);
  menuOverlay.classList.remove('hidden');
  resultOverlay.classList.add('hidden');
  hudTop.classList.add('hidden');
  hudPlayer.classList.add('hidden');
  footworkZone.classList.add('hidden');
}

function showResult() {
  const run = {
    id: Date.now() + Math.random(),
    kills: combat.kills,
    parries: combat.stats.parries,
    time: Number(combat.elapsed.toFixed(1))
  };
  statKills.textContent = String(run.kills);
  statParries.textContent = String(run.parries);
  statTime.textContent = `${run.time.toFixed(1)}s`;
  saveAndRenderRecords(run);
  resultOverlay.classList.remove('hidden');
}

document.getElementById('btn-start').addEventListener('click', startDuel);
document.getElementById('btn-rematch').addEventListener('click', startDuel);
document.getElementById('btn-menu').addEventListener('click', showMenu);

btnMute.addEventListener('click', () => {
  sound.setMuted(!sound.muted);
  btnMute.textContent = sound.muted ? '🔇' : '🔊';
});

let heartbeatTimer = 0;

function updateHud(dt = 0.016) {
  if (!combat.active) {
    if (bleedVignetteEl) bleedVignetteEl.style.opacity = '0';
    return;
  }
  const p = combat.player;
  killCountEl.textContent = String(combat.kills);
  staminaFillEl.style.width = `${Math.max(0, Math.min(100, p.stamina))}%`;
  staminaFillEl.classList.toggle('low', p.stamina < 32);
  staminaBleedEl.style.width = `${Math.max(0, Math.min(100, 100 - p.maxStamina))}%`;

  // Persistent peripheral crimson darkening + heartbeat/breathing when winded or bloodied
  const bloodLoss = Math.max(0, 1 - p.maxStamina / 100);
  const lowStam = Math.max(0, 1 - p.stamina / 35);
  const distress = Math.max(bloodLoss, lowStam * 0.8);

  if (bleedVignetteEl) {
    const baseOpacity = bloodLoss > 0.18 ? (bloodLoss - 0.18) * 0.82 : 0;
    const pulse = distress > 0.45 ? Math.sin(performance.now() * 0.0065) * 0.1 * distress : 0;
    bleedVignetteEl.style.opacity = String(Math.max(0, Math.min(0.85, baseOpacity + pulse)));
  }

  if (!combat.finished && distress > 0.42) {
    heartbeatTimer -= dt;
    if (heartbeatTimer <= 0) {
      sound.playHeartbeat(distress);
      heartbeatTimer = Math.max(0.58, 1.18 - distress * 0.55);
    }
  } else {
    heartbeatTimer = 0.2;
  }
}

function drawFxOverlay(dt, now) {
  const w = window.innerWidth;
  const h = window.innerHeight;
  fxCtx.clearRect(0, 0, w, h);

  // 1. Subtle steel-glint telegraph (reads the 3D blade windup rather than a loud arcade line)
  const e = combat.enemy;
  if (combat.active && e.currentAttack && (e.state === 'windup' || e.state === 'strike')) {
    const atk = e.currentAttack;
    const t = e.state === 'windup' ? e.stateT : 1;
    if (t > 0.44) {
      const cx = w * 0.5;
      const cy = h * 0.42;
      const alpha = e.state === 'strike'
        ? (1 - e.stateT) * 0.45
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
  }

  // 2. Player live swipe ink trail
  input.pruneTrail(now);
  const trail = input.trail;
  if (trail.length >= 2) {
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

  // 3. Clash star flashes
  for (let i = clashFlashes.length - 1; i >= 0; i--) {
    const f = clashFlashes[i];
    f.life -= dt;
    if (f.life <= 0) {
      clashFlashes.splice(i, 1);
      continue;
    }
    const t = f.life / f.maxLife;
    const r = f.size * (1.35 - t * 0.5);
    fxCtx.save();
    fxCtx.globalAlpha = t;
    fxCtx.strokeStyle = f.color;
    fxCtx.lineWidth = 3 * t;
    fxCtx.beginPath();
    fxCtx.moveTo(f.x - r, f.y);
    fxCtx.lineTo(f.x + r, f.y);
    fxCtx.moveTo(f.x, f.y - r);
    fxCtx.lineTo(f.x, f.y + r);
    fxCtx.moveTo(f.x - r * 0.65, f.y - r * 0.65);
    fxCtx.lineTo(f.x + r * 0.65, f.y + r * 0.65);
    fxCtx.moveTo(f.x + r * 0.65, f.y - r * 0.65);
    fxCtx.lineTo(f.x - r * 0.65, f.y + r * 0.65);
    fxCtx.stroke();
    fxCtx.restore();
  }
}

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

let lastTime = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  combat.update(dt, input);
  scene.updateVisuals(dt, combat);
  updateHud(dt);
  drawFxOverlay(dt, now);
}

requestAnimationFrame(loop);
