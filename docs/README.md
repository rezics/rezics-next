# How REZICS works

REZICS indexes knowledge across fields. A chapter can appear in two editions before either has
hosted text. A benchmark can have a hundred published results before REZICS runs a single task.

This handbook supports **development of REZICS**. Start with the behavior being changed.
Find the owner of the data, trace a real caller and check the outcome that must survive the change.

## Start a change

- **[Product model](product-model.md)** Separate indexed subjects, domain records, analytics, products and applications.
- **[Engineering reference](reference.md)** Find the contract and implementation for a specific operation.
- **[Module boundaries](architecture/README.md)** Map a source path to its owner, public entry points and dependencies.
- **[Development workflow](development/README.md)** Prepare a checkout, work on a change and deliver it.
- **[Acceptance](areas/README.md)** Identify the required outcome and the evidence that would establish it.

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

Read [AGENTS.md](../AGENTS.md) and the [owner document](development/documentation.md) for the change.
Use the same revision for the rule, implementation and [verification](development/verification.md).
For example, find the owner and nearby guidance for report disclosure. Then inspect the
modules on both sides of the request.

```sh
bun run guide --path services/kernel/src/content/benchmark-reports/disclosure.ts
bun scripts/architecture.ts --map services/kernel/src/content/benchmark-reports apps/web/src/benchmarks
```

The [product vision](overview.md) explains the goals. [Cross-product examples](journeys.md)
trace ownership and access. The [product guide](products/index.md) shows what someone can do
in the interface. Check [release scope](scope.md) before assuming public availability.
