# MARS

A minimalistic **Core War (ICWS '94)** simulator PWA powered by a standalone WebAssembly engine, designed for writing and battling Redcode warriors on iPhone, iPad, and desktop.

## Features

- **ICWS '94 WebAssembly Core (`mars.wasm`)**: Full 18-opcode instruction set (including `LDP`/`STP` P-space), all 7 modifiers (`.A .B .AB .BA .F .X .I`), and all 8 addressing modes (`# $ * @ { < } >`) compiled from freestanding C (~8.5 KB).
- **60 FPS Core Visualizer**: Zero-copy rendering directly from WASM shared memory with decaying heat trails, active process sparks, `DAT` kill flashes, and touch/drag cell inspection.
- **On-the-Go Redcode Editor**: Syntax highlighting, live assembly validation, contextual per-line opcode hints, an iOS quick-symbol accessory bar, local warrior saving, and one-tap URL/iOS Share Sheet sharing (`#w=...`).
- **Classic Warrior Library**: Includes *Dwarf*, *Imp*, *Mice*, *Silk*, *Carbonite*, *Blur*, *Vampire*, and *Imp Spiral*, plus custom warriors saved in `localStorage`.
- **Series Match & 2–4 Warrior Melee**: Instant 10 / 50 / 100-round native WASM matches with randomized placement and rotating turn order, supporting `800` and `8000` core sizes.
- **Learn Studio**: 5-tier playable Gauntlet challenges with WASM grading, a 5-step interactive Redcode guide, and a searchable ICWS '94 reference with tap-to-insert snippets.

## Structure

```text
mars/
├── index.html          # Responsive iPad split-view + iPhone tab-bar shell
├── manifest.json       # PWA manifest
├── sw.js               # Offline Service Worker cache
├── icon.png / icon.svg # App icons (512×512 PNG for iOS + SVG)
├── mars.wasm           # Compiled ICWS '94 WASM engine
├── build.sh            # Emscripten build script for mars.wasm
├── wasm/
│   └── mars.c          # Freestanding C11 ICWS '94 VM
├── src/
│   ├── app.js          # UI controller, editor, challenges, sharing
│   ├── assembler.js    # ICWS '94 Redcode assembler & disassembler
│   ├── mars-engine.js  # Zero-copy WASM bridge
│   ├── visualizer.js   # High-DPI Canvas core renderer
│   ├── warriors.js     # Built-in classic warriors
│   ├── learn-data.js   # Tutorials, Gauntlet challenges, snippets & ref
│   └── storage.js      # localStorage persistence
├── styles/
│   └── app.css         # Minimalistic dark-mode responsive styles
├── fonts/phosphor/     # Phosphor Light icon font
└── test/
    └── verify-engine.mjs
```

## Running & Building

Serve the directory over HTTP (or HTTPS for iOS Home Screen installation):

```bash
python3 -m http.server 8765
```

Run the engine and assembler verification suite:

```bash
node test/verify-engine.mjs
```

Rebuild `mars.wasm` after editing `wasm/mars.c` (requires `emcc`):

```bash
./build.sh
```

## Stack

Freestanding C11 → WebAssembly (`emcc`), Vanilla ES modules, HTML5 Canvas, Phosphor Light icons. No JS bundler or runtime dependencies. Works offline as an iOS/iPadOS PWA.
