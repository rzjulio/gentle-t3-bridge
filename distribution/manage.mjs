import { emitKeypressEvents } from "node:readline";
import { createInterface } from "node:readline/promises";
import {
  accessSync, chmodSync, copyFileSync, constants, existsSync, lstatSync, mkdirSync,
  linkSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, realpathSync, renameSync, rmdirSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync,
} from "node:fs";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { createHash, randomUUID } from "node:crypto";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";

const owner = "gentle-t3-bridge/v1";
const providerId = "gentle-shell";
const header = "gentle-t3-routes/v1";
const id = /^[A-Za-z0-9_.:/-]{1,200}$/;
const script = fileURLToPath(import.meta.url);
const require = createRequire(import.meta.url);
const windows = process.platform === "win32";
const defaultRoot = windows ? join(process.env.LOCALAPPDATA || homedir(), "gentle-t3")
  : join(homedir(), ".local", "share", "gentle-t3");
const cliFile = windows ? "bin/gentle-t3.ps1" : "bin/gentle-t3";
const launcherFile = windows ? "bin/launch-pi.exe" : "bin/launch-pi";
const resolverFile = windows ? "bin/gentle-t3-bridge.exe" : "bin/gentle-t3-bridge";
const psQuote = value => "'" + value.replaceAll("'", "''") + "'";
const defaultT3 = join(homedir(), ".t3");
const defaultParent = "openai-codex/gpt-6.2-sol";
const defaultProfile = "moderado";
const codex = (model, thinking) => [providerId, "pi", `openai-codex/${model}`, `thinking=str:${thinking}`];
const lunaHigh = codex("gpt-6-luna", "high");
const terraLow = codex("gpt-6.1-terra", "low");
const terraHigh = codex("gpt-6.1-terra", "high");
const solLow = codex("gpt-6.2-sol", "low");
const solMedium = codex("gpt-6.2-sol", "medium");
const solHigh = codex("gpt-6.2-sol", "high");
const astraMedium = codex("gpt-6.3-astra", "medium");
const astraHigh = codex("gpt-6.3-astra", "high");
const helium = ["antigravity", "antigravity", "gemini-helium"];
const neon = ["antigravity", "antigravity", "gemini-4-neon"];
const routeMatrix = {
  "gentle-ai-explore": [lunaHigh, terraLow, solLow],
  "gentle-ai-worker": [terraHigh, solMedium, astraMedium],
  "gentle-ai-verify": [neon, neon, neon],
  "review-readability": [helium, helium, helium],
  "review-reliability": [terraHigh, solMedium, astraMedium],
  "review-resilience": [neon, neon, neon],
  "review-risk": [terraHigh, solHigh, astraHigh],
  "review-refuter": [terraHigh, solHigh, astraHigh],
  "review-validator": [terraHigh, solHigh, astraHigh],
  "jd-judge-a": [terraHigh, solHigh, astraHigh],
  "jd-judge-b": [neon, neon, neon],
  "jd-fix-agent": [terraHigh, solHigh, astraMedium],
};
const routeDefaults = [header, ...["economico", defaultProfile, "ultra"].flatMap((profile, column) =>
  Object.entries(routeMatrix).map(([role, targets]) => [profile, role, ...targets[column]].join("\t")),
)].join("\n") + "\n";
const policy = `Use the explicit Gentle T3 bridge only when the user authorizes external delegation and the task fits the configured role. For bounded independent exploration, use role gentle-ai-explore. A bridge role name only selects a model; it does not run a native Gentle Shell review, verifier, or Judgment Day workflow or grant its permissions. Keep ordinary Gentle Shell subagents available. Send only the necessary task, not unrelated project context. Check native T3 task state instead of retrying an unconfirmed launch.\n`;

const fail = message => { throw new Error(message); };
const shell = value => "'" + value.replaceAll("'", "'\\''") + "'";
const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);

function regular(path) {
  if (!lstatSync(path).isFile()) fail("Expected a regular file: " + path);
  return path;
}

function json(bytes, description) {
  try { return JSON.parse(bytes); } catch { return fail("Invalid " + description + " JSON; no changes applied."); }
}

function config(path) {
  const raw = readFileSync(regular(path), "utf8");
  const data = json(raw, "T3 settings");
  if (!isObject(data) || (data.providerInstances !== undefined && !isObject(data.providerInstances))) {
    fail("Unsupported T3 settings format; no changes applied.");
  }
  data.providerInstances ??= {};
  return { raw, data };
}

function atomic(path, bytes, before, mode = 0o600, beforeRename = () => {}) {
  const temp = join(dirname(path), "." + basename(path) + "." + randomUUID());
  let created = false;
  try {
    writeFileSync(temp, bytes, { mode, flag: "wx" });
    created = true;
    beforeRename();
    if (readFileSync(regular(path), "utf8") !== before) fail("File changed concurrently; nothing overwritten: " + path);
    renameSync(temp, path);
    created = false;
  } finally {
    if (created) rmSync(temp);
  }
}

function readOptions(args, fields, switches = []) {
  const out = {};
  while (args.length) {
    const key = args.shift();
    if (Object.hasOwn(out, key)) fail("Duplicate option: " + key);
    if (switches.includes(key)) out[key] = true;
    else if (fields.includes(key) && args[0] && !args[0].startsWith("--")) out[key] = args.shift();
    else fail("Invalid option: " + key);
  }
  return out;
}

