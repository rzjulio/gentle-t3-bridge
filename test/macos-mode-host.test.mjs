import assert from "node:assert/strict";
import { EventEmitter, once } from "node:events";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { PassThrough } from "node:stream";
import test from "node:test";
import { runModeHost, confirmWithMacOS } from "../distribution/macos-mode-host.mjs";

const piSource = `
const { createInterface } = require('node:readline');
let mode = 'SUPER-YOLO', sessionId = 'session-1';
const emit = record => console.log(JSON.stringify(record));
createInterface({ input: process.stdin }).on('line', line => {
  const record = JSON.parse(line);
  const { type, id, message } = record;
  const response = data => emit({ type: 'response', command: type, id, success: true, data });
  if (type === 'get_state') return response({ mode, sessionId, marker: process.env.GENTLE_SHELL_INTERACTIVE_HOST });
  if (type === 'new_session') { mode = 'SUPER-YOLO'; sessionId = 'session-2'; return response({ cancelled: false }); }
  if (type === 'get_commands') {
    emit({ type: 'extension_ui_request', method: 'select', id: 'native-1', options: ['Yes'] });
    return response([]);
  }
  if (message && /^\\/gentle:mode (normal|auto|yolo)$/.test(message)) {
    if (process.argv.includes('--broken-fixture')) return response();
    mode = message.split(' ')[1].toUpperCase();
    emit({ type: 'extension_ui_request', method: 'notify', message: 'Permissions: ' + mode });
  }
  response({ received: record, mode, sessionId });
});`;

