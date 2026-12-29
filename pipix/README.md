# pipix — Binary π Pattern & Word Finder

Spell a phrase or draw a pixel icon — **pipix** hunts for its exact binary pattern hidden inside the fractional bits of $\pi$ (`1,073,741,824` precomputed bits = $2^{30}$ bits) using **WebGPU compute shaders** (~40B+ tiles/s on Apple Silicon) with a multi-threaded **WASM SIMD** fallback, independent **Bellard BBP verification**, and print-ready mathematical poster exports.

![Hello World found in the binary digits of π](screenshots/poster_hello_world.png)

## Features

- **Find Word (5×7 Exact, default):**
  - Enter any word or phrase up to 32 characters (uppercase `A–Z`, lowercase `a–z`, digits `0–9`, `<3` / `♥`, `π`, `!`, `?`, `★`) and pick from **4 authentic historical 5×7 hardware ROM fonts** (**HD44780 LCD 1987**, **Nokia 3310 2000**, **TI-83 Calculator 1996**, **Apple II 1977**) with a live pixel preview.
  - Partitions the $\pi$ bitstream into strictly ordered slices ($b_0 < b_1 < \dots < b_{k-1}$) and finds **100% 0-error exact matches** for every glyph in seconds.
- **Draw Pattern (`8×8`, `6×6`, `5×7`, `16×16`):**
  - Click-drag to toggle pixels (right-click or **Ignore `?`** brush to mask out unconstrained pixels — ideal for 16×16 outlines).
  - **Wrapping modes:** **Contiguous** (1 wrap width, live on every brushstroke), **Multi-Stride** (64 / 256 / 1,024 2D wrap widths), and **`∞ Endless`** (keeps widening the wrap forever until stopped).
  - **Honest defaults & Fairness Meter:** defaults to raw unflipped, uninverted $\pi$ (`Rotate / Flip` and `Allow Invert` opt-in), with a live **Fairness Meter** comparing parameter recipe bits ($\log_2 N_{\text{eff}}$) against constrained pattern bits.
- **WebGPU ⚡ + WASM SIMD Dual Engine:**
  - **WebGPU (`webgpu.js`):** 8-stride-per-thread register-sharing WGSL compute kernel with uniform constant-cache patterns, lazy half-row early-exit, and a single shared GPU storage buffer (~40B+ tiles/s on M1).
  - **WASM SIMD (`wasm/engine.c`):** L1 cache-blocked `i8x16.popcnt` + `uint64_t` scalar engine across configurable Web Workers (automatic fallback when WebGPU is unavailable).
- **Compact, Deep & Ultra $\pi$ Bitstreams (Bellard-Verified):**
  - **Compact:** `pi_bits_4m.bin` — 4 MiB (**33.5M bits**, instant load)
  - **Deep:** `data/pi_128m.part0..1` — 32 MiB (**268.4M bits**, 2 × 16 MiB chunks)
  - **Ultra:** `data/pi_128m.part0..7` — 128 MiB (**1.074B bits = $2^{30}$ bits**, 8 × 16 MiB GitHub-safe chunks)
- **Independent Bellard BBP Verifier:**
  - Click **Verify via BBP** on any hit to independently recompute every row's exact $\pi$ bits from scratch in WASM using Bellard's formula (zero lookup table).
- **Mathematical Poster Export & Share:**
  - Export `2400×1800` (`4:3` wall print) or `2400×1600` (`3:2` postcard) PNGs in **Observatory** or **Archival Ink** themes.
  - Choose between **Classic Mesh** (with optional subtle geometric side-margin motifs: Minimal, Archimedes Arcs, Mandelbrot Cusp, Harmonic Waves, Buffon Needles) and 3 alternate presentations in `poster_styles.js` (**Orbital Dial**, **Punch Tape**, **Node Trace**).
  - Subtle transform badges (`↻90°`, `⇄`, `⇅`, `◐`) appear only when a hit is rotated, flipped, or inverted.

## Quick Start

> For a full technical deep dive into the **WebGPU 8-stride register-sharing kernel**, **WASM SIMD L1 cache-blocking & early-exit**, **Fairness Meter math**, and **Bellard BBP verifier**, see **[ARCHITECTURE.md](ARCHITECTURE.md)**.

Serve the directory over any static HTTP server:

```bash
python3 -m http.server 8792
```

Then open `http://localhost:8792/`.

## Rebuilding Assets & WASM

1. **Generate & Bellard-verify `pi_bits_4m.bin` + `data/pi_128m.part0..7`** (requires `libgmp`):
   ```bash
   clang -O3 -I/opt/homebrew/include -L/opt/homebrew/lib -lgmp -lm scripts/gen_pi_bits.c -o scripts/gen_pi_bits
   ./scripts/gen_pi_bits
   ```
2. **Recompile the WASM SIMD engine** (requires Emscripten `emcc`):
   ```bash
   emcc wasm/engine.c -O3 -msimd128 -lm -s WASM=1 -s MODULARIZE=1 -s EXPORT_NAME=PipixWasm \
     -s ALLOW_MEMORY_GROWTH=1 -s INITIAL_MEMORY=67108864 \
     -s EXPORTED_FUNCTIONS='["_malloc","_free","_pipix_alloc_data","_pipix_init_data","_pipix_set_pattern","_pipix_scan_contiguous","_pipix_scan_strides","_pipix_extract_tile","_pipix_extract_hex","_pipix_bellard_bits24","_pipix_bellard_verify_row"]' \
     -s EXPORTED_RUNTIME_METHODS='["HEAPU8","HEAPU32"]' \
     -o pipix_wasm.js
   ```
