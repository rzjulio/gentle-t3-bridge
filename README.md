# gentle-t3-bridge

Use Gentle Shell as a **T3 Code** provider, keep Codex as the parent agent, and explicitly send selected tasks to another model through T3. The bridge is a Pi extension plus a small Rust route resolver. It does not fork T3 or Gentle Shell, copy credentials, or replace native subagents.

## Install

**Requirements:** macOS on Apple Silicon or Windows x64, the native Gentle Shell CLI signed into Codex, and T3 Code with its Antigravity instance enabled and signed in. Quit T3 before running the installer.

Paste one command. The [published installer](https://github.com/rzjulio/gentle-t3-bridge/releases/latest) does the rest. No GitHub login, GitHub CLI, or manual download is needed.

When run from a terminal, the installer asks whether to publish the bundled **Working Clear** T3 theme. It copies `working-clear.json` into the current T3 home's `userdata/themes/` directory but does not activate it or overwrite a different theme. Choose it later in **Settings → Appearance**. For unattended installs, pass `--theme` or `--no-theme` on macOS, or `-Theme` or `-NoTheme` in PowerShell.

### macOS (Apple Silicon)

```sh
(set -o pipefail; curl -fsSL https://github.com/rzjulio/gentle-t3-bridge/releases/latest/download/install-macos.sh | sh)
```

### Windows (x64)

Run in PowerShell:

```powershell
powershell.exe -NoProfile -Command "irm https://github.com/rzjulio/gentle-t3-bridge/releases/latest/download/install-windows.ps1 | iex"
```

Each script contains the matching archive and its SHA-256 checksum. It checks the archive before extraction, runs the bundled installer, and removes temporary files. You do not need Rust, Cargo, or a separate Node installation.

The bundled installer checks the existing Codex login without printing or copying credentials, discovers the bundled Node and Pi, installs the bridge, and registers the **Gentle Shell** provider in T3. It preserves unrelated settings, uses T3's ownership lock, and does not overwrite an unmanaged provider with the same ID. Reinstalling an existing managed copy does not change its routes or upgrade it. The installer does not sign you in or run a paid Antigravity test.

Reopen T3 and select **Gentle Shell** for a new thread. The default parent is `openai-codex/gpt-6.2-sol`. For a custom install, save the release script and pass options when running it: `--parent-model`, `--t3-home`, or `--dry-run` on macOS; `-ParentModel`, `-T3Home`, or `-DryRun` on Windows.

## How the bridge works

1. The active profile maps an exact role to a T3 provider instance, driver, model ID, and optional typed settings. Fresh installs provide three profiles: `economico`, `moderado` (active by default), and `ultra`.
2. When you explicitly authorize a bounded task, the parent can call `gentle_t3_delegate` with the role and task. For example: “Use the bridge's `gentle-ai-explore` role to map the files relevant to this bug. Do not edit them.”
3. Rust resolves the route; the extension verifies that T3 advertises the provider, model, and options for delegation, then asks T3 to launch the child. T3 controls authentication, approvals, task state, cancellation, and the child result. The bridge does not fall back to another model or retry an unconfirmed dispatch.
4. `gentle_t3_receipt` reads recorded dispatch metadata by request ID from the current Pi session, including after resume. It does not fetch live state. Use T3 to check the child before retrying an unconfirmed request.

### Bundled routes

| Bridge role | `economico` | `moderado` | `ultra` |
| --- | --- | --- | --- |
| `gentle-ai-explore` | Luna 6 High | Terra 6.1 Low | Sol 6.2 Low |
| `gentle-ai-worker` | Terra 6.1 High | Sol 6.2 Medium | Astra 6.3 Medium |
| `gentle-ai-verify` | Neon | Neon | Neon |
| `review-readability` | Helium | Helium | Helium |
| `review-reliability` | Terra 6.1 High | Sol 6.2 Medium | Astra 6.3 Medium |
| `review-resilience` | Neon | Neon | Neon |
| `review-risk` | Terra 6.1 High | Sol 6.2 High | Astra 6.3 High |
| `review-refuter` | Terra 6.1 High | Sol 6.2 High | Astra 6.3 High |
| `review-validator` | Terra 6.1 High | Sol 6.2 High | Astra 6.3 High |
| `jd-judge-a` | Terra 6.1 High | Sol 6.2 High | Astra 6.3 High |
| `jd-judge-b` | Neon | Neon | Neon |
| `jd-fix-agent` | Terra 6.1 High | Sol 6.2 High | Astra 6.3 Medium |

Codex routes use the registered Gentle Shell provider. Helium and Neon use the existing Antigravity provider without setting an effort override.

Matching role names do **not** connect these profiles to Gentle Shell's native reviews, Judgment Day, or `subagent_run`. The routes apply only to explicitly authorized bridge calls and do not grant native role permissions. See the [verification matrix](docs/VERIFICATION.md#explicit-bridge-verification) for real-session evidence and limits.

### Change profile in the current chat

Inside Pi, run:

```text
/gentle-t3:profile
/gentle-t3:profile parent
/gentle-t3:profile clear
```

The command changes only the current Pi/T3 chat and is visible in the status area. The special `parent` profile sends explicit bridge roles to the current parent provider and model, inheriting that selection's options. For example, it uses `mai-code-2` while the parent uses GitHub Copilot `mai-code-2`, and Sonnet 5.5 when a new parent chat starts with Sonnet 5.5.

The bridge status shows the effective profile, for example `bridge: moderado`. An existing configured profile such as `moderado` can also be selected for the current chat. If an installation has a saved route profile literally named `parent`, the interactive picker labels it `parent (configured route)`; from the command or tool, select `@saved-parent`. Plain `parent` always means the current parent model. The override is stored with the Pi session and survives resuming or branching that same chat. A new chat reloads and uses the global profile selected by `gentle-t3 models use`; `clear` returns the current chat to that global profile. This is a deliberate selection, not an automatic fallback after a model failure.

Model-facing `gentle_t3_profile` set and clear requests require Pi confirmation; status and the human slash command do not. Before delegation, Pi asks you to approve the exact role, provider, model, and options if the chat has an override or its saved routes or active profile differ from operator configuration. Without approval, the task is not sent.

When reopening a chat with a malformed saved route table, the bridge can replace it with a valid operator table only when both name the same active profile. Valid saved tables remain pinned; a mismatched or still-invalid table does not fall back to another profile.

## Manage models

On macOS, open the terminal editor with:

```sh
gentle-t3
```

A default installation links `~/.local/bin/gentle-t3` to the installed command without replacing an existing file. If no `gentle-t3` is found on `PATH`, the installer shows how to append `~/.local/bin` for the current terminal; it does not edit shell startup files. If another command named `gentle-t3` takes precedence, or you used a custom install location, run the full bridge command printed by the installer.

On Windows:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\gentle-t3\bin\gentle-t3.ps1" models tui
```

Use the arrow keys and Enter to create or activate profiles, add roles, and choose Helium, Neon, or a custom model. The editor saves your choices; no environment variables or file edits are needed. Open a new Pi session to apply changes. The commands below remain available for automation.


```sh
CLI="$HOME/.local/share/gentle-t3/bin/gentle-t3"
"$CLI" models list
"$CLI" models check gentle-ai-explore
"$CLI" models use economico
"$CLI" models set economico review-readability antigravity antigravity gemini-helium
```

`models set PROFILE ROLE INSTANCE DRIVER MODEL [OPTION...]` adds or replaces one route. Optional columns use types such as `thought_level=str:low` or `feature=bool:true`; T3 must advertise the exact option and value. `models remove PROFILE ROLE` removes a route without allowing the active profile to become empty. `models check ROLE` validates the local mapping without launching a model. Changes apply to new Pi sessions; they do not alter native Gentle Shell profiles or change the parent model of a running T3 thread.

The CLI maintains `routes.tsv` and a separate active-profile file in the bridge installation directory. You can inspect the TSV as text. Its header is `gentle-t3-routes/v1`; subsequent columns are profile, role, provider instance, driver, model and optional typed options, separated by tabs. Existing three-column manual setups remain supported by the resolver when `GENTLE_T3_PROFILE` is unset.

## Build, release, or remove

The [workflow](.github/workflows/installer.yml) builds and tests macOS Apple Silicon and Windows x64 packages. Branch and pull-request builds upload temporary Actions artifacts only. For a pushed `v<version>` tag that matches `Cargo.toml`, the **release** job waits for both builds, downloads their artifacts, and creates one GitHub Release containing the two quick installers, two platform archives, and two SHA-256 files. It does not rebuild or install anything on a user's computer.

Maintainers can build locally with `sh distribution/build.sh` on macOS or `./distribution/build.ps1` on Windows. Both archives include `themes/working-clear.json`. Rust is only needed on the **build machine**.

## Uninstall

Quit T3 Code and run the following on macOS:

```sh
gentle-t3 uninstall
```

If the short command is not available, use the full path printed by the installer. On Windows, run:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\gentle-t3\bin\gentle-t3.ps1" uninstall
```

Confirm at the prompt, or pass `--yes` for unattended use. Uninstall removes the bridge's managed **Gentle Shell** provider from the T3 home recorded at install time, the bridge files and saved profiles, and its matching macOS shortcut. It leaves other providers, T3 data, and the Gentle Shell agent home intact. It refuses to remove an installation with unexpected files or a provider that no longer matches the installation record.

Installers through **v0.1.2** do not include the command. For those versions, remove the managed provider in T3 and remove the dedicated bridge directory and any matching installer-created shortcut manually if you no longer need the profiles.
