#!/bin/sh
set -eu
repo=$(cd "$(dirname "$0")/.." && pwd)
cd "$repo"
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

export CARGO_TARGET_DIR="$scratch/target" npm_config_cache="$scratch/npm-cache"
install="$scratch/install"
cargo install --path . --root "$install" --locked --offline
cargo install --path . --root "$install" --locked --offline --force
bridge="$install/bin/gentle-t3-bridge"

npm pack --ignore-scripts --offline --pack-destination "$scratch" --json > "$scratch/pack.json"
archive=$(node - "$scratch/pack.json" <<'NODE'
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const [pack] = JSON.parse(readFileSync(process.argv[2], "utf8"));
const files = pack.files.map(entry => entry.path).sort();
assert.deepEqual(files, ["README.md", "package.json", "src/index.ts", "src/main.rs", "src/receipts.ts"]);
console.log(pack.filename);
NODE
)
mkdir -p "$scratch/unpacked"
tar -xzf "$scratch/$archive" -C "$scratch/unpacked"

export GENTLE_T3_BRIDGE_BIN="$bridge" GENTLE_T3_PACKAGE_DIR="$scratch/unpacked/package"
npm test
sh test/t3-smoke.sh
cargo uninstall --root "$install" gentle-t3-bridge
test ! -e "$bridge"
echo "Package smoke passed: offline install, reinstall, packed extension, and removal."
