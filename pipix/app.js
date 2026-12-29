// pipix — Live Binary Pi Pattern Finder (WASM SIMD + Web Workers + Bellard BBP Verifier)

(() => {
  'use strict';

  const GRID_CONFIGS = {
    '8x8':   { w: 8,  h: 8,  label: '8×8',   hint: 'Best balance: 64 pixels — searches live on every stroke (~85–93% crisp matches).' },
    '6x6':   { w: 6,  h: 6,  label: '6×6',   hint: 'Exact mode: only 36 pixels — small enough to hit 100% 0-error matches with Multi-Stride.' },
    '5x7':   { w: 5,  h: 7,  label: '5×7',   hint: 'Pixel glyph mode: 35 pixels — finds 100% exact 0-error letters/icons in π.' },
    '16x16': { w: 16, h: 16, label: '16×16', hint: 'Large grid (256 px): full matches are noisy (~72%); use Ignore (?) or Focus Shape to match key outlines.' },
  };

  const SYM_NAMES = [
    'Identity',
    'Rot 90°',
    'Rot 180°',
    'Rot 270°',
    'Flip H',
    'Flip H + 90°',
    'Flip V',
    'Flip H + 270°',
  ];

  const PRESETS = {
    '8x8': [
      {
        name: 'Heart',
        rows: [
          '00000000',
          '01100110',
          '11111111',
          '11111111',
          '11111111',
          '01111110',
          '00111100',
          '00011000',
        ],
      },
      {
        name: 'Invader',
        rows: [
          '00100100',
          '00011000',
          '00111100',
          '01011010',
          '11111111',
          '10111101',
          '10100101',
          '00011000',
        ],
      },
      {
        name: 'π',
        rows: [
          '00000000',
          '11111111',
          '01100110',
          '00100100',
          '00100100',
          '00100100',
          '01000110',
          '00000000',
        ],
      },
      {
        name: 'Smile',
        rows: [
          '00111100',
          '01000010',
          '10100101',
          '10000001',
          '10100101',
          '10011001',
          '01000010',
          '00111100',
        ],
      },
      {
        name: 'Skull',
        rows: [
          '00111100',
          '01111110',
          '11011011',
          '11011011',
          '11111111',
          '01100110',
          '01011010',
          '00111100',
        ],
      },
    ],
    '6x6': [
      {
        name: 'Heart',
        rows: [
          '010010',
          '111111',
          '111111',
          '011110',
          '001100',
          '000000',
        ],
      },
      {
        name: 'Smile',
        rows: [
          '000000',
          '010010',
          '010010',
          '000000',
          '100001',
          '011110',
        ],
      },
      {
        name: 'π',
        rows: [
          '111111',
          '010010',
          '010010',
          '010010',
          '010010',
          '100011',
        ],
      },
      {
        name: 'Ghost',
        rows: [
          '011110',
          '111111',
          '101101',
          '111111',
          '111111',
          '101010',
        ],
      },
    ],
    '5x7': [
      {
        name: 'π',
        rows: [
          '00000',
          '11111',
          '01010',
          '01010',
          '01010',
          '01010',
          '10011',
        ],
      },
      {
        name: 'A',
        rows: [
          '01110',
          '10001',
          '10001',
          '11111',
          '10001',
          '10001',
          '10001',
        ],
      },
      {
        name: '4',
        rows: [
          '00110',
          '01010',
          '10010',
          '11111',
          '00010',
          '00010',
          '00010',
        ],
      },
      {
        name: 'Heart',
        rows: [
          '00000',
          '01010',
          '11111',
          '11111',
          '01110',
          '00100',
          '00000',
        ],
      },
      {
        name: 'Invader',
        rows: [
          '10001',
          '01110',
          '11011',
          '11111',
          '10101',
          '01010',
          '10001',
        ],
      },
    ],
    '16x16': [
      {
        name: 'Bold Heart',
        rows: [
          '0000000000000000',
          '0011110000111100',
          '0111111001111110',
          '1111111111111111',
          '1111111111111111',
          '1111111111111111',
          '1111111111111111',
          '0111111111111110',
          '0111111111111110',
          '0011111111111100',
          '0001111111111000',
          '0000111111110000',
          '0000011111100000',
          '0000001111000000',
          '0000000110000000',
          '0000000000000000',
        ],
      },
      {
        name: 'Masked π',
        rows: [
          '................',
          '..111111111111..',
          '..111111111111..',
          '..001100001100..',
          '....11....11....',
          '....11....11....',
          '....11....11....',
          '....11....11....',
          '....11....11....',
          '....11....11....',
          '....11....11....',
          '...110....110...',
          '..110.....111...',
          '..10.......11...',
          '................',
          '................',
        ],
      },
      {
        name: 'Invader',
        rows: [
          '0000000000000000',
          '0001000000001000',
          '0000100000010000',
          '0001111111111000',
          '0011011111101100',
          '0111111111111110',
          '0101111111111010',
          '0101000000001010',
          '0000110000110000',
          '0000000000000000',
          '0000000000000000',
          '0000000000000000',
          '0000000000000000',
          '0000000000000000',
          '0000000000000000',
          '0000000000000000',
        ],
      },
    ],
  };

  /* ---------- Application State ---------- */
  const state = {
    appMode: 'word', // 'word' | 'draw'
    mode: '5x5',
    w: 5,
    h: 5,
    bits: new Uint8Array(64),
    mask: new Uint8Array(64).fill(1),
    brush: 'draw',
    dataset: '4m',
    projection: 'contiguous',
    strideCount: 256,
    bitStep: 8,
    allowD4: false,
    allowInvert: false,
    workerCount: Math.min(4, Math.max(1, navigator.hardwareConcurrency || 4)),
    showDiff: true,

    engine: 'wasm', // 'webgpu' | 'wasm'
    gpu: null,
    gpuReady: false,
    piBytes: null,
    piBuffer: null,
    chunkCache: {}, // url -> ArrayBuffer
    workers: [],
    workersReady: false,
    verifyWorker: null,

    jobId: 0,
    searching: false,
    hits: [],
    selectedHitIdx: -1,
    verifiedHitKey: null,
    verifyId: 0,
    liveTimer: null,

    posterRatio: '4:3',
    posterTheme: 'observatory',
    posterMotif: 'none',
    posterLayout: 'classic',
    wordFont: 'tiny5',
    wordContigOnly: true,
    posterMode: 'single', // 'single' | 'word'
    wordResult: null, // { word, glyphHits: [{ char, bits, hit, symName }] }
  };

  /* ---------- DOM Elements ---------- */
  const $ = (id) => document.getElementById(id);
  const el = {
    appModeToggle: $('appModeToggle'),
    drawControls: $('drawControls'),
    wordControls: $('wordControls'),
    fairnessCard: $('fairnessCard'),
    gridModePills: $('gridModePills'),
    modeExplain: $('modeExplain'),
    presetBtns: $('presetBtns'),
    datasetBadge: $('datasetBadge'),
    datasetSelect: $('datasetSelect'),
    projectionToggle: $('projectionToggle'),
    strideControls: $('strideControls'),
    strideCountWrap: $('strideCountWrap'),
    strideCountSelect: $('strideCountSelect'),
    bitStepSelect: $('bitStepSelect'),
    allowD4: $('allowD4'),
    d4FactorLabel: $('d4FactorLabel'),
    allowInvert: $('allowInvert'),
    engineToggle: $('engineToggle'),
    engineBadge: $('engineBadge'),
    webgpuBtn: $('webgpuBtn'),
    wasmBtn: $('wasmBtn'),
    threadsField: $('threadsField'),
    threadsSlider: $('threadsSlider'),
    threadsLabel: $('threadsLabel'),
    searchBtn: $('searchBtn'),
    stopBtn: $('stopBtn'),

    honestyVerdict: $('honestyVerdict'),
    metricNeff: $('metricNeff'),
    metricParamBits: $('metricParamBits'),
    metricPatternBits: $('metricPatternBits'),
    metricExpected: $('metricExpected'),
    honestyBarFill: $('honestyBarFill'),
    honestyNote: $('honestyNote'),

    scanStatusBadge: $('scanStatusBadge'),
    progressFill: $('progressFill'),
    progressText: $('progressText'),
    rateText: $('rateText'),

    resultsCountBadge: $('resultsCountBadge'),
    resultsSub: $('resultsSub'),
    hitsList: $('hitsList'),

    gridDimLabel: $('gridDimLabel'),
    brushBar: $('brushBar'),
    drawCanvas: $('drawCanvas'),
    invertPatternBtn: $('invertPatternBtn'),
    clearPatternBtn: $('clearPatternBtn'),
    fillMaskBtn: $('fillMaskBtn'),
    maskDrawnBtn: $('maskDrawnBtn'),

    selectedSummary: $('selectedSummary'),
    showDiffToggle: $('showDiffToggle'),
    alignedCanvas: $('alignedCanvas'),
    rawCanvas: $('rawCanvas'),
    metaMatch: $('metaMatch'),
    metaBitOff: $('metaBitOff'),
    metaHexOff: $('metaHexOff'),
    metaStride: $('metaStride'),
    metaSym: $('metaSym'),
    metaPol: $('metaPol'),
    hexAddrRange: $('hexAddrRange'),
    hexContext: $('hexContext'),

    verifyBbpBtn: $('verifyBbpBtn'),
    bbpStatus: $('bbpStatus'),
    bbpRows: $('bbpRows'),

    posterRatioToggle: $('posterRatioToggle'),
    posterThemeToggle: $('posterThemeToggle'),
    posterTitleInput: $('posterTitleInput'),
    posterDedicationInput: $('posterDedicationInput'),
    previewPosterBtn: $('previewPosterBtn'),
    downloadPosterBtn: $('downloadPosterBtn'),
    shareLinkBtn: $('shareLinkBtn'),
    posterModal: $('posterModal'),
    posterPreviewCanvas: $('posterPreviewCanvas'),
    modalDimLabel: $('modalDimLabel'),
    modalLayoutBtn: $('modalLayoutBtn'),
    modalMotifBtn: $('modalMotifBtn'),
    modalThemeBtn: $('modalThemeBtn'),
    modalRatioBtn: $('modalRatioBtn'),
    modalDiffBtn: $('modalDiffBtn'),
    modalDownloadBtn: $('modalDownloadBtn'),
    modalCloseBtn: $('modalCloseBtn'),

    wordInput: $('wordInput'),
    wordFontSelect: $('wordFontSelect'),
    wordContigOnly: $('wordContigOnly'),
    wordPreviewCanvas: $('wordPreviewCanvas'),
    insertHeartBtn: $('insertHeartBtn'),
    insertPiBtn: $('insertPiBtn'),
    wordStatusBadge: $('wordStatusBadge'),
    wordGlyphChips: $('wordGlyphChips'),
  };

  /* ---------- Math & Honesty Readout ---------- */
  function countMaskBits() {
    let c = 0;
    for (let i = 0; i < state.mask.length; i++) if (state.mask[i]) c++;
    return c;
  }

  function formatElapsed(sec) {
    if (sec < 1) return `${(sec * 1000).toFixed(0)}ms`;
    if (sec < 60) return `${sec.toFixed(1)}s`;
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    if (m < 60) return `${m}m ${String(s).padStart(2, '0')}s`;
    const h = Math.floor(m / 60);
    return `${h}h ${String(m % 60).padStart(2, '0')}m`;
  }

  function formatSci(n) {
    if (n >= 1e12) return (n / 1e12).toFixed(2) + 'T';
    if (n >= 1e9) return (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return (n / 1e3).toFixed(1) + 'K';
    return String(Math.round(n));
  }

  // Approximate inverse normal quantile for expected best binomial match
  function expectedBestMatch(mBits, nEff) {
    if (mBits <= 0 || nEff <= 1) return { errors: 0, pct: 100 };
    // Tail probability 1/nEff => normal z ≈ sqrt(2 ln(nEff) - ln(ln(nEff)) - ln(4 pi))
    const lnN = Math.log(nEff);
    const z = Math.sqrt(Math.max(0, 2 * lnN - Math.log(Math.max(1, lnN)) - 2.53));
    const mu = mBits * 0.5;
    const sigma = Math.sqrt(mBits * 0.25);
    let bestErr = Math.max(0, Math.round(mu - z * sigma));
    // If nEff >= 2^mBits, exact 0-error match is expected
    if (Math.log2(nEff) >= mBits) bestErr = 0;
    const pct = ((mBits - bestErr) / mBits) * 100;
    return { errors: bestErr, pct };
  }

  function updateHonestyMeter(overrideStrides) {
    const fallbackBytes = state.dataset === '256m' ? 268435456 : (state.dataset === '128m' ? 134217728 : (state.dataset === '32m' ? 33554432 : 4194304));
    const bytes = state.piBytes ? state.piBytes.length : fallbackBytes;
    const nStrides = overrideStrides != null
      ? Math.max(1, overrideStrides)
      : (state.projection === 'contiguous' ? 1 : (state.projection === 'endless' ? 1 : state.strideCount));
    const posPerStride = state.projection === 'contiguous'
      ? bytes * 8
      : Math.floor((bytes * 8) / state.bitStep);
    const d4Factor = state.allowD4 ? (state.w === state.h ? 8 : 4) : 1;
    const invFactor = state.allowInvert ? 2 : 1;
    const nEff = posPerStride * nStrides * d4Factor * invFactor;
    const paramBits = Math.log2(Math.max(1, nEff));
    const patternBits = countMaskBits();
    const exp = expectedBestMatch(patternBits, nEff);

    el.d4FactorLabel.textContent = `(×${state.w === state.h ? 8 : 4})`;
    el.metricNeff.textContent = state.projection === 'endless' && overrideStrides == null
      ? '∞ (grows live)'
      : formatSci(nEff);
    el.metricParamBits.textContent = `${paramBits.toFixed(1)} bits`;
    el.metricPatternBits.textContent = `${patternBits} / ${state.w * state.h}`;
    el.metricExpected.textContent = patternBits > 0
      ? `${exp.pct.toFixed(1)}% (~${exp.errors} err)`
      : '—';

    const ratio = patternBits > 0 ? Math.min(1.2, paramBits / patternBits) : 1.2;
    el.honestyBarFill.style.width = `${Math.min(100, ratio * 100).toFixed(1)}%`;

    if (patternBits === 0) {
      el.honestyVerdict.className = 'verdict-pill danger';
      el.honestyVerdict.textContent = 'NO PIXELS';
      el.honestyBarFill.style.background = 'var(--danger)';
      el.honestyNote.textContent = 'All pixels are ignored. Draw or click Check All.';
    } else if (paramBits > patternBits) {
      el.honestyVerdict.className = 'verdict-pill danger';
      el.honestyVerdict.textContent = 'BRUTE-FORCE';
      el.honestyBarFill.style.background = 'var(--danger)';
      el.honestyNote.textContent =
        `Recipe cost (${paramBits.toFixed(1)} bits) exceeds checked pixels (${patternBits}): 100% exact hits are guaranteed by sheer trial count.`;
    } else if (paramBits > patternBits - 6) {
      el.honestyVerdict.className = 'verdict-pill warn';
      el.honestyVerdict.textContent = 'BORDERLINE';
      el.honestyBarFill.style.background = 'var(--warn)';
      el.honestyNote.textContent =
        `Recipe cost (${paramBits.toFixed(1)}b) is close to checked pixels (${patternBits}b) — expect near-exact or 0-error hits.`;
    } else {
      el.honestyVerdict.className = 'verdict-pill ok';
      el.honestyVerdict.textContent = 'FAIR';
      el.honestyBarFill.style.background = 'var(--ok)';
      el.honestyNote.textContent =
        `Recipe cost (${paramBits.toFixed(1)} bits) is well below checked pixels (${patternBits}) — genuine rare match, not overfitting.`;
    }
  }

  /* ---------- Bit Extraction & D4 Transforms (JS side for instant inspection) ---------- */
  function transformCoord(sym, w, h, x, y) {
    let rx = x, ry = y;
    if (sym & 4) rx = (w - 1) - rx;
    const rot = sym & 3;
    if (w === h) {
      if (rot === 1) { const t = rx; rx = (w - 1) - ry; ry = t; }
      else if (rot === 2) { rx = (w - 1) - rx; ry = (w - 1) - ry; }
      else if (rot === 3) { const t = rx; rx = ry; ry = (w - 1) - t; }
    } else if (rot === 2) {
      rx = (w - 1) - rx; ry = (h - 1) - ry;
    }
    return [rx, ry];
  }

  function readBit(bitOff) {
    const bo = Math.floor(bitOff / 8);
    const sh = bitOff % 8;
    return (state.piBytes[bo] >>> (7 - sh)) & 1;
  }

  function extractHitTiles(hit) {
    const { w, h } = state;
    const raw = new Uint8Array(w * h);
    const aligned = new Uint8Array(w * h);
    const rowInts = [];

    for (let y = 0; y < h; y++) {
      let rowVal = 0;
      const base = hit.bitOffset + y * hit.stride;
      for (let x = 0; x < w; x++) {
        const b = readBit(base + x);
        raw[y * w + x] = b;
        rowVal = (rowVal << 1) | b;
        const [ox, oy] = transformCoord(hit.symId, w, h, x, y);
        aligned[oy * w + ox] = hit.inverted ? (b ^ 1) : b;
      }
      rowInts.push(rowVal);
    }
    return { raw, aligned, rowInts };
  }

  /* ---------- Canvas Rendering ---------- */
  function renderDrawCanvas() {
    const canvas = el.drawCanvas;
    const ctx = canvas.getContext('2d');
    const { w, h, bits, mask } = state;
    const cell = Math.floor(320 / Math.max(w, h));
    canvas.width = w * cell;
    canvas.height = h * cell;

    ctx.fillStyle = '#060a14';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const px = x * cell;
        const py = y * cell;
        if (!mask[i]) {
          // Don't-care checkerboard
          ctx.fillStyle = '#0c1326';
          ctx.fillRect(px + 1, py + 1, cell - 2, cell - 2);
          ctx.strokeStyle = 'rgba(142, 161, 199, 0.28)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(px + 3, py + 3);
          ctx.lineTo(px + cell - 3, py + cell - 3);
          ctx.moveTo(px + cell - 3, py + 3);
          ctx.lineTo(px + 3, py + cell - 3);
          ctx.stroke();
        } else if (bits[i]) {
          ctx.fillStyle = '#e8f4ff';
          ctx.fillRect(px + 1, py + 1, cell - 2, cell - 2);
        } else {
          ctx.fillStyle = '#0e172c';
          ctx.fillRect(px + 1, py + 1, cell - 2, cell - 2);
        }
      }
    }
  }

  function renderMatchCanvas(canvas, gridBits, isAligned) {
    const ctx = canvas.getContext('2d');
    const { w, h, bits, mask, showDiff } = state;
    const cell = Math.floor(224 / Math.max(w, h));
    canvas.width = w * cell;
    canvas.height = h * cell;

    ctx.fillStyle = '#050812';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    if (!gridBits) return;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const px = x * cell;
        const py = y * cell;
        const val = gridBits[i];

        if (isAligned && !mask[i]) {
          ctx.fillStyle = val ? 'rgba(94, 194, 255, 0.22)' : 'rgba(14, 23, 44, 0.55)';
          ctx.fillRect(px + 1, py + 1, cell - 2, cell - 2);
        } else {
          ctx.fillStyle = val ? '#5ec2ff' : '#0c1427';
          ctx.fillRect(px + 1, py + 1, cell - 2, cell - 2);
          if (isAligned && showDiff && mask[i] && val !== bits[i]) {
            ctx.fillStyle = 'rgba(248, 113, 113, 0.42)';
            ctx.fillRect(px + 1, py + 1, cell - 2, cell - 2);
            ctx.strokeStyle = '#f87171';
            ctx.lineWidth = Math.max(1.5, cell * 0.08);
            ctx.strokeRect(px + 2, py + 2, cell - 4, cell - 4);
          }
        }
      }
    }
  }

  function drawThumb(canvas, aligned) {
    const { w, h, mask } = state;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(w, h);
    for (let i = 0; i < w * h; i++) {
      const o = i * 4;
      if (!mask[i]) {
        img.data[o] = aligned[i] ? 50 : 12;
        img.data[o + 1] = aligned[i] ? 80 : 18;
        img.data[o + 2] = aligned[i] ? 110 : 32;
        img.data[o + 3] = 255;
      } else if (aligned[i]) {
        img.data[o] = 94;
        img.data[o + 1] = 194;
        img.data[o + 2] = 255;
        img.data[o + 3] = 255;
      } else {
        img.data[o] = 11;
        img.data[o + 1] = 17;
        img.data[o + 2] = 33;
        img.data[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  /* ---------- Inspector & Hits List ---------- */
  function renderHitsList() {
    el.resultsCountBadge.textContent = String(state.hits.length);
    if (!state.hits.length) {
      el.hitsList.innerHTML = '<div class="empty-state">No hits yet — draw or start search.</div>';
      return;
    }

    el.hitsList.innerHTML = '';
    const frag = document.createDocumentFragment();
    state.hits.forEach((hit, idx) => {
      const card = document.createElement('div');
      card.className = 'hit-card' + (idx === state.selectedHitIdx ? ' selected' : '');
      const matched = hit.maskBits - hit.errors;
      const pct = hit.maskBits > 0 ? (matched / hit.maskBits) * 100 : 0;
      const scoreCls = hit.errors === 0 ? 'exact' : (pct >= 85 ? 'great' : 'mid');

      const thumb = document.createElement('canvas');
      thumb.className = 'hit-thumb';
      if (state.piBytes) {
        const { aligned } = extractHitTiles(hit);
        drawThumb(thumb, aligned);
      }

      const info = document.createElement('div');
      info.className = 'hit-info';
      const glyphPrefix = hit.glyphChar ? `<span style="color:var(--accent);margin-right:4px">${hit.glyphChar}</span>` : '';
      info.innerHTML = `
        <div class="hit-top-line">
          <span class="hit-score ${scoreCls}">${glyphPrefix}${matched}/${hit.maskBits} (${pct.toFixed(1)}%)</span>
          <span class="hit-err-tag">${hit.errors === 0 ? 'EXACT' : hit.errors + ' err'}</span>
        </div>
        <div class="hit-sub-line">bit ${hit.bitOffset.toLocaleString()} · S=${hit.stride}</div>
        <div class="hit-sub-line">${SYM_NAMES[hit.symId]}${hit.inverted ? ' · inv' : ''}</div>
      `;

      card.appendChild(thumb);
      card.appendChild(info);
      card.addEventListener('click', () => selectHit(idx));
      frag.appendChild(card);
    });
    el.hitsList.appendChild(frag);
  }

  function renderHexContext(hit) {
    if (!state.piBytes) return;
    const hexStart = Math.floor(hit.bitOffset / 4);
    const spanBits = (state.h - 1) * hit.stride + state.w;
    const highlightHexLen = Math.min(64, Math.ceil((hit.bitOffset + spanBits) / 4) - hexStart);
    const padBefore = 8;
    const padAfter = 8;
    const d0 = Math.max(0, hexStart - padBefore);
    const totalHex = (hexStart - d0) + highlightHexLen + padAfter;

    const hexChars = '0123456789ABCDEF';
    let before = '', mid = '', after = '';
    for (let i = 0; i < totalHex; i++) {
      const d = d0 + i;
      const bo = d >>> 1;
      if (bo >= state.piBytes.length) break;
      const nib = (d & 1) ? (state.piBytes[bo] & 0x0F) : (state.piBytes[bo] >>> 4);
      const ch = hexChars[nib];
      if (d < hexStart) before += ch;
      else if (d < hexStart + highlightHexLen) mid += ch;
      else after += ch;
    }

    el.hexAddrRange.textContent = `hex #${hexStart.toLocaleString()}..#${(hexStart + highlightHexLen - 1).toLocaleString()}`;
    el.hexContext.innerHTML = `${d0 > 0 ? '…' : '3.'}${before}<span class="hi">${mid}</span>${after}…`;
  }

  function selectHit(idx) {
    state.selectedHitIdx = idx;
    const cards = el.hitsList.querySelectorAll('.hit-card');
    cards.forEach((c, i) => c.classList.toggle('selected', i === idx));

    const hit = state.hits[idx];
    if (!hit || !state.piBytes) {
      el.selectedSummary.textContent = 'No hit selected.';
      el.verifyBbpBtn.disabled = true;
      el.previewPosterBtn.disabled = true;
      el.downloadPosterBtn.disabled = true;
      el.shareLinkBtn.disabled = true;
      renderMatchCanvas(el.alignedCanvas, null, true);
      renderMatchCanvas(el.rawCanvas, null, false);
      return;
    }

    if (hit.glyphBits) {
      state.bits = new Uint8Array(hit.glyphBits);
      state.mask = new Uint8Array(state.w * state.h).fill(1);
      renderDrawCanvas();
    }

    el.previewPosterBtn.disabled = false;
    el.downloadPosterBtn.disabled = false;
    el.shareLinkBtn.disabled = state.appMode === 'word';

    const { raw, aligned } = extractHitTiles(hit);
    renderMatchCanvas(el.alignedCanvas, aligned, true);
    renderMatchCanvas(el.rawCanvas, raw, false);

    const matched = hit.maskBits - hit.errors;
    const pct = hit.maskBits > 0 ? (matched / hit.maskBits) * 100 : 0;
    el.selectedSummary.textContent = hit.errors === 0
      ? `EXACT 100% match (${matched}/${hit.maskBits} bits) at bit offset ${hit.bitOffset.toLocaleString()}`
      : `${matched}/${hit.maskBits} bits matched (${pct.toFixed(1)}% · ${hit.errors} errors)`;

    el.metaMatch.textContent = `${matched}/${hit.maskBits} (${pct.toFixed(1)}%)`;
    el.metaBitOff.textContent = hit.bitOffset.toLocaleString();
    el.metaHexOff.textContent = Math.floor(hit.bitOffset / 4).toLocaleString();
    el.metaStride.textContent = `${hit.stride} bits${hit.stride === state.w ? ' (contig)' : ''}`;
    el.metaSym.textContent = SYM_NAMES[hit.symId];
    el.metaPol.textContent = hit.inverted ? 'Inverted (0↔1)' : 'Normal';

    renderHexContext(hit);
    el.verifyBbpBtn.disabled = false;
    el.bbpStatus.className = 'bbp-status muted-sm';
    el.bbpStatus.textContent = 'Click "Verify via BBP" to independently recompute every row from Bellard\'s formula.';
    el.bbpRows.innerHTML = '';
  }

  /* ---------- Dataset Loading & Worker Pool ---------- */
  async function fetchCachedChunk(url) {
    if (state.chunkCache[url]) return state.chunkCache[url];
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status} loading ${url}`);
    const buf = await res.arrayBuffer();
    state.chunkCache[url] = buf;
    return buf;
  }

  async function loadDataset(which) {
    stopSearch();
    state.dataset = which;
    state.workersReady = false;
    state.gpuReady = false;
    el.searchBtn.disabled = true;

    try {
      let buf;
      if (which === '4m') {
        el.datasetBadge.textContent = 'Fetching 4 MB…';
        buf = await fetchCachedChunk('pi_bits_4m.bin');
      } else {
        const nChunks = which === '256m' ? 16 : (which === '128m' ? 8 : 2);
        const totalMB = nChunks * 16;
        let done = 0;
        el.datasetBadge.textContent = `Fetching 0/${nChunks} chunks (${totalMB} MB)…`;
        const parts = await Promise.all(
          Array.from({ length: nChunks }, (_, idx) =>
            fetchCachedChunk(`data/pi_128m.part${idx}`).then((ab) => {
              done++;
              el.datasetBadge.textContent = `Fetching ${done}/${nChunks} chunks (${done * 16}/${totalMB} MB)…`;
              return ab;
            })
          )
        );
        const totalLen = parts.reduce((acc, p) => acc + p.byteLength, 0);
        const combined = new Uint8Array(totalLen);
        let off = 0;
        for (const p of parts) {
          combined.set(new Uint8Array(p), off);
          off += p.byteLength;
        }
        buf = combined.buffer;
      }

      state.piBuffer = buf;
      state.piBytes = new Uint8Array(buf);
      const mb = (buf.byteLength / (1024 * 1024)).toFixed(0);
      const bitsStr = buf.byteLength * 8 >= 1e9
        ? `${(buf.byteLength * 8 / 1e9).toFixed(3)}B bits`
        : `${(buf.byteLength * 8 / 1e6).toFixed(1)}M bits`;
      el.datasetBadge.textContent = `${mb} MB · ${bitsStr}`;
      updateHonestyMeter();

      if (state.engine === 'webgpu' && state.gpu) {
        el.progressText.textContent = `Uploading ${mb} MB to GPU…`;
        state.gpu.uploadData(state.piBytes);
        state.gpuReady = true;
      } else {
        el.progressText.textContent = `Loading ${mb} MB into ${state.workerCount} WASM workers…`;
        await initWorkers();
      }
      el.searchBtn.disabled = false;
      el.progressText.textContent = 'Ready';
      if (state.appMode === 'draw' && state.projection === 'contiguous') triggerLiveSearch();
    } catch (err) {
      el.datasetBadge.textContent = 'Load failed';
      el.progressText.textContent = String(err.message || err);
    }
  }

  async function initWorkers() {
    state.workers.forEach((w) => w.terminate());
    state.workers = [];
    state.workersReady = false;

    const n = state.workerCount;
    const promises = [];
    for (let i = 0; i < n; i++) {
      const worker = new Worker('worker.js?v=3');
      state.workers.push(worker);
      promises.push(new Promise((resolve, reject) => {
        const onMsg = (ev) => {
          if (ev.data.type === 'ready') {
            worker.removeEventListener('message', onMsg);
            resolve();
          } else if (ev.data.type === 'error') {
            worker.removeEventListener('message', onMsg);
            reject(new Error(ev.data.message));
          }
        };
        worker.addEventListener('message', onMsg);
        // Copy buffer per worker (structured clone)
        worker.postMessage({ type: 'init', buffer: state.piBuffer });
      }));
    }
    await Promise.all(promises);
    state.workersReady = true;
  }

  function ensureVerifyWorker() {
    if (!state.verifyWorker) {
      state.verifyWorker = new Worker('worker.js?v=3');
      state.verifyWorker.addEventListener('message', (ev) => {
        const msg = ev.data;
        if (msg.verifyId !== state.verifyId) return;
        if (msg.type === 'verifyProgress') {
          const r = msg.rowResult;
          const binStr = r.bits.toString(2).padStart(state.w, '0');
          const hexStr = r.bits.toString(16).toUpperCase().padStart(Math.ceil(state.w / 4), '0');
          const div = document.createElement('div');
          div.className = 'bbp-row-item ' + (r.matched ? 'ok' : 'fail');
          div.innerHTML = `<span>r${r.row} @${r.bitOffset.toLocaleString()}</span><span>0x${hexStr} (${binStr}) ${r.matched ? '✓' : '✗'}</span>`;
          el.bbpRows.appendChild(div);
          el.bbpStatus.textContent = `Verifying row ${msg.row + 1} / ${msg.total} via Bellard BBP…`;
        } else if (msg.type === 'verifyDone') {
          el.verifyBbpBtn.disabled = false;
          el.bbpStatus.className = 'bbp-status ' + (msg.allMatch ? 'ok' : 'fail');
          if (msg.allMatch && state.hits[state.selectedHitIdx]) {
            const h = state.hits[state.selectedHitIdx];
            state.verifiedHitKey = `${h.bitOffset}:${h.stride}:${state.w}x${state.h}`;
          }
          el.bbpStatus.textContent = msg.allMatch
            ? `✓ All ${msg.rows.length}/${msg.rows.length} rows independently verified against Bellard's π formula in ${msg.elapsedMs.toFixed(0)} ms!`
            : `✗ Mismatch detected during Bellard verification!`;
        }
      });
    }
    return state.verifyWorker;
  }

  /* ---------- Search Orchestration ---------- */
  function stopSearch() {
    state.jobId++;
    state.searching = false;
    el.stopBtn.disabled = true;
    el.progressFill.classList.remove('endless');
    el.scanStatusBadge.textContent = 'Idle';
  }

  function mergeHits(existing, incoming, maxKeep = 24) {
    const all = existing.concat(incoming);
    all.sort((a, b) => (a.errors - b.errors) || (a.stride - b.stride) || (a.bitOffset - b.bitOffset));
    const out = [];
    for (const h of all) {
      let dup = false;
      for (const prev of out) {
        if (prev.stride === h.stride && Math.abs(prev.bitOffset - h.bitOffset) < (h.errors === 0 ? 1 : state.w * 2)) {
          dup = true;
          break;
        }
      }
      if (!dup) {
        out.push(h);
        if (out.length >= maxKeep) break;
      }
    }
    return out;
  }

  async function runWebGPUSearch(myJob, maskBits) {
    const gpu = state.gpu;
    const totalBytes = state.piBytes.length;
    const totalBits = totalBytes * 8;
    const tStart = performance.now();
    const isEndless = state.projection === 'endless';
    const bitStep = state.projection === 'contiguous' ? 1 : state.bitStep;
    const totalPositions = Math.floor(totalBits / bitStep);
    const d4Factor = state.allowD4 ? (state.w === state.h ? 8 : 4) : 1;
    const symFactor = d4Factor * (state.allowInvert ? 2 : 1);

    gpu.setPattern(state.w, state.h, state.bits, state.mask, state.allowD4, state.allowInvert);

    if (isEndless) {
      el.progressFill.classList.add('endless');
      el.scanStatusBadge.textContent = '∞ GPU Running…';
    } else {
      el.progressFill.classList.remove('endless');
      el.scanStatusBadge.textContent = 'GPU Scanning…';
    }

    // Smart initial error threshold so GPU hit buffer doesn't flood with mediocre hits
    const exp = expectedBestMatch(maskBits, Math.max(1, totalPositions * symFactor));
    let currentBestMaxErr = Math.min(Math.floor(maskBits * 0.45), Math.max(2, exp.errors + 3));
    const maxValidStride = Math.floor((totalBits - 128) / Math.max(1, state.h - 1));
    const targetStrideEnd = state.projection === 'contiguous'
      ? state.w + 1
      : (isEndless ? maxValidStride : Math.min(maxValidStride, state.w + state.strideCount));

    // Larger GPU dispatches amortize mapAsync sync overhead (<1% overhead)
    const POS_CHUNK = Math.min(gpu.maxWorkgroupsX * 256, 8 * 1024 * 1024);
    const STRIDE_BATCH = state.projection === 'contiguous' ? 1 : (bitStep === 1 ? 16 : 64);

    let totalPositionsScanned = 0;
    let curStride = state.w;

    while (curStride < targetStrideEnd && myJob === state.jobId) {
      const numStrides = Math.min(STRIDE_BATCH, targetStrideEnd - curStride);
      for (let pos = 0; pos < totalPositions && myJob === state.jobId; pos += POS_CHUNK) {
        const numPos = Math.min(POS_CHUNK, totalPositions - pos);
        const { hits, rawCount } = await gpu.scanBatch({
          startPos: pos,
          numPos,
          bitStep,
          strideStart: curStride,
          numStrides,
          maxErr: currentBestMaxErr,
        });
        if (myJob !== state.jobId) return;

        totalPositionsScanned += numPos * numStrides * symFactor;

        if (hits.length) {
          state.hits = mergeHits(state.hits, hits, 24);
          if (state.hits.length >= 24) {
            currentBestMaxErr = Math.min(currentBestMaxErr, state.hits[23].errors);
          } else if (rawCount >= 2048 && currentBestMaxErr > 0) {
            // Buffer saturated with hits — tighten threshold to avoid dropping better ones
            currentBestMaxErr = Math.max(0, state.hits[0].errors + 2);
          }
          renderHitsList();
          if (state.selectedHitIdx === -1 || state.selectedHitIdx === 0) {
            selectHit(0);
          }
        } else if (state.hits.length === 0 && pos === 0 && curStride === state.w && currentBestMaxErr < Math.floor(maskBits * 0.45)) {
          // Very first chunk had 0 hits (unusual pattern) — relax threshold and retry once
          currentBestMaxErr = Math.min(Math.floor(maskBits * 0.45), currentBestMaxErr + 3);
          pos -= POS_CHUNK;
          continue;
        }

        const elapsedSec = Math.max(0.001, (performance.now() - tStart) / 1000);
        if (isEndless) {
          el.progressText.textContent = `Stride ${(curStride + numStrides).toLocaleString()} · ${formatElapsed(elapsedSec)}`;
          updateHonestyMeter(Math.max(1, curStride + numStrides - state.w));
        } else {
          const totalWork = (targetStrideEnd - state.w) * totalPositions;
          const doneWork = (curStride - state.w) * totalPositions + numStrides * Math.min(totalPositions, pos + numPos);
          const pct = Math.min(100, (doneWork / Math.max(1, totalWork)) * 100);
          el.progressFill.style.width = `${pct.toFixed(1)}%`;
          el.progressText.textContent = `${pct.toFixed(0)}% · ${formatElapsed(elapsedSec)}`;
        }
        el.rateText.textContent = `${formatSci(totalPositionsScanned / elapsedSec)}/s`;
      }
      curStride += numStrides;
    }

    if (myJob === state.jobId) {
      state.searching = false;
      el.stopBtn.disabled = true;
      el.progressFill.classList.remove('endless');
      const ms = performance.now() - tStart;
      el.scanStatusBadge.textContent = ms < 1000 ? `GPU Done (${ms.toFixed(0)} ms)` : `GPU Done (${(ms / 1000).toFixed(2)} s)`;
      el.progressFill.style.width = '100%';
      if (state.hits.length && state.selectedHitIdx === -1) selectHit(0);
    }
  }

  async function startSearch() {
    if (!state.piBytes) return;
    if (state.engine === 'webgpu' && (!state.gpu || !state.gpuReady)) return;
    if (state.engine === 'wasm' && !state.workersReady) return;
    const maskBits = countMaskBits();
    if (maskBits === 0) return;

    const myJob = ++state.jobId;
    state.searching = true;
    state.hits = [];
    state.selectedHitIdx = -1;
    el.stopBtn.disabled = false;
    el.scanStatusBadge.textContent = 'Scanning…';
    el.progressFill.style.width = '0%';
    el.progressText.textContent = 'Starting…';
    el.rateText.textContent = '—';

    if (state.engine === 'webgpu') {
      await runWebGPUSearch(myJob, maskBits);
      return;
    }

    // Broadcast pattern to all workers
    await Promise.all(state.workers.map((w) => new Promise((resolve) => {
      const onMsg = (ev) => {
        if (ev.data.type === 'patternSet' && ev.data.jobId === myJob) {
          w.removeEventListener('message', onMsg);
          resolve();
        }
      };
      w.addEventListener('message', onMsg);
      w.postMessage({
        type: 'setPattern',
        jobId: myJob,
        width: state.w,
        height: state.h,
        bits: state.bits,
        mask: state.mask,
        allowD4: state.allowD4,
        allowInvert: state.allowInvert,
      });
    })));
    if (myJob !== state.jobId) return;

    const totalBytes = state.piBytes.length;
    const tStart = performance.now();
    const isEndless = state.projection === 'endless';
    const d4Factor = state.allowD4 ? (state.w === state.h ? 8 : 4) : 1;
    const symFactor = d4Factor * (state.allowInvert ? 2 : 1);
    let currentBestMaxErr = Math.floor(maskBits * 0.45);
    let totalPositionsScanned = 0;
    let totalStridesDone = 0;

    if (isEndless) {
      el.progressFill.classList.add('endless');
      el.scanStatusBadge.textContent = '∞ Running…';
    } else {
      el.progressFill.classList.remove('endless');
    }

    const tasks = [];
    let nextTask = 0;
    let doneTasks = 0;
    let nextEndlessStride = state.w + 1;
    const maxValidStride = Math.floor((totalBytes * 8 - 128) / Math.max(1, state.h - 1));
    const endlessBatchStrides = state.bitStep === 1 ? 2 : 8;

    if (state.projection === 'contiguous') {
      const chunkBytes = Math.max(262144, Math.ceil(totalBytes / (state.workers.length * 4)));
      for (let s = 0; s < totalBytes; s += chunkBytes) {
        tasks.push({
          type: 'scanContiguous',
          startByte: s,
          endByte: Math.min(totalBytes, s + chunkBytes),
        });
      }
    } else {
      // Multi-stride or Endless: always start with contiguous stride=W first for instant feedback
      const cChunk = Math.ceil(totalBytes / state.workers.length);
      for (let s = 0; s < totalBytes; s += cChunk) {
        tasks.push({
          type: 'scanContiguous',
          startByte: s,
          endByte: Math.min(totalBytes, s + cChunk),
        });
      }
      if (!isEndless) {
        const strideMin = state.w;
        const strideMax = Math.min(maxValidStride, state.w + state.strideCount);
        const stridesPerTask = (state.bitStep === 1 && totalBytes >= 16 * 1024 * 1024) ? 1 : (state.bitStep === 1 ? 2 : 8);
        for (let st = strideMin + 1; st < strideMax; st += stridesPerTask) {
          const stEnd = Math.min(strideMax, st + stridesPerTask);
          const sliceSize = state.bitStep === 1 ? (8 * 1024 * 1024) : (32 * 1024 * 1024);
          const byteSplits = Math.max(1, Math.ceil(totalBytes / sliceSize));
          const bStep = Math.ceil(totalBytes / byteSplits);
          for (let bs = 0; bs < totalBytes; bs += bStep) {
            tasks.push({
              type: 'scanStrides',
              strideStart: st,
              strideEnd: stEnd,
              startByte: bs,
              endByte: Math.min(totalBytes, bs + bStep),
              bitStep: state.bitStep,
            });
          }
        }
      }
    }

    function pullNextTask() {
      if (nextTask < tasks.length) return tasks[nextTask++];
      if (isEndless && nextEndlessStride < maxValidStride) {
        const st = nextEndlessStride;
        const stEnd = Math.min(maxValidStride, st + endlessBatchStrides);
        nextEndlessStride = stEnd;
        return {
          type: 'scanStrides',
          strideStart: st,
          strideEnd: stEnd,
          startByte: 0,
          endByte: totalBytes,
          bitStep: state.bitStep,
        };
      }
      return null;
    }

    const runWorker = (worker) => new Promise((resolve) => {
      const dispatch = () => {
        if (myJob !== state.jobId) {
          worker.removeEventListener('message', onMsg);
          resolve();
          return;
        }
        const task = pullNextTask();
        if (!task) {
          worker.removeEventListener('message', onMsg);
          resolve();
          return;
        }
        worker.postMessage({
          ...task,
          jobId: myJob,
          maxErr: currentBestMaxErr,
          exactOnly: false,
          maxHits: 24,
        });
      };

      const onMsg = (ev) => {
        const msg = ev.data;
        if (msg.jobId !== myJob) return;
        if (msg.type === 'batchDone') {
          doneTasks++;
          totalStridesDone += (msg.stridesScanned || 1);
          const posFactor = state.projection === 'contiguous' ? 8 : (8 / state.bitStep);
          totalPositionsScanned += msg.bytesScanned * posFactor * symFactor;

          if (msg.hits && msg.hits.length) {
            state.hits = mergeHits(state.hits, msg.hits, 24);
            if (state.hits.length >= 24) {
              currentBestMaxErr = Math.min(currentBestMaxErr, state.hits[23].errors);
            }
            renderHitsList();
            if (state.selectedHitIdx === -1 || state.selectedHitIdx === 0) {
              selectHit(0);
            }
          }

          const elapsedSec = Math.max(0.001, (performance.now() - tStart) / 1000);
          if (isEndless) {
            el.progressText.textContent = `Stride ${nextEndlessStride.toLocaleString()} · ${formatElapsed(elapsedSec)}`;
            updateHonestyMeter(Math.max(1, nextEndlessStride - state.w));
          } else {
            const pct = (doneTasks / tasks.length) * 100;
            el.progressFill.style.width = `${pct.toFixed(1)}%`;
            el.progressText.textContent = `${doneTasks}/${tasks.length} · ${formatElapsed(elapsedSec)}`;
          }
          el.rateText.textContent = `${formatSci(totalPositionsScanned / elapsedSec)}/s`;
          dispatch();
        }
      };

      worker.addEventListener('message', onMsg);
      dispatch();
    });

    await Promise.all(state.workers.map(runWorker));

    if (myJob === state.jobId) {
      state.searching = false;
      el.stopBtn.disabled = true;
      el.progressFill.classList.remove('endless');
      const ms = performance.now() - tStart;
      el.scanStatusBadge.textContent = ms < 1000 ? `Done (${ms.toFixed(0)} ms)` : `Done (${(ms / 1000).toFixed(2)} s)`;
      el.progressFill.style.width = '100%';
      if (state.hits.length && state.selectedHitIdx === -1) selectHit(0);
    }
  }

  function triggerLiveSearch() {
    if (state.appMode !== 'draw') return;
    if (state.engine === 'webgpu' && !state.gpuReady) return;
    if (state.engine === 'wasm' && !state.workersReady) return;
    if (state.projection !== 'contiguous') return;
    clearTimeout(state.liveTimer);
    state.liveTimer = setTimeout(() => {
      startSearch();
    }, 25);
  }

  /* ---------- Mode & Presets ---------- */
  function applyPreset(preset) {
    const { w, h } = state;
    for (let y = 0; y < h; y++) {
      const row = preset.rows[y] || '';
      for (let x = 0; x < w; x++) {
        const ch = row[x] || '0';
        const i = y * w + x;
        if (ch === '.') {
          state.bits[i] = 0;
          state.mask[i] = 0;
        } else {
          state.bits[i] = ch === '1' ? 1 : 0;
          state.mask[i] = 1;
        }
      }
    }
    renderDrawCanvas();
    updateHonestyMeter();
    if (state.projection === 'contiguous') triggerLiveSearch();
    else startSearch();
  }

  function setGridMode(mode) {
    const cfg = GRID_CONFIGS[mode];
    if (!cfg) return;
    state.mode = mode;
    state.w = cfg.w;
    state.h = cfg.h;
    state.bits = new Uint8Array(cfg.w * cfg.h);
    state.mask = new Uint8Array(cfg.w * cfg.h).fill(1);
    el.gridDimLabel.textContent = cfg.label;
    if (el.modeExplain) el.modeExplain.textContent = cfg.hint;

    el.gridModePills.querySelectorAll('button').forEach((b) => {
      b.classList.toggle('active', b.dataset.mode === mode);
    });

    // Populate preset buttons
    el.presetBtns.innerHTML = '';
    const list = PRESETS[mode] || [];
    list.forEach((p) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'preset-chip';
      btn.textContent = p.name;
      btn.addEventListener('click', () => applyPreset(p));
      el.presetBtns.appendChild(btn);
    });

    if (list.length) applyPreset(list[0]);
    else {
      renderDrawCanvas();
      updateHonestyMeter();
    }
  }

  /* ---------- Drawing Interaction ---------- */
  let isPointerDown = false;
  let activePaintAction = 'draw';

  function paintAtClient(clientX, clientY, action) {
    const rect = el.drawCanvas.getBoundingClientRect();
    const x = Math.floor(((clientX - rect.left) / rect.width) * state.w);
    const y = Math.floor(((clientY - rect.top) / rect.height) * state.h);
    if (x < 0 || x >= state.w || y < 0 || y >= state.h) return;
    const i = y * state.w + x;
    let changed = false;
    if (action === 'draw') {
      if (state.bits[i] !== 1 || state.mask[i] !== 1) {
        state.bits[i] = 1;
        state.mask[i] = 1;
        changed = true;
      }
    } else if (action === 'erase') {
      if (state.bits[i] !== 0 || state.mask[i] !== 1) {
        state.bits[i] = 0;
        state.mask[i] = 1;
        changed = true;
      }
    } else if (action === 'dontcare') {
      if (state.mask[i] !== 0) {
        state.mask[i] = 0;
        changed = true;
      }
    }
    if (changed) {
      renderDrawCanvas();
      updateHonestyMeter();
      triggerLiveSearch();
    }
  }

  el.drawCanvas.addEventListener('contextmenu', (ev) => ev.preventDefault());
  el.drawCanvas.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    el.drawCanvas.setPointerCapture(ev.pointerId);
    isPointerDown = true;
    if (ev.button === 2) {
      activePaintAction = 'dontcare';
    } else if (state.brush === 'draw') {
      // Toggle: clicking an already-lit pixel drags erase (0); clicking dark/ignored drags draw (1)
      const rect = el.drawCanvas.getBoundingClientRect();
      const x = Math.floor(((ev.clientX - rect.left) / rect.width) * state.w);
      const y = Math.floor(((ev.clientY - rect.top) / rect.height) * state.h);
      const i = (x >= 0 && x < state.w && y >= 0 && y < state.h) ? (y * state.w + x) : -1;
      activePaintAction = (i >= 0 && state.mask[i] === 1 && state.bits[i] === 1) ? 'erase' : 'draw';
    } else {
      activePaintAction = state.brush;
    }
    paintAtClient(ev.clientX, ev.clientY, activePaintAction);
  });
  el.drawCanvas.addEventListener('pointermove', (ev) => {
    if (!isPointerDown) return;
    paintAtClient(ev.clientX, ev.clientY, activePaintAction);
  });
  window.addEventListener('pointerup', () => {
    isPointerDown = false;
  });

  /* ---------- UI Event Wiring ---------- */
  el.gridModePills.addEventListener('click', (ev) => {
    const btn = ev.target.closest('button[data-mode]');
    if (btn) setGridMode(btn.dataset.mode);
  });

  el.brushBar.addEventListener('click', (ev) => {
    const btn = ev.target.closest('button[data-brush]');
    if (!btn) return;
    state.brush = btn.dataset.brush;
    el.brushBar.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b === btn));
  });

  el.datasetSelect.addEventListener('change', () => loadDataset(el.datasetSelect.value));

  el.projectionToggle.addEventListener('click', (ev) => {
    const btn = ev.target.closest('button[data-proj]');
    if (!btn) return;
    state.projection = btn.dataset.proj;
    el.projectionToggle.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b === btn));
    el.strideControls.style.display = state.projection === 'contiguous' ? 'none' : 'block';
    el.strideCountWrap.style.display = state.projection === 'multistride' ? 'flex' : 'none';
    updateHonestyMeter();
    if (state.projection === 'contiguous') triggerLiveSearch();
    else if (state.projection === 'endless') startSearch();
  });

  el.strideCountSelect.addEventListener('change', () => {
    state.strideCount = parseInt(el.strideCountSelect.value, 10);
    updateHonestyMeter();
  });

  el.bitStepSelect.addEventListener('change', () => {
    state.bitStep = parseInt(el.bitStepSelect.value, 10);
    updateHonestyMeter();
  });

  el.allowD4.addEventListener('change', () => {
    state.allowD4 = el.allowD4.checked;
    updateHonestyMeter();
    triggerLiveSearch();
  });

  el.allowInvert.addEventListener('change', () => {
    state.allowInvert = el.allowInvert.checked;
    updateHonestyMeter();
    triggerLiveSearch();
  });

  function updateEngineUI() {
    el.webgpuBtn.classList.toggle('active', state.engine === 'webgpu');
    el.wasmBtn.classList.toggle('active', state.engine === 'wasm');
    el.webgpuBtn.disabled = !state.gpu;
    el.threadsField.style.display = state.engine === 'wasm' ? 'flex' : 'none';
  }

  el.engineToggle.addEventListener('click', async (ev) => {
    const btn = ev.target.closest('button[data-engine]');
    if (!btn || btn.disabled) return;
    const next = btn.dataset.engine;
    if (next === state.engine) return;
    stopSearch();
    state.engine = next;
    updateEngineUI();
    if (state.piBytes) {
      el.searchBtn.disabled = true;
      if (state.engine === 'webgpu' && state.gpu) {
        if (!state.gpuReady) state.gpu.uploadData(state.piBytes);
        state.gpuReady = true;
      } else if (!state.workersReady) {
        el.progressText.textContent = `Loading into ${state.workerCount} WASM workers…`;
        await initWorkers();
      }
      el.searchBtn.disabled = false;
      el.progressText.textContent = 'Ready';
      if (state.appMode === 'draw' && state.projection === 'contiguous') triggerLiveSearch();
    }
  });

  el.threadsSlider.value = String(state.workerCount);
  el.threadsLabel.textContent = `${state.workerCount} ${state.workerCount === 1 ? 'core' : 'cores'}`;
  el.threadsSlider.addEventListener('input', () => {
    state.workerCount = parseInt(el.threadsSlider.value, 10);
    el.threadsLabel.textContent = `${state.workerCount} ${state.workerCount === 1 ? 'core' : 'cores'}`;
  });
  el.threadsSlider.addEventListener('change', async () => {
    if (state.piBuffer) {
      stopSearch();
      el.searchBtn.disabled = true;
      await initWorkers();
      el.searchBtn.disabled = false;
    }
  });

  el.searchBtn.addEventListener('click', () => {
    if (state.appMode === 'word') searchOrderedWord();
    else startSearch();
  });
  el.stopBtn.addEventListener('click', () => stopSearch());

  function renderWordPreview() {
    if (!el.wordPreviewCanvas || !window.PipixFont5x7) return;
    const canvas = el.wordPreviewCanvas;
    const ctx = canvas.getContext('2d');
    const glyphs = window.PipixFont5x7.parseWord(el.wordInput.value, state.wordFont);
    const W = 290;
    const H = 46;
    canvas.width = W;
    canvas.height = H;
    ctx.fillStyle = '#060b17';
    ctx.fillRect(0, 0, W, H);
    if (!glyphs.length) return;

    const gw = glyphs[0].w || 5;
    const gh = glyphs[0].h || 7;
    const totalCols = glyphs.reduce((acc, g, i) => acc + gw + (i > 0 ? (g.spaceBefore ? 3 : 1) : 0), 0);
    const cell = Math.max(2, Math.min(5, Math.floor((W - 12) / totalCols), Math.floor((H - 8) / gh)));
    const drawW = totalCols * cell;
    let curX = Math.floor((W - drawW) / 2);
    const y0 = Math.floor((H - gh * cell) / 2);

    glyphs.forEach((g, i) => {
      if (i > 0) curX += (g.spaceBefore ? 3 : 1) * cell;
      ctx.fillStyle = g.char === '♥' ? '#fb7185' : '#68caff';
      for (let y = 0; y < gh; y++) {
        for (let x = 0; x < gw; x++) {
          if (g.bits[y * gw + x]) {
            ctx.fillRect(curX + x * cell, y0 + y * cell, Math.max(1, cell - 1), Math.max(1, cell - 1));
          }
        }
      }
      curX += gw * cell;
    });
  }

  function setAppMode(nextMode) {
    stopSearch();
    state.appMode = nextMode;
    el.appModeToggle.querySelectorAll('button').forEach((b) => {
      b.classList.toggle('active', b.dataset.appmode === nextMode);
    });
    const isWord = nextMode === 'word';
    el.drawControls.style.display = isWord ? 'none' : 'flex';
    el.wordControls.style.display = isWord ? 'flex' : 'none';
    el.fairnessCard.style.display = isWord ? 'none' : 'flex';
    el.searchBtn.textContent = isWord ? 'Find Word in π' : 'Search π';
    el.resultsSub.textContent = isWord
      ? 'Ordered 5×7 exact glyphs found in π'
      : 'Click any hit to inspect & BBP-verify';
    if (isWord) {
      const dims = window.PipixFont5x7 ? window.PipixFont5x7.getFontDims(state.wordFont) : { w: 5, h: 5 };
      state.mode = `${dims.w}x${dims.h}`;
      state.w = dims.w;
      state.h = dims.h;
      el.gridDimLabel.textContent = `${dims.w}×${dims.h}`;
      el.shareLinkBtn.disabled = true;
      const glyphs = window.PipixFont5x7 ? window.PipixFont5x7.parseWord(el.wordInput.value, state.wordFont) : [];
      renderWordPreview();
      if (glyphs.length) {
        state.bits = new Uint8Array(glyphs[0].bits);
        state.mask = new Uint8Array(dims.w * dims.h).fill(1);
        renderDrawCanvas();
      }
      if (state.wordResult && state.wordResult.glyphHits.length) {
        el.previewPosterBtn.disabled = false;
        el.downloadPosterBtn.disabled = false;
      }
    } else {
      if (!GRID_CONFIGS[state.mode]) state.mode = '8x8';
      setGridMode(state.mode);
    }
  }

  el.appModeToggle.addEventListener('click', (ev) => {
    const btn = ev.target.closest('button[data-appmode]');
    if (btn) setAppMode(btn.dataset.appmode);
  });

  el.invertPatternBtn.addEventListener('click', () => {
    for (let i = 0; i < state.bits.length; i++) state.bits[i] ^= 1;
    renderDrawCanvas();
    triggerLiveSearch();
  });

  el.clearPatternBtn.addEventListener('click', () => {
    state.bits.fill(0);
    state.mask.fill(1);
    renderDrawCanvas();
    updateHonestyMeter();
    triggerLiveSearch();
  });

  el.fillMaskBtn.addEventListener('click', () => {
    state.mask.fill(1);
    renderDrawCanvas();
    updateHonestyMeter();
    triggerLiveSearch();
  });

  el.maskDrawnBtn.addEventListener('click', () => {
    const { w, h, bits } = state;
    const nextMask = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (bits[y * w + x]) {
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              const nx = x + dx, ny = y + dy;
              if (nx >= 0 && nx < w && ny >= 0 && ny < h) {
                nextMask[ny * w + nx] = 1;
              }
            }
          }
        }
      }
    }
    state.mask = nextMask;
    renderDrawCanvas();
    updateHonestyMeter();
    triggerLiveSearch();
  });

  el.showDiffToggle.addEventListener('change', () => {
    state.showDiff = el.showDiffToggle.checked;
    if (state.selectedHitIdx >= 0) selectHit(state.selectedHitIdx);
  });

  el.verifyBbpBtn.addEventListener('click', () => {
    const hit = state.hits[state.selectedHitIdx];
    if (!hit || !state.piBytes) return;
    const { rowInts } = extractHitTiles(hit);
    const myVerify = ++state.verifyId;
    el.verifyBbpBtn.disabled = true;
    el.bbpRows.innerHTML = '';
    el.bbpStatus.className = 'bbp-status muted-sm';
    el.bbpStatus.textContent = `Computing row 1 / ${state.h} via Bellard BBP…`;

    const vw = ensureVerifyWorker();
    vw.postMessage({
      type: 'verifyBellard',
      verifyId: myVerify,
      bitOffset: hit.bitOffset,
      stride: hit.stride,
      width: state.w,
      height: state.h,
      expectedRows: rowInts,
    });
  });

  /* ---------- Poster Export & Shareable Permalink ---------- */
  function currentHitKey(hit) {
    return hit ? `${hit.bitOffset}:${hit.stride}:${state.w}x${state.h}` : '';
  }

  function renderCurrentPoster(canvas) {
    if (!state.piBytes || !window.PipixPoster) return false;
    const useAlt = state.posterLayout !== 'classic' && window.PipixPosterStyles;
    if (state.posterMode === 'word') {
      if (!state.wordResult || !state.wordResult.glyphHits.length) return false;
      const opts = {
        mode: 'word',
        ratio: state.posterRatio,
        themeName: state.posterTheme,
        motif: state.posterMotif,
        word: state.wordResult.word,
        title: el.posterTitleInput.value,
        dedication: el.posterDedicationInput.value,
        glyphHits: state.wordResult.glyphHits,
        piBytes: state.piBytes,
      };
      if (useAlt) window.PipixPosterStyles.render(state.posterLayout, canvas, opts);
      else window.PipixPoster.renderWordPoster(canvas, opts);
      return true;
    }
    const hit = state.hits[state.selectedHitIdx];
    if (!hit) return false;
    const opts = {
      mode: 'single',
      ratio: state.posterRatio,
      themeName: state.posterTheme,
      motif: state.posterMotif,
      title: el.posterTitleInput.value,
      dedication: el.posterDedicationInput.value,
      showDiff: state.showDiff,
      bbpVerified: state.verifiedHitKey === currentHitKey(hit),
      w: state.w,
      h: state.h,
      bits: state.bits,
      mask: state.mask,
      hit,
      piBytes: state.piBytes,
      symName: SYM_NAMES[hit.symId],
    };
    if (useAlt) window.PipixPosterStyles.render(state.posterLayout, canvas, opts);
    else window.PipixPoster.renderPoster(canvas, opts);
    return true;
  }

  function updateModalButtons() {
    const layouts = window.PipixPosterStyles ? window.PipixPosterStyles.LAYOUTS : [];
    const curLayout = layouts.find((l) => l.id === state.posterLayout);
    el.modalLayoutBtn.textContent = `Style: ${curLayout ? curLayout.label : 'Classic Mesh'}`;
    el.modalMotifBtn.style.display = state.posterLayout === 'classic' ? 'inline-block' : 'none';
    const motifs = window.PipixPoster ? window.PipixPoster.PI_MOTIFS : [];
    const curMotif = motifs.find((m) => m.id === state.posterMotif);
    el.modalMotifBtn.textContent = `π: ${curMotif ? curMotif.label : 'Archimedes'}`;
    el.modalDimLabel.textContent = state.posterRatio === '3:2' ? '2400×1600 PNG (3:2 Postcard)' : '2400×1800 PNG (4:3 Wall)';
    el.modalThemeBtn.textContent = `Theme: ${state.posterTheme === 'archival' ? 'Archival Ink' : 'Observatory'}`;
    el.modalRatioBtn.textContent = `Ratio: ${state.posterRatio}`;
    el.modalDiffBtn.style.display = (state.posterMode === 'word' || state.posterLayout !== 'classic') ? 'none' : 'inline-block';
    el.modalDiffBtn.textContent = `Diff: ${state.showDiff ? 'ON' : 'OFF'}`;
  }

  function openPosterModal(mode = 'single') {
    state.posterMode = mode;
    if (!renderCurrentPoster(el.posterPreviewCanvas)) return;
    updateModalButtons();
    el.posterModal.style.display = 'flex';
  }

  function downloadPosterPng() {
    const offscreen = document.createElement('canvas');
    if (!renderCurrentPoster(offscreen)) return;
    const a = document.createElement('a');
    if (state.posterMode === 'word' && state.wordResult) {
      const slug = state.wordResult.word.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'word';
      a.download = `pipix-word-${slug}.png`;
    } else {
      const hit = state.hits[state.selectedHitIdx];
      if (!hit) return;
      const slug = (el.posterTitleInput.value.trim() || `${state.w}x${state.h}`)
        .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      a.download = `pipix-${slug}-bit${hit.bitOffset}-s${hit.stride}.png`;
    }
    a.href = offscreen.toDataURL('image/png');
    a.click();
  }

  function encodeShareHash() {
    const hit = state.hits[state.selectedHitIdx];
    if (!hit) return '';
    let patStr = '';
    for (let i = 0; i < state.w * state.h; i++) {
      patStr += !state.mask[i] ? '.' : (state.bits[i] ? '1' : '0');
    }
    const payload = {
      m: state.mode,
      p: patStr,
      b: hit.bitOffset,
      s: hit.stride,
      y: hit.symId,
      v: hit.inverted ? 1 : 0,
      e: hit.errors,
      k: hit.maskBits,
      d: state.dataset,
      t: el.posterTitleInput.value.trim() || undefined,
    };
    return '#p=' + btoa(unescape(encodeURIComponent(JSON.stringify(payload))));
  }

  function tryParseShareHash() {
    if (!location.hash.startsWith('#p=')) return null;
    try {
      const json = decodeURIComponent(escape(atob(location.hash.slice(3))));
      return JSON.parse(json);
    } catch {
      return null;
    }
  }

  el.posterRatioToggle.addEventListener('click', (ev) => {
    const btn = ev.target.closest('button[data-ratio]');
    if (!btn) return;
    state.posterRatio = btn.dataset.ratio;
    el.posterRatioToggle.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b === btn));
  });

  el.posterThemeToggle.addEventListener('click', (ev) => {
    const btn = ev.target.closest('button[data-theme]');
    if (!btn) return;
    state.posterTheme = btn.dataset.theme;
    el.posterThemeToggle.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b === btn));
  });

  el.previewPosterBtn.addEventListener('click', () => openPosterModal(state.appMode === 'word' ? 'word' : 'single'));
  el.downloadPosterBtn.addEventListener('click', () => {
    state.posterMode = state.appMode === 'word' ? 'word' : 'single';
    downloadPosterPng();
  });

  /* ---------- Multi-Glyph Ordered Word Search (5x7 Exact) ---------- */
  async function findExactGlyphInRange(glyphBits, gw, gh, sliceStartByte, sliceEndByte, myJob) {
    const maskN = new Uint8Array(gw * gh).fill(1);
    const contigOnly = state.wordContigOnly;
    const bitStep = contigOnly ? 1 : 8; // Contiguous checks every bit at S=gw; wrapped sweeps strides
    const sliceStartBit = sliceStartByte * 8;
    const sliceEndBit = sliceEndByte * 8;
    const fitsDisjoint = (h) => h.bitOffset >= sliceStartBit && (h.bitOffset + (gh - 1) * h.stride + gw) < sliceEndBit;

    if (state.engine === 'webgpu' && state.gpu && state.gpuReady) {
      const gpu = state.gpu;
      gpu.setPattern(gw, gh, glyphBits, maskN, state.allowD4, state.allowInvert);
      const startPos = Math.floor(sliceStartBit / bitStep);
      const endPos = Math.floor(sliceEndBit / bitStep);
      const totalPos = Math.max(1, endPos - startPos);
      const POS_CHUNK = Math.min(gpu.maxWorkgroupsX * 256, 8 * 1024 * 1024);

      if (contigOnly) {
        // Strict 0-error exact contiguous scan at S = gw (never falls back to approximate!)
        for (let off = 0; off < totalPos && myJob === state.jobId; off += POS_CHUNK) {
          const numPos = Math.min(POS_CHUNK, totalPos - off);
          const { hits } = await gpu.scanBatch({
            startPos: startPos + off,
            numPos,
            bitStep: 1,
            strideStart: gw,
            numStrides: 1,
            maxErr: 0,
          });
          if (myJob !== state.jobId) return null;
          const valid = hits.filter(fitsDisjoint);
          if (valid.length) {
            valid.sort((a, b) => a.bitOffset - b.bitOffset);
            return valid[0];
          }
        }
        return null;
      }

      const STRIDE_BATCH = 64;
      const maxStride = Math.min(500000, Math.floor((sliceEndBit - sliceStartBit - 64) / (gh - 1)));

      for (let st = gw; st < maxStride && myJob === state.jobId; st += STRIDE_BATCH) {
        const numStrides = Math.min(STRIDE_BATCH, maxStride - st);
        for (let off = 0; off < totalPos && myJob === state.jobId; off += POS_CHUNK) {
          const numPos = Math.min(POS_CHUNK, totalPos - off);
          const { hits } = await gpu.scanBatch({
            startPos: startPos + off,
            numPos,
            bitStep,
            strideStart: st,
            numStrides,
            maxErr: 0,
          });
          if (myJob !== state.jobId) return null;
          const valid = hits.filter(fitsDisjoint);
          if (valid.length) {
            valid.sort((a, b) => (a.stride - b.stride) || (a.bitOffset - b.bitOffset));
            return valid[0];
          }
        }
      }
      return null;
    }

    // WASM CPU fallback
    if (!state.workersReady) await initWorkers();
    const w0 = state.workers[0];
    await new Promise((resolve) => {
      const onMsg = (ev) => {
        if (ev.data.type === 'patternSet' && ev.data.jobId === myJob) {
          w0.removeEventListener('message', onMsg);
          resolve();
        }
      };
      w0.addEventListener('message', onMsg);
      w0.postMessage({
        type: 'setPattern',
        jobId: myJob,
        width: gw,
        height: gh,
        bits: glyphBits,
        mask: maskN,
        allowD4: state.allowD4,
        allowInvert: state.allowInvert,
      });
    });

    if (contigOnly) {
      const hits = await new Promise((resolve) => {
        const onMsg = (ev) => {
          if (ev.data.type === 'batchDone' && ev.data.jobId === myJob) {
            w0.removeEventListener('message', onMsg);
            resolve(ev.data.hits || []);
          }
        };
        w0.addEventListener('message', onMsg);
        w0.postMessage({
          type: 'scanContiguous',
          jobId: myJob,
          startByte: sliceStartByte,
          endByte: sliceEndByte,
          maxErr: 0,
          exactOnly: true,
          maxHits: 8,
        });
      });
      if (myJob !== state.jobId) return null;
      const valid = hits.filter(fitsDisjoint);
      valid.sort((a, b) => a.bitOffset - b.bitOffset);
      return valid[0] || null;
    }

    const maxStride = Math.min(200000, Math.floor((sliceEndBit - sliceStartBit - 64) / (gh - 1)));
    for (let st = gw; st < maxStride && myJob === state.jobId; st += 16) {
      const hits = await new Promise((resolve) => {
        const onMsg = (ev) => {
          if (ev.data.type === 'batchDone' && ev.data.jobId === myJob) {
            w0.removeEventListener('message', onMsg);
            resolve(ev.data.hits || []);
          }
        };
        w0.addEventListener('message', onMsg);
        w0.postMessage({
          type: 'scanStrides',
          jobId: myJob,
          strideStart: st,
          strideEnd: Math.min(maxStride, st + 16),
          startByte: sliceStartByte,
          endByte: sliceEndByte,
          bitStep,
          maxErr: 0,
          exactOnly: true,
          maxHits: 8,
        });
      });
      if (myJob !== state.jobId) return null;
      const valid = hits.filter(fitsDisjoint);
      if (valid.length) {
        valid.sort((a, b) => (a.stride - b.stride) || (a.bitOffset - b.bitOffset));
        return valid[0];
      }
    }
    return null;
  }

  async function searchOrderedWord() {
    if (!state.piBytes || !window.PipixFont5x7) return;
    const glyphs = window.PipixFont5x7.parseWord(el.wordInput.value, state.wordFont);
    if (!glyphs.length) return;

    const gw = glyphs[0].w || 5;
    const gh = glyphs[0].h || 7;
    stopSearch();
    const myJob = ++state.jobId;
    state.searching = true;
    state.wordResult = null;
    state.mode = gh === 5 ? '5x5' : '5x7';
    state.w = gw;
    state.h = gh;
    state.hits = [];
    state.selectedHitIdx = -1;
    el.gridDimLabel.textContent = `${gw}×${gh}`;
    el.stopBtn.disabled = false;
    el.previewPosterBtn.disabled = true;
    el.downloadPosterBtn.disabled = true;
    el.wordStatusBadge.textContent = `0/${glyphs.length} found`;
    el.scanStatusBadge.textContent = 'Word Search…';
    el.progressFill.classList.remove('endless');
    el.progressFill.style.width = '0%';
    el.progressText.textContent = `Searching "${glyphs[0].char}" (1/${glyphs.length})…`;
    el.rateText.textContent = state.engine === 'webgpu' ? 'WebGPU ⚡' : 'WASM CPU';
    renderHitsList();

    const wordStr = glyphs.map((g) => (g.spaceBefore ? ' ' : '') + g.char).join('');
    el.wordGlyphChips.innerHTML = '';
    const chipEls = glyphs.map((g) => {
      const span = document.createElement('button');
      span.type = 'button';
      span.className = 'glyph-chip';
      span.textContent = `${g.char} …`;
      el.wordGlyphChips.appendChild(span);
      return span;
    });

    // In Contiguous mode, advance sequentially right after each found glyph (no artificial slice walls!);
    // in Wrapped mode, partition into k disjoint slices so every glyph gets equal stride room.
    const totalBytes = state.piBytes.length;
    const sliceBytes = Math.floor(totalBytes / glyphs.length);
    const glyphHits = [];
    const t0 = performance.now();
    let seqCursorByte = 0;

    for (let i = 0; i < glyphs.length && myJob === state.jobId; i++) {
      // Show the exact glyph currently being hunted on the main canvas!
      state.bits = new Uint8Array(glyphs[i].bits);
      state.mask = new Uint8Array(gw * gh).fill(1);
      renderDrawCanvas();

      chipEls[i].classList.add('active');
      chipEls[i].textContent = `${glyphs[i].char} ⏳`;
      el.wordStatusBadge.textContent = `${glyphs[i].char} (${i + 1}/${glyphs.length})…`;
      el.progressText.textContent = `Hunting "${glyphs[i].char}" (${i + 1}/${glyphs.length}) · ${formatElapsed((performance.now() - t0) / 1000)}`;
      el.progressFill.style.width = `${((i / glyphs.length) * 100).toFixed(1)}%`;

      const sByte = state.wordContigOnly ? seqCursorByte : i * sliceBytes;
      const eByte = state.wordContigOnly ? totalBytes : ((i === glyphs.length - 1) ? totalBytes : (i + 1) * sliceBytes);
      const hit = (sByte < eByte) ? await findExactGlyphInRange(glyphs[i].bits, gw, gh, sByte, eByte, myJob) : null;
      if (myJob !== state.jobId) return;

      chipEls[i].classList.remove('active');
      if (hit) {
        if (state.wordContigOnly) {
          seqCursorByte = Math.ceil((hit.bitOffset + (gh - 1) * hit.stride + gw) / 8);
        }
        hit.glyphChar = glyphs[i].char;
        hit.glyphBits = new Uint8Array(glyphs[i].bits);
        const entry = {
          char: glyphs[i].char,
          spaceBefore: !!glyphs[i].spaceBefore,
          w: gw,
          h: gh,
          bits: glyphs[i].bits,
          hit,
          symName: SYM_NAMES[hit.symId],
        };
        glyphHits.push(entry);
        const hitIdx = state.hits.length;
        state.hits.push(hit);
        renderHitsList();
        selectHit(hitIdx);

        chipEls[i].classList.add('found');
        chipEls[i].textContent = `${glyphs[i].char} ✓`;
        chipEls[i].title = `Exact 5×7 @ bit ${hit.bitOffset.toLocaleString()} (S=${hit.stride}) — click to inspect`;
        chipEls[i].addEventListener('click', () => selectHit(hitIdx));
      } else {
        chipEls[i].textContent = `${glyphs[i].char} ✗`;
      }
    }

    if (myJob === state.jobId) {
      state.searching = false;
      el.stopBtn.disabled = true;
      const elapsedSec = (performance.now() - t0) / 1000;
      el.progressFill.style.width = '100%';
      el.progressText.textContent = `${glyphHits.length}/${glyphs.length} glyphs · ${formatElapsed(elapsedSec)}`;
      el.scanStatusBadge.textContent = `Done (${formatElapsed(elapsedSec)})`;
      if (glyphHits.length === glyphs.length) {
        state.wordResult = { word: wordStr, glyphHits };
        el.wordStatusBadge.textContent = `✓ ${glyphHits.length}/${glyphs.length} exact`;
        el.previewPosterBtn.disabled = false;
        el.downloadPosterBtn.disabled = false;
        openPosterModal('word');
      } else {
        el.wordStatusBadge.textContent = state.wordContigOnly && state.dataset !== '128m'
          ? `${glyphHits.length}/${glyphs.length} (try 128 MB!)`
          : `${glyphHits.length}/${glyphs.length} found`;
      }
    }
  }

  el.insertHeartBtn.addEventListener('click', () => {
    if (el.wordInput.value.length < 32) el.wordInput.value += '♥';
    renderWordPreview();
    el.wordInput.focus();
  });
  el.insertPiBtn.addEventListener('click', () => {
    if (el.wordInput.value.length < 32) el.wordInput.value += 'π';
    renderWordPreview();
    el.wordInput.focus();
  });
  el.wordContigOnly.addEventListener('change', () => {
    state.wordContigOnly = el.wordContigOnly.checked;
  });
  el.wordFontSelect.addEventListener('change', async () => {
    state.wordFont = el.wordFontSelect.value;
    if (state.wordFont === 'tiny5') {
      if (window.PipixFont5x7 && window.PipixFont5x7.ensureTiny5Loaded) {
        await window.PipixFont5x7.ensureTiny5Loaded();
      }
      if (!state.wordContigOnly) {
        state.wordContigOnly = true;
        el.wordContigOnly.checked = true;
      }
    }
    renderWordPreview();
    if (state.appMode === 'word' && window.PipixFont5x7) {
      const glyphs = window.PipixFont5x7.parseWord(el.wordInput.value, state.wordFont);
      if (glyphs.length) {
        state.w = glyphs[0].w || 5;
        state.h = glyphs[0].h || 7;
        el.gridDimLabel.textContent = `${state.w}×${state.h}`;
        state.bits = new Uint8Array(glyphs[0].bits);
        state.mask = new Uint8Array(state.w * state.h).fill(1);
        renderDrawCanvas();
      }
    }
  });
  el.wordInput.addEventListener('input', renderWordPreview);
  el.wordInput.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && state.appMode === 'word') searchOrderedWord();
  });
  el.shareLinkBtn.addEventListener('click', async () => {
    const hash = encodeShareHash();
    if (!hash) return;
    const url = location.origin + location.pathname + hash;
    history.replaceState(null, '', hash);
    try {
      await navigator.clipboard.writeText(url);
      const prev = el.shareLinkBtn.textContent;
      el.shareLinkBtn.textContent = 'Copied!';
      setTimeout(() => { el.shareLinkBtn.textContent = prev; }, 1400);
    } catch {
      prompt('Copy share link:', url);
    }
  });

  el.modalCloseBtn.addEventListener('click', () => { el.posterModal.style.display = 'none'; });
  el.posterModal.addEventListener('click', (ev) => {
    if (ev.target === el.posterModal) el.posterModal.style.display = 'none';
  });
  el.modalDownloadBtn.addEventListener('click', downloadPosterPng);
  el.modalLayoutBtn.addEventListener('click', () => {
    const layouts = window.PipixPosterStyles ? window.PipixPosterStyles.LAYOUTS : [];
    if (!layouts.length) return;
    const idx = layouts.findIndex((l) => l.id === state.posterLayout);
    state.posterLayout = layouts[(idx + 1) % layouts.length].id;
    updateModalButtons();
    renderCurrentPoster(el.posterPreviewCanvas);
  });
  el.modalMotifBtn.addEventListener('click', () => {
    const motifs = window.PipixPoster ? window.PipixPoster.PI_MOTIFS : [];
    if (!motifs.length) return;
    const idx = motifs.findIndex((m) => m.id === state.posterMotif);
    state.posterMotif = motifs[(idx + 1) % motifs.length].id;
    updateModalButtons();
    renderCurrentPoster(el.posterPreviewCanvas);
  });
  el.modalThemeBtn.addEventListener('click', () => {
    state.posterTheme = state.posterTheme === 'observatory' ? 'archival' : 'observatory';
    el.posterThemeToggle.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.theme === state.posterTheme));
    updateModalButtons();
    renderCurrentPoster(el.posterPreviewCanvas);
  });
  el.modalRatioBtn.addEventListener('click', () => {
    state.posterRatio = state.posterRatio === '4:3' ? '3:2' : '4:3';
    el.posterRatioToggle.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.ratio === state.posterRatio));
    updateModalButtons();
    renderCurrentPoster(el.posterPreviewCanvas);
  });
  el.modalDiffBtn.addEventListener('click', () => {
    state.showDiff = !state.showDiff;
    el.showDiffToggle.checked = state.showDiff;
    if (state.selectedHitIdx >= 0) selectHit(state.selectedHitIdx);
    updateModalButtons();
    renderCurrentPoster(el.posterPreviewCanvas);
  });

  /* ---------- Floating ? Popover Positioning (never clipped by sidebar scroll) ---------- */
  document.querySelectorAll('.info-term').forEach((term) => {
    const pop = term.querySelector('.info-popover');
    if (!pop) return;
    const place = () => {
      const r = term.getBoundingClientRect();
      const popW = Math.min(280, window.innerWidth - 24);
      const left = Math.max(12, Math.min(r.left, window.innerWidth - popW - 12));
      const top = Math.min(r.bottom + 6, window.innerHeight - 140);
      pop.style.left = `${left}px`;
      pop.style.top = `${Math.max(12, top)}px`;
    };
    term.addEventListener('mouseenter', place);
    term.addEventListener('focus', place);
  });

  /* ---------- Service Worker Registration ---------- */
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }

  /* ---------- Boot ---------- */
  (async () => {
    const shared = tryParseShareHash();
    if (shared && GRID_CONFIGS[shared.m]) {
      setAppMode('draw');
      setGridMode(shared.m);
      if (typeof shared.p === 'string') {
        for (let i = 0; i < state.w * state.h && i < shared.p.length; i++) {
          const ch = shared.p[i];
          state.mask[i] = ch === '.' ? 0 : 1;
          state.bits[i] = ch === '1' ? 1 : 0;
        }
        if (shared.t) el.posterTitleInput.value = shared.t;
        renderDrawCanvas();
        updateHonestyMeter();
      }
    } else {
      if (window.PipixFont5x7 && window.PipixFont5x7.ensureTiny5Loaded) {
        await window.PipixFont5x7.ensureTiny5Loaded();
      }
      setAppMode('word');
    }
    if (window.PipixWebGPU) {
      state.gpu = await window.PipixWebGPU.init();
    }
    if (state.gpu) {
      state.engine = 'webgpu';
      el.engineBadge.textContent = 'GPU ready';
    } else {
      state.engine = 'wasm';
      el.engineBadge.textContent = 'CPU SIMD only';
    }
    updateEngineUI();

    const startDataset = (shared && ['4m', '32m', '128m', '256m'].includes(shared.d)) ? shared.d : '4m';
    el.datasetSelect.value = startDataset;
    await loadDataset(startDataset);

    if (shared && typeof shared.b === 'number') {
      stopSearch();
      state.hits = [{
        bitOffset: shared.b,
        stride: shared.s || state.w,
        errors: shared.e || 0,
        maskBits: shared.k || countMaskBits(),
        symId: shared.y || 0,
        inverted: shared.v === 1,
      }];
      renderHitsList();
      selectHit(0);
    }
  })();
})();
