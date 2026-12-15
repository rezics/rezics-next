# What an earlier Book card can buy

The [public rank contract](../../../services/kernel/src/search/README.md#public-book-rank-publication)
keeps two separate disclosures. A complete publication needs the visitor's signed Next.
On a [full final interval](../../../services/kernel/src/search/discovery-current.ts)
First already examines the membership of one additional Book.
[The presentation reader](../../../services/kernel/src/search/book-card-opening.ts)
validates Summary and List only for delivered Books. Could First close one more card,
keep a digest and let the exact Next avoid that last presentation check?

## Maximum addressable work

[LeadA](parallel-diagnosis.md#when-earlier-replacement-repeats-the-expensive-read)
and the earlier HomeA run used single-predicate journeys with two winners, one per page.
The [reducer](models/search_lookahead.py) uses the listener and publication checks in
[listener overlap](listener-overlap.md). It partitions by HTTP arrival, keeping the
complete charge for the visit even if it finishes later. Search totals include both
page roles, probes, failed work and rank calls. A heavy read here is a successful
visit outside publication reuse with at least 30 observed SQL calls. This isolates
the ordinary long paths from short visits and from followers whose grant and
connection were paid by a peer. It does not establish ownership of a particular PIT.

| [Minute](models/search_lookahead.csv) | Heavy First | Heavy Next | Next with seal | Search PG | Sealing Next PG | Sealing Next Normal |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| HomeA at 1,000/s | 78 | 93 | 62 | 2.94 | 0.184 | 0.129 |
| LeadA A | 76 | 103 | 62 | 3.27 | 0.203 | 0.312 |
| LeadA B | 95 | 113 | 67 | 3.30 | 0.207 | 0.288 |
| LeadA B | 127 | 175 | 104 | 3.19 | 0.266 | 0.341 |
| LeadA A | 59 | 70 | 48 | 2.89 | 0.133 | 0.137 |

PG and Normal are occupied connection and permit seconds per offered second.
All 281 observed seals in LeadA occurred on heavy Next visits. Those visits paid
10,226 of 95,287 Search SQL calls, 6.39% of Search PG time and 5.32% of Search
Normal time. Deleting their **entire** cost would save 0.202 connections and
0.269 permits on average. Even deleting all 461 heavy Next visits would save
only 0.314 connections and 0.492 permits. These bounds apply to direct work
in the selected classes under fixed arrivals. They exclude any secondary
change in opening churn, grouping or refusal.

An earlier check must pay for speculative Firsts. For a projection with 357
full First checks and 281 successful uses, a saving of `S` per use repays
an extra cost of `F` per check only if `F < 0.787 × S` in the same resource.
Visits and seals are counts, without any join by private rank identity. A later
miss, cancellation or expiry can spend the check without producing a seal.
The 573 successful Firsts in the third arm outside reuse with zero PG charge
included 448 with no SQL call and 125 with one. Of these 573, 494 spent more
than 500 ms. Their latency cannot be priced as 573 independent card reads.

## Direct price at the mounted reader

On B, run `mxo9vvug-b4583f58` measured stock serving at `c066b20a76135`
in the [mounted Book case](../../../services/kernel/test/search/book-word-filter-http.test.ts).
The case passed with a temporary timing observer and twelve extra pairs. Each
First opened a PIT and each signed Next completed a seal with the two expected
Books in order. The First and Next means were 90.63 and 55.68 ms. All three
candidate checks ran on every Next.

| Next statement | Mean ms |
| --- | ---: |
| `semantic_book_summary_closing_with_access_v1` | 1.741 |
| `semantic_list_input_guarded_with_access_v1` | 0.878 |
| `semantic_list_scalar_close_v1` | 1.448 |

These three calls used 4.07 ms on average, 7.30% of Next or 2.78% of the pair.
Transferring that amount directly to 281 uses in 240 seconds would save 0.0048
occupied connections. Even transferring their 11.86% share of summed Next query
time to the whole sealing visit's PG charge would save only 0.024 connections.
Both estimates give First its extra work for free. B measured a single permit
in an isolated test. Its query clock and the production listener's lease meter
differ. Neither calculation forecasts queue relief on A.

Keep ordinary lookahead. It leaves no undisclosed card in the listener. A
digest from an earlier First would still require the native card on Next and
fresh checks on its ranking, selected terms, authority, owners, current inputs
and figures. The extra work would fall on First before its continuation can
even be issued. No change in response time or capacity is claimed for an
unrun alternative.

## Reproduction

From this directory, use sealed capacity results with the listener cost observer.
The CSV contains counts and timings only.

```sh
python3 -B -m doctest models/search_lookahead.py
python3 -B models/search_lookahead.py homeA=HOME_DATA leadA=LEAD_DATA
```

To repeat the B measurement, extend the existing `send` in the mounted case
locally. After the two groups of returning visitors and before the Create
replay, use the distinct-title form with limit one, omit the optional
properties list and send each First immediately followed by its own Next.
For each `i` from two through seven, use languages `[zh-Hant, en]` then
`[zh-Hant]`, indexed by `j` from zero. Set `kindPage.limit` to
`1 + ((7i + j) mod 8)` for separate request bindings. Require exact combined
hits and no further cursor. In the existing query observer, time each
dispatch to promise settlement using `performance.now()`. Keep only static
statement names and durations. In the twelve successfully opened and sealed
pairs the observer saw 444 calls on First and 324 on Next. The three Next
statements above took 48.80 of 411.44 summed query milliseconds.
