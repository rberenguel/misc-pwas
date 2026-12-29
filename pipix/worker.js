// Classic Web Worker running pipix WASM SIMD search & Bellard BBP verifier
importScripts('pipix_wasm.js?v=3');

let wasm = null;
let outPtr = 0;
let piLen = 0;
const HIT_STRIDE_U32 = 8;
const MAX_HITS_BATCH = 32;

async function ensureWasm() {
  if (!wasm) {
    wasm = await PipixWasm();
    outPtr = wasm._malloc(MAX_HITS_BATCH * HIT_STRIDE_U32 * 4);
  }
  return wasm;
}

function parseHits(nHits) {
  const u32 = wasm.HEAPU32;
  const base0 = outPtr >> 2;
  const hits = [];
  for (let i = 0; i < nHits; i++) {
    const b = base0 + i * HIT_STRIDE_U32;
    const lo = u32[b + 0];
    const hi = u32[b + 1];
    hits.push({
      bitOffset: hi * 4294967296 + lo,
      stride: u32[b + 2],
      errors: u32[b + 3],
      maskBits: u32[b + 4],
      symId: u32[b + 5],
      inverted: u32[b + 6] === 1,
    });
  }
  return hits;
}

self.onmessage = async (ev) => {
  const msg = ev.data;
  try {
    if (msg.type === 'init') {
      await ensureWasm();
      const bytes = new Uint8Array(msg.buffer);
      const ptr = wasm._pipix_alloc_data(bytes.length);
      if (!ptr) throw new Error('WASM OOM allocating ' + bytes.length + ' bytes');
      wasm.HEAPU8.set(bytes, ptr);
      piLen = bytes.length;
      self.postMessage({ type: 'ready', piLen });
      return;
    }

    if (msg.type === 'setPattern') {
      await ensureWasm();
      const bits = new Uint8Array(msg.bits);
      const mask = new Uint8Array(msg.mask);
      const pBits = wasm._malloc(bits.length);
      const pMask = wasm._malloc(mask.length);
      wasm.HEAPU8.set(bits, pBits);
      wasm.HEAPU8.set(mask, pMask);
      const nVariants = wasm._pipix_set_pattern(
        msg.width,
        msg.height,
        pBits,
        pMask,
        msg.allowD4 ? 1 : 0,
        msg.allowInvert ? 1 : 0
      );
      wasm._free(pBits);
      wasm._free(pMask);
      self.postMessage({ type: 'patternSet', jobId: msg.jobId, nVariants });
      return;
    }

    if (msg.type === 'scanContiguous') {
      const t0 = performance.now();
      const nHits = wasm._pipix_scan_contiguous(
        msg.startByte,
        msg.endByte,
        msg.maxErr,
        msg.exactOnly ? 1 : 0,
        outPtr,
        msg.maxHits || MAX_HITS_BATCH
      );
      const hits = parseHits(nHits);
      const elapsedMs = performance.now() - t0;
      self.postMessage({
        type: 'batchDone',
        jobId: msg.jobId,
        hits,
        bytesScanned: msg.endByte - msg.startByte,
        stridesScanned: 1,
        elapsedMs,
      });
      return;
    }

    if (msg.type === 'scanStrides') {
      const t0 = performance.now();
      const nHits = wasm._pipix_scan_strides(
        msg.strideStart,
        msg.strideEnd,
        msg.startByte,
        msg.endByte,
        msg.bitStep || 1,
        msg.maxErr,
        msg.exactOnly ? 1 : 0,
        outPtr,
        msg.maxHits || MAX_HITS_BATCH
      );
      const hits = parseHits(nHits);
      const elapsedMs = performance.now() - t0;
      self.postMessage({
        type: 'batchDone',
        jobId: msg.jobId,
        hits,
        bytesScanned: (msg.endByte - msg.startByte) * (msg.strideEnd - msg.strideStart),
        stridesScanned: msg.strideEnd - msg.strideStart,
        elapsedMs,
      });
      return;
    }

    if (msg.type === 'verifyBellard') {
      await ensureWasm();
      const { bitOffset, stride, width, height, verifyId } = msg;
      const t0 = performance.now();
      const rows = [];
      let allMatch = true;

      /* Reuse a 24-bit Bellard window when consecutive rows fall inside it */
      let cacheStart = -1;
      let cacheVal = 0;

      for (let r = 0; r < height; r++) {
        const rowBit = bitOffset + r * stride;
        let bbpBits = 0;
        let matched = false;

        if (cacheStart >= 0 && rowBit >= cacheStart && rowBit + width <= cacheStart + 24) {
          const shift = 24 - (rowBit - cacheStart) - width;
          bbpBits = (cacheVal >>> shift) & ((1 << width) - 1);
          /* Check against loaded pi_bits via verify_row? Better: extract from file or compare directly */
          if (msg.expectedRows && msg.expectedRows[r] !== undefined) {
            matched = bbpBits === msg.expectedRows[r];
          } else {
            const res = wasm._pipix_bellard_verify_row(rowBit, width);
            bbpBits = res & 0xFFFF;
            matched = ((res >>> 16) & 1) === 1;
          }
        } else {
          const b24 = wasm._pipix_bellard_bits24(rowBit);
          cacheStart = rowBit;
          cacheVal = b24;
          bbpBits = (b24 >>> (24 - width)) & ((1 << width) - 1);
          if (msg.expectedRows && msg.expectedRows[r] !== undefined) {
            matched = bbpBits === msg.expectedRows[r];
          } else {
            const res = wasm._pipix_bellard_verify_row(rowBit, width);
            bbpBits = res & 0xFFFF;
            matched = ((res >>> 16) & 1) === 1;
          }
        }

        if (!matched) allMatch = false;
        rows.push({
          row: r,
          bitOffset: rowBit,
          bits: bbpBits,
          matched,
        });

        self.postMessage({
          type: 'verifyProgress',
          verifyId,
          row: r,
          total: height,
          rowResult: rows[rows.length - 1],
        });
      }

      self.postMessage({
        type: 'verifyDone',
        verifyId,
        allMatch,
        rows,
        elapsedMs: performance.now() - t0,
      });
      return;
    }
  } catch (err) {
    self.postMessage({ type: 'error', message: String(err && err.message ? err.message : err) });
  }
};