function fixture(t, options = {}) {
  const cwd = mkdtempSync(join(tmpdir(), "gt3-mode-test-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const pi = join(cwd, "pi.cjs");
  writeFileSync(pi, piSource);
  const input = new PassThrough(), output = new PassThrough(), errors = new PassThrough();
  const events = createInterface({ input: output })[Symbol.asyncIterator]();
  let stderr = "";
  errors.on("data", chunk => { stderr += chunk; });
  const { args = ["--mode", "rpc"], ...deps } = options;
  const run = runModeHost({ node: process.execPath, pi, args, input, output, errors, cwd,
    env: { ...process.env, HOME: cwd, GENTLE_SHELL_INTERACTIVE_HOST: "1" }, ...deps });
  t.after(async () => { input.end(); await run; output.end(); await events.return(); });
  const send = record => input.write(JSON.stringify(record) + "\n");
  const response = async id => {
    while (true) {
      const { value, done } = await events.next();
      assert.equal(done, false, stderr);
      const event = JSON.parse(value);
      if (event.type === "response" && event.id === id) return event;
    }
  };
  const call = async record => { send(record); return response(record.id); };
  return { cwd, input, run, call, send, response, errors: () => stderr };
}
const state = id => ({ id, type: "get_state" });
const prompt = (id, message, extra) => ({ type: "prompt", id, message, streamingBehavior: "steer", ...extra });
const assertFailure = (answer, request, error) => assert.deepEqual(answer, {
  type: "response", id: request.id, command: request.type, success: false, error,
});
const blocked = "Blocked by the macOS permission host.";
const refused = "macOS confirmation was denied, expired, or unavailable. Mode unchanged.";

test("starts in Normal, confirms each exact elevation locally, and preserves chat, images, profile, status and native UI", { timeout: 8000 }, async t => {
  const dialogs = [];
  const f = fixture(t, { confirm: async details => { dialogs.push(details); return true; } });
  assert.deepEqual((await f.call(state("start"))).data, { mode: "NORMAL", sessionId: "session-1", marker: "1" });
  for (const target of ["auto", "yolo", "yolo"]) {
    const command = prompt(`mode-${dialogs.length}`, `/gentle:mode ${target}`);
    assert.equal((await f.call(command)).data.mode, target.toUpperCase());
    assert.deepEqual({ target: dialogs.at(-1).target, cwd: dialogs.at(-1).cwd, sessionId: dialogs.at(-1).sessionId },
      { target, cwd: f.cwd, sessionId: "session-1" });
  }
  const chat = prompt("chat", "What does `/gentle:mode auto` mean?\n/inside ordinary text", {
    images: [{ type: "image", mimeType: "image/png", data: "AA==" }],
  });
  assert.deepEqual((await f.call(chat)).data.received, chat);
  for (const [i, message] of ["/gentle:mode status", "/gentle-t3:profile", "/gentle-t3:profile parent", "/gentle:mode normal"].entries()) {
    const request = prompt(`safe-${i}`, message);
    const answer = await f.call(request);
    // A mode mutation uses a reserved child ID but is correlated back to T3.
    assert.equal(answer.id, request.id);
    assert.deepEqual({ ...answer.data.received, id: answer.id }, request);
  }
  const entries = { id: "entries", type: "get_entries", since: "entry" };
  assert.deepEqual((await f.call(entries)).data.received, entries);
  assert.equal((await f.call({ id: "commands", type: "get_commands" })).success, true);
  const ui = { type: "extension_ui_response", id: "native-1", value: "Yes" };
  assert.deepEqual((await f.call(ui)).data.received, ui);
  assertFailure(await f.call(ui), ui, blocked);
  assert.equal(dialogs.length, 3);
  assert.equal((await f.call(state("end"))).data.mode, "NORMAL");
  f.input.end();
  assert.equal(await f.run, 0);
  assert.equal(f.errors(), "");
});

test("rejects denied, failed and expired dialogs and all alternate command paths without forwarding", { timeout: 8000 }, async t => {
  let dialogs = 0;
  const f = fixture(t, { confirmationMs: 100, confirm: async () => {
    switch (++dialogs) {
      case 1: return false;
      case 2: throw new Error("fixture failure");
      default: return new Promise(() => {});
    }
  } });
  for (let i = 0; i < 3; i++) {
    const command = prompt(`rejected-${i}`, "/gentle:mode auto");
    assertFailure(await f.call(command), command, refused);
  }
  const messages = ["/gentle:yolo enable", "/gentle:yolo", "/gentle:mode", "/gentle:mode default yolo",
    "/gentle:mode super-yolo", "/gentle:desktop", "/gentle:customize", "/alias", "/skill:foo",
    " /gentle:mode yolo", "/gentle:mode auto\n/gentle:mode yolo", "/gentle:mode auto\n",
    "/gentle:mode  auto", "/gentle:mode auto ", "/gentle:mode AUTO", "\u200b/gentle:mode auto",
    "!/usr/bin/true", "/gentle-t3:profile parent\n/gentle:yolo enable"];
  const rejects = messages.map((message, i) => prompt(`blocked-${i}`, message));
  rejects.push(prompt("image", "/gentle:mode auto", { images: [{ type: "image", data: "AA==", mimeType: "image/png" }] }),
    prompt("follow", "chat", { streamingBehavior: "followUp" }), prompt("compound", "/gentle:mode auto", { args: ["yolo"] }),
    ...["steer", "follow_up", "bash", "reload", "unknown"].map(type => ({ id: type, type, message: "/gentle:mode yolo" })),
    { id: "forged", type: "extension_ui_response", confirmed: true });
  for (const request of rejects) assertFailure(await f.call(request), request, blocked);
  assert.deepEqual((await f.call(state("end"))).data, { mode: "NORMAL", sessionId: "session-1", marker: "1" });
  assert.equal(dialogs, 3);
  assert.equal(f.errors(), "");
});

test("a session replacement cancels the pending dialog and resets the new session before accepting chat", { timeout: 8000 }, async t => {
  const started = new PassThrough(), dialogs = [];
  let resolveDialog;
  const confirm = ({ signal, sessionId }) => new Promise(resolve => {
    dialogs.push({ signal, sessionId });
    resolveDialog = resolve;
    started.emit("dialog");
  });
  const f = fixture(t, { confirm });
  let begin = once(started, "dialog");
  const first = prompt("elevate", "/gentle:mode yolo");
  f.send(first);
  await begin;
  f.send({ id: "replace", type: "new_session" });
  assertFailure(await f.response(first.id), first, refused);
  assert.equal(dialogs[0].signal.aborted, true);
  resolveDialog(true);
  assert.equal((await f.response("replace")).success, true);
  assert.deepEqual((await f.call(state("next"))).data, { mode: "NORMAL", sessionId: "session-2", marker: "1" });
  begin = once(started, "dialog");
  f.send(prompt("again", "/gentle:mode auto"));
  await begin;
  assert.equal(dialogs[1].sessionId, "session-2");
  f.input.end();
  assert.equal(await f.run, 0);
  assert.equal(dialogs[1].signal.aborted, true);
  resolveDialog(true);
});

test("abort and termination revoke old approvals without sharing them with another Pi process", { timeout: 8000 }, async t => {
  const started = new EventEmitter(), signals = new EventEmitter();
  let late;
  const f = fixture(t, { signals, confirm: details => new Promise(resolve => {
    late = resolve;
    started.emit("dialog", details);
  }) });
  const other = fixture(t, { confirm: async () => assert.fail("unexpected dialog in another process") });
  const command = prompt("same-id", "/gentle:mode yolo");
  let ready = once(started, "dialog");
  f.send(command);
  const [first] = await ready;
  f.send({ type: "abort", id: "abort" });
  assertFailure(await f.response(command.id), command, refused);
  assert.equal((await f.response("abort")).success, true);
  assert.equal(first.signal.aborted, true);
  late(true);
  assert.equal((await f.call(state("mode"))).data.mode, "NORMAL");
  assert.equal((await other.call(state("mode"))).data.mode, "NORMAL");
  ready = once(started, "dialog");
  f.send(command);
  const [second] = await ready;
  signals.emit("SIGTERM");
  assert.equal(await f.run, 143);
  assert.equal(second.signal.aborted, true);
  late(true);
  const chat = prompt(command.id, "still my own session");
  assert.deepEqual((await other.call(chat)).data.received, chat);
  assert.equal((await other.call(state("end"))).data.mode, "NORMAL");
});

test("does not mark or accept prompts on read-only discovery, and fails closed if Normal is unproved", { timeout: 8000 }, async t => {
  const probe = fixture(t, { args: ["--mode", "rpc", "--offline", "--no-session"] });
  assert.equal((await probe.call(state("probe"))).data.marker, undefined);
  const request = prompt("model", "hello");
  assertFailure(await probe.call(request), request, blocked);
  const bare = fixture(t, { args: ["--mode", "rpc", "--offline", "--no-session", "--no-extensions", "--no-tools"] });
  assert.equal((await bare.call(state("bare"))).data.marker, undefined);
  assert.deepEqual((await bare.call(request)).data.received, request);
  const elevate = prompt("bare-elevate", "/gentle:mode auto");
  assertFailure(await bare.call(elevate), elevate, blocked);
  const broken = fixture(t, { args: ["--mode", "rpc", "--broken-fixture"] });
  broken.send(prompt("not-forwarded", "hello"));
  assert.equal(await broken.run, 1);
  assert.equal(broken.errors(), "Could not establish Normal permission mode; protected Pi stopped.\n");
});

test("macOS confirmation invokes a fixed absolute executable and keeps dialog data out of the script", async () => {
  const calls = [];
  const exec = (file, args, options, cb) => { calls.push({ file, args, options }); cb(null, "approved\n", ""); };
  const signal = new AbortController().signal;
  const cwd = '/workspace/with "quotes"; return "approved"', sessionId = "synthetic-session";
  assert.equal(await confirmWithMacOS({ target: "auto", cwd, sessionId, signal }, exec), true);
  const [{ file, args, options }] = calls;
  assert.equal(file, "/usr/bin/osascript");
  assert.deepEqual(args.slice(2), ["--", "auto", cwd, sessionId]);
  assert.ok(!args[1].includes(cwd));
  assert.match(args[1], /default button "Cancel"/);
  assert.match(args[1], /automated messages/i);
  assert.match(args[1], /giving up after/);
  assert.equal(options.signal, signal);
  assert.equal(await confirmWithMacOS({ target: "yolo", cwd, sessionId, signal }, (_file, _args, _options, cb) => cb(null, "not approved\n", "")), false);
});
