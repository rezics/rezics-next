# REZICS Document

An independent, Apache-2.0 content contract with reference validation and
ProseMirror schemas. It requires no REZICS account, service, database, RDF graph
or browser. The package contains TypeScript ESM source, usable in Bun and
TypeScript bundlers; its JSON Schemas are language-independent.

Use `@rezics/document/snapshot` to validate, normalize and serialize existing documents.
The root entry adds ID creation and import helpers for text, Markdown and the DOM.

## Profiles

The shared structure is ProseMirror JSON: nodes have `type`, optional `attrs`
and `content`; text nodes have `text` and optional `marks`. Node names follow
Tiptap's maintained extensions so editing does not require a second document
format. These are REZICS's versioned profiles of that model, not an upstream
ProseMirror interchange standard.

| Contract      | Responsibility                                                                                                     | Machine-readable artifact                                 |
| ------------- | ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------- |
| Document Core | Snapshot envelope and common node/mark shape                                                                       | [Core schema](schema/rezics-document-core-v1.schema.json) |
| Text          | Paragraphs, headings, quotations, lists, tasks, code, links, language, ruby, mentions, footnotes and text emphasis | [Text schema](schema/rezics-text-v1.schema.json)          |
| Blocks        | Text plus tables, images, video references, audio, files and opaque components                                     | [Blocks schema](schema/rezics-blocks-v1.schema.json)      |

```ts
import { fromPlainText, parseDocument, serializeDocument } from '@rezics/document';

const snapshot = fromPlainText('漢字\nSecond paragraph');
parseDocument(snapshot);
const stored = serializeDocument(snapshot);
```

```json
{
  "version": "rezics-document-v1",
  "profile": "text",
  "doc": {
    "type": "doc",
    "content": [
      {
        "type": "paragraph",
        "attrs": { "id": "p1", "lang": "zh-Hant-TW" },
        "content": [
          {
            "type": "ruby",
            "attrs": { "rt": "ㄏㄢˋ", "position": "inter-character" },
            "content": [{ "type": "text", "text": "漢" }]
          }
        ]
      }
    ]
  }
}
```

## Text counts

`countDocumentText(text)` counts non-whitespace Unicode code points and runs of letters or
numbers in one pass. A single straight or curly apostrophe can join two runs. Supply the
visible text for the surface, such as `documentText(snapshot)` for a saved document. When
`needsSegmentation` is true, use a language-aware segmenter for a word estimate or leave
the estimate unknown. The character count remains usable.

## Interoperability

`version` and `profile` are required. Text is a subset of Blocks. Core alone
establishes the JSON shape, not profile conformance. The profile schemas reject
undeclared node types, marks and attributes so editor deserialization cannot
silently discard them. Runtime validation additionally checks ProseMirror
content expressions, table spans, unique IDs and footnote reference resolution. Lists require a leading
paragraph in each item; table cells contain blocks. A row may have no physical cells only when valid
rowspans from earlier rows cover its full width. Tables have a positive rectangular grid and at least one
physical cell; uncovered positions and overlapping spans remain invalid. This additive row acceptance
supports full-table merged cells under the existing document version. An empty editable document
contains one empty paragraph. Empty paragraph content can be omitted.

A document can declare its language in `doc.attrs.lang` using the language syntax shared with blocks.
The editor preserves it across edits. Canonical storage omits the root attributes when the editor has
no language, so an untagged document keeps its original bytes. Block languages remain independent.

Decision: Blocks tables have a static per-table expanded-map bound of 65,536
cells, checked before ProseMirror node construction or `TableMap.get`. For a
table with `R` rows, `R × W` bounds the dense map, where `W` is the largest
sum of column spans introduced in a row and still active from earlier rows.
An array of row-end totals tracks active spans in one pass over the supplied
cells. Safe-integer addition and multiplication must prove the bound.
The same bound limits span placement work. Rows covered entirely by earlier
rowspans still count toward the map height. The limit is a static
contract choice, not a hardware maximum or a deployed-capacity measurement;
validation of the supplied JSON remains proportional to its explicit input.

