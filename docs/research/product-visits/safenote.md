# Which note did you agree to delete?

[Current contract](../../../services/kernel/src/content/private-favorites.md#ownership-and-bounds)

On a laptop, mark a favorite for removal. It has no note. Before confirming,
use a phone to add “Ask the translator about chapter four.” The laptop still
shows the same book. A confirmation that covers *any* attached note would
hide the one thing the reader just decided to keep.

## Two ways to protect another device’s work

[Zotero’s Web API v3 write guide](https://www.zotero.org/support/dev/web_api/v3/write_requests)
requires the last item version when deleting one item. A missing precondition
gets 428, an outdated version gets 412 and success gets 204. A delete of
several items instead uses the last library version. A client can retrieve the
changed item and present a new decision. The guide describes an API, without
establishing what a particular desktop confirmation shows.

[Joplin’s conflict guide](https://joplinapp.org/help/apps/conflict/) describes
editing the same note on two devices before syncing. The reader can compare a
local copy in Conflicts with the remote version and recover passages. In
[Joplin 3.2.13](https://github.com/laurent22/joplin/blob/v3.2.13/packages/lib/services/synchronizer/utils/handleConflictAction.ts),
the note branch checks whether the difference matters before making a conflict
copy. The [repository license](https://github.com/laurent22/joplin/blob/v3.2.13/LICENSE)
defaults to AGPL-3.0-or-later with directory exceptions. These observations
come from the manual and source. No account or live sync was used.

## Where the reader decides

In [Favorites](../../products/personal/saved.md), use the saved entry ID and
the exact private text visible when removal began. Absence is a value too.
If an annotation wins the race, leave the entry intact. Reload it, read the
new text, then choose again. The source may already be unavailable. Its old
title cannot identify the row, so use the save time and reference.

On a book or discussion, the bookmark button knows the save ID but has no
note text. Try removing an unannotated entry once. On conflict let the reader
cancel before revealing private writing. A request to review costs one
owner lookup and disclosure of at most one source, even for a bookmark on
page fifty. Confirming the displayed note is a separate write. A second
change requires another review. A failed lookup offers no destructive action.

Moving a bookmark to the top elsewhere should not block removal of the same
note. The comparison deliberately allows a note changed from A to B and back
to A. If a reader needs proof that **no intervening edit occurred**, prefer a
monotonic item version like Zotero’s. If both devices have unsent drafts,
Joplin’s separate copy can preserve work this comparison cannot see. A deliberate removal moves the saved text
and link to [Trash](../../capabilities/accounts/deletion.md). The owner can still review
the note during recovery, even when the original source has become unavailable.
