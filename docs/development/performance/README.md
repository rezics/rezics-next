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

Correct ranked Search and durable Create take engineering priority. Full public Detail remains a regression requirement in the three-route run. The sealed A mix returned 202.15 exact Details, 11.90 correct Searches and 4.75 durable Creates per second. In a separate private run, the Detail candidate delivered 794.4 exact responses/s at 800 offered with a 170.9 ms all-offered p95. Its local capacity result and the A mixed counts have different denominators. [A mixed receipt](../../../.temp/latency-goal/strict-1000-full-detail/mixed-score.json) · [Complete public Detail](public-detail-batching.md)

The integrated reader pair is `bb02b43c6d7` and `817ed3e906d`. Both release archives install from the same lockfile and pass the ordinary Subject recovery unit suite. Upgrading a copy of the original catalogue preserves every Subject and Fact row. Despite identical migration version sets, the upgraded catalogue and clean release differ in a PostgreSQL function definition because a newly added migration precedes an already-applied replacement. That fixture is excluded from release throughput claims. [Exact commits, native evidence and qualification decision](../../../.temp/handoffs/serving-acceptance-2026-11-30/mixed-input/release-integration/decision.md)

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
