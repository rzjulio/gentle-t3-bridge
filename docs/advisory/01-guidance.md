# 1 · Propose a consultation without sending it

[Specification](SPEC.md) · S1, S2, S3, S5, S8, S9 · **Offline prototype** · No prerequisites

**Goal:** prove that the bridge can add a short suggestion to a normal request without changing native instructions, authorizing a task or causing an external call.

**Preview boundary:** Only the offline fixture may activate the prototype. `before_agent_start` observes the chained prompt options, and `context_with_system` adds the guidance only to the current model request. This avoids storing guidance in the prompt transcript. The existing runtime file and static manual role guide remain in use; no new runtime file is required. See [verification evidence](../VERIFICATION.md#advisory-preview-phase-1).

## Work

- [x] Capture the effective model request with `test/fixtures/model.ts` and count calls with `test/fixtures/t3-host.ts` in real Pi with isolated homes, a scripted model and a local T3 double. Reproduce the missing guidance before the fix.
- [x] In `src/index.ts`, reuse session profile resolution and use the existing Rust resolver to check `external-research` on activation or profile changes. Block all bridge launches in the session-only preview, including direct calls. Do not ship an activation command.
- [x] Compose a short, request-local section in the existing entry point. Suggest a second opinion only for material uncertainty. Exclude routine, redundant, sensitive or mandatory native work. Do not expose arbitrary configuration text.
- [x] Preserve the static `roles.md` and manual use. Do not replace the system prompt, persist guidance, or change native tool availability. Skip forced prompts and missing or untrusted host tools.
- [x] Keep the existing distribution inventory. Verify the extracted macOS package with isolated Pi; defer Windows runtime validation to phase 5.

## Offline exit checks

- [x] Baseline versus enabled: native sections survive both extension load orders. Exactly one advisory section appears on an eligible user request; the preview makes zero T3 calls and blocks direct bridge dispatch.
- [x] Inspect actual model input across profile changes, disable, compaction, retry, tree navigation, reload, reopening in a separate Pi process, and fork.
- [x] Exercise a real native child, the simulated T3 host, missing tools, forced prompts and RPC command handling. The fixture does not simulate a running T3 child process or prove a human-only activation path. Confirmed dispatch and child access remain phase 2 gates.

**Stop condition:** if the host cannot safely compose guidance, leave it inactive. Scripted tests establish the prompt and controls, not real model judgment. Record that distinction in `docs/VERIFICATION.md`.

Next: [Confirmed consultation](02-confirmation.md).
