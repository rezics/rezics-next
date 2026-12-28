# Measure Book capacity and publication

[Capacity workloads](README.md)

Use the [mixed API setup](mixed-api.md) for the population and the [publication criteria](../../docs/development/performance/product-serving.md#score-one-offer) for each visit.

## Ordinary Book journeys under mixed traffic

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

## Native Book capacity run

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
For a separate WAL comparison set `REZICS_CAPACITY_WAL_COMPRESSION` to `off` or `lz4`
on the durable 256 MiB fixture. Run both orders on fresh deployments with identical
inputs. Compare the same window at the same population age. Check the effective
settings. The usual sampler includes insert position, cluster WAL and checkpointer
counters in `samples.json`. Keep a separate label per deployment.

```sh
python3 -B docs/development/performance/models/capacity_service.py --wal first="$result"
```

The report checks resets, overlap and settings, then separates the gaps from
each arm's first sample through drain. Compare `nearest_` for the offered interval
and `drain_` for the tail. Keep the signed boundary offsets. A missing tail stays
blank. Per-birth costs include probes and require a stable drain. Published WAL
can lag insert position. Neither series proves throughput or recovery time.

For a separate matched I/O comparison, set `REZICS_CAPACITY_PG_IO=1` on both
deployments. The existing sampler reads only the database unit's `io.stat`.
Use `--pressure` to compare charged read and write bytes and requests through
the offer and drain. Ambiguous devices, missing samples or resets leave the
four fields blank. A database buffer miss need not reach the block device.

For a separate checkpoint comparison set `REZICS_CAPACITY_MAX_WAL_SIZE` to
`256MB` or `1GB` and set the same explicit compression in both arms. This
changes the disposable database's soft WAL target, not the shared buffer
budget. Allow for additional disk use and recovery work. The three table
snapshots include `activity` with per-relation block reads and hits, backend
I/O, reset times and, when available, distance from the latest checkpoint's
redo position. Match objects by OID within one deployment and check reset
times before differencing. Report missing or replaced objects separately.
Reads can hit the operating system cache. Do not attribute cluster WAL to
an individual table or infer recovery time from the redo distance.

Use the `wal` entries in the three table snapshots to compare WAL writes and syncs
by backend type and context. Check timing, reset timestamps and increasing counters
before differencing. The client aggregate includes writers and relay work. Allow
for delayed statistics at the end of the offer and report the drained delta too.
The same cost capture includes optional [serving thread samples](../../docs/development/performance/product-serving.md#measure-the-serving-thread).
After drain the diagnostic matches the original creation IDs against the private
Link holders and active Subject writer. The resulting `settlements.json` counts the
retained receipts and their intersection. Retained coverage is a work observation.
Only the independent publication observer can verify actual index visibility.
Use a separate run for
`REZICS_CAPACITY_PROFILE=1`. The cost fixture uses the same listener planner, shared ingress
budget, pool policy and drain as the stock CLI. Its supervisor loads no serving graph.
Set `KERNEL_HTTP_POOL_POLICY=separate` to reserve a quarter of each listener's sessions for
write work and a quarter for search. The default is `shared`. Keep this setting and the
aggregate session count fixed across the two write controls.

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
saved by avoiding a retry. Use `python3 -B docs/development/performance/models/parallel_service.py conflicts series=PATH` for
site counts and connection time by final HTTP status. The ordinary listener
reduction separates successful visits with zero and positive serialization errors.

For a priced listener, `python3 -B docs/development/performance/models/parallel_service.py ranks series=PATH` groups the visits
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

Run `python3 -B docs/development/performance/models/parallel_service.py handoffs BASE=PATH OTHER=PATH` with the same
duration, rate and listener count. The first series supplies the baseline
arrival and service clocks. `rankRoster` counts the actual participants
reported by each successful reuse. The sum of reciprocal sizes excludes
peers outside the window and peers without reuse. An eviction in
`pg_stat_statements` leaves the separate listener clock available while
invalidating that arm's database price.

Run `python3 -B docs/development/performance/models/admission_observations.py tails LABEL=PATH` for per-role listener
latencies or `placement` for the writer decisions. The latter distinguishes
nearby heads from actual starts, direct starts, queue passes and refused
visits with no placement. It contains no key or partition number. These
are scheduling observations, never a substitute for the actual retry
count or the complete useful journey.

Use `python3 -B docs/development/performance/models/admission_observations.py room LABEL=PATH` to inspect full queues.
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
[fixed proportions and joint observations](../../docs/development/performance/product-serving.md#score-one-offer).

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
