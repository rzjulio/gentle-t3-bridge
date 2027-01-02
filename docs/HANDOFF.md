# Development handoff

The bridge is a separate Pi extension and Rust resolver. It exposes explicit T3 delegation without changing Gentle Shell's native `subagent_run`. T3 owns provider authentication, task state, approvals, and cancellation. Do not edit the sibling projects, reuse credentials, or repurpose a model subscription. Ask before using live accounts or changing installed providers.

## Current state

- [Advisory phase 1](advisory/01-guidance.md) has an offline-only preview on `feat/hybrid-advisory`. It preserves native instructions, checks the explicit `external-research` route with Rust outside prompt composition, and prevents bridge dispatch during preview. Normal installs do not activate it. The offline checks and native review of phase 1 passed (`62886cf`, `77b9b62`); [Phase 2](advisory/02-confirmation.md) verified exact, one-shot approval against a synthetic recorder (`d95e315`), but production confirmation remains unavailable: the host does not prove full human review or enforceable access confinement. Phase 3 is evaluating public task lifecycle guarantees. [Offline evidence](VERIFICATION.md#advisory-preview-phase-1) and the [task record](../odd/tasks/hybrid-advisory.md) track the gates.
- [v0.1.2](https://github.com/rzjulio/gentle-t3-bridge/releases/tag/v0.1.2) ships macOS Apple Silicon and Windows x64 packages and self-contained installers. Both builds and publication passed [CI](https://github.com/rzjulio/gentle-t3-bridge/actions/runs/53043792937). The [README](../README.md#install) is the installation guide.
- The development installer adds `gentle-t3 uninstall` with confirmation. It validates the managed installation and removes its registration, files, profiles, and macOS shortcut; it does not uninstall T3 or Gentle Shell.
- The installer source now seeds `economico`, `moderado` (active), and `ultra` with 12 bridge routes each. The default macOS installer exposes `gentle-t3` through `~/.local/bin` without replacing another command; running it with no arguments opens the model TUI. The TUI keeps the active profile visible, focuses and marks it in the profile picker, and confirms successful activation. It does not change native Gentle Shell profiles, review or Judgment Day routing, or a running thread's parent model. Existing managed profiles survive a reinstall; in-place upgrades are not implemented.
- macOS and Windows release installers can optionally publish `themes/working-clear.json` into the selected T3 home's `userdata/themes/`. Interactive installs prompt; `--theme`/`--no-theme` and `-Theme`/`-NoTheme` make the choice explicit. Publication is atomic and refuses to overwrite different content; it does not activate the theme.
- Automatic fallback from an exhausted routed model to the current parent is not implemented. T3's public delegation result has no structured failure cause, its summaries can include child text, and a usage-limited child may auto-resume after a retry; guessing from text could duplicate work. The bridge remains fail-closed until T3 exposes a reliable quota failure state and controls recovery of the original child.
- `/gentle-t3:profile` or the `gentle_t3_profile` tool can select a configured profile, or the virtual `parent` profile, for only the current Pi session. The bridge also stores a full route-table snapshot in the session so the selection survives process restart; forks/branches retain the copied session state. New chats load the latest global profile and routes. `parent` resolves from T3's inherited provider/model and leaves inherited options unset so T3 carries the parent selection forward.
- [Verification](VERIFICATION.md#explicit-bridge-verification) records the isolated real T3 path and the live Helium, Neon, and Codex-to-Helium results. Live approval/cancellation and broader runtime compatibility are still unverified.
- The retained test entry points cover the Rust resolver, distribution, offline Pi integration, and the real T3 release archive. The obsolete npm/Cargo packaging smoke is no longer maintained.

## Where to look

The sibling names below describe this machine, not installation dependencies. Read only. Use the symbols as search anchors when line numbers drift.

| Reference | Relevant files or symbols |
| --- | --- |
| `../gentle-shell` | `extensions/gentle-agents.ts`: registration of `subagent_run`, `resolveAgentProfile`, admission and `runner.run`. `lib/agents-config.ts`: role lookup. `lib/agents-runner.ts`: Pi RPC child lifecycle. |
| Gentle profiles | `lib/agent-profiles.ts`, `lib/model-routing-authority.ts`, `docs/session-profile-format.md` and the profile and workflow sections of `docs/readme-reference.md`. Check which data is public to a separate extension. |
| Gentle review | `docs/review-integration.md` and `lib/inprocess-reviewer.ts`: in-process completions are not delegated child tasks. |
| `../t3code-gentle-shell` | `packages/provider-pi/src/server/mcpExtension.ts`: T3 tool registration, aliases and approval handling. `packages/contracts/src/orchestratorMcp.ts`: input, result and continuation fields. |
| T3 server | `apps/server/src/mcp/toolkits/orchestrator/tools.ts`, `apps/server/src/mcp/OrchestratorMcpService.ts`, `apps/server/src/mcp/delegatedTaskModes.ts`. Verify provider selection, role semantics and permission checks. |
| Pi runtime | The installed `@earendil-works/pi-coding-agent` package's `docs/extensions.md` and `dist/core/extensions/types.d.ts`: `tool_call`, `ExtensionToolContext.executeTool`, `ctx.tools`, `ToolCallEventResult`, extension discovery and tool exposure. |
