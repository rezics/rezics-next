# External engineering precedents for single-A capacity

[Acceptance](../../goals/performance.md#acceptance) · [Resource model](serving-design-derivation.md)

For each structural performance candidate, verify the relevant first-party engineering sources, identify which
local operation the design removes, price what it adds, and state the cheapest native check that would reject it.
A published result is not a Rezics cost estimate. Keep the single-A workload (750 exact Detail, 150 ranked Search,
100 durable Create per second, ordinary publication and no warm shared edge-cache credit) unchanged.

## Search: skip only candidates that cannot change the answer

Open Library uses a Solr work index for ordinary catalogue search and lets callers
project the fields they need. Its maintainers traced some large responses to
rarely used list fields and narrowed the default projection. The index updater
consumes change logs on a separate schedule. Its guide gives an approximately
one-minute visibility expectation, and the public API publishes per-client limits
of one or three requests per second. Those limits describe permitted demand.
[Search API](https://openlibrary.org/dev/docs/api/search) ·
[Projection change](https://blog.openlibrary.org/2025/01/16/api-search-json-performance-tuning/) ·
[Index updater](https://docs.openlibrary.org/advanced/solr.html#expected-behavior-and-timings) ·
[API limits](https://openlibrary.org/developers/api#rate-limits)

Stanford SearchWorks publishes application page-load time and catalogue index
response time as separate series. Use the same distinction in REZICS. Track
time to the first usable filtered results, the next page and the readable detail
alongside index and owner-query time. Compare throughput on REZICS with the same
traffic, exact ranking and current-visibility contracts in both arms.
[Stanford Libraries status](https://library-status.stanford.edu/)

[Lucene block-max MAXSCORE](https://www.elastic.co/search-labs/blog/more-skipping-with-bm-maxscore) skips
blocks that cannot beat the current threshold under the scoring function. [Meta Dragon](https://engineering.fb.com/2016/03/18/data-infrastructure/dragon-a-distributed-graph-query-engine/)
indexes selected relationship constraints and orderings rather than loading large neighbor sets at the Web tier.

First check whether our actual query already gets Lucene's pruning. For an admitted query family, use a conservative
bound and an indexed necessary eligibility condition at the same scored view, then fetch display fields in a set
for only the remaining candidates. Compare examined hits, hydrated candidates, and CPU/permit-time for START/FINAL.
An index score bound proves neither live permissions nor counts, related-side negative predicates, whole-query FINAL,
or the frontier under ties. Keep the exact current-owner path when the proof is incomplete. Include sparse eligibility,
a revoked winner, a newly eligible predecessor, ties, counts, and depleted/deep pages. No arbitrary candidate cap
or moving all the same work into PostgreSQL.

### Decision: reduce work across the search boundary, not just inside Lucene

The historical Search attribution was 138.53 CPU-ms per correct response: HTTP 50.28, authorization 0.57,
PostgreSQL 49.02 and OpenSearch 38.66. Making the engine free would still cost 99.87 CPU-ms per response,
or 14.98 cores at 150/s. That exceeds A's 12-core quota before any other route. The illustrative shared
allocation in the [serving derivation](serving-design-derivation.md) is 18 CPU-ms for Search, so it calls
for roughly 87% total reduction from that historical shape, not a micro-optimization to one engine.

Use [OpenSearch filter context](https://docs.opensearch.org/latest/query-dsl/query-filter-context/) for
exact eligibility conditions only when they are valid for the scored view, before ranking; keep the score
definition and tie order. [Google Zanzibar](https://www.usenix.org/system/files/atc19-pang.pdf) describes
building access-controlled search indexes and bounding the staleness of access decisions. The transferable
idea is to separate indexed eligibility work from authoritative freshness, not to assume a stale summary
can authorize or exclude a hit. A stale negative can drop a newly eligible winner just as a stale positive
can admit the wrong result. A fixed oversampling cap cannot guarantee exactness under sparse eligibility:
put all accepted items below the cap. Even if a larger cap often works, it is not a scale bound.

Do not count the removal of exact totals as a new win. The current ordered public filter collector already
uses `track_total_hits: 1`; the terminal Discovery window uses a bounded threshold for an exhaustion check.
The latter also consumes profile iterator counts for a work allowance; [OpenSearch profiling](https://docs.opensearch.org/latest/api-reference/search-apis/profile/)
has overhead, but turning it off is not an equivalent change. Before proposing a change, compare an archived
eligible path's candidate, hydration and response costs; keep engine diagnostics separate from end-to-end
CPU. Prefer a plan that removes both unnecessary candidate work and repeated application/database work;
measure revision/index-maintenance costs at 100 writes/s before applying it to single-A capacity. This is
a design discriminator, not a measured speedup or authorization to repeat a stopped experiment.

## Detail: reuse maintained factors, not stale response bytes

[F-IVM](https://arxiv.org/abs/1703.07484) and [DBToaster](https://arxiv.org/abs/1207.0137) maintain intermediates
for recurring joins; [Zanzibar](https://www.usenix.org/conference/atc19/presentation/pang) demonstrates ordering access
decisions relative to content updates, not permission to reuse stale Rezics authority. Compare the present batched
reader with small, revision-addressed per-Subject/release/locale contributions for display and relations. No
per-viewer materialization. Preserve authoritative authorization and exact fallbacks under stale/missing lineage.

At the target, compute 750 × observed CPU-ms saved per Detail (including misses and checks), minus change-rate ×
maintenance CPU-ms per change for each class, minus repairs/rebuilds. Require a positive net saving and separately
budget WAL/I/O, memory, and high-fanout edits. A hypothetical one-core maintenance allowance is 10 CPU-ms total
per change at 100 changes/s, before periodic overhead. Compare full payload and permissions, including move/revoke
and one high-fanout edit; grow unrelated history separately. Reject if the write side eats the saved CPU or a stale
response passes the live checks.

## Which changes invalidate a shared answer?

[TxCache](https://www.usenix.org/legacy/events/osdi10/tech/full_papers/Ports.pdf#page=6)
associates cached work with the lookup keys it read. A writer can invalidate
those keys at commit. Coarser tags can cover a whole range at the cost of
extra misses. Include the insertion of a previously absent fact. Tracking
only the records returned on the previous read misses that change.

In REZICS, distinguish a new matching original from a change to an existing
result. A new original can require a new First. The signed Next still owes
the current disclosure decision on its retained order. Reuse a proof only
when the present observation establishes that its complete dependencies
remain valid. An advisory notification can start or discard work.
[PostgreSQL listener registration](https://www.postgresql.org/docs/19/sql-listen.html)
has its own commit and concurrent start semantics. Silence from the listener
cannot certify that a live answer is still eligible.

The [Realm observer](../../../services/kernel/src/community/realm-discovery-dependencies.ts)
checks the last committed top-level writers of its authority partitions
against a retained [database snapshot](https://www.postgresql.org/docs/19/functions-info.html).
It includes transactions that were still running in that snapshot. A writer
with a smaller transaction ID can commit after a larger one. Other owners
need their own proof of coverage, including movement, loss and restoration.
Charge the production cost of invalidation, misses and first publication
against the avoided work on actual reader groups.

## Publication: release resources, then prove each item

[Debezium outbox](https://github.com/debezium/debezium/blob/main/documentation/modules/ROOT/pages/transformations/outbox-event-router.adoc)
illustrates transactional event capture and stable identities. [OpenSearch Bulk](https://docs.opensearch.org/latest/api-reference/document-apis/bulk/)
handles each action separately and distinguishes write response from refresh/search visibility. Do not add Kafka
for the pattern or treat HTTP 200 as exactly-once success.

Extend the existing outbox with exact pending intent, release grant/session before external waiting, and advance
only the eligible contiguous checkpoint for confirmed work in each lane. Keep visibility and live revoke checks
distinct. Kill after engine apply but before durable acknowledgment, inject one partial bulk failure, then replay.
A stale replay cannot overwrite a newer version/revocation. Measure effective batch size, retries, separately
confirmed generation/version, settled/s and oldest pending age. This is already the implementation line.

## Create: distinguish advisory blocking, SSI retries and durable commit

[PostgreSQL Serializable](https://www.postgresql.org/docs/current/transaction-iso.html) documents plan-dependent
predicate locks and retry amplification. Capture 40001 by attempt/plan alongside advisory wait and actual WAL flush;
compare same identity, different identity within same home, different homes sharing a stripe, and different stripes.
The archived sharded comparison lost correctly completed Creates/s; do not widen shards again without causal
evidence. Narrow the protected work or shared predicate only where the corresponding control identifies it. Do not
reduce isolation, disable synchronous durability, or split atomic receipt/provenance/outbox effects to pass.

## Fluree: borrow physical work reduction, not the latency

[Fluree's engine overview](https://github.com/fluree/db#performance) describes integer IDs, selective column
decompression, a cost-based planner, and fused scan/aggregate operators with generic fallback. For a hot local graph
operator, count ranges/candidates, decoded bytes, and temporary materializations, then test a covering range or
fused filtered operation against the generic plan with unchanged output on three scales. No storage replacement is
required for this test. [Fluree benchmark manifests](https://github.com/fluree/benchmark-db#other-benchmarks)
separate graph workload, protocol and revision; the 21.127B-triple WGPB run is not concurrent, authorized Rezics
Detail/Search/Create with background publication. Do not equate a graph-query geometric mean with mixed API
capacity, tails, or work per correct request.

## Which part of an original can be compiled?

[The Hekaton lookup experiment](https://www.microsoft.com/en-us/research/wp-content/uploads/2013/06/Hekaton-Sigmod2013-final.pdf#page=10)
measured compiled procedures over a different storage and concurrency engine. Work per call
changes the share spent entering the procedure and transaction. Grouping the old statements
still leaves the work of their individual plans, callbacks, constraints and index writes.
Measure the actual installed state and the decisions needed to produce it separately.
Keep independent current decisions and durable commit in the service price.

[DBToaster’s partial materialization](https://www.vldb.org/pvldb/vol5/p968_yanifahmad_vldb2012.pdf#page=6)
decomposes a query into reusable maintained inputs and a remaining evaluation.
For an original with an English label, keyword and word count, distinguish the local
assertions from the present disclosure of the keyword target and the current release.
Many pages and filters can use the same assertions. Neither the authority to show the
target today nor its present label follows from the original. Price each additional
maintained input on insert, correction, withdrawal, recovery and the cold read.
Measure the result on the whole affected population, including entries that do not
qualify for reuse.

## CPU scheduling and completion

[Breakwater](https://www.usenix.org/conference/osdi20/presentation/cho)
uses queueing delay to regulate RPC credits. [Caladan](https://www.usenix.org/conference/osdi20/presentation/fried)
measures interference between competing workloads and manages CPU placement.
They motivate measuring the runnable delay of the listener and database
backends separately. REZICS has durable cross-owner obligations. Declining
an arrival, forgetting a pending publisher or borrowing another home’s
receipt would change the measured service.

Use the [Linux scheduler statistics](https://docs.kernel.org/scheduler/sched-stats.html)
to separate CPU running time from waiting to run. A database sleeping on
a lock, a socket or WAL can be absent from both clocks. A fixed-work
reference helps detect changes in CPU price across experiments. Preserve
the physical creation cohort through drain and compare both orders in the
[creation experiments](creation-service.md#how-much-of-a-writers-wait-belongs-to-cpu-scheduling).
Use [PostgreSQL connection parameters](https://www.postgresql.org/docs/19/libpq-connect.html)
to select the local endpoint explicitly in the disposable transport
control and verify the actual client mix before interpreting a result.
