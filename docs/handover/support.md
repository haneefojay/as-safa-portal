# Support

From the brief (§12, confirmed at signing). These are the terms; this page only explains them.

## The first 3 months after sign-off: free fixes

Sign-off is planned for **31 Dec 2026**, so free fixes run to **31 Mar 2027**.

**Covered:** errors in the features that were delivered. Something that was built and does not work as the UAT checklist (`uat-checklist.md`) describes, for example:
- a score that saves but does not appear on the report card;
- a report card that shows the wrong total or grade;
- a page that shows an error where it should show data.

**Not covered:**
- **Hosting and server problems**: the VPS provider's outages, a full disk because credit lapsed, a domain that expired.
- **Data entry**: wrong scores, wrong phone numbers, students in the wrong class. Admins and teachers correct these in the portal.
- **Repeat training**: one round of training for Admins and teachers is part of the handover. Later sessions are quoted.
- **Problems caused by someone else's changes** to the server, the code or the settings.
- **New features or changes in how a feature works** ("change requests"). These are quoted in writing and approved before work starts.
- **Design changes** beyond the two rounds of revisions per module.

## How to report a problem

1. Note **what you did**, **what you expected** and **what happened** instead, the **page** (its address), the **time**, and the **device** (phone or computer, which browser). A screenshot helps.
2. Do not send passwords, full phone numbers or students' details in the report.
3. Send it to Haneef by the agreed channel. During UAT issues are logged as GitHub issues with a label (`docs/handover/uat-triage.md`). After sign-off the same labels are used.

Each report is labelled:
- **bug**: a fault in a delivered feature. Fixed free in the 3 months.
- **change-request**: outside the agreed scope. Quoted.
- **content**: text, images or data the school supplies.
- **training**: answered with guidance, or covered by the guides.

## Response

Best effort, within working days. A problem that stops results from being entered or published comes first. After the 3 months, support terms are agreed separately (brief §12).

## What the school looks after

- Keeping the **VPS, domain and SMS account** active and paid.
- Keeping the **backup encryption key** safe (two copies; see `docs/ops/backup-restore.md`).
- Keeping **Super Admin** and **Admin** accounts to the people who need them, and revoking accounts of staff who leave.
- Checking the **SMS credit** before publishing results.
