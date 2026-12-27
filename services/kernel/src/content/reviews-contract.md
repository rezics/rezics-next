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

An enabled policy exposes a `questions` array in Board reading and search, even when empty.
Other Boards omit it and reject `questionStatus`. Each status is for the admitted visitor.
`answered` requires the exact selected reply revision under today's policy. All answered rows,
including mixed results, carry its Post and revision IDs. The exact reader rechecks access on
arrival. Lists omit the body, writer advice and selection token. Otherwise a current readable reply
yields `unaccepted`, and an exhausted range with no such reply yields `no-public-replies`.
`incomplete` is response-only and establishes neither absence nor a match.

The [reader](board-question-status.ts) checks one selected revision per candidate. An answered
filter needs no other reply probes. To distinguish the other two states, each pass seeks 24 indexed
raw reply keys and one lookahead per Thread. Recheck each potential witness through normal Post and
ancestor disclosure. A mixed page can show incomplete coverage. A presence or absence filter stops
at the first unresolved candidate and returns a continuation, even on an empty page. These two
queues include pins in ordinary sort order. Other windows retain the separate pin group.

Chronological and ranked status cursors bind the visitor, predicates and policy revision.
The protected position can include the same Thread and a reply frontier bound to its home epoch
and source position. Resume after that raw reply and confirm the selection and positive witnesses
again before release. A moved source requires a fresh observation. Reply and activity projections
cannot supply a missing witness. Production throughput has not been measured.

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
