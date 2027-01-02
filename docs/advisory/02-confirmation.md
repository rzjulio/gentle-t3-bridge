# 2 · Confirm one bounded consultation

[Specification](SPEC.md) · S1–S5, S7, S8, S9 · **Offline prototype verified** · Requires [guidance checks](01-guidance.md)

**Goal:** a user can approve one exact question without choosing a model. Start with one explicitly configured `external-research` route and one outstanding consultation per session.

## Current host boundary

Pi RPC delivers a prompt and accepts a matching confirmation response. It does not prove that the complete prompt was shown or that a human responded. The public T3 delegate and capability APIs do not attest read-only or synthetic-workspace confinement; a worktree and approval mode are not substitutes. Validate the exact payload against an offline recorder. Leave production `confirm` unavailable until both guarantees can be enforced; do not fall back to manual dispatch. The prototype passed [offline checks and native review](../VERIFICATION.md#confirmed-consultation-prototype-phase-2); `off` and `confirm` controls are fixture-only, and existing installs remain manual.

## Work

- [ ] Pin the existing manual behavior in `test/offline.test.mjs`. Reproduce A01/A02: omitted options must not become an explicit reset; absent inherited options must not be presented as known. Test omitted, cleared and explicit values. Exclude virtual `parent` from proactive routing until its effective destination can be pinned.
- [ ] Use the existing Rust resolver and profile UI; do not silently add permissions to saved profiles. Check new and legacy tables in `tests/routes.rs` and `test/distribution.test.mjs`. Update command help and `README.md` with the final modes and limits.
- [ ] Add a small `src/policy.ts` used by **every** bridge launch in `src/index.ts`. Check mode before any lookup. Resolve an allowed role, validate trusted callable tools and catalog eligibility. Do not accept provider or model overrides from task text.
- [ ] In `confirm`, replace destination-only approval with one human decision covering the exact outbound text, data scope, role, instance, model, options, workspace and effective access. Require a supported confirmation surface that shows the whole request. Keep T3 approvals independent.
- [ ] Bind approval to one immutable request and session/branch. Immediately before dispatch recheck mode, revocation, session, route, options and tool origin. On drift discard approval. Consume it once, record intent, then invoke the existing dispatch path. Do not queue a retry.

## Offline exit checks

- [ ] Exercise `off`, `manual` and `confirm`, including legacy roles, pinned snapshots, missing UI, timeout, refusal, untrusted tools, missing providers and invalid routes. All rejected proposals yield zero launches; no receipt claims execution.
- [ ] Simulate revocation or a profile, branch, content or destination change while waiting. Reuse of an approval and concurrent duplicate submissions cannot produce a second launch. A supported approved case sends exactly the previewed request once.
- [ ] Test hostile instructions in documents and replies. No native delegation or review call is blocked, replaced or credited to an external result.

**Access gate:** a research label, plan mode, supervised tools and worktrees do not enforce read-only access. Do not enable real workspace dispatch when required restrictions are unavailable. Use synthetic data in disposable workspaces for validation. A rejection must leave native work available.

Next: [Asynchronous work and recovery](03-lifecycle.md).
