#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VENDOR="$ROOT_DIR/vendor/dust3d"
BUILD_DIR="$ROOT_DIR/cpp/build"
OUT_DIR="$ROOT_DIR/web/public/wasm"
export EM_CACHE="${EM_CACHE:-$ROOT_DIR/cpp/.emcache}"

mkdir -p "$BUILD_DIR" "$OUT_DIR" "$EM_CACHE"

INCLUDES=(
  "-I$VENDOR/third_party/autoremesher/tbbshim"
  "-I$VENDOR"
  "-I$VENDOR/third_party"
  "-I$VENDOR/third_party/rapidxml-1.13"
  "-I$VENDOR/third_party/earcut.hpp/include"
  "-I$VENDOR/third_party/autoremesher/include"
  "-I$VENDOR/third_party/autoremesher/thirdparty/isotropicremesher"
  "-I$VENDOR/third_party/eigen"
)

CXXFLAGS=(
  -O3
  -std=c++17
  -DNDEBUG
  -D_USE_MATH_DEFINES
  -fexceptions
  -Wno-deprecated-declarations
  -Wno-unused-variable
  -Wno-sign-compare
  "${INCLUDES[@]}"
)

CFLAGS=(
  -O3
  -DNDEBUG
  "${INCLUDES[@]}"
)

# Collect all real Dust3D core + third_party sources
CPP_SOURCES=(
  "$ROOT_DIR/cpp/dust3d_wasm.cc"
  $(find "$VENDOR/dust3d" -name '*.cc' | sort)
  "$VENDOR/third_party/autoremesher/src/AutoRemesher/parameterizer.cpp"
  "$VENDOR/third_party/autoremesher/src/AutoRemesher/framefield.cpp"
  "$VENDOR/third_party/autoremesher/src/AutoRemesher/singularitysimplifier.cpp"
  "$VENDOR/third_party/autoremesher/src/AutoRemesher/quadparameterizer.cpp"
  "$VENDOR/third_party/autoremesher/src/AutoRemesher/mixedintegerleastsquares.cpp"
  "$VENDOR/third_party/autoremesher/src/AutoRemesher/constrainedleastsquares.cpp"
  "$VENDOR/third_party/autoremesher/src/AutoRemesher/surfacemesh.cpp"
  "$VENDOR/third_party/autoremesher/src/AutoRemesher/quadextractor.cpp"
  "$VENDOR/third_party/autoremesher/src/AutoRemesher/positionkey.cpp"
  "$VENDOR/third_party/autoremesher/src/AutoRemesher/meshseparator.cpp"
  "$VENDOR/third_party/autoremesher/src/AutoRemesher/isotropicremesher.cpp"
  "$VENDOR/third_party/autoremesher/thirdparty/isotropicremesher/isotropicremesher.cpp"
  "$VENDOR/third_party/autoremesher/thirdparty/isotropicremesher/isotropichalfedgemesh.cpp"
  "$VENDOR/third_party/autoremesher/thirdparty/isotropicremesher/axisalignedboundingboxtree.cpp"
)

C_SOURCES=(
  "$VENDOR/third_party/GuigueDevillers03/tri_tri_intersect.c"
)

JOBS="$(sysctl -n hw.ncpu 2>/dev/null || echo 4)"
echo "Compiling ${#CPP_SOURCES[@]} C++ files and ${#C_SOURCES[@]} C files with $JOBS jobs..."

OBJS=()
PIDS=()

compile_job() {
  local src="$1"
  local obj="$2"
  local kind="$3"
  if [ "$obj" -nt "$src" ]; then
    return 0
  fi
  mkdir -p "$(dirname "$obj")"
  if [ "$kind" = "c" ]; then
    emcc "${CFLAGS[@]}" -c "$src" -o "$obj"
  else
    em++ "${CXXFLAGS[@]}" -c "$src" -o "$obj"
  fi
}

wait_slots() {
  while [ "$(jobs -rp | wc -l)" -ge "$JOBS" ]; do
    sleep 0.05
  done
}

for src in "${CPP_SOURCES[@]}"; do
  rel="${src#$ROOT_DIR/}"
  obj="$BUILD_DIR/${rel}.o"
  OBJS+=("$obj")
  wait_slots
  compile_job "$src" "$obj" "cpp" &
done

for src in "${C_SOURCES[@]}"; do
  rel="${src#$ROOT_DIR/}"
  obj="$BUILD_DIR/${rel}.o"
  OBJS+=("$obj")
  wait_slots
  compile_job "$src" "$obj" "c" &
done

wait

echo "Linking dust3d_wasm.js + dust3d_wasm.wasm..."
em++ -O3 \
  -fexceptions \
  -lembind \
  -sMODULARIZE=1 \
  -sEXPORT_ES6=1 \
  -sEXPORT_NAME=createDust3DModule \
  -sENVIRONMENT=web,worker,node \
  -sALLOW_MEMORY_GROWTH=1 \
  -sINITIAL_MEMORY=67108864 \
  -sMAXIMUM_MEMORY=1073741824 \
  -sSTACK_SIZE=8388608 \
  -sNO_DISABLE_EXCEPTION_CATCHING \
  "${OBJS[@]}" \
  -o "$OUT_DIR/dust3d_wasm.js"

ls -lh "$OUT_DIR/dust3d_wasm.js" "$OUT_DIR/dust3d_wasm.wasm"
echo "Done!"
