import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { realpathSync } from "node:fs";
import { isAbsolute } from "node:path";
import { promisify } from "node:util";
import type { ExtensionAPI, ExtensionToolContext } from "@earendil-works/pi-coding-agent";
import { object, observe, readReceipt, receiptEntry, requestIdPattern, type Receipt } from "./receipts.ts";

const exec = promisify(execFile);
const capabilities = "mcp__t3-code__orchestrator_capabilities";
const delegate = "mcp__t3-code__delegate_task";
const idPattern = /^[A-Za-z0-9_.:/-]{1,200}$/;

const failure = (text: string) => ({
  content: [{ type: "text" as const, text }], details: {}, isError: true,
});

function canonical(path: string | undefined): string | undefined {
  if (!path || !isAbsolute(path)) return;
  try { return realpathSync(path); } catch { return; }
}

function payload(result: unknown) {
  const wrapper = object(object(result)?.structuredContent);
  return object(wrapper?.structuredContent) ?? wrapper;
}

type Target = {
  providerInstanceId: string; model: string; driver?: string;
  options: Record<string, string | boolean>;
};

function parseTarget(stdout: string): Target | undefined {
  const [providerInstanceId, model, driver, ...fields] = stdout.trimEnd().split("\t");
  if (!providerInstanceId || !model || !idPattern.test(providerInstanceId) || !idPattern.test(model)
    || (driver !== undefined && !idPattern.test(driver))) return;
  const options = new Map<string, string | boolean>();
  for (const field of fields) {
    const match = /^([A-Za-z0-9_.:/-]{1,200})=(str|bool):([A-Za-z0-9_.:/-]{1,200})$/.exec(field);
    if (!match) return;
    const [, key, kind, value] = match;
    if (options.has(key) || (kind === "bool" && value !== "true" && value !== "false")) return;
    options.set(key, kind === "bool" ? value === "true" : value);
  }
  return { providerInstanceId, model, driver, options: Object.fromEntries(options) };
}

function eligible(catalog: ReturnType<typeof payload>, target: Target): boolean {
  if (object(catalog?.features)?.appOwnedSubagents !== true || !Array.isArray(catalog?.providers)) return false;
  const matches = catalog.providers.map(object).filter(provider => provider?.providerInstanceId === target.providerInstanceId);
  if (matches.length !== 1) return false;
  const [provider] = matches;
  if (provider?.canRunChildTask !== true || (target.driver !== undefined && provider.driverKind !== target.driver)
    || (catalog.inheritedProviderInstanceId !== target.providerInstanceId && provider.canRunCrossProviderChildTask !== true)
    || !Array.isArray(provider.models)) return false;
  const models = provider.models.map(object).filter(model => model?.id === target.model);
  if (models.length !== 1) return false;
  const declared = Array.isArray(models[0]?.options) ? models[0].options.map(object) : [];
  return Object.entries(target.options).every(([id, value]) => {
    const options = declared.filter(option => option?.id === id);
    return options.length === 1 && Array.isArray(options[0]?.values) && options[0].values.includes(value);
  });
}

