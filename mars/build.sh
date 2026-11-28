#!/usr/bin/env bash
set -euo pipefail

export EM_CACHE="${EM_CACHE:-/tmp/emcache}"
emcc wasm/mars.c \
  -O3 \
  -s STANDALONE_WASM=1 \
  -s SUPPORT_LONGJMP=0 \
  -s INITIAL_MEMORY=2097152 \
  -s ALLOW_MEMORY_GROWTH=0 \
  -nostdlib \
  -Wl,--no-entry \
  -Wl,--export-dynamic \
  -o mars.wasm

ls -lh mars.wasm
