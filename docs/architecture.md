# Architecture principles

REZICS uses a [shared index](README.md#the-shared-index) for all knowledge. A new catalogue
vertical normally adds definitions and presentation. Each experience can choose its own projection,
consistency window, storage and serving budget. Preserve one authority for each decision.

Use the [product model](product-model.md) to separate index identity, domain records, analytics,
delivery, client and deployment. Every field can derive useful answers from admitted records.
Follow [Index & Analytics](entity-analysis.md) for provenance, grouping and coverage. A published
observation must be usable without reconstructing a private workflow or starting a runner.

Choose the simplest design that meets the requirement. Prefer mature engines, extensions, libraries and standards.
A custom mechanism needs evidence of the gap it fills and a comparison with the existing alternatives.

Repository-owned models, contracts, formats and protocols have one canonical v1 baseline while the product remains
unreleased. Remove superseded readers, writers, version selectors, compatibility adapters and duplicate models
instead of preserving compatibility with versions that never shipped. Update producers, consumers and owner documents
together. A cleanup is a model repair, not a blind renaming of version constants or loss of current behavior.

When existing development state needs conversion or rebuilding, perform a bounded one-time operational migration,
preserving records and evidence that remain useful. Do not make a permanent runtime compatibility path for that
maintenance. Database migration history and operational evidence are not redundant model versions. Third-party
protocols, provider APIs and standards retain their defined versions. The legacy reference stays read-only.

Every synchronous operation or resumable step addresses a bounded neighbourhood. State its anchors, examined keys,
expansion limits and indexed cost. Bound reads, writes, authorization, validation, projections and cleanup. A response
limit does not bound a scan, sort, join, history walk or dependency fanout.

The bound applies to the rows a design reads through its own keys, fanout and expansion limits. Physical work the
database engine does for multiversion visibility, such as skipping versions from concurrent uncommitted transactions or
versions not yet vacuumed, belongs to the engine and its maintenance. Do not build product-level budgets or custom
primitives to meter it; use ordinary indexed SQL and keep the engine's maintenance healthy.

A composed step's ceiling is the derived sum of its parts' finite bounds. Owners set and record the numbers. When an
ordinary journey needs more input than one bounded request, provide an indexed point operation or a resumable staged
path. Raising the constant or routing a full scan to the client does not supply that path.

Derive bounds on paper, enforce them with structural limits (full-key seeks, `LIMIT`, page and fan-out caps) and prove
them with growth checks. Do not build runtime price protocols between owners: no pre-I/O quotes, prepaid funding,
no-refill ledgers or per-profile dispatch allowances. When a contract needs a producer's cost, use the producer's
documented static bound as a constant.

Large jobs make bounded, resumable progress. Bound each step's examined work, expanded representation and output
bytes independently of the total logical set. A page, batch, input envelope or synchronous work budget bounds a step,
not the lifetime size of a logically unbounded collection, ordered structure or complete release. A step must not
require rewriting the accumulated result. Partial evidence must not prove absence; an accelerator preserves the exact
contract.

Indexed local edits must not grow linearly with unrelated siblings or descendants. Work that consumes all n items
must take O(n) or O(n log n) total work in bounded steps, without repeated full-prefix scans. Exceptions require an
explicit product reason and measured proof.

Share coverage, progress and byte-limit contracts across owners. Each domain keeps authority over its state,
transaction, completion and effects. Reuse execution machinery only when those invariants and lifecycle agree.

Decision: adopt the distinction between step bounds and supported data size above from the
[pinned universal scalability audit](research/universal-scalability-audit.md) and its
[follow-up](research/universal-scalability-follow-up.md). Use them as an owner-review queue and evidence index;
adoption does not establish implementation.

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

Follow an identity [across languages and sources](README.md#one-centre-of-knowledge).
Keep a matched alias and its recorded language distinct from the display fallback. Bind each
[listing](../packages/definitions/README.md#platforms-and-distribution) to its actual platform,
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
- **Rating.** Check that the [question](../services/kernel/src/rating/README.md#questions-votes-and-populations)
  applies to the target. Preserve its scale and revision. Identify whose votes each aggregate counts.
  A release vote stays separate from the application's score.
- **Reviews and replies.** Preserve the review's target, author and publication place. A reply addresses
  the conversation. Discovery through another page preserves the [original moderation and access rules](../services/kernel/src/content/README.md#subject-community-feed).

When extending a capability, trace the supported paths from a contribution through an independent read,
[discovery](search/conditions.md#one-request-and-configured-kinds), correction and withdrawal.
Check each supported kind alone and then together. A mixed query can succeed when only
one kind supports a condition. Check [current disclosure](filtered-lists.md#meaning-and-indexed-observations)
for results, counts and ordering, including private state. The [cross-kind audit](research/shared-index-capabilities-codex.md)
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

Design for [full rights coverage](README.md#providing-the-works). Acquisition and delivery
can scale independently of the index. A catalogue Chapter has a stable Subject identity even if its
text has never been digitized. A book or edition can place that Subject in its own order. An album
or release can likewise place a composition or an identified recording. A Collection keeps its own
sequence and notes. Each placement identifies its target explicitly. A title, position, platform URL
or similarity between files cannot establish that two Subjects are identical.

Discussion, quotations and saved references target the Subject. A quotation can also specify a particular
edition, page, scene or time. A link to a published reading identifies an exact version. Resolve it
using current access at the point of use. Delivery can disappear while the catalogue entry remains.
Apply the [work check](README.md#a-simple-check-for-every-work) in both directions.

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

The [catalogue parts contract](../packages/definitions/README.md#catalogue-parts) defines the supported
relationships. The [page](subject-pages.md#works-and-their-parts) owns navigation and disclosure.

Within a hosted publication, a chapter is a [placement](../services/kernel/src/content/hosted-chapters.md#chapter-body-languages).
Posts already carry revisions and can declare language. Several Books can select the same
Post revision under different titles, positions and language choices. Share verified content.
Check each Book's authority separately. A private manuscript belongs to its own Book.

Keep the work, platform listing, rights held by REZICS, deliverable file and reader's access
separate. Check the current grants and restrictions for the requested use before delivery.
An indexed record or a stored file alone grants no access. Withdrawing a file must stop the
affected delivery and any dependent disclosure. Independently supported knowledge follows
its own evidence. A credit lookup must work during a delivery outage. Reading a released chapter
by its exact identity should not require a working search index.

Time [direct delivery](research/knowledge-serving-codex.md#providing-the-works)
separately. Use the combined path from discovery to first usable content and a return to the
same location to judge a release. A successful metadata response only measures one step.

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
[Book exports](../apps/web/src/books/reader/README.md#epub-delivery) illustrate the split.

### Scaling the index

The [product goal](README.md#why-rezics-exists) requires old references to remain useful while many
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

Decision: the first release is designed for several billion logical records. Evaluate 1 billion and 3 billion as
scenarios, not cardinality limits, production measurements, an assumed object mix or permission to seed production.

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
and Cost entries, using the audit and follow-up above as the existing review queue. Grow unrelated population and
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

A [Realm](../services/kernel/src/community/README.md#realm-commands-and-reads) can host discussions,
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

Decision: a dev candidate that adds boundary violations lands; the architecture check does not hold it. The train
records each Goal's net-new violations, and the same day an urgent repair brief per Goal, owned by its manager, removes
them as one batch. Development continues while the boundary baseline cannot drift.

Decision: Hosted Reading uses Semantic's type-only DefinitionRoutes contract and Platform's route-metadata entry;
Kernel Platform resolves Zone labels through the Zones public entry; Hosted Subject schema factories memoize the
shared UUID schema and the subject limit re-exports the literal leaf.

Capabilities are modules with one owner and a declared public surface. Their structure is checked by tools, not by
convention. The evidence is in [engineering modularity (Opus 5.5)](research/engineering-modularity-opus-5-5.md) and
[(GPT-6 Astra)](research/engineering-modularity-gpt-6-astra.md).

**The module manifest.** Every production file belongs to one module of one kind, recorded in a machine-readable
manifest. The manifest gives each module's paths, owner Goal, public entries, allowed dependencies and the
capabilities it registers. The kinds are:

- **contract:** vocabulary, schemas and values;
- **core:** pure rules;
- **application:** use cases over ports;
- **adapter:** Elysia, Postgres, DBOS or Web runtime code;
- **composition root:** the code that wires a process together;
- **UI or transport library.**

**The rules.**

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

Decision: Access consumers import request checks and app-local read/gate bindings from their defining leaves.
Authentication errors belong to the Access contract; factory, deadline, delegation-read and credential-floor bindings
have defining leaves. Search account-context reads use the publication binding without importing its constructor.
Compatibility barrels preserve export identity. This import-only migration keeps behavior assertions unchanged and
uses workspace typing as worker acceptance.

Decision: Auth retention's contract, core and application modules form an inward-only graph.
The application owns preparation/checkpoint and maintenance admission over ports; the Auth adapter
binds SQL, supported SDK scan and the existing native retirement capability. The cursor store has
no orchestration import. Dispatch pricing is pure Auth-owned vocabulary; SDK retirement APIs,
permanent fences and independent signing/request stores keep their existing owners.

Decision: Kernel computed values use memoized getters that retain value identity; literal-only leaves remain eager.
The syntax-tree architecture check enforces this at file boundaries, including within an architecture module.
Access account-fence SQL is the `agent-verification-identity-literals.ts` public entry; Community UUID and
log-position strings are `community/contract/literals.ts`; Rating identity page size is
`identity-work-frame-limits.ts`. Callers import those leaves. They do not evaluate identity work, the contract
barrel or the native work-frame at load. Repair vectors keep local arithmetic from the page-size leaf.

Decision: Semantic subject facts, item projection and canonical identity run through registered contract, core,
application and adapter modules. Inward code uses Semantic-owned ports for Library custody, Search currentness,
Rating review, Content lifecycle, hashing and routing; composition binds the native adapters. Subject, summaries
and bulk HTTP resolve Content lifecycle through `adapters/ports.ts` and the composed registry; they do not
value-import `adapters/content-lifecycle.ts`, so native cover-reference stays out of that inward value graph.
A fake-port application loads without those implementations. Native authority and opaque proofs keep their owners.
Compact landing tests pin a fake-port domain and ordinary native composition; rating-review numeric bounds live in
the literal-only identity-core leaf `rating-review-bounds.ts`. After wiring, kernel-semantic baseline rule 2/3 is
361/383 (from 521/384); Kernel files in value cycles 398; largest value SCC 381.
Identity receiving publishes Library listing counts and Semantic read, subject source, receiving effects and the
production declaration as public entries; Search and composition import those ports. Accounts resume/wait stay on
`identity-epoch-coordinator.ts` so the Semantic barrel does not close a coordinator value cycle. Search and Library
import Source maintenance from `identity-source-consumer-maintenance.ts`; identity-adapters does not re-export those
values, because that edge closed a maintenance cycle.
Access public account identity and native Access ports import Semantic mapping from `semantic/agents.ts`. Original
recovery, read snapshots, Source custody and maintenance stay on those public entries; Semantic `access-capabilities.ts`
re-exports only mapping, so Access reads do not close a value-import cycle through recovery or Source maintenance.
Public identity subject overlay uses optional `IdentitySemanticPort.readPublicSubject`; native Access implements it from
`semantic/public-subject-facts.ts`. A missing binding keeps that overlay null rather than granting a subject or inventing
a history declaration. `public-identity.ts` does not value-import Semantic `subject.ts` or `link-keys.ts`. Grant denial
and unavailability errors are the Access public entries `resource-access-errors.ts` and `unavailable.ts`.
Identity Rating repair values stay on `identity-rating-repair-producer.ts`; Source custody imports Library
`collection-native-work.ts`; composition binds Kind raw input so Access `access-capabilities.ts` is not a Kind/Source hub.

Decision: Community readers, record projection and governance observations are leaves separate from container writes.
Shared input errors, continuity vocabulary, discovery descriptions and platform-work identity live in Community's
contract. Cross-domain behavior uses Community-owned typed bindings in `community/domain-ports.ts`; process
composition, contract construction and the native test preload install the original owner values before use, preserving overloads,
constructor identity and native evidence. Type queries do not load providers. Exact provider leaves are public entries
for those type references and composition; Community never value-imports their implementation barrels.

Decision: `config-check-runtime.ts` constructs check runners and reloads train settings from supplied dependencies; `createRuntime` keeps process, store and lifecycle ownership.

Decision: Web routes compose concrete domain-owned page, navigation and reader adapters through their declared
leaf entries. Register the defining leaf in `modules.json`; do not collect unrelated route APIs in a barrel or widen
allowed dependencies. Existing Session observation/cache compatibility leaves remain Web adapter entries over the
browser reader owner. Candidate context comes directly from the page visit port. Reaction command recovery vocabulary
lives in the Threads contract; its session observer is a separate adapter shared by Home and Threads, so Home does not
load the reaction widget to observe a session. Album identity syntax and summary property vocabulary live in domain
contract leaves; release byte measurement is an independent leaf, keeping route intake out of editor/read models.

Decision: Web Semantic, Search and Library readers import shared candidate advice from the subject contract leaf and
page identity from the visit-host port. Page selectors and type inheritance are independent of page rendering and
graph loading. Reusable read adapters expose their defining leaves explicitly; browser lifetime consumers use the
public session adapter. These entries add no dependency allowances. This import-only migration uses workspace typing
as acceptance; product behavior and existing assertions remain unchanged.

Decision: Boundary repairs reuse existing public entries and extract shared CandidateValue and change explanation leaves;
Semantic Source receives its identity store through the existing composition port. Native Character bindings keep concrete
page adapters at composition, while transaction, actor, deadline, work and dependency allowances stay unchanged.

Decision: Collection comparison owns its labels-only definition projection and keeps its structurally compatible type
local, rather than importing Search's private fact metadata helper; no runtime behavior changes.

Decision: configured Presentation pages and scoped Search consume Library runtime, Source and public-output contracts
through declared entries; composition binds the existing producers, while Platform session and Kernel HTTP hosts are
public entries. Existing authorization and nested page/source budgets stay unchanged.

**Enforcement.** One fast, database-free check validates the manifest and dependency graph on every landing's final
candidate. If assigned before handoff, run it with `--changed`. Follow the check timing in
[phase ownership](development/delivery.md#implementation-and-acceptance). Use the manifest and actual public edges
without adding a writer, alias edge or allowance. Worker prompts carry the path-selected map. Read missing dependency
entries in `docs/architecture/modules.json`. [Architecture commands](architecture/README.md#commands-and-exit-codes)

The production Kernel has one `createKernel` composition for module, route, event and resource registrations. Queue
registration completes before DBOS launch, and the composition injects one clock. Exposure, initializer and event
commit checks use their owner manifests; governance stays closed, including `read_reports`.

Library's contract, core and application modules are registered separately from the Source adapter. Contract
entries own work dimensions, Source, membership, ordering, capability ports and application results. Core owns
pure grant, page, ledger, identity-matching, publication-admission and catalogue/owner filter-leaf arithmetic.
Applications run against Library-owned ports; `composition/library.ts` binds native SQL catalogs and Access/Search/Semantic/Content
adapters during ordinary `createKernelRuntimeDefaults`, server and worker construction. Search filter-leaf
classification is a composition port, so the Search preparation adapter does not value-import Search.

Collection mutation contracts own metadata/history and cleanup ports. Pure core plans use measured SQL sizes;
the application orders create, metadata/rule, publication-phase and retention effects. Native adapters preserve the
original command transaction and existing SQL. Composition binds Access rule admission, publication begin and Source
retirement, so episode readers and history storage do not import those native command implementations. Mechanical
work/deadline helpers are a leaf shared with command support. Library imports error identities, response schemas,
structured idempotency headers and evaluator-backed Access checks from their defining platform leaves; HTTP and
request orchestration retain compatibility re-exports. Header names come directly from the operation contract.
Export and archive merge commands use the existing Library command-authorization capability, with the native
fallback retained for standalone consumers. This dependency-only migration preserves behaviour. The Library adapter
declares its inward application dependency, and Access exposes its existing command-admission/error leaves for process composition.

Content's `community-projection/index.ts` is a registered pure core with no dependencies. Board and Realm adapters
supply selected native activity values and actor identity through that public entry, including its contract types;
`realm-board-home.ts` is the registered effectful Realm Board entry. DB reads, source selection/confirmation,
Access and schema mounting stay in adapters. The native conversation activity producer remains the one authority.

**Access.** The access model is a small pure policy core in `packages/access`. It compiles the permission catalogue
and plans the facts a decision needs. It decides with a per-operand explanation, and it partially evaluates list
requests into a closed filter that compiles to SQL over a bounded neighbourhood. Conformance vectors specify it
across languages. The Kernel keeps fact acquisition, temporal storage, revocation fences and command admission as
adapters. The catalogue is independent of HTTP routing. Cedar is the formal reference, not the engine; if the core
ever needs general recursion, host functions or a solver, adoption is reopened. Evidence:
[access model (Opus 5.5)](research/access-model-opus-5-5.md) and [(GPT-6 Astra)](research/access-model-gpt-6-astra.md).

The public `packages/access` permission-core APIs remain zero-runtime-dependency contracts. Their admission result
does not establish native, browser or finite-execution acceptance.

The Collection directory binds its qualified owner full-view result or the existing public floor; per-Collection
management grants do not widen another account's directory. The account's public face keeps public-floor semantics
even when its owner is viewing it. Library owns the list-filter capability; Access adapters implement the residual
and publish the collection-update authorization preparation bound. Shared Collection policy literals live in the
Access and Library contract leaves so adapters do not evaluate membership-inverse or barrel re-exports at import.

## Data access

Pure bounds arithmetic and operation descriptors belong in contracts or cores, outside service handlers and
transport adapters. Native adapters bind through service composition roots.

Writes are single-partition commands. A read may not join rows across partitions; related reads start from an
authorized native anchor and use route-first indexed keys.

A batched key read is not a join and is admitted for reads. It uses one statement per row kind, selecting by full
keys with `(route, id) = ANY(keys)`, with no join between partitions. All of a read's batched statements run in one
`REPEATABLE READ` snapshot per database, grouped by the database that holds the partitions. Partition rows are read
the same way. A moved partition answers as it does for a single-partition read.

Statement bounds for these reads are stated per database.

First-public-scope boundaries live in [scope](scope.md). Detailed behaviour lives in the owning product document or
module README.
