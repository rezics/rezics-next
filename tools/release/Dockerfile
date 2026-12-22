# syntax=docker/dockerfile:1
# Build from the repository root. The adjacent ignore file allowlists the runtime sources.
FROM oven/bun:1.5.0 AS workspace
WORKDIR /srv/rezics
COPY --chown=bun:bun . .

FROM workspace AS vault-web
RUN bun install --frozen-lockfile --ignore-scripts --production --filter @rezics/vault-app
ENV NODE_ENV=production
USER bun
CMD ["bun", "apps/vault/host/server.ts"]

FROM workspace AS native
# The native loader resolves SQL at startup. Keep the shipped engine, migration CLI and SQL files.
RUN bun install --frozen-lockfile --ignore-scripts --filter @rezics/auth --filter @rezics/kernel
ENV NODE_ENV=production
USER bun

FROM native AS account-api
CMD ["bun", "services/auth/scripts/production.ts"]

FROM native AS platform
WORKDIR /srv/rezics/services/kernel
CMD ["bun", "src/vault-access.ts"]

FROM native AS main-api
WORKDIR /srv/rezics/services/kernel
ENV KERNEL_HOSTNAME=0.0.0.0 KERNEL_PORT=8080
CMD ["bun", "src/server.ts"]

FROM native AS main-worker
WORKDIR /srv/rezics/services/kernel
CMD ["bun", "src/worker.ts"]
