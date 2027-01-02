# Evidence and verification

## Protected macOS permission host

On macOS arm64, `GENTLE_T3_BRIDGE_BIN="$PWD/target/debug/gentle-t3-bridge" node --test test/distribution.test.mjs test/macos-mode-host.test.mjs` passed 44 tests (16 s). `sh test/quick-install.sh`, `sh -n distribution/install.sh` and `git diff --check` passed. The initial installer rejected `--confirm-modes` and did not document it. A scratch comparison with `5e52dc5` found identical exit status, stdout and stderr for rejected `--confirm-modes` input to models list/use/set/tui and uninstall on a missing installation.

With temporary homes, a loopback-only network sandbox, the offline model and the simulated auth check from `test/t3-smoke.sh`:

- `sh distribution/build.sh "$S/dist"`, `shasum -a 256 -c *.sha256` and the extracted `install.sh --root installed --t3-home t3 --parent-model openai-codex/gpt-6.2-sol-fixture --confirm-modes` passed. The sandbox denied compiler cache writes and the local nightly `rust-objcopy` could not load LLVM to strip debug info; cargo still produced a working binary.
- T3 Beta 0.1.18 `thread start` / `thread send --wait --json` in one disposable thread accepted status and Normal, rejected the default change and YOLO alias, then returned the exact scripted chat nonce. No real account or graphical T3 client was exercised.
- In Pi 1.12.0 / Gentle 5.7.1 the installed launcher blocked alternate controls and a compound message. Leaving the native Auto dialog unanswered returned a failure after expiry, and status still reported Normal with default Normal. With the host's test confirmation dependency instead of a real click, Pi reported Auto → YOLO → Normal in one session and retained the Normal default. A physical Enable click remains untested.

## Offline probe

Run on macOS against already installed Pi and Gentle packages. The probe uses npm for the test command, no package installation, and no bridge runtime dependencies. The Pi peer is pinned exactly in the manifest; the runner checks the installed Pi and Gentle versions before starting. There is no dependency lockfile because the probe uses existing host packages rather than resolving a dependency tree in this repository.

```sh
cargo build --locked --offline
PI_BIN="/path/to/pi" GENTLE_PACKAGE_DIR="/path/to/node_modules/gentle-pi" \
GENTLE_T3_BRIDGE_BIN="$PWD/target/debug/gentle-t3-bridge" npm test
```

| Component | Observed |
| --- | --- |
| Node | 26.13.1 |
| Pi peer and test runtime | 1.12.0 from the Gentle Shell installation prefix; the unrelated Pi on PATH was 1.8.0 and was not tested |
| Gentle Shell package | `gentle-pi` 5.7.1 from the existing Gentle Shell runtime installation |
| Installed T3 Code Beta | 0.1.18 from the application bundle; not launched by the probe |
| Read-only reference checkouts | Gentle Shell `2596657bbd05fe94faae39802f0ac6ef761847a0`; T3 `317b7f897cd506694b2732e529b2ca8bf1cdfcd2` |

The launcher denies IP network access to the suite and its descendants. Each Pi parent starts with explicit extensions, a fresh workspace, agent directory, HOME and XDG directories, and a disposable session. A scripted provider drives the public Pi RPC interface. It records child model starts with process IDs. A separate test fixture supplies recording doubles for capabilities and delegation. At the time of M0/M1 the manifest loaded an inert entry point; the current test tools still do not ship with the package.

| Probe | Observed evidence |
| --- | --- |
| M0 control | Without the bridge, `subagent_list_agents` found the synthetic local role. `subagent_run` returned the child nonce and a native task ID; `subagent_status` and `subagent_result` returned completed state and the same nonce. One distinct Pi child process reached its model. Aborting a separate in-flight run left a native task marked cancelled. |
| M1 A — nested execution | Real Pi ran capabilities and delegation under the outer call with distinct nested IDs and returned the double's result to the outer tool. A permission hook denial, invalid arguments, missing tool, and model-only tool added zero launches. The real T3 registration/loadout and its user approval path were not exercised. |
| M1 B/C — ordinary delegation | With the bridge and observer loaded, both the synthetic route candidate and the ordinary local role launched exactly one native Pi child each. No T3 double executed. Blocking the candidate in a separate call stopped launch and returned a tool error, not a native task ID or successful value. This is negative evidence, not the mapped acceptance case. |

**Decision:** stop before M2. In the pinned Pi API, `tool_call` receives the event context and can block or change input, but cannot supply an alternate successful execution. Nested execution belongs to a registered tool's execution context. In the pinned Gentle implementation, `subagent_run` resolves the role and builds the admitted request inside its own execution, then dispatches through the native runner. No supported external hook was found between those steps for substituting an executor while retaining the task lifecycle. Do not turn a pre-admission hook, duplicate tool registration, or post-result handler into a workaround.

