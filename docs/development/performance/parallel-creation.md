# Parallel work on shared knowledge

A successful visit can begin with any indexed entity. A Book exercises a title,
a shared keyword, a quantity, ranked filtering, two physical indexes and a
durable contribution. This is a reproducible stress case. It does not define
which objects REZICS accepts, how many users will create them or which features
are available at launch. A chapter is a Post with relationships. A shared
chapter has one revision history even when several Books point to it.

Use the [single-host contract](../../goals/performance.md#acceptance) and
[window rules](../../goals/performance.md#consistency-inside-a-published-window).
Keep the response, exact version, stable order, personal state and publication
of the same original distinguishable. No owner can lend a proof of disclosure.
Withdrawal still takes effect immediately. Use the
[existing accounting](unified-capacity.md#from-product-actions-to-work)
for the full service.

## Which work can advance together?

For an original under a particular load, let W be total CPU service, L the
longest chain of prerequisites and H the time spent occupying a scarce slot.
Count attempts, retries, waiters, background work, recovery and failures. Use
separate H values for HTTP permits, checked out sessions and relay grants.
With P cores, elapsed time for a closed batch is at least `max(W / P, L)`.
For steady inputs, each resource needs `Σ arrival_rate × mean(H) ≤ slots`.
Both bounds can fail independently. The
[work and span model](https://www.csd.uwo.ca/~mmorenom/CS433-CS9624/Resources/Scheduling_multithreaded_computations_by_work_stealing.pdf)
is useful for choosing the cut to measure. A database with retries and remote
effects does not satisfy the assumptions of the strict work-stealing theorem.

Speeding up a fraction p of the limiting cost by 100 gives at most
`1 / (1 − p + p / 100)` at the same work mix, assuming no new bottleneck.
A tenfold gain requires `p ≥ 90 / 99`. Removing a chain of retries can also
reduce W. Plot attempt counts and useful completions alongside elapsed time.
Changing the arrival rate, background population or retry policy changes p.

| Dependency | Existing parallelism | Safe next step and proof obligation |
| --- | --- | --- |
| Independent signed creates | Different homes can commit concurrently. Each attempt still uses one ordered transaction. | Keep each receipt, denial, uncertain commit and retry independent. Count additional admissions and physical conflicts. |
| Same target reactions | Multiple workflows can drain different keys. | Serialize only competing actor state. Combine signed deltas for a common target after the actor version check. Replay of an older vote cannot undo a later choice. |
| Keyword links and Page dependencies | Source homes own separate checkpoints. | Receive several verified incoming edges at their common target. A target receipt does not release a holder obligation. A changed label can affect both directions. |
| Subject and Discovery | Independent consumers can read the same validated Source input. Listings and engine analysis already overlap. | Seal input membership before the read. Check each consumer's floor. Return the active grant during the remaining engine wait and reacquire before consuming the result. |
| Detail, ranked First and signed Next | Independent listeners can serve one published window. | Share a public computation only for equivalent inputs. Keep original expiry, viewer authority, personal fields, stable cursor order and actual disclosure checks. |

[Calvin](https://www.cs.umd.edu/~abadi/papers/scalable-calvin.pdf) motivates
finding known inputs before holding contended locks. Use proved access sets
only. [STRIFE](https://arxiv.org/abs/1810.01997) motivates separating
nonconflicting groups from operations spanning groups. A shared read of
a Concept is different from writing its incoming edges. A Book that uses
several targets retains the full owner path. [Shared Arrangements](https://www.vldb.org/pvldb/vol13/p1793-mcsherry.pdf)
shows why several readers can share maintained state with different progress.
In this service the physical dispatch, retry, visibility proof and checkpoint
still belong to each consumer. None of the published speedups qualify this system.

[PostgreSQL pipelines](https://www.postgresql.org/docs/18/libpq-pipeline-mode.html)
overlap client and server waits while a single server connection executes
commands in order. [Serializable isolation](https://www.postgresql.org/docs/18/transaction-iso.html)
can reject independent application keys after broader physical predicate reads.
Keep complete retries. [Dataflow's delivery model](https://docs.cloud.google.com/dataflow/docs/concepts/exactly-once)
illustrates a separate limit. Re-executed work can repeat an external effect.
Charge dispatch and recovery against one durable owner even after a lost reply.

## Where the cost moved

### A smaller durable original

The [command study](../../../services/kernel/test/performance/creation-model.test.ts)
runs on an isolated durable database without publication workers. It authenticates
the writer for each attempt at the command boundary, checks the current release,
validates the common keyword, writes initial creator grants and records command
history, a receipt and a source event. A replay must return the original answer.
The experimental single image omits production identity, erasure, Page and repair
work, and records fewer downstream obligations. It is deliberately ineligible for
serving or publication. It estimates the potential value of removing work.

Each sparseC cell combines two 96-request rounds in reverse order on C. They
share a growing database. Divide the sum of commits by the sum of trial times.
The [trial rows](models/creation_service.csv) retain each latency distribution
separately. The WAL delta includes concurrent database maintenance.

| In flight | Native commits/s | Single image commits/s | Native retries | Image retries |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 43.9 | 58.0 | 0 | 0 |
| 2 | 49.1 | 96.1 | 44 | 0 |
| 4 | 86.3 | 118.7 | 108 | 30 |
| 8 | 70.0 | 253.2 | 301 | 55 |

The first native single-writer round spent 12.89 ms per command in the transaction
body and 7.31 ms in commit. At width eight the image produced 3.62 times the
native rate. Against the fastest native width the factor was 2.93. Reject a
tenfold forecast based on representation alone. A pooled worker or a concurrent
publisher changes both costs. Check density and hot-key sensitivity before
changing the physical writer count.

On populatedC, 3,500 signed HTTP creations took 77.60 s before 2.84 s of
analysis. Each cell combines two 128-command rounds with 16 available actors
and no failed commands. CPU includes the database and application. The image
still omits required effects. Its rate is useful only as a counterfactual.

| In flight | Native commits/s | Image commits/s | Native / image retries | Native / image CPU ms per commit |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 40.13 | 69.46 | 0 / 0 | 16.95 / 8.77 |
| 2 | 79.53 | 134.05 | 8 / 1 | 17.62 / 7.97 |
| 4 | 124.46 | 195.13 | 22 / 7 | 20.02 / 8.77 |
| 8 | 134.08 | 279.80 | 65 / 38 | 26.12 / 10.64 |

Doubling from four to eight native commands gained 7.7% in throughput at a
30.5% increase in CPU per commit. PostgreSQL rose from 15.47 to 20.99 ms per
commit. Width four alone exceeded the creation arrival rate in isolation.
It says nothing about how many of those originals can become visible while
the same host serves ranked visits. Measure the remaining CPU and slot
budget with the publishers running before raising writer concurrency.

Set `REZICS_CREATION_STUDY=96`, `KERNEL_CHECK_DURABLE_DATABASE=1` and
`KERNEL_CHECK_CAPACITY_BUFFERS=1` for the isolated Kernel check on
`test/performance/creation-model.test.ts`. Optionally set
`REZICS_CREATION_BACKGROUND=3500` to prepopulate through signed HTTP before
measuring. Run `python3 -B models/parallel_service.py commands series=LOG`
against a passing native log. A missing reverse or a failed fixture earns no
partial result. With the opt-in publisher sampler, use
`python3 -B models/parallel_service.py relays series=PATH` on the returned
directory. The average concurrent count in each state includes unfinished waits
at interval boundaries. Only active homes and page receivers use active grants.

### Mixed visits

Compare the [timely counts](models/window_service.csv),
[CPU controls](models/capacity_service.csv), [pressure](models/capacity_pressure.csv)
and [worker charges](models/publication_work.csv). Each row below uses a 20 s
offer of 1,000 mixed originals/s. The final column caps credit at the required
75/15/10 shares, joining each Create to both indexes within 15 s. A high total
can hide almost complete starvation of the writer.

| Series | Listeners / sessions | Detail / ranked visit / Create per s | Failed / missed | Total per s | Proportional per s |
| --- | ---: | --- | ---: | ---: | ---: |
| coordinatedB | 1 / 8 | 396.70 / 74.75 / 34.50 | 9,802 / 0 | 505.95 | 345 |
| rosterB | 1 / 8 | 586.65 / 98.35 / 35.40 | 5,464 / 0 | 720.40 | 354 |
| issuerB | 1 / 8 | 577.50 / 98.45 / 39.65 | 5,617 / 0 | 715.60 | 396.5 |
| combinedA first | 2 / 16 | 688.55 / 133.40 / 14.15 | 3,247 / 1 | 836.10 | 141.5 |
| combinedA repeat | 2 / 16 | 592.20 / 106.55 / 38.45 | 5,140 / 0 | 737.20 | 384.5 |
| separateA first | 2 / 16 | 610.80 / 107.65 / 13.10 | 5,322 / 0 | 731.55 | 131 |
| separateA repeat | 2 / 16 | 401.90 / 48.85 / 32.55 | 10,246 / 0 | 483.30 | 325.5 |

The B runs recorded listener timings. The first two also differed on the isolated
write arm with no Detail demand. The 105/s arm delivered 29.85 and 69.85
acknowledgements/s, respectively. No Detail change can explain that difference.
The A repetition followed 240, 360 and 600/s. On the last two, proportional
throughput was 356 and 381.5/s. These are ordered observations on a growing
database. Use matched populations for any causal claim.

SeparateA repeated the same schedule with a quarter of each listener's
sessions reserved for writes and another quarter for Search. It also included
changes to inverse delivery and transport overlap. There was no consistent
gain across loads. Keep the shared pool as the default. The separate pool
remains a control for measuring queue interference.

IssuerB used separate HTTP queues with four ordinary sessions and two each
for Search and writes. It also included pending ranked openings. During the
1,000/s offer the [worker samples](models/relay_service.csv) accounted for
7.11 of nine possible active slots on average. Subject spent 1.96 slots in
active work. On average 6.90 additional homes awaited visibility outside
ordinary admission, 2.47 waited for other transport and 1.56 awaited return
after transport. Counting all these as active would overstate demand.
At 105 isolated creates/s, the worker used 4.00 active slots and the listener
acknowledged only 31.90/s. More publisher slots alone cannot recover those
missing acknowledgements.

On sealedA after 3,500 background Books, the 105/s creation offer committed
2,068 originals and returned 2,053 timely receipts. Discovery confirmed 2,063
within 15 s and Subject confirmed 902. Only 901 met both bounds. Measuring
through drain gave 39.36 s for the arm. Interpolating between the two observed
write rates and then extrapolating to 100/s yields 9.45 of 11 cores before
normal reads. Only 13.32 and 52.25 drained originals/s were measured over
the CPU intervals. Repeat with current reservations before using the estimate.
This run predates the latest reduction in Search writer positions.

A healthy queue eventually draining after issuance stops cannot establish
a sustainable rate. Require bounded growth during the offer, all deadlines,
actual physical observations, recovery on lost replies, and a fresh mixed
confirmation on A. Keep the [launcher and reductions](../../../scripts/performance/README.md)
alongside the evidence.

### What one more executor could change

The [staged overload study](https://www.usenix.org/legacy/event/usits03/tech/full_papers/welsh/welsh.pdf)
separates the work done at each stage from the rate admitted to it. The
[Flink latency guide](https://flink.apache.org/2022/05/18/getting-into-low-latency-gears-with-apache-flink-part-one/)
distinguishes busy time and downstream pressure. Measure active processing,
outstanding transport, work waiting to resume, and CPU separately here.
An available CPU does not help when all the grants needed to start work
are occupied. Increasing concurrency can also lengthen each grant.

In these 60 s arms, two listeners share 16 data sessions. There are 240
signed writers. The worker has ten sessions and at most nine active grants
across its schedulers. The shared semantic scheduler admits up to four.
Subject and Discovery can already run concurrently. One executor also
prepares publication, applies inverse links, maintains Page dependencies
and dispatches effects. The CPU measurements include PostgreSQL, the
issuer, both listeners, the worker and other processes in the check.

| Series at 105 creates/s | On-time responses/s | Committed | Subject / Discovery / both in 15 s | Through observation | CPU ms per commit | Active grant ms per commit |
| --- | ---: | ---: | --- | ---: | ---: | ---: |
| volumeA | 68.25 | 4,114 | 3,274 / 4,114 / 3,274 | 77.05 s | 116.94 | 151.29 |
| traceVolumeA | 88.25 | 5,306 | 2,383 / 3,838 / 2,319 | 84.70 s | 98.47 | 123.91 |
| volumeC | 85.62 | 5,168 | 293 / 405 / 234 | 242 s, unfinished | unknown | at least 418.75 observed |

The first and third runs separate the HTTP pools. The second shares them,
adds the synchronous log handoff and splits eligible birth prefixes.
Its listener failed to seal timing rows on shutdown. The [HTTP census](models/window_service.csv),
[CPU samples](models/capacity_service.csv), [publisher observations](models/publication_work.csv)
and physical audits returned. Use them for diagnosis only. Do not infer a
gain from changing pool policy, revisions or machines together. In particular
there were 5,295 timely responses and 2,319 timely dual publications among
all commits. Their intersection contains 2,318 originals. With 1,000
mixed arrivals/s, volumeA completed 799.23/s on time but only 383/s in the
required proportions. The latter includes 38.30 timely dual publications/s.
There were 11,970 failures, 76 late completions and zero incorrect responses.

Compute the [grant bill](models/grant_budget.csv) with
`python3 -B models/parallel_service.py budgets series=PATH` on the returned
run directory. For each owner, divide the integral of active grants and
page receivers through drain by all committed originals. Include failed
attempts in the numerator. Waiting on external transport after releasing a
grant consumes no active grant. A separate measurement prices worker CPU.
Keep sample boundary offsets in the [underlying intervals](models/relay_service.csv).
A missing drain can only price work already observed.

At unchanged service times, 100 commits/s on volumeA would occupy 15.13
grants. Inverse links and Page alone need 6.26. The worker consumed 14.55 ms
of process CPU per commit. For traceVolumeA those values were 12.39, 5.58 and
11.37 ms. A nine-grant worker has 90 grant ms per commit at 100/s. At 11
cores, even the lower whole-system demand would use 9.85 cores for creation
alone under proportional scaling. A larger pool can test the grant limit.
It cannot account for all the CPU needed by the remaining reads.

Test 18 total sessions with one executor, then reserve seven of the same 18
for the [paired receiver](../../../services/kernel/src/semantic/relation-relays.ts).
This gives the separate thread six active grants and the parent ten. The
shared control allows seven grants for the semantic scheduler within 17
total. Use the same offers, population, HTTP sessions and machine, and
compare CPU, commit rate, both publication clocks and growth of unfinished
work. Preserve the single workflow executor and the original consumer
checkpoints. Keep shared execution as the default until the whole mixed
visit benefits.

### Concurrent commands against one destination

In broadA, 18 sessions on the shared executor produced 3,173 committed
originals in the 105/s arm. Of those, 3,163 returned on time. Both physical
indexes covered all commits within 2.092 s but the Links backlog peaked
at 4,602 positions. Through the final observation, a commit used 144.94 ms
of whole-system CPU and 274.37 active grant ms. The two relation consumers
accounted for 158.09 grant ms. At 1,000/s mixed, 501.05/s finished on time
and only 229.5/s met the proportions. Keep the larger pool out of the
default configuration.

The [worker census](models/publication_work.csv) attributes PostgreSQL
`40001` failures at statement or commit completion to the submitting
scheduler. Count each failed call once. The matching denominator is the
number of entirely new durable originals in the offer. It includes those
whose response was late. A failure does not identify the other writer.

| 105/s offer | Commits | Subject | Discovery | Inverse | Page | Other |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| volumeA | 4,114 | 1,011 | 0 | 991 | 357 | 71 |
| traceVolumeA | 5,306 | 1,519 | 0 | 1,369 | 491 | 52 |
| broadA | 3,173 | 2,234 | 0 | 1,150 | 535 | 5 |
| visitBillB | 2,373 | 746 | 0 | 482 | 197 | 25 |

The B control lasted 30 s per arm. Its listener trace overflowed the
per-visit backend list on shutdown. Use the independent worker observations
and request census only. In particular, those runs cannot price each
request's connection use. Running a separate thread on C also failed the
publication clock. In threadC only 543 of 4,070 commits at 105/s reached
both indexes within 15 s. There is no complete worker trace for a split
executor. Keep those arms out of the grant estimates.

Two additional costs grew with the unrelated population. The
[dispatch control](../../../services/kernel/test/search/discovery-book-birth-dispatch.test.ts)
captures the actual SQL and bindings. It adds unrelated Subjects and
copies in a disposable transaction, analyzes the relations and executes
each statement with normal planner settings. The credit close reads two
Books. The intent encounters three existing copies in this observation.

| Additional rows per table | Subjects before / after | Copies before / after |
| ---: | ---: | ---: |
| 1,024 | 1,060 / 2 | 1,059 / 3 |
| 8,192 | 8,228 / 2 | 8,227 / 3 |

The new plans look up complete keys. They preserve public visibility and
the all-or-none admission of first intents. Count relation rows examined
separately from index descent, commit latency and end-to-end throughput.
These measurements cover the two rosters, not every access in publication.

In the second 105/s arm on pricedWorkB, the worker and foreground together
recorded 1,435 sequential scans reading 5,889,627 Subject rows and 556
reading 2,290,244 Discovery copies. All four arms on pointBillB recorded
zero on both counters for both relations. The [table observations](models/publication_probes.csv)
come from `python3 -B models/parallel_service.py probes series=PATH`.
The reports captured in the latter run returned before its remote slot
cleanup failed. Use them for diagnosis only. Each count covers all owners
and can lag. In particular, the two 105/s arms committed 2,363 and 1,863
originals respectively in these comparisons. Use the rolled-back plans
above for the causal statement comparison.

[PostgreSQL's isolation guidance](https://www.postgresql.org/docs/current/transaction-iso.html#XACT-SERIALIZABLE)
explains why a sequential scan inside a serializable transaction can also
widen predicate locks. Check which statements ran at that isolation level
before attributing a retry to a plan. The
[VLDB study of contention and batching](https://www.microsoft.com/en-us/research/publication/improving-optimistic-concurrency-control-through-transaction-batching-and-operation-reordering/)
motivates grouping ready work where the conflicts occur. Our
[receiver](../../../services/kernel/src/semantic/relation-destinations.ts)
orders initial incoming edges and Page dependencies at the destination
partition. The source holders of different originals can run concurrently,
even for a single popular keyword.

### Isolating the receivers

The two A series below share the same application code, budgets and offer
order. In threadA the two relation receivers had a separate thread with
seven of the 18 sessions. The parent retained eleven. The shared control
also recorded main-worker costs. The split series excludes that extra
observer. Both preceded the exact-key and destination changes.

| A at 1,000/s | Timely Detail / ranked visit / creation per second | Timely at fixed proportions | Failed / late / incorrect | Both within 15 s |
| --- | --- | ---: | --- | ---: |
| broadA | 429.62 / 48.48 / 22.95 | 229.50 | 29,873 / 64 / 0 | 1,401 of 1,401 |
| threadA | 723.50 / 141.97 / 49.73 | 497.33 | 5,028 / 60 / 0 | 3,009 of 3,009 |

At 600/s threadA already reached 49.90 timely creations/s. At 1,000/s
it consumed 8.80 cores through the offer. The 105/s isolated write arm
delivered 73.88 timely receipts/s at 96.77 CPU ms per commit through drain.
Even a fully free scheduler cannot double current creation service at that
unit cost with 2.20 cores left. That comparison assumes unchanged remaining
service. Check whether there is less work per original when other demand
changes. A repeated measurement with the listener observations can separate
queue delay from work in the command. It cannot identify an isolated effect
of the thread from these two observations.

In the separate sealTrialC counterfactual the native command at widths four
and eight completed 124.24 and 167.08/s with 19.91 and 26.50 CPU ms per
commit. The sparse image completed 202.72 and 301.00/s. The test excludes
publication. It cannot account for a 49.73/s mixed write plateau on A.

### Costs after ordering the destination

Pool both 30 s offers at 105/s on B within each series. Include the final
drain and charge all attempts to durable originals. Both runs started with
65/s, used two listeners, 16 HTTP sessions, ten worker sessions, durable
PostgreSQL and statement accounting. Both physical indexes covered every
commit within 15 s in these arms.

| Series | Committed / timely | Links / Page originals per commit | Links / Page conflicts per 1,000 commits | All worker conflicts per 1,000 | Worker SQL calls / CPU ms per commit |
| --- | ---: | ---: | ---: | ---: | ---: |
| pointBillB | 4,236 / 4,196 | 1.353 / 0.708 | 228 / 80 | 621 | 86.39 / 13.20 |
| destBillB | 4,486 / 4,452 | 1.343 / 0.583 | 216 / 65 | 626 | 75.72 / 11.53 |

The second series still needed 116.70 active grant ms per commit in the
last of these arms. The total worker conflict rate barely moved. The
individual 105/s offers even reversed order by timely receipts. Count
the smaller number of Page writes as a useful observation. Do not assume
it accounts for the change in total calls, including polling. The first
65/s arm of destBillB had one sequential scan of 542 Subject rows. The
three later arms had none. Discovery copies had none in all four.

For the [checkpoint](../../../services/kernel/src/events/advance-scheduled-checkpoints.sql),
use one parameter row for all the consumers held at a home. The old
statement kept planning the array expansion on every turn. On C, alternate
old, new, new, old on the same four real marker positions. Roll back to a
savepoint after each call. At one consumer the two pairs of median times
were 0.742 / 0.347 and 0.729 / 0.338 ms. At eight consumers they were
1.258 / 0.847 and 1.218 / 0.837 ms. In each 270-call sequence the new
statement used five custom plans and the old one used 270. Keep normal
planner selection, row locks and the same compare-and-set. At two such
calls per creation the saving at 100/s is about 80 ms of occupied service
per second. It cannot explain the remaining creation deficit.

### Which queue limits the foreground?

Use `python3 -B models/parallel_service.py listeners series=PATH` on a
sealed visit capture. The [listener prices](models/listener_service.csv)
charge complete visits that start in each offer, including work that
finishes late. Sum connection time across successful and failed visits
and divide by the offer duration to obtain equivalent slots. These values
can include a closing tail. Report HTTP 201 separately from timely
durable originals. Probes, replays and visits spanning the boundary can
make those counts differ. Only the latter qualify.

| Host and offer | Create starts / 201 | Before command / checkout / body ms | Data ms per 201 | Data slots for writes / Search / Detail |
| --- | ---: | ---: | ---: | ---: |
| pricedThreadA, 105 writes/s | 6,300 / 4,174 | 197.80 / 0.14 / 27.75 | 38.27 | 2.70 / 0 / 0 |
| pricedThreadA, 600/s | 3,608 / 2,858 | 225.98 / 0.24 / 40.68 | 59.00 | 2.84 / 2.94 / 1.46 |
| pricedThreadA, 1,000/s | 6,008 / 2,566 | 368.39 / 0.80 / 47.02 | 71.97 | 3.25 / 3.61 / 2.05 |
| pricedDestB, 105 writes/s | 3,150 / 2,707 | 75.30 / 0.09 / 18.29 | 24.64 | 2.23 / 0 / 0 |
| pricedDestB, 600/s | 1,805 / 1,788 | 33.59 / 0.09 / 23.35 | 34.03 | 2.03 / 2.08 / 1.04 |
| pricedDestB, 1,000/s | 3,002 / 1,439 | 255.60 / 0.41 / 35.59 | 55.38 | 2.82 / 3.34 / 1.94 |

Weight the phase means by the number of 201 responses. Before command
includes verification, the bounded writer queue, preflight and definition
resolution. Checkout is the transaction pool wait after admission. The
71.97 data ms include 67.54 ms with at least one query outstanding. SQL
intervals overlap the command, include waiting for the listener and do not
measure database CPU. Of 3,442 admission refusals for creation on A at
1,000/s, 2,955 reported a full Normal lane at entry. Neither listener ran
out of eligible arrivals. The two received 3,236 and 2,772 starts.

At the A price, four dedicated write connections can pay for at most
55.6 successful writes/s without any other use. Six would still require
the data price to fall below 60 ms for 100/s. Test six each for writes
and Search, leaving four for Detail at the same total and the same two
listeners. Watch for displacement of Detail, increased conflict rates and
CPU pressure. Preserve the existing adaptive writer ceiling, demand and
deadlines. Separate A and B in all comparisons. The A run included the
relation thread, the B run used ten worker sessions and half the duration.

The two A creation-only arms yielded 34.00 and 66.09 committed and drained
originals/s. The slope was 58.95 whole-system CPU ms per additional original,
including 51.13 ms in PostgreSQL. Extrapolating the fit gives 8.97 cores at
100/s. The residual slope outside the application and PostgreSQL was
negative. At the mixed price of 8.93 cores for 889.6 timely visits/s,
adding 57.5 writes/s at that marginal cost would need about 12.32 cores
before accounting for missing reads. This is a rejection of fixed-price
scaling on eleven cores. Test whether the service price itself falls.

### Why fewer Subject retries can coincide with lower capacity

The [Subject repair revision](../../../services/kernel/src/search/README.md)
orders changes to each writer against winner selection. Four independent
homes can land on the same revision. More destinations should reduce
collisions. The original forecast implicitly assumed that a retry costs
close to the entire publication, and that freed work is on the limiting
path. Test both claims. The [previous comparison](indexing-and-relays.md#what-the-previous-increase-to-sixteen-physical-lanes-established)
also changed the way readers folded counters.

The paired series pricedDestB and widerSubjectB offered 30 s each at 65 and
105 writes/s then 600 and 1,000 mixed visits/s. Each had two listeners,
16 data sessions, 240 eligible writers, ten shared worker sessions and
the same foreground policy. The latter series also classified the point
at which the worker received a serialization error. Its [site counts](models/worker_conflicts.csv)
at 105/s include 153 Subject concurrent writes at the revision update,
262 Links dependency failures at the partition fence and 130 Page and
119 Links concurrent updates at the freshness projection. The site marks
detection, which may be far from a conflicting dependency. PostgreSQL's
[serializable protocol](https://www.vldb.org/pvldb/vol5/p1850_danrkports_vldb2012.pdf)
can abort an operation before its expensive downstream work.

| B offers/s | Timely/s, earlier / later | Subject conflicts per 1,000 commits | Change from number of calls, ms | Change from time per call, ms | CPU full during offer, % |
| --- | ---: | ---: | ---: | ---: | ---: |
| 65 writes | 55.00 / 58.83 | 573 / 230 | −4.32 | +21.53 | 1.09 / 2.09 |
| 105 writes | 89.77 / 75.40 | 390 / 141 | −0.57 | +18.49 | 1.57 / 3.91 |
| 600 mixed | 598.87 / 587.20 | 455 / 109 | −1.96 | +29.93 | 1.87 / 4.23 |
| 1,000 mixed | 833.80 / 693.93 | 313 / 94 | −4.92 | +44.42 | 3.35 / 11.35 |

Use [repair_routing.py](models/repair_routing.py) on the two returned
directories in that order. Count all completed worker calls through the
nearest sample to drain, including failed attempts. For each owner and
kind (begin, statement, commit, rollback), multiply the change in calls
per durable original by the mean of the two elapsed times per call.
Multiply the change in time per call by the mean of the two call counts.
The sum is exactly the change in [elapsed charges](models/repair_cost.csv)
per original. A missing category on one side contributes only a count
change. Within a category the statement mix can still change. Elapsed
calls can overlap and include time waiting to regain the executor.
Neither part directly measures CPU or the critical path.

At 105/s the Subject worker executed 20.31 and 19.57 calls per commit.
Fewer calls there saved 0.54 ms at the average prices, against a 4.53 ms
increase from price. The rise affected every owner, including Discovery
which had zero serialization failures in either arm. Total worker grant
time rose from 83.05 to 105.70 ms per commit. At the latter price a
100/s publisher would require 10.57 of nine active grants.
All commits in the comparison reached both indexes within 15 s.

One additional native check began on B during the second warm-up and
overlapped the remaining offers. The [pressure measurements](models/capacity_pressure.csv)
use the check slice's CPU full counter. [Linux PSI](https://docs.kernel.org/accounting/psi.html)
reports simultaneous stalls of the active tasks in a group. It cannot
identify the competing task. Do not assign the increase to routing or
to the overlapping check from those observations alone.

For a controlled [switchback](https://arxiv.org/abs/2009.00148), keep all
sixteen revisions in every witness and change only the destination of
the increment in a disposable database. The [fixture](../../../scripts/performance/README.md)
changes the procedure at every boundary after drain. Compare adjacent
offers in both directions. Symmetric order balances a linear trend in
ordinal position. Longer carryover, changing populations and variable
time between offers can still bias the effect. Inspect each pair and the
unmodified co-resident owners. Keep these observations out of qualification.

The first controlled B run offered 105 creations/s for 30 s in the order
4, 16, 16, 4 after warm-up. There was no change in the complete reader.
Read the first pair forward and the second backward.

| 4 → 16 | Timely/s | Revision conflicts per 1,000 commits | Subject calls per commit | Subject ms from call count / price | CPU full % |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 → 2 | 85.10 → 90.57 | 299 → 61 | 20.48 → 19.53 | −0.75 / +0.58 | 1.74 → 1.64 |
| 4 → 3 | 96.13 → 98.13 | 300 → 84 | 20.46 → 19.81 | −0.46 / −1.76 | 1.59 → 1.62 |

In [laneCostB2](models/repair_cost.csv) each eliminated Subject conflict
corresponded to about 3.7 and 3.2 fewer Subject calls, using the change in
**all** Subject conflicts in the denominator. A completed original costs
about twenty such calls. Saving one failed reservation cannot remove the
transport, launch and acknowledgement that a successful publication still
needs. Keep the wider routing and price the reservation itself. All 11,155
commits reached both indexes within 15 s. The four maxima in order rose from
7.085 to 8.024, 10.883 and 12.037 s. Reversing the order did not reset the
system. Do not extrapolate the last 30 s to sustained operation.
Read the [reverse mixed crossover](parallel-diagnosis.md) together with
the scheduled Review maintenance that coincided with its final arm.

The [foreground census](models/foreground_conflicts.csv) includes the
65/s warm-up. Of 4,982 errors, 4,965 reported read/write dependencies and 17
reported concurrent updates. The worker revision counter cannot explain
these by itself. Keep the attempted transaction's occupied data time
through the error separate from the wait and the successful retry.

### Why six writer connections still delivered 42 writes/s

On A, allocationA dedicated four connections to ordinary reads and six
each to Search and writes. The installed separate-pool policy in
pricedThreadA gave them eight, four and four. Both ran two listeners,
18 worker sessions with seven on the relation thread, 240 writers and
60 s offers. The later build included the Subject repair revision and
checkpoint changes. Treat this as a test of sufficiency. The two runs
cannot isolate the effect of the split.

| Allocation and offer | Timely creations/s | HTTP 201s with no 40001 / with at least one | Mean data ms in those groups | Writer / Search / Detail slots |
| --- | ---: | ---: | ---: | ---: |
| Four, 105 writes/s | 69.35 | 3,089 / 1,085 | 29.27 / 63.90 | 2.70 / 0 / 0 |
| Six, 105 writes/s | 81.20 | 3,595 / 1,293 | 26.07 / 60.93 | 2.90 / 0 / 0 |
| Four, 600/s | 47.42 | 2,180 / 678 | 44.82 / 104.61 | 2.84 / 2.94 / 1.46 |
| Six, 600/s | 47.57 | 2,148 / 724 | 51.36 / 118.18 | 3.30 / 5.22 / 1.42 |
| Four, 1,000/s | 42.50 | 1,985 / 581 | 57.42 / 121.67 | 3.25 / 3.61 / 2.05 |
| Six, 1,000/s | 42.43 | 1,916 / 649 | 60.65 / 143.54 | 3.71 / 5.73 / 1.87 |

Use [listener_service.csv](models/listener_service.csv), weighting each mean
by the corresponding number of responses. These groups separate observed
serialization errors. They differ in when and where the work ran. Even pricing
every write at the mean of the uninterrupted visits, the mixed offer on
six connections would need 6.065 at 100/s. The 1,000/s arm completed
712.15 Detail, 137.78 ranked visits and 42.43 creations per second, with
6,402 failures, 56 late successes, zero missed starts and zero incorrect
results. All 2,567 commits reached both indexes within 5.079 s. During
the offer the listener group used 1.54 cores and the full run used 9.55.

The [rank costs](models/rank_service.csv) locate much of the increase in
session time. At 600/s with four Search sessions, 10,345 visits reported
reuse and 7,849 had a data charge. They used 2.31 slots. With six, 10,683
reported reuse and 6,867 had a data charge. They used 4.73 slots. The
remaining Search visits cost 0.63 and 0.50 slots respectively. This
contradicts an explanation based only on extra cold openings. Compare the
top-level disclosure execution with the client duration on the same run.
Keep data occupancy distinct from listener work. Compare four listeners
at the original 16 sessions before spending additional sessions.

### What did four listeners parallelize?

In listenerSpreadA, every listener had one Search connection, one write
connection and two ordinary connections. On the 1,000/s offer, the four
Search occupancies were 0.938, 0.960, 0.955 and 0.960. A free ordinary
connection could not serve that queue. Total timely throughput fell to
691.92/s with 561.65 Detail, 93.55 Search and 36.72 Create. There were
18,431 failures, 54 late successes and 2,230 durable originals. Both indexes
covered all of them within 15 s. The [offer CPU](models/capacity_service.csv)
was 9.42 cores versus 8.93 with two listeners in pricedThreadA.

Two effects are visible in the [native ranking observations](models/rank_service.csv).
Visits with reuse fell from 16,225 to 10,818. Their listener-local Normal
grants fell from 9,496 to 8,033, so fewer visitors shared each permit.
Time held per grant rose from 23.6 to 52.5 ms while their data occupancy
fell from 2.82 to 2.01 slots. This is consistent with more waiting inside
admission. The remaining Search calls include new openings, peers and
refusals. They drew 0.79 → 1.80 data slots, opened 150 → 329 point-in-time
readers and sealed 49 → 118 page pairs. All Search Normal occupancy
rose from 4.86 to 10.66. A warm visitor need not own any of the measured
grants, and a single grant can serve multiple visitors. Do not add a sum
of peer response times to permit occupancy.
The [same-listener timing check](listener-overlap.md) distinguishes long
Search holds from a lack of Detail connections. Neither overlapping visits
nor spare connections identify the cause of an individual refusal.

Replay actual warm arrival times with `parallel_service.py ranks`. Assume
one compatible entry per listener, fixed mean paid service, no refusals
and a maximum of eight participants. Dispatch the first arrival on an
idle entry. While a predecessor is active, admit peers for at most 20 ms,
stopping early on release or a full roster. Close before observing.
Under those assumptions pricedThreadA would pay for 5,527 groups instead
of 8,542 with a 9.64 ms mean wait. In allocationA the estimate is 4,218
instead of 7,032 with a 12.11 ms wait. The four-listener replay gives
6,231 against 5,039 actual payments. The existing queue already gathers
some larger rosters. Admission, per-role checks, deadlines and cuts can
all change the result. Test the complete visitor journey with two listeners.
