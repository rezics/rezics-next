# Was the prequel before four? Keep ten in sight.

[Current contract](../../../apps/web/src/library/continue/chapter-queue.md)

Use **Catch up** to compare a missing chapter with what comes next. From
**Continue → Saved chapters**, leave four saved, find ten on the second page
after it, then check **Before save**. If the publisher inserted a prequel
before chapter one, its title may be another page away. **After save · Page 2**
gets you back to ten. You can still check the prequel again after looking
at the next two books.

## Two ways to return

[Apple Books on iPhone](https://support.apple.com/guide/iphone/read-books-iphc1af7c57/ios)
distinguishes turning back one page from returning to the previous reading
location. Tap the page to reveal the return arrow, use it to revisit the
earlier place and tap it again for the current place. That second tap is
the useful part here. A reader comparing two passages needn't remember
either page number.

[KOReader's guide](https://koreader.rocks/user_guide/) describes returning
from jumps through the book map, bookmarks and the skim tool. In its
[AGPLv3 source](https://github.com/koreader/koreader/blob/26bcacf80b203e28e0c6b8f1a3f1a19d0a4cebf0/COPYING)
at `26bcacf`, [Back and Forward](https://github.com/koreader/koreader/blob/26bcacf80b203e28e0c6b8f1a3f1a19d0a4cebf0/frontend/apps/reader/modules/readerlink.lua#L992-L1038)
compare the current position with a saved location and can pass over a
duplicate. [Recording another jump](https://github.com/koreader/koreader/blob/26bcacf80b203e28e0c6b8f1a3f1a19d0a4cebf0/frontend/apps/reader/modules/readerlink.lua#L791-L815)
clears the forward history. These are observations from public instructions
and code. I didn't run either reader with a personal collection.

## Two searches in a changing book

A chronological trail works well for following a reference from a footnote
to a chart and retracing each jump. Use KOReader for that job in a local
document. In a serial queue, opening another earlier page should still leave
ten one switch away. Each side has its own last page and previous pages.
The switch names the destination, while the arrow and unmarked count refer
only to the chapters shown. A third book has its own pair of searches.

The [prequel and expired-page examples](../../../apps/web/src/stories/library/continue/serials.stories.tsx)
exercise a limit to that analogy. Page two is a position relative to a
specific save and publication. If an old cursor expires while the reader
checks the prequel, the same page number cannot establish which chapters
belong there. Catch up stops and offers a fresh check from the save. It
keeps no hidden list of chapter titles or links. Only the visible books
need rechecking. Moving to another page of saved books ends the comparison.

Use **Mark chapter read** to keep a decision about the exact text in this
browser, or **Save position** to change where reading resumes. Searching
either direction does neither.
