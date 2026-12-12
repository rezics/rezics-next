# Runtime performance: architecture and evidence

This is the cross-module investigation record for the first-public capacity goal. It connects measured failures to
the code and resource that can cause them. It does not replace the [Performance Goal](../../goals/performance.md),
the [Kernel performance contract](../../../services/kernel/performance-contract.md), or owner rules for authority,
consistency and growth. The [historical cost audit](../../research/performance-cost-audit.md) inventories broader
logical growth; its baseline counts are not current runtime measurements.

## Modules

| Read when investigating                                        | Evidence and next decision                                                                                |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| [Journey status](journey-status.md) | Find each of the 17 product and capacity decisions, the latest measured harm and the next acceptance evidence |
| [Model decisions](decision-model.md) | Compare forecasts with measured A visits, price a freshness window and reject changes that cannot close the gap. |
| [Unified capacity model](unified-capacity.md) | Price shared visits, compare the three A offers and reject designs outside the resource budget |
| [Shared Subject journeys](shared-subject-journeys.md) | Direct entry before adoption, community reuse, forum and reaction pressure, reading, withdrawal and capacity controls |
| [Capacity and measurement](capacity.md)                        | CPU and admission budgets, stage accounting, load shaping, paired acceptance                              |
| [Feasible serving design](feasible-design.md)                  | Work backwards from the capacity target to admissible per-operation resource demand and owner proofs      |
| [Serving design derivation](serving-design-derivation.md)      | Compare native set reads and materialized proofs, including tails, burst, maintenance and crash recovery   |
| [Engineering precedents](engineering-precedents.md) | Which measured costs the published approaches can remove and how to test the transfer |
| [OpenSearch qualification](opensearch-qualification.md) | Historical engine pins, analyzer compatibility and measurement scope |
| [PostgreSQL qualification](postgres-qualification.md)          | Stable-version verification and measured database tuning                                                  |
| [Single-host work bounds](single-a-work-bounds.md)             | Exact sparse top-k, selective postings, equal-score buckets and their cost alongside writes and publication |
| [Executable single-A model](single-a-executable-model.md)      | Reproduce a conditional 750/150/100 operating point, its publication cycle and the first native rejection thresholds |
| [Detail invalidation under Book Create](subject-detail-invalidation.md) | Determine which old payloads can survive a write and where source validation exhausts the single device |
| [Current Source metadata in public Detail](subject-detail-hydration.md) | Reproduce the mixed design with its third independent read, compare warm and cold service, and test the complete public response |
| [Search, authorization and read paths](read-paths.md)          | Repeated disclosure and hydration, overly broad invalidation, dependency lineage, Realm and Reader        |
| [Public pagination](public-pagination.md)                      | Visited page numbers, one optional successor, and exact counts and jumps for a published catalogue        |
| [Batching public Detail reads](public-detail-batching.md)      | Group different eligible originals at a fresh native read and price the CPU saving against queue time    |
| [Transactions and Web critical paths](transactions-and-web.md) | Identity-birth stripe collisions, commit amplification, synchronous writes on Home, navigation waterfalls |
| [Indexing, relays and fanout](indexing-and-relays.md)          | Grant and connection occupancy, phantom pending work, cross-home bulk I/O, large reverse dependencies     |

## Single-A qualification priority

