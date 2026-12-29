# Can I come back tomorrow to a note on one paragraph?

[Current contract](../../capabilities/library/passage-notebook.md#passage-notes)

A reader names a bookmark **The clock**. The name is easy to spot in a
chapter list. Her explanation takes two paragraphs. She wants to revisit the
clock tomorrow, check one detail and amend her explanation in the same
browser. Requiring a second bookmark would invent a comparison. A comment
on a reading report disappears when she leaves Library.

## What stays attached?

In the [KOReader guide](https://koreader.rocks/user_guide/), tapping a
highlight lets the reader add a note. Its marker can be a line or an icon.
The bookmarks list can show the note, the highlight or both. At
[v2025.10](https://github.com/koreader/koreader/blob/v2025.10/frontend/apps/reader/modules/readerhighlight.lua#L2227-L2241),
the highlight action passes the annotation index into the note editor.
[Deleting a note](https://github.com/koreader/koreader/blob/v2025.10/frontend/apps/reader/modules/readerbookmark.lua#L453-L457)
clears its field and updates the counts while retaining the highlight.
The project publishes its code under [AGPL v3](https://github.com/koreader/koreader/blob/v2025.10/COPYING).

Two decisions carry over. A small marker is enough for the reader scanning
bookmark names. Removing the explanation should leave the original bookmark
alone. KOReader also lets the reader choose among overlapping highlights.
That works better for several separate interpretations of individual words.
Library has an account bookmark at a paragraph. One note per bookmark makes
the unit explicit. Device quotations keep their own text selection rules.

[Zotero’s PDF reader and note editor](https://www.zotero.org/support/pdf_reader#working_with_annotations_in_notes)
lets a writer collect selected annotations into a note and use **Show on
Page** to check one in context. Page positions can become unreliable if the
PDF is rearranged outside Zotero. In Library the writer can use **Open in
Reader** for the same check. Collecting material for a separate argument is
a different choice. The [reading report](shelfnotes.md) takes its own
comments. It should never start with a long private explanation silently
inserted or shortened to fit a report entry.

These are readings of published instructions and source. No other reader
account, file import or client installation was used.

## A successful jump can still be wrong

Suppose the bookmark now points to paragraph two while paragraph three,
the subject of the explanation, still exists in the same chapter. The
comparison reader permits a step away from a bookmark. Asking to open
paragraph three can therefore succeed. The chapter title, language and
even the verified document digest could all match.

Check both the returned block and the actual bookmark block against the
stored position. Also compare the publication, chapter occurrence,
language and exact body. Repeat this check before saving or jumping. On
a mismatch the author can still read and remove her own words against
the original reference. Leave the note there even if another edition has
the same title. Denial of account bookmark access closes the private view.

A reader who wants a durable copy outside this browser should choose a
separate transfer of their own words before clearing site data. This
local convenience depends on a trusted browser profile and continued
access to the account. It supplies neither synchronization nor a backup.