Every block, footnote definition, table row, table cell and opaque inline component has a nonempty
`attrs.id`, unique within its snapshot. IDs remain on moved or edited units;
copies receive new IDs. Splits retain the original ID on one resulting unit;
merges retain one participating ID. `withDocumentIds` preserves existing unique
IDs and assigns absent/duplicate IDs without changing the source object. IDs
identify units within a document; precise external references also pin the
document revision. Ordinary text spans do not receive permanent IDs.

`realmRuleSections` from [`@rezics/document/realm-rules`](src/realm-rules.ts) lists named, top-level
level-two headings in a valid Text snapshot of at most 65,536 canonical UTF-8 bytes. Each section
ends at the next top-level heading of level one or two, even if it has no visible title. Nested
headings stay in the description. Previews exclude
spoilers and separate footnote definitions. Repeated titles retain distinct block IDs. Use the
original heading ID with the exact Post revision. A selectable ID contains at least one non-whitespace
character, at most 256 Unicode scalars and no NUL.

Decision: shared schema tag import rules restore `data-block-id`, `lang` and
`dir` alongside their existing node attributes. Native DOM serialization and
import retain these facts on paragraphs, all heading levels, quotations,
ordinary lists and their items, code blocks, horizontal rules, tables, rows,
cells and footnote definitions, including nested content. Heading levels,
ordered-list starts, table spans/widths and footnote labels retain their
existing rules. Rule refusal, options and style-rule meaning stay intact.
Missing common attributes read as null; DOM import allocates no IDs and adds
no import rules for unsupported nodes. Existing snapshot validation and
`withDocumentIds` keep their responsibilities. This remains one
O(nodes + attributes) import with no I/O or per-node lookup added.

`normalizeDocument` applies declared defaults, ProseMirror mark ordering and
adjacent-text merging. `parseDocument` preserves supplied JSON after validation.
`serializeDocument` returns the RFC 8785 canonical form of the normalized
snapshot. Arrays retain their order. Whitespace and Unicode normalization in
authored text are preserved.

`recentCanonicalDocument` matches the full text of one of the eight retained serializations.
It returns the frozen snapshot or `undefined`. On a miss, `parseCanonicalStoredDocument` also
validates and normalizes stored JSON and requires exact canonical text. Invalid or noncanonical
input returns `null`. Neither result authorizes a read or establishes a revision digest.

Blocks images retain `src`, `alt`, `title`, `width`, `height` and `conceal` as
content attributes. Media object references are added by the upload contract.

### Video references

In Blocks, a `video` node has a stable block `id`, a required `reference` and optional
`caption`, `conceal`, `lang` and `dir`. This example cites seven seconds of one cut.

```json
{
  "type": "video",
  "attrs": {
    "id": "first-horn",
    "reference": {
      "subjectId": "01958420-7d07-7223-80a8-650a77277811",
      "timelineId": "01958420-7d07-7223-80a8-650a77277812",
      "startMs": 42000,
      "endMs": 49000
    },
    "caption": "The first horn"
  }
}
```

Use `isVideoReference` from `@rezics/document/snapshot` before inserting a reference.
A lone `subjectId` follows the work's current selection. A `sourceId` fixes a specific public
watch statement or hosted publication, including when its cut is unknown. Supply a `timelineId`
to keep one cut and optionally a `packageRevisionId` for an exact encode. All supplied
conditions apply together. IDs use lowercase UUIDs.
Times are nonnegative safe integer milliseconds on that cut. The exclusive end requires a
start. The runtime also checks that the end exceeds the start. `videoInterval` preserves
millisecond precision in the readable label.

Only these fields can occur in the reference. The host resolves visibility, delivery and
duration on each visit. The caption is author text and shares the occurrence's spoiler
setting. Generic `media` accepts only `audio` and `file`.

