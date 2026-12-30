# Local development stack

For a specific task, go to [persona data and media imports](stack/data.md),
[seeded journey walks](stack/walks.md) or [command recovery](stack/recovery.md).
Check [dataset versions](#cross-media-dump-cache) before comparing observations.

With Bun and Docker installed, run these commands from a fresh checkout:

```sh
bun install --frozen-lockfile
export PATH="$PWD/node_modules/.bin:$PATH"
task dev
```

Frozen dependency installation supplies the pinned Go Task CLI as `node_modules/.bin/task`. A global `go-task`
installation also works. The integrated startup runner supplies this PATH and a migrated compiler database for
mounted Auth composition tests. Its native/browser acceptance clears the compiler URL before the fresh checkout
runs `dev:infra`, so the generated Kernel `.env` remains the native stack's database input.

`dev:infra` starts persistent PostgreSQL and OpenSearch plus disposable Redis, migrates Kernel and a separate `rezics_auth` database,
creates development keys, configures the Web worker, supplies Content's exact source-host list to Kernel's API, and
configures the shared content worker's storage. It can be repeated. Identical generated configuration is not rewritten, so repeating setup
while app servers run does not trigger configuration reloads. An interrupted setup can be repeated too.
`dev` also runs setup, then starts these processes together; Ctrl-C ends the processes it launched and leaves
infrastructure running. A child startup failure ends the other children.
The dev-stack check prefers `go-task` or `task` on `PATH`, then the repository binary under `node_modules/.bin`.
When none of those exist it runs the Taskfile's Bun commands, so check hosts without Go Task still exercise the stack.

Decision: Auth owns the dev-stack journey's Playwright dev dependency at the repository's pinned version;
the test imports `playwright` and `playwright/test` directly from Auth instead of resolving through Web's manifest.

| Service                      | Loopback address       |
| ---------------------------- | ---------------------- |
| Web                          | http://127.0.0.1:3000  |
| Auth pages and public issuer | http://127.0.0.1:4200  |
| Native Auth behind the pages | http://127.0.0.1:3100  |
| Kernel API                   | http://127.0.0.1:4100  |
| Kernel background worker     | No HTTP listener       |
| PostgreSQL                   | 127.0.0.1:54329        |
| Presence Redis               | 127.0.0.1:56379        |
| OpenSearch                   | http://127.0.0.1:59200 |

## Connect REZICS Library locally

Run `REZICS_DEV_LIBRARY=1 task dev` to register `rezics-library`. In another terminal run

```sh
REZICS_AUTH_URL=http://127.0.0.1:4200 REZICS_CATALOG_URL=http://127.0.0.1:4100 bun run --cwd apps/library dev
```

Choose **Device access** in the mock. Registration grants nothing. The actor needs a direct
Global `gate:device_authorization` grant. Resources need `gate:personal_library` and
`library_resource:read` or `library_resource:write`. Team lookup needs `account:read`.
Settings and saves need their actions plus `gate:application_data` and `gate:private_files`
respectively. See [device access](../capabilities/accounts/clients.md#library-device-authorization).

## Development modes

`task dev` starts the direct stack. `task dev:aspire` starts the application processes through
Aspire AppHost. Managed mode also requires Node.js and npm and downloads its pinned Aspire tooling
on first use. Use one mode at a time because they share the same application ports.

The managed dashboard is at `http://127.0.0.1:18891`. Get its sign-in URL with
`task --silent dev:aspire:login`. **Resources** shows Web, Auth pages, Kernel, and Native Auth with
its owned Kernel worker. AppHost can restart these processes individually. Native Auth and the worker
share a resource because the host owns the worker's private IPC binding. PostgreSQL, OpenSearch and Redis
are listed with their existing endpoints. The `dev:infra` task owns those containers and their storage.
The Web health check renders `/en` once at startup and after observed downtime. Recurring probes use
`/_local/health`. Kernel probes use its reserved `/health` lane.
The managed Kernel uses the SQL analysis inventory prepared for its process. Restart the Kernel resource
to prepare and load a fresh inventory after a source change.

Ctrl-C or `task dev:aspire:stop` stops the managed application processes. It leaves database,
index, media, and development identity data in their existing storage. AppHost dashboard runs are
stored under `.temp/local-stack/aspire/managed-runs/` for later inspection through the run selector.
Aspire retains up to ten unpinned runs. Pin a run to keep it beyond that limit.
`task dev:reset` resets development data.

## Local request traces

Use `task dev:telemetry` to run the same stack with a standalone Aspire Dashboard at
`http://127.0.0.1:18888`. Get the private browser sign-in URL with
`task --silent dev:telemetry:login`. The dashboard and its authenticated OTLP/HTTP receiver both
bind to loopback. The local credentials are stored under `.temp/local-stack/aspire/`.

Under **Traces**, select the `rezics-kernel` service. Each request shows its HTTP duration and child
spans for PostgreSQL queries and OpenSearch requests. On `POST /v1/subjects:search`, the
`rezics.search.mode` attribute distinguishes book catalogue reads from mixed Discovery.
**Structured logs** contains one completion record per request with the status, duration,
and trace correlation. Request payloads, SQL text and parameters, headers, and URLs with query
strings are excluded from the exported data.

The managed Dashboard collects the same Kernel traces and request logs. In standalone mode, stopping
the dev processes leaves the Dashboard running for inspection across app restarts.
`task dev:telemetry:stop` stops its container. Aspire resumes telemetry from the named Docker
volume on the next start. A Dashboard already running with the earlier temporary storage settings
requires a telemetry export before its first stop or replacement.

OpenSearch uses the pinned image in `services/kernel/db/search/opensearch/Dockerfile`, including `analysis-icu`.
The `cjk_bigram_v2` analyzer requires ICU normalization and Traditional/Simplified Chinese and kana transforms;
the upstream image alone does not supply them. Inspect the configured node's `/_cat/plugins?format=json`, then run
`bun run --cwd services/kernel check test/search/index-definition.test.ts` for native analyzer regressions.
That isolated check does not establish publication or page acceptance on the development stack.

When reusing retained services, their owning checkout's Kernel configuration selects the actual node. Preserve its
OpenSearch volume and native generations; an unrelated test node with ICU does not establish readiness there.
Workers whose setup refuses local container startup hand the exact error to the stack owner for recovery.

Open Web and choose Sign in. Auth offers password sign-in, passkeys and sign-up. Sign-up works without an email
provider or Cloudflare account. The development widget completes locally; it and its verifier exist only in the
explicit local host. Use `127.0.0.1` throughout, including callbacks. Cookies are host-bound. The API token audience
remains `https://api.rezics.test`; it is an identifier, not an external network dependency. Dependency installation,
the first Docker image download and dataset downloads still need network access.

When `WEBSITE_CONFIGURATION_FILE` selects a deployment's public registration artifact, local Auth registration,
generated Web bindings and Web launch use its exact scopes. Setup never rewrites that artifact. Without it, scopes
come from the mounted Kernel action catalogue. Relative artifact paths resolve from the repository root before Web
starts in its workspace. After changing registration scopes, sign in again for new consent;
changing origins or restarting the stack does not renew existing session authority.

## Keys and reset

Generated Auth signing, website, importer, and staging keys and the persona password live under
`.temp/local-stack/` with private file permissions. Kernel `.env` retains separate session, receipt, write-rate, route and rating
keys across restarts, and supplies the local Auth issuer, audience and JWKS URL to both API and worker. Native Auth and the worker share Kernel's purpose-separated reference seal ring.
For durable Realm membership, the owned Kernel worker reads current initiator consent through its inherited
Auth channel. Native Auth resolves the exact account and client through its current-consent reader at each
publication attempt. A missing or unavailable consent still refuses the person-attributed step.

`apps/web/.dev.vars` contains the local website client key and loopback bindings. All generated files are ignored.
Generated bindings use literal dotenv quoting so the website JWK remains valid JSON.
Local setup also supplies a 10-second pool connection allowance for parallel cold startup on busy hosts, preserving
explicit overrides. Native request deadlines and authorization remain unchanged.
An authorized persona password rotation may retain its original registration input as `bootstrapPassword` in the
private key file; sign-in uses the current password. Database reset drops that obsolete bootstrap input before
registering the current password on the fresh database.
Local setup owns `apps/web/.dev.vars`; keep deployment secrets in deployment configuration. Production entrypoints
never import the development host or create these grants.

The consolidated Kernel and Auth baselines require empty databases. If your local stack still has
the earlier migration history, preserve any development data you need and stop `task dev` before
rebuilding the disposable stack. For a fresh installation, start `task dev` directly.

To rebuild an existing disposable stack, run

```sh
task dev:reset
```

This explicitly deletes the configured local PostgreSQL container and volume, including both development databases,
then migrates fresh databases. It also replaces the disposable Presence Redis container. When the fixed local media root is selected, it also removes only
`.temp/local-stack/content-media`; it never deletes an R2 bucket or other files under `.temp/local-stack`. It keeps
generated keys and the OpenSearch volume, and allocates a fresh local search
namespace so generations in the deleted database cannot collide with retained indices. Ordinary setup preserves that
namespace. It retires the active local importer journals under
`.temp/local-stack/seed-archives/`, preserving their contents while the next seed starts without old native UUIDs. Re-run `task dev`; the persona and
public-read openings are rebuilt. This command is destructive: use it only for your own development stack, never a
shared database. It never prunes Docker. Normal `dev:infra` never resets data automatically.

[Presence](../../services/kernel/src/presence/redis.md) runs in memory with a 64 MiB Redis data limit.
`KERNEL_PRESENCE_REDIS_CONTAINER` and `KERNEL_PRESENCE_REDIS_PORT` select the container and loopback port.
Setup writes `KERNEL_PRESENCE_REDIS_URL` to the Kernel environment and preserves the endpoint on repeat setup.
Run `bun run --cwd services/kernel presence:redis down` to remove only this development Redis.
Rerun `task dev:infra` to restore it. Signed-in activity reappears as clients renew.

Individual commands are `dev:web`, `dev:auth` (pages), `dev:auth:host`, `dev:kernel` and `dev:worker`. Complete sign-in
needs the full stack. PostgreSQL and search ports can be changed with `KERNEL_DATABASE_PORT` and `KERNEL_SEARCH_PORT`;
container and volume names can be isolated with `KERNEL_DATABASE_CONTAINER`, `KERNEL_DATABASE_VOLUME`,
`KERNEL_SEARCH_CONTAINER` and `KERNEL_SEARCH_VOLUME`. App and issuer ports above are fixed for local callbacks.

## Cross-media dump cache

`seed:dev` fetches the pinned Bangumi Archive release and a VNDB dump, verifies them, extracts source tables and seeds
Kernel over loopback HTTP. Later runs reuse the dump cache; state and the import report stay under
`.temp/cross-media-seed/`. Set `REZICS_DATASETS_DUMP_CACHE` when the [default dump path](../../scripts/datasets/dump-pins.ts)
is unavailable. Bangumi is pinned by URL and SHA-256.

Decision: `seed:dev` uses the exact November 4 VNDB snapshot, ignoring other manifest-selected dumps and never
substituting a rotated archive. General VNDB acquisition retains its rotating-dump behavior.

The development pin is `vndb-db-2026-11-04.tar.zst` from https://dl.vndb.org/dump/, SHA-256
`fadbe611c4d6475ef63a0c1861512bc9ff64d21c6c9804a988522c7c65f6fa85`, with archive `TIMESTAMP`
`2026-11-04 08:00:24+00`. Both cached and downloaded archive bytes must match the pin. Extraction checks tar
integrity, required tables and `.header` files, and the exact timestamp before recording `vndb/manifest.json`.
Missing or changed pinned bytes stop the seed; it does not continue with Bangumi alone. Restore the exact archive
in the dump cache when the provider rotates it away. Changing the pin is an explicit source-generation change.
VNDB's dump metadata licence remains independent of image rights. The wrapper's returned and persisted
`developmentShowcase.sourceSnapshots` carries the verified archive URL, filename, SHA-256 and metadata licences for
both providers, plus VNDB's verified TIMESTAMP, even when later publication is incomplete.

The general `fetchVndbDump` helper, when called without a pin, first tries the inventoried URL and resolves a rotated
404/410 through the provider's dump index. It verifies structure and records the resolved filename and SHA-256 for
machine-local reuse. This mode does not establish the development seed's pinned acceptance generation.

The seed's `REZICS_DEV_PERSONA_*`, `AUTH_ORIGIN` and `KERNEL_ORIGIN` environment seam also works with a manually
configured local account. Optional `REZICS_DEV_BANGUMI_GAME_ENVIRONMENT_BINDINGS` names the reviewed Game
platform/engine JSON used by `--bangumi-game-environment-bindings`; missing input omits those proposals only.
Seed origins accept HTTPS or loopback HTTP (`localhost`, `127.0.0.1`, `[::1]`).
