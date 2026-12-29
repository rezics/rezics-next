# Can I finish counting this shelf after the third page fails?

[Current contract](../../capabilities/library/copies.md#check-a-shelf)

A librarian has checked 100 copies. One is out on loan and one wasn't where
expected. The next page shows no books. A request for the page after that fails.
The most valuable result at this point is the first hundred decisions. Keep them
visible through retry, with a way to revisit the actual copies.

## Two ways to carry a decision forward

[LibraryThing’s inventory announcement](https://blog.librarything.com/2015/06/new-feature-take-inventory/)
describes an inventory column available in the regular catalogue, including when
sorting or editing other fields. A typed search with a single match assumes presence.
Multiple matches call for manual selection. Keeping the result attached to the item
makes a changed sort order manageable. For a shelf with two bindings of one printing,
even the only match on a screen can be the wrong copy. Use the Copy ID and require
a deliberate observation.

[Koha’s inventory guide, version 22.05](https://koha-community.org/manual/22.05/en/html/tools.html#inventory)
offers two ways to advance. One updates the last-seen date of the selected items,
the other simply moves on. A later run can exclude recently checked stock by date.
In the [24.11.00 barcode handler](https://github.com/Koha-Community/Koha/blob/v24.11.00/tools/inventory.pl#L180-L224)
([GPL-3.0-or-later](https://github.com/Koha-Community/Koha/blob/v24.11.00/tools/inventory.pl#L4-L17)),
processing can remove lost status, update last seen and check in a loan. Its
[comparison pass](https://github.com/Koha-Community/Koha/blob/v24.11.00/tools/inventory.pl#L272-L321)
also identifies exceptions such as stock still checked out. Keep a clear distinction
between seeing a book and advancing. Here the observation belongs to the person
walking the shelf and stays temporary. A conflicting loan remains open.

Those are observations from public documentation and pinned source. I did not
operate either catalogue, issue a loan or use scanner hardware.

## Why an empty page has a next button

The [public query](../../../services/kernel/src/library/personal-routes.ts#L157-L163)
defaults to 20 rows and accepts 1–100. [Web requests 100](../../../apps/web/src/library/read-query.ts)
in FULL view. The [Copy reader](../../../services/kernel/src/library/application/copies.ts#L414-L550)
walks the owner's exact location in creation order with Copy ID as the tie breaker.
It inspects up to 100 rows, then applies physical and owned predicates. At maximum
size it can probe one additional key after the last inspected record. That probe
determines whether to offer another page. It contributes no copy to the result.
Native revalidation can repeat the reads. The only public continuation is the
opaque cursor. Neither the number of matches nor the last visible Copy can replace it.

The [Web address](../../../apps/web/src/library/copies-query.ts) accepts up to
2,048 cursor characters within the API's 4,096-character ceiling. It omits the
cursor on the first request. A [rejected or stale position](../../../apps/web/src/library/copies-read.ts#L391-L431)
can cause one first-page recovery on the same filters. A transport failure is a
different event. The outstanding page stays available to retry and the previous
observations remain in memory. An empty result issues no loan query. A nonempty
page requests loan status for those specific IDs, up to 100 in one batch.

The [prior walk](inventorywalk.md) deliberately counted one page. In a fresh visit
to **Paged Shelf Walk** I marked the blue binding, reached an empty second page and
saw only one unchecked copy on the third. The page change cleared the observations
even before the read succeeded. A running total alone would still double-count
books when returning to a page or hide an amended record.

## A 203-record location

Open [Large Shelf Walk](../../../apps/web/src/stories/library/copies/library-copies.stories.tsx)
and choose **Check shelf → North bookcase**. These are invented local Web fixtures.

| Step | What the walk can establish |
| --- | --- |
| Mark the blue binding and 97 field notebooks seen. Mark the pencilled guide unseen. | 98 seen, one unseen and the signed copy lent. |
| Review, then advance through 100 digital rows. | Zero copies shown on page two. The count still covers 100. |
| The first request for page three fails. Retry it. | The same 100 observations remain. Three more physical copies arrive. |
| Mark the red spine seen, skip the loose map and mark the large print unseen. | 99 seen, two unseen, one skipped and one lent across 103 distinct copies. |
| Review and revisit page one. | The pencilled guide now has a stamp and a new revision. Only its earlier mark expires. |
| Check the stamped guide and loose map as seen. | 101 seen, one unseen and one lent. The unseen item needs investigation. |

**Expired Shelf Walk** instead supplies a stale cursor. Revisit the first page
and check the revised guide. Later pages must be reached again before their
observations count. No action records a loss or a return.

For a sparse shelf, type **Archive** in **Paged Shelf Walk**. Two physical copies
are separated by 1,999 digital records. The first count reaches its page limit
before the second physical copy. Continue with a new count. The first request
fails, so the earlier count remains available until retry succeeds.

## When the choice changes

A visit holds up to 20 pages, at most 2,000 observations, with full details for
the current page only. The next group starts a separate count by explicit choice.
This is useful for a single walk interrupted by a failed request. For an audit
shared across shifts with tomorrow's team required to resume from yesterday's
last-seen dates, choose a system with recorded inventory such as Koha. Reloading
this view discards the evidence. Even a successful walk samples different pages
at different times and cannot certify the entire collection at one instant.
