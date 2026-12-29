# Configure Search and rebuild indexes

OpenSearch is optional for API startup. A working index needs a configured worker, a generation and evidence
that the indexed population is current. [Search](../src/search/README.md) owns the native readers and
projections.

[Kernel](../README.md) · Paths and workspace commands start in `services/kernel` unless stated otherwise.

## Development search node

Run `bun run search up` to start the local OpenSearch node on loopback port 59200 and write
`OPENSEARCH_URL` to `.env`. Run this after `bun run db up` and before starting the API or worker.
Restart existing processes to load changed configuration. `bun run search down` preserves the volume.
`bun run search reset` removes the container **and its indexes** before creating a fresh node.
Checks provision a disposable node when selected files need one.

The [Search CLI](../scripts/search.ts) reads `KERNEL_SEARCH_CONTAINER`, `KERNEL_SEARCH_VOLUME`
and `KERNEL_SEARCH_PORT`. Local database setup generates a stable `local-…-` namespace in
`KERNEL_SEARCH_PREFIX`. The [runtime](../src/search/config.ts) defaults to `rezics-` when no prefix
is set. Keep the prefix identical across API, worker and rebuild. `KERNEL_SEARCH_PRIMARY_SHARDS`
accepts a positive integer. New Subject publications enroll `rezics:characterCount` by default
for public Book searches. An explicit `KERNEL_SEARCH_CATALOGUE_PROPERTIES` replaces this set.
Include the count to retain direct coverage after a correction. The setting takes one to eight
comma-separated [property IDs](../src/search/catalogue-properties.ts) for common filter combinations.
For example, a catalogue can cover model lookups by `rezics:assetKind,schema:encodingFormat,rezics:hasFile,wdt:P4092`.
This applies at publication. By default, a complete Subject publication can also serve up to eight
additional property dependencies per query when exact projection and unchanged inputs are provable.
Missing evidence requires independent preparation. Review the [serving trade-offs](../src/semantic/docs/baseline-serving.md)
before widening the enrolled set.

