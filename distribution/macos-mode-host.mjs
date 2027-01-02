import { execFile, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { realpathSync } from "node:fs";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const HOST = "GENTLE_SHELL_INTERACTIVE_HOST";
const BLOCKED = "Blocked by the macOS permission host.";
const REFUSED = "macOS confirmation was denied, expired, or unavailable. Mode unchanged.";
const NORMAL_FAILED = "Could not establish Normal permission mode; protected Pi stopped.";
const INTERNAL = "gentle-t3-host-";
const RECORD_LIMIT = 64 * 1024 * 1024; // Includes inline image data.
const SESSION_COMMANDS = new Set(["new_session", "switch_session", "fork"]);
const QUERY_COMMANDS = new Set(["get_state", "get_available_models", "get_commands", "get_entries",
  "get_messages", "get_last_assistant_text", "get_session_stats", "get_fork_messages"]);
const ELEVATIONS = new Map([["/gentle:mode auto", "auto"], ["/gentle:mode yolo", "yolo"]]);
const NORMAL = "/gentle:mode normal";
const text = value => typeof value === "string";
const object = value => value !== null && typeof value === "object" && !Array.isArray(value);
const allowedKeys = (value, ...keys) => Object.keys(value).every(key => keys.includes(key));
const optionalText = value => value === undefined || text(value);
const profile = /^\/gentle-t3:profile(?: [A-Za-z0-9_.:/-]{1,200})?(?![\s\S])/u;

const dialogSource = `on run argv
  set targetMode to item 1 of argv
  set workspaceName to item 2 of argv
  set sessionName to item 3 of argv
  set answer to display dialog ("Change Gentle Shell permissions to " & targetMode & "?" & return & return & "Workspace: " & workspaceName & return & "Pi session: " & sessionName & return & return & "Automated messages in this session can then use this mode. Confirm only if you intend to change permissions for this session.") with title "Gentle T3 Bridge · Permission change" buttons {"Cancel", "Enable"} default button "Cancel" cancel button "Cancel" with icon caution giving up after 25
  if gave up of answer then return "denied"
  if button returned of answer is "Enable" then return "approved"
  return "denied"
end run`;

export function confirmWithMacOS({ target, cwd, sessionId, signal }, exec = execFile) {
  if (!["auto", "yolo"].includes(target) || /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(cwd)) return Promise.resolve(false);
  return new Promise(resolve => {
    exec("/usr/bin/osascript", ["-e", dialogSource, "--", target, cwd, sessionId], {
      signal, timeout: 28_000, killSignal: "SIGKILL", maxBuffer: 4096, encoding: "utf8",
      // The dialog does not need T3's session environment.
      env: { PATH: "/usr/bin:/bin" },
    }, (error, stdout) => resolve(!error && stdout === "approved\n"));
  });
}

function validRequest(r) {
  if (!object(r) || !text(r.type) || (r.id !== undefined && (!text(r.id) || r.id.startsWith(INTERNAL)))) return false;
  const keys = (...fields) => allowedKeys(r, "id", "type", ...fields);
  if (QUERY_COMMANDS.has(r.type)) return r.type === "get_entries" ? keys("since") && optionalText(r.since) : keys();
  switch (r.type) {
    case "prompt":
      return keys("message", "streamingBehavior", "images") && text(r.message)
        && (r.streamingBehavior === undefined || r.streamingBehavior === "steer")
        && (r.images === undefined || (Array.isArray(r.images) && r.images.every(image => object(image)
          && allowedKeys(image, "type", "data", "mimeType") && image.type === "image"
          && text(image.data) && text(image.mimeType))));
    case "abort": return keys();
    case "new_session": return keys();
    case "switch_session": return keys("sessionPath") && text(r.sessionPath);
    case "fork": return keys("entryId") && text(r.entryId);
    case "set_model": return keys("provider", "modelId") && text(r.provider) && text(r.modelId);
    case "set_thinking_level": return keys("level") && text(r.level);
    case "set_session_name": return keys("name") && text(r.name);
    case "compact": return keys("customInstructions") && optionalText(r.customInstructions);
    case "extension_ui_response": return text(r.id) && Object.keys(r).length === 3 && (
      (keys("cancelled") && r.cancelled === true) || (keys("confirmed") && typeof r.confirmed === "boolean")
      || (keys("value") && text(r.value)));
    default: return false;
  }
}

function isControl(text) {
  // Guard prefix expansion without changing ordinary multiline text. Only exact
  // strings below can take the control path, even with trimmed/lookalike input.
  return /^[\/!]/u.test(text.normalize("NFKC").replace(/^[\p{White_Space}\p{Cc}\p{Cf}]+/u, ""));
}

export function runModeHost({ node, pi, args, cwd, env, input, output, errors,
  confirm = confirmWithMacOS, confirmationMs = 28_000, signals } = {}) {
  const childEnv = { ...env };
  delete childEnv[HOST];
  // T3 owns the launch arguments. Its offline/no-session inventory is read-only;
  // its no-extension helpers still get a guarded transport, but cannot set modes.
  const bare = args.includes("--no-extensions") && !args.some(arg => ["--extension", "-e"].includes(arg));
  const inventory = !bare && args.includes("--offline") && args.includes("--no-session");
  const interactive = !inventory && !bare;
  if (interactive) childEnv[HOST] = "1";
  const child = spawn(node, [pi, ...args], { cwd, env: childEnv, stdio: ["pipe", "pipe", "pipe"] });
  child.stderr.pipe(errors, { end: false });
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
  const nativeUI = new Map();
  let sessionId, pending, exchange, busy = interactive, stopping = false, exitStatus, graceful, force;
  let resolveExit;
  const done = new Promise(resolve => { resolveExit = resolve; });
  const write = (stream, value) => {
    if (!stream.write(JSON.stringify(value) + "\n") && stream.writableLength > RECORD_LIMIT) stop(1);
  };
  const reply = (request, error) => write(output, {
    type: "response", id: text(request?.id) ? request.id : undefined,
    command: text(request?.type) ? request.type : "invalid", success: false, error,
  });
  function cancelDialog(respond) {
    if (!pending) return;
    const { controller, request, timer } = pending;
    pending = undefined;
    clearTimeout(timer);
    controller.abort();
    if (respond) reply(request, REFUSED);
  }
  function stop(code, eof = false) {
    if (stopping) return;
    stopping = true;
    exitStatus = code;
    input.pause();
    cancelDialog(false);
    exchange?.finish(null);
    child.stdin.end();
    const terminate = () => {
      child.kill("SIGTERM");
      force = setTimeout(() => {
        child.kill("SIGKILL");
        child.stdout.destroy();
        child.stderr.destroy();
      }, 1000);
      force.unref();
    };
    if (eof) graceful = setTimeout(terminate, 750);
    else terminate();
  }
  const onSignal = Object.fromEntries([["SIGINT", 130], ["SIGTERM", 143], ["SIGHUP", 129]]
    .map(([signal, code]) => [signal, () => stop(code)]));
  for (const [signal, handler] of Object.entries(onSignal)) signals?.on(signal, handler);
  const streamError = () => stop(1);
  output.on("error", streamError);
  input.on("error", streamError);
  child.stdin.on("error", streamError);
  child.on("error", streamError);
  child.on("close", (code, signal) => {
    cancelDialog(!stopping);
    exchange?.finish(null);
    stopping = true;
    clearTimeout(graceful);
    clearTimeout(force);
    for (const [name, handler] of Object.entries(onSignal)) signals?.off(name, handler);
    input.pause();
    input.off("data", receive);
    input.off("end", onEnd);
    input.off("error", streamError);
    output.off("error", streamError);
    resolveExit(exitStatus ?? code ?? ({ SIGINT: 130, SIGTERM: 143, SIGHUP: 129 }[signal] ?? 1));
  });

  function askPi(request, proof) {
    return new Promise(resolve => {
      if (stopping) return resolve(null);
      const id = INTERNAL + randomUUID();
      const timer = setTimeout(() => exchange?.finish(null), 5000);
      exchange = { id, command: request.type, proof, proved: false, finish(result) {
        clearTimeout(timer);
        exchange = undefined;
        resolve(result);
      } };
      write(child.stdin, { ...request, id });
    });
  }
  lines.on("line", line => {
    let event;
    try { event = JSON.parse(line); } catch { return; }
    if (!object(event)) return;
    if (event.type === "extension_ui_request") {
      if (exchange?.proof && event.method === "notify" && event.message === exchange.proof) exchange.proved = true;
      if (text(event.id) && ["confirm", "select", "input", "editor"].includes(event.method)) {
        if (nativeUI.size >= 256) nativeUI.clear();
        nativeUI.set(event.id, event.method);
      }
    }
    if (event.type === "response" && text(event.id) && event.id.startsWith(INTERNAL)) {
      if (exchange?.id === event.id && exchange.command === event.command) {
        exchange.finish(exchange.proof && !exchange.proved ? null : event);
      }
      return;
    }
    write(output, event);
  });

  async function normal() {
    const reset = await askPi({ type: "prompt", message: NORMAL }, "Permissions: NORMAL");
    if (!reset?.success || stopping) return false;
    const state = await askPi({ type: "get_state" });
    if (!state?.success || !text(state.data?.sessionId) || !/^[A-Za-z0-9_-]{1,128}$/u.test(state.data.sessionId)) return false;
    sessionId = state.data.sessionId;
    return true;
  }
  function normalFailed() {
    errors.write(NORMAL_FAILED + "\n");
    stop(1);
  }
  async function change(request, target) {
    busy = true;
    const result = await askPi(request, `Permissions: ${target.toUpperCase()}`);
    if (stopping) return;
    if (!result?.success) {
      reply(request, "Pi did not confirm the requested permission mode; protected Pi stopped.");
      stop(1);
      return;
    }
    busy = false;
    write(output, { ...result, id: request.id });
  }
  async function replace(request) {
    busy = true;
    cancelDialog(true);
    nativeUI.clear();
    const result = await askPi(request);
    nativeUI.clear();
    if (stopping) return;
    // Even a failed switch may replace the native session.
    if (!result || (interactive && !await normal())) {
      if (!stopping) { reply(request, NORMAL_FAILED); normalFailed(); }
      return;
    }
    busy = false;
    write(output, { ...result, id: request.id });
  }
  function elevate(request, target) {
    if (pending) return reply(request, BLOCKED);
    const controller = new AbortController(), deadline = performance.now() + confirmationMs;
    const approval = { controller, request, timer: setTimeout(() => cancelDialog(true), confirmationMs) };
    pending = approval;
    Promise.resolve().then(() => !controller.signal.aborted
      && confirm({ target, cwd, sessionId, signal: controller.signal })).then(approved => {
      if (pending !== approval || stopping) return;
      if (approved !== true || performance.now() >= deadline) return cancelDialog(true);
      clearTimeout(approval.timer);
      pending = undefined;
      void change(request, target);
    }, () => { if (pending === approval) cancelDialog(true); });
  }
  function handle(request) {
    if (stopping) return;
    if (!validRequest(request)) return reply(request, BLOCKED);
    const { type } = request;
    if (inventory && type !== "abort" && !QUERY_COMMANDS.has(type)) return reply(request, BLOCKED);
    if (type === "extension_ui_response") {
      const method = nativeUI.get(request.id);
      if (!method || (request.cancelled !== true && !(method === "confirm" ? "confirmed" in request : "value" in request))) {
        return reply(request, BLOCKED);
      }
      nativeUI.delete(request.id);
    } else if (type === "abort") cancelDialog(true);
    else {
      if (busy) return reply(request, BLOCKED);
      if (SESSION_COMMANDS.has(type)) return void replace(request);
      if (type === "prompt" && isControl(request.message)) {
        if (!interactive || request.images !== undefined) return reply(request, BLOCKED);
        const target = ELEVATIONS.get(request.message);
        if (target) return elevate(request, target);
        if (request.message === NORMAL) { cancelDialog(true); return void change(request, "normal"); }
        if (request.message !== "/gentle:mode status" && !profile.test(request.message)) return reply(request, BLOCKED);
      }
    }
    write(child.stdin, request);
  }

  // Reject truncated records on EOF. Split only on LF, with a hard size cap
  // before assembling a line or parsing it. Pipe backpressure is bounded too.
  let chunks = [], bytes = 0;
  function receive(chunk) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    for (let start = 0; start < buffer.length && !stopping;) {
      const end = buffer.indexOf(10, start);
      const part = buffer.subarray(start, end === -1 ? undefined : end);
      bytes += part.length;
      if (bytes > RECORD_LIMIT) { stop(1); return; }
      chunks.push(part);
      if (end < 0) return;
      const line = Buffer.concat(chunks, bytes).toString("utf8");
      chunks = []; bytes = 0; start = end + 1;
      let record;
      try { record = JSON.parse(line); } catch { reply(null, BLOCKED); continue; }
      handle(record);
    }
  }
  const onEnd = () => stop(0, true);
  function listen() {
    if (!stopping) { input.on("end", onEnd); input.on("data", receive); }
  }
  if (interactive) void normal().then(ok => {
    if (stopping) return;
    if (!ok) normalFailed();
    else { busy = false; listen(); }
  });
  else listen();
  return done;
}

function isMain() {
  try { return realpathSync(process.argv[1]) === fileURLToPath(import.meta.url); } catch { return false; }
}

if (isMain()) {
  const [, , pi, ...args] = process.argv;
  const { stdin: input, stdout: output, stderr: errors, env } = process;
  if (args[0] === "--mode" && args[1] === "rpc" && !args.slice(2).some(arg => arg === "--mode" || arg.startsWith("--mode="))) {
    process.exitCode = await runModeHost({ node: process.execPath, pi, args, cwd: process.cwd(), env,
      input, output, errors, signals: process });
  } else {
    errors.write("The protected launcher requires T3's --mode rpc invocation.\n");
    process.exitCode = 1;
  }
}
