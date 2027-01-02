# 5 · Validate the supported combinations

[Specification](SPEC.md) · S1–S8 · **Draft** · Requires [lifecycle checks](03-lifecycle.md); [session grants](04-session-grants.md) optional

**Goal:** publish evidence per capability, not a blanket compatibility claim. This plan authorizes no live calls, installations or publication.

## Offline first

- [ ] **Rust-first implementation (S9):** Review what remains in TypeScript and why. Compare startup time, per-request latency and peak memory with guidance off and on using the same offline workload. Include Rust process startup and data transfer costs. Repeat the workload to catch crashes or sustained memory growth; record results and investigate regressions.

- [ ] Recheck the exact bridge revision, Pi, Gentle Shell, T3 version or contract revision and platform. Use `docs/VERIFICATION.md` for isolated test prerequisites. Retain the Rust, distribution and Pi suites, including the native non-interception controls.
- [ ] Test the packaged extension, not just the source entry point. Verify new files are included, existing installations keep routes, and clean removal does not touch host-owned files. Report macOS and Windows separately.
- [ ] In disposable homes, compare disabled, explicit, proposed and confirmed paths. Remove each required capability in turn. Confirm safe degradation, no unsolicited calls and no loss of native controls.
- [ ] Record actual commands, versions, failures, skips and limitations in `docs/VERIFICATION.md`. Update `docs/HANDOFF.md` at each shipped milestone. Distinguish a contract double from a real T3 server and a scripted parent from a real model.

## Live only after separate, scoped authorization

- [ ] Agree on provider instances, models, synthetic inputs, disposable workspace, call budget and stop conditions. No production repository access or implicit role expansion.
- [ ] Compare a routine request with a genuine trade-off. Neither names the bridge, a model or another agent. Record proposal, no proposal, approval, refusal and actual dispatch separately. Check what T3 displayed before approval and what the child received.
- [ ] Verify a late completion, human intervention, cancellation and recovery in the owning thread. Do not replay an unknown launch just to finish a test.
- [ ] Report the observed selection rate and usefulness, not guaranteed model behavior, cost savings or universal compatibility. If a control fails, stop the affected path and retain manual operation where safe.

## Evidence format

One row per tested combination and capability. Do not infer proactive support from an explicit smoke test.

| Bridge revision | Pi / Gentle Shell | T3 version or contract | OS | Capability | Evidence type | Result / limitations |
|---|---|---|---|---|---|---|
| To record | To record | To record | To record | e.g. prompt composition | offline / live | Not run |
