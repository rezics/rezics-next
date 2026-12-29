# Which readings should move by a week?

[Current contract](../../capabilities/library/collections.md#shift-several-deadlines)

Use **Shift dates** in the Lists editor to revise several deadlines on one page.
Leave timed meetings with the service that owns their invitations. An organiser
can move six readings without having to paste six discussion links again.

## An exception in the middle

The winter club has 100 archive entries. Items 1 and 2 on the next page are both
Chapter 2 of the same book on February 22, 2028. One group wants another week.
The other needs to finish on time. Move items 1 and 3–7 seven days later. The
first deadline now falls on leap day, already reserved for item 8.

Selecting by chapter or title moves both groups. Selecting by date range does
the same. A rule that forbids two assignments on one day rejects the original
programme as well as the revised one. Show the page position and chapter through
confirmation. Report other items sharing the resulting date and let the organiser
decide. Compare against where the other readings will end up. A day another
selected item is leaving can be free.

## What the references settle

| Public evidence | Decision for Lists |
| --- | --- |
| [Canvas bulk editing](https://community.instructure.com/en/instructure/kb/articles/660664-how-do-i-bulk-update-due-dates-and-availability-dates-as-an-instructor) offers checked assignments, a forward shift by days, validation and a separate save. The instructor can also remove dates. | Keep explicit selection, a preview and a separate save. Leave clearing dates with the individual schedule editor, where the owner can see what becomes an ordinary note. |
| [Asana Timeline](https://help.asana.com/s/article/timeline) moves several tasks by dragging. Its sorted list offers one-day adjustments from the keyboard. | A whole-day amount in either direction gives a phone and keyboard the same operation. Moving a deadline should never reorder the guide. |
| Hardcover Bookclub’s [meeting update](https://github.com/TSPARR/hardcover_bookclub/blob/3615b27c970e4a90088a0b29304b0de2afdd6811/bookclub/views/meeting_views.py) resolves the meeting ID, checks group settings and change authority and parses a start time. Source at the linked revision, [GPL-3.0](https://github.com/TSPARR/hardcover_bookclub/blob/3615b27c970e4a90088a0b29304b0de2afdd6811/LICENSE). | Bind each change to its occurrence under current note-edit authority. A reading day has no start time. Do not create appointments, reminders or invitations. |

These are documentation and source observations. The product decisions are
our interpretation. No external course, calendar or club was changed.

## What a reader sees after a partial save

In the local [collection editor](../../../apps/web/src/stories/library/collections/collection-editor.stories.tsx),
the Shift Conflict example starts on the second page. On a phone and with a
desktop keyboard we saved the original eight deadlines in the browser, then
shifted six. The first two note writes succeeded. A simulated revision change
stopped item 4, leaving items 5–7 unsent. **Review against latest** kept those
four edits for another save. The invalid February 30 note stayed outside the
picker and the first Chapter 2 retained its prompt and discussion link.

In **Reading dates → Compare saved plan**, six rows showed their previous date.
The second Chapter 2 still had its original day. Parsing both downloaded
calendars locally confirmed eight distinct event IDs with unchanged links,
six seven-day moves and two readings on February 29. Nothing was imported
into a live calendar.

## When the recommendation changes

A club needs to close all discussions until the new date and prevent readers
from seeing any of the six changes until all succeed. An edit to a public
reading note does neither. The first two writes can be visible even if the
third conflicts. Review the remaining changes against the latest collection.
A note-only edit does not advance the parent revision. Concurrent note edits
therefore have no independent conflict guarantee. Use an assignment service
with the required release controls if that matters.

A collision on a different page also falls outside this preview. After saving,
open [the public date review](clubcalendar.md) across the guide. A downloaded
calendar remains an independent copy.
