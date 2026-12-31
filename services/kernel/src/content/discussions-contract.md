# Publish and find a Subject discussion

Start with [Subject threads](subject-threads.ts). A discussion can cite many Subjects, but it has one
publication place. Verify both the Subject reference and the place when returning a card.

## Video comments

Read `GET /v1/subjects/{id}/threads?place={placeId}&kind=discussion&comments=1` for one
`rezics:VideoWork` in Global or an accessible Realm. The first read can be empty. It creates
no content. Use `entry.actions.createThread` for publication advice and the current place
policy for classification. The command checks both the Subject and the destination again.

Send `POST /v1/threads` with `comment: true`, `title: null`, `visibility: "published"`,
`subjectId`, `placeId`, `body` and `licence`. An opening can include media and any required
Realm classification. Each author creates one independent opening Post and owns only that
Thread. Edits can revise the Post body while preserving the untitled opening, its single
video reference and place. Read the [Thread page](thread-reading-contract.md) to expand
replies. Send replies to `POST /v1/threads/{id}/posts` with the selected Post as parent.

The [Subject index](subject-thread-index.ts) keeps these roots in a separate range from
ordinary discussions and reviews. Topic lists and new-topic alerts exclude comments.
Sort with `newest` (the default) or `oldest`. The position uses first publication and
Thread ID, so replies and edits leave the order unchanged. Pass `next` back as `cursor`
with the same viewer, scope and sort. A concealed root can shorten the page. Render
erased Posts as placeholders and use the current reading page for surviving replies.
See the [mounted publication cases](../../test/content/subject-community-feed.test.ts).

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

## Confirm a personal publication

A caller can bind approval to one direct account discussion by sending a closed `precondition` object.
Keep the approved text, visibility, terms, classification choices, destination and author together.

- For `POST /v1/threads`, send `authorId` and `realmHeadRevisionId` inside `precondition`. Keep
  `placeId` on the opening. Use the exact active Realm head, or explicit `null` for Global.
- For `POST /v1/threads/{id}/posts`, keep `boardId` and `parentId` on the reply. Include both fields
  from the opening precondition plus `placeId`, `openingRevisionId`, `parentRevisionId`,
  `boardSecurityRevision`, `threadSecurityRevision` and `parentSecurityRevision` in `precondition`.
  Copy the security revisions as decimal strings from the reading page and selected Post. A reply
  to the opening uses its revision twice. Preserve protected visibility if the Thread, opening or
  selected parent is protected.

The author ID must match the authenticated account. Approval grants no authority. Omit the object for
ordinary publishing, delegated or external contributions, drafts, polls, fiction and reviews.
Normal access, moderation, participation, reply locks, classification and slow mode still apply.
An authorized retry with the same key and request can return the committed receipt after an edit.
Changing the review on that key conflicts with the receipt (`422`). A fresh comparison failure returns
`412 precondition_failed` with no publication. Reopen the current destination before approving another command.

The [command guard](publication-precondition.ts) compares the selected rows in the serializable Thread
transaction after authorization and receipt lookup. It holds the active Realm head and publication policy
through commit. A reply also holds the Thread and the exact opening and parent Post heads and revisions.
Different logical partitions require active homes on one database node under the placement lock.
If the placement check fails, the command returns `503 partition_unavailable`. The Thread remains the only
write home. Separate databases cannot share these row locks. See the
[mounted publication cases](../../test/content/publication-precondition.test.ts).

## Subject community feed

`GET /v1/subjects/{id}/community` pages the current Subject's discussion openings, reviews, questions
and quotations together. Direct opening Subject references apply across publication places. A dedicated Realm
adds its readable discussion and review openings when the Subject editor has selected that Realm. Questions
always require a direct Subject reference, including when they were published in a selected Realm. The order
defaults to first publication time descending, then ID descending, then quotation before thread.
`sort=oldest` reverses all three keys. `sort=newest` selects the default. A reply or text
revision can change the card without moving its original position. An opening initially saved as a draft
takes its position only when first published.

Each Thread entry reports a `source` for this exact Subject. `direct` means the current opening
references it. `realm` means the publication place is a dedicated source. `both` records both
reasons on one card. A question can only be `direct`. The reason comes from the disclosed opening
and the confirmed source set, even when one index has yet to catch up. It adds no read or reference.
An included review still concerns its original Subject. A quotation keeps its own identity.

An author publishes a question through the normal discussion policy with `question: true` and an exact primary
`subjectId`. The classification and primary Subject are immutable. The same thread owns replies, moderation,
media, reactions and any available accepted-answer capability. The optional list filters are `discussion`,
`review`, `question` and `quotation`. The dedicated question list consumes the exact question filter.

