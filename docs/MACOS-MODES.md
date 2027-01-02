# Confirm Gentle Shell permission modes from T3 on macOS

On Apple Silicon, use `./install.sh --confirm-modes` from a **fresh** macOS release bundle, or pass `--confirm-modes` to its generated quick installer. `--dry-run --confirm-modes` previews a fresh install. The default installer still uses the direct launcher. An existing direct installation is not upgraded by this flag. To switch, use the documented managed uninstall and install again; uninstall removes managed profiles and routes, so keep your own copy if needed. Windows is unchanged.

In a T3 thread using the managed **Gentle Shell** provider, send one command as the entire message, without an attachment:

| Command | Effect |
| --- | --- |
| `/gentle:mode status` | Show the session's current mode and Gentle Shell's saved default. |
| `/gentle:mode auto` | Ask macOS to enable Auto for this Pi session. Gentle Shell may use additional model calls to review tool actions. |
| `/gentle:mode yolo` | Ask macOS to enable YOLO for this Pi session. Native hard limits still apply. |
| `/gentle:mode normal` | Return to Normal without opening a dialog. |

For Auto or YOLO, macOS shows the requested mode, workspace and Pi session ID; check all three. The dialog defaults to **Cancel** and expires after about 25 seconds. Only **Enable** in that local dialog forwards the command. Cancellation, expiry, unavailable GUI, and script errors leave the command unforwarded and return a failure to T3. Try again from an active macOS desktop login if appropriate. Never expect a message, a tool result, or a T3 UI reply to approve this dialog. A new request always needs a new confirmation, including a repeated request for the same mode.

Ordinary prompts (including images) and ordinary native Pi UI replies still use T3. `/gentle-t3:profile`, `/gentle-t3:profile parent` and a single named profile or `clear` remain supported. Other slash commands, prompt templates, shell shortcuts, and direct steer/follow-up and unknown RPC controls are not passed through. Some T3 or extension features that rely on those routes, such as the T3 compaction-point slash commands or Gentle Shell menus, are unavailable through this launcher. Noninteractive T3 inventory probes remain unmarked and read-only; T3's explicit no-extension helpers are unmarked and cannot request modes. The launcher recognizes T3's leading `--mode rpc` invocation and its separate `--version` probe, not general Pi CLI use.

## What this protects

The bridge owns stdin of each protected Pi RPC subprocess. It sets Gentle Shell's documented interactive-host marker on that subprocess, not on T3 or installer/inventory probes. Gentle Shell's native subagent launcher is responsible for removing it from native Pi children. The bridge does not change Pi or Gentle Shell preferences. Before admitting input and after RPC session replacement, it requests Normal through the native command and requires the native confirmation of that state. If a compatible command or response is unavailable, it stops the protected process. A saved elevated default may still be evaluated during native startup or replacement hooks **before** this reset: Pi exposes no supported pre-start, per-process permission override. If those startup hooks must also run in Normal, set the native saved default to Normal using Gentle Shell before use.

An approval is one use, bound to a live process and its current Pi session. Replacing the session, aborting, returning to Normal, or shutting down cancels a pending dialog. After approval, automation sending ordinary messages into that same session can use the selected mode until it returns to Normal, changes sessions, or stops. A mode change already delivered to Pi cannot be recalled by cancelling a turn. Normal native UI decisions have their usual effects and are not authenticated by the mode dialog.

This is **not** a sandbox or proof that a T3 message came from a human. Installed Pi/extensions, the local OS account, and the user-controlled T3 provider launch configuration are trusted local code. The check covers the bridge's stdin boundary, not other launchers, OS-level process tampering, or code that runs directly inside the trusted Pi process. The bridge does not attach a provenance claim to ordinary T3 prompts or replies. The checked-in tests use offline fixtures; they do not launch a real dialog or exercise a live T3 account.
