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
