---
description: Create a new Architecture Decision Record
argument-hint: <short title>
---

Create a new ADR titled "$ARGUMENTS".

1. Find the highest number in `docs/adr/` and use the next one (4 digits).
2. Copy `docs/adr/0000-template.md` to `docs/adr/NNNN-<kebab-title>.md`. Status `Proposed`, today's date, deciders "Haneef".
3. Fill Context, Decision, Consequences and Alternatives from our conversation. Be concrete: name tables, modules, libraries and settings. If you lack information for a section, ask me instead of inventing it.
4. If it supersedes an ADR, say so in both files (but do not change the old ADR's status until I approve).
5. Add a row to the index in `docs/adr/README.md`.
6. Show me the ADR and wait for approval before changing any code because of it.
