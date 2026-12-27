# Can I review one course without moving the others?

[Current contract](../../../apps/web/src/library/continue/study.md#choose-cards)

Use a temporary selection for a reader who can identify a course by its questions
or publications. Keep one schedule per saved bookmark. A learner who needs new
questions to join named courses automatically should keep their existing course tool.

## What defines the set?

The public [RemNote card table](https://help.remnote.com/en/articles/6904503-practicing-specific-flashcards#h_c821fd651e)
takes the filtered rows into a practice queue. The learner can take just the due cards
or practice all. [Combining documents](https://help.remnote.com/en/articles/6904503-practicing-specific-flashcards#h_d178bef6af)
also gives the set a home in the notes. The practice modes section describes taking
early answers into account and an option to skip recording them.

[Anki Custom Study](https://docs.ankiweb.net/manual/filtered-decks#custom-study)
can start with forgotten cards or a preview. A [manual search](https://docs.ankiweb.net/manual/filtered-decks#creating-manually)
also has an order and a limit. In [Anki 25.09, scheduler/filtered/mod.rs](https://github.com/ankitects/anki/blob/25.09/rslib/src/scheduler/filtered/mod.rs#L123-L139)
(AGPL-3.0-or-later per file header), the builder excludes suspended, buried and
already filtered cards before moving matching cards in order. The
[rescheduling choice](https://docs.ankiweb.net/manual/filtered-decks#rescheduling)
determines whether performance normally changes their home schedule.

These are manual and pinned source observations. I did not try a signed-in course,
measure retention or port a scheduler. My conclusion is that choosing membership
and choosing which answers count deserve separate decisions. Saving a second deck
would introduce two places to edit the same question and a merge problem on transfer.

## Work through a collision

Suppose two translations use the chapter title *The last boat*. One prompt asks
where the key ended up. A second course uses the same prompt in a different book.
A search for “key” matches all three. One translation is due, one is due tomorrow
and the unrelated book is overdue.

1. Open **Library → Continue → Account bookmarks → Study cards → Choose cards**.
   Search the [local questions](../../../apps/web/src/library/continue/study-selection.tsx)
   even if the second translation is on the next bookmark page. Check the language
   and publication for each candidate. A chapter title cannot establish membership.
   Select two and check **Show selected** before starting. Selecting a publication
   takes that exact release, including other questions outside the search.
2. **Grade due** offers one card. Only a revealed answer can earn a grade. If the
   translation has been withdrawn, set it aside. Retry after access returns or repair
   the source explicitly. The available translation cannot answer for the other one.
   Opening the original bookmark in Reader and returning preserves the pending card.
3. Grade **Again**. Reopen the selection to practice both, or just the cards ever
   missed. Seeing the answer now leaves the ten-minute retry intact. Return to the
   schedule and the overdue question in the other course still comes first.

The picker works within the [existing bounds](../../../apps/web/src/library/continue/study.md#boundaries-and-work).
A release reference travels with each card. Chapter, language and current book title
require admission on demand. This makes selection possible with partial evidence at
the cost of checking individual sources. The picker cannot search unread chapter text
or infer translation relationships.

## When I would choose differently

A lecturer adds six new passages each week under the same document and expects a
returning student to receive just the new cards plus due work for that document.
One of the new questions omits the course name. Repeating a prompt search loses it.
Selecting the whole publication adds questions for a different seminar. I would use
RemNote's [document practice](https://help.remnote.com/en/articles/6904503-practicing-specific-flashcards#h_5aa9e58c72)
in that case. A durable course needs an owner for membership and changes over time.
Neither a bookmark address nor a lifetime miss count provides that information.
