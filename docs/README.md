# How REZICS works

REZICS indexes knowledge across fields. A chapter can appear in two editions before either has
hosted text. A benchmark can have a hundred published results before REZICS runs a single task.

This handbook supports **development of REZICS**. Start with one action, its caller and the
result that must survive a change. Use the same revision for the rule, code and evidence.

## Start a change

- **[Product model](product-model.md)** Which record or service owns this decision?
- **[Product opportunities](opportunities.md)** Whose recurring task can an existing tool solve? [Browse by person and task](research/index/opportunities.md).
- **[Product entry plan](product-entries.md)** Which task should someone be able to start without visiting Home?
- **[Engineering reference](reference.md)** Which contract and entry point serve this task?
- **[Design for scale](architecture.md#bounded-operations)** Can the same reader finish after one request runs out of work?
- **[Acceptance](areas/README.md)** What would show that the change failed?
- **[Development workflow](development/README.md)** How do I deliver a change and record evidence?

Follow a visit in the [product guide](products/index.md). Confirm [release scope](scope.md)
and [module boundaries](architecture/README.md). Use the [growth scenarios](architecture.md#first-release-growth)
for design and [large-data acceptance](areas/performance.md#large-data-acceptance) for capacity claims.

For example, a guest can open a shared book list. To change **search within that list**, follow
[the guest’s query](search/sources.md#search-within-one-collection) to the
[case just beyond the direct window](areas/search.capabilities.md#guest-collection-search).
Finding the list by its own name exercises a different operation.

## Index & Analytics

Start with records already held by REZICS. Each owner determines what the current reader can
see. [Analytics](entity-analysis.md) compares those records and keeps a path to the evidence.
A missing source can change a conclusion. A missing execution service need not.

**Relationships.** A club can share a catalogue with another club while keeping its own
discussions and ratings. [Identify the context](relationships.md#what-changes-with-context)
before changing a book's genre, a score or a [discussion classification](realm-classification.md).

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

**Openings.** A participant can [save interest in a version](openings.md#what-persists)
before a venue offers dates. Two rooms can cover a shift together. Check what the host
can still book after six people withdraw.

## Work from the repository

Read [AGENTS.md](../AGENTS.md). Find the engineering owner for a source path. Follow the
[product contract](development/documentation.md#owner-documents) even when a different module
supplies the code. [Verify the actual caller](development/verification.md).

```sh
bun run guide --path services/kernel/src/content/benchmark-reports/disclosure.ts
bun scripts/architecture.ts --map services/kernel/src/content/benchmark-reports apps/web/src/benchmarks
```

The [product vision](overview.md) explains the goals. [Cross-product examples](journeys.md)
trace ownership and access. Use [research](research/README.md) to examine a decision's evidence.
