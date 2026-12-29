# Review works and resolve questions

Check the live review slot and [current summary](review-summary.ts). Keep a recorded citation distinct from a
new score and recheck [the question](review-context-eligibility.ts) before exposing an answer.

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
[Reviews](../../../../docs/capabilities/catalogue/community.md#editorial-review-summaries). The place and canonical Subject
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
- Focused defect coverage lives in [`test/content/review-summary.test.ts`](../../test/content/review-summary.test.ts). Physical growth remains unmeasured.

### Accepted answers

`GET /v1/publication-places/{placeId}/answer-policy` reads the discussion policy of one admitted Realm
or the explicit Global Context. The private response contains `placeId`, `mode`, `revision` and
`canManage`. A manager of a writable Realm needs `realm:manage` there. A Global moderator needs
`moderation:takedown` on the Global Context. Both need current read admission. A `PUT` with an
idempotency key, `expectedRevision` and `mode` returns 204 or 412 on conflict. Only a change
advances the revision and emits the place policy event.

The initial mode is `off`. Choose `questions` for explicit questions or `discussions` for all
discussions including questions. This setting needs no classification fields. Each place has one
independent [policy](answer-policy.ts) indexed by route and publication identity. A change touches
that row and its command record without enumerating Threads. Narrowing eligibility hides prior
choices outside the new scope and makes their selection endpoint return 404. Restoring eligibility
reveals only selections that still pass current disclosure. Reviews cannot enable answers.

An author with current revise authority on the opening Post or a moderator with current takedown
authority at that place can choose one exact current reply revision or clear the observed selection.
Each change checks the selection ID and a successful withdrawal retains a new selection ID. The reading page
shows the selected revision only while it remains readable and suppresses excerpts for spoiler content. The
reader links to the exact revision. Votes and ratings are independent.

The reading page sets `answerSelectionEnabled: true` only for signed-in readers of a visible discussion opening
eligible under the policy. This marker lets the client skip a separate private request everywhere else. It says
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

Every discussion Board supports `replyStatus` on the Thread list, opening page and private reply search.
The predicate is independent of `questionsOnly=yes`, which requires an explicit question and a readable
opening on each ordinary or pinned result. Either filter works alone or with opening text and ordering.
Review Boards reject both filters.

- `no-replies` requires an exhausted range with no reply visible to this reader.
- `unaccepted` requires a visible reply and no visible accepted answer. With answer selection off,
  this includes every discussion with a visible reply.
- `answered` requires a policy that permits selection and a visible exact selected revision.
  A Board with answers off rejects this filter.

The row's `activity.replyStatus` describes this reader's view. The response-only value `unknown`
establishes neither absence nor a match. An enabled Board also supplies `questions`, even when
empty. Its statuses follow the same vocabulary, including on ordinary discussions. Answered rows
carry the selected Post and revision IDs. The [selection reader](board-question-status.ts) checks
the exact version, even if the head changed. The destination rechecks access. Lists omit the answer
body, writer advice and selection token.

The [activity window](discussion-activity.ts) supplies both the latest visible reply and the evidence for
presence or absence. Verify eligible published and protected Posts through current Post and ancestor
disclosure. A public count cannot establish either result. Unfiltered lists use one observation per
Thread. An answered filter needs only selection evidence for admission. Recent order reuses the
evidence from ordering.

For other orders, a presence or absence filter seeks up to 24 reply keys and one lookahead per Thread
on each pass. Stop at the first unresolved candidate and return a continuation even on an empty page.
The protected position can retain the same Thread and a reply frontier bound to its home epoch and
source position. Resume after that reply and recheck the filter before release. A changed source
requires a fresh observation. Cursors bind the reader, policy revision and filters independently.
See [publication pins](boards-contract.md#publication-pins) for the exception to separate pin placement.

## Review-backed question witnesses

[`review-context-eligibility.ts`](review-context-eligibility.ts) resolves an exact native rating question under current Global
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

Witness inputs are positional exact primary/review pairs; deduplicated native reads preserve
duplicate positions. Only an exact readable stable mismatch is absent; a refused pair establishes no
existential negative or population coverage.

For Subjects already selected by Home, [the locator](feed-question-candidates.sql) seeks live opening
revisions by exact Subject and question in `(route, thread_id)` order. The author's Content home
maintains one key per distinct question in the current opening, including secondary citations.
Creation observes the opening at commit. Moving the head, releasing the live review slot or reclaiming
it replaces that thread's keys in the same transaction. Old revisions and private votes have no keys.

[`feed-question.ts`](feed-question.ts) checks complete native partition placement and the same
indexed range on both sides of ordinary disclosure. A positive needs a readable witness whose thread
and opening revision still occur together. Only a stable empty range from the start proves absence.
When every candidate is withheld and more keys remain, the encrypted Feed cursor retains the last
examined review per Subject. Reopen the affected source window and seek strictly after those keys.
Recheck every admission, including earlier matches in that window. A changed locator without a
surviving match, missing placement or an exhausted withheld range leaves the lane unavailable.
Skipped keys never authorize a result or establish a negative.

The static `REVIEW_CONTEXT_BOUNDS` composes two question reads, at most 320 thread disclosure candidates,
320 Subject checks and 320 post reads for at most 962 native read invocations per witness batch. Each post read retains
the existing selected-post plus 32-parent bound, hence at most 10,560 chain rows across both observations,
in addition to its native board/Realm/Access closure. These are additive producer bounds, not a runtime
quote protocol or a claim that the feed's 160 raw candidate slots pay for disclosure.

### Cost selected-question Home admission

- With 20 Subjects and no direct reviews, eight unrelated openings once hid the ninth on every retry.
  An exact seek skips all unrelated questions. For D direct witnesses and S distinct Subjects, each
  Subject gets `K = floor((160-D)/S)` keys plus one lookahead. With fixed inputs a first readable
  citation at matching position M takes `ceil(M/K)` requests, including any withheld prefixes.
  Each request reopens its source under current authority. Other ready lanes can advance independently.
- Each qualification with Subjects takes two released read-only snapshots under the request deadline.
  Each pays transaction and timeout controls, one placement point, S indexed seeks and a sort of at most
  `S × (K + 1) <= 320` keys. Direct and located disclosure together keep the 160-pair limit above.
  Selected-card reopening can repeat this work once. Keep the [source budgets](feed-delivery.md#page-positions-and-cost)
  and 32 KiB cursor limit. At most 44 Subject and review UUID pairs fit the two Explore windows and inbox.
- A locator refresh probes one local thread and deletes at most five old keys by its routed primary
  prefix. A live opening adds one Post and one revision point and writes at most five keys and their
  index entries. No history lookup, reader-specific copy or background refresh is required.
- [Native admissions](../../test/content/feed-question.test.ts) cover the ninth review, hidden
  prefixes, deletion, restoration and citation removal. [Home assembly](../../test/content/feed-application.test.ts)
  covers independent review positions on a terminal Discovery window. Measure plans and disclosure at fixed
  page size while growing unrelated reviews, retained revisions and withheld matching prefixes independently.

The Search request bridge retains the complete frozen Boolean tree and canonical question/revision keys.
These native point witnesses do not supply a baseline, retained Source population or privacy-reduction
routing. No incomplete witness page certifies nonmembership.
