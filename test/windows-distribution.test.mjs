import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

test("Windows archive installs and launches Pi with saved model routes", { skip: process.platform !== "win32" }, t => {
  const bundle = resolve(process.env.GENTLE_T3_WINDOWS_BUNDLE);
  const temp = mkdtempSync(join(tmpdir(), "gt3 Windows "));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const root = join(temp, "installed bridge");
  const t3 = join(temp, "t3");
  const dir = join(t3, "userdata");
  const settings = join(dir, "settings.json");
  const pi = join(temp, "fake pi.cjs");
  mkdirSync(dir, { recursive: true });
  new DatabaseSync(join(dir, "server-owner.sqlite")).close();
  const baseline = { providerInstances: { antigravity: { driver: "antigravity", enabled: true } }, keep: true };
  writeFileSync(settings, JSON.stringify(baseline));
  writeFileSync(pi, `
    const { writeFileSync } = require("node:fs");
    const { dirname, join } = require("node:path");
    const args = process.argv.slice(2);
    if (args.includes("--offline")) {
      const agent = args[args.indexOf("--agent-dir") + 1];
      const probe = args[args.indexOf("--extension") + 1];
      writeFileSync(join(dirname(probe), "discovery.json"), JSON.stringify({
        agent, gentleLoaded: true, gentlePackage: agent, models: ["openai-codex/gpt-6.2-sol"],
      }));
    } else {
      console.log(JSON.stringify({ args, profile: process.env.GENTLE_T3_PROFILE, agent: process.env.PI_CODING_AGENT_DIR }));
    }
  `);
  writeFileSync(join(temp, "gentle-shell.cmd"), '@echo off\r\nnode "%~dp0fake-shell.cjs" %*\r\n');
  writeFileSync(join(temp, "fake-shell.cjs"), `
    const { writeFileSync } = require("node:fs");
    const { dirname, join } = require("node:path");
    if (process.argv[2] === "auth") process.exit(process.argv.includes("--no-refresh") ? 0 : 1);
    const path = dirname(process.argv[process.argv.indexOf("--extension") + 1]);
    writeFileSync(join(path, "node-path"), process.execPath + "\\n");
    writeFileSync(join(path, "discovery.json"), JSON.stringify({
      node: process.execPath, pi: ${JSON.stringify(pi)}, agent: __dirname,
      gentleLoaded: true, gentlePackage: __dirname,
    }));
  `);
  const invoke = (bin, args) => {
    const env = { ...process.env, PATH: [temp, dirname(process.execPath), process.env.PATH].join(delimiter) };
    const result = spawnSync(bin, args, { env, encoding: "utf8", timeout: 30000 });
    assert.equal(result.status, 0, result.error?.message || result.stderr);
    return result.stdout;
  };
  const installer = join(bundle, "install.ps1");
  assert.match(invoke("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", installer, "-Help"]), /Usage:/);
  const install = (...args) => invoke("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass",
    "-File", installer, "-Root", root, "-T3Home", t3, ...args]);
  assert.match(install("-DryRun"), /Would install/);
  assert.equal(readFileSync(settings, "utf8"), JSON.stringify(baseline));
  assert.match(install(), /Installed and registered/);
  const modified = readFileSync(settings, "utf8");
  const persisted = JSON.parse(modified);
  const provider = persisted.providerInstances["gentle-shell"];
  delete persisted.providerInstances["gentle-shell"];
  assert.deepEqual(persisted, baseline);
  assert.equal(provider.config.binaryPath, join(root, "bin/launch-pi.exe"));
  const args = ["--mode", "rpc", "argument with spaces"];
  assert.deepEqual(JSON.parse(invoke(provider.config.binaryPath, args)), { args, profile: "moderado", agent: temp });
  assert.match(install(), /already registered/);
  assert.equal(readFileSync(settings, "utf8"), modified);
  assert.equal(invoke("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File",
    join(root, "bin/gentle-t3.ps1"), "models", "check", "gentle-ai-explore"]).trim(), "gentle-shell\topenai-codex/gpt-6.1-terra\tpi\tthinking=str:low");
  assert.equal(invoke("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File",
    join(root, "bin/gentle-t3.ps1"), "uninstall", "--yes"]).trim(), "Uninstalled Gentle T3 Bridge.");
  assert.equal(existsSync(root), false);
  assert.deepEqual(JSON.parse(readFileSync(settings, "utf8")), baseline);
  assert.equal(existsSync(join(dir, "server-owner.sqlite")), true);
});