function receipt(root) {
  const data = json(readFileSync(regular(join(root, "installation.json")), "utf8"), "installation record");
  if (data?.owner !== owner || data?.root !== root) fail("Not a managed bridge installation: " + root);
  if (data.confirmModes !== undefined && (data.confirmModes !== true || process.platform !== "darwin")) {
    fail("Unsupported mode confirmation in the installation record.");
  }
  return data;
}

function userCommand(root, args) {
  return windows ? "powershell.exe -NoProfile -ExecutionPolicy Bypass -File " +
    '"' + join(root, cliFile) + '" ' + args.join(" ")
    : [shell(join(root, cliFile)), ...args].join(" ");
}

function discover(scratch) {
  if (!scratch || !isAbsolute(scratch)) fail("Missing discovery scratch directory.");
  const shellState = json(readFileSync(join(scratch, "shell/discovery.json"), "utf8"), "Gentle discovery");
  if (!isObject(shellState) || !["node", "pi", "agent", "gentlePackage"].every(key =>
      typeof shellState[key] === "string" && isAbsolute(shellState[key])) || !shellState.gentleLoaded) {
    fail("The installed Gentle Shell did not expose its native subagent tool.");
  }
  const { node, pi, agent, gentlePackage } = shellState;
  const probe = spawnSync(regular(node), [
    regular(pi), "--mode", "rpc", "--offline", "--no-session", "--no-context-files",
    "--no-skills", "--no-mcp", "--agent-dir", agent, "--extension", join(scratch, "pi/probe.ts"),
  ], {
    cwd: join(scratch, "workspace"),
    env: windows ? { USERPROFILE: homedir(), LOCALAPPDATA: process.env.LOCALAPPDATA,
      APPDATA: process.env.APPDATA, SystemRoot: process.env.SystemRoot, TEMP: process.env.TEMP, PI_OFFLINE: "1" }
      : { HOME: homedir(), PATH: "/usr/bin:/bin", PI_OFFLINE: "1" },
    input: '{"id":"discover","type":"get_state"}\n', encoding: "utf8",
    maxBuffer: 1024 * 1024, timeout: 20_000,
  });
  if (probe.status !== 0 || !existsSync(join(scratch, "pi/discovery.json"))) {
    fail("T3-compatible startup with the installed Pi and agent home failed.");
  }
  const native = json(readFileSync(join(scratch, "pi/discovery.json"), "utf8"), "native Pi discovery");
  if (!native || native.agent !== agent || !Array.isArray(native.models)) {
    fail("Native Pi discovery did not use the existing Gentle Shell agent home.");
  }
  writeFileSync(join(scratch, "ready.json"), JSON.stringify({
    node, pi, agent, gentlePackage, gentleLoaded: native.gentleLoaded && native.gentlePackage === gentlePackage,
    models: native.models,
  }), { mode: 0o600, flag: "wx" });
}

// The supported T3 runtime publishes this state beside settings while it owns
// the home. Registration is offline: the user must keep T3 closed until done.
function requireStoppedT3(t3, uninstalling = false) {
  const path = join(t3, "userdata", "server-runtime.json");
  let raw;
  try { raw = readFileSync(regular(path), "utf8"); }
  catch (error) {
    if (error.code === "ENOENT") return;
    throw error;
  }
  const state = json(raw, "T3 runtime state");
  if (state?.version !== 1 || !Number.isSafeInteger(state.pid) || state.pid <= 0) {
    fail("Cannot verify that T3 is closed. No settings changed.");
  }
  try { process.kill(state.pid, 0); }
  catch (error) {
    if (error.code === "ESRCH") return;
  }
  fail(uninstalling ? "Quit T3 Code or stop its server before uninstalling, and keep it closed until uninstall completes."
    : "Quit T3 Code or stop its server before installing, and keep it closed until installation completes.");
}

function withT3Ownership(t3, register, uninstalling = false) {
  requireStoppedT3(t3, uninstalling);
  // T3 0.1.18 uses an exclusive transaction on this data-free lock file.
  // Never create, replace, or remove it; a new home must be opened in T3 first.
  const path = join(t3, "userdata", "server-owner.sqlite");
  if (!existsSync(path)) fail("T3 ownership lock was not found. Open this T3 installation once and quit before "
    + (uninstalling ? "uninstalling." : "installing."));
  const identity = () => {
    const stat = lstatSync(path, { bigint: true });
    if (!stat.isFile()) fail("Unsupported T3 ownership lock; settings were not changed.");
    return [stat.dev, stat.ino].join(":");
  };
  const before = identity();
  const { DatabaseSync } = require("node:sqlite");
  const lock = new DatabaseSync(path);
  try {
    try { lock.exec("PRAGMA busy_timeout = 250; BEGIN EXCLUSIVE"); }
    catch { fail("T3 owns this data directory or could not be locked. Keep T3 closed and try again."); }
    const assertOwned = () => {
      if (identity() !== before) fail("T3 ownership lock was replaced; settings were not changed.");
      requireStoppedT3(t3, uninstalling);
    };
    assertOwned();
    return register(assertOwned);
  } finally {
    lock.close();
  }
}

