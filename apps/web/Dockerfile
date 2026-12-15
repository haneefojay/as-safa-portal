# syntax=docker/dockerfile:1.7
#
# Web image (BE-9.1, ADR-0015): Next.js standalone output, run as non-root.
# The website pages are pre-rendered at build time, so the build needs the public origin and the
# school name; the API does not need to be running (pages fall back and ISR refreshes them).
#   docker build -f apps/web/Dockerfile \
#     --build-arg APP_ORIGIN=https://example.sch.ng --build-arg APP_VERSION=$(git rev-parse --short HEAD) .

ARG NODE_IMAGE=node:24.24.0-bookworm-slim

# ------------------------------------------------------------------------------- build
FROM ${NODE_IMAGE} AS build
ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    NEXT_TELEMETRY_DISABLED=1 \
    TURBO_TELEMETRY_DISABLED=1
RUN corepack enable
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json .npmrc* ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
COPY packages/tsconfig/package.json packages/tsconfig/
COPY packages/eslint-config/package.json packages/eslint-config/
# Optional extra CA for builds behind a TLS-inspecting proxy (see apps/api/Dockerfile).
RUN --mount=type=secret,id=ca,required=false \
    if [ -s /run/secrets/ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/ca; fi \
 && pnpm fetch --frozen-lockfile
COPY . .

# Read by `next build` (website pre-rendering, canonical URLs, school name in the bundle).
ARG APP_ORIGIN=http://localhost
ARG API_INTERNAL_URL=http://api:4000
ARG NEXT_PUBLIC_APP_NAME="As-Safa Academy"
ENV NODE_ENV=production \
    APP_ORIGIN=${APP_ORIGIN} \
    API_INTERNAL_URL=${API_INTERNAL_URL} \
    NEXT_PUBLIC_APP_NAME=${NEXT_PUBLIC_APP_NAME}
# next/font downloads the Google fonts here, so this step needs the network (and the CA, if any).
RUN --mount=type=secret,id=ca,required=false \
    if [ -s /run/secrets/ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/ca; fi \
 && pnpm install --frozen-lockfile --offline --filter @asafa/web... \
 && pnpm --filter @asafa/shared build \
 && pnpm --filter @asafa/web build

# ------------------------------------------------------------------------------- runtime
FROM ${NODE_IMAGE} AS runtime
ARG APP_VERSION=unknown
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    APP_VERSION=${APP_VERSION} \
    HOSTNAME=0.0.0.0 \
    PORT=3000
RUN apt-get update \
 && apt-get install -y --no-install-recommends tini \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
# Standalone output keeps the monorepo layout: the server is apps/web/server.js.
COPY --from=build --chown=root:root /repo/apps/web/.next/standalone ./
COPY --from=build --chown=root:root /repo/apps/web/.next/static ./apps/web/.next/static
# ISR writes regenerated pages under .next; only that folder is writable.
RUN mkdir -p apps/web/.next/cache \
 && chown -R node:node apps/web/.next/cache apps/web/.next/server
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/login').then(r=>process.exit(r.status<500?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "apps/web/server.js"]
