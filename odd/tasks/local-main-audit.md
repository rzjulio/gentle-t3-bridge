# Local main integration and audit
Branch: `integration/local-main-audit` → `main` (local only); delivery: feature-branch-chain.
Checks: offline Cargo, distribution, quick installer and Pi fixtures; Git ancestry and clean tree.

## Specs
S1. “Quiero que integres todo a main”
S2. “y luego audites el proyecto”

## Tasks
T1 S1 | parent + independent verification | done | Installer through 0c139ec, session profiles through 83c5c2d. Risk: items 5, 3 and 2.
T2 S1 | parent | done | 1507178 fast-forwarded to local main; clean and all branches included.
T3 S2 | read-only exploration + parent | done | Audited 1507178 against T3 317b7f897c; report in chat.

## Log
L1. Quiero que integres todo a main y luego audites el proyecto
L2. Base 04d5446; both local topic branches already merged. Local only. Delivery choice: feature-branch-chain; forecast ~1,050 changed lines, split installer/theme and session routing, then records. Keep interdependent routing and tests together even above 400. No new behavior requested: verify existing work, not a new RED cycle. Engram mirror pending (tool unavailable).
L3. Combined working tree: `cargo test --locked --offline` 7 passed, `cargo build --locked --offline`, `node --test test/distribution.test.mjs` 29 passed, `sh test/quick-install.sh` passed, pinned offline `npm test` 28 passed (40 s combined). `sh distribution/build.sh` produced a valid macOS arm64 checksum and matching sources/theme. Windows JS and shell syntax checks passed; no PowerShell runtime, T3 CLI smoke or live accounts exercised.
L4. Installer/TUI slice aa99426 (205 changed lines): high, high_risk, first verification setup rejected mixed working files; clean isolated verification passed build, 29 tests and quick installer, but reproduced three blockers. Review pending.
L5. Required T1 integration corrections only: reject conflicting theme switches in both orders before effects, bypass optional prompt when /dev/tty cannot be opened, and reject a dangling themes directory before registration. Test first with disposable fixtures. Post-merge audit stays read-only.
L6. 78b636c (installer slice 289 net changed lines): three RED regressions, GREEN 32 distribution tests plus quick install; isolated focused 4/4 and 14/14 probes. High, high_risk. Review review-e6c618376fc288d9 requires a bounded correction for unattended PowerShell and background/redirected macOS prompts. Follow-up only: theme publication can fail after registration and leave temporary files.
L7. Revisa todo lo que gentle-shell hace y dime todo lo que ya no podría hacer al usarle mediante t3 con este bridge para  yo decidir qué cosas debemos de implementar
L8. Read-only comparison delivered in chat against Gentle 2596657bb and T3 317b7f897c. No proposed parity features authorized.
L9. 0c139ec closes the installer slice (361 lines), high/high_risk, review-e6c618376fc288d9 approved and acknowledged. Two RED unattended tests, GREEN 35 distribution tests, 10 focused checks and quick install. Windows runtime unavailable.
L10. Session slice f404e70 (791 lines, high/high_risk). Verification passed 7 Rust + 28 Pi but reproduced four blockers: configured `global` slash selector cleared the override, extraneous profile on status/clear ignored, invalid manual profile diagnostic changed, archived source invalidated a live fork. Correct only these, preserving fail-closed foreign session checks.
L11. 04244eb (session slice now 938 lines; 1,299 total): 4 new regressions RED → 32/32 Pi tests GREEN. Rebuilt via `sh distribution/build.sh`, verified macOS checksum, compared both extension files, and passed 3 launcher/uninstall checks. High/high_risk, review pending.
L12. d8b7dd4: 3 additional RED invalid-profile variants, 35 Pi tests GREEN, isolated 4/4 diagnostic checks pass. Session slice 941 lines. Native review-ce3e77a3c4da069f requires profile authorization, snapshot provenance, pre-upgrade fork handling, managed diagnostics and validation before persisting. Risk: item 2 (routing approval).
L13. 6d4ce03: 80 tests and quick installer + macOS archive passed in 50 s, isolated 8 checks and 2 probes passed. Native validator rejected correction (review-ce3e77a3c4da069f, terminal). New hypothesis: gate on effective overrides rather than stored clear markers; validate previously saved malformed tables against repaired operator configuration.
L14. c41c9dc (1,112 lines for session routing, 1,473 total): high/high_risk. 3 RED regressions → 40/40 Pi tests GREEN; macOS build, checksum, README and packaged source comparison passed. No Windows runtime or live account checks.
L15. Targeted independent verification 5/5 plus 2/2 probes passed. Fresh review-eec75a6cb09351ba requires legacy receipt-only forks to work and the pinned route to be checked against current operator settings at dispatch.
L16. 6b01546: 2 RED → 42 Pi tests GREEN, independent 2/2 and 2/2 probes, package verified. Native validator confirmed the code but rejected the synthetic receipt evidence, terminating review-eec75a6cb09351ba. 4d477e1 replaces the fabricated fixture with an actual Pi delegation against the offline T3 double. RED on c41c9dc, GREEN 42 Pi tests. 1,203 lines in session slice, 1,564 accumulated. High/high_risk.
L17. 4909276: 5 RED → 47 Pi tests GREEN, archive checksum and packaged sources passed. Session slice 1,345 lines (1,706 total), high/high_risk. review-6066120e89509c74: manual routes take precedence over inferred settings, cycle detection replaces the depth cutoff, local fork checkpoints and interrupted legacy initialization covered. Validator rejected nested recovery; lineage ended.
L18. 6c90fc9: nested interrupted and previously completed legacy checkpoints by owner. 2 RED → 49 Pi tests GREEN; macOS archive and checksum passed. High/high_risk. Session slice 1,439 lines (1,800 total). Independent recheck 2/2 and 2/2 probes passed.
L19. 83c5c2d unifies legacy initialization for truncated and later archived sources, 3 RED → 53 Pi tests GREEN, macOS build, checksum and source comparison passed. Session slice 1,503 lines (1,864 total), high/high_risk. Independent 3/3 tests and 3/3 probes passed. review-25a07bf131cd3760 approved and acknowledged. No Windows or live execution.
L20. Records 1507178 passive/not due. Local main 04d5446 → 1507178 via `git merge --ff-only integration/local-main-audit`; `git branch --no-merged main` empty, clean status, diff check passed. No push.
L21. Final offline checks on local main: 7 Rust + 35 distribution + 53 Pi tests passed, 0 skipped, quick installer passed (64 s total). Windows JS and smoke shell syntax only; no Windows runtime, live account, T3 archive smoke, remote release or live approval/cancellation checks. Engram mirror unavailable.
L22. Static audit: distinguish inherited/cleared options and catalog vs effective parent settings; verify launcher on reinstall, recover late uninstall interruption, exercise final installer and Pi in release CI, handle CRLF consistently and clarify the theme prompt for piped installs. No audit fixes applied.