const managedFiles = [cliFile, resolverFile, launcherFile, ...(windows ? ["bin/runtime"] : []), "lib/manage.mjs",
  "extension/package.json", "extension/src/index.ts", "extension/src/receipts.ts"];
const modeHostFile = "lib/macos-mode-host.mjs";
const installFiles = confirmModes => confirmModes ? [...managedFiles, modeHostFile] : managedFiles;
const fingerprint = (root, confirmModes) => createHash("sha256").update(JSON.stringify(installFiles(confirmModes).map(file =>
  createHash("sha256").update(readFileSync(regular(join(root, file)))).digest("hex"),
))).digest("hex");

function resolveRoute(root, routes, profile, role) {
  const result = spawnSync(join(root, resolverFile), ["resolve", role], {
    env: { GENTLE_T3_PROFILE: profile, GENTLE_T3_ROUTES: routes },
    encoding: "utf8", timeout: 2000, maxBuffer: 20 * 1024,
  });
  if (result.status !== 0) fail(result.stderr?.trim() || "Route validation failed.");
  return result.stdout;
}

function installModelShortcut(root) {
  if (windows || root !== defaultRoot) return false;
  const cli = join(root, cliFile);
  const bin = join(homedir(), ".local/bin");
  const shortcut = join(bin, "gentle-t3");
  try {
    accessSync(regular(cli), constants.X_OK);
    const current = findModelCommand();
    if (current && current !== realpathSync.native(cli) && !lstatSync(shortcut, { throwIfNoEntry: false })) {
      return false;
    }
    mkdirSync(bin, { recursive: true, mode: 0o700 });
    try { symlinkSync(cli, shortcut); }
    catch (error) {
      if (error.code !== "EEXIST") throw error;
      if (!lstatSync(shortcut).isSymbolicLink() || readlinkSync(shortcut) !== cli) {
        fail(shortcut + " already exists; not overwritten.");
      }
    }
    return true;
  } catch (error) {
    console.error("Could not expose gentle-t3 on PATH: " + error.message);
    return false;
  }
}

function findModelCommand() {
  for (const dir of (process.env.PATH ?? "").split(":")) {
    // Let the filesystem interpret symlinks and parent-directory segments in PATH order.
    const path = `${dir || "."}/gentle-t3`;
    try {
      accessSync(path, constants.X_OK);
      const target = realpathSync.native(path);
      if (lstatSync(target).isFile()) return target;
    } catch { /* Not an executable candidate on PATH. */ }
  }
}

function modelCommand(root, shortcutInstalled) {
  const fallback = userCommand(root, ["models", "tui"]);
  if (!shortcutInstalled) return fallback;
  const current = findModelCommand();
  if (current) {
    return current === realpathSync.native(join(root, cliFile)) ? "gentle-t3\nFull command: " + fallback : fallback;
  }
  return fallback + '\nTo enable gentle-t3 in this terminal, run: export PATH="$PATH:$HOME/.local/bin"';
}

function themePlan(t3, bundle) {
  const source = regular(join(bundle, "themes", "working-clear.json"));
  const bytes = readFileSync(source, "utf8");
  const theme = json(bytes, "bundled T3 theme");
  if (!isObject(theme) || theme.name !== "Working Clear" || typeof theme.appearance !== "string"
    || !isObject(theme.colors) || (theme.css !== undefined && typeof theme.css !== "string")) {
    fail("The bundled T3 theme is invalid.");
  }
  const directory = join(t3, "userdata", "themes");
  const destination = join(directory, "working-clear.json");
  const directoryStat = lstatSync(directory, { throwIfNoEntry: false });
  if (directoryStat && !directoryStat.isDirectory()) {
    fail("The T3 themes path is not a directory; the theme was not installed.");
  }
  if (lstatSync(destination, { throwIfNoEntry: false }) && readFileSync(regular(destination), "utf8") !== bytes) {
    fail("T3 theme working-clear.json already exists with different content; it was not overwritten.");
  }
  return { bytes, directory, destination };
}

function publishTheme(t3, plan) {
  return withT3Ownership(t3, () => {
    const directoryStat = lstatSync(plan.directory, { throwIfNoEntry: false });
    if (directoryStat && !directoryStat.isDirectory()) {
      fail("The T3 themes path is not a directory; the theme was not installed.");
    }
    mkdirSync(plan.directory, { recursive: true, mode: 0o700 });
    if (lstatSync(plan.destination, { throwIfNoEntry: false })) {
      return readFileSync(regular(plan.destination), "utf8") === plan.bytes ? false
        : fail("T3 theme changed during installation; it was not overwritten.");
    }
    const temporary = join(plan.directory, ".working-clear." + randomUUID() + ".tmp");
    let created = false;
    try {
      writeFileSync(temporary, plan.bytes, { mode: 0o600, flag: "wx" });
      created = true;
      try { linkSync(temporary, plan.destination); }
      catch (error) {
        if (error.code !== "EEXIST") throw error;
        if (readFileSync(regular(plan.destination), "utf8") !== plan.bytes) {
          fail("T3 theme changed during installation; it was not overwritten.");
        }
        return false;
      }
      return true;
    } finally {
      if (created) rmSync(temporary);
    }
  });
}

