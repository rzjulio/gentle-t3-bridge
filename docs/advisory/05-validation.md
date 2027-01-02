# 5 · Validate the supported combinations

[Specification](SPEC.md) · S1–S9 · **Offline macOS verification complete** · Requires [lifecycle checks](03-lifecycle.md); [session grants](04-session-grants.md) optional

**Goal:** record evidence per capability, not a blanket compatibility claim. This plan authorizes no live calls, changes to existing installations or publication.

## Offline first

- [x] **Rust-first implementation (S9):** [Measured](../VERIFICATION.md#advisory-performance-on-macos) startup, activation, request latency, RSS, and reducer overhead on the same repeated offline workload. Resolver invocations per prompt were zero.

- [x] Record versions and retain the Rust, distribution and Pi suites, including the native non-interception controls.
- [x] Test the extracted macOS package and installer behavior in temporary state. Verify reinstall preservation and managed removal. Windows syntax checking is not a Windows build or runtime test.
- [x] Compare the disabled, explicit, proposed and confirmed paths with disposable Pi homes and recorder fixtures. Missing or untrusted tools do not permit a launch; native tools remain available.
- [x] Record commands, results, failures and limits in [verification](../VERIFICATION.md#final-advisory-compatibility-checks-phase-5) and update the [handoff](../HANDOFF.md). Distinguish the recorder and scripted parent from a real T3 server and model.

## Live only after separate, scoped authorization

- [ ] Agree on provider instances, models, synthetic inputs, disposable workspace, call budget and stop conditions. No production repository access or implicit role expansion.
- [ ] Compare a routine request with a genuine trade-off. Neither names the bridge, a model or another agent. Record proposal, no proposal, approval, refusal and actual dispatch separately. Check what T3 displayed before approval and what the child received.
- [ ] Verify a late completion, human intervention, cancellation and recovery in the owning thread. Do not replay an unknown launch just to finish a test.
- [ ] Report the observed selection rate and usefulness, not guaranteed model behavior, cost savings or universal compatibility. If a control fails, stop the affected path and retain manual operation where safe.

## Evidence format

One row per tested combination and capability. Do not infer proactive support from an explicit smoke test.

| Bridge revision | Pi / Gentle Shell | T3 version or contract | OS | Capability | Evidence type | Result / limitations |
|---|---|---|---|---|---|---|
| To record | `db78428` | 1.12.0 / 5.7.1 | Recorder and tool doubles; no server | macOS 27.2.1 arm64 | Prompt composition, synthetic approval and lifecycle | Offline sandbox | 103 source-suite tests passed; explicit routing and native controls preserved. |
| `db78428` | 1.12.0 / 5.7.1 | Recorder and temporary installer settings; no server | macOS 27.2.1 arm64 | Archive and managed installation behavior | Offline | 35 distribution tests, quick installer, archive checksum, and 7 extracted-package probes passed. Fixtures were added to the extracted scratch tree for tests, not shipped. |
| `db78428` | 1.12.0 / 5.7.1 | No server | macOS 27.2.1 arm64 | Scripted performance and resolver overhead | Offline benchmark | 4 sessions and 384 turns per mode. [Measurements and limitations](../VERIFICATION.md#advisory-performance-on-macos). |
| `db78428` | Not run | Not run | Windows | Runtime and package compatibility | Offline syntax check only | `node --check test/windows-distribution.test.mjs` passed; no Windows package or runtime was exercised. |
| `3998c9f` / `v0.1.4` | Installer fixtures | No live server | Windows Server 2022 x64 | Published archive, installer fixtures, and checksum | [GitHub CI](https://github.com/rzjulio/gentle-t3-bridge/actions/runs/53247179492) | Windows build, fixture tests and publication passed. This does not establish a live Pi/T3 runtime on Windows. |
| `3998c9f` / `v0.1.4` | Not run | Not run | Any | Human approval, workspace confinement, and remote lifecycle | Live not run | Production advisory modes remain disabled. Public host guarantees and scoped authorization are prerequisites. |
