# 3 · Follow accepted work without duplicating it

[Specification](SPEC.md) · S4–S9 · **Offline prototype verified** · Requires [confirmed dispatch](02-confirmation.md)

**Goal:** let Gentle Shell continue independent work while T3 supervises a child. Losing a response must never cause an automatic second launch.

## Work

- [ ] Extend `src/receipts.ts` compatibly. Keep old receipts readable. Record the local request ID, owning session, profile, role, requested destination, observed options, T3 task and child IDs, terminal run reference, reported model and observation time when available. Avoid retaining prompts, credentials or full transcripts.
- [ ] In `src/index.ts`, preserve a single intent before the call and correlate only trusted responses. Support async dispatch after validating notification handling. Keep explicit bounded wait available. Do not build a polling loop or parse natural-language notices as authority.
- [ ] Use T3's completion wake. If the result is already inline, do not fetch it again. If the owner receives a reference, consult `task_status` as instructed; a terminal read can acknowledge delivery. Keep local receipt lookup side-effect free.
- [ ] Request cancellation only through an authorized, available `task_cancel`. Report the observed response, not the desired outcome. Preserve a result that completed during cancellation.

## Internal reducer protocol (T3 → T6)

`gentle-t3-bridge advisory-lifecycle` is an experimental offline subprocess, not a Pi tool. It classifies one snapshot and one normalized observation. It does not call T3, read a result or transcript, persist state, or authenticate anyone. The public Pi wake is text and supplies no trustworthy correlation or delivery metadata; do not parse it. Production async and advisory cancellation remain disabled. Manual `resolve` and v1 receipts are unchanged.

Write three LF-separated lines to stdin, with optional final LF, then close stdin. The limit is 4,096 UTF-8 bytes. Columns are separated by literal tabs. IDs are case-sensitive, 1–200 ASCII letters, digits or `-_.:/`; `-` alone means missing. Empty columns, other versions, extra lines or columns, and invalid tokens or combinations return exit 3, empty stdout, and `Invalid advisory lifecycle evidence.` on stderr (with LF). Otherwise exit 0 with empty stderr and two LF-terminated stdout lines: the effect, then the next snapshot in the same column order.

| Line | Columns in order |
|---|---|
| Version | `gentle-t3-advisory-lifecycle/v1` |
| Snapshot | owner thread, Pi session, generation, request, task, child, terminal run, phase, cancel, outcome |
| Observation | owner thread, Pi session, generation, request, task, child, terminal run, source, event, outcome |

- Begin with phase `intent`, cancel `none`, and no task, child, run, or outcome. Freeze the four origin IDs before the single dispatch. Snapshot phases are `intent`, `unknown`, `pending`, `human-action`, `reference`, and `delivered`. Only terminal phases have a run and outcome (`completed`, `failed`, or `cancelled`). Only `pending` and `human-action` may retain a non-`none` cancel state (`requested`, `refused`, or `unknown`).
- Source `dispatch` is the trusted response to the original call, including a wait interruption. Only this source can bind the first task ID; it can report `lost` with no task (`launch-unknown`), `pending` with a confirmed task (including wait expiry, abort or pending descendants), `human-action` (question or approval), or terminal `inline` / `reference`. Never replay a launch. Source `task` needs the already-bound task and qualifying structured evidence. The same four origin IDs must be obtained from trusted context, not copied out of the snapshot to make them match. A different session or generation, missing task evidence, or mismatch returns `unresolved` without changing the snapshot. Once known, the child ID must also match. A confirmed result with no executed model is reported as unknown by the adapter; no model, prompt, credential, advice, or transcript crosses this protocol.
- Nonterminal events use `-` for run and outcome. `lost` for known work preserves `pending` or `human-action`; generic interruptions do not resolve human action. Use `pending` after `human-action` only with current evidence that the block has cleared. `cancel-requested`, `cancel-refused`, and `cancel-unknown` are observations from the offline `task` source, not instructions to call cancellation. Refusal or unknown cancel reply requires a recorded request; refusal may resolve an unknown reply. A terminal result clears cancellation. Later nonterminal events with matching task and child leave the result `terminal-retained`.
- Normalize a terminal observation as `inline` only if the structured result is already present, otherwise `reference` only if a structured continuation actually directs a result read. Both require a run and a known outcome. `present-inline` proposes delivery without a status read. `read-reference` classifies the first reference; T6 may read only through the authorized recorder continuation, not as a polling or retry instruction. Feed that read back as `inline` only with the same origin, task, child, run, and outcome. Repeated identical references produce `reference-pending` without a new read signal. After delivery, matching terminal events produce `already-delivered`; contradictory or missing required identity remains `unresolved`.
- T6 calls this only on bounded offline lifecycle actions, never on prompt composition or passive receipt lookup. Use the latest snapshot and serialize observation, delivery, and snapshot updates for each request. Only retain the proposed `delivered` state when the adapter has actually delivered the result. The reducer does not guarantee exactly-once remote execution or supply recovery authority after a restart or fork.