function install(root, t3, args) {
  const flags = readOptions(args, ["--bundle", "--binary", "--discovery", "--parent-model"],
    ["--dry-run", "--theme", "--no-theme", ...(process.platform === "darwin" ? ["--confirm-modes"] : [])]);
  if (flags["--theme"] && flags["--no-theme"]) fail("Choose either --theme or --no-theme, not both.");
  for (const k of ["--bundle", "--binary", "--discovery"]) if (!flags[k]) fail("Missing option: " + k);
  const bundle = resolve(flags["--bundle"]);
  const runtime = json(readFileSync(regular(resolve(flags["--discovery"])), "utf8"), "Gentle discovery");
  if (!isObject(runtime) || !["node", "pi", "agent"].every(key => typeof runtime[key] === "string" && isAbsolute(runtime[key]))
    || !Array.isArray(runtime.models) || typeof runtime.gentleLoaded !== "boolean") {
    fail("Could not identify the installed Gentle Shell runtime.");
  }
  accessSync(regular(runtime.node), constants.X_OK);
  regular(runtime.pi);
  if (!lstatSync(runtime.agent).isDirectory()) fail("Could not identify the Gentle Shell agent home.");
  if (!runtime.gentleLoaded &&
    (typeof runtime.gentlePackage !== "string" || !isAbsolute(runtime.gentlePackage)
      || !lstatSync(runtime.gentlePackage).isDirectory())) {
    fail("Could not identify the installed Gentle package.");
  }
  const settings = join(t3, "userdata", "settings.json");
  const { raw, data } = config(settings);
  const entries = data.providerInstances;
  const launcher = join(root, launcherFile);
  const existing = entries[providerId];
  if (existing !== undefined && (existing.driver !== "pi" || existing.config?.binaryPath !== launcher
      || !existsSync(join(root, "installation.json")))) {
    fail("T3 provider gentle-shell already exists and is not managed by this installer; nothing changed.");
  }
  if (entries.antigravity?.driver !== "antigravity" || entries.antigravity.enabled === false) {
    fail("Enable the Antigravity instance in T3 before installing.");
  }
  const managed = existsSync(root) ? receipt(root) : undefined;
  if (managed && managed.settings !== settings) fail("This install directory is bound to a different T3 home.");
  if (flags["--confirm-modes"] && managed && !managed.confirmModes) {
    fail("Mode confirmation requires a fresh installation. This installation was not upgraded.");
  }
  const confirmModes = managed ? managed.confirmModes === true : flags["--confirm-modes"] === true;
  const fileSource = existsSync(join(bundle, "extension/package.json")) ? join(bundle, "extension") : bundle;
  const modeHost = confirmModes && !managed ? regular(join(bundle,
    ...(fileSource === bundle ? ["distribution"] : []), "macos-mode-host.mjs")) : undefined;
  const bundledTheme = flags["--theme"] ? themePlan(t3, bundle) : undefined;
  const installTheme = () => {
    if (!bundledTheme || flags["--dry-run"]) return;
    const created = publishTheme(t3, bundledTheme);
    console.log(created ? "Published T3 theme: Working Clear. Select it in Settings > Appearance."
      : "T3 theme Working Clear is already installed.");
  };
  if (existing && managed) {
    if (confirmModes && (managed.fingerprint !== fingerprint(root, true)
      || !isDeepStrictEqual(existing, managed.provider))) {
      fail("Managed mode confirmation files or provider have changed. Nothing overwritten.");
    }
    if (existing.enabled === false) fail("The managed Gentle Shell provider is disabled in T3. No settings changed.");
    const requested = flags["--parent-model"];
    if (requested) {
      const expected = ["--provider", "openai-codex", "--model", requested.slice("openai-codex/".length)]
        .map(value => JSON.stringify(value)).join(" ");
      if (!requested.startsWith("openai-codex/") || managed.parent !== requested
        || !existing.config.launchArgs?.endsWith(" " + expected)
        || !existing.config.customModels?.includes(requested)) {
        fail("This installation already has a different parent model. Change the model in T3; nothing was overwritten.");
      }
    }
    const shortcut = !flags["--dry-run"] && installModelShortcut(root);
    installTheme();
    console.log("Gentle Shell is already registered. Configure routes with " + modelCommand(root, shortcut));
    return;
  }
  const parent = flags["--parent-model"] ?? managed?.parent ?? defaultParent;
  if (!id.test(parent) || !parent.startsWith("openai-codex/") || !runtime.models.includes(parent)) {
    fail("Codex model not available: " + parent + ". Select an available openai-codex model with --parent-model.");
  }
  if (flags["--dry-run"]) {
    console.log("Would install the bridge at " + root + " and register Gentle Shell in " + settings
      + (confirmModes ? " with macOS mode confirmation" : ""));
    return;
  }

  requireStoppedT3(t3);
  const binary = regular(resolve(flags["--binary"]));
  const extension = join(root, "extension");
  const launchArgs = [
    ...(runtime.gentleLoaded ? [] : ["--extension", runtime.gentlePackage]),
    "--extension", extension, "--append-system-prompt", join(root, "roles.md"),
    "--provider", "openai-codex", "--model", parent.slice("openai-codex/".length),
  ];
  entries[providerId] = {
    driver: "pi", displayName: "Gentle Shell", enabled: true,
    config: {
      binaryPath: launcher, launchArgs: launchArgs.map(value => JSON.stringify(value)).join(" "),
      customModels: [parent],
    },
  };

  const register = (publish = () => {}) => withT3Ownership(t3, assertOwned => {
    if (readFileSync(regular(settings), "utf8") !== raw) fail("T3 settings changed; nothing overwritten.");
    publish();
    atomic(settings, JSON.stringify(data, null, 2) + "\n", raw, lstatSync(settings).mode & 0o777, assertOwned);
  });
  if (managed) {
    if (managed.fingerprint !== fingerprint(root, confirmModes)
      || JSON.stringify(managed.provider) !== JSON.stringify(entries[providerId])) {
      fail("Interrupted installation does not match this runtime and provider. No settings changed.");
    }
    const profile = readFileSync(regular(join(root, "profile")), "utf8").trim();
    const routes = readFileSync(regular(join(root, "routes.tsv")), "utf8");
    const active = routes.split("\n").map(row => row.split("\t")).find(row => row[0] === profile);
    if (!active?.[1]) fail("No valid active route in the interrupted installation.");
    resolveRoute(root, routes, profile, active[1]);
    register();
    installTheme();
    console.log("Recovered installation and registered Gentle Shell in T3.");
    if (!windows && root === defaultRoot) {
      const shortcut = installModelShortcut(root);
      console.log("Configure models: " + modelCommand(root, shortcut));
    }
    return;
  }

  mkdirSync(dirname(root), { recursive: true, mode: 0o700 });
  const stage = mkdtempSync(join(dirname(root), ".gentle-t3-stage-"));
  try {
    for (const dir of ["bin", "lib", "extension/src"]) mkdirSync(join(stage, dir), { recursive: true, mode: 0o700 });
    for (const path of ["package.json", "src/index.ts", "src/receipts.ts"]) {
      copyFileSync(regular(join(fileSource, path)), join(stage, "extension", path));
    }
    const executable = join(stage, resolverFile);
    copyFileSync(binary, executable);
    chmodSync(executable, 0o700);
    copyFileSync(script, join(stage, "lib/manage.mjs"));
    if (modeHost) copyFileSync(modeHost, join(stage, modeHostFile));
    if (windows) {
      copyFileSync(binary, join(stage, launcherFile));
      writeFileSync(join(stage, "bin/runtime"), [runtime.node, runtime.pi, runtime.agent].join("\n") + "\n");
      writeFileSync(join(stage, cliFile), "\uFEFF& " + psQuote(runtime.node) + " " +
        psQuote(join(root, "lib/manage.mjs")) + " --root " + psQuote(root) + " @args\nexit $LASTEXITCODE\n");
    } else {
      writeFileSync(join(stage, cliFile), "#!/bin/sh\nexec " + shell(runtime.node)
        + " " + shell(join(root, "lib/manage.mjs")) + " --root " + shell(root) + ' "$@"\n', { mode: 0o700 });
      writeFileSync(join(stage, launcherFile), [
        "#!/bin/sh", "set -eu", "export PI_CODING_AGENT_DIR=" + shell(runtime.agent),
        "export GENTLE_T3_BRIDGE_BIN=" + shell(join(root, "bin/gentle-t3-bridge")),
        "export GENTLE_T3_MANAGED_ROOT=" + shell(root),
        "GENTLE_T3_PROFILE=$(/bin/cat " + shell(join(root, "profile")) + ")",
        "GENTLE_T3_ROUTES=$(/bin/cat " + shell(join(root, "routes.tsv")) + ")",
        "export GENTLE_T3_PROFILE GENTLE_T3_ROUTES",
        ...(confirmModes ? ['if [ "$#" = 1 ] && [ "$1" = --version ]; then',
          "  unset GENTLE_SHELL_INTERACTIVE_HOST",
          "  exec " + shell(runtime.node) + " " + shell(runtime.pi) + " --version </dev/null", "fi"] : []),
        "exec " + shell(runtime.node) + " " + (confirmModes ? shell(join(root, modeHostFile)) + " " : "")
          + shell(runtime.pi) + ' "$@"', "",
      ].join("\n"), { mode: 0o700 });
    }
    writeFileSync(join(stage, "profile"), defaultProfile + "\n", { mode: 0o600 });
    writeFileSync(join(stage, "routes.tsv"), routeDefaults, { mode: 0o600 });
    writeFileSync(join(stage, "roles.md"), policy, { mode: 0o600 });
    writeFileSync(join(stage, "installation.json"), JSON.stringify({
      owner, root, settings, parent, provider: entries[providerId],
      ...(confirmModes ? { confirmModes: true } : {}), fingerprint: fingerprint(stage, confirmModes),
    }), { mode: 0o600 });
    register(() => {
      if (existsSync(root)) fail("Install directory appeared concurrently; not overwritten.");
      renameSync(stage, root);
    });
  } finally {
    // Once published, keep the managed directory for recovery. Another
    // installer may already own or have registered it.
    if (existsSync(stage)) rmSync(stage, { recursive: true });
  }
  console.log(confirmModes ? "Installed and registered Gentle Shell in T3; macOS mode confirmation enabled."
    : "Installed and registered Gentle Shell in T3.");
  installTheme();
  const shortcut = installModelShortcut(root);
  console.log("Configure models: " + modelCommand(root, shortcut));
}

