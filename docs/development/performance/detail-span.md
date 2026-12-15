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
columns empty. All three arms retain the independently recorded listener work.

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

Run from `models` with the private returned series under `E`.

```sh
python3 -B -m doctest detail_span.py
python3 -B detail_span.py paidHandoffA2="$E/paidHandoffA2/data" \
  pricedThreadA="$E/pricedThreadA/data" listenerSpreadA="$E/listenerSpreadA/data" \
  allocationA="$E/allocationA/data" laneMixB="$E/laneMixB/data" > detail_span.csv
```
