# Returning from Book discovery

[Current contract](../../../apps/web/src/search/README.md#route-query-recovery-and-navigation)

Can a reader open a book from a filtered list, revisit the list and leave Search in one action?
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
