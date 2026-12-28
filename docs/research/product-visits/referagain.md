# Which crossing had the return ticket?

[Current contract](../../../apps/web/src/studio/manuscript-contract.md#read-a-second-chapter)

While writing Night 19, I check the second mention of *bank* in *The crossing*.
I open another chapter with the same title to check the bus timetable. When I
return, the author has corrected the date on the ferry ticket. I need to see both
what I read and what changed. A second search of the latest drafts loses the first
piece of evidence.

## The place belongs to the reader

The [Scrivener 3 Windows manual](https://www.literatureandlatte.com/docs/Scrivener_Manual-Win.pdf#page=120)
describes back and forward controls in each editor’s header. This keeps the
sequence of documents local to the pane I used. In
[novelWriter v2.7](https://github.com/saga-soft/novelWriter/blob/v2.7/novelwriter/gui/docviewer.py#L11-L17)
(GPL-3.0-or-later), the viewer [records document handles and scroll positions](https://github.com/saga-soft/novelWriter/blob/v2.7/novelwriter/gui/docviewer.py#L529-L582).
It skips consecutive visits to the same document. Moving back loads the document
and restores the scrollbar. I read the manual and source without running either app.

In Studio one document can have two relevant saves. The same line can sit at a
different height after a phone rotates. Put **Recent** inside Reference and show
the save, phrase and occurrence together. The writer can choose the earlier date
directly without loading every intervening chapter.

## Try the two dates

In the [Web example](../../../apps/web/src/stories/content/studio/manuscript-reference-recent.stories.tsx),
leave an unfinished sentence in Night 19. Open **Reference**, select *The crossing*
and find the second *bank*. Use **Change chapter → Next drafts** and check
*timetable* in the other *Crossing*. **Recent** distinguishes their document IDs.
Choose the second *bank* to read the original save. The newer-save notice leads
to **Versions**, where the latest ticket says Friday. **Write** resumes Night 19.

If the question is where the word occurs in current drafts, use
[Find in drafts](referencehit.md) again. Recent can recover a specific older save
while the panel remains open. It cannot establish what an edition published.
