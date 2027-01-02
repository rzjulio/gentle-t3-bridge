import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { ExtensionAPI, ExtensionToolContext } from "@earendil-works/pi-coding-agent";
import { registerBridge } from "../../src/index.ts";
import { registerHost } from "./t3-host.ts";
import { registerLifecycle } from "./advisory-lifecycle.ts";
import { object, profileEntry, readReceipt } from "../../src/receipts.ts";

// Loaded only in the sandboxed Pi fixture; RPC answers here are not human proof.
export default function (pi: ExtensionAPI) {
  let setMode: ((mode: "off" | "manual" | "confirm") => void) | undefined;
  const lifecycle = process.env.PROBE_LIFECYCLE
    ? registerLifecycle(pi, process.env.PROBE_LIFECYCLE, () => setMode?.("off")) : undefined;
  let scenario = process.env.PROBE_CONFIRM_SCENARIO ?? "";
  let approvedOutbound: string | undefined;
  let drifted = false;
  const host = Object.freeze({
    origin: fileURLToPath(import.meta.url),
    workspace: realpathSync(process.cwd()),
    task: "Compare 2 and 7.\nReturn the larger value.",
    lifecycle: lifecycle?.lifecycle,
    async confirm(ctx: ExtensionToolContext, preview: string, signal?: AbortSignal) {
      const approved = await ctx.ui.confirm("Approve one offline consultation?", preview, {
        timeout: scenario === "timeout" ? 100 : 4000, signal,
      });
      if (approved !== true) return false;
      approvedOutbound = JSON.stringify(JSON.parse(preview).outbound);
      if (scenario === "revoke") { setMode?.("off"); setMode?.("confirm"); }
      if (scenario === "profile") pi.appendEntry(profileEntry, { sessionId: ctx.sessionManager.getSessionId(), profile: "ultra" });
      if (scenario === "leaf") pi.appendEntry("fixture-branch-head", {});
      if (scenario === "disable-tool") pi.setActiveTools(pi.getActiveTools().filter(name => name !== "fixture_consultation_record"));
      drifted = true;
      return true;
    },
  });
  const alternate = Object.freeze({ ...host, task: "This is not the text that was approved." });
  const untrusted = Object.freeze({ ...host, origin: fileURLToPath(new URL("./t3-host.ts", import.meta.url)) });
  registerHost(pi, ({ clientRequestId, ...outbound }, ctx) => {
    const matches = approvedOutbound === JSON.stringify(outbound);
    approvedOutbound = undefined;
    const session = ctx.sessionManager;
    const intent = typeof clientRequestId === "string"
      ? object(readReceipt(session.getBranch(), session.getSessionId(), clientRequestId)) : undefined;
    return matches && intent?.state === "dispatching" && intent.source === "offline-recorder";
  }, () => scenario === "catalog-drift" && drifted ? "deny-cross" : process.env.PROBE_HOST_VARIANT, lifecycle?.dispatch);
  registerBridge(pi, false, {
    setControl: control => { setMode = control; },
    recorder: () => scenario === "unsupported" ? undefined : scenario === "untrusted" ? untrusted
      : scenario === "content" && drifted ? alternate : host,
  });
  pi.on("session_start", () => { if (scenario === "no-ui") setMode?.("confirm"); });
  pi.on("tool_call", event => {
    if (event.toolName !== "fixture_consultation_record") return;
    if (scenario === "rewrite") event.input.task = alternate.task;
  });
  pi.registerTool({
    name: "fixture_concurrent_consultation", label: "Run concurrent probes", description: "Test-only duplicate probe.",
    parameters: { type: "object", additionalProperties: false } as never,
    async execute(_id, _params, signal, _update, ctx) {
      const results = await Promise.all([0, 1].map(() => ctx.executeTool("gentle_t3_delegate", {
        role: "external-research", task: host.task,
      }, { signal })));
      return { content: results.flatMap(item => item.result.content), details: { errors: results.map(item => item.isError) } };
    },
  });
  pi.registerCommand("fixture-consultation-tree", {
    description: "Navigate the test session tree.",
    async handler(args, ctx) {
      if (args === "reload") await ctx.reload();
      else await ctx.navigateTree(args, { summarize: false });
    },
  });
  pi.registerCommand("fixture-advisory-confirmation", {
    description: "Select an offline consultation test scenario; never use with live data.",
    async handler(args) {
      scenario = args;
      drifted = false;
      approvedOutbound = undefined;
      setMode?.(args === "off" || args === "manual" ? args : "confirm");
    },
  });
}
