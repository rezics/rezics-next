# Capacity workloads

## Product journeys

[product-journeys.mjs](product-journeys.mjs) offers one [100-action block](../../docs/goals/performance.capabilities.md#product-mix)
to an isolated local Kernel. **It writes real votes, replies and a Book.** Restore the disposable migrated
population for each block. Keep normal Auth, publication, rate limits and background workers active. Wait
for the two serving indexes and public reaction counts to be ready. Never point a local proxy at a shared
deployment. Compare identical inputs in both orders following the [decision sequence](../../docs/development/performance/product-serving.md#decision-sequence).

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
times out after five seconds. The process exits nonzero on any missing, incorrect or late complete journey
using a five-second diagnostic cutoff per original. This cutoff cannot qualify a product latency target.

The JSON report keeps per-arrival `rows` relative to block start and verified `stages` in milliseconds
from each dispatch. Compare `complete` with `milestones` for the
[provisional API budgets](../../docs/goals/performance.md#product-experience-and-freshness).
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
[diagnostic](../../docs/development/performance/character-journeys.md).

## Mixed record placement

Run `psql -X -v ON_ERROR_STOP=1 -f scripts/performance/mixed-record-placement.sql` on an isolated migrated
database. The [scenario](mixed-record-placement.sql) reads the installed catalogue. The
[receipt test](../../services/kernel/test/performance/mixed-record-placement.test.ts) recomputes the basket
independently at 1B, 3B and 10B logical records. Each output pair gives objects per hundred and counted
fixed-width bytes for one object, including its listed secondary rows. Each projected Subject enters both
Subject and Discovery. The table gives documents per projection, with their physical bytes still to be added.

Keep the single-label authored Book inventory case separate from the sensitivity without those rows. The
latter is a lower bound even if the inventory could be compressed to zero. Both omit field payloads, heap
and index overhead, extra history, other discovery documents, WAL, scratch and rebuild space. Either bound
can rule out a placement. Neither can certify one.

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

## Mixed API

Run `mixed-api.js` with Grafana k6 (verified with 1.6.1) on the isolated Kernel deployment under test. Enable the ordinary Auth and Search workers, apply the active release, wait for first publication of the Search generation, and issue native Auth bearer tokens to fixture accounts. The `extended` and `capacity` profiles require Global `subject:create` and create permanent Books in that database. On a fresh index the worker can write documents before the read alias is active. Let the default worker finish its original Source and writer reconciliation. The operator command `bun run --cwd services/kernel search rebuild` can initiate or resume a rebuild and waits for native publication. Each optional fixture Book must be publicly readable and appear among the first ten results of its English text search. With no fixture Books, the `extended` profile targets the newly indexed readiness Book.

For capacity evidence from restored data, capture a schema receipt on an independently migrated
reference with the same runtime installations, PostgreSQL tools, roles and instrumentation. Compare
the restored database before starting the workload. The receipt checks the checkout's full migration
inventory and hashes the native schema dump including index predicates, function definitions and
trigger modes. Repeat this preparation for a candidate that changes the schema. For a populated
Subject workload, resolve the physical target from the serving OpenSearch alias and pass it with
`--subject-target`. The verifier requires one active, unfenced publication for that target, its
current Definitions release and its native coverage proof. A migration rollback can invalidate this
proof even when the restored DDL matches. In that case, use the native worker and rebuild command
to publish the generation and repeat the check against the serving alias. Then run the original
public queries to verify order, evidence and current disclosure before measuring capacity.

```sh
PGUSER=rezics PGDATABASE=rezics KERNEL_DATABASE_CONTAINER="$REFERENCE_CONTAINER" \
  bun scripts/performance/kernel-fixture-receipt.ts > .temp/performance/reference-schema.json
PGUSER=rezics PGDATABASE=rezics KERNEL_DATABASE_CONTAINER="$RESTORED_CONTAINER" \
  bun scripts/performance/kernel-fixture-receipt.ts --expect .temp/performance/reference-schema.json \
    --subject-target "$SERVING_SUBJECT_TARGET" \
    --subject-route-digest "$SERVING_ROUTE_SHA256"
```

Set `SERVING_ROUTE_SHA256` to SHA-256 of the decoded 32-byte routing key used by the measured Kernel.
The verifier joins the published target to its exact Source configuration. A cross-host copy can have the
same schema, alias and indexed documents while the serving process belongs to another routing domain.
A publication receipt also pins that fingerprint when checking a later target against the receipt.

Store the private fixture JSON with mode 0600. Its shape is `{"accounts":[{"id":"…","bearer":"…"}],"subjects":[{"id":"…","text":"…"}]}`. Give each account its own ID and a bearer valid throughout setup and the measured window. Keep production rate budgets enabled and size the actor population for the offered write and search rates.

```sh
KERNEL_URL=http://127.0.0.1:4100 MIXED_FIXTURE="$PWD/.temp/performance/fixture.json" \
  MIXED_PROFILE=capacity MIXED_PUBLIC_READ_FIXTURE="$PWD/.temp/performance/public-subjects.json" \
  MIXED_PUBLIC_RANK_FIXTURE="$PWD/.temp/performance/public-rank.json" \
  MIXED_PUBLIC_DETAIL_FIXTURE="$PWD/.temp/performance/public-detail.json" \
  MIXED_RATE=1050 MIXED_MIN_RPS=1000 MIXED_SECONDS=60 MIXED_VUS=150 \
  MIXED_REPORT="$PWD/.temp/performance/mixed-api.json" \
  k6 run --quiet --no-usage-report scripts/performance/mixed-api.js
```

The common synthetic fixture writer consumes the enrolled roster on the designated import walk and journals 3,506 ordinary Book keys, including both pilot validation Books. It emits their original ID and response digest and the 220 registration-linked Persons. Run it once before cloning the populated state. Reusing the journal with another fixture stops before any additional Book POST. The portable loss-of-ACK check covers the synthetic subset; current native source and engine publication still have to finish before a mixed qualification. Seed executable and invocation (private file `.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/release-integration/seed-executable/README.md`) · Relocatable seed archive (private file `.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/release-integration/seed-executable/ordinary-book-seed.tar.gz`) · Package contents and SHA-256 (private file `.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/release-integration/seed-executable/package.json`)

For the optional strict mixed latency comparison, set `MIXED_P95_MS=100` on the same unchanged
workload. This is a shared diagnostic budget for all request classes, not a replacement for the
[separate capacity, interactive and publication criteria](../../docs/goals/performance.md#acceptance).
It requires each operation to return correct results within the budget.
Under `operations`, `arrivalBudget.withinBudget` counts correct responses below that duration that also
finished inside the load window. `missedBudget` includes every other offered slot, including requests
that never started. The denominator follows the ordered request mix through the greater of the planned
and scheduled totals, including a partial final cycle. `meetsP95` requires at least 95% of those slots
to qualify. The report also includes latency distributions for all responses and for successful responses.
The workload enforces correctness, dropped-iteration, throughput and visibility thresholds independently.

For first-public capacity acceptance, set `MIXED_PROFILE=capacity` and supply the original
catalogue through `MIXED_PUBLIC_READ_FIXTURE`. Every 20 arrivals contain 15 detail reads, three
searches and two unique Book creates. At `MIXED_MIN_RPS=1000`, the run requires 750, 150 and
100 correct completions per second respectively, averaged over the fixed measurement window.
The separate visibility probe also runs in this profile. The first mixed iteration logs the executor's
window start in UTC and the report records it as `windowStartMs`. Use this timestamp to align database
and worker samples with arrivals. `failedArrivals` counts every planned or scheduled arrival that
did not produce a correct result before the window closed. `successfulAfterWindow` identifies
correct responses that completed during the drain.

Generate `MIXED_PUBLIC_READ_FIXTURE` once on the reference catalogue before workload setup adds
Books or actors. Give both arms the same ordered file and the same independently captured Detail
and rank files. Restore the complete starting database and both serving indexes for each arm.
The selector orders eligible Subject IDs deterministically, so adding a public row can displace a
previous title. Rerunning it on the later 7,271-Subject archive selected only 38 of the original 72
IDs and reproduced zero positions. Filtering the draw to externally claimed Subjects recovered
all 72 positions in that archive. Retain the complete scoring population, including unclaimed
works. Fresh imports can allocate new UUIDs even for identical provider input. A new substrate
needs its own frozen requests and independent reference captures. [Historical workload and native draw](../../docs/development/performance/single-a-work-bounds.md#comparing-the-same-public-workload)

When a fresh import assigns new Subject IDs, keep the original query texts and request order using the provider alias and external ID. Save the original roster, its provider identity sidecar (rows with `historicalSubject`, `provider`, `externalId`, `kind`), and acknowledged destination bindings (rows with `source`, `external_id`, `ack_id`). Repeated ACKs for the same binding are accepted. Using the reference fixture’s normal libpq connection settings, capture the destination claim, visible source, exact current label and redirect state in one PostgreSQL statement. Finish verifies every ordered row before writing the driver input.

```sh
node scripts/performance/public-catalogue-rebind.mjs capture original.json provider-keys.json acks.json > native-cut.json
node scripts/performance/public-catalogue-rebind.mjs finish original.json provider-keys.json acks.json native-cut.json > public-subjects.json
```

Use `public-subjects.json` as `MIXED_PUBLIC_READ_FIXTURE` for both restored arms. Capture new independent Detail and ranked references for these IDs on this catalogue. A provider identity establishes which work to query. The complete response and exact winning order depend on the current publication and scoring population.

With the frozen input, the driver sends the unmodified
title to Discovery with no kind filter. It requires the original ID, kind and current match evidence in
the first 20 results. Both original-title workloads check the evidence source ID and revision, query
digest, and each localized reason's field, text and UTF-16 highlight bounds. The report includes the
digest of the ordered titles, kinds and IDs. A setup
visibility failure fails its threshold. When an independent catalogue fixture is available the measured
traffic still runs, so Search unavailability is counted alongside successes and drops.

Scored capacity runs (`MIXED_MIN_RPS`) require independent references for both Detail and Search.
For `MIXED_PUBLIC_DETAIL_FIXTURE`, supply a JSON object mapping every catalogue Subject ID to the
lowercase SHA-256 of the complete successful anonymous Detail response body. Capture the decoded HTTP
entity bytes on the verified frozen reference with `Accept-Language: zh-Hant,en`. The measured requests
use the same header and compare every successful response with its reference. Changes to fields, list
order or serialization count as wrong results. The report records the digest of the fixture.

The capture tool checks the source title, kind and identity before it emits the complete reference fixture.

```sh
bun scripts/performance/public-detail-fixture.ts "$REFERENCE_KERNEL_URL" .temp/performance/public-subjects.json \
  > .temp/performance/public-detail.json
```

To qualify ranking, set `MIXED_PUBLIC_RANK_FIXTURE` to a JSON object keyed by fixture Subject ID.
Each value is the complete ordered public page of `[owner, kind, id]` triples for that title.
Generate the reference independently on the same physical index generation and fixture. With this
input every scored Discovery response must match the complete reference and pass the match-evidence
checks. The report records whether ordering was checked and the digest of the reference. The
visibility probe reports counts for exact-ID hits, HTTP 200 misses, 503s, rate limits, transport
failures and other statuses separately.

For an exhausted physical first page with every candidate eligible, the offline public reference verifier checks the matched rank producer's audit and order before emitting the k6 fixture. The external reference pins the original and destination catalogues, physical audit and order bytes. Its rows bind the ordinal, both IDs, scheduled languages and independently established present triples. Obtain those pins and eligible sets on the same frozen data and generation. Verify that the physical query covers the product scope and that the expected set applies to the scheduled actors. The driver uses one order per title. To qualify a live publishing window with this static file, establish that all scoring states a credited request can see yield that same complete order. Numerically stable scores are unnecessary if membership and the full tie-broken order are invariant. A legitimate order change or an actor-specific difference requires an independently graded reference that distinguishes those cases. Matching the endpoint at two times omits intervening states.

```sh
node scripts/performance/public-rank-reference.mjs original.json destination.json physical-audit.json physical-order.json reference.json > public-rank.json
```

Set `MIXED_PUBLIC_RANK_BOUNDARY=exhausted` when the independent reference proves exhaustion for every scheduled title. A scored Discovery answer then needs an explicit null continuation as well as the exact ordered hits. The report records this check in `searchExhaustionChecked`. Leave the option unset for references that establish only first-page order, and grade any claimed continuation separately. Visibility probes still use their own Book identity and match-evidence checks.

The verifier accepts zero discarded physical hits and at most 20 returned keys on each query. For queries with excluded candidates or a nonexhausted first page, retain an independent reference that accounts for every predecessor that can affect the result. An older returned list used as an inclusion filter can silently omit a newly eligible higher-ranked work. Historical producer, reference format and counterexample (private file `.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/release-integration/rank-reference-origin/release-verifier.md`)

For paired bibliography changes, `MIXED_PUBLIC_TYPE_LABEL_FIXTURE` checks the released public type labels on every current WorkContext in the ordered hits using the language vector actually sent. Generate it from the Definitions release and its independently verified digest on the common fixture. Use the same reference and issuer on both versions. The report records its digest, matched type terms and rejected pages. Absent and unavailable contexts contribute zero terms. Keep separate evidence for completeness, viewer facts, ranking and changes to the active release.

```sh
bun scripts/performance/public-search-type-labels.ts "$RELEASE_JSON" "$RELEASE_DIGEST" > .temp/performance/public-type-labels.json
```

Set `MIXED_PROFILE=search-only` for a read-only comparison of signed original-title Search on an already published
isolated catalogue. Supply `MIXED_PUBLIC_READ_FIXTURE`, `MIXED_PUBLIC_RANK_FIXTURE`, and
`MIXED_PUBLIC_RANK_BOUNDARY=exhausted`. Issue native sessions in `MIXED_FIXTURE` in the same actor order for both
arms. The issuer rotates the original title and language inputs, uses the same rank and match-evidence grading
as the mixed profile, and sends one Search per arrival. Setup writes and visibility probes are disabled.

With the ordinary publishers active and the same initial stores and listener topology, use `MIXED_RATE=150` and
`MIXED_SECONDS=20` for the historical comparison window. First use the reviewed read-only opening to confirm that
the current catalogue and sessions can serve the reference. Keep each report even when a threshold fails. Use
`operations.search` for on-time correct completions, successful latency, late completions and refusal counts. Measure mixed Search,
Detail and Create capacity and publication age in the existing separate workload.

In the default extended profile, every 20 scheduled arrivals contain eight public Subject reads, five authenticated unread counts, four authenticated searches, two unique Book creates and one exact receipt replay. Replay returns the original subject ID. Each VU reuses its last successful create. Before its first success it replays the selected actor's setup receipt. Setup creates or replays a stable Book receipt for every actor in batches of four before it checks Search readiness. `MIXED_REPLAY_FALLBACK=shared` sends every such fallback to the first actor's receipt for a hot-key comparison on the same prepared dataset. The report records the selected mode and the number of replay slots that used each receipt source. Failed requests have zero application retries. A separate VU creates a uniquely named Book and observes the time from its acknowledgement through the first Search result containing its exact ID. Probe requests and setup stay outside mixed traffic. `MIXED_FRESHNESS_MS` bounds each observation (default 30,000 ms); `MIXED_TIMEOUT_MS` bounds each HTTP call (default 5,000 ms). For a cold stack, set `MIXED_READY_MS` to a longer setup-only visibility window.

The capacity profile qualifies both public search representations after the same Book acknowledgement.
Setup must see the new ID with current match evidence in ordinary Subject search and Discovery before
the arrival window opens. The observation VU polls both independently from one acknowledgement time.
The report shows visible and timed-out or otherwise unobserved samples for each representation. A joint
sample succeeds when both return the exact ID with current evidence within the observation deadline.
Its latency is the later of the two first successful responses. Each Book contributes one joint sample.

The reported successful requests/s count semantically valid responses completed inside the fixed arrival window. The report includes late completions in total successes, along with failure causes, per-operation 503 problem codes, unfinished arrivals, dropped work, per-operation latency and visibility samples. Supply `MIXED_MIN_RPS` for a measured throughput threshold. Keep the report with the server revision, hardware, dataset, durability settings and worker configuration for the run.

Set `MIXED_SCHEDULE_TRACE=1` to keep one outcome per dispatched original. A Book Search
outcome records each reached step in order, including its status, start, finish and
correctness. Error steps record the problem code and request ID when the server supplied
them, so listener refusals can be joined to their actual journey. Setup and publication
probes have no scheduled outcome. Use the ordinal to separate scheduled originals
from any extra request the executor starts at the window boundary. Keep the same
trace setting across comparison arms.

Use `MIXED_PROFILE=create-only` for a matched Book writer diagnostic. Supply the same ordered native Auth
accounts with Global `subject:create` and the same `MIXED_RUN_ID` on independent restores. At `MIXED_RATE=100`
and `MIXED_SECONDS=20`, the driver offers up to 2,000 ordinary Book POSTs using the same input keys in both arms.
Only planned Book arrivals generate requests. The report marks visibility as unmeasured.
Capture all Create ACKs and prove fresh native receipts and outbox events with the commands below. For an ordinary
publisher comparison, capture the two owners' exact checkpoint settlement and oldest pending age separately.
Use the mixed profile for release capacity and HTTP freshness qualification.

### Repeating capacity inputs and proving which Books were created

When a Book case supplies a keyword and a word count, the issuer also checks the returned
statements before counting a successful creation. Require one matching tag and one exact
count in the requested unit. A larger count can satisfy the search predicate and still be
the wrong answer to the write. Keep this check inside the scored request. The native audit
below links the receipt and event to the original. Earlier measurements checked the HTTP
identity, type, revision, English label and Location without checking both values per reply.

`MIXED_RUN_ID` optionally fixes the 16 lowercase hexadecimal characters used to build Create labels and idempotency keys. Run each arm against an independent copy of the same initial database and index state, with the same ordered account and catalogue fixtures. Use a different capture ID per execution. Reserve the input incarnation for one paired cell. Select it outside the seed and earlier write namespaces. The mixed scenario starts its ordinal sequence at zero on every invocation. For example, the 20-second 1,000/s cell offers 2,000 Create operands, all repeated in the 60-second 1,050/s cell if both use the same incarnation and account rotation. On retained state a repeated Create can return the original HTTP 201 and body. Begin every compared arm and cell with the intended common starting state and verify fresh durable births through the native receipt audit.

With the normal benchmark PostgreSQL connection selected through libpq environment variables, save the pre-run partition heads before starting k6. Set `MIXED_ACK_CAPTURE_ID` for the driver and retain its raw or JSON log and ordinary JSON report. Run the second command after the issuer and its requests drain. The three processes use a common host wall clock. The commands below use capture ID `baseline-01`.

```sh
node scripts/performance/mixed-create-receipts.mjs before baseline-01 > baseline-before.json
# Run the usual capacity command with MIXED_ACK_CAPTURE_ID=baseline-01 and k6 --log-format raw.
node scripts/performance/mixed-create-receipts.mjs after baseline-before.json result.json k6.log > baseline-births.json
```

The read-only audit joins every checked load Create to its Book, revision one, actor, transaction, native command receipt and ordered Create event. Its partition position must advance past the pre-run head in the same epoch. Its native receipt timestamp must fall within the issuer's request and ACK millisecond buckets. Keep the planned keys exclusive to that execution. The digest covers the sorted distinct in-window Subject UUIDs in lowercase, each followed by a newline. Drained late successes retain their own records. Missing log entries, old births and unmatched native evidence reject the audit. A separate same-key replay checks the exact returned response bytes.

The ACK observer adds hashing and one log entry per successful Create, after the existing scoring timestamp. Use the same capture settings in both arms. The native audit runs outside the timed load. Its receipt lookup can grow with the addressed actor's Create history in one home. It uses retained, present evidence. The resulting Book roster can be joined to independent, target-bound Subject and Discovery observations to measure visibility and checkpoint age. It establishes the input to that comparison.


### Counting all Book births for publication

Use the same native pre-run heads to record the publication input after Create requests drain. This
census includes Books that committed without an observed HTTP ACK. Retain its output separately from
the timely ACK audit. For a scoped capacity run, use an isolated workload database and brackets that
exclude unrelated Book creation. The cuts bound the birth census by native positions and can extend
past the scoring window to include the drain.

```sh
node scripts/performance/mixed-publication-births.mjs close baseline-before.json > baseline-publication-births.json
```

The closer reads the database identity, all 4,096 heads, and the changed outbox ranges in one
read-only repeatable-read transaction. An optional final argument supplies a previously saved closing
heads file. The closer requires the same full heads and identity in its own snapshot before reading
the retained events. Treat capture files as native evidence from the same database and clock.

The query checks every position and event sequence inside the changed same-epoch ranges. It binds
each retained creation to the routed Subject, the creation revision and the transaction at that
outbox position. If a later identity revision could have changed the type, the census uses the
original native `subject.create` receipt. The receipt must match the full birth coordinate, Subject
ID, and revision one. The fallback examines at most 129 rows of the indexed home, principal, and
command prefix, refusing prefixes above 128 rows so uniqueness can be established. Missing or
minimized creation evidence, resets and coordinate gaps also cause refusal.

A genuine eventless position produces the same gap. The current publisher-operation table records
some eventless commands and leaves others unmarked. The enabled retention owner's per-home
`core.subject_cleanup_v1.command_through` protects the suffix above its destruction ceiling while
the outbox guards remain installed and enabled. An audit could use that suffix with continuous native
retention evidence across both cuts. The retained lineage fields alone cannot prove continuity:
the administrative path can disable the outbox guard, delete an event, and re-enable the guard
without rotating the retention identity. The current census therefore refuses unexplained gaps.

This refusal leaves publication qualification unresolved for the affected bracket. Ordinary
publication should still run, and the independent timely ACK audit remains usable.

The output includes the complete Book roster and a digest of sorted Book UUIDs, each followed by a
newline. Use that roster for both independent publication observations. Derive successful in-window
Create/s only from the timely ACK audit. The census supplies a population and native coordinates;
publication visibility, settlement age, and the ACK clock come from their own observations.

For the public mixed fixture, join every accepted load ACK through drain to the enclosing native
birth census. Include probe Books and committed Books whose HTTP response was late or missing.
For each publisher, check settlement, checkpoint coverage and exact-ID visibility against that
complete population. Use independently observed per-home positions at the two scoring edges to
count births within the window and reconcile the change in outstanding Books. A final snapshot can
show that a Book eventually became visible even when its visibility deadline expired during load.
Keep each visibility observation's clock and upper bound. An unobserved edge or an unbounded clock
leaves the corresponding rate or age open. Worked late-ACK and probe example (private file `.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/joint-grade/README.md`)

### Ordinary Book journeys under mixed traffic

Use `MIXED_PROFILE=book-journey` for the ordinary anonymous Book search with a tag and an inclusive
minimum word count. Set `MIXED_BOOK_JOURNEY_FIXTURE` to an absolute JSON path and
`MIXED_BOOK_JOURNEY_SHA256` to the independently frozen SHA-256 of that file. Use the same bytes,
ordered Auth accounts, offered arrival schedule and initial database and index state in both arms.
The existing native Create receipt audit can bind the successful writer slots through
`MIXED_ACK_CAPTURE_ID`.

The capture input can also include `detailIds`, an ordered list of distinct public Book IDs for
the standalone Detail arrivals. The frozen fixture stores their full response digests in `details`.
The issuer cycles through that roster independently of Search, whose linked Detail remains the
first Book on the second page. With the same Search references and writer schedule, use separate
one-Book and diversified Detail rosters to measure sensitivity to repeated lookup keys. The run
report includes the standalone roster's distinct Book count and digest.

The fixture contains a `cases` array. Each entry has the following fields:

- `tag` is the ID of an existing public Concept used by `schema:keywords`.
- `minimumWordCount` is the inclusive lower bound for `schema:wordCount` in unit `1`.
- The exact `text`, the ordered Book IDs in `first` and `second`, and
  `detailSha256` for the complete anonymous Detail body of the first Book in `second`.
  Capture it with `Accept-Language: zh-Hant,en`. Use ten first-page IDs to match the Web default.
  Smaller first pages can force an exact continuation in a controlled fixture. The reference
  must have exactly two pages at that size. Include known wrong-tag and out-of-range Books when
  preparing the reference so a dropped predicate changes the expected order or membership.
  In the expected cases supplied to the reference capture, optionally pin `detailEnglishTitle`
  independently of the Search text.
- `evidenceSha256` maps every expected Book ID to the SHA-256 of its exact Search reasons.
  Use the compact JSON from `bookJourneyEvidenceText`, which preserves the order of fields,
  languages, text and highlight spans while excluding observational positions.

For a controlled catalogue, establish the ordered IDs from the seed manifest before using Search.
Within each case, use a title term that generated Create labels never use. Give eligible Books the
same indexed scoring fields on one shard so changes in corpus statistics keep their scores tied.
Place them in the serving ID tie order. Seed otherwise matching Books with a wrong tag, too few
words and an absent count. A corpus with different scoring inputs needs an independent reference
that covers its possible scoring changes during the mixed window.

On the verified reference deployment, supply those cases with `tag`, `minimumWordCount`, `text`,
`first` and `second`. Keep the reference catalogue quiet during this capture.

```sh
node scripts/performance/book-journey-fixture.mjs "$REFERENCE_ORIGIN" "$EXPECTED_BOOK_CASES" \
  > "$FROZEN_BOOK_JOURNEY_FIXTURE.new" &&
  mv -- "$FROZEN_BOOK_JOURNEY_FIXTURE.new" "$FROZEN_BOOK_JOURNEY_FIXTURE" &&
  sha256sum "$FROZEN_BOOK_JOURNEY_FIXTURE"
```

The capture follows the real continuation, requires current Book disclosure and checks the full
anonymous Detail representation. It exits on any order, membership or representation mismatch.

This profile schedules fifteen Detail reads, three Search journeys and two Creates per twenty
arrivals. A Search journey counts once after both ranked pages pass native Book disclosure,
exact order and current match evidence, and the visitor can open the expected complete Detail.
The report includes step latencies and failures and counts only complete actions before cutoff
in `successfulRps`. Compare that field across runs of the same profile and fixture.
The HTTP first-page budget counts exact pages returned within 200 ms against all offered Search
arrivals, including failed and undispatched work. Browser timing still needs a browser observation.

Signed Creates rotate through the same case tags and word counts. The existing visibility probe
records acknowledgement to exact public results and checks exact receipt replay after observing
visibility. Compare this publication delay separately from the mixed arrival rates and the
visitor's first-page, continuation and Detail latencies. Use the same fixture on independent
starting states for the reference and candidate.

### Native Book capacity run

The [mounted workload](../../services/kernel/test/performance/book-capacity.test.ts) owns an isolated
durable database, Auth, Search, native workers and the ordinary listener. It creates two Concepts,
24 Books and 100 signed writers. The rank oracle requires both correct IDs in order, Next, exact
exhaustion and the selected Detail bytes. The other Books include the wrong tag, a value one below
the threshold, an absent value and a different title. Each load Create supplies the same tag and
an eligible word count with an unrelated title. A successful write needs its own original receipt.

Use the pinned Linux/amd64 k6 v1.6.1 binary (SHA-256
`0f56b231f3c335f656473a113c8229359eca646fddbcd521e3a0ccd60355fb1f`).
The host can find it on PATH or through `REZICS_CAPACITY_ISSUER`. For isolated test hosts
without k6 the runner accepts that same binary as a temporary compressed test input
`services/kernel/test/performance/issuer.k6.gz`. The test checks the decompressed bytes before launch.
Keep the binary and every private input out of version control.

```sh
bun scripts/remote-check.ts --allowed-hosts a --bind-source --estimate-ms 1050000 --max-ms 3000000 \
  --returns .temp/book-capacity-opening . -- env REZICS_CAPACITY_RUN=opening \
  REZICS_CAPACITY_RATE=120,300,1000 REZICS_CAPACITY_SECONDS=20 REZICS_CAPACITY_LISTENERS=2 \
  KERNEL_SEARCH_PRIMARY_SHARDS=1 KERNEL_CHECK_DURABLE_DATABASE=1 KERNEL_CHECK_CONCURRENCY=1 \
  bun run --cwd services/kernel check --tests-only test/performance/book-capacity.test.ts
```

Use a fresh alphanumeric run label for each capture. Compare like hosts, listeners and settings.
One, two or four listeners share the aggregate admission and connection ceilings.
`REZICS_CAPACITY_SESSIONS` can restrict the aggregate HTTP data pool to a count between the number of
listeners and 40 (default). Keep the Normal, bearer, health and worker budgets unchanged. Report the
session count with every result. Compare repeated rates on the same processes to detect file reclaim
and contention as backend working sets grow. The 1,000/s
offer is diagnostic. Confirm with 1,050/s for 60 seconds, retaining 750 standalone Detail, 150
two-page visits including their selected Detail and 100 new durable Books per second. Keep all
errors, missed slots, late replies and every actual original, including acknowledged setup probes
and lost responses. Warmup and drain do not add successful in-window actions.

On a verified check, `samples.json` includes CPU use for the run, its
application scope and PostgreSQL. On the standard check host it also
records `resources.sharedCpu`. The enclosing check slice owns the bandwidth
limit. Compare its quota, periods, usage and throttled periods with the
run over the same endpoints. Do not add the two usage counters. Keep
signed differences since the reads are sequential. The
[kernel's local counters](https://docs.kernel.org/admin-guide/cgroup-v2.html)
can include inherited throttling on the application and database scopes.
Missing local counters are unknown. A parent throttle need not stall the
writer. Neither summed throttling nor [pressure](https://docs.kernel.org/accounting/psi.html)
measures the time recoverable by changing a particular operation.

The observer starts before issuance. Each sample observes all changed native home heads, up to 512
pending Books in rotation and up to 128 IDs per physical search. An elapsed upper bound runs from
the previous snapshot's start through the verified receipt, checkpoint, physical version and allocation
check. Retain every event digest and the interval endpoints. Require both lanes within 15 seconds,
stable generations, and two drained samples including the effect queue and canonical delivery.
Sparse positive probes alone cannot establish publication. A timeout or an incomplete audit is a miss.

Use `REZICS_CAPACITY_WRITES=1` for the independent signed writer and publisher control, with
`REZICS_CAPACITY_RATE=5,15,105`. This earns no mixed throughput credit. Set
`REZICS_CAPACITY_POPULATION` to seed additional signed originals and verify their physical publication
before the offer. Allocate a longer remote deadline for a large population. Record
`KERNEL_CHECK_CAPACITY_BUFFERS=1` separately for 256 MiB of shared buffers. Diagnose planning,
execution, WAL and block costs with `KERNEL_CHECK_STATEMENTS=1`. Use `REZICS_CAPACITY_COSTS=1`
with one, two or four listeners to capture lease and query intervals. On the durable
256 MiB fixture this also enables `track_wal_io_timing` before any client connects.
Use the `wal` entries in the three table snapshots to compare WAL writes and syncs
by backend type and context. Check timing, reset timestamps and increasing counters
before differencing. The client aggregate includes writers and relay work. Allow
for delayed statistics at the end of the offer and report the drained delta too.
The same cost capture includes optional [serving thread samples](../../docs/development/performance/listener-overlap.md#measure-the-serving-thread).
After drain the diagnostic matches the original creation IDs against the private
Link holders and active Subject writer. The resulting `settlements.json` counts the
retained receipts and their intersection. Retained coverage is a work observation.
Only the independent publication observer can verify actual index visibility.
Use a separate run for
`REZICS_CAPACITY_PROFILE=1`. The cost fixture uses the same listener planner, shared ingress
budget, pool policy and drain as the stock CLI. Its supervisor loads no serving graph.
Set `KERNEL_HTTP_POOL_POLICY=separate` to reserve a quarter of each listener's sessions for
write work and a quarter for search. The default is `shared`. Keep this setting and the
aggregate session count fixed across the two write controls. Older traces leave the policy
unrecorded, including the isolated listener prototype.
Use `REZICS_CAPACITY_PLACEMENT=subjects` with four listeners and shared
local pools to exercise the [single-address Subject dispatch](../../services/kernel/src/http/subject-dispatch.ts).
The native issuer still has one origin. Diagnostics charge work to the
executor that actually entered the mounted app. Keep the public timings
and refusals, including any loss in transit. The default placement is
`shared`. During setup a ready index must also have a caught-up Links
consumer before the first reference request. This check does not change
the publication deadline or recover a stalled Link receiver.

To measure another admitted [Subject split](../../services/kernel/README.md),
set `REZICS_CAPACITY_HTTP_PERMITS`, `REZICS_CAPACITY_SUBJECT_WRITERS` and
`REZICS_CAPACITY_SUBJECT_QUEUES`. The last two require Subject placement.
When no custom queue split is specified, the fixture keeps its aggregate
32-place limit. The host applies the ordinary listener planner. Each score
and proof records the requested total permits and the planned worker budgets,
including per-entry transfer bounds and the shared body allowance in slots.
These are ceilings. Use separate observations to measure occupied positions.
The 240 signing accounts in a run with `REZICS_CAPACITY_WRITERS=240` are
independent of the number of active writers.

The default fixture has 100 signed writers. Set `REZICS_CAPACITY_WRITERS` from 1 to 400
to size the contributor population independently of the HTTP session budget. A sustained
105 writes/s over 60 s would cost each of 100 new accounts 63 writes, above its
[30 per minute budget](../../services/kernel/src/access/write-rate-budgets.ts).
Use at least 210 writers plus headroom for setup and adjacent arms when testing
that rate. Preserve ordinary rate enforcement. Record any change in population
and `KERNEL_WORKER_POOL_SIZE` as independent controls. `KERNEL_WORKER_RELATION_SESSIONS`
is a subset of that total. Compare shared and separate execution at the same
total, HTTP session policy, population and offer. Both values appear in every
new proof. Use cgroup CPU, the physical publication audit and checkpoint debt
for a separate relation thread. Leave `REZICS_CAPACITY_WORKER` unset there
because the preload sees only the main scheduler. The per-owner grant and
worker cost reducers reject such partial observations.

To isolate writer collisions, set `REZICS_CAPACITY_REPAIR_ORDER=ABBA` or
`BAAB` on the disposable fixture with `REZICS_CAPACITY_WORKER=1` and the
shared executor. Follow a warm-up with four identical offers. For example,
use `REZICS_CAPACITY_RATE=65,105,105,105,105` with `REZICS_CAPACITY_WRITES=1`.
The four diagnostic offers route Subject increments to four (A) or sixteen
(B) rows. Keep all sixteen rows in every repair and activation witness. The
test changes the same procedure before each offer, even across equal widths.
It stops on missing drain. Use a second series with reversed order to check
position effects. These offers receive no capacity credit. Every proof
retains the order, ordinal and width under `repairTrial`. The warm-up uses
the installed procedure and records a null width.

Read `visits.json` by zipping `fields` with each row. Rows are grouped by one-based
`listener`. Use `at` to compare overlapping requests. `listeners` accounts for every
listener, including idle ones. Each reports row and data session counts. The harness
publishes only after a clean group exit and verification of every private fragment's
identity, row count and digest. Missing or partial traces fail attribution.
An early or unsuccessful listener exit writes only `visits.json.failure` for this
diagnostic. It records exit status and signal, then each listener’s last
`stage/rows/opened/closed/bound` snapshot in ordinal order. A missing or unrepresentable positive 32-bit session
ordinal, more than 8,192 backend leases or more than 256 rank decisions within a
visit fails the seal. Long visits keep all checkouts in order in bounded 256-entry
pages, including repeated uses of the same data session.
The snapshots contain no worker logs. A simultaneous capacity failure remains a
separate error.

`grants` counts acquisitions by lane and stage, including returns. `refusals` counts
failed scheduler attempts and pre-verification Normal capacity checks by lane, stage
and reason. A retry can recover these. `rejection` records a final HTTP admission
refusal, including an original writer refused before it requests Normal. A failed
credential can hold a Bearer grant. A collapsed request can have no grants or rank `decisions`. Keep the
request status alongside both. For each Create, `command` records disjoint phases
including admission before the first attempt. `backends` lists anonymous data session
numbers in checkout order, unique within the run by assigning each listener its own
residue modulo the listener count. Lease and SQL intervals end at response return
and can overlap command phases. Compute
totals separately for completed and refused requests. Repeat without attribution tools
for the acceptance run.

For new signed Create captures, `conflicts` groups SQLSTATE `40001` by the reported
reason and detection site. The first observation charges all connection time since
request entry. Each later one charges only the increase since the preceding failure.
This includes preceding reads and may include the previous rollback. It excludes
connection time after the last observed failure. These intervals partition a prefix
of the paid visit. They cannot identify the full dependency or predict the time
saved by avoiding a retry. Use `parallel_service.py conflicts series=PATH` for
site counts and connection time by final HTTP status. The ordinary listener
reduction separates successful visits with zero and positive serialization errors.

For a priced listener, `parallel_service.py ranks series=PATH` groups the visits
that report public rank reuse and all remaining rank traffic. A paid visit has
positive connection time. When a visit finishes a named rank statement,
`rankClock` records its call count, client duration and milliseconds since
the existing database disclosure clock, summed across calls. This sample is
inside the statement. The remaining interval can include further execution,
reply transport, scheduling, parsing and millisecond clock error. With
`KERNEL_CHECK_STATEMENTS=1`, compare top-level PostgreSQL planning and
execution only after checking counts and counter continuity. The server
interval includes setup probes and drain. Listener cohorts use visit start
in the offer. Retain boundary differences and avoid attributing their full
difference to a particular thread.

Run `parallel_service.py handoffs BASE=PATH OTHER=PATH` with the same
duration, rate and listener count. The first series supplies the baseline
arrival and service clocks. `rankRoster` counts the actual participants
reported by each successful reuse. The sum of reciprocal sizes excludes
peers outside the window and peers without reuse. An eviction in
`pg_stat_statements` leaves the separate listener clock available while
invalidating that arm's database price.

Run `admission_observations.py tails LABEL=PATH` for per-role listener
latencies or `placement` for the writer decisions. The latter distinguishes
nearby heads from actual starts, direct starts, queue passes and refused
visits with no placement. It contains no key or partition number. These
are scheduling observations, never a substitute for the actual retry
count or the complete useful journey.

Use `admission_observations.py room LABEL=PATH` to inspect full queues.
This disposable listener captures occupancy synchronously at the reservation,
capacity check or acquisition. Retain the sample only for a matching terminal
HTTP 503. Count Normal grants, queued requests, continuations, followers,
funded returns and other waiters separately. A just-issued grant may still
await its first callback. Charge that permit as unknown. Rows with no
sample can include a producer stopping at its own share before asking the
scheduler. Keep those refusals in the denominator. Each counter sums the
occupants seen at rejection, so repeated arrivals can see the same job.
Divide by sampled refusals for a conditional mean. Use the full listener
timeline for time averages.

On a matching check-host slice, `samples.json` records cumulative `cpuUs` for the complete run,
the application scope including the issuer, and the bound PostgreSQL container. Compare deltas
on the same interval, retain the sampling offsets, and count the application and database
as parts of the total. Remaining service includes the search engine and any other children.
An absent sample cannot establish CPU capacity.

With a unique run label, `REZICS_CAPACITY_WORKER=1` loads the
[publisher sampler](../../services/kernel/test/performance/support/native-publisher.mjs)
only in the disposable worker. One record per second in `publisher.ndjson` contains
process CPU counters and aggregate completed PostgreSQL and transport intervals.
For SQLSTATE `40001`, `sites` partitions the count by the reported dependency
or concurrent change and a bounded statement or routine category. Unknown
causes remain explicit. These are detection points. The failed operation may
have read the conflicting row earlier. No SQL or error text is recorded.
The `grants` section integrates time across sampling boundaries for active homes,
page receivers, parked transports and completed calls awaiting a turn. The
`visibility` and `readmit` states also yield ordinary admission. Divide the sum
of active and page milliseconds by interval length to estimate occupied slots.
Charge work to the scheduling context that submitted it. The `other` bucket includes
shared discovery, unlabelled maintenance and workflow activity. Concurrent waits
overlap. A bulk count measures newline-delimited frames, including metadata.
Keep this diagnostic separate from the uninstrumented launcher.

Reduce a returned directory with
`python3 -B docs/development/performance/models/window_service.py series=PATH`.
The joined 15-second count requires both observations of the same durable event.
The elapsed rate includes sampling and drain through the final observation.
Publish any missing arms or incomplete runs alongside the reduced rows.
When the publisher sampler was enabled, run
`python3 -B docs/development/performance/models/publication_work.py series=PATH`
on the same directory. This charges worker calls, CPU, SQL conflicts and
original events through the last observed sample. Compare these with the
[fixed proportions and joint observations](../../docs/development/performance/unified-capacity.md#can-reads-acknowledged-originals-and-both-indexes-keep-up-together).

For separate controls on the same installation, set
`REZICS_CAPACITY_ARMS=read,write,mixed,mixed,mixed` alongside
`REZICS_CAPACITY_RATE=900,105,120,300,1000`. Supply one arm for each rate
and omit `REZICS_CAPACITY_WRITES`. The `book-reads` control keeps the 15 exact
Details and three complete two-page visits with linked Detail in each 18 originals.
It admits no writes or publication probes. The native census must remain empty.
Its publication verdict is null. The separate `create-only` control uses the
same keyword and quantity as mixed originals. Neither control can earn credit
for mixed service. Report their order, earlier births and cold costs with the
results. An isolated pass may still fail when the two loads share resources.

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

Home requires a ready Discovery lane and exactly 20 distinct, nonempty IDs. A degraded HTTP 200
still fails the original visit. The `wrong_result` detail separates a preparing or unavailable
lane, an unexpected source state, the wrong width, a missing ID and a duplicate ID. Only fixed
categories enter the metric tags.

```sh
mkdir -p .temp/performance
psql "$DATABASE_URL" -XAt -v ON_ERROR_STOP=1 -f scripts/performance/public-read-fixture.sql > .temp/performance/public-reads.json
KERNEL_URL=http://127.0.0.1:4100 PUBLIC_READ_FIXTURE="$PWD/.temp/performance/public-reads.json" \
  k6 run --quiet --no-usage-report scripts/performance/public-reads.js
```

The default run offers twelve journeys per second for sixty seconds with 32 VUs. It rotates Home, a subject,
its composed page, a kind filter, text search and a two-page cursor walk. Once through the fixture, it changes
language preference. Set `PUBLIC_READ_RATE`, `PUBLIC_READ_SECONDS` and `PUBLIC_READ_VUS` to vary the load.
Each journey must return its expected content. Every request class must stay under `PUBLIC_READ_P95_MS`
(default 100 ms), with zero dropped iterations. The valid-journey latency measures complete, correct results and includes both calls
for pagination, which has twice the single-request budget.

## Overlapping published Search pages

On an isolated, ready native Kernel database and index, run
`bun scripts/performance/discovery-pit-overlap.ts REFERENCE.json` with the ordinary server
environment. The command starts a loopback Kernel and a forwarding OpenSearch proxy. Supply
the physical Discovery index, raw query and language order as `physicalTarget`, `text` and
`languages`. Supply the page `limit`, the exact `total` (more than one page), and `keys` for
the first two pages in independent rank order. Each key is an array containing owner, kind,
numeric route and ID. The test holds the first physical PIT opening while an identical request
completes, then follows both returned cursors and checks their orders.

### Full first page at exhaustion and with eligible lookahead

Run `bun scripts/performance/discovery-page-boundary.ts` after the scored window on
the disposable registered A capacity stack. The script uses `KERNEL_URL`,
`DATABASE_URL`, `KERNEL_DATABASE_CONTAINER` and the Book writer in
`CAPACITY_STATE/actors.json`. The HTTP pool must use the application name
`capacity-http` and have no other foreground traffic during the check.

The check creates two Books with the same unique title. A wider anonymous read
checks the published order after each create. It then compares identical one-hit
requests, the complete first key, the cursor, and the next page's key and EOF.
Transactionally installed row triggers count committed HTTP changes on Search's
public-filter tables. The check removes its observation schema and stores the
counts, HTTP outcomes and Book IDs in `CAPACITY_STATE/full-page.json`. The query
has no aggregate count. Run count confidence and its final currentness checks on
their own admitted shapes.

## Search worker capacity receipts

Inspect the registered host's route-level capture offline (not the k6 aggregate report):

```sh
node scripts/performance/search-worker-receipts.mjs <capture.json> ordinary/create-100 rebuild/create-100
```

Foreground successful responses, distinct durable commits, active-generation native settlements and non-serving
generation progress are different measurements. The summary labels a generation active only at the observed edges;
it does not claim uninterrupted ownership, an acknowledged client read, or empty backlog. In particular, compare
the interior sampled rates and their interval separately from whole-window counters that include startup transients.
A routing-authority/certificate mismatch makes an absent visible result unsuitable for attributing relay lag.
The diagnostic does not accept freshness: the route-level aggregate lacks individual exact subject IDs, complete
route observations, and the serving authority's qualification.

An ordinary Subject capture can supply an `ordinarySubjectQueue` object alongside those aggregates. Use one clock,
one `consumer` and one physical `incarnation` per `intervalMs` window. Captures without these observations report
the field as `null`.

- `books` identifies each original by `id`, `home`, and `birth` (`epoch` and decimal-string `position`). Include
  `durableAtMs` only when the durable enqueue boundary is observed. `core.outbox.recorded_at` records transaction
  start, and a client ACK can arrive after commit. `enqueueBracketMs` preserves a request-to-ACK bracket for a
  fresh publish. The readout leaves exact age unknown when only a bracket is available.
- For `settlement`, supply `atMs`, `id`, `home`, `incarnation`, `epoch`, decimal-string `sourcePosition` and
  `physicalVersion`, and the exact native `visibleTransactionId` and `settledTransactionId`. The capture must verify
  the original intent with a matching physical readback. For `checkpoint`, independently supply `atMs`, `consumer`,
  `home`, `epoch`, and decimal-string `position`. Use `timing: 'first-observed'` for an `atMs` captured after a
  positive read. The readout preserves that frontier and leaves exact age unknown. The two frontier observations
  can arrive in either order.
  An authoritative negative read on the same clock can supply `previousNegativeReadStartedAtMs` for that frontier.
  With an in-window enqueue bracket, `durableToSettlementBoundsMs` and `durableToCheckpointBoundsMs` independently
  report an age range. The lower bound subtracts the enqueue bracket's end from the negative read's start and floors
  at zero. The upper bound subtracts the enqueue bracket's start from the positive observation's end.
  The installed fixture observes checkpoint ownership, epoch and reset revision in one query. It omits the lower
  timing bound across a lineage change, disappearance or rewind.
- A Book's `phases` can include `{ state, intervalMs }` spans for `ready` (eligible and unclaimed), `backoff`
  (an observed off-grant wait with a definite retry boundary), and `processing` (after actual grant). Leave gaps
  when polling or clock alignment prevents classification. Overlapping recorded spans fail validation. A censored
  Book retains its observed phase times and has no full lifecycle age.
- `readiness` contains `{ intervalMs, homes }` spans with continuous evidence of the distinct ready, unclaimed homes.
  Include `homes: []` for an observed empty queue. The readout allocates time to zero, one, two, three or more, and
  unobserved time over the full capture window. Isolated scan snapshots do not establish an occupancy span.
- An isolated ordinary runner can record `observeSubjectSchedule` events as `scheduleObservations` in the same queue
  capture. Preserve their order and sequence, including events for other Subject consumers. The readout constructs
  scheduler-observed ready spans between successive edges, and reports complete claim/release pairs as
  `observedGrants`. `observedReadyWaits` reports elapsed time from the first continuous observation of a home at
  the claimed head to its claim, including claims whose release goes unobserved. A change in scan head starts a
  new observation. A gap or scheduler replacement ends coverage. `reset` ends ready coverage while admitted grants
  can still drain. Use explicit `readiness` spans only for disjoint time coverage. A scan head or a successful
  grant does not establish an exact Book's enqueue, settlement, checkpoint, or retry deadline.
  A `parked` release ends its active grant. A linked resumption starts a fresh grant without a ready wait.
  `observedParkedWaits` retains complete off-grant spans whose home and grant sequence match. Any gap, reset,
  or scheduler replacement across the span censors it. These spans can include time waiting to reacquire a grant.
  In the installed outcome fixture, enable `observeSubjectSchedule` and read `workerStats.subjectSchedule` as a
  bounded snapshot. Its `events` are the raw observations and `dropped` records evicted events. Keep each worker
  process in a separate capture window around a restart. Its `sampledAtMs` uses that process's local monotonic clock.

Only compare queue ages and rates for matched capture windows and workload. This optional readout reports observed
intervals and custody frontiers. Sustained throughput still requires the comparable native workload.

An optional `ordinarySubjectCohort` compares consecutive complete cuts of a fixed Book roster. Each cut carries the
same run, clock, workload, release, consumer, physical incarnation and checkpoint reset revision. Every Book keeps
its home and active epoch. Record unborn members explicitly and use null for a frontier whose absence was verified
for that Book. An inconclusive read leaves the cut incomplete. Capture the read start and end with the same monotonic
clock. For a common native cut, bind the roster to one PostgreSQL snapshot, verify exact visible physical versions,
and require the relevant native rows to agree on both sides of that physical read.

The summary counts newly born, newly settled and newly checkpoint-covered Book IDs independently. An edit or a
later version of the same confirmed Book adds no new member. Every comparable pair also reports
`outstandingCheckpointWork`. A Book born by the first cut and still uncovered at the next is outstanding for at
least the interval from the first read's end to the next read's start. The result counts those Books and distinct
homes under the unchanged checkpoint lineage. That work can include homes that are claimed, waiting to retry,
or otherwise ineligible. A zero lower bound leaves the rest of the queue unknown.

Fault-injection cuts omit rates. A steady window with comparable cuts can report bounded per-second rates by
dividing each count by the longest and shortest possible elapsed time. A sustained-throughput result also
requires comparable offered load and continuous eligible backlog over the measured interval.

The installed finite drain freezes eight ordinary Book requests before sending any. The paused worker leaves
that fixed roster durable and uncovered at the opening cut. A later cut requires exact settlement and checkpoint
coverage for every member after resume. The receipt includes the actual home distribution and the request and
resume brackets. Each Book's age bounds use the paused negative cut and its first qualified positive cut for
each frontier independently. Finite-drain cuts report frontier counts and omit rates.

The private fixture supervisor reads the frozen request roster before submission, after the first four Books,
and after all eight. It scopes each lookup to the actual fixture editor, command, home and encoded receipt key.
An admitted slot requires the receipt's Book and the exact native birth event at the receipt position. A slot
with no receipt is recorded as unborn. A present receipt that lacks matching birth evidence makes the roster
unavailable. The returned roster carries no receipt-key material. Its observation brackets stay on the fixture
clock alongside the separate public response brackets.

The finite-drain receipt samples the same worker through the supervisor before the opening cut and after the
closing cut. Each sample carries its own worker timestamp and the caller's request-to-return bracket.
`workerClockEnclosure` reports the outer interval on the worker clock only when request order brackets the
whole cohort window and both samples identify the same worker. This interval may include time outside the
cohort window. It establishes neither a clock conversion nor continuous scheduler coverage.

The installed recovery test returns a JSON receipt through the admitted check's artifact stage when that stage is
available. Its three windows keep Book observations on the fixture clock and schedule observations on each worker's
own clock. Its fault-injected cohort includes only the three named Books, with one cut while recovery is held and
one after settlement. It records the evidence and timestamps for that roster without reporting a rate.
In the raw replacement schedule, `independentGrantWhileProofHeld` bounds confirmed overlap from the worker's
first sample of the parked proof through the independent grant's read release. The independent grant must cover
its Book's birth. The proof connection and contiguous scheduler session must persist through that release, or
the overlap is null. This interval uses the replacement worker clock. The two durable Book frontiers remain on
the separate fixture clock, and this witness cannot measure off-grant retry wait.

```sh
node scripts/performance/search-worker-receipts.mjs <receipt.json> \
  installed-book-observations interrupted-subject-schedule replacement-subject-schedule
```

For the finite-drain receipt, select `installed-book-observations` and `finite-drain-subject-schedule`.

The installed paced-write case keeps the worker running. It warms up two fixed Book slots, then offers twelve
ordinary writes at planned 100 ms offsets with at most four requests outstanding. The ledger retains actual
send and completion offsets, request failures, and offers skipped at the limit. The plan itself supplies no
service rate. Select `installed-book-observations` and `paced-subject-schedule` to inspect its receipt.

Paced cuts bracket the native and engine read with the entire planned receipt roster. A change in that vector
leaves the cut unavailable. The terminal roster provides the identity of a Book that was unborn in an earlier
cut. It supplies no earlier birth, visibility, checkpoint, or owner evidence. The reader emits comparable
frontier counts only for complete fixed-roster cuts, while the raw receipt preserves missing cuts and
unresolved slots. The worker-clock enclosure still requires same-worker samples outside the cut brackets.
`paced-writes` omits rates.

The paced admission readout matches the ordered plan and actual offer ledger to the opening and terminal
native rosters. `ordinarySubjectAdmission` reports planned and attempted writes, checked public acknowledgements,
native admissions, skips and failures independently. A failed request can still have a durable birth. Retain
the actual offsets and admitted home distribution when comparing two runs. Warm-up Books do not enter those
counts. A failure without a retained response supplies no HTTP request or response timestamp for comparison.

The raw paced schedule can contain a worker sample after the first interior native cut and another before
the second. This places the worker-clock interval inside the time between the cuts without converting clocks.
`ordinarySubjectBookBacklog` associates a waiting home with a Book only when the earlier cut already records
its exact birth, the later cut still shows an uncovered checkpoint on the same lineage, and the scheduler
scan covers that birth position. Separately report observed active-grant time and portions without a qualifying
trace. Each histogram span contributes to one bucket for its known lower bound. A zero Book-backed bucket
leaves other ready homes outside the evidence. A reset, missing edge or unbracketed interval cannot establish continuous evidence. These observations
corroborate pending scheduler work. They do not prove that every waiting Book can pass its writer gates, that
all worker slots were available, or that the load supported sustained capacity.

To evaluate a worker change, first restore the same verified publication under the serving routing authority.
Compare ordinary and ordinary-plus-rebuild windows on that input, then compare candidate and unchanged control
within each mode. Keep foreground dispatch, ordinary workers, offered mix and durability fixed. Measure live
obligation age and settlements by generation, separately track bounded rebuild progress, and correlate WAL waits
with each lane. Do not credit ready/shadow settlements as serving progress. Count an exact newly committed title
visible only when the real scoped Search and Discovery APIs each return the expected ID. Preserve the native
Search publication and ACK tests, including restart, partial sink response and visibility-fenced ACK. Do not
promote a scheduling change if it improves foreground throughput by starving live delivery or rebuild.


## Reviewed paired mixed qualification

Use a common published seed and a fresh writable PostgreSQL and OpenSearch copy for each cell and release. The paired storage owner checks the physical targets and release before the serving callback, then checks the same source and store lifetimes on return. Two arms compare baseline and the combined release. Four arms additionally attribute the changes to each owner. Matched reopens (private file `.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/release-integration/paired-search-book/matched-reopen/README.md`)

Before setup creates its readiness Book, the reviewed issuer checks the actual 72-query corpus, ordered actors, Detail digests, Search rank vectors, Definitions labels, cell parameters and the arm's source and archive against the independently reviewed inputs. The HTTP schedule, individual response grading and publication probes come from the original issuer. Reopened data, normally issued sessions and independent answers covering the scored interval must all belong to the measured release. Reviewed issuer and real k6 checks (private file `.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/release-integration/paired-search-book/reviewed-issuer/README.md`)

Record durable Book births, physical settlements and first covering checkpoints separately for each publication lane. Include earlier Books still pending at the start. Reconcile opening debt plus births minus first covers with closing debt and retain the whole-window age evidence. A growing checkpoint queue fails publication even if every Book settles during the subsequent drain. Bind each lane to its own physical target, epochs, run and observed cuts. Unknown timing or a missing lane leaves the run unqualified. Joint grader and controls (private file `.temp/handoffs/serving-acceptance-2026-11-30/create-entry/joint-cohort-continuation/README.md`)

The paired delivery kit (private file `.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/release-integration/paired-search-book/paired-delivery/README.md`) combines the verified source transfer, the read-only four-request opening and the native lane collectors. Its full-cell launcher records k6 ACKs in JSON. The default k6 logger's prefix is incompatible with the existing native birth auditor. Retain the per-capture report and matching ACK log through drain.