export default function gentleT3Bridge(pi: ExtensionAPI): void {
  // Deployment comes from the operator's launch environment, not the project or tool input.
  const executable = canonical(process.env.GENTLE_T3_BRIDGE_BIN);
  const routes = process.env.GENTLE_T3_ROUTES ?? "";
  const profile = process.env.GENTLE_T3_PROFILE;
  const t3Path = canonical(process.env.T3_PI_MCP_EXTENSION_PATH);

  function trusted(ctx: ExtensionToolContext, name: string): boolean {
    if (!t3Path || !ctx.tools?.some(tool => tool.name === name)) return false;
    const registered = pi.getAllTools().filter(tool => tool.name === name);
    return registered.length === 1 && canonical(registered[0]?.sourceInfo?.path) === t3Path;
  }

  pi.registerTool({
    name: "gentle_t3_receipt",
    label: "Read saved T3 receipt",
    description: "Read a saved dispatch receipt in this Pi session. This is not current T3 task state and makes no T3 call.",
    parameters: {
      type: "object", additionalProperties: false, required: ["requestId"],
      properties: { requestId: { type: "string" } },
    } as never,
    async execute(_id, params, _signal, _update, ctx) {
      const { requestId } = params as { requestId?: unknown };
      if (typeof requestId !== "string" || !requestIdPattern.test(requestId)) {
        return failure("A valid bridge request ID is required.");
      }
      const receipt = readReceipt(ctx.sessionManager.getBranch(), ctx.sessionManager.getSessionId(), requestId);
      if (!receipt) return failure("No bridge receipt in this session for that request ID.");
      return {
        content: [{
          type: "text", text: "Saved receipt (not current task state): " + JSON.stringify(receipt),
        }],
        details: { gentleT3: receipt },
      };
    },
  });

  pi.registerTool({
    name: "gentle_t3_delegate",
    label: "Delegate through T3",
    description: "Run a bounded task via an explicitly configured role in T3. Does not intercept Gentle Shell subagents. Use only for authorized delegation.",
    parameters: {
      type: "object", additionalProperties: false, required: ["role", "task"],
      properties: {
        role: { type: "string", description: "Exact bridge role configured by the operator." },
        task: { type: "string", description: "Self-contained task authorized for the configured provider." },
      },
    } as never,
    reachesTools: () => [capabilities, delegate],
    async execute(_id, params, signal, _update, ctx) {
      const { role, task } = params as { role?: unknown; task?: unknown };
      if (typeof role !== "string" || !idPattern.test(role)
        || typeof task !== "string" || !task.trim() || task.length > 120_000) {
        return failure("A valid role and a bounded non-empty task are required.");
      }
      if (!executable || routes.length > 16 * 1024 || signal?.aborted) {
        return failure("Bridge executable or routing configuration is unavailable.");
      }

      let resolved: string;
      try {
        const output = await exec(executable, ["resolve", role], {
          signal, timeout: 2000, maxBuffer: 18 * 1024,
          env: { GENTLE_T3_ROUTES: routes, ...(profile === undefined ? {} : { GENTLE_T3_PROFILE: profile }) },
        });
        resolved = output.stdout;
      } catch (error) {
        const code = object(error)?.code;
        return failure(code === 2 ? "No route for the requested role."
          : code === 3 ? "Invalid or duplicate bridge route." : "Bridge route resolution failed.");
      }
      const target = parseTarget(resolved);
      if (!target) return failure("Bridge returned an invalid route.");
      const { providerInstanceId, model, options } = target;
      if (signal?.aborted || !trusted(ctx, capabilities) || !trusted(ctx, delegate)) {
        return failure("T3 host tool is unavailable or did not come from the expected T3 extension.");
      }

      const catalog = await ctx.executeTool(capabilities, { search: model }, { signal });
      if (catalog.isError) return { ...catalog.result, isError: true };
      if (!eligible(payload(catalog.result), target)) {
        return failure("The configured provider and model are not eligible for T3 delegation.");
      }
      if (signal?.aborted || !trusted(ctx, delegate)) {
        return failure("T3 host tool is unavailable or did not come from the expected T3 extension.");
      }
      const base: Receipt = {
        sessionId: ctx.sessionManager.getSessionId(), requestId: "gentle-t3:" + randomUUID(),
        role, providerInstanceId, requestedModel: model, state: "dispatching",
      };
      try {
        pi.appendEntry(receiptEntry, base);
      } catch {
        return failure("Could not record the bridge request. No child launched.");
      }

      // T3 owns authorization, task state, and cancellation. In particular, aborting
      // this nested wait does not establish that a previously accepted child stopped.
      const launch = await ctx.executeTool(delegate, {
        task, target: { providerInstanceId, model, options }, mode: "wait",
        timeoutMs: 40_000, clientRequestId: base.requestId,
      }, { signal }).catch(() => undefined);
      const receipt = observe(base, launch?.isError ? undefined : payload(launch?.result));

      let saved = false;
      try {
        if (ctx.sessionManager.getSessionId() === base.sessionId) {
          pi.appendEntry(receiptEntry, receipt);
          saved = true;
        }
      } catch { /* Native T3 remains the authority if the Pi session was disconnected. */ }

      const warning = receipt.state === "unconfirmed"
        ? `T3 did not confirm the requested route (${base.requestId}). Check T3 before retrying.`
        : !saved ? "The bridge could not save this outcome in Pi. Check task state in T3." : undefined;
      const content = [...(launch?.result.content ?? [])];
      if (warning) content.push({ type: "text", text: warning });
      return {
        ...launch?.result, content,
        details: { ...launch?.result.details, gentleT3: receipt },
        isError: !launch || launch.isError
          || ["unconfirmed", "failed", "cancelled", "interrupted"].includes(receipt.state),
      };
    },
  });
}