Example stdin (tab-separated):

```text
gentle-t3-advisory-lifecycle/v1
thread-1	pi-1	gen-1	req-1	task-1	child-1	-	pending	requested	-
thread-1	pi-1	gen-1	req-1	task-1	child-1	run-1	task	reference	completed
```

Example stdout (completion wins the cancellation race):

```text
read-reference
thread-1	pi-1	gen-1	req-1	task-1	child-1	run-1	reference	none	completed
```

For the matching recorder read, use that snapshot and change the observation event to `inline`. The effect becomes `present-inline`, the next phase becomes `delivered`, and another matching observation then returns `already-delivered`.

## Offline recorder contract

Load `test/fixtures/advisory-confirmation.ts` in the network-denied Pi RPC probe and set `PROBE_LIFECYCLE` to a synthetic scenario. The Phase 2 approval displays the exact synthetic envelope and the optional recorder continuation; dispatch remains a single `wait` bounded to 40 seconds. There is no async mode or production opt-in. `fixture_consultation_record` supplies structured dispatch evidence. Verified identity is kept in receipts as `delivery-pending` before local presentation; an interrupted presentation does not discard the task and run IDs. The recorder's bounded wait returns pending with the task ID when the deadline elapses without an abort. The fixture-only `fixture_consultation_lifecycle` tool accepts `receipt`, `wake` or `cancel` and an exact `requestId`; wake and cancel also require the exact `taskId`. These controls never call T3. A wake samples the recorder's structured observation, not Pi prompt text. The first matching reference consults the recorder's full status once; inline, lost, conflicting and repeated evidence never trigger a second read.

The adapter serializes reducer and receipt changes synchronously for each observation. It checks the active Pi session and generation, with owner and full task identity recorded independently by the synthetic host. An accepted cancel requires a separate affirmative RPC fixture decision and leaves work open until verified terminal evidence; a late refusal cannot replace completion. The receipt action reads only versioned IDs, route and transition metadata, not advice. If approval is revoked during local staging and the bridge knows it never sent the request, the two local receipts record `interrupted` without a task ID. Missing dispatch responses are instead unresolved; the fixture never records them as known interruptions. A fork or reload does not restore the process-local authority; a file copy exposes at most saved metadata, never status or cancellation rights. A terminal snapshot is saved as delivered only after Pi records the matching tool result in the originating branch and settles that turn. That proves local Pi delivery, not receipt by a remote RPC client. An interruption before that proof does not authorize replay or establish successful delivery. Manual v1 receipt behavior is unchanged.

## Offline exit checks

Extend `test/fixtures/t3-host.ts` and `test/offline.test.mjs`. For each interruption verify the number of dispatches, public receipt, reported uncertainty and absence of automatic fallback.

| Simulated event | Required observation |
|---|---|
| Wait expires or aborts with a task ID | Work may continue. Retain the ID; never claim cancellation. |
| Transport loss or crash without a confirmed ID | Launch unknown. No replay, even with the same `clientRequestId` after reconnect. |
| Question, approval or pending descendants | Keep work open. Direct human action to T3. |
| Restart, fork or different owner | Only the authorized original T3 thread can reconcile a retained task. A copied receipt grants no access. |
| Cancel requested, refused or reply lost | Distinguish pending, refused and unknown from terminal cancellation. |
| Late or duplicate result | Present once when identity is verified; do not guess from shortened IDs. Report an absent executed model as unknown. |

**Stop condition:** without reliable correlation, leave the observation unresolved and point to T3. Never promise exactly-once remote execution or infer success from a local record.

Next: [Optional grants](04-session-grants.md) or [compatibility validation](05-validation.md).
