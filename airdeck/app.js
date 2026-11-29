import { GAMES } from './games.js';
import {
  SELPHY_W,
  SELPHY_H,
  SELPHY_PX_W,
  SELPHY_PX_H,
  A4_W,
  A4_H,
  renderStandaloneCardSvg,
  renderSelphySheets,
  renderA4DuplexSheets,
  renderA4BifoldSheets,
  svgToPngBlob,
} from './renderer.js';

const STORAGE_SCALE_KEY = 'airdeck_selphy_scale_pct';
const savedScalePct = Number(localStorage.getItem(STORAGE_SCALE_KEY));
const initialScalePct = Number.isFinite(savedScalePct) && savedScalePct >= 92 && savedScalePct <= 102
  ? savedScalePct
  : 97.1; // 50 / 51.5 mm measured on Canon Selphy borderless

const state = {
  format: 'selphy', // 'selphy' | 'a4-duplex' | 'a4-bifold'
  density: 'full',  // 'full' (2 faces) | 'compact' (1 face)
  selectedIds: new Set(GAMES.filter((g) => g.defaultSelected).map((g) => g.id)),
  fontScale: 1.0,
  fourColor: true,
  cutGuides: true,
  calibration: true,
  gap: 0,
  scaleComp: initialScalePct / 100,
  view: 'sheets', // 'sheets' | 'cards'
};

let currentSheets = [];

const $ = (id) => document.getElementById(id);

const FORMAT_HINTS = {
  selphy: '100 × 148 mm postcard (4 cards/sheet). Export 300 DPI PNG and send straight to Canon SELPHY Photo Layout or AirPrint.',
  'a4-duplex': '210 × 297 mm A4 (up to 16 cards/sheet). Page 2 is horizontally mirrored for double-sided printing (Flip on Long Edge).',
  'a4-bifold': '210 × 297 mm A4 (8 games/sheet). Cut each 174 × 32 mm strip and fold along the blue line — no duplex alignment needed.',
};

const DENSITY_HINTS = {
  full: 'Comfortable ~6.4 pt with mini table diagrams. On Selphy, prints 2 cards/game (keep as 2 cards or glue back-to-back).',
  compact: 'Dense ~5.6 pt cheat-sheet on a single 87 × 32 mm face. Fits 4 games on one Canon Selphy photo sheet.',
};

function initGameList() {
  const list = $('game-list');
  list.innerHTML = '';
  for (const g of GAMES) {
    const is2P = g.players === '2P';
    const label = document.createElement('label');
    label.className = 'game-item';
    label.innerHTML = `
      <input type="checkbox" value="${g.id}" ${state.selectedIds.has(g.id) ? 'checked' : ''} />
      <span class="game-dot" style="background:${g.accent}"></span>
      <span class="game-meta">
        <span class="game-name">${g.title}</span>
        <span class="game-sub">${g.subtitle}</span>
      </span>
      <span class="player-badge ${is2P ? 'p2' : 'p1'}">${is2P ? '2P' : '1P'}</span>
    `;
    label.querySelector('input').addEventListener('change', (e) => {
      if (e.target.checked) state.selectedIds.add(g.id);
      else state.selectedIds.delete(g.id);
      render();
    });
    list.appendChild(label);
  }
}

function getSelectedGames() {
  return GAMES.filter((g) => state.selectedIds.has(g.id));
}

function buildRenderData() {
  const games = getSelectedGames();
  const compact = state.density === 'compact';

  const flatCards = [];
  const pairs = [];

  for (const game of games) {
    if (compact) {
      flatCards.push({ game, face: game.compact });
      pairs.push({ game, front: game.compact, back: null });
    } else {
      flatCards.push({ game, face: game.full.front });
      flatCards.push({ game, face: game.full.back });
      pairs.push({ game, front: game.full.front, back: game.full.back });
    }
  }

  return { games, flatCards, pairs, compact };
}

