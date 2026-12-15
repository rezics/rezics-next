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
   that receipt, the native roles need individual locators and frozen
   source records.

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

## How much can one authoritative original replace?

For the single-label, two-statement creation above, `pg_stat_user_tables`
observed 79.97 inserted or updated tuples on 49 tables per original.
Each group below counts distinct tables. This excludes indexes, internal
database writes, work after dispatch to a receiver and all publication
workers. An update and an insert each count once. Neither tells us CPU cost.

| During creation | Tables | Changes | What an aggregate still owes |
| --- | ---: | ---: | --- |
| Rate and grants | 6 | 11 | Initial resources, grant, provenance and current frontiers |
| Subject, revision, Facts and visibility | 11 | 16 | Three Facts, term, type, privacy, canonical, rating, follow and authority points |
| Identity | 8 | 11 | Self mapping, group, gate, revisions and dirty state |
| Source and erasure | 7 | 10 | Member keys, seal, operator, provenance, position, images and terminal |
| Page | 4 | 9 | Publication, three component and change pairs, dependency |
| Selected Search inputs | 5 | 6.98 | Selected slots, selection state and freshness |
| Command | 4 | 6 | Partition, basis, receipt and three ordered events |
| History | 4 | 9.99 | Four account locators, four copy associations, set and seal |

### Which owner can share what?

The [generic write](../../../services/kernel/src/semantic/subject.ts) may
include imported, document, private, or staged work. Keep that path for
any shape whose full mutation and custody cannot be proved. The following
sequence applies to the bounded direct case.

1. Before the home gate, derive the bounded plan from the checked request
   and active release. The release and each attempt's clock, current
   principal, permissions and rate still belong to their existing owners.
   An independent writer can share the immutable release definition. It
   cannot inherit any of those decisions or a previous writer's lock.
2. The [conditional opening](../../../services/kernel/src/command/subject-opening.ts)
   can combine a bounded target observation with the native insert only
   after authorization on a receipt miss. Replay still compares the digest
   and payload state. Prove actual same-command Subject and first revision
   records before creating either resource. Enroll the operator against
   the true transaction. The expected next position remains provisional.
3. [Semantic](../../../services/kernel/src/semantic/subject.ts) already
   derives stored Facts, Source entries, Link changes, Page inputs and the
   response from one plan. One possible set operation would reconcile inserted
   Fact keys with the exact Source members once at the deferred close.
   Preserve inherited and substituted roles, late mutations, seal, negative
   checks, raw-key limits and independent recovery. Keep current mutable
   indexes addressable. History copy rows have independent lifecycle and
   minimization states. A common digest cannot replace them.
4. [Command](../../../services/kernel/src/command/command.ts) assigns IDs
   after checking registered event payloads. Its [fence](../../../services/kernel/src/command/fence.sql)
   binds the original, write basis and receipt to the actual home and
   position. The ordered installer checks that position, History, deferred
   constraints, canonical coverage, final authorization and callbacks
   before durable commit. No provisional success may escape. A concurrent
   change can require rollback and fresh authorization.
5. The existing original is the reusable receiver input. Pass the
   [whole validated envelope](../../../services/kernel/src/semantic/subject-birth-original.ts)
   while the receiver holds it. Its IDs nominate the command. The initial
   [Page dependency](../../../services/kernel/src/semantic/initial-link-page.ts)
   also names its proposed transaction. Only the native receipt and current
   owner can confirm either. Use the same nomination after restart from the
   retained log. Do not copy another private payload or treat the Source
   digest as a disclosure decision. The role packet can be retired after
   expansion. Neither its presence nor its absence proves current visibility.
   Changes of owner, edits, erasure, mixed cuts and larger envelopes keep
   ordinary resolution, including unavailable outcomes.

A candidate can share a single opening of these ordered inputs across
compatible receivers already admitted at the same cut. Separate owners
still need independent predecessor, authorization, placement, receipt,
intent, current Source and completion proofs. Never wait for another request, combine writers' commits
or grant a later consumer an earlier snapshot. The parser itself removes
no native writes.

### A bound on the foreground alone

