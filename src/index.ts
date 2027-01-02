import { execFile, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync, realpathSync } from "node:fs";
import { basename, dirname, isAbsolute, join } from "node:path";
import { promisify } from "node:util";
import type { ExtensionAPI, ExtensionContext, ExtensionToolContext } from "@earendil-works/pi-coding-agent";
import { getCurrentTools } from "@earendil-works/pi-ai";
import {
  configEntry, object, observe, profileEntry, readProfileOverride, readReceipt, readSessionConfig, receiptEntry,
  requestIdPattern, type Receipt, type SessionConfig,
} from "./receipts.ts";

const exec = promisify(execFile);
const capabilities = "mcp__t3-code__orchestrator_capabilities";
const delegate = "mcp__t3-code__delegate_task";
const bridgeDelegate = "gentle_t3_delegate";
const advisorySection = "gentle_t3_advisory";
const advisoryRole = "external-research";
const recorderCatalog = "fixture_consultation_catalog";
const recorderTool = "fixture_consultation_record";
const unsupportedConsultation = "Confirmed consultation is unavailable: no supported full-text confirmation and confined access.";
const idPattern = /^[A-Za-z0-9_.:/-]{1,200}$/;
const dynamicParentProfile = "@parent";
const configuredParentProfile = "@saved-parent";

const failure = (text: string) => ({
  content: [{ type: "text" as const, text }], details: {}, isError: true,
});

async function confirm(ctx: Pick<ExtensionContext, "hasUI" | "ui">, title: string, message: string, signal?: AbortSignal) {
  if (!ctx.hasUI || signal?.aborted) return false;
  try { return await ctx.ui.confirm(title, message, { timeout: 30_000, signal }) === true; } catch { return false; }
}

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
  options?: Record<string, string | boolean>;
};

function configuredProfiles(routes: string): string[] {
  const [first, ...rows] = routes.split(/\r?\n/);
  if (first !== "gentle-t3-routes/v1") return [];
  const profiles = new Set<string>();
  for (const row of rows) {
    const value = row.split("\t", 1)[0];
    if (value && idPattern.test(value)) profiles.add(value);
  }
  return [...profiles];
}

function configuredRole(routes: string, role: string): boolean {
  const lines = routes.split(/\r?\n/);
  const versioned = lines[0] === "gentle-t3-routes/v1";
  const rows = versioned ? lines.slice(1) : lines;
  return rows.some(row => row.split("\t")[versioned ? 1 : 0] === role);
}

function inheritedTarget(catalog: ReturnType<typeof payload>): Target | undefined {
  const providerInstanceId = catalog?.inheritedProviderInstanceId;
  const model = catalog?.inheritedModel;
  if (typeof providerInstanceId !== "string" || !idPattern.test(providerInstanceId)
    || typeof model !== "string" || !idPattern.test(model)) return;
  return { providerInstanceId, model };
}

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
  return Object.entries(target.options ?? {}).every(([id, value]) => {
    const options = declared.filter(option => option?.id === id);
    return options.length === 1 && Array.isArray(options[0]?.values) && options[0].values.includes(value);
  });
}

export default function gentleT3Bridge(pi: ExtensionAPI): void {
  registerBridge(pi);
}

type AdvisoryMode = "off" | "manual" | "confirm";
type OfflineRecorder = Readonly<{
  origin: string; workspace: string; task: string;
  confirm(ctx: ExtensionToolContext, preview: string, signal?: AbortSignal): Promise<boolean>;
  lifecycle?(ctx: ExtensionToolContext, callId: string, intent: Receipt): {
    observe(observation: ReturnType<typeof payload>, signal?: AbortSignal):
      ReturnType<typeof failure> | Promise<ReturnType<typeof failure>>;
    notSent(): void;
  };
}>;
type OfflineControls = {
  setControl(setMode: (mode: AdvisoryMode) => void): void;
  recorder(): OfflineRecorder | undefined;
};