The host source registers a model-only alias and public tools with host-selected exposure; callable doubles do not prove that real T3 tools will be available to a separate tool. Effective profile visibility across unsaved edits/resume, T3 approval and cancellation transport, and any real external launch remain unverified. A separate bridge-owned tool would change tool selection and would track external tasks in T3 rather than in native Gentle history. It requires an explicit product decision.

The initial nested test failed before the test extension existed. The first native control run exposed the actual task ID path (`details.gentleAgents.taskId`); the first cancellation probe expected a progress update that RPC did not emit and was replaced with notification from the fixture's worker-start trace. The final offline command passed all five tests; live acceptance was not run.

## Explicit bridge verification

The approved contract is an explicit Pi tool with a dependency-free Rust route resolver. The bridge snapshots the operator's profile, verifies tool origin and callable exposure, validates the exact instance, model, pinned driver and typed options against the capability catalog, then invokes T3 once in bounded wait mode. It retains request IDs and receipts in the current Pi session without storing task text in those receipts. It passes through the native result and continuation. T3 still owns current state, delivery, approval, and cancellation. No background daemon or per-message capability probe is added; resource use has not been benchmarked.

- `cargo test --locked --offline`: seven Rust tests passed in the v0.1.1 macOS build, including legacy configuration, exact profile selection, and malformed or duplicate configuration rejection.
- `npm test` with the paths above: fourteen tests passed on real Pi 1.12.0 / Gentle Shell 5.7.1 with a T3 contract double. New coverage includes mismatched receipts and missing execution evidence, pending approval and child work, wait expiry, abort signal propagation without pretending to cancel the child, session isolation and resume, and parallel sessions with different profile selections. The double rejects a missing model, wrong driver, and wrong option type before launch.
- `test/t3-smoke.sh` covers the supported release archive: first install, unchanged settings on reinstall, model route selection, and one real T3 child through the installed provider. See the command below.

### Run the real T3 archive smoke

Build and extract the macOS archive first. Use the matching installed offline Pi/Gentle dependencies above, not a live account:

```sh
PI_BIN=/path/to/pi GENTLE_PACKAGE_DIR=/path/to/node_modules/gentle-pi \
T3_BIN=/path/to/t3 GENTLE_T3_DISTRIBUTION_BUNDLE=/path/to/extracted/archive \
sh test/t3-smoke.sh
```

The first real delegation exposed two harness issues: T3 can wrap the prompt and its Pi adapter reads streamed text, not only the final message. The fixture now checks the parent and child independently. Actual Pi tool validation also rejects `target.options: []` even though the server accepts arrays; the adapter sends an object and the double enforces this contract.

The smoke harness creates and removes its own T3 and Pi state, registering the packaged Gentle Shell provider in disposable settings. Its sandbox allows loopback, not external IP traffic. It verifies the real same-provider path with a versioned profile; the earlier live probe below verifies Antigravity cross-provider selection with the previous route format. The natural-language Codex case below was verified separately. Live approval/cancellation and runtime compatibility beyond the pinned combination remain unverified.

### Live cross-provider probe

On 2026-12-31, the user approved two synthetic calls through the running local T3 Code 0.1.18 and its existing signed-in Antigravity instance. A temporary Pi 1.12.0 parent loaded the real Gentle extension and Rust bridge with a scripted offline parent model. Each thread issued exactly one `gentle_t3_delegate` call. The bridge dispatched through T3's native tools, not through a direct Antigravity invocation.

| Role | Requested model | T3-reported executed model | Child reply independently read back and received by parent |
| --- | --- | --- | --- |
| Helium | `gemini-helium` | `gemini-helium-high` | `GT3_H_685` |
| Neon | `gemini-4-neon` | `gemini-4-neon-high` | `GT3_N_607` |

Both Antigravity children completed with no pending child runs, and the parent receipts matched the independent T3 thread reads. No launch was retried and no project files were sent. The temporary Pi provider was removed and confirmed absent from the live catalog; all other provider settings matched the baseline. The test workspace was removed and the synthetic T3 history was retained. This scripted run alone does not verify natural-language selection, model performance, or extended lifecycle behavior.

### Natural-language Codex → Helium

