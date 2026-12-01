let printScale = 20;
const $ = id => document.getElementById(id);

// --- Tabs ---
function switchTab(name) {
  const isMat = name === 'mat';
  $('tabMat').classList.toggle('active', isMat);
  $('tabStudy').classList.toggle('active', !isMat);
  $('viewMat').classList.toggle('active', isMat);
  $('viewStudy').classList.toggle('active', !isMat);
  if (!isMat) {
    renderRefBase();
    fitFrameToRatio(false);
    renderDrawing();
  }
}
$('tabMat').addEventListener('click', () => switchTab('mat'));
$('tabStudy').addEventListener('click', () => switchTab('study'));

// --- MAT CALCULATOR ---
let stepOffset = 0;

function updateMat() {
  const w = Math.max(1, parseInt($('w').value, 10) || 1);
  const h = Math.max(1, parseInt($('h').value, 10) || 1);
  const m = Math.max(0, parseInt($('margin').value, 10) || 0);
  const mode = $('orient').value;

  const landscape = mode === 'auto' ? w >= h : mode === 'land';
  const rw = landscape ? 37 : 25;
  const rh = landscape ? 25 : 37;

  const minK = Math.max(
    3,
    Math.ceil((w + 2 * m) / rw),
    Math.ceil((h + 2 * m) / rh)
  );
  if (minK + stepOffset < minK) stepOffset = 0;
  const k = minK + stepOffset;

  const cw = k * rw;
  const ch = k * rh;
  const x = Math.floor((cw - w) / 2);
  const y = Math.floor((ch - h) / 2);
  const mr = cw - w - x;
  const mb = ch - h - y;

  $('canvas1x').textContent = `${cw} × ${ch}`;
  $('corner').textContent = `(${x}, ${y})`;
  $('margins').textContent = `${x} / ${mr} · ${y} / ${mb} px`;
  $('printScaleVal').textContent = `${printScale}×`;
  $('exportSize').textContent = `${cw * printScale} × ${ch * printScale} px`;

  const maxPrev = 260;
  const ratio = cw / ch;
  const pw = ratio >= 1 ? maxPrev : Math.round(maxPrev * ratio);
  const ph = ratio >= 1 ? Math.round(maxPrev / ratio) : maxPrev;

  const matEl = $('matBox');
  const artEl = $('artBox');
  matEl.style.width = `${pw}px`;
  matEl.style.height = `${ph}px`;
  artEl.style.left = `${(x / cw) * 100}%`;
  artEl.style.top = `${(y / ch) * 100}%`;
  artEl.style.width = `${(w / cw) * 100}%`;
  artEl.style.height = `${(h / ch) * 100}%`;

  const minEdge = Math.min(x, mr, y, mb);
  const bleedPx = Math.ceil(Math.max(cw, ch) * 0.03);
  $('note').textContent = minEdge < bleedPx
    ? `Borderless overscan (~3%, ~${bleedPx}px) may touch the art edge. Tap + for a wider mat.`
    : `Safe for borderless print (~${bleedPx}px overscan stays inside the margin).`;
}

['w', 'h', 'margin', 'orient'].forEach(id => {
  $(id).addEventListener('input', () => { stepOffset = 0; updateMat(); });
});
$('inc').addEventListener('click', () => { stepOffset++; updateMat(); });
$('dec').addEventListener('click', () => { stepOffset = Math.max(0, stepOffset - 1); updateMat(); });
$('scaleInc').addEventListener('click', () => { printScale = Math.min(50, printScale + 1); updateMat(); });
$('scaleDec').addEventListener('click', () => { printScale = Math.max(1, printScale - 1); updateMat(); });
updateMat();

// --- STUDY TOOL ---
const state = {
  srcCanvas: document.createElement('canvas'),
  pixelCanvas: document.createElement('canvas'),
  origImage: null,
  origUrl: null,
  natW: 300,
  natH: 400,
  // Aspect-locked full drawing frame on original photo (float coords in srcCanvas)
  cx: 0,
  cy: 87.5,
  cw: 300,
  ch: 225,
  refScale: 1,
  showRefGrid: true,
  // Freeform practice study selector on 1x pixelCanvas (integer 1x coords)
  sx: 42,
  sy: 30,
  sw: 16,
  sh: 16,
  drawDispScale: 4,
  showOutGrid: true
};

