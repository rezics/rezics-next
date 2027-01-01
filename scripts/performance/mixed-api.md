# Compare a mixed API workload

[Capacity workloads](README.md)

Use an isolated test environment. The workload creates records. Keep the same starting data, actors and ordered requests in each arm.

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

Generate the synthetic Book and Person roster once before cloning the populated state.
Keep each Book ID and response digest bound to the original input. Reusing the journal
with a different fixture must stop before any more writes.

For the optional strict mixed latency comparison, set `MIXED_P95_MS=100` on the same unchanged
workload. This is a shared diagnostic budget for all request classes, not a replacement for the
[separate capacity, interactive and publication criteria](../../docs/areas/performance.md#acceptance).
It requires each operation to return correct results within the budget.
Under `operations`, `arrivalBudget.withinBudget` counts correct responses below that duration that also
finished inside the load window. `missedBudget` includes every other offered slot, including requests
that never started. The denominator follows the fixed plan including its partial final cycle. The executor may offer
an extra slot at the cutoff. No such slot contributes a completion. `meetsP95` requires at least 95% of those slots
to qualify. The report also includes latency distributions for all responses and for successful responses.
The workload enforces correctness, dropped-iteration, throughput and visibility thresholds independently.

Each operation reports `arrivals` with planned, dispatched, completed, unissued, unfinished, correct,
failed and timed-out counts. Timeouts are included in failures. Correct completions through drain
per second are diagnostic only. Use `successfulRps` for in-window credit. `dispatchDelayMs` measures
time waiting to issue and `serviceMs` measures time after dispatch. `latencyMs` starts at the due
time. An executor drop makes the exact dispatch schedule unresolved. Discard timing claims for
that offer even when observed calls were fast. The native Book report also counts misses and
arrival tails for First, Next and linked Detail against every scheduled Search, including when
an earlier step failed. The publication and queue samples remain independent.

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
previous title. Keep the complete scoring population, including unclaimed works. An identical
import can allocate new UUIDs. Freeze requests for each new catalogue against an independent
reference. [Which visits count](../../docs/development/performance/product-serving.md#which-book-visits-count)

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

The verifier accepts zero discarded physical hits and at most 20 returned keys on each query. For queries with excluded candidates or a nonexhausted first page, retain an independent reference that accounts for every predecessor that can affect the result. An older returned list used as an inclusion filter can silently omit a newly eligible higher-ranked work.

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
`MIXED_SECONDS=20` for a 20-second comparison. First use the reviewed read-only opening to confirm that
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
leaves the corresponding rate or age open.

## Reviewed paired mixed qualification

Use a fresh writable PostgreSQL and OpenSearch copy of the same published seed for each
release and cell. Confirm the physical targets, source revision and lifetime of both stores
before and after the workload. For an interaction, compare each independent change and
their combination against the same baseline.

Before creating a readiness Book, verify the ordered actors, query corpus, Detail digests,
Search rank vectors, type labels, configuration and artifact against the independent reference.
Use JSON for k6 acknowledgements so the native auditor can parse them.

For each publication lane, reconcile pending Books at the opening, new durable births, first
covering checkpoints and the closing backlog. Retain physical settlements and visibility age
separately. A growing backlog fails publication even if the HTTP responses meet their target.
