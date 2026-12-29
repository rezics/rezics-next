# Three copies of Birds of Hollow Bay

[Current contract](../../capabilities/library/copies.md#find-changes-since-the-last-shelf-check)

The pencilled guide now has a stamp. The copy with the spare key has a new
recorded location. The one with a loose map is still on the original shelf.
A reader counting North bookcase again needs a different answer for each.

The [shelf file](shelffile.md) already let the reader leave and come back.
In the original Web view, opening yesterday’s six observations and refreshing
loans brought back the blue atlas suggestion. The stamped guide looked like a
new arrival. The copy with the key had vanished from the list. A mismatch
protected the count but gave no direction for investigating either book.

## Which difference matters?

[Koha’s inventory manual](https://koha-community.org/manual/22.05/en/html/tools.html#inventory)
describes comparing scanned barcodes against a shelf list. I read the
[24.11.00 location comparison](https://github.com/Koha-Community/Koha/blob/v24.11.00/tools/inventory.pl#L252-L274)
and [exception handling](https://github.com/Koha-Community/Koha/blob/v24.11.00/tools/inventory.pl#L305-L330)
([GPL-3.0-or-later](https://github.com/Koha-Community/Koha/blob/v24.11.00/tools/inventory.pl#L4-L16)).
The placement lookup drops the last-seen and status filters and indexes by
barcode. The comparison distinguishes a checked-out item, a placement mismatch
and an expected barcode absent from the scans. The direction of the comparison
matters. A fresh barcode scan gives Koha physical evidence. Yesterday’s mark
cannot place a book on either shelf today.

[Evergreen 3.14 Item Status](https://docs.evergreen-ils.org/docs/3.14/cataloging/item_status.html)
lets staff scan a barcode or open an individual item from the holdings list.
The useful unit here is one copy. Searching a title could give all three
guides the same answer. These observations come from public help and source.
I did not operate a circulation desk or sign into either system.

## Recount North and investigate South

In [Morning Shelf and Afternoon Shelf](../../../apps/web/src/stories/library/copies/library-copies.stories.tsx)
I used invented Web inventory and the actual browser download.

1. Open **Copies → Check shelf → North bookcase**. Mark the pencilled guide
   unseen and the other four copies seen. Pause and select the signed atlas
   for a move. Continue past a page of digital holdings. Mark the loose map
   unseen, skip the red ribbon, pause and download the six observations.
2. Open the file in Afternoon Shelf and confirm North. The loan check fails.
   Refresh it. The signed atlas is out, the blue one has an earlier sighting,
   and the guide has changed. Only a fresh mark counts. Mark the blue atlas.
3. Pause and compare all locations. Three records match on the first page.
   The stamped guide is the one exception. Continue, retry the failed request
   and return to the shelf during retry. The new count still has one sighting.
4. Compare again. Continuing through the empty middle page brings the total
   to five matches. The key copy is now listed at South bookcase. The sixth
   observation remains unresolved. No detail from the file identifies a hidden
   record. Return, check the stamped guide and find the loose map on page three.
   The new download contains three confirmed sightings.

The [matching codes](../../../apps/web/src/library/shelf-walk/observation-file.ts)
let the browser compare a visible identity independently of its revision.
Only a full revision match at the original shelf with a successful loan check
showing no open loan can suggest a mark. Repeating current inventory reads
costs more on a sparse shelf. It keeps file data out of lookup requests and
allows cancellation between groups without losing the recount.

**When the decision changes.** If a school needs to certify that an item was
physically misplaced, use current barcode scans against an expected list in
a system such as Koha. A recorded location change can be a catalogue correction.
Even a perfect match across all locations cannot certify who handled the book.
