# Orion2 Redone WASM Port — Handoff Notes

## What Was Done

### 1. Emscripten Single-Player C++ Port (`vendor/orion2re/`)
- **`src/startup/platform/emscripten.cpp`** (new):
  - Implements `startup::Native_Platform_Services()` with virtual FS roots: `/data` (runtime `base.zip` + `orion2re.cfg` + `mods/`), `/game` (user-provided MOO2 1.31 assets), and `/user` (IDBFS-backed persistent saves/config).
  - Exports `orion2re_sync_user_fs()` to flush `/user` to IndexedDB via `MAIN_THREAD_EM_ASM` + `FS.syncfs(false, ...)`.
- **`src/game/platform.cpp`**:
  - Under `__EMSCRIPTEN__`, replaces the blocking `while (!Game_Thread_Exited())` loop in `Run_Main_Loop` with `emscripten_set_main_loop(..., 0, 1)` while keeping `MOX2::thunk_main2` running on its Emscripten pthread worker.
  - Periodically syncs `/user` to IDBFS every 5 seconds and on clean exit.
- **`src/game/netadapter.cpp`**:
  - Under `__EMSCRIPTEN__`, stubs `netadapter::*` for single-player and provides `network::router::Router_Copy_String(char*, uint32_t, const char*)` so `netcode.cpp` / `netcode_bootstrap.cpp` / `runtime_snoops_debug.cpp` link without `libuv` or `src/network/*`.
- **`CMakeLists.txt`**:
  - Added `if(EMSCRIPTEN)` branch: selects `emscripten.cpp`, enables `-pthread -fexceptions`, excludes `libuv`, `src/network/*`, and `orion2re-router`, and links `orion2re.js` + `orion2re.wasm` with `-lidbfs.js`, `PTHREAD_POOL_SIZE=4`, `ALLOW_MEMORY_GROWTH=1`, `INITIAL_MEMORY=128MB`, `STACK_SIZE=4MB`, `DEFAULT_PTHREAD_STACK_SIZE=4MB`, ES6 modularization (`createOrion2Module`), and `INVOKE_RUN=0`.
- **`src/config/generated/`**:
  - Generated via `config-generator` compiled with Emscripten (`-sNODERAWFS=1 -sALLOW_MEMORY_GROWTH=1`) and executed under Node.js.

### 2. COOP/COEP PWA Host Shell (`index.html`, `styles.css`, `sw.js`, `js/*`, `serve.py`)
- **`serve.py`**: Zero-dependency local HTTP server emitting `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: require-corp`, and `Cross-Origin-Resource-Policy: same-origin`.
- **`sw.js`**: Offline precaching + COOP/COEP header injection fallback for static hosts.
- **`js/assets.js`**: Local-only MOO2 1.31 asset uploader (folder, multi-file, drag-and-drop, or `.zip` unpacked client-side via `DecompressionStream('deflate-raw')`), stored in IndexedDB (`orion2re-assets-v1`), with required-file validation (`DIPLOMAT.LBX`, `PATCH13.LBX`, `FONTS.LBX`, `BUFFER0.LBX`, `GSTAR.LBX`).
- **`js/app.js`**: AudioContext tracker + automatic resume on first tap/pointer/key gesture (iPad Safari), IDBFS `/user` mount/restore, `/data` + `/game` VFS population, and `callMain(['-data-dir', '/data', '-game-dir', '/game', '-write-dir', '/user', '-no-dialog'])`.
- **`js/touch.js`**: iPad touch bridge (single tap = left-click, drag = cursor hover or toggleable left-drag, long-press / 2-finger tap = right-click, collapsible Esc/Enter/Space/Tab/Turn/F10/R-Click/Hover/Kbd/Save/Fullscreen bar with hidden `<input>` for iPadOS on-screen keyboard).

## Verified So Far (Without MOO2 Assets)
- Full Emscripten 7.0.5 + SDL3 (`ogl_es2` + `emscripten` video/audio) + ImGui + Lua + LZ4 + miniz + libsmacker + yyjson release build succeeded:
  - `wasm/orion2re.wasm` (~6.7 MB)
  - `wasm/orion2re.js` (~226 KB)
  - `data/base.zip`, `data/orion2re.cfg`, `data/mods/*.zip`
- Node.js WASM smoke test (`--print-paths` with real `/data/base.zip` + dummy placeholder LBX files in `/game`) passed cleanly.
- All JS/Python syntax checks passed.

## Next Steps Once Real MOO2 1.31 Assets Are Available
1. Run `python3 serve.py 8080`, upload your real MOO2 1.31 folder/ZIP, and verify main menu, Smacker intro playback, and Web Audio playback on desktop + iPad Safari.
2. Check canvas aspect-ratio / high-DPI mouse coordinate mapping under SDL3 `SDL_LOGICAL_PRESENTATION_LETTERBOX` on iPadOS (especially after rotation or fullscreen toggle).
3. Verify save/load persistence across page reload (IDBFS `/user/saves`) and optionally hook `orion2re_sync_user_fs()` directly at the end of `SAVEGAME::Save_Game` for immediate flush after saving.
4. Optional: generate PNG PWA icons (`icon-192.png`, `icon-512.png`, `apple-touch-icon.png`) from `icon.svg` for iPad Home Screen install polish.
5. Optional: test `-sGROWABLE_ARRAYBUFFERS=2` if non-WASM JS glue overhead is noticeable with `-pthread + ALLOW_MEMORY_GROWTH=1`.
