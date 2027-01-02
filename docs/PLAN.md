# Implementation plan

**Next milestone (draft):** [Hybrid advisory delegation — specification and five plans](advisory/SPEC.md). The original exploration below is historical: native execution stays native. The new work starts with offline guidance, not automatic dispatch.

**Goal:** make a configured delegated role select a real T3 agent automatically. The user should not switch models in the composer. Keep ownership clear: Gentle Shell decides when to delegate, the bridge resolves a route, T3 starts and supervises the child, and the official Antigravity runtime performs the task.

**First decision:** can this be done from an external Pi extension without changing the meaning of Gentle Shell's tools? Answer this before building the rest. [Prior evidence](VERIFICATION.md#prior-evidence) establishes transport only.

## Product boundary

| Included | Not included |
| --- | --- |
| Local T3 host, Pi with Gentle Shell loaded, a single active user-selected profile | Remote environments, unattended schedules, changes to T3 or Gentle Shell |
| Explicitly mapped, bounded delegated roles; first prove exploration | Replacing the orchestrator, every model call, or native review completions |
| Existing Antigravity provider instance, capabilities and permission flow | OAuth handling, token sharing, private endpoints, API emulation, raw inference |
| Task result, failure, cancellation, approval and child link | Recreating the terminal UI or a second desktop client |
| Separate, removable Pi package | A skill, prompt-only dispatch, source injection, monkey patches, or a permanent fork |

A role-based bridge does not make Gentle Shell delegate every request. In organic mode the main agent can work inline. Full delegation changes who writes, not which model runs every phase. Do not silently change workflow mode or promise that every request invokes both subscriptions.

## M0 — Establish a reproducible baseline

**Deliver:** a minimal TypeScript Pi extension package, a reproducible local test command and a version record. Create these during development, not during planning.

1. Verify the repository root and inspect both sibling checkouts read-only. Record Git revisions and actual installed Pi, Gentle Shell, T3 and Node versions. A checkout version is not proof of the installed app version.
2. Check the supported Pi package manifest and extension entry point. Use the host's Pi runtime as a peer where appropriate. Choose one package manager, lock dependency versions and document the exact setup. Obtain approval for dependency downloads.
3. Use an isolated agent home, config home, scratch project and disposable sessions. No credential files, live T3 state, or discovered project extensions. Load a known Gentle package and the test extension through public Pi extension loading.
4. Build a deterministic local parent model and a recording T3 tool double. Block external network use in offline tests. Keep scripts and fixtures small, auditable and free of user paths. Test fixture registration must not ship with the extension.
5. Establish the extension-off control. Execute an ordinary Gentle role in the isolated runtime and record how launch, status, response and cancellation appear to the caller.

**Exit:** a fresh checkout can run a documented, offline baseline. Show the real Gentle tools, native launch count and session lifecycle; no T3 calls or paid turns.

## M1 — Prove the extension seam before committing to a design

**Deliver:** a minimal experiment, a regression test and a short decision record. Do not treat a scripted direct call to T3 as proof of automatic routing.

### Experiment A: nested T3 call

Register a uniquely named test tool. From its Pi tool execution context, inspect callable tools and invoke the simulated T3 capabilities and delegation tools with `ctx.executeTool`. Pass through cancellation. Observe validation, permission hooks, nested call IDs and result shape. Assert that a denied invocation causes zero child launches. Test missing or model-only tools and unavailable nested execution.

### Experiment B: standard Gentle request

1. Capture a real `subagent_run` request with the exact discovered agent key, a synthetic task and a unique nonce. Trace input validation, role selection, admission, task creation, launch, cancellation and result delivery with public events.
2. Determine whether a supported callback can choose an alternate executor **after the applicable checks and before native dispatch**. Verify how the effective session profile can be identified, including unsaved and resumed sessions.
3. Check the distinction between event and execution contexts. In the inspected Pi version, `tool_call` can block or change arguments; a block is not a successful tool result. A tool's execution context exposes nested calls. Registering a duplicate custom tool is not a documented substitute for a dispatch hook.
4. Require one execution only. A result handler that runs after the native worker, a hidden tool that bypasses admission, or rewriting a completed transcript is not acceptable. Do not access private runner internals or patch the installed package.

### Experiment C: compose and decide

| Observed behavior | Decision |
| --- | --- |
| Ordinary mapped delegation runs one T3 child, no Pi child, retains authorization and reports a coherent task result | Proceed with transparent routing. Record the exact public APIs and supported versions. |
| Nested tools work, but the native dispatch path cannot be replaced safely | Stop before M2. Offer a separate bridge-owned delegation tool with deterministic role selection. Explain that choosing that tool is different from capturing every native request; get user approval. |
| Only a private hook, credential access, altered upstream, or weaker permissions would make it work | Stop. Report the missing interface and evidence. Do not implement that workaround. |

If native task tracking cannot be preserved, describe which operations would live only in T3. An external tool is a different product contract. A prompt telling the model which tool to choose does not meet the original guarantee.

**Exit:** show the traces and tests for both a mapped and an unmapped role, including denied permissions. If unsupported, the deliverable is a reproducible finding, not a claim of completion.

## M2 — Resolve roles and profiles deterministically

**Deliver:** a pure routing function with tests and one versioned configuration format. Prefer a bridge-owned, user-controlled mapping, not edits to Gentle's model files. Only bind by native profile if a public interface exposes the actual session binding. Otherwise propose explicit bridge profile selection; never infer it from the newest file.

Proposed example, **not a working configuration**:

```json
{
  "version": 1,
  "profiles": {
    "mixed": {
      "routes": {
        "gentle-ai-explore": {
          "instance": "antigravity",
          "model": "gemini-helium",
          "options": { "thought_level": "low" }
        }
      }
    }
  }
}
```