function verifyUninstallFiles(root, managed) {
  const allowed = new Set([...installFiles(managed.confirmModes), "installation.json", "roles.md", "profile", "routes.tsv", "models-lock.sqlite"]);
  const dirs = new Set(["bin", "lib", "extension", "extension/src"]);
  const directories = [];
  function check(dir, prefix = "") {
    const identity = lstatSync(dir, { bigint: true });
    if (!identity.isDirectory()) fail("The install entry is not a managed directory: " + dir + ". Nothing removed.");
    const files = [], children = [];
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const name = prefix + entry.name;
      if (entry.isDirectory() && dirs.has(name)) {
        check(join(dir, entry.name), name + "/");
        children.push(entry.name);
      } else if (entry.isFile() && allowed.has(name)) files.push(entry.name);
      else fail("Unexpected install entry: " + name + ". Nothing removed.");
    }
    directories.push({ dir, identity, files, children });
  }
  check(root);
  if (managed.fingerprint !== fingerprint(root, managed.confirmModes)) fail("Managed install files have changed. Nothing removed.");
  return directories;
}

function unlessMissing(action) {
  try { action(); } catch (error) { if (error.code !== "ENOENT") throw error; }
}

function removeStagedFiles(directories) {
  const original = process.cwd();
  try {
    for (const { dir, identity, files, children } of directories) {
      // Pin the parent before using relative names: renames cannot redirect these unlinks.
      try { process.chdir(dir); }
      catch (error) { if (error.code === "ENOENT") continue; throw error; }
      const actual = statSync(".", { bigint: true });
      if (process.cwd() !== dir || actual.dev !== identity.dev || actual.ino !== identity.ino) {
        fail("Cleanup directory changed: " + dir);
      }
      for (const name of files) unlessMissing(() => unlinkSync(name));
      for (const name of children) unlessMissing(() => rmdirSync(name));
    }
  } finally { process.chdir(original); }
}

