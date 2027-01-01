# Bridge uninstall
Work on `feat/bridge-uninstall` and deliver `v0.1.3` on `main`. Use isolated macOS and Windows installer fixtures; no live uninstall.

## Specs
S1. «agrega el comando de gentle-t3 uninstall para desinstalar todo lo que se instala»
S2. «ok, corrige los bloqueantes y vuelve a ejecutar la revision, integra todo a main y sube a github con la version 0.1.3»

## Tasks
T1 — S1, S2 — parent — done: `07bb142` fixes interrupted-uninstall ordering; approved review `review-4c146c0cf922f3b9`; 27 installer, 7 Rust, and 15 Pi tests passed.
T2 — S2 — parent — done: v0.1.3 macOS archive checksum verified; both remote `main` and `v0.1.3` verified at `04d5446` after the atomic push.
T3 — S2 — parent — in progress: waiting on GitHub Actions and checking both public installers, archives, and checksums.

## Log
L1. elimina la rama esa de release... agrega el comando de gentle-t3 uninstall para desinstalar todo lo que se instala
L2. The Git safety gate blocked the separate branch deletion. For S1, the command must use the installation receipt to find the exact T3 home, preserve unrelated providers and files, and make explicit that removing the bridge also removes its local profiles.
L3. macOS installer suite 25 passed, Cargo 7 passed, offline Pi 15 passed, and quick installer and archive build passed. The correction should validate the staged directory before changing settings and explicitly remove only known artifacts rather than using recursive cleanup.
L4. ok, corrige los bloqueantes y vuelve a ejecutar la revision, integra todo a main y sube a github con la version 0.1.3
L5. Correction restored the staged directory and preserved the injected file. The targeted validator rejected path reuse through a replaced directory and premature cleanup failure on an absent file. No release tag or main update was attempted.
L6. continua
L7. Native review of the new committed candidate requires a correction for the interval where the installer directory has already moved but T3 still references its original launcher. No main update or release tag was pushed.
L8. pues dale, corrige
