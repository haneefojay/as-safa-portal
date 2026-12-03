# Backup and restore

Status: **stub**, completed in BE-9.2. Decision record: ADR-0015.

## What is backed up

- PostgreSQL: nightly `pg_dump -Fc` at 02:00 Africa/Lagos.
- Storage volume (photos, branding, news images).
- Encrypted with `age`; copied off-server with `rclone`.
- Retention: 14 daily, 8 weekly on the server; off-server per storage provider settings.

## Restore procedure

TODO(BE-9.2): step-by-step restore into a fresh server.

## Restore drill log

| Date | Backup used | Duration | Row-count check | By |
|---|---|---|---|---|
| | | | | |
