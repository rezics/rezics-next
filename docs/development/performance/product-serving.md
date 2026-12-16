# Serving the product under concurrent publication

Keep one application and one authoritative graph. Separate commit, publication and
[disclosure](../../architecture.md#serving-a-shared-subject). Start with a page turn during a write.
Tune a component only when it can close a measured gap on a complete visit.

[Experience and freshness](../../goals/performance.md#product-experience-and-freshness) ·
[Product mix](../../goals/performance.capabilities.md#product-mix) ·
[Release controls](../../goals/performance.md#acceptance) · [Unresolved outcomes](journey-status.md)

## Can one machine sustain the product?

**Keep independent admission limits on shared CPUs. Close this round of
tuning. Single-A acceptance is still open.** On shared A the two read
paths cleared both floors together in two offers. Timely creation reached
77.96–81.89/s. Reaching 100/s needs 22–28% more completions at the same
read load. Reserving two of the same CPUs for publication made all three
offers worse. On B the last two shared deployments used the same build
at 8 GiB. One refused 264 creations. The next passed all three offers.
Use shared B as the working configuration for this workload. Its
durability and publication checks passed, but the same service has
yet to deliver repeatable capacity.

Two limits explain the decision. Six writer positions allow 60 occupied
ms per timely creation including failed work. At the observed whole-service
CPU budget, the [shared A estimate](#what-must-change-on-a) also calls for
10.67–14.28 fewer CPU ms per creation through delivery. These clocks
overlap. A shorter queue cannot remove the work, and cheaper background
delivery alone cannot release a writer. No replacement tested on A has
closed both gaps with the original guarantees.

Preserve the [shared read windows](search-service.md), bounded recovery,
durable originals and independently confirmed publications. Reopen capacity
work when a change can plausibly cover both limits, or a product workload
exposes a different constraint. Retain the [single-A and large-data
requirements](../../goals/performance.md#acceptance). This is a decision
to stop tuning the current deployment, with no change to the launch bar.

Count an original once after an authorised, durable answer. Charge the
same deployment for both deliveries, current disclosure
and recovery. Score the three useful rates in the same interval. The least of
Detail / 0.75, complete Search / 0.15 and timely Create / 0.10 limits the mix.
Then apply the [failure and delivery checks](models/mixed_floors.py) to each
interval, including opening and repeated load. A completed drain cannot repair
an earlier lost visit.

| Deployment and population | Seconds per offer | Timely creations/s, in order | Lowest complete Search/s | Qualifying offers |
| --- | ---: | --- | ---: | ---: |
| A, `serviceCurveA2`, 24, first three offers | 60 | 71.58 / 94.65 / 95.63 | 151.07 | 0/3 |
| A, `activeIssueA`, 24 | 60 | 69.43 / 83.90 / 85.30 | 150.57 | 0/3 |
| A, `residentLifeA2`, 24 plus 3,500 before activation | 90 | 2.01 / 56.97 / 57.33 | 6.20 | 0/3 |
| B, `catalogueFirstB`, 24 plus 3,500 during live service | 90 | 100.87 / 100.83 / 98.77 | 151.28 | 2/3 |
| B, `arrivalLedgerB`, live population and one entry cutoff | 90 | 98.81 / 100.94 / 98.99 | 151.24 | 1/3 |
| A, [`arrivalBudgetA`](creation-service.md#does-a-catalogue-grown-online-behave-like-a-restored-one), live population and one entry cutoff | 90 | 41.79 / 49.86 / 51.03 | 0.01 | 0/3 |
| A, [`renewLeaseA`](search-service.md#can-an-expired-window-be-rebuilt-under-load), live population and bounded replacement | 90 | 55.73 / 55.56 / 56.71 | 107.97 | 0/3 |
| B, `liveScopeB`, live population on 11 shared CPUs | 90 | 91.70 / 96.78 / 95.09 | 151.24 | 0/3 |
| B, [`liveSplitB`](#can-a-live-catalogue-sustain-all-three-rates), live population on 11 plus 4 CPUs | 90 | 100.94 / 100.93 / 100.80 | 151.36 | 3/3 |
| B, `verifiedSplitB`, repeat on 11 plus 4 CPUs | 90 | 100.84 / 96.66 / 100.39 | 151.31 | 1/3 |
| B, [`verifiedFullB`](#should-publication-own-four-cpus), same 15 CPUs shared | 90 | 100.96 / 100.81 / 100.53 | 151.23 | 3/3 |
| B, `releaseFullB`, 15 shared with the single-page proof | 90 | 100.94 / 100.94 / 96.98 | 151.34 | 2/3 |
| B, `residentPriceB`, same build and 8 GiB limit, different reservation | 90 | 100.92 / 100.93 / 100.94 | 151.33 | 3/3 |
| A, `verifiedShareA`, same live population on all 12 CPUs | 90 | 78.88 / 81.89 / 77.96 | 149.61 | 0/3 |
| A, `verifiedSplitA`, same 12 CPUs split 10 plus 2 | 90 | 64.96 / 55.52 / 53.76 | 129.27 | 0/3 |
| C, [`releaseFullC`](#will-more-cpus-guarantee-delivery), all 64 logical CPUs shared | 90 | 90.60 / 81.99 / 72.84 | 148.37 | 0/3 |

All rows offered 1,010 visits/s. [Visit ledger](models/window_service.csv) ·
[Public probes](models/public_discovery.csv) · [Whole service](models/capacity_service.csv).
On A the third minute lost 10.8% of the earlier creation rate across deployments.
That difference cannot isolate a code change. The older restored opening at
`0bd95e27929a0` delivered all 10,685 originals to both physical indexes within
15 seconds and found only three of ten acknowledged public probes in time.
Keep cold activation and live ingestion separate. The live B opening used the
normal HTTP writer at width four, then checked the populated catalogue. The
entry experiment charged verification and writer queueing to one cutoff.
Both `catalogueFirstB` and `arrivalLedgerB` missed at least one offer.

The [matched historical schedule](creation-service.md#how-much-of-the-original-deficit-is-gone)
rose from 9.30 to 78.85 timely creations/s across builds, or 8.48×. The
[10.06× recovery](creation-service.md#does-leaving-time-for-service-prevent-the-collapse)
measured a single overloaded writer. Track that repair separately from sustained
capacity, a tenfold improvement of the whole service and the deployment on A.

### What would justify placing publication separately?

Keep the ordinary transaction and one graph authority. A dedicated publisher can
take worker and search engine CPU. The primary still pays for every query and
commit it executes for either receiver. Report its database bill in full.
Compare a fixed foreground CPU set shared by all roles to that same set with
separate worker and engine CPUs. Charge the added CPUs. Then price every database
flight and the foreground search calls across the link. Local isolation can test
contention. It cannot establish network performance or qualify extra hardware
against the single-host gate.

At six active writer places, 100 timely creations/s allow 60 ms held per timely
reply, including the occupied time spent on failed attempts. At all 101 offered
the allowance is 59.41 ms. Compare both with the [same measured cohort](models/cohort_service.csv).
Reject a placement that only moves CPU while a writer still waits too long,
one receiver accumulates debt, or recovery denies a reader the published result.
The opening, the sustained intervals and the last publication all count.

At `4f55203ca8fa8` on B, give PostgreSQL, the four listeners, the issuer and
the observer CPUs 0–10. Run both publishers in the existing worker process
and OpenSearch on 12–15, then repeat on a fresh deployment with those
roles sharing 0–10. Keep the 15-core parent quota, durability, 24 starting
Books, six active writers, 19 HTTP data sessions, 18 worker sessions and
three 60-second offers of 1,010 visits/s. This comparison buys four logical
CPUs. The hosts share storage and a local transport.

| B, in execution order | Timely Create/s | Create p95, ms | Failed visits | Both by 15 s | Qualifying offers |
| --- | --- | --- | ---: | ---: | ---: |
| `placedProofB`, 11 plus 4 | 96.35 / 100.95 / 100.82 | 1,312 / 87 / 153 | 274 | 17,935/17,935 | 2/3 |
| `placedSharedB`, 11 shared | 79.87 / 97.17 / 93.72 | 1,551 / 1,131 / 1,317 | 1,699 | 16,502/16,502 | 0/3 |

At least one runnable task waited during 27–32% of the isolated intervals
and 54% of the shared intervals. The isolated opening still refused a
public probe and 274 creations. The last shared offer lost one public
lookup after acknowledgement. Both arrangements served all three Detail
and Search rate floors. A single deployment order leaves host activity,
cold plans and startup differences unresolved. Neither result measures
a cross-machine link or changes A's acceptance result.

### Can a live catalogue sustain all three rates?

**One split deployment on B passed. A repeat failed.** At `4f55203ca8fa8` with the same placement and accounting
overlay on both arms, serve the initial 24 Books. Add one Concept and 3,500
Books online through ordinary signed HTTP at width four. Verify the
population in both physical targets. Offer 1,010 visits/s for 90 seconds
three times, draining between offers. Use local transport and storage
throughout. Run the shared arrangement first, reversing the earlier order.

| B | Failed / missed / wrong | Create p95, ms | Search p95, ms | Both by 15 s / born | Publicly found / acknowledged / attempted |
| --- | ---: | --- | --- | ---: | ---: |
| `liveScopeB` | 1,458 / 0 / 0 | 1,373 / 1,259 / 1,301 | 316 / 241 / 277 | 25,836 / 25,836 | 20 / 21 / 23 |
| `liveSplitB` | 0 / 0 / 0 | 118 / 104 / 138 | 160 / 143 / 142 | 27,311 / 27,311 | 38 / 38 / 38 |
| `verifiedSplitB` | 339 / 0 / 0 | 644 / 1,171 / 920 | 236 / 216 / 185 | 26,961 / 26,961 | 27 / 27 / 28 |

The three `liveSplitB` offers each delivered at least 757.37 Details, 151.35
complete Search visits and 100.80 creations per second. Their 29, 28
and 42 replies outside the scoring window stay out of timely throughput.
The last upper bound on physical publication was at most 3.151 seconds.
Each [public probe](models/public_discovery.csv) checked both public
destinations independently. A physical delivery alone did not buy that
result in the shared control.

The initial live comparison checked both background IDs and titles,
with the Subject wire ID and the Discovery source ID. Its timed observer
checked physical identities and versions independently. The placement
overlay sampled worker, observer and database masks at offer start.
It cannot certify the listener mask, every later sample or an uninterrupted
registration between background checks and offers. The repeat launcher
below checks the background wire IDs, partitions, kinds, versions and
both live index UUIDs. It binds each new offer to the same registrations.

The [CPU bill](models/publication_cpu.csv) includes all PostgreSQL work on
the primary. Peak allocation and average service answer different questions.
Giving the publisher four additional logical CPUs lowered the fraction of
time with runnable work waiting from 51–55% to 28–30%. Including drain, the
primary consumed 7.28–7.39 cores and the two publication processes together
1.27–1.45 cores per offered second on the split deployment. The combined
bill fell from 8.95–9.24 to 8.56–8.83 cores. The comparison changes both
placement and available CPU count.

At `0b478c255663d`, `verifiedSplitB` ran the committed launcher with the
stronger registration and placement checks. The opening qualified. The
next offers refused 291 and 48 creations. The final offer cleared the
three rates despite its refusals. All 27 acknowledged probes were visible
on time. One more probe failed to create. Last physical delivery took at
most 8.121 seconds. The total through drain rose to 9.74–9.87 cores, with
8.19–8.38 on the primary. There was no local quota throttling.
This pair establishes a change in the service cost across deployments.
Different revisions, host conditions and the work done on rejected
requests preclude attributing it to the checks or to placement.

For the second offer on each deployment, measure the [same sampled
interval](models/publication_cpu.csv) for CPU and database activity.
The clocks differ from the offer endpoints by at most 320 ms here.
Count commits and rollbacks across all database clients. Let Q be their
rate and P the whole database CPU seconds per counted transaction. The
change in database CPU per second is exactly
`ΔQ × mean(P) + ΔP × mean(Q)`. The second term includes changes in the
workload mix and background work. It cannot identify CPU frequency.

| Second offer on B | `liveSplitB` | `verifiedSplitB` |
| --- | ---: | ---: |
| Transactions/s | 3,113 | 3,013 |
| Database CPU ms/transaction | 1.440 | 1.693 |
| Database commits / physical creation | 30.46 | 30.46 |
| Shared page hits / physical creation | 4,674 | 4,597 |
| Total CPU seconds/s during offer | 8.42 | 9.62 |

The lower transaction rate accounts for −0.158 core and the higher mean
cost for +0.775. Listener CPU rose by 0.212 core, worker by 0.091,
engine by 0.082 and remaining application processes including the issuer
and observer by 0.194. The increase spans several processes. A change
that only removes the extra transaction count has no budget here.
Keep rejected requests, both publishers and the entire drain in the
qualification comparison.

The worker still submitted 2,666–2,704 PostgreSQL exchanges per second
across its sessions on `liveSplitB`. Private application stream counters
recorded 29.1–30.2 Mbit/s combined in both directions. For an added
0.5 ms per independent exchange, budget about 1.34 extra occupied sessions
on average if those waits cannot overlap within a session. Keep session
limits and individual critical paths separate. The estimate excludes
transport headers, foreground engine requests, queuing and opening spikes.
The local run makes no claim about service across a physical network.

### Should publication own four CPUs?

**Share the assigned CPU set on B. Keep separate admission and session
budgets.** Use `python3 -B models/mixed_floors.py --placement verifiedSplitB verifiedFullB`.
Both deployments used `0b478c255663d`, CPUs 0–10 and 12–15, a 15-core
parent limit, 8 GiB for the check and the same live ingestion and offer
sequence. The split ran first. The shared deployment passed all three
offers. The [public reader](models/public_discovery.csv) found 36/36
originals on both surfaces. All 27,309 originals reached both indexes
within 7.063 seconds. The 30, 39 and 83 late visits stay out of timely
throughput.

| Offer | During offer, CPU seconds/s, split → shared | Time with runnable work waiting | Create p95, ms | Refused creations |
| --- | ---: | ---: | ---: | ---: |
| Opening | 9.65 → 8.92 | 37% → 25% | 644 → 126 | 0 → 0 |
| Second | 9.62 → 9.31 | 39% → 28% | 1,171 → 128 | 291 → 0 |
| Third | 9.60 → 9.63 | 39% → 30% | 920 → 264 | 48 → 0 |

On the last offer the total rose by 0.025 core, yet the shared configuration
finished all issued visits successfully. CPU demand averaged over 90 seconds
cannot predict whether a runnable request gets service before its cutoff.
The worker and engine used 1.39 of their four assigned CPUs on average in
the split interval. The primary could never use their remaining capacity.
The pressure clock covers all tasks. It cannot identify which writer
waited. Separate deployments also leave time and background load uncontrolled.

With the [single-page proof](search-service.md#why-can-the-only-matching-work-still-be-missing)
at `e83b4ea6e9b83`, `releaseFullB` kept this CPU set and all 18 service
and workload settings. All 27,043 physical creations met both deadlines
within 7.168 seconds. All 34 probes succeeded. The third offer refused
264 creations. Its Create p95 was 1,177 ms after 455 and 176 ms.
During that offer the database processed fewer transactions than in
`verifiedFullB`. At the mean price that accounted for −0.158 core,
while the change in average cost added 0.399 core. The whole check
consumed an additional 0.433 core. A successful query and a timely
physical copy each leave the refused creations unresolved.

The third offer's first refused Create started in the 45.5–45.6 s bin
in `steps.json`. The 264 refusals took 2,740 ms in total and at most
125 ms each. At 30, 40 and 50 seconds the accumulated difference
between started and finished Create requests was 6, 27 and 94.
The Book writer can reserve [half the waiting room](../../../services/kernel/src/http/admission.ts),
96 of 192 places here. Outstanding HTTP calls also include active work,
verification and transport. A refusal at this point needs no full request
timeout. An extra place cannot pay for a missing completion.

The [pressure ledger](models/capacity_pressure.csv) shows 42,202 major
faults in this interval. During seconds 50–60 the oldest pending Subject
reached five seconds at the closing sample. Even the successful
`verifiedFullB` saw substantial reclaim.

The next deployment, `residentPriceB`, passed all three offers on the
same revision, CPU set and service settings. All 27,306 originals
reached both indexes within 11.108 seconds. Public checks found 33/33.
All issued visits succeeded. The rate excludes 107 late completions.
Third-offer Create p95 fell to 778 ms and major faults to 12,070.
The last offer used 0.201 more cores while accepting 264 more creations.

**The memory intervention did not take effect.** The
[runner](../../../scripts/remote-check.ts) uses `--memory-gib` for
admission. It sets the hard limit from `hostMemoryPerRunGiB`. Both
deployments peaked at 8,192 MiB under the same 8 GiB cap. The changed
reservation, time and other host activity remain uncontrolled. The
result establishes another complete run at 8 GiB. It cannot tell us
whether a larger working set would prevent refusals.

### Can initial ingestion predict a passing deployment?

The first split and shared comparisons differed before the scored readers arrived.
The same [online intake](../../../services/kernel/test/performance/support/signed-book-population.ts)
with both publishers active took 59.549 seconds on the split deployment
and 50.830 on the shared one. Individual signed HTTP p95 fell from
81.26 to 69.23 ms. A's shared intake took 71.168 seconds with p95
94.62 ms. These measurements include no offer traffic. The whole intake
includes credential renewal, one Concept, 875 consecutive groups of four
Books and the wait for the last reply of each group. The per-request
timer excludes renewal. Neither is a direct measure of a writer permit.

To test whether this is a useful warning, divide intake time by the
876 groups. Compare the result with the six-position allowance of
59.41 ms at 101/s. The first two complete deployments on B took 55.82
and 58.03 ms/group. The other B deployments took 67.36 and 67.98
ms/group. Based on this retrospective separation, the prediction was
three complete offers below that line and at least one miss above.
The B repeat took 73.88 ms/group and missed the third offer.
The split on A took 79.06 and missed all three. Both fit that warning.
Then `residentPriceB` took 61.473 seconds or **70.17 ms/group and passed
all three**. Reject the predictor. Four-request groups pay for the
slowest member before any of the next four can start. A writer in
continuous service can take another request as soon as it finishes.
Keep the occupancy limit and measure the actual mixed service.

### What must change on A?

At `82722942ca81a`, `verifiedShareA` kept 12 logical CPUs under the
11-core shared limit. Of 5,627 failed visits, [5,475 were creations](models/visit_balance.csv).
The opening also lost 97 First and 55 Next requests. The second and third
offers cleared both read floors without a failed read, yet still refused
1,617 and 1,969 creations. The primary consumed 7.86–7.89 cores through
drain and the complete run 9.26–9.48. Observed CPU use does not measure
the extra service available to a blocked writer.

All 21,819 originals reached both physical destinations within 5.027
seconds. Only 17 of 20 acknowledged probes became publicly discoverable
in time. The [single-page comparison](search-service.md#what-happened-between-publication-and-the-first-page)
subsequently found 8/10 acknowledged originals on both surfaces with
the equality check and 15/15 with the funded proof. That diagnostic
also recorded refusals before acknowledgement. A correction confined
to these reads cannot pay for the 5,475 refused creations.

On the identical A revision, set aside CPUs 10 and 11 for publication.
[The split](models/publication_cpu.csv) raised failed visits from 5,627
to 15,433, with 49 missed arrivals. Its 11,293 refused creations include
4,156 on the last offer. All 15,991 physical originals reached both
destinations within 13.149 seconds. Eight further probe creations failed
and only five of the 13 acknowledged probes reached both public surfaces
in time. The last offer had 1,956 database transactions/s against 2,566
when shared. Mean database CPU ms per transaction rose from 1.82 to
2.28. The whole offer consumed 0.316 more cores. Splitting the existing
capacity cannot carry the launch at these measured costs.

**How big a change would justify another implementation?** On A the
two [`widthControlA` read controls](models/capacity_service.csv) delivered
the 909/s read mix with zero failed or missed arrivals. Their through-drain
prices R were 4.208 and 4.494 cores. They come from another deployment
and give two sensitivities. Let C include the complete mixed drain per
offered second and x count timely creations/s. Hold R fixed and scale
the remainder at its observed price per timely creation. At 100/s this
costs `R + (C − R) × 100 / x` cores. Preserving the observed budget C
would require `10 × (C − R) × (100 / x − 1)` fewer CPU ms per creation.

| Shared A | Measured C | Projected cores at 100/s | CPU ms to remove per timely creation at C |
| --- | ---: | ---: | ---: |
| Opening | 9.48 | 10.82–10.90 | 13.36–14.13 |
| Second | 9.32 | 10.38–10.45 | 10.67–11.30 |
| Third | 9.26 | 10.60–10.69 | 13.47–14.28 |

The price fits under the nominal 11-core ceiling with little margin.
It exceeds the observed service in every interval. The calculation
cannot establish that the additional CPU is schedulable, cover missed
read results or guarantee the 60 ms writer allowance. It counts any
change in reader cost as part of the incremental bill. Test a structural
proposal only when it can remove that much work across the signed write
and both deliveries, or explain how it obtains the missing service and
shortens the occupied time. Keep the same read mix, disclosure and drain.

### Will more CPUs guarantee delivery?

No. At `375f6526da1fa` C ran the same application and 18 service and
workload settings as `residentPriceB`, with a different host and
reservation. All roles shared 64 logical CPUs under a 48-core parent
limit. During each 90-second offer the whole run used 7.55–8.05 cores.
Runnable work waited for CPU during at most 0.36% of sampled time,
with no recorded quota throttling. There were 4,912 refused creations
and 697 failed search visits.

Only 2,231 of 22,432 originals had evidence for both physical deliveries
within 15 seconds. The final drain ended with 1,649 unconfirmed originals.
Public probes found 4/16 on both surfaces in time. Low average CPU
pressure can coexist with a growing delivery backlog. This rules out
selecting a deployment by core count alone. The comparison cannot
separate per-core speed, storage latency and the time spent waiting for
dependent operations across machines. Keep C out of the recommendation
for this workload.

### How to repeat the placement comparison

Use the [mounted workload and pinned issuer](../../../scripts/performance/README.md#native-book-capacity-run)
and the [live setup](creation-service.md#does-a-catalogue-grown-online-behave-like-a-restored-one).
From a frozen checkout at the repository root, run the full B candidate
with a fresh alphanumeric name. Keep the private output directory outside Git.

```sh
run="liveb$(date +%s)"
bun scripts/remote-check.ts --allowed-hosts b --slots 4 --memory-gib 8 --bind-source \
    --estimate-ms 4090000 --max-ms 7390000 --returns ".temp/book-capacity-$run" . -- env \
    REZICS_CAPACITY_RUN="$run" REZICS_CAPACITY_RATE=1010,1010,1010 REZICS_CAPACITY_SECONDS=90 \
    REZICS_CAPACITY_POPULATION=3500 REZICS_CAPACITY_LIVE_WIDTH=4 REZICS_CAPACITY_WRITERS=240 \
    REZICS_CAPACITY_LISTENERS=4 REZICS_CAPACITY_SESSIONS=19 REZICS_CAPACITY_HTTP_PERMITS=48 \
    REZICS_CAPACITY_PLACEMENT=subjects REZICS_CAPACITY_SUBJECT_WRITERS=6 \
    REZICS_CAPACITY_SUBJECT_QUEUES=112,96,192 KERNEL_SEARCH_PRIMARY_SHARDS=1 \
    KERNEL_WORKER_POOL_SIZE=18 KERNEL_WORKER_RELATION_SESSIONS=10 KERNEL_WORKER_SUBJECT_PLACEMENT=relations \
    KERNEL_CHECK_CONCURRENCY=1 KERNEL_CHECK_DURABLE_DATABASE=1 KERNEL_CHECK_CAPACITY_BUFFERS=1 \
    python3 -B services/kernel/test/performance/support/place.py --primary 0-10,12-15 --publisher 0-10,12-15
```

For the 11-CPU control or the split deployment on B, replace only the
[launcher](../../../services/kernel/test/performance/support/place.py)
line and choose a new run name for each.

```sh
python3 -B services/kernel/test/performance/support/place.py --primary 0-10 --publisher 0-10
python3 -B services/kernel/test/performance/support/place.py --primary 0-10 --publisher 12-15
```

For A, change the host to `a` and request two slots. Compare `--reserve 0`
with `--reserve 2` in place of both explicit CPU lists. The first shares
the full assignment. The second sets aside two logical CPUs for publication
and uses every other assigned CPU for the primary. Report the actual masks,
the shared quota and the two observed CPU bills, including through drain.
Holding the machine fixed can expose a loss of foreground capacity.

To reproduce B's changed reservation, keep the shared CPU lists and use
`--slots 3 --memory-gib 12`. The runner reserves 36 GiB across those
slots compared with 32 GiB across the original four. The configured
8 GiB [per-run limit](../../../scripts/README.md) still applies.
Check the effective CPU sets and parent quota in both returns.
For C, use `--allowed-hosts c`,
`--slots 1 --memory-gib 8` and `--reserve 0`. Compare the resulting
service to the same experience targets. Changing machines also changes
the cost of each operation.

Use only CPUs already assigned to the managed run. The launcher rejects
partial overlap and splitting physical siblings between roles. The
[sampler](../../../scripts/performance/native-capacity.mjs) checks effective CPU sets
on the API and worker process leaders, observer and both database containers
at each sample. This cannot detect changes between samples or different
thread-specific assignments. Use
`python3 -B models/capacity_service.py --placement NAME=RETURNED_DIRECTORY`
from this directory. The worker's process ticks include the relation
thread and are already inside the application total. Use the physical
engine's own cgroup. Subtract both once from the total to price the
primary side, which retains PostgreSQL, the issuer and the observer.
The residual is the signed difference between the other children and
the engine. The reads of those clocks are consecutive. For the through
columns charge the complete drain per second of offered traffic.

After recording all three offers per deployment, run
`python3 -B models/mixed_floors.py --placement liveSplitB verifiedSplitB`
from this directory. It requires a matched host, logical CPU set and
quota and reports the second run minus the first. Check service settings,
population and revision separately before attributing a difference to
placement. The [eligibility rule](models/mixed_floors.py) applies to each
offer independently. Preserve the two deployment outcomes when a repeat
misses an offer.

For deployment, run the [HTTP service and the existing worker](../../../services/kernel/README.md)
as separate processes with independent admission on a common CPU set.
Keep one active writing authority for each home and retain the same
active generation and worker identity through
the offer. Observe publisher database time and the public application's
search traffic across the actual link before choosing an inter-host
layout. A busy secondary cannot be replaced by an ever-growing backlog.
Retain the old placement if either physical deadline or public discovery
fails, even when the writer queue recovers.

On an isolated Linux host with B's topology and the existing authorized
service environments, the corresponding process settings are below.
In the respective supervisors give PostgreSQL and OpenSearch the same
0–10,12–15 CPU set as the HTTP server and worker. Use separate process
units with independent shutdown. On other machines use the CPUs actually
assigned to the service.
Keep the [server and worker prerequisites](../../../services/kernel/README.md)
including the durable database, active keys and distinct executor identity.
Leave the global Normal queue and separate Search permit overrides unset.
Use a single primary shard as in this exercise.

```sh
cd services/kernel
env KERNEL_HTTP_WORKERS=4 KERNEL_HTTP_PLACEMENT=subjects \
    KERNEL_HTTP_PERMITS=48 KERNEL_HTTP_POOL_SIZE=19 KERNEL_HTTP_POOL_POLICY=shared \
    KERNEL_HTTP_BEARER_PERMITS=4 KERNEL_HTTP_HEALTH_PERMITS=4 KERNEL_POOL_ACQUIRE_TIMEOUT_MS=200 \
    KERNEL_HTTP_SUBJECT_WRITERS=6 KERNEL_HTTP_SUBJECT_QUEUES=112,96,192 \
    taskset -c 0-10,12-15 bun run start
```

```sh
cd services/kernel
env KERNEL_WORKER_POOL_SIZE=18 KERNEL_WORKER_RELATION_SESSIONS=10 \
    KERNEL_WORKER_SUBJECT_PLACEMENT=relations \
    taskset -c 0-10,12-15 bun run worker
```

## What should get cheaper as the index grows?

The return on a [contribution](../../README.md#why-rezics-exists) grows when people
can use it to answer more questions. A credit added to a recording can explain a
scene in a game years later. A second language, a Realm discussion and an authorised
player can use that same evidence. A second recording needs its own identity. The
distinction determines both the product and the amount of work to pay for.

**Fund a contribution through its last required use.** Count the first accepted
revision, the destinations it actually changes and the visits that can safely use
the result. Charge withdrawal, failed publication, recovery and the first edit to
the design that created the obligation. Keep the [common index](../../architecture.md#reusing-the-common-index)
independent of which interfaces ship first. Include licensed content in the
product. Price a chapter read or stream separately from finding the work.

Use three implementation decisions across owners.

1. **Establish a fact once.** The authoritative operation creates a stable identity,
   an attributable version, evidence, the actual relationship keys and a recoverable
   answer. For a chapter shared by two Books, a text edit creates one Post revision.
   Changing only its placement in one Book changes the corresponding relationship.
   Publishing an independent translation has its own version and disclosure decision.
2. **Pay for changed results.** For a version change identify which selections,
   relations, aggregates and destinations depend on the changed fields. Produce a
   bounded change from the original. Use it in each eligible receiver. A delivery
   acknowledgement can discharge its own obligation without announcing a new edit.
   Preserve fresh authority, independently recoverable destinations and the
   [late-write boundary](projection-span.md#can-one-confirmation-replace-another-commit).
3. **Share the answer between changes.** A public visit pays for its actual
   question, current disclosure and page. Reuse the published selection, ordering
   and versioned body where proof permits. Preserve the [window](../../goals/performance.md#consistency-inside-a-published-window)
   through page turns. A withdrawal still blocks disclosure. A newly eligible
   winner can require a new First. Count the cost of building and repairing
   reusable results against the visits they serve.

The design must bound work as **unrelated** population and history grow. It must
also pay for **real** expansion. A popular credit can change thousands of results.
Count the dependencies examined, effects, oldest unfinished delivery and total CPU
through settlement. Increase actual fanout, distinct predicates, languages and
withdrawals separately. A newly supported kind should add its intrinsic facts and
effects while using the same classification, rating, discussion and indexing rules.

### Which work warrants a replacement?

Start with the [whole contribution budget](knowledge-change.md#how-much-work-must-a-replacement-remove).
The current investment question is whether the first revision can supply its
keyed facts, selections and change evidence directly to both the writer and its
receivers. Test a bounded initial contribution against the **complete** existing
operation. Use actual current keys, ordered events and independent receipts.
Include the first incompatible edit, a shared relation, a denied read and a lost
confirmation. A copy that needs the same full reconstruction for every destination
has to pay for both representations. A proof that cannot establish a current
selection falls back and pays for both attempts.

Price both time holding an original's place and machine work through delivery
before funding a replacement. Show the removed operations and what remains in
each owner. Reject a candidate whose best case misses either budget. Keep
correctness fixes and useful reusable parts with a narrower claim. Reopen a
rejected approach only when a new mechanism changes the bound. For launch,
require first use, sustained visits and recovery on A with the original gates.
Keep the results from B and C as independent evidence about mechanisms.

## Which change could close the creation gap?

Start from one new contribution arriving while someone reads, searches and follows a result.
Count facts and relationships changed, distinct owners affected and independent decisions still
needed at disclosure. Track each original from its authorised transaction and replayable receipt
through its last required delivery. Count the work of all attempts once. A reader can share the
published result. A retry can recover the same outcome. Neither event creates another original.

The first decision is **which work ceases to recur**. For each cost, identify its multiplier
before and after the change. Examples already exercised by this service include the following.

| Repeated work | Replacement | Boundary that survives |
| --- | --- | --- |
| Revisit unrelated additions on every Next | [Check the original members](#cost-and-stopping-rules) of an eligible exhaustive window | Original order and expiry, a fresh First for a possible winner, live disclosure and withdrawal |
| Rebuild the initial state for each receiver | [Interpret one committed original](knowledge-change.md#replace-repeated-announcements-with-private-settlement) and reuse eligible inputs | Each owner proves its own generation, exact destination, effects, checkpoint and recovery |
| Check purchases for each unrestricted Post | [Decide the page together](#which-work-goes-away) on both sides of hydration | Real purchases for protected Posts, current ancestors, moderation, private state and reply access |
| Apply a public reaction count once per arriving workflow | [Fold concurrent changes for the same target](../../../services/kernel/test/content/reaction-effect-batch.test.ts) and let other targets proceed | Each actor's version, erasure barrier and independent evidence after commit |
| Scan unrelated Posts to resolve five Reviews | [Bound the raw keys first](parallel-diagnosis.md#why-two-scans-of-five-reviews-can-have-very-different-costs) | Preserve each column, order, sparse pages and authorization |

The second decision is **whether the saving can buy the missing complete visits**. Use the
[work, dependency and occupancy bounds](parallel-creation.md#which-work-can-advance-together).
Verify which operations already overlap. Count shared CPU once and keep separate clocks for
the critical path and each held resource. Parallel tasks can still contend for one backend,
one original, a shared destination or the same CPUs. Moving work after the reply changes its
deadline. It still consumes capacity.

Price CPU, I/O, checkouts and resident memory at the offered rates. Project the effect of
100 times as much unrelated data and history independently of 100 times as many affected
relationships or concurrent readers. Compare the work on first use, concentrated changes
and recovery with the warm price. The [cold-read model](../../research/knowledge-serving-codex.md#why-the-size-of-a-repair-matters)
shows why an average hit rate cannot cover a burst of invalidations. In
[ordered search](../../research/knowledge-serving-codex.md#can-the-same-posting-budget-fill-more-ordered-pages),
hold total selectivity fixed and vary the clustering of unresolved candidates. Keep
uncertain matches until the owner can decide. Charge population, invalidation, correction,
withdrawal and catch-up to any work moved out of the read.

On A, [activeA](unified-capacity.md#price-the-whole-check) delivered 9.30 timely creations/s
at 1,000 arrivals/s for 20 s. Repeating the [same offered sequence](creation-service.md#how-much-of-the-original-deficit-is-gone)
on `counterpartA` delivered 78.85/s and raised the proportional result
from 93 to 788.5/s across builds. All arrivals started. There were still
670 failures and 130 late visits. At 1,050 arrivals/s for 60 s,
[addressA](knowledge-change.md#one-public-address) delivered 59.67/s and 154.47
complete Search visits/s. At that same demand and duration the four
[emptyA](creation-service.md#a-bounded-proof-of-empty-review-partitions) offers averaged
79.69/s with 149.33 complete Search visits/s and peaked at 82.95 creations/s. The four
[siteClosureA](creation-service.md#one-initial-fact-and-source-proof) offers averaged
76.51/s with 143.94 complete Search visits/s. These are different releases and observations. They establish
neither a controlled tenfold improvement nor a regression caused by one change. On B the
[first two cadenceSB offers](creation-service.md#when-to-release-the-next-subject-page)
met all three rates and the physical deadline with different release clocks. The next two
missed the creation floor. Keep that positive evidence separate from acceptance on A.

With four writers and a timely share `f` per durable original, 100/s allows
`40 × f` permit-ms per original. The ordinary siteClosureA offers need to recover
10.68 and 13.19 ms and both still miss the Search floor. Even a 100-fold reduction of
one operation must cover at least 21.3% and 25.1% of the respective original holds at
unchanged prices. A tenfold change to the whole service would instead need 90.91% of
its limiting cost to receive that speedup, with no other constraint binding.
The [two orders with a read control](creation-service.md#what-must-change-together-for-creation-to-reach-the-floor)
on A need 22.70 and 12.37 ms less occupancy. Only the first also exceeds the projected
CPU ceiling. Both lose visits. Check the complete bound in each order separately.
Even a free terminal comparison leaves the foreground work in place. A scheduling change
must explain how it reduces actual critical-path waiting while keeping sufficient CPU
and publication progress. A proposed change to the writer must price lost sharing or
extra work at every receiver. Reject a standalone capacity proposal if even its
optimistic bound cannot close the measured gap. Keep independent correctness, growth
and recovery improvements with their own evidence.

The third decision is **what result changes the model**. State the expected change in
work, occupied time, complete visits and remaining debt before running a comparison.
Check adoption, then work per attempt, attempts per original, overlap, runnable delay
and downstream work. A failed prediction warrants another trial when the explanation
changes the achievable bound. Preserve the counterexample and the useful implementation
when it settles a narrower question.

Compare the current service and its replacement on the same host under the same offered
work, in both orders. Include every refusal, missed start, wrong answer, late acknowledgement,
unconfirmed original and final drain. Keep the [fixed mix](models/window_service.csv),
[product mix](../../goals/performance.capabilities.md#product-mix) and
[interactive targets](../../goals/performance.md#product-experience-and-freshness)
separate. Check complex relations, languages and conditions independently of the Book
fixture. Use the original publication deadline and the
[window contract](../../goals/performance.md#consistency-inside-a-published-window).

## Which Book visits count?

Score the [submitted Book request and grant](../../research/first-public-book-journeys-codex.md)
separately for Books, header Search and two-slot recovery. Check supply before attributing
failure to Search. Retain every offer. Verify the saved edition for collectors and the exact
release, language and paragraph for hosted readers. Time reaching Continue and activating it
separately. In [four visits](../../research/first-public-book-journeys-codex.md#where-time-went-when-the-reader-returned)
the link took 63–70% of measured phone time and 96% with fresh desktop sign-in.

## Which work goes away?

| Journey | Keep | Change | Reject the design if |
| --- | --- | --- | --- |
| J2 · Select a Book during publication | One query, current first page, authenticated cursor, live Source and visibility, exact linked Detail | For [complete ranks](../../../services/kernel/src/search/README.md#complete-book-continuations), replace comparing unrelated changes on Next with point reads of the original members. Retire the settled delta GiST index. | An unrelated published Book alone forces restart, a changed original escapes validation, or a new visit misses an eligible winner after publication |
| F2 · Read and reply | Current Thread, Realm, ancestors, account, viewer actions, exact private choice and durable reply | [Decide the unrestricted page](../../../services/kernel/src/content/README.md#current-thread-reading-page) as a set on each side of hydration. A purchase cannot change the public floor. | A denial or changed parent leaks bytes or controls, a protected Post loses its purchase check, or the ordinary signed page still visits Commerce per Post |
| M1 · Read while others search | Total admission limits, health, authorization, deadlines, preferred returns and durable write retry | Compare a [fixed Search allocation](../../../services/kernel/README.md) with the shared scheduler. A linked Detail still uses ordinary admission. | The split raises total limits, loses recoveries, starves either side or merely transfers failures from readers to searches |
| W1/W2 · Follow and correct a Character | Global identity, released facts, evidence, independent Realm choices and exact old citations | Use [shared Global selection, local choices and grouped empty relations](character-journeys.md#sharing-the-character-overview). Reuse only immutable release admission across visits. | Selection synchronously visits adopters, pins change on inheritance updates, a withdrawn source survives, or rebuilding costs more than it saves |
| J5/J6 · Save and discover | PostgreSQL command, receipt, events, generation-specific Search acknowledgements | Keep derived work off the durable reply path. [Reconcile the birth](../../../scripts/performance/product-publication.md) with both publishers and three independent public reads. | Lost-response retry duplicates a change, delayed replay wins, or backlog grows through steady offers |
| R1/J4/C2 · Retain personal history | One current choice per voter and target, exact saved revision and conflict handling, erasure | Keep decisions on routed homes. [Price all immutable bodies and Search separately](shared-placement.md#separating-current-state-from-immutable-bodies). | Removing a copy destroys recovery, privacy or erasure, or peak bytes exceed the declared placement |

The [100-action block](../../../scripts/performance/README.md#product-journeys) includes 25 Character
Overviews. Separate Global, inherited and pinned visits. Audit publication after the block.
No result authorizes a new budget split, rendered page copies or physical relocation.

## Why these boundaries

* [MediaWiki](https://www.mediawiki.org/wiki/Manual:Parser_cache) shares revision output. Key shared material
  by Subject, selection, release and language. Recheck Source, withdrawal and rights.
* [Home Mixer](https://github.com/twitter/the-algorithm/blob/main/home-mixer/README.md) separates selection,
  filtering and hydration. Reauthorize the actual viewer of each shared discussion interval.
* [Reddit](https://redditinc.com/news/the-search-for-better-search-at-reddit) separates posts from ranking
  signals. A voter needs a durable receipt before public totals converge.
* [OpenSearch PIT](https://docs.opensearch.org/latest/search-plugins/searching-data/point-in-time/) retains
  segments. Price cleanup and prefer existing exhaustive order with live authorization where available.

## Cost and stopping rules

**Search.** At [60 arrivals/s](shared-subject-journeys.md#a-fixed-mix-below-the-target), 131 of 180 searches
failed while mean ordinary occupancy was about 9.18 of 32. This rules out explaining the whole loss by
ordinary queue saturation. It does not attribute all 131 failures to continuations. The old change comparison
could exhaust its 24-change budget even when every new row was outside the original rank. For a qualifying
continuation, the new copy proof has four lane comparisons and at most 32 primary-key lookups, independent
of publication volume. There is no additional candidate fetch. This may cost more on a quiet catalogue.
Price the common unchanged case as well as the busy case. Keep expired observations, first-page failures,
changed members, pending identity work and lost history visible as separate outcomes.

**Publication.** In a separate [search window](../../../scripts/performance/product-publication.md#hold-a-filtered-page-across-a-new-book),
hold an existing filtered result open. Publish a Book without those filter facts. Prove that the
new Book is discoverable before using the original cursor once and opening the chosen Detail. A mixed
run with no demonstrated crossing cannot settle this question. Report the save, replay and publication
separately even on a lost response. A single probe within 15 seconds can bound a positive observation.
It cannot establish first eligibility, steady backlog or recovery.

**Discussion.** On the [21-item signed example](posts-and-reactions.md#a-comparison-with-the-full-current-actions),
the baseline had 642 SQL submissions. Two passes over 21 selected Posts took 42 individual purchase observations.
For an eligible page the replacement needs zero purchase observations, two viewer-home checks and two set
decisions over at most 100 distinct Posts including ancestors. At 35 such visits per 100 product actions,
that avoids 1,470 purchase observations. Account and permission work remains. These are counts of operations,
not milliseconds or a forecast for the entire page. Compare complete guest, signed, sparse and protected paths.

**Isolation.** For a single listener with 32 Normal permits, try 8 for Search and 24 for ordinary work.
At 80% planned occupancy and 1,050 Book originals/s, the [older candidate prices](unified-capacity.md#a-falsifiable-budget-for-the-replacement)
require 315 × 18 ms = 5.67 Search slots and 945 × 9 ms + 105 × 52 ms = 13.965 ordinary slots.
That leaves 0.73 and 5.235 slots for unpriced demand within the planning allowances. The historical
saturated prices at just 1,000/s require 90.69 and 205.85 slots. Redistributing the existing 32 cannot
solve that deficit. Do not make a split the default on the strength of the arithmetic.

For the product mix at rate R, let H be mean Normal permit-ms per original, including repeated calls,
shared work charged once and failed attempts. Search pages must fit
`0.10 R × H_pages / 1000 ≤ 6.4`. Charge linked Detail to ordinary work along with the other six families.
At 100 actions/s the two pages together can spend at most 640 ms on average before other Search work.
At 1,000/s this falls to 64 ms. Neither limit is a latency target. Recompute the
[resource vector](unified-capacity.md#from-product-actions-to-work) for bearer, per-listener skew,
CPU, leased data sessions, device, publication and cleanup. Split no further until the constrained resource
and wasted idle capacity are known.

**Wiki.** Compare a full per-Realm body with shared released components on the
[existing correction case](character-journeys.md#measuring-the-reach-of-a-single-selection).
With E corrections/s, A inheritors and B rebuilds/s after deduplication, the independent-copy proposal
pays B rebuilds with up to A affected bodies per change. Sharing wins on a resource only if
`B × rebuild cost > E × shared update cost + reads/s × extra lookup cost + repair cost/s`.
Measure each term at 0, 1, 8 and 64 adoptions, then increase readers independently. Use a Global correction,
a local pin equal to the previous value, a language fallback and a source withdrawal with the worker paused.
A stale fragment may never authorize itself. Keep current evidence and access on the request path.
The [cost comparison](character-journeys.md#sharing-the-character-overview) counts the work the
shared selection can avoid without assuming a gain on the complete page.

**Storage.** [Current row and primary key floors](shared-placement.md#cost-of-the-current-rows) alone reach
1.46 TB at 3B objects and 4.86 TB at 10B. Reject one TiB for those populations. Even the proposed
[packed scenario](models/placement_budget.csv) at 1B needs about 819 GB at peak and about 926 GB with larger
indexes, crossing an 80% budget of 880 GB. With [separate tiers](shared-placement.md#separating-current-state-from-immutable-bodies)
and explicit costs for votes, saves and locators, moving only historical bodies still leaves 913 GB hot
at 1B. Reject that option. Moving all immutable bodies gives an optimistic hot limit of 1.333B objects.
Both native vote prices and sampled Book journal prices individually break the 1B budget.
Require exact revision retrieval, authorized erasure, replay and rebuild overlap before adopting a layout.

## Native reader checks

Two independent Kernel runs on B, at `8e788dcce08a0` and `48b9939810613`, exercised the
[ranked Book reader](../../../services/kernel/test/search/book-word-filter-http.test.ts). The six
seeded Books and selected physical Book view took 59.33 and 52.41 seconds to become observable.
Keep that cold cost separate from an edit on a running publisher. The following elapsed times
include the visitor probes and any wait between them. They are single observations in milliseconds.

| First exact public result | First run | Second run |
| --- | ---: | ---: |
| Newly published Book | 169 | 224 |
| Existing Book now meeting the filter | 535 | 519 |
| Remaining results after withdrawal | 733 | 970 |
| Editor query after withdrawal | 271 | 318 |

Both files passed their held-order, current evidence, replacement and withdrawal assertions.
Requiring one native Book proof before capturing the reference matters. A generic HTTP 200 during
initial publication can lack the mandatory disclosure confirmation. Retain the check on every page.

In the separate [shared Subject test](../../../services/kernel/test/performance/shared-subject-http.test.ts)
all 51 originals completed correctly in each release arm. With shared targets, 48 and 40 met the
case deadlines. With independent targets, 51 and 48 did. Four chapter reads, five vote visits, one
Following read and one correction were late in the second shared arm. The case allows 250 ms per
scheduled visit and one second for each of three release actions. These runs included other tests on
the same host. Keep the contention case and its original deadlines. The two observations cannot price
an individual change or substitute for the seven-family mix.

## Restored mixed visits

The [native block](../../../scripts/performance/README.md#native-diagnostic) ran on C at
`01c2ec9d6f7da`. Each arm used one listener, 32 Normal permits and 40 data connections.
Each rate restored the same sealed population in the order shared, 8 Search, 8 Search, shared.
A separate client scheduled 100 originals per arm with up to 32 in flight and a one-interval dispatch
window. Each rate used a new seed. The file failed and the runner repeated it in isolation. The
[24 individual blocks](models/product_blocks.csv) exclude echoed failure reports and preserve arm
order, completions by family, issued failures, milestones, maintenance and drain. Neither attempt
used the later experimental Subject property enrollment.

Each row combines the two arms of one policy at one rate. All 200 originals count. **Complete**
requires a correct result by five seconds from the planned arrival, including any required follow-up
reads and replay. **Milestones** count the earlier forum, Wiki, chapter, first Search page and reply
acknowledgement deadlines of 150, 100, 300, 250 and 300 ms. **Wiki** splits those timely views into
Global, inherited and pinned. **Crossings** count extra readers with verified publication and the
original continuation through Detail, out of two.

| Attempt | Offered/s | Search permits | Issued | Complete | Milestones out of 70/50/30/20/8 | Wiki out of 18/16/16 | Crossings |
| --- | ---: | --- | ---: | ---: | --- | --- | ---: |
| 1 | 20 | shared | 200 | 189 | 8/5/16/11/4 | 4/0/1 | 2 |
| 1 | 20 | 8 | 200 | 188 | 4/3/12/7/3 | 3/0/0 | 1 |
| 1 | 60 | shared | 89 | 70 | 0/0/0/0/0 | 0/0/0 | 2 |
| 1 | 60 | 8 | 89 | 66 | 0/0/0/0/0 | 0/0/0 | 1 |
| 1 | 120 | shared | 70 | 54 | 0/0/0/0/0 | 0/0/0 | 2 |
| 1 | 120 | 8 | 71 | 53 | 0/0/0/0/0 | 0/0/0 | 2 |
| 2 | 20 | shared | 200 | 190 | 4/3/12/6/2 | 3/0/0 | 2 |
| 2 | 20 | 8 | 200 | 194 | 5/4/28/18/6 | 4/0/0 | 2 |
| 2 | 60 | shared | 87 | 67 | 0/0/0/0/0 | 0/0/0 | 2 |
| 2 | 60 | 8 | 95 | 84 | 0/0/1/0/0 | 0/0/0 | 2 |
| 2 | 120 | shared | 69 | 47 | 0/0/0/0/0 | 0/0/0 | 2 |
| 2 | 120 | 8 | 72 | 52 | 0/0/0/0/0 | 0/0/0 | 1 |

The first attempt dispatched 719 of 1,200 originals and completed 620. Of the 99 issued failures, 90 were forum
503s, three were signed thread check failures and six were Wiki 503s. All 69 issued two-page
searches passed. The 20/s blocks lost no dispatches, yet only 12 of 140 forums and eight of 100
Character visits met their first deadlines. At 60 and 120/s no first milestone met its target.
All 12 births had verified receipts and both generation proofs. All held readers opened the next
page and Detail. Discovery returned 503 to the separate guest in the second arm at both 20 and 60/s.
Those two blocks also took 28.1 and 28.8 seconds to drain residual effects and links. The other ten
drained within 0.55 seconds. Scheduled maintenance remained active with 3–17 outstanding items at
the final observations. These samples cannot establish the cause of the stalls or a steady backlog.

The second attempt dispatched 723 of 1,200 originals and completed 634. Of 89 issued failures, 84 were
forum 503s, three failed the signed thread checks and one ordinary search returned 409.
One Global Character Overview failed its discussion check despite a 200 response for that child.
At 20/s only nine forums and seven Global views met their first deadlines.
No inherited or pinned visit met 100 ms. Across the two higher rates only one chapter met an
early milestone. All 12 receipts, both publisher proofs per birth and all 12 continuations through
Detail succeeded. The separate Discovery guest received 503 on the third arm at 120/s. Its block
drained in 27.4 seconds. The other eleven drained within 0.35 seconds.

Across both attempts, the guest Discovery response arrived 8,111–8,188 ms after the write attempt.
The held readers waited 8,420–9,764 ms after the first page, then took 52–112 ms from resumption
through Detail. Three visits lacked independent confirmation of discovery between pages. Count
21 of 24 verified crossings even though all 24 returned the expected second page and Detail.

At 60/s the split changed complete visits from 70 to 66 in the first attempt, then from 67 to 84
in the second. At 120/s just 141 of 400 arrivals started in each attempt. Even making every issued
response correct at the observed dispatch times would leave 259 originals missing in each.
Neither comparison varies the Book reader. Attribute no speedup to that reader from these results.

A sustained offer of R originals/s with 32 active clients requires a mean in-flight time no greater
than `32/R` seconds to dispatch every arrival. This is 533 ms at 60/s, 267 ms at 120/s and 32 ms at
1,000/s. The short blocks include startup and drain. Their missing arrivals bound the delivered
experience, without identifying server capacity or distinguishing a late client wake-up from a full
client. Later diagnostics distinguish both conditions and report individual forum checks without
logging private responses.

A separate 20/s shared block at `3c53f0c9b1507` on C dispatched all 100 originals. It completed 98
and verified the extra reader across publication. Both failures were signed forum 503s explicitly
reporting a changed page during hydration. Only 10 of 35 forums met 150 ms. This message can arise
from the [activity confirmation](../../../services/kernel/src/content/application/reading-page-activity.ts)
or the [final page comparison](../../../services/kernel/src/content/reading-page.ts). It cannot
distinguish them or explain earlier unclassified 503s. Retain the refusal and the original arrival.
Even an instant fix for both failures would leave 23 other late forum visits in this block.

## Filtered catalogue and recovery

The [Subject publication experiment](../../../services/kernel/src/semantic/public-filter-coverage-baseline.md#serving-from-published-catalogue-coverage)
asks whether new filter combinations can share one generation's enrollment across 4,096 homes.
Sharing removes that enrollment from an attached capture. It leaves per-query materialization,
candidate checks, retention, continuation and disclosure work. The publication must now maintain
every additional dependency, including for readers that use only a subset.

At `3c53f0c9b1507` on A with word count and keywords enrolled, three of six native cases passed.
Both healthy edits became filterable within 60 seconds. The Book query over one million words
returned its exact ordered set and terminated. Three cases returned 503 `index_not_ready`.
Two added literary form, with and without word count, and one required vegetarian diet and cooking
time. Each needs properties outside the additional pair. These results do not establish why the
independent paths were unavailable. Do not infer general catalogue readiness from text convergence.

The five-property trial sets
`KERNEL_SEARCH_CATALOGUE_PROPERTIES=schema:keywords,schema:wordCount,wdt:P7937,schema:suitableForDiet,schema:cookTime`
on the worker before the first publication. This raises the minimum number of cold enrollment
turns from 274 without additional properties to 316, up from 293 with two. An independent
enrollment needs at least 256 turns at 16 homes per turn. Avoiding even one such enrollment can
pay for the extra cold turns by count. The turns have different costs. This comparison excludes
ongoing updates and cannot establish a net saving of CPU or connection time.

At `6c4481b33c3b9` on C and `84663a8d96fd9` on B, the five-property trial passed four of
the same six cases in each run. The two healthy edits passed. Both successful catalogue visits
fit on one page. The B run checked the active publication's five keys and observed the native
capture before cleanup. Counting surviving bootstraps after exhaustion had missed both attachments.

| Original anonymous query, two slots | B first capture | Completed result |
| --- | --- | --- |
| Over one million words | Published coverage | One exact result and EOF in 311 ms |
| Light novel and harem | Preparing | 503 before page one |
| Over one million words, light novel and harem | Published coverage | One exact result and EOF in 297 ms |
| Vegetarian cooking within thirty minutes | Preparing | 503 before page one |

The change from three to four passes across revisions and hosts is descriptive. Neither run
estimates a latency distribution. Both multi-page visits failed before a cursor existed. The five
keys were present, but the two unfinished captures do not establish whether they attached.
Adding more keys would not remove their need for a usable first page.

Separately, the prepared [continuation](../../../services/kernel/src/search/public-filter-consumer-contract.md)
at `1f21ab9254127` on A kept its consumed prefix when fewer than two candidate slots remained.
The 71-Subject sparse case returned all seven matches on four ordered pages without restarting.
The withdrawal case still returned zero of two expected results **before** the hide, even after
reported publisher lag reached zero. This supplies no post-hide cursor evidence.

The catalogue now prepares its own public subjects. The previous setup at `ad40127964690`
failed while recording personal progress (409) before any of those catalogue queries ran.
Keep the full Library sources and duplicate occurrences mandatory for the curated and Zone cases.
The 409 remains unresolved.

Keep extra properties **off by default**. In the
[withdrawal case](../../../services/kernel/test/search/freshness-recovery-user-cases.test.ts)
at `ebb0bdf579b06`, a hide after the engine response blocked disclosure. After the worker resumed,
the query missed its 60-second recovery bound (60,027 ms). Later text probes did not converge.
Scenarios that failed common setup supply no independent withdrawal evidence. In the separate
`891ad28a78d61` run the two healthy edits passed, but sparse continuation returned a restart and
the initial privacy query returned zero of two expected results.

In the five-property [withdrawal case](../../../services/kernel/test/search/freshness-recovery-user-cases.test.ts)
at `d9b1e0bf4910a` on C, the server correctly withheld the in-flight response after the hide. At 60,014 ms the
new visit still had no usable page. The private bootstrap had enrolled 4,096 homes and reached
verified ordinal 202 across 202 steps. Its largest ACK prefix was zero. This snapshot distinguishes
enrollment from completion. It does not show whether verification had reached its terminal step
or why the ACK had not advanced. Four later cases shared one failed setup and add no independent
evidence.

### Bounded catalogue and withdrawal experiment

**Retest the unit of work.** An overflow marker can nominate every Book for a tag. The
[prepared reader](../../../services/kernel/src/search/public-filter-consumer-contract.md#attached-catalogue-preparation)
checks the raw identities in one batch and keeps raw ordinals even for rejected Books.
A foreground append for two slots is limited to 15 candidates. The ready reader can still examine
at most six. Both parts count towards the visit.

At `8da8bd36cf8e9` on C, five of the six clean cases passed. The Recipe query delivered four
ordered results across two pages. The light-novel and harem query emitted an incorrect empty
page. A separate diagnostic on C found ten raw Books, six after a necessary tag, and five
on the first serving read. Two matches survived the individual checks, but one changed opening
retired the entire batch. At `cb233b340245a` an observed advance from 132 to 133 led to a 503.
The unchanged type, visibility and security revision could not explain the intervening event.
The capture reported 15 candidates and eight frontier writes. A successful page alone cannot
qualify the preparation budget. The reader now carries the original owner epoch through the
rating read and requires the [existing native proof](../../../services/kernel/src/semantic/search-candidate-page.ts)
for an advance.

At `09b414ec28d9d` on C the Book conjunction still failed. In a diagnostic run at
`d92f498245af0` the same Book visit completed in two pages but the Recipe visit stopped at
the first page. Another trace found both locator scheduling and advancement in the intervening
[erasure work](../../../services/kernel/src/semantic/erasure-locator-receipt.ts). A scheduled
locator does not establish completion. To avoid using it as evidence, the new prepared reader
can reobserve all original rows in a moving home once. It compares their full current contents
at the exact closing epoch and position. Any change, second advance, lost relation or failed
final check still withholds the page.

Two independent clean publications on C passed all six cases at `c0296c62d7678` and
`bb77863df5fca`. Both healthy edits became searchable within 60 seconds in each run. All four
visits attached to published coverage and reached exact exhaustion. Elapsed times include
continuations. These observations do not estimate a latency distribution.

| Catalogue query | Ordered results | Pages | First run | Repeat |
| --- | ---: | ---: | ---: | ---: |
| Over one million words | 1 | 1 | 378 ms | 204 ms |
| Light novel and harem | 3 | 2 | 750 ms | 637 ms |
| Over one million words, light novel and harem | 1 | 1 | 214 ms | 187 ms |
| Vegetarian cooking within thirty minutes | 4 | 2 | 470 ms | 459 ms |

**Withdrawal**

At `d5f986dee4b5d` on B the two healthy edits passed. The three-Book test
obtained the first page and blocked the paused reads, including both principals’ continuations.
The fresh visit still missed 60 seconds and all four subsequent catalogue queries returned 503.
A separate trace found two live matches before FINAL. The final check classified native JSON null
provenance as an import. It now recognizes exactly the two null representations used by the
[Subject reader](../../../services/kernel/src/semantic/read-subject.sql).

At `afdce3d151525` on C, each independent case below checked one withdrawal. Both used the
same five published keys. Each recovery run requested a keyword and its negation ordered by
ID and by name, with two slots and one shared 60-second deadline after resumption.

| First blocked response | First exact positive ID | Four complete requests including recovery | Retained bind attempts during recovery |
| --- | ---: | ---: | ---: |
| Anonymous and editor fresh and continued reads while paused, two surviving titles | 514 ms | 1,475 ms | 0 |
| Hide between the native engine response and HTTP disclosure, no surviving title | 429 ms | 936 ms | 0 |

All eight responses used a complete terminal window and returned the expected ordered IDs
and end marker. Each negative query rechecked the same raw text hits as its positive query.
The [observer](../../../services/kernel/test/search/support/composed-page-cost.ts) counts calls to
bind a retained request, including attempts before a retry. It does not count publisher CPU,
pending retries without a bind, background work or a read's SQL cost. Zero binds removes a
private 4,096-home enrollment from each of these fresh visits. The publisher still owes its
original ACK. These are individual observations on different runs from the 60-second miss.
A separate A run stopped at initial publication before the withdrawal and supplies no recovery
measurement.

The mixed sequence at `d92f498245af0` on C passed three of seven cases. Both healthy edits passed
and the four withdrawal queries completed together in 820 ms with zero retained binds. The first
positive ID request succeeded after 284 ms. All four subsequent non-text catalogue visits stopped
before page one with 503. Each reported a preparing capture with one frontier write and 823 or
853 input keys. This is evidence of work on those requests. It does not establish how long they
would take to finish. This sequence preceded the additional confirmation for a moving home.
Those failures occurred before a candidate was read, so the clean runs provide no evidence
of recovery for that sequence.

**Keep the limited proof and stop its expansion.** Leave extra publication properties off by
default. The complete text set gives a finite list of identities to check again. A compound
catalogue query can exclude a candidate before that list exists. Do not extend the text
exception to such queries. Further availability work belongs with the receiver that maintains
the shared publication. Process each changed home and all affected foreign references once
for that publication. Do not widen the per-request preparation budget.

Before rollout, withdraw once and keep that same generation for both keyword orders and all
four catalogue filters. Require refusal while paused and a settled shared ACK with recovery
within 60 seconds of resumption. Verify complete, ordered fresh and continued visits, restart
and expiry. Account separately for the shared maintenance and the additional work per filter,
including discarded candidates and repeat reads. Withhold results for every unproved dependency.

Keep the retained preparation, crash and expiry checks open. At `149bfd5156650` the capture charged
13 frontier writes against a limit of one. Establish the cost per delivery as well as the aggregate
before drawing a conclusion about the cause. At `44ae1e7f54611` the status read was unavailable
before the planned kill and the expiry case stopped at `source_pending`. Neither observation proves
recovery. A same-owner Library state or label change still needs prompt work on the active generation
and evidence of progress on the next read. An unavailable response cannot count as retained work.

### Incremental catalogue receiver

Can unrelated filters share one direct withdrawal? Use the five properties above, ordinary
writer and 60-second limit. Run [both healthy edits, privacy reduction and four original catalogue cases](../../../services/kernel/test/search/freshness-recovery-user-cases.test.ts)
in order. While paused, require both principals to lose both positive orders, negation and
continuation. Old cursors must remain unusable. Check fresh pages through exhaustion.

At `b4010c23952d1` on A, two of seven passed. The first fresh ID visit succeeded in 468 ms.
Another keyword visit returned 503. Each later catalogue visit stopped before page one with
a preparing capture, 823 or 853 input keys and one frontier write.

Enable the [receiver](../../../services/kernel/src/semantic/public-filter-coverage-baseline.md#incremental-catalogue-withdrawal-on-a-new-store)
only on a fresh fixture with `KERNEL_SEARCH_CATALOGUE_WITHDRAWALS=1`. Add
`KERNEL_SEARCH_CATALOGUE_RESTART=1` to kill the owned Search worker while the writer is
paused and include process startup in the recovery clock. The identity, epoch and operation
of the consumed delete matter even for an empty engine result. Check one new receipt, the
original bootstrap and publication, a contiguous ACK and fresh keyword reads in both orders.

At `cee069c1c47a9` on C, all seven restart cases and the projection check passed.
Startup took 9,962 ms. By 10,945 ms all four keyword reads passed with a visible writer
still owing position one. One receipt and ACK settled at 20,457 ms. The four reads passed
again by 21,435 ms. Neither set captured retained work. Both old cursors stayed blocked.

All four catalogue visits used that publication. Time includes all pages after setup.
Keys and writes cover capture, candidates the opening query. Full continuation,
disclosure and maintenance costs remain open.

| Filter | Pages | Results | Visit ms | Input keys | Frontier writes | Candidates |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Word count | 1 | 1 | 199 | 356 | 8 | 4 |
| Light novel and harem | 2 | 3 | 634 | 402 | 8 | 17 |
| Word count, form and keyword | 1 | 1 | 178 | 356 | 8 | 4 |
| Vegetarian and cooking time | 2 | 4 | 416 | 360 | 8 | 11 |

Those four captures charged 1,474 inputs and 32 frontier writes. The failed control
charged 3,352 inputs and four writes before producing any page. The outcomes and hosts
differ. No throughput ratio follows. A capture total of eight cannot qualify the one-write
[step allowance](../../../services/kernel/src/search/public-filter-consumer-contract.md#bounded-repair-status-and-ownership).
Attribute those writes to individual steps before drawing a per-step conclusion.

On A at the same revision, the combined run and isolated repeat each passed 6/7.
A positive name page returned 503 before the hide, leaving only clean catalogue evidence.
All three projection and four custody checks passed, including separate expiry and release.

With initial-page tracing alone at `b871ec167661c`, ordinary resumption on A passed 7/7.
The four reads, ACK and repeat reads finished by 2,122, 11,422 and 12,560 ms respectively.
The same publication served all four visits with C's capture counts. Neither the initial
503 nor the cost of restart is explained.

With default settings C passed 0/3 at both `1cbaeb3ede251` and `cee069c1c47a9`.
Word-count and tag searches returned 503 before editing. The 71-Subject sparse case
missed 60 seconds. Neither edit freshness nor withdrawal recovery was established.

The worker kill precedes replay. It does not cover a kill during receipt commit, an
expired original publication during the check or the explicit short retention case.

**Keep the proof experimental.** Each deletion takes three extra engine calls, two evaluations of
the home's evidence, a scheduling read, a locked authority check and a receipt transaction.
One direct withdrawal then serves all attached filters. Each retains its own preparation,
authorization, predicate and continuation work. Count membership tracking on the write path
and index probes on the read path. For one billion distinct targets, the 32-byte fingerprints
alone take 29.8 GiB before tuple headers, indexes, receipts or replication. Repeated references
to the same historical target share one entry.

The old five-second timer allowed at most 12 attempts per minute. The opt-in
[worker](../../../services/kernel/src/search/catalogue-delivery.ts) now wakes on delivery, seeks
one home per turn and backs off blocked homes independently. Discovery still recovers missed
wakes. Keep tracking and extra properties off by default. Require evidence for affected referrers
and retirement of retained membership before a mixed trial.

## Complex relationships and conditions

Price answers across kinds, languages and platforms. Exercise the common
[grammar](../../search-conditions.md#conditions-and-resource-meaning) before opening a surface.
Qualify capability, exposure and load separately.

* **Credits.** Find a performer from a work and the work from a performer. Require role and character
  on the same credit. A dense filmography must cost in selected operands and examined witnesses. Vary
  unrelated degree, repeated roles, hidden appearances and thresholds independently.
* **Compound selection.** In one catalogue, combine a Book form and tag with an alternative Recipe
  diet and duration. Exclude long Books. Keep typed units and the original nested AND, OR and NOT.
  Verify exact ordering, exhaustion and linked identities. Repeat across expiry, withdrawal and replay.
* **Execution.** Compile once. Bound raw candidates before pooling exact physical probes by source,
  property, target, qualifiers, disclosure threshold and absence requirement. Map each answer back to
  its direction. Missing inverse evidence stays unknown under negation. Reopen candidate homes, validate
  retained witnesses and close the release. No sampled adjacency list proves absence.

Count raw candidates, distinct probes, homes, frontier writes and user-visible pages separately.
Compare sparse and dense cases alongside ordinary reading and publication. Fail on omitted branches,
quietly shorter pages, cross-statement matches or any stale positive. A simple title query cannot
qualify this path. [Executable controls and results](../../research/knowledge-serving-codex.md#complex-search)

## Decisions after the trials

Launch remains open. Price [delivery](../../research/knowledge-serving-codex.md#providing-the-works)
alone and with discovery.

* Share admission. Stop 8/24. At 1,000/s, 80% of 32 permits allows 25.6 permit-ms per original.
  [18.7 slots](unified-capacity.md) remain hypothetical. Separate
  [listener CPU and client slots](../../research/knowledge-serving-codex.md#what-one-listener-can-do).
* Keep both F2 decisions. Close eligible openings in the Post snapshot. Recheck ancestors,
  rights, purchases, private choices and order across replies.
* Keep J2 bounded continuation, live authorization and restart on changed originals.
  Track unready captures, refills and [uncertain prefixes](../../research/knowledge-serving-codex.md#can-the-same-posting-budget-fill-more-ordered-pages)
  by query and page size.
* Prove W1/W2 peer ranges independently. Require faster Realm visits with populated lists
  and corrections before expanding reuse.
* Keep J5/J6 receipt, publisher and guest gates through recovery. Measure backlog over time.
* Reject over-budget one-TiB layouts. Keep [acceptance gates](../../goals/performance.md#acceptance).

## Decision sequence

Use this sequence when a candidate meets the [reopening criteria](#can-one-machine-sustain-the-product).

Price [cold reads and clustered changes](../../research/knowledge-serving-codex.md#which-work-survives-a-change)
at each owner before sharing results. Vary placement separately.

1. Freeze persona, revisions, workload, refusals, launch gates and [denominators](journey-status.md).
2. Test Search and Next across unrelated births, new winners, repair, withdrawal, expiry,
   restart and cleanup. Test signed discussions across ancestor denial and purchase failure.
3. Compare the eligible contribution and fallback with the existing service on the same host in
   both orders. Include first use, complete mixed demand and recovery at the funded limits.
   Count issuance, completion, milestones, refusal classes, maintenance, publication age and drain.
4. Keep, revise or stop. Reject disclosure, durability and replay defects. Stop if eliminating the
   target cost still misses budget. Record local benefits separately. Require plausible joint costs
   and independent correctness evidence for capacity.