Choose `kind=discussion` or `kind=question` to filter by `replyStatus` under any order.
`no-replies` requires no readable reply, `unaccepted` requires a readable reply without a readable
accepted revision, and `answered` requires that revision. Choosing a reply filter on the general
Discussion page narrows the mixed feed to ordinary discussions. Clearing it restores the mixed feed
under either publication order. Questions retain their direct reference requirement. Choosing where to
ask a question does not limit where to read.

`POST /v1/subjects/{id}/community-search` applies the same kind, order selection and reply filter to
its private search. It checks current membership again before returning hits and traverses publication
keys even when the list displays activity order. A hit in the current text and the revision quoted
as the accepted answer can differ. The private phrase and search cursor stay out of the list URL.

Both this feed and the place-specific Subject threads page can include `thread.card.acceptedAnswer`
on a current discussion or question. [Answer disclosure](accepted-answer.ts) checks the publication
place's policy, the opening and the reader's access to the exact selected reply revision. A later edit
does not replace that revision. A readable selection returns `postId`, `revisionId` and an optional
text excerpt represented by `null` for spoilers or missing text. Otherwise omit the whole field,
including any indication of a hidden selection. This grants no action and changes neither the order
nor which Subjects the discussion references.

The query seeks a bounded window from each direct, Realm and Semantic quotation source. It merges one ordered
frontier and deduplicates direct and Realm discoveries by thread identity. Native disclosure consumes at most
four merged candidates per requested slot and returns at most 20 cards. An opaque continuation binds the Subject,
viewer, filter, order, limit, selected Realm sources and involved partition epochs. Each page rechecks current
opening, place and Subject authority. Index entries convey candidate identity only. Source discovery and card
hydration release their reads before opening the next owner phase.

A publication window can end inside a reply scan before a status is known. The sealed continuation
retains the exact opening publication key and the pending reply seek. Resume checks that opening
inclusively with one lookahead and the same Thread home epoch and position. It then advances past
the opening or continues the pending seek. A changed source invalidates the pending proof. Both the
list and private search can therefore offer another page after an empty window.

A skipped or carried reply is evidence for one reader. Subject, managed and Board activity cursors
and private searches bind the [current reader](discussion-cursor.ts), including client, authentication
epoch, delegated identity and effective scopes. A different credential on the same account can make
a protected reply visible. Restart from the selection if those facts change.

## Visible discussion activity

The managed Realm and Subject community readers accept `sort=active`. Subject community requires
`kind=discussion` or `kind=question` for that order. Board and publication-place readers use
`sort=recent` for the same operation. Their existing `active` and `hot` remain weighted ranks.
The latest reply the current visitor can read sets the key, with the first publication of the opening as
fallback. Break equal times by descending thread ID and equal reply times by descending post ID. A draft
first contributes on publication. The Board and Subject projections skip draft reply creation and edits,
including delayed replay. A retained public reply can still count after account erasure. A readable child
of an erased public parent needs an exact metadata decision on its current revision.

Each visit seeks at most twelve candidate keys plus a lookahead per indexed source. Indexed activity is an
upper bound only. The reply reader seeks at most 96 post keys per batch and reuses native position disclosure
for the actual visitor. The list emits rows only above all unseen bounds. Its sealed continuation retains
up to eight displaced winners and an unfinished reply seek. Overflow searches again below the last emitted
key after making progress. Follow the continuation even on an empty page. Current disclosure is required
again before returning a carried reply. Paused reply seeks and displaced results bind the epoch and position
of each contributing Thread home. A change there can require a fresh visit.

A change to an existing published upper bound rotates one generation on its Board or direct Subject home.
The reader checks each included source in the same snapshot as the indexed seek. When both the
Subject and a designated Realm supply a Thread, the higher indexed occurrence owns its place in
the scan. The bounded window checks for an earlier occurrence by primary key on at most five sources.

On an upper-bound change or an overflow restart, the reader checks the whole consumed prefix before
emitting another row. Its cursor stores a fixed-size checksum of the Thread, visible time and reply
identity for each settled position, combined independently of indexed order. The replay advances
across sparse pages until every unseen bound is below the last settled key. A hidden bump can
therefore change raw order without invalidating an unchanged visible prefix. Losing an earlier
visible reply, a second movement before progress or a movement during a paused reply seek requires
a fresh visit. Start over to include new visible activity above a previously consumed position.

