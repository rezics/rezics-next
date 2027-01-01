---
title: "Library"
description: "Keep your history, wishes and copies across stores, devices and editions."
---

For cross-device projects, game destinations and local folders, start in
[REZICS Library](../applications/library.md). This guide covers personal shelves and copies.

A book can matter to you before you find a copy and long after you give it away.
Library keeps your own relationship with a work. The first release focuses on books,
including status, progress, labels and copies.

Open **Books** to find something to read. Open **My Library** to return to your own
shelves or manage your follows. [Feeds](feeds.md) can put updates from those works and
authors on Home.

When a filter or unavailable works leave a page empty, opening your shelf or choosing **Next**
can check up to three more pages. A page number or **Previous** takes you to the page you chose.

Bringing your shelf from [StoryGraph or Goodreads](../../capabilities/library/import-goodreads.md)?
In **Library → Import**, review edition matches and choose which private details to keep.
Select **Record dated readings in History** to count past finishes in your reports.

Try the [1,000-book sample](https://storybook.rezics.dev/?path=/story/library-imports-book-transfer--story-graph).
Check the exceptions before choosing which [reading dates to import](../../journeys/library.md#try-import-a-storygraph-or-goodreads-shelf).

If an assistant has suggested status changes, open **My Library → Organize → Open status proposal**.
Choose the private JSON file in the same account. You can [edit the proposal](../platform/agent-handoff.md#suggest-a-shelf-status)
across Library pages, then preview the checked entries before you confirm.

## Keep the edition a friend sent you

Check the language, format and translator on the edition page. A Web serial and a translated
paperback can have the same title or ISBN. Choose **Add to library** on the one you want.

If you sign in or create an account here, you return to that edition for review. Check the account
beside **My Library**, choose **Want to read** and confirm the visibility. Signing in leaves your
library unchanged. You can discard the choice or switch accounts before confirming.

Open **My Library** to find the edition again. Look for its description and reading status under
the cover. If two editions have the same details, compare the short ID with the one on the review.
You can open **Shelf record** for more detail.

If a save was interrupted, choose **Check my library again**. Wait for the current record before
deciding whether to confirm. If the edition is unavailable, search again and check the new page yourself.

A [saved link](saved.md) takes you back to a page. **Follow** adds a source for updates.
An **In progress** status also follows the edition unless you previously unfollowed it.
Use [Continue](progress.md) to resume actual reading. Adding an edition creates no reading position.

## Check what changed in the catalogue

In **My Library**, open the **Shelf record** for the exact item or edition. Expand **Catalogue changes**.
Recent edits appear automatically. Enter a revision number from that item’s History in **After revision**
to narrow the list. Entering 6 shows only revisions newer than 6, newest first. Choose **Check again**
for a new snapshot.

A [personal watch](../../../examples/agents/watch.md#read-a-digest) for this Subject can give you
both numbers. Enter `subjectHead.afterRevision` to start from the previous completed check, when available.
`subjectHead.through` gives the latest revision observed for the current check. Save that number after
your first check to use next time. The shelf reads the catalogue again, so it can show newer edits.
A Library status revision and the date you added an item cannot tell you which catalogue edits you’ve seen.

The shelf follows empty pages automatically, up to four pages at a time. **More revisions** looks further
back. **Retry** repeats the interrupted page.
Missing revisions mean the visible list may be incomplete. Checking the shelf leaves your watch unchanged.
Review and acknowledge pages in the watch itself. A check with `end: false` still has more pages,
and accepting a gap leaves that part of the history incomplete.

Open a revision in a new tab to see the [recorded change](../../capabilities/catalogue/changes.md#recorded-changes).
For a corrected credit, check the proposal, its decision and whether the contributor is currently selected.
Close the tab to return to the same record and revision. **Back to Shelf** returns you to the original item.

## Compare editions and choose what to read next

Open **My Library → Books by work**. Use [**Pick a book**](../../capabilities/library/reading-choice.md)
to compare suggestions or **View all editions** to compare versions. From a book, choose
**My editions and reading history**. Check the language and format before changing a plan.
Select **Progress** to find earlier readings or **Owned copies** to inspect your copies.

Finished the original and still want to read the translation? Leave it planned. To change
your choice, use **Plan to read** on the edition you want. **Clear this plan** asks you to
review one edition and keeps your copies, progress and notes.

Use **Add to Read next** to put one book or edition in your private queue. In **Read next**,
choose **Move**, then choose the top, end or the book to place it after. You can change pages
while moving it. **Remove** takes out that occurrence and its note. Other placements of the
same book and your reading plans stay in place.

## Record something you have

1. Find the work or its particular edition in the [Catalogue](../knowledge/catalogue.md).
2. In **Library → Copies**, choose the work, the kind of copy and its status.
3. Add a location, a platform or a private account nickname if useful. Leave passwords out.
4. Record a second copy separately. A paper copy lent to a friend can coexist with your ebook.

In the sample reading group, [compare borrowers and due dates](https://storybook.rezics.dev/?path=/story/pages-library-loans--reading-group).
Which copy is due back before the meeting?

To find one release again, open **Copies → Filters → Work or edition**. Search the
catalogue by title or paste a REZICS catalogue link or ID. Use **Search all matches**
to compare full IDs across pages. The ID stays visible after you choose a release.
Select **Apply copy filters**. If a shelf or platform page has no matches, the list keeps looking
through up to four pages. Choose **Next** to look further. Check the location and note on each
copy before replacing a missing map or manual.

To switch releases, use **Clear selection** under **Work or edition**, choose
another release and apply. If a title is unavailable, its ID keeps your place.
**All copies** removes just the title. **Reset copy filters** keeps the title
and clears the rest.

To remember which copies you bought, open **More → How I got this copy (private)** while adding
or editing a copy. Choose **I bought it** or **I got it another way**. Choose **Not recorded**
to leave the question open or clear an earlier answer.

For a book in hand, open **Copies → Check ISBN**. Scan or paste one number and press
Enter. Check the binding and publication date against the book. If your signed copy is
on loan and this is a second copy, choose **Add another copy** and save its location.
**Next book** skips without saving. Choose a recent number to check it again.

If a complete lookup finds no edition, **Add edition or release** opens a new tab
with the ISBN. Choose the book by title. An edition may already exist without that ISBN.
**Check existing publications** opens a separate catalogue search to compare them. Opening
the tab saves nothing.
[Adding an edition](../../capabilities/catalogue/releases.md#independently-identified-publications)
requires separate permission. Return to the scanner tab to continue.

For software, record the version and where you got it. A mod on another store can appear
in a [Launcher](../applications/launcher.md) list even when it is absent from this device.
You never have to prove a purchase to keep these records.

### Compare two copies of a record

Open the [exact release](../guides/music-and-screen.md#check-the-performance) and choose
**Your copies of this edition → Add a copy → Physical**. Give each copy a location.
Under **More**, grade the disc and packaging separately. Add a note such as “skips on side B”.
Only physical releases with condition fields enabled offer these choices.

Choose **Compare** on each row, then **Open comparison**. On each card choose
**Edit this copy** to check its saved grades. Cancel to return without changing anything.
**Not checked yet** means that you have yet to open that copy here.
If a copy changes, select it again. The grades are private and carry no price.

## What changes when you remove a copy?

Your notes, labels, [progress](progress.md) and other copies survive. Keep a wish on a private
label or add a title to a [Collection](collections.md) without recording any copy at all.
Your holdings stay private even when you share a reading status.

An outside store can confirm its own record of a purchase. That still leaves the store in
control of delivery. [Inventory](../economy/inventory.md) shows assets whose disposition
REZICS can control. Editing a Library record cannot put one up for sale or grant a download.
A sale or refund leaves your personal records alone.
