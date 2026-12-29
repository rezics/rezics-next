# Can I open one saved viewing without losing two drafts?

[Current contract](../../capabilities/library/consumption-diary.md#transfer-a-letterboxd-diary-row)

**Ask before leaving the review, while the whole queue is still available to download.**
The journal and the local queue have different lifetimes. Saving one viewing gives that
screening a session. It says nothing about the reader’s intentions for the other rows.

## Where the work disappeared

In Web History I chose the first Brazil (1985), its Director’s cut and a leap day. I kept
a second draft for a fictional film of the same name from 2021, correcting an impossible
day to just February 2023. Clear immediately returned to the CSV picker. On a second pass I
kept both drafts again and saved a different screening with the Love Conquers All cut.
Open session took me directly to that viewing. Both drafts disappeared with the import.

The [earlier transfer](filmreview.md) offered a private progress download before leaving.
The reader had to anticipate the loss. The journal guard still protected a lost reply, but
the third screening already had its reply. Registering the other rows only with a router
blocker would miss an earlier step. History can remove the import when it starts closing
its current reading window, before it requests the next route.

## A comparison with OpenRefine

I read the public [export manual](https://openrefine.org/docs/manual/exporting) and the
[BSD-3-Clause source](https://github.com/OpenRefine/OpenRefine/blob/c4ba2e0a7b6483409e493168dd062ab326cf84f5/LICENSE.txt).
I did not run an OpenRefine instance. Its distinction between the current data view and the
whole project matters when a reader filters 5,000 rows down to one.

* The [project list](https://github.com/OpenRefine/OpenRefine/blob/c4ba2e0a7b6483409e493168dd062ab326cf84f5/main/webapp/modules/core/scripts/index/open-project-ui.js#L309-L327)
  names the project during deletion. The [multiple selection path](https://github.com/OpenRefine/OpenRefine/blob/c4ba2e0a7b6483409e493168dd062ab326cf84f5/main/webapp/modules/core/scripts/index/open-project-ui.js#L461-L482)
  confirms the selection count first. In History, name the file and count drafts and skips
  across all pages. For replacing a single draft with Skip, identify the row, title and year.
* The [archive command](https://github.com/OpenRefine/OpenRefine/blob/c4ba2e0a7b6483409e493168dd062ab326cf84f5/main/src/com/google/refine/commands/project/ExportProjectCommand.java#L54-L69)
  saves the project before streaming it. The manual explains that project history can
  expose information hidden from the current view. Use the whole queue here, but keep the
  existing limited private JSON. Omit raw source rows, ratings, tags and retry keys.
  Keep the original CSV separately. Downloading progress cannot establish that the file
  arrived or that the viewer wants to discard a draft.

A counterexample to warning on every departure is a reader who saves just one screening
and opens it to inspect the date. A verified session survives departure. With no remaining
drafts or skips there is nothing to decide. Conversely, filtering until no drafts are visible
does not make the queue safe to remove.

## Boundaries

Close hides the import. Kept choices survive in this History visit. Work in the matching
form enters the queue only through Keep draft. Clear removes the queue, while Skip replaces
one choice. Neither undoes a journal change. A pending save cannot be discarded through
the dialog. After a lost reply, keeping the visit preserves exact retry. A downloaded
reference permits inspection on a later visit. A browser closing the document can offer
only its own warning. Losing access must retire both the review and any departure decision.

## Return visit

I used the existing [film transfer stories](../../../apps/web/src/stories/library/private-data/film-transfer.stories.tsx)
in Web History at 1280 × 900 with a keyboard and 390 × 844 with touch. These use constructed
accounts, catalogue results and journal responses. They do not establish production access
or delivery to disk.

* Filter to row one. Clear still counts both drafts. Escape returns to Clear with the filter
  intact. Cancel a proposed skip, close the dialog and try changing the history page and year.
  Keep working returns to each opener. Both choices are still there on reopening.
* Save the other cut and choose Open session. Download progress from the decision. The file
  holds two draft choices and one session reference. Keep working returns to the receipt.
  Explicitly clear, choose a second file, then resume the original pair of files. Checking
  the third screening finds the same session. Discard and open reaches the completed viewing.
* With a lost journal reply, try leaving for Planned films. Stay and retry the same request.
  A supplemental visit withdrew the fixture grant during confirmation. The old decision
  disappeared and readmission opened an empty picker. A single verified viewing then opened
  directly. Another visit simulated a failed local download. The choice remained available
  and a second download returned the skip.

The first confirmation shared the underlying dialog’s backdrop, leaving two sets of controls
on the same white surface. A separate alert backdrop made the active decision distinct and
kept the queue underneath for cancellation. On a phone the actions stack with Keep working
first. I did not attempt an operating-system shutdown or close a real account session.
