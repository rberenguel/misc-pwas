# pipix — Architecture & Performance Deep Dive

This document explains how **pipix** achieves **~40B–47B tiles/s** in a browser tab (WebGPU) and **~6B+ tiles/s per core** on CPU (WASM SIMD), how the 1.074-billion-bit $\pi$ dataset is built and verified, and why the search stays mathematically honest.

---

## 1. The Combinatorics & Honesty Model

### Why Precomputed $\pi$ + 2D Wrapping (Instead of "Endless $\pi$ Digits")
- **Finite-RAM pigeonhole wall:** Any streaming algorithm producing contiguous bits of an irrational number forever in $O(1)$ RAM is a finite-state machine and must eventually loop (rational). Computing contiguous bits of $\pi$ (or $e$) via Chudnovsky/AGM requires $O(N)$ RAM, hitting `wasm32`'s ~2–4 GB ceiling well before 100 MB.
- **BBP random-access wall:** Bellard/BBP computes bits at arbitrary offset $b$ in $O(1)$ space, but costs $O(b \log b)$ time per bit (~30–60 s for 24 bits at $b = 167\text{M}$ — $10^7\times$ slower than linear SIMD scanning).
- **2D Wrapping (Strides):** Wrapping a precomputed 128 MiB ($2^{30} = 1,073,741,824$ bits) $\pi$ bitstream into a 2D image of width $S$ pixels and cropping an $W \times H$ rectangle yields up to **~153M valid strides** for 8×8 ($>10^{17}$ tiles) in a fixed 128 MiB footprint — every pixel still directly Bellard-BBP verifiable.

### The Fairness Meter (Degrees of Freedom)
Every match is specified by a compact recipe: `(bit_offset, wrap_width S, rotation/flip, polarity)`.
- **Recipe Cost:** $\log_2(N_{\text{eff}})$ bits, where $N_{\text{eff}} = N_{\text{positions}} \times N_{\text{strides}} \times N_{\text{sym}} \times N_{\text{inv}}$.
- **Checked Pixels:** number of constrained (non-ignored) pixels $M$ in the drawing.
- When $\log_2(N_{\text{eff}}) < M$, matches are genuinely rare (**FAIR**). When $\log_2(N_{\text{eff}}) > M$, 0-error exact hits become statistically expected (**BRUTE-FORCE**).
- **Exact-match threshold:** A 5×7 glyph has $M = 35$ bits ($2^{35} \approx 34.4\text{B}$ states → ~1 exact hit every ~0.8 s at 42B tiles/s). An 8×8 icon has $M = 64$ bits ($2^{64} \approx 1.84 \times 10^{19}$ states → $537\text{M}\times$ rarer, ~13.9 years for 1 exact hit at 42B tiles/s, so 8×8 naturally tops out at ~92–94% / 4–5 errors).

---

## 2. Data Generation & Bit-Exact Verification (`scripts/gen_pi_bits.c`)

- **Chudnovsky binary splitting (GMP):** computes $22,792,070$ terms (~47.11 bits/term) + `mpz_sqrt(10005 << 2*PREC)` + single integer division to obtain $2^{30} = 1,073,741,824$ exact fractional bits of $\pi - 3$ (`0x24 3F 6A 88 85 A3 08 D3…`) in ~344 s on Apple M1.
- **Bit layout:** Big-endian bit order within each byte (`bit b = (buf[b >> 3] >> (7 - (b & 7))) & 1`) so bit slices align naturally with hexadecimal digits (`hex d = bits [4d .. 4d+3]`).
- **GitHub-safe chunking:** Packaged as `pi_bits_4m.bin` (4 MiB Compact) plus 8 × 16 MiB chunks `data/pi_128m.part0..7` (reused as 32 MiB Deep = `part0..1` and 128 MiB Ultra = `part0..7`, zero duplicated data).
- **Independent Bellard verification:** `gen_pi_bits.c` self-checks 5 bit offsets (`0`, `1,000,003`, `33,554,368`, `167,772,096`, `1,073,741,760`) against Bellard's formula (exact 32-bit match on all 5).

---

## 3. WebGPU Compute Shader Engine (`webgpu.js` — ~40B–47B tiles/s)

Early v4 WebGPU ran at only **5.28B tiles/s** because each thread did 4–8 global memory reads for a single `(pos, stride)`, read patterns from `storage` memory inside the inner loop, and stalled on `mapAsync` every 16 strides. Five optimizations pushed throughput **~8× to ~42B–47B tiles/s** on Apple M1:

1. **Single Shared Big-Endian `array<u32>` Buffer:**
   - On upload, `piBytes` is byte-swapped into native MSB-first `u32` words in one shared GPU storage buffer (up to 128 MiB, avoiding 4× CPU worker copies).
   - `readU32(bitOff)` reads any 32-bit unaligned window with zero shift-by-32 UB:
     ```wgsl
     if (sh == 0u) { return piWords[wIdx]; }
     return (piWords[wIdx] << sh) | (piWords[wIdx + 1u] >> (32u - sh));
     ```
