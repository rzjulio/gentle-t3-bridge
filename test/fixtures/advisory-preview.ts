import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { registerBridge } from "../../src/index.ts";

// Only this offline extension exposes controls over Pi RPC. They are not human authorization.
export default function (pi: ExtensionAPI) {
  let force: string | undefined;
  pi.on("before_agent_start", event => {
    event.systemPromptOptions.sections.fixture_native = "Native prompt section stays intact.";
    if (force === "before") return { systemPrompt: "Fixture forced system prompt." };
  });
  const setPreview = registerBridge(pi, true);
  if (!setPreview) throw new Error("The offline preview control is unavailable");
  pi.on("before_agent_start", () => {
    if (force === "after") return { systemPrompt: "Fixture forced system prompt." };
  });
  pi.registerCommand("fixture-advisory-preview", {
    description: "Toggle the private offline advisory preview fixture.",
    async handler(args, ctx) {
      if (args === "on" || args === "off") setPreview(ctx, args === "on");
      else if (args === "force-before" || args === "force-after") force = args.slice(6);
      else if (args === "reload") await ctx.reload();
      else if (args.startsWith("tree ")) await ctx.navigateTree(args.slice(5), { summarize: false });
    },
  });
}
