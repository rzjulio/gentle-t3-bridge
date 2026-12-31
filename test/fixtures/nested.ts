import { appendFileSync } from "node:fs";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

export default function (pi: ExtensionAPI) {
  const text = (value: string) => ({ content: [{ type: "text" as const, text: value }], details: {} });
  const empty = { type: "object", properties: {}, additionalProperties: false } as const;
  pi.registerTool({
    name: "probe_capabilities", label: "Probe capabilities", description: "Offline capability double.",
    parameters: empty as never,
    async execute() { return text("probe-provider"); },
  });
  pi.registerTool({
    name: "probe_delegate", label: "Probe delegation", description: "Offline delegation double.",
    parameters: { ...empty, properties: { task: { type: "string" } }, required: ["task"] } as never,
    async execute(_id, args, signal) {
      if (signal?.aborted) throw signal.reason;
      appendFileSync(process.env.PROBE_TRACE!, JSON.stringify({ launch: "t3" }) + "\n");
      return text("T3 result: " + (args as { task: string }).task);
    },
  });
  pi.registerTool({
    name: "probe_model_only", label: "Probe model-only tool", description: "Not available to nested calls.",
    exposure: "model-only", parameters: empty as never,
    async execute() { throw new Error("Model-only tool unexpectedly executed"); },
  });
  pi.on("tool_call", event => {
    if (event.toolName === "probe_delegate" && event.input.task === "deny") {
      return { block: true, reason: "Fixture permission denied" };
    }
  });
  pi.registerTool({
    name: "probe_nested", label: "Probe nested calls", description: "Test-only nested call driver.",
    parameters: { ...empty, properties: { scenario: { type: "string" } }, required: ["scenario"] } as never,
    async execute(_id, args, signal, _update, ctx) {
      const { scenario } = args as { scenario: string };
      if (!ctx.tools || typeof ctx.executeTool !== "function") return text("Rejected: nested calls unavailable");
      const capabilities = await ctx.executeTool("probe_capabilities", {}, { signal });
      if (capabilities.isError) return text("Rejected: capabilities failed");
      const name = scenario === "missing" ? "probe_missing" : scenario === "model-only" ? "probe_model_only" : "probe_delegate";
      if (!ctx.tools.some(tool => tool.name === name)) return text("Rejected: target is not callable");
      const result = await ctx.executeTool(name, {
        task: scenario === "deny" ? "deny" : scenario === "invalid" ? { invalid: true } : "probe-nonce",
      }, { signal });
      if (result.isError) return text("Rejected: " + result.result.content.map(item => "text" in item ? item.text : "").join("\n"));
      return { ...result.result, details: {} };
    },
  });
}
