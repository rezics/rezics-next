# What if I want a different chapter next?

[Current contract](../../../apps/web/src/library/continue/chapter-queue.md#choose-a-reading-order)

Keep the passage in four. Read seven, check a revised French chapter in a
different book, then come back to five. The volume’s next chapter after seven
is a poor answer. So is advancing a progress counter to seven. Both would
lose the reader’s choice to return to an earlier gap.

## Order the text you mean to open

[Komga read lists](https://komga.org/docs/guides/readlists/#read-list-ordering)
can arrange whole books by hand or by release date. Its
[read list model](https://github.com/gotson/komga/blob/83356fe962fa6f238ffd1291a963471cfb823ee9/komga/src/main/kotlin/org/gotson/komga/domain/model/ReadList.kt#L7-L22)
keeps indexed book IDs and a separate flag for filtered membership.
Use a book list for an ongoing crossover across volumes. Tonight’s list
needs two different chapters of the same volume. A book ID alone cannot
say which to open, and a hidden chapter cannot become permission to skip it.

[Pocket Casts Up Next](https://support.pocketcasts.com/knowledge-base/playing-episodes-and-managing-your-queue/)
lets listeners reorder episodes with a keyboard and choose a different next
episode without rebuilding the queue. Keep that direct control. A chapter
ending also has the publication’s own navigation and a separate
[read mark](readmark.md). Name the chosen destination at the ending and
let the reader decide whether to take it.

## A changed chapter breaks the sequence

Try **Continue → Saved chapters → Catch up → Choose chapters**. Put the French
revision between seven and five, then open seven. If the revision disappears
before the next turn, stop on seven. The reader can retry a failed lookup or
return to the order to remove an unavailable choice. Opening five deliberately
still leaves four saved. [Keep an order on this device](savedorder.md) for
another visit. The device copy does not sync to another browser.
