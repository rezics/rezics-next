# Capacity workloads

Choose the workload by the question the result must answer. Use the
[performance requirements](../../docs/areas/performance.md) for thresholds and the
[serving decision](../../docs/development/performance/product-serving.md) to interpret the evidence.

- [Issue a fixed mixed workload and compare the same visits](mixed-api.md)
- [Measure Book creation, reading and publication together](book-capacity.md)
- [Inspect Search worker capacity and overlapping pages](search-capacity.md)
- [Run an isolated database control](#database-controls)
- [Measure public read latency](#public-read-latency)

## Product journeys

[product-journeys.mjs](product-journeys.mjs) offers one [100-action block](../../docs/areas/performance.capabilities.md#product-mix)
to an isolated local Kernel. **It writes real votes, replies and a Book.** Restore the disposable migrated
population for each block. Keep normal Auth, publication, rate limits and background workers active. Wait
for the two serving indexes and public reaction counts to be ready. Never point a local proxy at a shared
deployment. Compare identical inputs in both orders following the [decision sequence](../../docs/development/performance/product-serving.md#decision-sequence).

### Arrival accounting

Keep all seven scheduled families, including those without completions. For
[public](public-reads.js) and [mixed](mixed-api.md) reads, separate dispatch
delay from service time. Count transport timeouts, HTTP 408 and 504, and Kernel
503 `deadline_exceeded` as timed-out failures. Report overload and unknown
unavailability separately.

Compare issued and missed originals, timeouts and service tails on matching arms
with [window_service.py](../../docs/development/performance/models/window_service.py).
Charge a missing First, Next or destination Detail to the original Search.
A dropped k6 iteration prevents reconstructing the exact due slots from dispatch
order. Retain missing counts and withhold timing qualification for that window.

### Native diagnostic

The opt-in [Kernel test](../../services/kernel/test/performance/product-block.test.ts) prepares an isolated
population with ordinary registered readers. On an approved check host run the following from the repository
root. Omit the second variable for a single run with shared admission. Use a single rate to isolate one cell.

```sh
REZICS_PRODUCT_RATE=20,60,120 REZICS_PRODUCT_SEARCH_PERMITS=paired KERNEL_CHECK_CONCURRENCY=1 \
  bun run --cwd services/kernel check --tests-only test/performance/product-block.test.ts
```

Each rate has its own seed. Each arm uses one listener, 40 data connections and 32 Normal permits.
Run shared, eight dedicated to Search, eight again, then shared. Leave bearer and health limits unchanged.
Restore the sealed database, then let the ordinary worker publish fresh one-shard indexes under a
new prefix. Wait for the named Book proof, an active unfenced Subject job and current consumer
checkpoints before capturing the reference. On two consecutive `current-proof` waits with the same settled
Subject generation, request [explicit recovery](../../services/kernel/scripts/book-recovery.ts) once
inside the original six minutes. Recovery may try the same original up to four times within its
15-second deadline when a current proof is unavailable. Release the connection between attempts
and stop on changed evidence, publication or the first repair handoff. Record the recovery
and require a fresh passive check. A setup failure
issues no arrivals. Issue new credentials for the same ten accounts through
ordinary Auth. Keep the submitted documents and command keys fixed. The two qualifying Books and four negative controls establish
the expected order before the first query. Require the same evidence and Detail bytes on every restore.
The fixture's Auth host remains live and serves the verifier's public keys in process.

A separate client thread runs the [held reader](product-publication.md#hold-a-filtered-page-across-a-new-book)
and scheduled arrivals. Keep the logged scores even when the test fails. The assertion requires all 100
originals correct within five seconds each, one verified publication with three timely guest observations,
and the same cursor through Detail. The stricter experience targets are separate. The single publication
sample begins no earlier than eight seconds after the attempt and never retries a missing result. The
last drain measures residual effects and links after observation. The runner may repeat a failed file
in isolation. Keep each distinct attempt separate and count identical echoed failure logs only once.
A zero residual cannot bound peak lag.

For unissued arrivals, record a full client (`concurrency`), a missed interval (`window`), or `both`.
Count each original once. A forum response must pass separate viewer, content, reply, watch and
currentness checks. For the first ten viewers, check the opening Post's private choice against
that viewer's actual vote. Require no upvote before dispatch and an upvote on visits started after
acknowledgement. An overlap or missing acknowledgement leaves the choice uncertain. Still require
a valid private slot and keep the vote's independent readback and failure in the score.
Distinguish a changed reading page from other 503 responses using fixed
[error classes](product-failure.mjs). Apply the same classes to the independent guest publication
observations. Keep raw problems, bodies and identities out of the report.
These cases use the test database settings and a small, repeated population. They do not qualify
durability or deployment capacity.

### Externally provisioned population

Prepare one private JSON object in the primary checkout's `.temp/.vault/` with mode 0600. Freeze IDs,
expected order and lowercase SHA-256 digests independently of the candidate.

| Key | Required input |
| --- | --- |
| `blockId` | A UUID for a fresh block. Reuse it across restored arms to repeat exact command keys, reply blocks and Book labels. Reusing the same database would measure existing receipts. |
| `accounts` | At least ten distinct native `{id, bearer}` pairs with access to reply and watch. The first ten can vote and start without an upvote on the opening Post. The first four publish replies, the first can also create a Global Book. |
| `thread`, `posts` | Published unrestricted discussion ID and 21 ordered `{id, revisionId, sha256}` entries. Start with the opening followed by twenty plain published replies. Hash each canonical document. Disable slow mode on this fixture. |
| `wiki` | [Character Overview](#character-overview) inputs `{id, workId, creditId, statementId, candidate, inherited, pinned}` from the same restored population. |
| `chapter` | `{catalogue, occurrence, publication, post, revision, language, sha256}` for a public chapter. Use the catalogue publication revision in `publication`, the selected Post revision in `revision` and the digest of the decoded canonical bytes. |
| `books` | Complete [reference fixture](book-journey-fixture.mjs) for anonymous two-page Book searches. Include ordered IDs, match evidence digests and the first selection on page two with its full Detail digest. |

```sh
KERNEL_URL=http://127.0.0.1:4100 PRODUCT_FIXTURE="$PWD/.temp/.vault/product.json" \
  PRODUCT_RATE=20 bun scripts/performance/product-journeys.mjs
```

`PRODUCT_RATE` ranges from 1 to 1,000 original actions/s and defaults to 20. The driver fixes each class
and actor before dispatch, allows one arrival interval to start and caps concurrent actions at 32. One
successful block issues 144 HTTP calls including independent reads and idempotent replays. Each request
times out after five seconds. The report compares each family against the original ordered block in `required`, `ordered` and
`incomplete`. Even a family with no results stays required. `dispatchDelayMs` covers the interval from
schedule to dispatch, including failures. `timedOut` is a subset of failures.
The process exits nonzero on any missing, incorrect or late complete journey
using a five-second diagnostic cutoff per original. This cutoff cannot qualify a product latency target.

The JSON report keeps per-arrival `rows` relative to block start and verified `stages` in milliseconds
from each dispatch. Compare `complete` with `milestones` for the
[provisional API budgets](../../docs/areas/performance.md#product-experience-and-freshness).
A fast first page still earns its own time when Next fails. The complete search then fails. Missing
observations stay in the denominator of `arrivalMs`, so a percentile can be null. `correctServiceMs`
covers successful dispatches only. Use vote and creation acknowledgement offsets separately. The driver
samples one other reader after a reply. Prove publication lag, withdrawal, restart, drain and browser
feedback independently.

For [Book publication checks](product-publication.md), run
`node scripts/performance/mixed-create-receipts.mjs before product >before.json` before dispatch.
Save the block output as `report.json` and immediately run
`bun scripts/performance/product-publication.mjs before.json report.json`, even on a nonzero block exit.
Keep both files private and use the same `PRODUCT_FIXTURE`, `KERNEL_URL`, `KERNEL_SEARCH_PREFIX` and
`PG*` settings throughout. `bookWrite` is null if the create was never dispatched. Otherwise it records
the key digest and wall-clock start in Unix milliseconds. A valid first receipt adds its acknowledgement
time and Subject ID digest. A later read or replay failure keeps that evidence and fails the journey.
For a separate [continuation through publication](product-publication.md#hold-a-filtered-page-across-a-new-book),
the optional `--search-window` mode holds a first page in memory from before this block through public
discovery of the new Book. It scores the extra reader independently.

### Character Overview

Prepare the public Jia Baoyu and Dream of the Red Chamber pair once, before cloning the population.
Use the [W1 helpers](../../services/kernel/test/community/character-journey.ts) and
[Realm publication](../../services/kernel/test/community/character-realm.ts) with the shipped platform
profile and bundled release. Keep command results in memory and copy only the listed values to the
private fixture.

1. Use `createCharacterWork(driver, subjectOwner)` with its default pair. Save `characterId` as `id`,
   `workId` and the original Baoyu alias's `statementId`. Take `creditId` from the Book's
   `statements['schema:character'][0].id` with `readCharacter(driver, workId)`.
2. Use `adoptCharacter` twice with distinct public Realms. For each, keep the returned Realm's
   `{realmId, contextId, title}` as `inherited` or `pinned`. Leave discussions empty with public reading
   and ordinary sign-in advice. Only in the pinned Context, use `selectStatement` on `statementId`.
3. Follow the [Global correction](../../services/kernel/test/community/character-reuse-http.test.ts)
   with `grantCharacterContribution` and `correctCharacter(driver, id, owner, subjectOwner)`.
   Save its returned ID as `candidate`. Wait for publication and inverse links to settle. The inherited
   Context follows Global to Jia Baoyu. The pinned Context retains Baoyu with the same Wikisource citation.

Each original sends one anonymous `POST /v1/pages:read` with the Web language order. Global supplies
the canonical address. A selected Realm supplies its ID. The [matcher](character-journey.mjs) requires
the shipped template, selected Context, anonymous action advice, cited alias, single cited work credit,
four empty relation lists and current discussion entry. Only Collections has an expected closed result,
a Global 403 `platform_closed` or the Realm's explicit 503 `dependency_unavailable`. A failed discussion, stale
credit, unexpected fallback or incomplete child fails the original even on HTTP 200. No child is retried.

`wikiVisits` links each planned scope and its child statuses and verdicts to the zero-based `rows`
index. Children remain null without a decoded page. `wikiViews` splits the same 25 arrivals by scope
at the 100 ms budget, including unissued visits. Direct Character Detail remains a separate
[diagnostic](../../docs/development/performance/journey-status.md#shared-subjects).

## Mixed record placement

Run `psql -X -v ON_ERROR_STOP=1 -f scripts/performance/mixed-record-placement.sql` on an isolated migrated
database. The [scenario](mixed-record-placement.sql) reads fixed field widths from the installed catalogue.
Require all three population rows. A missing relation fails the query. Missing named fields, uncovered
components or an invalid basket suppress the estimates. The [receipt test](../../services/kernel/test/performance/mixed-record-placement.test.ts)
checks independent counts and widths, including the inventory subtraction.

Each `committed_mix` triple gives units per hundred, listed rows per unit and fixed bytes per unit.
Only logical objects count toward the hundred. Six Books and four cited Subjects each enter Subject and
Discovery once, giving 100M, 300M and 1B documents **per projection** at the three populations.
Each cited Subject retains a physical candidate. Four threads include their opening posts. Twenty replies,
ten extra retained post revisions and forty active votes count separately. Twelve private checkpoints each
carry [one target UUID](../../services/kernel/db/library/schema.sql#L5330). Two unredacted adoptions in
different Realms share the Subject evidence. Two [catalogue publications](../../services/kernel/src/content/hosted-version-revision.ts#L109-L146)
each retain a structure revision and a version descriptor. One publication can release many chapters.

| Book inventory case | Listed rows per 100 | Fixed bytes per 100 | 1B objects, GB | 3B objects, GB | 10B objects, GB |
| --- | ---: | ---: | ---: | ---: | ---: |
| Excluded | 238 | 16,528 | 165.28 | 495.84 | 1,652.80 |
| Committed original | 244 | 17,032 | 170.32 | 510.96 | 1,703.20 |
| Expanded sensitivity | 418 | 23,188 | 231.88 | 695.64 | 2,318.80 |

The [fresh authored Book](../../services/kernel/test/semantic/book-canonical-birth.test.ts#L155-L177)
has one English label. Of its 754 common bytes, 475 cover Subject, revision, Source set and member,
Fact, term head and two [initializations](../../services/kernel/src/access/resource-initialization-subject-birth.sql)
with one ballot. The author grant uses 60 bytes, ready selection state 41, the Page publication, change
and component 149, and provenance 29. These rows remain in all three cases.
At commit [one original](../../services/kernel/test/semantic/book-canonical-birth.test.ts#L348-L375)
adds 84 fixed bytes. Its image array is variable. The expanded sensitivity substitutes 15 locators and
15 source records, counting only 37 mandatory fixed bytes each. The previous 380-row, 20,738-byte
estimate used this same expansion with a narrower set of common rows and fields.

Figures use decimal GB. Even excluding inventory, the 10B mix exceeds 1 TiB in counted fields alone.
`rejects_nominal_tib` compares the committed subset with that threshold. A smaller result cannot certify
fit. Budget variable payloads, other nullable fields and relations, command and History retention, heap
and index overhead, both search projections, WAL, scratch and rebuild space separately under
[large-data acceptance](../../docs/areas/performance.md#large-data-acceptance).

### Offline capacity planning

Run the [placement model](mixed-record-placement.mjs) from the repository root. The first command
needs no inputs. The second accepts one local JSON scenario. Both write JSON to stdout and make no
service calls. The pure entry point is `modelPlacement(scenario)`.

```sh
node scripts/performance/mixed-record-placement.mjs
node scripts/performance/mixed-record-placement.mjs .temp/placement.json
```

The [committed mix](mixed-record-placement.json) is the independent fixture compared with
`committed_mix` by the SQL receipt test. Check that receipt on the target revision before relying
on the floor. The CLI reports committed rows, fixed bytes and documents per projection at 1B,
3B and 10B. Its default report leaves physical fit unknown. Keep the expanded inventory case
above separate from the committed baseline.

Example with **synthetic inputs** for a single 1B placement, one publication queue and one hot key.
Use a separate file for each measured workload, resource placement and skew assumption.

```json
{
  "source": "Synthetic example. Replace with revision, fixture, host and measurement window.",
  "sample": {
    "records": 1000000, "tablesBytes": 400000000, "indexesBytes": 180000000,
    "retentionBytes": 20000000, "subjectBytes": 30000000, "discoveryBytes": 45000000
  },
  "budgets": {
    "1000000000": {
      "deviceBytes": "1099511627776", "walBytes": 20000000000, "scratchBytes": 10000000000,
      "rebuildBytes": null, "replicaBytes": 0, "reserveBytes": 50000000000
    }
  },
  "queues": [
    { "name": "Subject", "windowMs": 10000, "arrivals": 900, "completions": 1000,
      "backlog": 600, "oldestMs": 12000, "deadlineMs": 15000 }
  ],
  "hotspots": [
    { "name": "One serialized target", "windowMs": 1000, "writes": 101,
      "copiesPerWrite": 10, "slotUsPerCopy": 1000, "slots": 1 }
  ]
}
```

**Physical bytes.** Supply nonnegative integer counts. Use decimal strings beyond safe JS integers.
Omit an unmeasured quantity or set it to `null`. Zero asserts that the cost is absent. Use complete
100-record baskets at the same retention, locality, durability and compression settings. Measure five
disjoint deltas from a matched empty installation. Include heap, TOAST and variable fields in
`tablesBytes`, PostgreSQL indexes in `indexesBytes`, extra command and History storage including its
indexes in `retentionBytes`, and each live search projection once. Tables replace the fixed floor.
The model scales each delta by target records divided by sample records, rounding up to bytes.
If the sample mix or layout changes, collect new deltas before extrapolating.

Give each population its own absolute device and peak overlap budgets. Price co-located replicas,
retained WAL, scratch and additional rebuild copies in their respective fields. Use `reserveBytes`
for other commitments or required free space. Keep remote devices separate. `knownBytes`
sums priced components, substituting the fixed floor for unknown tables. An excess can reject the
scenario early. Missing costs leave peak and headroom unknown. A nonnegative modeled headroom still
requires [physical observation](../../docs/areas/performance.md#large-data-acceptance).

**Drain and skew.** Count new obligations and useful completions in identical units over one continuously
backlogged window including retries, contention and cleanup. Use the ending backlog. The example needs
at least 60 seconds to clear at unchanged rates. Zero or negative net service leaves a nonempty queue
unable to drain. Compare oldest age separately with the owner deadline. A drain estimate cannot prove
freshness. Use [worker observations](search-capacity.md) to check continuous demand.

Supply a queue duration in either `windowMs` or `windowUs`. For a partition observation, pass
`elapsedUs` unchanged as `windowUs` and use log positions throughout. Only the final `drainMs`
is rounded up. An unknown duration leaves the drain time of a nonempty queue unknown.
Hotspot windows, oldest ages and deadlines remain in milliseconds.

For each contended resource, multiply writes during its window by copies inspected per write and
occupied slot-microseconds per copy. Include failed attempts in that price. Charge separate rows
for CPU, disk and locks. One serialized target in the example needs 1,010,000 slot-microseconds
with only 1,000,000 available. Compare the hottest key with the whole pool under the same offer.
Vary fanout and the offered share independently of global population. A zero margin leaves no
room for catch-up.

## Observing PostgreSQL pools

A capacity preload can call `observePostgresPools(pg.Pool)` from
[postgres-pool-observer.js](postgres-pool-observer.js) before starting a service. Use
`snapshot()` to sample the physical, leased and waiting counts and cumulative checkout and hold
times. Call `stop()` when observation ends. Pool IDs are process-local. A borrowed query receiver
inherits the original node-postgres pool options, while each independently constructed pool owns a
distinct options object. Match process and database when comparing a sample with PostgreSQL
backend PIDs. Idle connections and checked-out connections both count as open server connections.

For one continuous process and pool, subtract `pools[].holdServiceMs` at the two capture edges
to measure connection-ms actually occupied between those snapshots. The counter integrates the
number of acquired leases using the process monotonic clock. A lease open across an edge
contributes just its time inside the interval. The existing `counts.hold<ID>` instead records full
lease durations on release. Match the sample times to the scoring clock or report the sampled
interval separately. A restart, replaced pool or missing edge leaves the window delta unknown.

On an admitted diagnostic connection, one invocation of `bun scripts/performance/write-contention-report.js --sample-birth-locks` emits a two-hop PostgreSQL lock observation as JSON. It uses the existing libpq role and its normal catalogue visibility. Capture at a low frequency. PostgreSQL briefly takes internal locks to answer `pg_blocking_pids`. The sampler follows up to eight waiting `capacity-http` backends on the exact two-integer Book birth key and the first eight direct blocking PIDs per edge. `truncated` reports an exceeded cap. Each observation is bracketed by database time. Activity, lock manager state and blocker lookup can change within that bracket.

Run `bun scripts/performance/write-contention-report.js --grade-birth-locks FILE` offline, or store one raw object under `samples[].birthLocks` for the ordinary report. A matching granted advisory tag distinguishes an observed holder from an earlier queued waiter. A second matching granted transaction-ID lock identifies the transaction it waited on. PostgreSQL provides no table or home on that tag. A separately observed relation request is included in unclassified evidence, with its lock mode. Disappearing edges, restricted role information and a single sample with no observed second wait cannot establish a causal share or lock-hold duration.

## Database controls

Run the PostgreSQL control on the test host with Docker. The script starts a private, disk-backed instance,
initializes one million indexed account rows, and runs uniform point reads and single-row committed updates.
Pass the exact `POSTGRES_IMAGE` digest from `services/kernel/scripts/database.ts` and an unused output directory.

```sh
python3 services/kernel/scripts/database-capacity.py --image "$POSTGRES_IMAGE" --output .temp/capacity-db
```

The default offers 2,200 and 16,000 reads/s, then 550 and 5,500 commits/s for 30 seconds per level with 24 clients.
The generator shares the database's 4-CPU, 2-GiB container and uses the local Unix socket. The result directory
contains durability settings, observed table counters, pgbench summaries and compressed transaction logs.

## Public read latency

Run `public-reads.js` with k6 against a populated public catalogue with at least 20 Home items. Generate the
fixture from the same deployment’s PostgreSQL database. The fixed sample selects up to 72 public records
and their original labels independently of the search engine. Punctuation, missing hits and unavailable
match evidence stay in the workload. The catalogue sample also exercises searches beyond the Book subset
used for mixed write capacity.

Freeze the first six eligible mixed-owner keys on a separately verified, quiet reference with the same
population. Check the six-key single page against known public records before comparing two three-key pages.
A skipped fourth result fails even when every key is in order. Keep this fixture and the JSON report with
the tested revision. A drop invalidates clock attribution because the executor compacts subsequent ordinals.
The per-journey report distinguishes scheduled latency, dispatch delay, service time, missed visits and timeouts.

Home requires a ready Discovery lane and exactly 20 distinct, nonempty IDs. A degraded HTTP 200
still fails the original visit. The `wrong_result` detail separates a preparing or unavailable
lane, an unexpected source state, the wrong width, a missing ID and a duplicate ID. Only fixed
categories enter the metric tags.

```sh
mkdir -p .temp/performance
psql "$DATABASE_URL" -XAt -v ON_ERROR_STOP=1 -f scripts/performance/public-read-fixture.sql > .temp/performance/public-reads.json
node scripts/performance/public-cursor-fixture.mjs "$REFERENCE_ORIGIN" > .temp/performance/ordered.json
PUBLIC_READ_ORDER="$PWD/.temp/performance/ordered.json" PUBLIC_READ_REPORT="$PWD/.temp/performance/reads.json" \
KERNEL_URL=http://127.0.0.1:4100 PUBLIC_READ_FIXTURE="$PWD/.temp/performance/public-reads.json" \
  k6 run --quiet --no-usage-report scripts/performance/public-reads.js
```

The default run offers twelve journeys per second for sixty seconds with 32 VUs. It rotates Home, a subject,
its composed page, a kind filter, text search and a two-page cursor walk. Once through the fixture, it changes
language preference. Set `PUBLIC_READ_RATE`, `PUBLIC_READ_SECONDS` and `PUBLIC_READ_VUS` to vary the load.
Each journey must return its expected content. Every request class must stay under `PUBLIC_READ_P95_MS`
(default 100 ms), with zero dropped iterations. The valid-journey latency measures complete, correct results and includes both calls
for pagination, which has twice the single-request budget.
