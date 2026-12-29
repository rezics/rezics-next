# Can I bring my Goodreads book club shelf into Library?

[Current contract](../../capabilities/library/import-goodreads.md#custom-shelves)

A reader has a hundred books on a club shelf. Some are finished, some are still
waiting and one translation is already in Library. They want to keep using their
private label **Tuesday circle**. The useful operation is to bring over the members
they recognize, including existing editions, while preserving their other labels.

## How a shelf becomes a label

In a [Goodreads moderator’s answer about shelving](https://help.goodreads.com/s/question/0D58V00008zYYkhSAG/can-you-add-books-to-a-custom-shelf-without-adding-them-to-the-standard-shelves-read-currently-reading-want-to-read),
a reader organizing physical libraries sees their books turn up under Want to Read.
The moderator explains how to set a custom shelf as exclusive and how another shelf
can coexist with it. I read this as a warning about interpreting a single column.
A club can include books on several different reading schedules.

The [StoryGraph import template](https://thestorygraph.freshdesk.com/support/solutions/articles/79000146300-bulk-import-template)
describes comma-separated Bookshelves as a source for tags, recommends hyphens
for multiple words and gives a custom exclusive shelf example using both columns.
This is documented guidance. I submitted no file. Its approach helps when the
destination starts empty. It risks two similar labels when a reader already calls
the same group by a different name.

In [Openreads at f3b45bc](https://github.com/mateusz-bak/openreads/blob/f3b45bca4c5215a3113588333fbbfa536627d14e/lib/core/helpers/backup/csv_goodreads_import.dart#L311-L347)
I inspected the tag reader under [GPL v2](https://github.com/mateusz-bak/openreads/blob/f3b45bca4c5215a3113588333fbbfa536627d14e/LICENSE).
It splits the parsed cell at commas, trims each token and removes standard reading
shelves and a configured unfinished shelf. The [status reader](https://github.com/mateusz-bak/openreads/blob/f3b45bca4c5215a3113588333fbbfa536627d14e/lib/core/helpers/backup/csv_goodreads_import.dart#L284-L310)
uses its own mapping. This accommodates a name with a space. Preserve that distinction
here. A reader who wants to combine `book club`, `book-club` and `Book Club`
can map each one to the same label after checking its members.

## A reason to decline

Suppose **Reference** is a custom exclusive shelf and the CSV repeats it in
Bookshelves. A reader might intend both a status and a searchable tag. For that
file StoryGraph’s convention could be a closer fit. Here the repeated status is
excluded. The reader can use Library’s ordinary label controls if they want that
second meaning. A file with only statuses provides no club membership.

Two printings can share a title. The reader may have chosen the second printing
yesterday and edited the CSV today. The saved match helps locate a row, but its
file contains no shelf membership. Ask for the CSV again and a current Keep or
Apply. A name, an old ordinal or previous label choice cannot establish the new
printing or the reader’s current decision.

## Walking the Web import

I used the mounted Library route with synthetic Goodreads rows, the existing private
label picker and the local Kernel fixture. No outside account was connected. Before
the change, keeping **A Garden for the Rain** showed Reading and let me edit the
choice. The importer had no path from a custom shelf to the label assignment controls.

The nine-row CSV includes **book club** twice on one book, alongside **Loaned**.
I kept that book, skipped another member and kept row nine on the next page.
On row one I chose the second of two identically titled printings and applied Read.
From Results I picked **book club** and found **Favorites** using the ordinary label
search. Three books could be checked. I left the Garden unchecked and picked the two
editions of *The Atlas of Quiet Harbours*. Different author names, row numbers and
edition references let me verify that choice on a phone.

The fixture lost the first response after assignment. Retry found the label on the
first edition. The other was still marked as unsent. I went back, reviewed both again
and confirmed the one remaining addition. A fresh check found both relationships.
Escape returned focus to the original receipt. The reading statuses were still Read
and Reading. This division of work matters more than the number of buttons. An
interrupted label transfer gives the reader no reason to repeat a Library import.

I saved progress, removed **book club** from the Garden’s CSV row and reopened
the review with that file. The saved suggestion contained no shelf names. Only
after I kept the current status again could I select **Loaned**, the sole remaining
shelf for that row. With label permissions withheld I could still see the shelves
in the CSV and keep the existing status. No label action appeared.

Checking a batch can resend the CSV for eight different source pages. A separate
check before each addition bounds the effect of drift while earlier assignments
are in flight. At the maximum file size this is expensive. Use the shortcut for a
deliberately chosen set, and keep the source for future visits. A full unattended
migration would need durable membership evidence and a reviewed resumption contract.
