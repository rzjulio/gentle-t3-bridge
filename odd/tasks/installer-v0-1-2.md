# Installer v0.1.2
Deliver the `v0.1.2` tag and fast-forward `main` to the release commit. Checks: local macOS suites and GitHub Actions installers.

## Specs
S1. «ok, publica el instalador para que ya lo pueda instalar con la version 0.1.2»
S2. «nmbre, subelo a main! no quiero la rama»

## Tasks
T1 — S1 — parent — done: `f7029d7` plus `d31f0d4`; all 24 installer tests passed and committed-range review `review-a4ee93d07d5ba187` closed approved.
T2 — S1 — parent — done: Cargo metadata set to `0.1.2`; local preliminary package, quick installer, checksum, and seven Rust tests verified.
T3 — S1, S2 — parent — done: GitHub `main`, local `main`, and `v0.1.2` point to `7fc64e2`; GitHub Actions run `53043792937` published the release and all six nonempty assets were verified in the public release.

## Log
L1. ok, publica el instalador para que ya lo pueda instalar con la version 0.1.2
L2. Use `feature-branch-chain`; only the release tag needs publication. The release workflow builds and tests macOS and Windows before uploading both installers. The local task log is not part of the release payload.
L3. The committed-range candidate differs from the earlier approved workspace candidate. Native review corroborated an alias/function shadowing case; the approved release cannot yet be tagged.
L4. haz commit y sube a github
L5. nmbre, subelo a main! no quiero la rama
