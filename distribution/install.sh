#!/bin/sh
set -eu
usage() {
  echo "Usage: ./install.sh [--dry-run] [--confirm-modes] [--theme|--no-theme] [--root DIRECTORY] [--t3-home DIRECTORY] [--parent-model openai-codex/MODEL]"
}
root="$HOME/.local/share/gentle-t3"
t3_home="${T3CODE_HOME:-$HOME/.t3}"
parent=
dry=
confirm_modes=
theme=
seen=" "
while [ "$#" -gt 0 ]; do
  case "$seen" in *" $1 "*) echo "Duplicate option: $1." >&2; exit 2 ;; esac
  seen="$seen$1 "
  case "$1" in
    --help|-h) usage; exit 0 ;;
    --dry-run) dry=--dry-run; shift ;;
    --confirm-modes) confirm_modes=--confirm-modes; shift ;;
    --theme|--no-theme)
      if [ -n "$theme" ]; then echo "Choose either --theme or --no-theme, not both." >&2; exit 2; fi
      theme=$1; shift ;;
    --root|--t3-home|--parent-model)
      if [ "$#" -lt 2 ]; then usage >&2; exit 2; fi
      case "$2" in ""|-*) echo "Missing value for $1." >&2; exit 2 ;; esac
      case "$1" in
        --root) root=$2 ;;
        --t3-home) t3_home=$2 ;;
        --parent-model) parent=$2 ;;
      esac
      shift 2 ;;
    *) usage >&2; exit 2 ;;
  esac
done
# An opted installer is not an interactive Pi host, even when invoked from one.
if [ -n "$confirm_modes" ]; then unset GENTLE_SHELL_INTERACTIVE_HOST; fi
# A background job can have terminal descriptors but be stopped by a read.
if [ -z "$theme" ] && [ -z "$dry" ] && [ -t 0 ] && [ -t 1 ] &&
  groups=$(/bin/ps -o pgid= -o tpgid= -p "$$" 2>/dev/null) &&
  printf '%s\n' "$groups" | /usr/bin/awk 'NR == 1 && NF == 2 && $1 > 0 && $1 == $2 { fg = 1 } END { exit !(NR == 1 && fg) }' && {
  printf '%s' 'Install the bundled Working Clear T3 theme? [y/N] ' >&3
  answer=
  IFS= read -r answer <&3 || true
} 2>/dev/null 3<>/dev/tty; then
  case "$answer" in [yY]|[yY][eE][sS]) theme=--theme ;; *) theme=--no-theme ;; esac
fi
# Freeze caller-relative destinations before entering the probe workspace.
invoked_from=$(pwd -P)
case "$root" in /*) ;; *) root="$invoked_from/$root" ;; esac
case "$t3_home" in /*) ;; *) t3_home="$invoked_from/$t3_home" ;; esac

if [ "$(uname -s)" != Darwin ] || [ "$(uname -m)" != arm64 ]; then
  echo "This bundle supports macOS on Apple Silicon only." >&2
  exit 1
fi

bundle=$(cd "$(dirname "$0")" && pwd)
gentle=$(command -v gentle-shell || :)
if [ -z "$gentle" ] && [ -x "$HOME/.local/bin/gentle-shell" ]; then gentle="$HOME/.local/bin/gentle-shell"; fi
if [ -z "$gentle" ] || [ ! -x "$gentle" ]; then echo "Install Gentle Shell first." >&2; exit 1; fi
if [ ! -f "$t3_home/userdata/settings.json" ]; then
  echo "Open T3 Code and configure Antigravity first; T3 settings were not found." >&2
  exit 1
fi
if [ ! -x "$bundle/bin/gentle-t3-bridge" ]; then
  echo "The prebuilt bridge is missing. Extract the complete release archive." >&2
  exit 1
fi

umask 077
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
mkdir -p "$scratch/workspace" "$scratch/shell" "$scratch/pi"
cp "$bundle/probe.ts" "$scratch/shell/probe.ts"
cp "$bundle/probe.ts" "$scratch/pi/probe.ts"

cd "$scratch/workspace"
if ! GENTLE_SHELL_NO_AUTO_SETUP=1 PI_OFFLINE=1 "$gentle" auth check --provider openai-codex --no-refresh \
  </dev/null > "$scratch/auth-check" 2> "$scratch/auth-error"; then
  echo "Codex is not ready in Gentle Shell. Sign in or refresh your existing login and run this installer again." >&2
  exit 1
fi
if ! printf '%s\n' '{"id":"discover","type":"get_state"}' | \
  GENTLE_SHELL_NO_AUTO_SETUP=1 PI_OFFLINE=1 "$gentle" --mode rpc --offline --no-session \
    --no-context-files --no-skills --no-mcp --extension "$scratch/shell/probe.ts" \
    > "$scratch/rpc-output" 2> "$scratch/rpc-error"; then
  echo "Could not start the installed Gentle Shell in offline RPC mode." >&2
  exit 1
fi
if [ ! -s "$scratch/shell/node-path" ] || [ ! -s "$scratch/shell/discovery.json" ]; then
  echo "Could not discover the existing Gentle Shell runtime." >&2
  exit 1
fi
IFS= read -r node < "$scratch/shell/node-path"
case "$node" in /*) ;; *) echo "Expected an absolute bundled Node path." >&2; exit 1 ;; esac
test -x "$node"
"$node" "$bundle/manage.mjs" discover "$scratch"
set -- --root "$root" --t3-home "$t3_home" install --bundle "$bundle" \
  --binary "$bundle/bin/gentle-t3-bridge" --discovery "$scratch/ready.json"
if [ -n "$parent" ]; then set -- "$@" --parent-model "$parent"; fi
if [ -n "$dry" ]; then set -- "$@" "$dry"; fi
if [ -n "$confirm_modes" ]; then set -- "$@" "$confirm_modes"; fi
if [ -n "$theme" ]; then set -- "$@" "$theme"; fi
"$node" "$bundle/manage.mjs" "$@"
