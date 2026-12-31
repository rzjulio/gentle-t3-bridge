import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";

const binary = process.env.GENTLE_T3_BRIDGE_BIN;
assert.ok(binary, "Set GENTLE_T3_BRIDGE_BIN to the built resolver");
const manage = new URL("../distribution/manage.mjs", import.meta.url);
const bundle = new URL("../", import.meta.url).pathname;

function fixture(t) {
  const scratch = mkdtempSync(join(tmpdir(), "gt3-install-test-"));
  t.after(() => rmSync(scratch, { recursive: true, force: true }));
  const root = join(scratch, "bridge");
  const t3 = join(scratch, "t3");
  const settings = join(t3, "userdata/settings.json");
  mkdirSync(join(t3, "userdata"), { recursive: true });
  const baseline = { unrelated: { value: true }, providerInstances: {
    antigravity: { driver: "antigravity", enabled: true, config: { example: "keep" } },
    codex: { driver: "codex", enabled: true },
  } };
  writeFileSync(settings, JSON.stringify(baseline));
  writeFileSync(join(t3, "userdata/server-owner.sqlite"), "");
  const discovery = join(scratch, "discovery.json");
  mkdirSync(join(scratch, "agent"));
  writeFileSync(join(scratch, "pi.js"), "");
  writeFileSync(discovery, JSON.stringify({
    node: process.execPath, pi: join(scratch, "pi.js"), agent: join(scratch, "agent"),
    gentlePackage: join(scratch, "gentle"), gentleLoaded: true,
    models: ["openai-codex/gpt-6.2-sol", "openai-codex/alternate"],
  }));
  return { root, t3, settings, baseline, discovery };
}

const invoke = (f, ...args) => spawnSync(process.execPath, [
  manage.pathname, "--root", f.root, "--t3-home", f.t3, ...args,
], { encoding: "utf8" });

const install = (f, ...flags) => invoke(f, "install", "--bundle", bundle, "--binary", binary, "--discovery", f.discovery, ...flags);

test("installer registers only its new T3 provider and is idempotent", t => {
  const f = fixture(t);
  const dry = install(f, "--dry-run");
  assert.equal(dry.status, 0, dry.stderr);
  assert.deepEqual(JSON.parse(readFileSync(f.settings)), f.baseline);
  const first = install(f);
  assert.equal(first.status, 0, first.stderr);
  const installed = JSON.parse(readFileSync(f.settings));
  const { "gentle-shell": own, ...other } = installed.providerInstances;
  assert.deepEqual(other, f.baseline.providerInstances);
  assert.deepEqual(installed.unrelated, f.baseline.unrelated);
  assert.equal(own.driver, "pi");
  assert.equal(own.enabled, true);
  assert.match(own.config.binaryPath, /launch-pi$/);
  assert.match(own.config.launchArgs, /--extension/);
  assert.deepEqual(own.config.customModels, ["openai-codex/gpt-6.2-sol"]);
  const settingsBefore = readFileSync(f.settings, "utf8");
  const again = install(f);
  assert.equal(again.status, 0, again.stderr);
  assert.equal(readFileSync(f.settings, "utf8"), settingsBefore);
  assert.notEqual(install(f, "--parent-model", "openai-codex/alternate").status, 0);
  assert.equal(readFileSync(f.settings, "utf8"), settingsBefore);
});

test("operator can change and validate model routes without editing T3 settings", t => {
  const f = fixture(t);
  const setup = install(f);
  assert.equal(setup.status, 0, setup.stderr);
  const settingsBefore = readFileSync(f.settings, "utf8");
  const set = invoke(f, "models", "set", "custom", "map", "antigravity", "antigravity", "gemini-4-neon", "thought_level=str:low");
  assert.equal(set.status, 0, set.stderr);
  assert.equal(invoke(f, "models", "use", "custom").status, 0);
  const result = invoke(f, "models", "check", "map");
  assert.equal(result.stdout, "antigravity\tgemini-4-neon\tantigravity\tthought_level=str:low\n");
  const routes = join(f.root, "routes.tsv");
  const before = readFileSync(routes, "utf8");
  const invalid = invoke(f, "models", "set", "custom", "map", "antigravity", "antigravity", "gemini-4-neon", "bad=bool:nope");
  assert.notEqual(invalid.status, 0);
  assert.equal(readFileSync(routes, "utf8"), before);
  assert.notEqual(invoke(f, "models", "remove", "custom", "map").status, 0);
  assert.equal(readFileSync(f.settings, "utf8"), settingsBefore);
});

