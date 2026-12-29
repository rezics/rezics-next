# Benchmarks

## Outcome

Find a method, compare independent measurements and trace a difference to the original evidence.
[Benchmarks](../capabilities/benchmarks.md) also supports task-based evaluation, Arena and Judgment.

## Done when

A paper reporting a single score can be recorded without a task response, provider or rerun.
A reader can distinguish an unmeasured case, an incompatible unit and conflicting reports.
Running a model remains optional. Blind assignments and private responses stay protected.

## Scope

The index covers repeatable methods in any field. The current evaluation tools target AI model
releases. [Public scope](../products/scope.md) governs availability.

## Ownership

Semantic owns catalogue definitions and entry points. Content owns [report intake](../../services/kernel/src/content/benchmark-reports/ingestion.ts),
[disclosure](../../services/kernel/src/content/benchmark-reports/disclosure.ts) and
[measurement comparison](../../packages/document/src/benchmark-reports.ts). Task versions, runs
and voting have a [separate contract](../../packages/document/src/benchmark-tasks.ts). Web presents
each source and the comparison. The worker can supply additional measurements.

## Dependencies

Current Subject visibility, authenticated contributions and rights to share evidence. Only provider
execution needs a configured provider and spending authority.

## Acceptance

Compare two reports without a provider, then withdraw one. Check visibility from both the method
and the release. Separately trace task publishing, replay, private inputs, delayed reader feedback,
deduplication and blind voting through Kernel and Web.

## External conditions

Source access, licences, provider agreements and genuine reader observations determine coverage.
