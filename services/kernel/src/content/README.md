# Content

## Benchmarks

[Aggregate reports](../../../../docs/benchmarks.md#reports) have a pure [intake](benchmark-reports/ingestion.ts)
and [disclosure](benchmark-reports/disclosure.ts) module. Their [writes](benchmark-reports/commands.ts)
and [reads](benchmark-reports/reads.ts) use the report table independently of task storage.
The [routes](benchmarks/routes.ts) dispatch reports and task versions. They share
[command authorization](benchmark-shared/change.ts), [Subject checks](benchmark-shared/disclosure.ts)
and [continuation](benchmark-shared/cursor.ts). The [worker](benchmarks/worker.ts) owns task execution.

## Conversation publication

[Conversations](../../../../docs/conversations.md) owns the portable transcript, selection, consent,
disclosure and revision rules. Content stores the private draft, the current public excerpt and
Subject role edges. [Knowledge](../../../../docs/knowledge-workspaces.md) and
[Favorites](private-favorites.md) recheck the publication through Content at read time.

## Realm Subject discussion

A discussion has one publication place and up to 128 Subjects. The place is Global or a Realm. The Subject identifies
what the author is discussing; a Character, work, or Concept uses the same discussion and follow entry points.
A Realm category is a named Realm-scoped population of Subjects. Following the category follows eligible new
discussions across that population, while following a Subject follows that identity.

Openings use `POST /v1/threads` with the immutable `placeId`. Subject entry uses
`GET /v1/subjects/{id}/threads` with `place` and `kind`. Post-image reservations for an opening carry the same
place, optional primary Subject and command key. Reads, history and media access recheck the current Realm boundary.

The place owns one internal publication policy per kind. The mounted controls use
`/v1/publication-places/{placeId}` for thread pages, pin advice and changes, slow mode, opening watches, reports, appeals,
moderation history and publication signals. The account watch inventory links to the current place. New opening notices
link to the exact disclosed thread and opening post.

The mounted acceptance covers protected Realm and Subject discussion, native place controls, and exact attachment
reservations in [Realm Subject discussion](../../test/content/realm-subject-discussion.test.ts),
[publication controls](../../test/content/publication-place-controls.test.ts) and
[new-thread media](../../test/content/new-thread-media.test.ts).

## Subject community feed

`GET /v1/subjects/{id}/community` pages the current Subject's discussion openings, reviews, questions
and quotations together. Direct opening Subject references apply across publication places. A dedicated Realm
adds its readable discussion and review openings when the Subject editor has selected that Realm. Questions
always require a direct Subject reference, including when they were published in a selected Realm. The order
defaults to first publication time descending, then ID descending, then quotation before thread.
`sort=oldest` reverses all three keys. `sort=newest` selects the default. A reply or text
revision can change the card without moving its original position. An opening initially saved as a draft
takes its position only when first published.

An author publishes a question through the normal discussion policy with `question: true` and an exact primary
`subjectId`. The classification and primary Subject are immutable. The same thread owns replies, moderation,
media, reactions and any available accepted-answer capability. The optional list filters are `discussion`,
`review`, `question` and `quotation`. The dedicated question list consumes the exact question filter.

The query seeks a bounded window from each direct, Realm and Semantic quotation source. It merges one ordered
frontier and deduplicates direct and Realm discoveries by thread identity. Native disclosure consumes at most
four merged candidates per requested slot and returns at most 20 cards. An opaque continuation binds the Subject,
viewer, filter, order, limit, selected Realm sources and involved partition epochs. Each page rechecks current
opening, place and Subject authority. Index entries convey candidate identity only. Source discovery and card
hydration release their reads before opening the next owner phase.

## Hosted book profile of Studio

An author starts an original Book by saving a [private manuscript](manuscript.md). The opening and empty
outline are created together on the author's account route. A chapter save has its own revision history.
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
[hosted chapters](hosted-chapters.md#private-to-public-boundary); unselected revisions stay private. Later body or
structure edits do not change a released revision's bytes. Releasing an empty selection withdraws the current TOC;
explicit historical manifests still obey current catalogue and target Access.

The [chapter body-language contract](hosted-chapters.md#chapter-body-languages) adds explicit draft language
associations to existing exact authored targets, frozen atomically by publication. It preserves the default target,
ordinary source authority and old exact body links. Web supplies the language control; neither UI locale nor a
mutable draft chooses different bytes for an already pinned body.

Books, Posts and fixed editions share exact-selection, retained-version, current-use and reclamation invariants.
Content owns Book candidate storage and the immutable publication descriptor; Access and Commerce retain their
native eligibility and benefit decisions. Activation captures per-home authority generations before target checks,
pages at most 20 distinct targets, then locks only proved dependency homes for the final pointer CAS. It never
rebuilds the candidate, reads target bodies or expands retained-root cleanup. Current reader checks remain separate.

Use [the catalogue API](hosted-chapters.md#reading) to select the current release, read an older release
or open the draft with current edit authority. A reader needs current access to the opening and the exact
selected chapter. An unavailable chapter exposes only its occurrence, parent, order and kind. An available
chapter resolves to canonical Document bytes, SHA-256, original author and licence. Placements store references.

[Subject discovery](hosted-catalogue-subject.md) lists Books with a visible opening and a nonempty current
release. It uses the original opening's references for a manuscript and the Post and Thread associations for
a Post catalogue. Content rechecks the exact release and current disclosure when Library resumes reading.
A withdrawn listing never substitutes another edition or chapter for a saved address.

A source author can [allow or revoke reuse](hosted-chapters.md#private-to-public-boundary) of an exact
private Post revision in one Book. The Book's author cannot grant this by placing a reference. Public Posts
retain ordinary eligibility. A private manuscript chapter belongs to one Book and requires exact membership
in a released outline for public reading.

Children and directional chapter navigation inspect at most 20 raw occurrences per page. Continuations bind the
catalogue, selected revision, parent/direction, original frontier and actor; sparse results never refill or lose
progress. Moving an occurrence changes only its address in the new revision, preserving old exact links.

Decision: outline and both chapter directions resolve visible sibling positions through one read-only, revision-pinned
rank frontier per selected AVL level. Each temporal batch carries route, catalogue, generation, index, node IDs and
sequence; shared ancestors are read once, and exact single-placement reads retain their point path.

Decision: raw children, outline and both chapter-direction windows expand only immutable AVL subtrees intersecting
the requested rank interval, including one lookahead. Known child roots load together per frontier; selected-root
membership and inverse-parent/cycle checks remain required. The snapshot cache shares pending reads and dispatches
at most 512 distinct IDs per physical batch. Work counts include prefetched child roots; memory and probes grow
with the raw window and necessary index paths, while dependent rounds still grow with tree height.

The [hosted catalogue API contract](hosted-chapters.md) defines operation IDs, request fields, current draft
selection, canonical byte encoding, continuation binding, cost and integration boundaries. Native growth,
schema dump refresh and installed client publication remain owned by the existing integration workflows.

Decision: Content imports HTTP problem vocabulary, schemas, headers and Idempotency-Key decoding from their defining
leaves, command request digests from `command/request.ts`, and the authentication error constructor from the Access
contract. Request-facing authorization, actor resolution and prepared read checks use Content's existing
`ContentAccessPort`; native composition forwards the original arguments, opaque evidence, return values and errors.
Compatibility exports preserve constructor identity and the sole prepared-work registry remains in
`request/access-check.ts`. Architecture and workspace typing are acceptance for this behavior-preserving migration;
existing behavior assertions and the focused port composition test run after integration.

The HTTP host prepares the memoized success validators for Subject discussion lists, author threads and
author posts before accepting requests. A composed page can use all three. Each call validates the actual
response, including unknown fields. Other strict schemas compile on first validation and supplied custom
validators keep their own checks. Worker catalogue composition exposes shapes without compiling validators.

Hosted preparation and exact-disclosure schemas memoize shared IDs, targets and staging limits when requested.
Route parameters and rate metadata are built at mount, and candidate cleanup resolves its phase SQL
table on first use, preserving the published bounds and HTTP contracts. Activation response construction is a
memoized getter used by the unmounted activation route factory, so importing its route module defers the imported
progress and problem schema calls while retaining response and schema identity.

Feed's mounted list operation consumes the shared immutable declaration catalogue through the
Kernel transport adapter. Content retains the Feed query/result schemas and current disclosure
composition; this route adds no publisher or generated-tree writer.

Content owns boards, threads, posts, immutable documents, media state and publication, and content governance operations.

Decision: `nativeRealmEvidenceHost` keeps its stable host object and forwards `snapshot` at use, so Content imports do not read the native snapshot binding during module initialization.

The supported `document-public.ts` entry owns `PublicDocumentView`, `publicDocument` and the strict public schema shared
by the native Document route and Semantic's Character preview. `document-routes.ts` retains the route compatibility
exports; GET and DELETE behavior, document authority, disclosure and erasure remain in their existing owners.
`adapters/subject-document.ts` exposes the current native document read through the public adapter index for Semantic's
injected Subject reading port; it retains Content's disclosure, deadline, body and source-fence behavior.

## Automated moderation signals

[Publication frequency review](publication-frequency.md) defines the Board-scoped detector, native authority, and retention.

## Native moderation directory

The Staff directory combines native Board references with Access evidence that covers scheduled authority
transitions and the current credential lifetime. If any required source cannot certify its current frontier, the
directory reports unavailable and the exact queue routes continue to apply their own admission.

The mounted `moderation.directory` operation requires a signed-in account and declares public exposure. Its closed
input accepts `cursor` (opaque, at most 4096 characters), optional exact `realmId` and `limit` (1..20, default 20).
`moderation-directory-schemas.ts` owns the public schema. `routes.ts` mounts it and `register.ts` installs maintenance
in the existing Content worker. The Web Staff directory uses the installed client for
`GET /v1/me/moderation-directory`.

Ready pages contain only safe labels, native Board/catalogue scope identities, nullable safe Realm parents, supported
queues and closed open advice. Board queues are reports, appeals and resolved; independent Global catalogue authority
admits reports and resolved, never appeals or a parent. The scope identity supplies the existing exact Board or catalogue
queue destination. Counts, reporters, evidence and case payloads are absent. Queue cursors and exact report-ID inspection
remain independent. Unknown and concealed exact reads share 404 through their existing owning routes.

### Candidate coverage source contract

`moderation-directory-projection.ts` owns a native candidate-reference inventory, not permission. A migration installs
live Board registration under the source writer lock and captures the finite maximum `(route,board_id)` key. The existing
worker resumes a committed exclusive baseline cursor in pages of 64 native rows; complete is set only after exhausting
the cut. New registration, parent changes, rename, replacement and deletion update references and increment generation
in the same native Content transaction. The existing registered Board-created event performs an idempotent exact current
source projection. Duplicate delivery does not advance generation; process memory owns no baseline progress. A missing
installation returns unavailable; an incomplete installation returns preparing, with neither items nor continuation.
This installation covers the native Content storage source. The mounted composition binds that coverage to the
current partition topology and Realm visibility epoch.

`readModerationAccessCandidates` supplies the Access frontier. It uses bounded current actor/principal operands,
direct and role grant keysets, and denial frontiers for report, Board and Realm read actions. Direct Board grants
work independently of Realm membership. Current organization and Realm subject operands enter through Access. Global
moderators traverse the Content inventory after current Global admission; other grants supply a bounded candidate
keyset. Exact native Access still authorizes each queue and parent disclosure.

### Assembly and final disclosure

The mounted composition binds `createModerationDirectoryReaders` to the ordinary Kernel Access factory. The
frontier covers candidate and negative proofs. Each observation must share its epoch and provide the minimum
exclusive kernel-clock horizon, including scheduled grants, organization replacement, source topology and verified
bearer expiry. Callers without the native composition retain the unavailable implementation.

Raw native reference inspection is separately capped at 20 plus one fixed Global check; visible output is capped at the
requested limit. The initial page reserves one slot for catalogue. A sparse page retains its next frontier; there is no
denial refill. Cursors bind actor, client, credential/session digest, authentication epoch, requested principal, scope
ceiling, filters, limit, coverage generation, authority epoch and the original exclusive horizon. They never renew the
original horizon. The opaque source carries no grants or raw frontier. Current exact Access and native Board/Realm
parent disclosure precede and follow foreign work; final assembly compares original witnesses and reobserves coverage
and authority. Revoked, concealed, renamed, deleted or replaced sources withhold labels and controls. Requests never
repair any source, grant or membership history.

### Late Board revocation for point and page reads

Thread and post heads retain their original source fingerprint across reaction enrichment.
The final check validates that exact source, including its current Board and Realm authority; a different head cannot
validate bytes selected earlier. Thread post pages retain each selected post and the containing opening in the same
way. A changed reply is omitted without refilling or moving the bounded selection frontier. Counts and their oldest
source watermark describe only the final disclosed entries. A concealed containing Board or opening returns `404`.
Subject discussions and author activity retain their native final disclosure and context assembly.

Decision: retain original source authority through enrichment, preserve sparse continuation frontiers, and use
connection-free timing barriers for late-revocation acceptance. `disclosureBarrier` pauses after initial Board/Access
checks; `pageDisclosureBarrier` pauses after page enrichment. Both change timing only and are absent in production.
Decision: Content page snapshots and reaction enrichment use deadline-bound checkouts; uncertain native reads discard their connection, and a checkout arriving after expiry dispatches no SQL.
Author and Subject page handlers accept the limit as a decimal-digit query string (1 through 20) and convert it for internal paging, so a mismatched continuation stays `400` instead of a missing route. A bound Subject discussion cursor is checked against place, kind and viewer before disclosure.
Selected reading references validate each Board’s own routed identity. Current thread-to-Board membership supplies
placement authority; the Board and thread need not share a native home. Subject discussion cards keep the Subject
key and confirm it on the disclosed thread; they do not treat the Board id as a Subject place.
Subject discussion selection and final confirmation each prepare fresh Subject access before opening the
Subject snapshot. That snapshot reads the current reference, partition state, redirect and visible label for
the same identity. This keeps a slow page from depending on expired selection evidence. A changed label,
head or position still prevents the original context from being returned.
Native tests create identities, Boards, threads, replies and revisions through HTTP and run production effects/relays.
They cover anonymous takedown and protected read-grant revocation for heads, exact revisions, Subject discussions,
author activity, all three Board orders and thread posts, including first/continuing pages and eligible controls.
Decision: those two native files plus the frozen composed page cases are the fewest tests for the named families;
no extra stories. A suspended bearer fails authentication (401/403) before a taken-down thread is named; concealment
404 is for authenticable readers. Ranking HTTP personas sign JWT iat/exp on wall time because Access validates
credentials on wall time while the kernel clock drives ranking formulas. Each mounted HTTP request starts its
envelope from wall time so a held late-revocation or leaked ALS deadline cannot shrink the next command; inner
`deadlineFor` may only inherit that envelope. Author-item growth captures keep a one-item
page and fold large other-author neighbourhoods so Access permission-check plan notices stay inside the 32MiB
telemetry cap; public-view index proofs ANALYZE that neighbourhood first so a tiny fixture cannot seq-scan the
account primary key. Kernel composition always forwards the Community `deadlineNow` ambient onto Content HTTP.
Subject discussion listing HTTP tests use the shared 30s test request budget so Access evaluation under
parallel check instrumentation cannot turn an empty 200 page into 503; production stays 2s. Author-item
cases bootstrap the bundled
definitions release so review subject observation is a current source. The Goal walk on an admitted seeded stack reuses that driver, seed-journal cleanup and Performance
`waitUntilWalkReady` recovery; it restores the pinned dump cache before the run slice, waits for identity-epoch
topology remaining to reach zero before persona and seed, forwards issuer seed POSTs
through `walkIssuerForward`, and does not add stories.

### Cost: native directory assembly

Touches: shared HTTP authentication/admission; initial and final installation point reads; one bounded candidate index
range; three authority-currentness callbacks; initial and final native scope observations. Each Board observation uses
two existing `readRealmBoard` calls and one exact moderation Access preparation/evaluation in a released resource snapshot.
Charge all nested native Access/Accounts/Realm work, preparations, evaluations, partition reads, controls, pool checkouts,
community presentation/rules/media/member-count work and retained bodies inside those existing readers, both disclosure
observations, cursor encryption, copies and response serialization. Directory assembly reads scope references only.

Bound: at most 20 raw Board references and one Global scope, 20 visible scopes, three supported queues each, 128-character
IDs, two labels of at most 1024 characters, a 256-character opaque source and a 4096-character cursor. Reference queries
seek `(route,board_id)` or `(realm_id,route,board_id)` before LIMIT, retaining IDs only. The Access callback uses the
fixed admitted operand limit and bounded per-operand keysets. Existing disclosure readers retain their operation-local
Cost. Sparse pages advance by the examined references.

Growth check: controller-owned native measurements at independently grown 256/1024/4096 Boards, grants, actor candidates,
memberships and repair backlog remain required, including authentication and every nested original reader and callback.
The focused journey includes mounted native cursor retirement after Realm concealment or exact grant revocation.
The separate Staff Board discovery host test covers the Web receiver.

### Cost: native reference maintenance

Touches: one installation row lock/read, one original source primary-key range of at most 64 references, up to 64 indexed
receiving writes, one cursor/generation write and transaction controls. Live registration performs one installation lock,
one reference upsert/delete and one generation write. Registered event delivery uses one exact current Board probe and
one idempotent reference insert. No grant, membership or report body is copied, and no new runner is registered.

Bound: 64 source and receiving rows per durable step, 16 steps per scheduled turn, constant installation state and a
stable minute schedule. Restart resumes the committed cursor; full final pages may require an extra empty step. The
single installation writer serializes bootstrap and live registration; contention and actual runner operations must be
charged independently of read operations.

Growth check: restart and duplicate-delivery tests cover functional replay only. Actual runner measurements against
independently grown source and backlog populations at 256/1024/4096 remain deferred to the controller; no measured
physical-work ceiling is claimed.

Behavior references read: `legacy-final:apps/web/features/manage/safety-case-panel.tsx`,
`legacy-final:apps/web/features/manage/settings-navigation.tsx`, `legacy-final:apps/web/features/manage/safety-queue.tsx`,
`legacy-final:apps/web/features/realm-appeal/realm-moderation-recorded-page.tsx`, its route composer,
`legacy-final:apps/web/features/manage/queue-view.tsx` and `legacy-final:apps/web/features/realm-appeal/panel.tsx`.
The read-only reference index was consulted. No legacy code was ported; Web navigation and receiver ownership remain
separate. The receiver retains affected-author, queue/scope with local Cost, exact case/appeal, remaining binding and own
reporter history requirements, independent IDs and opaque return operands.

## Public author contribution context

Author posts and threads use creation time, independent of edits, publication and subsequent replies.
The default `order=newest` reads creation time descending and item UUID ascending. `order=oldest` reverses
both seeks and both comparison directions, including equal timestamps. The frontier stays at the last
scanned candidate. Both the encrypted continuation and anonymous selection bind the order. An oldest-first
selection carries `order=oldest` into the private advice request even on the first page.

The author posts and threads reads accept an optional exact `realmId`. Both the opening read and final disclosure
require admission to that Realm. Each candidate uses its native thread’s current board and parent Realm. The
continuation binds the Realm alongside the author, reader and contribution kind. A bounded page can contain no
matches and still carry a continuation. Omitting the Realm retains the original public profile traversal.

For an author's own review of a work, use `author_threads.list` with `kind=review` and `reviewSubjectId`.
Only the signed-in author can use this private selection. An optional `reviewPlaceId` selects the exact
Global or Realm slot and accepts no cursor. Without it, the live reviews of that work use a bounded
creation-time and thread-ID descending seek across places, with the work bound into the continuation.
The ordinary profile `order` and `realmId` selectors do not apply. The author-home index supplies candidates.
The same current thread, opening, context and final disclosure checks apply before returning any review.
A missing row grants no right to publish. The live-slot uniqueness check on create remains decisive.

Decision: author source snapshots use one deadline-bound connection lifetime; expired or uncertain reads discard the
client, while rollback stays bounded by the original deadline and preserves the primary error.

Decision: anonymous native author pages issue a signed exact-cohort selection bound to the author, view,
original cursor and native source observation; the private overlay consumes that selection without rereading
the author frontier. This requires an additive `actionSelection` in `author-item-reads.ts` and its public schemas.

Decision: source partition identity and epoch are checked across one private assembly; positions may advance
between its reads but cannot move backwards.

Anonymous `GET /v1/accounts/{accountId}/posts` and `/threads` issue the optional public `actionSelection`
only for a nonempty admitted page. Its `references` are the exact native thread/post, board, opening revision
and authored revision; `proof` binds their order, author, public view, original cursor, author partition epoch
and a digest of the native source observations. It expires with the existing fifteen-minute cursor protocol.
It contains no own slots or action advice. Empty/private selections do not issue a proof. This adds no author
enumeration and does not move or refill the existing frontier.

`POST /v1/accounts/{accountId}/contribution-actions` (`author_contributions.actions`) accepts the closed
`{view: 'posts'|'reviews'|'discussion', cursor: string|null, references, proof}` request. Both input and response
are defined in `author-contribution-actions-schema.ts`. This is a private, no-store selected read, including
for anonymous callers; it writes no command or receipt. Duplicate/oversized or altered selections fail before
native enrichment. Another author is concealed. Native anonymous source disclosure and Accounts publicViews
are required even for the author or an editor. The producer verifies the signed observation, runs the unchanged
`createContentReadingCardBatch` selected/finish protocol under the current actor, then repeats full anonymous
row/ancestry/place disclosure and Accounts publication checks. Withdrawal or changed exact sources fails the
cohort without a replacement frontier. Shared own-reaction, aggregate freshness, action and thread-watch slots
retain their native current/unavailable/anonymous/sign-in/denied meanings. Readback does not acknowledge a command.

Content's one official serial publisher publishes complete admitted inputs independently of future consumers.
Publication requires compiler/construction, official generation, installed callable and composition-root evidence.
Compatibility reflection, handwritten DTOs/casts/mirrors and source fixtures do not qualify.
`AuthorContributionActionsWire` stays unavailable until publication and imports no private producer types.

### Cost: selected author private overlay

- Touches: proof verification; two single-account Accounts publicViews/partition transactions; two complete
  native anonymous source rounds; one complete retained reading-card selection and finish under the actor.
  Distinct thread observations share their round's native read. Each selected reply additionally performs the
  existing native exact post/ancestor disclosure and one native read per distinct immediate parent in each
  round. Parent digests, source partition identity/epoch and nondecreasing positions are compared across assembly.
  Auth, both authority rounds, nested batches, Board/Realm/Subject/Access preparation and evaluation, owner lookups,
  transaction controls, registered phases/default runners, every participating pool and end-of-finish Auth
  reauthentication remain charged.
- Bound: `S<=20`, distinct threads/boards `<=S`. Token and cursor are each at most 4 KiB; the closed request
  bounds selected keys before enrichment; distinct immediate parents `<=S`; each private source round observes at
  most two selected partition tuples per row. No history, membership, reaction or watch enumeration is added.
  The original source bodies retain native 2 MiB-per-body and ancestry limits; hashing serializes each admitted
  body and retains only a 64-character digest after its round. Charge raw bodies, comparison copies, materialized
  results, retained state and serialized UTF-8 bytes separately from the shared batch's finite retention/envelope
  bounds. Same-input retries repeat dispatched work and retain the original admitted frontier.
- Growth check: native and physical acceptance independently grows authored rows, history, membership, reactions,
  watches and both authorities to 256/1024/4096 while preserving fixed keys, homes, page limits, raw input, output
  and byte budgets. Capture shared catalog classification, async-context background attribution and invisible-MVCC
  exclusion; Auth, both authority rounds, nested batches, all pools/homes/registered phases/runners, SQL/control/
  preparation/evaluation, examined prefixes/rows/blocks, raw/copy/materialized/retained/serialized bytes, cold reads,
  same-input retries and discarded work. The controller owns these measurements; no physical pass is claimed here.

The native action journey uses independently created review subjects so each fixture respects the existing
author/subject live-review slot. AuthHost and fixture cleanup share one physical Auth pool close, including
construction failure; setup errors are reported before any journey outcome is counted. The prepared journey
covers Posts/Discussion/Reviews, anonymous and signed advice, unavailable aggregates, original-key thread/post
reaction recovery, registered reaction freshness, watch/unwatch readback, exact report/reply receipt recovery,
finish-time account blocking and credential replacement/revocation, exact-source and immediate-parent replacement,
source partition identity/epoch/position witnesses, sparse pages, same-input retries, concealed ancestry and
publication withdrawal. The controller owns native journey execution and independent 256/1024/4096 physical-growth
acceptance; no acceptance result is claimed here.
Selection issuance and private admission use the same configured native clock for the existing cursor lifetime.

Decision: immediate parent observations fence one private assembly; they do not extend the public selection or its frontier.

`author_posts.list` adds `parentContext` and `conversationActivity`; `author_threads.list` adds
`conversationActivity`. These additive public fields use the existing Web contribution renderers. They never
contain viewer reactions, watches or action advice. The current anonymous parent producer is
`prepareAuthorItemContext`; it is a local native composition seam, not an installed client declaration.
The author index still selects at most `4 * limit` candidates and returns at most twenty rows. Context
reads do not refill a sparse page or change its encrypted continuation frontier.

Decision: parent context uses anonymous native disclosure and omits optional author labels; concealed,
erased or changed parents return the closed withheld state without an inferred identity.

A reply with no native parent returns `{kind: 'opening'}`. An admitted immediate parent contains its exact
post/revision IDs, creation time, language, spoiler flag and at most 160 characters/640 UTF-8 bytes of visible
text. Ruby annotations, opaque payloads, media attributes and mention identities do not enter that excerpt.
No recursive presentation or Media fetch occurs. Native `readPost` still owns ancestor and place disclosure.
A changed or unavailable parent never receives a current-head replacement excerpt.

Activity selects the distinct selected thread homes before parent enrichment and confirms the native public
cohort afterward. Missing or incomplete activity is withheld; a stale witness fails the unchanged page.
Its count retains exact/lower-bound meaning, and its timestamp is the native contribution clock.
After context assembly the list reobserves each original authored row and thread, then repeats the native
Accounts publicViews read and current editor authority. A changed selected source or revoked publication
fails the page with `dependency_unavailable`, without refilling or returning a new cursor. Initially private,
unknown or erased account pages retain their empty result. Self and authorized account editors retain their
existing private-list access, without extending that authority to parent context.

Historical review target/citation enrichment is still unavailable in this seam. The shared feed context
reader uses a currently visible question; it must not be used as a historical-label fallback here. Adding
historical question states and selected Semantic facts requires the remaining review producer and receiving
contract work. Existing shared reading-card, feed and exact-reader contracts do not change.

### Cost: selected public author context

- Touches: the existing author-index frontier and initial native source disclosure; activity select/confirm
  on at most twenty selected thread homes; two native observations per distinct immediate parent; final
  native thread and authored-post observations; and two publicViews account probes. Native reads include
  Auth, ancestry, Board/Realm/Access preparation and evaluation, transaction controls and participating pools.
  They retain their existing finite document and ancestry limits, including raw retained bodies and copies.
- Bound: `L<=20`, `C<=4L`, selected homes `H<=L`, distinct parents `P<=L`; no parent history or language
  enumeration. Context traverses at most 4,096 nodes at depth at most 64 per admitted parent and withholds
  larger trees. Parent excerpts retain at most 640 bytes; serialized context, including exact keys, is capped
  at 32 KiB. This output guard does not establish an upstream physical-work bound. Full native source and
  parent bodies, retained observations, JSON comparison copies and response serialization retain the native
  2 MiB-per-body limit and must be charged separately from excerpt bytes. Activity retains its owner batch
  and indexed witness bounds. No images, optional account labels or private action producers are loaded.
- Growth check: focused parent/publication tests cover native creation, exact revision identity, bounded
  spoiler/language context, erasure and asynchronous publication revocation. Independent 256/1024/4096
  growth measurements across authored items, history, Semantic facts, labels, media and Access remain
  controller acceptance, including both complete observations, every pool/runner and examined rows/blocks.

## Author translations of ordinary Posts

The author can publish a translation of a published opening or reply through
`POST /v1/posts/{id}/revisions`. Use the observed head in `If-Match`, the ordinary idempotency key,
a Text document in `body` and `translation` containing canonical `sourceLanguage` and `language` tags.
An opening can include a translated `translation.title`. The original document language, when declared,
must agree with the source. Original edits, including licence and media changes, are separate commands.

The revision command checks current author, container and Post access, requires a readable unrestricted
head and takes the original from that head. The Post, licence, media, reply tree and reactions stay together.
The original supplies the canonical body, digest and search text. The Text translation has its own links
and marks. It cannot introduce images. Each publication stores its translated document and title just once
on the new revision. Both erasure paths clear them with the original.

An available Post's optional `translations` index holds the source language, original revision ID and
one publishing revision and original revision per language, up to 32. Publishing another language preserves
those anchors. Any ordinary revision advances the original, including a metadata edit. A different declared
root language starts a new set. Republishing after review can use unchanged text.

A language entry can outlive permission to read that revision. Only the ordinary exact
`GET /v1/posts/{id}/revisions/{revisionId}` discloses the optional `translation` of that publication,
under its own current access checks. An older translation keeps its original licence. A source edit
never copies an older translation's title or text into the new head. Hosted chapter selections stay
independent. See [Web reading and citation](../../../../apps/web/src/threads/README.md#post-languages).

## Native post history selection

Decision: ordinary Post read access belongs to the Post and its current container/account admission, so every
immutable revision inherits it and anonymous reads of a public Post include history. A keyed exact-revision policy may
remove only the public eligibility floor or hard-deny all metadata and bytes; hard denial survives author, writer,
buyer and Book grants. Private drafts keep their existing author policy. Direct, history, Book and fixed-edition reads
recheck the selected revision, exact URLs never substitute a different revision, and moderation reversal changes only
the exact policy state while retaining decision evidence, stored bytes, Book pins and accepted orders.

`listPostRevisions(dependencies, threadId, postId, context, cursor?, limit?)` retains its existing
`entries`, `nextCursor` and `anchor` interface and adds the exact disclosed `posts`, source `anchors`,
current `currentHead` and retained `revalidate()` check. The mounted
`GET /v1/posts/{id}/revisions` consumes those exact posts directly and adds a closed native `page`
envelope. The top-level response remains `{ revisions, next, page }`, default 20, with limits 1–100;
the existing `revisions` and `next` fields and separate exact revision route, including
`editionIdentity=true`, keep their meanings.

Decision: keep the `revisions`/`next` contract and put current history context in a closed `page`; historical scores use only each exact revision's stored vote citation and a currently readable question and Subject.

The existing signed cursor still binds the post, thread, viewer, epoch and ascending
`(recorded_at, revision_id)` frontier. `history-page.ts` orchestrates one selection through
`pageRevisionCandidates`; it is not a store or a second disclosure authority. Selection examines
at most `limit + 1` native revision keys. Each key uses the original native post, ancestry, board,
Realm and Access disclosure, and retains that disclosure's original observations for final
revalidation. Each revalidation prepares fresh Access evidence for the retained Post, ancestry
and Board and clears cached Realm evidence. A later head or container must not become a new
baseline. Initial, selected and final partition epochs must agree.
Mounted full History stops before admitting more canonical revision bytes than one maximum-size
native document (2 MiB). The raw row limit remains an upper bound. Denied and erased keys consume
raw slots without charging a body. A readable body that would cross the byte bound starts the next
page. The signed cursor remains the last consumed raw key, and both final passes recheck the original
authority of the readable revision that caused the cut. A page filled exactly to the bound stops before
another candidate read. Direct callers of `listPostRevisions` retain the row-only default.
Exact keys must belong to the selected post and thread. Bodies are never obtained from a head in
place of a selected revision. A current erased post returns empty history under its native authority.
Empty and sparse selections still revalidate the source; denied or changed sources withhold all
rows and session headers. Every successful native anchor contributes to the existing session header.

`history-page-context.ts` adds the current viewer, conversation, board/place, current head,
navigation and current action advice alongside the selected history. Immutable `authorId` and
`subjectIds` remain on each revision; current account names and handles are separate bounded
summaries, and unresolved identities stay concealed. Conversation author plus historical and
current-head authors total at most `p+2`; document mentions add at most 100 deduplicated account
keys. Account discovery accepts 100 IDs per call, so the at most 202 combined keys use at most
three owner batches. Subject summaries retain the page-wide four-key limit. Current Media
presentations are requested in chunks of at most 32 IDs, with at most 32 references per revision
and 3,200 distinct IDs at `p=100`. Review pages read at most 100 distinct recorded question IDs;
each score retains its exact citation (question ID, units, vote revision, including zero) and the
currently readable question meaning and scale. The author's latest vote is not attached. A missing
citation or concealed question/Subject is explicitly unavailable. Current action advice references
the conversation and actual current head only; selected historical revisions receive no command
or reaction advice. The exact revision route, `editionIdentity=true`, and Web's historical reader
lifetime remain compatible.

The page rechecks the retained Content source, exact selected revisions, conversation and board
after owner enrichment. Account, Subject, question and Media reads use their existing owner
authorities and are rechecked before serialization; independent homes do not form a global atomic
snapshot. Required native source or authorization changes withhold the page and session header.
Optional dependency failures use concealed/unavailable states and expose same-input-cursor retry;
they do not become positive cache entries or confirmed absence. Successful reads are private and
no-store and do not change heads, replies, reactions or review votes.

### Metadata-only revision headers

Decision: Studio and column history use additive `GET /v1/posts/{id}/revision-headers`
(`post.history_metadata`); exact bodies remain a separate fetch. The closed response is
`{ revisions: PostRevisionHeader[], next: string | null }`, default 20, limit 1–100.
Each header contains `postId`, `threadId`, `revisionId`, `sha256`, `recordedAt`, immutable
`authorId`, exact stored `licence` and `subjectIds`, conversation `kind` and
`documentKind` (`opening` or `reply`). `recordedAt` is the selected revision's native
recorded timestamp with PostgreSQL microseconds preserved. These are available revision
headers, never body DTOs: no `body` member, null/placeholder document, account name,
handle, current title, current-head substitution or owner enrichment. Kind and document
kind describe the containing conversation and Post; they do not imply a historical title.

`post-history-metadata.ts` binds the existing `pageRevisionCandidates` keyset to
`readPostMetadata`, including original source observations, native Post ancestry,
Board/Realm/Access authority and retained final checks. No canonical document is selected,
parsed or loaded, including for the initial current-head check. Authorship grants no read
permission. An erased/unreadable current source returns not found with no session header;
an erased/hidden historical key emits no header. Every examined key consumes its raw
slot, so an empty page can carry `next`. The frontier is the last examined key, never
the last visible header or the lookahead key. There is one range request, no refill.

Continuation uses the existing signed cursor with its own `content.revision-headers`
operation and binds Post, thread, viewer, partition epoch and ascending
`(recorded_at, revision_id)` boundary. Full-history and header cursors are not
interchangeable. A changed viewer, Post, thread, epoch, invalid signature or expired
cursor is invalid input. The same cursor can retry the same raw boundary. All exact
admitted revisions and the original source are revalidated before returning headers,
continuation or session anchors, including empty/sparse pages. A changed native source,
container or authority withholds the entire result. Success is private and no-store.
Neither the full history response nor the exact-body route changes.

Cost: one containing-thread locator, one source metadata observation, one raw keyset
snapshot examining at most `p+1` keys (`p<=100`), at most `p` exact metadata observations,
one retained final read per admitted revision and one retained final source read. Each
native observation/final read retains the existing depth bound (Post plus at most 32
reply ancestors), independently anchored Board/Realm and prepared Access bounds and
releases all checkouts. There is no cross-home atomic snapshot. Memory and output are
O(p) header metadata; each header has at most 128 Subject IDs and a 128-character licence,
with no document bytes or foreign display records. Retry repeats bounded read work and
writes no receipts, revisions or head state. No history census or body scan occurs.

Later acceptance is `test/content/post-history-metadata.test.ts`: the author pages
21 revisions as 20/1 with exact IDs, digests and timestamps, bounded raw selection and
zero body-bearing revision probes; an independent exact-body fetch returns the selected
old manuscript after the head changes. Anonymous/other-account readers see only native
admitted metadata; protected containers still deny the author without Access and no
viewer receives private names. Erased historical keys produce empty-but-continuable
pages and advance the raw frontier without refill; cursors reject another projection,
viewer, Post and epoch. Head, container, authority or partition changes during selection
withhold all headers and session state, including an empty page. Existing full-history
and exact-body assertions remain unchanged. Native acceptance and growth execution are
deferred to the dev verifier; source verification selects changed-file format/lint and
Kernel workspace typing only.

### Cost: composed native history page

- Touches: the existing route/post locator and raw revision keyset; root plus exact native
  disclosure with retained Content, Board, Realm, Access and session/partition observations; and
  two current conversation/board reads around hydration. Each full native observation retains its
  existing Content/Access terms (`3d+33` Content statements and `2d+5` prepared Access evaluations
  for `d<=33` ancestry posts). Each retained evaluation prepares current Access evidence within
  the original request deadline. The raw selection adds four statements including controls. Enrichment
  adds up to `A=ceil(I/100)<=3` Account discovery batches for `I<=202` identities, with each
  Account owner call retaining its two account snapshots, exact handle-claim checks and deduplicated
  avatar/agent lookups; at most four keys use one Semantic Subject summary observation; `M<=3200`
  media IDs use `ceil(M/32)<=100` Media owner calls; and `q<=p` distinct review questions use the
  Rating question reader and its current authority check. Current action advice covers at most two
  refs. These nested Account, Semantic, Media, Rating and action terms use their own pools, homes,
  controls and Access preparation; no foreign dependency is prepared while a Content checkout is
  retained. Reads write no receipts, reactions, revisions or retry state.
- Bound: `p<=100`, at most `p+1` raw revision keys including lookahead, no refill, and at most 32
  ancestors per exact Content disclosure. The source, selected keys and any authorized byte-cut key
  are rechecked after enrichment, including empty pages. Admitted revisions total at most 2 MiB of
  canonical UTF-8 bytes. Document JSON escaping is bounded at six output bytes per source byte, for
  at most 12 MiB of body JSON before bounded metadata. The native disclosure may temporarily read and
  parse one additional 2 MiB body to discover the cut, then re-read that exact revision in each final
  authority pass. The page retains only the cut's authority witness. The byte bound describes payload
  and does not price parsed document heap, independently read current bodies or serialization copies.
  Revision metadata adds at most
  8 KiB per row; displayed identities are at most `p+2` authors and 100 mentions, Subjects at most
  four summaries/128 KiB, review context at most `p` entries/8 KiB each, and Media at most 3,200
  reference states with available descriptors capped at 16 MiB. The response guard caps the complete
  serialized JSON at the sum of these body and reference bounds plus a 1 MiB envelope. Each native revision retains at most 128 Subject
  and 32 Media references; each identity batch admits 100 IDs and every pool/home operation keeps
  its owner limit. Denied or changed required sources withhold accumulated bodies; optional
  dependency failure returns unavailable fields and the same cursor. Snapshots release normally or
  roll back and evict on failed rollback.
- Growth check: `test/content/history-page.test.ts` covers the mounted 20/21 journey, exact IDs,
  current head versus selected rows, viewer context, no-store/session headers, exact and
  `editionIdentity=true` callers, unchanged command state, source-change withholding and same-cursor
  retry. `test/content/history-body-budget.test.ts` checks a hidden large revision's raw slot, the cut
  before a maximum-size visible body, that body's progress on the next page, no body reads past the cut,
  and exact continuation after a source change. The controller
  acceptance must independently capture native 256/1024/4096 growth at fixed
  admitted keys/homes/payload for unrelated posts, selected-post history, authority, identity and
  Media, across all pools and runner phases, including cold/retry/empty/denied/revoked/withheld
  paths and exact readback. It must also record physical examined rows, UTF-8/serialized bytes and
  statement/transaction controls, and prove strict route/post/revision plus identity-byIds plans
  including residual joins and selected-history depth. Those measurements and strict plans are
  controller acceptance evidence, not inferred from the focused mounted test.

## Own reporter history

`createReporterHistory(ReportDependencies).read({ actor, deadline }, { cursor?, reportId? })` supplies
`GET /v1/reports/me`. It exports `ReporterHistoryPage`, `ReporterHistoryEntry`, `ReporterHistoryQuery`,
`ReporterHistoryAction` and `ReporterTargetSummary`. The route is authenticated, private/no-store, and has
no account selector. `reportId` is one optional exact own selection; a concealed, missing or other reporter's
selection adds nothing. The response has the reporter's submitted target/revision, reason/evidence, native
outcome and resolution time, current target summary and GET actions. It has no moderator evidence, decider,
other reporter identity, transaction metadata or moderation action. Open and follow both use the existing
exact case GET; follow is advice to revisit its current outcome, never a subscription.

Decision: My reports uses a fixed raw page of 20 and one optional exact own selection alongside it; selection never moves the raw frontier. Installation certifies a sealed migration cut; later creations use the registered native locator effect.
Decision: Realm target labels use the current native title and link to the Realm GET route.

The existing reporter-home inventory retains its primary key for account erasure. Its received-time index
adds chronological traversal with report ID as the raw tie-breaker; report IDs themselves are derived and
do not encode submission time. A page examines at most 21 locator keys, hydrates the first 20 and at most
one extra exact selection, and never refills suppressed cases. Selection is deduplicated in the response.
The cursor binds account, client, delegated principal, authentication epoch, exact scopes, selection, fixed
page size and reporter-home epoch. An outcome change during fill fails the whole page; a retry uses its
original cursor. Operational failures return no advanced frontier. `retry.cursor` also preserves that input
on a successful preparing response. Native account admission precedes retained-case fills and repeats after
hydration. The page retains its first bounded target observations, then checks the same target labels,
destinations, Community source revisions and Semantic disclosure after the final case fill. A changed target
retries the same request; hidden or removed targets return only `{ "state": "unavailable" }` and no target
action. Original submitted target identity remains retained under the existing reporter policy, independently
of present target readership.

`report-locator-installation.ts` supplies `installReportLocatorPage(pool, partition)` and
`createReportLocatorInstallationEffect(pool)`. A migration locks native command positions before report
insertion, seals per-source epoch/position/count cuts and a finite identity-only journal, and seeds the
corresponding zero-source certificates from those counted cuts. On a new installation the supervisor checks
at most 128 homes per durable step. A home needs no installation page only when its active epoch covers the
notified zero cut, the exact control receipt agrees, and its journal is empty. Missing, stale, positive and
unavailable sources still enter the ordinary per-home path. Recovery of an older workflow preserves its
recorded page sequence. The worker delivers at most 100 current sources before acknowledging deletions
and their applied count atomically in the source partition.
No reporter identity is copied into the journal. Crash replay repeats idempotent delivery; live creation
after the cut uses its committed original event. Concurrent resolution changes no submitted identity or
time. Erasure is rechecked at the source and through the existing recipient-home fence/late-item protocol.
Only an applied count equal to the sealed expected count can certify a cut, never an empty runtime page.
The receiving effect verifies that committed cut, releases its source checkout and acknowledges it once in
control partition zero. A single keyed control record supplies request readiness. The default Content
supervisor registers and starts the durable finite installation workflow; history reads do no installation
work and do not scan old reports. `preparing` describes incomplete baseline coverage, while ordinary live
locator delivery remains asynchronous.

These are wire examples for the Web owner; each successful response has `Cache-Control: private, no-store`.
For a populated page (`GET /v1/reports/me`, 200):

```json
{
  "state": "ready",
  "entries": [
    {
      "id": "11111111-1111-8111-8111-123411111111",
      "target": {
        "kind": "thread",
        "id": "22222222-2222-7222-8222-234522222222"
      },
      "revisionId": null,
      "reason": "spam",
      "evidence": "My submission",
      "createdAt": "2026-11-03T10:00:00.000000Z",
      "outcome": "dismissed",
      "resolvedAt": "2026-11-03T11:00:00.000000Z",
      "targetSummary": {
        "state": "available",
        "label": "Discussion title",
        "href": "/v1/threads/22222222-2222-7222-8222-234522222222"
      },
      "viewer": { "ownsReport": true },
      "actions": {
        "open": {
          "method": "GET",
          "href": "/v1/reports/11111111-1111-8111-8111-123411111111"
        },
        "follow": {
          "method": "GET",
          "href": "/v1/reports/11111111-1111-8111-8111-123411111111"
        },
        "target": {
          "method": "GET",
          "href": "/v1/threads/22222222-2222-7222-8222-234522222222"
        }
      }
    }
  ],
  "selectedReportId": null,
  "nextCursor": null,
  "retry": { "cursor": null },
  "viewer": { "kind": "reporter" }
}
```

An empty page (200) is exactly:

```json
{
  "state": "ready",
  "entries": [],
  "selectedReportId": null,
  "nextCursor": null,
  "retry": { "cursor": null },
  "viewer": { "kind": "reporter" }
}
```

For a withheld target, the same retained entry replaces `targetSummary` with exactly
`{"state":"unavailable"}` and `actions.target` with `null`; it carries no stale label, snippet or link.
A signed-out or revoked-account request returns the existing authentication/availability problem (401 or 404)
without another reporter's receipt. A signed-out request returns 401 with the existing problem
`code: "authentication_required"`.
A changed-outcome page returns 503 with existing problem `code: "dependency_unavailable"` and
`Retry-After: 1`; the client repeats the same request, preserving its cursor and selection.
An incomplete cut returns the same page envelope with `state: "preparing"`, no raw entries or advanced
cursor, and an optional permitted exact selection. It must not be presented as a complete empty inventory.

The Web Reports route consumes this endpoint through the installed generated client, retains one replacement page,
confirms an exact selected report and returns through its fixed localized status link. The native page remains
bearer-authenticated, account-owned and private/no-store; no viewer operation grant is required. Realm summaries use
current Realm reads and link to `/v1/realms/{id}`. Post labels use the compact native header disclosure, including every readable reply ancestor,
without loading post bodies solely for a label. Mounted native execution, installation/race/three-scale evidence and
phone/desktop consumer review remain controller acceptance.

The installed Community target variants use the same closed entry shape as the populated example above:

```json
{
  "target": { "kind": "realm", "id": "11111111-1111-8111-8111-111111111111" },
  "targetSummary": {
    "state": "available",
    "label": "Public community",
    "href": "/v1/realms/11111111-1111-8111-8111-111111111111"
  },
  "actions": {
    "target": {
      "method": "GET",
      "href": "/v1/realms/11111111-1111-8111-8111-111111111111"
    }
  }
}
```

```json
{
  "target": { "kind": "realm", "id": "22222222-2222-8222-8222-222222222222" },
  "targetSummary": {
    "state": "available",
    "label": "Public Realm",
    "href": "/v1/realms/22222222-2222-8222-8222-222222222222"
  },
  "actions": {
    "target": {
      "method": "GET",
      "href": "/v1/realms/22222222-2222-8222-8222-222222222222"
    }
  }
}
```

### Cost: own reporter page

- Touches: initial/final native account authority; one control-home coverage point; one reporter-home
  received-time/ID seek; two owning-case batch fills; two retained target observations. Each source-home
  fill admits through native account policy before accessing source bytes. Target fills group post locations
  and community source checks by native home, use compact post ancestry evidence, and re-evaluate Community
  and Semantic disclosure before serialization. Every checkout is released before another home's command
  or authorization preparation. No totals or outcome-history enumeration.
- Bound: raw L=20 plus one optional exact selection; at most L+1 locator rows and P<=21 distinct cases in
  H<=P source homes. Source SQL has H statements and P exact route/ID probes per fill, including ownership
  predicates. Target identities are deduplicated before native reads and grouped by represented home;
  Community fingerprints retain only the exact current head/lifecycle witnesses. Locator work is O(log N+L),
  case work O(P log R), plus the independently derived account, target and control terms below. Evidence is
  capped by the existing 4096-character report admission; all nested native payload reads count even though
  this DTO returns only labels and submitted fields.
- Growth check: focused native HTTP outcomes in `test/content/reporter-history-http.test.ts`; independent
  256/1024/4096 source, reporter, outcome and backlog growth with strict physical-prefix/byte capture remains
  pending, with Performance review requested. No measured ceiling or completed growth acceptance is claimed.

### Cost: retained reporter case batch

- Touches: native current account admission per source home; one independently anchored source snapshot per represented
  home; one lateral native report primary-key probe per supplied exact ID. Both submitted data and current
  outcomes come from `content.report`, never a second case index or a public case GET mapper.
- Bound: P<=21 unique keys, H<=P homes, P source rows per fill plus native account and snapshot work. No
  foreign SQL join, full case payload or moderator-only evidence is selected. Unrelated outcome history,
  other reporters and locator backlog add only indexed-tree depth, not candidate enumeration.
- Growth check: the focused HTTP suite pins source ownership, replay, selected-case deduplication and
  current native dismissed outcomes; nested physical-plan and three-scale measurements remain pending.

### Cost: current reporter target summaries

- Touches: native `readBoards`, `discloseThreads`, `readCurrentSubjectSummaries` with final verification,
  and exact `readPost` for reported replies. Post locations use represented-home route/ID batches. Shared
  native producers retain Realm, board, subject, account, grant, ban and ancestry decisions.
- Bound: T<=21 distinct targets per round; at most T boards, T threads, T posts and T subjects, with
  redirect witnesses bounded by the native subject producer. Each post has the existing maximum 33-node
  ancestor chain. Native first-post/post document bytes and community/subject display dependencies count
  in full; small output labels do not reduce those reads. Two complete rounds add these native bounds.
- Growth check: the focused suite covers a current link and withheld title/link after target retirement;
  native post batching and independent three-scale nested authority/payload evidence remain pending.

### Cost: locator installation source page

- Touches: one exact cut/source-head read, at most 100 source-journal entries, current native source
  ownership for each, recipient-home locator/erasure commands, and one source acknowledgement command.
  Each source-to-recipient handoff releases its checkout; late erasure uses the existing native protocol.
- Bound: J<=100 journal entries; O(J) exact source and recipient operations plus their native command,
  fence and erasure bounds. The source acknowledgement deletes at most J exact journal keys and advances
  its counter by actual deletions only. A crash before acknowledgement replays at most the same J entries.
- Growth check: installation crash/resume, counted-cut races, erasure and three-scale worker accounting
  remain pending; empty-runtime-page success is explicitly refused when the sealed count is incomplete.

### Cost: locator installation certificate delivery

- Touches: one committed source cut/head read, then one control-partition command with an exact source
  certificate insert and at most one keyed coverage-counter increment. Duplicate delivery changes nothing.
- Bound: constant statements/rows plus the native command envelope; at most 4096 source certificates,
  with logarithmic indexed blocks. Requests read only the single keyed coverage record.
- Growth check: replay/certificate mismatch and all-pool three-scale measurements remain pending; the
  certificate requires matching original epoch/position/count and source acknowledgement, not a marker.

## Realm Subject exact-candidate disclosure

`realm-subject-disclosure.ts` exports `prepareRealmSubjectDisclosure(dependencies, input, context)`.
The sole `realm-subject-source.ts` census/factory owner supplies original keys; this evaluator creates no
population, candidate storage, bootstrap, event consumer or registration. `listSubjectThreads` is not a census.

`content/contract/index.ts` owns the consumer capabilities and aligned evidence shapes. The native facade keeps
`RealmSubjectCandidate`, `RealmSubjectDisclosureInput`, Pool/Access dependencies, actual actor/deadline/work context,
and `finish(): Promise<readonly RealmSubjectEvidence[]>`. Evidence is positive with `before`, `final`, `expiresAt`
and lossless native anchors, or absent/withheld/unknown without echoed keys. Signatures and freshness are internal
observations, never permissions. `reads.ts` retains `prepareRealmSubjectThreadDisclosure`: positive/absent/withheld,
nullable signature, anchors and one final native source observation. It reads source/ancestry/Board metadata only.

Decision: exact evidence pins the original Subject and requires its native reference to remain terminal;
a redirect never substitutes a different Subject. Missing native capabilities and dependency failures produce
unknown, never complete empty membership. Absent means only this exact readable opening lacks the requested
link, kind or Realm placement. Only the census owner can establish coverage across all candidates.

A batch contains 1–8 candidates, copied at entry, under one actual actor, fixed deadline and additive caller
work root. Preparation observes current authority; one `finish` repeats it against the same signatures and
rechecks the exact source. Calling finish again within its deadline returns the same promise; an expired or mutated-principal handle returns unknown without another round. Every home is
released before another is checked out. There are two disclosure rounds (three thread snapshots and four board snapshots), at most 33 native post ancestors per
source round, one current revision, one board, one Realm binding, and one original terminal Subject.
Only metadata is read: no bodies, history ranges, Realm board enumeration, refill, global generation or table
scan. Native statements, transaction/partition work and existing Access producers debit the supplied root;
a missing producer refuses the attempt. The deadline is capped at the caller root's existing deadline.
`expiresAt` caps evidence at 1,000 ms from preparation and the fixed deadline; consumers must not reuse it afterward. Public Realm
bans include the actual actor and authenticated delegating principal. Protected grants, account fences,
source/parent revisions, takedown and restoration retain native read authority at both rounds.

Decision: install Realm community, exact disclosure and Subject search together through
`createContentRealmApplication`; preserve settled behavior and test identity, unavailable authority and final
currentness without claiming positive default-journey proof or adding stories.

The existing facade entries delegate to this bound application. HTTP `createKernel` and `composition/content.ts`
bind Community's current Realm evidence, Semantic's independent exact terminal Subject evidence and Search's
native work bridge through their public adapter entries. Application code consumes Content-owned ports only.
Publication advice supplies no global ownership; Realm never becomes Zone. Current carrier disclosure and the
original/terminal association remain native owner decisions. The original request, Pool and deadline pass unchanged;
the facade retains the public wire shapes. Search settles into the existing caller root with the accepted bounds.
The unchanged source/lifecycle own native sparse cursors and final currentness: no directory, scan, registry or feed
predicate is added. Missing producers remain unavailable. `realm-application.test.ts` pins those use-case outcomes;
`realm-composition.test.ts` pins default binding and missing authority before IO. Native journey acceptance stays
with the Goal walk.

## Mixed Home summaries

Content owns mixed Home composition through the existing Home port. The [feed contract](../../../../docs/feeds.md)
owns selection, source limits and sparse cursors; Search owns its public discovery source/result/continuation entry,
real adapters, query/default-worker assembly and minimal caller migration. There is no second renderer or private
Library merge.
Decision: Following and Realm snapshots carry one request deadline through checkout, repeatable-read transaction and
cleanup; late checkouts send no SQL, and expiry or unresolved database work discards the connection so the next
authorized read observes current sources.
Decision: mixed Home runs independent owner admissions under the same deadline and reports denials in their
original order. Discovery carries the authenticated actor and retained execution through current selection and
final disclosure. Following reopens only the selected inbox keys under the original time boundary. Viewer preparation
overlaps card enrichment, and viewer actions use only rows that survive final admission.
Decision: mixed Home construction and read orchestration run through the Content feed application over
consumer-owned continuation, public-summary and presentation ports. Library owns Continue page vocabulary and
the native Continue adapter; Semantic owns disclosed Subject summary vocabulary and the native public-summary
adapter. `composeContentFeed` installs one factory at the existing process root; each native reader retains one
Continue and public-summary reader, and lazily acquires one Collection and one Follow reader. Access admission and Account
summaries, Community publication and Library Semantic observations are supplied there. Content's native adapter
only adapts these required ports; it selects no foreign executable producer. The default feed caller captures the
installed factory. Continue/session schemas are pure Library contracts; Semantic's transport schema reuses its
contract schema. Content's inward vocabulary references those producer contracts, with no adapter dependency. HTTP operation and problem mapping stay
on `feed-routes.ts`. Missing continuation, summary or discovery authority is unavailable, not an empty page or
an all-candidate fallback. Focused application/composition tests pin missing authority, exact kind conjunction,
sparse Continue resume, the 20/160/6 bounds, retained real binding/forwarding, native producer refusals before I/O
and the mounted Continue schema's identity with Library's schema; runtime proof stays with the existing Content walk. No extra
stories. Destination kinds stay distinct union members; public summary and Continue schemas stay TypeBox objects.
The mounted Feed page schemas stamp the Content contract page types so GET /v1/feedItems stays a closed route.
`feed-discovery.ts` maps Search's delivered Subject/Account and public Collection, review and Realm summaries with
exhaustive dispatch and exact route, kind and primary identity checks. It translates only the public
`library/collection` key to `commerce/collection`. Realm and review retain `community/realm` and `content/review`. Unsupported or inconsistent variants fail the discovery lane without
advancing its retry position. The mapper performs no owner reads or refill. Search's Collection summary supplies its
closed `card` (curator, cover, presentation and preview completeness), which the feed passes through unchanged. Its
Review summary supplies no rating; the feed leaves rating absent instead of filling it locally.
Thread and post summaries add optional `author` (Accounts display name, handle and avatar) and `excerpt`.
Projection consumes only the opening/post revision that passed native disclosure; one deduplicated page-level
Accounts summary batch supplies at most 20 current identities with its own final checks. A missing summary
omits `author`; withheld or empty text omits `excerpt`. No author IDs, ratings or per-row enrichment are added.
Excerpts collapse native document whitespace and count at most 160 Unicode code points, stopping before a
whole grapheme would exceed the cap. Home uses these fields without a second content or identity request.
Selected creative works can add [work recommendations](../../../../docs/feeds.md#work-recommendations).
`prepareFeedRecommendations` combines current author and artwork observations with the exact About revision
using the shared Post publication reader. Body checks include the selected work in the revision's Subject IDs.
Only the requested revision can supply a body. An unavailable optional field leaves the work and its actions usable.

The [feed contract](../../../../docs/feeds.md#content-reaction-summaries) defines native reaction targets, viewer slots,
source freshness and the bounded cost for disclosed thread/post cards.
Decision: mounted `feed_item.list` adds optional `summary.reactionAdvice` to Content thread/review/post rows as `{target, state: 'current', allowed: ['upvote', 'downvote']}` or `{target, state: 'sign_in' | 'unavailable'}`; current `allowed: []` is denial, and advice is independent of counts and viewer slots.
The producer constants derive at most 91 mixed candidates plus 21 author keys (seven identities, each with
at most one avatar and one verified-agent Subject), 123 anonymous candidates, or 20 Following candidates plus
60 author keys; the composed maxima 112, 123 and 80 remain below the 160 ceiling.

Decision: Keep Search's bounded public owner summaries authoritative; translate only validated owner keys and reuse
its closed Collection response schema so supplied curator, cover and preview facts survive mounted Home transport.
Review rating remains absent until its current public summary supplies it. Producer
readiness remains authoritative; installation, an empty page or a preparing census never certifies it.

#### Cost: native mixed Discovery feed projection

- Touches: One already bounded Search page, its supplied summaries, and the feed's projected item array; no owner SQL, pool checkout, or extra disclosure call.
- Bound: O(B) key/route validation and projection with B at most the existing 160 raw-candidate ceiling; no refill, and each output remains inside the closed Feed schema.
- Growth check: `test/content/feed-discovery.test.ts` pins every current owner variant and mismatched identities at fixed size; independent native 1x/4x/16x pool measurements remain deferred to the continuation.

### Cost: selected Home review and reply context

`prepareFeedContentContext(dependencies, enrichment, references, context, languages?, options?)` returns a one-use composition with
`finish(): Promise<{contexts: ReadonlyMap<string, FeedContentContextValue>, anchors: readonly AnchoredPosition[]}>`.
Each selected reference carries an exact thread key and may carry one post key and already disclosed initial values.
The public context preserves current permitted review-target and question summaries, the exact recorded vote units and
revision, and only the immediate reply parent. Target, citation and parent distinguish available, absent or withheld
states; removed parents have a native tombstone shape. Current Accounts identity supplies permitted author fields.
The Subject-thread page uses this same projector with its exact Subject/place final observer. The projector does not
provide viewer action advice; mounted resource readers and the current-thread card owner retain that authority.

- Touches: With R <= 20 selected references, T <= R distinct threads, P <= R distinct posts, M <= P distinct immediate parents, S <= 20 Subjects, Q <= 20 cited questions and A <= 60 author identities, preparation and finish each observe selected Content, then read current Subject summaries, Accounts summaries and each distinct rating question. Content uses `discloseThreads` for thread keys and exact `readPost` calls for post and parent keys; Subject pages use at most T exact `readSubjectThread` final observations. Each post read retains native source, revision/body, ancestry, Board/place and nested Access/disclosure work. Account summaries may additionally read one avatar and one verified-agent Subject per identity. The 640-byte UTF-8 excerpt cap applies to serialized parent previews; native documents are still read and inspected in full.
- Bound: R <= 20; P + M <= 40 distinct exact post keys in an observation and at most 2(P + M) <= 80 `readPost` calls for a composition without reusable initial posts. Each `readPost` is bounded by its native 33-entry ancestry check, so charge up to 2,640 ancestry entries in addition to the two thread-observation rounds (at most 2 * 20 * 33 entries); supplied initial ThreadViews/Posts reduce those calls. A body can reach the existing 2 MiB native admission limit. These are input/ancestry ceilings, not a physical SQL, Access, history or total-byte ceiling: every nested native reader, partition, transaction, full-body copy, serialization copy and retry remains charged. No ancestor chain is returned in the preview.
- Growth check: `test/content/feed-context.test.ts` creates a native standard-question review and a two-level reply chain, then verifies exact zero citation units, the current question revision, opening-versus-reply shape, immediate-parent-only preview and Subject-thread parity. Independent 256/1024/4096 growth of unrelated feed, Subject, author, ancestry and authority rows; strict route/identity and cursor-prefix plans; every participating pool/runner phase; and empty, withheld, stale and retry measurements remain in the continuation.

## Domain composition

Decision: contract/core/application/adapters separate Content vocabulary/bounds, pure rules, use cases and native
effects. `ContentAmbient` supplies time, identity and fetch. Public entries are each layer's `index.ts`, adapter
`bind.ts`/`ambient.ts` and existing facades. Server, worker and preload composition bind native ports. Platform
`defineModule`/shared Ambient and Semantic disclosure/eligibility facades remain undelivered; `contentDeclaration()`
stays. Contract/core/application import no downstream behaviour. Wiring adds no SQL, scan or checkout.

Decision: activity, review current context, exact document-media and bounded mentions use Content applications with
explicit optional outcomes. `composition/content.ts` installs native Content/Access reading adapters. Access owns
active/deleted/unknown observations and native failure classification; applications import no Account data or HTTP
errors. Compatibility facades retain closed schemas and map changed-source failures to HTTP retry. Reading/history
variants and older consumers retain wire shapes, pool/deadline, exact revisions, references and historical citations.
Final native authorization follows enrichment. Partial sibling presentation preserves readable documents; failed
batches retain unavailable state and selected keys. Media observation uses the original budget, including the
producer's expired-budget empty result. Application/composition tests pin these states; runtime/growth acceptance
stays with sole Goal walks. No extra stories or publisher.

## Worker authorization composition

Content's worker is `createContentWorkModule({ fetch, now, readIdentityMappings })`, declared through `contentDeclaration()`. Production
registers it from `composition/work-modules.ts` (`contentDeclaration().work(ambient)`); `startWorker` binds Content
first, then supplies `fetch`, wall-clock `now` and `id`, and shares `database.pool` between `WorkClient` and
`composeWork`. Registration observation uses that original client; native queue registration refuses a stub.
The composition root supplies `fetch`, wall-clock `now`, and the same required Semantic-backed Content identity reader used by the native Realm adapter. The worker forwards that reader to both lifecycle registration and relay effects; neither constructor defers a missing-producer failure. It consumes `WorkContext.getAuthorization()` from the shared worker registry. That port
memoizes the actual fully mounted kernel Access and canonical Auth current-consent reader for the context.
The same Access object goes to `createContentWork` and `contentNoticeEffects`; the same consent function goes to
author-erasure restoration and to edition sale reads as an explicit operand. Content keeps no pool-keyed consent
registry: `readContentConfig` builds `ContentRuntime.readConsent` from Auth configuration and the HTTP composition
passes it to content and commerce dependencies. Mounted action metadata,
resource roles, grant constructors and current authorization facts remain owned by that kernel.
Missing or invalid configuration and unavailable current consent retain the shared port's typed failures.

Author erasure keeps its native full-domain checks before and at the final step, current source, ancestry,
roles and consent, evidence no older than 1,000 ms, and known-nonce/current-operation proof. Explicit
`createContentWork({ access, readConsent, readIdentityMappings, ... })` callers retain their injected ports; exported
`createContentWorkAccess(clock, pool?)` remains available for standalone fixtures and callers.
Image processing, URL imports, collection and purge retain their committed source, state, ownership and hold
checks and existing queues, retention and page bounds. These mechanical jobs do not restore a person initiator.

Declared surfaces: `contentDeclaration()` (`register.ts`) names Content's events (including locator events), operations,
permissions, effects and worker factory. `contentHttpDeclaration()` (`http.ts`) is that same value plus `mount`, so HTTP
and the worker consume one declaration. `createKernel` and `startWorker` call `ensureContentApplication` /
`startContentApplication`; `stop` unbinds the process. Ambient operands are explicit: composition supplies `now`, `id`,
`clock` and `fetch`. Board cursors take `cursorNow` (the composition defaults it to the domain clock). Document reads
take the wall-clock `now` that request budgets use. HTTP request ids come from the bound identity factory. The worker
takes `fetch` and `now` and throws if they are absent at register. Edition consent is the reader that
`readContentEditionConsent` builds from Auth configuration; nothing mounts a reader onto a pool. Authored-field
transactions take the command's transaction id. Request budgets stay on wall time per the kernel clock policy.
Platform `defineModule` is not delivered.

Cost per operation: authorization composition adds one memoized context-port lookup and passes existing object
references. It adds no source SQL, pool checkout, permission allowance or per-step work; the existing Access,
consent and native operation bounds continue to apply. `test/content/worker-authorization.test.ts` covers this
composition and its dependency failures.

A `BoardView` includes `realmId`, which is the containing Realm id or `null` for a board without a Realm. The field is
output-only and comes from the board row used for disclosure.

## Viewer actions

`content.board`, `content.thread`, `content.post` and `content.edition` use their native read actions in
`POST /v1/viewerActions`. Full-key source batches retain the ordinary live head, reply-ancestry, board,
Realm lifecycle and readership. Edition sources additionally retain the pinned revision, original
subject without redirect, creator standing and erasure fence. Every formula runs on the request's client and T;
no author, moderator or role name supplies permission. A Realm ban conceals its Content references.
Draft edition metadata remains visible only to its creator under ordinary source authority, allowing the
existing publish operation to be offered; draft posts and threads remain concealed. Published editions have
no anonymous floor. Operation declarations retain their own authority anchors, scopes and platform gates.

## Publication policy disclosure

Each Global or Realm place has one internal policy for discussions and one for reviews. The policy identity
stays internal to pin ordering, posting intervals, opening watches and native source validation.

Item reads prepare the containing policy and place before reading a thread and recheck them after the thread
chain's final check. A changed source or permission withholds the item. A protected Realm also checks the
current bans of the acting account and any delegating principal during authorization. The same admission
applies to exact revisions and media.

### Discussion reply locks

The [thread reader](../../../../apps/web/src/threads/reply-lock.md) uses the private, uncached
`GET /v1/threads/{id}/reply-lock`. On a readable, published discussion it returns the current
`version`, optional public `reason` and viewer-specific `canManage`. The reason is `off_topic`,
`safety` or `concluded`. A null reason means open. The initial version is null.

`PUT /v1/threads/{id}/reply-lock` takes `expectedVersion`, `reason` and the ordinary idempotency header.
The caller needs existing `moderation:takedown` authority at the exact Realm or Global Context.
The command checks the current place, policy, discussion and opening even on a receipt replay.
It returns 204 for a confirmed change or current no-op. A stale version returns 409. Every change
replaces the opaque version, including a reopening. The corresponding Content event names the thread
and carries no statement, moderator identity or reason.

Lock changes take an exclusive lock on the thread row. A fresh reply (including a new draft or a
protected reply) and the first publication of a saved reply take a shared lock there, inside the
serializable command after receipt replay. A closed discussion refuses those effects with
`409 thread_locked`. Existing posts and their edits, grants, voting, read positions, question status
and answer selection retain their own rules. Reviews have no reply lock.

The policy read uses the exact opening, publication policy and place keys, then rechecks their
authority and reads one thread record. Board and reading projections check the disclosed thread
keys in one bounded batch (at most 100). Only the `post.create` suggestion is suppressed.
The command remains responsible for a lock that changed since the reader opened the page.

### Publication pins

`PUT /v1/publication-places/{placeId}/pins/{threadId}?kind=discussion|review` accepts `{ pinned: boolean }` with an `Idempotency-Key` and returns
`{ placeId, threadId, pinned, pinPosition }`. It is a desired-state native command: repeating the same request is
safe, and requesting the current state does not change ordering. At most five same-board threads are pinned.
New pins lead the section; existing pins keep their position; unpinning compacts the remaining positions.
`409 conflict` means the five slots are full. The board row lock serializes competing commands.
Same-board membership comes from the current thread row and board projection; a thread and its opening may have a different native home from the board.

Only an initial board page includes current `pinnedThreads` (at most five), newest pin first. Continuations return
`pinnedThreads: []`. All four sorts exclude the same cohort observed with the initial ordinary candidate range.
The page query applies to both sections. Sparse progress records every scanned candidate, including pinned and
undisclosed candidates, and can continue past the fixed 200-candidate window without unbounded refill.

Decision: effective pin/unpin operations increment a board-home `pin_revision` atomically with the slots;
no-ops, receipt replays, slow mode and feed/rank updates leave it unchanged. The versioned `pinned-cohort-v2`
cursor authenticates that revision together with board, normalized query, sort, viewer, home epoch and exact ordinary
keyset. Its scanned key is encrypted, since even a hidden pin may be the last scanned row. No cohort identities or
client-selected cohort flags appear in its readable payload. Old representations or any changed revision return
`400 invalid_cursor`: discard the cursor and restart from an initial request. Pin/unpin ABA also requires restart.

Pins are projection hints, never visibility authority: current board, Realm, thread, opening-post and Access checks
disclose each result. Concealed pins are withheld from both sections and never supply author/body fields. All native
snapshots release before the final board/Realm read and pin-revision comparison; a changed cohort or home epoch
fails closed with `invalid_cursor`, even on an initial request. That request can be retried without a cursor.

The command checks current `moderation:takedown` authority on the Realm or Global Context. Before receipt lookup, it also rechecks current board, Realm (when present), thread and opening-post reads;
protected Realm board checks retain current ban and account-standing behavior. A replay repeats these checks. Web
owns pin controls and restart UI; its existing deduplicating pin-author hydration consumes only disclosed threads.

Decision: selected pin inspection rejects every duplicate reference, including identical repeats, and withholds
an entire selection with the ordinary exact-read 404 when any selected source is missing, concealed or erased.

`POST /v1/publication-places/{placeId}/pin-advice?kind=discussion|review` is an authenticated, private `no-store` read. Its closed input is
`{ selected: [{ threadId, placeId, sourceRevisionId }], pinRevision? }`: at most twenty-five unique references
from the displayed ordinary/pinned cohort. Each reference must name the requested place; source revision must belong to the
thread's native route, which may differ from the Board home. All shape/size/duplicate checks precede native work.
No membership or caller-supplied action is accepted. Available output is
`{ state: "ready", viewer: { kind: "account", id }, placeId, pinRevision, management, threads }`, with only
selected original thread IDs, current `pinned` and closed `actions` per row. Full native capacity removes only
`pin`; current pins retain `unpin`. A row includes `reportsReadable: true` when both protected snapshots observe
`moderation:read_reports` on that exact selected Thread. The Thread report queue independently checks current authority when opened. Current read access never
supplies curation authority.
The route uses the authenticated `board:pin_advice` action, separate from anonymous `board:read`.

The reader reuses native Board/Realm disclosure and two exact selected reading-card disclosure rounds, then
prepares current curation and evaluates it in the final native pin snapshot. That snapshot fences the exact
selected native home epochs and positions against their final disclosure anchors, so source changes during
foreign preparation invalidate advice. An unrelated write in a selected home can conservatively require a retry. It compares source/security witnesses,
Board parent, native home epochs and pin generation. A changed observed source or generation returns only
`{ state: "stale" }`; the consumer must explicitly inspect fresh sources and restart its current Board sort without
the prior cursor. Native dependency failure remains unavailable, separate from denial or unpinned state.
The existing pin command and its authorize-before-receipt protocol are unchanged.

The place routes pass the selected policy to `boards.ts`, `board-pin.ts` and `board-pin-advice.ts`. The created
and rank cursors bind that policy and its pin generation. The native publication-place journey checks pin
writes, current thread selection, and advice.
[`publication-place-controls.test.ts`](../../test/content/publication-place-controls.test.ts)

The `readResource` public-eligibility callbacks declare native work through
`ResourceEligibilityOptions.work.prepare/verify`. Preparation returns the already captured evidence and performs
no IO. Verification rereads the actual board, thread or post point (including its current head and exact moderation
decision), compares the full existing disclosure signature and applies current admissibility. Protected Realm board
checks retain the actual actor and delegating principal ban probes at the evaluator's T. Each dispatched plan keeps
its full row charge, including misses; successful byte receipts cover the actual parameters and closed projection.
The adjacent derivation in `read-eligibility-access-work.ts` uses the native keys, unique constraints and title bounds.
It reads no body or digest and does not charge previously captured evidence or surrounding reader IO.

These declarations participate only in trusted `AccessContext.work`, using the caller's existing Source ledger.
They supply no permission, cached result or allowance. Every check, including a second check in the same read window,
executes current native verification; independent board/Realm checks and final snapshots remain required. The separate
revision projection (digest, bounded arrays/citation and optional body) has no declaration in this callback and refuses
before dispatch as `Content read eligibility revision projection native work producer`. Ordinary unmetered reads
retain their existing behavior. Focused callback and receipt cases are in `test/content/eligibility-access-work.test.ts`.

Decision: native thread and post creation accepts `protected` visibility, while revisions cannot enter or leave that
state; only the exact selected edition source receives the protected-source read exemption.

Native thread creation sets `published`, `draft` or `protected` on both the thread and opening post. Native reply
creation accepts optional `visibility: published | draft | protected`, defaulting to `published`. Revision input
accepts only optional `published | draft`; omission preserves visibility. Explicit draft edits remain drafts. Only
the first `draft` to `published` revision changes visibility; published-to-draft and protected-state changes are
refused. Publication chooses the new revision, advances the post security revision and, for an opening, publishes
its draft thread with a security revision increase in the same transaction. Existing Access and current ancestry checks apply.
Immediate published creation and draft publication emit the closed publication event with `threadId`, `itemId`,
`revisionId`, `actorId`, `placeId`, `kind`, `subjectIds` and `activityAt`. Drafts, subsequent edits, rollback and receipt
replay emit no publication event. Reply index fields retain the existing opening-post subject inheritance.

Decision: resource initialization records same-command `side='new'` provenance from the exact inserted grant
`RETURNING` rows and does not scan role history. The thread growth fixture seeds initialization, provenance and
slow-permit histories so `ANALYZE` measures the existing point keys at the original 32/256/2048 scales. Thread
creation keeps its native creation event and separate opening-post publication event.

### Public opening publication evidence

The internal `readPublicOpeningPublication` reader accepts the committed publication locator
`{partition, epoch, position, eventId}`. It selects the retained `com.rezics.content.post.published.v1`
original and confirms the exact revision, native opening (`thread.first_post_id`), and author against
the original account write basis. It returns only `{accountId, sourceEventId, postId, occurredAt}`,
with the occurrence time from the native outbox. An eligible delegated publication is attributed to
the same native author. Credential and delegation details stay in editorial provenance.

The caller supplies the same Realm-aware Access used by mounted Content and worker authorization.
The anonymous, metadata-only Post reader verifies the exact published revision and its current
Post, Thread, Board, Realm and Access context. An ordinary edit preserves the original
publication evidence while its exact revision remains publicly readable. Current takedown,
withdrawal or erasure prevents a fresh positive result. Replies and nonpublic content are
ineligible. Missing or minimized originals give no evidence. Native dependency, deadline and
unstable positive observations are retryable failures. Consumers use the original locator and a
fresh deadline before applying any newly admitted effect.

`readPublicPostPublication` accepts the same locator and returns the same four fields plus
`documentKind`. It uses the Thread's first Post pointer to distinguish an opening from a reply.
A top-level reply can have no parent and can have a different author from the Thread. The exact
reply revision and its own editorial account basis determine attribution. Current anonymous
ancestor disclosure applies to the reply in both observations. The opening reader continues
to accept openings only.

The read examines only the selected outbox command position, bounded by the Core event limit,
and the routed Thread, Post, revision and write-basis points. It repeats the original check with
retained current Content admission, without loading document bytes. The private Incentive owner
selects trial recipients and action policy. Linked compensation requires exact committed moderation
evidence and the original Progression grant.

`readOpeningPublicationTakedown` accepts the retained publication locator and a later whole-Post
takedown locator. One released read-only snapshot authenticates both originals and their write
bases, the exact native opening and its published revision, and the same-transaction moderation
decision by target and security revision. It returns the verified author, original publication
locator, correction event ID and `source_withdrawn` reason. The proof remains historical when a
native appeal restores the Post. Current eligibility still uses the anonymous publication reader.
Progression checks its original grant and owns compensation and deduplication.

The historical read has one active-home point, at most two bounded outbox command positions and
their write-basis points, the exact opening chain, and one indexed decision point. It reads no
body, moderation statement, moderator identity or history range. Minimized originals and
revision-only, thread-only and reply decisions supply no opening-post correction evidence.

## Notifications

Content owns minimal in-app notices for `reply`, `mention`, `thread_watch`, `publication_activity`,
`geo_subscription` and `moderation_decision`, using the names in Accounts' notification catalogue (`src/access/notification-kinds.ts`). Accounts owns the preferences and
`notificationAllowed`. There is no email delivery in this scope.

Geographic subscription notices use the existing optional send finalization and Inbox. Geo supplies a routed
transition identity for deduplication and checks current subscription enrollment in the recipient transaction.
The notice retains only subscription, revision, transition, target and version identifiers. Its current disclosure
port must admit the target for the actual Inbox viewer. A denied or withdrawn target is absent from the list,
unread count and exact read. A disclosed item links to its current catalogue Subject or discussion and carries
a generic transition summary. The notice follows the existing retention and erasure lifecycle.

An authenticated reader uses `GET` and `PUT /v1/threads/{threadId}/watch` to read their own state and watch a thread;
`DELETE` clears only their own watch and remains available after thread access is lost. Watching requires current
thread read access. Watch state never grants access and no endpoint exposes watcher identities or counts. Only later
published replies notify watchers; the opening post and other participants do not create subscriptions. Watch replies
use their own optional, default-on `thread_watch` preference, separate from reply and mention settings.

Decision: `thread_watch` has its own default-on preference, and a reader can clear their own watch after access to the thread is lost.

Native notice fixtures create public and protected Realms through the mounted API, then publish with the
Realm's place ID. The exact policy ID supports source assertions and grants required by the native reader.
The governance operator receives Realm creation through ordinary `POST /v1/grants` receipts.
Identical creation grants keep the original receipt key. Content fixtures install exact Thread and Post
read grants through the native Access fixture because those actions lack Global reach.

The isolated notification effect host installs native History and binds its own receipt keys from
`workerTestEnv`, matching `startWorker`. Tests drive optional notice effects with committed
`post.published` events. The Content Goal's seeded walk runs ordinary HTTP and the default worker.

Decision: Plain Bun notice children compose native Content reading ports before constructing worker Access or effects; the child retains its original pool, receipt ring, effect clock and WorkClient, uses one executor, and closes all started clients and the pool on failure or stop.

A published post with a parent notifies that parent's author with `reply`. A published post without a parent
notifies the thread's opening-post author. Creating the opening post never notifies its own author. A `mention`
inline node with `attrs.accountId` in a post's first published revision notifies each distinct named account, in
document order, up to the first ten. Duplicate nodes do not consume additional slots. A draft sends nothing;
its first publication uses that published revision's mentions. Later revisions send no mentions. Web adds the
mention node to `packages/document`. The explicit `com.rezics.content.post.published.v1` event is the
first-publication authority for openings and replies, pinning the exact published revision. Creation and revision
events retain their existing consumers but are not notice authority. Draft creation is not a publication transition.
Publication uses the existing revision API; notice delivery never changes authoring visibility.

For these post notices a recipient gets at most one notice per post, with `reply` winning over `mention`.
The actor never receives their own notice. A nested reply does not independently notify the opening-post author;
that author can still receive a mention. Moderation outcomes are separate sources: a takedown notifies the target's
author with its decision, a report resolution notifies the reporter with `actioned` or `dismissed`, and an appeal
resolution notifies the appellant.

Content effects on committed events write notices on the recipient's route. Each notice is unique on
`(recipient, kind, source)`; replay adds nothing. A post notice uses the post as its source. A takedown, report
outcome and appeal outcome each use their own source identity, so an appeal resolution can notify the author
after the original decision did. Each notice stores only its identity, kind, time, actor id (`null` for moderation)
and target ids: thread and post, or decision and report as applicable. It stores no text. The inbox links to the
author-readable decision or reporter-readable report for statements, deadlines and outcomes.

Subject reports use the same `POST /v1/reports` receipt, evidence, rate family, idempotency,
reporter locator, reporter status and erasure minimization as other report targets. Admission uses the
native `readSubjectReference` boundary and current `subject:read`; missing, hidden, taken-down,
redirected and denied identities return the same 404. A Subject has no reported post revision.
Global `report:create` standing uses a separate setup principal so existing reaction-install receipts remain valid.

`GET /v1/subjects/{id}/reports` (`subject_report.list`) and `GET /v1/catalogue/reports`
(`catalogue_report.list`) require current `moderation:read_reports` on the seeded Global Context.
Both expose private moderator pages with the existing selection and sealed credential-bound cursor;
limit is 1–50, default 20. The catalogue contains only Subject reports. Its Global-partition candidate
projection stores report and Subject references and time, never evidence or reporter identity.
Each page seeks `(route, created_at, report_id)` through at most 51 candidates, hydrates at most 50,
and checks current Global authority and native Subject existence independently at disclosure.
Hidden Subjects remain inspectable. Existing report dismissal uses Global `moderation:takedown`
for a Subject. Reporting or owning a report grants no inspection permission.

Decision: redirected Subjects are unavailable report targets; visibility reductions retain a text-free
Content action reference and resolve Subject reports without inventing a Content moderation decision.
The existing Subject visibility event resolves open reports created at or before its native source time,
using existing outcome pages, notices and checkpoints. Restoration does not reopen reports. The latest
reduction reference repairs late report projections even after restoration; a report submitted after
that reduction stays pending until a later reduction or dismissal. Replays preserve the first outcome.

Bounds: native Subject reference admission examines at most three relation rows and two data statements,
plus its existing bounded Access evidence. A catalogue page admits 51 candidate references and at most
50 report fills. Each candidate has four inspections, each comprising one Global snapshot and one exact
Subject snapshot, plus one report fill: `3 + 50 * (2 * 4 + 1) = 453` adapter snapshots. The constants
`CATALOGUE_REPORT_PAGE_LIMIT`, `SUBJECT_REPORT_INSPECTIONS_PER_CANDIDATE` and
`CATALOGUE_REPORT_SNAPSHOT_CEILING` record this composition; each Access invocation retains its
producer's existing finite evidence bounds. Subject outcome pages reuse `REPORT_OUTCOME_PAGE_SIZE = 100`,
at most 100 report-home commands and 100 reporter notice finalizations per page. Native source recovery
examines one existing outbox envelope (at most 1000 events), then one full-key source-time probe.
All owner checkouts release before the next home; no Subject, report-history or grant scan discovers work.

Board report queues include reports on the board and its descendant threads and posts. The registered
`content_report_target` effect consumes `report.created` references, releases the report source snapshot,
reads native post → thread → board keys, releases that snapshot, and writes the board's partition.
`content.board_report_candidate` stores only report and target references and creation time. Exact thread/post
lists continue to use `content.report_target`; the candidate projection is never report or disclosure authority.
No descendant, report-history, grant or account scan discovers a page. No report body copy is retained.

A board page admits at most `limit + 1` candidates from its board-leading keyset index. It hydrates at most `limit`,
checking each candidate's current target `moderation:read_reports` and exact native board placement independently,
including when the viewer is also the reporter. Report references must match the candidate. Denied or stale rows
contribute no identifiers, evidence, text or count to the response. The sealed cursor advances over the examined
candidates even when none can be returned. The board's current inspection check fences the whole response.
Each page costs O(limit) bounded current-authority and native ancestry checks, each O(log R); the fixed existing
post ancestry bound remains 33. Replays repair an interrupted board projection without duplicating candidates.

The board, thread and post report list routes accept singular optional `status=all|pending|resolved`,
`targetKind=all|board|thread|post` and `order=newest|oldest`. Defaults are all/all/newest, including omitted
selectors. These selectors belong only to Reports, never Appeals. Every selector intersects the exact route scope:
a thread or post scope cannot produce board reports. Target kind is the native report target discriminant.
Pending means the currently inspected report has a null outcome; resolved means actioned or dismissed.
The candidate index has no outcome authority. Filters can leave a sparse or empty page with continuation;
continue with the same selection instead of interpreting that page as an empty queue.

Newest traverses `(created_at, report_id)` descending; oldest traverses the same index in reverse, ascending.
Each SQL branch uses a matching keyset inequality and its own bounded limit; only the chosen branch executes.
The outer order sorts at most that bounded candidate page to guarantee response order across the disjoint branches.
The v2 sealed cursor binds normalized selectors, order, limit, target, partition epoch and the current account,
client, scopes, requested-by identity and authentication epoch. Legacy report cursors lack these bindings and
are refused by the ordinary invalid-cursor rules; restart explicitly with the current selection. There is no
legacy fallback that could widen a population. The Web page forwards the selected values on next/retry/refresh,
retires older selection results, clears the cursor on selection changes, and keeps private responses viewer-bound.
Switching to Appeals drops the Reports selection, while retaining thread/post scope as before.

The moderator interface labels submitted evidence, the reported revision and the readable current target separately.
It reads a reported revision only through the ordinary exact revision GET with an actually known post identity;
thread-only revision references and refused reads remain neutrally unavailable. Exact revision reads deduplicate
post/revision pairs within the bounded page. The decision form submits one reason of at most 1,024 characters,
with one command key for an unchanged action intent across retries. Editing the reason starts a new intent.

An authenticated report's exact reporter can read that report and its outcome through native `account:read` on
their own account. The closed reporter response contains `id`, the submitted `target` and `revisionId`,
`reason`, `evidence`, their own `reporterId`, `createdAt`, `resolvedAt`, native `outcome` and output-only
`targetAvailability: 'available' | 'unavailable'`. A null outcome is presented as pending; actioned remains the
report disposition even after an appeal. The original submission survives removal or loss of target access.
Availability uses the existing exact native target, container and Realm disclosure with the request deadline;
removed targets are unavailable. Infrastructure failures propagate rather than becoming unavailable. Reads release
each home before touching another, perform bounded point/ancestry checks and never enumerate descendants.
This owner read does not disclose target document bytes, titles, snippets, links, moderator notes or other reports.
Availability grants no subsequent target read. Report ownership is never moderation inspection authority; lists
retain their independently authorized moderator DTO with required partition and transaction metadata. Moderators retain the existing
`moderation:read_reports` path and target checks; anonymous reports have no owner reader, and unrelated or
otherwise private report reads return 404. The report GET advertises `account:read` and describes the moderator
alternative.

The current account can withdraw its own pending report with `POST /v1/reports/{id}:withdraw` and an idempotency
key. The command requires native `account:update` on that account and locks the one exact report owned by it
before checking for a replay. Withdrawal, moderator dismissal and action projection update the same report
outcome from null. The first terminal write wins. Withdrawal commits the `withdrawn` outcome, timestamp,
command receipt and `com.rezics.content.report.withdrawn.v1` audit event together. The submission and evidence
remain available under the existing retention and erasure rules. Exact receipt reads and My reports show the
current outcome. The report leaves pending queues and self-withdrawal emits no moderator decision notice.

When the effect runs, reply precedence excludes the reply recipient before preferences. Each optional candidate
passes the current Access post read, including the thread, ancestors, independently anchored board and Realm.
Every source and Access checkout is released before recipient finalization. Mention source selection reads the
thread and event revision on the thread route, then reads the board on its own route.

Optional-send finalization is the recipient transaction's actual COMMIT. The transaction takes the existing
shared `core.partition` writer fence and then reads `notificationAllowed` under READ COMMITTED. Native account
and preference commands must update that same partition row to commit; a change committed before the fence is
acquired is visible, and a concurrent writer cannot commit between the authority read and notice commit. No
lock spans partitions and no resource Access check runs while the recipient lock is held. Unavailable or moved
partitions fail retryably instead of recording a successful denial.

The recipient/source/kind delivery decision in `notice_finalization` commits with either the notice insert or
suppression. It is derived delivery state, never preference or resource authority. Unique-key claims also settle
concurrent redrives; a crash before the effect records completion cannot reopen a committed refusal. Accounts'
existing account point-read port fences terminal erasure before storing any recipient decision. Missing or deleted
accounts receive no new delivery records. Pending recipients may record a refusal, so later activation cannot
resurrect that send. The current inbox disclosure checks still apply after delivery.

Required moderation, report and appeal outcomes continue to use the mandatory catalogue check, independently of
optional toggles and without requiring access to the taken-down target. Optional finalization does not wrap them.
Delivery decisions share the existing 180-day retention and recipient-erasure page budget with notices (at most
1000 total records per page). Events older than that horizon cannot reopen an expired decision. Notice cleanup
remains separate from account lifecycle authority; a late redrive cannot recreate erased recipient state.

`GET /v1/accounts/{accountId}/notifications?limit=&cursor=&selection=&kind=` lists the authenticated account's inbox;
`GET /v1/accounts/{accountId}/notifications/count` returns its bounded current-visible unread summary,
`POST /v1/accounts/{accountId}/notifications:markSeen` advances its seen marker with `{ through: <notice id> }` and an
`Idempotency-Key`. `POST /v1/accounts/{accountId}/notifications/{noticeId}:markSeen` acknowledges exactly one
owned item; it never advances the bulk marker. The inbox is private to its account. Naming another account returns 404
for list, count and either seen action. The GET list returns newest first, using an immutable notice ordering to break
time ties. `limit` is 1–50, default 20. `selection` is `all` or `unread`, default `all`. Unread seeks the recipient home
index for unacknowledged notices newer than the seen frontier and stops after the same candidate budget. Optional
`kind=mention` or `kind=moderation_decision` seeks the matching ordered recipient index before the candidate cap.
Moderation includes the recipient's report outcomes, author decisions and appeal outcomes. Access to a receipt
is independent of access to its original target. Both selections still apply current disclosure to every result.
The opaque list cursor (`src/tokens/list-cursor.ts`) binds the account,
selection, requested kind when present, limit, current client and authentication epoch. It contains the last raw
candidate examined, so retrying an unavailable source repeats the same page. Changing either filter starts without
a cursor. An account replacement cannot reuse its old cursor.

The page returns the current viewer, applied selection, applied kind when requested and owner-admitted actions.
Bulk `markSeen.through` is a displayed notice identity. An unread continuation omits this global action. Any kind-filtered
page offers only individual acknowledgement because a global through mark could include other kinds.

`GET` and `PUT /v1/accounts/{accountId}/notification-mutes/{threadId}` read and set the signed-in account's
exact discussion mute. The current account and a readable thread with an available opening are required to
read or set a mute. Clearing a choice after access changes updates only an existing own row. The recipient
transaction serializes this point with optional delivery for the same thread. An unmute retains its cutoff
through the notice redrive horizon. Later publications can deliver using normal preference and source checks.
Compulsory moderation producers and existing Inbox rows are independent of this send gate. Indexed retention
elects idle routes with expired cutoffs, and account erasure removes active and cleared rows in bounded pages.

`GET /v1/accounts/{accountId}/notification-mutes?limit=&cursor=` lists active choices for the current
account. It seeks at most twenty active episode IDs per page, plus one for the continuation. Its encrypted
cursor binds the account, client, authentication epoch and limit. The list rereads ordinary Thread and
opening Post authority without loading bodies. An unavailable target stays in the inventory with only
its independent mute ID and a withheld state. It carries no original thread identity, title or link.

`POST /v1/accounts/{accountId}/notification-mutes:clear` accepts that exact `muteId` and requires current
account update authority. It checks the active episode under the existing recipient and thread ordering
and retains the existing cutoff. Repeating a clear succeeds when the episode is already absent. Remuting
creates a new ID, so an older command cannot clear the replacement. Neither operation changes historical
notices, subscriptions, or required notification delivery.

Each item contains its installed kind, a current actor projection, current board/thread labels where disclosed, an
exact target action, a one-item seen action and `unread`. Current actor names come from bounded Accounts identity observations on this
request; admitted avatar summaries come independently from Content Media; deleted or unavailable actors have the explicit `Former or unavailable account` form. Moderation notices use
the `Moderation team` actor. Reply, mention, thread-watch and board-watch candidates prove the exact source id, target,
full bounded post ancestry, thread, board and Realm using header/reference reads without reading post bodies. The final
target and Access witnesses are checked again before an item is returned. Moderation-decision notices require current
author ownership; moderator inspection does not grant an Inbox notice. Report outcomes require the recipient's current
reporter-owned record and never include its reason or evidence. A reporter's retained record can remain visible while
its target context is withheld. Unreadable ordinary targets are omitted without exposing their notice or target ids.

The page examines at most four times its limit (maximum 200) raw notice candidates from the selected population. Sparse pages advance across the
last candidate examined and are neither an empty Inbox nor an exhausted unread range. A dependency failure returns an error without a cursor, so retry does not skip candidates.
`GET .../count` rejects acknowledged rows before retaining at most 200 plus one unacknowledged candidate to detect
truncation. The ordered index scan can examine more than 201 recipient rows when it passes an acknowledged prefix.
It returns `{ count, capped, basis, witness }`; `count` is at most 100, `basis` is
`current-visible-unread` when the candidate range was complete and `current-visible-lower-bound` when more raw
candidates may remain. `capped` means the returned value is a lower bound because the candidate range or 100-visible
cap was exceeded. The current-disclosure witness records the summary time. A failed source read is unavailable, never
an invented zero.

Decision: scan at most 200 unread candidates through current disclosure and return at most 100 visible; the summary is exact only for a complete range with up to 100 visible, otherwise `capped` marks a lower bound.

Decision: Unread list selection seeks the recipient home index for unacknowledged notices newer than the seen frontier, with the existing `min(4×limit, 200)` candidate budget. Bulk mark-through is the displayed newest notice identity on this page and is omitted on unread continuation so later unseen notices cannot be marked from the loaded array.

Decision: Each Inbox list, exact-item and unread-summary visit carries one deadline through current-viewer checks, local database phases, disclosure and final viewer verification; expired unresolved local connections are discarded and rollback is never queued after expiry.

Bulk mark seen takes an owned notice id and advances the marker only forward in the same immutable inbox order.
Items at or before the marker are read; marking an older item cannot make newer seen items unread again.
The frontier stores the owned notice's immutable `(created_at, notice_id)` tuple in `notice_seen`, independently
of that notice's lifetime. PostgreSQL compares and copies the full timestamp precision; UUID breaks exact time
ties. List cursor keys also retain database timestamp precision. Delivery time and UUID time never substitute for
creation time: a delayed notice at or before the frontier is read even if its UUID is newer.
Concurrent marks atomically keep the greater tuple; replaying an equal or older mark leaves `seen_at` unchanged.
One-item acknowledgement stores the exact owned `notice_id` separately in `notice_ack`; concurrent replay is
idempotent and does not change another item or the bulk frontier. Both seen states are removed with their notice.
Unknown or foreign notice points remain concealed, including a formerly owned point removed by retention.

Storage transition: the migration copies timestamps only from still-present, recipient-owned notice points and
removes legacy markers whose points are already absent (or not owned), restarting those accounts as all unread.
Unavailable history is not recovered, inferred from UUIDs or reconstructed by scanning an inbox. This one-time
migration changes existing rows; requests never backfill, scan history or rewrite a recipient range.
Notices and completed thread-watch progress older than 180 days are deleted in bounded batches. Account deletion
erases the account's watches, notices and seen state through Content's existing bounded recipient-erasure pages.

Decision: after hydration, a changed ordinary source removes its notice; a still reporter-owned outcome keeps its exact action while its unavailable target is withheld.

### Current notice actor context

Decision: retain `avatarUrl: null` for existing clients and add the closed `avatar: AvatarSummary | null` field; only the native Account observation reference and admitted Content Media can supply an avatar; identity and target availability remain independent.

`notice-actor-context.ts` directly composes Accounts' installed
`readPublicIdentityObservations(client, ids)` export from `access/account-data.ts`, backed by
`public-identity-observation.sql`. Its source accepts 1–100 routable IDs, deduplicates route work, preserves
requested order/duplicates, omits pending/missing and returns exact deleted tombstones. Content supplies at most
50 distinct IDs and repeats identical IDs around its Media read. There is no optional host reader, profile
hydration, copied Account projection or public ids-endpoint expansion. The source reads one Account primary-key
row per distinct requested ID on each of its two observations, without operator or profile joins.

The internal active observation adds `avatarMediaId`, `nativeState` and `authnFenced` to the public identity
allowlist. These fields never enter the wire response. Every public identity field (including automation and
operator reference), native state, fence and avatar reference must match after Media work; changed, disappeared
or newly deleted actors become `Former or unavailable account`. A failed observation fails the request; it
cannot return the earlier identity or Media. Stable suspended/fenced identities can remain recognizable under
the Accounts public contract, with unavailable avatars. System actors always use `Moderation team` and null
avatar fields. Deleted tombstones never acquire a guessed name or expose their identifier as an available actor.

Only active, unfenced observations supply references to `readAvatarSummaries`. Its existing purpose, lifecycle,
erasure, collection, takedown and metadata predicates and AVIF/WebP variants establish Media admission.
Account ownership and a successful thin identity read do not admit an image. Media denial leaves a safe identity
with `avatar: null`; no image URLs or object-store keys are constructed or serialized. Each home is observed at
its own current read; this does not promise an atomic Account/Media/target snapshot.

Both mounted list and exact-notice responses use the same closed actor schema, sharing `AvatarSummarySchema`
with existing Content summaries. Exact GET retains its closed viewer/notice envelope, own-account authorization,
private no-store policy and original target action. Actor composition precedes the retained final source/target
and viewer admission. No final privacy reduction refills candidates or changes the raw cursor frontier, selected
notice order, duplicate references, unread traversal or seen writer. The supported client publisher consumes
these mounted registrations and their dependencies; generated and installed client publication is separate.

### Cost: current Inbox disclosure

- Touches: one registered normal HTTP admission runs the list handler; its native reads are direct source-owner calls, with no additional notification producer or effect runner. The list seeks at most `C=min(4L,200)` recipient notice keys in one query and checks the current viewer before and after disclosure. The summary uses one read-only transaction with `BEGIN`, the seen-frontier read, an ordered materialized recipient-key query rejecting acknowledgements before `LIMIT 201`, and `COMMIT` (or `ROLLBACK` on failure); its index scan can examine more than 201 rows while passing acknowledged notices. Each bulk-seen and one-item acknowledgement command uses four local statements: `BEGIN`, exact owned-point `FOR SHARE`, frontier upsert or acknowledgement insert, and `COMMIT`. Every eligible decision or report notice dispatches its native owner reader before actor hydration and again afterward, including duplicate notices: 15 SQL statements per author-decision proof and 16–20 per reporter proof. Each post or board context reader performs its existing initial and final native rounds, then repeats those rounds against the same keys after actor hydration. Each round groups target, Board and Realm reads by their actual home partitions, reads at most 33 post ancestors per target, retains current head/revision and security joins, and prepares/evaluates fresh Access evidence outside the checked-out source transaction. Up to 50 distinct actors use two identical bounded identity observations, before and after Media admission: at most 100 Account partition statements and 100 returned rows in total. Duplicate actor references share that work. At most 50 distinct avatar references dispatch at most 50 Media partition statements and return at most 50 summaries. Each Media key probes its exact primary row and reads its variant range; the summary admits at most 12 variants (at most 600 retained variant descriptors). The native variant slot constraint permits at most 12 live rows per image. Count index and heap work, including dead tuples, and aggregate bytes separately. There are no profile, biography, operator-expansion or raw URL reads. Homes are released independently; this composition is not one cross-home snapshot.
- Bound: `L<=50`, list candidates `C<=200`, summary retained candidates `<=201` (while the acknowledgement-filtered index scan can examine more), unique target references `<=200`, context chunks `<=100` per native home, post ancestry `<=33`, and actor identities `<=50`. An ordinary candidate is returned only when its post-hydration source context is current; a changed or denied ordinary source is omitted. Reporter-owned outcome facts remain independently readable with the exact report action when their target context is no longer available. No post bodies, report evidence, moderator statement or discarded profile field is serialized. The page contains at most `L` items; its UTF-8 size is the encoded serialized IDs, fixed summaries/actions, current actor fields and permitted titles. Intermediate Account observations retain at most two sets of 50 allowlisted identities, lifecycle/fence and avatar-reference facts; Media retains at most 50 summaries, dimensions, placeholders, focal points and at most 600 variants. Account labels and Media JSON materialized bytes remain source-sized rather than bounded by the output LIMIT. Wire bytes include repeated actor summaries for repeated notice references, even though native work is deduplicated. Intermediate materialized/retained bytes are distinct from response bytes; measure both Account observations, Media variant aggregation and final source/target rounds in whole-call costs.
- Growth check: the original native Inbox acceptance must independently grow unrelated and selected identity, post, Board/Realm and authority histories at 256/1024/4096 with fixed keys, homes, admitted byte caps and page limits. Capture actual SQL/transaction controls, prepared and evaluated Access work, physical rows, source, Account observation and Media bytes, retained and serialized UTF-8 bytes, foreign pools and registered runner phases for populated, empty, concealed, unavailable, cold and same-cursor retry paths; include strict resumed-prefix plans and exact author/report readback. The page limit is not a substitute for physical-plan evidence. This check remains controller work; no native growth result is claimed here.

Notification costs are bounded independently of inbox or thread size:

- Reply delivery considers at most two candidates and writes at most two notices per post (the single-parent
  rule above currently selects at most one). Mention delivery considers and writes at most ten. Each candidate
  has bounded current Access checks followed by one `notificationAllowed` check at finalization; recipient overlap is deduplicated.
- Thread-watch delivery seeks at most 100 watchers by `(created_at, route, watch_id)`, releases that page before current
  post disclosure and recipient writes, and persists its cursor after each completed page. Replay resumes the page;
  each recipient's finalization preserves a sent or refused outcome. Account erasure removes watch edges in bounded
  pages, and inbox reads recheck current post disclosure.
- Report outcomes write at most one notice per report, amortized against that report's creation. A takedown
  resolves open reports in bounded batches rather than requiring an unbounded synchronous fan-out.
- List and current-visible summary use native partition-batched target disclosure, current Accounts identities and
  separate one-item and bulk seen state; operation-specific bounds follow below. These bounds hold after retention;
  no Inbox scan is needed.
- Retention deletes bounded batches on recipient routes. The Content erasure participant removes notices, watch
  edges and the one seen marker in bounded batches; neither cleanup requires one transaction over an inbox or thread.

Hourly notice retention and collection read the next eight indexed (time, route) witnesses per original source.
The notice cutoff covers notices, finalizations and both watch work tables. Collection elects expired unfinished
posts, eligible unclaimed media and already pending media. A pending media route uses the existing pending index.
Each durable directory step stores its exact database time and route frontier for each source. Rows with equal
time and route elect the same owner, which drains its existing bounded pages with its normal ownership and state
checks. Only selected owners receive child workflows. Every new sweep starts at the beginning with a fresh clock
cutoff, including after an empty run or a missed tick. An idle sweep reads one directory page and starts no
partition workflows. Recovery of the original exhaustive sweeps retains their original durable step sequence.
DBOS dispatches recovery by application version and executor identity. Keep the original version's executor
available to drain its admitted work, or retain its exact `DBOS__APPVERSION` and executor identity on a compatible
worker with the checkpointed workflow patches.

## Native community reports

`ReportTarget` and the existing `createReport`, `readReport`, `listTargetReports`,
`listSelectedTargetReports` and `listCatalogueReports` accept `realm`.
`POST /v1/reports` retains its existing reason/evidence, proof, rate, receipt and error contracts.
`GET /v1/realms/{realmId}/reports` uses the current
workbench report page DTO and selection/cursor contract. Catalogue selection uses a kind-leading index. Realm, subject and account targets share the existing Global queue, projection effect and fixed 50-candidate budget.

Decision: a community queue candidate requires current `moderation:read_reports` authority and ordinary native
Realm readership. Access applies its Global reach rule for moderation. Realm readership checks the current Realm head, lifecycle and protected-reader ban. Preparation and
final disclosure use released snapshots, including a second native read after command authority
preparation, before receipt lookup. Missing and concealed targets produce the same 404.

Decision: report-list selectors remain scalar query fields; reject repeated selector keys from the
raw HTTP URL before framework-coerced values reach selection or cursor evaluation.

A submitted report stores its exact native head/lifecycle witness with the original target and
submitted evidence. This witness is immutable and internal: it never becomes target readership.
A reporter can retain their submitted record and dismissed outcome after loss of target access;
only current `targetAvailability` changes. Reporter-link minimization continues through the
registered reporter locator and existing account-erasure participant. Projection replay is safe
between the independently committed target and catalogue homes. No new relay or cleanup job is
introduced; both existing registered effects accept the new event union.

`dismissReport` uses current exact `moderation:takedown` authority and native readership before
every receipt lookup. Disposition records review. Resource removal remains the existing Community lifecycle command with its separate role,
head and lifecycle-version contract. Media reporting, native action orchestration, retained case
decision history and current target labels/viewer actions remain continuation work. Web owns the
existing workbench/form and reader; Content must still review that consumer on phone/desktop and
exercise recovery with Web after the complete journey lands. HTTP delivery alone does not close
that experience gap.

### Cost: community target witness

- Touches: `communityReportTargetFacts` reads the Realm identity and exact head revision in one statement with two unique keys.
- Bound: one statement, at most two physical table tuples plus the fixed materialized identity
  and projection nodes; each witness is below 1 KiB (UUIDs, enums and 19-digit lifecycle versions).
  Missing heads still pay every attempted point seek; a denial never refunds examined work.
- Growth check: the focused native outcome suite exercises empty, denied and replay branches;
  independent 256/1024/4096 physical-prefix measurements remain in the continuation and are deferred.

### Cost: community report creation

- Touches: existing command admission, receipt, insert and event work, plus an initial witness
  snapshot; native read eligibility before and after report authority preparation; target witness
  validation in the existing authority callback and anonymous proof callback when invoked.
- Bound: let F be the witness bound above and A(action) the installed Access preparation/formula
  work for that exact action/actor. Each native read uses A(kind:read), one snapshot (BEGIN,
  partition point, COMMIT), and F. Realm eligibility adds a binding read during preparation,
  Realm/head and binding reads during verification, and at most two current-ban keys. These
  terms come from `community/eligibility-access-work.ts`; they are added to, never substituted for,
  Access actor/grant work. Creation has at most three native reads (including anonymous initial
  disclosure), one initial witness snapshot per disclosure and two authority witness probes.
  Submitted evidence stays at 4096 characters; the stored witness has a 16 KiB schema ceiling.
- Growth check: native outcome coverage is `test/content/report-community-http.test.ts`; full
  actor/grant, authority callback and participating-pool growth ceilings require Performance review
  and the continuation's independently seeded scales before any cost acceptance claim.

### Cost: community report inspection and retained outcome

- Touches: exact report reference/private-record reads and the existing self-account checks, or
  current per-target report authority with native read eligibility. Target and catalogue pages
  select L+1 references, hydrate at most L, recheck each candidate and recheck page authority.
- Bound: point reads add the native read terms above without target history. Pages keep L<=100
  per target and L<=50 for catalogue, with no refill. Native target inspection occurs at most four
  times per selected candidate and twice for page scope; source reads and eligibility never scan
  unrelated reports. A kind-selected catalogue page uses `(route,target_kind,created_at,report_id)`;
  all-kind pages keep the existing time-leading index. Retained reporter output contains only the
  submitted record, outcome and availability, with the existing 4096-character evidence bound.
  Board history retains its existing 12+12H statement and 5+B+9H row derivation, B<=101; this slice
  does not reuse those ceilings for new target history or claim new history support.
- Growth check: native receipts, dismissal/replay, private outcome retention and protected Realm
  concealment are covered by `test/content/report-community-http.test.ts`; independent candidate,
  report and retained-outcome growth and strict physical plans remain deferred.

### Cost: community report dismissal

- Touches: one source reference; native read preparation; existing exact target authority and
  current witness validation; existing report-home receipt/resolution/event and recipient notice.
- Bound: one native eligibility preparation/verification and F in addition to existing
  `dismissReport` Access, report and notice terms. The command never writes a container or another
  partition. A same-key replay repeats current authority and eligibility before returning its
  retained receipt. A distinct dismissal on a resolved report keeps the existing conflict.
- Growth check: focused native dismissal/revoked-replay coverage is in
  `test/content/report-community-http.test.ts`; cross-home notice and history-scale budgets await
  the continuation's Performance-reviewed three-scale suite.

### Cost: exact moderator report inspection

- Touches: one exact report reference lookup, parent `moderation:read_reports` authorization, one private report
  lookup, a final reference lookup and parent authorization recheck. The composed inspection adds one selected
  revision point lookup and its existing native disclosure reader when a post revision is recorded, one current
  target-facts point lookup, then either one Board read or the selected Thread, containing Board and optional Post
  point reads, and one current `moderation:takedown` advice check. Report and target writers are not invoked by this
  read.
- Bound: an ordinary inspection selects one indexed report ID and at most one indexed revision ID. It reads no queue page,
  report history, revision range or target-ID substitute. Existing native readers bound body, label, actor and nested
  disclosure work; withheld/unavailable results retain no current target value or destination. Evidence remains
  capped at 4096 characters. Parent, advice and source checks remain subject to their existing finite Access,
  Accounts, Realm and pool bounds.
- Growth check: `test/content/report-inspection-journey.test.ts` exercises a report beyond the first queue page,
  current viewer advice, reporter compatibility, denial and unknown-ID concealment. Independent 256/1024/4096
  report, revision, authority, nested-disclosure and serialized-byte growth measurements remain deferred; no new
  physical ceiling is claimed.

### Report assignments, priority and internal notes

Moderators use `POST /v1/reports/{id}:triage` with an idempotency key, the observed triage revision (zero
before the first change) and one command. The writer requires exact report inspection plus the same current
target authority as dismissal. A report lock serializes each new revision with dismissal, withdrawal and
resolution. A stale revision, a closed report or an invalid ownership transition returns a conflict. Review
and resolution permissions remain independent of assignment.

Claim an unassigned report, release your own, or offer it to another active account. An offer keeps the owner
in place until the named recipient claims through their own authorized session. The owner can cancel. Any
authorized moderator can mark priority or add a private note up to 1,000 characters. Only exact inspection
includes the ten newest notes. The closed reporter projection excludes collaboration data. Staff commands
emit only the report ID and revision and store notes in the report partition.

A moderator page reads one indexed triage head per private case. The optional `triage` selector (urgent, mine
or unassigned) applies inside the bounded candidate window and binds the cursor. Sparse windows can continue.
The assignment relay reads at most two adjacent revisions, writes a versioned locator per affected account
and retires current locators on closure. Delivery order and replay cannot restore earlier assignments.
`GET /v1/me/moderation-tasks` reads up to 20 account-local references plus one lookahead, or a single explicit
`reportId` for lookup. Until projection catches up a task may be missing. Each result rechecks native report
authority and any disclosed publication place. Pending assignments and offers must match the viewer in the
live report. Each locator page uses a credential-bound cursor and never scans to refill missing entries.

### Related moderation cases

An exact moderator inspection accepts `GET /v1/reports/{id}?includeRelatedCases=true`. Ordinary inspection and
reporter receipts omit related cases. Current target readability and
`moderation:read_reports` authority are checked before the target index scan and again after the case reads.
One exact target index scan selects at most ten other cases in newest-first order. Each candidate must match its
native report route, target kind, target ID and creation timestamp. A missing candidate is skipped without refill.
The response contains each case's ID, timestamps and independent native outcome, including `withdrawn`.
The selected report is checked again before the result is returned. Each case is inspected and resolved independently.

Post and Thread takedown accept an optional `expectedRevisionId` alongside the reason. A review action sends the
displayed current Post revision or the Thread's displayed opening Post revision. A different current head, an erased
target or an existing takedown returns 412 and requires fresh inspection. Current moderation authority still precedes
receipt lookup. A matching committed receipt replays unchanged after authorized access; a fresh attempt locks the
selected native Post and, for a Thread, the Thread itself before mutation. The same bounded point check runs before
opening a Realm discovery fence, then again in the applying transaction to catch changes after preparation. No reports,
replies or historical revision rows are scanned. Thread and Post takedown without an expected revision still checks the current target and authority.

## Publication moderation decision history

`GET /v1/publication-places/{placeId}/moderation-history?kind=discussion|review` returns `{ entries, nextCursor, viewer }`, newest first, with `limit` 1–100
(default 20) and optional `targetKind=all|board|thread|post`. Decision: the existing `moderation-routes.ts` mount owns the closed history projection and final original-request admission; the consumer hooks its existing queue read, scope, page and view. The closed viewer has `kind: "board-moderator"`.
Each entry retains its existing decision fields and adds a closed `history` projection: `reasonState` is
`retained|retired`, `decider` is `withheld|retired`, `receipt` is `permitted|unavailable`, and `target` is
`unavailable`. A permitted receipt opens with `GET /v1/moderation-decisions/{decisionId}`. That exact reader alone
owns current target context; a history moderation grant does not admit ordinary target navigation. No actor label
is fetched or reconstructed. A null original command transaction makes receipt advice unavailable. The signed cursor binds the board, target-kind selection,
limit, current account/client authority and board partition epoch.

Decision: board decisions are inspectable only with current explicit moderation authority; boards have no
specified affected-party author. Their exact response has `targetKind: "board"`, `appealDeadline: null` and
`appeal: null`. No board notice, appeal, ownership or enforcement permission is inferred from a role label.
The exact reader serves retained decision provenance. Current actions target threads and posts; appeal
reversal lifts a qualifying Thread or Post takedown.

The `content.moderation_decision` effect projects `content.moderation_decision_board` from committed takedown events.
The board index stores only decision and target references plus decision time; it contains no statement, report
evidence, reporter identity or decider identity. Projection upserts converge on replay. A page admits at most
`limit + 1` board-index candidates through separate all-kind and exact-kind B-tree seeks and hydrates at most `limit`; it rechecks board `moderation:takedown`, target
`moderation:takedown`, current target ancestry and the existing exact decision disclosure for every returned entry.
Denied, erased, stale or out-of-board targets are omitted while the cursor advances past examined candidates.
Exact reads preserve the existing affected-author branch independently of target erasure; moderators require
a current available target, and history always checks current target/parent availability.
No descendant, partition, report, grant or account scan discovers a page.

Decision: board history, exact decision and appeal-review source reads share a deadline-bound read-only snapshot that covers checkout, BEGIN, partition/source reads, COMMIT and cleanup; unresolved native I/O discards its connection, while successful snapshots retain their existing partition anchors.

At a fixed page limit L, a page uses at most `3 + 4L` anchored snapshots: board authority before and after, one
board-index seek, and up to four bounded target/source/authority/retention snapshots per selected candidate. The index seek
reads at most L + 1 rows; each target check and exact decision read is a point access with existing finite Access
evidence. A duplicate event keeps one candidate. Erased decider identity is never indexed or returned; existing
account-erasure processing retains the statement under its 183-day rule and blanks it at the existing expiry.
The exact reader also withholds an erased decider's expired statement even if the purge worker is delayed; the
decision metadata remains readable with an empty statement. This guard does not expire other retained reasons.
Responses are private/no-store and the history is not a public feed or search source.

### Cost: thread and post actions and command replay

- `moderationRoutes` sends a thread or post takedown through `takedown` and `mutateContentPoint`.
  `prepareAuthorizedPoint` and `mutateAuthorizedPoint` check current authority before receipt lookup.
  A fresh action locks the discovery fence, updates the target, records one decision with the command
  transaction ID and emits one takedown event. The registered relay projects the decision asynchronously.
- A replay checks current authority and the receipt without another mutation, decision or event. A supplied
  revision adds an exact head check. Discovery preparation, source witnesses, fences and command completion
  retain their own bounds. No request enumerates the discussions in a Realm.
- `test/content/growth-moderation-native-point.test.ts` covers thread and post commands at 32, 256 and 2,048
  history entries with 64 same-route distractors per scale unit. `test/content/moderation-board-decision.test.ts`
  covers a post action, authorized replay, projection and inspection with 256, 1,024 and 4,096 newer thread
  decisions withheld from the reviewer. Retained board decisions have separate disclosure coverage.

### Cost: history projection

- Touches: the registered effect validates the takedown schema and original partition/epoch/position, reads the
  source decision by its unique `(route,target_kind,target_id,security_revision)`, resolves its recorded board
  scope, releases the source snapshot and upserts one board-local reference. A board has no author recipient.
- Bound: board projection uses exactly two transactions, each BEGIN + partition PK + body SQL + COMMIT:
  eight statements, four transaction controls, two partition rows, at most three source relation rows
  (decision/post/thread; board and thread branches use fewer), and one inserted or conflicting index row.
  The source SQL's scalar input and equality-join intermediates are each bounded by one; no history range is read.
  Thread/post decisions additionally use the existing single-recipient preference/notice path after releasing both
  source and board checkouts. Duplicate delivery repeats the same finite upsert; there is one candidate per decision.
- Growth check: the native journey completes the registered durable command effect, re-enqueues the same envelope,
  and directly repeats that registered projector. Its three-scale operation repeats the real point/write path.

### Cost: exact decision read

- Touches: `readModerationDecision` selects one exact retained decision, its optional appeal and native target
  placement through `decision-page-source.sql`. It releases that source checkout before moderator Access preparation,
  then observes the same exact source and partition epoch and evaluates current authority in a second snapshot.
  Authors retain their independent thread/post access. No target text, identity presentation or media is fetched.
  The source witness stays private; the internal reader returns the existing decision DTO. The HTTP page composes
  the additional viewer and optional header context described below. The author-only Inbox wrapper
  adds two source observations and checks every retained response field against its final observation.
- Bound: the exact reader uses at most two snapshots, each BEGIN + partition PK + exact source + COMMIT: eight Content
  statements including four transaction controls. Missing source or anonymous/invalid selection stops earlier;
  failed snapshots additionally attempt ROLLBACK and discard a connection if rollback fails. The source query binds
  both `(route, decision_id)` columns, the appeal's unique `(route, decision_id)` prefix, and each target's full
  `(route, id)` key; a post includes its exact containing thread. Including empty probes for inactive kind branches, there are at most fourteen relation keys across
  the two observations, including partition keys. This is a key bound, not proof of physical scans through retained
  versions; strict plans and independent retained-history growth remain required. The author-only wrapper has at
  most four snapshots, sixteen Content statements, eight controls and twenty-eight relation keys. Moderator Access
  adds one preparation and one final formula, including its nested identity, assignment, inverse-membership,
  candidate and organization/Realm work described below. It is prepared outside checkout and has no cached positive
  result. Author reads add none of that moderator work. Raw decision/appeal statements are capped by SQL at
  1,024/2,000/2,000 Unicode characters: at most 20,096 UTF-8 bytes total. The fixed UUID, enum, timestamp and integer
  witness fields fit within a further 4,096 bytes. JSON escaping is bounded by six times source UTF-8 bytes, so each
  private witness is at most `6 × (20,096 + 4,096)` bytes; PostgreSQL constructs one JSON value and its text per
  observation, the driver decodes it once, and JavaScript compares the two strings without JSON recopying. Only the
  explicit DTO fields enter HTTP serialization; neither the witness nor internal author/decider/resolver IDs do.
  Transport/authentication/session and response validation/serialization remain caller work, not zero-cost terms.
- Growth check: focused native outcomes change an appeal and current moderator authority during initial selection,
  reopen pending/resolved outcomes through the same exact GET, and withhold a failed final source observation.
  They also assert the reader does not advance its source partition. Connected 256/1024/4096 independent population
  and selected-history measurements, strict physical plans and all-pool nested Access accounting remain deferred;
  the key and byte derivations above are not a claim of measured native evidence.

### Cost: scoped history page

- Touches: `listModerationHistory` prepares board Access once, checks it before/after, reads one board-bound index
  range, and hydrates each admitted raw key through current target Access, `moderation-history-target.sql`, the exact reader and one final `moderation-history-retention.sql` point. The mounted reader reauthenticates the original request before its final Board observation; a replaced Authorization header retires the response.
- Bound: let L be the requested limit (1–100), B=L+1 (at most 101 raw keys), and H≤L the selected raw candidates.
  There are at most `3+3H` anchored snapshots, `12+12H` Content statements including `6+6H` controls, and
  `5+B+17H` relation keys: partition rows `3+3H`, B index rows, at most `2H` current placement rows,
  and at most `12H` decision/appeal/target/parent keys across exact-reader selection and final observation. Board existence adds two PK statements/rows across initial/final checks;
  each selected target uses one placement statement with at most two PK relation rows for posts. Plan intermediates add only bounded scalar inputs and singleton equality joins;
  physical plan/tuple evidence, including withholding, is retained by the native growth harness.
  Access adds `1+2H` preparations and `2+2H` final formulas. Preparation calls the actual `permission.ts` callees:
  one permission-time scalar, at most one assignment/account join, at most two membership-inverse ranges (each
  capped by `MEMBERSHIP_LIMIT=1000` plus one coverage row), at most two selected-target/Global candidate formulas,
  and at most D=2000 matched organization/Realm role readers. Each final formula is one SQL statement. For I≤2
  identities, R≤2I×1000 role records and K configured grant roles for the action, the owner declaration in
  `access/work.ts:accessNativeDeclaration` expands candidate/formula native probes as
  `P=T×(R+2I)×J`, `N=P×(K+4)`, and rows as
  `N+assignment+1+T+(R+2I)+J+P+T×J+6T`, with T≤2 and J=1 here. Organization role dependencies are one
  statement/five native rows each; Realm dependencies use the registered owner's finite current-role producer.
  Missing owner producers are unavailable seams, not zero-cost successful callbacks. These are actual callee terms,
  not measured caps: `Q_fixed + B×(Q_decision+Q_current_authority+Q_retention) + D_total×Q_dependency`, with
  `D_total≤(1+2H)×2000`. HTTP authentication, session recording, admission and native command controls are shared
  caller work, additional to these engine terms. Memory is O(B+D_total), with at most four concurrent role reads.
  Both all-kind and exact-kind seeks include their complete board/selection/order prefix; no filter can scan
  unrelated kinds, no request refills a sparse page, and cursor progress follows raw keys rather than returned rows.
- Bound (retention projection addition): each hydrated row adds one BEGIN, partition PK, exact decision PK, current target Access evaluation and COMMIT. It materializes one reason of at most 1,024 Unicode characters and three booleans, never an account label or target body. The mounted final authenticator adds its actual nested Auth/Access/Accounts/assignment work on their configured pools; it is not a zero-cost identity comparison. Count both source observations, retention bytes, copies and response serialization in addition to the existing exact reader and Access terms.
- Growth check: dataset construction renews credentials through native Auth between batches, outside measurement;
  the same native journey records and projects 256/1024/4096 thread decisions through native commands
  and original events, growing receipts and discovery ledgers with retained history rather than isolating synthetic
  decision rows. Under fixed L=1 it measures
  action/replay/projection/exact/all-kind/exact-kind/sparse continuation together, and retains strict indexed physical
  access-path assertions. It checks that changing selection refuses a signed cursor and denied candidates do not refill.
  This source declaration is distinct from successful native execution and main promotion.

## Appeals

For original Books, [manuscript protection](manuscript-protection.md) covers exact reports, Global review,
restoration, title disposal and account erasure.

Each thread or post takedown stores a decision with its target, action, moderator's statement (the takedown
`reason`), internal decider identity and time. The takedown response exposes only `securityRevision`; the author's
inbox supplies the decision link. Its author can read the decision even though the target is taken down, including
the statement and appeal deadline, but not the decider identity. An unrelated account receives 404. A takedown
marks the target's open reports `actioned`; a moderator can instead mark an open report `dismissed`. A report
receives at most one outcome and one outcome notice. A later takedown does not replace an already dismissed outcome.

### Reports about one Post revision

For a pending Post report, exact inspection offers `canRestrictRevision` only with current takedown advice
and a readable, matching revision without a live restriction. The moderator can restrict that version through
`posts/{id}:restrictRevision`. A public restriction leaves independent read grants in force. A hard restriction
also blocks those readers. The command checks authority and the exact Post and revision under the Post lock.
A whole-Post takedown still uses the separately reviewed current revision.

An exact restriction marks only matching Post reports submitted by decision time as `actioned`. It leaves reports without a
revision, reports of other versions and Thread reports open. The committed effect uses the existing bounded
target pages and per-decision checkpoint. A delayed Post projection reads one submitted reference and seeks the
newest whole-Post and matching revision decision separately through `post_report_decisions`. The report home
rechecks applicability before settlement. A reversal leaves this historical disposition intact.

The affected author's receipt, moderator history and appeal review carry the original `revisionId` and
`postRestriction` mode through reversal. The existing source queries join one retained restriction by routed
decision key. These fields describe the original decision only. The current Post and any individual version
remain subject to independent disclosure.

### Exact decision reads

Decision: a source change during an exact read retires that read; reopen the same decision ID to observe the current appeal or placement.

Decision: the exact GET retains its top-level decision fields and adds closed `viewer` advice plus `targetContext`;
current header presentation is optional and never changes the original decision identity or grants command authority.

`GET /v1/moderation-decisions/{id}` (`moderation_decision.get`) adds these fields:

- `viewer.affectedAuthor` reports native ownership independently of ordinary target disclosure.
  `viewer.observedAt` is the shared Kernel clock instant of the final source observation.
  `viewer.appeal` is `{ state: "permitted" }`, `{ state: "unsupported", reason: "board" }`, or
  `{ state: "unavailable", reason }`, where reason is `not_affected_author`, `already_appealed`, `deadline_passed`
  or `command_unavailable`. Permitted advice requires the installed `account:read` self-account formula used by
  the appeal command, a freshly authenticated identical request identity, no prior appeal and the inclusive deadline.
  The command still repeats native admission, ownership, validation, replay and idempotency checks.
- `targetContext` is `{ state: "concealed" }` for an ordinary header disclosure refusal or
  `{ state: "unavailable" }` for unavailable/changed optional context or a removed target. When available it is
  `{ state: "available", kind: "thread", threadId, postId, boardId, threadTitle, boardTitle }` or
  `{ state: "available", kind: "board", boardId, boardTitle }`. A thread target has `postId: null`.
  Titles may be null. Only the exact original target's native placement supplies the reference; no URL inference,
  body, revision, reply/edit/reaction advice, public author profile or media enters this envelope.

Web consumes the installed `KernelClient['moderation-decisions']({ id }).get({ headers: { authorization } })`;
the existing `.$appeal.post({ statement }, { headers: { authorization, 'idempotency-key': key } })` stays final.
For a restored readable post, context is populated with the current containing thread/board header. A hidden
taken-down post keeps `{ state: "concealed" }` even when its author receives permitted appeal advice. An unavailable
context dependency yields `{ state: "unavailable" }` without replacing the retained decision or consuming an appeal.
The GET remains `private, no-store`; its session header records the final exact source anchor. Session provenance
does not represent a transaction across Content, Account, Auth or authority homes. Both header passes use native
disclosure, then native request authentication and private account/principal identity/partition equality are observed
after preparation, before final source/epoch and Access evaluation. No frontend reader lifetime or submission engine
is implemented here. Rendered acceptance and connected physical cost evidence remain separate delivery work.

#### Web consumer handoff

Decision: an in-flight exact decision page binds its original Authorization header; replacing even a same-account, same-client bearer withholds the old response and requires a fresh read.

Decision: the shared complete-input publication owns OpenAPI, installed declarations and root exports; consume that
delivered tree before typed consumer checks instead of generating another partial tree.

Decision: the client facade accepts a per-request Authorization header on the appeal command while retaining its generated body, idempotency header and result types.

The call is `KernelClient['moderation-decisions']({ id }).get({ headers: { authorization } })`;
the source response, generated OpenAPI and installed declarations contain the retained top-level decision,
`viewer` and `targetContext`. The installed generated delivery commit is `3c8649474435786d59176800053cc3888458a8fb`.
A fresh full-tree generated delivery is still required before consumer freshness is verified. Narrow on
`targetContext.state` before accessing navigation, and on `viewer.appeal.state` before presenting an appeal action.
The existing `.$appeal.post({ statement }, { headers: { authorization, 'idempotency-key': key } })` command is
unchanged. Keep the private-reader lifetime, departure and uncertain-submission engines in Web. A board response
has `appealDeadline: null`; consumers must retain that nullable type and the `board` target kind.

These envelope fragments share the original decision fields; current titles never replace `targetId`:

```ts
// Reversed post; current native header disclosure succeeds.
const populated = {
  viewer: {
    affectedAuthor: true,
    observedAt: '2026-11-04T00:00:00.000Z',
    appeal: { state: 'unavailable', reason: 'already_appealed' },
  },
  targetContext: {
    state: 'available',
    kind: 'thread',
    threadId: originalThreadId,
    postId: originalPostId,
    boardId: currentBoardId,
    threadTitle: 'Current context after reversal',
    boardTitle: 'Current board',
  },
};
// Taken-down post; author ownership does not disclose its ordinary header.
const concealed = {
  viewer: { affectedAuthor: true, observedAt: '2026-11-04T00:00:00.000Z', appeal: { state: 'permitted' } },
  targetContext: { state: 'concealed' },
};
// Optional context dependency failed; the exact decision remains independently readable.
const unavailable = { ...concealed, targetContext: { state: 'unavailable' } };
```

The focused source HTTP suite exercises these three states through mounted native commands and reads.
This API handoff does not establish rendered acceptance or the all-pool physical growth proof.

### Cost: exact decision page envelope

- Touches: the exact source engine above, two calls to one installed notice header context primitive, the native
  request authenticator once more, and an initial/final exact Account identity witness for the actor and optional
  principal. Each context primitive performs two current header rounds; all its nested Access and parent work is
  additive. An affected author without an appeal additionally prepares the command's native self-account Access
  check and evaluates it in the final source snapshot. Other viewers add the existing moderator formula. The
  response includes no media; therefore no media or target-text reader runs. All preparation releases source checkout.
- Bound: let I be the distinct actor/principal IDs (1–2). Identity equality uses `2I` independently anchored
  snapshots, `8I` statements including `4I` transaction controls, `2I` partition PKs and `2I` Account PKs.
  A delegated actor additionally makes two native assignment probes, including their principal/assignment
  retained joins; an undelegated actor adds no assignment SQL. Two optional context calls each contain two
  native header rounds: for a post at most 33 ancestor levels plus one
  thread, board and Realm per round; a board uses only its board/Realm header rounds. These bounds do not replace
  the primitives' nested Account, assignment, inverse-membership, authority and retained-history costs. Auth adds
  its actual verifier/key-fetch and Account/client/assignment work; no callback is charged as zero. There is no
  engine retry or cold positive cache. Failed snapshots attempt ROLLBACK and discard failed connections; withheld
  branches pay their completed prefix, and a context failure cannot renew the request deadline. Identity equality
  serializes only fixed IDs, epoch, kind/state/fence, operator ID and bigint floor; each initial/final context is
  serialized once for equality and the chosen explicit envelope once for HTTP. Statement/witness UTF-8 and JSON
  bounds from the exact engine remain additive. Title caps, driver copies, full nested physical rows, pool controls,
  cold release and total HTTP serialization still require the connected accounting proof; this is not that proof.
- Growth check: the focused source HTTP suite pins native author advice, pending/resolved readback, inclusive/late
  deadline command agreement, independent reversal, current header presentation, removed-target context, empty and
  switched-account concealment, same-key appeal retry/readback through the mounted writer, restored ordinary target
  disclosure, and source/authority withholding. A mounted author Inbox test projects the takedown
  notice, opens its exact decision and retires an in-flight Inbox read when native account erasure revokes the author.
  `decision-page-lifetime-http.test.ts` adds same-client and changed-client credential replacement at initial and final
  selection and final transaction release, delegated principal suspension/assignment revocation, exact-author erasure
  with a pending appeal and
  sparse retained provenance with an erased decider before/after statement expiry. Delegation setup uses the native
  assignment command with the installed self-management action because assignment creation has no mounted route.
  `test/content/decision-page-growth.test.ts` independently grows unrelated decisions, selected-target decisions,
  appeals (with a fixed 4,096-decision baseline), routed identities and exact-target expired authority at 256/1024/4096.
  It holds selected IDs and route homes, source payloads and authority depth fixed while reading author thread/post,
  nested moderator, empty, denied, revoked and withheld paths through mounted native HTTP. Captures include backend
  SQL UTF-8 request/response bytes, examined rows and blocks, transaction controls, logical HTTP UTF-8 request and
  serialized response bytes, JSON stringify/parse counts and bytes, cold-backend discards and registered runner
  phases. Physical plans require full `(route, id)` lookup conditions; source-predicate assertions retain the
  target-kind residual joins, while measured rows and sequential scans verify physical work. The read path dispatches
  no registered effect. These are harness assertions; connected results remain unverified until full-tree
  compilation and the mounted suites succeed.

Decision: exact-decision growth selects native thread idempotency keys for the selected home before creation, so unrelated and selected histories exercise the same full route prefix without rewriting target identities.

Only the target's author may appeal, once per decision, with a statement of at most 2,000 characters. The appeal
deadline is the decision time plus 183 days, inclusive; the next instant is late. A second appeal returns 409,
including after resolution. A first appeal after the deadline returns 422. An unrelated account cannot read or
appeal the decision (404); an overlong statement returns 422 without consuming the author's appeal opportunity.

The returned appeal ID opens `GET /v1/moderation-appeals/{id}` through current self-account `account:read`.
The same ID appears on the affected author's retained decision page. The exact appeal receipt reads the one
routed appeal row for its submitting account and returns `id`, `decisionId` and `status`
(`pending`, `upheld` or `reversed`) with a private, no-store response and its native causal anchor.
The appeal receipt remains independent of target readability and excludes statements, evidence and actor
identities. A missing appeal and an authenticated non-owner both receive 404.

An account with `moderation:takedown` on the target, other than the original decider, resolves a pending appeal
with a statement. The original decider and accounts lacking that authorization receive 403. `uphold` keeps the
takedown. For a whole Thread or Post, `reverse` requires the same target and current takedown decision.
The takedown records the previous visibility atomically. A consecutive takedown can inherit it only from the
decision still holding the target. A Post keeps that decision's security revision in `takedown_revision` until
reversal or replacement. A separate revision appeal or a temporary author deletion and recovery may advance
the ordinary security revision without replacing the whole-Post decision. Reversal restores that exact state
under ordinary disclosure rules, increments the security revision and emits a restore event.
Protected work remains protected. A draft stays a draft, even
if replies were locked meanwhile. A superseded decision or a conflicting live review returns 409 without
resolving the appeal. A restriction on a single Post revision remains independent of whole-target visibility.

Only a previously published Post can leave a public placeholder. Exact revision restrictions still apply
to that placeholder. A whole-Post restriction cannot reveal that a protected reply or unpublished draft
exists. The author's private decision and appeal remain available through their own authority checks.

The author's private draft index keeps its locator through a reversible takedown. Delivery during the restriction
uses the matching Post decision to recognize an unpublished head. Listing and resuming still require the current
Thread and Post to be readable. The resolution notifies the appellant with a mandatory moderation outcome.
Pending appeals appear alongside reports in the moderator queue and leave it on resolution. The queue's current
`moderation:read_reports` grant admits its pending rows; each row keeps `canResolve` false unless the current
`moderation:takedown` check succeeds on that exact target and the viewer is not the original decider. Revoking
target authority therefore keeps the queue item readable while disabling resolution. Each row includes only the
appellant's current public identity allowlist, a `targetContext` with an allowed board or thread destination, and the
exact `moderation_appeal.resolve` command path. Identity and destination context report `concealed` separately from
`unavailable`; no decider identity, private account field or target body is returned. Resolving always repeats
authorization at command time.

Account erasure removes each [appeal party](account-erasure-moderation.ts) and their own statement together.
Creation and resolution deliver separate [locators](party-locator.ts) through the registered effects frontier.
Each event carries the appeal ID and the party's numeric home route. The home fence directs late work to an
exact open obligation, recoverable by route and locator even after the source commit removes the party ID.
The participant checks both roles before acknowledgement. Appeal text has no decision-statement retention period.

Erasing the appellant ends pending review. The board projection stays closed on redelivery. Exact inspection
of a minimized appellant is unavailable. If a public identity becomes deleted or unavailable while an exact
outcome is being read, its account ID and submission text are empty strings. Removing the resolver preserves
the outcome and timestamp for the surviving appellant. The decision returns a null resolution statement and
exact moderator inspection returns an empty string. Notice delivery holds the recipient's erasure fence and exposes only the outcome and its decision link.
[Erasure tests](../../test/content/account-erasure-appeals.test.ts) interrupt both ordinary and late cleanup.

An optional `inspect=<appealId>` query adds `selectedAppeal` independently of the pending page and cursor. It admits
one exact appeal only when the current queue scope, native decision link and target link still match. It can return
the retained upheld/reversed outcome and resolution statement after the item leaves the queue; it never scans
terminal history or infers an outcome from the missing queue row. Unknown and out-of-scope keys both return the
native uniform 404. The response `provenance` binds the current actor, client session epoch and queue source
position; each listed/selected appeal also carries its own source anchor. The existing session header remains opaque
and no session or authorization token is copied into the response body. This scope covers content targets only, not
other owners' takedowns.

Decision: exact review uses `inspect=<appealId>` and returns `selectedAppeal` beside unchanged queue paging; optional
identity and destination context use explicit `concealed` and `unavailable` states.

Decision: board appeal projections locate each case on its native appeal route; exact board membership comes from the retained case link, not equality with the board route.

Decision: growth evidence varies pending cases, retained decisions, unrelated routed identities and expired queue grants independently, keeping the two-row budget and exact selected key fixed.

Decision: queue rows and the exact selection share bounded target preparation, then repeat ordinary native disclosure for those same keys after final identity, case and action observations; only the final context and identity results are serialized, including reductions or unavailability.

The executable API contract is `specs/content-notification-outcomes.test.ts`, with the test-only interface in
`specs/content-notification-driver.ts`. `CONTENT_NOTIFICATION_DRIVER` selects a real product binding exporting
`createContentNotificationDriver()`; without it every scenario fails with
`Content notification outcome driver is required`. The suite remains red until that binding and the product
implementation exist. The specification verifier checks this intentional red state without substituting a driver.

## Linked post location

`GET /v1/threads/:id/posts/:postId/location` returns only `{ cursor: string | null }`, private/no-store. The cursor
uses the encrypted `content.posts` binding described below. Null starts the first
page. Initial and final ordinary exact post disclosure must admit an available post in that exact thread; absent,
foreign-thread, withdrawn and unreadable posts all return the ordinary 404. A location grants no reading authority:
`post.list` independently checks current disclosure, including after a withdrawal between location and use.

Between those checks, a same-partition SQL seek reads one exact target and at most one predecessor in the existing
`(route, thread_id, created_at, post_id)` index. It preserves timestamp microseconds and the UUID tie-breaker, including
when the predecessor is unreadable. Only the encrypted cursor carries the predecessor key.
`POST_LOCATION_BOUNDS` states two native exact reads (each with the existing 33-node ancestry cap) plus two indexed
keys; total cost is `2 * nativePostRead + 2`, with logarithmic seeks independent of thread length. The subsequent
ordinary reader retains its own finite 200-candidate/100-result ceiling. A linked post takes precedence over a page
cursor. Unavailable links recover at the thread beginning. Automatic continuation uses the cursor alone.
For newest-first reading, `sort=new` seeks the adjacent newer key to put the target first in descending order.

## Reply tail

`GET /v1/threads/:id/reply-tail` returns only `{ cursor: string | null }` under the same private, no-store
`post:read` admission as the post locator. The thread and opening must be available before the seek and
on retained revalidation afterward. Both checks and the seek must agree on the partition epoch.

One backward seek over `post_thread_page_idx` selects at most 21 raw keys for this route and thread.
The oldest selected key precedes the last twenty slots. A short thread normally uses its opening as the
exclusive boundary, even with zero replies. If a short range begins before the opening, null starts the
ordinary first page. No reply bodies, identities, counts or activity summaries are returned. The destination
page independently applies current disclosure. Its visible interval may be sparse or empty, and concurrent
writes can produce a continuation. This is navigation only and makes no claim about unread activity.

The tail, exact locator and ordinary post pages share the encrypted list cursor's timed profile under
`content.posts`. It binds the thread, viewer, client and authentication epoch and protects the partition
epoch, UTC microsecond timestamp and post UUID. All viewers including anonymous readers get a 15-minute
lifetime. Invalid or expired cursors require a fresh read.

## Atomic content commands

Thread and post creation validate the complete document before inserting either the thread or post.
Validation stays inside the authorized command body, after receipt lookup, so replay retains its committed
identities without revalidating a later head. Thread, opening post, revision, author grants, media claims,
receipt and events share the native transaction; revision insertion and head advancement share it too.
A failed validation or transaction leaves no content or author grant from that attempt. Retrying a rejected
request with the same key may succeed because rejection stores no receipt.

Decision: mounted thread/post create and post revise commands evaluate the requested action again on the live
serializable command transaction before receipt lookup; released preparation checks remain useful for parent and
container evidence but do not replace this current command-connection check.

### Publishing for another account

`thread.create` and `post.create` accept an optional `publishingAs` object containing `accountId` and
`grantId`. Omit it to publish directly. These identifiers select a publishing grant. Access checks the
authenticated executor, the named account, their current authority and the live grant for the requested
action, publication place and any thread restriction. The executor retains their own credential, client
scope, rate limit and receipt namespace. Both identities must be eligible to publish. A Realm requires
current read and participation authority for each.

Delegated creation supports published text discussions in Global or a public Realm. Content resolves a
reply's place from its thread and checks the current discussion policy. The opening and every selected
ancestor must be public, available and unrestricted. Fresh replies respect the thread's reply lock.
Reviews, questions, polls, drafts, protected content, explicit Subject claims and uploads are outside the
grant. A reply inherits its discussion's Subjects as usual. Content walks the validated document, including
concealed blocks and embedded previews, to reject media even when the attachment list is empty.

The selector participates in the command digest. Every retry requires current authority before receipt
lookup, so revocation stops further creation and receipt replay. The named account remains the author
and receives the ordinary resource owner roles. It can still edit and delete the work. Grant recipients
gain no edit or deletion rights. Thread and Post creation events use the author for contribution lists,
notifications, watches and account erasure. Their original transaction links the private command basis
and receipt to the executor. The authorized grant reference stays in the private basis.

Each Thread and Post retains its own immutable creation marker. Public author views expose
`publishedByDelegate: true` only for delegated publication, including after an author edit or grant
revocation. A direct reply to a delegated opening remains direct. Erased placeholders omit authorship.
See [delegated publication coverage](../../test/content/delegated-publication.test.ts).

## Post revision provenance

An ordinary discussion author can change the opening title in the existing `post.revise` command for a saved
draft or a published discussion. A title-bearing discussion revision requires the exact current opening
revision (`If-Match` over HTTP). The normal Post author and current Access checks apply. A reply cannot change
the Thread title. The opening revision and title commit together on the same Thread ID, including when the
same command publishes a draft. The ordinary revision event supplies downstream current-state readback.
The Website derives the canonical slug from the current title and resolves incoming links by Thread ID.

Ordinary site edits omit `licence`, allowing the native revision command to inherit the stored SPDX identifier.
New posts retain the site's default licence. This journey offers no relicensing control. Edits preserve the
canonical document and its block IDs, and a 412 retains the author's draft for recovery.

The post and history interfaces display each revision's own `subjectIds`, licence and eligible vote citations.
The first eligible citation is also exposed as `voteCitation` for clients of the singular interface.
Current thread references and later votes never replace these immutable values. Labels reuse the existing bounded
Semantic subject summaries: one deduplicated page-level lookup within the four-subject display bound. Every stored
reference remains visible; unresolved labels use neutral reference text and the recorded ID without a link.
History retains its 20-revision cursor page; label resolution adds no per-revision requests or history walks.

Readers see citation units, question ID and vote revision. Only the authenticated author can receive a differing
current vote through the existing own-vote GET. An absent, cleared or unavailable own-vote read adds no comparison.

## Private favorites

[Favorites](private-favorites.md) is a private built-in Collection. Content owns its unique memberships, personal notes, ordering and explicit sharing of individual saves.

## Community polls

A discussion author can publish one poll with a question and two to sixteen ordered choices. A choice has its
own ID and carries either a text label or an exact Semantic Subject ID. Two Characters with the same name
remain distinct choices. The current reader-bound Subject projection supplies labels, covers, and links.
Concealed or redirected references supply no ID, presentation, or count. The response omits a total.

The opening and poll commit in the same `POST /v1/threads` command. The reading page signals the poll with
`hasPoll`. `GET /v1/threads/{id}/poll` returns visible choices and counts, current actions, and the caller's own
ballot. Current board and thread disclosure apply. One eligible account has one ballot per poll. `PUT
/v1/threads/{id}/poll/ballot` requires the observed ballot revision and may select, replace, or withdraw a choice.
The caller can withdraw a concealed choice without receiving its ID. Exact replay returns the acknowledgement
under current authority.

The author or current moderator can close the poll through `POST /v1/threads/{id}/poll:close`. An optional
deadline closes the window at the authoritative attempt time. Polls, options, ballots, and tally shards share
the thread home. Cast and close take conflicting native locks. A ballot changes at most two counter shards
in the same transaction. Reading a tally examines at most sixteen options and 512 shard counters.

Account erasure pages through actor-home custody keys and removes each ballot and its count at the poll home.
The private choice stays in the ballot row. History applies its native minimization rules to the ballot receipt
and event. Permanent opening erasure clears the question and option targets. Restorable deletion preserves the
poll for a later authorized restore.

### Realm poll directory

`GET /v1/realms/{realmId}/polls` lists open or closed polls whose discussion, opening, Board, Realm
are currently public. The caller must also retain Realm read authority and an exact `gate:community_poll_directory`
platform grant. The response has no tally, choices, voter data or total. A sealed viewer-, Realm-, status- and
limit-bound cursor resumes the directory when the bounded source window includes another visible result. The
existing Thread remains the voting and closing destination.

### Cost for the Realm poll directory

A disclosure change resolves the immutable opening Post ID from one Thread key. The directory refresh reads
that exact Post key and updates at most one poll. Indexed work stays logarithmic in relation size even for
discussions without polls. `test/content/moderation.test.ts` grows sibling Posts at three scales.
`test/content/community-poll-directory-http.test.ts` checks removal, restoration and Thread visibility changes.

- Touches: one Realm-scoped poll-index range, current opening and Board disclosure for the bounded candidate page,
  and current Realm and platform authority.
- Bound: one keyset page with at most 20 results and 41 raw keys. No tally, document body or earlier page is read.
  Closed time and deadline use the poll's native opening rules.
- Growth check: compare first, deep, denied and sparse pages while growing unrelated Realms and withdrawn
  sources at three scales. Native growth evidence remains pending.

## Reviews

Global Context may hold several reviews boards, and a Realm one.

A review is a thread of kind `review` on a reviews board, with exactly one target subject. Its opening post may
cite up to five of the author's votes on distinct questions. Each citation stores question, units and revision
on the immutable post revision. A later vote leaves that snapshot intact. Editing the review keeps the prior
selection unless the author supplies a replacement list. An empty list removes all citations, while adding or
replacing one requires the author's current vote. The prior singular input still selects one vote. Readers
receive only citations whose question remains visible to the current reader.

The review thread, its posts and its revisions live at the author's route, in the author's partition. This keeps
the vote primary-key read and the one-live-review index probe in the same partition as the write, and distributes
a popular board's reviews across authors instead of accumulating them in the board's partition. At most one live
review exists per author, subject and board. Deleting its opening post releases that slot; restoring it reclaims the
slot only if no other live review holds it.
A review creation conflict returns 409 `conflict` with optional `existingThreadId` identifying the author's live
review on that board, omitted if the review disappears before the point read after rollback.

`createThread` checks the board purpose during its existing board validation: reviews require a reviews board,
and discussion threads require a discussion board. The `board_identity` trigger makes purpose immutable, so this
command check cannot race a purpose change. Thread insert and update triggers never read the board. Board
listings and the subject thread index receive reviews through the same projections as discussion threads whose
boards live in other partitions.

### Living review summaries

`GET /v1/publication-places/{placeId}/review-summaries/{subjectId}` resolves the current Post for
[Reviews](../../../../docs/catalogue/community.md#editorial-review-summaries). The place and canonical Subject
identify a single selection. Omit an unreadable source just like an absent one. Fetch the exact returned
revision for credits, body and citations, then confirm that the place still returns that revision.
A changed source is absent until a fresh visit. No older revision substitutes for a withheld head.
Require a published Post with that Subject and place, readable both publicly and by this reader.

Only a current place pin moderator receives `management` with the selection ID and whether it can
be cleared. The same authority can supply `previewPostId` to resolve a proposed current Post.
`PUT` with an idempotency key compares `expectedSelectionId` and the previewed
`article: {postId, revisionId}`. Store only the Post ID. An explicit `article: null` clears it,
advancing the selection ID so older editors cannot restore it. A 412 requires a new decision.
The ordinary author retains revision authority. Placement grants no rights to edit or read a source.
No catalogue selection initializes this choice. The summary contributes no review or rating.

- Touches one place policy, the current Subject and Realm, a routed selection key and at most one
  Post with its normal publication and ancestor checks. Public and reader checks use metadata only.
- Bound one indexed selection per place and Subject, one source chain of at most 33 Posts per
  disclosure, independent of the review count, number of Types and revision history.
- Focused defect coverage lives in `test/content/review-summary.test.ts`. Physical growth remains unmeasured.

### Accepted answers on the configured Board

The Kernel HTTP configuration can name one publication place (Global or a Realm) by its routed UUID in
`CONTENT_ACCEPTED_ANSWER_PLACE_ID`. With the setting absent, the accepted-answer endpoint returns 404 and the
ordinary reading page does not look up a selection. The command and both reads bind the exact place on the
native Thread. The ordinary place, Thread and reply disclosure rules still apply.

An author with current revise authority on the opening Post or a moderator with current takedown authority at
the configured place can choose one exact current reply revision or clear the observed selection.
Each change checks the selection ID and a successful withdrawal retains a new selection ID. The reading page
shows the selected revision only while it remains readable and suppresses excerpts for spoiler content. The
reader links to the exact revision. Votes and ratings are independent.

The reading page sets `answerSelectionEnabled: true` only for signed-in readers of a visible discussion opening
at the configured place. This marker lets the client skip a separate private request everywhere else. It says
nothing about the reader's authority or whether a selection exists.

`GET /v1/threads/{id}/accepted-answer` is private and no-store. It includes `canChange: true` only for a signed-in
caller who passes the command's current discussion and writer checks against the same selection in the final read.
That response also binds `writerOpening` to the opening's revision and security revision. A reader of another
opening must refresh before using the advice. This applies before the first choice, after withdrawal and while
a visible or concealed reply is selected.
The command rechecks authority, the expected selection ID and any proposed reply revision when applying a change.

A visible answer carries its exact reply reference and selection ID. Otherwise the answer is null. Only a proven
writer receives the opaque selection ID after withdrawal or while the reply is concealed. Only the concealed
selection also carries `canClear: true` for that writer. Other readers see the same null selection ID and null
answer as an empty discussion, without either capability.

The same setting enables public question states in the Board reading and discussion-search responses. The native
list and search accept an optional `questionStatus` operand and return `questions` for the configured Board,
including an empty array when the page contains no classified questions. Other Boards omit `questions` and reject
the operand. Questions and replies must pass current anonymous disclosure. `answered` means the exact selected
reply revision remains publicly readable. Otherwise a current public reply yields `unaccepted`, and an exhausted
native reply range with no such reply yields `no-public-replies`. Protected replies and inaccessible revisions
contribute no public witness. Clearing or losing public access to a selection reclassifies the thread on the next
read. Mixed lists carry the thread ID and status. Only an explicit `questionStatus=answered` window
also carries `answer` with the selected Post and revision IDs from the final anonymous confirmation.
No answer body, spoiler text, writer advice or selection token travels with that link. The exact revision
reader checks current access again on arrival.

The predicate runs inside native Board candidate selection, before an admitted row uses a page slot. It uses the
same candidate order, text predicate, pin cohort, and raw frontier as the existing lists. A filtered search
examines one bounded candidate round. A sparse page may carry a continuation. Both chronological and ranked
cursors bind the selected question status. The producer reads
indexed reply keys in fixed chunks up to a positive witness or exhaustion under the request deadline and confirms
the selection, the public Post witnesses, and the thread home's position. A changed source or an unavailable read
requires a retry. Reply pages and reaction or activity projections supply no status authority.

The mounted publication thread list accepts `questionsOnly=yes` for discussions in any publication place.
The internal opening-page reader uses the same predicate. Both ordinary and pinned entries must have
the immutable `question: true` marker and a currently readable opening. The filter
combines with text search, each supported sort and, where configured, `questionStatus`. Status alone keeps its
existing classification rules. Chronological and ranked cursors bind both filters independently.

### Public review discovery

`createReviewDiscoverySource` exports the Search producer contract: `ReviewDiscoverySource`, `IndexedReview`,
`ReviewDiscoverySummary`, `ReviewDiscoverySnapshot`, `ReviewDiscoveryHydration`, `ReviewDiscoveryPageKey`,
`ReviewDiscoveryPage`, `ReviewDiscoveryIncompletePage`, `ReviewDiscoveryHomeObservation`,
`ReviewDiscoveryContinuation`, `ReviewDiscoveryPopulationPage` and `ReviewDiscoveryCount`. Search keeps the existing
thread ID as the document identity. `sourceVersion` is an enumerable opaque value on candidate, read and hydration
records; it is equality evidence for refresh ordering, never disclosure authority or content identity.

The `rv1_` value is SHA-256 over the current source identity, author, board, target, placement and title, opening
revision ID, thread and opening-post security revisions, native thread/board/opening lifecycle fields, latest unique
per-review receiving journal position, and each observed dependency home with its own epoch
and position. The latest journal position is allocated by the review-partition receiver from an authenticated original;
replaying the same original does not allocate another position. Positions from different homes remain keyed by home and
are never compared as a shared clock. Native home observations also make an unincorporated scope or Access change
change the version or make readiness incomplete. Current `readSubjectThread`, `accessCheck` and
`readSubjectReference` results remain authoritative. A delayed invalidation can change the equality version, but it
cannot restore old content or make a concealed review public.

Each current candidate comes from native thread, board, opening-post and lifecycle rows. Anonymous
`readSubjectThread` checks the current containing board, Realm placement, source fence, review lifecycle,
author standing and opening post. The separate Semantic subject read checks the pinned subject and anonymous
`subject:read`. Protected or stale candidates are omitted; only current hydration determines whether a Search refresh
adds or removes the document. Count remains unavailable until a bounded native census has examined the complete
candidate frontier and every anonymous authority and source dependency still matches its native cut. A ready count
contains the public total and its census generation; stale or partial coverage stays unavailable. Realm
discussion-popularity counts continue to exclude reviews.

The one-result first page used by Search's readiness probe reads the raw candidate prefix and, when
it is empty, the root home's cut in the same SQL statement. An empty raw prefix has no candidate
dependency homes. The opening still checks the root write state and pending lifecycle invalidation.
A separate native snapshot reobserves the same cut before publishing the empty page. Population
admission can use that opening alone for current status when the raw prefix is empty. The status
supplies no page, position or coverage witness. A nonempty prefix retains the original dependency,
owner hydration, cut and continuation checks.

#### Retained census installation

Decision: expose a public total only after complete anonymous eligibility coverage for the current generation;
every incomplete or stale witness keeps count unavailable, and an empty candidate frontier cannot certify zero.

`createReviewDiscoverySource` additionally returns `NativeReviewDiscoverySource`, with
`maintainCensus(partition): Promise<ReviewCensusStep>` and
`censusCoverage(partition): Promise<ReviewCensusCoverage>`. The types and `createReviewCensus` are exported from
`review-census.ts`. Candidate installation is private groundwork; its exhausted frontier becomes count-ready only
after current Access, ancestry, Semantic, citation and source dependency observations close over the full population.
Search's existing `count`, page, query-count adapter and final hydration retain their contracts. Web remains the owner of the existing
review reader, personal score/write-review controls and action/recovery experience; that experience is pending.

Each maintenance call consumes at most one existing coherent native page. It commits the signed continuation, cut,
generation and private contribution deltas together. A resumed factory uses the same stored key; duplicate workers
CAS the installation revision and cannot apply the same delta twice. Each replacement subtracts the previous
contribution in the same generation before adding the current observation. The retained episode keeps original
board/place, target Subject, opening revision and real `sourceVersion`, even after a later generation or physical
source removal. A changed cut starts a new generation without deleting old cleanup identities. No review body or
author presentation is copied into this store. Normal producer pages never include the private episode envelope.

Installation writes follow the existing native candidate projection transaction: they fence the owning home and
do not allocate a domain publication position. They release the checkout before native owner hydration. The final
CAS reobserves core home metadata and native lifecycle progress; it cannot certify missing authority coverage.
`installed: true` means the candidate keyset was exhausted at its captured cut. A current matching cut and durable
eligibility contribution total are also required before `coverage` reports `ready`. An empty candidate frontier
stays preparing; a complete zero requires at least one native candidate to have been checked and excluded. Ongoing
source repair invalidates the generation without advancing the domain position.
Three-scale physical acceptance remains a separate verification obligation.

Decision: maintain the retained census hourly in bounded resumable partition turns; keep coverage preparing until native authority closure is complete.

Review invalidation children use their native source partition key on the partitioned `effects` queue.
Original-envelope validation, durable workflow IDs and replay remain unchanged.

The default Content supervisor registers `content.review-census.sweep` and its persistent hourly schedule.
In each group of at most 100 homes the scheduling step checks installations
and active home state on a native read snapshot. For a new active home with
no move it seeks the first raw Review key in the home's 16 routes using
`thread_review_discovery_population_idx`. One key is sufficient even when
the Review is hidden, deleted or otherwise excluded. With no key, defer
installation to a future sweep, even during invalidation. This creates no
durable partition workflow, position, generation, proof of public absence
or negative cache. The next sweep performs the seek again. A Review arriving
after selection still uses normal publication and invalidation. Explicit
maintenance can still install an empty page. Pending invalidation keeps
the original initialization path for populated homes and continues to
withhold every public census result. Existing installations keep their own
continuation, reset, cut comparison and cleanup rules. The [growth check](../../test/content/growth-review-discovery.test.ts)
includes a 100-home selection with a growing population on one of them.
Opening and continuation seek the raw Review prefix on this index first.
Only these keys may consult the first Post and latest lifecycle change.
Read each through its own point lookup, retaining a Review with a missing
Post for the ordinary disclosure decision. Both the cursor and exhaustion
still count the withheld candidates. The growth check places unrelated
discussions before the matching prefix and probes the middle and end of
the populated route as well.
Each sweep runs at most eight partition children concurrently. Each child processes at most eight durable pages,
including cut resets, then yields to the next scheduled turn. It stops on exhaustion, preparing or unavailable;
exceptions use the bounded durable-step retry policy. Every page constructs the anonymous native source with the
configured reference signing keys and a fresh deadline. Restarted workers resume the stored signed continuation,
generation and CAS revision rather than a workflow-local key. No census-maintenance step changes public readiness.

Every source read, hydration and page also reobserves the examined native thread, board and opening rows in its
final owner snapshot. A source-lifecycle mismatch returns changed (legacy pages return cut-changed), even when a
projection repair did not advance a domain position. Removed rows cannot compare equal; unchanged opening revision
IDs cannot stand in for lifecycle equality. The version includes live/availability/visibility and deletion state.
This adds one exact-key source query for at most 100 examined candidates, without reading bodies or refilling pages.
The census commit rechecks those source versions and their current dependency directory inside its CAS transaction,
so a repair between the producer's final snapshot and installation cannot commit stale contribution eligibility.
A changed commit observation resets the generation and signed frontier together, invalidating earlier page deltas.

Decision: include a native projection revision for every observed home in the signed cut and source version, so
repairs invalidate exhausted generations without allocating domain publication positions.

`review_census_source_frontier` advances in the native writer transaction for changed Review thread/opening rows,
Review boards and retained dependency directory rows. Its route is the changed row's home; a shared Board invalidates
each captured cut that observed that Board home without enumerating its Reviews. No-op writes do not advance it.
Coverage and maintenance compare these keyed revisions even after exhaustion, reset a stale generation before the
next installation page, and retain earlier cleanup episodes. Older cuts without projection revisions require a
restart. This closes native source repair equality only; anonymous authority closure and public totals remain pending.

##### Cost: retained census page

- **Touches:** one coherent producer page and its real Content/Access/Semantic owner calls; one installation point
  before that page; one locked installation point, bounded previous-contribution points, retained episode inserts,
  contribution replacements and installation CAS after it. The existing coherent cut, including native projection revisions, is reobserved before writes.
- **Bound:** the page retains at most 100 episodes and 256 home observations. Installation adds at most 16 SQL
  statements and four transaction controls to the existing coherent-page operation. Previous contributions use
  exact `(route, thread_id)` keys; episode conflicts and foreign keys use exact `(route, thread_id, source_version)`
  keys. This bounds the store's work only. Nested authority examined rows/bytes and complete invalidation coverage
  still need derivation and Performance review before any public count ceiling or completeness claim.
- **Growth check:** `test/content/review-census.test.ts` exercises native exact-target writes, resumed installation,
  duplicate completion, revision replacement, retained cleanup keys, empty installation and fenced reads. The
  independent 256/1024/4096 installation/transition/count measurements remain pending.

##### Cost: installation coverage

- **Touches:** one installation primary-key read and the existing native cut observation; no candidate page,
  contribution history, body, member enumeration or author presentation.
- **Bound:** at most five SQL statements and two transaction controls, one installation row, at most 256 keyed
  home observations and 256 exact projection-revision points, one indexed pending-work probe and one native frontier point. Changed, missing and fenced
  observations cannot report installed coverage. An installed cut still reports missing native eligibility coverage.
- **Growth check:** the focused census test distinguishes preparing, stale, empty and unavailable without reading
  retained episodes on a coverage request, and rejects exhausted cuts after native source/directory repairs or an
  older cut without projection equality; three-scale physical coverage measurement remains pending.

`read` and `hydrate` accept at most 100 IDs from one partition. Legacy `page` keeps its key and result shape and accepts
the initial page position as an optional `cut`. A continuation without that cut returns `cut-required`; a changed
partition position returns `cut-changed`, with no rows or exhaustion claim. This source-partition cut detects late
local publications, but it cannot prove that all cross-home eligibility dependencies stayed stable. Search currently
uses this legacy interface; its pages do not claim the stronger population coverage below.

`pageWithCut` is the coherent continuation API. It signs the full last-examined `(route, thread ID)` key, population
frontier and all source/dependency home epoch and position observations. It raw-seeks every review identity, including
concealed or withdrawn candidates, and captures dependency rows before owner reads. It reobserves the same finite home
set after final hydration. A changed cut returns typed `changed`; pending invalidations return `preparing`; missing or
fenced native capabilities return `unavailable` with the named capability. Passing a bare key returns
`preparing` with `missing: population-cut`. New eligibility behind the raw frontier changes the source-home cut and
requires a restart. Installation, an empty eligible page, the durable census frontier or a local partition position
alone never certifies full population coverage.

Both page paths accept limits 1–25, seek at most `C + 1` rows for `C = 4L ≤ 100`, hydrate at most C candidates and
advance by the last examined full native key. Concealed rows count against C and are never refilled. Empty and sparse
pages preserve that progress; a continuation is returned only when an unseen raw row exists. `pageWithCut` reads at
most `D = 512` dependency rows and retains at most `H = 256` distinct homes. Exceeding either bound is typed
unavailable. The population index supports the ordered raw seek, the latest-change index supports the keyed journal
probe and the pending-work index supports the fixed existence check. No all-partition scan, count sweep, history walk,
request-time replay or second candidate store is added.

Decision: keep Search's `page(..., cut)` contract compatible and require signed `pageWithCut` for coherent continued-population coverage.

#### Cost: current reads and hydration

- **Touches:** at most L ≤ 100 candidate identities, D ≤ 512 dependency rows, H ≤ 256 keyed home observations, one
  before and one final observation, two bounded pending-work probes and two bounded frontier reads. Each public
  candidate gets one Content owner read and one Semantic subject owner read. Concealed candidates return no document.
- **Bound:** fixed producer work is at most 9 SQL statements and 6 transaction controls before owner calls. Define
  `ContentOwner = (Sc, Kc)` for the bounded `readSubjectThread` plus its Access callees, and `SubjectOwner = (Ss, Ks)`
  for `subject:read` authorization plus `readSubjectReference`. Then SQL statements are at most
  `9 + L × (Sc + Ss)` and transaction controls at most `6 + L × (Kc + Ks)`. The existing owner methods retain their
  deadline, row and ancestry bounds. Dependency lookup is keyed; observations use partition keys; pending work and
  lifecycle version use their partial/latest indexes.
- **Growth check:** `test/content/growth-review-discovery.test.ts` measures current hydration after committed lifecycle
  changes at 256, 1024 and 4096 native reviews.

#### Cost: legacy partition-cut pages

- **Touches:** one ordered eligible seek of at most C + 1 candidates, dependency rows for at most C selected
  candidates, two cut observations and at most C current owner hydrations.
- **Bound:** fixed producer work is at most 9 SQL statements and 6 transaction controls, plus
  `C × (Sc + Ss)` statements and `C × (Kc + Ks)` controls. L ≤ 25, C = 4L ≤ 100 and D ≤ 512. This preserves the
  established Search call shape, but the root-only continuation cannot certify cross-home population coverage.
- **Growth check:** the same three-scale test checks sparse page progress and current hydration.

#### Cost: signed coherent population pages

- **Touches:** one ordered raw seek of C + 1 rows, D dependency rows, two population observations over H homes, two
  indexed pending-work probes, two indexed frontier probes and at most C current owner hydrations. Continued pages
  also reobserve the prior signed cut before seeking. The durable lifecycle receiver still delivers identity-only
  work in fixed pages of at most 100 keys; the source does not infer receiver or Search drainage from Content work.
- **Bound:** an initial page uses at most 8 fixed SQL statements and 6 transaction controls; a continued page uses at
  most 11 and 6. Add `C × (Sc + Ss)` statements and `C × (Kc + Ks)` controls for owner calls. C ≤ 4L ≤ 100,
  L ≤ 25, D ≤ 512 and H ≤ 256. These are whole-journey bounds, including empty and concealed candidates; no
  refill loop resets the deadline or work budget.
- **Growth check:** `test/content/growth-review-discovery.test.ts` checks the 256/1024/4096 native populations,
  committed lifecycle invalidation, current reads, physical rows/statements/controls, bounded frontier memory and the
  ordered population index without a sort.

Search owns the journal receiver, exact target writes, committed receiving progress, generation writer and default
supervisor. Its current producer adapter consumes legacy `page(..., cut)` and enumerable `sourceVersion`; adopting
`pageWithCut` remains necessary before Search can claim coherent cross-home continued coverage. Content changes here
do not infer Search convergence or main promotion.

### Review discovery lifecycle and Search handoff

Decision: retain identity-only invalidations, including concealed and disappeared reviews, and require current
native refresh before Search applies each receiving partition's ordered progress.

The actual shared callsites are `createContentWork` → `registerReviewDiscoveryWork` and the default
`registerContent` → `createContentWork`. They register `content_review_discovery_source` for the closed
`REVIEW_DISCOVERY_SOURCE_TYPES` original-event list, `content_review_discovery_dispatch` for
`com.rezics.content.review-discovery.opened.v1`, and the `content.review-discovery.invalidate` DBOS workflow.
No Search source interface, registration, generation writer or query consumer is changed. No route is added.
The existing post-revision HTTP handler spreads `RevisionInputSchema` into `revisePost`; that handler and native
`revisePost` callers are the shared title-revision callsites. A review opening still accepts an optional `title`
under its existing author, optional revision precondition and authorization. The title and body revision commit
in the same transaction and emit the existing original revision event, including for a title-only edit.

Thread creation, opening title/body revisions, opening publication, soft deletion, restoration, takedown and
erasure invalidate their retained review identities. Replies have no opening-post dependency and therefore produce
empty source progress. Native subject lifecycle/identity events, account standing events, Realm lifecycle,
Realm bans, subject publication verdicts, resource grants and source-fence takedowns feed the same pipeline.
A gate event never supplies a public review document. Native reviews that began protected are present in the identity dependency directory and can become
public on a later gate refresh. Withdrawn and physically missing reviews retain their directory entries so removal
is delivered. Originals naming a thread directly invalidate that exact identity even when it disappeared before
the directory backfill. Board, pinned subject, author, opening post and immutable Realm ancestry supply dependency keys;
old keys remain useful for removing stale hits after native identity changes. The migration backfills these keys,
without a second public census or eligibility projection. Source tuples use the existing native
`semantic.source_candidate` relation and an exact `(route,source,external_id,field_group,subject_id)` index.

An original must match the retained `core.outbox` envelope, including data, subject and event index. An unavailable
or minimized original throws; it does not acknowledge missing work. Source work stores original partition, epoch,
position, event index, ID and type, plus identity scopes and a versioned continuation. It stores no old review text,
permission snapshot or author presentation. For one dependency gate, the serializable admission command checks
the exact retained directory key. An empty range records the completed source and its terminal progress in that
command. A review inserted concurrently also supplies its own thread-created original. A gate with retained
identities opens the usual work. Every page reads at most 101 dependency identities, delivers at most 100,
then CASes its source continuation. Receiving commands are grouped by native review partition. Source, receiving
and continuation transactions release their checkouts between operations, including with a one-connection Pool.
A crash after any receiver commits repeats those identities before the source cursor moves. Unique original/review
keys make that replay idempotent. Different original positions are all retained; reordered native events therefore
request current hydration instead of restoring an older payload. Source-fence work additionally persists the subject
cursor and never walks all records belonging to a provider. Public exposure changes conservatively invalidate the
entire identity directory because a group may gate any ancestor; this is bounded identity work, with no review body scan.

Search's exact consumer event is `com.rezics.content.review-discovery.changed.v1`, registered in `CONTENT_EVENTS`:
`{partition, through, ids, origin:{partition,epoch,position,eventIndex,id,type}}`. `through` is the receiving journal
position; `origin.position` is the lossless original native log position, never the receiving event's position.
The event is a wakeup; replay/catch-up uses `readReviewDiscoveryChanges(pool, partition, after, limit, through?)`
from `review-discovery-changes.ts`. Start `after` at `0n`; limits are 1–100. Continue with `next` and the returned
fixed `through`. Empty and final pages advance `after` through that cut. Changes include every identity regardless
of present eligibility. Positions from different original partitions are never compared. The append-only journal
has no pruning or expiration that could silently lose an unacknowledged removal.

`refreshReviewDiscoveryChanges(source, page)` calls the predecessor's existing `ReviewDiscoverySource.read` once
for the deduplicated IDs. It returns current `reviews`, explicit `removed` IDs, the independent `nativePosition`,
and receiving `after/through/next`. Missing rows and concealed rows both produce removals; dependency, disclosure
or hydration errors throw without advancing consumer progress. Search must serialize or CAS application per receiving
partition and commit the refresh and consumer frontier together. It must not apply a cached refresh after a newer one.
Final result hydration continues to call the existing `hydrate`, even while the index is catching up. Accounts still
owns current author presentation; Web owns reading surfaces.

`readReviewDiscoveryProgress(pool, {route,id})` exposes source work's version, completion and explicit continuation,
including empty source-fence subject ranges. Completion proves that original's current dependency keyset was
invalidated. Concurrent reviews or new source references behind a cursor have their own native creation/revision
events. Receiving journal completion does not prove that original-event dispatch is drained, nor that Search has
applied its generation. Current hydration is immediate native disclosure; index convergence still requires Search's
consumer and upstream effects progress. No collaborator query, indexing adapter, global convergence certificate or
native/main promotion proof is fabricated. New external gate event types must be connected explicitly by their owner;
raw SQL fixture changes and gate changes without a committed original event cannot wake a worker.

#### Cost: original admission and dispatch

- Touches: one exact retained outbox event, one source work key, one native command; dispatch adds one exact task read
  and one durable enqueue with a stable workflow ID.
- Bound: constant rows per original; at most eight identity scopes, no review scan or hydration.
- Growth check: focused lifecycle tests replay the original and enqueue, retaining one source task and stable workflow
  identity. No elapsed-time, native/main or broad growth result is inferred from this bound.

#### Cost: cross-partition invalidation page

- Touches: one source work key, one dependency index range (101 rows), at most 100 receiving identity writes and a
  receiving frontier per affected partition, then one version CAS. Every committed mutation emits a registered event.
- Bound: at most 100 receiving commands, 100 journal writes and one source command per page; receiver replay probes
  at most 100 exact keys twice. Source tuples add at most one indexed subject probe per page. Resource-key duplicate
  dependencies are bounded by the finite native ancestor keys. Work grows with affected identities, not all reviews
  or provider history; global exposure changes affect the complete directory.
- Growth check: the focused lifecycle test adds more than 100 disappeared identities across native partitions and
  unrelated dependencies, checks bounded examined counts, continuation, replay and explicit removal. This is a focused
  outcome/batch-bound check; sole Goal walks retain physical block growth measurement.

#### Cost: changed-source catch-up and refresh

- Touches: one active partition, one receiving frontier, at most 101 journal keys and at most 100 current review IDs.
- Bound: one sparse index range and one existing native `read` batch; current owner reads retain
  `REVIEW_DISCOVERY_BOUNDS`. No count, reply/history traversal, index query or extra public page reader is introduced.
- Growth check: focused lifecycle tests pin a journal cut while newer invalidations arrive, advance sparse progress,
  and distinguish current upserts from stale removals. Native hydration and index application remain separate costs.

## Review-backed question witnesses

`review-context-eligibility.ts` resolves an exact native rating question under current Global
`definitions:read`. `resolveRatingQuestionSelection` returns immutable metadata bound to the dependencies
and read context that resolved it. `assertCurrentRatingQuestionSelection` repeats authority and metadata
reads; a lost or revised question refuses with `invalid_cursor`.

`qualifyReviewContextWitnesses` accepts at most 160 positional pairs of primary and review witness:
`{kind:'subject'|'thread',subjectId,threadId}` or `{kind:'post',subjectId,threadId,postId}`.
The exact Subject must be readable. Its review must be live and currently readable, with exactly that
target and a readable current opening revision. A stable readable citation naming the selection returns
`current`; a stable readable opening with no citation or a different question returns `absent`. A hidden,
unreadable or moving witness returns `refused`, which proves no negative membership. A post additionally
passes its own native thread/parent disclosure. Ordinary discussions cannot qualify. Native thread
disclosure checks the independently anchored board, Realm, bans, author and document. Initial and final
observations must retain the opening revision, citation and security anchors. Private votes and aggregates
never enter this read.

Decision: witness inputs are positional exact primary/review pairs; deduplicated native reads preserve
duplicate positions. Only an exact readable stable mismatch is absent; a refused pair establishes no
existential negative or population coverage.

The qualifier uses only full-key native reads and never walks history. For already-selected Home Subject
candidates, `feed-question.ts` uses the existing `(gate_kind,gate_key,route,thread_id)` dependency index to
read a bounded per-Subject prefix of review identities, then supplies only those exact IDs to the qualifier.
The shared 160-witness budget leaves one candidate for each unique Subject after direct Review/Post anchors;
each Subject gets an evenly divided prefix and one overflow key. A current match is sufficient for positive
membership. An exhausted prefix without a match is absent; an unreadable pair or overflow is refused. The
locator reads no citations, votes or aggregates and is not Source coverage. The static
`REVIEW_CONTEXT_BOUNDS` composes two question reads, at most 320 thread disclosure candidates, 320 Subject
checks and 320 post reads: at most 962 native read invocations per witness batch. Each post read retains
the existing selected-post plus 32-parent bound, hence at most 10,560 chain rows across both observations,
in addition to its native board/Realm/Access closure. These are additive producer bounds, not a runtime
quote protocol or a claim that the feed's 160 raw candidate slots pay for disclosure.

### Cost: selected-question Home admission

- Touches: resolve one current question before source reads; for each existing mixed lane window, make one
  indexed Subject-review prefix query before and after native qualification, then qualify at most 160 exact
  direct or located witnesses. Recovery reopens and requalifies only the selected source window.
- Bound: the original 160 mixed source-candidate ceiling is unchanged. With D direct Review/Post witnesses
  and S distinct Subject candidates, each Subject prefix is at most `floor((160-D)/S)` identities plus one
  overflow key; each of the two locator queries returns at most 320 rows. No citation, vote, aggregate,
  population count or extra source/frontier page is read. Question metadata and disclosure reads retain the
  limits above; unreadable anchors and changing prefixes keep their lane retryable.
- Growth check: focused application and native witness journeys pin positive, absent, refused, historical
  review/reply and sparse three-lane selection. The original native and physical-growth acceptance remains
  with the receiving Goal; this source change does not claim measured database work.

The Search request bridge retains the complete frozen Boolean tree and canonical question/revision keys.
These native point witnesses do not supply a baseline, retained Source population or privacy-reduction
routing. No incomplete witness page certifies nonmembership.

## Conversation contribution source

`createConversationActivityEffect(pool)` is installed by `registerContent` in the existing supervisor alongside
board ranking. It reuses `read-source-activity.sql` and native publication/lifecycle events. The source keeps
one episode per post in its thread's home, including the opening. An edit changes source progress but never
the contribution time. Erasure, takedown and restoration replace native eligibility from current post/head
state; delayed or duplicate events cannot restore an erased post. A purged post retires its retained episode.
Publication provenance is checked against the exact native outbox envelope before writing.

Decision: retain the earliest native public-publication time for each post, including across removal and
restoration; keep this internal source explicitly unproven until current cohort disclosure and repair are installed.

`readConversationActivitySources(pool, threadIds, deadline)` exports `ConversationActivitySource` and
`ConversationContributionSource`. It accepts at most 100 raw keys, deduplicates them and groups them by
represented home. Each home releases its read-only snapshot before the next starts. Each selected thread has
one ordered prefix of at most 32 native-eligible publication episodes. The partial index excludes removed
episodes, so finding the next retained contribution does not traverse removed posts or revision history.
The source preserves microsecond timestamps and returns its partition anchor. `more` is conservative.

These remain trusted internal candidates, not a count or a disclosed timestamp. `coverage: 'unproven'` is
mandatory, including for an empty prefix. No caller may treat the prefix length as a reply count or return its
timestamps without the installed current batch and the consumer's current disclosure checks. Existing
hot/active/new ranking is unchanged.

## Installed conversation activity batch

`createConversationActivityBatch(pool)` exports a bounded producer capability:

```ts
select(threadIds: readonly string[], deadline: number): Promise<readonly ConversationActivitySelection[]>;
confirm(selected: readonly ConversationActivitySelection[], deadline: number): Promise<readonly ConversationActivitySelection[]>;
```

Both methods accept at most 100 raw keys and deduplicate them. Each phase runs one fresh read-only
repeatable-read snapshot on the database that currently holds all Content partitions. Each thread retains its
own partition anchor. A second routed batch reads each distinct publication policy and its generation at its
own home. Every represented thread and policy home must still be available. Board invalidation pages seek the
board's thread IDs across thread homes. Each repaired opening retains its own partition's source position.
The `ConversationActivitySelection` union is either
`{threadId,status:'current',cohort:'public',replyCount,lastContributionAt,witness}` or a typed withholding
with reason `missing`, `coverage`, `unsupported-cohort` or `stale`. `ConversationActivityReplyCount` distinguishes
`{kind:'exact',value}` from `{kind:'lower-bound',value}`. Exact zero is a real zero and retains the opening's
publication time; unavailable authority has no count or time.

The installed cohort includes only current, available, public posts in an available, public thread on a public
board. An active restriction on the current post revision excludes that post from the public cohort.
The opening supplies the starting contribution time and is excluded from `replyCount`. Each contribution
keeps its original publication time even if an edit changes which revision is eligible.
The `public` cohort is producer coverage, not a viewer entitlement. A board's `realmId` is part of the witness,
but this producer does not decide Realm membership, account state or current page disclosure. Protected and
viewer-specific cohorts are withheld. Consumers must not render a producer result directly.

The optional `includePublicReplies=1` [discussion page](./board-public-replies.ts) accepts at most
20 ordinary threads plus five initial pins. A positive observation requires a currently disclosed reply.
One indexed lookup per selected thread in one query takes up to two recent candidates. The existing
position reader checks up to 50 targets and their ancestor chains in two anonymous disclosure rounds.
The page confirms activity, anonymous and reader opening disclosure, source epochs and publication policy.
A hidden candidate, missing coverage or contradictory observation leaves the status unavailable unless
another candidate supplies the required proof. Only confirmed exact zero qualifies for `none`.
No reply IDs, dates, names, bodies or counts accompany the status.

`ConversationActivityWitness` carries the selected thread and board ids, their native security revisions, the
Realm id, board and coverage generations, the source invalidation head `{epoch,position,eventSeq}`, and the
partition `AnchoredPosition`. `eventSeq: 1000` is the repair cut after every event at that partition position;
real envelope events have lower values. The consumer protocol is: bind `select` to the already bounded native page keys;
hydrate labels/actions through the existing owner; call `confirm` after hydration; then reobserve that owner's
thread, place, Realm, account and disclosure witnesses before returning any card. Compare the captured native
thread/board/Realm witnesses and current consumer observations. A changed, denied, failed or viewer-specific
observation withholds the figure and follows that page owner's existing retry/error behavior. `confirm` proves
only that native activity coverage and its native witnesses stayed current; it cannot certify Access or disclosure.

The effect remains the sole producer and is installed by `registerContent` in the existing supervisor. Its
admission transaction validates the exact source outbox envelope. A post-local publication, erase, restoration
or takedown replaces that episode's current eligibility and adjusts an already-current opening summary by the
old/new inclusion delta. Workflow replay updates the native episode and its earliest publication time. Only
admission and bounded repair replace the public inclusion bit alongside the opening summary. Removing its latest contribution runs the public live-episode index with `LIMIT 1` to
find the next current contribution. If the opening summary is not current or the transition lacks time proof,
the producer retires it for repair. Revision creation rechecks eligibility against the current head and
retains the original contribution time. A board or thread moderation event advances its invalidation frontier. It does not
create a second count authority. Duplicate or older source tuples cannot move a frontier backwards. The opening
episode row stores the currently covered reply count and latest contribution; neither is inferred from prefix length.

`repairConversationActivityPage(pool, partition, deadline)` advances one committed native page. It either walks
the fixed route span with a raw `(route,thread_id)` cursor and cut, applies one pending board invalidation page,
or resumes one dirty thread's `(created_at,post_id)` page through the public-post partial index. Each post's
earliest persisted contribution time is retained, or is reconstructed from its indexed native publication
envelope. History repair is resumable; routine removal of the latest post uses the single-row descending-prefix
lookup described above. The page updates no revision body or unavailable/hidden post history.
Missing publication provenance retires current coverage instead of guessing. Source enumeration completion
and visible convergence are separate return fields. `createContentWork` registers this page in the default
maintenance runner once per minute for each configured partition.

Decision: expose exact public reply counts through 10,000 and return a lower bound of 10,000 above that while retaining the exact maintained source count.

Handoff to Thread, Board, Subject, Home and Search: bind `createConversationActivityBatch(pool)` at the selected
native page boundary and retain the consumer's assembly and receiving ownership. The existing page owners must
perform the final current-disclosure protocol above. A producer response does not populate a page until that
consumer wiring lands. Example outcomes are:

```ts
{ threadId, status: 'current', cohort: 'public', replyCount: { kind: 'exact', value: 0 }, lastContributionAt: openingAt, witness }
{ threadId, status: 'current', cohort: 'public', replyCount: { kind: 'lower-bound', value: 10_000 }, lastContributionAt, witness }
{ threadId, status: 'withheld', reason: 'coverage' }
{ threadId, status: 'withheld', reason: 'stale' }
```

A failed source/home read rejects the bounded operation and uses that page's existing retry path; it never becomes
an empty page or exact zero. No Web page assembler, Home/Search query or Board/Subject presentation was changed
in this producer task. The source candidate API remains available to existing internal callers.

### Cost: source-effect admission

- Touches: one source Content partition, its exact outbox position, up to 100 event-named post/episode keys,
  and their distinct opening summaries; a board-target event touches one board-frontier key. No Access, foreign
  checkout, document body or user receipt is added. The invoking command and supervisor retain their own work.
- Bound: admission first proves one exact outbox envelope, which examines at most 1,000 event slots. A post
  event has at most 100 targets; each target performs one bounded source/episode/publication lookup and one
  monotonic episode upsert. Up to 100 removed targets may each read an opening summary; each distinct thread
  then reads its opening summary and board generation, may perform one `LIMIT 1` public live-prefix lookup,
  and updates one opening summary. Thus the local body-query ceiling is `1 + 3p + 5q`, with `p <= 100`
  targets and `q <= p` affected threads, before the original command's partition, Access/control, receipt,
  transaction, outbox and runner work. A board event is one proof plus one board PK upsert; a thread event is
  one proof plus the bounded opening reset/seed. The same-home episode writes preserve source tuple order.
- Growth check: the focused native lifecycle outcome verifies publication deltas, removal of the latest reply,
  restoration, edit time retention, exact replay and the next remaining contribution. Three-scale native
  physical plans and all-pool runner growth are deferred to controller acceptance.

### Cost: asynchronous episode projection

- Touches: one Content home, the exact source outbox envelope, and at most 100 event-named post/episode keys.
  It uses the existing native command path and same-home post/thread/head lookups. It adds no foreign checkout,
  document body, Access preparation or receipt.
- Bound: one source proof plus at most three body statements per target (post PK, current source join, episode
  upsert); a purged post uses an episode PK retirement instead of the source join/upsert. Event payloads cap
  targets at 100 UUIDs, and proof examines no more than the envelope's 1,000 slots. The existing projector
  command's partition, source, transaction, outbox and worker/runner work remains additional.
- Growth check: the native outcome covers late, duplicate and reverse delivery. Three-scale native physical
  plans and all-pool runner work are deferred to controller acceptance.

### Cost: selected batch and native confirmation

- Touches: only represented thread and publication policy homes. Each phase reads their partition anchors,
  thread and opening metadata, publication policies and board frontiers. The caller owns Access, Realm,
  account, label, media and page disclosure work.
- Bound: empty selections run no SQL. A nonempty selection uses begin, a partition probe, a thread and opening
  batch, and commit. If threads reference policies, add one policy and frontier batch and at most one more
  partition probe for additional homes. That is at most six statements for the whole snapshot. Rollback replaces
  commit on a settled failure. The policy lookup can add two statements to a single-home selection. Confirmation
  starts a new snapshot over only the current subset and rechecks the witnesses. Each phase admits up to 100 raw
  keys, 100 thread and opening rows, 100 policy and frontier rows and 200 partition anchors. Full routed keys
  probe the thread and policy primary keys, the opening partial unique index and the frontier primary key.
- Growth check: [native activity batches](../../test/content/conversation-activity-batch.test.ts) check exact zero,
  one reply, duplicate and missing keys, distinct anchors, a moved policy home and changed native disclosure.
  The native plans check 256, 1,024 and 4,096 removed episodes and unrelated policy frontiers. Full consumer
  growth, retained authority history, all pools and background repair remain separate checks.

### Cost: resumable coverage repair page

- Touches: one configured partition and at most one raw source page, board-invalidation page, or thread post page.
  A page uses at most 101 source keys to decide whether 100 are left; thread repair resolves one thread's current
  post/head/thread/board data and the indexed earliest publication envelope. It writes at most 100 episode rows
  and one opening summary/frontier. It reads no revision body and joins no foreign home.
- Bound: every page has four common body statements: partition read, repair-frontier insert/lock, and pending-board
  lookup. The source branch adds one 101-thread query, an opening insert and initialization update (at most 100
  rows each), and one cursor update: at most eight body statements. The board branch adds one 101-thread query,
  the same two opening seed statements, one at-most-100 opening reset and one board cursor update: at most nine.
  The thread branch adds one repair-cursor read, one or two dirty-opening reads, one cursor update, one 101-post
  query, at most 100 episode upserts, one board-generation lookup and one opening-summary update: at most twelve
  body statements. Each ordered post page uses the partial index excluding unavailable, erased and non-public
  posts; its lateral publication lookup uses the partial outbox index and examines at most one matching source
  row per returned post. `BEGIN`, `COMMIT`/`ROLLBACK`, deadline control and index maintenance add transaction
  costs. Each minute the scheduler checks all configured partitions in windows of 128. For an uninitialized
  home one ordered `thread_pkey` probe checks the full route range for any Thread, including drafts. A home
  with no Thread, board invalidation or pending opening can skip this page and keeps no frontier. A later
  import is eligible on the next sweep. Missing or moved partitions, incomplete frontiers and explicit repair
  requests retain their normal page checks. A full sweep can still dispatch one step per configured partition
  in batches of eight. Runner, retry and checkpoint work are additional. Missing timestamp proof leaves the
  opening unrecoverable. `sourceComplete` records enumeration only. Each opening still needs current proof.
- Growth check: focused native repair outcome runs through opening, two replies, removal of the newest reply,
  restoration and edit retention. Three-scale post-history, unrelated-thread, board-frontier and all-pool runner
  plans remain deferred to controller acceptance.

## Subject threads

Omit `sort` for recent activity (last activity descending, thread ID ascending). Optional `newest` and
`oldest` order published openings by publication time and thread ID, both descending or both ascending.
The response echoes the selected publication order. The signed cursor binds that order and advances
from the last scanned key, including on a page emptied by disclosure or review filters. The bounded
total confirms the first range in the same order.

Decision: Subject entry and candidate reads use one owner-local repeatable-read wrapper bounded by the original deadline; it discards uncertain or expired clients without queuing rollback after expiry.
`subject-discussion-read-connection.test.ts` covers late checkout with no SQL, blocked BEGIN/read/COMMIT, uncertain-client discard, a successful next visit and original-error retention when rollback fails. Existing Subject entry and listing acceptance retains current authority, cursor, sparse selection and disclosure assertions.

Decision: Subject reviews and discussions use the existing native Board disclosure batch for candidate selection,
reaction revalidation, selected-card observations and final context observations. Each batch checks the original
Subject reference on the current opening revision and the requested Global/Realm placement in its authoritative
snapshot. Selection batches contain at most the remaining output slots, preserving the raw cursor frontier and
four-times-limit scan window without speculative reads past a full page. Source witnesses include the opening post;
each final phase reads again. This removes serial per-thread authority preparation from six-review previews while
retaining the production request deadline and the failed-dependency response. The HTTP regression exercises seven
reviews through a six-row anonymous preview and its continuation with the production deadline; native reaction
acceptance compares batch/point values and rejects the wrong Subject or place. No extra stories are needed.
The native reaction fixture establishes coverage for both the thread and its opening post; missing native totals
continue to make reading-card reactions unavailable rather than certifying an exact zero.

Decision: Subject page identity uses Access `public-identity` `readPublicAccountByAgent`; live identity, unknown absence and evidence-backed deletion stay distinct, and contribution attribution is not command authority.

### Subject publication by place

A Realm or Global is the publishing authority. `POST /v1/threads` accepts `placeId` and the publication `kind`.
A discussion about an entity supplies its canonical `subjectId` and can attach
secondary Subjects. General discussions and Studio drafts can open without a primary Subject. A review
requires one Subject and retains its exact question, units and vote revision. A discussion keeps any
primary Subject across opening revisions. Place, kind and any primary Subject are checked
before command effects or replay. Hosted chapter imports inherit the exact publication place of their
private Book.

Each new thread records its immutable publication place and its exact discussion or review policy. Current
place visibility, Realm lifecycle and bans, and Thread, Post and revision disclosure apply independently.
Reviews retain author-home command routing.

Posting controls use the exact place and purpose. Place-owned policy rows record pin generations, slow
mode and opening watches. A watch for replies belongs to the exact Thread. A Subject follow observes
current published discussions about that Subject. A category follow observes only current member
Subjects in its exact Realm and category.

The Web composer is addressed by place, Subject and kind. Its loader verifies present publication advice
against the reader's signed-in session. Realm rules have a separate opening command that checks management authority and the current Realm head. Opening image reservations use the same place, optional primary Subject and
immutable thread key as publication. Claim also requires the uploader, routed future thread, exact
transaction-created opening Post and revision, and completed image. A reservation for another Subject,
place cannot be claimed with a different intended opening. The original Subject window and
its cursor remain the reader's return address.

Acceptance covers Realm and Global discussion and review, allowed and refused creation, replay, continued
Subject and Realm pages, live-review conflict, exact vote citation, opening image claim, and current place
checks on exact history, media and notifications. Exercise protected Realm revocation, pin ordering, slow mode
admission and separate opening and reply watches.

`GET /v1/subjects/{subjectId}/threads?place={id}&kind=discussion|review&limit=&cursor=` returns a subject's threads
for one Global Context or Realm and one kind. `limit` is 1–20, default 20. Results are ordered by last activity,
newest first, with the indexed thread id as a stable tie-breaker. The signed keyset cursor binds the subject, place,
kind, viewer and subject partition epoch. It does not use an offset or a count.

For `kind=review`, `q` matches a literal case-insensitive substring of the published title or current opening
post after Unicode normalization. It tests authored text runs only after native disclosure. Spoiler spans, non-text
inline content and block boundaries break a run. Link destinations, attachments, attributes, replies and
superseded revisions are outside the searchable text. `ratingQuestionId` selects the exact viewer-visible
criterion cited by the current published opening revision, including a secondary citation. The operands combine
with AND. Content admits the question before enumeration and rechecks its authority and revision before returning.
`stars=1..10` selects the cited standard work rating. Content uses the documented immutable standard units,
groups each interval ending on its whole point on the 0–10 scale, and includes zero in the first interval. The predicate runs
on the disclosed opening citations and can match a standard citation after another criterion. Search combines
with the star band. An explicit question id can accompany a star band only if it is the standard question.

### Review themes

Review creation accepts up to five distinct `reviewTagIds` alongside the one required review target.
An opening revision by its author with the observed head in `If-Match` can replace that selection.
Omission retains it and an empty list clears it. Accept only currently readable, labelled, terminal
`skos:Concept` Subjects. The exact UUID identifies the theme across languages. A redirected Concept
requires reselection. Tags are independent of the target, its catalogue metadata, rating citations
and private Library organization.

Only the author set is writable through the API. On creation or revision of a published review opening,
Content derives a separate platform set from native inline Subject previews in the admitted document.
Take the first five distinct routable IDs in document order after skipping the target and spoiler or
concealed branches. Keep only exact labelled terminal Concepts readable by an anonymous visitor.
Ignore preview labels, URLs, free text, boards and maps. No classifier or external service participates.

After authorized receipt lookup, prepare and verify this bounded Semantic batch outside the write
checkout. The existing create or revise command still owns authorization, document validation and
publication. Store both sets with the immutable opening in the same insert. Every new published head
recomputes the platform set, so removing a preview withdraws that contribution. Drafts and protected
openings receive no automatic assignments. A failed write cannot change the counted head.

The reading page can return `reviewContext.themes` only to the direct account author of the available,
published and unrestricted opening. The existing revision point read supplies both sets. Resolve up to
ten distinct IDs together under the reader's current authority and recheck disclosure. The `author`
and `automatic` arrays contain only verified IDs and labels. Omit the editor context on unavailable
authority or an undisclosable author choice so an ordinary edit retains that choice. Suppress hidden
automatic entries. Other readers receive no assignment lists.

`reviewTagId` intersects one exact theme with all other filters. A selected readable Concept supplies
`selectedReviewTagName`, including on continuation. A missing or concealed Concept yields no matches
or label. Both filtering and counting use the currently disclosed published review Thread and published
opening. Protected, restricted, withheld, erased and withdrawn openings contribute no themes.
No reply, superseded revision, prose inference or sentiment signal contributes.

An exact initial total without a selected tag may also supply `reviewTags`. Each eligible review contributes
once per distinct Concept even when both sources selected it. Order by descending review count and then
ascending UUID, returning at most six. The revision batch projects two bounded arrays on the same indexed
keys. Counting reuses the bounded snapshot below and retains at most 2,000 IDs across 200 candidates.
After releasing that checkout, resolve and verify at most one batch of 100 distinct IDs through Semantic.
Omit the group if this limit is exceeded or the total is incomplete. Never extrapolate from a window.

### Review filters and counts

The result acknowledges the normalized filter as `reviewQuery`. The cursor binds the filter and selected question
revision. Optional `board` continues to select creation
advice for this Subject/place. Listing membership follows the Subject/place index.

Matching uses the existing four-times-limit raw scan bound, so an empty window can have `next`. A returned window
proves its displayed count. The body matcher reads the already-disclosed opening and does not enlarge the raw scan
window.

For `kind=review`, `following=1` restricts the list to accounts the signed-in reader follows. Require
`follow:list`, personal Library admission and the current owner home. Intersect each disclosed batch with readable,
reciprocally linked account Subjects and the owner's active account Follows before filling the window. For a verified
agent, allow an original follow only through a readable original and terminal binding. An explicit unfollow on the
current target takes precedence. Recheck the delivered authors before returning. This preserves the raw scan bound and includes unscored openings when the other
filters allow them. Bind the cursor to the viewer and this selection and acknowledge `following: true` only on that
private response. Omit `reviewTotal` and `reviewTags` even when requested. The population pass has no Follow
snapshot. A shared response or a small group aggregate could reveal a private relationship.

An initial unpersonalized `kind=review` request can opt into `reviewTotal=1`. Configured Subject Overview and Reviews pages opt in
for their initial review regions. The result carries `reviewTotal` as an exact admitted count or an incomplete observation. It uses the
same Subject, Global/Realm place, viewer and normalized filters as the listing, while Board selection continues to
affect creation advice. The count checks the candidate prefix and home position against the page, then admits every
candidate under the ordinary Content disclosure rules at a shared native authorization time in a bounded repeatable-read
snapshot. Counts describe that admitted snapshot. A changed selected opening, exhausted budget, unavailable authority or truncated range returns
incomplete without a number. A continued request cannot use the count as a rank or offset.

The additional work is limited to 200 candidates plus one lookahead key and a 600 ms sub-deadline, with at least
300 ms reserved for the ordinary read to finish. Batches hold at most 16 opening bodies. The count uses the same bound for text and criterion queries. A requested criterion is
admitted before enumeration and revalidated during the ordinary page finalizer. The ordinary cursor, ordering and
window remain unchanged, and requests that omit the operand perform no count work.

The response retains `threads` and `next` and adds required `context: {subject, place, kind}`. Subject identity
uses Semantic's `readSubjectReference` and Content's installed current label disclosure
`prepareEditionSubjectIdentities`; a readable Subject without a label carries `label: null`. The Subject's
`source: {partition, epoch, position}` is the actual Semantic reference component, with its position serialized
as a decimal string. Realm identity uses the ordinary `readRealm` result: its exact id, current title
and head revision. Only the exact Global Context id produces `place.kind: global`. Missing and concealed Realms
both return 404, including on an empty index; they never produce a Global page.

Decision: retain requested Subject/place keys, conceal redirected Subject identities, and fail the page when
a required current context observation changes; context conveys no creation or command authority.

`prepareSubjectThreadContext(dependencies: ContentReadDependencies, subjectId: string, placeId: string,
kind: 'discussion' | 'review', context: ReadContext)` returns `{initial, finish()}`. `initial` is the exact
Subject/place observation captured before foreign-home work; `finish()` repeats and compares that observation once
all page or action work is complete.
Preparation releases the Subject home before opening the Realm home. After bounded native candidate disclosure,
`finish` repeats ordinary Realm/Subject reads and compares the actual observations, including the Semantic source
component and Realm head. A current denial returns 404. A changed observation normally returns the ordinary 503
`dependency_unavailable` problem, preserving the caller's input cursor for retry. Operational failures propagate;
they cannot become a missing label or a successful empty page. The Author list keeps its existing response schema.

A raw empty, unfiltered first Global discussion can establish a new empty result at the final Subject
position. This applies only after both posting entries are current with matching authority. The original
and final Subject, selected label, visibility, security revision and place must still agree. Initial
context, candidate and final context must show one active home and epoch in nondecreasing order.
Only a strict advance can trigger the additional lookup. Confirm the identical native first range once
on the fresh authorized final Subject snapshot. A single new raw key, even a concealed one, fails the
page. The first lookup returned no rows, so both lookups together still return at most four times the
requested limit in raw keys. No second checkout, cursor advance or candidate disclosure is allowed.

The final partition row anchors the result and session. Use its actual Subject source in both context
and entry, retaining the original policy and Access observations. A conflicting observation on that
home still fails the page. Never apply this rule to a filtered or continued page, a review, a Realm,
a combined community feed, or an empty response produced by suppressing candidates.

For example, a readable unlabeled empty Global review page has
`{threads:[],next:null,reactionsAsOf:null,context:{subject:{id,label:null,source:{partition,epoch,position}},place:{kind:"global",id},kind:"review"}}`.
A concealed selection returns the ordinary 404 problem without context or threads; a failed or changed required
observation returns the ordinary problem without an advanced cursor.

Native thread entries now carry the selected-card batch's reaction projection: `reactions` and, for an
authenticated viewer, `viewerReaction` (including explicit `null` after clearing). Anonymous entries omit
`viewerReaction`. `reactionsAsOf` is that native producer's oldest observed count watermark, or `null` when it
observed none.
For example, `{id,...,reactions:{love:1},viewerReaction:"love"}` preserves the thread id and distinguishes
the viewer's current slot from relayed totals. An empty reaction object with no watermark does not prove an
exact zero or projection coverage. Authenticated responses use `private, no-store`.

The installed card projector is `projectSubjectThreadCards(dependencies, subjectId, placeId, selected, context)` in
`subject-threads-cards.ts`; it returns card entries, source anchors, and the retained reaction watermark. The
selected-card batch performs the one bounded reaction count and viewer-slot projection for the retained page; the
Subject route does not repeat that projection or add a separate reaction-only Subject disclosure pass. Its final
thread/card observations still validate the selected native source after enrichment. A changed readable source
fails with `dependency_unavailable` and leaves the input cursor retryable. The batch's reaction currentness and
watermark travel with the counts it returns; they do not claim atomicity with source, author, or viewer state.

Decision: reuse the selected-card batch's reaction result for the Subject page, keep its final selected-source
checks, and avoid a second reaction projection before card construction.

Subject cards compose the shared selected-card final observation, Home's original-parent and exact review-context
projector, current public conversation activity, and bounded authorized media presentations. The existing
`subject_threads.list` operation and its `threads`, `next`, `context`, and `reactionsAsOf` envelope remain stable.
Each retained thread adds a closed `card` object with thread/opening-post author identity, presentation,
media, public comment coverage, mounted action references, reply/watch state, immediate parent context, and
per-field currentness. Exact stored review citations remain on the entry and are not recomputed from current rating
state. Erased or withheld sources do not gain author, media, action, comment, or rating disclosure. Missing media
does not trigger a refill, and unavailable activity never becomes a zero count.

On a mounted Subject page, an authenticated reader's watch state is independent of the Realm follow.
For two to twenty distinct threads about that Subject in one publication place, each watch observation
reopens current thread disclosures together and then reads the viewer's edges by route, viewer and the
disclosed IDs. Each query seeks the unique route, thread and account key once per disclosed ID, so no
viewer history or hot subscriber list is scanned. The confirmation uses a fresh disclosure and a fresh
edge query. Only a successful query can confirm an unwatched thread. A changed edge or failed check makes
watch advice retryable while the authorized opening remains readable. Withdrawing a thread never
exposes its earlier card or actions.
A changed public activity witness fails the page and cursor. A fresh request re-evaluates the candidate
interval. Guests need no personal query. Single-thread and mixed source reads keep their existing point checks.

Decision: preserve the Subject page envelope, attach closed card disclosures to each retained thread, and expose
only mounted selected-card action preconditions. Creation advice is separate and requires the explicit selected
Board entry described above.

Examples include a populated entry with `card.presentation.state: 'current'`, `card.parentContext.kind: 'opening'`,
`card.media.state: 'none'`, and `card.comments.state: 'unavailable'` when public coverage is not installed; a covered
empty conversation instead has an exact zero and its source witness. An empty page remains `{threads:[],next:null}`
with its required context. A concealed subject remains the ordinary 404 without the envelope. Failed final
observations return `dependency_unavailable` and preserve the input cursor for retry. A retired or cleared recorded
review citation is withheld by the existing exact citation projector; it cannot be replaced with a current score.
The controller retains derived OpenAPI/client generation and deferred independent acceptance. The Web owner still
needs the populated, empty, concealed and unavailable examples plus a phone/desktop consumer review and one real
action/recovery after installation; no rendered Web completion is claimed here.

### Cost: listSubjectThreads context

For a Global destination the authorized Board read already selects the exact
`publication_policy` row and its partition in the same repeatable-read snapshot.
Use its identity, purpose, placement and anchor for the policy source in that phase.
Initial selection and final confirmation still prepare Access independently and
compare the full policy, including the security revision and source position. A
Realm policy can cross a separate community presentation read. Keep its additional
post-presentation source check. An unavailable destination, an unavailable policy
and a denied read keep their distinct paths. The identity lookup by place and
purpose supplies no posting permission.

- Touches: selection performs one released Subject Access snapshot and a bounded Subject/place/kind prefix read in the requested order. Subject context prepares and finalizes one Semantic reference/current-label observation and, for Realm places, two separate ordinary Realm reads with Realm binding, membership/ban and native Access work. Candidate disclosure reads at most 80 raw keys until it retains 20 through native Board batches. Card composition adds the shared selected-card batch, including one bounded reaction count/viewer-slot projection, plus final source/author/reaction/action/watch observations and fresh Subject-scoped thread batches in preparation and finish; Home's bounded feed-context factory reads the exact opening post, immediate parent, identity summaries and recorded question/revision/scale/units citation, then rechecks selected thread/post/parent and owner observations with a Subject-scoped thread batch. Conversation activity selects and confirms at most 20 keys in one released read-only repeatable-read transaction per database per phase. Media presents only IDs on each available opening post, in chunks of at most 32; each media key performs exact native enumeration and two ordinary source/authority validations, including media Access, container/ancestor/Board, Realm and rights/credit checks. Each phase releases its checkout before opening a foreign home or preparing/evaluating Access; transaction controls, pool releases, nested Access executor/fence work, retries and the actual Subject, Semantic, Realm, Content, account-discovery, activity, reaction and media runner phases remain charged. Empty, denied, withheld and dependency-failure branches pay their reached work and never turn a failed observation into a successful empty result.
- Bound: raw scanning is at most 80 candidates, output and all per-card context batches are at most 20, each thread body is bounded by the native 2 MiB body admission, each opening post has at most 32 unique media IDs and the page therefore presents at most 640 media IDs through at most 20 chunks. Feed context admits at most 20 exact keys, up to three authors per key, one immediate parent preview capped at 640 bytes per key, and one exact review question per key; action references are limited to each selected thread and available opening post, with the mounted operation catalogue's existing 256-operation ceiling. Reaction rows remain at most seven count rows and one viewer slot per target. The activity batch selects no protected cohort and returns only current coverage or typed unavailable state. Retained memory includes initial/final selected entries, parsed documents, parent excerpts, author and citation intermediates, reaction/activity maps, image metadata and final serialized entries; repeated source comparisons retain bounded native bodies and JSON witnesses. Semantic redirect/history/current-term rows, label aggregation, ordinary Realm summaries, nested Access materialization and database examined history inherit their owners' physical behavior and have no claimed output-derived ceiling. No total serialized-byte or examined-work ceiling is inferred from Page20/raw80 or the per-image caps.
- Growth check: worker tests pin populated, empty, concealed, unavailable and same-cursor retry behavior on the real Kernel path. Independent native 256/1024/4096 growth, strict physical-prefix evidence, fixed selected-key/home/byte caps while each unrelated and retained-history axis grows, all-pool runner accounting, concurrent authority changes and uncertain-write/replay outcomes remain deferred to the controller's independent acceptance. The Web owner must review phone and desktop consumers and one real action/recovery using populated, empty, concealed, unavailable and revoked examples after the generated client is installed. No source review, generated declaration, or test fixture claims native, generated and rendered completion together.

The route returns a 404 for an unknown or unreadable subject. Index rows are candidates only: each candidate passes
the current thread, opening post, board, Realm and Access disclosure checks, and the final snapshot confirms that the
thread still references the subject and its board still belongs to the requested place. Hidden or stale candidates
are skipped without returning their ids. A page scans at most four times its requested limit, then returns a cursor
when more candidates may remain. Subject counts stay with semantic.
Reads of a Realm-owned board, thread or post require `realm:read` on its containing Realm at the read's authorization time. Active members of a protected Realm receive this through the `community.realm.member` group grant. Non-members and members whose leave has settled receive the same `404` as an unknown target. Public Realm reads retain their public eligibility.

Thread-page post items have three forms: `available` carries the body and digest; `erased` is a tombstone with
`removed: true`, `body: null` and `sha256: null` for both soft deletion and purge; `withheld` carries the same null
payload while retaining the post's metadata after takedown. Replies retain their parent in every form. Only the
post's author receives `restorableUntil` while restoration is possible, or `decisionId` on a withheld item. Exact
reads of withheld posts and revisions still return 404. These fields come from the existing route-bound chain
reads, including one indexed decision lookup within each post row read; page candidate and statement bounds stay unchanged.

Threads and posts can be taken down with `moderation:takedown` on the target or on its containing Realm. Realm owners and moderators carry that action for content in their own Realm; neither a parent resource nor another Realm grants it. Authorization is checked before receipt lookup, so a denied replay remains denied. Board and media takedown authorization is unchanged.

## Deletion

Published deleted posts remain in thread pages as `removed: true` with `body: null`. Their history is empty and
exact revision routes return 404 immediately. Replies retain their parent and order. Deleting the opening post
preserves the thread and replies; thread disclosure returns `title: null` until the opening post is restored.

Posts, including thread opening posts and reviews, are soft-deleted and restorable. An author uses
`DELETE /v1/posts/{id}` with an `Idempotency-Key` and the existing `post:erase` owner permission. Success and an
authorized replay return 204 with the stored session position. One tombstone records `deleted_at`, raises the post's
security revision and emits the ID-only `com.rezics.content.post.erased.v1` event. Bodies, digests and search text
remain stored but unreadable throughout the restore window.

`POST /v1/posts/{id}:restore` requires an `Idempotency-Key`, the native author and `post:erase`. Before 30 days have
elapsed it returns 204, restores the same revisions, raises the security revision and emits
`com.rezics.content.post.restored.v1` with `postId` and `securityRevision`. At the 30-day boundary, after purge starts,
or for another account it returns the same 404 as an unknown post. A review whose slot holds another live review
returns 409 `conflict`, optionally with `existingThreadId` using the same standard problem extension as creation.
After the genuine native uniqueness failure has rolled back and discovery abort has resolved,
`readCurrentRestorationConflict(deps: ContentReadDependencies, postId: string, context: ReadContext)` returns
`Promise<{ existingThreadId: string } | null>`. It reads only the original opening review's immutable author/board/subject
metadata under fresh native `post:erase` authority and restoration eligibility, then reuses `live-review-read.sql`'s
bounded author/board/subject probe. Its result is data until a fresh ordinary `readThread` with the actual request
actor and fixed deadline independently permits disclosure and matches that original identity. The existing native
source-subject guard (`prepareEditionSubject`) also checks the pinned subject before and after the thread read.
Each home is released
before foreign authority preparation; ordinary scope, subject, board, Realm, ancestor and source fences remain
in force. Hidden, revoked or disappeared destinations omit the extension; typed native unavailability can still fail
the request. Null means unknown, not absence or authority. Replies never manufacture an opening-review hint.
The HTTP route supplies its real native Access and token dependencies; consumers need no new route or claims.
Author reply candidates are rebuilt from retained creation metadata by the restored event; author thread,
board and subject thread candidates and reaction totals are retained, and current disclosure re-admits their content
at once.

The durable hourly `content.collection.hourly` sweep visits the fixed 4096 partitions, at most eight concurrently.
Media collection uses two limited index branches on each of the partition's 16 exact routes, selecting at most
3,200 candidates for a batch of at most 100. `COLLECTION_BOUNDS` records the composed ceilings: at most 300
buffered candidates, 200 sequential command phases and 100 sequential storage prefix deletions per step.
Decision: retain only the oldest batch after each route merge; this lowers the host buffer bound while preserving
selection order, expiry and claim fencing. A committed collection fence also denies first completion and receipt
replay, so neither can revive the reservation while prefix deletion is interrupted.
Each partition visits its 16 routes. `page-deleted-posts.sql` selects at most 100 expired posts per durable step through
`post_deleted_page_idx(route,deleted_at,post_id)`. Each post gets an irreversible purge fence before its revision
pages, so restore cannot race cleanup. `clearErasedPostRevisions` clears bodies, SHA-256 digests and search text together
in existing `null-erased-revisions.sql` pages of 100, releasing the connection between pages. Completion removes the
post from the partial selection index. Each revision page is a durable step whose stored output preserves the cursor
after a worker crash. A lost step retries unfinished work; a duplicate erased event before expiry or
after completion changes nothing. No available post is changed. The purge's selection has constant statements and
at most 100 rows per page; body work is linear in affected revisions, without rescanning completed posts.

Moderation `:erase` routes and account author-erasure workflows retain their immediate, irreversible cleanup.
Reaction and vote clears change an answer in its slot rather than delete a record. Reports retain identifiers and
decisions. Media and authored documents are closed behind grants and still erase immediately; soft deletion for them
is a gap. Legal holds are not implemented and remain a gap.

Media owners erase their own media with `DELETE /v1/media/{id}` and an `Idempotency-Key`. The route requires the current
media owner and denies collection-pending media; success and authorized replay return 204 with the stored session
position.

## Author items

`content.author_item` keeps candidate threads and replies on the author's route for profile reads. The
`content_author_item` effect handles thread creation, reply creation and ID-only post erasure and restoration with one
guarded command in the author's partition per event. `actorId` supplies the author and the creation event's `activityAt`
supplies its original creation time, including microseconds. Thread creation emits only `thread.created.v1`, whose
`itemId` is the opening post. The index records both the thread and opening post identities. Public reply
lists exclude the opening post using the current thread. Both discussion and review threads retain
their kind, and replies retain their containing thread. Erasure and
restoration read the retained post's author by primary key in the thread's partition and release that connection before
the author command. Missing posts and unchanged rows do nothing; receipts make committed replay inert and the source epoch
and position guard rejects stale writes. No backfill is needed.

`GET /v1/accounts/{accountId}/threads?kind=discussion|review&limit=&cursor=` returns `{ threads, next }` in
board-list summary shapes. Kind defaults to `discussion`; reviews use their own section. Threads are ordered by
creation time descending, then item id ascending. `GET /v1/accounts/{accountId}/posts?limit=&cursor=` returns
`{ posts, next }`: reply entries include `thread: { id, title }`, with a null title when thread disclosure hides it.
Opening posts belong only to the thread list. Both limits are 1–20, default 20.

Each page reads the account's public views once in its own partition before scanning candidates. The `posts` view
controls discussion threads and replies; the `reviews` view controls review threads. A private view returns an empty
page with `next: null`, except to the account itself or a viewer authorized by the existing `account:update`
presentation rule, including an organization's acting owners. The view read shares the candidate page's repeatable-read
snapshot, which commits before thread and post disclosure probes. Hiding a list does not change any item's own
visibility. Deleted, fenced and unknown accounts have private flags and empty pages.

Takedown, visibility and Realm changes are not mirrored. Index rows are candidates only: reads apply the current
thread, opening post, board, Realm and Access disclosure checks, and posts also pass their own disclosure checks.
Drafts, taken-down and erased items are omitted, including when exact reads would disclose an erased slot. An erased
opening post may still supply a reply's null thread title. Unknown, deleted and fenced accounts have empty pages from
the public-view check before any candidate scan. No membership or item count is returned.

Each page reads at most four times its limit in candidates and returns a continuation when more may remain, even
if filtering leaves the page empty. The signed keyset cursor binds account, list, thread kind, viewer and author
partition epoch. Its keyset position is also encrypted so a skipped item's identity cannot be decoded from the
continuation. Two disjoint index seeks handle timestamp ties and older rows within one combined scan budget;
there is no offset. The thread index includes kind, while a separate partial post index spans both thread kinds.
[Profile contribution Search](../search/README.md#profile-contribution-search) consumes the same exact author
keyset and tests at most 80 locators against their current Content heads before using ordinary Content disclosure.

## Sitemap feeds

`GET /v1/sitemap/threads` is the server-to-server thread sitemap feed. It returns
`{ items, next }`, with `{ id, title, lastModified }` for each thread. A hidden title is null. Web builds the
canonical URL. [Search engines and sharing](../../../../docs/seo.md#sitemaps)

The limit is 1–1,000, default 1,000. A cursor comes from the previous `next` and binds the feed, anonymous
viewer and cursor position. The feed always applies anonymous disclosure. Listed threads and their opening
posts must be published and available, under Global Context or a public Realm. Only disclosed identities
leave the reader.

The scan walks publication policies in `(route, board_id)` order and their thread keys in immutable
`(created_at, thread_id)` order. The page examines at most four candidates per requested result. It starts
additional probes only in the first half of the Access evidence window. A page at either bound can be empty
with a continuation. The next request starts after the last examined key and prepares fresh disclosure.
`lastModified` comes from the listed thread's activity timestamp.

## Reactions

### Likes and votes

Each actor has independent vote and emoji slots for each thread, post or Subject. A vote on the ordinary
reaction endpoint never changes a Like. A Like never changes the vote or Subject rating. The single
`viewerReaction` field prefers the vote when both exist. It is visible only to the acting person.

`PUT /v1/likes/{targetKind}/{id}` accepts `subject`, `thread` or `post` and a closed body with optional
`audience` (`private` by default or `public`). It sets a Like or changes the existing audience, preserving a
historical Love. `DELETE` clears only Like or Love. Both commands require `reaction:set`, the usual target
checks and a structured `Idempotency-Key`. Both return 204. A change to the audience alone has zero net
effect on counts and the [Liked Collection](../../../../docs/library/liked.md).

`GET /v1/likes` requires current owner account access. Filter by `audience` or check a single `targetId`
when opening the Like control. Supplying `accountId` instead always requests a public profile, including
for the owner. Only active, unfenced accounts with `publicViews.collections` enabled can show public
Likes. The account erasure fence also closes disclosure. Profile requests resolve targets as a guest.
Both views use current Subject summaries and current discussion or review disclosure, including exact
reply ancestry. They recheck account visibility and membership after resolving targets.

The owner partition has partial indexes on actor, reaction time and target, with and without audience.
One page seeks 20 candidates and a lookahead, newest first with target ID breaking ties. Changing
the audience keeps the reaction time. One [Resource batch](../../../../docs/architecture.md#resource-identity)
resolves the targets, including a bounded lookup of all containing Threads before exact Post disclosure.
A private, no-store response contains `entries` and a sealed `nextCursor`
bound to the account, view, audience and partition epoch. Follow the cursor even on sparse pages.
Entries contain the target kind, ID, title, containing thread where applicable and audience. Neither
votes nor reactor identities appear. Erasure deletes up to 50 slots per page. The next seek includes
the previous target ID to catch a second assignment that fell across the page boundary.

[Content's enabled choices](contract/bounds.ts) supply the thread, post and Subject set checks and the choices
in current feed advice. The client publishes this dependency-free module for Web. A choice in that list still
requires the target's own access checks. Arrow layout, Realm scoring weights and the wider stored vocabulary
have no role in granting a write. Clearing a slot does not require its old kind to be enabled.

Thread and post reaction sets and clears check current read access before consulting a receipt, even on an
exact retry. If Access denies `board:read`, `thread:read` or `post:read` in the target chain, the caller receives
`404 not_found` with `not_applied`, just like a missing target. Denial of `reaction:set` on a readable target
returns `403 forbidden`.

Reactions admit Subject, Thread and Post [Resources](../../../../docs/architecture.md#resource-identity).
Viewer reads bind both family and ID, including a mixed Thread and Post page. The actor's native key
permits a vote and an emoji slot per UUID. A set checks those two slots in the same statement and
refuses a conflicting family. A clear selects only the requested family. A Subject merge must roll
back if it cannot install the survivor's slot. Aggregate totals retain their native target-ID key.

The retained Content slot implementation understands upvote, downvote, like, love, laugh, insightful and sad.
A Subject reaction requires an admitted actor with `reaction:set` on the Global Context (route 0)
and a readable Subject at the same authorization time. After semantic setup,
`setupContent` installs this standing grant for every active account. Its independent `content.setup` installation
runs once across restarts, including after platform governance revokes the grant. Suspension ends standing for that
account. A grant on an individual subject does not authorize reactions. Unknown or unreadable subjects return not
found. A merged subject id resolves to its survivor, and the slot is written on that survivor. Subjects have no board, Realm
participation or board Access step.

The feed-local selected Subject reaction composition and its operation costs are owned by
[Feeds](../../../../docs/feeds.md#selected-subject-reaction-composition); it uses these native writers and aggregates.

Decision: already-satisfied reaction set/clear commands retain native no-effect receipts, so retrying their original key after a later choice acknowledges the original outcome without changing the newer selection or emitting an event.

Exact post GETs include the current viewer slot and projected per-kind counts through the same readers as thread
GETs, enabling a bounded point reconciliation after an uncertain reaction. This adds one actor-home slot seek and
one target-home count read (at most seven kinds) without changing native commands, the relay or ranking.

Subject reaction changes use `com.rezics.content.reaction.changed.v1` with `targetKind: subject`. The relay maintains
the existing per-kind counts and total in the subject's partition. It also maintains one `content.subject_reactor` row
per reacting account and slot in that same partition and transaction. Clearing a reaction or erasing an account removes the
reactor row through the relay.

Each target stores the latest projected kind and source watermark independently for each actor and slot, retaining a null
kind after clearing. Deltas come from that projected slot, never the event's previous kind; a late event for another
actor in the same source partition still contributes. Slot, per-partition counts, totals and subject reactor changes
commit atomically, with aggregate kinds locked in a fixed order. Replays and stale actor events change nothing.
Installation freezes native slot writers and rebuilds this derived state once, recording each source partition's
cutover. Older events are already represented, including cleared slots.

The [registered reaction effect](reaction-projection.ts) runs on the ordinary effects queue. Each original
retains its source home, workflow, receipt and cutover point read. The worker admits eight deliveries, with one
active per effect and source partition. Concurrent deliveries for the same slot, target kind and ID can gather for up
to 4 ms during those source reads. A full group starts immediately. Each source releases its checkout before
the target transaction. Failed sources reject independently. Other targets can commit in parallel.

The target transaction holds its partition active through commit. In actor ID order the highest incoming
epoch and position for each actor compete with the stored slot. Only accepted rows can change counts or Subject
membership. Each source and kind receives one signed net change, including a zero change when its watermark
advances. A missing counter starts with the newly added votes. The total for each kind receives the sum of
the **actual** counter changes and the newest accepted version for that kind. Fixed source and kind order
prevents opposing switches from taking the same aggregate locks in reverse order. A failed write rolls back
the complete target group. Each participating workflow can complete its own receipt only after commit, and a
lost acknowledgment returns through the same actor comparison. The direct log reader settles each bounded
wave before advancing its checkpoint. The actor's immediate read still comes from the native slot.

Board activity is a separate monotone value from its source watermark: a delayed post creation can advance activity
even after a revision from the same or a later envelope. Such an update retains the newer source revision and
watermark and touches only that exact board/thread candidate.

A `com.rezics.subject.merged.v1` event starts one idempotent DBOS job for the merged subject. The job reads its
`content.subject_reactor` rows in actor ID keyset order from that subject's partition, up to 100 IDs per page. For
each actor it runs one command in the actor's partition and resolves the current final survivor with `resolveSubject`
at that command's T, so a later chained merge is followed. A source slot moves with its kind and audience when the actor has no
corresponding survivor slot. The survivor wins collisions independently for votes and emoji reactions. Every slot change emits
the ordinary reaction change event; the relay updates counts and reactor rows, and the merge job never writes counts.

The last actor ID in a page is the cursor. Each page step stores its result in the DBOS job state, so a restarted job
continues after the last completed page. Re-running an uncheckpointed page is safe: an actor whose slot already moved
has no source slot and produces no second change event. A final empty cursor check follows an exact multiple of 100.

Subject reactions are stored in the reacting account's partition. `readLikedSubjectPage` lists its current subject
likes and loves in subject id order, and `readLikedMembership` checks a bounded batch of subject ids. These readers
return raw stored ids: a subject can be unreadable, terminal or not yet reconciled after a merge. Commerce's Liked
binding owns disclosure and canonical identity; these functions are internal content reads, not public reads.

`readLikedVersion` returns the actor's raw source version. Page and membership reads return that same version
alongside `subjects`, in exactly one statement on the caller's client, even for an empty page or membership batch.
The version is a native `bigint` parsed from PostgreSQL int8 text; a stored copy is its canonical decimal string.
A missing `content.reaction_liked_version` row reads as version 0, the migration baseline only. It never means
empty, complete or allowed. The version says nothing about emptiness; the page says that. A version alone is never
a permission or a completeness claim.

One reaction row trigger bumps each affected actor when its like/love subject set changes, including a change
between like and love. It runs inside the reaction transaction for every writer, including subject reaction merge
writes. Changes to subject terminal state, merge-pending identity or account state never bump: the raw set did not
change. Unrelated reactions and timestamp-only updates do not bump. Bigint overflow fails the reaction write and
rolls back its transaction.

The kernel never migrates at startup. `server.ts` and `worker.ts` start after the separate migration step, so every
snapshot a version reader opens begins after the migration committed. A snapshot begun before that commit must
never read a version: its older facts would pair with baseline 0 and look current. Before the migration the readers
fail on the missing relation; they never return 0. Trigger installation waits for open reaction writers, and applies
to statements prepared before the cutover.

No path resets, expires or garbage-collects a version. Terminal account erasure must delete the version row last,
after the account's reaction rows are gone and late writers are fenced. Erasure participant work must follow this rule;
this change adds no deletion path.

| Read               | Cost                                                                                                                                                                                               |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Liked subject page | One actor-partition statement, using the partial index for an index seek plus at most `limit + 1` index entries and heap rows: O(log n + limit), independent of other reaction kinds and accounts. |
| Liked membership   | One statement and one primary-key seek per requested id, for up to 256 ids: O(k log n).                                                                                                            |

### Cost

#### Selected report pages

- Touches: one board-candidate or exact-target index range of at most `limit + 1` raw references; at most
  `limit` current native report inspections, target disclosure and exact board-placement checks, plus the
  initial/final target authority fence. Status comes from the actual report, with no outcome projection.
- Bound: API limit 1–100 (default 20 on HTTP, Web fixed at 20); O(limit) point reads and O(limit × log R)
  indexed work, using descending or reverse ascending traversal. Filtered rows consume the same bound and
  advance the last examined position. No refill, total, private allow-bit index or whole-queue scan.
- `test/content/growth-report-candidate-queues.test.ts` grows unrelated candidates and retained history
  independently at 32, 256 and 2,048. It checks first, deep, resolved, sparse and terminal pages, initial
  denial and loss of authority before the response.

#### Subject reaction merge page

- **Touches:** At most 100 reactor IDs in the merged subject's partition; at most 100 actor commands, each with a
  constant number of statements in one actor partition; at most two reaction change events per actor.
- **Bound:** O(100) commands and rows per page; `ceil(R / 100)` actor pages for R reactors, plus an empty cursor check
  when R is an exact multiple of 100. Page work is independent of R.
- **Growth check:** `test/content/subject-reaction-merge.test.ts`, `one merge page`, at 256, 1024 and 4096 reactors on
  the merged subject. Rows and statements per page stay constant.

### Cost

#### Subject reaction slot

- Touches: account admission; one subject readability probe in the subject's partition; one slot upsert or delete in the actor's partition; at most one change event.
- Bound: constant rows and statements. Blocks O(log R) in the actor's partition.
- Growth check: `test/content/growth-reactions.test.ts`, `Subject reaction slot`, at 64, 512 and 4096 reactions on the subject.

#### Subject reaction relay

- For N concurrent eligible deliveries in one group (1–8), pay N source cutover probes and one target transaction.
  The target takes one partition lock, at most N contribution locks, up to 2N source/kind rows, seven total rows
  and N Subject memberships. It uses BEGIN, the owner check, the slot comparison, at most one aggregate write,
  at most one delete and one upsert for membership, and COMMIT. A separate target pays its own transaction.
  Durable dispatch and completion remain per original. The projection cost is O(N log R) in R reactors.
- [Native effect coverage](../../test/content/reaction-effect-batch.test.ts) verifies simultaneous delivery,
  independent targets, source cutover, failure, replay and competing receivers.
  `test/content/growth-reactions.test.ts` covers 64, 512 and 4096 reactors.

In native run `mxnx2xcr-4ef9bf7d`, eight upvotes from distinct actor homes to one Subject reached the
registered effect together. The target committed 25 rows in one transaction (eight contributions, eight
source counts, one total and eight memberships). The cold wave used 23 SQL statements, including nine
concurrent Reylo schema checks. A second DBOS wave without a start barrier also acquired one owner lock
and updated one total, using 14 statements. Serial delivery to one target used 56 statements, eight
transactions and eight total writes. Eight independent targets cost the same as serial delivery in those
units, but seven could commit while the eighth waited on an owner transfer. The counts cover the projector.
Workflow dispatch, source commands and durable receipt updates still run per original. Different arrival
times or workers can split the group and a lone delivery can pay the full 4 ms gather interval.

## Covers

Semantic cover claims through `claimMedia` delegate authority to the native cover port.
When authorization is supplied, a cover claim requires execute authorization on the subject or
`statement:propose` or `subject:create` on the Global Context, with the subject in the command partition.
Media, container and candidate retain their exact subject route binding.

A cover is a media object with purpose `cover`, named by a `schema:image` statement on its subject. One subject can have several images; the preferred-rank statement is its cover. An edition's cover belongs to the edition. A work without its own cover shows the cover of its representative edition, which the work names with one statement, so choosing a cover is one indexed read and never a scan of the work's editions. A work may name one representative edition per language; the cover then follows the same language choice as the title, so a reader never sees a title in one language over a cover chosen for another.

### Variants and metadata

Image publication decodes the original once and writes AVIF and WebP variants at fixed widths (320, 640, 960, 1280, 1920 and 2560 pixels, never enlarged; an image narrower than 320 pixels keeps its own width). The original is kept for reprocessing and never served to the public. Publication also records, on the media row:

- the original width and height, so a client knows the image's ratio before loading it;
- a placeholder: a ThumbHash of at most 32 bytes and the average colour, so the frame is painted while the image loads;
- an optional authored crop, a Media Fragments `xywh=` rectangle chosen by an editor (to remove a scan border, a store badge or a letterbox); variants are cut from the crop, and the original stays untouched;
- an optional focal point inside the crop, used when a client fits the image to a frame of another ratio.

Metadata is stripped from every variant. Variants are deterministic, so a reprocess with the same settings produces the same keys. Every image within the upload limits (20 MiB, 40 million pixels) gets variants; no valid cover is replaced by a placeholder because it is large, and no original is ever served in place of a variant.

An importer that fetches a source cover stores it through this same path, with the source's cover role mapped to `cover` (not to a gallery or screenshot role); a source record whose cover is missing or rejected leaves the subject without one, and the import report says why. A decode fault (a corrupt image or one over 40 megapixels) is reserved, uploaded, then rejected with `image-rejected`; a fault before storage is reserved, then rejected with a `source-*` code, where `source-integrity` means a byte count or digest mismatch.

### The cover summary

Every read that returns a subject for display (subject read, search hits, collection members, library entries, inverse relation pages, thread attachments) returns a cover summary with it, in the same response:

```json
{
  "media": "0192…",
  "width": 1200,
  "height": 1800,
  "placeholder": { "thumbhash": "…", "color": "#5a4632" },
  "variants": [
    { "format": "avif", "width": 320 },
    { "format": "webp", "width": 320 }
  ],
  "focalPoint": { "x": 0.5, "y": 0.5 },
  "credit": {
    "rightsHolder": "…",
    "via": { "name": "…", "url": "https://…" },
    "license": "…"
  }
}
```

or `null` when the subject has no cover the reader may see. A missing, rejected, erased, taken-down or withheld cover is `null` (or carries a `withheld` reason for suitability), never an error, so a page never fails or waits because of an image. The summary is read with the subject in the same batched read; it never costs one request per item.

The summary's width and height describe the authored crop when one exists, or the original otherwise. Its ThumbHash is base64, its colour is the stored average colour, and variant entries are ordered by ascending width. `focalPoint` is null when no focal point was authored.

### Serving

Cover variants are served by the website's media route like every other media object: each request, conditional ones included, asks content for a decision, published bytes are sent `private, no-cache` with the SHA-256 as `ETag`, and a takedown or erasure takes effect on the next request. A page with k covers therefore costs k download decisions, so a page requests only the covers it shows: previews cap their items, and covers below the first viewport load lazily. Cover summaries are resolved from the media's current state at read time, so a takedown, erasure or rights change removes the cover from every summary at once and no page links to a removed image.

### Rights

Cover import uses Global bulk-granted `importFromUrl` with bounded allowlisted fetch, redirect, time and
40-megapixel processing. The importer re-encodes through this media path and keeps unique external claims,
unresolved source IDs, unversioned SHA-256 digests, rights holder, licence and source `via`; display includes the
corresponding credit. A valid complaint uses media takedown and fences the source cover field, so a later refresh
cannot restore it.

## Document image presentations

`readDocumentMediaPresentations(deps, actor, ids, context)` in `media-presentation.ts` returns the closed
`DocumentMediaPage` (`{images}`) for one to 32 unique routed media IDs. `POST /v1/media/presentations` accepts
only `{ids: string[]}` and exposes this ordinary `media:read` operation to authenticated and anonymous readers.
It creates no resource or grants. Both successful and empty pages use `private, no-store`.

Each `DocumentImagePresentation` contains `id`, `containerId`, the current original `digest`, crop-aware `width`
and `height`, actual stored derivative `variants` with format/width/height, nullable stored `placeholder`, nullable
`focalPoint`, and native import `credit` or null. This read selects the largest actual WebP derivative, falling back
to an actual AVIF only when there is no usable WebP candidate. A single derivative is sufficient for this producer;
the list is not the potential processing ladder. It never returns originals, URLs, storage keys, uploader metadata,
document bodies or historical revisions. Consumers use the existing native media transport for the advertised slot.

After a derivative load failure, the document reader offers manual Retry only for an admitted image with actual variants; each action mounts one eager browser load at the same authorized derivative URLs, keeps the unavailable alt-text fallback and hides credit until success, and retires callbacks on attempt, ID/digest or disclosure replacement without automatic retries or metadata refills.

Enumeration is private storage fact gathering. The selected row then passes the same source/final verifier as
`downloadMedia` and `decideDownload`: ordinary media Access, available media state, permanent post claim, independent
declared container/ancestor/board gates, current Realm lifecycle and protected Realm ban checks, or the native
cover subject and source fence or Realm asset gates as appropriate. No document or paid edition grants image access.
The expected metadata and selected derivative row must match at the native source and final media anchors, including
credit, dimensions, digest and security revision. A changed or denied selection is omitted without selecting a
replacement. Missing/denied images leave no metadata in the response; typed dependency/partition/deadline errors
remain errors. Every checkout is released before a foreign anchor or Access preparation, supporting a one-slot pool.

### Cost

Let N be supplied IDs (1..32), V the actual derivative count per image (0..12, enforced by the native format/width
constraints and unique `media_variant_slot_idx`), and H the native parent chain (at most 33 posts and one thread).
There is exactly one exact `(route, media_id)` enumeration per supplied ID, examining at most one media row and V
derivative rows, and at most one native derivative authorization per image. Thus the page performs at most 32
enumerations, examines at most 384 derivative rows there, and makes at most 32 native variant checks (within the
32*12 ceiling). Its cost is `N * (one indexed media seek + indexed V derivative rows + D(H))`, where `D(H)` is the
existing bounded native download verification, including its fixed source/final exact-slot and independent parent,
board, Realm and Access anchors. There is no additional history, body or table scan, HTTP request per image,
unbounded dependency expansion, retry or refill. This read does not change image processing, 40 MP limits, imports,
collection or erasure. Focused native privacy, current-variant and schema cases live in
`test/content/media-presentation.test.ts`; existing native download/privacy suites remain applicable.

Media download eligibility callbacks carry optional Access work declarations. Captured initial rows perform pure
preparation; their original reads belong to the enclosing Source. Current board, thread and post callbacks declare
their exact primary-key probes, including the post head revision and conditional draft-author probe. Each invocation
records only its dispatched plans, keeps native row charges on empty seeks, and binds the receipt to its exact
context and result. Failure retains the complete admitted envelope. These receipts never replace the independent
current image, container, ancestor, board, Realm or source-fence authority.

Metered avatar, post-image and Realm-image callbacks use separate `read-download-media-work.sql` and
`realm-media-read-work.sql` projections. Each download point selects only its exact variant; Realm assets select
at most twelve actual slots, bounded by the native unique slot index. Work-only optional ThumbHash and colour
fields follow the generator's <=32-byte and `#rrggbb` formats. Malformed historical optional fields become null;
a signature mismatch still fails closed. Whole credit/provenance must fit the existing import envelope's
8192/65536 UTF-8 byte limits or the point returns unavailable. A captured null uses a zero SQL limit, so changed
nonnull metadata fails closed before projection; it is never treated as absent. Required rights and binding facts
are never clipped.
These are field projection contracts, not Source allowances or assumptions that historical rows passed a constraint.
The cover-only `NOT VALID` display constraint supplies no historical proof.

Post-image verification also accounts for each actual native ancestor dispatch. Its declaration uses the captured
chain (at most 33 posts and a thread); changed keys or kinds fail before an undeclared additional seek. The original
native walker still proves routes, cycles, thread binding and availability. Closed wire projection and parameter
bytes settle synchronously from the dispatched invocation; rows retain the full native plan charge, including on
empty seeks. Initial captured rows and independent outer/final reads belong to their enclosing domain owner.

Cover verification composes the existing bounded media point, the exact `semantic/subject-exists.sql` primary-key
probe (`found: 1`, including an empty seek), and the original prepared actor and anonymous subject Access checks.
`cover-prepared-access-work.ts` consumes the declared `PreparedAccessCheckWork.bound/run/actual` ABI through a
Content-local optional boundary until the original request module exports it. Only identical prepared check handles
share an invocation; an actor grant never supplies the anonymous result used for public transport cacheability.
The original `subjectReadEligibility` remains the sole Semantic resource verifier.

The pure declaration includes both complete nested producer bounds before callback IO. Their exact invocation
receipts join the media and existence work in the existing parent envelope; Content neither reserves those children
again nor subtracts cumulative ledger usage. The Accounts accounting frame owns nested native/owner settlement.
Failed or unknown execution retains the complete admitted bound. The existence probe costs one key, point and native
row, with parameter bytes plus the closed constant projection; no subject label, payload or history is selected.

Metered cover verification requires the same genuine live `AuthoritativeTime` and `AccessWorkAccounting` that were
forwarded to original subject preparation on the released pool. Each original producer must admit that preparation;
missing producers, undefined bounds, missing time/accounting or unadmitted earlier preparation refuse before callback
IO. The trusted caller port is `MediaDependencies.downloadContext: DownloadContext` for `decideDownload`, or the
existing `DownloadContext` argument for `authorizeMediaDerivative`: optional `time: AuthoritativeTime` and
`work: AccessWorkAccounting` accompany the existing deadline and route key. They are forwarded to released
preparation and the final media check. Current media-route and Collection presentation callers supply only the
deadline/route key, so their metered cover variants remain unsupported.
Initial/final media and independent tuple-fence snapshots remain at their original released homes and belong to their
enclosing Source, outside these callback receipts. Unmetered queries, native checks and cache policy retain their
existing behavior. This consumer does not establish cover, native or whole-source readiness.

## Realm presentation media

Content adopts the native Realm asset slice of the [community presentation research](../../../../docs/research/content-community-presentation-contract.md).
This section owns assets; Realm settings/revisions and presentation enrichment belong to Community and its consumers.
Board overrides, rules and member counts are outside this producer.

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

### Cost: Realm asset reservation

- Touches: current Realm parent/head/Access, one media insert, uploader initializer, receipt and existing reserved event.
- Bound: constant rows/statements, O(log R) indexed work; no account-image or revision-history search.
- Growth check: later reuse `test/content/growth-media.test.ts` with the Realm parent.

### Cost: Realm asset completion

- Touches: exact reservation/uploader, current media:complete and Realm management, one update/receipt/event.
- Bound: constant rows/statements, O(log R), existing 20 MiB byte bound; authorization repeats before replay.
- Growth check: later reuse `test/content/growth-media.test.ts` with current Realm management.

### Cost: Realm presentation claim

- Touches: authorized Realm settings head/revision, at most two exact media rows and permanent claim updates.
- Bound: O(changes log R), at most two changes in stable lock order; no history walk or reference scan.
- Growth check: later reuse `test/community/growth-realm.test.ts` with two matching assets.

### Cost: Realm image summary and download

- Touches: fixed source/final Realm/media anchors, independent host anchors and Access; at most two media and twelve derivatives each (one selected slot for bytes).
- Bound: constant rows/statements, O(log R) per exact probe, fixed anchors and no retry/discovery loop.
- Growth check: later reuse `test/content/growth-media-realm-download.test.ts` with native assets and conditional requests.

### Cost: Realm asset publication

- Touches: existing image job, one source object/media row, at most twelve derivative objects/rows.
- Bound: constant indexed statements, O(log R); existing 20 MiB and 40-million-pixel decode bounds.
- Growth check: `test/content/growth-realm-asset-publication.test.ts` captures Realm HTTP reservation and registered image-workflow completion.

### Cost: Realm asset collection and account erasure

- Touches: existing fixed collection/upload pages; each media disposition reads the exact permanent claim marker.
- Bound: O(p log R) for existing page size p; no extra owner fanout, coordinator or historical revision walk.
- Growth check: `test/content/growth-realm-asset-collection.test.ts` measures native Realm icon/banner collection and retained permanent-claim exclusion; account erasure remains `test/content/account-erasure-uploads.test.ts`.
- Fixture decision: selected Realm assets and the permanent claim use native HTTP; unrelated media and retained history are seeded outside observation, while collector pages, refusal, retry and storage effects stay inside capture.

## Zone presentation media

`zone-avatar` and `zone-header-artwork` use the shared reservation, completion and image job.
`POST /v1/zones/{id}/media` binds the media to the native Zone's exact route and ID. Reservation and completion check its current
`zone:configure` authority. The configuration command claims each newly selected available asset in the
same transaction as the new Zone head. The two selections can be cleared independently.

The media transport serves processed derivatives after checking the current slot, Zone readability and media
fences on the same route. The normal upload inventory and processing bounds apply. Public image summaries
provide dimensions and a derivative address.

## Avatars

An avatar is an image media object with purpose `avatar`. Its container and uploader are the same account,
so it lives in that account's partition. Only the admitted account using the website client may reserve and
complete it, with the same image types and upload limits as post images. The image job produces the same
variants, ThumbHash and average colour. Available avatar variants are public; originals and pending, rejected,
taken-down, erased or collection-pending avatars are never served. Owners erase avatars with the existing
`DELETE /v1/media/{id}`.

`GET /v1/media/avatar-upload-advice` (operation `media.avatar_upload_advice`) is the current authenticated
self-avatar upload observation. It requires `media:create`, rejects unknown queries, and is `private, no-store`.
The closed body is `{ viewerState: "signed_in", viewer: { accountId }, target: { containerId, purpose: "avatar" },
constraints: { mediaTypes, maxByteCount }, allowedActions }`: the target container is the viewer account, the five
native image types, `maxByteCount` 20971520, and `allowedActions` `["upload"]` or `[]`. Access evidence is prepared
before the account-home checkout; a current denial returns empty actions, while authentication, concealed or invalid
accounts, and dependency failures keep the existing read errors. The observation is not a grant: reservation and
receipt replay still run the current native command checks. No receipt or creation child is minted to read it.

Reserve an avatar with `POST /v1/media`, setting `purpose: "avatar"` and `containerId` to the authenticated
account id. Another account's container returns 404, even with a creation grant; `newThread` remains exclusive
to post images. The reservation response and `GET /v1/media/{id}` include `purpose: "avatar"` alongside the
existing reservation metadata. Complete the upload with `POST /v1/media/{id}:complete`, supplying the account
container, reservation request id, byte count and SHA-256; its response is `{ media: { id, state: "uploaded" } }`.
Post-image request and response shapes are unchanged.

Avatar reservation uses the existing media reservation work with the account in place of the thread or post
container. It adds no statement, keeps the same bound and uses the existing media reservation growth check.

Access stores the selected media id on the account and calls `checkAvatarMedia(client, mediaId, accountId)`
inside its set-avatar command. The port checks availability, purpose and container with one primary-key read
in the account's partition. `readAvatarSummaries(client, ids)` accepts 1–256 input ids, deduplicates them and
returns a map with one statement per media partition. Each available avatar has the cover summary shape with
`credit: null`. Unknown, unavailable and non-avatar IDs map to null. An account upload has no source credit.

[The slot index](../../db/content/schema.sql) and the width and format checks admit six slots per format.
A width below 320 shares the first slot with 320. The other five are 640, 960, 1280, 1920 and 2560.
With both AVIF and WebP, the ordered aggregate can consume at most 12 live variants per exact media key.
For 256 distinct eligible IDs that is 3,072 variants, including all partitions. A notification list with
50 distinct avatar IDs can supply at most 600 variants per pass. The bound assumes the native constraints.
It does not cap physical reads through dead tuples or the cost of acquiring account authority.

## Private uploader inventory

Authenticated `GET /v1/media?cursor=...` returns the current account's own bounded history. The person identity
comes only from the verified account actor. There is no account selector, organization impersonation or library
count. A successful page with no entries and `nextCursor: null` means that the current actor home has no remaining
raw locators; sparse withheld entries can produce an empty page with a next cursor. If the account home or a selected
object home is unavailable, the endpoint returns 503 rather than an empty terminal page. Responses are `private, no-store`.

The page advances over at most 20 raw `content.account_upload` media keys in UUID order, then batches the selected
objects by native partition. The native token cursor uses the installed KeyRing and Kernel clock, expires after
15 minutes, and binds account, authentication epoch, client, delegator, canonical scope set, filter, order, raw20
page size, observed uploader-home epoch and raw UUID frontier. Invalid, expired or substituted tokens and changed
home epochs return 400 before locator selection or object materialization. Sparse missing, erased-by-retention or currently withheld objects do not consume a
replacement slot; the next cursor advances over the raw page, and an operational home failure returns the same
input cursor frontier on retry. The actor-home table is the existing account-erasure locator and its registered
`content_account_upload_index` event effect remains the repair path. Browser reservation and URL import also
upsert that same locator in a separate actor-home command after the media reservation commits, so a lost HTTP
response can be replayed with the same reservation intent without making a second object.

Each visible entry contains the routed media ID, purpose, current native state, declared type/size, measured size
where present, creation and claim times, current admissible container ID/kind, collection/takedown flags and action
descriptors. Actual media type is null because the native media row stores the declared type and measured size, not
a separately sniffed type. A read action names `media.authorize_download` and only lists stored `original` or actual
variant slots; `recheckAtUse` is true because the existing transport repeats current media, container, source and
Access checks before returning any storage key. Remove names the existing `media.erase` command only when its
current owner authority is allowed. Resume appears only for live browser post-image reservations with a readable
container and creation time less than 24 hours ago, retains the original reservation and requires the original file
for the current Web transport. A rejected image stays rejected and only
offers `media.create` as its retry action with `choose-new-file` guidance. No rejection reason, reservation request
identity, storage key, signed credential, guessed URL or private imported provenance is included.

Avatar reads list only actual derivatives. Realm asset actions use the current Realm/media authority and the
actual stored derivative ladder in batches of at most two. Imported covers stay role-only in uploader history; the
inventory never exposes their source provenance or browser resume action. This page does not authorize a public
download and does not replace the document-media presentation or image transport owners. Post-image and avatar
read advice qualifies each advertised slot with the existing byte transport, including its complete current
container/board/Realm chain. Both Realm and transport advice are repeated after hydration and compared; changed
advice fails with 503 at the input frontier. A retained owner row can remain visible with no read action after
Realm access is revoked. A transport deadline fails the page rather than withholding slots as a successful result.

The factory is `readOwnMediaInventory({ pool, access, tokens, clock }, actor, { cursor? }, deadline)` in
`own-media.ts`; `mediaRoutes` receives the same injected KeyRing/clock from the production Kernel factory.
`OwnMediaInventoryPageSchema` and `OwnMediaInventoryPage` remain the closed wire contract in `schemas.ts`.
The mounted client call is `createKernelClient(origin, options).media.get({ query: { cursor } })` from `@rezics/client`
once the complete default declaration closure is generated; omit options for the first page. Keep the same input cursor on 503; 400
requires restarting the inventory, and 404 conceals an ineligible viewer. Read advice still requires calling the
existing download endpoint at use. Reservation identity and original-file recovery stay in the Web uploader.
The retained native `account:read` check and current native account state qualify the viewer before locator
selection and after hydration, including empty pages. After foreign Realm preparation, fresh native media/container
Access and exact reservation, object, parent/head and variant row episodes are observed again. Changed selected
rows, home epochs or action advice fail with 503, retaining the input frontier. These internal observations,
including transaction and reservation identities, are never serialized.

Decision: use the native 15-minute cursor lifetime and conservatively withhold browser resume at the existing
24-hour collection boundary, including the interval before the collection runner fences the object.

Decision: uploader inventory declares the ordinary `public` route exposure, with its existing secured owner authority
and `private, no-store` response policy; exposure metadata describes platform admission rather than data visibility.

Decision: qualify uploader read advice twice through the existing native byte transport and retain owner inventory
rows with null read advice when current download authority is denied.

### Cost: uploader locator maintenance

- Touches: one actor-home command, the exact account erasure fence read/lock and one idempotent insert into the existing `(route, account_id, phase, id)` primary key.
- Bound: one locator row and a fixed number of statements per reservation; indexed work is O(log U), with U the selected account's locator rows, and no source-home write or history scan.
- Growth check: `test/content/own-media-http.test.ts` proves browser locator population and exact reservation replay; `test/content/media-import-http.test.ts` proves imported cover visibility in the same history. Controller growth acceptance must add unrelated actors and the selected actor's retained lifecycle rows at 256, 1024 and 4096.

### Cost: uploader inventory page

- Touches: the Kernel pool supplies the initial viewer Access preparation, two native viewer evaluations/account reads, account-home locator/final snapshots and two rounds over H represented object partitions (H <= 20). Each object round reads the partition, exact selected media/reservation episodes, post/head-revision/thread context, at most twelve derivatives per object and native time, plus three media and up to two container Access batches. Two fresh media/container Access preparations surround foreign Realm preparation. Both advice rounds retain the existing current Realm reads and at most twenty two-image `authorizedRealmMedia` batches each. Each post-image/avatar slot also runs the existing `downloadMedia` verifier in both rounds, including media, ancestor, remote board, Realm, Access preparation/evaluation and final snapshots. Every native reader uses the same injected Kernel pool; no foreign checkout remains held by this factory.
- Bound: the local successful nonempty-page term remains `9 + 10H` SQL statements, including all BEGIN/COMMIT controls, two account reads and two time reads per represented nonempty home; empty object homes use four rather than five local statements per round. Add the full native viewer preparation/two evaluations, both media Access preparations, every media/container evaluation (including delegated authority and eligibility), twice the complete existing Realm/media advice terms and the sum of native download terms over at most 2 × 20 × 13 slot verifications. A post-image slot observes at most 33 posts and one thread per chain pass, its exact board and optional Realm; each native snapshot adds BEGIN, partition observation and COMMIT, with ROLLBACK on failure. Both raw object rounds project at most 40 media, 120 direct context and 480 derivative rows, plus 20 raw locators, two account rows and `2 + 2H` partition rows; these are logical projections, not physical-table/examined-row ceilings. Charge repeated native transport rows and Access eligibility payloads, storage keys/digests internally materialized by transport, raw locator bytes, actual account-read fields (including biography/preferences), episode text, actual derivative JSON, both retained candidate/advice copies, Realm source payloads, token work and final serialization. Each internal transport decision is discarded after its allowed bit; only variant names survive. No output count establishes examined-work or byte bounds. List transfers no object-store bytes and starts no runner; reservation locator repair, processing and collection retain their existing command/effect phases.
- Growth check: `test/content/own-media-http.test.ts` covers lifecycle/select/remove, native cursor binding/expiry/epoch rejection, fabricated actor denial, expiry before collection and collection during hydration with same-frontier retry. `test/content/own-media-read-advice.test.ts` exercises the mounted route and retained-row read advice through native Realm revocation, restoration and a concurrent change between advice rounds. Controller acceptance retains independent 256/1024/4096 unrelated-object/uploader, retired-object and lifecycle-history growth with fixed selected keys, homes and admitted bytes, strict physical-prefix and residual plans, per-pool Access/container/fence/variant work, physical rows, retained/materialized/serialized bytes, actual registered processing/collection phases, and empty/denied/stale branches.

## Source fences

The mounted `GET /v1/sourceFences:check` first prepares `source_fence:read` on the sole Global Context, then
authorizes in an independent root snapshot before reading the exact tuple in its own partition snapshot. Each
root check obtains a native read time on a released connection, passes that same live time to Access preparation
and final evaluation, and releases it in `finally`. After tuple checkout is released, the route resolves the current
actor and repeats root preparation and authorization with a fresh native time. It keeps the original Pool and
deadline throughout. No Access preparation or time acquisition occurs under a root or tuple checkout.
Missing tuples produce `fenced: false` and `securityRevision: null` only after the native exact read succeeds;
dependency failures propagate without facts or a session header. Successful responses are private, no-store and
record the tuple and final root anchors in the ordinary session header. Commands recheck fences independently.
The focused HTTP assertions cover released native time acquisition alongside the existing admitted, denied,
revoked and exact-key controls; native, browser, seed and growth acceptance run after integration.

Seed diagnosis retains the installed reader and distinguishes a source-level time-contract correction from a
runtime cause. A method, endpoint and HTTP 503 alone establish neither the RFC9457 code nor the failed phase.
For the original Imports seed request, the retained coordination description supplies only those three fields;
the named `inventory.json` and `seed.log` are no longer present in the existing walk's evidence directory.
Its problem code, request/correlation identity, operation, partition and server phase were not retained in the
available evidence. The declared operation `source_fence.read` is route metadata, not a recovered runtime trace.
Do not attribute that original failure to missing native time or report a seed pass from typing.

The existing Imports walk, through Semantic, owns recovery from its request and server diagnostics. Match a
recovered safe trace in order against initial root preparation, independent root snapshot, exact tuple snapshot
and final actor/root authorization; retain only problem code, request identity, operation, partition and phase.
Content owns any resulting route correction. The same Content, Imports and Performance walks exercise the exact
request, full seed and original fence/current Access acceptance after integration. No replacement stack is needed.
The HTTP regression requires fresh final native time after tuple commit and checks that unavailable native time,
root and tuple reads return a correlated 503 without facts or session evidence, then allow a subsequent read.

`content.source_fences` retains one stable `(route, source, external_id, field_group)` tuple independently of
subject identity. `takedownSourceFence` authorizes platform governance at the command's authoritative time before
writing only the tuple's partition. The first takedown stores that command time in `taken_down_at` and a new
route-local UUID in `takedown_id`. Takedown never reverts; repeats increase `security_revision` and preserve both
original values. While a takedown remains active, the database guard rejects partial pairs and any change to its
provenance. A reset can end the period only while clearing both provenance fields; no command does this in this scope.
Importing from a taken-down source answers HTTP 409 `conflict` to a caller holding both `source_fence:read` on the
Global Context and the creation permission; permission denial comes first.

Every `com.rezics.content.source_fence.taken_down.v1` event reads the original pair back from the row as optional
`takenDownAt` and `takedownId`. The time uses the kernel's authoritative PostgreSQL timestamp text, preserving
database precision. Rows already taken down before these fields existed keep both null and their events omit both;
neither migration nor replay derives them from a revision or delivery time. Existing v1 events remain valid.

The internal `readFences` read returns that same optional pair as `takenDownAt` and `takedownId` in its existing
partition-local statement. Legacy takedowns, standing fences and missing tuples omit both fields.

`(takedownId, takenDownAt)` identifies one takedown period; repeats within the period keep the same pair. The first
scope has no fence restore, so a period never ends and its pair never changes. Fences hide imported data and keep
it, as [Deletion](../../../../docs/deletion.md) requires. A future restore will end the period with its own event
carrying that period's `takedownId` and clear the current pair. A later takedown starts a new period with a fresh id
and time. Consumers key on `takedownId` and never assume one period per tuple.

## Authored field documents

An authored field document stores the editor's canonical document body, SPDX licence and BCP 47 language in
`content.authored_field`, beside the subject's route. Its row binds the body to the semantic subject, candidate and
revision, and records the acting account as `author_account_id`. `appendAuthoredField` requires a current execute command:
without an anchor, its authorization resource must be the subject; with an anchor, the anchor must carry the subject's
route and be declared by the command's live parent creation, without comparing the authorization resource to the subject.
The row stores the declared anchor, or null for an anchorless append. It returns the document `{ id, digest }` for semantic
to store as the statement value.
The semantic command emits `com.rezics.content.authored-field.created.v1` with the document, subject, candidate and author IDs
in the same transaction. Append also initializes the `content.authored_field.owner` Access role for the author at that
command's authorization time; it carries `document:erase`.
Documents are text-only until subject-field media claims exist; image and media nodes are refused.

### Original source history enrollment

`readAuthoredFieldHistorySource(tx, documentId)` in `authored-fields-history.ts` is an internal data port returning
the actual immutable native `{ kind: 'contribution', subjectId, candidateId, revision, documentId }`. It reads only
the exact authored row's id, subject, candidate and original revision, validates the current command home, routed
tuple and positive safe revision, and includes retained erased metadata. It reads no body, author or private profile.
It grants no permission. Missing metadata returns `null`, which is never historical completeness or no-copies evidence;
row retention follows Content's existing owner policy, with no historical UUID or body search.

Semantic owns the outer native command containing `appendAuthoredField`. It collects all actual new, old and current
contribution references from its native source snapshots and the returned append `id`, then calls
`declareCommandRecordSources(tx, sources)` exactly once before any native history serialization. The helper is optional
when Semantic already has the actual tuple. Append retains exactly `{ id, digest }`, its direct SQL and owner grants;
neither append nor nested purge hooks declare sources. A command copying more than 16 distinct sources needs resolution
by Semantic and Accounts; callers must never truncate references or raise the shared limit silently.

Content's standalone `eraseAuthoredField` owns its own declaration. After current `document:erase` admission and an
exact native author check, it obtains that document's original metadata and declares the single source before mutation
or serialization. Permanent command-kind ID 2000 binds `content.authored_field.erase` to the native shared-history sink.
Its author association is separate from the automatic verified actor/principal/human/delegate associations supplied by
Access. The actual serializers enroll the generated receipt and outbox locators; the public result and event gain no proof
property. Replay uses the existing authorized receipt path; an unchanged tombstone rolls back the entire attempt.

Source declarations associate ownership only: they confer no source validity, disclosure or maintenance authority,
historical completeness or erasure acknowledgement. Old or foreign custody, active work and other resource coverage
remain partial and unknown. Other Content post, thread, media and lifecycle records are not contribution/Context/Zone
sources; a referenced Context or invented semantic candidate cannot enroll them.

Cost per operation:

- **Touches:** The helper reads one exact metadata point in the current home. Standalone erase also probes the exact
  author key, declares one source and one author's receipt/event scope, then performs the existing exact erase and
  native receipt/outbox writes with their generated locator associations.
- **Bound:** Fixed keys and statements; at most one metadata row and one source, with indexed O(log R) work as unrelated
  rows grow. No source/history scan, body read, cross-home query or dependency fanout.
- **Growth check:** Existing `test/content/authored-fields.test.ts` covers the authored primary-key population;
  `test/content/authored-fields-history.test.ts` adds focused original-tuple and outer-declaration controls. No new
  growth campaign or complete custody claim is made.

### Reads and author erasure

Decision: author-erasure receipt evidence uses `nativeReceiptKeyCandidates` with the original command kind,
account principal and raw key; every caller-owned workflow and growth pool retains the same dedicated fixture
ring as initiation. Receipt-free fixture transaction wrappers explicitly bind that ring before invoking native
receipt readers; pool configuration alone does not bind a wrapper. Point erasure keeps discovery receipt preflight
and actual-command scope currentness in separate native transactions. SQL observations retain the exact driver text;
expectations for Reylo `.run()` use its Standard Query text, including dispatch comments. Tests assert one scope
observation in each phase, the original receipt operands, exact committed receipts and bounded cleanup; fixture
repairs alone establish no production erasure defect.

After the logical decisions, `erasure-workflow.ts` cleans only the committed
prefix. Each revision page and each revision's owned media still have separate
native commands, immutable receipt keys and events. One registered step can
now checkpoint up to 32 of those commands. It stops at the post-page boundary
or immediately before a purge. The next post, revision cursor, remaining
revision IDs and pending purge identities are the only continuation data.
No cleanup cursor admits a new logical decision. Each storage purge still has
its own checkpoint and a fenced result remains a failure.

Between commands check the active step signals and the exact workflow's
pending status. A retry can replay the attempted prefix from the durable
command receipts. It checkpoints that prefix before spending a new command's
retry allowance. The SDK patch marker preserves the function IDs of running
executions that already entered cleanup. Charge every replay and status read.
The [execution model](../../../../docs/development/performance/launch-costs.md#an-author-removes-their-own-posts)
separates the per-step limit from the remaining whole-operation retention risk.

Authenticated `GET /v1/threads/{id}` adds the private optional envelope field
`authorErasure: { authorId: string, mayErase: boolean }`. Anonymous reads omit it. The acting account supplies
`authorId`; no request selector, displayed post, ownership flag or Global staff role supplies this admission.
Reaction-count privacy still withholds reactor identities; it does not treat that viewer `authorId` as a leak.
`test/content/reaction-counts-http.test.ts` drops only that field before scanning for other accounts, and its
post-page count growth uses cost-folded capture so Access nested plan notices stay inside the 32MiB telemetry cap.
`author-erasure-admission.ts` reuses `read-first-erasure-post.sql`'s two same-thread/same-author indexed prefix
seeks, then current native Access `post:erase` on the actual first selected post. It binds native read time,
clock, deadline and account lifetime, releasing each connection before consulting an independent anchor.
No selected post or an actual permission denial yields false. Unavailable/deadline failures propagate as 503.

The ordinary thread and its complete containing chain must be readable before selection. `reads.ts` retains the
original observations and Access checks across admission and repeats final thread/container disclosure afterwards;
a removed, hidden or changed container cannot disclose either body or admission. Missing and invisible remain
identical 404. The response exposes no selected post ID, authored bytes, upper tuple or count through admission.
This presentation value grants no command capability: the existing author-scope POST and every workflow step
continue to check their own current authority.

- **Touches:** Ordinary thread/container disclosure, at most two indexed author-prefix seeks and Access on one
  selected post, followed by the same final disclosure; fixed response fields, zero writes/receipts/effects/workflows.
- **Bound:** O(log R) index work at fixed chain/membership bounds, constant rows and statements independent of
  author history. Original physical erasure bounds remain unchanged.
- **Growth check:** `test/content/author-erasure-admission-http.test.ts` grows two histories by 4, 16 and 64 replies
  over an unrelated population of 256 authored Posts. Keep the actor and opening fixed and verify the latest
  endpoint at each scale. Charge the whole native read including Access.

`readAuthoredField` is a low-level exact storage read that includes erased tombstones and must never serve as a public
handler. Disclosure follows the current semantic candidate, as it does for imported documents; a document ID by itself
does not authorize disclosure.

`eraseAuthoredField` requires account admission and `document:erase` on the document at the command's authorization time.
Decision: authored-field mutation preserves Access's current-account `AuthenticationError` for suspended actors before
target concealment; missing and non-author document targets still answer not found.
It runs in the document's partition, clears the body and marks the row erased, while retaining its identity and digest.
Only the author receives this owner permission. A repeat succeeds without another erased event. Moderation is separate:
moderators end a harmful field's disclosure with native candidate hide or takedown, so its body is no longer served.

`GET /v1/documents/{id}` serves an authored field document only while its stored semantic candidate is disclosed and
the subject passes the current `subject:read` check. Its response identifies `origin: account`, the author account and
the document licence. Erased authored documents, like missing or undisclosed documents, answer not found. The matching
`DELETE /v1/documents/{id}` requires an `Idempotency-Key` and the author's `document:erase` permission; a successful
deletion and authorized replay return 204 with the stored session position.

### Ordinary record physical purge

`purgeAuthoredFieldForDeletedRecord(tx, authority)` is the adopted internal Content port for ordinary deleted
semantic records. It consumes the same opaque `RecordPurgeAuthority` as shared-history minimization, from
`semantic/record-purge-authority.ts`. Content itself calls `lockRecordPurgeAuthoritySource` inside the current
source command. A structural payload, serialized authority, author identity, account deletion time or
`document:erase` permission cannot authorize this maintenance operation.

Semantic owns issuance and the native lifecycle lock: the real committed deletion, original tuple, generation,
source version and deletion transaction, its thirty-day deadline, and current hold, takedown and restoration
state at the current command T. Its source lock and progress must serialize hold, restore and generation
changes, including refusal of ordinary restoration after expiry or irreversible purge. Takedown alone is not
ordinary deletion. Content never reads Semantic lifecycle SQL or infers eligibility from an earlier issuance.
Until Semantic supplies the native issuer, reader and lock, those original-module functions throw unavailable;
the declarations alone confer no permission and this hook cannot purge through that seam.

After that native lock, Content locks exactly one routed `authored_field` and compares its stored subject,
candidate and revision. It clears physical `body` bytes and sets `availability = erased`, preserving the original
digest, licence, language and reference skeleton. `authored_field_purge` records the exact source binding and
deletion generation in that same transaction, alongside the source owner's progress. A pre-existing author or
account tombstone also needs that live source validation and binding; its absence of bytes alone is no completion
evidence. Existing author erasure and account erasure semantics are unchanged.

`null` means ineligible source or no exact binding and authorizes no custody acknowledgement. `already-purged`
requires the exact native tombstone, physical NULL bytes and the verified source generation; a mismatched stored
generation or source binding returns no completion. `purged` requires the physical transition and binding in this
transaction. Rollback loses both Content changes; source exceptions, dependency failures and unknown outcomes
propagate. This is Content body custody only: shared-history copies, receiving custody and consumer closure belong
to their owners. Neither return state claims global cleanup. The writer rejects image and media nodes, so this port
has no attached-media acknowledgement; future media support needs an actual Content custody source.

Cost per operation:

- **Touches:** Semantic's exact native source lock; one exact authored row lock and one exact optional custody
  binding read; at most one body transition and one binding insert in that source home.
- **Bound:** Fixed keys, rows and statements; O(log R) indexed work as unrelated records grow. No source-history
  walk, JSON scan, foreign-home SQL or cross-home transaction.
- **Growth check:** The existing `test/content/authored-fields.test.ts` “authored document append and read”
  covers the authored primary-key population. The purge adds one primary-key binding lookup and insert.
  `test/content/authored-field-retention.test.ts` supplies focused custody controls, not a new growth campaign
  or proof that the still-unavailable native source lifecycle has landed.

## Media claims

Before a discussion thread exists, `POST /v1/media` accepts `newThread: { boardId, idempotencyKey }` for its
opening image. The credential needs the `media:create` scope. Reservation and replay use current
`thread:create` authority on that discussion Board, including its visibility and Realm participation checks.
Each reservation records that Board and the future thread identity derived from the authenticated account and
thread key. The initial claim requires the same Board, thread and uploader. For a pending reservation created before
the Board column existed, the claim checks the original keyed reservation receipt and write basis against the exact
Board and thread key. A successful claim records that Board in the same transaction. Existing post claims can still
be revised.

Decision: `mediaParentSnapshot` races checkout, transaction and partition reads, callbacks and cleanup against the
original request deadline. A late checkout dispatches no SQL; expiry skips queued rollback and discards the client.
Successful read-only repeatable-read snapshots still commit against the same current-disclosure checks.

Decision: the supported local site reads the native worker's file store through a private loopback object port,
using the existing uploader-bound site writer and current download admission. Its focused transport acceptance
checks external credentials, keys, byte limits, ranges and deletion of the exact failed original; the native media
outcomes retain lifecycle, claim, disclosure, collection and growth acceptance.
The site's explicit local origin and secret bindings replace its development R2 binding together; otherwise
Worker configuration retains R2. This ensures native processing and browser transport address the same store.
Native receiving keeps parent/Board statement getters, one-client routing assertions and committed linked
fixtures. The mounted website scope probe follows the installed Progress action `progress_session:update`
while retaining media completion and post creation assertions.

Decision: moderation fixtures begin with a reserved imported cover and use the native importer and image job to
reach available with generated display metadata and variants; exact media takedown retains appeal evidence, while
the source-cover fence remains a separate command with its own security revision and replay.

Post-image download and document media presentation inherit the permanent
`claimed_item_id` post's current disclosure chain, including its reservation
container, board and Realm. A claim must still belong to that container's chain;
its current post admission cannot be replaced by the reservation thread's public
visibility. Reservations without an item binding keep their container prerequisite.
The exact item binding is included in source/final media signatures and the bounded
Access work projection. No membership, grant or claim producer is duplicated.

Document media pages recheck their selected exact media and current parent/Realm
admission after selection, omitting withdrawn members without refill. Each page
still accepts at most 32 IDs and each chain at most 33 posts plus its thread;
the second round adds O(ids × H) indexed point work and scans no unrelated media.
The page and download routes retain their existing cache policy and read authority;
Realm participation is not substituted for Realm reading.

A post image belongs to the first post that claims it; that post's later revisions may name it again, any other reference is `media_unavailable`, and erasing the post erases it.

A malformed media ID list is a 400 `invalid_request`. Any well-formed reference that cannot be claimed returns the same 409 `media_unavailable` response, whether its ID is unknown, belongs to another route, container or uploader, or its media is reserved, uploaded, rejected, erased or claimed by another post. This response does not identify which case applied; uploaders can read their own media state through the media routes. A 422 `idempotency_conflict` is reserved for reusing an idempotency key with a different request.

### Knowledge destinations

Knowledge images use the ordinary measured reservation, completion, processing, variants, moderation and object
transport with `purpose: knowledge-image` and an existing owned document as `containerId`. Reservation and
completion recheck current account update authority and native document ancestry. Saving a revision calls
`claimKnowledgeMedia` after its head and placement exist, binding at most 32 available uploader-owned images to
the exact immutable revision's managed membership. The document is the permanent container; no Post identity
or second Media grant writer is introduced. A different document cannot acquire those images.

`@rezics/definitions/knowledge-media` owns managed locators and exact source coordinates. A bare
`rezics-media:<id>` is an authored own-claim reference. A contextual locator carries representation, document,
revision, raw `sourceSha256`, and an exact publication ID for public material. Copying contextual media creates
no new ownership or claim. Opaque HTTP/signed locators are not native managed references.

Derivative requests require exact Knowledge context in ordinary Media presentation and download calls. Public
source checks use anonymous Subject admission even for an authenticated owner; private source checks require
current owner/account admission. Both recheck source metadata, revision membership, raw source digest and current
Media availability before and after selection, without loading bodies or crossing anchors while a checkout is
held. Unclaimed originals retain only the uploader's current private document prerequisite. Every byte request,
including conditional/range/HEAD requests at the website port, obtains the native decision again. Cache policy
remains private, and an image ID or copied context never grants global blob access.

Publication atomically calls `publishKnowledgeMedia` for the selected revision and marks only its managed images
with the native lifecycle generation. This marker is retention evidence, never a read grant. Account upload
erasure retains a Knowledge image only when current source retention permits that same generation; private and
never-selected uploads follow ordinary erasure and object deletion. Withdrawal and trash retire the generation
without enumerating media. Claimed identities stay permanent through erasure, and collection remains the ordinary
Media worker's responsibility.

Cost: each revision/publication touches at most 32 exact image keys. Exact source selection and Media slot reads
are indexed points; Knowledge owns its bounded ancestry and selected Subject references. Foreign Subject reads
are prepared and released independently. Each presentation still takes at most 32 IDs, with initial/final source
and native Media observations and no refill or history scan. Native processing, access, erasure and whole-call
growth qualification are required after source integration.

## Account erasure

The content participant closes an account-local locator fence before its first page. Each effect that writes
`author_item`, `report_reporter`, `party_locator` or `account_upload` locks that fence in the same transaction. A
locator committed before closure is visible to later pages; an effect arriving after closure writes no locator,
records an Access late item, applies the same disposition and resolves the late item only after that disposition
commits. The participant processes at most 50 keys per page and never holds a connection across partitions.
Locator effects add one locked point read, or one insert for the account's first locator; closing the fence is one
account-partition statement.

Pending pages enqueue their existing successor with its delay in the governance queue. A retained moderation
statement schedules its purge the same way using the earliest remaining expiry. This releases the running
workflow's place while keeping the work durable. Repeated handoffs retain the first scheduled time for the
same workflow ID. Each purge checks the owner clock again before clearing statements.

The retention inventory is:

| Store                                                   | Erasure disposition                                                                                                                                                         | Retained data and purpose                                                                                                             | Trigger                                                        |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `content.post` and `content.revision`                   | Erase every available post not both available and published; clear its title when it opens a thread. Erase every non-head revision body and search text for retained posts. | A published, available post, its current revision and author id remain public; Accounts renders the author as `{ id, state, kind }`.  | Authored-items page under the closed fence.                    |
| `content.thread`                                        | Clear the title and review-live state when its opening post is erased.                                                                                                      | A thread whose opening post remains published and available is retained with that post.                                               | Authored-items page under the closed fence.                    |
| `content.media` and stored objects                      | Erase uploader media not attached to retained public content and delete every stored object before removing its upload locator.                                             | Media on an available, published post stays with that post; a permanent native Realm claim stays with its Realm revisions.            | Uploads page; object deletion is the delivery proof.           |
| Authored fields                                         | Clear body and mark erased unless the anonymous reader is served the field.                                                                                                 | Fields served to anonymous readers remain as public contributions.                                                                    | Uploads page.                                                  |
| `content.report`                                        | Clear reporter identity and evidence text; keep the report and its decision.                                                                                                | No account attribution or evidence text is retained.                                                                                  | Reporter-locator page.                                         |
| `content.moderation_decision`                           | Clear the decider. Clear statements outside the exception window.                                                                                                           | Statements of reasons from the previous 183 days remain for the affected person's complaint and are purged at each decision's expiry. | Moderation-locator page and expiry purge.                      |
| `content.account_erasure_statement`                     | Delete the expiry key after the statement purge.                                                                                                                            | Only the decision id, owner route and exact expiry are held to schedule that purge; the row is deleted at expiry.                     | Retained statement disposition, including late fenced effects. |
| `content.operation`                                     | Clear every party field naming the account after its workflow is terminal.                                                                                                  | No account party attribution remains.                                                                                                 | Party-locator page.                                            |
| `content.reaction` and `content.reaction_liked_version` | Delete the account's reaction rows first; delete its exact source-version row only after the indexed reaction existence probe is empty.                                     | No reaction or source version remains after terminal erasure.                                                                         | Reactions page under the closed fence.                         |

One content acknowledgement covers authored items, uploads, reactions, reports and moderation records. `none` means
every bounded phase found no data; otherwise it is `erased`. A recent moderation statement adds the single
`content.moderation_decision.statement` exception with the complaint purpose and exact expiry. Retained statements
move from the party locator to `content.account_erasure_statement`, an account-partition expiry key that also handles
late effects without recreating an erasure locator. The participant proves its author, report, party, reaction and
source-version seeks empty, verifies remaining upload entries are retained public media, permanent Realm assets or fields, then acknowledges.
One phase step adds constant progress reads and writes beyond the phase's own work; retaining a statement adds one
account-partition expiry-key write.

### Knowledge phase and existing development data

The Content participant advances `authored → manuscripts → knowledge → uploads`. Knowledge runs one account-home native
command per participant step, under the original committed Access erasure and the current phase, cursor and step.
Each call examines at most 100 candidate keys and has a 120-second command deadline. Its native hook commits eligible selected
publications as de-identified licensed contributions before removing private ancestry, working titles, unselected
revisions and account links. That disposition belongs to Knowledge; the participant does not duplicate it.
The same command marks `content_found` when the hook reports real data. The existing global progress CAS persists
the returned cursor and pending state. A pending page stays in Knowledge, delays, then advances through a new
participant step and receipt on every retry; pending never proves completion. Only a nonpending exhausted page
advances to uploads. The existing final proof and single Content acknowledgement follow all these phases.
Permanent permitted public contributions are not an expiring Access retention exception; the existing finite
moderation-statement exception and its expiry purge remain separate.

Before resuming existing development data, the deployment owner stops and drains old Content erasure workers.
The phase migration admits the new phase without rewriting progress or acknowledgements. This requires one
bounded catchup under the existing erasure authority, not a live compatibility adapter:

1. Keyset-page at most 100 existing progress/erasure identities by `(route,account_id)`, retaining their original
   barrier version/time, step, phase and cursor in a temporary operator journal. Rows at slow-mode or authored
   reach Knowledge normally. Rows at uploads or later, including complete, need the one-time native hook catchup.
2. For each such account, call the same native Knowledge hook in account-home platform command transactions,
   proving the original Access barrier each time, with at most 100 rows and the same deadline. Record each
   receipt, returned cursor, found and pending result in the journal. Replays reuse that attempt's receipt;
   a new attempt has a new key. Retention/private cleanup must commit before recording page completion.
3. Continue from the hook's validated cursor. Pending holds keep that account stopped until a later bounded
   attempt resolves them. Exhaustion is established only by `next=null` with no pending result. Preserve this
   catchup evidence separately; an older immutable Content acknowledgement does not certify the new cleanup.
4. Before restarting current workers, normalize only the inventoried phase/cursor to the current native shape
   while workers remain stopped. Valid uploads/later cursors and their steps stay unchanged after catchup;
   a legacy or invalid cursor requires an explicit owner-reviewed conversion under the original barrier,
   never reinterpretation as a Knowledge cursor. Completed rows remain complete and their Access acknowledgement
   is untouched. Resume only accounts whose catchup and cursor normalization are complete.

Runtime accepts only current phase/cursor shapes. It carries no legacy resume envelope, persistent catchup engine
or automatic reopening of completed acknowledgements. The operator journal proves this one deployment repair;
it is not an erasure acknowledgement or a new product store.

### Delivery

The `delivery` participant covers media storage and the media service. Media responses are `private, no-cache` and
make a content decision on every request, so no shared cache holds a platform copy; browser caches are outside the
platform's custody. `content.account_upload` is the storage-deletion proof: an erased media locator remains until
`purgeObject` returns, including for already-erased media and late uploads. Delivery acknowledges `none` when no
media locator was found and `erased` after every erased media object's stored prefix is deleted. Retained public
media and permanently claimed Realm assets keep their objects. The uploads page touches at most 50 locators; each already-erased media key adds one
idempotent prefix delete, plus one acknowledgement command per account.

## Cost

Decision: media growth cleanup clears disposable fixture rows but preserves committed partition tails. Setup reads
`core.partition.position` and seeds the next outbox-backed population after that tail; cleanup asserts that every
partition tail is unchanged, keeping samples isolated without rewinding activated partitions.

Decision: the board-sort growth fixture seeds Content separately and each Access relation through the existing
bounded producer, keeping the 500-row batches relation-local and deferring analysis to `checkGrowth`; original
populations, routes and schema triggers stay in force.

| Operation                                                                     | Touches                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Bound                                                                                                                                                                                                                                                                                                                                                                                | Growth check                                                                                                                                                                                                                                                                 |
| ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Viewer actions                                                                | One batch read per Content type, at most 100 IDs; source/ancestor rows share the thread partition, containers use separate full keys. At most one source, container and edition-evidence statement per selected type, no bytes or history enumeration.                                                                                                                                                                                                                  | Constant statements: owner preparation ≤6; at most 33 post formula pages + four container/thread pages + 100 subject-type pages, each ≤2 statements: ≤283 additional statements per type. Chain ≤33 posts per reference (3,300 total), ≤100 boards/Realms/creators/subjects and two ban identities. Existing shared endpoint bounds and 64-action/256-binding caps remain unchanged. | `test/content/viewer-actions.test.ts`                                                                                                                                                                                                                                        |
| Account authored-items erasure                                                | At most 50 `author_item` keys; one item-partition disposition per key and at most 100 older revisions per step.                                                                                                                                                                                                                                                                                                                                                         | Linear rows/statements in fixed page and revision bounds; O(k log P) blocks.                                                                                                                                                                                                                                                                                                         | `test/content/account-erasure-authored.test.ts`: “an account erasure page stays within its bound as other authors' items grow”                                                                                                                                               |
| Account upload erasure                                                        | At most 50 `account_upload` keys; media, stored-prefix and authored-field dispositions.                                                                                                                                                                                                                                                                                                                                                                                 | Linear rows/statements in the page; O(k log M) blocks.                                                                                                                                                                                                                                                                                                                               | `test/content/account-erasure-uploads.test.ts`: “upload erasure stays bounded as other accounts' uploads grow”                                                                                                                                                               |
| Account reaction and report erasure                                           | At most 50 actor-leading reaction or reporter-locator keys; reaction source-version deletion follows an empty reaction probe.                                                                                                                                                                                                                                                                                                                                           | Linear rows/statements in the page plus constant exact-key cleanup; O(k log N) blocks.                                                                                                                                                                                                                                                                                               | `test/content/account-erasure.test.ts`: terminal reaction source-version cleanup                                                                                                                                                                                             |
| Account moderation erasure                                                    | At most 50 party-locator keys and one owner-partition disposition per key; retained statements add one account-partition expiry-key write.                                                                                                                                                                                                                                                                                                                              | Linear rows/statements in the page; O(k log N) blocks.                                                                                                                                                                                                                                                                                                                               | `test/content/account-erasure.test.ts`: moderator statement retention and expiry                                                                                                                                                                                             |
| Content erasure participant                                                   | One progress row read/write per step, fence closure, final existence probes and one participant acknowledgement.                                                                                                                                                                                                                                                                                                                                                        | Constant work beyond each phase's own bound; total work linear in the account's content.                                                                                                                                                                                                                                                                                             | `test/content/account-erasure.test.ts`: content participant outcomes and tombstone replay                                                                                                                                                                                    |
| Delivery erasure acknowledgement                                              | Upload page's at most 50 media keys; one idempotent object-prefix deletion for each erased media and one acknowledgement.                                                                                                                                                                                                                                                                                                                                               | Linear rows and statements in the page; O(k log M) blocks.                                                                                                                                                                                                                                                                                                                           | `test/content/delivery-erasure.test.ts`: delivery waits for stored-object deletion                                                                                                                                                                                           |
| Authored document append/read                                                 | Validate/hash <= 2 MiB; append one field and event; exact-key read.                                                                                                                                                                                                                                                                                                                                                                                                     | Constant rows/statements; logarithmic blocks in documents.                                                                                                                                                                                                                                                                                                                           | `test/content/authored-fields.test.ts`: “authored document append and read”                                                                                                                                                                                                  |
| Authored document erasure                                                     | Account admission, `document:erase` Access, one exact tombstone and first-transition event.                                                                                                                                                                                                                                                                                                                                                                             | Constant rows/statements; logarithmic blocks plus Access and command.                                                                                                                                                                                                                                                                                                                | `test/content/authored-field-erasure.test.ts`: “authored document erasure”                                                                                                                                                                                                   |
| Authored document HTTP read                                                   | Initial/final imported/authored probes, prepared Access recheck and candidate disclosure.                                                                                                                                                                                                                                                                                                                                                                               | Constant rows/statements independent of documents.                                                                                                                                                                                                                                                                                                                                   | `test/content/authored-document-http.test.ts`: “authored document read”                                                                                                                                                                                                      |
| Document read                                                                 | Bounded candidate tuples and selected body; Accounts formula and exact tuple probes.                                                                                                                                                                                                                                                                                                                                                                                    | Constant candidate rows/statements; logarithmic blocks in indexed history.                                                                                                                                                                                                                                                                                                           | `test/content/document-http.test.ts`: “checkGrowth includes actual Accounts formula and constant exact document candidate and tuple probes”                                                                                                                                  |
| Avatar summaries                                                              | One statement per media partition; media row and variants per ID, n <= 256.                                                                                                                                                                                                                                                                                                                                                                                             | Linear rows in n; fixed statements per partition, independent of media history.                                                                                                                                                                                                                                                                                                      | `test/content/avatar-media.test.ts`: “avatar summaries”                                                                                                                                                                                                                      |
| Avatar check                                                                  | One media primary-key read in account partition.                                                                                                                                                                                                                                                                                                                                                                                                                        | Constant rows/statements; logarithmic blocks.                                                                                                                                                                                                                                                                                                                                        | `test/content/avatar-media.test.ts`: “avatar check”                                                                                                                                                                                                                          |
| Author item index                                                             | Guarded upsert/delete per event; erasure reads post and thread anchor; command event.                                                                                                                                                                                                                                                                                                                                                                                   | Constant rows/statements; logarithmic blocks in index history.                                                                                                                                                                                                                                                                                                                       | `test/content/author-item-index.test.ts`: “author item index”                                                                                                                                                                                                                |
| Author thread page                                                            | Public-view point read, <= 4L author-index candidates and thread/board disclosure probes.                                                                                                                                                                                                                                                                                                                                                                               | Linear rows/statements in L, L <= 20; logarithmic blocks and independent of account item history.                                                                                                                                                                                                                                                                                    | `test/content/author-item-reads.test.ts`: “author thread page”                                                                                                                                                                                                               |
| Author post page                                                              | Public-view point read, <= 4L author-index candidates and post/thread disclosure probes.                                                                                                                                                                                                                                                                                                                                                                                | Linear rows/statements in L, L <= 20; logarithmic blocks and independent of account item history.                                                                                                                                                                                                                                                                                    | `test/content/author-item-reads.test.ts`: “author post page”                                                                                                                                                                                                                 |
| Board projection source effect (`board-projection.ts:createBoardEffect`)      | Validate the source envelope and watermark; read the source thread/post/revision/activity snapshot, then run the idempotent destination command/upsert.                                                                                                                                                                                                                                                                                                                 | Constant rows/statements for the fixed event and source page; logarithmic indexed blocks; constant request/response bytes.                                                                                                                                                                                                                                                           | `test/content/board-read-growth.test.ts`: “Board projection stays within its bound as T grows”                                                                                                                                                                               |
| Board projection candidate upsert (`board-projection.ts:applyBoardCandidate`) | Trusted candidate update through the shared destination upsert and command, plus a fixed eight-entry descending page in the same capture; no source read, Access decision, or Semantic read.                                                                                                                                                                                                                                                                            | Constant rows/statements for a fixed candidate and page; logarithmic indexed blocks; constant request/response bytes.                                                                                                                                                                                                                                                                | `test/content/board-projection.test.ts`: “checkGrowth proves the declared three-scale machine-independent bound”                                                                                                                                                             |
| Board candidate page, descending (`board-projection.ts:readBoardCandidates`)  | Keyset-read at most d created-at candidates; candidate identities carry no disclosure authority.                                                                                                                                                                                                                                                                                                                                                                        | Constant rows/statements and logarithmic blocks at fixed d.                                                                                                                                                                                                                                                                                                                          | `test/content/board-read-growth.test.ts`: “Board candidate page stays within its bound as d grows”                                                                                                                                                                           |
| Board candidate page, ascending (`board-projection.ts:pageBoardCandidates`)   | Ascending keyset rewrite plus the oldest `listBoardThreads` route; fixed selected cursor neighbourhood.                                                                                                                                                                                                                                                                                                                                                                 | Constant rows/statements and logarithmic blocks at fixed d and selected page.                                                                                                                                                                                                                                                                                                        | `test/content/board-read-growth.test.ts`: “Ascending board candidates and the oldest listing stay within their bound as candidates grow”                                                                                                                                     |
| Board ordered thread pages (`boards.ts:listBoardThreads`)                     | Newest/oldest use the created-at keyset; active/hot use the separate rank keyset. Preserve every candidate scanned, selection round, removed row and final disclosure.                                                                                                                                                                                                                                                                                                  | At most 43 data statements per database: 26 + E outside a Realm, 30 + E on a public Realm board, or 32 + E on a non-public Realm board; E <= 6. Raw rows are C_rows + S_rows + F_rows + P_rows + B_rows below; indexed blocks logarithmic.                                                                                                                                           | `test/content/growth-board-sorts.test.ts`: “board pages under newest, oldest, active and hot, with their disclosure passes, stay within the written bound as threads, boards and hidden candidates grow”                                                                     |
| Board rank refresh (`board-ranking.ts`)                                       | Lock <= 500 candidates; per-partition totals/Realm weights, then batch update.                                                                                                                                                                                                                                                                                                                                                                                          | Linear B rows with logarithmic blocks in R, <= 2B + 2 statements (B <= 500); independent of reactions/thread.                                                                                                                                                                                                                                                                        | `test/content/board-hot-refresh.test.ts`: “one refresh batch stays within its bound as candidates and reactions grow”                                                                                                                                                        |
| Collection selection                                                          | Select eligible media through bounded indexed page, limit 100.                                                                                                                                                                                                                                                                                                                                                                                                          | Constant rows/statements for fixed page; logarithmic blocks in media history.                                                                                                                                                                                                                                                                                                        | `test/content/growth-media.test.ts`: “Collection selection stays within its bound as P grows”                                                                                                                                                                                |
| Collection per object                                                         | Read and update one selected object and bounded state.                                                                                                                                                                                                                                                                                                                                                                                                                  | Constant rows/statements; logarithmic blocks in uploader history.                                                                                                                                                                                                                                                                                                                    | `test/content/growth-media.test.ts`: “Collection per object stays within its bound as u grows”                                                                                                                                                                               |
| Cover reference read/claim                                                    | Exact media probes and bounded cover-reference writes.                                                                                                                                                                                                                                                                                                                                                                                                                  | Constant rows/statements; logarithmic blocks in uploader history.                                                                                                                                                                                                                                                                                                                    | `test/content/growth-media.test.ts`: “Cover reference read and claim stays within its bound as u grows”                                                                                                                                                                      |
| Thread creation with first post                                               | Validate bounded board/Realm ancestry; insert thread/post/revision/indexes, Access and command.                                                                                                                                                                                                                                                                                                                                                                         | Constant rows/statements; logarithmic blocks in indexed history.                                                                                                                                                                                                                                                                                                                     | `test/content/thread-outcomes.test.ts`: “checkGrowth proves the declared three-scale machine-independent bound”                                                                                                                                                              |
| Review creation                                                               | Board validation; thread/post/revision writes, live-review probe, Access and command; one point read only on conflict.                                                                                                                                                                                                                                                                                                                                                  | Constant rows/statements; logarithmic blocks in author's reviews; success independent of board review count.                                                                                                                                                                                                                                                                         | `test/content/growth-threads.test.ts`: “Review creation stays within its bound as the reviews board grows”; `test/content/review-conflict-http.test.ts` pins success and conflict statements.                                                                                |
| Reply                                                                         | Validate <= 32 parent posts and bounded ancestry; insert post/revision/indexes.                                                                                                                                                                                                                                                                                                                                                                                         | Constant rows/statements; logarithmic blocks, independent of post count.                                                                                                                                                                                                                                                                                                             | `test/content/growth-threads.test.ts`: “Reply stays within its bound as p grows”                                                                                                                                                                                             |
| Post edit                                                                     | Read target/head and bounded chain; insert revision and update head.                                                                                                                                                                                                                                                                                                                                                                                                    | Constant rows/statements; logarithmic blocks, independent of revision history.                                                                                                                                                                                                                                                                                                       | `test/content/growth-threads.test.ts`: “Post edit (new revision) stays within its bound as r grows”                                                                                                                                                                          |
| Thread read                                                                   | Exact thread/board and bounded disclosure; +1 board-home snapshot, Access and current Realm ban key; no history walk.                                                                                                                                                                                                                                                                                                                                                   | Constant rows/statements; logarithmic blocks.                                                                                                                                                                                                                                                                                                                                        | `test/content/growth-threads.test.ts`: “Thread read stays within its bound as T grows”                                                                                                                                                                                       |
| Post read                                                                     | Exact post/head and bounded disclosure; +1 board-home snapshot, Access and current Realm ban key; bounded body.                                                                                                                                                                                                                                                                                                                                                         | Constant rows/statements; logarithmic blocks.                                                                                                                                                                                                                                                                                                                                        | `test/content/growth-threads.test.ts`: “Post read stays within its bound as T grows”                                                                                                                                                                                         |
| Revision read                                                                 | Exact revision key and bounded chain; +1 board-home snapshot, Access and current Realm ban key; no history walk.                                                                                                                                                                                                                                                                                                                                                        | Constant rows/statements; logarithmic blocks, independent of revision history.                                                                                                                                                                                                                                                                                                       | `test/content/growth-threads.test.ts`: “Revision read stays within its bound as T grows”                                                                                                                                                                                     |
| Post keyset page                                                              | <= s + 1 identities (s <= 200), bounded disclosure; public page <= 100.                                                                                                                                                                                                                                                                                                                                                                                                 | Linear rows in fixed s; constant statements, logarithmic blocks; no older-history walk.                                                                                                                                                                                                                                                                                              | `test/content/growth-threads.test.ts`: “Post keyset page stays within its bound as p grows”                                                                                                                                                                                  |
| Revision keyset page                                                          | <= s + 1 identities (s <= 200); full enumeration costs O(r) across pages.                                                                                                                                                                                                                                                                                                                                                                                               | Linear rows in fixed s; constant statements, logarithmic blocks.                                                                                                                                                                                                                                                                                                                     | `test/content/growth-threads.test.ts`: “Revision keyset page stays within its bound as r grows”                                                                                                                                                                              |
| Public board point read (`reads.ts:readBoard`)                                | Exact public Board key, current public eligibility and disclosure state.                                                                                                                                                                                                                                                                                                                                                                                                | Constant rows/statements; logarithmic blocks in thread history.                                                                                                                                                                                                                                                                                                                      | `test/content/growth-threads.test.ts`: “Public board read stays within its bound as T grows”                                                                                                                                                                                 |
| Subject thread page                                                           | Bounded subject-thread index page and candidate disclosure.                                                                                                                                                                                                                                                                                                                                                                                                             | Linear rows in fixed page size; constant statements and logarithmic blocks.                                                                                                                                                                                                                                                                                                          | `test/content/growth-subject-threads.test.ts`: “subject thread page stays within its bound as the subject thread index grows”                                                                                                                                                |
| Subject thread index projection                                               | Write one subject-thread index entry per thread event.                                                                                                                                                                                                                                                                                                                                                                                                                  | Constant rows/statements; logarithmic blocks as other threads grow.                                                                                                                                                                                                                                                                                                                  | `test/content/subject-thread-index.test.ts`: “indexing one thread has constant rows and statements and logarithmic blocks as other threads grow”                                                                                                                             |
| Author erasure request                                                        | Admission snapshot, provenance and operation row; command and workflow binding.                                                                                                                                                                                                                                                                                                                                                                                         | Constant rows/statements; logarithmic blocks.                                                                                                                                                                                                                                                                                                                                        | `test/content/erasure-initiation-provenance.test.ts`: “initiation keeps its wire, admission and one-attempt cost; the growth check holds at three scales”                                                                                                                    |
| Author erasure binding/status                                                 | Point-read/write workflow identity and operation status.                                                                                                                                                                                                                                                                                                                                                                                                                | Constant rows/statements; logarithmic blocks.                                                                                                                                                                                                                                                                                                                                        | `test/content/growth-lifecycle.test.ts`: “Author erasure binding and status stays within its bound as P grows”                                                                                                                                                               |
| Native author erasure                                                         | Fixed posts/revisions/media page and operation/initiator reads; count only page revision identities.                                                                                                                                                                                                                                                                                                                                                                    | Constant rows/statements per page; linear rows in affected k revisions; logarithmic blocks.                                                                                                                                                                                                                                                                                          | `test/content/erasure-workflow.test.ts`: “native content erasure pages”; “affected erasure revisions”; “native logical author page”                                                                                                                                          |
| Author post deletion/restore/cleanup                                          | One tombstone command; clear revisions in bounded pages, only affected keys. Delete and restore each raise one security revision and emit one event; restore reclaims one review slot without enumerating revisions. Cleanup starts after the restore window or an immediate moderation/account purge.                                                                                                                                                                  | Constant rows/statements per command/page; linear in affected revisions across pages.                                                                                                                                                                                                                                                                                                | `test/content/author-post-delete.test.ts`: “delete is one bounded tombstone and cleanup runs in bounded pages as posts and revisions grow” `test/content/post-soft-deletion.test.ts`: “post delete and restore stay bounded”, scales [64, 256, 1024].                        |
| Thread/post takedown                                                          | Read/write target/security revision and bounded projection; command event.                                                                                                                                                                                                                                                                                                                                                                                              | Constant rows/statements; logarithmic blocks.                                                                                                                                                                                                                                                                                                                                        | `test/content/moderation-http.test.ts`: “checkGrowth proves the declared three-scale machine-independent bound”                                                                                                                                                              |
| Report storage                                                                | Insert one report and its event through the report-home command.                                                                                                                                                                                                                                                                                                                                                                                                        | Constant rows/statements; logarithmic blocks in report and command history.                                                                                                                                                                                                                                                                                                          | `test/content/reports.test.ts`: “checkGrowth proves the declared three-scale machine-independent bound”                                                                                                                                                                      |
| Report read and target listing                                                | Owner read checks the exact report reference, native `account:read` on the reporter's account, the exact report record and current owner/authority again. Moderators retain the target Access check. Listing uses the target-index keyset page and selected report rows, bounded by the fixed page limit.                                                                                                                                                               | Constant rows/statements for a point read; linear rows in page limit for listing; logarithmic blocks in indexed history.                                                                                                                                                                                                                                                             | `test/content/reports.test.ts`: “checkGrowth proves the declared three-scale machine-independent bound”                                                                                                                                                                      |
| Report inspection HTTP admission                                              | Authenticate and read the target partition, Access grant and report state for each inspection request.                                                                                                                                                                                                                                                                                                                                                                  | Constant rows/statements; logarithmic blocks in grant and report history.                                                                                                                                                                                                                                                                                                            | `test/content/reports-http.test.ts`: “checkGrowth proves constant report HTTP work with unrelated and hot-partition growth at three scales”                                                                                                                                  |
| Report effect projection                                                      | Read one committed report source reference and run one target-partition reverse-index command.                                                                                                                                                                                                                                                                                                                                                                          | Constant rows/statements per report event; logarithmic blocks in source and target histories.                                                                                                                                                                                                                                                                                        | `test/content/growth-report-effect.test.ts` covers projection and replay for a thread with source and reverse-index histories at 32, 256 and 2,048.                                                                                                                          |
| Thread/post reaction slot                                                     | Actor-target slot read/update and command; post targets add bounded ancestry. Current check measures thread set at 64/512/4096.                                                                                                                                                                                                                                                                                                                                         | Constant rows/statements, logarithmic blocks for measured set branch; known defect, owner fix pending for clear/post branches.                                                                                                                                                                                                                                                       | `test/content/growth-reactions.test.ts`: “Reaction slot”                                                                                                                                                                                                                     |
| Subject reaction slot                                                         | Global `reaction:set` key probe and actor-subject slot read/update; current slot check measures set only.                                                                                                                                                                                                                                                                                                                                                               | Constant rows/statements; logarithmic blocks in Global grants for set; clear bound pending.                                                                                                                                                                                                                                                                                          | `test/content/growth-reactions.test.ts`: “Subject reaction slot”; `test/content/subject-reaction-standing.test.ts`: “a subject reaction's Global standing probe stays within its bound as Global grants to other accounts grow”                                              |
| Reaction count aggregation                                                    | Apply fixed event changes to totals and relay projections.                                                                                                                                                                                                                                                                                                                                                                                                              | Constant rows/statements for fixed changes; logarithmic blocks.                                                                                                                                                                                                                                                                                                                      | `test/content/reaction-projection.test.ts`: “aggregation cost is O(changes) as reactions and targets grow”                                                                                                                                                                   |
| Reaction count read                                                           | `reaction-projection.readReactionCounts` reads <= 7 totals/target; page <= 7L rows per partition for L targets.                                                                                                                                                                                                                                                                                                                                                         | Linear rows in fixed L; constant statements per partition, independent of contributors.                                                                                                                                                                                                                                                                                              | `test/content/subject-reactions-http.test.ts`: “subject reaction read”                                                                                                                                                                                                       |
| Report outcome                                                                | Per page, at most 100 reports by an index range on `report_target`, with one notice each. Dismiss is one report row, one authorization check and one notice.                                                                                                                                                                                                                                                                                                            | Amortized one resolution per report.                                                                                                                                                                                                                                                                                                                                                 | Reports per target at scales [64, 256, 1024], with constant rows per page.                                                                                                                                                                                                   |
| Subject reaction count batch                                                  | One keyed page statement for <= 100 IDs; <= 7 totals/ID.                                                                                                                                                                                                                                                                                                                                                                                                                | O(n) rows, n <= 100; one statement for the page, independent of reactors.                                                                                                                                                                                                                                                                                                            | `test/content/subject-reactions-http.test.ts`: “batched subject reaction counts”                                                                                                                                                                                             |
| Subject own reaction read                                                     | Subject visibility/redirect/Access then caller-home slot read; no reactor scan.                                                                                                                                                                                                                                                                                                                                                                                         | Constant rows/statements at fixed target; logarithmic blocks.                                                                                                                                                                                                                                                                                                                        | `test/content/subject-reactions-http.test.ts`: “subject own reaction read”                                                                                                                                                                                                   |
| Liked version write                                                           | Reaction statement: at most two actor primary-key upserts of `content.reaction_liked_version` for eligible changes; otherwise only the trigger predicate.                                                                                                                                                                                                                                                                                                               | Constant rows; statements unchanged (trigger work is inside the write); logarithmic blocks in versions per partition.                                                                                                                                                                                                                                                                | `test/content/growth-reactions.test.ts`: “Subject reaction slot”, at 64, 512 and 4096, unchanged.                                                                                                                                                                            |
| Liked version read                                                            | One primary-key read in the actor's partition, joined in page and membership statements.                                                                                                                                                                                                                                                                                                                                                                                | Constant rows and one statement; logarithmic blocks.                                                                                                                                                                                                                                                                                                                                 | `test/content/liked-read.test.ts`: raw primitive check at 0, 1,000 and 10,000 other reactions.                                                                                                                                                                               |
| Subject reaction merge                                                        | Process one page of source slots and update target slots/count events.                                                                                                                                                                                                                                                                                                                                                                                                  | Constant rows/statements per fixed page; linear in changed slots across pages.                                                                                                                                                                                                                                                                                                       | `test/content/subject-reaction-merge.test.ts`: “one merge page”                                                                                                                                                                                                              |
| Media reserve                                                                 | Validate bounded ancestry; read/write reservation/object keys, Access and command.                                                                                                                                                                                                                                                                                                                                                                                      | Constant rows/statements; logarithmic blocks in uploader history.                                                                                                                                                                                                                                                                                                                    | `test/content/growth-media.test.ts`: “Media reserve stays within its bound as u grows”                                                                                                                                                                                       |
| Media complete                                                                | Read reservation and write completion state for one upload.                                                                                                                                                                                                                                                                                                                                                                                                             | Constant rows/statements; logarithmic blocks in uploader history.                                                                                                                                                                                                                                                                                                                    | `test/content/growth-media.test.ts`: “Media complete stays within its bound as u grows”                                                                                                                                                                                      |
| Media reservation/state reads                                                 | Exact reservation/state/fence key probes.                                                                                                                                                                                                                                                                                                                                                                                                                               | Constant rows/statements; logarithmic blocks in uploader history.                                                                                                                                                                                                                                                                                                                    | `test/content/growth-media.test.ts`: “Media reservation and state reads stays within its bound as u grows”                                                                                                                                                                   |
| Post media claim                                                              | Read bounded post/revision ancestry and claim one media object.                                                                                                                                                                                                                                                                                                                                                                                                         | Constant rows/statements; logarithmic blocks in revision history.                                                                                                                                                                                                                                                                                                                    | `test/content/growth-media.test.ts`: “Post media claim stays within its bound as r grows”                                                                                                                                                                                    |
| Image publication                                                             | Read bounded job/object state and publish at most twelve variants.                                                                                                                                                                                                                                                                                                                                                                                                      | Constant rows/statements for fixed input; logarithmic blocks in uploader history.                                                                                                                                                                                                                                                                                                    | `test/content/growth-media.test.ts`: “Image publication stays within its bound as u grows”                                                                                                                                                                                   |
| URL reservation                                                               | Validate one cover source and prepare both authorities. Check the current fence, container and reservation and commit one Media grant set, receipt and event.                                                                                                                                                                                                                                                                                                           | Fixed SQL rows and statements for fixed inputs and grant set. Logarithmic block target as unrelated history grows. Charge the mounted ownership record, current status and worker separately.                                                                                                                                                                                        | `test/content/growth-lifecycle.test.ts` — URL reservation stays within its bound as T grows                                                                                                                                                                                  |
| URL status                                                                    | Read one authorized reservation on its home. Check uploader, purpose, lifecycle and provenance and then the current source fence on its own home.                                                                                                                                                                                                                                                                                                                       | Fixed SQL rows and statements per poll. Logarithmic block target as unrelated history grows. Include this observation on reservation replay.                                                                                                                                                                                                                                         | `test/content/growth-lifecycle.test.ts` — URL status stays within its bound as T grows                                                                                                                                                                                       |
| Imported image processing                                                     | Read source fence then checkout selected media; publish bounded variants.                                                                                                                                                                                                                                                                                                                                                                                               | Constant rows/statements; logarithmic blocks in uploader history.                                                                                                                                                                                                                                                                                                                    | `test/content/growth-media.test.ts`: “Imported image processing stays within its bound as u grows”                                                                                                                                                                           |
| Imported document append/read                                                 | Append/read exact imported-field key with bounded metadata.                                                                                                                                                                                                                                                                                                                                                                                                             | Constant rows/statements; logarithmic blocks in partition history.                                                                                                                                                                                                                                                                                                                   | `test/content/growth-lifecycle.test.ts`: “Imported document append and read stays within its bound as P grows”                                                                                                                                                               |
| Source fence check                                                            | Read fixed source-fence keys for requested page.                                                                                                                                                                                                                                                                                                                                                                                                                        | Constant rows/statements; logarithmic blocks.                                                                                                                                                                                                                                                                                                                                        | `test/content/growth-media.test.ts`: “Source fence check stays within its bound as P grows”                                                                                                                                                                                  |
| Source fence takedown                                                         | Update one fence and emit one command event.                                                                                                                                                                                                                                                                                                                                                                                                                            | Constant rows/statements; logarithmic blocks.                                                                                                                                                                                                                                                                                                                                        | `test/content/growth-lifecycle.test.ts`: “Source fence takedown stays within its bound as T grows”                                                                                                                                                                           |
| Media takedown                                                                | Read/update selected moderation state by exact keys.                                                                                                                                                                                                                                                                                                                                                                                                                    | Constant rows/statements; logarithmic blocks in media history.                                                                                                                                                                                                                                                                                                                       | `test/content/media-moderation.test.ts`: “checkGrowth with actual formula across three informative scales and no content sequential scan”                                                                                                                                    |
| Standalone media erasure                                                      | Tombstone selected media and emit media-erased event.                                                                                                                                                                                                                                                                                                                                                                                                                   | Constant rows/statements; logarithmic blocks.                                                                                                                                                                                                                                                                                                                                        | `test/content/growth-media-erase.test.ts`: “Erase media stays within its bound as M grows”                                                                                                                                                                                   |
| Media download decision                                                       | Validate exact original/variant and recheck current post/container chain and board. A Realm board adds three `realm-read.sql` probes: initial eligibility, final native eligibility and final signature check. Each seeks at most one Realm identity and its exact head revision. Protected Realms add two `ban-current.sql` seeks, each matching at most one current ban row; the last Realm snapshot also adds one authoritative-time and one partition-anchor query. | Constant extra statements/rows for H<=34 and two fixed native Access preparations/formulas; O(H log R) blocks over Realm, grant and ban indexes, using the request's fixed deadline.                                                                                                                                                                                                 | `test/content/media-http.test.ts`: “checkGrowth proves the declared three-scale machine-independent bound”; `test/content/growth-media-realm-download.test.ts`: “Native Realm media download cost stays bounded with unrelated Realm, ban, grant, media and receipt history” |
| Committed media purge                                                         | Read partition/media keys, delete only committed erased prefix; R2 listing/key quotas apply.                                                                                                                                                                                                                                                                                                                                                                            | Constant SQL rows/statements; logarithmic blocks; R2 <= 10,000 pages and 100,000 keys.                                                                                                                                                                                                                                                                                               | `test/content/growth-lifecycle.test.ts`: “Committed media purge stays within its bound as T grows”                                                                                                                                                                           |
| Durable content work                                                          | Enqueue/status and registered steps; collection check includes actual Delta linearity.                                                                                                                                                                                                                                                                                                                                                                                  | Constant rows/statements for fixed payload/page; linear only in changed collection objects.                                                                                                                                                                                                                                                                                          | `test/content/work.test.ts`: “checkGrowth proves bounded real collection SQL with same-partition distractors at three scales”                                                                                                                                                |
| Source fence HTTP routes                                                      | Validate two independent roots, tuple-home snapshot and final authentication.                                                                                                                                                                                                                                                                                                                                                                                           | Constant rows/statements for fixed ancestry; logarithmic blocks in same-source partition rows.                                                                                                                                                                                                                                                                                       | `test/content/source-fence-http.test.ts`: “checkGrowth keeps actual HTTP authorization and exact tuple cost bounded amid same-source partition rows”                                                                                                                         |
| Deleted post purge                                                            | One deletion-time index range selects <=100 unfinished expired posts, then existing revision-index pages of <=100 with exact post fences. Completion excludes the post from the selection index.                                                                                                                                                                                                                                                                        | Constant statements/rows per selection and revision page; total work linear in deleted posts and their revisions.                                                                                                                                                                                                                                                                    | `test/content/post-soft-deletion.test.ts`: `deleted post purge selection stays bounded`, scales 64, 256, 1024.                                                                                                                                                               |

Decision: Board point and Realm-board directory snapshots carry the visit deadline through checkout, BEGIN, read, COMMIT and cleanup; expired or uncertain native work discards the checkout without queueing rollback. Board projection reads accept a caller deadline, while effects retain their existing invocation contract. Deadline transitions are pinned by `test/content/board-read-connection.test.ts`.

### Publication thread page raw-work units

For `GET /v1/publication-places/{placeId}/threads?kind=discussion|review`, let `Q` be the maximum candidate identity window (200 on continuation; the
opening request has 21 ordinary candidates), `s` the requested page limit (at most 100), and `P` the initial pin
cohort (at most 5, and zero on continuation). Candidate selection may use two snapshots, but they partition the
window: one identity is selected at most once. The final disclosure rechecks at most `s + 1` ordinary entries;
an initial page separately selects and discloses at most `P` pins.

The complete raw row ceiling is the sum of five disjoint stage totals: `C_rows` for the created-at or rank range;
`S_rows` for the one or two candidate-selection batches over at most `Q` identities; `F_rows` for final disclosure
of at most `s + 1` ordinary entries; `P_rows` for selection and final disclosure of at most `2P` pin references;
and `B_rows` for fixed Board, pin-revision, Realm and prepared Access observations/rechecks. Each total is the sum
of PostgreSQL plan rows plus rows removed by filters/rechecks multiplied by actual loops, across every statement
and every reached nested Access operation. Indexed blocks grow logarithmically in indexed relation sizes. The
check retains each stage's row evidence, statement count, buffer blocks and request/response bytes; control and
catalog statements and any independent background statements/rows/blocks/bytes remain separately visible.
Hidden, query-mismatched, erased, withheld, pinned and discarded candidates already examined remain charged.
Output length or terminal deduplication never reduces these raw units.

Newest and oldest traverse the created-at keyset in opposite directions. Active and hot use their distinct rank
keysets. The producer checks the current publication policy and Realm, and applies current Thread, Post and
revision disclosure. The HTTP wrapper resolves one exact place and purpose before using that producer. Protected
Realm membership and ban checks apply before serialization.

Content setup writes one installation marker and one Global `reaction:set` grant once. The Global grant growth
check uses scales [256, 1024, 4096] with the series rule.

### Scheduled board rank refresh

Every ten minutes UTC, `content.board-rank.refresh` checks the configured homes in windows of at most 128.
Each durable selection step gets a fresh Content clock reading and a 30-second wall-clock budget. It records
the elected homes in request order. Recovery reuses that list. The workflow patch preserves the original
eight-home step sequence for sweeps already in progress. Each new sweep starts at the beginning, including
after a missed tick. The schedule has no automatic backfill.

One read joins only consecutive requested homes into route ranges. Within each range it seeks the first
nonzero rank in `board_thread_rank_refresh_idx`, ordered by route and then oldest refresh time. A fresh first
row rules out that route. A row last refreshed at least ten minutes ago elects the entire home. The next seek
starts after that route or elected home. For H homes in R disjoint ranges this takes at most 16H + R index
seeks, including one possible empty tail per range. The bound counts logical probes. Each probe can incur
index traversal and heap visibility work.

The selection grants no locks. Up to eight elected owners run concurrently. Each checks its own current time
and eligibility again in a separate read-committed transaction, locking at most 500 candidates with
`FOR UPDATE SKIP LOCKED`. A concurrent refresh can leave zero rows to update. Locked or newly due rows remain
eligible for later sweeps.

For the default 4,096 consecutive homes and D elected owners, one successful sweep uses 32 + D Content pool
checkouts before retries. With no active ranks, each window needs one seek and the sweep uses 32 checkouts
instead of 4,096, a 128-fold reduction. With every home due the selection adds 32 reads. These counts exclude
DBOS bookkeeping. `test/content/board-rank-partition.test.ts` covers gaps, the inclusive cutoff and lock
recovery. `test/content/board-hot-refresh.test.ts` checks the index probes against a dense fresh route.

The same check measures a fresh 500-row batch at 128,000, 512,000 and 2,048,000 background candidates.
Each candidate has its own Realm, revision, policy, thread entry and reaction total. The private growth database
uses ordinary triggers for every due batch and the first 32 background rows of each scale. Two disposable
admin connections initialize the remaining background rows in sets, including the seven related membership,
follow, discovery and moderation rows per candidate. Replica mode on those connections bypasses row triggers
and foreign keys during setup. Every write count is checked and both ends of each lane verify persisted
identity links. The connections are destroyed before restoring the shared counters and checking them against
the ordinary slice. Population setup has a cumulative 300-second guard. The original 180 seconds still cover
the rest of the series, including vacuum, analysis, warm-ups, retries, measurement and cleanup.

### Board pins

#### Selected pin advice

- **Touches:** Three released Board/Realm native snapshots, fresh read-decision preparations and two precise
  curation preparations/evaluations; each snapshot reads one Board generation; the two authority snapshots also read the indexed current pin prefix
  of at most five. The final snapshot also point-reads at most 26 selected/Board partition fences. Two selected disclosure rounds use exact Board, Realm, thread, opening and revision keys through
  the existing native Accounts/Access/Realm/Subject and account-standing owners. Their pools, runner work,
  preparations, controls, evaluations and both disclosure observations remain part of the operation's cost.
- **Bound:** Raw selection S <= 25 before all I/O; no candidate scan, history traversal, refill or pin census.
  At most 50 thread/opening/revision materializations across the two rounds. Ordinary disclosure can load a 2 MiB
  opening per selected row per round; these discarded raw bodies, parse copies, native parent/eligibility bodies and
  Access work must still be charged. Retained advice contains at most 25 compact source witnesses, two five-pin
  prefixes and 25 output rows; no body is copied into advice. Each output UUID is 36 ASCII bytes, the revision at
  most 19 digits and each action at most five characters: the closed response fits 16 KiB before serialization.
  Final byte validation is an invariant in addition to these upstream bounds.
- **Growth check:** Composition tests cover fixed selection, full capacity, hidden-pin non-disclosure and source,
  parent, generation, revocation and home changes. Independent native threads, pin/history, revisions and nested
  Access/Accounts/Realm/Subject populations at 256/1024/4096, including actual indexed prefixes/rows/blocks,
  authentication, every pool/runner, raw bytes, copies and serialization, remain deferred to native journey work.

#### Pin and unpin

- **Touches:** One board row lock, one target and at most five current pin rows; at most six projection writes and
  one counter update, plus the existing command receipt, Access and registered event envelope.
- **Bound:** Constant rows/statements; indexed board and slot probes grow logarithmically. No thread enumeration,
  rank refresh or history reconstruction. True no-ops leave the pin counter unchanged.
- **Growth check:** Structural fixed-key/slot bound; focused capacity/concurrency outcomes in
  `test/content/board-pin-http.test.ts`. Broader growth verification is deferred.

#### Initial section and ordinary continuation

- **Touches** — The candidate snapshot reads at most five pins through the slot index. Each publication policy
  read also supplies the pin revision. After disclosure, a fresh board and Realm snapshot confirms the revision
  and home epoch. Initial pages disclose at most five pin candidates and continuations disclose none. Ordinary
  work retains its fixed 200-candidate, two-round limit and exact sort key.
- **Bound:** Constant rows/statements beyond existing disclosure/Access costs, logarithmic indexed probes; no
  pinned-content cache, unlimited refill or other index. Cursors carry one encrypted key and authenticate one counter.
- **Growth check:** Structural fixed-window bound; focused sparse continuation beyond 200 raw rows and four-sort
  traversal in `test/content/board-pin-http.test.ts`. Broader growth verification is deferred.

### Mention notices

Reply and mention delivery check both the current post and the exact revision that triggered the notice.
An edit cannot make a withheld first publication eligible again. For each otherwise readable recipient,
probe that revision once using the routed post and thread. A public-only restriction requires an independent
post grant and a second revision probe after the permission read. Hard restrictions and erased revisions
suppress delivery. No extra revision body is fetched. These checks do not modify earlier deliveries.

- **Touches:** One thread-route first-revision body read (at most 2 MiB), one independent board point read, and, for up to ten recipients, one preference check, one current Access read check and one notice row.
- **Bound:** Constant source rows and statements plus a bounded board point and bounded thread/board/Realm read checks per recipient; logarithmic blocks in their indexed histories.
- **Growth check:** `test/content/growth-mention-notices.test.ts`; mention nodes per post at scales [16, 64, 256], with at most ten notices and constant database rows beyond ten. `test/content/mention-notices.test.ts` proves native first-publication delivery when board and thread routes differ.

### Cost: notification inbox projection

- Touches: One recipient index range of C = 4 × limit <= 200 raw notice rows, one seen-frontier lookup and up to C exact acknowledgement probes. Initial list selection uses the recipient prefix; resumed selection uses a direct `(created_at, notice_id)` tuple seek. Disclosure is dispatched for every fetched candidate before the output loop stops, including candidates beyond its cursor frontier. D distinct post/thread refs are grouped by native partition and chunks of 100; G is the board-ref count. Each chunk runs two fresh current-witness rounds. A round issues P post-depth reads (P <= 33), one thread-header read, Hb board-home reads, Hr Realm-home reads, one initial partition batch, E optional extra partition batches (E is 0 or 1), and two transaction controls. Author decisions run three snapshots per notice; reporter outcomes run two report-reference snapshots, two reporter account:read proofs and at most one post-to-thread locator per post report. Current actor labels use two Accounts identity passes grouped by H routes and up to two profile point reads per listed actor. The viewer's active account/session check runs before and after hydration.
- Bound: With D post/thread refs, G board refs, M author decisions, R reporter outcomes and B = Σ ceil(D_partition / 100) + Σ ceil(G_partition / 100), the two rounds issue `2 × Σ_chunks(P + 1 + Hb + Hr + 1 + E + 2)` local source/header/partition statements. The +2 is the round's controls; with P <= 33 and up to 100 board and Realm homes, a coarse round has 236 data statements plus two controls. The `72D + 4G` target-header rows are a logical projection, not a physical-table bound: post-header reads join the head revision and optional current moderation decision, and plans must include joined rows, misses and rejected candidates. Stable author proofs cost 15 local SQL statements each before nested authority, plus up to two resolver account snapshots for a resolved appeal; a race can dispatch another moderator snapshot and Access preparation. Stable reporter proofs cost 16–20 local SQL statements each before two nested Access preparations. Duplicate notices still dispatch duplicate proofs. Each round freshly prepares board, Realm, ban, thread and post Access decisions, including eligibility callees; board-only context evaluates `board:read` twice. Actor work is at most `2H + 2U` queries and `4U` logical rows for U <= 50; that is up to 200 queries/rows at 50 actors, and profile source bytes include biography, links, avatar metadata and public views later dropped by the wrapper. Include both viewer points, failure branches, cursor/token work, serialization and retained copies, and every participating pool and runner. No full post-body read occurs; revision metadata is not zero. The current and resumed tuple plans still require controller acceptance.
- Growth check: `test/content/growth-notice-inbox.test.ts` covers 256/1024/4096 unrelated Inbox rows, an independently routed post and summary truncation. `test/content/notice-inbox-unread-prefix.test.ts` grows same-recipient acknowledged and seen prefixes at a fixed visible result. `test/content/notice-inbox-http.test.ts` covers target withholding, retry continuity and current actor/context output. Strict initial/resumed prefix plans and full three-scale captures remain controller-deferred.

### Cost: current-visible unread summary

The unread summary retains up to 201 unacknowledged notices after the current bulk-seen tuple. The 201st notice makes disclosure coverage incomplete even if its target is hidden.

- One statement reads the recipient's seen frontier and ordered notice range in the same PostgreSQL snapshot. The frontier branch seeks strictly after the native timestamp and notice ID, preserving microseconds. A missing frontier selects the first recipient key. Each examined key has an exact acknowledgement probe. Individually acknowledged keys can add index visits before the 201st unacknowledged notice.
- At most 200 candidates enter the list's source, target, current-disclosure and Access checks. The summary omits actor hydration. The visible count is `min(visible, 100)`. Complete coverage with 101–200 visible notices has `basis=current-visible-unread` and `capped=true`. Incomplete coverage has `basis=current-visible-lower-bound` and `capped=true`, including when the visible count is zero.
- Growth check: `test/content/notice-inbox-unread-prefix.test.ts` holds one disclosed unread result while same-recipient acknowledged and seen prefixes grow from 256 to 4096. `test/content/growth-notice-inbox.test.ts` covers unrelated Inbox growth and exact, capped and incomplete-coverage results. `test/content/notice-inbox-http.test.ts` proves hidden raw rows do not inflate the visible summary. Three-scale and strict-plan evidence remains deferred to controller acceptance.

### Cost: exact one-notice acknowledgement

- Touches: Current `account:read` and account-state/fence check before every attempt; one exact recipient-owned notice point locked `FOR SHARE` and one `notice_ack` primary-key insert with `ON CONFLICT DO NOTHING`; notice retention cascades the acknowledgement.
- Bound: Fixed route admission and current authorization, then four local statements on success: BEGIN, the locked notice read, the acknowledgement insert, and COMMIT. It reads one notice and writes at most one acknowledgement row; replay or a concurrent acknowledgement changes no other notice and does not touch `notice_seen`. Failure replaces COMMIT with ROLLBACK.
- Growth check: `test/content/notice-inbox-http.test.ts` replays concurrent exact acknowledgements and verifies that only the selected item becomes read while the bulk frontier remains absent.

### Cost: bulk seen frontier

- Touches: Current `account:read` and account-state/fence check before every attempt; one exact recipient-owned notice point locked `FOR SHARE` and one `notice_seen` upsert that copies the immutable `(created_at, notice_id)` tuple.
- Bound: Fixed route admission and current authorization, then four local statements on success: BEGIN, the locked notice read, the upsert's second notice read plus frontier write, and COMMIT. It reads the selected notice twice and the current frontier once; tuple comparison keeps concurrent and replayed marks monotonic. Failure replaces COMMIT with ROLLBACK.
- Growth check: `test/content/notice-inbox-http.test.ts` covers concurrent marks, older retries, delayed delivery and retention of the precise frontier.

Derivations use the implemented adapters and SQL in `db/content/migrations/` and `db/content/schema.sql`. At fixed admitted input, unique-key B-tree probes examine constant rows and use O(log N) shared blocks; changing k indexed rows uses O(k log N) blocks. Rows include filtered candidates; blocks include bounded body access but exclude dead tuples, vacuum debt and lock waits. `C` is the command envelope (receipt/partition/outbox and bounded write-basis inserts), adding constant rows/statements and logarithmic blocks. `A` is an authenticated Access check, derived in [Access Cost](../access/README.md#cost). Transactions, settings, catalogue checks and time reads add fixed statement constants. Body and metadata byte caps bound read/write bytes.

Limits: board candidates <= 200, collection <= 100, public pages <= 100 results with at most 200 hydrated candidates. Post/revision candidate helpers cap s at 200 and fetch s + 1 identities. Reply validation checks at most 32 parent posts; edit at most 33. Rank refresh locks <= 500 candidates. Sitemap pages cap L at 1000. Media input is <= 20 MiB / 40 million decoded pixels, with at most twelve variants. Reaction slot growth scales are [64, 512, 4096]. The `subject-reactions-http` “subject reaction read” capture covers `reaction-projection.readReactionCounts`.

### Author item index

- Touches: guarded upsert or delete per event; erasure reads the post and thread anchor and writes one command event.
- Bound: constant rows and statements; logarithmic blocks in index history.
- Growth check: `test/content/author-item-index.test.ts`.

### Reply notices

- Touches: per post, at most two parent or thread primary-key reads and, per recipient, one `notificationAllowed`,
  one complete post read check (including board, Realm and bounded ancestors), the same
  [first-publication checks](#mention-notices) as a mention, and one notice row.
- Bound: constant rows and statements per post at fixed reply depth; logarithmic blocks in thread history.
- Growth check: `test/content/growth-reply-notices.test.ts`, posts per thread at scales [64, 256, 1024], with
  constant rows per post.

### Operation: Pending appeal review

#### Cost

- Touches: The queue prepares Access `moderation:read_reports` once and evaluates it in initial/final Content snapshots. Its routed index seeks L + 1 raw candidates without refill. Each of at most L candidates gets an exact appeal/decision/target read; admitted rows get a second exact read and a fresh Access `moderation:takedown` preparation/evaluation on the actual target. Two Accounts public-identity batches and two Content target-location/disclosure rounds share the queue and optional selected keys. The final target round follows final identity, case and action observations. Ordinary board/thread disclosure includes Content source, Access account/grant/session/eligibility and Realm authority dependencies; every participating pool remains charged, including Auth for request admission. No foreign checkout spans these rounds. Reads dispatch no effect runner; registered appeal creation, resolution/notification and exact workflow replay have separate captures.
- Bound: L <= 100; I <= 1 exact selection; N <= L + I original keys, deduplicated per round. Excluding nested Access/ordinary reads, successful Content snapshots number at most `3 + 2L + 2I + P + 2Hidentity + 2Htarget + I`, where the three are initial scope, raw page and final scope, and P <= L + I is the number of pending action checks. The last I allows one resolver account snapshot for a resolved exact selection. Each snapshot adds BEGIN, partition point, work and COMMIT (ROLLBACK on failure); Hidentity counts participating identity partitions and Htarget target routes. The raw query materializes at most L + 1 keys. Identity/target batches return at most N keys each per round, using exact routed keys, never a retained-history scan. Physical appeal/decision/target/parent join rows, missing probes and filtered candidates count in strict plans. Ordinary readers can materialize a 2 MiB opening body, 32 media references, 1,024-character title and 64 KiB rules per destination per round; dropped bodies and profile fields still count as raw/materialized bytes. Retained maps and serialized allowlisted identity, 2,000-character statements, commands, anchors and cursor remain O(N); escaping and overlapping reader copies are charged separately. No output cap proves the physical-work or byte bound. Nested authority preparation/evaluation, transaction controls, every pool and actual runner phases remain part of the owner Cost, with logarithmic indexed-history blocks rather than fitted ceilings.
- Growth check: `test/content/growth-appeal-boundaries.test.ts` independently grows pending/retained target and decision rows, routed identities and expired same-principal queue grants at 256/1024/4096 with fixed two-row budget, selected keys/homes and byte caps. All-pool request and registered creation/resolution/replay phase capture and strict physical-prefix plans remain controller acceptance. `test/content/appeal-review-page-currentness.test.ts` changes native disclosure after preparation and pins concealed/unavailable context without losing operational review or restoring earlier identity labels.

### Operation: Exact selected appeal inspection

#### Cost

- Touches: The selected key adds two exact native appeal/decision/target reads and source anchors to the same queue operation. Its identity and target join the shared two-round batches above. Pending selections prepare/evaluate actual-target `moderation:takedown`; terminal selections retain the real resolution and perform no action check or terminal scan. Final ordinary target disclosure follows all final case/action preparation; owning the retained case never grants target disclosure. Queue scope is still required at initial/final evaluation.
- Bound: I = 1 in the pending-review formula, adding at most two source snapshots (BEGIN/partition/work/COMMIT each), one identity key and one target key per round, plus one pending action preparation/evaluation and its evaluation snapshot. The same selected key appearing on the page shares identity/destination reads but retains its own exact source observations. All Content/Access/Accounts/Realm/Auth pools, physical join rows and nested reader bytes are charged as above; no effect runner is added by inspection. Only one retained outcome/statement/time is serialized, independent of terminal history. Unknown and concealed cases share 404; optional failure yields explicit unavailable context while required source/queue failure withholds the response. These observations do not promise a distributed atomic snapshot across owners.
- Growth check: `test/content/growth-appeal-boundaries.test.ts`, one exact terminal key at 256, 1024 and 4096 independently growing unrelated pending and retained target/decision rows. The same fixed key is retained across independent identity and authority growth. Registered creation, resolution/notification and workflow replay are captured separately; native state-change coverage includes late queue revocation, target revocation, changed client sessions, concurrent resolution, transport retry and account deletion.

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
`discovery.ts`: release the source read before the aggregate command, compare immutable binding, and apply the
absolute source state only above the consumer's stored version. A delayed positive delta reads a newer negative
source fact rather than resurrecting it. The native envelope supplies causality and deduplication; this preparation
is not a fence acknowledgement or permission to disclose a rank.

The outer native command boundary in `discovery-mutation.ts` commits preparation using the exact requested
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
versioned native facts, not public counts. No aggregate or endpoint is exposed by this source delivery.

Cost: qualifying creation retains one exact board/Realm neighborhood and one source INSERT/outbox delta.
A source change adds one source preparation, one exact Realm fence, one source acknowledgement, the original source
effect and terminal projection/acknowledgement, each a separate bounded native command. Source/receipt/fence reads
are exact indexed keys. A board change touches one board fact; the later bucket consumer must use at most 31 day
keys per board, durable bounded pages for multiple boards, and O(changes log R) rank updates. Erasure pages retain
100 posts and one opening contribution; recovery reads at most 50 terminal keys per partition step. There is no thread,
membership, revision-history or descendant scan, cross-home SQL join or held cross-home transaction.

The Community producer also exports `RealmDiscoveryChangeValue`, `RealmDiscoveryCommittedChange`,
`RealmDiscoveryChangePage` and `readRealmDiscoveryChanges` from `community/discovery-source.ts`. This is a bounded
committed Realm-home log, not a callback for consumer-supplied records. Every changed mirror fact and exact gate
resolution commits with consecutive Realm generations and the actual executor transaction id. Native source
versions remain separate from these generations. `projectDiscoveryMutation` and `recoverDiscoveryMutations`
retain their original source-owned outcome/recovery contract; aggregate callers never acknowledge or abort them.
See the [Community owner contract](../community/README.md#public-realm-discussion-discovery) for the exact reader,
predecessor, lifecycle binding and consumer obligations. Source qualification and synchronous mutation responses
are unchanged.

## Community presentation

`community-presentation-model.ts` exports `CommunityPresentation` and its closed runtime schema, composed into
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

`RealmPresentationOptional<T>` and `RealmPresentationImage` belong to `realm-media.ts`. Unset images are `none`.
The installed `readRealmPresentationImages` reads at most two exact media keys per distinct Realm after releasing
other source snapshots; repeated boards share that result within the existing limit of 100 Realms. It owns current
media authorization and source/final checks; the outer final round still verifies Realm binding and lifecycle.
Concealed or erased images are `none`, and native dependency failures are `unavailable` without cached facts. Available
images may contain only actual derivative facts (at most twelve variants), actual largest derivative dimensions,
and stored optional placeholder/focal-point/credit, with absent metadata null. They never carry original URLs,
storage keys or account identity. Summaries never authorize downloads: the existing media id/variant transport
must check current container and media fences, including conditional requests. No successful media claim is stubbed.

`members` consumes Accounts' original `community/member-count.ts` export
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

### Cost: community presentation read

- Touches: distinct full Realm keys, current self memberships and protected bans; fixed source/final
  placement/head anchors and native Access batches; one native member-count point helper and at most one exact
  rules pin per distinct Realm per round; at most two selected media keys per distinct Realm.
- Bound: O(changes log R), at most 100 returned boards and their deduplicated containers/rules, two fixed
  source rounds, at most 33 post keys per rules chain, 65,536 canonical bytes per rules document and at most
  twelve actual derivative facts per image. Existing list candidate bounds remain; no count scan or history walk.
- Growth check: later reuse `test/community/growth-realm.test.ts`, `test/content/growth-threads.test.ts` and
  the existing media growth harness. Native, physical, visual, cleanup, main and root
  proof remain outstanding; focused cases and a compiler pass do not claim these outcomes.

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

The canonical benefit type is re-exported from `access/authenticated-benefit.ts`. Kernel composition mounts
Commerce's `createContentEditionBuyerFactReader` on `AccessConfig.contentEditionBuyerFactReader`; Commerce never
calls Content recursively. The Access owner's opaque issuer and formula integration and Commerce's native current
entitlement reader are installed; the reader issues a fact only after releasing its buyer-home checkout. Native owner/direct
grants still use the ordinary formula. No Content permission evaluator is added.

| Operation                                     | Touches                                                                                                                                                                                                                                  | Bound                                                                                                                                                                                                            | Growth check                                                                                                                                                                 |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Edition draft creation                        | Exact post/revision/write basis and selected subject association, released native subject and board/Realm/account homes, ordinary ancestry, one edition INSERT and native owner grant initialization                                     | One fixed source and subject; at most 33 posts; body at most 2 MiB; O(H log N) plus existing Access bounds                                                                                                       | None: focused native outcomes in `test/content/edition.test.ts`; no growth claim in this delivery                                                                            |
| Edition publish/unpublish                     | Exact edition/source/subject, ordinary source/ancestry Access, one CAS; publication adds one immutable operation and receipt commitment                                                                                                  | One source, subject and operation; at most 512 recorded scopes; no history scan                                                                                                                                  | None: focused native outcomes in `test/content/edition.test.ts`; fixed indexed keys                                                                                          |
| Edition metadata                              | Exact edition/source and released subject existence/read checks before and final, ordinary current parent guards and edition Access                                                                                                      | One pinned subject; at most 33 posts and one board/Realm; no bytes or source URLs                                                                                                                                | None: focused native outcomes in `test/content/edition.test.ts`; no growth run requested                                                                                     |
| Creator edition candidate projection          | One native outbox envelope (at most 1,000 slots), immutable edition and original write basis in one released source snapshot; one creator-home fence and idempotent candidate insert                                                     | Constant bounded envelope and indexed point keys; one candidate per creation event; O(log N) per home; no cross-home write inside creation                                                                       | Focused native outcomes in `test/content/edition-index.test.ts`; no growth claim                                                                                             |
| Creator edition inventory                     | One creator-home primary-key range; at most two owning metadata reads per examined candidate, each releasing all checkouts                                                                                                               | At most min(limit,20) examined keys, no refill; O(log N + L × H log N) plus native Access bounds, L ≤ 20 and H ≤ 33 posts per metadata read; no body DTO, count or history scan                                  | Focused native denial, continuation, race and unavailability outcomes in `test/content/edition-index.test.ts`; no growth run requested                                       |
| Edition sale/mechanical eligibility/byte read | Independent native publisher restorations per action and resource, exact receipt/operation/source, current subject and parent guards, final native checks; authenticated delivery separately checks the buyer edition grant and ancestry | At most 40 restorations for two sale actions, subject, board, Realm, thread and at most 33 posts; shared 1,000 ms deadline; one exact revision at most 2 MiB; no history/entitlement enumeration or copied bytes | None: focused native outcomes in `test/content/edition.test.ts` and `test/content/edition-mechanical.test.ts`; producer integration and runtime verification remain separate |

## Publication slow mode

Decision: all opening/reply creation (including drafts) and revisions count; only a current explicit
`moderation:takedown` capability on that board exempts the actual actor, never a role label or authorship.
Decision: existing board-scoped actor HMAC rows transfer their latest timestamp on first use; untouched legacy hashes expire under the seven-day retention sweep.

`PUT /v1/publication-places/{placeId}/slow-mode?kind=discussion|review` requires that moderator capability, bearer and idempotency key, and the closed
body `{ intervalSeconds }` (integer 0–86400; zero disables). It returns the committed setting and the additive
Web policy fields with `canChange` and `exempt` true for its authorized moderator. Replaying the
same key returns its original result without resetting any author's timer. Current account, scope and board
state pass the existing command pipeline on every attempt, including receipt replay.
`GET /v1/publication-places/{placeId}/slow-mode?kind=discussion|review` requires ordinary current board/Realm disclosure before and after reading.
It returns `{ intervalSeconds, retryAt, nextEligibleAt, canChange, exempt, admissionState, retryAfterSeconds }`.
Only the actor sees their retry time. A reading page rechecks admission, exemption, policy and
any fixed interval boundary. If stable, return the final countdown or pending one-second hint.
Otherwise mark advice unavailable. Never expose posting identities.
An early ordinary write returns HTTP 429 `board_slow_mode`, `effect_status=not_applied`, the current
`intervalSeconds`, stable UTC `retryAt` and `Retry-After`. Changing the interval applies it to the last
successful ordinary admission; disabling does not clear that timestamp. Exempt writes do not advance it. A
temporarily unresolved command returns retryable 503 with `effect_status=not_applied`; it is never treated as a
successful admission.

Each posting attempt first runs current authorization and exact receipt lookup. A replay returns its original result
before admission. For a new command, Content reserves a monotonic, command-bound permit on the board home, prepares
one ticket on the target thread home, and releases both checkouts before the thread transaction starts. The
explicit moderator decision uses that command attempt's authoritative T. The thread transaction changes only its
own partition: it writes the thread/post/revision and commits the ticket witness atomically. Finalization reads
that committed revision witness and advances the board actor timestamp only for a committed post. A rollback
cancels the permit without moving the interval. Concurrent work for one board actor is serialized; unresolved
work blocks with explicit retryable unavailability until the registered recovery worker fences the target ticket.
Changing an interval advances the security episode, retiring stale preparations. A live post fence prevents an
interval change from overtaking its commit. No foreign checkout is held with the thread transaction and no
application lock is introduced.

Delegated creation applies this protocol separately to the executor and the author without moderator
exemptions. Both tickets commit with the same revision. An admission failure recovers each outstanding
permit independently. A successful delegated publication during slow mode advances both accounts'
intervals, including for their subsequent direct posts. Each account's keyed activity follows that
account's own erasure path.

A rejected write leaves the key available for a corrected request only after its permit and target ticket
are cancelled. Reusing that permit advances the generation. Activation and ticket claims require the matching
generation and request digest, so a delayed attempt cannot activate or consume a replacement permit.

Receipts remain the replay authority. If transport fails after commit, a retry of the same authorized immutable
command returns the one stored post; it does not issue a new post. Recovery uses the ticket and the exact revision's
`recorded_transaction_id`, never a new command. The posting journey has no separate Web writer, and service
proposals cannot opt out of native admission. Draft creation, first publication, replies and ordinary revisions
all enter this same boundary.
Imports have no native thread/post creation authority: imported authored-field proposals are a separate service
operation, not ordinary board posts. Service authority cannot be selected by caller input or a skip flag;
any future service posting must explicitly enter this same native admission boundary. Edition publication uses
an already published/protected native source and never inserts or publishes a board post. It cannot evade the
source's creation/revision admission, nor does it charge the same source a second time.

The permit keeps only the keyed actor, command digest/key, home routes, generation, interval episode and terminal
state. It stores no body, account ID or idempotency key. The actor HMAC is secret-keyed and is never returned.
Account erasure removes its current keyed rows in pages of 25 after fencing pending work. Older board-scoped HMACs
cannot be associated with an account after migration; they contain no identifier and age out within seven days.

### Cost: posting admission preparation

- The permit and ticket bounds below apply once to direct creation and twice to delegated creation.
  Delegation adds one current grant and a second account's Access evidence. The public reply check
  selects one exact Thread and at most its opening and 32 ancestors by key. The policy and Realm or
  Global lookup use the current place's own home.
- Touches: one preflight authorization/receipt lookup, one fixed board Access explicit check, one board serializable
  reservation, one target-home ticket transaction and one board activation transaction. The legacy hash handoff
  adds at most one actor point read/update/delete. The normal command then uses its existing target-home Access,
  receipt and write path.
- Realm participation costs one `realm:participate` evaluation per posting attempt at the same authoritative
  time as its live `thread:create` or `post:create` check. A fresh opening or reply uses two attempts, one for
  receipt preflight and one for the write. Even at zero interval, admission fences a concurrent policy change.
  An existing receipt ends the request after the first attempt. Each transaction retry requires fresh evidence.
  [Realm participation coverage](../../test/content/realm-participation.test.ts) checks these time identities
  on creation and replay and repeats the opening bound as unrelated Realms, memberships and bans grow.
  Each scale includes completed permits linked to their target tickets, revisions and receipts, plus unrelated
  actors with outstanding reservations on the same board. Every opening repetition checks that actor, permit
  and ticket lookups execute without sequential scans.
- Bound: at most 20 slow-protocol statements over three sequential checkouts, plus the existing bounded Access
  evidence/formula and command executor work; at most one selected actor, one permit and one ticket. The legacy
  handoff may inspect two actor keys. No thread, account, permit-history or board enumeration; indexed blocks are
  logarithmic in unrelated rows. Permit metadata and ticket payloads are fixed-size and contain no body bytes.
- Growth check: controller native acceptance must hold selected board/actor/command fixed and independently grow
  unrelated actors, threads and permit/receipt history at 256, 1024 and 4096, capturing Access and every pool;
  verify strict physical-prefix plans for empty, denied, stale and replay branches.

### Cost: post transaction and finalization

- Direct writes use one ticket. Delegated writes use two tickets, each with the following finalization
  bound and the same native revision witness.
- Touches: the existing single-thread authorization, revision/post writes and command receipt/outbox, plus one
  local ticket update in the same thread-home transaction. Finalization reads that ticket/revision witness, then
  locks and updates one board mode, actor and permit row on a separate board checkout.
- Bound: one target ticket row and one target revision witness; at most six finalization statements after one
  witness query. Thread/post/revision rows remain confined to the command partition. Total query rows are constant
  at fixed command and Access evidence; unrelated board actors, threads, receipts and permits affect indexed blocks
  logarithmically only.
- Growth check: controller native acceptance must capture post and board pools separately at all three scales,
  including successful, rolled-back and uncertain-commit outcomes; no failed outcome may advance `posted_at`.

### Cost: board slow-mode status

- Touches: bearer authentication; the existing before/after Board and Realm disclosure; two policy samples; each
  sample reads one mode row, checks the current and legacy digests for activity and permits, and performs the
  explicit `moderation:takedown` Access check. The final sample supplies the response. Reading pages repeat the
  policy sample after thread, reply, Board, author, action, reaction and watch hydration.
- Bound: four mode/actor/permit Content statements across the two samples, plus the two existing bounded Board and
  Realm disclosures and two explicit Access checks. Check up to two actor rows by primary key. Seek each digest
  separately on `board_slow_permit_one_active_actor_idx` until one matches. Completed history can skew the
  estimates for a combined lookup. Return one boolean. Inspect the physical plan for logarithmic growth.
- Growth check: `test/content/board-slow-policy-journey.test.ts` holds the selected Board and actor fixed while
  completed permits and unrelated active reservations grow independently at 256, 1024 and 4096. It checks stable
  statement counts and response bytes, then inspects the actor primary-key and active-permit physical paths. The
  remaining integrated growth check must also independently grow unrelated Boards, thread homes/posts and Access
  history at those scales, and account for every participating pool, control, preparation, evaluation, runner,
  examined prefix, row, block, parameter copy and serialized byte. Statement/response counts and EXPLAIN names are
  regression aids only; this test does not claim an all-pool physical-work or retained-byte pass.

### Cost: setting changes

- Touches: existing `moderation:takedown` resource authorization and one board setting point read/upsert in the
  board command transaction; a changed interval increments one security episode.
- Bound: one selected board row and at most two setting statements, independent of threads, actors and permit
  history. A live in-flight post returns retryable unavailability before changing the setting.
- Growth check: controller native acceptance must grow unrelated board actors, thread homes and permits while
  keeping the selected setting fixed; verify stale reserved preparations cannot activate after an interval change.

### Cost: permit recovery

- Touches: one recovery-index page (at most 25), one permit point read and fence per candidate, one target-home
  ticket/revision witness transaction, and one board finalization or safe cancellation transaction. Checkouts are
  released between homes; a busy target is restored to pending for a later scheduled pass.
- Bound: at most 25 candidates per call and no more than 25 target and 25 board row groups; all pages and SQL
  results are fixed-size. Work is O(page size × indexed point checks), with logarithmic index blocks as unrelated
  permits, threads and revisions grow. An unfenced or ambiguous ticket is never discarded.
- Growth check: controller native acceptance must capture the registered worker at all three scales, including
  empty, denied, stale, committed-witness, rollback and locked-target branches.

### Cost: account erasure and retention

- Touches: one actor-key indexed permit page, sequential recovery/finalization for pending items, one actor-key
  existence probe, one actor page and one mode-fenced delete per selected row. Retention selects a fixed page of
  terminal permits and actors, then deletes each target ticket and board permit in separate checkouts.
- Bound: page size is 25; one invocation examines at most 25 permits and 25 actor rows and deletes at most 25
  tickets/permits. The existing worker caps each scheduled run at 16 pages. No cross-home joins, unbounded sweep or
  unbounded transaction; unrelated rows affect indexed blocks logarithmically.
- Growth check: controller native acceptance must hold selected account/board/command fixed while unrelated actor,
  thread and retained-history rows grow at 256, 1024 and 4096; assert pages, statements, rows, bytes and all pools.

Focused outcomes are in `test/content/board-slow.test.ts` and
`test/content/board-slow-partition.test.ts`. Worker schedule registration is covered in
`test/content/register.test.ts`.

## Realm Subject structural census

Semantic owns the smallest acyclic public reader for Copy/census/relocated mapping and narrow binding/import repair.
Content retains its native census, reactions/Rating, original mapping, compiler, installed-root and growth acceptance.
The reader has no resolver, store-index redirect/module or baseline expansion. Match resolves original inputs to an
independently readable terminal through disclosure; incomplete coverage remains unavailable.
Decision: retain unresolved originals with null terminals; never assume a self mapping.

`createRealmSubjectCandidates` is the single live writer/coverage seam. Maintenance fences a
thread with its native epoch/position, then reconciles its exact thread keyset and writes
individual current candidates or tombstones under that fence. Old writes lose; baseline is
insert-only and loses to any live fence, including removal before census. `initialize`
installs an empty Realm generation without claiming coverage. Identity repair and
erasure use the same seam. Maintenance reclaims tombstones only after its replay floor permits;
rows and pending handoffs contain structural locators, never author, text or grant data.

`createRealmSubjectCensus` captures an immutable upper thread key and native cut per source
route (all 65,536 routes, including empty routes). Durable thread/opening snapshots and original
ordinals export one reference per step and survive crashes. Both kinds use current opening
references; reviews retain their exact original target. A cut is not a historical snapshot:
later reads can supersede it, while live fences defeat delayed baseline writes. Maintenance
must cover every captured route, subsequent writes, identity dependencies and foreign repairs.
No census-completion flag or empty eligible page can establish population readiness.

Prefix/match inspect at most 32 raw candidates per call. Prefix retains the complete ordered
terminal/original/thread frontier and deduplicates terminal Subjects across continuations.
Sparse rejected rows advance that frontier; withheld/unknown disclosure refuses enumeration.
Match preserves input positions and returns unknown on raw-budget exhaustion, withheld on
incomplete disclosure, and not_published only with complete current readable coverage.
Each call uses the caller's additive ScopeWork root. Native rows and SQL are charged before
disclosure; capabilities declare per-invocation WorkDimensions maxima and charge actual work
to the same root. Prefix adds at most 32 candidate evaluations, two disclosure current checks
and two maintenance current checks; match additionally adds at most 32 Subject checks.
Structural maxima: 34 home checkouts for match, three for prefix, five statements/checkout,
32 candidate rows plus two fixed rows/checkout, 4 KiB/candidate plus 1 KiB/checkout. Census
steps use one source keyset of one thread, two opening/revision points, one board point,
one native Semantic identity mapping and one candidate write; revisions hold at most 128
originals. Each write updates one exact key under a Realm generation lock and a shared native home lock. Homes are
released before another home or disclosure work. Generation/revision/native home epoch, Realm/place, reader
and disclosure dependencies are rechecked after pages; changes refuse the page. Deadlines
and exact LeafOptions reach both capabilities; bigint positions and epochs remain lossless.
Production lifecycle registration belongs to live maintenance.

### Realm discussion tags

`GET /v1/realms/{realmId}/threadTags` requires current Realm read authority and the exact `gate:realm_thread_tags`
platform grant. It projects explicit published discussion opening references to current public terminal `skos:Concept`
Subjects. Replies, prose mentions, other Subject types, redirected references and private opening or container data
supply no tag or topic count. The existing Thread authoring and revision commands add and withdraw the references.
The Realm candidate writer projects a Concept marker from the current published opening and original Subject type.
Its selective index supplies locators. Current exact disclosure determines which associations reach the caller.
Each directory tag reports a lower bound from currently disclosed discussion openings. The count carries no
information about candidate exhaustion. Selection uses the exact tag and Realm, including when the tag is outside
the visible directory page. Independent sealed cursors require a confirmed visible lookahead.

### Cost for Realm discussion tags

- Touches: the Realm's tag keyset and optional selected tag's Thread keyset, the current Concept summaries, bounded
  exact Board and opening metadata, and current Realm and platform authority.
- Bound: eight directory keys including lookahead, seven count witnesses per key, and twelve selected
  discussion witnesses plus one lookahead. A resumed selection may examine six leading witnesses for current tag
  disclosure. The output is capped at six tags and twelve selected discussions. Bodies and revision histories are
  never read.
- Growth check: vary unrelated Realms, unrelated tags and hidden or withdrawn source rows while holding the requested
  keyset fixed. Measure native index work for first, deep, sparse and denied reads at three scales. Evidence is pending.

## Realm Subject live lifecycle and ancestor observations

`realm-subject-lifecycle.ts` is the Content producer for the existing candidate writer and census. The default Content
effect validates each original CloudEvent against its registered schema and exact outbox slot, then releases
the source home before reading the committed opening thread, first post, head revision and board. Revision events
also require the original command receipt and prove that the revision row was recorded by that transaction.
Internal semantic and community events do not require an idempotency receipt. Event `subjectIds` and the
`subject_thread` projection are never membership evidence. Opening revisions for discussions and reviews are read
from their native rows; replies do not contribute opening links.

The effect fences the exact thread with its source partition epoch and position, writes the current opening links
through `createRealmSubjectCandidates`, and marks removed links inactive. The writer makes duplicate events
idempotent, ignores an event older than the thread fence and rejects a delayed census baseline after any live write.
Post and thread takedown, restoration and post restoration reread the exact current native target before changing
candidate state. The existing default worker owns delivery and keeps a source event open until this effect and its
durable handoff succeed.

Captured-cut work runs on the Content maintenance queue. The minute schedule advances at most 16 route pages per
invocation, with at most 32 census steps per route page; its singleton route cursor and each census route's cut,
generation, keyset and ordinal survive retries. Identity changes enqueue one durable keyed repair and continue in
32-candidate pages. A page that has not finished, has an unavailable mapping, or loses its native home leaves
maintenance unavailable. A scope event is only an invalidation wake and never advances census coverage.

`realm-subject-scope.ts` observes the current Realm head and lifecycle together with monotone invalidation generations. Board creation or board takedown
advances the owning Realm's board-set generation, invalidating observations that include either discussion or review
threads without descendant candidate fanout. Realm lifecycle or revision events advance the Realm generation. Reader bans and grants remain current disclosure checks and cause no population-wide fanout.

Decision: ancestor scope changes advance a monotone Realm or board-set generation; they do not fan out through descendant candidate rows.

Production worker composition is live: `registerContent` mounts the effect, and Content work registers the identity
continuation workflow and bounded census schedule. `createRealmSubjectLifecycle` exposes the maintenance and scope
capabilities consumed by `createRealmSubjectSearchSource`, which supplies the exact current disclosure port to
`createRealmSubjectSource`. Missing native maintenance coverage, current Access authority or disclosure remains
unavailable; a structural census alone never claims a ready population. The factory, lifecycle and disclosure owners
remain the sole owners of their writer and reader contracts.

### Lifecycle operation bounds

#### Live source event

- **Touches:** one indexed outbox event and, for opening revision events, its receipt; one current opening/revision read, one board point, at most 100
  identity mappings per released batch, one fence and at most 256 indexed candidate writes (128 current plus 128
  previous subject IDs).
- **Bound:** subject arrays are schema-capped at 128; each identity read is capped at 100; each candidate update uses
  its exact Realm/original/thread key. No per-event Realm, board or Subject scan is performed.
- **Growth check:** `test/content/realm-subject-lifecycle.test.ts` covers default-worker delivery, revision withdrawal,
  stale replay and native takedown/restoration.

#### Identity continuation

- **Touches:** one indexed original-ID candidate page, one exact mapping batch, up to 32 fences and candidate updates,
  and one cursor update.
- **Bound:** fixed 32-row keyset pages; each durable workflow completes one page and hands the next key to a new
  workflow identity. Sparse and duplicate pages are safe to replay.
- **Growth check:** `test/content/realm-subject-lifecycle.test.ts` covers duplicate and late source delivery; the
  census/disclosure owner tests retain their independent storage bounds.

#### Captured census continuation

- **Touches:** one route cut/cursor, at most 32 exact thread-keyset steps, and at most 32 original candidate writes.
- **Bound:** the schedule commits at most 16 route pages per invocation and the next route is durable. Empty routes
  advance one route at a time; filtered pages do not imply global completion.
- **Growth check:** `test/content/realm-subject-lifecycle.test.ts` crosses a captured cut with a live thread event and
  verifies that the live row survives census completion.

#### Ancestor scope observation

- **Touches:** one Realm point and one indexed generation read; invalidation performs one exact event
  insert and one generation upsert.
- **Bound:** constant point/page work per observation or invalidation, independent of descendant thread count. Each
  generation changes only once for a repeated event key.
- **Growth check:** `test/content/realm-subject-lifecycle.test.ts` observes a board-set reduction invalidate the same
  Realm cut containing discussion and review witnesses.

## Publication watches and private management

`GET /v1/publication-places/{placeId}/watch?kind=discussion|review` is a private `no-store` read. It returns
`placeId`, `accountId`, the current `viewer` state (`watching`, `revision`), current `actions.watch` and
`actions.unwatch` advice, and a native source position. It checks actual account ownership, account read and
update authority and the selected policy's current disclosure twice. A changed observation returns 409.
Concealed or unknown sources return 404. An admitted missing watch state returns revision zero.

### Cost: private publication watch

- **Touches:** three current account read admissions, two account update preparations/evaluations,
  two exact account-home watch key reads, two point policy resolutions and two original policy reads, including each reader's nested
  Board/Realm/Access/Accounts work and internal disclosure rechecks. Charge every pool, runner,
  preparation, indexed prefix, retained body, copy and serialization separately from command work.
- **Bound:** two selected watch rows at most, no inventory or publication scan, two bounded native
  Board presentations and a constant-sized DTO (IDs, boolean, integer revision, three closed advice
  values and source position). Existing native account and Board bounds apply to nested work.
- **Growth check:** `board-watch-page-journey.test.ts` independently grows unrelated account watches, Board
  subscribers, tombstones/rewatches, publications and Access/Accounts history at 256/1024/4096. It asserts the
  initial/final Board and selected-watch reads, nested Access preparations/evaluations, retained DTO, copy and
  serialized bytes, and indexed physical work. The Access and Accounts fixture makes 15 indexed account
  lookups and 136 indexed grant lookups (36 candidate and 100 final formula probes). The growth check counts
  actual PostgreSQL index loops at each scale before allowing one additional level per descent. This allowance
  applies only to that fixture's logarithmic block series. The row, statement and byte bounds stay constant.

Publication watch PUT sets an explicit `watching` boolean with `expectedRevision`. Management requires
`kind=thread|publication`, and an unavailable row retains only its personal removal identity and subscription metadata.
Private watch methods refuse an operator acting as a different account, even with a cursor from that account.
Decision: inventory retains each original active watch episode and native target observation through final disclosure; a missing or concealed target remains privately removable, while a changed live episode or still-disclosed target requires a safe retry.
Native watch receipts and private change events enroll their account owner in shared history erasure; the permanent
command-kind assignments are `content.board.watch=8` and `content.watch.remove=9`.
Decision: shared History registers only these two receipts and their two v1 private events as exact no-response and
no-projection dispositions; source, owner association, account barrier, effects settlement and open-consumer proofs
still gate payload minimization, while applied receipt replay metadata and current watch commands remain unchanged.
The one-time registry digest change reopens pending History work at its existing bounded cadence.
`publication_activity` is independent of `thread_watch`, optional, default-on, in-app only, without historical backfill.
Decision: opening fanout uses 20 recipients per durable page, matching the native Inbox's default presentation page.

| Consumer          | Mounted operation                                                                                                         | Result                                                                                               |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Publication watch | `GET /v1/publication-places/{placeId}/watch?kind=discussion\|review`                                                      | Current personal watch state and advice                                                              |
| Publication watch | `PUT /v1/publication-places/{placeId}/watch?kind=discussion\|review`, `{watching,expectedRevision}` and `Idempotency-Key` | Confirmed state and revision, or 409 for a stale revision. Retry reauthorizes before receipt lookup. |
| Watch settings    | `GET /v1/accounts/{accountId}/watches?kind=thread\|publication&limit=&cursor=`                                            | `{viewer,actions,items,next}`, limit 1–20, default 20, oldest first in the selected owner's range    |
| Watch settings    | `DELETE /v1/accounts/{accountId}/watches/{watchId}?kind=thread\|publication`, `{expectedRevision}` and `Idempotency-Key`  | `{removed:true}`, including an already absent own identity                                           |
| Inbox             | `notifications.list` with `publication_activity`                                                                          | Exact thread and post with current native disclosure                                                 |

A thread watch management row has revision 1 for its unique edge. Publication watch state retains a CAS
tombstone. Rewatching rotates its identity and creation cutoff. Listing and removal send no notice.

Decision: each management page names the current owner as `viewer`, supplies page-level `actions.remove` from one
account:update observation taken at admission and again before the final owner fence, and repeats the command
identity needed for removal on every row. Concealed rows omit target identity, title and destination. Advice is not
command authorization; `removeWatch` still reauthorizes. Changed advice during the read is an unavailable dependency.

The native reader is
`listWatches(deps: WatchDependencies, actor: Actor, accountId: string, input: {kind: WatchManagementKind; limit?: number; cursor?: string}, deadline: number): Promise<WatchManagementPage>`;
`WatchManagementItem` is the closed union of available thread items, available publication items and unavailable items,
each with `command`; `WatchManagementPage` is `{viewer,actions,items,next}`.
Web imports `createKernelClient(origin: string, options?: KernelClientOptions): KernelClient` from `@rezics/client`;
options are `{fetch?, headers?, session?, onSession?}`. The generated inventory contract uses
`client.accounts({accountId}).watches.get({query: {kind, limit?, cursor?}})`;
removal is `client.accounts({accountId}).watches({watchId}).delete({expectedRevision}, {query: {kind}, headers: {'idempotency-key': key}})`.
The package exports `WatchManagementKind`, `WatchManagementItem` and `WatchManagementPage` from the generated
mounted schema declarations. Default client authorization headers remain the inventory credential.

The Web transport factory is
`createKernelClient(origin: string, options?: KernelClientOptions): KernelClient` from `@rezics/client`.
Its options are `{fetch?, headers?, session?, onSession?}`. Create one instance per viewer; `session` is the initial
session token and `onSession(token)` receives replacements. The package exports `WatchManagementKind`,
`WatchManagementItem` and `WatchManagementPage` from its narrow source contract at
`packages/client/src/kernel/content/watch-management-contract.ts`, which must mirror the closed Kernel schema above.
Mounted route call types use a narrow source adapter for the paths above until the supported complete-input
generator can publish the complete route type; replace that adapter only through supported generation, never by
editing emitted declarations.
Use `client.accounts({accountId}).watches.get({query:{kind,limit,cursor}})` to list and
`client.accounts({accountId}).watches({watchId}).delete({expectedRevision},{query:{kind},headers:{'idempotency-key':key}})`
to remove the personal row. Board state uses `client.boards({id}).watch.get()` and
`.put({watching,expectedRevision},{headers:{'idempotency-key':key}})`. Encode the idempotency key as a JSON string
containing the UUID, as required by the native header codec. Responses use Eden's `{data,error}` result and retain
native problem `code`, `retryable`, `request_id` and `Retry-After`. Unavailable rows have no resource identifier, so
removal uses `command.watchId`. Retry a transient list failure with the same kind and cursor; an invalid or expired
cursor is a deliberate cursor-free restart. Advance only after a successful response. These transport shapes do not
substitute for native disclosure or history-growth verification.
Client declaration generation must succeed before Web compiles these methods; publishing OpenAPI alone does not
install the typed client.

Available Board rows retain `{id,kind:'board',revision,createdAt,state:'available',resourceId,title,command}`.
Available thread rows contain `{id,kind:'thread',revision,createdAt,state:'available',resourceId,title,place,command}`,
with the required closed `place: {boardId,title}` from the thread's current native Board. Both titles retain their
native nullable value and 1024-character contract bound. Content owns this projection and closed contract; Web owns
Settings labels and destinations built from the admitted thread `resourceId` and `place.boardId`. For example, two
`Announcements` threads can carry different Board titles before the member selects an exact removal command.
The place adds no command authority and contains no Realm label or copied community presentation.

Each thread observation admits `readThread` and its selected `readBoard` under the same actor and original deadline,
then uses that thread read's retained original source and Board/Access checks after the place await. Both page rounds
compare the original thread and Board witnesses, including native partition/epoch, identity, title, visibility,
security revision, availability, the thread's Board and the Board's Realm identity. The retained check cannot replace the
original witness or anchor. A changed still-disclosed witness requires a retry; a concealed or absent thread or Board
uses the existing unavailable shape, discarding all previously observed target and place labels. An initially
unavailable item that becomes disclosed also requires a retry.

Denied and absent resources both return `{id,kind,revision,createdAt,state:'unavailable',command}`. They contain no
resource identity, title, author, place, Realm label, owner, destination or denial reason; `command` is the owned
subscription identity after a ban. Concurrent removal skips the row and advances its raw key. Sparse or empty pages
can continue; there is no request refill. Encrypted
cursors bind viewer, selection, page size, client, operator, authentication epoch and actor-home partition generation,
retaining database microsecond keys. Native self-account authority precedes cursor parsing and new receipt lookups.

`registerContent` mounts `content_board_watch_notice` through `contentNoticeEffects` with the default worker's native
Access. It checks the exact original publication partition/epoch/position/event identity in the outbox and current
first post, thread and publication revision. Delayed first publication counts. Historical imports, ordinary revisions
and restores do not emit this original publication. A source refusal commits completed work so restoration cannot
reopen it. Candidate timestamps retain database precision. Range checkouts end before recipient Access. Current
source/board/thread/Realm/place eligibility precedes the delivered preference/finalization path, which additionally
locks the live personal edge and suppresses an already sent reply/mention/thread notice from that source. All optional
finalizers serialize on the same recipient/source advisory transaction key, and thread finalizers also check for an
existing board notice; either worker order produces at most one notice. Refusals
remain final across preference changes. Actor-home and inverse fanout indexes belong to the same original row and
change atomically, so no asynchronous inverse can recreate an unwatched edge. Erasure includes board tombstones;
retention includes board source progress.
The finalizer's current native account point also fences suspension/authentication fencing committed after the
released source Access checks. This is independent of the optional preference; required moderation remains on its
existing mandatory path.

### Cost: board state and self-removal

- Touches: shared current account authority, current board disclosure for read/set-true, an actor-home PK state read,
  at most one row mutation, and the native `runCommand` envelope for writes. False set and removal omit board reads.
- Bound: read is `Q_self + Q_board + Q_point`; set is `Q_self + Q_board + C + 2*Q_point`; removal is
  `Q_self + C + 2*Q_point`. Each domain point is one statement and at most one original row. `C` includes the actual
  shared authorization, time, transaction controls, partition, receipt, outbox, history account guards/locators and write basis. Retry reauthorizes,
  reads its receipt and skips the body. No-op/retry has nonzero cost. Each mutation maintains a fixed set of indexes.
- Growth check: `board-watch-growth.test.ts` runs the real mounted read and same-key set retry at 256/1024/4096
  subscriptions alongside both management selections and durable delivery. Each native operation owns a separate
  bounded capture at all three scales, on a fresh instance of the same connected fixture; their costs remain
  additive. This preserves the harness's fixed telemetry ceiling without dropping native plan evidence.

### Cost: selected management page

- Touches: current shared `account:read` and home epoch at entry, two `account:update` advice observations, one
  actor-home indexed range, an ordinary native `readThread` or `readBoard` plus an exact current source-row read for
  each examined key, then a second ordinary native disclosure and exact source-row read for each retained key after
  all first-pass hydration, followed by the same account, session and home checks. Each source-row read returns at
  most one active episode and preserves its resource, creation time and revision; the page stores compact native
  context witnesses, not first-post bodies or copied Realm authority.
  Each disclosed thread additionally selects its exact native Board once per round (`Q_place`), then runs its retained
  original thread finalizer (`Q_thread_recheck`). These add at most 100 initial and 20 final Board reads and the same
  number of thread finalizations. Concealed threads skip the place lookup; concealed places skip the finalizer.
  Board management adds neither operation. The place lookup includes all native Board/Realm/Access work; the thread
  finalizer includes its exact chain/first-post read, original Board recheck, current Access evaluations and native
  citation work. No Board scan, shared authority cache or new command work is introduced.
- Bound: `Q_self + Q_home + 2*Q_update + Q_range(R) + R*(Q_native_initial + Q_episode) + P*(Q_native_final + Q_episode) + (R+P)*(Q_place + Q_thread_recheck) + Q_self_final + Q_home_final`, where R≤100 raw keys are examined and P≤20 are retained; `Q_place` and `Q_thread_recheck` are zero for Board management. The range is one statement/at most 100 physical subscription rows; each `Q_episode` is one statement/at most one physical source row. Each `Q_update` is one account:update preparation/evaluation for the whole page. Native calls include their actual preparations, evaluations, board/Realm disclosure, transaction controls and thread's selected first-post read. They release all checkouts between calls; Access uses its configured pools, and no cross-home atomic snapshot is implied. The inventory retains only compact target/place witnesses and the returned titles and identities, not native first-post bodies or copied authority. A failed request returns no partial page or cursor; a same-cursor retry repeats the dispatched read work. GET has no registered runner phase; removals remain on the existing `runCommand` receipt/history phases below. Memory is O(R+P+D), with D bounded by the existing native reader limits; output contains at most 20 closed DTOs (including at most 20 closed thread places), current viewer/action advice and a cursor of at most 4096 characters. There is no refill or all-partition query.
- Growth check: `board-watch-growth.test.ts` executes both mounted selections at 256/1024/4096 with fixed selected
  identities, homes and page limits while separately seeding unrelated identities, selected identity rows, selected
  post revision history and expired selected/unrelated Access grants. Captures retain actual SQL, transaction
  controls, physical rows/blocks, pool background work and request/response bytes; the fixture also counts Access
  preparations/evaluations and materialized DTO, retained item and serialized UTF-8 bytes. It repeats an unavailable
  read with the exact same cursor, rejects large scans of watch, revision and grant histories, and records zero
  registered runner phases for these direct calls. Broader native acceptance remains with integration.

### Cost: native command envelope used above

- Touches: `runCommand` → `boundedRead`/`mintTime`, `resourceAuthorization.prepare`, the process-local command
  gate, `read-receipt.sql`, the owning body, `guardHistoryAccounts`, `fence.sql` or `no-effect-fence.sql`, and
  `recordCommandHistory`/`record.sql`. The watch authority anchor's validation callback performs zero SQL;
  shared Access preparation and its actual permission formula remain charged. No resource Access runs while the
  command checkout is held. The native process gate performs no SQL and admits at most 64 waiting requests.
- Bound: per successful attempt, excluding the separately charged domain body and shared Access, data statements
  are `3 + 2*A + (1+E)`: one time mint, one receipt lookup, one commit fence, two seal statements for each distinct
  history account A≤64, and one history insert per receipt/event artifact (E≤1). History seal statements seek/upsert
  exactly A keys and read exactly A phase points; the history inserts write at most `(1+E)*A` locator rows. The
  mutating fence reads/updates one partition and writes one event, one write-basis row and one receipt; no-effect
  instead reads one partition and writes one receipt. Receipt lookup seeks only the native retained key-version
  candidates R, not a principal's historical receipts (the version codec is one byte, R≤256). The owning body adds
  one subscription point plus at most one mutation, maintaining its fixed indexes. A matched receipt skips the
  body, history guards, commit fence and locator writes, but retains time mint, shared authorization and lookup.
  The current native executor emits BEGIN twice, three SET LOCAL controls and COMMIT for a successful write,
  in addition to the time mint's BEGIN/SET LOCAL/COMMIT; replay omits the final SET LOCAL. Charge failed attempts'
  controls/ROLLBACK and all their dispatched reads too. Native contention retries multiply the per-attempt work
  by their actual count under the original request deadline; this journey introduces no new retries or deadline.
  Memory adds O(A+R) to the shared Access dependency budget D.
- Growth check: the native journey includes first-time same-state commands, exact receipt retries and removal of
  unavailable entries for both selections; statement/control and physical costs include this real executor rather
  than an injected command port or a fitted allowance.

### Cost: board-opening page

- Touches: `readOpening` runs one partition point and one exact envelope/thread/post/revision query. Its native
  envelope has at most `MAX_COMMAND_EVENTS=1000` events. `loadPage` runs BEGIN, partition fence, work INSERT, work lock,
  B≤20 recipient range and COMMIT. Advancing runs BEGIN, partition fence, progress UPDATE and COMMIT.
- Bound: fixed work is eight data statements and four transaction controls, one bounded original-envelope range,
  three original source points, three load progress/fence points, two advance/fence points and B recipient rows.
  Per recipient add the exact source query/partition point, `postReadableByAccount`, and the delivered finalizer.
  Finalization uses BEGIN/COMMIT and at most nine data statements: partition fence, recipient/source advisory lock, previous decision, terminal
  account, account/preferences join, active edge, three-kind notice overlap, decision INSERT and notice INSERT.
  Those statements touch at most eleven original rows; duplicates, unavailable and suppressed recipients retain all
  dispatched work. Native post disclosure expands to four released snapshots (each BEGIN/COMMIT plus partition),
  two chains (thread, at most H=33 posts, selected revision), two board points, and at most H+4 native
  `accountStandingCheck` invocations (board twice, thread, posts, optional Realm). Each post point joins its current
  revision and optional moderation decision; thread/board/revision points are unique-key reads. Shared Access's
  dependencies and query/control statements remain charged through those original callees.
  Thus each step is `Q_fixed + B*(Q_subscription + Q_current_authority + Q_delivery) + D*Q_dependency`, with the
  fixed/load/advance, raw candidate/active point, exact source/native disclosure and remaining finalization expansions
  above. No suppressed path is charged zero or assigned a fitted allowance. Memory is O(B+D), with one fixed
  30-second deadline per page. Persisted exact raw keys keep progress monotone across unavailable/removed rows.
  A withdrawn source closes an existing work row with one additional point UPDATE in the load transaction and
  skips its recipient range and advance transaction; restoration cannot resume the old partially processed opening.
- Growth check: the same journey executes two native pages per fresh original publication at 256/1024/4096 with
  unchanged B/P/D, positive, preference-suppressed, self-suppressed and missing recipients. It captures physical
  rows/blocks/statements/bytes and transaction controls, rejects large watch-table sequential scans and checks sparse
  durable progress. Connected tests replay the default registered effect and preserve refusal after preference reset.

### Cost: board erasure and retention

- Touches: the durable account erasure's final stage selects/deletes at most 50 board rows including tombstones.
  Compatibility cleanup and source retention share the existing 1000-row total budget with other notice work.
- Bound: one data statement plus the existing BEGIN, partition fence and COMMIT; at most 50 selected and 50 deleted
  original rows with fixed index maintenance. Retention has the same shape at its remaining finite budget. Deleting
  the original row atomically removes the inverse index. Each finite page releases its checkout before continuing.
- Growth check: the same three-scale native journey erases 50 original board rows, including tombstones, per
  measured step using the actual erasure participant's page method. Connected outcomes exhaust cleanup and replay
  prior publication after removal. Integration verification retains the broader account-lifecycle acceptance.

## Private acknowledged drafts

`listOwnDrafts(deps: ContentReadDependencies, accountId, context: ReadContext, input?: OwnDraftInput)`
returns `OwnDraftPage`. `resumeOwnDraft(deps, accountId, threadId, postId, context)` returns the ordinary
anchored native post. `OwnDraftEntry`, `OwnDraftActions` and `OwnDraftInput` are exported from
`own-drafts.ts`; `OwnDraftQuerySchema`, `OwnDraftEntrySchema` and `OwnDraftResponseSchema` are exported
from `schemas.ts`. These are installed in the Kernel route type as `own_drafts.list` and
`own_drafts.resume`, not a new document or producer port.

`GET /v1/accounts/:accountId/drafts?limit=20&cursor=...` returns
`{state, viewer: {accountId, authnEpoch}, drafts, next}`. Each entry identifies the exact native thread,
opening post and current selected post/revision, discussion/review kind and opening/reply document kind,
bounded title, board title/Realm identity, save time, root document language, licence, Subject/media references,
and actual resume/edit/publish/erase paths. Lists read no document bodies. Public author lists still omit drafts.
The acting account must equal the selected account home, including organizations; native account Access retains
current session, scopes, standing and acting-organization consent. No arbitrary editor may list another account.

Decision: private draft pages use creation order, report preparing while source locators are pending, conceal
unreadable Subject context, and reserve document bytes for exact selection. Reply entries omit the thread title
rather than reintroducing retained opening text after deletion. The owning author-item locator has a dedicated
partial draft prefix, so published items, erased history and unrelated author items do not consume its raw budget.
The mixed-direction complete key is creation time descending, post identity ascending; two disjoint seeks share
a single raw budget of at most 20. Withheld or stale rows consume slots without refill. A sparse or empty page
may have `next`; clients follow it until null. A page failure returns the ordinary problem, never an empty list
or a cursor beyond the failed frontier. The opaque encrypted cursor binds home, limit, actual actor, client,
delegating principal, scopes, authentication epoch and home partition epoch.

Decision: a changed source or Subject identity observation consumes its selected raw slot without advice;
an exact resume changed during preparation returns 404 and requires an explicit reload.

`state: preparing` means locator coverage is incomplete. The page may already contain usable acknowledged
entries; an empty preparing page must not be rendered as no saved drafts. The source post's pending marker is
written with each revision and cleared only after receiving locator commit for the exact head. A partial
source-author pending prefix prevents delayed delivery from producing a false complete empty page even after
the historical census completes. Missing progress is unavailable. The default Content supervisor registers
`content.ownDrafts.repair` on maintenance every minute, with at most sixteen raw-20 source pages per invocation.
Repair checkpoints advance only after every receiving locator and source acknowledgement completes. Source
failures leave the same frontier retryable; account retirement uses the existing fence and late authored cleanup.
Repair reads native source primary keys and opens each source/author home separately. It does not retain bodies.

`GET /v1/accounts/:accountId/drafts/:id?threadId=...` returns `{post}` and an ETag containing its revision.
It checks private account, native ancestry/board/Realm and original Subject authority before the ordinary
native body read, and repeats account and exact Subject identity observations before returning bytes. Retained
native disclosure callbacks then qualify the original metadata and body against their original source rows,
revision, board title/security episode and freshly evaluated Realm authority. A newer revision cannot become
the baseline for the selected earlier bytes. Concealed/unknown selections
both return 404. There is no new retained-private-data exception. Bodies, SHA, node languages, media claims and
Subject references remain native. Root language in the locator is accepted only when its exact revision matches.
Nested language marks remain in the selected document. Both routes use `private, no-store`.

Resume/edit/publish/erase are navigation and current permission hints; commands independently authorize every
attempt before receipts. The list retains its prepared revise/erase checks through bounded hydration, then
evaluates them in the final retained draft snapshot after account and Subject observations. Account and board
partition epochs stay pinned. `readOwnDraftMetadata` and `readPost` expose an optional `RetainContentRead<T>`
callback in `reads.ts`; the callback's current reader preserves the initial native witness and accepts only
already-prepared native checks in its source snapshot. Existing callers and mounted DTOs are unchanged.
Save uses `POST /v1/posts/:id/revisions`, `If-Match: "revisionId"` and the native
idempotency key. To publish, deliberately submit `visibility: published` through that same command. A 412 leaves
the acknowledged server head available for explicit reload/recovery; it never overwrites the other device.
An uncertain write retries the exact body, key and If-Match. Own erase uses the existing DELETE post command.
Current source disclosure suppresses publication/erasure immediately, and locator delivery removes draft
membership without a second store or automatic publication.

Examples: a populated ready page has native entries and action paths; a complete empty page is
`{state:"ready",viewer,drafts:[],next:null}`. A withheld raw page may be empty with an opaque `next`.
An unavailable page is the ordinary 503 problem and retains the client's selection; exact retry repeats its
unconsumed cursor. Preparing is `{state:"preparing",viewer,drafts:[],next:null}` until coverage is repaired.
Revoked account/session admission returns the ordinary authentication/authorization problem; discard private
advice and keep unsent local text. A changed or concealed selected draft is the same 404 as an unknown ID;
restart the inventory explicitly. An uncertain save retries its original key/body/If-Match, then reads that
selected native post to recover the acknowledged result. These states preserve browser-local text recovery.
Web retains the page/composer consumer and its phone/desktop recovery review; this API does not install a page.

### Cost: listOwnDrafts

- Touches: two native account snapshots around one prepared account Access check; one actor-home selection
  snapshot with a partition point, two disjoint draft-index seeks, one progress point and one pending-prefix
  probe. For each of L raw candidates, one metadata disclosure (two source and three board snapshots), two
  prepared command Access checks, original-Subject Access preparation and three identity observations, then
  one retained source snapshot and one board recheck. Command checks evaluate in that final source snapshot,
  without preparing authority there. The application pool serves these homes; native Access also participates
  through its account/session/consent authority and Realm/membership/ban producers, including Auth's
  independently owned authority where invoked. Every source snapshot includes transaction begin, partition
  point, commit or rollback; each Subject transaction includes partition admission and commit or rollback.
  Checkout release precedes foreign preparation. Runner phases are private admission, raw selection, bounded
  hydration, final account observation, per-item Subject comparison/native qualification, cursor/DTO serialization.
- Bound: L <= 20, native ancestry H <= 33, Subjects S <= 128 and media IDs <= 32 per item. A metadata source
  chain is one thread, H post/head/decision probes and one revision probe; three chains are observed per candidate,
  and each prepared thread/post eligibility rechecks its own exact row. Include the existing Access producers'
  permission, account, membership, Realm and ban bounds for each invocation; these are not zero-cost
  callbacks. Each Subject observation uses its original partition and label/reference points and current Access,
  with no redirect substitution. Materialized Subject label maps participate in exact initial/final comparison;
  their producer's full label/reference rows and nested authority bytes count even though no labels serialize.
  Retained metadata/checks are O(L * (H + S)); raw locator rows stay <=20 and are not accumulated across pages.
  Body bytes are zero throughout list disclosure. Response strings are capped at
  512 title characters, 256 root-language bytes, native SPDX/128 Subject/32 media limits and a 4096-byte cursor.
  Work is O(L * (H + S)) bounded native probes plus nested authority; no author-history residual scan.
- Growth check: native outcome coverage is `test/content/own-drafts-http.test.ts`. Independent 256/1024/4096
  published/draft/erased/revision populations, strict physical-prefix plans, all participating pools and complete
  nested Access counters remain required before claiming the numerical examined-work ceiling. Raw and selected
  byte caps stay fixed; output count alone is not work evidence. Performance review of composed terms is requested.

### Cost: resumeOwnDraft

- Touches: initial/final account snapshots, one metadata and one native post disclosure (each two source and
  three board snapshots), original-Subject Access preparation and three identity observations, then retained
  metadata and post observations (each one source snapshot and one board recheck). The same application and
  nested account/Auth/Realm/membership/ban authority pools participate as in list; each native snapshot
  includes begin, partition admission, commit or rollback. The post reader can additionally consult the native
  rating-question authority for a citation, initially and finally. Runner phases are private admission, metadata,
  Subject preparation, body hydration, final account/Subject comparison, retained metadata, retained exact body,
  ETag/DTO serialization. No foreign checkout spans a native snapshot.
- Bound: one selected identity, H <= 33, S <= 128, one current revision with at most 2 MiB canonical bytes.
  Metadata disclosure reads no bytes; initial and final native post observations each load only the selected
  revision's <=2 MiB canonical bytes, never history. Count both physical revision reads, materialized documents,
  retained initial and final values, JSON parsing and response escaping (up to six output bytes per UTF-8 byte),
  plus all metadata and Subject label/reference bytes. All six source-chain observations and nested eligibility,
  account/membership/disclosure evaluations count; output limits do not bound their physical work. Denied private
  homes stop before source selection; concealed source/Subjects stop before body loading; stale heads return 404.
  The shared native reader may perform rating-question citation disclosure after body selection.
- Growth check: focused coverage pins exact bytes/revision, account isolation and concurrency recovery.
  Independent historical growth and serialization/pool accounting remain required; no scale pass is claimed.

### Cost: repairOwnDraftPage

- Touches: one progress primary-key read and one native post ordered-prefix seek; at most 20 independently
  anchored current post/thread/revision reads, 20 receiving author commands and 20 source acknowledgement
  commands, then one conditional progress command. Fenced authors additionally use the existing late-erasure
  item registration, authored cleanup and resolution. No receiving command holds its source connection.
- Bound: raw keys <= 20 and at most sixteen pages per scheduled invocation. Each source uses exact post,
  thread and current revision keys; only draft source projection parses up to 2 MiB canonical bytes to extract
  root language. Native commands include receipt, partition, event and account-erasure fence work. An erased
  source creates no draft membership. Failed pages do not advance progress; receipts protect completed receiving
  work on retry. Maintenance never enumerates revision history or author history to fill a list page.
- Growth check: native pending/repair outcome coverage is included below. Separate three-scale repair,
  late-erasure cleanup and uncertain receiving/source retry measurement remain required with native seeding.

### Cost: readOwnDraftSource and acknowledgeOwnDraftLocator

- Touches: source projection opens one repeatable-read home, partition point and exact post/thread/head join;
  acknowledgement opens a separate source command with one guarded post update and a registered event.
- Bound: at most three source records and one current document <= 2 MiB, independent of revision history;
  one source command per delivered native state. The update requires the observed revision, so it cannot
  acknowledge a concurrent save. Live author-item delivery includes these terms in addition to its receiving
  locator command, fence, receipt and event work. Exact receipt replay still precedes no required authority:
  these are internal projection commands, never person-write substitutes.
- Growth check: the focused native journey exercises real source delivery and exact retry. Independently grow
  published history and revisions for projection/acknowledgement costs before adopting a physical-work ceiling.

## Private discussion positions

`PUT /v1/threads/{id}/reading-position` saves one explicit post for the acting account, or clears it with
`postId: null`. The matching GET returns `none`, `saved` with a current post ID, or `restart` for a readable thread
whose saved post is unavailable. Opening a thread never saves a position. Account erasure removes the same rows.

`GET /v1/me/thread-reading-positions` lists those positions in ascending thread ID order. It returns private,
no-store `{items, next}` pages. Each item contains the thread ID, nullable title, discussion or review kind and
a saved or restart position. The list omits inaccessible threads and openings. A withheld post or ancestor
leaves only restart. If an author deleted a public parent, an otherwise readable reply can remain
reachable through its placeholder. Both disclosure rounds must agree on that ancestry and the exact
metadata read must still admit the reply and its current revision. A deleted opening or target cannot
qualify this way. Opening the thread or [locating the post](#linked-post-location) checks access again.

Omit the cursor on the first request. Continue with `next` until null, including after a short or empty page.
The encrypted cursor binds the account, client, delegation, authentication epoch, home partition epoch and page
size. Invalid, expired or mismatched cursors return 400 `invalid_cursor`. The page exposes no total or timestamps.

The account range seeks strictly after the last examined thread in the existing `(route, account_id, thread_id)`
primary key. Selection and final confirmation each read at most eight rows and one lookahead. Two native header
rounds batch the selected threads, publication places, openings and up to 33 post levels per saved target.
They compare current disclosure witnesses without loading post bodies. Only the account and returned threads
contribute session anchors. The account owner and session fence are checked before returning the page.

## Private unread markers

`GET /v1/threads/{id}/read-frontier` observes a signed-in reader's explicit boundary. A marker
`from` a post starts there. A marker `through` a post starts strictly after its native creation
timestamp and ID. A readable opening is required. The response distinguishes no marker, restart after
a lost source, a disclosed next post, more replies to examine and a currently exhausted range.

`GET /v1/me/thread-read-frontiers` selects four account keys in thread ID order with one lookahead.
The encrypted continuation binds viewer, client, delegation, authentication epoch, page size and home
epoch. A bounded seek per selected marker takes at most 20 successors and one lookahead in one native
snapshot. Both endpoints use the position reader's two disclosure rounds over at most 168 opening and
post references before deduplication. A sparse window with more candidates uses the existing encrypted
thread posts continuation after the examined range. No concealed ID or timestamp is returned as a key.
The list omits unreadable openings and never refills. A readable candidate that changes between
the two rounds requires a fresh request. The exact [Post metadata read](./reads.ts) checks any
protected target that needs a buyer benefit and any candidate below an erased public parent. This
adds at most one point read per such target, even if both conditions apply. Page grants and bodies
are excluded. The reader checks the selected marker versions, owner and current session before
returning private, uncached results.

`PUT /v1/threads/{id}/read-frontier` takes `expectedVersion` and a nullable `mark`. The first write uses
a null version. Clear sends a null mark. A stale observation returns 409. The saved reading position,
Inbox, watches and progress have independent lifecycles. An ordinary read never advances any of them.

## Private Realm lists

`GET /v1/me/discussion-lists` returns up to eight personal slot numbers, versions and names. Only an
explicit `slot` selection resolves its one to four ordered Realm IDs. Each active head must survive a
second current Community read with the same revision. Missing or changed sources leave an unavailable
position. The response includes no stored Realm labels. A changed list version invalidates the selection.
The [Following panel](../../../../apps/web/src/library/following-reading/mixed-reading.md) additionally
requires a current Realm follow before showing a source. A stored ID grants no authority to read it.

`PUT /v1/me/discussion-lists` takes a slot, expected version and either a complete list or null to
delete. A new list uses a null version. A name is trimmed and contains 1–64 Unicode characters.
IDs must be distinct and currently readable on save. Removing a list does not require access to its
former sources. Replacing a different version returns 409.

Both private commands use account update authorization, owner-scoped command receipts and the account
erasure fence. Changes assign a fresh version and emit an empty owner event. Exact retries retain
the original command identity. The bounded account cleanup includes both tables and their history.

## Current thread reading page

`GET /v1/threads/{id}/reading-page` composes the existing `readThread` and encrypted-cursor `listThreadPosts` readers.
It returns the opening plus at most 20 raw replies, excluding the opening from the reply list. Oldest first is the default.
Its first native list request selects 21 rows to account for the opening's list slot. Each continuation
selects 20 after its original cursor. With `sort=new`, the indexed seek excludes the opening and selects
20 replies in descending creation time and Post ID order. Pass the same sort to
`GET /v1/threads/{id}/posts/{postId}/location` to resolve an exact reply in that order.
Each cursor is bound to its order. A refused reply position returns `400 invalid_cursor` on the reading page. Restart from the first
page without changing the requested thread. The raw Post list keeps its separate `invalid_request` contract.
The reading page never concatenates pages or accepts a client-selected post-ID batch. `target` carries the board's current
security revision, and each available post action reference carries the exact disclosed source revision.
The mounted `thread.reading_page` composer is `readContentReadingPage(dependencies, threadId, actor, deadline, cursor?, sort?)`;
Web consumes its generated response. Native/rendered acceptance stays with the controller.

For an unmetered reading page, the driver names the fixed chain statement, the four
kind-specific batch statements and the signed discussion query on each physical connection. Only the SQL plan stays on
the connection. Each read still sends its own parameters, reads current rows and pays for
each authorization. Inside each Content repeatable-read snapshot, a signed direct reader can
verify a containing Realm's current head and lifecycle in one eligibility statement. The
prepared lifecycle, protected ban, Realm grant and each independent source disclosure remain
mandatory. A head consumer and metered work retain the separate statements. With an empty
group inverse and no Global, delegated or explicit branch, the ordinary root and Realm
checks use the same direct point formula at their own authorization times.

Personal data is bounded to the current actor and this page. One deduplicated Accounts summary call admits at most 21
author identities. Existing viewer-reaction and reaction-count readers receive at most 22 targets (thread, opening,
and 20 replies). The opening's post reaction remains distinct from the thread reaction. The current board slow-mode
summary gives context. Reply eligibility comes only from the mounted parent-thread action, and the command remains
authoritative for admission. Author review citation retains the existing disclosed `readThread` value.

The mounted signed page closes the first interval and checks envelope bounds before the first
[Watch point](watch.ts). After hydration, probe the edge directly after fresh Thread disclosure,
before the last interval closes. Keep the last successful point's Thread anchor. An edge failure
or change makes Watch retryable. A lost Thread conceals the page. Charge up to two viewer-home
seeks, none for guests. Standalone Watch and selected cards retain independent checks.

The page reads personal choices independently of public totals. A successful signed-in slot read supplies
`viewerReaction` on each available target. A kind records the reader's choice and `null` confirms no choice.
Guests, withheld entries and failed slot reads omit the field. Mounted action permissions still govern voting.
A new discussion can therefore receive its first vote while the count worker has no entry for it.

If any live target lacks a native total row or the count read fails, `currentness.reactions` is `unavailable`.
The page omits aggregate `reactions` and returns `reactionsAsOf: null` while retaining confirmed personal choices.
A failed private read also leaves the component unavailable. A covered zero appears only after native confirmation.
Following and selected-card reads retain their own failure and retry contracts.

The [native first-vote journey](../../test/content/reading-vote-coverage.test.ts) checks a new page, a
missing opening count, fully covered totals and a confirmed zero after clear. It switches between two
accounts and a guest, loses and retries each write response, and checks aggregate and personal read failures
separately while the source and exact action references remain available.

Action projection receives the production Kernel's complete mounted resource and binding catalogues. Parent-post
creation is evaluated on `content.thread`, matching the command anchor. Guest sign-in state comes from the mounted
route's security declaration; resource permission comes only from `readViewerActions`. Missing catalogue/security
metadata or a dependency failure makes the action component unavailable. Private reads and operation results are not
used as permission evidence.

The request URL is capped at 8 KiB; the cursor is capped at 4 KiB. Reply, identity, action-reference, and JSON bounds
are checked before identity, watch, slow-mode, and viewer-action hydration. There are at most 22 action/reaction
references and 21 unique author identities. The full JSON cap is
`21 × MAX_DOCUMENT_BYTES × 6 + 21 × 32 KiB + 256 KiB`; the six-byte factor covers JSON escaping. Preflight measures
the actual mounted operation and metadata projection and reserves 16 KiB for reaction fields within the envelope
allowance. A serialized author summary must fit 32 KiB. Native content can scan at most 200 ordered candidates per
`listThreadPosts` call; the reading
composition calls it once for the response and once for its final check. Each exact candidate disclosure retains the
existing maximum of 33 post rows per path in each internal observation. Sparse pages can examine up to 400
candidates across both calls. Each observation, including any exact fallback, has its own ancestry and Access work. Reaction counts use one target seek per
target in each represented content partition (at most seven kind rows); own reactions use one viewer-home batch.
Accounts, handle claims, avatars, verified Subjects, Access preparation, mounted bindings, watch state, and slow-mode
admission retain their source owners and may span their represented homes. No table scan or unbounded identifier
fanout is added.

The initial and final thread, board, and selected cursor page must retain their native witnesses after identity and
authority hydration. A changed selected source fails with a safe retry; a concealed target remains not found. Watch
and slow-mode observations are independently rechecked and become unavailable if they changed. Component currentness
is explicit. Content, Accounts, Access, reaction totals, watch, and slow-mode observations do not share a fabricated
cross-home transaction. A continuation certifies only its newly selected page, not entries returned on earlier pages;
commands remain authoritative if a source changes after this response.

Decision: final confirmation retains server-only native chain and raw candidate/frontier witnesses; reply cursors
bind the account, client and authentication epoch, and selected card keys are copied before asynchronous hydration.
The witnesses include unreadable candidates, selected ancestor identities, heads and security revisions, and citation
disclosure. They add no public fields, source selection rounds or foreign preparation inside a source checkout.

Decision: The envelope includes the existing board slow-mode summary as advisory context; only the mounted parent-thread
action represents reply eligibility, and the command remains final for admission.

The same producer exports `createContentReadingCardBatch(dependencies, selected, actor, deadline)` and the exact
types `SelectedReadingCardReference`, `ContentReadingCardBatch`, `SelectedReadingCardBatchResult`, and
`SelectedReadingCardReaction`. A selected
thread key retains its original thread ID, place ID, opening revision ID (or `null` for an erased placeholder), and
optional Subject ID. A selected post key retains its post ID, parent thread ID, place ID and current revision ID
(or `null` for an erased placeholder), plus the exact opening revision of its parent thread. The raw batch is capped at 20 before native reads; exact duplicate keys
collapse in input order and a conflicting duplicate is invalid. `finish()` performs the final source checks after
the consumer has assembled its own context.

Subject supplies its selected Subject ID and place; Home supplies its selected thread or post keys and keeps its own
review-target and parent context. The batch returns identity summaries, thread/opening/post reactions, mounted action
states, parent-thread reply state, current watch state and final source anchors. It invokes native readers directly,
uses the production Kernel's resource and binding catalogue, batches Accounts and reaction reads, and never invokes a
full reading page for each card. Conversation activity keeps contribution coverage. No Search publication is needed.

Missing or concealed initial/final sources return only the selected key with `state: "withheld"`; erased native
placeholders return `state: "erased"` without body, author, reaction or post controls. A readable source or place
that changes during hydration fails with `dependency_unavailable` so the caller can retry its same selection. Missing
reaction-total coverage makes the reaction component unavailable and carries no counts or viewer selection. Missing
action, Accounts or watch dependencies keep their component unavailable; no role or ownership inference fills it in.
The final thread, post, place and watch reads retain independent native observations and anchors, not a cross-home
snapshot. Existing write commands reauthorize every action.

Decision: The shared batch accepts at most 20 deduplicated exact thread/post references; Subject references retain
their Subject key, Home retains its own parent/review context, concealment withholds an entry, and readable changes
fail closed for retry.

Decision: the receiver/response alias uses the emitted reading-page declaration and native post locator; broader client mirrors remain until full source publication.

Decision: duplicate mention identities keep the first disclosed row; mixed document-media availability keeps available images and readable text, and only a failed presentation read marks the page unavailable.

### Cost: selected current-thread cards

- Touches: let R<=20 be raw selected references, H<=R distinct parent threads, P<=R selected posts, B<=H represented places,
  A<=3R distinct authors and X<=3R live reaction targets. A thread group reads its opening once; a selected post
  reads its exact current ancestry. One initial and one final pass use the existing `readThread` or
  `readSubjectThread`, `readPost`, and `readBoard` readers. Each exact source reader retains its own initial/final
  native disclosure and Access work. A post disclosure can inspect up to 33 ancestry rows, so the two external
  passes can inspect up to 132 ancestry rows per selected post, or 2640 at P=20, before the reader's other parent,
  place, Realm, membership and Access work. No page candidates are scanned and no earlier card is repeated.
  Initial source processing is sequential and retains only exact source witnesses, original IDs, revisions,
  security revisions, anchors and small hydration targets after each native reader returns. At most H opening bodies
  and P selected-post bodies are read per external pass, each admitted by `MAX_DOCUMENT_BYTES`; each exact reader
  also performs its own native recheck, so body reads and parsed-document allocations must include both internal
  observations. The final pass repeats those bounds. The output does not copy source bodies or protected history.
  Accounts receives one deduplicated batch of A<=3R authors and retains its account, handle-claim, avatar, optional
  Subject and final-account checks across their native homes. Reactions cover X<=3R thread/opening/post targets:
  own slots use one viewer-home batch and counts use one target seek per represented content partition, at most 60
  partitions and seven kind rows per target. Missing target coverage is unknown, not zero. Mounted actions receive
  at most 3R<=60 exact resource references in one `readViewerActions` preparation; operation bytes are measured from
  the mounted bindings before hydration. Authenticated watch uses at most two existing point reads per selected
  parent thread, each retaining its native thread and account authority work. Optional identity, action or watch
  failures return explicit unavailable state and no stale positive controls.
- Bound: the JSON envelope is preflighted against the mounted catalogue before source reads and bounded to 8 MiB after
  hydration. It reserves 32 KiB per author and 16 KiB per reaction target; source bodies and every nested native
  query remain charged even though they are not serialized in this projection. Cross-home observations are
  independent. A later command remains the final authority check.
- Growth check: the retained native acceptance independently grows unrelated rows, selected retained history,
  author/media, identity/source/authority and relevant membership/ban/repair histories at 256/1024/4096 while fixing
  candidate/output limits, represented homes, selected/context keys and admitted bytes. Include populated, empty,
  withheld, stale and same-input retry paths, cold work, every participating pool and actual registered runner phase,
  SQL/control, preparation/evaluation, physically examined rows and raw/materialized/retained/serialized bytes and
  body copies, including discarded work. Use shared catalog classification, async-context background attribution
  and the established invisible-MVCC exclusion. No executed growth measurement is claimed here.

### Exact Thread and Post metadata

In each ordinary source snapshot, `read-chain.sql` can return a Thread and its selected Post in one dispatch.
An opening follows the Thread's actual first Post ID. A requested Post must have that exact ID and belong to the
selected Thread and route. Each row keeps its native moderation, availability and current head evidence. Both
modes select metadata only. A separate exact revision probe checks the Post parent, including for catalogue
and chapter authorizations. Only a later authorized body read may select canonical bytes. Ancestors still require
a terminal null parent and at most 33 Posts in total. Metered Realm and Subject reads keep their existing point
dispatch and accounting.

### Published discussion reply pages

Batch 2–21 ordered discussion keys for available published Posts with unrestricted heads.
Walk distinct parents once per depth to null. Use exact reads for missing, cyclic, foreign,
moderated, erased, protected, draft or oversized paths. Preserve metering.

Refresh Access and Realm per unmetered guest or direct member round. Batch Posts and ancestors.
The [public floor](../../../../packages/access/src/policy-evaluate.ts) skips only redundant purchase
probes. Keep identity, scopes, membership, denials and live time. Verify signed
account home, state, creation, fence and epoch. Check Realm, Thread, access and chain fingerprints.
Block ineligible subtrees. Fail closed. Purchases never grant ancestors or Threads.

On each side of hydration disclose the Thread and probe author erasure before the range.
For direct members the [opening seek](read-discussion-heads.sql) keeps raw microsecond keys,
including one lookahead before any filtering. Join only consumed rows to current revisions and
restrictions. Release before Access preparation. Reopen exact IDs on another snapshot. Only an
uncited published opening with unchanged chain, place, epochs and complete order without refill
or enrichment may close in that snapshot. Decide Posts then Thread before bytes. Recheck Realm
independently. Keep separate checks for lists, delegation, barriers and other compositions.

For a full direct opening the [action reader](viewer-actions.ts) reopens all 21 exact heads
under its own snapshot. Require all ancestors in the set. Resolve one publication place and
ban, then evaluate Realm, Thread and every Post path. Share preparation only between the two
native owners here. Consume the Post results once on this client and instant. Keep every
mounted operation check. Changed or incomplete paths use the ordinary source readers.

Retain at most 21 decoded unrestricted published uncited documents per member request. Match chain,
revision, epoch and [SHA-256](../../db/content/schema.sql) after fresh authorization. Rebuild metadata.
Clear references on exit. Never cache decisions or personal choices.

Compare the exclusive start, ordered times and IDs, inclusive end, both epochs and disclosure witnesses.
Reject any change. Only a direct signed opening with the same published opening and 20 published
replies in both rounds can gain a continuation beyond that end. Return the final encrypted cursor
in that case. All other cursor-presence changes fail.

On that opening alone, an advancing activity head permits one strict reconfirmation of the new
observation. Require the same Thread, policy, security revisions, Realm, board generation, partition
and epochs. Exact count and coverage generation must increase equally. Require a later event position.
A repair cut or further change fails. Only the producer supplies the figure. The
[native append case](../../test/content/conversation-activity-native-source.test.ts) checks the
original revisions, private choices and body reads, then follows the cursor to the concurrent reply.

The [native reply-page check](../../test/content/post-page-batch.test.ts) exercises two children sharing off-page
ancestors, an independent sibling and a Commerce failure on a protected reply. It checks both signed batches,
rejects an edit or denial during hydration and retains the guest's independent result. It also changes client, account and
authentication epoch, withdraws an ancestor during guest and member reads, and inserts an invisible draft during hydration.
Withdrawn and erased slots must withhold personal votes and controls, even when adjacent replies remain votable.
The [discussion journey](../../test/content/discussion-vote-journey.test.ts) records a full guest and member
page and the exact return cursor under `REZICS_DISCUSSION_TIMING=1`. Its SQL trace and repeated handler timings
run separately.

### Cost: mounted thread reading page

- Two `prepareThreadPostPage` calls each select and confirm the Thread with fresh evidence. A published
  interval reads at most 100 distinct Post metadata keys across at most 33 ancestry batches per observation,
  plus one thread probe and one head batch. Charge the initial metadata check, the disclosure snapshot and
  retained recheck independently when present. Authorize Posts and ancestors, confirm the Realm and
  batch missing bodies once per phase. For eligible direct members charge one viewer-home snapshot
  (partition and account) and one [Access decision](../access/README.md#read-decisions-prepare)
  over at most 100 Posts per phase. An unchanged, uncited signed opening with 20 unrestricted
  replies uses two decisions including the opening, no Commerce probes, one opening body,
  two point reopens, two erasure checks and one batch of 20 reply bodies. Two opening seeks
  and two exact reopens check 84 heads and restrictions across four Thread snapshots. The action
  snapshot checks 21 more, with one container key for 22 references. Charge fallback sources,
  off-page ancestors, exact reads and buyer facts. Continuations read their own opening and replies.
  Count Accounts, Semantic/citations, watch, slow-mode, action and reaction reads on their own homes.
  Charge one activity selection and at most two confirmations of one Thread and policy under the same
  deadline. Each uses its own [native snapshot](#installed-conversation-activity-batch).
- Bound: preserve both original rounds of at most 200 raw candidates, one 21-row initial output interval or 20-row
  continuation interval per round, at most 21 authors and 22 action/reaction targets, the existing document/identity
  and response byte caps, and the encrypted post cursor. Candidate/frontier witnesses retain at most 200 ordered
  time/ID keys per round. Native source witnesses retain metadata for the admitted ancestry, never another body
  copy. A changed raw interval or disclosed source fails for retry even if its visible output is unchanged.
  These are source-derived cardinalities, not ceilings for total examined work or measured physical rows.
- Growth check: `thread-reading-page-native.test.ts` supplies mounted persona, exact revision/cursor, withheld and
  erased reply, selected-ancestor and invisible-candidate interleavings. It does not establish the independent
  256/1024/4096 physical-prefix journey. That acceptance must derive the entire nested caller cost before selecting
  ceilings and capture all dimensions and paths listed for selected cards above, including retained source history,
  unavailable dependencies and source changes during final confirmation. Native/rendered and growth execution
  remains controller work; source, emitted declarations and installed typing do not establish those outcomes.

## Home and Subject conversation activity

Home uses the selected Feed references and Subject uses the selected native thread rows. Both bind the installed
conversation-activity witness before page hydration, confirm it after source, place, Realm and viewer disclosure,
and retain the native page's order and cursor. A current public cohort carries exact or lower-bound reply count and
the original last-contribution time; incomplete cohorts carry no count or time.

Decision: Home and Subject cards show conversation details only after a final public-cohort witness; stale or failed
activity retries the same page frontier, while incomplete activity stays withheld.

### Cost: Home and Subject conversation activity assembly

- **Touches:** compose selected Home/Subject references, both activity snapshots, all page hydration and final
  source/place/Realm/viewer disclosure. Charge existing native batch helpers, Semantic, Accounts, Access, media,
  citation and reaction callees, every participating pool/control/runner phase, full-body reads and serialized bytes.
- **Bound:** derive from selected T <= 20 native thread keys, represented homes H <= T, fixed page budgets and the
  installed producer limits. Preserve physical-prefix bounds for initial/final observations. Include duplicate keys,
  known-zero/lower-bound/withheld, sparse, guest/private, dependency-failure and exact retry branches. Output length
  alone cannot bound authority/history work.
- **Growth check:** independently grow unrelated threads and posts, selected contribution history, account
  authority history, source repair backlog, other watches and other follows at 256/1024/4096. Keep T, H, page limits
  and admitted bytes fixed. The [consumer fixture](../../test/content/conversation-card-growth.test.ts) measures
  the first complete request to each page and records all subsequent SQL, control, plan and JSON work.
  [Feed growth](../../../../docs/feeds.md#cost-home-and-subject-conversation-activity-assembly) covers the operation and
  its selected inputs. Producer repair measurements stay with their original owner.

## Current Home personal Library composition

Decision: Content composition installs existing Semantic summary/observation readers, visible Rating questions, the standard vote ID and the required Semantic-backed Realm identity reader; Content's pure feed contract depends only on Library and Semantic contract entries, carries the exact Library card and viewer-action value types, and keeps Search's closed Collection summary as the runtime source. Client FeedPage/FeedItem aliases prefer concrete mounted fields and use Library fallbacks only for unknown fields across all Home ServerFns.

Decision: the mounted Feed viewer-actions schema imports Library's public schema adapter directly, keeping the wire schema out of Library's runtime barrel cycle.

[Current Home personal facts](../../../../docs/feeds.md#current-home-personal-facts) owns the
response and full per-page cost. `feed-viewer.ts` calls the installed native personal-actions
reader once per authenticated Home page and retains raw duplicate occurrence keys. Final
Home source loads use the original cursor operands and repeat actual content/Subject and
Realm/publication disclosure; no private overlay can admit its own source. Required
Content-owned enrichment ports keep Semantic summary observation, visible Rating questions and
the standard vote question installed once. Realm lifecycle receives the Semantic identity
mapping through its composition adapter, retaining the original pool and lifecycle deadlines.
The mounted `FeedPage` schema consumes Search's public Collection summary and Library's current
viewer-action schema. The pure Content contract represents the Search envelope with Library's
public card type, avoiding a dependency on the Search adapter; Library's viewer-action page is also
published by its contract entry. The official Client carries those concrete fields to
`readHomePage`, `readPublicHomePage` and `readPrivateHomePage`, using its Library aliases only
while a mounted declaration remains unknown. Web derives its page from the installed client
response rather than introducing another DTO.

## Exact post contribution attribution

Decision: receive the shared receipt keys and thirty-second test request budget through the existing authored
erasure, native-operation HTTP, admission HTTP and native growth suites. Batch post/parent attribution remains
the exact-point assembly contract; fixture setup failures remain distinct from its assertions.

Decision: direct Content test Kernels use the shared thirty-second request budget. Thread and disclosure drivers wait
for started fixture operations before stopping their real Auth hosts and pools, and teardown releases every owned
resource even when one cleanup step fails. Thread traces identify the native outbox fence from its executed CTE shape,
retain the exact SQL observed for fault injection, and use the declared fence parameter order without inventing a
command stage.

Decision: the ordinary exact post point read receives the public Accounts attribution contract. Native author IDs
remain required by authorization; `ContributedPostResponseSchema` publishes the separately typed serialization.
Explicit deletion removes `authorId` and supplies the id-free deletion label. Missing/pending attribution remains null;
the exact body, licence, revision, digest and references survive. The mapper never asserts a public value is a native
`PostEntry`. Parent attribution requires the ordinary disclosed parent in the same thread; an inaccessible parent
adds no identity context. After the shared Accounts batch, retained native authority checks the parent and then the
original child. A changed child fails closed; loss of optional parent context does not invent a deletion.

Cost: one original post disclosure, at most one original parent disclosure, their retained native rechecks and one
Accounts batch containing at most two distinct anchors. Accounts partitions the deduplicated batch by actual route,
with at most two indexed partition reads here (plus normal driver preparation). Each original/retained Content read
includes its complete ancestry, Board/Realm/Subject/Access and transaction work. There is no per-row page hydration,
new runner or cost ledger. Native point response coverage reuses the account-erasure authored-post suite; the compact
projection tests preserve exact bytes and unknown/deleted/parent distinctions. Threads owns broader page/history
assembly and its native growth and current-reader acceptance; source publication does not close that acceptance.

Decision: reuse the native erasure suite for the exact point response and its shared disclosure worker's dedicated
receipt-key fixture, matching the native HTTP fixture. Existing projection tests cover unknown/deleted identities;
workspace declaration publication covers compiler-only query annotations without adding a mirrored runtime test.

## Native Knowledge first loop

### Publication preview and confirmation

`GET /v1/accounts/{accountId}/knowledge/notebooks/{notebookId}/documents/{documentId}/publication-preview` uses
current owner authority with `account:update`. The request names the selected revision, observed head and observed
public pointer. The owner receives the prospective shared public projection and a digest in a private response.
The digest binds the source identity, lifecycle generation and current projection policy. Previewing never writes
a public selection, an outbox event or a media retention marker.

Positive `publication:select` requires the preview digest. Replay checks the exact native receipt under the current
owner fence before re-projecting. Fresh selection runs the same preview checks and compares the locked head, pointer
and lifecycle generation. Withdrawal uses its existing pointer and head preconditions.

- Touches: the exact owner, notebook path, saved revision, public associations, one-hop references and admitted images.
- Bound: at most 65 source Subjects, 64 reference entries and 32 managed images per projection. The command adds one
  exact receipt lookup and rechecks policy once per attempt. No private tree or outgoing target references are loaded.
- Growth check: the mounted preview, public reading and Media cases use the same fixed source neighborhood. Preview
  additionally verifies zero changes to publication rows, selection, receipt and outbox, and exact media retention.

`knowledgeRoutes` mounts native account-home notebooks, private documents and immutable canonical revisions.
Writes use `account:update`, native receipts and structure/head/publication CAS; owner reads use `account:read`.
Public reads select the current publication, check anonymous Subject authority and recheck the pointer/digest.
They omit notebook/account identity and depend on current Content selection, including while Search is paused.
Knowledge permits 32 primary placements per ancestor chain and 64 revision Subject references plus the notebook
Subject. Notebook size is uncapped; canonical bytes use the existing 2 MiB validator.

### Trash and restore lifecycle

[Access and lifecycle](../../../../docs/knowledge-workspaces.md#access-and-lifecycle) owns the product contract.
Native `documents/{id}:trash` and `:restore` require expected structure revision and lifecycle generation. They lock
the notebook then the keyed document and authorize current ownership/retention before receipts. Trash updates the
selected root immediately; current ancestor eligibility conceals every descendant without walking it. Leaf restore
is synchronous. Nonleaf restore persists an owner-scoped operation and a placement-keyset frontier, advances at most
64 direct children per native command, clears each live descendant's publication pointer and advances its lifecycle
generation, and reopens the root only after the final frontier page commits. Independently trashed roots are skipped.
The owner `/lifecycle` read returns only processed/pending counts while traversal runs. Restore keeps identity and
private revision history, respects the strict 30-day deadline and purge fence, and never republishes. Legal hold is
preserved; it suspends future automatic purge, not the restore deadline. Existing notebook locks, current Access and
ancestor eligibility fence subtree edits, insertion and moves while the root is hidden; unrelated branches proceed.

Cost: one notebook/document lock, at most 32 keyed ancestors, one indexed child page of at most 64 rows, and at most
128 registered lifecycle/publication events per restore page. No reference traversal, sibling-wide read, body rewrite
or second worker runtime. Source selection, history, outlines, export/copy and discovery share current lifecycle
eligibility. Historical outline cursors advance over hidden rows. `test/content/knowledge-lifecycle.test.ts` pins
subtree concealment, persisted progress/resume, nested trash, unrelated work and old-publication retirement alongside
leaf replay/denial, retained history, legal holds and expiry/purge guards. Native, browser and growth checks run after
landing; the real relay/default-worker races remain deferred verifier evidence.

### Single-document export and copy

`GET /v1/knowledge/documents/{id}/export` returns `knowledge-document-export-v1` as canonical JSON, selecting the
current eligible publication, optionally pinned by `revisionId`. The equivalent owner document address ending in
`/export?revisionId=...` requires an exact own revision and returns its authoring representation. Neither path
upgrades a public request to owner bytes. Both use `private, no-store` and record source session positions.
The wrapper and Document have independent validators; the wrapper digest excludes only its own `sha256` field.
Its selection digest names the actual exported Document representation, including any disclosure redaction.

`POST /v1/knowledge/notebooks/{id}/documents:copy` accepts an exact `source` selector, an expected destination
structure revision and a nullable parent placement. It shares the create transaction, account update authority,
ancestry bound, structure CAS and registered document-created event. The stable receipt digest binds the destination
notebook and original request, including the selected source revision; concurrent same-key delivery creates one
private document and returns one result. No source grants, child documents or sibling content are copied.

Revision-owned `reference_manifest` and `copy_provenance` accompany canonical Document bytes. An immutable generated
`block_ids` projection, derived only through Document child nodes, proves exact block existence without loading a target body. The registered
`rezics.knowledge.reference` version `1` component carries only a local reference ID; the manifest owns target kinds,
roles and exact selections. Public reads, exports and copies share one projection: metadata-only one-hop current
target checks preserve eligible locators and replace withheld targets with null and an unavailable marker. Public
provenance is withheld unless its original public selection is still eligible; authoring provenance stays private.
Media nodes become unavailable markers in public projections because Knowledge has no native media claim destination.
Other opaque authored extension payloads, mathematical source, licence and language round-trip through Document.
Copy regenerates node/reference identities, manifest source anchors and fragment links while retaining exact external
citations. No Markdown artifact is offered; the installed Document package has import only.

Cost is proportional to one bounded body (2 MiB), at most 64 references and one placement path (32 rows). Each
managed document/revision target uses two exact publication metadata reads and at most 65 Subject identities per
currentness round; no target body, target manifest or outgoing reference is loaded. The shared destination write
reads only its notebook, parent path and indexed sibling maximum. `test/content/knowledge-portable.test.ts` pins
artifact validation and local remapping; `test/content/knowledge-transfer.test.ts` pins native owner/public selection,
private copy, CAS, replay, target withdrawal and disclosure. Native acceptance remains controller-deferred.

Decision: Knowledge route schemas are memoized factories over the portable references/provenance schemas and are
constructed during route installation; report repeated-query keys are derived from the page schema at installation.

### Notebook reorganization and revision recovery

Decision: preserve current adjacency reads and record each revision with a copy-on-write AVL sibling root in
`versioned-outline-order.ts`; Knowledge keeps its native adapter. Keep bounded order-key rebalancing local and
body/publication history independent from structural moves.

`POST /v1/knowledge/notebooks/{id}/placements/{placementId}:move` moves or reorders one stable placement with a
structure-revision precondition and optional sibling anchor. Each successful structural write records an immutable
revision and a copy-on-write AVL sibling root; bounded order-key rebalancing touches only nearby siblings. Historical
outline reads page that exact root, while structure history pages revision metadata and bounded placement changes.
Private document history lists immutable revisions, and compare returns the exact bytes and digest for two owned
revision IDs. These reads require current notebook authority and recheck current Subject eligibility. Moving a
placement does not change ownership, body revisions, or explicit publication selection.

Native recovery coverage is in `test/content/knowledge-history.test.ts`: nested moves and reorder retain identity,
reload exact old and current structures, compare exact body revisions, preserve publication selection, exercise
receipt replay before structure CAS, and reject cycles. The implementation worker leaves native acceptance to the
controller.
