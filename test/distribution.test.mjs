import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, mkdirSync, readFileSync, readlinkSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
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
  assert.equal(existsSync(join(f.t3, "userdata/themes/working-clear.json")), false);
  const settingsBefore = readFileSync(f.settings, "utf8");
  const again = install(f);
  assert.equal(again.status, 0, again.stderr);
  assert.equal(readFileSync(f.settings, "utf8"), settingsBefore);
  assert.notEqual(install(f, "--parent-model", "openai-codex/alternate").status, 0);
  assert.equal(readFileSync(f.settings, "utf8"), settingsBefore);
});

test("confirm modes is explicit, preserves legacy installs, and owns the helper through uninstall", { skip: process.platform !== "darwin" }, t => {
  const legacy = fixture(t);
  assert.equal(install(legacy).status, 0);
  const bytes = path => readFileSync(path, "utf8");
  const snapshot = f => [f.settings, ...["installation.json", "bin/launch-pi", "profile", "routes.tsv"].map(file => join(f.root, file))].map(bytes);
  const before = snapshot(legacy);
  assert.equal(JSON.parse(before[1]).confirmModes, undefined);
  const helper = "lib/macos-mode-host.mjs";
  assert.equal(existsSync(join(legacy.root, helper)), false);
  const rejected = install(legacy, "--confirm-modes", "--dry-run");
  assert.equal(rejected.status, 1);
  assert.equal(rejected.stdout, "");
  assert.equal(rejected.stderr, "gentle-t3: Mode confirmation requires a fresh installation. This installation was not upgraded.\n");
  assert.deepEqual(snapshot(legacy), before);

  const f = fixture(t);
  f.root = join(dirname(f.root), "guard's path with spaces");
  const pristine = bytes(f.settings);
  const dry = install(f, "--dry-run", "--confirm-modes");
  assert.equal(dry.status, 0, dry.stderr);
  assert.equal(dry.stderr, "");
  assert.match(dry.stdout, /with macOS mode confirmation/);
  assert.equal(existsSync(f.root), false);
  assert.equal(bytes(f.settings), pristine);
  const installed = install(f, "--confirm-modes");
  assert.equal(installed.status, 0, installed.stderr);
  assert.match(installed.stdout, /macOS mode confirmation enabled/);
  const protectedBefore = snapshot(f);
  assert.equal(JSON.parse(protectedBefore[1]).confirmModes, true);
  assert.equal(bytes(join(f.root, helper)), bytes(join(bundle, "distribution/macos-mode-host.mjs")));
  const again = install(f);
  assert.equal(again.status, 0, again.stderr);
  assert.deepEqual(snapshot(f), protectedBefore);
  const discovery = JSON.parse(bytes(f.discovery));
  writeFileSync(discovery.pi, `
if (process.argv.includes('--version')) {
  console.log(process.env.GENTLE_SHELL_INTERACTIVE_HOST === undefined ? 'fixture-version' : 'marked');
  process.exit(0);
}
const rl = require('node:readline').createInterface({ input: process.stdin });
rl.on('line', line => {
  const command = JSON.parse(line);
  console.log(JSON.stringify({ type: 'response', id: command.id, command: command.type, success: true,
    data: { args: process.argv.slice(2), marker: process.env.GENTLE_SHELL_INTERACTIVE_HOST ?? null,
      profile: process.env.GENTLE_T3_PROFILE, home: process.env.PI_CODING_AGENT_DIR } }));
});`);
  const provider = JSON.parse(bytes(f.settings)).providerInstances["gentle-shell"];
  const launchArgs = ['--mode', 'rpc', '--offline', '--no-session', ...[...provider.config.launchArgs.matchAll(/"(?:\\.|[^"\\])*"/g)].map(m => JSON.parse(m[0]))];
  const env = { HOME: dirname(f.root), PATH: "/usr/bin:/bin", GENTLE_SHELL_INTERACTIVE_HOST: "1" };
  const version = spawnSync(provider.config.binaryPath, ["--version"], { timeout: 5000, encoding: "utf8", env });
  assert.deepEqual([version.status, version.stdout, version.stderr], [0, "fixture-version\n", ""]);
  const launch = spawnSync(provider.config.binaryPath, launchArgs, { timeout: 5000, encoding: "utf8", env,
    input: '{"id":"probe","type":"get_state"}\n',
  });
  assert.equal(launch.status, 0, launch.stderr);
  assert.equal(launch.stderr, "");
  assert.deepEqual(JSON.parse(launch.stdout), { type: "response", id: "probe", command: "get_state", success: true,
    data: { args: launchArgs, marker: null, profile: "moderado", home: discovery.agent } });
  writeFileSync(join(f.root, helper), "modified");
  const tampered = invoke(f, "uninstall", "--yes");
  assert.equal(tampered.status, 1);
  assert.match(tampered.stderr, /Managed install files have changed/);
  assert.deepEqual(snapshot(f), protectedBefore);
  writeFileSync(join(f.root, helper), bytes(join(bundle, "distribution/macos-mode-host.mjs")));
  const removed = invoke(f, "uninstall", "--yes");
  assert.equal(removed.status, 0, removed.stderr);
  assert.equal(existsSync(f.root), false);
  assert.deepEqual(JSON.parse(bytes(f.settings)), f.baseline);
});

test("confirm modes appears in the macOS shell and install help", () => {
  const sh = spawnSync("/bin/sh", [join(bundle, "distribution/install.sh"), "--help"], { encoding: "utf8" });
  assert.equal(sh.status, 0, sh.stderr);
  assert.match(sh.stdout, /\[--confirm-modes\]/);
  const cli = spawnSync(process.execPath, [manage.pathname, "--help"], { encoding: "utf8" });
  assert.equal(cli.status, 0, cli.stderr);
  if (process.platform === "darwin") assert.match(cli.stdout, /--confirm-modes.*macOS/);
  else assert.doesNotMatch(cli.stdout, /--confirm-modes/);
});

test("shell confirm modes forwards only an explicit opt-in and leaves discovery probes unmarked", t => {
  const f = fixture(t);
  const home = dirname(f.root);
  const bin = join(home, "bin");
  mkdirSync(bin);
  for (const file of ["install.sh", "probe.ts"]) copyFileSync(join(bundle, "distribution", file), join(home, file));
  writeFileSync(join(bin, "gentle-t3-bridge"), "", { mode: 0o700 });
  writeFileSync(join(bin, "uname"), '#!/bin/sh\ncase "$1" in -s) echo Darwin ;; -m) echo arm64 ;; esac\n', { mode: 0o700 });
  writeFileSync(join(bin, "fixture-node"), `#!/bin/sh
if [ "$2" = discover ]; then exit 0; fi
printf '%s\\n' "$@"
`, { mode: 0o700 });
  writeFileSync(join(bin, "gentle-shell"), `#!/bin/sh
if [ "\${GENTLE_SHELL_INTERACTIVE_HOST-}" = 1 ]; then exit 1; fi
if [ "$1" = auth ]; then exit 0; fi
while [ "$1" != --extension ]; do shift; done
base=\${2%/*}
printf '%s\\n' "$HOME/bin/fixture-node" > "$base/node-path"
printf '%s\\n' '{}' > "$base/discovery.json"
`, { mode: 0o700 });
  const settings = readFileSync(f.settings, "utf8");
  const env = { HOME: home, PATH: `${bin}:/usr/bin:/bin` };
  for (const opted of [true, false]) {
    const passed = spawnSync("/bin/sh", [join(home, "install.sh"), "--root", f.root, "--t3-home", f.t3,
      "--dry-run", ...(opted ? ["--confirm-modes"] : [])], {
      env: { ...env, ...(opted ? { GENTLE_SHELL_INTERACTIVE_HOST: "1" } : {}) }, encoding: "utf8", timeout: 5000,
    });
    assert.equal(passed.status, 0, passed.stderr);
    assert.equal(passed.stderr, "");
    const forwarded = passed.stdout.trimEnd().split("\n");
    assert.deepEqual(forwarded.slice(0, 11), [join(home, "manage.mjs"), "--root", f.root, "--t3-home", f.t3,
      "install", "--bundle", home, "--binary", join(bin, "gentle-t3-bridge"), "--discovery"]);
    assert.match(forwarded[11], /\/ready\.json$/);
    assert.deepEqual(forwarded.slice(12), ["--dry-run", ...(opted ? ["--confirm-modes"] : [])]);
    assert.equal(readFileSync(f.settings, "utf8"), settings);
    assert.equal(existsSync(f.root), false);
  }
});

test("installer optionally publishes the bundled theme without overwriting a different theme", t => {
  const f = fixture(t);
  const source = readFileSync(new URL("../themes/working-clear.json", import.meta.url), "utf8");
  const installed = install(f, "--theme");
  assert.equal(installed.status, 0, installed.stderr);
  assert.match(installed.stdout, /Published T3 theme: Working Clear/);
  const destination = join(f.t3, "userdata/themes/working-clear.json");
  assert.equal(readFileSync(destination, "utf8"), source);
  const again = install(f, "--theme");
  assert.equal(again.status, 0, again.stderr);
  assert.match(again.stdout, /already installed/);
  writeFileSync(destination, '{"name":"Other"}\n');
  const settingsBefore = readFileSync(f.settings, "utf8");
  const collision = install(f, "--theme");
  assert.notEqual(collision.status, 0);
  assert.match(collision.stderr, /already exists with different content/);
  assert.equal(readFileSync(destination, "utf8"), '{"name":"Other"}\n');
  assert.equal(readFileSync(f.settings, "utf8"), settingsBefore);
});

test("installer rejects dangling theme paths before registering the bridge", t => {
  const fixtures = [fixture(t), fixture(t)];
  const results = fixtures.map((f, index) => {
    const directory = join(f.t3, "userdata/themes");
    const destination = join(directory, "working-clear.json");
    if (index) mkdirSync(directory);
    const link = index ? destination : directory;
    const target = join(f.t3, "missing-theme-target");
    symlinkSync(target, link);
    const before = readFileSync(f.settings, "utf8");
    const { status, stdout, stderr } = install(f, "--theme");
    return { status, stdout, stderr, unchanged: readFileSync(f.settings, "utf8") === before,
      rootExists: existsSync(f.root), linkUnchanged: readlinkSync(link) === target, targetExists: existsSync(target) };
  });
  const errors = ["The T3 themes path is not a directory; the theme was not installed.",
    `Expected a regular file: ${join(realpathSync.native(fixtures[1].t3), "userdata/themes/working-clear.json")}`];
  assert.deepEqual(results, errors.map(error => ({ status: 1, stdout: "", stderr: `gentle-t3: ${error}\n`,
    unchanged: true, rootExists: false, linkUnchanged: true, targetExists: false })));

  const f = fixtures[0];
  const skipped = install(f, "--no-theme");
  assert.equal(skipped.status, 0, skipped.stderr);
  assert.ok(JSON.parse(readFileSync(f.settings)).providerInstances["gentle-shell"]);
  assert.equal(existsSync(join(f.t3, "missing-theme-target")), false);
});

test("fresh install seeds the approved matrix and reinstall preserves edits and selection", t => {
  const f = fixture(t);
  const setup = install(f);
  assert.equal(setup.status, 0, setup.stderr);
  assert.equal(readFileSync(join(f.root, "profile"), "utf8"), "moderado\n");
  const matrix = {
    "gentle-ai-explore": ["gpt-6-luna/high", "gpt-6.1-terra/low", "gpt-6.2-sol/low"],
    "gentle-ai-worker": ["gpt-6.1-terra/high", "gpt-6.2-sol/medium", "gpt-6.3-astra/medium"],
    "gentle-ai-verify": ["neon", "neon", "neon"],
    "review-readability": ["helium", "helium", "helium"],
    "review-reliability": ["gpt-6.1-terra/high", "gpt-6.2-sol/medium", "gpt-6.3-astra/medium"],
    "review-resilience": ["neon", "neon", "neon"],
    "review-risk": ["gpt-6.1-terra/high", "gpt-6.2-sol/high", "gpt-6.3-astra/high"],
    "review-refuter": ["gpt-6.1-terra/high", "gpt-6.2-sol/high", "gpt-6.3-astra/high"],
    "review-validator": ["gpt-6.1-terra/high", "gpt-6.2-sol/high", "gpt-6.3-astra/high"],
    "jd-judge-a": ["gpt-6.1-terra/high", "gpt-6.2-sol/high", "gpt-6.3-astra/high"],
    "jd-judge-b": ["neon", "neon", "neon"],
    "jd-fix-agent": ["gpt-6.1-terra/high", "gpt-6.2-sol/high", "gpt-6.3-astra/medium"],
  };
  const profiles = ["economico", "moderado", "ultra"];
  const routes = join(f.root, "routes.tsv");
  const list = invoke(f, "models", "list");
  assert.equal(list.status, 0, list.stderr);
  assert.equal(list.stderr, "");
  assert.equal(list.stdout.split("\n")[0], "Active profile: moderado");
  assert.equal(list.stdout.trimEnd().split("\n").length, 38);
  for (const [column, profile] of profiles.entries()) {
    const use = invoke(f, "models", "use", profile);
    assert.equal(use.status, 0, use.stderr);
    for (const [role, targets] of Object.entries(matrix)) {
      const [model, thinking] = targets[column].split("/");
      const expected = thinking
        ? `gentle-shell\topenai-codex/${model}\tpi\tthinking=str:${thinking}\n`
        : `antigravity\t${model === "neon" ? "gemini-4-neon" : "gemini-helium"}\tantigravity\n`;
      const check = invoke(f, "models", "check", role);
      assert.equal(check.status, 0, check.stderr);
      assert.equal(check.stdout, expected, `${profile}/${role}`);
      assert.equal(check.stderr, "");
    }
  }
  const edit = invoke(f, "models", "set", "ultra", "review-readability", "antigravity", "antigravity", "gemini-4-neon");
  assert.equal(edit.status, 0, edit.stderr);
  const before = readFileSync(routes, "utf8");
  const reinstall = install(f);
  assert.equal(reinstall.status, 0, reinstall.stderr);
  assert.equal(reinstall.stderr, "");
  assert.equal(readFileSync(routes, "utf8"), before);
  assert.equal(readFileSync(join(f.root, "profile"), "utf8"), "ultra\n");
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

test("default macOS install exposes bare gentle-t3, without overwriting an existing command", t => {
  const f = fixture(t);
  const home = dirname(f.root);
  f.root = join(home, ".local/share/gentle-t3");
  const bin = join(home, ".local/bin");
  const link = join(bin, "gentle-t3");
  const env = { ...process.env, HOME: home, PATH: `${bin}:/usr/bin:/bin` };
  const setup = (...args) => spawnSync(process.execPath, [manage.pathname, "--t3-home", f.t3, "install",
    "--bundle", bundle, "--binary", binary, "--discovery", f.discovery, ...args], { env, encoding: "utf8" });

  const dry = setup("--dry-run");
  assert.equal(dry.status, 0, dry.stderr);
  assert.equal(dry.stderr, "");
  assert.equal(existsSync(bin), false);
  const installed = setup();
  assert.equal(installed.status, 0, installed.stderr);
  assert.equal(installed.stderr, "");
  const fallback = `Full command: '${join(f.root, "bin/gentle-t3")}' models tui`;
  assert.equal(installed.stdout, `Installed and registered Gentle Shell in T3.\nConfigure models: gentle-t3\n${fallback}\n`);
  const printed = installed.stdout.split("\n").find(line => line.startsWith("Full command: ")).slice("Full command: ".length);
  const bypass = spawnSync("/bin/zsh", ["-f", "-c", `function gentle-t3 { print wrong-command; }; ${printed}`], { env, encoding: "utf8" });
  assert.equal(bypass.status, 1, bypass.stderr);
  assert.equal(bypass.stdout, "");
  assert.match(bypass.stderr, /interactive terminal/);
  const command = spawnSync("gentle-t3", ["models", "check", "gentle-ai-verify"], { env, encoding: "utf8" });
  assert.equal(command.status, 0, command.stderr);
  assert.equal(command.stdout, "antigravity\tgemini-4-neon\tantigravity\n");
  assert.equal(command.stderr, "");
  const bare = spawnSync("gentle-t3", [], { env, encoding: "utf8" });
  assert.equal(bare.status, 1);
  assert.equal(bare.stdout, "");
  assert.match(bare.stderr, /interactive terminal/);

  rmSync(link);
  const check = setup("--dry-run");
  assert.equal(check.status, 0, check.stderr);
  assert.equal(check.stderr, "");
  assert.equal(existsSync(link), false);
  const reinstall = setup();
  assert.equal(reinstall.status, 0, reinstall.stderr);
  assert.equal(reinstall.stderr, "");
  assert.equal(reinstall.stdout, `Gentle Shell is already registered. Configure routes with gentle-t3\n${fallback}\n`);
  rmSync(link);
  writeFileSync(link, "existing command\n", { mode: 0o700 });
  const collision = setup();
  assert.equal(collision.status, 0, collision.stderr);
  assert.match(collision.stderr, /already exists; not overwritten/);
  assert.equal(collision.stdout, "Gentle Shell is already registered. Configure routes with "
    + `'${join(f.root, "bin/gentle-t3")}' models tui\n`);
  assert.equal(readFileSync(link, "utf8"), "existing command\n");
});

test("installer respects PATH shadowing through a symlink followed by ..", t => {
  const f = fixture(t);
  const home = dirname(f.root);
  const bin = join(home, ".local/bin");
  const foreign = join(home, "foreign");
  mkdirSync(join(foreign, "child"), { recursive: true });
  symlinkSync(join(foreign, "child"), join(home, "via"));
  const other = join(foreign, "gentle-t3");
  writeFileSync(other, "#!/bin/sh\nprintf 'other command\\n'\n", { mode: 0o700 });
  const env = { ...process.env, HOME: home, PATH: `${home}/via/..:${bin}:/usr/bin:/bin` };
  const installed = spawnSync(process.execPath, [manage.pathname, "--t3-home", f.t3, "install",
    "--bundle", bundle, "--binary", binary, "--discovery", f.discovery], { env, encoding: "utf8" });
  assert.equal(installed.status, 0, installed.stderr);
  assert.equal(installed.stderr, "");
  assert.equal(installed.stdout, "Installed and registered Gentle Shell in T3.\n"
    + `Configure models: '${join(home, ".local/share/gentle-t3/bin/gentle-t3")}' models tui\n`);
  const shadowed = spawnSync("/bin/sh", ["-c", "gentle-t3"], { env, encoding: "utf8" });
  assert.equal(shadowed.status, 0, shadowed.stderr);
  assert.equal(shadowed.stdout, "other command\n");
  assert.equal(shadowed.stderr, "");
});

test("installer does not take over a gentle-t3 later on PATH", t => {
  const f = fixture(t);
  const home = dirname(f.root);
  const bin = join(home, ".local/bin"), foreign = join(home, "foreign");
  mkdirSync(bin, { recursive: true });
  mkdirSync(foreign);
  const command = "#!/bin/sh\nprintf 'other command\\n'\n";
  writeFileSync(join(foreign, "gentle-t3"), command, { mode: 0o700 });
  const env = { ...process.env, HOME: home, PATH: `${bin}:${foreign}:/usr/bin:/bin` };
  const setup = () => spawnSync(process.execPath, [manage.pathname, "--t3-home", f.t3, "install",
    "--bundle", bundle, "--binary", binary, "--discovery", f.discovery], { env, encoding: "utf8" });
  const fallback = `'${join(home, ".local/share/gentle-t3/bin/gentle-t3")}' models tui\n`;
  const installed = setup();
  assert.equal(installed.status, 0, installed.stderr);
  assert.equal(installed.stderr, "");
  assert.equal(installed.stdout, "Installed and registered Gentle Shell in T3.\nConfigure models: " + fallback);
  const reinstall = setup();
  assert.equal(reinstall.status, 0, reinstall.stderr);
  assert.equal(reinstall.stderr, "");
  assert.equal(reinstall.stdout, "Gentle Shell is already registered. Configure routes with " + fallback);
  assert.equal(existsSync(join(bin, "gentle-t3")), false);
  assert.equal(readFileSync(join(foreign, "gentle-t3"), "utf8"), command);
  const current = spawnSync("gentle-t3", [], { env, encoding: "utf8" });
  assert.equal(current.status, 0, current.stderr);
  assert.equal(current.stderr, "");
  assert.equal(current.stdout, "other command\n");
});

test("uninstall removes only the confirmed managed installation and its shortcut", t => {
  const f = fixture(t);
  const home = dirname(f.root), bin = join(home, ".local/bin");
  const root = join(home, ".local/share/gentle-t3");
  const env = { ...process.env, HOME: home, PATH: `${bin}:/usr/bin:/bin` };
  const setup = spawnSync(process.execPath, [manage.pathname, "--t3-home", f.t3, "install",
    "--bundle", bundle, "--binary", binary, "--discovery", f.discovery], { env, encoding: "utf8" });
  assert.equal(setup.status, 0, setup.stderr);
  const cli = (...args) => spawnSync("gentle-t3", args, { env, encoding: "utf8" });
  const settingsBefore = readFileSync(f.settings, "utf8");
  const routes = join(root, "routes.tsv");
  const routeBefore = readFileSync(routes, "utf8");
  const refuse = (result, message, expectedSettings = settingsBefore) => {
    assert.equal(result.status, 1, result.stderr);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, message);
    assert.equal(readFileSync(f.settings, "utf8"), expectedSettings);
    assert.equal(readFileSync(routes, "utf8"), routeBefore);
    assert.equal(existsSync(join(bin, "gentle-t3")), true);
  };
  refuse(cli("uninstall"), /requires confirmation/);
  const unknown = join(root, "user-file");
  writeFileSync(unknown, "keep");
  refuse(cli("uninstall", "--yes"), /unexpected install entry: user-file/i);
  assert.equal(readFileSync(unknown, "utf8"), "keep");
  rmSync(unknown);
  const runtime = join(f.t3, "userdata/server-runtime.json");
  writeFileSync(runtime, JSON.stringify({ version: 1, pid: process.pid }));
  refuse(cli("uninstall", "--yes"), /Quit T3 Code/);
  rmSync(runtime);
  const replaced = JSON.parse(settingsBefore);
  replaced.providerInstances["gentle-shell"].config.binaryPath = "/another/installation";
  const replacedBytes = JSON.stringify(replaced);
  writeFileSync(f.settings, replacedBytes);
  refuse(cli("uninstall", "--yes"), /provider no longer matches/i, replacedBytes);
  writeFileSync(f.settings, settingsBefore);
  // Inject a file after the first scan, just as the directory is moved for uninstall.
  const hook = join(home, "late-file.mjs");
  writeFileSync(hook, `
    import fs from "node:fs";
    import { join } from "node:path";
    import { syncBuiltinESMExports } from "node:module";
    const rename = fs.renameSync;
    fs.renameSync = (from, to) => {
      if (from === ${JSON.stringify(root)}) fs.writeFileSync(join(from, "late-user-file"), "keep");
      return rename(from, to);
    };
    syncBuiltinESMExports();
  `);
  const raced = spawnSync("gentle-t3", ["uninstall", "--yes"], {
    env: { ...env, NODE_OPTIONS: `--import=${JSON.stringify(hook)}` }, encoding: "utf8",
  });
  refuse(raced, /unexpected install entry: late-user-file/i);
  assert.equal(readFileSync(join(root, "late-user-file"), "utf8"), "keep");
  rmSync(join(root, "late-user-file"));
  writeFileSync(hook, `
    import fs from "node:fs";
    import { join } from "node:path";
    import { syncBuiltinESMExports } from "node:module";
    const rename = fs.renameSync;
    let moved;
    fs.renameSync = (from, to) => {
      const result = rename(from, to);
      if (from === ${JSON.stringify(root)}) moved = fs.realpathSync.native(to);
      return result;
    };
    const chdir = process.chdir;
    process.chdir = dir => {
      if (moved && dir.startsWith(moved + "/")) {
        fs.unlinkSync(join(moved, "profile"));
        process.chdir = chdir;
      }
      chdir(dir);
    };
    syncBuiltinESMExports();
  `);
  const result = spawnSync("gentle-t3", ["uninstall", "--yes"], {
    env: { ...env, NODE_OPTIONS: `--import=${JSON.stringify(hook)}` }, encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, "Uninstalled Gentle T3 Bridge.\n");
  assert.equal(result.stderr, "");
  assert.deepEqual(JSON.parse(readFileSync(f.settings, "utf8")), f.baseline);
  assert.equal(existsSync(root), false);
  assert.equal(existsSync(join(bin, "gentle-t3")), false);
  assert.equal(existsSync(join(f.t3, "userdata/server-owner.sqlite")), true);
  assert.equal(existsSync(join(home, "agent")), true);
});

test("uninstall never follows a directory replaced by a symlink after staging", t => {
  const f = fixture(t);
  const setup = install(f);
  assert.equal(setup.status, 0, setup.stderr);
  const outside = join(dirname(f.root), "outside");
  mkdirSync(outside);
  const protectedFile = join(outside, "index.ts");
  writeFileSync(protectedFile, "outside contents");
  const hook = join(dirname(f.root), "replace-dir.mjs");
  writeFileSync(hook, `
    import fs from "node:fs";
    import { dirname, join } from "node:path";
    import { syncBuiltinESMExports } from "node:module";
    const rename = fs.renameSync;
    let moved;
    fs.renameSync = (from, to) => {
      const result = rename(from, to);
      if (from === ${JSON.stringify(f.root)}) moved = fs.realpathSync.native(to);
      return result;
    };
    const chdir = process.chdir;
    process.chdir = dir => {
      if (moved && dir === join(moved, "extension/src")) {
        rename(dir, join(dirname(moved), "saved-src"));
        fs.symlinkSync(${JSON.stringify(outside)}, dir);
        process.chdir = chdir;
      }
      chdir(dir);
    };
    syncBuiltinESMExports();
  `);
  const result = spawnSync(join(f.root, "bin/gentle-t3"), ["uninstall", "--yes"], {
    env: { ...process.env, NODE_OPTIONS: `--import=${JSON.stringify(hook)}` }, encoding: "utf8",
  });
  assert.equal(result.status, 1, result.stderr);
  assert.equal(result.stdout, "");
  assert.match(result.stderr, /cleanup directory changed/i);
  assert.equal(readFileSync(protectedFile, "utf8"), "outside contents");
  assert.deepEqual(JSON.parse(readFileSync(f.settings, "utf8")), f.baseline);
});

test("interrupted uninstall never leaves T3 pointing to a missing launcher", t => {
  const f = fixture(t);
  const setup = install(f);
  assert.equal(setup.status, 0, setup.stderr);
  const cli = join(f.root, "bin/gentle-t3");
  const routes = readFileSync(join(f.root, "routes.tsv"), "utf8");
  const hook = join(dirname(f.root), "interrupt-uninstall.mjs");
  writeFileSync(hook, `
    import fs from "node:fs";
    import { syncBuiltinESMExports } from "node:module";
    const rename = fs.renameSync;
    fs.renameSync = (from, to) => {
      const result = rename(from, to);
      if (from === ${JSON.stringify(f.root)} || to === fs.realpathSync.native(${JSON.stringify(f.settings)})) {
        process.kill(process.pid, "SIGKILL");
      }
      return result;
    };
    syncBuiltinESMExports();
  `);
  const interrupted = spawnSync(cli, ["uninstall", "--yes"], {
    env: { ...process.env, NODE_OPTIONS: `--import=${JSON.stringify(hook)}` }, encoding: "utf8",
  });
  assert.equal(interrupted.signal, "SIGKILL");
  assert.equal(interrupted.stdout, "");
  assert.equal(interrupted.stderr, "");
  assert.deepEqual(JSON.parse(readFileSync(f.settings, "utf8")), f.baseline);
  assert.equal(readFileSync(join(f.root, "routes.tsv"), "utf8"), routes);
  const retry = spawnSync(cli, ["uninstall", "--yes"], { encoding: "utf8" });
  assert.equal(retry.status, 0, retry.stderr);
  assert.equal(retry.stdout, "Uninstalled Gentle T3 Bridge.\n");
  assert.equal(retry.stderr, "");
  assert.deepEqual(JSON.parse(readFileSync(f.settings, "utf8")), f.baseline);
  assert.equal(existsSync(f.root), false);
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
    args: [...args, "--mode", "rpc"], home: discovery.agent, profile: "moderado",
    binary: join(f.root, "bin/gentle-t3-bridge"),
  });
  const check = spawnSync(join(f.root, "bin/gentle-t3"), ["models", "check", "gentle-ai-explore"], { env, encoding: "utf8" });
  assert.equal(check.status, 0, check.stderr);
  assert.equal(check.stdout, "gentle-shell\topenai-codex/gpt-6.1-terra\tpi\tthinking=str:low\n");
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

test("the shell installer rejects conflicting theme options in either order before preflight", t => {
  const f = fixture(t);
  const before = readFileSync(f.settings, "utf8");
  const home = dirname(f.root);
  const results = [["--theme", "--no-theme"], ["--no-theme", "--theme"]].map(flags => {
    const { status, stdout, stderr } = spawnSync("/bin/sh", [join(bundle, "distribution/install.sh"),
      "--root", f.root, "--t3-home", f.t3, ...flags], {
      cwd: home, env: { HOME: home, PATH: "/usr/bin:/bin" }, encoding: "utf8",
    });
    assert.equal(readFileSync(f.settings, "utf8"), before);
    assert.equal(existsSync(f.root), false);
    return { status, stdout, stderr };
  });
  assert.deepEqual(results, Array(2).fill({ status: 2, stdout: "",
    stderr: "Choose either --theme or --no-theme, not both.\n" }));
});

test("the shell installer skips the theme prompt without a controlling terminal even with PTY stdout", t => {
  const f = fixture(t);
  const home = dirname(f.root);
  const missing = join(home, "missing-t3");
  const bin = join(home, "bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "gentle-shell"), "#!/bin/sh\nexit 99\n", { mode: 0o700 });
  writeFileSync(join(bin, "uname"), '#!/bin/sh\ncase "$1" in -s) echo Darwin ;; -m) echo arm64 ;; *) exit 99 ;; esac\n', { mode: 0o700 });
  const driver = `
import json, os, pty, subprocess, sys
master, slave = pty.openpty()
try:
    result = subprocess.run(sys.argv[1:], start_new_session=True, stdout=slave,
                            stdin=subprocess.DEVNULL, stderr=subprocess.PIPE, timeout=5)
    os.set_blocking(master, False)
    try:
        output = os.read(master, 65536)
    except BlockingIOError:
        output = b""
    print(json.dumps([result.returncode, output.decode(), result.stderr.decode()]))
finally:
    os.close(slave)
    os.close(master)
`;
  const result = spawnSync("python3", ["-c", driver, "/bin/sh", join(bundle, "distribution/install.sh"),
    "--root", f.root, "--t3-home", missing], {
    cwd: home, env: { HOME: home, PATH: `${bin}:${process.env.PATH}` }, encoding: "utf8", timeout: 10_000,
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(existsSync(missing), false);
  assert.equal(existsSync(f.root), false);
  assert.deepEqual(JSON.parse(result.stdout), [1, "",
    "Open T3 Code and configure Antigravity first; T3 settings were not found.\n"]);
});

for (const mode of ["redirected", "background", "foreground"]) {
  test(`the shell installer handles the theme prompt with ${mode} terminal input`, t => {
    const f = fixture(t);
    const before = readFileSync(f.settings, "utf8");
    const home = dirname(f.root);
    const missing = join(home, "missing-t3");
    const bin = join(home, "bin");
    mkdirSync(bin);
    writeFileSync(join(bin, "gentle-shell"), "#!/bin/sh\nexit 99\n", { mode: 0o700 });
    writeFileSync(join(bin, "uname"), '#!/bin/sh\ncase "$1" in -s) echo Darwin ;; -m) echo arm64 ;; *) exit 99 ;; esac\n', { mode: 0o700 });
    const prompt = "Install the bundled Working Clear T3 theme? [y/N] ";
    const driver = String.raw`
import errno, json, os, pty, select, signal, subprocess, sys, time
mode, prompt = sys.argv[1:3]
pid, fd = pty.fork()
if pid == 0:
    options = {"preexec_fn": os.setpgrp} if mode == "background" else {}
    try:
        result = subprocess.run(sys.argv[3:], **options, timeout=2, stderr=subprocess.PIPE,
                                stdin=subprocess.DEVNULL if mode == "redirected" else None)
        print(json.dumps([result.returncode, result.stderr.decode()]), flush=True)
    except subprocess.TimeoutExpired:
        print("installer timed out", flush=True)
    finally:
        os._exit(0)
output = b""
answered = False
deadline = time.monotonic() + 6
try:
    while select.select([fd], [], [], max(0, deadline - time.monotonic()))[0]:
        try:
            chunk = os.read(fd, 65536)
        except OSError as error:
            if error.errno != errno.EIO: raise
            chunk = b""
        if not chunk: break
        output += chunk
        if mode != "background" and not answered and prompt.encode() in output:
            os.write(fd, b"n\n")
            answered = True
    else:
        os.killpg(pid, signal.SIGKILL)
        raise RuntimeError("PTY timed out")
finally:
    os.close(fd)
    os.waitpid(pid, 0)
sys.stdout.buffer.write(output)
`;
    const result = spawnSync("python3", ["-c", driver, mode, prompt, "/bin/sh", join(bundle, "distribution/install.sh"),
      "--root", f.root, "--t3-home", missing], {
      cwd: home, env: { HOME: home, PATH: `${bin}:${process.env.PATH}` }, encoding: "utf8", timeout: 10_000,
    });
    assert.equal(result.status, 0, result.stderr || String(result.error));
    assert.equal(result.stderr, "");
    assert.equal(readFileSync(f.settings, "utf8"), before);
    assert.equal(existsSync(missing), false);
    assert.equal(existsSync(f.root), false);
    assert.equal(result.stdout, (mode === "foreground" ? `${prompt}n\r\n` : "") +
      '[1, "Open T3 Code and configure Antigravity first; T3 settings were not found.\\n"]\r\n');
  });
}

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
    "moderado", "gentle-ai-explore", "antigravity", "antigravity", "another",
  ], { encoding: "utf8" });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /different T3 home/);
  assert.deepEqual(paths.map(path => readFileSync(path, "utf8")), before);
});

test("installer recovers an intact staged install without touching other settings", t => {
  const f = fixture(t);
  assert.equal(install(f).status, 0);
  assert.equal(invoke(f, "models", "set", "moderado", "gentle-ai-explore", "antigravity", "antigravity", "custom").status, 0);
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
  assert.equal(invoke(f, "models", "set", "moderado", "gentle-ai-explore", "antigravity", "antigravity", "other").status, 0);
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
  writeFileSync(routes, "gentle-t3-routes/v1\nmoderado\tgentle-ai-explore\tantigravity");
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
        ("Routes in moderado", b"\r"), ("Model for gentle-ai-explore", b"\x1b[B\r"),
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
  assert.equal(invoke(f, "models", "check", "gentle-ai-explore").stdout, "antigravity\tgemini-4-neon\tantigravity\n");
});

test("the terminal menu highlights and confirms the active profile", t => {
  const f = fixture(t);
  assert.equal(install(f).status, 0);
  const driver = String.raw`
import os, pty, select, sys, time
pid, fd = pty.fork()
if pid == 0:
    os.execv(sys.argv[1], sys.argv[1:])
data = b""
def wait_for(text):
    global data
    until = time.monotonic() + 5
    while text.encode() not in data:
        remaining = until - time.monotonic()
        if remaining <= 0 or not select.select([fd], [], [], remaining)[0]:
            raise RuntimeError(repr(data))
        data += os.read(fd, 65536)
try:
    wait_for("ACTIVE PROFILE: [moderado]")
    os.write(fd, b"\x1b[B\r")
    wait_for("moderado  [ACTIVE]")
    os.write(fd, b"\x1b[B\r")
    wait_for("[ACTIVATED] Profile: ultra")
    wait_for("ACTIVE PROFILE: [ultra]")
    os.write(fd, b"\x1b[B\x1b[B\x1b[B\r")
    until = time.monotonic() + 4
    while time.monotonic() < until:
        done, status = os.waitpid(pid, os.WNOHANG)
        if done:
            sys.exit(os.waitstatus_to_exitcode(status))
        if select.select([fd], [], [], .05)[0]:
            try:
                data += os.read(fd, 65536)
            except OSError:
                time.sleep(.05)
    raise RuntimeError("TUI did not exit after selecting Exit: " + repr(data))
finally:
    os.close(fd)
`;
  const editor = spawnSync("python3", ["-c", driver, join(f.root, "bin/gentle-t3"), "models", "tui"],
    { encoding: "utf8", timeout: 25000 });
  assert.equal(editor.status, 0, editor.stderr);
  assert.equal(readFileSync(join(f.root, "profile"), "utf8"), "ultra\n");
});