- Resolve the active profile once at task admission and freeze that choice for that task. Apply changes to later launches only. On resume, recover the same task association or report it unavailable.
- A `/gentle-t3:profile` session override is intentionally separate from the global profile file. It survives resuming the same Pi chat; a new chat starts from the global profile. The virtual `parent` selection resolves to the inherited T3 provider/model per task and inherits its options.
- Use exact registered role keys. Check the live model catalog before accepting a target. Resolve instance, driver, model and supported option values together. Look up Neon by its catalog entry, not a guessed CLI slug. Reject duplicate, malformed or ambiguous choices.
- Preserve normal Pi execution for unmapped roles. A configured external route must not silently fall back to another provider, account or paid model. If T3 is absent, leave normal standalone use intact and make unavailable external routes explicit.
- Keep settings local to the user. Untrusted repository content, prompts, model output and child responses cannot select arbitrary accounts, grant permissions, override routes or initiate remote work.
- Proposed first mapping: exploration → Helium; verification → Neon **only if** verification evidence and restrictions survive M1. Keep the orchestrator, writers and native RDD reviews on their existing Pi routes. This is a sample, not a change to the user's profiles.

**Exit:** table-driven tests prove exact matching, safe defaults, invalid settings, two simultaneous sessions, profile changes, and unavailable or unauthorized providers. No T3 calls for ordinary local work.

## M3 — Delegate a bounded task using T3

**Deliver:** one adapter around the **host-exposed** T3 tools. Use the actual public tool exposed by Pi, not a guessed alias. Never read T3's bearer token or call its private transport.

1. Identify the host tools, verify their origin and callable exposure, and avoid name collisions. If the extension cannot distinguish a trusted bridge from a look-alike, stop external dispatch.
2. Discover capabilities in the current environment using `orchestrator_capabilities`. Check provider ID, driver, cross-provider eligibility, model, effort and supported modes. Avoid extra startup work and per-message network checks. Revalidate after provider changes.
3. Translate the role to a self-contained task with scope, constraints, expected output and no ambient chat history. Include only the context authorized for the destination. A task description is not a permission boundary.
4. Send one `delegate_task` with the selected target. In the first slice use a synthetic, non-mutating task. Request a bounded wait. Use request identity supported by the host to prevent repeated launches; do not retry an ambiguous launch as a new task.
5. Parse both the tool outcome and the domain result. Validate the actual response shape for each supported host version. Keep the requested model separate from `executedModel`; absence of the latter is not evidence of a match.
6. Return a bounded summary with status, provider, requested and actual models, and a T3 child link when available. Do not expose prompts, local credentials or full transcripts in logs.

**Exit:** one verified response, one typed denial, one missing model and one unknown execution outcome with no duplicate or silent fallback. Preserve the exact parent tool contract established in M1.

## M4 — Preserve task lifecycle and authority

**Deliver:** a per-session association between the original request, T3 task ID, child thread, run and final delivery. Prefer native lifecycle facilities over a second scheduler or database.

| Event | Required behavior |
| --- | --- |
| Start accepted | Bind IDs to the originating session and task. Different parents never consume each other's results. |
| Wait expires, child running | Keep the binding. A wait timeout is not cancellation. Follow the host's continuation instructions; no polling loop or duplicate child. |
| Approval or question | Show the T3 child link and pending state. Wait for the human; never answer or raise permissions automatically. |
| Completion wake | Use the host result or authorized status lookup after the wake. Deliver once and account for nested pending work. |
| Cancellation, parent stop or disconnect | Respect T3 stop propagation. Use its cancellation tool when needed and authorized. Distinguish requested, confirmed and unknown outcomes. |
| Resume, late event or duplicate delivery | Reconcile by identity. Reject stale events and do not restart work merely because a result was lost. |
| Denial, rate limit or provider error | Report a concise, actionable failure; no credential extraction, silent account hopping or unapproved retries. |

Preserve the original workspace, role restrictions, consent and access ceiling. A generic T3 role label is not a sandbox. If read-only, allowed edit surfaces, worktree isolation, or verification rules cannot be enforced for a role, keep it unsupported. Do not route foreign repositories, nested bridge calls or background work until each has a tested authorization and lifecycle story.

**Exit:** the [test matrix](VERIFICATION.md#test-matrix) covers cancellation and failure as well as success. Only authorized requests reach T3. No orphan or double delivery in supported cases.

## M5 — Validate the real workflow

Run the [live acceptance sequence](VERIFICATION.md#live-acceptance) only after explicit permission. Record the exact public entry point used, result and limitations. Repeat with a real Codex parent only after confirming its supported Pi account path and cost. A scripted fixture cannot prove that Codex chooses to delegate.

**Exit:** a single natural-language request exercises an eligible role with no manual model selection. Demonstrate one normal local task and the configured external roles separately. If one is untested, name it; do not claim full parity.

## M6 — Package and maintain independently

1. Package only the extension, minimal runtime code, example configuration and documentation. No sibling runtime imports, vendored credentials, personal logs, installer hooks or hard-coded machine paths.
2. Document installation into a dedicated Pi instance, how to select a bridge profile, how to tell which agent ran, and how to disable or remove the bridge without affecting other instances. Document behavior when used outside T3.
3. Verify clean install, disabled state, upgrade and removal in isolated homes. Run offline tests against the observed version set and the next supported versions. Unsupported contracts must be visible and fail safely.
4. Publish nothing without separate approval. Record compatibility by tested combination, not a blanket promise of future support.

**Done means:** the approved routing contract works and is observable, installation and rollback are reproducible, normal Gentle behavior remains intact, and both upstream checkouts and all unrelated provider configurations remain unchanged.
