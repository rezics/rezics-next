# Present a Realm and its public assets

Resolve the [current Realm](realm-community.ts) and [its media](realm-media-read.ts) separately. Keep a
discovery candidate distinct from permission to read a Realm or serve its image.

## Community presentation

[`community-presentation-model.ts`](community-presentation-model.ts) exports `CommunityPresentation` and its closed runtime schema, composed into
`BoardView.community`. Only a genuinely Global board whose native `realmId` is null has null community.
Realm dependency failure fails disclosure, rather than manufacturing a Global board or another container.
Board title/purpose remain separate from current Realm title/summary; `description` preserves even an empty summary.
The current native Realm heads, lifecycle versions, active state, read authority and placement epochs are checked before
and at final disclosure. A community without a catalogue carries `contextId: null`. Its identity, read access,
membership and discussions remain independent of Global identity and editorial grants. Home and My Realms
pass `{ includeJoin: false }` because their own viewer observations supply current action advice. Standalone
presentation still reads join advice. Both modes verify ordinary Realm read authority and protected bans.

`readCommunityPresentations({pool, access, clock?}, realmIds, {actor, deadline})` accepts at most 100 distinct
routed Realm identities and returns a map of currently readable verified presentations. It batches full keys by
row kind in one REPEATABLE READ snapshot per round. Realm board lists retain their existing candidate window,
deduplicate container/rules references and enrich the response once. No client per-card HTTP, cross-partition
SQL join, page refill or retry scan is introduced. The native internal BoardRecord remains independent of
presentation, so ordinary exact post reads never recursively enrich their container.

`readExactPublishedRules({pool, access, clock?}, refs, {actor, deadline})` is the native exact rules dependency;
each reference is `{realmId, postId, revisionId}`. It batches native post/ancestor/thread/board/Realm/revision keys,
uses the same Content row admissibility and Access decision formula as ordinary reads, and requires the selected
post to remain published and its ancestors to remain ordinarily readable. It verifies the exact native revision belongs to that post
and a board of the specified Realm, plus current parent disclosure and matching before/final source signatures
and epochs. Text-profile canonical bytes are bounded to 65,536; native document parsing, SPDX and digest validation
remain authoritative. Missing, concealed or erased sources produce no rules; a dependency error produces unavailable.
No caller can supply a successful authorization flag, and no authored body is stored in Realm or Semantic JSON.
`readExactPublishedRulesForAuthoring` uses the same two-round exact observation and limits, adding only currently
admitted title, author, thread and board headers, the exact revision's bounded media IDs, current-head equality,
native `post:revise` advice for the exact selected post, and a closed erased/concealed state. The Web editor uses the
native thread ID as its media target and still checks each media claim through the existing owner. The edit action is
stable across both observations; a changed decision is unavailable advice. Erasure metadata requires native tombstone
read authority; the historical body is never returned for erased or concealed sources.

`RealmPresentationOptional<T>` and `RealmPresentationImage` belong to [`realm-media.ts`](realm-media.ts). Unset images are `none`.
The installed `readRealmPresentationImages` reads at most two exact media keys per distinct Realm after releasing
other source snapshots; repeated boards share that result within the existing limit of 100 Realms. It owns current
media authorization and source/final checks; the outer final round still verifies Realm binding and lifecycle.
Concealed or erased images are `none`, and native dependency failures are `unavailable` without cached facts. Available
images may contain only actual derivative facts (at most twelve variants), actual largest derivative dimensions,
and stored optional placeholder/focal-point/credit, with absent metadata null. They never carry original URLs,
storage keys or account identity. Summaries never authorize downloads: the existing media id/variant transport
must check current container and media fences, including conditional requests. No successful media claim is stubbed.

`members` consumes Accounts' original [`community/member-count.ts`](../community/member-count.ts) export
`readRealmMemberCount(client: AccessClient, {realmId, at: AuthoritativeTime})` returning
`Promise<Readonly<{count:number, version:string}>|null>`. The installed producer owns native source version,
removal coverage and bounded initialization; Content owns no count, version, control row or transition engine.
Until that producer lands, its declaration throws unavailable. Null or source failure maps only to
`{state:'unknown', count:null, version:null}`. A native positive result maps exactly to
`{state:'current', count, version}`, including a genuinely proven zero. The reader calls the native fixed-point
helper once per distinct readable Realm in each existing round, using that snapshot's actual `AuthoritativeTime`.
It releases other source homes before the final Realm snapshot. Final source loss or a changed count/version
withholds members as unknown without retry or refill; privacy, lifecycle, source binding and epochs must still
pass independently. No membership COUNT, roles, follows, visitors, fabricated zero or cached total is substituted.
`join.membership` reads the actual current self interval; its action also needs
the native `realm:join` admission used by join/leave. Public anonymous readers receive sign-in, protected self-join
is absent, and owners or viewer actions are never treated as membership. A 202 workflow remains pending until its
native interval settles. All membership, permission and source evidence is refreshed at final disclosure.

