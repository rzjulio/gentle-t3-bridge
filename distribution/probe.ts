import { existsSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

function gentleRoot(path: string | undefined) {
  if (!path) return;
  try {
    for (let dir = dirname(realpathSync(path)); dir !== dirname(dir); dir = dirname(dir)) {
      const manifest = join(dir, "package.json");
      if (existsSync(manifest) && JSON.parse(readFileSync(manifest, "utf8")).name === "gentle-pi") return dir;
    }
  } catch { /* Unidentifiable extensions are not accepted as Gentle Shell. */ }
}

export default function probe(pi: ExtensionAPI) {
  pi.on("session_start", (_event, ctx) => {
    const agent = process.env.PI_CODING_AGENT_DIR;
    const tool = pi.getAllTools().find(tool => tool.name === "subagent_run");
    const gentlePackage = gentleRoot(tool?.sourceInfo.path);
    const models = ctx.modelRegistry.getAvailable()
      .filter(model => model.provider === "openai-codex")
      .map(model => model.provider + "/" + model.id);
    const node = realpathSync(process.execPath);
    const cli = process.argv[1];
    if (!agent || !cli || /[\r\n]/.test(node)) return;
    writeFileSync(new URL("./node-path", import.meta.url), node + "\n", { mode: 0o600 });
    writeFileSync(new URL("./discovery.json", import.meta.url), JSON.stringify({
      node, pi: realpathSync(cli), agent: realpathSync(agent), gentleLoaded: !!gentlePackage, gentlePackage, models,
    }), { mode: 0o600 });
  });
}
