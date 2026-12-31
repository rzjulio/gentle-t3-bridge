# gentle-t3-bridge

Use Gentle Shell as a **T3 Code** provider, keep Codex as the parent agent, and explicitly send selected tasks to another model through T3. The bridge is a Pi extension plus a small Rust route resolver. It does not fork T3 or Gentle Shell, copy credentials, or replace native subagents.

## Install

**Requirements:** macOS on Apple Silicon or Windows x64, the native Gentle Shell CLI signed into Codex, and T3 Code with its Antigravity instance enabled and signed in. Quit T3 before running the installer.

Download just the script for your platform from [GitHub Releases](https://github.com/rzjulio/gentle-t3-bridge/releases/latest). If the repository is private, sign in to GitHub to download it. If a release doesn't list these scripts, it predates the quick installer.

| Platform | Download | Run from the download folder |
| --- | --- | --- |
| macOS (Apple Silicon) | [install-macos.sh](https://github.com/rzjulio/gentle-t3-bridge/releases/latest/download/install-macos.sh) | `sh install-macos.sh` |
| Windows (x64) | [install-windows.ps1](https://github.com/rzjulio/gentle-t3-bridge/releases/latest/download/install-windows.ps1) | `powershell -ExecutionPolicy Bypass -File .\install-windows.ps1` |

The Windows execution-policy flag applies only to that PowerShell process. Each script contains the matching archive and its SHA-256 checksum. It verifies the archive before extraction, runs the bundled installer, and removes temporary files. It makes no further GitHub downloads. You do not need Rust, Cargo, or a separate Node installation.

The bundled installer checks the existing Codex login without printing or copying credentials, discovers the bundled Node and Pi, installs the bridge, and registers the **Gentle Shell** provider in T3. It preserves unrelated settings, uses T3's ownership lock, and does not overwrite an unmanaged provider with the same ID. Reinstalling an existing managed copy does not change its routes or upgrade it. The installer does not sign you in or run a paid Antigravity test.

Reopen T3 and select **Gentle Shell** for a new thread. The default parent is `openai-codex/gpt-6.2-sol`. If that model is unavailable, pass an exact available Codex ID using `--parent-model` on macOS or `-ParentModel` on Windows. Non-default T3 homes use `--t3-home` or `-T3Home`; to preview registration, add `--dry-run` or `-DryRun`.

## How the bridge works

1. The active profile maps an exact role to a T3 provider instance, driver, model ID, and optional typed settings. The default `research` profile maps `explore` to **Gemini Helium** and `second-opinion` to **Gemini Neon** using the existing Antigravity instance.
2. When you explicitly authorize a bounded task, the parent can call `gentle_t3_delegate` with the role and task. For example: “Use the bridge's `explore` role to map the files relevant to this bug. Do not edit them.”
3. Rust resolves the route; the extension verifies that T3 advertises the provider, model, and options for delegation, then asks T3 to launch the child. T3 controls authentication, approvals, task state, cancellation, and the child result. The bridge does not fall back to another model or retry an unconfirmed dispatch.
4. `gentle_t3_receipt` reads recorded dispatch metadata by request ID from the current Pi session, including after resume. It does not fetch live state. Use T3 to check the child before retrying an unconfirmed request.

Native Gentle Shell `subagent_run` is unchanged. The bridge neither intercepts native delegation nor decides when the parent should delegate. See the [verification matrix](docs/VERIFICATION.md#explicit-bridge-verification) for real-session evidence and limits.

## Manage models

Open the terminal editor:

```sh
"$HOME/.local/share/gentle-t3/bin/gentle-t3" models tui
```

On Windows:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\gentle-t3\bin\gentle-t3.ps1" models tui
```

Use the arrow keys and Enter to create or activate profiles, add roles, and choose Helium, Neon, or a custom model. The editor saves your choices; no environment variables or file edits are needed. Open a new Pi session to apply changes. The commands below remain available for automation.


```sh
CLI="$HOME/.local/share/gentle-t3/bin/gentle-t3"
"$CLI" models list
"$CLI" models set research explore antigravity antigravity gemini-helium
"$CLI" models set research second-opinion antigravity antigravity gemini-4-neon
"$CLI" models check explore
"$CLI" models use research
```

`models set PROFILE ROLE INSTANCE DRIVER MODEL [OPTION...]` adds or replaces one route. Optional columns use types such as `thought_level=str:low` or `feature=bool:true`; T3 must advertise the exact option and value. `models remove PROFILE ROLE` removes a route without allowing the active profile to become empty. `models check ROLE` validates the local mapping without launching a model. Changes apply to new Pi sessions; they do not alter native Gentle Shell profiles or change the parent model of a running T3 thread.

The CLI maintains `routes.tsv` and a separate active-profile file in the bridge installation directory. You can inspect the TSV as text. Its header is `gentle-t3-routes/v1`; subsequent columns are profile, role, provider instance, driver, model and optional typed options, separated by tabs. Existing three-column manual setups remain supported by the resolver when `GENTLE_T3_PROFILE` is unset.

## Build, release, or remove

The [workflow](.github/workflows/installer.yml) builds and tests macOS Apple Silicon and Windows x64 packages. Branch and pull-request builds upload temporary Actions artifacts only. For a pushed `v<version>` tag that matches `Cargo.toml`, the **release** job waits for both builds, downloads their artifacts, and creates one GitHub Release containing the two quick installers, two platform archives, and two SHA-256 files. It does not rebuild or install anything on a user's computer.

Maintainers can build locally with `sh distribution/build.sh` on macOS or `./distribution/build.ps1` on Windows. Rust is only needed on the **build machine**. To uninstall, remove the managed **Gentle Shell** provider in T3, then remove the bridge's dedicated `~/.local/share/gentle-t3` or `%LOCALAPPDATA%\gentle-t3` directory if you no longer need its routes. Do not remove the Gentle Shell agent home.

See [verification commands and limits](docs/VERIFICATION.md#explicit-bridge-verification).