2. **8-Stride-Per-Thread Register Sharing (`main8` kernel, $W \le 8, H \le 8$):**
   - For 8 consecutive strides $s_0, s_0+1, \dots, s_0+7$ at the same `bitOff`:
     - Row 0 is identical for all 8 strides (1 load).
     - Row 1 spans $7 \cdot 1 + W \le 15$ bits → fits in **one** `readU32(bitOff + s0)`.
     - Row 2 spans $7 \cdot 2 + W \le 22$ bits → fits in **one** `readU32(bitOff + 2*s0)`.
     - Row 3 spans $7 \cdot 3 + W \le 29$ bits → fits in **one** `readU32(bitOff + 3*s0)`.
   - Extracting row $r$ for stride $s_0 + k$ is a single register shift `(w_r << (r * k)) >> (32u - W)`. **4 global loads serve the top half of all 8 strides** — an **8× global memory bandwidth reduction**.
3. **Uniform Constant Cache (`var<uniform> variants`):**
   - All deduplicated $D_4$ pattern & mask variants (up to 8 × 144 bytes = 1,152 bytes) live in `uniform` memory (constant cache, 1-cycle broadcast across SIMD groups) with fully unrolled row `countOneBits`.
4. **Lazy Bottom-Half Early-Exit:**
   - Each thread evaluates only rows `0..halfH-1` first. If `err > maxErr` (and for invert: `err < topMaskBits - maxErr`), it skips loading and evaluating rows `halfH..H-1`. Once `maxErr <= 6` on 8×8, >99.9% of candidates exit early without touching the bottom half of the tile.
5. **Amortized Dispatches & Anti-Saturation Thresholding:**
   - Dispatches up to `8M positions × 64 strides` per submit (`wgY = ceil(numStrides / 8)`) so `mapAsync` readback of the 64 KB hit ring buffer (`2048` atomic slots) is <1% overhead.
   - Initializes `maxErr` from the binomial tail estimate `expectedBestMatch(maskBits, nEff) + 3` so batch #1 never floods the 2048-slot ring buffer with mediocre hits, auto-tightening on saturation and auto-relaxing if batch #1 returns 0 hits.

---

## 4. WASM SIMD Engine (`wasm/engine.c` + `worker.js`)

When WebGPU is unavailable (or `WASM CPU` is selected), `pipix` runs C11 compiled with `emcc -O3 -msimd128` across a Web Worker pool:

- **Zero-copy buffer loading (`pipix_alloc_data`):** allocates `g_pi` once (+64 bytes zero padding for safe SIMD loads) and writes directly into `HEAPU8`, halving peak WASM RAM on 128 MiB datasets.
- **Contiguous `≤ 64`-bit fast path:** loads a 64-bit big-endian window + next byte and sweeps all 8 bit shifts using hardware `__builtin_popcountll` (`i64.popcnt`). Polarity inversion is free: `err_inv = maskBits - err`.
- **Multi-stride SIMD (`scan_stride_8_simd`):** processes 16 consecutive byte offsets per iteration using `wasm_i8x16_popcnt` + `wasm_u8x16_le` + `wasm_i8x16_bitmask` (1 branch skips all 16 lanes when bitmask == 0).
- **L1 cache-blocking + lazy 4-row early-exit (4.2× speedup, 730 ms → 174 ms single-core):**
  - Outer loop tiles `bi` in **8 KB blocks** so all 8 bit shifts stay resident in L1D cache instead of re-streaming 32–128 MiB from DRAM 8× per stride.
  - Lazy 4-row early-exit activates only when `thresh <= 7` (where survival rate is <0.5%, avoiding branch mispredictions at loose thresholds).
- **`16×16` SIMD (`scan_stride_16_simd`):** accumulates top 8 rows (`e0`, max 128) and bottom 8 rows (`e1`, max 128) in separate `u8x16` vectors before widening to `u16x8`, preventing 256-bit `uint8_t` overflow.

---

## 5. Ordered Multi-Glyph Word Search (`5×7 Exact`)

- Parses up to 32 characters (`A–Z`, `a–z`, `0–9`, `♥`, `π`, `!`, `?`, `★`, `.`, `,`, `-`) using 4 historical 5×7 hardware ROM tables (`font5x7.js`).
- Partitions the loaded bitstream into $k$ disjoint ordered slices $[i \cdot L/k,\ (i+1) \cdot L/k)$ and enforces strict **non-overlapping spans** ($b_i + 6 S_i + 5 < \text{sliceEnd}_i \le b_{i+1}$), guaranteeing zero shared pixels and that every glyph finishes completely before the next begins.
- Searches each slice with `maxErr = 0` across byte-aligned strides (`bitStep = 8`), typically finding all 10 exact glyphs of `"Hello World"` in ~3–8 seconds on WebGPU.

---

## 6. Independent Bellard BBP Verifier (`wasm/engine.c`)

- Runs in a dedicated verifier worker so the UI never blocks.
- Uses **Bellard's 1997 formula** (~43% faster than standard BBP) with `__uint128_t` modular multiplication (`powmod_u64`) to compute **24 reliable bits** at any fractional bit offset $b$ directly from $\pi$'s formula with zero lookup tables.
- Caches each 24-bit Bellard window across consecutive rows when `stride` is small (e.g., contiguous 8×8 only needs 3 Bellard evaluations instead of 8) and streams row-by-row `✓` proofs back to the inspector.
