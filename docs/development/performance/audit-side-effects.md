# December audit: reducing the cost of required side effects

This decision record reviews the shortcuts in the December audit against `a3e74024cf766`. The owner contracts
and the [Performance Goal](../../areas/performance.md) govern acceptance. The mechanisms below are candidates.

The first implementation pass grouped the extra Subject signals for multi-label edits, joined the Follow
account and home point reads, admitted mixed Discovery pages once before signing, and dispatched prepared
Discovery Book writes without waiting for the rest of their intake group. The Book birth path now inserts the canonical name with an exact native birth
proof. The remaining Search and Home work concerns the independent owner proof and durable population cut.
[Birth](transactions-and-web.md#create-long-shared-exclusive-sections) ·
[Follow](../../../services/kernel/src/library/README.md#collection-comparison-context-and-private-follow-discovery) ·
[Mixed Discovery](read-paths.md#published-population-reads-and-retained-continuations) ·
[Publication](indexing-and-relays.md#close-ordinary-book-copies-under-the-current-index-allocation)

## Decide which effects to keep, move, or replace

| Boundary | Required result | Implementation decision |
| --- | --- | --- |
| Create, receipt, and erasure | A successful command has a recoverable receipt, immutable Source and exact affected artifacts, with authorization and erasure ordered against commit. | Keep the originating facts and durable intent atomic. Write the final first image and batch exact duplicate registrations. Share storage only if distinct obligations are still enumerable and replayable. Test rollback, a lost reply, and erasure racing an in-flight writer. [Birth](#keep-book-birth-atomic-and-make-its-effects-explicit) |
| Access and rate admission | The exact resource, override, time and account decide authorization. Accepted attempts consume the declared cross-replica budget even if a later write rolls back. | Derive standing access from certified initialization and keyed overrides. Batch spends while retaining each request's scope, window and decision order. Price unused credit loss before reserving native credits. Test revocation across prepare and execute, concurrent replicas, retry and restart. [Standing role](#derive-the-standing-ballot-role-from-the-exact-resource) · [Rate](#smaller-shortcuts-and-execution-order) |
| Search and Detail | Current disclosure covers relevant Source and Access changes. Ranked Search also preserves result completeness and order, including previously absent or newly eligible candidates. | Share exact owner evidence at a common cut. Reuse immutable bodies separately from fresh disclosure. Replace repeated proof reads with a complete owner witness when both the positive and negative dependencies are covered. Test withdrawal, insertion, and physical generation replacement while serving. [Read cuts](#move-read-work-to-the-smallest-provable-boundary) |
| Home continuation and retirement | Signed continuation keeps its population and consumed position. Erasure fences new starts and proves existing native tasks and the physical reader are drained. | Publish an immutable order once and leave current disclosure per request. Share overlapping raw engine work only where the lock, post-lock live read, task identity and each request's budget still hold. Test expiry, later continuation, lost transport, and an already committed fence. [Home retirement probe](#home-retirement-admission) |
| Index publication and asynchronous repair | An acknowledged origin remains recoverable. Each receiving owner proves exact coverage and visibility, including removals. | Move receiver delivery and repair off the foreground after committing exact intent. Keep immediate owner disclosure at its current boundary. Share input and execution where supported. Retain per-receiver outcomes and replay unresolved items after ambiguous replies. Measure worker occupancy, oldest pending age and recovery with the foreground gain. [Publication](#share-publication-work-while-keeping-logical-settlement-exact) · [Cold coverage](#replace-empty-generation-work-with-certified-coverage) |

Prefer changing the physical mechanism when the product result and failure behavior still hold. A different
product result, such as a live feed that sometimes restarts, needs its own declared continuation contract and
acceptance. Prioritize ranked Search and durable Create on the pinned mixed workload. Qualify the Home
checkout candidate independently. [Historical capacity comparisons](README.md#historical-single-a-comparisons)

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

For ordinary authored Book Create, the initial INSERT now uses PostgreSQL's canonical order over the prepared
labels. At the first fact boundary, Semantic compares that name with the actual active heads and checks the
same-transaction Subject, create revision and immutable Source commit. It checks the native record purge holder,
then advances the existing Kind Type, identity, title-input and Search witnesses. The INSERT still registers
erasure. Imports, later Terms changes and failed birth comparisons still use the generic refresh.

Across 96 warmed alternating mounted PostgreSQL 19 comparisons, the paired median change was −0.430 ms
from native home lock through COMMIT, −0.260 ms for HTTP and −720 WAL bytes. The complete workloads,
including warm-up and two-label controls, observed 106 → 0 physical Subject updates. The first native p95 moved
from 21.347 to 26.109 ms. The independent 64-pair repeat moved from 26.829 to 18.576 ms. Both arms used the
same local non-fsync configuration. The latest native controls matched generations, outbox, replay, the 15
single-label and 19 two-label locator and immutable Source sets, and the real purge-hold refusal. Book card
delivery retained name updates and erasure handling. The Discovery publisher retained origin and settlement in
the controlled engine fixture.

In a separate mounted trace with one and two labels, the original INSERT and UPDATE enqueued exactly equal
Subject capture inputs, including origin, delivery coordinates and both roles. The candidate enqueued the INSERT
alone and produced the same native inventory. The full-command comparison measures their joint cost with the heap change. The actor and operator locators still
encode separately meaningful roles even for one Account. A possible future owner representation is one indexed
pending entry per exact artifact and Account, carrying an explicit role set and separate delivery evidence where
the roles differ. It must round-trip the full logical obligations and completion of each role while covering late
producer delivery and live hold checks. Benchmark that layout on initial write and first work-state change
before adopting it. A transaction-only pointer lacks a bounded exact artifact set.
[Birth regression](../../../services/kernel/test/semantic/book-canonical-birth.test.ts) ·
[Mounted pairs and native controls](../../../.temp/neon-performance-audit/side-effects-wave-1/book-canonical-birth/book-canonical-birth-verification.md)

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

## Admit retries on their actual home

Ordinary commands retain the real home queue and the native home and identity-birth locks. A serialization
failure no longer adds the unrelated parity queue. Randomized backoff still follows rollback, and an ordinary
HTTP request can yield its permit while it waits to return. Each writer attempt repeats its transactional checks.

In the mounted PostgreSQL control, two Books go to different identity-birth stripes that shared the old retry
group. PostgreSQL raises a controlled 40001 on each first insert, then an independent lock holds the first Book's
retry. Both observations of the original application hit the independent-Book timeout. The candidate completed
the second Book while the first stayed held. Replaying each committed Book returned its original response and
left one Subject, one receipt and one creation event per home. The control prices independence under a
deliberate conflict. Approved native run `mxc5ocw1-abc63922` passed all six selected retry, timeout, and
Book-birth cases on the combined source. Real mixed throughput still needs matched offers and publication checks.
[Mounted retry control](../../../services/kernel/test/semantic/book-create-retry.test.ts) ·
[Approved and reference receipts](../../../.temp/neon-performance-audit/side-effects-wave-1/retry-home)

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

**Custody input ownership and Source cost.** Take a synchronous owned copy of canonical data before custody
can await native work. Preserve data validation, bigint, undefined, canonical member order and isolation from
caller mutation. The copy avoids intermediate serialization, while persisted records still use the same encoding.
Source charges the exact tagged UTF-8 length without allocating the encoded SQL inputs and rows.

Five paired Bun measurements put the median copy time at 7.02 → 1.38 µs for an observation and 250.12 → 63.39 µs
for a 96-row execution. The median strict byte count for 96 synthetic native rows moved from 248.23 to 159.91 µs.
These prices cover the local copy and byte-count operations. The five codec cases passed 114 assertions.
Approved native run `mxc5rogd-cbf1cfd2` passed four custody and Source cases covering exact prepared
continuations, native close and rollback, and mixed population controls.
[Byte and ownership regression](../../../services/kernel/test/search/public-filter-state-bytes.test.ts) ·
[Paired and native receipts](../../../.temp/neon-performance-audit/side-effects-wave-1/custody-snapshot)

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
rebuilds, hit coverage and the complete response.

Approved mounted run `mxc5qzzh-60553342` held the actual Source metadata read on an anonymous Book with one
imported label. After the Content owner accepted a withdrawal, the held response still contained the previous
label and SourceRecord. A fresh response removed both. The four responses kept the same holder revision and
ETag, including requests carrying that ETag in `If-None-Match`. A previously absent metadata row also changed
the response body under the same ETag. Detail now checks the selected imported support and its holder at a fresh response cut. Native run
`mxc6uiiv-9899a3e7` passed 61 assertions. In the controlled race it returned retryable 503, then a fresh 200
without the withdrawn text, SourceRecord or self-summary label. An unrelated withdrawal preserved exact body
bytes. No-Source Detail made no fence query. The one-holder, one-tuple shape adds four logical reads. Price
future body reuse against that corrected path.
[Native counterexample](../../../.temp/detail-body-reuse-native.log) ·
[Corrected mounted route](../../../.temp/detail-source-withdrawal-final.log) ·
[Owner-dependent proof and model](subject-detail-invalidation.md#bounded-source-protocol) ·
[Existing public HTML boundary](../../seo.md#public-html-cache)

### Home retirement admission

The reader acquires the shared retirement lock, then reads the live publication in a new READ COMMITTED
snapshot. The closer commits the fence before testing the exclusive lock. A private PostgreSQL 18.6 probe
paused a reader after its statement began, committed the fence, let the closer acquire and release the
exclusive lock, and resumed the reader. One statement with a single snapshot acquired the shared lock and
still saw the open publication. Separate statements and a volatile function with separate internal statements
both saw the fence. The function also held the lock against the closer until rollback after a genuinely live
admission. Keep the post-lock snapshot. A server-side function can save a dispatch with that snapshot intact,
subject to testing the actual publication query and measuring the saved time.
[Lock contract](../../../services/kernel/src/search/home-order-lock.ts) ·
[Probe output](../../../.temp/neon-performance-audit/side-effects-wave-8/home-retirement/race.log)

For overlapping identical initial windows, compare bounded in-flight sharing with ordinary execution. Match the
pool and physical index, release, publication, PIT, deadline eligibility, query, raw cursor, size and funded
allowance. Dispatch one tagged query under the existing hold. Charge each caller the exact native work and
run its independent current disclosure, FINAL and cursor checks. A caller after settlement dispatches again.
Hold the raw response in the existing mounted duplicate-continuation test and exercise withdrawal and erasure.
Measure actual overlap before implementing general sharing. At 150 pages/s with ten data sessions and the
historical 72.98 ms of checkout occupancy per correct page, the mean needs to fall below 66.67 ms per offered
page. With other demand fixed, sharing alone must save over 6.31 ms of the 17.32 ms raw-window hold per page.
Compare at equal correct goodput across publication renewal, worker traffic and both first and continuation
pages. Also test a workload without repeated cursors. [Mounted fixture](../../../services/kernel/test/content/feed.test.ts) ·
[Occupancy measurements](read-paths.md#shared-ordered-view-for-anonymous-home)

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
[Delayed-write custody](../../search/proposals/index-erasure.md#L213) ·
[Subject mapping](../../../services/kernel/db/search/indices/subjects.json) ·
[Discovery mapping](../../../services/kernel/db/search/indices/discovery.json)

## Replace empty generation work with certified coverage

Search must prove both complete candidate enumeration and retirement of stale or withdrawn copies. For a fresh
physical index, register replay first and certify one empty range at a keyed native cut per owner. Only omit a
home if the native owner enumerates raw keys independently of their current eligibility, its source and home
epochs are complete for that range, and the physical incarnation has no matching copies. A first insertion or
newly eligible key after that cut must reopen the exact home through the bound replay consumer. Ownership
movement, an unavailable owner and a fenced home require a fresh proof or the ordinary path. After crash, derive
coverage from the persisted range and consumer positions.

Benchmark a new index with sparse and occupied homes, an insert after the empty certificate, visibility
withdrawal, movement, a lost replay reply and index recreation. Compare first-ready time and WAL including replay
and final activation. Discovery already shares parts of its empty proof while keeping the per-owner frontier rows.
For the Subject publisher, seed the same catalogue at 32 and 33 keys. Extend the proof by paginating bounded
raw-key and physical-key sets against a stable cut, then resume with exact outbox changes between that cut and
activation. Publish only after both native replay and the physical key set converge on that cut. Increasing the
sparse cap alone postpones the full rescan and enlarges the exclusive hold.
[Discovery owner contract](../../../services/kernel/src/search/discovery-index.md#build-catch-up-and-publication) ·
[Subject sparse proof](../../../services/kernel/src/search/generation-publication-sparse.ts)

The Subject receiver now certifies an exact bounded cut funded by its live preparation budget. It checks every
occupied home's Source authority and document winner, then verifies the exact physical total under the same
all-copy checkpoint. Growth beyond the funded limit continues through the paged fenced path. A fresh proof
budget can fund at most 92 raw keys. PostgreSQL and private OpenSearch passed ten generation-owner cases.
The owned Search worker separately activated an exact 33-Book cut and served all 33 authored IDs from the alias.
Its durable receipt covered the active generation and final Source home. In eight alternating two-shard pairs
the isolated physical complement changed from two requests and 1,728 response bytes to one request and 161
bytes. Median elapsed was 5.85 → 1.78 ms for that stage.
[Native cold Subject control and prices](../../../.temp/neon-performance-audit/side-effects-wave-1/cold-subject)

Discovery now joins population and reconciliation for untouched cold home rows when the same owner cut proves
raw absence and the physical generation has no matching documents. The native census distinguishes raw absence
from visible absence. The updated path keeps all per-home receipts and replay, including the final inventory
check. Four native tests and 131 assertions covered a real first Account birth, withheld raw rows, movement,
physical recreation, and final replay. Across eight alternating 500-frontier PostgreSQL comparisons, the
checkpoint operation changed from 13.69 to 5.24 ms median, with logical WAL changing from about 469.5 to
202.9 kB. The measurement covers checkpoint work, with full first-ready latency still to be measured.
[Discovery owner contract](../../../services/kernel/src/search/discovery-index.md#build-catch-up-and-publication) ·
[Native empty-home tests and price](../../../.temp/neon-performance-audit/side-effects-wave-1/cold-discovery)

## Bound maintenance without moving its authority

**Definitions.** Retain immutable bodies in bounded caches. Keep verified identity on a weak map keyed by the
actual frozen object. Carry the base digest with each verified layer and use the stored parent chain on a cache
miss. Editorial revisions need the base actually used for their facts even if another request evicts the composed
body before the transaction. Composite registration must finish in its owning store before another writer can
reuse it. A process-level digest entry cannot establish database identity or the outcome of an enclosing
transaction. Exercise eviction while a writer holds a composed release and rollback after registration.
[Definitions implementation](../../../services/kernel/src/semantic/definition-release-read.ts) ·
[Editorial revision](../../../services/kernel/src/semantic/candidate-command.ts)

**Global candidate adoption.** Keep the native change and its publication intent in the originating transaction.
Put a durable dirty key on the exact Subject slot and selected revision. Let the relation owner seek affected
Contexts by ordered pages and reconcile each against current native truth. If a consumer needs a precise old/new
transition, bind both revisions durably, or first migrate that consumer to exact keyed repair. A single wake
without a progress frontier cannot cover Contexts that move, disappear or are missed during recovery. Preserve
fresh visibility at read time until all affected Contexts are reconciled. Qualify a mutation at high fanout while
a Context is created or removed, and interrupt the worker between projection and checkpoint.
[Adoption path](../../../services/kernel/src/semantic/candidate-adoption.ts)

**Event admission.** Batch contiguous receipt inserts with no intervening callback. Native callbacks still run
in envelope and event order and can depend on their admitted row. Keep native transfer in the same transaction
and the existing workflow ownership and checkpoint conditions. Generalize across callback boundaries only after
the owner API declares and tests that callbacks are independent of each other's rows. Price real ready group
sizes, replay, duplicate workflow IDs and a throw in the middle of the batch.
The relay now batches up to 128 contiguous receipt-only admissions and keeps the original singleton insert.
In 11 alternating PostgreSQL pairs, eight such inserts changed from 1.818 to 0.730 ms median and 128 changed
from 24.426 to 5.489 ms. These local measurements cover the receipt transaction through rollback and exclude
workflow transport. Approved native run `mxc6c2ex-2f2e56e5` passed seven relay cases, including two bounded
batches per 130-row admission, identical replay and rollback before checkpoint movement.
[Effects admission and transfer](../../../services/kernel/src/events/effects.ts) ·
[Native relay and transaction receipts](../../../.temp/neon-performance-audit/side-effects-wave-1/effects-admission)

The current Auth consent worker already replaces the original all-clients walk with one due account/client page
per default tick. It advances the native cursor and checks for residue before completion in the same transaction.
Use a populated due backlog to price another batch size and verify stale schedule and late residue behavior.
[Consent erasure](../../../services/auth/src/consent-erasure.ts)

## Preserve logical ownership when physically partitioning

A disposable PostgreSQL 19.0 test used a range-partitioned Fact-shaped table with the same route-leading key,
a deferred row trigger and an INSERT transition-table trigger. One insert crossed three leaves. The deferred
row trigger received each physical leaf name. An explicit trigger argument retained the logical `fact` name.
The statement trigger received the parent name and one transition table containing all three rows. On the same
64-leaf table, a home predicate on `route / 16` planned 64 leaves. The equivalent half-open route range planned one.

The Fact mutation gate and deferred removal now use the logical store. Fact Source capture and local
erasure combine the home-first index equality with the raw route range. On PostgreSQL 19.0 at
64, 512 and 4,096 additional facts in one home, the original local erasure lookup used 4, 8 and
51 shared buffers in the installed heap. The combined predicate used one index search and 3
shared buffers at each scale. At 4,096, the historical deletion's target seek fell from 23 to
3 shared buffers and the latest retraction's from 21 to 4. Each statement changed the same
exact row under the real local-erasure guard. On a disposable copy of the Fact schema with 64 leaves, the
generic expression-only lookup executed 64 leaves and used 129 shared buffers at each scale.
The combined lookup executed one leaf and used 3 shared buffers. A misplaced home returned no row.

The installed mutation and removal triggers were also exercised on the disposable parent.
An unscoped update failed, and a pending Fact locator authorized its exact leaf mutation.
A deferred removal from another leaf wrote one `fact` disposition with the original key,
home and transaction. Rollback removed that disposition. These probes cover the Fact lookup
and row-trigger boundaries. Physical activation still requires the larger mixed-workload
comparison and parent-only statement enforcement in the owner contract.
Approved run `mxc86ppq-64da4d2d` passed the Book birth, local Fact erasure, and three Subject Source
cases. A later Subject read lacked its local checkpoint, and two contribution fixtures failed before
reaching purge. The disposable leaf tests separately exercised exact ordinary retention and the
migration down/up round trip.
[Fact erasure owner](../../../services/kernel/src/semantic/README.md#distinct-origins-in-the-erasure-source-directory) ·
[Fact route and erasure receipts](../../../.temp/neon-performance-audit/side-effects-wave-2/fact-route/receipt.md)

## Share application alarms within the owning database lease

Checkout, queries, callback work, and transaction cleanup subscribe to one absolute application deadline.
Access reuses the alarm when it calls the same bounded checkout and the checkout deadline is equal or sooner.
A shorter independent checkout or Access deadline still has its own alarm. The owner keeps track of dispatched work,
rolls back a settled open transaction when possible, and discards a checkout with uncertain native work or COMMIT.

Seven alternating Bun pairs used an immediate database delegate to isolate application cost. For 96 SELECTs plus
BEGIN and COMMIT, alarm creation fell from 100 to one and median wrapper CPU fell from 133.42 to 108.36 μs
per transaction. With an equal-deadline Access delegate, the same counts fell from 196 to one and CPU from
234.59 to 170.24 μs. These prices exclude PostgreSQL execution and the network.
Approved run `mxc86n3s-94cc647c` passed all five focused files, including native statement cancellation,
transaction cleanup, the List reader, and the mounted Detail Source withdrawal race.
[Application alarm probes](../../../.temp/neon-performance-audit/side-effects-wave-2/read-lease-alarm) ·
[Database lifetime](../../../services/kernel/src/database/bounded-read-lifetime.ts) ·
[Access deadline](../../../services/kernel/src/access/deadline.ts)

Keep a PostgreSQL-side statement timeout. In a disposable PostgreSQL 18.6 control with the pinned driver, the
backend still executed the same query 140 ms after the client timed out and released its checkout with an error.
A timeout calculated before dispatch also let a statement finish 1,032 ms into a 600 ms lease after queueing.
An in-statement timeout change in a CTE or PL/pgSQL function left the original timer running. Changing
`transaction_timeout` canceled the work by terminating the backend. The extended-protocol prototype corrupted
prepared-statement name reuse after an error.

Standalone Global Definition head reads now send the local timeout setup and the fixed route-zero pointer
SELECT in one Simple Query exchange. The implicit transaction restores the session setting and respects a
shorter pre-existing timeout. The single idle checkout has no earlier query occupying its driver queue.
Calls with a work meter retain separate statements because the meter can refuse the setup reply before a
payload is admitted. An inherited read snapshot remains the observation owner. A cold release still reads the
body and its pointer together in a subsequent repeatable-read snapshot. Bounded Search head reads use the
declared native statement directly, avoiding a runtime catalogue probe even when the prepared plan is cold.

The lease now tracks PostgreSQL's ReadyForQuery transaction status. The preceding version returned sessions
in `T` or `E` after batches starting with SELECT. The fixed native controls rolled back and reused the same idle
backend after both successful and failed batches. An ErrorResponse before ReadyForQuery retains checkout
custody until the driver drains. A missing ReadyForQuery expires and discards the checkout. A later
ErrorResponse cannot register another drain waiter on the retired lease.

Seven alternating loopback pairs using PostgreSQL 19.0 and the fixed pointer on the same warm backend
moved the median per-arm p50 from 0.273 to 0.166 ms and p95 from 0.319 to 0.191 ms.
Both arms returned the same head and preserved the session setting. With a 160 ms application allowance
and an initially unlimited session, a 5 s statement was observed active on the original backend and had
stopped by 163 ms. This price covers the pointer exchange and its checkout, apart from HTTP and authorization.
Approved run `mxca13xo-69f6d1f4` passed the mounted Definition and Detail withdrawal files. The warm HTTP
read dispatched one exchange for the pointer and timeout setup. The metered check kept its three ordered
statements, and bounded Search retained one charged head read after the activation changed.
[Native timeout alternatives](../../../.temp/neon-performance-audit/side-effects-wave-2/one-statement-timeout-native/receipt.md) ·
[Checkout and exchange receipts](../../../.temp/neon-performance-audit/side-effects-wave-3/read-statement-exchange/receipt.md)

## Keep Definition bodies bounded and observe committed lineage

Each process retains up to 16 published bodies, 16 composed bodies, and 64 extension bodies. A weak
verification record follows the lifetime of the exact frozen body. A write that stores a composed digest
checks its native registration in the relevant store. The extension home emits a registration event only
when its insert succeeds. A later read can recover the exact published base through the stored parent chain
after eviction, and ordinary Subject birth stores that base on the revision while facts retain their own
effective release. In the focused native control, an existing composite costs six queries and two checkouts,
versus 13 queries and three checkouts for a missing one.

Global Detail resolves the exact effective release in the Subject snapshot and uses that body for labels.
The previous route tried to read the effective digest back from the store before any writer had registered it.
The paired mounted control observed HTTP 500 on the previous source and HTTP 200 on the candidate, with no
composite row and the new term available. The late Subject/Source and related target decisions still run.
Run `mxc8zrk7-4e55b182` passed the mounted relations and compact-decision growth files after the fixture
drained the new holder's checkpoint. The integrated Source withdrawal control passed 61 assertions in
`mxc8zvvl-ee948a67` with the shared read deadline and Fact routing changes.
[Definition owner](../../../services/kernel/src/semantic/README.md) ·
[Definition receipts](../../../.temp/neon-performance-audit/side-effects-wave-2/definitions/verification.md) ·
[Integrated Detail receipt](../../../.temp/neon-performance-audit/side-effects-wave-2/detail-integrated.log)

## Reuse locked Library export capture and recheck time

Library export opens each page with its owner capture locked for update and its matching native source
generation locked for share in the same serializable transaction. Page close reuses those observations and
removes the repeated capture lookup, source initialization, and generation read. Time can still invalidate
MAL, Bangumi, and VNDB evidence without a source write. Page close checks that time again before returning
any records or continuation.

Approved run `mxc979o4-a123caa1` passed both clock cases, including advancing the clock after the
page's initial evidence query. The mounted assertion observed one capture read, one generation read,
and two separate evidence queries across that race, with a stale result and no records or manifest.
The full file reported seven passes and two failures at archive recovery validation and a command receipt
conflict. Both failures were also present in the first candidate run, before the clock fixtures were isolated.
[Library export owner](../../../services/kernel/src/library/library-export.ts) ·
[Native clock and query-count receipt](../../../.temp/neon-performance-audit/side-effects-wave-2/export-native-final.log)

## Derive Context relation overlays from current Global changes

The initial batch change captured Context defaults before Global adoption in 64-key native pages. It read each
Context's unchanged adoption and rejection intent once against both disclosed Global views. It loaded each
distinct replacement once per page and retained its candidate disclosure and Source membership. It skipped the
sparse diff when the Context inherited both Global views without a rejection. The holder command carries the
sparse deltas in its ordered link events. With 74 registered Contexts, the paired
mounted Global adoption dispatched 1,411 SQL statements on the control and 105 on the candidate. The candidate
used two registration/default pages and two overlay pages. Both arms checked exact sparse rows, including a live
suppression after the first page, and checked forward and inverse results after contribution withdrawal and
restoration. Runs `mxcas37t-206a65bb` and `mxcaog7h-028877c8` also reproduced the same two wider fixture
failures in identity publication and the viewer-action catalogue.

The forward and inverse page read available Context defaults on the same snapshot as the ordered
seek. A closing snapshot checks Context custody again with the selected native statements, including when
the page is empty. Native run `mxcba377-df896745` passed fencing the Context owner after the opening
snapshot in both directions, with populated and empty pages. A populated community page reuses its
two existing snapshots for Context reads. Global adoption retained the 105-statement result.

The receiver previously scanned every active override when a Global edge entered or left the
projection. It updated Context count deltas without a reader. Public counts already derive from the
bounded disclosed page, and the separate Global counters serve internal readers. Retiring the
Context counters removed the per-edge scan from both receiver upserts and the counter-only steps
from identity mapping and erasure. A receiver can now commit mixed Global and Context changes
in the same bounded page.

On PostgreSQL 18.6, an isolated removal of one Global edge with 4,096 active suppression rows
visited and updated 4,096 Context rows per direction on the control and zero on the candidate.
Inbound SQL took 48.8 ms versus 0.55 ms, with 1,879,160 versus 824 WAL bytes. Outbound took
49.3 ms versus 0.63 ms, with 1,879,320 versus 1,040 WAL bytes. Both arms kept every suppression
row and updated the Global count from 1 to 0. This statement probe uses production columns,
indexes and SQL with synthetic data. It excludes triggers, connection custody and request throughput.
[SQL and WAL receipt](../../../.temp/neon-performance-audit/side-effects-wave-3/context-counts/native-sql-wal.log)

The Global command now computes the bounded set of changed, disclosed edge keys before walking
the registry. A rank-only adoption with the same projected edges skips the registry and intent reads.
For affected keys, a Context supplies selected candidate IDs, rejection IDs or a suppress policy. The
command reuses the disclosed edge payload, including unresolved and inbound-only qualifier keys,
and checks Context grants at the authoritative command time. A 327,680-case comparison matched
the previous sparse delta implementation. Native SQL verified the grant expiry boundary. The
mounted 74-registration edit went from 105 to 102 SQL statements and retained disclosure custody.
Run `mxccmjsy-4c847e36` also verified both receiving directions, mixed-layer reversal and replay.
[Edge and command-time evidence](../../../.temp/neon-performance-audit/side-effects-wave-3/context-counts/receipt.md)

An ordered registration page now reads the current intent and any applicable Context default in one
statement. Explicit intent uses its own decision. In the absence of explicit intent the page still
checks the Context owner grant at the authoritative command time. The writer holds one page of
defaults and resumes at its last registration. A native SQL comparison matched the former decisions
for 75 ordered registrations, including at the instant an owner grant expired.
Mounted run `mxcdvegf-5691ce66` matched the 74-registration sparse rows and the native disclosure
checks while reducing the write from 102 SQL statements to 100. The two registration pages each
use one query for both decisions.
[Context page SQL comparison](../../../.temp/neon-performance-audit/side-effects-wave-3/context-receiver/intent-page-sql.log)

Receiving pages share a Source-role lookup by exact holder and candidate across their Global and
Context rows. The receiving transaction still enrolls the roles of each physical copy. A PostgreSQL
comparison preserved the role sets for 100 recipient positions across two homes with one lookup,
including repeated sources and a missing candidate.
Mounted run `mxcet6wa-8189d5d2` issued one provenance query per receiver in the mixed-layer
fixture and retained the actor locators on the physical Context copies in the adoption fixture.
[Source-role comparison](../../../.temp/neon-performance-audit/side-effects-wave-3/context-receiver/copy-role-sql.log)

Moving the remaining fanout requires a completeness check before ordered selection. An explicit
replacement may select the same candidate as Global. When Global drops that candidate, the community
layer needs a positive row even if local intent stays unchanged. A new Global key can also require
a suppression. An after-page disclosure check only sees candidates already present in the page.
Reconstructing an older delta against a newer local decision can leave a suppression behind. A holder
key refresh can copy the stale suppression with a newer revision and prevent the correct tombstone
from applying.

The native receiver SQL reproduced this loss. A holder refresh at revision 12 retained a suppression
after both directions refused its revision 11 tombstone. Repeating the tombstone at revision 12
cleared the outward row and left the inverse suppressed. A receiver's publication claim only
authorizes the attempted write. The membership result needs independent version evidence before
the worker can settle the claim.
[Membership and order precedence control](../../../.temp/neon-performance-audit/side-effects-wave-3/context-receiver/membership-precedence-sql.log)

Holder key refresh now records its own revision on each live mirror. Target key refresh preserves
membership and its revision while changing the outbound order. A later membership write retains the
newer applicable display keys. Metadata replay cannot recreate a removed row or cross a newer
source security revision. Native identity writes preserve the separate holder revision when they
move or withdraw a link. The exact receiver SQL passed the delayed tombstone, metadata replay and
identity withdrawal controls. With 4,096 unrelated overlays, Global withdrawal still scanned and
updated zero overlay rows in both directions. It emitted the same WAL. The isolated write sample
took about 0.08 ms more inward and 0.12 ms more outward.
[Version and cost probes](../../../.temp/neon-performance-audit/side-effects-wave-3/context-receiver/independent-key-receipt.md)

Physical erasure removes the row-local version check. In the SQL probe both receivers refused
delayed metadata after the deletion, and a captured membership write could still recreate the
tuple. The source worker must carry current Source authority for a membership write and prove the
result on both receiving homes. Qualify withdrawal after source observation, after the first receiving
commit and after a restart. Preserve legitimate restoration, including a key whose old carrier has
been removed.

The authoring transaction now records a publication against its exact home, epoch and outbox position
when a changed Global relation slot has registered Contexts. The existing History envelope owns the
normalized additions and removals. The work row retains the expected key count and the attempt.
The source commits the receiving routes before sending any arm requests, and records the actual
per-home command receipts in bounded pages. Retiring a refused attempt needs terminal receipts for
every planned page, including requests that might arrive late. Restart then uses a newer generation.
An earlier attempt cannot acknowledge delivery or move the Context cursor. A partly minimized
envelope cannot prove the original key set. Each delivery lookup used one indexed row after 4,096
earlier acknowledgements in the generic-plan probe.
[Origin and receiver plan evidence](../../../.temp/neon-performance-audit/side-effects-wave-3/context-origin/local-sql-analysis.log)

The link relay must stop at the publication before applying its dependent Global mirrors. Its current
batch reducer applies all link effects before dispatching individual events. The projection checkpoint
can now record an applied prefix and retain the first paused envelope. It must retain the dependent
Global envelope until both mirrors commit. If the sparse worker will outlive that checkpoint, its
normalized inputs need owned durable custody beyond History minimization and outbox retention.
The inline suffix reader keeps its payload budget. An exact projector retry can read a compressed
origin envelope by active home, epoch and position under the event-count cap. A complete validated
envelope is required in both cases.

The deferred relay applies the ordinary prefix, then resumes one native publication stage at the
first dependent origin. It sends the origin's marked Global changes on their own, since a later
reversal in the same batch would otherwise replace those changes during link coalescing. The
same ownership check gates each receiving write. The outward check addresses the original target
and the inward check addresses the terminal reached by receiving redirects. It requires the live
rows for additions to match the originating membership version. Removals require observed absence.
A restarted relay resumes the recorded stage before it advances the projection checkpoint. A
minimized envelope forces a durable pending-origin check, including when it would otherwise
qualify for a fast checkpoint.
Mounted run `mxcgth8y-0ba4f840` passed the relay, receiver and Context adoption controls. The
adoption case paused between receiving deliveries, reopened the first Global origin after the
second native edit had committed, and kept the relay before that origin until its repair settled.
It also verified that a direct identity redirect could not change an armed receiving terminal.
[Mounted relay and receiver evidence](../../../.temp/neon-performance-audit/side-effects-wave-3/context-relay/native-relay-exact.log)

The command's delta reducer uses one unchanged Context intent for both Global inputs. Ordered
historical replay would have to preserve the triggering editorial and security revisions and seek the
local heads at that revision. A newer key refresh or a security-only edit can otherwise outrank an
older membership change. A worker using the current intent needs to reconcile positive, suppressed
and absent membership for every dirty key, including keys removed from Global.

A worker can derive that absolute membership against the Global mirror cut that it actually
published, with a current authorized Context observation. A later editorial Global change can
exist while its own mirrors remain uncommitted. Using that later selection as the earlier overlay's
base would drop a still-selected Context edge. Keep the earlier hold until its cut is proved, or
transfer every obligation to a later armed cut that covers the same keys.

Use the triggering Global revision and security revision for its deferred membership writes while
the source relay remains behind the origin. A newer native Context observation can determine the
desired membership without assigning its later editorial revision to the write. The PostgreSQL
control assigned revision 22 to the repair of cut 21, then applied the cut 22 removal. The inverse
retained the earlier row because both writes had the same membership version. Writing the first
repair at revision 21 let the cut 22 removal clear both mirrors.
Capture each page's normalized membership choices and their Source observation before sending
either page. Retain those choices through retries of the same version. In the same PostgreSQL
control, changing the suppression at an equal version split the mirrors. Repeating one fixed
choice preserved suppression on both. If Source is withdrawn after planning, retire the
outstanding delivery with the withdrawal receipts while the receivers remain held.
[Overlapping membership version probe](../../../.temp/neon-performance-audit/side-effects-wave-3/context-relay/cut-versions.log)

The worker now freezes the pending page on the originating publication. The page stores each
Context's desired presence and suppression in dirty-key order. Both mirrors must match before
the origin can clear that page and advance its cursor. Already-matching tuples need no upsert.
One receiving lookup carries up to 100 exact probes across the Global cut and several Contexts.
An empty authoritative registry page records exhaustion. A second planner cannot replace
choices at the same cursor or settle the generation with a page outstanding.

The worker reads active and restorable Context policy in its native snapshot, including a retained
default when the Context has no local adoption. The probe distinguishes a moved home from a
Context absent at its active home. It seeks 64 indexed registry entries with 4,097 registered
keys. The first Context registration materializes its existing default and selected differences
at the registering command's own revision. That also supplies the overlay for a registration
that lands after an earlier repair passed its cursor.
[Registry and repair cursor controls](../../../.temp/neon-performance-audit/side-effects-wave-3/context-page/native-sql.log)

Mounted run `mxchjaka-53a8ae8a` passed 13 tests and 416 assertions. It interrupted repair
after the outward commit, withheld the inward replay during a candidate deletion, and resumed
the original fixed page after restoration. A deleted default-suppress Context also received
the repair and had correct public pages after restoration. The foreground command still
walked two registry pages at 74 registrations.
[Mounted repair and restoration evidence](../../../.temp/neon-performance-audit/side-effects-wave-3/context-page/native-page-exact.log)

The receiving read observes both homes in one native snapshot. It addresses the full mirror
key, including the Context, statement and qualifier filter, and returns the live membership's
own revision and suppression. The absence of a live row proves the observed membership is absent.
Source disposition and receiving write authority still determine whether it is safe to settle.
The PostgreSQL control distinguished a single receiving commit from both mirrors, rejected
duplicate live tuples through the returned addresses, and observed withdrawal as absence. With
8,192 other statements in the same Context and 8,192 other Contexts for the same edge on each
side, each requested key took one indexed seek with the Context in the index condition.
[Observed receiver membership evidence](../../../.temp/neon-performance-audit/side-effects-wave-3/context-origin/receiver-membership-native.log)

A Source withdrawal must invalidate outstanding copies before physical erasure completes. Reuse
the existing Source ownership and erasure roles for each pending copy. The Source may revoke the
attempt while delivery is in flight. Receiving homes need a terminal fence for its scope and
receipts that any committed partial copy was withdrawn before the old attempt can be closed.
Exact membership reads distinguish already-applied copies from missing copies during recovery.
The dirty keys and receiver plan need custody while a retry can use them. Preserve terminal
receipt coordinates and release routed keys once no outstanding delivery needs them.

The staged publisher now locks the exact expanded Source candidate in each receiving write
transaction. The receiver takes its authorization from that current row. An overlapping
minimizer takes a conflicting lock, serializing physical withdrawal with copies. The local
withdrawal reader requires either a committed retention fragment position for a scrubbed
candidate or a current native account-erasure disposition for its exact payload version.
A temporary deletion keeps the work pending. A missing Source needs native disposition
evidence. Irreversible local Source withdrawal has its own native evidence, and whole-record
History completion follows its existing custody protocol.

The receiving command checks that withdrawal and the same pending publication generation.
It can then physically remove addressed memberships and tombstones, with grouped Global
count changes in the same transaction. Each receiving command returns its native commit
coordinates. A bounded PostgreSQL probe verified idempotent cleanup for 109 old outward
tombstones, both directions' Global counts, unrelated membership and delayed Source writes.
With 8,192 unrelated rows in each receiving relation, the generic plan sought the specific
outward statement and inward primary-key prefixes.
[Native withdrawal controls](../../../.temp/neon-performance-audit/side-effects-wave-3/context-withdrawal/native-sql.log)

The relay now seeks physical pages by the Source holder and candidate, including inactive Global
and Context rows. The outbound path addresses the original holder. The inbound path discovers all
physical receiving homes on the shared database, including earlier redirect targets. The cursor
uses the native erasure key and receiver route. Each receiving command removes the exact addressed
rows and applies Global count deltas. The Source acknowledges its native commit before advancing
the page. The ordinary repair cursor and its frozen membership order stay in place, so the relay
can resume the other candidates after the sweep.
The pending-origin lookup orders by the native integer position, including the boundary from
99 to 100 when the returned position is encoded as text.
The mounted fixture retained 71 live and inactive inbound rows at a former receiver, redirected
it, then interrupted the Source acknowledgment after the first receiver commit. Restart drained
both physical ranges, recorded native receipts, repaired the old Global count and preserved the
other candidate in its frozen Context page. Delayed ordinary delivery did not recreate copies.
[Mounted historical withdrawal](../../../.temp/neon-performance-audit/side-effects-wave-3/context-withdrawal/local-compact-writer-fence.log)

Normal projection, key refresh, compatibility moves and native identity moves check the same
candidate fence before membership changes and count calculations. Each copy of an expanded
relation holds the native candidate and its current topology through commit. Minimization
orders against that lock. A replay filters private candidates before writing either live or
inactive rows. A compact copy holds an existing Source-home witness. The native minimizer
advances that witness in the same transaction as the candidate scrub, so a snapshot taken
before expansion cannot mistake the missing candidate for a current compact statement.
[Compact snapshot control](../../../.temp/neon-performance-audit/side-effects-wave-3/context-withdrawal/historical-compact-proof-fixed.log)

The synthetic 65,536-row lookup sought 64 historical inbound members in one index range.
The receiver-first index required a scan and sort. A separate synthetic insert control used
8,192 rows per direction and observed roughly 1.17 MB of extra WAL per direction for the
new index. The full workload must still account for that cost, copy admission and withdrawal
processing before qualifying the cutover.
[Historical receiver lookup](../../../.temp/neon-performance-audit/side-effects-wave-3/context-withdrawal/historical-receiver-index.log) ·
[Copy fence and index write controls](../../../.temp/neon-performance-audit/side-effects-wave-3/context-withdrawal/historical-writer-proof.log)

The authoring transaction records the ordered Global edge addresses, their membership bits,
ordering mode and originating revisions. A minimized envelope uses these addresses with the same
frozen Context page. Copy payloads come from the current authorized candidate and holder at
delivery time. The receiving command rechecks candidate authority and holds the native candidate
lock until its copy commits. Current display keys carry their own key revision while membership
uses the original cut. The pending record carries no external URI, statement body or display
keys. Settlement clears the authoring addresses when the last receiving receipt is accepted.
The mounted fixture performs the physical outbox rewrite in queued and projected phases, then
uses the normal relay decoder to recover. It proves that the receiver keeps the original
membership revision while advancing current display keys independently. Production History
now checks the exact outbox slot on its active home. Account and Record minimization share the
same owner proof. It requires the same-epoch link checkpoint and, for a marked origin, settled
publication and released repair input. The effects checkpoint and both per-slot effect receipts
must cover the original event. The locator receipt is per workflow page, so History also waits
for the native locator delivery cursor to finish. A later cut can use an earlier handoff if it
certifies the exact remaining source cursor, the committed continuation and its independent
recovery after original retirement. Canonical generation wakeups read durable home
counters and have their own continuation. The original Subject retention guard still protects
held Source windows and their payload digests.
[Mounted minimized-origin recovery](../../../.temp/neon-performance-audit/side-effects-wave-3/context-withdrawal/local-minimized-origin.log)

Record History now measures the source-set snapshot deadline against the same wall clock as
command admission. The domain clock still dates deletion and determines purge eligibility.
Foreign Record History commits its native write basis with the receiving copy and completion
event. Source can release that specific hold after reading the committed receiver coordinates.
Mounted run `mxcmc7yr-7cbcc7b8` kept the marked event while projection and effects were pending,
then used the mounted effects dispatcher and real Record authority to minimize its exact slot.
The Context test passed 330 assertions. Four adjacent Record tests passed, including foreign
receiving completion and rollback. The platform hold scenario reached the required candidate
`:hold` route, which returned 404.
[Mounted History evidence](../../../.temp/neon-performance-audit/side-effects-wave-3/context-withdrawal/native-link-history-custody.log)

The two relation effects now enqueue the event source, sequence and type. The runtime records
that input form on the exact consumer receipt after the handler succeeds. Replaying dispatch
uses the original workflow identity. Other event types keep their declared input contract,
including the locator continuation's older source position and the canonical scan cursor.
History checks the two completed coordinate-only receipts and their exact slot, and refuses
unexpected consumers. Same-home account receiving verifies the original barrier, retained
association, physical minimization and current owner state using the same native evidence.
The default selected History worker stages each exact same-home relation slot with its
committed scan cursor. Unsupported earlier artifacts retain their pending locators and
the home coverage gap. The relation worker takes one due slot, revalidates the account
barrier and native source, and commits payload minimization and its receiving proof
together. Its independent 3,640-row, 3,640-point, 1,120-statement and 32 KiB ceiling
includes the synchronous invalidation triggers. Ordinary scan reservations cover the
indexed handoff only. A relation that cannot close keeps its exact due key, including
across restart. Its pending key prevents a complete home proof.
The scan cursor, work handoff and selected original's recorded advancement share the
same commit, so losing the worker before it releases the lease cannot strand a funded
continuation.
The selected locator seek uses the complete account and artifact key range and returns
one item. A PostgreSQL generic-plan control at a late cursor, with 4,096 locators for
the account and 65,536 unrelated locators, filtered 4,093 earlier rows with the old
predicate and one cursor row with the bounded range.
[Selected locator plan](../../../.temp/neon-performance-audit/side-effects-wave-3/context-withdrawal/selected-history-keyset-plan.log)

Mounted run `mxcns2qh-ce96309a` used a real Auth tombstone and the default History
worker. It passed an unresolved receipt, kept the relation payload during a receiving
gap, and closed the exact slot after restarting Work. The retained proof verified in
an independent native command. The marked Context relay suite also passed. Two Context
provenance fixture failures reproduced on the previous commit `d28f06fd289ab`.
[Selected worker and relation relay](../../../.temp/neon-performance-audit/side-effects-wave-3/context-withdrawal/semantic-link-history-selected-final.log) ·
[Context fixture baseline](../../../.temp/neon-performance-audit/side-effects-wave-3/context-withdrawal/selected-history-context-baseline.log)

Run `mxco2lvw-2b008d2f` passed both selected-original lifecycle controls. A failed
dispatch kept its spent admission and refused replay. When the job transaction committed
before the simulated worker interruption, the next distinct position received its own
original and advanced through the production scanner.
[Selected original lifecycle](../../../.temp/neon-performance-audit/side-effects-wave-3/context-withdrawal/semantic-link-history-original-lifecycle.log)

Mounted run `mxcn1edp-5a3927cf` interrupted dispatch after both workflows were enqueued and
retried the original slot. Its two stored inputs totaled 371 bytes. Serializing the same
event under the previous input contract would have taken 2,867 bytes. Same-home Account
History rejected a completed receipt without the coordinate-only evidence and verified the
committed proof using a real account tombstone. The effects admission regressions also passed.
[Mounted coordinate-only effects](../../../.temp/neon-performance-audit/side-effects-wave-3/context-withdrawal/native-coordinate-effects-final.log)

Global adoption now uses one indexed registration existence check in its origin insert and
emits the changed Global keys. The Semantic work module starts the repair relay with its native
route key. The worker can take up to eight advancing steps per batch and starts no further step
after 50 ms. An unavailable Source and a retiring receiving attempt yield before another retry.
Consumer completion still requires the last native receiving receipt. A new registration writes
its own sparse layer in the Context command, including when an earlier publication passed its
registry address. The worker checks the current owner grant for defaults and retains policy for
a restorable Context.

The mounted 74-registration authoring command issued 99 SQL statements and one registry lookup.
The previous measured command issued 102 statements and two registry pages on this fixture.
A PostgreSQL generic plan over 65,536 registrations sought one index entry for a slot with
4,096 Contexts and sought no rows for an unregistered slot.
Keep separate budgets for foreground commands, receiving work, and publication age. Scheduler
discovery now suppresses ordinary and read-priority dispatch for a frozen nonempty repair page
at the exact next origin when native candidate lifecycle proves a temporary deletion. The frozen
generation and candidate addresses retain the dependency across restart. Restoration and a
candidate that needs terminal proof become eligible on the next scan, including when retention
committed without an outbox event. The receiving fence and original page remain active. Missing
or private candidate facts and in-progress physical withdrawal remain eligible for the native
worker. The discovery query seeks the origin, candidate and lifecycle indexes by their full keys.
[Dispatch lookup plan](../../../.temp/neon-performance-audit/side-effects-wave-3/context-withdrawal/lifecycle-dispatch-keyset-plan.log)

Mounted run `mxcoh21f-b3c73701` observed three or more scheduler checks with zero grants
for the held home after restart. The original page and its one committed mirror stayed intact.
A native restoration reopened the page. Irreversible record minimization also reopened the
worker and the historical sweep closed with native receiving receipts. Both generic scheduler
suites passed. Backlog discovery still measures the held position and uses a separate dependency
query when the Link backlog is nonempty.
[Mounted lifecycle and scheduler checks](../../../.temp/neon-performance-audit/side-effects-wave-3/context-withdrawal/lifecycle-dispatch-exact.log)

The Link worker scans bounded pages while the exact next origin has a frozen page and a proven
temporary deletion. It persists the scan position and unresolved holder and receiving subjects
on that origin's generation. A later marked publication seeks its subjects against the retained
dependency keys. This includes earlier ordinary link changes from deletion and restoration.
The scanner stops on an unknown or minimized envelope or a redirected subject. An inactive home
can be rechecked without a new local outbox event.

Each page retains native identity epochs and generations for the affected homes. A receiving
transaction locks those stamps together with the original scan and generation before copying
membership. A redirect generation change invalidates the sparse proof. Closing the original
generation releases the retained subjects in pages of 128 before the ordered checkpoint advances.
The dependency lookup used one primary-key seek for both a hit and a miss over 65,536 stored
subjects in PostgreSQL. A rolled-back native control rejected a stale cursor write and invalidated
an admitted copy after an identity generation change. A separate 65,536-subject control held
the publication in settlement and removed 128 subjects in one cleanup statement.
[Dependency keyset plan](../../../.temp/neon-performance-audit/side-effects-wave-3/context-withdrawal/paginated-sparse-dependency-plan.log) ·
[Cursor and receiving fence control](../../../.temp/neon-performance-audit/side-effects-wave-3/context-withdrawal/paginated-sparse-native-cas.log) ·
[Bounded scan cleanup](../../../.temp/neon-performance-audit/side-effects-wave-3/context-withdrawal/paginated-sparse-prune.log)

The sparse path uses the existing completion row only when every Link effect in the validated
envelope belongs to the marked publication. Native arming verifies the direct receiving address,
and the receiver requires the current generation to write. The contiguous relay still processes
the ordered prefix, including ordinary sibling effects. History, Global link listing and copy work
use its checkpoint as completion evidence. A source cut can have an outbound commit and still lack
an inbound replacement when a deletion blocks the second write.

Mounted run `mxcoyva0-036adf40` authored a later publication after a real candidate deletion.
It committed both Global and Context mirrors while the original generation and frozen page still
held the checkpoint. An intervening ordinary deletion connected a second marked publication to
the held receiver, so the second publication stayed queued. History refused coverage across the
gap. After worker recreation and native terminal minimization, the original receipts closed, the
overlap drained, and the checkpoint covered the independent publication. Both scheduler suites
also passed.
[Mounted same-home publication and History checks](../../../.temp/neon-performance-audit/side-effects-wave-3/context-withdrawal/sparse-same-home-exact.log)

Mounted run `mxcppzrl-b5bbaef9` placed the later origins beyond 70 intervening positions.
The first scan committed the ordinary deletion's dependency, then a fresh worker finished the
independent Global and Context copies through a later intake. The overlapping publication stayed
queued and History refused coverage until the original closed. The terminal step removed the
saved dependencies, and both scheduler suites passed.
[Mounted paginated relay](../../../.temp/neon-performance-audit/side-effects-wave-3/context-withdrawal/paginated-sparse-relay-exact.log)

Completing a classified marked publication advances the scan position inside the same native
transaction that records publication completion. The public forward and inverse link readers
can use that scan to cover the exact visible Subject on every required home. For each uncovered
session component they check the current owner, the parked generation, its identity stamps,
and the absence of the displayed Subject in the retained dependency index. The authorized
page snapshot rechecks the proof before seeking rows. The reader also checks unresolved
merges and receiving fences. The Link checkpoint and History still require contiguous delivery.

An echoed session can include the projector's own progress after its certified cut. The
public link readers can verify up to 64 complete maintenance events across the uncovered
components using positions, event counts, and event types. A missing position, ordinary Link
delta, or stale identity stamp withholds this coverage. The SQL control also held back an
uncovered second session component after a first component qualified. The generic plan at
65,536 retained dependencies sought the full dependency primary key and the exact outbox
position interval.
[Scoped coverage and maintenance tail control](../../../.temp/neon-performance-audit/side-effects-wave-3/context-withdrawal/sparse-related-scope-control.log) ·
[Related coverage index plan](../../../.temp/neon-performance-audit/side-effects-wave-3/context-withdrawal/sparse-related-coverage-plan.log)

Mounted run `mxcqmti6-3c48eea9` used the signed session of a publication that finished beyond
70 intervening positions. The forward request issued two coverage statements, one poll and one
authorized snapshot check. The echoed session also qualified on the inverse reader. The held
receiver and an independent Subject with a later ordinary deletion stayed pending, and History
refused the independent publication while the contiguous checkpoint was held.
[Mounted scoped reads](../../../.temp/neon-performance-audit/side-effects-wave-3/context-withdrawal/sparse-related-read-final.log)

The parent revision `bf710c3948d67` reproduced the qualified Link fixture's missing receipt-key
configuration and the related-read fixture's missing native Record history declaration.
It also reproduced the ordinary Link suite's planner capture of deadline settings and the
property-page fixture's missing response fields.
[Parent fixture comparison](../../../.temp/neon-performance-audit/side-effects-wave-3/context-withdrawal/sparse-related-read-parent.log) ·
[Parent Link suite](../../../.temp/neon-performance-audit/side-effects-wave-3/context-withdrawal/sparse-related-links-parent.log)

The sparse worker can also deliver a pure ordinary relation envelope to direct receivers.
Each outbound or inbound page stores its exact envelope identity and the receiver's native
commit coordinates in the same transaction as the existing upsert, erasure provenance, and
projection event. A repeated page is refused before it records another native source commit.
Completion verifies every page against its receiver's commit and advances the sparse scan.
The ordinary worker splits its coalescing span at a receipted envelope and resumes the missing
pages with its ordered delivery rules. The contiguous checkpoint releases those receipts in its
own transaction, and History continues to use that checkpoint. Mixed Link effects, visibility
and identity changes, and unsupported source shapes keep the ordered path.

A PostgreSQL control verified that a repeated page could not acquire a second receipt and a
missing receiving commit prevented terminal certification. Receipts remained until the
checkpoint reached their envelope. The scheduler's generic plan used the bounded partial
outbox index to find ordinary Link input behind a parked origin.
[Ordinary receipt and scheduler control](../../../.temp/neon-performance-audit/side-effects-wave-3/context-withdrawal/ordinary-link-receipt-control.log)

Mounted run `mxcrlh3z-806d39ba` passed 24 focused tests and 556 assertions. It interrupted
an ordinary deletion after the outward commit, restarted the relay, and finished the inward
page without another outward upsert. The signed Subject read certified coverage while the
contiguous checkpoint was still parked. A second interruption during restoration exercised
ordered fallback, verified both restored copies and kept the original outward transaction.
The advancing checkpoint released both envelopes' receipts. The compiler reported the same
496 diagnostics as the preceding revision.
[Mounted ordinary delivery and ordered fallback](../../../.temp/neon-performance-audit/side-effects-wave-3/context-withdrawal/ordinary-sparse-delivery-exact.log)

The outbox index adds one entry per present Link event. Ordered batches with Link input
seek receipts in their exact origin interval. Measure these costs with authoring and
receiving work in the same mixed workload.

The scan retains the observed redirect sequence for each unresolved or dispatched address.
When an identity generation changes, the relay seeks the affected home in pages of 64 addresses.
Each page locks the native generation. A generation change between pages starts that home again.
The old stamp withholds reads and dispatch until the final page replaces it. Revalidation is
schedulable even when no Link input follows the certified position. A changed redirect sequence
returns the scan to ordered delivery, which preserves committed receipts and owns any missing
page's forwarding to the new receiver. The ordered settlement releases these witnesses in the
existing bounded cleanup before its checkpoint advances. History still waits for that checkpoint.

A 130-address PostgreSQL control advanced two full pages and a final page at one generation.
An intervening identity change restarted the first page, and the stale dispatch token failed
before and after refresh. A redirect followed by a return to self also held the scan. The plans
used the exact home index for page scans and point lookups for the scheduler's identity stamps.
[Revalidation and native plan control](../../../.temp/neon-performance-audit/side-effects-wave-3/context-withdrawal/sparse-identity-refresh-control.log)

Mounted run `mxcsaurz-d1948bd1` passed 24 tests and 580 assertions. An unrelated native merge
invalidated signed forward and inverse reads. After the worker restarted between revalidation pages,
both reads recovered while the contiguous checkpoint remained parked. A separate redirect during
partial restoration preserved the outward transaction and withheld sparse completion. Ordered replay
committed the missing inbound copy at the new receiver and retained its native erasure proof. The
compiler emitted the same 496 diagnostics as the preceding revision, and the focused check exited zero.
[Mounted identity revalidation and redirect recovery](../../../.temp/neon-performance-audit/side-effects-wave-3/context-withdrawal/sparse-identity-refresh-exact.log)

A second publication with acknowledged receiving arms can remain temporarily deleted while the scan passes its origin.
The same source transaction records the deferred origin and both receiving scopes before it advances
the scan. The original publication retains its repair page, receiver generations, and delivery proofs.
An exact candidate lifecycle change wakes that origin through a partial index even when there is no
new Link input. A native terminal disposition keeps the historical receiver sweep on the ordered path.

Earlier unresolved effects record their first position per subject. Completing the deferred origin
releases its hold while retaining redirect witnesses and any later ordered blockers. This allows a
signed read at the repaired origin to qualify while its later lifecycle events still await projection.
Context repair sends only the receiving side whose exact membership needs work. Each new copy still
records its native provenance and projection event in the receiving transaction. A committed copy
keeps its original transaction when its peer resumes after interruption.
The first publication's settlement removes deferred holds through its existing bounded subject cleanup.
History still requires the contiguous checkpoint.

A PostgreSQL control observed a checkpoint held at 99 while the deferred origin at 201 woke after
a native restoration with no new outbox input. A newer wake rejected an older acknowledgement.
Terminal lifecycle stopped sparse grants. The deferred origin later completed behind a scan frontier
at 260, preserving the ordered blocker at 205. The scheduler used the partial ready and ordered indexes,
and deferral locked the deletion by its route, subject, and candidate key.
[Deferred origin and native wake control](../../../.temp/neon-performance-audit/side-effects-wave-3/context-withdrawal/second-held-sparse-control.log)

Mounted run `mxct42yz-d1d3222a` passed 24 tests and 622 assertions. With two frozen origins,
a third independent publication completed and qualified both signed read directions. A restarted relay
then restored the second origin's missing inbound copy and preserved the original outward transaction.
Its signed read qualified at the repaired origin while the later restoration's Link work and History
still waited for the ordered checkpoint. The focused check exited zero with the same 496 compiler
diagnostics as the preceding revision.
[Mounted two holds and reverse recovery](../../../.temp/neon-performance-audit/side-effects-wave-3/context-withdrawal/second-held-sparse-exact.log)

Coalescing the older publication into the deletion or restoration requires a supersession proof for
every old receiving key, including historical destinations and scopes in the frozen repair page.
Today's lifecycle delta records the memberships changed by that command. Use disjoint dispatch first
so the original generation can still close on its own receipts.
[Registry existence check](../../../.temp/neon-performance-audit/side-effects-wave-3/context-withdrawal/context-cutover-registry.log)

In the mounted default-worker test, a slot with 257 registrations used the same indexed request
query on two serializable attempts, for 149 foreground SQL statements including the retry.
Both Context mirrors and the completed publication were observed 1.63 seconds after the HTTP
command began. The test pins the actual consumer checkpoint commit after those effects and
then confirms that the worker drains it during shutdown. A separate fixture first registered a
Context behind a parked cursor and verified both mirrors after the later Global and Context
events drained.
[Registered worker and timing](../../../.temp/neon-performance-audit/side-effects-wave-3/context-withdrawal/native-context-cutover-worker-proven.log) ·
[Foreground and ordered repair checks](../../../.temp/neon-performance-audit/side-effects-wave-3/context-withdrawal/native-context-cutover-verified.log)

Mounted run `mxciaezb-d8a99031` passed 13 focused tests and 435 assertions. It minimized a
candidate after an outward copy, rejected the delayed inward send and removed the addressed
Global and Context memberships on both homes. Per-row removal dispositions shared their
receiving command's native transaction and position. The foreground path still walks two
registry pages at 74 registered Contexts.
[Mounted withdrawal evidence](../../../.temp/neon-performance-audit/side-effects-wave-3/context-withdrawal/native-withdrawal-final.log)

Mounted run `mxcgd34j-46dbcbf9` passed all five focused checks for the applied checkpoint prefix,
original Global envelope, interrupted receiving delivery, observed mirror membership and Book birth.
The staged command still issued 102 SQL exchanges and walked two registry pages at 74 registered
Contexts. Keep the foreground path until the background repair and its withdrawal controls qualify.
[Mounted source and receiver checks](../../../.temp/neon-performance-audit/side-effects-wave-3/context-origin/native-origin-verified.log)

A deferred repair can use the current native selection for each complete dirty edge key. The holder
command records the union of old and new normalized keys and the originating generation in the same
transaction as the Global edit. Preserve removals, qualifier filters and the inbound-only Character
target. Advance the generation and preserve outstanding keys when a later change overlaps. The
continuation seeks a bounded registry page, derives positive, suppressed or absent membership for
every obligated key under one native observation and writes it idempotently. Membership keeps its
own version from order and label metadata. A newer edit must prevent an older observation from
certifying completion. Keep the obligation when an unavailable Context can restore, unless the
worker can derive its projection from the retained policy under independent current read custody.

Arm an indexed pending range in each receiver's own partition before applying a projected change that
depends on the repair. Until arming completes, retain the previous projection and its existing eventual
read and current disclosure behavior. Acknowledge arming in the durable holder job and repeat it on
replay. The inverse check covers property-unspecified reads, keys missing from the projection and
merge survivors. The merge must arm the survivor before activating its redirect. Affected community
pages, Detail previews and Work release cards must check the range inside the snapshot that takes the
ordered limit. A caller's source watermark only proves coverage under its own completion protocol.
During repair, the affected read can wait under its budget and return an explicit retry outcome. Keep
current Context and Source checks at disclosure. Clear a range only for the active generation after the
job has receipts for both receiver sides. Confirm count omission and cursor behavior on affected reads.

The receiving contract records a publication and its monotone generation at each affected holder
or target property. A write must match and lock that pending generation in the same receiving
transaction as the page. A settlement records the terminal generation even when a provisional arm
has yet to arrive. A delayed delivery cannot reopen it or partially arm the other addressed ranges. A qualified
read seeks the first pending property at or above its requested property and checks equality. An
unqualified inverse checks the anchor prefix. In a disposable PostgreSQL probe, a plain existence
check examined 100,001 rows for a missing anchor. The ordered seek examined zero rows for the same
miss. The hit, property miss and unqualified probes visited at most one index tuple each.

The native reader and receiver tests exercised a committed sparse change while forward and inverse
reads were held. The Global result remained available. A blocked inverse could start with no row
and no property in its request. Detail used the same gate, and the Work release card returned
its affected field as unavailable. A stale receiving write failed, and settling only the outward
side left the inverse held.

Ordinary identity PREPARE checks these claims on its native receiving partition before claiming the
identity bridge. The armer checks the current redirect and bridge before recording a hold. These
checks run in serializable commands in the same home as their effects. Both competing commit orders
left exactly one owner in the native probe. Waiting after identity takes its link-write fence can
deadlock. The source worker must acknowledge all receiver arms before its first projection write.
An unsuccessful preflight releases its provisional arms and retries with a newer attempt. It must
recover the generation and per-home receipts after restart. Resolve the current terminal again when
restarting a refused preflight. Before enabling the worker, qualify the exclusion for other paths
that can publish an identity destination.
[Receiver scope and exclusion evidence](../../../.temp/neon-performance-audit/side-effects-wave-3/context-receiver/receipt.md)

The disposable PostgreSQL probe withheld both directions for missing edge membership, including a
property-unspecified inverse and a transferred survivor. A stale completion and a single receiver commit
both left the range pending. The cleared generation returned the repaired first and continuation keys.
With 50,000 unrelated pending ranges, each measured presence or absence used one index search.
A separate writer committed a range and partial projection while the reader held a repeatable-read
snapshot. The earlier snapshot kept its prior view and the next snapshot withheld the affected page.
The probe qualifies the range lookup and completion condition. Mounted acceptance still needs a
paused multi-page worker, newer local and Global edits, holder metadata refresh, restoration, Source
withdrawal, and relay restart between receiver commits. Compare write cost across registry sizes and
page latency after completion before switching off synchronous sparse deltas.
[Global adoption](../../../services/kernel/src/semantic/candidate-adoption.ts) ·
[Ordered relation pages](../../../services/kernel/src/semantic/links.ts) ·
[Sparse relation deltas](../../../services/kernel/src/semantic/link-changes.ts) ·
[Context adoption receipts](../../../.temp/neon-performance-audit/side-effects-wave-3/context-adoption/receipt.md) ·
[Context readiness receipts](../../../.temp/neon-performance-audit/side-effects-wave-3/context-readiness/receipt.md)

## Smaller shortcuts and execution order

- Empty signed Follow can use a bounded account-and-home proof, shared only with an exact check at the same
  observation boundary. It owes no target query or Follow action check. Race account fencing or movement between
  observations. Terminal Search can replace `profile: true` with a bounded engine iterator counter with equivalent
  rejection. A common term that yields few returned hits still has to trigger the same work limit.
  [Follow closure](../../../services/kernel/src/library/follow-discovery.ts#L54) ·
  [Terminal iterator gate](../../../services/kernel/src/search/terminal-discovery-window.ts#L124)
- A batched rate reservation still owes the cross-replica request budget even when the admitted write rolls back.
  Keep charging actual requests. With a four-unit window, a replica reserving four credits to admit one request
  can force a second replica to return 429 while the window still has three unused units. A stopped replica can
  strand those units for the entire window. Group requests already waiting only if the grouped command applies
  each request's exact key, expiry, and all-or-none unit debit in the native decision order. Count the bounded
  wait and use the current single-statement path as the control. Test rollback and concurrent replicas at the
  last available unit, including a multi-unit request and replay of a durable chunk.
  [Native rate admission](../../../services/kernel/src/access/write-rate.ts#L36)
- First test equal deferred birth inputs alongside one narrow Search closing witness and measure the remaining
  role-frontier contention on exact source. Run an independent Home or publication probe where a ready native
  fixture isolates the cost. Share the matched mixed run only after a probe retains the relevant guarantee and
  removes actual work. Count correct outcomes, original-offer latency, failed attempts, maintenance and backlog
  separately. The first-public 750/150/100 stress workload is the immediate qualification. A 100× claim needs its
  own measured scale and resource envelope. [Workload scoring](../../areas/performance.md#workloads-and-scoring)
