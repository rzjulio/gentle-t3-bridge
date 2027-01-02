#!/bin/sh
# Build-side only: the resulting bundle needs no Rust toolchain on the destination.
set -eu
repo=$(cd "$(dirname "$0")/.." && pwd)
cd "$repo"
if [ "$(uname -s)" != Darwin ] || [ "$(uname -m)" != arm64 ]; then
  echo "Build this bundle with a native macOS Apple Silicon toolchain." >&2
  exit 1
fi
out=${1:-"$repo/dist"}
mkdir -p "$out"
out=$(cd "$out" && pwd)
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
version=$(sed -n 's/^version = "\([^"]*\)"$/\1/p' Cargo.toml | head -n 1)
case "$version" in ""|*[!a-zA-Z0-9.-]*) echo "Invalid Cargo package version." >&2; exit 1 ;; esac
name="gentle-t3-bridge-$version-macos-arm64"
stage="$scratch/$name"
mkdir -p "$stage/bin" "$stage/extension/src" "$stage/themes"
CARGO_TARGET_DIR="$scratch/target" cargo build --release --locked --offline
install -m 755 "$scratch/target/release/gentle-t3-bridge" "$stage/bin/gentle-t3-bridge"
install -m 755 distribution/install.sh "$stage/install.sh"
cp distribution/manage.mjs distribution/macos-mode-host.mjs distribution/probe.ts README.md "$stage/"
cp docs/MACOS-MODES.md "$stage/"
cp package.json "$stage/extension/"
cp src/index.ts src/receipts.ts "$stage/extension/src/"
cp themes/working-clear.json "$stage/themes/"
tar -czf "$out/$name.tar.gz" -C "$scratch" "$name"
(cd "$out" && shasum -a 256 "$name.tar.gz" > "$name.tar.gz.sha256")
printf '%s\n' "$out/$name.tar.gz"
