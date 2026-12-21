# FCUK — Galactic Constellation Finder

Given any word (like `FU`, `WTF`, `42`, `LOL`, `FUCK`) — an **initials + heart (`A♥B`, `AB♥CD`)** constellation — or **two names in the same night sky**, **fcuk** projects real 3D Milky Way star catalogs (ESA Gaia DR3 + HYG) as seen from other star systems, recomputes true apparent magnitudes ($m = M + 5\log_{10} d - 5$), and searches for real stars whose night sky spells it.

![FCUK Galactic Constellation Finder — FU from Gaia 19179392](screenshots/app_fu.png)

![2400x1800 Observatory Star-Chart Poster Preview](screenshots/poster_wtf.png)

## Features

- **Instant Hall of Fame (0% CPU):** Pre-baked discoveries from a 1,004,792-star Gaia DR3 search (`FU`, `FUCK`, `WTF`, zero-line `42`, `LOL`, `FUCK + Sol`, and Earth's `W` calibration).
- **Live Galaxy Search (WASM + Web Workers):** Choose between the **Compact (195k stars, 4 MB)** catalog or the full **Deep Gaia DR3 (1,004,792 stars, 20 MB)** catalog directly in the browser using 2D FFT Normalized Cross-Correlation + Gabriel-Gestalt proximity scoring, with a CPU core throttle slider.
- **Heart Constellations (`♥` / `<3`):** Click **`+ ♥`** (or type `<3`) to search for cosmic hearts and initials-and-heart asterisms (`A♥B`, `AB♥CD`), rendered with a warm rose-coral tint on the sky and poster.
- **Two-Word Couples Mode:** Enter two short words/names to find a single star whose night sky contains both constellations — complete with full-sky panning, color-coded cyan/gold lines, a **360° Sky Radar**, clickable off-screen directional compass pointer, smooth animated camera slewing, and a **`Both`** view.
- **Fly 3D Parallax:** Continuously flies the viewpoint in 3D space around a discovery to sharpen alignment via real stellar parallax.
- **Observatory Poster Export:** Preview & download a 2400×1800 framed star-chart PNG (`star-chart-<word>-<star>.png`) that respects your exact Lines ON/OFF toggle, line intensity slider, sky magnitude limit, pan/zoom/roll, and optional dedication.

## Quick Start (Web App / PWA)

Serve the directory over any static HTTP server:

```bash
python3 -m http.server 8791
```

Then open `http://localhost:8791/`.

## How It Works (Algorithm Overview)

Searching the 3D Milky Way for honest, human-legible constellations uses a 3-stage pipeline (see **[ARCHITECTURE.md](ARCHITECTURE.md)** for the full math, perceptual psychophysics, and engineering postmortem of what *didn't* work):

1. **Unbiased 3D Star Catalog & Two-Tier Spatial Index:** Combines multi-shell ESA Gaia DR3 stars (`parallax_over_error > 8`, selected by absolute magnitude $M_G$ to avoid Earth-POV bias) with 6,182 bright/named HYG stars where Gaia saturates. Luminous stars are scanned in SoA arrays while dim stars live in an `85 pc` 3D spatial hash grid (exact $3\times3\times3$ cell lookup).
2. **Stage 1 — All-Sky 6-Face Cubemap + Paired 2D FFT NCC:** Projects the full $4\pi$ sky onto 6 overlapping gnomonic cubemap faces ($64\times64$), packs `face + i·face²` into a single real-to-complex 2D FFT to compute local-energy **Normalized Cross-Correlation** (rejecting dense star-cluster blobs right in Stage 1), and pairs templates into single inverse FFTs (~1,200–1,400 stars/s native Rust, ~350 stars/s on 2 browser WASM cores).
3. **Stage 2 — Gabriel-Gestalt & Brightness-Gap Scoring:** Exact 1-to-1 keypoint matching with bounded per-letter handwriting flex, tight magnitude-spread gating (no faint mag 5 specks linked to mag 2 beacons), **Gabriel-disk Gestalt proximity checks** (ensuring no competing bright star sits inside the circle spanned by a stroke edge), and explicit `GAP` scoring (constellation stars vs. brightest clutter star).
4. **Stage 3 — Continuous 3D Parallax Spaceship Optimizer & Real-Star Snapping:** Flies the top seeds continuously through 3D space `(x, y, z)` using differential stellar parallax to sharpen alignment, then snaps the optimal coordinate via ESA Gaia DR3 TAP to the nearest real cataloged star (typically a real M/K dwarf within ~1–1.5 pc).

> Full deep dive + postmortem of dead ends (cluster-blob cheating, Earth-POV bias, `vis_limit` clouds, flat-zero cliffs, icosahedron overhead, combinatorial limits): **[ARCHITECTURE.md](ARCHITECTURE.md)**.

## Native Rust CLI (Search & PNG Rendering)

The native Rust CLI shares the exact same `FCUK v1` binary catalog format as the web app and automatically uses `data/gaia_deep_stars.bin` + `data/gaia_deep_names.json` (1,004,792 stars) when present, falling back to `web_stars.bin` + `web_names.json`.

```bash
cargo run --release -- --word "A<3B" --max-mag 3.8 --scales 20,28 --fly3d 1000 --top 5 --out out_run
```

Useful flags:
- `--word <TEXT>` — word to search (`A–Z`, `0–9`, `♥` / `<3`, spaces).
- `--max-mag <FLOAT>` — faintest allowed constellation star magnitude (e.g. `2.8` for blazing Big-Dipper-bright 1–2 char matches, `3.8` for 3-char matches, `4.5` for 4-char dark-sky matches).
- `--scales <DEG,...>` — candidate constellation angular widths in degrees (e.g. `16,22` or `24,32`).
- `--limit <N>` — cap number of vantage stars scanned.
- `--fly3d <N>` — run continuous 3D parallax optimization on the top `N` seeds (`--fly-radius <PC>` controls flight radius, default `35`).
- `--sol-only` — search Earth's own night sky only.
- `--ref-earth` — render Earth calibration skies (Orion, Big Dipper, Cassiopeia, Delphinus, Little Dipper) to `--out`.
- `--catalog <BIN>` / `--meta <TSV|JSON>` — override catalog binary or star-name metadata.

Each run outputs `hits.tsv` and side-by-side raw-sky / soft-line PNG renders into `--out`.

## Offline Data & WASM Rebuild Pipeline

1. **Re-fetch HYG bright stars + 1M Gaia DR3 stars** (ESA Gaia TAP):
   ```bash
   python3 scripts/fetch_hyg.py
   python3 scripts/fetch_gaia.py --deep
   ```
2. **Snap `hits.tsv` parallax coordinates to nearest real stars** in the full 1.8B-star ESA Gaia DR3 archive:
   ```bash
   python3 scripts/snap_to_gaia_star.py out_run/hits.tsv 3
   ```
3. **Rebuild web assets** (`web_stars.bin`, `web_names.json`, `hall_of_fame.json`):
   ```bash
   python3 scripts/build_web_assets.py
   ```
4. **Recompile the C11 WebAssembly engine** (requires Emscripten `emcc`):
   ```bash
   emcc wasm/engine.c -O3 -msimd128 -lm -s WASM=1 -s MODULARIZE=1 -s EXPORT_NAME=FcukWasm \
     -s ALLOW_MEMORY_GROWTH=1 -s INITIAL_MEMORY=67108864 \
     -s EXPORTED_FUNCTIONS='["_malloc","_free","_fcuk_init_catalog","_fcuk_set_word","_fcuk_scan_batch","_fcuk_fly3d_seed","_fcuk_extract_sky"]' \
     -s EXPORTED_RUNTIME_METHODS='["HEAPF32","HEAPU8"]' \
     -o fcuk_wasm.js
   ```
