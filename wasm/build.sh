#!/usr/bin/env bash
set -euo pipefail

ARGYLL_DIR="${ARGYLL_DIR:-/home/antigravity/travons/Argyll}"
OUT_DIR="$(cd "$(dirname "$0")/.." && pwd)/public/wasm"
WASM_SRC_DIR="$(cd "$(dirname "$0")" && pwd)"

mkdir -p "$OUT_DIR"

echo "Building ArgyllCMS v3.5.0 WebAssembly full display-instrument bundle..."

SRCS=(
  "$WASM_SRC_DIR/icoms_web.c"
  "$WASM_SRC_DIR/argyll_web_api.c"
  "$ARGYLL_DIR/numlib/numsup.c"
  "$ARGYLL_DIR/numlib/dhsx.c"
  "$ARGYLL_DIR/numlib/ludecomp.c"
  "$ARGYLL_DIR/numlib/svd.c"
  "$ARGYLL_DIR/numlib/powell.c"
  "$ARGYLL_DIR/numlib/zbrent.c"
  "$ARGYLL_DIR/numlib/rand.c"
  "$ARGYLL_DIR/numlib/sobol.c"
  "$ARGYLL_DIR/numlib/dnsq.c"
  "$ARGYLL_DIR/numlib/roots.c"
  "$ARGYLL_DIR/numlib/varmet.c"
  "$ARGYLL_DIR/numlib/aatree.c"
  "$ARGYLL_DIR/cgats/pars.c"
  "$ARGYLL_DIR/cgats/parsstd.c"
  "$ARGYLL_DIR/cgats/cgats.c"
  "$ARGYLL_DIR/cgats/cgatsstd.c"
  "$ARGYLL_DIR/icc/icc.c"
  "$ARGYLL_DIR/icc/iccstd.c"
  "$ARGYLL_DIR/rspl/rspl1.c"
  "$ARGYLL_DIR/xicc/xspect.c"
  "$ARGYLL_DIR/xicc/ccss.c"
  "$ARGYLL_DIR/xicc/ccmx.c"
  "$ARGYLL_DIR/spectro/insttypes.c"
  "$ARGYLL_DIR/spectro/disptechs.c"
  "$ARGYLL_DIR/spectro/rspec.c"
  "$ARGYLL_DIR/spectro/xrga.c"
  "$ARGYLL_DIR/spectro/base64.c"
  # WebHID drivers
  "$ARGYLL_DIR/spectro/i1d3.c"
  "$ARGYLL_DIR/spectro/huey.c"
  "$ARGYLL_DIR/spectro/colorhug.c"
  # WebUSB drivers
  "$ARGYLL_DIR/spectro/i1pro3.c"
  "$ARGYLL_DIR/spectro/i1pro3_imp.c"
  "$ARGYLL_DIR/spectro/i1pro.c"
  "$ARGYLL_DIR/spectro/i1pro_imp.c"
  "$ARGYLL_DIR/spectro/munki.c"
  "$ARGYLL_DIR/spectro/munki_imp.c"
  "$ARGYLL_DIR/spectro/spydX.c"
  "$ARGYLL_DIR/spectro/spydX2.c"
  "$ARGYLL_DIR/spectro/spyd2.c"
  "$ARGYLL_DIR/spectro/i1disp.c"
  "$ARGYLL_DIR/spectro/dtp92.c"
  "$ARGYLL_DIR/spectro/ex1.c"
  "$ARGYLL_DIR/spectro/hcfr.c"
  # Web Serial drivers
  "$ARGYLL_DIR/spectro/specbos.c"
  "$ARGYLL_DIR/spectro/kleink10.c"
  "$ARGYLL_DIR/spectro/ss.c"
  "$ARGYLL_DIR/spectro/ss_imp.c"
)

emcc "${SRCS[@]}" \
  -O2 \
  -DUNIX -DENABLE_USB -DENABLE_SERIAL -DENABLE_FAST_SERIAL \
  -I"$ARGYLL_DIR/h" \
  -I"$ARGYLL_DIR/numlib" \
  -I"$ARGYLL_DIR/icc" \
  -I"$ARGYLL_DIR/cgats" \
  -I"$ARGYLL_DIR/rspl" \
  -I"$ARGYLL_DIR/xicc" \
  -I"$ARGYLL_DIR/plot" \
  -I"$ARGYLL_DIR/spectro" \
  -Wno-implicit-function-declaration \
  -Wno-deprecated-non-prototype \
  -Wno-incompatible-pointer-types \
  -Wno-pointer-sign \
  -Wno-unused-value \
  -s MODULARIZE=1 \
  -s EXPORT_NAME="createArgyllModule" \
  -s EXPORTED_RUNTIME_METHODS='["ccall","cwrap","UTF8ToString","HEAPU8"]' \
  -s ASYNCIFY=1 \
  -s ASYNCIFY_STACK_SIZE=131072 \
  -s ALLOW_MEMORY_GROWTH=1 \
  -s INITIAL_MEMORY=33554432 \
  -s ENVIRONMENT='web' \
  -o "$OUT_DIR/argyll-driver.js"

ls -lh "$OUT_DIR/argyll-driver.js" "$OUT_DIR/argyll-driver.wasm"
echo "Full WASM build succeeded!"
