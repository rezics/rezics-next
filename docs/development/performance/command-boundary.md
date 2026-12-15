# Which part of a signed creation still serializes?

The [dispatcher comparison](parallel-diagnosis.md#the-dispatcher-separated-writers-most-conflicts-remained)
and [writer rate decomposition](models/writer_rate.csv) separate occupancy, unretried
cost, retry excess and other checkouts. This cut follows the unretried command
to its physical dispatch. Keep the [product test](../../goals/performance.md#acceptance)
and [publication clocks](models/window_service.py) for acceptance.

## Four write sessions

At 100 durable responses/s four sessions can supply **40 ms per response** at
full occupancy. The [measured series](models/command_boundary.csv) use two listeners,
16 HTTP sessions with four reserved for writes, and 18 worker sessions. Each
database accumulated prior arms. The first two offers were writes only, then
mixed arrivals including ranked visits and their selected destinations.

| Offer on A | Timely writes | Clean 201s | Held ms | SQL union ms | SQL sum ms | Clock + Access ms | Body ms | Commit ms | Gross held ms per timely ACK |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Home, 105 | 4,909 | 3,862 | 26.41 | 23.63 | 88.39 | 3.06 | 18.37 | 2.08 | 34.57 |
| Home, 600 | 3,259 | 2,613 | 43.05 | 40.06 | 143.81 | 4.99 | 27.79 | 4.50 | 54.14 |
| Home, 1,000 | 2,980 | 2,389 | 48.47 | 45.48 | 160.90 | 5.99 | 30.13 | 4.97 | 63.90 |
| Wake, 1,000 | 2,549 | 1,963 | 54.86 | 51.53 | 181.94 | 7.08 | 34.00 | 5.14 | 73.45 |
| Paid handoff, 1,000 | 3,161 | 2,438 | 42.79 | 40.04 | 141.68 | 5.06 | 26.97 | 4.69 | 57.74 |

The middle columns average 201s with zero observed serialization, deadlock
or command retries. At Home 1,000, 2,387 of these used exactly 24 calls. Each
[listener](../../../scripts/performance/native-listener.mjs) counts checkouts
through release and each query from invocation to settlement. The union
removes overlap inside the request. A queued query can spend much of its time
behind a sibling. The residual 2.99 ms includes held application work. The
union itself includes scheduling, transport and callbacks as well as database
time. The [phase clock](../../../services/kernel/src/command/timing.ts)
partitions elapsed time independently. Do not add it to either SQL measure.

The final column charges all checkouts from writer requests starting during
the offer, including probes, retries, late responses and failed requests,
against the issuer's timely durable responses. Unfinished holds and the union
stop at the response. Suppress the gross SQL sum when any query remains
outstanding. The populations can differ. At Home 1,000 the issuer recorded
2,980 timely acknowledgements and the listener observed 3,001 responses of
201. With all attempts the body alone costs 40.14 ms per timely response.
At fixed conditions, replacing the entire gross charge with the clean mean
and then making both pretransaction phases free would still cost 42.48 ms.
Removing the whole gap outside outstanding calls would save only 2.99 ms
on the clean path and could overlap those savings.

Time within an offer also matters. Home 1,000 fell from 56.34 to 45.30 ms
of clean service between the first and last quarters. Home 105 rose from
25.50 to 27.46 ms. During those full offers PostgreSQL averaged 4.71 and
4.53 cores, respectively, while the listeners averaged 1.66 and 0.78.
The share of time with at least one runnable task stalled for CPU was 41.1%
and 26.4%. Peak summed pending counts across five publication and relay lanes
were 407 and 1,885. These are concurrent queue observations, with possible
overlap between lanes. There is no per-worker CPU counter in these captures.
Neither a smaller queue nor a higher mean proves which process delayed a writer.

## Nine client exchanges for 24 calls

A disposable observer extended the existing
[signed Book home case](../../../services/kernel/test/semantic/book-create-home.test.ts)
at `69d26305d3631` on C. The mounted handler ran without an external HTTP
socket or publication workers. It used the native Access implementation with
the fixture's four signing accounts, live rate counters with a high ceiling,
a shared keyword, a quantity and one extra label every fourth original.
With durable PostgreSQL, 256 MiB of buffers and statement profiling, run 12
warmups then 96 originals at width one followed by 96 in groups of four.
All returned 201. The case still checked independent receipt replay,
rollback on failed coverage and denial after grant withdrawal.

For each client observe monotonic invocation time B and the driver's incoming
`ReadyForQuery` event R in FIFO order. For the complete 24-call path sum
`Rᵢ − max(Bᵢ, Rᵢ₋₁)` as incremental occupied time and
`max(0, Bᵢ − Rᵢ₋₁)` as the gap before that call. Start the first call at B.
Every included query settled at or after its observed reply. No extra
statement or server clock probe ran inside a command.

| Client sequence | Calls | Already outstanding predecessor | Width 1 incremental ms | Width 4 incremental ms |
| --- | ---: | ---: | ---: | ---: |
| Account, rate, active release | 3 | 0 | 0.873 | 1.393 |
| Clock, account, inverse | 3 | 2 | 0.436 | 0.467 |
| Global existence and grant | 2 | 1 | 0.481 | 0.454 |
| Home lock, begin and transfer | 3 | 2 | 0.263 | 0.296 |
| Receipt with conditional opening and enrollment | 2 | 1 | 1.489 | 1.617 |
| Ordered installation through canonical coverage | 10 | 9 | 8.499 | 9.479 |
| Commit | 1 | 0 | 9.167 | 7.288 |
| Total | 24 | 15 | 21.208 | 20.994 |

The widths yielded 96 and 73 complete 24-call paths. At width four 23
successes used longer paths and the server recorded 34 rollbacks. Between
the first invocation and final reply, gaps totaled 2.74 and 27.29 ms.
Width four paid 25.27 ms between account and rate alone, including writer
admission before the transaction. The widths share a growing database
and different contention. Neither is a controlled throughput comparison.

The ten [installation operations](../../../services/kernel/src/command/command.ts)
were dispatched in order before the first reply, in about 0.24 ms of
synchronous query calls at width one. Their summed query awaits were
41.48 ms. Folding them into one SQL submission cannot recover the 32.98 ms
already overlapped. The ordered backend still executed each statement.
`SET CONSTRAINTS ALL IMMEDIATE` alone took 2.63 ms observed at the client
and 2.62 ms in server statement execution. Initial Book facts took 1.98 ms
and 1.83 ms respectively. The commit utility counter showed about 1 µs,
far short of the actual commit response.

At Paid handoff 600, top-level planning plus execution through drain charged
5.16 ms of initial fact writes, 3.34 of conditional openings, 2.23 of
identity, 2.16 of grants, 1.41 of source history and 0.84 of Page work per
timely ACK. All `SET` shapes combined cost 3.58 ms. They cannot isolate the
deferred triggers. These are server elapsed totals for matching shapes
across the whole run including retries and any background matches. They
cannot be subtracted from the clean listener mean or interpreted as CPU.
The 1,000 arm lost statement attribution when a counter was deallocated.
Its independent visit costs still stand.

## Durable commit

A fresh run on C repeated the same case with session-local WAL timing. Both
runs passed all three cases and 79 assertions. All 192 measured requests per
run returned 201. Both widths had stable statement statistics. Client means
below use the complete 24-call paths. Server counters charge the entire
width including retries. Width four starts four requests at a time. The
admission controller still chooses actual transaction concurrency.

| Observation | Width | 24-call paths | Group elapsed ms | Client SQL union ms | Installation ms | Commit ms | WAL writes / syncs | Write ms | Sync ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Protocol | 1 | 96 | 2,396.697 | 21.208 | 8.499 | 9.167 | | | |
| Protocol | 4 | 73 | 2,037.719 | 20.994 | 9.479 | 7.288 | | | |
| With WAL timing | 1 | 96 | 2,319.136 | 20.681 | 9.229 | 7.615 | 97 / 97 | 4.890 | 675.093 |
| With WAL timing | 4 | 69 | 1,786.074 | 21.717 | 9.163 | 8.400 | 96 / 95 | 5.179 | 684.175 |

For the second run, acquire all existing fixture clients, at least eight
total, before the warm width-one measurement. Set `track_wal_io_timing` on
each, preserving `fsync`, `synchronous_commit` and `full_page_writes`. At
each boundary force the statistics flush on all of them and release every
lease before sampling on another checkout. The following PostgreSQL 19
queries summarize the counters. Keep the backend list private and reject
a changed pool membership or statistics reset. Do not acquire all clients
while serving live traffic.

```sql
SELECT pg_stat_force_next_flush();
SELECT sum(writes), sum(write_time), sum(fsyncs), sum(fsync_time), min(stats_reset)
FROM pg_stat_io WHERE backend_type = 'client backend' AND object = 'wal';
SELECT sum(writes), sum(write_time), sum(fsyncs), sum(fsync_time)
FROM unnest($1::int[]) AS m(pid)
CROSS JOIN LATERAL pg_stat_get_backend_io(m.pid) v
WHERE v.object = 'wal';
```

Subtract before from after. Both sources agreed at each width. The first
96 successes incurred 7.032 ms of backend WAL sync each. At width four
the total still implied 7.127 ms per success. The latter includes retries
and concurrent work. This measures service across the observed backends,
without a one-to-one association between a sync and an HTTP response.
A concurrent production publisher can change flush sharing. Repeat there
before extrapolating. A lower utility statement time cannot prove durable
completion.

At width one the second run charged 2.965 ms per `SET CONSTRAINTS` and
1.972 ms of execution per initial fact body. The largest observed procedural
self time was 104.522 ms across 1,104 calls to
`semantic.capture_current_erasure_roles`. The other capture functions for
erasure source records, record Source set erasure and original roles cost
41.331, 40.302 and 29.787 ms respectively. These values come from
`pg_stat_user_functions` differences within the fixture database and overlap
the containing SQL. Test a reduction in repeated physical evidence before
adding another submission wrapper. Keep every membership and substitution
check, independent serializable transaction, receipt, denial, retry,
deadline, finalizer and durable response. Delaying one command for another
would add occupied time and could age its authorization.

## Does per-record erasure explain the clean path?

The [Book request](../../../scripts/performance/mixed-api.js) supplies one
label. Its [two statements](../../../scripts/performance/book-journey.js)
bring the initial Fact and Source member counts to three each. A second
label is the nearest larger control. Follow the
[original enrollment contract](../../../services/kernel/src/semantic/account-erasure-contract.md)
for the exact proof, expansion and fallback rules.

1. The opening inserts a Subject, revision and unsealed Source set. Revision
   enrollment records one operator and a proposed commit address. The
   transaction-local settings supply addresses only.
2. Identity adds a self mapping and home gate. The body appends members,
   inserts Facts, then seals the set. Each Fact still has a deferred check
   against actual membership. The receipt, event, write basis and history
   are installed before the ordered constraint close.
3. Subject, revision, set, mapping and gate plus F Facts and M members invoke
   the three role dispatch functions `5 + F + M` times. The first eligible
   trigger checks the signed current transaction and constructs a bounded
   original. Each later row needs its exact key. Each member also checks
   inherited roles. A same-command packet cannot certify another transaction.
4. Add the basis image. The direct case now has `6 + F + M` images. Each
   has actor and operator roles except the single actor on the basis.
   The delivery trigger checks the packet and Source commit, additional
   account and copy roles, scalar delivery and the account home. Without
   that receipt, the native roles need individual
   locators and frozen source records.

A third run on C held width at one. After warmup, issue 96 signed creations
per block with one, two, two and one labels on a growing database. All 384
returned 201 at 24 calls each. All three fixture cases and 79 assertions
passed. Sample table mutations, function call counts and self times and
top-level and nested statement counters separately at every boundary. Count
the two enrollment forms from the stored records. All blocks created one
provenance and Source commit per creation. No statistics reset was observed.

| Per creation on C | One label | Two labels |
| --- | ---: | ---: |
| Facts, members | 3, 3 | 4, 4 |
| Original packets / images | 1 / 12 | 0 / 0 |
| Scalar locators / original deliveries | 0 / 1 | 27 / 0 |
| Inserts / updates across owners | 62.93 / 17.04 | 119.88 / 18.08 |
| Elapsed ms including WAL | 22.780 | 35.231 |
| Backend WAL sync ms | 6.888 | 10.863 |
| Top-level planning and execution ms | 9.707 | 17.711 |
| Deferred close ms | 2.196 | 10.017 |
| Erasure capture ms | 1.774 | 9.523 |
| Row triggers | 0.472 | 0.623 |
| Three dispatch functions | 0.498 | 6.008 |
| Original construction | 0.405 | 0.329 |
| Delivery and commit checks | 0.399 | 0.090 |
| Scalar guards and source enrollment | 0 | 2.474 |

The last five rows partition procedural self time in
[Semantic](../../../services/kernel/db/semantic/schema.sql). Cross-check against inclusive
time in the six row trigger functions for Subject, revision, identity mapping,
identity gate, Fact and Source set plus `try_original_delivery` and
`validate_erasure_source_commit`. Both sums agree within 0.001 ms. They
overlap SQL. Exclude Source construction and membership checks (0.885 and
0.985 ms of additional self time) and Access's distinct resource-role
trigger. Four Source row calls in the ordinary case cost 0.421 ms. Even
freeing those calls and all dispatch self time would recover at most
0.919 ms in place. The larger control crosses the current 23-role bound.
It cannot justify expanding the original or skipping any inherited role.

### The cost of a mixed ledger

| Nested operation | Block | Calls | Shared hits per call | Execution µs per call | Total planning ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Mixed delivery lookup | 1 | 96 | 5.43 | 7.51 | 0.322 |
| Conditional home update | 2 | 1,248 | 26.56 | 100.36 | 1.099 |
| Conditional home update | 3 | 1,248 | 68.15 | 276.00 | 0 |
| Mixed delivery lookup | 4 | 96 | 89.00 | 441.76 | 0 |

Between the two ordinary blocks, the larger controls added 5,184 scalar
locators. In `enroll_original_delivery` the existing check for scalar
delivery against `erasure_locator` and `erasure_home` became 59 times as
expensive even though the last block still wrote only packets. In the
larger blocks the conditional home update with a locator existence check
ran 13 times per creation. The two later measurements showed no additional
planning time. Retained plans are a hypothesis. This run recorded neither
access paths nor predicate locks. Keep the negative check against all
scalar roles. Compare actual plans and lock footprints across ledger sizes
before attributing contention. A run containing only packets cannot
exercise this growth.

## Reproduce the hosted cut

Run from this directory with `E` pointing to the private directory of
returned series. The [reducer](models/command_boundary.py) emits no
identities, backend addresses, statement text or absolute times.

```sh
python3 -B models/command_boundary.py wakeA="$E/wakeA/data" homeA="$E/homeA/data" paidHandoffA2="$E/paidHandoffA2/data"
```

The full offer and first and last quarters share the same ordered trace.
Only full offers have issuer denominators and statement deltas. The pressure
columns use the nearest complete samples and retain both boundary errors.
The isolated protocol timings came from the temporary observer described
above. The hosted traces contain no per-call protocol events.
