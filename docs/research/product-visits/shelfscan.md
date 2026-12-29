# Is this the copy I lent out?

[Current contract](../../capabilities/library/copies.md#check-a-book-by-isbn)

**Use Copies to check a book in hand before adding another one.** An ISBN can narrow
the choice to a printing. The pencil inscription on the endpaper might be the only clue
that distinguishes this copy from the one your friend borrowed. Preserve the chance to
compare the two before doing anything to either record.

## What can a scan settle?

**One publication.** I opened [Open Library’s ISBN lookup](https://openlibrary.org/isbn/9780140328721).
It directed me to [OL7353617M](https://openlibrary.org/books/OL7353617M/Fantastic_Mr._Fox).
The interactive visit reached human verification after the redirect. The public Web reading
showed the Puffin edition dated October 1, 1988, both 0140328726 and 9780140328721,
and the separate work OL45804W. The work year in the heading is 1970. Matching the title
and that year would discard the strongest clue about which book to put on the shelf.
Keep both spellings equivalent locally and verify the publication facts on the chosen
Edition. One successful redirect cannot establish that every ISBN has a unique match.

**One shelf at a time.** [Libib’s Add Items guide](https://support.libib.com/libib/website/add-items.html)
puts the cursor in a field after the user chooses a collection and media type. The
barcode path looks up and adds immediately. Older book covers may carry a UPC that
produces a misleading result. The [Copies tab](https://support.libib.com/libib/website/library/item-overview.html)
then supports multiple copies, individual condition notes and, on Pro, custom lending
barcodes. Keep the ordinary scanner input and the distinction between publication and
copy. Immediate addition would make a search for a duplicate create another duplicate.
A failed check should leave the owner free to correct the number or move on.

**One more copy.** The [LibraryThing app announcement and team replies](https://blog.librarything.com/2015/10/librarything-app/)
describe a review list during scanning and duplicate notices. A [later LibraryThing
support reply](https://www.librarything.com/topic/372237) recommends unique physical labels
for checking individual copies of the same ISBN in and out. A short review list makes a
missed scan recoverable. A second scan alone proves neither that a copy is new nor that an
old loan has ended. Keep the separate **Find by copy ID** entry for a labelled book.

**One circulation decision.** I read [Koha 24.11.00 inventory.pl](https://github.com/Koha-Community/Koha/blob/v24.11.00/tools/inventory.pl#L144-L243)
([GPL-3.0-or-later](https://github.com/Koha-Community/Koha/blob/v24.11.00/tools/inventory.pl#L4-L16)).
It decodes a list of item barcodes, matches them to items, handles withdrawn records,
updates last-seen information and can call the return operation for a checked-out item.
Those effects depend on identifying a specific piece of stock. Leave them out of an ISBN
lookup. The guides and source describe those products. I did not create an account, run
Koha or check out a book.

## Try two books and a lost reply

In the [Web examples](../../../apps/web/src/stories/library/copies/library-copies.stories.tsx),
open **Copies → Check ISBN**. The examples use invented catalogue and private data.
Scan 9784991000027 or paste `ISBN-10: 4-9910000-2-5`. Compare the date and binding
with the book. The signed hardback is out on loan. If the book in hand is an unsigned
second hardback, choose **Add another copy**, enter its own location and save.
Check the same number again. Each location and open loan belongs to its own Copy.
Use **Next book** and check 9784991000010. A complete empty physical inventory here
says nothing about an ebook or the hardback just saved.

In the shared-ISBN example both results say *The Atlas of Borrowed Days*. Compare
the 2018 hardback with the 2019 paperback. Switching to the paperback must retire
the hardback’s loan. Try 9784991000034 in that example. Incomplete coverage cannot
justify an empty inventory. In the interrupted example, retry a failed inventory
read before adding anything. After a lost save reply, retry the captured command
and check the ISBN again before deciding to add another copy.

**When to keep a different tool.** Suppose a school has 101 identical books with
school barcodes and needs a list of every missing item after stocktaking. The loan for
copy 101 can be found on the next page. Even reading every page and scanning the ISBN
100 times cannot distinguish one missed item from a repeated scan. Keep an item-based
inventory such as Koha for that job. For a personal shelf the smaller decision is
whether to record one more copy, leave the existing loan alone or inspect its
[agreement](loanbook.md).