function getDrawDims() {
  const dw = Math.max(2, Math.min(512, parseInt($('drawW').value, 10) || 100));
  const dh = Math.max(2, Math.min(512, parseInt($('drawH').value, 10) || 75));
  return { dw, dh, ratio: dw / dh };
}

function loadImageSource(url, isObjectUrl) {
  const img = new Image();
  img.onload = () => {
    if (state.origUrl) URL.revokeObjectURL(state.origUrl);
    state.origUrl = isObjectUrl ? url : null;
    state.origImage = img;
    state.natW = img.width;
    state.natH = img.height;
    const maxWork = 720;
    const r = Math.min(1, maxWork / Math.max(img.width, img.height));
    const ww = Math.max(1, Math.round(img.width * r));
    const wh = Math.max(1, Math.round(img.height * r));
    state.srcCanvas.width = ww;
    state.srcCanvas.height = wh;
    state.srcCanvas.getContext('2d').drawImage(img, 0, 0, ww, wh);

    $('srcInfo').textContent = `Orig: ${img.width}×${img.height}`;
    renderRefBase();
    fitFrameToRatio(true);
    renderDrawing();
  };
  img.onerror = () => {
    if (isObjectUrl) URL.revokeObjectURL(url);
  };
  img.src = url;
}

function getMaxStage() {
  return Math.max(220, Math.min(440, window.innerWidth - 76));
}

function renderRefBase() {
  const sw = state.srcCanvas.width;
  const sh = state.srcCanvas.height;
  const maxStage = getMaxStage();
  const scale = Math.min(1, maxStage / Math.max(sw, sh));
  state.refScale = scale;

  const rc = $('refCanvas');
  rc.width = Math.round(sw * scale);
  rc.height = Math.round(sh * scale);
  rc.getContext('2d').drawImage(state.srcCanvas, 0, 0, rc.width, rc.height);
}

function fitFrameToRatio(maximize = false) {
  const sw = state.srcCanvas.width;
  const sh = state.srcCanvas.height;
  const { ratio } = getDrawDims();

  const centerX = maximize ? sw / 2 : state.cx + state.cw / 2;
  const centerY = maximize ? sh / 2 : state.cy + state.ch / 2;

  let nw, nh;
  if (maximize) {
    if (sw / sh >= ratio) {
      nh = sh;
      nw = nh * ratio;
    } else {
      nw = sw;
      nh = nw / ratio;
    }
  } else {
    const area = state.cw * state.ch;
    nw = Math.sqrt(area * ratio);
    nh = nw / ratio;
    if (nw > sw) { nw = sw; nh = nw / ratio; }
    if (nh > sh) { nh = sh; nw = nh * ratio; }
  }

  state.cw = Math.max(2, nw);
  state.ch = Math.max(2, nh);
  state.cx = Math.max(0, Math.min(sw - state.cw, centerX - state.cw / 2));
  state.cy = Math.max(0, Math.min(sh - state.ch, centerY - state.ch / 2));
  updateFrameOverlay();
}

function updateFrameOverlay() {
  const sw = state.srcCanvas.width;
  const sh = state.srcCanvas.height;
  const scale = state.refScale;
  const { dw, dh } = getDrawDims();

  const dispL = state.cx * scale;
  const dispT = state.cy * scale;
  const dispW = state.cw * scale;
  const dispH = state.ch * scale;

  const box = $('frameBox');
  const dim = $('frameDim');
  box.style.left = dim.style.left = `${dispL}px`;
  box.style.top = dim.style.top = `${dispT}px`;
  box.style.width = dim.style.width = `${dispW}px`;
  box.style.height = dim.style.height = `${dispH}px`;

  const cellW = dispW / dw;
  const cellH = dispH / dh;
  if (state.showRefGrid && cellW >= 3 && cellH >= 3) {
    box.style.backgroundImage =
      `linear-gradient(to right, rgba(255,207,110,0.34) 1px, transparent 1px),` +
      `linear-gradient(to bottom, rgba(255,207,110,0.34) 1px, transparent 1px)`;
    box.style.backgroundSize = `${cellW}px ${cellH}px`;
  } else {
    box.style.backgroundImage = 'none';
  }

  const origW = Math.round((state.cw / sw) * state.natW);
  const origH = Math.round((state.ch / sh) * state.natH);
  const pxRatioW = (origW / dw).toFixed(1);
  const pxRatioH = (origH / dh).toFixed(1);
  $('frameInfo').textContent = `Frame: ${origW}×${origH} orig · 1 px = ${pxRatioW}×${pxRatioH}`;
}

