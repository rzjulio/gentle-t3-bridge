# Gentle T3 Bridge v0.1.5
Branch: `release/v0.1.5` → `main` · Delivery: annotated `v0.1.5` and main, feature-branch-chain if needed.
Checks: offline Cargo, macOS archive and installer checks, native review, remote ref verification.

## Specs
- S1. “Dale, haz commit de los cambios pendientes y sube todo a GitHub.”
- S2. “Y con tag para la nueva versión”

## Tasks
- T1 · S1–S2 · parent · done · `aa7f5b9`: match Cargo metadata to the next tag and validate. Risk: item 5 (release metadata).
- T2 · S1–S2 · parent · done · `aa7f5b9`: publish reviewed main and annotated tag, verify both GitHub refs.

## Log
- L1. Dale, haz commit de los cambios pendientes y sube todo a GitHub.
- L2. Y con tag para la nueva versión
- L3. `git ls-remote` confirmed main at `ecaa281`, latest tag `v0.1.4`, no `v0.1.5`. Follow the existing patch sequence. Both Cargo files failed the exact 0.1.5 check before editing. No installation or changes to existing provider settings. Delivery: feature-branch-chain; forecast under 50 lines. Engram mirror pending (unavailable).
- L4. Exact version check and `cargo metadata --locked --offline --no-deps --format-version 1` passed; `cargo test --locked --offline` passed 14 tests. `sh distribution/build.sh` produced the macOS 0.1.5 archive in scratch; checksum, helper comparison, installer rendering/syntax, quick installer and Windows fixture syntax passed. All 44 distribution/host tests passed against the packaged resolver in 16 s. Windows runtime belongs to tag CI.
- L5. Independent metadata verification passed. High-risk native review of ecaa281..aa7f5b9 (reviewDueReason high_risk) approved and acknowledged. Fast-forwarded main and created annotated tag v0.1.5 at aa7f5b9.
- L6. `git push --atomic` succeeded. `git ls-remote` confirmed both main and the peeled tag at aa7f5b9. [Tag workflow 53268787134](https://github.com/rzjulio/gentle-t3-bridge/actions/runs/53268787134) succeeded. The GitHub API confirmed the stable [release](https://github.com/rzjulio/gentle-t3-bridge/releases/tag/v0.1.5) with both installers, both archives and both checksum files uploaded.