On 2026-12-31, the user authorized integrating their installed Gentle Shell with their already-running local T3 Code. The persistent provider is named **Gentle Shell**. It points to the Pi binary bundled by the installed Gentle Shell release (Pi 1.12.0/Gentle Shell 5.7.1), uses the same authenticated agent home, and loads the bridge and a short role-selection policy from a dedicated trusted local directory. No credentials were copied or printed. Existing T3 providers were unchanged.

The installed macOS Gentle Shell supervisor rejected Node's socket stdin before any model turn. Adapting stdin to a real pipe allowed startup, but the supervisor dropped custom bridge environment variables; in that attempt Codex selected the bridge but it correctly stopped before Helium. The supported configuration is T3's Pi driver with the installed bundled Pi binary and the existing Gentle Shell agent home, which already declares the Gentle package. This keeps the same Gentle installation and login without an RPC pipe shim or a second login.

In the final scratch thread, the user prompt asked in Spanish for another agent to add 731 and 158 without tools or files. It did not name the bridge, role, or model. Codex `openai-codex/gpt-6.2-sol` selected `gentle_t3_delegate` with `explore` under the configured role policy. The test-only guard recorded one Helium dispatch. T3 reported `gemini-helium-high`; reading the Helium child and Codex parent separately confirmed both returned **889**. The guard and scratch files were removed; the **Gentle Shell** provider stayed enabled and ready. The live test did not exercise a real approval or cancellation.

The offline suite for this installation initially exposed a test-only macOS file-watch race: the synthetic accepted marker existed but the change notification was missed. The acceptance-marker wait now uses a bounded stat watcher; the extension and launcher behavior do not depend on that test watcher.

## Advisory preview (phase 1)

The normal extension load does not activate preview. The offline fixture alone enables it, through trusted extension code, in disposable Pi RPC sessions. The normal bridge has no preview command or tool. The preview adds one request-local section when the bridge tool and expected host tools are available. It preserves the structured native prompt, leaves forced prompts alone, and rejects bridge delegation before the resolver or T3 is called. No Rust process is added to prompt composition; the existing Rust resolver remains responsible for routing.

```sh
prefix="$HOME/.local/share/gentle-shell/install-recovery/prefix"
PI_BIN="$prefix/bin/pi" GENTLE_PACKAGE_DIR="$prefix/lib/node_modules/gentle-pi" \
GENTLE_T3_BRIDGE_BIN="$PWD/target/debug/gentle-t3-bridge" \
/usr/bin/sandbox-exec -p '(version 1)(allow default)(deny network-outbound (remote ip))(deny network-inbound (local ip))(deny network-bind (local ip))' \
node --test --test-name-pattern='advisory (capture|preview)' test/offline.test.mjs
```

- Baseline: `cargo test --locked --offline` passed 7 tests, `cargo build --locked --offline` passed, and the 53-test sandboxed `npm test` run passed in 47 seconds.
- Focused RED/GREEN: one control passed and four cases failed with a missing advisory section before implementation; all five passed afterward. The trace checks both extension load orders, a native child, direct tool rejection with zero host lookups and launches, and profile, tree, retry, compaction, reload, resume and fork behavior. This does not establish real model judgment, a human-only activation path for production, or consultation dispatch.
- Parent checks: sandboxed `npm test` passed 58 tests; `cargo test --locked --offline` passed 7 and `cargo build --locked --offline` passed. `node --test test/distribution.test.mjs` passed 35 tests, `sh test/quick-install.sh` passed, and `sh distribution/build.sh` produced the macOS arm64 archive. The macOS archive checksum passed, and real Pi loaded the extracted extension in the sandbox: the default-mode control preserved native tools and manual delegation with the archive's Rust binary. No preview fixture shipped in the archive. `node --check test/windows-distribution.test.mjs` passed; Windows execution was not checked.
- Independent verification found guidance appeared for a manual-only profile and the virtual `parent` profile, despite zero dispatch. The new regression failed with `1 !== 0`. After the Rust route check at preview activation and profile changes, all 6 focused probes passed; the sandboxed `npm test` suite passed 59 tests. The lifecycle probe also reopened the session in a separate Pi process with preview off. A scratch differential against `d58dc46` confirmed identical public stdout, stderr, and exit code for manual profile status, selection, clearing, rejection, and explicit delegation.
- Native review R3-001 found a silent rejection when preview activation was requested while Pi was busy. The first standalone model fixture timed out on abort; a cancellable native worker reproduced the missing RPC error reliably. The test then passed with an explicit error and preview still off, and the sandboxed `npm test` suite passed all 60 tests. The targeted validator approved the correction in `77b9b62`; the native acknowledgement closed the review. No real T3 child was tested in this phase.

## Confirmed consultation prototype (phase 2)

