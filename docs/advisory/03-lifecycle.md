# 3 · Follow accepted work without duplicating it

[Specification](SPEC.md) · S4–S8 · **Draft** · Requires [confirmed dispatch](02-confirmation.md)

**Goal:** let Gentle Shell continue independent work while T3 supervises a child. Losing a response must never cause an automatic second launch.

## Work

- [ ] Extend `src/receipts.ts` compatibly. Keep old receipts readable. Record the local request ID, owning session, profile, role, requested destination, observed options, T3 task and child IDs, terminal run reference, reported model and observation time when available. Avoid retaining prompts, credentials or full transcripts.
- [ ] In `src/index.ts`, preserve a single intent before the call and correlate only trusted responses. Support async dispatch after validating notification handling. Keep explicit bounded wait available. Do not build a polling loop or parse natural-language notices as authority.
- [ ] Use T3's completion wake. If the result is already inline, do not fetch it again. If the owner receives a reference, consult `task_status` as instructed; a terminal read can acknowledge delivery. Keep local receipt lookup side-effect free.
- [ ] Request cancellation only through an authorized, available `task_cancel`. Report the observed response, not the desired outcome. Preserve a result that completed during cancellation.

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
