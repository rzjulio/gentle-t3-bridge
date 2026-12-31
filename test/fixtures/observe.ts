import { appendFileSync } from "node:fs";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

export default function (pi: ExtensionAPI) {
  pi.on("tool_call", event => {
    if (event.toolName !== "subagent_run") return;
    appendFileSync(process.env.PROBE_TRACE!, JSON.stringify({ observed: event.input.task }) + "\n");
    if (event.input.agent === "probe_mapped" && event.input.task === "PROBE_CHILD_blocked") {
      return { block: true, reason: "Offline observer blocked dispatch" };
    }
  });
}