A full Subject rebuild installs the [Book character postings](../src/search/docs/cost-filters.md#book-character-bands).
Existing generations without `book_character_format: 1` retain ordinary decimal preparation,
including its raw candidate limit. A worker restart alone cannot attest older documents.

Use the workspace command's pinned image, built from
[`db/search/opensearch/Dockerfile`](../db/search/opensearch/Dockerfile), for the released Search analyzer.
It installs `analysis-icu`; an unmodified upstream image lacks that plugin. The install step fails the image
build unless `opensearch-plugin list` reports `analysis-icu`. Keep the retained development
volume when recovering a running catalogue: start the existing node with `up`, then run the ordinary
worker and rebuild command below. Analyzer definitions and script/alias projection remain owned by
the released Search text implementation; names/descriptions store offsets so native highlights keep exact
source text. Recovery preserves their mapping metadata.

The protocol flags `KERNEL_SEARCH_SUBJECT_ACK_PROTOCOL`,
`KERNEL_SEARCH_SUBJECT_SUBSCRIPTION_PROTOCOL`, `KERNEL_SEARCH_DISCOVERY_SHARD_CHECKPOINT` and
`KERNEL_SEARCH_HOME_ORDERED_VIEW` take `0` or `1` and default to off. Select them with the
corresponding Search owner. Setting one cannot prove an existing index supports that protocol.

## Rebuilding the search index

Run `bun run worker` in one terminal and `bun run search rebuild` in another. Check the following
before starting the rebuild.

1. `DATABASE_URL` must select the migrated database. Use the same `OPENSEARCH_URL` and prefix
   as the worker. The route key must be the deployment's canonical unpadded base64url
   `KERNEL_ROUTE_KEY` of exactly 32 bytes, used to check imported-source fences.
2. Supply the same `KERNEL_SESSION_KEYS` and dedicated `KERNEL_RECEIPT_KEYS` as the API.
   The CLI checks the route key before opening the pool. It builds
   [runtime defaults](../src/composition/runtime-defaults.ts) for Discovery **after** the Subject
   rebuild, so a later configuration error can leave the first stage completed.
3. The worker discovers the next generation and replays the log. A successful CLI result includes
   both Subject and Discovery results. Inspect the generation and affected partitions on a
   `timeout`, `mismatch`, `busy`, `running` or `limit` refusal. Check the active generation and
   worker progress before retrying. Preserve the volume during repair.

The [runner](../src/search/runner.ts) defaults to a 15-minute retirement delay for replaced
Subject generations. A switch does not guarantee immediate cleanup or readiness of other indexes.

## Readiness and repair

The configured server installs `createDefaultDiscoverySearch` from
[`search/default-discovery.ts`](../src/search/default-discovery.ts) after Kernel Access is available.
Its `{ search, close }` result exposes the existing `DiscoverySearch` callable: pass a principal,
`MixedDiscoveryRequest` and current `DiscoveryReadContext` (Actor and deadline). The home feed can consume its
bounded owner/kind/route/id keys, current owner summaries, signed `next` and `as_of` through that same callable.
This candidate family covers the public catalogue and eligible Accounts; `id`, `name` and `relevance` retain
their search meanings.

The default assembly pins the active definition release and language preferences, selects the actual active
`discovery-g` allocation, and reopens the native retained consumer for continuation. It uses the existing production
kind metadata and the queried mixed consumer's checkpoint for freshness. Preparation jobs use the existing durable
public-preparation store and default worker; API requests never launch an indexing worker. Shutdown drains requests
and closes the discovery runtime before the shared database pool.

Mixed repair dispatch uses `createDiscoveryProjection` for both native owner families, including keyed old-kind
removal. Its receipt is distinct from a Subject writer receipt: custody rechecks the actual allocation incarnation,
engine UUID, tagged actions, exact-version native responses, refresh-visible winners and retained native
writer enrollment/settlement. It uses the existing writer custody rows and Source repair-step/receipt verifiers;
`discovery_copy.settled` never supplies repair closure. Native own-home Source actions are retained before dispatch;
interrupted dispatch replays those exact actions through the same mixed writer. The keyed copy window is at
most 100; no population or kind census supplies
repair targets.

The [native Source](../src/semantic/public-filter-source.ts) provides projection and reduction
readers. A missing context, incomplete metadata or pending dependency can leave the population
unready. Respect `index_not_ready` and `Retry-After`. Hydrating only the rows returned by an
incomplete index cannot prove population coverage. Check the native generation, Source and
consumer checkpoint together.

### Catalogue withdrawal on a fresh store

Ordinary installations leave [withdrawal tracking](../src/semantic/docs/baseline-serving.md#incremental-catalogue-withdrawal-on-a-new-store)
disabled. The [isolated check](../../../docs/development/performance/search-service.md#incremental-catalogue-receiver)
owns the offline step before the first statement, candidate, redirect or coverage preparation.
`KERNEL_SEARCH_CATALOGUE_WITHDRAWALS` belongs to that fixture. The [worker](worker.md#launch-and-stop)
uses `KERNEL_SEARCH_CATALOGUE_PROPERTIES` at initial publication and for receiver work.
Check the [admitted properties](../src/search/catalogue-properties.ts) against the active
definition release. A restart or rebuild cannot reconstruct missing dependency history.

`bun run search subject-census` checks imported Subject data and `bun run search book-ready`
checks the restored rank projection. Neither verifies withdrawal tracking. The
[Main release procedure](../../../tools/release/README.md#adding-main) has no enrollment step.
[Code rollback](../../../tools/release/README.md#recovery-and-compatibility) retains current
settings and store state. It cannot undo enrollment.

## Ranked Book readiness

Run `bun run search book-ready` to inspect a restored Book projection. The CLI uses a 15-second
deadline with a 3-second OpenSearch timeout and exits nonzero unless the result is `ready`.
Use `bun run search book-ready --recover` only for recovery. It enters the
[recovery path](../scripts/book-recovery.ts) when the observed result is `waiting` for `current-proof`.

The packaged Book rank receiver requires a single primary shard, distinct 64-hex-digit
`REZICS_BOOK_RANK_REQUEST_KEY` and `REZICS_BOOK_RANK_RECEIPT_KEY` values, a prefix ending in
`-` and a valid `REZICS_BOOK_RANK_LIFETIME_DOMAIN`. Keep this configuration with its
[receiver](../src/search/book-rank-receiver.ts).

A ranked Book first page with a published Source cut has its own durable PIT-opening claim.
Existing cursors continue through their retained observation.
The opener stores its recovery work with the physical PIT receipt. Its original request then checks the current
published population, stored registration, observation and Source definition while handing off the adopted cut.
The worker retires expired unpublished claims using the original registration, bootstrap and physical PIT.
A lost OpenSearch open response without a retained locator stays uncertain until its original deletion is confirmed.