function updateDynamicPageCss() {
  const styleEl = $('dynamic-page-style');
  if (state.format === 'selphy') {
    styleEl.textContent = `@page { size: ${SELPHY_W}mm ${SELPHY_H}mm; margin: 0; }`;
  } else {
    styleEl.textContent = `@page { size: ${A4_W}mm ${A4_H}mm; margin: 0; }`;
  }
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function downloadSheetPng(sheet, index) {
  const isSelphy = state.format === 'selphy';
  const pxW = isSelphy ? SELPHY_PX_W : Math.round((A4_W / 25.4) * 300);
  const pxH = isSelphy ? SELPHY_PX_H : Math.round((A4_H / 25.4) * 300);
  const blob = await svgToPngBlob(sheet.svg, pxW, pxH);
  const tag = `${state.format}-${state.density}-sheet${index + 1}`;
  downloadBlob(blob, `airdeck-${tag}.png`);
}

function render() {
  const { games, flatCards, pairs, compact } = buildRenderData();

  $('format-hint').textContent = FORMAT_HINTS[state.format];
  $('density-hint').textContent = DENSITY_HINTS[state.density];
  $('selphy-options').classList.toggle('hidden', state.format !== 'selphy');

  const isSelphy = state.format === 'selphy';
  $('btn-export-png').textContent = isSelphy
    ? `Download 300 DPI PNG (${SELPHY_PX_W}×${SELPHY_PX_H})`
    : 'Download 300 DPI PNG(s)';

  const renderOpts = {
    compact,
    fourColor: state.fourColor,
    fontScale: state.fontScale,
    gap: state.gap,
    scaleComp: state.scaleComp,
    showCutGuides: state.cutGuides,
    showCalibration: state.calibration,
  };

  if (games.length === 0) {
    currentSheets = [];
    $('card-count').textContent = '0 cards';
    $('sheets-container').innerHTML = '<div class="empty-state">Select at least one game to generate print sheets.</div>';
    $('cards-container').innerHTML = '<div class="empty-state">No games selected.</div>';
    $('print-root').innerHTML = '';
    $('overflow-banner').classList.add('hidden');
    $('btn-export-png').disabled = true;
    $('btn-print').disabled = true;
    $('btn-export-svg').disabled = true;
    return;
  }

  $('btn-export-png').disabled = false;
  $('btn-print').disabled = false;
  $('btn-export-svg').disabled = false;

  if (state.format === 'selphy') {
    currentSheets = renderSelphySheets(flatCards, renderOpts);
  } else if (state.format === 'a4-duplex') {
    currentSheets = renderA4DuplexSheets(pairs, renderOpts);
  } else {
    currentSheets = renderA4BifoldSheets(pairs, renderOpts);
  }

  $('card-count').textContent = `${flatCards.length} face${flatCards.length === 1 ? '' : 's'} · ${currentSheets.length} sheet${currentSheets.length === 1 ? '' : 's'}`;

  const anyOverflow = currentSheets.some((s) => s.overflow);
  $('overflow-banner').classList.toggle('hidden', !anyOverflow);

  // Render Sheets view
  const sheetsEl = $('sheets-container');
  sheetsEl.innerHTML = '';
  const printRoot = $('print-root');
  printRoot.innerHTML = '';

  currentSheets.forEach((sheet, idx) => {
    const wrap = document.createElement('div');
    wrap.className = 'sheet-wrapper';

    const header = document.createElement('div');
    header.className = 'sheet-header';
    header.innerHTML = `<span>${sheet.label} (${sheet.widthMm} × ${sheet.heightMm} mm)</span>`;

    const dlBtn = document.createElement('button');
    dlBtn.type = 'button';
    dlBtn.className = 'sheet-dl-btn';
    dlBtn.textContent = 'Download PNG';
    dlBtn.addEventListener('click', () => downloadSheetPng(sheet, idx));
    header.appendChild(dlBtn);

    const frame = document.createElement('div');
    frame.className = `sheet-frame ${state.format === 'selphy' ? 'selphy' : 'a4'}`;
    frame.innerHTML = sheet.svg;

    wrap.appendChild(header);
    wrap.appendChild(frame);
    sheetsEl.appendChild(wrap);

    // Populate print root
    const page = document.createElement('div');
    page.className = 'print-page';
    page.innerHTML = sheet.svg;
    printRoot.appendChild(page);
  });

  // Render Card Inspector view
  const cardsEl = $('cards-container');
  cardsEl.innerHTML = '';
  for (const item of flatCards) {
    const { svg, overflow } = renderStandaloneCardSvg(item.game, item.face, renderOpts);
    const box = document.createElement('div');
    box.className = 'card-preview-box';
    box.innerHTML = `
      <div class="card-preview-head">
        <span>${item.game.title} — ${item.face.tag}</span>
        <span class="${overflow ? 'badge-warn' : 'badge-ok'}">${overflow ? 'Overflow' : 'Fits 87×32 mm'}</span>
      </div>
      <div class="card-preview-svg">${svg}</div>
    `;
    cardsEl.appendChild(box);
  }

  updateDynamicPageCss();
}

function bindEvents() {
  // Quick selection presets (Top 4 / All / None)
  $('select-presets').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-select]');
    if (!btn) return;
    const mode = btn.dataset.select;
    if (mode === 'top4') {
      state.selectedIds = new Set(GAMES.filter((g) => g.defaultSelected).map((g) => g.id));
    } else if (mode === '1p') {
      state.selectedIds = new Set(GAMES.filter((g) => g.players !== '2P').map((g) => g.id));
    } else if (mode === '2p') {
      state.selectedIds = new Set(GAMES.filter((g) => g.players === '2P').map((g) => g.id));
    } else if (mode === 'all') {
      state.selectedIds = new Set(GAMES.map((g) => g.id));
    } else {
      state.selectedIds = new Set();
    }
    initGameList();
    render();
  });

  // Format segmented buttons
  $('format-group').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-format]');
    if (!btn) return;
    state.format = btn.dataset.format;
    $('format-group').querySelectorAll('button').forEach((b) => b.classList.toggle('active', b === btn));
    render();
  });

  // Density segmented buttons
  $('density-group').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-density]');
    if (!btn) return;
    state.density = btn.dataset.density;
    $('density-group').querySelectorAll('button').forEach((b) => b.classList.toggle('active', b === btn));
    render();
  });

  // View tabs
  $('view-tabs').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-view]');
    if (!btn) return;
    state.view = btn.dataset.view;
    $('view-tabs').querySelectorAll('button').forEach((b) => b.classList.toggle('active', b === btn));
    $('sheets-container').classList.toggle('hidden', state.view !== 'sheets');
    $('cards-container').classList.toggle('hidden', state.view !== 'cards');
  });

  // Gap toggle
  $('gap-group').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-gap]');
    if (!btn) return;
    state.gap = Number(btn.dataset.gap);
    $('gap-group').querySelectorAll('button').forEach((b) => b.classList.toggle('active', b === btn));
    render();
  });

  // Font scale slider
  $('font-scale').addEventListener('input', (e) => {
    state.fontScale = Number(e.target.value) / 100;
    $('font-scale-val').textContent = `${e.target.value}%`;
    render();
  });

  function applyScalePct(pct, syncMeasured = true) {
    const clamped = Math.min(102, Math.max(92, pct));
    state.scaleComp = clamped / 100;
    $('scale-comp').value = clamped.toFixed(1);
    $('scale-comp-val').textContent = `${clamped.toFixed(1)}%`;
    if (syncMeasured) {
      $('measured-mm').value = (50 / state.scaleComp).toFixed(1);
    }
    try { localStorage.setItem(STORAGE_SCALE_KEY, clamped.toFixed(1)); } catch {}
    render();
  }

  // Sync initial scale UI from saved/default value
  $('scale-comp').value = initialScalePct.toFixed(1);
  $('scale-comp-val').textContent = `${initialScalePct.toFixed(1)}%`;
  $('measured-mm').value = (50 / state.scaleComp).toFixed(1);

  // Scale compensation slider, presets & measured-mm calculator
  $('scale-comp').addEventListener('input', (e) => {
    applyScalePct(Number(e.target.value), true);
  });

  $('measured-mm').addEventListener('input', (e) => {
    const mm = Number(e.target.value);
    if (Number.isFinite(mm) && mm >= 45 && mm <= 55) {
      applyScalePct((50 / mm) * 100, false);
    }
  });

  document.querySelectorAll('.pill[data-scale]').forEach((btn) => {
    btn.addEventListener('click', () => {
      applyScalePct(Number(btn.dataset.scale), true);
    });
  });

  // Checkboxes
  $('four-color').addEventListener('change', (e) => { state.fourColor = e.target.checked; render(); });
  $('cut-guides').addEventListener('change', (e) => { state.cutGuides = e.target.checked; render(); });
  $('calibration').addEventListener('change', (e) => { state.calibration = e.target.checked; render(); });

  // Export buttons
  $('btn-export-png').addEventListener('click', async () => {
    for (let i = 0; i < currentSheets.length; i++) {
      await downloadSheetPng(currentSheets[i], i);
    }
  });

  $('btn-print').addEventListener('click', () => {
    window.print();
  });

  $('btn-export-svg').addEventListener('click', () => {
    currentSheets.forEach((sheet, i) => {
      const blob = new Blob([sheet.svg], { type: 'image/svg+xml;charset=utf-8' });
      downloadBlob(blob, `airdeck-${state.format}-${state.density}-sheet${i + 1}.svg`);
    });
  });
}

initGameList();
bindEvents();
render();
