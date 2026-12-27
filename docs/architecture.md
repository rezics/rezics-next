# Architecture principles

REZICS uses a [shared index](overview.md#the-shared-index) for all knowledge. A new catalogue
vertical normally adds definitions and presentation. Each experience can choose its own projection,
consistency window, storage and serving budget. Preserve one authority for each decision.

Use the [product model](product-model.md) to separate index identity, domain records, analytics,
delivery, client and deployment. Every field can derive useful answers from admitted records.
Follow [Index & Analytics](entity-analysis.md) for provenance, grouping and coverage. A published
observation must be usable without reconstructing a private workflow or starting a runner.

Use [service boundaries](architecture/services.md) to decide which operations depend on another module,
and [module ownership](architecture/README.md) to locate the production entry point.

Choose the simplest design that meets the requirement. Prefer mature engines, extensions, libraries and standards.
A custom mechanism needs evidence of the gap it fills and a comparison with the existing alternatives.

Keep one current model for each repository-owned format. During pre-production update callers,
fixtures and local data together. Remove superseded versions, readers and writers. Do not add a
migration for discarded pre-release data. Preserve independent evidence, operational history and
the versions defined by external standards or providers. Keep the legacy reference read-only.

## Bounded operations

Start from the result the caller must be able to obtain. Choose the
[stored keys and update paths](#choose-the-data-model) together. Use the
[growth scenarios](#first-release-growth) for the system and the [product cardinalities](development/feature-design.md#research-and-capacity)
for one hot scope. A billion small lists and a single very large list stress different parts of a plan.

### From a step to a complete result

In the operation's existing Cost entry, distinguish the following quantities. Keep the product decision
with the [scope owner](scope.md#what-a-release-promises). Derive the others from the implementation.

| Question | Where a design can fail |
| --- | --- |
| Which actor can finish which operation, over what population? | A visitor lacks the owner's preparation rights. An owner benchmark says nothing about that visitor. |
| How much does one page return and how much can one step examine or change? | A small page can hide a broad scan, sort, join, history walk or dependency fanout. A seek budget can run out before the first match. |
| How does the caller finish after exhausting that step? | A worker cannot resume without a durable frontier. A retry that rereads the same prefix, a refusal or a permanent wait leaves a required case open. |
| What is the total cost under demand? | A plan retaining every match for each of `v` readers can store `v × n` rows. A fixed pool bounds occupancy while new readers wait. Show admission, useful progress, expiry and drain together. |

Follow the first input outside the fast path through the actual caller. Preserve the same scope,
predicate, order and current authorization. A late winner must win, an empty answer needs complete
coverage, and the next page needs a safe continuation. For a write, trace the last affected record
through interruption and replay. If a lifetime, byte limit or retry limit stops a valid case, record
the missing path in [area acceptance](areas/README.md) until the owner supplies it or changes the
product promise. Never infer that promise from an implementation threshold.

### Choose the data model

Sketch a read and the write that could make its answer wrong. Include the **negative**
answer. A Book without a particular tag can enter a result as soon as its last eligible
assertion is withdrawn. An empty sample of that Book's tags cannot establish absence.

| Decision | What to trace in the owning code |
| --- | --- |
| Entity or relationship? | Keep an independently editable Chapter addressable once. Give each Edition placement its own identity and order. Follow one correction through both Editions, including a repeat placement. |
| Which direction and order? | Write the bound prefix, first eligible key, tie-breaker and next key for both ends of a relation. Name the changes that can move an entry. A position-ordered credit and a name-ordered credit need different refreshes. |
| Which fields travel together? | Start with the actual requested columns. Count rows, bytes, round trips and lock time separately. Group independently routed keys by physical database and observation. Recheck current authority before disclosure. |
| What to compute at write time? | Multiply reads by saved work and edits by affected copies, index maintenance, replay and retirement. Include hot keys. Compare changing one shared name with looking up that name once per distinct visible target on a page. |
| How long can it run? | Divide remaining IDs, order positions or retained bytes by their peak consumption rate. Include retries and aborted allocations. Distinguish a per-record revision from an allocation shared by all records. Check every persisted key, parser and consumer. |

Use the [graph and write examples](areas/performance/operations.md#price-a-data-model)
before introducing another store. Compare the same projection, result order, update stream,
access decisions and recovery obligations at the same resource budget.

### Can the algorithm keep up?

Before choosing the data layout, try to disprove it with the cheapest valid input that can
exhaust a limit. Hold the output fixed. Grow the hottest key, the rejected prefix and unrelated
writes separately. Trace the actual caller and every repeated producer. Compare at least these
two cases in the existing [operation cost](areas/performance/operations.md).

- **One result after a long history.** A page containing one chapter can still read every
  revision of that chapter. An unread list can discard every acknowledged notice before its limit.
  Name the index prefix and the first key the engine can skip to. Count inputs to joins, sorts
  and deduplication. After the last eligible row, prove absence for the next page as well.
- **One change during many reads.** Price the synchronous commit and every downstream copy.
  A change stream read independently for each of `L` lists can cost `L × w` inspections per
  second at `w` writes/s, even when nothing matches. Identify which work an unrelated change
  can invalidate, which part can be shared and what each reader must still authorize.

Use the [release workload](areas/performance.md#acceptance) for the relevant callers.
If `c` execution slots must deliver `r` useful results/s, they have at most
`1,000 × c / r` occupied slot-ms per result, including failed attempts. Compare this
necessary bound with [Book creation during publication](development/performance/product-serving.md#when-to-reopen-capacity-work).
Budget CPU, I/O and lock time separately when stages overlap.

For each persisted queue, express arrivals and service in the same units. At steady input
`a` and service `s`, a backlog of `b` takes at least `b / (s − a)` seconds to clear
when rates stay constant and `s > a`. Otherwise it cannot drain under that load.
Include cleanup, retry traffic and contention for the same writer or worker. Check the age
of the oldest pending item against freshness, retention and the consumer's deadline.
A queue that can make progress only after all writers stop needs a different design.

Keep measured rates tied to their revision and workload. Label an estimate and its assumptions.
If a lower bound already fails, fix the algorithm before spending a run on it.

### Work per step

Every synchronous operation or resumable step addresses a bounded neighbourhood. State its anchors,
examined keys, expansion limits and indexed cost. Bound reads, writes, authorization, validation,
projections and cleanup.

The bound applies to the rows a design reads through its own keys, fanout and expansion limits. Physical work the
database engine does for multiversion visibility, such as skipping versions from concurrent uncommitted transactions or
versions not yet vacuumed, belongs to the engine and its maintenance. Do not build product-level budgets or custom
primitives to meter it; use ordinary indexed SQL and keep the engine's maintenance healthy.

A composed step's ceiling is the sum of its parts' finite bounds, including repeated calls.
Owners set and record the numbers. Use an indexed point or range for ordinary reads where possible.
Otherwise provide resumable stages. Moving a scan to the client leaves its cost unchanged.

Derive bounds on paper, enforce them with structural limits (full-key seeks, `LIMIT`, page and fan-out caps) and prove
them with growth checks. Do not build runtime price protocols between owners: no pre-I/O quotes, prepaid funding,
no-refill ledgers or per-profile dispatch allowances. When a contract needs a producer's cost, use the producer's
documented static bound as a constant.

Large jobs limit examined work, expanded representation and output bytes per step independently of
the logical set. Keep the accumulated result across steps without rewriting it. An accelerator must
preserve the exact contract, including negative answers.

Indexed local edits must not grow linearly with unrelated siblings or descendants. Work that consumes all n items
must take O(n) or O(n log n) total work in bounded steps, without repeated full-prefix scans. Exceptions require an
explicit product reason and measured proof.

Share coverage, progress and byte-limit contracts across owners. Each domain keeps authority over its state,
transaction, completion and effects. Reuse execution machinery only when those invariants and lifecycle agree.

Trace [one operation through its producers](areas/performance/operations.md) and measure
[total work and the delivered result](development/performance/README.md). Vary the selected population
and unrelated data independently. Separate logical growth from [physical qualification](areas/performance.md#large-data-acceptance).

## Shared capabilities

Keep the same meaning and guarantees wherever a capability is used. Verify every path promised for
[this release](scope.md#what-a-release-promises). Other kinds and interfaces can adopt the capability
and improve their experience independently over time.

One capability has one authority. Verticals, Realms, Zones and clients consume shared contracts rather than copying
their storage, query, permission or lifecycle mechanisms. Derived indexes and views do not become another authority.

The product API is the authority for business rules, permissions and state transitions. Every supported product
operation, including imports, uses the ordinary API and permission model. Fix a missing or incorrect operation at
its backend owner; do not implement it in a client or create a privileged parallel write path. Test fixtures are
not product write paths.

Definitions own semantic vocabulary. Product modules own generic behaviour. Clients compose API results into
interactions and presentation. When the same API operation works with the same inputs and persona but fails in
multiple interfaces, trace the shared client boundary first. Fix the earliest shared transport, state adapter,
interaction or component that causes the failure, and verify representative consumers. Use a page-local fix only
when the failure is specific to that page. Representation does not determine semantic meaning or authority.

### Reusing the common index

Follow an identity [across languages and sources](overview.md#one-centre-of-knowledge).
Keep a matched alias and its recorded language distinct from the display fallback. Bind each
[listing](../packages/definitions/docs/software.md#platforms-and-distribution) to its actual platform,
holder and qualifiers. An external ID needs its namespace. A common name alone cannot merge two
records. Withdrawing one source removes its contribution from affected views while independently
supported facts retain their own evidence and disclosure rules.

For each new kind of information, identify what a person can classify, rate, review or discuss.
If a meaningful action requires a second taxonomy, voting system or review store solely because of the
kind of target, fix the shared contract. When the contract already fits, identify the missing type
declaration, integration or interface and plan that work with its owner.
Record any deliberate restriction with its product or access rule. [Launch scope](scope.md) governs
availability independently of this design check.

Start with the target's stable identity and owner. Keep the thing, a particular release, a reference
to it and the place showing it distinct. A review of a software release in a Realm concerns the release.
A review of the Realm itself would need the Realm's identity and disclosure rules. A route, a synthetic
catalogue entry or a copy in a private Library cannot stand in for either target.

- **Classification.** Reuse the [Concept and scheme vocabulary](../packages/definitions/catalogue/classification.yaml).
  The owner of the classified thing records the assignment and its evidence. Classifying a private copy
  leaves the shared entry unchanged.
- **Rating.** Check that the [question](../services/kernel/src/rating/docs/votes.md#questions-votes-and-populations)
  applies to the target. Preserve its scale and revision. Identify whose votes each aggregate counts.
  A release vote stays separate from the application's score.
- **Reviews and replies.** Preserve the review's target, author and publication place. A reply addresses
  the conversation. Discovery through another page preserves the [original moderation and access rules](../services/kernel/src/content/discussions-contract.md#subject-community-feed).

When extending a capability, trace the supported paths from a contribution through an independent read,
[discovery](search/conditions.md#one-request-and-configured-kinds), correction and withdrawal.
Check each supported kind alone and then together. A mixed query can succeed when only
one kind supports a condition. Check [current disclosure](filtered-lists.md#meaning-and-indexed-observations)
for results, counts and ordering, including private state. The [cross-kind audit](research/index/shared-index.md)
shows how to locate the first missing capability.

### Resource identity

A [Resource](../packages/operations/src/resource.ts) has an owner-defined family and a stable key.
The owner controls lifecycle, access and the current address. A Subject is the catalogue family.
Book and Video Game are catalogue types. Viewing a Book as a generic Subject keeps the same identity.
A Post, its Thread and a work discussed in the Post can each change independently. Their keys stay
distinct even when two owners happen to use the same UUID.

[Paths](paths.md#how-names-resolve) map an exact local name in a selected namespace to one Resource.
One Resource can have several names. A namespace has its own ID and optional names in Root.
Public syntax selects one fixed boundary before looking up the complete local key. Ownership,
membership and access come from current authority. A shared prefix grants no rights.

Each action admits its own families and selectors. Wire fields such as `targetType` on a Follow or
`targetKind` on a reaction select a family within that action. Viewer action names stay with the
operation catalogue. Reporter history shares Content's routed Post lookup, then checks disclosure
and report-specific evidence independently. A live Collection member stores the original
`{ family, id }`. A Post's containing Thread comes from Content. A published Conversation uses its
public locator. After a Subject merge the original key survives canonical presentation and can resolve
independently again after a split. A citation that binds a revision or passage must verify that exact
selector. Resolving a title grants no permission to edit, publish, follow or rate the target.

A curated member has its own ID, order and note. Adding a reply twice creates two independently
editable occurrences. Favorites keeps one personal membership per original key, with its own privacy
and removal rules. Changing either list leaves the underlying resource under its owner's authority.

The [Kernel reader](../services/kernel/src/resource/reader.ts) takes up to 100 references before
deduplication. It groups full keys by owner and restores occurrence order, including withheld slots.
[Native readers](../services/kernel/src/resource/native.ts) check the viewer at the source. They read
a referenced Collection's title without descending into its members. Content batches parent lookups,
checks exact Posts and their ancestry, then rechecks each shared opening. Withhold a lost source from
shared projections, including captions and counts. Propagate a failed authority check as a retryable
failure when the owner cannot establish visibility.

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

The [product consistency windows](areas/performance.md#product-experience-and-freshness) guide new projections.
The [serving decision](development/performance/product-serving.md) identifies which paths can rely on them today.

### Providing content at scale

Design for [full rights coverage](overview.md#providing-the-works). Acquisition and delivery
can scale independently of the index. A catalogue Chapter has a stable Subject identity even if its
text has never been digitized. A book or edition can place that Subject in its own order. An album
or release can likewise place a composition or an identified recording. A Collection keeps its own
sequence and notes. Each placement identifies its target explicitly. A title, position, platform URL
or similarity between files cannot establish that two Subjects are identical.

Discussion, quotations and saved references target the Subject. A quotation can also specify a particular
edition, page, scene or time. A link to a published reading identifies an exact version. Resolve it
using current access at the point of use. Delivery can disappear while the catalogue entry remains.
Apply the [work check](overview.md#a-simple-check-for-every-work) in both directions.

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

The [parts guide](../packages/definitions/docs/works.md#catalogue-parts) defines the supported
relationships. The [page](subject-pages.md#works-and-their-parts) owns navigation and disclosure.

Within a hosted publication, a chapter is a [placement](../services/kernel/src/content/hosted-chapters.md).
Posts already carry revisions and can declare language. Several Books can select the same
Post revision under different titles, positions and language choices. Share verified content.
Check each Book's authority separately. A private manuscript belongs to its own Book.

Keep the work, platform listing, rights held by REZICS, deliverable file and reader's access
separate. Check the current grants and restrictions for the requested use before delivery.
An indexed record or a stored file alone grants no access. Withdrawing a file must stop the
affected delivery and any dependent disclosure. Independently supported knowledge follows
its own evidence. A credit lookup must work during a delivery outage. Reading a released chapter
by its exact identity should not require a working search index.

Time [direct delivery](research/reading-and-writing/shared-chapters.md#providing-the-works)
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
[Book exports](../apps/web/src/books/reader/reading.md#epub-delivery) illustrate the split.

### Scaling the index

The [product goal](overview.md#why-rezics-exists) requires old references to remain useful while many
new works arrive. Treat rapid growth in creation as a planning scenario. Admission to the catalogue,
availability in Search and a reader's decision to recommend a work are separate outcomes. Preserve
source, identity, version and editorial selection across publication and rebuilds. A missing vote
cannot be interpreted as a poor rating.

For launch, prove that ordinary reading, discovery and contribution work together on the
[specified host and workload](areas/performance.md#acceptance). Price the full life of a contribution,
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
The [large-data acceptance criteria](areas/performance.md#large-data-acceptance) specify additional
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

Prove logical work with the existing [three-scale native counters](../services/kernel/performance-contract.md#growth-checks)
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

Content stores original [manuscripts](../services/kernel/src/content/manuscript-store.md) in the author's account
home. The opening owns the outline. An original chapter belongs to one Book. A reused Post stays in its
discussion home under its author's control. Both use the same document format, ordered outline and release
engine. A placement selects one source and one immutable revision. Only the source owner can admit its use.

A release selects an exact immutable version under its owner's current publication authority. A point publish
changes only the selected item and affected index paths. A large selection is prepared and sealed in bounded
steps, then made current by one atomic compare-and-set under current source authority. Until activation the
previous selection remains current. Reuse this lifecycle across content; an ordinary article can publish in one
step, and a Book adds ordered membership and source rules through its
[Content contract](../services/kernel/src/content/hosted-chapters.md#authoring-and-release).

Publication selects a version. [Access](../services/kernel/src/access/README.md) and the target owner decide
what the reader may see now. [Commerce](../services/kernel/src/commerce/README.md) owns offers, payment and
eligibility for the exact paid benefit; neither an active release nor a receipt alone authorizes use. Public
metadata and protected bodies may have different visibility. An authorization proof used at activation must
remain current through that commit under the authoritative owners; a prior successful check or later read
withholding does not close the activation race.

The storage owner may reclaim an unpublished candidate only after proving terminal state and the absence of
retained references, then fencing new writes and references before bounded, resumable keyset deletion. An expired
deadline starts eligibility review. Withdrawal alone cannot establish absence of references. Preserve reachable
versions and shared storage, including exact releases, current pointers, active work and retention holds; if
retention cannot be determined, keep the data. Historical deletion and legal retention still follow the
[deletion policy](deletion.md). Reuse the lifecycle contract across owners; share an implementation only where
transaction, authority and retention invariants match.

### Content identity, publication and routed presentation

The content owner assigns the identity of a work, release, document or post. A route, publication or new
presentation continues to address that identity. Each product owns its resource identities, lifecycle
and Access actions.

A [Realm](../services/kernel/src/community/docs/settings.md#realm-commands-and-reads) can host discussions,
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

[Community](../services/kernel/src/community/README.md), [Subject pages](subject-pages.md) and [Zones](zones.md)
own the corresponding operation and routing contracts.

## Modules and boundaries

Each capability has one authority. The [module manifest](architecture/modules.json) records its
owner, files, public entries and dependencies. A product can compose capabilities without acquiring
their data. See [how to locate or change a boundary](architecture/README.md), [worked examples](architecture/bindings.md)
and [what happens when a capability disappears](research/index/product-boundaries.md).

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
[source integration](development/delivery.md#direct-source-integration) and use the
[architecture commands](architecture/README.md#commands-and-exit-codes) when investigating a boundary.

The production Kernel has one `createKernel` composition for module, route, event and resource registrations. Queue
registration completes before DBOS launch, and the composition injects one clock. Exposure, initializer and event
commit checks use their owner manifests; governance stays closed, including `read_reports`.

### Access decisions

[Access](../packages/access/README.md) compiles the permission catalogue, plans the facts needed for
a decision and explains each operand. For lists, partial evaluation produces a closed filter for SQL
over a bounded neighbourhood. The core has no runtime dependencies. Conformance vectors specify its
behavior across languages. Kernel adapters acquire facts and implement temporal storage, revocation
fences and command admission. HTTP routing stays independent of the catalogue.

Cedar is the formal reference. Revisit the engine choice if general recursion, host functions or a
solver become necessary. Compare [permission engines](research/membership-and-ownership/permissions.md)
for single decisions, list filtering and explanation. A policy decision alone
cannot establish native execution cost or verify a browser journey.

## Data access

Pure bounds arithmetic and operation descriptors belong in contracts or cores, outside service handlers and
transport adapters. Native adapters bind through service composition roots.

Writes are single-partition commands. A read may not join rows across partitions; related reads start from an
authorized native anchor and use route-first indexed keys.

Batch independent keyed reads by physical database in one `REPEATABLE READ` snapshot per database.
Use one statement per row kind, carrying each full routed key and its partition guard.
For [graph traversal](../services/kernel/src/semantic/docs/relation-visits.md#graph-read),
each node starts its own bounded local adjacency range. One depth can dispatch all of these
ranges in the same statement without joining business rows across partitions. Preserve
the traversal order and shared edge limit. Batch partition metadata by key and handle a
moved partition exactly as for its single-partition read.

Two ordered readers can seek a bounded prefix of a single native index across homes when
`core.partition_coverage` certifies all 4,096 homes active and unmoved on the same database.

- [Realm order](../services/kernel/src/search/realm-rating-native.md#complete-co-located-source)
  can read the selected score or canonical name order. Check placement and the complete inventory
  before use, at each window and at close. Prove the returned keys on their own homes in the window
  snapshot. Select routed execution only at admission. A changed placement requires restart.
- [Ordered Collection validation](../services/kernel/src/search/collection-coverage.ts) can read
  the latest Semantic and selected Rating change suffixes with their loss markers. Bind to the
  same native installation, restore and placement generation throughout. Combine only independent
  controls and ordered change keys. Check affected support against Library on the owner route.
  Missing coverage withholds the result.

Both exceptions are read-only. Keep business joins and all mutations local to their owning home.
Charge all participating rows, controls, proofs and failed attempts, including empty seeks.

Statement bounds for these reads are stated per database.

First-public-scope boundaries live in [scope](scope.md). Detailed behaviour lives in the owning product document or
module README.
