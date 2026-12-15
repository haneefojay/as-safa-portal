# Backup and restore

Decision record: ADR-0015. Built in BE-9.2 (15 Dec 2026): `infra/backup/` and the `backup` service in `infra/docker-compose.prod.yml`.

## What is backed up

Every night at **02:00 Africa/Lagos** the `backup` container makes one **backup set**, named by time (`asafa-2026-12-15_0200`):

| File | Contents |
|---|---|
| `<set>.db.dump.age` | `pg_dump -Fc` of the whole database, encrypted with `age` as it is written |
| `<set>.storage.tar.gz.age` | The storage volume (photos, signatures, logo, news images), encrypted the same way |
| `<set>.manifest` | Time, file checksums, number of stored files and each table's row count. No personal data, so not encrypted; the restore drill checks against it |

No unencrypted copy is ever written to disk.

- **On the server** (`backups` volume): the newest **14 daily** sets, and Sunday's set kept as one of the newest **8 weekly** sets (hard links, no extra space).
- **Off-server** (`rclone copy` to `RCLONE_REMOTE`, `daily/` and `weekly/` folders): sets older than `REMOTE_RETENTION_DAYS` (default 90) are deleted. The script uses `copy`, never `sync`, so a lost or emptied server volume can never delete the off-server copies. If the storage provider offers versioning or object lock, turn it on as well.
- **Disk check** at 06:30: a warning in the log at 80 % full, and the container turns unhealthy at 90 %.
- The container is **unhealthy** when the last backup failed, when no backup has succeeded in 26 hours (after the first day), or when the disk is at 90 %. `dc ps` shows it, and so does the uptime monitor if it watches container health.
- `infra/deploy.sh` also keeps an unencrypted dump of the newest 3 deploys in `infra/.deploy/` (mode 600) for a quick undo of a bad migration.

## Keys and settings

The backups are encrypted to an **age public key**. The matching private key **never stays on the server**: whoever controls the server cannot read old backups, and a stolen backup is useless without the key.

1. On Haneef's computer (or any trusted machine with Docker): `age-keygen -o asafa-backup-key.txt`, or `docker run --rm --entrypoint age-keygen asafa-backup:local > asafa-backup-key.txt`. It prints the public key (`age1...`).
2. Put the public key in `infra/.env.production` as `AGE_RECIPIENT`.
3. Store `asafa-backup-key.txt` in two safe places and put it in the handover pack (delivered privately to the school). **Without it no backup can be restored.**
4. Off-server storage: an account owned by the school (brief §12; Backblaze B2 or similar). Make a bucket and an application key limited to that bucket, then set `RCLONE_REMOTE` (e.g. `b2:asafa-backups/prod`) and the `RCLONE_CONFIG_<REMOTE>_*` variables (see `infra/.env.production.example`).

Check it after setting up: `dc exec backup backup.sh` makes a set at once, then run the restore drill below.

`dc` stands for `docker compose -f infra/docker-compose.prod.yml --env-file infra/.env.production`, run from the repo root.

## Restore drill (before go-live, then each term)

The drill fetches the newest set **from the off-server copy** and checks the checksums. It restores the database into a temporary database (`asafa_drill_<time>`) on the same Postgres and compares every table's row count with the manifest. It counts the files in the storage tarball, then drops the temporary database. The live database is not touched.

```bash
# Bring the private key to the server for the drill only, then remove it.
scp asafa-backup-key.txt deploy@<server>:/tmp/age-key.txt
dc run --rm -v /tmp/age-key.txt:/run/age-key.txt:ro -e AGE_IDENTITY_FILE=/run/age-key.txt \
  backup restore-drill.sh            # add --local to use the server's copy; or name a set
shred -u /tmp/age-key.txt
```

It ends with `PASS` and a line for the drill log below, or with `ERROR` and the reason: checksum mismatch, a row-count difference, or a file-count difference.

## Restore procedure (disaster recovery)

The same steps restore onto the old server after data loss, or onto a new server after deploying the app there (`docs/ops/deployment.md`, first deploy steps 1–6).

1. **Stop the app** so nothing writes during the restore: `dc stop nginx web api worker`.
2. **Bring the private key** to the server as above.
3. **Restore** the newest set (or name one: `asafa-2026-12-14_0200`; it looks in `daily/`, then `weekly/`):
   ```bash
   dc run --rm -v /tmp/age-key.txt:/run/age-key.txt:ro -e AGE_IDENTITY_FILE=/run/age-key.txt \
     -v asafa_storage:/restore-storage backup restore.sh latest --yes
   ```
   It checks the checksums, replaces the database (`pg_restore --clean`), replaces the storage volume's files and gives them to uid 1000 (the app user). Add `--local` to restore from the server's own copy.
4. **Start the app**: `infra/deploy.sh <tag>` (it runs any newer migrations) or `dc up -d`.
5. **Check**: log in as an Admin, open a published report card and a student photo; `curl https://<domain>/api/v1/health`.
6. **Log everyone out** if the restore followed a security incident: `infra/scripts/revoke-all-sessions.sh`.
7. `shred -u /tmp/age-key.txt`, and write down what happened (`docs/ops/incidents/`).

What a restore loses: everything after the backup's time (at most a day). Sessions live in Redis, not in the backup, so users may need to log in again. Parent links are in the database and keep working.

## Restore drill log

| Date | Backup used | Duration | Row-count check | By |
|---|---|---|---|---|
| 2026-12-15 | asafa-2026-12-15_1536 (local rehearsal: the "off-server" remote was a second Docker volume, **not** the production remote) | 1 s | Pass: 30 tables, 1,368 rows (seed data), 11 files | Rehearsal (not a sign-off) |
| | Before go-live, from the school's off-server storage (BE-9.5) | | | |

Rehearsal notes (15 Dec 2026, seed data): a changed byte in the off-server copy was refused ("checksum mismatch"). A full `restore.sh latest` after deleting every audit row and adding a stray file brought back the rows and the exact 11 files, owned by uid 1000, and the app came back healthy. Local pruning kept the newest set while the off-server copies stayed.
