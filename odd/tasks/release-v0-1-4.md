# Gentle T3 Bridge v0.1.4 release
Branch: `feat/hybrid-advisory` → `main` (fast-forward) · Delivery: explicitly authorized GitHub main and tag `v0.1.4`.
Verification: offline macOS suites, native work-unit review, GitHub installer workflow and published asset checks.

## Specs

- S1. “Integra todo en main, que no quede nada pendiente de hacer commit”
- S2. “y sube todo a GitHub con el siguiente tag que le toca”
- S3. “cuando termines y revises que está disponible la siguiente versión, ejecuta el comando para instalar la nueva versión”

## Tasks

- T1 · S1–S2 · release preflight, version metadata and verification · parent · done · `3998c9f`; local and independent checks passed, native review acknowledged. Risk: item 5 (release metadata and environment).
- T2 · S1–S2 · fast-forward main and publish the reviewed tag and main · parent · done · `3998c9f`, tag `v0.1.4` pushed atomically.
- T3 · S2–S3 · verify both installer builds, checksums and the public release · parent · done · tag workflow 53247179492, six assets and both checksums verified; macOS installer preflight passed without an upgrade.
- T4 · S3 · install and verify the new version against the existing setup · parent · blocked by missing supported in-place upgrade; do not uninstall, alter profiles, or overwrite managed files.

## Log

- L1. “Integra todo en main, que no quede nada pendiente de hacer commit, y sube todo a GitHub con el siguiente tag que le toca, cuando termines y revises que está disponible la siguiente versión, ejecuta el comando para instalar la nueva versión”
- L2. `git ls-remote --symref origin HEAD refs/heads/main 'refs/tags/v*'` confirmed remote `main` points to `04d5446` and highest tag is `v0.1.3`. No other branches or tags are in the publication scope.
- L3. `README.md` states a managed reinstall preserves routes but does not upgrade. The existing managed root and its profile and route table are present. The earlier real manual smoke validated the existing installation only. The requested publication proceeds separately from the unsupported installed upgrade.
- L4. Read-only local preflight scanned all 27 unpublished commits (including intermediate changes), found no credential-pattern or private-asset hits and no checked-in PR-only policy, and confirmed a fast-forward from local `main`. Past installer and session-profile work units have recorded acknowledged reviews in `odd/tasks/local-main-audit.md`; the advisory units are recorded in `odd/tasks/hybrid-advisory.md`.
- L5. Exact tag/version check failed against `0.1.3` and passed after updating both Cargo files. `cargo test --locked --offline` passed 14 tests; the independently isolated `cargo metadata --locked --offline` passed. The `v0.1.4` macOS archive checksum, 35 distribution tests, quick installer and rendered script syntax passed. Windows fixture syntax passed; Windows runtime requires GitHub CI. The public GitHub API reported the prior stable release has six assets and `installer.yml` is active.
- L6. Release work unit `fb29b9e..3998c9f` (28 authored changed lines) assessed high; native review `review-ed6f93cde0f3180f` was approved and acknowledged. Local `main` fast-forwarded from `d58dc46` to `3998c9f`, working tree clean. Created annotated `v0.1.4` and ran `git push --atomic origin refs/heads/main:refs/heads/main refs/tags/v0.1.4:refs/tags/v0.1.4`; GitHub accepted both refs. No force-push or re-tagging.
- L7. GitHub tag workflow [53247179492](https://github.com/rzjulio/gentle-t3-bridge/actions/runs/53247179492) passed macOS, Windows and publication. The public release is stable, with all six assets downloaded and both archive checksums verified. Re-rendering the verified macOS archive reproduced the published installer byte for byte.
- L8. Executed the published installer with `--dry-run --no-theme` against the managed paths. It exited 0 and reported `Gentle Shell is already registered`. Local hashes matched before and after for binary, extension, active routes/profile and T3 settings. Actual upgrade and live validation of v0.1.4 remain blocked; the earlier live manual result applies only to the existing installed copy.
