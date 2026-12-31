# Architecture principles

A new catalogue vertical usually adds definitions and presentation to the
[shared index](../overview.md#the-shared-index). Each experience can choose its projection,
consistency window, storage and serving budget. Keep one authority per decision.

- Use the [product model](../products/model.md) to separate identity, domain records,
  analytics, delivery, client and deployment. [Index & Analytics](../capabilities/catalogue/entity-analysis.md)
  governs provenance, grouping and coverage. Any field can derive answers from
  admitted records. Published observations must stand alone without a private workflow or runner.
- Check [service boundaries](services.md) for dependencies and
  [module ownership](README.md) for production entry points.
- Prefer the simplest mature engine, extension, library or standard that works.
  Show the unmet need and compare alternatives before writing a custom mechanism.
- Keep one current model per repository-owned format. Before release, replace superseded readers, writers,
  fixtures and local data together. Skip migrations for discarded data. Preserve independent
  evidence, operational history, external versions and the read-only legacy reference.

## Bounded operations

Start with a result the caller needs. Design [keys and updates](#choose-the-data-model)
together. Check both [system growth](#first-release-growth) and [one hot scope](../design/README.md#research-and-capacity).
A billion small lists and one huge list stress different parts of a plan.

### From a step to a complete result

Take the promise from the [scope owner](../products/scope.md#what-a-release-promises).
Separate a [preview, choice or operation on the complete set](../design/README.md#research-and-capacity).
In the operation’s existing Cost entry, follow the first input beyond the fast path.

| Derive from the caller | Failure to rule out |
| --- | --- |
| Actor, operation and population | A visitor cannot use the curator’s preparation rights. |
| Output and work examined or changed per step | A short page hides a long scan, sort, join, history walk or fanout. |
| Authorized path to completion | Refusal, endless waiting or restarting at the same prefix leaves a required case open. Persist the frontier. |
| Total under demand | Keeping `n` matches for each of `v` readers can cost `v × n` rows. Price admission, progress, queueing, expiry and drain. |

Preserve scope, predicate, order and current authority. A late winner must win.
Prove empty results and safe continuation. Trace writes through interruption and replay
to the final affected record. Track missing paths in [area acceptance](../areas/README.md)
until fixed or the owner changes the promise. An implementation limit cannot set product scope.

### Choose the data model

Pair a read with a write that can invalidate it. Include negative results.
Withdrawing the last eligible tag can admit a Book. Sampling its tags cannot prove absence.

| Decision | Trace in the owning code |
| --- | --- |
| Entity or relationship? | Store one editable Chapter. Give each Edition placement its own identity and order. Follow a correction through two Editions and a repeated placement. |
| Direction and order | For both ends give the index prefix, first eligible key, tie breaker, next key and changes that move entries. Renaming a creator affects name order differently from position order. |
| Which fields travel together? | Count requested rows, bytes, round trips and lock time. Group routed keys by database and observation. Recheck authority before disclosure. |
| What to precompute? | Compare saved lookups per distinct visible target with edits times affected copies, index maintenance, replay and retirement. Include hot keys. |
| Lifetime | Divide remaining IDs, positions or bytes by peak use including retries and aborted allocations. Distinguish global allocation from per-record revisions. Check stored keys, parsers and consumers. |

For [storage estimates](../../scripts/performance/README.md#mixed-record-placement),
count logical objects once. Separate rows at commit, later expansion and peak overlap.
A Book can retain one compact inventory whose roles expand on demand. Price its
variable payload separately. A fixed-width lower bound can rule out a device
but cannot show that data, indexes and rebuilds will fit.

Before adding a store, compare the same projection, order, updates, rights and
recovery at a fixed budget. See the [graph and write examples](../areas/performance/operations.md#price-a-data-model).

### Can the algorithm keep up?

Find the cheapest valid input that breaks a bound. Hold output fixed. Grow the hottest
key, rejected prefix and unrelated writes independently. Trace every repeated producer
in the [operation cost](../areas/performance/operations.md).

- **One result after a long history.** Reading one chapter could scan its revisions.
  Unread notices could skip every acknowledgement. Show where each index can seek.
  Count join, sort and deduplication inputs through proof of exhaustion.
- **One change during many reads.** Count commit and downstream copies. At `w` writes/s,
  `L` independent lists can inspect `L × w` changes/s with zero matches.
  Identify unrelated invalidations, shared work and each reader’s authorization.

For the [release workload](../areas/performance.md#acceptance), `c` slots delivering `r` useful
results/s allow at most `1,000 × c / r` occupied slot-ms per result including failures.
Budget CPU, I/O and lock time separately. See [Book creation](../development/performance/product-serving.md#when-to-reopen-capacity-work).

For each durable queue measure arrivals `a` and service `s` in the same units per second.
At constant rates, backlog `b` takes at least `b / (s − a)` seconds to clear if `s > a`.
Otherwise it cannot drain. Include cleanup, retries and contention. Compare oldest age
with freshness, retention and caller deadlines. Requiring all writers to stop fails this check.

Identify the revision and workload for measurements and the assumptions for estimates.
Fix a failing lower bound before spending a run.

### Work per step

Bound reads, writes, authorization, validation, projections and cleanup for each request
or resumable step. State anchors, examined keys, expansion and indexed cost. Add all
nested calls including repeats. Use each producer's documented static limits. Avoid
runtime price protocols, quotes, funding ledgers and dispatch allowances.

Enforce bounds with indexed points or full-key ranges, `LIMIT`, page, fanout and byte caps.
For larger jobs persist progress without rewriting prior output. Bound examined work,
expanded representation and output bytes independently. Count client work too.
Accelerators preserve exact answers including negatives.

Count work through product keys. Leave multiversion visibility, including uncommitted
and unvacuumed versions, to the database. Use indexed SQL and maintain the engine.

Local indexed edits cannot grow linearly with unrelated siblings or descendants.
Processing all `n` items takes O(n) or O(n log n) total in bounded steps without repeated
full-prefix scans. Exceptions require an explicit product reason and measured proof.

Share coverage, progress and byte-limit contracts. Each owner controls state, transactions,
completion and effects. Share execution only when invariants and lifecycles agree.
Use [growth checks](../areas/performance/operations.md) to vary selected and unrelated
populations independently. Measure [work through delivery](../development/performance/README.md).
Keep [physical qualification](../areas/performance.md#large-data-acceptance) separate.

## Shared capabilities

Verticals, Realms, Zones and clients share contracts for storage, queries, permissions
and lifecycle. A derived view has no independent authority. Verify every promised
path in [this release](../products/scope.md#what-a-release-promises). Other interfaces can adopt it later.

Definitions own vocabulary. Product modules own behavior. All product operations,
including imports, use the ordinary API for rules, permissions and state changes.
Follow [agent-native operation design](agent-native.md) for callable entry points,
discovery, confirmation and recovery. Fix missing behavior at the owning operation.
Clients cannot bypass that API. Test fixtures are outside the product write path.

Clients compose results into interactions. When the same API succeeds for the same
inputs and persona but several interfaces fail, fix the earliest shared transport,
adapter, interaction or component. Verify representative consumers. Reserve local fixes
for local defects. Presentation cannot change meaning or authority.

### Reusing the common index

Follow an identity [across languages and sources](../overview.md#one-centre-of-knowledge).
Keep the matched alias and its language distinct from the display fallback. External IDs require
a namespace. Bind each [listing](../../packages/definitions/docs/software.md#platforms-and-distribution)
to its platform, holder and qualifiers. A shared name cannot establish identity.

For a new Type, trace what people can classify, rate, review and discuss. Use the
[relationship model](../capabilities/catalogue/relationship-model.md) to identify the target, occurrence, authority and
meaning of a change. Extend a shared capability where necessary. Record deliberate limits
with the product or access rule. [Release scope](../products/scope.md) governs availability.

Trace a contribution through independent reading, [discovery](../capabilities/search/conditions.md#one-request-and-configured-kinds),
correction and withdrawal. Exercise each kind separately and together. A mixed query may hide
a missing capability. Check [current disclosure](../capabilities/search/filtered-lists.md#meaning-and-indexed-observations)
for rows, counts and order. [Cross-kind audit](../research/index/shared-index.md)

### Resource identity

A [Resource](../../packages/operations/src/resource.ts) has an owner-defined family and a stable key.
The owner controls lifecycle, access and the current address. Book and Video Game are Types in
the Subject family. Two owners can use the same UUID for different resources.

[Paths](../capabilities/accounts/paths.md#how-names-resolve) map one exact local name in a namespace to one Resource.
A Resource may have several names. Each namespace has an ID and optional names in Root. Resolve
the public boundary before the full local key. Neither the prefix nor a resolved link grants
authority. Follow the [original key and exact selector](../capabilities/catalogue/relationship-model.md#identify-the-occurrence)
through edits, merges and disclosure.

### Serving a shared Subject

A writer commits the authoritative change, retry identity, receipt and durable effects in the owning
transaction. Use the existing PostgreSQL event log and workers. Acknowledgement must survive process loss.
A worker can replay a change after applying it and before acknowledging it. Publish only against the same
source identity, generation and revision. An older attempt cannot roll back a newer selection or withdrawal.
Keep a bounded rebuild path from the owning data.

Model a read as shared content, current disclosure and a private overlay. A published representation may
answer the part it proves. Avoid rerunning the original computation just to produce identical bytes. Preserve
every dependency that changes the answer, including absence. Never reuse a viewer decision, signed capability,
paid grant or personal state across people. Check withdrawals, erasure and current authority independently of
ordinary publication. If the projection cannot establish the promised answer, use a bounded authorized read
or the owner's explicit unavailable state. Never return a stale positive or infer absence from an incomplete read.

For a Character, retain one Global selection per released property and language. A community can reference
that selection or own an independent local choice, even when both currently say the same thing. Store a local
choice by identity. A Global correction leaves pins and old citations intact. A direct entry needs no Realm.
An encyclopedia page, a search card and a forum reference use different fields. Do not synchronously enumerate
all adopting communities to edit one shared value. When copies are necessary, bound publication and withdrawal
work separately and prevent disclosure while the affected copy cannot be verified.

The [product consistency windows](../areas/performance.md#product-experience-and-freshness) guide new projections.
The [serving decision](../development/performance/product-serving.md) identifies which paths can rely on them today.

### Providing content at scale

Design for [full rights coverage](../overview.md#providing-the-works). Acquisition and delivery
can scale independently of the index. A catalogue Chapter has a stable Subject identity even if its
text has never been digitized. A book or edition can place that Subject in its own order. An album
or release can likewise place a composition or an identified recording. A [Collection Subject](../capabilities/library/collection-subjects.md)
uses that same ordered membership interface for mixed resources. Each placement identifies its target explicitly. A title, position, platform URL
or similarity between files cannot establish that two Subjects are identical.

Discussion, quotations and saved references target the Subject. A quotation can also specify a particular
edition, page, scene or time. A link to a published reading identifies an exact version. Resolve it
using current access at the point of use. Delivery can disappear while the catalogue entry remains.
Apply the [work check](../overview.md#a-simple-check-for-every-work) in both directions.

Keep four decisions independent in the data and in the interface.

1. A Subject identifies a work, component, version, performance or file. A name in its own language
   can be sufficient to start. Keep unresolved evidence as a sourced note until someone can identify it.
2. A statement places that identity in an ordered list or connects it to another work. Each use has
   its own holder, target and optional occurrence key. Read the reverse direction from the same
   statement. Reordering changes the position without changing the occurrence or creating a new work.
3. Discussion, quotations and attribution can address the exact Subject. A source locator can identify
   the edition, performance, page, section, step or time consulted. Keep an earlier locator intact
   when a contributor gives the part an independent identity.
4. A service resolves access to a particular reading, recording, video, download or store listing
   when requested. Removing that service cannot be a cascade delete of the catalogue.

The [parts guide](../../packages/definitions/docs/works.md#catalogue-parts) defines the supported
relationships. The [page](../capabilities/catalogue/subject-pages.md#works-and-their-parts) owns navigation and disclosure.

Within a hosted publication, a chapter is a [placement](../../services/kernel/src/content/hosted-chapters.md).
Posts already carry revisions and can declare language. Several Books can select the same
Post revision under different titles, positions and language choices. Share verified content.
Check each Book's authority separately. A private manuscript belongs to its own Book.

Keep the work, platform listing, rights held by REZICS, deliverable file and reader's access
separate. Check the current grants and restrictions for the requested use before delivery.
An indexed record or a stored file alone grants no access. Withdrawing a file must stop the
affected delivery and any dependent disclosure. Independently supported knowledge follows
its own evidence. A credit lookup must work during a delivery outage. Reading a released chapter
by its exact identity should not require a working search index.

Time [direct delivery](../research/reading-and-writing/shared-chapters.md#providing-the-works)
separately. Use the combined path from discovery to first usable content and a return to the
same location to judge a release. A successful metadata response only measures one step.

## Delivery and growth

### Where to generate files

Remove work that produces no result for the caller first. A directory can check whether a file is
available without packaging it. A preview can read only the entries it displays. Then decide who
will consume the bytes and how often the same input will produce the same file.

- Prefer the device for personal exports, local imports and interactive transformations when it
  already holds the inputs or may receive them for that purpose. Send only the required data.
  Avoid an intermediate archive that the device would immediately unpack. Move expensive work off
  the UI thread, bound memory and cancel pending delivery when the visit or account changes.
- For repeated, identical downloads, reuse the rendered output when retention is allowed. Include
  the exact revisions, language, resources, options and renderer version in the reuse boundary.
  Bound storage and lifetime. Recheck current authority before each delivery, including cache hits.
- Keep a direct file response for external readers, crawlers and clients that cannot run the
  application. Use the same format implementation across clients where possible. A failed local
  export can offer that response without silently repeating a refused request.
- The service owns authorization, validation of writes and shared background processing. Permission
  to receive a rendered file does not imply permission to receive its sources. Keep transformations
  on the service when source disclosure would exceed the grant.

Compare CPU time, transfer size, device memory and time to a usable result on both cold and repeated
requests. A smaller server workload can still make an export slower on a constrained device.
[Book exports](../../apps/web/src/books/reader/reading.md#epub-delivery) illustrate the split.

### Scaling the index

The [product goal](../overview.md#why-rezics-exists) requires old references to remain useful while many
new works arrive. Treat rapid growth in creation as a planning scenario. Admission to the catalogue,
availability in Search and a reader's decision to recommend a work are separate outcomes. Preserve
source, identity, version and editorial selection across publication and rebuilds. A missing vote
cannot be interpreted as a poor rating.

For launch, prove that ordinary reading, discovery and contribution work together on the
[specified host and workload](../areas/performance.md#acceptance). Price the full life of a contribution,
including indexing, corrections, withdrawal, storage, replication and recovery. Count unsuccessful
attempts and the time spent repairing failures. A faster acknowledgement that leaves an ever older
queue of unpublished work cannot support a growing catalogue.

Vary creation rate, retained population, references to a popular item and audience size independently.
Check an existing reader's continuation and a fresh reader's results during new arrivals. Include a
correction and a withdrawal during a worker interruption. Record the oldest outstanding change, work
per accepted change, usable reads per offered visit and time to recover with arrivals still running.
Charge shared work once and include each affected owner's real maintenance cost.

Plan for a distributed system by identifying which owner can commit each change, where retries meet
the original receipt and how a consumer catches up after disconnection. Keep common reads local to the
necessary owners. When sustained demand or recovery time exceeds a measured resource budget, move the
constrained work independently. Demonstrate safe replay and handoff, the cost of cross-owner calls
and continued service for unrelated partitions before relying on the new placement. Compare against
the existing deployment with the same durability, disclosure and operator workload.

### First-release growth

Design for several billion logical records. Use 1 billion and 3 billion as planning scenarios.
They establish no fixed object mix, population cap, production measurement or permission to seed production.
The [large-data acceptance criteria](../areas/performance.md#large-data-acceptance) specify additional
deployment workloads. Apply [complete-result reasoning](#from-a-step-to-a-complete-result) to each
admitted actor and operation before estimating its cost.

Use each owner's existing Cost entry, with distinct variables: global population `N`; largest relevant partition or
hot key `H`; actually selected or changed population `n`; page count `k_rows` and admitted bytes `k_bytes` (the two
units of `k`); query fanout `p`. Vary `N` and `H` independently of `n` and `k`. Name the indexed relations and key
prefixes: a seek costs `O(log N)` in a global index or `O(log H)` in a partition-local index, not a constant probe.
For each operation, record concrete ceilings or admitted inputs for candidate keys, reads including nested
authorization, index probes, locks and lock duration, writes, events, peak heap, transferred/stored bytes and retries.
Include indirect effects, cascades, projections and cleanup. Set finite page, byte, fanout and per-step ceilings;
response size alone does not bound any of these costs.

- **Point operations:** use exact full-key indexed access. Bound the number of candidate keys and nested reads,
  authorization operands, probes, locks, changed rows and events independently of `N` and `H`, plus their index
  descent and admitted body bytes. Denial and absence obey the same bound.
- **Ordinary cursor pages:** where the filter/order/disclosure contract admits a merged indexed range, examine
  at most `k_rows + p` candidates, including source lookahead. With at most `a` nested indexed reads/authorization
  probes per candidate, charge up to `p + a (k_rows + p)` probes plus the range reads. Derive their global/local
  descent costs separately; without nested probes the range costs `O(p log N + k_rows)` in a global index.
  Heap and transfer grow only with the admitted page representation and `k_bytes`. Cap `p` and `a`; cursor depth
  adds no prefix scan. A plan fetching a page per source must instead charge up to `p k_rows` candidates.
  Reads take no mutation locks and produce no writes/events unless the owner names and bounds those effects.
  Named exceptions such as residual disclosure filtering, exact counts or unindexed sorting state their actual
  candidate, scan, sort and authorization cost in `N`, `H`, `n` and `p`. Bound the next step and persist continuation,
  or supply an indexed point/staged alternative; a short or denied page cannot hide discarded candidates.
- **Local changes:** changing one chapter touches only that chapter and bounded affected index paths, independent
  of book size except indexed seeks. One status step updates bounded progress/frontier state without reading or
  rewriting accumulated progress. Charge affected index entries, history and events explicitly; a small response
  does not make a whole-book validation or progress rewrite local.
- **Whole-scope work:** enumerate the actual scope `n` in total `O(n)` or `O(n log n)` logical work, with the
  separately derived indexed-seek costs. Keep a persistent frontier committed with each step's effects, finite
  examined keys, writes, events, bytes, heap and lock duration, and no repeated full-prefix scans. Schedule fairly
  across scopes/homes so a large or hot scope cannot starve others. State the admitted concurrent-change and restart
  semantics. Sum all steps: for `w` row writes and `i` maintained index entries per row, charge `O(w i)` index
  mutations plus their seek costs, emitted events and serialized bytes separately from page size. Count every
  failed/replayed attempt's reads, locks, writes and bytes; bound retries per invocation, persist resumable work on
  exhaustion and make replay effects idempotent. State total retry assumptions instead of claiming a finite
  completion bound under unlimited contention.

Prove logical work with the existing [three-scale native counters](../../services/kernel/performance-contract.md#growth-checks)
and the operation owner’s Cost entry. Grow unrelated population and
history independently, and exercise skew/hot homes, deep cursors, denied and empty results. Compare native access
plans across scales, including candidate removal and nested authorization/index probes; measure request/response,
stored and expanded bytes and peak heap where meaningful. Small fixtures test the derivation, not billion-row
capacity. Keep native evidence distinct from portable/source evidence; no new checklist or whole-site gate follows.

Derive physical capacity separately for both population scenarios under named workload and storage assumptions:
object/relationship/history mix, size distributions, retention, request mix, concurrency, arrival rates and skew.
Estimate primary bytes as the sum of each population times its measured per-record bytes, then itemize index and
search amplification, WAL rate/retention, replicas, temporary space and free-space headroom. State active partition
placement, working-set memory and I/O, hot-key lock contention and serialized service rates; sharding does not split
a required write order. Compare measured service rates with foreground arrivals and background maintenance demand.
For a backlog `B`, arrival rate `lambda` and sustainable drain rate `mu` in the same work units, catch-up takes
`B / (mu - lambda)` only when `mu > lambda`; otherwise it cannot drain under those assumptions. Include index,
event and retry amplification in those rates. Report estimates and their assumptions separately from measured
deployment results: neither a small fixture, a shard count nor a Big-O derivation proves deployed capacity.

### Release selection and retention

Content stores original [manuscripts](../../services/kernel/src/content/manuscript-store.md) in the author's account
home. The opening owns the outline. An original chapter belongs to one Book. A reused Post stays in its
discussion home under its author's control. Both use the same document format, ordered outline and release
engine. A placement selects one source and one immutable revision. Only the source owner can admit its use.

A release selects an exact immutable version under its owner's current publication authority. A point publish
changes only the selected item and affected index paths. A large selection is prepared and sealed in bounded
steps, then made current by one atomic compare-and-set under current source authority. Until activation the
previous selection remains current. Reuse this lifecycle across content; an ordinary article can publish in one
step, and a Book adds ordered membership and source rules through its
[Content contract](../../services/kernel/src/content/hosted-chapters.md#authoring-and-release).

Publication selects a version. [Access](../../services/kernel/src/access/README.md) and the target owner decide
what the reader may see now. [Commerce](../../services/kernel/src/commerce/README.md) owns offers, payment and
eligibility for the exact paid benefit; neither an active release nor a receipt alone authorizes use. Public
metadata and protected bodies may have different visibility. An authorization proof used at activation must
remain current through that commit under the authoritative owners; a prior successful check or later read
withholding does not close the activation race.

The storage owner may reclaim an unpublished candidate only after proving terminal state and the absence of
retained references, then fencing new writes and references before bounded, resumable keyset deletion. An expired
deadline starts eligibility review. Withdrawal alone cannot establish absence of references. Preserve reachable
versions and shared storage, including exact releases, current pointers, active work and retention holds; if
retention cannot be determined, keep the data. Historical deletion and legal retention still follow the
[deletion policy](../capabilities/accounts/deletion.md). Reuse the lifecycle contract across owners; share an implementation only where
transaction, authority and retention invariants match.

### Content identity, publication and routed presentation

The content owner assigns the identity of a work, release, document or post. A route, publication or new
presentation continues to address that identity. Each product owns its resource identities, lifecycle
and Access actions.

A [Realm](../../services/kernel/src/community/docs/settings.md#realm-commands-and-reads) can host discussions,
admit members and enforce moderation decisions from its first day. Its optional Context selects an
editorial view of the encyclopedia. While the Realm has no Context, catalogue features stay absent.
Selecting a Context later keeps the same Realm and discussions. A chapter can likewise cite a Subject
without becoming a catalogue entry. The manuscript owns the references on each saved version, and
the encyclopedia decides which entries the reader can open.

A Realm publication records which content is admitted in that venue and which venue rules apply. A Zone route
selects a configured document over its admitted catalogue scope or mounted Collection. A scoped route resolves
that actual publication or source and checks the content and venue authorities it uses. Its URL alone supplies
no authorization. An outbound link can address another venue without admitting the destination into the current
one. The discussion contract supplies the thread target and visibility independently of the selected renderer.

[Community](../../services/kernel/src/community/README.md), [Subject pages](../capabilities/catalogue/subject-pages.md) and [Zones](../capabilities/zones/README.md)
own the corresponding operation and routing contracts.

## Modules and boundaries

Each capability has one authority. The [module manifest](modules.json) records its
owner, files, public entries and dependencies. A product can compose capabilities without acquiring
their data. See [how to locate or change a boundary](README.md), [worked examples](bindings.md)
and [what happens when a capability disappears](../research/index/product-boundaries.md).

| Kind | Responsibility |
| --- | --- |
| Contract | Vocabulary, schemas and portable values |
| Core | Pure rules |
| Application | Use cases expressed over ports |
| Adapter | Effects and runtime bindings, including Elysia, Postgres, DBOS and Web |
| Composition root | Selection and wiring of implementations for one process |
| UI or transport library | Reusable presentation or client transport |

### Dependency rules

1. Each capability has exactly one registered mechanism and one owner. A second registry or ledger for the same
   concept is refused.
2. Cross-module imports go through declared public entries only, including type-only and generated imports.
3. The module graph is acyclic, and dependencies point from adapters and applications toward cores and contracts. No
   new value-import cycle is admitted anywhere. Shared numeric limits used across runtime dependency cycles live in
   a leaf module with no runtime imports; implementation modules import or re-export those values.
4. Cores and contracts are pure: no Elysia, `pg`, SQL, DBOS, React, runtime modules, environment, network, filesystem,
   clock or randomness. Time, IDs and facts arrive as values.
5. Adapters own effects, applications own use cases, and only composition roots choose implementations.
6. Each operation's wire and security metadata comes from one declarative operation descriptor, checked statically.
7. Shared code becomes a package under `packages/<capability>` only with a complete contract, conformance tests and
   two production consumers, or a recorded standalone requirement. A package never imports a service or an app.
8. Existing violations are listed in a ratchet baseline with an owner and a reason. The baseline may only shrink.
9. Importing a Kernel source file never evaluates values from another repository module, including workspace
   packages. Module initializers defer imported reads and calls behind functions or memoized getters; callers obtain
   the value at use. Shared literal data may be imported from a literal-only leaf with no runtime imports. Function
   bodies and instance fields are deferred; class inheritance, static fields, local initializer calls and registry
   construction are eager. Third-party packages are outside this repository graph. Process entry points run only
   when explicitly launched. Composition roots collect declared registrations before starting their resources.

The integrating manager routes new violations to the responsible owner. Follow
[source integration](../development/delivery.md#direct-source-integration) and use the
[architecture commands](README.md#commands-and-exit-codes) when investigating a boundary.

The production Kernel has one `createKernel` composition for module, route, event and resource registrations. Queue
registration completes before DBOS launch, and the composition injects one clock. Exposure, initializer and event
commit checks use their owner manifests; governance stays closed, including `read_reports`.

### Access decisions

[Access](../../packages/access/README.md) compiles the permission catalogue, plans the facts needed for
a decision and explains each operand. For lists, partial evaluation produces a closed filter for SQL
over a bounded neighbourhood. The core has no runtime dependencies. Conformance vectors specify its
behavior across languages. Kernel adapters acquire facts and implement temporal storage, revocation
fences and command admission. HTTP routing stays independent of the catalogue.

Cedar is the formal reference. Revisit the engine choice if general recursion, host functions or a
solver become necessary. Compare [permission engines](../research/membership-and-ownership/permissions.md)
for single decisions, list filtering and explanation. A policy decision alone
cannot establish native execution cost or verify a browser journey.

## Data access

Pure bounds arithmetic and operation descriptors belong in contracts or cores, outside service handlers and
transport adapters. Native adapters bind through service composition roots.

Writes are single-partition commands. A read may not join rows across partitions; related reads start from an
authorized native anchor and use route-first indexed keys.

Batch independent keyed reads by physical database in one `REPEATABLE READ` snapshot per database.
Use one statement per row kind, carrying each full routed key and its partition guard.
For [graph traversal](../../services/kernel/src/semantic/docs/relation-visits.md#graph-read),
each node starts its own bounded local adjacency range. One depth can dispatch all of these
ranges in the same statement without joining business rows across partitions. Preserve
the traversal order and shared edge limit. Batch partition metadata by key and handle a
moved partition exactly as for its single-partition read.

These ordered readers can seek a bounded prefix of a single native index across homes when
`core.partition_coverage` certifies all 4,096 homes active and unmoved on the same database.

- [Realm order](../../services/kernel/src/search/realm-rating-native.md#complete-co-located-source)
  can read the selected score or canonical name order. Check placement and the complete inventory
  before use, at each window and at close. Prove the returned keys on their own homes in the window
  snapshot. Select routed execution only at admission. A changed placement requires restart.
- [Ordered Collection validation](../../services/kernel/src/search/collection-coverage.ts) can read
  the latest Semantic and selected Rating change suffixes with their loss markers. Bind to the
  same native installation, restore and placement generation throughout. Combine only independent
  controls and ordered change keys. Check affected support against Library on the owner route.
  Missing coverage withholds the result.
- [Work question discovery](../../services/kernel/src/rating/docs/questions.md#find-a-work-question-across-realms)
  reads up to 21 active caption keys. Validate placement on each page and bind the generation
  to the cursor. Check current Realm disclosure and hydrate admitted definitions by exact key
  on the same snapshot. Each question and its Realm share a home.
- [Video Studio](../../services/kernel/src/content/video/operations.md#capacity-and-recovery)
  uses full coverage for staff queues. Seek at most 13 submissions, check the first 12 and close
  that page under the same generation. Recheck the exact account, Subject and current presentation
  before returning decisions or release details. The uploader's own queue uses the account home.
- [Video appearances in Posts](../../services/kernel/src/content/video/posts.md) read up to
  13 candidate keys for an admitted work. Bind the placement generation to the sealed cursor
  and recheck coverage at close. Resolve each Post through its own current disclosure before
  returning any citation. Standalone placement checks use the Post home directly.

These exceptions are read-only. Keep business joins and all mutations local to their owning home.
Charge all participating rows, controls, proofs and failed attempts, including empty seeks.

Statement bounds for these reads are stated per database.

First-public-scope boundaries live in [scope](../products/scope.md). Detailed behaviour lives in the owning product document or
module README.

### Placement dependencies

Keep the [route contract](../../services/kernel/src/route/contract.ts) stable when placement changes.
65,536 routes identify 4,096 logical homes. These numbers describe address space. The working set,
serialized write cost, live drain margin and recovery budget decide when to change physical placement.
Keep Main's modules together while one deployment meets those budgets. Scale an independent consumer
or rebuild a derived index at its existing owner when that is the measured constraint. Moving an
entire home leaves a single hot ordering key serial.

Use [one-home observations](../../services/kernel/scripts/placement/README.md) to identify a source
and the work at risk. The following cases explain where a proposed move changes behavior.

| Dependency | Behavior when a home is fenced or moved | Requirement before a placement change |
| --- | --- | --- |
| [Point reads](../../services/kernel/src/database/read-snapshot.ts) and single-home commands | Fenced rows can serve reads that require no active writer. A moved home withholds its result. Initial commands require the owning writer. | Keep receipts and the original ordering domain with the owner. Preserve idempotency across response loss. |
| [Feed cleanup](../../services/kernel/src/content/feed-publication.md#retention-and-recovery) and [poll disposal](../../services/kernel/src/content/community-poll-erasure.ts) | Independent active homes can make progress. An empty local cleanup range leaves a global obligation pending. | Persist progress at the owner and revisit every skipped home. |
| [ISBN resolution](../../services/kernel/src/semantic/isbn-editions.ts) and the ordered readers above | A missing certification can invalidate the whole result even for an unrelated fence. Only readers with an admitted routed alternative may select it. | Establish complete routed ordering with disclosure checks, or keep the affected feature on its certified placement. |
| [Library deletion](../../services/kernel/src/library/erasure-participant.ts) and [original-copy roles](../../services/kernel/src/access/live-copy-erasure.ts) | Incomplete owner coverage blocks terminal proof. | Retain every original obligation and collect matching native evidence before acknowledgement. |
| [Prepared Main writes](../../services/platform/README.md#storage-and-recovery-prerequisites) and [workflow history](../operations/database-restore.md) | The original installation still owns decisions and recovery. | Carry the unresolved tail, restore identity and writer fences through independently qualified recovery. |

The single-store snapshot adapter cannot dispatch a distributed query. An independent reader needs its
own explicit owner protocol and completion proof. A second physical writer requires a separate decision
and qualification, including recovery after an interrupted transfer. Neither a route count nor a clean
observation establishes those properties.
