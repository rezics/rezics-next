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
old-row evidence. In this baseline the settlement position also supplied
a real event. Its existence alone cannot establish another consumer's
successful apply.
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

## Discovery acknowledgement timing

A native C crossover exercised two cohorts of 160 signed originals. The
first fixture ran control then candidate, the second candidate then
control. Each arm had 80 originals. A single larger fixture reached the
signed rate limit, so the comparison uses separate fixtures at the same
admission settings. Keep eight active grants, ten ordinary homes, ten
parked homes, a 50 ms dispatch cadence and the existing 100 ms refresh
cadence. The candidate registered a positive bulk acknowledgement for
the next refresh before the sender returned to ordinary admission.

All 160 originals in each protocol settled. Under the existing protocol
only 14 acknowledgements missed the first eligible barrier. All fourteen
were the seven followers of the first packet in each fixture. Earlier
registration eliminated those misses. Beyond startup the warm mean
intervals from release to barrier were 42.40 and 48.56 ms for the
control and 46.16 and 47.77 ms for the candidate. Total client SQL calls
rose from 1,985 to 2,025, bulks from 29 to 31 and refreshes from 15 to 16.
Process CPU was 660 and 714 ms respectively. Elapsed time changed by
−98 ms in the first fixture and +51 ms in the second. Host pressure
delayed setup. These elapsed samples cannot establish a throughput gain.

Keep the existing handoff. The candidate changed an independently tested
[visibility wait](../../../services/kernel/test/search/discovery-book-birth-publication.test.ts)
and the proposed steady-state barrier loss was absent. The exposed time
belongs mainly to waiting for the next physical refresh.

## What the writer notification costs

In the 60 s homeA write offer at 105/s, 4,926 originals made both
indexes within 8.098 s. Through drain the original-position ledger
contained 4,926 creations, 4,928 Search writer events, 5,742 Link
events and 1,852 Page events. Seven consumers each traversed all 17,448
positions. The marker had zero History consumer effects. The corresponding
1,000/s mixed offer produced 3,002 births and 3,004 writer events. For
each arm count the delta of slot-zero events by type, then sum each
consumer's actual checkpoint displacement. Do not infer SQL writes from
the number of positions.

| homeA offer | Positions per original | Logical consumer advances | Checkpoint row updates | Partition updates | Outbox inserts |
| --- | ---: | ---: | ---: | ---: | ---: |
| 105 writes/s | 3.542 | 24.794 | 17.119 | 4.184 | 6.413 |
| 1,000 mixed/s | 3.409 | 23.861 | 18.438 | 4.009 | 6.009 |

Position and effect counts are from retained rows. Table activity comes
from PostgreSQL statistics through the drain sample and includes retries
and work by other owners. Collection delay can shift counts between arms.
A private confirmation for every birth would remove one positioned write
and seven logical advances at these exposures. That is 28.2% and 29.3%
of logical advances. Exact suffix consumption can already coalesce the
marker with its predecessor. The avoided updates must be measured.

