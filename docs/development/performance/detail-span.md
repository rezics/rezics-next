# When a selected Book needs the full reader

A [listener refusal](listener-overlap.md) can happen without a query. A
successful visit can also cost many queries. Count both. For a cohort of
requests starting during the offer, charge every recorded SQL call and
lease to its actual caller, including failures and work finishing later.
A zero-call participant may share another visitor's observation. The
[reducer](models/detail_span.py) keeps primary and result-selected Detail
together, with the credit-bearing subset also reported separately.

## Statement and visit costs

The [measurements](models/detail_span.csv) include two different clocks.
At 600 actions/s on paidHandoffA2, 22,381 visits with one call held 0.936
connections on average. Another 215 visits used 3,018 calls and held 0.184.
The before-to-drain PostgreSQL sample has exactly one top-level WITH
matching the [public point query](../../../services/kernel/src/semantic/book-detail-publication.ts)
by its first eight distinct recorded table names. It issued 22,413 generic
executions, zero custom executions, 125 ms of planning and 13,095 ms of
execution. Together that costs 0.220 elapsed seconds/s of offer. It can
also include visits that went on to another query. A statement fingerprint
does not establish a one-to-one join or CPU time.

At 360/s this query used 18,084 calls, returning 2.08 points per call.
At 600/s it returned 2.47 points per call. Block hits per returned point
were 23.57 and 23.56, with no physical reads reported. The observed difference
in calls understates growth in the number of distinct points in the rosters.
A policy of forcing another plan would have little measured planning to save.
At 1,000/s the statement deallocation counter changed. Leave those statement
columns empty. A second statement with the same eight-table prefix also
makes attribution ambiguous. In either case retain all independently
recorded visit costs.

| 1,000/s offer | Multi-call visits | Their SQL calls | Their PG / Normal slots | PG slots for single-call visits |
| --- | ---: | ---: | ---: | ---: |
| paidHandoffA2 | 329 | 5,244 | 0.31 / 0.39 | 1.35 |
| pricedThreadA | 253 | 3,840 | 0.29 / 0.35 | 1.76 |
| allocationA | 312 | 4,481 | 0.31 / 0.71 | 1.56 |
| listenerSpreadA | 331 | 4,037 | 0.31 / 0.42 | 1.89 |
| laneMixB, third mixed offer | 1,070 | 16,571 | 1.14 / 1.69 | 1.06 |

## Repeated work on one destination

Each offer has one ranked query case. In the third mixed offer of the
[reverse routing order](parallel-diagnosis.md), the busiest cluster of
multi-call selected arrivals contained 561 of the 563 selected requests
in a 3,820 ms span. Form clusters by cutting a gap over 500 ms between
successive multi-call arrivals. Use the first largest by count. The 561
requests alone accumulated 16.25 connection-seconds and 26.57 Normal
permit-seconds. The span measures arrival times, so some work can finish
outside it. The first, second and last mixed offers each had at most seven
multi-call selected requests in total. The traces cannot identify a
particular home, invalidation or checkpoint.

For perspective, the 60 s paidHandoffA2 offer at 1,000/s used 3.042 writer
slots and returned 3,161 timely writes with both publications in time.
At this aggregate price 100/s requires 5.77 of four dedicated connections.
Even deleting all multi-call Detail work could cover only 18% of that
1.77-slot gap if connections were transferable. Separate pools cannot
exchange those slots. Judge a change by its effect on repeated disclosure,
then check whole mixed traffic and the same-original publication bounds
before crediting more capacity.

## One late Links checkpoint

The [mounted test](../../../services/kernel/test/semantic/book-card-publication-store.test.ts)
warms a Book with one public label, word count and Concept. Commit one
harmless position in its home without running Links. Compare the complete
anonymous body each time. A malformed interval must withhold the body,
as must a pending order-key walk after a title edit. Run only that home's
Links receipt and require the edited label before Book-card publication.

| Variant on C | Warm under delay | New language under delay | Repeat that language | Warm after progress |
| --- | ---: | ---: | ---: | ---: |
| Original | 17, 15, 15 | — | — | 1 |
| Always include the suffix probe | 1 | 4 | 1 | 1 |
| Reopen only after a matching delay | 2 | 4 | 2 | 1 |

Counts include every mounted SQL statement. The original repeated the full
read even after proving a harmless interval because the uncovered original
could neither reuse nor publish its body. These constructed observations
establish a cause of repeated work. They do not identify the historical
burst.

Measure the two prepared point statements separately from the mounted
checks, on one connection with the same two points. With all inputs
current, 20 alternating rounds of 16 calls, omitting the first two rounds,
gave upper medians of 286 µs for the original and 317 µs for the combined
query. Both used five custom and 315 generic plans. In a second comparison,
rotate three variants over 21 rounds of 16 calls, discard the first three,
and report the same upper median of per-round elapsed time per call.

| C, µs | Original | Combined | Conditional |
| --- | ---: | ---: | ---: |
| Current | 318 | 357 | 318 |
| Delayed | 286 | 362 | 668 |

The original delayed probe returns an uncovered point. Its cost excludes
all subsequent reconstruction. The conditional delayed figure includes both
SQL calls on one connection. As a sensitivity check, the combined query
saves 306 µs on delayed probes and adds 39 µs on current ones. Weighting
these medians suggests a crossover at 39 / (39 + 306) or 11.3% delayed
probes. The traces do not establish that frequency.

The point timings exclude checkout, scheduling, permission, validation
and HTTP delivery. Compare total calls and useful responses in a fresh
mixed run before inferring any increase in capacity.

## Reproduction

Run from `models` with the private returned series under `E`.

