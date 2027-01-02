# Kernel

Kernel serves the main REZICS product API and runs its background work. Its modules share PostgreSQL,
request authorization, command receipts and a durable work runtime. Start with the API and database to inspect
the service. Add a worker for queued operations, Auth for sign-in, Redis for live activity and OpenSearch for indexed discovery.

[Product model](../../docs/products/model.md) · [Module dependencies](#product-modules) · [Operating guides](#commands) · [Configuration](#environment)
· [Growth checks](#growth-checks) · [Cost by operation](#cost)

Before choosing an algorithm, [follow one operation](../../docs/areas/performance/operations.md)
from caller to recovery. For a capacity claim compare the [same workload and deployment](../../docs/areas/performance.md#acceptance).

## Run the kernel

On a development checkout with Bun and Docker, run these commands from the repository root.
Use a clean shell so an exported database URL or key ring cannot override the generated settings.

```sh
bun install --frozen-lockfile
cd services/kernel
bun run db up
bun run presence:redis up
bun run dev
```

`db up` starts local PostgreSQL on loopback port 54329, migrates it and writes `services/kernel/.env`.
`presence:redis up` supplies the disposable [Presence store](src/presence/redis.md) on loopback port 56379.
Keep the generated route, session, receipt, write-rate and rating keys stable. Store operator-supplied
development credentials in the primary checkout's `.temp/.vault/`. Never commit either set.

`dev` watches the HTTP server. Use `bun run start` for one launch without watching.
In another terminal, check the default address.

```sh
curl --fail --silent --show-error http://127.0.0.1:4100/health
```

A healthy reply is `{"status":"ok"}`. The [probe](src/http/app.ts) checks a reserved HTTP lane and one
database query. It cannot establish worker, Auth, Search or provider readiness. A fresh database has
no signed-in user or local showcase. Product routes still enforce [exposure and grants](src/access/gates/README.md).

For queued work, run `bun run --cwd services/kernel worker` from the root in a separate terminal.
Wait for `Worker ready`. Stop the processes with Ctrl-C and run `bun run db down` in this workspace
to stop PostgreSQL without deleting data. Use `bun run presence:redis down` to discard local activity.
For seeded journeys, local credentials, Auth callbacks,
media and Web together, use the [local stack](../../docs/development/local-stack.md).
If the checkout cannot start local containers, use the [managed development options](../../docs/development/local-stack.md#development-modes).
The direct and integrated stacks can share ports and volumes.

## Product modules

[The HTTP host](src/server-host.ts) opens the pools, loads the active definition release, prepares Content
and Presentation, and connects an enqueue client. [Kernel composition](src/http/kernel.ts) mounts the product
operations with their declared exposure, actions and rate limits. The [worker](src/worker.ts) installs the
[work modules](src/composition/work-modules.ts) in dependency order and runs the queues and relays.

| Task                                     | Start here                                                                                         | What crosses the module boundary                                                                                                                                                                     |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Look up an indexed work or change a fact | [Semantic](src/semantic/README.md)                                                                 | Subject identity, types, statements and relations. [Content](src/content/README.md) supplies source documents and editions when present.                                                             |
| Find candidates or measure relevance     | [Search](src/search/README.md)                                                                     | Index generations and projection checkpoints. The product owner still resolves current disclosure, summaries and freshness.                                                                          |
| Read a collection, rating or publication | [Library](src/library/README.md), [Rating](src/rating/README.md), [Content](src/content/README.md) | These modules add member state, aggregate evidence or a selected publication to the indexed identity. They do not create an independent catalogue.                                                   |
| Read a Benchmark or submit evidence      | [Benchmarks](../../docs/capabilities/benchmarks.md)                                                             | [Reports](src/content/benchmark-reports/reads.ts) and task versions share [Subject checks](src/content/benchmark-shared/disclosure.ts). [Paid execution](#benchmark-providers) is optional.          |
| Admit a reader or grant a right          | [Access](src/access/README.md), [Community](src/community/README.md)                               | Auth supplies identity. Access checks current account state, client scope and resource permissions, including Realm roles.                                                                           |
| Change state or deliver work             | [Commands](src/command/README.md), [Events](src/events/README.md), [Work](src/work/README.md)      | The native transaction binds changes, receipt and outbox. Relays and durable steps update projections under their own bounds. [History](src/history/README.md) owns shared retirement.               |

For example, a public Book page may show indexed dates, relationships and visible ratings without
an available edition. Follow those facts through Semantic and Rating. To explain why a chapter
cannot open, follow the [publication decision](docs/content.md#fixed-publications) separately.
For a missing search hit, check [index readiness](docs/search.md#rebuilding-the-search-index)
before changing either record.

## Commands

Run workspace commands from `services/kernel` or use `bun run --cwd services/kernel <script>`
from the repository root.

| Task                                                | Command or guide                                                                                                                              |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Start, stop or inspect the development database     | [Database](docs/database.md#development-database) · `bun run db up`, `bun run db down`                                                        |
| Change a migration or refresh dumps                 | [Database changes](docs/database.md#database-changes) · `bun run derived schema` · [Writing Kernel SQL](scripts/README.md#writing-kernel-sql) |
| Enable discovery or diagnose a rebuild              | [Search](docs/search.md) · `bun run search up`, `bun run search rebuild`, `bun run search book-ready`                                         |
| Change a route, schema, body limit or cursor        | [HTTP contract](docs/http.md) · [Generate the client](docs/client.md)                                                                         |
| Tune concurrency or diagnose overload               | [HTTP budgets](docs/listeners.md) · [Worker configuration](docs/worker.md)                                                                    |
| Configure Auth, bootstrap governance or rotate keys | [Account access](docs/access.md) · [Write limits and receipts](docs/commands.md)                                                              |
| Enable media, reports or imports                    | [Content work](docs/content.md)                                                                                                               |
| Package the service                                 | [Offline SQL analyses](docs/database.md#deployment) · [Release](../../tools/release/README.md)                                                |

## Benchmark providers

Leave `KERNEL_BENCHMARK_SPONSOR` unset to work with
references, reports and manual contributions without model calls. Paid runs, matches and AI judging
require `KERNEL_BENCHMARK_SPONSOR=operator`, an allowlist in `KERNEL_BENCHMARK_ACCOUNTS`,
a registered release in `KERNEL_BENCHMARK_PROVIDERS` and a gateway key. The API checks availability
when listing or queuing models. Only the worker calls the gateway. Both use the same operator settings.

[Configure a provider](docs/benchmark-providers.md) for release mapping, credentials, per-call costs,
daily spending limits, private usage and evidence-based recovery.

## Durable work

The API can persist queued work before a worker is running. Split Main requires
[active recovery](../platform/README.md#storage-and-recovery-prerequisites) for fresh preparations.
[Worker operations](docs/worker.md) cover
registration, pool size, shutdown, rolling deployments and retention. [Membership workflows](docs/worker.md#membership-workflows)
use sealed approvals and the installed Realm adapter. [Shared-history erasure](docs/worker.md#shared-history-erasure) records which
artifacts can be retired and which owners still need coverage.

### Bounded job steps

| Limit                                    | Maximum                                                                           |
| ---------------------------------------- | --------------------------------------------------------------------------------- |
| Raw rows per page                        | 100 rows                                                                          |
| Pages per durable workflow segment       | 100 pages                                                                         |
| Native command deadline                  | 5000 ms; a shorter caller deadline wins                                           |
| Continuation (keyset cursor or frontier) | 8 scalars and 2048 UTF-8 JSON bytes, including full unique tie keys; never OFFSET |
| Workflow arguments and results           | 4096 UTF-8 JSON bytes each, independent of population and input size              |

These shared limits bound each page, segment and continuation. A more restrictive workflow can lower them.
Raising a limit requires a performance decision. The deadline bounds waiting. Each step still needs a growth
check on rows, blocks and statements. Total job work scales with its finite input.

## Check

Use the [verification rules](../../docs/development/verification.md) to choose evidence.
For a selected file, use `bun run check test/http/body-limit.test.ts`. Omit the path for the full
workspace check. [Kernel checks](docs/checks.md) explain file selection, fixtures, diagnostics,
timings and resource limits.

From the repository root, run `bun run --cwd services/kernel typecheck` through the [compiler placement contract](../../docs/development/compiler-check-placement.md).
The command runs TypeScript plus construct on an approved check host against one migrated compiler database.
An explicit `DATABASE_URL` requires an already admitted physical run. Unavailable placement fails closed.
TypeScript diagnostics and exit status are preserved.

For changed HTTP contracts, run `bun run typecheck --generate-only --emit-client --emit-openapi`.
Run it in `services/kernel`. This [generation pass](docs/client.md) publishes the SDK, OpenAPI and action manifest together.
Full workspace compiler evidence requires the ordinary `typecheck` command.

## Growth checks

See the [Kernel performance contract](performance-contract.md#growth-checks) for the shared harness.

### Native growth capture memory

The [Kernel performance contract](performance-contract.md#native-growth-capture-memory) owns these limits.

See [growth measurement](docs/checks.md#growth-measurement) for seed identifiers, SQL control
classification and aggregation across repetitions. The [operation table](#cost) links each bound
to its derivation and evidence.

## Environment

### Required for the HTTP server

- `DATABASE_URL` selects the migrated PostgreSQL database. `KERNEL_HOSTNAME` and `KERNEL_PORT`
  default to `127.0.0.1` and `4100`.
- `KERNEL_ROUTE_KEY` is the canonical unpadded base64url encoding of exactly 32 bytes.
- `KERNEL_SESSION_KEYS` contains comma-separated `kid:base64url` entries, current first. Use
  distinct decimal IDs from 0 through 255 and at least 32 bytes per key. For a ring shared with
  membership workflows keep at most four versions and 8,192 UTF-8 bytes.
- `KERNEL_RECEIPT_KEYS` is a [separate permanent ring](docs/commands.md#receipt-storage-configuration).
  Share it across every replica, worker and direct command caller. Keep each version until all its
  receipts have been re-keyed. Never reuse sealing keys.

### Live activity

Set `KERNEL_PRESENCE_REDIS_URL` to the private `redis://` or `rediss://` endpoint shared by the HTTP
listeners. Omit it to run without [Presence storage](src/presence/redis.md). The health endpoint reports
the availability of the core API independently of Redis. [Hosted setup](../../tools/release/README.md#presence)

### Writes, identity and workers

- Leave split Main disabled outside [isolated qualification](../../tools/release/README.md#adding-main).
  Configure `MAIN_AUTHORITY_URL`, `MAIN_AUTHORITY_SECRET` and `MAIN_AUTHORITY_REVISION` together.
- [Writes](docs/commands.md) require `KERNEL_WRITE_RATE_SECRET` for rate charging.
  `KERNEL_WRITE_RATE_OVERRIDES` selects budgets. Configure `KERNEL_RATE_TRUSTED_PROXY_PEERS`
  and `KERNEL_RATE_CLIENT_IP_HEADER` only for a trusted proxy.
- [Bearer verification](docs/access.md) uses `AUTH_ISSUER`, `AUTH_AUDIENCE` and `AUTH_JWKS_URL`.
  Anonymous reads can start without them. The default worker requires all three at registration.
  `REZICS_LOCAL_STACK_NATIVE_ORIGIN` is a local Auth transport override.
- Optional [Telegram identities and contribution claims](../bot/README.md#allow-claims-across-groups)
  use the same complete provider settings and stable private reference key on every API replica.
  The projection worker needs no Telegram credentials. Leave the group unset to disable new links
  and enrollments. Existing owners can still unlink and manage their claimed posts.
- The [worker](docs/worker.md) uses the shared database, route key, receipt ring, session ring
  and `KERNEL_RATING_COUNTER_SECRET`. Membership accepts a dedicated
  `KERNEL_WORKFLOW_REFERENCE_KEYS` ring when its session ring is absent. Search composition still
  uses session keys. Set `KERNEL_AUTH_CONSENT_URL` with `CF_ACCESS_CLIENT_ID` and
  `CF_ACCESS_CLIENT_SECRET` for [current consent](docs/access.md#current-consent).
- `KERNEL_EXECUTOR_ID` overrides the `NOMAD_JOB_NAME` and `NOMAD_ALLOC_INDEX` pair.
  `KERNEL_WORKER_MODE` selects active or drain-only work. Size the pool with `KERNEL_WORKER_POOL_SIZE`,
  `KERNEL_WORKER_RELATION_SESSIONS` and `KERNEL_WORKER_SUBJECT_PLACEMENT`.
  The standalone worker can publish [private relay health](docs/worker.md#relay-health) to `REZICS_WORKER_STATUS_FILE`.
  `KERNEL_WORKFLOW_RETENTION_DAYS` sets the workflow lifetime after completion.
  `KERNEL_WRITE_RATE_EXPIRY_PARTITION` and `KERNEL_WRITE_RATE_EXPIRY_NODE` admit one local cleanup schedule.

### HTTP capacity and placement

[Choose limits](docs/listeners.md) for the whole listener group. Start with `KERNEL_HTTP_WORKERS`,
`KERNEL_HTTP_POOL_SIZE`, `KERNEL_POOL_ACQUIRE_TIMEOUT_MS`, `KERNEL_HTTP_PERMITS`,
`KERNEL_HTTP_HEALTH_PERMITS`, `KERNEL_HTTP_BEARER_PERMITS` and `KERNEL_NORMAL_QUEUE_LIMIT`.
`KERNEL_HTTP_POOL_POLICY` and `KERNEL_HTTP_SEARCH_PERMITS` can isolate contention.
The experimental `KERNEL_HTTP_PLACEMENT` of `subjects` accepts `KERNEL_HTTP_SUBJECT_WRITERS`
and `KERNEL_HTTP_SUBJECT_QUEUES`.

### Optional product settings

- [Search](docs/search.md) uses `OPENSEARCH_URL`, `KERNEL_SEARCH_PREFIX`,
  `KERNEL_SEARCH_PRIMARY_SHARDS` and `KERNEL_SEARCH_CATALOGUE_PROPERTIES`.
  `REZICS_BOOK_RANK_REQUEST_KEY`, `REZICS_BOOK_RANK_RECEIPT_KEY` and
  `REZICS_BOOK_RANK_LIFETIME_DOMAIN` configure the Book rank receiver.
  [Publication state](src/semantic/book-lifecycle.ts) reads `KERNEL_BOOK_PUBLICATION_SCHEME`.
- [Content](docs/content.md) reads `CONTENT_TURNSTILE_SECRET` and `CONTENT_TURNSTILE_HOSTNAME`
  for anonymous reports and
  `CONTENT_SOURCE_HOSTS` for imports. Use `CONTENT_R2_ENDPOINT`, `CONTENT_R2_BUCKET`,
  `CONTENT_R2_ACCESS_KEY_ID` and `CONTENT_R2_SECRET_ACCESS_KEY` together or the development-only
  `CONTENT_LOCAL_MEDIA_ROOT`. The optional classifier reads `CONTENT_MODERATION_CLASSIFIER_URL`,
  `CONTENT_MODERATION_CLASSIFIER_TOKEN` and `CONTENT_MODERATION_CLASSIFIER_MODEL`.
- [Benchmark providers](#benchmark-providers) require explicit spending authority.
- [Commerce](docs/integrations.md#commerce) uses `STRIPE_SECRET_KEY`, `STRIPE_MANAGED_PAYMENTS`,
  `CHECKOUT_SUCCESS_URL`, `CHECKOUT_CANCEL_URL`, `STRIPE_WEBHOOK_SECRETS` and optionally
  `STRIPE_API_HOST`. See also `STRIPE_ACCOUNT_NAMESPACE`, `STRIPE_LIVEMODE`,
  `COMMERCE_SALE_CURRENCIES` and `COMMERCE_SETTLEMENT_CURRENCIES`.
- [Economy](docs/integrations.md#economy) reads `KERNEL_ECONOMY_BOOK_ID` and `KERNEL_ECONOMY_NODE`.
  Market configuration adds `KERNEL_ECONOMY_MARKET_ITEM_HOME_ID`,
  `KERNEL_ECONOMY_MARKET_FEE_ACCOUNT_ID`, `KERNEL_ECONOMY_MARKET_FEE_BPS` and
  `KERNEL_ECONOMY_MARKET_POLICY_VERSION`. `KERNEL_FIRST_POST_TRIAL` selects an explicit trial.
- [Other integrations](docs/integrations.md) include `KERNEL_GEO_SERVICE_URL` and
  `KERNEL_GEO_SERVICE_TOKEN` for geographic projections, `FOOTPRINT_STEAM_API_KEY` for Steam,
  and `REZICS_TEMPLATES` and `REZICS_TEMPLATE_KINDS` for the template library.

### Maintenance and development settings

[Identity Source maintenance](src/semantic/identity-source-maintenance-config.ts) takes **prefixed**
ceilings. For example, `KERNEL_IDENTITY_SOURCE_MAINTENANCE_NATIVE_ROWS` sets the row allowance.
Append one of these suffixes to `KERNEL_IDENTITY_SOURCE_MAINTENANCE_`.

- Native limits use `NATIVE_ROWS`, `NATIVE_POINTS`, `NATIVE_STATEMENTS`, `NATIVE_BYTES` and
  `NATIVE_ENGINE_REQUESTS`.
- Library limits use `LIBRARY_CANDIDATE_KEYS`, `LIBRARY_IDENTITY_METADATA_ROWS`,
  `LIBRARY_NATIVE_ROWS`, `LIBRARY_NATIVE_POINTS`, `LIBRARY_WITNESS_KEYS`, `LIBRARY_STATEMENTS`,
  `LIBRARY_BYTES` and `LIBRARY_EMPTY_SEEKS`.

[Development integrations](docs/integrations.md#development-and-test-hosts) use `NODE_ENV`.
Keep these settings with their intended hosts and fixtures.

- Auctions use `KERNEL_ECONOMY_AUCTION_MODE`, `KERNEL_ECONOMY_AUCTION_ASSET_IDS`,
  `KERNEL_ECONOMY_AUCTION_FEE_BPS` and `KERNEL_ECONOMY_AUCTION_POLICY_VERSION`.
- Predictions use `KERNEL_ECONOMY_PREDICTION_MODE`, `KERNEL_ECONOMY_PREDICTION_ASSET_ID`
  and `KERNEL_ECONOMY_PREDICTION_SOURCE_ID`. Test funding uses `KERNEL_ECONOMY_TEST_FUNDING_MODE`,
  `KERNEL_ECONOMY_TEST_FUNDING_ASSET_ID` and `KERNEL_ECONOMY_TEST_FUNDING_NAMESPACE`.
- Fixtures can set `KERNEL_TEST_ASSET_SHOP`, `KERNEL_TEST_LIBRARY_WORKSPACE_NODE`,
  `CONTENT_TEST_COLLECTION_PARTITIONS` and `REZICS_WORKER_READY_FILE`.
- [Local telemetry](src/telemetry.ts) reads `REZICS_KERNEL_TELEMETRY`, `OTEL_EXPORTER_OTLP_ENDPOINT`,
  `REZICS_ASPIRE_OTLP_KEY` and `OTEL_EXPORTER_OTLP_HEADERS`. Discovery diagnostics use
  `REZICS_MIXED_HOME_TIMING`. Import tracing reads `REZICS_WALK_IMPORT_CATALOGUE`,
  `REZICS_WALK_STACK_SLOT` and `REZICS_WALK_TRACE_LINKS`.

## Cost

At fixed input and output, each operation should touch one anchor and a bounded number of
neighbors. Open the operation for the indexes, statement counts, exceptions and scaling assumptions.
The [performance contract](performance-contract.md) defines what the measurements establish.
Module Cost tables cite tests using the [growth citation format](test/support/growth-cost-table.ts).

| Operation                                                                                | Touches                              | Bound                                        | Growth check                                                                                                                             |
| ---------------------------------------------------------------------------------------- | ------------------------------------ | -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| [HTTP ingress](docs/costs.md#http-ingress)                                               | Wire bytes and decoded JSON          | Linear in the wire cap                       | `test/http/body-limit.test.ts`: “body reservations refuse overflow before reading and never exceed the ingress budget”                   |
| [Worker concurrency](docs/costs.md#worker-concurrency)                                   | Nine worker queues                   | Constant per worker, 37 configured slots     | `test/work-queues.test.ts`: “every work queue except workflows bounds its per-process concurrency”                                       |
| [Workflow retention](docs/costs.md#workflow-retention)                                   | Eligible terminals and owned records | Logarithmic seek, linear in selected payload | `test/work/growth-retention.test.ts`: “a full retention batch stays bounded as selected-application eligible backlog grows”              |
| [New command](docs/command-costs.md#new-command)                                         | Receipt, fence, basis and events     | Linear in events, logarithmic index probes   | `test/growth-command.test.ts`: “New command stays within its bound as N grows”                                                           |
| [No-effect command](docs/command-costs.md#no-effect-command)                             | Partition and optional receipt       | Constant rows, logarithmic probes            | `test/growth-command-wait.test.ts`: “No-effect command stays within its bound as receipt and partition history grows”                    |
| [Write wait probe](docs/command-costs.md#write-wait-probe)                               | Partition state                      | Constant per probe, linear in deadline       | `test/growth-command-wait.test.ts`: “Write wait probe stays within its bound as partition and receipt history grows”                     |
| [Idempotent replay](docs/command-costs.md#idempotent-replay)                             | Current authorization and receipt    | Constant rows, logarithmic seek              | `test/growth-command.test.ts`: “Idempotent replay stays within its bound as N grows”                                                     |
| [Denied replay](docs/command-costs.md#denied-replay)                                     | Authorization, at most one receipt   | Constant rows, no writes                     | `test/growth-command.test.ts`: “Denied replay stays within its bound as N grows”                                                         |
| [One contention retry](docs/command-costs.md#one-contention-retry)                       | Two attempts in this fixture         | Linear in attempts and events                | `test/growth-command.test.ts`: “One contention retry stays within its bound as N grows”                                                  |
| [Same-partition concurrency](docs/command-costs.md#same-partition-concurrency)           | FIFO gate per pool and partition     | Linear in admitted commands                  | `test/growth-command.test.ts`: “Concurrent commands in one partition stay within their bound as concurrency grows”                       |
| [Partition state](docs/command-costs.md#partition-state)                                 | One partition key                    | Constant rows, logarithmic seek              | `test/growth-command.test.ts`: “Partition state stays within its bound as N grows”                                                       |
| [Batch checkpoints](docs/event-costs.md#batch-checkpoints)                               | Checkpoint, partition and log        | Constant control rows, logarithmic seeks     | `test/growth-events.test.ts`: “Batch checkpoints stays within its bound as C grows”                                                      |
| [Batch log](docs/event-costs.md#batch-log)                                               | Up to 64 envelopes                   | Linear in returned rows plus index probes    | `test/growth-events.test.ts`: “Batch log stays within its bound as H grows”                                                              |
| [Empty relay and resumable prefix](docs/event-costs.md#empty-relay-and-resumable-prefix) | Verified prefix and checkpoint       | Constant control work, up to 64,000 events   | `test/growth-relay-continuation.test.ts`: “empty relay and failed apply stay bounded and resume only through the validated prefix”       |
| [Relay discovery](docs/event-costs.md#relay-discovery)                                   | Changed and pending homes            | Logarithmic probes or 4,096-home recovery    | `test/events/growth-consumer-lag.test.ts`: “settled relay discovery reads no partition rows as historical head locators grow”            |
| [Effect enqueue](docs/event-costs.md#effect-enqueue)                                     | Matching registrations and jobs      | Linear matching plus sorted dispatch         | `test/growth-effects.test.ts`: “Effect enqueue stays within its bound as N grows”                                                        |
| [Effect persistence](docs/event-costs.md#effect-persistence)                             | One effect and its step records      | Constant rows per probe, logarithmic blocks  | `test/growth-effects.test.ts`: “Effect persistence stays within its bound as N grows”                                                    |
| [Admission](docs/costs.md#admission)                                                     | Native, bearer and health lanes      | Constant at fixed limits                     | `test/growth-request.test.ts`: “Admission stays within its bound as N grows”                                                             |
| [Request access dispatch](docs/costs.md#request-access-dispatch)                         | Mounted routes and Access callbacks  | Constant lookups plus Access callbacks       | `test/growth-request.test.ts`: “Request access dispatch stays within its bound as N grows”                                               |
| [Command actor admission](docs/costs.md#command-actor-admission)                         | Current acting account               | One additional logarithmic seek per attempt  | `test/access/growth-command-admission.test.ts`: “${mode} command admission adds one account seek per attempt at all three growth scales” |
| [Session header](docs/costs.md#session-header)                                           | Up to 32 HTTP components             | Linear in components                         | `test/growth-request.test.ts`: “Session header stays within its bound as j grows”                                                        |
| [Cursors and seal](docs/costs.md#cursors-and-seal)                                       | Token bytes and binding              | Linear in bytes plus parameter sorting       | `test/growth-request.test.ts`: `Cursors and seal stays within its bound as N grows`                                                      |
| [Opaque list cursors](docs/costs.md#opaque-list-cursors)                                 | Bound route, query and position      | Constant at fixed profile limits             | `test/tokens/list-cursor.test.ts`: `oversized inputs are refused`                                                                        |
| [Work-client status and step reads](docs/costs.md#work-client-status-and-step-reads)     | Status and a fixed step page         | Constant rows, logarithmic blocks            | `test/work/growth-work-client.test.ts`: “Work client status and step reads stay within their bound as workflow history grows”            |

For more detail, see [page continuation](docs/command-costs.md#partition-subject-keyset-continuation),
[aborted commands](docs/command-costs.md#replay-authorization-and-aborted-commands),
[effect expansion](docs/event-costs.md#effect-registration-expansion)
and [governance grants](docs/access.md#first-governance-grant).
