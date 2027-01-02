# Hybrid advisory delegation
Branch: `feat/hybrid-advisory` · Delivery: `feature-branch-chain` · Initial forecast: >400 authored lines across five work units.
Verification: isolated pinned Pi/Gentle RPC, Rust offline, and platform archive checks in `docs/VERIFICATION.md`.

## Specs

- S1. “Bien, comienza con la implementación de las fases” — follow the adopted [specification and delivery order](../../docs/advisory/SPEC.md#delivery-order).
- S2. “Bien, agrega que hay que aprovechar rust en todo lo que se pueda para desarrollar con ese lenguaje y que la herramienta funcione lo más rápida, estable y óptima posible” — see S9 in the [specification](../../docs/advisory/SPEC.md#what-changes).

## Tasks

- T1 · S1–S2 · [Guidance without dispatch](../../docs/advisory/01-guidance.md) · parent and bounded writer · done · `62886cf` + `77b9b62`; 60 offline Pi tests, targeted independent verification, and acknowledged native review passed. Risk: item 2 (changes the bridge dispatch guard).
- T2 · S1–S2 · [Confirmed consultation](../../docs/advisory/02-confirmation.md) · parent and bounded writer · in progress · offline prototype, production unavailable; final suite and native review pending. Risk: item 2 (one-shot confirmation and shared dispatch).
- T3 · S1–S2 · [Task lifecycle](../../docs/advisory/03-lifecycle.md) · parent · pending · requires T2.
- T4 · S1–S2 · [Optional session grants](../../docs/advisory/04-session-grants.md) · parent · pending · requires T2–T3 and enforceable access and caller boundaries.
- T5 · S1–S2 · [Compatibility and live validation](../../docs/advisory/05-validation.md) · parent · pending · offline validation may proceed without T4; live validation requires separate scoped authorization.

## Log

- L1. “Bien, comienza con la implementación de las fases”
- L2. “Bien, agrega que hay que aprovechar rust en todo lo que se pueda para desarrollar con ese lenguaje y que la herramienta funcione lo más rápida, estable y óptima posible”
- L3. Selected `feature-branch-chain` under the non-interactive delivery policy. No publication, installed provider changes, or live probes are authorized.
- L4. Baseline before source changes: `cargo test --locked --offline` (7 passed), `cargo build --locked --offline` (passed), and pinned, sandboxed `npm test` (53 passed, 47 seconds). The T1 worker will verify prompt composition and test-only activation before any release-facing advisory controls are considered.
- L5. T1 focused result: one control pass and four failures before the guidance existed, five passes after. Parent suites: 58 offline Pi tests, 7 Rust tests, 35 distribution tests, quick installer, Windows test script syntax, and macOS build passed. Windows runtime and real-account probes were not run. The extracted macOS archive also passed the default-mode control against real Pi in the sandbox.
- L6. Independent verification confirmed zero dispatch but reported guidance for a legacy manual-only route and virtual `parent`. The new regression reproduced `1 !== 0` before the fix. T1 now checks the exact `external-research` route with the Rust resolver on preview activation or a profile update; no resolver process is started by prompt composition. All 6 focused and 59 full offline Pi tests passed. A scratch differential against `d58dc46` confirmed unchanged manual profile and delegation output (stdout, stderr, exit status). Independent recheck passed both eligibility and lifecycle probes after one setup attempt omitted the fixture environment (zero tests ran). The packaged child path was not rerun: no supported `T3_BIN` was found on PATH or in the checked app bundle paths. No Windows runtime, live providers, or performance measurements were run.
- L7. Delivery slice for T1: `d58dc46c570c6c9b7acb53f809bad04559a096fe..77b9b62` (feature-branch chain). The native high-risk review first rejected an abbreviated base ref before creating authority. With the full base, lineage `review-8b5c2a508875f0c9` confirmed R3-001. The first busy-turn probe timed out during abort; a cancellable native worker fixed the setup and reproduced the missing RPC error. Its focused GREEN and 60-test offline suite passed. Native targeted validation approved `77b9b62` and acknowledgement closed the lineage. R2-001, R2-002, and R3-002 are advisory only, not corrections.
- L8. T2 public-contract exploration: Pi RPC accepts a client boolean but does not prove a human reviewed the complete message. The reviewed T3 public tool and capabilities contracts do not attest enforceable read-only or synthetic-only workspace isolation. Proceed with the offline recorder and exact proposal binding; production `confirm` must refuse before lookup when unsupported. Preserve existing `manual` behavior and distinguish omitted, cleared, and explicit options.
- L9. T2 writer RED/GREEN and manual differential against `863936e` observed. Parent checks passed 80 offline Pi, 7 Rust, 35 distribution, quick installer, Windows fixture syntax, and extracted macOS archive default mode. Independent verification passed 20 focused checks and reported gaps for pending replay and abort. Both additional public probes passed; profile and leaf binding are not isolated by the profile test. The single review slice is above the ~400-line heuristic because it retains the end-to-end prototype with its boundary tests; no publishing is authorized.
