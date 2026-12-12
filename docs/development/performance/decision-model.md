# When a performance model can decide the next change

Use an exact work count to choose an implementation, a sensitivity to reject a weak idea, and a new
matched observation for user latency. A successful work prediction cannot establish an interactive
deadline. Preserve every original, including its time waiting to start, and record the resources used
by background work and retries separately. The [journey ledger](journey-status.md) and
[acceptance](../../goals/performance.md#workloads-and-scoring) track the wider outcomes.

## Read a discussion

On a page with 21 visible targets the earlier [signed trace](models/forum_disclosure.csv) predicted
a saving of 312 submissions by using the outside disclosure pair, 100 by reusing the ordinary Thread
disclosures around two private Watch points and 412 together. The later
[A observation](posts-and-reactions.md#paired-reading-on-a) started four calls higher. It saved exactly
312, 100 and 412. The final number was 677, against the initial absolute prediction of 673. All three
buyer counts also match. This applies to the tested full interval. A sparse page has different work.

Use the fraction of the original traced wall outside each removed region as a price. The original
absolute both-change solo estimate was 347.283 ms against 277.549 measured. The older comparator
itself was 477.773 ms against 392.956. To separate the change from this drift, multiply the later
reference by the earlier fraction. The transfer to joint arrivals and tails below is retrospective.

| Member visits | Change | Predicted / observed p50 ms | Observed minus predicted, omitting one release at a time, ms | Predicted / observed p95 ms |
| --- | --- | ---: | ---: | ---: |
| 12 solo | Interval | 323 / 332 | +2 to +37 | 458 / 458 |
| 12 solo | Watch | 356 / 392 | +29 to +37 | 505 / 477 |
| 12 solo | Both | 286 / 278 | −14 to −4 | 405 / 382 |
| 32 in 8 releases | Interval | 526 / 490 | −40 to −31 | 653 / 570 |
| 32 in 8 releases | Watch | 580 / 622 | +22 to +102 | 719 / 778 |
| 32 in 8 releases | Both | 466 / 407 | −60 to −57 | 578 / 488 |

Every joint release also had a guest. Keep those four members together during omission. The
[comparison](models/forum_prediction.csv) shows that the sign of the error changes with the intervention.
The magnitude of the p50 error relative to the observed time reached 14.29%, and p95 reached 18.27%.
The omission ranges describe this sample only. The 12-visit p95 is the slowest observed visit.
Measure the entire page and the actual browser interaction on any surviving proposal.

### An independent voting offer

Hold the combined factor fixed at 0.726879. Apply it to the earlier implementation
in each order of [another offer on A](posts-and-reactions.md#voting-during-a-full-discussion-read).
The parent chains, traffic, and per-page charges here differ from the original trace.
A positive error means the measured time exceeded the estimate. Divide the difference
by the observation throughout. Use [all pairs](models/reaction_forecast.csv), including
the direction that degraded.

| Member visits | Reference p95 ms | Predicted p95 ms | Observed p95 ms | Error |
| --- | ---: | ---: | ---: | ---: |
| 72 ordinary, earlier work first | 656 | 477 | 484 | +1.47% |
| 72 ordinary, both changes first | 569 | 414 | 612 | +32.33% |
| 24 separate-target subset, earlier work first | 661 | 481 | 462 | −4.06% |
| 24 separate-target subset, both changes first | 491 | 357 | 634 | +43.78% |

**Retire 18.27% as a limit for another offer.** In the second order even copying
the reference p95 missed by just 42 ms, against 198 ms with the model. At the
earlier SQL share, reaching 250 ms in the two ordinary comparisons would require
removing 65.09% and 79.55% of SQL coverage with prices and overlap unchanged.
Even free totals would leave 483 and 610 ms.

Examine the [twelve matched windows](models/forum_pressure.csv) of 12 seconds each.
Price the page by the geometric mean of two median ratios, changed arm divided by
reference, for the concurrent Following and guest observations. Multiply the
earlier factor by this price. The companions may themselves be affected by the
change. This retrospective adjustment describes correlated cost, without identifying
which component caused it.

| Mean absolute error, ms | Copy reference | Fixed factor | Factor × same-window price | Factor × preceding price |
| --- | ---: | ---: | ---: | ---: |
| 12 page medians | 120.83 | 62.23 | 40.51 | — |
| 12 page p95s | 122.29 | 119.71 | 86.69 | — |
| 10 medians after the first window of each order | 114.50 | 64.42 | 44.85 | 64.25 |
| 10 p95s after the first window of each order | 107.36 | 127.42 | 99.12 | 126.47 |

Each 12-page p95 is the maximum. The prior window is a poor guide to the next
one even with the matched reference already in hand. The fixed estimate and
observations both missed 250 ms in all twelve windows at both quantiles.
The unchanged reference also rejected all twelve. There are no successful
windows here to test a positive prediction. Keep the structural work price and
screen out changes too small to remove the measured gap. Require actual
two-order observations to accept a latency claim. Running
`python3 reaction_forecast.py` and `python3 forum_pressure.py` from the models
directory reproduces both comparisons.

### What could justify a freshness window?

[Replaying public totals](posts-and-reactions.md#how-much-of-a-public-count-could-be-reused) gives a
potential 144 of 288 hits at 500 ms without a different number in this sample. At one second there are
192 potential hits and 72 different numbers. Neither is a safe lifetime for authorization or a promise
of aggregate freshness. The full signed page already reads one batch of public totals.
Even free public totals scarcely affect the slow member. Delay ranks, recommendations or counts only
when their own costs and tolerable lag justify the change. Keep the post receipt, exact author readback,
current withdrawal, personal vote and applicable actions independently verifiable.

Let T be a joint quantile, W the 289.041 ms reference trace, D the 214.824 ms union of its SQL
intervals, and f the fraction of that union that could disappear. At unchanged overlap and prices,
the sensitivity is T × (1 − f × D/W). Reaching 250 ms from 488.369 ms at p95 needs **48.81% of the
wall**, or **65.67% of the SQL union** if nothing else changes. The solo requirement is 46.39% of
the union. The 250 ms deadline is a product experiment, distinct from the public-read control.

| Hypothetical intervention alone | Joint p95 ms | With the earlier p95 error in either direction, ms |
| --- | ---: | ---: |
| Free public total | 487 | 412–596 |
| Free general permission formula | 380 | 322–465 |
| Remove half of SQL coverage | 307 | 259–375 |
| Remove three quarters of SQL coverage | 216 | 183–264 |

The [stress calculation](models/forum_budget.csv) divides each projection by 1 ± the largest relative
p95 error in the first six comparisons. The voting offer exceeds this stress. It uses a single signed
trace. A different critical path, reduced contention or new queue can change the conclusion. The
free rows identify limits for local changes. They do not authorize skipping permission checks.
Pursue a change spanning multiple stages or a shorter route to the first readable text. Price the
remaining action-ready time, private state and total work even if text appears earlier.

Two apparently cheap shortcuts fail the product conditions.

* Moving the two confirmations after author-erasure admission to the later page closes
  [prices out](models/forum_admission.csv) at only 54 submissions and an optimistic 251 ms solo
  median. It can miss a denial before a later grant, a withdrawn opening citation or concealment
  before rejecting a continuation. Preserve both observations.
* One entitlement snapshot for 21 Posts would conceal a refund between two checks made at a common
  effective time. Preserve a live buyer observation per selected Post and the independent ancestor
  check. See the [buyer contract](posts-and-reactions.md#direct-post-decisions-on-the-signed-page).

### Can cheaper page decisions cross hosts?

Freeze [the next A prediction](models/forum_forecast.csv) using the earlier A combined page
and the later [B calibration](models/private/mxktl41v/visits.csv). For each shape, arrival and
quantile use its own B treatment to control ratio. Compare that with two simpler models on
the **same A control** once returned. One holds latency fixed. The other prices every call
equally at the measured solo statement ratio. Record fixed predictions separately so that
a change in the reference latency is visible. Count an invalid comparison as a rejected
offer. Require a matched current member page, guest, return, the same actor and all the
same private choices and actions. Reject a latency forecast that loses to the unchanged
control on either member p95 or predicts success on a missed 250 ms boundary.

| Signed page | Earlier A p95 | All calls priced equally | Transfer B time factor | Further cut to 250 |
| --- | ---: | ---: | ---: | ---: |
| 12 solo | 381.54 | 361.81 | 255.81 | 2.27% |
| 32 in eight releases | 488.37 | 463.12 | 400.70 | 37.61% |

Each release still has one guest. Both forecasts assume exactly 642 statements per full
member page and 489 on return. One measures policy inputs together within each already
open transaction. The other fetches action operands together. Neither retains a result
between decisions. Thus a cheaper decision may be worth keeping even if the time forecast
fails. Demand no loss of disclosure, a reduced statement count and record the concurrent
effect on the other readers and CPU independently.

In the [held-out A offer](posts-and-reactions.md#a-comparison-with-the-full-current-actions),
both work predictions held exactly. The [full price comparison](models/private/mxkx5tvs/f2_transfer.csv)
separates the pre-dispatch estimate from a relative prediction that uses the returned
control. Keep scores for both.

| Member p95 ms | Actual | Absolute error, fixed | Copy control | Reprice calls | Reprice B time |
| --- | ---: | ---: | ---: | ---: | ---: |
| Solo | 294.27 | 38.46 | 111.12 | 90.16 | 22.47 |
| Joint | 484.21 | 83.51 | 57.77 | 29.75 | 39.53 |

**Reject the fixed B time forecast.** It loses to copying the control on joint p95.
The relative estimate beats copying the control in both cases but loses to the call
price on the simultaneous page. All four estimates correctly rejected 250 ms on both
pages. There is still no positive latency calibration at this boundary. Keep the model
for predicting work and rejecting insufficient reductions. Use observed user timings
for acceptance. Reproduce with `python3 forum_transfer.py private/mxktl41v private/mxkx5tvs`.

Use [forum_actions.py](models/forum_actions.py) with the artifact directory and each of
`coverage`, `visits`, `simultaneous`, `resources` and `sql`. Save the tables by those names.
Run [forum_transfer.py](models/forum_transfer.py) with the calibration directory for the
frozen forecast, then with the independent directory as a second argument to score it.

## Can an empty discussion make the Character page fast enough?

On [the matching validator and entry reader](character-journeys.md#reconfirming-the-same-empty-range-on-a),
an exact repeated empty range raised usability from 160 to 168 of 168 and timely visits from 88 to 92.
The next four secondary lookups overlap required work. Even removing all four with unchanged service
durations elsewhere would cover at most 119 of 168. The [joint price](character-journeys.md#how-much-of-the-page-would-have-to-change)
requires 63.4% shorter setup and child phases together to put the 95th percentile at 100 ms.
Model queue relief separately. Do not trade away current authorization, source attribution or the final
guard. The first clone's warm signed cut covered 41 of 48 against 46 required on the second clone.
Use this bound for eliminating insufficient designs, not for forecasting release latency.

## How much of a chapter turn has to disappear?

Use an inverse price before choosing a new operation. On turn i let T be the
time to the required outcome, D the chosen part of its **own** measured path,
and B the budget. If T ≤ B that turn needs zero saving. Otherwise it needs
(T − B) / D. A positive overrun with zero exposure is infeasible. The 19th
smallest requirement across the original 20 turns is the least common
fraction that would put the sample p95 inside budget. Missing and rejected
turns stay after all measured turns. A fraction above one rules out that
region at unchanged other costs. This gives a break-even point, without
predicting whether the code can achieve it.

| Stable Next within 500 ms | Required from admission alone | Body alone | Same share from both | Timely even with no gap |
| --- | ---: | ---: | ---: | ---: |
| [Earlier reader](models/private/bfb2379/reading_budget.csv) | 154.86% | 90.86% | 57.26% | 0/20 |
| [Single close](models/private/9ddb05e/reading_budget.csv) | 45.18% | 27.24% | 16.77% | 4/20 |
| [Matching release](models/private/bceae7a/reading_budget.csv) | 50.28% | 31.54% | 19.38% | 4/20 |

The matching-release Previous turns need 37.40% from the body alone or
22.78% jointly. The first paragraph on Next needs only 8.78% from the
body. A result for the first frame cannot qualify stable text. The intervals
include server, network and browser work. Dividing a request count by two
does not price its share. In the [measured change](web-visits.md#fewer-requests-on-the-same-release)
the count forecast was exact but the stable Next forecast missed by
15 of 20 turns. Keep both disclosure boundaries and seek actual serial
savings. Run `python3 -B models/reading_budget.py LOG` on a single
sustained-reader visit. `paired_round` prices half of admission and
one quarter of the body from the same visit.

## Mix posts, reference visits, reading and votes

The [earlier B model](unified-capacity.md#a-check-against-separate-product-observations) is unusually
accurate for SQL counts on its original fixtures. Its CPU predictor failed. Test both against the
later [A listener comparison](shared-subject-journeys.md#preparing-the-first-reply). Retain four
listeners in forward / forward / reverse / reverse order. Each supplies 48 solo originals to price
the mix and 246 originals for the comparison, for a total of 1,176.

* **Transferred SQL** uses the earlier four B prices. **Local SQL** adds the counts observed on
  this listener's four solo phases at 12 arrivals per active lane. For each release add the same
  earlier 2,529 submissions for the three writers. Do not give a predictor observed retries.
* **Solo CPU** adds the measured solo charges for this listener. **Mixed CPU** first divides
  total process CPU by foreground SQL in each workload class on the earlier
  [onset offer](models/onset_costs.csv), then multiplies by local predicted SQL on the later
  offer. **Repeat CPU** simply uses the earlier mean process CPU per phase of that class.
  All three price the visit period. Keep worker and subsequent drain costs separate.
* Evaluate absolute error divided by observed work, with the maximum across eight phases in
  each row. The classes and comparisons were chosen retrospectively. No parameter uses a later
  mixed outcome. See [all phase errors](models/mixed_prediction.csv).

| A comparison | Timely / offered | Transferred SQL | Local SQL | Solo CPU | Mixed CPU | Repeat CPU |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Forum and vote | 192 / 192 | 13.70% | 0.07% | 82.25% | 15.00% | 15.06% |
| All four lanes | 384 / 384 | 7.56% | 0.74% | 116.27% | 14.31% | 14.62% |
| All four and three writers | 317 / 408 | 13.23% | 7.88% | — | 27.33% | 24.05% |

One release vote was unissued at saturation. Charge all 408 arrivals against the plan and compare
work with the actual 407 completions. An unissued action represents no fabricated execution.
The solo CPU sum has no price for the extra writers. Leave it blank. Keep local SQL for sizing and
the simpler class mean as the CPU comparator. The small ordinary advantage of multiplying by
predicted SQL reverses on release. A CPU price does not predict p95. Prioritize signed vote
confirmation and chapter access at release over isolated wiki reads, preserving the actual visit.

## Capacity and product scope

Keep the [single-A Book control](unified-capacity.md#what-survives-the-native-paths) and
[actual fixed-permit offers](shared-subject-journeys.md#process-count-at-fixed-total-resources)
separate. At the explicit 4 / 6 / 20 exchange design and 2 ms mean exchange cost, the conditional
ceiling is 901.67 originals/s. At 1,050/s the corresponding budget is 1.5073 ms before any additional
constraint binds. Even that protocol needs replacement of existing interactions. No tested process
count demonstrates the 750 / 150 / 100 useful outcome. More load generators cannot repair lost work.
Require a design that addresses writer serialization, exact-ranked discovery and publication together.

A [direct Character](character-journeys.md) kept its 18 calls across zero, one and two adoptions.
Keep shared facts independent of Realm count. The directory cost on those examples fell from
17 + 45r to 17 + 20r for r visible associations. Do not extrapolate that slope to every Realm.
A corrected Global fact can change many pages while a pinned selection stays unchanged. Continue
to measure visibility after source withdrawal separately from association withdrawal.

### Can a longer wait make batching worthwhile?

Keep each original independently authorized, committed and replayable. A later Search
publication can group ready work subject to the existing bound. A durable response
cannot imply that both indexes have settled.

The [16 archived arms](models/birth_packets.csv) separate two clocks. The acknowledgement
sample counts native successful births through drain. The ready sample counts prepared
Discovery actions in the original 20 s window, including any earlier birth that became
ready inside it. These populations cannot be joined by ordinal. For the six offers at
60/s, the shortest time from first to fourth ready action was **116–177 ms**.
None fit four within 100 ms. With a maximum group size of four and 10 ms of waiting from
the oldest item, even free transmission would need 113 sends for 119 actions and 118
for 120 actions in the two exact-History arms. With 100 ms those counts fall to 95 and
91. This gives an upper bound on physical sends avoided. It omits dispatch service,
overlapping publications, ineligible combinations and the visibility cost.

In the three full-rate controls and six process arms, no two acknowledged births
in the same arm used the same home. This excludes same-home sharing among those
successes. It says nothing about unissued or failed arrivals. The separate missing-Search
arm had 91 acknowledgements on 90 homes.

For evenly spaced births at rate r, the oldest pays 1,000 × (b − 1) / r ms to form
a full group of width b. Charging half that delay to each admission on average in the
[single-A design](unified-capacity.md#a-falsifiable-budget-for-the-replacement)
at 105 births/s moves demand from 24.96 Normal permits to 26.61 at width four.
The design allows 25.6. Moving the wait outside admission still charges the user.

In the [historical hot-home comparison](transactions-and-web.md#create-long-shared-exclusive-sections)
a 25 ms serial interval left 3.549 ms for a 9.534 ms finish. Give all members the same
finish, leaving 21.451 + 9.534/b ms each. At 80% use this permits 33.56, 35.33 and
36.29 births/s for widths 4, 8 and 16. Even infinite width misses a hot stream of
40/s with that reserve. This is a [conditional price](models/birth_packet_budget.csv)
on an earlier path. Measure the current lock interval and aborted work before pricing
a new protocol. Keep the first ready send. Reduce the work within the ordered section.

## Reproduce the comparisons

From this directory's models folder, supply the later A offer to
`python3 forum_prediction.py PATH/f2-windows.jsonl` and the paired diagnostic to
`python3 forum_disclosure.py PATH/f2-costs.jsonl --admission`.
`python3 forum_budget.py` and `python3 mixed_prediction.py` use the retained summaries.
All output is aggregate CSV. A missing or failed ledger cannot be substituted with successful samples.

### Choose the limiting operation for each offer

Use the original window and the target proportions. For counts D, S and C completed
correctly by the end of a 20 s offer, the largest rate supported in all three
proportions is min(D/15, S/3, C/2). Count a Search only after both pages and
the linked Detail. Keep the actual sum of successes separately. For a generous
outcome substitution give one operation every arrival at its original cost,
holding the other two counts fixed. No resources move to a different operation.
This identifies where results are missing. It cannot predict demand after a change.

| Original offer/s | Supported in proportion/s | If every Search succeeds | Limiting outcome |
| ---: | ---: | ---: | --- |
| 20 | 16.00 | 20.00 | Search |
| 60 | 16.33 | 52.00 | Search |
| 120 | 21.50 | 21.50 | Create |
| 1,000 in three full controls | 8.50–14.00 | 8.50–14.00 | Create |

In the [30 observations](models/mix_limit.csv) all 19 at 60/s were limited by Search,
including the four [newer enrollment observations](search-service.md#can-later-enrollment-protect-both-ranked-pages).
At 1,000/s the separate fixed-permit process experiment had an exception. Search
limited the first one-process arm and Create limited the other five. In the
[actual 20 s mask](models/single_a_demand.csv) omitting Search entirely, Detail
still delivered 4,809 of 15,000 in time and Create only 73 of 2,000. A cheaper Search
alone is a poor bet for the full mix. Keep publication active and model the Create
path independently. Run `python3 mix_limit.py` in the models directory.

Run `python3 birth_packets.py --control CONTROL` on the expanded A archives to
reproduce the observed grouping opportunities. Run without arguments for the
conditional regular-arrival prices. Each group starts with the earliest unused time
and takes up to four contiguous actions inside that item's allowed delay.