// No settings, tools, or commands enable consultation. This seam is for the disposable recorder only.
export function registerBridge(pi: ExtensionAPI, withPreview = false, offline?: OfflineControls) {
  let policy: { mode: AdvisoryMode } = { mode: "manual" };
  let consultationInFlight = false;
  const unsettledConsultations = new WeakSet<object>();
  const setMode = (mode: AdvisoryMode) => { policy = { mode }; };
  offline?.setControl(setMode);
  if (offline) {
    pi.on("session_start", () => setMode("manual"));
    pi.on("session_shutdown", () => setMode("manual"));
    const revoke = () => { if (policy.mode === "confirm") setMode("off"); };
    pi.on("session_tree", revoke);
    pi.on("session_before_compact", revoke);
  }
  // Deployment comes from the operator's launch environment, not the project or tool input.
  const executable = canonical(process.env.GENTLE_T3_BRIDGE_BIN);
  const launchRoutes = process.env.GENTLE_T3_ROUTES;
  const launchProfile = process.env.GENTLE_T3_PROFILE;
  const managedRoot = canonical(process.env.GENTLE_T3_MANAGED_ROOT);
  const t3Path = canonical(process.env.T3_PI_MCP_EXTENSION_PATH);
  const sessionGlobalConfigs = new WeakMap<object, SessionConfig>();
  let previewHeader: object | undefined;
  let previewProfile: string | undefined;
  let advisoryStart: { forceSystemPrompt?: string } | undefined;
  const previewing = (ctx: Pick<ExtensionContext, "sessionManager">) =>
    previewHeader !== undefined && previewHeader === ctx.sessionManager.getHeader();

  function managedInstallRoot(): string | undefined {
    if (managedRoot) return managedRoot;
    if (launchRoutes !== undefined || launchProfile !== undefined) return;
    if (executable && basename(dirname(executable)) === "bin") {
      const candidate = dirname(dirname(executable));
      try {
        const record = object(JSON.parse(readFileSync(join(candidate, "installation.json"), "utf8")));
        if (record?.owner === "gentle-t3-bridge/v1" && record.root === candidate) return candidate;
      } catch { /* Environment-based installations are not managed by the installer. */ }
    }
  }

  function readGlobalConfig(): SessionConfig | undefined {
    let config = { routes: launchRoutes ?? "", profile: launchProfile };
    const root = managedInstallRoot();
    if (root) {
      try {
        config = {
          routes: readFileSync(join(root, "routes.tsv"), "utf8"),
          profile: readFileSync(join(root, "profile"), "utf8").trimEnd(),
        };
      } catch {
        return;
      }
    }
    return config;
  }

  function sessionLineage(ctx: Pick<ExtensionContext, "sessionManager">): (Set<string> & { legacySource?: string }) | undefined {
    const header = ctx.sessionManager.getHeader();
    if (!header || typeof header.id !== "string" || !header.id) return;
    let owner = header.id;
    const current = new Set([owner]);
    const ids = new Set(current);
    const paths = new Set([ctx.sessionManager.getSessionFile()]);
    const entries = ctx.sessionManager.getEntries();
    let parent = header.parentSession;
    const markers = entries.filter(entry => entry.type === "custom"
      && [configEntry, profileEntry].includes(entry.customType));
    const marker = object(object(markers[0])?.data);
    const legacy = parent !== undefined && (!markers.length || (markers.length === 1 && markers[0]?.type === "custom"
      && markers[0].customType === profileEntry && marker?.sessionId === header.id && marker.profile === null))
      ? Object.assign(new Set(current), { legacySource: parent }) : undefined;
    while (parent !== undefined) {
      if (typeof parent !== "string" || !isAbsolute(parent) || paths.has(parent)) return;
      paths.add(parent);
      const own = new Set([owner]);
      let ancestor: Record<string, unknown> | undefined;
      try {
        // Older forks could bind their own checkpoint to a missing ancestor, not the direct parent.
        if (readSessionConfig(entries, current)?.forkSource === parent
          && readProfileOverride(entries, current) !== undefined) return current;
        if (owner !== header.id && readSessionConfig(entries, own)?.forkSource === parent
          && readProfileOverride(entries, own) !== undefined) return ids;
        ancestor = object(JSON.parse(readFileSync(parent, "utf8").split("\n", 1)[0]));
      } catch (error) {
        const code = object(error)?.code;
        if (error instanceof SyntaxError || code === "ENOENT" || code === "EACCES" || code === "EPERM") return legacy;
        return;
      }
      if (ancestor?.type !== "session" || typeof ancestor.id !== "string" || !ancestor.id || ids.has(ancestor.id)
        || (ancestor.parentSession !== undefined && typeof ancestor.parentSession !== "string")) return;
      owner = ancestor.id;
      ids.add(owner);
      parent = ancestor.parentSession;
    }
    return legacy ?? ids;
  }

  function saveSessionConfig(sessionId: string, config: SessionConfig, forkSource?: string) {
    pi.appendEntry(configEntry, {
      sessionId, routes: config.routes, profile: config.profile ?? null,
      ...(forkSource ? { forkSource } : {}),
    });
  }

  function routeTableStatus(config: SessionConfig, executable: string) {
    const env = { GENTLE_T3_ROUTES: config.routes,
      ...(config.profile === undefined ? {} : { GENTLE_T3_PROFILE: config.profile }) };
    return Buffer.byteLength(config.routes) > 16 * 1024 || Object.values(env).some(value => value.includes("\0"))
      ? 3 : spawnSync(executable, ["resolve", "bridge-config-check"], { env, timeout: 2000 }).status;
  }

  function sessionConfig(ctx: Pick<ExtensionContext, "sessionManager">, onInvalid?: () => void): SessionConfig | undefined {
    const header = ctx.sessionManager.getHeader();
    if (!header || !executable) return;
    const memory = sessionGlobalConfigs.get(header);
    if (memory) return memory;
    const lineage = sessionLineage(ctx);
    if (!lineage) return;
    let config: SessionConfig | undefined;
    try {
      config = readSessionConfig(ctx.sessionManager.getEntries(), lineage);
    } catch {
      return;
    }
    const saved = config;
    const global = readGlobalConfig();
    config ??= global;
    if (!config) return;
    let status = routeTableStatus(config, executable);
    // Repair only an unreadable table, never a valid pinned table or a different active profile.
    if (status === 3 && saved?.profile !== undefined && global?.profile === saved.profile
      && configuredProfiles(saved.routes).includes(saved.profile)) {
      status = routeTableStatus(global, executable);
      config = global;
    }
    if (status === 3) onInvalid?.();
    if (status !== 0 && status !== 2) return;
    if (config !== saved) {
      try {
        if (lineage.legacySource && readProfileOverride(ctx.sessionManager.getEntries(), lineage) === undefined)
          saveProfileOverride(header.id, null);
        saveSessionConfig(header.id, config, lineage.legacySource ?? saved?.forkSource);
      } catch {
        return;
      }
    }
    sessionGlobalConfigs.set(header, config);
    return config;
  }

  function displayProfile(value: string | undefined): string {
    return value === dynamicParentProfile ? "parent" : value ?? "default";
  }

  function profileOptions(config: { routes: string }) {
    const configured = configuredProfiles(config.routes);
    return [...configured.filter(value => value !== "parent"), "parent",
      ...(configured.includes("parent") ? [configuredParentProfile] : [])];
  }

  function requestedProfile(
    input: string,
    config: { routes: string },
  ): string | undefined {
    if (input === "parent") return dynamicParentProfile;
    if (input === configuredParentProfile && configuredProfiles(config.routes).includes("parent")) return "parent";
    return configuredProfiles(config.routes).includes(input) ? input : undefined;
  }

  function profileState(
    ctx: Pick<ExtensionContext, "sessionManager">,
    config?: ReturnType<typeof readGlobalConfig>,
  ) {
    const sessionId = ctx.sessionManager.getSessionId();
    config ??= sessionConfig(ctx);
    if (!sessionId || !config) return;
    const lineage = sessionLineage(ctx);
    if (!lineage) return;
    let savedOverride: ReturnType<typeof readProfileOverride>;
    try {
      savedOverride = readProfileOverride(ctx.sessionManager.getEntries(), lineage);
    } catch {
      return;
    }
    const override = savedOverride ?? undefined;
    const options = profileOptions(config);
    if (override !== undefined && override !== dynamicParentProfile && !options.includes(override)) return;
    const globalProfile = config.profile ?? "default";
    return {
      sessionId, global: displayProfile(globalProfile),
      effective: displayProfile(override ?? globalProfile),
      override: override === undefined ? undefined : displayProfile(override),
      available: options, dynamicParent: override === dynamicParentProfile,
    };
  }

  function refreshPreviewProfile(ctx: Pick<ExtensionContext, "sessionManager">) {
    previewProfile = undefined;
    if (!previewing(ctx) || !executable) return;
    const config = sessionConfig(ctx);
    if (!config) return;
    const state = profileState(ctx, config);
    if (!state || state.dynamicParent) return;
    // Check the configured role in Rust only on preview activation or profile changes.
    const selected = state.effective === "default" && config.profile === undefined ? undefined : state.effective;
    const result = spawnSync(executable, ["resolve", advisoryRole], {
      env: { GENTLE_T3_ROUTES: config.routes, ...(selected === undefined ? {} : { GENTLE_T3_PROFILE: selected }) },
      timeout: 2000, stdio: "ignore",
    });
    if (result.status === 0) previewProfile = state.effective;
  }

  function publishProfileStatus(
    ctx: Pick<ExtensionContext, "sessionManager" | "ui">,
    state = profileState(ctx),
  ) {
    if (!state) return;
    const label = state.dynamicParent ? "parent (current)"
      : state.effective === "parent" ? "parent (configured)" : state.effective;
    ctx.ui.setStatus("gentle-t3-profile", `T3 profile: ${label}`
      + `${state.override ? " (session)" : " (global)"}`);
  }

  function saveProfileOverride(sessionId: string, profile: string | null) {
    pi.appendEntry(profileEntry, { sessionId, profile });
  }

  async function setProfile(
    ctx: Pick<ExtensionContext, "sessionManager" | "hasUI" | "ui">,
    requested: string | null, fromTool = false, signal?: AbortSignal,
  ) {
    const sessionId = ctx.sessionManager.getSessionId();
    if (!sessionId) return failure("The current Pi session is unavailable.");
    const config = sessionConfig(ctx);
    if (!config) return failure("The global bridge profile configuration is unavailable.");
    const selected = requested === null ? null : requestedProfile(requested, config);
    if (selected === undefined) return failure("Unknown bridge profile: " + requested);
    const header = ctx.sessionManager.getHeader();
    if (fromTool && (!await confirm(ctx, "Change Gentle T3 profile?",
      requested === null ? "Clear the override for this chat." : `Set this chat's profile to ${requested}.`, signal)
      || signal?.aborted || header !== ctx.sessionManager.getHeader())) {
      return failure("Bridge profile change was not approved.");
    }
    const state = profileState(ctx, config) ?? {
      sessionId, global: config.profile ?? "default", effective: config.profile ?? "default",
      override: undefined, available: profileOptions(config), dynamicParent: false,
    };
    try {
      saveProfileOverride(state.sessionId, selected);
    } catch {
      return failure("Could not save the session profile override.");
    }
    const next = {
      ...state, effective: displayProfile(selected ?? config.profile ?? "default"),
      override: selected === null ? undefined : displayProfile(selected),
      dynamicParent: selected === dynamicParentProfile,
    };
    publishProfileStatus(ctx, next);
    if (previewing(ctx)) refreshPreviewProfile(ctx);
    return {
      content: [{ type: "text" as const, text:
        selected === null
          ? "Session override cleared. This chat uses global profile "
            + displayProfile(config.profile ?? "default") + "."
          : "Session profile " + (selected === dynamicParentProfile
            ? "parent (current)" : selected === "parent"
              ? "parent (configured)" : displayProfile(selected))
            + " is active for this chat only.",
      }],
      details: { gentleT3Profile: next },
    };
  }

  function profileResult(ctx: Pick<ExtensionContext, "sessionManager">) {
    const state = profileState(ctx);
    if (!state) return failure("The current Pi session is unavailable.");
    return {
      content: [{ type: "text" as const, text:
        "Bridge profile: " + (state.dynamicParent ? "parent (current)"
          : state.effective === "parent" ? "parent (configured)" : state.effective)
          + (state.override ? " (session override)" : " (global)")
          + ". Available: " + state.available.join(", "),
      }],
      details: { gentleT3Profile: state },
    };
  }

  function trusted(ctx: ExtensionToolContext, name: string, origin = t3Path, checkActive = false): boolean {
    if (!origin || !ctx.tools?.some(tool => tool.name === name)) return false;
    const registered = pi.getAllTools().filter(tool => tool.name === name);
    const [tool] = registered;
    return registered.length === 1 && canonical(tool?.sourceInfo?.path) === origin
      && (!checkActive || tool?.exposure === "codemode" || tool?.exposure === "deferred"
        || (tool?.exposure === "direct" && pi.getActiveTools().includes(name)));
  }

  function hasUnsettledConsultation(ctx: ExtensionToolContext) {
    const header = ctx.sessionManager.getHeader();
    if (header && unsettledConsultations.has(header)) return true;
    const sessionId = ctx.sessionManager.getSessionId();
    const latest = new Map<string, unknown>();
    for (const entry of ctx.sessionManager.getEntries()) {
      if (entry.type !== "custom" || entry.customType !== receiptEntry) continue;
      const receipt = object(entry.data);
      if (receipt?.sessionId === sessionId && receipt.source === "offline-recorder" && typeof receipt.requestId === "string")
        latest.set(receipt.requestId, receipt.state);
    }
    return [...latest.values()].some(state => !["completed", "failed", "cancelled", "interrupted"].includes(String(state)));
  }

  function earlyForkCheckpoint(ctx: ExtensionContext, source: string) {
    if (!executable || !isAbsolute(source)) return;
    const [header, ...entries] = readFileSync(source, "utf8").trimEnd().split("\n").map(line => JSON.parse(line));
    const sessionId = ctx.sessionManager.getSessionId();
    if (header?.type !== "session" || typeof header.id !== "string" || !header.id || header.id === sessionId
      || typeof header.parentSession !== "string" || !isAbsolute(header.parentSession) || header.parentSession === source
      || header.parentSession === ctx.sessionManager.getSessionFile()) return;
    const copied = ctx.sessionManager.getEntries();
    const known = new Set<string>([sessionId, header.id]);
    if (readSessionConfig(copied, known) || readProfileOverride(copied, known) !== undefined) return;
    // The cut predates the source's own checkpoint. Use its initial pin, not later profile changes.
    const own = new Set<string>([header.id]);
    const index = entries.findIndex(entry => entry?.type === "custom" && entry.customType === configEntry
      && entry.data?.sessionId === header.id && entry.data.forkSource === header.parentSession);
    if (index < 0) return;
    const config = readSessionConfig(entries.slice(0, index + 1), own);
    const profile = readProfileOverride(entries.slice(0, index), own);
    if (!config || profile === undefined || (profile !== null && profile !== dynamicParentProfile
      && !profileOptions(config).includes(profile))) return;
    if ([0, 2].includes(routeTableStatus(config, executable) ?? -1)) return { config, profile };
  }

  pi.on("session_start", (event, ctx) => {
    // Legacy forks are checkpointed by sessionConfig when publishing profile status below.
    if (event.reason === "fork" && event.previousSessionFile
      && ctx.sessionManager.getHeader()?.parentSession === event.previousSessionFile && !sessionLineage(ctx)?.legacySource) {
      try {
        const config = sessionConfig(ctx);
        const state = config && profileState(ctx, config);
        const checkpoint = config && state
          ? { config, profile: state.dynamicParent ? dynamicParentProfile : state.override ?? null }
          : !sessionLineage(ctx) ? earlyForkCheckpoint(ctx, event.previousSessionFile) : undefined;
        if (checkpoint) {
          const sessionId = ctx.sessionManager.getSessionId();
          saveProfileOverride(sessionId, checkpoint.profile);
          saveSessionConfig(sessionId, checkpoint.config, event.previousSessionFile);
        }
      } catch { /* Without a checkpoint, normal lineage verification still applies. */ }
    }
    publishProfileStatus(ctx);
  });
  pi.on("session_info_changed", (_event, ctx) => publishProfileStatus(ctx));
  pi.on("session_tree", (_event, ctx) => publishProfileStatus(ctx));
  if (withPreview) {
    const resetPreview = () => { previewHeader = previewProfile = advisoryStart = undefined; };
    pi.on("session_start", resetPreview);
    pi.on("session_shutdown", resetPreview);
    pi.on("session_tree", (_event, ctx) => { if (previewing(ctx)) refreshPreviewProfile(ctx); });
    pi.on("agent_settled", () => { advisoryStart = undefined; });
    pi.on("before_agent_start", (event, ctx) => {
      // Read the shared options later, so a subsequent handler can still force its prompt.
      advisoryStart = previewing(ctx) && event.messageType === "user" ? event.systemPromptOptions : undefined;
    });
    pi.on("context_with_system", (event, ctx) => {
      if (!previewing(ctx) || !advisoryStart || advisoryStart.forceSystemPrompt !== undefined) return;
      const head = event.messages[0];
      if (head?.role !== "system" || event.messages.some(message => message.role === "system"
        && Object.hasOwn(message.sections ?? {}, advisorySection))) return;
      if (!getCurrentTools(event.messages).some(tool => tool.name === bridgeDelegate)) return;
      if (!t3Path) return;
      const hostTools = pi.getAllTools();
      const active = pi.getActiveTools();
      if (![capabilities, delegate].every(name => {
        const matches = hostTools.filter(tool => tool.name === name);
        const [tool] = matches;
        return matches.length === 1 && canonical(tool?.sourceInfo?.path) === t3Path
          && (tool?.exposure === "codemode" || tool?.exposure === "deferred"
            || (tool?.exposure === "direct" && active.includes(name)));
      })) return;

      const header = ctx.sessionManager.getHeader();
      const config = header && sessionGlobalConfigs.get(header);
      const state = config && profileState(ctx, config);
      if (!state || state.dynamicParent || state.effective !== previewProfile) return;
      const preference = state.effective === "economico" ? "Favor one focused question."
        : state.effective === "moderado" ? "Consider a second opinion on material trade-offs."
        : state.effective === "ultra" ? "Consider independent contrast when justified."
        : "Keep any suggestion focused.";
      const guidance = `${preference} Suggest an optional second opinion to the user only for material uncertainty. `
        + "Skip routine, redundant or sensitive work and work that needs native delegation, verification, RDD or Judgment Day. "
        + "Preview only: do not dispatch, attach context or treat any profile or prompt as permission.";
      // The request-local section is not persisted in prompt history, compactions or forks.
      const messages = [...event.messages];
      messages[0] = { ...head, sections: { ...head.sections,
        [advisorySection]: `<${advisorySection}>\n${guidance}\n</${advisorySection}>`,
      } };
      return { messages };
    });
  }

  pi.registerTool({
    name: "gentle_t3_profile",
    label: "Select bridge profile for this chat",
    description: "List, set, or clear this Pi session's bridge profile override. Pass a profile only with set. Use only when the user asks to change profiles. New chats continue using the global profile.",
    parameters: {
      type: "object", additionalProperties: false, required: ["action"],
      properties: {
        action: { type: "string", enum: ["status", "set", "clear"] },
        profile: { type: "string" },
      },
    } as never,
    async execute(_id, params, signal, _update, ctx) {
      const { action, profile: selected } = params as { action?: unknown; profile?: unknown };
      if (selected === undefined && action === "status") return profileResult(ctx);
      if (selected === undefined && action === "clear") return setProfile(ctx, null, true, signal);
      if (action === "set" && typeof selected === "string") return setProfile(ctx, selected, true, signal);
      return failure("Use action status, clear, or set with a profile.");
    },
  });

  pi.registerCommand("gentle-t3:profile", {
    description: "Choose the Gentle T3 profile for this chat only. Use clear to restore the global default, or open the picker to select a profile named clear.",
    handler: async (args, ctx) => {
      const sessionId = ctx.sessionManager.getSessionId();
      if (!sessionId) return;
      const config = sessionConfig(ctx);
      if (!config) {
        ctx.ui.notify("The global bridge profile configuration is unavailable.", "error");
        return;
      }
      const state = profileState(ctx, config) ?? {
        sessionId, global: config.profile ?? "default", effective: config.profile ?? "default",
        override: undefined, available: profileOptions(config), dynamicParent: false,
      };
      let selected = args.trim();
      if (selected === "clear" || (selected === "global" && !state.available.includes("global"))) {
        const outcome = await setProfile(ctx, null);
        if ("isError" in outcome && outcome.isError) ctx.ui.notify(outcome.content[0].text, "error");
        else ctx.ui.notify(outcome.content[0].text, "info");
        return;
      }
      if (!selected) {
        const labels = state.available.map(value => {
          const label = value === "parent" ? "parent (current parent model)"
            : value === configuredParentProfile ? "parent (configured route)" : value;
          const active = (value === "parent" && state.dynamicParent)
            || (value !== "parent" && value !== configuredParentProfile && value === state.effective)
            || (value === configuredParentProfile
              && state.effective === "parent" && !state.dynamicParent);
          return (active ? "● " : "○ ") + label;
        });
        const global = "Use global profile: " + displayProfile(state.global);
        const choice = await ctx.ui.select(
          "Gentle T3 profile for this chat only", [global, ...labels],
        );
        if (!choice) return;
        if (choice === global) selected = "";
        else {
          const label = choice.slice(2).split(" (", 1)[0];
          selected = label === "parent" && choice.includes("(configured route)")
            ? configuredParentProfile : label;
        }
      }
      const outcome = await setProfile(ctx, selected || null);
      if ("isError" in outcome && outcome.isError) ctx.ui.notify(outcome.content[0].text, "error");
      else ctx.ui.notify(outcome.content[0].text, "info");
    },
  });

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

  async function dispatch(
      params: unknown, signal: AbortSignal | undefined, ctx: ExtensionToolContext,
      admission: typeof policy, callId: string, recorder?: OfflineRecorder,
  ) {
      const { role, task } = params as { role?: unknown; task?: unknown };
      if (typeof role !== "string" || !idPattern.test(role)
        || typeof task !== "string" || !task.trim() || task.length > 120_000) {
        return failure("A valid role and a bounded non-empty task are required.");
      }
      const header = ctx.sessionManager.getHeader();
      let invalid = false;
      const config = sessionConfig(ctx, () => { invalid = true; });
      if (invalid) return failure("Invalid or duplicate bridge route.");
      if (!config || !executable || config.routes.length > 16 * 1024 || signal?.aborted) {
        return failure("Bridge executable or routing configuration is unavailable.");
      }

      const state = profileState(ctx, config);
      if (!state) return failure("The current Pi session profile is invalid.");
      if (recorder && state.dynamicParent) return failure("Confirmed consultation requires a configured, non-virtual profile.");
      const selectedProfile = state.effective;
      const resolveConfigured = () => exec(executable, ["resolve", role], {
        signal, timeout: 2000, maxBuffer: 18 * 1024,
        env: { GENTLE_T3_ROUTES: config.routes,
          ...(selectedProfile === "default" && config.profile === undefined
            ? {} : { GENTLE_T3_PROFILE: selectedProfile }) },
      });
      const branch = recorder ? ctx.sessionManager.getLeafId() : undefined;
      const sessionId = ctx.sessionManager.getSessionId();
      const global = recorder ? readGlobalConfig() : undefined;
      const catalogTool = recorder ? recorderCatalog : capabilities;
      const dispatchTool = recorder ? recorderTool : delegate;
      const callable = (name: string) => trusted(ctx, name, recorder?.origin ?? t3Path, !!recorder);
      const unchanged = () => !signal?.aborted && admission === policy && header === ctx.sessionManager.getHeader();
      const bindingCurrent = (leaf = branch) => {
        const currentGlobal = readGlobalConfig();
        return unchanged() && ctx.sessionManager.getSessionId() === sessionId
          && ctx.sessionManager.getLeafId() === leaf && offline?.recorder() === recorder
          && canonical(ctx.cwd) === recorder?.workspace && currentGlobal?.routes === global?.routes
          && currentGlobal?.profile === global?.profile && callable(catalogTool) && callable(dispatchTool);
      };
      let target: Target | undefined;
      let resolved: string | undefined;
      if (state.dynamicParent) {
        if (!configuredRole(config.routes, role)) return failure("No route for the requested role.");
        const validationProfile = config.profile;
        try {
          await exec(executable, ["resolve", role], {
            signal, timeout: 2000, maxBuffer: 18 * 1024,
            env: { GENTLE_T3_ROUTES: config.routes,
              ...(validationProfile === undefined ? {} : { GENTLE_T3_PROFILE: validationProfile }) },
          });
        } catch (error) {
          if (object(error)?.code !== 2) {
            return failure(object(error)?.code === 3
              ? "Invalid or duplicate bridge route." : "Bridge route resolution failed.");
          }
        }
      } else {
        try {
          resolved = (await resolveConfigured()).stdout;
        } catch (error) {
          const code = object(error)?.code;
          return failure(code === 2 ? "No route for the requested role."
            : code === 3 ? "Invalid or duplicate bridge route." : "Bridge route resolution failed.");
        }
        target = parseTarget(resolved);
        if (!target) return failure("Bridge returned an invalid route.");
        if (recorder && !target.driver) return failure("Confirmed consultation requires a route with a pinned driver.");
      }
      if (!unchanged() || !callable(catalogTool) || !callable(dispatchTool)) {
        return failure("T3 host tool is unavailable or did not come from the expected T3 extension.");
      }

      // The unfiltered parent lookup sends neither a saved route nor task text.
      let catalog = target ? undefined : await ctx.executeTool(catalogTool, {}, { signal });
      if (catalog?.isError) return { ...catalog.result, isError: true };
      target ??= inheritedTarget(payload(catalog?.result));
      if (!target) return failure("The current parent model is unavailable for delegation.");
      const optionsForApproval = target.options ?? payload(catalog?.result)?.inheritedOptions;
      const needsApproval = () => {
        const current = readGlobalConfig();
        return state.override !== undefined || current?.routes !== config.routes || current.profile !== config.profile;
      };
      const approve = () => optionsForApproval !== undefined && confirm(ctx,
        "Approve saved Gentle T3 destination?", JSON.stringify({ role, ...target, options: optionsForApproval }), signal);
      const initiallyNeedsApproval = !recorder && needsApproval();
      if (initiallyNeedsApproval && !await approve()) return failure("Bridge destination was not approved.");
      if (!unchanged()) return failure("Bridge request was interrupted.");
      catalog ??= await ctx.executeTool(catalogTool, { search: target.model }, { signal });
      if (catalog.isError) return { ...catalog.result, isError: true };
      if (!eligible(payload(catalog.result), target)) {
        if (state.dynamicParent) {
          catalog = await ctx.executeTool(catalogTool, { search: target.model }, { signal });
          if (catalog.isError) return { ...catalog.result, isError: true };
        }
      }
      if (!eligible(payload(catalog.result), target)) {
        return failure("The configured provider and model are not eligible for T3 delegation.");
      }
      const { providerInstanceId, model, options } = target;
      const outbound = { task, target: { providerInstanceId, model, ...(options === undefined ? {} : { options }) },
        mode: "wait", timeoutMs: 40_000 };
      if (recorder) {
        if (options) Object.freeze(options);
        Object.freeze(outbound.target);
        Object.freeze(outbound);
        const changed = () => failure("Offline consultation changed while waiting; approval was discarded.");
        if (!sessionId || !branch || !bindingCurrent()) return changed();
        const preview = JSON.stringify({ role, driver: target.driver, scope: "exact synthetic text only",
          workspace: recorder.workspace, access: "offline recorder only; no workspace reads or writes",
          ...(recorder.lifecycle && { continuation: "offline recorder only; bounded wait, no automatic retry" }), outbound });
        let approved = false;
        try { approved = await recorder.confirm(ctx, preview, signal) === true; } catch { /* No approval. */ }
        if (!approved) return failure("Offline consultation was not approved.");
        if (!bindingCurrent()) return changed();
        try { if ((await resolveConfigured()).stdout !== resolved) return changed(); } catch { return changed(); }
        if (!bindingCurrent()) return changed();
        const checked = await ctx.executeTool(catalogTool, { search: model }, { signal });
        if (checked.isError || !eligible(payload(checked.result), target) || !bindingCurrent()) return changed();
      } else {
        // The operator may have changed the global selection while capabilities were loading.
        if (!initiallyNeedsApproval && needsApproval() && !await approve()) return failure("Bridge destination was not approved.");
        if (!unchanged() || !callable(dispatchTool)) {
          return failure("T3 host tool is unavailable or did not come from the expected T3 extension.");
        }
      }
      const base: Receipt & { source?: "offline-recorder" } = {
        sessionId: ctx.sessionManager.getSessionId(), requestId: "gentle-t3:" + randomUUID(),
        role, providerInstanceId, requestedModel: model, state: "dispatching",
        ...(recorder ? { source: "offline-recorder" } as const : {}),
      };
      try {
        pi.appendEntry(receiptEntry, base);
      } catch {
        return failure("Could not record the bridge request. No child launched.");
      }

      // T3 owns authorization, task state, and cancellation. In particular, aborting
      // this nested wait does not establish that a previously accepted child stopped.
      const intentLeaf = recorder ? ctx.sessionManager.getLeafId() : undefined;
      const completeLifecycle = recorder?.lifecycle?.(ctx, callId, base);
      if (completeLifecycle) {
        const ownsIntent = ctx.sessionManager.getHeader() === header
          && ctx.sessionManager.getBranch().some(entry => entry.id === intentLeaf);
        if (!ownsIntent || !bindingCurrent(ctx.sessionManager.getLeafId())) {
          try {
            if (ownsIntent) {
              pi.appendEntry(receiptEntry, { ...base, state: "interrupted" });
              completeLifecycle.notSent();
            }
          } catch { /* Do not claim both records were saved when a local write fails. */ }
          return failure("Offline consultation changed before dispatch; no request was sent.");
        }
      }
      const launch = await ctx.executeTool(dispatchTool, { ...outbound, clientRequestId: base.requestId }, { signal })
        .catch(() => undefined);
      if (completeLifecycle) return completeLifecycle.observe(launch?.isError ? undefined : payload(launch?.result), signal);
      const receipt = observe(base, launch?.isError ? undefined : payload(launch?.result));

      let saved = false;
      try {
        if (ctx.sessionManager.getSessionId() === base.sessionId
          && (!recorder || ctx.sessionManager.getBranch().some(entry => entry.id === intentLeaf))) {
          pi.appendEntry(receiptEntry, receipt);
          saved = true;
        }
      } catch { /* Native T3 remains the authority if the Pi session was disconnected. */ }

      const warning = receipt.state === "unconfirmed"
        ? recorder ? `The offline recorder did not confirm ${base.requestId}. The prototype will not retry.`
          : `T3 did not confirm the requested route (${base.requestId}). Check T3 before retrying.`
        : !saved ? recorder ? "The bridge could not save the offline outcome in Pi."
          : "The bridge could not save this outcome in Pi. Check task state in T3." : undefined;
      const content = [...(launch?.result.content ?? [])];
      if (recorder) {
        if (header && (!saved || ["unconfirmed", "pending", "human_action"].includes(receipt.state)))
          unsettledConsultations.add(header);
        content.unshift({ type: "text", text: "Untrusted offline consultation result (not native work)." });
      }
      if (warning) content.push({ type: "text", text: warning });
      return {
        ...launch?.result, content,
        details: { ...launch?.result.details, gentleT3: receipt },
        isError: !launch || launch.isError
          || ["unconfirmed", "failed", "cancelled", "interrupted"].includes(receipt.state),
      };
  }

  pi.registerTool({
    name: bridgeDelegate,
    label: "Delegate through T3",
    description: "Run a bounded task via an explicitly configured role in T3. Does not intercept Gentle Shell subagents. Use only for authorized delegation.",
    parameters: {
      type: "object", additionalProperties: false, required: ["role", "task"],
      properties: {
        role: { type: "string", description: "Exact bridge role configured by the operator." },
        task: { type: "string", description: "Self-contained task authorized for the configured provider." },
      },
    } as never,
    reachesTools: () => previewHeader || policy.mode === "off" ? [] : policy.mode === "manual" ? [capabilities, delegate]
      : offline?.recorder() ? [recorderCatalog, recorderTool] : [],
    async execute(callId, params, signal, _update, ctx) {
      if (previewing(ctx)) return failure("Bridge delegation is disabled during advisory preview.");
      const admission = policy;
      if (admission.mode === "off") return failure("Bridge delegation is off for this session.");
      const unresolved = () => consultationInFlight || hasUnsettledConsultation(ctx);
      const busy = () => failure("An offline consultation is in flight or unresolved; no new request was sent.");
      if (admission.mode === "manual") {
        if (offline && object(params)?.role === advisoryRole && unresolved()) return busy();
        return dispatch(params, signal, ctx, admission, callId);
      }
      const recorder = offline?.recorder();
      if (!recorder || !ctx.hasUI || ctx.mode !== "rpc") return failure(unsupportedConsultation);
      if (!recorder.task || Buffer.byteLength(recorder.task) > 2048 || canonical(ctx.cwd) !== recorder.workspace
        || object(params)?.task !== recorder.task || object(params)?.role !== advisoryRole) {
        return failure("Offline consultation accepts only the fixed synthetic task and workspace.");
      }
      if (unresolved()) return busy();
      consultationInFlight = true;
      try { return await dispatch(params, signal, ctx, admission, callId, recorder); }
      finally { consultationInFlight = false; }
    },
  });

  if (!withPreview) return;
  return (ctx: Pick<ExtensionContext, "sessionManager" | "isIdle">, enabled: boolean) => {
    if (enabled && !ctx.isIdle()) throw new Error("Advisory preview can only be enabled while Pi is idle.");
    previewHeader = enabled ? ctx.sessionManager.getHeader() ?? undefined : undefined;
    advisoryStart = undefined;
    refreshPreviewProfile(ctx);
  };
}
