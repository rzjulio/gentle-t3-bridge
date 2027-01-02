import { appendFileSync } from "node:fs";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { createAssistantMessageEventStream, getCurrentSystemPrompt, getCurrentTools, type AssistantMessage } from "@earendil-works/pi-ai";

export default function (pi: ExtensionAPI) {
  let retryInjected = false;
  pi.registerProvider("offline-probe", {
    baseUrl: "http://127.0.0.1:1",
    apiKey: "offline-probe",
    api: "offline-probe",
    models: [{
      id: "scripted", name: "Scripted probe", reasoning: false, input: ["text"],
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      contextWindow: 32000, maxTokens: 1024,
    }],
    streamSimple(model, context, options) {
      const stream = createAssistantMessageEventStream();
      if (process.env.PROBE_CAPTURE_CONTEXT === "1") {
        appendFileSync(process.env.PROBE_TRACE!, JSON.stringify({ modelContext: {
          pid: process.pid,
          prompt: getCurrentSystemPrompt(context.messages),
          tools: getCurrentTools(context.messages).map(tool => tool.name).sort(),
          advisorySections: context.messages.filter(message => message.role === "system"
            && message.sections?.gentle_t3_advisory != null).length,
        } }) + "\n");
      }
      const user = context.messages.findLastIndex(message => message.role === "user");
      const content = context.messages[user]?.content;
      const prompt = typeof content === "string" ? content : Array.isArray(content)
        ? content.flatMap(item => item.type === "text" ? [item.text] : []).join("\n") : "";
      const encoded = prompt.match(/\bPROBE_B64 ([A-Za-z0-9_-]+)/)?.[1];
      const script = encoded ? Buffer.from(encoded, "base64url").toString("utf8")
        : prompt.startsWith("PROBE ") ? prompt.slice(6) : undefined;
      const turns = context.messages.slice(user + 1).filter(message => message.role === "toolResult");
      const call = script === undefined ? undefined : JSON.parse(script)[turns.length];
      const nonce = prompt.match(/PROBE_CHILD_[a-z0-9]+/)?.[0];
      const reply = script !== undefined
        ? turns.flatMap(turn => turn.content.flatMap(item => item.type === "text" ? [item.text] : [])).join("\n")
        : nonce ?? "Probe complete";
      if (nonce && script === undefined) {
        appendFileSync(process.env.PROBE_TRACE!, JSON.stringify({ nonce, pid: process.pid }) + "\n");
        if (prompt.includes("WAIT_FOR_ABORT") && !options?.signal?.aborted) {
          options?.signal?.addEventListener("abort", () => stream.end(), { once: true });
          return stream;
        }
      }
      if (encoded && !call) {
        appendFileSync(process.env.PROBE_TRACE!, JSON.stringify({
          parentPid: process.pid, tools: turns.map(turn => ({ name: turn.toolName, isError: turn.isError })),
        }) + "\n");
      }
      const message: AssistantMessage = {
        role: "assistant", api: model.api, provider: model.provider, model: model.id,
        content: call
          ? [{ type: "toolCall", id: "probe-" + turns.length, name: call.name, arguments: call.args }]
          : [{ type: "text", text: reply }],
        stopReason: call ? "toolUse" : "stop", timestamp: Date.now(),
        usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0,
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
      };
      if (prompt === "PROBE_RETRY" && !retryInjected) {
        retryInjected = true;
        const error = { ...message, content: [], stopReason: "error" as const, errorMessage: "503 Service Unavailable" };
        stream.push({ type: "error", reason: "error", error });
        stream.end();
        return stream;
      }
      stream.push({ type: "start", partial: message });
      const block = message.content[0];
      if (block.type === "text") {
        stream.push({ type: "text_start", contentIndex: 0, partial: message });
        stream.push({ type: "text_delta", contentIndex: 0, delta: block.text, partial: message });
        stream.push({ type: "text_end", contentIndex: 0, content: block.text, partial: message });
      }
      stream.push({ type: "done", reason: call ? "toolUse" : "stop", message });
      stream.end();
      return stream;
    },
  });
}
