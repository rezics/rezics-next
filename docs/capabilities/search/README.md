# Search and discovery

A reader trying to find a specific printing needs the Edition, a work in its series and a
path back to the same results. Start with [finding a book](../../products/knowledge/search.md)
or [the Books catalogue](../catalogue/book-discovery.md). Use [page analysis](../catalogue/entity-analysis.md#compare-a-page-of-results)
to compare the disclosed entries on the current page.

## Which rule applies?

| Question                                                          | Owner                                                                                                                              |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Which results belong together?                                    | [Result types, text, order and continuation](conditions.md)                                                                        |
| How can a timeline use a calendar, a specific work or an editorial Context? | [Event timelines](../../../services/kernel/src/search/docs/events.md) |
| How does a guest search inside a Collection? | [Reader and order](sources.md#search-within-one-collection), [completion cost](filtered-list-cost.md#complete-collection-visits) and [acceptance case](../../areas/search.capabilities.md#guest-collection-search) |
| Can a private label, a Zone, a Realm or a map change the matches? | [Conditions and authorized sources](sources.md)                                                                                    |
| Which values can the reader select? What does a count mean?       | [Facet values and kind counts](facets.md)                                                                                          |
| Has the reader seen the correct next page?                        | [Filtered lists](filtered-lists.md) and [work budgets](filtered-list-cost.md#budgets)                                           |
| What happens while the index changes or a person withdraws data?  | [Publication, privacy and deletion](publication.md)                                                                                |
| Where is the request handled?                                     | [Web controls and navigation](../../../apps/web/src/search/README.md) and [Kernel Search](../../../services/kernel/src/search/README.md) |
| How do I establish that it works?                                 | [Reader journeys](../../areas/search.capabilities.md) and [installation evidence](../../areas/search/runtime.md)                         |

## Availability

The [public scope](../../products/scope.md#public-systems) requires Book, Book series and Edition discovery.
The [route](../../../services/kernel/src/search/http/routes.ts) checks the submitted shape and
requested features. A wider mixed search, selected source, advanced refinement or rating order
still needs its own admission. An indexed kind or available picker does not open it.

A valid empty page means the admitted observation is exhausted. Keep the request when a source
is preparing or unavailable. Restart from the first page after a change of meaning or a lost
observation. Never drop a filter, broaden a private query or treat a recent indexing timestamp
as permission to disclose a row.
