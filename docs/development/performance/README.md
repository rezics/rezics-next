# Runtime performance: architecture and evidence

This is the cross-module investigation record for the first-public capacity goal. It connects measured failures to
the code and resource that can cause them. It does not replace the [Performance Goal](../../goals/performance.md),
the [Kernel performance contract](../../../services/kernel/performance-contract.md), or owner rules for authority,
consistency and growth. The [historical cost audit](../../research/performance-cost-audit.md) inventories broader
logical growth; its baseline counts are not current runtime measurements.

## Modules

| Read when investigating                                        | Evidence and next decision                                                                                |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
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

## Coverage still open

This pass examined the current front-door Detail/Search/Create mix, ordinary index publication and several
Realm/Reader/Web paths. It does not certify every runtime surface. Use the existing Goal and historical cost audit
to nominate independent follow-up cases for feed continuation, deep/empty/deny paths, Library, ratings and comments,
Commerce, imports, erasure and rebuilds. Apply the same workload expansion and resource accounting before claiming
a new root cause or adopting another system's design. Keep complex Query and cold publication acceptance explicit;
a ready-index plain-title pass does not cover them.
