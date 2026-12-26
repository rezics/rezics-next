# Returning from Book discovery

December 2, 2026. Can a reader open a book from a filtered list, revisit the list and leave Search in one action?
A lost type, sort or cursor, a different host section, or a Close button that leaves the panel open falsifies the
corresponding part of the journey. Compare an in-session visit with a direct load of the same address. The latter
has no opener to consult.

## What the reference journeys preserved

| Product | Action and observation |
| --- | --- |
| Bangumi | On the science-fiction Books list, sort by rank, go to page 2 and open *Do Androids Dream of Electric Sheep?*. Back and reload recovered the tag, rank order selector and page. The book was still in the list. Its own page linked to comments and discussions. [List](https://bangumi.tv/book/tag/%E7%A7%91%E5%B9%BB/?page=2&sort=rank) · [Book](https://bangumi.tv/subject/63338) |
| Standard Ebooks | Search for Dickens, follow Next and open *Hard Times*. After Back and reload the field still contained `dickens`, page 2 was selected and *Hard Times* was the first result. The result links directly to the edition. [List](https://standardebooks.org/ebooks?page=2&query=dickens) · [Book](https://standardebooks.org/ebooks/charles-dickens/hard-times) |
| Open Library | Its GET handler reads the query, filters, sort and page. The template seeds the controls and builds the paginator from the executed search. This explains how a fresh load can reconstruct the request. Human verification interrupted the live title visit. [Handler](https://github.com/internetarchive/openlibrary/blob/87922e3db1173bf01483ff9030205b0b611259c3/openlibrary/plugins/worksearch/code.py#L809-L912) · [Template](https://github.com/internetarchive/openlibrary/blob/87922e3db1173bf01483ff9030205b0b611259c3/openlibrary/templates/work_search.html#L49-L156) · [AGPLv3 licence](https://github.com/internetarchive/openlibrary/blob/87922e3db1173bf01483ff9030205b0b611259c3/LICENSE) |

Both live round trips reached the same addresses at 390 × 844 and 1280 × 900 in Chromium. Neither list overflowed
the document horizontally. The repeatable property is the scope of the request. Rankings and catalogue contents
can change between visits. These list pages supply evidence for revisit. For a modal panel, the expected Escape
action and the return focus target are described separately in the [dialog pattern](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/).

## What the detail work established

The Book page keeps identity and the two reader actions together. On desktop the cover and actions stay in the
upper two-column region until the tabs take over. At 390 px, cover, title/byline and rating precede the stacked
Library state and Collection controls. At `1165b3679a247` each control measured 366 × 44 px on the phone and
245.75 × 44 px on the 1440 px desktop. The phone Collection drawer returned focus on Escape. Below the tabs the
overview showed the first author, related works, ratings and community reviews. The Atlas fixture at
`dad75d0e4d0f4` showed ten opening reviews at both widths. [Subject layout](../catalogue/overview.md#reading-first-overview)
· [Mounted fixture matrix](../development/detail-page-story-acceptance.md#book)

Match the reference at first load, then activate the actual control. The first review page and the expanded review
answer different questions. Measure the controls themselves, follow a tab through its href, return, and compare
the selected view, the first record and the next window. Keep the fixture size, source revision and viewport
beside a visual observation. For a data claim, keep the selected identity and an independent native read.

## Where the ordinary route differed

On base `e2e2b87fdb3ea`, Books submits a GET with the released type and query in a separate tab. General Search
redirects that visit to the localized Home Search fragment. A Realm or Space can open the same panel over its
own shelf. The host query locates the shelf. The fragment identifies the executed Search. Opening a shared link
or reloading is therefore a first-class route into the panel. [Books entry](../../apps/web/src/books/catalogue/page.tsx)
· [Search redirect](../../apps/web/src/routes/search.tsx) · [Realm navigation](../../apps/web/src/community/realm-catalogue-navigation.md)

The mounted counterexample used a Space publications shelf with an encoded cursor and a directly opened
`#search-filters?q=Prince&type=schema%3ABook`. The header read both fields correctly. Pressing Close left the
same URL and panel in place. A warm control opened Search from the publications heading and Escape restored its
fragment. On the first client render the shell delayed displaying the overlay and recorded its Search address as
the destination for Close. Classifying the URL independently of display readiness repaired the cold case. The
same shell serves the phone Close action and keyboard Escape. It needs only the host address it already retains.
[ShellSearch](../../apps/web/src/search/header-search/shell-search.tsx) · [Mounted regression](../../apps/web/tests/realm-catalogue-navigation.test.tsx)

Blindly going Back would send a direct visitor to an unrelated page or leave them with no usable entry. Adding
numbered pages would require an ordinal for an opaque Search cursor. Keep the host's own query and any observed
section anchor, and let Search's existing window history identify previously visited results.
[Search window history](../../apps/web/src/search/search-window/history.ts) · [Pagination precedents](search-pagination-precedents-dot.md)

## Evidence by task

- **Book discovery.** The native run at `3ad8aa5154fc` opened the exact Book, Series and Edition, returned to
  typed Search and confirmed the Book's Library write by an independent native read. It used the earlier
  `/en/search` results page. The current Book story has 240 synthetic results across bounded windows. The window
  navigation story exercises Next and Back with fixture data. A current native second-window → Subject → same
  result round trip remains open. [Book browser journey](../../apps/web/tests/native/book-catalogue-journey.host.test.ts)
  · [Book results](../../apps/web/src/stories/discover/search/book-results.stories.tsx) · [Result windows](../../apps/web/src/stories/discover/search/search-result-windows.stories.tsx)
- **Reader and Library.** The November 30 native Reader run followed a selected published French body, returned
  through history, and resumed that occurrence from Library Continue. A reading checkpoint identifies the exact
  publication and occurrence. Replacing it with a Search query would lose the reader's place.
  [Reader contract](../../apps/web/src/books/reader/README.md) · [Library Continue](../library/continue.md)
- **Community.** The publications shelf has its own node, cursor and heading. The mounted regression checks the
  host address, parsed Book query, removal of the dialog and the surviving publications heading. It uses the
  production shell and Space page with supplied data. A Search miss or an unavailable read still needs the same
  exit. [Shelf address](../../apps/web/src/community/realm-reading-return.ts) · [Mounted regression](../../apps/web/tests/realm-catalogue-navigation.test.tsx)
