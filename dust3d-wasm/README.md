# Dust3D Web (WASM + Offline iPad PWA)

An unofficial WebAssembly port and custom web / iPad PWA frontend built directly on top of the real C++17 core engine of **[Dust3D](https://github.com/huxingyi/dust3d)** by **Jeremy HU (`huxingyi`)** and the Dust3D contributors.

> This is a "half-port": the entire desktop Qt Widgets UI is replaced with a responsive web/touch UI (React + TypeScript + Three.js), while all meshing, solid booleans, AutoRemesher wrapping, skeletal rigging, 100+ procedural animations, procedural footstep/whoosh WAV synthesis, and `.ds3` file I/O run directly from Dust3D's real MIT-licensed C++17 core compiled via Emscripten.

## Features

- **Real Dust3D C++17 Engine in a Web Worker** (`web/public/wasm/dust3d_wasm.wasm`) — single-threaded build requiring no `SharedArrayBuffer`/COOP/COEP headers, running cleanly on desktop browsers and iPad Safari.
- **2D Turnaround Sheet (`Sheet (F+S)`, `Front`, `Side`) + Live 3D Studio** with a draggable split-pane divider and turnaround reference image upload (combined sheet or separate Front + Side photos).
- **Model, Rig & Animate Modes** — all 4 upstream Dust3D showcase models, all 7 rig templates (`Biped`, `Quadruped`, `Bird`, `Fish`, `Snake`, `Insect`, `Spider`), and full procedural animation playback with synthesized audio.
- **iPad Touch Mode + Offline PWA** — Procreate/Nomad-style left thumb rail with vertical radius scrubber, Apple Pencil–only option, 2-finger tap Undo / 3-finger tap Redo, collapsible slide-over Inspector, and Service Worker offline caching.
- **Exports** — Binary **STL** (100 mm Z-up for 3D printing slicers), **GLB** (Three.js / game engines), **OBJ** (quads + vertex color), and **DS3** (native Dust3D project files).

## Building

### 1. Rebuild the WebAssembly Engine (requires Emscripten `em++`)
```bash
bash wasm/build.sh
```

### 2. Run the Web Studio
```bash
cd web
npm install
npm run dev
```

## Attribution & License

Licensed under the MIT License. See [LICENSE](./LICENSE) and [ATTRIBUTION.md](./ATTRIBUTION.md) for full credits to **Jeremy HU (`huxingyi`)**, Dust3D authors/contributors, and third-party libraries.
