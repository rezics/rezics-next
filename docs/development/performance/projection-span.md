# Paying for both Book projections

The unit is **one durable original through both physical publications**.
Count the independent Subject writer and Discovery copy. The creation
transaction, Links, Page, foreground Search and HTTP responses have separate
budgets. An observed success requires both publications by 15 s. Keep late
work and failed attempts in the cost even when the HTTP request timed out.
These data diagnose the worker. They cannot certify capacity.

## Which service is scarce?

Use the [arm ledger](models/projection_span.csv). For each lane integrate
individual active grants and page grants through the final sample, then
divide by *all* committed originals. Exclude parked transport, visibility
and reentry waits. Keep completed client SQL calls and their elapsed times
on a separate clock. Multiple queries can overlap, and one leader can pay
for several peers. Database planning and execution are a third clock.
They are already inside the client intervals. None of these is CPU.

| Run and arm | Offer/s | Both by 15 s / originals | Subject + Discovery active ms | Client calls / ms | SQL body calls / ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| destBillB 2 | 105 writes | 2,491 / 2,491 | 34.74 + 26.42 | 33.01 / 45.30 | 22.93 / 35.97 |
| laneCostB2 3 | 105 writes | 2,954 / 2,954 | 26.41 + 18.93 | 32.05 / 33.92 | 22.27 / 26.56 |
| laneMixB 1 | 1,000 mixed | 1,831 / 1,831 | 33.07 + 25.74 | 32.96 / 44.07 | 23.16 / 35.44 |
| laneMixB 4 | 1,000 mixed | 2,184 / 2,209 | 46.26 + 39.93 | 34.60 / 41.65 | 24.66 / 34.02 |

At 100 originals/s and the third laneCostB2 price, the two lanes alone
consume 4.53 active grants on average. Suppose each removed SQL body
saves its entire average elapsed time, controls stay unchanged and
everything else is fixed. Halving active service would require saving
`0.5 × 45.34 / 26.56 = 85.4%` of body time, leaving about 3.26 average
bodies. Just the Subject enrollment, launch and settlement take three.
The first laneMixB arm needs 83.0%. In its final arm even the entire query
bill is less than half the active time. The [overlapping Review census](parallel-diagnosis.md)
makes this last arm unsuitable for estimating ordinary service.

