// Web Worker running our compiled C -> WebAssembly search & 3D parallax engine!
// Note: classic worker so importScripts('fcuk_wasm.js') works universally across browsers.

importScripts('fcuk_wasm.js?v=13');

let wasm = null;
let catalogCount = 0;
let outPtr = 0;
const RESULT_STRIDE = 28;
const MAX_BATCH_OUT = 32;

async function ensureWasm() {
  if (!wasm) {
    wasm = await FcukWasm();
    outPtr = wasm._malloc(MAX_BATCH_OUT * RESULT_STRIDE * 4);
  }
  return wasm;
}

function allocFloats(arr) {
  const ptr = wasm._malloc(arr.length * 4);
  wasm.HEAPF32.set(arr, ptr >> 2);
  return ptr;
}

function parseResult(heapF32, base) {
  return {
    vantageIdx: Math.round(heapF32[base + 0]),
    pos: [heapF32[base + 1], heapF32[base + 2], heapF32[base + 3]],
    score: heapF32[base + 4],
    w1: {
      dir: [heapF32[base + 5], heapF32[base + 6], heapF32[base + 7]],
      roll: heapF32[base + 8],
      hRad: heapF32[base + 9],
      score: heapF32[base + 10],
      prec: heapF32[base + 11],
      gap: heapF32[base + 12],
      bestMag: heapF32[base + 13],
      worstMag: heapF32[base + 14],
      matchedV: Math.round(heapF32[base + 15]),
      totalV: Math.round(heapF32[base + 16]),
    },
    w2: heapF32[base + 22] > 0 ? {
      dir: [heapF32[base + 17], heapF32[base + 18], heapF32[base + 19]],
      roll: heapF32[base + 20],
      hRad: heapF32[base + 21],
      score: heapF32[base + 22],
      prec: heapF32[base + 23],
      gap: heapF32[base + 24],
      bestMag: heapF32[base + 25],
      worstMag: heapF32[base + 26],
      matchedV: Math.round(heapF32[base + 27]),
    } : null,
  };
}

self.onmessage = async (ev) => {
  const msg = ev.data;
  try {
    if (msg.type === 'init') {
      await ensureWasm();
      const bytes = new Uint8Array(msg.catalogBuffer);
      const ptr = wasm._malloc(bytes.length);
      wasm.HEAPU8.set(bytes, ptr);
      catalogCount = wasm._fcuk_init_catalog(ptr, bytes.length, msg.magCutoff || 5.45);
      wasm._free(ptr);
      self.postMessage({ type: 'ready', catalogCount });
      return;
    }

    if (msg.type === 'setWords') {
      await ensureWasm();
      for (const slot of [0, 1]) {
        const w = slot === 0 ? msg.word1 : msg.word2;
        if (!w) {
          wasm._fcuk_set_word(slot, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
          continue;
        }
        const pSegs = allocFloats(w.segsFlat);
        const pKps = allocFloats(w.kpsFlat);
        const pBounds = allocFloats(w.lbounds);
        const pScales = allocFloats(new Float32Array(w.scalesDeg));
        wasm._fcuk_set_word(
          slot,
          pSegs, w.nSegs,
          pKps, w.nKps,
          pBounds, w.nLetters,
          w.width,
          pScales, w.scalesDeg.length,
          w.nRotations || 12
        );
        wasm._free(pSegs);
        wasm._free(pKps);
        wasm._free(pBounds);
        wasm._free(pScales);
      }
      self.postMessage({ type: 'wordsSet', jobId: msg.jobId });
      return;
    }

    if (msg.type === 'scanBatch') {
      const nOut = wasm._fcuk_scan_batch(
        msg.startIdx,
        msg.count,
        msg.maxStarMag,
        msg.dualMode ? 1 : 0,
        msg.minFloor,
        outPtr,
        MAX_BATCH_OUT
      );
      const hits = [];
      const f32 = wasm.HEAPF32;
      const base0 = outPtr >> 2;
      for (let i = 0; i < nOut; i++) {
        hits.push(parseResult(f32, base0 + i * RESULT_STRIDE));
      }
      self.postMessage({
        type: 'batchDone',
        jobId: msg.jobId,
        scanned: msg.count,
        hits,
      });
      return;
    }

    if (msg.type === 'fly3d') {
      const ok = wasm._fcuk_fly3d_seed(
        msg.slot || 0,
        msg.pos[0], msg.pos[1], msg.pos[2],
        msg.dir[0], msg.dir[1], msg.dir[2],
        msg.roll, msg.hRad,
        msg.radiusPc || 40.0,
        msg.maxStarMag || 4.4,
        outPtr
      );
      const hit = ok ? parseResult(wasm.HEAPF32, outPtr >> 2) : null;
      self.postMessage({ type: 'fly3dDone', reqId: msg.reqId, hit });
      return;
    }

    if (msg.type === 'extractSky') {
      const maxStars = msg.maxStars || 3500;
      const bufPtr = wasm._malloc(maxStars * 7 * 4);
      const n = wasm._fcuk_extract_sky(
        msg.pos[0], msg.pos[1], msg.pos[2],
        msg.dir[0], msg.dir[1], msg.dir[2],
        msg.coneDeg || 52.0,
        msg.magLimit || 6.3,
        bufPtr,
        maxStars
      );
      const raw = new Float32Array(wasm.HEAPF32.buffer, bufPtr, n * 7);
      const copy = new Float32Array(raw);
      wasm._free(bufPtr);
      self.postMessage({ type: 'skyExtracted', reqId: msg.reqId, count: n, stars: copy }, [copy.buffer]);
      return;
    }
  } catch (err) {
    self.postMessage({ type: 'error', error: String(err && err.message ? err.message : err) });
  }
};
