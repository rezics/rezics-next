# Which copies are actually on these shelves?

[Current contract](../../capabilities/library/copies.md#check-a-shelf)

Two copies of *The Atlas of Borrowed Days* share a printing and a shelf. One has
a signed title page. The other has a gold star on the spine. You find the star.
Is the signed copy missing? A search for the ISBN cannot answer that. A useful
shelf check starts with the records for that shelf, including books you never picked up.

## Four different consequences of finding a book

**Mark it present.** [LibraryThing’s Take Inventory](https://blog.librarything.com/2015/06/new-feature-take-inventory/)
accepts scans and typed searches. One match can be marked present automatically.
Multiple results ask the reader to choose. With no match, the reader can go to Add Books.
A [TinyCat library interview](https://blog.librarything.com/2024/06/tinycats-june-library-of-the-month-the-indian-pueblo-cultural-center/)
mentions customizing the details shown during inventory and entering barcode data.
The interview describes how one library works. It leaves open whether TinyCat
has a separate inventory interface. Keep the identifying details in the checkoff. Even one matching
catalogue entry on a page is insufficient to mark a physical copy present.

**Update a record.** [Koha’s 22.05 inventory manual](https://koha-community.org/manual/22.05/en/html/tools.html#inventory)
distinguishes marking checked items seen and continuing from simply continuing to
another page. Marking updates a last-seen date. The barcode file path can also check in
items unless the operator opts out. For a household that finds a lent book, the useful
next step is to check the loan. Recording a return would require its own decision.

**Identify a particular copy.** [Libib’s Copies tab](https://support.libib.com/libib/website/library/item-overview.html)
supports up to 500 copies per item, notes for individual copies and custom lending barcodes
on Pro. Its [barcode guide](https://support.libib.com/libib/website/barcodes.html)
applies the date range to copy updates. Editing the item description does not make a copy
new. Keep the individual ID beside the binding note. A count beside a title hides which
of two identical editions is on loan.

**Move or return stock.** In the open personal catalogue Vaultisse I read the
[location dialog](https://github.com/AlbertAmat/vaultisse/blob/1bb7568e08e613449bcf7ae13b0e7c51842da4aa/client/src/views/locations/LocationAddBooksDialog.vue#L1-L10)
and the [return controller](https://github.com/AlbertAmat/vaultisse/blob/1bb7568e08e613449bcf7ae13b0e7c51842da4aa/client/src/controller/loans/LoansController.ts#L161-L171)
at the same [MIT-licensed revision](https://github.com/AlbertAmat/vaultisse/blob/1bb7568e08e613449bcf7ae13b0e7c51842da4aa/LICENSE).
The location dialog batches stock codes for assignment. The controller returns a loan
by stock code and refreshes the list. Those are useful shortcuts when the operator has
decided to change the records. A shelf walk is still gathering evidence. Keep even a
surprising location a read until the owner decides what to do.

These observations come from public guides, an interview and source inspection.
I did not operate those services, run Vaultisse or use a hardware reader.

## Walk two bookcases

In the [Copies examples](../../../apps/web/src/stories/library/copies/library-copies.stories.tsx)
open **Shelf Walk → Check shelf → North bookcase**. The original Copies page showed
a per-copy loan and offered ISBN and ID lookup. Walking past a book left no way to
distinguish it from one you had already checked.

- Mark the blue binding **Seen here** and skip the pencilled guide. The signed copy is
  lent. If you mark that one here too, review the loan before counting it as home.
  Toggle the accidental mark off. Pause, resume, then mark the guide **Not seen**.
  Compare a deliberate skip with a book you looked for and could not find. Neither means the owner lost a book.
- In **Interrupted Shelf Walk**, mark the blue copy during the loan outage. Refresh
  loans, then retry the interrupted review. The guide has left the page. Use **Check
  location** to discover its new shelf. End the check and start **South bookcase**.
  Find the pencil sketch again beside a different copy in a green jacket. Return
  to **Copies** to see the refreshed location against the original inventory filters.
- In **Paged Shelf Walk**, check the north shelf. The first three physical copies
  share a location window with 97 digital holdings. The next 100 matches for the
  location are all digital. Continue through that empty page to find a fourth physical
  copy. No screen can turn a partial count into a shelf total.

## When to choose another tool

For the household deciding where to look tonight, a temporary page of observations
lets someone walk away and resume in the open view without recording a new fact about
every book. The cost is losing those marks on reload or when advancing. For a school
auditing 101 items and needing a record of who checked what last week, I would choose
a circulation system with retained inventory evidence and staff controls, starting
with Koha. A unique labelled copy, a durable last-seen policy and permission to check
in stock would change the case for automatic processing. An ISBN alone changes none
of those conditions.
