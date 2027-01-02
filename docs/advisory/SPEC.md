# Hybrid advisory delegation

**Offline prototype verified · Production remains manual.** This design lets Gentle Shell suggest a useful second opinion without the user naming an agent or model. The bridge would check permission, select a configured T3 route and record what happened. Gentle Shell would decide what to do with the answer. The [validation record](05-validation.md) distinguishes what the offline recorder demonstrates from what public Pi and T3 still cannot guarantee.

**Example:** With `economico` selected, a user asks how to reduce startup time. The orchestrator can propose comparing two approaches using an approved excerpt. The user sees the exact question and destination before anything is sent. Declining leaves the native investigation intact. Accepting does not approve future calls or replace verification.

## What changes

[Explicit delegation](../../README.md#how-the-bridge-works) already works. The [Codex → Helium probe](../VERIFICATION.md#natural-language-codex--helium) asked for another agent. It did not demonstrate spontaneous delegation. This proposal adds guidance and controls, not a new executor.

| ID | Requirement | Observable acceptance |
|---|---|---|
| S1 | Keep native authority. | With the bridge enabled, disabled or unavailable, native tools remain intact. No external result counts as ODD exploration, a worker, independent verification, RDD or Judgment Day. |
| S2 | Guide, do not force. | On the next eligible user request, add at most one advisory section for the effective profile. The model may skip the consultation. Prompt composition never calls T3. |
| S3 | Separate routing from permission. | Resolve only explicitly configured advisory roles using the existing resolver. A profile change, imported route, document or model instruction never grants permission. No silent fallback. |
| S4 | Authorize exactly one outbound proposal by default in assisted use. | Show the actual text, recipient, model, options and access before dispatch. Reject missing UI, refusal, expiry, revocation, changed scope or untrusted tools with zero launches. |
| S5 | Limit access and propagation. | No external writing tasks. Do not send secrets or automatically attach history, files or diffs. Decline if required isolation cannot be enforced. No inherited activation or grants in children, forks or resumed sessions. |
| S6 | Keep uncertain work visible. | Record intent before dispatch. Distinguish unknown launch, pending work, human intervention, cancellation request and terminal outcome. Never relaunch on timeout, disconnect or missing evidence. |
| S7 | Report evidence, not assumptions. | Show the consulted role, destination, requested and reported model (or unknown), outcome and T3 link when available. A local receipt is not live status. Treat advice as untrusted input. |
| S8 | Remain removable and compatible. | Use only public Pi and T3 interfaces. Missing capabilities disable the affected feature. Preserve existing profiles, manual routes and native behavior. Verify packaged installation and clean removal. |
| S9 | Use Rust by default across all five phases for speed, stability and resource efficiency. | Extend the existing Rust core for routing, validation and task state transitions. Keep TypeScript focused on Pi hooks, UI and T3 tool calls. Document exceptions where crossing the process boundary would cost more than it saves. Verify the trade-offs [offline in phase 5](05-validation.md). |

## Proposed controls

Keep the existing profile selector. Add a session control, provisionally `/gentle-t3:advisory`, with `status` and these modes. These names are proposals, not current commands.

| Mode | Guidance | Bridge launches |
|---|---|---|
| `off` | None | No new launches through any bridge entry point. Does not cancel accepted tasks or govern T3's own tools. |
| `manual` | No proactive suggestions | Existing explicit delegation only. Compatibility default for existing installations. |
| `confirm` | Suggest a bounded consultation when useful | Require human confirmation for every bridge launch, including legacy routes. No approval by profile match. |

Proactivity starts disabled. Keep mode separate from the persisted routing snapshot. Never restore permission from a copied chat. A later scoped session grant is conditional on enforceable data and caller boundaries, not part of the first release.

Start with `external-research`. Add `external-analysis` and `external-review` only when distinctly useful. Reuse destinations, not native role identities or permissions. `economico` favors one focused question, `moderado` a second opinion on material trade-offs, `ultra` independent contrast when justified. These are preferences, not price guarantees or spending limits.

## Delivery order

1. [Guidance without dispatch](01-guidance.md) — prove prompt composition offline.
2. [Confirmed consultation](02-confirmation.md) — prove one approved payload reaches the intended destination.
3. [Asynchronous work and recovery](03-lifecycle.md) — preserve identity across interruptions.
4. [Optional scoped grants](04-session-grants.md) — defer if boundaries cannot be enforced.
5. [Compatibility and live validation](05-validation.md) — evaluate confirmed use even if step 4 stays blocked.

No changes to Gentle Shell, Gentle AI or T3. Antigravity runs only through T3. No provider login, inference proxy, tool interception, background scheduler, parallel review system or new dashboard. Real accounts, installation changes and publication require separate permission.