Managed `replyStatus` accepts `no-replies`, `unaccepted` or `answered`. It is independent of
`questionsOnly=yes` and mutually exclusive with `answerStatus`. A visible accepted revision establishes
`answered` independently of the latest reply. The ordinary publication list may report `unknown` and
incomplete coverage when denied replies exceed its window. A filtered list continues the unfinished seek
before deciding absence. No list operation reads or advances private reading marks.

## Subject threads

Omit `sort` for recent activity. Discussions use visible activity and reviews retain indexed activity with ascending ID ties. Optional `newest` and
`oldest` order published openings by publication time and thread ID, both descending or both ascending.
The response echoes the selected publication order. The signed cursor binds that order and advances
from the last scanned key, including on a page emptied by disclosure or review filters. The bounded
total confirms the first range in the same order.

Subject entry and candidate reads use one owner-local repeatable-read wrapper bounded by the original deadline; it discards uncertain or expired clients without queuing rollback after expiry.
[`subject-discussion-read-connection.test.ts`](../../test/content/subject-discussion-read-connection.test.ts) covers late checkout with no SQL, blocked BEGIN/read/COMMIT, uncertain-client discard, a successful next visit and original-error retention when rollback fails. Existing Subject entry and listing acceptance retains current authority, cursor, sparse selection and disclosure assertions.

Subject reviews and discussions use the existing native Board disclosure batch for candidate selection,
reaction revalidation, selected-card observations and final context observations. Each batch checks the original
Subject reference on the current opening revision and the requested Global/Realm placement in its authoritative
snapshot. Selection batches contain at most the remaining output slots, preserving the raw cursor frontier and
four-times-limit scan window without speculative reads past a full page. Source witnesses include the opening post;
each final phase reads again. This removes serial per-thread authority preparation from six-review previews while
retaining the production request deadline and the failed-dependency response. The HTTP regression exercises seven
reviews through a six-row anonymous preview and its continuation with the production deadline; native reaction
acceptance compares batch and point values and rejects the wrong Subject or place.
The native reaction fixture establishes coverage for both the thread and its opening post; missing native totals
continue to make reading-card reactions unavailable rather than certifying an exact zero.

Subject page identity uses Access `public-identity` `readPublicAccountByAgent`; live identity, unknown absence and evidence-backed deletion stay distinct, and contribution attribution is not command authority.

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

