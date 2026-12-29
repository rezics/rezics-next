# Which of fifteen identical titles opens the assigned translation?

[Current contract](../../../apps/web/src/features/catalogue/literary-reader/README.md#finding-and-comparing-editions)

**Choose REZICS when the reader can narrow the printings and needs to open the
right publication here.** Keep a specialist catalogue for finding every
printing by a translator. A translated hardcover can have a valid ISBN and no
confirmed chapter. A second translation can open immediately and still be the
wrong assignment.

## What separated the public listings

I visited these public edition lists for *The Little Prince* as a guest on
27 December 2026. Each site counts its own records. I did not sign in, borrow
a book or verify the accuracy of the bibliographic data.

| Edition list | What I could distinguish | Lesson for the Work page |
| --- | --- | --- |
| [Goodreads](https://www.goodreads.com/work/editions/2180358-le-petit-prince) | Ten of 5,516 entries appeared with language and format controls, a date sort and numbered pages. The first hardcover showed Harcourt, 15 May 2000 and 96 pages. | A date can narrow the list. Show how much of it the reader actually checked. |
| [Douban](https://book.douban.com/works/1142073) | The 652 editions offered popularity and publication ordering. Repeated Chinese titles showed translator, press and month. Ma Zhencheng’s August 2003 listing differed from Zhou Kexi’s March 2007 listing. | Give the credit to the particular printing. Two matching titles and languages answer very little. |
| [Hardcover](https://hardcover.app/books/the-little-prince/editions) | The list offered 596 print, 15 audio and 46 ebook records. Searching for [Harcourt](https://hardcover.app/books/the-little-prince/editions?sort_by=users_count&sort_direction=desc&search=Harcourt) still returned multiple languages and English translators. | Keep the publisher as one clue. Check the role, ISBN and publication before committing. |

Hardcover’s publisher results included two Richard Howard listings dated
15 May 2000. One showed 96 pages and ISBN 9780152023980. The other showed
100 pages and 9780156012072. Even the exact date, language and translator
leave two candidates. A separate English paperback credited Katherine Woods.
Popularity alone would decide a question the reader has yet to answer.

## What Open Library can decide before drawing a row

The [Search API](https://openlibrary.org/dev/docs/api/search) distinguishes a
language preference from a language constraint. At revision
[dc49fddb](https://github.com/internetarchive/openlibrary/tree/dc49fddb78a3cb25138922790ddd6a5dd2b5741c)
([AGPL version 3](https://github.com/internetarchive/openlibrary/blob/dc49fddb78a3cb25138922790ddd6a5dd2b5741c/LICENSE)),
the [Edition view](https://github.com/internetarchive/openlibrary/blob/dc49fddb78a3cb25138922790ddd6a5dd2b5741c/openlibrary/templates/type/edition/view.html#L29-L78)
can request a specific key while limiting the initial set to ten. The
[table](https://github.com/internetarchive/openlibrary/blob/dc49fddb78a3cb25138922790ddd6a5dd2b5741c/openlibrary/templates/type/work/editions_datatable.html#L6-L34)
separates featured editions from the full count and highlights the chosen key.
Its [row](https://github.com/internetarchive/openlibrary/blob/dc49fddb78a3cb25138922790ddd6a5dd2b5741c/openlibrary/templates/books/edition-sort.html#L51-L96)
gives the selected edition sorting priority even above open and borrowable
copies. These are source observations. The [earlier live visit](booktrail.md)
could not get past human verification on the Work and Edition pages.

Keep that distinction between selection and access. REZICS has an ordered
membership stream and no equivalent per-row loan state. Sorting by access
would require checking unselected publications, potentially including private
checkpoints. Preserve the order and check only the reader’s next choice.

## The same question in REZICS

- **Find the Work.** [Books](../../../apps/web/src/books/catalogue/README.md#discovery-and-reading)
  sends a title and type to Search. An ISBN follows its own exact lookup.
  [Catalogue lists](../../capabilities/catalogue/book-discovery.md#choosing-a-printing-in-a-zone) can
  distinguish repeated titles with descriptions or short identifiers. Choose
  the actual Work before searching its Editions.
- **Choose a scope.** The [linked search](../../../apps/web/src/features/catalogue/literary-reader/linked-edition-search.tsx)
  starts with the Work ID and Edition type where Global Search admits them.
  The [Edition definition](../../../packages/definitions/catalogue/book.yaml#L178)
  declares publisher and translator facets. A reader who knows the exact
  person can use an admitted [Search filter](../../../apps/web/src/search/criteria.md).
  A displayed credit alone cannot identify that person or promise reading access.
  Local language, format, year and publisher selections apply to one page.
  Applying them again requests one ordinary continuation. A zero on that page
  says nothing about the rest of the catalogue.
- **Inspect the candidates.** The [release cards](../../../services/kernel/src/semantic/work-release-cards-cost.md)
  cover up to 20 memberships. Narrowing them requires no extra reads.
  Translator and ISBN require an Edition overview that confirms the exact
  statement. The [reading action](../../../apps/web/src/books/reader/contents.md)
  checks the selected publication separately. Returning uses the Work cursor
  and statement. The current tab can restore the filter without putting it in
  a shared link.

## Try a second translation

In the [fictional Atlas](../../../apps/web/src/stories/book/works/edition-find.stories.tsx),
choose an edition and select Japanese. Two of twelve rows remain. Apply the
same filter to the next page. All three match.

| Check in order | What the reader can establish |
| --- | --- |
| First printing, 2014 | Mara Chen, ISBN 9784991000003. No chapter is confirmed. Retry is available. |
| Check next edition | Sofia Lin, ISBN 9784991000126. Read opens the Web serial at 出発. Change editions focuses that statement on page two. |
| Type `Bunko` | One of three remains. ISBN 9784991000010 has no visible translator. The paperback opens at 帰港. Return keeps the one match. |

Try English instead on the first page. The next page has zero matches.
Clear the filters to see all three again. I followed both chapter links and
the empty page recovery in the mounted Web interface at 1280 pixels with a
keyboard and 390 pixels with touch emulation. The records and chapters were
invented. I inspected the Work’s Search link and its exact facet, leaving
live Search admission and holdings unverified.

**What reverses the choice?** If a class must use Mara Chen’s translation,
the readable Sofia Lin release fails the assignment. At 5,516 candidates
and twelve rows per page, the last possible match could require 460 page
visits. A specialist index wins that lookup when the reader only knows a
credited name. Reconsider a combined “readable translation” filter when the
service can constrain the authorized population before pagination, preserve
missing evidence and recheck the chosen release.
