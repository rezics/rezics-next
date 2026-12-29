# Where did my Switch session go?

[Current contract](../../capabilities/library/footprint.md#review-a-launcher-file-in-web)

A player imports a session from October 4. The file says 20 minutes and three
seconds on a Switch card. The player had already corrected that run to 30 seconds
on the Windows port the next day. Checking the Switch timeline can find other
plays, even an identical interval, while missing this correction entirely.

**Follow the acknowledgement.** Keep the review open and let the player ask
what the exact private record says now. Keep the result of the import separate.

## A comparison anchored to one item

The [WordPress Revisions guide](https://wordpress.org/documentation/article/revisions/)
shows comparison between selected versions, with title and content changes and
a separate restore action. The comparison can be linked. The
[WordPress 6.8.1 source](https://github.com/WordPress/wordpress-develop/blob/6.8.1/src/wp-admin/includes/revision.php#L21-L64)
checks that the requested revisions belong to the relevant post, allowing the
post itself as a side. It [keeps the title in the comparison](https://github.com/WordPress/wordpress-develop/blob/6.8.1/src/wp-admin/includes/revision.php#L122-L139)
even when the title is unchanged. These observations come from the guide and
[GPL-2.0-or-later code](https://github.com/WordPress/wordpress-develop/blob/6.8.1/src/license.txt).
I did not open a private editor or restore anything.

Here the two sides are a local submission and one current record. The original
file carries a run ID. The import acknowledgement supplies the private record
ID associated with that run. A release, date or title can change without breaking
that association. Show both titles and inspectable IDs even when the labels are
identical. A version picker would promise history we do not have. A restore
button could undo the player's deliberate correction.

## Follow one line and return to another

In Web **Footprints**, open **Import Launcher footprints**, review a file, choose
the Switch release and confirm selected runs. In the earlier local visit, the
reply for line 5 yielded the precise record ID, then the review discarded it.
The suggested title timeline contained only the earlier play from line 2.

In the [comparison visit](../../../apps/web/src/stories/account/footprints/footprints.stories.tsx),
use **Compare session** on line 5. The submitted run and private record show
different releases, a Windows platform, different UTC intervals and different
durations. Process time and user reports are distinct measurements. A day alone
stays a day. An unknown duration stays unknown. The entry timestamp says when
the record was written and cannot supply a missing activity time.

Close the phone sheet or press Escape in the desktop dialog. On line 6 the
acknowledged record is missing. That says nothing about why. On line 7 the first
inspection fails. Reopen it and the visible facts agree, but the save is still
unconfirmed. The next confirmation contains only line 8. Cancel and its check
remains. These are synthetic sessions observed on the local Web route with a
touch viewport and a desktop keyboard.

## What can settle the question?

The [review](../../../apps/web/src/footprint/run-selection.tsx) keeps a receipt ID
per acknowledged line in the current file. Each opening makes one
[private read](../../../apps/web/src/footprint/server.ts) for the same reader and
session, independent of the number of timeline pages. The
[record endpoint](../../../services/kernel/src/footprint/routes.ts) checks ownership
and returns only the subject references and titles it can disclose. If the subject
is unavailable, never fill it from the file. On reader change, discard the review
and any pending comparison. Reopening costs another read and can reveal a more
recent correction.

Suppose the first save loses its reply before returning an ID. Two other runs
have exactly the same times. Now prefer **Timeline** for context and leave
comparison unavailable. Only a deliberate retry of the original request can
recover the acknowledgement through this review. Even with an ID, inspecting
a record cannot retry, confirm, overwrite or advance the batch. Once the review
ends, the file alone cannot reconstruct the private IDs.
