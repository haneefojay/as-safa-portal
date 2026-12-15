# ADR-0018: File storage for photos, logos and generated files

- **Status:** Accepted
- **Date:** 2026-12-02
- **Deciders:** Haneef
- **Amended by:** [ADR-0023](0023-student-photos-on-report-cards.md) (photos on report cards and the parent page when the school turns them on, 15 Dec 2026)

## Context

Student photos are children's personal data. The school logo and news images are public. Generated PDFs and exports are temporary. There is one VPS and no object storage budget.

## Decision

- Local disk volume mounted at `STORAGE_DIR` (`/data/storage` in containers), behind a `FileStorage` service interface (`put`, `get`, `delete`, `exists`) so S3-compatible storage could replace it later.
- Folders: `private/photos/`, `public/branding/`, `public/news/`, `tmp/pdf/`, `tmp/exports/`.
- **Student photos:** JPEG/PNG/WebP up to 3 MB, validated by magic bytes (not just extension), re-encoded with `sharp` to WebP max 600 px wide, EXIF stripped. Served only through `GET /api/v1/students/:id/photo` with the normal authorization (Admin; the student themself). Never public, never on the parent page unless the school asks (not by default).
- **Public files** (logo, news images): served by the API at `/api/v1/public/files/...` with long cache headers; Nginx may cache them.
- **Temporary files:** deleted after 24 hours by the maintenance job.
- File names are UUIDs; original names are kept only in the DB.
- Backups include the storage volume (ADR-0015).

## Consequences

- Good: simple, no extra service, photos protected by the same access rules as other student data.
- Bad: disk usage must be watched; photos at 600 px WebP are ~50 KB each, so 1,500 students ≈ 75 MB.
