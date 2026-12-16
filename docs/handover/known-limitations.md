# Known limitations

What the portal does not do, or does only within limits, as built for the fixed scope (brief §9 and §12). Read this together with the support terms (`support.md`). Anything here can be changed later only through a written quote.

Last updated: 15 Dec 2026 (before go-live).

## Before go-live: must be closed

| Item | What it means now | What closes it |
|---|---|---|
| **No real SMS provider yet (Q12)** | The portal can only use the test ("Fake") SMS provider. Publishing results and sending announcements work, but **no text reaches a parent's phone.** | The school opens an SMS account (provider, sender ID, credit), then Haneef adds the adapter (`docs/ops/sms.md`) and sends a test text to a school phone before go-live. |
| **No server or domain yet (Q14)** | Everything is built and rehearsed on a local Docker host. Nothing is reachable on the internet. | The school provides the VPS and domain; then follow `go-live-checklist.md`. |

## Hosting and availability

- **One server.** The website, the portal, the database and the backups' first copy all run on one VPS (ADR-0015). If the server is down, the portal is down. There is no second server to take over.
- **Recovery after losing the server** means a new server, the deploy steps and a restore from the off-server copy (`docs/ops/backup-restore.md`). The time is measured in the production restore drill at go-live. At most one day of data can be lost: backups run nightly at 02:00.
- **Deploys take the portal offline for about a minute.** Containers restart one after another. Deploy outside school hours.
- **Capacity.** It was load-tested on a local baseline for 50 parents opening results at once and 20 teachers saving scores at once (`infra/load/README.md`). It is to be measured again on the school's VPS. A much bigger burst, such as every parent of the school at the same minute, may be slower or briefly refused (HTTP 429) on purpose: each phone or network is limited to 30 results pages a minute.
- **Keeping the server, domain and SMS account paid** is the school's responsibility (brief §12). If the domain lapses, every SMS link already sent stops working.

## Results and report cards

- **Scores are whole numbers** (Test 1 /20, Test 2 /20, Exam /60). No half marks (Q18 working default).
- **ABS (absent) counts as 0** in the total (Q13 working default).
- **Admins cannot enter or change scores**; only the subject teacher can (brief §4). Corrections after publishing need a correction window opened by an Admin (up to 7 days).
- **Grades use the grading scale in Settings.** Changing the scale changes grades shown from then on; report cards already published keep the grades they were published with.
- **No automatic promotion rules.** Promotion is recorded by an Admin per student (brief §9).

## Parents and SMS

- **Parents have no accounts.** They see results only through the link in the SMS (brief §9).
- **Anyone with the link can open it.** A link forwarded to someone else shows the child's results to that person. The optional Admission Number check (Settings, Q19) makes a forwarded link need one more piece of information, but it is off by default. A link can be replaced (the old one stops working) from the student's page.
- **SMS delivery is not guaranteed.** Phones that are off, numbers on DND, wrong numbers and network problems can stop a text. The portal retries a failed send up to 5 times on its own; after that the text shows as failed in the SMS log, where an Admin can retry it. A text to an invalid number is not retried.
- **One phone number per student** (the parent phone in the brief). Families with two parents choose which number receives texts.
- **Texts cost money.** The portal shows the cost before sending and never sends the same text twice, but credit is the school's.

## Accounts and access

- **No email anywhere**, so there is no "forgot password" link. An Admin resets the password and gives the new one in person (brief §4).
- **Sessions end on their own:** after 2 hours without use for staff, 30 minutes for students (shared phones), and always after 12 hours.
- **A Login ID locks for 15 minutes after 5 wrong passwords.** An Admin can unlock it sooner.
- **Shared school Wi-Fi.** Many failed logins from one network (30 in 15 minutes) block that network's logins for a while. Successful logins never count.

## Data

- **Imports** take Excel or CSV files up to 5 MB and 3,000 rows.
- **The data export** (Settings, Data export) gives Excel files in a zip, without passwords, photos or signatures. The file is kept for 24 hours.
- **Deleting is limited.** Students and teachers are withdrawn or revoked, not deleted, so their results stay with the school's records. The one exception: the Super Admin can permanently delete a student record added by mistake, as long as it has no scores, comments, report cards, texts or sign-ins (ADR-0024).
- **Backups are encrypted** with a key held by the school (`docs/ops/backup-restore.md`). If that key is lost, the off-server backups cannot be read. Keep two copies, as described there.

## Devices and browsers

- Designed for phones from 360 px wide and for desktop, on current Chrome (Android and desktop), Safari (iPhone), Edge and Firefox. Tested automatically on Chrome; the other browsers are checked by hand during UAT.
- **The parent results page works without JavaScript** (old phones, data saver). The portal itself needs JavaScript.
- **No mobile app** (brief §9). The portal is a website; it can be added to a phone's home screen.

## Not in scope (brief §9)

Parent accounts, online admissions, fees, attendance registers (beyond days present on the report card), hostel management, automated promotion rules, mobile apps, email, an Admin–teacher review workflow. Each would be quoted separately.