```sh
python3 -B -m doctest detail_span.py
python3 -B detail_span.py paidHandoffA2="$E/paidHandoffA2/data" \
  pricedThreadA="$E/pricedThreadA/data" listenerSpreadA="$E/listenerSpreadA/data" \
  allocationA="$E/allocationA/data" laneMixB="$E/laneMixB/data" > detail_span.csv
```

## How much reconstruction follows a new original?

On A at `367ae57e3a92a`, run 105 signed creations/s first, then four
40 s offers of 1,050/s. Hold all seven receivers between the completed
setup barrier and release in the middle two offers. Keep four listeners,
16 foreground sessions, four writers and 18 worker sessions. Verify
[receiver progress](models/origin_work.csv) from the counters inside
that interval. Keep every physical original in the delivery denominator.
The hold deliberately fails delivery. It prices the cost of an outstanding
interval and cannot qualify the service.

| Receivers | Timely Detail / Search / Create per second | Births within 15 s / total | Holder calls | Holder planning / execution seconds | Sequential home tuples read |
| --- | ---: | ---: | ---: | ---: | ---: |
| Running | 745.75 / 130.05 / 66.90 | 2,693 / 2,693 | 127 | 1.76 / 0.35 | 1,503,442 |
| Held | 554.35 / 94.05 / 75.20 | 36 / 3,022 | 6,921 | 54.69 / 12.31 | 58,511,370 |
| Held | 567.50 / 108.90 / 82.42 | 53 / 3,310 | 7,389 | 63.99 / 11.67 | 62,787,585 |
| Running | 781.52 / 146.40 / 78.22 | 3,142 / 3,142 | 181 | 2.03 / 0.43 | 1,970,437 |

The first running offer missed one arrival. The [scored windows](models/window_service.csv)
also include every late request and refusal. The [statement prices](models/detail_lag.csv)
cover the whole observation. Sequential reads of the home table are totals
across statements. Do not assign them to the holder from correlation.
The forty-second holds change publication work and CPU contention as
well as the age of the interval.

On B, create a second public Book on the same home with the same keyword
and a different title. Leave just its birth uncovered. The first read
of the original paid five statements and the next two paid six each.
All three returned the same body as before the birth. Each subsequent
visit opened two point observations but went on to rebuild the holder.
The warm path rejected the entire interval for containing a Links event.
The cold path could already rule out a change to this particular holder.

Reproduce the accounting with `python3 -B models/detail_lag.py debtPriceA="$E/debtPriceA/data"`
from this directory. Require both statement shapes, the same owner and
query identifier at both endpoints, continuous plan counters and the
same offer and release checks as the receiver experiment.

### Hold the same-home birth after changing the test of relevance

Repeat the three reads on C at `484f7538c1648`. The first paid five
statements and both repeats paid two. No repeat reconstructed a holder
or its display targets. All three bodies matched the previous observation.
The single Link receipt was still outstanding and read its one envelope
after these visits. The ordinary proof then returned to one statement.
See the [case](../../../services/kernel/test/semantic/book-card-publication-store.test.ts)
for the shared keyword, interval corruption and subsequent title change.

For the cold statement, submit the same captured singleton 32 times
on one leased connection in a read-only snapshot. Record the automatic
plan counts before running EXPLAIN. On B with the inline constant
cardinality there were 32 custom plans and zero generic ones. On C with
the [materialized input](../../../services/kernel/src/semantic/book-detail-compact.ts)
there were five custom and 27 generic. Under the two forced controls on
C the per-call clocks were 4.76 ms for custom and 0.77 ms for generic.
Only the diagnostic transaction forces a plan. The product lets the
planner choose. These are separate machines and cache histories.

The same C snapshot shape for a display target showed a different
problem. It scanned 4,096 homes before one keyed lookup. At most four
distinct targets enter that [statement](../../../services/kernel/src/semantic/book-detail-display.ts).
Bind the unique active, unmoved home to each target. Preserve the
independent Access observation and clock for every visitor.

### Test the changed proof under a held checkpoint

Repeat the receiver experiment as `debtFixA` at `484f7538c1648` on A,
including the same 105/s opening. This run includes the two proof
changes and predates the change to display target lookup. Worker
and disclosure fixes also intervened. The [windows](models/window_service.csv)
cannot isolate the effect of any one change.

| Receivers | Timely Detail / Search / Create per second | Both by 15 s / born | Holder calls | Custom / generic | Holder planning / execution seconds |
| --- | ---: | ---: | ---: | ---: | ---: |
| Running | 744.62 / 120.42 / 58.85 | 2,368 / 2,368 | 106 | 40 / 66 | 1.02 / 0.57 |
| Held | 689.75 / 122.58 / 86.33 | 1 / 3,466 | 6,348 | 82 / 6,266 | 2.50 / 9.04 |
| Held | 737.52 / 138.15 / 88.47 | 11 / 3,554 | 3,834 | 0 / 3,834 | 1.45 / 5.98 |
| Running | 773.40 / 143.82 / 62.90 | 2,530 / 2,530 | 144 | 4 / 140 | 0.36 / 0.28 |

One arrival was missed in the first running window. In the two held
windows [planning](models/detail_lag.csv) fell from 118.68 s to 3.95 s,
including the effect of fewer calls. There were still 10,182 holder
constructions. A shared observation can have several delayed members.
The proof covers one, requires a complete bounded suffix, and rejects
changes it cannot exclude. The running offers paid little for this
particular shape even before this change. Neither running window improved
the measured rate of timely creation over the earlier series. Retain the
bounded proof for read isolation and charge all other work to the
[creation model](creation-service.md).
