# Handover pack

Status: **prepared, waiting for the server** (15 Dec 2026). Everything that does not need the school's VPS, domain or SMS account is done; what remains is listed, in order, in the go-live checklist. Completed at sign-off (31 Dec 2026).

| Item | File | Status |
|---|---|---|
| **Go-live checklist** (what is left, in order) | [go-live-checklist.md](go-live-checklist.md) | Ready; to be ticked on server day |
| UAT checklist | [uat-checklist.md](uat-checklist.md) | Ready for UAT (19–28 Dec) |
| UAT issue triage | [uat-triage.md](uat-triage.md) | Ready (FE-9.3) |
| Admin guide (with screenshots) | [admin-guide.md](admin-guide.md) | Ready (FE-9.4); screenshots from practice data, retake with `GUIDE_SCREENSHOTS=1` if screens change |
| Teacher guide (score entry on a phone) | [teacher-guide.md](teacher-guide.md) | Ready (FE-9.4) |
| Deployment runbook | [../ops/deployment.md](../ops/deployment.md) | Written and rehearsed locally (BE-9.1, BE-9.4); production run pending |
| Backup and restore (with drill log) | [../ops/backup-restore.md](../ops/backup-restore.md) | Written and drilled locally (BE-9.2); production drill pending |
| SMS operations | [../ops/sms.md](../ops/sms.md) | Fake provider only; real provider waits for the school's account (Q12) |
| Load checks | `../../infra/load/README.md` | Local baseline (BE-9.4); VPS run pending |
| Known limitations | [known-limitations.md](known-limitations.md) | Ready |
| Support terms | [support.md](support.md) | Ready (brief §12: 3 months of free fixes for delivered features) |
| Credentials | **Delivered privately to the school, never in this repo**: VPS, domain, SMS account, backup storage, backup decryption key, Super Admin username | At sign-off (go-live checklist E2) |