async function uninstall(root, args, t3Override) {
  const flags = readOptions(args, [], ["--yes"]);
  const managed = receipt(root);
  if (typeof managed.settings !== "string" || !isAbsolute(managed.settings) || !isObject(managed.provider)
      || managed.provider.config?.binaryPath !== join(root, launcherFile)) {
    fail("Invalid installation record. Nothing removed.");
  }
  const t3 = realpathSync.native(dirname(dirname(managed.settings)));
  if (managed.settings !== join(t3, "userdata", "settings.json")
      || (t3Override !== undefined && t3 !== realpathSync.native(t3Override))) {
    fail("This installation belongs to a different T3 home. Nothing removed.");
  }
  if (!flags["--yes"]) {
    if (!process.stdin.isTTY) fail("Uninstall requires confirmation: rerun with --yes to remove the bridge and its saved profiles.");
    const input = createInterface({ input: process.stdin, output: process.stderr });
    try {
      const answer = await input.question("Remove the Gentle T3 Bridge and its saved profiles from " + root + "? [y/N] ");
      if (!/^y(?:es)?$/i.test(answer.trim())) return console.log("Uninstall cancelled. Nothing removed.");
    } finally { input.close(); }
  }

  withT3Ownership(t3, assertOwned => {
    verifyUninstallFiles(root, managed);
    const { raw, data } = config(managed.settings);
    const present = Object.hasOwn(data.providerInstances, providerId);
    if (present && !isDeepStrictEqual(data.providerInstances[providerId], managed.provider)) {
      fail("The T3 provider no longer matches this managed installation. Nothing removed.");
    }
    // An interruption before moving the root leaves the installed command available to retry.
    // Once the root can move, T3 must no longer reference its launcher.
    const mode = lstatSync(managed.settings).mode & 0o777;
    let detached;
    if (present) {
      delete data.providerInstances[providerId];
      detached = JSON.stringify(data, null, 2) + "\n";
      atomic(managed.settings, detached, raw, mode, assertOwned);
    }
    let stage, moved, contents, staged = false;
    try {
      stage = realpathSync.native(mkdtempSync(join(dirname(root), ".gentle-t3-uninstall-")));
      moved = join(stage, "bridge");
      assertOwned();
      process.chdir(dirname(stage));
      renameSync(root, moved);
      staged = true;
      contents = verifyUninstallFiles(moved, managed);
    } catch (error) {
      try {
        if (staged) {
          if (lstatSync(root, { throwIfNoEntry: false })) fail("Cannot restore the bridge: its original path is occupied.");
          renameSync(moved, root);
          staged = false;
        }
        if (detached !== undefined) {
          regular(join(root, launcherFile));
          atomic(managed.settings, raw, detached, mode, assertOwned);
        }
      } catch (rollback) {
        fail(error.message + " Rollback failed: " + rollback.message + " Check the bridge files at " + (staged ? moved : root) + ".");
      }
      throw error;
    } finally {
      if (stage && !staged) rmdirSync(stage);
    }
    try {
      if (!windows && root === defaultRoot) {
        const shortcut = join(homedir(), ".local/bin/gentle-t3");
        if (lstatSync(shortcut, { throwIfNoEntry: false })?.isSymbolicLink()
            && readlinkSync(shortcut) === join(root, cliFile)) unlinkSync(shortcut);
      }
      removeStagedFiles(contents);
      unlessMissing(() => rmdirSync(moved));
      rmdirSync(stage);
    } catch (error) {
      fail("The bridge is no longer registered; clean up remaining files at " + stage + ": " + error.message);
    }
  }, true);
  console.log("Uninstalled Gentle T3 Bridge.");
}

