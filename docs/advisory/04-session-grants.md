# 4 · Reduce repeated confirmations only where enforceable

[Specification](SPEC.md) · S2–S6, S8 · **Gate did not pass; no grants implemented** · Requires [recovery checks](03-lifecycle.md)

**Decision first:** can public host capabilities distinguish the authorized caller, confine access, and constrain every outbound byte to the approved scope? The reviewed public Pi and T3 interfaces do not establish human caller identity or enforceable workspace confinement. The Pi extension also has no trusted structured T3 wake for ownership handoff. Keep per-request confirmation in isolated tests only and leave production confirmation unavailable. Do not implement or persist session grants. Re-evaluate only when the host exposes enforceable caller, access and outbound-data boundaries. This is not a release dependency.

## Work if the gate passes

- [ ] Extend `src/policy.ts` and `src/index.ts` only after demonstrating the boundary. Require an explicit operator action, not a model-generated command, to grant and revoke access. Never upgrade existing permissions automatically.
- [ ] Bind a grant to one session and branch, role, destination, options, access ceiling, approved input set, expiry, maximum uses and concurrency. Start with a fixed template over explicitly approved excerpts, not unrestricted model-generated text.
- [ ] Reserve capacity before dispatch. Keep uncertain launches charged against limits. Revocation invalidates pending approvals and future sends but does not cancel an accepted T3 task.
- [ ] Keep grants in memory, separate from route snapshots. Invalidate on relevant scope or policy changes. Do not copy through fork, reload, resume, profile restore, tree navigation or child startup.

## Offline exit checks

- [ ] Prove only the authorized template and inputs reach the double. Alter each binding independently and observe zero unauthorized sends.
- [ ] Race two requests for the last allowance. Exercise revocation during approval, unknown execution, recursion, forged instructions and session changes. No overspend, silent substitution or grant inheritance.
- [ ] With any missing prerequisite, a new explicit confirmation is required if safe; otherwise refuse. Native activity continues unchanged.

Next: [Compatibility validation](05-validation.md).
