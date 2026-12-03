# CLAUDE.md

@AGENTS.md

## Claude Code specifics

**Slash commands** (in `.claude/commands/`):
- `/start-phase <ID>`: loads the roadmap sub-phase, its ADRs and open questions, then proposes a plan before coding. Example: `/start-phase BE-4.2`.
- `/finish-phase <ID>`: checks the sub-phase against its "Done when" and the Definition of Done, runs the checks, ticks the progress table and drafts the PR description.
- `/adr <title>`: creates the next numbered ADR from the template and adds it to the index.
- `/open-question <text>`: adds a row to `docs/decisions/open-questions.md` with a recommended working default.

**Skills** (in `.claude/skills/`). Use them for every UI task:
- `asafa-ui`: this project's design rules (tokens, components, patterns). Read first for any frontend work.
- `frontend-design`: distinctive, non-generic visual design.
- `web-design-guidelines`: review UI against accessibility and UX guidelines.
- `react-best-practices`: React and Next.js performance patterns.
- `composition-patterns`: React component API patterns (compound components, variants).

Sources and versions of vendored skills: `.claude/skills/VENDORED.md`. Where they disagree with `asafa-ui` or the design system, ours wins.

**Working style**
- Plan first for anything larger than a small fix: list the files you will touch and the tests you will write, then build.
- Use subagents for broad codebase searches; keep the main context for the sub-phase.
- Run `pnpm lint`, `pnpm typecheck` and the relevant tests before saying a sub-phase is done.
- Never edit files under `docs/brief/` or change an `Accepted` ADR without Haneef's explicit approval. Propose the change instead.
- Before editing an existing document in `docs/`, say what you intend to change.
