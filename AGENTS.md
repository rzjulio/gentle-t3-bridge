# Working on gentle-t3-bridge

- Work only inside this standalone repository. Confirm `git rev-parse --show-toplevel` before edits: its parent is also a Git repository. Do not stage or commit in the parent.
- At the start of a new session, read [the handoff](docs/HANDOFF.md). For implementation, follow [the plan](docs/PLAN.md); for tests and compatibility, read [verification](docs/VERIFICATION.md).
- Treat both sibling checkouts, installed packages and existing provider settings as read-only. Use public, supported interfaces. Do not patch, fork, vendor, or depend on absolute paths into them. No skill-only solution.
- Use the existing T3 provider interface for agent delegation. Never extract credentials, implement a raw model proxy, bypass tool permissions or silently substitute an account, model or executor.
- Keep fixtures offline by default. Use a fresh temporary workspace and homes, not the user's installation. Obtain explicit, scoped permission before live account use, modifying T3 settings, downloading dependencies, or publishing. A past smoke test does not grant ongoing access.
- For behavior changes, establish the failing observable case, implement the smallest fix and rerun relevant tests. Record actual commands and outcomes, including skipped tests. Keep documentation and source in English; speak to the user in their current language.
- Update the progress record in [the handoff](docs/HANDOFF.md) when a milestone changes. If the public API cannot support transparent routing, report the evidence and ask before changing the product contract.
