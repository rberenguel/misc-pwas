# Attribution & Open Source Licenses

**Dust3D Web (WASM)** is an unofficial web/iPad PWA frontend ("half-port") that compiles and runs the real C++17 core engine of **[Dust3D](https://github.com/huxingyi/dust3d)** in WebAssembly.

All core 3D modeling, solid mesh booleans, quad recovery, auto-remeshing, skeletal rigging, procedural animation, procedural sound synthesis, `.ds3` file I/O, rig templates, and example models come directly from the upstream Dust3D project.

## Upstream Project: Dust3D

- **Project:** [Dust3D](https://dust3d.org/) ([github.com/huxingyi/dust3d](https://github.com/huxingyi/dust3d))
- **Creator & Lead Author:** Jeremy HU (`huxingyi`)
- **License:** MIT License (see `vendor/dust3d/LICENSE`)
- **Full Upstream Credits:** See `vendor/dust3d/AUTHORS`, `vendor/dust3d/CONTRIBUTORS`, and `vendor/dust3d/ACKNOWLEDGEMENTS.html`.

### Upstream Dust3D Authors
- Jeremy HU (`huxingyi`)
- Siaržuk Piatroŭski
- PowPingDone
- anderejd
- creepertron95
- Karl Robillard
- Jete O'Keeffe
- Jarred Sumner
- Andreas Stallinger
- Carl Olson
- Bubble
- Quaylyn Rimer
- Moritz Scheuerle
- Anders Laub
- Andreas Fehn
- Krist Pregracke

(Plus 57+ community contributors listed in `vendor/dust3d/CONTRIBUTORS`.)

## Bundled Core C++ Third-Party Libraries (via Dust3D)

- **AutoRemesher** by Jeremy HU (`huxingyi`) — MIT License (`vendor/dust3d/third_party/autoremesher`)
- **Eigen** — MPL2 License (`vendor/dust3d/third_party/eigen`)
- **earcut.hpp** by Mapbox — ISC License (`vendor/dust3d/third_party/earcut.hpp`)
- **RapidXML 1.13** by Marcin Kalicinski — Boost / MIT License (`vendor/dust3d/third_party/rapidxml-1.13`)
- **Guigue & Devillers (2003) Triangle-Triangle Intersection** (`vendor/dust3d/third_party/GuigueDevillers03`)

## Web Frontend & Build Toolchain

- **Emscripten** — MIT / NCSA License (WebAssembly compilation of Dust3D C++17 core)
- **Three.js** — MIT License (3D WebGL viewport & GLB export)
- **React** & **Vite** — MIT License
- **Lucide Icons** — ISC License