test("installer refuses an unmanaged provider collision without changing settings", t => {
  const f = fixture(t);
  const existing = f.baseline;
  existing.providerInstances["gentle-shell"] = { driver: "pi", enabled: false };
  const before = JSON.stringify(existing);
  writeFileSync(f.settings, before);
  const collision = install(f);
  assert.notEqual(collision.status, 0);
  assert.match(collision.stderr, /already exists/);
  assert.equal(readFileSync(f.settings, "utf8"), before);
});

test("missing Codex model or disabled Antigravity are non-mutating prerequisite failures", t => {
  const f = fixture(t);
  assert.notEqual(install(f, "--parent-model", "openai-codex/absent").status, 0);
  const disabled = f.baseline;
  disabled.providerInstances.antigravity.enabled = false;
  const before = JSON.stringify(disabled);
  writeFileSync(f.settings, before);
  assert.match(install(f).stderr, /Enable the Antigravity/);
  assert.equal(readFileSync(f.settings, "utf8"), before);
});

test("generated launcher preserves quoted paths and works without Rust or Node on PATH", t => {
  const f = fixture(t);
  f.root = join(dirname(f.root), "installer's path with spaces");
  const discovery = JSON.parse(readFileSync(f.discovery));
  const launch = join(dirname(f.root), "launch.json");
  discovery.gentleLoaded = false;
  mkdirSync(discovery.gentlePackage);
  writeFileSync(f.discovery, JSON.stringify(discovery));
  writeFileSync(discovery.pi, `require("node:fs").writeFileSync(${JSON.stringify(launch)}, JSON.stringify({
    args: process.argv.slice(2), home: process.env.PI_CODING_AGENT_DIR,
    profile: process.env.GENTLE_T3_PROFILE, binary: process.env.GENTLE_T3_BRIDGE_BIN,
  }));`);
  const result = install(f);
  assert.equal(result.status, 0, result.stderr);
  const provider = JSON.parse(readFileSync(f.settings)).providerInstances["gentle-shell"];
  const args = [...provider.config.launchArgs.matchAll(/"(?:\\.|[^"\\])*"/g)].map(m => JSON.parse(m[0]));
  assert.ok(args.includes(discovery.gentlePackage));
  const env = { HOME: dirname(f.root), PATH: "/usr/bin:/bin" };
  const started = spawnSync(provider.config.binaryPath, [...args, "--mode", "rpc"], { env, encoding: "utf8" });
  assert.equal(started.status, 0, started.stderr);
  assert.deepEqual(JSON.parse(readFileSync(launch)), {
    args: [...args, "--mode", "rpc"], home: discovery.agent, profile: "research",
    binary: join(f.root, "bin/gentle-t3-bridge"),
  });
  const check = spawnSync(join(f.root, "bin/gentle-t3"), ["models", "check", "explore"], { env, encoding: "utf8" });
  assert.equal(check.status, 0, check.stderr);
  assert.equal(check.stdout, "antigravity\tgemini-helium\tantigravity\n");
});

test("malformed T3 settings are left byte-for-byte intact", t => {
  const f = fixture(t);
  const broken = "{ malformed";
  writeFileSync(f.settings, broken);
  const rejected = install(f);
  assert.equal(rejected.status, 1);
  assert.match(rejected.stderr, /Invalid T3 settings JSON/);
  assert.equal(readFileSync(f.settings, "utf8"), broken);
  assert.equal(existsSync(f.root), false);
});

test("a running T3 server makes registration fail without touching its settings", t => {
  const f = fixture(t);
  const before = readFileSync(f.settings, "utf8");
  writeFileSync(join(f.t3, "userdata/server-runtime.json"), JSON.stringify({ version: 1, pid: process.pid }));
  assert.equal(install(f, "--dry-run").status, 0);
  const result = install(f);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Quit T3 Code or stop its server/);
  assert.equal(readFileSync(f.settings, "utf8"), before);
  assert.equal(existsSync(f.root), false);
});

