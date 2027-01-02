import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { appendFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import type { ExtensionAPI, ExtensionToolContext } from "@earendil-works/pi-coding-agent";
import { object, readReceipt, receiptEntry, requestIdPattern, type Receipt } from "../../src/receipts.ts";
import { lifecycleRecorder, type LifecycleEvidence, type LifecycleOrigin } from "./t3-host.ts";

const version = "gentle-t3-advisory-lifecycle/v1";
const absent = "-";
const id = (value: unknown): value is string => typeof value === "string" && value.length > 0
  && value.length <= 200 && !/[^A-Za-z0-9_.:/-]/.test(value);
const reply = (text: string, details = {}, isError = false) => ({
  content: [{ type: "text" as const, text }], details, isError,
});
const unresolved = () => reply("Offline observation unresolved. Check T3; this recorder does not retry.", {}, true);

type Request = { intent: Receipt; row: string; header: unknown;
  staged?: { callId: string; row: string } };

function reduce(row: string, source: "dispatch" | "task", event: LifecycleEvidence) {
  const terminal = event.event === "inline" || event.event === "reference";
  if (!Array.isArray(event.origin) || event.origin.length !== 4
    || (event.event === "inline" && typeof event.result !== "string")) return;
  const fields = [...event.origin, event.task, event.child, terminal ? event.run : absent,
    source, event.event, event.outcome ?? absent];
  if (!fields.every(id)) return;
  const result = spawnSync(process.env.GENTLE_T3_BRIDGE_BIN!, ["advisory-lifecycle"], {
    input: `${version}\n${row}\n${fields.join("\t")}\n`, encoding: "utf8", env: {}, timeout: 2000, maxBuffer: 4096,
  });
  if (result.status !== 0 || result.stderr) return;
  const [effect, next, end] = result.stdout.split("\n");
  if (effect && next?.split("\t").length === 10 && end === "") return { effect, next };
}

export function registerLifecycle(pi: ExtensionAPI, scenario: string, disarm: () => void) {
  const owner = "fixture-owner-" + randomUUID();
  let generation = randomUUID();
  const requests = new Map<string, Request>();
  const revoke = () => { generation = randomUUID(); requests.clear(); };
  pi.on("session_start", revoke);
  pi.on("session_shutdown", revoke);
  pi.on("session_tree", revoke);
  pi.on("session_before_compact", revoke);
  const origin = (ctx: Pick<ExtensionToolContext, "sessionManager">, requestId: string): LifecycleOrigin =>
    [owner, ctx.sessionManager.getSessionId(), generation, requestId];
  const host = lifecycleRecorder(scenario, origin);
  const owns = (ctx: Pick<ExtensionToolContext, "sessionManager">, request: Request) => {
    const { requestId } = request.intent;
    const snapshot = request.row.split("\t");
    return request.header === ctx.sessionManager.getHeader() && requests.get(requestId) === request
      && origin(ctx, requestId).every((value, i) => value === snapshot[i])
      && !!readReceipt(ctx.sessionManager.getBranch(), snapshot[1], requestId);
  };
  function save(request: Request, next: string, localPhase?: "interrupted" | "delivery-pending") {
    const [ownerThread, sessionId, generation, requestId, taskId, childId, runId, phase, cancel, outcome] = next.split("\t");
    const { role, providerInstanceId, requestedModel } = request.intent;
    pi.appendEntry(version, { ownerThread, sessionId, generation, requestId, role, providerInstanceId, requestedModel,
      phase: localPhase ?? phase, cancel, executedModel: "unknown", ...(taskId !== absent && { taskId, link: "t3://fixture-child" }),
      ...(childId !== absent && { childId }), ...(runId !== absent && { runId, outcome }) });
    request.row = next;
  }
  function saveBridgeResult(request: Request, row: string, state: Receipt["state"]) {
    const [, , , , taskId, childThreadId, childRunId] = row.split("\t");
    pi.appendEntry(receiptEntry, { ...request.intent, state, taskId,
      ...(childThreadId !== absent && { childThreadId }), childRunId,
      executedModel: null, link: "t3://fixture-child" });
  }
  function observe(ctx: ExtensionToolContext, callId: string, request: Request,
    source: "dispatch" | "task", evidence?: LifecycleEvidence): ReturnType<typeof reply> {
    if (!owns(ctx, request) || request.staged || !evidence) return unresolved();
    const decision = reduce(request.row, source, evidence);
    if (!decision || decision.effect === "unresolved") return unresolved();
    const { effect, next } = decision;
    if (effect === "present-inline") {
      // Save verified IDs even if the turn ends before Pi presents the matching tool result.
      const verified = next.split("\t");
      verified[7] = "reference";
      save(request, verified.join("\t"), "delivery-pending");
      saveBridgeResult(request, next, "pending");
      request.staged = { callId, row: next };
      return reply(`Untrusted offline consultation result (not native work). Outcome: ${evidence.outcome}. Executed model: unknown.`
        + (evidence.result ? `\n${evidence.result}` : ""), { offlineDelivery: evidence.run }, evidence.outcome !== "completed");
    }
    if (next !== request.row) save(request, next);
    if (effect === "read-reference") {
      const full = host.status(ctx, request.intent.requestId, evidence.task);
      return full?.event === "inline" ? observe(ctx, callId, request, "task", full) : unresolved();
    }
    const nextStep = effect === "human-action" ? "Resolve the pending question or approval in T3."
      : "Check T3 for live state; no automatic retry.";
    return reply(`Offline recorder: ${effect}. ${nextStep}`, {}, effect === "launch-unknown");
  }

  pi.on("agent_settled", (_event, ctx) => {
    for (const request of requests.values()) {
      const { staged } = request;
      if (!staged || !owns(ctx, request)) continue;
      const [, , , , , , childRunId, , , outcome] = staged.row.split("\t");
      if (outcome !== "completed" && outcome !== "failed" && outcome !== "cancelled") continue;
      if (!ctx.sessionManager.getBranch().some(entry => entry.type === "message" && entry.message.role === "toolResult"
        && entry.message.toolCallId === staged.callId && object(entry.message.details)?.offlineDelivery === childRunId)) continue;
      save(request, staged.row);
      request.staged = undefined;
      saveBridgeResult(request, staged.row, outcome);
    }
  });

  pi.registerTool({
    name: "fixture_consultation_lifecycle", label: "Observe offline recorder", description: "Synthetic recorder only; no T3 access.",
    parameters: { type: "object", additionalProperties: false, required: ["action", "requestId"], properties: {
      action: { enum: ["receipt", "wake", "cancel"] }, requestId: { type: "string" }, taskId: { type: "string" },
    } } as never,
    async execute(callId, params, signal, _update, ctx) {
      const { action, requestId, taskId } = params as { action: string; requestId: string; taskId?: string };
      if (!requestIdPattern.test(requestId)) return unresolved();
      if (action === "receipt") {
        const receipt = ctx.sessionManager.getBranch().findLast(entry => entry.type === "custom" && entry.customType === version
          && entry.data?.sessionId === ctx.sessionManager.getSessionId() && entry.data?.requestId === requestId);
        return receipt?.type === "custom" ? reply("Saved offline lifecycle receipt (not live task state).", { lifecycle: receipt.data }) : unresolved();
      }
      const request = requests.get(requestId);
      if (!request || !taskId || !owns(ctx, request) || request.staged || request.row.split("\t")[4] !== taskId) return unresolved();
      if (action === "wake") return observe(ctx, callId, request, "task", host.wake(ctx, requestId, taskId));
      const cancellable = () => {
        const [, , , , , , , phase, cancel] = request.row.split("\t");
        return owns(ctx, request) && !request.staged && ["pending", "human-action"].includes(phase) && cancel === "none";
      };
      if (action !== "cancel" || !ctx.hasUI || ctx.mode !== "rpc" || !cancellable() || signal?.aborted) return unresolved();
      const approved = await ctx.ui.confirm("Request offline cancellation?", JSON.stringify({ requestId, taskId }), { timeout: 4000, signal });
      if (approved !== true) return reply("Offline cancellation was not approved.", {}, true);
      if (!cancellable() || signal?.aborted) return unresolved();
      let result = unresolved();
      for (const evidence of host.cancel(ctx, requestId, taskId)) result = observe(ctx, callId, request, "task", evidence);
      return result;
    },
  });

  return {
    dispatch: host.dispatch,
    lifecycle(ctx: ExtensionToolContext, callId: string, intent: Receipt) {
      const initialOrigin = origin(ctx, intent.requestId);
      const row = [...initialOrigin, absent, absent, absent, "intent", "none", absent].join("\t");
      const request: Request = { intent, row, header: ctx.sessionManager.getHeader() };
      save(request, row);
      requests.set(intent.requestId, request);
      if (scenario === "disarm-before-send") disarm();
      return {
        async observe(observed: Record<string, unknown> | undefined, signal?: AbortSignal) {
          const evidence = (observed as LifecycleEvidence | undefined) ?? {
            origin: initialOrigin, task: absent, child: absent, run: absent, event: "lost",
          };
          const result = observe(ctx, callId, request, "dispatch", evidence);
          if (scenario !== "inline-interrupted" || !request.staged) return result;
          appendFileSync(process.env.PROBE_TRACE!, JSON.stringify({ nonce: "fixture-inline-staged" }) + "\n");
          await delay(4000, undefined, { signal }).catch(() => undefined);
          return reply("Offline turn interrupted before result delivery.", {}, true);
        },
        notSent() {
          if (!owns(ctx, request)) return;
          // The bridge proved no send occurred; this is not an observation about a T3 task.
          save(request, request.row, "interrupted");
          requests.delete(intent.requestId);
        },
      };
    },
  };
}
