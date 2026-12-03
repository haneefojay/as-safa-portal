# ADR-0001: Record architecture decisions

- **Status:** Accepted
- **Date:** 2026-12-02
- **Deciders:** Haneef

## Context

One developer builds this project with several AI agent sessions, under a hard deadline (31 Dec 2026). Agents start without memory of earlier sessions. Without a written record, they re-open settled questions or quietly change patterns.

## Decision

We keep lightweight ADRs in `docs/adr/`, numbered and indexed in `docs/adr/README.md`. Agents must read the ADRs that the current roadmap phase links to before writing code, and must write a new ADR (status `Proposed`) before deviating from an existing one.

Decisions that build on an unanswered question from the school use the status `Proposed (working default)` and link to `docs/decisions/open-questions.md`.

## Consequences

- Good: agents have a stable reference; decisions are reviewable in PRs.
- Bad: small overhead per decision.
- Follow-up: the `/adr` command in `.claude/commands/adr.md` scaffolds new ADRs.
