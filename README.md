# gentle-t3-bridge

**Status: explicit Rust bridge prototype; end-to-end verified with real Gentle Shell and T3 Code, including live Helium and Neon from a scripted Pi parent and a natural-language Codex → Helium run.** An independent Pi extension for people who want to work in one T3 Code thread, use Gentle Shell to organize the work, and delegate selected tasks to Google Antigravity without switching models by hand.

Keep stock T3 Code and Gentle Shell updatable. Use the existing signed-in T3 Antigravity instance. No fork, credential migration, or replacement agent runtime.

## Start here

1. Open **this folder** as a new project in T3 Code, not its parent or either sibling repository.
2. Read the [handoff](docs/HANDOFF.md) for the current decision gate.
3. Follow the [implementation plan](docs/PLAN.md) in order. The first milestone is a feasibility experiment, not an installer.
4. Use the [evidence and test matrix](docs/VERIFICATION.md) to distinguish a working transport from automatic role routing.

## What success looks like

The user asks for a change once. Codex remains the intended main agent inside Pi. When the parent explicitly chooses the bridge tool, a profile selects who runs the task. Native Gentle Shell delegation remains separate. For example, Helium maps relevant files, Codex makes the change, and Neon independently checks the result. The user can see the actual executor and intervene through T3. The profile is configurable; this example is not mandatory on every request.

**Already demonstrated:** a scripted parent in a real Pi session with Gentle Shell loaded successfully delegated to the user's existing Antigravity instance in T3. Helium and Neon each returned a verified answer to their parent.

**Not demonstrated:** that a separate extension can route Gentle Shell's own subagent requests transparently. A profile can select the executor of a delegated task; it does not force the orchestrator to delegate inline work. Those are separate requirements.

## Explicit bridge tool

`gentle_t3_delegate` accepts an exact configured `role` and an authorized, self-contained `task`. It does not replace `subagent_run`. Rust resolves the role from operator-provided routes; the Pi adapter uses the T3 tools from the extension injected by T3. T3 owns permissions and task history. Missing routes, unexpected tool origins, and ineligible models fail closed. No retries or account/model substitution are performed.

## Install

Install the native Gentle Shell CLI and sign into Codex there, then open T3 Code and sign into Antigravity. Quit T3 (or stop its server) while the installer registers the provider, then reopen it. Download the archive and checksum from [GitHub Releases](https://github.com/rzjulio/gentle-t3-bridge/releases/latest).

### macOS (Apple Silicon)

```sh
base=https://github.com/rzjulio/gentle-t3-bridge/releases/download/v0.1.0
archive=gentle-t3-bridge-0.1.0-macos-arm64.tar.gz
curl -fLO "$base/$archive" && curl -fLO "$base/$archive.sha256" &&
  shasum -a 256 -c "$archive.sha256" && tar -xzf "$archive" &&
  cd gentle-t3-bridge-0.1.0-macos-arm64 && ./install.sh
```

### Windows (x64)

Run this in PowerShell from a download directory. The execution-policy flag applies only to the installer process.

```powershell
$ErrorActionPreference = 'Stop'
$base = 'https://github.com/rzjulio/gentle-t3-bridge/releases/download/v0.1.0'
$name = 'gentle-t3-bridge-0.1.0-windows-x64'
$zip = "$name.zip"
Invoke-WebRequest -UseBasicParsing "$base/$zip" -OutFile $zip
Invoke-WebRequest -UseBasicParsing "$base/$zip.sha256" -OutFile "$zip.sha256"
if ((Get-FileHash -LiteralPath $zip).Hash -ne ((Get-Content -LiteralPath "$zip.sha256") -split ' ')[0]) {
    throw 'Installer checksum mismatch.'
}
Expand-Archive -LiteralPath $zip -DestinationPath .
powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\$name\install.ps1"
```

No Rust, Cargo, or separate Node installation is required on the destination. The installer uses the Node and Pi already bundled with Gentle Shell. It checks the existing Codex login without printing or copying credentials, discovers the same Gentle agent home, installs the binary and extension, and adds an enabled **Gentle Shell** Pi provider to T3. It sets the Codex parent and two default bridge routes. No manual editing of Pi or T3 settings is required; select **Gentle Shell** when opening a T3 thread.

The installer holds T3’s ownership lock while registering the provider so T3 cannot start writing settings concurrently. It preserves unrelated settings. It refuses to overwrite a pre-existing unmanaged provider named **Gentle Shell**. Running it again against the same managed installation reports that it is already registered; it does not overwrite routes or perform an upgrade. Use `./install.sh --dry-run` to inspect the planned installation. `--t3-home DIRECTORY` targets a non-default T3 data directory. If the default Codex model is unavailable, pass an exact available Codex ID with `--parent-model openai-codex/MODEL`. The installer does not initiate OAuth or verify Antigravity by running a paid turn.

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

The CLI maintains `~/.local/share/gentle-t3/routes.tsv` and a separate active-profile file. You can inspect the TSV as text. Its header is `gentle-t3-routes/v1`; subsequent columns are profile, role, provider instance, driver, model and optional typed options, separated by tabs. Existing three-column manual setups remain supported by the resolver when `GENTLE_T3_PROFILE` is unset.

`gentle_t3_receipt` reads saved dispatch metadata by request ID from the current Pi session, even after resume. It does not query T3. Approvals, questions, current status, and cancellation stay in T3. Do not retry an unconfirmed request merely because its response was lost.

## Build or remove

GitHub Actions builds and tests on macOS Apple Silicon and Windows x64. A push of a `v<version>` tag matching `Cargo.toml` publishes both archives and checksums after both build jobs pass. Main and pull requests produce test artifacts only. Maintainers can build locally with `sh distribution/build.sh` on Mac or `./distribution/build.ps1` on Windows. Rust is required on the **build machine only**. To remove the integration, first remove the managed **Gentle Shell** provider in T3, then remove its dedicated `~/.local/share/gentle-t3` or `%LOCALAPPDATA%\gentle-t3` directory if you no longer need its routes. Do not remove the installed Gentle Shell home.

See [verification commands and limits](docs/VERIFICATION.md#explicit-bridge-verification).
