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
the number of these proven uninstalled and raw-empty on active unmoved homes
without pending invalidation. The proposal needs M − V children. The selector
still rechecks every home. For N = M = V = 4,096 this predicts a decrease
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
