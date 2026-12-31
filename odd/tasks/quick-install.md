# Quick installation and Node 24 Actions
Scope: local implementation on main; no tag or remote update requested. Runner: shell, Node, PowerShell on CI.

## Specs
- S1 — "hay que solucionar esto" (screenshot showing Node 20 action warnings and a hosted ARM64 capacity notice).
- S2 — "que hace el job de release?"
- S3 — "hay que mejorar el modo en el que se instala, son comandos demasiados largos, la idea es que sea un script sencillo que se ejecute y haga todo"
- S4 — "revisa que este actualizado el readme con todo lo que hace y como funciona el bridge"

## Tasks
- T1 — S1, S2, inline: update Action runtimes and preserve the release gate.
- T2 — S3, S4, inline: publish version-matched bootstrap scripts and document the install/usage flow.

## Log
- L1 — "hay que solucionar esto ... ademas, que hace el job de release? ... ademas, hay que mejorar el modo en el que se instala, son comandos demasiados largos, la idea es que sea un script sencillo que se ejecute y haga todo, revisa que este actualizado el readme con todo lo que hace y como funciona el bridge"
- L2 — Risk: item 5 (installer and release workflow). Hosted availability is distinct from action runtime warnings.
- L3 — Confirmed `node24` in all four selected upstream action manifests. ARM64 queue capacity is a GitHub-hosted runner notice, not a deprecation.
- L4 — The unauthenticated repository and release endpoints returned 404. Generated scripts embed each archive and digest, avoiding an unauthenticated second download. The release job checks all six files exist before creating the release.
- L5 — macOS fixture RED (template absent), then GREEN (offline extraction, argument forwarding, checksum failure before execution), 7 Rust tests, 20 packaged distribution tests, real archive render and shell syntax, YAML structure, and diff whitespace checks. Windows test is wired into CI, not run on this Mac. No remote write.