function boxBlur(imgData, radius) {
  if (radius < 1) return imgData;
  const { width: w, height: h, data } = imgData;
  if (w < 2 || h < 2) return imgData;
  const tmp = new Uint8ClampedArray(data.length);
  const div = radius * 2 + 1;

  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < h; y++) {
      let r = 0, g = 0, b = 0;
      const row = y * w;
      for (let i = -radius; i <= radius; i++) {
        const idx = (row + Math.min(w - 1, Math.max(0, i))) * 4;
        r += data[idx]; g += data[idx + 1]; b += data[idx + 2];
      }
      for (let x = 0; x < w; x++) {
        const out = (row + x) * 4;
        tmp[out] = r / div; tmp[out + 1] = g / div; tmp[out + 2] = b / div; tmp[out + 3] = 255;
        const addIdx = (row + Math.min(w - 1, x + radius + 1)) * 4;
        const subIdx = (row + Math.max(0, x - radius)) * 4;
        r += data[addIdx] - data[subIdx];
        g += data[addIdx + 1] - data[subIdx + 1];
        b += data[addIdx + 2] - data[subIdx + 2];
      }
    }
    for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0;
      for (let i = -radius; i <= radius; i++) {
        const idx = (Math.min(h - 1, Math.max(0, i)) * w + x) * 4;
        r += tmp[idx]; g += tmp[idx + 1]; b += tmp[idx + 2];
      }
      for (let y = 0; y < h; y++) {
        const out = (y * w + x) * 4;
        data[out] = r / div; data[out + 1] = g / div; data[out + 2] = b / div; data[out + 3] = 255;
        const addIdx = (Math.min(h - 1, y + radius + 1) * w + x) * 4;
        const subIdx = (Math.max(0, y - radius) * w + x) * 4;
        r += tmp[addIdx] - tmp[subIdx];
        g += tmp[addIdx + 1] - tmp[subIdx + 1];
        b += tmp[addIdx + 2] - tmp[subIdx + 2];
      }
    }
  }
  return imgData;
}

function renderDrawing() {
  const { dw, dh } = getDrawDims();
  const blur = parseInt($('blurRange').value, 10) || 0;
  $('blurVal').textContent = blur;
  $('drawDimLabel').textContent = `${dw} × ${dh}`;

  // 1. Extract framed area
  const fx = Math.round(state.cx);
  const fy = Math.round(state.cy);
  const fw = Math.max(1, Math.round(state.cw));
  const fh = Math.max(1, Math.round(state.ch));

  const work = document.createElement('canvas');
  work.width = fw;
  work.height = fh;
  const wctx = work.getContext('2d');
  wctx.drawImage(state.srcCanvas, fx, fy, fw, fh, 0, 0, fw, fh);

  if (blur > 0 && fw > 1 && fh > 1) {
    const effBlur = Math.min(blur, Math.floor(Math.min(fw, fh) / 2));
    if (effBlur > 0) {
      const id = wctx.getImageData(0, 0, fw, fh);
      wctx.putImageData(boxBlur(id, effBlur), 0, 0);
    }
  }

  // 2. Downsample to 1x full drawing grid
  const pc = state.pixelCanvas;
  pc.width = dw;
  pc.height = dh;
  const pctx = pc.getContext('2d');
  pctx.imageSmoothingEnabled = true;
  pctx.imageSmoothingQuality = 'high';
  pctx.clearRect(0, 0, dw, dh);
  pctx.drawImage(work, 0, 0, dw, dh);

  // 3. Render magnified pixel canvas
  const maxStage = getMaxStage();
  const dispScale = Math.max(2, Math.floor(maxStage / Math.max(dw, dh)));
  state.drawDispScale = dispScale;

  const dc = $('drawCanvas');
  dc.width = dw * dispScale;
  dc.height = dh * dispScale;
  const dctx = dc.getContext('2d');
  dctx.imageSmoothingEnabled = false;
  dctx.drawImage(pc, 0, 0, dc.width, dc.height);

  if (state.showOutGrid && dispScale >= 4) {
    dctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    dctx.lineWidth = 1;
    dctx.beginPath();
    for (let x = 1; x < dw; x++) {
      dctx.moveTo(x * dispScale + 0.5, 0);
      dctx.lineTo(x * dispScale + 0.5, dc.height);
    }
    for (let y = 1; y < dh; y++) {
      dctx.moveTo(0, y * dispScale + 0.5);
      dctx.lineTo(dc.width, y * dispScale + 0.5);
    }
    dctx.stroke();
  }

  updateStudyBlock(false);
}

