# Model TUI and release automation
Keep the prebuilt macOS arm64 installer; no toolchain or manual configuration on the destination.

## Specs
- S1 — "quiero que la configuracion del perfil de los modelos se haga mediante una cli en tui, no quiero que se tenga que escribir algo en un archivo o setear variables de entorno o algo por el estilo"
- S2 — "debera de generarse en un action en github asi que hay que crear el workflow para genere ese instalador con todo lo necesario para solo descargar y ejecutar, en el readme debera estar el comando para hacerl"
- S3 — "este es el repo para que subas todo: https://github.com/rzjulio/gentle-t3-bridge.git". Do not use an unspecified remote credential or authenticated session.

## Tasks
- T1 — S1, inline, verified locally: reuse the validated route mutations behind a terminal menu.
- T2 — S2, inline, verified locally: create the tag-based macOS arm64 workflow and document download. Hosted workflow not yet run.
- T3 — S3, remote, blocked: requires the user to specify the authorized GitHub access channel.

## Log
- L1 — "quiero que la configuracion del perfil de los modelos se haga mediante una cli en tui, no quiero que se tenga que escribir algo en un archivo o setear variables de entorno o algo por el estilo... el tema de instalador, debera de generarse en un action en github asi que hay que crear el workflow para genere ese instalador con todo lo necesario para solo descargar y ejecutar, en el readme debera estar el comando para hacerl... este es el repo para que subas todo: https://github.com/rzjulio/gentle-t3-bridge.git"
- L2 — Risk: item 5 (installer release and CI). Observed RED for explicit TUI invocation; fixed the PTY test to drain terminal output during exit. Independent probes also passed for profile creation, activation, prompt cancellation, the release tag guard, and the documented command chain.
- L3 — `cargo test --locked --offline` (6 passed); `sh distribution/build.sh`, `node --test test/distribution.test.mjs` against the extracted executable (20 passed), and `shasum -a 256 -c` on the archive (passed). No real account, existing settings, or remote repository was modified.
- L4 — Native review assessed high (item 5); its selected STATUS command with lenses refused with invalid_request. No native approval was issued.
- L5 — "no, usa mi sesion de ssh para subirlo... ademas, quiero que el instalador funcione tambien en windows no solo mac"
- L6 — GitHub SSH repository returned no refs. Extend the release with Windows x64 using the existing T3 Pi executable contract and a native launcher; publish through the tag workflow, not a local GitHub CLI session.
- L7 — Risk: item 5 (native launcher, installer, and release workflow). Windows CI extracts the ZIP, checks its checksum, runs PowerShell against an isolated synthetic Gentle Shell/T3 home, launches the registered executable, and checks reinstall and model resolution. Independent verification identified the official `gentle-shell.cmd` launcher; the bootstrap now discovers it and passes a fixed relative probe path.
- L8 — Observed RED then GREEN for native argument and route forwarding. macOS: 7 Rust tests, 20 packaged distribution tests and archive checksum passed. The Windows suite cannot run on this Mac; hosted execution and live Windows provider checks are not claimed.
