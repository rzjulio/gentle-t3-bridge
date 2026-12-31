# Installer and model CLI
Bundle a prebuilt bridge and register it with the existing T3/Gentle Shell installation. Local delivery only. Runners: Cargo and Node's test runner.

## Specs

- S1 — "haz una cli para configurar los modelos": configure profiles and assign or remove models through a local CLI. Preserve the existing text route format and standalone resolver behavior.
- S2 — "no quiero que en la maquina nueva tenga rust": install from a platform-specific archive with a prebuilt Rust executable, using the already installed Gentle Shell runtime; no compiler, dependency download or separate Node setup on the destination.
- S3 — "el mismo instalador deberia de instalar todo automaticamente en t3 este bridge y el gentle-shell en t3": discover the installed Gentle runtime and authenticated agent home through supported local interfaces; automatically add a ready-to-use T3 provider with the extension, routes, role instructions and Codex parent. Leave other providers and existing logins untouched.
- S4 — "el usuario en una nueva maquina lo unico que debe hacer es instalar gentle-shell e iniciar codex y luego instalar t3 e iniciar sesion en antigravity y despues instalar este bridge y el hara todo el resto para terminar de configurar gentle-shell en t3 al 100%": no manual Pi config or provider editing on the supported target. Fail without changes if prerequisites are missing or the provider would overwrite an unmanaged one. Do not publish or test live accounts.

## Tasks

- T1 — S1. Inline: model CLI with prebuilt Rust resolver validation; eight integration checks pass.
- T2 — S2–S3. Inline: self-contained installer and native local runtime discovery; isolated real T3 smoke passed. Risk item 5 (installer), item 2 (live settings boundary).
- T3 — S2–S4. Inline: isolated integration, regression, and local artifact delivery; full local regression passed.

## Log

- L1 — "haz una cli para configurar los modelos y un instalador para no tener que hacer todo eso a mano, no quiero que en la maquina nueva tenga rust, no deberia de necesitar eso, tambien, el mismo instalador deberia de instalar todo automaticamente en t3 este bridge y el gentle-shell en t3, basicamente el usuario en una nueva maquina lo unico que debe hacer es instalar gentle-shell e iniciar codex y luego instalar t3 e iniciar sesion en antigravity y despues instalar este bridge y el hara todo el resto para terminar de configurar gentle-shell en t3 al 100%"
- L2 — First supported bundle: macOS Apple Silicon, the currently tested platform. The destination uses Node already bundled with Gentle Shell; no external dependencies added. Existing manual configuration on this machine is not a clean-install test target.
- L3 — Observed RED with missing management command, then GREEN for automatic registration, non-mutating dry run, idempotence, CLI routes, collisions and prerequisites. Installed release into disposable real T3 and exercised one real local child with a scripted model; actual installed Gentle Shell also passed the Rust-free dry run. No live model or existing provider configuration changed.
- L4 — Independent installer verifier found no blocker. Ported launcher-quoting and malformed-settings probes. Final local proof: six installer/CLI checks, six Rust and fourteen offline Pi checks, checksum verification, actual installed-runtime dry-run without Rust in PATH, and real disposable T3 acceptance with the release installer and scripted Pi model.
- L5 — Native findings confirmed the relative destination bug and the compare/rename race. Relative paths are now resolved before scratch setup, and registration runs under T3's existing exclusive ownership lock and refuses a live server. The original frozen selection omitted the pre-existing build prerequisites in this unborn repository; a complete release review must include them.
- L6 — The prebuilt archive rejected ambiguous options, preserved an alternate parent on a bare reinstall and passed the real isolated T3 test; the CLI lock survives process interruption without becoming stale. Recovery now canonicalizes the T3 home, validates the active configuration and serializes publication under T3 ownership. A controlled test pauses fresh publication while a recovery invocation tries to register; the second run cannot mutate settings or delete the installation. Final local tests: 18 distribution + 6 Rust + 14 Pi; checksum and real isolated T3 smoke passed. Final native receipt pending; no publication.