test("T3 cannot start in the middle of registration while the server ownership lock is held", t => {
  const f = fixture(t);
  const lock = new DatabaseSync(join(f.t3, "userdata/server-owner.sqlite"));
  t.after(() => lock.close());
  lock.exec("BEGIN EXCLUSIVE");
  const before = readFileSync(f.settings, "utf8");
  const rejected = install(f);
  assert.equal(rejected.status, 1);
  assert.match(rejected.stderr, /owns this data directory|could not be locked/);
  assert.equal(readFileSync(f.settings, "utf8"), before);
  assert.equal(existsSync(f.root), false);
});

test("the shell parser does not consume dry-run or another option as a value", t => {
  const f = fixture(t);
  const before = readFileSync(f.settings, "utf8");
  for (const flag of ["--root", "--t3-home", "--parent-model"]) {
    const outcome = spawnSync("/bin/sh", [join(bundle, "distribution/install.sh"), flag, "--dry-run"], {
      cwd: dirname(f.root), encoding: "utf8",
    });
    assert.equal(outcome.status, 2, outcome.stdout);
    assert.match(outcome.stderr, new RegExp("Missing value for " + flag));
    assert.equal(readFileSync(f.settings, "utf8"), before);
    assert.equal(existsSync(f.root), false);
  }
});

test("an alternate parent survives a bare reinstall and explicit drift is refused", t => {
  const f = fixture(t);
  const alternate = "openai-codex/alternate";
  const first = install(f, "--parent-model", alternate);
  assert.equal(first.status, 0, first.stderr);

  const discovery = JSON.parse(readFileSync(f.discovery));
  writeFileSync(f.discovery, JSON.stringify({ ...discovery, models: [alternate] }));
  const bare = install(f);
  assert.equal(bare.status, 0, bare.stderr);

  const data = JSON.parse(readFileSync(f.settings));
  const own = data.providerInstances["gentle-shell"];
  own.config.launchArgs = own.config.launchArgs.replace('"alternate"', '"changed"');
  own.config.customModels = ["openai-codex/changed"];
  const before = JSON.stringify(data);
  writeFileSync(f.settings, before);
  const drift = install(f, "--parent-model", alternate);
  assert.equal(drift.status, 1);
  assert.match(drift.stderr, /different parent model/);
  assert.equal(readFileSync(f.settings, "utf8"), before);
});

test("duplicate shell destinations and missing Antigravity are rejected", t => {
  const f = fixture(t);
  const shell = spawnSync("/bin/sh", [join(bundle, "distribution/install.sh"), "--t3-home", f.t3,
    "--t3-home", f.root], { encoding: "utf8" });
  assert.equal(shell.status, 2);
  assert.match(shell.stderr, /Duplicate option/);

  delete f.baseline.providerInstances.antigravity;
  const before = JSON.stringify(f.baseline);
  writeFileSync(f.settings, before);
  const result = install(f);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Enable the Antigravity/);
  assert.equal(readFileSync(f.settings, "utf8"), before);
  assert.equal(existsSync(f.root), false);
});

test("models rejects another T3 home without changing the active profile or routes", t => {
  const f = fixture(t);
  assert.equal(install(f).status, 0);
  const paths = ["profile", "routes.tsv"].map(name => join(f.root, name));
  const before = paths.map(path => readFileSync(path, "utf8"));
  const result = spawnSync(process.execPath, [
    manage.pathname, "--root", f.root, "--t3-home", f.root, "models", "set",
    "research", "explore", "antigravity", "antigravity", "another",
  ], { encoding: "utf8" });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /different T3 home/);
  assert.deepEqual(paths.map(path => readFileSync(path, "utf8")), before);
});

test("installer recovers an intact staged install without touching other settings", t => {
  const f = fixture(t);
  assert.equal(install(f).status, 0);
  assert.equal(invoke(f, "models", "set", "research", "explore", "antigravity", "antigravity", "custom").status, 0);
  const before = readFileSync(join(f.root, "routes.tsv"), "utf8");
  writeFileSync(f.settings, JSON.stringify(f.baseline));
  const recovered = install(f);
  assert.equal(recovered.status, 0, recovered.stderr);
  assert.match(recovered.stdout, /Recovered installation/);
  assert.equal(readFileSync(join(f.root, "routes.tsv"), "utf8"), before);
  const settings = JSON.parse(readFileSync(f.settings));
  delete settings.providerInstances["gentle-shell"];
  assert.deepEqual(settings, f.baseline);
});

