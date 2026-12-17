#!/usr/bin/env bash
# Builds Trivet's rule for the Lab page and copies it to public/lab/trivet-rule.wasm.
# The wasm is committed; CI rebuilds it and fails if the bytes differ, so the page always runs the
# rule in contracts/trivet/src/aggregate.rs as it stands.
# Usage: contracts/lab/build.sh   (from anywhere; uses the toolchain pinned in contracts/)
set -euo pipefail
cd "$(dirname "$0")"
# Panic locations embed source paths; remap the toolchain and checkout paths so the bytes depend on
# neither the machine nor the user.
SYSROOT=$(rustc --print sysroot)
CONTRACTS=$(cd .. && pwd)
RUSTFLAGS="--remap-path-prefix=$SYSROOT=/rust --remap-path-prefix=$CONTRACTS=/contracts" \
  cargo build --release --target wasm32v1-none --quiet
mkdir -p ../../public/lab
cp ../target/lab/wasm32v1-none/release/trivet_lab.wasm ../../public/lab/trivet-rule.wasm
shasum -a 256 ../../public/lab/trivet-rule.wasm
