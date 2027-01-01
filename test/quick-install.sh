#!/bin/sh
set -eu
repo=$(cd "$(dirname "$0")/.." && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
name=gentle-t3-bridge-0.0.1-macos-arm64
mkdir -p "$work/bin" "$work/$name"
printf '%s\n' '#!/bin/sh' 'printf "%s\n" "$@" > "$TEST_MARKER"' > "$work/$name/install.sh"
tar -czf "$work/$name.tar.gz" -C "$work" "$name"
cat > "$work/bin/uname" <<'SH'
#!/bin/sh
case "$1" in -s) echo Darwin ;; -m) echo arm64 ;; *) exit 10 ;; esac
SH
chmod +x "$work/bin/uname"
TEST_MARKER="$work/marker" PATH="$work/bin:$PATH"
export TEST_MARKER PATH
python3 "$repo/distribution/render-installer.py" "$work/$name.tar.gz" "$work/install.sh"
rm "$work/$name.tar.gz"
sh "$work/install.sh" --dry-run
test "$(cat "$TEST_MARKER")" = --dry-run
rm "$TEST_MARKER"
sh "$work/install.sh" --theme --dry-run
test "$(cat "$TEST_MARKER")" = '--theme
--dry-run'
rm "$TEST_MARKER"
sed "s/^expected=.*/expected='bad-digest'/" "$work/install.sh" > "$work/corrupt.sh"
if sh "$work/corrupt.sh" >"$work/out" 2>&1; then exit 1; fi
grep -qi 'checksum mismatch' "$work/out"
test ! -e "$TEST_MARKER"
printf '%s\n' 'Quick installer ran offline, forwarded flags, and rejected a checksum mismatch.'
