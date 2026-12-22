# Build from the repository root after the Vault Web build.
FROM oven/bun:1.5.0
WORKDIR /srv/rezics
COPY . .
RUN bun install --frozen-lockfile --ignore-scripts --production --filter @rezics/vault-app
ENV NODE_ENV=production
USER bun
CMD ["bun", "apps/vault/host/server.ts"]
