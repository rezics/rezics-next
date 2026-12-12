# What a reader can afford to spend turning the page

Use the [single-A control](../../goals/performance.md#workloads-and-scoring). One Search
original owes two complete, correctly ranked pages and a fresh linked Detail. Keep publisher
probes outside the numerator and inside the resource totals. The estimates below describe
one anonymous Book relevance query shape. Private activity, Realm selections and other
languages keep their own proof boundaries. This model grants no serving permission.

## What runs today

The archived [first-page samples](models/search-service/first/samples.csv) and
[charges](models/search-service/first/price.csv) explain why accelerating the initial
ranking alone cannot close the gap. At low offer, 60 originals produced 54 first pages,
49 second pages, 49 linked reads and 48 timely completions. The 54 leaders each served
one seat. A successful first page held a Normal permit for a mean 206.29 ms, with
45.61 SQL submissions. The 49 [preferred continuations](models/search-service/continuation/retained.csv)
held it for 122.03 ms, a data lease for 113.87 ms and averaged 35.22 submissions.
Four other preferred attempts returned 409 and one returned 503.

| Client-observed SQL per successful continuation | Mean ms at low offer |
| --- | ---: |
| Current opening and final evidence | 34.07 |
| Identity, candidate and presentation | 42.87 |
| Transaction control | 6.58 |
| Other | 21.44 |

SQL elapsed time includes transport and can overlap. These are exposures, with no
attribution to individual nested functions. Even a free first page leaves
`150 × 0.12203 = 18.30` Normal permits occupied by the successful continuations alone.
At full offer the [three matched controls](unified-capacity.md#can-an-unrelated-new-title-explain-the-mixed-offer-shortfall)
had 572 preferred successful starts, 195 preferred conflicts and 30 preferred service
failures. The failures cost 98.89 permit-seconds. Server starts have separate clocks
and include work through drain. Use the issuer's complete visits to score outcomes.

Even allowing 40 ms of arrival spread, the successful starts need at least
119 + 128 + 105 = 352 leaders in those windows. The [bound](models/search-service/continuation/bounds.csv)
greedily covers sorted starts per listener in groups of at most eight from the first
uncovered timestamp. The earliest eligible eight leave the shortest possible suffix.
Independently take the fewest largest enrolled rosters covering that many first uses.
Use the larger lower bound. This grants perfectly compatible actors, cursors and phases,
free followers, fixed arrivals and no replays. At the low price, 352/572 of 18.30
still costs 11.26 slots. Sharing one execution cannot fund the proposed second page.

## A price to reject before building

Charge 0.90 Detail, 0.15 Search and 0.10 Create per offered original including linked
reads. Start with the [conditional envelope](unified-capacity.md#a-falsifiable-budget-for-the-replacement).
On two listeners with a 55/45 split, [the cohort calculation](models/search-service/first/screen.py)
keeps the exact slot offsets and sums over the possible assignments independently
of execution. At 1,050/s, sealing a compatible group after at most 40 ms or eight
arrivals gives 39.312 expected groups/s for 157.5 Search visits/s. No database lease
is held while waiting. Every group buys a fresh external reader and recomputes rank.
An immutable answer on one reader cannot prove a current authorization, an unchanged
population on another reader or another visitor's right to continue.

Price a leader at 26 ms plus the full wait and each additional seat at 1 ms. This
costs 17.22 Normal ms per first visitor on average. Give **each** continuation 7.5 ms
of local and service work plus 13 serial exchanges at 0.5 ms each. The 14 ms result
requires a different implementation. Preserve opening policy, current owner readiness,
the complete retained window, independent identity, current presentation and freshness,
a final fresh authorization and withdrawal check and independent capability confirmation.
Charge setup, timeouts, recovery, commits and every concurrent lease. Never combine
observations across independent snapshots to meet the allowance.

The [polling screen](models/search-service/first/probes.csv) adds 0.2 durable births/s
and their replays, 0.65 polling requests/s on the busiest listener, a full additional
slow path on 0.5% of visits, both publication families and retirement. The
[second-page screen](models/search-service/continuation/hurdles.csv) adds 0.25 ms of
command work, 0.35 ms of publisher work and two dirty pages per birth. All fast
prices, assignment probabilities and these incremental charges are hypotheses.

| Resource | Conditional pressure | Allowance |
| --- | ---: | ---: |
| Normal permits at busiest split, total equivalent | 25.305 | 25.6 |
| Data leases at busiest split, total equivalent | 18.466 | 32 |
| Busiest listener cores | 0.732 | 0.8 |
| Combined cores | 6.892 | 8.8 |
| Device time | 79.11% | 80% |
| Discovery grants | 1.589 | 1.60 |

Only 0.295 Normal permits remain. At this skew each extra millisecond on page two
costs `157.5 × 1.1 / 1000` permits. The ceiling is **15.70 ms per continuation**,
or 0.631 ms per exchange at 13 flights and 0.391 ms at 21. Four extra dirty pages
per birth instead of two exhaust the device allowance. Another 0.25% of visits at
the slow continuation price exhausts Normal capacity. Group fill, queue tails and the
final completion boundary can break the offer even inside this screen.

## Publication and freshness can reject the design

The [416 ordinary intervals](models/search-service/first/publication.csv) at six
offered Creates/s averaged 60.75 ms between the inner publication boundaries and
71.03 ms across the outer ones. Do not extrapolate unchanged settlement at 100/s.
For illustration a Poisson arrival stream at 100/s with 300 ms of exposure exceeds
24 births with [84.28% probability](models/search-service/continuation/delta.csv).
The [home sensitivity](models/search-service/continuation/churn.csv) prices each
changed clock as an additional proof. A clock or unrelated title never authorizes
skipping evidence. Measure prior and pending versions, loss, index incarnation,
erasure, complete candidate coverage and both current owner observations. Retain
restart or refusal when these cannot be proved.

Capture the paid SQL and lease time for both native pages, the true compatible
rosters, writer retry work, publisher lag and physical retirement before spending a
full mixed offer. Reject changed relevance, a stale continuation, lost or duplicated
originals, weaker authorization or an exhausted independent allowance.

To reproduce from `models/search-service`, run `python3 first/price.py CONTROL` and
`python3 continuation/cohorts.py CONTROL` on the retained `32c29d0` archives. Run
`python3 first/screen.py` before `python3 continuation/hurdles.py` for the conditional
tables. These reductions write only aggregates beside the scripts.
