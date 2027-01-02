# Native macOS confirmation for Gentle permission changes from T3
Branch: `feat/macos-mode-confirmation` · Delivery: feature-branch-chain · Base: `5e52dc5e94c4d8d3cb83ba2da94d3a9a7e2d652d`.
Checks: offline Node tests, disposable launcher/Pi probes, package checks. Risk: item 2 (permission changes), item 5 (installer).

## Specs
S1. “Quiero que desde t3 cambiar el modo de normal a auto o yolo del gentle-shell, se puede?” Check `/gentle:mode auto`, `/gentle:mode yolo`, `/gentle:mode normal`, `/gentle:mode status` in the same session and ordinary chat.
S2. “Haz la prueba para validar si se puede hacer desde el bridge sin modificar t3 ni gentle-shell.” Work in this bridge only, with isolated offline state.
S3. “Dale, haz la prueba con la confirmación nativa del sistema operativo.” “Pues dale implementa” Implement the tested macOS dialog flow: ask before forwarding each elevation, fail closed on denial, expiry or error. Exercise alternate inputs and unchanged defaults.

## Tasks
- T1 · S1–S3 · gentle-ai-worker · done, 44 offline tests passed · e837b30: protected macOS launcher, distribution, tests and usage notes.
- T2 · S1–S3 · parent + independent verifier · done within offline scope · e837b30, 027dd5d: isolated integration, verification and review evidence.

## Log
L1. Quiero que desde t3 cambiar el modo de normal a auto o yolo del gentle-shell, se puede?
L2. Revisa si se puede hacer desde el bridge sin modificar t3 ni gentle-shell.
L3. Haz la prueba para validar si se puede hacer desde el bridge sin modificar t3 ni gentle-shell.
L4. Dale implementa
L5. Dale, haz la prueba con la confirmación nativa del sistema operativo.
L6. Pues dale implementa
L7. Temporary T3 0.1.18 / Pi 1.12.0 / Gentle 5.7.1 control: unmarked RPC rejected changes, marked RPC accepted even automated commands. Native prototype expired and blocked errors, but disallowed ordinary chat. No human approval observed. Assumption: explicit opt-in for a local trusted macOS host only; approval authorizes the session including subsequent automated messages, not a claim that T3 identifies humans. Trusted installed code is not sandboxed. No change to live settings. Existing README.md, src/index.ts and test/offline.test.mjs changes are unrelated and excluded.
L8. Delivery: feature-branch-chain. Forecast ~400–550 changed lines, one coherent protected-host implementation slice plus verification notes; no publication. Engram mirror pending (tool unavailable).
L9. Worker RED: installer rejected --confirm-modes and omitted it from help; host module missing. GREEN: node --test test/distribution.test.mjs test/macos-mode-host.test.mjs (local resolver) 44 passed, shell syntax and diff checks passed. Initial risk assessment could not evaluate undeclared untracked files; use the committed range for the independent review.
L10. Parent suite: 44/44 in 16 s; quick installer, package and checksum passed. See docs/VERIFICATION.md for temporary T3 CLI, Pi and dialog evidence. Approval was injected only in the test adapter, not a click. One protective host/installer unit is larger than forecast (~800 lines including regression coverage); do not publish without resolving the delivery slice. Revert the feature commit to remove the opt-in and retain the legacy launcher.
L11. Independent verification: S1–S3 passed offline, 10 focused tests and additional refusal, Normal cancellation and installer probes. Baseline scratch probe corrected its /var vs /private/var expectation. The native review (high, reviewDueReason high_risk) of 5e52dc5..e837b30 (766 changed lines) found R4-001. Reproduced via simulated Linux process.platform; fixed in 027dd5d, help check passed on macOS and simulated Linux. Review approved and acknowledged for 5e52dc5..027dd5d (767 lines, one coupled host and opt-in slice). Follow-ups: native Enable click, early EOF response/exit semantics, UI responses during replacement. No graphical T3, live accounts, Windows or native Linux verification. No installation or publication outside temporary fixtures.