### Normalized snapshots

Normalized snapshots, including those from `fromPlainText` and `fromMarkdown`,
are deeply frozen; copy one (for example with `structuredClone`) to change it.
Freezing lets the package recognize a block it already checked by identity, so
an editor that keeps unchanged blocks between edits pays only for the blocks it
changed. The published JSON Schemas define validity; the runtime checks each
node type's shell without resolving schema references, and the tests compare
both on mutated documents.

Language tags use [BCP 47](https://www.rfc-editor.org/rfc/rfc5646); spelling is
preserved and structural tag syntax is checked, without a registry lookup.
`dir` uses HTML's `ltr`, `rtl` and `auto`. Ruby is a base-text sequence plus one
`rt` string, with positions from [CSS Ruby](https://www.w3.org/TR/css-ruby-1/).
It does not represent every complex HTML ruby pairing. `textEmphasis` uses the
shape, fill and position vocabulary from
[CSS Text Decoration](https://www.w3.org/TR/css-text-decor-3/).

`superscript` and `subscript` are attribute-free marks in both profiles. A single
marked run cannot carry both; either can coexist with emphasis and language.
The rich editor exposes them in More formatting and the command palette.
Reference DOM import and the rich reader use semantic `<sup>`/`<sub>`; the
reserved `<sup data-footnote-reference>` spelling still belongs to footnotes.
Plain-text projection preserves the original characters. CommonMark and
source-mode notation for scripts or LaTeX is not adopted here.

Full LaTeX is a separate candidate: retain the exact TeX source in versioned inline and
display nodes, with an explicit edit command and inert text fallback. A reader may derive
accessible MathML from a pinned renderer, but must construct allowed elements rather than
inject author or renderer strings as HTML. Keep macro state local to each formula, disable
trusted commands and external loads, and verify source, expansion, nesting and output
budgets. [KaTeX's options](https://katex.org/docs/options) expose MathML output and controls
for trust, layout size and expansion; those controls do not replace the document's budgets.
Errors and unsupported formulae retain their original text. Do not reinterpret dollar signs
in ordinary prose or code as formulas.

`documentParagraphs` returns ordered `{id, text}` leaf units, including image
alt text, media captions, component fallbacks and footnote definitions.
`documentText` writes footnote references as `[^label]`. Ruby annotation text is
excluded from the base-text projection; hard breaks become newlines.
`documentText` joins units with newlines. Both functions accept an optional
`mentionText(accountId)` callback; without one each mention contributes a lone
`@`. The projection is for search and plain-text display, not a lossless export
or a ProseMirror position map.
Mention nodes store only account IDs; resolving a current handle belongs to the site.

## Components and exchange

The [footnote integration contract](FOOTNOTES.md) names the implementation revisions, public representation,
editor/import preservation, shared controls, messages, visit retirement and consumer story states.

Decision: Text and Blocks snapshots store inline `footnoteReference` nodes keyed by case-sensitive labels and
top-level `footnoteDefinition` blocks with ordinary profile content; definitions keep normal unique block IDs,
imports accept `[^label]` and `[^label]:` with indented continuations, and the `DocumentBody` export from
`@rezics/editor/reader` renders local references to each focusable summary and one accessible disclosure per definition.
Labels are unique and every reference resolves; the
shared reader owns disclosure state per document visit. Labels match `[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}`; note
definitions cannot contain nested footnote references.

`extensionBlock` and `extensionInline` are opaque atoms with `definition`,
`version`, arbitrary JSON `payload` and plain `fallback` attributes. Blocks
also have the common language/direction attributes. A consumer may display the
fallback while preserving every payload field. Definitions can identify
versioned [Vega-Lite](https://vega.github.io/vega-lite/docs/),
[GeoJSON](https://www.rfc-editor.org/rfc/rfc7946),
[JSCalendar](https://www.rfc-editor.org/rfc/rfc8984), or other existing payloads;
that definition owns payload validation. The document contract does not load
component code. REZICS service resource references and authorization remain
application responsibilities.

The installed [Subject and board definitions](src/subject-boards.ts) admit `rezics.subject` version `1` in
an inline component and `rezics.board` version `1` in a block. Both use closed data with bounded labels, numeric
crop parameters and opaque UUIDs. Only the local upload field participates in Post attachment selection. Each of
up to 200 board items has a unique occurrence key. A Subject can repeat. Cell -1 is the pool. The remaining
cells use zero-based row-major order, with a single destination in rankings. Tiers have up to 20 rows. Matrices
and grids have up to 20 rows and 10 columns. Other definition versions remain opaque.

A `rezics.map` version `1` block places up to 200 uniquely keyed markers on one optional Post upload.
A point, open path or implicitly closed area belongs to one of up to 20 named layers. Each vertex uses
integer x and y from 0 to 10000, right and down from the upper left of the uncropped image. Paths and areas
take at most 64 distinct vertices each and the map admits at most 1024 vertices in total. Markers name
a Subject UUID, an authored label or both. Stripping the upload leaves a valid text index.
[Post map behavior](../../apps/web/src/threads/subject-boards/maps.md)

A [`rezics.atlas`](src/atlas-reference.ts) version `1` block carries an Atlas ID, an optional release
number, optional view fields and an optional public annotation. The publisher can pin an exact release
or follow the current one. The sheet key scopes the marker and layer keys. Atlas references declare no
Post uploads. An occurrence cannot recursively load a referenced Atlas as a drawing.
[`@rezics/document/atlas`](src/atlas.ts) also exports the publication and private playthrough schemas
for their respective servers and clients. [Ownership and limits](../../docs/capabilities/places/atlas.md)

[`@rezics/document/markdown-outline`](src/markdown-outline.ts) indexes Markdown without building a
snapshot. `indexSections(source)` returns root-level chapter boundaries with parent headings,
one-based lines and original string offsets. Nested heading levels remain inside their parents.
`indexHeadings(source)` also tracks headings inside containers and their reader positions.
Callers choose file size limits and whether to convert a selected passage.

`fromMarkdown` imports CommonMark through `prosemirror-markdown`, with the
existing Reddit-style `>!spoiler!<` spelling mapped to a `spoiler` mark and
`[^label]` references paired with `[^label]:` definitions. Definitions are
removed from ordinary Markdown flow, appended as editable top-level blocks, and
retain formatted block content. It preserves
inline HTML as literal text and promotes inline images to Blocks image nodes,
splitting surrounding paragraphs as necessary. A Text import with images fails
instead of dropping media. Markdown and plain-text projections cannot preserve
all document features. `parseStoredDocument` is only for application-owned
serialized draft storage; authored JSON text must not be inferred as a document
at an API boundary.

For editable bullet checklists, opt in with `fromMarkdownWithTasks(source, profile)`.
It returns `{ body, total, checked, orderedMarkers }`. The first two counts cover
converted tasks at all depths. The last counts recognized markers left as text
in numbered items. A numbered list admits only ordinary list items and needs a
positive start. The parser can reject an unrepresentable document. Keep the
original source for recovery.

Only a list item's first paragraph can qualify. The parser checks the original
inline spelling and the leading unmarked text before consuming the brackets and
one separator. Contiguous bullet runs become sibling task and ordinary lists.
Nested blocks stay with their parent. `fromMarkdown` keeps its usual CommonMark
behavior. Callers own file limits, link policy, review and save decisions.

Renderers treat documents as untrusted data: use text/attribute APIs, admit safe
link and media URL schemes, and never execute extension payloads. Content
validation does not grant authority to a resource reference.

The `mention`, `footnoteReference` and `footnoteDefinition` nodes and the
two script marks are additive,
so existing snapshots keep their meaning and validity under `rezics-document-v1`.
Profile changes that alter meaning or reject an existing valid snapshot require
a new document version. Additional advanced payloads use versioned component
definitions rather than new basic text models. A consumer unable to represent
a component retains it as an opaque atom or reports that conversion is lossy.

## Benchmark evidence

Use [`@rezics/document/benchmark-reports`](src/benchmark-reports.ts) for the report command,
query and page schemas. `compareBenchmarkReports` accepts two disclosed reports and a
`sameContributor` flag from the account authority. Keep the original reports beside the
comparison so readers can inspect sample counts and citations. [Task schemas and
scoring](src/benchmark-tasks.ts) have their own entry. [`@rezics/document/benchmarks`](src/benchmarks.ts)
combines the two contracts for HTTP.

## Creation template engine

Import `@rezics/document/templates` to work offline with a format `1` definition. It contains a Blocks
snapshot named `body` and an ordered `fields` array. The separate `@rezics/document/template-library` entry
describes library resources. The [library workflow](../../docs/capabilities/creation/creation-templates.md) owns publication,
visibility and revision policy.

```ts
import { fromPlainText } from '@rezics/document';
import { instantiateTemplate, type TemplateDefinition } from '@rezics/document/templates';

const definition: TemplateDefinition = {
  format: 1,
  body: fromPlainText('My favorite {{genre}} games', 'blocks'),
  fields: [{ key: 'genre', type: 'text', label: 'Genre', required: true }],
};
const writing = instantiateTemplate(definition, { genre: 'puzzle' });
```

`templateSchema` is a portable JSON Schema derived from the installed Blocks and field grammars.
`templateInputSchema(definition)` describes the answers for one version, including choice values, defaults and
free space on each target board. Check imported JSON with `isTemplateDefinition` or `templateProblem` before
editing. Native checks also enforce field use, document structure, valid table spans and binding positions.
`instantiateTemplate` validates the supplied answers and the completed copy. It throws on failure.

Use up to 32 distinct keys starting with an ASCII letter followed by at most 47 letters, digits or underscores.
Every key needs a binding. A token such as `{{genre}}` belongs in one text run. Write `\{{genre}}` for a
literal token. Code stays literal. Answers are data and undergo one substitution pass.

| Field type | Binding and value |
| --- | --- |
| `text` | Up to 2,000 characters in prose, tables, board titles, axes, prompts, item labels or notes. Each destination keeps its own length limit. |
| `choice` | One of 2–50 distinct options in any text position. |
| `subject` | A lowercase UUID becomes an inline Subject. Link, ruby and code content cannot host the component. |
| `subjects` | A list of UUIDs adds candidates to the pool of the block named by `boardId`. Each board accepts one list and up to 200 total candidates. |

Omitted answers use a field's optional `default`. A required field must resolve to a nonempty value.
Definitions and completed copies each allow 512 KiB of JSON, up to 10,000 nodes and document depth 32.
`prepareTemplate` captures literal writing, removes local media authority and turns unsupported atoms into
readable fallbacks. `templateBoards` enumerates board targets. `templateKind` classifies a sole board surrounded
by empty paragraphs as a board. Other bodies are documents.

Every use produces an independent Blocks snapshot with fresh occurrence IDs, board item keys and footnote
labels. An optional third argument to `instantiateTemplate` supplies IDs for deterministic replay of one use.
It must return a distinct valid ID on each call. Reading the copy needs no template service or library record.

## Reference implementation

Basic text, lists and tables reuse maintained
[ProseMirror schemas](https://github.com/ProseMirror/prosemirror-schema-basic),
[list mechanics](https://github.com/ProseMirror/prosemirror-schema-list), and
[table mechanics](https://github.com/ProseMirror/prosemirror-tables).
`documentSchema` defaults to Blocks; `textDocumentSchema` and
`blocksDocumentSchema` select explicit acceptance profiles. Schemas are
regenerated by `bun scripts/schema.ts`, with focused invariants under
`tests/document.test.ts`.
