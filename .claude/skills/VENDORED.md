# Vendored skills

Third-party skills copied into this repo so every agent session has the same version. Reviewed before vendoring (no network calls or scripts are run by these skills). Update deliberately: re-copy from upstream, review the diff, update this table.

| Skill folder | Skill name | Source | Commit | Licence |
|---|---|---|---|---|
| `frontend-design` | frontend-design | https://github.com/anthropics/skills/tree/main/skills/frontend-design | `6e83444ffacecd38b93d1be8381967de84a427f6` | See `frontend-design/LICENSE.txt` |
| `web-design-guidelines` | web-design-guidelines | https://github.com/vercel-labs/agent-skills/tree/main/skills/web-design-guidelines | `5a37a6329fbad3666c3207392a6a7c0110e92efb` | MIT (per upstream README) |
| `react-best-practices` | vercel-react-best-practices | https://github.com/vercel-labs/agent-skills/tree/main/skills/react-best-practices | `5a37a6329fbad3666c3207392a6a7c0110e92efb` | MIT |
| `composition-patterns` | (see its SKILL.md) | https://github.com/vercel-labs/agent-skills/tree/main/skills/composition-patterns | `5a37a6329fbad3666c3207392a6a7c0110e92efb` | MIT |

Project-specific skill: `asafa-ui` (ours). Where a vendored skill and `asafa-ui` or `docs/design/design-system.md` disagree, **our design system wins** (the brief fixes navy and gold, the crest, and mobile first).