The response includes `threads`, `next` and `context: {subject, place, kind}`. The [context reader](subject-threads-context.ts)
uses Semantic's `readSubjectReference` and `loadRelatedLabelChoice` on the same authorized snapshot.
Thread lists and community thread entries apply the [Semantic label rule](../semantic/docs/relations.md#inverse-reads)
to the request's `Accept-Language` ranges and the Subject's current Global `schema:inLanguage`.
Only current labels qualify. A readable Subject without one carries `label: null`.
Both GETs vary by Authorization and Accept-Language. Language changes the displayed label only,
so readers can change locale between pages on the same cursor. The Subject's
`source: {partition, epoch, position}` is the actual Semantic reference component, with its position serialized
as a decimal string. The ordinary `readRealm` observation supplies the exact Realm id, current title,
head revision and `public` or `protected` visibility. The Subject thread context, current posting
observations and mixed feed use the same place shape. Only the exact Global Context id produces
`place.kind: global`. Missing and concealed Realms both return 404, including on an empty index.

Retain requested Subject/place keys, conceal redirected Subject identities, and fail the page when
a required current context observation changes; context conveys no creation or command authority.

The context reader captures the display ranges once, including an empty list for an absent header.
`initial` records the Subject and place before foreign-home work. `finish()` repeats and compares that
observation with the same ranges once all page or action work is complete.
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
[`subject-threads-cards.ts`](subject-threads-cards.ts); it returns card entries, source anchors, and the retained reaction watermark. The
selected-card batch performs the one bounded reaction count and viewer-slot projection for the retained page; the
Subject route does not repeat that projection or add a separate reaction-only Subject disclosure pass. Its final
thread/card observations still validate the selected native source after enrichment. A changed readable source
fails with `dependency_unavailable` and leaves the input cursor retryable. The batch's reaction currentness and
watermark travel with the counts it returns; they do not claim atomicity with source, author, or viewer state.

Reuse the selected-card batch's reaction result for the Subject page, keep its final selected-source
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

Preserve the Subject page envelope, attach closed card disclosures to each retained thread, and expose
only mounted selected-card action preconditions. Creation advice is separate and requires the explicit selected
Board entry described above.

Examples include a populated entry with `card.presentation.state: 'current'`, `card.parentContext.kind: 'opening'`,
`card.media.state: 'none'`, and `card.comments.state: 'unavailable'` when public coverage is not installed; a covered
empty conversation instead has an exact zero and its source witness. An empty page remains `{threads:[],next:null}`
with its required context. A concealed subject remains the ordinary 404 without the envelope. Failed final
observations return `dependency_unavailable` and preserve the input cursor for retry. A retired or cleared recorded
review citation is withheld by the existing exact citation projector; it cannot be replaced with a current score.

### Cost listSubjectThreads context

For displayed labels, each of the two Subject snapshots uses one [label statement](../semantic/read-label-choices.sql)
on its authorized connection. Alongside the current terms and latest redirect, it seeks one original-language
slot with at most 32 compact facts and an expansion marker. Expanded slots also read the current Global
adoption and at most 32 selected candidates. Live statements retain their disclosure checks.
Review summary checks, reply search and quotation-only pages use `loadRelated` without that slot read.

For a Global destination the authorized Board read already selects the exact
`publication_policy` row and its partition in the same repeatable-read snapshot.
Use its identity, purpose, placement and anchor for the policy source in that phase.
Initial selection and final confirmation still prepare Access independently and
compare the full policy, including the security revision and source position. A
Realm policy can cross a separate community presentation read. Keep its additional
post-presentation source check. An unavailable destination, an unavailable policy
and a denied read keep their distinct paths. The identity lookup by place and
purpose supplies no posting permission.

Both Subject reads use [one candidate query](subject-answer-candidates.sql) over at most 20 retained
current discussion keys, skipping the query when none qualify. Release that checkout before the
sequential exact reads. Charge at most one [answer disclosure](accepted-answer.ts) per candidate
under the page deadline, including policy, opening, ancestor, Access and selection rechecks. No
reply list is scanned. Each selected revision uses the native 2 MiB document limit. Inspect at most
4096 nodes to depth 64 and retain at most 160 characters (640 UTF-8 bytes), two IDs and one additional
source anchor per disclosed answer. Dependency failures leave the input cursor available for retry.

- Touches: selection performs one released Subject Access snapshot and a bounded Subject/place/kind prefix read in the requested order. Subject context prepares and finalizes one Semantic reference/current-label observation and, for Realm places, two separate ordinary Realm reads with Realm binding, membership/ban and native Access work. Candidate disclosure reads at most 80 raw keys until it retains 20 through native Board batches. Card composition adds the shared selected-card batch, including one bounded reaction count/viewer-slot projection, plus final source/author/reaction/action/watch observations and fresh Subject-scoped thread batches in preparation and finish; Home's bounded feed-context factory reads the exact opening post, immediate parent, identity summaries and recorded question/revision/scale/units citation, then rechecks selected thread/post/parent and owner observations with a Subject-scoped thread batch. Conversation activity selects and confirms at most 20 keys in one released read-only repeatable-read transaction per database per phase. Media presents only IDs on each available opening post, in chunks of at most 32; each media key performs exact native enumeration and two ordinary source/authority validations, including media Access, container/ancestor/Board, Realm and rights/credit checks. Each phase releases its checkout before opening a foreign home or preparing/evaluating Access; transaction controls, pool releases, nested Access executor/fence work, retries and the actual Subject, Semantic, Realm, Content, account-discovery, activity, reaction and media runner phases remain charged. Empty, denied, withheld and dependency-failure branches pay their reached work and never turn a failed observation into a successful empty result.
- Bound: raw scanning is at most 80 candidates, output and all per-card context batches are at most 20, each thread body is bounded by the native 2 MiB body admission, each opening post has at most 32 unique media IDs and the page therefore presents at most 640 media IDs through at most 20 chunks. Feed context admits at most 20 exact keys, up to three authors per key, one immediate parent preview capped at 640 bytes per key, and one exact review question per key; action references are limited to each selected thread and available opening post, with the mounted operation catalogue's existing 256-operation ceiling. Reaction rows remain at most seven count rows and one viewer slot per target. The activity batch selects no protected cohort and returns only current coverage or typed unavailable state. Retained memory includes initial/final selected entries, parsed documents, parent excerpts, author and citation intermediates, reaction/activity maps, image metadata and final serialized entries; repeated source comparisons retain bounded native bodies and JSON witnesses. Semantic redirect/history/current-term rows, label aggregation, ordinary Realm summaries, nested Access materialization and database examined history inherit their owners' physical behavior and have no claimed output-derived ceiling. No total serialized-byte or examined-work ceiling is inferred from Page20/raw80 or the per-image caps.
- Growth check: check populated, empty, concealed, unavailable and same-cursor retry paths. Grow unrelated and retained histories independently at 256/1024/4096 with selected keys, homes and byte caps fixed. Inspect physical prefixes, runner costs in every pool, concurrent authority changes and uncertain write or replay outcomes.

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