function models(root, [command, ...args]) {
  receipt(root);
  const profileFile = join(root, "profile");
  const routesFile = join(root, "routes.tsv");
  const path = join(root, "models-lock.sqlite");
  let lock;
  const mutation = ["set", "remove", "use"].includes(command);
  try {
    if (mutation) {
      if (existsSync(path)) regular(path);
      const { DatabaseSync } = require("node:sqlite");
      lock = new DatabaseSync(path);
      try { lock.exec("PRAGMA busy_timeout = 250; BEGIN EXCLUSIVE"); }
      catch { fail("Another model configuration command is active. Try again after it exits."); }
    }
    const profileRaw = readFileSync(regular(profileFile), "utf8");
    const current = profileRaw.trim();
    const before = readFileSync(regular(routesFile), "utf8");
    const [marker, ...rows] = before.trimEnd().split("\n");
    if (marker !== header || !id.test(current)) fail("Invalid managed routes or profile.");
    const fields = rows.map(row => row.split("\t"));
    if (command === "list" && args.length === 0) return console.log("Active profile: " + current + "\n" + before.trimEnd());
    if (command === "check" && args.length === 1) return process.stdout.write(resolveRoute(root, before, current, args[0]));
    if (command === "use" && args.length === 1) {
      const profile = args[0], row = fields.find(field => field[0] === profile);
      if (!row) fail("Unknown profile: " + profile);
      resolveRoute(root, before, profile, row[1]);
      atomic(profileFile, profile + "\n", profileRaw);
      return console.log("Active profile: " + profile + ". Start a new Pi session.");
    }
    if ((command === "set" && args.length >= 5) || (command === "remove" && args.length === 2)) {
      const [profile, role] = args;
      if (!id.test(profile) || !id.test(role) || args.some(value => /[\r\n\t]/.test(value))) fail("Invalid profile or role.");
      const selected = fields.findIndex(field => field[0] === profile && field[1] === role);
      if (command === "remove") {
        if (selected < 0) fail("Unknown route.");
        fields.splice(selected, 1);
      } else if (selected < 0) fields.push(args);
      else fields[selected] = args;
      const remaining = fields.find(row => row[0] === current);
      if (!remaining) fail("Cannot remove the last route in the active profile.");
      const after = [header, ...fields.map(row => row.join("\t"))].join("\n") + "\n";
      resolveRoute(root, after, current, remaining[1]);
      atomic(routesFile, after, before);
      return console.log("Routes saved. Start a new Pi session.");
    }
    fail(modelsUsage);
  } finally {
    lock?.close();
  }
}

const modelsUsage = "Usage: gentle-t3 models tui | list | use PROFILE | check ROLE | set PROFILE ROLE INSTANCE DRIVER MODEL [OPTION...] | remove PROFILE ROLE";
const usage = modelsUsage + "\n       gentle-t3 uninstall [--yes]  Remove the managed bridge and its saved profiles."
  + (process.platform === "darwin" ? "\n       install --confirm-modes  Opt in to native confirmation on a fresh macOS install." : "");

function menu(title, items, selectedValue) {
  const { stdin, stdout } = process;
  const selected = items.findIndex(item => item.value === selectedValue);
  let index = selected < 0 ? 0 : selected;
  const paint = () => {
    stdout.write("\x1b[2J\x1b[H" + title + "\n↑/↓ Move  Enter Select  Esc Back\n\n");
    items.forEach((item, i) => stdout.write((i === index ? "> " : "  ") +
      item.label.replace(/[\x00-\x1f\x7f-\x9f]/g, "") + "\n"));
  };
  return new Promise(resolve => {
    const previous = stdin.isRaw;
    const done = value => {
      stdin.removeListener("keypress", keypress);
      stdin.setRawMode(previous);
      stdin.pause();
      resolve(value);
    };
    const keypress = (_text, key) => {
      if (key.name === "escape" || (key.ctrl && key.name === "c")) return done(null);
      if (key.name === "return") return done(items[index].value);
      if (key.name === "up") index = (index + items.length - 1) % items.length;
      else if (key.name === "down") index = (index + 1) % items.length;
      else return;
      paint();
    };
    emitKeypressEvents(stdin);
    stdin.setRawMode(true);
    stdin.on("keypress", keypress);
    stdin.resume();
    paint();
  });
}

async function prompt(label) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const controller = new AbortController();
  rl.once("SIGINT", () => controller.abort());
  rl.once("close", () => controller.abort());
  try { return (await rl.question(label, { signal: controller.signal })).trim(); }
  catch (error) { if (!controller.signal.aborted) throw error; return null; }
  finally { rl.close(); }
}

