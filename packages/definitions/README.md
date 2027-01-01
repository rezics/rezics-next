# @rezics/definitions

A definition tells editors and software what a field can mean across the shared index.
The catalogue defines **which records can name a translator**. A contributor cites the
particular edition and names the person who translated it. That statement belongs in the
[Catalogue](../../docs/capabilities/catalogue/README.md). The definition belongs here.

## Bundled catalogue

Start with the [Definition guide](../../docs/capabilities/catalogue/create.md#look-up-a-field-or-compare-releases)
or look up the released Type in [the compiled catalogue](release/rezics.json). Choose the record
that the evidence actually describes. Then check its properties, accepted targets, qualifiers,
units and multiplicity. Compare an older statement against its pinned release.

Suppose a reader asks for a **translator language** field.

1. The title page credits a translator on one published edition. Start from `bf:Instance` in
   [book.yaml](catalogue/book.yaml). The edition points to its work with `schema:exampleOfWork`.
2. The existing `schema:translator` property accepts a Person or Organization. Its
   `schema:inLanguage` qualifier can describe the cited contribution. Put the language on that
   credit only when the source establishes it. The edition’s own language is a separate fact.
3. Attach the source and page to the statement’s reference group. Another edition can have
   a different translator. Read the inverse from the person’s page. One statement is enough.

This request needs no new field. For a missing capability, choose the smallest change that
preserves the same meaning for every existing user of the term.

| What is missing? | Where to change it |
| --- | --- |
| A value, credit, classification or citation about one Subject | [Statements and evidence](docs/evidence.md) and the [catalogue editor](../../docs/capabilities/catalogue/create.md) |
| An occurrence on a historical or fictional timeline | [Events, dates and disclosure](docs/events.md) |
| A place, role or relationship that already has a term | [Shared terms, direction and qualifiers](docs/relations.md). Check the target range and exact holder before adding a slot to another Type. |
| A distinct work, edition, part, release or file | [Works and versions](docs/works.md) and [software, assets and distribution](docs/software.md). Reuse the Type if only the instance is new. |
| An ordered set of members, such as tracks or chapters | [Choose a collection stream](docs/authoring.md#choose-a-collection-stream) on the existing Type. |
| An editor label, explanation, cover frame or result field | [Presentation](docs/presentation.md). Use a [facet](docs/authoring.md#choose-filter-fields) for filtering and a list hint for display. |
| A community default or a relation local to one Context | [Context defaults](docs/authoring.md#context-defaults-and-saved-filters) or a [term extension](docs/authoring.md#term-extensions) |
| A genuinely different reusable property or Type | [Author and validate a definition](docs/authoring.md). Give changed meaning a new identifier. |
| A provider field or imported statement | [Source inventories](sources/README.md) and [bulk writes](docs/imports.md) |
| A reader’s state, progress unit or Copy kind | [Library profiles](docs/authoring.md#library-profiles) and [personal records](../../docs/capabilities/library/README.md) |

## Change and verify a definition

Edit the owning LinkML schema and its locale group, such as [book.yaml](catalogue/book.yaml)
and [the English book labels](presentation/book/en.yaml). Check inheritance before touching a
shared base. Add a new schema to [the root imports](catalogue/rezics.yaml). Preserve published
releases and historical pins.
[Trace cooking time from a source to the release](docs/authoring.md#trace-a-field-from-evidence-to-release)
for a worked example, then [check the affected consumers](docs/authoring.md#verify-a-field-change).

Generate the bundle and both Web recordings from the repository root when the released data changes.

```sh
bun run --cwd packages/definitions release
bun apps/web/scripts/record.ts definitions-active definitions-release
```

Inspect the release, display projection and matching recorded digest. Generation changes local
files. [Publication](../../docs/capabilities/catalogue/create.md#publish-a-definition) separately admits a candidate
and activates it for an authorized scope. [Release distribution](docs/releases.md) covers offline
catalogues and the bounded current Type directory.

## Package boundaries

The [release schema](schema/release.json) fixes the portable format. The [compiler](docs/authoring.md#compiler-layers)
owns validation, canonical identity and construction limits. Kernel owns live Subject access,
target checks, publication and storage. A released field permits a form of statement. It supplies
neither the fact nor permission to disclose it.
