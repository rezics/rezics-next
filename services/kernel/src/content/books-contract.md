# Publish a Book or a fixed edition

Determine the source first. An original [manuscript](manuscript.md), a [hosted
catalogue](hosted-catalogue-subject.md) and a [fixed edition](edition-commands.ts) have different publication
and read requirements.

## Publish from Studio

An author starts an original Book by saving a [private manuscript](manuscript.md). The opening and empty
outline are created together on the author's account route. Saving an opening correction keeps the
published title, introduction and Subject references in place until the author explicitly publishes the
update. Chapter releases keep their addresses. A chapter save has its own revision history.
It needs no community or posting permit. A writer who wants to collect existing Posts can instead start
a catalogue at a Post they can revise. That source keeps its own author, visibility and container policy.
An ordinary article or column needs no catalogue. Semantic owns bibliographic associations.

[Hosted chapters](hosted-chapters.md) owns the shared outline and release operations. Parts can be empty.
A list at the root is a tree. The maximum depth is 16. One direct request accepts up to 512 placements.
Authors can build larger outlines with bounded edits. A permanent occurrence ID identifies each placement
through moves and removals. Multiple occurrences may share a source. An occurrence keeps its kind and
default source document or Post. A new structure revision may select a different revision of that source.
Sibling positions are dense and zero-based. Stored preorder supplies navigation.

Outline writes compare the current structure revision. Retrying a command rechecks authorization before
returning its receipt. A failed placement leaves an independently saved manuscript or Post intact.

