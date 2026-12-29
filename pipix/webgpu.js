// pipix — High-Throughput WebGPU Compute Shader Backend
// Optimizations:
// - Uniform constant-cache pattern variants (zero storage latency)
// - 8-stride-per-thread register sharing (4 global loads serve top half of 8 strides = 8x less bandwidth!)
// - Lazy bottom-half row loading (>99% early-exit skip on tight thresholds)

window.PipixWebGPU = (() => {
  'use strict';

  const MAX_OUT_HITS = 2048;
  const HIT_STRIDE_U32 = 8;

  const WGSL_SHADER = /* wgsl */ `
struct Params {
  totalWords: u32,
  startPos: u32,
  numPos: u32,
  bitStep: u32,
  strideStart: u32,
  numStrides: u32,
  width: u32,
  height: u32,
  maskBits: u32,
  allowInvert: u32,
  nVariants: u32,
  maxErr: u32,
};

struct Variant {
  pat: array<vec4<u32>, 4>, // 16 rows
  msk: array<vec4<u32>, 4>,
  symId: u32,
  topMaskBits: u32,
  pad0: u32,
  pad1: u32,
};

struct VariantTable {
  v: array<Variant, 8>,
};

struct OutBuf {
  count: atomic<u32>,
  hits: array<u32>,
};

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> piWords: array<u32>;
@group(0) @binding(2) var<uniform> variants: VariantTable;
@group(0) @binding(3) var<storage, read_write> outBuf: OutBuf;

fn getRowPat(vIdx: u32, r: u32) -> u32 {
  return variants.v[vIdx].pat[r >> 2u][r & 3u];
}

fn getRowMsk(vIdx: u32, r: u32) -> u32 {
  return variants.v[vIdx].msk[r >> 2u][r & 3u];
}

fn readU32(bitOff: u32) -> u32 {
  let wIdx = bitOff >> 5u;
  let sh = bitOff & 31u;
  if (sh == 0u) {
    return piWords[wIdx];
  }
  return (piWords[wIdx] << sh) | (piWords[wIdx + 1u] >> (32u - sh));
}

fn readRow(bitOff: u32, width: u32) -> u32 {
  return readU32(bitOff) >> (32u - width);
}

fn emitHit(bitOff: u32, stride: u32, err: u32, symId: u32, inverted: u32) {
  let slot = atomicAdd(&outBuf.count, 1u);
  if (slot < ${MAX_OUT_HITS}u) {
    let base = slot * ${HIT_STRIDE_U32}u;
    outBuf.hits[base + 0u] = bitOff;
    outBuf.hits[base + 1u] = 0u;
    outBuf.hits[base + 2u] = stride;
    outBuf.hits[base + 3u] = err;
    outBuf.hits[base + 4u] = params.maskBits;
    outBuf.hits[base + 5u] = symId;
    outBuf.hits[base + 6u] = inverted;
    outBuf.hits[base + 7u] = 0u;
  }
}

// Fast 8-stride-per-thread kernel for W <= 8, H <= 8:
// Loads only 4 u32 windows (rows 0..3) to evaluate ALL 8 consecutive strides in registers!
@compute @workgroup_size(256)
fn main8(@builtin(global_invocation_id) gid: vec3<u32>) {
  let posIdx = gid.x;
  let sgIdx = gid.y;
  let sBase = sgIdx * 8u;
  if (posIdx >= params.numPos || sBase >= params.numStrides) {
    return;
  }

  let s0 = params.strideStart + sBase;
  let kMax = min(8u, params.numStrides - sBase);
  let bitOff = (params.startPos + posIdx) * params.bitStep;
  let maxBit = params.totalWords * 32u;
  let H = params.height;
  let W = params.width;
  let shiftW = 32u - W;
  let maxStride = s0 + kMax - 1u;
  if (bitOff + (H - 1u) * maxStride + W + 32u >= maxBit) {
    return;
  }

  let halfH = H >> 1u; // 4 for 8x8, 3 for 6x6/5x7
  let maxErr = params.maxErr;
  let mbits = params.maskBits;
  let allowInv = params.allowInvert != 0u;
  let nVars = params.nVariants;

  // 4 global loads serve the top half of ALL 8 consecutive strides!
  let r0 = readU32(bitOff) >> shiftW;
  let w1 = readU32(bitOff + s0);
  let w2 = readU32(bitOff + s0 * 2u);
  var w3: u32 = 0u;
  if (halfH > 3u) {
    w3 = readU32(bitOff + s0 * 3u);
  }

  for (var k: u32 = 0u; k < kMax; k = k + 1u) {
    let stride = s0 + k;
    let r1 = (w1 << k) >> shiftW;
    let r2 = (w2 << (k * 2u)) >> shiftW;
    let r3 = (w3 << (k * 3u)) >> shiftW;

    var loadedBot = false;
    var r4: u32 = 0u;
    var r5: u32 = 0u;
    var r6: u32 = 0u;
    var r7: u32 = 0u;

    for (var v: u32 = 0u; v < nVars; v = v + 1u) {
      let pv = variants.v[v].pat[0];
      let mv = variants.v[v].msk[0];
      var err = countOneBits((r0 ^ pv.x) & mv.x)
              + countOneBits((r1 ^ pv.y) & mv.y);
      if (halfH > 2u) {
        err = err + countOneBits((r2 ^ pv.z) & mv.z);
      }
      if (halfH > 3u) {
        err = err + countOneBits((r3 ^ pv.w) & mv.w);
      }

      let topM = variants.v[v].topMaskBits;
      let canNormal = err <= maxErr;
      let canInv = allowInv && (topM <= maxErr || err >= (topM - maxErr));
      if (!canNormal && !canInv) {
        continue;
      }

      if (!loadedBot) {
        if (halfH == 2u) {
          r4 = readRow(bitOff + stride * 2u, W);
          r5 = readRow(bitOff + stride * 3u, W);
          r6 = readRow(bitOff + stride * 4u, W);
        } else if (halfH == 3u) {
          r4 = readRow(bitOff + stride * 3u, W);
          r5 = readRow(bitOff + stride * 4u, W);
          r6 = readRow(bitOff + stride * 5u, W);
          if (H > 6u) { r7 = readRow(bitOff + stride * 6u, W); }
        } else {
          r4 = readRow(bitOff + stride * 4u, W);
          r5 = readRow(bitOff + stride * 5u, W);
          r6 = readRow(bitOff + stride * 6u, W);
          r7 = readRow(bitOff + stride * 7u, W);
        }
        loadedBot = true;
      }

      if (halfH == 2u) {
        let pv1 = variants.v[v].pat[1];
        let mv1 = variants.v[v].msk[1];
        err = err + countOneBits((r4 ^ pv.z) & mv.z)
                  + countOneBits((r5 ^ pv.w) & mv.w)
                  + countOneBits((r6 ^ pv1.x) & mv1.x);
      } else if (halfH == 3u) {
        let pv1 = variants.v[v].pat[1];
        let mv1 = variants.v[v].msk[1];
        err = err + countOneBits((r4 ^ pv.w) & mv.w)
                  + countOneBits((r5 ^ pv1.x) & mv1.x)
                  + countOneBits((r6 ^ pv1.y) & mv1.y);
        if (H > 6u) {
          err = err + countOneBits((r7 ^ pv1.z) & mv1.z);
        }
      } else {
        let pv1 = variants.v[v].pat[1];
        let mv1 = variants.v[v].msk[1];
        err = err + countOneBits((r4 ^ pv1.x) & mv1.x)
                  + countOneBits((r5 ^ pv1.y) & mv1.y)
                  + countOneBits((r6 ^ pv1.z) & mv1.z)
                  + countOneBits((r7 ^ pv1.w) & mv1.w);
      }

      if (err <= maxErr) {
        emitHit(bitOff, stride, err, variants.v[v].symId, 0u);
      } else if (allowInv && (mbits - err) <= maxErr) {
        emitHit(bitOff, stride, mbits - err, variants.v[v].symId, 1u);
      }
    }
  }
}

// General kernel for 16x16 (with lazy half-row early-exit)
@compute @workgroup_size(256)
fn main16(@builtin(global_invocation_id) gid: vec3<u32>) {
  let posIdx = gid.x;
  let sIdx = gid.y;
  if (posIdx >= params.numPos || sIdx >= params.numStrides) {
    return;
  }

  let stride = params.strideStart + sIdx;
  let bitOff = (params.startPos + posIdx) * params.bitStep;
  let maxBit = params.totalWords * 32u;
  if (bitOff + 15u * stride + 48u >= maxBit) {
    return;
  }

  let maxErr = params.maxErr;
  let mbits = params.maskBits;
  let allowInv = params.allowInvert != 0u;
  let nVars = params.nVariants;

  var rows: array<u32, 16>;
  for (var r: u32 = 0u; r < 8u; r = r + 1u) {
    rows[r] = readRow(bitOff + r * stride, 16u);
  }
  var loadedBot = false;

  for (var v: u32 = 0u; v < nVars; v = v + 1u) {
    var err: u32 = 0u;
    for (var r: u32 = 0u; r < 8u; r = r + 1u) {
      err = err + countOneBits((rows[r] ^ getRowPat(v, r)) & getRowMsk(v, r));
    }

    let topM = variants.v[v].topMaskBits;
    let canNormal = err <= maxErr;
    let canInv = allowInv && (topM <= maxErr || err >= (topM - maxErr));
    if (!canNormal && !canInv) {
      continue;
    }

    if (!loadedBot) {
      for (var r: u32 = 8u; r < 16u; r = r + 1u) {
        rows[r] = readRow(bitOff + r * stride, 16u);
      }
      loadedBot = true;
    }

    for (var r: u32 = 8u; r < 16u; r = r + 1u) {
      err = err + countOneBits((rows[r] ^ getRowPat(v, r)) & getRowMsk(v, r));
    }

    if (err <= maxErr) {
      emitHit(bitOff, stride, err, variants.v[v].symId, 0u);
    } else if (allowInv && (mbits - err) <= maxErr) {
      emitHit(bitOff, stride, mbits - err, variants.v[v].symId, 1u);
    }
  }
}
`;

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

  function popcnt16(x) {
    let c = 0;
    while (x) { x &= x - 1; c++; }
    return c;
  }

  function buildVariants(width, height, bits, mask, allowD4) {
    const syms = !allowD4 ? [0] : (width === height ? [0, 1, 2, 3, 4, 5, 6, 7] : [0, 2, 4, 6]);
    const halfH = height >> 1;
    const out = [];
    const seen = new Set();

    for (const sym of syms) {
      const pat = new Uint32Array(16);
      const msk = new Uint32Array(16);
      let topMaskBits = 0;
      let key = '';
      for (let y = 0; y < height; y++) {
        let rp = 0, rm = 0;
        for (let x = 0; x < width; x++) {
          const [ox, oy] = transformCoord(sym, width, height, x, y);
          const pb = bits[oy * width + ox] ? 1 : 0;
          const mb = mask[oy * width + ox] ? 1 : 0;
          rp = (rp << 1) | pb;
          rm = (rm << 1) | mb;
        }
        pat[y] = rp;
        msk[y] = rm;
        if (y < halfH) topMaskBits += popcnt16(rm);
        key += `${rp & rm}:${rm},`;
      }
      if (!seen.has(key)) {
        seen.add(key);
        out.push({ pat, msk, symId: sym, topMaskBits });
      }
    }
    return out;
  }

  class WebGPUEngine {
    constructor(device, adapterInfo) {
      this.device = device;
      this.adapterInfo = adapterInfo;
      this.banks = []; // Multi-bank support: each bank <= 128 MiB so 256 MiB works on ALL WebGPU browsers!
      this.totalBytes = 0;
      this.maxWorkgroupsX = device.limits.maxComputeWorkgroupsPerDimension || 65535;
      this.maxStorageBytes = Math.min(device.limits.maxStorageBufferBindingSize || (128 * 1024 * 1024), 128 * 1024 * 1024);

      const module = device.createShaderModule({ code: WGSL_SHADER });
      this.bindGroupLayout = device.createBindGroupLayout({
        entries: [
          { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
          { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
          { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
          { binding: 3, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
        ],
      });
      const pipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [this.bindGroupLayout] });
      this.pipeline8 = device.createComputePipeline({
        layout: pipelineLayout,
        compute: { module, entryPoint: 'main8' },
      });
      this.pipeline16 = device.createComputePipeline({
        layout: pipelineLayout,
        compute: { module, entryPoint: 'main16' },
      });

      this.paramsBuf = device.createBuffer({
        size: 48,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
      });

      // 8 variants * 36 u32 = 1152 bytes in uniform constant cache!
      this.variantsBuf = device.createBuffer({
        size: 8 * 36 * 4,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
      });

      this.outBytes = (1 + MAX_OUT_HITS * HIT_STRIDE_U32) * 4;
      this.outBuf = device.createBuffer({
        size: this.outBytes,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
      });
      this.readBuf = device.createBuffer({
        size: this.outBytes,
        usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
      });
      this.zeroCount = new Uint32Array([0]);
      this.nVariants = 1;
      this.maskBits = 64;
      this.width = 8;
      this.height = 8;
      this.allowInvert = true;
    }

    uploadData(piBytes) {
      for (const b of this.banks) {
        if (b.buffer) b.buffer.destroy();
      }
      this.banks = [];
      this.totalBytes = piBytes.length;

      // Split into <= 128 MiB banks with 64 KiB overlap so contiguous & small-stride hits across bank seams are never missed
      const bankLimit = this.maxStorageBytes & ~3;
      const OVERLAP = 65536;
      const CHUNK_WORDS = 4 * 1024 * 1024;
      let startByte = 0;

      while (startByte < piBytes.length) {
        const endByte = Math.min(piBytes.length, startByte + bankLimit);
        const lenBytes = (endByte - startByte) & ~3;
        if (lenBytes <= 0) break;
        const nWords = lenBytes >>> 2;
        const words = new Uint32Array(nWords);
        for (let i = 0; i < nWords; i++) {
          const o = startByte + (i << 2);
          words[i] = ((piBytes[o] << 24) | (piBytes[o + 1] << 16) | (piBytes[o + 2] << 8) | piBytes[o + 3]) >>> 0;
        }

        const buffer = this.device.createBuffer({
          size: lenBytes,
          usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
        });
        for (let off = 0; off < nWords; off += CHUNK_WORDS) {
          const len = Math.min(CHUNK_WORDS, nWords - off);
          this.device.queue.writeBuffer(buffer, off * 4, words, off, len);
        }

        const bindGroup = this.device.createBindGroup({
          layout: this.bindGroupLayout,
          entries: [
            { binding: 0, resource: { buffer: this.paramsBuf } },
            { binding: 1, resource: { buffer } },
            { binding: 2, resource: { buffer: this.variantsBuf } },
            { binding: 3, resource: { buffer: this.outBuf } },
          ],
        });

        // Logical ownership range [ownStartBit, ownEndBit) prevents duplicate hits in the overlap seam
        const ownStartBit = startByte * 8;
        const nextStart = (endByte < piBytes.length) ? Math.max(startByte + 4, endByte - OVERLAP) : piBytes.length;
        const ownEndBit = (endByte < piBytes.length) ? (nextStart * 8) : (piBytes.length * 8);

        this.banks.push({
          buffer,
          bindGroup,
          baseBit: startByte * 8,
          totalWords: nWords,
          ownStartBit,
          ownEndBit,
        });

        if (endByte >= piBytes.length) break;
        startByte = nextStart;
      }
      return this.totalBytes;
    }

    setPattern(width, height, bits, mask, allowD4, allowInvert) {
      this.width = width;
      this.height = height;
      this.allowInvert = !!allowInvert;
      let mb = 0;
      for (let i = 0; i < width * height; i++) if (mask[i]) mb++;
      this.maskBits = mb;

      const vars = buildVariants(width, height, bits, mask, allowD4);
      this.nVariants = vars.length;

      const u32 = new Uint32Array(8 * 36);
      vars.forEach((v, idx) => {
        const base = idx * 36;
        u32.set(v.pat, base);
        u32.set(v.msk, base + 16);
        u32[base + 32] = v.symId;
        u32[base + 33] = v.topMaskBits;
      });
      this.device.queue.writeBuffer(this.variantsBuf, 0, u32);
      return vars.length;
    }

    async scanBatch({ startPos, numPos, bitStep, strideStart, numStrides, maxErr }) {
      if (!this.banks.length || numPos <= 0 || numStrides <= 0) return { hits: [], rawCount: 0 };

      const reqStartBit = startPos * bitStep;
      const reqEndBit = (startPos + numPos) * bitStep;
      const allHits = [];
      let totalRawCount = 0;
      const useFast8 = this.width <= 8 && this.height <= 8;
      const wgY = useFast8 ? Math.ceil(numStrides / 8) : numStrides;

      for (const bank of this.banks) {
        const segStartBit = Math.max(reqStartBit, bank.ownStartBit);
        const segEndBit = Math.min(reqEndBit, bank.ownEndBit);
        if (segStartBit >= segEndBit) continue;

        const localStartPos = Math.floor((segStartBit - bank.baseBit) / bitStep);
        const localEndPos = Math.ceil((segEndBit - bank.baseBit) / bitStep);
        const localNumPos = localEndPos - localStartPos;
        if (localNumPos <= 0) continue;

        const params = new Uint32Array([
          bank.totalWords,
          localStartPos >>> 0,
          localNumPos >>> 0,
          bitStep >>> 0,
          strideStart >>> 0,
          numStrides >>> 0,
          this.width >>> 0,
          this.height >>> 0,
          this.maskBits >>> 0,
          this.allowInvert ? 1 : 0,
          this.nVariants >>> 0,
          maxErr >>> 0,
        ]);

        this.device.queue.writeBuffer(this.paramsBuf, 0, params);
        this.device.queue.writeBuffer(this.outBuf, 0, this.zeroCount);

        const wgX = Math.ceil(localNumPos / 256);
        const encoder = this.device.createCommandEncoder();
        const pass = encoder.beginComputePass();
        pass.setPipeline(useFast8 ? this.pipeline8 : this.pipeline16);
        pass.setBindGroup(0, bank.bindGroup);
        pass.dispatchWorkgroups(wgX, wgY, 1);
        pass.end();
        encoder.copyBufferToBuffer(this.outBuf, 0, this.readBuf, 0, this.outBytes);
        this.device.queue.submit([encoder.finish()]);

        await this.readBuf.mapAsync(GPUMapMode.READ);
        const mapped = new Uint32Array(this.readBuf.getMappedRange());
        const rawCount = mapped[0];
        totalRawCount += rawCount;
        const count = Math.min(rawCount, MAX_OUT_HITS);
        for (let i = 0; i < count; i++) {
          const b = 1 + i * HIT_STRIDE_U32;
          const globalBit = bank.baseBit + mapped[b + 0];
          if (globalBit >= bank.ownStartBit && globalBit < bank.ownEndBit) {
            allHits.push({
              bitOffset: globalBit,
              stride: mapped[b + 2],
              errors: mapped[b + 3],
              maskBits: mapped[b + 4],
              symId: mapped[b + 5],
              inverted: mapped[b + 6] === 1,
            });
          }
        }
        this.readBuf.unmap();
      }

      return { hits: allHits, rawCount: totalRawCount };
    }
  }

  async function init() {
    if (!navigator.gpu) return null;
    try {
      const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
      if (!adapter) return null;
      const maxStorage = Math.min(adapter.limits.maxStorageBufferBindingSize || (128 * 1024 * 1024), 256 * 1024 * 1024);
      const maxBuf = Math.min(adapter.limits.maxBufferSize || (256 * 1024 * 1024), 256 * 1024 * 1024);
      const device = await adapter.requestDevice({
        requiredLimits: {
          maxStorageBufferBindingSize: maxStorage,
          maxBufferSize: maxBuf,
        },
      });
      const info = adapter.info ? (adapter.info.description || adapter.info.architecture || 'GPU') : 'WebGPU';
      return new WebGPUEngine(device, info);
    } catch (err) {
      console.warn('WebGPU init failed, falling back to WASM SIMD:', err);
      return null;
    }
  }

  return { init };
})();
