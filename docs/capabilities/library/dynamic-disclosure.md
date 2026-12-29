# Decide who can see a dynamic Collection

[Dynamic Collections](dynamic-collections.md)

Follow the reader from a discovery candidate to the accessible membership. The owner’s private predicates and the public result have different disclosure rules.

## Access and disclosure

Liked is always private. Other dynamic Collections are private until their curator explicitly changes visibility. Reads authorize the Collection before searching
candidates. A private or unknown Collection has the same not-found response for another account and an anonymous viewer. Suspended valid bearers receive 403 `account_suspended` everywhere, including public/unlisted reads. Missing/invalid/revoked credentials use 401 where required; there is no anonymous-floor exception. Changing visibility uses the existing Collection authorization and revision check. Unlisted and public
visibility continue to use the existing direct-read and listing rules. A pending saved Publication supplies no
shared members until complete output exists, including on the curator's ordinary shared read.

The [live audience views](visibility.md#public-and-private-records) on a built-in read current facts,
even when the curator has explicitly published the Collection. Public Everything contains the accessible Subjects
with a public state. Private Everything also includes Subjects supported only by private non-state facts. A public
state does not expose the supporting facts. Liked opens the current Like records separately from its private
Subject-only Collection. These views need no saved query or publication job.

The whole-query confirmation explains that an explicit publication includes every matching title, even a match from
a private record. Its published membership is independent of later audience changes. It does not publish private
record values.

An owner reads a published or unlisted built-in through the same current selected output as other readers.
The shared descriptor keeps the built-in kind while its owner-only tuple stays private. Its full members page
uses the admitted subject presentation and compares the native member rows again before returning private viewer
overlays. Returning the built-in to private uses the owner fact source. A configured cover or presentation kind
uses the stored Collection reader without changing membership.

The curator's private descriptor may identify the built-in profile and state. It never appears for another viewer. A public or
unlisted members page returns only its ordinary Collection metadata and subject summaries that pass the current viewer's native original AND terminal eligibility, Access, consent, foreign target and source-tuple fence checks. It returns no state, label, progress, holding, query body, predicate, profile pin, private candidate count, or
private member count. Collection membership never grants subject access. Filtering by an owner's personal facts remains owner-only.
These exclusions concern private fact values; publishable built-ins retain the agreed public `builtinKind` and accepted `builtinLabels` presentation. Liked has no public presentation DTO.
An inaccessible subject is omitted and consumes candidate budget just like any other rejected candidate.

Private facts and private dynamic results do not enter public Search/FTS, public Collection membership, subject Collection counts,
or other public projections. Explicitly published dynamic results use the shared monotonic public listing/projection protocol with a
per-kind dynamic adapter. Its public contribution contains only a Collection ID, unique subject IDs, and the shared protocol's
source stamp. It contains no private fact, query, state, label, progress, holding, or count of private matches. A source change,
visibility revocation, or deletion advances the authoritative source stamp. Older projection events cannot restore a withdrawn
membership. Public reads apply the current shared eligibility and subject-access checks; stale or uncertain rows are withheld until
the shared projection is safe.

### Public Collection discovery candidates

Commerce exports `publicCollectionDiscoverySource({pool})` from
`services/kernel/src/library/collection-discovery-source.ts`, independently of viewer summaries.
Active public curated Collections supply native index hints. Saved dynamic Collections require the installed
selected complete Publication witness; a pending B does not replace selected complete A. Private, unlisted,
deleted, missing and incomplete outputs never supply an indexable value. Unlisted remains direct-read only.
The source retains ordinary title/description hints, full Collection identity, revision, exact native
`presentationKind`, the current curated header timestamp, the actual partition epoch/position and, for dynamic
values, only the selected `CollectionOutputRef`. Its additive query operand is
`{presentationKind?, curatorAccountId?, subjectId?, popularity?, order?}`. Each indexable value carries
`presentationKind: {kind:'mixed'} | {kind:'owner',id}`, nullable exact curated recency as
`[updatedAtEpochMicros|null,route,id]`, and query-specific Subject membership and public follower total when
requested. It contains no saved AST, expanded private terms, private facts, working Source capture or unselected
output. `membershipKind` (curated/dynamic) stays separate from the explicit presentation kind.

`read(partition, fullKeys, query, {deadline})` and `page(partition, after, limit, query, {deadline})` observe one
native repeatable-read snapshot, process at most 100 raw `(route,id)` keys and return them in ascending full
identity order. Search applies query eligibility and ordering to those native operands; popularity is descending,
recency is newest first with nulls last, and both use ascending `(route,id)` for exact ties. The source page frontier
remains the last raw identity examined, independent of that later ordering. A page advances past every examined key,
including an unavailable dynamic witness. Decision: a full page returns its last raw key as `next`; a short page
returns null, so an exact multiple can require one final empty page. The existing partial public-listing index
bounds paging; no projection store or second clock is introduced. Snapshots are live indexing hints, not frozen
membership or hydration authorization. Current rereads and monotonic `(epoch,position)` replacement ensure a
delayed positive delivery cannot outrank withdrawal. Consumers use existing Collection updated/deleted/listing
change notifications as key-only reread triggers, including title edits on an already-public Collection.

The current query summary performs an indexed exact-Subject `EXISTS` against live curated members or the selected
complete public output generation. It does not use the four-row card preview as a membership test. A dynamic
build B never displaces selected A; selected complete-empty A is a known empty output, while a private live result
is never a public source. Curator eligibility uses the current disclosed canonical account identity and retains
deidentified versus withheld status. Popularity reads the existing public `follow_count_total` only after current
health admission; it never enumerates followers, infers zero, or uses the owner-only count reader. The retained
query observation combines the native partition position, selected publication and membership facts, current
Account/Subject disclosure stamps, and follow-count health plus the exact aggregate values. Search binds it with
the initiating catalogue observation and rechecks current disclosure before publishing a card.

Decision: curated Collection recency is exact SQL decimal-text epoch microseconds from committed native header
`updated_at`; dynamic recency is the selected public output's committed publication timestamp only when its owner
supplies it, otherwise `null`. The current publication receipt supplies no timestamp, so dynamic recency is `null`
and building B never replaces selected A. Rule edits, private working output, and pending publication B never set a
public recency clock.

`count(partition)` explicitly returns unavailable: Library has no maintained native Collection population census.
It never scans, invents zero or supplies query-count evidence. Fenced/moved/missing partitions are unavailable;
a public dynamic row whose selected Publication witness cannot be verified is individually unavailable and must
be withheld. In particular `collection-source-output-head.sql` does not certify de-identified retained outputs:
a retained-output discovery witness is still needed from the native public-output owner. This producer neither
changes terminal retention/de-identification nor evaluates a query during deletion.

Search owns its Collection union registration, shared index/planner/query and stamp-ordered replacement. Content
owns the mixed Home consumer. The installed adapter composes
`CollectionDiscoverySource.read/page(..., query, {deadline})` with
`readPublicCollectionDiscoverySummaries(dependencies, ids, context, query)`. The latter returns current cards,
per-id disclosed operands and an opaque `queryObservation`; the adapter checks source identity, selected generation,
presentation, membership and popularity against final current hydration before forwarding the operand. Search
translates the agreed tuples into its existing sort contract and keeps the native ascending identity continuation.
See the
[native owner inventory](../../../services/kernel/src/library/cost-discovery.md#public-collection-discovery-source) for exact types
and illustrative responses.

Curated listing-freshness defects remain with their current owner. Shared monotonic ordering, revoke-before-disclosure, rebuild, and
bounded reconciliation still need closure before dynamic adoption. This spec adds no second public-membership table, event clock,
freshness classifier, or projection engine.

Current candidate checks alone cannot protect exclusions and order. Query-level privacy-reduction invalidation and
acknowledgement is also required under [Filtered lists](../search/filtered-lists.md#current-disclosure-and-query-privacy).
Local reductions invalidate public use in their authoritative transaction; foreign source-fence, target, consent
and Collection reductions invalidate affected public use immediately. Acknowledgement covers actual refresh-visible
repair, including dependent foreign repair. Observe safety before execution and revalidate before disclosure;
unsafe, changed, missing or pending acknowledgement means preparing/readiness. Withheld harem facts cannot affect
NOT harem exclusion/order/counts merely because returned subjects pass Access. Paused-indexer cases remain preparing
until the local reduction and all affected foreign repair are acknowledged. Checkpoints, local securityRevision,
ordinary complete generations, returned-ID checks or omitted counts do not certify safety. This abstract seam is
not a certificate store, safety-token ABI, global sweep or new permission authority; native ports remain incomplete.
Omit unsafe totals/facet counts over unchecked populations, with no approximate/as_of or zero/row-length fallback.

Ordinary catalogue edits become filterable within 60 seconds in healthy operation; actual source-to-searchable
lag over five minutes yields readiness. Engine refresh alone is insufficient. Privacy reductions apply immediately;
owner writes appear on the owner's next read, including prepared owner views.

Native owner-only saved reads bind the account fact fence, rule/source basis and complete scoped identity
observation; continuations restart when those bases change and repeat current family/source authority.
Match and rejection originals retain independent original AND terminal checks until disclosure. Prepared reads
also check the complete bounded native Source population, including excluded/order support; incomplete coverage
stays unavailable. Catalogue composition consumes Search's existing queried execution through its native
definition join and complete filter/order privacy observation, retaining its original execution start across
final revalidation. Pending affected foreign repair and unacknowledged reductions refuse disclosure even when
returned subjects pass Access. A direct private read with no such native execution remains unavailable; it does
not create a capture, acknowledgement, certificate or private/public fact mirror.

### Native public discovery card hydration

Search supplies candidate identities; Commerce hydrates them before Content or Web displays a Collection card.
The producer is `readPublicCollectionDiscoverySummaries(dependencies, ids, context)` in
[`collection-discovery-summaries.ts`](../../../services/kernel/src/library/collection-discovery-summaries.ts).
It does not depend on the candidate-source increment, query an index, or create a discovery engine.
Index metadata, cached visibility, and caller eligibility flags never authorize disclosure.

`dependencies: PublicCollectionDiscoveryDependencies` contains `pool`, installed `access`, and optional native
`clock` and media `routeKey`. `ids: readonly string[]` contains at most 100 full routable Collection UUIDs,
including duplicates. `context: PublicCollectionDiscoveryContext` requires `actor`, `partition` and a finite
absolute millisecond `deadline`; optional `time` borrows an existing native `AuthoritativeTime`.
Malformed keys, a key outside the declared partition, or an excessive batch throw `RangeError` before any I/O.
Routes within that partition may differ; the full identity always selects the row. Duplicate work is removed;
each returned identity appears once, in first-requested order. An empty request is ready with no reads.

The exported `PublicCollectionDiscoveryResult` discriminates:

- `{state:'ready', summaries: readonly PublicCollectionDiscoverySummary[]}`: every included card passed current
  native eligibility, Access and final version checks. Unknown IDs, legitimate denials, nonpublic/deleted rows,
  and candidates withdrawn or denied before final disclosure are omitted without existence details.
- `{state:'unavailable', reason:'native_authority'|'changed'|'access'|'partition'|'deadline'}`: no partial list is
  disclosed. Missing output/retention authority is `native_authority`; a still-public changed native observation
  or owner partition epoch/node is `changed`. Access unavailability, unavailable partitions and exhausted
  deadlines retain their separate reasons. Other errors, including unrelated SQL/media infrastructure errors,
  propagate. Unavailable must never be converted into ready-empty or permission denial.

**Decision:** discovery returns a deduplicated, ordered batch union; one unknown authorized native authority
withholds the whole batch, while legitimate missing/denied/withdrawn identities are omitted.

Each of two fresh repeatable-read snapshots uses an input-bounded native Collection/curator batch, one Access
`collection:read` decision batch and one selected-output batch for authorized dynamic keys. Access preparation
runs outside Library checkout and is repeated before the final snapshot. Each snapshot validates the current
owner partition, public active header, lifecycle evidence and native versions. Media presentation runs between
snapshots through Content's existing readable-cover producer. Hydration releases its own read-time capabilities
and connections on success, denial, timeout and failure, and never releases a caller's `time`. There is no
ordinary full Collection read per candidate, catalogue scan, rule evaluation, member preparation or publication.

Curated cards use ordinary Collection presentation, including stored public occurrence count and timestamps.
Dynamic cards require the actual selected complete native publication, validated against the existing activation
receipt, native transaction, Core commit, incarnation and source/member fences. A building B cannot replace A;
a complete empty A is valid, but absence of A is unavailable. Dynamic DTOs expose `outputGeneration` and omit
counts, timestamps and ordering epochs. Unlisted is direct-read only, even for an authorized curator.

All cards expose `kind:'collection'`, full `id`, canonical `destination:'/collections/<id>'`, `membershipKind`,
title, description, public visibility, native revision and ordinary presentation fields. No card includes a
curator account ID, editable media ID, private owner identity, saved AST, pins, expanded predicates, private
counts, working output or custody data. A de-identified curated header uses existing native retention authority.
Dynamic terminal retention needs its actual native selected-output authority; neither a deleted curator nor a
de-identified header can manufacture that proof. The retained-output authority gap remains explicitly unavailable.

Constructed response examples below illustrate the exported union; they are not recorded native executions:

```ts
{ state: 'ready', summaries: [{
  kind: 'collection', id, destination: `/collections/${id}`, membershipKind: 'dynamic',
  title: 'Reading list', description: null, visibility: 'public', revision: 2,
  presentationKind: null, presentationKindSource: 'mixed', cover: null, coverSource: 'pending',
  outputGeneration: completedGenerationA
}] }
{ state: 'unavailable', reason: 'native_authority' }
```

Search and Content consume this owner-local union, preserving its unavailable discrimination and canonical
Collection destination rather than recasting a Collection as a Subject. The native fixture scenarios are in
`services/kernel/test/library/collection-discovery-summaries.test.ts`; their execution is separate from these
constructed shapes. Broader mixed Home and rendering integration belong to Content and Web respectively.

**Composed caller bound and cost derivation:** the installed Search owner adapter accepts at most 200 identities,
groups them by native partition and calls Commerce in batches of at most 100. A same-partition 200-identity
lookahead therefore makes two candidate reads and two hydration calls; each hydration performs two current
Library snapshots, two Access preparations and two `collection:read` decision batches. Each snapshot reads the
partition once, the requested Collection/curator rows in one bounded batch, and selected output in one bounded
batch when dynamic rows are present. Candidate `read`/`page` uses one read-only Library transaction, one partition
read and one key/page statement, plus at most one native selected-publication point statement per eligible dynamic
key (at most 100); its returned rows and serialized items are bounded by the raw-key limit. Hydration result rows
and output rows are each bounded by the distinct input count (at most 100). Existing cover presentation runs
between snapshots and retains its per-cover native reference and media authorization checks; there is no per-card
Collection Access lookup and no account/history scan. Repeated reads and retries pay these bounds again. Discovery
creates no write locks, command dispatches, receipts, cleanup or background work. Physical SQL row visits and
buffer blocks, including publication-join fanout, remain unmeasured until the controller's native growth run.

At terminal account retention, an existing de-identified curated public header remains eligible through its native
retention evidence. A retained dynamic output without the native retained-publication witness remains unavailable:
the candidate source returns `selected_publication_witness_unavailable` and hydration returns
`native_authority`. Discovery does not treat deleted-account absence, saved private capture, or an old selected
head as that witness. The native population census also remains unavailable. Worker typechecking and focused
discovery tests do not establish the deferred frozen/native acceptance, Search and Content Home acceptance,
64/512/4096 retained-handle growth, browser review, root/full-Kernel checks or heavy placement checks; those remain
with the controller.

### Account deletion and adopted public output

Saved rule private-family admission follows native own-account reads: bearer scopes, current account standing and exposure, without synthetic account resource grants.

Account deletion is terminal at fresh authentication plus typed confirmation time `T`; only `account-tombstoned.v1`
exists. There is no account restore, scheduled/cancelled event, `accountDeletionState` port, or account-generation
counter. Private, UNLISTED and already-deleted payloads hide at `T`; bounded durable purge starts at once and erases them
as work settles. The 30-day undo window applies to individual-record deletion only. Legal-hold integration is deferred from first scope; this specification requires no new hold or payload-custody engine.

**DECIDED:** Collection identities and retained sets are classified at `T`; only Collections active and PUBLIC then
survive. A public dynamic Collection freezes its last complete published subject set at its last completely published
generation. It remains read-only and de-identified, returning unique subject IDs through current viewer-native access;
private predicates and facts are not public output. Pending or unpublished generation B never replaces completed A.
Never evaluate a fresh query at `T` over undisclosed private facts; if no generation completed, no subject set is
manufactured. Private, UNLISTED and already-deleted Collections, including formerly-public ones, are erased by bounded work.

Native terminal cleanup records only a proven selected A in `collection_retained_output`, using the actual
Collection ID and an account-free locator guarded by the original committed publication proof; no query runs at T. Live native custody keeps
physical deidentification pending while rules and unrelated private references drain. Pending B, canonical
working/result references and staging evidence drain in bounded child-before-parent pages. The existing Library
participant owns this work; shared Core/DBOS history and foreign Source holds still require their actual owners.
Ordinary saved-view Undo preserves the in-place rule, immutable release and identity without new rule admission.

Every new directory/support/change/registration/frontier/prepared/intent store, identity effect and first-apply
custody joins the exact Library [A5 inventory](../../../services/kernel/src/library/retention-inventory.md#retention-inventory), bound
to native transactionId/component/job and terminal T. Shared history/work artifacts join their actual owner custody;
missing whole-role proof stays pending. Heads/counters are removed last after fact hooks cannot recreate them.

The durable terminal handoff records freeze/revoke and bounded purge work, then returns without waiting for projection consumers; the
delete response may precede purge completion. Delayed delivery cannot adopt B or resurrect erased facts. [Deletion](../accounts/deletion.md)
governs individual-record tombstones and 30-day undo: restore rechecks `deleted_at`/`purge_after`/CAS and restores the same historic
fact and pin. Individual early purge needs platform permission. Takedown never schedules purge; legal-order purge needs platform authority. Business transitions define neither undo
nor purge timing, and this contract adds no lifecycle engine or synchronous wait.