Release selects an ancestor-closed subset of a specific current structure and compares the previous publication
ID, atomically appending a frozen manifest and advancing its public pointer. Unselected placements are absent.
A release does not globally publish a target Post or grant other-product draft access. Exact Book-scoped source
consent and current native disclosure are owned in
[hosted chapters](hosted-source-access.md#private-to-public-boundary); unselected revisions stay private. Later body or
structure edits do not change a released revision's bytes. Releasing an empty selection withdraws the current TOC;
explicit historical manifests still obey current catalogue and target Access.

The [chapter body-language contract](hosted-authoring.md#chapter-body-languages) adds explicit draft language
associations to existing exact authored targets, frozen atomically by publication. It preserves the default target,
ordinary source authority and old exact body links. Web supplies the language control; neither UI locale nor a
mutable draft chooses different bytes for an already pinned body.

## Select an edition or catalogue

Books, Posts and fixed editions share exact-selection, retained-version, current-use and reclamation invariants.
Content owns Book candidate storage and the immutable publication descriptor; Access and Commerce retain their
native eligibility and benefit decisions. Activation captures per-home authority generations before target checks,
pages at most 20 distinct targets, then locks only proved dependency homes for the final pointer CAS. It never
rebuilds the candidate, reads target bodies or expands retained-root cleanup. Current reader checks remain separate.

Use [the catalogue API](hosted-reading.md#reading) to select the current release, read an older release
or open the draft with current edit authority. A reader needs current access to the opening and the exact
selected chapter. An unavailable chapter exposes only its occurrence, parent, order and kind. An available
chapter resolves to canonical Document bytes, SHA-256, original author and licence. Placements store references.

[Subject discovery](hosted-catalogue-subject.md) lists Books with a visible opening and a nonempty current
release. It uses the original opening's references for a manuscript and the Post and Thread associations for
a Post catalogue. Content rechecks the exact release and current disclosure when Library resumes reading.
A withdrawn listing never substitutes another edition or chapter for a saved address.

A source author can [allow or revoke reuse](hosted-source-access.md#private-to-public-boundary) of an exact
private Post revision in one Book. The Book's author cannot grant this by placing a reference. Public Posts
retain ordinary eligibility. A private manuscript chapter belongs to one Book and requires exact membership
in a released outline for public reading.

## Bound outline navigation

Children, outline and directional navigation expand the AVL subtrees intersecting a window of up to 20 slots
plus one lookahead. Count prefetched child roots and the paths used to prove membership, verify parent links
and detect cycles. The [window reader](hosted-version-read-pages.ts) shares pending node reads within each
index and snapshot. Outline and navigation batch sibling ranks by AVL level. Each physical node batch takes
up to 512 distinct IDs. Memory grows with the window and its paths. Dependent rounds grow with tree height.
[Continuations](hosted-reading.md#page-through-the-release) advance over denied slots without refilling them.
Moving an occurrence preserves its address in the earlier revision.

For each requested [node](hosted-version-read-nodes.sql) or [occurrence](hosted-version-read-occurrences.sql),
seek the greatest sequence at or below the selected snapshot within the route, catalogue, generation and ID.
Nodes also bind the index kind. One batch of K distinct keys uses one statement and selects at most K version
rows, including tombstones. Discard a tombstone only after selection. Otherwise a removed placement could
reappear. Reconstruct results in caller order by ID. Two placements of the same document retain separate pins.
For a Part updated by 4,096 point appends, a root page still selects one of its 4,097 states. Count B-tree
descents, identity joins, physical rows and blocks separately when measuring [growth](../../../../docs/areas/content/books.md).

For a published manuscript with readable canonical chapters and no language preferences,
count these [placement reads](hosted-chapters-version-reads.ts).

- A directory reads the sibling root and window, then hydrates only the consumed occurrences. A nested page
  also verifies the parent in preorder. Each admitted chapter adds two [membership checks](manuscript-disclosure.ts),
  at initial and closing disclosure, even when several placements share a source.
- A body resolves one exact placement and repeats it for both membership checks. Each placement reads the
  occurrence, preorder rank, sibling root and sibling rank. Only the initial source read loads the Document.
- Each navigation direction ranks the origin in preorder and reads the chapter window. A nonempty page batches
  occurrences, distinct parent roots and sibling ranks before disclosure. An exhausted direction still pays for
  the origin and window check. With one neighbor each way, the body and both directions together probe the
  preorder root nine times. The body contributes three probes. Each direction adds one for the origin and
  two for the neighbor. Add one placement per Part on a requested path. Count route metadata, language
  preferences, media and current access separately.

The [hosted catalogue API contract](hosted-chapters.md) defines operation IDs, request fields, current draft
selection, canonical byte encoding, continuation binding and cost.

## Fixed authored paid editions

A native `content.edition` is a pointer to exactly one authored post revision in the source post's route. It stores
creator, target subject, thread/post/revision, canonical SHA256 and immutable SPDX licence; it stores no body, file or URL.
`POST /v1/contentEditions` accepts only `{ postId, revisionId, targetSubjectId }`, requires current `post:revise` and the actual
post and revision writer, and returns 201 `{ editionId, editionRevision }`. The revision writer is checked by its
exact native `editorial.write_basis` transaction, without a history scan. Missing original provenance refuses enrollment.
The target must already belong to that exact immutable revision's `subject_ids` and be currently readable through
native `subject:read`. A different current head cannot add an association to the selected revision. Publication pins
that original subject in the immutable source digest; missing, hidden or redirected subjects refuse sale and delivery.
Creation makes a draft and initializes the narrow `content.edition.owner` role atomically through parent creation.
The role adds only `edition:read`, `edition:sell`, and `edition:unpublish` on that edition.

`POST /v1/contentEditions/{id}:publish` accepts `{}`, requires `Idempotency-Key`, quoted `If-Match: "1"`, current
`edition:sell` AND source `post:revise`, and the same actual native author. Publication is a separate native command
after owner grants exist. Its immutable operation records the real admitted actor, scopes, floor/operator and
original delegation, source digest, executor transaction and exact receipt locator/digest. The receipt commits the
entire allowlisted durable initiator record. Content's concrete `readEditionInitiator` independently verifies that
operation, exact source, native write basis and original receipt; missing/collected or replaced evidence cannot
restore a publisher. A draft is never sellable or byte deliverable. A new version requires a new edition ID.
`POST /v1/contentEditions/{id}:unpublish` accepts `{}` with current revision `If-Match`, requires the current creator
and native owner action, and is terminal. Both commands return `{ editionId, editionRevision }`; unpublication does
not issue refunds. Receipt replay repeats fresh native admission and source guards before receipt lookup.

`GET /v1/contentEditions/{id}` returns exactly `{ editionId, editionRevision, state, targetSubjectId,
creatorAccountId, revisionId, sha256, licence }` under current `edition:read`. State is `draft`, `published` or
`withdrawn`. Draft metadata additionally requires the creator's ordinary source read.
`GET /v1/contentEditions/{id}/revision` returns exactly `{ editionId, revisionId, sha256, licence, body }`, where body is the
canonical native DocumentSnapshot. Revision delivery requires an authenticated account; an anonymous request
returns 401 before looking up the selected edition. Buying or granting `edition:read` never grants ordinary `post:read`.
Both reads use private, no-store responses; conditional headers never skip authorization or return an unchecked 304.
Unknown, removed and hidden resources return 404; ordinary native refusals and retryable infrastructure errors retain
their normal problem semantics.

### Returning to authored editions

`readCreatorEditions({ pool, access, clock? }, actor, { accountId, cursor?, limit? }, { deadline })` returns
`CreatorEditionPage = Readonly<{ editions: readonly ContentEditionView[]; next: string | null }>`, importing the
actual edition model. `GET /v1/accounts/{accountId}/editions` exposes that exact page under the installed
`edition:read` action with private, no-store responses. Only an authenticated actor for that same account can list;
another account receives 404, including when it could read an individual published edition.

The native default worker's `content_creator_edition` effect consumes the existing committed creation event.
It validates the exact outbox slot and original account write basis against the immutable edition creation
transaction, releases the original home, and inserts only `(creator account, edition ID)` in the creator home.
Duplicate delivery has no effect. The existing creation and publication commands, identity attribution, owner grants,
immutable bindings and sole native body remain unchanged. A closed native content erasure fence refuses late
candidate enrollment; this locator is not a new erasure participant or acknowledgement proof.

The primary key supports ascending immutable edition-ID keysets. Each request examines at most `min(limit, 20)`
candidates (default 20), with no refill or lookahead row. A full candidate page has a continuation even if every
candidate was hidden; a final full page can require one empty continuation. Shared authenticated encrypted list
cursors bind account, viewer, effective page size, home epoch and the last examined ID, expire after 15 minutes,
and conceal skipped IDs. A dedicated HMAC-derived key uses the existing pool-bound native receipt key ring, so
the producer interface needs no new signing configuration and does not reuse receipt MACs.

Candidates confer no authority. Each candidate is read through the owning metadata reader before and at final
disclosure, with the creator's ordinary source read required for published editions as well. Current source,
subject, seller/creator identity, ancestry and installed edition metadata grants decide the exact DTO. Refused or
missing resources are skipped; retryable source/partition/Access failures propagate and never become an empty
success. Drafts and withdrawn editions follow that same native metadata authority. Inventory does not require or
claim Commerce sale eligibility, entitlement, delivery, ownership count or body access. There is no historical
backfill or completeness claim: pre-index editions require a separately supported bounded original-row enrollment,
never a request-time table scan. Web owns the consuming creator page.

`readContentEditionSaleAuthority({ pool, access, clock? }, editionId, context)` returns only an active current
publication. The server-only `readContentEditionMechanicalSaleAuthority({ pool, access, clock? }, editionId,
{ deadline })` uses that same private native verifier for fresh Commerce capture/fulfilment eligibility without a buyer
actor or workflow ReadContext. It returns only the same closed native identifiers, creator and licence; it grants no
delivery or cleanup authority and has no HTTP route, fact issuance, grant or write side effect. The normal caller
entry retains its actual actor's subject and parent checks. Every sale/fulfilment independently restores its original
publisher for `edition:sell` and `post:revise`
at the same live native read T, before target checkout. Each action uses its own restored identity and current
formula; neither identity grants anything to the request's buyer. The publisher also independently restores each
subject, board, Realm, thread and source/ancestor post read at that same T and fixed deadline. Each exact
authority anchor validates its own native row before checkout of the edition home. Action evidence is never reused
for another action; the real buyer still passes its own independent read checks. Kernel supplies
`editionPublisherAccess` as the same mounted native evaluator before the request Realm adapter. A restored
`thread:read` identity cannot prepare the adapter's additional `realm:read` action. Publisher Source instead
restores that Realm action independently and retains its current association and final formula checks; buyer
reads continue through the request adapter. This composition changes no identity ceiling or permission operand. Current consent comes from the
mounted Auth reader or the standard Auth consent configuration. Absent configuration is typed unavailability. Current seller grants,
native author/source/licence/binding and original receipt are checked again before returning authority or bytes.
One fixed deadline bounds all restorations and final evidence to at most 1,000 ms. Reads mint T on a released
bounded connection and release it in finally; commands use only the executor's T.

The buyer independently passes the ordinary board, thread, every ancestor post, Realm reads and native
lifecycle checks. Only the explicitly enrolled protected source post's own read grant can be supplied by the edition.
Draft, takedown, erased/removed source or ancestry, pending account-erasure fence and missing source bytes refuse
delivery before preparation and at final disclosure. Source erasure immediately disables edition reads. The existing
[post cleanup](erased-post-cleanup.ts) nulls those same revision bytes; the edition has no surviving copy.

The canonical benefit type is re-exported from [`access/authenticated-benefit.ts`](../access/authenticated-benefit.ts). Kernel composition mounts
Commerce's `createContentEditionBuyerFactReader` on `AccessConfig.contentEditionBuyerFactReader`; Commerce never
calls Content recursively. The Access owner's opaque issuer and formula integration and Commerce's native current
entitlement reader are installed; the reader issues a fact only after releasing its buyer-home checkout. Native owner/direct
grants still use the ordinary formula. No Content permission evaluator is added.

| Operation | Touches | Bound | Growth check |
| --- | --- | --- | --- |
| Edition draft creation | Exact post/revision/write basis and selected subject association, released native subject and board/Realm/account homes, ordinary ancestry, one edition INSERT and native owner grant initialization | One fixed source and subject; at most 33 posts; body at most 2 MiB; O(H log N) plus existing Access bounds | None: focused native outcomes in [`test/content/edition.test.ts`](../../test/content/edition.test.ts); no growth claim in this delivery |
| Edition publish/unpublish | Exact edition/source/subject, ordinary source/ancestry Access, one CAS; publication adds one immutable operation and receipt commitment | One source, subject and operation; at most 512 recorded scopes; no history scan | None: focused native outcomes in `test/content/edition.test.ts`; fixed indexed keys |
| Edition metadata | Exact edition/source and released subject existence/read checks before and final, ordinary current parent guards and edition Access | One pinned subject; at most 33 posts and one board/Realm; no bytes or source URLs | None: focused native outcomes in `test/content/edition.test.ts`; no growth run requested |
| Creator edition candidate projection | One native outbox envelope (at most 1,000 slots), immutable edition and original write basis in one released source snapshot; one creator-home fence and idempotent candidate insert | Constant bounded envelope and indexed point keys; one candidate per creation event; O(log N) per home; no cross-home write inside creation | Focused native outcomes in [`test/content/edition-index.test.ts`](../../test/content/edition-index.test.ts); no growth claim |
| Creator edition inventory | One creator-home primary-key range; at most two owning metadata reads per examined candidate, each releasing all checkouts | At most min(limit,20) examined keys, no refill; O(log N + L × H log N) plus native Access bounds, L ≤ 20 and H ≤ 33 posts per metadata read; no body DTO, count or history scan | Focused native denial, continuation, race and unavailability outcomes in `test/content/edition-index.test.ts`; no growth run requested |
| Edition sale/mechanical eligibility/byte read | Independent native publisher restorations per action and resource, exact receipt/operation/source, current subject and parent guards, final native checks; authenticated delivery separately checks the buyer edition grant and ancestry | At most 40 restorations for two sale actions, subject, board, Realm, thread and at most 33 posts; shared 1,000 ms deadline; one exact revision at most 2 MiB; no history/entitlement enumeration or copied bytes | None: focused native outcomes in `test/content/edition.test.ts` and [`test/content/edition-mechanical.test.ts`](../../test/content/edition-mechanical.test.ts); measure the full producer and buyer paths separately |
