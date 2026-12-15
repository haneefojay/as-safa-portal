# UAT triage

How issues from the school's testing (19–28 Dec 2026) are recorded, sorted and closed. Roadmap FE-9.3; commercial rules from the brief, §12.

## Where issues go

Every problem the school reports becomes one GitHub issue, opened with the **UAT issue** form (`.github/ISSUE_TEMPLATE/uat-issue.yml`): screen, role, device, steps, expected, actual, severity, screenshot. One problem per issue.

- The school's contact person can open issues directly, or send them to Haneef (WhatsApp or a call), who opens the issue the same day.
- Never paste a password, a parent results link or a full phone number into an issue. If a parent link is needed, Haneef reads it from the server, not from the issue.

The labels are defined in `.github/labels.json`. Create them once with:

```bash
node .github/scripts/sync-labels.mjs          # shows what would change
node .github/scripts/sync-labels.mjs --apply  # creates and updates the labels
```

## Triage: within one working day

For each new `uat` issue, Haneef:

1. **Reproduces it** on the same role and, if possible, a similar phone. If it cannot be reproduced, he asks for more detail in the issue and labels it nothing else yet.
2. **Adds exactly one type label:**

   | Label | When | Cost to the school |
   |---|---|---|
   | `bug` | A delivered feature does not work as agreed in the brief, an ADR or a closed open question | Free (and free for 3 months after sign-off) |
   | `change-request` | Anything not agreed: a new feature, a different workflow, a field the brief does not list, anything in the brief's "Out of scope" | Quoted in writing; no work until the school approves the quote |
   | `content` | Text, photos, logos, class or subject names, spreadsheets: things the school supplies | The school supplies it; Haneef loads it if it is part of setup |
   | `training` | It works as built; the person did not know how | Explained, and added to the admin or teacher guide if others will hit it too |

3. **Adds a severity label** (`severity:blocker`, `severity:major`, `severity:minor`, `severity:cosmetic`) from the form's answer, corrected if needed.
4. **Adds one `module:*` label**, so design rounds can be counted per module.
5. **Replies in the issue** with the decision in one or two sentences. For a `change-request`, it says so plainly and that a quote will follow; for `content`, what the school needs to send.

When unsure whether something is a bug or a change request, the source of truth is: the brief, then the ADRs, then `docs/decisions/open-questions.md`. If none of them settles it, it is a change request, and Haneef says why.

## Design feedback and revision rounds

The brief allows **two rounds of design revisions per module**. A round is one batch of design feedback on a module that Haneef then implements together.

- Design feedback (how a screen looks or is laid out, not whether it works) gets `design-round-1` the first time the school gives feedback on that module, `design-round-2` the second time. It also keeps its `module:*` label.
- Haneef collects a round's issues for a module and implements them together, then tells the school the round is done.
- A third round on the same module is a `change-request`.
- A broken layout (text cut off, a button off screen, unreadable contrast) is a `bug`, not design feedback, and does not use up a round.

To see where a module stands, filter the issues by `module:<name>` and `design-round-1` or `design-round-2`.

## Fixing and closing

- **Order:** `severity:blocker` first, then `severity:major` bugs in results, publishing and SMS, then the rest. Results come first (AGENTS.md).
- Each fix goes through a normal branch and PR (`fix/<id>-<short-name>`) that names the issue (`Fixes #123`), with the usual tests.
- The issue closes when the fix is deployed to production and the reporter, or Haneef on the same device type, has checked it. Note the date deployed in the issue.
- `change-request` issues stay open with the quote linked until the school accepts or declines. Declined requests are closed with that note.

## End of UAT

Before sign-off (31 Dec 2026):

- No open `bug` issues with `severity:blocker` or `severity:major`. Any open minor bugs are listed in the sign-off email with a date.
- Every line of the [UAT checklist](uat-checklist.md) is Pass, or Fail with an issue number.
- Open change requests are listed separately; they do not block sign-off.