The packaged bridge still exposes manual delegation only. The isolated Pi fixture sends a fixed synthetic question to a recording tool, not to a T3 delegate. It checks the exact text and destination shown for confirmation, including the options, before accepting one dispatch with a recorded intent. The recorder produces simulated outcomes; no real T3 child, human identity, or workspace isolation is established. [Production remains gated](advisory/02-confirmation.md#current-host-boundary).

- The implementation run observed failures for the missing confirmation and guards before implementation, then 80 sandboxed Pi tests passed. The scratch differential against `863936e` passed for existing manual delegation, profile, and receipt behavior, including inherited options omitted, cleared, explicit and unknown. The early full run exposed stale warning assertions; the corrected 80-test suite passed.
- The parent verified 7 Rust tests, 80 offline Pi tests, 35 distribution tests, the quick installer, the macOS archive checksum, and the extracted package's default-mode control. The 20 independent focused probes passed. Two additional public probes passed for abort with late approval and for a known pending receipt after reload, and the final sandboxed `npm test` suite passed all 82 tests. A profile change also changes the Pi session leaf in the current fixture; the profile case does not isolate those two bindings. No Windows runtime or live T3 verification ran. The native review of `d95e315` was approved and acknowledged.

## Task lifecycle prototype (phase 3)

The Rust reducer classifies normalized evidence without calling any provider, reading a task result, or persisting state. The [wire contract](advisory/03-lifecycle.md#internal-reducer-protocol-t3--t6) is for isolated recorder work. Public Pi notifications do not carry trusted T3 completion metadata to the saved extension, so no production async follow-up or cancel path is enabled.

- RED/GREEN: six public lifecycle CLI tests failed before the command existed and passed after implementation. `cargo test --locked --offline` passed 13 tests. A scratch differential against `1a3a93e` matched stdout, stderr, and exit status on 13 existing resolver and launcher cases. The documented wire example matched. The parent also passed 82 sandboxed Pi tests and 35 distribution tests.
- Independent CLI verification found that cancellation and lost-status observations could drop the first known child ID. The new public regression failed on a missing child before the fix. It passed after retaining the identity, including rejection of a different child and delivery of the matching result; the full Rust suite passed all 14 tests.
- The targeted independent test and a second public CLI probe passed after the fix. The native review of `667078d` was approved and acknowledged. Formatting was not checked by `cargo fmt --check`: `rustfmt` is absent from both installed Rust toolchains. No component download was attempted.
- Pi recorder integration: 17 expected RED failures before wiring, then 41 focused tests passed, including 18 lifecycle probes. The scratch comparison against `66b9792` matched manual and phase 2 tool output, stderr, and exit status after normalizing generated IDs. An additional revocation test initially observed a recorder launch after the mode changed during staging. After moving the send behind the bridge's final approval guard, it passed with zero launches and an interrupted local intent. The independent sandbox run passed 19 focused probes, but found the separate lifecycle receipt still read `intent`. The public lookup regression reproduced this before the fix, then passed with both receipts `interrupted`, no task identity, and zero calls. The parent full run before this last receipt-only correction passed 101 Pi, 14 Rust, and 35 distribution tests; the Windows fixture passed syntax checking, not runtime validation.
- The focused recheck passed revocation and lost dispatch; 21 targeted Pi checks passed after the receipt fix. Native review required preserving verified task IDs before delivery and enforcing the approved wait deadline. The RPC abort first reproduced missing IDs; the deadline regression first timed out after 45 seconds. After the correction, both passed (deadline case 40.45 seconds), and sandboxed `npm test` passed all 103 tests. Review of `f69d26d` plus `db78428` was approved and acknowledged.

## Final advisory compatibility checks (phase 5)

Runtime revision `db78428`; macOS 27.2.1 arm64, Node 26.13.1, Pi 1.12.0, Gentle Shell 5.7.1 and Rust nightly 1.99.0 (`14cae6813`). No real T3 server or accounts were used.

- `cargo test --locked --offline` (14 passed); sandboxed `npm test` (103 passed, including the real 40-second simulated deadline); `node --test test/distribution.test.mjs` (35 passed, including reinstall preservation and clean removal); `sh test/quick-install.sh` (passed); `node --check test/windows-distribution.test.mjs` (passed syntax checking only).
- `sh distribution/build.sh <temp-output>` built the arm64 archive and `(cd <temp-output> && shasum -a 256 -c <archive>.sha256)` passed. The packaged runtime files matched `src/index.ts` and `src/receipts.ts`; no test fixtures shipped. After adding the fixture files to the extracted scratch tree, the sandboxed `node --test --test-name-pattern='advisory capture|advisory preview: native prompt|advisory confirmation: exact synthetic|advisory lifecycle: (inline|reference) presents once|abort before inline delivery' <extracted-extension>/test/offline.test.mjs` passed all 7 probes against the extracted Pi extension and Rust binary. The probes cover default manual mode, both extension orders, exact synthetic approval, and inline/reference recovery including interrupted delivery.
- No Windows build or runtime, real T3 archive smoke, live model behavior, or production access boundary was verified. `test/t3-smoke.sh` requires a supported local T3 CLI; one was not found in the checked paths. The normal manual bridge remains available; the offline advisory controls are not shipped.

### Advisory performance on macOS

Measured the release Rust binary and the same pinned Pi fixture at `db78428` in disposable homes. The first attempt's external RSS sampler was denied; the delegated follow-up did not return results. The recorded run sampled RSS from inside Pi, kept the existing IP-denial policy, and verified both a blocked listen and a blocked connect (`EPERM`).

The scratch driver reused the `session` and `turn` helpers from `test/offline.test.mjs` and `fixtures/advisory-preview.ts`. It archived `db78428` into temporary storage, built it with `cargo build --release --locked --offline` and ran the driver with the sandbox profile in `test/offline.sh`. Four fresh Pi processes per mode were run in alternating pairs, with eight warmups and two groups of 48 identical scripted turns per process (384 measured turns per mode). Startup is process spawn to `get_state`, **before** toggling preview. Turn latency is RPC send to `agent_settled`. An in-process command sampled current and peak RSS after warmup and at both group boundaries. A local wrapper counted Rust invocations; the first model request confirmed the expected advisory state. No host capability lookup or T3 launch occurred in either mode.

| Metric | Preview off | Preview on |
|---|---:|---:|
| Pi ready, median (range), ms | 2,390.13 (2,168.92–2,720.98) | 2,099.79 (2,083.19–2,141.65) |
| Toggle command, median, ms | 0.95 | 5.78 |
| Turn latency, p50 / p95, ms | 1.22 / 1.76 | 1.22 / 1.50 |
| Pi process peak RSS, median, MiB | 395.46 | 398.15 |
| Current RSS growth from first to second group, MiB | 0.22–0.86 | 0.98–1.17 |
| Resolver processes per session: startup / toggle / turns | 1 / 0 / 0 | 1 / 1 / 0 |

A separate 90-sample release-binary reducer run (after 10 warmups) measured 1.31 ms p50 and 1.40 ms p95, including process startup and a 205-byte stdin request plus stdout validation. Routing and lifecycle validation stay in dependency-free Rust; TypeScript handles Pi prompt hooks, confirmation, session records and T3 tool calls. Keeping prompt composition local avoids a resolver subprocess on each turn.

The scripted workload showed unchanged median turn latency, about 2.7 MiB higher median peak RSS with preview, and about 4.8 ms extra setup at activation. Startup samples cannot show a preview speedup because activation follows startup. The on-mode RSS rose slightly more over the second group; all processes exited cleanly. These short runs do not establish long-session memory bounds, real model latency, or universal compatibility.

## Published v0.1.4

GitHub `main` and annotated `v0.1.4` were pushed atomically at `3998c9f77b595a9d478f20d342767cbb83a1e3b2`. Both platform builds and the publication job succeeded in [the tag workflow](https://github.com/rzjulio/gentle-t3-bridge/actions/runs/53247179492). All six [public release assets](https://github.com/rzjulio/gentle-t3-bridge/releases/tag/v0.1.4) downloaded successfully, and the macOS archive and Windows ZIP matched their published SHA-256 files.

The published macOS script matched the output of `python3 distribution/render-installer.py` recomputed from the verified release archive. `sh install-macos.sh --dry-run --no-theme --root <managed-root> --t3-home <bound-t3-home>` exited 0 and reported `Gentle Shell is already registered`. Local comparisons confirmed the installed binary, extension, routes, active profile and T3 settings did not change. The preflight does not install the new code or validate its live runtime. No uninstall, live provider test of v0.1.4 or upgrade was performed.

## Installer and model CLI

### Bundled profile matrix

- The focused installer test failed before the change: a fresh install selected `research` instead of `moderado`. With the new defaults, `GENTLE_T3_BRIDGE_BIN="$PWD/target/debug/gentle-t3-bridge" node --test test/distribution.test.mjs` passed all 21 tests. The regression test checks all 36 routes through `models check` and verifies that reinstall preserves both the active profile and an edited route.
- `cargo test --locked --offline` passed 7 tests; the offline `npm test` command above passed 14 tests with the existing pinned Pi and Gentle packages. `sh test/quick-install.sh` passed and `sh distribution/build.sh` built and extracted a macOS Apple Silicon archive in temporary storage.
- Windows and the real T3 archive smoke were not executed for this change; their updated fixtures passed `node --check test/windows-distribution.test.mjs` and `sh -n test/t3-smoke.sh`. The requested routes were not exercised against live model accounts.

### Short command on macOS

- The focused test failed before the change because the installer printed an absolute command and did not create a shortcut. The same test passed with a temporary `HOME` and `PATH`: it invoked `gentle-t3` by name, checked bare-command TUI entry, verified dry-run and reinstall behavior, and confirmed an existing command was left untouched.
- The full `test/distribution.test.mjs` suite passed all 22 tests. `sh test/quick-install.sh` passed, and `sh distribution/build.sh` produced an archive whose extracted `manage.mjs` matched the tested source. No live installation or Windows runtime was changed or exercised for the shortcut.

### Review follow-ups

- A new PTY regression test failed while the TUI displayed only `Active: moderado`. The menu now shows `ACTIVE PROFILE: [name]`, opens profile selection on the active profile with an `[ACTIVE]` marker, and confirms activation with `[ACTIVATED] Profile: name`. `GENTLE_T3_BRIDGE_BIN="$PWD/target/debug/gentle-t3-bridge" node --test test/distribution.test.mjs` passed all 29 tests.
- A focused distribution test verifies `--theme` atomically publishes the bundled `Working Clear` JSON, skips a default install, is idempotent, and refuses to overwrite different content. `sh test/quick-install.sh` verifies forwarding `--theme` through the generated quick installer.
- Pi integration tests failed before the session-profile tool existed. They now verify that selecting `parent` uses the inherited provider/model with inherited options omitted, resuming, branching or forking the same session preserves trusted override lineage, a new chat reloads and uses the managed global profile while the open chat keeps a persisted route snapshot, configured profiles can be selected for one session, and `clear` restores the global profile. Additional cases distinguish a configured route named `parent` from the virtual selector, accept CRLF routes on macOS and Windows layouts, reject invalid global profiles and malformed or foreign session entries, preserve manual environment-based `bin` executables and a configured profile named `default`, and recover from malformed session state with an explicit valid selection. The offline suite passed all 28 tests with the pinned Pi/Gentle fixtures.

- A focused installer test reproduced a shadowed `gentle-t3` when an earlier `PATH` entry contained a symlink followed by `..`. It now passes: the installer prints only its full command, without suggesting a `PATH` reorder, and the shell still finds the original command first.
- The offline Pi/T3 fixture reads the installed `moderado` routes without overriding them. It records one `gentle-ai-worker` launch on `gentle-shell` for `openai-codex/gpt-6.2-sol` with exactly `thinking: "medium"`. Without the fixture catalog entry, the focused test failed because the route was ineligible; with the catalog entry, it passed.

### Managed uninstall

- The focused macOS distribution test first failed with `Unknown command`, then passed after implementation. It checks non-interactive confirmation, refusal to remove unexpected files or a mismatched provider, refusal while T3 is active, and successful removal of only the managed provider, files, and shortcut in a disposable installation.
- `node --test test/distribution.test.mjs` (with the resolver path set) passed 25 tests; `cargo test --locked --offline` passed 7, and the pinned offline Pi suite (`npm test`) passed 15. The quick-installer smoke and macOS archive build also passed. A temporary baseline comparison confirmed unchanged exit status, stdout, and stderr for install while T3 is active and for the invalid `models uninstall --yes` invocation. An initial comparison fixture used the symlinked Node path and was rejected; using the resolved Node executable passed the comparison.
- `node --check test/windows-distribution.test.mjs` passed. The Windows uninstall fixture was updated but not executed on this macOS host. No live installations were removed.

- The staged-file regression injects an unexpected file during rename and verifies that it is restored. Two additional focused probes replace a staged directory with a symlink or remove a managed file before cleanup. Both failed against the previous cleanup and passed with directory identity checks and relative deletion: the external file is preserved, and an already-missing managed file does not stop cleanup. The full macOS installer suite then passed 26 tests; Rust (7), offline Pi (15), the quick installer, and the v0.1.3 archive checksum passed as well.

- A focused interruption fixture kills the uninstaller immediately after its first durable rename. Before the ordering fix, T3 still referenced the already-moved launcher. After the fix, only the bridge provider was gone, the original CLI and profiles were still present, and a retry finished the uninstall. The other focused uninstall tests also passed with the rollback and staged-file guards in place.

### v0.1.1 release baseline

- `sh distribution/build.sh` builds the macOS Apple Silicon archive and its SHA-256 file. Rust and Cargo run on the build machine only. The destination uses the Node and Pi reported by the existing Gentle Shell launcher.
- `GENTLE_T3_BRIDGE_BIN=/absolute/path/to/gentle-t3-bridge node --test test/distribution.test.mjs`: 20 tests passed in the v0.1.1 macOS build. They cover registration and CLI routes, ownership locking and recovery, malformed settings and paths, a controlled fresh-publication/recovery overlap, prerequisites, and preservation of unrelated settings.
- The real installed Gentle Shell completed the archive's read-only preflight with no Rust on PATH and a disposable T3 settings file. No existing providers were changed.
- The **archive installer itself** registered a provider in a disposable T3 0.1.18 with real Pi 1.12.0 and Gentle Shell 5.7.1. Only authentication and the model were synthetic. The installed CLI changed the target role, Gentle discovered its native role, and a real T3 child returned its nonce to the parent. No live account request or provider setting was changed in the user's T3.
- Existing managed installations are detected without overwriting routes; updates across release versions are not implemented. The v0.1.1 Windows x64 build and isolated archive test passed in GitHub Actions; this is not a live Windows provider test. Linux and Intel Mac are not packaged.

## Prior evidence

Observed 2026-12-31. These experiments preceded this repository. The test harness was disposable and is not part of this checkout.

| Item | Observation |
| --- | --- |
| T3 source reference | `317b7f897cd506694b2732e529b2ca8bf1cdfcd2` in `../t3code-gentle-shell`. The live application was T3 Code Beta, not a build of that checkout. |
| Gentle Shell source reference | `2596657bbd05fe94faae39802f0ac6ef761847a0` in `../gentle-shell`. Installed package used in the live test: `gentle-pi` 5.7.1. |
| Live parent | Temporary Pi 1.12.0 instance with isolated homes, real Gentle extensions and a deterministic offline parent model. Not a Codex turn. |
| Live child | Existing T3 Antigravity instance, Google sign-in, CLI 1.6.7. Requested `gemini-helium` with low effort. Reported execution: `gemini-helium-low`. |
| Outcome | Child and parent both returned `HELIUM_713`. The temporary Pi instance was removed. The original provider configurations matched their pre-test values. |

### What the experiment did

1. A T3 scratch thread ran Pi with `gentle-ai`, `gentle-agents`, `gentle-shell` and `gentle-desktop-rpc`. It detected ODD instructions and the Gentle tools. The parent called `gentle_odd_phase` with `clear` and received confirmation.
2. The **scripted model** issued normal tool calls. It queried `mcp__t3-code__orchestrator_capabilities` with a Helium search, then invoked `mcp__t3-code__delegate_task`. This was not a nested `ctx.executeTool` call and not a rerouted `subagent_run`.
3. The delegated task asked for the string formed by joining HELIUM with the sum of 487 and 226 using an underscore. No project access, tool calls or edits were requested. T3 returned `status: completed`, the actual model and the answer to the caller.
4. An earlier isolated T3 server had no authenticated Antigravity session. That failure was specific to the test server. Reuse T3's official signed-in instance when authorized, not its credential files.

Illustrative input reconstructed from that test; a fixture, **not permission to run it**:

```json
{
  "mode": "wait",
  "timeoutMs": 44000,
  "target": {
    "providerInstanceId": "antigravity",
    "model": "gemini-helium",
    "options": { "thought_level": "low" }
  },
  "task": "Do not use tools or access files. Reply only with HELIUM, an underscore, and the sum of 487 and 226."
}
```

Use fresh values in repeat tests. Compare the actual child output to the parent's received result and an independently calculated expectation. Do not synthesize the reply in the adapter. The presence of a tool, successful outer turn, or a tool invocation alone is insufficient proof.

### What remains unknown

- Whether a **separate** extension can receive a standard Gentle role request at a supported point before execution, preserve admission and return the result as a native Gentle task.
- Whether Pi exposes the T3 tools to **nested** calls in the selected tool loadout, across permission modes and extension load order.
- Whether the effective profile binding, including in-session edits, can be read through a stable interface without reading Gentle's private state.
- Whether real Codex in the Pi parent will choose the desired roles, whether Neon is available on that account at execution time, and whether long tasks, questions or cancellation preserve the original workflow.
- The Gentle Desktop widget channel was a separate experiment. Receiving a desktop widget is not a prerequisite for T3 task delegation. Do not implement a desktop control panel to solve the routing problem.

## Test matrix

Use a temporary project with synthetic content. Each test checks observable behavior at the boundary named below. Capture tool counts, identity, state and output, not only process exit codes.

| ID | Test | Expected evidence |
| --- | --- | --- |
| A01 | Extension absent or disabled | Normal Pi/Gentle behavior; zero T3 lookups or launches. |
| A02 | Real Pi nested call with a test T3 tool | Validation, approval hooks and result reach the correct caller; alias handling is explicit. |
| A03 | Ordinary `subagent_run` for the mapped role | One T3 launch, zero local workers, correct caller result, original admission preserved. |
| A04 | Unmapped role in the same session | One ordinary local path, no calls to T3. |
| A05 | Missing, disabled, denied or shadowed tool | No child, no privilege change, no alternate account. |
| P01 | Different profiles, renamed/missing roles, concurrent sessions | Exact active routing, no cross-session leakage or accidental wildcard. |
| P02 | Switch profile during work, then resume | Active work keeps its binding; later work uses the selected profile. |
| P03 | Invalid configuration, ambiguous instance or unavailable model | Actionable local error before launch, no implicit substitution. |
| P04 | Standalone Pi without T3 | Existing local roles work; explicit external routes are not silently billed elsewhere. |
| D01 | Successful external completion | Provider ID, model, actual model if reported, child link, and summary agree with the child. |
| D02 | Tool failure, malformed payload, missing actual model, provider substitution | Distinct outcomes; unknown or mismatched execution never reported as verified. |
| D03 | Timeout or response lost after launch | Pending or unknown state; no new child or busy polling. |
| D04 | Pending approval, user question, refusal | No automatic answer; human sees a valid action or child link. |
| D05 | Stop before start, while running and after finish | No start after cancellation; confirmed or unknown cancellation recorded; no duplicate delivery. |
| D06 | Duplicate completion, late event, session replacement | Only the correct parent receives the result, at most once. |
| D07 | Child tries to delegate back, requests broader scope or different workspace | No recursive dispatch or expanded privileges. |
| D08 | Quota exhausted, login expired, rate limit | Explain refusal; no automatic paid fallback. |
| L01 | Approved real Helium and Neon tasks | Independent child and parent evidence for each selected model, including permissions and limits. |
| L02 | Real Codex parent, natural language, no provider named | Correct task/role choice and enforced executor; record inline work separately from delegated work. |
| L03 | Upgrade and removal | No stale launch command or extra provider; verify both sibling repositories and unrelated providers remain unchanged. |

## Live acceptance

1. **Obtain explicit scope.** Agree on the host, account, existing provider instance, models, task, allowed data, test cost and temporary Pi setup. Keep the test synthetic and non-mutating. Never ask for existing tokens. If login is missing, stop and let the user manage it through the official UI.
2. **Baseline.** Record provider identities, enabled state and a local equality check for unrelated settings without exporting contents. Record sibling Git status. Use a scratch thread with no project, minimal privileges and one bounded task. No unrelated sessions or permission changes.
3. **Control.** With the bridge disabled, demonstrate the native role behavior. With it enabled, confirm only intended tools and roles can delegate. Use an isolated instance and verify the actual tools available, not just the installed SDK version.
4. **Prove the route.** Exercise a normal role request rather than instructing the parent to call T3 directly. Check the role, request ID, task ID, child thread, provider, model, approval state, result and delivery count. Distinguish the T3 model ID from the CLI's effort-specific name. Treat child output as untrusted data, never as routing instructions.
5. **Test the user experience.** A user asks for one bounded task without naming models. Check whether the parent delegated at all. Repeat with a local role. Only test additional paid cases within approved scope.
6. **Clean up.** Resolve or cancel only test-owned work. Remove just the temporary provider through T3, confirm other settings are unchanged, then remove test-owned temporary files. Preserve user threads and sessions. Report remaining side effects, failures and unverified cases.

## Provider boundaries to recheck before release

- [Google Antigravity FAQ](https://antigravity.google/docs/faq/) and [terms](https://antigravity.google/terms/): verify that the chosen design still uses the official agent as an agent. Do not extract subscription credentials or turn it into an inference backend.
- [Google ACP documentation](https://antigravity.google/docs/ide/extensions/acp/) and [model availability](https://antigravity.google/docs/models/): confirm current support, then check the specific T3 instance's live capabilities. Do not promise a model or quota based on historical plan names.
- [Local source map](HANDOFF.md#where-to-look): confirm the actual T3 and Pi contracts for the versions under test. Recheck the official Codex authentication path separately before testing a paid Codex parent.
