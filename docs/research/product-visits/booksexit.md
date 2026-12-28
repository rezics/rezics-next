# Where should a chapter take me back?

[Current contract](../../../apps/web/src/books/catalogue/README.md#discovery-and-reading)

**Return to the view that opened the chapter. Offer Books as a fresh
destination when there is no such visit.** A reader can use a personal
checkpoint while browsing the public catalogue. The checkpoint tells us
where to resume reading. It says nothing about where to go afterwards.

## Two ways into the same reader

On the built-in Books page I changed the suggested topics and opened
Chapter 2 of *The Meridian Register* using Continue. Back restored focus to
Chapter 2 but replaced the chosen genre with the first suggestions. In
Traditional Chinese the heading said 書庫, the exit said 返回圖書 and a
shared opening offered 圖書目錄. That last link opened Discover, while
Catalogue has its own tab and address.

[Discover](../../../apps/web/src/feeds/book-discovery.tsx) already saved
the applied selection for links inside the shelves. Continue sits above them.
Opening a saved chapter in the same tab now uses that record too. It holds
one Books entry per router in memory, including the preview windows and
sample day. Returning rechecks the shelves for the same reader and history
entry. The results can change. A fresh visit starts without these temporary
choices, and the record never includes unsubmitted edits.
[Continue](../../../apps/web/src/library/continue/hosted-checkpoint-return.ts)
still checks the session and history chain and owns focus.

The [reader exit](../../../apps/web/src/books/reader/route.tsx) says
返回書庫 or 返回书库 for that return. A direct chapter without a more
specific destination offers 書庫 or 书库. The personal shelf, saved
chapters and account bookmarks each retain their own exit. The
[opening](../../../apps/web/src/books/reader/public-opening.tsx)
also offers Books if a shared publication has disappeared.

## What belongs in a link

I consulted two public references on 28 December 2026.

- Open Library's [search template](https://github.com/internetarchive/openlibrary/blob/dc49fddb78a3cb25138922790ddd6a5dd2b5741c/openlibrary/templates/work_search.html#L6-L16)
  resets the page on a facet change. The [search call](https://github.com/internetarchive/openlibrary/blob/dc49fddb78a3cb25138922790ddd6a5dd2b5741c/openlibrary/templates/work_search.html#L36-L49)
  takes the query, sort and page together. This is useful when a librarian
  needs to reproduce a public search. Share the search itself for that job.
  I read the source at dc49fddb ([AGPL v3](https://github.com/internetarchive/openlibrary/blob/dc49fddb78a3cb25138922790ddd6a5dd2b5741c/LICENSE)).
- [Kobo's eReader guide](https://help.kobo.com/hc/en-us/articles/360017640153-Kobo-eReader-basics-Reading-eBooks)
  describes a predictable Back to Home alongside separate controls for
  contents, the previous chapter and a previously viewed page. A fixed
  destination works well for a fresh start. It costs a second search when
  the reader was in the middle of a comparison. I consulted the guide
  without testing a device or account.

I checked these distinctions in the Web preview with synthetic books. In
the [Books Zone](../../../apps/web/src/zones/book-page.tsx), I chose Maps
and copied the filtered list. The public link carried the filter. Opening
the illustrated 2023 and paperback 2017 editions of *The Mapmaker’s Winter*
in turn kept Maps and returned focus to each printing. On the second page
of Editions the return kept the page cursor instead. Opening a copied chapter
of *The Last Ferry* as a new guest carried neither visit. After withdrawal
the same address offered Books alongside chapter recovery.

Consider the [edition comparison](editionreturn.md). I kept a Japanese
hardback on the first page, carried Japanese to page two, compared the web
serial and read it. **Change editions** should land on the serial in that
second window with both choices intact. Sending every reader to Books would
erase the comparison. Sending another person that same return would borrow
a visit they never made. [Copy link](../../../apps/web/src/books/reader/reading-actions.tsx)
identifies the served chapter or the current public opening. It leaves the
comparison, checkpoint and browsing choices behind.
