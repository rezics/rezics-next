# How REZICS works

This is the internal handbook for people and agents building REZICS. The
[website](https://handbook.rezics.dev/) reads this directory at the revision shown on each page.
Use the [Developer Hub](https://rezics.dev/) to find a guide, a reader journey or a live example.

- **[Products](products/README.md)** What can someone do, where do they return and which steps are still missing?
- **[Reader journeys](journeys/README.md)** Try a decision with sample data and follow it to the guide and acceptance case.
- **[Capabilities](capabilities/README.md)** Which decisions and operations can other products reuse?
- **[Design](design/README.md)** Where does an interaction belong and how do we review it?
- **[Architecture](architecture/README.md)** Which modules may collaborate and what must work at scale?
- **[Engineering](engineering/README.md)** Where are the implementation, source guides and programmatic entry points?
- **[Acceptance](areas/README.md)** Which case would disprove the outcome?
- **[Development](development/README.md)** How do we work together, integrate changes and maintain evidence?
- **[Research](research/README.md)** Which comparison or observation informed a decision?
- **[Operations](operations/README.md)** How do we qualify, publish, restore or roll back a release?

## Start a change

Read the [vision](overview.md), [product model](products/model.md) and [first public scope](products/scope.md).
Look for the [entry and return visit](products/entries.md) and [other people with the same need](products/opportunities.md).
Trace [one complete operation](architecture/scale.md#bounded-operations), including the first result beyond
a direct read. Use [growth scenarios](architecture/scale.md#first-release-growth) for design and
[large-data acceptance](areas/performance.md#large-data-acceptance) for capacity claims.

For example, a guest can open a shared book list. To change **search within that list**, follow
[the guest’s query](capabilities/search/sources.md#search-within-one-collection) to the
[case just beyond the direct window](areas/search.capabilities.md#guest-collection-search).
Finding the list by its own name exercises a different operation.

## Index & Analytics

Start with records already held by REZICS. Each owner determines what the current reader can
see. [Analytics](capabilities/catalogue/entity-analysis.md) compares those records and keeps a path to the evidence.
A missing source can change a conclusion. A missing execution service need not.

**Relationships.** A club can share a catalogue with another club while keeping its own
discussions and ratings. [Identify the context](capabilities/catalogue/relationship-model.md#what-changes-with-context)
before changing a book's genre, a score or a [discussion classification](capabilities/community/realm-classification.md).

**Books.** The [index](capabilities/catalogue/catalogue-editing.md) identifies the work, edition and chapter.
A [placement](../services/kernel/src/semantic/chapter-discovery.md) locates one use of that chapter.
[Publication](../services/kernel/src/content/hosted-chapters.md) can supply a Post revision.
[Library](capabilities/library/README.md) keeps each reader’s position. Check what happens when an edition
uses the same chapter twice.

**Benchmarks.** The catalogue identifies a method and the releases under evaluation.
[Reports](capabilities/benchmarks.md#reports) hold measurements and citations.
[Comparison](architecture/bindings.md#benchmarks) uses visible results.
[Execution](capabilities/benchmarks.md#optional-execution) can add answers later. Check whether a reader
can still compare two labs after the provider is disabled.

**Openings.** A participant can [save interest in a version](capabilities/openings.md#what-persists)
before a venue offers dates. Two rooms can cover a shift together. Check what the host
can still book after six people withdraw.

## Work from the repository

Read [AGENTS.md](../AGENTS.md). Find the engineering owner for a source path. Follow the
[product contract](development/documentation.md#owner-documents) even when a different module
supplies the code. [Verify the actual caller](development/verification.md).

```sh
bun run guide products benchmarks
bun run guide journeys "Find a long book"
bun run guide --path services/kernel/src/content/benchmark-reports/disclosure.ts
bun scripts/architecture.ts --map services/kernel/src/content/benchmark-reports apps/web/src/benchmarks
```

The [product vision](overview.md) explains the goals. [Cross-product examples](products/journeys.md)
trace ownership and access. Use [research](research/README.md) to examine a decision's evidence.