Correct ranked Search and durable Create take engineering priority. Two registered single-A runs offered the same 750/150/100 mix for 20 seconds. On November 27 at 18:25 UTC the earlier run returned 202.15 exact Details, 11.90 Searches matching the frozen rank reference and 4.75 accepted Creates/s (218.80 total). On November 28 at 00:32 UTC the later run returned 77.80, 3.10 and 1.05/s (81.95 total). The mixed driver and full-Detail oracle were byte-identical. Four HTTP processes in the first run and one in the second shared the same configured total of 32 permits and 40 data sessions. Their code and fixture incarnations were not a controlled pair. The Search driver compared each response to the pre-run order. Neither window established that this order stayed correct throughout publication, or verified the required per-Book lag for both lanes. [Rank evidence during publication](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/release-integration/rank-reference-origin/release-verifier.md#rank-stability-while-new-books-publish) [Replayed results, clocks and launcher evidence](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/joint-grade/README.md)

In a separate private run the Detail candidate delivered 794.4 exact responses/s at 800 offered with a 170.9 ms all-offered p95. Against a populated 861-migration catalogue, both the reference and reader-only candidate have now also returned 111/111 identical complete Detail responses through the normal public handler, covering 72 original and 39 additional outputs. This supplies a correctness comparison, with no single-A performance credit. [Paired full responses](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/p4-public-detail/pair-receipt.json) · [Local Detail rate](public-detail-batching.md)

The private treatment and control now share one Kernel database schema. Use control `f8069b643e73`, reader and publisher `b599e23bb09d`, and diagnostic Book arm `3a9f39f73a17`. The Book comparison changes six application files over the aligned reader. The two previous controls had the same application code but lacked the Book functions. Clone one published population for each arm. [Exact revisions and substitution checks](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/release-integration/schema-aligned-418bb/decision.md)

A previous upgrade of the historical catalogue produced a different role-index function from the clean release despite matching migration sets and preserved Subject and Fact rows. That fixture remains excluded. [Measured catalogue difference](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/release-integration/decision.md)

A prospective 20-second paired input now fixes all 20,000 arrival ordinals, including 2,000 distinct Book Create keys, their request bodies and actor indices. The 72 query oracles have 112 ordered occurrences and 111 distinct identities matching the 72 original and 39 additional Detail bodies. A complete run still needs identical restored state for the two arms, equivalent actor ordering and normal publisher readiness on that exact state. Actual dispatch times remain observations. [Input audit](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/p4-public-detail/input-manifest.json) · [Paired Create schedule](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/p4-public-detail/create-schedule/manifest.json)

## Order of work

1. Run independent investigations in parallel when they have distinct owners and measurable mechanisms. Do not
   queue every product improvement behind the same load test.
2. For each mechanism, identify the exact payload or state transition, unit of useful work, dominant occupied
   resource and condition under which the cost grows. Record the source revision, status and a falsifier first.
3. Prioritize Search disclosure/read dependencies, ordinary index service cost and Create lock custody in parallel.
   Take public UI waterfall changes independently where the owner boundary is clear. Expand Home's durable-window
   change only after its consistency and crash contract can be maintained.
4. Establish native equivalence or a reproducible counterexample on the smallest relevant boundary. Then run a
   short paired comparison under equal admission and fixture conditions. Reserve full mixed acceptance for
   candidates which clear both steps.
5. Record negative results here with the same status as positive ones. Keep policies, algorithms and executable
   checks with their owners; link back rather than keeping another copy of an owner contract.

Use **source-proved** for a reachable code mechanism, **measured** for a specified observation, **rejected** for a
candidate that missed its gate, and **candidate** for proposals or unmerged work. A commit or a microbenchmark does
not establish deployment, site-wide capacity, or exact causal share in a mixed run.

The current evidence supports multiple causes: repeated read work, external waits coupled to finite index grants,
and serialized durable writes. It does not support a wholesale Access replacement. Invalidating less is desirable
only when a strict read still proves all the data that determines its public result, including relevant negatives.

## December performance audit intake

The audit reviewed `40d15c0ea0adf`. The follow-up starts from the published merge `51ee6a110ad05`, which brings in
Book performance work through `33f1be2ddc4f4`. Minimize analysis tokens by using the owner entry point and the smallest
existing native control that can disprove each diagnosis. Use the existing correct-result and freshness workload
for throughput qualification after the focused checks pass.

| Mechanism | Evidence and next decision |
| --- | --- |
| Create role-frontier contention | The existing held-transaction control blocked independent homes on the native role subject frontier. Deferring a future grant's frontier bump let independent homes commit while the control stayed open, and same-home protection held. Due promotion batched 14 writes into two with the same resulting state. Use the existing [Create controls](transactions-and-web.md#future-role-grants-and-cross-home-book-creation). Price mixed demand and retry causes separately. |
| Admission and contention retries | The merged code includes the configured queue limit and Book Create's reserved return during backoff. The normal [Detail HTTP regression](read-paths.md#subject-detail-admission) observes one admission after sharing Access preparation. Compare listener topologies on the same binary, fixtures and aggregate caps before attributing a gain to additional processes. See [capacity](capacity.md#why-the-later-full-mixed-window-refused-work). |
| Search and Home protocol work | Measure statements, checkout and main-thread cost for ready, retained, filtered and empty pages separately. The [relation publication evidence](relationship-search.md#what-the-public-input-actually-contains) shows that conservative overflow can leave a Book tag with zero pruning while text and numeric conditions still prune. The relation builder can append disclosed statements after initializing an empty list. Preserve ranking, continuation and the independent FINAL proof. See [read paths](read-paths.md). |
| Ordinary publication | The merged runner configures Subject transport parking and Discovery folds writer maintenance notices into checkpoints. Verify real transport occupancy, exact settlement and publication age together. Price cold generation separately. Keep the two independently owned receipts in the accounting. See [indexing and relays](indexing-and-relays.md). |
| Web and Reader | The global Subject subview drops the reader round trip. Board coverage retains reader identity. Realm Home already closes on selected heads. The mounted Content Part-path route groups chapter ancestry into one exact read. Native revision/disclosure and Web call-count checks passed. Compare full latency and checkout occupancy at depth. See [Web critical paths](transactions-and-web.md) and [Reader ancestry](reader-ancestry.md). |
| Physical scale and other modules | Three redundant indexes were removed after comparing live PostgreSQL definitions. Pin the logical mix, resident footprint, storage growth, shard fanout and maintenance before sizing. Reuse the [audit inventory](../../research/universal-scalability-audit.md) as a queue, then verify the current source and native growth per owner. |

The audit's projected multipliers remain hypotheses. Use the same admitted workload in both arms and require correct
bodies, ordered results, durable replay, and bounded publication lag before crediting a system-wide gain.
The [side-effect decision record](audit-side-effects.md) specifies replacements and falsifiers for the shortcuts
that change existing proof, custody or continuation work.

The native Book candidate control observed one SQL command per warm relation-release read, down from three.
Both observations still read the live head. An uncached release body retains a separate consistent snapshot,
and a caller holding a Semantic snapshot retains that snapshot. [Native regression](../../../services/kernel/test/semantic/book-card-publication-store.test.ts) ·
[Post-merge A results](capacity.md#post-merge-mixed-diagnostic)

The merged Document pipeline bounds the expanded table before allocating a dense map. The table and public contract
suites passed ten cases, including overflow caused by spans and valid rows fully covered by an earlier span.
Mounted full History caps selected revision bodies at 2 MiB of canonical bytes before enrichment. An exact
maximum-sized body still fits, and native controls cover hidden raw keys, ordered continuation and refusal
when the source changes. The retained body limit is independent of peak process allocation.
[Document preflight](../../../packages/document/src/snapshot.ts) · [Native History control](../../../services/kernel/test/content/history-body-budget.test.ts)

An empty signed Follow overlay observes the acting account and its home in one statement per snapshot, keeping
the opening and closing proofs. Terminal Search's OpenSearch profile also supplies the iterator-step admission test. Evaluate a
replacement counter against that same rejection boundary before disabling profiling on these routes.
[Follow overlay](../../../services/kernel/src/library/follow-discovery.ts) ·
[Terminal Search admission](../../../services/kernel/src/search/terminal-discovery-window.ts)

### Proposal disposition

| Audit proposals | Disposition and acceptance |
| --- | --- |
| P0-1 and P0-3, HTTP replicas, ingress budgets and bearer admission | The per-lane FIFO removes queue scans and retains shared caps and existing bearer displacement. The matched A pair improved Search and Create completions in the two-listener arm while losing 6.9% in total. Keep topology and admission policy open until a candidate improves joint outcomes. [Matched A results](capacity.md#matched-listener-topology-diagnostic) |
| P0-2 and P0-8, Detail and Search read amplification | Detail admission, same-snapshot reuse of the exact active base release, and the warm live release observer have native regressions. Database and Access share the owning application deadline alarm. Standalone warm Global Definition heads use one native exchange with local timeout restoration and exact checkout settlement. Metered statements retain per-reply work admission. [Deadline evidence](audit-side-effects.md#share-application-alarms-within-the-owning-database-lease) |
| P0-4 and P0-5, route-zero Access contention and command retry | Future-grant deferral and due-promotion batching have native controls. The initial ballot interval now uses the Access initialization row, with the same due work. Retries use the actual home, with an independent cross-home mounted control. [Retry evidence](audit-side-effects.md#admit-retries-on-their-actual-home) · [Standing authority evidence](audit-side-effects.md#derive-the-standing-ballot-role-from-the-exact-resource) |
| P0-6 and P0-11, publication contention and transport | Subject transport parking, maintenance-notice folding and prepared-only Discovery dispatch are implemented. The latter passed malformed and partial replies in a native pair. Combining the physical corpora failed an exact ranking control. Price further shared work on both visibility receipts, backlog age and cold rebuild. [Publication evidence](indexing-and-relays.md#close-ordinary-book-copies-under-the-current-index-allocation) |
| P0-7, P0-9 and P0-10, Search and Home retention, filtering and CPU | Calendar Search shares its opening mapping and UUID checks. Guarded Book queries can prune certified positive keyword misses while retaining legacy and withheld copies. Native rank order, continuation and restoration passed. The receiver now proves exclusions against a bounded title stream. Guarded continuations restart if a tag merge changes their singleton identity proof. Fresh Catalogue text reuses exact-incarnation analyzer fingerprints. Opt-in shared ordered Home produced equal pages with lower serving cost in a mounted pair. Loaded renewal, topology, and other retention shapes stay open. [Home evidence](read-paths.md#shared-ordered-view-for-anonymous-home) |
| P1-1 and P1-2, durable Book writes and cold enrollment | Multi-label writes group the original canonical change signals. Ordinary Book birth seeds the final canonical name and retains exact erasure, receipt and generation evidence. Subject certified a mounted 33-key cold cut. Discovery combines empty checkpoints on the cold path. Dense rebuild and further erasure work remain open. [Birth and cold coverage](audit-side-effects.md#keep-book-birth-atomic-and-make-its-effects-explicit) [Native label comparison](transactions-and-web.md#create-long-shared-exclusive-sections) |
| P1-3, physical scaling and public response reuse | Redundant index removal is implemented. Fact erasure uses the logical store on physical leaves and route ranges that allow pruning within a home. Partition activation, OpenSearch shard and mapping changes, and version-keyed HTTP responses need separate scale, rebuild and immediate-revocation controls. [Fact evidence](audit-side-effects.md#preserve-logical-ownership-when-physically-partitioning) |
| P1-4 and P1-5, Web and other owners | Reader uses one exact Part path. Global and Realm Subject subviews each remove one BFF round trip, with their distinct reader and redirect paths retained. Web starts release retrieval alongside eligible Book Search. Same-process Messaging commits wake the admitted recipients. Full History pages selected bodies by bytes. Space-only homes use two Space row reads instead of four. Definition bodies are bounded, and Global Detail uses the effective release it already validated. Library export no longer repeats three native operations at page close. Remaining facet work, Web startup and unmeasured module bounds remain open. [Definitions evidence](audit-side-effects.md#keep-definition-bodies-bounded-and-observe-committed-lineage) · [Library evidence](audit-side-effects.md#reuse-locked-library-export-capture-and-recheck-time) |

## Coverage still open

This pass examined the current front-door Detail/Search/Create mix, ordinary index publication and several
Realm/Reader/Web paths. It does not certify every runtime surface. Use the existing Goal and historical cost audit
to nominate independent follow-up cases for feed continuation, deep/empty/deny paths, Library, ratings and comments,
Commerce, imports, erasure and rebuilds. Apply the same workload expansion and resource accounting before claiming
a new root cause or adopting another system's design. Keep complex Query and cold publication acceptance explicit;
a ready-index plain-title pass does not cover them.
