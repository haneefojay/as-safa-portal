# Go-live checklist

Everything that can be done without the server was finished by 15 Dec 2026 (BE-9.1 to BE-9.4, FE-9). This is what is left, in order. Each step points to the runbook with the exact commands. Tick it, and write the date and who did it.

## A. From the school (before server day)

- [ ] **VPS** (Q14): Ubuntu 24.04, at least 2 vCPU, 4 GB RAM, 40 GB SSD, owned by the school. Root SSH access for Haneef, by key.
- [ ] **Domain** (Q14) and access to its DNS settings.
- [ ] **SMS account** (Q12): provider, sender ID (up to 11 characters, e.g. `ASAFA`), credit, and API credentials. They are delivered privately.
- [ ] **Off-server backup storage**: an account on an S3-compatible service (or similar `rclone` remote) in the school's name (`docs/ops/backup-restore.md`).
- [ ] **Who the Super Admin is** (name and username), and who the Admins are.
- [ ] **Content and data** for go-live: logo and website text (Q16), class list (Q2), subjects (Q3), term dates (Q15), and the student and teacher spreadsheets (Q4).
- [ ] **Working defaults to confirm.** Every question still marked Open in `docs/decisions/open-questions.md` runs on the working default written there. Walk the school through them during UAT; any change in behaviour is a change request.

## B. Server day (Haneef)

Runbook: `docs/ops/deployment.md`, "First deploy". Build and test the SMS adapter first if the school's account is ready (C1).

- [ ] B1. **Harden** the server: `harden-server.sh setup`, then `check` (all `OK`).
- [ ] B2. **DNS**: an `A` record pointing to the server.
- [ ] B3. **Settings**: fill in `infra/.env.production` (mode 600). Generate secrets on the server. Never copy them from staging.
- [ ] B4. **Certificate**: `init-letsencrypt.sh --staging`, then the real one.
- [ ] B5. **Deploy**: `infra/deploy.sh sha-<commit>`. It is healthy within 2 minutes.
- [ ] B6. **Super Admin**: `create-super-admin.js`. Give the password privately; they change it at first login.
- [ ] B7. **Starter catalogue**: `catalogue.js`.
  **Never seed production.** The seed script is for staging and development only, so production never has seed data to remove.
- [ ] B8. **Backups**:
  - Put the backup key's public half in the settings and the private half in two safe places.
  - Fill in the `rclone` remote.
  - Run a backup by hand. It appears off-server (`docs/ops/backup-restore.md`).
- [ ] B9. **Restore drill on production**: `restore-drill.sh` against the off-server copy passes. Record the row in the drill log, with its duration.
- [ ] B10. **Security checks** (step 10 of the runbook):
  - `check-compose.sh --live`.
  - The online header scan; record the grades.
  - `scan-logs.sh` after the training session.
- [ ] B11. **Load check** on this VPS (`infra/load/README.md`; on staging, or on production **before** real data is entered). Record the row.
- [ ] B12. **Uptime monitor**: an external check of `https://<DOMAIN>/api/v1/health` every 5 minutes, alerting Haneef and the school's contact.

## C. SMS (as soon as the school's account exists)

- [ ] C1. Add the provider adapter (`docs/ops/sms.md`, "Provider"): it implements `SmsProvider` and is selected with `SMS_PROVIDER`. Test it against the provider's sandbox where it has one.
- [ ] C2. Fill in `docs/ops/sms.md`: provider, sender ID, DND route, rate limit, delivery reports, and how to top up credit.
- [ ] C3. **Test send** to a school phone: an announcement to one test student whose parent phone is a staff phone. The text arrives, the link opens, and the SMS log shows it delivered.
- [ ] C4. Check the credit before the first real publish.

## D. School testing and training (19 to 28 Dec)

- [ ] D1. Admins import the real students and teachers, and set up classes, subjects and assignments, with Haneef on hand.
- [ ] D2. **UAT** with the school using `uat-checklist.md`. Issues are logged and triaged (`uat-triage.md`).
- [ ] D3. **Training**: Admins (`admin-guide.md`) and teachers (`teacher-guide.md`, score entry on a phone).
- [ ] D4. TalkBack check of login and the parent page on a real Android phone (FE-9.1).
- [ ] D5. Slow-network check on a real mid-range Android phone: login, score entry, the parent page (FE-9.2).

## E. Sign-off (31 Dec)

- [ ] E1. The UAT checklist is signed by the school. No open `bug` issue of severity high.
- [ ] E2. **Credentials delivered privately** to the school, never in the repository or chat:
  - VPS root and deploy keys;
  - domain registrar and DNS;
  - SMS account;
  - backup storage account;
  - the backup decryption key (two copies);
  - the Super Admin's username. Its password is theirs.
- [ ] E3. The handover pack (`docs/handover/README.md`) is complete. The support period starts (`support.md`): free fixes to **31 Mar 2027**.
