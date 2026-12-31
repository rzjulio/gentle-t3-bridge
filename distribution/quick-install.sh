#!/bin/sh
set -eu
version='@VERSION@'
case "$version" in ''|*[!0-9A-Za-z.-]*) echo 'Download the generated installer script from GitHub Releases.' >&2; exit 1 ;; esac
if [ "$(uname -s)" != Darwin ] || [ "$(uname -m)" != arm64 ]; then
  echo 'This installer requires macOS on Apple Silicon.' >&2
  exit 1
fi
name="gentle-t3-bridge-$version-macos-arm64"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
base64 -D > "$work/$name.tar.gz" <<'BRIDGE_ARCHIVE'
@PAYLOAD@
BRIDGE_ARCHIVE
expected='@SHA256@'
actual=$(shasum -a 256 "$work/$name.tar.gz")
if [ "$expected" != "${actual%% *}" ]; then
  echo 'Installer checksum mismatch. Nothing was installed.' >&2
  exit 1
fi
tar -xzf "$work/$name.tar.gz" -C "$work"
sh "$work/$name/install.sh" "$@"
