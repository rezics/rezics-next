# What can I trust from this morning’s shelf check?

[Current contract](../../capabilities/library/copies.md#resume-from-a-shelf-file)

A librarian found two copies of the same atlas before lunch. The signed one
was due to move to a different bookcase. A reader has since borrowed it.
Tomorrow the librarian needs a reminder about the blue binding. Restoring an
old selection for the signed copy would put the wrong book on the trolley.

## What travels with a list of barcodes?

[Follett’s Library Manager inventory FAQ](https://destinyhelp230prod.follettsoftware.com/Content/r_faq_conduct_inventory_lm.htm)
describes selecting a scope, scanning or uploading copy barcodes, looking
through unaccounted items and finishing an inventory. A last-seen date can
come from several transactions, including a check-in. The
[inventory guide](https://destinyhelp165en.follettsoftware.com/content/c_inventory_LM.htm)
also warns about choosing the right inventory when several are open.
For one reader returning to a shelf, make the exact location visible before
starting. A date on a record cannot establish what the reader saw there.

[Koha’s 22.05 manual](https://koha-community.org/manual/22.05/en/html/tools.html#inventory)
explains how to scan into a file and compare that file against a shelf list.
The option to leave scanned items checked out matters here. In the
[24.11.00 handler](https://github.com/Koha-Community/Koha/blob/v24.11.00/tools/inventory.pl#L164-L228)
([GPL-3.0-or-later](https://github.com/Koha-Community/Koha/blob/v24.11.00/tools/inventory.pl#L4-L17)),
the barcode pass checks input, looks up items, flags withdrawn records,
clears lost status and updates last seen for accepted items. A return can follow.
A separate [location comparison](https://github.com/Koha-Community/Koha/blob/v24.11.00/tools/inventory.pl#L252-L271)
can detect items out of place. These are observations from public help and source.
I did not run either system or upload a list.

For personal Copies, take the comparison step alone. The current location
query supplies the rows. The local file supplies a possible earlier observation
for a row already visible to this reader. A missing row cannot establish loss,
a return or even that the reader still has permission to see the item.

## Two visits to North bookcase

The [previous walk](shelfcontinuity.md) survives a failed request while the
page stays open. I paused the original Web checklist on the blue binding and
could select it for a move, but leaving cleared the only record of seeing it.
The following [Web examples](../../../apps/web/src/stories/library/copies/library-copies.stories.tsx)
use invented holdings and a separate visit for each half of the day.

1. In **Morning Shelf**, open **Copies → Check shelf → North bookcase**.
   Mark four copies seen and the pencilled guide unseen. Pause and select
   the signed atlas for a move. Continue past a page containing only digital
   records. Mark the loose map unseen and skip the red ribbon. Pause and
   download six observations. Neither the skip nor the move goes into the file.
2. In **Afternoon Shelf**, open the file. Check the location before starting
   again. A failed loan read withholds suggestions. Refresh loans. The signed
   atlas is out. The guide has a new stamp and revision. One copy has moved
   and another has an unavailable Subject. Only the blue binding on page one
   gets a reminder. Its new mark is still up to the librarian.
3. Continue through the empty second page. End the check while page three
   loads. Reopen the file from the beginning. Mark the blue binding and
   continue to the loose map. If you find it now, choose **Seen here** even
   though the file suggested **Not seen**. The new count belongs to this visit.

Reading one current page and its loan summaries at a time costs a repeat walk
through sparse locations. It avoids a private lookup per file entry. The
20-page count limit still applies. A file from a later count may require
advancing through several counts again. Keep the file private and delete
it when done.

**When the recommendation changes.** A school needs three shifts to hand
over one official inventory, reconcile missing assets and post a last-seen
date once. Use an inventory system such as Destiny or Koha. A private file
can be edited or copied, its owner must review the books again, and two files
cannot certify that everyone counted the same stock.
