# Capacity and measurement

[Runtime performance index](README.md) · [Acceptance workload](../../goals/performance.md#acceptance)

## Book version closeout, 2026-12-06

This closeout covers the ordinary Book path on `codex/rezics-performance`. Exact title, keyword and word-count search, ranked continuation, current Detail, and durable Create with ordinary publication remain the acceptance unit. The full mixed acceptance is open. The capacity estimates below use existing measurements on previous builds.

### Committed changes and qualification

| Change | Source and evidence |
| --- | --- |
| Current Book Detail and Search card | `7e574b5be6e29` reuses same-snapshot visibility for public Detail. `320e4d7dddf24` reduced a representative Detail control from 46 to 44 SQL reads. `90370d1331808` gives Summary and List one anonymous permission preparation while keeping separate current decisions at disclosure. |
| Exact Book Search entrance and rank wait | `6c3d53eb17bd4` reads both opening gates in one SQL statement and keeps terminal reauthorization. `0177eb456deca` reduces an empty Review population admission probe from two observations to one. Actual Review pages still reobserve. `d3230f9c6c503` can yield a bounded normal permit during signed rank transport and reacquire it before continuing. |
| Ordinary publication | `9ffc4500f133e` removes a duplicate Account read when repairing a cold page. `3c79b7ff123e9` restricts publication checks to the exact home keys. The cold Book enrollment fix was published on `dev` as `52d16418df567`. |
| HTTP normal admission | `40d15c0ea0adf` on Origin `dev` and `c37b8f3e2c35e` on Performance retain the configured normal queue limit. Configuration and Admission behavior passed focused checks. The separate mounted startup control timed out while analyzing SQL. |
| Book Create contention | `9a0729ba29c38` can yield the normal permit during retry backoff after Core closes the failed native attempt. The next attempt waits for readmission before fresh authorization. The original deadline and durable receipt behavior still apply. Six focused tests with 30 assertions cover real rollback, same-home work during backoff, expiry, bounded readmission and byte-equal ordinary HTTP replay. |

### Previous complete measurement and planning envelope

On December 6, managed A run `mxbobbzj-d603f3f3` measured `caf16f9ab34ca` with 12 logical CPUs, an 11-core shared quota, one HTTP listener, 32 normal permits, 40 HTTP database sessions and one ordinary publisher. The uninstrumented 20-second arm opened with six Books and ended with 43 after the timed window and drain. At 250 offered original actions/s in a 75% Detail, 15% Search, 10% Create mix, **1,834 originals completed in the window (91.7/s)**.

| Measured outcome | Count or rate |
| --- | ---: |
| Correct standalone Details | 1,789, or 89.45/s |
| Complete exact Search journeys with continuation and Detail | 14, or 0.70/s |
| Independently audited durable Create acknowledgements | 31, or 1.55/s |
| Search originals reaching an exact first HTTP page in 200 ms | 0 of 750 |
| Failed original actions | 3,167 of 5,001 dispatched |

One acknowledged publication probe reached ordinary Subject Search in 1.716 s and Discovery in 11.631 s. Its replay was refused under load. The listener main thread ran for 97.84% of the sampled interior. A separate instrumented arm attributed 141.58 normal permit-seconds to 77 fully admitted Create requests that ultimately returned 503, equal to 22.1% of the window's normal permit budget. In that same arm, 44 successful Creates audited through drain had a median 1.314 s from request start to the receipt statement and 48 ms from that statement to acknowledgement. Those two medians describe successful requests. The failing requests have no equivalent stage breakdown. [Managed run receipt](../../../.temp/neon-performance-audit/before-neon-evidence/book-mixed-a-resume-2026-12-06/managed-faithful-mixed.log#L146) · [Focused backoff and HTTP replay checks](../../../.temp/neon-performance-audit/before-neon-evidence/book-mixed-a-resume-2026-12-06/closeout-book-create-backoff-final.log)

For a single-host pilot, the following planning scenarios reserve more than half of the corresponding saturated completion rate. Use them independently. They are workload assumptions for sizing a pilot, with service quality and sustained operation still unqualified.

| Pilot workload | Assumed requests or journeys per active user | Approximate simultaneously active users |
| --- | --- | ---: |
| Mainly public Detail, 20–40 Details/s | One Detail every 10 seconds | 200–400 |
| Search-led, 0.17–0.33 complete Search journeys/s | One exact Search journey every minute | 10–20 |
| Same Search budget with longer reading time | One exact Search journey every five minutes | 50–100 |

The older restored catalogue contained **7,271 Subjects and 28,207 fact rows** on PostgreSQL with the serving index. The current Book measurement used the much smaller controlled corpus above. A tentative initial data budget is **about 5,000 Subjects and 20,000 facts** at a comparable mix and record shape. Index term frequency, renderable relation fanout, edit rates, retained generations and rebuilds can change the envelope. Current mixed service at 100,000 or one million Books remains unqualified. The 1,639/s and roughly 2,100/s figures describe conditional design ceilings. [Historical restored catalogue](#reusing-the-populated-fixture-on-the-861-migration-branch) · [Conditional design ceilings](feasible-design.md#single-host-sensitivity-at-3000-useful-requestss)

### Post-merge mixed diagnostic

Managed A run `mxbv9hr6-eb4c2467` measured `893008175033` with the same 250 offered originals/s, 20-second mix,
single listener, 32 normal permits and 40 HTTP database sessions. PostgreSQL durability was enabled. Both ordinary
publication lanes and the ordered Search reference were ready before the native HTTP arm opened with six Books.
The fixture used independently seeded identities, so the earlier 91.7/s result serves as context for this run.

| Native HTTP outcome | In the window |
| --- | ---: |
| Correct standalone Details | 1,693 |
| Complete ordered Search journeys with continuation and Detail | 6 |
| Independently audited durable Create acknowledgements | 52 |
| Total completed originals | **1,751 (87.55/s)** |
| Exact first Search page within 200 ms | 0 of 750 |

The issuer dispatched 5,001 originals. There were 3,186 HTTP 503 failures, 64 late completions and zero wrong
results reported by the issuer. One acknowledged publication probe reached Subject Search in 4.219 s and
Discovery in 5.462 s. Its replay was refused under load. The listener main thread ran for 99.41% of the 19.649 s
sampled interior. The separate observed arm attributed 49.23 permit-seconds to 167 Create requests with a positive
permit hold that returned 503. The three arms opened at different catalogue sizes and are diagnostic samples.
The next listener comparison needs restored equivalent catalogues, the same binary and fixed aggregate caps. Score
the full Search journey, independent durable acknowledgements and replay, and both publication lanes together.
[Managed run log](../../../.temp/neon-performance-audit/integrated-a-mixed-durable.log#L146) ·
[HTTP and native evidence](../../../.temp/neon-performance-audit/a-mixed-durable-result/native-http/mixed.json)

### Listener comparison preflight

The earlier two-listener diagnostic established that both processes received traffic. Its 85.1 and 92.0
completed originals/s came from successive populations, with the second arm also recording longer visibility
lags. It cannot identify a listener-count effect. Reuse the launcher and exact issuer. Give the two arms
independent copies of the same private PostgreSQL seed captured before publication. Start one publisher per arm
with a fresh OpenSearch prefix. The check runner has no snapshot repository, and a newly built index has
different physical identity. Verify both ordinary lanes, the six positive and negative index controls, empty
opening repair queues and the same ordered Search and full Detail digest before starting traffic.

Hold the total at 32 normal permits, 40 HTTP data sessions, two health sessions, four bearer permits and 32
wait slots. Split the ingress reservation budget while preserving the per-request ceiling. Run with PostgreSQL
durability enabled. Stop the comparison on a fixture mismatch or failed durable replay audit. Credit a topology
gain only when correct completions improve and neither publication lane loses its freshness bound.

### Matched listener topology diagnostic

Managed A run `mxbyi0a2-fb6d95fe` compared one and two instrumented HTTP listeners on application revision
`e8d23b5260182` with the same diagnostic overlay. Each arm restored the same six Book and 100 actor seed,
rebuilt both ordinary publication lanes with one publisher and verified zero opening backlog and identical
ordered Search and Detail reference bytes. Both arms held the caps above. The 42 tested HTTP database
sessions were assigned as 42 (one listener) or 21 + 21 (two listeners). Each listener received Detail,
Search and Create traffic in the two-listener arm. Neither arm refused a body reservation.
The first arm reached parity 303 seconds after seed capture, including restore, ordinary publication,
listener startup and reference verification.

| Correct in the 20-second window at 250 offered originals/s | One listener | Two listeners |
| --- | ---: | ---: |
| Standalone Detail | 1,660 | 1,487 |
| Ordered Search with continuation and Detail | 5 | 53 |
| Native-audited durable Create | 22 | 31 |
| Total | **1,687 (84.35/s)** | **1,571 (78.55/s)** |
| First Search page within 200 ms | 0 | 0 |

There were 3,245 and 3,380 HTTP 503 failures, respectively, and zero wrong results reported by the issuer.
The first arm refused both replay probes, and the second refused its one replay probe. Both publication
lanes observed each acknowledged probe. The first arm had two observations and the second had one.
This pair establishes a useful route-level tradeoff: two listeners completed more Search journeys and
durable Creates, with fewer Details and 6.9% fewer completed originals in aggregate. A two-listener
default and a capacity increase remain unqualified. This is one controlled comparison, with reverse-order
and sustained acceptance still open.
[Managed run](../../../.temp/neon-performance-audit/book-topology-matched.log#L137) ·
[One-listener issuer](../../../.temp/neon-performance-audit/book-topology-matched-result/1-http/mixed.json) ·
[Two-listener issuer](../../../.temp/neon-performance-audit/book-topology-matched-result/2-http/mixed.json) ·
[Diagnostic overlay](../../../.temp/neon-performance-audit/book-topology-harness/source-overlay.patch)

### Admission queue work

The normal, reserved and bearer lanes share one waiting budget. Normal service rotates among
Subject Search, Subject Create and the other mounted native operations, preserving FIFO within
each class. At saturation the newest eligible waiter in a longer normal class can yield its
waiting slot to a shorter class. Active permits and funded returns stay with their jobs.
Reserved and bearer service keep their own FIFO order.
In the earlier shared-FIFO local paired Bun run, the median CPU for 1,800 full 32-slot queue waves fell from 81.31 to
76.67 ms over eight samples per arm. Each wave matched all outcomes, including middle cancellation
and newest bearer displacement. This prices the queue in isolation. The mounted admission and
yield suites cover saturation, independent health capacity, deadlines and reserved return.
[Admission tests](../../../services/kernel/test/admission.test.ts)

## Ingress limits for the fixed mixed comparison

The frozen 1,000/s × 20 s and 1,050/s × 60 s issuer inputs have conservative cumulative body-reservation bounds of 577,022 B and 1,703,818 B respectively, conditional on the exact encoded Content-Length reaching Bun. Each bound includes all timed arrivals, setup and both publication probes, even if every reservation stays outstanding on a single listener. Both fit the 47,535,576 B minimum per listener on the comparison layout. A POST with absent length reserves 1 MiB before normal admission, so the 32 normal permits cannot establish this bound. The portable probe on the installed body class records actual attempted and held high-water marks and refusals per process. The historical A receipts did not record this ingress fact. [Source, workload calculations and observer](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/release-integration/mixed-body-bound/README.md)

## Why the later full mixed window refused work

The registered 20-second run at `ffb3ea7f0941` delivered 81.95 requests/s meeting the recorded route checks at 1,000 offered. Its Search check used the pre-run rank file. Stable order during publication has separate evidence requirements. [Historical rank scope](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/release-integration/rank-reference-origin/release-verifier.md#rank-stability-while-new-books-publish) Its single HTTP process had all 32 normal permits occupied at every one of 20 in-window samples. Over a 19.116 s interval the release counter charged 606.29 permit-seconds for 4,793 releases, averaging **126.5 ms per released acquisition** and 31.72 occupied permits on that basis. The pinned Detail and Search routes each acquire at least once. A fresh successful Create acquires for the rate-limit preflight and again for the handler. Detail and Search can release a permit and reacquire it, and the measurement also includes independent probes and unsuccessful work. Releases crossing either end also have boundary effects. The 13,135 permit refusals over this interval and the overloads at the route over the whole 20 seconds have different denominators. [Native admission, pool and route counters](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/joint-grade/system-demand.md)

The interior host sample interval accounted for 100.37 CPU-seconds executing and 98.71 idle out of 200.35 across 12 online logical CPUs. All seven enclosed sample intervals were between 45.39% and 56.12% executing. The HTTP data pool had 30–36 sessions leased out of 40 with zero sampled pool waiters. In nine database samples, 16–24 HTTP sessions were idle in transaction and awaiting a client command. These observations rule out continuous machine-wide CPU saturation over the sampled interior. They leave open a saturated listener thread, application scheduling, I/O elsewhere in a request and their combinations. Neither CPU samples nor pool samples allocate wall time to an individual route. [Counter cuts, thread coverage and sampling limits](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/joint-grade/system-demand.json)

At the requested arrival rates define `d,s,c` as cumulative normal permit-ms per correct original of each route and `F` as all remaining permit-ms/s, counting each release once through drain. Stable service with 32 permits requires `750d + 150s + 100c + F < 32,000` with headroom. At 1,000 correct originals/s the saturation boundary is 32 cumulative permit-ms per original including failed work. The source-level minimum of 1,100 normal acquisitions/s gives 29.09 ms per acquisition with no other demand, or 23.27 ms when reserving 20% of permits. Extra acquisitions tighten the latter bounds. These are averages over the target mix. The aggregate 126.5 ms per release from the overloaded historical mix does not identify the slow acquisition in a successful request. Shortening the client-to-server work while the permit is held can improve this bound. An increase in connections alone does not recover an occupied permit. A minimal discriminating trace joins permit acquisitions to the original route and pairs listener-thread running and runnable time with the existing lease boundaries during full occupancy. [Pinned normal-entry ownership](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/joint-grade/admission-bound.md) The published CPU and admission counters establish the symptom without attributing its cause to a particular SQL index or partition layout.

A measurement-only adapter now attributes grants to opaque per-process request IDs at the normal Kernel handle boundary. In an in-process exercise the real Admission class distinguished overlapping callers, release and reacquire around a wait, queued time, refused and unfinished work, and the two Create grants. It can also sample main-thread execution and runnable delay. A synthetic handler established the accounting mechanics. A signed mixed run with complete request and listener-thread evidence is still required to apportion real residence. [Adapter, source pins and checked cases](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/joint-grade/per-original/README.md)

### Distinguishing sustainable throughput from the last arrivals

The scorer requires an end timestamp strictly before the end of the same empty-start arrival window. On the prospective 20,000-request uniform plan, the last Detail, Search and Create have only 1, 6 and 4 ms left respectively. A hypothetical service returning every exact response after a fixed 10 ms with no queuing would serve 1,000/s at steady state and score **999.50/s** here. In the later A run, only 69 additional requests succeeded after cutoff. Including them gives 1,708 successes on 19,997 dispatches, still far below the target. The boundary matters for a near-floor result. It cannot explain the present gap. [Actual scorer](../../../scripts/performance/mixed-api.js) · [Deterministic counterexample](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/joint-grade/window-cut.json) · [Registered route result](/home/edge/projects/rezics/rezics-next/.temp/latency-goal/dev-mixed-general-read/evidence/full-detail-1000/mixed-1000/result.json)

For an industry-comparable **additional** sustained measure, run the fixed-arrival mix through a warm middle interval with arrivals continuing past both boundaries. Count unique correct completions and route rates there. Track every original by arrival cohort through its deadline, with drops, errors, late completions, in-flight count and oldest backlog by route and publisher. Repeat windows to detect persistent growth. Retain the empty-start result as its own product observation. An after-drain count divided by the issuing interval alone would let an unstable queue masquerade as capacity. [k6 constant-arrival scheduling](https://grafana.com/docs/k6/latest/using-k6/scenarios/executors/constant-arrival-rate/) · [Existing acceptance workload](../../goals/performance.md#acceptance)

## Registered and installed HTTP listeners

The registered Create comparison divided 32 normal permits and 40 data sessions among four HTTP listener processes on one address. Its launcher, admission and replica allocator match the individual file digests recovered from the run. The frozen control `726361026119`, public reader `73a00d140e0` and combined candidate `8172263ef291` each start one listener from the ordinary server entry even when given the old four-process environment. One pool of 40 has a different retry-gate domain, event loop and admission queue from four pools of ten. A new one-process comparison remains useful under its actual topology. For a comparison against the four-listener result, use identical launch code in both arms and observe the live listener PIDs, pool sizes and normal limits in the timed interval. [Archived source and counter reconciliation](../../../.temp/handoffs/serving-acceptance-2026-11-30/create-entry/historical-throughput/permit-overlap.md) · [Matched launch patch](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/release-integration/http-replica-pair/mount.json)

There is a quantitative consequence for Search. During 20 seconds at 150 offered/s the four HTTP processes together used at least 53.07 process CPU-seconds in the foreground arm and 51.89 in the ordinary arm. A single event loop has at most 20 CPU-seconds in that interval. If more than 37.69% or 38.55%, respectively, of the corresponding lower bound were unchanged synchronous main-thread work, one loop would already run out of CPU on that historical Search workload alone. The process counters include helper threads and unsuccessful requests. The fractions are discriminators for a measured main-thread share, and give no throughput prediction for a new release. [Per-arm CPU enclosures](../../../.temp/handoffs/serving-acceptance-2026-11-30/public-search-service/window-work/result.json)

The restored listener option uses Linux `SO_REUSEPORT`. Each listener still owns its local admission state. The old allocator conserves permits and connections, but floors each local ingress-body budget at the largest accepted route. With four listeners and the installed archive upload limit, that floor can exceed the single-listener aggregate byte budget by at least 53,128,112 bytes. Preserve the per-request limit and account for the aggregate explicitly before adopting this diagnostic as a general release. A weighted host-wide reservation released on request completion and worker exit is one way to conserve bytes. Its worker coordination costs need measurement. [Bun cluster implementation pattern](https://bun.com/guides/http/cluster) · [NGINX shared limit accounting](https://nginx.org/en/docs/http/ngx_http_limit_conn_module.html) · [Common launch source](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/release-integration/http-replica-pair/topology.patch)

## Physical PostgreSQL pool attribution

A registered Subject rebuild produced 3,020 apparent Worker pools in the original process
observer. A single sample summed to 29,280 physical connections against PostgreSQL's limit of
100. The observer keyed its map by the JavaScript receiver of `connect` and attached another
pair of event listeners to each new receiver. Borrowed receivers can share the same physical
pool and events. The Worker telemetry alone wrote 360,642,561 uncompressed bytes in 1,102
samples. Historical Worker pool sums from this observer require independent verification.
Its instrumentation overhead also affects the interpretation of measured service time.

A native control used two independently constructed pools and three PostgreSQL backend PIDs.
After 1,088 queries through new borrowed receivers, the old observer reported 2,179 physical
connections, 1,089 leases and 1,089 release listeners on the first pool. The corrected observer
reported three physical connections across two pools, one lease and one release listener on the
first pool. PostgreSQL confirmed the same three backend PIDs for both arms. Ending both pools
removed them from subsequent samples. This control measures the observer's perturbation in
isolation. It cannot retrospectively correct application latencies from other workloads.

## Model

For each resource, compute demand separately: `required occupancy = sum(arrival rate × mean resource seconds per useful operation)`.
Compare CPU-seconds with reserved cores, foreground permit-seconds with admission slots, database session-seconds
with the usable pool, and index grant-seconds with the worker budget. Never add these demands to each other.
For a complete resource budget include the cost of rejected, retried and background work. A near-zero database
checkout wait does not rule out exhaustion of the upstream request permits, and an occupied database connection
does not necessarily consume CPU. Latency critical path is the longest dependency path, not the sum of parallel
spans. Rate stability additionally requires the index service rate to cover durable arrival rate: over a comparable
interval, backlog growth is arrivals minus completions. Report oldest age and visibility, not just queue length.

| Historical observation                                                                                                           | Conditional implication, not a current ceiling                                                                                                                                                    |
| -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Registered low-load foreground CPU cost: 14.3 / 138.5 / 52.0 ms per correct Detail / Search / Create.                            | Target 750 / 150 / 100 per second: `10.73 + 20.78 + 5.20 ≈ 36.7` cores before background, on a 12-CPU test budget. Search is 15% of target requests but about 57% of extrapolated foreground CPU. |
| Separate low-loss foreground permit samples: 20.57 / 208.25 / 111.49 ms per useful operation.                                    | Same target implies about 57.8 occupied permits against 32. Different resource and cohort than the CPU estimate.                                                                                  |
| In one high Search-only baseline: 31.84/32 mean occupied request permits, 0.063 ms PostgreSQL checkout, 352 ms mean permit hold. | Removing checkout wait alone cannot materially fix that run. Reduce work under the permit before raising it.                                                                                      |
| Registered 350/s staged-list mixed pair: 168.10 → 226.90 correct/s; active-index backlog growth 3.87 → 8.91 Books/s.             | Faster foreground admits more durable work. A bigger backlog can coexist with faster requests. This pair does not pass capacity/freshness acceptance.                                             |

Two checks kept the roadmap from chasing false wins. On a separate 350/s matched pair, an experimental
versioned Global selector improved foreground from 173.15 to 211.30 correct/s, while index backlog growth
increased from 5.14 to 8.93 Books/s. A trial of two named prepared statements against the staged-list source
instead moved 226.90 to 222.05 correct/s and missed the joint route gate. Neither is a whole-system fix;
keep the control and judge the same foreground and index outcomes together.

Use these for prioritization, not as a hardware sizing promise or a comparison across different load windows.
Repeat the component cost calculation on current integrated source. Include error-path counts; do not use the
latency distribution of only successful requests to hide timeouts and rejections.

## Acceptance recipe

- Freeze source revision, schema, serving index generation, fixture IDs and permissions, worker configuration,
  offered traffic and physical caps. Describe differences and exclude readiness/setup failures from A/B scoring.
- Foreground: capture ordered full results, facets/count confidence, continuations, denials, retries, scheduled and
  actual requests, route p95/p99, CPU/permit/transaction time and all wrong, late or failed results.
- Background: capture durable create rate, apply/checkpoint rate, backlog slope and age, and write-to-public
  visibility. Do not conflate source commit, indexing acknowledgment and searchable visibility.
- Use a short paired run, reverse order if cache or thermal effects could dominate, then the existing fixed-arrival
  mixed acceptance. For targeted growth proofs vary relevant input size and unrelated data independently.
- Traces should correlate the same request or event through asynchronous boundaries. Split queue wait, grant hold,
  SQL execution, lock wait, COMMIT, bulk dispatch and verified visibility. Use interval union for overlapping spans.
  Keep a control that must fail when the claimed fix is removed.

[Google SRE: Handling Overload](https://sre.google/sre-book/handling-overload/) explains why raw QPS is a poor
resource proxy and why work classes and bounded rejection matter. [Dapper](https://research.google/pubs/dapper-a-large-scale-distributed-systems-tracing-infrastructure/)
is the model for sampled cross-boundary tracing. [The Tail at Scale](https://research.google/pubs/the-tail-at-scale/)
explains why growing fanout magnifies tail exposure. These practices support measurement and bounded admission;
they do not justify hedging saturated work or serving unauthorized stale data.

## Counterfactual: can a single route fix capacity?

Apply the model to the historical low-load estimates above, keeping the other routes unchanged.
This is a falsifiable planning constraint, not a measured limit on the current build.

- **CPU:** even if Search cost nothing, Detail and Create alone require
  `750 × 0.0143 + 100 × 0.0520 = 15.925` cores at the target mix, above the 12-core quota
  before background work. A Search-only optimization cannot make that cost vector fit. Even with
  zero Search and zero worker cost, the other two routes together would have to lose at least 24.6%
  of their weighted CPU demand. If Create alone stayed at 52 ms of CPU, Detail could use at most
  9.07 ms of CPU per correct response before allocating anything to Search or workers.
- **Foreground permits:** at the sampled holds, unchanged Detail and Create occupy about
  26.58 of 32 permits. That leaves at most 36.15 ms of mean hold per useful Search operation at
  150/s, requiring an 82.6% reduction from 208.25 ms, with no reserve for variation, rejects
  or retries. A smaller Search improvement can be useful, but does not close this gap by itself.
- **Indexing:** when the same active generation receives one required birth per target Create,
  100 creates/s requires at least 100 such settlements/s over the steady interval. Count distinct
  generation births and settlements, not delivery attempts. Returning a durable receipt earlier
  cannot certify this independent budget.

Re-estimate the route cost vector on the same exact candidate and admitted hardware before committing
to a broader trial. Attribute foreground CPU by route and charge ordinary workers separately; compare
the measured combined budget with the component prediction. For Search, identify which Access and
Semantic stages are on the dependency path versus parallel work, and preserve whole-query FINAL and
the full response oracle. PostgreSQL's
[`pg_stat_statements`](https://www.postgresql.org/docs/16/pgstatstatements.html) provides per-statement
planning and elapsed execution statistics, not service CPU attribution or request critical-path time.
A reduction in SQL elapsed time, or better rejection behavior per
[Google SRE: Handling Overload](https://sre.google/sre-book/handling-overload/), cannot count as
capacity acceptance without the fixed-arrival correct responses and stable, timely index visibility.

## First all-arrival 100 ms reference

The registered A reference restored 7,271 Subjects, the same serving indices and the ordinary worker.
Four HTTP processes received the 75:15:10 open-loop mix at 350/s for 20 seconds. The 72 original
titles yielded 144 ordered preflight responses, and 144 Detail digests matched the preceding
registered reference. k6 dispatched all 7,001 issued iterations, including one boundary iteration
beyond the planned 7,000. The under-100 ms count requires a semantically correct response before
the end of the load window.

| Operation | Offered | Correct in window | Correct in window under 100 ms | p95 of successful responses (ms) |
| --- | ---: | ---: | ---: | ---: |
| Subject detail | 5,251 | 2,518 | 62 | 671 |
| Original-title Search | 1,050 | 256 | 0 | 1,271 |
| Book creation | 700 | 154 | 0 | 1,751 |

The window delivered 146.40 correct responses/s. It also produced 4,009 HTTP 503s and 64 late
successes. Wrong results, unissued slots and unfinished requests each counted zero. The in-load
index probe saw one new Book after 2,089 ms. Its other three creations failed. The physical workload
recorded 167 unique commits. Over the sampled interval, births and active-index settlements ran
at 7.94 and 5.59 Books/s. Foreground DB checkout and hold averaged 0.170 and 22.529 ms.
Worker checkout and hold averaged 10.933 and 13.320 ms. All three route budget gates failed.

## Fixed database budget and strict 1,000/s reference

On registered host A the restored 7,271-Subject fixture, four HTTP processes, ordinary indexing
worker and 8 GiB run limit were held fixed. The same 72 raw titles passed the anonymous and
signed-in ranked preflight. All 144 Detail digests matched between restores. PostgreSQL kept
synchronous commit, fsync, full-page writes and 100 maximum connections. The 350/s comparison
ran 512 MiB shared buffers first and 128 MiB second. In a previous pair the larger setting had
improved all three successful route tails. That gain did not repeat in the reversed order.

| Shared buffers | Correct/s | Successful p95 in ms, Detail / Search / Create | 503 | Client backend relation reads / writes per second | Active index births / settlements per second |
| --- | ---: | --- | ---: | --- | --- |
| 128 MiB | 165.25 | 558 / 1,323 / 1,519 | 3,645 | 1,795 / 485 | 10.60 / 7.23 |
| 512 MiB | 159.40 | 591 / 1,283 / 1,643 | 3,757 | 940 / 0 | 9.74 / 6.46 |

The relation counters include pages supplied by the operating-system cache. Fewer shared-buffer
misses and fewer client-backend writes did not establish a service-wide capacity improvement.

A separate restore used the 128 MiB reference for a 20-second open-loop run at 1,000/s with
the 75:15:10 mix. It passed the same 144 ranked preflights and 144 Detail comparisons. k6 sent
20,001 iterations for 20,000 planned slots. Of those, 3,905 completed correctly inside the
window, 16,031 received HTTP 503 and 65 correct responses finished late. Wrong results,
unissued slots and unfinished requests each counted zero. Only 20 correct responses met
the 100 ms budget across the entire offered population.

| Route | Offered | Correct in window | Correct in window under 100 ms | Successful p95 (ms) |
| --- | ---: | ---: | ---: | ---: |
| Detail | 15,001 | 3,633 | 20 | 534 |
| Original-title Search | 3,000 | 188 | 0 | 1,277 |
| Book creation | 2,000 | 84 | 0 | 1,447 |

PostgreSQL contained 87 distinct new Books from the load after drain. All four additional in-load
visibility probe creations failed, so there is no commit-to-search latency estimate for that
window. Sampled births and settlements were 4.26 and 4.04 Books/s. Mean foreground data checkout
and hold times were 0.126 and 21.754 ms. Worker checkout and hold averaged 4.393 and 10.215 ms.

For native requests starting inside the window, the 32 normal execution permits were held for
442.37 aggregate seconds by successful Details, 144.74 by successful Searches and 52.52 by
successful Book creations, counting work through drain. Failed Books held another 4.61 aggregate
seconds. Failed Details and Searches in this sample acquired zero normal permits. These server
figures include probe traffic and use a different cohort from k6. They identify the admission
boundary and which work occupied it. They do not assign permit time to one SQL query. This run
used the frozen service reference. It does not measure subsequent local dev changes.

## Ordinary exposure reads under the same mixed load

The registered repeat restored the same 7,271 Subjects and engine snapshot with the same worker and
connection budgets. It applied the two service files from `afef4ff09b5` to the frozen reference.
Both runs passed 144 original-title ranked preflights and 144 complete Detail digest checks. During
these two windows k6 checked the complete Search order and current expected-hit evidence, Detail's
Subject ID, and Book creation. Full Detail bodies were checked before load. The later workload in
`40a6cc3261e` also checks the full anonymous Detail body on each request during scored acceptance.

| Frozen service | Correct in window/s | Successful p95 in ms, Detail / Search / Create | Correct in window under 100 ms, Detail / Search / Create | 503 / 409 / late successes | Distinct durable load Books |
| --- | ---: | --- | --- | --- | ---: |
| Reference | 195.25 | 534 / 1,277 / 1,447 | 20/15,001 · 0/3,000 · 0/2,000 | 16,031 / 0 / 65 | 87 |
| Ordinary exposure change | 188.95 | 599 / 1,421 / 1,365 | 35/15,001 · 0/3,000 · 0/2,000 | 16,157 / 1 / 64 | 96 |

All 20,001 arrivals were dispatched and settled in each run, including drain. On the changed
service one of four in-load visibility probes committed and became searchable after 2,340 ms.
The other three failed to create. The reference had four failed probe creates. Sampled active
generation backlog increased by 0.22/0.27 Books/s. Mean foreground PostgreSQL checkout/hold was
0.126/21.754 ms and 0.116/22.158 ms, respectively. This pair shows no improvement in aggregate
mixed service. The separately measured management-page improvement remains scoped to that route.

## Full Detail validation during concurrent traffic

The registered A run restored the same snapshot and service with the ordinary exposure change.
The issuer sent the same 72 original titles and used the independent complete anonymous Detail
digests for the `zh-Hant,en` language preference on every successful Detail response. It also
checked Search ranking during load. All 144 preflight ranks and 144 preflight Detail digests
matched the frozen reference. The previous in-load Detail check used the ID and omitted the
language header, so the two windows cannot isolate a service improvement.

| Route | Offered | Correct within the 20 s window | Correct within the window under 100 ms | Successful p95 (ms) |
| --- | ---: | ---: | ---: | ---: |
| Detail | 15,000 | 4,043 | 123 | 479 |
| Original-title Search | 3,000 | 238 | 0 | 1,209 |
| Book creation | 2,000 | 95 | 0 | 1,227 |

Of 20,000 planned arrivals, 4,376 completed correctly in the window (218.80/s). There were
15,558 HTTP 503s, one HTTP 409, 64 late successes and one undispatched slot. Zero completed
responses failed the content checks. PostgreSQL contained 97 distinct load Books after drain.
All four additional in-load visibility probe creates failed, leaving visibility latency unmeasured.
During the sampled 18.55 s, births and active-index settlements ran at 4.80 and 4.47 Books/s.
Foreground checkout and hold averaged 0.095 and 18.808 ms. Worker checkout and hold averaged
5.735 and 10.878 ms. Of the 503s, 15,554 reported overload. All three latency gates failed.

### Why the full request is slow

The four A listeners each averaged at least 7.84 occupied normal permits out of eight. Jobs completely contained within the 20-second window accounted for 31.61 of the 32 permits. The client recorded 10,903 Detail, 2,752 Search and 1,899 Create overload responses. Four other Create responses account for the remaining HTTP 503s. Zero responses were classified as `semantic_not_ready`. [Scored client responses](../../../.temp/latency-goal/strict-1000-full-detail/mixed-score.json) · [Per-request permit intervals](../../../.temp/handoffs/rezics-serving-model-2026-11-28/hour-joint/critical-path.json)

| Correct route | Mean occupied permit-ms in this window | Permits implied at target if the same price persists |
| --- | ---: | ---: |
| Complete Detail | 104.35 | 78.26 at 750/s |
| Ranked Search | 651.05 | 97.66 at 150/s |
| Durable Create | 491.57 | 49.16 at 100/s |

These are occupied lifetimes, including waiting after acquisition. Applying the observed per-route prices to the target 75/15/10 mix requires 225.08 permits if those prices persist. Contention can change all three prices. At 1,000/s, a 32-permit machine must average less than 32 permit-ms per original including failures and probes. Counting prompt overload replies as completed work would hide the missing capacity. [Amazon's goodput measurement](https://aws.amazon.com/builders-library/using-load-shedding-to-avoid-overload/) · [Google SRE on overload and queues](https://sre.google/sre-book/addressing-cascading-failures/)

An independent single-client Search comparison establishes work inside the API. Its reverse control issued 13,388 PostgreSQL commands for 72 original titles, about 186 per complete page including transaction commands. Mean wall time was 318.48 ms, with at least one PostgreSQL command outstanding for a mean 267.4 ms and an engine request outstanding for a mean 22.6 ms. Intervals across resources can overlap. An 11-hit trace separately shows twelve sweeps of the same eleven identities through Rating and Library, including both original and terminal mapping reads. The atomic PIT handoff reduced reverse-pass mean HTTP time to 298.67 ms with equivalent pages. This is a verified local route improvement. The full mixed A result still needs a matched candidate build. [Measured route comparison](read-paths.md#transfer-of-an-adopted-mixed-discovery-pit) · [Source owner and repeated keys](../../../.temp/handoffs/rezics-serving-model-2026-11-28/discovery-joint-serving-decision.md)

Detail has a different physical bill. Its entry opens the current Subject, checks link progress, resolves versioned facts and their Sources, and reads the public summary under its own observation. A separate warm local 72-title comparison measured 5.232 ms per complete stock HTTP response and 4.875 database borrows. Bypassing three term-related scans saved a mean 0.094 CPU-ms over 576 matched pairs. It did not establish the required reduction. The registered 104.35 ms is normal-permit occupancy under mixed load on A. The local HTTP and CPU values cannot be subtracted from it to assign a contention cost. [Complete GET prices](../../../.temp/handoffs/rezics-serving-model-2026-11-28/hour-joint/enrollment/owned-term-projection/result.md) · [Subject reader](../../../services/kernel/src/semantic/subject-reading-application.ts)

### Logical routing and native table partitions

Kernel assigns the high 12 bits of each 16-bit route to one of 4,096 logical homes. Home order and independent consumer checkpoints are part of the contract. At published revision `e89369e8deb` the canonical Subject, fact and outbox DDL uses ordinary PostgreSQL tables with leading keyed indexes. A native range split has been proposed for cross-home SSI conflicts on shared index pages. It cannot split the v2 ordered digest row selected by `partition_no % 64` or remove the same-home commit dependency. A 40/s hot home must hold its true serial resource for less than 25 ms per original on average. [Routing](../../../services/kernel/README.md) · [Native range candidate and its limits](../../../.temp/handoffs/rezics-serving-model-2026-11-28/p3-birth-order-and-materialization.md) · [PostgreSQL partition pruning](https://www.postgresql.org/docs/19/ddl-partitioning.html)

A selective ordinary B-tree can bound an unrelated population by its leading key and a narrow range. The current alias reader visits one active slot, capped at 32 factual positions, even when the Subject has many older revisions. For arbitrary ranked Search, the last unexamined candidate may be the only displayable one. Unless an eligibility index or a safe full-order bound excludes it, exact results still require the remaining work. At one trillion distinct stored Subject rows the 16-byte UUID column alone occupies 16 TB before row overhead and indexes. A throughput claim must bound addressed partitions, cold pages, returned bytes, writer fanout and device service under concurrent writes. [Alias constraint and owner](../../../.temp/handoffs/rezics-serving-model-2026-11-28/hour-joint/enrollment/owned-alias-index/decision.md) · [PostgreSQL multicolumn indexes](https://www.postgresql.org/docs/19/indexes-multicolumn.html) · [Lucene block-score upper bounds](https://github.com/apache/lucene/blob/releases/lucene/10.6.0/lucene/core/src/java/org/apache/lucene/search/WANDScorer.java)

### Integrated Kernel with ordinary Worker at 150 arrivals per second

Registered machine A restored 7,271 Subjects and the same ready physical index. The Kernel,
Auth, packages and workload sources matched all 11,147 tracked input files in `cf64fd0f3bf`.
The previous commit's Kernel could not restart against the existing Global grant installation.
It exited on a duplicate installation marker before serving traffic. The integrated restart
reused all four original installations and their grant counts. The native issuer provided
220 actors. One HTTP process served the committed entry point with 32 normal permits and a
40-connection foreground pool. The Worker pool had ten connections. PostgreSQL used 128 MB
shared buffers, synchronous commit, fsync and full-page writes. The earlier four-process
frozen run is a separate topology.

All 144 raw-title preflight reads passed the independent order and evidence checks. The
anonymous Detail bodies matched their complete frozen reference. k6 offered the 75/15/10
mix for 20 seconds. It sent 3,001 arrivals and dropped none. The seven responses within
100 ms were all Detail responses.

| Operation | Offered | Correct in window | Correct/s | Successful p95 (ms) | Late correct | HTTP 503 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Detail | 2,251 | 1,189 | 59.45 | 992 | 52 | 1,010 |
| Search | 450 | 11 | 0.55 | 1,995 | 13 | 426 |
| Create | 300 | 63 | 3.15 | 1,421 | 2 | 235 |

There were 1,263 correct completions in the window, 67 correct after the window, 1,671
unavailable responses and zero wrong results. All 65 acknowledged load Books had distinct
durable Subject IDs. Of the 426 failed Searches, 298 reported overload and 128 reported
index readiness. The HTTP process's admission counters over 20.104 seconds recorded an
average of 30.02 occupied normal permits and 148.78 ms wait per admitted normal stage.
Foreground pool checkout averaged 0.327 ms and connection hold averaged 27.825 ms.
Worker checkout and hold averaged 0.527 and 5.646 ms. Nine in-window PostgreSQL samples
observed no blocked locks. These stage counts include nested operations.

During load a separate acknowledged Book took 20,931 ms to appear in a correct search.
The probe made 31 searches, including 29 unavailable responses and one successful empty
result. The active-generation checkpoint census at 19.5 seconds showed 64 births and
63 settlements. After drain it reached 67 of 67 across the observed cohort including probes.
Checkpoint settlement and public search visibility are separate measurements. Three new
post-load Books took 970/944/1,020 ms from ack to a successful ordinary search, and
942/900/959 ms to a successful Discovery search. These small probe counts establish
individual observations only.

### Per-request ownership on the same 150/s workload

The second run used the serving source in `29f78b7e59d` on registered A with the preceding
snapshot, issuer, process count, PG and admission limits, ordinary Worker, and durability
settings. All 11,147 transferred inputs matched the candidate revision. The complete Detail
digests and both passes of all 72 original-title Search preflights passed before load.

| Operation | Offered | Correct in window, before / after | Correct/s, before / after | Successful p95 in ms, before / after | HTTP 503, before / after |
| --- | ---: | --- | --- | --- | --- |
| Detail | 2,251 | 1,189 / 1,208 | 59.45 / 60.40 | 992 / 1,068 | 1,010 / 996 |
| Search | 450 | 11 / 91 | 0.55 / 4.55 | 1,995 / 1,989 | 426 / 346 |
| Create | 300 | 63 / 84 | 3.15 / 4.20 | 1,421 / 1,439 | 235 / 212 |

The candidate dispatched all 3,001 arrivals. It completed 1,383 correctly in the 20-second
window (69.15/s), with 64 late successes, 1,554 HTTP 503s and zero wrong results. PostgreSQL
contained 88 distinct acknowledged load Books. Seventeen Detail arrivals met the 100 ms
budget. No Search or Create did. Search readiness failures fell from 128 to 53 and overload
responses from 298 to 293. These are single windows for each source.

Using the nearest pool samples to the two window boundaries in both runs, mean normal
admission wait was 153.0/146.6 ms. Foreground PostgreSQL checkout was 0.324/0.140 ms and hold
was 28.03/28.32 ms. Worker checkout was 0.523/1.008 ms and hold was 5.61/5.50 ms. The normal
stage occupied 31.32/31.25 of 32 permits on average. At 19.7 s the active generation reported
85 settlements for 86 births in the candidate run and reached 90/90 after drain. Its in-load
probe waited 20,883 ms for public visibility and received 17 unavailable responses before the
first successful Search. Three post-load Books appeared in ordinary Search after 938, 1,029 and
1,055 ms, and in Discovery after 904, 941 and 1,047 ms. The original 1,000/s acceptance and
the individual 100 ms targets remain open.

## Published population read under the registered mixed workload

On the same registered A snapshot and 20-second, 150-arrival/s workload as the per-request
PIT ownership control, the first read candidate (1ac54a05b99) served 75.75 correct requests/s
in-window versus 69.15. Both scheduled and dispatched 3,001 arrivals, returned zero wrong
representations, and completed 64 correct responses after the window. The 503 count fell from
1,554 to 1,422. The independent under-load Book became visible after 20,555 ms and 20 readiness
or overload responses, versus 20,883 ms in the control. The three post-load mixed Discovery
probes measured 759/757/794 ms. PostgreSQL durability, the 32 normal permits and the Worker
remained enabled in both arms.

| Operation | Control correct/s | Candidate correct/s | Control success p95 ms | Candidate success p95 ms |
| --- | ---: | ---: | ---: | ---: |
| Detail | 60.40 | 63.80 | 1,067.9 | 995.1 |
| Search | 4.55 | 7.75 | 1,988.7 | 1,919.1 |
| Create | 4.20 | 4.20 | 1,439.3 | 1,626.5 |

The Search readiness 503 count fell from 53 to 13. The candidate still returned 269 Search
overload responses and committed 91 unique Books, versus 88 in the control. This comparison
predates the additional stock-schema retained-parent compatibility and missing-census checks.
The registered fixture includes older installed database state, so its readiness does not
substitute for the stock-function and freshly migrated database proofs in read-paths.md.

### Final published reader on registered A

The Kernel tree at `bab799855fc` is byte-identical to the measured `ffb3ea7f094`.
Each 20-second window started from a fresh restore of the same registered fixture.
Both passed 144 full Detail-body samples and two passes of the 72 original Search
titles against the independent physical order. There was one HTTP process, 32 normal
permits, 40 foreground database connections and ten Worker connections.

| Offered/s | Operation | Offered | Correct in window/s | Successful p95 ms | Correct within 100 ms | HTTP 503 |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 150 | Detail | 2,251 | 64.10 | 907.0 | 7 | 921 |
| 150 | Search | 450 | 7.75 | 1,883.8 | 0 | 284 |
| 150 | Create | 300 | 3.70 | 1,411.4 | 0 | 221 |
| 1,000 | Detail | 15,001 | 77.80 | 968.0 | 0 | 13,387 |
| 1,000 | Search | 3,000 | 3.10 | 1,972.7 | 0 | 2,926 |
| 1,000 | Create | 2,000 | 1.05 | 1,196.3 | 0 | 1,976 |

At 150/s, 1,511 arrivals completed correctly in the window (75.55/s). Of 3,001 scheduled
arrivals, 1,426 returned 503 and 64 completed correctly after the window. At 1,000/s,
1,639 of 20,001 scheduled arrivals met the recorded route checks in the window (81.95/s). Four
were undispatched, 18,289 returned 503 and 69 completed correctly after the window.
The driver classified zero returned responses as wrong in either window. PostgreSQL contained 79 and 24 unique load Books.
One separate acknowledged Book in each window took 20,380 and 20,141 ms to appear
in public Search, with 26 and 65 prior unavailable responses. The 1,000/s post-load
Discovery probes took 845, 737 and 780 ms.

Normal permits averaged 31.72/31.66 occupied at 150/1,000 per second, with mean wait
138.17/125.90 ms per admitted stage. Foreground PostgreSQL checkout averaged
0.094/0.200 ms, hold 30.50/37.70 ms and occupancy 32.55/33.72. Worker checkout
averaged 0.628/0.094 ms and hold 4.85/5.50 ms. At 1,000/s the active generation
moved from 1/1 to 23/23 settled/born over 18.83 s, and reached 26/26 after drain,
including probes. This measures settlement under the admitted birth rate.
The public read/write latency and throughput targets failed.

### Restored schema and attribution

The portable ancestor of the registered data contained 47 applied migration versions
absent from the measured source. Running forward migrations installs missing versions
and can leave alternate indexes and functions in place. The highest cumulative
foreground SQL in the earlier mixed reader window spent 9.19 s across 780 Review cut
reads. On the portable restore, the committed predicate checked for any unfinished
work, while the installed partial index covered a narrower predicate. With zero pending
and 36,501 completed rows, a root read scanned those 36,501 rows and hit 1,783 shared
blocks. On the same rows, using the original committed index reduced median execution
from 6.128 to 0.078 ms over seven samples per arm. The index used one shared block.
The committed reader found a real pending row and observed its subsequent rollback.
The two additional home sets of sizes 3 and 32 took median 0.139 and 0.232 ms.

These mixed windows describe the restored deployment. The schema discrepancy limits
attribution to the stock database. A populated fixture can also have an enabled native
identity-birth guard that a freshly migrated, uninitialized database has yet to install.
The [capacity fixture check](../../../scripts/performance/README.md) compares a prepared
reference against the restored database and checks the source migration set. On an
isolated PostgreSQL instance it accepted a data-only change and rejected a changed
index predicate, an extra migration and a missing migration.

### Reusing the populated fixture on the 861-migration branch

The 72-title replay on `ee93e0da191` can use the physical PostgreSQL archive created by the historical native schema alignment. Its sealed compressed size is 1,147,185,858 bytes. The producer was `dev-mixed-cbcaf706/aligned-physical-fixture.py` and its output was `schema-proof/physical/kernel-base.tar.zst`. The original 894-migration archive takes a different forward path. It retains 43 extra versions after applying this branch. [Sealed physical restore and archived schema](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/canonical/active.json) · [Original donor refusal](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/migrated-stock/rezics_joint_stock_20261130-grade.json)

A local PostgreSQL 19rc1 restore reproduced the full 852-migration reference. All 852 shared migration files were byte-identical to this branch. The ordinary Kernel migrator applied the nine additions to an independent database clone. A clean database received the current migrations, native identity bootstrap and the same PostgreSQL instrumentation. The repository verifier returned identical complete migration and schema digests for both. The populated database retained 7,271 Subjects, 28,207 fact rows, the active identity birth guard, fsync and synchronous commits. [Migration source comparison](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/canonical/transition.json) · [Preparation](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/canonical/qualification/progress.json) · [Populated schema](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/canonical/qualification/current_archive.json) · [Independent reference](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/canonical/qualification/current_reference.json)

The original OpenSearch 3.9.0 archive opened green on a disconnected local node. The serving Subject and Discovery aliases each pointed to their respective generation 3. The current PostgreSQL verifier accepted the Subject alias's physical target with its live native publication and coverage. That receipt identifies the Source routing fingerprint. Use the measured HTTP and worker deployment's routing-key fingerprint for the separate runtime comparison described in the workload instructions. Both services, the public response oracles, ordinary publication and the mixed issuer must participate in the performance measurement. [Physical aliases](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/restored-engine-metadata.json) · [Subject publication receipt](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/canonical/qualification/archive_with_subject_target.json) · [Workload instructions](../../../scripts/performance/README.md)

All 111 distinct Semantic identities in the 72 original ranked pages resolved to the expected holder kinds in the populated current schema. A keyed comparison against the original archive matched their native multisets across the eleven listed relations, including 1,273 revisions, 873 facts and 33 outbound-link rows. The public Detail fixture contains the 72 original responses and a separate anonymous capture of the additional 39 identities. These checks grade catalogue integrity. Native score order and mixed throughput require their own endpoint receipts. [Native catalogue comparison](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/canonical/qualification/semantic-lineage.json) · [Additional public entities](../../../.temp/handoffs/serving-acceptance-2026-11-30/frozen-detail/wire/public-rank-detail-expansion/result-cached/grade.json)

On the same qualified 861-migration database, the current anonymous Detail route returned HTTP 200 for all 111 distinct Subjects. Each complete response matched the expected bytes, ID and kind, and every response carried a verified anonymous session. The original 72 Subjects cover nine kinds, including 14 Books. The additional 39 matched independently captured historical response bodies. This run grades the public response. The separate four-replica Detail run completed 666 requests in its first 0.96-second window and 1,435 in its subsequent warm 1.8-second window. [Current response grade](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/canonical/current-public-detail/result-runtime-preload/grade.json) · [Four-replica setup and both intervals](public-detail-batching.md#four-local-http-pools)

### Isolated reads with the prepared source schema

The 7,271-Subject physical restore was reconciled against the native DDL of the
measured Kernel. Its 852 migration versions and the schema digest matched an
independently migrated database with the production identity guard installed.
The search engine retained its original physical index. No application data was
reimported. Two passes of the 72 original titles returned 144 correct results
against the complete independent order and current match evidence. Forward and
reverse median/p95 were 83.67/111.78 and 72.60/90.78 ms. PostgreSQL command
counts were 10,506 and 10,503, with zero client-backend WAL fsyncs on both passes.
Six additional shapes matched all twelve expected first and continuation pages,
including empty and exhausted results. These are sequential reader observations.

### Mixed reads and writes after schema qualification

On registered A, Kernel `bab799855fc` restored 7,271 Subjects, the serving physical
indices and the ordinary worker. The 852 source migrations and prepared DDL matched
after reverting 51 extra migrations in the disposable registered restore. Both
72-title passes matched the independent order and expected evidence, and both
72-Detail passes matched the full public bodies before load. The 20-second window
scheduled and dispatched all 3,001 arrivals at 150/s.

| Route | Offered | Correct in window | Correct/s | Successful p95 (ms) | Correct within 100 ms | Late success |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Full Detail | 2,251 | 1,317 | 65.85 | 914 | 0 | 44 |
| Discovery Search | 450 | 152 | 7.60 | 1,853.55 | 0 | 12 |
| Book creation | 300 | 84 | 4.20 | 1,632.15 | 0 | 8 |

The run returned 1,383 HTTP 503s and one HTTP 409. No response contained a wrong
result. PostgreSQL retained 92 unique load Books. Normal admissions averaged 131.84 ms
of wait and 138.59 ms of hold, with 31.29 of 32 permits occupied. Foreground
PostgreSQL checkout averaged 0.071 ms and hold averaged 31.41 ms. Worker checkout
averaged 1.10 ms and hold averaged 5.59 ms. At two observations 16.92 seconds apart,
the active generation moved from 2/2 to 73/74 settled/born. After drain it reached
94/94 including probes. The in-load public visibility probe timed out at 30 seconds.

For three subsequent independent Book creations, the create responses took 110, 108
and 100 ms. Discovery returned the new Books with current evidence 739, 734 and 689 ms
after the respective acknowledgements. Ordinary Subject text search with a Book
type filter returned `503 index_not_ready` throughout all three 30-second probes.
The physical observations found the new IDs in both the serving Subject and Discovery
indices. The public read path remained unavailable even after physical indexing.

In the SQL statistics interval surrounding the scored window and its drain, 129
grouped enrollment calls generated 132,886,241 WAL bytes. Table counters advanced
by 1,886 new home receipts and 18,860 new compiler-key memberships. Two bootstrap
rows were inserted. The retained shadow bootstrap had already enrolled all 4,096
homes at the opening. The grouped operation pins each fresh home under native
writer locks and creates a membership for each compiler key. The receipt counts
measure setup of registrations, and do not establish a per-Book WAL charge. The
foreground Discovery population statement used 3,673 ms across 343 calls. Statement
counters and sampled cluster WAL cover different intervals.

The next registered A restore ran `0bd75fe0fd9` with the same qualified schema,
physical inputs, 32 normal permits, pools, worker, durability, mix and 20-second
window. All 3,001 requests were dispatched. Both 72-title passes and both full
Detail preflight passes matched. The route results were:

| Route | Correct in window | Correct/s | Successful p95 (ms) | Correct within 100 ms | Late success |
| --- | ---: | ---: | ---: | ---: | ---: |
| Full Detail | 1,474 | 73.70 | 781.90 | 2 | 49 |
| Discovery Search | 194 | 9.70 | 1,689.70 | 0 | 13 |
| Book creation | 110 | 5.50 | 1,451.45 | 0 | 4 |

This single matched pair moved total correct throughput from 77.65 to 88.90/s.
The candidate recorded 1,157 HTTP 503s, zero wrong results or conflicts and 66
late successes. PostgreSQL retained 114 unique load Books. Normal admission wait
averaged 116.72 ms and hold averaged 123.24 ms, with 30.73 permits occupied.
Foreground checkout/hold averaged 0.035/27.03 ms and worker checkout/hold averaged
2.49/5.87 ms. The active generation went from 2/2 to 94/94 settled/born over
17.24 sampled seconds, and reached 116/116 after drain. The in-load visibility
probe still timed out at 30 seconds. Discovery found the three post-load Books at
647, 673 and 653 ms after their acknowledgements. All three ordinary Subject
probes still exhausted their 30-second windows with `index_not_ready`.

Across 17.31 sampled seconds inside this load window, the same 37 HTTP backends
among 45 observed generated 50,256 WAL records and 35,708,987 bytes. The ten worker
backends present throughout generated 113,650 records and 20,979,875 bytes. The
observer matched the application name, PID, backend start and statistics reset at
every sample. No Authority backend was sampled during that interval. Per-backend
WAL covers those sessions' activity and excludes HTTP backends that came or went.
The counters cannot identify individual reads or prove the terminal-reader share.

After all capacity and visibility observations, two new Books exercised the
[full-page boundary check](../../../scripts/performance/discovery-page-boundary.ts).
With one visible match and a one-hit limit the response contained that key, current
evidence and `next: null`. The foreground made zero committed row changes across
21 Search public-filter tables. After the second Book became visible, the same
first-page request returned the identical first key and a cursor, with 26 retained
row changes. Its continuation returned just the second Book and EOF, with 16 row
changes. The two Books each occurred once. This test used anonymous mixed Discovery
without a count leaf. There is no per-request certified-terminal fraction in the
mixed samples.

#### Ordinary Subject publication on the registered restore

The ordinary Subject 503s in both 150/s windows also occurred at one caller.
For the same durably created Book, the serving physical index contained the
expected ID and the Subject consumer had caught up. The native verifier for the
published population returned zero rows even with an adopted 4,096-home bootstrap.

On a disposable copy of the identical registered input, the verifier returned
the complete parent before reversing any migrations. Checking after each native
rollback located the first transition at `20261124012200`. Removing the privacy
observation triggers deliberately advances the four global repair authority
revisions. Each moved from zero to one, invalidating the earlier settlement's
continuity proof. The final restored migration inventory and native DDL matched
the independent reference while the parent remained unusable. The same
publication check passed on the serving physical alias of the separate prepared
7,271-Subject fixture. The verifier accepts a physical Subject target alongside
the schema reference. See [capacity workload setup](../../../scripts/performance/README.md).

The mixed numbers above measure those restored systems with the ordinary Subject
publication unavailable. A capacity result with both search families serving
requires a valid current publication plus public original-title and new-Book
observations on both families.

### Workflow ownership after restoring an older executable

On the registered 7,271-Subject database the ordinary worker copied 8,626
physical documents into Subject G2. Both generations reached the same summed
checkpoint position across 4,096 homes. G1 continued serving. G2 had a durable
population locator at revision 1 and its original unversioned
`search.publicPreparation` delivery remained enqueued. The process startup log
identified a different application version as latest. An unversioned DBOS
delivery can only be claimed by an executor running that application's latest
version. [DBOS client reference](https://docs.dbos.dev/typescript/reference/client)

The control preserved its PostgreSQL and OpenSearch volumes together. A separate
restore verified the same runtime schema and retained workflow. Selecting the
running version for this isolated application with `setLatestApplicationVersion`
let the worker claim the original input and create the G2 publication job. A
40.67-second worker-only interval advanced the Subject scan from home 677 to
876 and its durable job revision from 555 to 715. It issued 160 updates to the
publication frontier. The whole database recorded 6,930 commits and 1,105
DBOS operation-output inserts in the interval, including other worker activity.
The restore establishes how new durable work resumed. Capacity scoring still
requires a serving alias and both public Book observations.

For a restored workload, compare the running worker's actual application version
with `getLatestApplicationVersion` before waiting for new unversioned work.
For a deliberate rollback on a dedicated fixture, select its running version
through the SDK and observe the original input advance. Pinned historical
deliveries keep their own version. [DBOS workflow upgrade and rollback](https://docs.dbos.dev/typescript/tutorials/upgrading-workflows)


### Mixed traffic with a published ordinary Subject generation

Registered A recovered Subject generation 2 from its original publication job at durable
revision 21,996. It completed the physical verification and published the serving alias.
On the earlier executable, one of four unmodified Subject title searches still returned 503.
The next run preserved PostgreSQL and OpenSearch together after that publication and used
Kernel `e9032f5f952`. Its runtime schema and routing domain matched before and after startup.
It used the same 7,271 original Subjects, one HTTP process, 32 normal permits and the ordinary
worker with synchronous commits. All 144 anonymous and authenticated ordinary pages for the
72 original titles agreed with the independent physical order, membership, evidence and
continuation. The 144 mixed Discovery preflight pages also passed. One original title had a
different physical order from the older generation. The new oracle measured that generation
directly. The preflight also sampled 144 Detail bodies and matched all 72 anonymous digests.

The 20-second 75:15:10 run dispatched all 3,001 arrivals at 150/s. There were 1,301 correct
in-window completions (65.05/s), 65 late successes, 1,635 HTTP 503s and zero wrong results,
missed starts or unfinished calls. Three arrivals completed correctly within 100 ms.

| Route | Offered | Correct in window | Correct/s | Successful p95 (ms) | Correct within 100 ms | Late success |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Full Detail | 2,251 | 1,161 | 58.05 | 1,161 | 3 | 48 |
| Discovery Search | 450 | 78 | 3.90 | 1,989 | 0 | 13 |
| Book creation | 300 | 62 | 3.10 | 1,445.25 | 0 | 4 |

PostgreSQL retained 66 distinct load Books. During load, two independent probe creations
failed and one was acknowledged. That Book became searchable through ordinary Subject at
4,809 ms and Discovery at 5,212 ms after acknowledgment. The three subsequent independent
Books were visible at 704/794, 684/729 and 696/724 ms through ordinary/Discovery. Over the
17.54 seconds between the inner load samples, the active Discovery census advanced from
2 born and 1 settled to 52 born and 51 settled. Its final observation reached 68/68,
including probes. The previous 88.90/s result used a different serving publication with
ordinary lookup unavailable. These two windows do not isolate a throughput change.

Across 19.08 seconds of HTTP observations, normal admission wait/hold averaged 155.93/161.32
ms per grant and normal occupancy averaged 31.51 out of 32. The primary HTTP PostgreSQL
pool averaged 0.302 ms of checkout and 39.36 ms of hold. The Worker pool averaged 3.93 and
7.53 ms respectively. Fifteen HTTP backends present at all eight inner observations generated
10,027 WAL records and 9,204,084 bytes. Ten Worker backends generated 200,400 records and
155,769,845 bytes. Each backend comparison matched application, PID, start and reset.

In the separate SQL statistics interval surrounding the load and drain, the grouped home
enrollment statement ran 194 times, took 7,399 ms in aggregate and generated 194,511,374
WAL bytes. Table counters increased by four registrations, four read definitions, four
bootstraps, 2,990 home enrollment rows and 26,910 compiler-key memberships. During the three
post-load Book probes, the database-wide bootstrap count increased from 15,770 to 15,776,
and summed coverage advanced by 2,065 homes. Those probes performed creation, ordinary and
Discovery reads with the worker running. The aggregate does not distinguish which operation
created each registration or account for its future work.

Run `mx018b18-5cd69682` packaged the route, native, pool and visibility evidence and returned
the archive. The outer SSH command then lost its connection during slot cleanup and exited
255. These figures come from the completed workload's returned records.

#### Ordinary registration and the published read window

Three lock samples from the 150/s window identified the grouped enrollment writer
by PostgreSQL query ID `8485246982685363823`. In each sample a Kernel Worker
held the transaction and another Worker waited for the ascending home locks.
The observed waits were 25.6, 14.7 and 60.6 ms. The separate statement interval
recorded 194 group writes and 194 executions of the adoption SQL in
`adoptPublicFilterRegistrationBaselinePage`. Only ordinary Subject captures
without catalogue-wide coverage call that adoption function. The same interval
recorded 192 public preparation lease claims and 192 locator advances. The
retained shadow bootstrap stayed at 4,096 homes with the same verification
ordinal, 17,895. These counts identify the preparation path and sampled writer.
The statement aggregates omit parameters and cannot identify the four new
registrations, their individual triggers or how much of the WAL each generated.

Run `mx027xad-a3a81c9d` restored the same fully published physical snapshot
and kept the Kernel consumer stopped. One HTTP caller submitted all 72 original
titles through each Search representation both anonymously and with a native
bearer. Every page matched its independent native order. The bootstrap census
remained at 15,766 rows and 540,757 covered homes through authority startup and
the complete preflight. No existing bootstrap changed its state or either
enrollment frontier. All 72 anonymous complete Detail bodies matched the native
reference. Observed search p95 in ms was 163.0/129.2 for ordinary Subject and
189.5/189.2 for mixed Discovery, anonymous/authenticated respectively. Thus
even the read-only warm traffic missed the 100 ms target.

The subsequent k6 process failed at initialization because it looked for the
actor fixture inside its per-route output directory. It issued zero scored
requests. The corrected driver reads shared inputs from the root fixture
directory. All three generated route modules passed k6 initialization against
the captured rank references. This run supplies no route capacity or mixed
throughput comparison.

#### What triggers ordinary enrollment

Nine database-wide samples inside the published 150/s load spanned 20.092 seconds.
PostgreSQL generated 209,231,870 bytes of WAL, including 168,509,733 bytes of
full-page images (80.54%, 47,509 images). All nine samples had five completed
checkpoints and the same statistics reset. First changes to pages after an earlier
checkpoint can still produce images. In the longer statement interval covering load
and drain, the grouped enrollment writer dirtied 48,639 shared blocks. Its two
inserts use conflict-do-nothing. Its home generation update requires a complete
group of newly inserted enrollment receipts. Earlier locks on the heads are also
part of this operation. The archived statement sample omits returned rows, WAL
records and full-page images. The cluster image fraction cannot apportion that
statement's WAL.

A separate one-caller replay used Kernel `e9032f5f952` and the recovered
7,271-Subject generation 3 fixture. It drained two preexisting Subject partitions
and stopped indexing before issuing HTTP reads. There were 332 registrations and
15,755 bootstraps at the first read. A previously indexed original title reached
START and FINAL against the published parents through the ordinary Subject and
mixed Discovery endpoints on both attempts, without creating preparation work.

Before creating the Japanese and French visibility-probe Books, the unmodified
titles returned complete empty first pages. Ordinary Book search then passed its
type filter to the empty-result suggestion reader. It registered one native
suggestion definition for the Japanese prefix and two for the French prefixes.
Each definition captured nine compiler keys and advanced its own bootstrap from
0 to 15 homes on first use and from 15 to 30 on exact replay. The ordinary
ranking itself used the original 4,096-home parent. The same two titles through
mixed Discovery had no type filter. Their recovery reads went through the
published Global suggestion reader and produced no grouped enrollments. No Book
creation, catch-up or generation rebuild ran during these reads.

| Ordinary recovery request | Group statements | Returned home rows | WAL records | Full-page images | Statement WAL bytes |
| --- | ---: | ---: | ---: | ---: | ---: |
| Japanese, first registration | 1 | 15 | 654 | 316 | 1,374,580 |
| Japanese, same registration | 1 | 15 | 636 | 291 | 1,165,030 |
| French, first two registrations | 2 | 30 | 1,284 | 173 | 863,874 |
| French, same registrations | 2 | 30 | 1,276 | 208 | 905,709 |

These deltas use the writer's top-level `pg_stat_statements` row on the restored,
isolated database. Checkpoint completions remained unchanged. Asynchronous
cluster and backend statistics can publish work from an earlier HTTP request
in a later sample. They do not provide per-request full-page-image bytes here.
The replay identifies an HTTP trigger and the cost of advancing previously
registered work. The old generation 2 mixed-run aggregates do not store the
identities needed to assign each of their four registrations to that trigger.

#### Serving scoped prefix suggestions from the published generation

A single-caller control restored the same 7,271 Subjects and physical search
index for each arm, applied the two Search migrations in `edb84315d30` and
matched the independently checked full schema and the physical Subject routing
domain. The ranked inputs included the original Japanese Book title, the same
title restricted to TV series, and a one-character Japanese prefix. Each of four
direct requests returned the same ten ordered IDs and types through the retained
reader and the read-only published reader.

| Direct request | Retained scoped page (ms) | Published ranked windows (ms) | Published with batched eligible term reads (ms) |
| --- | ---: | ---: | ---: |
| Book title, Book type | 598 | 195 | 141 |
| Identical request | 513 | 147 | 98 |
| Same title, TV series type | 668 | 160 | 128 |
| One-character prefix, Book type | 879 | 184 | 122 |

Times cover one HTTP response, JSON decoding and communication with the
single-caller driver. They are individual observations. The retained control
attached to the published population and wrote a new request cut. All six
ordinary and mixed search probes in the last arm kept the initial 332
registrations and 15,755 bootstraps. The grouped enrollment statement recorded
zero calls across all ten requests. Both ordinary French lookups correctly
withheld suggestions when a prefix failed to fill or exhaust its bounded scan.
The Japanese lookup completed native prefix START and FINAL. Its recovery
envelope still withheld alternatives because the independent freshness reads
produced different timestamps.

On a separate direct request, after candidate selection and before the closing
native population statement, an authorized moderator hid the displayed Book
and advanced its durable source position. The in-flight and subsequent reads
both returned 503 without disclosing the old page. This control supplies no
new concurrent throughput, route p95 or Book visibility measurement.

#### Empty ordinary Search and its recovery reads

A caught-up consumer reports database observation time. On the published 7,271-Subject generation 3, the empty Japanese Book query and its bounded prefix read reached the same committed progress at different times. The original timestamp comparison withheld the recovery result twice. The compound reader compares the actual publication and complete logical progress alongside each native freshness observation. Two reads of the same empty query then returned HTTP 200 with ready recovery and no near-title alternatives, in 210 and 156 ms. A French input whose filtered prefix could not certify its window continued to return preparing. The original indexed Japanese title returned its expected ID. These are individual requests on one isolated caller.

A moderator hid an unrelated visible Book after the empty page's observation and before Suggest's observation. The parent still returned its empty page. Its recovery returned preparing and disclosed no alternatives. The native reader recorded one lagging home and issued no frontier digest. After the ordinary Subject consumer caught up, it issued a different digest. In the absence of writes the two independent caught-up observations returned equal digests with distinct timestamps. A test also checks a changed second prefix, a different source, and a timestamp copied from a different observation. This change qualifies the recovery state. Route capacity and the 100 ms latency target require their own measured windows.

#### Permission preparation on suggestion pages

Standalone Suggest and empty Search recovery now pass the authenticated actor, Access
provider and request deadline to the catalogue summary reader. The reader checks the
selected IDs together on its summary snapshot. Providers supporting individual checks
continue to use those checks. The complete prefix and disclosure still close after hydration.

On one isolated published generation, three ten-result requests (Book, TV series and a
Japanese Book prefix) ran in alternating order across two Kernels. All 12 anonymous pairs
returned identical ordered subject objects, including summaries and contextual fields.
SQL commands fell from 2,062 to 1,738, saving 27 for every page. Across the nine warm
requests per arm mean HTTP time was 101.0 and 97.0 ms. Medians across all 12 requests
were 100.4 and 104.6 ms. A separate test used the same signed identity on both Kernels
for the three requests. All three matched and saved 46 commands each. An invalid bearer
returned 401 on both. Hiding a displayed Book before FINAL made the pending and subsequent
requests return 503. These bounded comparisons measure summary work on Suggest.

An empty Japanese query returned ready recovery on both arms and the French query returned
preparing on both. Separately, the ordinary empty query `海（雫）` offered two current
alternatives including `月の影 影の海（下）`.

#### Exactly full Discovery pages and eligible lookahead

The bounded native reader fetches one extra candidate. When that fetch fills the raw
window, it can now use an exact count of the same mandatory posting from the same
physical search response. Every examined row must still have a Semantic owner and enter
the original population proof, including rows excluded by the full query. An extra
matching hit or an unproven count at the boundary goes through retained pagination.
Requests with an independent tagged kind count keep that count's own observation.

Two real two-hit titles ran with one slot. For `The Old Man and the Sea`, the Book
filter and the broader search returned the same first Book. The filter had no second
eligible hit. Its old reader opened a retained page and returned a null cursor. The
qualified reader ran native START and FINAL, returned the same null cursor, and its
top-level statement deltas contained no request-retention writes. The broader request
issued a cursor and returned the TV series exactly once on its final page. With
`僕らは『読み』を間違える`, the reader needed retained pagination for both first pages.
The Book-only page ended there and the broader continuation returned the BookSeries
exactly once. The two pairs qualify the page boundary without estimating its share of
mixed traffic. The native engine test also matches both raw owner identities to START
and exercises an examined Account outside the Semantic owner's authority.

#### Separate route windows on the published Subject and Discovery generations

Registered host A ran source `2790881e12c` on 7,271 Subjects. Both the original
schema and the full schema after two source migrations were checked. The ordinary
public target was `capacity-owned-v1-subjects-g2` and Discovery used generation 1.
All 72 original titles ran through ordinary and Discovery with anonymous and signed
callers before each phase. Anonymous complete Detail bodies matched their reference.
One HTTP process had 32 normal permits, a 40-connection data pool and a separate
two-connection pool. The ordinary Worker had ten connections. PostgreSQL used fsync,
synchronous commit, full-page writes, LZ4 WAL compression and a five-second
idle-in-transaction timeout.

Each row is a separate 20-second open-loop window. Worker-off ran first, followed by
catch-up, a second preflight and the Worker-on windows on the same live installation.
These are service costs at the stated offers. Phase order and cache warmth prevent
attributing their latency differences solely to the Worker.

| Worker | Route | Offered/s | Dispatched | Correct/s in window | Successful p95 ms | Correct within 100 ms | Late |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Off | Full Detail | 113 | 2,260 | 112.95 | 42 | 2,246 | 1 |
| Off | Signed Discovery | 23 | 461 | 22.80 | 403 | 0 | 5 |
| Off | Durable Book create | 15 | 301 | 15.00 | 110 | 277 | 1 |
| On | Full Detail | 113 | 2,261 | 112.95 | 34 | 2,256 | 2 |
| On | Signed Discovery | 23 | 461 | 22.80 | 255 | 0 | 5 |
| On | Durable Book create | 15 | 301 | 15.00 | 124 | 264 | 1 |

All arrivals were dispatched. There were zero 503s, wrong results and other HTTP or
transport failures. Late valid responses count as failures at the window boundary.
The base census stayed at 15,766 bootstraps and 540,757 covered homes through all
six windows. The grouped enrollment statement recorded zero calls. The three
subsequent visibility probes added two bootstraps without increasing that home sum.

| Worker | Route | Normal wait / hold per grant, ms | Mean normal occupancy | HTTP data checkout / hold, ms |
| --- | --- | ---: | ---: | ---: |
| Off | Detail | 0.005 / 6.44 | 2.21 | 0.012 / 2.85 |
| Off | Search | 0.008 / 253.98 | 5.85 | 0.010 / 3.71 |
| Off | Create | 0.007 / 33.36 | 1.01 | 0.021 / 7.50 |
| On | Detail | 0.004 / 5.57 | 1.91 | 0.009 / 2.45 |
| On | Search | 0.004 / 170.36 | 3.90 | 0.009 / 2.44 |
| On | Create | 0.005 / 33.68 | 1.01 | 0.016 / 6.58 |

The foreground-only Search inner interval had 24,638 data checkouts and 438 completed
normal grants, about 56 checkouts per grant. Across the surrounding SQL interval the
461 searches used 8,775 read-only repeatable-read starts, 922 terminal population
checks (4.35 aggregate SQL seconds), and 2,208 routed identity reads (2.81 seconds).
Search already missed the latency target with free HTTP permits and negligible checkout
wait. This zero-birth window distinguishes serving work from registration and replay.

Both Create windows durably committed 301 distinct Books. In 18.64 seconds without
the Worker the active Discovery backlog rose from 5 to 287, about 15.2 Books/s.
After startup it drained all 301 in 12.71 seconds between observations. During the
Worker-on Create window, backlog went from 4 to 3 over 18.80 seconds, and reached
301 born / 301 settled after load. Worker checkout averaged 5.90 ms over 49,750
borrows in the inner pool interval. Cluster WAL in the two inner Create intervals
was 61.18 and 117.51 MB, including 46.15 and 67.25 MB of full-page images.
There were no completed checkpoints or sampled heavyweight blockers in these intervals.
In the foreground-only SQL interval, 301 deferred-constraint checks used 3.01 seconds
and generated 16.33 MB of statement WAL. The nested erasure capture ran 2,409 times,
and the source-record insert ran 4,518 times. Nested query times overlap.

Following all six windows, three independent Book creates returned 201. The first
matching ordinary/Discovery HTTP observations after acknowledgment were 1,645/1,060 ms
(Japanese), 767/824 ms (French), and 758/833 ms (English). Those post-load observations
include the polling interval and full Search response. The run provides no in-load
dual-visibility percentile, rebuild comparison or 1,000/s mixed qualification.

The returned archive SHA-256 was
`0355fd25bd0ce47669e4cf5727420b91470068b2902e3e7fd2eb62bb3b36af07`.

The 72 sequential titles per identity also establish a low-concurrency reference.
With the Worker stopped, ordinary Search had anonymous/signed median 119/104 ms and
p95 192/139 ms. Discovery had median 136/134 ms and p95 203/181 ms. In the following
Worker-on phase those ordinary p95s were 205/158 ms and Discovery p95s were 157/197 ms.
Each raw input, including punctuation, kept its original expectations. Percentiles here
use linear interpolation over each 72-request cohort.

#### Reproducing a measured Search change on the historical catalogue

The two private copies of the historical 852-migration fixture now reproduce both stores. Each returned the same rows in eleven selected PostgreSQL relation families for 111 reference identities and the same live document, version and stored source for every identity in both physical G3 indexes. A separate comparison joined all 3,498 previously verified durable Books on 2,332 homes to each copy's writer, Discovery settlement, checkpoints and both physical documents. On all four consumer/arm combinations 4,094 of 4,096 homes were caught up. The two one-position gaps are Source advances on already published Books. Their ordinary and Discovery selectors require no new physical write. Both arms can start with the observed common lag. New durable arrivals, their first public visibility, and whether each queue keeps pace require a live window. [Clone and native read receipts](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/historical-pair-recovery/README.md)

The exact historical Search comparison is available on that dataset. A code-only child of `bab799855fc8` matches the two previously measured resolver overlays. The control matches all 7,247 mounted source-manifest entries. Regrading the 144 retained request pairs gives 37.115 versus 28.470 process CPU-ms per original with 21,009 PostgreSQL commands per arm. The 8.64 ms saving came from reusing the verified Definitions release's relation directions. The named current performance branch already contains it. This pair tests whether an installed run reproduces a known change before pricing new work. [Source pair, bundle and native sample](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/historical-pair-recovery/search-directions-852/README.md)

#### Identity mapping for signed Discovery pages

Discovery resolves original and canonical Subject IDs for private viewer facts before assembling
the page. For co-located homes it now reads the complete set of mapping and home evidence once
at preparation and once at the independent currentness check before publication. Both visits
must agree on the native evidence, individual mappings, actor and pool. The public query still
has its own FINAL. Callers without the co-located contract retain their routed reads.

Two Kernels alternated 12 original titles twice on one published generation with 7,271 Subjects
and one signed reader. All 24 pairs returned 200 with identical ordered hits, private facts,
follow state, counts, freshness and continuation presence. Both arms separately passed the rank
reference, current evidence for the expected hit and timestamp validity. PostgreSQL client
commands fell from 4,943 to 4,379, and pool borrows fell from 1,521 to 1,333. An 11-hit page used
110/68 borrows. The seven single-hit titles still used 53 each after warmup. Across the
second pass of 12 titles, mean HTTP time was 99.0/87.9 ms and interpolated p95 was
154.5/115.3 ms. These are serial signed reads with the indexing worker stopped.

On a separate native database, a signed library reader received the original private entry
on both occurrences of a duplicate Subject, plus the expected absent entries. The independent
check accepted unchanged state, rejected a caller missing the original co-location guarantee
and rejected a real committed Subject merge between assembly and publication.