### Cost community presentation read

- Touches: distinct full Realm keys, current self memberships and protected bans; fixed source/final
  placement/head anchors and native Access batches; one native member-count point helper and at most one exact
  rules pin per distinct Realm per round; at most two selected media keys per distinct Realm.
- Bound: O(changes log R), at most 100 returned boards and their deduplicated containers/rules, two fixed
  source rounds, at most 33 post keys per rules chain, 65,536 canonical bytes per rules document and at most
  twelve actual derivative facts per image. Existing list candidate bounds remain; no count scan or history walk.
- Growth check: later reuse [`test/community/growth-realm.test.ts`](../../test/community/growth-realm.test.ts), [`test/content/growth-threads.test.ts`](../../test/content/growth-threads.test.ts) and
  the existing media growth harness. Native, physical, visual, cleanup, main and root
  proof remain outstanding; focused cases and a compiler pass do not claim these outcomes.

## Realm presentation media

Content owns Realm assets. [Community](../community/README.md) owns Realm settings and revisions.
Consumers enrich presentation separately. Exclude Board overrides, rules and member counts from this producer.

`realm-icon` and `realm-banner` are native media purposes with the actual Realm as `containerId`.
`POST /v1/realms/{realmId}/media` accepts only `{ purpose, mediaType, byteCount, sha256? }`, with no undeclared fields.
It uses `parentCreationAuthorization` with current `realm:manage` on the active `community.realm` at authoritative T,
then the existing uploader/new-media initializer, reservation receipt and reserved event. The media and Realm share
an exact route/home. It adds no `media:create` grant on a Realm and no account-avatar reuse.
Reservation status includes the native purpose. The existing `/v1/media` request schema remains unchanged.

Completion is website-only through the server-side uploader BFF with `private_key_jwt` tokens. `media:complete`
checks uploader, container, reservation, measured bytes and declared hash under 20 MiB. Realm completion also checks
the active Realm and current `realm:manage` at each attempt's authoritative T before receipt replay. Accounts owns
registration/scope and Web owns transport; missing mapping denies, and no client scope widens. Sharp re-encodes
AVIF/WebP under 40 million pixels and
the current width ladder, with at most twelve variants; rejected state and 24-hour collection remain.

`claimRealmPresentationMedia(tx, { realmId, author, avatarMediaId, bannerMediaId })` is called by the native Realm
settings command **after** appending its revision and moving the head with CAS, in the same transaction. It requires
the live command's execute authorization for exact `realm:manage`, home and account/client/requested-by binding;
the supplied Actor grants nothing. The exact current Realm head and revision must be written by that transaction,
with the same author and a predecessor. An arbitrary command or a copied query executor cannot claim.
Each non-null slot claims one available, unfenced same-route/same-Realm image uploaded by that actor, with matching
purpose. A mismatch throws `MediaUnavailableError`, for the settings consumer's uniform 409 `media_unavailable`.
The permanent `claimed_realm_id` and `claimed_at` cannot move or clear. Null slots clear selection only; immutable
prior revision claims survive. No separate claim HTTP route or generic claim constructor exists.

`readRealmPresentationImages` returns the exact optional image types exported by `realm-media.ts`. Unset, erased,
concealed, unclaimed or mismatched images produce `{state:'none',value:null}` without identifying reasons.
Optional dependency failures produce `unavailable` with no cached value. Available summaries contain only native
media/container IDs, largest derivative digest and actual dimensions and at most twelve derivative format/width/height
facts. Missing stored placeholder/focal-point metadata is null; uploaded native assets have null credit. No storage
key, original, account identity or source URL is disclosed.

The helper checks the current Realm, native Access and exact media
availability/security fences at fixed source/final anchors. It preserves the Realm's Context binding and has no
removed-container Global fallback. The existing media-id/variant download transport repeats that native chain for
every request, including conditional requests. It permits only available derivatives of permanently claimed Realm
assets and uses `private, no-store`; originals are never served. A summary is never download permission.

