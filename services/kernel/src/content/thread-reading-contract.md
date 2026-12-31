# Read a thread and return to the exact reply

Start with the [reading page](reading-page.ts) for the current opening and replies. Use [the linked Post
locator](post-location.ts) to return to a particular reply without scanning the thread.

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
Web consumes the generated response.

For an unmetered reading page, the driver names the fixed chain statement, the four
kind-specific batch statements and the signed discussion query on each physical connection. Only the SQL plan stays on
the connection. Each read still sends its own parameters, reads current rows and pays for
each authorization. Inside each Content repeatable-read snapshot, a signed direct reader can
verify a containing Realm's current head and lifecycle in one eligibility statement. The
prepared lifecycle, protected ban, Realm grant and each independent source disclosure remain
mandatory. A head consumer and metered work retain the separate statements. With an empty
group inverse and no Global, delegated or explicit branch, the ordinary root and Realm
checks use the same direct point formula at their own authorization times.

## Video comments

Read `GET /v1/subjects/{id}/threads?place={placeId}&kind=discussion&comments=1` for one
`rezics:VideoWork` in Global or an accessible Realm. An empty first read creates no content.
The [Subject index](subject-thread-index.ts) selects independent opening Posts by first publication
and Thread ID. Sort by `newest` (default) or `oldest`. Replies and edits preserve the order.
A concealed root can shorten the page. Pass `next` as `cursor` with the same viewer, scope and sort.

Use `entry.actions.createThread` and the current place's classification policy to offer the composer.
Send `POST /v1/threads` with `comment: true`, `title: null`, `visibility: "published"`,
`subjectId`, `placeId`, `body`, `licence`, any media and the required Realm classification.
The command checks the Subject and place again. Each author owns their own Thread. Editing the
opening Post preserves its null title, single video reference and place.

