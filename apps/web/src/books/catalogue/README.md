# Book catalogue entry

`/{locale}/books` is the public Books zone. The shell header owns the query field. The public entry shows two shelves
of six current native catalogue results each, for Book and BookSeries. Covers and original-language titles link
to their exact Subjects. Browse and View all lead to canonical Search in the same tab. The three released catalogue
shortcuts retain the exact `schema:Book`, `schema:BookSeries` and `bf:Instance` identities.

The route reads three exact current Type directory summaries and the two bounded public Search pages in parallel. It projects
the disclosed title and cover from each result. Empty and unavailable shelves keep their own recoverable states.
An unavailable definition keeps its shortcut inactive. No per-book queries or private reads run on the entry.

## Discovery and personal reading

Canonical Search owns text, predicates, sorting, continuation and reading return. Its typed Book, BookSeries and
Edition results use the shared content card with the supplied cover, summary, facts and reading actions. The menu
and footer use the existing feed action port. Search results open the supplied Subject, preserving the current
search visit, and the literary reader continues to own its bibliography.

Continue and My Library link to the existing private applications. The personal shelves disclosure keeps the
three exact-type shelf links, which open separately and let Library select display defaults. A released literary
reader also links to its actual Subject type. Unsupported shelf types remain unavailable.

[Book catalogue page stories](../../stories/book-library-catalogue.stories.tsx) mount the actual application routes.
The public fixtures supply separate Book, Series and Edition identities with local covers. The private shelf
uses the recorded Library transport. The [composition tests](../../../tests/book-library-catalogue.test.tsx)
cover exact destinations, failure states, locale, continuation, reader retirement and private shelf readback.
