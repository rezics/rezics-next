# Which printing did I open this answer from?

[Current contract](../../capabilities/catalogue/community.md#subject-discussion-and-questions)

Keep the printing as a hint for this visit. Give a second reader the exact reply revision alone.
These choices diverge as soon as two printings share a title and a single discussion.

## Follow the check mark

On [Discourse Meta](https://meta.discourse.org/t/how-to-turn-off-the-pulsing-additions-to-the-avatar-icon/418722),
the opening showed part of the solution. Two links in that opening targeted
[reply 4](https://meta.discourse.org/t/how-to-turn-off-the-pulsing-additions-to-the-avatar-icon/418722/4).
The [Solved guide](https://meta.discourse.org/t/discourse-solved/30155) describes who can choose it and how
to filter topics. At [Discourse 0251c030a, GPL 2.0 or later](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/README.md#copyright--license),
[acceptance](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/plugins/discourse-solved/app/services/discourse_solved/accept_answer.rb#L198-L207)
creates a [topic answer](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/plugins/discourse-solved/app/models/discourse_solved/topic_answer.rb#L5-L30)
that identifies the Post and who selected it. Those IDs alone cannot identify the wording at acceptance.
Keep the short route from a question to its solution. For a citation, pin the version too.

[Stack Overflow's guidance](https://stackoverflow.com/help/accepted-answer) treats acceptance as one
asker's judgment. The Stack Exchange API documents acceptance and last edit time on the
[answer](https://api.stackexchange.com/docs/types/answer) and a separate GUID and Post ID on the
[revision](https://api.stackexchange.com/docs/types/revision). A later edit time cannot tell a reader
which text persuaded the asker. Show the original selection as the reason for arriving and leave the
current choice to the live discussion.

## Follow the book

BookWyrm's [edition list](https://docs.joinbookwyrm.com/adding-books.html) starts from the book description.
Its [posting guide](https://docs.joinbookwyrm.com/posting-statuses.html) distinguishes reviews, comments,
quotes and replies and supports spoiler warnings on all four. In
[BookWyrm v0.8.5](https://codeberg.org/bookwyrm-social/bookwyrm/src/tag/v0.8.5/bookwyrm/views/books/books.py#L47-L94)
([Anti-Capitalist Software License 1.4](https://codeberg.org/bookwyrm-social/bookwyrm/src/tag/v0.8.5/LICENSE.md)),
the book view resolves an edition and can gather privacy-filtered reviews across its parent work.
Searching across editions helps readers find criticism. It would be a poor basis for assigning a page count
to one printing. These are documentation and source observations. Only the Discourse example above
was a live topic visit. No external decisions or posts were made.

## Try to disprove the preference

In the [routed example](https://storybook.rezics.dev/?path=/story/pages-subjects-edition-answer--questions),
a reader opens Questions on the English hardback. Ten records are linked. The hardback and paperback
have the same preview title. The selected revision describes 356 pages with a map. An edit to the same
reply describes the 368-page paperback. Going straight to the current reply loses the map. Taking the
first four linked records in catalogue order loses the hardback until page three.

Open **Accepted answer**, inspect the ISBN and then **Propose a Wiki correction**. The originating
record can lead the choices after the [existing disclosure check](../../../apps/web/src/threads/reply-evidence.ts).
The reader still chooses a target and [verifies the claim](answer-and-edition.md). Back returns to the list.
If the author [clears the choice](../../../apps/web/src/stories/subjects/community/edition-answer.stories.tsx)
while the reader is opening it, the revision can still support a citation. **Open this post in the thread**
shows the edited reply without a check mark. If access is lost, keep the route back to Questions and
discard the evidence.

Reverse the recommendation for a librarian opening the same address from a bibliography. They may be
checking the paperback. Giving the hardback priority would invent a visit and potentially reveal another
reader's route. Likewise, if the current opening no longer links the hardback, even the original reader
must choose from the remaining eligible entries. A [single in-memory arrival](../../../apps/web/src/threads/answer-origin.ts)
per router adds no request or result cache. It cannot reconstruct an earlier browsing trail after a reload.
