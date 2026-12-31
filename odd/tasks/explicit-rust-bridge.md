# Explicit Rust bridge
Implement an explicit role-routing tool without replacing native Gentle delegation. Local delivery; no publishing. Runners: Cargo and the Pi RPC integration suite.

## Specs

- S1 — "sí, comienza con la herramienta explícita en rust y pruébala con gentle-shell y t3 code reales". Keep routing in Rust; use the supported host tools through a thin Pi adapter.
- S2 — Preserve the agreed distinction: explicit tool selection, no interception of `subagent_run`, and external task tracking in T3. Fail closed if the host tool or selected route is unavailable.
- S3 — Verify against real Gentle Shell and T3 Code with isolated local state. "sí, habilita pi solo en la instancia temporal y haz la prueba de extremo a extremo". No authorization for existing settings, live accounts, or downloads.

- S4 — "pues continua con las demas pruebas, para asegurarte que todo funciona como deberia de funcionar y termina de implementar todo". Complete the remaining local implementation and verify failure, lifecycle, operator profiles, and installation/removal without expanding the prior live account scope.

## Tasks

- T1 — S1–S2. Inline tracer slice: deterministic Rust route resolution and explicit Pi tool; offline verified, independent review pending.
- T2 — S2–S3. Inline: real Gentle RPC and local T3 host verification; passed same-provider offline smoke.

- T3 — S4. Inline: typed lifecycle evidence, fail-closed handling and no retry; locally verified. Risk item 2: task trust and approval boundary.
- T4 — S4. Inline: versioned operator profiles and supported options, installation/removal and compatibility evidence; locally verified for the pinned versions.
- T5 — S3–S4. Real-host regression and natural-language Codex → Helium passed; extended live lifecycle still unverified.

## Log

- L1 — "sí, comienza con la herramienta explícita en rust y pruébala con gentle-shell y t3 code reales"
- L2 — The repository has an unborn branch with untracked user baseline files. Preserve them and do not mix them into an implementation commit. Forecast: roughly 400 authored lines, with real-host verification documented separately.
- L3 — Both Rust CLI tests observed RED then GREEN; all seven offline tests passed with real Pi/Gentle and a recording T3 double. No production transport or token access was added.
- L4 — T3 Code 0.1.18 accepted a temporary project on an isolated loopback server. Its default Pi provider is disabled; the real combined thread is pending explicit authorization to enable Pi only in that disposable instance.
- L5 — "sí, habilita pi solo en la instancia temporal y haz la prueba de extremo a extremo"
- L6 — Fixture streaming and prompt wrapping exposed an initial false-positive risk. Require successful real Gentle/bridge tool results, distinct parent and child PIDs, exactly one child, and the returned nonce. Real T3 then rejected `target.options: []` at Pi validation. Changed it to `{}` and pinned the wire shape in the double.
- L7 — Final proof: `sh test/t3-smoke.sh` passed against real T3 Code 0.1.18, Pi 1.12.0, and Gentle Shell 5.7.1; `cargo test --locked --offline` (2) and `npm test` (7) passed. Signed-in providers and model-based review were outside this run.
- L8 — Previous live scope completed on the local Antigravity instance: one Helium and one Neon child from scripted Pi; temporary provider removed.
- L9 — "pues continua con las demas pruebas, para asegurarte que todo funciona como deberia de funcionar y termina de implementar todo"
- L10 — Receipt probes observed RED then GREEN. The packed extension and installed release binary passed eleven offline tests and one real T3 same-provider smoke with a versioned profile. Cargo resolver tests: four PASS. No live account was used in these regression runs.
- L11 — "sí, haz la prueba con codex y helium en este mismo t3"
- L12 — "no, usa gentle-shell que tengo ya instalado, mi t3 instalado, configura gentle-shell ya como debe de ser en t3 y haz las pruebas"
- L13 — Configured persistent Gentle Shell provider with the installed bundled Pi and existing Gentle agent home. Real Codex selected explore without a tool/model name in the user prompt. Exactly one Helium child ran; independent parent and child reads both returned 889. Cleanup left the provider ready, with no test guard and no changes to other providers.
