# Neon audit implementation and qualification

The original audit reviewed `dev@40d15c0ea0adf`. Releasing the
Book follower waiting charges at dispatch in `26175e35b69be`
raised timely correct Detail, Search and Create throughput on
single A from 77.95/6.90/1.35 to 95.50/9.70/1.70 per second.
Both arms used the 750/150/100 scheduled mix, durable PostgreSQL
and both publishers. The release target remains 750/150/100
correct per second. The earlier 741.85 Detail/s was measured
in an isolated Detail fixture with four local listeners.
The composed A run at `27e45c9568a36b` returned
121.60/9.50/1.35 timely correct originals per second with the current
Book FINAL peer packet and paid-window settlement.
[Current single-A result](#single-a-mix-with-paid-window-settlement) ·
[Matched single-A result](#matched-a-result-for-book-dispatch-queue-charges) ·
[Historical workload differences](#historical-detail-and-mixed-baselines) ·
[Proposal decisions and progress](neon-proposals.md) ·
[Original Neon report](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/rezics-100x-performance-plan.md) ·
[Required-side-effect decisions](audit-side-effects.md) · [Capacity contract](../../areas/performance.md#acceptance) ·
[Earlier Book snapshot decision](#matched-a-decision-on-the-book-snapshot-batch) · [Accepted mixed evidence](#matched-a-result-for-the-book-content-closing-packet) · [Earlier Book card join](#read-published-book-card-closing-inputs-together) ·
[Earlier late-cut decision](#matched-a-decision-on-late-cut-recovery) ·
[Earlier mixed timing diagnostic](#a-mixed-diagnostic-on-the-combined-start-and-source-birth)

## Mixed load diagnosis

On one A listener with identical Detail arrivals, actor and Book references,
durable PostgreSQL and both publishers, Detail fell from 716.70 correct/s alone
to 205.10 with Search and 262.50 with Create. All Detail failures in these
windows occurred at Normal entry. The median committed Detail holder time
increased from 44 ms to 97 ms with Search and 79 ms with Create. Both
publication queues were empty during the Search offer. The Create offer
recorded 1,327 shared capacity refusals before grant. Its 106 acknowledged
writes reached both indexes. The full three-way arm of that diagnostic
stopped before starting its issuer. [Same-source route controls](#single-a-results)

The paid Search trace assigned 78.81% of first-page permit time to intervals
with SQL calls active. FINAL and peer disclosure accounted for 33.79% and
capture for 24.89% of total permit time. Preserve the Source commit before
physical PIT open, the PIT and first-window commit before ranking, and each
original's current Access, withdrawal and cursor checks. Share the common
work through verified same-query cohorts. Queue rotation reduced measured
goodput at the same capacity. Durable Create needs fewer exchanges inside
the command and its receipt transaction. The latest qualified birth change
removes two for the covered multi-component Book.
[Paid Search phases](#attribute-paid-book-search-phases-to-native-work) ·
[Queue policy comparison](#search-and-create-under-shared-native-admission) ·
[Create allocation and seal](#combine-book-source-allocation-and-history-verification)

C recorded 151.80 Detail, 9.20 Search and 2.05 Create correct/s on
`21314d3333cd5`. Aggregate correct throughput fell from 167.20 to
163.05/s. The fixtures generated distinct Book and actor identities and
148 originals were unissued in the latter window. The comparison measures
those two windows. It leaves attribution to individual commits open.
[Latest C comparison and queue evidence](#standard-c-mix-with-pit-enrollment-and-compact-detail-disclosure)

## Original findings

| Neon item | Status | Installed work or remaining decision |
| --- | --- | --- |
| P0-1 HTTP process topology and ingress | Incomplete | `28dcb763e489b` adds an opt-in Linux listener group to the ordinary CLI. Matched A measured 110.95 correct/s with one listener and 77.95 with four at the same configured totals. The four-listener mode remains available for controlled topologies. `4fd49115be701` charges owner body readers to the shared ingress counter. |
| P0-2 repeated Detail admission | Incomplete | `893008175033f` and `e40503be1a70a` share the native permit through Detail authorization and related labels. `1aeb3065c67c7` folds Link suffix evidence into its checkpoint. `7e61ca8aa3165` and `9fdf86a3fe779` batch related points within each existing snapshot and dispatch compiled SQL. `6832a63e2df46` batches opening SQL on the ordinary anonymous Global Detail path. `425d4cbf8572b` reads related labels and summaries under one snapshot and native permit for ordinary Book Detail. `560457a13efeb` reuses the positively covered Link anchor on the holder snapshot. `21f7d9d4f25ba` shares prepared Access inputs between related reads and the published Summary while retaining each live decision. `d5904abdbcc5f` shares queued anonymous Global Detail reads with the same original and language profile. `c8bd1c11567f9` and `465bddc325225` pass mounted single-entry checks for signed-in, anonymous and imported Source Detail. `7dc529c00eba2` resolves eligible coverless related Subjects in their label statement. A universal one-checkout path and matched mixed capacity remain open. [Coverless Detail references](#coverless-related-labels-in-anonymous-book-detail) |
| P0-3 held permits, bearer and body admission | Incomplete | `9a0729ba29c38` releases Create admission during contention backoff. `74fdc08df10fe` bounds per-lane queue work and `4c6d0269c130f` moves route body budgeting to mount. `4bf28c94931c2` admits Search before platform opening and `7295471e9ff99` shares the Create permit with rate charging. Single A rejected queue rotation and `c5307c6c395ec` restores the shared FIFO. `b3a0212ca4cee` bounds stock rank return admission and removes the repeated queue hop for anonymous Book continuations under backlog. `4b67576960cb1` keeps current owner readiness on the held permit under pressure and uses a member’s funded return for an eligible cohort. `b5b08d66c5967` gives one preferred continuation to each freshly confirmed complete Book rank. `030454f0f33eb` extends the existing allowance to one verified linked Detail and has mounted A coverage. Qualification still needs aggregate body, bearer and data caps across listeners under the combined revision. The `710e7d5da53c` original Book PIT yield passed the single-permit mounted route. `558459142e31` withdrew it after matched A returned the same Search goodput at lower aggregate goodput. [PIT transport](#park-the-original-book-pit-open-under-queued-normal-work) |
| P0-4 global standing ballot row | Implemented | `f46805780e1dd` and `424426a9f6437` derive standing ballot authority from the exact initialized Subject. `a3826c63dcb3d` records native savings. Revocation, explicit exceptions and temporal authority remain in the owner. |
| P0-5 two-lane retry gate | Implemented | `45bff9f53c8eb` and `afa26addee0ac` scope retry admission to the actual home. The ordinary Book gate test covers a held home and the historical stripe. |
| P0-6 revision-lane and freshness collisions | Incomplete | The lane-only expansion and detached freshness write experiments regressed matched mixed throughput. Ready dispatch, matched publication and WAL attribution are recorded in `bb565b71a9f10`, `d63b5587d860d` and `6e9192359e522`. Qualification needs fewer occupied commits and correct advancement in both owners. |
| P0-7 WAL during reads | Incomplete | Shared immutable Home ordering and exact retirement landed in `2b1dfc0af0663` and `21bb7620a00ae`. Retained and signed Book row projection landed in `ac5cd68345fca` and `11af549861a45`. Revision `e4fecf0cd9044` adopts one immutable signed window for overlapping exact Book queries. Revisions `8b2361f566bd4` and `83307c5bc1a4d` reuse the paid native rank and release its physical PIT before independent continuations. Ordinary stock first-page grouping and the remaining stateful retirement paths still need qualification. [Signed windows](#overlapping-complete-book-rank-windows) · [Ordinary stock ranks](#ordinary-book-rank-retention) |
| P0-8 read SQL and verification amplification | Incomplete | `75ddca3938f37` and `33a90df20c762` use one warm Definition exchange where allowed and preserve individually metered admission for repair. `05729db721220`, `1aeb3065c67c7` and `b069ff8055592` reuse Detail and Discovery proofs. `4bf28c94931c2` avoids platform opening SQL for work refused at Search admission. `9d1bb1a717be4` dispatches ordinary platform openings through the compiled query. `6a320aaf481e2` applies the existing bounded Book continuity proof to native fallback candidate reads. `560457a13efeb` saves one Link checkpoint submission on eligible Detail requests. General single-snapshot and O(1) closing-proof claims remain unqualified. `838694888ac3c` reads the current Global release heads in the already authorized Detail snapshot. `486ea2bbfa7ee` and `d9db3a2daeb93` submit named Book PLAN and START in one exchange with separate native command snapshots. `95a73d37fa9c8` saves one indexed identity setup submission. `4ea92efdca689` combines the ordinary mixed Discovery release and allocation lookup. `4f029ad842332` combines initial keyword scope and reserved Book dispatch. `4e8e0b28d7c7d` reuses the original owner proof inside named START. The `68554f3bdea60` Book card Summary and List join was withdrawn in `f611172c48bbb` after a lower aggregate result on matched A. [Closing inputs](#read-published-book-card-closing-inputs-together) |
| P0-9 relation filtering and engine rounds | Incomplete | `042d3017c4c51` qualifies indexed name order. `e1f09599de0e4` and `1b8da7febb8b8` remove terminal and ranked-row work. The audit's own source review corrects the initial empty-array defect claim because the relation builder later appends disclosed statements. `64d028fd6c2d5` applies the singleton keyword proof to stock PIT ranks and reaches each sparse fixture pair in one first-page DFS window. The general engine-round target still needs a matched trace. |
| P0-10 application CPU | Incomplete | `11af549861a45` and `ac5cd68345fca` remove unused result projection and `b069ff8055592` shares admission. `f48d60e34dd29` reuses the immutable directory within each native registry. `a3675bb0b4197` and `be09deda15a75` avoid a duplicate owner schema pass and a duplicate wrapper copy of the Discovery request while preserving input ownership at callable boundaries. `6affe90b1515b` reuses the registry across matching openings with fresh owner readiness checks. `8c1b146c4af27` reuses the exact directory digest with matching observed omissions. `edb8ac1c404e2` counts the same native validation bytes without re-encoding. The proposed CPU target and general byte-forwarding require full Search timing and current disclosure proof. [Native meter](#native-validation-byte-accounting) |
| P0-11 publication parking and empty maintenance | Incomplete | `9e4cea089cf62` parks ordinary Subject bulk transport under the installed home bound, and `6f6a83ec958ea` parks exact claimed retries. `4598bf4870391` folds Discovery's trusted writer notices and preserves its checkpoint. `bb565b71a9f10` dispatches ready cohorts without dwell. `6aef64da5ecba` releases Discovery relay grants during reverse-credit reads. The durable-ready switch and birth-only lookup bypass are declined. Independent preparation and the non-birth Discovery write lease remain open. [Transport decision](#subject-ready-custody-and-ordinary-transport) |
| P1-1 Book write amplification | Incomplete | `d6d0140b77541` and `77532b472e657` seed the final canonical name, retaining required invalidation and erasure captures. `a61a76079d983` removes the three redundant indexes. `ff1be212dac5c` shrinks persisted wake messages. `1c238374854e3` batches initial single-label Subject Page writes, and `792d39f9bee81` places that work in the ordered native label body. `77b0409a7d9e4` folds the declared Subject birth check into its Revision Source enrollment. `688e1ff3831d3` skips empty History positioning when native coordinates are present. `b9020d30920d6` folds the original agent guard into the single-label Book insert. `4f45166d5e980` holds each account seal in one exchange on the ordinary path. `0588ff6e91d80` combines the insert and shared hold inside the locator trigger. `774aede0d5a7a` creates the Subject and first revision together. `165b7e422b6c0` coalesces authority writes for the same home and transaction. `75864dd7f4171` removes one Source allocation submission on the ordinary single-label path. `dc91cab5c9b62` consolidates four Book home writes into one on the exact initial label path. `bd361cf327856` reuses the native birth proof to remove two separate authorship validation submissions. [Book counters](#apply-exact-book-counters-once-at-initial-label-close) · [Authorship proof](#reuse-source-enrollment-for-original-authorship) · [History seal acquisition](#history-seal-acquisition-in-one-native-exchange) |
| P1-2 cold publication and sparse cut | Incomplete | `17481685cd043` and `9147dfcc499c4` combine certified empty Discovery steps. The Subject sparse bound supports 33 Books and budgets up to 92 raw keys. `33a90df20c762` repairs the reproduced metered startup failure. A `mxeecr84-90eb3d98` published both seed indexes but the held protocol reached fenced pass four at 131 raw keys. Keep stock defaults for the full fixture. |
| P1-3 physical scale and schema | Incomplete | Redundant-index removal and routed erasure work landed in `a61a76079d983` and `927a66338af11`. The 64-leaf erasure layout was declined for the current placement after a slower indexed cursor and larger footprint. Keep Access's native interval constraint and the transaction-ID indexes used by incremental readers. The current 1 TiB placement fails 1B authored Books with intact erasure inventory and fails 3B and 10B even before counting that inventory. Configurable OpenSearch primary counts landed in `9dd06ad60c6c0` and passed native dual publication and ordinary one-to-two-shard rebuild. Revision `0461a82c505c3` saved about 3% in paired segments with exact rank and excerpt parity. [PostgreSQL decisions](#postgresql-partitions-and-index-constraints) · [Ranking text postings](#ranking-text-postings-and-attributed-evidence) · [Primary shard layout](#primary-shard-layout-for-both-search-families) · [Book storage floor](#book-storage-floor-on-a) |
| P1-4 Web, Reader and Community waterfalls | Incomplete | `5c07b25862c29` uses the installed Hosted Catalogue `partPath` route for exact Reader ancestry. `79e449e7ac048` overlaps the Reader closing requests and `641503697b1fb` combines the native Space opening reads. `13dfce6160353` composes the anonymous Global Subject subview on its admitted Overview and returns the available Book type frame in the same response. Combined Search facets and full route, hydration and asset measurements remain open. [Decisions](#reader-and-community-round-trips) |
| P1-5 maintenance and unaudited domains | Incomplete | `07130bf576972` and `e09311e3d5ecc` add the committed Messaging wake and validate its recipients. `f12a46a3f9a3c` and `97f7b3d9c3ba7` close the Library export control. Keep the remaining domain growth and correctness items open against their own contracts. |

Source checks for topology and admission, both publication paths and Reader are in
[HTTP admission](../../../services/kernel/src/http/admission.ts) ·
[Search worker](../../../services/kernel/src/search/work.ts) ·
[Discovery and Subject intake](../../../services/kernel/src/search/indexer.ts) ·
[Hosted Catalogue route](../../../services/kernel/src/content/hosted-chapters-routes.ts) ·
[Reader ancestry](../../../apps/web/src/books/reader/native-mapper.ts).

## Phase and contract decisions

| Original recommendation | Status | Decision and evidence |
| --- | --- | --- |
| Phase 0 redundant indexes and strict admission reuse | Implemented | The three indexes were removed and selected Detail admission was shared in `a61a76079d983` and `893008175033f`. Preserve native guards for each admitted statement and erasure effect. |
| Phase 0 matcher, release, registry, double validation and engine profile | Incomplete | `b069ff8055592`, `1b8da7febb8b8` and the bounded Definition commits cover selected work. The active relation observer already uses the bounded release reader outside a retained snapshot. Empty signed-in follow overlays still prove current account-home authority. `8217fe4e9a49c` reuses confirmed analyzer fingerprints across matching index incarnations. Keep exact JSON validation before Elysia body coercion so malformed inputs fail before authentication and retain their original pointer. Stock ranked Book serving omits the engine profile at its admitted bounded window. Other profiled captures use iterator counts as execution evidence. The general 2–3 engine-call budget remains open. |
| M15 and M16 document table and History body ceilings | Implemented | `6a9bc19d85ab0` enforces table-map budgets at the document boundary. `a87f9e34be746` charges History revision payload bytes before hydration. These are bounded-input guards with separate owner receipts. |
| M05 and Q40 bounded Definition and text caches | Implemented | `2cb6698cfa2fb` bounds retained releases, extensions and combined Definition bodies with a weak identity map for verified digests. `8217fe4e9a49c` reuses only confirmed incarnation-bound text tokens under count and byte limits. Each Discovery instance retains at most four freshness readers and one registry per admitted account-context mode. |
| Phase 1 statement lifetime and read custody | Incomplete | Bounded native statement lifetime and warm exchange landed in `ed67d4187ff03`, `75ddca3938f37` and `33a90df20c762`. The global timeout-only replacement, blanket prepared-statement conversion and one-transaction targets still lack representative evidence. |
| Q07 append-only prepared Search output | Implemented for new builds | `5a916e4d1e97e` stores bounded raw and output segments under the exact build generation. `3ecdad5e7dc97` retains Book relevance results with the terminal append. The native test exercises 100, 500 and 1,000 rows, interruption and deep indexed windows. Earlier inline builds use their original reader. |
| Q30 exact quantity ranges | Incomplete | `22d22885bc3ff` keeps evidence for non-round-trippable and non-point amounts unproven in both polarities. Its precision test covers a native amount that aliases the binary value 1 and verifies the projected candidate document. A mounted decimal-oracle candidate and final response comparison remains open. |
| Q31 bounded text and prefix | Implemented | `66a9584af4271` preserves a third result for incomplete text and prefix, including under Boolean negation, and passes unresolved candidates to the caller. The existing native case exercises cap-plus-one current text under index lag through Search, continuation and Suggest. B `mxf5p3zm-56338b5e` passed it and the mounted analyzer-reuse control at `3104c97297510`. [Native receipt](#post-ranking-work-on-the-ordinary-book-path) [Native case](../../../services/kernel/test/search/current-text-coverage-native.test.ts) |
| Q1 derive standing ballot authority locally | Implemented | The policy derives the default from the exact initialized Subject, with explicit changes staying in Access. The native comparison and temporal guard are recorded against P0-4. |
| Q2 universal stateless cursors and zero WAL | Declined | Exact retirement, lost replies, selected population and continued current disclosure require recoverable witness state. The selected bound-preserving Home and Search mechanisms are `2b1dfc0af0663`, `ac5cd68345fca` and `11af549861a45`. |
| Q3 reuse one snapshot or closing evidence | Incomplete | Owner-local reuse and current withdrawal proofs landed. `e7741f8399a19` closes published List Access with its recorded floor, and `56b8cc49bff0f` reduces the distinct Book opening preparation from three native exchanges to one. `e90e2e517c3bf` puts the stock keyword identity check into its native candidate close where the exact scope is covered. `3d5225df5e12b` and `b136d7f37fc49` reduce the direct retained opening from three native exchanges to one. The mixed comparison declined shared FINAL after no shared closes committed. The two-input FINAL join in `68554f3bdea60` passed focused correctness. `f611172c48bbb` withdrew it after matched A. `127fc40682331` observes current Book candidate Access on the identity cut with one fewer read transaction. `9e52bfe535895` combines current candidate content with the keyword closing packet for eligible Books. Matched A improved exact Search goodput from 5.05 to 7.30/s. The warm named Source attachment and rank-grant merge passed native correctness. Matched A measured lower goodput and `7fb42bb039c34` withdrew it. The complete post-ranking read cut still needs the native Source, disclosure and physical generation witnesses. [Named opening decision](#matched-a-decision-for-the-named-book-opening) · [Matched Book result](#matched-a-result-for-the-book-content-closing-packet) · [Native candidate Access](#native-book-candidate-access-at-the-ranked-identity-cut) · [Closing inputs](#read-published-book-card-closing-inputs-together) · [Retained opening](#native-opening-for-retained-book-ranks) · [Shared FINAL comparison](#retained-book-opening-and-final-mixed-comparison) |
| Phase 2 transaction-only erasure pointer and local rate bucket | Declined | Immutable Source and each recoverable artifact/role must remain discoverable. Speculative replica credits can strand unused quota, and charging within a rolled-back command changes the accepted-attempt budget. Exact duplicate capture removal and birth name changes are installed. |
| Phase 2 asynchronous Context, effect receipts and Auth consent | Implemented | `1eacbebb65240` moves Context repair to its native worker, `be443686df82d` batches Source roles, and `c983f9575c006` groups contiguous receipt-only admissions. The current Auth consent worker advances a bounded account/client page. Higher fanout and release qualification remain distinct gates. |
| Phase 2 fused Create and cross-home transport | Incomplete | `792d39f9bee81` runs the ordinary single-label Source membership, Fact, subject count, initial Page and Source seal in one native exchange when the Page closes immediately. Current authority, the real receipt and outbox fence, deferred validation and durable commit retain their boundaries. Shared bulk can keep separate, ordered per-home checkpoint acknowledgements. A claim that a Book has never been cited needs authoritative current credit evidence before skipping the reverse lookup. |
| Q5 mandatory one physical index and checkpoint | Declined | Subject and Discovery independently prove complete visibility, versioned effects and withdrawal. Native ready dispatch and shared transport can retain separate outcomes. The two-corpus design remains current. |
| Additional checkpoint shortcut suggested by WAL attribution | Declined | The durable zero checkpoint pins original payloads against cleanup. The native retention test demonstrates that inserting the pin prevents the same cleanup previously allowed. A candidate can batch admission of already-ready homes, commit all pins, then re-read the input before applying it. |
| Q4 ETag/body cache, Phase 3.2 partition/temporal redesign and Phase 3.3 larger OpenSearch layouts | Incomplete | A body cache must prove current disclosure before returning bytes or 304. Shard layout, physical routing, ranking equivalence and hot-row widths still need matched scale evidence. |
| Phase 3 Fact indexes, HOT updates and full-text mapping | Incomplete | The three proved redundant indexes were removed. Remaining index removals need plans for current and historical readers. Keep the two transaction-ID indexes used for ordered suffixes and previously running writers. Flattening nested terms changes match scope unless the replacement preserves per-value identity and phrase semantics. [PostgreSQL decisions](#postgresql-partitions-and-index-constraints) |
| Parallel track and the eight uncovered domains | Incomplete | Reader, Messaging, Library export and Global Context increments are listed above. Economy, Geo, Messaging, Footprint, Incentive, Achievement, Launcher and Zones still need a combined three-scale audit. R09 requires a mounted provider-fake reconciliation receipt with adverse evidence and duplicate, reordered and lost events. |

Neon's nine rejected experiments remain outside the rollout. The retained decisions cover the strategy rewrite,
larger buffers alone, prepared statements without round-trip savings, a two-partition split, lane-only widening,
artificial batching dwell, isolated micro-optimizations, a single-route throughput strategy, and simultaneous
CSS/JavaScript preload. [Owner decisions and counterexamples](audit-side-effects.md) ·
[Capacity and mixed controls](capacity.md) · [Checkpoint retention test](../../../services/kernel/test/history/subject-retention.test.ts)

## Direct proposal decisions at the current bottleneck

Single A control `mxexvamf-320ab0bd` recorded 2,718 first-page Search
refusals at the full normal entry queue. Its 120 traced Search permit
intervals had a median hold of 1,126.94 ms. The read stage spent
135.39 of the 144.76 summed permit-seconds. The same listener logged
1,808 Create normal-capacity refusals before credential verification,
123 at the normal entry queue and four displaced normal entries. It
logged zero bearer-lane refusals. The bearer split remains open for
authentication workloads that reproduce the original pressure.
The measured mix calls for less work per admitted read.

| Neon proposal | Decision on the observed path |
| --- | --- |
| P0-9 use shard-local scoring on a single shard | Declined for the current Book rank. OpenSearch 3.10.1 with the installed Discovery mapping and one PIT returned identical hits, scores and continuations across eight pages with both search types. Twelve alternating windows of 24 calls per arm gave a median paired change of −0.50%, with changes from −19.13% to +69.44%. The per-arm median was 2.52 ms for DFS and 2.94 ms for shard-local scoring. This component result gives no reliable gain. |
| P0-9 share physical metadata reads | The current rank check already asks OpenSearch for the physical UUID and mapping format in one metadata call. The final physical check belongs after ranking. Carry any reuse through the exact incarnation checks and price it before another mixed run. |
| Q4 versioned Detail bytes and 304 | Decline a conditional response based on the current Subject revision ETag or asynchronous invalidation alone. The mounted withdrawal receipt changed the returned imported label and Source record while preserving that ETag. A viable cache must check the current holder and dependency versions, including absent Source inputs, under a bounded native read before releasing either bytes or 304. Invalidation can reduce cache occupancy. Return a fresh causal session envelope. |
| Q3 one current read snapshot | Decline the combined first and retained Book variant. Mounted correctness and exact rollback passed. Matched A saved closing work and lowered aggregate goodput by 10.77%. Keep the earlier native Book Access reuse and combined closing packet. [Mixed decision](#matched-a-decision-on-the-book-snapshot-batch) · [First-page and recovery evidence](#direct-first-book-snapshot) |

The separate Detail singleton experiment reduced a local PostgreSQL
96-point window from 45.52 to 37.55 ms, about 0.083 ms per point.
This narrowed variant was set aside. The coverless extension stopped in
local setup before its assertions because History was not installed.
Neither went into the application. The OpenSearch experiment also stayed
out of the application. There is no new mounted or mixed capacity result.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/single-shard-dfs/run-local.sh
```

[Stock mixed grade](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/stock-pit-open-parking/paired-a/control-grade.json) ·
[Admission and permit stage grade](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/stock-pit-open-parking/paired-a/control-stage-grade.json) ·
[Native engine comparison](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/single-shard-dfs/local.log) ·
[Detail singleton probe](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/detail-singleton-exchange/foreign-point.log) ·
[Detail cache dependency contract](subject-detail-invalidation.md) ·
[Mounted same-ETag withdrawal](audit-side-effects.md#move-read-work-to-the-smallest-provable-boundary)

## Native checks and capacity

This section records the pinned run results and compares only the named workloads. The combined check uses a
private runner overlay for `fsync`, `synchronous_commit`, and `full_page_writes` on and the test OpenSearch
signer. The application code remains at the tested revision. The mixed diagnostic uses ordinary Subject and
Discovery publication and restores one source catalogue for both arms.
[Pinned source and commands](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/final-qualification) ·
[Runner overlay](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/final-qualification/durable-check-overlay.patch)

The registered A and B preflights and the 12:25 UTC rechecks returned SSH exit 255 when the proxy
closed the connections. Fresh, non-multiplexed SSH connections to both registered targets succeeded
at 12:39 UTC, including target identification and authentication. The single-A workload then started
with A as the only eligible host. The earlier C diagnostic retains the same 75/15/10 proportions in
its own host and offer-rate boundary.
[A restored connectivity](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/final-qualification/host-a-fresh-result.json) ·
[B restored connectivity](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/final-qualification/host-b-fresh-result.json)

### Commands and revision custody

Run the combined check in the private detached checkout at `ff1be212dac5c7c6fa34821f5731c94fdfc79a54`.
The runner overlay SHA-256 is `5b2f098706298386cfd0a89f3ef78cdd03fcca80a740da5e6627933dbdbab399`.
The first Book fixture-only rerun used `11eafaa457595` for rank-key forwarding. The consolidated
regression uses `f48d60e34dd29` to include the native kind directory reuse. Its fixture-only ancestors
are `16166bafde11b` for the named Book request witness and `a65bb924659da` for the separate cold
opening budget, with the existing interruption and publication checks and generation phase on timeout.
The mixed comparison stays pinned to `ff1be212dac5c`.
The later single-A comparison uses `f48d60e34dd29` in both arms.

```sh
bun scripts/remote-check.ts --allowed-hosts c --estimate-ms 470000 --max-ms 1500000 . -- \
  env BOOK_CREATE_PAIR=1 KERNEL_CHECK_CONCURRENCY=2 bun run --cwd services/kernel check --tests-only \
  test/search/book-word-filter-http.test.ts test/search/book-rank-window-reader.test.ts \
  test/search/subject-current-visibility-recovery.test.ts test/semantic/book-canonical-birth.test.ts \
  test/semantic/book-create-home.test.ts test/search/discovery-projection-custody.test.ts \
  test/search/discovery-book-dispatch.test.ts test/semantic/public-filter-generation-completion.test.ts

bun scripts/remote-check.ts --allowed-hosts c --estimate-ms 390000 --max-ms 1100000 . -- \
  env BOOK_CREATE_PAIR=1 KERNEL_CHECK_CONCURRENCY=1 bun run --cwd services/kernel check --tests-only \
  test/search/book-word-filter-http.test.ts

bun scripts/remote-check.ts --allowed-hosts c --estimate-ms 1150000 --max-ms 2200000 \
  --returns .temp/final-book-mixed . -- env BOOK_CREATE_PAIR=1 BOOK_FINAL_MIX_RATE=250 \
  bun run --cwd services/kernel check --tests-only test/search/final-book-mixed.test.ts

bun scripts/remote-check.ts --allowed-hosts a --estimate-ms 1150000 --max-ms 2500000 \
  --returns .temp/final-book-mixed . -- env BOOK_CREATE_PAIR=1 BOOK_FINAL_MIX_RATE=1000 \
  bun run --cwd services/kernel check --tests-only test/search/final-book-mixed.test.ts

bun scripts/remote-check.ts --allowed-hosts c --estimate-ms 800000 --max-ms 1800000 . -- \
  env BOOK_CREATE_PAIR=1 KERNEL_CHECK_CONCURRENCY=2 bun run --cwd services/kernel check --tests-only \
  test/search/book-word-filter-http.test.ts test/search/subject-current-visibility-recovery.test.ts \
  test/search/discovery-registry.test.ts -- --test-name-pattern \
  'ordinary Book filter HTTP|lost bulk ACK|Book filter dependencies|refinement applicability|released catalogue kinds|Account handled|Account-domain negation|canonical Discovery|mounted Book first page'

bun scripts/remote-check.ts --allowed-hosts c,b --estimate-ms 550000 --max-ms 1550000 . -- \
  env BOOK_CREATE_PAIR=1 KERNEL_CHECK_CONCURRENCY=2 bun run --cwd services/kernel check --tests-only \
  test/search/subject-current-visibility-recovery.test.ts test/search/preparation-gate.test.ts \
  test/search/worker-outcome-adapter.test.ts -- --test-name-pattern \
  'lost bulk ACK|recovered preparation waits|only search pauses'

bun scripts/remote-check.ts --allowed-hosts b --estimate-ms 490000 --max-ms 1300000 . -- \
  env BOOK_CREATE_PAIR=1 KERNEL_CHECK_CONCURRENCY=2 bun run --cwd services/kernel check --tests-only \
  test/search/subject-current-visibility-recovery.test.ts test/search/worker-outcome-adapter.test.ts \
  -- --test-name-pattern 'lost bulk ACK|only search pauses'
```

Reuse the 14 canonical-generation and Effects assertions at the unchanged tested source and the 12
subject-retention and relay-order cases at the pinned application revision. These are functional receipts
from the standard native test fixtures. The combined check above uses the durable runner overlay.
[Canonical and Effects receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/side-effects-wave-16/coordinate-wakes-corrected-checks-c.log) ·
[Retention and relay-order receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/side-effects-wave-16/checkpoint-retention-c.log)

### Results and open gates

The combined C run `mxd7c3vr-4e846cb0` returned 21 passes and 7 assertion failures across its seven
completed files, followed by a remote lifetime timeout with the eighth file pending.

| File or tested boundary | Result |
| --- | --- |
| Book rank-window reader | 11 passed |
| Discovery ordinary dispatch and projection custody | 8 passed across two files |
| Durable canonical Book birth and exact home admission | 2 passed across two files |
| Exact Book filter and rebuild | 1 failed. It returned the correct first page and Detail, then could not find a retained rank cut before resuming the split page. Retest `mxd7xowr-d0f01b4d` at `11eafaa457595` forwarded the signer and reproduced the same failure. Source inspection found that a named request stores the exact filter on the request bootstrap while referencing the published registration's shared read definition. The second fixture adjustment checks the named request capture and still requires the open native rank cut. |
| Installed Subject visibility and recovery | 6 failed at the initial 60-second readiness gate. None reached the injected interruption, recovery or visibility assertions. |
| Native public-filter generation completion | Remote lifetime timeout after 1,410 seconds, without a file verdict. A read-only query observed an adopted, sealed original Source and the Subject scan advancing in pass 3. An earlier run recorded three passes and one newer-writer failure in the standard check fixture. The revised newer-writer case subsequently passed on its own. |

[Combined check output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/final-qualification/final-combined-c.log) ·
[Signed fixture retest](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/final-qualification/signed-book-filter-retest-c.log)

The consolidated retest `mxd966wn-8b2ede29` at `f48d60e34dd29` passed seven registry cases and
the full Book journey after the rank-cut assertion was corrected. That journey verified ordinary and
editor exact continuation, current withdrawal, durable Create and receipt replay, and Discovery
replacement while Subject had its own published alias. The selected Subject lost bulk ACK test passed
its cold readiness prerequisite and failed before the interruption when the replacement Search service
tried to reuse a stopped scope preparation gate. The other five Subject cases were filtered out.

The stopped gate correctly refused work and must continue to do so. The service-restart correction
`e6de5539c6b96` gives the new service its own gates and lets registered workflow steps resolve the
active service when invoked. A pending workflow from the old service retains its original error.
The focused restart run `mxd9hiv8-62bf5778` on B passed the stopped-gate case. The lost-ACK test then
opened and resumed the real service, reached the interrupted native bulk, and observed release of the
transport grant as `parked`. Its prior assertion expected the grant to remain held. The second B
test stopped on a 404 before the initial Subject alias existed. The fixture follow-up `8ccc716a2a4ff`
requires the real parked grant, retains the same durable writer and checkpoint assertions, and waits
for the alias before making the first indexed read. Its B rerun selects just those two unresolved
cases. B run `mxd9ylhv-be3237f1` passed the lost-ACK case through real worker interruption, independent
home progress, and current publication recovery. It reused all 2,520 cached SQL analyses. The optional
worker-adapter control reached relation adoption and then queried the retired
`semantic.relation_facet_value` table. The separate Movie/TV withdrawal rerun was removed because
Book withdrawal was in the requested journey.
[C mixed command and sequencing](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/final-qualification/run-mixed-c.zsh) ·
[Consolidated receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/final-qualification/targeted-recovery-c.log) ·
[Focused restart check](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/final-qualification/restart-recovery.log) ·
[Parked recovery recheck](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/final-qualification/parked-recovery-b.log) ·
[Earlier Subject run](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/side-effects-wave-15/generation-isolated-c.log) ·
[Earlier focused newer-writer pass](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/side-effects-wave-15/generation-renewal-exact-c.log)

The earlier signed rerun spent 450 seconds waiting for host pressure to clear during dependency
preparation and 191 seconds in the test file, reaching the same stale SQL assertion. Reading the
stored capture owner before the next retry led to `16166bafde11b`. The consolidated run used one
40-second dependency preparation and a 387-second test command for three files. It delivered the
Book verdict and exposed a different Subject error after readiness. Host pressure itself had cleared
before preparation, and that part of the elapsed reduction is independent of batching.
A local directory-assembly probe over 41 kinds and 10,000 calls returned one cached directory for the
native registry and 10,000 assemblies for the same uncached inputs. It compared identical directory
contents. The measured work is directory assembly.

### Matched mixed result on single A

Native run `mxd9dyst-13844f41` completed both arms at `f48d60e34dd29`. Each arm offered 20,000
actions over 20 seconds, with 750/s Detail, 150/s Search and 100/s Create. The four genuine HTTP
listeners shared 32 configured HTTP permits and 40 data connections. Each arm restored the same
100-actor seed, matched the frozen exact search and Detail reference, and kept both native publishers
active. PostgreSQL 19 used the durability settings recorded below for C. The freshly reachable host
rebuilt its SQL analysis cache in 430 seconds before the fixture started.

| Arm | Operation | Correct in window | Correct RPS | Failed after dispatch | Unissued | Planned-arrival p95 |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Full wake | Detail | 1,886 | 94.30 | 12,986 | 0 | No finite score |
| Full wake | Search | 0 | 0.00 | 2,980 | 0 | No finite score |
| Full wake | Create | 4 | 0.20 | 1,994 | 0 | No finite score |
| Coordinate wake | Detail | 2,531 | 126.55 | 12,342 | 0 | No finite score |
| Coordinate wake | Search | 0 | 0.00 | 2,989 | 0 | No finite score |
| Coordinate wake | Create | 13 | 0.65 | 1,985 | 0 | No finite score |

All issued actions settled, with zero k6 drops. Full wake returned 17,960 HTTP 503s and 150
late correct responses. Coordinate wake returned 17,316 HTTP 503s and 140 late correct responses.
The `overloaded` counters accounted for 17,659 and 17,067 of the failures. HTTP held an average
of 36.6 and 37.0 leased PostgreSQL sessions during the windows. Both arms averaged about 19
sampled HTTP backends idle in a transaction. Search returned 20 and 11 complete correct journeys
after cutoff. Each operation fell short of the 95% successful-arrival coverage required to score
a finite p95.

| Arm | Queue | Pending at client drain | Oldest at drain | Pending after observation | Oldest after observation |
| --- | --- | ---: | ---: | ---: | --- |
| Full wake | Subject | 0 | Empty | 0 | Empty |
| Full wake | Discovery | 0 | Empty | 0 | Empty |
| Coordinate wake | Subject | 0 | Empty | 0 | Empty |
| Coordinate wake | Discovery | 0 | Empty | 0 | Empty |

Both checkpoints and physical indexes covered all 6 and 15 durable Creates respectively, including
late completions. The input corpus and arrival ordinals matched, while the intersection of successful
Create ordinals was empty. The stored inputs averaged 418.5 and 178.1 bytes per workflow, about 57%
smaller. The pair reached 94.50 and 127.20 total correct RPS. With the direction reversed on C
and saturation in both workloads, the paired diagnostics establish the payload saving and leave
throughput attribution open. A fell short of all three API floors. The indexed-database-read and
durable-database-commit controls and the 1B/3B/10B gates remain outside these runs.

[Single-A native receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/final-qualification/final-matched-mixed-a.log) ·
[Single-A score and queue evidence](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/final-qualification/final-matched-mixed-a.json) ·
[Single-A command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/final-qualification/run-mixed-a.zsh)

### Matched mixed result on C

Native run `mxd8f6uz-f53bcfca` completed both arms and returned its raw artifacts. Each arm restored
the same source seed with 100 actors, used four genuine HTTP listeners, and offered 5,000 actions
over 20 seconds at 250/s. Detail, Search and Create had 3,750, 750 and 500 planned actions. Search
checked the same exact first and next pages and linked Detail digest. Both publication workers
remained active. PostgreSQL 19 ran with `fsync`, `synchronous_commit` and `full_page_writes` on,
`shared_buffers=32MB`, `max_wal_size=256MB` and `wal_compression=off` in both arms.

| Arm | Operation | Correct in window | Correct RPS | Failed after dispatch | Unissued | Planned-arrival p95 |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Full wake | Detail | 2,011 | 100.55 | 121 | 1,555 | No finite score |
| Full wake | Search | 72 | 3.60 | 360 | 311 | No finite score |
| Full wake | Create | 55 | 2.75 | 229 | 208 | No finite score |
| Coordinate wake | Detail | 1,897 | 94.85 | 285 | 1,562 | No finite score |
| Coordinate wake | Search | 62 | 3.10 | 375 | 312 | No finite score |
| Coordinate wake | Create | 42 | 2.10 | 249 | 208 | No finite score |

Fewer than 95% of each operation's planned arrivals completed correctly within the window, so
the arrival-based p95 has no finite scored value. Successful HTTP-request p95s are available in the
raw grade. Across operations, full wake dispatched 2,926, with 700 HTTP 503s, 10 transport failures
and 78 late correct responses. Coordinate wake dispatched 2,918, with 767 HTTP 503s, 142 transport
failures and 8 late correct responses. All issued actions settled. Raw k6 drops were 2,075 and
2,082. The full-wake executor counted one extra slot at the window boundary. The table uses exactly
the 5,000 planned arrivals in both arms.

| Arm | Queue | Pending at client drain | Oldest at drain | Pending after observation | Oldest after observation |
| --- | --- | ---: | ---: | ---: | --- |
| Full wake | Subject | 31 | 13.512 s | 0 | Empty |
| Full wake | Discovery | 24 | 11.419 s | 0 | Empty |
| Coordinate wake | Subject | 11 | 12.356 s | 0 | Empty |
| Coordinate wake | Discovery | 0 | Empty | 0 | Empty |

The receipt audit found 63 and 43 durable Creates through client drain, with 12 shared successful
original ordinals. Each physical index then contained the corresponding 63 or 43 newly acknowledged
Books. Across both wake consumers, stored inputs averaged 418 and 178 bytes per workflow, a reduction
of about 57%. Correct total RPS was 106.90 and 100.05. The pair shows the payload reduction and full
coverage of these acknowledged origins. A throughput benefit is unverified. The smaller candidate
backlog followed fewer acknowledged writes, so it does not establish higher publication capacity.
The host cannot certify the single-A 750/150/100 floor or the audit's 100× projection.

Returned failure counters identified `index_not_ready` on 284 and 232 Search actions despite
verified seed visibility before load. The HTTP backends averaged 3.59 and 9.13 sampled
`WALWrite` waiters across 75 and 82 in-window samples. The worker backends averaged 3.93 and
4.33. These counts locate pressure during the run and leave the causal attribution open. Existing
stage counters narrow the next Search investigation to admission and first-page custody before a
second full mixed run is useful.

The local shell wrapper used the reserved zsh variable `status` after copying back its successful
native artifacts. The grade was regenerated directly from those original artifacts. No workload
was repeated for this repair.
[Mixed native receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/final-qualification/final-matched-mixed-c.log) ·
[Matched score and queue evidence](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/final-qualification/final-matched-mixed-c.json) ·
[Scoring command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/final-qualification/grade-mixed.py) ·
[Harness inputs and hashes](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/final-qualification/mixed-harness.sha256)

The earlier matched C Create-only diagnostic used four listeners, 100 scheduled Create offers per second,
the same restored seed and actors, and a 20-second window. It recorded 53.45 timely durable Creates/s
with publication active and 70.45/s after stopping publication at the covered seed. The ordinary arm
ended the additional 30-second observation with 907 Subject and 808 Discovery positions still pending.
With both publishers active, a later retained-WAL control counted 1,489 timely durable Creates and
1,493 commits through client drain. Its later checkpoints still owed 1,264 Subject and 1,158 Discovery
positions, with oldest ages of about 44.1 and 42.6 seconds. That control used a fresh roster.
[Matched Create-only diagnostic](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/side-effects-wave-15/book-create-matched-comparison.json) ·
[Ordinary retained-WAL control](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/side-effects-wave-16/ordinary-wal-retained-c.log)

### Remaining acceptance

The Book journey includes exact pages, live withdrawal, durable Create and replay, and Discovery
replacement. The installed Subject lost-ACK case includes a parked grant, worker termination,
independent-home progress and recovery. The subsequent A run covers the other
[Subject recovery and worker restart cases](#subject-recovery-and-worker-restart-on-a).
The durable generation-completion suite remains open.
Selected checks used `--tests-only`. Full compiler, lint and release qualification remain separate.

The next capacity decision should use the existing A failure classification to find which request
phases occupy the HTTP leases. Sample their wait and hold intervals before spending another full
paired run. A later change needs to reduce occupied intervals while preserving exact admission,
current disclosure, durable acknowledgement and both publication queues.

### Detail lease attribution and bounded related points

Native A run `mxdatj8u-82bb8812` used application revision `d599a231fa7d6` with an
observation-only fixture overlay. It issued all 12,000 scheduled actions over 12 seconds, with the
same four listeners, durability and active publication lanes as the qualification. The seed is
specific to this run. The outcome capture found 1,291 timely correct Detail responses, zero timely
correct Search journeys, and five timely durable Creates. Both indexes covered the seven durable
Creates through client drain. This one-arm diagnostic prices occupied HTTP leases.

| Route | Fully observed sample leases | Checkout wait p95 | Hold p95 | Total hold | SQL submission-to-reply wall time | App-observed between-SQL idle in transaction |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Detail | 3,175 | 4.34 ms | 90.57 ms | 76,238 ms | 73,869 ms | 2,093 ms |
| Search | 1,130 | 10.86 ms | 114.53 ms | 25,208 ms | 24,330 ms | 579 ms |
| Create | 74 | 5.45 ms | 137.06 ms | 2,179 ms | 2,061 ms | 76 ms |

The observer sampled one in four requests per route per listener. PostgreSQL recorded an average
of 19.63 HTTP backends idle in a transaction over 60 samples. Application-side SQL intervals
include time until the client handles the reply. PostgreSQL can become idle within one of those
intervals. Detail's `BEGIN`, `SET` and `COMMIT` accounted for 5,046 submissions and approximately
23,152 ms of wall time, about 30% of the sample lease total. The largest named statement family
was the anonymous permission formula, with 1,578 submissions and 8,652 ms. Keep live permission
evaluation on the addressed snapshot. The control and deadline SQL spans show where fewer
round trips can reduce lease occupancy. The profile sums overlapping operations. A paired run
is needed to estimate the change in capacity.

`7e61ca8aa3165` combines the bounded per-home related Subject and identity point probes into one
statement per read phase. Each point carries its exact route, Subject and home bounds. The caller's
snapshot, authorization and redirect checks still apply. The merged Detail assembly counts
statements per property as it builds the display, preserving the existing relation and scalar caps.
`d599a231fa7d6` updates the direct Edition and Consent callers to use the same points.
`9fdf86a3fe779` dispatches the compiled statement directly, avoiding a separate runtime type
probe. The exact dispatch test counts the native commands at the checked-out client.

Native run `mxdb9eqb-b1f3f265` at `9fdf86a3fe779` passed six tests. The two-home fixture observed
one command for each of the identity and label batches, rejected a mismatched home binding, and
checked exact labels, visibility changes, redirect behavior, Edition's pinned identities and
Consent's current Access decisions. The earlier mounted Detail run at `7e61ca8aa3165` passed the
two original HTTP reader cases. The historical Edition HTTP fixture reached a retired Realm route
while building its seed. The direct Edition check exercises the updated read owner without that
fixture prerequisite.

[A diagnostic receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/detail-lease/profile-native-a.log) ·
[Lease score](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/detail-lease/profile-native-a-grade.json) ·
[Related-point and Consent receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/detail-lease/compiled-related-native.log) ·
[Fixture observer](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/detail-lease/profile/services/kernel/test/search/book-lease-profile.ts)

### Bounded Detail transaction setup and Search receiving

`6832a63e2df46` puts the repeatable-read opening and local statement timeout in one Simple
Query exchange for selected anonymous Global Detail reads. Both native command replies and open
transaction status must arrive before the read callback. An individually metered owner retains
both admission points. The existing lifetime owns each terminal commit, confirmed rollback or
connection discard. The PostgreSQL control confirmed a repeatable-read, read-only transaction
with the requested local timeout, restoration on rollback and recovery from a rejected setup.
`5258204711143` passes an explicit false flag when the Detail option is absent, matching the tested
branch decision and the type contract for exact optional properties.

The merge follow-up `mxdbhjqw-da8d1b05` at `9fdf86a3fe779` reached Search receiving and failed
on the repeated undeclared SQL fingerprint
`1213e268b784b0be38b2bdfc19e1c8d5e8df238e4cfc864ae846d0601677d849`. Search left the
native merge publication pending. `69dbbce2783c5` aligns the exact receiving declaration with
the compiled one-row public Rating read already used by Search. Its work bound is unchanged.
[First failed merge reproduction](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/detail-lease/compiled-related-merge.log) ·
[PostgreSQL setup control](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/detail-lease/batch-open-protocol.log)

The combined check uses the same disposable PostgreSQL and OpenSearch fixtures, with durability
enabled and both Search publishers active during the mounted merge.

```sh
bun scripts/remote-check.ts --allowed-hosts b,c --estimate-ms 340000 --max-ms 1100000 . -- \
  env BOOK_CREATE_PAIR=1 KERNEL_CHECK_CONCURRENCY=2 bun run --cwd services/kernel check --tests-only \
  test/semantic/read-statement-lifetime.test.ts test/semantic/read-transaction-lifetime.test.ts \
  test/semantic/request-deadline-reads.test.ts test/semantic/subjects-http.test.ts \
  test/semantic/merges.test.ts -- --test-name-pattern \
  'combined transaction setup|late checkout|uncertain phases|expiry retires|nested reads reuse|semantic read|expired subject read|public Detail shares|a read returns the subject|survivor gathers the links'
```

Run `mxdbs4uo-71c1130c` at `6832a63e2df46` passed ten selected cases. The native transaction
test counted one opening exchange, checked isolation and the timeout on its PostgreSQL backend,
verified rollback after a rejected setup and confirmed the original setting and backend were
reusable. It also observed distinct setup statements for a metered pool. Both mounted Detail
cases passed, including the combined setup on the actual HTTP path. The original merge test
passed and confirmed the published redirect and consolidated links. Recoverable serialization
and Search receiving retries occurred before successful publication. The run exited with one
fixture failure because the mounted 503 test had no receipt key. `4e207e787e662` adds the standard
test receipt key. Follow-up `mxdc0bek-68d9faf8` then reached the endpoint and logged deadline
expiry before database dispatch. The one-millisecond fixture budget prevented its database
delay from being exercised in either attempt. `977ad7cbe6206` warms the mounted request with
a realistic budget, delays the checked-out read beyond it and checks recovery on the same path.
Both follow-ups select the single affected case.

Run `mxdc79af-c28e276f` at `977ad7cbe6206` passed that case on C on the first attempt. The
ordinary HTTP path returned 404, then a retryable 503 with `deadline_exceeded` after checkout,
then 404 after the induced delay was removed. The ten earlier passing cases retain their native
receipts. The final fixture-only run reused them. For this batch, measuring the isolated follow-up
on C took about 116 seconds. The preceding run on B took about 199 seconds, with its dependency
phase spending roughly 102 seconds waiting for host pressure to recover. These are observed run
times for different fixture revisions. Later capacity qualification should price the next
combined application revision with the matched single-A offer schedule.

```sh
bun scripts/remote-check.ts --allowed-hosts b,c --estimate-ms 160000 --max-ms 650000 . -- \
  env BOOK_CREATE_PAIR=1 KERNEL_CHECK_CONCURRENCY=1 bun run --cwd services/kernel check --tests-only \
  test/semantic/request-deadline-reads.test.ts -- --test-name-pattern 'expired subject read'

bun scripts/remote-check.ts --allowed-hosts c --estimate-ms 160000 --max-ms 650000 . -- \
  env BOOK_CREATE_PAIR=1 KERNEL_CHECK_CONCURRENCY=1 bun run --cwd services/kernel check --tests-only \
  test/semantic/request-deadline-reads.test.ts -- --test-name-pattern 'expired subject read'
```

[Combined native receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/detail-lease/detail-and-merge-native.log) ·
[Initial mounted deadline follow-up](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/detail-lease/mounted-deadline-native.log) ·
[Mounted deadline during a read](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/detail-lease/mounted-deadline-during-read-native.log)

### Search and Create under shared native admission

The original single-A candidate issued all 3,000 Search requests. Its listener logs recorded 2,892
Search overloads, including 2,852 from the shared queue's full admission branch and 31 from the
pre-verification capacity guard. These counts select request IDs minted inside the offered window.
The score independently reported zero timely correct Search journeys and eleven late correct results.
On the separate lease attribution run, the anonymous opening SQL appeared once for each of the
456 sampled Search requests and accounted for 3,748 ms of SQL submission-to-reply time. The
opening gates then ran before native Search admission. The earlier admission structure also let
Create charge its rate bucket under one normal permit and queue again for its body.

`5829387bad3fa` keeps the configured active, normal queue and shared queue ceilings. A full
normal queue can admit a shorter class by refusing a longer class's most recent eligible pending
request. Service rotates among Subject Search, Subject Create and the other native operations.
The signed capacity preflight applies the same room check as the actual queue, with unchanged
credential verification before work. Health and bearer lanes keep independent running budgets.
The experimental Admission tests covered displacement, per-class FIFO order and funded return custody.

`4bf28c94931c2` uses the acquired normal permit for the Search, Advanced Search and Geo opening
gates on the Subject Search endpoint. It keeps their order relative to validation and their
existing close checks on the admitted request. `7295471e9ff99` uses one normal permit for the
existing native rate charge and the Subject Create body. Every admitted HTTP attempt, including
receipt replay, still uses the original write rate stage. Rate charging and the command start
after that permit is acquired. The database receipt, publication and retry
paths remain in their existing owners.

The pure admission suite passed ten cases. The first mounted check passed 13 existing cases.
Its new fixture used the legacy Elysia registration order and failed before reaching admission.
The mounted Book Search replacement subsequently passed and observed zero opening queries while
queued, followed by one query and the current `platform_closed` response. The B run
`mxdcpezh-8e15569c` at `4bf28c94931c2` passed 14 selected cases, including live closing
permission, grouped Search and metadata continuation. One separate Suggest assertion failed
because the router silently drops an unknown query parameter and returned 200. The installed
router reproduced that behavior with an isolated closed query schema. The Suggest source is
unchanged in this batch.

The durable C run `mxdcta68-207adf2e` at `7295471e9ff99` passed all nine selected Create
tests and the selected compiler, lint and format scope. The mounted permit case confirmed zero
rate spends and no effective release read on refusal, then one charge and one native permit for
each of successful creation and byte-identical replay. The regression also exercised a
conflicting writer, both uncertain commit outcomes and deadline rollback.

Final FIFO run `mxdd4sse-ee60627f` verified no platform opening SQL on a refused Book Search
and one native permit for Create and replay. The standalone closing-permission case then exposed
an extra SQL dispatch on the cold, ordinary one-group opening. Its earlier wider test warmed the
driver path in preceding cases. `9d1bb1a717be4` replaces ordinary opening dispatch with the
compiled query and its codec. Authoritative-time and metered scopes retain their original
transport and accounting. The follow-up isolates the cold Search fixture and exercises its
ordinary platform and mounted Zone callers. C run `mxddaai1-b22411ad` at `9d1bb1a717be4`
passed all eight selected cases, covering the standalone close check, native platform open,
close and grant behavior, and Zone replay and current membership. The final FIFO and compiled
opening checks together cover the affected mounting and gate paths.

The paired A fixture uses `5829387bad3fa` in both arms. A private fixture flag suppresses
the route classes in the control. Both arms restore one durable database seed, use the same
actor schedule and exact Book reference, and run both publishers with coordinate wakes.
The pair isolates queue policy. It precedes the Search gate and Create preflight changes.

| Single-A arm | Correct Detail/s | Correct Search/s | Correct Create/s | Total correct/s | Failed scheduled originals | Unissued scheduled originals |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Shared FIFO | 172.85 | 0 | 1.25 | 174.10 | 16,384 | 0 |
| Rotating classes | 55.85 | 0.05 | 1.00 | 56.90 | 18,793 | 0 |

Run `mxdck89f-1d29f356` used 20 seconds of scheduled arrivals per arm. Each arm settled all
20,000 planned originals. The rotating arm issued five additional ordinals beyond the plan.
The route scores exclude those ordinals. No route reached 95% timely correctness, so the planned
arrival p95 is unbounded for both arms. Through client drain there were 29 durable Creates with
shared FIFO and 25 with rotation. Subject and Discovery each covered every one of those commits,
with zero pending and no oldest pending age at drain or at the final observation.

Rotation removed 223 Search enqueue refusals in the in-window listener counts and completed one
more timely Search journey. Total timely throughput fell 67.3%, with fewer timely Detail and Create
outcomes. `c5307c6c395ec` restores the shared FIFO. Class partitioning can redistribute waiting
positions. A later capacity decision needs the cost of an admitted Search and the effect of
removing early gate and Create queue work.

The paired run took about 13.4 minutes. From worker boot to the exact first and continuation page
reference, the two arms spent about 297 and 280 seconds. The two offered windows took 20 seconds
each. Local admission tests and the two selected mounted checks isolated the code effects.

```sh
bun test --config /dev/null services/kernel/test/admission-yield.test.ts

bun scripts/remote-check.ts --allowed-hosts a --estimate-ms 1150000 --max-ms 2500000 \
  --returns .temp/final-book-mixed . -- env BOOK_CREATE_PAIR=1 BOOK_FINAL_MIX_RATE=1000 \
  bun run --cwd services/kernel check --tests-only test/search/final-book-mixed.test.ts

bun scripts/remote-check.ts --allowed-hosts c,b --estimate-ms 240000 --max-ms 900000 . -- \
  env KERNEL_CHECK_CONCURRENCY=2 bun run --cwd services/kernel check src/search/http/routes.ts \
  test/admission.test.ts test/search/routes.test.ts test/search/route-authorization-deadline.test.ts \
  -- --test-name-pattern 'mounted Book Search claims|search and suggest|signed Book search|denied subject:read|malformed bodies|service problems|semantic readiness|grouped release|without a search service|kernel instant|initial counts|opaque metadata continuation|late authorization checkout|expired current check|mounted anonymous Book result'

bun scripts/remote-check.ts --allowed-hosts c --estimate-ms 240000 --max-ms 900000 . -- \
  env BOOK_CREATE_PAIR=1 KERNEL_CHECK_CONCURRENCY=1 bun run --cwd services/kernel check \
  src/http/app.ts src/http/request.ts src/semantic/http/subjects.ts test/semantic/subjects-http.test.ts \
  -- --test-name-pattern 'Book create and its replay|a Book create replays|a create is 201|a committed Book create|a create needs|a queued creation|deferred source check|ordinary Subject POST'

bun scripts/remote-check.ts --allowed-hosts c --estimate-ms 220000 --max-ms 880000 . -- \
  env BOOK_CREATE_PAIR=1 KERNEL_CHECK_CONCURRENCY=2 bun run --cwd services/kernel check --tests-only \
  test/admission.test.ts test/search/route-authorization-deadline.test.ts \
  test/semantic/subjects-http.test.ts -- --test-name-pattern \
  'mounted Book Search reads the current platform opening|mounted anonymous Book result closes both gates|Book create and its replay'

bun scripts/remote-check.ts --allowed-hosts c --estimate-ms 190000 --max-ms 780000 . -- \
  env BOOK_CREATE_PAIR=1 KERNEL_CHECK_CONCURRENCY=2 bun run --cwd services/kernel check --tests-only \
  test/search/route-authorization-deadline.test.ts test/access/gates/admission.test.ts \
  test/zones/page-window-replay.test.ts test/zones/subject-list-current-source.test.ts \
  -- --test-name-pattern 'mounted anonymous Book result closes both gates|closed gate returns|a gate grant admits|opening is public|a configured Zone list|Zone subject list rechecks'
```

[A admission comparison](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/search-admission/mixed-simple-a.log) ·
[Fixed-window route scores and publisher checks](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/search-admission/mixed-simple-a.json) ·
[Overload origin counts](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/search-admission/mixed-overload-origins.json) ·
[Paired fixture hashes](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/search-admission/mixed-input.sha256) ·
[Search opening checks](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/search-admission/native-search-opening-c.log) ·
[Create permit checks](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/search-admission/native-create-shared-permit-c.log) ·
[Final FIFO contract checks](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/search-admission/native-final-fifo-c.log) ·
[Compiled opening checks](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/search-admission/native-compiled-opening-c.log) ·
[Isolated query normalization control](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/search-admission/elysia-query-control.jsonl)

### Work inside an admitted Book Search

The fixed mixed scenario scores the first ranked Book page, its continuation and a linked Detail
as one original. At 150 correct Search originals per second this calls for 150 first rankings,
150 cursor pages and 150 linked Details per second, in addition to the 750 standalone Details.
The earlier single-A lease profile at `d599a231fa7d6` captured the stock path during mixed load.
The sampled named Source attachment, scoped rank claim, serving PIT retention and named START
accounted for about 5.48 seconds of combined SQL submission-to-reply time. Those intervals
overlap and the 12-second run had zero correct Search originals before cutoff. These samples
identify work on the stock path. They cannot price a successful complete journey.

The installed signed rank path can serve an eligible first page without opening a request-owned
PIT, and its continuation reuses the exact retained order. Current authorization, withdrawals
and candidate checks still apply. The publisher's defaults allow four in-flight attempts and
64 charged attempts per grant. At 150 first rankings per second an all-signed path would need
mean engine occupancy below 26.7 ms and 64 useful attempts per 427 ms, even before turnover and
fallback charges. The first discriminator uses a warm, exact Book fixture with both publishers
running. C run `mxddq83k-dd2d6bad` mounted the signed reader, selected ordinary PIT fallback,
and counted zero grants and zero signed windows before the page split and after continuation.
The first and continuation pages returned HTTP 200 and matched the exact fixture order. The
continued page in the probe took about 104 ms. First-page requests around that split took about
172 ms. These are individual unloaded requests on C. The signed path still needs a fixture
that proves a usable grant before timed traffic.

The strongest bounded stock alternative combines the named Source attach and rank claim. A
matching write can commit while the attachment waits for a foreign-key lock. The claim must
then take its own fresh SQL command snapshot. The existing two-command control documents that
boundary. A combined implementation would still have to prove the exact original attempt,
both work charges and commit custody. Sharing physical PITs would additionally owe independent
reference and retirement proof. Use the admitted route evidence before changing either owner.
[Earlier two-command control](serving-design-derivation.md#L1280) ·
[Installed signed rank reader](../../../services/kernel/src/search/book-rank-window-reader.ts)

Commits `a3675bb0b4197` and `be09deda15a75` keep the closed page envelope, hit count and cross-hit checks, with one schema
check per hit per admission. Both pre-cursor admission and wire admission stay in place. The
default Search and feed wrappers own their requests once before asynchronous work and pass them
to the private opener. Direct retained opens take their own snapshot. The initial C run caught
the missing snapshot at that direct entry and one unused import, both corrected in `be09deda15a75`.
The ownership copy detaches nested credit qualifier objects as well as the enclosing array.

The private comparison loads the previous page validator directly from `641057ba8f0f8`.
Each paired sample alternates the two implementations on the same mixed-owner page and a
20-Book page. It measures process CPU per validation, excluding fixture creation and warmups.
The median of six paired samples of 1,600 admissions per arm fell from 22.60 to 15.25 µs for
the mixed page and from 35.92 to 29.16 µs for the Book page, reductions of 32.5% and 18.8%.
The Book page saved about 6.8 µs per admission. These are validator timings. The exact HTTP
journey measure and its throughput target include substantially more work.

The same C run passed all four validator cases, including the private CPU comparison.
The ordinary Book journey completed its exact result, continuation, Create replay,
withdrawal and two-owner rebuild assertions. The final availability assertion failed.
Two first-page attempts returned HTTP 409 with `subject_home_position_changed` after an
existing Book became eligible. The fixture allowed one restart. The fourth attempt returned
the exact expanded page, 1.44 seconds after polling began. Keep the assertion and the
current Source check. The next serving observation needs to distinguish a mismatched
opening position, a changed home epoch, and a newer home position without a Book
continuity proof. Those conditions share the same refusal today.

The A retest `mxddyaw1-d7e09f9c` at `be09deda15a75` passed all nine request-ownership
cases. Only the affected suite was repeated. The completed C validator samples and Book
journey observations remain attached to their original revision.

```sh
bun scripts/remote-check.ts --allowed-hosts c --estimate-ms 470000 --max-ms 1600000 . -- \
  env BOOK_CREATE_PAIR=1 KERNEL_CHECK_CONCURRENCY=2 bun run --cwd services/kernel check \
  src/search/default-discovery.ts src/search/discovery-request.ts src/search/http/discovery/page.ts \
  test/search/discovery-http-families.test.ts test/search/discovery-request-ownership.test.ts \
  test/search/book-word-filter-http.test.ts

bun scripts/remote-check.ts --allowed-hosts a --estimate-ms 120000 --max-ms 540000 . -- \
  env KERNEL_CHECK_CONCURRENCY=1 bun run --cwd services/kernel check --tests-only \
  test/search/discovery-request-ownership.test.ts
```

[Native Book and validation comparison](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/search-read-cost/native-check-c.log) ·
[A request-ownership retest](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/search-read-cost/ownership-recheck-a.log) ·
[Private probe hashes](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/search-read-cost/probe-input.sha256)

### Native Book candidate cut and registry reuse

The B diagnostic `mxde6jhe-1cdffcc6` at `85220e182ee5b` passed the full Book journey with
durable commits and both publication owners running. During the existing Book's eligibility
transition, its first request returned 503 at native FINAL and the second returned the exact
expanded page. The transition took 650 ms after polling began, with zero restarts. Neither
opening/closing position nor suffix instrumentation fired. B did not reproduce the C refusal.
The two C refusals remain attributed only to the candidate home-position comparison.

The stock candidate reader can return an exact home epoch and opening position even when
QUERY supplies no identity-owned term packet. `6a320aaf481e2` carries that cut into the native
anchor recheck for literal Book candidates in the mounted Book view. It leaves relation, live
Subject anchor and whole-page rank checks in their existing owners. The deterministic cases
exercise a proven unrelated advance, an epoch change and an advance without the proof. An
ordinary route without the Book-view rank contract still requires its original position.

`6affe90b1515b` keeps one validated registry per Account hydration mode on each mounted
Discovery service. It reuses a registry only when the freshly selected immutable release,
language order, owner dispatch and omission metadata agree. Readiness and authorization are
still read on each request. The Book opening regression drives three consecutive first pages
and checks the assembly count separately from the number of current Review readiness reads.
A local screen with 40 catalogue registrations spent a median 18.76 µs of process CPU per
uncached registry assembly. This establishes the scale of the avoided work, excluding any
contention or end-to-end effects.

B run `mxdeho84-20b06ddc` at `6a320aaf481e2` passed 26 cases across request ownership,
current disclosure and the full Book journey. During the newly eligible Book's transition,
the first request received 503. The second returned the exact expanded page after 542 ms
with zero restarts. Exact continuation, the dual-index rebuild, durable replay and withdrawal
also passed. This verifies the candidate cases and the complete journey on B. The earlier
C transition failure remains a separate observation.

`8c1b146c4af27` also reuses the digest of a native registry's immutable kind directory for the
same freshly observed omission bytes. A changed omission, a different directory or a different
registry uses the original digest derivation. The local probe checked byte-equivalent digests
for stable omissions, changed state, return to earlier state and a different directory order.
On 41 kinds, six alternating samples of 2,500 calls each reduced the median process CPU of the
repeated digest from 208.59 to 1.61 µs. This is a measurement of digest generation alone.
[Digest probe](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-anchor-cut/registry-digest-probe.ts) ·
[CPU samples](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-anchor-cut/registry-digest-cpu.json)

```sh
bun - < /home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-anchor-cut/registry-digest-probe.ts

bun scripts/remote-check.ts --allowed-hosts c,b --estimate-ms 460000 --max-ms 1500000 . -- \
  env BOOK_CREATE_PAIR=1 KERNEL_CHECK_CONCURRENCY=1 bun run --cwd services/kernel check \
  --tests-only test/search/book-word-filter-http.test.ts

bun scripts/remote-check.ts --allowed-hosts b,c --estimate-ms 470000 --max-ms 1500000 . -- \
  env BOOK_CREATE_PAIR=1 KERNEL_CHECK_CONCURRENCY=2 bun run --cwd services/kernel check \
  --tests-only test/search/discovery-request-ownership.test.ts \
  test/search/query-privacy-current-disclosure.test.ts test/search/book-word-filter-http.test.ts

bun scripts/remote-check.ts --allowed-hosts a --estimate-ms 630000 --max-ms 1800000 \
  --returns .temp/final-book-mixed . -- env BOOK_CREATE_PAIR=1 BOOK_FINAL_MIX_RATE=1000 \
  bun run --cwd services/kernel check --tests-only test/search/final-book-mixed.test.ts

bun scripts/remote-check.ts --allowed-hosts b,c --estimate-ms 280000 --max-ms 1000000 . -- \
  env BOOK_CREATE_PAIR=1 BOOK_RANK_NATIVE_CHECK=1 KERNEL_CHECK_CONCURRENCY=1 \
  bun run --cwd services/kernel check --tests-only test/search/book-word-filter-http.test.ts
```

[B transition diagnostic](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-anchor-cut/native-anchor.log) ·
[Combined native check](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-anchor-cut/native-combined.log) ·
[Private diagnostic patch](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-anchor-cut/anchor-diagnostics.patch)

The prior test overlay configured a synthetic lifetime on the Kernel side and supplied only the
signing keys to OpenSearch. A receiver can sign a scorer receipt without the host lifetime lock,
but the publisher requires the receipt's lifetime to match its configured lifetime. The stock
single-A run preserves that workload setup for comparison. The isolated signed probe supplies the
same real boot/device/inode domain to both processes and mounts the exact file read-only. It checks
a real signed receipt before building the fixture and requires a grant and a durable signed window
for exact first-page and cursor results.

B run `mxdevthl-6ac2f07c` at `8c1b146c4af27` passed the isolated signed-reader probe. The
signed capture receipt attested to the configured lifetime. The published Book generation had
one active grant and no prior window. The split page and exact continuation took 99.7 ms and
62.4 ms respectively, and the database retained one signed window after continuation. The
preceding correct request took 350.7 ms. These individual requests establish mounted serving
and continuation with the signed window. Signed throughput and capacity under shared admission
remain open. The next matched run should count signed starts, continuations, fallback causes,
grant turnover and route lease time within the offered window.
[Signed receiver probe](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-anchor-cut/native-signed.log) ·
[Signed fixture patch](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-anchor-cut/signed-fixture.patch) ·
[Signed fixture hashes](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-anchor-cut/signed-overlay.sha256)

### Stock single-host A after the Discovery changes

A run `mxdepepw-b4f8d37c` used `8c1b146c4af27` with the ordinary shared admission queue on
four HTTP listeners. The 20-second window offered 750 Detail, 150 Search and 100 Create
originals per second. Each Search original required the exact first page, continuation and
linked Detail. Both publication owners finished the seed, and the pinned reference completed
before offered traffic began. PostgreSQL fsync, synchronous commit and full-page writes were on.

| Original | Offered and issued | Correct by cutoff | Correct RPS | Failed | Correct after cutoff | Unissued |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Detail | 15,000 | 2,895 | 144.75 | 11,977 | 128 | 0 |
| Search journey | 3,000 | 0 | 0 | 2,994 | 6 | 0 |
| Durable Create | 2,000 | 25 | 1.25 | 1,972 | 3 | 0 |

All 20,000 planned originals settled, with 16,943 HTTP 503 failures. No operation completed
95% of its originals correctly before cutoff, so scheduled-arrival p95 is unavailable for
all three. A success-only response percentile would omit the missed requests.

| Publication owner | Durable originals covered | Pending at client drain | Oldest pending at client drain | Pending after observation | Oldest pending after observation |
| --- | ---: | ---: | --- | ---: | --- |
| Discovery | 28 of 28 | 0 | None | 0 | None |
| Subject | 28 of 28 | 0 | None | 0 | None |

Both physical copies contained all 28 generated Books, and the receipt replay check succeeded.
The measured publication debt covers accepted durable originals. The 100 Create originals per
second target remains unsatisfied. Mounted server logs contain 2,890 Search overload refusals
at native enqueue and 37 before or during bearer admission. The issuer observed only 19 valid
Search first pages, eight valid continuations and six valid linked Details. The latest stock run
still needs more admission and serving capacity. It does not establish a throughput benefit
from the measured registry CPU saving.

The four HTTP processes held 726,495 pool lease-ms over the offered window, or 36.32 of
40 pool connections on average. Across 99 PostgreSQL snapshots of the same window, the
HTTP sessions averaged 20.33 idle in a transaction and 7.49 active. Pool sampling and
server activity have different scopes. These counters locate occupied client transaction
time and cannot assign it to individual routes. A larger admission queue would leave that
occupancy in place. The next throughput comparison should price complete lease lifetimes
along with HTTP admission.

The earlier A FIFO control reached 172.85 Detail, zero Search, and 1.25 Create correct RPS.
Both runs used the same offered shape and grading. They used separate database seeds and actor
identities, so the difference in Detail throughput does not isolate an implementation effect.

[A run log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-anchor-cut/mixed-a/native-mixed-a.log) ·
[Arrival and publication grades](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-anchor-cut/mixed-a/grade.json) ·
[Mounted overload counts](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-anchor-cut/mixed-a/overloads.json) ·
[HTTP lease and PostgreSQL state counts](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-anchor-cut/mixed-a/http-session-cost.json) ·
[A fixture hashes](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-anchor-cut/mixed-a/probe-input.sha256)

### Related Detail snapshot

The earlier mounted lease profile at `d599a231fa7d6` showed a separate related Summary snapshot
after the related label read for successful ordinary Book Details. `425d4cbf8572b` reads the
labels, current Definition release and related Summary from one repeatable-read snapshot while
holding the ordinary native permit. The related source identities and selected targets each
receive the corresponding native permission decision. Cover and source checks use that snapshot,
and final imported-source disclosure still closes after page composition. The published Book
Summary also uses the existing unmetered combined transaction setup.

The mounted SQL observer checks that the related label and Summary statements use the same
connection and have no terminal command between them. The same test covers the response
labels, Summary type, hidden related Subject and anonymous session component. The selected
Book card test verifies published Summary liveness across locale and visibility changes.
B run `mxdfgene-0b3f780a` at `425d4cbf8572b` passed both selected HTTP cases and the native
Book card case. The selected compiler and quality check returned zero. Its project-wide
compiler output still contained diagnostics outside the four selected files.

```sh
bun scripts/remote-check.ts --allowed-hosts b,c --estimate-ms 300000 --max-ms 1100000 . -- \
  env BOOK_CREATE_PAIR=1 KERNEL_CHECK_CONCURRENCY=2 bun run --cwd services/kernel check \
  src/semantic/subject-reading-application.ts src/semantic/book-card-publication-store.ts \
  test/semantic/subjects-http.test.ts test/semantic/book-card-publication-store.test.ts -- \
  --test-name-pattern 'public Detail shares|a read returns the subject|native Book card delivery'
```

[Mounted Detail checks](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/detail-read-cut/native-detail.log)

#### Check compact public Book relation disclosure in the holder preview

`cdfbe698413a1` composes the existing candidate disclosure query
into the native Book relation preview. It checks hide, record
lifecycle, retraction and statement disclosure against the same
client snapshot as the exact current compact assertion. The
caller consumes the result for the exact holder, property,
statement and slot. Signed-reader overlays, imported Sources, and
expanded or unproved slots still use their current read paths.
The ordinary foreign-target authorization and slot diagnostics
remain in the response path.

C `mxj5vmfz-87d9f5d6` passed the grouped native holder and
related-target withdrawal case with 37 assertions. The published
card case failed on the ordering of two independent Access
observations. `39bf5bd9981d2` checks that both observations occur
with the expected query counts. The next C run reached the new
compact-disclosure assertions, then found zero separate recording
Source reads in both arms. `68d305aed3e39` limits the optimization
to the demonstrated disclosure saving and retains the existing
recording Source lookup. The early placement attempt was
interrupted before the native command to protect the running C
mixed window. The grouped holder result was reused for the
remaining card check.
[Combined mounted attempt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-detail-native-link-disclosure/native-c.log) ·
[Card control with no separate recording Source reads](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-detail-native-link-disclosure/card-c.log) ·
[Interrupted placement](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-detail-native-link-disclosure/native-local.log)

C `mxj670co-60eb6199` passed 203 assertions on
`68d305aed3e39af9271e3c9532b4bbf5e8149277` with zero reruns
and durable PostgreSQL. The forced stock read submitted the
exact author candidate in the separate concealment query. The
native read omitted that submission and matched the response.
The case checks bilingual terms, compact hide, adopted
statements, imported Source takedown and related-author
withdrawal. It establishes the saved submission for qualifying
previews. This Detail change postdates the combined C mixed run.
Standalone and mixed throughput on the final Detail source are
unmeasured. Scoped lint and formatting passed. The mounted
command used tests-only mode.
[Exact focused command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-detail-native-link-disclosure/run-final-card-c.sh) ·
[Final native log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-detail-native-link-disclosure/final-card-c.log) ·
[Final lifecycle receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-detail-native-link-disclosure/final-card-c.jsonl)

### Paired signed and stock serving on A

The pair uses `d826c5fe803dc` and a single original seed dump. The signed and stock arms each
restore it into a fresh database, use the same actor IDs and request schedule, and check the
same Book journey reference before offering traffic. PostgreSQL durability and both publication
owners stay enabled. The signed receiver uses the verified host lifetime lock. The stock arm
starts its HTTP listeners and worker without ranking keys. The two 20-second arms run
sequentially, signed first.

The signed arm had one active grant at the starting line. During the offered window, all
103 first pages that reached the signed opener observed a missing grant hint. There were zero
signed engine dispatches or signed page finishes. In the post-traffic custody sample, one more
grant had retired and the publisher had restored one active grant. The counters establish that no
grant qualified at those read attempts. The live opener also requires the exact publication revision,
copy cut, allocation, scorer lifetime and erasure proof, so a miss alone cannot identify the failed
condition or count the active grant rows. This arm measures the deployed configuration under
concurrent load, including its stock fallback on the normal route.

Run `mxdf9tfl-12372275` completed both arms. The receipt matches the seed, actor IDs, reference
digest, database settings and schedule. Both arms issued and settled all 20,000 scheduled
originals. The issuer dispatched one extra ordinal in each arm beyond that scheduled range.

| Arm | Original | Correct by cutoff | Correct RPS | Failed scheduled originals | Correct after cutoff | Unissued |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Signed configured | Detail | 3,120 | 156.00 | 11,755 | 125 | 0 |
| Signed configured | Search journey | 0 | 0.00 | 2,997 | 3 | 0 |
| Signed configured | Create | 23 | 1.15 | 1,974 | 3 | 0 |
| Stock PIT | Detail | 3,014 | 150.70 | 11,865 | 121 | 0 |
| Stock PIT | Search journey | 0 | 0.00 | 2,992 | 8 | 0 |
| Stock PIT | Create | 20 | 1.00 | 1,979 | 1 | 0 |

Every operation in both arms missed the 95% scheduled-arrival coverage needed for p95. In
the signed configuration, 2,889 Search attempts were refused at native enqueue. Stock PIT
logged 2,880 such refusals. None of the durable Create ordinals overlapped across arms.
The counts compare offered operation throughput. A paired per-Create latency comparison
requires successful matching ordinals.

| Arm | Publisher | Durable originals covered | Pending at client drain | Oldest pending at client drain | Pending after observation | Oldest pending after observation |
| --- | --- | ---: | ---: | --- | ---: | --- |
| Signed configured | Discovery | 26 of 26 | 0 | None | 0 | None |
| Signed configured | Subject | 26 of 26 | 0 | None | 0 | None |
| Stock PIT | Discovery | 21 of 21 | 0 | None | 0 | None |
| Stock PIT | Subject | 21 of 21 | 0 | None | 0 | None |

Both physical indexes in each arm contained every accepted durable Book. The four HTTP
listeners averaged 36.41 of 40 leased pool connections in the signed configuration and
36.53 in stock PIT. The simultaneous PostgreSQL samples averaged 20.37 and 20.07 HTTP
sessions idle in a transaction. The stock fallback and the exhausted native queue remain
the relevant capacity constraints for this workload. Recreating the same pair would spend
another cold setup on the same decision. A further mixed comparison needs a change to
checkout lifetimes, admission cost or witnessed rank-grant availability. The newer Detail
snapshot change has mounted correctness and quiet lease measurements. Its mixed timing remains open.

```sh
bun scripts/remote-check.ts --allowed-hosts a --estimate-ms 1150000 --max-ms 2700000 \
  --returns .temp/final-book-mixed . -- env BOOK_CREATE_PAIR=1 BOOK_RANK_NATIVE_CHECK=1 \
  BOOK_FINAL_MIX_RATE=1000 bun run --cwd services/kernel check \
  --tests-only test/search/final-book-mixed.test.ts

python3 ../grade-pair.py .temp/final-book-mixed
```

[A paired run log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/signed-a-pair/native-mixed-a.log) ·
[Paired scheduled-arrival and publication grades](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/signed-a-pair/grade.json) ·
[Paired overload origins](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/signed-a-pair/overloads.json) ·
[Paired fixture hashes](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/signed-a-pair/probe-input.sha256)

### Matched ordinary Book Detail leases

Fresh SSH authentication and remote command execution succeeded on A, B and C. The normal check
transport also admitted and ran the test process on A. Run `mxdg3hyu-8c6c725b` hit the comparison's
60-second test limit on each attempt. The corrected comparison used the existing Book card fixture
ceiling of 180 seconds and recorded explicit fixture and publication milestones.

C run `mxdgb05d-4b45d9ec` mounted both readers against one PostgreSQL fixture and one published Book
with a related author. The overlay pins `a01e4ae9c76bb` and loads the two modules from
`425d4cbf8572b^` for the control. Both readers use the same route, database and fixture writes. The
comparison discarded six warm-up pairs and alternated the order of 24 measured pairs. Each request
used the published primary summary. Response bytes, session header, ETag, cache control and content type
matched throughout.

| Cost per successful Detail | Previous readers | Shared snapshot |
| --- | ---: | ---: |
| Database checkouts | 10 | 8 |
| Driver SQL submissions | 38 | 34 |
| Median total connection hold | 11.797 ms | 11.017 ms |

The median paired hold reduction was 0.795 ms and the median paired response reduction was 0.800 ms.
Twenty-one of the 24 scored pairs reduced hold time. These are quiet local service costs with SQL
observation. The full A offer rate, scheduled-arrival latency and queue grades remain open.

The same physical run regenerated the schema and built one Reylo analysis for the four selected files.
Analysis took 358.066 seconds. The combined receipt contains successful Detail, held-home and independent
retry checks. The initial Book birth fixture failed because its expected ID came from a separate
allocation. The corrected fixture seeds the requested page state from the actual native Subject insert.

```sh
bun scripts/remote-check.ts --allowed-hosts b,c --estimate-ms 390000 --max-ms 1150000 \
  --returns services/kernel/db/semantic/schema.sql --returns services/kernel/db/schema.sql . -- \
  env BOOK_CREATE_PAIR=1 KERNEL_CHECK_CONCURRENCY=2 bash -ec 'bun run --cwd services/kernel derived schema
bun run --cwd services/kernel check --tests-only test/semantic/book-detail-lease-pair.test.ts test/semantic/book-canonical-birth.test.ts test/semantic/book-create-home.test.ts test/semantic/book-create-retry.test.ts'
```

[A setup and timeout log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/detail-paired-lease/native-detail-lease-a.log) ·
[Combined C log and raw comparison](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/detail-paired-lease/native-detail-and-birth.log) ·
[Paired summary](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/detail-paired-lease/detail-pair-summary.json) ·
[Exact combined inputs](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/detail-paired-lease/combined-probe-input.sha256)

### Initial single-label Subject Page write

`1c238374854e3` reduces the eligible fresh page's five client SQL submissions to one ordered native
call under the existing writer. Page initialization and final publication both advance their existing
canonical generation triggers. The call retains the change identity, component version, authoritative
time and current dependency check. A retained page generation resumes the ordinary transition with
its initialized point. A live dependency sends the real removal and outbox delta through the owner
before final publication.

The successful C checks from `mxdgb05d-4b45d9ec` cover original Book creation and exact same-key replay,
one durable receipt and creation event, a held home and an independent retry. The corrected birth
fixture passed in run `mxdgqejo-967fb884` with 43 assertions. It covers one English label, one Japanese
label with a retained page generation, an existing live dependency and two labels. It checks publication
positions and evidence, the dependency tombstone and outbox event, independent erasure inventories,
same-key replay and a subsequent Terms edit. The corrected run reused the generated schema and cached
analysis for all 2,521 SQL files. The source and schema bytes for the candidate match the commit.

```sh
bun scripts/remote-check.ts --allowed-hosts c --estimate-ms 135000 --max-ms 720000 . -- \
  env BOOK_CREATE_PAIR=1 KERNEL_CHECK_CONCURRENCY=1 bun run --cwd services/kernel check \
  --tests-only test/semantic/book-canonical-birth.test.ts
```

Native acceptance here covers writer behavior and the Page exchange reduction. The complete Create
lease timing, publication coverage under a matched workload and full workspace compiler gate remain open.

[Corrected native receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/detail-paired-lease/native-birth-corrected.log) ·
[Corrected fixture and schema hashes](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/detail-paired-lease/birth-retest-input.sha256)

### Ordered initial label body and later Detail snapshot

`792d39f9bee81` groups five client submissions on the ordinary authored single-label path. The
native writer appends the exact revision-one Source member, inserts the initial term, advances the
home count, runs the existing initial Page publication and seals the Source set when publication
finishes inside the exchange. The Page owner still completes retained generations and live dependency
removals before sealing. The live command callback verifies the same-XID Source set. Command History,
current authorization, the actual receipt and outbox position, deferred erasure validation and durable
commit follow their existing boundaries.

A run `mxdh8stu-67009a91` generated the schema and SQL analysis. Host memory and I/O pressure interrupted
it before any test. The next run, `mxdhkfyy-e0e7c732`, reused all 2,522 SQL analyses and passed eight
selected cases across seven files with concurrency one. Its compiler and quality gates passed for
the selected source and tests. The project-wide compiler output included diagnostics outside the
selection. Native birth acceptance checks exact sealed term members, original and replayed receipts,
the home contention and independent retry, retained Page generation, dependency tombstone and outbox,
erasure inventory and later Terms. It observes one native label-body call and no separate append or
seal submission for the single-label Page that finishes inside that call.

The same A run compared a separate Detail candidate against the mounted reader at `3e1cc83e893e7`.
The candidate joined foreign-target disclosure, the published Book Summary close and related
labels and Summaries in one later snapshot. It shared the request's preparation and kept the live
Access decisions. The reference Book used a native tag and word count. All 24 scored pairs matched
the response bytes, cache headers and session token. A target hidden after the holder commit was
withheld by the later snapshot, and the imported-source withdrawal regression passed.

| Cost | Previous reader | Later shared snapshot |
| --- | ---: | ---: |
| Connection checkouts per Detail | 8 | 5 |
| SQL submissions per Detail | 34 | 29–30 |
| Median total hold | 20.739 ms | 20.956 ms |

The median paired hold reduction was 0.052 ms. The candidate reduced hold in 12 of 24 pairs and
increased mean paired hold by 0.684 ms. The response median paired saving was 0.412 ms. The
candidate is declined because it increased mean occupied connection time in this matched fixture.
Removing transaction-control exchanges alone does not clear the occupancy gate. A new candidate
should remove database work or keep item assembly outside that lease before retesting this cut.

A read-only reduction of the older saturated `d599a231fa7d6` capture found 315 successful Detail
requests with observed holder, packet and closing-input statements inside the scoring window.
Median recorded lease hold was 213.759 ms. Transaction control accounted for a median 65.239 ms
of client query intervals, the anonymous permission calls for 22.433 ms, and the two packet and
closing-input reads for 11.720 ms. Those intervals include waiting and application scheduling.
The packet query also runs on a publication miss, so the receipt supplies phase prices at that
revision without counting fast-path hits or predicting current savings.
[Historical Detail phase reduction](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-closing-and-create/historical-detail-closing-price.json)

```sh
bun scripts/remote-check.ts --allowed-hosts a --estimate-ms 360000 --max-ms 1150000 . -- \
  env BOOK_CREATE_PAIR=1 KERNEL_CHECK_CONCURRENCY=1 bun run --cwd services/kernel check \
  src/semantic/adapters/subject-reading.ts src/semantic/book-card-publication-store.ts \
  src/semantic/book-card-publication.ts src/semantic/record-source-set.ts \
  src/semantic/subject-page-publication-store.ts src/semantic/subject-reading-application.ts \
  src/semantic/subject.ts test/semantic/book-detail-lease-pair.test.ts \
  test/semantic/book-canonical-birth.test.ts test/semantic/book-create-home.test.ts \
  test/semantic/book-create-retry.test.ts test/semantic/subject-detail-source-withdrawal.test.ts \
  test/semantic/book-card-publication-store.test.ts test/semantic/subjects-http.test.ts \
  -- --test-name-pattern 'matched anonymous Book Detail|authored Book birth confirms|ordinary Book birth waits|one Book retry|mounted anonymous Detail rechecks|native Book card delivery|public Detail shares|a read returns the subject'
```

[Interrupted A run](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-closing-and-create/native-closing-and-create-a.log) ·
[Successful A batch and raw paired observations](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-closing-and-create/native-closing-and-create-a-retry.log) ·
[Matched lease summary](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-closing-and-create/detail-closing-pair-summary.json) ·
[Candidate source inputs](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-closing-and-create/probe-input.sha256)

### Create label writer under the full single-host workload

A run `mxdi6fxl-90d236a6` compared the ordinary authored Create entry from `3e1cc83e893e7`
with the installed entry from `792d39f9bee81`. The private runner changed the listener's Create
binding between arms. The two arms used the same installed Detail path, current schema,
Source support code, four-listener topology, and stock PIT. They restored one seed, used the
same accounts and scheduled ordinals, and independently matched the exact Book journey
reference. Each arm had all six seed Book packets before offering traffic, with both physical
publishers active and PostgreSQL fsync, synchronous commit and full-page writes enabled.

| Original | Baseline correct/s | Batched writer correct/s | Baseline failed | Batched writer failed | Late correct, baseline / batched |
| --- | ---: | ---: | ---: | ---: | ---: |
| Detail, offered 750/s | 114.80 | 148.10 | 12,580 | 11,918 | 124 / 120 |
| Complete Search journey, offered 150/s | 0 | 0 | 2,994 | 2,994 | 6 / 6 |
| Durable Create, offered 100/s | 0.60 | 1.10 | 1,985 | 1,974 | 3 / 4 |

Both 20-second arms issued and settled all 20,000 scheduled originals. The raw issuer sent two
extra ordinals in the baseline and one with the batched writer. No operation reached 95% correct
by cutoff, so all scheduled-arrival p95 values are unavailable. The issuer counted 17,560 HTTP
503s in the baseline and 16,886 HTTP 503s and one HTTP 409 with the batched writer. The trace
does not attribute the 409 to an operation or failure code.

Discovery and Subject each covered all 15 durable originals in the baseline and all 26 with the
batched writer at client drain. Both queues had zero depth and no oldest pending age at drain
and after observation. Both physical indexes held every corresponding durable Book. One durable
Create ordinal matched across arms. This sequential pair measures the offered workload and
does not isolate a per-Create latency difference or order effects.

The four HTTP pools averaged 31.73 and 31.86 leased connections. PostgreSQL showed 17.38 and 17.43
HTTP sessions idle in a transaction on average. The listener logs counted 2,531 and 2,459 first-page
Search refusals at initial native enqueue during the window. Another 216 and 383 Search refusals
showed admission acquisition without a specific owning stage in the retained stack. Valid first
pages increased from 44 to 66, while valid continuations and linked Details stayed at 10 and 6.
The next Search discriminator needs an operation-bound receipt for initial admission, release,
return admission, and each complete linked journey. Repeat full load when there is a material
change at one of those boundaries.

The earlier mixed attempt `mxdhuxk2-58df2af9` reached seed coverage before the listener failed
to import an archived diagnostic helper. No traffic window started. The corrected runner includes
the helper, passes the Bun import graph check, and starts the listeners before waiting for both
publishers.

```sh
bun scripts/remote-check.ts --allowed-hosts a --estimate-ms 1150000 --max-ms 2700000 \
  --returns .temp/final-book-mixed . -- \
  env BOOK_CREATE_PAIR=1 BOOK_FINAL_MIX_RATE=1000 KERNEL_CHECK_CONCURRENCY=1 \
  bun run --cwd services/kernel check --tests-only test/search/final-book-mixed.test.ts
python3 ../grade-matched-mix.py .temp/final-book-mixed
```

[A mixed run](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-closing-and-create/create-matched-mix-a-retry.log) ·
[Scheduled arrivals and queue grades](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-closing-and-create/create-matched-mix-grade.json) ·
[Search overload stages](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-closing-and-create/create-mixed-search-overloads.json) ·
[Mixed runner inputs](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-closing-and-create/create-mix-retry-input.sha256)

### Book Search admission and per-journey receipts

`ae3f4735c9805` adds opt-in `MIXED_SCHEDULE_TRACE=1` to the mixed issuer. Each dispatched
ordinal can carry the status, correctness and timings for each attempted Book Search step,
with the request ID and problem code on API errors. Scoring counts only ordinals in the
planned schedule. In a 20-ordinal synthetic fixture, the issuer captured two exact
first-page, continuation and Detail journeys and joined one first-page HTTP 409 to its
`search_restart_required` request ID. The trace also recorded one boundary ordinal outside the
plan. Timed Book Search calls are anonymous. Generic bearer-admission totals in older mixed
runs cannot identify which timed journeys failed.

A native run `mxdj8mro-e52e4568` used base `2bd7eb08000b9` and the hashed probe overlay.
The admission and owner-readiness tests and the full Book filter fixture passed at runtime,
including the existing generation rebuild and withdrawal assertions. The run returned a
filtered TypeScript failure for a lost narrowing in the private PIT timing probe. All 48
timed journeys contained the exact two pages and linked Detail. All first pages executed one
native PIT search. None of the continuations executed a PIT search. The two 24-journey arms
never entered the stock rank retry, so this run cannot measure the return reservation change.
For continuations that waited on a shared owner read and re-entered admission, the median
return was 196.47 ms in 15 observations and 42.79 ms in 20 observations.

```sh
bun run --cwd services/kernel check \
  src/http/admission.ts src/http/app.ts src/http/search-admission-probe.ts \
  src/search/default-discovery.ts src/search/public-filter-consumer.ts test/admission-yield.test.ts \
  test/search/book-owner-readiness.test.ts test/search/book-word-filter-http.test.ts -- \
  --test-name-pattern 'reserved return|reserved wait|unfunded speculative|aborted yielded|reacquisition queues|owner observation for its peers|owner shutdown|ordinary Book filter HTTP'
```

[Issuer smoke grade](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/search-permit-return/issuer-book-trace-smoke-grade.json) ·
[First A native run](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/search-permit-return/native-search-permit-a.log) ·
[First A trace grade](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/search-permit-return/native-search-permit-a-grade.json) ·
[First A input hashes](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/search-permit-return/probe-input.sha256)

The follow-up `mxdjl0oh-c10d840d` ran on A from the same base with the second hashed overlay.
Scoped TypeScript, lint, formatting and the mounted native test passed. The fixture used
four sequential bursts of 24 journeys (control, candidate, candidate, control). Both arms
returned 48 of 48 exact journeys with HTTP 200 at every step. The candidate ran the live
owner read on its held permit for all 48 continuations. That read took a median 6.97 ms.
The control recorded 41 continuation returns to admission with a median 251.94 ms in
the return step. Continuation p95 was 1,362.33 ms in the control and 798.25 ms in the candidate.
Whole-journey p95 was 2,188.64 ms and 1,775.02 ms, respectively. First-page p95 also varied by
burst. All 96 first pages executed a native PIT search. Retained continuations executed zero.

`b3a0212ca4cee` keeps the direct owner read only for an anonymous Book continuation when
ordinary native work is already queued. It trades additional owner reads for fewer queue
returns under that pressure. Each continuation still reads current capabilities and checks
the same closing disclosure. The stock rank path reserves a bounded return during its
optional wait and immediately rechecks the same durable claim if it cannot reserve one.
The admission tests cover both reservation outcomes. The native bursts did not exercise
the stock rank retry and quantify only the continuation change.

The burst comparison exercises Search and linked Detail on native storage and does not offer
the mixed contract's scheduled 750 Detail, 150 Search and 100 durable Create operations per
second. A single-A mixed run against a combined candidate remains required with durability
and both publication workers enabled, including scheduled-arrival latency, failures, unsent
work and both queue ages. The next receiving boundary to qualify is first-page native
admission, which refused 2,459 first pages in the preceding matched mixed result.

```sh
bun scripts/remote-check.ts --allowed-hosts a --estimate-ms 360000 --max-ms 1050000 . -- \
  env BOOK_CREATE_PAIR=1 KERNEL_CHECK_CONCURRENCY=2 bun run --cwd services/kernel check \
  src/http/admission.ts src/http/app.ts src/http/search-admission-probe.ts \
  src/search/default-discovery.ts src/search/book-owner-readiness.ts src/search/http/routes.ts \
  src/search/public-filter-consumer.ts test/search/book-word-filter-http.test.ts \
  -- --test-name-pattern 'ordinary Book continuation keeps exact rows under native admission pressure'
python3 grade-search-admission.py native-search-continuation-a.log
```

[Continuation A run](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/search-permit-return/native-search-continuation-a.log) ·
[Continuation A trace grade](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/search-permit-return/native-search-continuation-a-grade.json) ·
[Continuation A input hashes](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/search-permit-return/continuation-input.sha256)

### Shared-port HTTP listener budgets

The ordinary Kernel CLI accepts an explicit listener count on Linux. Each listener uses a
separate Bun isolate, its own event loop and direct socket attribution. The launcher splits
normal permits, data and health connections, bearer permits, waiting positions and reserved
normal returns from the configured totals. The local FIFO remains the owner of each listener's
work. Each listener must receive at least one data connection and one permit from each running
budget. Four listeners therefore need an explicit health budget of at least four. The launcher
drains the listener group when one exits or on an operating-system shutdown signal.

The old four-listener allocator could overcommit the mounted parser budget by 53,128,112 bytes.
An equal byte split would refuse valid bodies above one quarter of the total. The CLI shares one
atomic byte counter among the listeners and checks the route ceiling at the existing parser
boundary. For a deployment with `N` total normal permits, the budget is `N + 32` MiB plus
twice the largest mounted route limit. The group is drained as a unit after a listener failure,
so a replacement group starts with a fresh budget. This budget covers the mounted parser.
Self-parsing Content and Stripe routes use their own reader limits. Pre-parser transport
memory and group RSS still need measurement.

The first native A batch, `mxdk1tix-8bdffb82` from base `3f2b7a68ed606`, recorded 23 passing
cases across admission, body limits, rate attribution and the existing single-listener startup
paths. The new four-listener startup failed because the worker isolate did not have the Reylo
SQL loader before the module graph linked. The scoped compiler also found three errors in the
new listener and server wiring. The follow-up installs the loader before importing the server
in each worker and fixes the selected diagnostics. The existing runtime passes cover unchanged
body and admission logic.

In `mxdk7ho2-67ef2463`, scoped compiler, lint and formatting passed with the loader in place.
The mounted lifecycle test stopped the launcher at its synthetic 25-second startup deadline.
The diagnostic rerun `mxdkcznc-2067ab68` used the same production source plus private readiness
logs and a 65-second test budget. Four worker threads bound the same address and announced
readiness 42.24 seconds after launcher entry. The real CLI opened 11 foreground and five
health sessions, served the health and Subject routes, closed every socket and returned to
the original PostgreSQL session count after SIGTERM. The file passed in 58.15 seconds.

```sh
bun scripts/remote-check.ts --allowed-hosts a --estimate-ms 180000 --max-ms 780000 . -- \
  env KERNEL_CHECK_CONCURRENCY=2 bun run --cwd services/kernel check \
  src/server.ts src/http/listeners.ts src/http/listener-worker.ts test/server.test.ts \
  -- --test-name-pattern 'four CLI listeners'

bun scripts/remote-check.ts --allowed-hosts a --estimate-ms 190000 --max-ms 800000 . -- \
  env KERNEL_CHECK_CONCURRENCY=1 bun run --cwd services/kernel check --tests-only \
  test/server.test.ts -- --test-name-pattern 'four CLI listeners'
```

The serving implementation is `28dcb763e489b`. Its acceptance still needs an actual one- versus
four-listener single-A comparison with the same aggregate budgets, exact seed, scheduled mixed
arrivals, durability and both publishers. The independent event loops can lower foreground
runnable delay. Partitioning the FIFO can increase refusals on a busy listener while another
has room. Record these effects per listener along with correct route rates and publication
queue depth and age.

[Pinned Bun port-sharing probe](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/http-worker-topology/probe.log) ·
[First A batch](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/http-worker-topology/native-listeners-a.log) ·
[First A input hashes](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/http-worker-topology/input.sha256) ·
[A boot deadline and compiler result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/http-worker-topology/native-listeners-bootstrap-a.log) ·
[A four-listener lifecycle and readiness](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/http-worker-topology/native-listeners-readiness-a.log) ·
[A readiness input hashes](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/http-worker-topology/readiness-input.sha256) ·
[Bun worker runtime](https://bun.com/docs/runtime/workers)

### Matched CLI listener comparison

The comparison uses `c2ae14ae709e3` with a private workload overlay that sets PostgreSQL
durability and mounts the audited schedule. The HTTP path enters through the ordinary CLI
over direct sockets. One and four listeners share the same totals of 32 normal permits,
40 data connections, four dedicated health connections, four bearer permits, 32 waiting
positions and two reserved normal return positions. Verification reads the actual listening
sockets and PostgreSQL connection total before and after the offered window.

Both arms restore the same PostgreSQL seed and actor schedule. The isolated OpenSearch
targets and workers certify the same Book journey before issuing traffic. The window
offers 750 Detail reads, 150 complete Book Search journeys and 100 durable Creates per
second for 20 seconds. Scoring counts scheduled originals, includes failed and unsent
work and joins Search refusal request IDs to their server receipts where available.

A run `mxdkkvdq-257022d1` stopped in CLI readiness before any offered traffic. The
fixture polled a reused `Bun.file` object that retained an early empty file size. A
subprocess probe at the pinned runtime reproduced the stale read and showed that a fresh
object sees the emitted address. The retry refreshes the file object and retains the CLI
stdout in returned artifacts for diagnosis.

A run `mxdks9tn-930ff767` recorded the single-listener route scores. It opened all
44 configured HTTP PostgreSQL sessions, reached both publication owners and froze
the exact Book journey. After load it held 35 sessions. An overly strict harness
assertion expected every connection to remain open at client drain and stopped the
run before saving the collected publication counters and starting the second arm.
The amended fixture enforces the upper limit, saves the arm receipt before teardown
assertions, and checks a byte-identical replay of one timed durable Create after
capturing queue state.

| Scheduled original | Correct/s | Failed | Correct after cutoff | Unissued |
| --- | ---: | ---: | ---: | ---: |
| Detail | 95.30 | 13,042 | 52 | 0 |
| Search journey | 0 | 2,996 | 4 | 0 |
| Durable Create | 1.15 | 1,972 | 5 | 0 |

The single-listener arm dispatched all 20,000 scheduled originals. No route reached
95% timely correctness, so neither scheduled p95 nor p99 is available. Native receipt
grading counted 28 durable births. Search returned 18 exact first pages, four exact
continuations and four exact linked Details. Request IDs joined 2,622 first-page
overload responses to the initial native enqueue, nine to shared owner readiness
admission and 311 to admission without a specific owning stage. The sampled HTTP
sessions averaged 20.68 idle in a transaction and 3.46 active. Publication queue
counters and the four-listener arm remain missing for this run.

A run `mxdl6k1a-643e03f0` included the initial owner parser overlay. Both publication
owners covered the seed. The child reference command failed to close the exact
fixture before the offered window, and the wrapper discarded its diagnostic text.
The next run uses the installed CLI revision and calls the same reference function
directly. It records the response status and exact mismatch for each failed
reference, and preserves an arm's receipt when the other arm's precondition fails.

```sh
bun scripts/remote-check.ts --allowed-hosts a --estimate-ms 1150000 --max-ms 2700000 \
  --returns .temp/final-book-mixed . -- env BOOK_CREATE_PAIR=1 BOOK_FINAL_MIX_RATE=1000 \
  KERNEL_CHECK_CONCURRENCY=1 bun run --cwd services/kernel check --tests-only test/search/final-book-mixed.test.ts
python3 ../grade-listener-mix.py .temp/final-book-mixed
```

[Initial A run](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/real-listener-mix/native-real-listener-mix-a.log) ·
[Single-listener score and error grade](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/real-listener-mix/baseline-only-grade.json) ·
[Single-listener A run](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/real-listener-mix/native-real-listener-mix-a-retry.log) ·
[Listener comparison input hashes](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/real-listener-mix/mixed-direct-reference-input.sha256)

#### Completed comparison on A

Run `mxdlkeqp-54ae8c62` passed the exact reference, scheduled load, durable receipt
replay and publication checks in both arms. It used `c2ae14ae709e3` and the
direct-reference overlay recorded above. The later owner-parser and logging changes
have independent regression receipts. Both arms used the same pool, permit and queue
totals, ordered fixture digest and durability settings. The one-listener arm ran
first. The four-listener topology was observed at boot, before traffic and at drain.

| Original | Correct/s, one | Correct/s, four | Failed, one / four | Late correct, one / four | Unissued, one / four |
| --- | ---: | ---: | ---: | ---: | ---: |
| Detail | 109.65 | 76.15 | 12,757 / 12,570 | 50 / 27 | 0 / 880 |
| Search journey | 0 | 0.80 | 2,996 / 2,806 | 4 / 2 | 0 / 176 |
| Durable Create | 1.30 | 1.00 | 1,969 / 1,862 | 5 / 0 | 0 / 118 |

Total timely correct throughput was 110.95/s with one listener and 77.95/s with four,
29.7% lower in the four-listener arm. The one-listener issuer sent all 20,000 scheduled
originals plus one boundary ordinal. The four-listener issuer sent 18,826 planned
originals and reported 1,200 k6 drops over its 20,026 recorded slots. The 1,174 unsent
originals in the table use the fixed 20,000-original plan. Both arms settled all
issued work. No route reached 95% timely correctness in either arm, leaving
scheduled-arrival p95 and p99 unavailable.

Both physical indexes contained all 31 acknowledged durable births from the one-listener
arm and all 20 from the four-listener arm. Discovery and Subject each had zero pending
births and no oldest pending age for that cohort at client drain and final observation.
Whole-owner backlog and age still need a snapshot at those boundaries.
Each post-window replay matched the bytes of its original HTTP 201 and added no
timed original. One durable ordinal matched in the two arms.

The sampled foreground PostgreSQL state averaged 20.42 idle-in-transaction
sessions with one listener and 16.83 with four. Active sessions averaged 3.25 and
7.75. Both arms opened 44 HTTP sessions, with 35 and 30 at drain. Timed Search steps
produced 12 versus 177 exact first pages, four versus 50 exact continuations, and
four versus 18 exact linked Details. The four-listener arm finished 16 full journeys
before cutoff. Request receipts join 2,590 first-page overload responses with one
listener and 2,530 with four to the initial native enqueue.

The result supports keeping the CLI's conservative default for this offered mix
and aggregate budget. The comparison still falls short of every capacity floor.
The observed drop count includes issuer limits on the same host. Isolate that cost
from listener queue partitioning when pricing a topology or issuer change. Cold
publication took about 237 and 247 seconds from each publisher boot to exact seed
coverage.

[Completed A check](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/real-listener-mix/native-real-listener-mix-a-direct.log) ·
[Matched route, publication and replay grades](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/real-listener-mix/matched-cli-grade.json)

### Owner-parsed body ingress

`4fd49115be701` binds an ingress reservation to the native Request. Content JSON
readers and the Stripe raw reader use the same host-wide ledger as the standard
parser at their first read boundary. Each retains its own byte limit and the
existing parse, signature, authorization and effect order. The HTTP problem
renderer preserves an ingress refusal if the router wraps it as a syntax error.
Response completion releases the reservation.

B run `mxdkoy9d-1a1b3197` passed 17 body transport cases, two Stripe cases and one
native moderation revocation case. Four other fixture files failed before the
selected parser assertion: Media seed metadata violated its check constraint,
report setup received 401 creating its seed scheme, Source Fence bootstrap
required a missing receipt key, and the thread fixture requested an unavailable
Board Scheme route. Their specific business-flow coverage remains open.

The focused B run `mxdldk3j-ad098490` passed the exact Stripe signature and
durable enqueue case and the standard parser's reservation lifecycle. It
reproduced a test fixture preflight error after an owner JSON parser had already
returned the correct 503 and 413 responses. The corrected fixture in
`mxdlizb9-6b9b7541` passed scoped compiler, lint and format and verified 503
with zero body reads, the original 413 limit and stream cancellation, zero held
bytes after each failure, and exact JSON acceptance after the budget was freed.

```sh
bun scripts/remote-check.ts --allowed-hosts b --estimate-ms 160000 --max-ms 650000 . -- \
  env KERNEL_CHECK_CONCURRENCY=1 bun run --cwd services/kernel check \
  src/http/app.ts src/http/body.ts test/http/body-limit.test.ts -- --test-name-pattern 'an owner JSON reader'
```

[Grouped B runtime and fixture diagnostics](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/real-listener-mix/native-custom-ingress-b.log) ·
[Stripe and standard parser lifecycle on B](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/real-listener-mix/native-ingress-refusal-b.log) ·
[Owner parser and scoped compiler on B](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/real-listener-mix/native-ingress-refusal-b-retry.log) ·
[Final B input hashes](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/real-listener-mix/custom-ingress-json-final-input.sha256)

### Structured admission refusal logging

`d937603726306` reports bounded admission decisions with the request ID, lane,
stage and reason. It preserves the route when one is mounted, the existing
503 response and retry header. Search logs identify owner-readiness entry separately
from ordinary entry and permit return. Unexpected failures retain diagnostic stacks.

The earlier single-listener arm `mxdks9tn-930ff767` emitted 16,155 stack-bearing
records identified at the two queue-full branches. Those records occupied 15,080,234
bytes. Reserializing the same records in the new form projects about 3,956,132 bytes.
The projection measures diagnostic output size. It has no CPU or goodput estimate.

The first B batch `mxdlu64u-37bbff65` passed scoped TypeScript, formatting and lint,
the admission-yield tests and HTTP problem tests. Its real mounted Book Search
reported the normalized route, request ID and structured refusal. The synthetic
problem test expected a mounted route on an unregistered fixture. The follow-up
`mxdm04o2-da6d3a0f` passed with the response ID, 503, retry header, HTTP method,
refusal details and absence of the formatted stack.

```sh
bun scripts/remote-check.ts --allowed-hosts b --estimate-ms 100000 --max-ms 500000 . -- \
  env KERNEL_CHECK_CONCURRENCY=1 bun run --cwd services/kernel check --tests-only \
  test/admission.test.ts -- --test-name-pattern 'an overloaded request is served as a problem document'
```

[Admission byte estimate](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/real-listener-mix/compact-admission-bytes.json) ·
[Scoped compiler and mounted Search on B](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/real-listener-mix/native-compact-admission-b.log) ·
[Admission problem document on B](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/real-listener-mix/native-compact-admission-b-retry.log)

### Detail holder checkout and Link coverage

The older loaded Detail profile at `d599a231fa7d6` attributed 2,970.21 ms of
submission-to-reply time to 318 `semantic_subject_link_checkpoint_v3` submissions.
That interval includes application scheduling. The identity query already has
the holder's exact home, epoch and position, so an eligible anonymous Global Detail
can read a positive checkpoint and absence of a pending merge in the same query.
The handler consumes that proof after current Access succeeds on the same snapshot.
Behind checkpoints, causal session components and diagnostic observations use the
existing Link proof, suffix and wait path.

The Detail reader also computes each statement's foreign references once and filters
the authorized results after releasing the related-read checkout. The private Book
Summary still closes its live inputs on its own snapshot. The Detail store clones the
checked response after returning that backend. These changes landed in `560457a13efeb`.

A run `mxdmg4xr-fe317514` at base `0abded002ad78` with the hashed candidate overlay
passed scoped compiler and quality checks and four selected native test files.
The coverage includes mounted anonymous Detail, session continuation, signed
resolution and causal Link catch-up, published Book Summary, and imported-source
withdrawal. In the first warm-up pair, the candidate matched the control's response
bytes and headers, used the same number of checkouts and avoided its separate
checkpoint submission. The harness incorrectly required an exact difference in
all SQL submissions during warm-up. The follow-up measures the warmed pairs
while retaining the per-request checkpoint assertion.

The follow-up `mxdmn177-e6e7b5a1` passed all 24 warmed, alternating mounted
pairs and the in-flight related-target withdrawal. Each pair returned identical
response bytes, session token, ETag, cache control and content type. Both arms
made eight checkouts. The control sent 34 SQL submissions and the candidate
sent 33 in every scored pair. The control sent one standalone Link checkpoint
read per original and the candidate sent zero. Mean total connection hold
was 26.854 ms and 25.265 ms, respectively. The candidate reduced hold in
15 pairs. Median paired hold savings were 0.877 ms and median paired response
savings were 0.739 ms. This quiet comparison measures the positive witness
path. Behind and session cases retain their tested fallback. A new loaded A
result is still needed to establish the effect on scheduled goodput.

```sh
bun scripts/remote-check.ts --allowed-hosts a --estimate-ms 260000 --max-ms 950000 . -- \
  env BOOK_CREATE_PAIR=1 KERNEL_CHECK_CONCURRENCY=1 bun run --cwd services/kernel check \
  --tests-only test/semantic/book-detail-lease-pair.test.ts -- \
  --test-name-pattern 'matched Book Detail reuses a covered Link checkpoint'
```

[Historical A lease attribution](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/detail-lease/profile-native-a-grade.json) ·
[Combined A regression and first pair](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/detail-held-checkpoint/native-detail-checkpoint-a.log) ·
[Combined A input hashes](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/detail-held-checkpoint/input.sha256) ·
[Warmed A lease comparison](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/detail-held-checkpoint/native-detail-checkpoint-pair-a.log) ·
[Warmed pair grade](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/detail-held-checkpoint/pair-grade.json) ·
[Warmed comparison input hashes](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/detail-held-checkpoint/pair-input.sha256)

### Current Search and Rating compiler closure

Fresh, non-multiplexed SSH connections authenticated to A and B and ran
sentinel commands. The normal runner admitted the focused batch on A.

The first native emitter, `mxdmskfw-08cb27a2`, reached the compiler and exposed
an omitted Rating binding for the Link checkpoint and three Search errors.
Revision `768c443bda44a` restores the Rating binding, unwraps the current Listing
term snapshot before checking primary membership, and declares the projected hit
and terminal posting return types. The primary membership regression covers both
opening readers. Each still reads live owner state at close and rejects a
withdrawal between opening and close.

A run `mxdmzqic-6044c764` tested those source changes and emitted the full Kernel
client closure. The Ranking test, 17 disclosure cases, both terminal engine
files, the second-scope document cases and five other Listing cases passed.
The Listing settlement fixture still expected the pre-batch SQL string. Revision
`892328df33733` checks the prepared statement's group, route, original, position
and write-attempt evidence. The single failed case passed in isolation on A in
`mxdn40i9-09b018dc`. The batch's declaration phase and construct passed, and the
ordinary recursive artifact return rejected the output at its 65th file.

```sh
bun scripts/remote-check.ts --allowed-hosts a --estimate-ms 180000 --max-ms 540000 \
  --returns packages/client/src/kernel . -- bash -c '
    bun run --cwd services/kernel check --tests-only \
      test/rating/realm-rank.test.ts test/search/query-privacy-current-disclosure.test.ts \
      test/search/discovery-listing-preparation.test.ts test/search/second-scope-document-format.test.ts \
      test/search/terminal-discovery-engine.test.ts test/search/terminal-subject-engine.test.ts
    checks=$?
    bun run --cwd services/kernel typecheck --emit-client --generate-only
    declarations=$?
    printf "Focused checks exit %s, declarations exit %s\\n" "$checks" "$declarations"
    if [ "$checks" -ne 0 ]; then exit "$checks"; fi
    exit "$declarations"
  '

bun scripts/remote-check.ts --allowed-hosts a --estimate-ms 50000 --max-ms 150000 . -- \
  bun run --cwd services/kernel check --tests-only test/search/discovery-listing-preparation.test.ts -- \
  --test-name-pattern 'ordinary Discovery requires covering Book settlement evidence'
```

[Initial A compiler diagnostics](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/detail-held-checkpoint/client-declarations-a.log) ·
[Focused A batch](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/detail-held-checkpoint/search-rank-client-a.log) ·
[Focused input hashes](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/detail-held-checkpoint/search-rank-input.sha256) ·
[Focused Listing rerun](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/detail-held-checkpoint/listing-settlement-fixture-a.log) ·
[Listing fixture hash](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/detail-held-checkpoint/listing-settlement-fixture-input.sha256)

The declaration-only rerun `mxdn8jvh-9462c65d` used the named output tree from
`892328df33733`. Declaration emission, construct, transfer and checked publication
passed. The returned tree contains 1,168 declarations and three runtime modules.
Its 91 changed declarations include the shared write preflight and the native
Search and Detail proofs. The tree landed byte-for-byte in `eedc04e5bb5bd`.

```sh
bun scripts/remote-check.ts --allowed-hosts a --estimate-ms 90000 --max-ms 270000 \
  --output-tree kernel-client-v1 . --   bun run --cwd services/kernel typecheck --emit-client --generate-only
```

[Kernel client output-tree run](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/detail-held-checkpoint/client-tree-custody-a.log)

### Book Detail Access preparation and mixed Detail roster

The published Summary used to prepare the same anonymous `subject:read` inputs
again after the request prepared its related checks. Revision `21f7d9d4f25ba`
reuses the request-owned Access handle. Each related or Summary read still calls
Access on its own native snapshot with the exact current IDs and eligibility.
The Summary still checks the edition, representative inputs, cover, Source
fences and database deadline. Signed and separately metered readers retain
their existing entry points.

A run `mxdnj0jl-7dfb2125` at base `dc4c97e310a31` with the hashed source overlay
compared one mounted Book and its related author and Concept in a one-connection
pool. The control uses the same reader with an independent preparation for its
published Summary. After six warm-up pairs, the 24 alternating scored pairs
returned identical response bytes, session token, ETag, cache control and
content type. Each control used eight checkouts, 33 SQL submissions and three
Access time submissions. Each candidate used seven, 32 and two. Mean aggregate
hold went from 31.444 to 30.813 ms and the candidate held less in 10 pairs. The
paired median candidate was 0.522 ms slower in hold and 0.678 ms slower end to
end. This establishes less dispatched work and a small mean hold reduction on
the measured sample. The paired latency result does not establish a speedup.

The after-holder withdrawal case and both native Book-card tests passed. The
same allocation ran the emitter and construct. The verified output tree landed
with two changed declarations in `d21de37fd4af9`.

```sh
bun scripts/remote-check.ts --allowed-hosts a --estimate-ms 220000 --max-ms 660000 \
  --output-tree kernel-client-v1 . -- bash -c '
    BOOK_CREATE_PAIR=1 KERNEL_CHECK_CONCURRENCY=2 bun run --cwd services/kernel check --tests-only \
      test/semantic/book-detail-summary-access-pair.test.ts test/semantic/book-card-publication-store.test.ts
    checks=$?
    bun run --cwd services/kernel typecheck --emit-client --generate-only
    declarations=$?
    printf "Focused checks exit %s, declarations exit %s\\n" "$checks" "$declarations"
    if [ "$checks" -ne 0 ]; then exit "$checks"; fi
    exit "$declarations"
  '
```

[A native pair, Book cards and emitter](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/detail-summary-access/native-a.log) ·
[Pair grade](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/detail-summary-access/pair-grade.json) ·
[Input hashes](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/detail-summary-access/input.sha256)

The matched listener fixture used one ordered Search case and selected the first
Book on that case's second page for every standalone Detail. Revision
`fae1fc2aae6e0` adds an independently frozen standalone Book roster. The scored
Search still follows the same exact two pages and reads its original linked
Detail. Create still uses the selected case's native filter facts and actor
schedule. The issuer uses the planned arrival count for scoring, excludes the
executor's extra boundary ordinal and retains its raw drop count separately.

`bun test scripts/performance/book-journey.test.js` passed six cases. The
isolated loopback k6 smoke sent 20 planned originals. It counted 15 exact
standalone Details split 8/7 across two independent Books, two exact linked
Search journeys, and the injected first-page refusal. It verified the full
body digest across both standalone subjects. Native mixed performance remains
unmeasured on the diversified roster.

[Reference and issuer contract](../../../scripts/performance/README.md#ordinary-book-journeys-under-mixed-traffic) ·
[Issuer smoke report](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/mixed-detail-roster/report.json) ·
[Loopback fixture and assertions](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/mixed-detail-roster/smoke-issuer.ts)

The next Detail decision compares duplicate arrivals already waiting for admission
with combining the anonymous Access deadline witness and required native SQL.
The first could share a complete read for repeated originals. Bound its
enrollment before the first native observation and measure the same control and
candidate on both one-Book and diversified rosters without adding a gather
delay. A request entering after a committed hide or Source withdrawal must
observe a fresh native read. The second has a smaller potential saving across
all originals. Reprice the current statement intervals before modifying Access's
proof boundary. The previous snapshot merger increased mean hold even with
fewer checkouts. Reserve the full A mix for a candidate with a meaningful
service improvement, and capture both complete publication queues at its
drain edges.

### Queued anonymous Detail reads

Revision `d5904abdbcc5f` shares one native read among up to eight queued
anonymous Global Detail originals with the same Subject and language profile.
The admission callback closes enrollment before Access preparation or the
first database observation. Each waiting request charges the existing shared
and normal queue limits. The cohort releases those waiting positions on
first native admission. One owner runs the normal read sequence and subsequent
admission if required by final Source checks. Cancellation releases each caller's
position, and a failed leader leaves live followers free to enter ordinary
admission. Each response records its own session headers and respects its own
deadline. Session-bearing, signed, private-reader, diagnostic and expanded
Detail requests enter individually.

A run `mxdnwql3-9ee77c3b` used base `560bf58fe33e9` with the hashed candidate
and harness patches. The control mounted the same native reader through the
explicit application injection point. The experiment held one permit until
eight arrivals were queued, then timed their return on the same published
fixture. It alternated arm order and scored six bursts for each roster after
two warm-up bursts. Response bytes, cache control, content type, ETag and
session headers matched the original reference throughout.

| Eight queued requests | Native holder reads, control → candidate | SQL submissions, control → candidate | Mean release-to-completion |
| --- | ---: | ---: | ---: |
| Same Book | 8 → 1 | 240 → 30 | 187.16 → 22.97 ms |
| Eight distinct Books | 8 → 8 | 248 → 248 | 166.59 → 164.10 ms |

The repeated-key paired median service saving was 157.91 ms. The distinct-key
sample prices independent work under the same queue accounting. Neither burst
measures scheduled mixed goodput.

The selected Admission suites passed 14 cases. The first mounted cancellation
assertion used the status of the aborted local transport response. The
corrected fixture checks that cancellation releases the waiting position,
produces no holder SQL, and returns no Detail body. It also fills the configured
queue and verifies that a late same-key request sees a committed hide while
the earlier open snapshot serves its two enrolled originals. The corrected A
run `mxdo225r-4b8607d3` passed. A separate local harness verified that leader
cancellation leaves a live follower able to run independently. The declaration
emitter and construct succeeded in the first allocation and supplied the
verified `Admission` declaration in the same commit.

```sh
bun scripts/remote-check.ts --allowed-hosts a --estimate-ms 235000 --max-ms 705000 \
  --output-tree kernel-client-v1 . -- bash -c '
    BOOK_CREATE_PAIR=1 KERNEL_CHECK_CONCURRENCY=2 bun run --cwd services/kernel check --tests-only \
      test/admission.test.ts test/admission-yield.test.ts test/semantic/subjects-http.test.ts \
      test/semantic/book-detail-queued-pair.test.ts -- \
      --test-name-pattern "Detail|queue|deadline|permits|return|yield|reacqui|prepared"
    checks=$?
    bun run --cwd services/kernel typecheck --emit-client --generate-only
    declarations=$?
    printf "Focused checks exit %s, declarations exit %s\\n" "$checks" "$declarations"
    if [ "$checks" -ne 0 ]; then exit "$checks"; fi
    exit "$declarations"
  '

bun scripts/remote-check.ts --allowed-hosts a --estimate-ms 55000 --max-ms 165000 . -- \
  env KERNEL_CHECK_CONCURRENCY=1 bun run --cwd services/kernel check --tests-only \
  test/semantic/subjects-http.test.ts -- --test-name-pattern '^queued anonymous Detail'
```

[Matched A run and emitter](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/queued-detail/native-a.log) ·
[Paired burst grade](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/queued-detail/pair-grade.json) ·
[First input hashes](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/queued-detail/input.sha256) ·
[Mounted withdrawal and cancellation rerun](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/queued-detail/correctness-a.log) ·
[Corrected fixture hash](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/queued-detail/corrected-fixture.sha256)

#### Enable the queued read on the composed native reader

`022414682356d` recognizes the installed native Subject reading
application when the CLI supplies it explicitly. The previous
route admitted queued sharing only when the application was
created through its lazy default. Distinct injected applications
continue their independent admission. The one-shot linked Book
Detail credit enters its continuation lane. Exact anonymous
Global requests already waiting on the same key share the
existing observation; each response owns its deadline and session.

The current mounted regression passed 21 assertions with the
actual composed application. It verified cancellation releases
a waiting position without a Detail response, the existing
overload refusal, equal bodies and headers for two enrolled
originals, and a fresh 404 after the Subject was hidden.

An initial local delegated-reader comparison passed all 198
assertions and reduced eight same-Subject SQL counts from 120 to
15. Its distinct arm had the same SQL count with a 12.40 ms
paired median delay. The follow-up fixes the reader identity
within each pair. Both arms call the same installed methods.
The control injects a separate application object, leaving its
route on independent admission. Six measured pairs per profile
passed all 198 assertions and preserved exact bodies and headers.

| Eight queued originals | Identity reads, control → composed | Median SQL submissions | Median release-to-completion |
| --- | ---: | ---: | ---: |
| Same Subject | 8 → 1 | 152 → 19 | 51.06 → 6.76 ms |
| Distinct Subjects | 8 → 8 | 136 → 136 | 54.37 → 55.22 ms |

The paired median saving was 43.99 ms for the repeated roster and
1.85 ms for the distinct roster. The earlier distinct timing
difference did not reproduce with the same native reader. In the
previous A control ledger, 1,493 of 1,726 correct standalone
Details through drain started while another correct request for
the same Subject was in flight. This is evidence of overlap.
Only requests already waiting before the first native observation
qualify for sharing. This commit has mounted evidence for
removing work on the actual composition and no new mixed
throughput score.

[Mounted withdrawal and cancellation](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/composed-queued-detail/correctness.log) ·
[Original local pair](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/composed-queued-detail/burst-grade.json) ·
[Same-reader comparison](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/composed-queued-detail/same-reader/burst-grade.json) ·
[Observed A overlap](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/composed-queued-detail/older-detail-overlap.json)

### Stock single-A mix with 24 standalone Detail originals

A run `mxdoatih-433ccdff` pinned `d5904abdbcc5f` and the hashed isolated
fixture. One ordinary CLI listener used 32 normal permits, 40 data sessions,
four dedicated health sessions, four bearer permits, 32 waiting positions and
two reserved normal returns. PostgreSQL reported `fsync`,
`synchronous_commit` and `full_page_writes` on. Both ordinary publication
workers remained active. All 24 standalone Book cards were published before
the offer. Search followed one independently frozen two-page journey and its
linked Detail. The 20-second plan offered 750 Detail, 150 complete Search and
100 Create per second.

| Scheduled original | Timely correct | Correct/s | Failed | Correct after cutoff | Unissued |
| --- | ---: | ---: | ---: | ---: | ---: |
| Detail | 1,402 | 70.10 | 13,544 | 54 | 0 |
| Complete Search | 0 | 0 | 2,994 | 6 | 0 |
| Durable Create | 17 | 0.85 | 1,981 | 2 | 0 |

All 20,000 scheduled originals were issued and settled, with zero k6 drops.
All 18,519 failed originals returned HTTP 503. Fewer than 95% of each route's
planned arrivals completed correctly before cutoff. Scheduled-arrival p95
and p99 therefore have no finite score on any route. The earlier single-Book
listener comparison used a different roster and source revision. The paired
burst continues to be the isolated evidence for shared-read savings.

Both indexes contained all 19 acknowledged durable Create originals. One
post-window replay returned the original HTTP 201 bytes. A separate in-harness
publication probe replay also agreed. A single database statement observed the
complete frontiers for both owners before offer, at client drain and after the
observation. The depth counts pending native positions across all homes, and
the age uses the oldest next envelope among the lagging homes.

| Publication owner | Pending positions before offer | Pending at client drain | Oldest at client drain | Pending after observation | Oldest after observation |
| --- | ---: | ---: | --- | ---: | --- |
| Discovery | 0 | 0 | Empty | 0 | Empty |
| Subject | 0 | 0 | Empty | 0 | Empty |

No oldest-envelope observations were missing. The empty drain applies to the
19 acknowledged writes and does not establish sustained publication at 100/s.

Search sent 3,000 first pages. Six closed exact first pages, exact continuations
and exact linked Details, all finishing after cutoff. Request IDs joined 2,712
refusals to the normal entry queue and 252 to the normal return queue. Another
30 first pages reported `index_not_ready`. The sampled HTTP connections
averaged 21.62 idle in a transaction and 2.53 active over 100 samples. The next
cost separation concerns the occupied foreground leases and first-page entry
refusals. The combined arrival score remains below every required floor.

Both indexes covered the cold seed 377.10 seconds after the publisher booted.
The exact Search reference and 24 independent Detail bodies were captured
85.48 seconds later. Those stages preceded the offered window.

```sh
bash run-a.sh d5904abdbcc5f
```

[Single-A load, native audit and return log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/queued-detail-mix/native-a.log) ·
[Route, schedule and publication grade](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/queued-detail-mix/grade.json) ·
[Run command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/queued-detail-mix/run-a.sh) ·
[Pinned fixture hashes](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/queued-detail-mix/input.sha256)

### Book Search owner readiness under a full normal queue

The latest 24-Book mixed run had 3,000 first pages. Joining their original
request IDs to the listener receipts gives the following client elapsed
times for the first HTTP response. These samples include every in-window
original that reported its first step, including those that settled after
cutoff. Each interval runs from the first client request to its response and
includes queueing and native work.

| First-page disposition | Count | Median HTTP elapsed | p95 HTTP elapsed |
| --- | ---: | ---: | ---: |
| Normal entry queue full | 2,712 | 15 ms | 34 ms |
| Normal return queue full | 252 | 990.5 ms | 1,247 ms |
| Index not ready | 30 | 2,026 ms | 2,271 ms |
| Exact first page | 6 | 1,341 ms | 1,621 ms |

The ordinary mixed Book route used an unreserved return when it waited for a
shared owner readiness observation. The separate rank retry already reserved
its return or resumed immediately through the native claim check. The ordinary
readiness path now uses the normal permit in hand when other work is queued.
Each request still reads current owner state. Idle overlap can share a fresh
observation only with a funded return, and the chosen member performs that read
after its own return. The cohort no longer needs a separate leader acquisition.
An unfunded member keeps its permit and reads independently. A cancelled
member that has yet to start a read leaves the observation to another live
member. An in-progress leader keeps custody while the bounded native read
drains, and the result is still available to live peers.

The 288 first pages that passed entry set an upper limit of 14.4 complete
journeys/s at the observed entry rate, even if every one finishes on time. The earlier queue rotation
also decreased aggregate timely goodput. A candidate that shares more native
rank work must give each original an expiring continuation reference and its
own live disclosure. Sharing an ordinary PIT locator across independent
observations can let one cursor's exhaustion delete the other reader's
locator. The trial boundary is a warmed identical and distinct-query
comparison, with fresh late arrivals and both continuations consumed in
opposite orders.

[First-page stage join](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-owner-return/baseline-first-page-stages.json) ·
[Stage join command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-owner-return/first-page-stages.py) ·
[Independent reader custody constraints](serving-design-derivation.md#can-a-book-first-page-use-a-live-reader)

A local parser control used the exact 583-byte Book Search request from the
mixed run. Four alternating 3,000-request blocks per arm compared request
construction and budget binding with and without the installed bounded JSON
reader. Reserving, reading, parsing and releasing the body added 0.0307
CPU-ms and 0.0197 wall-ms per original on average. Pricing the 2,712 entry
refusals at that CPU cost gives about 4.2 CPU-ms/s for that slice. Route
matching, validation, transport, and scheduling remain separate costs.
Retain the existing body admission and error order for this workload.

Revision `4b67576960cb1` holds the tested source and verified declaration. A run
`mxdp18jt-80daffc4` with the hashed candidate at base `9d2fffdcb77b1`
passed five owner-readiness cases, the default Book Discovery ownership case,
and the ordinary mounted Book filter case. The cases covered a full FIFO
after return reservation, an unfunded caller, queued native work, leader
cancellation, draining active work on shutdown, distinct fresh observations,
mounted exact pages and current Detail across a physical Discovery replacement
and withdrawal. The native fixture used the isolated durability overlay. A
single allocation also passed declaration emission and construct. No new
scheduled mixed capacity score is attached to this change.

```sh
bun scripts/remote-check.ts --allowed-hosts a --estimate-ms 360000 --max-ms 1050000 \
  --output-tree kernel-client-v1 . -- bash -c '
    BOOK_CREATE_PAIR=1 KERNEL_CHECK_CONCURRENCY=2 bun run --cwd services/kernel check --tests-only \
      test/search/book-owner-readiness.test.ts test/search/discovery-request-ownership.test.ts \
      test/search/book-word-filter-http.test.ts -- \
      --test-name-pattern "Book owner|funded|default Book Discovery|ordinary Book filter HTTP"
    checks=$?
    bun run --cwd services/kernel typecheck --emit-client --generate-only
    declarations=$?
    printf "Focused checks exit %s, declarations exit %s\\n" "$checks" "$declarations"
    if [ "$checks" -ne 0 ]; then exit "$checks"; fi
    exit "$declarations"
  '
```

[Bounded JSON parser sample](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-owner-return/rejected-book-body-grade.json) ·
[Parser sample command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-owner-return/rejected-book-body.ts) ·
[A regression and verified output tree](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-owner-return/native-a.log) ·
[Native input hashes](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-owner-return/input.sha256)

### Subject recovery and worker restart on A

Fresh SSH to the registered A target executed a sentinel command. The ordinary runner passed its A placement
probe and admitted native run `mxdpozi7-75df356c`. One dependency preparation and migrated template supported seven
selected cases at `a0e0f7cd24d82` with the isolated durability overlay. The five passes covered the Worker adapter's
pause, current Semantic adoption, resume and rebuild, plus Subject recovery from an unclaimed rejection and a parked
unsent action, an eight-Book drain and paced Book writes. The existing lost-ACK receipt covers that case separately.

The Worker and Supervisor cases point at the committed `LINKS_CHANGED` event for the exact adopted revision, candidate
and author. The Worker also reads the live Semantic Source while Search is paused. Both cases verify that the engine
exposes the relation after resumption. A's Supervisor case initially failed before reaching adoption because it
queried the Subject alias before publication. Revision `6d4a52804398e` waits for the published alias, then checks the
Book through it.

The claimed Subject retry reached the intercepted replay with the original writer and exact retained action. The
transport grant was still held. Revision `6f6a83ec958ea` parks that grant during the already authorized transport.
The original writer, pending home, replay body and checkpoint remain bound to the same attempt. Receipt retention
and settlement require a reacquired grant and current native checks. A run `mxdq1sy7-0a3a4b8e` at that revision
passed the claimed-retry case. It observed the parked grant at the blocked request, completed an independent home
while the replacement's proof remained held, and settled the exact original through the installed Subject publisher.
The Supervisor case reached catch-up, then failed the start count. The first correction used the number of
services started at worker initialization and still failed in `mxdq7uym-639f829b`. The worker starts three
Search-owned services initially. Its pause and resume controls replace just the runner. Revision
`ccadd003b4a67` observes the paused worker and requires one additional Search service start, unchanged module
registrations, and unchanged start counts for all other modules. Run `mxdqdzsp-2954276b` then reached the previous
60-second cold publication cutoff before adoption. Revision `b516a7a8448a4` gives initial publication the same
360-second fixture budget as the installed Subject recovery tests. The resumed publication check retains its
existing 60-second test budget. A run `mxdqkjiu-129047f1` at that revision passed the full Supervisor case,
including resumption, service counts and a native Subject rebuild. The selected case took 198.79 seconds
including test file startup and cleanup. These runs qualify the exercised recovery paths. The scheduled mixed
throughput and the durable generation-completion suite still have separate acceptance.

```sh
bash run-a.sh a0e0f7cd24d82
bash run-retry-a.sh 6f6a83ec958ea
bash run-supervisor-a.sh b516a7a8448a4
```

[Combined A regression](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/paused-author-adoption/native-a.log) ·
[Combined command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/paused-author-adoption/run-a.sh) ·
[Combined input hashes](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/paused-author-adoption/input.sha256) ·
[Claimed retry and Supervisor retest](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/paused-author-adoption/retry-a.log) ·
[Retest command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/paused-author-adoption/run-retry-a.sh) ·
[Retest input hashes](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/paused-author-adoption/retry-input.sha256) ·
[Failed startup-count correction](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/paused-author-adoption/supervisor-counter-a.log) ·
[Cold publication cutoff](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/paused-author-adoption/supervisor-cold-a.log) ·
[Verified Supervisor lifecycle](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/paused-author-adoption/supervisor-a.log) ·
[Supervisor command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/paused-author-adoption/run-supervisor-a.sh) ·
[Supervisor input hashes](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/paused-author-adoption/supervisor-input.sha256)

### Overlapping complete Book rank windows

Revision `e4fecf0cd9044` closes enrollment when the first eligible request dispatches to the signed scorer. Up to
eight visits that have started opening the exact same query can share its authenticated result. Each visit resolves
the current grant and Source parent before using that result. Visits with a different query, grant, parent or target,
and visits that arrive after enrollment closes, dispatch separately. The transport result can reach a peer that
already holds a native permit while the dispatcher is waiting for its own return.

Each visit still checks native identities and terms and runs its own live Source and Access checks at FINAL. The
first eligible finisher whose page has a successor writes the immutable rank window. Peers with successors await
that write and sign independent cursor positions. A failed or uncertain adoption withholds those cursors. Expiry
and erasure retain custody of the window, so exhausting one cursor leaves the other cursor's ranked remainder
available. Each waiting peer enforces its own deadline and cancellation. The dispatcher retains the signed
operation, and each finisher receives the existing restart error if its own current proof fails.

A run `mxdr5h7t-66f89069` at `e4fecf0cd9044` used the native signed receiver with the shared host lifetime proof.
Both parallel first pages returned the exact first hit and independent cursor tokens at about 199 ms each. One
native rank window was present for the pair. Consuming the second cursor and then the first returned the exact
remainder at 117 and 120 ms without another adoption. A later identical first page returned in 121 ms and created
a new window. These timings describe the isolated requests. Capacity qualification still needs the 750/150/100
workload.

The same allocation passed the existing eleven rank-reader cases, client declaration emission and construct. The new
reader regression first used a fake FINAL row count fixed at two when the case supplied three raw hits. Revision
`396d52004e21c` counts the rows passed to FINAL. Its focused A check `mxdrc737-b48b6917` passed and observed one
receiver call for the two opening peers, a separate call for the late visit and a different query, two independent
FINAL callbacks, and one adoption for separate consumed ordinals. The follower completed while the leader's return
was still held. The mounted case and compiler results use the same application source. The emitted client closure
contained 1,168 declarations and three runtime modules and produced no tracked client changes.

```sh
bash run-a.sh e4fecf0cd9044
bash run-assertion-a.sh 396d52004e21c
```

[Mounted A receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/signed-book-rank-cohort/native-a.log) ·
[Mounted command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/signed-book-rank-cohort/run-a.sh) ·
[Paired fixture](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/signed-book-rank-cohort/paired-fixture.py) ·
[Mounted input hashes](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/signed-book-rank-cohort/input.sha256) ·
[Focused assertion receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/signed-book-rank-cohort/assertion-a.log) ·
[Focused assertion command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/signed-book-rank-cohort/run-assertion-a.sh) ·
[Focused input hashes](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/signed-book-rank-cohort/assertion-input.sha256)

### Entry capacity for stock rank sharing

The stock A ledger at `d5904abdbcc5f` contains 3,000 client timestamps for the same first-page search. Grouping those
timestamps in arrival order gives a sensitivity to time already spent waiting for native entry. Each modeled group
starts with its earliest original, adds matching arrivals inside the indicated interval, and stops at eight members.
The model assumes every member can use one complete rank after its own native admission and that every continuation
and linked Detail succeeds on time. It has no measured server-side queue-entry, READY, PIT-dispatch or settlement
timestamps for the modeled groups. The intervals do not add a gather timer to the serving path.

| Time available before native entry | Mean originals per group | Group dispatches/s to cover all original first pages | Optimistic Search/s at 288 group admissions |
| --- | ---: | ---: | ---: |
| 0 ms | 1.002 | 149.65 | 14.75 |
| 10 ms | 2.088 | 71.85 | 35.90 |
| 25 ms | 4.399 | 34.10 | 71.70 |
| 50 ms | 7.979 | 18.80 | 115.20 |

The last column allocates the 288 observed admissions to the largest modeled groups. Even with perfect eight-way
groups, 2,850 timely journeys require at least 357 productive groups per 20 seconds. All 3,000 require at least
375. This must improve both useful entry throughput and the cost of each admitted journey. A 16-member model at
100 ms covers the observed 3,000 starts with 190 groups, before accounting for each member's own Source, deadline,
authorization, continuation and linked Detail. The wider window and group still need measured server-side wait and
member admission costs.

Stock rank FINAL obtains its cut through the original PIT observation and bound Source bootstrap. The stock
retention implementation below uses that role and its native execution. The [queued first-page mechanism](#queued-first-pages-of-an-ordinary-book-rank)
freezes bounded borrowers before the physical PIT opens and gives each a separate opening and rank-entry proof.
Live group sizes and productive entry throughput still need a matched mixed measurement.

[Stock arrival calculation](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/signed-book-rank-cohort/reuse-arrivals.py) ·
[Demand and admission sensitivity](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/signed-book-rank-cohort/stock-arrival-bounds.json) ·
[Stock rank dispatch](../../../services/kernel/src/search/public-filter-consumer.ts) ·
[Rank cut proofs](../../../services/kernel/src/search/discovery-book-rank-delta.ts) ·
[Prepared expiry custody](../../../services/kernel/src/search/public-filter-custody.ts)

### Ordinary Book rank retention

Revision `8b2361f566bd4` lets an eligible ordinary Book search retain its already-paid complete first execution.
The native first-page FINAL binds the exact observation, execution, Source bootstrap and expiry. Each continuation
reads the original raw rank at its own position and proves current Source, Access and rank changes before delivery.
An incomplete or wider rank still uses native PIT continuation. Retained rank expiry erases the original native
execution and retires its Source bootstrap.

Single A run `mxdrvt6e-3c30d0b7` passed the mounted ordinary HTTP journey, the rank-reader, cursor, rank-delta and
authorization-deadline files, and client declaration generation. The mounted journey served two independent
continuations of the same cursor in 125.96 ms and 109.08 ms, kept one paid native execution, and exercised the
Discovery rebuild, withdrawal and durable Create replay. These are request timings from one fixture.

Revision `83307c5bc1a4d` commits the stock rank and blocks new ordinary PIT references in the same transaction.
The close worker waits for existing references, releases the owned OpenSearch PIT locators and leaves the exact
expiry receipt scheduled for the native rank. At 18.75 groups/s, holding one PIT per group for 300 seconds would
need about 5,625 contexts. The default OpenSearch per-node cap is 300, which would allow roughly 16 seconds per
group if all contexts were available to this path. The actual release rate under mixed load still needs measurement.
[OpenSearch PIT settings](https://docs.opensearch.org/latest/search-plugins/searching-data/point-in-time/#pit-settings)

Fresh non-multiplexed SSH to A succeeded before the detached-rank checks. The first attempt `mxds8ntj-e132fbb0`
requested both an output tree and the schema path as a return. The transport omitted that path from the input,
so the schema preflight stopped before running any test file. The actual Search dump retained by that preflight
matched the checked-in dump byte-for-byte. Client declaration generation, construct and schema generation then
completed successfully in that allocation. The 1,168 declarations and three runtime modules matched the output
recorded at `4991bd555c432`. The focused regression invocation `mxdsdqdu-8a009ce8` includes the schema as an input.

The mounted HTTP file passed on `83307c5bc1a4d`. It waited for the exact observation's owned PIT count to reach
zero before reading the saved rank twice, in 124.25 ms and 102.12 ms. It kept one paid execution and also covered
the rebuilt Discovery view, current withdrawal and durable Create replay. The other file passed three cases and
failed two fixed cost assertions. Two established ordinary close paths used one extra PostgreSQL statement and
the rotated close recorded one extra bound key. Source retirement and acknowledged PIT deletion succeeded in
both failing assertions.

The extra statement came from `2b1dfc0af0663`. It checks for a published Home claim and waits for its shared
advisory read lock after committing the close fence. Revision `8515fc09e9cc7` checks the lock in the first PIT
inventory statement and keeps the OpenSearch task inventory check for published Home observations. The focused
run `mxdsv3hm-8cf58e67` passed all six cases in 10.75 seconds. The existing statement budgets passed as written.
The new Home case verified that a held read lock prevents any engine request, then required both PIT deletion
and an engine task check after release. The run reused the analysis of all 2,522 SQL files. It reused the earlier
mounted HTTP receipt for stock-rank detachment through its separate worker path.

The single-A 750/150/100 mixed acceptance remains open. The focused runs measured exact rank and close behavior
in isolated fixtures. A new matched mixed run is needed to measure how much first-page grouping changes native
entry throughput under concurrent Detail, Create and publication.

[Initial A command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/stock-book-rank-window/run-a.sh) ·
[Initial A receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/stock-book-rank-window/native-a.log) ·
[Initial input hashes](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/stock-book-rank-window/input.sha256) ·
[Detached rank preflight command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/stock-book-rank-window/run-detach-a.sh) ·
[Detached rank preflight and generation](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/stock-book-rank-window/detach-native-a.log) ·
[Migrated Search schema](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/stock-book-rank-window/detach-pgdump.sql) ·
[Detached rank test command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/stock-book-rank-window/run-detach-tests-a.sh) ·
[Detached rank test receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/stock-book-rank-window/detach-tests-a.log) ·
[Detached rank input hashes](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/stock-book-rank-window/detach-input.sha256) ·
[Detached rank schema hash](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/stock-book-rank-window/detach-schema.sha256) ·
[Close inventory command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/stock-book-rank-window/run-close-inventory-a.sh) ·
[Close inventory receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/stock-book-rank-window/close-inventory-a.log) ·
[Close inventory input hashes](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/stock-book-rank-window/close-inventory-input.sha256)

### Queued first pages of an ordinary Book rank

Revision `b3a78b240c189` groups exact anonymous first pages while their original native entry is queued. One
normal permit admits the group, with at most eight originals. The permit runs one original at a time. Each
original supplies its own `JobContext`, opening exposure, Access check, deadline and cancellation. Followers
reserve positions against the existing normal queue bound. The group freezes at native entry without a gather
timer. A later request opens a new group.

The named opener commits the admitted member IDs and deadlines in the original `consumer_work` before dispatch.
Only a complete retained rank with a successor qualifies for sharing on this path. Each admitted member starts
at the first raw ordinal after proving the exact roster entry, capture, Source parent and native rank attachment.
It then projects and closes the page under its own current Source, Access, erasure and writer checks, and encodes
its own position. The opener's immutable execution owns expiry and PIT release. A member without a qualified
rank can retry its original path on a normal permit. Closed native rank boundaries and empty or partial windows
continue through their own existing work.

The isolated scheduler probe used the actual admission and coordinator to hold the only normal permit. Two
opening checks ran under their respective original job contexts, one member used the borrowed rank, and a late
arrival used a fresh request. A cancelled queued member returned its reservation without entering a role. This
probe uses stub rank reads. The native A comparison exercises the mounted real Search and PostgreSQL path.

The first A run `mxdteqnb-8f2d5695` passed the rank reader and admission-yield files. The mounted fixture stopped
before its pair because its transport gate omitted query parameters. Client declaration emission also reported a
TypeScript narrowing error in group permit cleanup. Revision `280fd9dcf1042` fixes both and reruns only the
mounted fixture and declaration emission.

On `280fd9dcf1042`, A run `mxdtnnsg-feff9b24` served the queued pair in 514.24 ms and 636.26 ms. The durable
record had one enrolled follower and one paid execution. After the physical locator was released, the two
independent continuations returned the exact second page in 104.13 ms and 94.87 ms. The fixture proceeded through
the Discovery rebuild, durable Create and exact replay. A later authored editor query returned a restart while
the Source home position moved after withdrawal. The fixture had already checked the exact withdrawal result and
the local erasure evidence. Revision `507b905fea78a` applies the same bounded publication recovery check to the
authored query. It requires the exact survivors and reports any restart before the resulting first page. Client
declarations and construct passed in `mxdtnnsg-feff9b24` and the emitted files are in `32701fdcf9e97`.

Single A run `mxdtxj3p-d818e63b` passed the full mounted journey on `507b905fea78a` in 192.30 seconds. It repeated
the exact grouped first pages and independent replay after physical PIT deletion, verified current visibility
and the two publication paths, and completed native Create replay and withdrawal recovery. The authored editor
query reached the exact survivors on its first request in that recovery window.

Revision `f0d681c94e390` starts the opener after its own Access preparation. The bounded roster contains only
member IDs and deadlines. Each follower prepares its current Access before borrowing the rank. If the opener
produces no retained rank, the follower prepares once on ordinary admission. The two scheduling assertions fail
on `9a1140b1900cb` and pass with the candidate. The combined local run passed all 12 scheduling and admission
tests, including denial before rank access. Native timing and combined acceptance for this revision remain open.

[Scheduler probe](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/stock-book-first-openings/queue-probe.ts) ·
[Scheduler result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/stock-book-first-openings/queue-probe.log) ·
[Opener scheduling control](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/distinct-detail-primary/opening-control.log) ·
[Opener scheduling candidate](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/distinct-detail-primary/opening-candidate.log) ·
[Mounted A command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/stock-book-first-openings/run-a.sh) ·
[Mounted A receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/stock-book-first-openings/native-a.log) ·
[Mounted input hashes](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/stock-book-first-openings/input.sha256) ·
[Focused rerun command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/stock-book-first-openings/run-fix-a.sh) ·
[Focused rerun receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/stock-book-first-openings/fix-native-a.log) ·
[Focused rerun input hashes](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/stock-book-first-openings/fix-input.sha256) ·
[Withdrawal regression command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/stock-book-first-openings/run-final-a.sh) ·
[Withdrawal regression receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/stock-book-first-openings/final-native-a.log) ·
[Withdrawal regression input hashes](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/stock-book-first-openings/final-input.sha256)

### Single-A mixed result with queued Book rank openings

Run `mxdu4sgn-205e5975` measured `32701fdcf9e97` with one ordinary listener on A. It reused the 24-Book fixture
design, 20-second fixed arrivals, 32 normal permits, 40 data sessions and 32 waiting positions of
`mxdoatih-433ccdff`. Both runs generated their own actor and subject IDs and froze the exact bodies for that run.
They offer a workload comparison across revisions. PostgreSQL reported `fsync`, `synchronous_commit` and
`full_page_writes` on, and both native publication workers stayed active during the mixed window.

| Scheduled original | Offered | Timely correct | Correct/s | Failed | Late correct | Unissued | Scheduled-arrival p95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Detail | 15,000 | 1,364 | 68.20 | 13,596 | 40 | 0 | No finite score |
| Complete Search | 3,000 | 0 | 0 | 2,990 | 10 | 0 | No finite score |
| Durable Create | 2,000 | 17 | 0.85 | 1,981 | 2 | 0 | No finite score |

All scheduled originals settled and k6 dropped none. All 18,567 failed originals returned HTTP 503. Each
route finished fewer than 95% of planned arrivals correctly by cutoff. The earlier run measured 70.10, 0 and
0.85 correct/s in the same route order. The new run leaves the 750/150/100 acceptance open.

Exact first pages increased from 6 to 52. Of the 52 second-page requests, 39 were refused at normal entry,
three returned `index_not_ready`, and 10 were exact. Those 10 also finished their linked Details. They all
finished 0.67–1.43 seconds after cutoff. First-page normal entry refusals rose from 2,712 to 2,751. The
new first-page refusals also include 133 readiness errors and 49 deadline errors. Mean listener sessions
idle in a transaction were 20.44, compared with 21.62 in the earlier run.

At client drain, 52 retained ranks opened since the start of offer covered 127 enrolled members, including
the openers. The group sizes and counts were 1 × 20, 2 × 9, 3 × 10, 4 × 10, 5 × 1, 6 × 1 and 8 × 1.
All 52 had released their owned physical PITs. Enrollment counts record binding at dispatch. Each reader
still needs its own completion. The measured loss from first page to continuation points to the entry and
held-permit boundaries before widening groups further.

| Publication owner | Pending before offer | Pending at client drain | Oldest at client drain | Pending after observation | Oldest after observation |
| --- | ---: | ---: | --- | ---: | --- |
| Discovery | 0 | 0 | Empty | 0 | Empty |
| Subject | 0 | 0 | Empty | 0 | Empty |

Both owners covered all 19 acknowledged Create originals and both physical indexes contained those Books.
Post-window replay returned the exact original HTTP 201 bytes. Publication depth here reflects the admitted
writes of this run.

```sh
bash run-mix-a.sh 32701fdcf9e97
```

[A mixed run command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/stock-book-first-openings/run-mix-a.sh) ·
[A mixed run receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/stock-book-first-openings/mix-native-a.log) ·
[A mixed run grade](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/stock-book-first-openings/grade.json) ·
[A mixed input hashes](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/stock-book-first-openings/mix-input.sha256)

### Preferred Book continuations and held Detail release heads

`b5b08d66c5967` gives a freshly confirmed complete Book rank one bounded, same-listener queue preference.
The continuation can replace the newest fresh entry at capacity. Ordinary requests keep three of every four
starts while both queues have waiters. The fixed queue and active limits still govern both paths, and each
continuation performs its own current checks. `838694888ac3c` obtains the two Global release heads in the
already authorized Detail holder's identity read. A reader that opens a different snapshot reads its own
heads. Definition and extension bodies still resolve from the heads observed on the owning snapshot.

Single A run `mxduwy1i-0d9ca67d` on `838694888ac3c` passed the focused admission and mounted Detail
cases. Mounted Detail verified the held Link proof, withdrawal and absence of a separate Global head read.
The combined mounted Book trial reached the preferred continuation, which returned a fail-closed restart
on its first attempt. The runner's isolated retry passed the crowded exact continuation, independent
replay, a replacement Discovery generation, durable Create replay and current withdrawal across both indexes.
The first attempt leaves a load-sensitive restart to account for under mixed arrival. `ef217477808b1`
fixes the declarations' type import and seeds the Definitions fixture when its historical-snapshot case
runs in isolation. Single A run `mxdv9r5h-01951039` passed that case and generated the client output
tree. The held and independent head reads agreed on both sides of an activation. `0a013c7fe13a3`
records the seven changed declarations. The passing admission, Detail and mounted Book runtime receipts
remain tied to their original checks. The follow-up changed one type-only import and the Definitions
fixture.

[Focused A command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-continuation-admission/run-a.sh) ·
[Focused A log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-continuation-admission/native-a.log) ·
[Focused input hashes](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-continuation-admission/input.sha256) ·
[Definitions and declarations command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-continuation-admission/run-fix-a.sh) ·
[Definitions and declarations log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-continuation-admission/fix-native-a.log) ·
[Focused follow-up input hashes](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-continuation-admission/fix-input.sha256)

### Single-A mixed result with request and PostgreSQL timing

Run `mxdvfjor-5eac3624` pinned `ef217477808b1` with a private timing overlay. One listener served the
same 20-second fixed-arrival mix as `mxdu4sgn-205e5975`. The fixture used 24 Book cases, a fresh exact
reference, 32 normal permits, 32 waiting positions and 40 listener data sessions. PostgreSQL reported
`fsync`, `synchronous_commit` and `full_page_writes` on. Discovery and Subject publication both ran.

| Scheduled original | Offered | Timely correct | Correct/s | Failed | Late correct | Unissued | Scheduled-arrival p95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Detail | 15,000 | 1,155 | 57.75 | 13,803 | 42 | 0 | No finite score |
| Complete Search | 3,000 | 0 | 0 | 3,000 | 0 | 0 | No finite score |
| Durable Create | 2,000 | 17 | 0.85 | 1,979 | 4 | 0 | No finite score |

All 20,000 scheduled originals settled. Failures comprise 18,775 HTTP 503 and seven HTTP 409 responses.
One Search original obtained an exact first page. Its continuation obtained a permit and returned
`search_restart_required`. The other 2,999 first pages returned 2,804 overloads, 168 readiness failures,
21 deadline errors and six restarts. The reference measured 68.20, 0 and 0.85 correct/s and 52 exact first
pages. The new run shows no capacity improvement and leaves the 750/150/100 gate open. The profiler and
fresh seed distinguish this diagnostic from a controlled measurement of either code change in isolation.
The single continuation leaves too little evidence to price the priority policy at mixed load.

| Publication owner | Pending before offer | Pending at client drain | Oldest at client drain | Pending after observation | Oldest after observation |
| --- | ---: | ---: | --- | ---: | --- |
| Discovery | 0 | 1 | 19.58 ms | 0 | Empty |
| Subject | 0 | 1 | 19.58 ms | 0 | Empty |

Both publication checkpoints and both physical indexes covered all 21 acknowledged original Creates.
Post-window replay returned the original HTTP 201 bytes.

The overlay sampled one in 16 HTTP requests per route and paired PostgreSQL activity with the application's
backend PID, statement start, client ReadyForQuery and promise completion. It matched 121 of 2,042
listener sessions sampled idle in a transaction during arrivals, with zero trace overflow. In that matched
sample, 110 observed an idle backend before the client received ReadyForQuery. In 11 the client had
already submitted the next statement and the backend had yet to start it. Detail accounted for 92
matched samples. Its median query round trip was 10.45 ms and its median gap between query completion
and the next submission on the same lease was 0.10 ms. The trace combines transport and scheduling
time before ReadyForQuery and cannot distinguish them.

The 69 sampled successful Detail requests dispatched 2,147 SQL exchanges, including 277 transaction
starts, 345 anonymous permission formulas and 138 permission-time reads. The next owner probe should
price fewer dependent PostgreSQL exchanges in the related Detail, Summary and edition reads. Each
independent current permission or disclosure decision needs to be represented in the resulting snapshot
proof. Profiler results give this boundary priority over tuning application work between statements or
widening preferred admission before exact first pages recover.

```sh
bash run-profile-mix-a.sh ef217477808b1
```

[Mixed A command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-continuation-admission/run-profile-mix-a.sh) ·
[Mixed A log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-continuation-admission/mix-native-a.log) ·
[Mixed A grade](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-continuation-admission/grade.json) ·
[PostgreSQL timing grade](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-continuation-admission/lease-grade.json) ·
[Mixed input hashes](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-continuation-admission/mix-input.sha256)

### Book Detail presentation exchanges

The timed Detail sample supplies 31.1 exchanges per successful response. The common post-holder
pattern includes separate foreign-identity disclosure, publication and related-presentation snapshots.
The earlier shared later snapshot saved four to five exchanges and increased mean occupied
connection time by 0.684 ms. Retain the three cuts and remove dependent submissions within them.

`b942eb1d9d38a` reads the selected language's stored Summary and its live closing inputs in one
exchange. The packet's own edition, representative selection and recorded homes select the closing
probes. The same current Access, release, home epochs and revisions, cover custody and source fences
still admit the Summary. The native Summary remains available when the packet is absent or stale.

On the related-presentation snapshot, labels remain provisional until one Access batch decides
the requested original IDs and the Summary targets. A redirected original and its target retain
separate decisions. The Summary still proves its own rows, and later selected editions have
their own native decisions. `735f36a65bf32` adds a mounted withdrawal after the holder transaction
commits and observes the batched Access exchange on the related snapshot.

Single A run `mxdw6wou-3100330e` on `735f36a65bf32` passed both mounted Detail cases and the
imported-source withdrawal case. Its validated client tree supplied the two declaration changes in
`0a86b744bf1a3`. The candidate's native Book fixture initially coupled a representative edition with
the Book used for statement moderation. The run passed the initial byte-parity and closing-input
assertions, then failed an independent List locator's revision check. `00a9fa1c6d742` moves the
edition coverage to a separate Book within the fixture. The original mounted Detail and withdrawal
receipts still apply after this fixture-only change. A run `mxdwdpi0-95a1ebc0` repeated only the
publication case and passed all 156 assertions. That case observed one packet read and one closing-input
read in the same statement, including a selected edition, and preserved native reconstruction after
a packet miss or invalidation. The exact mounted response used 29 SQL submissions with its published
Summary and 40 with the ordinary reconstruction on the same candidate and fixture. This comparison
prices the two installed paths and leaves the isolated timing effect open.

[Bundled A command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/detail-presentation-exchanges/run-a.sh) ·
[Bundled A log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/detail-presentation-exchanges/native-a.log) ·
[Bundled input hashes](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/detail-presentation-exchanges/input.sha256) ·
[Publication follow-up command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/detail-presentation-exchanges/run-book-a.sh) ·
[Publication follow-up log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/detail-presentation-exchanges/book-native-a.log) ·
[Publication follow-up input hashes](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/detail-presentation-exchanges/book-input.sha256)

Two fewer exchanges on the common path cover part of the measured demand. The 32 normal
permits can supply at most 24.6 permit-ms per successful HTTP request averaged across 750 standalone
Details, 150 three-request Search journeys and 100 Creates per second. That budget excludes
refused and retried work. The instrumented saturated Detail median was 362.5 ms of permit hold.
An isolated exchange saving cannot close that gap by itself. The next structural comparison should
price set-oriented reads for distinct ready originals and the full cost of a natively revalidated
Detail projection. Both must preserve independent deadlines, exact responses across a concurrent
edit and withdrawal, and durability and publisher capacity under mixed traffic.

The next covered-holder candidate shares the identity and body exchanges for distinct ready
originals. Single A verified native parity and withdrawal and observed 141 distinct-ID holder
groups at 750 offered Detail requests/s in the mounted diagnostic. The matched mixed offer
remains open because the unloaded Search reference did not become ready. [Covered holder
batch evidence](public-detail-batching.md#covered-holder-batch)

#### Share scalar slots on the authorized Detail holder snapshot

`d6de28c6e0b0a` gives ready members of the existing Global holder
batch a single scalar-slot reader. Each member resolves its own release
and supplies only its original and declared scalar properties. The
existing bounded slot lookup demultiplexes the results by original and
property. Adoptions, rejections and current statement concealment remain
part of that lookup. The member keeps its deadline, byte projection,
causal anchors, independent closing Related and Source reads, and the
original fallback after a failed holder transaction.

B `mxghmr46-616b3539` used durable PostgreSQL and a warm cache for all
2,523 SQL analysis inputs. Its six selected cases shared one native
preparation. Five passed, covering current Related and Source withdrawal,
merged identity, and the queued same-key path. The distinct-original case
initially failed at the new SQL observer. It matched the module's raw SQL
without the comment appended by Reylo. Preparation took 183.792 seconds,
including 150.222 seconds waiting for pressure and recovery. The command
took 223.226 seconds, with zero load reruns.

`36b60dcd71aac` tightens the shared view type with byte-identical Bun
transpilation. `897f3c10461d8` fixes the test observer to recognize the
driver text. Only the previously failing case was rerun. The mounted local
test passed 37 assertions on durable PostgreSQL 19 at `897f3c10461d8`.
Two anonymous Books on distinct routed homes shared one scalar head
submission and one compact-history submission in each tested cohort.
Each response matched its standalone body, ETag and causal anchors.
Withholding the related Person after the holder read still removed it from
the subsequent response. The test used local Bun 1.4.3. Its first
offline setup lacked a current SQL analysis entry. The online retry
spent most of its 367.93 seconds analysing imports, with 13.96 seconds
in the case. The earlier B run retains the separate passing cases
and its exact Bun canary receipt.

The change reduces driver submissions for eligible cohorts. It has no
new occupied-connection or aggregate throughput measurement.

```sh
REMOTE_CHECK_RECEIPT_FD=3 REMOTE_CHECK_RECEIPT_NONCE=neon-detail-scalar-holder-b \
bun scripts/remote-check.ts --allowed-hosts b --bind-source --estimate-ms 270000 --max-ms 760000 . -- \
env KERNEL_CHECK_DURABLE_DATABASE=1 KERNEL_CHECK_CONCURRENCY=1 \
bun run --cwd services/kernel check --tests-only test/semantic/subjects-http.test.ts \
test/semantic/subject-detail-source-withdrawal.test.ts test/semantic/merges.test.ts \
-- --test-name-pattern '^distinct ready Details|^queued anonymous Detail|^public Detail shares|^mounted anonymous Detail|^mounted Detail loads|^a merge redirects'
```

[Grouped B log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/detail-scalar-holder/b-native.log) ·
[Grouped B receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/detail-scalar-holder/b-native.jsonl) ·
[Local targeted command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/detail-scalar-holder/run-local.sh) ·
[Local targeted result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/detail-scalar-holder/local-online.log)

### Source-bound single-A mixed run with the covered holder

A accepted a fresh non-multiplexed SSH session and ran `mxdy3icx-96fb2492` at `9a1140b1900cb`.
The first diagnostic harness attempt `mxdxzcbz-dcec212a` stopped before its offer because the test-only
observer was initialized after CLI startup. The replacement initializes it before startup and stops collecting
reference traces before the offer. Cleanup was verified for the stopped allocation. In the replacement, both
physical indexes covered the seed and both queues were empty. The Book view reported ready for generation 1.
An unloaded two-page Book journey and linked Detail matched the frozen reference before any timed traffic.
This resolves the preflight for this allocation. The earlier cold readiness failure remains unexplained.

The command ran the named mounted check once with one ordinary CLI listener, 24 seed Books, 100 distinct writer
actors, 32 normal permits, both publication owners and PostgreSQL durability enabled. The 20-second offer
dispatched all 20,000 scheduled arrivals with zero unfinished or dropped. The fixture passed 81 assertions.
Performance acceptance remains open. This run used the scheduling code before `f0d681c94e390`.

| Operation | Offered/s | Correct within window/s | Failed | Late correct | Unissued | p95 from planned arrival |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Exact Detail | 750 | 62.90 | 13,705 | 37 | 0 | Unavailable |
| Two exact Search pages and linked Detail | 150 | 0.00 | 2,984 | 16 | 0 | Unavailable |
| Unique durable Create | 100 | 1.05 | 1,976 | 3 | 0 | Unavailable |

Fewer than 95% of scheduled arrivals completed correctly by cutoff in every lane. The p95 values over successful
responses alone were 849.6 ms, 2,195.5 ms and 1,816.7 ms, respectively. At client drain, Discovery had four
pending positions in four homes with the oldest aged 57.18 ms. Subject had one pending position aged 12.29 ms.
Both queues returned to zero with no remaining oldest age in the next 1.68 seconds. Both physical indexes
held all 24 durable births. The check also verified exact Create replay after drain. The separate replay probe
under load was refused as overloaded. Current-Access withdrawal and publisher-recovery checks retain the source
revisions recorded in the earlier mounted receipts and have yet to run on the final combination.

Under load, 2,763 of 3,000 first pages were refused at normal entry because the queue was full. Of 66 exact first
pages, 41 had an exact second page and 16 finished their linked Detail after cutoff. Twenty-two second pages
requested a restart. The group trace recorded 294 committed Detail transactions serving 707 grouped holders
and zero trace overflows. These counters establish path use. The run has no same-window control for the grouping
change. Across 100 samples the listener averaged 16.17 PostgreSQL sessions idle in a transaction waiting for
the client and 3.71 active sessions. This points to transaction occupancy and native admission as the next paths
to attribute. Raising queue length alone leaves the occupied work unchanged.

Reuse this run as the measured reference for the installed source. The next combined candidate check should run
the targeted mounted correctness cases on one pinned source and use the same offer only after its unloaded exact
Book reference closes. This keeps cold setup, accepted work and load failure attributable before another full run.

[Exact command and pinned worktree construction](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/distinct-detail-primary/run-observed-a.sh) ·
[Input hashes](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/distinct-detail-primary/observed-input.sha256) ·
[Native A receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/distinct-detail-primary/observed-native-a.log) ·
[Mixed score](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/distinct-detail-primary/grade.json) ·
[Detail batch counters](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/distinct-detail-primary/primary-grade.json) ·
[Early harness stop and cleanup](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/distinct-detail-primary/scored-stopped-cleanup.json)

### Fewer exchanges at the Book closing snapshot

The previous lease trace found 110 of 121 joined idle-in-transaction samples before the client received
ReadyForQuery. Source inspection found the relevant OpenSearch checks and card recovery outside the closing
transaction. Reducing dependent native submissions targets an observed source of occupancy. Moving the
closing Access check before the engine read would admit stale exposure or Subject authority.

`b5174b702622c` reads the authoritative time, the Global home and both temporal exposure groups in one
statement on the closing client. It lends the returned time to the original current Subject Access check
and releases it when that callback settles. The configured clock and transaction-clock fallback retain
their prior meaning. A move or a missing Global home still prevents disclosure. This removes one acknowledged
exchange from the mounted anonymous Book close, including retained pages.

`f3e9ef667cebc` supplies the exact sealed Definitions digest and activation head to native Book presentation.
Keyword and content checks can use that observation for up to two fewer pointer reads on the same SQL snapshot.
An unbound or replaced Book publication supplies no activation. The positive seal still requires the current
head as well as the digest, so reactivating the same definition body cannot qualify stale evidence. The
mounted Search, Source and Book visibility checks keep their existing closing order.

The source-bound A batch `mxdyssx6-8d0e8e24` at `b5174b702622c` passed the seal test, including
same-digest reactivation. The mounted journey returned exact first pages, grouped originals and retained
continuations. Its final result was unavailable after the SSH stream disconnected. The native terminal receipt
reported exit 1 and reconciliation verified resource cleanup. The test batch also exposed fixture typing issues
and a missing-partition stub that still returned zero rows. Revisions `542b98ce11b06` and `d91d996bba471`
repair the fixtures. No selected production source had a compiler error in the A batch. C runs
`mxdyy64c-0eeaf58a` and `mxdzafxq-e24bb0e2` both reached their lifetime limit after starting the test database
and before the selected gate case. The second run used tests-only mode. Cleanup was verified for both.
The gate case moved to A and passed 16 assertions at `d91d996bba471` in `mxdzlxmr-4d50ec1f`. It covers the
configured instant, the transaction clock, empty and moved partitions, group order and release of the time
after the callback. The valid seal result is reused. The 750/150/100 capacity result still belongs to
`9a1140b1900cb`.

The shorter A batch `mxdz7tsd-5a33107e` at `d91d996bba471` passed the mounted Book journey, the precise
exposure and Access callback, and the imported-source Detail withdrawal, with 657 assertions in three files.
The journey covered grouped first pages, retained continuations after PIT release, both publication owners,
a Discovery rebuild, durable Create replay and recovery after an exact withdrawal. One Create reached an exact
ranked page 505.72 ms after acknowledgement with no restarts. Anonymous withdrawal convergence
observed one fail-closed restart before the surviving results returned. A separate interrupted Subject publisher
check still uses its earlier revision-qualified receipt.

For the 10 successful mounted requests with a single ordered set of capture, query, presentation and final
markers, median allocation-to-capture was 72.53 ms and presentation-to-final was 71.26 ms. The three
matching requests without a capture marker spent a median 40.50 ms from presentation to final. These are
stage timings of the native fixture. They identify capture and closure as available work and leave timed
capacity and any isolated before/after latency comparison open.

`e0a6add4905ba` derives and encodes the named Book request's dependency keys and capture before checking
out the connection. The Source attachment and the fresh rank admission still use their original read-committed
transaction and exact inputs before permitting PIT dispatch. Formatting, lint and diff checks pass. This
change follows the pinned mounted run and will enter the next combined candidate check.

```sh
bun scripts/remote-check.ts --allowed-hosts a --bind-source --estimate-ms 170000 --max-ms 650000 . -- \
  env KERNEL_CHECK_CONCURRENCY=1 bun run --cwd services/kernel check --tests-only \
  test/access/gates/group-snapshot.test.ts -- \
  --test-name-pattern '^the Global partition witness and ordered temporal openings share the same native read$'
```

[Consolidated native command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-native-round-trips/run-a.sh) ·
[Consolidated A receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-native-round-trips/native-a.log) ·
[A terminal reconciliation](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-native-round-trips/a-settlement.json) ·
[C check timeout](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-native-round-trips/gate-compiler-timeout.log) ·
[C tests-only timeout](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-native-round-trips/gate-tests-only-timeout.log) ·
[Exposure fixture follow-up](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-native-round-trips/gate-native.log) ·
[Mounted A follow-up](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-native-round-trips/serving-native-a.log) ·
[Returned native log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-native-round-trips/serving-kernel.log)

### Named Book capture reuses one verified parent definition

`2e713e4c9b039` keeps one immutable, verified Book population definition per Source binding. A request
first obtains a fresh native attachment. Reuse requires the returned definition, owner epoch, Source configuration,
verified release object, capture bytes, dependency keys and registered bytes to agree. A changed value takes the
full decode, compile and binding verification path. The visitor's exact capture, current rank admission,
PIT custody, and publication and disclosure checks still run for each request. The expected change is one
fewer parent compilation on a warm capture, with the publication proof and SQL exchanges unchanged.

A run `mxdzwyyo-10d8ea43` passed the mounted Book case at `2e713e4c9b039` with 331 assertions. Its
first visitor compiled the parent definition. The subsequent fresh request reached the PIT dispatch barrier
with zero parent compilations. The same case exercised grouped first pages, retained continuations, release
replacement, durable Create replay and withdrawal on the two publication paths. The separate timed A run
uses this exact revision with the earlier fixed-arrival workload and grader.

The related round-trip opportunity is to submit first-window PLAN then current START through one native
routine with two sequential commands on the same read-committed client. The routine would retain the original
result checks and separate logical charges. RESERVE consumes START's validated result and dynamic charge.
After retention commits, dispatch still needs the exact live page, lease, current publication and engine fence.
Testing the combined routine requires a withdrawal committed between retention and START, a pre-commit rollback,
and a lost commit reply. Compare time from allocation to engine dispatch as well as the full request time.

[Focused mounted A command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-capture-definition/run-a.sh) ·
[Mounted A receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-capture-definition/native-a.log) ·
[Single-A mixed command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-capture-mixed/run-a.sh)

### Single-A mixed run after the Book capture and closing changes

Run `mxe03hch-17750be7` at `2e713e4c9b039` verified both seed publications and matched its unloaded exact Book
reference before the timed offer. The prior `9a1140b1900cb` receipt and this candidate share the runner overlay,
issuer and fixture hashes. Each run generated its own actors, Book IDs and exact reference. One listener ran
with 32 normal permits, 40 data connections and 32 waiting positions. PostgreSQL durability and both publication
owners stayed enabled. The candidate dispatched all 20,000 scheduled arrivals and recorded zero unfinished
requests. The native fixture passed 82 assertions.

| Operation | Offered/s | Previous correct within window/s | Candidate correct within window/s | Candidate failed | Candidate late correct | Candidate unissued |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Exact Detail | 750 | 62.90 | 67.30 | 13,620 | 34 | 0 |
| Two exact Search pages and linked Detail | 150 | 0.00 | 0.10 | 2,983 | 15 | 0 |
| Unique durable Create | 100 | 1.05 | 1.15 | 1,974 | 3 | 0 |

The scheduled-arrival p95 is unavailable for each operation because the fraction of correct completions fell
below 95 percent in the scoring window. Latency p95 over successful arrivals was 759.1 ms for Detail,
2,812.8 ms for Search, and 1,811.5 ms for Create. The candidate served 126 exact first pages and 79 exact
continuations, compared with 66 and 41 in the previous run. Of the 79 candidate continuations, 62 linked
Details were refused at normal entry when the queue was full. The first-page queue-full refusals fell from
2,763 to 2,735. Two complete Search journeys met the cutoff.

Discovery and Subject each had zero pending positions and no oldest pending age before the offer, at client
drain and after observation. Each physical index held all 26 durable births, including the 23 acknowledged
within the window. Create replay returned the exact original response. The queues describe the admitted
writes in this run. The aggregate observation leaves the throughput target and the isolated effect of each source
change open. Even if every one of the 126 exact first pages had completed a correct journey inside the scoring
window, the result would have been 6.30 Search journeys/s. Initial admission and occupied work bound that tier
before continuation and linked Detail costs enter the calculation.

[Mixed native receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-capture-mixed/observed-native-a.log) ·
[Matching benchmark input hashes](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-capture-mixed/observed-input.sha256) ·
[Scored outcomes and both publication queues](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-capture-mixed/grade.json)

### Single-reference Book Detail presentation

The earlier matched timing trace covers 69 exact Details. Its foreign target and related presentation
snapshots averaged 48.30 and 110.10 connection-ms per completed request, respectively. Those measurements
precede the latest holder and Summary changes. At the mixed floor, 32 normal permits provide at most
24.6 permit-ms per HTTP request after counting the two pages and the linked Detail in each Search journey.
This bound gives priority to removing native operations and checkout time before widening admission.

`2c04cc6f99ec3` reads a singleton Book reference and the current Definitions activation in one statement
on the existing related presentation snapshot. The direct visible case also applies the transaction-local
generic-plan setting in that statement. It removes two separate submissions when the release body is warm.
A redirect still needs a current terminal read and uses the existing planner setup after that read. Immutable
release bodies retain the existing exact-digest cache and cold load. Labels remain provisional until the
original and any terminal have their required Access decisions. The earlier foreign-target withdrawal
check and holder snapshot keep their independent custody.

Run `mxe0x7ad-353dd513` exercised the candidate on A with the durable database overlay. All three
selected native cases passed, with 144 assertions across full response parity, withdrawal during the
mounted Detail, imported Source withdrawal, and fresh redirect and label projection. The mounted
trace found the combined statement on the Summary connection, no standalone activation or planner
setup within that snapshot, and one current related Access formula. The combined command exited 1
on two new TypeScript diagnostics for the empty result and a preexisting optional-signal fixture
diagnostic. `30a1c4506228d` types the empty result and makes the fixture omit an absent signal.
The receipt's remote cleanup was verified. The native case counts apply to `2c04cc6f99ec3`.
The follow-up quality run `mxe13cnk-7168f634` at `30a1c4506228d` exited 0 with the four changed
production files in scope. It found no diagnostics in those files or the adjusted fixture. Compiler
diagnostics elsewhere in the workspace remain in the log. The follow-up ran zero test cases and reused
the preceding native behavior receipts. No new capacity score is recorded for this change.

Two further changes target different costs. First, pair the Access-owned anonymous formula with a
native Summary packet statement where the same snapshot already supplies the exact visible original and
edition. Eligibility still needs the prepared native capability and the existing evaluator. Bind its
transaction decision time separately from the database wall-clock deadline, and retain the ordinary
formula for a custom adapter or a later wait. Second, group ready reads separately at foreign disclosure
and related presentation. The mixed fixture uses two shared Concept targets; the cheapest discriminator
is to capture compatibility and readiness at those two owner calls during the next combined load.
Count feasible same-turn groups and saved submissions before changing the scheduler. Include each
request's live outcome, queue delay and independent deadline when comparing either change.

[Focused A command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/related-book-release/run-a.sh) ·
[Native A assertions and compiler diagnostics](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/related-book-release/native-a.log) ·
[Quality follow-up command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/related-book-release/run-quality-a.sh) ·
[Quality follow-up result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/related-book-release/quality-a.log) ·
[Native run cleanup](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/related-book-release/cleanup.json) ·
[Quality run cleanup](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/related-book-release/quality-cleanup.json)

### Anonymous Book Detail decisions inside their native read statements

`f38084af1bee9` attaches the native anonymous Access formula's wall deadline to two existing
snapshot reads. A visible singleton foreign reference returns its current identity and database-clock
observation together. A published Book Summary with no selected media or Source Fence reference
returns its current input pins, representative selection, per-ID visibility and Access observation
together. The latter can include the exact selected edition. Each eligible close saves one separate
formula submission. The earlier foreign disclosure and later Summary still take separate snapshots.

The installed Access handle supplies the prepared database deadline before dispatch. The native
owner statement binds the exact IDs and materializes its inputs before the PostgreSQL wall-clock
comparison. The server checks the caller deadline again when consuming the
observation. The returned transaction instant remains distinct from the wall clock. The installed
policy still decides from the observed visibility and the anonymous formula's fixed grant inputs.
The callback applies the observation once to its exact IDs. Redirects, media and Source dependencies,
custom Access, and unsupported or metered decisions take their existing formula path.
`985a5304a724f` leaves the owner's query lifetime in force when a packet has no usable Access
observation. The required Access deadline is enforced when an observation is consumed.

Run `mxe1gy70-be778c71` on A at `f38084af1bee9` passed both selected cases, 231 assertions, and
the scoped compiler, lint and format checks. The mounted card case saw both fused observations
and zero separate formulas on those snapshots. It produced the same full response from the
published packet and reconstruction, including the representative-edition case. An expired database
deadline with a live request returned HTTP 503. The second case exercised the one-permit mounted
Detail and withdrew a referenced original during an in-flight holder read. Distant compiler
diagnostics remain in the log outside the checked files.

The mounted fixture recorded 25 statements on the published Detail and 37 on the same source
revision's reconstruction. Those totals compare two serving modes. The separate-formula trace,
compared with the previous one-formula-per-close contract, establishes two saved submissions in
the eligible case. The 12-statement difference also includes native reconstruction. The small local
probe at `985a5304a724f` verified the narrowed lifetime change. A packet miss returns to its
caller under the owner's lifetime and an expired Access decision still fails closed. The absence
of a native capability on a custom handle was also verified. Mixed throughput awaits the next
combined measurement.

The other repeatable cost is clock preparation. The historical complete-Detail trace contains
138 permission-time exchanges across 69 successful requests. The ordinary unmetered anonymous
holder could obtain its database wall sample during its existing visibility and security-revision
point read. Its point formula would still validate the current revision and take its configured final
decision instant. The request batch could borrow that same bounded calibration, derive its own
deadline and keep its independent transaction time. The generic Access preparation supplies explicit
decision instants and gate handles, so an ordinary-only borrower needs a separate capability.
After a Link wait or a changed binding it needs a new sample. Compare the two removed clock
submissions against exact mounted bytes, a different configured policy clock, and withdrawal
between the holder and final reads.

[Combined A check command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/anonymous-detail-access/run-a.sh) ·
[Native A result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/anonymous-detail-access/native-a.log) ·
[Physical A receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/anonymous-detail-access/remote-a.jsonl) ·
[Local lifetime probe](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/anonymous-detail-access/check-owner-clock.sh) ·
[A cleanup](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/anonymous-detail-access/cleanup.json)

### Anonymous Detail preparation uses one native holder clock

`2f37f4eb0ed4c` projects the database wall time from the existing mounted anonymous Global Detail
eligibility point. Access consumes that observation for the exact original's prepared holder check.
The request's ordinary anonymous Summary batch can consume the same calibration once while it is
live. Each preparation keeps its own real-time evidence deadline. The holder takes the configured
policy instant at final verification and still checks the current security revision. The batch takes
its decision instant on its own native transaction.

The clock lives with one original HTTP read. A changed eligibility capability or a different subject
invalidates a sample. The Link recovery path prepares the holder again and obtains a fresh sample.
An expired holder sample falls back to the ordinary database clock read. Account, metered, explicit
and generic gate preparation use their existing authority.

The local binding probe verified exact actor and pool ownership, invalidation during re-preparation,
one-time batch reuse and reset when a redirect changes the original binding.

A run `mxe1vlyi-a9d73d2c` passed the three selected native cases at `2f37f4eb0ed4c`, with
262 assertions. The mounted published Book, including its representative-edition case, preserved
response parity and the native withdrawal checks. The grouped Detail fixture used a configured
policy time distinct from PostgreSQL wall time. Both originals retained that policy instant on
their final holder formulas and used independent clocked eligibility reads. The published path
used one clocked eligibility statement and zero standalone Access preparation clock queries.
It recorded 23 SQL submissions, following 25 for the same published fixture in the previous
qualification. The wrapper exited 1 on the cycle in TypeScript's eligibility type inference.
`fa047634c7951` declares the capability type explicitly.

[Local clock probe](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/detail-preparation-clock/check-clock-binding.sh)
· [Scoped A run](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/detail-preparation-clock/native-a.log)
· [Scoped run cleanup](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/detail-preparation-clock/cleanup.json)

### Reusing evidence for the cold Subject publisher

The previous matched fixture took 304.8 seconds from writer registration until both publishers
covered the seed. The timed offer took 20 seconds. With stock Subject subscription and ACK protocol
zero, the seed observations show pass one, an unfenced pass two, and a fenced pass three. Discovery
served generation one before Subject finished. The newer runner observed the same Subject pass
sequence and completed both publications after 289.2 seconds. The latest observations report at least
93 raw Subjects, even though the fixture has
24 selected Books, because the raw count is capped at 93.

The existing held-subscription test establishes one physical pass for 33 Books. The current sparse
proof's raw-key budget is at most 92. A follow-up cold comparison needs the full mixed fixture's
writer identities along with the Books. Test the held protocol on the same seed and record which
bounded proof certifies every raw partition and physical candidate. For a dense cut, carry an
ordered, independently charged cursor under the current writer fence. Include interruption and
exact resume before using that proof to remove a whole-generation recheck on the ordinary path.
[Cold held-subscription control](../../../services/kernel/test/search/held-subscription-fixture-native.test.ts)
· [Sparse proof budget](../../../services/kernel/src/search/generation-publication.ts#L2256)

### Single-A mixed run after the combined Detail changes

Run `mxe21x8h-aaf2f0cb` pinned `fa047634c7951` and passed the scoped type repair before starting
the mixed workload in the same allocation. The earlier runner overlay, fixture, issuer and driver
hashes all match. This run used new accounts and Book IDs with the same fixture shape. One ordinary
CLI listener kept 32 normal permits, 32 waiting positions, 40 data connections and two funded
returns. PostgreSQL reported `fsync`, `synchronous_commit` and `full_page_writes` on. The seed became
visible in both corpora and the unloaded exact reference passed after one temporary readiness refusal.
The native harness passed 84 assertions.

| Operation | Offered/s | Previous correct within window/s | Current correct within window/s | Failed | Late correct | Unissued |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Exact Detail | 750 | 67.30 | 81.70 | 13,333 | 33 | 0 |
| Two exact Search pages and linked Detail | 150 | 0.10 | 0.10 | 2,979 | 19 | 0 |
| Unique durable Create | 100 | 1.15 | 1.25 | 1,973 | 2 | 0 |

All 20,000 planned arrivals were sent and settled. The on-time fractions are below 95 percent in
all three lanes, so none has a finite scheduled-arrival p95 or p99. Among successes, the HTTP p95s
were 589.7 ms for Detail, 2,499.0 ms for complete Search, and 1,847.3 ms for Create. The earlier values
were 759.1, 2,812.8 and 1,811.5 ms. Detail goodput rose 21.4 percent in the combined comparison.
The measurements describe the installed combination of the reference, Access formula and clock changes.

Search got 160 exact first pages and 119 exact continuations, up from 126 and 79. Normal entry
refused 2,708 Search first pages because the queue was full. At the observed first-page completion
count, even perfect downstream completion would cap timely Search at 8.00 journeys/s. Normal entry
also refused 98 of the 119 linked Details. Two complete journeys met the cutoff, as in the previous run.
Mean listener sessions idle in a PostgreSQL transaction fell from 17.78 to 16.87.

Both corpora held all 27 durable births and both publisher checkpoints covered them after
observation. Replay returned the original HTTP 201 bytes. Discovery had zero pending positions
before the offer, at client drain and after observation. Subject had zero, one, and zero at those
same cuts. Its oldest pending position at drain was 29.37 ms. The throughput gate remains open
because the three current rates fall below 750, 150 and 100.

[Matched run command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/detail-preparation-clock/run-mixed-a.sh) ·
[Verified input hashes](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/detail-preparation-clock/mixed-input-match.log) ·
[Native result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/detail-preparation-clock/mixed-native-a.log) ·
[Scored outcomes and publication queues](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/detail-preparation-clock/mixed-grade.json) ·
[Physical run cleanup](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/detail-preparation-clock/mixed-cleanup.json)

### Book Search admission decision

The latest 20-second A run offered 3,000 complete Search journeys. The shared normal entry queue
refused 2,708 first pages (90.3%). Only 160 first pages were exact, including drain, and none was
exact within 200 ms of its scheduled arrival. Of those 160 continuations, four were refused at
entry, 33 needed a restart, four were not ready, and 119 were exact. The ordinary linked Detail
route entered the shared queue again and refused 98 of those 119. Twenty-one journeys were exact
through drain, with two finishing in the window. Perfect continuation and Detail delivery
would still yield at most eight complete journeys per second at the observed first-page count.

The durable rank group pays for a shared engine rank. It still reserves a normal waiting position
for each follower. At the grant, the group stops enrolling, but followers keep their positions
until their own reads start or settle. One permit then runs each member's opening authorization,
page and current disclosure serially. In a previous mounted queued pair that shared a rank,
elapsed times were 514.24 and 636.26 ms. The latest mixed driver used one canonical Search
case. Its drain records 92 retained rank opens and 271 enrolled originals. Filling all 92 groups
to eight would cover only 736 originals, or 36.8/s at the same group count, even with perfect
delivery. [Scheduler and follower charge](../../../services/kernel/src/search/http/stock-book-rank-openings.ts) ·
[Previous mounted pair](#queued-first-pages-of-an-ordinary-book-rank) ·
[Latest scored stages and rank counts](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/detail-preparation-clock/mixed-grade.json)

Change the unit of native work. An eligible anonymous same-rank group should use one bounded
dispatch with common native reads for its opening and closing phases. Reuse the existing
set-oriented Book Source identity and population operations where they accept independent child
roles. Read shared current gate and owner evidence only after enrollment closes, then verify each
member's Access and exact Source bindings at its own output boundary. Persist each member's
cursor and settlement against its own identity and deadline. A member whose evidence diverges
can use the ordinary path in its remaining budget. Admit late or unrelated queries independently.
Keep separate bounds for waiting group dispatches and live member work and release a queue
position when its work begins. Count timeout, cancellation and fallback against those bounds.

Give an eligible already-started journey a bounded opportunity to finish its linked Detail
after first-page processing improves. A candidate credit must be short lived and single use,
bind to the exact selected Book and confirmed continuation, and apply only to scheduling the
ordinary authorized Detail read. Keep the total 32 permits and 40 pool sessions fixed for the
comparison. A wider queue or first-page priority alone can change who waits without reducing
the work held by an admitted request. The earlier queue rotation reduced mixed goodput. [Existing continuation credit](../../../services/kernel/src/search/http/stock-book-rank-openings.ts) ·
[Owner operations available for composition](../../../services/kernel/src/search/composed-book-reads.ts)

Use one warm mounted comparison with the existing serial implementation as control. Exercise
one, four and eight identical enrolled requests, an independent late request and distinct query,
and a withdrawal before FINAL. Check the complete pages and linked Details, both continuations
independently, and the current result after withdrawal. Record per-member normal queue time,
total queue-slot-ms, permit-ms per exact completion, native SQL exchanges and exact first-page
latency from arrival. Keep the candidate only if it reduces actual work per exact completion
and increases timely first-page delivery under the same bound. A larger acceptance run must then
show higher complete Search throughput without reducing Detail or durable Create, with the same
schedule and both publishers and durability enabled. Count failed work as part of permit demand.
Keep a distinct-query workload to measure the path when matching originals are scarce.
The total normal permit budget remains 32,000 permit-ms/s across all three routes. [Mixed permit budget](capacity.md#why-the-later-full-mixed-window-refused-work)

### Grouped Book first-page dispatch and retained opening

`8d50d60ede836` separates admitted stock Book group followers from the normal dispatch
queue. The shared queue still bounds jobs that need a grant. Each listener bounds attached
followers by its existing normal and shared queue limits, with at most eight originals in a
group. A live group reads the opening Search exposure once after closing enrollment. Each
request keeps its own opening Access, deadline and current disclosure. The local scheduler
and admission-yield suites passed 13 cases. The focused A run `mxe3ahvf-40363259` passed the
mounted admission refusal and live group scheduler cases. Its paired HTTP openings served the
expected pages. The full Book journey stopped later when a query returned an undefined
result after the second driver spy was restored. The next mounted case keeps one
driver observer through fixture shutdown. [First A run](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-group-entry/native-a.log) ·
[Verified cleanup](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-group-entry/cleanup.json)

`a42c672600397` shares a stable rank opening after the first eligible borrower confirms its
current FINAL. The memo belongs to the frozen HTTP roster and exact Definitions activation,
target, native observation, execution and request capture. It expires with the original rank.
Each peer still reads its own identity and content evidence and matches its own durable
roster entry and deadline at FINAL. A retained opening that no longer checks out follows the
existing independent fallback. The current rank protocol's source-bound term witnesses carry
the originating deadline, so borrowing their Map would discard part of the current content
check. The implementation keeps that work per request.

The earlier mixed drain's 92 retained opens enrolled 179 followers across 63 groups with
followers. With the same groups and unchanged cuts, one borrowed opening per group could
remove up to 116 of those 179 opening snapshots. The calculation excludes the opener's
ordinary PIT path. A group of two gets the shared gate and dispatch benefits and has no second
borrower to reuse a native rank opening. Achieved open and close counts, final journey
throughput and costs on the distinct-query workload still need evidence.

A run `mxe3klc3-833bca51` pins `a42c672600397fa081d8b838eb6d100a6d372417`. Its three-original
case passed with two opening-gate reads counting the unrelated blocker, one stock rank
opening and two independent borrower FINAL checks. All three originals received exact first
pages in 415.48, 520.67 and 595.75 ms from their HTTP starts in the saturated mounted
scenario. All three cursors worked after physical PIT release. The complete rebuild and
withdrawal checks and the independent keyword-alias FINAL case passed at runtime. The
combined command exited 1 on pre-existing types in the latter test file. The follow-up
corrects those fixture types. Local TypeScript reported no diagnostics in the affected
rank code and fixtures, with the overall project command still returning other diagnostics.
The matched mixed run reuses the previous input fingerprints
and pins the same application revision. [Combined A command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-group-stock-opening/run-a.sh) ·
[Native runtime and compiler results](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-group-stock-opening/native-a.log) ·
[Fixture compiler follow-up](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-group-stock-opening/fixture-type-followup.log) ·
[Mixed A command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-group-stock-mix/run-a.sh) ·
[Matching mixed inputs](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-group-stock-mix/mixed-input-match.log)

#### Matched mixed result and follower budget decision

A run `mxe3sq4b-12b6b60a` measured `a42c672600397` against the retained
`fa047634c7951` result. Both used the same issuer/input fingerprints and 24-Book fixture
shape with fresh identities, 20 seconds of fixed arrivals, one listener, 32 normal permits
and 40 data sessions. Both publishers ran with PostgreSQL durability enabled. The candidate
passed the exact reference and 70 native assertions. All 20,000 scheduled requests were
issued and settled.

| Operation | Offered/s | Control correct/s | Candidate correct/s | Candidate failed | Late correct | Unissued |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Exact Detail | 750 | 81.70 | 55.85 | 13,838 | 45 | 0 |
| Complete exact Search journey | 150 | 0.10 | 0 | 2,979 | 21 | 0 |
| Durable Create | 100 | 1.25 | 0.90 | 1,980 | 2 | 0 |

No route had a finite p95 from planned arrivals. Successful-only p95 for Detail, Search
and Create was 949.95, 2,565 and 1,598.7 ms. The 20 durable Books reached both physical indexes,
and replay returned the same HTTP 201 bytes. Both publisher queues had zero pending positions
before offer, at client drain and after observation. With both queues empty, oldest pending
age was unavailable.

First-page queue-full refusals fell from 2,708 to 2,524. First-page deadline failures rose
from 87 to 202. Exact first pages and continuations fell from 160 and 119 to 131 and 86.
None of the 3,000 first pages met the 200 ms budget in either run. Both runs completed
21 exact journeys through drain, with all 21 late in the candidate. The candidate retained
122 groups enrolling 408 originals. Thirty-five groups enrolled eight originals, compared
with zero in the control. These drain counts show the changed enrollment shape. They do
not attribute the full throughput loss to a single code change.

Restore the normal waiting charge for each follower. The native regression demonstrated
one fewer retained opening for the three-original case, while admitting substantially larger
groups did not improve overall completion. Keep the shared gate and retained opening under
the preceding admission bound. The restored scheduler passed all 13 local admission-yield
and stock grouping cases. The restored combination has no new mixed score. Future group
admission changes should first price the independent FINAL and presentation work for four
and eight originals, then verify a timely journey gain without displacing Detail and
durable Create. [Actual mixed grade](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-group-stock-mix/mixed-grade.json) ·
[Native mixed log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-group-stock-mix/mixed-native-a.log) ·
[Verified cleanup](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-group-stock-mix/mixed-cleanup.json)

#### Retained Book FINAL proof and the next capacity gate

`a99bcbd577599` reads exact stock rank custody, direct keyword identity evidence and
Source parent coverage in one statement on the existing read-only repeatable-read snapshot.
The stock proof still requires one matching execution and current cut. The member, deadline,
expiry, erasure and writer revision constraints remain part of that proof. Semantic decodes
the same ownership and visibility evidence and recomputes the existing singleton keyword
basis. A redirect, changed basis or unavailable proof requires a restart. Each page continues
through its own current Access, Source anchors and card disclosure. Prepared and fresh signed
rank paths retain their existing FINAL.

A run `mxe4enc2-adc066fb` passed scoped compilation, lint, formatting and all four
selected runtime cases on that revision. The mounted HTTP test observed exactly one
combined proof for each of the two stock borrowers. Both continuations, linked Detail,
Discovery replacement and withdrawal remained exact. The focused negative cases
withheld disclosure on a changed keyword identity and on an unavailable stock rank.
This establishes three proof submissions reduced to one on the affected path.

The latest mixed command spent 496.959 seconds in the admitted command and only 20 seconds
offering arrivals. Publication and reference setup consumed 356.230 seconds from arm start
through the starting line. Use the mounted retained and withdrawal cases for query shape
and correctness changes, then combine materially different serving changes before scoring
another full mixed window. Keep the same 24-Book scheduled comparison and separate
distinct-query evidence. Use admission time, held permit time and PostgreSQL exchanges per
exact completion to select the next bottleneck. Shared readiness can justify more arrivals
only once the full journey releases usable capacity without reducing Detail and durable
Create. Continue pricing the independent presentation work on the ordinary current Book
path so that gains also apply when arrivals cannot share a rank.

[Focused native command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-stock-final/run-a.sh) ·
[Focused native log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-stock-final/native-a.log) ·
[Verified cleanup](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-stock-final/cleanup.json)

#### Current Book card inputs and anonymous Access

`ba084c4dd5405` composes the active visible Book membership read and Access's database
deadline observation for the exact requested IDs. A complete membership result supplies
the visibility floor to the existing anonymous policy. Incomplete membership still leaves
the prepared card path. At FINAL, coverless prepared cards take a fresh native observation
with current Summary inputs, covering originals, selected editions and the lookahead. The
observer is tied to one exact set of up to 200 routed IDs and one live use. Media and Source
Fence dependencies, larger sets, custom Access and publication writes continue through the
ordinary decisions. List eligibility, stale covers, Source Fences and ranked disclosure
retain their own checks.

The A candidate combines the mounted Book journey, the native publication parity case and
the 24-Book scheduled mix in one allocation. The card test compares a native and ordinary
decision on the same warmed data, including a three-ID lookahead. The mix reuses the earlier
8 input fingerprints, one listener, 32 normal permits, 40 data sessions and two ordinary
publishers with PostgreSQL durability. [Combined A command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-card-native-access/run-a.sh) ·
[Matching inputs](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-card-native-access/mixed-input-match.log) ·
[A log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-card-native-access/mixed-native-a.log)

#### Combined A result after restoring the admission bound

Run `mxe4v2mv-f5f82b1f` pinned `ba084c4dd5405819dae80a64a482655d3750e181`. The native Book
card case verified one extra anonymous Access formula on the ordinary path with identical
inputs. The composed three-ID opening used no separate formula and rejected the wrong
kind. The lookahead case still restarted on a different type. The mounted exact Search
journey and mixed runtime cases passed as well. The overall command exited 1 on declaration,
inferred callback types and formatting in the private archived mixed harness. No compiler
diagnostics were attributed to the changed product files. The harness preserved the
mixed result and its original run identity.

| Operation | Offered/s | Earlier normal bound | Widened followers | Current normal bound | Current failed | Late correct | Unissued |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Exact Detail | 750 | 81.70 | 55.85 | 72.50 | 13,519 | 31 | 0 |
| Complete exact Search journey | 150 | 0.10 | 0 | 0.05 | 2,977 | 22 | 0 |
| Durable Create | 100 | 1.25 | 0.90 | 1.15 | 1,973 | 4 | 0 |

All 20,000 original arrivals were issued. The rate columns count correct completions per
second inside their 20-second windows. Different fixture identities and intervening code
make this a workload comparison. The current run recovered 16.65 Detail/s of the
25.85 Detail/s decrease in the widened run. The three
workloads have no finite p95 at planned arrival. Successful-request p95s on the current
run were 642.0, 2,761.1 and 1,901.3 ms for Detail, Search and Create.

Search returned 156 exact first pages, 107 continuations and 23 linked Details through
drain. First-page queue-full refusals were 2,691 out of 3,000. Linked Detail was refused
at normal entry 84 times. None of the first pages met 200 ms. At the measured first-page
count, perfect downstream delivery would still yield at most 7.8 complete journeys/s.
The composed proofs establish less native work on their own path. The mixed result leaves
the same first-page capacity limitation and the 750/150/100 acceptance open. Prioritize
more productive first-page permit time for both repeated and distinct queries before
allocating an additional queue class.

All 27 committed Creates appeared in both physical indexes and the exact HTTP 201 reply
replayed. Discovery and Subject each held zero pending positions before the offer, at
client drain, and after observation. The queues had no pending item to age at those cuts.
The successor private runner gates the scheduled offer on one scoped product check in
the same A allocation. It then uses the existing tests-only mode for the archived harness,
preserving its runtime inputs and grade. It passes Bash syntax validation and has no native
receipt yet. Reuse this run's runtime and grade evidence.
[Mixed grade and publisher queues](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-card-native-access/mixed-grade.json) ·
[Physical cleanup](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-card-native-access/mixed-cleanup.json) ·
[Successor private command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-card-native-access/run-qualified-a.sh)

### Historical Detail and mixed baselines

The November 30 standalone candidate `ee93e0da191` averaged 741.85 exact Details/s at 750
offered/s across two local four-process windows. The same candidate delivered 794.4 exact
Details/s at 800 offered/s in a separate window with 170.9 ms scheduled-arrival p95. The
standalone fixture had 72 recurring works and made no competing Search or Create requests.
[Standalone raw-ledger comparison](public-detail-batching.md#complete-public-detail-under-sustained-arrivals)

The earlier four-listener A runs scored 85.15 timely Search replies/s at 150 offered/s and
79.65 timely durable Create replies/s at 100 offered/s in separate route-only windows. Search
used the archived grader. The Create run left 851 of 1,648 births unsettled in the active
Discovery generation at its observation and the visibility probe timed out. These are useful
historical route results with their own publication and scoring boundaries. [Standalone Search](single-a-executable-model.md#which-changes-could-close-the-mixed-throughput-gap) ·
[Standalone Create](transactions-and-web.md#book-create-with-and-without-the-ordinary-worker-on-a)

The earlier one-listener A arm on `c2ae14ae709e3` used the 750/150/100 scheduled mix and
scored 109.65 exact Detail, zero timely Search journeys and 1.30 durable Create/s. The latest
mixed Detail score of 81.70/s is 25.5% below that measured baseline, although it recovered from
67.30/s in the immediately preceding run. Timely Search moved from zero to 0.10/s and Create
fell from 1.30 to 1.25/s relative to the older A result. Every standalone Detail in the earlier
listener run read the same Book. The latest fixture validates 24 different Books. The first
24-Book stock run scored 70.10 Detail, zero timely Search and 0.85 durable Create/s. The
latest 81.70 Detail/s is 16.5% higher than that closer workload-shape baseline. Revisions and
fixture identities still differ, so neither comparison isolates changes in the code.
[Earlier one-listener A arm](#completed-comparison-on-a) ·
[Change to the Detail roster](#book-detail-access-preparation-and-mixed-detail-roster) ·
[First 24-Book mixed run](#stock-single-a-mix-with-24-standalone-detail-originals)

The older published-reader 81.95/s
figure at 1,000 offered/s is the aggregate of 77.80 Detail, 3.10 Search and 1.05 Create/s under
its own checks. [Published reader and its route scores](capacity.md#final-published-reader-on-registered-a)

### Stable Book closing setup check

A run `mxe2qo3p-87151122` pinned `e2ef52c207365`. The mounted exact Book pages and current
Detail across rebuild and withdrawal passed, including the assertion that the warm closing
transaction combined its two setup commands. The exact linked-transaction population test also
passed at runtime. The combined check exited 1 on fixture typing. The follow-up adjusts the
mock query and discriminated START/FINAL test inputs. The native receipt measures correctness
and a removed database exchange. Mixed Search capacity for this change is open.

```sh
bash .temp/neon-performance-audit/book-final-plan-setup/run-a.sh e2ef52c20736563608d0e55e77c86807de519822
cd services/kernel
../../node_modules/.bin/tsc -p tsconfig.json --noEmit --pretty false
```

The local compiler reported no errors in the two repaired test files. Its full-project result
still reported missing generated SQL types and other project diagnostics. The native runtime
receipts remain pinned to the original revision, with no repeated mixed run.
[Run command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-final-plan-setup/run-a.sh) ·
[Native receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-final-plan-setup/native-a.log#L1498) ·
[Local compiler output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-final-plan-setup/local-typecheck-followup.log) ·
[Verified remote cleanup](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-final-plan-setup/cleanup.json)

### Linked Book Detail admission and first-page ranking

`030454f0f33eb` gives a confirmed anonymous Book continuation one short-lived admission
credit for an ordinary Detail of a Book on that page. The listener tracks the exact returned
IDs. A matching request can use the existing continuation allowance once while the credit is
live. Ordinary Detail admission and all current authority, Source and disclosure checks still
apply. The mounted test fills the normal queue, rejects an uncredited Detail and a wrong Book,
admits the matching Detail while displacing one ordinary waiter, rejects a replay under the
same pressure, and verifies the exact linked Book after the active holder completes.

A run `mxe5o5p2-56585a87` pinned `030454f0f33eb14452c86990b1a09331cd7c5fe4` and exited 0.
The mounted case passed 359 assertions with the durable check overlay and both publication
owners active. It exercised exact pages, the saturated linked Detail, publication, rebuild,
current withdrawal and durable replay. Scoped compilation, lint and formatting passed.
The checker still printed existing project diagnostics outside the four scoped files.

```sh
bash .temp/neon-performance-audit/book-linked-detail-admission/run-a.sh 030454f0f33eb14452c86990b1a09331cd7c5fe4
node --input-type=module --check < scripts/performance/mixed-api.js
```

[A command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-linked-detail-admission/run-a.sh) ·
[Mounted A result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-linked-detail-admission/native-a.log#L1473) ·
[Remote cleanup](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-linked-detail-admission/cleanup.json)

The load driver forwards the credit only on the linked request. Its digest changes from the
prior A input manifest. Preserve and verify the other seven matched inputs for the next
mixed comparison. The web application has no credit forwarding in this revision. The
mounted receipt qualifies the scheduling behavior. The mixed capacity measurement is open.

At this checkpoint late first pages still opened a current stock rank. The same Book copy cut can survive a
refresh of another document that changes BM25 scores. The stock PIT path does not attest the
scoring reader at the initial search. The signed reader stamp is usable on the guarded rank
path, and the signed candidate dispatched no guarded ranks in the preceding matched window.
Reopen late reuse once the stock scorer can return an authenticated reader identity that a
fresh request can observe after its own admission. Exact Source, Access and withdrawal checks
would still run per original. [Rank freshness counterexample](serving-design-derivation.md#can-a-book-first-page-use-a-live-reader) ·
[Signed path comparison](#paired-signed-and-stock-serving-on-a) · [Current reader proof](#current-reader-proof-for-a-detached-book-rank)

The latest mixed result still bounds downstream-only gains to 156 first pages in 20 seconds.
The first-page priority remains reducing dependent native exchanges and measured permit time.
A funded engine wait with two returns would release at most two of 32 shared permits at once.
It would also need to close a successfully opened PIT after lost admission reentry. Measure the
opening transaction and exact first-window dispatch before committing a larger scheduling change.

### First-window PLAN and START transaction probe

The clean named Book opener knows the page ID, retained reference, input budget and START
arguments before submitting PLAN. PLAN returns the supplied ID. START must see the inserted
`planned` page and still read current coverage. A sibling data-modifying CTE cannot start
that page: the UPDATE reads the earlier snapshot. A local PostgreSQL 18.6 probe ran two
sequential commands in a volatile PL/pgSQL routine inside READ COMMITTED. START saw PLAN,
an outer rollback removed the page, and an intervening withdrawal committed by a second
backend caused START to reject and roll back the planned row. [Probe](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-plan-start-probe/probe.sql) ·
[Command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-plan-start-probe/run.py) ·
[Result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-plan-start-probe/results.log)

Use the existing PIT-retention transaction for the composed first window. Require the exact
PLAN result before START and keep both logical charges. RESERVE still consumes START's proof
and its dynamic cost. Dispatch still waits for confirmed commit. Named attachment and its
rank claim keep the application verification and construction of durable claim bytes between
them. The probe qualifies transaction semantics. Product integration must verify the retained
plan and START results, withdrawal, commit loss cleanup and a reduction in SQL submissions and
permit time for both matched and distinct fresh queries. Use the mounted SQL observation for
those checks, then combine materially different serving fixes in the next full mixed run.

`486ea2bbfa7ee` moves the named START statement into the native `semantic` routine used by
both a fresh named opening and an already-planned named page. A fresh opening supplies the
reference, ceiling and reserved PLAN work. The routine checks the first page's loaded custody,
inserts and confirms its planned locator, then reads current coverage and opens it in the
second statement. The separate RESERVE, confirmed commit and engine dispatch retain their
order. The first A command stopped in preflight because its migration lacked the dbmate
header. `d9db3a2daeb93` adds the migration markers and passes the repository validator.
[Rejected preflight](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-native-plan-start/migration-preflight/native-a.log#L38)

A run `mxe6dzg7-26ecceeb` pinned `d9db3a2daeb93537a2c7c56c554e581e530f3db8`. The mounted
exact journey passed 360 assertions with PostgreSQL durability and both publication workers.
The SQL observer recorded one combined submission on the initial opener and no standalone
PLAN insert on that request. It also observed the two combined submissions on the blocker and
queued rank opener, and one on the distinct authored filter. Injecting a lost first-window
COMMIT response produced HTTP 503 before rank query and the committed PIT was retired.
The separate adopted-custody case passed. The physical run exited 1 on the PLAN tuple's
readonly type and on missing static narrowing of the test's native statement counters.
`b23c27c422fba` and `cdc917eafbcc3` address those diagnostics. The full mounted runtime
receipt remains pinned to `d9db3a2daeb93`.

```sh
bash .temp/neon-performance-audit/book-native-plan-start/run-a.sh d9db3a2daeb93537a2c7c56c554e581e530f3db8
```

[Mounted and adopted-custody results](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-native-plan-start/native-a.log#L1476) ·
[Cleanup](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-native-plan-start/cleanup.json)

Follow-up A run `mxe6tdhb-b150283e` pinned `cdc917eafbcc3fe6123f2e20d9b29255e864be88`.
It reused the SQL analysis for all 2,522 files, reported no diagnostics in the three scoped
production files, and passed the two selected native opening and withdrawal cases. The
overall command exited 1 on four other fixture diagnostics. `fc4b19dba4796` corrects
the fixture's compile-time operands. The local compiler reports no diagnostics in that
fixture after the correction and still reports unrelated project errors, including missing
generated SQL types. This run reuses the earlier mounted HTTP receipt.

```sh
bash .temp/neon-performance-audit/book-native-plan-quality/run-a.sh cdc917eafbcc3fe6123f2e20d9b29255e864be88
```

[Follow-up result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-native-plan-quality/native-a.log#L1255) ·
[Local fixture compilation log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-native-plan-quality/local-fixture-typecheck.log) ·
[Follow-up cleanup](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-native-plan-quality/cleanup.json)

The prepared mixed command verifies seven unchanged workload inputs and records the revised
driver's header forwarding as the eighth input. The native results demonstrate one fewer
client submission on the clean named opener. Across 11 same-shape successful first pages in
each mounted receipt, the median capture-to-query interval was 44.05 ms before the change
and 36.00 ms after it. The isolated fixtures have different identities and were run separately.
Use this as a timing diagnostic. Permit time and mixed capacity remain open.
[Mounted diagnostic calculation](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-native-plan-start/compare-mounted.py) ·
[Mounted diagnostic results](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-native-plan-start/mounted-diagnostics.jsonl) ·
[Prepared command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-native-plan-start-mix/run-a.sh) ·
[Verified input fingerprints](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-native-plan-start-mix/mixed-input-match.log)

### Bound on sharing first-page native phases

The next candidate serves different captures against the same current Book allocation and
Definitions release. A fixed group of already charged originals can share a checkout,
setup and common owner observations. The existing page control submits slot-keyed work for
different observations and associates each result with its original page ID. Reuse that
boundary in the native first-page phases. The existing composed catalogue coordinator
changes the named-page transaction path and reacquires admission between phases.
[Page-control batching](../../../services/kernel/src/search/book-page-controls.ts) ·
[Population binding](../../../services/kernel/src/semantic/public-filter-coverage-population.ts)

Distinct captures retain their fresh stock DFS ranks, PITs, durable dispatch budgets and
executions, current authority and withdrawal checks, cursors and cleanup. Verify a fresh
withdrawal before FINAL and separate continuations. Trace one, four and eight enrolled
originals for repeated captures and distinct captures with disjoint results. Use a single
warm fixture with both publishers enabled. Price each possible common phase once while
keeping the per-original measured work. Drop the proposed batching if this optimistic
bound saves less than 25% of aggregate permit time per exact first page. Test any qualifying
candidate's actual reduction before scoring another full mixed offer.

### Sparse keyword candidates on the ordinary Book path

Run `mxe7arpg-87ab68a5` used `09d825ea4d4a9` with eight pairs of published Books. All pairs
shared title terms, each pair had its own keyword, and both physical indexes contained the
entire roster. Three pairs passed the warm first and second hit checks and returned exactly
their two expected IDs at limit 10. Their second limit-1 pages kept a raw continuation.
The fourth pair never served an exact first page in the warm observation. Its 74 requests
each ran three native query windows and returned HTTP 503 `index_not_ready`. The probe
offered no timed cohorts. The preparatory run `mxe73fyk-1bf8da0e` stopped on an assumption
that its second small page had to be terminal. The public cursor represents a traversal
step while the native candidate window remains open. [Preparatory receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-first-phase-cohorts/warm-continuation-check/native-a.log#L124) ·
[Sparse baseline](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-first-phase-cohorts/baseline-failures.json) ·
[Pagination contract](public-pagination.md#what-a-number-means)

The stock positive keyword query admits both an exact indexed statement and overflow
candidates. Overflow preserves incomplete statement projections and changes to target
identity membership. A Book whose complete raw keyword set lacks the requested singleton
has no possible match under that identity basis. `64d028fd6c2d5` applies the existing
guarded-rank predicate to eligible stock PIT windows after the bounded singleton proof.
The raw window records the original basis. Restored pages use that basis for replay or
refill, and the current disclosure transaction checks it before finishing the page.
Grouped borrowers and detached stock continuations compare it with the basis from their
own current opening. Book copy, Source, Access and withdrawal checks still run. The
independent keyword check uses the exact Book capture and the original scorer; the
broader query still supplies the rank-delta proof.

Run `mxe7p9cq-50e8e678` pins `64d028fd6c2d50ec9a00abb70cd7d89d4de0b6e9`. The sparse
fixture returned the expected first and second Book for all eight pairs. Each second
page was terminal, and the independent limit-10 check contained exactly the same pair.
All 52 timed first pages were exact during two trials per capture shape and width. The
cohort uses one normal permit to expose its work, a queue of 16, and both publishers
with durable PostgreSQL settings. The timing excludes the permit used by its blocker.
The same allocation passed the full mounted HTTP case with 363 assertions, including
a changed singleton basis at FINAL, the linked Detail, rebuild, current withdrawal and
durable replay. The native cases passed. The outer checker exited 1 on the private
instrumented test's typing and lint. The corrected overlay passes local lint.

| Captures | Width | Held ms per exact first page | SQL submissions per cohort | Maximum saving from sharing setup and opening gates |
| --- | ---: | ---: | ---: | ---: |
| Identical | 1 | 152.25 | 72 | 2.84% |
| Identical | 4 | 82.09 | 233 | 2.87% |
| Identical | 8 | 77.19 | 441 | 3.17% |
| Distinct | 1 | 145.11 | 72 | 2.20% |
| Distinct | 4 | 132.54 | 279 | 4.92% |
| Distinct | 8 | 128.03 | 555 | 4.14% |

Each identical cohort ran one PIT open and one DFS search. Each distinct original
ran one PIT open and one DFS search. The distinct groups of eight spent a median
57.48% of held time on SQL outside engine waits. Saving every duplicate SQL label
would yield an optimistic ceiling of 52.27%. That estimate groups unlike unnamed
statements and includes individually required writes. Sharing setup and the opening
gate alone does not warrant a scheduling change under this probe's selection rule.
In the second distinct group of eight, 219 unnamed exchanges took 257.15 ms of
foreground query time. Across both groups of eight, the interval between the candidate
content query and its commit contained 96 unnamed exchanges, taking 114.6 ms summed.
Identify the separately owned keyword, content and fence reads within those intervals.
Share or compose them on their existing snapshots where their operands and required
decisions allow it. The measured cohorts do not supply the 750/150/100 scheduled grade.

[Probe input and command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-stock-keyword-pruned/run-a-original.sh) ·
[Probe overlay used in the receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-stock-keyword-pruned/overlay-run.py) ·
[Raw A receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-stock-keyword-pruned/native-a.log) ·
[Permit and SQL grade](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-stock-keyword-pruned/grade.json) ·
[Unnamed SQL intervals by neighboring named statements](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-stock-keyword-pruned/unnamed-sql-neighbor-groups.json) ·
[Verified cleanup](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-stock-keyword-pruned/cleanup.json) ·
[Candidate content owner](../../../services/kernel/src/semantic/search-candidate-page.ts)

### Single-A mix with stock keyword pruning and linked Detail admission

Run `mxe829qi-6c69ceef` pinned `64d028fd6c2d50ec9a00abb70cd7d89d4de0b6e9` with the
named first-window submission, singleton keyword pruning and linked Detail credit.
It used one listener, 32 normal permits and 40 data connections. PostgreSQL fsync,
synchronous commit and full-page writes stayed on, and both publishers ran. The 24-Book,
20-second offer issued and settled all 20,000 scheduled originals. Seven of eight harness
fingerprints matched `mxe4v2mv-f5f82b1f`. The load driver now forwards the linked credit.
The two runs generated distinct fixture identities.

| Original | Offered/s | Earlier timely correct/s | Current timely correct/s | Current failed | Late correct | Unissued | Successful HTTP p95, ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Exact Detail | 750 | 72.50 | 64.70 | 13,681 | 25 | 0 | 737.0 |
| Complete exact Book Search | 150 | 0.05 | 2.85 | 2,922 | 21 | 0 | 3,016.5 |
| Durable Create | 100 | 1.15 | 0.90 | 1,979 | 3 | 0 | 1,985.0 |

All three operations fell below the count required to score p95 or p99 from planned
arrival. The run returned 114 exact first pages, 79 exact continuations and 78 exact
linked Details through drain. The earlier run returned 156, 107 and 23. The linked
Detail stage improved from 23 of 107 to 78 of 79. Its entry refusals dropped from 84 to
one. The first-page normal entry queue refused 2,721 of 3,000, up from 2,691.
At this first-page count, perfect downstream delivery would still give at most 5.7
complete journeys/s over the offer duration. The combined result confirms the linked
change under pressure and leaves first-page capacity and both competing route floors open.

Both publication queues were empty before the offer, at client drain and after observation.
Each queue had zero pending positions and no oldest pending age at each cut. All 21
acknowledged Creates appeared in both physical indexes, and original HTTP 201 bytes
replayed exactly. Stock retained ranks held 11 physical PITs at client drain. This
receipt has no later application PIT inventory. The isolated A resources were cleaned up.

The measured combined rate fell from 73.70 to 68.45 correct/s. Isolating the cause of
each change would require paired controls at the same fixture cut. Detail committed 336
holder groups with a mean group interval of 177.3 ms. The earlier 323 groups averaged
150.8 ms. The current pool averaged 16.93 HTTP sessions idle in transaction and 3.36
active. Target the dependent Source and Detail statements and their checkout intervals.

```sh
bash .temp/neon-performance-audit/book-native-plan-start-mix/run-a.sh 64d028fd6c2d50ec9a00abb70cd7d89d4de0b6e9
```

[Passing A receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-native-plan-start-mix/mixed-native-a.log#L157) ·
[Mixed grade and publication cuts](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-native-plan-start-mix/mixed-grade.json) ·
[Primary holder timing](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-native-plan-start-mix/mixed-primary-grade.json) ·
[Matched inputs](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-native-plan-start-mix/mixed-input-match.log) ·
[Verified A cleanup](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-native-plan-start-mix/mixed-cleanup.json)

### Book keyword Source opening packet

The first-page trace attributed 96 unnamed exchanges to the interval after candidate
content and before commit across 16 distinct originals. Their summed time was 114.58 ms,
or 7.16 ms per original. This interval accounts for about 5.6% of the measured normal
permit time. Sharing the whole interval would still leave the bulk of the first-page cost.

`9782e67c90676` reuses the active Book home observations from the identity and Access
statement on the same repeatable-read client. The native keyword opening packet submits
the cursor and last-key reads, their bounded selected-statement seeks, and the requested
tag's owner and header together. A certified absence can use the packet's direct
singleton observation. When that direct proof is unavailable, the existing identity
reader still owns the decision. Homes retain their existing per-probe limits, and the
combined path uses at most 4,096 admitted selection rows. The original fallback still
handles larger requests and unsupported owners. Disclosure still checks imported fences,
visibility, retractions, retained probe progress, identity changes and the current FINAL.
[Source keyword packet](../../../services/kernel/src/semantic/search-relations.ts) ·
[Opening Source identity and content](../../../services/kernel/src/semantic/search-candidate-page.ts)

A run `mxe8piy7-cf6afaed` reached the packet submission assertions and exact opening
matches. Its unchanged singleton failed the closing comparison, and the mounted
HTTP case failed to recover the complete page after withdrawal. The embedded
JSONB object reordered keys before the identity scope was fingerprinted.
`6c4a368fda1cd` preserves the native identity scope's JSON field order when
embedding it in the packet. The current owner and disclosure checks still use
their original closing transactions.
[Initial native receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-keyword-opening-packet/native-a.log#L1985) ·
[Verified cleanup](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-keyword-opening-packet/cleanup.json)

The combined A recheck `mxe90sx7-a5f13323` pinned
`6c4a368fda1cd05752d08084c84ab38c87184a21` and exited 0. The mounted Book journey
passed 366 assertions covering exact pages, linked Detail, rebuild with the
separate Subject alias published, current withdrawal and durable Create
replay. After the injected withdrawal, the exact current page returned on
attempt four through normal publication. The Source projection case passed
180 assertions. Its mixed opening used one packet and zero standalone
cursor, selected-statement or target-header submissions. The scalar cutoff
used zero packets. Closing still checked unchanged and changed evidence.
The isolated checker used durable PostgreSQL settings and needed no load
reruns. Scoped quality passed. The full compiler printed diagnostics outside
the four scoped files. The run was a correctness and SQL-count check.

```sh
bash .temp/neon-performance-audit/book-keyword-opening-packet/retry/run-a.sh 6c4a368fda1cd05752d08084c84ab38c87184a21
```

[A receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-keyword-opening-packet/retry/native-a.log#L1437) ·
[Verified A cleanup](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-keyword-opening-packet/retry/cleanup.json)

The next capacity checkpoint is held work for one exact ordinary first page,
its continuation and linked Detail, against the same competing transaction
load. At the earlier distinct cohort's 128.03 ms per first page, 150 first
pages/s alone would require 19.2 of the configured 32 normal permits if that
per-page cost carried over. Continuations and linked Details add demand before
the other 850 arrivals/s are served. Use permit and checkout time for the
decision, with exact disclosure and both publication workers active. Compose
dependent Source and visibility reads within each already authorized snapshot,
starting with the selected candidate's proposing-or-recording provenance and
current source fence. Preserve each final check across independently changing
owner data. A reduction confined to the keyword opening packet cannot
establish that the mixed capacity gap closed.

### Candidate provenance and stock rank finalization

The retained trace has 16 exact first pages in the two distinct width-eight
cohorts. Reading the transaction intervals from BEGIN through COMMIT gives
the following means. SQL time sums the measured submissions in each interval.

| Transaction | SQL submissions | Elapsed ms | SQL ms |
| --- | ---: | ---: | ---: |
| Closing rank, Source and card | 22 | 35.97 | 29.39 |
| Opening identity and Source | 12 | 14.25 | 11.74 |
| PIT retention, PLAN/START and reservation | 5 | 13.56 | 11.65 |
| Named attachment and PIT claim | 4 | 7.98 | 6.87 |

The independent review priced ATTACH, claim, retain, PLAN/START and RESERVE at
about 16 ms per first page. The ordinary route still needs a committed claim
before native PIT creation, physical identity checks before retention, and an
admitted reservation and fresh publication check before scoring. PIT creation
and scoring account for only 14.29 ms per exact first page even if both could
yield their entire interval. The terminal lane requires a proven exhausted
window and cannot serve the scheduled two-page journey. The closing
transaction is the larger opening for further work. Compose pure current
Source, Summary and permission evidence within that transaction where each
owner can bind its exact inputs. Keep the rank seal, independent disclosure
checks and error unwinding.
[Recorded transaction spans](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-stock-keyword-pruned/native-a.log) ·
[Transaction attribution command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-content-rank-close/grade-transactions.py) ·
[Page closure](../../../services/kernel/src/search/public-filter-consumer.ts) ·
[Mounted candidate closure](../../../services/kernel/src/search/discovery-current.ts)

`b3c7fba040524` shares the same proposing-or-recording Source lookup between
native leaf reads and the bounded candidate content packet. The packet
obtains provenance for at most 256 selected rows. Overflows still stop the
current predicate and larger batches retain the separate authority read.
Fence routes and takedowns are still checked on the same Source snapshot.
The stock cursor path writes its existing durable rank close receipt and
deletes the exact request reference in one statement. The observation and
token must match before the rank can be marked. A failed close rolls back,
and waiter notification still follows the confirmed commit.
[Provenance authority](https://github.com/rezics/rezics-next/blob/fc6566211716783e69129908805c1fd44daef02b/services/kernel/db/semantic/migrations/20261208052700_selected_candidate_provenance.sql) ·
[Candidate content](../../../services/kernel/src/semantic/search-candidate-content.sql) ·
[Stock cursor custody](../../../services/kernel/src/search/stock-book-rank-window.ts)

```sh
bash .temp/neon-performance-audit/book-content-rank-close/run-a.sh b3c7fba040524b21a729cbbfaa698ec398e23e5a
```

The initial A run `mxe9inqm-39a68a5f` reached native tests and exited 1.
Migration and SQL analysis completed. The recovered connection returned
the final compiler output within a bounded tail, which omitted the native
test verdicts. The existing retained-PIT fixture had a local type error and
failed formatting. `e54c11bb57375` supplies its missing mock method and
formats that fixture. The follow-up runner returns the complete check
output as an artifact to preserve file verdicts across transport recovery.
[Initial check output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-content-rank-close/native-a.log#L37) ·
[Verified cleanup](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-content-rank-close/cleanup.json)

```sh
bash .temp/neon-performance-audit/book-content-rank-close/retry/run-a.sh e54c11bb57375439bf75fca243e3c8235930cb35
```

The combined recheck `mxea2ov6-7d4ae271` passed the mounted Book journey
with 364 assertions and the PIT reference transaction check with 20
assertions. The mounted group issued one combined stock rank retention and
reference release. Exact continuation, linked Detail, indexed withdrawal
recovery and durable replay passed. The separate imported-Source leaf
case stopped at authenticated read-time admission. The follow-up
`mxead6lg-62824451` supplied native time and received `not_ready` before
the old witness assertions. The native candidate packet already returned
the compact language with one submission and zero standalone provenance
reads before that refusal. The existing witness case retains its
assertions and remains unqualified.

`9409a3991eba0` isolates the changed candidate reader from the separate
authenticated leaf test and compares it with the ordinary Source on the
same compact fact and imported replacement through current takedown.
Only the fixture and test selection differ from the mounted recheck.
The two passing mounted receipts remain valid for the product code.
[Combined check output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-content-rank-close/retry/check-output.txt#L1412) ·
[Combined check cleanup](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-content-rank-close/retry/cleanup.json) ·
[Authenticated leaf result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-content-rank-close/source-recheck/native-a.log#L1228) ·
[Leaf check cleanup](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-content-rank-close/source-recheck/cleanup.json)

```sh
bash .temp/neon-performance-audit/book-content-rank-close/candidate-recheck/run-a.sh 9409a3991eba0db08a56d2924839f0cc27d47714
```

A run `mxeai3s0-4309f711` passed the candidate check with 22 assertions.
The ordinary and composed Source returned the same editorial compact fact,
the same adopted imported fact and the same empty language selection after
the durable takedown. Each composed read submitted one content packet
and zero standalone provenance queries. The outer check rejected two
fixture type annotations for Bun's equality assertions. `1cf9fd8d4aa6e`
changes the expected array type only. The original native pass remains
the runtime evidence. The cold schema analysis took 354.72 s once. The
rechecks reused the analyses. The mounted HTTP and reference cases were
not repeated after their passing receipts. No new scheduled mixed result
was obtained.
[Candidate runtime and compiler receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-content-rank-close/candidate-recheck/check-output.txt#L1203) ·
[Candidate check cleanup](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-content-rank-close/candidate-recheck/cleanup.json)

### Current keyword and List observations at FINAL

`79889ea72a379` attaches the current keyword headers, selected-statement
seeks and absence cursors to one bounded statement on the existing FINAL
client. The statement checks the opening home epochs before its seeks.
It retains the original per-home limit and caps the combined selection at
4,096 rows. A certified absence still needs current singleton identity.
The direct identity observation retains its field order for the existing
fingerprint. Unavailable direct identity and wider groups use the ordinary
readers. Current disclosure, imported fences and activation remain live checks.

The guarded List input carries its own anonymous Access observation on the
same snapshot. Its decision checks the exact List IDs, with each visible
row still required to match the security revision from List preparation.
Summary and lookahead keep their own decisions. An unsupported or incomplete
packet uses the ordinary Access formula. The native fixture tests both
fallback and a stale List revision after Summary has closed successfully.

The A command uses the ordinary durable fixture and the existing cohort
instrumentation in the same allocation. The comparator is the prior
`64d028fd6c2d5` width-eight cohort trace under the same single permit and
queue configuration. Its timing covers the intervening Search changes,
including candidate provenance and reference release. The mounted, Source
and card checks test the specific closing decisions independently.

```sh
bash .temp/neon-performance-audit/book-closing-packets/run-a.sh 79889ea72a37976dab718390cf58af868c5a53ec
```

[Keyword authority](../../../services/kernel/src/semantic/search-relations.ts) ·
[List input snapshot](../../../services/kernel/src/semantic/list-input-page.ts) ·
[List decision](../../../services/kernel/src/semantic/list-presentation.ts)

Run `mxeb0bwj-6d5de38a` on A returned all 52 timed first pages exactly.
The eight warm continuations were exact and terminal, with both indexes
published. The table compares median cohort results over the two trials
at each width. Each timed cohort ran under one normal permit and a queue
of 16. The measured permit interval excludes the blocker.

| Queries | Width | Held ms per exact page before / after | SQL per cohort before / after |
| --- | ---: | ---: | ---: |
| Identical | 1 | 152.25 / 103.31 | 72 / 63 |
| Identical | 4 | 82.09 / 81.97 | 233 / 200 |
| Identical | 8 | 77.19 / 64.31 | 441 / 376 |
| Distinct | 1 | 145.11 / 100.20 | 72 / 63 |
| Distinct | 4 | 132.54 / 103.85 | 279 / 243 |
| Distinct | 8 | 128.03 / 102.55 | 555 / 483 |

In the 16 distinct width-eight pages, the closing transaction went from
22 to 18 SQL submissions and from 35.97 to 25.00 ms elapsed per page.
Each first page executed the composed keyword close, guarded List Access
read and combined rank-reference release once. Opening identity and
Source went from 12 to seven submissions and from 14.25 to 8.66 ms
elapsed. The separate mixed workload still determines the capacity floor.
[Cohort receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-closing-packets/native-a.log#L1313) ·
[Cohort grade](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-closing-packets/grade.json) ·
[Transaction grade](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-closing-packets/permit-transactions.json)

The combined check exited 0 with 806 assertions across the cohort,
mounted HTTP, Book card and native relation cases. It covered current
positive and absent keyword evidence, a false List security floor, the
standalone Access fallback, exact pages with linked Detail, Create replay,
and publication recovery after withdrawal. All selected checks ran in
one isolated allocation with PostgreSQL durability enabled. Runtime
repeats were zero. The full compiler logged diagnostics outside the
scoped files. [Complete check output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-closing-packets/check-output.txt#L1383) ·
[Verified A cleanup](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-closing-packets/cleanup.json)

The next A mixed command pins the same product revision. Its eight harness
fingerprints match the preceding single-listener mixed receipt, including
the listener, load driver and primary Detail instrumentation. The fixture
again generates its own identities.

```sh
bash .temp/neon-performance-audit/book-closing-packets/mix/run-a.sh 79889ea72a37976dab718390cf58af868c5a53ec
```

[Matched input check](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-closing-packets/mix/mixed-input-match.log)

Run `mxebfjpy-3a2692fa` exited 0 with 80 assertions. It used one
listener, 32 normal permits and 40 data connections. PostgreSQL fsync,
synchronous commit and full-page writes stayed on. Both publications and
all 24 published Book cards were ready at offer. The 20-second workload
issued and settled all 20,000 planned originals.

| Operation | Offered/s | Earlier timely correct/s | Current timely correct/s | Failed | Late correct | Unissued | Successful HTTP p95, ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Exact Detail | 750 | 64.70 | 70.30 | 13,565 | 29 | 0 | 742.50 |
| Exact two-page Book Search and linked Detail | 150 | 2.85 | 3.70 | 2,904 | 22 | 0 | 2,857.25 |
| Durable Book Create | 100 | 0.90 | 1.20 | 1,975 | 1 | 0 | 1,887.00 |

All three operations had too few correct completions by the cutoff to
score scheduled-arrival p95 or p99. Aggregate timely throughput rose from
68.45 to 75.20/s. Search returned 140 first pages, 99 continuations and 96
linked Details through drain. The prior counts were 114, 79 and 78.
The first-page entry queue again refused 2,721 of 3,000. At that refusal
count, even timely completion of every remaining Search original would
give at most 13.95 journeys/s. The faster held path improved service for
admitted work. The capacity floor still requires a substantial change
before or inside admission. Compare the cost of acquiring and serving a
current rank for the full offered population, rather than sizing from
the successful-only latency.

Both publication queues had zero pending positions and no oldest pending
item before offer, at client drain and after observation. Both physical
indexes contained all 25 acknowledged Creates. The original HTTP 201
bytes replayed exactly. The 87 tracked retained stock ranks had zero
owned physical PITs at drain. The fixture's Subject owner reached its
fenced fourth pass before the mixed offer. That cold publication remains
a separate acceptance item.
[Mixed A receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-closing-packets/mix/mixed-native-a.log#L150) ·
[Mixed grade and publication queues](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-closing-packets/mix/mixed-grade.json) ·
[Matched inputs](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-closing-packets/mix/mixed-input-match.log) ·
[Mixed cleanup](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-closing-packets/mix/mixed-cleanup.json)

### Current reader proof for a detached Book rank

The queue count gives a capacity bound. If every Search original that avoided
the 2,721 entry rejections completed correctly by schedule, A would still
serve only 13.95 journeys/s. The distinct first-page mean of 102.55 ms at
150 arrivals/s would occupy about 15.4 of 32 normal permits before
continuations, linked Details, standalone Details and Creates.

Revision `ad64142ab22b9` adds an authenticated stamp from the original
OpenSearch PIT supplier. The isolated 3.10.1 fixture reversed the ranking
of two Books by refreshing only ineligible documents on an idle shard.
The fresh comparison crossed the pending-refresh gate and rejected the old
stamp. The old PIT still returned the original order. An unknown PIT,
wrong physical UUID, wrong receiver boot and retired PIT could supply no
usable proof. The receiver protocol fixture rejected a replaced PIT digest,
replayed nonce and wrong receipt key. The existing title-directed signed
rank fixture passed its twelve cases on the same plugin build.

```sh
docker build -t rezics-stock-pit-reader-probe services/kernel/db/search/opensearch
bun services/kernel/db/search/opensearch/book-rank-receiver/test/stock-pit-reader-native.ts
bun services/kernel/db/search/opensearch/book-rank-receiver/test/title-directed-keyword-native.ts
```

The native scripts used a disposable local OpenSearch with the receiver's
independently generated fixture keys. [Reader fixture result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-pit-reader/native-final.log) ·
[Signed rank regression](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-pit-reader/native-title.log)

Revision `c6c3fb7e21cfd` lets eligible later anonymous requests reuse
that committed rank after their ordinary admission, current Source parent,
exact Book cut, retained erasure revision and current reader comparison.
Its locator hint starts at raw ordinal zero and retains the original
expiry. FINAL still checks current disclosure and card data. An absent or
changed opening proof selects the independent stock path. The old group
roster and durable cursor remain subject to their existing proofs.

```sh
bash .temp/neon-performance-audit/book-pit-reader/run-a.sh c6c3fb7e21cfd141fdc9560dbe4131d55bc052d5
```

A run `mxeciuwr-3283cfe9` executed four files with 41 tests and 1,012
assertions, with zero runtime failures or reruns. The mounted case waited
for physical PIT retirement, served the same first page without a new
native plan or retention write, and verified the original and later
continuations independently. It also covered the Discovery rebuild,
current disclosure, keyword scope change and linked Details. The single
check exited 1 for the existing type error at
`test/search/discovery-service.test.ts:462`, which the earlier Book closing
check already recorded. The scoped changed files emitted no TypeScript
diagnostics. [Mounted result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-pit-reader/mounted-a-c6c3fb7e21cf.log#L1473) ·
[Run receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-pit-reader/mounted-a-c6c3fb7e21cf.jsonl) ·
[Previous compiler diagnostic](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-closing-packets/check-output.txt#L890)

#### Matched A result for stock rank reuse

```sh
bash .temp/neon-performance-audit/book-pit-reader/run-pair-a.sh c6c3fb7e21cfd141fdc9560dbe4131d55bc052d5
python3 .temp/neon-performance-audit/book-pit-reader/compare-pair.py
```

Run `mxecw5n1-b992f673` exited 0 with 151 assertions. Both arms used the
same database seed, actors, reference, 20-second schedule, durability
configuration, one listener, 32 normal permits and 40 data connections.
The receiver was configured in both arms. The control suppressed the
reuse hint collector. Each arm issued and settled 20,000 original
requests and started with no qualifying signed rank grant.

| Operation | Offered/s | Control correct/s | Reuse correct/s | Failed control / reuse | Late correct control / reuse | Unissued control / reuse |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Exact Detail | 750 | 65.25 | 62.60 | 13,660 / 13,724 | 35 / 24 | 0 / 0 |
| Exact two-page Book Search and linked Detail | 150 | 3.40 | 4.30 | 2,911 / 2,894 | 21 / 20 | 0 / 0 |
| Durable Book Create | 100 | 1.10 | 0.90 | 1,976 / 1,976 | 2 / 6 | 0 / 0 |

Scheduled-arrival p95 and p99 were unavailable for every operation in
both arms. Search's successful-response p95 was 2,834.0 ms in control
and 2,845.5 ms with reuse. The exact first-page, continuation and linked
Detail counts were 143/91/89 and 141/108/106. First-page normal entry
queue-full refusals were 2,724 and 2,704. Across the candidate listener
lifetime, 91 capture attempts yielded 78 committed hints, 36 current
comparisons qualified seven readers, and three reuse disclosures reached
FINAL. Those three disclosures cannot account for the 18 additional
timely Search journeys in the observed window. Aggregate timely
throughput fell from 69.75 to 67.80/s.

Both publication queues reported zero pending positions and no oldest
pending item before offer, at client drain and after observation in both
arms. Each arm acknowledged 24 Creates, found all 24 in each physical
index, and replayed the original HTTP 201. The 93 control and 80 candidate
retained stock ranks had zero owned physical PITs at drain.

Revision `121e52c7f27d2` withdraws the automatic reuse and scorer
observer. The Kernel tree is identical to `81c2de59285a8`. The installed
proof and mounted correctness result remain reproducible at the recorded
candidate. The next capacity checkpoint is the distinct first-page permit
interval. The last cohort spent 55.11 percent outside engine work in SQL,
including 25.00 ms in closing and 19.43 ms across named attachment, PIT
claim, reservation and PLAN/START. Compare a reduction in those dependent
exchanges with the same disclosure and publication obligations before
repeating the full mixed schedule.
[Matched grade](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-pit-reader/pair-comparison.json) ·
[Native A output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-pit-reader/pair-a.log) ·
[Run receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-pit-reader/pair-a.jsonl)

### Direct Neon follow-up

The existing four-listener A result governs the proposed default worker
increase. With the same aggregate limits, four listeners returned 77.95
correct operations/s against 110.95 with one listener. Keep the configured
topology as an opt-in. The stock single-shard query already receives
OpenSearch's query-then-fetch execution. OpenSearch 3.10.1 rewrites the
requested search type after resolving one shard group. Changing that
request flag alone has no scoring-phase benefit on this target.
[Listener comparison](#matched-cli-listener-comparison) ·
[OpenSearch search-type selection](https://github.com/opensearch-project/OpenSearch/blob/3.10.1/server/src/main/java/org/opensearch/action/search/TransportSearchAction.java#L1249-L1253)

The proposed empty-follow shortcut would skip a required authenticated
observation. The existing regression fences the account after the first
snapshot and requires the empty overlay to report unavailable. Its empty
path already skips the follow rows, write permissions and database clock
read. Keep the account-home closure.
[Native empty follow regression](../../../services/kernel/test/library/follow-discovery.test.ts)

Phase 1.1's timer experiment reused the existing read-lease alarm instead
of setting the same timeout on each driver query. The localhost
PostgreSQL 19 control completed four alternating windows of 160 leases
per arm. Each lease had 16 exact SELECTs plus BEGIN and COMMIT. Timer
creations fell from 19 per lease to one. Median wall time per window moved
from 220.05 to 217.33 ms and median measured application CPU from 103.41
to 105.72 ms. The experiment preserved explicit shorter caller timeouts,
and all 26 lifetime tests passed. This evidence clears redundant timers
in the probe and shows no useful CPU gain. The change was withdrawn.
Existing PostgreSQL-side cancellation and connection retirement remain
in effect. The native comparison used the same prepared adapter in both
arms, so it does not price the separate proposed adapter cache.
[Native timer ledger](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/native-read-lifetime.json) ·
[Native cancellation decisions](audit-side-effects.md#share-application-alarms-within-the-owning-database-lease)

Phase 0's single Detail admission landed in `c8bd1c11567f9`. The remaining
paths had returned their Normal permit after the primary read and
requested another when reading related subjects or rechecking imported
Source. The page now retains its permit through those original checks.
Each read still uses its own required snapshot, with current related
permissions and the last imported-source withdrawal check. On C
`mxee2f0c-002c4783`, both mounted withdrawal cases passed 95 assertions.
The separate public Detail fixture reached the new signed-in single-
admission assertion and then failed an anonymous-only SQL count that
included the new signed-in trace. Revision `465bddc325225` separates that
fixture's observations. Its product source is identical.
[Mounted Detail checks](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/detail-c8bd1c11567f-c.log#L50)

```sh
bash .temp/neon-performance-audit/neon-direct-batch/run-detail.sh c8bd1c11567f93c25348af64f3b8349c21e47660 c
bash .temp/neon-performance-audit/neon-direct-batch/run-detail-linked.sh 465bddc3252250f17b9efc6e5cbcd644836db447 c
```

C rerun `mxeefb4s-ab0307bf` exited 0 with 52 assertions. It retested the
affected case only and reused the two mounted withdrawal passes from the
same product source. The anonymous and signed-in related Detail and the
anonymous Detail with imported Source each entered Normal admission once.
The matched three-route capacity benchmark and universal one-checkout
target remain open.
[Passing related Detail run](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/detail-465bddc32522-c.log) ·
[Passing withdrawal cases](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/detail-c8bd1c11567f-c.log#L54)

The first P1-2 cold A attempt `mxedqevb-defc81f5` restored the complete
24-Book, 100-writer seed and enabled the worker's held subscription
flag. The restored database had not installed the retention owner.
Discovery published the seed while the Subject worker reported
`dependency_unavailable` at preparation. The attempt never enrolled a
Subject job. The corrected isolated command installed and verified the
current store and retention generations on the restored clone before
starting its workers.
[First A attempt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/cold-a.log) ·
[Corrected A command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/run-cold-a.sh)

```sh
bash .temp/neon-performance-audit/neon-direct-batch/run-cold-a.sh a244afca071411a9566020a4eb5433415acbbd4d
```

The corrected A run `mxeecr84-90eb3d98` exited 0 with 15 assertions.
Both aliases opened generation 1 and the native engine queries found all
24 seeded Books in each physical index. The committed Subject job used
subscription and acknowledgement protocol 1. It covered 131 raw
Subjects, exceeded the 92-key sparse budget, and reached physical
publication on fenced pass four with `sparse_cut=false`. It took
393.50 seconds from publisher boot. The two previous A stock arms with
the same Book and writer cardinalities took 269.68 and 257.89 seconds
from publisher boot. These are separate restored databases with different
seed fingerprints. The held protocol still needs a full pass on this
fixture. Keep stock protocol
defaults and the existing bounded sparse path. This run stopped before
offering traffic.
[Passing A log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/cold-qualified-a.log) ·
[Run receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/cold-qualified-a.jsonl) ·
[Physical publication](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/cold-qualified-artifacts/candidate/cold.json) ·
[Stock A publisher timestamps](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-pit-reader/pair-a.log)

The later matched A run at the stock settings took 237.86 and
220.36 seconds from publisher boot until both owners covered the
seed. Both jobs entered Subject fencing in pass one, restarted
into an unfenced pass two, then ran the expected fenced pass three.
Discovery was still reconciling after 120.22 and 90.08 seconds.
The 93-row Subject prefix in the trace caps the diagnostic sample.
[Matched A publisher trace](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/first-book-shared-snapshot/paired-a/pair-a.log)

B `mxfbzixk-659b5145` reproduced the extra pass at `4503a586b7d1d`
under the stock protocols. Both physical indexes exposed the 24
seed Books. The Subject job finished in fenced pass three with a
131-key underlying inventory and no sparse cut. It reached the
two-index observation 278.65 seconds after the listener started.
Dashboard sampling captured the second drain reaching home 4,096,
followed by 32.20 seconds of sampled fenced Subject enumeration.
The first restart happened before the sampler connected. The test
child buffered the detailed worker trace without forwarding it.
The sampler also held a read-only session open during clone
cleanup, causing the command to exit 1 after the publication
assertions. The runner subsequently removed the private database
container. The corrected diagnostic forwards the native reasons
through the fixture's existing worker event stream and requires no
separate database session.
[B cold result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/stock-cold-restart/artifacts-4503a586b7d1da173f427832f4d1686b6b5c4438/candidate/cold.json) ·
[Gate samples](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/stock-cold-restart/live-gate.log) ·
[Native result and cleanup failure](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/stock-cold-restart/native-4503a586b7d1da173f427832f4d1686b6b5c4438.log) ·
[Corrected instrumentation](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/stock-cold-restart/instrument-next.py)

B `mxfcjwh2-08253110` stopped after capturing the first restart
with nine passing assertions and clean teardown. The stock Subject
writer had drained. The original Source settlement returned
`pending`, `owner_unavailable`, and `advanced=true` after spending
859 input keys. `publicationSource` rejected progress from the stock
protocol as `source_pending`, which made activation release its
fence and restart reconciliation. Revision `e420141a71c8b` keeps
the original drained Subject fence while that exact Source reports
durable progress. Current physical identity and drained ownership
are checked on every offer. Intent adoption still requires a
complete Source. A pending result without progress still refuses
the offer.
[First restart and Source result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/stock-cold-restart/artifacts-4503a586b7d1da173f427832f4d1686b6b5c4438-forwarded-v2/candidate/stock-cold-worker.log)

B `mxfcx64j-d641717d` at `e420141a71c8b` kept the first drain's
fence and reached fenced pass two. Source then committed another
partial settlement during the held Subject scan at home 2,931.
The hold recheck used the older strict result mapping and restarted.
The two focused fence-replay cases passed with 103 assertions in
the same invocation. Revision `88515b88f53b9` carries the native
settling disposition through the stock held scan, validation and
pre-switch intent. It yields before advancing the physical frontier.
Confirmation of an exposed alias still requires complete Source.
[Held scan refusal and replay results](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/stock-cold-restart/native-e420141a71c8b7408fd22052d96ffd93bebd12bf-qualified.log)

B `mxfdcgxj-30ad9c03` reached both progress paths at `88515b88f53b9`.
The Subject resumed its original fence on committed Source progress
after drain and during the fenced scan. The Source then returned
`binding_mismatch` with no progress during pass two at home 1,101.
The job restarted and entered fenced pass four. The agreed two-pass
result was already impossible, so the isolated check was stopped
before another complete scan. The final dual publication and replay
assertions on this revision were unreached. Withdraw the combined
candidate and keep the tested stock Kernel. The durable observation
separates an unnecessary restart on progress from a binding change
that still requires replay. This evidence closes the candidate
decision and leaves the larger P1-2 cold population work open.

The stock Subject scanner already seeks the next occupied home during
enumeration. A scalar generation watermark cannot replace the five
native producers' ownership and replay evidence. For example, a home
that moves and gains an eligible key behind the cursor leaves the same
global generation as a home that stayed empty. The scalar certifies
neither the empty result nor where its later events must be replayed.
Retained Subject receiver pages compress transport while preserving
each home epoch and command position. `17481685cd043` and `9147dfcc499c4`
likewise combine Discovery's certified empty checkpoints. This closes
the blanket watermark proposal and leaves exact catch-up available.
[Source replay contract](../../../services/kernel/src/semantic/public-filter-source-contract.md#selected-native-binding-and-key-page-declarations) ·
[Subject receiver proof](https://github.com/rezics/rezics-next/blob/fc6566211716783e69129908805c1fd44daef02b/services/kernel/db/search/migrations/20261120232800_subject_receiver_pages.sql)

The remaining duplicated traversal begins after writer
drain. A retained first-pass proof would need the exhausted physical
PIT, the observed Source owner vector and the exact generation UUID,
bound by a matching all-searchable-copy checkpoint on both sides of
the PIT. Reopen that checkpoint and the retained Source binding after
drain. Only an exactly explained changed-home delta can reuse the
unchanged physical complement. A stock seed with a stable checkpoint
would establish the quiet case. A new eligible key behind the first
cursor and a withdrawn winner can preserve the physical count. A
restart after the retained cut must still prove the current winners
or return to the stock paged pass. This addresses the measured fenced
enumeration rather than simply retaining a fence across a changed
Source binding. The comparison has no new mounted proof yet.

The current sparse budget reserves 73 native inputs for proof
bookends, the exact physical count and final checkpoint. Each
raw key can consume another ten. With 1,000 inputs per turn, the
current proof admits 92 keys before its independent 100-key
writer bound. The 131-key fixture needs up to 1,383 inputs. A
larger fixed ceiling would exceed the current turn contract. The
bounded design must checkpoint the first physical cut and continue
winner checks across turns while retaining its fence and exact
Source identity. Changed Source binding or physical allocation
would invalidate that continuation before alias exposure.

The retained stock A stage receipts at `3bc9d061037ec` and
`7705fa9f20b9e` still enter the fenced Subject scan in pass three.
Sampling brackets that transition 22.75–52.91 and 31.91–62.08
seconds before both publishers are ready. Both readiness times
from publisher boot are 263.78 and 273.13 seconds. These are timing
brackets for the final overlap with Discovery. They price neither
the isolated Subject traversal nor the saving from dropping it.

[All-copy checkpoint](../../../services/kernel/src/search/public-filter-repair-checkpoint.ts) ·
[Stock writer-drain transition](../../../services/kernel/src/search/generation-publication.ts) ·
[Stock A stage brackets](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/stock-cold-restart/current-stage-brackets.json)

```sh
bash .temp/neon-performance-audit/neon-direct-batch/stock-cold-restart/run.sh 4503a586b7d1d --forward-trace
bash .temp/neon-performance-audit/neon-direct-batch/stock-cold-restart/run.sh e420141a71c8b --qualify-drain
bash .temp/neon-performance-audit/neon-direct-batch/stock-cold-restart/run.sh 88515b88f53b9 --qualify-drain
```

[Candidate decision trace](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/stock-cold-restart/native-88515b88f53b990b9f02c5340f9813ab742fafd6-qualified.log) ·
[Bound execution receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/stock-cold-restart/native-88515b88f53b990b9f02c5340f9813ab742fafd6-qualified.jsonl)

#### Reuse the stock Subject engine scan under a drained fence

`60784750c85a7` captures an all-copy checkpoint before refreshing and
opening the stock Subject inventory PIT for an unpublished alias. The
exhausted PIT only supplies a reusable physical cut when its closing
checkpoint matches. The drained writer reopens the original native Source
pin and repeats the physical comparison before adopting that cut. The job
reopens its original witnesses in the existing paged home validation. An
advanced home needs its complete current Source and settled physical proof.
The original generation, durable intent and its recovery each still check
the held writer, retained Source and exact physical checkpoint.

A changed physical checkpoint or a home that needs a rewind returns to
the ordinary full fenced scan. A change after alias exposure uses the
existing rollback authority. Native generation and erasure custody continue
to delimit the supported writers. An all-copy checkpoint can certify an
unchanged physical complement. Accounting for general physical changes
during incremental catch-up still requires a native witness that locates
every changed engine effect and its owning home.

B `mxggenfl-801d38c9` passed two stock publication cases and three
selected replay controls on the same durable allocation. In the quiet
case the original fenced job activated with its retained engine cut and
the two published indexes contained the original Books. In the other case,
a temporary engine insert and delete advanced the physical checkpoint after
the retained proof reached its intent. The final document set and original
Source stayed the same. The original job discarded the cut, recorded a
later pass, and activated the same native UUID. The test also waited for
both publication owners to cover the seed. The five cases passed 133
assertions with zero reruns. Preparation took 184.661 seconds and the
native command took 248.976 seconds.

```sh
REMOTE_CHECK_RECEIPT_FD=3 REMOTE_CHECK_RECEIPT_NONCE=neon-stock-engine-cut-b \
bun scripts/remote-check.ts --allowed-hosts b --bind-source --estimate-ms 660000 --max-ms 1180000 . -- \
env KERNEL_CHECK_DURABLE_DATABASE=1 KERNEL_CHECK_CONCURRENCY=1 \
bun run --cwd services/kernel check --tests-only test/search/stock-subject-engine-cut.test.ts \
test/search/generation-publication-replay.test.ts -- --test-name-pattern \
'^stock Subject publication|^Subject publication replay|^a superseded Subject publication|^an unfinished Subject'
```

[B output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/stock-engine-cut/b-native.log) ·
[B source and phase receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/stock-engine-cut/b-native.jsonl) ·
[Combined single-A candidate command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/composed-a-stock-cut/run-a.sh)

#### Combine ordinary stock Subject advancement and its first projection

The C trace on `21314d3333cd5` reached Discovery readiness by 16:34:59 UTC.
Subject first reported physical reconciliation at 16:37:00 and first
reported a completed Source and writer fencing at 16:39:31. Across those
samples, 150.858 seconds elapsed while the original Subject Source pinned
and verified its repair chain. At 16:39:01 it had 54 settled physical
index writes and 54 writer receipts. The final Subject activation used
the retained engine cut on fenced pass two. Both indexes covered the seed
444.252 seconds after publisher boot.

`6f4b954a2c7eb` applies the existing fused advancement and first projection
to ordinary keys of the bound stock Subject publication. Each eligible
repair avoids a separate Source page and progress checkpoint. The durable
native advancement, independent current-home and projection verification,
writer settlement and Source acknowledgement remain required. Creation
bridges and held scans retain their specialised steps. The prior 54
receipt count includes any bridge work and gives no eligible-page count
or time saving for the new path.

C `mxj87b13-c64af6a3` passed both mounted cases and 54 assertions with
zero reruns on `6f4b954a2c7ebae163e3eda90b011af95b801790`. Both cases
observed independently verified fused checkpoints with the original
64-input allowance and both indexes covering the Books. In the quiet
case the original job retained its physical cut. A temporary engine
insert and delete after fenced intent invalidated the other cut and the
same job activated on a later pass. PostgreSQL reported `fsync`,
`synchronous_commit` and `full_page_writes` enabled. The run reused all
2,524 SQL analyses. Preparation took 161.273 seconds, including 114.094
in pressure bands or healthy dwell. The native command took 398.113
seconds. Scoped format and lint passed locally. This run establishes
checkpoint removal and recovery behaviour under the fixture.

```sh
REMOTE_CHECK_RECEIPT_FD=3 REMOTE_CHECK_RECEIPT_NONCE=neon-stock-source-fused-c \
bun scripts/remote-check.ts --allowed-hosts c --bind-source --estimate-ms 360000 --max-ms 900000 . -- \
  env KERNEL_CHECK_DURABLE_DATABASE=1 KERNEL_CHECK_CONCURRENCY=1 \
  bun run --cwd services/kernel check --tests-only test/search/stock-subject-engine-cut.test.ts
```

[Prior C startup stages](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-standard-book-mix-c/mixed-c/21314d3333cd52212ef214ac6f16fa7bf8bbdd9e/native-c.log) ·
[Focused C output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/stock-source-fused-advance/c-native.log) ·
[Bound C receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/stock-source-fused-advance/c-native.jsonl)

#### Mixed qualification with the retained stock engine cut

A `mxggr9os-c8196db9` tested `60784750c85a7` on one listener with the
same 750/150/100 arrival schedule for 20 seconds, connection and admission
caps, and PostgreSQL durability as the preceding composed measurement.
Both runs built fresh isolated databases and independently verified their
exact Book reference. This revision includes the combined Book Global
permission read and stock cut reuse.

From publisher boot until both indexes covered the seed took 233.202 seconds,
compared with 259.289 seconds in `e279c5b6abd66`. The original stock Subject
job still restarted after its first drain. It published in fenced pass two
with the retained first engine cut. The preceding run used a fresh fenced
physical scan in pass three. A sampled Source prefix contained at least 93
raw Subject keys. The full cold interval also includes Discovery and the
two runs have independent seed identities.

| Operation | Offered/s | Prior timely correct/s | Current timely correct/s | Failed | Late correct | Unissued | Planned-arrival p95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Exact Detail | 750 | 132.55 | 111.85 | 12,722 | 41 | 0 | Fewer than 95% correct by cutoff |
| Exact two-page Search and linked Detail | 150 | 7.25 | 8.00 | 2,797 | 43 | 0 | Fewer than 95% correct by cutoff |
| Durable Create | 100 | 1.40 | 1.05 | 1,973 | 6 | 0 | Fewer than 95% correct by cutoff |

All 20,000 originals were issued and settled. There were 17,433 HTTP 503s
and 59 HTTP 409s. Aggregate timely throughput fell from 141.20 to 120.90/s.
Primary Detail dispatch samples within the offer fell from 1,049 to 898,
with summed ready readers falling from 1,460 to 1,298. Joining each failed
standalone Detail original to its native request ID accounts for all
12,292 and 12,722 failures at Normal entry. Queue-full refusals rose from
12,042 to 12,477, while displacements fell from 250 to 245. The two
independently seeded runs identify the loss boundary. The cost and timing
that filled the queue still require a matched comparison.

Search received 389 exact first pages, 240 exact continuations and 203 exact
linked Details through drain. Before the first page, the Normal entry queue
refused 2,553 originals, displaced 32 and expired six. Twenty further
originals returned `index_not_ready`. First-page permit overlap with the
scheduled offer fell from 90.766 to 73.327 permit-seconds, while exact first pages rose from 380 to
389. The number of observed intervals fell from 149 to 107. Their median grew
from 796.55 to 907.58 ms. The continued entry overload and simultaneous
Detail loss leave capacity unqualified.

The anonymous stock rank group still performs a bounded connection check
for each prepared original before ranking and individually verifies ready
members in the final group. The combined Global Context statement already
reduces each eligible decision to the current public floor and that
original's database deadline. The next Search admission comparison should
test one native verification packet per sealed peer roster, with a distinct
deadline result for each original. Keep the leader's opening refusal, the
pre-rank permission boundary for peers, final current permission, individual
cursor authority and all readiness fallbacks. First verify one packet against
current Context withdrawal, expired members, independent continuation and
linked Detail. Require fewer held permit-ms per exact journey before a
broader A run. Queue rotation has already been tested and withdrawn.

The retained roster census contains 53 openings, 389 positions and 336
follower positions. Thirty-seven rosters reached width eight. One submission
per nonempty follower roster would replace 336 per-member submissions with
52 packets per phase. This is an upper bound of 284 fewer pre-rank checkouts
and 568 fewer permission submissions across both phases in that retained
sample. An earlier permit trace assigned all member preparation 5.70% of
occupied time, and the earlier mounted width-eight FINAL Context and Access
checks took 4.501 ms across that group. Measure checkout wait separately
from SQL on width one and width eight under contention. An isolated reduction
in FINAL statements cannot qualify a capacity improvement. Reopen the packet
on a repeatable reduction in held permit-ms per complete exact journey.
[Retained roster census](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/composed-a-stock-cut/60784750c85a757be25e9a950944764f9a9df05d/artifacts/candidate/stock-at-drain.json)

Clip every recorded permit interval to the 20-second window beginning at
the issuer's `windowStartMs`. The current window gives 188.50 observed
first-page permit-ms per exact first page when counting results through
drain. If that ratio persisted at 150 exact first pages per second, first
pages alone would hold 28.28 of 32 permits on average. The earlier stage trace put 46.51% of
held time between allocation and the query result and 37.28% between
presentation and successful FINAL. Instrument those stages before sizing a
new mixed candidate. Distinguish pool wait, engine requests and Source FINAL
work, and include first-page failures and fallback in the numerator. Group
opened originals only where the engine and the current Source proof match.
Keep each original's deadline, cursor and current Access through FINAL.
[Earlier held-time split](#where-search-holds-its-permit-under-mixed-load)

The ratio changes when the denominator is a complete journey. Only 203
of 389 exact first pages produced an exact linked Detail through
drain. The measured first-page overlap alone was 361.22 permit-ms per
complete journey. At the same cost and completion ratio, 150 complete
journeys/s would require 54.18 permits just for first pages. Raising
continuation completion can recover some of that gap. Even perfect
continuation completion leaves only 3.72 of the existing 32 permits
for continuation, linked Detail, standalone Detail and Create at the
observed first-page price.

Repeated request text is also an insufficient rank reuse key. A native
refresh of ineligible documents has reversed the order of two eligible
Books. A reusable rank would need the same physical scoring reader and
exact compiled query, plus a qualified Source cut and durable adoption.
Price sharing the opening and adoption together. Each original still
needs current output authorization, deadline and independent cursor.
Avoid a probe that adds a separate reader-capture request to every
original, since that would add paid work to measure an avoided
operation.
[Reader-change counterexample](#current-reader-proof-for-a-detached-book-rank)

Twenty queue observations covered the offer. Discovery and Subject peaked
at four and ten pending positions, respectively, and both reached an oldest
observed pending age of 724.6 ms. Both queues were empty at client drain.
All 27 durable Creates reached both indexes and the original replay matched.
These queue values apply to the admitted Create rate.

A passed 111 assertions with zero reruns. Preparation took 456.566 seconds,
including 409.126 seconds of host pressure and healthy dwell. The dependency
restore took 4.609 seconds and SQL analysis reused all 2,523 files in
0.112 seconds. Native execution took 424.499 seconds.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/composed-a-stock-cut/run-a.sh 60784750c85a7 --run-a
```

[A grade](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/composed-a-stock-cut/60784750c85a757be25e9a950944764f9a9df05d/grade.json) ·
[Stock activation](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/composed-a-stock-cut/60784750c85a757be25e9a950944764f9a9df05d/artifacts/candidate/stock-subject-publication.json) ·
[Publisher samples](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/composed-a-stock-cut/60784750c85a757be25e9a950944764f9a9df05d/artifacts/candidate/owner-queue-during-offer.json) ·
[Source and phase receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/composed-a-stock-cut/60784750c85a757be25e9a950944764f9a9df05d/native-a.jsonl) ·
[Previous A grade](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-composed-a-queue-depth-retry/e279c5b6abd664098885bc30714218e0cdf909e4/grade.json)

#### Verify a sparse cold cut through the retained publication intent

`9ae42e9bb49d` retains the initial held cut on the existing cold
Subject publication intent when the full proof would exceed one
turn. Before persisting the intent, the drained writer verifies
each exact Source home page, each settled action and the complete
physical result. Per-home writer reads and keyed engine verification
stay within their existing 100-key batch bounds. One exact total
excludes additional physical documents across the batches.

The larger opening proof has a conservative budget of 957 inputs
for 131 raw keys. It funds one raw inventory with owner clocks,
Source reads with one outstanding lookahead, three writer inputs
and one physical hit per visible key, the exact total and the
intent boundary. A Source home whose lookahead does not agree with
the opening inventory aborts the proof before another home is read.
Small proofs keep the inline closing cut.

The next activation reopens the native Source and writer fence and
reads the complete raw inventory, authority and all-copy checkpoint
again before any alias write. The same check runs after an ambiguous
alias acknowledgement. A changed proof follows existing metered
revalidation or paged reconciliation. No new retained state format
is needed. The general large-dataset lane still needs a complete
physical proof and a revalidated changed-home complement.

B `mxgappsg-9f6e7de9` verified the original generation, alias, physical
UUID and all 131 authored Books under durable PostgreSQL. The native
job finished in pass two without `subject_fenced_cut`, so the fixture
failed its required sparse-proof assertion. The same prepared check
passed 55 assertions for the existing retained Source movement and
intent revalidation case. Preserve that receipt and diagnose the
131-key path at the point it selects paged reconciliation. Preparation
took 387.354 seconds and reused all 2,523 SQL analyses. The scoped
local replay and pin suite passed seven cases and 292 assertions.

A separate disposable local run observed 131 authored Books before
starting background work and 140 raw Subjects at reconciliation.
The owned worker had added nine visible People during startup.
The tentative opening admits at most 137 raw keys on a fresh meter,
so the larger case requires paged reconciliation. The local run
reached that native fallback and expired before alias acceptance.
`a53a66f3f979c` matches the original A workload's 131 raw keys with
122 authored Books and nine native People. The fixture asserts the
actual raw inventory, the physical winners and the retained cut.

B `mxgbk7sh-b1e4dcfc` passed all 14 assertions on `a53a66f3f979c`
with zero reruns. The original native Subject job activated with
the exact retained cut in pass two. The published alias pointed to
the original physical UUID, and the fixture counted all 122 authored
Books and 131 raw Subjects. PostgreSQL reported all three durability
settings on. The test process took 176.519 seconds. Preparation
took 389.199 seconds with 350.532 seconds in host pressure and dwell,
and reused all 2,523 SQL analyses. The matched population evidence
qualifies the larger sparse proof. Single-A cold timing and mixed
capacity retain their own acceptance checks.

```sh
bun scripts/remote-check.ts --allowed-hosts b,c --bind-source --estimate-ms 405000 --max-ms 960000 . -- \
  env KERNEL_CHECK_DURABLE_DATABASE=1 KERNEL_CHECK_CONCURRENCY=1 bun run --cwd services/kernel check --tests-only \
  test/search/held-subscription-fixture-native.test.ts -- --test-name-pattern '^the owned Search worker activates'
```

[B durable fixture and retained Source check](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/cold-sparse-intent/native.log) ·
[B verified 131-key native cut](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/cold-sparse-intent/exact-native.log) ·
[Read-only inventory and phase observations](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/cold-sparse-intent/exact-stages.jsonl) ·
[Local pin and replay checks](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/cold-sparse-intent/replay-local.log) ·
[Native fixture population and fallback](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/cold-sparse-intent/local-population.log)

Phase 2.1's duplicate Subject and revision check is folded into Revision
Source enrollment in `77b0409a7d9e4`. For an authored Subject creation,
the existing native revision lookup also verifies its create kind and
the Subject's exact originating transaction. The validation gates the
existing Source producer role and immutable fence inserts. Both
resource grant initializations still apply through Access. The ordinary
one-label and multilingual Book paths each save one SQL submission.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/run-birth-proof.sh 77b0409a7d9e41cc1f1b75423d41d54a461aed7f c
```

C `mxeezede-af4ff118` passed both selected files with five tests and
141 assertions. The mounted Book Create fixture verified the one merged
submission, sealed Source memberships, the 15- and 19-artifact erasure
inventories, publication state and exact replay. The native Source-set
cases verified its original command ownership, rollback and copied or
replayed contributions on the same durable database configuration.
The changed files passed local formatting and lint. The native run used
the tests-only entry point.
[Mounted and native output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/birth-77b0409a7d9e-c.log) ·
[Run receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/birth-77b0409a7d9e-c.jsonl)

Neon's constant-work admission queue is already installed in
`74fdc08df10fe`. A queued waiter's cancellation, dispatch and tail
replacement use linked FIFO endpoints. Keep the existing prioritization
under the shared waiting budget. The small native admission control shows
that preserving every queued bearer with a full shared budget would
prevent native work from joining even when verifiers have filled the
queue. A separate bearer waiting budget is a policy choice with an
independent saturation acceptance requirement. Anonymous first-page Book
traffic enters the Normal lane directly and dominates the recorded
Search refusals.
[Native admission contract and benchmark](capacity.md#admission-queue-work) ·
[Lane saturation cases](../../../services/kernel/test/admission.test.ts#L277) ·
[Matched Search refusal attribution](#single-a-mixed-run-after-the-combined-detail-changes)

The combined single-A checkpoint pins `77b0409a7d9e4`, which includes the
single Detail permit and folded Create check. The same eight fixture and
instrumentation inputs from `79889ea72a379` match by SHA-256. Use one
durable offer with both ordinary publication workers and the stock
subscription configuration. Current permissions and withdrawal, Book
birth and Source membership evidence are carried from the mounted
checks above.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/mixed/run-a.sh 77b0409a7d9e41cc1f1b75423d41d54a461aed7f
```

[Matched input verification](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/mixed/mixed-input-match.log)

A `mxef387o-5db2b1ba` exited 0 with 92 assertions. One listener ran with
32 normal permits, 40 data connections, PostgreSQL fsync, synchronous
commit, full-page writes and both ordinary publishers. All 20,000
scheduled originals were issued and settled during the test. Timely
correct rates count only outcomes at the planned window cutoff.

| Operation | Offered/s | Previous correct/s | Current correct/s | Failed | Late correct | Unissued | Successful HTTP p95, ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Exact Detail | 750 | 70.30 | 75.35 | 13,461 | 32 | 0 | 676.30 |
| Exact two-page Book Search and linked Detail | 150 | 3.70 | 5.65 | 2,870 | 17 | 0 | 2,758.55 |
| Durable Book Create | 100 | 1.20 | 1.30 | 1,969 | 5 | 0 | 1,912.00 |

Scheduled-arrival p95 and p99 are unavailable for all three operations
because fewer than 95 percent completed correctly by cutoff. Aggregate
timely throughput rose from 75.20 to 82.30/s in this comparison. The eight
runner inputs match. The restored arms generated different identities,
and this single comparison grades the combined revision.

Search returned 184 exact first pages, 133 continuations and 130 linked
Details through drain. Initial normal queue capacity refused 2,695 of
3,000 first pages, following 2,721 in the prior receipt. The best possible
rate after those refusals alone is 15.25 complete journeys/s. The next
original Neon lever is to consolidate first-page candidate, permission
and Summary work that can share the same verified cut under Normal
admission. The last disclosure and physical generation check still
decide if the combined cut can be served. Use held work per first page
and entry refusals to grade that change before the next full offer.

Both publication queues had zero pending positions and no oldest
pending item before offer, at client drain and after observation. The
physical Subject and Discovery indexes contained all 31 acknowledged
Creates, of which 26 completed by cutoff. The original HTTP 201 replay
matched exactly. All 100 tracked stock ranks had retired their physical
PITs by drain. Stock cold publication covered the 24-Book seed in
272.90 seconds from publisher boot on this run. The three mixed floors,
the independent cold latency target and large-data qualification remain
open.
[A result and queue snapshots](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/mixed/mixed-grade.json) ·
[Native output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/mixed/mixed-native-a.log) ·
[Run receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/mixed/mixed-remote-a.jsonl)

### Discovery metadata and published List access

Neon's duplicate engine metadata reads still occurred at mixed Discovery
capture, restore and ranked-batch fallback. `bafe066333837` uses the
installed canonical physical identity reader for that boundary. Each
observation reads the UUID, allocation and required mapping fields in a
single engine response, then compares them with the currently admitted
database generation. Keep each later observation where the owning stage
needs the current identity. The stock first-ranked Book path already used
the single engine response.

The latest retained distinct width-eight trace on A contains 16 exact
first pages. Rebuilding Book candidate content after the keyword check
cost 0.73 ms in submitted SQL and 1.48 ms through the start of Summary.
Even removing the whole interval would free about 0.22 normal permits at
150 first pages/s on that trace. Keep the complete content close.
Independent imported withdrawal and agent erasure can change the
disclosable statement set while the Book's home cut stays fixed.
[Distinct Book trace](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-closing-packets/native-a.log)

For Q3, `e7741f8399a19` captures exact positive security floors with
the existing published Book List fingerprint inputs. A warm page with
complete, consistent floors can skip the standalone List opening
security-revision lookup and its checkout. Missing or conflicting floors
use the current lookup. The chooser still obtains a fresh Access decision
on the FINAL scope. List checks its current headers against its own IDs
and floors, including mapped and related Subjects, alongside the
independent Summary, relation, author and native Source proofs.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/run-mixed-metadata.sh bafe066333837297c3f460dc914129dea206abfd c
bash .temp/neon-performance-audit/neon-direct-batch/run-list-floors.sh e7741f8399a19e1c26bdbfb602697016e2e362e0 c
bash .temp/neon-performance-audit/neon-direct-batch/run-discovery-closing.sh d69b7170135224c2147e7cdcc4c5de665e91ac28 a,b
```

C `mxeftx7d-9a1250f8` passed the existing calendar cutover case. The
broader default mixed fixture timed out before its first complete result
and before the new metadata assertion. C `mxefxbdi-cf622a2e` stopped
in host-pressure preparation before dispatching the Book card test.
The combined follow-up tests the additional canonical identity assertion
on the native cutover and the updated Book card close in one allocation.
[C fixture output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/metadata-bafe06633383-c.log) ·
[C preparation failure](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/list-floors-e7741f8399a1-c.log)

B `mxeg4txg-fab45f20` exited 0 with two tests and 230 assertions.
Canonical identity required exactly one GET for the matching physical
index and refused the wrong allocation. The Book card case counted zero
standalone List floor reads on the qualified page. It passed the fresh
Access check, rejected a stale List revision after Summary, and retained
the native statement visibility and erasure checks. Formatting and
lint passed for the changed files. The combined native runtime check
used PostgreSQL durability and performed zero test reruns.

Preparation on B included 198 seconds waiting for host pressure to
recover and 320 seconds of cold SQL analysis. The two test files
consumed 79 seconds together. The broad default mixed fixture's end-to-end
result remains open. The latest full A capacity receipt still belongs
to `77b0409a7d9e4`.
[B native output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/discovery-closing-d69b71701352-a,b.log) ·
[B run receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/discovery-closing-d69b71701352-a,b.jsonl)

### Anonymous Book opening preparation

`56b8cc49bff0f` composes the two anonymous Book exposure openings,
the Global Context eligibility input and the native Access preparation
clock on one bounded read. The same exact Global capability carries the
observed inputs into Access. They expire with the request and the
existing short evidence lifetime. A closed group still refuses before
Access, and the current Global permission and FINAL platform checks keep
their existing snapshots. The ranked cohort can still share its gate
read and retains individual Access preparation for its members. This
change targets distinct admitted first pages and direct continuations.

The ordinary mixed fixture now waits for the initial native generation
activation separately from its serving deadline. On a serving failure
it records the mounted phase and refusal counts. The fixture retains
exact Account and Subject results, ordered continuation, withdrawal
and physical replacement.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/run-mixed-bootstrap.sh d06265989e7603500b7bb3351769d8a6da7a8522 b
bash .temp/neon-performance-audit/neon-direct-batch/run-book-opening.sh 56b8cc49bff0fac98dff30890aafe01658ab4e49 a,c
```

B `mxegoumq-865c5e74` completed the ordinary mixed fixture at
`d06265989e76` with 1,926 assertions and no reruns. The mounted
first page observed a response carrying both the UUID and canonical
mapping fields. Its transport recorded no separate mapping request.
Exact mixed order, all continuations, current withdrawal, stale cursor
refusal and replacement with a new physical UUID passed. The
fixture took 177 seconds on B and reused the native SQL analyses. The
duration includes both physical generations.
[Mounted mixed result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/bootstrap-d06265989e76-b.log) ·
[Run receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/bootstrap-d06265989e76-b.jsonl)

C `mxegvudz-0d919623` exited 0 on `56b8cc49bff0f` with two
tests and 379 assertions. The mounted saturation case confirmed that a
refused request incurred zero opening-gate reads and an admitted request
with closed gates incurred one. A successful distinct Book first page
used the combined opening statement and zero separate Global Context
preparation and Access clock queries before its permission formula. The
same-route cohort used one combined blocker opening and one shared group
opening, with the member checks and exact rank preserved. The Book
fixture also passed exact current hits and continuations, queue pressure,
lost opening acknowledgement, rebuild and withdrawal.
The first Book publication had six visible Books after 126.80 seconds
from the fixture's publication wait start. This measurement covers C
and the mounted native fixture. Single-A mixed throughput for this
combined source remains open.
[Mounted Book and admission results](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-opening-56b8cc49bff0-a,c.log) ·
[Run receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-opening-56b8cc49bff0-a,c.jsonl)

### Reader and Community round trips

`79e449e7ac048` overlaps the two native Reader closure observations.
They start after the chapter or contents assembly and retain individual
authority, exact publication comparisons and the established failure
precedence. The frontend tests hold the retained response while confirming
that the active request is already in flight and the page remains pending.
[Reader transport decision](reader-ancestry.md#closing-publication-observations)

```sh
cd apps/web
bun run test tests/hosted-book-navigation-timing.test.ts tests/hosted-book-reader.test.tsx
bun run test tests/hosted-book-reader.test.tsx --test-name-pattern 'a direct exact chapter explicitly reveals|Book reading display remains usable'
```

The fixed-source Web batch on B, `mxehq8dm-df037603` at
`93071330e5730`, passed 64 cases including all eight timing cases.
Two Reader view cases read the DOM while it still showed the opening
state. The run exited 1 after 1,517 assertions. An earlier attempt
staged from the moving branch and lost revision custody. The two
fixed-source commands each use a detached checkout with the pinned Bun
installation. `d7eb8ac93b6f7` waits for the rendered chapter in the
two affected tests. B `mxehypz5-4aca42d9` passed those two cases with 17
assertions on that revision. The 64 passing cases use the first receipt
and identical product source. The focused run took 1.77 seconds in Bun.
The host pressure gate accounted for 152 seconds of preparation, and
the Web runner started the shared dev server once.
[Fixed-source Web batch](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/web-reader-93071330e573.log) ·
[Focused Web rerun](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/web-reader-d7eb8ac93b6f.log)

`641503697b1fb` combines the Space opening head, carried Realm slot and
container binding in one statement. Full Space metadata is read only at
the closing cut. The carried Realm keeps its own current Access and ban
checks between the two Space checks. Closing retains its Space authority,
head and lifecycle comparisons and compares the exact Realm binding. This
keeps the current payload even when an account erasure redacts a revision
without changing its revision ID.
[Space read](../../../services/kernel/src/community/space-read.ts) ·
[Native redaction statement](../../../services/kernel/src/community/account-erasure-revisions-space.sql)

```sh
bash .temp/neon-performance-audit/neon-direct-batch/run-space-opening.sh 641503697b1fb68a5140a1bd9f05aaddc9eee839 a,c
bash .temp/neon-performance-audit/neon-direct-batch/run-space-http-only.sh 93071330e573076bcaa059b07399941e92f87b24 a,c
```

The first run on A, `mxehgzq1-11e1263d`, passed the mounted Realm
visibility case with 47 assertions. The Space HTTP fixture stopped
during mounting because it had no dedicated receipt key ring.
`93071330e5730` supplies the shared test key ring and leaves the Space
implementation identical. The focused rerun on C, `mxehp29c-5997eeb9`,
passed all three Space HTTP cases and 87 assertions. Its anonymous
request observed one combined opening and one full Space row read.
The runner enabled PostgreSQL fsync, synchronous commit and full-page
writes. The wrapper reused the SQL analysis cache and the Realm case's
existing receipt. It selected C when A's host-pressure gate paused.
[A Realm result and Space setup failure](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/space-opening-641503697b1f-a,c.log) ·
[C Space result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/space-opening-93071330e573-a,c.log) ·
[C native receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/space-opening-93071330e573-a,c.jsonl)

Web display Definitions cache the current pointer for 60 seconds
and retain validated immutable releases by digest. Ordinary Book
Search can start its native request before presentation Definitions.
Decline unconditional concurrent Search and facets. The ordinary
Search result carries current owner applicability and the Web app
uses it to select up to eight facet operands. `none` and `unknown`
exclude each affected facet class. A native facet refusal can
invalidate that same visit. The supported combined response would
derive the facet request after obtaining current applicability and
return the individual facet disposition in the original response.
Mixed Kernel capacity remains tracked in the single-A receipt.
[Display Definitions owner](../../../apps/web/src/subject/definitions.ts) ·
[Search facet dependency](../../../apps/web/src/search/search-application.ts)

#### Anonymous Global Subject subview

Revision `13dfce6160353` uses the existing canonical Overview read
for the same anonymous Global visit that loads a configured subview.
The admitted Overview feeds tabs, previews and the Book frame in the
same Web response. An obsolete address redirects before the named
read. The admitted named page and continuation still have their own
native read and must match the Subject and Context of the Overview.
Definition release lookup for page composition remains independent.
[Subject view contract](../../catalogue/reading.md#views)

B `mxfc6967-0278a619` ran five affected Web files at `13dfce6160353`.
Thirty of 36 cases passed. The first successful Global subview
reached its exact Book frame with a single server function and two
`pages:read` calls. The fixture then counted a legitimate catalogue
Definition request as another page request. `494b79eb790ed` corrects
that assertion and changes the stale source assertion to check that
the component observes its loader's exact Query. Both scoped reader
cases, the three Realm outcomes and the named-view lifetime case
passed on B. The grouped URL test hit a duplicate Vite startup.

C `mxfcfsas-791c5d48` tested `494b79eb790ed`. The fresh and stale-slug
Global Book cases both passed with 73 assertions across the four
selected cases. The fresh path made one server-function call and two
native page reads with no separate Subject or type-frame request.
The stale slug made one server-function call and one native page
read, preserving the destination view, query and fragment. The
remaining assertions in that run failed at an unchanged two-segment
Overview 404 case and a separate Recipe template expectation. The
broader Web suite and browser performance budget remain open.

```sh
cd apps/web
bun run test tests/subject-private-read-signals.test.ts tests/subject-page-read-lifetime.test.ts tests/subject-context.test.ts tests/subject-views.test.ts tests/subject-urls.test.ts
bun scripts/check-placement.ts -- bun scripts/isolated.ts --check-file bun test tests/subject-private-read-signals.test.ts tests/subject-views.test.ts tests/subject-urls.test.ts --test-name-pattern '^(the global Book subview reuses its public overview|each subject view is its own server-rendered URL|subject URLs use localized slugs)'
```

[B grouped Web results](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/web-subview/group.log) ·
[C focused Web results](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/web-subview/focused-c.log)

#### Subject purchase assets

Revision `739be91f0aacb` keeps the slot in the application shell and
loads the checkout implementation only when that slot renders.
The loading text uses the Subject view's locale. The existing private
region still waits for hydration and a prepared signed-in session.
The focused SSR case checked every locale, a signed-in cache, and
the absence of private HTML and offer reads. The isolated client case
verified the current credential, repeated transitions and an empty
terminal page. Both passed. Broader unfiltered purchase assertions
still include a checkout URL expectation that receives an order ID
and a view heading assertion covering the loading state.

C completed both production environments with the explicit Vite
entry. Client output contains an 89.88 kB Subject purchase chunk,
27.64 kB gzip. Server output contains a separate purchase chunk.
The wrapper's original bare `vite` command failed before compilation.
The explicit entry completed compilation in 73.073 seconds, then
the wrapper failed returning its old declared directories. The build
entry now declares the observed `apps/web/.cloudflare/output` tree.
The placement suite passed 25 cases with the new command and output
declaration. Its file still has three pre-existing unused names
reported by lint. The updated end-to-end artifact return is unverified.
The initial page's complete asset graph and hydration budget remain
open. The emitted chunk's size is a component measurement.

```sh
cd apps/web
bun run generate
bun test tests/subject-offers-read-admission.test.tsx
bun test tests/subject-purchase.test.ts --test-name-pattern 'the composed purchase slot'
bun scripts/check-placement.ts --returns apps/web/dist --returns apps/web/.wrangler -- node node_modules/vite/bin/vite.js build --config vite.config.ts
bun test scripts/check-placement.test.ts
```

[Client session case](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/web-root-purchase/read-admission.log) ·
[Localized SSR case](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/web-root-purchase/slot-ssr.log) ·
[Placement checks](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/web-root-purchase/placement.log) ·
[Compiled asset log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/web-root-purchase/build-vite-entry.log#L2043)


B `mxfr8ez1-1d7a496e` ran the production-like Chromium fixture at
`c697f0cbbb69b`. The isolated test passed one case with 75 assertions
and six fresh anonymous visits. It prebuilt both environments once
in 84.33 seconds. Home rendered twelve real Books and the Book
Library rendered the three expected released type identities. The
theme control worked on all six visits.

| Page | Visits | JS resources | JS response bodies | JS transferred | Median hydration | Median LCP |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Home | 3 | 243 | 1,980,244 B | 2,053,144 B | 11,943 ms | 1,424 ms |
| Book Library | 3 | 244 | 1,981,031 B | 2,054,231 B | 10,039 ms | 1,096 ms |

The 89,884-byte purchase chunk was absent from all six initial
loads. It compressed to 27,642 bytes with gzip and 25,571 bytes
with Brotli quality 5. Both pages missed the 250,000-byte and
250-ms targets in the uncompressed loopback preview. Deployed
compressed transfer and deployed latency remain unmeasured.
The eight largest requests were shared and totaled 994,051 bytes.
The client and Worker build warning identified three static imports
of the toast renderer. `90c5136ff15c1` uses the existing provider
and manager entry directly so the first notification can load the
renderer on demand. The focused composition case passed with 12
assertions. Browser saving and the initial notification remain for
the next combined production-like check. The shared Search shell
and common startup graph account for the next asset investigation.

B's initial direct wrapper `mxfqwr1a-9389aefb` lacked generated
locale inputs and stopped in Vite before the browser started.
The successful trusted check prepared Kernel SQL and Web messages
and routes before building. Separately `a3a1ed820f859` propagates
the focused Web selection context into placed stack commands.
Its local selection guard passed with eight assertions. The prior
A wrapper stopped before its tests after 469.52 seconds in host
pressure waits and provided no Web verdict.

```sh
bun scripts/check-run.ts --hosts <private-B-host-config> \
  --workspace <detached-candidate> --cwd . \
  --source-revision c697f0cbbb69b7536eff32e1ff2f1bf54b867bde \
  --env-file <private-fixture-env> -- \
  bun apps/web/scripts/check.ts --host tests/native/first-screen-asset-budget.host.test.ts
bun test --cwd packages/ui --dots tests/toast-composition.test.tsx -t '^one root supplies'
```

[Browser inputs, commands and measurements](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/first-screen-assets-final/README.md)


B repeated the six production-like browser visits at `930e4d73a5b01`
with the toast renderer and empty-query Recent entry deferred. The
build emitted `toast-BYgVIiAh.js` at 13.20 kB and
`recent-panel-Bqk2Q_Kd.js` at 14.39 kB. Both chunks and the purchase
chunk stayed out of all initial loads. On Home, opening the empty
search field loaded Recent while the input kept focus. Escape
closed the panel and preserved the Home URL. All six visits had
zero page errors or failed requests. The browser command passed
one case with 87 assertions. The focused source test checked
provider composition. The browser fixture did not trigger a
notification. The six selected header presenter and five isolated
session tests passed. The wider local presenter selection reported
35 passes and seven failures reproduced at `217137df7c9f7`.

| Page | Median JS bodies, earlier → current | Median JS transfer | Median hydration | Median LCP |
| --- | ---: | ---: | ---: | ---: |
| Home | 1,980,244 → 2,057,523 B | 2,053,144 → 2,130,423 B | 11,943 → 11,906 ms | 1,424 → 1,416 ms |
| Book Library | 1,981,031 → 2,057,860 B | 2,054,231 → 2,131,060 B | 10,039 → 10,065 ms | 1,096 → 1,092 ms |

The shared `shell-search` client module fell from about 62.60 to
51.45 kB. Total initial bodies increased by about 77 kB on both
routes. The two source revisions differ in other Web code, so this
measures the combined graph and leaves the net price of either
split unisolated. The current pages requested a 109,461-byte Inbox
chunk. `a653af15a6161` confines the Inbox page and response policy
to their route imports and keeps the common unread badge and
session bindings on the existing feature entry. The focused Inbox
selection passed 11 cases and 56 assertions. The resulting bundle
remains unmeasured. Both routes still miss the 250,000-byte and
250-ms budgets in this uncompressed desktop preview.

The remote run took 1,062.04 seconds, including 392.81 seconds of
dependency preparation and an 87.13-second production build. The
first local invocation exited before dispatch because its harness
changed during snapshot preparation. The successful invocation
used the fixed overlay and source revision below.

```sh
bash .temp/neon-performance-audit/first-screen-engagement/run.sh 930e4d73a5b01
bun test --cwd apps/web --dots tests/inbox-shell-port.test.ts tests/inbox-read.test.ts
```

[Six cold visits and the engagement check](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/first-screen-engagement/browser-b-930e4d73a5b01edb79161930071c9c4697be0347.log) ·
[Current browser medians](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/first-screen-engagement/summary.jsonl)

### Current identity in the Book keyword closing packet

`e90e2e517c3bf` confirms the stock rank's original singleton keyword
basis in the existing native keyword closing statement on FINAL.
Both checks used the same routed point and native decoder on the
same repeatable-read client. The packet requests and prices the
additional point only for the matching keyword. The live basis must
equal the one captured before scoring. Other windows and incomplete
packet coverage use the standalone point. The candidate, card, Source,
and physical generation guards retain their own observations.

In the 16 recorded distinct A first pages at width eight, the
standalone FINAL point averaged 0.83 ms and the interval through the
next packet submission averaged 1.32 ms. Eliminating the entire
interval represents at most 0.20 normal permits at 150 first pages
per second on that trace. The scoped acceptance is one standalone
point before rank and one combined point at FINAL, with the changed
singleton still refusing the response. The matched A mixed receipt
continues to establish the throughput baseline.
[Width-eight A trace](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-closing-packets/native-a.log) ·
[Native keyword closing reader](../../../services/kernel/src/semantic/search-relations.ts) ·
[Stock FINAL](../../../services/kernel/src/search/public-filter-consumer.ts)

```sh
bash .temp/neon-performance-audit/neon-direct-batch/run-book-keyword-close.sh e90e2e517c3bf4f330108796e6101958913cd262 a,c
```

C `mxeihu34-5eb6d037` passed the mounted Book journey and native
keyword projection in one isolated allocation, with 561 assertions
and zero reruns. A connected before the runner selected C under host
pressure. The mounted trace counted one standalone point and one
combined closing packet. The changed singleton in the closing
response returned HTTP 409 before disclosure. Exact first pages,
continuations, linked Detail, admission pressure, lost opening
acknowledgement, current withdrawal and physical generation
replacement all passed. The runner kept PostgreSQL durability and
the two publication owners active. `70da7c438eee9` narrows a test
operand in TypeScript and the tested production source is identical.
[C runtime output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-keyword-close-e90e2e517c3b-a,c.log) ·
[C receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-keyword-close-e90e2e517c3b-a,c.jsonl)

### Subject ready custody and ordinary transport

Ordinary Subject publication already returns its relay grant during
the bulk wait and keeps the committed dispatch for recovery. The
optional durable-ready path retains the full action earlier so it can
prove that the interrupted writer had never sent it. A new claimant
rechecks the physical target and current Source action before its
native claim. A changed action cancels the unsent intent. The A
interruption and terms-revision receipt covers this recovery boundary.
[Existing A recovery receipts](#subject-recovery-and-worker-restart-on-a) ·
[Ordinary transport accounting](indexing-and-relays.md#return-the-subject-grant-during-ordinary-bulk-transport)

Keep this option off the ordinary performance path. It repeats Source,
Listing and normalization work, adds a durable claim and uses separate
ACK retention and settlement where the stock fresh Book performs both
in one commit. Each path sends one bulk for an accepted singleton and
preserves exact ACK custody. Reconsider wider ready admission after a design can take the
original claim while reusing exact current owner evidence and the
combined settlement. Grade total occupied grant time and visible
checkpoint progress, including interruption and lost acknowledgement.
[Runner binding](../../../services/kernel/src/search/runner.ts) ·
[Writer claim and settlement](../../../services/kernel/src/search/writer-guard.ts)

Discovery remains a separate publication owner. `6aef64da5ecba`
overlaps the reverse-credit lookup with native key lookup, returns
the relay grant after the database read drains, and reacquires it
before using the engine result or advancing the source checkpoint.
The birth event and current Book kind describe the target. The lookup
also covers works in other homes, credits that retain an original
redirected ID, and projections present in the physical generation.
The current native key lookup covers only the Subject and its own
copy keys. Keep the reverse lookup until the publication owner has
an exact absence witness covering those other works. Keep the
session fence for non-birth writes until a transport split can retain
durable custody through erasure, generation replacement and unknown
replies.
[Reverse-credit evidence](indexing-and-relays.md#sharing-a-fresh-negative-reverse-credit-lookup) ·
[Discovery writer lease](../../../services/kernel/src/search/account-discovery.ts)

### Return a peer grant during grouped Discovery bulk

`e279c5b6abd66` lets a ready Discovery peer return its ordinary scheduler grant
while awaiting its individual acknowledgement from the shared native bulk. The
original dispatcher continues to send under its own grant. Each home retains the
session and original copy custody and a parked peer must reacquire its grant before
using the result. The group width and ready-turn boundary are unchanged.

C `mxge8227-3e76b91e` passed eight selected cases and 49 assertions across
four files in one durable native allocation. The scheduler test kept two original
checkpoints behind a held shared reply while another consumer used the returned
grant. Only the acknowledged original advanced after release. The same allocation
exercised late arrivals, refused or malformed bulk replies, physical replacement
and deferred refresh settlement. The receipt establishes release of a grant
during the held reply.
[C native output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/discovery-bulk-peer-grant/c-native.log) ·
[C receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/discovery-bulk-peer-grant/c-receipt.jsonl)

```sh
REMOTE_CHECK_RECEIPT_FD=3 REMOTE_CHECK_RECEIPT_NONCE=neon-discovery-bulk-peer-grant-c \
bun scripts/remote-check.ts --allowed-hosts c --bind-source --estimate-ms 300000 --max-ms 900000 . -- \
env KERNEL_CHECK_DURABLE_DATABASE=1 KERNEL_CHECK_CONCURRENCY=1 \
bun run --cwd services/kernel check --tests-only \
test/relays-order.test.ts test/search/discovery-book-dispatch.test.ts \
test/search/discovery-book-birth-cohort.test.ts test/search/discovery-projection-custody.test.ts -- \
--test-name-pattern '^a Discovery bulk waiting peer|^freeze four|^the ready turn|^exact successes, native conflicts|^lost, misplaced|^a replaced physical Book index|^deferred Book birth refresh'
```

### Recover grouped Discovery writes after process loss

C `mxgevypm-93372a16` passed 29 assertions on `7eba3ae02981a`.
Two signed Book creations supplied distinct original homes. A fixture aligned
their preparations on the same ready turn and let the native Discovery indexer
send one physical bulk. After OpenSearch applied both items, the fixture held the
reply outside the indexer. Both original copy attempts were still pending and
neither checkpoint had advanced. The original process received SIGKILL. A fresh
process read and replayed each original. Both copies settled, both checkpoints
covered their birth positions, and each physical document and Create receipt
matched its pre-interruption identity and content.

The first B run `mxgenq1s-217c4750` ended before the fault boundary due to missing
Search port composition in the fixture process. The corrected worker installs
the usual native bindings. The focused case uses the real indexer, durable
PostgreSQL and OpenSearch. It coordinates readiness in the test and covers the
single-copy Book cohort. Ordinary non-birth writes and releasing physical
custody during transport still require a stronger proof across erasure and
generation retirement.
[C native output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/discovery-bulk-interruption/c-native.log) · [C receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/discovery-bulk-interruption/c-receipt.jsonl) ·
[B fixture failure](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/discovery-bulk-interruption/b-native.log)

```sh
REMOTE_CHECK_RECEIPT_FD=3 REMOTE_CHECK_RECEIPT_NONCE=neon-discovery-bulk-interruption-c \
bun scripts/remote-check.ts --allowed-hosts c --bind-source --estimate-ms 260000 --max-ms 750000 . -- \
env KERNEL_CHECK_DURABLE_DATABASE=1 KERNEL_CHECK_CONCURRENCY=1 \
bun run --cwd services/kernel check --tests-only test/search/discovery-bulk-interruption.test.ts
```

### History positioning after the durable command fence

`688e1ff3831d3` records whether History's actual source-set or copy
association emitted a row with no position. On the ordinary Book
path, the receipt and outbox associations already have the native
position from the command fence. The command can skip the empty
two-update round trip. A staged Work locator supplies a null position
before that fence and still triggers both updates in the original
command. The source-set membership seal, receipt, outbox roles and
deferred Source checks remain in the durable transaction.
[History implementation](../../../services/kernel/src/history/adapters/record-source-set.ts)

```sh
bash .temp/neon-performance-audit/neon-direct-batch/run-history-position.sh 688e1ff3831d37166181373ad85d9cabefa46015 c
bash .temp/neon-performance-audit/neon-direct-batch/run-history-position-replay.sh 389481f4cb23be6f59992d0db239a661540b6ed8 c
```

C `mxej01f4-2948c7ad` passed three History cases with 36 assertions,
covering the staged Work position, per-event account roles and the
unsealed-source rollback. The mounted Book deadline case also passed.
The publication-and-replay case reached its positioned History rows
and failed an existing SQL assertion for a standalone label
initializer. The automatic rerun reproduced that assertion.
`389481f4cb23b` expects the installed fused initial label statement and
zero standalone initializer or lock calls. C `mxej5zkm-812c4f39` passed
the corrected case with 14 assertions. The mounted SQL trace found
zero History positioning statements, and the stored receipt and
outbox locators carried the exact committed position. The production
source is identical in the two C runs.
[First C batch](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/history-position-688e1ff3831d-c.log) ·
[Focused C rerun](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/history-position-389481f4cb23-c.log)

### Verify the initial-label Source seal in scoped History

`dc5cbde6c66df` moves the ordinary single-label Book's native Source
seal check into the existing scoped History write. Its original
associations require the same home, transaction, revision, sealed
state and PostgreSQL transaction ID. The command callback still
checks the original in-memory handle and identity. Page dependency
fallbacks, multiple labels and commands with agent identity History
keep the separate native verification. The exact receipt and event
scopes, native outbox position, immediate evaluation of deferred
constraints and independent COMMIT reply remain required.

The change removes one submitted query on the native initial-label
path. It leaves the whole Create procedure's one-to-two submission
target open. On the retained A baseline `8413080026903`, 44 of 51
traced Create deadlines spent their largest phase in the command
body. Median body time across those 51 was 887.28 ms. Those traces
cover timed-out attempts, so they provide neither a successful-route
latency estimate nor an isolated cost for the removed submission.

The isolated Kernel check pins `dc5cbde6c66df` and selects both
mounted test files under the same preparation and SQL snapshot.
C `mxgciyc7-e0c1dfc5` passed seven cases and 186 assertions with
zero reruns. The ordinary Book used the scoped History seal lookup
and no standalone check. The blocked Page and multi-label cases
used the separate check. The HTTP cases covered lost COMMIT
acknowledgement, known rollback, current parent authority after
waiting, deferred Source deadline rollback, native first-label
publication and single-permit replay and admission. PostgreSQL
reported `fsync`, `synchronous_commit` and `full_page_writes` on.
All 2,523 SQL analyses were reused. The command took 129.885
seconds. This selection did not run the compiler, the full
mounted search stack or the fixed-arrival single-A workload.

```sh
bun scripts/remote-check.ts --allowed-hosts c --bind-source --estimate-ms 450000 --max-ms 1000000 . -- \
  env KERNEL_CHECK_DURABLE_DATABASE=1 KERNEL_CHECK_CONCURRENCY=1 bun run --cwd services/kernel check --tests-only \
  test/semantic/book-canonical-birth.test.ts test/semantic/subjects-http.test.ts -- --test-name-pattern \
  'authored Book birth|ordinary Subject POST reports|queued creation checks|exhausts its deadline inside a deferred source check|publishes its first label on its original locked point|its replay spend once'
```

[C native output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-scoped-seal/c-native.log) ·
[C exact source receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-scoped-seal/c-receipt.jsonl)

### Batch the initial Page for a Book with statements

The standard mixed Create includes a label, a keyword relation and a
word-count statement. Its ordinary Page path used one initialization,
three change inserts, three component writes, three dependency reads,
one owner delta install and one publication update. The single-label
native routine covers a different request shape.

`2673849a234fc` and `b908b87fa8573` keep the initialized publication
point and submit the new components, ordered changes, dependency rows
and final point together. The initialized point remains held. The
batch requires its exact empty state and no earlier native changes,
components or dependency rows for that Subject. The general transition
path still handles an existing point or prior intent. A hidden related
target still records its dependency. The outbox emits the same owner
key, version, time, event ID and position agreement through the
existing event envelope. Only the related identity is read for this
Page proof. Labels are outside its input.

The isolated PostgreSQL 19 comparison used the installed schema
definitions and the actual owner statements. Its two arms produced
identical publication, change, component and dependency rows for two
visible fields and one hidden relation. Both retained two publication
writes, including both canonical generation advances. A point with
existing native data refused the batch.

The whole request still charges an accepted attempt independently of
business rollback. A contended home can finish a current, receipt-only
transaction, miss the exact receipt, wait, and then reauthorize on a
fresh writer snapshot. The writer still records the native outbox
position, checks its deferred effects and awaits durable COMMIT. These
boundaries constrain further wire consolidation on both ordinary
Create and replay.

The first C check was cancelled after the isolated Reylo invocation
identified a repeated named timestamp binding. PostgreSQL had accepted
the same SQL with literal bindings. The corrected statement shares one
binding inside the statement, and both the native parity comparison
and isolated Reylo generation passed before a new C check was launched.
[Page parity and trigger count](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-initial-page-batch/parity-result.log) ·
[Disposable parity command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-initial-page-batch/run-page-parity.sh) ·
[Native SQL generation](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-initial-page-batch/reylo-test.log) ·
[Original C cancellation](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-initial-page-batch/binding-preflight/native-c.log) ·
[Selected C command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-initial-page-batch/run-c.sh)

C `mxj5482b-90f000d5` verified the corrected source
`b908b87fa8573424317bcfb41fa6373637cf2c9b` and passed all three
selected files with 675 assertions and zero reruns. The mounted
birth case exercised the standard label, keyword and word-count
payload. The fresh Page used the initialization and one grouped
write. The preexisting-dependency control kept all three individual
change writes and emitted the prior edge removal. Both persisted
the ordered changes and the exact current owner event, and replay
left the original Page intact. The HTTP checks also covered a
contended home with revoked authority, commit acknowledgement
and the deferred Source rollback. The mounted Book journey exercised
exact first and retained pages, withdrawal, both publishers and
recovery, with all three PostgreSQL durability settings on.

The corrected run analyzed one changed SQL file and reused the
other 2,523 analyses. Its native command took 436.327 seconds.
The 12-to-two reduction covers Page persistence for the qualifying
three-component birth. Fixed-arrival capacity on this source remains
unmeasured.
[Combined C native output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-initial-page-batch/native-c.log) ·
[Exact source and terminal receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-initial-page-batch/native-c.jsonl)

### Combine Book Source allocation and History verification

`628936a9c1c6e` extends the existing native Subject and initial
revision routine to allocate the Source set for eligible ordinary
Book births with multiple labels or statements. Target type and
account-agent checks still precede birth. The native routine
checks the route-derived home. The transaction registers the
returned Source locator before constructing document and fact
membership. An actual staged Follows reservation or an incomplete
native single-label profile uses separate allocation. Generic
and imported creation keep their existing paths.

The ordinary Book's scoped History write checks the same native
seal, original transaction, revision and backend transaction
ID when it associates the receipt and outbox artifacts. The
Source callback still validates its handle and in-memory seal.
The Agent Identity path retains its separate native guard.
The Source seal operation, command fence, deferred checks and
durable commit remain independent. Two database submissions
can be removed from an eligible multi-component Book Create.

`0f7e1c971b50e` extends the existing mounted Book case with
a fault that leaves the native Source set unsealed. It requires
the scoped History statement to fail before deferred validation
or COMMIT. The case also verifies rollback, successful retry
with the same key and exact replay. The positive controls
check Source membership, receipt and outbox positions, and
both initial Page paths. An independent source review checked
the receipt/History requirement and the pre-birth Source
ordering.

C `mxj7sega-a52887ed` passed seven selected cases with 225
assertions and zero reruns at `0f7e1c971b50eb9b2049ecd0167c4671c932704f`.
The three-component birth used one combined Subject, initial
revision and Source allocation, one seal operation and one
scoped History write. The native trace recorded zero separate
allocation and verification submissions. The injected unsealed
case failed in the History adapter. That backend rolled back
before deferred validation or COMMIT. The same key then
created the Book once and replayed the original response.
The remaining cases covered a contended home and current
permission, a deferred deadline rollback, lost acknowledgement,
quantity replay and replay after a release change.

PostgreSQL reported all three durability settings on. The
selected compiler, lint and format scope returned zero. The
compiler reported broader pre-existing diagnostics outside
the selected files. The native command took 134.26 seconds,
including 31.45 seconds in the compiler, and reused all
2,524 SQL analyses. The fixed-arrival C mix at `21314d3333cd5`
predates this change.
[Focused command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-source-birth-history/run-c.sh) ·
[Native output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-source-birth-history/native-c.log) ·
[Exact source and completion receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-source-birth-history/native-c.jsonl)

### Single-A mix after Search opening and closing changes

```sh
bash .temp/neon-performance-audit/neon-direct-batch/mixed-97a42332f897/run-a.sh 97a42332f8977e292474980e1f52922e1be5616b
```

A `mxeitt8x-154ab803` exited 0 with 66 assertions. All eight harness
inputs match `mxef387o-5db2b1ba`. Both runs used one listener, 32
normal permits, 40 data connections, PostgreSQL fsync, synchronous
commit, full-page writes and both publication owners. The two
restored runs generated distinct actor and Subject IDs. The latest
candidate includes the combined Search opening and keyword closing
changes, and precedes the History change.

| Original operation | Offered/s | Prior correct/s | Latest correct/s | Latest failed | Late correct | Unissued | Successful HTTP p95, ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Exact Detail | 750 | 75.35 | 56.60 | 13,842 | 26 | 0 | 878.15 |
| Exact two-page Book Search and linked Detail | 150 | 5.65 | 2.65 | 2,924 | 23 | 0 | 3,099.25 |
| Durable Book Create | 100 | 1.30 | 0.80 | 1,982 | 2 | 0 | 1,993.15 |

None of the three routes reached the 95 percent timely-correct
threshold in either run, so their scheduled-arrival p95 and p99
remain unavailable. All 20,000 scheduled originals were issued and
settled. Aggregate timely throughput fell from 82.30 to 60.05/s.
Search's first-page Normal queue-full count rose from 2,695 to 2,746
of 3,000. It returned 105 exact first pages, 77 exact continuations
and 76 exact linked Details through drain.

Both owner queues had zero pending positions and no oldest pending
item before offer, at client drain and after observation. All 18
acknowledged Creates, including two that completed after cutoff,
were present in both physical indexes. The original HTTP 201
replayed exactly. All 75 tracked stock ranks had retired their
physical PITs at drain. Both indexes covered the 24 seed Books
266.05 seconds after publisher boot.

The Detail grouping code is identical across the two revisions.
Inside the offer window, median committed group elapsed time rose
from 125 to 174 ms at width two, 159 to 238.5 ms at width three, and
207 to 310 ms at width four. All Detail failures were overloads.
The longer held work coincides with fewer admissions across the
shared queue. The regression is measured. Its attribution to a
Search change or to run conditions remains open. A same-seed A
comparison should isolate the Search serving changes and measure
Detail group elapsed time and Search's first-page permit time in
both arms. The comparison here supports no rollout capacity credit.
[Identical runner inputs](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/mixed-97a42332f897/mixed-input-match.log) ·
[A grade](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/mixed-97a42332f897/mixed-grade.json) ·
[A log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/mixed-97a42332f897/mixed-native-a.log) ·
[A receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/mixed-97a42332f897/mixed-remote-a.jsonl)

### Original identity guard on the Book insert

The ordinary authorized single-label Book declares one new original
and has no statement targets. `b9020d30920d6` checks that original in
its native insert. A visible unverified agent belonging to another
account refuses the insert and surfaces the same domain error. The
Subject and privacy records are still created together for an
accepted birth. Related statement targets, multi-label cases and
callers outside the native creation declaration use the existing
type and agent admission.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/run-book-insert-guard.sh b9020d30920d6aa42c119bf9d14730214ca78ab9 c
```

C `mxejkjhv-70f6be86` passed both native cases with 73 assertions and
zero reruns. The mounted trace counted zero standalone type and agent
reads on eligible Book births and one on the multi-label control.
The test with a creation declaration for another account's unverified
agent returned the original write denial. Related-agent policy,
initial publication, immutable Source membership and native erasure
associations passed in the same isolated durability-enabled allocation.
[C log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-insert-guard-b9020d30920d-c.log) ·
[C receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-insert-guard-b9020d30920d-c.jsonl)

Neon's proposed single History seal hold needs two boundaries. The
command already deduplicates account keys across its receipt and events
and holds them in a stable order before business writes. The locator
trigger checks the actual stored account key and also covers native and
deferred producers that do not use that declaration. Keep the early hold
and the locator check. The existing-row branch of the locator trigger
can take the same `FOR SHARE` directly, using the conflict-safe insert
and a fresh lock read only for a missing key. A narrow trial would need
to preserve sealed-key refusal and concurrent first insertion and seal
ordering before claiming a saving.
[Command declaration](../../../services/kernel/src/history/adapters/record.ts#L83) ·
[Locator guard](../../../services/kernel/db/schema.sql#L1225)

### Same-seed A comparison of the Search path

```sh
bash .temp/neon-performance-audit/neon-direct-batch/same-seed-a/run-a.sh 77b0409a7d9e4 97a42332f8977
python3 .temp/neon-performance-audit/neon-direct-batch/same-seed-a/compare.py
```

The control uses the Search serving sources from `77b0409a7d9e4`. The
candidate uses `97a42332f8977`. The harness verifies the SHA-256 of the
11 changed Search serving files before each boot and leaves the remaining
source fixed. The Community Space change, later History positioning,
and Book insert guard are outside the comparison. Each arm restores the
same database dump into an isolated database and builds its own physical
Subject and Discovery indexes with the ordinary publishers. Each offers 20,000
originals with one listener, 32 normal permits and 40 data connections.
Both arms verify the exact Detail roster and exercise durable Create and
replay. Search permit traces count occupied intervals from acquisition
through release, including failed work after admission. The trace excludes
time awaiting a permit.

A `mxejfy24-67e2e342` passed with 155 assertions and zero reruns. Both
arms matched the same 24 Books, 100 identities and exact journey
reference. Both issued and settled all 20,000 scheduled originals.

| Original operation | Offered/s | Control correct/s | Candidate correct/s | Failed, control / candidate | Late correct, control / candidate | Unissued, control / candidate |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Exact Detail | 750 | 65.50 | 66.75 | 13,669 / 13,630 | 21 / 35 | 0 / 0 |
| Two-page Book Search and exact linked Detail | 150 | 3.60 | 3.30 | 2,903 / 2,916 | 25 / 18 | 0 / 0 |
| Durable Book Create | 100 | 1.20 | 1.05 | 1,974 / 1,976 | 2 / 3 | 0 / 0 |

Scheduled-arrival p95 and p99 are unavailable for every arm and route
because fewer than 95 percent of originals completed correctly by cutoff.
Successful HTTP p95 was 741.00/2,906.80/1,871.50 ms on the control and
714.10/2,858.35/1,863.25 ms on the candidate, in Detail, Search and
Create order. Subject and Discovery each had zero pending positions
and no oldest pending item before offer, at client drain and after
observation in both arms. Both physical indexes covered all 26 control
and 24 candidate acknowledged Creates, including the late successes.
The original HTTP 201 replay matched exactly in each arm.

Aggregate timely goodput moved from 70.30 to 71.10/s. The earlier two
independently seeded runs had fallen from 82.30 to 60.05/s. Search fell from
3.60 to 3.30/s. First-page normal queue refusals rose from 2,693 to 2,727
of 3,000. Exact results through drain went from 148/100/97 to 126/86/84
across first page, continuation and Detail. The first-page traces cost
1,052.19 and 1,046.57 normal permit-ms per exact first page through drain.
Both arms spent about the same amount of held admission per exact page.
Median committed Detail groups at widths two, three and four moved from
141/177/260 to 149/195/224.5 ms. The run ordered the control before the
candidate and provides one observation per arm.

The Search changes earn no capacity credit. At 150 Search journeys/s,
32 permits alone give roughly 213 permit-ms per journey even if Search
uses the entire lane. At the observed charge, first pages would consume
about 157 concurrent permits on their own. Prioritize the audit's Q3
native fusion using the existing set-oriented Book reads. Execute
matching members' common opening and owner verification once per funded
group. Keep each original's current Access and Source binding, deadline,
and independently consumable continuation. Measure exact first-page yield
and held permit time at the same cap before a new full mix.
[Book read composition](../../../services/kernel/src/search/composed-book-reads.ts) ·
[Paired grades](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/same-seed-a/comparison.json) ·
[A log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/same-seed-a/pair-a.log) ·
[A receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/same-seed-a/pair-a.jsonl)

The earlier 797.2 exact Detail reads/s came from a 1.8-second warm
local Detail-only window. The registered 85.15 correct Search replies/s
ran on A at 150 offered/s with Search as the foreground workload.
The 750/150/100 capacity contract scores the concurrent mix and requires
the complete Search journey, including the continuation and exact linked Detail.
[Detail-only receipt](public-detail-batching.md#four-local-http-pools) ·
[Search-only receipt](single-a-work-bounds.md#how-much-work-must-the-ordinary-ranked-search-path-remove)

### Native opening for retained Book ranks

`3d5225df5e12b` with the row-alias correction in `b136d7f37fc49` reads
the retained stock rank, current singleton keyword evidence and bound Source parent in one statement on the
existing repeatable-read snapshot. A retained continuation and the
first borrower of a closed HTTP group use the composed statement.
Eligible later borrowers reuse the same request-local opening. Each
borrower still validates its own durable member, current keyword,
Source and disclosure before a response can leave FINAL. When the
embedded identity cannot attest a direct terminal, the ordinary
owner reader completes the proof on the same snapshot.

The earlier width-eight identical cohort issued seven stock-rank
FINAL statements, which took 66 to 69 ms of submitted SQL per cohort.
Those repeated reads include each member and the live copy cut.
Reusing one member's closing output on a later snapshot would lose the
current withdrawal proof. A shared closing snapshot would require all
live members to reach the same close before individual publication.
The opening change preserves the existing FINAL sequence. Its saving
is two dependent exchanges on each direct retained opening, with one
extra owner read on a fallback. It supplies no mixed capacity result.
[Earlier cohort trace](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-closing-packets/grade.json) ·
[Borrower and continuation reader](../../../services/kernel/src/search/book-rank-window-reader.ts)

```sh
bash .temp/neon-performance-audit/neon-direct-batch/book-stock-opening/run.sh 3d5225df5e12b c
bash .temp/neon-performance-audit/neon-direct-batch/book-stock-opening/run.sh b136d7f37fc49 a,c mounted-only
```

C `mxekehku-a2ea8394` passed the 14 reader cases with 90 assertions.
The mounted case reached the paid rank, then both borrowers fell back to
new openings. The unqualified SQL alias `parent` resolved to the text
column of the same name. An isolated PostgreSQL check reproduced SQLSTATE
`42883` and verified that `binding_row` selects the complete record.
The focused mounted run changes only the alias and reuses the reader
receipt. Full local TypeScript checking could not complete because the
checkout lacks generated modules including SQL declarations.
[First C run](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-stock-opening/native-3d5225df5e12-c.log)

A `mxekn5qi-232654e3` passed the mounted case at
`b136d7f37fc49` with 372 assertions and zero reruns. The three exact
first pages used one normal grant after the blocker, with one retained
opening, zero standalone retained parent queries, and two borrower
FINAL statements. The retained query took 20.70 ms and the group held its
permit for 361.64 ms over 150 traced SQL exchanges. This is one mounted
group. Its timing has no matched control. The mounted case verified each
continuation, the linked Detail, lost commit handling, replay, index
replacement and current withdrawal. Scoped lint and formatting passed.
Keep the full A mixed score on the previous pinned revision until the
serving path receives a materially different capacity candidate.
[Group trace grade](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-stock-opening/group-grade.json) ·
[Mounted A result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-stock-opening/native-b136d7f37fc4-a,c.log) ·
[A receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-stock-opening/native-b136d7f37fc4-a,c.jsonl)

### Shared retained-rank FINAL

`2a3b44e6b97cb` lets borrowers of the same stable, retained stock rank
prepare their own candidate and presentation inputs before starting their
closing transaction. The group keeps one admitted permit. A borrower
awaits the close with no checked-out FINAL client. The first provisional
opening can be reused only by the already enrolled, exact rank roster.

The closing snapshot observes the common rank, singleton keyword and
Source parent once, using the latest member deadline for the retained
rank expiry and the earliest deadline for the transaction budget.
PostgreSQL checks each exact encoded member against the stored roster.
The request's own Access, Source anchors and presentation checks run in
its original context on that same client. The group settles after the
transaction completes. The scheduler checks every original's deadline
again before its independent response can leave. If the group proof
refuses, each remaining live original follows its independent close.

The healthy mounted case has the same three first pages and independent
continuations as the previous two-close receipt. It requires one
retained opening, one shared close and both durable roster entries.
The scheduler cases hold transaction settlement and cover refusal and
request-local checks in the same native allocation. A single mounted
group can establish the SQL count and checkout change. Mixed capacity
and distinct-query gains require their own receipts.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/book-stock-shared-final/run.sh 2a3b44e6b97cb a,c all
```

C `mxel6eer-c4d73ead` completed all three files with 20 tests, 508
assertions and zero reruns. The scheduler released no borrower before
settlement and sent both to independent FINAL after a shared refusal.
The mounted group produced three exact first pages and verified their
independent continuations. Its SQL trace recorded one paid opening,
one retained-rank opening and one common retained-rank FINAL for two
members. The group held one permit for 309.26 ms over 147 SQL exchanges.
Its three current exposure checks and six candidate-content statements
still ran. The withdrawal, lost acknowledgement, durable replay and
Discovery replacement checks passed in the same fixture. Scoped lint
and format passed. The local project typecheck still lacks generated
modules. The mounted trace gives a statement and custody comparison.
The prior 361.64 ms timing is from a different host.
[Group grade](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-stock-shared-final/group-grade.json) ·
[Mounted log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-stock-shared-final/native-2a3b44e6b97c-a,c.log) ·
[Run receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-stock-shared-final/native-2a3b44e6b97c-a,c.jsonl)

### Retained Book opening and FINAL mixed comparison

The control pins `cb57665c6aaa7` and the candidate pins `2beb5dc65b12a`.
The three changed Search files cover the fused opening, the coordinated
borrower finish and the native roster proof. Each arm restores the same
24 Books and 100 actor credentials, then uses one listener, 32 normal
permits, 40 data connections and both ordinary publication owners. The
20-second schedule offers 750 exact Detail, 150 exact two-page Search
journeys with linked Detail and 100 durable Creates per second.
Sources and instrumentation are checked by SHA-256 in both variants.
The permit observer records the existing job object, preserving permit
reuse by Access during independent fallback. The candidate trace counts
attempted and committed shared close batches and participants.

The capacity decision uses timely exact journeys, occupied first-page
permit time per exact first page, the Detail and Create rates, and both
publication queues. The fixture requires exact references, durable
acknowledgements in both physical indexes and exact replay.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/retained-final-mix/run-a.sh cb57665c6aaa7 2beb5dc65b12a
python3 .temp/neon-performance-audit/neon-direct-batch/retained-final-mix/compare.py
```

A `mxelnkf6-0f142317` exited 0 with 160 assertions and zero reruns.
Both arms issued and settled all 20,000 scheduled originals and
matched the exact catalogue, actor and Search reference. The runner
reconnected to the same allocation and recovered its command output.

| Original operation | Offered/s | Control correct/s | Candidate correct/s | Failed, control / candidate | Late correct, control / candidate | Unissued, control / candidate |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Exact Detail | 750 | 69.75 | 78.40 | 13,572 / 13,397 | 33 / 35 | 0 / 0 |
| Two-page Book Search and exact linked Detail | 150 | 0.75 | 2.70 | 2,970 / 2,935 | 15 / 11 | 0 / 0 |
| Durable Book Create | 100 | 0.95 | 1.15 | 1,979 / 1,974 | 2 / 3 | 0 / 0 |

Scheduled-arrival p95 and p99 remain unavailable for every route because
fewer than 95 percent completed correctly by cutoff. Successful HTTP p95
was 764.30/2,858.05/1,909.00 ms in control and 649.00/2,535.40/1,944.50 ms
in the candidate, in Detail, Search and Create order. All 21 control and
26 candidate acknowledged Creates reached both physical indexes. The
original HTTP 201 replay matched exactly in each arm.

| Sample | Control Subject pending / oldest, ms | Control Discovery pending / oldest, ms | Candidate Subject pending / oldest, ms | Candidate Discovery pending / oldest, ms |
| --- | --- | --- | --- | --- |
| Before offer | 0 / empty | 0 / empty | 2 / 84.37 | 2 / 84.37 |
| Client drain | 1 / 36.03 | 2 / 53.98 | 2 / 136.25 | 2 / 136.25 |
| After observation | 0 / empty | 0 / empty | 0 / empty | 0 / empty |

Aggregate timely goodput rose from 71.45 to 82.25/s. Search normal entry
refusals moved from 2,729 to 2,721 of 3,000 and exact first pages through
drain rose from 81 to 134. Exact continuations and linked Details were
32/30 in control and 67/65 in the candidate. Held first-page normal
permit time was 1,921.66 and 1,197.92 ms per exact first page, including
failed admitted work. The candidate attempted three shared closes for
seven borrowers. Each attempt fell back to independent FINAL and no
shared close committed in the mixed window. The receipt gives no
throughput credit to shared FINAL. Same-width Detail group medians also
changed from 157/197/239.5 to 132/173.5/225 ms at widths two, three and
four with identical Detail source. This single ordered pair gives
directional evidence for the candidate as a whole. Individual savings
and the 750/150/100 capacity floors remain open.

The candidate retained 102 stock ranks at client drain. Thirty-seven
enrolled three or more originals, but only three reached a shared close
attempt. The trace records the refusal outcome and duration without an
error class. The branch withdraws the shared FINAL experiment and keeps
the one-exchange retained opening with each borrower's independent
current close. The Search source and tests match `9ed5230d49398`, whose
mounted receipt is recorded above. Reopen shared closing when a bounded
probe identifies the refusal cause and shows committed cohorts in the
mixed offer. More per-original work can be removed on exact Detail by
projecting its singleton related Subject on the existing visible-label
snapshot. The eligible case needs an exact active home, a current
anonymous Access decision, a direct non-CreativeWork type and an empty
image slot. Planned media, redirects and independent Source fences keep
the ordinary owner reads.
[Comparison](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/retained-final-mix/comparison.json) ·
[A log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/retained-final-mix/pair-a.log) ·
[A receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/retained-final-mix/pair-a.jsonl)

The earlier candidate in `mxejfy24-67e2e342` refused 1,818 of 2,000
Creates during the Normal capacity preflight, 119 at the Normal lane
entry limit and six by displacement from that lane. The current
candidate refused 1,806 at the same preflight. Extending the bearer
waiting limit leaves the saturated Normal lane in place.
[Earlier same-seed A comparison](#same-seed-a-comparison-of-the-search-path)

### History seal acquisition in one native exchange

`4f45166d5e980` acquires an existing account seal with `FOR SHARE` or
inserts and owns the missing row in one statement. Every declared
account still uses the same ordered key and refusal for a sealed row.
If a competing insert conflicts without appearing in the statement
snapshot, the next statement takes the same SHARE hold on the winner.
The locator trigger still validates each actual stored account key.

An isolated PostgreSQL run executed the exact statement for new, open
and sealed rows. A second session held a newly inserted sealed row
across the producer's statement snapshot. The producer blocked on the
conflict and its next statement locked the committed sealed row.
[Local concurrency result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/history-guard-local.log)

```sh
bash .temp/neon-performance-audit/neon-direct-batch/run-history-guard.sh 4f45166d5e980 c
bash .temp/neon-performance-audit/neon-direct-batch/run-history-guard.sh 4f45166d5e980 c current
```

C `mxeltg9y-3411deea` passed the mounted Book birth case with 67
assertions. The older custody fixture stopped in setup because it still
looked for the `preference_history` module. The focused C run
`mxelxmxp-5f462258` passed the three current History cases with 36
assertions, verifying the real Source set, per-event account roles and
rollback on a sealed account. It reused the passing Book receipt.
The History revision follows both pins of the A Search comparison.
[Mounted Book result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/history-guard-4f45166d5e98-c.log) ·
[Current History result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/history-guard-4f45166d5e98-c-current.log)

### Coverless related labels in anonymous Book Detail

`7dc529c00eba2` extends the existing singleton related-label and
Definitions read with an exact active home, an empty routed image slot,
and the native Access observation from the same snapshot. A visible
direct Subject whose active type is outside CreativeWork now uses that
observation to return the original labels, exact `type` and `types`,
and `cover: null`. The related response consumes those fields.
Image candidates, CreativeWork representatives, redirects and callers
without the anonymous native Access capability use the ordinary
Summary projection. The earlier current foreign-target and final
imported Source checks keep their independent cuts.

The mounted Detail case checks the related packet in the native trace
and expects zero standalone Summary, Access-formula and partition reads
in that related snapshot. The same case exercises an authenticated
fallback and hides the related Subject after the holder observation.
The co-scheduled native import cases cover support withdrawal and
partially covered revisions. This selection measures dispatch and
correctness on the normal entry point.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/run-detail.sh 7dc529c00eba2 a,c
bash .temp/neon-performance-audit/neon-direct-batch/run-detail-coverless-probe.sh 7dc529c00eba2 a,c
bash .temp/neon-performance-audit/neon-direct-batch/run-detail-linked.sh 64e7915a428bd a,c
```

A `mxemjf7e-f60783ee` passed both import cases with 95 assertions.
Its mounted case still dispatched the ordinary Summary. C
`mxemr18p-596b9145` reached the same fallback. The shared test Access
observer copies the read-decision handle without transferring its native
anonymous capability. The focused fixture uses the production Access
factory directly with its test credentials in `64e7915a428bd`.
The production source remained identical across these runs.

A `mxemyfpp-9c9f3a79` passed the focused mounted case with 56 assertions
and zero reruns. The native label packet dispatched, the related read
used zero standalone Summary, permission-formula or partition queries,
and the authenticated request produced the same related presentation
through its Summary path. The related withdrawal after the holder read
was withheld. The import receipt remains valid for the identical
production revision. Scoped format and lint passed. Full local
typechecking still needs generated SQL declarations. The statement
count is qualified. The subsequent mixed pair measures path uptake.
[First A result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/detail-7dc529c00eba-a,c.log) ·
[C diagnostic](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/detail-probe-7dc529c00eba-a,c.log) ·
[Mounted A result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/detail-64e7915a428b-a,c.log) ·
[A receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/detail-64e7915a428b-a,c.jsonl)

### Native validation byte accounting

`edb8ac1c404e2` reuses the exact tagged byte counter for the cold
Subject publisher's metered current-home comparison. It charges the
same SQL, parameter and response bytes and avoids allocating the
tagged tree and its JSON. A 128-home sample charged 38,519 parameter
and response bytes in both implementations. The median Bun time
over seven alternating pairs fell from 154.49 to 76.06 microseconds
per sample. This comparison measures only byte accounting.

C `mxencdua-6455198f` passed 15 tests and 215 assertions on
`edb8ac1c404e2`, including exact tagged byte parity, generation
publication and replay of a changed occupied home. Zero reruns.
Those cases missed the fenced validation branch, where the counter
had no import. A `mxeo5h07-331fb4a7` reproduced the resulting
`ReferenceError` in `compareHomes` during the mounted worker's cold
Subject publication. `9604d80686cc2` binds the counter and passes
the scoped undefined-name check. The earlier C results establish
the byte calculation and the exercised paths at that revision.

```sh
bun scripts/remote-check.ts --allowed-hosts c --bind-source --estimate-ms 250000 --max-ms 720000 . -- \
  bun run --cwd services/kernel check --tests-only test/search/public-filter-state-bytes.test.ts test/search/generation-publication.test.ts
```

[Bun timings](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-partial-mix/native-meter-bun.json) ·
[Native tests](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-partial-mix/native-meter-c.log) ·
[C receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-partial-mix/native-meter-c.jsonl) ·
[Cold Subject worker failure](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/retained-final-keyword/native.log)

### Current direct changes under matched A load

`c606a9a0fa257` combines the retained Book rank opening, the History
seal exchange and the coverless Detail related projection against
`cb57665c6aaa7`. The abandoned shared FINAL is absent from both arms.
The candidate runs first. Both arms restore the same 24 Books and
100 actor credentials. They use one CLI listener, 32 normal permits,
40 data connections, PostgreSQL durability and both ordinary
publishers. The 20-second schedule offers 750 exact Detail reads,
150 two-page Search journeys with linked Detail and 100 durable Creates
per second. The runner verifies serving files for both pinned variants.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/current-partial-mix/run-a.sh cb57665c6aaa7 c606a9a0fa257
python3 .temp/neon-performance-audit/neon-direct-batch/current-partial-mix/compare.py
```

A `mxen71k2-728bba6f` exited 0 with 137 assertions and zero file reruns.
The candidate's initial setup reference returned HTTP 503. The fixture
retried before the offer and verified the same complete exact reference
as the control. Both arms dispatched and settled all 20,000 originals.

| Original | Offered/s | Timely correct/s, control / candidate | Failed, control / candidate | Late correct, control / candidate | Unissued, control / candidate | Successful HTTP p95, control / candidate (ms) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Exact Detail | 750 | 58.50 / 62.60 | 13,800 / 13,717 | 30 / 31 | 0 / 0 | 830.05 / 781.00 |
| Two-page Book Search with exact linked Detail | 150 | 2.85 / 3.05 | 2,920 / 2,927 | 23 / 12 | 0 / 0 | 3,053.05 / 3,116.60 |
| Durable Book Create | 100 | 0.85 / 1.00 | 1,982 / 1,977 | 1 / 3 | 0 / 0 | 1,912.35 / 1,955.00 |

Scheduled-arrival p95 and p99 are unavailable for every route because
fewer than 95 percent completed correctly by cutoff. The successful
HTTP p95 columns measure only successful requests. All 18 control and
23 candidate acknowledged Creates reached both physical indexes. Both
exact replays returned the original HTTP 201. Each Subject and Discovery
queue had zero pending positions and no oldest pending age at all three
samples, before offer, at client drain and after observation. Those
queue samples cover the accepted Create rate in this mix.

The aggregate timely rate rose from 62.20 to 66.65/s in this pair.
Control submitted 1,280 standalone related summaries during the
measurement. Candidate made 1,356 coverless related projections and
zero standalone related-summary submissions. The result establishes
uptake of the narrower Detail path. The pair gives only directional
throughput evidence for the combined build. The separately qualified
native validation meter landed after the pinned candidate.

The normal entry queue refused 2,729 of the 3,000 Search first pages
in each arm. Control and candidate had 115 and 109 exact first pages
through drain. The candidate therefore could have completed at most
5.45 journeys/s if every accepted exact first page had completed the
remaining steps. Held first-page permit time per exact first page
increased from 1,217.79 to 1,330.38 ms, including failed admitted work.
Search acceptance still depends on reducing the current first-page
native work per exact result at the same admission bounds. Further
changes should demonstrate savings in occupied permit time and more
exact first pages before a repeat at full mixed offer. The reclaimed
Detail statements and lower Create amplification have their own
qualification. The mixed target remains open for all three routes.

In the candidate, 40 of 135 completed first-page permit intervals
lasted at least 1,800 ms and accounted for 77,652.06 of 145,011.62
held milliseconds (53.55%). In control, 41 of 113 intervals accounted
for 80,250.81 of 140,046.12 ms (57.30%). The observations through
client drain include whole group permits and lack per-member stage
and result attribution. A warm width-eight trace cannot explain this
tail. A targeted competing-load probe should link each of these long
intervals to its current native stage and terminal outcome before
changing the queue or repeating the full offer.

[Verified revisions and SHA-256](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-partial-mix/variants.json) ·
[Complete comparison and queue grades](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-partial-mix/comparison.json) ·
[Native run output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-partial-mix/pair-a.log) ·
[A receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-partial-mix/pair-a.jsonl)

### Current singleton tag proof at ranked Book FINAL

`daa9a19aef325` lends the rank reader's verified current singleton tag
basis to the keyword close on the same FINAL client. For that tag the
keyword packet already has current identity evidence, so PostgreSQL
skips repeating the identity point when it verifies negative keyword
witnesses. The packet still reads current relation owners, candidate
anchors, cursors and selected statements. Candidate content still
closes against current data, including the discarded scalar and
lookahead. Native projection can change `search_selected.active`
while the Book headers and home positions are unchanged.
[Existing unchanged-anchor regression](../../../services/kernel/test/semantic/book-card-publication-store.test.ts#L547)

A `mxeo5h07-331fb4a7` passed the 14 rank reader cases with 96
assertions and the native keyword pruning case with 30 assertions
on `daa9a19aef325`. Its mounted case found the missing byte counter
import during cold Subject validation before reaching the selected
rank proof. The C allocation of that old source was cancelled after
the import failure was identified. The affected mounted case was
rerun on the fixed source with the durability overlay.

```sh
bun scripts/remote-check.ts --allowed-hosts a,c --bind-source --estimate-ms 320000 --max-ms 780000 . -- \
  env KERNEL_CHECK_CONCURRENCY=2 bun run --cwd services/kernel check --tests-only \
  test/search/book-rank-window-reader.test.ts test/search/book-word-filter-http.test.ts test/search/book-keyword-pruning.test.ts
# From a detached 9604d80686cc2 checkout with the recorded durable-check overlay applied
bun scripts/remote-check.ts --allowed-hosts a,c --bind-source --estimate-ms 330000 --max-ms 850000 . -- \
  env BOOK_CREATE_PAIR=1 KERNEL_CHECK_CONCURRENCY=1 bun run --cwd services/kernel check --tests-only \
  test/search/book-word-filter-http.test.ts
```

A `mxeoluga-c2676647` at `9604d80686cc2` restored cold Subject
publication and reached both retained borrower checks. The fixture
verified that the two borrower keyword packets used the existing
current identity and that the initial continuations and linked
Detail were exact. It also verified exact single-page recovery after
withdrawal and the current editor result. The mounted file still
exited 1 after 330 assertions on its first attempt and 333 on the
runner's isolated retry. In both attempts the fresh first page of
the post-withdrawal paginated read captured the published view and
reached presentation, then its original Subject-anchor comparison
returned `subject_home_position_changed` and HTTP 409. The later
post-withdrawal pages did not run. Diagnose that specific native home
advance before repeating this fixture. Keep the mixed capacity claim
on the previous measured pin.

[Rank reader and pruning evidence](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/retained-final-keyword/native.log) ·
[Durable overlay inputs](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/retained-final-keyword/durable-input.sha256) ·
[Mounted log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/retained-final-keyword/durable-fixed.log) ·
[Mounted receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/retained-final-keyword/durable-fixed.jsonl)

The next A diagnostic `mxep5p9w-c054e303` pinned `4db3a759f4b4b`
with both ordinary publishers and durable PostgreSQL. A private
overlay would log opening and closing owner coordinates only on a
refusal and read the bounded outbox interval on the failing snapshot.
It would also send one diagnostic fresh request in the same setup
after a 409 while preserving the first request's assertion. The run
passed all 370 assertions on its first attempt. None of those
diagnostic branches fired. The fresh post-withdrawal single page,
editor page and full size-one sequence each returned the exact
survivors. The stale pre-withdrawal cursor was still refused. Full
publication convergence took three attempts without a restart.
No production proof or fixture acceptance changed. The earlier two
refusals remain evidence of intermittent current-home movement, with
the individual outbox event still unknown.

[Diagnostic patch and input hash](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-home-advance/probe.patch) ·
[A output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-home-advance/native-a.log) ·
[A receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-home-advance/native-a.jsonl)

### Where Search holds its permit under mixed load

A `mxepi5qp-50f54610` pinned `4db3a759f4b4b` and ran one
20-second arm with the usual 750/150/100 schedule, one CLI listener,
32 normal permits, 40 data connections, durable PostgreSQL and both
ordinary publishers. The fixture generated a new 24-Book roster,
actor IDs and exact reference. Its admission bounds and offered load
match the earlier A pair. This arm prices the active serving phases
under contention. The new fixture and timing overlay prevent an
isolated before-and-after attribution.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/book-mixed-stage/run-a.sh 4db3a759f4b4b
python3 .temp/neon-performance-audit/neon-direct-batch/book-mixed-stage/grade-stages.py
```

The run exited 0 with 74 assertions, zero file reruns and all
20,000 originals issued and settled. Each p95 measured from
scheduled arrival is unavailable because fewer than 95 percent
completed correctly by cutoff.

| Original | Offered/s | Timely correct/s | Failed | Late correct | Unissued | Successful HTTP p95 (ms) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Exact Detail | 750 | 78.45 | 13,403 | 28 | 0 | 598.20 |
| Two-page Book Search with linked Detail | 150 | 6.05 | 2,858 | 21 | 0 | 2,759.60 |
| Durable Book Create | 100 | 1.00 | 1,978 | 2 | 0 | 1,900.75 |

Both physical indexes contained all 22 acknowledged Creates, and
the exact replay returned the original HTTP 201. Each of the Subject
and Discovery queues had zero pending positions and no oldest pending
age before offer, at client drain and after observation.

At first-page entry the normal queue refused 2,674 of 3,000
originals. There were 191 exact first pages, 145 exact continuations
and 142 exact linked Details through drain. The 140 recorded permit
intervals held 158,177.36 ms, or 828.15 ms per exact first page
including unsuccessful admitted work. Thirty-seven intervals lasted
at least 1,800 ms and accounted for 45.63% of the held time. The trace
had 992 serving markers and zero overflow.

| Portion of held time | All intervals | At least 1,800 ms |
| --- | ---: | ---: |
| Allocation to query result | 46.51% | 45.60% |
| Presentation to successful FINAL | 37.28% | 35.21% |
| Member preparation | 5.70% | 6.97% |
| Shared readiness | 0.36% | 0.38% |

These are intervals between application markers. They include
native round trips, transport and application scheduling. Shared
readiness and member preparation together accounted for 6.06% of
the observed permit budget. The main reduction must reach the
query opening and FINAL phases. Of 76 borrowed reads that returned
`index_not_ready` or `search_restart_required`, 51 had Book-card
presentation as their last recorded serving stage. Those two error
paths used 19,888.38 held ms overall
and 15,785.64 ms in the long intervals. Independent fallback still
returned successful pages, so any avoidance of duplicate work must
identify the exact shared stale proof and preserve a live original's
independent fallback. The next decision is whether the late refusals
share a single rank or current Source fact that can be checked sooner
or reused on the same native snapshot. Keep current disclosure and
publication active in that comparison.

Of the 33 borrower restarts after presentation, 18 followed a
successful earlier borrower in the same group. The other 15
preceded the first opportunity to cache an opening. Among all
borrower outcomes, only 16 original reads followed a failure after
a possible cached opening. Their combined read wall time was
2,117.87 ms. Eviction after refusal would reach only those later
reads, with at most 1.34% of the measured total held time available
before charging the fresh opening. Price the first refusal and its
exact native cause before adopting cache eviction alone.

[Timing inputs](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-mixed-stage/inputs.sha256) ·
[Capacity and queue grade](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-mixed-stage/grade.json) ·
[Held-time grade](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-mixed-stage/stage-grade.json) ·
[Native output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-mixed-stage/native-a.log)


#### Reuse the counted Book opening and FINAL observations

The earlier width-eight C run at `9fda668d4e9cb` spent 181.56
Normal permit-ms and issued 94 SQL statements across the cohort.
Eight permission clock submissions occurred before named Book
attachment. Their SQL wall time summed to 1.06 ms within a
13.83 ms member preparation interval. The later matched A at
`c698e975f18a9` charged 245.90 permit-ms per correct first page.
The recorded A phase sample put member preparation at 5.70%
of occupied time. These observations justify removing duplicate
work for the proven cohort and leave the wider capacity gap open.

`ac05e3405f146` lends the composed opening's Global context and
clock evidence to each enrolled original. Every original binds
a separate eligibility capability to its actor, pool and deadline.
Expiry falls back through the existing Access preparation. FINAL
checks current exposure and uses one Global visibility observation
on the same repeatable-read client and live time. Each original
retains its permission formula, deadline, and separate cursor.

`eebd04ebfbc09` moves the exact stock observation lock into the
paid opener's existing first-window SQL. The materialized lock
precedes page and execution locks. The guard still refuses an
observation with an attached stock execution. The moved rank
branch keeps its fallback, and continuations and other completions
retain the full original observation guard. A disposable PostgreSQL
18.6 probe passed parity, already-promoted refusal, the moved-rank
fallback and the observation-before-page order with two sessions.

The grouped fixture checks a single composed cohort read, a single
shared current Global read, the paid stock seal, independent Access
and cursors, exact continuation and linked Detail, withdrawal,
both physical publications and durable replay. The plain local Bun
attempt passed 10 admission tests with 48 assertions. Its scheduler
imports stopped because the SQL analysis database lacked
`core.partition`.

C `mxftlckr-23602b36` at `5c3a63ff51afb` passed 14 rank-reader
cases with 96 assertions and five scheduler cases with 43 assertions.
The mounted group returned HTTP 200 for all eight originals. It
recorded one composed cohort opening and the merged stock seal.
The command exited 1 at the assertion for the new named Global
read. The wrapper had sent a text-form query which could not carry
its prepared name. `7127c35542f9a` uses the native named dispatcher.
The trace showed no permission-clock submissions between the
composed cohort opening and named attachment. `67da54fc95b88`
measures that interval and keeps the later clock observations
separate. Its mounted run `mxftx5vb-6702be51` again returned all
eight HTTP 200 responses and retained the paid seal. The named
Global check still failed. The exact Access path wraps the native
client at each original's deadline, and a bound follower resumes
its earlier request context. The new scope at `8c6b088917110`
uses the live native time and verified wrapper provenance to carry
the same Global observation into each reader. Each read uses its
bounded transport. The mounted retry reuses the passing scheduler
and rank-reader receipts.

The earlier and current width-eight traces show 94 and 77 cohort
SQL submissions with the same per-original permission formulas.
Occupied time changed from 181.56 to 405.52 ms across these
separately timed runs. Prominent differences included a commit
that took 159.31 ms in the current trace and a comparable 12.20 ms
commit in the older trace. Both figures are observed SQL wall time.
This comparison shows work removal and leaves the latency and
mixed-capacity effect for a matched run.

C `mxfu90qk-f461b79f` at `8c6b088917110` passed the mounted
journey with 421 assertions and zero reruns. The recorded
paid cohort served eight exact first pages in 141.08 occupied
permit-ms with 70 SQL submissions. The previous cohort used 94
statements in 181.56 ms at its own pinned revision. The current
trace records one composed opening, no preparation clock call
before named attachment, one shared native Global visibility
read, eight individual opening formulas, one stock seal and one
rank retain-and-release statement. It retains independent member
FINAL checks. Separate cursors, linked Detail, current withdrawal,
Discovery replacement and durable replay all passed. The remote
run used 410.32 seconds with a 311.23-second test process. This
confirms the direct work removal and correctness for the covered
cohort. The separately timed magnitude remains a C observation.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/book-stock-packet/run.sh 5c3a63ff51afb c all
bash .temp/neon-performance-audit/neon-direct-batch/book-stock-packet/run.sh 67da54fc95b88 c mounted
bash .temp/neon-performance-audit/neon-direct-batch/book-stock-packet/run.sh 8c6b088917110 c mounted
```

[Prior cohort grade](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-stock-packet/cohort.json) ·
[Grouped trace](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-stock-packet/native-5c3a63ff51af-c.log) ·
[Passing mounted trace](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-stock-packet/native-8c6b08891711-c.log) ·
[Passing source receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-stock-packet/native-8c6b08891711-c.jsonl)

### Attribute paid Book Search phases to native work

C `mxixrive-a3c9952e` ran the 750/150/100 arrival schedule for 20 seconds
with one listener, 32 Normal permits, 40 data connections, PostgreSQL
durability and both publishers. Product source was `2b091d86aca27` with
diagnostic source `4b41f44dbd262`. The same exact ordered Book reference
passed before the offer. All 20,000 originals were issued and settled.
This placement diagnoses the hot path on C. The single-A capacity gate
remains open.

| Original | Offered/s | Timely correct/s | Failed | Late correct | Unissued |
| --- | ---: | ---: | ---: | ---: | ---: |
| Exact Detail | 750 | 163.50 | 11,673 | 57 | 0 |
| Exact Search and linked Detail | 150 | 8.00 | 2,815 | 25 | 0 |
| Durable Create | 100 | 2.25 | 1,945 | 10 | 0 |

Fewer than 95% of originals in each operation completed correctly by
cutoff, so none has a planned-arrival p95. Search delivered 508 exact
first pages, 241 exact continuations and 185 exact linked Details through
drain. Normal entry refused 2,427 first pages and displaced 19. Discovery
peaked at 84 pending positions and 4,077.751 ms oldest observed age.
Subject peaked at 99 positions and 4,677.543 ms. At client drain there
were 11 and 13 acknowledged Creates still missing from the respective
indexes. Both reached all 55 durable Creates after observation and the
original Create replay matched.

The new trace attributed 95,178.72 first-page permit-ms during the offer.
The pre-existing independent permit observer recorded 95,175.49 ms.
The reducer clips every interval to the same planned 20-second offer
and partitions overlapping dependency time before summing. A SQL call
was active during 75,008.20 ms (78.81%), engine transport during
3,570.14 ms (3.75%), and physical pool acquisition during 495.58 ms
(0.52%). The dependency figures include 679.88 ms of overlapping
observations. These times include client scheduling and I/O around
the call. They do not identify PostgreSQL executor CPU or fsync time.

| Phase | First-page permit-ms in offer | Share |
| --- | ---: | ---: |
| FINAL and peer disclosure | 32,164.57 | 33.79% |
| Native capture | 23,689.91 | 24.89% |
| Original permission preparation | 11,389.78 | 11.97% |
| Query | 9,749.96 | 10.24% |

Capture and FINAL named or inferred COMMIT submissions intersected
the offer for 15,092.18 permit-ms across 420 submissions. Original
Global Access consumed 4,822.21 observed SQL-ms in preparation.
The 887 per-peer current Global checks at FINAL occupied another
6,357.94 ms across 74 permit groups. The next comparison should
separate two mechanisms. Measure the independently authorized peer
packet on the existing FINAL client first, with per-original expiry,
current withdrawal, fallback and cursor custody. Separately audit
which durable receipts can share a commit without moving dispatch
before acknowledgement or weakening lost-reply recovery. Cache
reuse across scorer epochs needs a real reader identity and Source
cut, and eliminating the measured engine calls alone leaves the
larger SQL cost in place.

The serialized capture traces identify two commit barriers. There
were 127 Source attachment commits before physical PIT dispatch
(4,838.89 permit-ms overlapping the offer) and 100 PIT retention and
first-window reservation commits after physical open (4,040.22 ms).
Twenty-three other or ambiguous commits accounted for 436.60 ms.
The first barrier proves durable ownership before the physical
request. The second binds the actual PIT and its reserved execution
before ranking. Keep both when an original opens a new PIT.

The custody owner can already batch some retention records, but the
first-window path carries the separate Source continuation and meter
for each reservation. Sorting the recorded submission times
gives an optimistic bound on a cross-roster commit batch. In a 5 ms
window only seven of 127 attachments and eight of 111 retention
submissions could join an earlier dispatch, even treating every pair
as compatible. This excludes the cost of waiting and of validating
each reservation. Price a batch only when the workload produces
enough immediately ready originals with separately provable
settlement. Reusing an adopted rank could eliminate entire repeated
openings if the current physical scorer, Source and erasure witnesses
are established.
[Capture transaction and arrival reduction](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/search-paid-phases/book-capture-commits.json)

This allocation passed one selected test and 204 assertions with no
reruns. Dependency preparation took 96.195 seconds and command
execution took 672.317 seconds, including cold publication. The
initial A launch at `7c8b2672f3ee` first stopped while packing missing
promisor blobs. Hydrating the 23 remaining referenced blobs
released staging. A `mxixalor-0a9fb02a` then rejected the diagnostic
fixture before listener startup because its serving-source manifest
preceded the trace edits. Bind and check all 20 serving inputs after
the overlay and before dispatch. C ran the corrected input set.
No full compiler, lint or format run was included.

[Actual C command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/search-paid-phases/run-c.sh) ·
[C native output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/search-paid-phases/native-c.log) ·
[C throughput and replay grade](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/search-paid-phases/grade.json) ·
[Paid phase reduction](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/search-paid-phases/paid-search-grade.json) ·
[Publisher samples](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/search-paid-phases/artifacts/candidate/owner-queue-during-offer.json) ·
[A pre-measurement refusal](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/search-paid-phases/a-pre-measurement-artifacts/candidate/arm-error.txt)

#### Share the current Global read across Book FINAL peers

`6a976505b811bcab9814a8fda0a3f034ffd6b19a` observes current Global
Context and database time once for eligible peers closing on the
same repeatable-read Source transaction. Opening Access and the
leader's final Access still use their independent reads. Every peer
keeps its own Access invocation, database deadline, liveness check,
and retained cursor. Responses wait for Source commit confirmation.

C `mxiykyz1-66518e95` completed the source-bound native HTTP case
with 442 assertions, zero failures and zero reruns. Eight originals
used eight opening Access reads. At FINAL, one leader read and one
peer read replaced eight scalar reads. The test verified that the
peer query ran on the same physical PostgreSQL client as the retained
Source FINAL statement. The case also passed exact first and retained
pages, linked Detail, current denial and withdrawal, durable Create
and replay, both publishers, and rebuild recovery. PostgreSQL verified
`fsync`, `synchronous_commit` and `full_page_writes` were on. The remote
command took 376.146 seconds and completed its database cleanup.

```sh
bun test services/kernel/test/access/book-global-peer-read.test.ts \
  services/kernel/test/search/stock-book-rank-openings.test.ts
bun scripts/remote-check.ts --allowed-hosts c --bind-source \
  --estimate-ms 420000 --max-ms 1140000 . -- \
  env KERNEL_CHECK_DURABLE_DATABASE=1 KERNEL_CHECK_CONCURRENCY=1 \
  bun run --cwd services/kernel check --tests-only \
  test/search/book-word-filter-http.test.ts -- \
  --test-name-pattern '^ordinary Book filter HTTP'
```

The local command passed seven tests and 60 assertions. These runs
qualify correctness and the native exchange count. Mixed capacity
and the full compiler and quality passes remain open at this revision.
[C invocation](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-peer-final/run-c.sh) ·
[C output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-peer-final/native-c.log) ·
[C terminal receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-peer-final/native-c.jsonl)

##### Include the original requester in the FINAL observation

The C standard mix on `cc8bdbce28c3b` recorded 68,835.29
first-page permit-ms during the 20-second offer and 540 exact
first pages through drain. Scaling that price linearly to 150
first pages/s consumes 19.12 of the 32 Normal permits before
retained pages, linked Details, ordinary Details and Create.
Fixing all 81 continuation restarts in that same fixed ledger
could recover at most 4.05 journeys/s. Turning every observed
first page into a timely journey would still cap that offer at
27 journeys/s. This prioritizes lowering paid first-page work.
[C control pricing](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-final-leader-access/control-price.json) ·
[Price reducer](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-final-leader-access/price-control.py)

`a592871fdaa5f` includes the leader in the existing FINAL
Global Context observation when the prepared native Access
check is eligible and the roster has peers. The same installed
authorizer evaluates each original's own deadline and request
evidence. The leader is evaluated first, after the native
exposure check. A refusal stops disclosure before peers are
evaluated. A custom authorizer retains its independent call.
The grouped native case requires one Access submission on
the same Source FINAL client and distinct retained cursors.

C `mxj47jgx-866f7190` ran both selected Access checks and the
mounted Book journey on durable PostgreSQL. The Access checks
passed 11 assertions. The first mounted attempt passed the
cohort SQL and cursor assertions, then stopped after 349
assertions when an independent request for the withdrawal
test's starting cursor saw Subject home 2068 move from
position 66 to 67 during current validation. The route
returned 409 at `subject_home_position_changed`. The runner's
single retry passed the mounted journey with 475 assertions.
It covered the exact first page, retained page, linked Detail,
current denial and withdrawal, lost reply, Create replay,
and both publishing and recovery paths. The two-to-one
submission reduction is measured on the qualifying grouped
closure. Mixed capacity remains unmeasured on this change.
Formatting and lint passed for all five changed files.
[Selected C command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-final-leader-access/run-c.sh) ·
[C output and both attempts](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-final-leader-access/native-c.log) ·
[C terminal receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-final-leader-access/native-c.jsonl)

#### Identify repeated Book closing transactions

The same C mixed trace contains 181 serialized FINAL transactions
overlapping the offer. Every observed peer Access submission fits
one enclosing transaction. The native Source FINAL statement
distinguishes closing transactions from preliminary seal attempts.
The classifier uses statement order and successful COMMIT, without
interpreting a missing result row as a specific rejection reason.

| Transaction | Count | SQL overlap (ms) | Commit or rollback (ms) | Peer reads |
| --- | ---: | ---: | ---: | ---: |
| Commit with Source FINAL | 81 | 17,780.778 | 2,936.344 | 407 |
| Commit after stable first-window attempt without Source FINAL | 46 | 4,406.459 | 1,124.732 | 236 |
| Commit after stable rank seal without Source FINAL | 46 | 4,830.202 | 1,715.398 | 236 |
| Rollback | 8 | 444.491 | 69.671 | 8 |

Retaining the first peer read per transaction and removing subsequent
ones would subtract 5,347.567 SQL-ms from this trace, equivalent to
5.62% of the first-page permit budget under the same timings. This is
a static subtraction before accounting for the new packet or workload
response. No mixed throughput is inferred from it.

For 45 originals starting these phases during the offer, the recorded
sequence was the retained stable first-window attempt, standalone
first-window completion, a second stable seal, then the rank-delta
read. The first attempt's SQL currently returns no row for several
conditions, including a moved rank cut. Distinguish an observed rank
change from a missing custody or publication prerequisite. With the
explicit change verdict, test whether the current interval resolver can
follow durable window completion directly, retaining the separate
current authorization, Source FINAL and exact rollback or replay.
Keep missing proofs on the ordinary recovery path until their
semantics are established. Reuse this trace to price the experiment.
[FINAL trace reducer](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/search-paid-phases/grade-book-final-attempts.py) ·
[FINAL transaction attribution](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/search-paid-phases/book-final-attempts.json)

#### Settle the paid retained window before resolving a changed rank

`27e45c9568a36b` settles the already dispatched first window once
the current publication, original observation, page, live reference,
execution and first-window claim qualify. A moved or unavailable
rank cut leaves the page open with the completed execution as its
tail, the exact saved work and released first-window claim. Completion
becomes visible to the caller only after commit acknowledgement.

When both cuts belong to the same allocation and lineage, compare all
four lane tips. A forward advance with no backward lane goes directly
to the ordinary bounded interval resolver. A missing cut, scope-only
change or other mismatch can still try the stable seal without writing
the paid window again. Missing custody or publication evidence takes
the existing recovery path. Each result still needs the current rank,
Access and Source FINAL proof before it can return a cursor.

The earlier C trace records 46 standalone window completions
overlapping the offer for 1,414.174 SQL-ms. The later stable-seal
attempts account for another 3,562.713 SQL-ms after subtracting the
peer reads covered by the previous packet. Removing all of those
exchanges would save at most 4,976.887 SQL-ms in that fixed trace
under unchanged timings, or 5.23% of first-page permit occupancy.
The trace has statement names and times. It cannot tell which saved
windows would supply a forward lane witness.

C `mxizhmba-ef68f79b` passed the selected native withdrawal and
custody case on `27e45c9568a36b`. It checked a forward lane advance,
an unproved lane comparison, the saved execution and released claim,
and the stable, occupied and mismatched parent controls. The separate
HTTP case stopped at assertion 170 with a 503 before ranking. Its
injection advanced the lane during dispatch. `e373e8dafffbb` moves
that injection to the closing transaction and fixes two type
conversions in the test. The selected C compiler then reported no
diagnostics in the changed files. The HTTP case returned an exact
first page and left the string-keyed setup injection unused.
B `mxj04hg1-4d98fc0c` reached the named closing read on
`4a722e8f1f8de`. The fixture invoked its rank write through the
read-only inspection port, so the route returned 503 on both
attempts. `b2edc5e08973d` uses a separate writable connection to
the disposable fixture database and checks the committed write
before releasing the closing read. C `mxj0gpwg-db25d2c1` passed the
forced-rank exchange counts, exact pages, lost acknowledgements,
the generation rebuild and Create before reaching the restart check.
It then stopped because the explicit pool hook selected in-process
workers, which cannot run that restart case. `4f647597a27f7` gets the
fixture database name through its read-only connection and keeps the
default independent worker. These fixture revisions share identical
product source.

The direct Bun invocation passed the seven Access and stock-opening
unit cases. Adding `test/search/public-filter-consumer-compile.test.ts`
to that same invocation hit an unresolved SQL import outside the
configured Kernel runner. That compile-test case was unreached.
The configured C compiler later examined the touched source with
the database-backed SQL mapper and still reported unrelated
workspace diagnostics.
[C invocation](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-window-retry/run-c.sh) ·
[First C result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-window-retry/native-c.log) ·
[C closing setup result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-window-retry/native-c-final.log) ·
[B closing writer result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-window-retry/native-b-final.log) ·
[C rank transition result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-window-retry/native-c-writer.log) ·
[Corrected C invocation](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-window-retry/run-c-owned.sh)

C `mxj0r1l6-06f1671d` completed the corrected HTTP case on
`4f647597a27f7f19e37a23a91ca088e81e95d4a4` with 467 assertions,
zero failures and zero reruns. The forced lane advance used one
retained-window completion and one current rank-delta read. The
trace recorded zero separate first-window completions and zero
second stable seals for that request. The first page and continuation
matched exactly. The same run covered current withdrawal,
lost opening and FINAL acknowledgements, linked Details, durable Create
and replay, both publishers, and the independent worker restart.
The test verified `fsync`, `synchronous_commit` and
`full_page_writes`. The command took 394.676 seconds and completed
database cleanup.

```sh
bun scripts/remote-check.ts --allowed-hosts c --bind-source \
  --estimate-ms 480000 --max-ms 1200000 . -- \
  env KERNEL_CHECK_DURABLE_DATABASE=1 KERNEL_CHECK_CONCURRENCY=1 \
  bun run --cwd services/kernel check --tests-only \
  test/search/book-word-filter-http.test.ts -- \
  --test-name-pattern '^ordinary Book filter HTTP'
```

[Final C output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-window-retry/native-c-owned.log) ·
[Final C receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-window-retry/native-c-owned.jsonl)

#### Share a fresh Global observation before ranking Book peers

`522c19ca4f7fd` prepares each enrolled anonymous follower under
its own request, before taking the shared opening checkout. Only
the installed native Book Access authorizer and its known forwarding
adapters can defer that check. The leader completes its own opening
check. Waiting and late members retain their separate gate observations.
On the owned client, one fresh Global Context and database-time
submission serves the eligible followers. Access still evaluates
each request's binding and evidence deadline. The shared observation
uses the owner client's lifetime, while each follower retains its
shorter deadline and independent liveness check.

Build the rank roster after the opening checkout settles. A native
denial excludes its original. If the shared checkout or its transport
fails, the live originals can use their independent opening checks.
FINAL uses its own observation, current Access, and commit-confirmed
cursor custody. The earlier opening row remains preparation evidence.
Reusing it as the authorization decision would remove the last opening
submission but move the authorization cut before independent
preparations finish.

The earlier C offer contained 733 scalar opening reads and 4,822.209
SQL-ms. Retaining one leader and one follower submission per
serialized group leaves at most 506 replaceable reads and 3,351.253
SQL-ms in that trace, 3.52% of observed first-page permit occupancy.
This subtraction assumes each selected peer can share and timings
stay fixed. It includes no new throughput measurement. The focused
local run passed nine tests and 69 assertions, including failure
of the shared checkout after one provisional success and one denial.
The live accepted originals used independent checks before ranking.
The native marker follows transparent adapters and stops at a custom
`authorize` override.
[Earlier trace reducer](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-prerank-access/grade-opening-checks.py) ·
[Bound on removable native exchanges](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-prerank-access/opening-check-upper-bound.json)

C `mxj1aivt-c0fe7ebb` completed the source-bound ordinary
HTTP journey on `522c19ca4f7fd63a98578d3ed200be4d39a14418`.
It passed 466 assertions with zero failures and zero reruns.
The eight queued and late originals used one scalar leader
and one shared follower submission before named attachment,
down from eight scalar submissions. Both gate observations
remain in the native trace. FINAL retained the separate leader
and peer observations on its own transaction. The run also
passed exact continuations and linked Detail, current withdrawal,
rank movement, lost acknowledgements, durable Create and replay,
and both publishers with independent restart and recovery.
The command took 418.044 seconds and reached database cleanup.
The selected compiler check passed and printed existing workspace
diagnostics outside the changed files.

```sh
bun test services/kernel/test/access/book-global-peer-read.test.ts \
  services/kernel/test/search/stock-book-rank-openings.test.ts
bun scripts/remote-check.ts --allowed-hosts c --bind-source \
  --estimate-ms 470000 --max-ms 1180000 . -- \
  env KERNEL_CHECK_DURABLE_DATABASE=1 KERNEL_CHECK_CONCURRENCY=1 \
  bun run --cwd services/kernel check test/search/book-word-filter-http.test.ts -- \
  --test-name-pattern '^ordinary Book filter HTTP'
```

[C exact invocation](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-prerank-access/run-c.sh) ·
[C output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-prerank-access/native-c.log) ·
[C terminal receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-prerank-access/native-c.jsonl)

#### Single-A mix with paid window settlement

A `mxizmfjf-0d97ab14` ran product source `27e45c9568a36bacb7a48380cd904980788bbfbc`
with the frozen benchmark overlay and verified exact ordered reference.
The one-listener test used 32 Normal permits, a 32-position normal
queue, 40 data connections, PostgreSQL durability and both publishers.
It issued and settled all 20,000 originals in a 20-second planned offer.

| Original | Offered/s | Prior timely correct/s | Current timely correct/s | Failed | Late correct | Unissued |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Exact Detail | 750 | 111.85 | 121.60 | 12,518 | 50 | 0 |
| Exact Search and linked Detail | 150 | 8.00 | 9.50 | 2,777 | 33 | 0 |
| Durable Create | 100 | 1.05 | 1.35 | 1,968 | 5 | 0 |

Each operation completed fewer than 95% of planned originals correctly
by cutoff, leaving its planned-arrival p95 unavailable. Both publishers
reported empty queues at client drain and after observation. Twenty
in-offer observations showed Discovery peak at seven pending positions
and 655.8 ms oldest observed age. Subject peaked at seven positions
and 677.3 ms. Each index held all 32 durable originals and the original
Create replay returned the same result.

Search produced 503 exact first pages, 276 exact continuations and
223 exact linked Details through drain. Entry refused 2,459 first-page
requests and displaced another 32. Continuation admission refused 142
requests, and stock rank FINAL returned all 72 continuation restarts.
First-page permit overlap fell from 73.327 to 69.318 permit-seconds
across the same planned window, with 188.50 and 137.81 permit-ms per
exact first page through drain, respectively. Both arms used the same
schedule and caps. Their independent seeds limit causal attribution.
The 750/150/100 capacity gate remains open.

At the observed conversion from first page to exact linked Detail,
the first-page work alone cost 310.84 permit-ms per complete journey
through drain. At 150 such journeys per second the same cost would
occupy 46.63 permits. Perfect downstream completion at the measured
first-page rate would still cap Search at 25.15 exact journeys per
second over this offer. Keep the main capacity effort on first-page
work per admitted original, while addressing continuation refusals
when the current rank proof identifies a recoverable case.

The selected test passed 118 assertions with zero runtime failures
and no reruns. The first SSH connection failed during upload. The
second connection reached the same host and one command ran. The
host reported 962.590 seconds of physical lifetime, including
506.660 seconds for the command. The structured phase receipt lacks
a separately measured preparation boundary.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/book-window-retry/run-mix-a.sh \
  27e45c9568a36bacb7a48380cd904980788bbfbc --run-a
```

[A output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-window-retry/mixed-a/27e45c9568a36bacb7a48380cd904980788bbfbc/native-a.log) ·
[A receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-window-retry/mixed-a/27e45c9568a36bacb7a48380cd904980788bbfbc/native-a.jsonl) ·
[A grade](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-window-retry/mixed-a/27e45c9568a36bacb7a48380cd904980788bbfbc/grade.json) ·
[Both publisher queues](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-window-retry/mixed-a/27e45c9568a36bacb7a48380cd904980788bbfbc/artifacts/candidate/owner-queue-during-offer.json) ·
[Search continuation origins](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-window-retry/mixed-a/27e45c9568a36bacb7a48380cd904980788bbfbc/continuation-origin.json) ·
[Bound serving inputs](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-window-retry/mixed-a/27e45c9568a36bacb7a48380cd904980788bbfbc/input.sha256) ·
[Archived runner](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-window-retry/run-mix-a.sh)

#### Locate the mixed-load refusals by original

Join the 20,000 scheduled originals from `mxizmfjf-0d97ab14` to
the listener admission events by native request ID. All 12,518
failed standalone Details saw Normal entry overload. The queue
rejected 12,233 and displaced 285. Of 3,000 Search originals,
2,459 lost a full first-page queue and another 32 were displaced.
Six first pages returned not ready after entry. For Create, the early
Normal capacity guard refused 1,657 of 2,000 originals. Normal
entry refused another 188 and displaced 38. The other 85 Create
failures were 56 deadlines and 29 transaction retry exhaustions.

The first-page Search trace overlaps the offer for 69.318
permit-seconds, averaging 3.47 held permits out of 32. That is
10.83% of the nominal permit budget at the admitted rate. The
trace excludes continuation, linked Detail and Create occupancy.
At the current cost per completed Search journey, the target
would require 46.63 permits for its first pages alone. These two
observations price Search at the observed rate and at the target,
respectively. Attribution of the whole Detail loss requires a
same-source control.

The 100 in-offer samples averaged 15.14 HTTP database sessions
idle in an open transaction waiting for client input, versus 4.55
active HTTP sessions. The samples establish held transactions
between submissions. Route attribution and the responsible client
work remain open. The 335 committed Detail holder batches dispatched
during the offer served 765 holders. Median elapsed time from group
dispatch through checkout and commit was 132 ms. This observation
includes scheduling and pool time and covers the grouped path.

The four-process local Detail-only cell reached 794.4/s at 800
offered/s. An older one-application A diagnostic with 32 permits
and 40 sessions reached 615.33 exact Detail/s at 750 offered/s
over three seconds with twelve Books. Both establish speed within
their fixture boundaries. To price each neighbor's effect on Detail
on the current source, hold the listener, caps, Detail roster,
issuer and live publishers fixed. Use one prepared fixture for
Detail alone, Detail with Search, Detail with Create and the full
mix. Grade each window from its planned arrivals and settle admitted
and publisher work before the next window. The combined capacity
gate remains required.
[Per-request admission join](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-prerank-access/single-a-admission-join.json) ·
[Join command source](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-prerank-access/grade-mixed-admission.py) ·
[Holder observations](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-window-retry/mixed-a/27e45c9568a36bacb7a48380cd904980788bbfbc/artifacts/candidate/primary-batches.json) ·
[Database activity samples](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-window-retry/mixed-a/27e45c9568a36bacb7a48380cd904980788bbfbc/artifacts/candidate/activity.json) ·
[One-application Detail-only A control](public-detail-batching.md#covered-holder-batch)

#### Attribute route interference on one warm A listener

The diagnostic pins `26751686d2e64e6cc265a3ccc1be424062804cb8` with
the pre-rank Access packet and the existing native publication stack.
One isolated database, two active publishers and one CLI listener serve
four 20-second offers. The existing 1,000 Hz slot calendar keeps the
same 750 Detail arrivals and roster in every offer. Successive offers
enable Detail alone, Detail with 150 Search/s, Detail with 100
Create/s, and the full mix. An unused slot performs no request.

Every offer uses its own run ID, ACK capture and native before/after
cut. The actor identities, fixture hash and caps remain the same.
Both publication queues must be empty at launch and after drain.
The next write offer waits when a writer has fewer than 20 ordinary
rate units left. Visibility probe traffic is disabled in all four
offers. Both publisher workers and the exact native creation,
replay and dual-index checks stay in the diagnostic. The ordinary
full-profile acceptance and its visibility probe retain separate
receipts.

The fixed order leaves warm state from the earlier cells. Committed
Books remain in the disposable database after the Create offer. The
fixture rechecks the original ordered Search and Detail reference
before each offer. The four cells measure interference in this
prepared environment. Their relative rates do not estimate the
variance across repeats or cold starts.

The local issuer check used the pinned k6 binary and a private stub.
Its four one-second cells each issued 15 Detail GETs, with 0, 3, 0
and 3 Search requests and 0, 0, 2 and 2 Create requests respectively.
The ACK parser matched all stub Create acknowledgements. The parser
also accepted all 32 archived native ACKs against the intact
20,000-slot calendar, including ordinal 19,936 beyond the
17,000 active-request count of a masked offer.
[Diagnostic invocation](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/mixed-route-attribution/run-mix-a.sh) ·
[Fixture overlay](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/mixed-route-attribution/isolate-windows.py) ·
[Per-window scoring](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/mixed-route-attribution/grade-windows.py)

##### Single-A results

A `mxj1vbi3-3aa96f64` verified the pinned serving inputs.
Each measured window used one listener, 32 Normal permits, a
32-entry Normal queue, 40 database connections and both live
publishers on durable PostgreSQL. The reference, Detail roster
and actor hashes matched across the three completed windows.
Correct RPS counts originals completed within the same 20-second
scheduled offer. The latency starts at each planned arrival.

| Offer | Operation | Offered | Correct RPS | Correct after window | Failed | Unissued | Planned-arrival p95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Detail | Detail | 15,000 | 716.70 | 64 | 602 | 0 | 236 ms |
| Detail + Search | Detail | 15,000 | 205.10 | 54 | 10,844 | 0 | Unavailable |
| Detail + Search | Search | 3,000 | 16.75 | 43 | 2,622 | 0 | Unavailable |
| Detail + Create | Detail | 15,000 | 262.50 | 63 | 9,687 | 0 | Unavailable |
| Detail + Create | Create | 2,000 | 4.30 | 20 | 1,894 | 0 | Unavailable |

Adding Search reduced Detail by 511.60 correct/s (71.4%).
Adding durable Create and its publication reduced it by 454.20
correct/s (63.4%). All Detail failures were Normal entry refusals.
The larger Search effect occurred with both publisher queues
empty throughout the sampled offer. Search received 2,125 entry
and 497 continuation refusals. Create recorded 1,327 shared
capacity refusals before grant, 364 entry refusals, 80 exhausted
transaction retries and 123 deadlines.

The Search first-page trace used an average of 3.54 of 32 Normal
permits over the Search offer. Median committed Detail holder
time increased from 44 ms alone to 97 ms with Search and 79 ms
with Create. The mean HTTP session count waiting for PostgreSQL
client input inside a transaction was 13.53, 14.58 and 15.73
respectively. Mean active HTTP database sessions were 3.26, 3.65
and 5.61. These samples identify longer shared holder occupancy
in addition to the admission refusals. The trace measures the
covered primary Detail groups and first-page Search grants. It
leaves the additional time unattributed at the SQL or runtime-stage level.

The partial offers establish that both neighboring operations can
independently saturate shared admission. Search has the larger
measured effect on Detail even with empty publication queues.
Its first-page grants average only 3.54 concurrent permits,
while the measured Detail holder more than doubles in duration.
Increase useful work per permit by reducing native first-page
capture and FINAL cost and shortening Detail holder residence.
Create needs shorter admitted home transactions and independently
valid replay and publication. Increasing queue storage can
retain more waiting work. The matched policy trial already
shows that redistribution alone can reduce overall goodput.
[Search phase timings](#attribute-paid-book-search-phases-to-native-work) ·
[Queue policy comparison](#search-and-create-under-shared-native-admission)

The Create offer acknowledged 106 durable writes, including the
20 late successes. Both physical indexes contained all 106
documents and the replay matched the original response. During
the offer Discovery peaked at 35 pending positions and 640 ms
oldest. Subject peaked at 28 and 810 ms. At client drain the
queues held 61 and 59 positions, at 719 ms oldest. Both reached
zero 2.70 seconds later. Independent one-second samples and the
client-drain snapshot are reported separately.

The full window stopped before starting k6. After the prior
drain and replay the next starting-line query did not find both
queues empty. The fixture threw before keeping the rejected
queue sample. During the 3.44 seconds from the native Create
cohort cut to the last arm's native before cut, 44 of 105
acknowledged birth homes advanced by 173 total positions. The
home of the replayed Book stayed at the same position. The cuts
establish continued cohort work. Exact pending positions at
the rejected starting line remain unknown. All
20,000 full-window requests stayed unissued and the test exited
1. The three completed windows retain their exact ledger and
native cuts. Three-way interaction and overall capacity remain
unverified. The next full offer uses the
standard single-window fixture with visibility probes restored
on `cc8bdbce28c3b50f85fbe7e22a58a91372e86ba8`.

Dependency preparation on A took 450.31 seconds, including
407.10 seconds in the I/O pressure and recovery gate. The native
command took 539.59 seconds. Reuse the three measured controls
for route attribution and run the pending standard offer alone.
[A raw test log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/mixed-route-attribution/mixed-a/26751686d2e64e6cc265a3ccc1be424062804cb8/native-a.log) ·
[A exact-source receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/mixed-route-attribution/mixed-a/26751686d2e64e6cc265a3ccc1be424062804cb8/native-a.jsonl) ·
[Scheduled outcomes and queue grade](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/mixed-route-attribution/mixed-a/26751686d2e64e6cc265a3ccc1be424062804cb8/attribution.json) ·
[Holder and session times](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/mixed-route-attribution/mixed-a/26751686d2e64e6cc265a3ccc1be424062804cb8/resource-attribution.json) ·
[Native Create cohort cut](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/mixed-route-attribution/mixed-a/26751686d2e64e6cc265a3ccc1be424062804cb8/artifacts/candidate/windows/detail-create/native-create-births.json) ·
[Native cut before the blocked offer](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/mixed-route-attribution/mixed-a/26751686d2e64e6cc265a3ccc1be424062804cb8/artifacts/candidate/windows/full/native-before.json) ·
[Standard full offer command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-standard-book-mix/run-mix-a.sh) ·
[C fallback command when A is unavailable](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-standard-book-mix-c/run-mix-c.sh)

##### Single A with the latest Source changes

A `mxj8fu3u-519e4d3c` ran the standard fixture on
`6f4b954a2c7ebae163e3eda90b011af95b801790` through direct SSH.
The source includes the durable multi-component Book birth changes
and the stock Subject Source checkpoint change. Preparation took
404.682 seconds, including 362.552 in host pressure and healthy
dwell and 3.934 restoring the dependency artifact. The native
command took 432.607 seconds.

General Subject and Discovery seed coverage appeared 209.602 seconds
after publisher boot. The exact native Book view still reported
`missing-view` through the reference cutoff. Search first returned
503, then returned the expected first Book ID with HTTP 200. The
strict page comparison still failed. Its original trace does not
identify which of continuation, confirmed disclosure or current hit
evidence failed. All 20,000 scheduled originals stayed unissued.
The command exited 1 and produced no throughput, planned-arrival
p95 or in-offer publisher queue result.

The retry places the authoritative Book view and its current coverage
in the original 520-second seed window. The exact ordered Book,
continuation and Detail reference follows that readiness check. The
readiness probe runs once per second and the fixture records the
disclosure and continuation flags if a 200 response fails the
reference. The same product commit, workload, durability settings
and grading contract stay pinned.

A `mxj94hh6-638c5648` stopped before listener startup. The outer
dispatch inventory included the amended fixture. The inner serving
manifest still recorded the earlier fixture digest. Preparation
took 462.760 seconds, including 419.149 in host pressure and healthy
dwell. The bound retry refreshes the inner manifest after the
harness change, then verifies both manifests locally before
reserving A. Neither failed allocation issued any load.

[Failed A command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-standard-book-mix/run-mix-a-direct.sh) ·
[First A lifecycle](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-standard-book-mix/mixed-a/6f4b954a2c7ebae163e3eda90b011af95b801790/native-a.jsonl) ·
[Original expected Book pages](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-standard-book-mix/mixed-a/6f4b954a2c7ebae163e3eda90b011af95b801790/artifacts/ordered-case.json) ·
[Failed reference observation](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-standard-book-mix/mixed-a/6f4b954a2c7ebae163e3eda90b011af95b801790/artifacts/candidate/reference-error.json) ·
[Manifest failure](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-standard-book-mix/mixed-a/6f4b954a2c7ebae163e3eda90b011af95b801790-readiness/native-a.log) ·
[Bound retry command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-standard-book-mix/run-mix-a-readiness-bound.sh)

##### Combined mounted Book journey with the latest Source changes

C `mxj95pxa-7fc61872` passed the selected Book HTTP case with
472 assertions and zero reruns on `297a74e8044bae33b8f7779824134adaed9b521a`.
That checkout has the same executable product files as the single-A
pin `6f4b954a2c7eb`. The case exercised exact first and retained
pages, linked Detail, current permission and withdrawal, durable
Create with exact replay, both publication owners and recovery through
generation replacement. PostgreSQL verified all three durability
settings. Preparation took 39.355 seconds and the native command
took 363.862 seconds. It reused all 2,524 SQL analyses.

```sh
REMOTE_CHECK_RECEIPT_FD=3 REMOTE_CHECK_RECEIPT_NONCE=neon-current-book-durable-c \
bun scripts/remote-check.ts --allowed-hosts c --bind-source --estimate-ms 390000 --max-ms 1000000 . -- \
  env KERNEL_CHECK_DURABLE_DATABASE=1 KERNEL_CHECK_CONCURRENCY=1 \
  bun run --cwd services/kernel check --tests-only test/search/book-word-filter-http.test.ts -- \
  --test-name-pattern '^ordinary Book filter HTTP'
```

[Combined C log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-book-durable-after-stock-fusion/c-native.log) · [Combined C receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-book-durable-after-stock-fusion/c-native.jsonl)

##### Standard mixed follow-up

A `mxj2n77k-93c35ce7` started the standard command on
`cc8bdbce28c3b50f85fbe7e22a58a91372e86ba8`. PostgreSQL reported
durable settings. The controller lost SSH during native setup
and exited 75 before it collected a result. Both a configured
SSH connection and a fresh connection with multiplexing
disabled closed before protocol negotiation through the configured
proxy. A subsequently accepted a direct SSH connection with the same
identity. Exact-run reconciliation recovered exit 0 and verified remote
cleanup. The retained stages show all 20,000 originals issued, 28 durable
Create receipts and 23 timely Creates. The recovery used a 60-second
total deadline. The deadline interrupted artifact transfer, and the
runner cleaned the terminal allocation after that failed transfer.
The full request ledger is unavailable. The current direct A run uses
the runner's no-progress transfer timeout and a separate source pin.
The C fallback below uses the old A source and fixture and qualifies C.
[A transport failure log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-standard-book-mix/mixed-a/cc8bdbce28c3b50f85fbe7e22a58a91372e86ba8/native-a.log) ·
[A transport receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-standard-book-mix/mixed-a/cc8bdbce28c3b50f85fbe7e22a58a91372e86ba8/native-a.jsonl) ·
[Reconciled terminal and cleanup](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-standard-book-mix/mixed-a/cc8bdbce28c3b50f85fbe7e22a58a91372e86ba8/reconciliation.json) ·
[Partially recovered A stages](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-standard-book-mix/mixed-a/cc8bdbce28c3b50f85fbe7e22a58a91372e86ba8/partial-recovered/stages.jsonl) ·
[SSH probe](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-standard-book-mix/probe-ssh.ts) ·
[C fallback run log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-standard-book-mix-c/mixed-c/cc8bdbce28c3b50f85fbe7e22a58a91372e86ba8/native-c.log)

C `mxj3cvum-819e3627` verified the 17 serving inputs on the
same pinned revision and passed the mounted case with 173
assertions. All 20,000 scheduled originals were issued and
settled. Exact Detail bodies, Search order and exhaustion
were checked on the successful journeys. Timely correct
throughput remains below 750/150/100.

| Operation | Offered | Correct RPS | Correct after window | Failed | Unissued | Planned-arrival p95 |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Detail | 15,000 | 157.70 | 39 | 11,807 | 0 | Unavailable |
| Search | 3,000 | 9.65 | 13 | 2,794 | 0 | Unavailable |
| Create | 2,000 | 2.00 | 10 | 1,950 | 0 | Unavailable |

The Search first page recorded 2,429 Normal entry refusals,
including 36 displacements, and 31 `index_not_ready` responses.
Both indexes contained all 50 originally acknowledged durable
Creates and replay returned the same response. The standard
visibility canary reached Discovery in 3.486 seconds and Subject
in 15.970 seconds.

Across the 20 in-offer samples, Discovery peaked at 56 pending
positions and an oldest age of 2.286 seconds. Subject peaked
at 59 and 2.994 seconds. At client drain, Discovery held 69
at 1.774 seconds and Subject held 83 at 2.711 seconds. Both
queues were empty 10.289 seconds after that snapshot.
The native command ran for 979.71 seconds, including 353.73
seconds of cold SQL analysis. Dependency preparation used
87.35 seconds on C.
[C exact-source receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-standard-book-mix-c/mixed-c/cc8bdbce28c3b50f85fbe7e22a58a91372e86ba8/native-c.jsonl) ·
[C fixed-arrival grade](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-standard-book-mix-c/mixed-c/cc8bdbce28c3b50f85fbe7e22a58a91372e86ba8/grade.json) ·
[C queue observations](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-standard-book-mix-c/mixed-c/cc8bdbce28c3b50f85fbe7e22a58a91372e86ba8/queue-summary.md) ·
[C mixed fixture summary](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-standard-book-mix-c/mixed-c/cc8bdbce28c3b50f85fbe7e22a58a91372e86ba8/artifacts/candidate/summary.json)

##### Combined Search FINAL and multi-component Create on C

C `mxj5hc4g-71ca3e82` passed 188 assertions without a rerun on
`77c88276f826425ce433d8a7f29842ff71251bf7`. This source includes
`a592871fdaa5f` and `b908b87fa8573`. The unchanged standard
driver used one listener, 32 Normal permits, 40 database
connections, a 32-entry queue, all three PostgreSQL durability
settings and both publishers. Both standard runs loaded and
verified the same archived case inputs. Each built its own
database, actor identities and exact response hashes.

| Operation | Offered | Prior C correct RPS | Combined C correct RPS | Late correct | Failed | Unissued | Planned-arrival p95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Detail | 15,000 | 157.70 | 157.25 | 57 | 11,798 | 0 | Unavailable |
| Search | 3,000 | 9.65 | 7.35 | 18 | 2,835 | 0 | Unavailable |
| Create | 2,000 | 2.00 | 2.60 | 7 | 1,941 | 0 | Unavailable |

All 20,000 originals settled. Each route completed fewer than
95 percent correctly by its planned-arrival cutoff. The combined
run returned 16,475 failures with HTTP 503 and 99 with HTTP 409.
The previous and combined windows show lower Search goodput,
nearly unchanged Detail goodput and higher Create goodput. The
two independent windows cannot attribute those changes to an
individual patch.

The first-page Normal queue refused or displaced 2,488 Search
requests, up from 2,429. Another 40 returned `index_not_ready`.
Exact first pages through drain fell from 540 to 472. Exact
continuations fell from 250 to 198 and exact linked Details
from 206 to 165. First-page permit residence during the offer
increased from 68.84 to 77.60 permit-seconds. Dividing by
exact first pages through drain gives 127.47 and 164.41
permit-ms respectively, including failed work held under the
measured permits. At the combined window's observed price, 150
exact first pages/s would occupy 24.66 of the 32 permits
before continuing a Search or serving any Detail or Create.
The observed first-page population limits
this offer to 23.60 Search journeys/s even if every downstream
step completes. Fixing every observed restart would recover at
most 4.95 journeys/s in this ledger. Reduce common native work
inside the first-page grant before increasing the queue bound.
[First-page permit reduction](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-standard-book-mix-c/mixed-c/77c88276f826425ce433d8a7f29842ff71251bf7/price.json) ·
[Continuation origins](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-standard-book-mix-c/mixed-c/77c88276f826425ce433d8a7f29842ff71251bf7/continuation-origin.json)

| Publisher | In-offer peak depth | In-offer oldest | Depth at client drain | Oldest at client drain | Verified documents |
| --- | ---: | ---: | ---: | ---: | ---: |
| Discovery | 59 | 2.040 s | 55 | 2.158 s | 59 of 59 |
| Subject | 60 | 2.515 s | 66 | 3.029 s | 59 of 59 |

Both queues started empty and were empty at the observation
6.735 seconds after client drain. The original Create replay
returned its exact 201 response. The independent canary reached
Subject in 6.949 seconds and Discovery in 20.261 seconds. The
59 durable acknowledgements and both indexing checks qualify
this offered window's observed writes. They leave target-rate
queue stability, publication latency and single-A capacity open.
SSH on A and B closed before negotiation on the subsequent
placement checks. Neither host supplied a current combined grade.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/current-standard-book-mix-c/run-mix-c.sh \
  77c88276f826425ce433d8a7f29842ff71251bf7 --run-c
```

The runner binds the source and runs the existing single-listener
`final-book-mixed.test.ts` case on C with a durable database,
both worker families and 1,000 offered originals/s. Dependency
preparation took 41.10 seconds and the native command took
606.42 seconds. The command reused all 2,524 SQL analyses.
The separate [mounted Create and Search regressions](#batch-the-initial-page-for-a-book-with-statements)
cover current authority, withdrawal, replay and recovery on the
same product changes.
[Exact-source receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-standard-book-mix-c/mixed-c/77c88276f826425ce433d8a7f29842ff71251bf7/native-c.jsonl) ·
[Native command output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-standard-book-mix-c/mixed-c/77c88276f826425ce433d8a7f29842ff71251bf7/native-c.log) ·
[Fixed-arrival grade](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-standard-book-mix-c/mixed-c/77c88276f826425ce433d8a7f29842ff71251bf7/grade.json) ·
[Per-publisher samples](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-standard-book-mix-c/mixed-c/77c88276f826425ce433d8a7f29842ff71251bf7/queue-summary.md) ·
[Final input verification](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-standard-book-mix-c/mixed-c/77c88276f826425ce433d8a7f29842ff71251bf7/final-input-match.log)

##### Standard C mix with PIT enrollment and compact Detail disclosure

C `mxj7au2b-267a431d` passed the mounted scenario with 182
assertions and zero reruns at `21314d3333cd52212ef214ac6f16fa7bf8bbdd9e`.
The source includes the [extended Book PIT enrollment](#enroll-exact-peers-while-the-physical-book-pit-opens)
and [compact Detail disclosure](#check-compact-public-book-relation-disclosure-in-the-holder-preview).
It uses the previous C schedule, driver, 24-Book roster size,
one listener, 32 Normal permits, 40 connections, a 32-position
queue, durable PostgreSQL and both publication workers. Each
run used freshly allocated actors and Subjects and verified its
own exact response reference against the same archived case.

| Original | Planned | Prior C correct/s | Candidate C correct/s | Candidate late correct | Candidate failed | Candidate unissued | Candidate planned-arrival p95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Detail | 15,000 | 157.25 | 151.80 | 53 | 11,800 | 111 | Unavailable |
| Search and linked Detail | 3,000 | 7.35 | 9.20 | 7 | 2,787 | 22 | Unavailable |
| Durable Create | 2,000 | 2.60 | 2.05 | 12 | 1,932 | 15 | Unavailable |

The generator hit its existing cap of 400 virtual users. It recorded
149 dropped iterations over 20,001 scheduled iterations. The
20,000-original grade counts 148 unissued planned originals.
All 19,852 issued originals settled. Failures were 16,451 HTTP
503 and 68 HTTP 409. Each route fell short of 95 percent timely
correctness. Search rose by 1.85 correct/s and aggregate timely
goodput fell from 167.20 to 163.05/s. The fresh fixtures, mixed
product changes and generator drops limit causal attribution.
The observed window fails the capacity gate.

Search produced 504 exact first pages, 238 exact continuations
and 191 exact linked Details through drain. The previous counts
were 472, 198 and 165. Normal entry refused or displaced 2,426
first pages. Native first-page grants occupied 94.93 permit-seconds
in the offer, compared with 77.60 previously. This gives 188.34
permit-ms per exact first page through drain, up from 164.41.
The candidate recorded 58 full and 36 singleton rosters across
95 retained openings. The previous run recorded 37 full and 17
singleton rosters across 81 retained openings. The average roster
fell from 5.83 to 5.31. The archived counters record final roster
sizes. They cannot distinguish late participants from originally
enrolled participants. Committed Detail holder groups had median
elapsed time of 88 ms, down from 103 ms.
[Permit and roster comparison](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-standard-book-mix-c/mixed-c/21314d3333cd52212ef214ac6f16fa7bf8bbdd9e/permit-comparison.json) ·
[Continuation refusal origins](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-standard-book-mix-c/mixed-c/21314d3333cd52212ef214ac6f16fa7bf8bbdd9e/continuation-origin.json)

| Publisher | In-offer peak depth | In-offer oldest age | Depth at client drain | Oldest at client drain | Verified documents |
| --- | ---: | ---: | ---: | ---: | ---: |
| Discovery | 58 | 3.710 s | 83 | 3.004 s | 53 of 53 |
| Subject | 61 | 4.047 s | 82 | 3.470 s | 53 of 53 |

Both queues started empty and were empty at the next observation
10.814 seconds after client drain. Replay returned the exact
original HTTP 201. The separate visibility canary reached
Discovery in 2.962 seconds and Subject in 13.139 seconds. A and
B both closed SSH before negotiation on the repeated probes.
This evidence covers the C diagnostic window. It leaves the
single-A full offer and target-rate publication acceptance open.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/current-standard-book-mix-c/run-mix-c.sh \
  21314d3333cd52212ef214ac6f16fa7bf8bbdd9e --run-c
```

Dependency preparation took 41.20 seconds. The native command
took 667.55 seconds and reused all 2,524 SQL analyses. The newer
[Book Source allocation and History seal](#combine-book-source-allocation-and-history-verification)
change runs on a separate product pin and is outside this mix.
[Native command output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-standard-book-mix-c/mixed-c/21314d3333cd52212ef214ac6f16fa7bf8bbdd9e/native-c.log) ·
[Lifecycle receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-standard-book-mix-c/mixed-c/21314d3333cd52212ef214ac6f16fa7bf8bbdd9e/native-c.jsonl) ·
[Fixed-arrival grade](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-standard-book-mix-c/mixed-c/21314d3333cd52212ef214ac6f16fa7bf8bbdd9e/grade.json) ·
[Publisher samples](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-standard-book-mix-c/mixed-c/21314d3333cd52212ef214ac6f16fa7bf8bbdd9e/queue-summary.md) ·
[Final input verification](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-standard-book-mix-c/mixed-c/21314d3333cd52212ef214ac6f16fa7bf8bbdd9e/final-input-match.log)

### Recheck a settled Book cut within the retained request

A `mxeq4jtr-c9494d33` reran the isolated mixed schedule with a
private FINAL verdict probe. It passed 97 assertions and scored
71.05/1.45/0.80 timely exact originals per second. Both indexes
covered all 21 acknowledged Creates and the replay matched. The
ordinary stage counters again saw 21 borrowed 409s and six borrowed
503s after presentation. The bound HTTP callback restored its own
async context and discarded the new verdict observer's context. The
returned trace contains zero detailed verdicts. It cannot attribute
those failures to a specific native condition. A separate smoke
case sets the observer inside the bound HTTP callback and records
the rank verdict under the same member and group as the read.

`e358002bf2b05` addresses one provable case without depending on
that attribution. A retained Book whose immutable rank, custody,
writer and erasure revisions still match may see a settled copy cut
move during FINAL. Stop that closing read and reuse the existing
bounded rank-delta reader once. Reuse the selected page only if its
exact versioned engine proof establishes that all intervening
copies are disjoint, or that the original cut is current again.
The second FINAL checks the rank, current parent, keyword and all
request disclosure on a new read-only snapshot. A relevant change,
missing proof or further move still uses the ordinary refusal and
independent fallback. Expired custody and unsettled copies keep
their original refusal path. The retained rank and cursor stay
unchanged.

A `mxeqoj2c-6d3c40e8` at `e358002bf2b05` ran the 16 reader
cases, the rank-delta case and the mounted Book journey in one
durable allocation. All 18 passed with zero file reruns. The two
new reader cases exercise one late settled cut. A versioned
disjoint reply closes the same ranked window after one native
history read and one engine check. A versioned matching reply
returns the existing restart and never calls disclosure. The
mounted journey verifies the new native SQL, exact first pages,
continuations, linked Details, durable replay, the two-index
rebuild and withdrawal. The following matched A run tests the
live recovery and the total permit cost per exact page.

```sh
# From e358002bf2b05 with the recorded durable-check overlay applied
bun scripts/remote-check.ts --allowed-hosts c,a --bind-source --estimate-ms 345000 --max-ms 980000 . -- \
  env BOOK_CREATE_PAIR=1 KERNEL_CHECK_CONCURRENCY=1 bun run --cwd services/kernel check --tests-only \
  test/search/book-rank-window-reader.test.ts test/search/discovery-book-rank-delta.test.ts test/search/book-word-filter-http.test.ts
```

[Mixed diagnostic grade](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-mixed-final-causes/grade.json) ·
[Returned stage and missing-verdict grade](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-mixed-final-causes/verdicts.json) ·
[Observer binding smoke](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-mixed-final-causes/binding-smoke.log) ·
[Durable A native result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/settled-book-cut-final/native.log) ·
[Durable A receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/settled-book-cut-final/receipt.jsonl)

### Matched A decision on late-cut recovery

A `mxer1b2r-184a0020` restored the same frozen 24-Book, 100-actor
fixture for each arm at `e358002bf2b05`. The control disabled only
the extra recheck on a moved settled cut. Both arms used the same
closing SQL and stage recording, one ordinary listener, 32 Normal
permits, 40 data connections and PostgreSQL durability. Both
ordinary publishers ran through seed publication, traffic and drain.
The candidate ran first. One pair measures a limited workload window.

Each arm issued all 20,000 scheduled arrivals at 750/150/100 per
second over 20 seconds. The scorer requires an exact first page,
continuation and linked Detail for a Search journey.

| Operation | Arm | Timely exact/s | Failed | Late exact | Successful HTTP p95 (ms) |
| --- | --- | ---: | ---: | ---: | ---: |
| Detail | Control | 63.25 | 13,706 | 29 | 839 |
| Detail | Recovery | 58.25 | 13,794 | 41 | 938 |
| Search | Control | 2.45 | 2,935 | 16 | 3,138 |
| Search | Recovery | 2.20 | 2,948 | 8 | 3,323 |
| Create | Control | 0.95 | 1,977 | 4 | 1,997 |
| Create | Recovery | 0.60 | 1,985 | 3 | 1,649 |

Both arms had zero undispatched or unfinished arrivals. Every
scheduled-arrival p95 is unscorable because fewer than 95% of
arrivals were exact by the cutoff. Subject and Discovery each had
zero pending homes and positions before traffic, at client drain
and after observation, so there was no oldest pending entry in
those samples. Both physical indexes contained all 23 acknowledged
control Creates and all 15 recovery Creates. A real replay matched
the acknowledged response in each arm.

The control recorded ten late settled-cut moves and all ten
retained reads refused. The candidate recorded two and passed the
second native closing proof in both. One resumed read returned
and the other still returned `index_not_ready` at a later check.
The sample shows one successful recovery. The two arms saw
different live cut and publication activity. That difference and
the single pair limit causal claims about overall capacity.

The Normal entry queue refused 2,740 first pages in the control
and 2,783 with recovery. Exact first pages through drain fell
from 89 to 61. Permit time per exact first page rose from
1,553.23 to 1,991.57 ms. Allocation to query accounted for
44.90% and 47.20% of total held time. The extra retry has
no demonstrated capacity gain here. `a9d77094db473` restores
the original restart and independent fallback for this case.
The four product and test files touched by the experiment match
its parent `3e04b172379e` byte for byte. Keep the direct Neon
work on fewer native Search exchanges and fewer Create writes.
Admission remains saturated under the combined offered workload.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/settled-book-cut-mix/run-a.sh e358002bf2b05
```

[Matched grade](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/settled-book-cut-mix/comparison.json) ·
[A receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/settled-book-cut-mix/native-a.jsonl) ·
[Input fingerprints](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/settled-book-cut-mix/inputs.sha256)

### Direct native History and Search exchanges

`0588ff6e91d80` replaces the locator trigger's insert and follow-up
shared-lock SELECT with one native insert-or-lock statement. The
locator still requires the exact account seal to be open. On C
`mxernfq9-d4286b90` passed the three real-connection guard cases.
The producer shared the hold until commit, a committed exclusive
seal refused a waiting producer, and a rollback removed the new
locator and guard. C `mxer9sjz-7494bd0b` passed 67 assertions in
the mounted durable Book birth case with this trigger installed.
It verified the retained Source, receipt, replay and erasure effects.

`95a73d37fa9c8` adds the indexed planner setting to the existing
read-only transaction setup for an initial public Subject identity
window. That saves one PostgreSQL submission for an opening with
keys. The live transaction keeps its original statement timeout and
planner setting. These two native changes follow the revision of
the A pair. The A throughput figures give them no capacity credit.

The first C run also exposed stale fixture assumptions about the active
partition, role bits and the SQL that closes Book content. The fixture
repairs use the configured partition and current role range, verify the
combined candidate statement, and count the closing content read that
retained evidence still owes. C `mxerubfp-f4a05e80` at `493382378264d`
passed the three remaining History cases and the native public Subject
identity case, with 177 assertions and zero file reruns. History covered
unique keys, rejected inputs and indexed eight-key paging at 64, 512
and 4,096 unrelated locators. The identity case observed exactly two
indexed transaction setup packets with zero standalone planner
statements. It also verified active release changes and live withdrawal.
The preceding C order and rollback cases and mounted Book receipt were
reused. Both C commands ran the tests-only entry point.

```sh
# From 493382378264d with the recorded durable-check overlay applied
bun scripts/remote-check.ts --allowed-hosts c --bind-source --estimate-ms 98000 --max-ms 480000 . -- \
  env BOOK_CREATE_PAIR=1 KERNEL_CHECK_CONCURRENCY=1 bun run --cwd services/kernel check --tests-only \
  test/history/schema.test.ts test/semantic/public-filter-projection.test.ts -- \
  --test-name-pattern 'locator seal progress|oversize locators|maximum locator keys|native public Subject identity batches'
```

Batch the next P0-8 opening changes and P1-1 writer changes before
another A comparison. Measure removed query submissions and the full
permit span for Search. Keep native authorization, durable Source,
replay and both publisher checks in the combined regression.

[Mounted Book verification](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/history-identity-native-setup/native-c.log#L128) ·
[History concurrency result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/history-identity-native-setup/recheck-c.log) ·
[Final focused verification](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/history-identity-native-setup/native-final-c.log) ·
[C receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/history-identity-native-setup/native-final-c.jsonl)

### Initial Subject writes and mixed Discovery allocation

`774aede0d5a7a` submits the Subject and its initial revision together.
The native function finishes the original Subject and privacy statement
before inserting revision one. The unverified agent denial suppresses
both inserts in the guarded path. Source allocation, the revision
authorship checks and the outer durable command keep their existing
boundaries. Both ordinary catalogue creation and the unlabeled account
agent entry use the same function.

`4ea92efdca689` reads the live Definitions pointer and the eligible
mixed Discovery generation in one native statement. The preparation
policy keeps its active-first ordering and rejects ambiguous active
generations. Request handlers still resolve the immutable release
body on demand and perform their current physical and disclosure
checks. The exact published Book view retains its existing opening.
This removes a lookup from ordinary mixed Discovery. Stock filtered
Book throughput still needs a matched measurement.

The combined C pin is `4ea92efdca689`. It uses the recorded durable
check overlay and covers birth, rollback, request ownership, ordinary
mixed Discovery and exact ranked Book reads on the mounted routes.
C rebuilt the native SQL analysis after the schema change. TypeScript
reported diagnostics outside the edited source lines, and the runner
continued into the mounted tests. C `mxes7kgb-c6330546` passed
the exact Book HTTP journey, the mounted Book birth and the mixed
request ownership case with 455 assertions across those three files.
The ordinary mixed fixture reached the active allocation but
stopped in retained population bootstrap and repair before its
first complete reply. C had previously reproduced the same
first-reply timeout at `bafe066333837`. B passed the same current
fixture file at `d06265989e760`. The origin of the current coverage
delay remains open. The identity birth tests failed separately
on a missing receipt key ring and an incomplete History declaration.
`9f009e48610ba` binds the real fixture receipts, uses native
History serialization and records coverage progress if mixed
Discovery times out.

```sh
bun scripts/remote-check.ts --allowed-hosts c --bind-source --estimate-ms 590000 --max-ms 1400000 \
  --returns services/kernel/.temp/schema-diagnostics . -- env BOOK_CREATE_PAIR=1 KERNEL_CHECK_CONCURRENCY=1 \
  bun run --cwd services/kernel check \
    test/semantic/book-canonical-birth.test.ts test/semantic/identity-epoch-cutover.test.ts \
    test/search/discovery-request-ownership.test.ts test/search/default-discovery.test.ts \
    test/search/book-word-filter-http.test.ts -- \
    --test-name-pattern 'authored Book birth|all named and unlabeled person|same transaction birth initialization|default discovery owns hydration languages|ordinary configured server returns current mixed discovery|ordinary Book filter HTTP'
```

[C output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/subject-revision-discovery/native-c.log)

### Coalesce publication authority bumps within the committing home

An ordinary Book creates two Access resources at one home. Revision
initialization and its explicit author grant each advance the home.
Subject initialization and the inline standing ballot supply the
other two advances. The native consumers compare generations and
epochs as change witnesses. A later standalone ballot revocation
still depends on the ballot invalidation trigger. It updates a field
outside the generic initialization trigger.

`165b7e422b6c0` retains those triggers and reuses the epoch advance only
when both the stored writer and the native tuple's inserting XID identify
the current transaction. The first change still holds the row through
commit. A move resets the writer along with the generation and epoch.
A rolled-back write never suppresses a later advance. Subtransaction
tuples that lack the matching top-level XID may advance again.

An isolated run used the pinned PostgreSQL 19 image and the exact
up and down migration bodies. Four ordinary invalidations in one
home and two in another produced one physical update per home. The
fixture also verified savepoint rollback, move reset, missing home
refusal and restoration of per-invalidation writes on migration down.
The mounted Book fixture measures actual authority writes in the
original Create transaction and compares the epoch on replay. The
Access fixture also measures the epoch on independent ballot revocation.
B `mxesgvd7-768a6232` at `165b7e422b6c0` passed 75 mounted
Book birth assertions, 32 independent ballot revocation assertions
and the dependency locking case. The final invalidator case reached
its first Source epoch observation and stopped on the retired
fixture board property. The fixture now reads the actual thread
policy and changes its current native owner row. The follow-up
reuses the passing birth, ballot and locking receipts.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/publication-authority-tx/run-native.sh
bun scripts/remote-check.ts --allowed-hosts b,c --bind-source --estimate-ms 520000 --max-ms 1250000 \
  --returns services/kernel/.temp/schema-diagnostics . -- env BOOK_CREATE_PAIR=1 KERNEL_CHECK_CONCURRENCY=1 \
  bun run --cwd services/kernel check --tests-only \
    test/semantic/book-canonical-birth.test.ts test/access/initial-subject-ballot-role.test.ts \
    test/content/hosted-publication-activation-currentness.test.ts -- \
    --test-name-pattern 'authored Book birth|initial ballot authority survives|dependency locking sorts|source, container, earliest erasure'
```

[Local PostgreSQL result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/publication-authority-tx/native-local-final.log) ·
[Mounted and authority checks](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/publication-authority-tx/native-remote.log)

### Confirm the first Book keyword scope with reserved dispatch

Eleven distinct successful fresh Book page captures in the C
`4ea92efdca689` fixture had median intervals of 129.48 ms from
allocation to capture, 25.15 ms from capture to query, and 38.52 ms
from presentation to FINAL. These are application intervals for one
mounted correctness fixture. The pre-capture interval contains the
named Source attachment and PIT reservation work. It remains the
largest measured span in this sample.

`4f029ad842332` moves the initial direct keyword scope lookup into
the post-commit check for a handed-off or reserved fresh Book
window. The live dispatch proof and the keyword evidence share a
statement snapshot. Both native work charges still apply. Query
pruning still requires the ready singleton original, and FINAL
still verifies that exact basis. Continuations retain their
original-basis check. The mounted test now requires one combined
dispatch, zero standalone initial keyword queries, and refusal
when the live keyword identity changes at closing.

The focused B batch at `9f009e48610ba` retests this Book path and
the failed owner fixtures. C and B retain their independent prior
receipts. A is pinned to the same product source for the ordinary
single-listener 750/150/100 offer with PostgreSQL durability and
both publishers. The run uses a newly frozen seed. The A overlay
records capture separately from allocation and engine query.

```sh
bun scripts/remote-check.ts --allowed-hosts b --slots 2 --bind-source --estimate-ms 440000 --max-ms 1100000 \
  --returns services/kernel/.temp/schema-diagnostics . -- env BOOK_CREATE_PAIR=1 KERNEL_CHECK_CONCURRENCY=2 \
  bun run --cwd services/kernel check --tests-only \
    test/search/book-word-filter-http.test.ts test/search/default-discovery.test.ts \
    test/semantic/identity-epoch-cutover.test.ts test/content/hosted-publication-activation-currentness.test.ts -- \
    --test-name-pattern 'ordinary Book filter HTTP|ordinary configured server returns current mixed discovery|all named and unlabeled person|same transaction birth initialization|source, container, earliest erasure'
bash .temp/neon-performance-audit/neon-direct-batch/book-dispatch-mixed/run-a.sh 9f009e48610ba5179bdb43f5a1d979569255e8f1
```

[Current mounted timing evidence](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/subject-revision-discovery/mounted-first-page-stages.json) ·
[B native fixture recheck](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-dispatch-owner-recheck/native-b.log) ·
[A mixed run](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-dispatch-mixed/native-a.log)

B `mxet1dio-20fb5c64` reused the SQL analysis and passed the
377-assertion exact ranked Book case, including one combined
keyword dispatch and zero standalone initial keyword lookups.
It passed the ordinary mixed fixture with 1,859 assertions,
covering exact order, continuations, current withdrawal and
physical replacement. The Content epoch invalidator case passed.
The native Subject rollback and retry also passed. The named
account agent fixture expected revision one for every response.
A named birth creates revision one and then records the label
in revision two through the existing identity command. The
updated fixture verifies each native revision, their shared
transaction and the unchanged ledger on repeated delivery.
[Passing Book receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-dispatch-owner-recheck/native-b.log#L479) ·
[Mixed fixture receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-dispatch-owner-recheck/native-b.log#L556) ·
[B run receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-dispatch-owner-recheck/native-b.jsonl)

### Use the original owner proof at named Book START

`4e8e0b28d7c7d` uses the existing native original binding for the
registration, target, Definition, Source and active partition on
the named START statement snapshot. The former query read each
of those keys individually and then read them again in the
original binding. The pending-key check now uses the single
covered key array, including the applicable catalogue text
keys. PLAN still locks its registration and reference. START
still proves the visitor's own observation, page, reference,
release and owner epoch. The pending, population fence and
current change checks continue to control whether the page opens.

The pinned local PostgreSQL 19 fixture applied all migrations,
planned the new START statement, refused missing visitor custody
and confirmed the installed function matches the committed dump.
The focused mounted check at `5308a5006b8d2` covers the positive
path, exact continuations, withdrawal and replay. The A mix
already running at `9f009e48610ba` measures the prior START body.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/named-start-owner/run-local.sh
bun scripts/remote-check.ts --allowed-hosts b,c --slots 2 --bind-source --estimate-ms 530000 --max-ms 1120000 \
  --returns services/kernel/.temp/schema-diagnostics . -- env BOOK_CREATE_PAIR=1 KERNEL_CHECK_CONCURRENCY=2 \
  bun run --cwd services/kernel check --tests-only \
    test/search/book-word-filter-http.test.ts test/semantic/identity-epoch-cutover.test.ts -- \
    --test-name-pattern 'ordinary Book filter HTTP|all named and unlabeled person'
```

[Local PostgreSQL result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/named-start-owner/native-local.log) ·
[Mounted output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/named-start-owner/native-mounted.log)

B `mxeteek7-053e65ae` passed 374 assertions for the installed Book
journey and 38 assertions for named and unlabeled agent birth. It
used `5308a5006b8d2`, the recorded durability overlay and zero file
reruns. The Book case included exact continuations, withdrawal,
replacement of the published generation and durable replay. The
agent case verified the native revision sequence and exact replay.
[B receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/named-start-owner/native-mounted.jsonl)

### A mixed diagnostic after keyword dispatch coalescing

Isolated A run `mxet2trj-388358e7` pinned `9f009e48610ba` and
completed the 76-assertion fixture. It used one CLI listener,
40 HTTP connections, 32 normal permits, 32 queued requests and
two funded returns. PostgreSQL reported `fsync`,
`synchronous_commit` and `full_page_writes` enabled. Both
publishers ran throughout. The fixed run seed covered 24 Books
and 100 actors. Both physical indexes covered the seed before
the 20-second 750/150/100 schedule. This pin predates the START
reuse and combined Source allocation changes.

| Operation | Offered | Timely correct/s | Failed | Late correct | Unissued | Correct HTTP p95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Exact Detail | 15,000 | 61.45 | 13,740 | 31 | 0 | 782 ms |
| Exact two-page Search and linked Detail | 3,000 | 3.00 | 2,930 | 10 | 0 | 3,036 ms |
| Durable Create | 2,000 | 0.95 | 1,977 | 4 | 0 | 1,972 ms |

All 20,000 planned actions were issued and settled. The aggregate
failure statuses were 18,621 HTTP 503 and 26 HTTP 409. Scheduled-arrival
p95 was undefined for all three operations because fewer than 95%
were correct by their cutoff. The table's HTTP p95 only describes
correct results. All 23 durable Creates were covered by both
publishers at client drain and were present in each physical index.
The Discovery and Subject queues had zero pending homes and zero
positions before offer, at drain and after observation. Oldest
pending age was absent in each snapshot. The sampled Create replay
returned the exact durable acknowledgement.

The normal entry queue being full accounted for 2,734 of the 3,000
first-page attempts. Of the 103 exact first pages, 71 reached an
exact second page and 70 had an exact linked Detail. The second
page returned 26 restart responses, five index-not-ready responses
and one overload. Those outcomes still govern capacity after first
admission. Across 147 observed Search permit intervals, median
hold was 936.62 ms. Presentation to FINAL accounted for 27.73% of
summed permit time, allocation to capture for 26.25%, and capture
to query for 14.04%. These application intervals cover concurrent
work and limit where to investigate. They do not isolate an
individual SQL or engine service time. The fixture passed its
integrity checks and missed all three throughput targets.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/book-dispatch-mixed/run-a.sh 9f009e48610ba5179bdb43f5a1d979569255e8f1
python3 .temp/neon-performance-audit/neon-direct-batch/book-dispatch-mixed/grade-stages.py
```

[Run receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-dispatch-mixed/native-a.jsonl) ·
[Scheduled outcomes and publication queues](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-dispatch-mixed/grade.json) ·
[Search permit attribution](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-dispatch-mixed/stage-grade.json)

The Q3 source review rules out replacing the installed Book FINAL
with the existing generation and Book home cut alone. An imported
statement source or agent erasure can change the response while those
values remain current. Ordinary PIT also owes current physical
incarnation, page seal and cursor custody. Stock retained FINAL
already checks the rank, keyword identity and Source parent together.
Signed rank is disabled in this A fixture.

The published Summary can reuse the live activation already proved
on the closing snapshot. That alone removes one index lookup from
its existing statement and saves zero submissions. Combining the
bounded Summary and List inputs could save one submission on covered
cards. It would still owe separate eligibility checks, List security
floors, and the existing fallback on incomplete inputs. Defer it until
the held-time evidence attributes a material share to those reads.
[Candidate content close](../../../services/kernel/src/semantic/search-candidate-page.ts#L525) ·
[PIT FINAL](../../../services/kernel/src/search/public-filter-consumer.ts#L6643) ·
[Stock retained FINAL](../../../services/kernel/src/search/book-rank-window-reader.ts#L140)

### Allocate the Source set in the single-label Book birth

`75864dd7f4171` allocates the original command's Source set as the
first statement of the existing PostgreSQL Subject and revision
function. The combined branch requires an ordinary authored
single-label Book, its declared Subject, the exact actor, and
zero statement targets. The native function checks the home and
returns the allocated revision for the existing Source set issuer.
The durable command still owns membership collection, sealing,
authorship, History, receipts and publisher enrollment. The
standalone allocation remains for multilingual and generic creation,
and account-agent creation supplies no implicit allocation.

On disposable PostgreSQL 19 the full migrations and compiled Reylo
statement passed. The fixture verified Source, Subject, canonical
label and revision in one native transaction, refused a mismatched
home, created a fallback Person without a Source allocation and
verified rollback after a rejected Subject insertion. The installed
function matches the schema dump. The mounted Book suite counts the
eliminated standalone submission on its three single-label cases
and retains it on the multilingual case.

C `mxetyfic-7cb687cd` passed the 79-assertion mounted Book case
and the nine-assertion generic Subject rollback and retry at
`75864dd7f4171`, with zero file reruns. The Book case verified
sealed Source membership, the current label Page, erasure
inventory and durable HTTP replay. This check used the recorded
durability overlay and the tests-only entry point. The first
placement was stopped during setup to apply the durability overlay.
Cold SQL analysis took 358.74 of the 461.96 seconds measured by
the successful Kernel check.

One isolated A mix at the same product revision now covers the
combined START reuse and Source birth. It uses the existing
20-second 750/150/100 schedule, one listener and both publishers
with durability. The membership is frozen within this new arm.
Compare the result with the earlier A timing diagnoses using the
same scoring and phase boundaries. Keep fixture variation separate
from any claim of causal improvement.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/book-native-source/run-local.sh
bash .temp/neon-performance-audit/neon-direct-batch/book-native-source/run-mounted.sh 75864dd7f4171
bash .temp/neon-performance-audit/neon-direct-batch/book-source-start-mixed/run-a.sh 75864dd7f4171
```

[Native and compiled adapter result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-native-source/native-local-with-adapter.log) ·
[Mounted acceptance](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-native-source/native-mounted.log) ·
[C receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-native-source/native-mounted.jsonl) ·
[Combined A output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-source-start-mixed/native-a.log)

### Discovery filter compilation probe

A P0-10 candidate compiled only the requested polarity at each
leaf and derived dependency properties from admitted predicates
without building a discarded engine query. Against `8ed31ba8bda92`
it produced identical query trees and conditions for 157 filters,
including nested negation, mixed owner kinds and qualifiers. The
consumer matched 238 admitted outputs and 76 refusals, with and
without a registry. Sixty-six admitted outputs included the
observed qualifier dependency.

Six alternating local windows compiled the ordinary Book predicate
25,000 times per arm. The median paired wall-time reduction was
0.87%, with individual results from a 2.21% regression to a 4.07%
improvement. The change was withdrawn. It did not justify another
mounted regression or a capacity claim.

[Probe command source](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/discovery-compile-polarity/compare.ts) ·
[Probe result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/discovery-compile-polarity/comparison.log)

### Combine the Book label's visibility and canonical home counts

`ddb21fb86c9bc` gives the initial native label body one way to
fold the visible increment into the canonical label trigger's
existing home update. It applies when that trigger verifies the
exact born Subject, first revision, current erasure Source and
seeded name. It still advances the native identity witnesses and
requeues Subject Page bootstrap when a home first becomes visible.
If the exact name proof fails, the existing independent increments
still apply. The Subject insertion and identity mapping keep their
own current home writes.

The PostgreSQL 19 probe measured two label-phase home writes before
the migration and one after for an exact initial label. Both advanced
the canonical generation by two and visible count by one. A changed
name used two writes in both cases and produced the actual label.
Both arms advanced a completed Subject Page bootstrap to its next
pending revision on first visibility. The installed functions matched
the schema dump. The mounted fixture measures the entire Create
transaction and its unchanged counters on replay. The bulk error
fixture now injects an error at the actual native Subject write
and uses its own receipt key. B `mxeumbyf-0f4a17d4` at
`ddb21fb86c9bc` passed 79 Book assertions and 21 batch error
assertions. It verified three home writes in the exact single-label
Create, unchanged durable replay and request-scoped error reporting.
The A mix predates this change.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/book-partition-counters/run-local.sh
bash .temp/neon-performance-audit/neon-direct-batch/book-partition-counters/run-mounted.sh ddb21fb86c9bc
```

[PostgreSQL comparison](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-partition-counters/native-local-bootstrap.log) ·
[Mounted output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-partition-counters/native-mounted.log) ·
[B receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-partition-counters/native-mounted.jsonl)

The next P1-1 candidate can defer the counter values to label close
only while retaining the original home-row lock at Subject insertion.
The native Source, authorship and initial self-mapping code do not
read those counters before the label. The changed-name fallback
depends on positive canonical population, so it must apply any
deferred Subject and self-mapping deltas before refreshing the
name. An absent home still needs the existing UPSERT. A scoped birth
that ends without consuming its deferred work must fail the original
commit guard.

A two-session PostgreSQL 19 check compared the existing UPDATE with
an early `FOR NO KEY UPDATE` on the actual counter table. Each
blocked same-home `FOR SHARE NOWAIT` with `55P03`, allowed the
unrelated home and ordinary committed reads, and released on rollback.
The row-lock probe does not measure WAL or a full deferred birth.
The next native comparison must observe exact counters and bootstrap
wake, the changed-name fallback, rollback before label close and
retained replay. Measure WAL as well as physical UPDATEs because the
early tuple lock has its own cost.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/book-partition-counters/run-local.sh --lock-only
```

[Two-session lock result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-partition-counters/native-lock.log)

### A mixed diagnostic on the combined START and Source birth

Isolated A `mxeubm1i-5afd5af7` pinned `75864dd7f4171`
and passed 82 fixture assertions. Both physical indexes covered
the new 24-Book seed before the offer. The 20-second schedule used
one listener, 32 normal permits, 40 HTTP connections, durability,
and both publishers. This pin includes the original owner proof at
START and one-exchange Book Source allocation. It predates the
partition counter changes.

| Operation | Offered | Timely correct/s | Failed | Late correct | Unissued | Correct HTTP p95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Exact Detail | 15,000 | 67.55 | 13,622 | 27 | 0 | 662 ms |
| Exact two-page Search and linked Detail | 3,000 | 5.80 | 2,866 | 18 | 0 | 2,753 ms |
| Durable Create | 2,000 | 1.15 | 1,974 | 3 | 0 | 1,885 ms |

All 20,000 planned actions were issued and settled. Failures
included 18,432 HTTP 503 and 30 HTTP 409. Scheduled-arrival p95
and p99 were unavailable because fewer than 95% finished correctly
by cutoff for each operation. Both publishers covered all 26
durable Creates at drain, both physical indexes contained all 26,
and the sampled replay matched. Both queues had zero pending homes
and positions and no oldest pending age before the offer, at drain
and after observation.

The normal entry queue refused 2,687 Search first pages. Of 177
exact first pages, 136 reached an exact continuation and 134
finished the complete linked Detail through drain. Across 121
observed Search permit intervals, median time held was 1,149.69 ms.
Presentation to FINAL used 35.36% of the summed permit time.
Allocation to capture used 18.63% and capture to query used 12.15%.
Some retained-rank paths recorded allocation to query directly,
accounting for another 17.45%. The new seed and different mix of
accepted paths prevent isolating the effect of the source changes.
The scoring result misses each capacity requirement.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/book-source-start-mixed/run-a.sh 75864dd7f4171
python3 .temp/neon-performance-audit/neon-direct-batch/book-source-start-mixed/grade-stages.py
```

[Run receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-source-start-mixed/native-a.jsonl) ·
[Scheduled outcomes and queues](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-source-start-mixed/grade.json) ·
[Search permit timing](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-source-start-mixed/stage-grade.json)

### Apply exact Book counters once at initial label close

`dc91cab5c9b62` scopes the deferred home deltas to the native
single-label Book path with original Source allocation. The Subject
insert acquires the same-home lock before revision and identity work.
The creation self-mapping contributes its generation delta to that
exact request. The verified initial label then applies population
`+1`, canonical generation `+4` and visibility `+1` in one update.
The name-mismatch path flushes the earlier deltas before it refreshes
the Subject's name. An absent home takes the existing UPSERT.
The always-on native Source commit guard refuses a deferred birth
that reaches commit before closing its counters.

Disposable PostgreSQL 19 measured three home-row writes in the
previous single-label path and one in the candidate. The mismatched
name used three writes on the candidate and four on the control.
The absent home used three on both. All three preserved the exact
counter deltas, first-visibility bootstrap wake, title and sealed
Source membership. The unclosed birth reached the commit guard,
which rolled back its Subject, Source set and identity mapping.
All six installed native functions matched the schema dump.
A second session refused the Rating-style same-home lock while an
actual native Book had paused after Subject insertion. Committed
counter reads and an unrelated home were available. Rollback
released the lock.

In 24 local samples per arm, median WAL between the native Source
allocation and label close was 11,632 bytes on the control and
11,420 on the candidate, 1.82% less. Samples ran in one disposable
database over fresh homes. This comparison scopes the measured
savings to the native portion of Book birth. B `mxev5tff-fd4c49cf`
passed 79 mounted HTTP assertions at `dc91cab5c9b62`. It observed
one home write on each exact single-label case, four on the
multilingual control, and stable counters on replay. The earlier A
mix qualifies its own source only. The indexed-read and durable-commit
controls use the separate private PostgreSQL fixture on A.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/book-deferred-home/run-local.sh
bash .temp/neon-performance-audit/neon-direct-batch/book-deferred-home/run-local.sh --native-lock-only
bash .temp/neon-performance-audit/neon-direct-batch/book-deferred-home/run-mounted.sh dc91cab5c9b62
bash .temp/neon-performance-audit/neon-direct-batch/a-database-controls/run-a.sh 75864dd7f4171
```

[Counter, rollback and WAL result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-deferred-home/native-commit-and-wal.log) ·
[Native Book lock probe](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-deferred-home/native-lock.log) ·
[Mounted output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-deferred-home/native-mounted.log) ·
[B receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-deferred-home/native-mounted.jsonl) ·
[A database controls](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/a-database-controls/native-a.log)

### Isolated A PostgreSQL controls

A `mxev15hx-c0288298` used the pinned PostgreSQL 19 image and
the repository's database capacity control at `75864dd7f4171`.
The private disk-backed database contained one million indexed
account rows. The script verified `fsync`, `synchronous_commit`
and `full_page_writes` before running each operation with
24 clients, a 4-CPU and 2-GiB container, and 30-second offers.
Each successful read had one observed index scan, and each
successful write had one observed updated row.

| Control | Offered/s | Successful/s | p95 | p99 |
| --- | ---: | ---: | ---: | ---: |
| Indexed point reads | 2,200 | 2,195.52 | 0.365 ms | 0.456 ms |
| Indexed point reads | 16,000 | 15,982.44 | 0.258 ms | 0.338 ms |
| Durable row commits | 550 | 551.04 | 1.720 ms | 3.032 ms |
| Durable row commits | 5,500 | 5,499.05 | 1.823 ms | 4.740 ms |

The control recorded zero skipped requests, failures and retries
in all four windows. It passed the 2,000 indexed reads/s and
500 durable commits/s floors for this physical setup. Mixed API
capacity and large-data placement still require their own evidence.
The host returned exit zero and the raw reports and compressed logs
are present in the evidence directory.

The host reported one nominal 1-TiB data device. At 10 billion
logical records, the nominal ceiling is 110 bytes per record
before filesystem use, WAL, either search projection, and free
space for maintenance and rebuilds. The control table alone
occupied 189.75 bytes per row at one million rows. This compares a
specific synthetic table with the device ceiling. The actual large
scenario still needs a declared object mix and measured physical
footprint for its own rows, indexes and projections before placement.

[A command output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/a-database-controls/native-a.log) ·
[A terminal receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/a-database-controls/native-a.jsonl) ·
[Returned settings and results](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/a-database-controls/artifacts/summary.json)

### Read published Book card closing inputs together

`68554f3bdea60` joins the covered Book Summary and List input
reads on the existing repeatable-read FINAL client when both use
the prepared anonymous Access path. Each reader still checks its own
IDs and visibility. List checks its own stored security floors,
guarded home and directory evidence, and current facts.
Summary checks its edition and lookahead. The List read accepts
the prefetched row only for its own prepared input, client and
database deadline. The existing independent readers handle other
card shapes and oversized packets.

Disposable PostgreSQL 19 checked the real compiled opening,
guarded and stale-guard input packets. Each combined packet matched
the two separate packets, including the absent embedded Access
observation for a stale guard. All three cases sent one statement
instead of two. In four alternating 100-iteration windows the
local median changed from 97.73 ms to 43.42 ms. This measures only
the paired native reads in the same transaction.

Mounted B `mxevlpi4-a5af046f` used `68554f3bdea60` with durable
settings and both ordinary publishers. Its first attempt reached
252 assertions, then refused the pre-withdrawal first page with a
409 after the Subject home position changed during the request.
The runner's isolated retry passed all 407 assertions and returned
exit zero. It covered exact first pages, retained continuations,
durable creation and replay, both publication paths, physical
Discovery replacement and current withdrawal. The warm first page
executed one joined statement. A deliberately changed List floor
after the real withdrawal forced stock recovery and returned the
exact remaining IDs.

The paired A diagnostic compares `dc91cab5c9b62` with
`68554f3bdea60` on one listener. It clones a single seed for the
two arms, keeps the 32-permit and 40-connection bounds, and offers
750 Detail, 150 Search journeys and 100 durable Create requests
per second for 20 seconds per arm. The control runs first. Both
arms retain the same durability and publisher configuration.
Run `mxevvrlv-a87ff40e` settled with exit zero and 159 assertions.
Both arms verified identical seed, query reference, roster and caps,
and the exact source of each variant. The harness issued and settled
all 20,000 planned originals per arm with zero unissued or unfinished
arrivals.

| Operation | Offered/s | Control correct/s | Join correct/s | Failed control / join | Late correct control / join |
| --- | ---: | ---: | ---: | ---: | ---: |
| Exact Detail | 750 | 67.05 | 62.95 | 13,633 / 13,719 | 26 / 22 |
| Exact two-page Search with linked Detail | 150 | 3.95 | 4.15 | 2,908 / 2,891 | 13 / 26 |
| Durable Create | 100 | 0.90 | 1.20 | 1,977 / 1,972 | 5 / 4 |
| Total | 1,000 | 71.90 | 68.30 | 18,518 / 18,582 | 44 / 52 |

Failures were 18,495 / 18,562 HTTP 503 and 23 / 20 HTTP 409.
Every route and arm had fewer than 95% correct by the cutoff, so
scheduled-arrival p95 and p99 were unavailable. The control and
join published 23 / 28 durable Creates to both physical indexes.
Both replayed the sampled original 201 exactly. Subject and
Discovery each sampled zero pending homes and positions with no
oldest item before offer, at client drain and after observation.
Peak depth during the offer remains unmeasured.

The exact first-page / continuation / linked Detail totals through
drain were 126 / 94 / 92 on the control and 136 / 111 / 109 on the
join. Observed Search permit time through drain was 152.87 / 153.40
seconds over 114 / 115 intervals. Presentation to FINAL spent
53.90 / 54.08 seconds and held interval medians were 1,286.12 /
1,429.17 ms. Time divided by exact first pages decreased from
1,213.25 to 1,127.97 ms as the number of exact first pages rose.
The raw occupied time and closing share of roughly 35.3% stayed
nearly the same. The sampled HTTP sessions averaged 4.17 / 3.96
active and 15.42 / 15.83 idle in a transaction across all routes.

At entry, 2,727 / 2,706 of 3,000 Search originals hit the shared
normal queue cap. Under those observed admission outcomes, even
completing every other original on time would produce only
13.65 / 14.70 correct Search journeys/s. The queue refusals dominate
the loss. Next attribute the occupied interval on the stock first
page by native checkout and external engine wait. Where owner
reads have drained, use the existing funded return to park bounded
external work. Keep the current FINAL source and disclosure proof.
The signed-rank path already uses this hook. A stock-path change
needs to show both lower permit occupancy and more correct
originals at the same caps.

`f611172c48bbb` withdraws the join and restores the measured
control kernel source, schema and tests. The join removed one
native round trip in isolation. The one same-seed pair showed
lower Detail and aggregate throughput with essentially the same
total Search permit spend. The fixed arm order and one window per
arm leave the cause of the Detail change open. No mixed capacity
gain was credited to the join. Oxfmt and Oxlint passed on the five
candidate files. The native runner used tests-only mode.

The two load windows took 20 seconds each. SQL analysis took
380.71 seconds and each arm's cold seed publication took several
minutes. Both arms shared the SQL analysis setup. Reuse the
complete control and bundle the next A qualification across
ready changes.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/book-card-close-inputs/run-local.sh
bash .temp/neon-performance-audit/neon-direct-batch/book-card-close-inputs/run-mounted.sh 68554f3bdea60
bash .temp/neon-performance-audit/neon-direct-batch/book-card-close-paired/run-a.sh dc91cab5c9b62 68554f3bdea60
```

[Native query comparison](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-card-close-inputs/native-query-comparison.log) ·
[Mounted output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-card-close-inputs/native-mounted.log) ·
[B receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-card-close-inputs/native-mounted.jsonl) ·
[Paired A output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-card-close-paired/pair-a.log) ·
[A receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-card-close-paired/pair-a.jsonl) ·
[Scheduled outcomes, queues and timing grade](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-card-close-paired/comparison.json)

### Park the original Book PIT open under queued normal work

On A `mxevvrlv-a87ff40e` control, 45 of 114 Search permit
intervals lasted at least 1.8 seconds and accounted for 87.80 of
152.87 occupied seconds. Allocation to capture used 28.23 seconds.
That includes Source validation and PostgreSQL retention as well
as the engine open. It sets an upper bound for savings in that
stage at the observed service prices. The same artifact recorded
26 of 83 retained stock openings with only one member.
The request-level trace does not isolate time in the engine POST.

The capture's before- and after-open reads verify the physical UUID.
The ranking read independently verifies the allocation, calendar and
document mapping. The existing readiness cases keep UUID fixed and
change the comparator, allocation, credit or fact format. Each of
those cases still needs the canonical refusal. Keep that format
proof and actual FINAL under the original bound.

`710e7d5da53c` uses the existing funded normal return only for
the physical PIT POST when unrelated normal work is already queued,
the omitted-owner reads have drained, and the original request is
serving without stock-rank partners. The Source claim has committed
before the yield. Its before- and after-open identity checks,
durable adoption and FINAL stay in their original order. The
request closure keeps a received PIT locator even if admission
refuses the return. Custody uses the existing exact deletion and
claim abort. An uncertain POST keeps the original durable claim.

B `mxex7vi5-2deb6370` at `710e7d5da53c` passed all five
native PIT cases, including exact deletion and bootstrap abort
when the response arrives and admission refuses the return. The
combined run exited 1. The mounted fixture blocked the PIT before
waiting for a SQL statement that runs inside its later adoption.
It timed out twice before exercising the parked permit. The
frozen runner used global compiler mode because its Git snapshot
lacked the parent object. It reported 474 unique diagnostics,
one in the existing Book fixture assertion and none in the
changed application files. `824edb754f348` replaces the unsafe
assertion cast. The remaining diagnostics span 150 other files.

B `mxexk52h-7fe9f2e3` at `9d372e27d894` returned exit
zero and passed 396 assertions on its first attempt. The corrected
fixture queued independent Detail while the Source attachment was
held. It got the full Detail while the real Book PIT POST was
still blocked on the single-permit listener. The Book then
returned the exact page. The rest of the mounted journey verified
continued rank, current withdrawal, durable replay and physical
replacement with both publishers. It reuses the native
lost-return check on identical application source and schema.

A `mxexvamf-320ab0bd` compared `7e031d157e419` and
`824edb754f348` with the same seed, schema, stock listener,
32 normal permits, 40 database connections and both native
publishers. The latter has the application source from the
corrected fixture. The run returned exit zero and 147 assertions.

| Operation | Offered/s | Stock correct/s | Yield correct/s | Failed stock / yield | Late correct stock / yield |
| --- | ---: | ---: | ---: | ---: | ---: |
| Exact Detail | 750 | 72.00 | 70.60 | 13,529 / 13,547 | 31 / 40 |
| Exact Search and linked Detail | 150 | 5.05 | 5.05 | 2,882 / 2,886 | 17 / 13 |
| Durable Create | 100 | 1.05 | 0.90 | 1,975 / 1,979 | 4 / 3 |
| Total | 1,000 | 78.10 | 76.55 | 18,386 / 18,412 | 52 / 56 |

Stock issued all 20,000 originals and the yield arm issued
19,999, with one unissued Detail. No issued request remained
unfinished. Failures included 18,349 / 18,382 HTTP 503 and
37 / 30 HTTP 409. Scheduled-arrival p95 and p99 were unavailable
for all three operations because fewer than 95% completed
correctly by cutoff. The exact first-page, continuation and
linked Detail counts through drain were 162 / 119 / 118 on stock
and 159 / 119 / 114 with the yield. The normal queue rejected
2,718 / 2,695 Search first pages before work began.

Both publishers indexed all 25 / 21 durable Creates and verified
the sampled exact replay. Subject and Discovery each had zero
pending homes or positions and no oldest pending item before
offer, at client drain and after observation. Peak queue depth
during the offer remains unmeasured.

Measured Search permits were held for 144.76 / 137.20 seconds,
a 7.56-second reduction. Stock recorded one reacquisition gap
of 3.71 ms and the yield arm recorded 40 gaps totaling 7.39
seconds. The gaps include scheduling and can only price time
outside a recorded permit, while the mounted case proves the
targeted PIT wait can be moved. The transport trace missed the
Book calls because the pre-bound request restores its async
context at dispatch. Permit tracing used the admission context
directly and still captured releases and reacquisitions. The
PIT-only elapsed share and finer stage timings are unavailable
for this pair. Route scores and checkpoint outcomes are intact.

`558459142e31` withdraws the yield and restores the tested
control application and schema. It keeps the fixture's independent
type narrowing. Lower permit occupancy produced no additional
timely Search and the other two routes delivered fewer correct
originals. This one fixed-order pair does not isolate the cause
of their decline. HTTP PostgreSQL sessions averaged 14.92 / 14.87
idle in a transaction and 4.09 / 4.07 active across the mix.
Focus the existing single-snapshot work on time spent holding a
native transaction between actual owner commands. Retain current
Source, rank and disclosure checks. The queue-size and external
wait adjustments already compared do not qualify the capacity
floor. Reuse this pair for the decision.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/stock-pit-open-parking/run-mounted.sh 710e7d5da53c
bash .temp/neon-performance-audit/neon-direct-batch/stock-pit-open-parking/corrected-http/run-mounted.sh 9d372e27d894
bash .temp/neon-performance-audit/neon-direct-batch/stock-pit-open-parking/paired-a/run-a.sh 7e031d157e419 824edb754f348
```

[Matched A decision](#read-published-book-card-closing-inputs-together) ·
[Same-UUID format cases](../../../services/kernel/test/search/book-readiness.test.ts) ·
[Focused B check](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/stock-pit-open-parking/native-mounted.log) ·
[B receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/stock-pit-open-parking/native-mounted.jsonl) ·
[Corrected HTTP output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/stock-pit-open-parking/corrected-http/native-mounted.log) ·
[Corrected HTTP receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/stock-pit-open-parking/corrected-http/native-mounted.jsonl) ·
[Paired A output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/stock-pit-open-parking/paired-a/pair-a.log) ·
[A receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/stock-pit-open-parking/paired-a/pair-a.jsonl) ·
[Scheduled outcomes, queues and permit grade](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/stock-pit-open-parking/paired-a/comparison.json)

### Book storage floor on A

Neon's all-Book sensitivity case uses one ordinary authored
single-label Book per logical record. Retain the Subject, its first
revision and its original sealed Source set for every Book. The
placement assumes both Subject and Discovery projections on A.
In disposable PostgreSQL 19 at `68554f3bdea60`, the installed
catalog shows 57, 48 and 37 bytes of mandatory fixed-width
attributes in those three rows respectively. The bound counts
one row of each per Book. The other stored rows and values,
heap metadata, PostgreSQL indexes, both Search projections,
WAL and rebuild headroom all add space.

| Books | Lower bound | Nominal 1 TiB device |
| ---: | ---: | --- |
| 1 billion | 132.25 GiB | Footprint still open |
| 3 billion | 396.74 GiB | Footprint still open |
| 10 billion | 1,322.48 GiB | Cannot fit |

The extended catalog calculation at `bd361cf327856` includes one
live English label Fact, its term head, one original Source member,
and the two resource initialization rows created for each authored
Book. The ordinary single-label mounted fixture already observed
15 distinct erasure locators and 15 Source records per fresh Book.
The second column below counts the authored rows. The third adds
those exact inventory rows for the case in which all Books and
their original erasure inventory remain live. Both sums omit
variable-width fields, heap overhead, PostgreSQL indexes, both
Search projections, WAL and rebuild space.

| Authored Books | Authored row floor | Floor with original erasure inventory |
| ---: | ---: | ---: |
| 1 billion | 378.12 GiB | 1,411.89 GiB |
| 3 billion | 1,134.35 GiB | 4,235.66 GiB |
| 10 billion | 3,781.17 GiB | 14,118.85 GiB |

The 1 TiB placement fails all three intact-inventory cases. At
3B and 10B the authored rows alone exceed the device. Partitioning
can improve routing and maintenance without reducing those bytes.
Compare larger placement with a representation that shares the
transaction-level provenance while leaving each original record
and role independently discoverable and erasure resumable. The
mixed-object case still needs a pinned mix, actual PostgreSQL and
Search footprints, and rebuild headroom.

A read-only SSH check reached all three configured check hosts.
`df -B1` reported 631.63 GiB available on A, 1,281.27 GiB on B,
and 694.29 GiB on C. For each host the check directory and Docker
root reported the same volume totals. B had the most available
space and was still 130.62 GiB below the 1B intact-inventory floor,
before either index, PostgreSQL storage overhead, and rebuild
headroom. Running this layout with 1B authored Books requires
another placement.
[Check-host storage observation](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/erasure-home-partitions/check-host-capacity.json)

```sh
bash .temp/neon-performance-audit/neon-direct-batch/book-scale-floor/run-local.sh
bash .temp/neon-performance-audit/neon-direct-batch/book-scale-required-rows/run-local.sh
```

[Catalog calculation](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-scale-floor/catalog.sql) ·
[Native result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-scale-floor/floor.log)


[Extended catalog and multiplicities](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-scale-required-rows/catalog.sql) ·
[Extended native result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-scale-required-rows/result.log) ·
[Mounted birth inventory and replay](#combine-the-book-labels-visibility-and-canonical-home-counts)

### Named Source FINAL effective-home probe

The existing native timing has 16 exact width-eight Book closures
with a mean 25.00 ms transaction and 18 submissions. Named Source
FINAL accounts for 5.46 ms of that total, and the already-co-located
candidate content read accounts for 0.73 ms. The native rank seal
and FINAL use the same repeatable-read transaction. FINAL still owns
original settlement, active Source, coverage, current pending keys
and retained children. Reading those base rows from a sibling
writable CTE would see the old page and execution versions.

A direct indexed behind-home read can reuse ACK protocol zero and
the exact absence of a receiver subscription already proved in
named FINAL. A disposable PostgreSQL 19 probe observed exact
equivalence for zero behind homes, the earlier of two behind homes
and absent original preparation. Its 1,920 calls per arm changed
median component elapsed from 0.125 to 0.099 ms. The measured saving
is about 0.026 ms and removes no submission. The candidate was
withdrawn before a mounted run. Receiver-subscription and mixed
capacity tests were left unrun for this path.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/named-book-behind/run.sh
```

[Exact closing timing](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-closing-packets/native-a.log) ·
[Indexed candidate parity and time](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/named-book-behind/local-fixed.log)


### Reuse Source enrollment for original authorship

In `bd361cf327856`, the existing original erasure Source statement
proves the exact new Subject and its first creation revision in
the current command. Both native resource validators consume that
evidence during grant initialization. The native manifest tracks
each initializer separately and the transaction still writes both
grants. A subsequent Terms revision retains its ordinary validator.

B `mxezrx0t-364d512a` at that commit passed three selected tests
and 473 assertions in a single durable allocation. The birth test
observed zero standalone validation submissions for both declared
resources across four ordinary Book births, including the
multilingual path, and one on each later Terms revision. It
verified the Source set, label publication, complete erasure
inventory and exact idempotent replay. The timeout case rolled
back a fresh Book before its receipt committed. The mounted
Search case verified exact first pages, continuations and linked
Detail, current withdrawal, replay and physical Discovery
replacement with Subject publication active.

The run reused all 2,516 SQL analyses and reran zero files.
Host pressure accounted for 200.31 seconds of dependency
preparation, including recovery waits and healthy dwell. The
Kernel check took 225.30 seconds. Scoped lint and formatting
passed locally. The combined run used the tests-only entry
point. A full compiler check and a new matched A capacity score
remain open. Price the two removed submissions with the next
batch of material changes.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/book-authorship-birth/run-mounted.sh bd361cf327856
```

[Mounted regression output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-authorship-birth/native-mounted.log) ·
[B receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-authorship-birth/native-mounted.jsonl)


### Native anonymous Detail authority on the holder cut

The earlier stock A control `mxexvamf-320ab0bd` averages 14.60 HTTP backends idle in a
transaction waiting for the client, 3.82 active without a recorded
wait, 0.02 waiting for a data page and 0.01 waiting for WAL sync
across 100 in-window database samples. The isolated A PostgreSQL
control reached 15,982.44 indexed reads/s and 5,499.05 durable
commits/s through its native client. In the earlier matched
128-to-512 MiB buffer comparison, larger buffers reduced relation
I/O and correct throughput fell from 165.25 to 159.40/s. The latest
32 MiB mixed-fixture setting leaves a configuration question for a
larger working set. These results give the current Detail
round-trip work priority over a generic buffer change.

`478707e074af2` attaches the native database clock to the same
holder identity statement that supplies the current visibility
and security revision. An eligible anonymous point check can
evaluate the native no-grant policy using its exact prepared
floor and that live clock on the same checkout. A group uses its
member's own proof. The existing independent current checks for
related Subjects and sources still own those decisions. The
candidate targets one SQL submission per eligible original,
including singleton and grouped holders.

C `mxf0df5i-658c6bb4` at `478707e074af2` passed four cases
and 176 assertions with zero reruns. The SQL trace observed the
same native holder snapshot and one fewer dedicated permission
submission per eligible original. The mounted cases exercised
singleton and grouped replies, a signed read, later withdrawal,
and a held imported Source withdrawal. The runtime command took
487.28 seconds, including 356.80 seconds in SQL analysis. Scoped
formatting and lint passed locally. The full workspace compiler
was outside this tests-only check.

The paired A comparison uses the same available seed and reference
across `4e65b7ef4feed` and `478707e074af2`. Gate the offer on
mounted correctness, then price exact Detail gain, all-route
correct outcomes, holder-group residence and both publishers.
The earlier 10.45 ms median query exchange explains why a
submission can matter under load. The comparison estimates the
actual whole-route effect.

[Historical standalone and mixed workload distinctions](#historical-detail-and-mixed-baselines) ·
[Prior shared buffer comparison](capacity.md) ·
[Latest stock activity samples](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/stock-pit-open-parking/paired-a/artifacts/control/activity.json) ·
[Mounted Detail command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/detail-identity-access/run-mounted.sh) ·
[Mounted Detail output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/detail-identity-access/native-mounted.log) ·
[C receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/detail-identity-access/native-mounted.jsonl) ·
[Matched A runner](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/detail-identity-access/paired-a/run-a.sh)

#### Matched A decision on native anonymous Detail authority

Run `mxf0pugb-3241beef` exited 0 with one mounted mixed test, 174
assertions and zero reruns. It verified serving source for control
`4e65b7ef4feed` and candidate `478707e074af2` with the same trace
overlay. Each arm restored the same seed and 100 writers, verified the
same ordered Book reference and 24-Book Detail roster, and offered
750/150/100 arrivals per second for 20 seconds. There was one ordinary
listener, 32 normal permits and 40 data connections. PostgreSQL
durability and both ordinary publishers were active on isolated A.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/detail-identity-access/paired-a/run-a.sh 4e65b7ef4feed 478707e074af2
```

| Original | Offered/s | Timely correct/s, control / candidate | Failed | Late correct | Unissued | Successful HTTP p95, ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Exact Detail | 750 | 75.60 / 70.45 | 13,453 / 13,562 | 35 / 29 | 0 / 0 | 610.10 / 627.30 |
| Two-page Search with linked Detail | 150 | 5.00 / 5.10 | 2,887 / 2,882 | 13 / 16 | 0 / 0 | 2,671.80 / 2,873.05 |
| Durable Create | 100 | 1.50 / 1.00 | 1,966 / 1,975 | 4 / 5 | 0 / 0 | 1,950.05 / 1,867.40 |

Both arms dispatched and settled all 20,000 originals. Scheduled-arrival
p95 and p99 are unavailable for every operation because fewer than the
required fraction completed correctly by cutoff. Both indexes published
all 34 control and all 25 candidate durable acknowledgements, and both
exact replays returned HTTP 201. Both queues started and ended at zero
pending positions with no oldest pending item. At client drain the
candidate Discovery queue had five pending positions and the oldest was
39.34 ms old. The candidate Subject queue and both control queues were
empty. The observations cover before offer, client drain and final drain.

Total timely goodput fell 6.76%. Detail fell 6.81%. Committed holder
groups of widths two, three and four had median wall times of
130/166/226 ms in control and 129/171/207.50 ms with the candidate.
The candidate reached 848 verified batched holders in the offered
window against 864 in control. It cleared the focused correctness and
SQL-count check, and the single ordered pair did not demonstrate a
capacity gain. `a8a1c74ab2b36` withdrew the candidate. The final Kernel
source is identical to the measured control.

The full normal queue rejected 2,677 control and 2,668 candidate
Search first pages. Traced control work occupied 861.57 normal
permit-ms per exact first page through drain. At 150 journeys/s,
32 permits would allow about 213 permit-ms per journey even if they
were all assigned to Search. Continuations, linked Detail, standalone
Detail and Create also draw from that budget. This bound gives the
original Neon proposal to remove a full read pass priority over another
single-exchange change or queue expansion. Use one post-ranking current
read cut for the candidate packet where native Source validity,
authorization, cards and generation can still be proved. Preserve
the continuation's exact witness and withdrawal checks.

This check reused the successful mounted regressions and recompared
only mixed throughput. A analyzed one of 2,521 SQL files in 1.10 s.
Waiting for initial Subject and Discovery publication occupied 453.80 s
across both arms, about 65% of the 693.84 s remote command. Dedicated
cold-start checks own cold publication. A reusable starting state for a
future warm capacity comparison needs the same database cut, matching
physical index contents and empty publication queues before either arm.

[Paired grade](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/detail-identity-access/paired-a/comparison.json) ·
[Run receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/detail-identity-access/paired-a/pair-a.jsonl) ·
[Matched inputs](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/detail-identity-access/paired-a/paired-inputs.sha256) ·
[Trace overlay](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/detail-identity-access/paired-a/common-tracked-overlay.diff) ·
[Harness archive](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/detail-identity-access/paired-a/untracked-harness.tar.gz)

### Native Book candidate Access at the ranked identity cut

The stock path opens a bounded current identity read after receiving the
ranked originals. The earlier sequence observed the same candidates on
a separate floor snapshot, checked the floor against the current
identity, and sent a separate anonymous permission statement. Revision
`127fc40682331` uses the existing native Access decision on the current
identity snapshot for a direct single Book window with a verified base
release. PostgreSQL observes the active Global owner, installed meaning,
current Subject visibility, current privacy head and the evidence budget
on that cut. The previously prepared native Access formula consumes the
observed IDs. Terms and keyword inputs belong to the same identity
checkout. The continuation still owns its native rank, Source and
withdrawal checks. Merged identity windows, retained projection work and
other Access implementations continue through their original bound path.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/book-native-candidate-access/run-mounted.sh 127fc40682331
```

The native fixture compares the direct and ordinary identity paths,
checks that the direct path sends one indexed snapshot setup, and
requires exact candidate rows and selected terms. The mounted Book
fixture covers ordered first pages, continuations, linked Detail,
withdrawal, replacement, Create replay and both physical publishers.
The runner uses the existing durability overlay and pins the candidate.

B `mxf1o97o-b72daac6` at `127fc40682331` passed the mounted Book
fixture with 368 assertions on its first attempt. The runner exited 1
because the Source fixture wrapped the Access decision handle to record
calls, dropping its native capability. C `mxf227rk-68802075` exercised
a direct handle with a catalogue limited to the read action. That
catalogue lacked the standing classification actions needed to register
`semantic.subject`, so the test still entered the general path.

Revision `2ade44b659dc2` uses the fixture's complete mounted action
catalogue and asserts native Subject capability before tracing. C
`mxf28c7r-8c7efd7e` exited 0 with 91 assertions and zero reruns.
The exact native path submitted one indexed snapshot setup, one current
identity statement and one candidate-content statement. The trace
contains neither the preliminary identity floor read nor the separate
permission formula. The tests-only check reused all SQL analyses and
did not repeat the valid B HTTP case. The code in `services/kernel/src`
is identical at both product pins. Scoped lint and formatting passed.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/book-native-candidate-access/qualified-identity/run.sh 2ade44b659dc2
```

[Mounted HTTP output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-native-candidate-access/native-mounted.log#L257) ·
[B receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-native-candidate-access/native-mounted.jsonl) ·
[Incomplete fixture receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-native-candidate-access/identity-receipt/native-mounted.jsonl) ·
[Passing native Source receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-native-candidate-access/qualified-identity/native-mounted.jsonl)

Current scalar and keyword evidence still closes with the native exact
rank and current Source. The opening read projects terms before the
service selects the consumed prefix. FINAL reopens the same candidate
content and revalidates the prefix before committing the durable window.
In a prior mounted test there were six candidate-content statements for
three exact first pages. The latest A control spent 316.34 permit-ms per
exact first page between presentation and FINAL. That interval contains
other work, including rank, transport and card checks. The opening
candidate read also occurs before the query marker.

To combine the post-ranking work, start the existing native FINAL role
after the physical check and supply its exact client to the candidate
read. Select the visible prefix, lookahead and cards on that client.
Then write the existing completion, seal and Source proof in order.
The current-text matcher can require OpenSearch analysis for either a
query literal or a newly observed value. A combined cut needs exact
completed tokens from the same incarnation before using its candidate
observations, with the existing independent path on a miss. The
complete-path comparison should show one candidate-content execution
per qualifying page and include warm and cold text, withdrawal after
ranking, and continuation custody. Measure the fraction that qualifies
and permit cost before a further mixed capacity run.

[Earlier paired SQL counts](#shared-retained-rank-final) ·
[Runner](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-native-candidate-access/run-mounted.sh)

### Current Book candidate content in the keyword closing packet

`9e52bfe535895` adds the complete bounded term and scalar-selection
fingerprint to the existing keyword closing statement. The fingerprint
includes ordering, original IDs, admitted rows and candidate provenance.
The opening lends it only when every selected statement uses the
observed base release, none has imported provenance and none needs a
current agent-erasure read. Exact keyword evidence and original anchors
still close on the native FINAL transaction. The exact fingerprint
match on that same client discharges a second content reconstruction.
Inputs that lack a fingerprint, have extra dependencies, or change
before FINAL use the existing reconstruction and normalized comparison.
The current activation, mounted authorization, presentation and cursor
custody still use their existing live checks.

This combines the closing reads while leaving OpenSearch analysis
outside PostgreSQL transactions. Both the opening and closing read the
bounded candidate rows because equal identity and home coordinates can
still conceal a changed selection. The native closing packet sends
back the fingerprint instead of all those rows on the common path.

The mounted check uses an exact Book page to qualify the shared packet
and requires one standalone candidate-content submission. It also
changes the returned fingerprint to exercise independent current
content reconstruction, then runs its existing native rank, exact
continuation, withdrawal, replacement, durable replay and publication
checks. Compare isolated A only after the native checks qualify. The A
pair includes native candidate Access and content closing and counts standalone and
combined content submissions over the same offered interval.

B `mxf2lo5q-c88cf894` at `9e52bfe535895` passed the mounted Book HTTP
check with 392 assertions and the native Source check with 91. No files
reran. The first Book page used one composed keyword/content statement
and one standalone opening content statement. A forced content digest
mismatch used two standalone content statements and returned the same
ordered page. The fixture also checked stale keyword scope, both
publishers and resume. The check command took 215.23 s. Cached native
analysis rebuilt one SQL file in 1.11 s. Scoped lint and formatting
passed. The native run used tests-only mode.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/book-content-closing-packet/run-mounted.sh 9e52bfe535895
bash .temp/neon-performance-audit/neon-direct-batch/book-content-closing-packet/paired-a/run-a.sh 4e65b7ef4feed 9e52bfe535895
```

[Mounted runner](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-content-closing-packet/run-mounted.sh) ·
[B receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-content-closing-packet/native-mounted.jsonl) ·
[Paired A inputs](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-content-closing-packet/paired-a/paired-inputs.sha256)

#### Matched A result for the Book content closing packet

A `mxf2vo1o-7a7d3886` exited 0 with 191 assertions and zero reruns.
It verified serving pins `4e65b7ef4feed` and `9e52bfe535895` with the
same tracing overlay, seed, exact reference and 100 writer credentials.
Each arm offered 20 seconds of 750/150/100 using one listener, 32 normal
permits and 40 data connections. Both arms ran durable PostgreSQL and
both ordinary physical publishers on isolated A. The command took
731.81 s. PostgreSQL analysis examined three changed files in 1.47 s.

| Original | Offered/s | Timely correct/s, control / candidate | Failed | Late correct | Unissued | Successful HTTP p95, ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Exact Detail | 750 | 78.35 / 76.05 | 13,403 / 13,441 | 30 / 38 | 0 / 0 | 576.40 / 617.30 |
| Two-page Search with linked Detail | 150 | 5.05 / 7.30 | 2,884 / 2,842 | 15 / 12 | 0 / 0 | 2,668.75 / 2,696.30 |
| Durable Create | 100 | 1.50 / 1.30 | 1,965 / 1,968 | 5 / 6 | 0 / 0 | 1,767.30 / 1,700.90 |

All 20,000 originals were dispatched and settled per arm. Fewer than
95% finished correctly by cutoff on each route, so scheduled-arrival
p95 and p99 are unavailable throughout. Each index contained all 35
control and all 32 candidate durable acknowledgements. Replays returned
the original HTTP 201. Both queues had zero pending positions and no
oldest pending item at all three samples, before offer, at client drain
and after publication observation. Peak backlog between samples remains
unmeasured.

In the offered interval the control submitted 675 standalone content
queries and 285 keyword closing packets. The candidate submitted 455
standalone content queries and 363 combined keyword/content packets.
These counts cover first pages and continuations, including admitted
requests that fail. The mounted check supplies the per-page proof.
Exact first page, continuation and linked Detail counts through drain
rose from 189/118/116 to 214/166/158. Traced permit-ms per exact first
page fell from 819.55 to 702.37, and presentation through FINAL fell
from 299.68 to 275.14 permit-ms per exact first page.

Retain the pair of original Neon Search changes. Native work fell on the
intended path and the mixed arm completed 45 more timely exact Search
journeys. Total goodput fell 0.29%, with 46 fewer timely Details and
four fewer timely Creates. One fixed-order pair prices the combination.
The separate effects of the candidate Access and closing changes remain
unattributed. Search entry still refused 2,666 of 3,000 candidate first
pages at the full normal queue. The larger Neon opening and ranking
work reduction remains necessary at the 150/s target. This result leaves
the aggregate mix and large-data gates open.

[Matched grade](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-content-closing-packet/paired-a/comparison.json) ·
[A receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-content-closing-packet/paired-a/pair-a.jsonl) ·
[Trace overlay](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-content-closing-packet/paired-a/common-tracked-overlay.diff) ·
[Harness archive](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-content-closing-packet/paired-a/untracked-harness.tar.gz)

### Named Book Source attachment and rank grant

Allocation through query occupied 68.75 of 150.31 traced permit-seconds
in the last A candidate. That interval includes OpenSearch and other
native work. On the ordinary named opening, PostgreSQL previously
received BEGIN, Source attachment, rank grant, and COMMIT as four
submissions. The application needed the attachment row to encode the
original claim work.

Revision `9ba6c52495bed` retains the last verified parent tuple per
native Source. The next matching physical target can use that tuple to
encode work for a new original request. The new native command attaches
the exact current request and compares the complete parent tuple. A
different parent rolls back that attempted attachment and selects the
ordinary opening. The following volatile function statement takes a
fresh read-committed snapshot to acquire the grant. A pending rank can
still retry the same durable claim. The request still needs a confirmed
command and validated receipt before physical PIT dispatch. Losing the
command receipt runs the existing cleanup for a never-dispatched claim.

This change removes three dependent SQL submissions on the warm named
path. It retains the post-PIT identity check, durable retention and
reservation, live dispatch proof, actual ranking and FINAL checks. The
same helper can serve repeated and distinct predicates on the current
parent because the native command still proves each current predicate.
Both A arms install the additive schema routine. The control source
continues through the original calls on that schema.

B `mxf3vhrf-04011ecd` stopped at schema preflight. Its dump changed only
the function's dollar-quote delimiters. `fc9c48cec2852` matches that
native dump. B `mxf42le1-da02ef60` used the corrected source, passed
schema comparison and rebuilt the 2,521-file SQL analysis in 342.77 s.
It reached and passed the warm submission counts, distinct-query reuse,
stale-parent rollback, lost-grant cleanup and the exact opening and
continuation controls. It also reached the replacement and withdrawal
checks. The file exited 1 after 379 assertions when the first fresh
size-one page after withdrawal received `search_restart_required` from
`subject_home_position_changed`. This refusal has occurred on earlier
pins. No stale disclosure was accepted in this run.

B `mxf4l829-2f749000` passed the full mounted sequence at
`fc9c48cec2852` with 425 assertions, including the exact fresh pages
after withdrawal. It used the same durable fixture and added diagnostics
that only run upon a refusal. Neither that refusal nor the diagnostics
ran, so the cause of the prior intermittent 409 remains unknown. The
pinned file took 184.79 s and had zero automatic reruns.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/book-named-ranked-opening/schema-qualified/run-mounted.sh fc9c48cec2852
bash .temp/neon-performance-audit/neon-direct-batch/book-named-ranked-opening/home-position/run-mounted.sh fc9c48cec2852
bash .temp/neon-performance-audit/neon-direct-batch/book-named-ranked-opening/paired-a/run-a.sh 9e52bfe535895 fc9c48cec2852
```

[Schema preflight diff](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-named-ranked-opening/schema-dump-delimiters.diff) ·
[Mounted output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-named-ranked-opening/schema-qualified/native-mounted.log#L273) ·
[Passing mounted receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-named-ranked-opening/home-position/native-mounted.log#L261) ·
[Paired A inputs](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-named-ranked-opening/paired-a/paired-inputs.sha256)

#### Matched A decision for the named Book opening

A `mxf4n0u5-6d1548be` exited 0 with 180 assertions and zero reruns.
The two arms verified serving sources `9e52bfe535895` and `fc9c48cec2852`
and used the same additive database schema, exact reference, writer seed,
24-Book Detail roster and 100 writer credentials. Each offered 20 seconds
at 750/150/100 with one listener, 32 normal permits and 40 data connections.
PostgreSQL ran durably and both ordinary publishers ran on isolated A.
The command took 1,051.07 s, including 342.89 s of cold SQL analysis.

| Original | Timely correct/s, control / candidate | Failed | Late correct | Unissued | Successful HTTP p95, ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Exact Detail | 78.75 / 71.35 | 13,390 / 13,540 | 35 / 33 | 0 / 0 | 582.00 / 669.15 |
| Two-page Search with linked Detail | 7.05 / 5.85 | 2,845 / 2,868 | 14 / 15 | 0 / 0 | 2,654.10 / 2,823.45 |
| Durable Create | 1.35 / 1.25 | 1,969 / 1,969 | 4 / 6 | 0 / 0 | 1,800.50 / 1,896.50 |

All 20,000 originals were issued and settled per arm. Each route
completed fewer than 95% correctly by cutoff, so p95 and p99 measured
from planned arrivals are unavailable. Each arm acknowledged 31 durable
creates, independently published 31 documents in each index, and
returned the exact original HTTP 201 on replay.

| Queue at client drain | Pending positions, control / candidate | Oldest pending, control / candidate |
| --- | ---: | ---: |
| Discovery | 4 / 5 | 56.82 ms / 140.36 ms |
| Subject | 0 / 17 | None / 249.86 ms |

Both queues had zero pending positions and no oldest pending item
before offer and after publication observation. Peak backlog between
samples remains unmeasured.

The control submitted 119 named attachments and 124 scoped rank-grant
queries during the offer. The candidate submitted 124 combined queries
and eight additional scoped rank-grant queries. These counters include
failed work and exclude transaction control. Exact first pages,
continuations and linked Detail reads fell from 214/160/155 to
187/133/132. Full normal admission refused 2,674 of the 3,000 control
first pages and 2,707 of the candidate first pages. Traced permit work
per exact first page rose from 666.39 to 744.29 ms. Allocation through
query rose from 300.30 to 336.09 ms per exact first page.

Decline this warm opening variant. It reduced PostgreSQL submissions
on the intended path. Timely Search fell 17.02% and aggregate goodput
fell 9.98% in the fixed-order mixed comparison. The run measures the
combined serving impact. It leaves the individual costs of native
statement duration, lock occupancy and cross-route contention
unattributed. The scoped original proposal for less work under
admission remains open. `7fb42bb039c34` restores the exact Kernel tree
of `9e52bfe535895`. The mixed and 1B/3B/10B capacity gates remain open.

[Matched grade](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-named-ranked-opening/paired-a/comparison.json) ·
[Control permit attribution](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-named-ranked-opening/paired-a/control-stage-grade.json) ·
[A receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-named-ranked-opening/paired-a/pair-a.jsonl) ·
[Trace overlay](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-named-ranked-opening/paired-a/common-tracked-overlay.diff) ·
[Harness archive](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-named-ranked-opening/paired-a/untracked-harness.tar.gz)

### Post-ranking work on the ordinary Book path

The prior matched A control traced 56.34 of 142.61 permit-seconds
between presentation and successful FINAL. At the same observed
work and page yield, removing the whole interval would leave about
403 permit-ms per exact first page. At 150 Search journeys/s the
32-permit pool has at most 213 permit-ms per journey before Detail,
Create, linked Detail and continuation work. A candidate for the
one-snapshot proposal needs to remove earlier work as well as
retaining authorization, Source and rank proofs.

Splitting those same permit intervals by the outcome of the
attributed reader assigns 55.71 of the control's 56.34
presentation-to-FINAL permit-seconds to returned pages.
Requests that restarted after presentation account for 2.81
permit-seconds from presentation to request exit. Earlier restart
checks can reclaim part of that latter cost. The main opportunity
lies in the current candidate and presentation work on pages that
return. The intervals measure permit occupancy, including waiting
between producers.
[Existing permit attribution by outcome](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-text-snapshot/permit-outcomes.json)

B `mxf5p3zm-56338b5e` pinned `3104c97297510` and passed both
cases in `current-text-coverage-native.test.ts` with 1,208
assertions. The mounted Catalogue case reused verified public
analysis. The cap-plus-one case preserved incomplete-text evidence
through Search, continuation and prefix. The Book diagnostic
recorded exact cold and warm first pages. An extra Boolean query
took generic Discovery and returned an empty page. Its imposed
Book fixture oracle failed after 51 assertions, before continuation.
Use the two matching first-page traces for the Book comparison.

| B Book slice | Cold first page | Warm first page |
| --- | ---: | ---: |
| Request elapsed | 465.31 ms | 130.75 ms |
| Query to presentation | 35.83 ms | 4.68 ms |
| Presentation through FINAL | 142.05 ms | 29.85 ms |
| Native SQL elapsed in that closing window | 97.50 ms | 20.90 ms |
| Pool wait in that closing window | 0.15 ms | 0.10 ms |
| Native SQL submissions in that closing window | 19 | 19 |
| Whole keyword and content closing statement | 21.13 ms | 2.22 ms |
| Named Source FINAL statement | 36.21 ms | 6.85 ms |

The warm page still made one analysis request for the query literal.
It took 2.28 ms outside the native transaction. The candidate-content
scan is only part of the keyword and content statement. The same
closing snapshot covers original anchors and current keyword scope.
An early snapshot would have to use completed analysis and preserve
the fallback for newly selected labels and missed literals. The
retained execution seal also has to precede the Source FINAL read
within that transaction. A candidate needs to remove a material
part of the closing work while keeping engine calls outside the
open transaction.

B `mxf623tn-16402b41` at `9dd06ad60c6c0` removed the unrelated
Boolean probe and passed the full default-layout Book journey with
408 assertions. It reached native withdrawal, exact continuation,
durable replay and publication replacement. Its warm first page
and continuation each needed one external query-literal analysis
outside every observed SQL transaction. The corresponding closing
windows had 19 and 16 native SQL submissions. Their checkout wait
was 0.09 and 0.08 ms. The combined keyword and content statement
cost 14.75 and 5.74 ms respectively, and the first page's named Source
FINAL cost 24.02 ms. These individual mounted observations establish
the command order. Per-producer attribution of the 56.34
permit-seconds under mixed load remains open.

Revision `d59f480048e88` prepares the same compiled text predicate
for the standard matcher and for a synchronous read of completed
analysis. The latter returns an absent result for a cold literal,
a changed label, a different incarnation or an incomplete in-flight
analysis. It uses completed tokens only and returns distinct results
for a cache miss, a proved false predicate and incomplete coverage.
The existing retention policy shares only confirmed public text
fingerprints. An ordinary query literal stays on its request.

The shared snapshot still needs the native candidate and card reads
on the FINAL client, with the existing fallback upon a text cache
miss. Keep original-anchor and keyword coverage, current Access,
and the retained seal before Source FINAL. A complete mounted
comparison should show one candidate-content projection per
qualifying page and measure occupied time at that boundary.
This increment establishes the engine-free text boundary. The
mixed result at `694f958fc210f` provides the preceding capacity baseline.
[Current text owner](../../../services/kernel/src/search/disclosure/current-text.ts)

B `mxf939n4-904da348` ran the current-text cases and the ordinary
Book HTTP journey together at `d59f480048e88`. All 13 tests passed
with 1,420 assertions and zero reruns. The text cases covered
new labels, replacement incarnations, private literals and pending
analysis. The mounted case covered exact pages, current withdrawal,
replay and publication replacement under the durable fixture. The
native command took 175.29 s. The existing dependency artifact
restored in 3.58 s of the 230.26 s preparation window, which also
included 198.80 s of host-pressure waits. Scoped formatting, lint,
and transpilation passed. The grouped invocation selected native
tests and reused the exact SQL analysis cache.
[B receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-text-snapshot/native.jsonl) ·
[Grouped assertions and preparation timing](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-text-snapshot/native.log)

#### Direct retained Book snapshot

The branch withdrew this candidate after the combined comparison
on A. The mounted receipts establish the narrower read savings.
[Mixed decision](#matched-a-decision-on-the-book-snapshot-batch)

The stock retained window already owns its ordered original hits.
Revision `420da5fabdb97` can read current identity and content, select
the exact prefix and lookahead, load and check published cards, and
run the stock FINAL on one bounded repeatable-read client. The
closing keyword packet still checks the exact originals and rank
basis. The native content closure can reuse the opening evidence
only when the exact caller snapshot remains live and the activation
agrees. This drops the content projection from that closing packet.

Literal analysis and Access preparation finish before borrowing the
client. Cached text matches use the current source values on that
client. A miss, unavailable card packet or repairable stale card
releases the snapshot before the detached path reads the same
admitted rank. Stock continuations keep their original observation
and cursor boundary. The capability check, transport projection and
cursor encoding remain outside the transaction. Signed rank writes
and the standalone first-window seal have their existing lifetimes.

The mounted control checks the exact continuation, proves entry
into the shared snapshot, and counts both the opening content
statement and the closing variant. The qualifying path must read
content once. B `mxf9r0wg-0f88e1b4` reached three exact retained
responses on the shared snapshot. The asserted replay submitted
one `semantic_search_candidate_content_v1` and zero content-bearing
closing packets. All 27 selected tests passed with 1,522 assertions
and zero reruns, including the mounted withdrawal, replay and
publication replacement cases. The check command also ran the
compiler and exited 1 on type diagnostics. Revision `3c35ccb780966`
fixes the narrowed callback operands and the selected fixture's
keyword-name predicate. The compiler-only follow-up reused the
local SQL analysis and reported zero diagnostics in the changed
files. The full project command still returned diagnostics in
unchanged files, including missing generated Web imports.
Mixed goodput and the independent first-window snapshot need
their own evidence.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/retained-book-shared-snapshot/run.sh 420da5fabdb97
bash .temp/neon-performance-audit/neon-direct-batch/retained-book-shared-snapshot/check-types.sh
```

[B receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/retained-book-shared-snapshot/native-420da5fabdb975425c4d57baf3f9b0759c904fa5.jsonl) ·
[Native assertions and compiler output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/retained-book-shared-snapshot/native-420da5fabdb975425c4d57baf3f9b0759c904fa5.log) ·
[Compiler-only follow-up](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/retained-book-shared-snapshot/typecheck-3c35ccb780966dabf8b7378937b4885db89f8b0d.log)

#### Direct first Book snapshot

The branch withdrew this candidate together with the retained
variant. [Mixed decision](#matched-a-decision-on-the-book-snapshot-batch)

Revision `a8c99c1586386` tries the same current read cut on an
independently reserved first Book window after the engine returns
its ordered originals. A previously retained public text result
enables the attempt for that incarnation. The bounded command uses
the same client for current identity, candidate content, card and
the Source FINAL. It records the consumed boundary and the correct
cursor or exhausted disposition. Current Access and the native
rank seal remain mandatory. Literal analysis completes before the
command opens. The retained `open()` API keeps its existing finish
boundary. Unavailable text or repairable presentation takes the
detached path after a confirmed rollback and reuses the paid rank.

B `mxfapclw-664fa041` verified that the mounted warm first page
returned the exact results using one reserved ranking dispatch,
one content projection and the closing packet without content.
The same grouped invocation passed the 12 current-text cases and
the 14 retained-window reader cases with 1,121 assertions. The
mounted test then failed at the injected miss because the fixture
expected object rows from a named statement that uses PostgreSQL
array rows. The compiler recorded no diagnostics in changed
files. The project command still reported existing diagnostics in
unchanged files. Revision `5da0c901fb37e` corrects the injection
before native packet decoding and leaves the product source intact.

B `mxfazwr0-e696dbd2` then passed the mounted journey with 424
assertions and zero reruns. It verified the successful shared cut
and forced a cold label and a closing fingerprint mismatch in one
request. The request confirmed a rollback, submitted one reserved
ranking dispatch, and returned the exact original hits using the
detached path. The three content reads were the aborted shared read,
the detached opening and the independent fingerprint recheck. The
same case exercised the exact continuation, queue admission for the
linked Detail, current withdrawal, publication replacement and exact
replay of a settled Create. The
continued rank still required one content projection. Reuse the
26 passing cases from the grouped run because their product source,
fixtures and native schema are unchanged. The composed result is 27
passing tests and 1,545 assertions across the two revisions.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/first-book-shared-snapshot/run.sh a8c99c1586386
bash .temp/neon-performance-audit/neon-direct-batch/first-book-shared-snapshot/run.sh 5da0c901fb37e --tests-only test/search/book-word-filter-http.test.ts
```

[B grouped receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/first-book-shared-snapshot/native-a8c99c15863860da2c23ca75df891a4e73f6be01.jsonl) ·
[Warm first-page assertions and fixture failure](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/first-book-shared-snapshot/native-a8c99c15863860da2c23ca75df891a4e73f6be01.log) ·
[B mounted receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/first-book-shared-snapshot/native-5da0c901fb37e7880b153f1cda9d03d4e05c8fdb.jsonl) ·
[Mounted assertions and timing](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/first-book-shared-snapshot/native-5da0c901fb37e7880b153f1cda9d03d4e05c8fdb.log)

#### Matched A decision on the Book snapshot batch

A `mxfb7u3n-7d8206bf` compared `694f958fc210f` with `a8c99c1586386`
in one isolated native run. Both arms used the same seed, ordered
arrivals, Detail references, durable writer actors, schema and trace
overlay. One CLI listener used 32 normal permits and 40 data
connections. PostgreSQL fsync, synchronous commit and full-page
writes were on. Subject and Discovery publishers both ran. The
test passed 171 assertions without a rerun.

| Operation | Offered/s | Timely correct/s, control → candidate | Failed, control → candidate | Late correct, control → candidate | Successful HTTP p95, control → candidate |
| --- | ---: | ---: | ---: | ---: | ---: |
| Exact Detail | 750 | 82.25 → 72.05 | 13,330 → 13,523 | 25 → 36 | 559.0 → 655.2 ms |
| Exact two-page Search with linked Detail | 150 | 6.00 → 6.60 | 2,847 → 2,851 | 33 → 17 | 2,538.4 → 2,678.4 ms |
| Durable Create | 100 | 1.35 → 1.30 | 1,972 → 1,970 | 1 → 4 | 1,888.3 → 1,882.1 ms |
| Total | 1,000 | 89.60 → 79.95 | 18,149 → 18,344 | 59 → 57 | — |

Both arms issued and settled all 20,000 originals. Each route
had fewer than 95% correct by the cutoff, so p95 from planned
arrivals is unavailable. The control durably created 28 Books and
the candidate 30. Both physical indexes contained exactly those
Books and the exact Create replay returned the settled response in
each arm. Discovery and Subject each had zero pending positions at
the initial, client-drain and publication observation cuts in both
arms, with no oldest pending item at those cuts.

The candidate recorded 86 shared snapshot closures during the offer.
Presentation through FINAL took 55.16 → 45.55 traced permit-seconds,
and 257.76 → 224.38 ms per exact first page. Overall traced permit
work per exact first page rose from 691.45 to 724.30 ms. The normal
entry queue refused 2,660 → 2,674 of 3,000 first pages. Exact first
pages fell from 214 to 203 and continuation restarts fell from 44 to
31. The combined change improved timely two-page Search by 10.00%
while aggregate timely correct throughput fell 10.77%. Keep the
qualified control Kernel. The matched result prices the batch as a
whole. The mount and A receipts remain available for both snapshots.

The command took 692.69 s and source-bound preparation took
124.11 s after placement. The run reused the native analysis cache.
The 750/150/100 mixed gate and 1B/3B/10B physical gates remain open.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/first-book-shared-snapshot/paired-a/run-a.sh 694f958fc210f a8c99c1586386
```

[Matched grade and queue samples](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/first-book-shared-snapshot/paired-a/comparison.json) ·
[A receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/first-book-shared-snapshot/paired-a/pair-a.jsonl) ·
[A command and assertions](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/first-book-shared-snapshot/paired-a/pair-a.log) ·
[Matched source and harness hashes](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/first-book-shared-snapshot/paired-a/paired-inputs.sha256)

#### Bind the ranked PIT inside the engine

The matched control spent 67.29 of 147.97 traced permit-seconds
from allocation through query. At the observed 214 exact first
pages, giving it that entire interval for free still leaves 377.00
permit-ms per exact first page. The 32-permit pool affords at most
213.33 permit-ms per complete Search journey at 150/s before any
Detail or Create. Opening savings must combine with closing and
continuation reductions before another full mixed comparison.
[Control attribution](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/first-book-shared-snapshot/paired-a/control-stage-grade.json)

Revision `8ae88c6287776` moves the original opener's first UUID
check into the native reader creation action. The guard checks the
expected name and UUID on the actual shard before opening a reader.
The response checks every local shard in the PIT's native context
and uses the original locator for exact cleanup on rejection.
The CLI retains the fresh post-open UUID read and the canonical
rank and FINAL checks. The locator alone only reveals the shard
identity after dispatch. A caller-side decoder alone therefore
cannot provide the required refusal before reader creation.
[Pinned PIT context encoding](https://github.com/opensearch-project/OpenSearch/blob/3.10.1/server/src/main/java/org/opensearch/action/search/SearchContextId.java#L75-L109) ·
[Native shard creation](https://github.com/opensearch-project/OpenSearch/blob/3.10.1/server/src/main/java/org/opensearch/action/search/SearchTransportService.java#L619-L639)

The local custody group passed five cases with 134 assertions.
The bound opener used two engine requests through retention, down
from three for the isolated ordinary opener. A replacement at the
post-open check deleted that claim's locator without retaining it.
The Java extension compiled against the pinned engine libraries.
An isolated native OpenSearch 3.10.1 smoke used a jar rebuilt from
the pinned source against the same engine image. It passed seven
assertions. A two-shard open with the original UUID returned the
right document. After the same name was allocated to a new UUID,
the old binding was refused while both current and total PIT
counts stayed at zero. The new UUID returned the replacement
document. The initial local attempt lacked the detached checkout's
package dependencies and reached no assertions.
B `mxffb7we-67e7001f` also passed on the image built by the managed
checker from the same source. Dependency preparation took 393.755
seconds, with 3.737 seconds restoring cached artifacts. The native
test file used no PostgreSQL connections. For another engine-only
probe use the admitted isolated image check. Use the managed
fixture for the default CLI, both publishers and durable database.

C `mxffnhil-654b1ef9` passed the mounted Book HTTP regression on
revision `04d222d4b31ed20e7c7be4c37de82cd872686a6f`, with 398
assertions in 142.55 seconds. The fixture held the actual bound
PIT request, then checked exact pages and continuation, the
current withdrawal boundary, durable Create and replay, and
publication across the replacement generation. The managed
command took 191.076 seconds. B staging ended before execution
and the runner placed the check on C. This file qualifies the
mounted behavior. The 750/150/100 mixed capacity remains open.

```sh
bun test services/kernel/test/search/book-pit-identity-cohorts.test.ts
bash .temp/neon-performance-audit/neon-direct-batch/bound-book-pit/run-local.sh
bash .temp/neon-performance-audit/neon-direct-batch/bound-book-pit/run.sh 8ae88c6287776
bash .temp/neon-performance-audit/neon-direct-batch/bound-book-pit/run-mounted.sh 04d222d4b31ed
```

[Isolated engine result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/bound-book-pit/local-native.log) ·
[Managed image result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/bound-book-pit/native-8ae88c62877762818379e14b4164c508a587c75b.log) ·
[Mounted HTTP result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/bound-book-pit/mounted-native-04d222d4b31ed20e7c7be4c37de82cd872686a6f.log)

#### Share fresh ranked Book metadata reads

Revision `6fc2dac122d78` lets concurrently eligible Book pages share
one physical read of the same index name, UUID and allocation on the
same OpenSearch transport. Rank and FINAL form separate groups.
Membership closes before dispatch, so a late request must establish
its own fresh observation. The consumer charges each page its full
logical metadata read and keeps its own native leases and FINAL.
When the shared deadline expires, a still-live member can read again
under its own deadline.

The loopback test exercised two simultaneous FINAL members, an
in-flight replacement and a late FINAL member. The three FINAL
members used two GETs and the late member rejected the new UUID.
It also exercised a distinct canonical read, a replacement before
dispatch, and a short deadline followed by a successful independent
read by the live member. The local group passed five cases and 71
assertions. This measures the physical request count for the
overlap control. The general per-journey two-to-three-call budget
and mixed-host goodput remain open.

C `mxfge2h1-82dab7a5` passed the full mounted Book HTTP regression
with 398 assertions at `6fc2dac122d78`. The durable fixture exercised
the actual CLI, exact pages and continuation, withdrawal, replacement
publication and Create replay. The command took 180.957 seconds.

```sh
bun test services/kernel/test/search/release-search-mixed-calendar.test.ts
bash .temp/neon-performance-audit/neon-direct-batch/book-physical-cohorts/run.sh 6fc2dac122d78
```

[Rank and FINAL transport](../../../services/kernel/src/search/public-filter-consumer.ts) ·
[Freshness and deadline regression](../../../services/kernel/test/search/release-search-mixed-calendar.test.ts) ·
[Mounted Book regression](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-physical-cohorts/mounted-native-6fc2dac122d784199c8eb2c905da4ef61c1e1184.log)

#### Confirm the live PIT identity inside native open

`6a6af89055831` replaces the ranked CLI PIT opener's separate
post-open HTTP UUID check with a cluster-manager settings action
inside the native endpoint. The actual shard UUID is still
verified during creation. The settings action reads the same
current UUID as the earlier settings route and keeps its
metadata block checks. The endpoint returns a usable locator
after both observations succeed. This reduces the transport
from two HTTP submissions to one. The native settings work
and the separate rank and FINAL witnesses remain.
[Native settings transport](https://github.com/opensearch-project/OpenSearch/blob/3.10.1/server/src/main/java/org/opensearch/action/admin/indices/settings/get/TransportGetSettingsAction.java)

If settings refuse the open, the native endpoint deletes its
own PIT locator. It confirms discard only after the exact
deletion succeeds. Kernel then settles the funded claim.
A lost HTTP response or uncertain deletion keeps that claim
in custody. The native smoke opened a two-shard PIT, replaced
the named index, confirmed that the stale UUID opened no
readers, and then blocked only metadata reads on the current
index. The latter opened two readers and discarded them both.
A current UUID opened and queried normally after lifting the
block. The rebuilt OpenSearch 3.10.1 plugin passed nine
assertions. The custody/control group passed six cases and 136
assertions, including unproved dispatch, exact discard, shared
fallback metadata and per-member deadlines.

`4589fc5d01672` carries the observed live UUID in the success
receipt. A reply from an older receiver without that proof
deletes its exact locator and settles the claim. The current
native smoke passed 11 assertions and the custody/control group
passed seven cases and 145 assertions. These tests exercise the
new wire proof independently of the existing mounted journey.
`05683c49c9c1b` uses the settings route's strict open-index
policy. The current native plugin smoke passed the same 11
assertions on this pin.

B `mxfl941u-b9a3b2d8` passed the ordinary Book HTTP journey
on `6a6af890558311d0b0337522cd2970ef9679a4f0` with 395
assertions and zero reruns. The mounted CLI returned exact
pages, continuation and linked Detail, proved current
withdrawal, replayed Create and replaced a physical generation
with both publishers active. The native command took 171.62 s
and reused all 2,521 SQL analyses. About 357 seconds of the
393.72-second dependency phase were host-pressure waits,
before native command execution. The whole-journey engine
budget and mixed goodput for this revision remain open.

```sh
bun test services/kernel/test/search/book-pit-identity-cohorts.test.ts
bash .temp/neon-performance-audit/neon-direct-batch/bound-book-pit-live/run-local.sh 6a6af89055831
bash .temp/neon-performance-audit/neon-direct-batch/bound-book-pit-live/run-local.sh 4589fc5d01672
bash .temp/neon-performance-audit/neon-direct-batch/bound-book-pit-live/run-local.sh 05683c49c9c1b
bash .temp/neon-performance-audit/neon-direct-batch/bound-book-pit-live/run-mounted.sh 6a6af89055831
```

[Native plugin smoke](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/bound-book-pit-live/local-6a6af89055831.log) ·
[Current native receipt smoke](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/bound-book-pit-live/local-4589fc5d01672.log) ·
[Native open-index policy smoke](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/bound-book-pit-live/local-05683c49c9c1b.log) ·
[Mounted result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/bound-book-pit-live/mounted-native-6a6af890558311d0b0337522cd2970ef9679a4f0.log) ·
[Source-bound receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/bound-book-pit-live/mounted-native-6a6af890558311d0b0337522cd2970ef9679a4f0.jsonl)

#### Reuse Bearer signature verification inside the current key set

Revision `286968559dcef` memoizes a successful JOSE result by a digest of
the exact eligible token for up to 30 seconds and within its expiry.
The per-authenticator cache has 256 entries and caps eligible input at
4,096 code units. JOSE owns the actual JWKS snapshot. Reuse requires a
stable fresh snapshot and is suspended during a key-set reload. Each
Bearer still reads current account state and epoch, and delegated
Bearers read the current assignment. A new AccountActor follows
the current native authorization reads.

B `mxfga333-3de412e2` reached the warm-key savings and revocation
assertions, then the fixture tried to restore the previous
authentication floor and affected later cases. Auth rotation was
already publishing the previous key in its retiring slot. The test
incorrectly expected immediate removal at rotation. Revision
`0147de113d4c4` moved the floor control to a disposable actor.
C `mxfghirs-40728cfa` passed the warm and revoked-account case with
cleanup. The total statement count exceeded the expectation in two
existing accounting cases. Revision `ffaf9581939d7` measures the anchored owner reads
and exercises both the retiring-key overlap and a refreshed public
key set after removal.

C `mxfgm4mm-31573ca8` passed both mounted authentication files
at `ffaf9581939d7`, with 16 cases and 335 assertions. Repeated
verification of the same signed token removed one key selection
and still paid the current account read. Increasing the
authentication floor caused immediate 401 on that warmed token.
The group also covered delegation, active and retiring key
overlap, retirement on JWKS refresh, token expiry and deadlines.
The command took 68.537 seconds. A representative mixed-workload
throughput measurement remains open.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/bearer-verified-cache/run.sh 286968559dcef
bash .temp/neon-performance-audit/neon-direct-batch/bearer-verified-cache/run.sh 0147de113d4c4 test/access/authentication-work.test.ts
NEON_BEARER_CHECK_HOSTS=c bash .temp/neon-performance-audit/neon-direct-batch/bearer-verified-cache/run.sh ffaf9581939d7
```

[Access work contract](../../../services/kernel/src/access/authentication-work.md) ·
[Pinned JOSE key-set publication](https://github.com/panva/jose/blob/v6.2.19/src/jwks/remote.ts) ·
[Initial grouped result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/bearer-verified-cache/mounted-native-286968559dcefdad5e061c264f7e55464661e48c.log) ·
[Isolated account-floor result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/bearer-verified-cache/mounted-native-0147de113d4c4309b7174b0d9311636d03759420.log) ·
[Passing grouped result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/bearer-verified-cache/mounted-native-ffaf9581939d77cf2d414ee5992dfe2aeba4648a.log)

#### Close the Discovery wire in one response pass

Revision `5d0d831354219` detaches the page once and checks that
snapshot against the existing envelope, owner identity and overlay
rules. The route checks additions it owns and returns a JSON
response for the admitted full Discovery page. Other response
representations continue through the route schema. Cursor signing
retains its own earlier owner admission.

The production-mode probe compares the same plain Book DTO and
route response schema at 1, 20 and 100 hits. It alternates the
control, single clone, JSON response and combined variants in one
process and compares their status, private cache header and exact
JSON before timing. Adopt the combined candidate if its 20-hit
median CPU is lower and the mounted ownership, continuation and
attached Detail-credit cases pass. The small and large page arms
show sensitivity to page width.

C `mxfh0pv7-103d4ad1` measured the following medians from five
alternating 500-response windows per arm with the production
configuration. Every arm emitted the same JSON and private cache
header. The probe times HTTP dispatch, projection and response body
consumption for a prepared fixture.

| Book hits | Original CPU µs | New CPU µs | Reduction |
| ---: | ---: | ---: | ---: |
| 1 | 68.264 | 23.272 | 65.91% |
| 20 | 239.566 | 119.218 | 50.24% |
| 100 | 991.278 | 504.622 | 49.09% |

The owner-family, pre-signing and mounted authorization files
passed 27 cases and 468 assertions in the same execution.
The ordinary Book fixture stopped before Search during sign-in
with HTTP 429 because the command enabled the production Auth
rate limit. The focused mounted command uses that fixture's
standard environment and keeps both publication workers enabled.

C `mxfh6ldx-96df3fbc` passed the focused complete Book journey
at `2a318fd0026b7` with 395 assertions and a 187.728-second
command. It exercised the actual response adapter, exact pages,
continuation and linked Detail credit, current withdrawal,
durable Create and replay, and dual publication through rebuild.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/discovery-wire/run.sh 5d0d831354219
bash .temp/neon-performance-audit/neon-direct-batch/discovery-wire/mounted-book/run.sh 2a318fd0026b7
```

[Paired wire CPU](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/discovery-wire/paired-cpu.json) ·
[Production-mode result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/discovery-wire/mounted-native-5d0d831354219a05b9d242fd878171284d588f45.log) ·
[Mounted Book result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/discovery-wire/mounted-book/mounted-native-2a318fd0026b7b65a729ac9b1ce7826e2e7b857c.log)

#### Compile the Bearer owner statements

Revision `2a318fd0026b7` uses the existing compiled PostgreSQL
dispatch for Account and assignment queries. The queries read
current owner rows with the same operands, codec and work bounds.
The original Account statement keeps its prepared name. The
assignment statement receives a stable name for the checked-out
backend. The grouped Auth fixture records every SQL submission.
Its acceptance is one exchange for an Account and two for an
Account plus assignment, including successful warm verification
and current revocation.

B `mxfh3ll7-4352e7ff` passed all eight accounting cases with
93 assertions. The direct path used one SQL exchange and the
delegated path used two. The earlier ordinary adapter observed
two and three, respectively, on the corresponding cold checks.
The Auth API file passed seven cases. Its remaining case reached
an exact single Account read, then expected a number for the
route operand. The compiled codec sent the exact route as
PostgreSQL text. Revision `d1aedea4f539b` compares the two encoded
anchor operands directly. The source is identical across those
two revisions.

C `mxfhe5zs-e326d5ef` passed the focused anchor case with 12
assertions on `d1aedea4f539b`. The request kept one anchored read
while authorizing three actions and retained refusal on a native
dependency failure. The check reused the other 15 passing cases
from B. Its command took 69.692 seconds.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/compiled-bearer-read/run.sh 2a318fd0026b7
NEON_BEARER_CHECK_HOSTS=c bash .temp/neon-performance-audit/neon-direct-batch/compiled-bearer-read/run.sh d1aedea4f539b test/access/authenticate.test.ts -- --test-name-pattern '^authenticated requests read actor state and epoch once on its anchor$'
```

[Native statement group](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/compiled-bearer-read/mounted-native-2a318fd0026b7b65a729ac9b1ce7826e2e7b857c.log) ·
[Original cold statement counts](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/bearer-verified-cache/mounted-native-0147de113d4c4309b7174b0d9311636d03759420.log) ·
[Focused anchor result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/compiled-bearer-read/mounted-native-d1aedea4f539bc8a64f0416a03b686238e821b90.log)

#### Share the imported Detail checkout across its closing cuts

Revision `b1f28b2f40fa4` moves ordinary anonymous Global Detail
SourceRecord hydration to the closing lease. The metadata
transaction commits before the independent holder and Source
fence transaction begins. A withdrawal committed during a paused
metadata read is visible to the second snapshot. One backend lease
supplies both snapshots and each retains its bounded setup. The
eligibility excludes caller causal components, review, a selected
synopsis, documents, viewer actions and checkpoint diagnostics.

Revision `e7be277afd8b9` also uses the revision release already
proved on the holder snapshot when a plain Context selects the
exact stored digest. A newly composed Context digest still has its
independent registration observation. The release stamp is a
dependency of the related projection. The Source metadata and final
holder checks remain insufficient for the general byte cache.

The late independent-lease case passed locally with four assertions.
C run `mxfhq5y5-ed3cee9e` passed all five selected cases with 180
assertions in one invocation. The group verified metadata insertion
at the same body ETag, an unrelated withdrawal, committed withdrawal
between the two snapshots, the same checked-out backend without a
second pool acquisition, a direct no-Source Detail and Context-specific
release selection. The native command took 127.45 seconds.

```sh
bun test services/kernel/test/database-bounded-read-lifetime.test.ts \
  --test-name-pattern '^a late independent read lease releases before any child transaction starts$'
bash .temp/neon-performance-audit/neon-direct-batch/detail-source-lease/run.sh e7be277afd8b9 \
  test/semantic/subject-detail-source-withdrawal.test.ts test/semantic/custom-relation-types.test.ts \
  test/semantic/subjects-http.test.ts -- --test-name-pattern "^(mounted anonymous Detail rechecks the exact imported support before disclosure|mounted Detail loads only the uncovered statement revision alongside its observed term support|a Context without an extension reads the active release unchanged|a Context's custom relation type pages, filters and counts like a bundled relation|public Detail shares one normal permit and one current permission observation for its related labels)$"
```

[Mounted native log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/detail-source-lease/mounted-native-e7be277afd8b9b4931cf79fb87d878fb93af370b.log) ·
[Mounted native receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/detail-source-lease/mounted-native-e7be277afd8b9b4931cf79fb87d878fb93af370b.jsonl)

```sh
bash .temp/neon-performance-audit/neon-direct-batch/book-post-rank-cut/run-b.sh 3104c97297510
bash .temp/neon-performance-audit/neon-direct-batch/book-post-rank-cut/qualified/run-b.sh 9dd06ad60c6c0
bash .temp/neon-performance-audit/neon-direct-batch/book-text-snapshot/run-b.sh d59f480048e88
```

[Native text receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-post-rank-cut/native.log#L333) ·
[First-page timing](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-post-rank-cut/partial-grade.txt) ·
[Book regression and continuation receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-post-rank-cut/qualified/native.log#L465) ·
[Corrected timing](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-post-rank-cut/qualified/grade.txt)

### Primary shard layout for both Search families

Revision `9dd06ad60c6c0` applies the configurable primary shard
count to new Subject and Discovery generations, including Subject
preparation and rebuild allocation. The rebuild command checks the
native count on the exact physical result before reporting success.
The optional single-primary rank receiver is unavailable for a
multi-shard deployment. The ordinary physical routing uses the
existing document ID for writes, reads and erasure.

In B `mxf623tn-16402b41` all four configuration and worker allocation
controls passed. The two-shard native fixture hit its original
15-second Catalogue convergence window before waiting for either
physical publication. It left both physical publication and
pagination unverified. Revision `c64b951521211` first waits for the
two aliases to expose the exact Books and checks the count, then
requests the original exact HTTP continuation. The targeted B
command selected only that outstanding case. B `mxf6dsze-8b6c6402`
exited 0 with 14 assertions and zero reruns. Both active aliases
returned the same two expected originals from their own single
physical target. The real searches covered two successful primary
shards per target. The native settings agreed with the requested
layout. The ordinary Catalogue HTTP first page and continuation
returned the two originals in exact ID order and then exhausted.
The existing-layout deployment test at `58151e5469321` verified both
one-shard aliases and the original mounted Book first page. B
`mxf6s0ti-6e0a1af4` reached the fixture's 330-second CLI deadline
while waiting for rebuild completion. The test exited before
observing either successor. The instrumented C cut
`mxf7buoy-079d76ee` observed both original aliases still active and
no successor allocation. The owned CLI process lacked the check's
`REYLO_CONFIG`. The invalid fixture invocation was stopped before
repeating the same wait. Revision `173ed63b50df0` passes the private
analysis project to the CLI through the existing test-child
environment.

C `mxf7mopq-e5b0b2b4` exited 0 at `173ed63b50df0` with 175
assertions and zero reruns. The ordinary rebuild command switched
both aliases from one-shard generation 1 to two-shard generation 2.
Both physical results contained the expected originals. Mounted
Book Search refused the old cursor with 409, and the new first
page and continuation returned the exact originals. Pausing
publication left the withdrawn Book present in both indexes.
Current Search withheld it during that interval. After publication
resumed, the exact surviving page and both physical copies agreed.
The test file took 315.66 s. Large-data and mixed performance
remain open.

The focused command took 121.18 s. Its dependency artifact was a
cache hit and restored in 3.82 s. The controller's 228.76 s
dependency-preparation span included 198.29 s of host-pressure
waits. The earlier grouped run covered the unchanged allocation
controls and the ordinary Book journey. The final invocation
reused those receipts and ran only the outstanding native case.
Scoped formatting, lint and transpilation passed. Local project
typechecking stopped because the SQL compiler had no database URL.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/book-post-rank-cut/shard-only/run-b.sh c64b951521211
bash .temp/neon-performance-audit/neon-direct-batch/book-shard-layout-cutover/run.sh 58151e5469321
bash .temp/neon-performance-audit/neon-direct-batch/book-shard-layout-cutover/observed/run.sh bc3fc912eec1b
bash .temp/neon-performance-audit/neon-direct-batch/book-shard-layout-cutover/analysis-bound/run.sh 173ed63b50df0
```

[Generation layout contract](../../../services/kernel/src/search/README.md#generation-discovery-and-bootstrap) ·
[Configuration and worker allocation receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-post-rank-cut/qualified/native.log#L313) ·
[Two-shard native receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-post-rank-cut/shard-only/native.log#L119) ·
[First rebuild receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-shard-layout-cutover/native.log#L194) ·
[Missing CLI analysis configuration](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-shard-layout-cutover/observed/cli-environment-observation.jsonl) ·
[Native rebuild, cursor and withdrawal receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-shard-layout-cutover/analysis-bound/native.log#L297) ·
[OpenSearch index settings](https://docs.opensearch.org/latest/install-and-configure/configuring-opensearch/index-settings/) ·
[OpenSearch default routing](https://docs.opensearch.org/latest/field-types/metadata-fields/routing/)

### Ranking text postings and attributed evidence

Revision `0461a82c505c3` stores positions on the aggregate
`search_text` field in new Subject and Discovery indexes. Phrase
matching and relevance keep term positions and frequencies.
The public excerpt paths continue to highlight names, descriptions
and `match_atoms.value`. The terminal posting probe asks for
positions. The aggregate field supplies ranking and phrase matching.
Its offsets add storage without supplying evidence to these readers.
[OpenSearch postings settings](https://docs.opensearch.org/latest/mappings/mapping-parameters/index-options/) ·
[Excerpt query](../../../services/kernel/src/search/match-evidence.ts) ·
[Terminal posting probe](../../../services/kernel/src/search/terminal-postings.ts)

A disposable OpenSearch 3.10.1 comparison loaded 4,096 equivalent
synthetic Books into each mapping variant, with two primary shards,
one merged segment per shard and 128 nested evidence documents
per index. Both arms used the checked-in layout. The control
restored offsets only on `search_text`.

| Physical family | Offsets bytes | Positions bytes | Reduction |
| --- | ---: | ---: | ---: |
| Subject | 1,037,486 | 1,005,398 | 3.09% |
| Discovery | 1,088,162 | 1,055,043 | 3.04% |

The real DFS searches returned equal hit counts, IDs, scores,
sort tuples, matched clauses and highlighted excerpts on four pages
each for the matching term, phrase, CJK and negation controls.
The absent term returned an empty page in both variants. A keyed
phrase control returned two highlighted nested witnesses for the
same value under distinct roles. This is paired segment evidence
for the selected corpus. Whole-catalogue storage and sustained
mixed capacity require separate measurement.

Revision `4ae709395b1fc` already restricts nested evidence to
same-value collisions across roles or languages. The response
decoder then binds the matched leaf to the actual child and
current native value. A flat replacement needs to carry that same
correlation. Subject physical name/ID sort serves bounded TypeList
and its PIT continuation. Its name suggestion query scores the
three-token shingle. Subject retains both settings for those contracts.
Ordinary publisher visibility currently waits on the index
refresh. Changing the interval needs paired oldest-pending and
drain observations across both owners.
[Selective nesting](../../../services/kernel/src/search/match-atoms.ts) ·
[TypeList ordering](../../../services/kernel/src/search/service-execution.ts) ·
[Suggestion score](../../../services/kernel/src/search/public-suggestion-input.ts)

The first native C run `mxf7094s-fc4261d3` exposed two stale fixture
assumptions. OpenSearch omits its default `positions` value from the
mapping response. The terminal fixture also attempted to mutate
that immutable setting while exercising the search analyzer guard.
Revision `4d57876e893eb` corrects both controls.

C `mxf77n5m-178242f7` passed the terminal Discovery parity and
fallback control with 41 assertions. The CJK mapping and installed
analyzer test passed. The CJK writer test passed the exact
multilingual term and excerpt checks and then failed on the
`しゅた` prefix. Its paired control indexed the same real writer
fixture with the previous offsets mapping. Both mapping variants
returned zero suggestions for `しゅた`. The independent current
prefix matcher also returned false. This existing prefix defect
stopped the writer fixture before its later withdrawal checks.
Retain the postings reduction with that fixture gap recorded.
The Catalogue continuation and lagging text boundaries have
separate earlier receipts.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/search-text-postings/run.sh
bash .temp/neon-performance-audit/neon-direct-batch/search-text-postings/run-native.sh 0461a82c505c3
bash .temp/neon-performance-audit/neon-direct-batch/search-text-postings/native-paired/run-native.sh 4d57876e893eb
```

[Native index size and exact query parity](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/search-text-postings/local-pair.json) ·
[Terminal parity and paired prefix receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/search-text-postings/native-paired/native.log#L44)

### Discovery autocomplete postings

Revision `2c614301af002` removes the unused `typeahead` multifields on
Discovery `names`, `handle` and `display_name` from new physical
generations. The native autocomplete query and installed template target
Subject. Discovery keeps the ordinary text and exact-name fields, and
retains the named prefix analyzer for explicit analysis requests.
[Subject suggestion route](../../../services/kernel/src/search/public-suggestion.ts) ·
[Discovery mapping](../../../services/kernel/db/search/indices/discovery.json)

Paired isolated OpenSearch 3.10.1 indexes used 3,584 synthetic Books,
512 synthetic Accounts, two primary shards and one segment per
shard. The candidate reduced primary store from 1,085,983 to
398,566 bytes (63.30%). The six Book term, phrase, CJK, negation
and empty controls returned identical counts, rankings, sort tuples
and excerpts across up to four successive pages. The nested
highlight, Account handle and display-name matches, and named
prefix analyzer agreed. Five mapping and suggestion contract cases
passed with 78 assertions. The percentage applies to this corpus.
The change takes effect when Discovery builds a new physical generation.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/discovery-suggestion-mapping/run.sh
```

[Paired engine result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/discovery-suggestion-mapping/local-pair.json) ·
[Mapping and suggestion tests](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/discovery-suggestion-mapping/engine-tests.log)

### Current membership for Discovery kind counts

A stable positive Account Source row still refuses missing,
foreign, changed or malformed hydration. The seven Account admission
assertions passed at `1995b3629215` in a wider invocation with three
separate observation-custody failures. The counterexample test is
unchanged on the current branch. The count lane already emits the
pair after current admission. Taking the count directly from native
candidate IDs would expose a positive kind count where the current
lane withholds it. Decline that universal substitution. Person and
Character relation context may also restart the page, and the metadata
owner rechecks its row after dependent reads. The routed Subject
Summary authorization is a candidate for an owner projection with
member, absent and refusal outcomes. An implementation can avoid
building presentation when it preserves native Summary readiness,
relation restarts and the final owner reads. Keep the admitted
hydration path for other owners.
[Account regression](../../../services/kernel/test/search/discovery-current-account-admission.test.ts#L211) ·
[Reached assertion](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/before-neon-evidence/handoffs/common-book-filter-2026-12-02/independent-cutover/book-discovery-mocked-1995b3629215.log#L9) ·
[Current count path](../../../services/kernel/src/search/discovery-service.ts#L1152) ·
[Subject authorization](../../../services/kernel/src/semantic/subject-reading-application.ts#L1000)

### PostgreSQL partitions and index constraints

Neon proposed 64–256 physical partitions for the largest routed
tables. The first comparison used the two largest Book erasure
inventories, `semantic.erasure_locator` and
`semantic.erasure_source_record`. Both already bound the logical
home on the ordered cursor and pending locator point. At
`bd310ab67c7b8`, a disposable PostgreSQL 19.0 database held 524,288
rows per table and layout, evenly distributed across 4,096 homes.
Each layout used the same columns and index definitions. The
candidate had 64 leaves per table hashed by `partition_no`.

The prepared generic source cursor pruned 63 leaves and used one
leaf primary key. Four clients ran 16,000 transactions per window,
with the same seed and the control bracketing the candidate. Each
repeatable-read transaction fetched one source continuation and one
pending locator. The unpartitioned windows averaged 0.114–0.149 ms
and 26,882–35,131 transactions/s. The hash windows averaged
0.310–0.318 ms and 12,564–12,893 transactions/s. All read windows
completed without failures. The two tables' initial heap and index
footprint rose from 502,284,288 to 507,781,120 bytes (+1.09%).

The durable write windows updated one locator and appended one
source row per transaction with fsync and synchronous commit on.
The unpartitioned layout returned 248.8–272.0 transactions/s and
the hash layout 246.3–266.4 transactions/s. All four windows
completed 16,000 transactions without failures. The ranges overlap.
The harness uses the isolated table statements and adds no
application triggers, Search traffic or publication workers.

Decline this 64-leaf erasure layout for the current placement.
Dropping it from the rollout preserves the indexed cursor and avoids
a physical rewrite. This comparison isolates layout cost on two
tables. It leaves vacuum concurrency, colder data and physical
qualification at 1B, 3B and 10B open. The separately measured
1,411.89 GiB floor for 1B authored Books already exceeds A's
1 TiB budget. Partitioning these inventories retains every row.
Reject the blanket relocation for this release on the same
evidence. Evaluate physical partitions separately for each owner
once a held native cursor, vacuum interference, or cold block
budget exposes a cost the new layout can remove.
[PostgreSQL partition pruning and maintenance](https://www.postgresql.org/docs/current/ddl-partitioning.html) ·
[Book storage floor](#book-storage-floor-on-a)

Keep the native temporal constraint on
`access.resource_role_grant`. The installed permission reader already
uses a full-key B-tree predecessor, then tests containment. That
predecessor relies on the GiST-backed key to reject overlapping
intervals with different starts. A start-key B-tree alone allows
both intervals. The full identity also includes subject kind and
subject role. Replacing the exclusion would require the same
interval invariant across every writer and transaction snapshot.
Neon's selective-GiST option fits the current Access contract.
[Access predecessor contract](../../../services/kernel/src/access/README.md) ·
[Native temporal constraint](../../../services/kernel/db/access/schema.sql)

Decline removing `relay_head_change` and
`identity_home_birth_transaction` to enable HOT on these updates.
Both readers seek the ordered suffix above the prior snapshot's
upper XID and probe the exact XIDs that were still running at that
snapshot. Those probes cover commits in both orders without reading
every home on a quiet pass. Removing the indexes requires an
equivalent ordered, recoverable change witness. The sweep does not
add another durable write path for that purpose.
[Relay change reader](../../../services/kernel/src/events/relay-discovery.ts) ·
[Identity birth change reader](../../../services/kernel/src/semantic/identity-adapters/home-birth-basis.ts)

```sh
bash .temp/neon-performance-audit/neon-direct-batch/erasure-home-partitions/run.sh bd310ab67c7b8
```

[Paired transactions](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/erasure-home-partitions/bench.log) ·
[Durability settings, footprint and pruned plan](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/erasure-home-partitions/footprint-and-plan.txt)

### Current-branch single-A mixed check

A `mxf8dacn-b3cf5282` at `694f958fc210f` passed 82 assertions
with exit 0 and zero reruns. One ordinary CLI listener used 32
normal permits and 40 data connections. The exact first page,
continuation and linked Detail shared the same isolated schedule
with ordinary Detail and unique Book creation. PostgreSQL ran
with fsync, full-page writes and synchronous commit on, with
both Search publication lanes active.

The 20-second offer issued and settled all 20,000 originals.
There were zero unfinished operations and zero dropped arrivals.
Every route had fewer than 95% correct by cutoff, so its p95
from the planned arrivals is unavailable. Successful HTTP p95
measures only the successful responses.

| Original | Offered/s | Timely correct/s | Failed | Late correct | Unissued | Successful HTTP p95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Exact Detail | 750 | 68.50 | 13,589 | 41 | 0 | 740.5 ms |
| Two-page Search with linked Detail | 150 | 5.05 | 2,888 | 11 | 0 | 2,855.1 ms |
| Durable Create | 100 | 1.10 | 1,974 | 4 | 0 | 1,974.5 ms |

The native check found 26 durable Creates and 26 resulting
documents in each physical index. The replay returned the exact
original HTTP 201. Discovery and Subject each had zero pending
positions before offer, at client drain and after publication
observation, so neither had an oldest pending item at the sampled
cuts. Peak backlog between cuts remains unmeasured.

The normal entry queue refused 2,728 of 3,000 Search first pages.
157 first pages, 112 continuations and all 112 linked Details
matched the exact reference. Continuation failures included 29
restart responses, 14 not-ready responses and 2 overloads.
The largest loss is at initial admission. Both publication lanes
drained the durable Creates at the load this run admitted.

The earlier `9e52bfe535895` arm recorded 78.75/7.05/1.35 correct/s.
The latest absolute numbers are lower. The two runs used different
fixture and writer seeds, and the earlier arm added stage tracing.
The pair of observations leaves individual change impact
unattributed. The earlier matched Search improvement and rejection
of the warm named-opening variant retain their original receipts.
[Earlier matched data](#matched-a-decision-for-the-named-book-opening) ·
[Post-ranking admission cost](#post-ranking-work-on-the-ordinary-book-path)

The native command took 426.10 s. Dependency preparation took
127.41 s and included 100.16 s of host-pressure waits. The existing
SQL analysis cache handled all 2,521 files. The current-branch
check reused the mounted continuation, withdrawal and rebuild
receipts and exercised replay and dual publication within its
single mixed fixture. This invocation selected native tests.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/current-single-a/run-a.sh 694f958fc210f
```

[Mixed grade and queue ages](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-single-a/grade.json) ·
[Native receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-single-a/native-a.jsonl) ·
[Assertions and timing log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-single-a/native-a.log)

### Combined Detail, Discovery wire and Bearer qualification

| Contract | Selected evidence |
| --- | --- |
| Exact Search first page, continuation and linked Detail | C `2a318fd0026b7` mounted the Book CLI and passed 395 assertions covering exact order, current withdrawal, durable replay and both indexes through rebuild. [Search run](#close-the-discovery-wire-in-one-response-pass) |
| Discovery response shape | C `5d0d831354219` passed 27 owner, pre-signing and mounted authorization cases with 468 assertions. Its Book case stopped at the production Auth rate limit. The focused Book run used the fixture's standard environment. [Native transport receipts](#close-the-discovery-wire-in-one-response-pass) |
| Current Detail disclosure and release | C `e7be277afd8b9` passed 180 assertions in five mounted cases. [Detail run](#share-the-imported-detail-checkout-across-its-closing-cuts) |
| Bearer, grant and current Account authority | The grouped B run and focused C run covered invalidation, delegated authority, native refusal, and one anchor read. [Bearer runs](#compile-the-bearer-owner-statements) |
| Recovery of publication work | Reuse the retained Subject interruption, lost acknowledgement and restart checks and the latest mounted Book Discovery replacement. [Subject recovery](#subject-recovery-and-worker-restart-on-a) · [Discovery replacement](#close-the-discovery-wire-in-one-response-pass) |

The two Detail changes in the current pin do not change the durable
Create command, publication recovery or Search custody. Each retained
receipt keeps its original revision and coverage. The current-pin
combined acceptance uses the existing mixed fixture with durable Create
and replay, exact journeys and both publishers active.

#### Single-A mixed result at `e7be277afd8b9`

Isolated run `mxfhux5d-5713ce58` passed the native fixture with
94 assertions and zero reruns. It issued all 20,000 planned
operations and settled every operation. The 20-second window used
one CLI listener, 40 data connections and 32 normal permits with
32 waiting positions. PostgreSQL used fsync, synchronous commit
and full-page writes. Both publishers were active. No production
traffic or data participated.

| Journey | Offered/s | Timely correct/s | Failed | Late correct | Unissued | Planned-arrival p95 | Successful HTTP p95 |
| --- | ---: | ---: | ---: | ---: | ---: | --- | ---: |
| Exact Detail | 750 | 76.60 | 13,428 | 40 | 0 | Unavailable | 605.00 ms |
| Exact two-page Search and linked Detail | 150 | 7.65 | 2,834 | 13 | 0 | Unavailable | 2,682.25 ms |
| Durable Create | 100 | 1.40 | 1,968 | 4 | 0 | Unavailable | 1,951.05 ms |

Fewer than 95% of planned arrivals were timely and correct in
each journey, so p95 and p99 from planned arrivals are unavailable.
Failures comprised 18,189 HTTP 503 and 41 HTTP 409 responses.
The normal entry queue was full for 2,662 of 3,000 first-page
Search requests (88.73%). The run matched 224 first pages,
171 continuations and 166 attached Details to the reference.
Continuation failures included 41 restarts, nine not-ready
responses and three overloads. Five attached Details encountered
continuation admission overload.

| Publication owner | Before offer depth / oldest age | At client drain depth / oldest age | After observation depth / oldest age |
| --- | --- | --- | --- |
| Discovery | 0 / no pending item | 0 / no pending item | 0 / no pending item |
| Subject | 0 / no pending item | 0 / no pending item | 0 / no pending item |

The native fixture found 32 durable Create receipts and 32
corresponding documents in each physical index. A duplicate Create
returned the exact original HTTP 201. The sampled depths give no
peak queue bound between samples or at the target Create rate.

The previous single-A pin `694f958fc210f` used identical harness
hashes, offer rates, limits and durability overlay. Its timely
rates were 68.50, 5.05 and 1.10 RPS. The new run returned 85.65
total timely operations/s, up from 74.65. Both runs used 24 Detail
originals but generated different rosters, reference digests and
writer identities. This comparison describes the two observations.
It leaves change-level attribution open. The historical 741.85
exact Detail/s came from a Detail-only four-listener run with
no concurrent Search or Create. [Historical workload boundaries](#historical-detail-and-mixed-baselines)

The current capacity gate is open. Reducing occupied first-page
work is the highest-leverage Search change under this mix. Previous
matched traces charged most permit time to admitted native reads,
including work on successful pages. With 32 shared permits, 150
Search journeys/s would have at most 213 permit-ms per journey if
that route were alone. A change needs to reduce the native proof
and presentation work while retaining current authorization,
Source and rank. The earlier single-snapshot implementation
passed correctness and lost 10.77% mixed goodput, so this result
does not reopen that implementation. A same-seed comparison and
full absolute capacity qualification are still outstanding.
[Permit attribution](#post-ranking-work-on-the-ordinary-book-path) ·
[Matched snapshot decision](#matched-a-decision-on-the-book-snapshot-batch)

For the next Q3 cut, keep native candidate membership and skip
content reconstruction only when the current proof covers exact
selected and absent inputs. The existing native test changes the
selected word-count fact while the Subject and home headers stay
identical. It rules out a fence made from those headers alone.
Retain the existing content read when the point proof is incomplete.
The mounted Book test already covers a newly eligible predecessor,
withdrawal and the retained cursor. Compare native read submissions
and occupied time on fresh origins there before running another
mixed pair. The scheduled predicate already uses singleton keyword
pruning. Broader pruning needs a separate predicate with extra raw
candidates or engine windows to remove.
[Candidate close](../../../services/kernel/src/search/discovery-current.ts#L772) ·
[Same-header word-count test](../../../services/kernel/test/semantic/book-card-publication-store.test.ts#L547) ·
[Mounted Book oracle](../../../services/kernel/test/search/book-word-filter-http.test.ts#L746)

The native command took 411.98 seconds. Dependency preparation
took 388.81 seconds, including 316.92 seconds in host-pressure
waits. The check reused all 2,521 SQL analyses. The invocation
selected native tests. It reused mounted recovery and rebuild
evidence without injecting those failures into the measured window.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/detail-source-lease/single-a/run.sh e7be277afd8b9
```

[Mixed grade and queue ages](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/detail-source-lease/single-a/grade.json) ·
[Native receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/detail-source-lease/single-a/native-a.jsonl) ·
[Assertions and timing log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/detail-source-lease/single-a/native-a.log) ·
[Harness input hashes](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/detail-source-lease/single-a/input.sha256)

#### Book candidate-content row versions

Candidate `6f7dbeec6a7c8` replaced the singleton-keyword closing
content packet with a proof of raw selection keys and their persisted
writer transaction IDs. The title-input home revisions covered the
native term, provenance and disclosure inputs. The candidate required
current store lineage, active homes and unchanged Definition
activation, and kept full reconstruction when the proof changed or
the content depended on foreign Source records and Account agents.
The projected-row stamp acquired no extra home lock. Its migration
rewrote the existing projection to install the stamp.

The local PostgreSQL 19.0 comparison used the same 24 Books, 45
content rows, one snapshot and identical input parameters for
alternating arms. Both opening packets returned equal content
after removing their different proof fields. Each closing query
confirmed its opening proof. Across nine pairs of 40-call windows,
all nine candidate pairs were slower.

| Native statement slice | Full content proof median | Row-version proof median |
| --- | ---: | ---: |
| Opening | 1.121 ms | 1.417 ms |
| Closing | 0.982 ms | 1.025 ms |
| Combined | 2.102 ms | 2.443 ms |

The candidate increased combined median time by 16.2%, so the branch
restores the stock content proof. The measured slice excludes HTTP
admission, rank, publication and mutation throughput. A mixed rerun
would need a different candidate with a material reduction in work.
The first local harness reached the native opening comparison and
then stopped because it embedded a trailing SQL semicolon in the
control subquery. The SQL-only paired harness corrected that
fixture error and timed both operations.

C `mxfj2rko-3a587182` passed both selected cases with 446
assertions and zero reruns. The 51-assertion native case held
a same-key word-count update open through the opening read.
It confirmed the old content before commit and rejected the
stale content after commit with unchanged Subject and home
headers. The mounted HTTP case passed 395 assertions for exact
Book order, continuation, withdrawal, durable replay, proof
fallback and physical replacement. The isolated command took
603.24 seconds, including 375.07 seconds to analyze 2,521 SQL
files for the changed schema. The correctness result preserves
the evidence for the withdrawn candidate.

```sh
bun run --cwd services/kernel derived schema
bash .temp/neon-performance-audit/neon-direct-batch/book-content-basis/run-local-sql.sh
bash .temp/neon-performance-audit/neon-direct-batch/book-content-basis/run.sh 6f7dbeec6a7c8 \
  test/semantic/book-card-publication-store.test.ts test/search/book-word-filter-http.test.ts -- +  --test-name-pattern '^(native Book candidate content rechecks a discarded scalar even when the opening anchors stay current|ordinary Book filter HTTP serves exact pages and current details across a Discovery rebuild)$'
```

[Paired SQL measurements](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-content-basis/paired-component.json) ·
[Initial harness failure](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-content-basis/paired-component.log) ·
[Mounted regression log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-content-basis/mounted-native-6f7dbeec6a7c8b19371a77f3d694d9b659c01036.log) ·
[Native receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-content-basis/mounted-native-6f7dbeec6a7c8b19371a77f3d694d9b659c01036.jsonl)

#### Encode the complete Book candidate proof directly

Revision `79290c68bfad3` keeps the same current content fields,
ordered selection, eligibility rules and SHA-256 comparison as
the restored control. Opening and FINAL now hash PostgreSQL's
binary record encoding. Each row frames its field types,
lengths and nulls. The statement retains the source body and
provenance in the fingerprint and avoids reconstructing a JSON
object for each row. The fingerprint remains request-local.
This change needs no new database column or writer effect.

On the same 24-Book component fixture, the nine alternating
pairs of 40-operation windows returned equal candidate content
and confirmed each arm's opening proof on its closing read.
The combined median was 1.400 ms, down 32.6% from 2.077 ms.
Opening was 1.102 → 0.764 ms and closing was 0.971 → 0.638 ms.
The individual paired reductions ranged from 29.3% to 33.4%.
These measurements price the two PostgreSQL statements on the
same snapshot. The matched A test later evaluated this change
together with the transaction setup batch and withdrew the pair.
[Paired decision](#matched-a-result-for-binary-book-proof-and-birth-setup)

C `mxfjm0w9-922cc749` passed both selected regressions with
441 assertions and zero reruns. The retained Book and rebuild
case reached exact pages, continuation, linked Detail,
withdrawal, Create replay and both publication lanes. The
native same-key case proved the full packet fingerprint stays
equal while a word-count update is uncommitted and changes
after commit with identical Subject and home headers. The
current content check refused the stale opening. This command
took 230.08 seconds. It reanalyzed one SQL file and reused the
other 2,520 analyses because the schema stayed unchanged.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/book-content-basis/run-local-binary-proof.sh
bash .temp/neon-performance-audit/neon-direct-batch/book-content-basis/run.sh 79290c68bfad3 \
  test/semantic/book-card-publication-store.test.ts test/search/book-word-filter-http.test.ts -- \
  --test-name-pattern '^(native Book candidate content rechecks a discarded scalar even when the opening anchors stay current|ordinary Book filter HTTP serves exact pages and current details across a Discovery rebuild)$'
```

[Paired binary encoding measurement](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-content-basis/paired-binary-proof.json) ·
[Mounted binary proof log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-content-basis/mounted-native-79290c68bfad3c8cad2a505c9d692c05c4e2b2da.log) ·
[Native binary proof receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-content-basis/mounted-native-79290c68bfad3c8cad2a505c9d692c05c4e2b2da.jsonl)

#### Batch initial Subject writer setup

Revision `9a66553c1eae6` acquires the exact home lock before the
writer snapshot. Its next submission starts SERIALIZABLE,
transfers the session lock to the transaction and sets both
local timeouts. With authority already prepared, this replaces
four setup submissions with one. The native test observed two
physical submissions including the initial lock attempt. A busy
home opens a receipt-only transaction with its own timeout setup.
On a miss, fresh authority still runs after the wait and before
the writer snapshot. The writer keeps its separate durable COMMIT.

C `mxfk2egw-6ad67c14` passed 15 selected cases with 601
assertions and zero reruns. The group covered same-home blocking,
an independent home, snapshot age, revocation while queued,
timeouts, lost lock replies, exact receipts and replay, native
Book birth and both publication lanes. The command took 243.33
seconds and reused all 2,521 SQL analyses. An earlier local
probe stopped before the tests because the scratch database
had no migrated Access schema. The C command reused the
repository's migrated fixture.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/birth-setup-batch/run.sh 9a66553c1eae6 \
  test/command/identity-birth-gate.test.ts test/semantic/subjects-http.test.ts \
  test/semantic/book-canonical-birth.test.ts test/search/book-word-filter-http.test.ts -- \
  --test-name-pattern '^(birth setup batches|preparation keeps local|a rejected preparation|the original deadline retires|a lost pg_|a Book create replays|a committed Book create replays|a queued creation checks|a fresh Book|a Book create and its replay|authored Book birth|ordinary Book filter HTTP)'
```

[Native setup and mounted log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/birth-setup-batch/mounted-native-9a66553c1eae668afe294d603327adaf31f59b7c.log) ·
[Native receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/birth-setup-batch/mounted-native-9a66553c1eae668afe294d603327adaf31f59b7c.jsonl)

#### Matched A result for binary Book proof and birth setup

Isolated A `mxfk5pd0-773b69fd` used control
`d5a3e3b74fc2c4382366da5de1b1962abbf883e3` and candidate
`9a66553c1eae668afe294d603327adaf31f59b7c`. The fixture
verified each serving tree, the same 24-Book roster, actor seed
and exact response reference, and matching offered arrivals.
Each arm offered 20,000 originals over 20 seconds, using one
ordinary CLI listener, 32 normal permits, 32 normal queue
positions and 40 data connections. PostgreSQL ran with fsync,
synchronous commit and full-page writes. Both ordinary owners
published the seed and stayed active through load and drain.
The pair passed 147 assertions with zero reruns.

| Journey | Offered/s | Timely correct/s control → candidate | Failed control → candidate | Late correct control → candidate | Unissued control → candidate | Successful HTTP p95 control → candidate |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Exact Detail | 750 | 91.10 → 63.55 | 13,149 → 13,693 | 29 → 35 | 0 → 1 | 531.5 → 727.5 ms |
| Two-page Search with linked Detail | 150 | 8.95 → 5.15 | 2,788 → 2,870 | 33 → 27 | 0 → 0 | 2,469.0 → 2,922.4 ms |
| Durable Create | 100 | 1.20 → 1.05 | 1,975 → 1,979 | 1 → 0 | 0 → 0 | 1,896.0 → 1,645.0 ms |
| Total | 1,000 | 101.25 → 69.75 | 17,912 → 18,542 | 63 → 62 | 0 → 1 | — |

Scheduled-arrival p95 and p99 are unavailable for every route
in both arms because fewer than 95% were correct by the cutoff.
There were zero unfinished originals. Failures were 17,874 →
18,515 HTTP 503 and 38 → 27 HTTP 409. Each owner published every
durable Create, 25 on control and 21 on candidate, to its physical
index. Both arms replayed the original HTTP 201 exactly.

| Owner | Before offer depth / oldest age | At client drain depth / oldest age | After observation depth / oldest age |
| --- | --- | --- | --- |
| Discovery, both arms | 0 / no pending item | 0 / no pending item | 0 / no pending item |
| Subject, both arms | 0 / no pending item | 0 / no pending item | 0 / no pending item |

These snapshots leave peak backlog between cuts unmeasured.
The first normal queue refused 2,652 → 2,704 of 3,000 Search
originals. Even perfect completion of every other first-page
attempt would cap the observed journey rate at 17.40 → 14.80/s.
Exact first pages, continuations and linked Detail reads through
drain were 263/217/212 → 163/130/130. First-page deadline replies
rose from 35 to 88. The instrumented first-page intervals occupied
141.73 → 144.12 permit-seconds through drain, with 538.90 →
884.16 observed permit-ms per exact first page. This includes
failed work within the instrumented intervals.

The candidate lost 31.1% aggregate timely goodput in this fixed-order,
single-window pair. `f793bdfee18e3` restores the three changed
serving files to the control. The binary proof's PostgreSQL reduction
and the writer setup's exchange reduction remain valid component
results. Both changed together, and one control-first pair cannot
assign the loss to either change or establish a repeatable effect size.
For capacity, prioritize the exact first-page work inside admission.
Use permit time attributed to opening, ranking and FINAL in a fixed
foreground slice with publishers active to identify the next reduction.
Retain the existing admission cap and current owner proofs while
verifying that the route can produce more exact pages per permit.

The native command took 762.32 seconds with one reanalyzed SQL file.
Dependency preparation took 412.38 seconds, including 376.61 seconds
of host-pressure waits outside the command. Both arms independently
qualified their live indexes. Cold publication finished about 315
and 270 seconds after arm start, compared with 40 seconds of scheduled
traffic in total. Reuse this control for a discriminating follow-up.
An identical rerun would neither attribute the regression nor address
the first-page admission cost.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/birth-setup-batch/paired-a/run-a.sh d5a3e3b74fc2c 9a66553c1eae6
python3 .temp/neon-performance-audit/neon-direct-batch/birth-setup-batch/paired-a/compare.py
```

[Native result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/birth-setup-batch/paired-a/pair-a.log) ·
[Source-bound receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/birth-setup-batch/paired-a/pair-a.jsonl) ·
[Per-route results, queue depths and permit trace grade](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/birth-setup-batch/paired-a/comparison.json)

#### Share the complete Book page before individual replies

The A control retained 105 paid rank openings for 359 enrolled
first-page originals, including 254 follower positions. These
are roster positions, independent of the number of correct
responses. The earlier mounted group of three still executed 27
named candidate, keyword, card, Summary, List and Rating
submissions across its readers. Building the common packet
once could remove 18 of these in this fixture. Even pricing the
Summary, List and Account checks per original leaves 12
repeated submissions. The earlier shared FINAL joined readers
after their own body work, removed only three SQL submissions
in that mounted group and committed no shared close in A.
[Mounted group grade](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-stock-shared-final/group-grade.json) ·
[Earlier matched decision](#retained-book-opening-and-final-mixed-comparison)

Qualify one exact anonymous first-page packet on the paid
opener's existing named Source FINAL. The roster must close
before dispatch. Each original needs opening authority and a
closing Access check on the qualifying current cut, its own
deadline and its own cursor. Independent scope, an incomplete
first window or an unproved shared close takes the ordinary
path. The existing retained rank close is a read-only proof.
The paid opener must use its writable named Source proof with
the exact first-window roster and confirmed commit before
delivering any shared packet.

The smallest capacity discriminator is a fixed mounted width
one, four and eight comparison with both publishers active.
Require independent Access and continuation after physical PIT
release, one common packet, and a 20% reduction in occupied
permit time per exact page at widths four and eight. A revoked
member, concurrent withdrawal or generation replacement, and a
lost FINAL commit response must preserve refusal or recovery.
A C or B cohort improvement merely qualifies the mechanism.
The complete scheduled mixed capacity target still needs A.

C run `mxfmo7gw-9ee0e843` at `9fda668d4e9cb` delivered
eight exact first pages from one paid opening. The cohort
used 181.56 Normal permit-ms, or 22.70 per page, and 94 SQL
exchanges. A single native execution supplied the candidate
content, card, keyword, Summary, List, Rating and FINAL
evidence. The trace records eight anonymous permission
formula reads and zero borrowed-rank opening or disclosure
queries. Each original opened Access and received a distinct
cursor. The paid observation retained the exact seven-member
follower roster, and sampled member cursors continued after
its physical PIT was released.

The mounted file passed 420 assertions, including ordinary
Book creation and replay, both physical index publications,
rebuild, current withdrawal, and the existing lost opening
commit fault. The scheduler and retained-rank reader added
131 assertions. The scheduler proved that a denied peer
follows the ordinary path and a cancelled peer receives no
shared reply. An injected lost shared FINAL acknowledgment
and a matched width-one/four/eight control remain unmeasured.
The earlier 309.26 permit-ms width-three trace also used a
different serving revision. The cohort receipt establishes
the repeated-work removal on C. The same-seed 750/150/100
A comparison tests the net effect under mixed admission.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/book-stock-packet/run.sh 9fda668d4e9cb b,c
python3 .temp/neon-performance-audit/neon-direct-batch/book-stock-packet/grade-cohort.py
bash .temp/neon-performance-audit/neon-direct-batch/book-stock-packet/paired-a/run-a.sh 317939828f987 9fda668d4e9cb
```

[Mounted log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-stock-packet/native-9fda668d4e9c-b,c.log) ·
[Mounted run receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-stock-packet/native-9fda668d4e9c-b,c.jsonl) ·
[Cohort grade](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-stock-packet/cohort.json)

#### Matched A result for the shared Book first page

Isolated A `mxfmxtam-8667eea3` compared serving revisions
`317939828f987` and `9fda668d4e9cb` with the same 24-Book
roster, writer seed, exact response reference, and input
schedule. Each arm offered 20,000 originals over 20 seconds
through one CLI listener with 32 Normal permits, 32 queue
positions and 40 data connections. Both index publishers
stayed on. PostgreSQL used fsync, synchronous commit, and
full-page writes. The source-bound run passed 163 assertions
with zero test reruns.

| Journey | Offered/s | Timely correct/s control → shared | Failed control → shared | Late correct control → shared | Unissued control → shared | Successful HTTP p95 control → shared |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Exact Detail | 750 | 74.90 → 73.60 | 13,472 → 13,492 | 30 → 36 | 0 → 0 | 600.0 → 648.3 ms |
| Two-page Search with linked Detail | 150 | 6.15 → 8.30 | 2,856 → 2,815 | 21 → 19 | 0 → 0 | 2,782.0 → 2,564.2 ms |
| Durable Create | 100 | 1.20 → 1.30 | 1,974 → 1,972 | 2 → 2 | 0 → 0 | 1,821.3 → 1,790.0 ms |
| Total | 1,000 | 82.25 → 83.20 | 18,302 → 18,279 | 53 → 57 | 0 → 0 | — |

Scheduled-arrival p95 and p99 are unavailable on every
route in both arms because fewer than 95% were correct by
the cutoff. There were zero unfinished originals. Failures
comprised 18,269 → 18,227 HTTP 503 and 33 → 52 HTTP 409.
Native replay reproduced the original HTTP 201 in each arm.
Each owner published all 26 → 28 durable Create receipts
to its own physical index.

| Owner, both arms | Before offer depth / oldest age | At client drain depth / oldest age | After observation depth / oldest age |
| --- | --- | --- | --- |
| Discovery | 0 / no pending item | 0 / no pending item | 0 / no pending item |
| Subject | 0 / no pending item | 0 / no pending item | 0 / no pending item |

The cuts leave peak in-window backlog unmeasured. Occupied
first-page permit time through drain fell from 140.63 to
96.94 seconds while exact first pages increased from 198
to 272. This reduced charged permit time per exact first
page from 710.28 to 356.41 ms. Exact continuations and linked
Detail reads through drain rose from 149/144 to 192/185.
The Normal entry queue still refused 2,694 → 2,679 of 3,000
first-page originals. If every other first page completed,
that admission rate alone would cap the candidate at 16.05
correct journeys/s in this window. Continuation queue-full
refusals rose from 7 to 21 and rank restarts from 33 to 52.

Retain the shared first-page path for its demonstrated
Search benefit and preserved correctness. The fixed-order
pair recorded 35.0% higher Search goodput, 1.2% higher
aggregate goodput, and 1.7% lower Detail goodput. One pair
does not establish repeatability, and the combined capacity
gate remains open. Reopen admission at exact-key enrolment
and at the now busier continuation. Price independent
deadlines, entry and continuation fairness, and memory against
the physical work shared by the roster. Use the existing
same-seed result as the control for a material change.

The native command took 802.43 seconds. Dependency preparation
took 445.47 seconds, mainly in host-pressure waits and source
verification. Both arms rebuilt their seed indexes before
the timed offer. The scheduled load occupied 40 seconds in
total.

[Native pair log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-stock-packet/paired-a/pair-a.log) ·
[Source-bound A receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-stock-packet/paired-a/pair-a.jsonl) ·
[Per-route, queue-age and permit grades](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-stock-packet/paired-a/comparison.json)

#### Matched A result for Book dispatch queue charges

A `mxfpbx39-00c1072f` compared control `c194ce90b336a` with
`26175e35b69be` on the same restored writer and 24-Book seeds and
exact response reference. One listener had 32 Normal permits,
32 queue positions and 40 data connections. Both publishers and
PostgreSQL fsync, full-page writes and synchronous commit stayed
on. Each arm scheduled 20,000 originals over 20 seconds.
The mounted command passed with 189 assertions and no reruns.

| Journey | Offered/s | Timely correct/s control → dispatch | Failed control → dispatch | Late correct control → dispatch | Unissued control → dispatch | Successful HTTP p95 control → dispatch |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Exact Detail | 750 | 77.95 → 95.50 | 13,418 → 13,049 | 23 → 41 | 0 → 0 | 665.9 → 610.0 ms |
| Two-page Search with linked Detail | 150 | 6.90 → 9.70 | 2,840 → 2,777 | 22 → 29 | 0 → 0 | 2,605.2 → 2,292.4 ms |
| Durable Create | 100 | 1.35 → 1.70 | 1,970 → 1,963 | 3 → 3 | 0 → 0 | 1,862.3 → 1,844.0 ms |
| Total | 1,000 | 86.20 → 106.90 | 18,228 → 17,789 | 48 → 73 | 0 → 0 | — |

Every route completed below 95% of planned originals by the
cutoff. Scheduled-arrival p95 and p99 are therefore unavailable
in both arms. Unfinished originals were zero. Failures comprised
18,165 → 17,721 HTTP 503 and 63 → 68 HTTP 409. Exact HTTP 201
replayed and both physical indexes published all 30 → 37 durable
Create receipts.

| Owner, both arms | Before offer depth / oldest age | At client drain depth / oldest age | After observation depth / oldest age |
| --- | --- | --- | --- |
| Discovery | 0 / no pending item | 0 / no pending item | 0 / no pending item |
| Subject | 0 / no pending item | 0 / no pending item | 0 / no pending item |

The three observations leave peak in-window queue age
unmeasured. The first-page Normal entry queue refused
2,712 → 2,610 of 3,000 first arrivals. Exact first pages
rose from 248 to 360 through drain. Occupied first-page permit
time fell from 88.91 to 74.03 seconds, or 358.51 → 205.64 ms
per exact first page. In the listener-wide entry probe, 15,791
of 16,052 refusals in the control had already-started follower
charges still attached. Removing just those charges would make
each of those instantaneous cap checks fit. With release at
dispatch, all 15,477 probed refusals occurred without such
charges. The counter diagnoses the cap check and neither models
subsequent scheduling nor predicts rescued completions.
The serving log recorded 1,786 → 1,711 Create refusals at the
shared Normal check before credential verification. Detail's
ordinary entry queue-full replies fell from 13,152 to 12,674
while entry displacement rose from 266 to 375. Use timely
correct goodput across all routes when deciding any change to
queue preference.

Keep the fix. It retains the queue limits, each request's deadline
and current authority, and independent re-admission on fallback.
Aggregate goodput rose 24.0% in one fixed-order pair. The native
journey also recorded 168 → 242 exact second pages and 160 → 223
linked Details. Continuation queue-full failures increased from
11 to 38 and linked-Detail queue-full failures from 8 to 19.
Rank restarts rose from 63 to 68. Only seven of 74 retained opens
had singleton rosters in the candidate. At the observed per-page
price, 150 exact first pages per second alone would occupy 30.85
of the 32 Normal permits. The combined target also needs Search
continuations, Detail and durable Create. Prioritize lower native
work before extending Book roster enrollment or moving more
waiting slots. The combined throughput and latency gates remain open.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/book-dispatch-queue/paired-a/run-a.sh c194ce90b336a 26175e35b69be
bun test test/admission-yield.test.ts test/search/stock-book-rank-openings.test.ts
```

Run the Bun test selection from `services/kernel`. It passed
15 tests and 85 assertions. The source-bound A command took
817.78 seconds after transport and preparation. Preparation
took 462.76 seconds, with 422.62 seconds in host-pressure waits.
[A log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-dispatch-queue/paired-a/pair-a.log) ·
[A source receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-dispatch-queue/paired-a/pair-a.jsonl) ·
[Exact mixed and permit grades](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-dispatch-queue/paired-a/comparison.json)

#### Share preparatory inputs for a waiting Book group

`4448d257f2d1e` carries the Global Context input and Access clock
from the existing composed opening into each anonymous request
already waiting on the exact Book query. The roster closes before
the native observation. Each member binds its own Access capability
and deadline, takes its ordinary live permission decision, and
uses current permission and platform state at disclosure. The
existing one-second preparation lifetime applies. A late or fallback
request opens independently. Direct Access overrides preserve the
gate-only opening when the route lacks the installed eligibility
preparation.

B `mxfza8hs-cda8ccdc` ran two mounted cases at that revision with
433 assertions and zero reruns. The eight-original group used one
composed opening, with a second composed opening for its unrelated
blocker. Its preparation submitted no separate Context or Access
clock read between the group opening and the native rank opening.
The group still ran independent permission checks and returned eight
exact pages and distinct cursors. The same test covered individual
continuation and linked Detail, durable Create and replay, both
physical indexes, rebuild and current withdrawal. The second test
confirmed zero platform reads for a queue refusal and the ordinary
closed-gate response after admission.

The local scheduler and permit suites passed 15 tests and 91
assertions. `e08f19d645fee` narrows the existing SQL observer name
type. Cached full-project typecheck still exited with errors in other
files and reported none in the edited Search and Semantic files.
The B command took 199.97 seconds after dependency preparation and
reused all 2,523 SQL analyses. This proves fewer native submissions
for preparation. Held-time savings and matched mixed capacity
still require measurement on a materially larger candidate.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/run-book-opening.sh 4448d257f2d1e c,b
bun test --cwd services/kernel test/search/stock-book-rank-openings.test.ts test/admission-yield.test.ts
```

[Mounted B result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-opening-4448d257f2d1-c,b.log) ·
[Source-bound receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-opening-4448d257f2d1-c,b.jsonl) ·
[Cached project typing](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-opening-4448d257f2d1-final-types.log)

#### Q30 exact quantity range acceptance

Revision `0851294abe714` adds explicit decimal quantity ranges,
canonical decimal bounds in filter identity, exact same-statement
proof and lossless quantity hit values. The Web forms preserve
typed precision. Exact integer Book bounds keep the ordinary
indexed rank path. Non-point evidence stays unknown under both
polarities.

The existing projection stores only round-trippable numeric
points. Both polarities of an explicit decimal range retain a
conservative set for the current native proof. Engine-only
catalogue publication refuses the range before reading candidates.
Public publication also needs a native proof tied to the selected
generation and raw frontier before sealing its member list.

Use a complete physical generation before narrowing the native
candidate set. A positive numeric query can use rounded inclusive
bounds, while its negative counterpart may exclude only the
strict rounded interior. Point values immediately below and above
1 can both round to 1. The complement of the inclusive candidate
would lose valid negative matches. Price generic candidate growth
before selecting a default.

The pure Kernel selection passed 67 tests with 375 assertions.
Eleven mocked publication cases passed with 45 assertions,
including refusal of both exact polarities before candidate I/O.
The mounted fixture compares the catalogue candidate set and
final Catalogue and Discovery response values with independent
scaled integer comparisons.
[Mounted oracle](../../../services/kernel/test/search/exact-quantity-native.test.ts) ·
[Owner range contract](../../filtered-lists.md) ·
[Qualification requirement](../../research/universal-scalability-follow-up.md)

```sh
cd services/kernel
bun test --dots test/search/filter.test.ts test/search/current-leaf.test.ts test/search/current-filter-plan.test.ts test/search/tagged-work-query.test.ts
env OPENSEARCH_URL=http://127.0.0.1:1 bun test --dots test/search/catalogue-publication.test.ts -t '^(?!.*selected public A renders)'
```


C `mxfro6qm-f8f39d12` at `330689be02077` completed official
client generation with 1,177 members and 43,437,027 bytes. The
isolated native oracle established candidate recall for the two
expected points before the first legacy Catalogue HTTP request
returned `index_not_ready`. It made four assertions and did not
reach final Catalogue or Discovery verification. `4e5e05ce2747b`
records the generated closure and makes the Web Collection member
validator admit the exact hit amounts it receives. Focused Web
checks passed three bound-draft cases and one exact display case
with 29 assertions total. A broader direct Web selection reproduced
pre-existing selector and layout failures on `c697f0cbbb69b`.
C `mxfs2xg4-5930b178` at `9cef6ffdaf229` completed fixture
convergence and matched the expected IDs for the first positive
range. Its first comparison of the displayed amounts failed. The
earlier test aborted after that assertion and lost the outcome of
the other representation. The released Character profile declares
no Discovery key facts, including height. `d6bd2e2bcac3a` uses the
released Movie duration, which both surfaces can display, and
settles each representation for all four positive and negative
range cases so one failure cannot prevent the remaining verdicts.
C `mxfscvwe-00a06e5f` refused the fractional Movie fixture at
creation because the released duration property admits whole
seconds. `5e07ac5bc4f7e` uses accepted integer points that alias as
binary doubles and retains a fractional search boundary. A local
preflight passed all four native subject inputs, admitted all four
filters and confirmed that the three adjacent values round to the
same double. The failed run provided no final wire verdict.

C `mxfsj9c1-f9c0fa11` at `5e07ac5bc4f7e` passed all four raw
candidate recall checks and all four final Discovery comparisons.
Both positive and negative Discovery responses matched the scaled
integer oracle, with every returned amount preserving its exact
text. The grouped command made 29 assertions and exited 1 because
all four legacy Catalogue requests stopped at prepared capture
with `index_not_ready`. The text-only controls returned 200. The
existing numeric-range controls also stopped at prepared capture
with `index_not_ready`. One exact case recorded `source_pending`.
This isolates the remaining Catalogue test boundary to native
preparation before quantity settlement. It leaves Catalogue wire
correctness, the pinned publication path and index narrowing
unqualified. The next Catalogue check must observe completion of
the native preparation job before comparing results. The existing
Discovery and raw-candidate receipts cover these unchanged inputs.

C `mxfsvgpc-d29e5bda` at `c198c27d4aae0` passed the combined
mounted case with 45 assertions and zero reruns. The fixture used
the real preparation job carried by each Catalogue refusal and
advanced it through the installed native repair operation while
both publishing workers continued. The candidate checks retained
every required identity for all four predicates. All eight
Catalogue and Discovery responses matched the independent oracle,
including the fractional boundary and the three distinct amounts
that round to the same double. The remote run used 331.46 seconds,
including 42.45 seconds of dependency preparation and a 247.25-second
test process. This qualifies the
exact request, conservative candidate recall, current comparison
and lossless HTTP response. It establishes correctness after
native preparation. Ordinary preparation latency, generic index
narrowing and engine-only Library publication retain their own
qualification requirements.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/detail-decimal/run.sh 330689be02077 test/search/exact-quantity-native.test.ts -- --test-name-pattern '^mounted exact quantities'
bun run --cwd services/kernel typecheck --emit-client --generate-only
bash .temp/neon-performance-audit/neon-direct-batch/decimal-native-diagnostic/run.sh 9cef6ffdaf229 test/search/exact-quantity-native.test.ts -- --test-name-pattern '^mounted exact quantities'
bash .temp/neon-performance-audit/neon-direct-batch/decimal-native-diagnostic/run.sh d6bd2e2bcac3a test/search/exact-quantity-native.test.ts -- --test-name-pattern '^mounted exact quantities'
bash .temp/neon-performance-audit/neon-direct-batch/decimal-native-diagnostic/run.sh 5e07ac5bc4f7e test/search/exact-quantity-native.test.ts -- --test-name-pattern '^mounted exact quantities'
bash .temp/neon-performance-audit/neon-direct-batch/decimal-native-diagnostic/run.sh c198c27d4aae0 test/search/exact-quantity-native.test.ts -- --test-name-pattern '^mounted exact quantities'
bun test --cwd apps/web --dots tests/condition-range-drafts.test.tsx
bun test --cwd apps/web --dots tests/type-presentation.test.ts -t '^supplied facts retain'
```

[Generated types and candidate log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/detail-decimal/native-330689be02077097ae8e703a486e397de91134a6.log) ·
[Source receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/detail-decimal/native-330689be02077097ae8e703a486e397de91134a6.jsonl) ·
[Web baseline diagnostics](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/detail-decimal/web-baseline-local.log) ·
[First final-wire diagnostic](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/decimal-native-diagnostic/mounted-native-9cef6ffdaf2298103b5ebe127a34a29c4c2cafdc.log) ·
[Discovery oracle and Catalogue controls](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/decimal-native-diagnostic/mounted-native-5e07ac5bc4f7e6e9a0ac8e366da8708ea33c7165.log) ·
[Combined mounted verdict](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/decimal-native-diagnostic/mounted-native-c198c27d4aae0aca1e26254fc1eaf6112a7a7826.log) ·
[Combined source receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/decimal-native-diagnostic/mounted-native-c198c27d4aae0aca1e26254fc1eaf6112a7a7826.jsonl)

#### Shared current Book foreign reference

`c698e975f18a9` shares one post-Summary native target observation
between foreign statement disclosure and coverless related
labels for the eligible authored Book. The authorized root
Summary stays independent. Redirects, imported Source support,
other request scopes and targets without a usable native
reference keep their current owner checks.

C `mxfrbuo9-6f66ce88` at `0851294abe714` passed the mounted
Detail case with 71 assertions and both imported Source cases
with 98 assertions. The ordinary case submitted one native
target packet, skipped the earlier standalone target identity
read, matched the response body and ETag against the causal
reader, and withheld both the statement and related label after
a target withdrawal at the packet cut.

The same grouped run passed four Search precision cases.
The decimal HTTP oracle stopped at the fixture's default 15
second convergence deadline before candidate or final comparison.
Client declaration generation exposed an existing Search
handler type mismatch between the direct Discovery response
and schema-shaped responses. These two failures are independent
of the mounted Detail receipts.
[Grouped native log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/detail-decimal/native-0851294abe7147df8f266d4ddabc31577326c4c8.log) ·
[Grouped source receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/detail-decimal/native-0851294abe7147df8f266d4ddabc31577326c4c8.jsonl)


A `mxfrqfoz-6f27cccf` compared `c697f0cbbb69b` with
`c698e975f18a9`. Both arms used the same restored writers and
24-Book seeds, exact reference, one listener, 32 Normal permits,
32 queue positions, 40 data connections and both publishers.
PostgreSQL fsync, full-page writes and synchronous commit stayed
on. The command passed with 169 assertions and zero file reruns.
The remote run used 1,214.17 seconds, including 460.55 seconds
of dependency preparation and a 713.81-second test process.
Each arm issued and settled all 20,000
scheduled originals with zero unissued or unfinished.

| Journey | Offered/s | Timely correct/s control → candidate | Failed | Late correct | Successful HTTP p95 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Exact Detail | 750 | 80.95 → 90.85 | 13,342 → 13,135 | 39 → 48 | 760.45 → 685.80 ms |
| Two-page Search with linked Detail | 150 | 8.85 → 10.30 | 2,795 → 2,775 | 28 → 19 | 2,469.40 → 2,572.00 ms |
| Durable Create | 100 | 1.15 → 1.30 | 1,973 → 1,971 | 4 → 3 | 1,846.20 → 1,577.60 ms |
| Total | 1,000 | 90.95 → 102.45 | 18,110 → 17,881 | 71 → 70 | — |

Each journey fell below 95 percent timely and correct, so
scheduled-arrival p95 and p99 are unavailable in both arms.
Failures included 18,073 → 17,835 HTTP 503 and 37 → 46 HTTP 409.
Both physical indexes published all 27 → 29 acknowledged Creates,
and the exact replay returned the original HTTP 201 in each arm.
Both publication queues recorded zero pending positions and no
oldest pending item before offer, at client drain and after
observation. In-window peak age remains unmeasured.

Through client drain the passive probe counted 1,863 → 0 separate
identity submissions and 3,820 → 2,217 combined target and label
submissions. Each submitted group in this fixture bound one key.
These application submission counts describe the bounded client
handoff. The mounted withdrawal case establishes the disclosure
behavior independently. Keep the shared target observation for
its covered requests. Aggregate timely goodput rose 12.64 percent
in one fixed-order pair. Search successful-response p95 rose by
102.60 ms while complete timely Search goodput rose 16.38 percent.
In the candidate, 2,639 of 3,000 Search first arrivals still met
a full Normal entry queue, and the exact first-page price was
245.90 occupied ms per page across the offer and drain. That work
alone would occupy 36.89 permits at 150 exact first pages per
second. The full release capacity and the general Detail
one-to-two-exchange proposal remain open.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/detail-reference-pair/paired-a/run-a.sh
```

[Matched A log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/detail-reference-pair/paired-a/pair-a.log) ·
[Source receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/detail-reference-pair/paired-a/pair-a.jsonl) ·
[Exact journey grades and target submissions](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/detail-reference-pair/paired-a/comparison.json)

#### Global sequence coalescing and retained absence

Source review at `5543e69c31398` identified a retained negative
witness that depends on a later advance of the nontransactional
Search sequence. A writer first changes an unrelated Subject,
advancing the sequence. Another transaction can then retain an
exact Concept closure before the writer adds a child edge. If
that later change reuses the first sequence value, the committed
edge leaves the retained generation binding unchanged and a
reader can keep reporting absence.

Keep the later invalidation on the installed readers. Moving the
sole advance to precommit would still leave a gap between the
advance and commit. A replacement needs a commit-visible owner
fence for every covered graph or credit dependency, or a current
native check for retained negative results. A single transactional
global row would add shared write serialization. The existing
per-home Book write coalescing retains its exact native deltas.
Exclude the proposed single advance of the current sequence.
A replacement should first scope the retained negative readers
to their Concept or Credit owner. At disclosure, they can prove
absence on their current native cut or compare a dependency
fence written by the owning transaction. Qualify the replacement
by binding a negative between the write and commit, then
confirm that the next reader observes the committed edge.
[Native concept observation](../../../services/kernel/src/semantic/search-relations.ts#L2074) ·
[Retained membership check](../../../services/kernel/src/search/concept-browse.ts#L298) ·
[Current credit qualifier test](../../../services/kernel/test/semantic/credit-search.test.ts#L1050)

### Hosted Catalogue growth and cross-parent moves

C run `mxfnd6z8-ed116d73` at `35a564016b688` used the
current Realm place when creating native serial sources.
Its serial growth case passed 5,324 assertions and retained
22 operation/scale observations. The first preparation page
used 1,452/1,464/1,480 SQL submissions at 511/1,000/10,000
placements. A later preparation page used 165/173/185 and
the public table of contents used 1,162/1,162/1,166.
The exact public body path used 189/197/200 submissions.
Those counters include the mounted owner and cursor work.

The 12,001-occurrence cross-parent move initially returned
HTTP 400 `invalid_request`. The native adapter captured the
ancestors above the new parent but omitted the parent itself.
`baa992ac501f7` includes that already selected row in the
planner's destination chain. The large fixture now seeds
the subtree-height maxima carried by the current ordered
store. The older fixture lacked those summaries and fell
into the native legacy lookup, reaching the handler deadline.

C run `mxfo50f1-f031933d` at `6f7a9b5e41404` passed
48 assertions. It verified the mounted move, path-work bounds,
exact old and new orders, replay, adjacent no-op, and rollback
when the catalogue head comparison lost. The bounded read-page
cases independently passed at `05136cf3843c2`.

The full-quality command at `05136cf3843c2` also reported
workspace compiler, lint and format failures. Examples include
missing Web-generated modules, old fixture imports from the
removed Board path and a Search route handler response-type
error. The focused Search lint and scheduler pass and the
mounted correctness receipts establish their own scope.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/hosted-snapshot/run.sh 05136cf3843c2 \
  test/content/hosted-serial-release-growth.test.ts test/content/hosted-version-draft-native.test.ts \
  test/content/hosted-version-read-pages.test.ts
bash .temp/neon-performance-audit/neon-direct-batch/r09-m12/run.sh 35a564016b688 \
  test/commerce/default-refresh.test.ts test/commerce/session-refresh-user-cases.test.ts \
  test/content/hosted-serial-release-growth.test.ts test/content/hosted-version-draft-native.test.ts -- \
  --test-name-pattern '^(the default worker dedupes|one finite verified outage|default effects serialize|physical worker death|DBOS result loss|ordinary same-Session|new paid refund|a growing serial|persists a 12,001-occurrence)'
bash .temp/neon-performance-audit/neon-direct-batch/r09-m12/run.sh 6f7a9b5e41404 \
  test/content/hosted-version-draft-native.test.ts
```

[Cross-parent move receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/r09-m12/mounted-native-6f7a9b5e41404e8bb86306699798b0de9eec3514.jsonl) ·
[Mounted growth](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/r09-m12/hosted-growth.json) ·
[Source-bound test log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/r09-m12/mounted-native-35a564016b688d935a01a89dd7808987479af580.log) ·
[Full-quality log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/hosted-snapshot/mounted-native-05136cf3843c266884b4889301dc192f01791a1e.log)

### Retained reverse membership authority

B run `mxfmr0pa-4fd40beb` at `9fda668d4e9cb` passed
native inverse reserve/read/release and source-cursor
bootstrap at 256, 1,024 and 4,096 unrelated anchors. Rows
and statement counts satisfied their constant-work bounds.
Block growth satisfied the logarithmic bounds. Advancing
the source cursor retained exact historical provenance.

Two failed mounted fixture controls are resolved in
`acc61e3a09096` and `381373d6d2a8f`. The first adds
isolated receipt authority. The second tests the owner-held
Realm transition against the original and a different
operation key, and uses the typed lazy error constructor.
Neither revision changes the installed inverse implementation.
The first-owner case passed on B at `acc61e3a09096`. It
proved that stale inverse entries cannot confer current
membership. The two remaining focused cases passed at
`3d06d53b072db` in B run `mxfni7hm-b9e45486`. They
proved concurrent admission at 999/1,000, exact replay,
and fail-closed incomplete and overflow evidence.
The same run's Commerce cases have separate outcomes.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/adverse-inverse/run.sh acc61e3a09096 \
  test/access/membership-inverse.test.ts -- \
  --test-name-pattern '^(first owner and member publication|distinct admissions serialize|malformed, automated)'
bash .temp/neon-performance-audit/neon-direct-batch/adverse-inverse/run.sh 3d06d53b072db \
  test/access/membership-inverse.test.ts test/commerce/default-refresh.test.ts \
  test/commerce/session-refresh-user-cases.test.ts -- \
  --test-name-pattern '^(distinct admissions serialize|malformed, automated|the default worker dedupes|one finite verified outage|default effects serialize|physical worker death|DBOS result loss|ordinary same-Session|new paid refund)'
```

[Native growth log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/adverse-inverse/mounted-fallback-9fda668d4e9cb75b9a5a1170acc3b9eb50fba4c7.log) ·
[First-owner check](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/adverse-inverse/mounted-native-acc61e3a09096e8388e648ffee57432e257e44d0.log) ·
[Native cap and refusal checks](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/adverse-inverse/mounted-native-3d06d53b072dbed7a7bbf21234a8413b2b26889c.log)

### Adverse Commerce provider reconciliation

The old refresh fixtures referenced a Subject-only offer,
which the mounted Commerce contract refuses. The current
fixture creates independent authored Post benefits, binds a
test receipt ring, and runs instrumented faults through the
production worker entry point. Receipt assertions encode the
actual buyer, command kind and workflow intent. Each new
order uses a distinct benefit and each repeated event or
workflow keeps its original identity.

B run `mxfni7hm-b9e45486` passed the signed intake, forgery,
deduplication and paid-order recovery case. The finite
signed outage page passed in `mxfnvy3e-8ab7ee7a`.
`mxfoa9ny-a9b24809` passed same-Session serialization and
cross-Session progress. Those grouped runs also recorded
unreached or failed cases in other fixture paths.

C run `mxfosmef-5bfb7a08` at `77f924232ae8f` passed the
default worker retry after provider failure, and three
instrumented cases covering a worker death after the provider
read, a lost acknowledgement after a native commit, and
refund/dispute revocation and restoration at equal clocks.
The file also exposed two stale assertions that expected the
newer paid observation to have no receipt. Its teardown
timed out after those failures.

`d3f0f4d58e488` keeps the metadata receipt and confirms that the
older observation loses native authority. C run
`mxfoy31h-0e937e1f` passed both cases with 64 assertions.
The newer observation persists its metadata and exact native
receipt. Balances and benefit remain correct, and the delayed
older result produces no receipt or effect. This qualifies the
selected mounted adverse outcomes. The older direct
`checkout-refresh-admission` fixture still stops at
Subject-only offer setup and was outside the focused reruns.
For the final fixture corrections, dependency preparation on
B took 391.41 seconds under host pressure. The comparable
source-bound C preparations took 44.29 and 45.68 seconds.
Pin the isolated follow-up to the healthy host and rerun the
affected cases. A remains the home for mixed capacity evidence.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/r09-m12/run-c.sh 77f924232ae8f \
  test/commerce/default-refresh.test.ts test/commerce/session-refresh-user-cases.test.ts -- \
  --test-name-pattern '^(default effects serialize|live obsolete|physical worker death|DBOS result loss|new paid refund)'
bash .temp/neon-performance-audit/neon-direct-batch/r09-m12/run-c.sh d3f0f4d58e488 \
  test/commerce/session-refresh-user-cases.test.ts -- --test-name-pattern '^live obsolete'
```

[Provider and commit-loss log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/r09-m12/mounted-native-77f924232ae8ffb874389eb1d368ceff7e5465ec.log) ·
[Reordered-evidence log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/r09-m12/mounted-native-d3f0f4d58e488c7d3b66bddf46df8354fd555db1.log)

### Paired Book Search and Create

The A comparison binds control `217137df7c9f7` and candidate
`bc1340dc8c9c8` to the prior exact frozen Book schedule and Detail probe.
Both arms include the previously verified related Detail read. The candidate
adds the proven cohort Search opening and FINAL work removal and one native
grant submission for Book birth. The common observation overlay, changed
serving files and reversible arm switch are fingerprinted before dispatch.
The harness qualifies each original from scheduled arrival and observes
durable replay, physical Subject and Discovery documents and each owner's
queue at the same boundaries in both arms.

`bc1340dc8c9c8` checks both new-resource capabilities in the committing
transaction. The Revision grant feeds the Subject initializer. Completion
requires the exact expected role set for each resource, including the native
standing ballot interval. Terms and the other Subject creation paths retain
their existing single-resource statement. A PostgreSQL rollback comparison
matched initializations, provenance, roles and virtual ballot keys. A
whole-Create limit of two submissions still needs an ordered native
operation spanning current Global authority, the busy-home receipt branch,
persisted outbox coordinates and the existing commit acknowledgement.

C `mxfuvp24-764a79d4` at `bc1340dc8c9c8` passed eight selected cases
with 517 assertions. These include initial ballot erasure and mutation,
the exact Book journey and dual publishing, and six mounted HTTP Create
cases. The separate birth submission assertion stopped after a successful
201 because it compared raw SQL with the commented wire text.
`b33af74d2eaf9` uses the actual Reylo wire text and fixes the associated
test type error. The C command exited 1 and also reported unrelated
repository-wide type errors. Reuse the passing file receipts and rerun
only the corrected birth case within the next mounted batch.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/book-search-create-pair/paired-a/run-a.sh bc1340dc8c9c8
bun scripts/remote-check.ts --allowed-hosts c --bind-source --estimate-ms 245000 --max-ms 900000 . -- \
  env BOOK_CREATE_PAIR=1 KERNEL_CHECK_CONCURRENCY=1 bun run --cwd services/kernel check \
  test/semantic/book-canonical-birth.test.ts test/access/initial-subject-ballot-role.test.ts \
  test/semantic/subjects-http.test.ts test/search/book-word-filter-http.test.ts -- \
  --test-name-pattern '^(authored Book birth|initial ballot authority survives|a Book create replays|a committed Book create replays|a queued creation checks|a fresh Book|a Book create and its replay|ordinary Book filter HTTP)'
```

[A inputs](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-search-create-pair/paired-a/paired-inputs.sha256) ·
[A execution log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-search-create-pair/paired-a/pair-a.log) ·
[C output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-search-create-pair/birth-c.log) ·
[C source receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-search-create-pair/birth-c.jsonl)

#### Matched A result and serving decision

A `mxfuv88z-ad61134e` passed 157 harness assertions with zero
reruns. It used one ordinary CLI listener, 32 Normal permits, a
32-entry queue and 40 database connections. Both 20-second arms
issued all 20,000 scheduled originals. PostgreSQL had fsync,
synchronous commit and full-page writes enabled. Both publishing
workers stayed active.

| Original | Offered/s | Timely correct/s | Failed | Late correct | Unissued |
| --- | ---: | ---: | ---: | ---: | ---: |
| Detail | 750 | 74.65 → 84.75 | 13,469 → 13,258 | 38 → 47 | 0 → 0 |
| Complete Search | 150 | 5.65 → 1.70 | 2,862 → 2,952 | 25 → 14 | 0 → 0 |
| Durable Create | 100 | 1.05 → 0.90 | 1,977 → 1,978 | 2 → 4 | 0 → 0 |
| Total | 1,000 | 81.35 → 87.35 | 18,308 → 18,188 | 65 → 65 | 0 → 0 |

Each route fell below the required 95% timely correct share, so
p95 and p99 from planned arrival are unavailable. Successful HTTP
p95 changed from 886.5 to 805.9 ms for Detail, 2,864.2 to 2,516.2 ms
for the Search journey, and 1,722.0 to 1,640.0 ms for Create.
Each owner had zero pending positions before the offer, at client
drain and after observation. Both oldest-pending ages were absent at
these samples. Each index physically contained all 23 control and
22 candidate acknowledged Creates, and both exact HTTP 201 replays
matched. Peak in-window queue age remains unmeasured.

First-page queue-cap refusals rose from 2,739 to 2,789. Exact first
pages fell from 211 to 148. The exact continuation share fell from
145 of 211 to 50 of 148, with restarts increasing from 43 to 72.
First-page permit occupancy through client drain divided by exact
first pages increased from 355.32 to 549.16 ms. The offer-window
median held interval fell from 1,004.86 to 777.44 ms while total
occupied time was close, at 74,419.16 and 74,198.53 ms. More turns
and shorter individual intervals produced fewer correct replies.
The candidate also recorded seven preparing responses before the
reference completed. These observations identify losses at both
entry and continuation. Individual attribution remains open across
the changed Search paths and the difference in publication readiness.

`81143155438a7` restores the six touched Search and Access source
files and the mounted Search assertions to the measured control.
The focused C cohort receipt still proves its SQL work reduction.
Withdraw the combined route candidate because complete Search lost
69.9% of timely goodput in A. Book birth keeps its independently
verified one-submission grant operation. Create goodput attribution
remains open because the paired candidate also changed Search. The
ordinary terminal Catalogue work and imported Detail were outside
the paired serving delta and have separate receipts. A mixed
capacity score for the final composition remains open.

[A source and command receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-search-create-pair/paired-a/pair-a.jsonl) ·
[Graded comparison](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-search-create-pair/paired-a/comparison.json) ·
[Raw stage and publisher records](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-search-create-pair/paired-a/artifacts/stages.jsonl)

### Catalogue opening and Subject key pages

`49973878a0c6b` reuses the strict opening alias observation within the
ordinary terminal Catalogue request. The one-use context verifies the
OpenSearch client, Subject prefix and live deadline. The service still
reads the fresh FINAL alias after hydration, checks the physical UUID
and completes the original Source receipt. The new foreground census
checks nine requests, including one profiled rank, and forces an
alias move after the rank response. C `mxfvabyo-1286eb19` reached
the fixture's 15-second readiness timeout before either assertion.
The automatic retry in isolation stopped at the same readiness check.
`4b2b79c09a4b9` waits for the worker's sealed Source publication and
verifies the exact live index and authored document before warming the
same size-one query. The focused rerun on C `mxfvlknz-020bc12e` at
`f7443b1f4c333` passed 14 assertions. It observed nine foreground
requests and returned HTTP 409 without subjects after the alias moved.
Reaching the two-to-three budget further requires a combined
native rank exchange with the estimator, evidence and postflight proof,
and compatible opening and closing physical metadata observations.

`8bc8a3d23fea4` shares the ordinary sort-format check and terminal
`search_text` mapping in one concrete index response. The mapping's
physical UUID must equal the terminal reader's opening stats. The
existing mapping check still validates the current sort, calendar,
credit and match-atom formats. A terminal fallback that did not make
this observation performs the independent sort-format check.

The isolated mounted check passed four tests and 2,319 expectations
on PostgreSQL 19 with durability enabled and native OpenSearch. The
ordinary one-hit census fell from nine to eight HTTP requests. The
test preserved one profiled rank, both Semantic Source observations,
the exact returned Subject and the refusal after the alias moved. A
different UUID on the same physical name refused before term vectors.
Current-text coverage and the retained continuation also passed. The
direct Kernel compiler command reported errors outside the eight
changed files. These receipts cover the Catalogue path. They give no
single-A filtered Book throughput measurement.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/catalogue-terminal-mapping/run.sh
```

[Isolated checks](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/catalogue-terminal-mapping/tests.log) ·
[Tested source](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/catalogue-terminal-mapping/source.txt) ·
[Compiler output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/catalogue-terminal-mapping/typecheck.log)

The proof has three stages around Semantic Source work and hydration. Opening checks
the strict Subject generation inventory and the native reader, then
the Semantic Source START precedes ranking. Ranking needs the exact
estimator, ranked evidence and reader postflight. After hydration,
FINAL requires a fresh strict inventory and UUID before the Semantic
Source FINAL. Even if both mapping and settings reads are free, the
mounted eight-call path still needs six exchanges with the installed
APIs. These are the opening and closing inventory reads, the reader
stats before and after the rank, the term-vector estimate and the
rank itself. The two inventory reads enclose hydration and catch the
mounted alias movement. The two stats reads enclose the ranked reader
and detect its refresh or ownership change. The estimate selects the
actual mandatory anchor before the rank. Per-request metadata caching
cannot give the two-to-three call budget proposed by Neon. A bounded
engine-side transport could group the existing
native actions into those three exchanges. That would save transport
waits while retaining the native work. A guarded reader could also
remove duplicate counting if its iterator and provenance bounds match
the existing admission rule. The installed Book guard uses its own
grant and result contract. Under the current mixed bottleneck, use
existing receipts for Catalogue until a candidate can test the entire
native cut. A one-call metadata saving gives no single-A capacity
credit.

`71cb9d4d01356` reads the opening active home and bounded raw Subject
key page in one native statement, including an explicit owner-only row
for an empty active home. The existing independent closing observation,
raw key bound, hidden rows and unresolved identity handling still apply.
A private PostgreSQL plan for the empty page observed one partition
index seek, one bounded Subject seek and zero lateral lookups. This
removes one initial submission per successful raw enumeration page.
The two-case native regression passed 64 expectations on a migrated
loopback PostgreSQL 19 instance, including hidden raw keys, exact
pagination, unresolved identity and owner movement.
Eliminating a duplicate cold pass still depends on persisting the
first complete physical cut, then proving only changed homes and the
physical complement under the same drained fence and Source ownership.

[Catalogue native census](../../../services/kernel/test/search/current-text-coverage-native.test.ts) ·
[C census and alias movement result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-search-create-pair/catalogue-c.log) ·
[C source receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-search-create-pair/catalogue-c.jsonl) ·
[Subject key page owner](../../../services/kernel/src/semantic/subject-source-key-pages.ts)

### Imported Book Detail Source closure

`79f735d584b3` reads each addressed Source home and up to 100 distinct
Content fence tuples in one native statement on the existing final
repeatable-read snapshot. The exact keyed result covers a tuple with
no fence. An unavailable or moved home returns the ordinary retryable
failure. The metadata commit, live holder authorization, subsequent
snapshot and lease ownership keep their existing order. Wider requests
and other profiles still use the installed owner and fence reads.

Local native PostgreSQL checks compared active absent and duplicate
tuples, exact withdrawal versus adjacent fields and another home, and
moved and missing owners. A separate writer committed a withdrawal
and a different home move while the metadata snapshot remained open.
A fresh snapshot on the same reader connection detected both. The
mounted fixture also asserts the submission count and forces each
change before final disclosure. The A comparison uses authored,
source-free Books and does not price this imported branch.

```sh
bun scripts/remote-check.ts --allowed-hosts c --bind-source --estimate-ms 350000 --max-ms 900000 . -- \
  env BOOK_CREATE_PAIR=1 KERNEL_CHECK_CONCURRENCY=2 bun run --cwd services/kernel check --tests-only \
  test/semantic/book-canonical-birth.test.ts test/search/current-text-coverage-native.test.ts \
  test/semantic/subject-source-key-pages.test.ts test/semantic/subject-detail-source-withdrawal.test.ts -- \
  --test-name-pattern '^(authored Book birth|mounted terminal Catalogue reuses|rebuild-only Source key pages|key pages expose|mounted anonymous Detail rechecks|mounted Detail loads)'
```

C `mxfvabyo-1286eb19` at `79f735d584b3` passed five cases
with 284 assertions across the corrected birth test, Subject key pages,
and Detail Source closure. The Detail cases verified one final owner
and fence submission and retained current refusal after withdrawal or
owner movement. The Catalogue readiness failure accounted for the
nonzero exit. Keep the passing source-bound receipts for these files.

[Content owner statement](../../../services/kernel/src/content/read-active-source-fence-keys.sql) ·
[Grouped C output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-search-create-pair/owner-packets-c.log) ·
[Grouped C source receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-search-create-pair/owner-packets-c.jsonl)

### Compiled Inbox and Settings edges

B built `a653af15a6161` through the production Worker prebuild and
passed the static entry inspection. The retained Inbox page marker
`data-inbox-rows` appeared in `inbox-DGm7cg9I.js`, outside the
transitive static imports of `index-79mGHsVD.js`. The earlier browser
receipt included a 109,461-byte Inbox chunk in the initial Home and
Library fetches. The new build's static closure contains 904 chunks
with 7,340,620 raw bytes or 2,711,984 bytes summed over individually
gzipped files. Actual transfer and hydration need browser observations
for the combined source. The graph inspection took 0.28 seconds after
the 82.68-second prebuild.

The generated client tree still references an inline Settings loader
with blocking stale reload. The loader now imports the native Settings
read after private session admission in `58e16f3e8eadb`. The already split component
imports its own page directly. The scoped client startup suite passed
all three cases, including checks for the blocking mode, the dynamic
action dependency and the separate view.

```sh
cd apps/web
bun test tests/client-startup-config.test.ts
```

[B compiled graph](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/first-screen-engagement/static-b-a653af15a6161e5153ef5eb8d76779cb624e73e2.log) ·
[Graph probe](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/first-screen-engagement/first-screen-static-graph.host.test.ts) ·
[Settings route](../../../apps/web/src/routes/settings.tsx)

#### Combined first-screen measurement

B at `9637af9446b2e` built the production Worker and passed the
existing browser case with 87 assertions in one execution. All
six cold visits returned 200, with zero page errors, failed
requests or failed script responses. The purchase, toast and
Recent chunks stayed out of initial loads. On Home, focusing Search
loaded Recent and preserved the input focus. Escape dismissed it
on the same URL. The browser script visited anonymous Home and
Book Library. Inbox and Settings stay covered by the separate
graph and route checks above.

| Page | Median JS bodies, previous → current | Median JS transfer | Median hydration | Median LCP |
| --- | ---: | ---: | ---: | ---: |
| Home | 2,057,523 → 1,962,488 B | 2,035,388 B | 11,533 ms | 1,480 ms |
| Book Library | 2,057,860 → 1,962,826 B | 2,036,026 B | 9,584 ms | 1,132 ms |

The retained timing entries contain approximately 95 kB less encoded
JavaScript on each route. Treat these byte totals as partial. The
browser harness used the default Resource Timing buffer and retained
243 or 244 JavaScript entries per visit. A loopback Chromium check
executed 300 distinct scripts and recorded only 250 timing entries
with an overflow event. Setting the buffer to 4,096 before navigation
recorded all 300. The functional assertions and identified resource
bytes still apply. The 327 kB client entry alone exceeds the 250 kB
target, and all visits exceeded the 250 ms hydration target. A new
comparison needs overflow-free resource timings and a byte census
cross-checked against completed script requests.

[Resource Timing control](/home/edge/projects/rezics/rezics-next/.temp/neon-first-screen-remaining/.temp/first-screen-attribution/resource-buffer-smoke.json)

The host command took 600.49 seconds, including 85.84 seconds for
the Worker build and 514.52 for the host suite. Its browser test
body took 74.39 seconds. Dependency preparation took 394.89 seconds,
of which more than 238 elapsed in documented pressure waits. The
native stack used a private SQL analysis clone before the six
visits. Reusing a qualified schema-specific analysis view can
remove setup time from the next comparison.

```sh
bash .temp/neon-performance-audit/first-screen-engagement/run.sh 9637af9446b2e
```

[B source, startup and six browser samples](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/first-screen-engagement/browser-b-9637af9446b2ef3916f2267ed8b2c2fc75fc841a.log)

#### Attribute the common document and validation bundles

A `mxgi2won-113a2fff` built a frozen diagnostic overlay at
`d45ae6dc7902b`. The probe exported ownership and static edges for
1,998 client chunks and passed three artifact assertions. It ran no
browser, database-backed Web fixture or capacity load. Six retained
B chunks matched both filename and decoded byte count on each route.
The entry has 241 direct static imports. Its full static closure
contains 865 chunks and 4,781,306 raw bytes. The reconciled browser
measurement will establish how many of those bytes transfer before
hydration.

The shared production client reaches the 195,553-byte ProseMirror
chunk through the Subject Page Summary and document snapshot modules.
It also reaches the 111,823-byte Tiptap chunk through a document route
and its renderer. Both appeared in the retained Home and Book Library
samples. Removing one import still leaves the other route into the
document graph. The 104,417-byte Elysia chunk has a separate static
path through the media Kernel client. Preserve real document rendering
and validation at their feature boundaries while cutting initial asset
reachability. The next browser pair should run only after a material
compiled reduction on both routes.

C `mxghstcc-46ff83fc` reached the production build but lacked generated
Paraglide inputs in the direct remote command. The prepared A invocation
generated messages and routes before building. A spent 401.097 seconds
in pressure waits and 4.132 seconds restoring its dependency artifact.
The production build took 92.14 seconds and the physical run peaked
at 8,036 MiB. Keep the production prebuild separate from the running
browser stack inside the same allocation to bound peak memory.

```sh
bun scripts/check-run.ts --hosts "$hosts_file" --workspace "$candidate" --cwd . \
  --source-revision "$revision" --env-file "$env_file" \
  --returns .temp/first-screen-attribution.json.gz -- \
  bun apps/web/scripts/check.ts --host tests/native/first-screen-attribution.host.test.ts
```

[A prepared result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/first-screen-ownership/a-prepared.log) ·
[C direct build result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/first-screen-ownership/c-native.log) ·
[Exact correlated chunk ownership](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/first-screen-ownership/attributed-chunks.txt) ·
[Ownership graph](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/first-screen-ownership/first-screen-attribution.json.gz)

#### Defer the Thread writing editor

`f5bb228fac1c7` loads the preferred rich editor when the Thread composer
or inline editor opens. The composer retains its editable plain-text
field and focus transfer during startup. Inline editing displays a
loading state. Independent document display and validation still
reference ProseMirror and Tiptap.

B `mxgit5f3-1a4eba6b` used the production build and passed all six
Home and Book Library visits. The compiled entry's static closure
fell from 865 chunks and 4,781,306 raw bytes to 860 chunks and
4,292,596 raw bytes, a reduction of 488,710 bytes. The preferred editor
was present in the build and absent from that closure. Chromium had
no timing-buffer overflow or successful same-origin script missing
from the timing ledger. Home Search retained focus and dismissed the
Recent panel with Escape on the same URL.

| Route | Script entries per visit | Encoded JS before hydration | Total encoded JS | Median hydration | Median LCP |
| --- | ---: | ---: | ---: | ---: | ---: |
| Home | 968 | 8,519,612 B | 8,519,799 B | 11,581 ms | 1,432 ms |
| Book Library | 877 | 6,113,150 B | 6,113,337 B | 9,210 ms | 1,072 ms |

These are complete candidate timings under the same throttled preview
conditions used by the earlier runs. The earlier partial resource
timings cannot quantify the browser's change in transferred bytes.
Both first-screen budgets remain open.

The combined command exited 1. Its two document-authoring cases
stopped before testing the editor or revision history when the
fixture requested the retired `board:create` scope. The passing
first-screen case and both returned artifacts retain their results.
`f8ebf2fb85231` switches the authoring fixture to the current public
Realm publication policy and Thread contract. The targeted follow-up
selects the browser editing journey and reuses the B asset result.
C `mxh9ozeo-258c69c0` built the pinned Worker and brought up the native
stack. The private browser stopped before authoring because its full
Chromium 1255 executable was absent. A preflight confirmed the
executable on A and B. B `mxha8omm-19571c86` passed the selected
authoring journey at `64eaf9b0e6b97`. The local log stream ended during
SQL analysis. Reconciliation recovered native exit 0, verified the
prepared source and settled cleanup on the same physical run.
The command took 225.500 seconds, including the logged 91.090-second
Worker build. The resource receipt measured 254.152 seconds of
host-side preparation. The separate growth case remains open.

```sh
bun scripts/check-run.ts --hosts "$hosts_file" --workspace "$candidate" --cwd . \
  --source-revision "$revision" --env-file "$env_file" \
  --returns .temp/first-screen-attribution.json.gz \
  --returns .temp/first-screen-browser-resources.json.gz -- \
  bun apps/web/scripts/check.ts --host tests/native/first-screen-asset-budget.host.test.ts \
  tests/native/native-document-authoring.host.test.ts
```

[B combined output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/first-screen-composer-batch/b-prepared.log) ·
[Complete browser timings](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/first-screen-composer-batch/first-screen-browser-resources.json.gz) ·
[Compiled asset ownership](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/first-screen-composer-batch/first-screen-attribution.json.gz) ·
[B authoring terminal receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/document-authoring-current-realm/b-terminal-summary.json) ·
[B authoring timing](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/document-authoring-current-realm/b-physical-timing.json)

#### Split four eager route dependencies

`685f856a1a87c` moves the Thread reading view and Collection form outside
their route definition modules so the router can split their component
imports. The Hosted Book route validates search directly from its address
module. The Zone preview reads its title through its dev-only loader and
keeps preview content on the visited route.

Paired local Node 26.8.2 and Vite 8.4.0 production builds passed for control
`404c54fd0b215` and candidate `685f856a1a87c`. The entry's on-disk
JavaScript closure fell from 860 chunks and 6,090,784 bytes to 696 chunks
and 4,623,706 bytes, a reduction of 1,467,078 bytes (24.09%). The previous
B numbers were captured in the bundler's ownership output. These totals
are from the emitted client manifest and files in a matched local pair.
The Thread page view and Collection editor are outside the candidate's
static entry closure.

The six local test files returned 80 passes and 26 failures. All 26
failures came from three files. The same three files on the control produced
the identical failed test names and 17 passes. The failures therefore
remain separate from this source increment.

B `mxiwg7hs-4fdff680` used product revision `685f856a1a87c` and
diagnostic overlay `8f1ec2e4b9ac8`. The production Worker build took
89.255 seconds and the six Home and Book Library visits passed. The
browser reported no timing buffer overflow or untimed same-origin
script. Home Search retained focus and dismissed the Recent panel
with Escape. These values use the same complete timing capture and
throttled conditions as the previous B result.

| Route | Scripts | JS before hydration | Median hydration | Median LCP |
| --- | ---: | ---: | ---: | ---: |
| Home | 968 → 902 | 8,519,612 → 7,763,322 B | 11,581 → 10,778 ms | 1,432 → 1,432 ms |
| Book Library | 877 → 730 | 6,113,150 → 4,690,861 B | 9,210 → 7,657 ms | 1,072 → 1,052 ms |

Both pages still exceed the 250,000-byte and 250-ms first-screen
budgets. With the same bundler ownership probe as the earlier B run,
the static entry closure fell from 4,292,596 to 2,820,615 raw bytes.

The combined command exited 0 with three tests and 99 assertions.
Native authoring passed the document, revision and current access
journey on the same product source. The Bun name filter was placed
after the argument separator, so the command also ran the revision
history growth test. History made one request at each of 1, 8 and 64
unrelated threads. Future focused invocations pass the Bun filter
before the separator. The native command took 483.037 seconds.
Prepared inputs, return of both measurements and remote cleanup
verified against the same physical run.

```sh
bun test --isolate tests/thread-page-lifetime.test.tsx tests/thread-reading.test.ts \
  tests/thread-post-copy-location.test.tsx tests/post-command-lifetime.test.tsx \
  tests/collection-create-current-viewer.test.tsx tests/hosted-book-reader.test.tsx
NODE_ENV=production REZICS_TEST_RUNTIME=1 NATIVE_WEB_BUNDLED_CLIENT=1 \
  NATIVE_WEB_PREVIEW_ROOT="$output" REZICS_RELEASE_WEB_OUTPUT="$output" \
  node node_modules/vite/bin/vite.js build --config vite.config.ts --manifest
```

[Candidate build](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/route-boundaries-browser/local-candidate-build.log) ·
[Control build](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/route-boundaries-browser/local-control-build.log) ·
[Candidate checks](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/route-boundaries-browser/local-focused.log) ·
[Control checks](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/route-boundaries-browser/local-control-focused.log) ·
[B browser command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/route-boundaries-browser/run-b.sh) ·
[B output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/route-boundaries-browser/native-b.log) ·
[B terminal receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/route-boundaries-browser/b-terminal-summary.json) ·
[B browser samples](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/route-boundaries-browser/first-screen-browser-resources.json.gz) ·
[B bundle graph](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/route-boundaries-browser/first-screen-attribution.json.gz)

### Restored stock Book route and continuation evidence

C `mxfw34qi-fc25ebab` at `b0cb289c9001e` passed the mounted
ordinary Book lifecycle with 423 assertions. It exercised the restored
stock opening alongside the current birth and Detail changes.
The regression includes exact pages and linked Detail, withdrawal,
dual publishing and replay, and a stale continuation after Discovery
replacement. The same run's separate Catalogue test served the exact
result, then failed its SQL census because the probe had attached to
the publisher's pool. `da7ef6f8319bf` scopes the observer to the
serving pool. The immediate follow-up exited before execution when a
documentation edit changed the source tree during upload. A detached
source at `fb49ff23e3187` now binds that census with the pending
Fact-index application checks. The passing stock Book case is reused.

The saved matched A client ledger shows that the second request
started within 1 ms of receiving page one in both arms. The 43 and
72 second-page 409s took median 440 and 468.5 ms. Queue overload on
that step took median 12 and 16 ms. The existing server output omits
409 observations, so the native reason remains unclassified for
every recorded restart. The ready test-only overlay carries the
original error through HTTP mapping, emits a request UUID and fixed
origin enum, and joins these to the client ledger. Local tests proved
the emit/join contract and confirmed that all 115 saved restarts lack
a matching server observation. This evidence favors observing the
actual retained rank, refill and final-disclosure branch over another
round of changes to the opening Access reads.

[Restored Book and initial Catalogue census](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/catalogue-release-and-restored-stock/native-c.log) ·
[Continuation origin and reducer](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-continuation-origin/README.md) ·
[Regraded A timings](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-continuation-origin/saved-a-attribution.json)

### Reuse the Catalogue release body at terminal opening

`61caddfdc7fdf` and `b0cb289c9001e` pass the ordinary request's
observed release body into the existing single-use Catalogue opening.
The consumer verifies the pool, Search transport, prefix, deadline,
and the Definitions owner's verified digest on that exact object.
Terminal Source START still proves the active digest and its own
physical publication. The serving request checks the original
release head at its established closing boundary, followed by the
terminal physical UUID and Source FINAL. The mounted census measures
the removed Definitions pointer lookup alongside those two Source
observations.

```sh
bun scripts/remote-check.ts --allowed-hosts c --bind-source --estimate-ms 300000 --max-ms 900000 . -- \
  env BOOK_CREATE_PAIR=1 KERNEL_CHECK_CONCURRENCY=1 bun run --cwd services/kernel check --tests-only \
  test/search/current-text-coverage-native.test.ts test/semantic/subject-page-local-publication.test.ts -- \
  --test-name-pattern '^(mounted terminal Catalogue reuses the opening alias and release|local public component changes|native publication transition and current proof cost|publication original language)'
```

[C source upload refusal](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/catalogue-release-and-restored-stock/catalogue-serving-c.log) ·
[C combined census and Fact checks](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/catalogue-release-and-restored-stock/catalogue-fact-c.log) ·
[C combined source receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/catalogue-release-and-restored-stock/catalogue-fact-c.jsonl)

The combined run at `fb49ff23e3187` reached the exact Catalogue
reply. Counting all standalone Definition reads returned four
because other phases also read the active pointer. `3bc9d061037ec`
observes the precise terminal opening between the request's mapping
read and terminal reader stats. It still checks earlier and later
release observations, both native Source observations, the exact
engine request census and alias movement.
C `mxfwuzj6-bb3fa330` at that revision passed all 18 assertions.
The terminal opening had no independent release-pointer read, while
the earlier and later release reads and both native Source
observations were present. The ordinary one-hit request still made
nine OpenSearch requests and returned 409 without subjects when the
alias moved after rank. The retry reused the cached SQL analysis.
[C terminal opening check](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/catalogue-release-and-restored-stock/catalogue-boundary-c.log) ·
[C exact-source receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/catalogue-release-and-restored-stock/catalogue-boundary-c.jsonl)

### Remove the broader descriptive Fact index

`fb49ff23e3187` drops `semantic.fact_publication_descriptive`.
The current Subject publication selects terms through the native
term head and reads descriptive statements with the exact
`kind='statement' AND NOT relation` predicate covered by
`search_fact_descriptive`. The ordered relation cursor keeps
its own partial index.

Matched PostgreSQL 19 clones used 37,449 Facts, including 27,509
relations, 7,060 descriptive statements and 2,880 labels.
The two clones produced byte-for-byte equal results and the same
eight access paths for descriptive and relation publication, full
statement rebuild, current terms, history, erasure, Source origin
and retention. Both selective publication arms reported zero heap
fetches in both clones. Fact index bytes fell from 25,829,376 to
25,231,360. On 2,000 equivalent label writes with fsync, synchronous
commit and full-page writes enabled, WAL records fell from 18,260
to 16,234 and WAL bytes fell from 4,247,211 to 3,934,732.

The 16 remaining B-trees serve the append primary key, selective term
and statement cursors, label asserts, current slot and latest identity,
assertion-only provenance, normalized ISBN, scope and predecessor
lookups, routed erasure uniqueness, logical-home erasure, retention
and recorded transaction attribution. In particular, latest identity
needs retractions while compact provenance bounds assertion rows.
The proposed six-to-eight total still needs a physical layout that
preserves those bounds.

A single erasure-key-first index could reproduce the exact rows of
the two Fact erasure lookups after rewriting the home predicate as a
route range. The earlier change in `0ec3562d80582` deliberately moved
the unique keys of seven stores to route-first. The matched
3,600-Book comparison reduced cross-home SSI edges from 42,112 to
11,512 and raised HTTP 201 throughput from 75.6 to 96.2/s across
that batch of stores. Exact read-plan parity alone is insufficient
to restore a globally clustered leading erasure key. Any replacement
needs the write contention proof at the same home distribution.
[Prior paired route-first result](/home/edge/projects/rezics/rezics-next/.temp/goal/first-public-root-qualification/book-routed-erasure-242611a3f0e/integration.json:7)

C `mxfwduhn-d35e6a5b` applied the new schema and passed two
mounted local-publication behavior cases. The separate no-index
three-scale check reported row medians 2,110, 2,338 and 2,654,
with its largest growing statement attributed to a sequential
scan of `editorial.write_basis` during COMMIT. That growth
requirement remains open on the integrated candidate. A retained
pre-removal run has the same 208-row increase per scale in that
COMMIT attribution. Its nested native plan identifies deferred
erasure provenance and native-basis validation as the observed
Editorial readers. The integrated run has no immediate-parent
comparison.
[Pre-removal growth result](/home/edge/projects/rezics/rezics-next/.temp/latency-goal/subject-repair-slot-read/qualified/baseline-subject-page-local-publication.log:30) ·
[Deferred trigger plans](/home/edge/projects/rezics/rezics-next/.temp/latency-goal/publication-deferred-cost/installed-subject-page-local-publication.log:33)

[Paired native plans and WAL](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/fact-index-cut/probe.log) ·
[Exact result parity](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/fact-index-cut/parity.log) ·
[Probe command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/fact-index-cut/run.sh)

#### Consolidate the Fact erasure keys by home

`081d5925106e0` replaces the two Fact erasure indexes with one
unique B-tree on `(route / 16, erasure_key, route)`. Duplicate
`(route, erasure_key)` still denotes the same unique key. Native
Source capture and minimization already bind logical home and
raw route range. The Source `xmin` read now uses the same exact
predicate as minimization. Its raw route range remains available
for physical pruning.

On matched PostgreSQL 19 clones, the erasure-index pair occupied
12,525,568 bytes and the candidate occupied 5,341,184 bytes.
Ten reader outputs matched exactly. The native Source capture,
minimizer and four-key retention seeks remained bounded. On a
hot route with 32,768 additional Facts, the bare routed point
examined 427 buffers on a hit after index consolidation. This
counterexample required the explicit home operand on routed
erasure seeks. On the real Source-version predicate, the original
query used 440/424 buffers for a hit and miss. The candidate with
both the home operand and the original route range used 4/3.
It returned the same `xmin`, including after an update, and
refused the wrong home.

Eight native serializable sessions issued 960 transactions on
each layout across 128 homes. The verified control committed
951 and wrote 2,011,264 WAL bytes. The candidate committed 960
and wrote 1,960,440 bytes. The earlier sample committed all 960
in both arms. The checks bound the index-side conflict risk and
give no full application throughput result.

The tracked migration reproduced all 20 schema files exactly
on local PostgreSQL 19 with native durability. Three mounted
Subject Source cases passed with 46 assertions, including complete
Book creation and replay, repeated role capture and interleaved
independent-home commits. The mounted hidden-label cleanup also
passed and announced its native canonical generation. The first
local wrapper had omitted a worker PID from its wait and stopped
the fixture early. The corrected run repeated only the interrupted
cleanup cases. The broader crash/restart cleanup encountered a
same-command Source custody refusal. The same native constraint
refused at the parent `e08f19d645fee` in a fresh database with
the original indexes. The parent trace identifies the Context
directory page worker. Its home acknowledgement can register a
retained Source disposition from a command without the native
write basis that the receipt constraint requires. The owner needs
to preserve that custody when carrying the minimization forward.
Full cleanup acceptance remains open.
Fifteen Fact B-trees remain. The broader six-to-eight index
proposal still needs equivalent plans and write behavior for the
remaining readers.

[Plans, exact results, WAL and native concurrency](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/fact-home-index/README.md) ·
[Tracked migration and durability](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/fact-erasure-native/migrate.log) ·
[Mounted Source role result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/fact-erasure-native/source-roles.log) ·
[Mounted cleanup candidate](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/fact-erasure-native/local-cleanup.log) ·
[Parent cleanup comparison](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/fact-erasure-native/stock/local-cleanup.log) ·
[Exact mounted command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/fact-erasure-native/run.sh)

#### Share the assertion and latest-statement index

`f9043ceca58c0` replaces the separate assertion index and original
statement identity index with the same identity key including
`operation`. Keep the known-slot seek independently indexed.
The new identity seek can read either decision for one statement.
The bulk historical existence reader still reads the assertion
predicate from the index after vacuum.

Three PostgreSQL 19 clones used the same 49,701 synthetic Facts,
including a 4,096-slot Subject and full slot logs. The mounted SQL
files for bulk existence, candidate provenance, moderation and
current relations returned byte-identical results for a single
assert, a latest retract, an active full history and a miss.
Generic plans with the covering index used the same total shared
buffers in all 16 comparisons. The assertion readers passed at
most two additional entries at the tested full retracted identity.
The bulk existence query reported zero heap fetches in all four
cases. A plain drop lost that index-only path.

The covering arm reduced installed Fact index bytes from
28,385,280 to 26,222,592. The same 2,000 statement writes after a
checkpoint emitted 18,285 WAL records and 3,351,651 bytes, down
from 20,307 records and 3,632,706 bytes. The probe had fsync,
synchronous commit and full-page writes enabled.

C `mxj27ihb-00feec47` stopped before setup because the migration
filename used local time. `1713b9b429223` corrects the filename to
UTC without changing the DDL. The repository migration filename
check passed. Applying the migration in isolated PostgreSQL
produced the index definition in the schema snapshot. The down
migration restored the original index set, and reapplying it
reported identical definitions.

B `mxj2gnbv-c4876aa1` installed the corrected schema and
failed three test files. Its moderation file stopped at fixture
setup because the receipt key configuration was absent. The
isolated follow-up compiled SQL against the migrated template
and ran the same mounted cases on two physical index layouts.
The configured statement moderation case passed on both. The
compacted author candidate was missing from the list on both,
and the first scope-leaf case required a live Auth clock on both.
These two test failures reproduce with the original indexes.
The remaining failed scope-leaf cases from the B suite have no
separate matched control in this qualification.
[Isolated plans and WAL](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/fact-statement-identity/trial.log) ·
[Exact result comparisons](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/fact-statement-identity/parity.log) ·
[Probe command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/fact-statement-identity/run.sh) ·
[Migration parity](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/fact-statement-identity/migration.log) ·
[C preflight failure](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/fact-statement-identity/native-c.log) ·
[B selected kernel checks](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/fact-statement-identity/native-local.log) ·
[Mounted index comparison](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/fact-statement-identity/mounted-comparison.tsv) ·
[Mounted comparison command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/fact-statement-identity/mounted-compare.sh)

#### Keep the independent latest-statement and exact-slot keys

The installed schema has 15 Fact B-trees, including its primary key.
The Neon source at `40d15c0ea0adf` had 19. The exact-duplicate removal
and the two independently qualified reductions account for all four.
There is no remaining literal duplicate among these definitions.

A disposable PostgreSQL 19 comparison tried one covering B-tree on
`(route, subject_id, statement_id, log_seq DESC, slot_id)` in place
of the two latest-statement keys. Its reads returned the same rows
for the supplied slot, a miss in an occupied slot, and a lookup
without a slot. With 4,096 additional slots and the selected slot
filled by 31 other statements, the control sought all four known
keys and examined one row on a hit and zero on a miss. The candidate
used the slot primary key and removed 31 other statements by filter
in both cases. Buffer accesses went from 4 to 5 on the hit and from
3 to 5 on the miss. The slot-free lookup went from 3 to 4, with one
index search in each arm.

Keep the two native keys. This column order fails to preserve the
direct statement seek at the established known-slot bound. A
replacement needs bounded exact misses in occupied slots and the
latest result for a caller that does not know the slot. Application
throughput, write amplification and the remaining six-to-eight index
target require their own matched workloads.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/fact-statement-index-order/run.sh
```

[Current relation read contract](../../../services/kernel/src/semantic/current-relations-cost.md) ·
[Paired native plans](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/fact-statement-index-order/plans.jsonl) ·
[Plan comparison](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/fact-statement-index-order/summary.json)

#### Keep the single cold statement-fold seek

The documented remaining Fact count is 15. One candidate replaced
`search_fact_rebuild` with a pair of bounded current-index seeks over
descriptive and relation Facts. A validated `relation => kind='statement'`
constraint underpinned the relation arm. Existing create, edit, expansion,
and retention writers preserve that invariant. The isolated PostgreSQL 19
guard refused a relation label.

The full-row variant returned the same results for all 11 cursors over
45,649 Facts, including a 4,096-term gap, retraction, expansion, terminal
state, and a term-only subject. The generic plan used two candidate seeks.
It increased hit buffers from four to seven and miss buffers from three
to five. A key-only variant followed the two seeks with a primary-key
lookup, raising hit buffers to ten or eleven. Its synthetic
2,800-statement batch reduced WAL bytes by about 6.7%, with sequential
erasure keys offset by one between arms. That corpus does not represent
ordinary labelled Create, which writes no statement, or ready Catalogue,
which makes no cold fold call.

Keep the existing one-seek cold fold. The bounded split is a measurable
write-versus-rebuild tradeoff. Its additional cold probes cost more on
every tested seek and no mounted benefit offsets them. A replacement
would need a matched statement-heavy write workload and an equivalent
or cheaper cold fold at growth.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/fact-raw-rebuild-split/run.sh d45ae6dc7902b full-row
```

[Matched plans and guard](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/fact-raw-rebuild-split/full-row.log) ·
[Exact cursor outcomes](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/fact-raw-rebuild-split/full-row-parity.csv) ·
[Key-only comparison and WAL](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/fact-raw-rebuild-split/probe.log)

#### Retain Context custody through directory repair

`9e353cb9379fd` gives the nonempty home acknowledgement and the
refresh marker the directory's existing platform write basis. A
minimization can commit between the source capture and its
acknowledgement, so the acknowledgement checks the live disposition
in its own home transaction. It uses one guarded pending-flag
update in place of two mutually exclusive writes. An unchanged flag
retains its existing native row version. An actual change to a
retained row rebinds the disposition, Source commit, basis and
outbox event in the same transaction. An empty acknowledgement
keeps its existing basis-free command.

The focused PostgreSQL 19 fixture at `e3d6df1aa6910` passed 33
assertions. A real receiving minimizer marked the old copies
pending. Directory repair restored the live creator's label,
omitted the erased owner's roles and proved that the current row
version and all four custody records agreed. The original assertion
had counted repeated roles for the same surviving creator as
different accounts. The correction leaves the native role records
intact.

The broader run at `9e353cb9379fd` reached three crash boundaries
in the actual default worker, before the candidate write and at the
minimized and resolved inbox transitions. It did not reproduce the
original Context custody refusal. The fourth boundary timed out
after 120 seconds at 1,119 of 4,096 homes, with no pending locator
in the observed home. The full fixture recorded 42 assertions and
took 238.21 seconds. Its final cleanup and custody assertions are
still open. At the observed progress rate, reaching the last home
alone would take about 7.3 minutes in this fixture. Another
identical run cannot reach it within the installed wait. Each
empty home still establishes its native seal and retained
end-of-source witness before the Account cursor advances. A
cheaper traversal must retain those witnesses and prove its
contiguous checkpoint across a lost result and a late locator.

`c36bf4d9c7720` enlarged only the final crash-boundary wait to price
that full traversal. The isolated worker reached all four boundaries
and later reports showed the committed Account cursor at 4096, 4,096
complete native homes and a live pending workflow. The fixture then
timed out waiting for the DBOS workflow to finish with `SUCCESS`.
The owner contract keeps that workflow live while receiving custody
is pending. Its current result type only admits a pending observation.
`20f78c10645b1` therefore waits for a successful recorded custody
invocation with a pending result, then checks that the same work ID
remains pending and that native local reads are idle. The payload,
late-locator, surviving-owner and no-ACK assertions still run after
that observation.

The revised fixture hit all four boundaries and passed its native
owner, relay and payload checks until the retained Context field
comparison. The only difference was the technical `directory_pending`
flag advancing from true to false. `9156a2938d80d` compares the
retained Context fields apart from that flag. On the same stopped
fixture database, the saved before-state matched all retained fields
and the flag had been acknowledged. The native participant was still
pending with no completion timestamp. Calling the real local step
returned an idle result and the same Account cursor. The last
durable custody step had reason `source-progress`. These checks reuse
the original native crash and payload observations. The entire edited
test file has no new single-invocation pass.

C `mxg7cujm-9cc45656` at `2a8558797c988` passed the selected
end-to-end cleanup and restart case with 69 assertions and zero reruns.
The test process took 172.24 seconds. The run reached all of its
four interruption boundaries and the terminal custody and idle checks.
The other five cases in the file were outside this selection.
[Pinned cleanup result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/merged-search-facets/c-custody.log)

[Focused custody result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/context-directory-custody/focused/custody.log) ·
[Worker recovery and timeout](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/context-directory-custody/cleanup.log) ·
[Last-home recovery with the former workflow expectation](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/context-directory-custody/final-owner-sweep/cleanup.log) ·
[Pending owner and retained rows](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/context-directory-custody/pending-owner-step/cleanup.log) ·
[Same-database terminal verification](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/context-directory-custody/pending-owner-step/terminal-replay.log) ·
[Pending custody contract](../../../services/kernel/src/semantic/account-erasure-contract.md#pending-custody-and-launch-coverage) ·
[Migration, durability and exact commands](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/context-directory-custody/run.sh)

### Index Identity Epoch pending state

`8413080026903` indexes the generated `pending` boolean in the
ordinary and membership dirty queues. It derives from the existing
revision pair, which still governs replay, Source images and exact
ACK. Enqueue and clearance still change partial-index membership.
Repeated updates inside either state can use HOT when the page
has room. Bounded bootstrap range scans and the native empty ACK
use the same predicate as the index. Source and write custody
remain on the owning native transaction.

An isolated PostgreSQL 19 probe used 65,536 rows, checkpointed
before each arm, and executed the same 18,432 updates with fsync,
synchronous commit and full-page writes enabled. Both arms ended
with identical revisions and exact pending keys and used their
partial index for the bounded ordered query. The candidate used
9,759 HOT updates versus zero, and 3,179,568 WAL bytes versus
5,333,504. The candidate heap measured 5,349,376 bytes against
5,103,616. The fixed-order probe measures the ordinary queue's
key and revision layout in isolation.

The native qualification applied the migration, compared all 20
schema dumps, and compiled the five changed SQL inputs. Three
existing tests passed 370 expectations on retained bootstrap,
newer revision preservation after ACK, and rollback. The broader
RLS test initially failed before capture on missing fixture grants.
With the committed fixture permissions, both empty-home tests
passed. The same invocation also included a legacy source-loss
case whose probe still targets the retired mapping insert and
missed the interruption. The separate terminal-closure test
uses the live ACK boundary and passed.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/epoch-dirty-hot/run.sh
bash .temp/neon-performance-audit/neon-direct-batch/epoch-dirty-hot/qualify.sh
bash .temp/neon-performance-audit/neon-direct-batch/epoch-dirty-hot/qualify-home.sh
```

[Paired SQL and WAL](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/epoch-dirty-hot/probe.log) ·
[Exact replay and rollback](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/epoch-dirty-hot/closure.log) ·
[Original RLS results](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/epoch-dirty-hot/home.log) ·
[Focused RLS results](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/epoch-dirty-hot/home-retry.log)

`aaf3baf89ebb3` removes the unused `identity_public_dirty_revision`
index. The current capture and repair write the original's exact
revision through the `(partition_no, original)` primary key, and
the only current read of the table uses the same key. The row and
the Home revision still advance in the native command. The Core
relay and Identity birth readers still use their independent
transaction-ID suffix and active-transaction point seeks.

Native clones of the actual dirty table completed 15,360 identical
updates with durability enabled. Revisions matched exactly and
both plans used their primary index for the original point. Without
the redundant index the clone used 14,182 HOT updates versus zero,
and 1,614,512 WAL bytes versus 5,319,184. The four Source-set tests
passed 78 expectations, including exact birth revisions, immutable
Source membership and rollback. The first setup attempt rejected
an empty migration file before applying the schema. The corrected
migration generated the exact one-index schema delta.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/epoch-dirty-hot/qualify-public-dirty.sh
```

[Exact plans and write results](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/epoch-dirty-hot/public-dirty-probe.log) ·
[Source-set regression](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/epoch-dirty-hot/public-dirty-source.log)

#### Compare narrow buffers for hot home transaction IDs

The original Core relay and Identity birth readers seek changes
above the previous snapshot's upper transaction ID and probe
writers that were still active at that snapshot. In a second
layout each home keeps the same exact transaction ID in one narrow
indexed row. The owning update and buffer update use one SQL
statement and one commit. Core's nonzero-home index uses a stored
boolean to test the split under a HOT-eligible predicate. The model
keeps the ordinary cursor and birth revision.

On disposable PostgreSQL 19 with all three durability settings
enabled, each arm started with 4,096 homes and updated 2,048
homes per window over two uniform sequences and one 64-home
hot sequence. The home positions and birth revisions matched.
The quiet ordered Core suffix and Identity XID point used B-tree
seeks in both layouts. Across the three windows the Core split
wrote 5,327,336 WAL bytes against 3,713,984 (+43.44%) and
Identity wrote 7,554,240 against 5,566,792 (+35.70%). The
primary tables performed 5,954 and 6,026 HOT updates respectively.
Their indexed side tables each had 6,144 non-HOT updates. Total
bytes including both tables and indexes also rose for both
splits. Individual window ratios varied with the touched homes
and full-page images.

Keep the owner-row XID indexes. The split adds an indexed row
update to every covered change and saves no quiet read probe.
The adopted dirty-queue changes remove genuinely redundant
index work. This layout probe isolates the exact durable writes
and has no application, cross-session or mixed throughput claim.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/hot-home-change-split/run.sh
```

[Exact plans, owner state and WAL](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/hot-home-change-split/probe.log) ·
[Isolated layouts and update script](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/hot-home-change-split/measure.sql)

### Warm background refresh control

B `mxfw5hv8-3229f3c2` at `78ff3f6eaa97e` ran the warm refresh
overlay after one isolated activation. The 100 ms control completed
all 64 distinct durable Books at 8/s. Both publishers settled the
current physical winner and their own checkpoint for every birth.

| Owner | Observed p95 from acknowledgement to exact winner | Max observed pending positions during the offer | Max observed oldest pending age during the offer | Pending positions at client drain | Pending after settlement |
| --- | ---: | ---: | ---: | ---: | ---: |
| Subject | 327 ms | 22 | 278 ms | 6 | 0 |
| Discovery | 223 ms | 25 | 220 ms | 3 | 0 |

The first 250 ms cell stopped at its opening queue assertion before
issuing the load. Its owner readiness was observed after inter-cell
actor preparation. The 100 ms control remains valid for its own
scope. The comparison still needs independently drained opening
queues in the candidate cells. Between the valid closing census and
the next opening capture, 14 homes advanced a total of 31 positions
at their original epochs. The corrected fixture observes a bounded
stable drain before scoring and retains the exact head movement.
Both installed defaults remain 100 ms.

[Warm probe and command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/refresh-cadence/README.md) ·
[B run log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/refresh-cadence/native-b.log) ·
[100 ms control](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/refresh-cadence/workspace-78ff3f6eaa97/.temp/refresh-cadence/refresh-0/result.json) ·
[Prepared drain correction](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/refresh-cadence/opening-drain/README.md)

### Warm background refresh comparison

B `mxfxdu15-7f392fd8` completed the corrected test in one execution
at `78ff3f6eaa97e` with the pinned fixture overlay. The four cells
reused a single activation, in 100/250/250/100 ms order. Each cell
began with both publication queues drained, issued all 64 arrivals
at 8/s and returned all 64 durable acknowledgements in its offer.
Both workers published every exact winner and advanced their own
checkpoints. The checkpoint reset revision stayed at 1804. Both
queues returned to zero in every cell. There were zero unknown
oldest ages, unissued arrivals, late successes or failures.

| Interval and order | Publisher | Refreshes through client drain | Refresh counter time (ms) | Observed ACK-to-winner p95 (ms) | Max sampled offer queue positions | Max sampled oldest age (ms) | Client drain positions / oldest (ms) |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| 100 ms, first | Subject | 59 | 524 | 292 | 18 | 244.463 | 0 / none |
| 100 ms, first | Discovery | 67 | 576 | 223 | 25 | 258.876 | 1 / 26.117 |
| 250 ms, first | Subject | 30 | 258 | 410 | 23 | 339.852 | 12 / 169.273 |
| 250 ms, first | Discovery | 69 | 586 | 217 | 16 | 154.904 | 11 / 56.518 |
| 250 ms, second | Subject | 30 | 249 | 421 | 28 | 436.309 | 12 / 269.290 |
| 250 ms, second | Discovery | 66 | 530 | 239 | 18 | 173.538 | 6 / 65.638 |
| 100 ms, return | Subject | 60 | 505 | 321 | 21 | 243.882 | 11 / 49.250 |
| 100 ms, return | Discovery | 78 | 558 | 233 | 15 | 189.238 | 19 / 96.008 |

The observed time is from durable acknowledgement to the first poll
that found the exact final physical version. It bounds first
visibility from above. Each cell used a growing shared warm fixture,
with the return control bracketing both candidates. At 250 ms Subject
performed about half as many refreshes and its visibility p95 and
oldest pending age both rose. Discovery's explicit pacing stayed in
use and its refresh count and time overlapped the controls. Decline
changing both production defaults. The alternative is an
owner-specific cadence or refresh barrier in the shared transport
proposal, where saved refresh work can pay for its visibility cost.
This experiment covers the warm Create component at 8/s. It gives
no measurement of a longer interval under the representative mixed
offer, cold preparation or crash recovery.

```sh
bun scripts/remote-check.ts --allowed-hosts b --bind-source --estimate-ms 620000 --max-ms 1350000 \
  --returns .temp/refresh-cadence . -- env BOOK_CREATE_PAIR=1 KERNEL_CHECK_CONCURRENCY=1 \
  bun run --cwd services/kernel check --tests-only test/search/refresh-cadence-probe.test.ts
```

[Exact fixture and inputs](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/refresh-cadence/opening-drain/inputs-b.log) ·
[B source and command receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/refresh-cadence/opening-drain/native-b.jsonl) ·
[All four cells](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/refresh-cadence/opening-drain/workspace-78ff3f6eaa97/.temp/refresh-cadence/refresh-results.json)

### Direct compiled Subject and Context dispatch

`64e5c1521b57d` sends the compiled Detail holder and two Summary
statements through the existing native transport. This preserves
their declared SQL, parameter encoder, decoder, prepared plan
names and current snapshots. An isolated driver trace reached
the Reylo type-catalogue check before the first execution of all
three previous calls. The direct transport issued the result
statement on each of the three first calls. This is a physical
submission difference at the cold query boundary. The prior
transport can reuse a live schema witness during warm use.

The same commit applies direct transport to the current non-Global
base release, Community binding, owner eligibility and cold
extension body. The latter still verifies the extension digest.
The active extension pointer had no schema probe in the compiled
metadata and keeps its existing dispatch. Withdrawal, absence,
historical reads and current/retained release selection retain their
original owner boundaries.

The isolated PostgreSQL 19 control on the same committed tree used
the actual generated bindings and returned identical release head,
Community, owner and extension rows. Cold exchanges fell from nine
to five as type-catalogue checks fell from four to zero. Both warm
arms used five. The mounted active extension path used seven
exchanges with a cold body and six when cached, including snapshot
setup and cleanup. Missing and withdrawn Contexts returned the
expected refusal before later probes. The four selected Context
cases and eleven Definition cases passed. PostgreSQL used fsync,
synchronous commit and full-page writes throughout.

```sh
bun test --cwd services/kernel test/semantic/summary-prepared-batch.test.ts test/semantic/summary-language-proof.test.ts
```

The targeted local run passed five cases and 95 assertions. Its
wire test sent one Parse and two distinct Bind/Execute pairs for
the same requested-language plan. The summary shape assertion now
accounts for the previously installed exact representative seek
when no saved slots exist. The first run failed that assertion
because it still required identical complete SQL. A C attempt
remained paused before host admission. It was cancelled before
dispatch so the mounted Detail and List cases can share the already
migrated local Context fixture, using independent database clones.

Mounted candidate tests passed both Detail cases and the selected
Global List values case, preserving the current hidden/retracted
decisions. The first local fixture used an incorrect database URL.
Its cleanup interrupted outstanding cases. The replacement reused
the analyzed schema and the passing Detail case. The queued Detail
case passed with the repository's 60-second test timeout after the
raw five-second default expired. Two other failures reproduced at
the parent `9637af9446b2e` under the matched local schema. The Book
List closing test observed zero calls to its expected guarded query,
and the Context erasure case refused the fixture's grant. Those
receipts leave the two checks open. The scoped compiled-dispatch
change passed the native comparison and 18 mounted cases across
Definitions, Context, Detail and List. The full mixed and remaining
hot-statement acceptance stays open.

`2cf915c807ca9` also sends the exact raw and prefix Context directory
candidate statements directly on the existing Source snapshot.
Both keep the generated parameter and result codecs. The bounded
owner-batch case checks the named native dispatch and concealment
after a concurrent owner change, with 25 assertions. The earlier
test double omitted the PostgreSQL array-row format and mistook
an embedded current-owner predicate for the separate grant query.
The corrected double distinguishes those statements. Four mounted
cases passed 62 assertions on the same source, covering native
denial, revoked authority, persistence across delete and restore,
viewer-bound continuation and multilingual prefix deduplication.
The selected cases establish exact results on this route. This
batch did not measure a change in mixed throughput.

[Native directory result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/context-directory-custody/compiled/directory.log) ·
[Bounded owner batches](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/context-directory-custody/compiled/owner-batches.log)

[C placement output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/compiled-subject-context/detail-list-c.jsonl) ·
[Native exchange comparison](/home/edge/projects/rezics/rezics-next/.temp/neon-p1-definitions/probe.log) ·
[Pinned tree](/home/edge/projects/rezics/rezics-next/.temp/neon-p1-definitions/source.txt) ·
[Local mounted commands](/home/edge/projects/rezics/rezics-next/.temp/neon-p1-definitions/recover.sh) ·
[Context tests](/home/edge/projects/rezics/rezics-next/.temp/neon-p1-definitions/custom-relation-types.log) ·
[Definition tests](/home/edge/projects/rezics/rezics-next/.temp/neon-p1-definitions/definitions.log) ·
[Detail admission](/home/edge/projects/rezics/rezics-next/.temp/neon-p1-definitions/first-attempt/subjects-http.log) ·
[Queued Detail and withdrawal](/home/edge/projects/rezics/rezics-next/.temp/neon-p1-definitions/subjects-http-60s.log) ·
[Candidate List](/home/edge/projects/rezics/rezics-next/.temp/neon-p1-definitions/list-presentation-privacy.log) ·
[Stock List](/home/edge/projects/rezics/rezics-next/.temp/neon-p1-definitions/stock-list-presentation.log) ·
[Candidate Context erasure](/home/edge/projects/rezics/rezics-next/.temp/neon-p1-definitions/account-erasure.log) ·
[Stock Context erasure](/home/edge/projects/rezics/rezics-next/.temp/neon-p1-definitions/stock-account-erasure.log)

### Release shared ingress reservations after disconnect

The native listener control filled the shared parser account, then
disconnected clients before their bodies ended. The ordinary readers
left 133,868,336 bytes charged after two seconds. Elysia's post-parse
abort branch returned without scheduling its after-response hook.
`d27796226da45` releases the aborted request's reservation at the
existing outer mounted handler boundary after the handler settles.
The normal after-response hook still owns the ordinary outcome.

Five focused native tests passed with 143 assertions on the tracked
PostgreSQL 19 schema. Two actual listener isolates shared a
133,868,464-byte body budget and returned to zero after disconnect,
including a rewritten custom route. The fixture observed
two-plus-one concurrent native bearer reads, two full-queue refusals,
35 expected 401 replies after releasing the lock and six-plus-four
data sessions returning to zero. A wider body suite's optional absent
body case also fails on the unchanged control. Shared-port sustained
load, pre-parser memory and group RSS remain separate qualification.

[Verified command and evidence](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/real-listener-mix/mounted-listener-capacity/final-receipt.md)

#### Ordinary sustained shared-port workload

At `081d5925106e0`, two production listener workers used the same
loopback port, listener plan and shared parser reservation counter
on a migrated PostgreSQL 19 fixture with durability enabled.
The issuer ran 40 complete requests/s for 16 seconds over fresh
connections. All 640 planned requests were sent and got their
expected result, including 320 bounded JSON validations,
240 signed missing-account refusals and 80 health checks.
Both workers executed native Account reads on the shared port
and held the assigned six and four PostgreSQL connections.

Sampled parser reservations peaked at 524,288 bytes and reached
zero after client drain. The full process RSS included both workers
and the supervisor. It peaked at 1,523,768 KiB during startup and
ranged from 1,226,908 to 1,375,296 KiB while the load ran. It settled
at 1,242,456 KiB after drain. Both workers exited normally and all
listener connections closed. This establishes the shared-port
behavior and RSS under the measured ordinary request mix. The
separate-port saturation receipt still provides the current evidence
for full body and bearer reservations. Near-cap shared-port RSS,
long-run memory and pre-parser buffering remain open. The publishers
were outside this ingress fixture.

[Driver, commands and shared-port receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/real-listener-mix/shared-port-ordinary/final-receipt.md)

#### Shared-port parser limit and listener memory

At `aea717c94bf41`, two production listeners on the same loopback
port charged 133,868,464 of 133,868,464 shared parser bytes. The
39 original requests completed with the expected schema error.
The extra request at the limit returned 503 with `Retry-After: 1`.
All 15 health checks and 45 signed missing-account requests
received their expected responses. Both listeners performed
native Account reads. The parser reservation and database sessions
reached zero after drain and shutdown.

Group RSS reached 1,747,056 KiB while bodies finished, compared
with a median of 1,417,376 KiB when the counter was full and the
clients held their first bytes. This measures the full listener
process through the same parser allowance. Transport allocation
attribution, internal queue depth and sustained memory across
repeated near-cap waves remain open.

[Shared-port limit command, results and cleanup](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/real-listener-mix/shared-port-near-cap/final-receipt.md)

#### Repeat parser and bearer saturation on one listener port

B `mxgdcin4-e4947281` ran the mounted case at `87cccef3162f3` with
one loopback port, two production listener workers and durable
PostgreSQL. Three consecutive waves each charged the full
133,868,464-byte parser budget while offering 105 signed requests on
fresh connections. The live database showed exactly two blocked
native bearer verifiers from one worker and one from the other. Each
wave returned 70 early 503 replies before releasing the native lock.
The remaining 35 reached the expected missing-account outcome.
Health remained available while a further body request was refused
with `Retry-After: 1`. All 39 original bodies in each wave completed
with the expected validation response. Parser charges reached zero
after each wave, and the database sessions drained on shutdown.

| Wave | Process RSS before offer | Sampled peak RSS | RSS just after parser drain |
| --- | ---: | ---: | ---: |
| 1 | 1,528,336,384 | 1,880,731,648 | 1,852,956,672 |
| 2 | 1,852,956,672 | 1,964,023,808 | 1,951,215,616 |
| 3 | 1,951,215,616 | 2,170,232,832 | 2,153,275,392 |

Values are bytes. This process includes both listener isolates, the
request driver and the database observer. The counters prove the
mounted parser bound and concurrent native bearer admission. The
post-drain RSS rose by about 596 MiB, which leaves a steady memory
envelope and allocator attribution open.

The focused command passed all 43 assertions with zero reruns.
Preparation took 182.309 seconds, including 152.231 seconds in
pressure bands and healthy dwell. The dependency artifact restored
in 3.977 seconds. All 2,523 SQL analyses were reused, and the
command took 61.551 seconds.

```sh
bun scripts/remote-check.ts --allowed-hosts b --bind-source --estimate-ms 175000 --max-ms 750000 . -- \
  env KERNEL_CHECK_DURABLE_DATABASE=1 KERNEL_CHECK_CONCURRENCY=1 bun run --cwd services/kernel check --tests-only \
  test/http/listener-admission.test.ts -- --test-name-pattern '^mounted shared-port listeners drain repeated parser and bearer saturation$'
```

[Mounted output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/shared-port-bearer-waves/b-native.log) ·
[Exact source receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/shared-port-bearer-waves/b-receipt.jsonl)

#### Release owned request bytes at ingress completion

`340d0a1e8a748` drops the Request's owned-body reference at the
existing response or aborted-handler release boundary. Raw routes
can still read the exact owned bytes and wire length while handling
the request. The route's own reference to the buffer remains usable
by its response. Each reservation returns to the shared budget after
the Request sidecar has released the buffer.

A local diagnostic put the listener group in its own process,
separate from the issuer, database observer and traffic driver.
Each arm used one loopback port, two listener workers, two full
reservation waves cancelled after the first byte, then six waves
with complete bodies. Every wave reached the configured parser
limit and drained to zero. PostgreSQL was durable and the source
schema, request sizes and driver matched.

| Listener group RSS, KiB | `87cccef3162f3` | `340d0a1e8a748` |
| --- | ---: | ---: |
| After the second header-only drain | 1,239,996 | 1,227,940 |
| Highest sample during complete-body waves | 2,282,480 | 2,005,624 |
| Two seconds after the last wave | 1,640,668 | 1,655,216 |
| After another 12 seconds idle | 1,233,716 | 1,213,336 |

Both groups returned to their header-only RSS range after the idle
period. The candidate's sampled peak was about 270 MiB lower in
this fixed-order pair, with a similar final two-second drain.
The pair measures burst residency and eventual recovery for this
fixture. Transport allocator attribution and the sustained A
workload remain separate capacity measurements.

B `mxgdq8du-46f878f8` passed four selected cases and 100 assertions
on the same source with native durability and zero reruns. The cases
covered raw bytes during the route, release after custom-method
rewriting, parser reservation cleanup across success and refusal, and
the same three waves of shared-port parser and bearer saturation.
The mounted test process peaked at 2,259,759,104 bytes. Its earlier
run at `87cccef3162f3` peaked at 2,170,232,832 bytes. These in-process
samples include the driver. The two comparisons establish release
and recovery in the tested workload and leave the direction of a
general peak-RSS change unresolved.

C stayed in its pressure hold before placement. It was cancelled
after about 60 seconds without acquiring a slot, then the same
selection was bound to B. B prepared in 182.078 seconds, including
154.220 seconds in pressure bands or dwell. The command reused all
2,523 SQL analyses and took 90.993 seconds.

These receipts qualify the proposed aggregate listener body budget
and bearer limits under the common-port offer. Release qualification
still measures its own complete workloads and process memory.

```sh
bun scripts/remote-check.ts --allowed-hosts b --bind-source --estimate-ms 175000 --max-ms 820000 . -- \
  env KERNEL_CHECK_DURABLE_DATABASE=1 KERNEL_CHECK_CONCURRENCY=1 bun run --cwd services/kernel check --tests-only \
  test/http/listener-admission.test.ts test/http/bounded-openapi-compatibility.test.ts test/http/body-limit.test.ts -- --test-name-pattern \
  '^mounted shared-port listeners drain repeated parser and bearer saturation$|^public custom-method rewriting preserves raw ownership|^mounted raw webhook-style ingress retains|^mounted reservations release'
```

[Stock listener-group observations](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/shared-port-memory-diagnostic/observations.jsonl) ·
[Candidate listener-group observations](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/shared-port-body-release/observations.jsonl) ·
[Diagnostic runner](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/shared-port-body-release/run.sh) ·
[Memory comparison](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/shared-port-body-release/memory-comparison.json) ·
[B mounted output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/shared-port-body-release/b-native.log) ·
[B source receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/shared-port-body-release/b-receipt.jsonl)

#### Declared-body buffering control

A local control at `d2d1fb1fc95bf` compared the owned-body reader
with copying declared-length chunks into a preallocated owned
buffer as they arrive. Four complete 24 MiB bodies used the actual
reader and identical wire counts and SHA-256 outputs in all six
isolated Bun processes. Median peak RSS was 281.59 MiB on stock
and 279.13 MiB on the candidate, with overlapping ranges. Median
read plus completion time was 106.2 and 113.9 ms respectively.
The candidate moved copy work ahead of EOF and did not establish
a lower memory peak or faster complete reads. Both variants still
need bounded accounting in the mounted application.

The running Bun loopback server's ordinary request body did not
offer a caller-supplied-buffer reader. The same request could read
its exact body through the default reader. This rules out that
replacement in the measured runtime. Keep the existing reader
and shared-port evidence. The probe is local to parser retention
and gives no pre-parser socket-memory or long-run listener credit.
The broader body suite did not reach its tests without the migrated
database fixture. The standalone bodyless route checks passed.

[Complete-body probe and hashes](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/body-owned-buffer/replay.jsonl) ·
[Measured candidate](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/body-owned-buffer/candidate.diff)

### Current single-listener A diagnostic

The single-arm runner binds `3bc9d061037ec` with the restored
stock Search, the native ingress cleanup and Fact index change.
It keeps the verified fixture recipe for 20,000 scheduled originals,
native durability, both publishers and the canonical grader.
It generates an exact reference for its own isolated seed before the
offer. The test-only continuation labels join the client request
IDs after settlement. The grade prices the current source and the
origin labels identify refusal branches. This is a single-arm
diagnostic with a fresh seed.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/book-continuation-origin/current-pin-a/run-a.sh 3bc9d061037ec --run-a
```

[A runner and scope](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-continuation-origin/current-pin-a/README.md) ·
[Source and input checks](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-continuation-origin/current-pin-a/3bc9d061037ec52a34a7b8480ae2d7e4b6bfd5a0/input-match.log)

A `mxfwt922-72017638` passed 94 fixture assertions in one execution.
The source-bound command took 772.25 seconds on A and 1,221.52 seconds
end to end. The change to Fact indexes required analysis of 2,523 SQL
files, which took 342.75 seconds. The 20-second offer used one listener,
32 Normal permits, a 32-entry Normal queue, 40 data connections, native
durability and both active publication workers. All 20,000 originals
were issued and settled. The load generator dropped none.

| Original | Offered/s | Timely correct/s | Failed | Late correct | Unissued | Planned-arrival p95 |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Detail | 750 | 87.45 | 13,212 | 39 | 0 | Unavailable |
| Complete Search | 150 | 8.85 | 2,796 | 27 | 0 | Unavailable |
| Durable Create | 100 | 1.30 | 1,968 | 6 | 0 | Unavailable |
| Total | 1,000 | 97.60 | 17,976 | 72 | 0 | Unavailable |

Every route had fewer than 95% timely correct arrivals. The conditional
p95 among successful responses was 687.65 ms for Detail, 2,458.85 ms for
complete Search and 1,953.05 ms for Create. Both indexes held all 32
acknowledged Creates, including the six late successes. One replay
returned the exact acknowledged HTTP 201 response.

| Queue sample | Subject positions | Subject oldest (ms) | Discovery positions | Discovery oldest (ms) |
| --- | ---: | ---: | ---: | ---: |
| Before offer | 0 |  | 0 |  |
| At client drain | 3 | 87.987 | 8 | 99.512 |
| After observation | 0 |  | 0 |  |

The queue samples give no peak age during the offer. The diagnostic
uses a fresh seed with its own exact reference, so a comparison with
`mxfuv88z-ad61134e` cannot isolate the effect of the rollback or birth
changes.

The first Search step returned 312 exact pages. The Normal entry queue
refused 2,659 first pages at its cap and displaced six more. Twenty-three
first pages returned `index_not_ready`. Of 312 continuations, 220 were
exact, 33 were refused by the continuation queue, 17 returned
`index_not_ready`, and 42 returned `search_restart_required`. All 42
joined a native `rank_stock_final_unproved` observation by request ID.
Their median response time was 485.5 ms. The current enum identifies the
composite read-only closing proof. It cannot identify whether stock
custody, the copy cut, an authority revision, parent coverage or keyword
identity failed. The final linked Detail returned 204 exact results and
16 Normal continuation queue refusals.

Recovering all observed FINAL restarts could add at most 2.1 journeys/s
in this offer. Completing every exact first page would still cap the
observed offer at 15.6 journeys/s. Prioritize reducing work per exact
first page before starting another full mixed run. The issuer gives
each new Book the selected Search keyword and its minimum word count.
Its distinct title keeps it outside the expected text results, but
the native registered copy cut proves pending changes by keyword and
word count. Switching a missing global cut to that proof alone cannot
authorize those pending births. The previous engine recheck already
lost throughput in a matched run. Keep the current proof. Investigate
FINAL with a condition-specific read on the original snapshot before
changing freshness or disclosure. The original 750/150/100 acceptance
remains open.

The recorded first-page permit intervals through client drain used
82,566 ms over 113 completed intervals with no trace overflow. Dividing
by 312 exact first pages gives 264.63 occupied permit-ms per exact
first page, including admitted failed work in the numerator. At that
observed price, 150 first pages/s would need 39.70 concurrent Normal
permits. The entire 32-permit pool can supply at most 213.33 ms per
first page at that rate. The minimum saving is 19.4% even before
continuations, linked Details, standalone Details and Create share the
pool. This is a capacity screen at the observed work distribution.

[A command and source receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-continuation-origin/current-pin-a/3bc9d061037ec52a34a7b8480ae2d7e4b6bfd5a0/native-a.jsonl) ·
[Full grade](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-continuation-origin/current-pin-a/3bc9d061037ec52a34a7b8480ae2d7e4b6bfd5a0/grade.json) ·
[First-page permit trace](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-continuation-origin/current-pin-a/3bc9d061037ec52a34a7b8480ae2d7e4b6bfd5a0/artifacts/candidate/search-permits.json) ·
[Native 409 attribution](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-continuation-origin/current-pin-a/3bc9d061037ec52a34a7b8480ae2d7e4b6bfd5a0/continuation-origin.json) ·
[Matched engine recheck](#matched-a-decision-on-late-cut-recovery)

#### Fund an owned Detail snapshot while its peers wait

The same A receipt recorded 458 committed Detail primary cohorts
overlapping the offer, including 1,134 holders. Their clipped
elapsed time totals 69.693 seconds. Weighting each interval by its
holder count gives 182.366 permit-seconds, of which 112.673 are
beyond one holder per shared snapshot. With the existing two
reserved return positions, integrating the clipped overlapping
follower count gives an optimistic ceiling of 38.837 seconds of
potential savings during that offer. This calculation keeps the
recorded roster and service times fixed. It gives no credit for
the cost of returning to admission and establishes no throughput
gain.

The native search opening presents another candidate. An older
mounted width-eight trace attributed 17.12 ms of 141.08 held ms
to PIT retention, Source PLAN/START and first-window reservation
inside the same transaction. Even eliminating all three at those
observed prices could remove only 12.1%. A combined statement
would retain their actual native work and the fresh post-commit
dispatch. The same trace assigns a smaller span to independent
member Access preparation. These controls prioritize the measured
shared-pool opportunity. Book Search still needs lower first-page
work per exact result.

`7705fa9f20b9e` keeps the first member admitted for the entire
shared Detail transaction. An eligible follower gives up its
permit only with an available, funded return position and work
waiting in Normal admission. The native snapshot still retains
per-original permissions, scoped holders, deadlines, and result
delivery after settlement. Each follower reacquires before an
independent read or fallback. If the first member expires before
dispatch, the affected phase restarts independently. The existing
one-shot linked Detail continuation keeps its own admission path.

The isolated PostgreSQL 19 run passed three mounted cases and
127 assertions with fsync, synchronous commit and full-page writes.
Two distinct admitted Detail originals used one holder snapshot.
An unrelated queued job completed while that snapshot was still
held and only one Normal permit remained active. Current withdrawal,
exact bodies and session anchors, plus ordinary single-entry and
same-key sharing, passed in the same run. The local run establishes
handoff and access behavior. The A composition must price actual
released time, return failures and all three complete journeys.

[Replayed overlap calculation](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/detail-holder-admission/replay-overlap.py) ·
[Overlap result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/detail-holder-admission/overlap.json) ·
[Local mounted result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/detail-holder-admission/subjects-http.log) ·
[Local command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/detail-holder-admission/run-local.sh) ·
[Single-A command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/detail-holder-admission/run-a.sh)

The single A attempt at `7705fa9f20b9e` issued all 20,000 scheduled
originals and returned 95.90 exact Detail, 11.70 complete Search
and 1.20 durable Create/s within the cutoff. Respectively 13,046,
2,747 and 1,969 failed, with zero unissued. Planned-arrival p95
had no finite score in each lane. Both native indexes physically
held all 31 durable Creates. Exact Create replay returned 201.
Both publication queues were empty at the three measured cuts.
The independently reseeded native actor, Detail and ordered
reference digests differ from the previous A run.

The candidate's disposition depends on an important negative
control. The listener recorded zero funded Detail primary returns
and no observer overflow, despite 507 committed primary cohorts
starting within the offer. The production CLI injects the composed
Subject reading owner. The route's pre-existing same-key sharing
guard only admits its lazy default reader. Using that guard for
the new primary-snapshot hook kept the hook inactive in the
ordinary CLI. The apparent throughput change gives it no credit.
`d546e55ccf614` removes that accidental dependency from the new
hook and mounts the composed reader in the targeted regression.
It leaves the older same-key sharing guard in its own scope.

The composed-reader regression passed 35 assertions, including the
queued unrelated operation and current withdrawal with the same
injected reading owner used by the CLI. The next A run uses one
restored seed for both arms, the same version and the same serving
source. A private test overlay disables only the new route hook
in the control. This leaves the exact rank and Detail reference,
actor and source identities, durability settings, dual publishers
and 750/150/100 arrivals matched within the pair. The trace prices
actual reserved time and failed returns. Qualification requires
a real funded return under pressure and joint correct goodput.

[A proof and grade](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/detail-holder-admission/7705fa9f20b9e5e2a220f20bb49f08cb27818fe5/grade.json) ·
[Unpaired source and observer comparison](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/detail-holder-admission/7705fa9f20b9e5e2a220f20bb49f08cb27818fe5/comparison.json) ·
[Composed-reader regression](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/detail-holder-admission/composed/subjects-http.log) ·
[Matched A command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/detail-holder-admission/run-paired-a.sh) ·
[Path exercised by the actual CLI](/home/edge/.codex/worktrees/rezics-performance-next/rezics-next/services/kernel/src/server.ts:447)

The matched A pair at `d546e55ccf614` passed 166 assertions with
zero reruns. The control and candidate used the same restored seed,
actors, exact response reference, arrival mix, listener limits and
durability settings. Each issued and settled all 20,000 originals.
Both publisher workers remained active.

| Route | Timely correct/s, control → candidate | Failed, control → candidate | Late correct, control → candidate | Successful HTTP p95 |
| --- | ---: | ---: | ---: | ---: |
| Exact Detail | 83.95 → 78.05 | 13,274 → 13,397 | 47 → 42 | 851.0 → 896.9 ms |
| Search through linked Detail | 3.50 → 5.90 | 2,920 → 2,852 | 10 → 30 | 2,808.3 → 2,603.0 ms |
| Durable Create | 1.05 → 1.25 | 1,974 → 1,971 | 5 → 4 | 1,881.5 → 1,914.6 ms |

The matched planned-arrival p95 and p99 have no finite score on
any route. Both physical indexes contained all 26 and 29 durable
Creates respectively, and exact replay returned the original 201
in both arms.

| Arm and owner | Before offer depth / oldest | Client drain depth / oldest | Final depth / oldest |
| --- | --- | --- | --- |
| Control, Discovery | 1 / 50.962 ms | 2 / 45.793 ms | 0 / empty |
| Control, Subject | 1 / 50.962 ms | 0 / empty | 0 / empty |
| Candidate, Discovery | 0 / empty | 0 / empty | 0 / empty |
| Candidate, Subject | 0 / empty | 0 / empty | 0 / empty |

The three cuts leave peak in-window backlog unmeasured. The
candidate used 156 funded Detail returns with zero failed
reacquisitions. It released 31.673 permit-seconds during the offer
and 32.126 through drain. Reacquisition took 43.345 elapsed seconds
in aggregate through drain, with a 276.5 ms median; this elapsed
time was outside Normal permit occupancy. Exact first pages,
continuations and linked Details through drain were 162/86/80
and 219/153/148. The first-page entry queue still refused
2,775 and 2,738 originals at the cap. Occupied time per exact first
page fell from 509.66 to 375.09 permit-ms, which would still need
56.26 Normal permits at 150 first pages/s.

Keep the evidence and withdraw the implementation in
`063af80570e91`. One fixed-order pair showed 3.7% lower aggregate
goodput, with worse Detail throughput and latency. The released
capacity helped Search and Create in that sample, while each
return introduced a second admission wait before independent
Detail work. Omit that second wait before considering this family
again. The command reused all 2,523 SQL analyses and took 869.39
seconds. Artifact restoration took 4.37 seconds, and measured
host-pressure bands and dwell totaled about 405 seconds during
preparation.

[Pair source receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/detail-holder-admission/d546e55ccf6149b5a071ec65685a4ace126f2a33-paired/native-a.jsonl) ·
[Exact pair, return timing and queue cuts](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/detail-holder-admission/d546e55ccf6149b5a071ec65685a4ace126f2a33-paired/comparison.json)

### Current composed single-A result

A `mxg3osmd-c9e1f96a` tested `8413080026903` in isolation. Its
one CLI listener used 32 Normal permits, 32 queue entries, 40
data connections, durable PostgreSQL and both publication workers.
This pin includes composed same-key Detail sharing, the terminal
Catalogue mapping change and the Identity Epoch pending index.
The later unused public-dirty index removal has its own native
qualification. The A fixture used the existing arrival schedule
and canonical grader with a freshly generated seed, actor/Detail
roster and exact result reference.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/current-composed-a/run-a.sh 8413080026903 --run-a
```

All 20,000 originals were issued and settled. The fixture passed
80 expectations with zero reruns. Capacity missed each target.

| Original | Offered/s | Timely correct/s | Failed | Late correct | Unissued | Successful HTTP p95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Exact Detail | 750 | 111.00 | 12,736 | 44 | 0 | 828.0 ms |
| Search through linked Detail | 150 | 3.70 | 2,907 | 19 | 0 | 3,166.2 ms |
| Durable Create | 100 | 1.10 | 1,975 | 3 | 0 | 1,950.2 ms |

Every route completed fewer than 95% correctly within the offer,
so planned-arrival p95 and p99 have no finite score. Subject and
Discovery each held all 25 acknowledged Creates. Exact replay
returned the original 201. Both queues had zero pending positions
and no oldest pending age before offer, at client drain and after
observation. These cuts leave the peak in-window backlog unmeasured.

Normal entry rejected 2,732 Search first pages at its cap. The
exact first, continuation and linked Detail counts were 166, 101
and 93. All 44 continuation restarts joined the composite stock
rank FINAL refusal, with a 586 ms median second request and a
median zero-millisecond client gap. That branch still needs its
individual rank, keyword and parent outcomes distinguished before
changing the proof. Recovering every observed restart would add
at most 2.20 complete journeys/s in this offer.

The 171 first-page permit intervals held 677.03 ms per exact
first page through drain, with zero trace overflow. At 150 first
pages/s that cost alone implies 101.55 Normal permits. The
current 32-permit pool allows 213.33 ms per first page even if
every permit serves first pages. Reducing the measured work by
at least 68.49% would clear only that initial bound. The next
serving comparison needs a reduction in the native ranked opening
and FINAL work large enough to change this bound. The reconstructed
seed and reference support current acceptance and leave the effect
size of individual commits to the matched local receipts.

The host prepared for 400.06 seconds, with 360.53 seconds in
pressure bands and dwell. The command took 914.95 seconds and
analyzed all 2,523 SQL inputs in 387.56 seconds after the schema
change. Both physical generations were ready 327.78 seconds after
the listener started. Subject still reached fenced pass three.
Reserve the next full A run for a combined change with a priced
gain through complete journeys. The separate large-data and cold
acceptance gates remain open.

[Source and command receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-composed-a/84130800269035d5f71ec25e48111ebb7301a6ba/native-a.jsonl) ·
[Exact aggregate grade](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-composed-a/84130800269035d5f71ec25e48111ebb7301a6ba/grade.json) ·
[Native boot and workload](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-composed-a/84130800269035d5f71ec25e48111ebb7301a6ba/native-a.log) ·
[Continuation origin joins](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-composed-a/84130800269035d5f71ec25e48111ebb7301a6ba/continuation-origin.json)

### Single-A mixed result with publisher queue samples

A `mxgevxwl-45bea5fa` on `e279c5b6abd66` passed the mounted one-listener
driver with 113 assertions and zero reruns. Both publishers covered the seed
before the offer. PostgreSQL kept fsync, synchronous commit and full-page
writes enabled. The fixed-rate 20-second schedule issued all 20,000 originals.
The generator, admission caps, logical scenario and scoring plan match the earlier
composed run on `8413080026903`. Each run built a separate database and Detail
roster, used its own verified exact reply bytes and ran at a different time.
The new overlay sampled PostgreSQL while the workload ran. The comparison describes
combined service results. A causal claim about any individual change needs a
controlled pair.

| Operation | Offered/s | Prior timely correct/s | Current timely correct/s | Failed | Late correct | Unissued | Planned-arrival p95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Exact Detail | 750 | 111.00 | 132.55 | 12,292 | 57 | 0 | Fewer than 95% correct by cutoff |
| Exact two-page Search and linked Detail | 150 | 3.70 | 7.25 | 2,825 | 30 | 0 | Fewer than 95% correct by cutoff |
| Durable Create | 100 | 1.10 | 1.40 | 1,970 | 2 | 0 | Fewer than 95% correct by cutoff |

There were 17,015 HTTP 503 failures and 72 HTTP 409 failures. Of
3,000 Search first pages, 2,548 hit the full Normal entry queue and
27 were displaced from it. An additional 45 returned `index_not_ready`.
The remaining 380 exact first pages yielded 211 exact continuations and
175 exact linked Details, including late completions. Even perfect delivery
after the first page would cap this window at 19 complete journeys per
second through drain. Further work should reduce the common native work per
admitted first page and preserve each client's current disclosure and cursor
checks. A wider waiting queue would leave the observed first-page work
unchanged. The release gate still needs 150 complete journeys per second.

The sampler recorded both owner queues once per second for 20 observations.
Discovery reached six pending positions and an oldest observed age of
688.4 ms. Subject reached seven pending positions and 768.4 ms. Discovery
was empty at client drain. Subject had one pending position aged 50.3 ms.
Both were empty at the following observation. All 30 durable creates landed
in both physical indexes and the repeated Create returned the exact original.
Sampler latency was 25.79 ms median and 79.72 ms maximum. The observations
describe only the load the branch actually admitted.

Preparation took 467.873 seconds, of which 422.646 were pressure waits.
Dependency restore took 4.128 seconds and the command reused all 2,523
SQL analyses in 0.114 seconds. Native execution took 432.014 seconds.
The first attempt stopped before traffic because adding the observer
invalidated the fixture's own source manifest. The corrected preparation
validates the inner manifest and TypeScript syntax before dispatch.
Cold and target-rate publication freshness and the large-data gate
still need qualification.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/current-composed-a-queue-depth-retry/run-a.sh e279c5b6abd66 --run-a
```

[Exact grade](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-composed-a-queue-depth-retry/e279c5b6abd664098885bc30714218e0cdf909e4/grade.json) ·
[Publisher samples](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-composed-a-queue-depth-retry/e279c5b6abd664098885bc30714218e0cdf909e4/artifacts/candidate/owner-queue-during-offer.json) ·
[Native log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-composed-a-queue-depth-retry/e279c5b6abd664098885bc30714218e0cdf909e4/native-a.log) ·
[Source and runtime receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-composed-a-queue-depth-retry/e279c5b6abd664098885bc30714218e0cdf909e4/native-a.jsonl) ·
[First fixture attempt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-composed-a-queue-depth/e279c5b6abd664098885bc30714218e0cdf909e4/native-a.log)

### Read Book Global Context and the Access deadline together

`196cf5af077d7` makes one named native submission for the ordinary anonymous
Book Search platform permission. The Semantic owner binds the current Global
Context lookup to the eligible Book capability. Access supplies the original
authorization's database deadline. The statement reads current Context and
compares that deadline. The Access evaluator independently rechecks each
original's preparation, resource and local lifetime before using the result.
The platform-opening and closing gates, physical copy and Source proof,
per-original cursor and commit acknowledgement retain their existing boundaries.
Custom, authenticated and metered checks keep the usual evaluator.

C `mxgfthdi-8cc4166e` passed the mounted Book journey with 445 assertions
and the existing anonymous formula comparison with 32 assertions, using durable
PostgreSQL in one allocation. The mounted group proves eight permission submissions
before rank and eight on the closing client. Each replaces a separate current
Context point and permission formula. The expired database deadline and missing
Context controls each returned 403 without hits or a cursor. The same fixture
verified exact pages, distinct cursors, continuation, linked Detail, replay,
rebuild, current withdrawal and lost commit acknowledgements.

The earlier combined shared-floor candidate was withdrawn after the mixed
regression. That experiment left component attribution open. The new read
preserves each independent Context check and removes one exchange from that
check. The earlier mounted width-eight close spent 4.501 ms from its first
Context point through its last formula. This change qualifies native statement
count. Keep the next mixed run for a combined candidate with a larger predicted
change in productive first-page work.

The latest A receipt also limits what a wider roster alone can pay for. Forty
of 60 retained windows carried eight positions. The receipt records 380
retained positions through drain and does not join them to individual HTTP
outcomes. Keeping that window count, full width sixteen could supply at most
48 first pages per second through those windows. Handling all 3,000 first
pages through width sixteen needs at least 188 productive windows during the
20-second offer, before any continuation or linked Detail loss. Clipping the recorded
first-page permit intervals to the scheduled offer gives 90.766 permit-seconds.
Dividing by all 380 exact first pages including drain gives about 239 permit-ms
per exact first page for that window. At 150 per second, the entire 32-permit
budget would supply at most 213.33 permit-ms per first page before the other work.
Both useful entry throughput and occupied work per correct journey need to change.

```sh
REMOTE_CHECK_RECEIPT_FD=3 REMOTE_CHECK_RECEIPT_NONCE=neon-book-global-access-c \
bun scripts/remote-check.ts --allowed-hosts c --bind-source --estimate-ms 420000 --max-ms 940000 . -- \
env KERNEL_CHECK_DURABLE_DATABASE=1 KERNEL_CHECK_CONCURRENCY=1 \
bun run --cwd services/kernel check --tests-only test/access/permission.test.ts test/search/book-word-filter-http.test.ts -- \
--test-name-pattern '^anonymous grants and missing branches|^ordinary Book filter HTTP'
```

[Native output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-global-access/c-native.log) ·
[Source and runtime receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-global-access/c-native.jsonl) ·
[A roster counts](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-composed-a-queue-depth-retry/e279c5b6abd664098885bc30714218e0cdf909e4/artifacts/candidate/stock-at-drain.json) ·
[A permit intervals](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/current-composed-a-queue-depth-retry/e279c5b6abd664098885bc30714218e0cdf909e4/artifacts/candidate/search-permits.json)

### Admit exact peers during paid Book preparation

`eb86a0d2003e8` keeps an identical anonymous Book query joinable
during the leader's preparation under its existing Normal permit.
Up to eight members can use that paid opening. Requests present at
dispatch use the existing shared preparation observation. Late
members take their own current opening, and every member retains
the existing individual Access, deadline and FINAL checks. The
opener stops enrollment before the native rank work records its
roster. Requests after that point use ordinary admission.

The scheduler and permit suite passed 15 tests and 96 expectations.
It enrolled a late original at the full waiting limit and refused a
second late original after the seal. The isolated PostgreSQL 19 and
OpenSearch run passed the mounted Book journey with 424 expectations.
Seven waiting originals and one arriving during preparation opened
one native retained rank and produced eight exact first pages and
distinct cursors. The late original made its own opening observation.
The same run passed continuation, linked Detail, rebuild, durable
Create replay and current withdrawal with fsync, synchronous commit
and full-page writes enabled.

The recent A drain contained 37 retained ranks and 166 enrolled
positions. Those rows leave 130 available positions at width eight.
Filling every position could add at most 6.50 first pages/s using
those retained ranks during the same 20-second offer. The receipt
does not join each roster entry to a particular HTTP outcome.

The older instrumented A at `4db3a759f4b4b` exercised one exact
query and prices the pre-rank enrollment window. There were 73
successful openings with free positions, a median 32.52 ms join
window and 335 positions in total. The wire intervals of 404
first-page queue refusals overlapped one or more windows. Of these,
251 were entirely within a window. Charging each member once and
respecting the existing positions caps the fixed-opening replay at
335 possible additional members. It leaves their current proof,
successful HTTP response, and effect on the rest of the scheduler
unmeasured.

An engine-only reuse candidate also needs to keep the exact actual
scoring reader. The native counterexample at `ad64142ab22b9` changed
Book order after refreshing ineligible documents. The earlier A
pricing left 377.00 permit-ms per exact first page even after
crediting away the entire allocation-to-query interval. This still
exceeds the 213.33 ms ceiling for first pages alone. Keep native
Source and FINAL reduction as part of the next capacity candidate.

```sh
bun test --cwd services/kernel test/search/stock-book-rank-openings.test.ts test/admission-yield.test.ts
bash .temp/neon-performance-audit/neon-direct-batch/paid-book-opening/run.sh eb86a0d2003e8
python3 .temp/neon-performance-audit/neon-direct-batch/paid-book-opening/price.py
```

[Fixed-opening replay](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/paid-book-opening/price.json) ·
[Mounted Book command and result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/paid-book-opening/tests.log) ·
[Reader refresh counterexample](#current-reader-proof-for-a-detached-book-rank)

#### Enroll exact peers while the physical Book PIT opens

The previous scheduler stopped admitting matching originals
after the leader prepared Access. An original that arrived
while the physical PIT was opening could start a separate
capture for the same anonymous Book request. The fixed latest
C offer retained 81 paid first windows through drain. Its
37 full rosters and remaining rosters left 176 vacant positions,
equivalent to at most 8.80 additional first pages/s at that
observed window count. The 17 singleton rosters accounted for
119 of those positions, so the enrolment also covers an opener
that was alone when the claim started. An earlier C timing
trace contains 111 physical PIT calls intersecting the offer
and 82 distinct scheduled Search arrivals overlapping those
calls. The median clipped PIT call was 5.136 ms. These counts omit HTTP arrival
delay, roster eligibility, simultaneous openings and later
journey failures. They establish an opportunity for the focused
native check.
[Opportunity counts](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-pit-enrollment/capture-opportunity.json) ·
[Earlier paid phases](#attribute-paid-book-search-phases-to-native-work)

`4e7f77b32613a` keeps the exact bounded HTTP cohort enrolled
until the named opener has a valid physical PIT and matching
live index identity. It pauses the leader outside the native
retention checkout. Eligible peers prepare sequentially under
the same permit with their own deadlines and opening Access,
then the leader resumes. The original claim still binds the exact
pre-PIT work and its acknowledged engine dispatch. The owner
commits the final roster in the existing adoption work and
reserves the first execution in that same transaction. Rank
dispatch waits for acknowledgement. The final page and per-peer
cursors still depend on confirmed Source FINAL and current
disclosure. Requests arriving after this seal use ordinary
admission. The eight-original limit remains in force.

The local scheduler and permit cases passed all 18 cases with
109 assertions. The new control admits a late peer while the
only permit is held, denies another peer in its own Access
preparation, resumes the leader and opens an independent
request after the roster seals. Use the mounted durable Book
journey to verify the existing native retention protocol with
late arrivals held at the exact physical PIT. The change leaves
single-A capacity and observed aggregate permit savings to the
mixed gate.

C `mxj6nuuq-7428c788` compiled and checked the selected files,
with broader project diagnostics outside the selected files.
The mounted case reached 75 assertions and then failed an
ordering assertion. It had confused the first-window reservation
with the earlier Source-claim statement. `7fe4ab126a606` makes
the fixture distinguish the claim and the reservation with
their actual statement names. Product source is unchanged.
[First C command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-pit-enrollment/run-c.sh) ·
[First native trace](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-pit-enrollment/native-c.log)

C `mxj6z660-2eed9c81` passed 469 assertions with zero reruns
on `4af7e0785cfb1c49c48716095944ef5b018c28f0`, which
keeps the compiled product source from the first check.
Five originals waited together and three arrived after the
physical PIT POST was held. The native trace verifies the
late Access observation between the original claim and the
first-window reservation. All eight used one retained first
window, one Source FINAL and eight distinct cursors. The
same mounted route verified exact continuation and linked
Detail, current permission and withdrawal, both injected
lost acknowledgements, durable Create and replay, and live
Subject and Discovery publication, rebuild and worker recovery.
The PostgreSQL durability settings were on. Dependencies
took 40.58 seconds and the native command took 360.98 seconds.
The measured result establishes the shared native work for
this cohort. Fixed-arrival goodput on this product source
remains unmeasured.

```sh
bun test services/kernel/test/search/stock-book-rank-openings.test.ts \
  services/kernel/test/admission-yield.test.ts
bash .temp/neon-performance-audit/neon-direct-batch/book-pit-enrollment/retry-c.sh
```

[Passing C native log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-pit-enrollment/retry-c.log) ·
[Bound source and completion receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-pit-enrollment/retry-c.jsonl)

The December 12 placement check found one local SOCKS5 listener
on port 7897 in the effective configuration for both A and B.
Ncat connected through that proxy and both streams closed with
zero received bytes. Configured and fresh SSH attempts to A
both exited before a remote protocol banner. C used its direct
connection and started the native check. The transport evidence
isolates the failure to the proxy-to-destination path or the
destination service before SSH negotiation.

### Share late Book preparation and retain cursors in Source FINAL

`5b23fe4ca3d61` makes one fresh opening observation for two
or more late members of the same paid Book roster. Each member
still prepares its own Access and closes against its original
deadline. If the shared observation is unavailable, those
members prepare individually. The named stable Book Source FINAL
uses its existing exact page and child bindings to release the
request reference and retain the cursor locator inside the same
transaction. The earlier seal and the commit acknowledgement
remain independent. An unconfirmed commit cannot send a page
or a cursor.

The scheduler and permit suite passed 16 cases and 104 assertions.
The mounted durable PostgreSQL 19 and OpenSearch run exercised
five waiting and three late originals. It observed one shared
late read, one named retained FINAL and zero separate retention
submissions for that cohort. All eight exact first pages received
distinct cursors, and exact continuation, linked Detail, durable
Create replay, rebuild and withdrawal were reached. The injected
lost FINAL commit acknowledgement returned 503 without hits or a
cursor. The earlier lost opening acknowledgement case also passed.

The mounted command exited 1 after 430 assertions. During the
positive publication transition, two fresh exhausted searches
returned 409 at `subject_home_position_changed`, before FINAL
and outside the cursor retention path. The existing limit is
one restart. The fourth poll returned the exact expanded page
after 1,388.80 ms. The preceding control returned one such 409
and recovered after 955.17 ms. The same two-restart failure
predates this batch. The receipts do not identify the advancing
command. `fa348c3730bf6` adds the opening position, the original
and closing Source epochs and positions, and the continuity result
to the existing refusal trace. The exact check and restart limit
still apply. The focused disclosure suite passed 17 cases and
1,927 assertions. Its controls distinguished a moved epoch from a
same-epoch advance with incomplete continuity evidence.
[Earlier publication refusal](#work-inside-an-admitted-book-search) ·
[Anchor and publication evidence](serving-design-derivation.md#can-a-book-first-page-use-a-live-reader)

`c8af1c9eeeeb0` updates the direct custody regression to exercise
the shared postcommit notification. Its isolated PostgreSQL
run passed six cases and 143 assertions, including rollback,
sibling references, waiter wakeup and restart recovery. The
direct compiler command retained the same 461 diagnostics as the
earlier Catalogue baseline, with no new diagnostic after the
test call sites were updated. The Book change removes one SQL
exchange per qualifying retained opening. This batch adds no
single-A throughput measurement.

```sh
bun test --cwd services/kernel test/search/stock-book-rank-openings.test.ts test/admission-yield.test.ts
bash .temp/neon-performance-audit/neon-direct-batch/book-fused-final/run.sh 5b23fe4ca3d61
bash .temp/neon-performance-audit/neon-direct-batch/book-fused-final/custody-run.sh c8af1c9eeeeb0
REYLO_CONFIG="$PWD/.temp/neon-performance-audit/neon-direct-batch/epoch-dirty-hot/analysis-offline/.reylo.yaml" \
  bun test --cwd services/kernel test/search/query-privacy-current-disclosure.test.ts
```

[Mounted result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-fused-final/tests.log) ·
[Custody result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-fused-final/custody-tests.log) ·
[Compiler diagnostics](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-fused-final/typecheck-final.log) ·
[Source position results](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-fused-final/source-position-tests.log)

### Lock the retained Book observation inside first-window completion

`c48eb4f17724c` moves the stock rank's original observation lock into
the existing stable window completion on the exact current client.
The named statement locks the exact open observation with
`FOR NO KEY UPDATE` before qualifying and locking the page. It requires
the original query value and an unclaimed stock rank. If the observation
guard refuses, it returns the original `observation_lost` outcome before
the child transition. The moved-rank and already-completed paths keep
their separate guard.

The page meter charges the original lock and completion points in the
same call. Current Access, target generation, Source FINAL, retained
cursor enrollment and commit acknowledgement keep their ordering.
The change removes one database submission for a qualifying stable stock
retention. It leaves whole-route hold time and mixed throughput to the
matched workload.

C `mxgcw1kx-407ed80e` passed both selected cases with zero reruns.
The mounted HTTP case passed 430 assertions. Its eight admitted
originals used one retained window completion, one named Source FINAL
and zero separate observation locks, and received independent cursors.
The same case reached exact continuation, linked Detail, withdrawal
and publication replacement. The injected lost FINAL acknowledgement
returned 503 with no hits or cursor. The separate native withdrawal case proved that
an occupied stock observation left the reserved page untouched.
PostgreSQL reported `fsync`, `synchronous_commit` and
`full_page_writes` on, with both publishers active in the mounted case.

Host placement took 0.434 seconds of slot wait and 46.261 seconds
of preparation, including 7.746 seconds for dependency restoration.
C reused all 2,523 SQL analyses and completed the grouped command in
374.546 seconds. Scoped lint and format passed. The workspace-wide
lint command reported diagnostics outside the changed files. This
run supplies no new matched-A capacity result.

```sh
bun scripts/remote-check.ts --allowed-hosts c --bind-source --estimate-ms 440000 --max-ms 1050000 . -- \
  env KERNEL_CHECK_DURABLE_DATABASE=1 KERNEL_CHECK_CONCURRENCY=1 bun run --cwd services/kernel check --tests-only \
  test/search/discovery-book-withdrawal-scope.test.ts test/search/book-word-filter-http.test.ts -- --test-name-pattern \
  '^ordinary Book filter HTTP|^attaches an exact settled Book withdrawal'
```

[Stable window statement](../../../services/kernel/src/search/book-page-controls.ts) ·
[C mounted output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-retained-window-lock/c-native.log) ·
[C source receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-retained-window-lock/c-receipt.jsonl)

### Review publication work does not change Book anchors

The instrumented mounted run at `aea717c94bf41` passed all
426 assertions on durable PostgreSQL 19 with native OpenSearch
and both publishers. The newly eligible predecessor returned
the exact expanded page in 716.89 ms with zero restarts. A
different fresh search restarted once after durable Book creation
and returned its exact expanded page in 554.58 ms. The refused
home advanced from position 6 to 7 in epoch 1. The exact native
outbox suffix contained one standalone
`com.rezics.content.review-discovery.progress.v1` notification.

Both producers of this notification write the Content work
cursor. Review discovery data changes each have their own
durable envelope. `79cc0e6c1a329` accepts the registered
standalone notification for a Book anchor when its subject,
partition route and version are valid. The existing bounded
suffix must still be complete and stay in the original epoch.
Candidate anchors, whole-query rank, current Access and
Source FINAL still have their own checks.

The focused native case passed 38 assertions on `79cc0e6c1a329`.
The actual Content producer advanced its work cursor for a real
Book creation. Both native Book anchor readers carried continuity
across that event. Both refused the same payload with a foreign
home route, and the current withdrawal still retired the anchor.
The first focused command used Bun's five-second default and
timed out while preparing the isolated fixture. The rerun set
the native test timeout to 90 seconds and completed in 37.50 seconds.
The mounted HTTP receipt above is the instrumented control.
The patch has no new mixed A score.

```sh
bash .temp/neon-performance-audit/neon-direct-batch/book-source-home-diagnostic/run.sh aea717c94bf41
bash .temp/neon-performance-audit/neon-direct-batch/book-source-home-diagnostic/review-run.sh 79cc0e6c1a329
```

[Mounted HTTP result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-source-home-diagnostic/tests.log) ·
[Exact refused outbox interval](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-source-home-diagnostic/anchor-suffix.jsonl) ·
[Focused native result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-source-home-diagnostic/review-tests.log) ·
[Initial fixture timeout](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-source-home-diagnostic/review-timeout.log)

### Distinguish the retained Book rank FINAL refusals

The composed A receipt at `8413080026903` attributed all 44
continuation restarts to one stock rank FINAL outcome. The two
requests had a median client gap of zero milliseconds. At most
2.20 complete journeys/s could have been recovered in that offer
even if every observed restart had succeeded.

`607fd0a98d35b` reports the first unproved rank window, parent
coverage or keyword identity through the existing Discovery serving
observer. It still runs one named SQL submission with the same
read-only snapshot and rejects before disclosure if any proof fails.
It checks the keyword only when the rank and read-only coverage are
available. The focused suite passed 15 cases with 112 assertions,
including the three independent refusals and unchanged successful use.

The earlier matched A control priced allocation through rank at
314.45 permit-ms per exact first page and presentation through FINAL
at 257.76. Removing both would leave 119.24. At that control's
yield, a replacement would have to remove about 83.56% of those two
phases together to reach 213.33 ms per first page before pricing the
rest of the mixed workload. The detached reuse trial qualified only
7 of 36 native reader comparisons and disclosed 3 replies. The saved
native counterexample reversed two Books by refreshing only ineligible
documents on the same physical index. Credit a new reusable cut only
after it proves the current scorer and prices the complete journey,
including misses, current Access, withdrawal and cursor custody.

C `mxga64oi-42e10a96` ran the selected mounted Book journey on
`607fd0a98d35b` with verified PostgreSQL durability and both
publication families. The 427 assertions proved that an exact
continuation executed the revised native FINAL statement. The
journey also reached linked Detail, replay, rebuild and withdrawal.
The scoped fixture drives the three distinct refusal outcomes. The
mounted journey did not provide a mixed-load refusal distribution.
Preparation took 161.179 seconds, including 116.084 seconds of pressure
and healthy dwell. The run reused all 2,523 SQL analyses. The full
command took 366.798 seconds with zero reruns.

```sh
bun scripts/remote-check.ts --allowed-hosts c --bind-source --estimate-ms 355000 --max-ms 900000 . -- \
  env KERNEL_CHECK_DURABLE_DATABASE=1 KERNEL_CHECK_CONCURRENCY=1 bun run --cwd services/kernel check --tests-only \
  test/search/book-word-filter-http.test.ts -- --test-name-pattern '^ordinary Book filter HTTP'
```

[Focused checks](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/stock-final-refusals/unit.log) ·
[C durable continuation and FINAL](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/stock-final-refusals/durable-c.log) ·
[Matched phase attribution](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/first-book-shared-snapshot/paired-a/control-stage-grade.json) ·
[Detached reuse comparison](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-pit-reader/pair-comparison.json) ·
[Physical scoring counterexample](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/book-pit-reader/native-final.log)

### Carry applicable facet previews in the Search response

`2a8558797c988` sends the Web application's existing cursor-free
facet operands with eligible Search requests. After admitting the
page, Kernel chooses up to eight properties using the native
applicability result, then runs the existing facet executor under
the current advanced Search gate and scope. The page carries
the facet result or the original problem and retry value.
The Search and kind cursors bind the original Search request.
The ordinary explicit facet operation serves subsequent facet
pages and the existing deferred Book overlay.

The mounted Kernel routes passed four tests and 324 assertions.
They covered native applicability, order and languages, the
advanced-gate refusal, retry timing, and sparse or exhausted
pages. The Web application passed eleven tests and 115 assertions,
including preview use across first and retained Search pages,
reader refusal and deferred facets. The client declarations
and OpenAPI document were regenerated.

B `mxg9he4l-ca5f1425` at `75ea387f89330` passed one native
Chromium case with 20 assertions. The durable fixture verified both
published aliases, exact native Subject and Discovery results, and the
direct advanced-facet 403. The existing 307 carried the query to the
Home header overlay. Chromium rendered both Books there. Its anonymous
Web path made exactly one `/v1/subjects:search` call and no standalone
`/v1/subjects:facets` call. This is the Web transport saving. The fixed
single-A capacity workload has no new measurement from this batch.

```sh
REYLO_CONFIG="$PWD/.temp/neon-performance-audit/neon-direct-batch/epoch-dirty-hot/analysis-offline/.reylo.yaml" \
  bun test --cwd services/kernel test/search/route-authorization-deadline.test.ts
bun test --cwd apps/web tests/search-application.test.ts
bun apps/web/scripts/focused.ts -- bun test apps/web/tests/native/search-stack.host.test.ts \
  --test-name-pattern 'native web stack default search returns its API-created matching books'
```

[Web application output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/merged-search-facets/web-unit.log) ·
[Generated client output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/merged-search-facets/client.log)

#### Place native checks by readiness and reusable inputs

The prepared browser batches passed an empty `DATABASE_URL` to request
owned PostgreSQL. The native stack started that database but treated the
empty setting as an external connection during SQL analysis selection.
The B browser run and C editor follow-up both logged an isolated live
analysis clone. `64eaf9b0e6b97` lets an empty setting take the existing
owned TCP cache path, which still verifies the derived schema and
toolchain. Nonempty external connections and socket-owned databases
retain their separate preparation. The selected authoring command
passed on B in 225.500 seconds with the correction. C used the earlier
source and stopped at browser launch after 554.325 seconds. The hosts
and final outcomes differ. B's retained output stops before the SQL
analysis verdict, so the timings do not isolate the cache's savings.

For the next Detail increment, one frozen B batch combines distinct-key
holder reads, queued same-key reads, current Related and Source withdrawal,
and redirects with causal anchors. The unchanged durable Create, Search
continuation, and dual-publication recovery assertions retain their prior
receipts. Select the next host with the native placement probe, which
evaluates and advances the recovery gate. A read-only pressure snapshot can
show a stale pause even after its healthy dwell has elapsed. The first
probe reached all three hosts and admitted A. B had entered recovery
during its already acquired run and C had started its healthy dwell.

Hold A for a decisive composed capacity comparison. The latest A run
spent 409.126 seconds in pressure and recovery waits despite a 4.609-second
dependency restore and a warm SQL analysis. Repeating a cold fixture and
that preparation for an isolated request-path change would answer less
than a single scoped native batch. Share the expensive setup across the
next compatible source increment and keep unrelated verification separate.

B run `mxg6u4u9-8830c37c` took about 403 seconds to start its
command. It analyzed all 2,523 SQL inputs, then reached the
360-second fixture startup deadline before exercising the
Search assertions. Editing a tracked receipt document in
the caller checkout also prevented formal source settlement.
The retry `mxg7fyzt-ae4206a8` used a separate detached checkout
at the same commit and reused all 2,523 SQL analyses. It
started after 396.694 seconds, including 351.008 in host-pressure
bands and 4.133 restoring dependencies. The supervisor stopped
the run on severe host pressure while the Web Worker started.
Both runs left the targeted HTTP assertions unreached.

C ran the independent cleanup case in parallel. Its dependency
artifact was a hit. Of 160.314 seconds preparing dependencies,
112.084 elapsed in host-pressure bands and 7.656 in artifact
restore. After the run published its verified SQL snapshot,
its compiler identity and schema digest matched the B Web fixture.
The exact snapshot covering 2,523 inputs transferred to the
available A host in 1,543,013 compressed bytes. The transfer
verified the content digest and published only the missing
cache entry. The standard runner still verifies the snapshot
and the destination's schema before using it.

A `mxg7yeyo-fc3cb9f7` used the transferred snapshot and
reanalyzed zero of 2,523 inputs. The focused runner also started
its generic Vite server, which the native fixture never uses.
The run exceeded its 8 GiB limit while compiling the fixture's
production Worker beside PostgreSQL, OpenSearch and the durable
worker. The existing host runner can prebuild that Worker
before starting the fixture. The following command uses those
serial phases and keeps the same mounted test at the same source.

```sh
NATIVE_WEB_BUNDLED_CLIENT=prebuild bun apps/web/scripts/check.ts --host \
  apps/web/tests/native/search-stack.host.test.ts \
  --test-name-pattern 'native web stack default search returns its API-created matching books'
```

The focused runner now recognizes this native Search fixture
as owning its Web server. The router check passed seven cases
and 52 assertions, including its existing shared-server cases.

A `mxg8h165-27e74764` ran the serial phases on `2a8558797c988`.
The slot wait was 1.751 seconds. Preparation took 468.880 seconds,
including 423.226 seconds in pressure bands and healthy dwell,
34.269 verifying source, and 4.754 restoring dependencies. The
production Worker built in 109.671 seconds before fixture startup.
The fixture reused all 2,523 SQL analyses. The Worker reached HTTP
readiness with 3.33 GiB charged to the command cgroup. The full
run touched its 8 GiB limit with no OOM kill.

The two fixture Creates returned 201. The test then stopped at
its 30-second Subject projection cutoff with `503 index_not_ready`.
The Subject generation was reconciled without its fenced publication
pass and the Subject alias still returned 404. The test never reached
the facet refusal, Discovery results or SSR request-count assertions.
`b730587ff20f8` waits for both native aliases within a shared bounded
fixture phase before the two exact result checks. B started the
follow-up using the Worker prebuild and its existing SQL snapshot.

B `mxg90dwz-5561ea00` took 348.045 seconds to prepare, with
312.444 in host pressure and dwell and 3.777 in dependency restore.
It built the Worker in 85.683 seconds, reused all 2,523 SQL analyses,
and reached both native aliases, both exact Book results, the native
advanced-facet 403 and the mixed result assertions. The old Web
expectation stopped at assertion 12. `/en/search` returned the
installed 307 redirect to the Home header overlay. The request-count
assertions were unreachable through the old server-rendered page.
`75ea387f89330` exercises that redirect and the overlay in the repo's
native Chromium fixture and reads the actual PostgreSQL durability
settings before writing. The previous Web runs used the check template
with all three durability settings off.

C `mxg99arn-37a288ca` passed 429 assertions in one selected native
Book test at `1654e6bee7315`. It covered exact first and retained
pages, linked Detail, Create and replay, generation rebuild and current
withdrawal. The command took 187.618 seconds after preparation of
91.838 seconds. This diagnostic used the fast check template.

C `mxg9i2s6-bbea54aa` passed 426 assertions with zero reruns on
`ea80ac0373d63`. It ran the same selected native test with both
publication families and verified `fsync`, `synchronous_commit`
and `full_page_writes` were on. It reused all 2,523 SQL analyses.
The host took 45.394 seconds to prepare and 367.349 seconds to
execute the full command. The exact test process took 309.962 seconds.
B's Web overlay validation ran independently of this native journey.

```sh
bun scripts/remote-check.ts --allowed-hosts c --bind-source --estimate-ms 380000 --max-ms 900000 . -- \
  env KERNEL_CHECK_DURABLE_DATABASE=1 KERNEL_CHECK_CONCURRENCY=1 bun run --cwd services/kernel check --tests-only \
  test/search/book-word-filter-http.test.ts -- --test-name-pattern '^ordinary Book filter HTTP'
```

The final B receipt recorded 2.197 seconds of slot wait and 404.871
seconds before the command. The command took 200.529 seconds and the
Worker build took 84.822 seconds. It reused all 2,523 SQL analyses.
Two SSH interruptions during preparation reattached to the same
physical run, whose recovered output contained the complete test result.

These receipts inform [placement of independent performance checks](../checks/evidence.md#placing-independent-performance-checks).

[Cold B output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/merged-search-facets/native-web.log) ·
[Warm B output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/merged-search-facets/native-web-warm.log) ·
[B preparation phases](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/merged-search-facets/b-warm-preparation.json) ·
[Verified C-to-A cache transfer](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/merged-search-facets/exact-analysis-transfer.jsonl) ·
[A focused-runner output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/merged-search-facets/native-web-a.log) ·
[Router checks](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/merged-search-facets/router-unit.log) ·
[A host-runner output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/merged-search-facets/native-web-a-prebuilt.log) ·
[B publication and redirect result](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/merged-search-facets/native-web-b-ready.log) ·
[B durable Chromium outcome](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/merged-search-facets/native-web-b-overlay.log) ·
[B physical preparation and completion](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/merged-search-facets/b-overlay-phase.jsonl) ·
[C combined diagnostic](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/merged-search-facets/c-book-composed.log) ·
[C durable mixed Search journey](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/merged-search-facets/c-book-durable.log) ·
[Database launcher checks](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/merged-search-facets/durability-launcher-unit.log)

#### Rehome the combined Create regression before execution

At `dc5cbde6c66df`, a three-host admission placed the combined
Kernel check on B `mxgccf56-ccf2049b`. All three configured hosts
answered. B had eight free ordinary slots and C had three at probe
time. The existing allocator favoured B by free slots. Once the
run acquired its slot, I/O pressure delayed preparation. A short
healthy dwell ended before release and the check never recorded
command start. The original caller exited on interrupt. An exact
cleanup reconciliation verified that its supervisor and command
group had stopped, with no remaining containers or run directory.

C `mxgciyc7-e0c1dfc5` received the original revision and command
after that cleanup. The exact source took 7.425 seconds to
transfer and 0.450 seconds to acquire a slot on C. B took 26.531
and 4.863 seconds respectively for the same steps. The two
attempts share a test selection. The abandoned attempt had no
assertions to repeat. The B allocation and cleanup consumed
about 299 seconds. C prepared in 110.327 seconds, including
64.049 in host pressure or dwell, 32.234 verifying source and
7.550 restoring the dependency artifact. These phases favour
explicit placement using recent preparation and live pressure
before using slot count as a tie-breaker.

[B preparation log](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-scoped-seal/native.log) ·
[B verified cleanup](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-scoped-seal/b-cleanup.json) ·
[Pressure observations](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-scoped-seal/readiness.jsonl) ·
[C preparation and assertions](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/neon-direct-batch/book-scoped-seal/c-native.log)