On C the top-level means for deferred close, Fact installation, identity,
History copies and Page components were 2.196, 2.106, 0.904, 0.733 and
0.344 ms. Even removing all five in place, including their mandatory work,
would recover about 6.28 ms, leaving at least 16.50 ms. The ceiling is 1.38×.
Removing *all* measured top-level planning and execution at unchanged WAL
and other costs gives 1.74×. This is an additive bound in the isolated
serial trial. It excludes changes to contention, retries and WAL size.
The [populated image control](parallel-creation.md#a-smaller-durable-original)
saved 8.18 and 11.25 whole-command CPU ms at widths one and four on C.
It omitted obligations and used
[referenced statements](#can-one-initial-image-still-pay-for-reverse-lookup).
It cannot price a compliant replacement on A.

For HomeA at 1,000 starts/s, charge every writer checkout to the 2,980
timely receipts, including the 22 additional durable originals. Write
`H = clean body + other clean time + excess`. The observed sum is
`30.126 + 18.343 + 15.436 = 63.905` ms. The [201 decomposition](models/writer_rate.csv)
uses a different denominator. At 3.174 occupied sessions the upper bound
is `3174 / H` timely creations/s. Getting from 49.67 to 100/s requires
**H ≤ 31.74 ms** at that occupancy.

| Conditional case | Body ms | Other clean ms | Excess ms | Slot ceiling/s |
| --- | ---: | ---: | ---: | ---: |
| No excess | 30.13 | 18.34 | 0 | 65.5 |
| Body restored to the 105 write-only price | 18.37 | 18.34 | 0 | 86.4 |
| Same body plus 3 ms of excess | 18.37 | 18.34 | 3 | 79.9 |
| Whole clean path restored to the 105 price | 18.37 | 8.04 | 5 | 101.0 |

Thus the last row needs relief outside the body as well as a reduction of
excess by over two thirds. Measure that relief alongside receiver contention
before counting it. Extra width in [sixHomesA](models/writer_rate.csv)
raised occupied slots from 3.17 to 4.11 while the clean mean rose to
63.45 ms and 201s fell to 45.92/s.

### CPU required at the same time

Use the [whole-system samples](models/capacity_service.csv) through drain.
The two write-only arms delivered 2,915 originals in 62.736 s at 5.3678
cores and 4,926 in 65.255 s at 6.8828. Divide the change in cores by the
change in commits/s. This gives 52.20 CPU ms per additional original,
including 46.08 PostgreSQL, 10.75 application and −4.62 other. This is
an extrapolation from two offers at different database ages. The negative
residual is a warning about transfer.

Use that slope as a sensitivity at the mixed **offer**, which already used
8.7607 cores for 3,002 commits in 60 s. At the same marginal price, 100/s
would need 11.37 cores before recovering missed reads. At eleven cores
this leaves 44.82 CPU ms for each additional creation if nothing else
grows. As a second sensitivity, price the missing 27.38 Detail and 8.92
complete ranked visits/s at groupedA's 3.64 and 33.36 CPU ms. The older
isolated configuration had different session counts and fixed costs.
Adding 0.397 cores this way leaves **36.87 CPU ms per extra creation**,
or requires saving **7.66 ms per creation across all 100**. Keeping the
other-process contribution flat instead of extrapolating its negative
slope raises the latter threshold to 9.97 ms. These figures assume no
operating margin. A listener or publisher can saturate earlier.

### Smallest useful differential

Keep HomeA's actual mounted clients, four writer sessions, real workers,
arm order, fresh databases, warmup, durations and publication clocks.
Change only the use of a committed original by one receiver. Run a paired
control and candidate before a reverse pair. Count eligible originals,
ordinary fallback, native commands, notices, retries and all receiver
grants through drain. Also report WAL time, clean and excess holds, CPU,
actual on-time responses and both physical publication bounds. Exercise
lost replies, replay after a move, withdrawal and an incompatible edit.
The original's ordered IDs may survive replay while its eligibility changes.
A substituted active owner or minimized input must give no shortcut.

Reject a claim of doubling if the measured slot price still exceeds
`10 × occupied sessions` in milliseconds or the extra work has simply
moved past the ACK. A clean-path gain without lower CPU through drain, a
growing queue, lost coverage or a missed publication is insufficient.
Only the [useful mixed journeys](models/window_service.csv) can establish
the actual gain.

## One installation call on a durable backend

The [ordered operations](../../../services/kernel/src/command/subject-birth.ts)
already overlap at the client. To test what remains, extend the signed home
fixture on C at `4f46dec3ca891` in an isolated database. Keep one label,
one shared keyword and one quantity on every measured Book. Use the four
fixture actors, real Access and rate counters, the production pipeline and
the durability settings above. No publisher, external HTTP socket or other
workload participates.

- Capture the seven native statements from grants through History copies
  on a successful creation. Use `PREPARE` to resolve each parameter list
  in order. Generate one temporary PL/pgSQL installation function with
  those types and the exact statement bodies, renumbering parameters and
  wrapping each result in an ordered JSON array. Do this once before timing.
- In one arm invoke the original statements. In the other, require the same
  texts, parameter counts and row modes, concatenate the arguments and issue
  one prepared call on the same connection. Feed all seven result sets to
  their original decoders and checks. Retain the opening, deadline, deferred
  constraints, canonical coverage, authorization, rollback, receipt and
  independent commit. Each transaction remains serializable.
- Alternate ten warmups. Then use 64 creations per block, ordinary, grouped,
  grouped, ordinary at width one and the reverse at width four. Force the
  statistics flush outside each block. Compare all server top-level statement
  deltas, session WAL sync, application and PostgreSQL CPU, total elapsed
  time and the clean request phases separately. Do not add nested statement
  counters to their parents.

All 512 measured requests returned 201 with the expected revision, label,
keyword and quantity. Each block had 64 distinct Subjects with their
matching receipt, three events, sealed three-member Source set, original
delivery and four History copies. Replaying one receipt per block returned
the identical full response. The three cases passed with 116 assertions,
including the original rollback and grant withdrawal checks on the ordinary path.

| Width and installer | Clean calls | Clean / 128 | Retries | Clean body ms | Elapsed ms per success | PG CPU ms | Run CPU ms | Top SQL ms | WAL sync ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 ordinary | 24 | 128 | 0 | 10.01 | 20.59 | 10.30 | 16.52 | 8.65 | 6.84 |
| 1 grouped | 18 | 128 | 0 | 8.94 | 19.50 | 9.14 | 15.76 | 8.04 | 6.92 |
| 4 ordinary | 24 | 99 | 33 | 9.67 | 15.34 | 13.07 | 18.68 | 10.75 | 6.96 |
| 4 grouped | 18 | 99 | 38 | 10.76 | 16.09 | 14.66 | 19.98 | 12.12 | 7.00 |

Clean means exactly the indicated calls and no contention retries. Only
the body mean uses that subset. Elapsed time divides the block duration
by successes. Mean response times at width four were 41.01 and 42.38 ms.
[Run CPU](../../../scripts/performance/native-capacity.mjs) includes the
application and PostgreSQL. Top SQL includes planning and execution
within the fixture database, including boundary probes.

At width four, subtract ordinary costs from grouped costs in each
adjacent pair. The differences were +2.53 and +0.06 CPU ms, +1.93 and
−0.43 elapsed ms. Calls to `create_subject_and_revision` rose from 161
to 166. Charging five extra openings at the ordinary
mean CPU per opening would add 0.58 of the 1.29 ms per success. Actual
failed attempts stop at different points. Of the 1.32 ms extra transaction
body time per success, 0.85 came from the 99 clean cases in each arm.
The extra attempts ran outside those clean cases. Contention with peers
can affect even an unretried request.

The intervals share one growing database. Setup, warmed connections, plan
reuse, concurrent ordering and database age all vary. Top-level planning
per success fell from 0.60 to 0.56 ms at width four, but the grouped
statement includes internal planning in its execution time. No access
plans or per-attempt scheduling traces were collected. These pairs cannot
establish a planning, growth or scheduling penalty. They do establish that
a quarter fewer client calls did not buy a repeatable saving at width four.

### Physical cost of the same installation

For the first ordinary and second grouped blocks at width one, bound
`pg_get_wal_block_info` by the initial insert and final flushed WAL
positions. Match transaction IDs to the 64 fresh Subject row versions
in each block. Within the same database and main forks, join relation
file numbers through the system catalog to base tables. Per table, count
distinct record start positions for heap insert, update and delete
variants, B-tree leaf insertion and split. Retain only aggregate counts.
These are selected WAL records, excluding internal maintenance, the
separate rate update and other transactions. They do not measure bytes
or CPU, and a split need not mean an additional inserted key.

| Records per original | Heap ordinary | B-tree ordinary | Heap grouped | B-tree grouped |
| --- | ---: | ---: | ---: | ---: |
| Grants | 10 | 24.02 | 10 | 24.02 |
| Subject, revision, Facts and visibility | 16 | 45.94 | 16 | 45.36 |
| Identity | 11 | 23.00 | 11 | 22.98 |
| Source and erasure | 10 | 24.00 | 10 | 24.06 |
| Page | 9 | 14.02 | 9 | 14.05 |
| Selected Search inputs | 7 | 14.41 | 6.95 | 13.97 |
| Command | 6 | 10.00 | 6 | 10.00 |
| History | 10 | 27.00 | 10 | 27.00 |
| Total | 79 | 182.38 | 78.95 | 181.44 |

### What can wait for the first edit?

The simplest local candidate is the [initial Page state](../../../services/kernel/src/semantic/subject-page-publication-initial-components.sql).
Store its three change and component pairs under the publication lock.
Preserve exact positions, change IDs, keys, before and after states, source
versions, times and evidence. The owner dependency still needs its reverse
index at creation. [Replay](../../../services/kernel/src/semantic/subject-page-publication-replay.sql)
and witnesses must see either form. Before the first incompatible change or
repair, expand once under the same lock, preserve uniqueness and check the
generation. A missing row alone can never prove an untouched original.
If a fraction *p* expand, at most `6 × (1 − p)` heap changes disappear
over that lifetime before pricing the wider publication and expansion.
Those six changes plus eleven B-tree records represent at most 6.5% of the
ordinary footprint here. The entire earlier Page statement cost 0.344 ms.

A larger redesign would let every reader and writer resolve the initial
Facts, selected values with slots and selection state, and Page changes
with components from one bounded, versioned base until first mutation.
Those sets account for 14 heap and 45 B-tree records combined, only 22.6%
before pricing any replacement.
The [Semantic indexes](../../../services/kernel/db/semantic/schema.sql)
still need independently keyed erasure and reverse lookup for every active
relation value, including this keyword. The index named
`search_selected_concept_broader` also covers other such values. An ISBN
needs another reverse path. Preserve the ordinary path for general
Subjects and all shapes outside the proven bound.

Removing most records would require independent owners to share physical
reverse access and lifecycle transitions too. [Source memberships](../../../services/kernel/src/semantic/record-source-set-page.sql)
need ordered lookup by home and source hash. History needs each account
and artifact's pending and minimization state. Identity closure needs the
current mapping, terminal directory and independently mutable admission.
A common payload alone cannot answer these queries within their bounds.

Keep the current installer and storage. The serial gain was 4.6% of run
CPU on C. Transferring 0.76 CPU ms to every A birth would save 1.5% of the
52.20 ms marginal whole-system estimate and close 10% of the 7.66 ms
sensitivity above. At the same occupancy, subtracting the serial 1.09 ms
from Home's 63.905 ms gross hold would give 50.53/s.
Neither transfer was observed. A new representation needs evidence of a
larger effect on repeated receiver work or conflicts across the full
mounted journey, including cold reads and first edits through drain.

## Can History delay separate event associations?

Keep the [current associations](../../../services/kernel/src/history/adapters/record-source-set.ts).
A disposable C trial at `153d667590618` saved two heap and six B-tree
records per three-event original. The measured History statement became
more expensive at both widths. No prototype schema or alternate writer
remains.

### Reproduce the contrast

Extend the [signed home case](../../../services/kernel/test/semantic/book-create-home.test.ts)
in a throwaway database. Enable `KERNEL_CHECK_DURABLE_DATABASE=1`,
`KERNEL_CHECK_STATEMENTS=1` and `KERNEL_CHECK_CAPACITY_BUFFERS=1` for
the Kernel runner. Use the four-account setup above with 256 MiB of
buffers, one shared keyword, one quantity and one label. Keep the same
pipelined command, authorization, original position check, deferred
constraints, signed receipt and independent commits.
Alternate twelve warmups across three statements. Issue 64 new Books per
block, A B C C B A at width one and C B A A B C at width four.

- **A** uses the current scalar writer, including prior association checks.
- **B** uses direct insertion only for the first, unstaged, ordered
  installation with a matching sealed Source set in this transaction.
  Insert the parent from the positive seal check, then all four copies
  from the inserted parent and the original artifact arrays. Reject
  conflicts and a short returned count. This isolates changing the SQL
  from changing the representation.
- **C** takes the same direct path. Match 2–16 contiguous event locators
  to the actual new outbox at that home and position. Keep the receipt
  and event zero with a span equal to the event count. Preserve every
  account locator and role in all arms. An insert trigger requires a
  matching event zero for later ordinals and excludes overlap with a
  folded span. This additional guard ran in A and B too. The first
  verified transition from building to native snapshot expands each
  missing ordinal in that transaction, before independent progress.

All 768 creations returned 201 with the expected revision and values.
Every block checked 64 distinct Subjects with matching receipts, sealed
three-member sets, erasure deliveries, three outbox events, per-event
account lookups and the expected physical association count. One replay
per block returned identical bytes. A signed original rejected a premature
ordinal insertion. Exercising the inventory update with its sealed native
metadata produced three exact locators with independent gaps, rolled back
to one and expanded once on retry. This tested the transition in isolation.
A full purge and the lifetime expansion rate were unmeasured.

### Price the new plan separately

Use top-level `pg_stat_statements` deltas for the copy insertion alone,
including planning. Reject reset or eviction across a block. Flush session
statistics outside timing to read trigger self time separately. It is
already inside execution. Values are **ms per successful original**,
including repeated work. Body uses only retry-free 24-call requests.

| Width | Arm | Clean / 128 | Retries | Plan | Execute | Guard | Body | Run CPU |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | A | 128 | 0 | 0.012 | 0.811 | 0.053 | 10.770 | 18.475 |
| 1 | B | 128 | 0 | 0.138 | 0.741 | 0.045 | 9.913 | 16.802 |
| 1 | C | 128 | 0 | 0.150 | 0.732 | 0.059 | 10.017 | 16.704 |
| 4 | A | 82 | 59 | 0.043 | 1.197 | 0.070 | 11.870 | 22.150 |
| 4 | B | 90 | 54 | 0.212 | 1.195 | 0.089 | 11.771 | 22.128 |
| 4 | C | 93 | 43 | 0.199 | 1.176 | 0.106 | 13.836 | 22.962 |

Apply the WAL method above to the first width-one block of each arm.
Copy associations generated 256 heap and 768 B-tree records in both
A and B, then 128 and 384 in C. Account locators stayed at 256 and 768.
Those 512 saved records are 3.1% of A's 16,715 selected records.
Expansion would pay for the missing associations later.

At width one B already captured 0.070 of C's 0.079 ms execution saving.
Planning added 0.138 ms in C versus A. Even assigning C zero planning
cost and discounting A's extra guard gives only about 0.04 ms per
original, or 4 ms of server elapsed per second at 100 births/s. That
sensitivity holds execution fixed. A different plan could change it.
The counters do not identify why planning differed. To reconsider,
compare equivalent arms after warmup with plan counts and actual plans,
and charge both planning and execution. The width-one run CPU advantage
did not repeat at width four. One ordered series on a shared host cannot
attribute retries, scheduling or mixed-load CPU to this layout.

## Could implicit initial Search selections remove the bottleneck?

Test the cost of interpreting the first two facts as a single authoritative
set. On C at `25f9b29289a33` use the same durable signed home fixture with
capacity buffers and statement accounting. Keep one keyword and one quantity.

- A installs independent unexpanded selection heads and runs the per-row
  Search trigger. B omits both heads until first expansion or adoption,
  retaining each selected candidate and the per-row trigger.
- C uses the same absence rule as B and a statement transition table.
  It handles a bounded initial set together only after matching the
  current originating transaction, creation revision and ready projection.
  Other changes keep the ordered per-fact path. Check the same resulting
  selected values, history, sealed Source membership and receipt replay.
- Warm up eight creations after switching, then measure 80 per block in
  order ABCCBA at width one and CABBAC at width four. Flush counters at
  the boundaries. Charge retries to the 160 completed originals per arm
  and width. Compare native WAL records at width one. Use function
  self time from `pg_stat_user_functions`, counting both the scalar trigger
  and its helper without double counting nested execution.

All 960 measured creations completed. In the first block A inserted 160
heap records and 160 index keys for the two initial heads. The two sparse
alternatives eliminated these records. The table reports milliseconds
per successful original except for the last two columns which use only
clean commands. CPU includes the test application and its database.

| Width and rule | Retries | Total CPU | PostgreSQL CPU | Search fact trigger self time | Clean body | Clean commit |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 A | 0 | 19.33 | 10.40 | 0.307 | 10.26 | 7.72 |
| 1 B | 0 | 15.43 | 9.38 | 0.253 | 9.17 | 6.95 |
| 1 C | 0 | 14.82 | 9.76 | 0.194 | 8.88 | 9.18 |
| 4 A | 44 | 18.15 | 12.82 | 0.413 | 10.44 | 15.91 |
| 4 B | 76 | 20.18 | 13.87 | 0.399 | 10.52 | 24.35 |
| 4 C | 52 | 20.81 | 14.79 | 0.342 | 12.07 | 8.93 |

At width one, C replaces 320 scalar trigger calls and 320 helper calls
with 160 set calls. Even eliminating all of the original measured
trigger time would save only 0.307 ms on this fixture. At width four
the difference falls to 0.071 ms per original while retries and commit
timing vary by much more. The focused statement text filter matched zero
calls. It cannot localize the other SQL time. The concurrent result does
not support changing selection semantics or paying for a second write
path. The candidate tests passed, but the separate community decision
fixture returned two unexpected 404s. No general correctness or mixed
capacity claim follows from this isolated diagnostic.

## Can one initial image still pay for reverse lookup?

The earlier [one-event image](parallel-creation.md#a-smaller-durable-original)
omitted obligations. A second issue affects that comparison. Its
[discovery helper](../../../services/kernel/test/support/released-discovery.ts)
uses preferred rank and a URL reference per statement.
[Ordered Book creation](../../../services/kernel/src/semantic/subject-birth-opening.ts)
requires empty references and qualifiers. Keep this **referenced** case
and repeat on a fresh database with the
[plain statements](../../../scripts/performance/book-journey.js) used
in the mixed workload. Only the statement factory changes.

### Reproduce the price

Extend the [command study](../../../services/kernel/test/performance/creation-model.test.ts)
on C at `279174e5ffdb9` in a disposable database. Require fsync,
synchronous commit and full-page writes. Set `KERNEL_CHECK_DURABLE_DATABASE=1`,
`KERNEL_CHECK_CAPACITY_BUFFERS=1`, `REZICS_CREATION_BACKGROUND=3500`
and `REZICS_CREATION_STUDY=128`. Preload by signed HTTP with one English
label, a shared keyword and a word count. Seed both model layouts and
their indexes from those native rows and analyze. No publisher runs.

Time independent serializable commands with sixteen authenticated writers,
the current release, parent permission, target check, both
[resource initializations](../../../services/kernel/src/access/resource-initialization-subject-birth.sql),
basis and receipt. Exclude HTTP, rate checks and the mounted route's
optional retained account session. Only Native proves the real Subject
and revision. Experimental grants accept the two identifiers from
the model insert in the same attempt.

| Arm | Work |
| --- | --- |
| Native (`expanded`) | Current creation, including holder preparation when eligible |
| Image (`envelope`) | One row and the creation event |
| Events (`events`) | Image plus Link changes and a Page dependency, three registered events and four account locators |
| Indexed (`indexed`) | Events plus the following keys, copy associations and commit guard |

Pack three Facts, Page states and digests, target, generation and writer
into Indexed. Index Subject, revision, relation, home and transaction,
target, dependency, title digest, identity and account. Insert all
three Source keys, hashes and versions. Clone member, operator,
provenance, erasure packet, History set and copy tables with
`LIKE ... INCLUDING ALL` and separate key allocation. This retains
checks and indexes but omits foreign keys and native capture triggers.

At deferred close check this transaction's active fence, basis, receipt,
events, members, actor barriers and account locators. Store twelve
images for 23 roles, a building History set and four independently
addressable associations. Synthetic keys cannot prove current owner
state. Events and Indexed use the per-artifact History writer. Native
already [combines locators and associations](../../../services/kernel/src/history/adapters/record-source-set.ts).

Warm each arm with one original, an exact replay and sixteen more
creations. For each writer, group fixed-length keys by actual
`subjectRoute` home. Consume four different keys per group to
match the actor, target and home sequence across arms without
remapping. Run the arms in table order at widths one, four and eight,
then reverse both orders. Actors and keys differ across databases.
Only compare arms within the same shape.

[Each block](models/creation_indexed.csv) has 128 commands. Divide the
managed slice's CPU by all successes over both orders. Include retries.
Divide successes by summed elapsed time for rates. WAL includes
maintenance. Request phases overlap across concurrent calls.

Each run passed 95 assertions. All 6,144 timed commands succeeded.
The 768 Native originals per shape each had three events, a sealed
three-member Source set, four copy associations and twelve role images.
Every plain original had a prepared holder. None of the referenced
originals did. The image arms omit that operational copy.

| Width | Arm | Plain CPU ms | Plain retries | Plain/s | Referenced CPU ms | Referenced retries | Referenced/s |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | Native | 15.17 | 0 | 48.61 | 15.81 | 0 | 47.22 |
| 1 | Image | 9.74 | 0 | 59.31 | 8.65 | 0 | 70.43 |
| 1 | Events | 9.87 | 0 | 56.26 | 9.24 | 0 | 66.93 |
| 1 | Indexed | 10.46 | 0 | 62.89 | 10.76 | 0 | 58.46 |
| 4 | Native | 21.06 | 53 | 110.63 | 20.71 | 25 | 72.29 |
| 4 | Image | 9.00 | 7 | 191.57 | 8.94 | 5 | 109.40 |
| 4 | Events | 9.37 | 4 | 153.12 | 10.56 | 11 | 114.96 |
| 4 | Indexed | 11.33 | 10 | 103.59 | 10.96 | 7 | 163.53 |
| 8 | Native | 27.95 | 110 | 166.94 | 26.89 | 69 | 136.23 |
| 8 | Image | 10.05 | 25 | 287.52 | 9.17 | 17 | 300.84 |
| 8 | Events | 12.02 | 29 | 172.29 | 10.97 | 13 | 261.50 |
| 8 | Indexed | 13.03 | 27 | 224.22 | 12.51 | 21 | 252.26 |

### Why did lower CPU coincide with lower throughput?

For the plain fixture at width four, Indexed reduced the mean
transaction body from 15.31 to 8.49 ms per success. Its commit phase
rose from 15.78 to 26.20 ms. In forward order the Indexed commit phase
alone took 43.09 ms per original and the arm achieved 0.66 times the
Native rate. In reverse it took 9.31 ms and achieved 1.59 times the
rate. The commit phase includes deferred work and waiting. Without
backend sync attribution the counters cannot distinguish either from
scheduling. A smaller WAL delta cannot establish a faster commit.

To separate repeated attempts from their price, let `a` be one plus
retries per success and `p` be total CPU per success divided by `a`.
The difference in `ap` equals the mean of `a` times the difference in
`p` plus the mean of `p` times the difference in `a`. These are
accounting terms. Different attempts can stop at different points.

| Plain Native minus Indexed | CPU ms saved | From price per attempt | From attempt count | Forward / reverse CPU ms saved |
| --- | ---: | ---: | ---: | ---: |
| Width 1 | 4.71 | 4.71 | 0.00 | 5.10 / 4.32 |
| Width 4 | 9.74 | 7.36 | 2.38 | 12.88 / 6.60 |
| Width 8 | 14.91 | 9.83 | 5.08 | 18.06 / 11.77 |

At width four, Events used 0.37 more CPU ms than Image for the plain
fixture. Indexed used 1.96 more CPU ms than Events. The
remaining gap includes omitted owner work and different installation
plans. It cannot all be attributed to storage.

### What a first change would cost

Price [each operation](models/creation_lifecycle.csv) separately,
outside creation. Use three disjoint groups of 96 Indexed originals,
one call at a time, with populated copies of native tables and indexes.

- Replay the first group under the same account and key. Check the
  Subject and home. Read the image, count members and copies,
  enumerate 23 roles and minimize one event association. Verify
  the remaining three copies stay pending.
- For the second group compare and swap the untouched generation and
  insert three Facts, two slot heads, two selected values, a selection
  state, three Page changes, three components and an identity mapping
  in one statement. Require all fifteen inserts.
- For the third, require the recorded operator, disable the image and
  minimize provenance. Confirm repeat transitions make no changes and
  the initial state is no longer readable.

All probes succeeded. The read uses a warm database. Expansion excludes
the edit, new authorization, closure, role enrollment and repair.
Withdrawal prices only two changed rows and partial index maintenance.
Changing an association does not purge its payload. These are separate
prices for incomplete operations. Neither crossover qualifies public
reads, erasure, publication or mixed capacity.

| Operation | Plain CPU ms | Plain elapsed ms | Referenced CPU ms | Referenced elapsed ms |
| --- | ---: | ---: | ---: | ---: |
| Signed replay | 3.487 | 2.413 | 3.071 | 2.763 |
| Indexed read | 0.160 | 0.152 | 0.203 | 0.156 |
| Enumerate roles | 0.123 | 0.113 | 0.134 | 0.115 |
| Minimize one copy | 2.040 | 13.662 | 2.210 | 12.843 |
| First expansion | 2.633 | 8.692 | 1.836 | 8.576 |
| Mark withdrawn | 1.019 | 7.068 | 1.210 | 7.003 |

Keep the current representation. As a sensitivity only, transferring
the earlier [7.66 CPU ms requirement](#cpu-required-at-the-same-time)
from A to this plain width-four trial would leave 2.08 ms per original
on average to restore all missing duties, including the initial
holder. The reverse block already falls short. Even with zero other
cost, first expansion on 79% of originals at the measured price
would consume that mean allowance. A realistic candidate must price
the remaining custody, identity and visibility work, the actual
expansion fraction and the complete mounted journey before changing
storage. The observed rates do not support a tenfold estimate.

## Can one typed set prove both Fact and Source installation?

On C at `4538626b459a2` prepare 3,500 ordinary signed originals. In a
disposable copy of `semantic.write_initial_book_body`, compare the exact
typed first-revision Fact rows and Source members as sets in both
directions, in place of separate append and seal functions. Require the
same raw limits, subject, owner, canonical member keys, order and digest.
Redirect only the named body call in the candidate arm. Keep all material
rows, normal per-row and deferred checks and the complete signed response.
Run 128 requests per arm at each of widths 1, 4 and 8, then repeat in the
opposite width and arm order with durable PostgreSQL.

| Width | Rollbacks, original / set | Body ms per completion | Whole CPU ms per success | WAL bytes per success |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 0 / 0 | 1.710 / 1.647 | 16.86 / 19.12 | 92,757 / 210,660 |
| 4 | 78 / 50 | 2.103 / 1.979 | 23.05 / 20.99 | 148,718 / 70,181 |
| 8 | 74 / 80 | 2.295 / 2.259 | 23.49 / 24.68 | 60,747 / 241,352 |

All 1,536 originals retained their three events, sealed three-member
Source, four History associations, twelve-image packet and initial
holder. Twelve replays and seven rollback controls passed. The first
edit retained actor and operator custody, and interrupted erasure and
cold rename passed. The generic plan sample concerned the command
receipt only. This trial cannot assign retry differences to the
[private holder receipt](parallel-diagnosis.md#why-independent-originals-can-force-a-retry-at-commit).

At width one both arms issued 25 calls per successful creation. The two
procedures together cost 0.506 ms inclusive out of 23.0 ms elapsed.
Removing 0.436 ms of their own execution required 0.325 ms more in the
caller to prove the same data. The actual body saved 0.063 ms. At width
eight the second arm was faster in both orders. Neither CPU nor WAL
showed a consistent reduction. Keep the shared Source implementation.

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
