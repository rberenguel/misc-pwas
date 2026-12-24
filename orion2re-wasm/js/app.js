import {
  clearStoredAssets,
  formatBytes,
  ingestFiles,
  listStoredAssets,
  validateStoredAssets,
} from './assets.js';
import { setupTouchUX } from './touch.js';

const launcherEl = document.getElementById('launcher');
const stageEl = document.getElementById('stage');
const canvasEl = document.getElementById('canvas');
const coiBanner = document.getElementById('coi-banner');
const assetSummaryEl = document.getElementById('asset-summary');
const validationChipsEl = document.getElementById('validation-chips');
const dropzoneEl = document.getElementById('dropzone');
const inputFolder = document.getElementById('input-folder');
const inputFiles = document.getElementById('input-files');
const clearBtn = document.getElementById('btn-clear-assets');
const launchBtn = document.getElementById('btn-launch');
const skipIntroChk = document.getElementById('chk-skip-intro');
const progressWrap = document.getElementById('upload-progress');
const progressBar = document.getElementById('upload-progress-bar');
const bootLogEl = document.getElementById('boot-log');
const toastEl = document.getElementById('toast');

let storedEntries = [];
let wasmModule = null;
let toastTimer = null;

function log(line, isErr = false) {
  const ts = new Date().toLocaleTimeString();
  const formatted = `[${ts}] ${line}`;
  if (isErr) console.error(formatted);
  else console.log(formatted);
  bootLogEl.textContent += formatted + '\n';
  bootLogEl.scrollTop = bootLogEl.scrollHeight;
  const liveLog = document.getElementById('live-log-pre');
  if (liveLog) {
    liveLog.textContent += formatted + '\n';
    liveLog.scrollTop = liveLog.scrollHeight;
  }
}

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.add('hidden'), 1500);
}

function resumeAllAudioContexts() {
  const contexts = window.__orion2AudioContexts;
  if (!contexts) return;
  for (const ctx of contexts) {
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  }
}

window.addEventListener('pointerdown', resumeAllAudioContexts, { passive: true });
window.addEventListener('touchstart', resumeAllAudioContexts, { passive: true });
window.addEventListener('keydown', resumeAllAudioContexts, { passive: true });

async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  try {
    const reloadForCoi = () => {
      if (!window.crossOriginIsolated && !sessionStorage.getItem('orion2re-coi-reloaded')) {
        sessionStorage.setItem('orion2re-coi-reloaded', '1');
        window.location.reload();
      }
    };
    navigator.serviceWorker.addEventListener('controllerchange', reloadForCoi);
    const reg = await navigator.serviceWorker.register('./sw.js', { scope: './' });
    if (!window.crossOriginIsolated) {
      coiBanner.classList.remove('hidden');
      if (reg.active) reloadForCoi();
    }
  } catch (err) {
    log(`Service Worker registration skipped: ${err.message}`);
  }
}

async function refreshAssetState() {
  storedEntries = await listStoredAssets();
  const report = validateStoredAssets(storedEntries);

  if (report.count === 0) {
    assetSummaryEl.textContent = 'No MOO2 assets stored yet';
  } else {
    assetSummaryEl.textContent = `${report.count} files (${formatBytes(report.totalBytes)})`;
  }

  validationChipsEl.innerHTML = '';
  for (const item of report.status) {
    const span = document.createElement('span');
    span.className = `chip ${item.present ? 'ok' : 'missing'}`;
    span.textContent = `${item.present ? '✓' : '✗'} ${item.name}`;
    validationChipsEl.appendChild(span);
  }

  launchBtn.disabled = !report.ready || !window.crossOriginIsolated;
}

async function handleFileSelection(files) {
  if (!files || files.length === 0) return;
  progressWrap.classList.remove('hidden');
  progressBar.style.width = '5%';
  try {
    const count = await ingestFiles(files, (ratio) => {
      progressBar.style.width = `${Math.max(5, Math.round(ratio * 100))}%`;
    });
    log(`Stored ${count} MOO2 asset file(s) in IndexedDB.`);
    await refreshAssetState();
  } catch (err) {
    log(`Asset import failed: ${err.message}`);
    alert(`Asset import failed: ${err.message}`);
  } finally {
    setTimeout(() => {
      progressWrap.classList.add('hidden');
      progressBar.style.width = '0%';
    }, 300);
  }
}

inputFolder.addEventListener('change', (e) => handleFileSelection(e.target.files));
inputFiles.addEventListener('change', (e) => handleFileSelection(e.target.files));

dropzoneEl.addEventListener('dragover', (e) => {
  e.preventDefault();
  dropzoneEl.classList.add('dragover');
});
dropzoneEl.addEventListener('dragleave', () => dropzoneEl.classList.remove('dragover'));
dropzoneEl.addEventListener('drop', (e) => {
  e.preventDefault();
  dropzoneEl.classList.remove('dragover');
  handleFileSelection(e.dataTransfer?.files);
});

clearBtn.addEventListener('click', async () => {
  await clearStoredAssets();
  log('Cleared stored MOO2 assets from IndexedDB.');
  await refreshAssetState();
});