let renderRaf = 0;
function scheduleRenderDrawing() {
  if (renderRaf) return;
  renderRaf = requestAnimationFrame(() => {
    renderRaf = 0;
    renderDrawing();
  });
}

function getStudyOrigRect() {
  const dw = state.pixelCanvas.width || 1;
  const dh = state.pixelCanvas.height || 1;
  const srcW = state.srcCanvas.width || 1;
  const srcH = state.srcCanvas.height || 1;

  const u0 = (state.cx + (state.sx / dw) * state.cw) / srcW;
  const v0 = (state.cy + (state.sy / dh) * state.ch) / srcH;
  const uW = ((state.sw / dw) * state.cw) / srcW;
  const vH = ((state.sh / dh) * state.ch) / srcH;

  const ox = Math.max(0, Math.min(state.natW - 1, Math.round(u0 * state.natW)));
  const oy = Math.max(0, Math.min(state.natH - 1, Math.round(v0 * state.natH)));
  const ow = Math.max(1, Math.min(state.natW - ox, Math.round(uW * state.natW)));
  const oh = Math.max(1, Math.min(state.natH - oy, Math.round(vH * state.natH)));
  return { ox, oy, ow, oh };
}

function updateStudyBlock(syncInputs = false) {
  const dw = state.pixelCanvas.width;
  const dh = state.pixelCanvas.height;
  const scale = state.drawDispScale;

  const rawW = parseInt($('studyW').value, 10);
  const rawH = parseInt($('studyH').value, 10);
  state.sw = Math.max(1, Math.min(dw, (!Number.isNaN(rawW) && rawW > 0) ? rawW : state.sw));
  state.sh = Math.max(1, Math.min(dh, (!Number.isNaN(rawH) && rawH > 0) ? rawH : state.sh));
  if (syncInputs) {
    $('studyW').value = state.sw;
    $('studyH').value = state.sh;
  }

  state.sx = Math.max(0, Math.min(dw - state.sw, state.sx));
  state.sy = Math.max(0, Math.min(dh - state.sh, state.sy));

  const box = $('studyBox');
  const dim = $('studyDim');
  const left = `${state.sx * scale}px`;
  const top = `${state.sy * scale}px`;
  const width = `${state.sw * scale}px`;
  const height = `${state.sh * scale}px`;
  box.style.left = dim.style.left = left;
  box.style.top = dim.style.top = top;
  box.style.width = dim.style.width = width;
  box.style.height = dim.style.height = height;

  // Render isolated practice study block in loupe (crisp original photo cut)
  const { ox, oy, ow: studyOrigW, oh: studyOrigH } = getStudyOrigRect();
  const lc = $('loupeCanvas');
  const loupeMax = 140;
  const ratio = studyOrigW / studyOrigH;
  const cssW = ratio >= 1 ? loupeMax : Math.max(24, Math.round(loupeMax * ratio));
  const cssH = ratio >= 1 ? Math.max(24, Math.round(loupeMax / ratio)) : loupeMax;
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  lc.style.width = `${cssW}px`;
  lc.style.height = `${cssH}px`;
  lc.width = Math.round(cssW * dpr);
  lc.height = Math.round(cssH * dpr);
  const lctx = lc.getContext('2d');
  lctx.imageSmoothingEnabled = true;
  lctx.imageSmoothingQuality = 'high';
  lctx.drawImage(
    state.origImage || state.srcCanvas,
    ox, oy, studyOrigW, studyOrigH,
    0, 0, lc.width, lc.height
  );

  const cellW = cssW / state.sw;
  const cellH = cssH / state.sh;
  if (state.showOutGrid && cellW >= 5 && cellH >= 5) {
    lctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    lctx.lineWidth = Math.max(1, Math.round(dpr * 0.75));
    lctx.beginPath();
    for (let x = 1; x < state.sw; x++) {
      const px = Math.round((x / state.sw) * lc.width) + 0.5;
      lctx.moveTo(px, 0);
      lctx.lineTo(px, lc.height);
    }
    for (let y = 1; y < state.sh; y++) {
      const py = Math.round((y / state.sh) * lc.height) + 0.5;
      lctx.moveTo(0, py);
      lctx.lineTo(lc.width, py);
    }
    lctx.stroke();
  }

  $('studyPosLabel').textContent = `at (${state.sx}, ${state.sy})`;
  $('studyDimLabel').textContent = `${state.sw} × ${state.sh} px`;
  $('studyOrigLabel').textContent = `${studyOrigW} × ${studyOrigH} px`;
}

