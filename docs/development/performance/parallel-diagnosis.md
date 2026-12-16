# When fewer conflicts do not give more useful work

Use [the service model](parallel-creation.md) and
[the acceptance contract](../../goals/performance.md#acceptance).
Keep every failure in the original series. Explain a reversal by changing one
mechanism with a prediction for the intermediate result. A better final rate
alone cannot show why it improved.

## A faster response can precede a later publication

The [second routing crossover](models/repair_cost.csv) on B kept all sixteen
revisions in the reader. It used the reverse order, two HTTP listeners, 16 data
sessions, 240 writers, ten worker sessions, one executor and the same 30 s offer
of 750 Detail, 150 complete ranked journeys and 100 contributions per second.
A 65/s contribution-only interval preceded it. Every start was issued. No wrong
answer was recorded. Each row below includes failures and late replies.

| Order | Destinations | Timely Detail / ranked / create per second | Failed / late | Subject conflicts per 1,000 commits | Both within 15 s | Last upper bound, s |
| ---: | ---: | --- | ---: | ---: | ---: | ---: |
| 1 | 16 | 702.57 / 135.23 / 60.57 | 3,021 / 28 | 152 | 1,831 / 1,831 | 3.042 |
| 2 | 4 | 741.83 / 147.43 / 64.07 | 1,370 / 30 | 334 | 1,934 / 1,934 | 6.021 |
| 3 | 4 | 746.63 / 148.80 / 67.27 | 1,091 / 28 | 339 | 2,036 / 2,036 | 5.065 |
| 4 | 16 | 746.27 / 148.90 / 73.17 | 926 / 24 | 109 | 2,184 / 2,209 | 15.781 |

The wider routing lowered conflicts and occupied Subject query time in
both directions. Creation throughput changed sign on reversal. For the
last pair, call counts **added** 0.60 ms per commit while lower time per
call saved 4.07 ms. At the same width, the last arm returned more timely
receipts than the first. Its 25 missed bounds were all Subject. Discovery
met all 2,209. The monitor bounds actual delivery from above. The data
cannot distinguish an actual late copy from a copy proved late by polling.

### Which work began during the offer?

Use the [sampled flow](models/scheduled_flow.csv) for laneMixB. Take the
nearest physical observation to each 10 s boundary and use the actual time
between samples. Independently use the nearest complete worker intervals.
The last arm began at 03:00:08 UTC on 15 December 2026. The preceding arm
began at 02:59:28. Both ran on the same durable database.

| Nominal seconds | Births seen | Subject confirmed | Discovery confirmed | Other worker BEGIN calls | Other query seconds |
| --- | ---: | ---: | ---: | ---: | ---: |
| 0–10 | 653 | 576 | 560 | 3,079 | 19.61 |
| 10–20 | 760 | 393 | 438 | 5,810 | 42.07 |
| 20–30 | 786 | 380 | 424 | 4,891 | 42.77 |

At the middle interval, Subject confirmations slowed to 39/s despite more
new originals. The preceding arm's corresponding interval had 651 other
begins and 12.67 overlapping seconds of other queries. These are all
worker SQL activities outside the four primary projection owners. One
activity can overlap another on a separate session. Neither this category
nor a cumulative PostgreSQL table counter identifies a specific workflow.

In the same [before, close and drain captures](models/sweeps.csv), Review
census installations rose by 2,267 during the offer and another 1,235 by
drain. Workflow rows rose by 2,292 and 1,245. The offer also saw 7,106
operation outputs and 16,283 workflow writer fence updates. Compare
0 installations, 58 workflows, 89 outputs and 280 fence updates on the
preceding offer. The persistent [hourly schedule](../../../services/kernel/src/content/work.ts)
runs at minute zero UTC. A new database can start with every installation
absent. The existing scheduler skipped some *completed* homes on later sweeps.
It still launched a partition child for every missing home, even if there
was no raw Review key from which to build a census.

The same counters identify affected samples on all three hosts. For example,
stepsA at 1,000/s included 966 new installations during the offer, broadA at
600/s included 1,085, and threadC at 360/s included 1,164. The pricedThreadA
and listenerSpreadA 1,000/s samples recorded none. Do not assign their losses
to the sweep or use the older overlapping arms to isolate an executor effect.
A shared host, cache state and ordered catalogue growth can also change prices.

### How to test a scheduling change

At N active homes the [due selection](../../../services/kernel/src/content/review-discovery.ts)
already requires at most `ceil(N / 100)` durable selections per sweep.
Let M be the number requiring a partition child under existing rules and V
the number of these proven uninstalled and raw-empty on active unmoved homes.
An invalidation can withhold a page but cannot create a local Review. The
selector needs M − V children and still rechecks every home. For
N = M = V = 4,096 this predicts a decrease
from 4,137 to 41 selections plus children. It predicts no child reduction
when every home contains a Review. The comparison excludes parent steps,
retries, output storage and the per-partition pages themselves.

Run the [scheduled maintenance diagnostic](../../../services/kernel/test/performance/review-sweep.test.ts)
on the original and candidate using a new durable fixture each time. Set
`REZICS_CENSUS_STUDY=1`, `KERNEL_CHECK_DURABLE_DATABASE=1` and
`KERNEL_CHECK_CAPACITY_BUFFERS=1`. Trigger the real registered workflow
twice, including the first installation and a repeated sweep. Check child
workflows, installed rows and durable operation outputs. Cluster WAL includes
other active consumers. A skipped child cannot certify public readiness,
advance a position or survive as a negative answer on a future sweep.
[Content](../../../services/kernel/src/content/README.md#retained-census-installation)
owns the authority and lifecycle checks.

Run `python3 -B models/scheduled_service.py sweeps LABEL=RUN` with returned
series directories. The table collector omits inactive tables. In this
capture a missing installation row in the statistics means zero scans
and zero DML. Require all three DBOS relations. Cumulative statistics may
lag commit. Use `flow` in place of `sweeps` on the shared-executor series
with complete worker capture. Both series have diagnostic routing and
cannot qualify a deployment.

### Which work actually disappeared?

Both C fixtures had 4,096 active homes, zero Reviews and no installations
at first submission. They ran the registered parent twice to completion.
One fixture used the original selector, the other omitted fresh empty
children outside pending invalidation. The later extension to an empty
home during invalidation has its own [native check](../../../services/kernel/test/content/review-census.test.ts).

| Selector and sweep | New children | Installations added | Parent and child operation outputs | Wall seconds | Cluster WAL bytes |
| --- | ---: | ---: | ---: | ---: | ---: |
| Original, first | 4,096 | 4,096 | 12,330 | 207.394 | 157,425,768 |
| Empty check, first | 0 | 0 | 42 | 17.157 | 67,893,424 |
| Original, second | 2 | 0 | 50 | 106.152 | 12,819,432 |
| Empty check, second | 0 | 0 | 42 | 14.074 | 13,268,048 |

The first difference is exactly three durable outputs per avoided child.
Including the parent's common work gives 293.6 times fewer writes to that
table and a 12.1-fold elapsed ratio in these observations. The second
original sweep checked existing generations. It did not repeat the
bootstrap cost. The ratio of output counts then falls to 1.19. The two
samples cannot attribute the remaining wall time to child execution,
installed-cut checks, scheduling or host pressure. The second WAL delta
even has the opposite sign. Do not use the first ratio for ordinary
traffic, populated homes or a steady-state forecast.

### Why two scans of five Reviews can have very different costs

The first [growth fixture](../../../services/kernel/test/content/growth-review-discovery.test.ts)
grew the live prefix as well as the withheld population. Each extra
public page added a complete request and 25 statements. This explained
108, 133 and 158 calls. A sort over three to nine lifecycle changes did
not explain them. Retain three public originals, each erased and restored
through its author, then request the same three live pages and a sparse
continuation. Grow withheld rows and lifecycle entries separately from
the request count.

On C the original left join used a merge on early pages and individual
Post probes midway and at the end. With only Review originals the opener
read five Post rows and the first continuation read six. Holding the raw
limit above the join required only 17 shared hits at 4,096 Reviews,
versus 25 for five explicit probes. The extra point probes appeared to
lose. Add an equal number of unrelated discussions on the preceding
route, ahead of the first Review in the Post index. Repeat both queries
against the same settled population with identical arguments.
Check every returned column and use unforced `EXPLAIN (ANALYZE, BUFFERS)`.

| Earlier discussions | Merge Post rows, opening / continuation | Bounded Post rows | Shared hits, opening before / after | Continuation before / after |
| ---: | ---: | ---: | ---: | ---: |
| 256 | 261 / 262 | 5 / 5 | 26 / 33 | 26 / 27 |
| 1,024 | 1,029 / 1,030 | 5 / 5 | 54 / 27 | 54 / 27 |
| 4,096 | 4,101 / 4,102 | 5 / 5 | 160 / 27 | 160 / 27 |

In the middle and at the end both forms still read five Posts with
25–26 shared hits in this placement. The location of the unrelated
population determines whether a merge pays for the prefix. Limit the
raw keys before the joins and bind each optional read to its key.
The reduction of more than 800 times is local to examined Post rows.
Neither buffer hits nor request latency scale by that ratio.

## What the search handoff model got wrong

The first [handoff forecast](parallel-creation.md#why-six-writer-connections-still-delivered-42-writess)
held the occupied milliseconds per paid, warm disclosure constant. Earlier
completion can release the next waiting members sooner, giving them less
opportunity to share. Separate the inputs by [crossing the clocks](models/handoff_cost.csv)
for pricedThreadA and paidHandoffA2. At 1,000/s on A, the first captured
16,225 warm visitors at 19.7933 ms per payment. The second captured 15,997
at 15.7148 ms. Both used two listeners.

| Warm start times | Earlier mean cost | Later mean cost |
| --- | ---: | ---: |
| Earlier | 5,527 groups | 6,772 groups |
| Later | 5,459 groups | 6,704 groups |

In this replay changing starts alone subtracts 68 payments. Changing the
service price alone adds 1,245 at either cadence. This explains 1,177
of the 1,764 payment gap **inside the model**. The remaining 587 depend
on assumptions that an HTTP start is already eligible, the publication
does not change, every role can join any open roster and service never
varies. A real First and a signed Next retain their own permits, cuts,
deadlines and current checks. Count only visits with a positive data
checkout as payments. No visitor inherits a prior decision.

PaidHandoffA2 [measured](models/rank_service.csv) 7,291 warm payments
and 1.91 occupied data sessions, compared with 8,542 and 2.82 earlier.
Warm and remaining Search visits together used 2.81 sessions. On the 600/s
arm 7,657 top-level rank queries spent 3.11 s planning and 47.10 s executing.
On the 1,000/s arm PostgreSQL [evicted entries](https://www.postgresql.org/docs/19/pgstatstatements.html).
Withhold all database statement deltas for that arm. The independent
listener measured 7,313 completed rank calls in 92.37 summed seconds.
The 71.07 seconds since the database clock samples include projection
evaluation and scheduling on both sides of the socket.

The [journey](models/window_service.csv) still missed the goal. Timely
Detail, Search and Create were 718.15, 140.50 and 52.68/s. All 3,184 durable
originals reached both indexes within 3.10 s, with 5,276 failed visits and
44 late. The successful Search p95 rose from 379 to 882.6 ms even as the
number of successful visits grew. A percentile of the survivors can move
when a formerly refused slow visit succeeds. Track the cold population
beside the warm timings. Statement profiling and several owner changes
differ between these two runs, so the comparison cannot assign the whole
gain or regression to the handoff.

The [listener spans](models/admission_tails.csv) separate the populations.
First visits returning 200 without reported reuse rose from 323 of 8,483
to 558 of 8,593. Next rose from 200 of 8,265 to 536 of 8,498. Both
populations crossed five percent. Within the successful reused group the
First p95 fell from 120.7 to 108.6 ms and Next from 121.4 to 101.5 ms.
Among successful First visits **without** reuse in the later run, 392 took
over 500 ms and 318 of those paid no connection time. Among such Next
visits, 403 took over 500 ms, 312 with no connection time. Waiting for a
peer can dominate a visit even when it saves a payment. These HTTP cohorts
cannot pair individual journeys. Count combined completions in the
independent issuer.

For 55 of the 88 new seals on this run, even the optimistic
[opening-to-seal interval](listener-overlap.md) exceeded the one-second
renewal lead. None exceeded two seconds. Compare one nomination during
the last two seconds with the last one, retaining the five-second lifetime,
actual visitor requirement and fresh two-page publication. Count additional
cold openings and time paid on failures as well as successful tails.

## Which receiver queries actually retained a plan?

The first candidate named five calls on the ordinary one-edge Links path.
After a warm-up only the name lookup appeared among the five in
`pg_prepared_statements`. The transaction port sent SQL and positional
values. The adapter recognized a query config. Name lookup fell from
0.595 to 0.210 ms, yet median time through the holder rose from 20.55
to 20.83 ms. That trial never applied most of its intended treatment.

The [adapter](../../../services/kernel/src/database/native-source-query.ts)
now matches both forms and puts each array of values in the named config
before entering a deadline or accounting port. An earlier version passed
the array as a second argument. A deadline wrapper forwarded only the
config. The server rejected the bind and callers reported overload.
The [contract test](../../../services/kernel/test/semantic/summary-prepared-batch.test.ts)
checks the actual transaction call, bounded call, changed parameters,
unrelated queries, client config and wire behavior.

On C use the [Links fixture](../../../services/kernel/test/semantic/links.test.ts)
with its relay paused, an independent pool of two and one actual backend.
Create a signed Concept and ten signed Books per block, each with the same
Concept keyword and a word count, on distinct holder homes at position
one. Settle the shared incoming group first. Time each ordinary holder
run and the five individual client calls. Check every outbound copy,
settle the ten original checkpoints, then check every incoming copy.
Keep one warm block. For A remove only the five names at the backend
boundary. For B pass the same inputs with the names. Check all five
[server plans](https://www.postgresql.org/docs/19/sql-prepare.html)
and exactly one call of each shape per timed original. Both sessions
showed at least 45 generic uses after the first five custom uses.

| Four blocks per variant | Holder median A / B, ms | Sum of five call means A / B, ms | Outbound mean A / B, ms |
| --- | ---: | ---: | ---: |
| ABBA BAAB | 18.942 / 16.527 | 3.363 / 1.157 | 1.732 / 0.539 |
| BAAB ABBA | 18.055 / 16.100 | 3.282 / 1.107 | 1.695 / 0.503 |

The last A block in the first session had a 45.24 ms median. The other
three A blocks were between 18.21 and 18.94 ms. Avoid a speedup derived
from that session's unpaired means. Preparing these calls preserves the
holder transaction, incoming receiver and later checkpoint work. It
cannot recover a twofold gap in foreground creation.

## Separating the read and write sides of a creation conflict

The site reporting a serialization failure need not be where the conflicting
access began. PostgreSQL tracks [predicate reads](https://www.postgresql.org/docs/19/transaction-iso.html)
on physical keys, pages and relations. A matching pair of read locks does
not establish a dependency. Test two predictions. First, overlapping
predicates and *writes* in both directions should be more common for
retried pairs. Second, changing only the home separation should change
both the overlap rate and retries if physical proximity matters.

The [disposable probe](../../../services/kernel/test/performance/support/birth-overlap.ts)
runs two real serializable Subject creations, different writers and the
same reference target, without publication workers. Stop both clients
just before their first COMMIT for up to 65 ms of rendezvous time. An
independent observer reads [SIReadLock](https://www.postgresql.org/docs/19/view-pg-locks.html)
page and relation rows. Release the commands and wait for both original
outcomes, including normal retries. Intersect each backend's reads with
the other's heap changes and B-tree leaf inserts or split records from
[WAL block metadata](https://www.postgresql.org/docs/19/pgwalinspect.html).
Restrict by database, main fork, physical file, block and original
transaction. Use no block payload, statement body or user key. Only
aggregate relation names, directions and counts leave the reducer.

| Background and home separation | Pairs | Both directions | Retried | Both directions without retry |
| --- | ---: | ---: | ---: | ---: |
| 768, uncontrolled | 96 | 52 | 34 | 18 |
| 3,500, uncontrolled | 96 | 9 | 7 | 2 |
| 3,500, 1–16 homes | 96 | 96 | 96 | 0 |
| 3,500, at least 1,536 homes | 96 | 0 | 0 | 0 |

All [384 pairs](models/birth_pairs.csv) reached the observer on distinct
homes, had changes from both original transactions and shared some
predicates. One retry was sufficient in every retried pair. In the near
group, 94 pairs had both directions on the core partition index, 94 on
the identity home index and 95 on the Subject Page publication index.
[The relation counts](models/birth_relations.csv) overlap. Changing a
single index can leave many other intersections. A read after another
writer's insert, a page split and a promoted lock can all produce a match.
The probe excludes tuple locks, does not reconstruct read order and cannot
identify PostgreSQL's actual victim edge.

Set `REZICS_CREATION_OVERLAP=1` for the [command study](../../../services/kernel/test/performance/creation-model.test.ts)
with durable PostgreSQL and 256 MiB shared buffers. Use 96 rounds and 768
background originals for the initial observation. Use 288 and 3,500 with
`REZICS_CREATION_SEPARATION=1` for the intervention. Cycle uncontrolled,
near, far, far, near, uncontrolled. Select the second request key before
either starts, never remap a command. Run `python3 -B models/birth_overlap.py LABEL=LOG`
and repeat with `--relations` before the input. Preserve pairs missing the
rendezvous in the denominator. Reject a partial reversal.

### From a pair to a busy listener

The seven uncontrolled retries at 3,500 occurred at distances 90 to 253.
Use 256 as a preference cutoff, not a promise about page boundaries.
The [dispatcher](../../../services/kernel/src/semantic/http/create-admission.ts)
holds the same writer width and queue limits. On release choose among at
most four waiting originals by minimum distance to active writers, capped
at the cutoff. Every skipped original can be passed at most twice. Charge
the active position until the existing retry loop finishes. No waiting for
a far home, moving the key or changing isolation is allowed.

Measure how often a closer head gets replaced by a distant writer before
claiming a benefit. A busy relay, an idle lane with no choice, work admitted
later and multiple nearby arrivals can all leave residual conflicts.
Compare failed-attempt occupancy, completed writes, useful mix and both
publication clocks. A change limited to the error location fails this test.

### The dispatcher separated writers. Most conflicts remained.

On A, repeat the 65 and 105 writes/s offers followed by 360, 600 and
1,000 mixed starts/s, 60 seconds each. Keep two listeners, 240 writers,
eight ordinary sessions, four Search and four write sessions, 18 worker
sessions including seven for relations, 256 MiB of shared buffers and
the listener observer. Neither run enabled statement profiling. Each
began on a fresh database and carried its own history across arms.
WakeA used FIFO. HomeA added the preference and decision counters.

Across the last offer, [1,078 heads](models/admission_placement.csv)
were close to an active writer. The selected job was distant on 804 of
those occasions. This is a comparison at each dispatch decision. Choosing
the head could itself change every subsequent decision. Of 274 nearby
starts returning 201, 100 needed retries. Of 2,727 distant successes,
512 did. The groups had different loads, times and waiting histories.
The second group incurred 780 of 967 conflicts. Even total elimination
of collisions among the remaining nearby starts would leave most of the
observed work unexplained.

The [listener accounts](models/listener_service.csv) include probes and
complete requests that began in the interval. For a run with N responses
of 201, let H be all writer checkout milliseconds divided by N. Split H
into the mean for unretried successes, the fraction retried times their
excess over that mean, and all other checkouts divided by N. The excess
is a difference between cohorts. It includes their differing work and
queue conditions. Slot precision can leave about 0.002 ms of rounding.
For occupied slots U the rate satisfies `r = 1000 U / H`. Split a change
in r symmetrically between ΔU at the mean reciprocal cost and the
change in reciprocal cost at the mean occupancy. Each cost component
receives `−1000 × mean(U) × Δcomponent / (H₀ × H₁)`.

| 1,000/s mixed offer | HTTP 201/s | U | Clean ms | Retry excess ms | Other ms | H |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| WakeA | 42.85 | 3.12 | 54.86 | 14.14 | 3.83 | 72.82 |
| HomeA | 50.02 | 3.17 | 48.47 | 12.17 | 2.82 | 63.46 |

The [symmetric decomposition](models/writer_rate.csv) assigns +0.79/s
to occupancy, +4.35/s to the clean mean, +1.34/s to the retry excess and
+0.69/s to the other work. Counts of conflicts per 201 fell only from
0.330 to 0.322. Even at 360/s, where the preference skipped nobody,
the clean mean fell from 40.28 to 30.74 ms. At 65 writes/s the listener
lost 9.67 responses/s. A smaller clean mean alone cannot establish the
effect of the dispatcher. Reproduce with
`python3 -B models/writer_rate.py wakeA=homeA`.

The [issuer](models/window_service.csv) recorded 722.62 timely Detail,
141.08 complete Search journeys and 49.67 Create/s. There were 5,153
failures, 45 late, no missed starts and no wrong successes. Both physical
indexes covered 3,002 of 3,002 durable originals within 2.117 seconds,
including 2,980 timely acknowledgements. Proportional capacity was
496.67/s. The [rank roster](models/handoff_cost.csv) charged 16,477
reuse checks and 2,326 singleton checks. Summing one over each observed
group size gave 7,060.75 groups versus 7,061 measured warm payments.
The model assuming constant service predicted only 6,140. A group can
span the edge of the offer.

At 63.46 ms per success, even six fully occupied write sessions would
give only 94.55/s. At the clean price alone, 100/s still needs 4.85
sessions. Transfer two ordinary sessions to writes while retaining all
four Search sessions. Test whether occupied time rises, how often the
dispatcher actually grants the third writer per listener and what each
new attempt costs. Measure full queues at the decision itself. Waiting
until an exception reaches the observer can attribute a later vacancy to
an earlier refusal.

### Why moving two Detail sessions to creation failed

SixHomesA assigned each listener three ordinary, two Search and three
write connections. Compare HomeA at four, two and two. The two runs
shared worker budgets, request schedule and writer feedback. Of 2,755
successful writers, 1,690 started at a ceiling of three. They incurred
794 conflicts. At ceilings of one and two, the other 1,065 incurred
318. Feedback selects these populations. A ceiling is not an observation
of the number of occupied seats.

At 1,000/s the [writer ledger](models/writer_rate.csv) shows an increase
from 3.17 to 4.11 occupied sessions. Each HTTP 201 cost 89.49 writer ms,
up from 63.46. Higher occupancy alone would add 12.59/s. Longer
unretried completions cost 9.60/s, higher retry excess 5.87/s and
all other work 1.22/s. Clean price rose even at 360/s. On the
isolated 105/s arm writer rate also fell, with 4,621 commits covered
by both indexes within 10.458 s. Retain the original pool split.

The [mixed arm](models/window_service.csv) delivered 690.53 Detail,
130.37 complete ranked visits and 45.50 creations/s. Of 60,000 arrivals
7,936 failed and 80 finished late, with none missed or incorrectly
accepted. All 2,755 originals reached both indexes within 3.168 s.
[At refusal](models/admission_room.csv) the 3,298 denied Detail and
selected-result entries with a full Normal room saw 16 active permits.
On average 10.05 held a Search visit, 2.35 a read, 1.24 a writer and
2.36 lacked an observed holder, including pending handoffs. Of 16 waiting
places 12.19 were followers, including 5.37 writers. This is conditional
on rejection and does not represent the full minute.

A [grant](../../../scripts/performance/native-listener.mjs) can outlive
the HTTP visit that began a shared computation. For new traces join
the listener's local ordinal to its sealed visit. Keep the response state
observed at the decision itself. `returned` means that the originating
member has left. Other members may still be entitled to that grant. Reuse
takes precedence over an observed PIT opening. The remaining bucket
proves neither. Blank fields denote an unobserved population. Reproduce
with `python3 -B models/admission_observations.py room RUN=DATA`.

## When earlier replacement repeats the expensive read

The five-second Book cut can be replaced by the next independent First.
Nominate just one visitor after a previously reused cut reaches age four
seconds (A) or three seconds (B). Keep the original expiry, the two
separately admitted requests, the signed cursor and every disclosure check.
A nomination starts a real opening. Only the matching completed Next can
seal another session. A displaced, changed or unvisited opening has no
replacement power. No process starts work on behalf of an idle page.

LeadA kept HomeA's listeners and workers and the [client timing
observer](models/listener_service.csv). Precede ABBA by 60 seconds
of writes at 105/s. Use 60 seconds at 1,000 mixed starts/s for each
following arm. Change the lead on both listeners between arms and collect
the old counters before resetting them. An early claim is a nomination
while the previous cut is younger than four seconds. It need not complete.
The [opening and sealing events](models/rank_service.csv) also include
ordinary visitors. Do not divide those totals to infer the success rate
of the nominated visitors.

| Order | Claims / early | PIT opens / seals | Reused visits | Other successful First visits over 500 ms | Search/s | Search p95 ms | On-time creations/s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| A | 25 / 0 | 158 / 62 | 15,049 | 325 | 127.75 | 435 | 45.00 |
| B | 36 / 36 | 180 / 67 | 15,255 | 297 | 129.02 | 408 | 42.93 |
| B | 30 / 30 | 144 / 104 | 15,282 | 602 | 134.58 | 1,134 | 46.48 |
| A | 28 / 0 | 98 / 48 | 16,745 | 176 | 141.03 | 231 | 50.98 |

The intervention reached all 66 B nominations. It also spent the
five-second lifetime faster whenever a replacement succeeded. Both
observations offered 120 seconds of mixed traffic per policy. B had
68 extra opens, 61 extra seals and 1,257 fewer reused visits. In
[the third arm](models/admission_tails.csv) 573 successful First visitors
outside reuse incurred no checkout. Of these 494 spent over 500 ms.
Waiting for another opening is expensive even for a visitor with no
private query. Session checks reported 9 lifetime and 13 input failures
in that arm. Starting earlier cannot preserve a changed input.

The four arms shared a growing database. Throughput rose from 852.33
to 914.17/s between A endpoints while listener consumption fell from
1.831 to 1.632 cores. The sign of the change in complete searches/s
reversed with the order. Retain the one-second lead. Paying for more
replacement attempts did not demonstrate more successful reuse. A
stronger experiment would concentrate the visitors to a cut on one
executor and measure actual roster widths, repeated openings, spillover
to Detail and creation, and the [full cost](models/origin_work.csv).
The [dedicated command listener](knowledge-change.md#can-a-dedicated-executor-insulate-creation)
tests how much of the loss can be attributed to running the reads on the writer.

## Why independent originals can force a retry at commit

The [width reversal](knowledge-change.md#why-did-the-cost-change-at-the-same-width)
changed the cost of proving an already installed private Link. The pending
receipt table can be tiny when the consumer keeps up. For a serializable
writer, a sequential scan requires a [whole-relation predicate](https://www.postgresql.org/docs/19/transaction-iso.html).
Even another transaction's invisible insertion can matter when the
[heap visibility check](https://github.com/postgres/postgres/blob/REL_19_STABLE/src/backend/access/heap/heapam.c#L8889-L8957)
encounters it. A table lock alone does not say how far an existence check
read, when the peer wrote, or which dependency forced the retry.

Test this independently of the scheduler on C at `0869489c490b2` and
`04eead77df0ad`. The intervening merge changes only the evidence record.
Use a new durable database for each series, 3,500 plain signed background
Books and one shared keyword. Use the [plain statements](../../../scripts/performance/book-journey.js)
without the reference that selects the broader installer. In the
[paired command study](../../../services/kernel/test/performance/creation-model.test.ts)
use two different authenticated writers on homes at least 1,536 apart.
Stop the pair at COMMIT. For the first arriving backend run
`SET CONSTRAINTS ... IMMEDIATE` first on the deferred Link capture, then
on holder confirmation. Inspect page and relation predicates before,
between and after. Release both clients, including ordinary retries.
Join the two original xids to insert block metadata for this database
only. Count a shared receipt heap block separately from shared B-tree
reads. No publication workers run in this control.

The two directions of each crossover use 16 and 24 pairs per block
respectively. Both receipts exist before the first probe. Keep the exact
transaction, original, event, page, receiver, physical row, erasure role
and copy checks in every case.

| Lookup at close | First series retried pairs | Second series retried pairs | Second series retry attempts | First reader held receipt-table predicate, second series |
| --- | ---: | ---: | ---: | ---: |
| L, natural logical key | 0 / 32 | 0 / 48 | 0 | 0 / 48 |
| K, locate only the outbound row directly | 0 / 32 | — | — | — |
| T, locate both rows directly | 0 / 32 | — | — | — |
| D, locate only the receipt directly | 0 / 32 | 0 / 48 | 0 | 0 / 48 |
| F, sequential lookup with early exit | 2 / 32 | 1 / 48 | 2 | 48 / 48 |
| W, require complete receipt scan | — | 48 / 48 | 83 | 48 / 48 |

Run L/D/K/T/F and its reverse, then on the new database L/F/W/D and
its reverse. F adds zero to each numeric component of the receipt key
and concatenates an empty string to the page key. W requires a positive
`count(*) over ()` from an unfiltered receipt scan before the same join.
These deliberately poor plans isolate exposure. All 352 pairs reached
the two-client rendezvous, with 3,820 and 3,884 distinct private receipts at the end.
The first reader acquired the receipt index page in every L pair. Its
outbound check normally acquired a source index page. For W and F,
**all 96 pairs inserted on different receipt heap pages**. In L, 19 of
48 pairs shared a heap page and none retried. This rules out proximity
as a necessary or sufficient explanation. A short-lived proof about
one write should be able to find exactly that write even when a full
scan would look cheap.

### Which read makes the next writer a serialization risk?

Measure a direction before counting retries under load. On C at
`62ad8f5691ae6`, start a fresh durable database with 3,500 signed Books
for each [series](models/birth_edges.csv). Use independent accounts,
different homes and one shared keyword. Use the same two plain statements
as the mounted journey. The released-discovery fixture adds source references
by default and would select a different installer. Leave workers stopped.

1. Hold the first writing transaction R immediately before each named
   submission after draining its earlier statements. Start a second
   ordinary creation W. Just before its Subject operation W reads an
   isolated marker. A third transaction commits a change to that marker
   or an unrelated control row while R and W are open.
2. In the first case W has an outgoing dependency to a committed writer.
   A write by W that meets a predicate held by R can now reveal the
   incoming edge through an immediate serialization failure. Calibrate
   on isolated tables with both switches. Only a matching R read and
   marker change together caused a failure during the write in each run.
3. Record only the first such error on W before releasing R. Associate
   the last row trigger notice with R's observed predicates. Let both
   commands finish with ordinary retries and check replay for both.
   A notice identifies a write boundary. Nested triggers, other predicates
   and later failures can conceal other edges.

There are eight pairs per home separation and hold point for each marker
choice, reversing the reader assignment. All 200 controls per series got
through W's first commit without this error. With the matching marker,
these are the errors out of 40 pairs per hold point.

| Population check | Before opening | Before grants | Before fence | Before immediate constraints | Before commit |
| --- | ---: | ---: | ---: | ---: | ---: |
| Pending predicate eligible for index lookup | 0 | 17 | 18 | 20 | 40 |
| Materialize only the locked home first | 0 | 18 | 17 | 18 | 22 |

With R stopped before commit, the first write boundary was
`semantic.partition_subjects` with R holding a page predicate on the
unannounced index in 24 of 40 pairs. The [keyed population read](../../../services/kernel/src/semantic/canonical-birth-coverage.ts)
removed all 24 such observations without changing the transaction,
generation, pending, empty-seed or delivery checks. The five groups went
from eight errors each to 1 (unconstrained distinct), 8 (1–16 apart),
6 (96–256), 5 (257–512) and 2 (at least 1,536). Ten remaining first
boundaries involved `record_source_set`. The two distant ones involved
`subject`. Removing a shared queue exposes the next dependency.

Rebuild from both controlled logs with
`python3 -B models/birth_edges.py directionC=BEFORE directionPointC=AFTER`.
This induced dependency tests susceptibility. Only an unforced comparison
can price natural retries, and only the mounted workload can establish the
gain after charging reads and publication.

### Does that dependency matter without a forced conflict?

On C, remove all markers, holds, extra triggers and observations of
predicates. Warm both versions with 48 originals apiece on a single
3,500-Book database. Exchange the clients' prepared population checks
under distinct statement names. Replay a key from each version on the
other. Run 128 signed originals per [block](models/birth_predicates.csv)
at widths 1, 4, 6, 8 with the queue eligible first. Reverse both orders.
Use the shared keyword and word count without references. Count opening
and certificate results. Every block opened once per original plus once
per retry, returned at least one successful certificate per commit in
aggregate and completed all 128. A successful check can still roll back.
Exclude two preparatory runs that selected the referenced path and
reported zero certificate executions.

| Writers | Retries in 256, queue → key | PostgreSQL CPU ms per original | Whole check CPU ms per original | Queue originals/s in each order | Keyed originals/s in each order |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 0 → 0 | 10.50 → 11.03 | 15.69 → 16.15 | 49.9 / 49.0 | 46.1 / 44.5 |
| 4 | 66 → 19 | 15.23 → 13.59 | 20.52 → 18.16 | 131.7 / 66.4 | 142.9 / 99.4 |
| 6 | 102 → 67 | 19.01 → 16.51 | 23.98 → 21.45 | 151.4 / 124.9 | 80.8 / 172.6 |
| 8 | 117 → 76 | 21.35 → 18.03 | 26.81 → 23.76 | 168.9 / 171.6 | 187.4 / 192.1 |

The keyed check costs more at width one and reduces retries and CPU at
all three concurrent widths. Elapsed service can still reverse sign.
Even at width four a 71% reduction in retries buys only 2.36 CPU ms per
original here. These short blocks exclude HTTP demand and delivery.
The [native regression](../../../services/kernel/test/semantic/book-create-home.test.ts)
also observed the shared queue predicate in the previous version on B.
The keyed version passed all nine birth, replay and generation delivery
cases on the same host.