function ensureDirTree(FS, fullPath) {
  const parts = fullPath.split('/').filter(Boolean);
  let cur = '';
  for (const part of parts) {
    cur += '/' + part;
    if (!FS.analyzePath(cur).exists) {
      FS.mkdir(cur);
    }
  }
}

async function fetchToVfs(FS, url, vfsPath) {
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`Failed to fetch ${url} (${resp.status})`);
  }
  const bytes = new Uint8Array(await resp.arrayBuffer());
  const dir = vfsPath.slice(0, vfsPath.lastIndexOf('/'));
  if (dir) ensureDirTree(FS, dir);
  FS.writeFile(vfsPath, bytes);
}

function syncIdbfs(FS, populate) {
  return new Promise((resolve, reject) => {
    FS.syncfs(populate, (err) => {
      if (err) reject(err);
      else resolve();
    });
  });
}

async function launchGame() {
  resumeAllAudioContexts();
  launchBtn.disabled = true;
  launchBtn.textContent = 'Loading WASM engine…';
  log('Loading ./wasm/orion2re.js …');

  try {
    const modFactory = (await import('../wasm/orion2re.js')).default;
    wasmModule = await modFactory({
      canvas: canvasEl,
      locateFile: (path) => new URL(`../wasm/${path}`, import.meta.url).href,
      print: (text) => log(text, false),
      printErr: (text) => log(`[err] ${text}`, true),
    });

    const { FS, IDBFS } = wasmModule;

    // 1. Mount persistent /user directory backed by IDBFS
    ensureDirTree(FS, '/user');
    FS.mount(IDBFS, {}, '/user');
    await syncIdbfs(FS, true);
    log('Mounted persistent /user (IDBFS).');

    // 2. Load Orion2 Redone runtime data & built-in mods into /data
    ensureDirTree(FS, '/data/mods');
    const BUILTIN_MODS = [
      'basic.zip',
      'ice-x.zip',
      'ice.zip',
      'improved-mp.zip',
      'improved.zip',
      'melee.zip',
      'mirror_exhw.zip',
      'mirror_hw.zip',
      'mirror.zip',
      'randtech.zip',
      'treeless.zip',
      'v120.zip',
      'vdc-gm3.zip',
    ];
    await Promise.all([
      fetchToVfs(FS, new URL('../data/base.zip', import.meta.url).href, '/data/base.zip'),
      fetchToVfs(FS, new URL('../data/orion2re.cfg', import.meta.url).href, '/data/orion2re.cfg'),
      ...BUILTIN_MODS.map((mod) =>
        fetchToVfs(FS, new URL(`../data/mods/${mod}`, import.meta.url).href, `/data/mods/${mod}`)
      ),
    ]);
    log(`Loaded /data/base.zip, orion2re.cfg, and ${BUILTIN_MODS.length} built-in mods.`);

    // 3. Populate /game with user-provided MOO2 1.31 assets from IndexedDB
    ensureDirTree(FS, '/game');
    for (const entry of storedEntries) {
      const target = `/game/${entry.path}`;
      const dir = target.slice(0, target.lastIndexOf('/'));
      if (dir) ensureDirTree(FS, dir);
      FS.writeFile(target, entry.data);
    }
    log(`Populated /game with ${storedEntries.length} MOO2 files.`);

    launcherEl.classList.add('hidden');
    stageEl.classList.remove('hidden');

    const args = ['-data-dir', '/data', '-game-dir', '/game', '-write-dir', '/user', '-no-dialog', '-log'];
    if (skipIntroChk.checked) args.push('-skip-intro');

    log(`Starting orion2re ${args.join(' ')}`);
    const rc = wasmModule.callMain(args);
    log(`callMain returned: ${rc}`);
  } catch (err) {
    if (err === 'unwind') {
      log('Emscripten main loop active (unwind).');
      return;
    }
    log(`Launch failed: ${err?.message || err}`, true);
    document.getElementById('live-log-panel')?.classList.remove('hidden');
    launchBtn.textContent = 'Launch Orion2 Redone';
    launchBtn.disabled = false;
  }
}

launchBtn.addEventListener('click', launchGame);

const liveLogPanel = document.getElementById('live-log-panel');
document.getElementById('tb-log')?.addEventListener('click', () => {
  liveLogPanel?.classList.toggle('hidden');
});
document.getElementById('live-log-close')?.addEventListener('click', () => {
  liveLogPanel?.classList.add('hidden');
});

setupTouchUX({
  canvas: canvasEl,
  onUserGesture: resumeAllAudioContexts,
  onToast: showToast,
  onSyncSaves: async () => {
    if (!wasmModule?.FS) return;
    try {
      await syncIdbfs(wasmModule.FS, false);
      showToast('Saves synced to IndexedDB');
    } catch (err) {
      showToast(`Sync failed: ${err.message}`);
    }
  },
});

if (!window.crossOriginIsolated) {
  coiBanner.classList.remove('hidden');
}

registerServiceWorker();
refreshAssetState();
