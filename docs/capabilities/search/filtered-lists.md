# Filtered lists

This document owns the shared membership, freshness, disclosure, admission, identity-list and cost contract for
Zone pages, TypeLists, Collection browsing and the library. Owner documents specify their obligations and native
integration. This is required behavior, not a claim that the existing stubs, helpers or native ports implement it.
[Scope](../../products/scope.md#what-a-release-promises) determines which list operations ship.

Use [filtered list costs](filtered-list-cost.md) to choose a plan and account for work
that a page, a prepared result or its upkeep incurs.

## Meaning and indexed observations

Membership is evaluated against a **complete, identified index observation** for the admitted predicate and
population. Meaning, indexed observation and current disclosure are separate. Catalogue facts use the existing
OpenSearch/PostgreSQL machinery. State, labels, progress and holdings stay in the owner's PostgreSQL partition;
private facts never enter a public index or a public holder directory.

Use the one [filter grammar](../../../packages/filter/README.md), immutable release pins, datatypes and units. All
qualifiers on a statement must match that same statement. Unknown remains unknown under NOT; incomplete coverage,
a failed dependency, a timeout or partial shards cannot establish absence. Complete indexed negatives do not
require request-time reconstruction of every raw selected fact. The Search pure matcher is the conformance
reference, not mandatory request-time raw-fact replay. Typed, parameterized range and qualifier SQL is permitted
where admitted with the same meaning. This does not admit arbitrary SQL or enlarge the grammar.

An explicit quantity range carries decimal text and an exact unit. Current proof compares exact point amounts,
including points that alias in the numeric index. A non-point amount leaves the comparison unknown, including
under NOT. Search and Collection list hits return canonical point amounts as decimal text. The native statement
keeps its original spelling. The numeric Book bounds keep the released integer index path.

Current Search can admit a conservative candidate set for a decimal range if its native proof checks every
settled membership result. The existing engine-only catalogue publication requires current exact evidence before
it can settle a decimal range. Any future narrowing needs physical-generation coverage and recall in both
polarities.

Semantic supplies complete selected-public-facet projections and their disclosure dependencies, covering compact
and expanded storage, rank, adoption, suppression, retraction, consent and foreign dependencies. A relation sample,
possible-witness hint or overflow marker alone is not complete coverage for exact membership or negatives. Use a
complete access path or preparation. Search owns compilation, preparation and freshness; Commerce owns owner-local
plans; Performance owns numeric budgets and native cost verification. No new engine, service or scheduler is needed.

An owner session leaf is an existential query over the current viewer's admitted session facts, keyed by the exact
accepted profile ID and lifecycle. Completed-session absence is the Boolean `NOT` of that same completed-session
existence leaf over the already admitted eligible population. It is independent of entry state: clearing an entry
does not remove completed history, a label or holding can support an eligible no-entry Subject, and another
account's completion never changes the viewer's result. The shared three-valued result remains in force, so
undisclosed or incomplete evidence under `NOT` is still unknown. Owner predicates are request-owned and only run
where the current owner Source is admitted; public Catalogue, Zone and TypeList definitions retain public meaning
and never persist a viewer's private predicate.

## Current disclosure and query privacy

Everything disclosed must satisfy current native authority: membership, exclusion, order, fields, source metadata
and cursor-visible information. Current Access, original **and** terminal eligibility, source consent, foreign
target restrictions and tuple fences remain required. A public page uses public facts even for an editor who can
inspect private facts. A Zone or Collection grant never grants rights in its sources or subjects.

An index revision, complete ordinary generation, identity epoch or prepared result is never a grant or cached
permission. Plans require complete disclosure dependencies and fail closed when essential observations are missing,
unavailable or unsafe. Candidate checks alone cannot protect a query's exclusions and order.

For example, withholding a harem tag must prevent disclosure through a positive harem result **and NOT harem**.
A stale index can exclude a readable book using the withheld tag. Checking only the returned subjects never checks
that excluded book. The same problem applies to ordering, counts and source metadata.

Semantic produces a complete selected-public-facet projection and a per-home privacy-reduction log. Each
reduction appends a bounded cause, affected property/order dependency keys and subject-wide scope at a monotonic
lossless position in the **same authoritative native transaction**. Rollback leaves neither reduction nor log
advance; receipt replay and genuine noEffect do not append. Foreign tuple, target, consent and Collection
reductions record their actual home immediately, independently of ordinary relay delivery.

A public filtered read waits only for **unacknowledged reductions whose affected property keys occur in its
filter or order**. Every returned row is additionally checked against unacknowledged reductions of **its own
subject**. Subject-wide reductions, including takedown, affect every key of that subject. Excluded subjects'
matching-key reductions remain covered, preserving NOT and order safety. Keys come from the actual shared
filter/plan/sort declarations. Foreign dependencies map to affected **source** property/order keys; the foreign
target's own property name cannot establish irrelevance. Unknown or incomplete routing stays preparing. Internal
repair locators include selected but currently ineligible inputs so restoration remains discoverable; private or
withheld values and IDs never enter the public index.

Search acknowledges a contiguous log prefix only after actual refresh-visible local **and all dependent foreign**
repair and complete dependency registration/routing. ACK belongs to the actual physical target/incarnation and
consumer/projection generation, plus meaning/read definition where relevant. Aliases, ordinary delivery/checkpoints
and local repair alone cannot transfer or advance it. Late registration, old snapshots, ambiguous sink failure,
lost CAS and delete-version pruning must not permit ACK or resurrect unsafe data. Source/sink version fencing
remains required; a foreign privacy position is not a subject's anchored external version.

Observe current required safety before execution and revalidate immediately before disclosure. Logical coverage
includes all 4,096 homes, including excluded subjects and foreign dependencies, through the indexed behind/changed
path in [Cost](filtered-list-cost.md#cost), not start/final head vectors or a scan hidden in an aggregate/hash/JSON. Native start evidence
must detect a reduction committed during execution **even if repaired and ACKed before final observation**; current
clean/dirty state alone is insufficient. Missing, moved or unavailable owners cannot become pristine zero homes.
Changed relevant safety, incomplete coverage, pending ACK or pending identity work within the ACTUAL source's complete query dependencies yields
preparation. Current Access, source/population authorization and candidate/field checks remain independently
required. Neither an index nor key narrowing can supply that authority.

This is a required future native boundary; current ports do not establish it. The
[native producer contract](../../../services/kernel/src/semantic/public-filter-source-contract.md) records exact future
operations, missing primitives and pending integration scenarios. It adds no permission certificate or identity
basis sweep. Coarse global blocking may be an initial launch slice, but completion requires native 64/512/4,096
checks with reduction arrival rate rising with population, actual repair/ACK latency, and served share that does
not fall between scales. This privacy rollout allowance does not permit a global identity marker or universal
identity page gate. Permanent preparation or absent native data cannot satisfy that gate.

Native feasibility remains unproved. The inspected PostgreSQL and OpenSearch primitives reject specific shortcuts,
not every possible native layout; neither report ran a native probe or captured rows, blocks, bytes, or served share.
Top-level snapshot visibility can find a lower-allocated XID that commits late, but an XIP split copies, sorts,
enumerates and probes active XIDs even when no home changed; packing or retaining that snapshot does not remove
its work. An xmin scan can read many committed unchanged heads. Last-key-only change tracking loses an earlier
relevant reduction, while key/history scans and per-definition summaries must prove their K/L read cost or
registration fanout and atomic completion. A transactional global stamp would be a separate cross-home placement
and serialization choice, not an adopted design. See the [current](../../research/discovery/concurrent-writes.md)
and [deep](../../research/discovery/completeness.md) native feasibility reports for the counterexamples and
evidence still required.

An execution checks both its original covered cut and its retained start using the same canonical PIT or prepared
observation. A reduction remains detectable after repair and ACK before final observation; a new execution on an
already unsafe older observation also remains unsafe. Native write-block verification can drain admitted shard
writes while blocked, but cannot identify a delayed old request or prevent it after unblock. External versioning,
refresh, checkpoint CAS and finite delete retention do not prove physical absence after an old write resumes.
Physical no-resurrection and retained-copy custody remain mandatory; no permanent soft tombstone or independent
fence is selected. Foreign repair must advance the dependent source's own anchored version and establish the
repaired winner's visibility; a same-version 409 alone is not repair proof.

Omit unsafe engine totals and facet counts over unchecked populations. Approximate or `as_of` labels give no privacy
exemption. Do not substitute zero or returned-row length for an unavailable safe aggregate. No new common list DTO
is selected: owners preserve their envelopes and provide concrete execution through reviewed native contracts.

Native suspension revokes pre-existing bearers: held-token requests return `401 invalid_credentials` and
`WWW-Authenticate: Bearer error="invalid_token"`, including public/unlisted requests with those credentials.
Auth cannot mint a valid suspended bearer; suspended correct-password sign-in is `403 {"error":"account_suspended"}` without
a session. Kernel `403 account_suspended` is defensive only. Missing/invalid/revoked required credentials retain
native 401, insufficient scope retains `403 insufficient_scope`, and invalid credentials never downgrade to anonymous.

## Freshness

Ordinary catalogue edits become filterable within **60 seconds** in healthy operation. More than **5 minutes of
actual source-to-searchable lag** yields readiness. Measure relay, dependent projection, preparation and searchable
visibility, not engine refresh alone or a document timestamp. Privacy reductions, takedowns, withdrawn consent and
revoked sources apply immediately with no lag allowance. Owner writes are reflected on that owner's next read;
a private prepared result cannot conceal a committed state change behind catalogue freshness.

A public dynamic Collection exposes its last completely published output, never its owner's predicates or facts.
Private changes that do not change that output cannot change public fields or public cursor bases. At terminal
account deletion, only eligible public contributions and completed public generations survive, with de-identified
attribution under [erasure policy](../accounts/deletion.md) and the relevant owner contract. Private/unlisted data and published
reading logs do not survive. This document does not implement erasure or duplicate its workflow.

## Admission and useful pages

Identify **reader + filter + source + order** together. First establish the [product promise](../../products/scope.md#what-a-release-promises).
Then choose an execution plan under that reader's authority. Grammar alone establishes neither.
A composed Zone page also needs aggregate admission across its plans.

A direct catalogue or owner index needs a page-derived bound including actual backend work.
Otherwise use a prepared public or owner result with a durable frontier. If no plan supports the
shape, return `422 unsupported_query` before enumeration. A required query still needs a
[way to finish](../../architecture/scale.md#bounded-operations) beyond each fast path. Report a gap if the
caller can only be refused, time out or prepare forever. A larger window changes where this
happens. For example, [guest Collection search](sources.md#search-within-one-collection)
cannot borrow the curator’s quota to continue.

Prepared state is disposable derived data on existing owner infrastructure. Admission, quota and expiry bound it;
steps retain committed frontier and settled results, and total progress follows relevant finite input and changed
dependencies. No repeated restart from zero, per-built-in witness mirror, unbounded synchronous fanout or reusable
permission result is allowed. Crash/replay and concurrent privacy changes must preserve progress and safety.

A successful list fills the requested page or returns a genuinely exhausted final page. If admitted work cannot
establish either, return explicit preparation/readiness. Readers never walk a chain of short or empty successful
pages over raw nonmatches. Sparse matches behind many nonmatches must produce useful pages after finite preparation
on fixed finite ready input with eventually successful I/O and fair durable progress. Permanent preparing fails.
An essential unknown cannot become false, be skipped forever or manufacture exhaustion.

## Canonical identity and personal references

Use maintained canonical-ID indexes: one public terminal document and unique prepared result rows per generation
and canonical subject. Collection browsing shows one card per canonical subject; editing preserves stored occurrence
IDs, original subject IDs, notes, order and multiplicity. Do not canonicalize after paging in stored-ID order:
`[a,c,z]` with `a → z` would produce `[z,c,z]`, not canonical `[c,z]`.

Changed disjoint identity group sets run concurrently under local fixed symbolic capacity P. PREPARING is affected
pending/overlap-busy; capacity/reclaim pressure is local. There is no global active marker, sole pending job or
universal canonical-page gate. Each resulting group has at most **4,096 originals**, checked from a coherent
immutable non-ABA double collection before ALL new admission effects. Missing/moved/incomplete state is unavailable,
never zero/self. Durable preparation followed by drift/cancellation retains recovery, never effect-free overflow.

Canonical preparation/publication/cursor currentness follows the ACTUAL source and its COMPLETE expanded query
dependencies, including excluded/NOT/order-only originals, source population, pins/meaning and physical-query
privacy dependencies. A finite unchanged owner source must settle and return useful pages under continuous disjoint
jobs. A genuinely all-group catalogue can have broad dependencies without blocking that owner source. Partition
summaries carry committed SCOPED reader revisions; lower-job publication after higher publication/cancellation must
still change the current source basis. No max allocated epoch, per-job global history, cursor vector/crypto or
hidden source-wide global marker is allowed. Start/final validation and cursor currentness use the same complete
source observation. Returned hits or per-ID positive samples cannot prove completeness.

The [identity owner](../../../services/kernel/src/semantic/docs/identity-readers.md)
derives required native dependency registration/arm/finish/repair custody from actual Collection/Library structural
keys and Search producer observations. Complete native owner/Collection/Search Source bindings and summary consumption
are still missing; this adoption does not invent them or freeze the old global TypeScript sketches. Missing binding
means honest unavailable/preparation, not ready-empty. Full excluded/order/FOREIGN physical-query safety and current
ORIGINAL AND terminal admission remain independent. A public terminal cannot expose a withheld original; maintained
support must find the last eligible original in a large group without an alias walk, 4,096-home sweep or arbitrary
representative. No mapping provides SourceAccess or a reusable permission certificate.

The SAME fixed version-1 `library-private-follow-counts` identity participant covers ALL six canonical drivers,
structural directory/candidates/support, first apply, follows/totals, OLD withdrawal/NEW addition, pending/published
fences and prior custody. One `(owner,canonical)` candidate plus structural `(original,scope)` existence/extrema
is the directory plan; a million same-original/profile/lifecycle sessions cannot create a million directory rows.
No per-fact witness/copy or required canonical_source_fact write proves this directory. Actual follow ACK with
directory incomplete refuses publication; no third identity participant or A5 ownership transfer is introduced.

Standalone mapping routes ONE relevant current control home from source basis, not a guessed terminal or remote
admission query. Same backend uses one RR/eight statements; cross-backend releases source/control/source visits,
source<=10/control<=6,total16 or11 pending. Inside a filtered page mapping rides existing shared batched owner/epoch
observations plus TWO probes and source candidate points, with NO extra snapshot/client/control statement or per-ID
loop: direct<=12 statements/backend or composed8+4R and one connection/backend remain unchanged. Raw100 is a durable
job-step bound only; public raw work derives from its operation class, decision 5 and actual Source plan allowance.
No separate two-probe public raw100 allowance is adopted.

The [native cutover owner](../../../services/kernel/src/semantic/docs/identity-bootstrap.md)
requires all-home bootstrap/writer closure, immutable flat inputs and exact native custody. Each partition q retains
Gq+4P full generations and Aq+4P·4096 memberships at EVERY durable/crash/replay/abandon step, including bootstrap,
unsealed/export/partial-deleted/abandoned copies. Local unreclaimed copies block new local admission until locked
native empty proof; other partitions progress. Live undo/reversal/move/cursor obligations need actual minimizer
custody, not hidden full groups. Accounts uses actual Core runOperationalTransaction/enqueueIntent for derived
owner work/DBOS intent; Core adds no event/receipt/outbox/write-basis/position/intent table/relay. Its DBOS history
belongs to shared-history and Library derived data to Library A5. Missing owner producers cannot manufacture ACKs.
This specification integration needs full coowner and ALL-nine-item Performance confirmation before types or runtime.
Stored personal originals are not rewritten. Canonical personal views select the highest live native
`owner_write_seq` while keeping conflict visible, union labels, and keep copies and sessions separate. The
[delivered sequence primitive](../../../services/kernel/src/library/owner-write-sequence.md) does not make legacy null
values ordered or complete production set/clear/Undo integration. Those writers and bounded legacy readiness
remain required; Undo gets a new sequence despite restored dates, and archives never compete as live state.
New writes address current terminals.

A required native page race holds source-arm delivery after a relevant claim commits, with positive returned
IDs and the broad fact mutation alarm unchanged. Excluded/NOT/order-only dependencies must still invalidate
start/final validation and old cursors. A clean-to-clean arm/effect/finish between probes must change the scoped
committed revision. Neither case receives an extra statement, connection, remote admission read or public raw
allowance; actual complete native bindings and inclusive cost capture must prove both before readiness.

[Semantic](../../../services/kernel/src/semantic/docs/identity.md) owns creation and durable identity publication;
this list contract does not invent its native command ABI.

## Built-in presentation and accepted meaning

For an **unmaterialized private** state view, presentation uses the lexicographically smallest **currently supported
immutable release digest containing that state**. This chooses presentation only; digest order means neither
chronology nor compatibility. Discovery unions supported sibling state identities. Each contributing fact keeps its
own accepted pin and meaning. A materialized header's accepted meaning and a public complete generation's accepted
meaning stay fixed; an owner's rename wins. Later support and reader selection use indexed seeks, never a scan of
all supported releases or release history. Native owner facts remain authoritative; no new runtime ABI is selected.

## Zone transport and cursors

`POST /v1/zones/{id}:readPage` preserves its existing optional opaque cursor query parameter and transport:

| Response                                 | Meaning                                                                        |
| ---------------------------------------- | ------------------------------------------------------------------------------ |
| `200` common page plus safe Zone shell   | Complete common page; no partial document                                      |
| `202 {next}`                             | Explicit retained preparation with an opaque continuation, `private, no-store` |
| `503` Problem + `Retry-After`, no cursor | Unavailable or no progress                                                     |

Web follows at most four 202 steps per render, then renders a private/no-store preparing page retaining the usable
continuation. A 202 is not an empty successful list and never authorizes endless final-leaf replay. Its progress
refers to retained preparation/current generation, not cached authority, per-leaf verdicts or a client result vector.

Preserve cursor codecs. POST retains Search's timed, confidential route/Zone/viewer/request binding and encrypted
mutable basis; unusable valid progress reauthorizes, while invalid input and denial keep native outcomes. Adopted
GET uses the default profile for page/EOF, preparation or dependency readiness ([Zones](../zones/README.md#routes-and-native-declarations),
[Zone membership](../zones/zone-membership.md#preserved-transport-and-cursor-ownership)); it is unmounted. Current principal
and source/fact/grant checks apply on continuation.

## Shared acceptance matrix

One shared acceptance matrix varies definitions, visibility and fixtures, rather than surface-specific engines:

| Surface                            | Catalogue filters                                   | Owner predicates                                      | Identity and publication                                             |
| ---------------------------------- | --------------------------------------------------- | ----------------------------------------------------- | -------------------------------------------------------------------- |
| Curated Collections                | Shared released predicates                          | Owner-only personalized filtering                     | Canonical browsing; occurrence editor preserves duplicates and notes |
| Everything                         | Same predicates, including a library without state  | Own state/labels/progress/holdings in owner partition | Empty entry shells do not invent presence or a state                 |
| State Collections                  | Same predicates over accepted pinned state identity | Owner-only state filtering                            | Supported sibling discovery and fixed accepted meaning               |
| Public/unlisted/private visibility | Same admitted meaning                               | Never borrow curator authority                        | Current source and original/terminal disclosure                      |
| Mounted Zones and TypeLists        | Same predicates intersect eligible source union     | Private personalized view only where admitted         | Canonical cross-page order, complete common page, no union total     |

Required user outcomes are light novels tagged harem; Book wordCount > 1,000,000; and both combined, each in a
public Zone, public Collection, own library and own library with own state. Exactly 1,000,000 and absent word counts
are excluded from the positive threshold. Words and characters are different quantities; incompatible units never
match. Harem/work-form Concepts, genuine word-count data and reviewed source mappings have a separate released-data
producer. Do not invent CURIEs or source keys to imply those prerequisites exist.

Owner-only NOT state X includes subjects with no live state X, including no entry, within the admitted owner
population. Missing catalogue evidence does not become a positive catalogue classification.

Native acceptance must also cover same-statement qualifiers, compact/expanded conformance, healthy/max catalogue
lag, owner read-after-write, foreign fences and targets, sparse matches, finite preparation after crash/replay,
direct-target disclosure, canonical cross-page uniqueness, pending-epoch readiness and current cursor reauthorization.
With the indexer paused, positive, NOT harem, order and count cases remain preparing/readiness until query-level
privacy acknowledgement covers the local reduction **and all affected foreign repair**. Returned-ID checks or
omitted counts alone cannot pass those cases; an ordinary freshness checkpoint cannot certify pending repair.

Preserve the existing unrelated semantic core, graph, history, command and lifecycle acceptance and bounds. These
list decisions do not weaken those native operations. Old proof reports are evidence, not replacement acceptance
gates. Two-release pins, real shared Search runtime, full persona/API/default composition and growth proof remain
required; typed schemas, immutable loaders and cursor-capacity helpers prove only their own boundaries.

## Context directory consumer

The signed-in Context directory requests 20 native rows and an independent creation permission per page.
Keep one current page. When it has no readable rows, follow up to three continuations in the
same filter, query, locale and admission. Pause when hidden or offline. Replace each empty
address with the actual next address, retaining at most three skipped cursors for loop detection. One mounted eligible visit retains at most eight admitted predecessor cursor coordinates,
its current coordinate and one staged exact target. Cursor input is bounded by the native 4,096-character
contract and search by 256 characters; these finite consumer costs do not claim a response-byte bound.
History contains no DTOs, labels, credentials, permissions or command operands. Query, Active/Deleted selection,
locale, admission, mode and actual departure begin a new visit; cursor address replacement preserves the visit.

Share the Accounts visited-position controls by the filters and below longer lists. Number from the first
page and offer the first, two recent predecessors and the native continuation if distinct. A visited jump
rereads its exact coordinate and trims subsequent positions on admission. This includes a retained
first visible page after skipped windows. Once clipped, First page restarts the list. An unranked direct link offers
relative actions only. Browser history invents no rank. The latest Context opener can carry the bounded
trail back to its exact directory history key, index and address under the same admission. No rows or
authority cross this boundary.

Failure retains the raw target for deliberate Retry and preserves predecessors. An ordinary reload cannot
commit that staged movement. On a read limit retain backward controls and the native continuation.
A repeated or expired cursor offers First page with the same query and filter. Never infer totals,
retry silently or reorder. Keyboard movement hands focus to the committed heading only while still eligible. Failure,
replacement, disposal or moved focus cancels it.
