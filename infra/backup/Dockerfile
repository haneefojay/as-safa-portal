# syntax=docker/dockerfile:1.7
#
# Backup container (BE-9.2, ADR-0015): nightly encrypted database dump and storage tarball,
# copied off-server with rclone; a daily disk-space check; the restore drill and restore.
# The PostgreSQL client matches the server's major version (16).
FROM alpine:3.22

# Optional extra CA for builds behind a TLS-inspecting proxy (see apps/api/Dockerfile); it is
# trusted only while the packages install and is not left in the image.
RUN --mount=type=secret,id=ca,required=false \
    cp /etc/ssl/certs/ca-certificates.crt /tmp/ca-backup.crt \
 && if [ -s /run/secrets/ca ]; then cat /run/secrets/ca >> /etc/ssl/certs/ca-certificates.crt; fi \
 && apk add --no-cache bash coreutils findutils tzdata tini postgresql16-client age rclone \
 && cp /tmp/ca-backup.crt /etc/ssl/certs/ca-certificates.crt && rm /tmp/ca-backup.crt \
 && touch /etc/rclone.conf

ENV TZ=Africa/Lagos \
    BACKUP_DIR=/backups \
    STORAGE_DIR=/data/storage \
    RCLONE_CONFIG=/etc/rclone.conf

COPY --chmod=755 lib.sh backup.sh disk-check.sh restore-drill.sh restore.sh healthcheck.sh entrypoint.sh /usr/local/bin/
COPY crontab /etc/crontabs/root

HEALTHCHECK --interval=5m --timeout=30s --start-period=1m CMD ["/usr/local/bin/healthcheck.sh"]
ENTRYPOINT ["/sbin/tini", "--", "/usr/local/bin/entrypoint.sh"]
CMD ["crond", "-f", "-l", "6"]