async function modelTui(root) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) fail("The model TUI needs an interactive terminal.");
  receipt(root);
  const item = (label, value) => ({ label, value });
  const emphasize = text => "\x1b[1;32m" + text + "\x1b[0m";
  let notice = "";
  process.stdout.write("\x1b[?1049h");
  try {
    while (true) {
      const active = readFileSync(regular(join(root, "profile")), "utf8").trim();
      const rows = readFileSync(regular(join(root, "routes.tsv")), "utf8").trimEnd().split("\n").slice(1)
        .map(line => line.split("\t"));
      const profiles = [...new Set(rows.map(row => row[0]))];
      const status = emphasize("ACTIVE PROFILE: [" + active + "]");
      const message = notice ? "\n\n" + (notice.startsWith("[ACTIVATED]") ? emphasize(notice) : notice) : "";
      const action = await menu("Gentle T3 · Models\n" + status + message, [
        item("Edit a profile", "edit"), item("Activate a profile", "use"),
        item("Create a profile", "create"), item("Exit", "exit"),
      ]);
      if (action === "exit" || action === null) return;
      let profile;
      if (action === "create") {
        profile = await prompt("New profile name (empty to cancel): ");
        if (!profile) continue;
        if (profiles.includes(profile)) { notice = "That profile already exists."; continue; }
      } else {
        profile = await menu("Choose a profile\nActive: [" + active + "]",
          profiles.map(p => item(p + (p === active ? "  [ACTIVE]" : ""), p)).concat(item("Back", null)),
          active);
        if (profile === null) continue;
      }
      try {
        if (action === "use") {
          models(root, ["use", profile]);
          notice = "[ACTIVATED] Profile: " + profile + ". Start a new Pi session.";
          continue;
        }
        const routes = rows.filter(row => row[0] === profile);
        const selected = await menu("Routes in " + profile, [
          ...routes.map(row => item(row[1] + " → " + row[4], row)),
          item("Add role", "add"), item("Back", null),
        ]);
        if (selected === null) continue;
        const role = selected === "add" ? await prompt("Role name (empty to cancel): ") : selected[1];
        if (!role) continue;
        if (selected === "add" && routes.some(row => row[1] === role)) {
          notice = "That role already exists. Select it to edit.";
          continue;
        }
        const model = await menu("Model for " + role, [
          item("Gemini Helium · Antigravity", "gemini-helium"),
          item("Gemini Neon · Antigravity", "gemini-4-neon"), item("Custom target…", "custom"),
          ...(selected === "add" ? [] : [item("Remove route…", "remove")]), item("Back", null),
        ]);
        if (model === null) continue;
        if (model === "remove") {
          if (await menu("Remove " + role + "?", [item("Keep route", false), item("Remove route", true)])) {
            models(root, ["remove", profile, role]);
            notice = "Route removed. Start a new Pi session.";
          }
          continue;
        }
        let target = ["antigravity", "antigravity", model];
        if (model === "custom") {
          const values = [];
          for (const label of ["T3 provider instance", "Driver", "Exact model ID"]) {
            const value = await prompt(label + " (empty to cancel): ");
            if (!value) break;
            values.push(value);
          }
          if (values.length !== 3) continue;
          target = values;
        }
        const options = await prompt("Typed options, separated by spaces (Enter for none): ");
        if (options === null) continue;
        models(root, ["set", profile, role, ...target, ...options.split(/\s+/).filter(Boolean)]);
        notice = "Route saved. Start a new Pi session.";
      } catch (error) { notice = error.message; }
    }
  } finally {
    process.stdin.pause();
    process.stdin.unref?.();
    process.stdout.write("\x1b[?1049l");
  }
}

function main(args) {
  let root = defaultRoot, t3 = process.env.T3CODE_HOME || defaultT3;
  const options = new Set();
  while (args[0] === "--root" || args[0] === "--t3-home") {
    const key = args.shift(), value = args.shift();
    if (options.has(key)) fail("Duplicate option: " + key);
    options.add(key);
    if (!value || value.startsWith("--")) fail("Missing value for " + key);
    if (key === "--root") root = value; else t3 = value;
  }
  root = resolve(root);
  const command = args.shift();
  if (command === "discover" && args.length === 1) return discover(args[0]);
  if (command === "install") return install(root, realpathSync.native(t3), args);
  if (command === "uninstall") return uninstall(root, args, options.has("--t3-home") ? t3 : undefined);
  if (command === "models") {
    if (options.has("--t3-home") && receipt(root).settings !== join(realpathSync.native(t3), "userdata", "settings.json")) {
      fail("This installation belongs to a different T3 home; no model settings changed.");
    }
    if (!args.length || (args.length === 1 && args[0] === "tui")) return modelTui(root);
    return models(root, args);
  }
  if (command === undefined) return modelTui(root);
  if (command === "--help") return console.log(usage);
  fail("Unknown command. Run gentle-t3 --help.");
}

try { await main(process.argv.slice(2)); }
catch (error) { console.error("gentle-t3: " + error.message); process.exitCode = 1; }
