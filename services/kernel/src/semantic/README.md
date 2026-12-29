# Semantic

Semantic owns Subject identities, facts, candidate selection, relations and immutable definition
releases. Start with [the Subject experience](../../../../docs/capabilities/catalogue/subject-pages.md) and
[catalogue editing](../../../../docs/capabilities/catalogue/catalogue-editing.md) for the reader and editor outcomes.

A Subject’s original ID, canonical representative, current selected facts and indexed projection can
differ. Carry the exact original and Context, use the recorded release to interpret each statement and
check current authority when disclosing it. Keep a missing witness distinct from proven absence.

To explain a book’s genre, find the [exact assertion](../../../../docs/capabilities/catalogue/relationships.md#current-relationship-authority)
and its [candidate slot](docs/relations.md#candidate-slots). Trace the
[candidate verdict](candidate-decision.ts) and [slot adoption](candidate-adoption.ts) separately.
The [slot reader](slots.ts) resolves [what the selected Context shows](../../../../docs/capabilities/catalogue/context.md#realm-context).

For a new Book, [price the stored model](../../../../docs/areas/performance/operations.md#price-a-data-model)
and trace [the write and both indexing paths](../../../../docs/development/performance/product-serving.md#score-one-offer).
For a changed author, count [the affected works and local selections](../../../../docs/development/performance/launch-costs.md#a-credited-creator-changes)
even when the command edits one statement.

## Read or change a Subject

| Task                                          | Contract                                                                                                                                                                                                                  |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Mount the API or worker and check authority   | [Installation, exposure and access](docs/runtime.md)                                                                                                                                                                      |
| Read labels, artwork, documents and summaries | [Current Subject](docs/subject-reading.md), [Library reads](docs/library.md) and [book lifecycle](book-lifecycle.md)                                                                                                      |
| Correct a fact or ingest evidence             | [Candidate decisions](docs/editing.md), [classification and Wikidata](docs/import-values.md) and [source attribution](source-record-attribution-contract.md)                                                              |
| Resolve a property or traverse a graph        | [Relations](docs/relations.md), [current visits](docs/relation-visits.md), [Links publication](docs/links.md) and [aggregate disclosure](aggregate-disclosure.md)                                                         |
| Resolve a person or credited name             | [Account agents and pen names](docs/agents.md) and [canonical identity](docs/canonical-identity.md)                                                                                                                       |
| Publish a release or find a Type              | [Catalogue and Type directory](docs/catalogues.md), [CPU admission](definition-publication-contract.md), [heap](definition-publication-heap-contract.md) and [catalogue storage](definition-catalogue-native-contract.md) |

## Build a page or index

- Read [Context and private list rules](docs/contexts.md), then [current list facts and work context](docs/lists.md),
  [edition and copy comparison](docs/releases.md) or [chapter discovery](chapter-discovery.md).
- For Search, follow [projection and preparation](docs/search.md), [native Source](public-filter-source-contract.md),
  [baseline enrollment](public-filter-coverage-baseline.md) and [the Search consumer](../search/public-filter-consumer-contract.md).
  See [reviewed bindings](reviewed-catalogue-bindings-contract.md), [measured text](measured-text-contract.md),
  [platform tuples](platform-tuple-contract.md) and [relation facets](relation-facets-design.md) for matching rules.
- For the public directory, begin with [the technical feed](docs/subject-pages.md).
  [Publication and repair](subject-pages-design.md) and [writer dependencies](subject-pages-slices.md) cover convergence.

## Change identity or visibility

- For a merge, verification or reversal, check [caller behavior](docs/identity.md),
  [the publication protocol](identity-epoch-contract.md) and [status and recovery](docs/identity-status.md).
  A redirect alone cannot prove every consumer has settled.
- For withdrawal, distinguish [record deletion](deletion-contract.md), [retention](docs/lifecycle.md)
  and [account erasure](account-erasure-contract.md). Before release or ACK, check
  [consumer custody](identity-source-consumer-custody-contract.md) and [terminal closure](identity-terminal-closure.md).

## Cost

Start with the [accounting terms and operation table](docs/cost-model.md). Add every owner reached,
including failed attempts, retries and current authorization. An output limit alone cannot bound native work.

- [Identity, commands and accounts](docs/cost-identity.md) and [identity publication](identity-epoch-contract.md#cost)
- [Search projection, Subjects and page reads](docs/cost-reads.md) and [native Search source](search-source-cost.md)
- [Definitions and manifests](docs/cost-definitions.md), [related labels](docs/cost-labels.md) and [bulk writes](docs/cost-writes.md)
- [Relation visits](current-relations-cost.md), [list presentation](docs/lists.md) and [work and release cards](work-release-cards-cost.md)
- [Erasure and receiving](docs/cost-erasure.md)
