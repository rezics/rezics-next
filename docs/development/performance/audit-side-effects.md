# December audit: reducing the cost of required side effects

This decision record reviews the shortcuts in the December audit against `a3e74024cf766`. The owner contracts
and the [Performance Goal](../../goals/performance.md) govern acceptance. The mechanisms below are candidates.

The first implementation pass grouped the extra Subject signals for multi-label edits, joined the Follow
account and home point reads, admitted mixed Discovery pages once before signing, and dispatched prepared
Discovery Book writes without waiting for the rest of their intake group. The remaining birth change concerns
the first physical canonical-name update. The remaining Search and Home work concerns the independent owner
proof and durable population cut.
[Birth](transactions-and-web.md#create-long-shared-exclusive-sections) ·
[Follow](../../../services/kernel/src/library/README.md#collection-comparison-context-and-private-follow-discovery) ·
[Mixed Discovery](read-paths.md#published-population-reads-and-retained-continuations) ·
[Publication](indexing-and-relays.md#close-ordinary-book-copies-under-the-current-index-allocation)

## Keep Book birth atomic and make its effects explicit

**Start with a transaction-local registration pass.** In a newly created, account-authored Book, group only
duplicate deferred Subject erasure work whose complete owner keys, roles, delivery and origin coordinates agree.
Pass the grouped input through the existing registration and hold checks before COMMIT. Different artifacts,
roles or coordinates still produce independent logical work. The account ID can repeat across roles with different
meaning. Keep the indexed pending lookup and immutable Source evidence. Existing stock-born Books, imports and
later Terms edits use their current path until individually qualified. The captured one-label Book has 15 logical
locator and 15 Source obligations. Count registration calls separately from those durable records.

The first test must establish that normal Create actually repeats equal registration inputs. Compare one- and
two-label Books, an actor distinct from the operator, a later editor and a producer racing a held or closed erasure
fence. Compare the full pending and immutable record sets and replay or drain through the real worker. Drop this
candidate if there is no repeated work or it fails to reduce complete writer service and WAL. A storage experiment
already showed the tradeoff of one physical first image: the indexed current-row variant saved 144 bytes per fresh
key and added 621 bytes on the first work-state change. Charge its lifetime edits and preserve native transaction
evidence before revisiting that layout. A transaction pointer by itself would leave the owned artifact enumeration,
late delivery and completion proof to another path and provides no bound on that work.
[Create and physical storage evidence](transactions-and-web.md#one-stored-first-image-with-independent-current-and-history-reads) ·
[Semantic and Accounts erasure obligations](../../../services/kernel/src/semantic/account-erasure-contract.md)

**Replace the name-only heap UPDATE only after its owners can emit the same effects explicitly.** Use the native
label ordering on the exact prepared birth inputs, insert the final name with the Subject and compare it against
the real selected heads in the same transaction. At the original fact boundary, take the actual purge and identity
holds and emit the equivalent Kind Type, identity writer and dirty marker, title input and Search generation effects,
along with the exact deferred erasure registration still owed. The first version should retain observed invalidation
and generation semantics. An exact native birth proof can later discharge a purge probe if it excludes the
previously committed deletion required to acquire a receiving hold. Evaluate coalescing to one advance per command
separately with each reader. Require evidence that a change witness suffices and preserves ordering against the
writer. Terms edits, bulk imports and other unqualified mutations keep the generic fact-driven path.

Measure the original mounted Create and Terms commands with one and several labels, an unrelated home held open,
an actual held same-home anchor, rollback and a lost reply. Compare true hold-to-commit time, attempts, heap and
index writes, WAL, exact receipt/outbox, named output and acceptance by both Search publishers. The historical
trigger narrowing moved an actual Terms wait to revision insertion and raised successful Create p95 from 61.0 to
70.2 ms. Recreating every side-effect write behind a new API is worthwhile only if removing the heap UPDATE still
improves the full command. Fuse database round trips within the same transaction independently of that result.
[Native trigger comparison](transactions-and-web.md#create-long-shared-exclusive-sections) ·
[Canonical selection](../../../services/kernel/db/semantic/schema.sql#L6405) ·
[Native generation-count test](../../../services/kernel/test/semantic/record-source-set.test.ts#L171) ·
[Mounted writer](../../../services/kernel/src/semantic/subject.ts#L192)

## Derive the standing ballot role from the exact resource

Access can replace the physical default `active_accounts` row for the birth template with a resource-local default
and explicit temporal overrides. Derive eligibility inside the Access owner from the certified initialization of that
exact Subject, the active account and client scope, and the currently visible association for the Rating operation.
Preserve the two template actions (`set` and `read_own`), explicit grant, revocation and re-grant, prepared authority,
and what each permission review or role selector actually promises. Trusted creation can omit this template, so a
rule for every visible Subject would broaden authority. Retain ordered enumeration where a selector exposes it.
It can merge a seekable default population with keyed overrides, or the selector can retain the current physical
projection if no bounded equivalent is available. Candidate per-resource decisions must carry the resource's true
override revision and time window. Leave unrelated `active_accounts` grants under the existing mechanism.

First compare native point permissions and the mounted role view for ordinary authored, trusted and uninitialized
Subjects, revoked or expired authority, hidden and restored associations, and account revocation between prepare
and execute. Then repeat the held cross-home Create control and the same-home exclusion, inspecting current
frontier writes and actual SQLSTATE 40001s. Future-grant deferral already removes part of the hot path. Spend time
on changing enumeration only after prices show the remaining frontier or index maintenance warrants it.
[Birth authorization](../../../services/kernel/src/semantic/authorship.ts#L40) ·
[Role template](../../../services/kernel/src/access/resource-roles.json#L39) ·
[Native selector](../../../services/kernel/src/access/current-resource-roles.ts#L264) ·
[Existing frontier controls](transactions-and-web.md#future-role-grants-and-cross-home-book-creation)

The initial standing interval now lives on the certified Access initialization row independently of erasable
creator attribution. Exact revocation, re-grant and prepared batch checks passed through the native owners.
In 20 alternating PostgreSQL 19 initialization observations per arm, median plan WAL decreased from 1,527 to
392 bytes and from 12 to four records. Existing deferred due work and its route-zero version count stayed
equal. The standing permission formula's warm p50/p95 changed from 0.342/0.384 to 0.368/0.412 ms in its
40-observation arms. The isolated measurements price initialization and permission only.
[Access owner contract](../../../services/kernel/src/access/README.md) ·
[Mounted grant and ballot test](../../../services/kernel/test/access/initial-subject-ballot-role.test.ts)

## Move read work to the smallest provable boundary

**Search and Detail closing proof.** Assemble eligible data on one snapshot per actual owner, then close with a
fresh, keyed observation of the exact dependency set for that response. Begin with one supported public Book query
or one anonymous Detail shape. Reuse hydration only on equal witnesses. The closing read must cover newly
eligible and absent candidates, the actual physical reader cut and release, identity merges, security and Source
changes, and any account, viewer or foreign dependency selected by that shape. A generation UUID names an index
incarnation. A fixed repeatable-read snapshot cannot see a later reduction, and a returned-ID check misses changes
to omitted candidates. Keep the existing close for shapes without complete proof. Run the real held-response
takedown or merge, committed reduction plus ACK before FINAL, first insertion into a previously empty set, and
physical generation replacement. Require matching bodies or ranks, restart or refusal on relevant changes, and a
net saving including witness maintenance, fallback and retries. [Public-filter native controls](../../../services/kernel/src/search/public-filter-consumer-contract.md#native-feasibility-evidence-and-conditional-growth-measurement) ·
[Current cache dependency analysis](subject-detail-invalidation.md#bounded-source-protocol)

**Home and Search continuation.** Continue coalescing adjacent compatible durable transitions and preserve a paid
dispatch before its external effect. Home already demonstrated 1,000 to 760 or 761 serving WAL syncs in matched
runs by grouping plan with START, dispatch with its child and seal with FINAL. To remove per-page durable writes on
one public Home lane, publish an immutable, bounded ordered candidate view with an owner-managed lifetime.
The signed cursor names its logical generation, request shape and last consumed key. Retain current owner closure,
bounded expiry/recovery, the raw consumed prefix and independent exact visibility at response time. Start with a
stable sort and one lane. Check first page and continuation, actor/source withdrawal, concurrent new and hidden
items, duplicate cursors, worker death, and expiry. Measure foreground WAL and the cost and age of maintaining the
published view. Retained relevance, mutable filters and asynchronous prepared scopes need their existing custody
until they have an equivalent ordered cut. The current ordinary no-text name order can repeat or skip a row on
rename. A bounded publication limited to the front of the feed must expose its actual navigation limit.

The Semantic lane of anonymous unscoped Home without a rating question uses Book, Series and Edition in
native name, ID, kind and identity order.
On private OpenSearch 3.10.1 two reads against one shared Point in Time returned identical first windows and
identical continuations, with the original position for a renamed row and a missing name sorted last. The engine
returned the same Point in Time identifier. An insert and a rename were visible to a live query only. The Point
in Time was still readable after its nominal six-second lease and returned 404 after explicit physical retirement.
Use an absolute application cutoff and a worker-managed physical retirement receipt. Wire the qualified lane from
the Content Feed application and reuse current owner closure after Content enrichment. Test real raw omissions,
mid-flight withdrawal and zero PostgreSQL page writes before adopting the path.
[Feed entry](../../../services/kernel/src/content/application/feed.ts) ·
[Native Discovery feed adapter](../../../services/kernel/src/search/default-discovery.ts)

An explicit product alternative is a separate live browsing mode that restarts when its ordered view changes.
This trades continuation continuity for cheaper request handling. Bind the cursor to the live view epoch and
return a restart before any mixed-view results. Price restart frequency and repeated work under actual churn.
[Grouped Home measurements](read-paths.md#native-population-transactions-on-retained-pages) ·
[Raw feed cursor contract](../../feeds.md) ·
[Discovery query contract](../../../services/kernel/src/search/discovery-query.md)

**Public Detail body reuse.** Start with one genuinely anonymous representation. Cache only encoded body bytes,
keyed by representation and its complete owner dependency versions. Keep the existing fresh authorization, session
envelope and disclosure at the handoff for both 200 and 304. Invalidation notifications can evict retained bytes.
Authority comes from the owner's current proof, including missing keys and foreign Source changes. Prefer a cheap
fresh proof at existing cuts; add an atomic handoff guard only where the freshness contract requires one and count
its lock cost on both sides. The existing finite model has 57 stale replies using a header-only proof, 12 using only
present dependencies and zero with complete guarded proofs across 105 modeled schedules. The guarded arm falls
back 75 times. Verify on a native mounted route with same-Subject-version Source withdrawal/restoration, a paused
200/304 request, deployment replacement, and a listener missing invalidation events. Price writer overhead, cold
rebuilds, hit coverage and the complete response. [Owner-dependent proof and model](subject-detail-invalidation.md#bounded-source-protocol) ·
[Existing public HTML boundary](../../seo.md#public-html-cache)

## Share publication work while keeping logical settlement exact

Share an immutable authorized input projection, analyzer result or bounded transport/refresh wave wherever both
lanes consume the same exact inputs. Preserve per-item physical outcomes and each lane's independent receipt,
including its generation, version, original home and visibility proof. Settle only after that proof. A shared
physical document is a later candidate for common fields once mapping, scoring, readiness, rollback and erasure
are compatible across both paths. An engine version check orders writes to a document. Closing proof still needs
refresh visibility, generation ownership, and drainage by every custody holder. A kind filter over a combined
corpus can change scoring statistics for the same Subject query. First compare exact scores and orders on a fixed
Subject set after adding unrelated non-Subject documents with the same terms. Keep the physical layouts separate
if the combined corpus fails and there is no economical equivalent scoring design. The shipped mappings differ
in indexed document text, index sort and lane-specific fields. The existing guarded Book receiver also requires
one primary shard and no replica. Qualify reader execution separately before treating a multi-shard merge as
equivalent.

Test one ordinary Book birth with both live receivers, one lost bulk reply, partial success, refresh failure,
independent lag, rotation and hide/erasure after dispatch. Require either exact visibility and covering settlement
for both or durable pending work for the unproved side. Hold a previously authorized write past the engine's
delete-version retention window and require the native barrier to prevent resurrection, including during retirement.
Price true grant/session occupancy, ACK-to-visible time
and oldest backlog under sustained mixed arrivals. Include generation rebuild before sharing storage. A smaller
physical request count is insufficient if per-home occupancy or recovery costs increase.
[Existing parking and settlement](indexing-and-relays.md#close-ordinary-book-copies-under-the-current-index-allocation) ·
[Producer and retirement contract](../../../services/kernel/src/search/discovery-index.md#retirement) ·
[Delayed-write custody](../../search-index-erasure-plan.md#L213) ·
[Subject mapping](../../../services/kernel/db/search/indices/subjects.json) ·
[Discovery mapping](../../../services/kernel/db/search/indices/discovery.json)

## Smaller shortcuts and execution order

- Empty signed Follow can use a bounded account-and-home proof, shared only with an exact check at the same
  observation boundary. It owes no target query or Follow action check. Race account fencing or movement between
  observations. Terminal Search can replace `profile: true` with a bounded engine iterator counter with equivalent
  rejection. A common term that yields few returned hits still has to trigger the same work limit.
  [Follow closure](../../../services/kernel/src/library/follow-discovery.ts#L54) ·
  [Terminal iterator gate](../../../services/kernel/src/search/terminal-discovery-window.ts#L124)
- A shared database deadline still owes safe cancellation and pool cleanup, including an uncertain COMMIT.
  A batched rate reservation still owes the cross-replica request budget even when the admitted write rolls back.
  Try a checkout-owned timer and existing rollback/drain rules for the former, and credits atomically reserved
  from the native counter with no overspend across workers for the latter. Test timeout before and after native
  dispatch, healthy reuse after rollback, concurrent replicas and restart with unused credits. Charge any stricter
  effective rate from stranded credits before adopting it. [Database lifetime](../../../services/kernel/src/database/bounded-read-lifetime.ts#L163) ·
  [Native rate admission](../../../services/kernel/src/access/write-rate.ts#L36)
- First test equal deferred birth inputs alongside one narrow Search closing witness and measure the remaining
  role-frontier contention on exact source. Run an independent Home or publication probe where a ready native
  fixture isolates the cost. Share the matched mixed run only after a probe retains the relevant guarantee and
  removes actual work. Count correct outcomes, original-offer latency, failed attempts, maintenance and backlog
  separately. The first-public 750/150/100 stress workload is the immediate qualification. A 100× claim needs its
  own measured scale and resource envelope. [Workload scoring](../../goals/performance.md#workloads-and-scoring)
