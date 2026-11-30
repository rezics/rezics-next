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
| [Single-host work bounds](single-a-work-bounds.md)             | Exact sparse top-k, selective postings, equal-score buckets and their cost alongside writes and publication |
| [Executable single-A model](single-a-executable-model.md)      | Reproduce a conditional 750/150/100 operating point, its publication cycle and the first native rejection thresholds |
| [Detail invalidation under Book Create](subject-detail-invalidation.md) | Determine which old payloads can survive a write and where source validation exhausts the single device |
| [Current Source metadata in public Detail](subject-detail-hydration.md) | Reproduce the mixed design with its third independent read, compare warm and cold service, and test the complete public response |
| [External engineering precedents](engineering-precedents.md)    | Transferable mechanisms, limits, and focused rejection tests against the single-A workload                 |
| [PostgreSQL qualification](postgres-qualification.md)          | Stable-version comparison and evidence-led resource tuning without changing durability                 |
| [OpenSearch qualification](opensearch-qualification.md)          | Version-only comparisons, version-native CJK and ranking, index cutover and rollback                             |
| [Search, authorization and read paths](read-paths.md)          | Repeated disclosure and hydration, overly broad invalidation, dependency lineage, Realm and Reader        |
| [Public pagination](public-pagination.md)                      | Visited page numbers, one optional successor, and exact counts and jumps for a published catalogue        |
| [Batching public Detail reads](public-detail-batching.md)      | Group different eligible originals at a fresh native read and price the CPU saving against queue time    |
| [Transactions and Web critical paths](transactions-and-web.md) | Identity-birth stripe collisions, commit amplification, synchronous writes on Home, navigation waterfalls |
| [Indexing, relays and fanout](indexing-and-relays.md)          | Grant and connection occupancy, phantom pending work, cross-home bulk I/O, large reverse dependencies     |

## Order of work

1. Run independent investigations in parallel when they have distinct owners and measurable mechanisms. Do not
   queue every product improvement behind the same load test.
2. For each mechanism, identify the exact payload or state transition, unit of useful work, dominant occupied
   resource and condition under which the cost grows. Record the source revision, status and a falsifier first.
   For structural changes, compare first-party engineering evidence and state what transfers and what does not.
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

## Revising the model

Keep the single-A inverse resource model, its measured baselines, and its correctness and growth contracts as
the working model. When a candidate misses, replace only the affected route/stage demand, workload assumption
or resource limit with matched evidence. Recompute the shared CPU, permits, sessions, storage and publication
inequalities, including work shifted to other paths or workers. If the remaining region is nonempty, choose
the smallest structural change that can reach it and retest. A rejected read shortcut does not invalidate
the model used to reject it. Revisit the model's structure only when evidence disproves a foundational
assumption (such as the dependency bound or publication semantics); retain the prior decision and its scope.

## Coverage still open

This pass examined the current front-door Detail/Search/Create mix, ordinary index publication and several
Realm/Reader/Web paths. It does not certify every runtime surface. Use the existing Goal and historical cost audit
to nominate independent follow-up cases for feed continuation, deep/empty/deny paths, Library, ratings and comments,
Commerce, imports, erasure and rebuilds. Apply the same workload expansion and resource accounting before claiming
a new root cause or adopting another system's design. Keep complex Query and cold publication acceptance explicit;
a ready-index plain-title pass does not cover them.
