#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SRC_DIR="$ROOT_DIR/vendor/orion2re"
PATCH_DIR="$ROOT_DIR/patches"
BUILD_DIR="$ROOT_DIR/build/wasm"
WASM_OUT="$ROOT_DIR/wasm"
DATA_OUT="$ROOT_DIR/data"
export EM_CACHE="${EM_CACHE:-$ROOT_DIR/.emcache}"

UPSTREAM_REPO="https://github.com/orion2re/orion2re.git"
UPSTREAM_COMMIT="986a22ad5c60ffb74b6dfb2fa8bbb99c9a935c3f"

mkdir -p "$BUILD_DIR" "$WASM_OUT" "$DATA_OUT/mods" "$EM_CACHE"

# 0. Bootstrap upstream orion2re at pinned commit + apply Emscripten port patch if missing
if [ ! -f "$SRC_DIR/CMakeLists.txt" ]; then
  echo "Fetching upstream orion2re @ $UPSTREAM_COMMIT..."
  mkdir -p "$(dirname "$SRC_DIR")"
  git clone --no-checkout "$UPSTREAM_REPO" "$SRC_DIR"
  git -C "$SRC_DIR" checkout "$UPSTREAM_COMMIT"
  git -C "$SRC_DIR" submodule update --init --depth 1 \
    vendors/SDL vendors/imgui vendors/lua vendors/lz4 vendors/miniz vendors/yyjson
  echo "Applying Emscripten port patch..."
  patch -p1 -d "$SRC_DIR" < "$PATCH_DIR/emscripten-port.patch"
  cp "$PATCH_DIR/emscripten.cpp" "$SRC_DIR/src/startup/platform/emscripten.cpp"
fi

# 1. Ensure generated config bindings exist (compile config-generator via Emscripten/Node if missing)
if [ ! -f "$SRC_DIR/src/config/generated/config.cpp" ]; then
  echo "Generating config bindings..."
  CFG_GEN_DIR="$ROOT_DIR/build/config-generator"
  mkdir -p "$CFG_GEN_DIR"
  em++ -std=c++20 -O2 -sNODERAWFS=1 -sALLOW_MEMORY_GROWTH=1 \
    -I"$SRC_DIR/tools/config" \
    -I"$SRC_DIR/vendors/yyjson/src" \
    "$SRC_DIR/tools/config/config_tool.cpp" \
    "$SRC_DIR/tools/config/file_util.cpp" \
    "$SRC_DIR/tools/config/generate_cpp.cpp" \
    "$SRC_DIR/tools/config/generate_docs.cpp" \
    "$SRC_DIR/tools/config/json5_reader.cpp" \
    "$SRC_DIR/tools/config/schema_model.cpp" \
    "$SRC_DIR/vendors/yyjson/src/yyjson.c" \
    -o "$CFG_GEN_DIR/config-generator.js"
  node "$CFG_GEN_DIR/config-generator.js" generate \
    "$SRC_DIR/specs/config/main.json5" \
    "$SRC_DIR/src/config/generated"
fi

# 2. Configure with emcmake + Ninja
echo "Configuring orion2re for Emscripten (pthreads)..."
emcmake cmake -S "$SRC_DIR" -B "$BUILD_DIR" -G Ninja \
  -DCMAKE_BUILD_TYPE=Release \
  -DORION2RE_BUILD_GAME=ON \
  -DORION2RE_BUILD_TESTS=OFF \
  -DORION2RE_BUILD_CONFIG_TOOL=OFF \
  -DORION2RE_BUILD_DOCUMENTATION=OFF

# 3. Build orion2re + runtime data archives
JOBS="$(sysctl -n hw.ncpu 2>/dev/null || echo 4)"
echo "Building orion2re + package-runtime-data ($JOBS jobs)..."
cmake --build "$BUILD_DIR" --target orion2re package-runtime-data -j "$JOBS"

# 4. Copy outputs to PWA root
echo "Copying WASM + runtime data artifacts..."
cp -f "$BUILD_DIR/orion2re.js" "$WASM_OUT/orion2re.js"
cp -f "$BUILD_DIR/orion2re.wasm" "$WASM_OUT/orion2re.wasm"
if [ -f "$BUILD_DIR/orion2re.worker.js" ]; then
  cp -f "$BUILD_DIR/orion2re.worker.js" "$WASM_OUT/orion2re.worker.js"
fi

cp -f "$BUILD_DIR/data/base.zip" "$DATA_OUT/base.zip"
cp -f "$BUILD_DIR/data/orion2re.cfg" "$DATA_OUT/orion2re.cfg"
cp -f "$BUILD_DIR/data/mods/"*.zip "$DATA_OUT/mods/" 2>/dev/null || true

ls -lh "$WASM_OUT" "$DATA_OUT"
echo "Build complete!"