Routing the sixteen repair counters separately reduced conflicts, but
the final two laneCostB2 arms still required 32.05 and 32.86 calls. The
difference of 0.81 includes the whole submission mix. Saving a four-call
retry on 205 out of 1,000 originals would save 0.82 calls. It cannot
halve service. Nor can releasing more grants for an already parked refresh.
[Earlier shared intake](indexing-and-relays.md#concurrent-publication-and-freshness-checkpoints)
still required every separate owner comparison. Similar ordinary fields
observed at two positions do not authorize reuse across those positions.

## Ordinary admission is a separate limit

The [worker](../../../services/kernel/src/worker.ts) gives the main pool the
sessions left after the relation thread. With 10 shared sessions each
[Search lane](../../../services/kernel/src/search/runner.ts) admits nine
ordinary homes and competes for the same nine active grants. With 18
including seven on a separate thread, the corresponding counts are ten.
With 18 unsplit the per-lane ordinary bound is sixteen. The scheduler
charges an [ordinary transport wait](../../../services/kernel/src/events/relays.ts)
and the ready queue until readmission against ordinary homes. A separately
funded visibility wait or its readmission queue instead occupies one of 32
Subject homes or one of nine, ten or sixteen Discovery homes respectively.
A full visibility budget keeps the ordinary charge.

| Run and arm | Ordinary ms S / D | Visibility incl. readmission ms S / D | Fixed-price bound with 9 ordinary homes S / D per s | With 10 S / D per s |
| --- | ---: | ---: | ---: | ---: |
| laneCostB2 3 | 102.57 / 99.65 | 209.98 / 67.91 | 87.7 / 90.3 | 97.5 / 100.4 |
| laneMixB 1 | 115.46 / 116.94 | 202.23 / 84.58 | 78.0 / 77.0 | 86.6 / 85.5 |

Divide each home budget by occupied seconds per original. At 100/s the
first row consumes 10.26 and 9.96 ordinary homes, while 21.00 and 6.79
visibility homes suffice on average. The second row needs 20.22 and 8.46
visibility homes. Moving another 10 ms from ordinary to visibility costs
one more parked home at that rate. Subject has more room for this than
Discovery. Cutting only active grants in half in the second row would
still leave Discovery over 100 ordinary ms.

These are sensitivity estimates. Both B measurements have ten shared
sessions. No split worker trace was available. On the actual unsplit
18-session broadA worker, ordinary Subject / Discovery prices reached
159.73 / 134.74 ms in arm 1 and 202.50 / 172.84 ms in arm 4. Those
measurements include waits under a different offered load and placement.
An average room calculation cannot promise that a queue will drain or
that its last original will be fresh.

## Work that survives a successful commit

These are **top-level statement** totals from paidHandoffA2, before
intervention. Each cell gives calls and PostgreSQL planning plus execution
ms per original, through drain. The 105/s offer was writes only. The 600/s
offer also ran Search and Detail. The signatures are a diagnostic census
of exact ordered procedure and relation names, not an application trace.
A statement shared with another path can contribute. A stopped or aborted
attempt may have no completed statement entry.

| Signature | 105/s calls / ms | 600/s calls / ms |
| --- | ---: | ---: |
| Subject reserve | 1.009 / 1.56 | 1.001 / 1.75 |
| Subject launch | 1.001 / 0.89 | 1.00 / 1.05 |
| Subject settle | 1.069 / 1.82 | 1.051 / 2.16 |
| Discovery intent, scalar or grouped, and group settlement | 0.50 / 1.60 | 0.61 / 2.11 |
| Local Discovery keys | 1.00 / 0.73 | 1.00 / 0.85 |
| Listing | 2.00 / 0.37 | 2.00 / 0.40 |
| Opening headers, selected keys and statement disclosure | 2.96 / 2.30 | 3.02 / 2.71 |
| Relation reanchor and empty-credit close | 1.18 / 0.44 | 1.20 / 0.49 |
| Scheduled checkpoint with maintenance support | 2.011 / 2.03 | 1.995 / 2.99 |

One fresh enrollment does not authorize a dispatch. The [launch](../../../services/kernel/src/search/subject-birth-custody.ts)
reopens the pending checkpoint, reset revision and mutable envelope after
the Source and physical allocation checks. Only the delivered intent can
reach settlement. The two receipt transitions are in **one** transaction.
Collapsing them to a single writer update changes the repair trigger's
old-row evidence. The settlement position also supplies a real event. Its
existence alone cannot establish another consumer's successful apply.
Discovery still has reverse dependencies, partial delivery and per-home
visibility checks. Keep the independent final comparisons, including a
lost checkpoint race after a successful bulk.

## Which obligations can share work?

1. **Checkpoint wait.** The scheduled maintenance query at 105/s returned
   2.024 rows in 2.011 submissions per original. At 600/s it returned
   2.009 in 1.995. Returned rows per call include skips and do not reveal
   exact submitted widths. They give little evidence of a payoff for
   holding an active writer grant for a one-millisecond timer. A writer
   that opens the home now [collects ready peers in the same turn](../../../services/kernel/src/events/scheduled-checkpoints.ts).
   An active home still queues its next comparison. The existing prepared
   SQL inspects at most four extra positions and stops coverage at the
   first unproved one. The transaction still locks and compares each
   checkpoint separately.
2. **Rated Source.** The 105/s opening and the fresh credit close each
   observed 1.996 rows across 0.592 calls per original. This is already
   3.37 keys per four-key window. There is almost no evidence of saving a
   whole duplicate Book by requiring two owners to arrive together. Pay for
   actual groups. Read the active home and Subject headers in one opening
   statement. The opening still holds its original repeatable-read snapshot
   through rating and all applicable provenance checks. Preserve the later,
   independent relation reanchor, current release comparison and credit
   close. Each single-statement recheck now uses its own finite checkout.
   A composed release needing another statement discards the incomplete
   close and reopens the entire check on a fresh read-only transaction,
   using the same deadline. All owners revalidate their position floors.
3. **Planning.** In the 105/s census, 2.59 of 3.03 ms on local Discovery
   keys plus the opening and disclosure signatures was planning. The
   600/s figures were 3.03 of 3.56 ms. Give those fixed queries names on
   the applicable bounded paths. Keep parameter binding, actual joins,
   per-property limits and automatic plan selection. A name does not
   imply generic reuse or a fast plan.

A successful ordinary tagged cohort with a base release saves one header
exchange, one transaction setup exchange and two sets of three transaction
controls. At 0.592 groups that exposes 4.74 client exchanges per original.
At the destBillB arm 2 price, the matching exposure is 4.82 calls
and 6.08 ms per original at the observed average price in each class.
This sensitivity assumes all matching openings, relation headers and
credit checks are paired and eligible. Empty controls can cost much less
than the average body. Do not add this figure to the database planning
budget or claim the resulting sum as realized savings.

## Native Source comparison

On C, the real rated reader observed 24 authenticated creations of tagged Books with word
counts in distinct homes. Both variants read the same database through
one application connection with the ordinary planner. The control was
the preceding reader at `029740f039e11`. The order was control, candidate,
candidate, control for each width. Each block read 42 groups and dropped
the first 12 from elapsed time. All results, including warmup, matched
the independently read control projections.

| Distinct homes | Calls per group before / after | Mean elapsed ms per group before / after | Candidate block medians ms |
| --- | ---: | ---: | ---: |
| 4 | 23 / 15 | 8.47 / 5.00 | 5.26, 4.58 |
| 2 | 23 / 15 | 8.14 / 4.53 | 4.24, 4.49 |

At the end of the pair each of the five named opening and selection
statements had 163 generic and five custom executions. The price includes
actual native decoding and client dispatch. It excludes any queue before
a cohort opens and both destination writes. At the 105/s exposure, even
3.5 ms saved for each of 0.592 groups gives only about 2.1 ms per
original before overlap. Membership, metering and composed releases can
make this smaller. The [credit race](../../../services/kernel/test/semantic/credit-search.test.ts)
also changes a selected author after opening in each execution mode. The
changed Book must fail admission while its independent sibling retains
the correct rating.

## Checkpoint on a growing home

A separate C control alternated timer, same turn, same turn, timer on a
single connection with the original checkpoint statement. Each pair of
consumers and each singleton advanced its own exact predecessor over zero,
one or four eligible markers. For each block discard four warmups and
measure 40 more claims. On the completed run the twelve timer blocks
averaged 1.06–1.27 ms apiece before checkout. Same-turn dispatch took
0.005–0.029 ms. The check required one statement per turn in both cases.
This exposes about two grant ms per original at the observed call rates.
A larger cohort loss or a higher worker SQL bill can reverse that result.

The first timing run exhausted the diagnostic's 25 s budget partway
through the singletons. On its isolated rerun, the two-consumer mean
statement time with 1,408 outbox positions dropped from 92.2 ms to
2.73 ms between consecutive same-turn blocks. A timer comparison alone
would have confounded unrelated database work with the scheduling change.
Use actual rows and loops to test the access path independently.

A second C comparison prepared the old statement at `029740f039e11`
and its [replacement](../../../services/kernel/src/events/advance-scheduled-checkpoints.sql)
in one backend, separately at each cardinality. One home had only
well-formed singleton markers. Two consumers supplied a successful
application ending four positions before the head. Each trial checked
the exact resulting checkpoint for both and rolled back that update.
The plan capture used `EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, FORMAT JSON)`.
The first query and the seventh query used automatic planning. Both
variants had five custom uses and two generic uses by the seventh call.

| Positions | Slot-zero rows × loops before / after | Home probes before / after | Total hits before / after | Seventh execution ms before / after |
| --- | ---: | ---: | ---: | ---: |
| 176 | 176 × 2 / 1 × 8 | 352 / 8 | 1,091 / 58 | 5.593 / 0.286 |
| 528 | 528 × 2 / 1 × 8 | 1,056 / 8 | 6,390 / 74 | 36.099 / 0.294 |
| 1,408 | 1,408 × 2 / 1 × 8 | 2,816 / 8 | 11,357 / 75 | 6.482 / 0.298 |
| 16,384 after ANALYZE | — / 1 × 8 | — / 8 | — / 74 | — / 0.295 |

The [plan observations](models/projection_span.plans.csv) retain rows
per loop, actual loops and shared hits for the slot-zero outbox scan
(`e`), the index-only check for a contradictory later slot (`extra`)
and the active partition (`h`). All were index scans. The anti-join
against candidate distances previously visited every eligible marker
at that home and reopened the partition and extra slot check for each.
Both forced plan modes and the first execution showed the same counts
as the seventh. Scalar subqueries correlate the full primary key for
each position and check the absence of any positive event sequence.
An absent row or failed condition ends coverage. Under the same prepared
statement a singleton needed four slot-zero probes and a missing tail
needed no owner or extra-slot probes. The [permanent control](../../../services/kernel/test/relays-order.test.ts)
exercises 4,096 positions before a statistics refresh and corrupts one
slot to verify the first two consumers stop together before it.

The direct timings are single observations, sensitive to the particular
page and statistics state. Real paidHandoffA2 averages were 79–109 hits
and 0.79–1.38 ms of execution per statement. The major protection here
is for an accumulating hot home. Multiplying the 528-position price by
two calls per original would overstate the ordinary workload.

## One return from Subject visibility

A positive initial Subject bulk used to reacquire the ordinary admission
and active grant before sending the allocation GET, then give back the
grant and acquire it again. The [writer](../../../services/kernel/src/search/writer-guard.ts)
now performs these two transport operations in order within one visibility
wait. It sends no new native work until readmitted. The initial allocation,
pre-dispatch check, full bulk and post-bulk GET all remain. Each allocation
page seals before the physical request and accepts at most 32 callers.
The 24 ms spacing rule, transport deadlines and recovery rights are
unchanged. At most one external phase is outstanding per participating
home. With nine ordinary slots and 32 visibility slots there are still
at most 41 such homes. The split worker allows at most 42.

At 100/s, moving a hypothetical 12 ms allocation wait per eligible
original shifts 1.2 homes from ordinary admission to the parked class
when funded. The laneCostB2 arm 3 sensitivity becomes 90.57 ordinary
ms and 221.98 parked ms. This alone falls slightly short of the
90 ms ordinary target with nine slots. It does remove one grant return,
including one opportunity to queue. If parking is full, only that
return goes away. The observed aggregate request charge per Subject
was 1.30 ms in that arm. It cannot identify the collection delay or
price a specific shared GET. Measure the actual change in both
occupancy classes, both 15 s outcomes, refresh widths and failure
counts before inferring a throughput gain.

The [native writer controls](../../../services/kernel/test/search/subject-guard-drain.test.ts)
on C observed one final visibility return per successful scheduled home
without a subsequent allocation return. A failed allocation retained the
positive reply for recovery. Moving the native write alias immediately
after a real successful GET blocked both settlement and retention. The
dispatch stayed pending until the gate was restored and recovery proved
the physical winner. Both protocols can wait between GET and settlement.
Neither serializes an out-of-band cluster mutation against PostgreSQL.
Current gate, epoch, token, version and intent checks remain mandatory.

## Reproduce the ledger

From this directory pass the returned series directories to the
[reducer](models/projection_span.py).

```sh
python3 -B models/projection_span.py destBillB="$E/destBillB/data" \
  laneCostB2="$E/laneCostB2/data" laneMixB="$E/laneMixB/data" \
  paidHandoffA2="$E/paidHandoffA2/data" broadA="$E/broadA/data" > models/projection_span.csv
```

The reducer checks physical evidence, arm order and completion. Arm zero
is the first offer. Missing worker coverage or an unobserved separate
executor leaves grant and client columns blank. Start and end errors are
signed offsets in ms from the worker's nearest interval boundaries.
Conflict columns are whole-arm counts. Database costs are per original,
including shared intake across consumers only in its separate column.
Nested SQL is excluded. A changed statistics reset or deallocation count
disqualifies the whole statement comparison. The paidHandoffA2 1,000/s
arm lost an entry and supplies no statement prices. The signatures here
apply to the pre-intervention build. After combining the owner and Subject
headers, its normalized statement may coincide with the later reanchor.
Use the native client phase observation to distinguish them.