function exportCanvasPng(canvas, filename) {
  const triggerDownload = blob => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.download = filename;
    a.href = url;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };

  canvas.toBlob(async blob => {
    if (!blob) return;
    const isTouchPrimary = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    if (isTouchPrimary && navigator.share && navigator.canShare) {
      try {
        const file = new File([blob], filename, { type: 'image/png' });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: filename });
          return;
        }
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    triggerDownload(blob);
  }, 'image/png');
}

function downloadFrameOriginal() {
  const srcW = state.srcCanvas.width || 1;
  const srcH = state.srcCanvas.height || 1;
  const ox = Math.max(0, Math.min(state.natW - 1, Math.round((state.cx / srcW) * state.natW)));
  const oy = Math.max(0, Math.min(state.natH - 1, Math.round((state.cy / srcH) * state.natH)));
  const ow = Math.max(1, Math.min(state.natW - ox, Math.round((state.cw / srcW) * state.natW)));
  const oh = Math.max(1, Math.min(state.natH - oy, Math.round((state.ch / srcH) * state.natH)));
  const source = state.origImage || state.srcCanvas;
  const out = document.createElement('canvas');
  out.width = ow;
  out.height = oh;
  out.getContext('2d').drawImage(source, ox, oy, ow, oh, 0, 0, ow, oh);
  exportCanvasPng(out, `frame-orig-${ow}x${oh}.png`);
}

function downloadStudyOriginal() {
  const { ox, oy, ow, oh } = getStudyOrigRect();
  const source = state.origImage || state.srcCanvas;
  const out = document.createElement('canvas');
  out.width = ow;
  out.height = oh;
  out.getContext('2d').drawImage(source, ox, oy, ow, oh, 0, 0, ow, oh);
  exportCanvasPng(out, `study-orig-${ow}x${oh}.png`);
}

function sendToMat(w, h) {
  $('w').value = w;
  $('h').value = h;
  stepOffset = 0;
  updateMat();
  switchTab('mat');
}

// Load user photo
$('imgInput').addEventListener('change', e => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  loadImageSource(URL.createObjectURL(file), true);
});

// Full drawing dimension controls
function syncDrawPreset() {
  const key = `${parseInt($('drawW').value, 10)}x${parseInt($('drawH').value, 10)}`;
  const sel = $('drawPreset');
  const match = Array.from(sel.options).some(o => o.value === key);
  sel.value = match ? key : 'custom';
}
function onDrawDimsChange() {
  syncDrawPreset();
  fitFrameToRatio(false);
  renderDrawing();
}
$('drawPreset').addEventListener('change', () => {
  const val = $('drawPreset').value;
  if (val === 'custom') return;
  const [pw, ph] = val.split('x');
  $('drawW').value = pw;
  $('drawH').value = ph;
  fitFrameToRatio(false);
  renderDrawing();
});
$('drawW').addEventListener('input', onDrawDimsChange);
$('drawH').addEventListener('input', onDrawDimsChange);