Collection already excludes `claimed_at` media. Account upload erasure recognizes actual permanent Realm claims
through the existing retained-upload disposition, retaining the locator for its ordinary proof pass and the objects
with their Realm revision owner. Explicitly erased media still requires prefix deletion before locator removal.
There is no new cleanup coordinator, acknowledgement or custody proof; later native/physical evidence remains due.

### Cost Realm asset reservation

- Touches: current Realm parent/head/Access, one media insert, uploader initializer, receipt and existing reserved event.
- Bound: constant rows/statements, O(log R) indexed work; no account-image or revision-history search.
- Growth check: later reuse [`test/content/growth-media.test.ts`](../../test/content/growth-media.test.ts) with the Realm parent.

### Cost Realm asset completion

- Touches: exact reservation/uploader, current media:complete and Realm management, one update/receipt/event.
- Bound: constant rows/statements, O(log R), existing 20 MiB byte bound; authorization repeats before replay.
- Growth check: later reuse `test/content/growth-media.test.ts` with current Realm management.

### Cost Realm presentation claim

- Touches: authorized Realm settings head/revision, at most two exact media rows and permanent claim updates.
- Bound: O(changes log R), at most two changes in stable lock order; no history walk or reference scan.
- Growth check: later reuse `test/community/growth-realm.test.ts` with two matching assets.

### Cost Realm image summary and download

- Touches: fixed source/final Realm/media anchors, independent host anchors and Access; at most two media and twelve derivatives each (one selected slot for bytes).
- Bound: constant rows/statements, O(log R) per exact probe, fixed anchors and no retry/discovery loop.
- Growth check: later reuse [`test/content/growth-media-realm-download.test.ts`](../../test/content/growth-media-realm-download.test.ts) with native assets and conditional requests.

### Cost Realm asset publication

- Touches: existing image job, one source object/media row, at most twelve derivative objects/rows.
- Bound: constant indexed statements, O(log R); existing 20 MiB and 40-million-pixel decode bounds.
- Growth check: [`test/content/growth-realm-asset-publication.test.ts`](../../test/content/growth-realm-asset-publication.test.ts) captures Realm HTTP reservation and registered image-workflow completion.

### Cost Realm asset collection and account erasure

- Touches: existing fixed collection/upload pages; each media disposition reads the exact permanent claim marker.
- Bound: O(p log R) for existing page size p; no extra owner fanout, coordinator or historical revision walk.
- Growth check: [`test/content/growth-realm-asset-collection.test.ts`](../../test/content/growth-realm-asset-collection.test.ts) measures native Realm icon/banner collection and retained permanent-claim exclusion; account erasure remains [`test/content/account-erasure-uploads.test.ts`](../../test/content/account-erasure-uploads.test.ts).
- Fixture decision: selected Realm assets and the permanent claim use native HTTP; unrelated media and retained history are seeded outside observation, while collector pages, refusal, retry and storage effects stay inside capture.

## Zone presentation media

`zone-avatar` and `zone-header-artwork` use the shared reservation, completion and image job.
`POST /v1/zones/{id}/media` binds the media to the native Zone's exact route and ID. Reservation and completion check its current
`zone:configure` authority. The configuration command claims each newly selected available asset in the
same transaction as the new Zone head. The two selections can be cleared independently.

The media transport serves processed derivatives after checking the current slot, Zone readability and media
fences on the same route. The normal upload inventory and processing bounds apply. Public image summaries
provide dimensions and a derivative address.

## Realm discovery source

`createThread` records original public discussion starts in the thread home. Qualification belongs to that
command's authoritative T: published discussion/thread/opening, published Realm board, active explicitly public
Realm epoch and anonymous Realm readership. Each check releases its checkout before the next home. Drafts, reviews, replies, edits, publication, membership and Global or protected
boards supply no contribution. Existing threads are never backfilled. Canonical documents, references, grants and
parent creation retain their native command behavior.

`realm_discovery_contribution` stores only exact source identities, original epoch, UTC creation day, current state
and a bigint source version. The closed internal `com.rezics.content.realm-discovery.changed.v1` event commits with
the source command in its native outbox. It carries no body or actor identity. Native opening-post deletion/erasure
and thread/opening takedown retract an originally qualified start once; replies do not retract it. Native page erasure
uses the same exact source module. Source versions advance on actual state changes, independently of receipt replay.

Community's consumer contract is `readDiscoverySource` followed by `prepareDiscoverySourceApply` from
[`discovery.ts`](discovery.ts): release the source read before the aggregate command, compare immutable binding, and apply the
absolute source state only above the consumer's stored version. A delayed positive delta reads a newer negative
source fact rather than resurrecting it. The native envelope supplies causality and deduplication; this preparation
is not a fence acknowledgement or permission to disclose a rank.

