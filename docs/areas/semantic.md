# Semantic catalogue and Zones

## Outcome

A reader opens a novel, follows a credit to the right person and checks which edition a
citation describes. A contributor can correct the credit without changing another edition,
merging two namesakes or making a pending proposal look like the current answer.

Start with [catalogue contributions](../capabilities/catalogue/README.md). Use the
[acceptance cases](semantic.capabilities.md) to check the result, including what a different
reader can still see. [Public scope](../products/scope.md#public-systems) determines availability.

## Done when

- A reader can distinguish the work, its parts, editions, releases, adaptations and participants.
  Each relationship has the right endpoints and qualifiers. Forward and inverse reading accounts
  for projection delay and reaches every eligible result. Check the [unit of selection](semantic.capabilities.md#change-one-classification)
  when changing a relationship shared by several fields or readers.
- A contributor can find an existing identity or create the right one using a released Type.
  A reviewer can compare two sourced answers, accept a candidate in one Context and independently
  select the public value. A reader can trace the choice, correction and dispute.
- A reader can tell which displayed values cite a particular reference and where each use occurs.
  A withdrawn citation or hidden target cannot influence a fresh comparison. A missing citation
  cannot establish that the underlying assertion is false.
- A Zone owner can publish a configured site, change its navigation and withdraw or restore a
  route under current permissions. A visitor can follow its documents and return to the same site.
- Each change produces bounded work and an observable result. Replaying a request, resuming a
  projection or restoring an item cannot grant access or publish a second decision.

## Scope

The first public journeys use ordinary contributions, common editors and existing released
profiles. They include static, routed [Zones](../capabilities/zones/README.md) without catalogue or Collection reads.
A Zone may present an authored analysis at its own address. Readers can check the cited population
and distinguish that publication from a [live comparison](../capabilities/catalogue/entity-analysis.md).

Keep gated cases separate. Custom publication, advanced identity changes, reviewed vocabulary
seeds, expanded measurements and Zones with source unions, direct catalogue targets or retained
preparation need their own grants. Reading a current redirect remains part of normal navigation.
An editor for a released Type does not open advanced Search, personal queries or bulk ingestion.

## Ownership

| Question | Where to check |
| --- | --- |
| What does this field, unit, target or credit mean? | [Definitions](../../packages/definitions/README.md) owns released vocabulary. [Conversion](../../packages/conversion/README.md) keeps values intact. |
| Why is this value visible here? | [Semantic](../../services/kernel/src/semantic/README.md) owns identities, terms, Concepts, candidates, decisions, references, Work grouping, relation pages and source disclosure. [Imports](imports.md) owns acquisition and proposal delivery. |
| Can the visitor use this route or source? | Semantic owns Zone configuration and [membership](../capabilities/zones/zone-membership.md). [Accounts](accounts.md) owns grants and account state. [Content](content.md) owns document and media disclosure. Each resource owner handles its part of [deletion](../capabilities/accounts/deletion.md). |
| Who produces this list or count? | [Filters](../../packages/filter/README.md) define shared expressions. [Search](search.md) owns indexing, name matching, composition, complete tag traversal and counts. [Library](library.md) owns profiles, personal facts and [Collection sources](../capabilities/library/collection-source.md). |
| How do I inspect the evidence and get back? | [Web](web.md) owns rendering, Context choice and return navigation on [Subject pages](../capabilities/catalogue/subject-pages.md), Sources and [provider review](../../apps/web/src/features/import-review/README.md). |

## Acceptance

Follow [one selected fact](semantic.capabilities.md#follow-a-correction) through a separate
anonymous read, then revisit it after access changes. Pair each [public journey](semantic.capabilities.md#public-journeys)
with the actual native decisions and served pages. Record what happened on the revision observed.
Keep pending coverage, closed cases and external rights or source availability separate from
a verified result. The [receiving criteria](semantic.capabilities.md#evidence-and-receiving)
cover installation, growth and release evidence.