$('swapDrawDims').addEventListener('click', () => {
  const tmp = $('drawW').value;
  $('drawW').value = $('drawH').value;
  $('drawH').value = tmp;
  onDrawDimsChange();
});

$('maxFrameBtn').addEventListener('click', () => {
  fitFrameToRatio(true);
  renderDrawing();
});

$('refGridBtn').addEventListener('click', () => {
  state.showRefGrid = !state.showRefGrid;
  $('refGridBtn').classList.toggle('active', state.showRefGrid);
  updateFrameOverlay();
});

$('outGridBtn').addEventListener('click', () => {
  state.showOutGrid = !state.showOutGrid;
  $('outGridBtn').classList.toggle('active', state.showOutGrid);
  renderDrawing();
});

$('blurRange').addEventListener('input', scheduleRenderDrawing);

// Study block dimension controls
$('studyW').addEventListener('input', () => updateStudyBlock(false));
$('studyH').addEventListener('input', () => updateStudyBlock(false));
$('studyW').addEventListener('change', () => updateStudyBlock(true));
$('studyH').addEventListener('change', () => updateStudyBlock(true));
$('studyW').addEventListener('blur', () => updateStudyBlock(true));
$('studyH').addEventListener('blur', () => updateStudyBlock(true));

$('swapStudyDims').addEventListener('click', () => {
  const tmp = $('studyW').value;
  $('studyW').value = $('studyH').value;
  $('studyH').value = tmp;
  updateStudyBlock(true);
});

// Export / Mat buttons
$('dlFullOrig').addEventListener('click', downloadFrameOriginal);
$('matFull').addEventListener('click', () => {
  sendToMat(state.pixelCanvas.width, state.pixelCanvas.height);
});
$('dlStudyOrig').addEventListener('click', downloadStudyOriginal);

// 1) Aspect-locked drag & resize on original photo (frameBox)
let fDrag = null;
let fStart = { x: 0, y: 0, cx: 0, cy: 0, cw: 0, ch: 0 };

function pickCornerWidth(candX, candY, dx, dy, ratio) {
  return Math.abs(dx) >= Math.abs(dy * ratio) ? candX : candY;
}

$('frameBox').addEventListener('pointerdown', e => {
  e.preventDefault();
  fDrag = e.target.dataset.h || 'move';
  fStart = { x: e.clientX, y: e.clientY, cx: state.cx, cy: state.cy, cw: state.cw, ch: state.ch };
  $('frameBox').setPointerCapture(e.pointerId);
});

$('frameBox').addEventListener('pointermove', e => {
  if (!fDrag) return;
  const dx = (e.clientX - fStart.x) / state.refScale;
  const dy = (e.clientY - fStart.y) / state.refScale;
  const maxW = state.srcCanvas.width;
  const maxH = state.srcCanvas.height;
  const { ratio } = getDrawDims();

  if (fDrag === 'move') {
    state.cx = Math.max(0, Math.min(maxW - state.cw, fStart.cx + dx));
    state.cy = Math.max(0, Math.min(maxH - state.ch, fStart.cy + dy));
  } else if (fDrag === 'br') {
    const limW = Math.min(maxW - fStart.cx, (maxH - fStart.cy) * ratio);
    const minW = Math.min(limW, Math.max(6, 6 * ratio));
    const rawW = pickCornerWidth(fStart.cw + dx, (fStart.ch + dy) * ratio, dx, dy, ratio);
    const nw = Math.max(minW, Math.min(limW, rawW));
    state.cw = nw;
    state.ch = nw / ratio;
  } else if (fDrag === 'tl') {
    const right = fStart.cx + fStart.cw;
    const bottom = fStart.cy + fStart.ch;
    const limW = Math.min(right, bottom * ratio);
    const minW = Math.min(limW, Math.max(6, 6 * ratio));
    const rawW = pickCornerWidth(fStart.cw - dx, (fStart.ch - dy) * ratio, dx, dy, ratio);
    const nw = Math.max(minW, Math.min(limW, rawW));
    state.cw = nw;
    state.ch = nw / ratio;
    state.cx = right - state.cw;
    state.cy = bottom - state.ch;
  } else if (fDrag === 'tr') {
    const left = fStart.cx;
    const bottom = fStart.cy + fStart.ch;
    const limW = Math.min(maxW - left, bottom * ratio);
    const minW = Math.min(limW, Math.max(6, 6 * ratio));
    const rawW = pickCornerWidth(fStart.cw + dx, (fStart.ch - dy) * ratio, dx, dy, ratio);
    const nw = Math.max(minW, Math.min(limW, rawW));
    state.cw = nw;
    state.ch = nw / ratio;
    state.cx = left;
    state.cy = bottom - state.ch;
  } else if (fDrag === 'bl') {
    const right = fStart.cx + fStart.cw;
    const top = fStart.cy;
    const limW = Math.min(right, (maxH - top) * ratio);
    const minW = Math.min(limW, Math.max(6, 6 * ratio));
    const rawW = pickCornerWidth(fStart.cw - dx, (fStart.ch + dy) * ratio, dx, dy, ratio);
    const nw = Math.max(minW, Math.min(limW, rawW));
    state.cw = nw;
    state.ch = nw / ratio;
    state.cx = right - state.cw;
    state.cy = top;
  }

  updateFrameOverlay();
  scheduleRenderDrawing();
});

