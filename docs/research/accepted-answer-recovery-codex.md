# Recovering a question when its accepted answer changes or disappears

CI-RESEARCH-07 · 2026-12-03 · Open research for Board, Thread and Content.
[CI-QA-01](../development/observations/communities.md#ci-qa-01--operable-question-and-answer-previews--verified) ·
[REZICS source inspected](https://github.com/rezics/rezics-next/commit/c9bc5369ee724eae089f3305165c4a37212ea4d0).

REZICS already makes the public question status depend on the readability of the exact selected revision.
It also restores the original Board filter from a readable exact answer. Two narrower recovery paths remain
visible in source. An unavailable exact revision loses the in-page return to the Board context, and an
authorized author lacks a clear control when the selection exists but its answer cannot be shown.

## Current REZICS path on one configured Board

- **Selection.** The Kernel setting names one Board, using its routed ID. Current opening-Post revise authority
  for the author, or current Realm or Global Board takedown authority for a moderator, permits a selection
  change. The command verifies exact Board and Thread placement, the selected reply's current revision, and
  the observed selection ID. Accepting or clearing writes a new selection ID when the selection changes.
  The card shows only the selected exact revision while the viewer can read it and suppresses a spoiler
  excerpt. An edit can leave the old selection valid without changing the accepted text. The same Post's
  new revision can be chosen explicitly because Web compares both Post and revision IDs.
  [Owner contract](../../services/kernel/src/content/README.md#accepted-answers-on-the-configured-board) ·
  [preview](../../services/kernel/src/content/accepted-answer.ts#L67) ·
  [command and compare-and-set](../../services/kernel/src/content/accepted-answer.ts#L190) ·
  [reply operands](../../apps/web/src/threads/thread-reading.tsx#L616).
- **Public classification.** The live Board and discussion search classify under anonymous authority.
  **Answered** requires that exact selected reply revision. Otherwise a current public reply gives
  **Replies without an accepted answer**, and exhausting the readable reply range gives **No public replies**.
  A protected reply supplies no public witness. The existing native tests keep an edited answer classified
  as answered while the old revision is public, then require the changed classification when the old revision is
  restricted. A change during final search validation yields retry. A scoped reader can have a viewer-specific
  card while the Board classification still represents anonymous disclosure. [Classifier](../../services/kernel/src/content/board-question-status.ts#L81) ·
  [edit and restriction witness](../../services/kernel/test/content/board-questions-http.test.ts#L143) ·
  [racing restriction witness](../../services/kernel/test/content/board-questions-http.test.ts#L228).
- **Author recovery.** For a concealed selection the native point read can give a currently authorized writer
  the opaque selection ID and `answer: null`. The same shape also represents an already cleared selection
  for that writer. The mounted page offers choice from a readable reply. **Clear** is rendered inside the
  readable accepted-answer card. With no readable card and no eligible replacement reply, the reader has
  no displayed way to use the existing clear command. Ordinary readers receive neither hidden
  answer metadata nor this private selection witness. [Point disclosure](../../services/kernel/src/content/accepted-answer.ts#L145) ·
  [Web advice admission](../../apps/web/src/threads/thread-page.ts#L99) ·
  [clear control](../../apps/web/src/threads/thread-reading.tsx#L558) ·
  [replacement control](../../apps/web/src/threads/thread-reading.tsx#L703).
- **Return.** The Board and search paths capture the current admitted filter, sort or query, cursor and row.
  A readable exact revision binds the return to its actual Board and locale, then links through the Thread
  back to that window. When the original row is no longer admitted, the reloaded Board or search focuses its
  heading. The exact revision's Back link requires a ready source response to supply the matching Thread and
  Board. If the response is unavailable, the accepted-card path has no separate history-return token and
  shows the generic unavailable message without that link. Browser history may still hold the prior visit.
  [Board address binding](https://github.com/rezics/rezics-next/blob/33ac15692584579f61d6d4f66b4c4350d5e1af8d/apps/web/src/threads/board-navigation.ts#L68) ·
  [accepted link](../../apps/web/src/threads/accepted-answer-card.tsx#L29) ·
  [exact preview return](../../apps/web/src/threads/exact-revision-view.tsx#L39) ·
  [Thread return](../../apps/web/src/routes/threads/$id_.$slug.tsx#L222) ·
  [Board focus](https://github.com/rezics/rezics-next/blob/33ac15692584579f61d6d4f66b4c4350d5e1af8d/apps/web/src/threads/board-feed.tsx#L409) ·
  [search focus](https://github.com/rezics/rezics-next/blob/33ac15692584579f61d6d4f66b4c4350d5e1af8d/apps/web/src/threads/board-discussion-search.tsx#L89).

The routed Storybook already covers opening a readable exact reply from a filtered continuation and returning
to the Board. It also covers the author's choice and replacement, and the mounted Web suite covers a stale
reply and denied action. These are existing witnesses. The current Board and Thread owner owns the replay.
[Routed witness](https://github.com/rezics/rezics-next/blob/33ac15692584579f61d6d4f66b4c4350d5e1af8d/apps/web/src/stories/community/threads/question-board-journey.stories.tsx#L63) ·
[Web action witnesses](../../apps/web/tests/thread-accepted-answer.test.tsx#L270).

## Apache Answer

BrowserOS opened Meta Answer's Questions list and found a checked answer-count badge on a question with one
answer. The question detail rendered **Best answer** on that reply. The site exposes a distinct **Unanswered**
address. Opening the PocketID question from that address and using browser Back restored
`/questions?order=unanswered`. The Questions entry on the detail page points to unfiltered `/questions`.
The public docs describe answer statuses and permissions. [Meta Answer list](https://meta.answer.dev/) ·
[accepted-answer detail](https://meta.answer.dev/questions/D1Wb3/is-there-a-way-to-filter-on-questions-without-an-accepted-answer) ·
[Unanswered list](https://meta.answer.dev/questions?order=unanswered) ·
[PocketID question](https://meta.answer.dev/questions/D1qc3/answer-pocketid) ·
[statuses](https://answer.apache.org/docs/questions/) · [permissions](https://answer.apache.org/docs/permission/).

At the fixed source, the acceptance command receives a question ID and answer ID, checks operation authority
and verifies the answer belongs to that question. The privileged control on each rendered answer accepts it
or clears it by sending the zero ID. An approved edit replaces the answer's main text and records a separate
revision. Acceptance continues to point to the same answer row, so **Best answer** follows the current text.
The public list reads its order and page from the query, and the ordinary detail link carries the question ID.
**Unanswered** is an available-question query with `answer_count = 0`. A question with one visible unaccepted
reply is excluded. [Permission and command](https://github.com/apache/answer/blob/9e6ca4a01d2462491323dbe04cd14ec34303e503/internal/controller/answer_controller.go#L417-L437) ·
[acceptance write](https://github.com/apache/answer/blob/9e6ca4a01d2462491323dbe04cd14ec34303e503/internal/service/content/answer_service.go#L455-L495) ·
[approved edit](https://github.com/apache/answer/blob/9e6ca4a01d2462491323dbe04cd14ec34303e503/internal/service/content/answer_service.go#L404-L435) ·
[row control](https://github.com/apache/answer/blob/9e6ca4a01d2462491323dbe04cd14ec34303e503/ui/src/pages/Questions/Detail/components/Answer/index.tsx#L59-L71) ·
[list query and URL](https://github.com/apache/answer/blob/9e6ca4a01d2462491323dbe04cd14ec34303e503/ui/src/pages/Questions/index.tsx#L42-L58) ·
[Unanswered predicate](https://github.com/apache/answer/blob/9e6ca4a01d2462491323dbe04cd14ec34303e503/internal/repo/question/question_repo.go#L394-L447).

An ordinary answer author cannot delete their accepted answer through the inspected path. Staff can remove
it. The delete updates the answer's status and recounts available answers without clearing the question's
accepted-answer ID on that path. The public card takes its check mark from that ID. This yields a source-derived
failure case where a staff-deleted sole answer can leave a checked zero-answer card and no public Best answer.
A permitted question author can choose another available answer from its row. The removed row's clear toggle
is gone for the ordinary reader. Recovery of the deleted row is a separately authorized action. Useful
precedents are a nearby replacement control and query-addressed filtering. The retained check mark after
removal would be misleading in REZICS, and requiring author deletion to wait for unacceptance would change
its ordinary Content permissions. [Delete guard and recount](https://github.com/apache/answer/blob/9e6ca4a01d2462491323dbe04cd14ec34303e503/internal/service/content/answer_service.go#L119-L162) ·
[status write](https://github.com/apache/answer/blob/9e6ca4a01d2462491323dbe04cd14ec34303e503/internal/repo/answer/answer_repo.go#L87-L109) ·
[count update](https://github.com/apache/answer/blob/9e6ca4a01d2462491323dbe04cd14ec34303e503/internal/service/question_common/question.go#L161-L186) ·
[public answer visibility](https://github.com/apache/answer/blob/9e6ca4a01d2462491323dbe04cd14ec34303e503/internal/repo/answer/answer_repo.go#L356-L377) ·
[list badge](https://github.com/apache/answer/blob/9e6ca4a01d2462491323dbe04cd14ec34303e503/ui/src/components/QuestionList/index.tsx#L205-L214) ·
[recover permission](https://github.com/apache/answer/blob/9e6ca4a01d2462491323dbe04cd14ec34303e503/internal/controller/answer_controller.go#L120-L151).

## Discourse Solved

BrowserOS opened the Product Support category with both `solved=yes` and `solved=no`. From the solved list
the avatar-effects topic exposed a **Solved** summary and a link to post 4. The direct post link opened the
same **Solution** reply. The topic's Product Support link had no solved operand. Browser Back from the topic
to the original list restored `solved=yes`. The official plugin guide also describes a saved URL and search
status operand. [Solved list](https://meta.discourse.org/c/support/6?solved=yes) ·
[unsolved list](https://meta.discourse.org/c/support/6?solved=no) ·
[observed topic](https://meta.discourse.org/t/how-to-turn-off-the-pulsing-additions-to-the-avatar-icon/418722) ·
[solution post](https://meta.discourse.org/t/how-to-turn-off-the-pulsing-additions-to-the-avatar-icon/418722/4) ·
[plugin guide](https://meta.discourse.org/t/discourse-solved/30155).

The plugin stores the accepted post ID, with no revision pin. It serializes the current visible Post and
its normal post URL. Topic authors can choose a visible reply when the category or tag allows solving and
the topic is open, with additional authorized staff and group paths. Moving from the first acceptable reply
to another uses controls on those visible replies. The `post_destroyed` hook runs unaccept as the system
user. It removes the solved row when the last accepted post is deleted. An upstream integration case asserts
that transition. [Answer identity](https://github.com/discourse/discourse/blob/d0aeeb28f940c4c3004d4fc94a01e9a4c625aeec/plugins/discourse-solved/app/models/discourse_solved/topic_answer.rb#L4-L26) ·
[visibility-sensitive summary](https://github.com/discourse/discourse/blob/d0aeeb28f940c4c3004d4fc94a01e9a4c625aeec/plugins/discourse-solved/lib/discourse_solved/accepted_answers_helper.rb#L5-L31) ·
[current post text](https://github.com/discourse/discourse/blob/d0aeeb28f940c4c3004d4fc94a01e9a4c625aeec/app/serializers/basic_post_serializer.rb#L21-L39) ·
[reply URL](https://github.com/discourse/discourse/blob/d0aeeb28f940c4c3004d4fc94a01e9a4c625aeec/app/serializers/post_accordion_item_serializer.rb#L3-L8) ·
[author and staff authority](https://github.com/discourse/discourse/blob/d0aeeb28f940c4c3004d4fc94a01e9a4c625aeec/plugins/discourse-solved/lib/discourse_solved/guardian_extensions.rb#L34-L54) ·
[delete hook](https://github.com/discourse/discourse/blob/d0aeeb28f940c4c3004d4fc94a01e9a4c625aeec/plugins/discourse-solved/plugin.rb#L368-L375) ·
[remove acceptance](https://github.com/discourse/discourse/blob/d0aeeb28f940c4c3004d4fc94a01e9a4c625aeec/plugins/discourse-solved/app/services/discourse_solved/unaccept_answer.rb#L75-L98) ·
[delete regression](https://github.com/discourse/discourse/blob/d0aeeb28f940c4c3004d4fc94a01e9a4c625aeec/plugins/discourse-solved/spec/integration/solved_spec.rb#L424-L436).

Hiding is a separate case. The summary omits a Post the viewer cannot see, and a source fixture asserts the
hidden accepted answer is excluded from public structured markup. The list's solved filter and badge check
stored acceptance without the same visibility predicate. A held solution whose only post is hidden can
therefore qualify for the solved list while its public detail omits the answer. This is a source counterexample,
without a mutation of the public site. Keep the durable status operand and clear labels. Adopting automatic
unacceptance on every loss of visibility would discard a potentially recoverable exact selection.
[Hidden fixture](https://github.com/discourse/discourse/blob/d0aeeb28f940c4c3004d4fc94a01e9a4c625aeec/plugins/discourse-solved/spec/services/discourse_solved/build_schema_markup_spec.rb#L249-L265) ·
[viewer post admission](https://github.com/discourse/discourse/blob/d0aeeb28f940c4c3004d4fc94a01e9a4c625aeec/lib/guardian/post_guardian.rb#L331-L342) ·
[list badge](https://github.com/discourse/discourse/blob/d0aeeb28f940c4c3004d4fc94a01e9a4c625aeec/plugins/discourse-solved/app/serializers/concerns/discourse_solved/topic_answer_mixin.rb#L4-L15) ·
[solved predicates](https://github.com/discourse/discourse/blob/d0aeeb28f940c4c3004d4fc94a01e9a4c625aeec/plugins/discourse-solved/lib/discourse_solved/register_filters.rb#L5-L20) ·
[filter control](https://github.com/discourse/discourse/blob/d0aeeb28f940c4c3004d4fc94a01e9a4c625aeec/plugins/discourse-solved/assets/javascripts/discourse/connectors/bread-crumbs-right/solved-status-filter.gjs#L44-L62).

## Two bounded follow-ups

1. **Return from an unavailable exact answer.** Reuse the captured Board address for an explicit recovery
   action when the originating Board can be independently admitted. The closed URL parser checks format,
   locale and operands. It supplies no authority on its own. Preserve the original filter, query or sort
   and cursor, and rerun ordinary Board admission. If the old row left the filter, focus the results heading
   and keep the filter. A refused or expired cursor can use the existing first-page restart within the
   same filter. The cost is one separately authorized origin check or a trusted route handoff with a current
   destination read. A pasted or forged address, an inaccessible Board or an unrelated browser entry must
   yield the existing neutral failure. This candidate is covered if the managed unavailable route already
   offers an equivalent in-app action. [Existing origin validation and restart](https://github.com/rezics/rezics-next/blob/33ac15692584579f61d6d4f66b4c4350d5e1af8d/apps/web/src/threads/board-navigation.ts#L68).
2. **Clear an unavailable selection from the Thread.** For a currently authorized writer, expose only a
   clear capability distinct from the opaque CAS value. Place the existing clear command and confirmation
   in a Thread management area when no card can host them. The existing ID is non-null after a clear, so it
   cannot express this capability alone. Keep the cleared or withdrawn answer ID, revision, text and reason
   absent. A replacement still requires a currently admitted exact reply. This costs one authorization-scoped
   response field and mounted integration work, with no public classification change. A managed author route
   that already clears the concealed selection without exposing source metadata closes this candidate.

### Falsifiable acceptance

- Begin on an **Answered** continuation or an answered search window with a known row, then open its exact
  accepted reply. Edit the reply while the old revision stays public. Require the original text, an answered
  result, and unchanged return coordinates. Deliberately select the newer revision to prove those two
  revisions stay distinct.
- In separate cases restrict the old revision, remove the reply, and hide the last public reply. Reopen the
  exact address anonymously. Require the neutral unavailable view, zero selected metadata, no replacement
  body, and live classification as **Replies without an accepted answer** or **No public replies** as
  appropriate. A valid origin returns to the original filtered address and focuses its heading if the row
  dropped out. An expired cursor restarts only through the existing recovery. A mismatched or newly forbidden
  Board cannot be reached through a recovery control derived from that address.
- As the eligible author or moderator, refresh the Thread after the loss, then clear the selection when
  no replacement reply is available. Require one native transition, a confirmed accessible status, and no
  clear control on an already cleared selection. Race a replacement and revoke authority before a clear.
  The stale or revoked write must fail, and the still-current selection must survive. An ordinary reader
  should see the same public output before and after clearing a concealed selection.

Use the existing CI-QA-01 journey as the check entry point. BrowserOS observations were anonymous and
read-only. The destructive and permission-transition findings are source and existing test evidence.
This research did not start a competing REZICS replay.
