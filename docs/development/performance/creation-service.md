# Which work keeps a new original waiting?

One durable creation produces one new authorized identity. It does not buy one
turn per reader. Charge [all first-public operations](../../goals/performance.md#workloads-and-scoring),
the private copies they actually use, and both physical Search results. A
miss includes a refusal to start. An exhausted window, an unavailable exact
result or a late commit cannot substitute for a successful visit.

See [which offers passed](#which-offers-passed) for the host comparison and
the cost of the work still repeated after an overloaded queue recovers.

## Which constraint survived integration?

The [command and listener comparison](#does-the-faster-predicate-give-the-writer-enough-time)
separates client occupancy, PostgreSQL execution, time runnable and the
work added by a new original under the same read arrival rate.

At `8851ca1128e5f`, run the ordinary service on A without the price
observers. Retain S placement, four writers, 16 HTTP sessions, 18 worker
sessions, durable PostgreSQL with 256 MiB of shared buffers and both
physical indexes. The issuer checks the returned keyword and quantity as
well as the identity and label. Warm with 105 signed originals/s. Then
offer 1,050 operations/s twice to the same growing catalogue. Each
[window](models/window_service.csv) lasts 60 s.

| Window | Timely Detail / Search / Create per s | 503 / late | Timely Create / commits | Both by 15 s | Last upper bound, s | Fixed mix/s |
| --- | --- | --- | --- | --- | --- | --- |
| Create | — / — / 91.85 | 786 / 3 | 5,511 / 5,514 | 5,514 | 2.926 | — |
| Mixed 1 | 771.67 / 146.67 / 78.30 | 3,174 / 28 | 4,698 / 4,712 | 4,712 | 2.109 | 783.00 |
| Mixed 2 | 783.08 / 151.68 / 86.57 | 1,690 / 30 | 5,194 / 5,207 | 5,207 | 2.167 | 865.67 |

All windows drained with zero wrong answers or dropped arrivals. There
were four more physical originals than 201 replies in each mixed window.
The replayable commit still counts towards publication and resource use.
The second window served 1,021.33 timely operations/s in total. At the
required proportions, every ten operations need one Create, so at most
865.67/s fit. The first window also missed 200 complete ranked visits.
Neither qualifies. The difference between these two windows under one
build cannot establish an improvement over another build.

At a fully occupied four-writer limit the required reductions in permit
time per timely reply would be 21.70% and 13.43%. These are sensitivities.
The ordinary run does not measure the occupied fraction. The two windows
averaged [8.84 and 8.67 cores](models/creation_frontier.csv) during the
offer. Pricing just the extra births at the warmup average through drain
(75.75 CPU ms) projects 10.49 and 9.69 cores. This ignores the missing
reads, changes in contention and any extra delivery work. An average
below eleven does not establish spare CPU when a writer needs service.
Keep both orders of the [separate read controls](#what-must-change-together-for-creation-to-reach-the-floor)
as stress cases. A new writer must reduce occupied time **and** pay for
the work through delivery. Extending the publication deadline cannot
recover any of the missing acknowledgements here.

Rebuild both ledgers from the three returned directories with
`python3 -B models/window_service.py retainedGateA=DIR` and
`python3 -B models/creation_frontier.py retainedGateA=DIR`.

### Would more waiting space be sufficient?

At each cut count started visits A and successful final steps F. Count a
ranked visit once, from First to the linked Detail. Counting a successful
First or Next as a departure would make a busy issuer look idle. With V
issuer seats, keeping the same starts and losing no one needs at least
`max(0, A − F − V)` **additional successful finishes by the cut**. This
is an optimistic requirement. It ignores time before the first and after
the last measured step. A 503 frees a seat in the observation. It cannot
do so in the comparison. Changing admission can change service prices.
The bound says how much they must change even with free server waiting.

| Window | Starts / finishes at 2 s | Additional needed at 2 / 10 / 60 s | 503 starting before / from 2 s | Create 503 overall |
| --- | --- | --- | --- | --- |
| retainedGateA mixed 1 | 2,100 / 1,202 | 498 / 1,017 / 2,802 | 823 / 2,351 | 1,592 |
| retainedGateA mixed 2 | 2,100 / 1,887 | 0 / 153 / 1,320 | 185 / 1,505 | 1,097 |
| twinBasisB mixed 1 | 2,099 / 1,436 | 263 / 337 / 575 | 597 / 360 | 65 |
| twinBasisB mixed 2 | 2,099 / 2,019 | 0 / 0 / 0 | 60 / 275 | 119 |

Use the start of the failing step for its 503 bucket. The [step ledger](models/visit_balance.csv)
uses 400 seats. A start just beyond the window does not enter the 60 s
balance. The second B offer has room in this test and still loses 335
visits. The [issuer](../../../scripts/performance/mixed-api.js) requires
all visits valid. Keep that check alongside throughput and publication.

In twinBasisB at `5665a62b79e56` with an experimental split, two independent
command executors shared the same four writer sessions and permits, using
two each. Entry and ranked reads retained eight and four sessions. Keep
the 32 Normal permits and 32 total waiters. Health and bearer each used
five places. B returned 779.12 / 150.77 / 103.85 and 784.82 / 156.33 /
102.93 timely operations/s. All 6,239 and 6,185 physical originals reached
both indexes by 2.154 and 3.144 s respectively. Both offers failed. The host
and topology changed from retainedGateA so this cannot establish a gain.

### How much would a perfect opening buy?

Measure new originals independently in the first five seconds and
the remaining 55. Start each interval with no debt and credit **every**
valid reply in it, including replies to earlier starts. At every 100 ms
cut t, accumulate starts A and valid replies F from the beginning of the
interval. For a hypothetical end-to-end limit of 64 outstanding creates
and a two-second deadline, the greatest positive values of
`A(t) − F(t) − 64` and `A(t − 2 s) − F(t)` give necessary extra
completions independently. A late start within a bucket gets the entire
bucket. Never add the two deficits. The issuer includes the network.
Each entry caps its transfers at 32 and the work deadline starts at the
service. Neither bound measures occupancy or expiration at the server.
Use [the visit ledger](models/visit_balance.csv) alongside the actual
refusals and [physical results](models/window_service.csv).

| Offer | First five seconds, issued / answered / refused | Next 55 seconds, issued / answered / refused | Extra answers needed in second interval, 64 outstanding / two seconds |
| --- | ---: | ---: | ---: |
| retainedGateA mixed 1 | 525 / 341 / 174 | 5,775 / 4,357 / 1,418 | 1,354 / 1,208 |
| retainedGateA mixed 2 | 525 / 360 / 156 | 5,775 / 4,834 / 941 | 878 / 732 |
| twoOwnersA mixed 1 | 525 / 324 / 191 | 5,775 / 3,615 / 2,159 | 2,096 / 1,950 |
| twoOwnersA mixed 2 | 525 / 332 / 183 | 5,775 / 4,633 / 1,143 | 1,078 / 932 |
| twinCrossB writes | 525 / 301 / 217 | 5,775 / 5,780 / 0 | 0 / 0 |
| pullChargeB mixed 1 | 525 / 493 / 0 | 5,775 / 5,803 / 0 | 0 / 0 |
| pullChargeB mixed 4 | 525 / 432 / 42 | 5,775 / 5,154 / 618 | 558 / 412 |

Refusals use the failed request's start time. A late successful reply
counts where it finishes. The last issued bucket can fall beyond the
offer. The published thresholds still use timely replies and count lost
arrivals.

At `8e46630818351` the five-listener split on A delivered 65.65 and
82.75 timely creations/s, 119.35 and 147.60 complete ranked visits/s.
All 8,932 mixed originals reached both destinations within 2.240 s.
There were 7,534 and 2,508 failures. In twinCrossB rebuild the listeners
before each offer, keeping the first reference and growing population.
Use four, five, five and four listeners in successive mixed arms.
At 91, 112, 100 and 289 missed starts discard this crossover as
qualification. Both placements lost throughput later in the series.
A second executor by itself has no demonstrated benefit on A.

In pullChargeB keep four listeners alive throughout. Alternate between
pulling up to five transfers before credentials on the writer and opening
every arrival immediately. In the four mixed arms use pull, immediate,
immediate, pull. The writer refused 0, 40, 162 and 0 creates respectively.
The issuer recorded 0, 40, 162 and **660** failed creates. The last
writer averaged 41.41 occupied place-ms per new original from native
admission to release, including retries. At that price four fully
occupied places buy at most 96.6/s. A full transfer queue moves the loss
outward. The first mixed arm had 6,300 valid create replies, 6,296 on
time, yet lost 496 Detail and 157 ranked visits. Price borrowed service
against the cost to these same readers. Six occupied places at 105/s
allow 57.14 ms per reply, provided the machine can pay for the extra
work and both publications.

The mounted pullGateA run at `c2a4dc792d69f` returned 99.67/s during the
write offer and 77.45 / 74.72/s during the two mixed offers. The latter
lost 3,311 / 2,635 visits and missed 0 / 2 starts. Removing the first
five seconds still leaves a deficit of 1,409 / 1,564 answers against a
64-place end-to-end design. Do not count pulling as a capacity win.
Retain the four-listener service with one dedicated command executor
and the original admission and transfer limits. The split and the
queue remain diagnostic comparisons. [Public discovery](search-service.md#does-a-complete-visit-work-under-continuous-creation)
also exercises the independent lexical change on this retained service.

In audienceFillB, let a delayed reader reselect after a public rank is
sealed or the same Detail representation is encoded. Keep the current
checks and wait charges. Compare enabled, disabled, disabled, enabled
after the same opening. Only 33 and 22 delayed rank readers reselected
in the enabled mixed arms. Only 29 and 19 Detail callers used a verified
body after the notice. In the first arm the issuer needed 199 additional
successful completions at two seconds. No rank reader reselected by
then and only twelve Detail readers verified a delayed body. The next
two arms had 114 and 282 primary Detail refusals in 27 and 42 distinct
100 ms bins. They shared zero and one bins respectively with refused
Firsts. Keep the serving code unchanged.

### Can fewer simultaneous deliveries free foreground service?

In grantPriceA keep the same four listeners as retainedGateA, 18 worker
sessions and two pools. Change only the number of active shared relay
grants from 7 + 9 to 4 + 5 and back. Preserve transport seats and normal
scans. Count every attempt to acquire a shared grant, including denied
attempts. Time the size of the waiting set from the opening marker through
the closing marker around each offer and drain. Divide both by all births.

| Mixed order | Active ceilings | Births | Grant attempts | Waiting member ms per birth | Writer backend CPU / runnable ms per birth | Timely creates/s |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 1 | 7 + 9 | 4,971 | 69,632 | 1.08 | 18.66 / 10.99 | 82.55 |
| 2 | 4 + 5 | 4,501 | 109,027 | 11.16 | 19.92 / 12.75 | 74.72 |
| 3 | 4 + 5 | 4,956 | 121,207 | 10.88 | 18.92 / 10.96 | 82.35 |
| 4 | 7 + 9 | 5,026 | 71,148 | 1.22 | 18.65 / 10.24 | 83.55 |

At one missed start in arm 3 and 503s throughout, none qualifies. Every
physical original reached both destinations by 15 s. The smaller limit
increased attempts per birth from 14.01–14.16 to 24.22–24.46. The
[scheduler](../../../services/kernel/src/events/relays.ts) yields at a
batch boundary under contention. A repeated request for the same waiting
scheduler is also an attempt. These counts do not identify extra SQL
or extra completed deliveries. Neither order improved writer runnable
wait. Keep the original ceiling.

Rebuild the [visit ledger](models/visit_balance.py) with one
`label=returned-directory` argument per series. Use
`python3 -B models/creation_schedule.py --diagnose grantPriceA=DIR`
for writer prices. Sum `requests` and `waiting` over the two shared
slot observations in each returned `writer-width.json`.

### What happens when a reader grants its spare session to creation?

At `c2a4dc792d69f`, keep the two entry listeners, ranked executor and
four-session writer on the same 16 HTTP sessions. Offer a loan when the
command transfers are full. Each entry can take one command before it
opens a credential. It needs two idle clients, a spare Normal permit, no
waiting work and no active bearer. Keep the same writer, authorization,
deadline, commit and retry rules. On A and C enable loans on the second
and third mixed offers. Reverse the order on B. Enable loans for every
105/s creation warmup. Each offer lasts 60 s. These trials used disposable
listeners with in-process measurements, including failed work.

For each lane integrate active writer permits from the first marker through
drain. Divide the sum across **all** lanes by the number of releases marked
fresh. A local entry reply, a fresh release, a timely acknowledgement and
a physical birth are separate observations. Sample total CPU pressure
(`some`) between the observations nearest the scheduled start and end.

| A mixed arm | Entry 201s | Fresh releases | Aborted retries | Held ms per fresh release | CPU pressure | Timely creates/s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 0 | 4,601 | 733 | 50.77 | 43.6% | 75.60 |
| 2 | 948 | 4,535 | 983 | 68.30 | 51.7% | 74.50 |
| 3 | 1,011 | 4,673 | 937 | 66.30 | 51.2% | 76.78 |
| 4 | 0 | 4,083 | 567 | 58.40 | 45.9% | 66.92 |

Even with all six permits continuously available, the inside arms need
at most 60 ms per fresh release for 100/s before late replies. Both
exceed it. The extra executions coincided with higher prices and more
retries per fresh release. In the A warmup, 2,782 of 2,844 fresh releases
ran on the two entry listeners, with only 62 on the ordinary writer.
Acceptance into a spare lane can coexist with starvation elsewhere.
On B the two outside arms gained 1.88 and 4.00 timely creations/s over
their respective adjacent controls, with 34.03 and 48.01 ms of held time.
Both still lost public visibility. On C, only 2,002 of 3,855 births reached
both physical indexes by 15 s in the first mixed loan arm. The second
delivered 35.42 timely creations/s. Do not adopt the loan.

Use [loan_service.py](models/loan_service.py) with
`loanPriceA=10110=DIR loanPriceB=11001=DIR elasticC=10110=DIR` to reproduce
the [full ledger](models/loan_service.csv). Each bit specifies the planned
policy from warmup through the final offer. Reconcile with the
[public searches](search-service.md) and [every visit](models/window_service.csv).

## Separating two constraints

After [narrowing the receipt read](knowledge-change.md#keep-the-physical-address-inside-one-original),
try two schedules on the real publishers. Keep 18 sessions, 16 active grants
and 62 admitted Search homes. Price each serving thread independently.
P gives Discovery and Subject thirteen active grants in the main worker.
Links and Page share three in the second. S places Subject with Links and
Page, allocating seven grants to the main thread and nine to the second.
Both give Subject fourteen ordinary and twenty-two additional visibility homes,
Discovery fifteen and eleven. The main worker owns catalogue, generation
control and other jobs. Each projection retains its own guard, attempt,
recovery, verification, receipt and checkpoint. Keep the parent's control
requests live through an acknowledged child drain.

Use e42a082fd6a62 with the receipt version changes recorded in 86d1968930f18.
Both trials use disposable placement and observation code. Keep four HTTP
listeners, sixteen HTTP sessions including four writers, shared policy, 240
writers, 400 issuing users, one primary shard per index, 256 MiB shared buffers
and durable PostgreSQL. Offer 105 writes/s followed by four 1,050/s mixed
offers on the same growing database, sixty seconds each. The two hosts
cannot establish a placement effect against each other.

| Series | Detail / Search / Create per second | Failed / late | Both by 15 s / created | Last upper bound, s | Useful fixed mix/s |
| --- | ---: | ---: | ---: | ---: | ---: |
| slotSplitA S1 | 756.82 / 143.15 / 70.05 | 4,770 / 29 | 4,218 / 4,218 | 3.100 | 700.50 |
| S2 | 773.50 / 145.08 / 75.17 | 3,338 / 37 | 4,525 / 4,525 | 5.099 | 751.67 |
| S3 | 779.02 / 148.48 / 73.78 | 2,838 / 85 | 4,443 / 4,443 | 4.115 | 737.83 |
| S4 | 781.07 / 152.63 / 69.32 | 2,776 / 43 | 4,172 / 4,172 | 4.070 | 693.17 |
| slotShiftB P1 | 775.93 / 149.20 / 96.10 | 1,707 / 19 | 5,772 / 5,774 | 15.269 | 960.67 |
| P2 | 784.48 / 153.40 / 100.55 | 674 / 20 | 6,042 / 6,044 | 15.062 | 1,005.17 |
| P3 | 785.40 / 155.02 / 96.98 | 724 / 32 | 5,833 / 5,834 | 15.054 | 969.67 |
| P4 | 783.80 / 155.03 / 92.02 | 1,122 / 27 | 5,535 / 5,535 | 13.019 | 920.17 |

Every [offer](models/window_service.csv) drained with zero wrong results and
zero dropped arrivals. The warmups delivered 93.68/s on A and 58.70/s on B.
P2 misses two publication deadlines even though its HTTP rates exceed all
three floors. B cannot qualify A. S3 and S4 exceed 1,000 aggregate HTTP
successes/s while lacking at least a quarter of the required creations.

## Price the foreground first

[Permit timing](models/writer_admission.csv) divides all held time by the
new durable cohort. At four always busy writers, 100/s requires at most
40 ms. Reaching all 105/s would require 38.10 ms before any operating
margin. A clean command has zero contention retries.

| A | Permit ms per birth | Unretried ms | Clean transaction body / commit ms | Cores | CPU / memory pressure, % |
| --- | ---: | ---: | ---: | ---: | ---: |
| Writes only | 35.78 | 28.74 | 19.51 / 2.89 | 6.4 | 17.9 / 0.0 |
| S1 | 56.94 | 53.52 | 34.21 / 5.73 | 9.1 | 49.5 / 0.0 |
| S2 | 52.94 | 49.96 | 31.96 / 6.14 | 8.9 | 46.5 / 0.1 |
| S3 | 53.95 | 50.60 | 32.22 / 6.67 | 8.8 | 45.7 / 0.0 |
| S4 | 56.82 | 53.79 | 33.61 / 7.85 | 8.7 | 44.4 / 0.2 |

Inspect [command phases](models/writer_phases.csv) alongside
[host CPU](models/capacity_service.csv) and [pressure](models/capacity_pressure.csv).
Pressure is the fraction of time at least one job waited for that resource.
It includes other jobs. Giving every writer all such time back would greatly
overstate direct savings. S1 has only three application major faults. At the
unrounded 0.0255% memory pressure, even overlapping that entire offer stall
with all four writers buys at most 0.015 ms per original. In S4 the clean
body and commit alone take 41.47 ms. Removing an authorization exchange
or removing backoff cannot qualify that case in isolation.

Use [session samples](models/session_states.csv) to localize the loss.
The four writing sessions spent an estimated 19.72 ms per birth running
or ready to run inside PostgreSQL in the write-only arm, 28.78 in S1.
Open transactions waiting on the client rose from 4.24 to 8.68. These
intervals partially explain the [same service](models/writer_phases.csv).
Adding them to the measured permit cost would double count. Hold the
arrival rate of creation constant, vary Detail and Search independently
on the same host and compare clean body time, retries, runnable delay
and total core demand. Carry every resulting original through delivery.

## Why the next packet might be late

For each original, [integrate](models/split_workers.py) each active and
parked grant through the final observation. Divide each demand by the
available places. A publisher thread also owes its own CPU time plus
time runnable on that thread. The [joint screen](models/serving_limits.csv)
takes the most restrictive rate at the observed prices, allowing visibility
to spill into ordinary places. Overlapping grants or threads cannot be
summed as serial service time. This is a sensitivity to unchanged work
and waiting, with no guarantee about the next load.

In P1–P4 Subject ordinary service alone consumes 154.78–161.83 ms per
original against fourteen places. That prices 86.51–90.45/s, even with
instant CPU scheduling. The worker has sixteen to seventeen queued or
active Subject visibility and readmission homes per 100/s at the same prices
(164.29–170.35 ms of such work per original). A free visibility place
cannot launch an ordinary attempt. A higher foreground rate here can
accumulate debt every second.

[Worker interval observations](models/publication_windows.csv) identify
a different opportunity from sharing another reader. The Subject owner
spends 50.56–51.52 member ms per birth gathering the next group and
116.67–121.42 in transport including the refresh wait. The latter costs
only 11.19–11.74 ms per birth when timing each physical packet once.
Those values measure the same operations. Discovery's later observation
has its own refresh barrier. A completed Source read has no authority
over a later selection, disclosure or release. A second owner cannot use
a retained value as evidence of current visibility.

Try sending ready, independently committed Subject entries before a
previous visibility wait completes. Keep the first immediate, preserve
early release on a reply, and compare the original 100 ms collection
limit with a deadline 48 ms from the **previous launch**, two allocation
ticks. Keep the alias, home, ID, size, bound of 32 and per-item receipt
tests. Pay for additional packets, readmission, physical refresh and
verification. A lower dwell time that only raises the send wait is
insufficient. Check foreground service and demand on both Search owners.

### Observation contract

Use the [paired prices](models/publication_windows.py) with the
[worker budgets](models/serving_limits.csv). At the two publisher samplers,
record only the completed calls, members, members affected by failures,
sum of elapsed ms, member-weighted elapsed ms and maximum by fixed stage.
Worker intervals contain no payload or member identity. Count an original
by its durable receipt, regardless of the number of sends. Issued physical
groups alone can exclude scalar fallback, and a boundary can cut a group.
Keep the differences. Count dwell from joining through dispatch. End
transport at physical return, then measure the independent check and
settlement. The worker samples are approximate. The joined native clocks
in [window service](models/window_service.csv) own publication acceptance.

```sh
cd docs/development/performance/models
python3 -B split_workers.py --placement slotSplitA="$E/slotSplitA/data"
python3 -B publication_windows.py slotSplitA="$E/slotSplitA/data"
python3 -B writer_admission.py --phases slotSplitA="$E/slotSplitA/data"
python3 -B session_states.py slotSplitA="$E/slotSplitA/data"
```

## When to release the next Subject page

The first member waiting behind an outstanding transport previously armed
a 100 ms timer. A response, duplicate home, repeated document, full page
or alias change could seal the page earlier. This makes the next transport
likely to miss a refresh that the outstanding one will reach. Try two
24 ms allocation intervals from the previous launch instead. An expired
interval introduces no new timer. Preserve the early releases, original
allocation checks, independent item receipts and post-reply verification.

Repeat the [same offer](#separating-two-constraints) with a disposable
clock switch on the two serving isolates. A uses P at `aa5cc0380ae83`
and B uses S at `99796346e2ad7`. Both acknowledge the schedule before
the offer. Warm up with the original timer, then reverse the order of
the two clocks across hosts. Compare schedules **within** each series.
The [transport samples](models/publication_windows.csv) straddle a
one-second observation boundary. They are not the exact set used for
[deadline scoring](models/window_service.csv).

| Arm | Clock | Subject sends × members | Mean dwell / send, ms per member | Detail / Search / Create per second | Failed / late | Both by 15 s / born | Last upper bound, s |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| cadenceSB S1 | launch | 1,180 × 5.10 | 22.15 / 90.39 | 776.88 / 150.40 / 100.03 | 1,339 / 22 | 6,014 / 6,014 | 2.084 |
| S2 | member | 594 × 10.19 | 52.63 / 118.37 | 782.48 / 150.53 / 100.75 | 952 / 22 | 6,057 / 6,057 | 14.033 |
| S3 | member | 567 × 10.25 | 52.72 / 118.20 | 783.28 / 153.10 / 96.67 | 997 / 20 | 5,811 / 5,811 | 13.637 |
| S4 | launch | 1,160 × 4.79 | 23.32 / 83.08 | 785.30 / 155.45 / 92.42 | 975 / 35 | 5,559 / 5,559 | 2.080 |
| cadencePA P1 | member | 541 × 6.18 | 57.01 / 127.64 | 743.65 / 119.58 / 55.50 | 7,822 / 54 | 3,346 / 3,346 | 3.086 |
| P2 | launch | 956 × 3.25 | 22.84 / 97.18 | 762.43 / 137.83 / 51.60 | 5,808 / 80 | 3,110 / 3,110 | 2.116 |
| P3 | launch | 978 × 3.31 | 22.29 / 96.18 | 764.22 / 137.15 / 53.68 | 5,657 / 40 | 3,235 / 3,235 | 2.155 |
| P4 | member | 522 × 6.14 | 55.11 / 124.68 | 767.13 / 136.78 / 53.17 | 5,503 / 72 | 3,206 / 3,206 | 2.176 |

Keep the launch clock to protect publication slack. On B the observed
[ordinary Subject occupancy](models/serving_limits.csv) drops from
151–155 to 93–100 ms per original. Fourteen ordinary homes can support
100/s at 140 ms each. The earlier release approximately doubles requests
and increases total time with a transport outstanding, even while
reducing the time each member spends waiting. This is a deliberate
trade for earlier independent verification. Neither machine showed
a consistent increase in creation rate. On A the main worker needed
14.92–16.25 ms per original running or waiting to run through drain.
A single thread cannot sustain 100/s at that price. P4 also confirms
that a short deadline tail can occur with the previous timer at low input.

Every offer drained with no dropped arrivals or wrong results. Both
managed checks failed. Unretried foreground work on A alone cost
66.6–72.0 ms at four permits. Even a free publisher at unchanged
[foreground prices](models/writer_admission.csv) would be insufficient.

## When disjoint originals interfere

Different homes have independent writer gates. They can still read ranges
that another writer inserts into. In [PostgreSQL serializable isolation](https://www.postgresql.org/docs/19/transaction-iso.html),
a sequential scan takes a predicate lock on the relation. It can cost less
than a keyed lookup on a small table. A planner costing one transaction
does not include the work to retry another one.

Use [writer observations](models/creation_predicates.csv). For each
snapshot with multiple active writers, count one overlap if two writers
held relation predicates on the same heap **and** that heap saw at least
one insert, update or delete between the pre-offer and drained counters.
Use every owner for the second test. One sample can cover several tables,
many pairs or a writer from a previous sample. Exclude read-only tables
and index pages. An overlap identifies exposure. Only a controlled change
in the read scope can test causation.

| Write-only start | Shared samples / multi-writer | Contentions / births | Both in 15 s | Timely receipts/s |
| --- | ---: | ---: | ---: | ---: |
| cadencePA | 121 / 165 | 1,757 / 1,860 | 1,860 | 30.87 |
| slotSplitA | 16 / 355 | 1,206 / 5,624 | 5,624 | 93.68 |
| cadenceSB | 86 / 192 | 2,283 / 2,741 | 2,741 | 45.57 |
| loadAxesC | 103 / 167 | 1,910 / 2,201 | 2,201 | 36.58 |
| axesReverseC | 0 / 400 | 1,334 / 4,319 | 2,143 | 71.87 |

The first three are observations under the preceding schedules at
105/s. On C run two fresh databases at 100/s, same 60 s, S placement
with four writers, 16 HTTP sessions and statement counters. For the
reverse run move to the launch clock and discourage sequential scans
during the writer transaction at confirmed lock transfer. Keep the
first probe, isolation, authorization, keys, constraints, durability and
receipt unchanged. Both trials fail. Removing observed heap overlap
coincides with nearly doubling timely receipts while **58 fewer**
originals have evidence in both indexes by 15 s. The last confirmation
bound rises from 2.039 to 30.627 s. The clocks, data, readiness and
host load differ. Neither a causal throughput ratio nor a fix for the
steady workload follows from this pair.

### Change one source proof

On B at `5e845c9424645`, use the
[overlap fixture](../../../services/kernel/test/performance/creation-model.test.ts)
with 3,500 existing Books and 96 two-writer rounds, homes separated
by at least 1,536. In an isolated database vary only the plan for
`semantic.erasure_source_commit` inside
`semantic.close_seeded_book_canonical_name`. Preserve the actual key,
original transaction ID, position, role, ownership, action and sealed
state. Run 12 pairs each in the order below and its reverse, then restore
the original function and compare the definition. The SQL variants are
diagnostic only.

| Variant | Simultaneous relation predicates | Pairs retried |
| --- | ---: | ---: |
| Natural lookup | 0 / 24 | 0 / 24 |
| Same key with function-local index preference | 0 / 24 | 0 / 24 |
| Compare the same key through an expression, allow early termination | 24 / 24 | 3 / 24 |
| Count all witnesses before matching the key | 24 / 24 | 24 / 24 |

All 192 requests settled. No failure stack named the closing function.
The conflict can be detected later. In particular the string `identity`
in nested SQL is insufficient to identify the cause. The full lookup
establishes a mechanism. The partial lookup shows why counting relation
predicates alone would have overpredicted retries. There is no evidence
of an improvement over a healthy keyed plan on this populated fixture.

The [writer gate](../../../services/kernel/src/command/gate.ts) requests
the preference only for a body with a registered direct opening. Leave
general writes and receipt-only probes alone. Test the pipelined and
waiting transfers, restoration at commit and rollback and the next use
of the same session. Cached plans, page conflicts and unrelated retries
remain possible. Reproduce the overlap counts with the existing sampled
session traces and table deltas.

```sh
python3 -B models/session_states.py --written cadencePA="$E/cadencePA/data" \
  slotSplitA="$E/slotSplitA/data" cadenceSB="$E/cadenceSB/data" \
  loadAxesC="$E/loadAxesC/data" axesReverseC="$E/axesReverseC/data"
```

### Hold arrivals fixed and reverse the read load

On C, after the cold starts above, keep 100 new writers/s on the same
growing database in each run. Vary Detail and complete Search separately.
Use 60 s arms, 240 accounts, four listeners and the same two live publishers.
`loadAxesC` uses `aa5cc0380ae83` and `axesReverseC` uses `e8da6cea8d9b2`
with the respective temporary observations and interventions above.
Each nonstandard mixture has a separate diagnostic profile. A counter
rebased on successful HTTP responses would miss work on rejected requests.

| Run and arm | Offered Detail / Search | Create/s | Writer running or runnable / commit WAL wait, ms per birth | Both by 15 s / born |
| --- | ---: | ---: | ---: | ---: |
| Forward 1 | 750 / 50 | 73.82 | 18.1 / 18.0 | 1,185 / 4,442 |
| Forward 2 | 750 / 150 | 68.07 | 18.2 / 24.1 | 506 / 4,099 |
| Forward 3 | 50 / 50 | 64.58 | 17.1 / 26.8 | 536 / 3,881 |
| Forward 4 | 50 / 150 | 52.33 | 17.8 / 32.8 | 542 / 3,150 |
| Reverse 1 | 50 / 150 | 73.62 | 17.5 / 22.1 | 733 / 4,427 |
| Reverse 2 | 50 / 50 | 62.53 | 16.8 / 26.5 | 695 / 3,768 |
| Reverse 3 | 750 / 150 | 49.68 | 19.7 / 32.1 | 699 / 2,998 |
| Reverse 4 | 750 / 50 | 52.08 | 18.2 / 29.9 | 476 / 3,146 |

Use the sampled session integral for all four writers divided by all
durable births. Both last arms have about 52 timely creations/s with
opposite read loads. The same read mix gives very different results
early and late. In Reverse 3, non-commit I/O also costs 8.9 ms per birth.
The arrival order, write population and host state prevent attributing
a unique marginal cost to either read class here. Compare with A's
1.9–3.2 ms of sampled WAL wait in cadencePA before transferring this result.

In Forward 3, the writer counter classified 3,879 successful new commands
for 3,881 durable births. In the four reverse arms the respective gaps
were 2, 3, 4 and 3. Separate aggregate observations of unconfirmed commit
outcomes matched the four gaps. This does not identify an individual
receipt. In [the table](models/creation_predicates.csv) blank means no
positive counter was reported. Preserve the issuer's actual results,
exclude mismatched cohorts from permit prices and never treat an
unconfirmed commit as permission to issue a new original.

## How much of the first command must disappear?

Use the same 105/s creation offer and four 1,050/s mixed offers on A.
In txColdA, reserve six writer permits instead of four. Keep the total
sixteen HTTP sessions and 32 active grants by taking one session and one
grant from each Detail listener. Use the S placement above. On
`5e845c9424645` include the narrowed Subject birth lookup, placement,
stage clocks and predicate observation. After the local home gate,
before opening a database connection or obtaining authoritative time,
admit up to five or six concurrent attempts. Retain the original deadline,
signal, full transaction, commit and recovery. A queued attempt owns no
database session or proof. Keep its waiting time in the outer bill.

| txColdA | Inner limit | Detail / Search / Create per second | Failed / late | Both by 15 s / created | Paid / clean ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Create only | 5 | — / — / 94.30 | 637 / 5 | 5,663 / 5,663 | 50.41 / 40.22 |
| S1 | 6 | 742.92 / 130.57 / 68.87 | 6,410 / 49 | 4,149 / 4,149 | 86.74 / 76.10 |
| S2 | 5 | 768.60 / 145.17 / 76.72 | 3,530 / 41 | 4,618 / 4,618 | 77.31 / 69.17 |
| S3 | 5 | 773.57 / 149.10 / 73.55 | 3,191 / 36 | 4,428 / 4,428 | 80.88 / 72.51 |
| S4 | 6 | 773.20 / 149.00 / 74.60 | 3,133 / 59 | 4,496 / 4,496 | 78.98 / 68.80 |

The [narrowed lookup](models/creation_predicates.csv) removed the observed
cold full-heap overlap in all 377 simultaneous samples. There were still
1,511 conflict retries. The two five-attempt mixed intervals charged
5.84 and 6.42 ms of inner waiting per original. The six-attempt intervals
had no such queue. The [clean commands](models/writer_phases.csv) spent
47.50, 39.40, 40.70 and 42.50 ms respectively in their transaction
bodies alone. Every settled pair was observed within 3.154 s. Neither
schedule buys 100 original commits per second. Keep the ordinary width.
The older four-seat series has a different release and observation cost.
Use it for an independent budget, without attributing the entire difference
between the series to one parameter.

Run `python3 -B creation_budget.py slotSplitA txColdA` in
[models](models/creation_budget.py). Sum permit time over **all** attempts.
Let N be physical originals, M be on-time successes, H be total paid
milliseconds, B the sum of unretried transaction bodies, and C the number
of writer permits. Holding the on-time share and all other costs fixed,
100/s allows `10 × C × M / N` ms per original. If only unretried bodies
change, their maximum retained fraction is `1 − (H − 10 × C × M) / B`.
Weight by actual counts. The [waiting estimate](models/session_states.csv)
separately gives back all sampled idle-in-transaction time including
unsuccessful attempts. Those intervals overlap the measured bodies.

| Four mixed windows pooled | Timely / physical | Paid / allowed ms | Clean body ms per physical | Maximum retained | Rate after removing every sampled client wait |
| --- | ---: | ---: | ---: | ---: | ---: |
| Four seats | 17,299 / 17,358 | 55.10 / 39.86 | 30.81 | 50.55% | 84.39/s |
| Six seats | 17,624 / 17,691 | 80.84 / 59.77 | 36.98 | 43.03% | 86.42/s |

Even a 100-fold reduction of the clean body alone gives a conditional
[writer limit](models/creation_budget.csv) of 162.08/s at four seats,
before CPU, other services or publication constrain delivery. A tenfold
product gain needs work to disappear across several owners. Separate
the cost of the representation from the cost of submitting it. Require
every proposed first-state shortcut to pay for independent reverse lookup,
change, erasure and later publication.

## First revision versus one more submission

On C, start from `d3c73cbbe24d8`. Use identical isolated copies of
3,500 existing Books, 32 warmups and two opposite-order blocks of 128
signed originals per shape. Include one label and two statements, then
add a second language. Test one and four active writers separately.
Commit the signed requests with native checks first. Replay the database
calls with known operands in a fresh clone. For the alternative, keep
one original with its first revision, addressable facts, separate private
copies and real outbound link tables. Retain independent role addresses.
Run this representation with separate allocation and install calls, then
with one combined call in the same transaction.

[These observations](models/first_state.csv) are a design experiment.
Only the signed arm executes the whole application command. The two
alternative arms substitute the original allocator after the authorized
miss. Their direct transitions and precomputed operands cannot authorize
production disclosure, edit, delivery or cleanup. The database controls
measure the opportunity before full implementation. Neither external
publication nor simultaneous reading is priced in these clones.

| Four writers | Clean database body, native / split / combined ms | CPU per original, native / split / combined ms | Combined share with signed work | Remaining four-seat gap, ms |
| --- | ---: | ---: | ---: | ---: |
| One language | 10.93 / 4.97 / 4.64 | 17.70 / 8.59 / 8.96 | 56.36% | 1.79 |
| Two languages | 15.51 / 4.17 / 3.88 | 22.43 / 7.74 / 6.89 | 38.25% | −3.79 |

Run `python3 -B models/first_state.py`. Keep the positive difference
between the signed and native clean gate-through-body times in both arms.
Charge each arm for preparing its own inputs. Apply the resulting fraction
to only the eligible body of the [earlier budget](models/creation_budget.csv).
A negative gap gives conditional headroom in that budget. Keep the
different workloads, command revisions and machines explicit.

Changing the stored first revision saved 5.96 ms of one-language clean
body. Removing another submission saved 0.33 ms. The combined variant
actually took **8.84 ms per completion** versus **7.11** with two calls.
Of 110 additional transaction attempts in the combined variant, 104
failed at commit. One command needed 17 attempts. The retry and waiting
costs survive a faster clean body. A test that times only winning
transactions would prefer the wrong schedule here.

Charge the difference in the first observation as well. Then charge the
entire expansion, one extra physical edit and one copy change on top of
an unchanged signed edit. At four writers the combined variant would
retain 6.33 and 7.91 ms of CPU savings respectively. These later steps
were measured at width one. Full native reverse lookup, erasure and
recovery must still work before adopting any part of the representation.

## A bounded proof of empty Review partitions

Compare `launchA` at `a390e16cec2e9` with `emptyA` at `e6712fd7a45de`.
Keep placement S with 16 HTTP and 18 worker sessions and four writers.
Run one 60 s creation-only offer at 105/s, followed by four mixed offers
at 1,050/s. Use the same durable database configuration and no statement
instrumentation. The latter build also aggregates step overlap after the
offer. Both builds require complete Review coverage before publication.

| Build | Creation-only / mixed creation per second | Mixed failures / late | Mixed both by 15 s / births | Longest upper bound | Mixed CPU cores |
| --- | ---: | ---: | ---: | ---: | ---: |
| launchA | 91.90 / 66.74 | 16,247 / 155 | 16,079 / 16,079 | 2.192 s | 8.78–9.09 |
| emptyA | 97.92 / 79.69 | 10,520 / 125 | 19,180 / 19,180 | 2.176 s | 8.64–8.81 |

The [positions per original](models/origin_work.csv) stay near 1.07
and [all settled windows](models/window_service.csv) drain. At 97.92/s
the entire write-only path through settlement costs 66.22 CPU ms per
birth, including 36.31 in PostgreSQL and 18.79 in the application.
The [costs](models/capacity_service.csv) include unsuccessfully offered
work. A single ordered pair under different host pressure cannot identify
the marginal saving. Keep the questions separate. Finishing physical
delivery earlier and lowering service per new original can have different
effects on the number of admitted commands.

## Where does another language change the cost?

Use the [real signed commands](models/signed_birth.csv) on C. Create
3,500 unrelated originals and warm 32. Issue one, two, four and five
labels on otherwise identical Books with two statements. Use 128 new
homes per shape at one and four active writers, then reverse the order.
There are 2,048 priced originals and 2,048 same-key replays per build.
Exercise 128 locator deliveries per label count, a separate 128 first
edits per count and all applicable expansions on another sample.
Withdraw the authority of a warm writer and require a 403 on its replay.
No replay can stand in for an original. Count retry work, including one
external 503 on a two-label baseline request subsequently completed
using its original key.

At `d3c73cbbe24d8` a second language adds one Fact and one Source and
takes an eligible direct original from 23 to 27 roles. It crosses the
twelve-image limit. Every role now acquires individual live and frozen
state. At `575386298e85b` retain the next two to six images in a
separately bounded continuation on the same original. At
`5f8a39940b5ae` add initial Source members and an ordered first Page.
Read every independent actor and operator address back, confirm the
locator event at its original position and, where needed, process its
continuation. The separate expansion command materializes all retained
roles. It does not perform full account cleanup.

| Languages | CPU ms per birth, prior / continued / inline | Continued saving through locator | Also charge full expansion | Instead charge first edit |
| --- | ---: | ---: | ---: | ---: |
| 1 | 24.35 / 21.56 / 23.11 | 2.85 | 3.02 | −1.42 |
| 2 | 29.47 / 22.48 / 23.81 | 26.69 | 18.08 | 16.44 |
| 4 | 32.61 / 22.69 / 22.46 | 33.86 | 21.62 | 34.67 |
| 5 | 30.69 / 28.55 / 31.17 | 4.74 | 4.74 | 5.83 |

Use `python3 -B models/signed_birth.py`. The table uses four writers
for creation and a single writer for later work. Savings compare prior
with continued. Locator delivery is one receiver only. The one- and
five-language commands keep their old physical role shapes across
the continuation change. Both also got faster, so the between-run
difference includes host and attempt mix. At two and four languages,
512 of 512 originals per shape switched to the continued capture.
Five languages require seven members, outside its bound.

### Why fewer rows failed to predict a faster signed command

At one language the inline build avoided three Source member rows
and six Page component and change rows. It still required each native
Fact, all authority checks and the same evidence. On the next measured
build, [ownerC](models/birth_work.csv) at `cbd4a22aec56d`, count one
set of top-level SQL statements per submission, nested statements on
their own clock and procedural self time separately. Validate the
statistics snapshot on the same database at each block boundary.
Eviction, a reset or a lost interval disqualifies a comparison.

One clean writer issued 25 client submissions for 31 top-level
statements, 181 procedural calls and 308 index scans per original.
The 8.98 ms of execution already includes 7.44 ms of procedural self
time. PostgreSQL used 12.24 CPU ms and the application used 5.59.
The largest [statement family](models/birth_owners.csv) was Fact
installation at 2.58 ms, followed by close at 1.19 and opening at
1.10. The 0.31 ms of top-level planning does not measure planning
inside these procedures. Two nested plans in Source sealing and guarding
cost about 0.64 and 0.16 ms respectively. Even the scalar five-language
fallback passes through the changed seal. Compare plans under identical
ownership and distinguish the cost of proving first membership from
the cost of absorbing later changes.

### Does a faster membership proof need a new resolver?

Use one installation of `cbd4a22aec56d` on C. Run the signed fixture
above twice in opposite arm and block orders. In each arm warm 32 fresh
homes, then run eight blocks of 48 originals each. Cross one and four
writers with one, two, four and five labels. Reverse the order on the
second pass, repeat the actor sequence and allocate fresh identities.
This controls a linear trend on one growing database. It does not hold
the exact database state or the pressure at commit constant.

Change two things independently. First, ask PostgreSQL to reuse a
generic plan only within `seal_record_source_set` and
`guard_record_source_set`. Second, for a bounded first Source only,
try matching the at most six typed members directly to the first
Facts. Stop at a seventh Fact, verify both cardinalities, prove the
original transaction and preserve the digest, ordering, owner lock
and deferred checks. Route ineligible sets to the ordinary proof.
The direct arm is a cost experiment. The generic arm keeps the existing
resolver for every shape.

[Block observations](models/source_planning.csv) charge attempts to the
48 completed originals. The two nested SQL times overlap procedure self
time. The clean gate and commit clocks include only unretried results.
For the compact rows below, average the six equal blocks per width
and arm with one, two and four labels. Sum retries. The last column
divides elapsed offer time by completions, including overlap.

| Proof | One writer, seal and guard self ms | Nested planning / execution ms | Four writers, retries | Four writers, CPU ms | Four writers, elapsed ms per original |
| --- | ---: | ---: | ---: | ---: | ---: |
| Ordinary | 1.287 | 0.818 / 0.128 | 37 | 20.514 | 9.155 |
| Generic | 0.384 | 0 / 0.121 | 61 | 20.663 | 8.451 |
| Direct | 0.504 | 0.162 / 0.085 | 39 | 22.491 | 11.359 |
| Both | 0.337 | 0 / 0.085 | 52 | 20.951 | 14.349 |

With one writer there were no retries. Reusing the original plans
saved 0.901 and 0.905 self ms in the two orders. The five-label scalar
control had only one of these two SQL calls but still paid 0.670 ms
for planning in the ordinary arm. After plan reuse, the direct proof
saved just 0.047 ms on average for compact originals. Keep the
[function-local setting](https://github.com/rezics/rezics-next/blob/fc6566211716783e69129908805c1fd44daef02b/services/kernel/db/semantic/migrations/20261215131716_reuse_source_membership_plans.sql).
Charge scalar sets at their own cardinalities in the native suite.
The lower four-writer elapsed price includes different commit waits
and retries. It cannot establish lower aggregate CPU at saturation.

The 3,072 signed originals and 3,072 replays all completed. Repeat
holder delivery and the first edit on separate samples of 768 each.
Exercise 576 role expansions. One revoked replay per arm must fail
authorization. The 256 warmups remain outside the measured blocks.
These claims cover the native command and those transitions. The
mixed service still owes both physical publications.

## Which failure belongs to the creator?

On A at `cbd4a22aec56d`, before changing the two plans, repeat the
`emptyA` schedule with refusal reasons captured at the sending and
receiving limits. Keep the first four seconds in the score. Across
all four [mixed offers](models/window_service.csv), `joint2A`
delivered 776.33 Detail, 148.26 Search and 76.01 timely Create per
second. There were 11,745 failed and 111 late arrivals. All 18,299
durable births reached both physical results within 2.158 seconds.
There were no wrong results or dropped arrivals. The independent
105/s opening delivered 95.65/s. This identifies a foreground
shortfall even when the publication deadline holds. A shared
machine can still charge the foreground for the delivery work.

## How much of a mixed offer belongs to the first revision?

For `pricedEdgeA` at `9d1a41dbe2748`, keep the four writers,
16 HTTP sessions, four listeners, 18 worker sessions, two physical
targets and ordinary S placement. Include refusal, opening and statement
observation. Offer each [profile](models/window_service.csv) for 60 s in
the order shown. This diagnostic has extra CPU cost. Compare its own
profiles. Use a separate uninstrumented run for capacity.

| Offer per second | Timely Detail / Search / Create per second | Failed / late | Both visible by 15 s / born |
| --- | ---: | ---: | ---: |
| 105 Create | — / — / 80.45 | 1,465 / 8 | 4,835 / 4,835 |
| 750 Detail | 744.57 / — / — | 325 / 1 | — |
| 150 Search | — / 148.23 / — | 98 / 8 | — |
| 900 reads | 748.68 / 148.65 / — | 145 / 15 | — |
| 1,050 mixed | 757.28 / 142.28 / 56.42 | 5,568 / 73 | 3,402 / 3,402 |

Run `python3 -B models/creation_work.py pricedEdgeA=PATH` on the
returned capacity directory. Difference each database user's top-level
counters from before setup through drain, then group by recorded shape.
Discard the first arm's SQL bill because PostgreSQL deallocated counters.
The [statement times](models/creation_work.csv) include concurrent work
and failed attempts. Sum planning and execution once. Never add nested
queries, trigger times or these elapsed times to CPU service.

The mixed interval charged 301.29 statement seconds across connections.
Opening, identity, facts, Page and History Source together cost 60.65 s
or 17.83 ms per durable original. Facts alone cost 7.10 ms per original.
The grant, fence and initial holder shapes total 6.54 ms per original.
All SET statements share a shape, so keep their 15.57 s separate.
An improvement limited to installing the facts leaves the other four
initial operations, delayed constraints and physical delivery in place.
Measure one derivation of all five across representative originals,
including independent controls for the cost of writing the result.

There is a second effect. The final ranked check charged 30.11 s over
5,841 calls with reads alone and 50.48 s over 4,012 calls with writes.
That is 5.16 and 12.58 ms per call. The Detail proof shape rose from
0.47 to 0.96 ms per call. Those are prices of actual invocations, which
can cover several visitors. The populations and group sizes also changed.
Use the measured cost of a writer permit under mixed traffic to decide
whether the cheaper initial operation can pay for the missing creations.
A speedup in an idle, single-writer database cannot establish this.

## How much would three physical groups save?

On C at `90334d36a2cbc`, keep the signed command as the only authority.
After the holder submission, add one operation on the same checkout
before COMMIT. Feed it the real operands. Derive consumes all 258 typed
columns of the initial state without inserting them. Packed additionally
inserts three groups of rows. Scatter instead inserts the corresponding
final rows in 25 table shapes, including 83 checks and 13 outgoing
foreign keys. Both layouts maintain 90 indexes. The extra copies run
no native user triggers. The real command still runs all its controls.

Use 3,500 background Books, 32 warmups per arm and two orders of 48
originals per combination of arm, writer width and language count.
Rotate the four arms for each block and reverse the whole schedule.
Keep both statements and the foreign keyword. Five languages overflow
the compact Source limit and pay no extra query. [Block observations](models/creation_scatter.csv)
come from `python3 -B models/creation_scatter.py LOG` with durable
PostgreSQL, statement planning and nested execution counters enabled.

| One writer and one label | Clean gate ms | Added SQL ms | Added wait for reply ms | Application setup and checks ms | PostgreSQL CPU ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Native | 10.660 | 0 | 0 | 0 | 12.496 |
| Derive | 11.348 | 0.766 | 0.865 | 0.110 | 13.325 |
| Packed | 12.031 | 1.562 | 1.670 | 0.108 | 14.676 |
| Scatter | 13.564 | 2.595 | 2.634 | 0.105 | 16.345 |

Each row covers 96 originals without retries. Added SQL includes planning
and execution. Reply time starts at the later of companion submission
and the holder reply. Application work overlaps both clocks. Pooling one, two and four languages gives 288 originals per arm.
Derive, Packed and Scatter took 0.842, 1.783 and 2.673 ms of additional SQL
respectively. Packing saved 0.890 ms in that comparison.
The difference includes plan and constraint effects. With four writers
the same 288 successes per arm required 51, 100, 69 and 116 retries.
Keep their cost separate from the single-writer comparison.

Every original and replay completed. After replay each inserted layout
matched 608 bases, 2,592 Facts and 2,432 artifacts across all columns,
including the actual allocated keys and the original role packet order.
The other 2,592 commands and warmups had no rows in that layout.
The 768 first edits, 768 deliveries, 576 role expansions and four
withdrawn replay denials exercised the native owners only. A production
replacement would still need every guard, shared counter, incoming
reference, physical publication and subsequent mutation. Keep the
ordinary addresses and test whether the same owner can establish its
first state once without repeating the initial proofs.

## Does deriving the first revision once reduce the whole command?

On C at `90334d36a2cbc`, compare the ordinary signed Book owner with
three changes together. Prove inline Source role addresses against one
same-transaction packet. Establish fresh statement selection in a batch.
Count initial label visibility in the Fact transition. Keep two statements
including a foreign keyword, all permissions, writes, indexes and
deliveries. Use 3,500 background Books and 32 warmups before each arm.
Reverse both arm and shape order after the first pass. Each
[paid block](models/creation_owners.csv) has 96 originals in distinct
homes. Reproduce with `python3 -B models/creation_owners.py LOG`.

| One writer, one label, 192 originals per arm | Ordinary ms | Candidate ms |
| --- | ---: | ---: |
| Role procedure self time | 0.786 | 0.585 |
| Selection procedure self time | 0.281 | 0.216 |
| Label procedure self time | 0.392 | 0.402 |
| Top-level execution | 8.173 | 7.912 |
| Clean gate to COMMIT submission | 9.947 | 9.545 |
| Clean commit | 8.183 | 17.238 |
| Request elapsed | 21.800 | 30.338 |

These clocks overlap. Across one, two and four labels the role group
saved 0.278 and 0.282 ms per original in the two orders. Selection saved
0.071 and 0.078 ms. Label time changed sign. Even the one-label gate
saving reversed from 1.257 to −0.453 ms. At five labels the ordinary
packet no longer fit. Ordinary role time rose to 5.132 ms there and
the combined changes still cost 4.875 ms in that group.

With four writers and one, two or four labels, 576 successes per arm
needed 95 and 137 internal retries. Clean originals fell from 494 to
486. The forward pass contributed eight extra retries and the reverse
pass 34. Of those 34, two labels contributed 27 and four labels four.
The same reverse candidate blocks averaged 54.059 and 32.311 ms for
clean commit. Across both orders the clean gate fell from 13.426 to
12.137 ms while clean commit rose from 13.180 to 22.821 ms. Mean
request time rose from 35.016 to 47.549 ms. Open submissions rose from
671 to 713 and COMMIT submissions from 617 to 661. The observer lacked
first-error attribution. Submission counts cannot prove where a retry
started or why commit slowed down.

All 3,072 births and replays, 768 deliveries, 768 edits, 576 expansions
and two withdrawn replay denials passed. All 6,400 fresh selections
including warmups matched the source. One 27-submission original stays
in the block totals but has no exact 25-site breakdown. Nested execution
and planning counters ran throughout on durable PostgreSQL. These
sequential arm comparisons do not establish a mixed-load capacity gain.
Price the role proof separately before moving any production boundary.

## What can one initial role proof actually replace?

On C at `90334d36a2cbc`, use the preceding setup with 64 originals
per block, one or four writers and 1, 4, 5, 6, 7 or 8 labels. Retain
two statements including the foreign keyword. Change only the role
owner as in `5148df60843d2`. The existing receipt nominates an original.
Match the native store and record key there before entering scalar
capture. Validate all inline member keys together. The second part has
room for 24 roles under the existing 100-key proof. Both parts must fit
the 64 KiB ceiling. Seven to nine members still use scalar Source rows.

[Prices](models/creation_roles.csv) and [subsequent work](models/creation_role_steps.csv)
come from `python3 -B creation_roles.py LOG` in the models directory.
Keep PostgreSQL statement and planning counters throughout. Compare
clean gates through COMMIT submission separately from all paid work per
signed success. The tables use one-writer procedure and index counts.

| Labels | Per arm per width | Procedures | Index scans | Clean gate ms | Four-writer CPU ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 | 128 | 181 → 156 | 303 → 302 | 10.712 → 9.924 | 19.884 → 18.690 |
| 5–7 | 384 | 380 → 216 | 851 → 438 | 18.695 → 12.121 | 33.541 → 24.606 |
| 8 | 128 | 439 → 439 | 989 → 989 | 20.440 → 20.014 | 33.523 → 32.009 |

One label already used a single packet. Role procedure self time fell
from 0.903 to 0.559 ms while mean request elapsed rose from 22.816 to
23.227 ms. The large change affects the former boundary. For five to
seven labels, charge a full locator delivery, complete expansion and
first edit at their separately measured one-writer CPU prices. Adding
those charges to the four-writer CPU above gives 77.444 → 62.025 ms.
These are separate samples. Follow-up ran ordinary first without a
reversal. Even the eight-label scalar control moved from 17.607 to
49.987 ms of CPU for delivery with 40,081 → 378,617 block WAL bytes
per original. Keep that variation when interpreting the charges.

For four writers with five to seven labels, 62 → 60 originals needed
at least one retry. Total retries rose 81 → 87. Serialization failures
detected at deferred close fell 36 → 7. Those detected at COMMIT rose
24 → 58. Each block reconciles one actual COMMIT result per original
and one primary server failure per retry. Aborted followers are counted
separately. The detection site need not be the conflicting owner.

For four writers with one or four labels, 256 successes per arm required
47 → 37 retries with exactly 21 COMMIT failures in each arm. Request
elapsed still reversed, now 6.042 ms slower forward and 7.352 ms faster
in reverse. Selection and label changes were absent. They are unnecessary
for a reversal. The different block sizes, populations and missing
two-label shape prevent attributing the previous retry increase to them.
In the reverse five-label candidate, unchanged Subject insertion consumed
15.227 ms and 50,886 WAL bytes per success versus 1.489 ms and 3,633 bytes
forward. Both used generic plans and had zero shared reads. Deferred close
stayed near 3.01 ms. This isolates the spike to a different statement
without proving a checkpoint caused it.

The two arms completed 3,072 original commands, 3,072 replays, 768
deliveries, 768 edits, 448 expansions and two withdrawn replay denials.
Both directions of the role comparison matched all 124,800 original
addresses including warmups and 15,232 after expansion in each arm.
All 6,400 fresh selections matched. This supports the bounded role owner.
The mixed workload remains a separate acceptance test.

## Do the same writes get more expensive as the service runs?

On A in `joint2A`, compare [equal offers](models/creation_cycles.csv) in
time order. The first write-only minute delivered 5,743 originals with
894 MiB of cluster WAL. In the following four mixed minutes the engine
wrote 1,522, 2,188, 2,621 and 2,661 MiB while completing 4,599, 4,758,
4,518 and 4,424 originals. This means 339, 471, 594 and 616 KiB per
original. Include the reads, background work and failed attempts that
ran alongside them. These are ratios across the cluster, not bytes
inserted by one transaction. Match each endpoint to the closest sample
and keep both signed timing errors.

The [C blocks](models/creation_owner_wal.csv) offer an independent
cross-check. Aggregate insert position differences and the WAL attributed
to top-level statements separately. The two first-revision experiments
gave 563,042,320 versus 413,457,687 bytes, then 758,275,024 versus
575,491,260 bytes. Failed statements, background work and counter scope
can all contribute to the residual. Use `python3 -B creation_owner_wal.py
FIRST_LOG ROLE_LOG` in the models directory.

A [checkpoint](https://www.postgresql.org/docs/19/wal-configuration.html)
can cause the next change to a page to log the whole image. The 256 MiB
WAL target is a soft limit. Dividing the measured volume by that limit
cannot count checkpoints. Use [engine counters](https://www.postgresql.org/docs/19/monitoring-stats.html)
for completed and requested checkpoints, WAL full-page image bytes,
other bytes, records, write and sync time, and log address advance.
Run the same workload with the same durability, changing only the WAL
target. Check for a reduction in both image bytes and paid time, then
test timely responses, delivery to both targets, and recovery cost.
`python3 -B creation_cycles.py NAME=DIRECTORY` leaves unobserved columns
blank on earlier samples.

## Which prices changed together?

In `walBaseA` use `e00f651e2c201` with the same S placement and arrival
schedule as [the first comparison](#separating-two-constraints). Include
diagnostic counters for admission, writer phases, Search openings and
checkpoints. Leave handoff disabled and statement counters off. Keep the
256 MiB WAL target and full durability. Account for every original using
the [physical census](models/window_service.csv). In the first mixed
minute 2,167 Books existed, 2,164 successful replies reached the issuer
and 2,152 were timely. The three counts answer different questions.

| Minute | Timely Detail / Search / Create per second | Missed / failed / late | Both by 15 s / born | Completed checkpoints | Image share | Other KiB per birth |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Create only | — / — / 61.83 | 0 / 2,581 / 9 | 3,719 / 3,719 | 3 | 42.43% | 76.52 |
| 1 | 695.73 / 28.68 / 35.87 | 52 / 17,252 / 79 | 2,167 / 2,167 | 4 | 68.01% | 76.73 |
| 2 | 723.77 / 26.05 / 34.37 | 0 / 15,860 / 89 | 2,077 / 2,077 | 4 | 73.12% | 74.27 |
| 3 | 708.17 / 36.88 / 32.55 | 0 / 16,301 / 43 | 1,968 / 1,968 | 6 | 82.02% | 73.54 |
| 4 | 743.03 / 107.78 / 41.98 | 0 / 9,383 / 49 | 2,533 / 2,533 | 9 | 84.96% | 69.28 |

Count [changes between the offer boundaries](models/creation_cycles.csv).
Setup or drain can contain other checkpoints. The last mixed offer paid
the highest image share and delivered the most timely ranked visits and
creations. Holding the other permit costs fixed, [removing 99%](models/creation_budget.csv)
of unretried bodies from these mixed offers would still allow only 76.35
timely creations/s. Every published pair completed by 2.302 s. That leaves
substantial delivery time at the observed creation rate.

Use `python3 -B models/creation_coupling.py NAME=DIRECTORY` on a signed
series that also captures [listener scheduling](https://docs.kernel.org/scheduler/sched-stats.html).
Sample the create thread before setup and after the last request. Charge
its CPU and runnable wait separately. During a wait, at most one interval
per live writer can overlap it. For H paid permit ms, W runnable ms and a
ceiling C, even giving all that time back to every writer leaves at least
`max(0, H − CW)` ms at unchanged other prices. Compare the result with
`10 × C × timely` ms. This bound excludes changes in contention and queueing.
The [mixed residuals](models/creation_coupling.csv) were 65.83, 69.67,
73.11 and 59.41 ms per birth at budgets below 40 ms.

Use the two **create-only** offers to check for a common price change.
In slotSplitA and walBaseA the database saw 4,419 and 4,315 buffer hits
per birth. PostgreSQL CPU per thousand hits rose from 8.32 to 13.67 ms.
The create listener used 6.34 and 10.91 CPU ms per birth. Its runnable
wait rose from 1.04 to 1.69 ms. Neither check slice recorded a local
throttle event. The samples include delivery, observation and unsuccessful
work. Buffer hits are an activity count. The releases, diagnostics and
execution times differ. Compare an identical workload with a fixed
computation before attributing this change to a specific procedure,
runtime, or host.

## How much of the write limit is checkpoint traffic?

Repeat the five offers in the same order on A, now with a 2 GiB WAL target.
Keep the four writers and the memory and durability settings. Use
`965897c26585b` and the same diagnostic overlay as `walBaseA` except for
setting and checking the target. The earlier start on `7b4f0ea6ca73c` did
not reach worker readiness in 30 seconds. It produced no offers. The
[repeat](models/window_service.csv) counts refusals, late replies and
every physical original separately.

| Offer | Detail / Search / Create per second | Missed / failed / late | Both by 15 s / born | WAL KiB per birth | Image share |
| --- | ---: | ---: | ---: | ---: | ---: |
| Create only | — / — / 93.87 | 0 / 665 / 3 | 5,635 / 5,635 | 91.05 | 15.98% |
| 1 | 762.83 / 134.83 / 70.58 | 0 / 4,858 / 47 | 4,249 / 4,249 | 71.76 | 0.27% |
| 2 | 776.98 / 145.93 / 72.78 | 0 / 3,210 / 48 | 4,381 / 4,381 | 71.10 | 0.15% |
| 3 | 775.65 / 144.98 / 71.35 | 0 / 3,443 / 38 | 4,295 / 4,295 | 136.01 | 47.13% |
| 4 | 778.10 / 149.63 / 70.85 | 0 / 3,050 / 35 | 4,264 / 4,264 | 73.43 | 2.53% |

[Images](models/creation_cycles.csv) fell sharply. Between mixed offers 2
and 3 an additional 63.99 KiB of image data per birth corresponded to just
0.53 ms more [held time](models/writer_admission.csv). The last offer
had few image bytes and the highest permit cost. In the creation-only arm
the [listener CPU](models/creation_coupling.csv) also fell to 6.76 ms per
birth and PostgreSQL to 8.90 ms per thousand hits. These concurrent changes
make the two series insufficient to attribute the higher throughput to
checkpoint spacing. Keep the WAL setting experimental.

The [mixed ledger](models/creation_budget.csv) has 17,189 originals and
17,134 timely responses in 240 seconds. Each birth paid 55.60 permit ms
against a budget of 39.87. If only the 31.10 ms of clean transaction
bodies change, they must cost at most 49.42% of the observed time.
Allowing every live writer to recover the entire runnable delay of the
listener leaves 38.72, 38.67, 39.56 and 39.88 ms in the four offers.
Even this optimistic relief leaves at most 1.20 ms of headroom per birth.
Test possible work reductions against CPU for the whole offer, separately
from the time that an individual transaction waits.

## What can another original cost the service?

Treat the writer permit as a limit on concurrency. The machine has a
second limit on CPU spent by everyone, including readers, issuers, relays
and both engines. Removing 99% of unretried transaction body time from
the four mixed walPace2A windows would give a permit ceiling of 160.68/s
if everything else stayed fixed. It cannot multiply the service by ten.

Let N be all physical originals, M the timely durable replies drawn from
that cohort, T seconds offered and C the CPU cores charged during the
offer. Preserve the observed success fraction. To obtain 100 timely
creations/s, another `max(0, 100 × N / M − N / T)` physical originals/s
must complete. Call this difference X. At an eleven-core ceiling the
available CPU time per extra original is `1000 × (11 − C) / X` ms for
positive X. A shortfall in either read operation makes this allowance
optimistic. Do not spend an idle database session as if it were an idle
core.

As a sensitivity, charge each extra original at the average CPU cost of
the creation-only offer through the complete drain. The average includes
fixed service and failed attempts. The [observations](models/creation_frontier.csv)
compare each of the four windows with its own series' warmup. The ranges
summarize four calculations per row.

| A series | Mixed cores | Extra originals/s | Room per extra, ms | Warmup CPU per original, ms | Projected cores |
| --- | ---: | ---: | ---: | ---: | ---: |
| slotSplitA | 8.71–9.09 | 24.92–30.78 | 63.45–84.65 | 69.74 | 10.63–11.19 |
| walBaseA | 9.31–9.53 | 58.34–67.97 | 22.30–28.90 | 117.25 | 16.15–17.44 |
| walPace2A | 8.81–9.00 | 27.30–29.51 | 67.73–77.20 | 73.75 | 10.91–11.18 |

Reproduce with `python3 -B models/creation_frontier.py NAME=DIRECTORY`.
Only matched computation runs report the observer thread's kernel CPU
time, runnable delay and transport counts. The check uses 1,048,576
dependent integer operations on a 16,384-word array with final value
352053641. Keep median CPU time, median absolute deviation and elapsed time
separate. Time the observer outside the request path and retain its cost in
the machine totals. Its clock cannot convert a delayed COMMIT into CPU time.

To measure the added work directly, keep 787.5 Detail and 157.5 complete
ranked visits/s in both arms. Add 105 signed creates/s in one. After a
creation-only warmup, run a pair and its reverse without resetting the
database. In `python3 -B models/creation_increment.py NAME=DIRECTORY`
subtract the control's CPU through drain and database work from the
mixed arm's, then divide by that arm's actual births. A read displaced
by a write also reduces the difference. Check the two read counts, missed
starts, outstanding obligations, sampling errors and machine conditions
before interpreting the result. Compare both orders. Every contribution
still owes its own receipt and publication in both physical targets.

On B, `costCrossB` at `86e74bce68bb3` used thirty-second arms, a 2 GiB
WAL checkpoint target and the observer clock. The read control received
945 starts/s. All starts were issued. Each pair ran on the same growing
database. The [differences](models/creation_increment.csv) retain the
decrease in successful reads and the full cost of failed attempts.

| Order on B | Mixed timely / physical | Fewer Detail / ranked visits | Additional CPU ms per physical | PostgreSQL / application / rest, ms | Mixed / read reference CPU, ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Mixed then read | 1,926 / 1,939 | 1,307 / 660 | 78.19 | 41.94 / 22.33 / 13.93 | 5.57 / 4.89 |
| Read then mixed | 1,483 / 1,500 | 1,412 / 1,272 | 84.51 | 45.86 / 22.18 / 16.47 | 5.92 / 5.10 |

Every original reached both engines in time. The control itself missed
some reads. The same arithmetic took appreciably more CPU under the
mixed offer, and through-drain sampling lasted about six seconds longer.
Dividing either difference by the number of writes includes that change
in the cost of existing work. Neither value is the isolated cost of one
additional command. A change that only moves SQL past acknowledgement
can improve the permit price while leaving both differences unchanged.

### Does the additional work belong to the writer?

Hold read demand at 787.5 Detail and 157.5 ranked visits/s on C.
`ownerBillC` at `bf7f8ea9c0271` adds 105 signed creations/s to the
middle two of four 30 s observations. Preserve the creation warmup,
all search workers and both physical targets. Enable the statement
and [scheduler observations](#how-much-of-a-writers-wait-belongs-to-cpu-scheduling).
The native gate failed all five arms. No issuer arrival was lost. All
5,202 mixed originals reached both engines by 12.061 s, including 24
without a timely receipt. Do not transfer this instrumented cost to A.

The [difference per physical original](models/creation_shift.csv) subtracts
the adjacent read control, including the CPU of every background connection
in that control. Charge both windows through their own verified drain.
Each column is CPU ms. Unpaired backend intervals and database processes
outside the roster remain in the residual.

| Order on C | Create DB | Worker DB | Detail DB | Search DB | DB residual | All DB | Application | Other | Total |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Read then mixed | 20.43 | 18.21 | 0.93 | 3.30 | 0.92 | 43.79 | 22.39 | 10.76 | 76.95 |
| Mixed then read | 20.18 | 18.16 | 0.85 | 4.20 | 1.49 | 44.88 | 23.39 | 8.05 | 76.32 |

Through the offer alone worker increments were 15.49 and 14.89 ms. The
missing 2.72 and 3.27 ms became visible during drain. The through-drain
samples spanned 44.14 and 46.16 seconds for 30 seconds of offers.
Writer runnable wait differences were only 0.13 and 0.12 ms. Additional
work on the reader connections persisted without an increase in offered
reads. Timely Detail changed by +295 and −21 visits, ranked visits by
−40 and −289. Warm ranked closing calls fell from 4,779 and 4,849 to
3,367 and 3,054. Calls for visits outside warm reuse rose from 1,144
and 1,098 to 6,447 and 9,845. These dimensions of work can change in
opposite directions. Count both when evaluating a cheaper public proof.

Run both `python3 -B models/creation_increment.py ownerBillC="$E/ownerBillC/data"`
and the same command with `--roles` before the named run. The second
comparison requires complete offered demand and timely dual publication.

## Can the next install start while its predecessor awaits commit?

The six-writer trial above widened the whole command, including its
conflicting interval. Distinguish two limits. An outer permit covers
preflight, release, actor, authorization, all retries and the final reply.
An inner permit starts after preparation just before the transaction
controls. On a command reaching COMMIT it ends once the driver accepts
that separate submission. On abort it covers rollback and checkout cleanup.
The resource released here is permission to begin another modification.
The old transaction still owns all its locks. Its home, connection and
outer permit remain charged until normal settlement. An uncertain COMMIT
retains its existing recovery and cannot be classified as a rollback.

Use costs summed over every promotion and every attempt, divided by the
full physical cohort. Call these request and body costs P and B in ms.
If a fraction f of the cohort gets timely durable acknowledgements,
six whole requests and four modifying bodies have a ceiling of
`1000 × f × min(6 / P, 4 / B)` per second. At 100/s only
`60 × f − P` ms remain for additional queueing, contention and other
request costs. The corresponding body allowance is `40 × f − B`.
These are nested budgets. Adding them spends the same time twice.

Reconstruct the [prediction](models/creation_stages.csv) with
`python3 -B models/creation_stages.py project slotSplitA txColdA walBaseA walPace2A`.
Use each existing transaction-body clock as an approximation to the new
interval. The old clock excludes COMMIT dispatch and resumes after its
reply. The actual study times submission explicitly. At walPace2A prices
the four mixed arms project 106.38–109.07 timely creates/s with 3.59–4.97
ms of request slack and 3.43–4.60 ms of body slack. At txColdA prices the
same calculation yields only 68.89–77.36/s. A saturated queue, slower
execution at higher concurrency or an increase in retries can consume the
entire margin. The [CPU constraint](#what-can-another-original-cost-the-service)
applies independently.

For the crossover allocate six of sixteen HTTP sessions to Create, four
to Search and three per Detail listener in **both** arms. Keep 32 active
grants divided 6, 16, 5 and 5 respectively. Admit four complete requests
in the control. In the candidate allow six and place the extra wait after
preparation, before any new transaction starts. Preserve the absolute
deadline, current evidence expiry, conflict backoff and per-home gate.
Never share transactions or principal decisions across homes. Require the
old assembly to settle and acknowledge the next limits before the next
offer. Use `python3 -B models/creation_stages.py observe NAME=DIRECTORY`
to compare observed waits, body occupancy, conflicts, failed submissions,
timely responses and dual publication against the fixed-price prediction.

### What happened to the fixed-price prediction?

Run `stageFirstB` at `fc768f85fb1a3`. On B use a 30 s creation warmup
then four 30 s mixed offers in 4/4, 6/4, 6/4, 4/4 order. Keep the same
six writer sessions in both configurations. Divide the sum of every
attempt's charge by the number of physical originals in the two windows.

| Outer / inner | Originals | Detail / Search / timely Create per second | Outer ms | Before body ms | Inner queue ms | Body ms | Commit ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 4 / 4 | 4,356 | 761.02 / 143.22 / 72.20 | 54.56 | 6.48 | 0.00 | 34.93 | 6.73 |
| 6 / 4 | 4,631 | 763.97 / 139.85 / 76.65 | 77.48 | 9.33 | 5.14 | 44.98 | 7.75 |

All 8,987 originals reached both physical indexes by 2.204 s. No arrivals
were dropped and no wrong result was returned. Retain 8,424 failures and
162 late replies. The two changes bought 4.45 additional timely creates/s
at a loss of 3.37 complete ranked visits/s. Total CPU through drain rose
from 527.23 to 550.30 core seconds. The additional occupied request time
includes more than the new queue. The table's clocks overlap at COMMIT
submission and exclude some surrounding work.

Let A be body entries per physical original and P mean body ms per entry.
The change in A × P equals the change in A times the mean of the two P
values plus the change in P times the mean of the two A values. Apply
[`split_price`](models/creation_stages.py) to the [observed bodies](models/creation_occupancy.csv).
With 4,874 and 5,364 entries respectively, additional attempts account for
1.38 ms of the 10.05 ms increase. The other 8.67 ms reflects more time
per entry. That component is 8.65 and 8.72 ms in the two orders. Removing
the additional retries alone cannot restore the projection. Entry times
still include runnable waits, consumer interference and different mixes
of successes and aborts.

### Can early Grants and Identity hide this interval?

Measure the interval between having two fully authorized operations and
joining the remaining install on the same writer. Start both, in their
normal order, after the original receipt miss. Charge another local
statement timeout and drain both on every path. On C at `c38738540625b`
the first fixture failed during account activation. The completed retry
`stageOwnerC` used 6/4 in all five 30 s arms, with the middle two mixed
arms submitting early. Ordinary composition exposed 0.473 and 0.499 ms
per original, even assuming perfect overlap.

| Earlier minus ordinary, by order | Body ms | Request ms | Commit ms | Timely Create/s | Earlier dual by 15 s | Ordinary dual by 15 s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 2 minus 1 | +0.79 | +4.48 | +2.69 | −3.27 | 2,411 / 2,811 | 2,904 / 2,904 |
| 3 minus 4 | +0.08 | +3.77 | +1.55 | −5.37 | 2,020 / 2,340 | 2,508 / 2,508 |

All 6,634 early submissions settled, including 60 rejections. There were
no early discards. One arrival was lost in arm 3. The last dual bounds
reached 17.739 and 19.335 s. The controls reached 12.045 and 13.088 s.
Neither order recovered the small interval. Work following the overlap
grew more expensive. Keep the original sequence and reject a capacity
claim on this host.

## What price moves with the database connection?

The network control `meterWireA` at `86e74bce68bb3` offered 105 creates/s
then four 1,050/s mixed windows. Use the same 2 GiB WAL target and a
disposable database configured to accept both connection methods. Every
sample in the mixed offers had 33–40 network clients and zero local ones.
The [observer](models/creation_frontier.csv) measured median computation
at 5.62–6.00 ms CPU and 9.51–11.10 ms elapsed in those offers. Demand for
fixed work remained variable across windows. The [ledger](models/window_service.csv)
records 770.23 Detail, 142.76 Search and 68.90 timely creations/s over
240 seconds. All 16,602 physical originals reached both engines within
2.217 s. Only 16,536 creations earned timely durable replies. Preserve
the 16,097 failures and 250 late responses across all operations.

Use `meterPortA` at `291ec2988d3d9` for the matched socket observation.
Keep the same durable cluster options and authentication. The database
and runner share a private socket directory only for this disposable run.
Each mixed snapshot found 33–40 local clients and zero network clients.
The four offers delivered 766.22 Detail, 138.62 Search and 66.24 timely
creates/s. Creation fell from 70.65 and 70.80/s in the first two windows
to 68.02 and 55.48/s. All 15,958 physical creations reached both indexes
by 2.229 s. There were 15,897 timely durable acknowledgements, 18,748
failures and 194 late responses with no wrong or missing arrivals. Median
fixed-work CPU took 5.70–6.03 ms. This ordered pair rules out treating
transport replacement alone as sufficient. It cannot establish a causal
slowdown from the socket. Retain the normal database transport.

## How much of a writer's wait belongs to CPU scheduling?

Count the live writer listener thread separately from PostgreSQL. For
each private database connection in the experiment, bind one stable slot
to its backend lifetime and application role. Census the scoped backends
alongside the existing one-second measurements. Read CPU time, runnable
queue time and timeslices. Charge only increments between consecutive
observations of the same lifetime. A restart begins with a new baseline.
Report unmatched intervals and database CPU outside this sum. Keep the
collection cost in the full service bill. Both scheduling clocks can run
for multiple overlapping requests. They cannot be subtracted independently
from each request's elapsed time. See [the measurement rationale](engineering-precedents.md#cpu-scheduling-and-completion).

`bodyRateB` reversed the order on B at `bf7f8ea9c0271` with the scheduler
observer. The first mixed window lost 322 arrivals. Exclude this entire
series from fixed-offer capacity comparisons. All 5,046 physical originals
still reached both indexes. Use the [counters](models/creation_schedule.csv)
to diagnose the failure. The adjacent 4/4 arms spent 22.15 and 21.77 ms
of writer database CPU per physical creation. Their database runnable
waits were 34.08 and 23.69 ms, listener runnable waits 12.08 and 8.19 ms
and whole-request residence 95.82 and 74.51 ms. Writer database waits
were 50.57 and 54.47 ms under 6/4. More admitted writers can increase
waiting for all of them. These observations require an isolated repeat
before assigning causality to width.

Repeat the same order on A at `bf7f8ea9c0271` with 60 s windows in
`bodyRateA`. Hold concurrent transitions at four. All 252,000 mixed
arrivals ran. The table pools the two observations at each width. Rates
use scheduled seconds. Times are ms per physical original. Both writer
connections and listener threads remained matched across samples.

| Outer / inner | Originals | Timely Detail / Search / creation per s | Request | Body | Writer database CPU / runnable wait | Listener CPU / runnable wait |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 4 / 4 | 8,042 | 772.83 / 141.16 / 66.80 | 59.47 | 39.19 | 23.09 / 16.24 | 7.55 / 4.53 |
| 6 / 4 | 8,538 | 758.74 / 139.50 / 70.89 | 84.04 | 49.46 | 24.27 / 23.23 | 7.46 / 4.47 |

All 16,580 originals reached both physical indexes by 2.234 s. There
were 16,523 timely durable replies, 17,824 failed requests, 185 late
responses and zero wrong results. The two outside arms gained 2.00 and
6.18 timely creations/s against their adjacent controls. The full request
cost another 24.56 ms including 6.05 ms queued for a body. The additional
10.28 body ms split into 2.52 due to attempts and 7.75 due to their mean
duration. The database spent 1.18 more CPU ms and waited 6.98 more ms
for CPU per original across the request. This is consistent with queueing
amplification. Only the request-wide backend clocks were sampled, so it
would be wrong to attribute all those waits to the body. Arm three also
had 43.27% of WAL in full-page images. The other pair had less than 1%
in each arm and still showed longer runnable waits with more writers.
Retain the control. Require a reduction in work per complete creation
before increasing admission.

From this directory, with E naming the returned evidence directory, run

```sh
python3 -B models/creation_stages.py diagnose stageFirstB="$E/stageFirstB/data" \
  stageOwnerC="$E/stageOwnerC/data" bodyRateB="$E/bodyRateB/data"
python3 -B models/creation_schedule.py --diagnose bodyRateB="$E/bodyRateB/data"
python3 -B models/creation_stages.py observe bodyRateA="$E/bodyRateA/data"
python3 -B models/creation_schedule.py bodyRateA="$E/bodyRateA/data"
```

The default observation rejects a missing arrival. Diagnostic output
retains that count. A missed arrival or incomplete dual publication clears
the projected ceiling for the affected window. Every mode still requires
complete drain and balanced admissions. A fixed-price ceiling is a
sensitivity, never an acceptance verdict.

## What happens to the same audience when creation starts?

`costCrossA` at `1180e6e2aeb49` repeated the fixed read demand for 60 s
per arm. After the 105/s warmup the order was read, mixed, mixed, read.
The mixed offer added 105 signed commands/s. Keep both publishers active.
All 5,464 mixed originals, including 32 without a timely acknowledgement,
reached both physical indexes within 2.326 s. The [offers](models/window_service.csv)
lost no arrivals and returned no wrong answers. Both mixed windows failed.

| Order       | Detail/s, read → mixed | Search/s, read → mixed | Timely creates/s | Extra CPU ms per original, PG / app / other | CPU pressure some, read → mixed |
| ----------- | ---------------------: | ---------------------: | ---------------: | ------------------------------------------: | ------------------------------: |
| Read first  |        772.68 → 747.18 |         152.80 → 97.68 |            43.77 |                       54.28 / 13.66 / 19.82 |                 14.99% → 53.53% |
| Mixed first |        785.23 → 752.25 |        156.00 → 118.55 |            46.77 |                       55.17 / 23.42 / 15.89 |                 11.91% → 52.12% |

The [increment](models/creation_increment.csv) measures the difference
through drain divided by all mixed originals. It includes work on failed
visits and the loss of 3,307 and 2,247 timely ranked journeys. Charging
87.76 or 94.47 ms for a new original while assuming the full audience
continues to succeed would leave the cost of restoring those visits unpriced. The median
CPU time for the same reference computation rose from 5.55 to 6.38 ms
and from 5.44 to 5.82 ms. Memory pressure some remained below 0.07%.
Require separate clocks for execution, waiting and read work displaced
before transferring any price to another offer.

## What must change together for creation to reach the floor?

Use both orders of the same audience. On A at `c38738540625b` (`processRoleA`, 60 s)
and C at `3125d1b40364c` (`processRole2C`, 40 s), warm with 105 signed creations/s.
Then run mixed, reads, reads, mixed without rebuilding the catalogue. Keep 787.5 Detail
and 157.5 complete ranked visits/s. Add 105 signed creations/s in each mixed arm.
Use the four listeners, four writer permits, four body slots, ordinary service and
durable acknowledgements above. Both trials used disposable observation code. These
[offers](models/window_service.csv) compare load on each host. They do not compare
releases or qualify one host from another.

| Host / mixed arm | Timely Detail / Search / creations per s | Failed / late | Both by 15 s / original commits | Last upper bound, s | Held / body ms per commit |
| --- | ---: | ---: | ---: | ---: | ---: |
| A 1 | 755.80 / 132.97 / 63.75 | 5,753 / 96 | 3,841 / 3,841 | 2.167 | 62.53 / 39.38 |
| A 4 | 777.83 / 150.20 / 76.43 | 2,667 / 65 | 4,603 / 4,603 | 2.178 | 52.22 / 33.29 |
| C 1 | 778.20 / 153.65 / 75.93 | 1,671 / 18 | 3,049 / 3,049 | 13.026 | 47.25 / 20.34 |
| C 4 | 786.35 / 155.38 / 91.50 | 656 / 15 | 3,671 / 3,671 | 13.105 | 42.48 / 19.75 |

All arms drained with zero missed arrivals and wrong answers. Divide the control's
total CPU ms through drain by 1,000 times its scheduled seconds to obtain R cores.
Let W be the [mixed minus control CPU](models/creation_increment.csv) through drain
in ms per physical original and f the share of the physical cohort acknowledged on
time. At fixed prices, budget R + W / (10 f) cores for the same read demand and
100 timely creations/s. Each of four writer permits must also turn over in 40 f ms
on average. Charge all requests occupying the permits, including failed attempts.
The body consumes part of that same time.

| Host / arm | Added CPU ms per original | Writer PG / worker PG | Server / worker process | Writer PG runnable ms | Read cores | Projected cores | Excess permit ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| A 1 | 74.72 | 22.64 / 17.55 | 11.89 / 6.93 | 16.21 | 4.61 | 12.12 | 22.70 |
| A 4 | 60.71 | 20.43 / 16.43 | 7.47 / 6.39 | 12.19 | 4.39 | 10.48 | 12.37 |
| C 1 | 80.67 | 20.34 / 17.27 | 15.13 / 7.17 | 0.14 | 3.64 | 11.74 | 7.40 |
| C 4 | 75.64 | 19.50 / 18.80 | 12.28 / 7.19 | 0.12 | 3.47 | 11.06 | 2.60 |

The [ledger](models/creation_processes.csv) keeps process CPU as part of the application
charge and backend CPU as part of PostgreSQL. It retains the issuer, observer, unmatched
time and the rest of the check. Only differences for matched backend lifetimes identify
database roles. The worker child includes multiple receivers. Server CPU includes readers
and control threads. A writer can wait for scheduling while another makes progress.
The runnable clocks overlap other intervals. Do not add them to CPU or treat them as
guaranteed savings. Under [memory pressure](models/capacity_pressure.csv) on A both mixed
arms reached the 8 GiB ceiling, but memory stall fractions stayed below 0.19%. The second
had more refaults yet delivered more creations. These observations cannot isolate memory
as the cause.

At A's eleven-core ceiling the first pair needs at least 11.13 ms less added CPU at the
observed timely share. It also lost 1,788 Detail and 1,390 Search visits relative to the
control. Restoring those visits can cost more. The other order leaves 5.14 ms of projected
CPU room but loses 508 and 419 timely visits and misses the permit budget. Even eliminating
the first arm's entire measured writer backend CPU at unchanged waiting would leave a
shortfall. A 100-fold improvement confined to that backend needs a second effect on
work or waiting. For example, lowering its price to 8 ms requires at least 1.55 ms less
permit time per CPU ms saved in arm 1 and 1.00 in arm 4. Measure that transfer with
real grants, receipts, retries, finalization, mixed readers and delivery. Never infer
it from a change in the number of calls. C's short runnable waits also rule out
treating scheduling alone as a general solution.

Run the [paired reducer](models/creation_processes.py) with `--cores 11 processRoleA="$E/processRoleA/data"`
and separately with `processRole2C="$E/processRole2C/data"`. The optional ceiling applies
only to the supplied host. Samples keep each process start tick, user and system ticks,
thread count and clock rate. The issuer's final CPU counters include the gap after its
last sample. Match each arm to its writer admission record and reconcile against the
[whole check](models/capacity_service.csv). Retain both orders and disclosure failures.

### How many active writers lose the same millisecond?

For N physical originals with timely fraction f, a single application
thread has `10 f` ms per original at 100 timely creations/s. Divide its
observed running plus runnable time by N. At unchanged prices this demand
alone can exceed the thread budget even when there are idle connections.
The thread spends its time once. Several held permits can depend on it.

Let L be this thread's runnable delay per original and Q the sum across
writer backends per original. Credit a fraction b of Q to the corresponding
commands. For every lost listener interval count the distinct permits
whose next required step could have run, excluding any time already
credited to the same permit. Let m be the duration-weighted mean of that
count, including zero when none depend on the thread. Holding work and
other prices fixed, the direct recovery is at most `b Q + m L`, with
`0 ≤ m ≤ 4`. This model excludes secondary effects on locks, scheduling,
retries and CPU prices. Busy permits alone cannot establish m.

| Host and arm | Thread demand / budget ms | Missing permit ms | Q / L, ms | Required m at half Q | Required m at full Q |
| --- | ---: | ---: | ---: | ---: | ---: |
| A 1 | 12.79 / 9.96 | 22.70 | 16.21 / 5.02 | 2.91 | 1.29 |
| A 4 | 10.38 / 9.96 | 12.37 | 12.19 / 3.57 | 1.76 | 0.05 |
| C 1 | 6.34 / 9.96 | 7.40 | 0.14 / 0.08 | 87.00 | 86.19 |
| C 4 | 6.05 / 9.97 | 2.60 | 0.12 / 0.07 | 35.86 | 34.99 |

Run [creation_listener.py](models/creation_listener.py) for unrounded
prices and both orders. On A 1, eliminating listener delay alone can
recover at most 20.09 permit ms. Full backend credit and one affected
permit per listener ms would recover 21.23. With four affected permits
the envelope is 36.30 ms. Only the last of these three cases can cover
22.70. None of them lowers the CPU bill by assumption. On C, even the
largest direct exposure leaves 6.93 and 2.19 permit ms uncovered.
Distinguish splitting the application thread at the same database width
from limiting competing demand for processors. Collect the complete
machine costs for each, including any extra processing and publication
delay.

## How much of a creation is writing the final rows?

At `ed86c5f862c0e`, `layout2A` and `layout2C` priced the
[complete installation](engineering-precedents.md#which-part-of-an-original-can-be-compiled).
Before running, use 8 ms of writer database CPU against 22.64 ms in the first
mixed arm as a design point. If persisting even a precomputed result consumes
35.4% of the signed database cost in both orders, stop treating a compiler
over the same final tables as the sole solution. Passing this screen only
earns a budget for the omitted decisions.

Use durable PostgreSQL, a synthetic keyword, sixteen signed actors and 3,500
existing Books created by the ordinary route. Present one label, the keyword
and a quantity, then add a second language. Check revision, labels, keyword,
placement and native grant, opening and fence calls. For the same actor,
idempotency key, input and home on a separate starting clone, time the real
application request including rate, authorization, retries, durable receipt
and reply. IDs and transaction addresses are allocated independently.
There is no external HTTP socket, concurrent audience, relay or search engine.

In the disposable database only, select the final visible rows by the
creating Subject's transaction, corroborated by its receipt and three events.
Use distinct homes. Scouting just two real creations missed
`search.freshness_positions` and invalidated the first trial. Use the full
seed cohort to prepare copies before capturing more originals. Enumerate
all 1,104 non-system root tables again after capture and reject any additional
kind. Both runs touched 48 kinds with 155 indexes. The freshness row occurred
in 282 originals on A and 288 on C. The History seal appeared in 642 and 645.

After 32 warmups, use 80 originals per block. Visit the four width and
language combinations in both orders. Within each block run signed, staging
read, physical install, then use the opposite order in the second half.
The install uses one prepared statement with typed writes into populated
copies with the same check constraints and indexes. It retains serializable
isolation and a separate synchronous commit. Compare every captured key
and all final columns after the run. A matched 42,556 rows, C matched 42,565,
and both verified eight selected signed replays. The copies lack foreign
keys and user triggers. Capture omits deletions, overwritten intermediate
versions, other transactions and later delivery. Neither the copy nor
the staging read can substitute for a command. Do not deduct staging cost.

| Four writers, one label | Signed / staging / install PG CPU ms | Install share | Signed / install elapsed ms | Extra openings per 80 signed / install |
| --- | ---: | ---: | ---: | ---: |
| A forward | 19.39 / 0.62 / 3.61 | 18.62% | 31.62 / 5.47 | 22 / 3 |
| A reverse | 16.48 / 0.46 / 3.41 | 20.70% | 26.92 / 4.79 | 14 / 0 |
| C forward | 16.84 / 0.60 / 3.93 | 23.35% | 33.22 / 18.09 | 18 / 1 |
| C reverse | 14.93 / 0.45 / 3.81 | 25.55% | 40.88 / 21.23 | 12 / 0 |

The [prices](models/creation_layout.csv) include failed attempts in block
CPU and elapsed time. PostgreSQL includes background activity. For example,
one writer on A in reverse order used 27.29 ms of aggregate PostgreSQL CPU in
25.09 ms of elapsed time per signed request. Openings count observed starts
of the owner operation, excluding earlier authorization failures. Elapsed
is the mean complete operation time, with concurrent calls overlapping.
No final-attempt body measurement enters the comparison. Database work
and elapsed time change differently across hosts. The difference includes
real grants, repeated attempts, intermediate writes and the missing checks.
It cannot be attributed to a particular trigger or to precomputation alone.

### How much work can the real decisions add?

Let P be the mixed writer's database CPU and Q its runnable wait in ms per
physical original. Suppose each ms of CPU removed recovers one permit-ms
plus a fraction t of the proportional wait Q/P. With CPU and permit deficits
C and H, the maximum remaining writer database budget is
`P − max(0, C, H / (1 + t × Q/P))`. Subtract independently recovered costs
from their own deficits first. Include any new work and displaced reads.
The following sensitivity transfers both A price ratios above to P while
holding all other prices fixed. The signed denominator includes additional
database roles. This transfer is a hypothesis, not a measured floor.

| A mixed arm | t | Writer budget ms | Remaining after physical share ms |
| --- | ---: | ---: | ---: |
| 1 | 0 | −0.06 | −4.75 to −4.28 |
| 1 | 0.5 | 5.92 | 1.24 to 1.71 |
| 1 | 1 | 9.41 | 4.72 to 5.20 |
| 4 | 0 | 8.07 | 3.83 to 4.26 |
| 4 | 0.5 | 10.91 | 6.68 to 7.10 |
| 4 | 1 | 12.69 | 8.46 to 8.88 |

Run `python3 -B models/creation_layout.py` against both retained ledgers.
Pass `A="$E/layout2A.log" C="$E/layout2C.log"` to extract the original
measurements. Neither order excludes the final rows on CPU alone.
The [shared listener](#how-many-active-writers-lose-the-same-millisecond)
can affect multiple permits during one delay. The transfer above gives
it no credit. Keep the separate CPU and permit conditions. Retain the
ordinary layout until an owner can price one derivation before commit and
reuse its eligible results after commit under the live disclosure checks.

### Can one input produce both commitments and local read state?

Start with the signed command at `8851ca1128e5f`. Take its submitted
Fact vector, target, actor, order, timestamp and allocated identifiers,
including native log positions. Do not copy its final rows as input.
In a separate transaction derive the initial Subject, Revision, Identity,
Source, local page, selection and delivery records together. Return
current terms and active selections from the same derivation. The 32
copied tables retain 103 indexes. They lack the live foreign keys,
triggers and independent checks. Other owners, allocation, disclosure
and downstream settlement still have to be paid for. **Never publish
from these copies.**

After 3,500 background objects and 32 warm commands, pair eight blocks
of 80 on each host. Cross one and four writers with one and two labels,
then reverse both block and arm order. Count attempts through completion.
Reopen and compare all 24,832 keyed rows per host. All 672 local outputs
on each host matched the live reader and eight sampled receipts replayed.
There were 15 raw differences on A and 19 on B. All were permutations of
Facts within the original erasure packet. Comparing every position outside
the Fact range, every Fact by key with multiplicity and every continuation
left no differences. Preserve the native packet and its order.

| Four writers, one label | Signed PG ms per original | Derived PG ms | Signed / derived opens |
| --- | ---: | ---: | ---: |
| A, signed first | 22.44 | 6.65 | 90 / 83 |
| A, derived first | 15.63 | 3.66 | 91 / 82 |
| B, signed first | 13.92 | 3.49 | 99 / 83 |
| B, derived first | 13.35 | 2.66 | 92 / 83 |

Small tables exposed another dependency. Scanning the entire Subject,
Revision or Identity original in a serializable transaction made disjoint
inserts conflict. Use the known keys and count every reopened transaction.
Preserve member input order. Current local terms exclude relations, even
though the same relation is required in the submitted Fact vector.

For a derived fraction of the price `r`, eligible fraction `a` and budget
`B` above, the room per eligible original for the omitted work is
`P × (1 − r) − (P − B) / a`. This assumes free dispatch and the old price
for each ineligible command. In the tighter A arm at full eligibility,
both observed orders leave 2.70–4.11 ms if runnable wait falls in full
proportion. At half that recovery the range is −0.79 to +0.62 ms. At 90%
eligibility and half recovery both estimates are negative. Even successful
local derivation leaves a second problem. Price the **complete signed
transition** and measure the occupied interval separately, including work
that could run independently of a writer. Do not add the two savings.

Run [creation_transition.py](models/creation_transition.py) without
arguments for the [paired ledger](models/creation_transition.csv) and
both mixed budgets. To reconstruct the ledger pass
`A="$E/derive6A.log" B="$E/derive6B.log"` in that order.

### Does the saving survive the actual signed transition?

At `5665a62b79e56`, create a keyword and 3,500 background Books. Analyze
and clone the database before mounting the same authenticated command in
each. Give each measured original a distinct home in the cohort. Match
writer, key, submitted fields and order across arms. Every attempt still
pays the rate check, Access, serializable command, real History and Source,
deferred checks, durable commit and full reply. No publishers or socket
listeners participate. This isolates the foreground.

On the clone, use the submitted assertions to construct first Source
membership within the owner. Derive the seal from the actual returned
keys and a bounded post-trigger reread. Use the initial identity and
type fences, check the prior mapping and the actual gate. Bind the
erasure packet, continuation, three outbox events and holder to their
original addresses. Retain the independent late checks. The live
comparison replaces ten procedures, including both the opening and the
terminal path, plus the corresponding initial Source input builder.

On each host reverse both orders after four blocks. B starts with the
candidate. A and B each measured 640 signed commands per arm after 32
warm originals. Each arm recovered eight byte-identical replies, one per
block. Per-host counts of rows attributed to the original transactions
agreed in all 48 tables. For all 672 originals check submitted Facts,
selected values, Source identifiers, order, digest, Page and holder state,
and 8,704 role images across the packets. This checks membership with
multiplicity, not arbitrary packet order. The cohorts cannot establish
the safety of all direct writes, later withdrawals or uncommon shapes.

| Four writers, one label | Opens / 160 | Two inputs, bytes each command | Whole CPU ms | PG CPU ms | Request ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| A control | 188 | 2,112 | 23.49 | 17.93 | 28.39 |
| A candidate | 186 | 1,096 | 21.62 | 16.44 | 26.69 |
| B control | 183 | 2,112 | 17.18 | 13.07 | 21.49 |
| B candidate | 183 | 1,096 | 17.18 | 13.40 | 20.81 |

The input size covers just Fact and Source JSON in the **final opening**.
Every warm and measured candidate took the proposed path. CPU and time
cover all attempts. In the other six blocks on A, differences include
increases. Across the eight blocks the whole CPU saving was 0.21 ms on
A and −0.06 ms on B per original. A smaller payload alone does not
explain a cheaper durable transition.

On C add procedure and statement tracking, 64 originals per block. At
one writer all 256 measured commands per arm succeeded on the first
opening. The mean index scan count fell from 306.81 to 294.05. The old
seal used 0.267 procedure self ms per original. Its replacement removed
that call but increased the body from 0.605 to 0.882 self ms. Total self
time changed from 6.646 to 6.639 ms. The actual membership still has to
be derived and checked somewhere. At four writers one unrelated
`maintain_freshness_home` control block alone spent 6.51 self ms per
original. Its elapsed time cannot establish a CPU saving for changed
procedures. Retain the ordinary command. Require an explanation for
removed work beyond moving an obligation between its callers.

The [native ledger](models/creation_native.csv) includes both orders.
Run [creation_native.py](models/creation_native.py) without arguments to
pool each shape per host, or pass `A="$E/live2A.log" B="$E/live2B.log"
C="$E/profile1C.log"` to rebuild it. Never add the instrumented self
times to process CPU or request duration.

## Does a smaller group of operations explain an increase in throughput?

Keep the full [offer](models/window_service.csv), [attempt](models/creation_occupancy.csv)
and [scheduler](models/creation_schedule.csv) accounts in each experiment.
The three interventions below were temporary. They used the 105/s warmup,
four 1,050/s offers, 240 writers, sixteen HTTP sessions, increasing population,
one primary shard for each target and the durable 2 GiB WAL setup. Each
retained the original deadlines, current permissions, ordered receipts and
independent physical publications. The native gate failed in every series.

### One initial Fact and Source proof

`bindFirstC` at `e2ae62c7320ef` kept the database declaration installed
in both arms. The candidate attached a Source ordinal to each initial Fact.
A transition relation checked the whole set of distinct slots against the
real initial members and current owner, including statement ranks. Only a
live Subject birth with equal member counts, up to six members, a statement,
labels or ordinary or preferred assertions and no separate document could
use this path. Keep the original checks on every other write.
Allocate 3/3/4/6 data connections and 5/5/16/6 permits to the two Detail
listeners, Search and Create. Cap both concurrent requests and bodies at
four. The figures below span 60 s per arm.

| C arm      | Attempted / eligible / using grouped proof | Timely creates/s | Both by 15 s / physical births | Last upper bound, s |
| ---------- | -----------------------------------------: | ---------------: | -----------------------------: | ------------------: |
| Grouped 1  |                      5,754 / 5,752 / 5,752 |            83.62 |                  2,811 / 5,027 |              23.216 |
| Ordinary 2 |                          5,428 / 5,425 / 0 |            79.92 |                  3,442 / 4,811 |              20.040 |
| Ordinary 3 |                          4,830 / 4,828 / 0 |            69.28 |                  3,416 / 4,172 |              39.173 |
| Grouped 4  |                      4,264 / 4,261 / 4,261 |            62.20 |                  3,745 / 3,746 |              15.088 |

The [installation census](models/creation_initial.csv) confirms 30,039
Facts across 10,013 grouped attempts. Paid body time improved from 20.30
to 18.68 ms per physical original in the early pair and worsened from
23.22 to 30.76 ms in the late pair. The faster early foreground still
left 2,216 originals beyond the publication bound. High adoption alone
does not justify replacing an owner check.

Repeat on A as `siteClosureA` at `278fd8900c9cd`. Give each listener
four sessions and use the grouped operation in the middle two 60 s arms.
Keep the ordered first Source and Fact proof and recheck the exact set
of original erasure keys before sealing. Distinguish attempted installs,
including retries, from the physical originals in the [delivery census](models/window_service.csv).

| A arm | Adopted / eligible | Detail / Search / timely creates per second | Physical births | Writer permit / body ms | Creator backend CPU / runnable ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Create only | 0 / 6,856 | — / — / 95.55 | 5,743 | 35.95 / 23.89 | 19.76 / 4.15 |
| Ordinary 1 | 0 / 5,171 | 762.40 / 137.65 / 78.63 | 4,735 | 50.53 / 32.35 | 19.68 / 13.05 |
| Grouped 2 | 4,931 / 4,931 | 779.95 / 141.40 / 76.27 | 4,590 | 52.09 / 33.47 | 19.88 / 13.04 |
| Grouped 3 | 4,988 / 4,988 | 777.98 / 147.90 / 76.22 | 4,588 | 51.90 / 33.13 | 20.11 / 12.65 |
| Ordinary 4 | 0 / 4,845 | 777.03 / 148.82 / 74.92 | 4,510 | 53.06 / 34.48 | 20.93 / 12.67 |

All 18,423 mixed originals reached both physical targets within 2.179 s.
No arrivals were dropped and no wrong results were returned. Despite
29,757 Facts using the proof, neither order recovered the missing
10.68–13.19 ms of [permit time](models/creation_occupancy.csv) per
original. Retain the ordinary path. The first ordinary arm paid almost
the same [backend CPU](models/creation_schedule.csv) per original as
the warmup while its runnable delay rose by 8.90 ms. The signing listener
also spent 3.71 ms runnable, up from 0.96 ms. These clocks can overlap.
They do not prove that reprioritizing a writer would recover both
intervals or that delivery could afford the displaced service.

### One roster per active reader

`burstMixB` at `278fd8900c9cd` kept four data connections per listener.
Within 20 ms of a previous arrival on the same lane, allow up to 20 ms
to gather a common First or Next and 10 ms for Detail. An idle lane
still opens immediately. Freeze membership before the observation. Keep
each visitor's queue charge, permission, cancellation and signed cursor.
Use 40 s per offer with the candidate in the middle two.

| B arm      | Detail singletons / groups | Ranked members / observed groups | Search/s | Creates/s | Missed arrivals |
| ---------- | -------------------------: | -------------------------------: | -------: | --------: | --------------: |
| Ordinary 1 |             6,556 / 13,135 |                    8,075 / 1,775 |    99.23 |     49.30 |              30 |
| Gather 2   |             9,373 / 15,293 |                   11,544 / 2,766 |   144.43 |     71.20 |               0 |
| Gather 3   |             9,783 / 15,279 |                   10,508 / 2,305 |   128.65 |     54.98 |               0 |
| Ordinary 4 |             7,084 / 14,367 |                   10,520 / 2,430 |   131.20 |     49.78 |               0 |

The [visitor census](models/creation_visitors.csv) distinguishes entering
admission from the later common observation. A new request with no follower
place can take a separate active permit and start alone. The singleton share
rose in both pairs. These counters do not identify the cause of each
singleton. The first control also dropped arrivals. Retain the
current gather interval. A useful alternative would have to close a full
group promptly and reduce the number of actual observations.

### One comparison for already completed deliveries

`terminalRollB` at `278fd8900c9cd` used the same 40 s order on B with
statement and publisher accounting. After the actual Discovery winners
in one refresh group had settled, at most eight ready homes could submit
one comparison in the same microtask. Require one consumer, distinct
homes, independent guards and the exact settled position. Conflicts,
additional suffix work and unavailable proof take the ordinary path.
Do not wait for partners or combine domain commands.

| B arm      | Timely creates/s | Group calls / members / advanced | Share of paired calls saved¹ | Plan + execution ms per birth | Shared hits per birth |
| ---------- | ---------------: | -------------------------------: | ---------------------------: | ----------------------------: | --------------------: |
| Ordinary 1 |            57.88 |                        0 / 0 / 0 |                            0 |                         3.077 |                 130.2 |
| Grouped 2  |            59.68 |              384 / 1,434 / 1,431 |                       21.81% |                         2.853 |                 131.0 |
| Grouped 3  |            86.23 |              488 / 1,772 / 1,762 |                       18.42% |                         2.654 |                 137.3 |
| Ordinary 4 |            74.43 |                        0 / 0 / 0 |                            0 |                         3.864 |                 155.2 |

¹ Use `(advanced − group calls) / (2 × physical births)` as the
[dispatch comparison](models/creation_checkpoint.csv). The denominator
represents two terminal comparisons for each birth. Retries and existing
suffix coalescing make the observed ordinary count slightly different.
Across all four offers the seven consumer advances reconciled to the
original positions and all 11,175 mixed originals reached both targets
by 3.108 s. There were no dropped arrivals or wrong responses.

Planning and execution cover just the two statement families, including
all ordinary fallbacks. The 384 and 488 grouped calls incurred 392 and
491 plans respectively. The first comparison saved 1,047 calls but only
0.224 ms per original. Its worker backend CPU rose from 21.76 to 21.79 ms.
The second saved 1,274 calls while ordinary planning rose to 1.058 ms per
birth. Even the creation backend, which did not receive this change, went
from 20.65 to 19.18 CPU ms and 13.45 to 7.20 runnable wait ms. The second
pair cannot attribute the throughput change to grouped dispatch alone.
Test whether fewer independent writes can remove work that survives grouping.

Rebuild these counts from the retained native returns. The reducer checks
both observed statement rows and the corresponding publisher groups.

```sh
python3 -B models/creation_increment.py costCrossA="$E/costCrossA/data"
python3 -B models/creation_cohorts.py initial bindFirstC="$E/bindFirstC/data"
python3 -B models/creation_cohorts.py visitors burstMixB="$E/burstMixB/data"
python3 -B models/creation_cohorts.py checkpoint terminalRollB="$E/terminalRollB/data"
```

## Does the faster predicate give the writer enough time?

On A at `62ad8f5691ae6`, compare the ordinary population predicate
(`phaseCostA`) with the [keyed check](parallel-diagnosis.md#does-that-dependency-matter-without-a-forced-conflict)
in `pointCostA`. Each fresh deployment keeps four listeners, four writer
positions, 16 foreground database sessions, 18 worker sessions and the
two physical indexes. On the same growing database run 60 s each of 105
creates/s, 1,050 mixed arrivals/s, two controls of 945 reads/s and another
1,050 mixed arrivals/s. The controls preserve the requested Detail and ranked
journeys, including the destinations. They do not restore displaced successes.

Charge every writer permit through release. For the diagnostic only, bind
each application's client to its own database backend by private check
membership and namespace PID. Hold its scheduling counters open for that
lifetime. Charge one uninterrupted interval from submission to final ready
for overlapping queries. Count the initial grant and installation group
together. Use the listener role for requests and the delivery role for
workers. No partition, actor, SQL text or payload enters the aggregate.
Assign 600 ms bins by their end, bound each offer by the nearest starting
sample and its settled drain, and keep the sampling costs. A backend lost
in flight leaves its class unpriced. Its CPU remains in the machine totals.
These nested costs and application callbacks can overlap. In particular
the writer's database CPU includes account work before acquisition.

For runnable time only, separate all initial account checks. In a later B
run six such groups showed 127,566 ms of runnable increments across just
28.56 ms elapsed after the read controls. Smaller violations also occurred on
A. The counters cannot price those intervals. Preserve the raw account
increments, elapsed totals and number of inconsistent bins separately.
Do not infer the source of a delay from this counter. The
[reducer](models/command_service.py) rejects a CPU overrun in either
population or run plus wait above elapsed in the remaining groups.

| Run and arm | Timely creates/s | Aborts per original | Held ms | Writer PG CPU ms | Of which install ms | Writer PG runnable ms | Worker PG CPU ms | In-offer CPU pressure |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Phase, writes | 98.43 | 0.178 | 33.35 | 18.37 | 12.35 | 3.75 | 17.25 | 18.55% |
| Phase, mixed 1 | 83.68 | 0.078 | 47.53 | 18.37 | 12.35 | 11.15 | 18.19 | 45.53% |
| Phase, mixed 4 | 86.47 | 0.088 | 46.03 | 18.23 | 12.28 | 10.27 | 18.16 | 43.03% |
| Point, writes | 94.97 | 0.180 | 38.27 | 20.20 | 13.52 | 4.53 | 19.23 | 21.57% |
| Point, mixed 1 | 76.67 | 0.074 | 51.91 | 19.23 | 12.91 | 13.01 | 20.02 | 47.51% |
| Point, mixed 4 | 82.52 | 0.074 | 47.85 | 18.49 | 12.46 | 11.03 | 18.94 | 44.35% |

Times are per physical original, including failed attempts. Pressure is
the fraction of the in-offer sample interval with at least one runnable
task waiting. No interval recorded local CPU throttling. In the first
matched pair file refaults rose from 602 to 3,111, while memory pressure
remained below 0.1%. See the [raw totals](models/command_service.csv).

The prediction from C failed on A. Even granting each avoided retry the
cost of a whole average original would recover less than 0.7 occupied
ms per original in either mixed comparison. The first mixed window used
0.86 more writer PG CPU ms, 1.86 more writer runnable ms and 1.83 more
worker PG CPU ms. The first difference was already larger in the writes
control. The paired read prices stayed close. In the second mixed window
the respective increases were 0.26, 0.76 and 0.78 ms. This distinguishes
the narrow dependency removed on C from a change in the service price
of surviving work. Independent deployments cannot assign all those
differences to the predicate.

Subtract the adjacent read control's full CPU through drain before
dividing by physical births. At the same prices and perfect timeliness,
100/s would need the following cores including those reads.

| Mixed arm | Adjacent read cores | Incremental CPU ms | Cores at 100/s | Held ms above 40 |
| --- | ---: | ---: | ---: | ---: |
| Phase 1 | 3.948 | 60.23 | 9.97 | 7.53 |
| Phase 4 | 3.850 | 57.48 | 9.60 | 6.03 |
| Point 1 | 3.968 | 67.83 | 10.75 | 11.91 |
| Point 4 | 3.860 | 60.58 | 9.92 | 7.85 |

Keep the earlier [higher-price stress cases](#what-must-change-together-for-creation-to-reach-the-floor).
At 105/s the per-position budget falls to 38.10 ms. At 51.91 ms
and 100/s at least 5.19 positions are occupied on average, with no
allowance for bursts. A six-position experiment has to keep the new
price below 60 ms while serving all reads, funding every queue, and
settling every physical copy. Wider admission alone cannot meet the
target if that joint price rises too far.

The four mixed [windows](models/window_service.csv) delivered all 19,828
physical originals to both indexes on time. All 23 acknowledged
[public probes](models/public_discovery.csv) found both, with seven other
probes rejected at creation. All four windows failed the API requirement.
Every read control also had refusals. Count these explicitly in the
[visit balance](models/visit_balance.csv).

### Would retaining every database plan change the decision?

Repeat on B with an ordinary 105/s creation offer then two mixed windows.
Force generic plans for the private application and worker connections in
`planCostB` only. Compared with `phaseCostB`, whole CPU ms per physical
original including reads went from 92.84 to 88.23 and 86.59 to 89.29.
Permit ms went from 32.26 to 29.66 and 30.47 to 31.99. Refusals went
from 952 to 796 and 267 to 322. Keep normal plan selection.

Recompute with `python3 -B models/command_service.py NAME=RETURNED_DIRECTORY`
for each complete series. Use the same arguments to
`python3 -B models/rank_rebuilds.py` to count the [physical openings and
successful pairs](models/rank_rebuilds.csv) in the same offers.

## Can the whole service meet the floor at the same time?

Use three separate tests. With N active writers and measured ms per
physical creation H, require 100 H / 1,000 ≤ N for the mean alone.
Reprice the entire machine including rejected attempts and recovery.
Finally, trace arrivals minus successful completions over short intervals.
The waiting and active jobs have to fit in physical places, on their
original clocks. A quiet machine can still fail the last condition.

For the disposable `elasticPriceB` check, keep the ranked replacement
policy and the same private observations. Fund 48 active jobs split
9/9/24/6 across the two public entries, Search and creation, with 18
data connections split 4/4/4/6. Divide 256 waiting positions as
32/32/112/80. Allow up to 96 outstanding transfers from each entry
to each destination, retaining the original shared body limit.
Keep four bearer and four health permits, two funded returns and
18 worker sessions including 10 for relations. The
[64-position comparison](models/visit_balance.csv) remains a sensitivity.

Offer 101 creations/s, then 1,010 mixed, 909 reads twice, and 1,010
mixed. Each window lasts 60 s on one deployment with a growing population.
This offer leaves one percent for work completing after the window.
Keep the same absolute class floors, all public checks, no missed arrivals
and zero errors. Changing the offer and budget together tests feasibility.
It cannot isolate a speedup or establish single-A capacity.

| B mixed window | Timely Detail / Search / Create per s | Refused | Finished late | Held ms per physical original | In-offer cores | Both by 15 s | Matched probes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Before reads | 755.95 / 151.32 / 100.95 | 85 | 22 | 34.71 | 9.38 | 6,070 | 9/9 |
| After reads | 757.38 / 151.20 / 100.85 | 0 | 34 | 35.29 | 9.22 | 6,070 | 9/9 |

Both read offers passed. The second mixed offer passed with 6,051 timely
durable acknowledgements. The first failed. All 85 refused visits were
primary Detail arrivals in the first 400 ms. The creation-only offer
also lost 165 originals. [Physical delivery](models/window_service.csv)
finished within 2.123 and 2.108 s in the mixed offers. Remaining risks
include first use, sustained service without read controls and different
CPU prices on the target host. Score an independent deployment starting
with mixed traffic, including the first window.

### Is the first deficit also present in the next minute?

Remove the private PostgreSQL and permit observers. In `elasticServiceB`
keep the same deployment budgets. Offer three mixed minutes on one
installation, starting with no prior capacity offer. The harness captures
a [reference](../../../scripts/performance/native-capacity.mjs) from the
actual service before the first offer. This can exercise the read routes.
Measure first use separately. Each subsequent offer follows the previous
quiet samples and credential renewal.

| Minute | Timely Detail / Search / Create per s | 503 / missed / late | Search p95 / p99 ms | Create p95 / p99 ms | Both by 15 s |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 | 752.78 / 150.17 / 96.33 | 591 / 0 / 52 | 295 / 1,139 | 534 / 945 | 5,792 |
| 2 | 757.38 / 151.33 / 100.95 | 0 / 0 / 20 | 130 / 269 | 70 / 109 | 6,070 |
| 3 | 757.42 / 151.37 / 100.93 | 0 / 0 / 17 | 150 / 385 | 90 / 139 | 6,070 |

All [26 public probes](models/public_discovery.csv) found both physical
documents after a timely acknowledgement. In minute one all 303 Detail
refusals, including 25 destinations, started in the first two seconds.
Eleven First refusals started later. In the first five seconds 505
creations started and only 225 received valid replies. The optimistic
[two-second comparison](models/visit_balance.csv) still needs at least 78
more completions at an early cut even with unlimited places. The remaining
55 seconds include 42 more refused creations. The next two minutes passed
all throughput and error gates. Do not average away the first failure.
Separate the effect of a previously populated catalogue from conditioning
the application by running another real offer.

### Would a hundredfold speedup of the writer's entire database work suffice?

In the [failed A repeat](search-service.md#what-happens-when-the-next-publication-never-arrives),
count all CPU through drain, including interrupted calls. Take the
adjacent read control's bill in cores R. Divide the additional CPU by
all physical originals to obtain W ms per original. To favor a local
intervention, assign the writer **all** PostgreSQL time except completed
reader and publisher groups unambiguously inside the mixed interval.
Leave uncertain groups and backend background work in the allowance M.
Assume perfect timeliness. At frozen prices the projected cost at
100/s after a factor k reduction is `R + (W − M × (1 − 1/k)) / 10` cores.

| Last mixed offer | R | W ms | M ms | Cores at current / 100× / free writer PG | Missing timely Search visits vs control |
| --- | ---: | ---: | ---: | ---: | ---: |
| rosterCostA | 3.78 | 59.06 | 19.93 | 9.68 / 7.71 / 7.69 | 219 |
| elasticPriceA | 4.64 | 103.95 | 37.02 | 15.04 / 11.37 / 11.33 | 5,197 |
| elasticPriceB | 3.44 | 59.01 | 19.91 | 9.34 / 7.37 / 7.35 | 12 |

The stressed A offer already exceeds the 11-core budget with free writer
database work and thousands of absent Search completions. This rejects
a writer-only proposal at those prices. A change could still work by
removing repeated attempts, preserving connections or reducing several
owners' service costs at once. Measure that effect. The lower prices of
other offers leave a separate question of simultaneous availability,
especially on first use. A ceiling cannot guarantee sustained supply.

The [calculation](models/creation_increment.py) accepts
`--writer-limit series=directory` on the private observer returns.
The [two orders](models/writer_limit.csv) retain missed arrivals, lost
connections and changes in useful Search visits. This sensitivity uses
the whole machine bill even when writer replies fail to reconcile with
commits. Keep those runs out of per-permit estimates.

Account verification first competes for a data connection. The signed
Book queue then allows at most half of the shared waiting room, including
40 of the 80 places on the six-writer executor. The first stressed
minute interrupted 1,007 writer flights. Compare six and seven available
connections for six simultaneous writers. Measure the remaining deadline
at both queues and charge every refusal. Retain the same checks, permits,
physical publication and two-second request lifetime.

### Does an existing population cover the first burst?

On B at `083fd38a6e441`, install 3,500 ordinary signed background
Books before starting publication. This took 84.012 s plus 1.218 s for
statistics. Admit the reader after both physical checks and the named
view are ready. View preparation alone took 2,050.4 s. Keep this price
separate from the HTTP offers. Start the service with the same grants
as elasticServiceB and no private listener observations. The first
reference still exercises the application before timing.

| paidPopulationB | Timely Detail / Search / Create per s | Refused / late | Physical originals in both indexes by 15 s | Public probes |
| --- | ---: | ---: | ---: | ---: |
| First minute | 753.45 / 150.97 / 100.10 | 313 / 16 | 6,020 / 6,020 | 9/9 |
| Second minute | 757.37 / 151.37 / 100.93 | 0 / 20 | 6,071 / 6,071 | 10/10 |

The first minute reached all three rates and failed. Of the 313
[refusals](models/visit_balance.csv), 240 were direct Detail, 23 the
selected destination and 50 creation. 304 started in the first two
seconds. At 1.3 s the issuer had started 440 more original visits than
had finished successfully. Even 400 issuer positions would require
40 additional completions by then to preserve the arrivals without
refusals. Growing a queue could help only if the new enrollment also
lets the server complete more work. The observed stream of creation
replies alone would need at least 97 positions at one early cut.
Compare a different division of the waiting room with fixed grants,
connections and deadlines. Check adoption on the same population before
attributing a difference to the division.

### Does a catalogue grown online behave like a restored one?

Start the [capacity check](../../../services/kernel/test/performance/book-capacity.test.ts)
with `REZICS_CAPACITY_POPULATION=3500`. The default loads signed originals
before worker activation. Add `REZICS_CAPACITY_LIVE_WIDTH=4` to open the
worker, the first catalogue and the HTTP listener before adding those Books.
Use one to six active requests, each with a different writer. Both schedules
create the same Concept and 3,500 distinct revision-one Books through ordinary
authenticated commands. Keep the live setup on the same listener, pool,
worker and index generations as the following offers. Account for any
required repair before scoring. Keep setup receipts outside the arrival clock.

Record setup and publication in `population.json`. The setup clock starts
after the initial 24 Books and writer provisioning. For live intake report
the time until the listener is ready, HTTP response times including the
Concept, the complete write span and the total time to confirm the catalogue.
The [population check](../../../services/kernel/test/performance/support/signed-book-population.ts)
matches every ID and title in bounded batches against both physical copies.
Check their identities before and after, including the live Discovery release.
This proves the starting inventory. It cannot certify per-original freshness
during setup, public visibility under load or readiness after a restore.

In the initial live trials, `catalogueFirstB` took 48.70 s for the writes
and 290.87 s through preparation. `arrivalBudgetA` took 90.22 s and
532.58 s respectively. The earlier restored A series spent 1,805.49 s
in view preparation alone. These are different lifecycle operations on
different deployments. Charge a restore to recovery and new arrivals to the
running service. Neither substitutes for the other.

After the live A setup, only one complete Search succeeded in the first
90 seconds. There were 956 new PIT claims, 13,021 failed First calls and
34 failed continuations. The next offers delivered 873 and 1,954 complete
Search visits. All 13,155 originals met both physical deadlines. Only
two of eleven acknowledged public probes found both results in time.
Do not admit a service on the strength of a complete inventory alone.
Retain [the whole service result](product-serving.md#can-one-machine-sustain-the-product).

### Can account verification overlap a full executor?

At `e32b2080a9ccf` on C, keep six writers, one verifier, 48 Normal
grants, the same 256 waiting places and 19 data sessions. Entries and
Search each retain four sessions. In a disposable observer reserve one
of the creation pool's seven sessions idle for each six-session control.
Change the reservation only between drained arms. After offering 101
creations/s, offer 1,010 mixed visits/s four times, 40 s apiece.

| chargeC | Available sessions | Verification starts | Mean wait / service ms | Timely Create/s | Both in 15 s / births | Last publication bound, s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 6 | 4,048 | 10.956 / 3.836 | 84.60 | 1,222 / 3,393 | 27.19 |
| 2 | 7 | 4,047 | 0.059 / 1.586 | 92.05 | 611 / 3,713 | 38.77 |
| 3 | 7 | 4,047 | 0.155 / 1.673 | 86.43 | 588 / 3,513 | 41.99 |
| 4 | 6 | 4,035 | 47.919 / 7.309 | 80.53 | 458 / 3,270 | 60.10 |

Count wait from the first successful capacity check until entry on the
verification permit, before its second capacity check. Service includes
verification failures. Include setup and probes. Earlier refusals consume
no measured wait and still fail their visits. In arm four, 14 of 4,049
arrivals at this check never started verification. The two reductions in
conditional wait exceed 100×. The timely creation gains were 8.8% and
7.3%. Mean wait for promoted writers was 239 / 206 / 271 / 417 ms.
The fixed integer control's median thread CPU stayed within 3.96–3.98 ms.
Neither that observation nor the reversed order controls for population
growth or increasing storage waits. All four [offers](models/window_service.csv)
failed. Six committed originals in the third arm lacked corresponding
success replies and seven [acknowledged probes](models/public_discovery.csv)
across the offers missed the public deadline.

Fund one overlapping account checkout in the [explicit writer
allocation](../../../services/kernel/README.md). Keep a single shared pool,
the same Normal ceiling, preflight and per-original deadlines. Recheck
the effect on A with the ordinary service. Compare how many originals
reach **both** physical copies before increasing concurrency again.

### Which shortage survives the opening?

Run three separate deployments with four Subject listeners, 48 Normal
grants, 18 HTTP data sessions, six writers, 18 worker sessions including
ten for relations, 240 signing accounts and no private listener clocks.
Keep the same 1,010/s mixed offer for 60 seconds. The first offer follows
the ordinary reference. Each later offer retains the catalogue and waits
for settlement. The two population runs installed 3,500 extra originals
before publication. A used 96.591 s for the insertions, 1.246 s for
statistics and 2,151.548 s for view preparation.

| Series and minute | Timely Detail / Search / Create per s | First / Next / Create refusals | Missed starts | CPU cores during offer | CPU pressure, some |
| --- | ---: | ---: | ---: | ---: | ---: |
| openingSeatsB 1 | 756.53 / 151.30 / 98.43 | 0 / 0 / 148 | 0 | 9.60 | 26.0% |
| openingSeatsB 2 | 757.43 / 151.37 / 100.95 | 0 / 0 / 0 | 0 | 8.51 | 20.0% |
| openingSeatsB 3 | 757.42 / 151.32 / 100.88 | 0 / 0 / 0 | 0 | 9.46 | 25.7% |
| paidPopulationB 1 | 753.45 / 150.97 / 100.10 | 0 / 0 / 50 | 0 | 8.87 | 22.5% |
| paidPopulationB 2 | 757.37 / 151.37 / 100.93 | 0 / 0 / 0 | 0 | 8.53 | 20.5% |
| paidPopulationA 1 | 751.60 / 3.00 / 62.58 | 8,839 / 8 / 2,252 | 32 | 9.57 | 56.5% |
| paidPopulationA 2 | 757.40 / 21.77 / 64.25 | 7,761 / 9 / 2,135 | 0 | 9.57 | 57.0% |
| paidPopulationA 3 | 757.07 / 106.32 / 65.22 | 2,695 / 4 / 2,078 | 0 | 9.45 | 55.4% |

The [CPU bill](models/capacity_service.csv) includes the issuer and
engines. [Pressure](models/capacity_pressure.csv) counts wall time with
at least one runnable task waiting. A large percentage can coexist with
CPU service below a quota. These deployments differ in machine, growing
population and code. The percentages cannot identify the cause.

On B at `e32b2080a9ccf` use 112 places at **each** entry, 96 at Search
and 192 at creation. Of the first 204 refusals, 55 were Detail and one
was the destination. With the observed [departure times](models/visit_balance.csv)
the writer needs 37 extra completions to preserve its first five seconds
even with unlimited places and a two-second lifetime. After that it has
enough completions for this necessary condition yet refuses ten more
creations. Both later minutes passed. All 18,060 physical originals
settled in time and all 25 acknowledged probes succeeded.

On A at `cc2cf2f962883`, return to 32 / 112 / 80 like paidPopulationB.
This precedes the change to [replacement enrollment](search-service.md#what-happens-when-the-next-publication-never-arrives).
Even after giving away the first five seconds and starting empty each
time, the remaining writer deadlines still require **1,774, 1,814 and
1,759** more completions. All three minutes failed. All 11,725 physical
originals reached both indexes by 3.217 s, yet [six of ten acknowledged
probes](models/public_discovery.csv) failed the public check. Three other
probes never obtained a successful acknowledgement. Keep both clocks.
Compare completed First and Next pairs, opening attempts, work per
original and actual simultaneous service at the same funded limit.

At deployment the [HTTP host](../../../services/kernel/src/server-host.ts)
reads and verifies the stored base selected by Semantic setup before
admitting concurrent requests. The immutable body belongs to the same
bounded digest cache as a normal read. Startup cannot supply a later
request's active head or its local interpretation. This addresses
duplicate validation during the first wave. It has no predicted effect
on the sustained deficit above.

### Can a busy creation queue stop completing originals?

At `3e37908580255`, `openingGrantA` offers three mixed minutes at 1,010/s
with 240 signed writers and no additional population. Keep 48 permits,
19 HTTP data sessions split 4/4/4/7 and 112/112/96/192 waiting places.
The creation listener can put half its queue, Q = 96, ahead of its
active writers. At lifetime D = 2 s, a full room needs Q/D = 48
departures per second just to turn over before expiry, even with free
login and execution. If the oldest jobs start with less time than
execution needs, a shortfall can persist long after the burst.

Count [completed creation steps and occupied issuer places](models/writer_deadline.csv)
in the final 40 s. The [reducer](models/writer_deadline.py) integrates
actual client time across both cuts and counts finishes within each
two-second interval. Use the same inputs as `window_service.py`.

| A minute | Timely creations/s, whole minute | Last 40 s successful replies | Deadline replies per 2 s, min–max | Mean places in deadline replies | Whole machine cores during offer |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 | 0.92 | 4 | 92–97 | 96.17 | 5.47 |
| 2 | 4.15 | 2 | 95–97 | 96.59 | 5.79 |
| 3 | 64.08 | 3,225 | 0–1 | 0.05 | 9.21 |

These are client clocks. Admission expiry itself reports `overloaded`.
The `deadline_exceeded` population is consistent with starting work
too late. It cannot establish the width or location of a wait. All
4,284 physical creations reached both indexes within 15 s, but 20
probe creations were refused and only six of seven acknowledged probes
passed both public checks. All three offers failed.

Test reserving one quarter of the remaining lifetime at writer entry
for execution. A late promotion must skip the expired request without
spending an active slot. Expect more useful grants and completions
under pressure at a fixed active width. A change of error codes alone
earns nothing. Keep the third minute's capacity deficit separate.

On B, `coldRouteB` at `823c7654e701a` observes the cold workflows
with 3,500 additional Books. Time to readiness fell from 2,050.4 s
in `paidPopulationB` to 1,294.1 s following the change to bounded
continuation. This spans different builds. Of the next two mixed
minutes, the first refused 42 direct Details and seven selected
destinations in its first two seconds. The second passed at
757.42 / 151.20 / 100.87 per second. All 12,140 physical creations
and all 18 acknowledged probes passed their respective checks.
This observation does not qualify A or establish large-data capacity.

### What does another active writer buy?

Start at `3e37908580255` with the preceding budgets, 24 initial Books
and 240 signed writers. In a diagnostic build set the active ceiling
only when the writer is idle. Keep six permits and seven HTTP sessions
funded at creation, holding two sessions unused for the four-active
case. On A bracket the four mixed offers with 909 read visits/s.
On C start with a separate adaptive mixed offer. Keep 1,010 mixed
visits/s, including all failures. The [service bill](models/capacity_service.csv)
below divides total CPU through observed drain by **offered seconds**.
The [placement bill](models/writer_grants.csv) divides all active
writer time, including probes and failed attempts, by scheduled timely
durable acknowledgements. These clocks overlap.

| Host and seconds | Active limit | Timely Create/s | Paid ms per timely creation | Grants with ≤250 ms left | Connections ended in flight | CPU s per offered s | Both in 15 s / physical |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| A 45 | 6 | 47.82 | 127.72 | 897 | 592 | 9.67 | 2,272 / 2,272 |
| A 45 | 4 | 80.53 | 50.47 | 0 | 0 | 9.14 | 3,730 / 3,730 |
| A 45 | 4 | 82.49 | 49.29 | 15 | 0 | 9.04 | 3,821 / 3,821 |
| A 45 | 6 | 85.20 | 71.38 | 0 | 0 | 9.61 | 3,943 / 3,943 |
| C 40 | Adaptive | 29.68 | 71.99 | 1,317 | 786 | 7.94 | 1,193 / 1,193 |
| C 40 | 4 | 81.85 | 51.27 | 174 | 98 | 10.83 | 1,889 / 3,353 |
| C 40 | 6 | 98.03 | 57.00 | 0 | 0 | 11.67 | 866 / 4,009 |
| C 40 | 6 | 96.28 | 63.25 | 0 | 1 | 12.08 | 517 / 3,938 |
| C 40 | 4 | 53.15 | 78.64 | 652 | 454 | 9.32 | 1,298 / 2,202 |

On A's first mixed offer, only one of 122 original starts with ≤50 ms
left returned fresh. Of 787 with ≤200 ms left, 147 returned fresh.
The listener attached 711 backends. The following three offers needed
no new attachments. These are counters, without a per-connection join.
The two read offers passed. All 19 acknowledged probes passed, one
probe creation failed, and **every mixed offer failed**. At fixed prices
using either read control, the last six-writer offer needs 10.50–10.55
cores at 100/s. It still needs 11.38 ms less active time per timely
creation. Test changes to pressure and repeated work together.

On C the first six-writer offer fits 60 ms on average while still
refusing requests. The second missed 49 arrivals. Neither can pay
for both publications in time. Keep the complete [original outcomes](models/window_service.csv)
and [public probes](models/public_discovery.csv) with the
[grant reducer](models/writer_grants.py). Neither host isolates width
from the evolving catalogue or the state of its first mixed offer.

### Does leaving time for service prevent the collapse?

On C at `63e3a5fc8b5dc`, isolate one active writer to keep demand
above service. Keep both publishers, all permits, sessions, queue
limits, authentication and the 1,010/s offer. In a private comparison
hold five of the seven creation sessions idle. Toggle only the
promotion cutoff at idle boundaries. Each offer lasts 40 s.
Count [grant outcomes](models/writer_grants.csv) over the complete
interval to drain, with the original issuer and publication clocks.

| Cutoff | Timely creations | Physical originals | Grants with ≤50 ms left | Writer connections ended in flight | Attached | Paid ms per timely creation |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Original deadline | 96 | 101 | 1,831 | 1,280 | 1,806 | 437.58 |
| Leave ¼ | 1,127 | 1,178 | 0 | 0 | 2 | 36.86 |
| Leave ¼ | 1,076 | 1,135 | 0 | 1 | 1 | 38.58 |
| Original deadline | 123 | 145 | 1,836 | 1,212 | 1,823 | 341.31 |

Over equal time, timely responses rose from 219 to 2,203 (10.06×)
and native originals from 246 to 2,313 (9.40×). All 2,559 physical
originals met both deadlines. Each offer rejected six probe creations
and passed one acknowledged probe. There were still 5,772 scheduled
failures in the two changed offers. The preceding adaptive opening
failed 1,628 scheduled visits and one physical deadline. Keep the
bounded handoff. This result identifies a failure mode under saturation
and does not establish a speedup at the ordinary width.

Separately, `cutServiceB` at `e7fc4661c5a29` instrumented publication
with 3,500 additional Books. Readiness took 1,254.909 s. Its first
40-second mixed offer passed at 757.40 / 151.28 / 100.93 per second,
including both deadlines for 4,047 physical originals and all six
public probes. This predates the cutoff and uses a different host.

### Which offers passed?

The [database controls](shared-subject-journeys.md#capacity-controls)
passed on A. For the complete service, run
`python3 -B models/mixed_floors.py` from this directory. The
[reducer](models/mixed_floors.py) joins every mixed offer of at least
1,000 visits/s to its own physical and public records. It counts a
complete window only with native receipt evidence, the three timely
floors, zero errors or missed starts, both physical deadlines, stable
drain and a successful public observation for every attempted probe.
It reports late visits separately. They cannot contribute to the floors.
Series labels carry the host. Window numbers start at zero and include
any preceding controls.

Through `reserveA`, B cleared all three rate floors in 36 windows.
Eight also met the remaining checks. These included 46,537 physical
originals and 69 public probes. On the ordinary service in
`elasticServiceB`, the opening minute failed 591 scheduled visits. The
next **two consecutive minutes** served 757.38 / 151.33 / 100.95
and 757.42 / 151.37 / 100.93 timely visits/s. All 12,140 physical
originals reached both copies and all 18 probes succeeded. The other
six windows include instrumented deployments. None of the A or C
offers in that census reached all three floors. These are historical
measurements across different builds and catalogues. Neither the
fraction of passing windows nor the fastest window estimates reliability.

Through `counterpartA` the same [join](models/mixed_floors.py) finds
156 / 122 / 45 mixed windows at or above the offered floor on A / B / C.
B reached the rates in 40 and passed all checks in 12. Those 12 include
64,748 physical originals and 96 public probes. In `cohortCostB` at
`12c0c8a28b737` the first 45 s lost 185 scheduled visits. The following
four separately drained intervals passed in both directions of the read
comparison, with 18,211 originals, 27 probes and 100.51–100.93 timely
creations/s. No A or C window passed.

### How much of the original deficit is gone?

On A repeat the [earlier schedule](unified-capacity.md#price-the-whole-check)
with 400 issuer places, 100 accounts, 24 Books, both publishers and
durable PostgreSQL. Use 20 s each at 900 reads/s, 105 creations/s, then
120, 300 and 1,000 mixed visits/s. Compare the last window on each build.
The actor and Subject digests differ. The newer issuer also checks the
returned keyword and quantity. The newer service uses four listeners and
19 HTTP sessions in place of two and 40.

| A series and revision | Timely Detail / Search / Create per s | Missed starts / failed / late | Timely creates / physical / both within 15 s | Fixed mix/s |
| --- | --- | --- | --- | ---: |
| activeA `a58b684eaef3f` | 353.90 / 56.60 / 9.30 | 4,120 / 7,414 / 70 | 186 / 205 / 205 | 93.0 |
| counterpartA `e00406fd11f1b` | 749.35 / 131.80 / 78.85 | 0 / 670 / 130 | 1,577 / 1,678 / 1,678 | 788.5 |

The [fixed mix](models/window_service.csv) rose 8.48× across the two
deployments. All attempted visits started on the newer one. Both public
probes succeeded. Its 960 timely visits/s still fell short by 13 Detail,
364 Search and 423 Create responses. An exact 1,000/s offer
leaves no time margin for final requests that cross the cut. Subsequent
1,010/s trials allow that margin while retaining the same three floors.
This comparison measures the change across deployments. It cannot assign
the difference to any individual change or certify a tenfold improvement.

### What remains after the queue recovers?

In `reserveA` at `63e3a5fc8b5dc`, use the ordinary application on A with
six active creators, a seventh session for account work, two entry
listeners and one ranked listener. Start with 24 Books and 240 signing
accounts. Offer 1,010/s for three minutes scored separately with drain
between them. Compare the final 40 seconds of each minute with the
[original deadline failures](#can-a-busy-creation-queue-stop-completing-originals).

| Minute | Timely Detail / Search / Create per s | Scheduled failures | Create successes / deadline replies in last 40 s | CPU s through drain per offered s | Both within 15 s / physical | Publicly found / acknowledged / attempted |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 1 | 757.37 / 150.40 / 56.72 | 2,610 | 2,565 / 9 | 9.66 | 3,511 / 3,511 | 4 / 4 / 6 |
| 2 | 757.42 / 149.60 / 67.85 | 1,916 | 2,812 / 0 | 9.74 | 4,177 / 4,177 | 4 / 4 / 7 |
| 3 | 757.37 / 151.00 / 78.02 | 1,293 | 3,112 / 0 | 9.66 | 4,788 / 4,788 | 3 / 4 / 5 |

The [deadline ledger](models/writer_deadline.csv) retains earlier
refusals when there is insufficient time left to start. All three
minutes still failed. The first and third used almost the same
[total CPU](models/capacity_service.csv) to serve 3,403 and 4,681
timely scheduled creations. The difference cannot be attributed to
the cutoff from this sequence. The catalogue, connection and CPU
conditions can all change between offers.

The measurements separate two causes of low service. Granting
expiring requests can consume a full pool without returning useful
answers. The [one-writer reversal](#does-leaving-time-for-service-prevent-the-collapse)
isolates this feedback. In the [six-writer A control](#what-does-another-active-writer-buy)
with no interrupted creator connections, occupied time alone exceeded
the six-place budget by 11.38 ms per timely reply. Use the **same**
cohort to price attempts per useful original, CPU per attempt and
waiting while holding each place. More simultaneous work can increase
all three. The [whole machine](#would-a-hundredfold-speedup-of-the-writers-entire-database-work-suffice)
must also pay for readers and both deliveries. A change that only
frees seats cannot fix a saturated CPU, and one that only shortens
the wait after commit cannot restore an earlier missed reply.

### Which part of the writer gap survives matched offers?

At `12c0c8a28b737`, offer 1,010 visits/s with six active writers.
After two arrivals in 20 ms, a new Detail or ranked Search group could
gather for up to 20 ms. Keep the opening without gathering in the
[ledger](models/cohort_service.csv). It lost 28 creator flights on A
and one on C. B failed 185 visits.

Pool arms 1–4 separately. A and B ran 45 s each with gathering on, off,
off, on. C reversed the order at 40 s each. Charge the whole check
through stable drain per timely scheduled visit. Divide writer occupancy
by timely scheduled creations.

| Host | Timely visits | CPU ms/visit | Timely creations | Paid ms/creation | Both by 15 s / born |
| --- | --- | --- | --- | --- | --- |
| A | 179,009 | 9.58 | 15,528 | 70.48 | 15,933 / 15,933 |
| B | 181,664 | 9.64 | 18,143 | 41.69 | 18,211 / 18,211 |
| C | 158,002 | 11.34 | 13,756 | 68.47 | 2,604 / 14,014 |

A failed 2,264 visits and served fewer expensive creations. B passed
all four windows including 27 public probes. Neither lost a creator
flight. A lost eight Search flights and B lost two. C lost 44 creator
flights. Interrupted work stays in the machine bill. Phase times cover
completed flights in 600 ms bins assigned by end, excluding the initial
account check from writer timing.

Of A's 28.79 extra paid ms per creation, 2.37 were writer PostgreSQL
CPU, 13.63 runnable and 11.06 other flight time, leaving 1.74 ms.
Installation accounts for 65.6% of the runnable gap and 37.6% of
the paid gap. On C completed writer runnable time was 0.17 ms while
COMMIT elapsed was 30.44 ms. Its delivery failure needs separate study.

Gathering raised mean Detail members from 2.98 to 9.96 on A and 2.35 to
9.88 on B. Completed entry PostgreSQL CPU fell from 0.293 to 0.147 and
0.295 to 0.144 cores per offered second. Search moved from 0.771 to
0.783 on A and 0.832 to 0.789 on B. Retain [busy Detail gathering](../../../services/kernel/src/semantic/book-detail-publication.ts).
The joint switch cannot isolate its end-to-end effect.

Hold A's counts and other paid time fixed. Substituting B's installation
ms per flight at matching positions gives 56.18, 57.51, 61.84 and 64.47
paid ms per creation. At 100/s six places allow 60 ms. An installation
change alone must cut arm 4 from 27.64 to at most 15.79 ms per flight
at 4,316 flights for 3,703 timely replies. Recheck every window including
retries, full CPU, public visits and both deadlines.

Run `python3 -B models/cohort_service.py` with [writer grant](models/writer_grants.py)
arguments `NAME=RETURNED_DIRECTORY` for `cohortCostA`, `cohortCostB` and
`cohortCostC`.

### Why can a thousand visits still leave creation short?

Keep a complete [contribution](knowledge-change.md#how-much-work-must-a-replacement-remove)
as the unit of capacity. At `0c51104e248fd`, `isolatedA` arm 2 served
1,003.27 timely visits/s for 45 seconds. The three rates were 757.11,
151.16 and 95.00. The lower of the three proportional rates is 950/s.
Of 45,450 scheduled visits, 199 failed, 104 finished late and none missed
their start. All 4,351 physical originals reached both indexes within
6.026 s. All four public probes found both copies. The 4,275 timely
creations fell 225 short of the 4,500 required. The creation p95 and
p99 were 1,228.75 and 1,376 ms.

This is a diagnostic **control** arm with the earlier lock policy.
The 950/s is 10.22 times the earlier 93/s on A. Demand, duration,
population, workers, listener budgets and build changed. Keep the
[matched schedule](#how-much-of-the-original-deficit-is-gone) comparison
separate. This result cannot attribute a tenfold gain or establish the
launch rate. All 19,062 originals across the five offers met the physical
deadline. Three public creation probes were rejected and one of the 18
acknowledged probes failed to find both copies in time.

With `ceilingA` at `f07e49f019642`, transfer a Normal permit from each
entry listener to the creation listener and add two creation sessions.
This funds 8 + 8 + 24 + 8 Normal places and 4 + 4 + 4 + 9 sessions.
Park two creation clients while idle between offers to run the six-place
controls. The [observed widths](models/writer_grants.csv) were 6, 8, 6,
6 and 8. The eight-place arms cost 118.01 and 132.80 paid ms per timely
creation against a budget of 80. Search fell to 134.76 and 53.49/s.
The intermediate controls also failed at 87.30 and 94.89 ms against 60.
Retain the six-place allocation. More active creators could increase
completed work only if their combined cost fits the full service.

### What did the standalone progress read cost?

Compare only the [released reads](../../../services/kernel/src/events/README.md#shared-changes-at-discovery)
under the two commit policies. Enrollment, the signed transaction, receiver
effects and every durable advance keep their policies. The first diagnostic
on C wrapped the lock-only read in a transaction and rolled it back before
any application. This saved time inside the read but added two exchanges.
One of its 8,879 completed reads in arm 1 started outside the sampling
interval. The next comparison changed only the local setting within the
implicit transaction. Both publishers acknowledged the assignment before
each offer. All captured starts and completions reconcile on that comparison.

The [intake ledger](models/relay_intake.csv) includes the first use and
all unsuccessful offers. Sum the elapsed time of completed statements
through drain and divide by physical originals. Independent statements
overlap. COMMIT covers explicit worker commits. The last time column
excludes BEGIN, ROLLBACK, COMMIT and the two reads. It can include other
implicitly committed statements.

| Host, arm | Lock-only policy | Read ms | COMMIT ms | Other ms | Timely creates/s | Both within 15 s / physical |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| C 1 | Wait | 47.04 | 76.26 | 102.11 | 99.40 | 984 / 4,001 |
| C 2 | Local | 1.70 | 90.74 | 129.24 | 92.43 | 594 / 3,772 |
| C 3 | Local | 1.59 | 100.61 | 143.60 | 88.30 | 633 / 3,634 |
| C 4 | Wait | 67.05 | 98.89 | 148.19 | 81.00 | 376 / 3,355 |
| A 1 | Local | 3.44 | 18.28 | 83.56 | 72.93 | 3,387 / 3,387 |
| A 2 | Wait | 8.25 | 16.96 | 61.73 | 95.00 | 4,351 / 4,351 |
| A 3 | Wait | 9.50 | 19.55 | 65.90 | 91.84 | 4,240 / 4,240 |
| A 4 | Local | 3.88 | 23.35 | 72.07 | 88.13 | 4,029 / 4,029 |

On C the per-read cost fell from 20.73 and 22.69 ms to 0.70 and 0.68.
One interrupted worker flight in C4 remains unpriced. Other work took
longer as the catalogue grew. These clocks account for the remaining work
without establishing why its price changed. Keep the smaller lock-only
cost separate from the delivery decision. Earlier `lockReleaseC` arm 1
met the three API rates with zero failures. Only 1,345 of 4,044 originals
met the physical deadline and two of three probes found both copies.

Use `python3 -B models/relay_intake.py` with the [grant](models/writer_grants.py)
directory arguments for `lockReleaseC`, `isolatedC` and `isolatedA`. Through
these offers, [the full join](models/mixed_floors.py) covers 166 A, 123 B and
55 C offers. The 13 complete B windows cover 68,794 physical originals and
101 probes. They include `firstWitnessB`, a separate 40 s mixed check
after 1,410.552 s of preparation with 3,500 additional originals. No A or C
window passes all checks. The long preparation remains a separate cost.

### Does the check host withhold the missing service?

Keep the original service and issuer active together. Start on 24 Books
with 240 signed writers. Use four listeners with 4/4/4/7 data sessions,
9/9/24/6 Normal permits and 112/112/96/192 waiting places. Keep the
adaptive creator limit at six, 18 worker sessions including ten on the
relation side, one primary per physical destination and 256 MiB shared
buffers. Offer three minutes at 1,010/s and a fourth at 1,050/s, settling
between minutes. `launchPriceA` used `0d97b672f1bb0`. The two
`serviceCurve` runs at `5c041d1cf772f` add enclosing CPU observations.
The application is identical across these deployments.

| Offer     | Timely Detail / Search / Create per s | Failed / late | Both on time / physical | Last upper bound | Rejected probes / both found |
| --------- | ------------------------------------- | ------------- | ----------------------- | ---------------- | ---------------------------- |
| A opening | 757.23 / 151.07 / 71.58               | 1,688 / 119   | 4,379 / 4,379           | 2.123 s          | 3 / 5                        |
| A second  | 757.27 / 151.17 / 94.65               | 290 / 125     | 5,776 / 5,776           | 5.147 s          | 0 / 5                        |
| A third   | 757.17 / 151.20 / 95.63               | 222 / 138     | 5,845 / 5,845           | 6.140 s          | 0 / 6                        |
| A fourth  | 787.25 / 157.05 / 89.33               | 838 / 144     | 5,468 / 5,468           | 5.112 s          | 1 / 5                        |
| B opening | 757.20 / 151.32 / 94.60               | 380 / 33      | 5,689 / 5,689           | 3.077 s          | 0 / 8                        |
| B second  | 757.33 / 151.17 / 100.92              | 0 / 35        | 6,070 / 6,070           | 3.021 s          | 0 / 9                        |
| B third   | 757.38 / 151.13 / 100.88              | 0 / 36        | 6,070 / 6,070           | 3.140 s          | 0 / 9                        |
| B fourth  | 787.38 / 157.33 / 104.35              | 0 / 56        | 6,309 / 6,309           | 5.011 s          | 0 / 8                        |

All starts issued. All [accepted public probes](models/public_discovery.csv)
found both results. Each offer drained with zero wrong results. Count the
222 failures in A's third minute separately from its 138 late visits across
all routes. It delivered 5,738 timely original receipts, 262 short of the
floor. Its 1,004.00/s total supported **956.33/s** at the required proportions.
The [other A deployment](models/window_service.csv) reached 953.17/s in
its third minute. In the [first five seconds](models/visit_balance.csv)
of those minutes A completed 501 and 448 scheduled creations respectively.
All 222 and 239 refused creation requests started later. Cold service alone
cannot explain either deficit.

Run `python3 -B models/shared_cpu.py serviceCurveA2="$E/serviceCurveA2/data" serviceCurveB="$E/serviceCurveB/data"`.
The [sampler](../../../scripts/performance/native-capacity.mjs) reads the
known check parent and owned scopes. Keep the run's clock separate from
the enclosing [CPU bandwidth counters](https://docs.kernel.org/admin-guide/cgroup-v2.html#cpu).
Across the four [observed intervals](models/shared_cpu.csv) A's parent
reported throttling in 7 of 2,399 periods, 16,954 µs in total. The run
itself reported zero periods throttled. B's parent reported zero too.
Do not add the overlapping local counters or infer the wait of a specific
command from a group clock. Parent and child CPU reads can straddle work.
The residual on A varied from −0.00546 to +0.00009 cores.

A delivered 9.06–9.17 CPU seconds per second against an 11-core limit,
with at least one runnable task waiting for 48.2–50.6% of the time.
B delivered 9.38–9.81 against 15 with [CPU pressure](https://docs.kernel.org/accounting/psi.html)
of 25.2–28.1%. These counters give little reason to blame bandwidth
enforcement. They leave the cost of simultaneous work, changing processor
service and waits within the application open. Keep the hardware budget.
Check work removed per contribution and held time on the same offer.

### Would replacing the database driver repay its cost?

On the same B build, use four 30 s offers at 1,010/s. In `lanesB` arm
2 only, start sampling the six serving threads before the offer and
stop after drain. The common interval was 34.070 s. Sample Bun stacks
every 2 ms, classifying each by the first recognized module from the
leaf. Within each thread, weight each class by its share of samples
times that thread's running time from the scheduler. Divide by the
30 s of arrivals, including the extra time in the bill. This models
exposure to a change, with no assumption about recoverable work.

| Thread             | Samples | CPU cores | Driver and its packages | Kernel database wrappers |
| ------------------ | ------: | --------: | ----------------------: | -----------------------: |
| Both entries       |   4,345 |     0.387 |                   0.034 |                    0.007 |
| Ranked Search      |   6,383 |     0.541 |                   0.063 |                    0.017 |
| Creator            |   6,720 |     0.570 |                   0.128 |                    0.058 |
| Main publisher     |   4,132 |     0.319 |                   0.120 |                    0.015 |
| Relation publisher |   3,535 |     0.272 |                   0.105 |                    0.021 |

The 0.4505 and 0.1194 estimated driver and wrapper cores belong to
the 2.089 measured cores. A half-core saving by this route would need
to remove 87.7% of their combined price. Processing serialized data
overlaps these categories. The six threads exclude helpers, issuer,
database and engine. The profile itself can change the cost.
The profiled offer qualified along with the preceding and following
ones. The opening failed 171 visits. Retain the current driver.
Reopen that decision if a protocol replaces more work across both
ends of the connection or another deployment shows a larger share.

### Can an unrelated grant make the first contribution more expensive?

A worker that started with small stores could keep a plan that revisited
unrelated resources. On C the [single-boundary regression](../../../services/kernel/test/access/current-resource-role-subjects.test.ts)
visited 4,952 tuples across five Access stores for one opening ballot and
one expiring grant. At `5ec0f56486469` the native schema check and all seven
role index, subject and held-growth tests passed on B, including the
fewer-than-64 bound and the caller's unchanged planner setting. The
[worker](../../../services/kernel/src/access/README.md) prefers indexed
paths within its own scope. Keep checking examined rows as data grows.
Two sustained A offers had no sequential reads of those stores and still
lost creations. This fix bounds a particular source of wasted work.
The [ranked checkout trial](public-revisions.md#should-people-wait-for-the-next-ranked-reader)
also failed to address the whole creation deficit.
