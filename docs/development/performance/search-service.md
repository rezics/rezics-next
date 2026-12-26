# What a reader can afford to spend turning the page

Use the [single-A control](../../areas/performance.md#workloads-and-scoring). One Search
original owes two complete, correctly ranked pages and a fresh linked Detail. Keep publisher
probes outside the numerator and inside the resource totals. The estimates below describe
one anonymous Book relevance query shape. Private activity, Realm selections and other
languages keep their own proof boundaries. This model grants no serving permission.

## Can a visitor find the work that just committed?

Ask three questions about the same growing catalogue.

1. Did the service return a durable acknowledgement at the offered load?
2. Did each physical target expose the expected versioned identity above the
   native receipt and checkpoint requirements?
3. Could a visitor actually find a new original using the ordinary public
   query, language preferences, tag, word range and current disclosure?

The [physical census](../../../scripts/performance/book-publication-observer.mjs)
addresses the second question. Its ID query does not exercise text analysis,
predicates or public ranks. The [HTTP observer](../../../scripts/performance/mixed-api.js)
creates separate originals during the offer. After each acknowledgement it
polls Subject and Discovery independently for up to 15 seconds. A successful
Discovery page must contain the requested original and pass the Book evidence
checks. The joint observation needs both. The physical cohort includes setup
and probe births. Never add those births again to the catalogue or credit a
probe to the scored mix.

Reconcile each physical count against successful scheduled originals
through drain, one setup original and acknowledged probes. Keep any
remainder separate. The four elasticC mixed offers have 104 such births.
A caller can lose a reply after a commit. Counts alone cannot attribute
these births to individual scheduled requests or probe attempts.

| Series | Mixed offers | Both physical by 15 s / births | Probe creates refused | Found by Subject / Discovery / acknowledged probes |
| --- | ---: | ---: | ---: | ---: |
| retainedGateA | 2 | 9,919 / 9,919 | 2 | 6 / 1 / 6 |
| twoOwnersA | 2 | 8,932 / 8,932 | 0 | 6 / 0 / 6 |
| pullGateA | 2 | 9,260 / 9,260 | 1 | 6 / 1 / 6 |
| pullChargeB | 4 | 24,355 / 24,355 | 0 | 13 / 2 / 13 |
| audienceFillB | 4 | 24,126 / 24,126 | 3 | 13 / 5 / 13 |

All 76,592 births passed both physical checks. Only nine of 44 acknowledged
probes were found by both public searches. The single polling visitor can
start more probes when answers come quickly. Keep failed attempts and elapsed
time alongside exposure. Do not extrapolate this small cohort to all births.
Across the two families, 1,582 of 1,682 polls reported unavailability. The
issuer aggregates the poll outcomes. It cannot individually locate the
refusals. In a separate instrumented loanPriceB run 425 of 460
`index_not_ready` responses recorded in the ranked executor came from a
failed [capture](../../../services/kernel/src/search/discovery-service.ts).
In the [instrumented A trial](models/loan_service.csv), 17,892 mixed births
passed both physical checks. Only three of twelve acknowledged probes were
found by Discovery. The ranked listener recorded 387 `index_not_ready`
responses, 362 pending first claims and 336 pending retries. These counters
cover the whole listener. They are not joined by probe.

Rebuild [the public observations](models/public_discovery.csv) using
`python3 -B models/public_discovery.py retainedGateA=DIR` from here.
Keep these observations beside the [complete visits](models/window_service.csv)
and [work still in flight](models/visit_balance.csv).

### Removing the dependency on unrelated intents

Consider a query with one required analyzed term. If any pending document
with the right tag, range and term count can block it, the query competes
with the entire stream sharing those attributes. At 100 such writes/s a
100 ms unresolved interval already covers ten arrivals on average. Under
independent Poisson arrivals and a fixed interval the probability of zero
arrivals is `exp(−10)`. This is a sensitivity. Actual intents share refreshes,
and the reader must also close the interval after opening.

A more selective proof can exclude an image that lacks a required term.
Treat an unknown previous image as a possible winner. A failed exclusion
retains the ordinary comparisons and refusal rules. For a lane with n
distinct unrelated terms since opening, model the two parts of a 12-bit
fingerprint as independent uniform six-bit positions. The chance that
both positions have appeared is `(1 − (63/64)^n)^2`. This is about 0.57%
at five terms and 29.7% at fifty. A common word, missing evidence, a
deliberate collision or a real match can cost much more. A collision
can prevent reuse. It cannot certify an absent winner. Charge the
extra index and change history to every writer taking the path.

Hold the next bulk at the transport boundary after the writer installs
its intent in the [mounted HTTP journey](../../../services/kernel/test/search/book-word-filter-http.test.ts).
The query for `harbour` already finds the Tokyo Book. Add Shelter with
the same tag and word count. Its title, including the fixture suffix,
has five distinct ASCII terms. On B at `6c218582dea03` both attempts to
run this control reached the same failure. The second `harbour` request
returned 503 after the claim and retry stayed pending. With the
[mandatory-term proof](../../../services/kernel/src/search/README.md)
on the same host, the second search returned the exact earlier Book.
The full-width query `ＳＨＥＬＴＥＲ` returned 503 with no hits while the
write was held, then the exact Book after settlement. The complete mounted
test passed, including the rebuild and normal creation checks. This isolates
one cause of refusal. It does not measure the mix under continuous writes.

### What grows under a stalled publisher?

Probe the SQL body of `search.book_rank_pending_candidates` with its
declared settings on C. At each size insert n unrelated one-term pending
images and one possible lexical winner under one prefix. Add another n
images across 64 other prefixes. Use a minimum of 100,000 words, count
vector [1, 0], an empty previous image and one tag per proposed image.
First use the same tag throughout. Then mix other UUIDs into approximately
half of the images and look for an absent tag inside their range.

Use three `EXPLAIN (ANALYZE, TIMING OFF, BUFFERS)` repetitions per
parameter set after eight warm calls. Count root shared hits plus reads.
The automatic plans below used the pending GiST index. So did all forced
generic and custom plans. No plan removed rows by filter or recheck in
these trials. A miss returns zero rows, the winner one and the count-only
overflow three.

| Tags and leading key | Required term absent, n = 256 / 2,048 / 16,384 | One winner | Count only | Tag absent, no required term |
| --- | ---: | ---: | ---: | ---: |
| Shared, prefix | 2 / 3 / 23 | 3 / 5 / 21 | 4 / 7 / 16 | 1 / 1 / 1 |
| Shared, slot range | 1 / 3 / 3 | 3 / 4 / 4 | 3 / 7 / 15 | 1 / 1 / 1 |
| Mixed, prefix | 6 / 21 / 121 | 7 / 20 / 105 | 5 / 8 / 11 | 4 / 22 / 179 |
| Mixed, slot range | 1 / 3 / 3 | 3 / 4 / 4 | 4 / 7 / 13 | 13 / 99 / 832 |

Keep the prefix first. Moving the slot to the front trades a cheaper
lexical miss for much more work on an empty tag lookup. Each variant
ran once in this order under rollback with fresh identities. Dead pages
could remain in the second arm. The candidate budget limits the number
of image pairs examined after retrieval. It supplies no constant bound
on index pages. Multi-term ranges can overlap even more. The heaviest
case here used 1,704 bytes for the observed authority row including
1,104 bytes for its frontier. Keep both the page cost and the writer
cost in future large-data tests.

### Does a complete visit work under continuous creation?

For termCoreB start with the four-listener service at `5665a62b79e56`
and add the mandatory-term exclusion. Keep the ordinary dispatch and
the [same capacity settings](creation-service.md#which-constraint-survived-integration).
After the creation warmup offer 1,050 visits/s for 60 seconds twice on
the growing catalogue. Charge a ranked visit only after both pages and
the linked Detail. The separate public probes use the tag and minimum
word count of the concurrent writers, each with its own title.

| B offer | Timely Detail / ranked visit / creation per s | Failed / late | Both physical within 15 s | Joint public hits / acknowledged probes | Slowest public Discovery, s |
| --- | --- | ---: | ---: | ---: | ---: |
| 1 | 781.45 / 152.50 / 104.30 | 693 / 12 | 6,270 / 6,270 | 8 / 8 | 3.950 |
| 2 | 785.57 / 155.83 / 103.67 | 279 / 17 | 6,236 / 6,236 | 9 / 9 | 3.885 |

No probes were rejected. Of 98 polls, 34 found the requested Book,
43 returned unavailable and 21 returned a page without a qualifying hit.
These are repeated observations. The maximum physical upper bounds were
2.103 and 2.086 s across all Books. They cannot be subtracted from the
public maxima to infer a per-Book delay.

Both windows finished all publication work, with zero dropped arrivals
and wrong answers. There were 480 and 142 scheduled refusals on steps
starting in the first two seconds and 213 and 137 afterwards. Each
window still failed the issuer checks. The mounted hold isolates the
change in behaviour. The separate offers establish feasibility on B.
They do not establish a throughput multiplier or qualify the host A gate.

For termGateA use the [pullGateA transfer experiment](creation-service.md)
and the same lexical change. Keep all issuer and deadline settings.
The 105/s creation warmup delivered 98.25/s with 402 failures and
three late replies. The prior transfer experiment found one of six
acknowledged probes by both public queries. One probe was refused before
acknowledgement in each series.

| A offer | Timely Detail / ranked visit / creation per s | Failed / late | Both physical within 15 s | Joint public hits / acknowledged probes | Slowest public Discovery, s |
| --- | --- | ---: | ---: | ---: | ---: |
| 1 | 774.35 / 146.85 / 81.10 | 2,778 / 84 | 4,934 / 4,934 | 7 / 7 | 6.910 |
| 2 | 781.15 / 150.62 / 85.22 | 1,890 / 91 | 5,180 / 5,180 | 6 / 6 | 7.179 |

All physical work drained by the end of the observation. The last
individual upper bounds were 2.141 and 2.117 s. There were no wrong
answers or dropped starts. Public calls needed 95 polls including 60
unavailable and nine missing. Every acknowledged probe ultimately passed.
The extra coverage does not pay the cost of admission. Creation p95 was
955 and 878.4 ms with 1,374 and 1,127 creation refusals. Neither arm
reached 100 timely creations/s. Keep the supported dispatch separate
from this comparison.

## Measured baseline

The following prices and change comparisons describe the measured baseline. For an eligible second
page, the [complete rank](../../../services/kernel/src/search/README.md#complete-book-continuations)
now checks the original copies. Repeat the comparison before transferring any cost or failure rate.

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

## How much time remains after opening a Search page?

In the four archived A writer-role controls, [673 listener attempts](models/search-service/opening/claims.csv)
registered the first-page claim statement. Of these, 377 retained a completed first window,
284 failed and 12 returned 200 outside that cohort. The two excluded groups still consumed
58.11 and 5.90 Normal permit-seconds. The [enrollment record](models/search-service/opening/rosters.csv)
shows 457 enrolled first uses in those 377 windows. Score complete visits at the issuer,
including all failures and unissued work. The following question concerns only the price
of a retained leader.

| Listener clock on 377 retained starts | Min ms | p50 / p95 / p99 ms | Within 100 ms |
| --- | ---: | --- | ---: |
| Entry to confirmation | 92 | 282 / 800 / 1,146 | 5 |
| Set capture and query intervals to zero | 36 | 140 / 485 / 870 | 138 |
| Keep only the time after the cards open | 29 | 117 / 349 / 510 | 165 |

The five [wall-clock markers](models/search-service/opening/wall.csv) identify the same
attempt by unique listener timestamp. For charged work intersect the corresponding
[stages](models/search-service/opening/stages.csv) with the actual permit intervals.
Exclude 28 mixed-clock inversions from that calculation alone. On 268 first-attempt
grants, the post-card cost was at least 30.11 ms, median 119.91. On 81 retried grants
it was at least 30.63 ms, median 96.33. None could fit 26 ms even with a free opening
and fixed remaining costs. The low-offer [statement breakdown](models/search-service/opening/statements.csv)
independently shows at least 43 submissions per retained leader. Measure the closing
owner checks and final retention together. Do not reuse an old presentation, a missing
hit, a previous viewer's answer or an opening snapshot as closing evidence.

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

### When a faster opening produces more groups

For a compatible scoped rank with one visible card, a stable first page and m members,
charge the following partial reservations. These are logical owner units. They omit
other history, hit and keyword verification, parts of START and FINAL, retries, workers
and retirement. They cannot be converted to database reads or commits one for one.

| Reservation | Points | Input keys | Writes |
| --- | ---: | ---: | ---: |
| [Attachment and claim](../../../services/kernel/src/semantic/public-filter-source-binding.ts) | 58 + 19 | 80 + 26 | 2 + 1 |
| [Single adoption](../../../services/kernel/src/search/public-filter-custody.ts) | 27 | 44 | 5 |
| [Plan and engine](../../../services/kernel/src/search/public-filter-consumer.ts) | 8 + 13 | 18 + 31 | 1 + 4 |
| Current disclosure, stable cut, complete window and retention | 5m + 35 | 5m + 57 + (m − 1) | 5 |

For G groups and S originals per second this costs 160G + 5S points, 255G + 6S
input keys and 18G writes. At 150 originals/s even groups of eight pay 3,750 points
and 337.5 write units per second before omitted work. Only identical current requests
can enroll. A private response never serves a different reader. Compare the general
[duplicate-call model](https://pkg.go.dev/golang.org/x/sync/singleflight) with the
[privacy boundary on collapsed requests](https://www.fastly.com/documentation/guides/concepts/edge-state/cache/request-collapsing/).
Our [enrollment](../../../services/kernel/src/search/http/stock-book-rank-openings.ts)
still needs each reader's deadline, native preparation and cursor.

Use the same exact slots and listener split as above. A founder can cover an arrival
only while the enrollment window is open and no more than six other matches intervened.
Possible covering founders are mutually exclusive. Sum their probabilities, including
the conditional binomial count of intervening matches, then charge each uncovered
arrival as a new founder. Use 26 ms of active work and charge any full wait separately.

| Search/s | Window ms | Compatible shapes | Expected groups/s | Device demand | Maximum active ms |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 150 | 0 | 1 | 150.00 | 95.39% | 24.90 |
| 150 | 40 | 1 | 42.80 | 76.59% | 50.54 |
| 150 | 40 | 2 equal | 66.54 | 80.75% | 17.72 |
| 157.5 | 26 | 1 | 55.48 | 81.95% | 25.66 |
| 157.5 | 40 | 1 | 39.31 | 79.11% | 33.32 |
| 157.5 | 40 | 2 equal | 62.86 | 83.24% | 5.57 |

The [resource calculation](models/search-service/opening/frontier.csv) charges each
extra group 1,599 µs of lifecycle I/O plus 155.23 µs of foreground misses and renewal.
At 157.5/s the 80% ceiling permits only 44.37 groups/s. A 40 ms span can tolerate about
[3.43% isolated queries](models/search-service/opening/fragmentation.csv) if all
others have one shape. This is a workload sensitivity. There is no 40 ms delay in
production. No extension of a sealed roster, delay beyond an original deadline or
weaker withdrawal check is permitted. First reduce the cost of serving and closing
one current group. Then price grouping and publication against the same physical budget.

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

### Can a reader wait for a group of new Books to settle?

Keep [dispatch on the first ready turn](indexing-and-relays.md#close-ordinary-book-copies-under-the-current-index-allocation).
In the [four role controls](unified-capacity.md#when-two-search-attempts-see-a-pending-copy),
457 of 720 visits returned a correct first page. On page two, 109 found the index
unavailable and 120 required restart. Waiting for publication cannot guarantee the
same results. A new title with no matching hit can still change BM25 collection
statistics. [Fresh Search and retained order](../../../services/kernel/src/search/README.md#L2452-L2459)
require a current scorer for a new search and the original scores and ties for a
continuation. Both need current visibility and [immediate withdrawal](../../../services/kernel/src/search/README.md#L654-L658).
The measured births overlap the keyword and word-count bounds. A planned title or
missing live hit cannot prove which version will become visible.
Keep the [exact attempt and physical copy checks](../../../services/kernel/src/search/discovery-copy-intent.ts#L206-L298).

**Independent arrivals.** [Publisher timings](models/search-service/publication/exposure.csv)
show 44.34 ms on average from the intent reply to physical readback.
Even if readback instantly resolved every uncertainty, at 100 independent Poisson
starts/s a random instant would be clear with probability exp(−100 × 0.04434) ≈ 1.19%.
The current [scoped proof](../../../services/kernel/db/search/schema.sql#L1212-L1227)
also examines at most two pending candidates. With the full 60.75 ms inner duration,
even perfect classification after that limit could cover only
exp(−6.075) × (1 + 6.075 + 6.075²/2) ≈ 5.87% of instants.
Separately, 107 listener continuations ended with no scoped cut and HTTP 503.
Padding their final SQL intervals by 2 ms per side, 91 overlapped exactly one outer
writer interval. Just six lay entirely after its readback and before settlement
submission. Clocks cannot establish causation or identify the failed visits.

**Regular arrivals.** Give m distinct homes one simultaneous publication every
T = 1,000m / r ms at r births/s. The 416 singleton writes used 406 distinct refresh
send times across the arms. Remove all 15.15 ms of mean refresh queue time and let
every bulk finish together at the inner singleton price D = 45.60 ms. Grant perfect
knowledge of future gaps and free admission. In a 100 ms diagnostic the proposed
26 + 14 ms pages can wait 60 ms. When T − D ≥ 40, the fraction of possible arrival
phases fitting one quiet interval is min(1, (T − D − 40 + 60) / T).

| Births/s | Homes | Both pages together | Free crossing between pages | Best crossing phase | Together plus 9 ms Detail |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 6 | 1 | 84.64% | 93.04% | 100.00% | 79.24% |
| 100 | 10 | 74.40% | 88.40% | 93.33% | 65.40% |
| 105 | 11 | 75.56% | 88.92% | 90.91% | 66.97% |

The [periodic calculation](models/search-service/publication/phases.csv) rotates the
[exact Search slots](../../../scripts/performance/mixed-api.js#L128-L134) together
through a common lag. Only the best column selects a favourable lag. Crossing assumes
every between-page change settles and passes the [bounded comparison](../../../services/kernel/src/search/discovery-book-rank-delta.ts#L104-L168)
at no extra cost. Only the last column charges linked Detail. These opportunities
omit enrollment, grant waits, competing writers, skew and failures. Actual protected
spans and group costs remain unknown.

At 100/s even this schedule needs three [four-home sends](../../../services/kernel/src/search/discovery-book-dispatch.ts#L17-L45)
per [100 ms refresh interval](../../../services/kernel/src/search/discovery-book-visibility.ts#L4-L35).
Ten prepared homes exceed the [nine shared grants](unified-capacity.md#L959-L963)
and [ordinary admission limit](../../../services/kernel/src/search/runner.ts#L702-L722).
Extra visibility places apply after dispatch. A [fill threshold can block its own progress](indexing-and-relays.md#cross-home-batching-must-make-progress-under-its-own-grant-limit).
With 9 ms Detail, 95% continuous opportunity at 100/s requires D ≤ 16 ms if both
pages need 40 ms protected. Measure the actual protected span and shorten the
uncertain physical work before adding a wait.

### Does the handoff fit the Search budget?

The [416 individual intervals](models/search-service/publication/pieces.csv) put 4.81 ms
in bulk, 3.03 ms before enqueue, 15.15 ms waiting to send, 15.61 ms in refresh, 5.74 ms
in readback and 16.41 ms after readback before settlement submission. The two role orders
contributed 226 and 190 samples. Keep the full visit price of 26 + 14 + 9 and the optional
100 ms diagnostic. Healthy settlement and uniform phases are assumptions.

Give nine distinct homes simultaneous transport. A larger group, up to 18 homes,
owes at least one earlier handoff from ordinary admission to waiting for visibility.
This adds 13.298 ms at the frozen intent-through-enqueue price. With at most ten sends
per second, let v of them be large and the rest carry up to nine each. At r relevant
births per second, give the scheduler fractional sends. The two extremes have
v = r/9 − 10 or v = r/18. Minimize lost arrival time over those choices. A pulse of
length d excludes max(0, d − 11) ms of arrivals from a continuous protected 40 ms.
For free crossing use the union of each page's loss, max(0, d − 25) + max(0, d − 37)
− max(0, d − 51). The two cases keep the same charges for linked Detail.

| Assumed cost at 105 distinct births/s | Short / long pulse, ms | Continuous visits/s | Free crossing visits/s |
| --- | ---: | ---: | ---: |
| Queue removed | 45.603 / 58.901 | 113.491 | 113.491 |
| Also free after readback | 29.190 / 42.488 | 128.570 | 145.970 |
| Also free between bulk and enqueue | 26.159 / 36.425 | 134.140 | 152.980 |

The [handoff model](models/search-service/publication/turnover.csv) lowers the continuous
95% price at 100/s to 14.522 ms. At 105/s, 150 timely out of 157.5 requires 13.546 ms.
Holding the other visit costs fixed, a shorter protected interval inside the two pages
can recover the same opportunity. At the full queue-free price it must fit in 7.943 ms.

Separately [ignore handoff](models/search-service/publication/rosters.csv) and give all
eleven homes simultaneous service at 29.190 ms, free crossing and one compatible
search shape. Across 9,450 scheduled visits with independent 55/45 listener assignment,
sealing the roster before the first page starts leaves 151.20 eligible visits/s. They
need 51.27 groups/s. Dropping a visit saves at most one group, so a 44.37 group/s
budget leaves at most 144.30 visits/s in expectation. Allowing even the first member
to enter 4 ms late raises that optimistic limit to 150.08. The real
[roster](../../../services/kernel/src/search/http/stock-book-rank-openings.ts)
can seal during adoption. Measure that boundary and the interval that actually needs
protection before changing settlement or adding a delay. Reprice if relevant homes
repeat, the refresh policy changes or readers can prove complete results during a pulse.

To reproduce from `models/search-service`, run `python3 first/price.py CONTROL` and
`python3 continuation/cohorts.py CONTROL` on the retained `32c29d0` archives. Run
`python3 first/screen.py` before `python3 continuation/hurdles.py` for the conditional
tables. Run `python3 opening/ledger.py CONTROL` for the archived intervals and
`python3 opening/frontier.py` for the group calculation. Run
`python3 publication/phases.py CONTROL` and `python3 publication/joint.py CONTROL` for the four writer arms in
`CONTROL/role-32c29d0/artifacts`. These reductions write only aggregates beside
the scripts.

### Can later enrollment protect both ranked pages?

Single A `mxkn7i3i-610ec304` observed four 20 s offers at 45 Detail, 9 Search
and 6 Create per second on the same anchored source `32c29d0557f3a`. The two
inside arms added passive timestamps at enrollment, dispatch, sealing, retention
and final proof. Preserve the same native History checks, projection, 32 Normal
permits, 40 data connections and full durability. The [issuer](models/seal_routes.csv)
counts all 4,800 originals. A completed Search needs both pages and the linked
Detail. The 100 ms column is a strict diagnostic, independent of capacity.

| Arm | Correct first / 180 | Second and linked | In window | Within 100 ms | All Search p50 / p95 / p99 ms | Durable / 120 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Control | 122 | 51 | 51 | 0 | 452 / 1,284 / 1,617 | 98 |
| Observed | 127 | 68 | 65 | 0 | 466 / 1,257 / 1,417 | 86 |
| Observed reverse | 134 | 67 | 65 | 0 | 228 / 483 / 625 | 119 |
| Control reverse | 140 | 77 | 76 | 0 | 224 / 659 / 729 | 117 |

The all-attempt latency includes fast failures. Successful Search p50 values
were 841, 1,046, 298 and 260 ms. The [controls](models/seal_controls.csv) paid 46,396 / 42,837 / 42,323 / 41,581
SQL submissions for listener starts during the offer. The CPU samples cover
19.77–19.95 seconds each. Both families covered all recorded births after drain.
In the first arm some positions were pending at the drain observation. All four
replays matched. Each listener exited normally. All four workloads failed their
thresholds. The inside arms gained 17 and lost 10 completed searches against
their adjacent controls, with large changes in query and lease costs. Do not
infer a causal improvement from the probes.

Observe the grant in [a,b] and the final continuation proof in [c,d] on the
same monotonic clock. Their separation is in [c−b,d−a]. The last admitted member
of a shared group joins before the server seals the roster at s. Credit the
entire time before sealing for free and count only [c−s,d−s]. This is elapsed
exposure. It does not prove a conflict or require a publication freeze.

Of 360 measured openings, 261 reached the second page. Of these, 50 received
503, 76 received 409 and 135 reached the linked Detail. Of 211 paired proof
observations, 197 could be joined to a sealed roster, including 126 successes
and 71 refusals. The [intervals](models/seal_spans.csv) count a continuation per
reader, so two readers can share the same first-page work. The 14 unknown
rosters remain unpriced. Of the 126 successes, 87 had at least 4 ms between the
grant and sealing even using the lower bound. Yet the smallest lower bound after
sealing among those 126 was **108.525 ms**. Even the short direct cases had
medians of 576.341 and 142.368 ms for the lower bound. None could fit 24.356 ms,
let alone 7.943 ms, under the continuous protection assumption. The actual
sampled checks can succeed across intervening publication. Keep those independent
checks. Do not add a roster delay or freeze the publisher to protect the whole
interval. A different protocol has to price the much shorter instants during
which exact membership and rank evidence are needed.

The [reducer](models/seal_prices.py) requires the original observation and
source digests. Run `python3 seal_prices.py CONTROL/commands-32c29d0-seal --out .`
in the models directory on the original return.

## When does a new original force another physical search?

Measure a failed proof, the number of visitors encountering it, the
physical point-in-time searches (PITs) opened and the number of pairs
sealed. Each measures different work. One new original can move a shared
clock. Several visitors can encounter that change and commission several
replacements. Many of these compete for the same first-page position.
Signed Next must continue on its original cut or take the existing
restart path. Each request still needs a current disclosure decision.

Use the [same instrumented windows](creation-service.md#does-the-faster-predicate-give-the-writer-enough-time).
On one listener count PIT opens, pairs reaching the final seal, and
confirmed uses by page. Include attempts that subsequently lost custody.
Use the issuer's 100 ms bins for refusals by page start. Count a failed
destination with Detail in the [complete visit record](models/visit_balance.csv).
Each offer lasts 60 s. The [listener data](models/rank_rebuilds.csv) include
ordinary renewal of the five-second reuse interval.

| A arm | PITs | Sealed | Page 503s in first 2 s / later | Input change observations |
| --- | ---: | ---: | ---: | ---: |
| Phase, mixed 1 | 118 | 50 | 255 / 550 | 6 |
| Phase, reads 2 and 3 | 22 / 20 | 22 / 20 | 15 / 0 and 0 / 0 | 0 / 0 |
| Phase, mixed 4 | 81 | 46 | 79 / 185 | 4 |
| Point, mixed 1 | 113 | 56 | 243 / 774 | 6 |
| Point, reads 2 and 3 | 20 / 20 | 20 / 20 | 2 / 0 and 0 / 0 | 0 / 0 |
| Point, mixed 4 | 77 | 47 | 144 / 336 | 5 |

### Is the title clock the only changed input?

In `shadowCostB`, calculate a second digest in the same SQL observation,
removing only `point.revision` from each holder and the direct keyword.
Keep the complete digest in the decision. Count comparisons where stock
and parent still qualify but a stamp differs. A title-only difference
requires an identical second digest and an identical independent rating
digest. The observations include concurrent calls on one shared slot.
They cannot be counted as unique changes or as guaranteed savings.

| B mixed window | Title alone / all changed comparisons | PITs | Sealed | First or Next 503s after 2 s |
| --- | ---: | ---: | ---: | ---: |
| 1 | 15 / 19 | 118 | 73 | 208 |
| 2 | 8 / 8 | 74 | 39 | 128 |
| 3 | 11 / 16 | 104 | 67 | 243 |

On C, hold two real signed Books and their direct keyword fixed after
Links settlement. A failed original in one Book's home leaves both the
full clock and the public input digest unchanged. A distinct successful
original in that same home changed both in the reference build. In the
[narrower comparison](../../../services/kernel/src/semantic/search-public-book-inputs.ts),
the full clock advances and the selected inputs stay equal. A second
member's dirty write in that same transaction retires the exception.
Keep the general observer for populations,
absence, aliases and arbitrary relationships. A membership change can
still affect Search even when no displayed holder changes.

### Can the visitors arriving during replacement share the wait?

In `rosterCostB` keep the complete prior input comparison without the
second diagnostic digest. A previously published request can put at
most eight matching arrivals behind one existing First issuer. Each
group needs a Normal grant. Charge each extra request a waiting position
before dispatch. On wake every visitor reopens an eligible publication
or takes the ordinary path. No response or cursor belongs to another
visitor. The first-ever opening and unrelated predicates remain separate.

Over three B mixed windows there were 196 PIT opens and 67 seals. Page
refusals after the first two seconds totaled 210, compared with 579 in
the digest study. The first two seconds still lost 266 requests across
the three windows. The second digest adds work to the earlier series
and the inputs differ between deployments. The measured reduction in
rebuilds needs a paired comparison on A and separate startup evidence.
Across all three offers, [both public indexes](models/public_discovery.csv)
served all 24 probes with timely acknowledgements. The API still failed.

### Does the same replacement policy hold on A?

Repeat the Point schedule on A with the same observer and the new
replacement roster alone. Keep the 105/s creation offer, 1,050 mixed,
945 reads twice, then 1,050 mixed, each for 60 seconds. The schedules
ran in separate deployments from the same base at `6b58180776d56`.

| Mixed pair | PITs | Sealed | First and Next refusals in first 2 s / later | Timely Detail / Search / Create per s |
| --- | ---: | ---: | ---: | ---: |
| Point 1 | 113 | 56 | 243 / 774 | 759.10 / 138.25 / 76.67 |
| Roster 1 | 53 | 20 | 216 / 286 | 762.65 / 146.73 / 80.07 |
| Point 4 | 77 | 47 | 144 / 336 | 780.15 / 148.07 / 82.52 |
| Roster 4 | 48 | 17 | 25 / 116 | 781.65 / 153.53 / 83.95 |

Fewer groups used the engine on both sides of the read controls.
A read-only offer still lost 51 and then 64 visitors, including a
combined 113 Detail refusals counting the selected destination.
A [writer](models/command_service.csv) occupied a position for 49.76 and
47.24 ms per physical original. The two mixed offers still refused
2,742 creations between them. Both indexes received all 9,874 originals
on time. A public lookup succeeded for each of the 14 acknowledged
probes, and one further probe lost its creation. Keep the difference
between reducing [rebuild work](models/rank_rebuilds.csv) and delivering
[complete visits](models/visit_balance.csv).

### What happens when the next publication never arrives?

Repeat the [six-writer offer](creation-service.md#can-the-whole-service-meet-the-floor-at-the-same-time)
on A with the same private observers as B. On both machines the read
controls opened and sealed 15 physical pairs per minute. On A the creation
control already missed its floor at 66.32/s. Independent cost increases
can precede the first ranked visit.

| Mixed minute | Timely Detail / Search / Create per s | PITs / sealed pairs | Longest stalled seconds / PITs | 503 / dropped arrivals |
| --- | ---: | ---: | ---: | ---: |
| A before reads | 750.35 / 11.78 / 20.23 | 711 / 8 | 30 / 376 | 13,596 / 36 |
| A after reads | 757.08 / 64.65 / 48.78 | 474 / 11 | 25 / 329 | 8,248 / 0 |
| B before reads | 755.95 / 151.32 / 100.95 | 51 / 21 | 0 / 0 | 85 / 0 |
| B after reads | 757.38 / 151.20 / 100.85 | 54 / 22 | 0 / 0 | 0 / 0 |

For [elasticPriceA and B](models/rank_rebuilds.csv), count consecutive
complete five-second bins with physical opens and neither a seal nor a
reuse. Attribute each observer flush at its end. The first A minute had
zero recorded changes to ranked inputs and the last had one. Restricting
the title clock alone cannot repair a period without a reusable window.
The two [mixed offers](models/window_service.csv) delivered all 4,259
physical originals to both indexes on time. There were 35 more originals
than successful creation replies including late ones, and only three of
five [acknowledged probes](models/public_discovery.csv) became publicly
findable in time. Reject the offer and exclude the inconsistent writer
counts from per-commit pricing.

When a previously successful predicate loses its window, measure the
work until a real First and its signed Next can publish a new one.
Allow the issuer to complete those two reads while other visitors spend
their own bounded wait, including visitors arriving during initial
capture. Retain ordinary enrollment on a new predicate. If this removes
duplicate openings but leaves the issuer unable to return, examine the
service available to an issuer and the outstanding work at the receiver.
Preserve expiry, current disclosure, individual deadlines and independent
continuations throughout.

### Who retries after the issuer stops?

Keep one replacement opportunity inside the existing wait. On an early
exit before publication, [the listener](../../../services/kernel/src/search/http/public-book-issuers.ts)
can nominate one live First already waiting on the exact request. It
releases that position before seeking ordinary admission. Everyone else
keeps the same grant or queue charge and the original timer. A later
publication supersedes the nomination. A second failure ends the wait.
This removes a synchronized return to stock when a replacement succeeds.
It buys nothing when the original issuer outlives all those timers.

In a scheduling control with 48 queued originals and eleven paid groups
of eight, a successful successor required one independent opening instead
of 17. Two failures required 18. With 48 queued originals and two groups
the counts were 1, 8 and 9 respectively. These counts use the real
admission code with controlled page results. The [native regression](../../../services/kernel/test/search/stock-book-rank-openings.test.ts)
also covers cancellation and publication between nomination and dispatch.

For the [B fault trial](models/succession.csv) start with 24 Books and the
[ordinary four listeners](creation-service.md#does-the-check-host-withhold-the-missing-service).
On the first eligible replacement after a seal and loss of the retained
slot, decline one optional First capture after its real disclosure.
Return the actual page and signed continuation. Re-arm only on another
seal. Enable nomination in intervals 2 and 3. Offer 1,010 visits/s for
45 s in each interval. Count physical opens through drain and include
preparation. Measure rates, failures and tails on timed visitors only.

| Interval | Capture declines | Nominations | Opens | Failed visits | Search p95 ms | Timely creates/s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Opening | 0 | 0 | 43 | 488 | 211 | 89.98 |
| 1 | 5 | 0 | 120 | 319 | 1,216 | 99.91 |
| 2 | 1 | 1 | 42 | 0 | 156 | 100.82 |
| 3 | 3 | 3 | 42 | 0 | 282 | 100.89 |
| 4 | 2 | 0 | 46 | 0 | 213 | 100.27 |

Every nomination ended with a real seal while the successor was active.
A sibling could supply that seal. All physical originals reached both
indexes on time. In the reverse comparison Search p95 rose even with
four fewer opens. Incidence of the injected failure varied. Retain the
bounded recovery rule and keep the capacity decision separate.
Run [succession.py](models/succession.py) with `repairOrderB=DATA` on the
returned directory. One wait entry can represent an entire paid group.
An active wake includes timed and cancelled single waiters. Neither
counter establishes the number of failed visits.

### Can an expired window be rebuilt under load?

**A previously successful query can lose its entire next window.** A visitor
arriving without a live result needs a fresh First. A visitor with a signed
Next still needs the earlier cut. A queue full of independent First requests
can starve the very pair that would allow later readers to share an answer.
Repeating authority and preparing new database sessions compounds that load.

Compare two separate A deployments. Use the [live catalogue](creation-service.md#does-a-catalogue-grown-online-behave-like-a-restored-one)
at width four and three 90-second offers at 1,010 visits/s, with the
same six writers, account and admission clocks. The first prototype
at `4f55203ca8fa8` used the shared entry cutoff. The second at
`44ac07c3d00f3` also reserved a replacement position inside Search and
limited ordinary fallback for the vacant predicate. Both used the
instrumented initial cutoff, before the final grant check. The second
also counted recovery decisions. These are observations across deployments.

| Offer | Timely complete Search visits | Longest gap without a successful Next, s | Physical PIT claims | Realm censuses | Both public destinations / acknowledged |
| --- | --- | --- | --- | --- | --- |
| `arrivalBudgetA` | 1 / 873 / 1,954 | 88.8 / 65.1 / 39.8 | 956 / 977 / 944 | 250 / 224 / 183 | 2 / 11 |
| `renewLeaseA` | 9,717 / 11,488 / 12,598 | 2.7 / 1.0 / 0.9 | 96 / 90 / 83 | 28 / 14 / 9 | 6 / 15 |

The [visit ledger](models/window_service.csv) counts original journeys.
For gaps, count consecutive 100 ms request-start bins with no successful
Next. Count insertions into `search.public_filter_pit_claim`. For each
of `community.realm_discovery_dependency_install` and
`community.realm_discovery_tuple_capability`, sum the changes in
`idx_tup_fetch` and `seq_tup_read` from before the offer through drain.
In these runs the two counts agree and are exact multiples of 4,096.
One complete check on a database session reads 4,096 rows from each.
Across 270 seconds, the two tables saw 5,382,144 reads versus 417,792
and claims from 2,877 to 269. The service completed 33,803 visits against
2,828 before, an 11.95-fold recovery from a failing control. The new
cohort still lost 667 scheduled starts, rejected three probes and failed
18,605 visits. Charge each error even if a later publication succeeded.

In whole one-second listener bins, the reserved path started 42 Firsts
and 23 signed returns. The latter completed 22 times. Count 84 seals
from all paths, including ordinary readers. A sibling can finish the
pair before the reserved visitor. Boundary bins can split a start and
finish. The change did not buy a 12-fold improvement in the whole service.
The six writer positions averaged 105–107 ms per start, well above the
60 ms budget. Both physical targets received all 15,427 originals on
time. All 15 [acknowledged probes](models/public_discovery.csv) found the
Subject. Nine missed Discovery. Preserve live disclosure and the original expiry on
every route, including when the proof costs a new observation.

### Why can the only matching work still be missing?

An anonymous reader may search for the title the creator just contributed.
A result with one work exhausts its first page. There may never be a Next
to share. In `renewLeaseA` the nine missed Discovery checks had at least
`4 × (15 − 3.225) + 2 × (15 − 3.088) + 3 × (15 − 2.176) = 109.396`
seconds in aggregate after physical delivery. Use the largest upper bound
across every birth in the corresponding offer for each missed visitor.
The two public lookups start together. They recorded 137 unavailable
responses, eight transport failures and one missing result across 167
polls, including the successful probes. This cannot assign each failure
to a reader stage.

The old exhausted seal required equality across four lane tips. An
unrelated addition could send a correct result back through completion,
another seal and then the [bounded resolver](../../../services/kernel/src/search/discovery-book-rank-delta.ts).
That resolver prices up to 24 changed Books, subject to remaining inputs.
It can require an additional physical query and a fresh final check.

Consider a sensitivity with distinct new works arriving as a Poisson
process at rate `r` and interval `t` seconds between opening and seal.
One change per work gives mean `m = r × t`. The probability of equality
is `exp(−m)`. At 100/s and 500 ms it is below 10⁻²¹. The probability
that at most 24 works arrived is 0.00346%. Either control can work when
the interval is short.

With complete history, a predicate can sometimes prove that every
intervening work lacked a required term. As an illustration, split the
same changes uniformly over four lanes. Assume each previously absent
work adds one independently uniform 12-bit term slot. A lane rules out
the required term if either six-bit half is absent. Inclusion and exclusion
give `(2 × exp(−m/256) − exp(−m × (1 − (63/64)²)/4))⁴` for all four
lanes. At the same offer this is 87.24%. This estimates a proof opportunity.
It cannot predict completed visits. Common terms, unknown images, missing
history, real entrants and withdrawals can defeat it. Earlier claim or
admission failures remain outside its reach.

The [seal](../../../services/kernel/src/search/book-page-controls.ts) can
use the same five-key proof as a retained First. An exhausted result has
to pass **before** changing its dispatched execution. Pay from the existing
meter, leave room for the keyword and closure checks, and keep the original
fallback on insufficient evidence. The [native cases](../../../services/kernel/test/search/discovery-book-withdrawal-scope.test.ts)
exercise both images, lost continuity and closure with a live sibling.
To attribute a benefit, count moved cuts actually excluded, successful
Source checks and public results inside the original deadline. A decline
in fallback attempts alone cannot establish recovery.

#### What happened between publication and the first page?

Keep the five-key check. In a diagnostic build of `e83b4ea6e9b83` on A,
`firstWindowA` alternated equality and the funded check in the order
below. Each offer used the [shared A deployment](product-serving.md#how-to-repeat-the-placement-comparison),
1,010 visits/s for 90 seconds and the same 15-second public deadline.
Only the exhausted path's eligibility for the history check changed
between offers. The issuer counted attempts and the listener recorded
the path of public lookups. Exclude this instrumented run from release
totals.

| Check in order | Refused probe creations | Public on both surfaces / acknowledged | Unavailable responses / issuer polls | Listener 503s after a moved cut | HTTP 200 after closure / moved cuts excluded |
| --- | ---: | ---: | ---: | ---: | ---: |
| Equality | 2 | 4/5 | 50/61 | 42 | 0 / 0 |
| Funded | 4 | 8/8 | 7/32 | 3 | 9 / 10 |
| Funded | 5 | 7/7 | 12/30 | 3 | 8 / 9 |
| Equality | 2 | 4/5 | 46/58 | 43 | 0 / 0 |

All 27,105 originals reached both physical indexes within 4.109 seconds.
Subject found all 25 acknowledged probes. Discovery missed one at each
end. Of the 85 control responses that failed after the cut moved, 57
exceeded the resolver's change limit. Another 23 proved disjointness
later but failed to observe the current privacy state. The remaining
five included three missing scoped proofs, one changed result and one
unavailable request. Earlier exclusion let 17 of 19 such proofs finish
with HTTP 200. Closure alone still leaves the final disclosure decision.

The listener recorded 180 requests against 181 issuer polls in the
observation intervals. Both sides counted 115 unavailable responses. Polls can repeat
for one original. They cannot identify which individual receipt the
check rescued. Nine probe creations were refused with the check and
four without it. Timely creation in order was 74.28, 75.01, 73.04 and
73.96/s. Preserve the read improvement and keep the write gap open.