The outer native command boundary in [`discovery-mutation.ts`](discovery-mutation.ts) commits preparation using the exact requested
actor/action/receipt intent before entering any source mutation. The opaque intent hashes the native identity,
command kind/key/digest and exact source; the journal stores no actor, credentials or submitted body. Preparation
checks the original command's completion only after current authorization, so an authorized replay adds no fence.
A probe that finds a completed command, a non-qualifying source such as a reply, or an existing generation rolls
back its transaction before returning. This discards any provisional governance attribution. The original
executor still checks fresh authority and records actual governance use with the committed mutation.
Each generation binds the native security revision, contribution version and original Realm epoch. Board takedown
binds the current same-home Realm epoch and emits an exact board-version fact, never scans its threads.

`prepareDiscoveryMutation` releases source preparation before `commitDiscoveryFence` enters Realm home, then
separately commits the exact fence acknowledgement in source home. The actual point, author page, restoration or
appeal command still authorizes at its fresh T before its original receipt lookup and preserves the synchronous
response/receipt. `lockDiscoveryMutation` checks READY, exact generation and both native/source versions in that
original source transaction. `applyDiscoveryMutation` verifies the actual native version change, applies the source
delta and records APPLIED with the executor's transaction binding atomically. No callback may assert success.
Appeal reviewer independence runs in both preparation and effect; `liftTakedown` stays inside the appeal transaction
and refuses counted targets without that outer lock. Author pages restore their existing initiator in both commands,
retain the exact page/step receipt identity and the maximum of 100 posts. Physical cleanup is unchanged.

## Restore or withdraw a Realm start

Restoration checks the anonymously readable, explicitly public active Realm and original
epoch again at the actual command T, plus the published board and current available/published thread/opening.
Only originally qualified contributions can regain a positive state. Epochs never change on the contribution itself.
Protected creation, a protected interval, removed containers and delayed positive deltas cannot upgrade old input.

The registered native effect verifies the real outbox envelope and reads the committed operation/source outcome,
then assigns absolute versioned state in Realm home and resolves only that exact fence. Terminal fence tombstones
prevent delayed preparation from reopening it. A failed source executor is resolved by a locked ABORTED CAS before
its fence can clear; an APPLIED winner projects its actual outcome. The same source lock prohibits any late effect
once abortion wins. The existing collection step recovers at most 50 terminal unprojected keys per partition step; it never
infers abortion from time, missing process, unavailable evidence or an exception alone. A crash leaving an unknown
live generation stays pending until a native attempt resolves it. A new authorized retry uses a new generation after
ABORTED; old cleanup cannot erase its fence. No new workflow API, scheduler, queue or erasure coordinator is added.

Community's exported `readRealmDiscoveryGate` returns the exact current epoch/generation and whether it is settled.
Later aggregate disclosure must match that generation after bounded bucket application, check current board state,
Realm/host eligibility and final disclosure again. `realm_discovery_source` and `realm_discovery_board` contain
versioned native facts. They expose no public counts.

## Bound discovery work

Cost: qualifying creation retains one exact board/Realm neighborhood and one source INSERT/outbox delta.
A source change adds one source preparation, one exact Realm fence, one source acknowledgement, the original source
effect and terminal projection/acknowledgement, each a separate bounded native command. Source/receipt/fence reads
are exact indexed keys. A board change touches one board fact; the later bucket consumer must use at most 31 day
keys per board, durable bounded pages for multiple boards, and O(changes log R) rank updates. Erasure pages retain
100 posts and one opening contribution; recovery reads at most 50 terminal keys per partition step. There is no thread,
membership, revision-history or descendant scan, cross-home SQL join or held cross-home transaction.

The Community producer also exports `RealmDiscoveryChangeValue`, `RealmDiscoveryCommittedChange`,
`RealmDiscoveryChangePage` and `readRealmDiscoveryChanges` from [`community/discovery-source.ts`](../community/discovery-source.ts). This is a bounded
committed Realm-home log, not a callback for consumer-supplied records. Every changed mirror fact and exact gate
resolution commits with consecutive Realm generations and the actual executor transaction id. Native source
versions remain separate from these generations. `projectDiscoveryMutation` and `recoverDiscoveryMutations`
retain their original source-owned outcome/recovery contract; aggregate callers never acknowledge or abort them.
See the [Community owner contract](../community/docs/discussion-publication.md#public-realm-discussion-discovery) for the exact reader,
predecessor, lifecycle binding and consumer obligations. Source qualification and synchronous mutation responses
are unchanged.
