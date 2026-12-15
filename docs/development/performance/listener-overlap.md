# Detail refusals during Book Search

At 1,000 scheduled actions/s, the four listeners in `listenerSpreadA` returned
11,287 primary Detail refusals in 60 s. The [shared Normal queue](../../../services/kernel/src/http/admission.ts)
has its own limit independent of the ordinary connection pool. The [public Detail reader](../../../services/kernel/src/semantic/book-detail-publication.ts)
already shares the physical observation. Only 323 of 39,315 successful primary
and result-selected requests paid for more than one SQL call.

| Series | Listeners | Timely primary / complete Search / Create per s | Detail PG / Normal | Search PG / Normal |
| --- | ---: | ---: | ---: | ---: |
| pricedThreadA | 2 | 710.85 / 136.25 / 42.50 | 2.05 / 3.61 | 3.61 / 4.86 |
| listenerSpreadA | 4 | 561.65 / 93.55 / 36.72 | 2.20 / 3.58 | 3.81 / 10.66 |
| allocationA | 2 | 712.15 / 137.78 / 42.43 | 1.87 / 4.16 | 5.73 / 5.91 |

The first two runs split 16 HTTP connections 8/4/4 between ordinary reads,
Search and writes. Four listeners leave one Search connection and eight
Normal permits per listener. Their build also shared pending Search checkouts
across page roles. [allocationA](parallel-creation.md)
used 4/6/6. These comparisons do not isolate listener count.

## How much can cheaper Detail buy?

The [trace reduction](models/listener_overlap.csv) charges visits starting in
each offer, including failures and time after the offer. PG and Normal slots
are recorded lease and grant milliseconds divided by offer milliseconds.
Search includes probes. Detail includes both primary reads and visits carrying
the result credit. A visit with zero direct SQL can still use shared work.
The [timely rates and publication floor](models/window_service.py) count
whole journeys separately.

At four listeners, divide all charged primary milliseconds by primary HTTP 200s
and multiply by 750/s. Add the corresponding cost at 150/s for result-selected
Detail. With unchanged prices (`target_pg`, `target_normal`) that needs 3.04
of eight connections and 4.94 of 32 permits on average. Only 5,837 credit-bearing
requests reached Detail. Even recovering all 224 failures there adds at most
3.73 Search completions/s at fixed arrivals. First and Next must also improve.
Separate pools cannot lend freed ordinary connections to Search. The mixed
traces contain no per-route CPU measurement. For scale, halving the older
`groupedA` isolated Detail price at 900/s would save roughly 0.47 listener
and 0.41 PostgreSQL cores, using [0.76 listener](models/window_service.csv)
and [0.66 PostgreSQL](models/capacity_service.csv) at 727.4/s with 40 sessions.

## Evidence of contention

For a Search visit spanning `[a, b]` with exactly one recorded Normal grant
of duration `m`, count only the interior `[b - m + 2, a + m - 2]` in ms.
It lies inside every possible placement of that grant assuming consistent
clocks within the rounding allowance. Ignore empty intervals and re-entry.
At each same-listener primary HTTP 200, test its arrival instant. For a 503
under 2 ms with its own recorded Normal entry queue-full refusal (`quick`),
require the whole refusal inside the interval. Count a visit once per condition.

On four listeners, a Search grant lasting at least 100 ms covered 8,506/10,294
quick refusals (82.6%) against 14,704/33,702 successful starts (43.6%).
Search without a recorded session reuse (`remaining`, including probes and
failures) covered 61.5% and 28.4%. The two conditions can overlap. No event
identifies every queue occupant or assigns causality.

The [public rank reader](../../../services/kernel/src/search/README.md#public-book-rank-publication)
allows one visitor to start a replacement in the final second. Of 318 First
visits reporting a PIT opening, 247 started inside another such visit on
the same listener, leaving 5 ms at either edge. PIT lifetimes are unknown.
Of those 247, 94 succeeded. Removing even all 43.59 connection-seconds
would save 0.73 slots. At the observed 3.81 slots for 93.55 completed journeys/s,
150/s needs 6.11 slots. To fit four, the price must fall from 40.76 to
26.67 ms per completed journey. That means saving 1.32 of the observed
slots at 93.55/s. A change must also reduce other charges.

For each Next reporting a seal, choose the latest same-listener successful
PIT-bearing First starting within the preceding 5,005 ms and finishing by
Next arrival plus 5 ms. Measure First arrival to Next return. Report the
number paired and nearest-rank median and p90 in ms. This optimistic proxy
can reuse a First. No execution identifiers or actual sealing times are
available. It cannot establish the age of a particular cut. On four listeners
96/118 pairs exceeded 1 s and eight exceeded 2 s. Median and p90 were
1,469 and 1,972 ms.

## Measure the serving thread

The process clock includes every isolate and support thread. A busy event loop
can delay the next database reply even when the process has spare cores.
The instrumented listener samples its own
[thread](https://man7.org/linux/man-pages/man5/proc_pid_task.5.html) using
[Linux scheduler statistics](https://docs.kernel.org/scheduler/sched-stats.html#proc-pid-schedstat)
every 500 ms and at both ends of service. Each observation holds wall time in
milliseconds, CPU nanoseconds, runnable waiting nanoseconds and timeslices.
An absent counter file or excess samples leaves an unavailable series.
An unchanged run queue counter gives no evidence of zero scheduling delay.
These counters exclude the time sleeping on a remote reply.

Run `python3 -B models/parallel_service.py schedulers series=PATH` here with
the returned capacity directory. Compare actual role counts per listener.
The reducer uses the nearest samples and retains the clock errors. A clock
gap over 1.5 s at either boundary or a counter reset invalidates the price.
Keep the full process and machine counters. A smaller active thread charge
can coexist with higher work elsewhere.

## Transfer and next comparison

On B, the four 30 s `laneMixB` offers used two listeners at 1,000/s. In
repair width order 16/4/4/16, overlapping First visits fell from 72/88 to
27/43, 15/35 and 9/27. Pairs above 1 s fell from 32/52 to 10/42, 0/33 and
3/27. Primary throughput rose from 702.57 to 746.27/s at the same outer
width. In the third offer, long grants covered only 7/76 quick refusals
and 1,934/22,403 successful starts. Load and order matter.

Compare a one-second and a two-second replacement lead in both orders on
the same revision, resources and traffic. Preserve the original five-second
expiry, signed return, independent disclosure and full publication gates.
Reject the hypothesis if overlapping starts fall without lower total Search
charges and more timely primary and complete ranked visits, or if writes
or publication regress.

Run the [reducer](models/listener_overlap.py) from `models` with `E` pointing
to the private series directory. It accepts a single query case per offer.
Append `control=/path/to/data candidate=/path/to/data` for additional series.

```sh
python3 -B -m unittest test_listener_overlap
python3 -B listener_overlap.py pricedThreadA="$E/pricedThreadA/data" \
  listenerSpreadA="$E/listenerSpreadA/data" allocationA="$E/allocationA/data" \
  laneMixB="$E/laneMixB/data" > listener_overlap.csv
```
