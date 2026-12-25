# One knowledge change

Count an authorized change once, even when it affects many views. The unit
a member buys is an acknowledged durable original with its actual relations,
a recoverable result, and discovery in both physical indexes by the deadline.
A missed read, a missing receipt, stale disclosure or a growing delivery
backlog spoils the result. The [mixed gate](../../goals/performance.md) charges
all of those resources on the same machine.

## How much work must a replacement remove?

Follow the [product decision](product-serving.md#what-should-get-cheaper-as-the-index-grows).
Use `python3 -B models/contribution.py` here. The
[calculation](models/contribution.py) joins the [full offers](models/mixed_floors.py),
the [paid places](models/writer_grants.csv) and the
[completed database flights](models/cohort_service.csv). Each row retains the
observed pass decision, first use and lost contacts. Request a budget for both
100 timely originals/s and the more demanding 101/s offered. The latter prices
the full arrival stream without assigning any benefit to late finishes.

Count two different quantities for an interval of `s` seconds.

- **Work.** Let `W` be completed PostgreSQL CPU ms on the creation listener and
  both worker pools through drain. This includes other work in those pools.
  Divide by every physical original to describe work done and by timely signed
  acknowledgements `T` to price useful throughput. Holding the total observed CPU
  and the rest of the bill fixed gives a budget of `W / (s × target)`. The rest
  includes all application CPU, physical engine, two read paths, issuer and
  unassigned database work. Moving an operation to another pool still incurs
  its cost. Also show the sensitivity if *all* CPU scales per timely receipt.
  Neither assumption measures spare CPU or an incremental cost.
- **Time holding a place.** For six funded writers and total held milliseconds
  `H`, compare `H / T` with `6,000 / target`. A faster common operation can
  improve both clocks. Never add the savings. Removing a publisher statement
  earns no direct saving on this clock. A shorter wait under reduced contention
  needs its own observation.

In `cohortCostA` the four post-opening offers had no lost creator or worker
flights. The rest used 5.78–6.05 cores averaged over offered time, including
drain. At 101/s the following are **required savings per timely creation**
at those prices. The last columns ask what fraction of the initial installation
would need to disappear if it were the only change to paid time.

| Arm | Writer + receivers PG CPU ms per physical original | PG CPU ms per timely reply → budget | Paid ms to save | Saving only install CPU | Saving its CPU and half the proportional runnable wait | Saving the entire proportional elapsed span |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 20.36 + 18.78 | 40.08 → 36.21 | 7.20 | 51.8% | 36.4% | 25.1% |
| 2 | 21.16 + 19.89 | 42.19 → 35.28 | 12.51 | 85.8% | 58.1% | 39.5% |
| 3 | 20.81 + 20.12 | 42.01 → 36.21 | 10.59 | 73.8% | 50.6% | 34.5% |
| 4 | 22.02 + 20.76 | 43.91 → 35.78 | 14.40 | 94.9% | 65.2% | 44.7% |

Take arm 4. Even a free publisher at unchanged writer timing leaves 73.81 paid
ms. At unchanged prices a half-cost install saves 7.59 CPU ms against the
8.13 ms work deficit. Saving half of its entire elapsed span would meet the
time condition alone. With only half the proportional runnable recovery it
would save 11.05 paid ms. If 90% of the paid install work is eligible and
fallback costs nothing extra, this last model requires a 72.4% reduction
on that eligible work alone. At the release floor of 100/s the deficits
are 7.78 CPU ms and 13.81 paid ms.

First use is a separate decision. The opening arm lost 28 creator contacts
and needed 42.15 fewer paid ms at 101/s. Even the measured 43.36 ms install
span barely covers that deficit in an impossible free installation. Retain
the failures. Rehearse service readiness, first use and recovery separately.
The four complete B offers show that the contract is achievable on that
host with the existing design. A different time price, worker backlog or
public failure can invalidate the transfer to A. A cheap steady average
cannot establish on-time publication, public visibility or the arrival burst.

### Can the foreground borrow the publication window?

For each offer, measure the highest CPU seconds per second on the
first span at least 15 s long from each sample still inside that offer.
Call the maximum `K`. It describes observed service on overlapping spans.
It cannot bound the hardware or establish that the service was available
on demand. Charge a physical original for each arrival. This deliberately
grants every physical original a timely reply.

Let `P` be both worker pools' completed PG CPU per physical original
through drain multiplied by 101 originals/s. Price the creator PG pool
the same way. Keep all other work at its observed rate during the offer
and give that other work a free drain. Call the sum `S`. For a second
price include all remaining work through drain over the offer duration.
Neither calculation adds an inner PG counter to a bill that includes it.
Use `defer_publication` in [the model](models/contribution.py).

| Sustained A offer | K | S | All other work through drain | P | Hypothetical oldest waiting age after 45 s | When it reaches 15 s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 9.33 | 9.60 | 9.74 | 1.90 | 6.32 s | 106.80 s |
| 2 | 9.54 | 10.03 | 10.19 | 2.01 | 11.16 s | 60.48 s |
| 3 | 9.46 | 9.91 | 10.04 | 2.03 | 9.93 s | 67.95 s |
| 4 | 9.45 | 10.06 | 10.18 | 2.10 | 13.07 s | 51.64 s |

Suppose the foreground gets its full price immediately. Only worker
database work can wait. Give it uniform arrivals, first-in first-out
service, perfect utilization and zero other latency. With `0 < S − K ≤ P`,
the queue gains `S − K` CPU seconds per second. At time `t` the oldest
unfinished item is `t × (S − K) / P` seconds old. If the gap exceeds
`P` even the foreground cannot fit. A nonpositive gap leaves actual
scheduling, acknowledgement and publication unproved.

This is a sensitivity at the desired rate. The original A offers
created fewer Books and met the two physical deadlines. B's four
passing sustained offers fit both prices. Its failed opening also
fits the more favorable price. For launch, **remove work per
accepted contribution** and demonstrate stable service through
the first burst and a continuous offer beyond the predicted debt
horizon. Preserve all existing deadlines and check recovery.

### Pricing a different first revision

Replacing the original can change **both** opening and installation. Let
`P` and `Q` be all their completed CPU and runnable ms respectively and
`B` the physical originals. Include every opening even if no install
followed. The four sustained A offers had 4,888 / 4,888, 4,454 / 4,451,
4,548 / 4,547 and 4,319 / 4,316 openings / installs. Keep interrupted
offers in the ledger and leave their replacement cells empty.

If cutting one CPU ms also recovers a fraction `r` of its proportional
runnable delay, the CPU saving per timely reply must reach
`S = max(work deficit, paid deficit / (1 + r × Q/P))`. With eligible
share `e` of births and costs, and `a` attempts per eligible birth, at
most `(P − S × T / e) / (a × B)` CPU ms remain per attempt. This must
pay for every new check. It assumes unchanged timely yield per physical
original, zero extra dispatch and no cost elsewhere. A negative result
rules out the substitution under those assumptions.

| Sustained A offer at 101/s | Current CPU ms per install including all openings | S | Limit with current attempt count | Limit with 1.03 attempts per birth |
| --- | ---: | ---: | ---: | ---: |
| 1 | 14.17 | 5.08 | 9.43 | 10.65 |
| 2 | 15.06 | 8.50 | 7.00 | 7.74 |
| 3 | 14.95 | 7.27 | 7.99 | 8.77 |
| 4 | 15.75 | 9.92 | 6.30 | 6.94 |

Use `replacement` in [contribution.py](models/contribution.py) to vary
the assumptions. The table uses 90% coverage and half the proportional
runnable recovery. At 1.03 attempts, the last envelope varies from
2.23 ms with no runnable recovery to 8.82 ms with full recovery. At the
100/s floor the middle estimate rises to 7.37 ms. A design counting on
fewer attempts or more scheduling relief has to demonstrate them under
concurrent delivery. A separate saving in the worker pools can lower
the work deficit while leaving the paid deficit intact.

### Can the first assertion own its serving key?

In a disposable database at `d410a748bce90`, replace the initial Subject
body of a signed command. Keep its authenticated actor, actual creation
authorization and grants, Home fence, live keyword lookup, write basis,
receipt, three ordered events, four History locators, serializable retry
and synchronous commit. The treatment changes the creation witness to
the just-inserted private record. Neither arm mounts the HTTP admission
and rate path or runs the physical publishers. This tests the price of
the design **before** full equivalence.

The first assertion owns its slot, value, Source address and initial
selection. Index the actual selected relationship. Bind all three
members to one sealed revision with a digest over their ordered keys.
At commit verify the current basis, epoch and position, 23 role addresses
over 12 keys, the receipt, the link and Page event operands, and the four
independent locator dispositions. Check each new label and keyword again
after commit. Replay a signed receipt. Replace one label by writing one
successor and advancing its selection. Reject a stale update, minimize
the original label while retaining the replacement, then minimize that
replacement without reviving the original. These last transitions use
the private selection rules. They do not certify the product lifecycle.

The treatment still owes the native Identity group and gate, actual
Page effects, operational erasure and custody, the real holder, moving
owners, ordinary edits, denials and both physical deliveries. Its copy
records and role enumeration test addressability. They cannot authorize
production actions. Retain the normal path for all real writes.

Use 16 actors. Pair distinct keys with the same actual Home for each
actor and ordinal. Use one English label, a keyword and a word count.
Warm both commands, measure 128 originals per arm at widths one and six,
then reverse both orders. Each series verifies all 512 measured originals
on each side. The attempt denominator counts each original and every
reported contention retry. An additional receipt observation, waiting
for a writable Home or an early abort can change the work in that unit.
The [prices](models/initial_revision.csv) cover whole blocks on a growing
database. Engine CPU includes background work. Time for the block is
distinct from a request percentile.

On C without a seeded population, the one-writer PostgreSQL price fell
from 9.92 to 6.26 ms per original and from 9.80 to 6.31 in reverse.
No contention retries occurred. With six writers the two comparisons
were 28.63 → 15.49 and 22.47 → 11.28 ms. The 128 originals required
148 → 146 and 115 → 72 retries. The two treatment prices per attempt
were much closer at 7.24 and 7.22 ms. In the second comparison the
block took 1.194 → 1.078 s and p95 rose from 134 to 169 ms. Reducing
CPU and WAL alone gives no guarantee of prompt creation.

On A first insert 3,500 signed Books through the ordinary route and
3,500 separate initial revisions through the private command. Analyze
the populated database. Both sides share the same Core tables.

| A, ordinary → private | PG CPU ms per original | Retries per block | Block ms | p95 ms |
| --- | ---: | ---: | ---: | ---: |
| One, forward | 17.67 → 10.50 | 0 → 0 | 3,086 → 2,249 | 28.7 → 23.2 |
| Six, forward | 27.20 → 12.27 | 35 → 28 | 880 → 550 | 97.7 → 47.6 |
| Six, reverse | 16.94 → 9.59 | 27 → 16 | 588 → 408 | 47.7 → 31.3 |
| One, reverse | 14.89 → 10.98 | 0 → 0 | 2,622 → 2,306 | 26.8 → 24.0 |

**Do not replace the writer on these results.** A new first revision
can own a directly usable selection. Its price without all the obligations
still lacks a margin in both orders. At six writers the block speedups
were 1.60× and 1.44×. In reverse the ordinary command got cheaper faster
than the treatment did. A direct comparison of the last treatment price
to the first control would misstate the change.

Run [initial_revision.py](models/initial_revision.py) for the price
transfer. With `typedFirstC=LOG typedPopA=LOG` it rebuilds the ledger.
For whole PG prices per attempt `U` and `V`, suppose both contain the same
unchanged cost `K`. Transfer only the ratio `(V − K) / (U − K)` to the
opening and installation. For the 6.94 / 15.75 limit, the six-writer
blocks require at least 1.18 and 4.22 ms of common cost respectively
before paying for any missing owner. Mixed A offer 4 spent 3.64 ms per
installation on other creator PG work. Of this, 3,802
[HTTP rate checks](../../../services/kernel/src/access/write-rate-counter.sql)
cost 1,558 PG CPU ms over 4,316 installations. Neither private command
performed that check. Exclude its 0.361 ms from the credit while keeping
the cost in the mixed service. Even granting both private commands all
the remaining 3.28 ms gives 5.92 and 7.72 ms per affected attempt. At
1.03 attempts per original the resulting margins are +1.02 and −0.78 ms.
At each treatment's observed retry frequency both miss the allowance
by 0.05 and 1.36 ms respectively. This sensitivity depends on transfer of relative
costs between different workloads. It cannot prove a physical lower bound.

The existing Identity birth requires the actual Subject, Revision, mapping,
gate and original. Page guards protect the initial changes. The holder
resolves through the erasure original and Fact. A parallel copy cannot
serve these readers. Reopen this implementation only with a credible
reduction across these obligations and a paid path through first edit,
transfer, withdrawal and both publication lanes. Keep independent checks
for an uncertain delivery even when the original itself is unchanged.

## Which work must multiply?

A Subject and a post are distinct kinds of knowledge. Their versions,
language choices, permissions and links belong to their respective owners.
One chapter used by several Books can require several changes to membership
and order while retaining one version of the post. The same distinction
applies to a new review of software or a changed classification referenced
by many pages. Count independent effects by the facts that changed and the
destinations that must observe them. A receiver confirming a delivery does
not by itself establish another fact for every reader.

Track three quantities independently.

1. The number of original commits, ordered positions and event slots.
   Only sequence zero starts a position. The remaining event IDs in a
   position still matter to replay.
2. The work to settle each destination. A durable private witness,
   a compare-and-set on progress and a physical index update have
   different prices. Several positions can advance in one transaction.
3. The foreground occupancy, CPU through complete delivery and oldest
   unfinished publication. These include duplicate work and failed attempts.
   Concurrency can shorten the foreground path while increasing the bill.

[Native observations](models/origin_work.csv) for Home A, 60 seconds at
1,000 attempted journeys/s, reconciled 3,002 committed Subjects with
16,749 event slots in 10,233 positions.

| Head of the position           | Count | Question for the receiver                                                       |
| ------------------------------ | ----: | ------------------------------------------------------------------------------- |
| Subject created                | 3,002 | Which facts and ordered identities already exist?                               |
| Semantic links projected       | 3,715 | Did a holder merely acknowledge installation or did another destination change? |
| Subject page work committed    |   512 | What still needs an independent composition delivery?                           |
| Search identity writer changed | 3,004 | Was there a new ownership transition or a confirmed dispatch?                   |
| Other                          |     0 | Is this still the population being modeled?                                     |

Seven consumers each advanced by 10,233 positions. That is 71,631
logical advances. Physical transaction and row counts come from native
counters. Neither the number of events nor the distance traversed says
how many commits, WAL writes, flushes or CPUs were required.

## Replace repeated announcements with private settlement

Use the [validated original](../../../services/kernel/src/semantic/subject-birth-original.ts)
where its bounded shape and live owner state allow it. Reuse the exact
ordered event IDs. The first receiver may deliver related items in one
operation. Each receiver still owns its eligibility decision, authority,
predecessor, failure recovery and erasure. A private settlement must bind
to the delivery it can prove. It cannot represent a new global log position.
Unknown commit outcomes require a read of the matching durable witness.
A missing or conflicting witness is insufficient to report success.

For N births and P positions, let H count qualifying source-holder
settlements and S count qualifying Search confirmations that actually
avoid a new position. Count at most one of each per birth in this model.
Preserve target deliveries, page work, ownership changes, repairs,
and every change outside this case. Holding those other counts fixed gives

```text
positions per birth = (P - H - S) / N
advances saved = (H + S) × number of fully following consumers
```

Even perfect coverage would leave 4,229 positions or 1.409 per birth,
down from 3.409. The upper ratio on this counter is 2.42. Batch packing
and races can change the other counts. Reconcile each component again
after implementation. This arithmetic gives no speedup on the foreground
path unless removing the work also relieves a shared bottleneck.

## What limits useful concurrency?

For U average occupied writer sessions and T milliseconds of occupied
service per timely creation, throughput is 1,000 U / T. Include failed
and retried work in the numerator of T. Increasing the limit only helps
if occupancy rises faster than the price. Home A held 3.174 sessions at
a price of 63.91 ms per timely creation. Delivering 100/s at the same
occupancy requires at most 31.74 ms. Even four continuously busy sessions
would need 40 ms. The clean observed service alone was 48.47 ms.
The [command breakdown](command-boundary.md) already includes pipelining
and the [parallel controls](parallel-creation.md) already share work.

There is a second constraint. At eight or more resident cores the writer
can wait for a busy application thread, a database process, another
transaction or durable storage. Replacing a round trip by more SQL on an
already busy backend may move a wait without changing the limit. Evaluate
each intervention against both occupied time and the machine-wide CPU
budget. Use complete fixed-proportion journeys and check each operation,
late responses, wrong answers, offered load and publication tails.

## Discriminating experiments

- Hold the relays at an idle boundary, charge the entire offer to the
  live foreground including idle workers, confirm zero advances, release
  all relays and follow the same real originals through complete delivery.
  Include an active control in each order. This is a counterfactual for
  contention and deferred cost. It is ineligible for the capacity gate.
- Keep two read event loops and their shared-port distribution. Move
  original submission to an independent event loop while holding total
  sessions, admission, authentication, storage and index work fixed.
  Check whether a clean commit becomes cheaper, retries fall and reads
  recover. Separately addressed diagnostic traffic requires a subsequent
  integrated public-path test.
- Run each durable settlement change against the ordinary path and
  measure coverage, private work, retained positions, both physical
  deliveries, replay, dismissal on withdrawal and processing through
  drain. Compare the joint path for interactions. A measured gain on
  an intermediate counter has to survive the complete mixed offer.

## Reproduction

Pass named returned capacity directories to the [reducer](models/origin_work.py).
It checks the original cohort, reports incomplete consumer distances,
and rejects a paused arm with observed advances. CPU samples bracket
the issuer interval approximately. Keep both sampling errors and the
extra recovery interval. The client backend WAL fields refer to
cumulative timed operations at close and drain. Empty fields predate
that observer.

```sh
python3 -B models/origin_work.py homeA="$E/homeA/data"
```

## Can the foreground sustain 105 arrivals/s without delivery?

On B with two HTTP listeners and the Home A session allocation, use 240
signed writers at 65/s for 30 seconds. Then offer 105/s for four 30 s
windows. Use the same running processes and database throughout.
DebtB instrumented the [relay lifecycle](../../../services/kernel/src/events/relays.ts)
at `68702a6257cd0`. Before every offer send a monotonically numbered mode
to each scheduler, including the separate relation worker. For the
stopped mode await pause and idle for every participant. Require the seven
names and matching acknowledgements, then wait 1.5 s in every mode.
Keep all other services online. After the issuer and close census, release
every participant. Continue the original publication observer and wait
for two quiet samples before the next offer. The intervention is confined
to the disposable trial. No public configuration allows this pause.

| Order | Timely/s | Failed / late | p95 ms | Clean / all checkout ms per 201 | Retries per 201 | Both within 15 s | Last bound s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Active | 76.20 | 860 / 4 | 618.75 | 20.72 / 28.57 | 0.524 | 2,290 / 2,290 | 3.030 |
| Stopped | 104.97 | 0 / 1 | 28 | 15.87 / 16.27 | 0.045 | 66 / 3,150 | 42.382 |
| Stopped | 104.97 | 0 / 1 | 27 | 16.03 / 16.31 | 0.031 | 62 / 3,150 | 42.243 |
| Active | 102.57 | 69 / 4 | 187 | 23.09 / 26.82 | 0.236 | 3,081 / 3,081 | 6.343 |

Both stopped closes had exactly 3,150 positions and zero progress across
all consumers. All seven caught up through 12,413 and 12,669 positions
respectively, including the extra work produced during recovery. No
issued request gave a wrong result. The first and last active offers
differed by 26.37 timely responses/s. This is a growing database on a
different host from A. Neither the latency ratio nor that difference
isolates a product speedup. The second active arm reached higher throughput
with a **slower** clean checkout. Its retry premium fell from 7.57 to
3.72 ms and occupied sessions rose from 2.18 to 2.75.

| Order | Offer + recovery CPU ms per birth | PostgreSQL share ms | Client backend WAL syncs at close / through recovery | Tuple changes at close / through recovery |
| --- | ---: | ---: | ---: | ---: |
| Active | 79.53 + 1.86 | 46.53 | 10.02 / 10.35 | 193.83 / 196.34 |
| Stopped | 24.81 + 41.47 | 40.39 | 1.72 / 12.54 | 89.81 / 169.75 |
| Stopped | 24.78 + 41.97 | 41.48 | 1.74 / 12.56 | 87.66 / 166.58 |
| Active | 69.84 + 3.01 | 45.69 | 7.41 / 8.04 | 172.06 / 176.62 |

The [delivery accounting](models/delivery_cost.csv) checks the actual
receiver set and distances against the requested stop. The CPU split is
at the nearest whole sample to offer end. Both stopped windows have a
sample within 32 ms of the boundary. Release came 163 and 196 ms after
the planned end. Recovery includes idle observation, competing services
and consolidation. Cumulative database statistics can arrive later than
the tuple changes. Include failed attempts, grouped flushes and all other
users of the database in the denominators. In particular the host-wide
number of syncs cannot be multiplied by the latency of one writer's commit.

Even granting the stopped foreground price, the complete path still
required 66.28 and 66.75 CPU ms per original. At 100/s that would consume
6.63 to 6.68 cores **before** any Detail or ranked read traffic. Recovery
after releasing the stopped schedulers ran for 33.49 and 32.68 seconds.
Blindly alternating phases could not sustain the offer or respect the
publication window. Reduce delivered work and interactions under load.
Measure the original and the subsequent effects separately. Shortening
only the acknowledgement would hide the larger cost.

```sh
python3 -B models/delivery_cost.py debtB="$E/debtB/data"
```

## Can a dedicated executor insulate creation?

If reading stole most of the command thread's turn, removing all reads from
that thread should keep clean service near its write-only price. On A route
real creation requests to a third listener with four data connections, four
active permits and twelve waiting places. Keep two read listeners with
four Detail and two Search connections, fourteen active and ten waiting each.
Keep the aggregate health, bearer, data, active and queue limits and 18 worker
sessions with seven on relations. Each listener receives its own real HTTP
requests. The load generator chooses the endpoint. This diagnostic excludes
the cost of public routing and changes the distribution of waiting space.

| A, 60 s | Timely Detail / Search / creation per second | Clean writer ms | Creation p95 ms | Failed / late | Both within 15 s |
| --- | --- | ---: | ---: | ---: | ---: |
| Home, 105 writes | — / — / 81.82 | 26.41 | 389 | 1,374 / 17 | 4,926 / 4,926 |
| Distinct, 105 writes | — / — / 88.45 | 26.45 | 161 | 988 / 5 | 5,312 / 5,312 |
| Home, 1,000 mixed | 722.62 / 141.08 / 49.67 | 48.47 | 691 | 5,153 / 45 | 3,002 / 3,002 |
| Distinct, 1,000 mixed | 650.67 / 116.07 / 48.55 | 50.73 | 356 | 11,035 / 48 | 2,927 / 2,927 |

The [third listener](models/listener_service.csv) held zero read checkouts
and the first two received zero creates. The mixed offer still nearly
doubled clean occupancy. With 1,077 retries and the cost of refusals the
third listener occupied 3.267 sessions at 66.97 ms per created original.
Clean work alone exceeded the four-session budget for 100/s. The shorter
p95 coexisted with fewer [timely completions](models/window_service.csv).
The writer still shared the database, CPUs and storage. From 105 writes to
mixed traffic [CPU pressure](models/capacity_pressure.csv) rose from 21.46%
to 48.91% while memory pressure stayed below 0.04% and I/O pressure rose
from 4.04% to 4.35%. These observations leave the writer's precise wait
source unresolved.

At 5,552 denied [read entries](models/admission_room.csv) Search occupied
61,124 of 77,728 observed active places. Of those Search observations,
21,921 had already opened a point in time on a live request and 2,651
had opened one on a member that had left. These are repeated samples of
holders at refusal. Across the two mixed offers the [actual opening count](models/rank_service.csv)
rose from 112 to 243 and reused visits fell from 16,477 to 13,474. Occupied
Search connections outside reuse rose from 0.825 to 1.483. A dedicated
writer does not remove a single one of those openings. Measure whether
paying for each distinct rank cut once can prevent this amplification.
Keep the current deployment while diagnosing the shared work.

## How many times does a visitor pay for the same cut?

TriC grouped visitors by operation. Route standalone and selected Detail
to two listeners, First and signed Next to a third, and creation to a
fourth. Keep four data connections, one bearer and one health permit per
listener. Each has its own shared pool. Reserve 6, 6, 16 and 4 active
permits, 4, 4, 14 and 10 waiting places and both funded returns for Search.
The [settings column](models/window_service.csv) records the outer
`separate` request. This disposable launcher overrode it inside each
listener. This trial included private Search confirmation and ordinary
Links installation. There was no change to the enrollment of individual
visitors. Separate loopback URLs omit ingress routing cost.

| C, 30 s in order | Timely Detail / Search / creation per second | Failed / late | Both within 15 s | Last upper bound, s |
| --- | --- | ---: | ---: | ---: |
| 750 Detail | 742.57 / — / — | 222 / 1 | — | — |
| 150 rankings | — / 149.27 / — | 18 / 4 | — | — |
| 105 writes | — / — / 37.13 | 2,030 / 6 | 1,120 / 1,120 | 8.708 |
| 600 mixed | 449.83 / 89.03 / 49.50 | 340 / 9 | 1,492 / 1,492 | 12.165 |
| 1,000 mixed | 749.43 / 149.77 / 64.63 | 1,070 / 15 | 652 / 1,949 | 27.140 |

In the final offer [one listener](models/listener_service.csv) ran all
Search visits. Of [9,000 successful page responses less three Next](models/admission_tails.csv),
8,887 reused a complete cut, with 3,663 [physical payments](models/rank_service.csv),
21 point-in-time openings and 14 seals. The successful complete journey
p95 was 92 ms. All 14 refused ordinary read entries with a full queue
saw six read holders and zero Search holders. No arrival was missed and
no wrong body passed. Among 1,939 timely creation receipts only 649 had
both publications on time. The resulting fixed mix was **216.33/s**.
The offer used 8.51 cores. Closing the original population took another
47.8 seconds of observation including drain. Isolating Search can coincide
with strong read throughput while masking a large delivery deficit.
Recheck on A with both receipts, the same duration, control and complete
public path before adopting the placement.

## Why did idle ranked requests return 503?

The first controls on A and B failed before the issuer opened a window.
The engine returned results. Presentation lacked a Links checkpoint.
The two schedulers completed about 192 database transactions/s each over
the final forty idle seconds. The commits measured receipt rechecks.
A progress update after those transactions was failing in the application.

On B, keep the same 24 reference Books and six accounts, sample relay outcomes
and inspect the owner, predecessor and receipt counts at 3.9 s intervals.
With the relation sampler statically imported into the Bun worker entry
module, both attempts exhausted their 2,048 outcome samples. All 4,096
failures came from reading the first prepared statement in
[checkpoint comparison](../../../services/kernel/src/events/scheduled-checkpoints.ts).
Of these, 3,927 came from a scheduled completion and 169 from checking
an unaffected snapshot. Four ranking requests failed with `semantic_not_ready`.
The native query was never submitted. A lower SQL error rate could not
have detected the problem.

The preload imported the comparison implementation for its current
owner label. The static module graph linked the SQL dependency before
the worker's own SQL loader was installed. Change just that import to
`await import(...)` after registration. The first two progress probes
caught up. At the third, a fresh head had advanced one position beyond
one observed checkpoint. All 274 sampled batches returned a read result.
Both rankings returned 200. All 70 creations across seven seconds at
10/s reached the two indexes within 2.040 s. This identifies a defect in
the instrumentation. Neither failed launch estimates the price of a
private holder.

The [sampler](../../../services/kernel/test/performance/support/native-publisher.mjs)
now reads a [context with no SQL dependency](../../../services/kernel/src/events/relay-context.ts).
The [startup check](../../../services/kernel/test/performance/support/product-restoration.ts)
also requires actual Links progress under the existing deadline. It
cannot write that progress. Keep the mounted reference requests and
the ordinary fail-closed presentation check.

## One public address

AddressA used the four-worker [Subject placement](../../../services/kernel/src/http/subject-dispatch.ts)
at `535576714f0c2` with the four ordinary Links source files from
`08cc48719ad39` and a bounded cold reference diagnostic. This comparison
kept the private Search confirmation. It included transfer and parsing
on the public path, 16 HTTP data sessions, 18 worker sessions including
seven for relations, 240 signed writers, active publication, 256 MiB of
shared buffers and the same authorization for every turn. All offers
lasted 60 s in order on one database.

| Offer/s | Timely Detail / Search / creation per second | Failed / late | Dual delivery by 15 s | Last bound, s | Fixed mix/s |
| --- | --- | ---: | ---: | ---: | ---: |
| 750 Detail | 744.78 / — / — | 312 / 1 | — | — | — |
| 150 Search | — / 149.17 / — | 45 / 5 | — | — | — |
| 105 creation | — / — / 55.72 | 2,951 / 6 | 3,349 / 3,349 | 3.084 | — |
| 1,000 mixed | 740.13 / 146.40 / 61.60 | 3,079 / 33 | 3,709 / 3,709 | 3.091 | 616.00 |
| 1,050 mixed | 774.82 / 154.47 / 59.67 | 3,632 / 31 | 3,594 / 3,594 | 2.162 | 596.67 |

Every [offer](models/window_service.csv) failed the issuer check. There
were no missed starts or wrong bodies. Five and four individual visibility
probes failed in the two mixed offers. Keep these distinct from the full
physical census. At 1,050 the two read rates exceeded the required minima
but 988.95 total timely visits only bought 596.67/s of the required mix.

At 1,000 there were 9,292 [durable positions](models/origin_work.csv)
including 4,640 Links and 943 Page updates. All 3,709 confirmations
were private. At 1,050 the corresponding counts were 9,909, 4,825,
1,490 and 3,594. The extra Page updates per creation offset some of
the work displaced in Search. Price the entire closed cohort.

At 1,050 [Detail and Search occupied](models/listener_service.csv)
1.584 and 2.147 data sessions. Creation used 3.480 of four with 1,226
retries. That is 58.33 checkout ms per timely creation. The clean mean
alone was 45.52 ms. A continuously occupied four-session writer cannot
reach 100/s at either price. The sixty-second offer averaged
[8.87 cores](models/capacity_service.csv), with [CPU stalls](models/capacity_pressure.csv)
somewhere in the group for 46.73% of the interval. The application had
7,357 major faults, up from 1,866 at 1,000. Redistributing idle checkouts
cannot by itself make the CPU, retry and memory costs stay fixed.
Separate the foreground from concurrent delivery on this same path before
choosing a new allocation.

## Which acknowledgement changes the cost of creation?

On B at `84f8b211b704a`, include both active executors, two listeners,
sixteen HTTP sessions, eighteen worker sessions including seven for
relations, 240 writers and the original signed HTTP issuer. Switch only
the eligibility of the two private returns in a disposable copy. O uses
ordinary publication for both. S enables private Search confirmation.
L enables the private inverse holder. P enables both. Require agreement
from the live receivers before each 30-second offer, then require a stable
drain before moving on. The initial 65/s O offer returned 43.6 timely/s.
These are the four subsequent write-only offers at 105/s on the growing
database. The final lone-holder and Page changes in `5658b36fd9666`
are outside this comparison.

| Mode | Timely/s | Failed / late | Durable and both visible | Last upper bound s | Extra positions for Links / Page / Search | Positions per birth | CPU ms per birth through drain |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| O | 71.63 | 992 / 9 | 2,158 | 2.764 | 2,448 / 70 / 2,158 | 3.167 | 80.27 |
| S | 103.07 | 56 / 2 | 3,094 | 4.051 | 3,436 / 115 / 0 | 2.148 | 65.89 |
| L | 104.60 | 7 / 5 | 3,143 | 5.037 | 323 / 66 / 3,145 | 2.124 | 60.90 |
| P | 104.93 | 1 / 1 | 3,149 | 3.563 | 231 / 19 / 3 | 1.080 | 55.66 |

The [originals and counters](models/origin_work.csv) include every
committed original. All seven consumers covered every new position.
No arrival was missed and no result was wrong. Every offer had failures.
A retained holder count of zero cannot measure how often a holder was
used. The ordinary Link checkpoint can release the proof before the
census. A separate sender count where available records successful
returns during the arm. It cannot establish distinct recipient coverage.

Check the proposed mechanism against the [two serving threads](models/split_workers.csv).
From O to P, through recovery the relation thread fell from 25.67 to
13.62 SQL calls and from 0.257 to 0.013 conflicts per original.
Its CPU fell from 2.33 to 1.37 ms per original. The other publisher fell
from 34.34 to 27.33 calls and from 5.95 to 4.64 CPU ms. PostgreSQL fell
from 44.53 to 32.48 CPU ms and client backends from 10.68 to 6.94 WAL
syncs per original. These include failed attempts. Both threads share
a process. Adding two process CPU samples would count the same work
twice. [Split the threads](models/split_workers.py) with scheduler
samples and retain the independent host total.

The predicted direction holds for the specific announcements in both
single-change arms. The two observed CPU savings overlap by 9.14 ms per
original under a simple additive prediction. Accepted traffic, grouping,
retry load and database age all changed. Compare both orders at a fixed
mixed offer before assigning that difference to an interaction.

The first attempt at the mixed pause control on A (`mixedDebtA`) settled
its two ordinary windows. The third parked the receivers **before** the
issuer created and verified its setup Book. The visibility check failed
before any scheduled arrival. No paused result exists for that attempt.
The corrected intervention needs a barrier **after** both setup views,
a new checkpoint census at that barrier, then full recovery.

```sh
python3 -B models/origin_work.py componentB2="$E/componentB2/data"
python3 -B models/split_workers.py componentB2="$E/componentB2/data"
```

## Does a receiver keep its cheaper path under load?

On B at `f67d264b7993a`, use the single public address with four HTTP
workers, the same 16 data sessions and 18 background sessions (seven for
relations). Retain both publisher threads, signed public reads and full
delivery. The initial P write-only offer at 105/s achieved 67.63 timely/s.
All four subsequent 30-second offers scheduled 1,050 mixed journeys/s on
the same growing stack. The two P offers bracket ordinary delivery (O).

| Arm | Detail / Search / Create per second | Failed / late | Originals | Private holder returns | Positions | Links / Page peak pending | Relation grant ms per original |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| P1 | 771.47 / 151.50 / 87.60 | 1,160 / 23 | 2,639 | 2,602 | 3,474 | 130 / 68 | 36.40 |
| O2 | 779.07 / 146.67 / 72.77 | 1,523 / 22 | 2,195 | 0 | 7,481 | 211 / 204 | 48.49 |
| O3 | 782.33 / 152.23 / 74.77 | 1,191 / 29 | 2,254 | 0 | 8,018 | 377 / 299 | 56.32 |
| P4 | 779.23 / 149.93 / 75.33 | 1,334 / 31 | 2,271 | 1,970 | 4,661 | 1,168 / 1,018 | 75.97 |

All 9,359 originals reached both physical indexes within 4.061 seconds.
There were no missed arrivals or wrong responses. All four offers failed
the mixed gate. P4 avoided all positioned Search confirmations, but Links
and Page issued 1,397 and 993 additional positions after 565 and 270 in
P1. The six local relation grants need to serve **at most 60 grant ms per
birth** to keep up with 100/s, even ignoring competing work. The two
private offers straddle that bound. Total the occupied time of the two
receivers through stable drain and divide by all original commits,
including setup. Queue sizes count pending positions independently
and must never be summed as distinct Books.

Read [the five-second windows](models/relation_turns.csv) between seconds
10 and 25. P1 observed 1,474 new Books, admitted 62 Links pages and 63
Page batches and occupied 2.57–3.19 grants. P4 observed 1,170 new Books
and admitted **zero** batches to either receiver. Individual home turns
occupied 5.997–5.999 of the six grants in each interval. Pending Links grew
from 152 to 1,168 and Page from 60 to 916. Both kinds of batches resumed
in the last interval. The observer and scheduler sample independently.
The [reducer](models/relation_turns.py) reports each offset and span,
counts actual entries separately from busy time and retains zero entries.

A batch can amortize a destination change across several sources.
At this revision [dispatch](../../../services/kernel/src/events/relays.ts)
immediately rejects a ready page when all local grants are busy. A free
grant can then go to another individual home before the next poll.
This can increase service per original exactly when headroom vanishes.
Zero observed entries do not establish that any eligible page requested
a turn. Count those attempts, refusals, in-flight exclusions, resumed
grants, actual coverage and remaining scalar work. Test bounded waiting
at the next release in both orders without adding a grant or holding
a source connection. Charge the entire original visit.

Two other effects coincide. Clean command holds grew from 31.23 to
35.29 ms, occupied write sessions from 3.186 to 3.210 and checkout ms per
timely creation from 36.37 to 42.61. The [application's major page faults](models/capacity_pressure.csv)
grew from 5,398 to 21,465 and group I/O stall time with at least one
task waiting from 2.37% to 6.19%. There is no estimate here of the
fraction of slowdown caused by reclaim.

```sh
python3 -B models/relation_turns.py addressPairB="$E/addressPairB/data"
```

## Does the effect transfer to the target host?

On A, repeat the [single address](#one-public-address) comparison at
`f67d264b7993a` in reverse order, with 60 seconds per offer and the same
budgets as B. First offer 105 writes/s with ordinary delivery. Then
keep the four 1,050/s mixed offers on one growing stack. The write-only
offer achieved 54.27/s. All **13,668** mixed originals reached both
indexes in at most 5.083 seconds. One arrival was missed in O1. No wrong
answers were observed. Failed and late responses still disqualify every arm.

| Arm | Detail / Search / Create per second | Failed / late | Positions per birth | Holder returns / births | Links / Page admissions | Relation grant ms per original |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| O1 | 759.13 / 141.95 / 56.33 | 5,528 / 26 | 3.549 | 0 / 3,392 | 216 / 189 | 71.93 |
| P2 | 776.92 / 150.07 / 66.00 | 3,379 / 42 | 1.862 | 3,675 / 3,973 | 80 / 67 | 86.36 |
| P3 | 777.98 / 147.18 / 57.58 | 4,011 / 24 | 2.191 | 2,827 / 3,466 | 46 / 22 | 104.20 |
| O4 | 780.05 / 147.02 / 47.02 | 4,519 / 36 | 3.430 | 0 / 2,837 | 234 / 220 | 75.21 |

The [turn counts](models/relation_turns.csv) include all observed batch
admissions during issuance. In 0, 4, 7 and 0 of the twelve five-second
intervals respectively, no new batch started in either lane while the
receivers occupied more than 5.95 grants. With fewer downstream positions
the two private arms still consumed **more** grant time per original than
either control. The clean write hold rose from 43.21 to 50.71 ms across
the four offers, with major application faults increasing from 4,730
to 23,596. Even eliminating all retries at the measured clean price
would not meet 100/s with four occupied sessions. The mixed run needs
both sufficient writer service and sustained receiver throughput.

## Can fast acknowledgements conceal an unusable service?

Repeat on B at `2422b68cbfaba` with the same placement and 30-second
offers. Start with 105 writes/s, then issue four mixed offers at 1,050/s.
In the middle two, the issuer completes the signed readiness journey
and verifies the setup Book in both indexes. A loopback barrier then
pauses all seven receivers and captures their positions before the
offer. Compare them again before release. Charge work through two
consecutive drained observations. Keep the setup Book in the totals.
The [accounting check](models/origin_work.py) accepts prior setup advances
only against the post-setup census for each consumer. A receiver
that moves during the hold invalidates the experiment.

| Arm | Detail / Search / Create per second | Both within 15 s / originals | Last upper bound, s | CPU seconds during offer / through drain |
| --- | ---: | ---: | ---: | ---: |
| Active 1 | 770.13 / 151.47 / 84.23 | 2,539 / 2,539 | 4.038 | 298.46 / 305.87 |
| Paused 2 | 531.73 / 131.40 / 104.90 | 1 / 3,153 | 51.978 | 284.80 / 418.52 |
| Paused 3 | 264.63 / 62.43 / 104.87 | 1 / 3,152 | 50.475 | 301.85 / 432.17 |
| Active 4 | 779.83 / 151.27 / 78.27 | 2,363 / 2,363 | 5.016 | 292.17 / 307.67 |

In each paused arm the only timely dual publication was the setup Book.
All 21 early checkpoint advances occurred before the hold. Zero occurred
during it. Together the holds returned **6,293 timely creation responses**
and delivered zero of those Books in time. Recovery added 133.73 and
130.32 CPU seconds to the respective mixed offers. These totals include
reads, failures and recovery. Dividing them by the number of births would
not isolate writer cost.

Standalone Detail returned 847 and 264 `semantic_not_ready` responses
and 6,825 and 15,421 overloads. The [admission samples](models/admission_room.csv)
record pressure while normal permits are in use. One obstructed read can
keep a permit while an unrelated reader is turned away. An independent
test must distinguish genuinely affected readers from existing holders
which only share a source partition with a new original. A successful
experiment must still publish all originals and refuse any unproved read.
Neither suspension nor the extra acknowledgement throughput earns
capacity credit.

## Where does batch delivery stop?

Instrument [dispatch](../../../services/kernel/src/events/relays.ts) at
`25f9b29289a33` with the bounded wait from `c1cf81055fbd3`. Keep private
confirmations on in both modes. A prior scheduler (P) turns away a full
page. A fair scheduler (F) can take the next released grant, rechecks
priority, conflicting work and shutdown, and alternates with individual
homes. Count every attempt, busy offer, exclusion, refusal, cancellation,
stale admission, grant, deferred reservation, input home and returned home.
Capture the counters at the barrier and again after stable drain.
[Receiver offers](models/receiver_offers.csv) include setup and recovery.
[Five-second observations](models/relation_turns.csv) cover issuance only.

Start with 105 writes/s, then issue 1,050 mixed visits/s per arm. Keep
the same four-listener, 16 HTTP data session and 18 worker session setup
with seven for relations. The first and last mixed offers use the initial
write-only policy. Reverse the order on B. Include every missed arrival.

| Host / seconds / arm | Detail / Search / Create per second | Missed / failed / late | Both in 15 s / committed | Links / Page refusals | Deferred Page grants | Grant ms per birth |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| A 60 F1 | 725.88 / 118.37 / 55.83 | 0 / 8,930 / 65 | 3,366 / 3,366 | 0 / 0 | 15 | 42.79 |
| A 60 P2 | 759.43 / 133.42 / 51.50 | 0 / 6,271 / 68 | 3,106 / 3,106 | 15 / 26 | 0 | 58.02 |
| A 60 P3 | 761.72 / 142.32 / 48.17 | 0 / 5,842 / 26 | 2,900 / 2,900 | 34 / 57 | 0 | 88.37 |
| A 60 F4 | 762.85 / 142.43 / 56.38 | 0 / 5,215 / 85 | 3,398 / 3,398 | 0 / 0 | 28 | 46.41 |
| B 30 P1 | 759.67 / 146.27 / 89.37 | 0 / 1,610 / 31 | 2,693 / 2,693 | 7 / 26 | 0 | 36.05 |
| B 30 F2 | 607.50 / 112.53 / 70.57 | 5,454 / 2,308 / 20 | 2,023 / 2,133 | 0 / 0 | 36 | 44.65 |
| B 30 F3 | 704.00 / 127.03 / 77.23 | 1,865 / 2,360 / 27 | 2,331 / 2,331 | 0 / 0 | 17 | 39.36 |
| B 30 P4 | 779.30 / 147.93 / 74.03 | 0 / 1,438 / 24 | 2,233 / 2,233 | 18 / 35 | 0 | 54.90 |

There were zero wrong answers. The released grants did reach pending
Page work. During F on A, Page returned coverage for 6,738 of 6,747
input homes. Links returned **zero of 6,458**. On B the corresponding
counts were 4,413 of 4,424 and **zero of 3,869**. Inputs count attempts
including repeat offers. Returning zero means the source still requires
individual handling. A successful target-first transaction may have
installed many inverses and dependencies even then. On A F1/F4 the
sender recorded 3,344 and 3,372 private holder returns and the relation
executor still made 14.32 and 14.53 SQL calls per original.

The bounded scheduling rule removes a demonstrated refusal mechanism.
It cannot establish mixed capacity. B F2 missed publication for 110
originals and the last upper bound was 17.064 seconds. Application major
faults in the four mixed B offers were 6,436, 212,465, 104,925 and 18,265.
On A the F arms already cost 64.17 and 63.28 ms per clean creation even
though the relation budget could cover 100/s at the observed price.
Retest the ordinary HTTP server without listener attribution. Separately
test whether the validated originals in a committed inverse group can
pay for fewer independent checkouts and settlements while preserving
every holder's order, copy rules, rename recovery and replay.

```sh
python3 -B models/receiver_offers.py turnA2="$E/turnA2/data" turnB2="$E/turnB2/data"
```

## What persists on the ordinary server?

At `88b62820e3736` omit detailed listener and worker attribution. Use the
ordinary server and the earlier receiver policy, with the same session
counts, 240 issuers, 105 writes/s followed by four 1,050/s mixed offers.
[Service](models/capacity_service.csv), [pressure](models/capacity_pressure.csv)
and [journey counts](models/window_service.csv) use the same offer boundaries.

| Series / mixed offer | Detail / Search / Create per second | Failed / late | Both in 15 s / committed | Last upper bound, s | Busy cores |
| --- | ---: | ---: | ---: | ---: | ---: |
| liveA16 60 s 1 | 751.20 / 144.08 / 64.67 | 5,371 / 32 | 3,893 / 3,893 | 4.142 | 9.05 |
| 2 | 778.18 / 144.22 / 67.08 | 3,599 / 32 | 4,038 / 4,038 | 4.044 | 8.81 |
| 3 | 777.40 / 149.50 / 62.15 | 3,610 / 47 | 3,745 / 3,745 | 3.127 | 8.50 |
| 4 | 779.55 / 149.72 / 64.98 | 3,309 / 36 | 3,913 / 3,913 | 4.135 | 8.60 |
| liveB16 30 s 1 | 767.27 / 149.30 / 85.40 | 1,421 / 20 | 2,573 / 2,573 | 6.171 | 10.48 |
| 2 | 783.33 / 153.03 / 85.73 | 811 / 26 | 2,583 / 2,583 | 4.137 | 9.96 |
| 3 | 781.47 / 154.13 / 86.63 | 808 / 25 | 2,611 / 2,611 | 3.101 | 9.59 |
| 4 | 783.20 / 152.13 / 79.20 | 1,039 / 25 | 2,387 / 2,387 | 5.053 | 9.79 |

No missed arrivals or wrong results. The first write offers returned
58.30/s on A and 59.57/s on B. The next source transfer overlapped the
end of A4. Treat its pressure as potentially affected. Application major
faults on B reached 17,619 per mixed offer here and 212,465 in the prior
traced series. Changes in instrumentation, admission and order make the
difference unsuitable for allocating cost to an individual change.

Even here A paid for up to 1,224 pending Links and 1,303 Page positions.
At 67.08/s, the best A arm would need another 49% of its creation
throughput. Timely dual delivery at that rate leaves the cost of processing
another third of the offered writers unanswered.

## How expensive is a private source copy?

Use the fair scheduler and the disjoint Detail proof at `e109fa9d64166`
on B. Measure the ordinary listener and aggregate worker counters.
On A use `785ef2ecca8c9` with a fixture change. Alternate the receiver
after installing the shared target. Keep the same issue and session
budgets as the untraced offers. Reload neither server nor dataset
between arms. Preserve the full issuer, rejections, dual publication
and final stable drain.

- H leaves each source to finish its private copy on its own home.
- G is a diagnostic for colocated data. After confirming the inverse,
  resolve the target again, acquire all 2–32 idle local gates together
  or none and install the private copies in ascending home order on one
  serializable checkout. Retain each source proof, operation identity,
  system transaction ID, exact event predecessors, counter and epoch
  check. Lock all matching fences without waiting. A failed proof or
  lock rolls back the page. Re-read the target after COMMIT. A lost reply
  or changed label earns no source progress. Ordinary replay can recover
  installed copies. Source checkpoint comparisons remain independent.

The [copy audit](models/initial_copies.csv) counts returned inputs,
including any repetition. The [worker accounting](models/split_workers.csv)
charges active grants and issued SQL through drain against durable
births including setup. Multiple grants can run concurrently. The clocks
measure occupation, so their sum can exceed a visit's latency.

| B 30 s | Detail / Search / Create per second | Failed / late | Both by 15 s / births | Last upper bound, s | Relation calls / grant ms per birth | Publisher grant ms per birth |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| H1 | 770.70 / 145.83 / 102.73 | 906 / 16 | 3,088 / 3,088 | 7.123 | 13.49 / 21.57 | 54.44 |
| G2 | 784.20 / 155.63 / 104.27 | 158 / 19 | 3,136 / 3,136 | 7.042 | 1.55 / 3.51 | 53.51 |
| G3 | 783.83 / 152.33 / 102.77 | 300 / 32 | 3,094 / 3,094 | 9.146 | 1.61 / 3.69 | 59.62 |
| H4 | 781.30 / 150.37 / 94.43 | 697 / 20 | 2,844 / 2,844 | 11.085 | 13.73 / 27.97 | 73.16 |

The initial H write offer returned 60.93/s. Mixed offers missed zero
arrivals and accepted zero wrong responses. G returned 6,193 inputs in
294 groups. Only 11 individual acknowledgements remained across G2
and G3, compared with 5,853 across H1 and H4. The mean CPU during
each mixed offer was 10.13, 9.26, 9.14 and 10.13 cores respectively.
Both G offers crossed all three rates, with 458 failures still charged.
Changing the rate of completed originals also changes the required
publisher work. The observed publisher price did not fall by the
factor seen for relations.

All 13 focused native cases on C passed, including one busy gate, a
concurrently locked last home, lost commit reply, recovery and a rename
after installation. A single unavailable home can still obstruct every
peer in the checkout. G violates the [single receiving partition](../../../services/kernel/src/events/README.md)
contract and has been removed. The portable hypothesis is that a fresh
source can install its own copy at the original commit. Test the extra
cost in the original, restart and rename alongside the saved private
work. Do not transfer a B result to A.

```sh
python3 -B models/split_workers.py --copies holderRunB="$E/holderRunB/data"
```

## Do two more simultaneous writers make the difference?

In `priceWidthB` at `785ef2ecca8c9` keep the listener roles, 16 data
sessions and 32 Normal permits. Give the two entry listeners three
sessions and five permits each, Search four and sixteen, and creation
six and six. Repeat the 30-second B schedule. Only the upper limit on
original writers changes within this series. Start at four. Keep the
controller's contention response. Confirm the limit at each barrier
and reject starts above it.

The [permit clock](models/writer_admission.py) runs from promotion past
the follower queue until release. It includes Normal, retries, backoff
and work that failed after promotion. Earlier refusals still count in
the [journey results](models/window_service.csv). Divide by committed
births including setup. Multiplying these prices by the birth rate
gives permit seconds per offer second, including tail work. The measure
differs from occupied database sessions. A width of six at promotion
does not establish that any other writer was running.

| B arm / limit | Detail / Search / Create per second | Failed / late | Starts above four | Permit s per offer s | ms per birth / clean / retry excess | Both by 15 s / births |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 / 4 | 763.67 / 147.13 / 100.63 | 1,126 / 31 | 0 | 3.63 | 35.93 / 32.95 / 2.97 | 3,031 / 3,031 |
| 2 / 6 | 781.13 / 153.70 / 104.50 | 303 / 17 | 3,139 | 3.63 | 34.68 / 30.97 / 3.71 | 3,141 / 3,141 |
| 3 / 6 | 774.83 / 138.20 / 100.80 | 1,022 / 63 | 2,999 | 5.18 | 51.15 / 43.15 / 7.99 | 3,039 / 3,039 |
| 4 / 4 | 781.90 / 146.33 / 89.97 | 923 / 31 | 0 | 3.93 | 43.52 / 40.20 / 3.31 | 2,711 / 2,711 |

The warm-up at four returned 88.73/s. No missed arrivals or wrong
results. In the two offers at six, the increase in consumption was
entirely absorbed by longer service. Of the 16.47 extra ms per birth,
12.18 came from the unretried price, 4.29 from the excess over that
price on retried commits and less than 0.01 from other promotions.
This decomposition compares observed groups. It cannot assign the
additional time on clean visits to retries on their peers.

The [pressure trace](models/capacity_pressure.csv) records 3,480 then
17,657 application major faults in those two offers, rising again to
27,372 after the ceiling returned to four. I/O pressure rose from
3.27% to 6.55% to 8.46%. The latest dual observation reached 13.143 s
in the third mixed offer. Charging only the best offer hides this
instability. Reject a capacity claim based on the raised ceiling.

```sh
python3 -B models/writer_admission.py priceWidthB="$E/priceWidthB/data"
```

## A fast private copy can leave the delivery limit unchanged

In `holderRunA` use the G and H arms described above with the order
reversed. The first G write offer returned 52.08/s. In the 60-second
mixed offers there were no missed arrivals or accepted wrong responses.

| A | Detail / Search / Create per second | Failed / late | Both by 15 s / births | Last upper bound, s | Relation calls / grant ms per birth | Publisher grant ms per birth |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| G1 | 759.23 / 133.28 / 65.15 | 5,506 / 34 | 3,923 / 3,923 | 10.969 | 1.97 / 7.64 | 110.81 |
| H2 | 769.47 / 142.03 / 64.12 | 4,428 / 35 | 3,863 / 3,863 | 11.204 | 13.82 / 37.81 | 115.37 |
| H3 | 774.17 / 145.72 / 62.33 | 4,028 / 39 | 3,755 / 3,755 | 11.075 | 13.95 / 39.01 | 119.30 |
| G4 | 772.15 / 143.17 / 63.40 | 4,243 / 34 | 3,820 / 3,820 | 13.064 | 1.90 / 7.42 | 125.06 |

The two G arms returned 7,644 grouped inputs and 64 individually.
The H arms returned 7,565 individually. The extra relation capacity
could not serve another publisher or writer. Timely creation averaged
64.28/s against 63.23/s. All four offers used between 8.93 and 9.21
cores. The shorter grant residence did not return that much CPU.

### Which publisher limit would bind at the same price?

Use the [integrated occupancies](models/split_workers.py) from offer
opening through final observation. Divide by durable births. A pool with
K shared grants paying P grant ms per birth could sustain at most 1000 K/P
births/s at that demand. Use this once per pool, including other relays.
Also count the ordinary homes held by each search projection across
running, waiting for transport and ready to resume. The additional
visibility homes pay for refresh and readmission. In these runs neither
Search owner used a separate receiver page.

For O ordinary and V visibility places paying A and B ms per birth,
respectively, separately price the observed split. Then relax it.
The [parking rule](../../../services/kernel/src/events/relays.ts) can
keep a visibility wait in an ordinary place if all V are busy.
Ordinary work cannot borrow an idle V. Allowing perfect spill raises
the limit to the smaller of 1000 O/A and 1000 (O+V)/(A+B). Apply the
most restrictive of these and the two shared grants. For a further
sensitivity remove only the measured waits *after* external completion.
Leave transport, refresh, CPU work, active grants and issue counts intact.

| A / price in ms per birth | Subject ordinary / visibility | Discovery ordinary / visibility | Current limit/s | Shifted, fixed / spill / immediate per second |
| --- | ---: | ---: | ---: | ---: |
| G1 | 126.68 / 232.42 | 152.97 / 107.73 | 65.37 | 94.66 / 98.06 / 101.98 |
| G4 | 143.10 / 236.86 | 155.10 / 108.30 | 64.48 | 92.88 / 94.75 / 101.71 |

The candidate moves from six relation and ten publishing grants to
three and thirteen. It divides the same 62 homes from Subject 10+32
and Discovery 10+10 to 14+22 and 15+11. In H2 and H3 this would
limit relations to 79.35 and 76.91/s. A reduction in private work is a
prerequisite at these prices. In G4 the post-transport waiting portions
were 8.63 and 44.31 ms for Subject and 7.61 and 44.18 ms for Discovery.

The [limits](models/delivery_limits.csv) describe steady service at
observed prices. A burst can exceed them by accumulating work, as on B.
No feedback from a full publisher directly constrains acceptance of a
new original in this calculation. Observing the same rate as the
ten-home Discovery limit on A cannot prove causality. On the write-only
offer the corresponding system limit was 136.37/s, far above the actual
52.08/s. Require a same-host intervention, measure the new prices and
retain the independent foreground and resource tests.

```sh
python3 -B models/split_workers.py --prices holderRunB="$E/holderRunB/data" holderRunA="$E/holderRunA/data"
```

## Can the source install its own private copy?

Price the [home preparation](../../../services/kernel/src/semantic/subject-birth-opening.ts)
at `3acedb4242edd` on B. Offer the ordinary server 105 writes/s
followed by four 30-second offers of 1,050 mixed visits/s. Keep the
original four-session writer ceiling and seven relation sessions. H
supplies a null target route to the optional label probe, so the
ordinary receiver writes the private copy. L nominates the target in
the original transaction. Both arms run the same schema. Count
positive SQL responses before commit independently of the final census.
The command timer starts before the permit. The [phase reducer](models/writer_admission.py)
separates the time before promotion and reconciles the remaining price
with the complete permit charge.

| birthLocalB | Detail / Search / Create per second | Failed / late | Both by 15 s / births | Last upper bound, s | Conflicts | Relation grant ms/birth |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| H1 | 765.23 / 146.60 / 91.93 | 1,360 / 27 | 2,769 / 2,769 | 9.156 | 296 | 25.39 |
| L2 | 784.00 / 153.97 / 47.63 | 1,884 / 48 | 1,440 / 1,440 | 2.075 | 1,050 | 3.48 |
| L3 | 785.07 / 155.73 / 51.00 | 1,727 / 19 | 1,538 / 1,538 | 2.664 | 1,166 | 2.96 |
| H4 | 773.00 / 150.00 / 82.70 | 1,297 / 32 | 2,496 / 2,496 | 9.077 | 206 | 30.39 |

The first H offer returned 68.83/s. No wrong results or missed arrivals.
All 4,943 L calls to prepare a private copy returned true. Only 2,978
originals committed. With at most one such installation per original,
at least 1,965 positive replies could not represent committed copies.
No copy receipt survived at the post-consumption census in these arms.
An empty census does not establish that the receiver missed the shortcut.

| Arm | Permit ms per birth | Unretried ms | Retried ms | Backoff ms per retried original | Occupied permit s per offer s |
| --- | ---: | ---: | ---: | ---: | ---: |
| H1 | 42.63 | 39.23 | 77.33 | 4.48 | 3.94 |
| L2 | 61.24 | 26.76 | 209.26 | 79.40 | 2.94 |
| L3 | 61.47 | 27.12 | 195.94 | 74.22 | 3.15 |
| H4 | 48.01 | 45.04 | 87.69 | 4.46 | 3.99 |

The [command observations](models/writer_phases.csv) show two losses.
The per-birth price rose and the conflict controller reduced simultaneous
admission. Shorter clean service in L came with fewer concurrent writers
and less publication demand. Even removing all measured L2 backoff
while holding everything else fixed would save only
`272 × 79.40 / 1,440 = 15.00` ms per birth. At four fully occupied
permits, 46.24 ms still limits this sensitivity to 86.5/s. Test which
reads at deferred close overlap other writers. Preserve every comparison,
commit, refusal and restart. A successful correction must account for
both changed retries and displaced receiver work.

```sh
python3 -B models/writer_admission.py --phases birthLocalB="$E/birthLocalB/data"
```

## Why did the cost change at the same width?

At `5dba5a38209ea` keep L throughout a fresh A database. Run 60 s
at 105 creates/s and four 60 s mixed offers at 1,050/s. Keep the same
issuer, publication workers and fixed 16 HTTP sessions as the six-writer
study. Split the sessions 3/3/4/6 across the two entry processes, Search
and Create. Their respective permit limits are 5/5/16/6. For the middle
two offers cap writes at four without transferring their sessions. Warmup
returned 56/s and had 2,370 conflicts for 3,363 originals.

| priceWidthA | Ceiling | Detail / Search / Create per second | Failed / missed / late | Both by 15 s / births | Last upper bound, s | Fixed mix lower/s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 6 | 753.95 / 138.72 / 77.17 | 4,758 / 0 / 52 | 3,669 / 4,649 | 18.566 | 608.5 |
| 2 | 4 | 772.33 / 148.13 / 68.57 | 3,617 / 3 / 38 | 4,130 / 4,130 | 12.109 | 685.7 |
| 3 | 4 | 780.12 / 151.05 / 45.53 | 4,363 / 0 / 35 | 2,743 / 2,743 | 2.105 | 455.3 |
| 4 | 6 | 782.50 / 154.42 / 38.28 | 4,460 / 0 / 28 | 2,309 / 2,309 | 3.025 | 382.8 |

There were no wrong results. The first offer gave the largest HTTP
Create rate, but 980 originals lacked evidence for both indexes within
the window. The fastest complete publication happened when much less
work arrived.

| Arm | Occupied permits | Unretried / retried ms | Conflicts | Minimum excess positive replies | Receipt sequential / index scans |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 | 5.98 | 67.23 / 138.57 | 853 | 123 | 74 / 21,950 |
| 2 | 4.00 | 54.19 / 111.99 | 337 | 45 | 384 / 12,747 |
| 3 | 3.31 | 41.10 / 239.00 | 1,414 | 1,229 | 8,845 / 5,726 |
| 4 | 3.14 | 36.63 / 209.79 | 1,945 | 1,741 | 9,335 / 765 |

[Table counter deltas](models/copy_lookups.csv) span the pre-offer
snapshot through drain. They include other owners, work later rolled back,
maintenance and reporting lag. No sequential scan was recorded on
`outbound_link` during the four mixed offers. The receipt exists for a
short time until the consumer advances. Sequential access to a small
table can still couple transactions creating unrelated records. Between
offers 2 and 3 the shorter unretried command cost was outweighed by retry
time and reduced admission. Neither table counters nor the conflict
victim alone identify the dependency. Hold the inserted data, transaction
isolation and all proof comparisons fixed and change how each deferred
check finds its own inserted row.

```sh
python3 -B models/writer_admission.py --lookups birthLocalB="$E/birthLocalB/data" priceWidthA="$E/priceWidthA/data"
```

## When does isolation recover real service?

At `6c4f901ac111a` use the [same four close paths](parallel-diagnosis.md#why-independent-originals-can-force-a-retry-at-commit).
All of them record both new addresses during the same transaction. L
ignores both. D uses the receipt address, K the outbound address, T both.
Select the SQL functions after each quiet census. Keep real authorization,
synchronous commits, retry handling and delivery. On B include the private
route placement of `840d2a65b77d0`, four writers and the 7+11 worker
sessions. On A retain the prior private startup, six writers, the 4+14
worker sessions, 14+22 Subject and 15+11 Discovery transport homes. Each
series starts with a 105/s create-only warmup followed by four 1,050/s
mixed offers with no reset. Use 30 s on B and 60 s on A.

| Host and order | Detail / Search / Create per second | 503 / late | Both by 15 s / births | Last upper bound, s | Lost probes |
| --- | ---: | ---: | ---: | ---: | ---: |
| lookupB L1 | 770.97 / 150.97 / 44.70 | 2,471 / 30 | 1,351 / 1,351 | 2.122 | 3 |
| D2 | 783.07 / 155.20 / 101.57 | 284 / 21 | 3,055 / 3,055 | 8.007 | 1 |
| K3 | 782.27 / 155.83 / 103.30 | 243 / 15 | 3,106 / 3,106 | 8.074 | 1 |
| T4 | 781.83 / 151.20 / 97.57 | 556 / 26 | 2,938 / 2,938 | 9.015 | 2 |
| lookupA2 D1 | 758.58 / 131.28 / 75.87 | 4,985 / 71 | 4,566 / 4,569 | 15.886 | 3 |
| L2 | 767.13 / 144.82 / 75.88 | 3,663 / 67 | 4,568 / 4,571 | 15.159 | 4 |
| L3 | 769.95 / 139.12 / 59.27 | 4,869 / 31 | 3,566 / 3,566 | 10.168 | 6 |
| D4 | 741.65 / 128.98 / 56.73 | 7,321 / 37 | 3,422 / 3,422 | 6.242 | 6 |

Both warmups published every durable Book. They returned 44.97/s and
69.55/s respectively. Every offer drained with zero missed starts and
wrong results. Both managed checks failed. The output set exceeded the
64-file return limit. These rates and publication counts come from the
completed native audits. Preserve only counters observed before cleanup
where the detailed set is unavailable. A has the full five reduced
[windows](models/window_service.csv), [writer prices](models/writer_admission.csv)
and [session observations](models/session_states.csv) checked against
the recovered audits. For B only use the following live observations.

In B L1 the command saw 1,111 conflicts. Of these, 897 named the outbound
capture trigger during a read. There were 2,281 positive holder replies
for 1,351 committed originals. In D2 and K3 total conflicts fell to 330
and 338, with zero such read victims. Neither sampled the table-level
predicate on the receipt. K3 left the receipt lookup unchanged. A2 L2
also avoided this conflict at essentially the D1 rate. D is protection
against an expensive plan, with no demonstrated speedup against a healthy
key lookup.

For A2, sample the three HTTP roles at intervals of 17–35 ms plus query
time. Use the midpoint of each activity query inside the issuer interval
and divide the summed counts by all observations. Every fifth query
also samples [predicate locks](models/session_predicates.csv) held by
active Create backends. Multiple observations can include one transaction.
Nonwaiting active observations include runnable delay. COMMIT with
a WAL wait and all other COMMIT observations are separate. No state is
an exact CPU or disk bill.

| Arm | Clean / paid permit ms | Conflicts / capture read victims | Create idle / open transaction / nonwaiting active out of 6 | Create COMMIT, WAL / other |
| --- | ---: | ---: | ---: | ---: |
| D1 | 68.11 / 78.15 | 818 / 0 | 1.60 / 0.96 / 2.87 | 0.20 / 0.13 |
| L2 | 68.54 / 78.64 | 854 / 0 | 1.48 / 0.94 / 2.87 | 0.25 / 0.15 |
| L3 | 76.41 / 90.03 | 826 / 192 | 2.00 / 0.75 / 2.43 | 0.24 / 0.12 |
| D4 | 92.58 / 104.25 | 612 / 0 | 1.47 / 0.82 / 2.54 | 0.23 / 0.12 |

Even if D4 kept all six permits occupied and every retry disappeared,
its observed clean price would limit service to 64.8/s. Of six Create
database sessions, fewer than three appeared active without a reported
wait. The two entry processes averaged over five idle sessions out of
six. This evidence rejects a model of six database processes spending
the whole permit in SQL or waiting for WAL. It cannot separate runnable
time from work done on the CPU. Keep a scheduler clock on each worker
alongside the real mixed visits before changing concurrency again.

### Reverse the receipt trial

Run D/D/L/L/D on B at `04eead77df0ad` with the private route setup,
four Create sessions, 7+11 worker sessions, the same controls and 60 s
per offer. Keep this SQL diagnostic independent of the final guarded
function. The first offer returned 79.08 creates/s. As above the full
return set exceeded 64 files. Reduce all five completed windows on the
host before cleanup, including the activity and predicate samples, and
reconcile their scores against the retained native audits.

| reverseLookupB | Detail / Search / Create per second | Failed / late | Both by 15 s | Last upper bound, s | Paid permit ms | Conflicts / capture read victims |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| D1 | 775.75 / 149.95 / 100.55 | 1,405 / 20 | 6,041 | 13.168 | 36.50 | 633 / 0 |
| L2 | 785.50 / 155.53 / 54.17 | 3,261 / 27 | 3,263 | 2.063 | 62.25 | 2,636 / 2,352 |
| L3 | 785.37 / 155.50 / 70.45 | 2,284 / 37 | 4,245 | 8.086 | 50.19 | 2,024 / 1,598 |
| D4 | 783.37 / 154.02 / 96.93 | 922 / 19 | 5,825 | 14.738 | 40.15 | 566 / 0 |

No missed arrivals, wrong answers or late dual publications. Each window
drained. Retain the failed native result. D1 missed the Search floor by
three journeys in a minute. The minimum compatible mix in D4 was 969.33/s.
Across L2, L3 and D4 the receipt table recorded 11,118, 10,997 and 10,947
sequential scans respectively. The Create cohort had a relation predicate
on that table in 226/423, 162/419 and 0/410 samples, including 70, 53 and
zero samples with simultaneous readers. L2 and L3 logged at least 2,416
and 1,694 excess positive installation responses versus 97 and 119 in D1
and D4. The table can still be busy while the command avoids the overlap.
The two D results also show the next limit. At 40.15 ms per durable birth
even four continuously occupied permits could deliver at most 99.6/s.

### Keep the physical address inside one original

The [single-page installer](https://github.com/rezics/rezics-next/blob/fc6566211716783e69129908805c1fd44daef02b/services/kernel/db/semantic/migrations/20261215081458_prepare_named_link_at_birth.sql)
uses D with one additional guard. Capture the [row version address](https://www.postgresql.org/docs/19/ddl-system-columns.html)
from the receipt insert itself. Its lifetime is limited by
[transaction-local configuration](https://www.postgresql.org/docs/19/functions-admin.html).
The deferred Link trigger asks for that version of that table written
by this very transaction. Scope the sequential-scan preference to the
one-row function because this table is often nearly empty. Even D's
unconstrained warmup in reverseLookupB sampled the whole-table predicate
14 times. The plan affects cost only.

The receipt trigger independently requires the same address on an
inline holder. Both sides still compare their logical keys, epoch,
transaction, origin and role evidence. A missing address, unproven role
or substituted original aborts the creation. [Signed coverage](../../../services/kernel/test/semantic/book-create-home.test.ts)
clears the address after installation to verify rollback. The durable
page, replay, later edits, generic holder installation, restart and
checkpoint release all use the original logical identities.
