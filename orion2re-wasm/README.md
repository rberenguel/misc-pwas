# Orion2 Redone — WASM / Browser / iPad PWA

Single-player WebAssembly & iPad PWA port of **[Orion2 Redone](https://github.com/orion2re/orion2re)** (Master of Orion II 1.31 engine), compiled with Emscripten pthreads + SDL3.

## Quick Start

1. Serve with COOP/COEP headers (required for `SharedArrayBuffer` / Emscripten pthreads):
   ```bash
   python3 serve.py 8080
   ```
2. Open `http://localhost:8080/` (or over LAN on iPad via HTTPS / local proxy).
3. Upload your original **Master of Orion II 1.31** files (folder, `.LBX`/`.SMK` files, or a `.zip` archive). They stay 100% local in IndexedDB.
4. Tap **Launch Orion2 Redone**.

## Rebuild WASM

Requires Emscripten (`emcc`/`emcmake`), `cmake`, `ninja`, and `node`:

```bash
bash scripts/build-wasm.sh
```

Outputs are written to `wasm/orion2re.js`, `wasm/orion2re.wasm`, and `data/`.

## License & Corresponding Source

The upstream **[orion2re](https://github.com/orion2re/orion2re)** engine is licensed under **GPL-3.0-or-later** (see [LICENSE](./LICENSE)). This WebAssembly port and its modifications are distributed under **GPL-3.0-or-later**.

- **Pinned upstream commit:** `986a22ad5c60ffb74b6dfb2fa8bbb99c9a935c3f`
- **Corresponding modifications:** [patches/emscripten-port.patch](./patches/emscripten-port.patch) and [patches/emscripten.cpp](./patches/emscripten.cpp) (automatically fetched and applied by [scripts/build-wasm.sh](./scripts/build-wasm.sh)).
- Original *Master of Orion II* assets are **not** included and must be supplied locally by the user.

## See Also

- [HANDOFF.md](./HANDOFF.md) — Port details, verified checks, and next steps once MOO2 1.31 assets are loaded.