Use the [reading page](#current-thread-reading-page) to expand replies, including those beneath an
erased opening. Render erased Posts as placeholders. Send replies to `POST /v1/threads/{id}/posts`
with the selected Post as parent. See the [mounted cases](../../test/content/subject-community-feed.test.ts)
and the [client example](../../../../packages/client/video.md#read-and-publish-video-comments).

## Compose private reader choices

Personal data is bounded to the current actor and this page. One deduplicated Accounts summary call admits at most 21
author identities from available posts. If a summary is missing, use one [public identity batch](../access/identity-contract.md#read-a-batch-of-public-identities)
for just those unresolved IDs under the original read deadline. Only an explicit deleted identity enters the
author map as `{ id, kind, state: 'deleted' }`. Keep the order of the first disclosed post for each author. Missing,
concealed and otherwise undisclosed identities remain unknown. Never infer deletion from an absent summary or
substitute live profile fields from the identity batch. Dependency failure retires the entire author projection.
This page-local identity map is separate from [exact post attribution](authors-contract.md#exact-post-contribution-attribution).

Existing viewer-reaction and reaction-count readers receive at most 22 targets (thread, opening,
and 20 replies). The opening's post reaction remains distinct from the thread reaction. The current board slow-mode
summary gives context. Reply eligibility comes only from the mounted parent-thread action, and the command remains
authoritative for admission. Author review citation retains the existing disclosed `readThread` value.

For the direct author of a published discussion, `openingReferences` identifies the observed
opening revision and its immutable `primarySubjectId`. A null primary leaves every original
link optional. An absent observation gives no permission to edit links. A hosted catalogue,
review, video comment, delegated reader or different account receives no such observation. The [opening
read](reading-opening.sql) shares the poll statement and Thread snapshot between the two
disclosure rounds. It checks at most one Thread, opening and hosted catalogue for the author,
in addition to the poll point. It reads no Subject metadata. Both rounds must agree on the
opening and revision before emitting the binding.

Two discussions can have identical ordered `subjectIds` with different primary bindings.
Only the bound primary is fixed at the first position. Selection controls use the
[complete observed set](composition-contract.md#post-revision-provenance). A missing
preview, renamed label or redirect cannot replace or remove an original ID.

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

## Bound the request and confirm its sources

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
admission retain their source owners and may span their represented homes. The identity fallback adds no work
when all summaries are present. Otherwise it uses at most one statement per unresolved Account route and at most
21 indexed account probes total. No table scan or unbounded identifier fanout is added.

The initial and final thread, board, and selected cursor page must retain their native witnesses after identity and
authority hydration. A changed selected source fails with a safe retry; a concealed target remains not found. Watch
and slow-mode observations are independently rechecked and become unavailable if they changed. Component currentness
is explicit. Content, Accounts, Access, reaction totals, watch, and slow-mode observations do not share a fabricated
cross-home transaction. A continuation certifies only its newly selected page, not entries returned on earlier pages;
commands remain authoritative if a source changes after this response.

Final confirmation retains server-only native chain and raw candidate/frontier witnesses; reply cursors
bind the account, client and authentication epoch, and selected card keys are copied before asynchronous hydration.
The witnesses include unreadable candidates, selected ancestor identities, heads and security revisions, and citation
disclosure. They add no public fields, source selection rounds or foreign preparation inside a source checkout.

The envelope includes the existing board slow-mode summary as advisory context; only the mounted parent-thread
action represents reply eligibility, and the command remains final for admission.

## Share selected thread cards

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
reaction-total coverage makes the ordinary card reaction component unavailable and carries no counts or viewer selection.
[Video comment cards](#video-comments) select only opening Post reactions.
They retain the signed-in viewer's confirmed choice on each current Post and expose totals only for Posts
with native coverage. An uncovered Post has no totals and marks its reaction component unavailable. Missing
action, Accounts or watch dependencies keep their component unavailable; no role or ownership inference fills it in.
The final thread, post, place and watch reads retain independent native observations and anchors, not a cross-home
snapshot. Existing write commands reauthorize every action.

The shared batch accepts at most 20 deduplicated exact thread/post references; Subject references retain
their Subject key, Home retains its own parent/review context, concealment withholds an entry, and readable changes
fail closed for retry.

The receiver/response alias uses the emitted reading-page declaration and native post locator; broader client mirrors remain until full source publication.

Duplicate mention identities keep the first disclosed row; mixed document-media availability keeps available images and readable text, and only a failed presentation read marks the page unavailable.

### Cost selected current-thread cards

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

In each ordinary source snapshot, [`read-chain.sql`](read-chain.sql) can return a Thread and its selected Post in one dispatch.
An opening follows the Thread's actual first Post ID. A requested Post must have that exact ID and belong to the
selected Thread and route. Each row keeps its native moderation, availability and current head evidence. Both
modes select metadata only. A separate exact revision probe checks the Post parent, including for catalogue
and chapter authorizations. Only a later authorized body read may select canonical bytes. Ancestors still require
a terminal null parent and at most 33 Posts in total. Metered Realm and Subject reads keep their existing point
dispatch and accounting.

[Video placements](video/posts.md) use the current head and the retained native metadata check.
The exact citation belongs to one document node. It leaves the Thread's Subject selection unchanged.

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

### Cost mounted thread reading page

- Two `prepareThreadPostPage` calls each select and confirm the Thread with fresh evidence. A published
  interval reads at most 100 distinct Post metadata keys across at most 33 ancestry batches per observation,
  plus one thread probe and one head batch. Charge the initial metadata check, the disclosure snapshot and
  retained recheck independently when present. Authorize Posts and ancestors, confirm the Realm and
  batch missing bodies once per phase. For eligible direct members charge one viewer-home snapshot
  (partition and account) and one [Access decision](../access/authorization-contract.md#read-decisions-prepare)
  over at most 100 Posts per phase. An unchanged, uncited signed opening with 20 unrestricted
  replies uses two decisions including the opening, no Commerce probes, one opening body,
  two point reopens, two erasure checks and one batch of 20 reply bodies. Two opening seeks
  and two exact reopens check 84 heads and restrictions across four Thread snapshots. The action
  snapshot checks 21 more, with one container key for 22 references. Charge fallback sources,
  off-page ancestors, exact reads and buyer facts. Continuations read their own opening and replies.
  Count Accounts, Semantic/citations, watch, slow-mode, action and reaction reads on their own homes.
  Charge one activity selection and at most two confirmations of one Thread and policy under the same
  deadline. Each uses its own [native snapshot](feed-reading-contract.md#installed-conversation-activity-batch).
- Bound: preserve both original rounds of at most 200 raw candidates, one 21-row initial output interval or 20-row
  continuation interval per round, at most 21 authors and 22 action/reaction targets, the existing document/identity
  and response byte caps, and the encrypted post cursor. Candidate/frontier witnesses retain at most 200 ordered
  time/ID keys per round. Native source witnesses retain metadata for the admitted ancestry, never another body
  copy. A changed raw interval or disclosed source fails for retry even if its visible output is unchanged.
  These are source-derived cardinalities, not ceilings for total examined work or measured physical rows.
- Growth check: [`thread-reading-page-native.test.ts`](../../test/content/thread-reading-page-native.test.ts) supplies mounted persona, exact revision/cursor, withheld and
  erased reply, selected-ancestor and invisible-candidate interleavings. It does not establish the independent
  256/1024/4096 physical-prefix journey. That acceptance must derive the entire nested caller cost before selecting
  ceilings and capture all dimensions and paths listed for selected cards above, including retained source history,
  unavailable dependencies and source changes during final confirmation.

## Linked post location

`GET /v1/threads/:id/posts/:postId/location` returns only `{ cursor: string | null }`, private/no-store. The cursor
uses the [encrypted `content.posts` binding](#published-discussion-reply-pages). Null starts the first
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
