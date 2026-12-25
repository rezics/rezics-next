# Choosing a design before increasing load

Use this model to decide which native change to test. Two independent inputs serve different purposes.
The first prices actual visits around a shared Subject. The second asks what a fixed Book control
would cost on A. An admissible budget is a candidate for engineering. Only a measured run can establish
[acceptance](../../goals/performance.md#acceptance).

Use [parallel work on shared knowledge](parallel-creation.md) to distinguish
the critical path, physical conflicts and the held capacity of each stage.

## From product actions to work

A person may open a Character before any Realm exists, follow a credit, read a discussion or return to
a saved chapter. Global knowledge is reusable. Authority, exact revision, locale and personal selections
still belong to each read. Preserve the first page, proof and withdrawal at the final observation.
A vote has its own personal receipt, later aggregate, retries and recovery. A post needs a durable receipt
and visibility to the next eligible reader. No live stream is assumed.

For a vector of original arrivals λ, let V count required visits per original and H be service demand
per visit. The mean demand at resource k is

```text
D[k] = fixed[k] + Σ_i λ[i] Σ_j V[i,j] H[j,k]
D[k] ≤ budget × capacity[k]
```

Use seconds per visit for held slots, core-seconds for CPU, equivalent serial service for a device
and statements for SQL work. Charge failures, retransmission, visibility probes and background work
on their own rows. A held slot can include a network wait. It cannot be added to CPU time to obtain
latency. At fixed prices and mix the smallest resource limit bounds the offer. Prices can change with
load and placement. This follows the operational laws in
[Denning and Buzen](https://cs.uwaterloo.ca/~ijdavis/teaching/2016winter/cs446/p225-denning.pdf).
[Google SRE](https://sre.google/sre-book/handling-overload/) describes why request counts alone
obscure different service costs.

### A check against separate product observations

The [native M1 driver](../../../services/kernel/test/performance/shared-subject-http.test.ts)
uses a three-second arrival schedule on B, real authentication, durable actions and active workers.
It raises fixture write limits and omits OpenSearch. Each active lane contributes twelve original
arrivals at 250 ms intervals. Forum alternates Following and a 20-post page, encyclopedia alternates
entry and links, reading alternates chapter and private resume. The two voters serialize only their
own changes and personal readbacks. For the release case also submit a chapter, reply and cited
correction together at 750 ms. Compare shared identities with distinct identities in both orders.
The 250 ms and 1,000 ms budgets for ordinary and additional actions respectively are provisional.

[Measured samples](models/shared_demand.csv) include the application observer's statements and
process CPU between first dispatch scheduling and completion, followed by a separate drain.
[The arithmetic](models/shared_demand.py) fits each read or vote price from the solo phases only.
Each row below combines both orders. Times for all originals are in the
[journey evidence](shared-subject-journeys.md).

| Revision on B | Correct / offered | Late | Forum SQL / visit | Encyclopedia | Reading | Vote |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 364faf842524a | 588 / 588 | 138 | 139.5 | 31 | 277 | 244.25 |
| 432d1de63f177 | 588 / 588 | 126 | 139.5 | 31 | 277 | 244.25 |
| 54f427599a6ee | 588 / 588 | 79 | 139.5 | 31 | 200.5 | 244.25 |

The ordinary combined prediction is 12 × (139.5 + 31 + 200.5 + 244.25) = **7,383** statements.
All four combined observations on the last revision recorded 7,380. Across the three revisions,
two orders, both vote placements and both four-lane placements the maximum absolute error divided by
observed statements is **0.0652%**. The maximum relative error for the same additive CPU model
is **119.34%**. Reject that CPU predictor. Statement counts alone cannot predict queue waits,
CPU, service rates or tails. Repeated fixtures and operations limit the scope of this check.

A harder test uses the mean old incremental charge of **2,529** statements for the three extra actions.
The last revision then projects 9,912. It observed 9,528 and 9,561 on the same Subject, 9,665 and
9,353 on separate Subjects. Maximum error is **5.98%**. Both groups had 24 late originals out of 102.
A shared identity alone does not explain these delays. At the tested mix the last solo vote and
reading terms account for **72.3%** of the four-lane statement prediction. Removing half the vote
work could save 1,465.5 statements per phase, removing all encyclopedia work only 372. Keep the
exact confirmed personal choice and independent count recovery in the next vote experiment.

### Shared knowledge and dependent work

The [Character evidence](character-journeys.md) gives 18 SQL calls for the direct visit and
17 + 20r for the directory at r = 0, 1, 2 visible adoptions, down from 17 + 45r.
For h eligible inheritors and l independent local selections a single Global correction changes
one Global selection and h inherited selections. Preserve all l pins and old citations. If v additional
copies or indexes require publication, charge their actual writes and settlement. Do not infer v from
the number of pages whose displayed value changes. For a correction frequency e and measured
per-destination work c, a full propagation strategy costs e × v × c per second. A shared authoritative
selection checked at read time instead costs the eligible read rate times the additional check.
Pay every privacy and withdrawal check either way.

[MediaWiki's job queue](https://www.mediawiki.org/wiki/Manual:Job_queue) motivates measuring indirect
updates separately. [TAO](https://files.usenix.org/s3fs-public/cdn/atc13-bronson.pdf) gives a precedent
for keyed, ordered association lists. Use bounded key and tie seeks where the owner can prove complete
coverage. An independently authorized, verified fill can prevent duplicate rebuilding as in
[Scaling Memcache at Facebook](https://www.usenix.org/system/files/conference/nsdi13/nsdi13-final170.pdf).
A late fill cannot supersede a withdrawal. Never use a stale positive assertion for authorization.

## Book control on one A

A complete ranked visit in the [mounted issuer](../../../scripts/performance/mixed-api.js)
is two sequential ordered pages with evidence, then a linked Detail with its own full digest.
Its linked read earns no extra original. The required D / S / C visit rates of 750 / 150 / 100
therefore require **900 Detail calls, 300 Search page calls and 100 Create calls per second** before
probes, failed work and retries. The older [single-A model](single-a-executable-model.md) uses
different fixtures and release paths.

### What the current service would cost at frozen prices

The [reduced observations](models/single_a_demand.csv) come from three 20-second full-mix
arms at 32c29d0557f3a with the 24-Book corpus. The arm named candidate is the stock all-lanes
arm following the masks. Both control arms are stock readers from the summary grouping trial.
Each run used 400 virtual users, 40 data connections, four bearer permits and 32 normal permits.
All 20,000 originals per full arm remain in the issuer counts. The issuer and service traces have
different boundaries. Count a permit intersecting the window only for its actual overlap.
For the following price extrapolation use full holds of successful HTTP starts inside the window,
including any tail after the end. Count one leader's normal hold once, even when several identical
visitors share its work. Keep bearer occupancy separate. HTTP success alone cannot qualify content.

| Arm | D / S page / C mean normal ms per successful HTTP | Normal slots occupied | Slots at target with observed sharing | Per-leader prices without sharing | Data sessions at target |
| --- | ---: | ---: | ---: | ---: | ---: |
| candidate | 135.43 / 302.29 / 839.62 | 31.96 | 296.54 | 532.56 | 255.98 |
| control | 144.63 / 314.13 / 824.48 | 31.96 | 306.85 | 561.18 | 263.68 |
| control2 | 147.03 / 319.51 / 869.33 | 31.95 | 315.11 | 582.12 | 267.70 |

The first arm's components are 121.89 + 90.69 + 83.96. Even eliminating Detail entirely leaves
**174.65** normal slots at these prices. No one route fix closes the gap. These are saturated,
success-conditioned averages. At lower utilization holds may fall substantially. Failed admissions,
additional probes, wrong answers and the cost of preserving a distinct result for each visitor can
raise costs. The extrapolation identifies a required change in work or waiting. It does not imply
that installing 297 slots is sufficient.

### A falsifiable budget for the replacement

The following numbers are design requirements chosen for sensitivity analysis. They have no measured
hit-rate or service-time guarantee. Try a separate 1,050/s offer for 60 s to allow for end effects,
while retaining the original 1,000/s diagnostic. The budget uses 80% of each resource. One listener
owns all its allocations. For two or four listeners allow the busiest to receive 1.1 times an equal
share. Preserve each aggregate cap. A second process can divide the listener work. It does not divide
the SQL or device work or preserve cross-process in-flight sharing automatically.

| Service budget per HTTP call | D | S page | C |
| --- | ---: | ---: | ---: |
| Serial native exchanges | 3 | 6 | 8 |
| Other normal hold, ms | 3 | 6 | 36 |
| Normal hold with 2 ms per exchange | 9 | 18 | 52 |
| Data lease, ms | 6 | 13 | 47 |
| Bearer hold, ms | 0 | 0.5 | 2 |
| Listener CPU / total foreground CPU, ms | 0.65 / 2 | 1.2 / 6.2 | 2 / 8.8 |
| 8 KiB miss / data write / WAL pages / sync | 1 / 0 / 0 / 0 | 4 / 0 / 0 / 0 | 8 / 20 / 12 / 1 |
| Additional normal hold on stock fall-through, ms | 281.78 | 805.28 | 869.33 |

The fast case pays for all exchanges and still pays the entire slow surcharge on an assumed 0.5%
of calls. The normal and data surcharges take the largest observed successful leader mean for each
route across the three windows. The other CPU and device surcharges are explicit hypotheses in
[Design](models/unified_capacity.py). Charge 1.25 fixed cores inside an 11-core envelope and
60 device-ms/s of background work. The 35 / 79 / 220 µs read, write or WAL, and sync prices are
conditional serial equivalents from the earlier model. The database-only control is separate.
Replace probe and competitor allowances with measured simultaneous demand before qualification.

At this point the busiest listener requires **24.96 / 32** equivalent normal slots,
18.97 / 40 sessions, 0.42 / 4 bearer permits and 0.743 listener cores. Combined CPU is 7.26 / 11.
The device uses 69.52%. At 1,000/s with no slow path or skew, normal cost must fall to the proposed
8.1 + 5.4 + 5.2 = 18.7 slots. There is no evidence that the existing owners achieve these prices.

| Vary one assumption | Largest offer inside the budget, originals/s | First constraint |
| --- | ---: | --- |
| 1 listener | 621.64 | Listener CPU |
| 2 or 4 listeners | 1,076.91 | Normal permits |
| No slow cases | 1,142.86 | Discovery publication share |
| 1% slow cases | 949.08 | Normal permits |
| 5% slow cases | 486.81 | Normal permits |
| 250 µs uncached reads | 537.29 | Device |
| Three additional misses per Detail | 1,057.90 | Device |
| One retained context for 300 s per Search | 5.33 | Search contexts |

At 1,050/s change **one** price at a time. The exchange limit is 2.105 ms, common slow fraction
0.5951%, device read service 62.77 µs, or 3.17 extra misses per Detail. Spending all limits
simultaneously is invalid. With every other route always fast, the permit-only slow fractions
are 1.366% for D, 1.434% for an S page and 3.985% for C. Even a single equally frequent unsupported
Detail out of 24 would exceed that first budget. A high hit ratio on one selected title is inadequate.

### A finite queue counterexample and a bounded alternative

The [discrete replay](models/book_schedule.py) uses the actual 20-slot order, 150 VUs, 60 s,
two listeners, seed 27 and independent random placement with shares 55% and 45%. Hold one VU
until the original's last step. Charge all three steps to its process, releasing and reacquiring a
normal permit at each boundary. Each process has a FIFO queue and 16 permits. Every issued step
is assumed to return the exact correct response. No network time, additional CPU or storage queues,
timeouts, independent publication delay or user think time are simulated here. Check those separately.
A result is timely only strictly before the end. Rounding each service component up to a microsecond
avoids a credit for fractional work.

| Calendar | Peak VUs | Dropped originals | Timely D / S / C | Correct but late D / S / C | Complete Search p50 / p95 / p99 ms on issued work |
| --- | ---: | ---: | ---: | ---: | ---: |
| Even slow calls | 37 | 0 | 47,242 / 9,442 / 6,294 | 8 / 8 / 6 | 45 / 47.86 / 331.02 |
| Independent 0.5% | 46 | 0 | 47,242 / 9,441 / 6,294 | 8 / 9 / 6 | 45 / 50.19 / 326.79 |
| Contiguous slow calls by route | 150 | 5,833 | 42,869 / 8,566 / 5,712 | 7 / 7 / 6 | 45 / 45 / 511.82 |
| Uniform work per route | 34 | 0 | 47,242 / 9,441 / 6,294 | 8 / 9 / 6 | 54.46 / 56.30 / 61.00 |

The even and contiguous cases spend the same **283 / 94 / 31** slow calls, counted on issued
steps by route. Contiguous means a fixed number of costly requests, independent of elapsed time.
Dropped originals extend the calendar. The issued-only p95 masks those losses. In the contiguous
case just 8,478 of the original 9,450 first Search pages meet 200 ms. The uniform alternative
assigns the same expected surcharge to every call, with normal holds capped at
**10.409 / 22.027 / 56.347 ms**. This is a replacement cost target. A cache cannot obtain that
bound simply by averaging its misses.

An independent periodic construction cycles listeners separately within each original type.
The input and assignment repeat every 40 offers on two processes. Include all jobs still active from
preceding periods. Holding the same permit continuously across the complete Search gives peak loads
of **13 and 13**. The four-process analogue needs 7 / 8 / 8 / 7, leaving no local reserve on two
processes. This is a normal-permit scheduling witness. The deployed socket policy makes no such
assignment guarantee. At exactly 1,000/s for 20 s even the dispersed model finishes only
14,992 / 2,993 / 1,995 in time. Preserve this result and every late original.

### What survives the native paths

The first budget is a target for a redesigned protocol. The current normal Detail has distinct
visibility and security preparation, authorized holder and coverage, exact summary, and related
keyword observations. See [eligibility](../../../services/kernel/src/semantic/eligibility.ts),
[reading](../../../services/kernel/src/semantic/subject-reading-application.ts) and
[closing the summary](../../../services/kernel/src/semantic/book-card-publication-store.ts).
The ordinary new Book also has keyword and quantity claims. The single-label birth specialization
cannot price the Create lane. The [sensitivity calculation](models/native_screen.py) varies only
the count of serial exchanges. The last row substitutes observed mean SQL counts per successful
leader, a proxy that need not equal network exchanges.

| D / S page / C exchanges | Limit at 2 ms, originals/s | Largest mean exchange ms at 1,050/s |
| --- | ---: | ---: |
| 3 / 6 / 8 | 1,076.91 | 2.1045 |
| 4 / 6 / 8 | 994.11 | 1.7990 |
| 4 / 6 / 20 | 901.67 | 1.5073 |
| 4 / 6 / 28 | 849.04 | 1.3602 |
| 13.71 / 39.14 / 56.78 | 329.96 | 0.3748 |

At 105 births/s and 40% on a single home the lock can consume at most 19.05 ms on average
with the same reserve. Even 22 submissions inside that interval require **0.866 ms or less**
per submission with zero remaining work. The 20-exchange design requires an actual replacement.
Move immutable work ahead of lock acquisition, coalesce bounded dependent facts, retain exact
authority and durable replay and measure the residual interval. [PostgreSQL pipeline mode](https://www.postgresql.org/docs/18/libpq-pipeline-mode.html)
can overlap independent commands. Commands depending on earlier results still need a decision
boundary. The native driver must actually support the protocol. Counting concurrently created
promises provides no submission saving. An idle SELECT cannot by itself
price the conditions inside a saturated writer.

Checking an unrelated new Book in the same home can also lose a previously valid published
summary. Model a set of fresh summaries with no subsequent repair. For n equally spaced writes
and probability p of writing the reader's home, a read after i writes sees an unchanged home with
probability (1 − p)^i. Average over i from zero through n − 1.

```text
exposure(n, p) = 1 − [1 − (1 − p)^n] / (n p)
```

Uniform placement across 4,096 homes gives 0.38%, 20.87% and 48.95% after averaging over
32, 2,000 and 6,300 writes respectively. With 40% of writes in one home and the rest spread
uniformly, the final average is 99.96% for readers of that home and 34.70% for each other home.
Weight by actual reader placement. A changed stamp does not prove a changed fact. A single extra
2 ms observation at 48.95% of 945 Detail calls/s with 1.1 skew costs **1.02** equivalent permits
against only 0.64 remaining in the first budget. The [summary implementation](../../../services/kernel/src/semantic/book-card-publication.ts)
rechecks the selected inputs inside the closing repeatable-read snapshot after a home change.
A different selection, authority, media proof or release still has to prevent stale disclosure.
The model gives the exposure, not how often a recheck will succeed.

### The cost of an additional independent read

The [four restored Detail offers](shared-subject-journeys.md#reading-an-unchanged-work-with-its-current-references)
expose a feedback effect. With the same 24 works, a shorter initial read leaves fewer coincident
requests waiting on that work. Count the fraction `f` of successful listener starts holding a Normal
permit. The remainder are a proxy for requests that joined another read. Let `B` be seconds held by
visibility work starting in the 20 s window through drain. Holding prices and sharing fixed, 750
correct originals/s need mean paid occupancy at most `1000 × (32 − B/20) / (750 f)` ms.
Reserve 20% by replacing 32 with 25.6. This necessary estimate ignores failure work, burstiness,
queueing and the final completion boundary. A joined request retains its original deadline.

| Arm | Paid / successful starts | SQL per paid start | Hold ms | Probe s | Limit / at 20% reserve ms | All SQL | Listener CPU s / peak MiB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Bounded | 10,267 / 14,121 | 10.28 | 60.42 | 6.57 | 58.08 / 46.34 | 106,382 | 24.80 / 859 |
| Original | 7,076 / 13,360 | 13.02 | 89.37 | 8.99 | 79.43 / 63.31 | 93,265 | 24.42 / 782 |
| Original | 6,547 / 12,760 | 13.06 | 97.26 | 6.69 | 82.29 / 65.66 | 86,268 | 24.72 / 792 |
| Bounded | 8,733 / 13,874 | 10.15 | 72.65 | 6.88 | 67.06 / 53.50 | 89,425 | 25.16 / 836 |

Listener starts use the server clock and can cross the issuer window. Score only issuer outcomes.
The independent probe calls, including failures, cost 793 / 1,136 / 750 / 774 SQL submissions.
The shorter paid path still issued more total statements in both pairs. Its paid share rose to
72.71% / 62.95%. With entirely distinct keys even a zero-probe budget allows only 42.67 ms.
The old scalar and preview exposure, charging shared calls to every participating holder, was
155.59 / 156.84 permit-seconds. That exposure cannot be added to the measured hold reduction.

We priced an independently current target snapshot on the same checkout for an eligible
published root without a cover. [PostgreSQL COMMIT AND CHAIN](https://www.postgresql.org/docs/19/sql-commit.html)
starts a new transaction with the previous characteristics. Reapply the remaining timeout and
use a different transaction identity for all evidence. Saving one standalone commit per eligible
paid start at the measured mean gives 3.69 / 4.49 ms against gaps of 2.34 / 5.60 ms. This assumes
the replacement submission costs as much as the old setup, all starts qualify, and no extra wait
or loss of sharing. Neither price funds the reserve. Reject a stale reference after intervening
withdrawal, any digest change, extended deadline or lower useful throughput in either order.

Run `python3 -B detail_holders.py ARTIFACTS` from the models directory for
[issuer and resource totals](models/detail_arms.csv) and add `--charges` for
[status, permit and branch costs](models/detail_charges.csv). A branch mark covers the invoking
request context, which may serve multiple holders. These marks cannot count property resolutions.

#### Reusing the checkout lost one comparison

A `mxk8ls22-7424218c` repeated the 20 s Detail-only offer against the same bounded holder.
The outer arms added `fb9e3fb02991f`. All four attempted 15,000 original visits with 5,000
unused Search and Create slots and the independent publisher probes. The exact scheduled
percentiles include late successes. The budget count requires correct completion inside both
the 20 s window and the first 100 ms from the original slot.

| Checkout in order | In window | Late exact | Overload | Within budget | Scheduled exact p50 / p95 / p99 ms | SQL per paid start | Mean Normal ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Retained | 13,657 | 92 | 1,251 | 5,238 | 110 / 187 / 320 | 9.56 | 75.63 |
| Separate | 13,702 | 80 | 1,218 | 4,981 | 111 / 189 / 241 | 10.56 | 76.52 |
| Separate | 13,725 | 58 | 1,217 | 5,908 | 106 / 188 / 261 | 10.48 | 73.02 |
| Retained | 14,048 | 76 | 876 | 7,243 | 98 / 177 / 240 | 9.59 | 67.02 |

The native fixture completed. All k6 exits were 99 and all-offered p95 and p99 remain
unavailable. The 24 English probes agreed across arms. Each intervening tag withdrawal
removed the visible tag both in flight and on the next request. All arms observed three
publisher probes despite 4 / 7 / 4 / 3 failed visibility requests. One fewer submission
per paid start failed the first useful-rate comparison by 45 originals, with a 79 ms
increase in scheduled exact p99. We withdrew this change even though the reverse comparison
gained 323 completions. Keep the independently qualified narrower holder.

Use `--chain` for [these arms](models/chain_arms.csv) and
`--chain --charges` for [work through drain](models/chain_charges.csv). The
[readiness census](models/chain_waves.csv), using `--waves`, groups at most four eligible
Summary signals observed together. At zero added delay the two separate-checkout controls
have 4,188 and 4,566 potential duplicate transaction setups. These are upper bounds.
Any grouping still owes current source and authorization decisions, deadline handling
and individual fallback. A longer window changes the observed arrival process.

### Repricing on different processes

The [six independent arms](shared-subject-journeys.md#process-count-at-fixed-total-resources)
were held out from the original three-window prices. Use the median successful HTTP hold per
route from the original three arms. Given each held-out arm's exact successful HTTP counts,
multiply by those prices and compare to the full measured holds of those successes. Signed
errors are (estimate − observed) / observed. The last column is the full charge for requests
starting inside the window, divided by duration. Some of their work ends after the cutoff.

| Arm | Estimated successful permit-s | Observed successful permit-s | Error | Mean equivalent permits spent on HTTP errors |
| --- | ---: | ---: | ---: | ---: |
| p1 | 296.47 | 448.23 | -33.9% | 10.89 |
| p2 | 332.24 | 475.26 | -30.1% | 9.57 |
| p4 | 414.84 | 455.65 | -9.0% | 9.67 |
| p4r | 276.77 | 465.41 | -40.5% | 9.98 |
| p2r | 554.25 | 542.94 | +2.1% | 5.55 |
| p1r | 475.46 | 534.01 | -11.0% | 5.84 |

Three arms miss a 20% engineering tolerance even with the successful HTTP counts supplied.
Reject transferring those prices across loads or process counts. Keep them only as a stress
surcharge. A replacement must report the fraction of work shared, time per database submission,
active listener delay, work spent on rejected calls and each publisher's lag separately.

### Which prices survive higher traffic

In [the three independent offers](shared-subject-journeys.md#a-fixed-mix-below-the-target),
different demands share the same 32 Normal permits, current permission checks and active
publication. The [ledger](models/offer_pressure.csv) clips each occupied interval to the
offer. An unsuccessful HTTP response can consume a permit even when the issuer correctly
rejects the action. The original [process comparison](models/process_pressure.csv) spent
9.90, 8.93, 9.55, 9.04, 5.48 and 5.81 such permits on HTTP failures, in offer order.
These are the in-window parts of the full charges above.

| Offered/s | Occupied / 32 | On errors | Mean hold per successful leader in ms, Detail / Search page / Create | Mean SQL submissions, same order |
| ---: | ---: | ---: | --- | --- |
| 20 | 2.13 | 0.11 | 28.01 / 208.48 / 153.06 | 15.93 / 72.34 / 49.80 |
| 60 | 9.18 | 2.44 | 48.26 / 317.16 / 379.79 | 15.74 / 58.12 / 117.26 |
| 120 | 31.57 | 11.83 | 171.83 / 570.12 / 778.45 | 14.17 / 40.43 / 82.29 |

At 120/s, Create HTTP failures held 8.43 permits and Search failures another 3.40.
A larger queue cannot undo this work. At 60/s the p95 Normal waits were below 0.17 ms
on all three paths, yet 131/180 searches failed. Treat that condition separately from
overload at 120/s, where the corresponding waits were 346 / 296 / 346 ms.
The listener's p95 / p99 delays beyond a 20 ms timer were 3.28 / 23.88, 4.58 / 26.65
and 12.77 / 34.51 ms. A stalled callback counts once. An independent sampler's SELECT 1
median / p95 / p99 was 0.57 / 3.71 / 5.83, 0.45 / 2.71 / 3.57 and 0.55 / 4.34 / 8.10 ms.
That sample uses its own connection. Pricing every submission at its median would ignore
actual service, scheduling, waits and contention.

[Reprice](models/offer_screen.py) each arm using the successful HTTP leaders it actually
served and the **20/s** hold prices. Full charges include work ending after the cutoff.
The [counters](models/offer_demand.csv) include the listener's auxiliary probes and
replays, excluded from original credit. The second calculation holds the successful
price of each arm fixed and asks what the complete workload would need with every HTTP
call paying as a leader, no failures and no extra probes. At the 75/15/10 mix that is
0.90 Detail, 0.30 Search pages and 0.10 Creates for each offered original.

| Offered/s | Predicted / measured successful leader permit-s | Error | Conditional ms per original | At 25.6 permits, originals/s | Cost cut needed at 1,050/s |
| ---: | --- | ---: | ---: | ---: | ---: |
| 20 | 40.56 / 40.56 | calibration | 103.06 | 248.40 | 76.34% |
| 60 | 74.43 / 134.90 | −44.83% | 176.56 | 144.99 | 86.19% |
| 120 | 90.63 / 404.45 | −77.59% | 403.53 | 63.44 | 93.96% |

Reject transfer of the 20/s prices. The conditional calculation is a design screen with
a hypothetical 20% reserve. It excludes sharing, selection effects on prices, extra
probes and failed work. It cannot establish a throughput bound for other policies.
Even at the 20/s prices, zeroing every submission beginning with BEGIN, START,
COMMIT or ROLLBACK would remove only 12.10 of the 103.06 ms if all other prices stayed
fixed. The 1,050/s budget allows just 24.38 ms per original. Reducing a single exchange
or splitting listener processes cannot close the gap under these assumptions.

At 60/s, the 111 successful HTTP Create calls starting in the window, including
probes, used 284 ROLLBACKs. The fifteen failed calls used 165. Keep commands
serializable and retry the [complete transaction](https://www.postgresql.org/docs/18/mvcc-serialization-failure-handling.html).
[Predicate locks](https://www.postgresql.org/docs/18/transaction-iso.html)
can cover more than one application key. Different home numbers alone cannot identify
the conflict. Compare new-key predicates and transaction residence separately, recording
SQLSTATE, failed stage, lock scope, replay and each queue. Retain the
[early and final History checks](transactions-and-web.md#hold-the-account-seal-when-inserting-a-new-key).

### What an additional rank check could recover

A reader with a refused second page must restart. Use [the same issuer ledger](models/offer_stages.csv)
to price an optimistic intervention that fixes every such refusal immediately, produces a correct
continuation and discloses the linked Detail at zero additional cost. Among 4 / 35 / 74 second-page
restarts at 20 / 60 / 120 per second, only 4 / 35 / 66 had occurred before cutoff. Even this
intervention adds at most **0.20 / 1.75 / 3.30** on-time searches/s on the recorded schedules.
The fastest first pages of those journeys already took 142 / 142 / 595 ms. None can regain the
optional 100 ms whole-action diagnostic. Keep the 200 ms first-page measure separate.

[The previous attempt](neon-qualification.md#matched-a-decision-on-late-cut-recovery) also
lost useful work in its pair. Do not add an automatic replay to the saturated path. A future
recovery would need proof of a changed, non-null copy cut, unchanged observation and exact
parent, a single shared change allowance and a new disclosure proof. The current refusal
code combines several failed checks and cannot establish those preconditions.

### The remaining cost of a successful birth

The [matched experiment](shared-subject-journeys.md#combining-initial-book-page-evidence)
uses 60 originals/s for 20 s. Apply [the same single-A screen](models/offer_screen.py) to
[the four arms](models/writer_pressure.csv), with 25.6 of 32 permits available after reserve.
It counts 0.9 Detail, 0.3 Search page and 0.1 Create service demands for each complete mixed
original. A successful Search includes a second page and the selected Detail. The screen
excludes failed work and probes as separate arrivals. Its prices include any retries paid
inside a successful leader. They do not transfer across traffic levels without evidence.

| Arm | Observed occupied permits | Failed occupancy | Successful HTTP Create ms | Full-mix ms | Conditional originals/s |
| --- | ---: | ---: | ---: | ---: | ---: |
| Original | 9.710 | 2.586 | 332.419 | 178.397 | 143.50 |
| Combined | 6.981 | 1.411 | 290.717 | 129.103 | 198.29 |
| Combined, reverse | 7.390 | 1.714 | 264.699 | 137.658 | 185.97 |
| Original, reverse | 11.117 | 3.408 | 451.367 | 191.625 | 133.59 |

Even the cheaper combined arm would spend 26.47 permits on 100 successful Create
leaders/s alone. The 1,050/s planning offer permits 24.38 ms across all lanes per original.
The combinations require 81.1% and 82.3% less work to fit that screen. Observed mean
occupancy at 60/s was low and normal admission p95 for Create was at most 0.020 ms.
A larger pool cannot explain why the original offer already missed so many writes.
Do not multiply the conditional rates by process count.

**Choose the next writer experiment by native work.** PostgreSQL returned 375 / 318 /
307 / 574 serialization failures inside the in-window HTTP starts. The opening six
seconds account for 256 / 226 / 222 / 249. The reverse original still has 325 later.
Each failed statement locates the reported error, which can be far from the dependency
causing it. The [listener costs](models/writer_cost.csv) retain the counted rollbacks,
command retry counters, other SQL errors and discarded occupancy separately. In the reverse
original 574 statements returned 40001 and the command counters recorded 572 retries.
Do not use either as an original-request denominator.

A new Book and its first revision each receive a resource role. In the original
[Access function](../../../services/kernel/db/access/schema.sql), a fresh frontier is
inserted at zero and immediately updated to one to obtain its processed time. Insert
one and return the time on the fresh path. Preserve the strict increment when an
insert yields nothing. The install singleton, advancing an older grant, future
boundaries, current inverse, locks, withdrawal, replay and the serializable command
remain observable obligations. Attribute **zero** direct client submissions to this
change. At fixed attempts, 446 / 410 / 384 / 625 grant stages reached identity birth.
If both resources were new, removing two internal updates at each such stage would
avoid 892 / 820 / 768 / 1,250 updates, plus any saved work on earlier exits.

Only 19 / 318 and 12 / 307 combined failures surfaced on grant initialization.
Even removing all of those requires another 45 / 50 fewer errors elsewhere to achieve
a 20% decrease per arm. An index-page predicate can overlap across homes. Multiple
holders in one-second samples cannot identify a causal edge. Compare fresh restores
with combined page evidence held constant and reverse the order. Look for a decrease
in rollback work and more timely originals without displacing Search, Detail or either
publisher. Discard a gain limited to moving the error site or reducing client probes.
Keep PostgreSQL's [complete transaction retry](https://www.postgresql.org/docs/19/mvcc-serialization-failure-handling.html)
and charge every failed attempt.

The [new paired offer](shared-subject-journeys.md#initial-resource-roles-and-competing-searches)
rejects this change. Grant-stage reports decreased but the other stages and leases did not
improve consistently. Direct insertion also lost successful births in the reverse pair.

#### Can a narrower writer queue fix the losses?

The [listener overlap counts](models/role_overlap.csv) include every Create HTTP start inside
the same four offers, including probes and replay. A peer is another Create active on the
same listener at the instant the request enters. Count HTTP intervals on the monotonic clock,
including those crossing the window. A single request can receive many serialization errors.

| Other Creates at entry | Requests | Saw 40001 | Reports | HTTP failures |
| --- | ---: | ---: | ---: | ---: |
| None | 182 | 70 | 137 | 0 |
| One | 90 | 48 | 148 | 1 |
| At least two | 230 | 204 | 1,145 | 63 |

In forward order 16/84 entries with at least two peers failed, rising to 47/146 in reverse.
The other groups lost 0/168 and 1/104. Admission sees a congested system. These counts cannot
tell whether delaying the third writer will release the system or just consume its deadline.
Even 45 of 146 requests with **no overlapping Create throughout** saw 56 reports. Only nine
of these 146 had no overlap with a tracked Discovery birth relay, allowing two milliseconds
of clock uncertainty at each edge. None of those nine saw a report. This is a duration-biased
subset. A long request has more opportunities to overlap. The relay interval covers one part
of the workers. At entry, 185/302 with an active relay and 131/191 without one saw a report,
with nine ambiguous entries. Neither measure identifies the dependency behind an abort.

The 170 first-pass successful requests witnessing the combined birth took a mean 65.86 ms in
pool wait, transaction body and commit. [The reducer](models/writer_overlap.py) excludes the
home gate, time mint and Access preparation. It does not isolate the native lock. At that fixed
price one serial lane with 20% reserve would allow only 12.15 successes/s before retries.
At 105 births/s the demand is 6.92 lanes, requiring at least nine after reserve.
Keep independent home admission. The next experiment should remove work inside the write
transaction and observe both publishers. A general two-writer limit fails this screen.

**How much work would a cap have to remove?** Replay the
[measured offers](models/create_queue_population.csv) in order of first Normal queue
entry. Hold other traffic's permit intervals fixed, including overlap at the edges.
Charge each Create continuously from first grant to response, including backoff.
Find the earliest start after release and the previous start that respects both the
Create cap and 32 total permits over the whole span. Shift issuer completion by the
change in listener completion. Require both arrival plus two seconds and the original
end of offer. Continuous charging overprices backoff, and the real deadline starts
slightly later. This replay uses future intervals to price a proposal.

| Arm | Completed in offer / original slots | Still credited at eight places, charge until expiry | Work removed at expiry, s | Reduction needed to keep all winners and add one |
| --- | ---: | ---: | ---: | ---: |
| Role A | 110 / 120 | 109 | 1.35 | 17.6% |
| Role A reversed | 101 / 120 | 100 | 2.95 | 12.7% |
| Role B | 114 / 120 | 114 | 0.22 | 5.1% |
| Role B reversed | 91 / 120 | 85 | 13.13 | 36.1% |
| H60 | 104 / 120 | 103 | 0.25 | 17.0% |
| H120 | 43 / 240 | 19 | 156.14 | 82.1% |

The [price ledger](models/create_queue_prices.csv) includes caps 1, 2, 4 and 8. The
19 at H120 already require 41 waiting positions against a budget of 30 plus two
reserved returns. All four fixed-cost caps exceed that budget on H120. Dropped
work never contributes a completion.

For the last column, keep the full offered demand. Use the first six seconds and
the remaining fourteen separately. Let m be the mean span of successful first
passes with more than 30 statements, no rollback and, where instrumented, combined
birth without a serialization report or contention retry. In Role A and its reverse
only two qualify per opening window. For a request of length h, find the first
[congested entry](models/create_queue_entry.csv) in its lifetime with at least k
other Creates. Let p be elapsed time since first grant then, floored at zero.
Leave unexposed requests, probes, replay and clean passes unchanged.

At relief x charge a retrying winner h − x max(0, h − min(h,m) − p). A failed
original needs h + m − x max(0, h − p) to fund a successful completion. Search for
the first x that preserves every winner and gains another, rounded up to 0.1%.
Role A requires saving 3.90 s and buying 2.90 s of completion work. H120 needs
236.79 s and 70.66 s. Even before retry costs an eight-place cap with 20% reserve
allows only 64 ms per success at 100/s. Keep the existing independent homes.

#### Can unrelated homes stop sharing an index page?

The [four Role arms](models/role_homes.csv) recorded 80 one-second samples with
507 page-level predicate locks on the primary index of `core.partition`. In at
least 34 samples distinct holder processes outnumbered the distinct index pages
in this group. This proves co-residence only. A committed transaction may still
contribute to a predicate lock, a process can read several pages, and a reader
need not conflict with a writer. The top-96 limit applied on 47 samples. None of
the 17 absent page groups disappeared behind this limit. Keep unknown groups
separate in every follow-up.

For a uniform writer choose one of 4,096 homes. Draw k other independent homes,
each excluding the writer's own home. A leaf holding m keys is selected with
probability m/4,096, then avoids all other selections with probability
`((4096 − m) / 4095)^k`. Weight each leaf before averaging. With eight other
draws and [even leaf occupancy](models/home_prices.csv), sharing falls from
50.05% at 12 leaves to 7.86% at 96. For 8 KiB pages, one root and one metapage,
that costs 112 → 784 KiB. This excludes splits, page churn, predicate promotion,
reads of more than one key and additional dirty writes. With all readers and
writers on the same home, changing leaf occupancy cannot separate their keys.

Use PostgreSQL's [B-tree fillfactor](https://www.postgresql.org/docs/19/sql-createindex.html)
to vary the initial spacing on disposable, fully restored clones. Rebuild the
same primary index in **both** arms at 90 and 10, then reverse the order. Hold
the complete serializable command, History, projection, 60/s offer and both
publishers fixed. Measure the actual index bytes, access plans, retries,
Normal cost per timely durable original, Detail, Search and both drain states.
Reject a result confined to lock counts, or a rollback reduction that displaces
completed visits. A [serialization failure](https://www.postgresql.org/docs/19/transaction-iso.html)
still requires the full retry. Changing isolation is outside this experiment.

Reproduce the counterfactual with `python3 models/home_pages.py`. Supply the
four-arm artifacts directory to recover the separate lock samples and the total
installed index bytes of the home table at both ends.

#### Wider spacing does not reliably improve visits

In A `mxkjqzyh-78da3090`, the [four restored copies](models/layout_writers.csv)
used the same native History path, projection, publishers and 4,096 homes.
Each received 900 Detail, 180 Search and 120 Create offers over 20 s. These
are **45/9/6 per second**, well below the separate 750/150/100 control.
Point and change plans retained the primary index. Main fork sizes include
internal blocks. The observations cover neither exact leaf occupancy nor the
specific blocks used by any conflicting transaction.

| Fill / blocks | Detail / Search / Create on time | Within 100 ms | Create late / failed | Create 40001 | Normal ms per timely birth | CPU s / peak MiB / WAL MiB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 90 / 14 | 899 / 44 / 116 | 886 / 0 / 61 | 0 / 4 | 242 | 260 | 18.3 / 729 / 86 |
| 10 / 110 | 899 / 68 / 112 | 841 / 0 / 41 | 0 / 8 | 257 | 384 | 20.2 / 751 / 77 |
| 10 / 110 | 899 / 63 / 114 | 864 / 0 / 59 | 0 / 6 | 182 | 298 | 19.6 / 701 / 72 |
| 90 / 14 | 899 / 56 / 99 | 678 / 0 / 28 | 1 / 20 | 412 | 778 | 21.6 / 714 / 113 |

Each Detail remainder was late. [Search](models/layout_routes.csv) had
1 / 1 / 0 / 0 late and 135 / 111 / 117 / 124 failed originals. Its complete
successes increased in both directions, but none met 100 ms. [Both publishers](models/layout_stages.csv)
caught up with every durable birth by the end, including the one late success.
The [lock samples](models/layout_homes.csv) give lower bounds of 6/20, 4/20,
4/20 and 12/19 for shared pages. The last arm missed one sample. The index
grew 7.86 times. Create retries and cost changed sign on reversal. Reject the
layout change. Keep [resource samples](models/layout_resources.csv) and the
[publication and Search intervals](models/layout_births.csv) with their own arms.

##### Who detects the retry?

The [native error census](models/layout_conflicts.csv) found 1,093 Create
serialization failures on 480 original opportunities. A command can retry
several times. The server named an adjacent transaction in 373 cases. Of
those, 169 matched a certified Create, 20 matched a worker sample, two
only matched the HTTP process and 182 remained unmatched. The other 720
reports have no named peer. A match identifies neither the other edge of
a dependency nor the responsible table.

For a request, intersect each interval from entry or the previous detection
through the next detection with its held Normal permits. The disjoint
intervals total 136.52 of 184.07 permit-seconds across the four runs.
[The exposure screen](models/layout_exposure.csv) prices each category at
full and half recovery and keeps the worse direction. Dimensions overlap.
Removing every interval attributed to a certified Create would recover at
most 4.74% on the denser pair and 10.46% on the wider pair by that measure.
This is an optimistic charge. A successful retry still has to do the work.

Count [other detections](models/layout_victims.csv) separately. HTTP phase is
by original listener start, worker phase by detection. Search saw 160, including
133 in the source-change repair trigger. Workers saw 4,064, of which 3,320
were outside arrivals. Across worker phases 1,082 detections occurred in the
freshness-home trigger and 356 in deferred position retention. Check advances
and effective writes independently before changing any trigger. For readers,
time the rank samples around one Search and distinguish advancing unrelated
work from actual changes to eligibility, order or projection completeness.

Reproduce with the four writer directories in A/B/Br/Ar order using the
[command reducers](shared-subject-journeys.md#can-a-reader-find-a-book-as-soon-as-the-catalogue-appears).
Pass the frozen run directory to `writer_conflicts.py RUN --out DIRECTORY`.
It verifies the source manifest, listener reconciliation, both transaction
observers, plan choice and physical size contrast. It releases counts and
schema labels only. No actor, transaction or row identifiers are necessary.

##### Which Search requests retried?

[Match](models/search_probe_attribution.py) a scheduled first or second page
to a distinct listener interval with the same status, allowing 1 ms at each
end of the issuer interval. Keep all 720 first pages and 491 issued second
pages. The 229 absent second pages remain charged to the original visit.
[A complete matching](models/layout_search.csv) exists in every arm. That
leaves exactly 55 additional listener calls after the start, equal to the
recorded post-create visibility polls. Matching alone does not identify a
specific call. Exclude a callback from scheduled traffic only when **no**
same-status issuer interval can contain it.

All 160 Search serialization failures occurred in six such callbacks, five
HTTP 200 and one HTTP 503. The minimum required clock expansion was over
350 ms in every affected arm. These six polls consumed 5,867 of 56,693
in-window Search submissions, including 353 witness and 199 installation
attempts. The polling cost is real interference. Removing every one of
those retries would not directly recover any scheduled Search. Price prefix
work separately under the same freshness, replay and placement rules. Keep
the ordinary first-page readiness and subsequent restart losses visible.

Run `python3 search_probe_attribution.py RUN --out DIRECTORY` with the same
frozen input as the writer census. The clock argument depends on a common
host. A cross-host run needs independent synchronization bounds.

### When two search attempts see a pending copy

A visitor searches for *海風航誌*, turns the page and opens the first returned Book.
In A `mxjwf7b0-b98fa742`, 457 of 720 first pages were correct. Of those, 109 second pages
found the index unavailable and 120 required a restart. All 228 remaining visits returned
the correct Detail, three after cutoff. Even cost-free recovery of all 119 pre-cutoff restarts
can raise 225 timely visits to at most 344/720 with the other outcomes held fixed.
The quickest first page in those restart cases already took 109 ms.

[Passive measurements](models/role_births.csv) observed 1,222 Discovery requests that
started in the four 20-second windows. This includes probes. Of 673 unambiguous requests
reaching capture, 215 needed a second claim, 122 recovered and 93 were still pending.
Another 81 lost retention, and 103 had a pending result later, including 80 without a
scoped cut. Those 277 requests alone used 8,547 SQL submissions, 37.18 database lease
seconds and 54.09 Normal permit seconds. This is work exposed to the failure, with no
assurance of an equivalent saving. A successful visit still has to read and check its hits.

**Measure exposure without a distribution assumption.** The publisher logged 416 complete
attempts ready inside the offer. The 418 user acknowledgements have a different clock.
Use the positive retention response through settlement submission as the inner interval and
retention submission through settlement response as the outer interval. Include carry-in
and clip to the window. The [reducer](models/birth_intervals.py) finds 23.263 and 26.874
seconds of union over 80 seconds. For a uniform instant, the probability of landing in a
union is 29.08–33.59%. For two instants 60 ms apart, intersect each union with itself
translated back by 60 ms and exclude the final 60 ms of each arm. Both instants fall in
the union for 8.679–11.011 seconds of 79.760, or **10.88–13.81%**. The observed 215/673
and 93/673 are 31.95% and 13.82%. Rounding to one decimal hides the slight difference.
The server can wait more than 60 ms and request times can correlate with writes.
These are comparisons on one recording, not independent validation or bounds on success.

**Vary publication pressure.** As a sensitivity, assume Poisson starts at rate λ/s
with independent durations T in seconds. For one check the starts that would cover it
span T. For two checks the forbidden start sets have union length T + min(T, 0.060).
Using the [Poisson interval coverage formula](https://stoch.math.kit.edu/img/Last/lastpenrose2017.pdf#page=180),
the probability that the first instant is clear is p = exp(−λ E[T]). At least one is
clear with probability p × (2 − exp(−λ E[min(T, 0.060)])). This preserves the dependence
between checks that can land in the same interval.

The [rate model](models/proof_pressure.py) holds the measured inner/outer means
60.75/71.03 ms and the truncated means 49.02/54.25 ms fixed. All starts in this
hypothesis affect the proof. The two columns are the fraction with a clear opportunity
on at least one check, before authorization, retention, serving or continuation.

| Relevant starts/s | Inner duration | Outer duration |
| ---: | ---: | ---: |
| 5.2 observed | 89.32% | 86.11% |
| 10 | 75.58% | 69.73% |
| 25 | 37.37% | 29.51% |
| 50 | 9.18% | 5.55% |
| 100 | 0.46% | 0.16% |

At 100 relevant starts/s even the illustrative 95% first-clear goal requires
E[T] ≤ 0.513 ms. For either check, E[min(T, 0.060)] ≤ E[T] gives a necessary
E[T] ≤ 2.531 ms. Equivalently, keeping the observed durations requires far fewer
independent relevant publications. A group changes both rate and duration.
Hidden writers, bursts, common refreshes and interference can invalidate these
numbers. Keep the original single-A floor separate.

**Reverse the order.** Fit only the forward pair, which had 226 attempts in 40 s
with mean inner/outer durations of 61.58/71.12 ms. At that rate the predicted
first and double pending shares are 29.38–33.09% and 12.53–15.72%. The reversed
pair had 97/328 (29.57%) retried and 41/328 (12.50%) still pending. Using the
reverse pair's actual lower rate of 190/40 s shifts the estimates to 25.36–28.67%
and 10.07–12.74%. The first falls short by at least 0.90 percentage points.
The screen locates an important window in this experiment. It misses individual
outcomes and has no calibration at 100 writes/s.

**Decline a pacing change.** On 369 eligible singletons, defer intent by the lesser
of 40 ms or positive residual refresh spacing minus the proposed lead. Budget 2 ms
jitter and pad each SQL check by 2 ms per side. With an illustrative 20 ms lead,
83 attempts move, 35 would risk missing the original refresh and only five terminal
pending claim windows, zero empty retentions and two absent cuts lie wholly in an
exclusive displaced interval. With 41 ms (the first arm's 37 ms p95 plus 4 ms),
58 move and four risk missing refresh. The corresponding counts become 4/0/0.
Even ignoring all misses, displaced union time falls from 1.923 s to 0.929 s
out of 80. These listener windows cannot be joined one-to-one to issuer visits.
The earlier pair varied by four successful searches per 180 before changing the
writer. A timer cannot justify the new visibility risk.

The current births share the facet and word-count filter with the named search but
their generated labels differ. Price first admission and continuation separately.
Even an unmatched label can change corpus-level BM25 statistics. The
[published window](../../goals/performance.md#consistency-inside-a-published-window)
permits sharing a sealed engine order for up to five seconds only for a complete public
window with exact current membership. All other openings keep fresh scoring. A continuation
needs the original score order, exact cursor, and a current proof of visibility and
withdrawal. An unknown copy keeps the existing refusal.

#### Can an unrelated new title explain the mixed-offer shortfall?

On A `mxjnjfj8-d75cfc2e` and the two controls of `mxjlwgls-932d7d82`, all 60,000
original actions were issued. The 9,000 planned named queries used Han characters.
The 6,000 generated titles contained ASCII letters and digits. This difference alone
proves neither what the deployed analyzer indexed nor the absence of an older eligible
version. The [offer reducer](models/full_offer.py) charges the separate indexing probes
to the listener and keeps them outside the user numerator.

The [three controls](models/full_offer.csv) issued 214 leader requests with opening
claims. Twenty repeated their claim. Six leaders never reached retention SQL and
42 more failed after reaching it. With the observed eight-seat cap and admission held
fixed, recovering every seat from the first six can add at most 48/60 = 0.80 first
pages/s. Even recovering all 48 failed leaders gives at most 384/60 = 6.40 first
pages/s. Neither bound promises a second page or a linked Detail. Successful
requests can also benefit from shorter waits, and freeing permits can change who is
admitted. Those effects require another measurement.

The two claim and retention steps used 5.81 and 8.28 aggregate SQL seconds. The 48
failed leaders occupied 49.09 Normal permit seconds. No immutable per-copy proof was
recorded. Do not bypass an unknown copy or spend a run on a title heuristic. Prioritize
the work paid on every page. The separate `mxjioohb-d6bbea69` row preserves the
earlier mixed result and is excluded from these 60-second calculations.

The [two-page cost model](search-service.md) separates first-page work that can be shared
from the fresh evidence each visitor needs to continue. It includes publisher and retirement
costs and gives a rejection condition for a replacement.

### Sharing a verified population across name orders

Consider a visitor looking for a Character before a new community exists. The proposed
14-key worker population would let several orders use the same receiver. Price [the worker enrollment](../../../services/kernel/src/search/discovery-candidate-coverage.ts)
and [the original proof](../../../services/kernel/src/semantic/public-filter-coverage-baseline.md)
before treating it as infrastructure shared by those visits. The [model](models/discovery_scope.py)
holds the release, 4,096 homes, registered kinds and physical allocation fixed. It permits sharing
a population proof only. A different release or dirty parent can still require a separate repair.

At the grouped Access maximum, Search reserves 128 of 1,000 inputs and the
[planner](../../../services/kernel/src/semantic/public-filter-preparation-budget.ts) charges five
fixed inputs, 34 per home, eight for each group probe per home and two per compiler key.
The Account domain and two whole-scope keys count in every row. At most 16 homes fit a group.
For additional fixed cost `F`, price the ideal full pages with
`min(16, floor((867 − F) / (42 + 2 × keys)))` homes each. A partial key prefix, earlier
fixed work, contention and a missed group probe can cost more.

| Population | Keys | Enrollment edges | Homes/page at F = 0 | Enrollment pages |
| --- | ---: | ---: | ---: | ---: |
| One name order | 10 | 40,960 | 13 | 316 |
| Existing ranked population | 12 | 49,152 | 13 | 316 |
| Ranked population with name order | 14 | 57,344 | 12 | 342 |

A cold independent population also needs at least 32 Semantic, 43 Account and 32 creation
ranges at widths 128, 96 and 128, plus at least 171 ACK batches at width 24. Even an empty
range needs proof. Do not sum these counts as wall time or database calls. Items, verification,
durable job turns, transition and settlement can add work. With zero reuse the proposed
enrollment pays 8,192 extra edges and 26 more ideal enrollment pages. Avoiding one full
independent population already saves 32,768 edges. Avoiding three or four saves 114,688 or
155,648 edges and 922 or 1,238 ideal enrollment pages. With 16 extra fixed inputs, the
four-population difference becomes 1,264 pages.

Compare the same seed and fixed public issuer from first visit, with active publisher, default
and shared Home order. Record startup cost, new original preparations, dirty homes, each
receiver frontier and the native context balance. A parent cannot fund a visit until settled.
Reject loss of current disclosure, first-page identity, withdrawal, ordered continuation,
published Book stability or an increased total cost with no useful gain. At an observed end
inventory of 225 out of 300, retaining one additional native context per restored Home
and Kind visit for 480 visits would need **405** compensating releases before the end.
That scenario holds all other charges fixed. A full page, HTTP success or shared registration
does not prove a retained physical context.

### Physical readers once admission succeeds

The [public comparison](shared-subject-journeys.md#physical-pressure-after-population-reuse)
rejects the enlarged population alone. On the observed 60 Person, 11 Book and one Concept
[draw](../../../scripts/performance/public-reads.js), three full cycles among 240 rounds imply
at least 180 Person requests. The first raw windows contain at most 13 rows for Kind
and seven for ID. Three direct rounds cover only 39 or 21 candidates. Even counting two
complete ID allowances cannot cover 72 Subjects. Keeping the full paid prefix alone
leaves at least 420 useful nonterminal visits requiring continued custody in this dense
case, before Home or Text. An unexamined suffix cannot be reconstructed from a total.

With two starting contexts and six newly retained visits/s the first 120 seconds
need 422 out of 720 former opens avoided or released. A 300 s holding time needs 1,502
out of 1,800. These are sensitivities. Native cleanup may take longer. The
[engine](https://docs.opensearch.org/3.10/search-plugins/searching-data/point-in-time/)
allows several searches against the same open view. It does not prove that an old view
matches a new reader.

Suppose each exact physical reader accepts members until its successor opens every `D` ms.
One shard, one founder per reader, no extra opens, immediate cleanup after the last 300 s
lease and no renewals by old readers cost at most `2 + 1 + ceil(300000/D)` contexts.
One new reader/s can still need 303 slots. The first integer spacing that fits is 1,011 ms.
Two such families at 2,000 ms need 304. A burst, lagging deletion, segmentation changes or
another shard can erase this margin. The [model](models/discovery_scope.py) screens the
unchanged catalogue first and keeps active publication separate.

For a new observation require equality of the native reader after the original funding
decision, an independently valid physical lifetime, original logical custody and current
Source, principal and owner decisions. Charge every probe, failed attachment, admission,
renewal and cleanup. A timed cache, copied result, refresh counter or shared credential
cannot establish those facts. Transfer physical responsibility durably before a nonlast
member retires. The last owner needs the actual native deletion receipt. An ambiguous open,
commit or deletion stays with an inventoried owner. Never reclaim a valid cursor to make
the offer fit.

#### Retirement while cursors are still young

One occupied engine context can still hold hundreds of independent obligations. Let `N`
members retire together with no use references outstanding. A per-observation close can
submit a fence, inventory, five transaction commands and a settlement. The last owner
must also obtain a positive native deletion receipt. An already closed observation needs
only the fence lookup. Price both kinds separately.

Consider a synchronized wave of transaction checkouts after inventory. If all `P`
clients serialize on one reader, each lock holder keeps the client for at least `s` ms
while exclusive, and there is no other work, the last of `N > P` checkouts waits at least
`(N − P)s` before entry. The [pool](https://node-postgres.com/apis/pool) queues a full
checkout FIFO and the [transaction lock](https://www.postgresql.org/docs/19/explicit-locking.html#ADVISORY-LOCKS)
lasts through commit. At 724 fresh members and 40 clients, a 2,000 ms checkout allowance
breaks above 2.924 ms per holder. The ordinary 200 ms default would break above 0.292 ms.
Spread-out arrivals, other readers and competing work change those bounds. The observed
inventory and a generic owner error alone cannot identify the failing statement.

The [retirement window](../../../services/kernel/src/search/observation-retirement.ts)
limits whole concurrent attempts across consumers on one pool. It can prevent the
checkout wave, but still owes all 5,792 commands for this shape. Even if each observation
does only one serial transaction, the 10 s retirement deadline requires its mean
exclusive cost below 13.812 ms before the other work. Measure the first and last
dispatch, peak in flight, outcome and checkout phase, complete process exit and both
inventories with [the shutdown reducer](models/observation_retirement.py). Reject a
hidden failure, wider deadline, missing observation, residual owned member, double
delete or successful claim without the corresponding transfer or receipt.

#### A donor that may close before enrollment

A matching native reader alone cannot finish an opening. The donor must still be
open, own the same locator and cover the unexpired reservation in the retention
transaction. For each matching comparison, ask whether the preceding comparison's
request also stopped a member and was still running when this comparison started.
The [fresh reader experiment](shared-subject-journeys.md#fresh-readers-at-shutdown-and-failures-at-first-use)
shows 179/904 and 189/912 such adjacent pairs. The [screen](models/reader_sponsors.py)
skips ambiguous request clocks. Only one enrollment in each arm both rolled back and
reported observation loss. Removing that overlap could restore at most one visit per
arm at frozen prices.

The newest expiry favors a request that has just arrived and may be about to close.
Consider two single-entry probes on the existing scope and expiry index, one in each
direction. Always use the newest physical identity. When the earliest eligible
expiry has that same identity, prefer its older observation if still open. Recheck
both the durable use and the exact physical locator at enrollment. A different
identity must keep the newer choice. Never continue by accepting a closing sponsor.
With two candidates instead of one, price at most three more point reads and seven
more input keys per reservation with no extra round trip. At 913 comparisons this
costs up to 2,739 more points and 6,391 more keys for the chance to recover one
failed visit. Retain only with evidence of fewer losses and bounded contention. A
change to the comparison outcome, claim expiry or final release disqualifies it.

### Which Discovery stages can close the latency gap?

The [phase reducer](models/discovery_phases.py) prices individual HTTP legs. Let each
observed duration be `t = e + c + q + f + x`. The boundaries are listener entry, active
allocation, capture, query receipt, FINAL receipt and return. Continuations have no
separate capture marker. Their query interval includes restoration. These are elapsed
spans between milestones. They include waiting and work by several owners. SQL timers
can overlap. Count all HTTP requests separately and report full sequences only where
one request matches each marker. A valid journey can include a different route through
the service. A successful HTTP status can also carry an unusable Home response.

Removing a span in a fixed-price model sets it to zero for **each request**, then ranks
the resulting times. Subtracting two p95s can select different requests. With all three
inner spans reduced by fraction `r`, the strict sub-100 ms condition for a slow request is
`r > (t - 100) / (c + q + f)`. Zero inner cost and a slow outer path makes that request
unreachable. Take the nearest-rank p95 over those shares, counting a zero for a request
already below 100 ms. Changed contention can move other spans in either direction.
This screen cannot admit a request, predict a new queue or validate a result.

In the [earlier saturated offer](shared-subject-journeys.md#physical-pressure-after-population-reuse)
98 Kind HTTP requests had all four receipts and status 200. The other 142 remain in the
outcome ledger. Deleting capture and query from those 98 would still leave a 485.065 ms
listener p95. Cutting all three inner spans by half leaves 583.565 ms. A common reduction
would need to exceed approximately 96.1% at these prices. Resolve admission first and
reprice the full span on a catalogue whose successful operations continue past 50 s.

On the [shared arm](shared-subject-journeys.md#exact-native-reader-comparison-on-a)
the [per-leg ledger](models/reader_phases.csv) gives the following elapsed lower screens.
The Home set includes one HTTP success that failed the user outcome. Thirty-eight Text
and two pagination HTTP requests lack the measured complete sequence.

| HTTP leg | Matched | Actual p95 ms | Capture and query free | FINAL free | All three half price | Required common reduction |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Home | 241 | 358.1 | 197.1 | 199.6 | 182.1 | 75.7% |
| Kind | 240 | 399.1 | 150.6 | 262.4 | 207.4 | 80.9% |
| Text | 202 | 428.0 | 209.4 | 273.1 | 233.1 | 86.6% |
| ID first | 238 | 490.5 | 297.5 | 178.3 | 252.0 | 81.8% |
| ID next | 238 | 312.8 | 165.8 | 173.8 | 161.9 | 72.3% |

The terminal checks alone consume too much even if opening and querying are free. An
optimization confined to FINAL also leaves every leg above target. Preserve fresh START,
FINAL and owner observations. Price a reduction across the full path and measure competing
work and the undelivered cold visits separately. A 2 ms median native comparison cannot
account for the remaining gap.

### What preparing a composed page can save

A public page can redirect from a Subject to an account page. Price the original arrival
once and retain both HTTP calls. In the earlier name-order offer, 200 of 240 page visits
redirected. The 200 redirected final calls had 28 Normal intervals, including a median
21.29 ms in the second interval. A redirect itself spent 21.79 ms there. The 440
activation SQL statements summed to only 820 ms. The application loaded, copied,
validated, froze and hashed the profile again before each hit. A separate interval
between the fourth and fifth admissions on final calls includes type-dependent planning.
Its median was 16.72 ms on the 28-interval cohort versus 5.47 ms on the 34-interval cohort.
These timings include other work. An interval cannot identify the CPU cost of one function.

The [screen](models/page_preparation.py) holds other clocks fixed. Reserve recorded
activation and release SQL plus 5 ms in the second interval. Cap potential savings at
20 ms per later call. For account-shaped visits reserve the 34-interval median planning
gap and cap potential savings at 12 ms. Skip the first occurrence of each. Match calls
by status and unique start within 2 ms, also reporting 5 and 30 ms. Match the final HTTP
completion to a visit within 12 ms and a redirect to its start within 20 ms. Ambiguous
or absent pairs save zero. This is a sensitivity calculation on measured starts.

| Original page visits | Joined HTTP at 2 ms | Measured p50 / p95 | Profile only | Type only | Both | Both intervals free |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Earlier public | 418/440 | 168 / 257 | 137 / 243 | 157 / 246 | 128 / 231 | 109 / 195 |
| Shared reader | 414/437 | 195 / 346 | 168 / 319 | 185 / 334 | 159 / 319 | 136 / 265 |

[Predicted times](models/page_predictions.csv) are nearest-rank milliseconds. With a
30 ms match the latter combined p95 is 296 ms. Even at zero cost for both intervals it
is 262 ms. The two [Presentation](../../../services/kernel/src/presentation/README.md)
changes keep the fresh database join and selected immutable release. A hit can save
revalidation of exactly identical JSONB text and a separate reconstruction of the
same type closure. Charge string comparison, eviction, cloning, every authorization
and all child reads. Reject an invalid digest, changed permissions, mutated metadata,
lost redirect, wrong body or a gain confined to a counter with slower real visits.
Time the original, profile and combined arms on the same restored data. A stable
100 ms result also requires less work outside both intervals.

### Repeated Account identity during mixed discovery

In the [shared offer](shared-subject-journeys.md#exact-native-reader-comparison-on-a), the 238
successful pagination legs with eight reciprocal link reads each used 16 home mapping statements.
Each mapping needed a timeout change and restoration on its checked-out connection. Four binding
observations are required across two separate hydrations. Each can still compare two complete
mapping observations when the original and control homes share one physical pool. Two homes
per binding then cost eight page queries and sixteen timeout operations per leg. Preserve the
separate canonicalization read and charge all eight link reads.

The [recorded prices](models/reader_identity.csv) include 6.876 s of single-home mapping plus
3.551 s of timeout calls. Price each replacement at that leg's own page query time and half the
old timeout total. Holding all other work fixed predicts 59,501 → 53,789 submissions on this
cohort, with listener p50 / p95 / p99 of 230 / 490 / 1,556 → 216 / 463 / 1,514 ms. Even making
the whole interval free leaves 195 / 420 / 1,368 ms. Timers can overlap. The two failed first
legs and 238 successful continuations earn no saving in this sensitivity. There is no inferred
gain for text or Kind. Measure complete journeys on the restored data and reject any lost owner
check, pending or mismatched link disclosure, altered cursor, or worse visitor latency.

Use `python3 -B account_identity.py ARM` to reproduce the grouped ledger from the models
directory. It matches the SQL of the [native home](../../../services/kernel/src/semantic/identity-epoch-home-mappings.sql),
[physical page](../../../services/kernel/src/semantic/identity-epoch-page-mappings.sql), link
and timeout statements by recorded text hash. It does not assign costs by the order in which
the listener first encountered a statement.

#### Native Account and spelling observations

On the [first shared reader](shared-subject-journeys.md#exact-native-reader-comparison-on-a),
195 successful Text requests and 238 successful first ID pages included the same seven
independent Account observations. For the occupied, claimed shape, three source reads
each submitted position, Account home, Account, claim home and claim statements. Four
summary observations submitted the same set without a separate position. The
[Account owner](../../../services/kernel/src/access/account-discovery-contract.md)
can transport those facts in one statement per snapshot. This cuts `3 × 5 + 4 × 4 = 31`
submissions to seven per applicable request. It leaves transaction control, foreign owners,
both evidence collections and their deadlines in place. Keep the original query count
for all other traffic. On this fixed cohort the predicted saving is 10,392 submissions.
It excludes the different identity mapping change above.

Check the full two-page visit, including account-only and mixed ID ordering. Confirm
at least two real source homes before crediting a paired mapping. Price the three source
and four summary snapshots individually. Reject missing owner evidence on absent Accounts,
stale or cross-Account handles, changed ordering or disclosure, wider native reads,
missing cost charges or slower complete visits. The later 72-Subject run has a different
population, so its ID pages cannot confirm the prediction.

### Independent publication, storage and visibility limits

At 105 durable creates/s each active search family must settle at least 105 Books/s. Use a provisional
3 / 2 / 4 grant allocation for Subject, Discovery and competitors within the nine shared grants of a
ten-session worker pool. The [native scheduler](../../../services/kernel/src/events/relays.ts) does
not promise those slices. Price 14 grant-ms, 12 session-ms, 4.15 CPU-ms, three read pages, seven
writes, three WAL pages and one sync per new Book **per family**. Evenly charged Discovery allows
at most 15.24 grant-ms with headroom. At 28 ms the modeled mix limit drops to 571.43/s.
For 40% of creates on one true home, a serial interval must stay below 19.05 ms at the budget.
Charge 10 ms for the writer and 14 ms per ordered family. Prove any packing on actual ready groups.

A 30-second pause accumulates 3,150 obligations on each family. With continued arrivals the fastest
possible drain under these shares takes 28.82 s and 83.21 s respectively, using backlog divided by
service minus arrivals. Failure to exceed new arrivals gives no finite drain. Require independent
exact-ID visibility, oldest pending age and actual checkpoint movement, including after restart.

For a point-in-time reader count the actual shard contexts on the limiting node. Under uniform
arrivals the stock is opening rate times mean lifetime. [OpenSearch 3.10](https://docs.opensearch.org/3.10/search-plugins/searching-data/point-in-time/)
documents a default of 300 per node. At six incremental contexts/s with no expiry or close in the
first minute, that implies exhaustion at 50 s. The separate public-read experiment must establish
its actual settings, initial inventory and net retention. The replacement budget charges 0.1 context-s
per Search plus 0.003 residual contexts lasting 300 s. At 157.5 Searches/s only 0.004746 residual
contexts per visit fit after the transient charge. Keep exact continuation and replay guarantees.

[OpenSearch PIT](https://docs.opensearch.org/latest/search-plugins/point-in-time/) permits different queries
on a single frozen dataset. Reuse would need the same exact native cut and a physical owner that
keeps the reader until the last live reference is gone. Retain separate cursor state, request
limits, replay, coverage, current authorization and withdrawals on every visit. Never infer a
common cut from a shared title, Realm, query or time interval alone.

The [physical placement model](shared-placement.md) rejects the 3B and 10B mixed layouts
on one nominal TiB. At 10B a 20% reserve leaves 87.96 bytes per logical object. Fixed
fields already require 208.04. At 1B, preserving the single-label inventory and the
other primary keys leaves at most 663.39 bytes per Book erasure pair. The measured
sample cost 958.03. Price the active inventory, history, two search projections and peak
rebuild together. The 1B replacement still needs physical evidence.

### Can reads, acknowledged originals and both indexes keep up together?

Charge the same unit at all cuts. Let D be timely standalone Details, S complete visits
with two correctly ordered pages and a matching linked Detail, C durable first acknowledgements
in the offer, and N all committed new Books seen by the observer. Let V count originals
visible in **both** physical projections within 15 seconds. Confirm each native receipt,
address, physical version and checkpoint. Do not count the linked Detail twice.

For an offer lasting T seconds, the HTTP capacity at the specified proportions is
`min(D / 0.75, S / 0.15, C / 0.10) / T`. For the joined result replace C with the
intersection of timely receipts and V. Early captures retained just the two margins.
Their intersection is in `[max(0, C + V − N), min(C, V)]`. A committed probe,
unknown response or late reply can add real publication cost without earning HTTP credit.
New captures match the home and original directly. A high proportional rate still fails
qualification on a missing original, stale result, unstable queue or required deadline miss.

[Window observations](models/window_service.csv) and [worker observations](models/publication_work.csv)
use the [durable issuer](../../../scripts/performance/README.md) with 24 Books, two Concepts
and 100 writers. Each row is a separate 20-second offer. The controls precede mixed traffic
on the same installation. C has two listeners and 32 MiB shared buffers. B uses one listener,
256 MiB and statement and lease observation. The clocks, workloads and CPU quotas differ.
These runs carry no single-A acceptance credit.

| Series and source revision | First change under observation | HTTP actions/s at 1,000 | D / S / C per second | Both by 15 s / N | Joined actions/s |
| --- | --- | ---: | ---: | ---: | ---: |
| cutsC `c8334e56e76de` | Shared ranked cut and guarded birth custody | 340.85 | 278.65 / 41.35 / 20.85 | 77 / 451 | 21.5–38.5 |
| pagesC `53f21b5f12987` | Preserve scheduler turns and the original observation across listeners | 309.95 | 249.30 / 38.70 / 21.95 | 133 / 453 | 59.5–66.5 |
| widthC `25bdd4ef00a26` | Price failed birth attempts before allocating service | 689.45 | 569.70 / 104.75 / 15.00 | 320 / 320 | 150 |
| pairedC `61c9e7aeba119` | Share ready sources and combine inverse deliveries | 731.65 | 605.25 / 110.40 / 16.00 | 323 / 323 | 160 |
| chargeB `c8863bdcd461a` | Observe retries and background work | 321.95 | 269.65 / 38.40 / 13.90 | 299 / 299 | 139 |

At 300/s on pairedC, 546 timely receipts and 452 dual publications among 551 originals
leave 447–452 in common, or 223.5–226 actions/s. The last upper bound was 16.505 s.
At 1,000/s, 312 arrivals were missed, 4,981 failed and 74 finished late. All 323 births
published within 9.676 s. Throttling admissions can improve apparent freshness while
reducing useful throughput. The 900/s read control reached 881.4, while the 105/s
write control acknowledged 21.8/s. A faster page alone cannot cover the gap.

The worker sampler charges completed calls from the nearest preceding or following clock
points through the last observation. Keep the signed endpoint errors and observed span.
On pairedC the worker recorded 64,934 SQL calls, 240 serialization failures and 11.80 CPU
seconds in 34.012 s at the 1,000 offer. The read control recorded 47,675 calls in 23.002 s
with no births. Assigning the entire mixed cost to 323 Books would include time-driven
maintenance. Subtracting the idle rate would produce a negative estimate. Use actual
owner counts and price the fixed work separately. Elapsed database and transport calls
overlap. Table activity counters can lag. Neither measure is server CPU.

#### Where a cold writer pays for planning

On B at `fafc1c622d90d`, populate 3,500 signed Books and analyze once. Clone that
database four times. Compare the old and new bodies of
[original role capture](https://github.com/rezics/rezics-next/blob/fc6566211716783e69129908805c1fd44daef02b/services/kernel/db/semantic/migrations/20261214195215_address_original_role_witnesses.sql)
in old / new / new / old order with identical ten-connection ordered writer pools.
Retain the actor, label, keyword, word count, access denial, original receipt, sealed
source, replay and conflicting-input checks. After 36 warmups, schedule 200 creates
one per 10 ms, 200 in pairs every 20 ms and 80 sequentially. Include the two timed
waves per clone in the response counts. Charge 503s on the first response and recover
them separately with the same key. All four clones verified 480 originals each.

| Trigger | First 201 / 800 | Within 52 ms of intended arrival | Rollbacks | Driver + database CPU ms / offer | Nested planning ms across both clones |
| --- | ---: | ---: | ---: | ---: | ---: |
| Ten-relation join | 731 | 468 | 96 | 30.49 | 5,298.07 |
| Commit and addressed witnesses | 796 | 640 | 69 | 23.07 | 72.70 |

The planning totals include the terminal statement counters after warmup, replay and
sequential probes. Add all three new witness statements. Do not add the enclosing
constraint execution a second time. The 72.9-fold reduction is in planning time.
The timed writer CPU reduction was 24%. This test lacked concurrent public readers
and ordinary publisher competition. Reprice the integrated service independently.

#### Price the whole check

Reconcile each timely Create with its own physical proofs before applying the mix.
The rows below use the same 20 s offer of 1,000 originals/s. The bracketed quantity
is the count of durable HTTP acknowledgements belonging to the timely dual set.

| Capture | Listener count | On time/s | D / S / C per second | Both in 15 s / all [joined] | Proportional/s |
| --- | ---: | ---: | --- | ---: | ---: |
| settleC `fafc1c622d90d` | 2 | 629.65 | 517.60 / 94.25 / 17.80 | 372 / 372 [356] | 178 |
| ledgerB `a58b684eaef3f` | 1 | 535.60 | 446.75 / 72.65 / 16.20 | 339 / 339 [324] | 162 |
| activeA `a58b684eaef3f` | 2 | 419.80 | 353.90 / 56.60 / 9.30 | 205 / 205 [186] | 93 |
| pricedC `a58b684eaef3f` | 2 | 645.30 | 529.75 / 96.95 / 18.60 | 395 / 395 [372] | 186 |
| directA `ad6180b5ffc88` with addressed rank proof | 2 | 524.55 | 441.75 / 72.65 / 10.15 | 218 / 218 [203] | 101.5 |
| demandB `43754a554b968` | 1 | 474.60 | 404.80 / 62.95 / 6.85 | 151 / 151 [137] | 68.5 |
| budgetA `606cf232b8b0f` | 2 | 640.90 | 525.60 / 96.80 / 18.50 | 390 / 390 [370] | 185 |
| groupedA `cde03e89eec0a` | 2 | 783.55 | 641.20 / 122.90 / 19.45 | 411 / 411 [389] | 194.5 |
| cohortB `cde03e89eec0a` | 1 | 232.10 | 206.55 / 23.80 / 1.75 | 42 / 42 [35] | 17.5 |

Neither a fast writer nor a short publication tail alone is enough. The 105/s write
control on pricedC completed 53.65/s in the interval. Only 426 of 1,091 committed
originals reached both indexes in 15 s. On directA all 572 originals met that clock,
but only 554 acknowledgements arrived in the interval. Mixed traffic on directA
had 9,400 failed arrivals. No row qualifies.

[CPU observations](models/capacity_service.csv) use cumulative microseconds in the
check's own resource group. Charge the parent once. Separate the application scope
(listener, workers, driver and issuer), PostgreSQL, and the remainder including the
search engine. Measure the offer and the longer interval ending at the last drain
sample. Retain boundary errors. DirectA used an external collector at roughly 500 ms.
DemandB used [the same counters in the observer](../../../scripts/performance/native-capacity.mjs)
at roughly one second, with statement and lease diagnostics enabled. B can share
the host with other checks. Never combine its observed prices with A's quota to claim
capacity.

| Control | Open cores | Unit count through drain | CPU-ms/unit | Application / PostgreSQL / remaining |
| --- | ---: | ---: | ---: | --- |
| directA Create 105/s | 6.45 | 572 | 239.52 | 74.31 / 119.08 / 46.13 |
| demandB Detail 750/s | 2.23 | 15,000 | 3.11 | 1.72 / 1.31 / 0.09 |
| demandB ranked visit 150/s | 4.59 | 2,824 | 33.53 | 11.89 / 20.14 / 1.50 |
| demandB Create 15/s | 3.18 | 300 | 220.84 | 63.12 / 99.53 / 58.19 |

The controls charge completed reads, including late ones, and every committed Book.
The numerator includes retries, refusals, periodic work and confirmation of quiescence.
A ranked visit includes its linked Detail. Do not add its price a second time.
At directA's observed price 100 Creates/s alone would consume 23.95 cores.
This is a screening calculation. It is sensitive to fixed maintenance and to changes
in contention and physical grouping. Compare the same custody and serving work at
more than one write rate before assigning marginal prices.

DemandB's 300 successful write visits included 198 serialization retries. Its ranking
control lost 176 of 3,000 originals to overload. On directA each new Book accounted
for 7.15 first-slot positions through drain, including three Subject writer transitions.
Check the amount of work per original at each native receiver. Raising the number of
listeners cannot eliminate any mandatory transition.

Reproduce with `python3 -B capacity_service.py demandB=/path/to/returned-directory`
in [models](models/capacity_service.py). The historical external collector writes
`usage.ndjson` beside the returned directory. Never interpolate a missing counter
from a sibling check. Keep the complete weighted journey in every acceptance offer.

#### Test whether the writer fits

Repeat the two-listener A control with 256 MiB shared buffers, the real publisher and
the same 20 s offers. Between budgetA and groupedA, isolated Detail went from
726.6 to 727.4/s and ranking from 133.7 to 146.65/s. In the mixed arm, groupedA
lost 4,268 arrivals to 503 and 61 to the deadline. Its p95 in ms was 62 for Detail,
353 for ranking and 1,773.8 for Create. The last of 411 confirmed dual publications
took 3,081 ms. Only 389 of the original acknowledgements were on time. On cohortB,
one listener with statement accounting lost 15,294 arrivals to 503. That is a
separate failure control. TraceB ran a shorter 15 s CPU profile. FourA exceeded
the 8 GiB limit with four listeners after 341.9 reads/s and 26.05 creates/s in
its isolated arms. There is no mixed score for that placement.

Use both 15 and 105 original creates/s and count the real commits through drain.
For each arm let `x = 1000 × commits / elapsed_ms` and `c = CPU_ms / elapsed_ms`.
The slope `1000 × (c₂ − c₁) / (x₂ − x₁)` is a conditional marginal CPU cost in ms.
Include failures, retries, issuer, both projections and maintenance. Keep the
fixed term and the residual even when they contradict extrapolation. Reproduce
with `python3 -B capacity_service.py --writes budgetA groupedA cohortB` in
[models](models/capacity_service.py).

| Run | x low / high | Application / PostgreSQL / remaining ms | Total ms | Intercept in cores | Linear estimate for 100/s in cores |
| --- | --- | --- | ---: | ---: | ---: |
| budgetA | 13.39 / 40.04 | 31.63 / 73.43 / 0.62 | 105.69 | 1.72 | 12.29 |
| groupedA | 13.14 / 31.70 | 26.95 / 61.37 / −10.01 | 78.30 | 2.91 | 10.74 |
| cohortB | 13.20 / 20.02 | 51.72 / 88.08 / −16.12 | 123.69 | 1.59 | 13.96 |

The first A line exceeds the entire 11-core check before public reads. The second
would leave 0.26 cores for those reads even if its negative residual slope held.
The B line projects negative residual CPU at 100/s, which is impossible. Grouping,
idle work and contention change across rates. These pairs reject an assumption of
spare capacity. They cannot predict a new placement or establish a speedup. Price
the whole write and publication path again after removing repeated owner work.

#### Can the same process keep serving?

Keep both listeners, 40 data sessions, 32 Normal permits, 256 MiB shared buffers
and all publishers alive between five 20 s offers. Run A with the original cold
population. Only the second sequence includes the worker observer. Each action
still needs its own original, response, correct result and publication evidence.
Use [the complete windows](models/window_service.csv) to inspect the short lane.

| Offer / s | stepsA on time / s | pressureA on time / s | pressureA in proportion / s | PostgreSQL peak anonymous MiB | Application major faults | Memory / I/O some, % |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1,000 | 759.05 | 854.55 | 149 | 1,821 | 0 | 0 / 1.20 |
| 240 | 239.30 | 239.65 | 238.67 | 2,484 | 1,002 | 0.26 / 1.64 |
| 360 | 310.30 | 336.65 | 324 | 2,817 | 26,494 | 1.81 / 5.69 |
| 600 | 381.05 | 359.75 | 201.50 | 2,899 | 200,348 | 8.59 / 25.09 |
| 1,000 | 400.15 | 646.40 | 220 | 2,795 | 80,251 | 3.56 / 10.71 |

All pressureA originals reached both indexes in time. The first 1,000/s had
only 298 timely durable acknowledgements against 317 commits. The repeat had
440 of 461, but lost 1,904 scheduled arrivals. The higher proportional score
can coexist with worse service because the two reads also have separate targets.
At 600/s, 4,491,622 file refaults were charged to the application group (including
issuer and worker) and 297 to PostgreSQL. These are page counts. PostgreSQL
recorded zero major faults in that offer. It can consume memory while the
application incurs the I/O. This observation cannot identify a single process
or prove that the session count causes the loss.

Run `python3 -B capacity_service.py --pressure pressureA=/path/to/returned-directory`
in [models](models/capacity_service.py) to reproduce [the samples](models/capacity_pressure.csv).
Use the same nearest endpoints as CPU, separately through offer close and through
drain. Each memory peak is sampled independently. Counters must be present and
monotone inside the observed interval. Report pressure as the fraction of time
at least one or all runnable tasks stalled on the corresponding resource.
Repeat with a smaller aggregate session count before attributing a win to
backend residency. Charge any extra pool queueing, timeouts and remaining work.

## Decisions to verify

1. Semantic and Content should first try one addressed operation returning the required current
   facts, evidence and bounded card data, including an eligibility proof for absent fields. Preserve
   the user's language and any local selection. A concurrent change must choose a new authorized
   answer or reject the observation. Reject a duplicated full traversal at every cache expiration.
2. Search should test the cost of the first page, repeatable ordered continuation and final linked
   Detail independently. Count the open contexts per owner. Do not close a reader still required by
   a valid previous cursor or assume an unrelated publication cannot affect ranking.
3. Command should prepare immutable input before the true home lock, then check live authority,
   replay, exact identity, ordered events and synchronous durability. Distinct originals need
   independently recoverable receipts. Measure failed work and the two active publication queues.
4. Treat process count as an experiment with 32 aggregate normal permits, 40 data sessions, four
   bearer permits and unchanged durability. Prefer two only when it improves measured useful
   completions and preserves every other lane. Reject a gain that relies on multiplying pools,
   reheating data, weaker proofs or unfinished workers. Compare 1 / 2 / 4 / 4 / 2 / 1 in that order.

## Reproduction

Run from the repository root with standard Python 3.11 or later. The tools are offline.

```sh
cd docs/development/performance/models
python3 -B shared_demand.py
python3 -B discovery_scope.py
python3 -B proof_pressure.py
python3 -B proof_pressure.py --reversal
python3 -B offer_screen.py
python3 -B native_screen.py
python3 -B unified_capacity.py --rate 1000
python3 -B unified_capacity.py --rate 1050 --json
python3 -B book_schedule.py
python3 -B book_schedule.py --rate 1000 --seconds 20 --vus 400
python3 -B -c 'import book_schedule as b; print(b.recurring_peaks(b.sample_table()))'
python3 -B -m unittest test_unified_capacity
```

[The reducer](models/single_a_demand.py) accepts one or more RUN,MASK,DIRECTORY inputs.
Each directory contains the issuer report, server summary and the request-work ledger or the
complete listener collection. Its name identifies the arm. Refuse a truncated ledger, changed
durability, missing listener or unreconciled schedule drops before replacing the calibration.
The original counts remain in the [measured record](shared-subject-journeys.md).


Use [a_pressure.py](models/a_pressure.py) for in-window permit occupancy and
[journey_stages.py](models/journey_stages.py) for original ordinals, step failures and delivery.
Pass one or more mounted offer directories containing the same issuer, listener and owner files.
The [process steps](models/process_stages.csv) omit restart attribution where the per-request
diagnostics were unavailable. Use [public_visits.py](models/public_visits.py) for the separate
six-route ledger. It requires the scheduled duration, a complete 12/s trace and every measured
outcome. Keep observations with missing evidence out of calibration and in the failure record.

For the [combined trial](shared-subject-journeys.md#combining-initial-book-page-evidence), pass
the four ordered writer directories to [writer_cost.py](models/writer_cost.py) and use
the [service ledger](models/writer_demand.csv) for reconciliation. Run the screen with
`writer_pressure.csv --reference writerA`. Pass public and writer directories to
[offer_routes.py](models/offer_routes.py) with and without `--resources`. The public
cutoff is the measured end of the issuer, including redirects. Book starts use the
fixed offer cutoff. [population_progress.py](models/population_progress.py) reads the two
public directories and reports sampled progress without registration IDs. Use `--engine`
for independent node counts and listener open/close events.
