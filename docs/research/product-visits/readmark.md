# Seven is finished. Four is still my place.

[Current contract](../../../apps/web/src/library/continue/chapter-queue.md)

Use **Mark chapter read** at the end of seven when you plan to come back for
five and six. You can undo it there. **Back to saved chapters** takes you to
the gaps in Catch up. To see the same gaps on a tablet, enable
[chapter mark sync](../../../apps/web/src/library/continue/chapter-queue.md#use-another-device)
on both devices. Komga’s series controls are a stronger fit for finishing a
whole run at once.

## What completion changes

[Kobo's eReader instructions](https://help.kobo.com/hc/en-us/articles/360017481154-Mark-a-book-as-Finished-on-your-Kobo-eReader)
put a deliberate finish command on the book. From My Books, hold the cover
and mark it finished. Kobo retains bookmarks and annotations but reopens at
the beginning. That makes sense when the next visit is a reread. Applying
that behavior to the whole serial would cost this reader a passage in four.

[Komga's progress guide](https://komga.org/docs/guides/read-progress/) describes a
different useful unit. A series shows how many books remain, each user sees
their own progress and the menu can change one book or a series in either
direction. If each issue is a book, this can represent the two skipped issues.

I also read Komga's [MIT-licensed source](https://github.com/gotson/komga/blob/83356fe962fa6f238ffd1291a963471cfb823ee9/LICENSE)
at `83356fe`. In the [page-based path](https://github.com/gotson/komga/blob/83356fe962fa6f238ffd1291a963471cfb823ee9/komga/src/main/kotlin/org/gotson/komga/domain/service/BookLifecycle.kt#L410-L455),
reporting the last page can complete a book. Explicit completion records
the final page and clearing progress removes the record. On a
[change in page count](https://github.com/gotson/komga/blob/83356fe962fa6f238ffd1291a963471cfb823ee9/komga/src/main/kotlin/org/gotson/komga/domain/service/BookLifecycle.kt#L85-L95),
analysis can move an already completed book to its new end. These are
documented actions and source observations. I did not operate either
product with a private library.

## Try a correction

Suppose seven was complete on Tuesday. On Wednesday its final sentence
changes how many times a bell rang. Keeping the completion through a repack with
identical text saves a repeat decision. Carrying it through this correction
could hide the only update worth reading. A chapter short enough to fit on
one screen also reaches 100% before a reader has decided anything.

The [serial examples](../../../apps/web/src/stories/library/continue/serials.stories.tsx)
give those choices different effects. In the backlog, the saved fourth
chapter belongs to a previous publication. Open seven directly, mark it and
return. Five and six still need attention. In the correction example, mark seven
in Catch up first. Open it, then try **Read · Undo** at its ending. An edit
arrives while seven is open and the old action stops. Reload and return
through Catch up. **Other version read** explains why the new seven still
needs attention. Mark and undo on today's seven. Tuesday's mark survives.

This costs a private saved-position check and a current placement check on
each deliberate change. The reader never has to load five or six to do it.
Different texts have separate records. Undo on the tablet removes the
phone’s mark on that text after sync. It cannot remove the earlier revision’s
mark or move a checkpoint. Use **Save position** if the next visit should
start here.
