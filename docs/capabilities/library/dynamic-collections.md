# Dynamic Collections

This specification extends [Library and Collections](README.md). Built-in dynamic Collections,
the shared members page and the saved rule editor use one Source and the shared filter grammar. The
[Collection editor](collection-editor.md) adds ordinary owned saved dynamic Collections to this scope;
their implementation does not change a built-in identity or meaning.

[Filtered lists](../search/filtered-lists.md) owns the shared complete indexed observation, current disclosure, direct/prepared
admission, useful pages, freshness, canonical-list identity and cost contract. Required behavior below is distinct
from the current incomplete dynamic runtime, source factories and publication integration. The
[native owner plan](owner-observations.md#native-candidate-support-and-complete-observations) alone owns the
shared OWNER candidate/support directory, native predicate access and complete selective observations/repair;
this document consumes it without another architecture or numeric authority.

- [Access, public discovery and account deletion](dynamic-disclosure.md)
- [Saved rules, publication, execution and cost](dynamic-rules.md)
- [Owner facts and private filter meanings](owner-queries.md)

## Model and identity

A Collection keeps one identity, curator, title, description, visibility, follow state, Zone mount, and schema.org `ItemList` surface. Membership has one of two kinds:

- **Curated:** ordered member occurrences. Repeated subject IDs are allowed. Each occurrence keeps its own ID, note, and order.
- **Dynamic:** a saved predicate evaluated against the curator's personal library facts and admitted indexed catalogue properties. A
  subject appears at most once, regardless of how many matching facts it has.

**DECIDED DTO:** `membershipKind` discriminates a union, never a bag of optional fields. Curated Collections retain required `createdAt`, `updatedAt`, `memberCount` and `orderEpoch`. Dynamic Collections omit all four; Web displays no count/time, never zero. An unrenamed dynamic `title` is null or absent; an explicit owner rename wins. Built-in dynamic DTOs include `builtinKind: 'everything' | 'state' | 'liked'`; ordinary saved-dynamic DTOs omit `builtinKind` and carry their explicit title. State `builtinLabels` is the actual accepted state's standard BCP47 locale map (`zh-Hans`/`zh-Hant`, never `zh`), or `{}` when absent; Web uses its neutral Other fallback. Liked and Everything use Web's normal localized messages. Liked is always private with owner tuple `{kind:'liked'}`; it exposes no public profile/predicate/pin fields or curated count/time/order. Only owner discovery may include the private `builtin` tuple; public DTOs never disclose profile/state IDs, predicates, pins or release digests. No fixed vertical vocabulary is added. A dynamic member item contains `kind: "dynamic"`, its `subjectId`, and the same optional subject summary as a curated item. It has no occurrence ID, note, or added time. No route creates a pretend occurrence for a dynamic result.

Native Collection projections retain the stored discriminator: curated rows carry `membershipKind: 'curated'` and `builtinKind: null`, while dynamic rows keep their explicit membership and built-in kind.

The first-scope built-ins are:

1. Everything, one stable Collection identity for every account, including an empty account.
2. **One state Collection per state identity** for every library profile whose state set is in use by that account.
3. Liked, one stable private logical identity for every account, including genuine empty 200, backed by Content's
   current SUBJECT like/love source. Reactions alone add neither Everything presence nor state support.

Built-ins are logical on reads and private by default; account setup creates no state-view fanout. Collection resource,
list, detail, and logical built-in discovery reads are pure: they create no Collection header, grant, receipt, domain
event, or other user-visible resource state. Liked follows the same logical/read-only contract; its identity and
Content raw/version integration remain implementation requirements; its shared DTO/discovery binding must preserve
this scope without treating the existing Everything/state helper as Liked delivery. The common members GET
may start bounded, retained derived preparation as an idempotent cache fill under the
existing quotas and budgets. Its key includes the
actual viewer, Collection, validated filter and sort, and accepted release/meaning. Only the derived preparation
record and its work intent may be written. This cannot materialize a Collection, grant access, or perform a receipt,
domain event, rename, follow, or other resource mutation. Authorization, current source eligibility, and privacy are
checked before disclosure and revalidated by the owning admitted plan; preparation is never cached authority.
Collection list previews remain read-only. Only the common Members GET starts queued Members
preparation. The [ordered owner Search POST](../search/sources.md#ordered-owner-results) advances
its own private ordered result under the same quota. It can request existing Source maintenance.
The two entry points have separate status and retry contracts.
Accounts owns the additive fenced event-free operational transaction plus atomic durable intent/native SPEC.
Use only its actual [Core contract/export](../../../services/kernel/src/command/docs/operational.md#operational-transactions):
the adopted mechanism uses same-client DBOS `enqueueInTransaction`, native Access/current-T finalization and
partition/account fences with existing DBOS recovery, not a separate intent table or relay. Executor source and
its frozen contract are now present. Library has native reservation, exact touch and step admission. Positioned
History registration and its prepaid child adapter are available as internal seams. Mounted cache-fill consumption,
the funded Source producer, completed results, and full native custody proof remain pending.
`runCommand`/`noEffect`, fabricated transactions or post-commit WorkClient enqueue do not implement this exception.

When a members GET has retained preparation genuinely underway, it returns HTTP 202 with `Retry-After` and the exact
closed `application/json` body `{preparing:true}`. The client retries the same validated URL and cursor; a later GET
returns the useful prepared page or final 200 page. The 202 response and owner/private preparation and pages use
`private, no-store` and never mirror private facts. The 202 body has no members, next, operation ID, partial data, or
receipt. Preparation cannot manufacture a successful empty members or next page, treat permanent 202 as progress,
or make a missing or unavailable runtime ready; unavailable work remains 503. A genuinely exhausted 200 retains
`{members:[],next:null}`. Zone `POST /v1/zones/{id}:readPage` and its existing `202 {next}` wire are unchanged.
Members status recovery retains the original Collection, filter and opaque cursor through 202/503/200; only the current response sets preparation feedback, and a completed response clears earlier preparation feedback.

The private owner list `GET /v1/collections?curatorAccountId=...` includes logical Everything and proven in-use state tuples before stored rows exist, without `collection:create` or a write scope. `GET /v1/accounts/:accountId/collections` remains public-profile disclosure and honors `public_views.collections`, even for the curator.
A state set is in use through live entries or retained session/holding facts with actual accepted pins. Labels and trash do not establish state-set support. Discovery unions the supported sibling state identities; each contributing fact retains its own accepted pin and meaning. Retirement blocks new bindings but retained facts keep old pinned identities resolvable, including for undo.
Soft-deleted facts can keep identities resolvable for undo but never contribute membership. State listing is paged and creates no fanout.

### Logical identity and first-write materialization

For Everything and state, derive each built-in ID with the existing `route/route.ts` `derivedId`, owner UUID namespace, and owner's route. The exact domain-separated names are `JSON.stringify(['library.collection.builtin', 1, 'everything'])` and
`JSON.stringify(['library.collection.builtin', 1, 'state', profileId, stateSetId, stateId])`. Read and write use the same helper.
Release digest, accepting type, labels, current time, visibility, and stored/materialized state are not identity inputs; a
conflicting nonmatching row at the deterministic ID fails closed without changing the logical ID. Logical built-ins have revision 0; their first authorized owner write commits revision 1 under native CAS. Built-ins cannot be deleted. State labels and materialization never change identity.

Opaque state-ID lookup uses one owner-derived reference point `(route, collectionId)` mapping to an in-use accepted tuple. This is commerce data, not permission, membership or list authority. Only the owner's admitted fact command under the actual fact fence, or bounded native repair fenced against terminal deletion, maintains it; GET and follow never create references. Resolve one point, then apply the same existing logical-owner read/follow resource/action authorization. Unknown and denied IDs use the same one-probe concealment path, with no state-ever-used oracle or tuple-hint ABI/extra Access port. Membership still reads actual facts. No copied Definitions or historical-profile enumeration is permitted. Terminal deletion makes references unresolvable immediately and purges them boundedly; delayed repair cannot recreate a deleted owner. The reference store/producer and materializer remain implementation work.

Only the first owner WRITE that needs storage materializes a built-in, inside that write's native command.
The owner can edit the title and description of Everything or an in-use state Collection. The metadata PATCH
materializes revision zero as a private revision one. Whole-Collection publication uses the explicit native
publish command. Only a completed output becomes shareable. The owner can return a shared built-in to private
from its metadata editor. Use `parentCreationAuthorization` on the owner's account and a materializer-local `deriveAccess` that permits only that command's own write action when actor, owner, route, carried scope, and current native account authority match. Initialize the
`library.collection` resource grant in the same native transaction through existing `bound()` capability; call `shareAccount` there to fence terminal deletion, and declare `x-resource-types` on every materializing route. Follow uses its own write action
and scope; update uses `collection:update`. No `collection:read` override, `account:manage`, `account:suspend`, `gate:any`, fake actor, grant SQL, extra Access port, or eager account/state fanout is allowed. Restrict writes to Everything and proven
in-use state tuples. A logical-only source evaluates current owner facts and native authority; it never manufactures a row, grant, or ready empty result.

[Everything](collections.md#built-in-membership) lists each qualifying Subject once. A label assignment,
private note, priority or reviewed provider observation can keep it there after a state clear.

**DECIDED:** readable subjects need no profile for generic labels or curated occurrence add/remove; label-only subjects get no default state or state Collection. Missing/retired profiles block only NEW state/progress/holding values; historic own facts stay readable/clearable. Real visibility, scopes, CAS, deletion fences and authorization-before-receipt apply; no default/legacy fallback.

### Profile keys and release changes

Definitions remain the canonical registry. Resolve the accepted `type.profileId` reference through `TypeDefinition.library.profileId`; do not infer a profile from a type label, a vertical name, or a fixed five-state enum.
The semantic key for a state view is the scoped state identity `(profileId, stateSetId, stateId)`; stored provenance/pins identify the accepting immutable `releaseDigest`, the sole revision address.
Localized labels are presentation only and never form the key.

The persisted Collection ID is stable for the curator and built-in key. For an UNMATERIALIZED PRIVATE state view,
presentation selects the lexicographically smallest CURRENTLY SUPPORTED immutable release digest CONTAINING THAT
STATE. This selects presentation only; digest order is neither chronology nor compatibility. Discovery unions
supported sibling state identities and each fact keeps its own accepted pin and meaning. A materialized header's
accepted meaning and a public complete generation's accepted meaning stay FIXED; an owner's rename wins. Later
support/reader selection uses indexed seeks, never a scan of all supported releases/history. The opaque query basis
binds actual accepted meaning; this policy introduces no runtime ABI or replacement native fact authority. A label-only release change preserves state identity and membership; no meaningRevision/profileRevision field or provider exists.
A meaning change needs a distinct state identity. Labels never choose or rewrite state identities.
A retired profile is not rebound: retained facts and their state Collections keep their old pin and identity, and a profile with no retained facts creates no state views. If a pinned release is unavailable, reads fail closed for restart or repair; activation or retirement invalidates affected cursors without synchronously rewriting every account.

The Collection page retains its authorized header when a Members read fails and retries the same Collection,
validated filter and cursor. It distinguishes native preparing (202), unavailable admission (503), failed reads
and successful ready pages; no pending or unavailable result becomes empty success. Status recovery is disabled
while editing, moving or removing members or retaining a frozen draft. See the
[Members C3 composition](../../../services/kernel/src/library/members-preparation-contract.md#approved-c3-composition)
for the finite parent required before new preparation admission.

## One Collection page

Native growth fixtures stage real nonmatching catalogue subjects before scenario subjects so sparse owner-source growth can add preceding facts without rewriting selected membership; this fixed catalogue baseline is separate from each axis's grow-to total.

The Collection resource and `GET /v1/collections/{collectionId}/members` supply the canonical page
for both membership kinds. Built-in dynamic Collections use the ordinary Collection reader.
The [tracked shelf](visits.md#tracked-entries-and-continue) reads explicit entries separately.
An expanded [Library shortcut](../../../apps/web/src/library/collections/README.md#expand-a-collection-in-the-library)
uses the Collection member endpoint and preserves its cursor when opening the full reader.
Collection list and detail reads include built-ins visible to the curator. Curated response fields and occurrence
behavior remain intact. Both kinds use the same page envelope, page-size limit, filter and sort validation,
Subject summary resolver, follow target, export and Zone-mount identity. Keep each cursor bound to its
source. A cursor for a dynamic result can require the original reader and page size.

| Page behavior                   | Curated                                                                  | Dynamic                                                                          |
| ------------------------------- | ------------------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| Returned identity               | One row per disclosed occurrence in the ordinary unfiltered list         | One row per unique `subjectId`                                                   |
| Default order                   | Curator’s occurrence order in the ordinary list                          | Stable subject-ID keyset                                                         |
| Note, occurrence ID, added time | Kept on the curated occurrence                                          | Absent                                                                           |
| Exact member total              | Stored occurrence count retains its contract; never a filtered total     | Absent                                                                           |
| Membership edits                | Add, remove, move, and note edit as today                                | Add, remove, move, and note edits fail with `409 dynamic_membership_immutable`   |
| Collection metadata             | Existing title, description, visibility and revision rules               | Same rules; built-in query identity is immutable and built-ins cannot be deleted |

The [ordinary curated read](../../../services/kernel/src/library/collection-reads.ts) can return a sparse
page after disclosure. Preserve its continuation. A filtered Source can combine matching originals
under [canonical browsing](collections.md#logical-identities-and-canonical-browsing).

For dynamic results the page size is `P`, `1 <= P <= 100`. Success fills the requested page or establishes a genuinely exhausted
final page. If admitted work cannot establish either, return explicit preparation/readiness with retained progress.
Never expose successful short/empty raw-candidate windows as pages. Dynamic results expose no global count.

The common members HTTP filter is URL-encoded `JSON.stringify` of an admitted shared `@rezics/filter`
`FilterDocument` in the `filter` query parameter. Source, filter and sort are admitted together under the existing
`collection_member.list` operation, with shared release/datatype/unit and same-statement qualifier semantics.
The route now validates this shared input, but returns explicit unavailability until the common Source supplies
execution admission; accepting the syntax does not advertise working filter execution. Clients require advertised
execution support before enabling controls. No second grammar/property whitelist or browser-side membership
filtering. Unknown stays unknown under NOT.
Commerce owns direct owner index and prepared owner result plans; Search owns catalogue compilation, preparation
and freshness. These prose plan names introduce no executable discriminants. A direct plan needs a page-derived
bound including engine work; otherwise prepare an indexed result in bounded steps retaining settled work, or reject
422 before enumeration. Typed parameterized range/qualifier SQL may execute the shared meaning. Existing integrated shelf-index helpers may supply
bounded facts as adapters, but they do not own Collection membership or establish a second list authority. The Collection layer does
not define a second property whitelist, copy private facts into Search, or add a private catalogue-holder directory. Unsupported
filter or sort shapes return `422 unsupported_query`; they never fall back to an unadmitted request-time scan, [cross-partition SQL join](../../architecture/scale.md#data-access), or full-account
sort. Bounded retained preparation follows the shared contract. A sort must have a shared native order key and a stable subject-ID tiebreaker. Layout (`grid`, `list`, or `table`) is
presentation state; it does not change membership, authorization, or server paging.

Bulk selection, export, follow, and Zone mounting use the same Collection ID and shared kernel protocols. Dynamic selection
enumerates unique subject IDs, never fake occurrences. Library bulk uses its existing durable operation through the installed
Collection descriptor and Members readers. Query capture exhausts every native page under a stable source revision; a pending
Members result remains `202 {preparing:true}`, and an unavailable source remains unavailable. Subject actions use unique canonical
Subjects. Occurrence removal selects the real live member rows in its exact curated action target and preserves each occurrence ID
and revision. Export streams the same bounded page and emits subject links only. A private Collection cannot become public through
follow or mount; existing Zone rules decide mount eligibility. No local subsystem is added.

## Acceptance outcomes

The [shared matrix](../search/filtered-lists.md#shared-acceptance-matrix) runs the same scenarios across curated Collections,
Everything, state Collections, public/unlisted/private visibility and mounted Zones. Require harem light novels,
Book wordCount > 1,000,000 (exact threshold and absent excluded), and combined, in public Zone/Collection, own
library without state and own library with own state. Owner-only NOT state X includes no entry. Released Concepts,
genuine words versus characters and reviewed mappings remain separate producer prerequisites. Preserve same-statement
qualifiers/units, compact/expanded conformance, two-release pins, healthy/max lag, owner read-after-write, paused-indexer
NOT/order/count privacy, foreign fences/targets, finite sparse/crash-replay preparation, direct-target disclosure,
canonical cross-page uniqueness, pending-epoch readiness and native current cursor reauthorization/session/cache.

The API suites cover curated ordering, Everything/state views, profiles and old pins, overlapping labels, source changes, viewer
authorization, disclosure, Search/count isolation, query and cursor bounds, and stale projection delivery. The label outcomes also
prove read-only owner discovery and reads cause no writes, denied follow/update do not materialize, and first authorized writes keep
the logical IDs. Saved-rule editor outcomes are in the same adopted scope and require the shared Source and
[preparation binding](dynamic-rules.md#saved-queries-and-execution-admission). Dynamic outcomes additionally require actual SQL point evidence for opaque state
references, identical denied/unknown concealment, and terminal deletion defeating paused repair and follow.
No runtime pass is claimed by these specifications.

## Ordered implementation plan

Resolve the profile, label and Source contracts first. Use the shared filter registry and cursor
rules for both curated and dynamic lists. Preserve old profile pins when a default changes.
Connect Collection readers to those indexed facts, then account for publication freshness,
freeze and revocation in the existing projection and deletion paths.

Bulk actions must distinguish a unique Subject from a particular curated placement.
[Web](../../../apps/web/src/library/README.md) should follow the same distinction through selection,
confirmation and return. Exercise the [acceptance outcomes](#acceptance-outcomes) and the
[first and deep page bounds](dynamic-rules.md#cost) before enabling a new plan.

## Decisions fixed by this specification

- Empty accounts have one private Everything identity and no state views. Clearing a state preserves all
  other qualifying personal facts.
- Built-in state identities use the canonical profile/state registry and stored accepting release pins, never a global vocabulary or
  localized labels. Old pins survive activation and retirement without reinterpretation.
- Browsing returns unique canonical subjects. Curated editing preserves duplicate occurrences, their notes and order.
- A query-basis mutation invalidates the old cursor with `stale_cursor`; pagination does not promise a snapshot.
- Public dynamic output is only accessible subject membership. On terminal account deletion,
  only active-PUBLIC output retains its last complete published generation; private payload hides at `T` and is erased by bounded work, with durable handoff waiting for no consumer.
- User-authored queries are defined as a bounded later runtime phase and are not first-scope outcomes.
