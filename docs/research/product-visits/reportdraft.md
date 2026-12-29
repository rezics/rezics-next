# What should survive removing the last passage?

[Current contract](../../capabilities/library/passage-notebook.md#reading-report)

A reader adds **The clock** twice, once for the timetable and once for the
stopped watch. She writes a different observation on each visit. She unchecks
the second comment while deciding which reading to share. On the phone she
taps **Remove** beside **Move down**. Adding the same bookmark again used to
produce a blank comment. Removing the last entry also closed the report and
took away the only way back to the writing.

## What does the reader expect to lose?

[KOReader’s bookmark actions at v2025.10](https://github.com/koreader/koreader/blob/v2025.10/frontend/apps/reader/modules/readerbookmark.lua#L800-L841)
([AGPL v3](https://github.com/koreader/koreader/blob/v2025.10/COPYING))
ask separately about erasing the selected notes and removing the selected
bookmarks. Each decision acts on a different part of the reader’s collection.
That distinction matters here too. Someone shortening a report has given no
instruction to edit a bookmark or a comparison saved elsewhere. Requiring
confirmation for every removal would also interrupt someone trying several
orders with empty entries. Reserve confirmation for discarding written work.

[Joplin’s trash guide](https://joplinapp.org/help/apps/trash/) explains how a
restored note goes back to its original notebook. If that notebook has gone,
the reader can still find the note in **All notes**. The
[trash service in v3.2.13](https://github.com/laurent22/joplin/blob/v3.2.13/packages/lib/services/trash/index.ts#L6-L36)
([library license, AGPL-3.0-or-later](https://github.com/laurent22/joplin/blob/v3.2.13/packages/lib/package.json#L7))
uses the deletion state and original parent to decide where an item appears.
A note inside a deleted folder can still appear under that folder. Keeping
context makes the restore action predictable. A notebook with durable trash
also gives its owner a better chance of recovering work after an interruption
that closes the app. Library has no permission to start keeping private drafts
after this visit. A reader who wants a lasting copy can review the active
entries and explicitly download or copy the report.

These observations come from public instructions and source inspection.
I did not connect a reader account or run either external client.

## Which copy comes back?

A timed Undo can expire while the keyboard covers it or while the reader
checks a translation. A single undo slot can also lose the first comment on
a second mistaken tap. Keep the removed entry beside its own wording and
references for this visit. A second addition of **The clock** remains an
independent choice. Restore the exact entry with its prior checkbox setting.

Consider three entries in order, the timetable, the watch and the translation.
Remove the watch with its comment unchecked. Move the translation up. The
preview should have two numbered sources, translation then timetable. There
is no check of the removed source and its text never enters the transfer.
Restore the watch. It fits between the other two, still unchecked. Checking
it deliberately adds its own comment to the next preview. The resulting
[reading report](shelfnotes.md) can still represent both visits to the same
block without repeating a source read within that review.

The existing Reader round trip can carry the draft in memory. If the chapter
is withdrawn meanwhile, the next review can retain a gap without a link.
If account bookmark access is denied, retire all writing, including removed
comments. Recovery grants no right to the chapter. A reload also ends the
draft. Within the visit, the ten removed slots never evict earlier comments
to accommodate a new removal.
