# Development handoff

**Next action: extended live lifecycle and compatibility checks.** The installed local T3 now has a persistent **Gentle Shell** provider using the bundled Pi binary and the same agent home as the installed Gentle Shell. Codex selected the explicit `explore` route from a natural-language request; exactly one Antigravity Helium child finished and the result reached Codex. The temporary guard was removed, and existing providers were unchanged. Extended live approval/cancellation and cross-version compatibility remain unverified. See [verification](VERIFICATION.md#natural-language-codex--helium).

**Local installer:** build `dist/gentle-t3-bridge-0.1.0-macos-arm64.tar.gz` with `sh distribution/build.sh`. A new Apple Silicon Mac consumes the archive without Cargo/Rust. The installer discovers the already installed Gentle runtime and its signed-in agent home, installs the prebuilt executable and extension, and registers a managed Gentle Shell provider in T3. Existing unmanaged provider names are never overwritten. The model CLI edits a local TSV and active profile without rewriting T3 settings.


## User intent

The user works in T3 Code and has Codex and Google AI Pro subscriptions. They want a single request to use different agents for different jobs without manually changing models. They specifically want Neon and Helium through Antigravity. They rejected a skill as the solution: once a role is selected, code should enforce its route.

The bridge must have its own repository and release cycle. Existing T3 providers must remain intact. Do not rebuild Gentle Shell's terminal interface, Tower, Music or dictation. Use T3's own voice features. Account management and software updates remain with their respective official tools. Leave Engram and the native review system alone.

## What to carry forward

| Decision | State |
| --- | --- |
| Independent repository; no upstream edits | Required |
| Delegate bounded work to an agent, never repurpose the subscription as a model API | Required |
| T3's existing Antigravity instance owns Google authentication | Required |
| Explicit Pi tool with Rust routing | Approved; separate from `subagent_run` |
| Exact role mapping, effort and configuration UX | Proposed, not approved defaults |
| Full transparency, native task history and resume | Unknown until the feasibility test |
| Live instance left over from the earlier experiment | None. The temporary Pi instance and local harness were removed. |
| Permission for further live usage | Request for a named test when needed; do not assume it |

## Original feasibility scope

> Begin M0 and M1 of the implementation plan. Build the smallest offline proof in this repository only. Test actual Gentle Shell delegation and Pi nested tool execution separately, then together. Show whether a configured role reaches T3 exactly once while an unmapped role uses normal Pi. Keep T3 Code, Gentle Shell and my provider settings unchanged. If public APIs cannot preserve the required behavior, stop at the decision gate and explain the tradeoff.

## Progress

| Milestone | Status | Evidence to add |
| --- | --- | --- |
| M0 — reproducible baseline | Verified locally | Version-pinned installed packages, isolated RPC test, native launch/status/result/cancellation |
| M1 — supported interception | Decision gate: no supported transparent dispatch seam found | Nested calls with a double; native execution and block-only boundary observed |
| M2 — role routing | Implemented and locally verified | Exact versioned operator profiles, drivers and typed options; legacy config preserved; no native-profile inference or external fallback |
| M3 — T3 delegation | Verified real same-provider offline round trip | Real T3 dispatched one Pi child; Gentle discovery and returned child result observed in one parent session |
| M4 — task lifecycle | Local receipt and lifecycle regression passed | Real Pi resumes saved receipts; contract double covers timeout, approval, nested pending work, unknown result and abort. Live approval/cancellation still untested. |
| M5 — real provider acceptance | Helium and Neon verified via scripted Pi parent; Codex → Helium verified from a natural-language request | Both live Antigravity executions were independently read back; provider cleanup verified |
| M6 — packaging and updates | Local macOS arm64 release archive and fresh install tested | Rust-free destination bootstrapping, non-mutating dry run, 18 CLI/installation integration checks, and isolated real T3 end-to-end; no publication or cross-platform claim |
| M7 — model TUI and automated release | Verified locally; hosted release pending | PTY menu changes installed configuration; 20 distribution checks and 6 Rust checks pass. GitHub Actions builds on Apple Silicon and publishes the checksum and installer on a version tag. No remote write or hosted run occurred. |

| M8 — Windows x64 installer | Implemented; hosted verification pending | PowerShell bootstrap for stock Gentle Shell, native T3 Pi launcher, Windows ZIP and SHA-256. Both platform jobs gate the GitHub release. Local Rust launcher and macOS distribution regression tests passed. |

| M9 — self-contained quick installers | macOS wrapper verified locally; Windows and hosted release pending | GitHub Actions use Node 24 actions. Each generated script embeds the tested archive and its checksum, so it needs no second download from a private repository. Both platform jobs still gate publication. |

The earlier transport experiment is [background evidence](VERIFICATION.md#prior-evidence), not completion of M1 or M5. The original harness was temporary; there is no hidden implementation to recover.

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

Open a fresh project-scoped memory context in the new chat. This handoff must suffice even if no memory exists. Do not require access to the original chat or its credentials.
