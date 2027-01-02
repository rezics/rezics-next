# Search

Search indexes public projections, plans bounded queries and checks the source owners again before
returning results. An index row nominates a candidate. The current owner decides whether it can be
shown. Start with the [product contract](../../../../docs/capabilities/search/README.md) for what readers can ask
and [Web Search](../../../../apps/web/src/search/README.md) for navigation and recovery.

For catalogue changes, price [First, Next and exhaustion](../../../../docs/capabilities/search/filtered-list-cost.md#budgets).
For Book, Series and Edition text, follow [the winner after 1,000 matches](docs/cost-filters.md#scored-book-literals).
Keep the [creation and discovery workload](../../../../docs/development/performance/product-serving.md#when-to-reopen-capacity-work)
fixed when attributing contention to a reader, writer or publisher.

For [search within one Collection](../../../../docs/capabilities/search/sources.md#search-within-one-collection),
trace [the guest case](../../../../docs/areas/search.capabilities.md#guest-collection-search)
and [the cost of a complete visit](../../../../docs/capabilities/search/filtered-list-cost.md#complete-collection-visits).

## Follow a request

1. Check [the HTTP route](http/routes.ts) and [request rules](docs/requests.md).
   Basic Book, Book Series and Edition requests have a public shape. Other requests need the relevant
   Search gates. For invalid text see [parser diagnostics](text-query-repair.md).
2. Plan [scopes and composed pages](docs/scopes.md) before evaluating matches. A saved filter,
   a private list and a public catalogue draw on different [membership sources](scope-members-source-contract.md).
3. Follow the [service](service.ts) into [execution](service-execution.ts). Verify
   [current disclosure and query privacy](docs/disclosure.md), including excluded and ordered candidates.
   A missing witness cannot justify a negative condition.
4. Return a full page, or establish exhaustion, or [resume bounded preparation](docs/recovery.md).
   [Game genre lists](docs/requests.md#game-genre-lists) check a complete candidate window and can have
   a continuation even when the linked Game check removes every hit.
   A cursor binds one request and observation. Keep unsafe totals off the response.

## Choose the representation

| Request                                    | Start here                                                                                                                             |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| Search across kinds                        | [Mixed discovery](docs/mixed-discovery.md), [query ordering](discovery-query.md) and [union](discovery-union.md)                       |
| Refine or autocomplete                     | [Facet pages and questions](docs/facets.md), [retained values](cost-retained-facets.md) and [scoped suggestions](scoped-suggestion.md) |
| Order by rating                            | [Global phases](docs/rating-order.md) or [native Realm traversal](realm-rating-native.md)                                              |
| Browse events on a timeline               | [Calendar and story timelines](docs/events.md) |
| Find a work, edition or name               | [Work context and credits](docs/works-and-credits.md), [releases](release-search.md) and [Characters and People](character-person.md)  |
| Browse a selected source                   | [Find Collections](collection-discovery.md), [Concepts](concept-browse.md), [Realms](realm-discovery.md) and [Reviews](review-discovery.md) |
| Find Subjects by public About text         | [Selected About posts](docs/documents.md#search-within-selected-about-posts)                                                           |
| List current Subject documents             | [Knowledge selections and text coverage](docs/documents.md)                                                                            |
| Search a profile, share or revisit a query | [Contributions, sharing, history and trends](docs/profile-and-history.md)                                                              |

## Operate the index

- Check [server and worker composition](docs/runtime.md), [consumer custody](public-filter-consumer-contract.md)
  and [Semantic’s Source](../semantic/public-filter-source-contract.md) before diagnosing stale results.
- Inspect the [index](discovery-index.md), [document format](discovery-document-format.md) and
  [review receiving](review-discovery-receiving.md). Follow [enrollment](docs/preparation.md),
  [scheduled publication](docs/generation-publication.md) and [repair settlement](docs/repair-settlement.md).
- For public Book pages, inspect [reader grants](docs/book-readers.md), [first-page publication](docs/book-publication.md)
  and [continuations through replacement](docs/book-continuation.md).
- Check [withdrawal and erasure](docs/erasure.md), [identity participation](identity-epoch-participant.md)
  and [identity receiving](identity-receiving-native.md) before deleting retained copies or acknowledging closure.

## Cost

Measure the operation and every dispatched child, including unsuccessful attempts. Use the
[shared budgets](../../../../docs/capabilities/search/filtered-list-cost.md#budgets) with the applicable work below.

- [Search, facets, rating phases, continuation and disclosure](docs/cost-queries.md)
- [Scope and prepared filters](docs/cost-filters.md)
- [Book input, analysis and transport](docs/cost-analysis.md)
- [Engine setup, Source, relay, document build and erasure](docs/cost-writing.md)
- [Freshness, discovery, rebuild, reconciliation and retirement](docs/cost-generations.md)

Use the [native outcomes](../../test/search/README.md) to distinguish what a helper proves from
what the installed worker, current source and real engine deliver together.