test("an abruptly terminated model editor does not leave its lock held", t => {
  const f = fixture(t);
  assert.equal(install(f).status, 0);
  const path = join(f.root, "models-lock.sqlite");
  const deadEditor = spawnSync(process.execPath, ["-e", `
    const db = new (require("node:sqlite").DatabaseSync)(process.argv[1]);
    db.exec("BEGIN EXCLUSIVE"); process.kill(process.pid, "SIGKILL");
  `, path]);
  assert.equal(deadEditor.signal, "SIGKILL");
  assert.equal(invoke(f, "models", "set", "research", "explore", "antigravity", "antigravity", "other").status, 0);
});

test("symlink then parent traversal targets the T3 home chosen by the filesystem", t => {
  const f = fixture(t);
  const parent = dirname(f.root);
  const inside = join(f.t3, "inside");
  mkdirSync(inside);
  mkdirSync(join(parent, "userdata"));
  const decoy = join(parent, "userdata/settings.json");
  writeFileSync(decoy, JSON.stringify(f.baseline));
  writeFileSync(join(parent, "userdata/server-owner.sqlite"), "");
  symlinkSync(inside, join(parent, "alias"), "dir");
  const result = spawnSync(process.execPath, [
    manage.pathname, "--root", f.root, "--t3-home", parent + "/alias/..", "install",
    "--bundle", bundle, "--binary", binary, "--discovery", f.discovery,
  ], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  assert.ok(JSON.parse(readFileSync(f.settings)).providerInstances["gentle-shell"]);
  assert.deepEqual(JSON.parse(readFileSync(decoy)), f.baseline);
});

test("competing recovery cannot remove a published managed directory", async t => {
  const f = fixture(t);
  assert.equal(install(f).status, 0);
  writeFileSync(f.settings, JSON.stringify(f.baseline));
  const lock = new DatabaseSync(join(f.t3, "userdata/server-owner.sqlite"));
  lock.exec("BEGIN EXCLUSIVE");
  try {
    assert.equal(install(f).status, 1);
    assert.ok(existsSync(join(f.root, "bin/launch-pi")));
    assert.deepEqual(JSON.parse(readFileSync(f.settings)), f.baseline);
  } finally { lock.close(); }
  const start = () => new Promise(resolve => {
    const child = spawn(process.execPath, [
      manage.pathname, "--root", f.root, "--t3-home", f.t3, "install",
      "--bundle", bundle, "--binary", binary, "--discovery", f.discovery,
    ], { stdio: "ignore" });
    child.on("close", resolve);
  });
  const exits = await Promise.all([start(), start()]);
  assert.ok(exits.includes(0), JSON.stringify(exits));
  const registered = JSON.parse(readFileSync(f.settings)).providerInstances["gentle-shell"];
  assert.ok(existsSync(registered.config.binaryPath));
});

test("recovery refuses missing or invalid mutable route configuration", t => {
  const f = fixture(t);
  assert.equal(install(f).status, 0);
  const before = JSON.stringify(f.baseline);
  writeFileSync(f.settings, before);
  const routes = join(f.root, "routes.tsv");
  rmSync(routes);
  assert.notEqual(install(f).status, 0);
  assert.equal(readFileSync(f.settings, "utf8"), before);
  writeFileSync(routes, "gentle-t3-routes/v1\nresearch\texplore\tantigravity");
  assert.notEqual(install(f).status, 0);
  assert.equal(readFileSync(f.settings, "utf8"), before);
  assert.ok(existsSync(join(f.root, "bin/launch-pi")));
});

test("fresh publication and recovery overlap while the first installer owns T3", async t => {
  const f = fixture(t);
  const published = join(dirname(f.root), "published");
  const release = join(dirname(f.root), "release");
  const hook = join(dirname(f.root), "pause-after-rename.cjs");
  writeFileSync(hook, `
    const fs = require("node:fs");
    const { syncBuiltinESMExports } = require("node:module");
    const rename = fs.renameSync;
    const gate = new Int32Array(new SharedArrayBuffer(4));
    fs.renameSync = (from, to) => {
      rename(from, to);
      if (to !== ${JSON.stringify(f.root)}) return;
      fs.writeFileSync(${JSON.stringify(published)}, "ready");
      const deadline = Date.now() + 8000;
      while (!fs.existsSync(${JSON.stringify(release)})) {
        if (Date.now() >= deadline) throw new Error("Publication handoff timed out");
        Atomics.wait(gate, 0, 0, 20);
      }
    };
    syncBuiltinESMExports();
  `);
  const first = spawn(process.execPath, [
    "--require", hook, manage.pathname, "--root", f.root, "--t3-home", f.t3, "install",
    "--bundle", bundle, "--binary", binary, "--discovery", f.discovery,
  ], { stdio: "ignore" });
  const settled = new Promise(resolve => first.on("close", resolve));
  try {
    const deadline = Date.now() + 5000;
    while (!existsSync(published) && first.exitCode === null && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    assert.ok(existsSync(published), "first installer must reach the publication seam");
    assert.ok(existsSync(join(f.root, "bin/launch-pi")));
    const other = install(f);
    assert.equal(other.status, 1, other.stdout);
    assert.match(other.stderr, /owns this data directory|could not be locked/);
    assert.deepEqual(JSON.parse(readFileSync(f.settings)), f.baseline);
  } finally {
    writeFileSync(release, "continue");
    await settled;
  }
  assert.equal(await settled, 0);
  const provider = JSON.parse(readFileSync(f.settings)).providerInstances["gentle-shell"];
  assert.ok(existsSync(provider.config.binaryPath));
});

test("the model TUI requires a terminal and never makes a noninteractive edit", t => {
  const f = fixture(t);
  assert.equal(install(f).status, 0);
  const before = readFileSync(join(f.root, "routes.tsv"), "utf8");
  const tui = invoke(f, "models", "tui");
  assert.equal(tui.status, 1);
  assert.match(tui.stderr, /interactive terminal/);
  assert.equal(readFileSync(join(f.root, "routes.tsv"), "utf8"), before);
});

test("the terminal menu changes a preset route without editing files", t => {
  const f = fixture(t);
  assert.equal(install(f).status, 0);
  const driver = String.raw`
import os, pty, select, sys, time
pid, fd = pty.fork()
if pid == 0:
    os.execv(sys.argv[1], sys.argv[1:])
def wait_for(text):
    data = b""
    until = time.monotonic() + 5
    while text.encode() not in data:
        remaining = until - time.monotonic()
        if remaining <= 0 or not select.select([fd], [], [], remaining)[0]:
            raise RuntimeError(repr(data))
        data += os.read(fd, 65536)
try:
    for text, key in [
        ("Edit a profile", b"\r"), ("Choose a profile", b"\r"),
        ("Routes in research", b"\r"), ("Model for explore", b"\x1b[B\r"),
        ("Typed options", b"\n"), ("Route saved. Start a new Pi session.", b"\x1b[A\r"),
    ]:
        wait_for(text)
        os.write(fd, key)
    until = time.monotonic() + 4
    remaining = b""
    while time.monotonic() < until:
        done, status = os.waitpid(pid, os.WNOHANG)
        if done:
            sys.exit(os.waitstatus_to_exitcode(status))
        if select.select([fd], [], [], .05)[0]:
            try:
                remaining += os.read(fd, 65536)
            except OSError:
                time.sleep(.05)
    os.kill(pid, 9)
    os.waitpid(pid, 0)
    raise RuntimeError("TUI did not exit after selecting Exit: " + repr(remaining))
finally:
    os.close(fd)
`;
  const editor = spawnSync("python3", ["-c", driver, join(f.root, "bin/gentle-t3"), "models", "tui"],
    { encoding: "utf8", timeout: 35000 });
  assert.equal(editor.status, 0, editor.stderr);
  assert.equal(invoke(f, "models", "check", "explore").stdout, "antigravity\tgemini-4-neon\tantigravity\n");
});
