# How REZICS works

REZICS indexes knowledge across fields. A chapter can appear in two editions before either has
hosted text. A benchmark can have a hundred published results before REZICS runs a single task.

This handbook supports **development of REZICS**. Start with one action, its caller and the
result that must survive a change. Use the same revision for the rule, code and evidence.

## Start a change

| What do you need to decide? | Start here |
| --- | --- |
| What can this person do today? | [Product guide](products/index.md) for the visit and [release scope](scope.md) for availability |
| Which record or service owns the decision? | [Product model](product-model.md), [engineering reference by task](reference.md) and [module boundaries](architecture/README.md) |
| Can this caller finish when the data grows? | [Work beyond one request](architecture.md#bounded-operations), [growth scenarios](architecture.md#first-release-growth) and [capacity evidence](areas/performance.md#large-data-acceptance) |
| What would disprove the change? | [Area outcomes](areas/README.md) and [verification](development/verification.md) for the actual route and reader |
| How do I deliver or revise it? | [Development workflow](development/README.md) and [where each rule belongs](development/documentation.md) |

For example, a guest can open a shared book list. To change **search within that list**, follow
[the guest’s query](search/sources.md#search-within-one-collection) to the
[case just beyond the direct window](areas/search.capabilities.md#guest-collection-search).
Finding the list by its own name exercises a different operation.

## Index & Analytics

Start with records already held by REZICS. Each owner determines what the current reader can
see. [Analytics](entity-analysis.md) compares those records and keeps a path to the evidence.
A missing source can change a conclusion. A missing execution service need not.

**Books.** The [index](catalogue-editing.md) identifies the work, edition and chapter.
A [placement](../services/kernel/src/semantic/chapter-discovery.md) locates one use of that chapter.
[Publication](../services/kernel/src/content/hosted-chapters.md) can supply a Post revision.
[Library](library/README.md) keeps each reader’s position. Check what happens when an edition
uses the same chapter twice.

**Benchmarks.** The catalogue identifies a method and the releases under evaluation.
[Reports](benchmarks.md#reports) hold measurements and citations.
[Comparison](architecture/bindings.md#benchmarks) uses visible results.
[Execution](benchmarks.md#optional-execution) can add answers later. Check whether a reader
can still compare two labs after the provider is disabled.

## Work from the repository

Read [AGENTS.md](../AGENTS.md). Given a source path, find nearby documents and the engineering
owner. Follow the product contract even when a different module supplies the code.

```sh
bun run guide --path services/kernel/src/content/benchmark-reports/disclosure.ts
bun scripts/architecture.ts --map services/kernel/src/content/benchmark-reports apps/web/src/benchmarks
```

The [product vision](overview.md) explains the goals. [Cross-product examples](journeys.md)
trace ownership and access. Use [research](research/README.md) to examine a decision's evidence.
