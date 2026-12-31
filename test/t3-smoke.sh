#!/bin/sh
set -eu
: "${T3_BIN:?Set T3_BIN to the installed T3 Code CLI}"
: "${PI_BIN:?Set PI_BIN to the installed Pi executable}"
: "${GENTLE_PACKAGE_DIR:?Set GENTLE_PACKAGE_DIR to the installed gentle-pi package directory}"
bundle=${GENTLE_T3_DISTRIBUTION_BUNDLE:-}
if [ -z "$bundle" ]; then
  : "${GENTLE_T3_BRIDGE_BIN:?Set GENTLE_T3_BRIDGE_BIN to the absolute path to the Rust executable}"
fi

case "$(uname -s)" in
  Darwin) ;;
  *) echo "The T3 smoke test currently requires macOS." >&2; exit 1 ;;
esac

repo=$(cd "$(dirname "$0")/.." && pwd)
package=${GENTLE_T3_PACKAGE_DIR:-$repo}
node_dir=$(dirname "$(command -v node)")
pi_dir=$(dirname "$PI_BIN")
root=$(mktemp -d)
pid=
cleanup() {
  if [ -n "$pid" ]; then kill "$pid" 2>/dev/null || :; wait "$pid" 2>/dev/null || :; fi
  rm -rf "$root"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
mkdir -p "$root/home" "$root/tmp" "$root/workspace/.pi/agents" "$root/agent/extensions"
if [ -z "$bundle" ]; then
  provider=pi
  model=offline-probe/scripted
  cp "$repo/test/fixtures/model.ts" "$root/agent/extensions/model.ts"
else
  provider=gentle-shell
  model=openai-codex/gpt-6.2-sol-fixture
  sed 's/"offline-probe"/"openai-codex"/g; s/"scripted"/"gpt-6.2-sol-fixture"/g' \
    "$repo/test/fixtures/model.ts" > "$root/agent/extensions/model.ts"
fi
ln -s "$GENTLE_PACKAGE_DIR/extensions/gentle-agents.ts" "$root/agent/extensions/gentle-agents.ts"
if [ -z "$bundle" ]; then
  ln -s "$package/src/index.ts" "$root/agent/extensions/gentle-t3-bridge.ts"
fi
printf '{"defaultProvider":"%s","defaultModel":"%s"}\n' "${model%%/*}" "${model#*/}" > "$root/agent/settings.json"
cat > "$root/workspace/.pi/agents/probe-local.md" <<'ROLE'
---
name: probe-local
description: Offline smoke role
tools: read
---
Return the fixture nonce.
ROLE
: > "$root/trace"
mkdir -p "$root/t3/userdata"
if [ -z "$bundle" ]; then
  cat > "$root/t3/userdata/settings.json" <<'SETTINGS'
{
  "providerInstances": {
    "pi": {
      "driver": "pi",
      "enabled": true,
      "config": { "customModels": ["offline-probe/scripted"] }
    }
  }
}
SETTINGS
else
  # Simulate only the already-completed sign-in. The launcher and T3 RPC still
  # use real Pi, real Gentle, and the real release installer and generated entry point.
  printf '%s\n' '{"providerInstances":{"antigravity":{"driver":"antigravity","enabled":true}}}' > "$root/t3/userdata/settings.json"
  # The user has already opened and closed T3; simulate just its empty SQLite lock.
  : > "$root/t3/userdata/server-owner.sqlite"
  mkdir -p "$root/fixture-bin"
  cat > "$root/fixture-bin/gentle-shell" <<'SHELL'
#!/bin/sh
if [ "${1:-}" = auth ] && [ "${2:-}" = check ]; then printf '%s\n' ready; exit 0; fi
exec "$FIXTURE_PI" --agent-dir "$FIXTURE_AGENT" "$@"
SHELL
  chmod 700 "$root/fixture-bin/gentle-shell"
  install_archive() (
    cd "$root"
    HOME="$root/home" TMPDIR="$root/tmp" FIXTURE_PI="$PI_BIN" FIXTURE_AGENT="$root/agent" \
      PATH="$root/fixture-bin:$node_dir:/usr/bin:/bin" "$bundle/install.sh" \
        --root installed --t3-home t3 "$@"
  )
  install_archive --parent-model "$model"
  cp "$root/t3/userdata/settings.json" "$root/installed-settings.json"
  install_archive
  cmp "$root/t3/userdata/settings.json" "$root/installed-settings.json"
  "$root/installed/bin/gentle-t3" models set research explore gentle-shell pi "$model"
fi

profile='(version 1)(allow default)
(deny network-outbound (remote ip))(allow network-outbound (remote ip "localhost:*"))
(deny network-bind (local ip))(allow network-bind (local ip "localhost:*"))
(deny network-inbound (local ip))(allow network-inbound (local ip "localhost:*"))'
run() (
  exec env -i HOME="$root/home" TMPDIR="$root/tmp" PATH="$pi_dir:$node_dir:/usr/bin:/bin" \
    T3CODE_HOME="$root/t3" PI_CODING_AGENT_DIR="$root/agent" PROBE_TRACE="$root/trace" \
    GENTLE_T3_BRIDGE_BIN="${GENTLE_T3_BRIDGE_BIN:-}" GENTLE_T3_PROFILE="smoke" \
    GENTLE_T3_ROUTES="$(printf 'gentle-t3-routes/v1\nsmoke\texplore\tpi\tpi\toffline-probe/scripted')" \
    /usr/bin/sandbox-exec -p "$profile" "$T3_BIN" "$@"
)

# The CLI requires a nonzero port. All client commands use the isolated data directory.
port=$(node -e 'const s = require("node:net").createServer(); s.listen(0, "127.0.0.1", () => {console.log(s.address().port);s.close()})')
# Capture stdout/stderr locally; T3 may print a temporary pairing URL on startup.
run serve --host 127.0.0.1 --port "$port" --no-browser "$root/workspace" > "$root/server.log" 2>&1 &
pid=$!
attempt=0
until run project add "$root/workspace" > "$root/project.log" 2>&1; do
  attempt=$((attempt + 1))
  if [ "$attempt" -ge 20 ] || ! kill -0 "$pid" 2>/dev/null; then
    echo "Isolated T3 server did not accept the temporary project." >&2
    exit 1
  fi
  sleep 0.25
done
run --version
echo "Real T3 server accepted the isolated workspace."

script=$(node -e 'console.log("PROBE_B64 " + Buffer.from(process.argv[1]).toString("base64url"))' \
  '[{"name":"subagent_list_agents","args":{}},{"name":"gentle_t3_delegate","args":{"role":"explore","task":"PROBE_CHILD_realt3"}}]')
if run thread start "$root/workspace" "$script" \
  --provider "$provider" --model "$model" --wait --json > "$root/thread.log" 2>&1; then
  node --input-type=module - "$root/thread.log" "$root/trace" <<'NODE'
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const result = JSON.parse(readFileSync(process.argv[2], "utf8"));
const entries = readFileSync(process.argv[3], "utf8").trim().split("\n").filter(Boolean).map(JSON.parse);
const parents = entries.filter(entry => entry.parentPid);
const children = entries.filter(entry => entry.nonce === "PROBE_CHILD_realt3");
try {
  assert.equal(result.status, "completed");
  assert.equal(parents.length, 1);
  assert.deepEqual(parents[0].tools, [
    { name: "subagent_list_agents", isError: false },
    { name: "gentle_t3_delegate", isError: false },
  ]);
  assert.equal(children.length, 1);
  assert.notEqual(children[0].pid, parents[0].parentPid);
  assert.match(result.reply ?? "", /probe-local/);
  assert.match(result.reply ?? "", /PROBE_CHILD_realt3/);
} catch (error) {
  console.error("T3 smoke failed:", error.message);
  console.error("Fixture events:", JSON.stringify(entries));
  console.error("Parent reply:", JSON.stringify(result.reply)?.replace(/https?:[^ "\\]+/g, "[url]").slice(0, 1400));
  process.exitCode = 1;
}
if (!process.exitCode) console.log("Gentle listed its role and one T3 child returned its nonce to the Pi parent.");
NODE
else
  # Keep pairing data and raw runtime logs private. Emit only known diagnostic summaries.
  if grep -Ei 'provider.*(disabled|not enabled)|not configured' "$root/thread.log" >/dev/null; then
    echo "The default Pi provider is not enabled in the isolated T3 server." >&2
  else
    echo "T3 did not complete the isolated Pi thread." >&2
  fi
  exit 1
fi
