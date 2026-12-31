# Show current contributions and translations

Use [author items](author-item-reads.ts) to locate contributions. Validate the exact revision and current parent
before attaching public attribution or private reader actions.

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

Author source snapshots use one deadline-bound connection lifetime; expired or uncertain reads discard the
client, while rollback stays bounded by the original deadline and preserves the primary error.

Anonymous native author pages issue a signed exact-cohort selection bound to the author, view,
original cursor and native source observation; the private overlay consumes that selection without rereading
the author frontier. This requires an additive `actionSelection` in [`author-item-reads.ts`](author-item-reads.ts) and its public schemas.

Source partition identity and epoch are checked across one private assembly; positions may advance
between its reads but cannot move backwards.

Anonymous `GET /v1/accounts/{accountId}/posts` and `/threads` issue the optional public `actionSelection`
only for a nonempty admitted page. Its `references` are the exact native thread/post, board, opening revision
and authored revision; `proof` binds their order, author, public view, original cursor, author partition epoch
and a digest of the native source observations. It expires with the existing fifteen-minute cursor protocol.
It contains no own slots or action advice. Empty/private selections do not issue a proof. This adds no author
enumeration and does not move or refill the existing frontier.

`POST /v1/accounts/{accountId}/contribution-actions` (`author_contributions.actions`) accepts the closed
`{view: 'posts'|'reviews'|'discussion', order?, cursor: string|null, references, proof}` request. Input and response
are defined in [`author-contribution-actions-schema.ts`](author-contribution-actions-schema.ts). This is a private, no-store selected read, including
for anonymous callers; it writes no command or receipt. Duplicate/oversized or altered selections fail before
native enrichment. Another author is concealed. Native anonymous source disclosure and Accounts publicViews
are required even for the author or an editor. The producer verifies the signed observation, runs the unchanged
`createContentReadingCardBatch` selected/finish protocol under the current actor, then repeats full anonymous
row/ancestry/place disclosure and Accounts publication checks. Withdrawal or changed exact sources fails the
cohort without a replacement frontier. Shared own-reaction, aggregate freshness, action and thread-watch slots
retain their native current/unavailable/anonymous/sign-in/denied meanings. Readback does not acknowledge a command.

The [Web action reader](../../../../apps/web/src/accounts/public-profile/contribution-actions/wire.ts)
sends the selection through the generated client with caching disabled. A non-200 or malformed response
fails the read. Never infer an allowed action from a previous selection.

### Cost selected author private overlay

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
  same-input retries and discarded work.

Use separate review Subjects for each action case to respect the live author and Subject slot.
Check Posts, Discussions and Reviews with anonymous and signed advice. Exercise missing aggregates,
reaction recovery under the original key, reaction freshness, watch readback and report or reply receipts.
Change credentials, the account, source revision, immediate parent or publication during enrichment.
Require the original identity, epoch and position evidence, sparse pages and safe same-input retries.

## Include the immediate parent

Selection issuance and private admission use the same configured native clock for the existing cursor lifetime.

Immediate parent observations fence one private assembly; they do not extend the public selection or its frontier.

`author_posts.list` adds `parentContext` and `conversationActivity`; `author_threads.list` adds
`conversationActivity`. These additive public fields use the existing Web contribution renderers. They never
contain viewer reactions, watches or action advice. The current anonymous parent producer is
`prepareAuthorItemContext`; it is a local native composition seam, not an installed client declaration.
The author index still selects at most `4 * limit` candidates and returns at most twenty rows. Context
reads do not refill a sparse page or change its encrypted continuation frontier.

Parent context uses anonymous native disclosure and omits optional author labels; concealed,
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

### Cost selected public author context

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
  spoiler and language context, erasure and asynchronous publication revocation. Measure at 256/1024/4096
  across authored items, history, Semantic facts, labels, media and Access. Include both complete
  observations, every pool and runner, examined rows and blocks.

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
independent. See [Web reading and citation](../../../../apps/web/src/threads/reading.md#post-languages).

## Author items

`content.author_item` keeps candidate threads and replies on the author's route for profile reads. The
`content_author_item` effect consults the current Post before entering the author's partition. The current
author takes precedence over the original event actor. The creation event's `activityAt` supplies the
original creation time, including microseconds. The `itemId` of `thread.created.v1` is the opening post.
The index records both the thread and opening post identities. The current Thread determines where
its opening appears. [Video comments](thread-reading-contract.md#video-comments) appear alongside replies
on the author's Posts page. Other openings appear with their Thread. Both discussion and review threads retain
their kind, and replies retain their containing thread. Erasure and
restoration read the retained post's author by primary key in the thread's partition and release that connection before
the author command. Missing posts and unchanged rows do nothing; receipts make committed replay inert and the source epoch
and position guard rejects stale writes. A [pre-registration claim](composition-contract.md#claim-a-pre-registration-discussion-post)
retires the private source and original publisher locators before projecting the current author. Each
step has its own receipt. Profile reads always check the native author even during partial delivery.

`GET /v1/accounts/{accountId}/threads?kind=discussion|review&limit=&cursor=` returns `{ threads, next }` in
board-list summary shapes. Kind defaults to `discussion`; reviews use their own section. Threads are ordered by
creation time descending, then item id ascending. `GET /v1/accounts/{accountId}/posts?limit=&cursor=` returns
`{ posts, next }`: reply entries include `thread: { id, title }`, with a null title when thread disclosure hides it.
Only video comment openings belong to the Posts list. Both limits are 1–20, default 20.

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
[Profile contribution Search](../search/docs/profile-and-history.md#profile-contribution-search) consumes the same exact author
keyset and tests at most 80 locators against their current Content heads before using ordinary Content disclosure.

## Sitemap feeds

`GET /v1/sitemap/threads` is the server-to-server thread sitemap feed. It returns
`{ items, next }`, with `{ id, title, lastModified }` for each thread. A hidden title is null. Web builds the
canonical URL. [Search engines and sharing](../../../../docs/capabilities/search/seo.md#sitemaps)

The limit is 1–1,000, default 1,000. A cursor comes from the previous `next` and binds the feed, anonymous
viewer and cursor position. The feed always applies anonymous disclosure. Listed threads and their opening
posts must be published and available, under Global Context or a public Realm. Only disclosed identities
leave the reader.

The scan walks publication policies in `(route, board_id)` order and their thread keys in immutable
`(created_at, thread_id)` order. The page examines at most four candidates per requested result. It starts
additional probes only in the first half of the Access evidence window. A page at either bound can be empty
with a continuation. The next request starts after the last examined key and prepares fresh disclosure.
`lastModified` comes from the listed thread's activity timestamp.

## Author item index

- Touches: guarded upsert or delete per event; erasure reads the post and thread anchor and writes one command event.
- Bound: constant rows and statements; logarithmic blocks in index history.
- Growth check: [`test/content/author-item-index.test.ts`](../../test/content/author-item-index.test.ts).

## Exact post contribution attribution

The ordinary exact post point read receives the public Accounts attribution contract. Native author IDs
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
projection tests preserve exact bytes and unknown, deleted and parent distinctions. For broader page and
history assembly see [thread reading](thread-reading-contract.md) and [Post revisions](revisions-contract.md).
