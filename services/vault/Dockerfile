FROM oven/bun:1.5.0
WORKDIR /srv/rezics
# Dockerfile.dockerignore allows only workspace manifests, dependency patches and the service sources.
COPY . .
RUN bun install --frozen-lockfile --production --ignore-scripts --filter @rezics/vault-server \
 && install -d -o bun -g bun -m 700 /var/lib/rezics/journal
USER bun
ENV NODE_ENV=production PORT=8080 VAULT_JOURNAL=/var/lib/rezics/journal
EXPOSE 8080
CMD ["bun", "services/vault/src/server.ts"]
