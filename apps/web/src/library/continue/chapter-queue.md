# Catch up across saved chapters

[Library activity](../activity/README.md#compare-an-updated-release) owns the saved list.
Use **Catch up** in Continue to check several works without moving a saved passage.
The same control returns to the ordinary list and its individual update checks.
A shelf preview performs no queue reads.

- Open the saved place to resume its exact publication. A revision appears separately.
  Open a chapter title to start there under fresh reader admission. Use **Before save**
  for skipped chapters or insertions and **After save** for what follows now.
- An arrow points to the first unmarked link in the displayed group. **Mark read**
  changes only that text. Press **Read** to undo it. Opening a link, following, saving
  a later passage and finishing a session leave the marks alone. The number covers
  accessible chapters on that side of the save on this page. A gap has no link or
  mark. When no unmarked link is visible, **Find unmarked** checks up to three
  further pages in that direction. Stop on a gap, sparse page, failed read,
  unmarked text or the end. An exhausted direction says nothing about chapters elsewhere.
- Switch between **Before save** and **After save** to compare two pages.
  **After save · Page 2** returns to the second page you visited on that side.
  The pager below the chapters moves only on the visible side. **More books**
  and **Previous books** preserve each book's last choice on this saved page.
  [Compare a prequel with chapter ten](../../../../../docs/research/product-visits/chapterreturn.md).

## Choose a reading order

Use **Choose chapters** in Catch up. **Add** puts the current text at the
end of your order. Its number replaces Add. Press that number to remove it.
Choose up to eight chapters, including chapters before a save or on another
page of books. A revised chapter has its own choice beside the current title.
The original saved passage remains a separate link.

Open **Reading order**. Use **Move up** to put a French revision between
seven and five. Open any title from its beginning. At the chapter ending,
**Next in your order** names your choice even at the end of a book.
The book’s own next chapter still follows the publication. **Back to order**
returns to the last chapter you opened. Only an explicit mark changes read
status. Use **Choose chapters** to edit the selection and press it again
to restore the ordinary mark controls.

The default order is temporary. Reloading or leaving the reading visit
clears the tab’s copy. The [choices](reading-order.ts) retain only the saved work and
revision, current release and structure, language, window and exact chapter
identity. Each [review](reading-order-panel.tsx) groups matching windows
and resolves two at a time. An ending checks just the next choice.
Opening rechecks that choice under the signed-in reader and Reader admits
the exact link independently. No chapter is substituted when access, the
cursor, save or publication changes. Remove an unavailable item and choose
again. Retry after a connection failure restores the choice without opening it.

Each explicit move replaces the direct reader entry in the existing
[return path](hosted-checkpoint-return.ts). A different route cannot
inherit the sequence. Neither the list nor any passage goes in the address.
[Why separate the order from progress?](../../../../../docs/research/product-visits/readingorder.md)

## Keep an order for another day

From **Reading order**, choose **Save on device** or **Save order**, give
the order a short name and choose **Save a new order**. Use a trusted browser.
This account can keep eight orders of up to eight chapters here. Clearing
the site’s data removes local copies, including any changes still offline.

On another visit, open **Catch up → Saved orders** and choose **Open**.
Review the order before opening any chapter. Two chapters from the same
book may both be unavailable after an edit while the translation between
them still opens. Choose again where needed. Reordering and removing steps
change only the tab. To keep the edits, open the save panel and confirm
**Replace** beside the intended name or save under a new name. **Rename**
keeps the chapters. **Remove** deletes the named copy, including on other
devices with sync enabled. It leaves the open order and read marks intact.

The [device copy](reading-order-device.ts) stores a name and ordered
coordinates under the reader’s account key. It keeps no text, chapter
labels, links, marks, requested page, checkpoint revision or private passage.
Save and replacement verify every choice. Reopening uses the current private
save’s catalogue and language and an [exact read](chapter-queue-read.ts)
of the selected occurrence in the same release and structure. Compare the
body’s source, revision and digest before offering a link. Moving the saved
passage within that book can leave the order usable. A mismatch stops at
that step. Check two choices at a time, without a cursor or intervening scan.
Check the local version and commit one replacement in a single transaction.
If another tab changed the orders, refresh before editing.
[Why keep chapter coordinates?](../../../../../docs/research/product-visits/savedorder.md)

## Use another device

**Reading orders** and **Chapter marks** have independent controls.
In Catch up, choose **Sync with account** for marks. For named orders,
open **Saved orders** and use its own control. Confirm **Enable sync**
on each trusted device. This includes existing copies for that account.
Unsaved reading orders never travel. The reader ending can also turn on
chapter marks. A feed or **Reading now** can pick up enabled changes.

Work from the browser copy during a sync interruption. A saved order can
be renamed or removed here. Reconnection resumes sync. Creating or replacing
an order and changing a mark in Reader still require current access checks.
**Stop on this device** keeps its local copy. **Clear account copy** removes
the entire selected area from the account and stops sync. It leaves local
copies in place.

A stable ID follows each order through a rename. A short reference separates
independently created orders with the same name. A rename can combine with
a chapter change on another device. Two different sequences, conflicting
names for one order, or a deletion against an edit require **Review changes**.
If only the name changed, compare the names. When both sequences use
chapters in the open order, their numbers refer to that list. Otherwise
compare short references. Keep the intended version. Neither answer
reorders the open tab. A remote edit leaves an unfinished rename visible.
Copy the name before cancelling to review the change. At eight orders,
make room for a new one before retrying. No order is evicted to fit another.

## Returning to a search

Use **Back to saved chapters** or browser Back. The reader returns to the work
and chapter link where possible. The queue reads the visible windows and local
marks again. A failed connection offers retry. A changed publication or expired
cursor drops both trails for that book. Retry starts from the save on the requested
side. Loss of access also retires both trails.

Keep search cursor positions for saves on this page alongside the existing
[reader return](hosted-checkpoint-return.ts) in memory for this entry, reader
and locale. Match the save revision, catalogue, publication, occurrence and
resolved language. Check the current release and structure before reusing a
cursor. No hidden chapter rows, titles or links travel with the return.
Closing Catch up, changing the saved page, refreshing the list or replacing
a save starts a fresh comparison. An explicitly chosen reading order can
span saved pages. Browser read marks have a separate lifetime.

## Mark a chapter in the reader

Open seven from **Catch up** while four is saved. At the chapter ending, choose
**Mark chapter read**. Use **Read · Undo** there to reverse it. **Back to saved
chapters** returns to the queue with four still saved and five and six still
open. Reaching 100%, staging an adjacent chapter and turning the page never
mark anything. [Why keep the position in four?](../../../../../docs/research/product-visits/readmark.md)

The [ending](chapter-read-mark.tsx) uses the active reader's saved position and
requires the signed-in reader's existing progress access, an available save
in this catalogue, the same resolved language and a current published chapter.
An earlier save can identify the book. An earlier publication open in the
reader cannot mark its successor. A staged neighbour acquires its own ending
only when it becomes the active chapter.

[Recheck](../../books/reader/checkpoint-mark.ts) the private save and revision
on a deliberate action. Resolve just this placement and confirm its parent,
language, exact body, structure, release and current head. No chapter scan or
navigation request is needed. A changed save or release stops the action.
Reload or return to Catch up to choose the current text. **Check mark again**
recovers the stored state before another decision. Leaving retires pending work.

## Which history survives?

[Browser marks](chapter-marks.ts) belong to the account in this browser profile.
They stay here unless the reader enables [sync](#use-another-device).
Reopening checks the local record. Store only a boolean
keyed by reader, Subject, catalogue, resolved language, occurrence, source kind
and ID, revision and digest. Republishing unchanged text at that occurrence keeps
the mark. A different body can disclose that another version was marked. It has
an independent choice. An unavailable local store leaves links usable and hides
counts and mark controls until recovery. No title, text, cursor or passage goes
into this store. [Why keep separate marks?](../../../../../docs/research/product-visits/chapterqueue.md)

## Bound the visit

The second successor was beyond **Updates**. The [queue](chapter-queue.tsx) checks
two works at once within the existing 20-save page. **More books** reaches the
third. The ordinary next page reaches save 21. Each [private check](chapter-queue-read.ts)
uses one checkpoint read, current metadata, one [directional navigation window](../../../../../services/kernel/src/content/hosted-reading.md#page-through-the-release)
and a final head check. Require the saved revision and exact resolved language.
Retain unavailable slots and a sparse continuation. Previous comes nearest first
and displays in reading order within a group. The sixth chapter uses the native
cursor with the same origin and limit. Keep at most eight predecessor cursors
plus the current cursor per direction for each of these twenty works.
Switching sides requests only the chosen window. An ordinary read or one
deliberate mark checks up to six exact keys and six occurrence prefixes in one
IndexedDB transaction per work. Storage grows by one key per distinct marked
text. Ordinary window reads do not scan other marks or follows.

[Synchronizing marks](chapter-mark-sync.ts) reads only this reader’s key
range, stopping at 4,097 records. Beyond 4,096 keys including account deletion
records, stop without treating a partial set as complete. Hash exact identities
in groups of 32. Undo deletes one text’s mark. An older body keeps its history.
The [order adapter](reading-order-device.ts) reads one bounded account set.
Each incoming change compares and replaces its own record in one transaction.
After a batch, refresh visible marks without paging, fetching the publication
again or moving a saved passage. Recheck the order on opening as usual.
