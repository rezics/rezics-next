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
- Focused defect coverage lives in [`test/content/review-summary.test.ts`](../../test/content/review-summary.test.ts). Physical growth remains unmeasured.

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

The qualifier uses only full-key native reads and never walks history. For already-selected Home Subject
candidates, [`feed-question.ts`](feed-question.ts) uses the existing `(gate_kind,gate_key,route,thread_id)` dependency index to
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

### Cost selected-question Home admission

- Touches: resolve one current question before source reads; for each existing mixed lane window, make one
  indexed Subject-review prefix query before and after native qualification, then qualify at most 160 exact
  direct or located witnesses. Recovery reopens and requalifies only the selected source window.
- Bound: the original 160 mixed source-candidate ceiling is unchanged. With D direct Review/Post witnesses
  and S distinct Subject candidates, each Subject prefix is at most `floor((160-D)/S)` identities plus one
  overflow key; each of the two locator queries returns at most 320 rows. No citation, vote, aggregate,
  population count or extra source/frontier page is read. Question metadata and disclosure reads retain the
  limits above; unreadable anchors and changing prefixes keep their lane retryable.
- Growth check: focused application and native witness journeys pin positive, absent, refused, historical
  review, reply and sparse three-lane selection. Measure native database work independently.

The Search request bridge retains the complete frozen Boolean tree and canonical question/revision keys.
These native point witnesses do not supply a baseline, retained Source population or privacy-reduction
routing. No incomplete witness page certifies nonmembership.