The [Subject reservation](../../../services/kernel/src/search/identity-epoch-participant.md#native-ordering-and-non-resurrection)
leaves the confirmed writer on the exact original key. The single marker
contains an empty object and no subject. History classifies it as
[non-personal](../../../services/kernel/src/history/contract/contracts.ts).
The two Search consumers can skip this maintenance position. Links,
Page, provider review, rating classification and effects receive no
new work from its payload. The 30 s
[takeover check](../../../services/kernel/src/search/identity-epoch-participant-enroll.sql)
dates positioned enrollment by its own event and a reservation by its
native start time. It never needs a marker for a later positive outcome.
No nonordinary marker is removed.

The publication fence, writer token, repair revision and winner
comparison still cover the transition. Enrollment invalidates prior
repair evidence. A pending token cannot prove a winner. Only a validated
initial acknowledgement for the same unchanged reservation can close
at the source cut without advancing the clock again. The rank owner
takes the durable effect in that transaction. Erasure still checks the
exact settled transaction under its independent fence. A withdrawal
requires its own deletion evidence. Neither the private ACK nor a
checkpoint opens disclosure or supplies a canonical identity receipt.

Compare the same committed originals through drain, including the new
confirmation query, checkpoint work, every receiver's occupancy, retries,
lag, useful HTTP outcomes and both publication deadlines. A reduced
marker count without lower limiting service rejects the capacity claim.
To restore positioned settlement for new positives, dispatch the
existing positioned operation and retain both reader kinds until the
previous observed holders have been replaced or retired. The database
rejects a downgrade with live observed visibility.

## A shared current observation for the two physical writers

Both destinations already coalesce a [rated Source read](../../../services/kernel/src/search/credit-index.ts)
over at most four homes. Subject commits enrollment first. Discovery
can arrive earlier. A late peer or a different cut reopens the proof.
The prior 105/s charge of 0.592 groups per original exposes 4.74 calls
at the saving of eight above. Applying that exposure to the laneCostB2
arm 3 mix gives a sensitivity of 27.31 remaining calls per original.
Even perfect groups of four at 15 calls would save only another
`15 × (0.592 − 0.25) = 5.13` submissions and about 1.71 isolated leader
ms. Combining client and occupied grant time would double-count the same
intervals.

Three submissions across four fully paired homes including both listing
lookups and the prior Discovery inventory would expose
`15 × 0.592 + 2 + 1 − 3/4 = 11.13` calls per original. That assumption
does not survive the actual order. Discovery needs its inventory before
it knows whether to withdraw or read an original. Subject cannot read
anything before committing its enrollment. The creation event gives a
key. Neither the event nor an original fact proves current selection,
visibility, rating, collection count or rights to the referenced inputs.

The [bounded observation](../../../services/kernel/src/semantic/book-index-opening.ts)
uses the actual funded tickets in the existing admission interval.
Matching Subject and Discovery tickets for one ready Book can share this
input. A singleton or multiple independently admitted Books can use the
same statement. A later ticket cannot inherit a sealed result.
The eligible set and normal fallback are defined by
[Search](../../../services/kernel/src/search/README.md#initial-book-input).
There is no retained result, new durable payload or extra admission.

For a tagged eligible cohort the budget is five client submissions.
Read the entire first revision with the owner, current terms and active
selection, disclosure and provenance, base release and rating absence.
Reanchor foreign and local relation headers, confirm the active release
and close the admitted credit selections independently. Only then read
the eligible Library listings. The two writers receive independent mutable
copies. Keep Discovery's prior copy inventory and reverse work separate
in both controls.

At 0.592 groups and two listing requests per original the corresponding
exposure is `(15 − 5) × 0.592 + 2 = 7.92` fewer calls per original.
This is 24.7% of 32.05 Subject and Discovery calls or 10.9% of 72.67
worker calls in laneCostB2 arm 3. Those percentages assume the same
mixture and full eligibility. A one-key group previously used the scalar
reader, so use measured scalar prices for those groups in a live bill.
An ineligible opening can add one query before the ordinary path.
Unpaired work can still benefit from fewer exchanges even when no
same-key reuse occurs. The corresponding prior 105/s arm returned
1.996 closing credit rows per original, or about 3.37 distinct keys per
group. With exactly one successful read per destination, at most about
0.4% of originals could have shared one observation across both writers.
A retry or fallback breaks that inference. Price first-revision attempts,
successful inputs, general reader fallbacks and the total drain before
attributing a gain to the pairing rate.

Use the same no-eviction criterion as the earlier census. Identify the
new opening by its top-level `WITH` and first eight table references
in order, independent of function inlining. These are
`semantic.search_selection_state`, `semantic.redirect`, `semantic.revision`,
`semantic.definition_activation`, `core.partition`, `semantic.fact`,
`semantic.search_selected` and `semantic.hidden_candidate`. Opening rows
precede credit and target checks. Grouped listings use `SELECT` on
`library.subject_listing`, with one row per eligible key. The ordinary
lookup uses `WITH` and only returns present listings. Other queries with
the same signature can also contribute.

Retain one transaction per native home for each irreversible Subject
boundary. A successful enrollment precedes any source work. Durable
intent precedes transport. Confirmation consumes exact transport evidence.
A single transaction cannot span the network or settle another owner's
checkpoint. Independent dispatch and completion groups can share transport
while retaining exact per-item effects. One-sided failures still require
replay of the affected destination. Matching creation IDs alone never
justify advancing both predecessors.

## Comparing the first-revision observation

The [scheduled writer case](../../../services/kernel/test/search/discovery-book-birth-dispatch.test.ts)
runs the Subject and Discovery relays separately. Each must submit the
initial observation, reanchor the relation, close credit and read Library.
Subject must reserve before observing, then launch afterwards. Check
settlement and the same original position in each independent physical
owner. In the growth control the initial statement for two keys examined
two Subject rows by index both at 1,024 and at 8,192 unrelated Books.
That bounds the measured holder scan. It does not measure every join
under a generic plan.

The [native input comparison](../../../services/kernel/test/semantic/credit-search.test.ts)
on C used authenticated Book creation with two labels, a keyword and a
word count, one ordinary pool connection, a verified base release and
the automatic planner at `16ce7d23b73c3` plus this change. Each block
reads eight roster inputs. The order is ordinary, compact, compact,
ordinary with no timing discard. The four-home control uses the existing
rated cohort. A singleton control uses the actual one-Book rated reader.
The paired check requires **five** dispatches to return both inputs at
two homes including counts. The timing comparison covers the rated Source
alone. It excludes ticket collection, Library and both physical writes.

The first four-home trial measured 15 to four submissions per group,
6.225 to 3.806 ms elapsed, and 2.997 to 1.808 ms of process CPU. Its
subsequent negative fixture incorrectly attempted to delete activation
history. The database refused the deletion. The corrected fixture leaves
the advanced head in its disposable database. That run passed the
live credit, release advance, withdrawal, changed terms, rating and
reader-identity controls with the following measurements.

| Distinct Books | Calls per group before / after | Mean elapsed ms before / after | Mean process CPU ms before / after |
| --- | ---: | ---: | ---: |
| 4 | 15 / 4 | 6.51 / 3.46 | 3.31 / 1.65 |
| 1 | 18 / 4 | 5.17 / 1.46 | 2.67 / 1.16 |

The four-home elapsed delta at 0.592 groups exposes about 1.80 leader
ms per original. This would free 0.18 active grants at 100 originals/s
if the isolated cost reproduced under load. The application process
delta excludes database CPU. Grouping Library before handing back the
two inputs can reduce overlap with analysis. The first candidate block
includes initial planning. A change in the general reader's prepared
statement handling also changes the comparison. Use the integrated rate
and full drain to decide whether this saves the limiting resource.

## Can one confirmation replace another commit?

Keep the [three Subject transitions](../../../services/kernel/src/search/subject-birth-custody.ts).
The [late-write rule](../../search/proposals/index-erasure.md#late-write-rule)
requires a durable owner even for the first Source or sort-key read.
A conditional launch at enrollment would leave the same durable state
for a process that died before reading and one delayed after sending.
The owner could neither release the first safely nor recover the second
by its exact intent. A later comparison of the local head cannot recover
the selected foreign evidence. A positive initial write also supplies
no proof that a later withdrawal deleted its copies.

The [command boundary](../../architecture.md) limits each durable write to
one partition. For independent uniformly placed births at 100/s on 4,096
homes, suppose each home could collect every arrival for `t` seconds
after the first, then commit them all at once. The expected width is
`1 + 100t/4096`. At 20 ms that would remove 0.049% of commits and at
300 ms 0.73%. Even spending the entire 15 s, leaving no time for
transport or confirmation, would remove 26.8%. This estimate assumes
Poisson arrivals and no other work. A hot home or existing backlog can
have a different distribution. Physical dispatch already spans homes.

The exact pending birth and predecessor checked by confirmation expose
one possible same-home saving. [Events](../../../services/kernel/src/events/log.ts)
could accept a terminal confirmation together with its checkpoint CAS
after a single successful apply. That would still require the predecessor
lock, reset revision, update and freshness trigger. A lost COMMIT would
need proof of both outcomes. Even with no other effect, callback, blocked
position or maintenance tail, at most one submission disappears. It may
already be shared with another consumer.

Across **all** worker owners, laneCostB2 arm 3 spent 88.62 active ms and
72.67 client calls per birth through drain. LaneMixB arm 1 spent 116.77 ms
and 73.89 calls. Sum active and page grant intervals across owners and use
all four query categories in the [worker observations](models/publication_work.py).
At the two Search lanes' mean SQL body prices, eliminating a whole body
would expose 1.19 and 1.53 ms respectively, about 1.3% of the worker
bill. That sensitivity even counts the work the checkpoint must retain.
Keep the independent checkpoint. At nine grants and 100/s the price must
fall to 90 ms across all owners before allowing any slack.

### What removing three client exchanges actually saved

On C at `785ef2ecca8c9`, a disposable variant of the
[scheduled Subject writer](../../../services/kernel/test/search/subject-guard-drain.test.ts)
submitted the serializable start, local timeouts and parameterized
reservation with one PostgreSQL extended-query Sync per phase. The body
returned its transaction clock and active owner fence. History validation
requires a live command with that clock. Keep COMMIT separate, after
the command checks the result. Sending it in the first group would bypass
the application's decision to abort.

Use a durable database, one scheduled home at a time and an actual physical
index. Create a fresh Book on a previously unused home for every apply.
Warm each path once. Run ten originals per block in `ABBABAAB` order,
with A the named statement and B the grouped unnamed statement. Sum client
time for the three phases per original. Check the ordered submissions,
visible settlement, released writer and checkpoint each time. Separate
loss injections dropped the COMMIT reply at each phase. Only confirmation
could leave a covered checkpoint. A changed opening event ID left no
writer or progress.

| Per original, 40 per path | A | B |
| --- | ---: | ---: |
| Client submissions for reserve, launch and confirm | 9 | 6 |
| Mean ms before the three commits | 2.80 | 3.04 |
| Mean ms in the three commits | 19.38 | 19.00 |
| Mean / median ms in all submissions | 22.17 / 22.01 | 22.03 / 22.49 |
| Nearest-rank p90 ms for the entire scheduled relay run | 187.28 | 187.26 |

The three start calls together cost 0.65 ms on average. Grouping removed
their separate waits while changing parse reuse and response decoding.
The larger combined pre-commit interval rules out crediting that entire
0.65 ms as a saving. The test does not separate the parse and decode
costs. COMMIT alone consumed 87% of control submission time and still
required three durable acknowledgements. Refresh timing also varied by
block. Keep the named command path. This isolated diagnostic supplies no
mixed-service capacity estimate.

### Actual use of physical groups

Take the nearest publisher intervals at 5 s and 25 s of each 30 s offer.
Integrate [occupied grants](models/parallel_service.py) over the interval.
Count completed native operations and independently subtract the confirmed
counts in the nearest publication samples. The maximum sample mismatch
was 235 ms. The counts include work crossing either boundary. They give
throughput ratios without identifying individual group members.

| Run and arm | Interval s | All active / 9 | Ordinary homes Subject / Discovery, each of 9 | Parked homes Subject / Discovery | Confirmed Subject / Discovery | Subject bulks | Discovery bulks / refreshes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| laneCostB2 3 | 20.005 | 7.51 | 8.32 / 8.11 | 16.79 / 5.49 | 1,601 / 1,594 | 197 | 446 / 197 |
| laneMixB 1 | 20.031 | 7.36 | 7.28 / 7.55 | 12.61 / 5.45 | 1,240 / 1,250 | 187 | 372 / 195 |

The first interval saw 8.13 confirmations per Subject bulk, 3.57 per
Discovery bulk and 8.09 per Discovery refresh. The second saw 6.63, 3.36
and 6.41. Compare [32 Subject places](../../../services/kernel/src/search/subject-birth-window.ts)
and [eight Discovery places](../../../services/kernel/src/search/discovery-book-dispatch.ts)
with the roughly ten and five new originals arriving at 100/s during
100 and 50 ms respectively. Raising the group ceilings alone would leave
the arrival and refresh clocks in place. A larger change needs to remove
work from the ordinary admissions and the receiver grants together.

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
Use the native client phase observation to distinguish them. The reducer
reports private confirmations separately from positioned settlements
when they appear in the sanitized statement census.
