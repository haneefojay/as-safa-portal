# syntax=docker/dockerfile:1.7
#
# API and worker image (BE-9.1, ADR-0015). One image, three commands:
#   api      node dist/main.js               (default)
#   worker   node dist/worker.js
#   migrate  prisma migrate deploy           (one-off, run by infra/deploy.sh before the API)
# Build from the repo root:
#   docker build -f apps/api/Dockerfile --build-arg APP_VERSION=$(git rev-parse --short HEAD) .

ARG NODE_IMAGE=node:24.24.0-bookworm-slim

# ------------------------------------------------------------------------------- base
FROM ${NODE_IMAGE} AS base
ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    NEXT_TELEMETRY_DISABLED=1 \
    TURBO_TELEMETRY_DISABLED=1
# openssl: Prisma's schema engine (migrations) picks its binary from the OpenSSL version.
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && corepack enable
WORKDIR /repo

# ------------------------------------------------------------------------------- build
FROM base AS build
# Lockfile first: dependency layers stay cached while only source changes.
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json .npmrc* ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
COPY packages/tsconfig/package.json packages/tsconfig/
COPY packages/eslint-config/package.json packages/eslint-config/
# Optional extra CA for builds behind a TLS-inspecting proxy:
#   docker build --secret id=ca,src=/path/to/ca.pem ...
RUN --mount=type=secret,id=ca,required=false \
    if [ -s /run/secrets/ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/ca; fi \
 && pnpm fetch --frozen-lockfile
COPY . .
RUN --mount=type=secret,id=ca,required=false \
    if [ -s /run/secrets/ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/ca; fi \
 && pnpm install --frozen-lockfile --offline --filter @asafa/api... \
 && pnpm --filter @asafa/shared build \
 && pnpm --filter @asafa/api build \
 && pnpm --filter @asafa/api deploy --prod --legacy /out \
 && rm -rf /out/dist /out/src /out/test /out/tmp /out/Dockerfile /out/jest.config.cjs /out/tsconfig*.json \
 && cp -r apps/api/dist /out/dist

# ------------------------------------------------------------------------------- runtime
FROM ${NODE_IMAGE} AS runtime
ARG APP_VERSION=unknown
ENV NODE_ENV=production \
    APP_VERSION=${APP_VERSION} \
    STORAGE_DIR=/data/storage \
    PATH=/app/node_modules/.bin:$PATH
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates tini \
 && rm -rf /var/lib/apt/lists/* \
 && mkdir -p /data/storage \
 && chown node:node /data/storage
WORKDIR /app
COPY --from=build --chown=root:root /out ./
USER node
EXPOSE 4000
# The API answers 503 when the database or Redis is down (apps/api/src/modules/health).
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.API_PORT||4000)+'/api/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "--enable-source-maps", "dist/main.js"]
