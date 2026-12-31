import { appendFileSync } from "node:fs";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

export default function (pi: ExtensionAPI) {
  const capabilities = "mcp__t3-code__orchestrator_capabilities";
  const delegate = "mcp__t3-code__delegate_task";
  const schema = { type: "object", additionalProperties: true } as never;
  const record = (data: object) => appendFileSync(process.env.PROBE_TRACE!, JSON.stringify(data) + "\n");
  const installedCodex = process.env.PROBE_HOST_VARIANT === "installed-codex";
  const response = (text: string, structuredContent: object) => ({
    content: [{ type: "text" as const, text }], details: {}, structuredContent,
  });
  pi.registerTool({
    name: capabilities, label: capabilities, description: "Fixture capability catalog.", parameters: schema,
    async execute(_id, params) {
      record({ capabilities: (params as { search: string }).search });
      const catalog = {
        inheritedProviderInstanceId: "parent-instance", features: { appOwnedSubagents: true },
        providers: [{
          providerInstanceId: "probe-instance", driverKind: "antigravity", canRunChildTask: true, canRunCrossProviderChildTask: true,
          models: [{ id: "probe-model", options: [
            { id: "thought_level", values: ["low", "high"] }, { id: "flag", values: [true, false] },
          ] }],
        }],
      };
      if (installedCodex) {
        catalog.inheritedProviderInstanceId = "gentle-shell";
        catalog.providers = [{
          providerInstanceId: "gentle-shell", driverKind: "pi", canRunChildTask: true, canRunCrossProviderChildTask: false,
          models: [{ id: "openai-codex/gpt-6.2-sol", options: [{ id: "thinking", values: ["low", "medium", "high"] }] }],
        }];
      }
      if (process.env.PROBE_HOST_VARIANT === "duplicate-provider") catalog.providers.push(catalog.providers[0]);
      if (process.env.PROBE_HOST_VARIANT === "duplicate-model") catalog.providers[0].models.push(catalog.providers[0].models[0]);
      if (process.env.PROBE_HOST_VARIANT === "deny-cross") catalog.providers[0].canRunCrossProviderChildTask = false;
      return response("fixture catalog", { structuredContent: catalog });
    },
  });
  if (process.env.PROBE_HOST_VARIANT !== "omit-delegate") pi.registerTool({
    name: delegate, label: delegate, description: "Fixture delegation.", parameters: schema,
    async execute(_id, params, signal) {
      const request = params as { task: string; target: { providerInstanceId: string; model: string; options: unknown }; clientRequestId: string };
      if (!request.target.options || typeof request.target.options !== "object" || Array.isArray(request.target.options)) {
        throw new Error("T3 target options must be an object");
      }
      if (request.task === "fixture-profile"
        && JSON.stringify(request.target.options) !== '{"thought_level":"low","flag":false}') {
        throw new Error("Configured options were not passed as their exact catalog types");
      }
      if (!request.clientRequestId.startsWith("gentle-t3:")) throw new Error("Missing request identity");
      record({ launch: "t3", task: request.task, provider: request.target.providerInstanceId, model: request.target.model,
        ...(installedCodex ? { options: request.target.options } : {}) });
      if (process.env.PROBE_HOST_VARIANT === "throw-after-accept") throw new Error("Synthetic lost response");
      if (request.task === "fixture-abort") {
        record({ nonce: "fixture-accepted" });
        await new Promise<void>(resolve => {
          if (signal?.aborted) resolve();
          else signal?.addEventListener("abort", () => resolve(), { once: true });
        });
        record({ nonce: "fixture-signal-aborted" });
        throw new Error("The wait ended without a T3 cancellation acknowledgement");
      }
      const base = {
        status: "completed", taskId: "fixture-task", childNodeId: "fixture-child",
        childThreadId: "fixture-thread", childRunId: "fixture-run",
        workState: "result_available", hasPendingChildRuns: false,
        providerInstanceId: "probe-instance", model: "probe-model", link: "t3://fixture-child",
        executedModel: "probe-model-high", hasPendingQuestion: false, pendingApproval: null, waitTimedOut: false,
        ...(installedCodex ? { providerInstanceId: "gentle-shell", model: "openai-codex/gpt-6.2-sol",
          executedModel: "openai-codex/gpt-6.2-sol" } : {}),
      };
      const outcome = {
        "fixture-wait": { ...base, status: "running", workState: "working", waitTimedOut: true,
          next: "Completion wakes this thread. Do not poll." },
        "fixture-approval": { ...base, status: "waiting", workState: "working",
          pendingApproval: { requestId: "fixture-approval", kind: "approval", runId: "fixture-run" } },
        "fixture-nested": { ...base, workState: "waiting_for_children", hasPendingChildRuns: true },
        "fixture-unknown": { status: "completed", taskId: "maybe-accepted" },
        "fixture-mismatch": { ...base, providerInstanceId: "other-instance" },
        "fixture-no-model": { ...base, executedModel: null },
        "fixture-cancelled": { ...base, status: "cancelled" },
        "fixture-failed": { ...base, status: "failed" },
      }[request.task] ?? base;
      return response("fixture result", { structuredContent: outcome });
    },
  });
  pi.on("tool_call", event => {
    if (event.toolName === delegate && event.input.task === "fixture-denied") {
      return { block: true, reason: "fixture host denial" };
    }
  });
}
