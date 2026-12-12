# Grouping different public Subject reads on one replica

Price a set-oriented read of several independently requested public Subjects at the native Detail boundary. One owner transaction could serve several simultaneous originals at the same eligible read phase. Keep the primary read and the later summary in separate cohorts. The first implementation discriminator uses pairs of different works. Same-key coalescing in a few-millisecond gather window finds no recurring title on the diversified
historical schedule. A separate one-Book mixed fixture did repeatedly offer the same original. Native
anonymous Global Detail now groups matching callers already waiting for admission and closes that
group before its first native observation. It introduces no gather delay. The measured repeated-key
burst and the independent eight-Book control bound the result for those two rosters.
[Native comparison](neon-qualification.md#queued-anonymous-detail-reads)

## Complete public Detail under sustained arrivals

The public property-presence change at `ee93e0da191` reduced CPU for the full anonymous response. Two 20-second windows per arm on the same private PostgreSQL 19rc1 clone compared the control at `ce1236a0867` with that candidate in control, candidate, candidate, control order. Each window offered exactly 15,000 requests across the 72 original works. An independent ledger grader checked the body digest, Subject ID and kind of each successful response against the original oracle. Both arms also matched all 111 reference bodies before timing. The later crowded-route seek has its own native qualification. These timings price the earlier property-presence change. [Independent four-window grade](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/canonical/detail-sustained/abba-750-verified.json)

| Window | Correct within 20 s | Correct/s | 503 overload | Application + PG CPU-ms per correct in window | Offered-to-exact p95 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Control 1 | 13,272 | 663.6 | 1,612 | 10.322 | No finite p95 |
| Candidate 1 | 14,740 | 737.0 | 257 | 7.708 | 252.5 ms |
| Candidate 2 | 14,934 | 746.7 | 54 | 6.181 | 95.0 ms |
| Control 2 | 13,224 | 661.2 | 1,631 | 10.350 | No finite p95 |

The two-window control delivered 662.40 correct/s and spent 10.336 application plus PostgreSQL CPU-ms per useful completion. The candidate delivered 741.85/s at 6.940 CPU-ms. CPU includes drain, with in-window correct completions as the denominator. Both candidate windows meet the conditional 8.1333 CPU-ms allocation on this local workload. One met the 100-ms offered-to-exact p95. Candidate 1's 257 overloads clustered in five one-second arrival intervals across 66 works. Candidate 2 and control 2 overlapped a separate local PostgreSQL doing SQL type analysis. The contribution from that other process to service time is unknown. Warm-up, four preopened pools, recurring requests to 72 works, four application processes on CPUs 0–11 and PostgreSQL capped at four CPU cores define the comparison. The clone has the same logical 861-version catalogue and different physical tuple layouts after dump/restore. Cold growth, registered-A hardware and the three-route mixed score require separate evidence. [Logical clone identity and physical differences](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/canonical/detail-sustained/database-receipt.json)

A separate candidate-only 20-second cell offered 800/s and completed 15,888 of 16,000 exact responses before cutoff, **794.4 correct/s**. Another seven correct responses arrived during drain. There were 105 overload refusals and zero incorrect HTTP 200s. Successful-only p95 was 153.5 ms. Measured from each scheduled arrival, including failed requests as having no exact completion, p95 was **170.9 ms** and 1,069 offered requests failed or exceeded 100 ms. Application plus PostgreSQL CPU was 5.856 ms per useful completion. This establishes local throughput above 750 for this fixture. A consistent 100-ms tail and a mixed single-A qualification remain open. [All five independently graded native arrival ledgers](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/canonical/detail-sustained/all-windows-verified.json)

The second one-second interval of the 800/s window returned 932 correct full bodies, including 158 originals scheduled in the first second. The first interval returned 551. The 20-second mean of 794.4/s includes both intervals. [Original completion timestamps and scheduled request IDs](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/canonical/detail-sustained/cells/candidate-800/arrivals.jsonl)

## Current Detail and paged revision history

Ordinary Detail returns the current visible work. Opening history uses a separate query ordered by descending revision within the requested Subject. Its default page contains 20 summaries. The additional row determines continuation, and the next page starts below the last displayed revision. A 33-revision work in the restored original roster returned revisions 33 through 14, then 13 through 1. Opening a listed revision has its own API. Price history as a paged query. The single-A 150/s ranked Search target prices full-text ranking separately. [Latest holder](../../../services/kernel/src/semantic/read-subject.sql) · [Page contract](../../../services/kernel/src/semantic/candidate-read.ts) · [Revision range](../../../services/kernel/src/semantic/candidates-read-revisions.sql)

The original existence probe sent all 72 holders into property resolution. For 63 holders the same snapshot had no compact statement assertion, Global adoption, current Global rejection or present projected relation. A probe for these witnesses removed 63 head queries, 63 rejection queries and 63 link-preview queries on the restored archive. Nine holders retain ordinary resolution. Two have multiple relation properties. Historical assertions or adoptions can conservatively retain extra work. [Scalar reader](../../../services/kernel/src/semantic/slots.ts) · [Primary reader](../../../services/kernel/src/semantic/subject-reading-application.ts)

Two warm reversed-order pairs on the locally restored PostgreSQL 19rc1 archive saved 10 and 20 backend CPU-ms per 72 originals in this SQL slice, measured at 10 ms clock resolution. The client was a SQL harness. The unmodified archived schema lacks a current-label view used by the checked-out HTTP reader. Moving the older 10.1002 CPU-ms subtotal below 8.13333 at the stated allocation requires a mean saving above 1.96687 CPU-ms per original. At 63/72 coverage and zero overhead elsewhere, that requires more than 2.2478 CPU-ms per affected original. [Single-A allocation](serving-design-derivation.md)


### Full public response and local CPU

The sealed input now contains all 72 original response bodies. The nine previously missing values were recovered through the original anonymous HTTP route and matched against the original registered SHA-256 map. A separate local clone of the recovered PostgreSQL 19rc1 data received the checked-out current-label view and current-term function. Both current HTTP arms used that same clone in read-only mode. Every stock and candidate response matched the original body, including the two works with multiple relation properties.

Two sequential warm blocks per arm in stock/candidate/candidate/stock order produced 288 correct full HTTP responses. CPU was read from the serving Bun process and its PostgreSQL backends, with the issuer in another process. Stock cost **8.46 and 7.97 CPU-ms per exact GET**. The candidate cost **6.61 and 5.94**. Both made 516 pool borrows per 72 GETs each time. The balanced mean fell **8.216 → 6.275 CPU-ms**, a 23.6% reduction at this local price. The two observed paired reductions were 1.855 and 2.028 CPU-ms. Do not subtract that local saving from the independently measured 10.1002 CPU-ms reference. This route-only pair has no concurrent Create, Search or publication and supplies no single-A throughput. [Immutable corpus and verifier](../../../.temp/handoffs/serving-acceptance-2026-11-30/frozen-detail/wire/original-public-detail/README.md) · [Complete wire comparison](../../../.temp/handoffs/serving-acceptance-2026-11-30/frozen-detail/derived-wire/receipt.json) · [CPU and pool observations](../../../.temp/handoffs/serving-acceptance-2026-11-30/frozen-detail/price/pair-135705/result.json)


### Lookup of one current Subject on a crowded route

A pooled connection can reuse a named PostgreSQL plan across many Subjects. On PostgreSQL 19rc1 the original holder query could use the unique index on `(route, erasure_key)`, then check the requested UUID on each row of the route. In a clone of the 7,271-Subject holder table, adding 4,096 unrelated works on one route made the generic plan discard all 4,096 before returning the requested work. With default plan selection, PostgreSQL switched to this plan on call six in both tested warm-up orders. The custom plan on this crowded fixture could already seek the primary key. [Native automatic plan sequence](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/canonical/detail-holder-plans/ordered-auto.json)

The reader now asks for the closed UUID range whose two endpoints equal the requested UUID, ordered by UUID, inside the existing routed and visibility-filtered holder lookup. PostgreSQL used the existing `(route, subject_id)` primary key in the measured generic plan. At 4,096 additional neighbors, holder-table buffer visits for the present UUID fell from 129 to 3. The absent and hidden cases needed 2 and 4 visits respectively. The broader Detail statement still visited another 29 shared buffers for the sampled positive response. On two positive examples at the original population the whole-statement buffer totals were unchanged. These counts measure logical visits. Index height, retained row versions, selected relations and physical I/O still need separate qualification as the working set grows. [Native plans at four populations](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/canonical/detail-holder-plans/ordered-skew.json) · [Original population](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/canonical/detail-holder-plans/ordered-native.json)

On the current 861-migration schema all 111 complete anonymous HTTP responses matched the retained bodies byte for byte. Two absent UUIDs returned the original 404 document after allowing for each request's own ID. The regression exercises the actual reader as a named prepared statement on a crowded route. The original statement examined 4,096 holder rows on the failing assertion. The ordered range met the bound of at most one on both the present and absent probes. This change adds no index or write-side maintenance. [HTTP comparison](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/canonical/detail-holder-plans/wire/README.md) · [Native regression](../../../services/kernel/test/semantic/subject-holder-seek.test.ts)

### Four local HTTP pools

Each Kernel process already has a PostgreSQL pool capped at ten connections. Four replicas can therefore use forty physical foreground connections. A serial 72-GET block borrowed connections 516 times. Those borrows reuse the pool. In the first four-replica diagnostic, the private restored server had accidentally been started with `max_connections=24`. Within the same window its logs recorded 315 refusals to open a connection and HTTP returned 315 dependency-overload responses. PostgreSQL had refused those connections before it obtained an HTTP request ID. This fixture ceiling differs from the registered A setting of 100. [Pool creation](../../../services/kernel/src/database/pool.ts) · [Local failure and timing](../../../.temp/handoffs/serving-acceptance-2026-11-30/frozen-detail/price/replicas-140155/connection-errors.json)

After restarting the same local fixture at the registered ceiling of 100, four foregrounds and PostgreSQL shared twelve logical CPU IDs. PostgreSQL additionally had a four-CPU quota and 768 MiB of memory. Each process had already read every public body sequentially. Two successive 0.96 s observation windows then offered 720 genuine requests apiece at 750/s. The first completed 608 on time and 670 through drain. Its 50 refusals all came from the full HTTP admission queue. The next window completed 715 on time and all 720 through drain, with successful p95 16.03 ms. Native pool checkout-to-release time summed to 7.065 session-ms per correct GET in that second window. Neither run generated Search, Create or publication load. The second result gives 744.8 exact completions/s by the original cutoff on this local machine. [First window](../../../.temp/handoffs/serving-acceptance-2026-11-30/frozen-detail/price/replicas-141150/result-1.json) · [Second window](../../../.temp/handoffs/serving-acceptance-2026-11-30/frozen-detail/price/replicas-141150/result-2.json)


A further local comparison pre-opened all ten physical connections in each existing pool after sequential HTTP warm-up. The first 750/s window still returned 11 admission errors among 720 offered. In the next 1.8 s window, 800 offered/s produced **1,435 correct completions before cutoff (797.2/s)**. All 1,440 responses matched the archived full-body hashes through drain. Successful p95 was 17.99 ms and p99 was 35.16 ms, with 14.74 ms of final drain. This is a short warm, Detail-only capacity result on the local fixture. The comparison leaves the effect of pre-opening separate from first-burst/JIT/plan warming unquantified. [Pre-open and first burst](../../../.temp/handoffs/serving-acceptance-2026-11-30/frozen-detail/price/replicas-141929/result-1.json) · [Warm headroom window](../../../.temp/handoffs/serving-acceptance-2026-11-30/frozen-detail/price/replicas-141929/result-2.json)

## Where the work changes

The capacity driver requests the complete anonymous `GET /v1/subjects/{id}`, rotating independently through the corpus and grading a body digest per ID. At the primary read, `readSubjectNative` prepares each original, opens its read transaction, checks identity and link coverage, and can run `readCurrentOn` inside that same snapshot. The later call to `readSummaries(..., [id], ...)` acquires its own inputs after the primary result. The summary SQL already accepts routed keys in a recordset. Its caller also selects representative editions, checks covers, prepares additional reads and rebuilds per-ID output. The 144 retained local trace records had 144 primary holder queries, 146 singleton summary queries and 38.06 SQL statements per GET on average. The elapsed time of a SQL call does not price all CPU in either phase. [Capacity driver](../../../scripts/performance/mixed-api.js) · [Subject reading application](../../../services/kernel/src/semantic/subject-reading-application.ts) · [Native summary recordset](../../../services/kernel/src/semantic/summaries-read.sql)

At each replica, collect at most four compatible, ready originals **before** acquiring a fresh transaction for that phase. Start with anonymous Global reads on the same physical pool with compatible release, locale, options and session settings. Flush at the size bound, the scheduling cutoff or the earliest safe deadline. A caller already tied to a snapshot uses its regular path. An earlier primary transaction cannot be converted into a shared transaction halfway through. Keep the original HTTP deadlines, permits and individual work budgets.

* For the primary cohort, obtain the current identity, covered component and native decision for each original with the existing owner functions. On the covered path, feed scoped `(request ordinal, route, Subject ID)` keys into the holder and Global display reads. Drive point/range work from each key, preserving slot order, caps and rejected rows for each Subject. Send one statement per compatible operation. Label returned rows with the requesting ordinal, including explicit missing rows. An uncovered member keeps its existing wait/recheck path outside the shared lease. Never wait for coverage while holding peers' data session.
* Re-form the **summary** cohort when each eligible original reaches its regular summary boundary. Run the existing recordset projection for compatible inputs on a fresh read. Preserve each original's permitted key list, representative-edition plan, release, Source and cover checks and any later check before returning its body. `projectSummaries` passes the current key list to its decision function and may reuse an edition already present among its rows. Giving it the union of unrelated requests as one semantic caller changes those inputs. Share raw retrieval only, then apply each caller's own decisions to its own positions. Keep any duplicate subject requested by two callers independently accountable.
* Separate per-original facts, observations, errors, cancellation and delivery. For a previously unknown edition, redirect, expired deadline or individual retry, finish on its allowed cut or replay the **whole affected phase** using the existing path. A failed shared SQL transaction can force independent retries. Charge them all. If a request cannot retain its own freshness and failure semantics in the group, it runs alone. No cross-request authorization, public DTO or negative answer is retained after the batch. [Snapshot ownership](../../../services/kernel/src/semantic/read.ts) · [Holder query](../../../services/kernel/src/semantic/read-subject.sql) · [Global slot reads](../../../services/kernel/src/semantic/slots.ts)

The removable work is repeated native statement setup, protocol and result envelopes, transaction setup and genuinely common data retrieval. Distinct subject/slot index seeks, row bytes, individual decisions and disclosure remain chargeable. PostgreSQL repeatable-read gives a snapshot at the first qualifying statement. Every joined original must already be able to take that fresh snapshot. DataLoader's positional key/result correspondence is useful for scatter, while its usual request-local memoization supplies no cross-request currentness. [PostgreSQL isolation](https://www.postgresql.org/docs/18/transaction-iso.html) · [DataLoader batch function](https://github.com/graphql/dataloader#batch-function)

The retained warm generic plans for an archived raw summary recordset provide a physical check. They used the first 1, 12 and 72 IDs in the same catalogue order, with display fallback off and no publication-date request. Each plan returned one row per input. The summed `Actual Loops` at the executed Subject, fact and outbound-link relation scans were respectively 1/3/1, 12/36/12 and 72/216/72. Root shared buffer hits were 17, 202 and 1,232, with zero shared reads or temp writes. Recorded execution times were 0.250, 0.442 and 1.534 ms. Width changes the subject mix and the first 12 singleton prices were never measured as a matched set. These plans establish that multiple keys can be read together and that keyed physical work persists. They cannot price two complete GETs or a nonresident workload. Keep the two-key plan and total process CPU as separate observations in the comparison.

### Covered holder batch

`0bc7200f0cbc7` enrolls ready public Global originals after individual Access preparation.
Enrollment ends at four originals or on the next event-loop turn. The cohort opens a fresh repeatable-read transaction and
uses the routed ordinal to associate each identity, Link checkpoint and holder fact row with its caller.
Every visible covered original runs its own prepared Access proof before the holder query. Uncovered or
redirected originals continue through the ordinary path once the shared transaction settles. The shared
transaction performs no Link catch-up. The later disclosure and presentation snapshots remain independent.

The holder experiment shares transaction setup, the identity submission and the initial term and
revision submission. Slot resolution remains per original. Every caller still occupies its normal
permit during the group, so a reduction in physical checkouts alone cannot establish a capacity gain.
The matched mix observes how often distinct originals are ready together and how many committed
holder groups occur within the offered window.

Single A run `mxdx1jif-eebfb455` on `bfac288ce9966` passed three mounted cases with 89 assertions
and produced the client declarations. Two distinct roots matched their singletons' complete bytes,
ETags and session anchors with one identity submission and one holder submission. Reversing the
request order and committing an author hide while the holder read was paused withheld that author
from the Book and preserved the peer's result. Run `mxdwsyg5-ccc86abc` separately passed the
imported-source withdrawal. Its compiler exposed an overconstrained callback type, and the original
withdrawal gates matched any background COMMIT. The follow-up binds each gate to its holder query
and reuses the earlier imported-source receipt.

[Initial native command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/distinct-detail-primary/run-a.sh) ·
[Initial native log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/distinct-detail-primary/native-a.log) ·
[Scoped follow-up command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/distinct-detail-primary/run-fix-a.sh) ·
[Scoped follow-up log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/distinct-detail-primary/fix-native-a.log) ·
[Scoped follow-up input hashes](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/distinct-detail-primary/fix-input.sha256)

The matched single-A run `mxdx8yad-97a365ea` used the same 24-Book, 750/150/100 schedule with
durability and both publication workers. Both owners covered the seed. The first Search of the
unloaded reference kept returning `index_not_ready` through the readiness window. The issuer
never started, so throughput, scheduled-arrival percentiles and drain queue scores are unavailable.
The runner started an automatic retry after the failed case. The retry was stopped, and reconciliation
verified cleanup of the original A allocation. The mounted holder checks stay on their own receipts.
The next matched command selects the benchmark's exact test name to suppress the automatic repeat
and records bounded native serving observations during reference construction.

[Mixed A command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/distinct-detail-primary/run-mix-a.sh) ·
[Mixed A log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/distinct-detail-primary/mix-native-a.log) ·
[Allocation settlement](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/distinct-detail-primary/mix-settlement.json) ·
[Reference observation command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/distinct-detail-primary/run-scored-a.sh)

Native A run `mxdxraoj-3d08b24c` on `bfac288ce9966` measured natural group formation. It used
12 authored Books, one in-process mounted application, 32 normal permits and a 40-session pool.
Each Detail-only window issued the scheduled arrivals for three seconds. Sequential response
bytes supplied an oracle for every Book. The SQL observer counted the distinct subject IDs
submitted to the grouped holder reader.

| Offered Detail/s | Issued | Exact by cutoff | Exact after cutoff | HTTP 503 | Holder inputs sent in groups | Distinct-ID holder groups |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 75 | 225 | 224 | 1 | 0 | 10 | 4 |
| 250 | 750 | 716 | 34 | 0 | 224 | 98 |
| 750 | 2,250 | 1,846 | 141 | 263 | 323 | 141 |

Every HTTP 200 matched its oracle. At 750 offered/s the holder reader received groups of size two,
three and four 105, 31 and five times, respectively. The common phase therefore groups distinct
originals under natural arrivals as well as at the deterministic test gates. This mounted diagnostic
measures availability of batching on the candidate. A paired stock arm and mixed Search, Create and
publication are required to attribute a capacity change. The 750/s Detail window reached 615.33 exact
completions/s by cutoff.

[Detail readiness command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/distinct-detail-primary/run-detail-rate-a.sh) ·
[Detail readiness log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/distinct-detail-primary/rate-native-a.log) ·
[Detail readiness input hashes](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/distinct-detail-primary/rate-input.sha256)

## Simultaneous published summaries

[The published Book reader](../../../services/kernel/src/semantic/book-card-publication-store.ts)
groups up to four ready anonymous originals at the summary boundary. A singleton opens the ordinary
transaction on the next event-loop turn. An existing snapshot or a metered caller retains its own path.
Each ordinal carries its original route, ID, exact language list and Access database deadline. The common
statement reuses the ordinary closing formula per ordinal. The prepared handle still checks each original
against the current release, selected edition, homes, visibility and other native dependencies. No decision
or bytes survive the transaction for the next group.

A group of four eligible readers can remove three checkouts and nine protocol calls across setup, statement
and commit. Media and Source Fence dependencies still require their own independent read. Nobody receives a
partial result before commit. A broken shared snapshot falls back within each original deadline. An individual
Access error stays on that original. The [native test](../../../services/kernel/test/semantic/book-card-publication-store.test.ts)
checks repeated IDs with different languages, isolation of returned values, a missing publication, an interrupted
group, a single backend, and the independent deadline refusal. The
[capacity trial](shared-subject-journeys.md#capacity-controls) makes the whole-window decision.

## Necessary CPU and occupancy

The historical 216 exact-local-body comparisons over 72 IDs averaged 6.11912 Bun CPU-ms including the issuer and 3.98108 PostgreSQL CPU-ms on the already batched arm. Only 3 of 216 digests matched the separately captured registered oracle. At the conditional allocations of 18 CPU-ms/Search, 19 CPU-ms/Create and 1.30 common cores, the remaining 6.10 cores for 750 Details/s allow **less than 8.13333 CPU-ms/Detail**. Against the local 10.10020 control, the necessary net saving is **greater than 1.96687 CPU-ms/original**. The separate registered foreground Detail-only 750/s control returned 699.10 correct/s at p95 108 ms. With the ordinary worker the corresponding result was 664.05/s at p95 121 ms. Neither control measures ready-to-batch times, common work or a mixed candidate. [Operating allocation and receipt scope](serving-design-derivation.md#a-conditional-operating-region) · [Integrated Detail controls](read-paths.md#global-statement-display-on-subject-detail)

For each phase `j`, charge actual groups `G`. Each group's gross saving is the sum of the matched singleton CPU prices minus the CPU of serving the same members together. Subtract dispatch, fallback, failed work and cleanup once. Divide the total over both phases by **all original GETs**. A simple sensitivity with constant shared setup `F_j` gives `Σ (n_j−m_j)F_j/N − H`, with `n_j` eligible originals, `m_j` groups, `N` all originals and `H` additional CPU-ms/original. Each changed physical operation must belong to one phase. A named plan or per-key index lookup still executed for every member supplies zero eliminated setup. Measure the group prices directly when marginal costs differ.

The capacity profile issues 15 Details, 3 Searches and 2 Creates in each 20-slot cycle. With one ideal offered slot/ms and 72 rotating titles, consecutive requests for the same title are 95–97 ms apart. A slow previous GET can still be executing when the next one arrives. Its already-established snapshot cannot satisfy a new caller who requires a fresh read. To price **different** titles, assume all 72 are compatible, dispatch all offered slots round-robin to four replicas, and let phase-ready times reproduce that schedule. This is a deterministic sensitivity. The registered proxy and phase timings have not been shown to follow it. The table enumerates 54,000 Detail arrivals over 72 seconds. An arrival exactly at the cutoff can join. The fourth member flushes immediately.

The real fixture IDs occupy **72 routes and 71 logical partitions**. Only indices 56 and 66 share a partition. In the modeled round-robin dispatch, index 56 always lands on replica 2 or 3, while 66 lands on replica 0 or 1. Requiring each four-millisecond cohort to use a single logical partition therefore yields **zero legal pairs**. Pair 0→3 addresses partitions 3217 and 1070. The native set read must use the same physical pool while addressing both exact logical keys. A design requiring a common home needs different observed arrivals or a new workload price. [Route arithmetic](../../../services/kernel/src/route/contract.ts) · [Per-pool snapshots](../../../services/kernel/src/semantic/read.ts)

| Maximum gather per phase | Groups by size 1 / 2 / 3 / 4 | Avoided setups per original per phase | Required combined shared CPU before other costs | Mean queue per phase |
| --- | --- | ---: | ---: | ---: |
| 2 ms | 54,000 / 0 / 0 / 0 | 0 | No saving | 2.000 ms |
| 4 ms | 3,602 / 25,199 / 0 / 0 | 0.46665 | >4.215 ms | 2.133 ms |
| 8 ms | 1 / 10,801 / 10,799 / 0 | 0.59998 | >3.278 ms | 4.133 ms |
| 12 ms | 1 / 2 / 3,601 / 10,798 | 0.73330 | >2.682 ms | 6.134 ms |

At 8 ms, **if** both phases together exposed 4.0 CPU-ms of genuinely shared setup and grouping cost 0.20 CPU-ms/original, the resulting local price would be 7.9003 CPU-ms. Both prices and both phase occupancies are unmeasured. If both gathers held a foreground permit, their modeled mean adds 6.20 permits at 750/s before accounting for the faster work. The 12 ms choice adds 9.20, taking the existing illustrative 22.90 permit envelope just above 32 before any credit. Check eight permits and the ten-session data pool on each replica, original tails, late work and failure bursts. A group takes one session during execution and none during gathering. Cross-request queuing can degrade tail latency even when CPU falls. [CPU, pool and permit limits](serving-design-derivation.md#inverting-the-workload)

## Which originals can fund a four-millisecond group

Apply the four-millisecond scenario to the actual ordering and types of the 72-title fixture and the three historical full-GET CPU samples for each title. At this cutoff the minimum inter-arrival distance on one modeled replica is four milliseconds. Every group can contain at most two originals. For each retained title use its mean CPU once per modeled occurrence. The resulting ceilings are conditional on that control price and phase-ready schedule. The endpoint also serves public Subjects outside the five named work types.

For a pair that saves duplicate setup, the saving in a phase is at most the **smaller** member's baseline cost attributed to that phase. It is therefore at most half the sum of the two members' phase costs. Sum over disjoint pairs within a phase and over distinct costs across phases. Even if the two phases use different partners, the amount of removable duplicate setup per original is at most half the full CPU of every original with *any* compatible neighbour, divided by all originals. The same bound applies to PostgreSQL alone using only PostgreSQL CPU. A different algorithm that reduces per-key work needs a separate price for that reduction.

| Allowed pairing | Distinct directed FIFO pairs | FIFO pair occurrences / 54,000 originals | CPU-ms needed per pair | Optimistic ceiling for duplicated setup, CPU-ms/original |
| --- | ---: | ---: | ---: | ---: |
| Any public Subject with any kind | 120 | 25,199 | >4.21488 | 4.74789 |
| Only equal kinds, for every kind | 28 | 6,449 | >16.46934 | **1.14233** |
| Across Book, BookSeries, MusicAlbum, TVSeries and VideoGame | 94 | 19,949 | >5.32411 | 3.56157 |
| Across Book and BookSeries only | 10 | 2,700 | >39.33731 | 0.51007 |

Equal-kind grouping fails the 1.96687 pooled gap under the duplicate-setup model. Making the **entire** GET free for every one of the 5,700 Book/BookSeries originals with a compatible neighbour saves at most 1.02014 CPU-ms/original. With all kinds admitted, duplicate PostgreSQL setup can contribute at most 1.87499. If the two phases use exactly the same FIFO pairs, that ceiling tightens to 1.54427, leaving more than **0.42259 CPU-ms/original** to remove elsewhere before dispatch overhead. On the five-work-kind pilot, the corresponding FIFO PostgreSQL ceiling is 1.21065, leaving more than **0.75621**. A pilot that removes duplicate setup needs a tagged raw recordset spanning different types and measurable application CPU savings. Price any additional reduction in per-key database work separately.

At the individual historical block prices the gap and equal-kind ceiling respectively were 3.28483/1.31845, 1.89915/1.16712 and 0.71661/0.94141 CPU-ms. The final block alone cannot exclude equal-kind grouping. Use contemporary paired controls and observed phase-ready timestamps for a native decision.

## How the primary commit changes the next group

The archived `baseline-native-subject-routes-samples.jsonl` (SHA-256 prefix `846d436e79ac63c1`) contains sequential GETs for all 72 titles in one process. Each has one primary transaction with `semantic_subject_detail_v2` and a separate first summary transaction with `semantic_summary_v2`. Three originals have one further summary transaction. From primary BEGIN submission to first summary BEGIN submission the median was 10.438 ms and p95 was 38.236 ms. From primary COMMIT completion the corresponding intervals were 1.216 and 5.207 ms. The client alternated English and Traditional Chinese. The capacity driver uses one `zh-Hant,en` header. The elapsed intervals include preparation, scheduling and checkout. The archive has no concurrent arrivals or phase-ready marker.

Use the first public SQL submission as each title's modeled offered slot and carry its recorded offset to primary BEGIN. If a primary group returns together at time `T_g`, the next phase can arrive at `T_g + L_i` for member `i`, where `L_i` is its intervening work. Two members can stay together through a fresh summary cut only if `|L_i − L_k| ≤ d` when the maximum gather is `d`. The unknown common primary duration cancels from this test. It still affects grouping with members of *other* primary groups. This assumes the measured intervening times carry over. The ordinary handler enters normal admission before `readSubject` and reacquires it after detail preparation. Each original held during the gather consumes its own permit. [HTTP entry](../../../services/kernel/src/semantic/http/subjects.ts) · [Primary and summary reads](../../../services/kernel/src/semantic/subject-reading-application.ts) · [Permit reacquisition](../../../services/kernel/src/http/admission.ts)

The following four-millisecond sensitivities use the one-language, four-replica calendar above. The common-finish row gives each primary group the longest member's archived primary duration and retains each member's measured post-commit interval. This is one hypothetical price. A real grouped transaction can take a different time.

| Modeled clocks | Eliminated setups per original, primary / summary | Upper duplicate PG CPU saving per original | Additional application or per-key saving needed | Mean additional held permits from both gathers at 750/s |
| --- | ---: | ---: | ---: | ---: |
| Both phases follow offered slots | 0.46665 / 0.46665 | 1.54427 ms | >0.42260 ms | 3.20 |
| Per-title stock offsets at both phases | 0.28611 / 0.41944 | 1.53037 ms | >0.43650 ms | 4.57 |
| Group members return from a common primary commit | 0.28611 / 0.47222 | 1.60846 ms | >0.35841 ms | 4.53 |

These ceilings allow the whole historical PG cost of each title to be shareable. Select originals such that no two share a primary group or a summary group. Every selected original retains its own unshared work and each group's cost is at least that member's phase cost under duplicate elimination. The heaviest such set gives a lower bound on retained CPU even when the phase split is unknown. Subtract it from the pooled control to get the ceiling. Extra dispatch, failures and retries raise the required saving. This argument gives no credit for a different algorithm that makes an individual key cheaper.

If the implementation always keeps the **same** members for both cuts, enumerate pairs inside both four-millisecond windows. With the measured post-commit intervals held fixed, the feasible-pair graph has no triples. The maximum sum of the cheaper member's *whole GET* cost over disjoint pairs is **2.17979 CPU-ms/original** with one language, for any common primary group duration. It takes more than 90.2% of this generous ceiling to close the pooled gap. With the two recorded languages kept in separate queues the ceiling is **0.78694**, which rejects fixed membership for that modeled mix. Independent summary grouping preserves more opportunity. Neither scenario establishes native capacity.

## What to include in the paired reader

The frozen 216-pair control used two named singleton statements for representative editions and summary rows. The 72-title clock archive used a different summary SQL text with the edition lookup inside it. Even the primary statement name survived a change to the SQL text. Pin the actual prepared text, per-connection name and plan mode on both arms. A direct two-ID call on the frozen code bypasses the singleton-only prepared-name wrappers and its forced generic-plan setting. Scope the native comparison to the same source and emitted bodies. [Frozen read decision](read-paths.md#batched-global-statement-display-on-the-integrated-detail-route) · [Current raw summary SQL](../../../services/kernel/src/semantic/summaries-read.sql)

On the separate 144 full-body timing records, the holder, representative lookup, raw summary and generic-plan setting **together** occupied 0.79972 ms of `pg.Client.query` time per GET. Suppose the only chargeable execution inside these intervals is one application thread and one PostgreSQL backend. Even deleting every interval would then save at most 1.59944 CPU-ms per original on those timings. Under the common-finish calendar the ceiling for removing duplicate work across originals drops to **0.62388**. Including Global slot heads, display rejections and relation previews raises it to **1.49431**. At the historical 1.96687 gap, the broader cut still needs **more than 0.47256 CPU-ms per original** from transaction frames, application work outside the timers, or cheaper per-key execution. Extra workers, different contemporary prices or another group calendar require new measurements. The interval sums are elapsed time.

The exported `effectiveGlobalSlotFactsBatch` fails a native display-equivalence check. A visible rejected candidate appears in Global Detail and is absent from that helper's effective selection. The display branch of `globalSlotFactsBatch` already accepts multiple Subjects and returns slots by input position. For a cross-type comparison, preserve each original's positional map and the display branch's per-slot cap, ordering and hidden-candidate check. Include one rejected value for one holder and the same property absent on its peer. [Slot implementation](../../../services/kernel/src/semantic/slots.ts) · [Existing native counterexample](../../../services/kernel/test/semantic/slots.test.ts)

## First falsifier and next acceptance

1. Capture only original ID, replica/pool, compatibility, deadline, snapshot ownership and monotonic ready time **at each of the two actual entry points**. Replay the cap-four scheduler on these timestamps. The capacity driver measures offered requests. HTTP timestamps alone cannot establish overlap at either owner. If compatible groups never form inside the available foreground tail budget, reject this placement without changing SQL.
2. Compare two separately issued complete public GETs with the same two originals using an explicit two-member group on a matched isolated fixture. The zero-based fixture pair 0→3 (TVSeries→VideoGame) appears 300 times in the four-millisecond all-kind model and exercises a genuinely cross-type read. Time a fresh primary group and a separately re-formed summary group. Reverse the order and retain each status, ETag, full-byte digest and independent failure. Include a pair in which one work's representative edition is the other origin, an intervening edit between primary and summary, a sparse row, a timeout and a cancelled member. A raw union response, changed sibling, stale cover or lost fallback immediately rejects the grouping rule. Count queries, per-member rows, CPU by process, lease and permit lifetimes through cleanup. The native singleton remains available as the control.
3. Use pair 0→3 for primary equivalence. It occurs 450 times at the primary entry and zero times as a two-member summary group in both one-language offset rows. Pair **63→66** (BookSeries→TVSeries, partitions 2493 and 2395) occurs as the same two originals at both independent cuts 150 times on the stock offsets and 450 on the common-finish calendar. Price both phases for this pair, then weight all observed group sizes. The **mean** saving must exceed 4.21488 CPU-ms per pair across both phases only on the identical-clock, all-pairs calendar with zero overhead. For the common-finish calendar the fixed setup prices instead need `0.28611 F_primary + 0.47222 F_summary − H > 1.96687` CPU-ms/original. Include singleton, scatter and retries in `H`. Price any three- and four-member groups separately. A successful pair alone leaves the distributional gate open.
4. Check attributed examined rows, bytes and partition pruning as unrelated records, retained history and home count grow, including cold and missing keys. Sum each member's real dependencies and cap batch bytes, deadlines and residence time. A generic multi-key plan that scans unrelated homes, builds an unbounded intermediate, or blocks other originals during a slow home rejects the batch implementation. The final comparison still requires a matched single-A mix with ordinary publication and route tails. [Large-data acceptance](../../goals/performance.md#large-data-acceptance)

One changed body rejects the behavior immediately. For an early numerical rejection over heterogeneous pairs, weight each measured pair's upper saving by its observed occurrences per original. Bound each remaining pair by the cheaper member's complete CPU in the duplicate-setup model. In the all-kind four-millisecond FIFO example the initial weighted ceiling is 3.93289 CPU-ms/original. Even crediting zero saving to the 40 most influential pair types leaves 1.96760. The 41st would reduce the remainder to 1.92750. This explains why one fast or slow pair cannot price the fleet. A tighter upper bound on the shareable phase cost or actual ready-time trace can settle the question with much less native work.
