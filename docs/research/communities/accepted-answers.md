# What happens to an unavailable accepted answer?

[Current contract](../../products/community/posts.md)

The selected answer can be deleted, hidden or inaccessible to one reader. These implementations separate the selection from what the visiting reader may see. [Questions and discussion](../../products/community/posts.md)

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