$('frameBox').addEventListener('pointerup', () => { fDrag = null; });
$('frameBox').addEventListener('pointercancel', () => { fDrag = null; });

// 2) Freeform drag & resize on resized drawing (studyBox)
let sDrag = null;
let sStart = { x: 0, y: 0, sx: 0, sy: 0, sw: 0, sh: 0 };

$('studyBox').addEventListener('pointerdown', e => {
  e.preventDefault();
  sDrag = e.target.dataset.h || 'move';
  sStart = { x: e.clientX, y: e.clientY, sx: state.sx, sy: state.sy, sw: state.sw, sh: state.sh };
  $('studyBox').setPointerCapture(e.pointerId);
});

$('studyBox').addEventListener('pointermove', e => {
  if (!sDrag) return;
  const dx = Math.round((e.clientX - sStart.x) / state.drawDispScale);
  const dy = Math.round((e.clientY - sStart.y) / state.drawDispScale);
  const dw = state.pixelCanvas.width;
  const dh = state.pixelCanvas.height;

  if (sDrag === 'move') {
    state.sx = sStart.sx + dx;
    state.sy = sStart.sy + dy;
  } else if (sDrag === 'br') {
    $('studyW').value = Math.max(1, Math.min(dw - sStart.sx, sStart.sw + dx));
    $('studyH').value = Math.max(1, Math.min(dh - sStart.sy, sStart.sh + dy));
  } else if (sDrag === 'tl') {
    const right = sStart.sx + sStart.sw;
    const bottom = sStart.sy + sStart.sh;
    const nw = Math.max(1, Math.min(right, sStart.sw - dx));
    const nh = Math.max(1, Math.min(bottom, sStart.sh - dy));
    state.sx = right - nw;
    state.sy = bottom - nh;
    $('studyW').value = nw;
    $('studyH').value = nh;
  } else if (sDrag === 'tr') {
    const left = sStart.sx;
    const bottom = sStart.sy + sStart.sh;
    const nw = Math.max(1, Math.min(dw - left, sStart.sw + dx));
    const nh = Math.max(1, Math.min(bottom, sStart.sh - dy));
    state.sx = left;
    state.sy = bottom - nh;
    $('studyW').value = nw;
    $('studyH').value = nh;
  } else if (sDrag === 'bl') {
    const right = sStart.sx + sStart.sw;
    const top = sStart.sy;
    const nw = Math.max(1, Math.min(right, sStart.sw - dx));
    const nh = Math.max(1, Math.min(dh - top, sStart.sh + dy));
    state.sx = right - nw;
    state.sy = top;
    $('studyW').value = nw;
    $('studyH').value = nh;
  }

  updateStudyBlock(true);
});

$('studyBox').addEventListener('pointerup', () => { sDrag = null; });
$('studyBox').addEventListener('pointercancel', () => { sDrag = null; });

let resizeTimer = 0;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    if ($('viewStudy').classList.contains('active')) {
      renderRefBase();
      updateFrameOverlay();
      renderDrawing();
    }
  }, 120);
});

loadImageSource('./sample.jpg', false);

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}
