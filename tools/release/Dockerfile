# syntax=docker/dockerfile:1
# Build from the repository root. The adjacent ignore file allowlists the runtime sources.
FROM oven/bun:1.5.0 AS workspace
WORKDIR /srv/rezics
COPY --chown=bun:bun . .

FROM workspace AS native
# The native loader resolves SQL at startup. Keep the shipped engine, migration CLI and SQL files.
RUN bun install --frozen-lockfile --ignore-scripts --filter @rezics/auth --filter @rezics/kernel
ENV NODE_ENV=production REYLO_CONFIG=/srv/rezics/tools/release/analysis/.reylo.yaml
USER bun

# Exercise the copied context as the runtime user. Import the delayed HTTP and Vault modules
# directly so their SQL loads without starting a listener, worker or migration.
RUN --network=none <<'SH'
set -eu
export BUN_RUNTIME_TRANSPILER_CACHE_PATH=0
test -s "$REYLO_CONFIG"
bun --no-install tools/release/native-installation.ts
bun --no-install services/auth/scripts/production.ts bindings >/dev/null
# Account registers Reylo from its own entry before loading Kernel dependencies.
bun --no-install -e '
  const { loadAccountModules } = await import("./services/auth/scripts/production.ts");
  const { auth, ...bindings } = await loadAccountModules();
  if (![auth.createAuthHost, ...Object.values(bindings)].every(value => typeof value === "function"))
    throw Error("Missing Account runtime factory");
  const time = await import("./services/kernel/src/access/permission-time.sql");
  if (typeof time.default.run !== "function") throw Error("Expected the Account Reylo SQL loader");
'
cd services/kernel
bun --no-install node_modules/.bin/dbmate --version
bun --no-install node_modules/.bin/dbos --version
bun --no-install -e '
  await import("../auth/scripts/migrations.ts");
  await import("./scripts/migrations.ts");
  await import("./scripts/search.ts");
  await import("../auth/src/index.ts");
  await import("./src/vault-access.ts");
  // Without the preload Bun returns a path string for SQL imports.
  const grant = await import("./src/access/gates/explicit-account-grant.sql");
  if (typeof grant.default.run !== "function") throw Error("Expected the native Reylo SQL loader");
  await import("./src/access/gates/vault-admission.ts");
  await import("./src/server.ts");
  await import("./src/http/kernel.ts");
  await import("./src/worker.ts");
  // Main loads these bindings after filling its pools, even without OpenSearch.
  (await import("./src/composition/search-native.ts")).composeSearchNativePorts();
'
SH

FROM native AS account-api
CMD ["bun", "services/auth/scripts/production.ts"]

FROM native AS platform
WORKDIR /srv/rezics/services/kernel
CMD ["bun", "src/vault-access.ts"]

FROM native AS main-api
ENV KERNEL_REQUIRE_MAIN_AUTHORITY=true
WORKDIR /srv/rezics/services/kernel
ENV KERNEL_HOSTNAME=0.0.0.0 KERNEL_PORT=8080
CMD ["bun", "src/server.ts"]

FROM native AS main-worker
ENV KERNEL_REQUIRE_MAIN_AUTHORITY=true
WORKDIR /srv/rezics/services/kernel
CMD ["bun", "src/worker.ts"]
