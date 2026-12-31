# Import a field from a source record

Use [provider evidence](../../../docs/capabilities/catalogue/imports.md) to identify the record
and [the source inventory](../sources/README.md) to check the field mapping. First
resolve the Subject. Propose each supported statement separately so the source can
refresh or retract it. Keep a book’s ISBN on its [edition](works.md), even if a
provider presents the work and the edition on a single page.

## Bulk subject writes

The [portable contract](../src/bulk.ts) at `@rezics/definitions/bulk` exports TypeBox
schemas, static types and validators for `POST /v1/subjects:batchWrite`.
[Kernel](../../../services/kernel/src/semantic/docs/cost-writes.md#sourced-bulk-write) owns
execution, authorization, receipts and retries.

1. Submit 1–100 commands. Each needs a unique printable ASCII idempotency key
   (1–255 characters), a source envelope and exactly one operation. Use `create`,
   `propose` or `retract`. A proposal or retraction requires 1–16 references.
   Each reference has at least one part. A proposal rank is `normal` or `preferred`.
2. Call `checkBatchWrite(input, release)`. Supplying the release adds Subject and
   statement validation and property compatibility to shape, field, enum, limit and
   duplicate-key checks. Work is linear in request size within `BATCH_LIMIT` and the
   statement bounds. Local validation performs no writes.
3. Fix RFC 6901 pointers carrying `required`, `unknown_field`, `invalid_type`,
   `invalid_format`, `out_of_range` or `unsupported`. Missing or empty references
   report `required`.
4. Inspect every result. The batch can succeed for some commands and fail for others.
   Keep receipts for successes and retry only failures marked retryable. Replay a
   lost response with the **same key and command**.

### Authorization and results

The caller needs an explicit Global Context grant of `subject:batch_write`.
There is no standing grant. Kernel checks this once per request and checks
each command’s ordinary permissions before reading its receipt, including replay.
Create needs `subject:create` through parent authorization on Global. Propose and
retract need `statement:propose`.

Without an active release Kernel returns 503 `semantic_not_ready`. Request-level
shape errors return 400 before execution. Command-level failures retain their
pointers and let valid peers proceed. Unknown field groups give only
`/commands/<i>/source/field_group` with 400 `unsupported`.

A receipt uses caller, command key and `subject.batch_<op>`, with a digest of
the whole command. Each command runs independently in one partition. Commands
within a partition keep request order. At most eight partitions run concurrently.
The write-rate stage charges once by command count. The session header merges
positions in request order, retaining the latest 32 partitions.

A 200 response contains `{ results }` in request order. Each entry is
`{ key, status, value }` or `{ key, status, problem }`. A problem uses the
single-request RFC 9457 body without `instance` and with a required `retryable`
boolean. Possible failures include 400 `invalid_request`, 403 `forbidden`,
404 `not_found`, 409 `conflict`, 409 `fenced`, 422 `idempotency_conflict` and 503.

### Resolve the Subject

A create permanently claims `(source, external_id)` on the route shared with
Content’s source fences. That identity excludes the field group. Supply only
`type`, `labels`, `descriptions` and `aliases`. A create with `statements` is
`unsupported`.

- A new claim adopts the labels, descriptions and aliases in Global and returns
  201 `{ id, revision: 1 }`. Send proposals to that returned ID.
- Resolving the same claim and Type ignores the supplied body and returns
  200 `{ id, revision }` with the latest revision.
- A different Type conflicts. An invisible Subject returns 404. A redirect
  conflicts with `redirect: { from, to }`. Never recreate or reassign a claim.

### Refresh or retract a candidate

Propose returns 201 `{ candidate, revision }`. A source's refresh with the same
`(source, external_id, field_group)` returns 200 with its existing candidate and
the latest subject revision when the statement identity matches. Facts and covers
use the canonical property, value, and qualifiers. A summary uses the property,
language, and SHA-256 of `serializeDocument` after block ids are replaced in
document order, computed before content's hook, so an unchanged summary appends
no document. Generated block ids are not part of that identity. References and rank do not
change that identity. Refreshes cannot restore moderated content. A hidden or
taken-down candidate returns its ID only to a command that is currently allowed.

Retract requires a candidate proposed by the same source tuple. Another source's
candidate conflicts and an unknown candidate is not found. It appends a cited
retraction revision, removes the source-candidate identity, and returns 200 `{ revision }`.
A retract in `summary` or `cover` uses those same 404 and 409 answers. It carries
no rights, calls no content hook, and leaves the document and the media claim
with content. A later proposal may then create a new candidate. Proposals and
retractions leave Context adoptions unchanged. A retracted assertion stops contributing to current
matches even when a Context still selects it. Another selected assertion for the same target can
still supply the match. For example, retracting a Book's only word count leaves it without a count
for both positive and negated ranges. A retracted publication date drops out of current cards and
a retracted original language drops out of title selection.

Revision listings show the source envelope or null for individual writes.
Candidate listings expose the proposing `source`, latest `retracted` revision
and `retraction: { source, references }`, each null when absent. Provenance
follows ordinary listing visibility.

Every sourced command checks Content’s `readFences` for its tuple before receipt
lookup or deduplication. Even a replay or unchanged refresh of a taken-down
tuple receives 409 `fenced` without effect. Subject views, candidate listings
and search source reads omit fenced candidates.

## Import field groups

A source envelope names the upstream record, its exact revision and SHA-256
digest, converter revision and field group. Use a real Subject ID from creation
or lookup and a media ID from upload. Each group has separate provenance and
a separate source fence.

| Group | Allowed operations | Property and rights |
| --- | --- | --- |
| `facts` | Create, propose, retract | Exclude `document` and `media`. Never attach rights to the command. |
| `summary` | Propose, retract | Propose a concrete `document` value with rights. |
| `cover` | Propose, retract | Propose a concrete `media` UUID. Credit, licence and provenance belong to the uploaded object. |

Supply no rights on a retraction. For summary proposals give an SPDX licence
identifier or `LicenseRef-` identifier of at most 80 characters. Use
`LicenseRef-unknown` when the source licence is unknown. Supply 1–500 characters
of attribution and zero to four distinct CC REL obligations from `cc:Attribution`,
`cc:ShareAlike`, `cc:Notice` and `cc:SourceCode`. Keep source name, URL and licence
attribution separate from fact rights. Never infer a licence from an identifier.

Use a `text` or `blocks` snapshot without image, video or media nodes, with
`serializeDocument` at most 32,768 UTF-8 bytes. `schema:abstract` is multivalued
with one Description per language by convention. Content stores the body and its
licence. Semantic stores only the document ID and digest or the media ID.
[Single-Subject document writes](evidence.md#how-to-documents) require an explicit
licence and language. Media contents remain unsupported on those writes.

### Map a fact

- A title or name becomes a `schema:name` candidate. Changing it does not update
  the creation labels. Retract the previous candidate when the record changes.
- Preserve authors on the work or edition the source actually describes.
  Convert ISBN-10 to ISBN-13 under ISO 2108 by prefixing `978` and recomputing
  the check digit. Propose only the ISBN-13 as `schema:isbn` on the edition.
- A month-only date uses Wikibase precision 10 with day `00`. Cite the source
  record and omit the raw date string.
- For an unresolved author identified by a Wikidata item URI, use `somevalue`
  and preserve the URI in `schema:sameAs`. An external identifier cannot stand
  in for a REZICS Subject ID. Omit that converted relation without an identifier.

### Check the identifier and media terms

For books, editions, recipes, television series, albums, games and applications,
compare the admitted property on the exact Type with its vocabulary source.
Identifier labels follow their Wikidata properties, including
[Open Library](https://www.wikidata.org/wiki/Property:P648),
[Bangumi subjects](https://www.wikidata.org/wiki/Property:P5732),
[Bangumi people](https://www.wikidata.org/wiki/Property:P6298) and
[VNDB](https://www.wikidata.org/wiki/Property:P3180). The summary and cover
terms follow [schema:abstract](https://schema.org/abstract) and
[schema:image](https://schema.org/image).

A [game](software.md#game-and-application-identity) may have both a Bangumi subject ID
(`wdt:P5732`) and a VNDB work ID (`wdt:P3180`, prefix `v`). A VNDB release ID (prefix `r`)
belongs on its game release. Resolve each source binding independently before attaching it.
A title match alone cannot establish identity.

Read the [Bangumi platform code](../sources/bangumi.yaml) with subject type 4. Code 4001
describes a game, 4002 an application and 4003 a game add-on. Each can retain its own
Bangumi ID. Code 4004 needs an identified game and evidence of a trial release. Code
4005 describes a tabletop game outside these profiles. Leave absent or unknown platform
codes for review.

### Preserve revision evidence

Cite the exact source URL and catalogued source identifier for each record fact.
Include native revision in `schema:version` and last modification in
`schema:dateModified` when available. Keep the actual precision, including
available VNDB `lastmod`. Omit missing dates. Never substitute ingestion,
publication or current time. Without an upstream revision use
`record_revision: unversioned` and the real SHA-256 digest. Keep converter and
native REZICS revisions separate.

For an Open Library work with both pieces of evidence, the reference can have
four parts. Use the actual revision and the actual `last_modified` value.
The illustrated date has UTC day precision.

```ts
import type { BatchReference } from '@rezics/definitions/bulk';

declare const revision: string;
const openLibraryReference: BatchReference = {
  parts: [
    { property: { id: 'schema:url' }, value: { type: 'value', content: 'https://openlibrary.org/works/OL45804W' } },
    { property: { id: 'wdt:P648' }, value: { type: 'value', content: 'OL45804W' } },
    { property: { id: 'schema:version' }, value: { type: 'value', content: revision } },
    {
      property: { id: 'schema:dateModified' },
      value: {
        type: 'value',
        content: {
          time: '+2024-01-11T00:00:00Z',
          precision: 11,
          calendarmodel: 'http://www.wikidata.org/entity/Q1985727',
        },
      },
    },
  ],
};
```

### Assemble commands

These examples illustrate separate commands, including a changed title, a
retraction, an unresolved author, a summary and a cover. They use placeholders
for lookup results and source evidence. Supply real digests, licences and
references. Use the `facts` group for `editionSource` and `openLibrarySource`.
The latter matches the Open Library record above. Submit the create before
using its returned ID. Review the examples against
[bulk validation](../test/bulk-validation.test.ts) and
[field-group checks](../test/bulk-fields.test.ts).

```ts
import { fromPlainText } from '@rezics/document';
import type { BatchCommand, Source } from '@rezics/definitions/bulk';

// Supplied by subject creation/lookup and media upload, respectively.
declare const subjectId: string;
declare const uploadedMediaId: string;
declare const inputDigest: string;
const source = (field_group: Source['field_group']): Source => ({
  source: 'bangumi',
  external_id: '253',
  record_revision: 'unversioned',
  digest: inputDigest,
  converter_revision: 'bangumi@1',
  field_group,
});
const references = [
  {
    parts: [
      {
        property: { id: 'schema:url' },
        value: { type: 'value' as const, content: 'https://bgm.tv/subject/253' },
      },
      { property: { id: 'wdt:P5732' }, value: { type: 'value' as const, content: '253' } },
    ],
  },
];

const create: BatchCommand = {
  op: 'create',
  key: 'bangumi:253:create',
  source: source('facts'),
  subject: { type: 'schema:Book', labels: { ja: '吾輩は猫である' } },
};
// After creation returns subjectId, send each statement as a propose command.

const fact: BatchCommand = {
  op: 'propose',
  key: 'bangumi:253:facts:1',
  source: source('facts'),
  subject: subjectId,
  statement: { property: { id: 'wdt:P5732' }, value: { type: 'value', content: '253' }, references },
};

const changedTitle: BatchCommand = {
  op: 'propose',
  key: 'bangumi:253:title:2',
  source: source('facts'),
  subject: subjectId,
  statement: {
    property: { id: 'schema:name' },
    value: { type: 'value', content: { language: 'en', text: 'Revised source title' } },
    references,
  },
};

declare const previousTitleCandidate: string;
const retractPreviousTitle: BatchCommand = {
  op: 'retract',
  key: 'bangumi:253:title:3',
  source: source('facts'),
  subject: subjectId,
  candidate: previousTitleCandidate,
  references,
};

// An independently resolved bf:Instance has its own evidence and source.
declare const editionId: string;
declare const editionSource: Source;
declare const editionReferences: BatchReference[];
// Convert ISBN-10 4-10-101013-0 to ISBN-13.
const isbn: BatchCommand = {
  op: 'propose',
  key: 'edition:9784101010137:isbn:1',
  source: editionSource,
  subject: editionId,
  statement: {
    property: { id: 'schema:isbn' },
    value: { type: 'value', content: '978-4-10-101013-7' },
    references: editionReferences,
  },
};

const publicationMonth: BatchCommand = {
  op: 'propose',
  key: 'bangumi:253:publication-month:1',
  source: source('facts'),
  subject: subjectId,
  statement: {
    property: { id: 'schema:datePublished' },
    value: {
      type: 'value',
      content: {
        time: '+1980-05-00T00:00:00Z',
        precision: 10,
        calendarmodel: 'http://www.wikidata.org/entity/Q1985727',
      },
    },
    references,
  },
};

// Another work has its own provider data and a known external author URI.
declare const openLibraryWorkId: string;
declare const openLibrarySource: Source;
declare const authorItemUri: string;
const unresolvedAuthor: BatchCommand = {
  op: 'propose',
  key: 'openlibrary:OL45804W:author:1',
  source: openLibrarySource,
  subject: openLibraryWorkId,
  statement: {
    property: { id: 'schema:author' },
    value: { type: 'somevalue' },
    qualifiers: [
      {
        property: { id: 'schema:sameAs' },
        value: { type: 'value', content: authorItemUri },
      },
    ],
    references: [openLibraryReference],
  },
};

const summary: BatchCommand = {
  op: 'propose',
  key: 'bangumi:253:summary:1',
  source: source('summary'),
  subject: subjectId,
  rights: {
    license: 'CC-BY-SA-3.0',
    obligations: ['cc:Attribution', 'cc:ShareAlike'],
    attribution: 'Bangumi contributors',
  },
  statement: {
    property: { id: 'schema:abstract' },
    value: { type: 'value', content: { language: 'ja', document: fromPlainText('吾輩は猫である。名前はまだ無い。') } },
    references,
  },
};

const cover: BatchCommand = {
  op: 'propose',
  key: 'bangumi:253:cover:1',
  source: source('cover'),
  subject: subjectId,
  statement: { property: { id: 'schema:image' }, value: { type: 'value', content: uploadedMediaId }, references },
};
```
