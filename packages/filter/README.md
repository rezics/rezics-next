# `@rezics/filter`

`@rezics/filter` parses and admits the closed filter documents used by search. It has no runtime dependencies and
does not depend on the kernel or definitions packages.

## Grammar

A filter is one node:

```text
Filter ::= { and: Filter[] }
         | { or: Filter[] }
         | { not: Filter }
         | { type: { in: Curie[] } }
         | { statement: Statement }
         | { saved: SavedFilterId }
         | OwnerLeaf

OwnerLeaf ::= { owner: { presence: true } }
            | { owner: { state: { profileId: DataId, stateSetId: DataId, in: DataId[] } } }
            | { owner: { label: { id: UUID } } }
            | { owner: { session: { profileId: DataId, lifecycle: 'active' | 'completed' | 'abandoned' } } }
            | { owner: { holding: { profileId: DataId, kind?: DataId, status?: DataId } } }

Statement ::= { property: Curie, in: string[], qualifiers?: Qualifier[] }
            | { property: Curie, range: Range, qualifiers?: Qualifier[] }

Qualifier ::= { property: Curie, in: string[] }
            | { property: Curie, range: { gte?: number, lte?: number, unit: string } }
            | { property: Curie, range: QuantityRange }
Range ::= { gte?: number, lte?: number, unit?: string }
        | { type: 'time', gte?: CalendarEndpoint, lte?: CalendarEndpoint }
        | QuantityRange
QuantityRange ::= { type: 'quantity', gte?: Decimal, lte?: Decimal, unit: string }
CalendarEndpoint ::= YYYY | YYYY-MM | YYYY-MM-DD
```

Objects are closed: extra fields are errors. Arrays contain their own indexed values; inherited properties are not
used. CURIEs use a lowercase namespace and an ASCII local name. Strings must be non-empty, free of control characters,
and at most 256 UTF-8 bytes (128 bytes for CURIEs). A range needs at least one bound, and its lower bound cannot be
greater than its upper bound. A statement has exactly one of `in` or `range`. Qualifiers are part of that statement,
so they cannot introduce a separate filter condition.

Decision: precise calendar ranges use `range: { type: 'time', gte?: string, lte?: string }`; numeric ranges
retain their existing year/quantity meaning. A typed calendar range admits only a released time facet and
has no unit. Endpoints follow the Gregorian calendar, including signed extended astronomical years. A
partial endpoint represents its whole year or month. The lower edge of `gte` and upper edge of `lte` form
an inclusive interval, matched by overlap with the recorded date's interval. Either endpoint may be absent;
both absent, impossible dates, reversed intervals and timestamps are rejected. Unknown dates cannot
witness a positive match. Parsing preserves each endpoint's authored precision, including through saved
filter expansion and Boolean nodes. Engine consumers must establish a prepared calendar-capable physical
generation before compiling these ranges; the historical year-only mapping cannot answer them.

Explicit quantity ranges use signed or unsigned plain decimal text up to 127 characters per bound.
Admission canonicalizes equivalent spellings before filter identity and checks bounds by exact decimal
order. A range uses one released unit. The numeric grammar remains available to the released Book
integer index path. Current Search compares decimal ranges against exact point evidence.

Saved filter IDs use the form `namespace/name`, with lowercase letters, digits and single hyphens in each part, and
are at most 96 characters. Parsing retains saved filters as leaves; admission expands them using the supplied release.

### Reviewed game genres

[Game genre selectors](src/game-genre.ts) carry portable vocabulary names in the
[released templates](../definitions/filters/visual-novel.yaml). Use the exact saved ID in a
request. A TypeList may add its matching Type constraint. The template passes authoring
validation only with its corresponding reserved name and complete shape. A changed property,
extra operand or relaxed date must never silently reuse the specialized execution plan.

Only the native reader can bind the reviewed genre to the current public Concept ID.
For a release the marker on `schema:exampleOfWork` means that a linked game must match the
genre. Stored release links target actual games or add-ons. A bare marker is never a
Subject ID. Ordinary statement admission still requires local identifiers. Shared counts,
generic Boolean expansion and collection rules grant no special meaning to this marker.
[Find a visual novel](../../docs/capabilities/catalogue/games.md#find-a-visual-novel)

### Book length choices

[Book character bands](src/book-character-bands.ts) describe reported characters on one Book.
Each lower label belongs to that band. The next label starts a new one. Use one quantity statement
or a flat OR of exact statements. Keep separate choices even when adjacent so each can be removed.
Selecting all bands still excludes missing counts. Clear the group to remove that requirement.
Recognize a complete group before editing it. Leave different inclusive bounds, qualified statements
and nested expressions with their author. Request admission and source access remain with each host.

## Limits

| Limit                     | Maximum |
| ------------------------- | ------: |
| Filter leaves             |      32 |
| Boolean nesting depth     |       4 |
| Alternatives in an `or`   |      16 |
| Values in an `in` list    |      64 |
| Qualifiers on a statement |       4 |

Each owner predicate counts as one leaf. Each statement counts as one leaf plus one for every qualifier. Each saved filter counts as one leaf while parsing;
admission expands it and checks the expanded document against the same limits. A `not` cannot directly contain another
`not`.

## Subject search within a Collection

Use `parseSubjectFilter(input)` for the Subject request. It returns a `SubjectFilter` with a full
`filter` and a `kind` of `catalogue`, `realm` or `collection`. The Collection branch also supplies
`collectionId` and a catalogue `residual`. Check the branch before using either.

```ts
const parsed = parseSubjectFilter(input);
if (parsed.kind === 'collection') {
  const admitted = admitCollectionFilter(parsed.filter, release, { spoilerThreshold: 0 });
  // Bind admitted.collectionId to the authorized source and evaluate admitted.residual there.
}
```

A `CollectionLeaf` is exactly `{ collection: { id } }`. Use a lowercase
[natively routable UUID](../../services/kernel/src/route/contract.ts) (v7 or v8 with variant 8, 9, a or b).
The full `CollectionFilterDocument` must contain exactly one such leaf, alone or reached through
only `and` nodes. Repeated IDs still count as repeated anchors. A Collection under `or` or `not`,
an owner predicate, a Realm filter, a result kind or a rating question cannot form this request.
Rating population is separate from membership. Catalogue-only, Discovery and saved-definition
parsers reject Collection leaves.

Pass the original parsed tree to `admitCollectionFilter`. It accepts the existing `saved`, `inverse`
and `spoilerThreshold` options and returns a `CollectionFilter` with the expanded tree and residual.
Membership costs one leaf. Admission charges saved expansions and implicit qualifiers at their
original positions before extracting the residual. Rebuilding a request from the residual can
lose depth and error locations. The residual omits empty conjunctions left by extraction and unwraps
a conjunction reduced to one sibling. Alternatives and negations survive intact. A negative-only
residual is still constrained by membership. An undefined residual means membership alone.

Keep the Collection condition with its [native source](../../docs/capabilities/search/sources.md#personal-library-and-collection-members).
The grammar establishes neither permission nor an execution plan. A residual alone cannot authorize
a broader fallback. See the [focused cases](test/collection.test.ts).

## Admission and saved filters

`parseFilter` checks structure and returns a fresh `FilterDocument`. `admitFilter` expands saved filters, then checks
types, statement facets, property datatypes, values, ranges, units and qualifiers against a structural `FilterRelease`.
Facets are admitted from the types a query can return: a top-level type leaf selects its values, a top-level `and`
intersects its direct type children, and other forms may return every release type. A type contributes its own facets
and the facets of its bases. The exported `facetProperties(release, types)` provides the same rule for display: in the
supplied type order, it returns each type's own facets followed by each base's facets in base order, without repeats.
If the Type declares its effective properties, inherited facets must also occur in that list.
A base URI shared with a concrete sibling cannot make the sibling's fields searchable here.
Default Search cards use the curated prefix specified by `cardFacetCount` when present. Additional relation
facets can be requested explicitly. For [editions of one Work](../../services/kernel/src/search/docs/works-and-credits.md#editions-of-one-work),
`workEditionSelection` recognizes the parsed conjunction and `WORK_EDITION_FACTS` orders the four display
fields. Admission and disclosure stay with the server. Lookups use own properties only.
A registered string facet admits `in` only when its
definition declares `value.pattern`: each value must be 1 to 128 code units and match that pattern, compiled with the
`u` flag once per property definition; without a pattern the catalogue facet condition stays unsupported.

A declared qualifier admits either `wikibase-item` values (canonical UUIDs, unchanged) or any `string` datatype.
String qualifiers need no pattern to opt in. Values obey the grammar's nonempty, no-control, 256 UTF-8 byte
limit, plus the native fixed string schema's `minLength`, `maxLength` and optional `pattern` when
present, with the native string schema's pattern semantics. The 128-code-unit catalogue code-facet limit does not apply to qualifiers. Equality preserves exact
bytes: no coercion, trimming, case folding, Unicode normalization, language guessing or label lookup. Canonical
language and SHA-256 patterns retain their exact spelling. Canonical spoiler quantities admit equality levels
`0`, `1` and `2`. An explicit threshold narrows every released relation declaring
`rezics:spoilerLevel`, including membership, association and credit. Monolingual text and time qualifiers remain unsupported. Released item/string relation qualifiers use the same admission rules. Search forwards the entire
conjunction to its bounded native current-evidence probes, retaining uncertainty under NOT; see
[qualified credit evidence](../../services/kernel/src/search/character-person.md). This extension does not certify
complete negative evidence or whole-page preparation.

Quantity qualifiers accept `{property,range:{gte?,lte?,unit}}` in place of `in`. The released parent
property must declare the qualifier, its datatype must be quantity, and its released units must admit
the explicit unit. Use `type: 'quantity'` and decimal text for exact bounds. All qualifiers constrain the
same statement; a quantity on another assertion cannot satisfy the range. Equality qualifiers retain
their existing item, string and spoiler-level grammar. Ranges occupy the same bounded qualifier/leaf slot.

Native `subjectSource` retains concrete item, string and quantity qualifiers from each selected statement's pinned release
on that same statement, for both compact and expanded storage. Existing nested keyword terms and the current pure
matcher compare equality strings directly. Exact quantity ranges use the retained point amount and unit.
This extraction primitive does not establish complete public query safety:
the old SubjectSource samples relations and drops unknown snaks, and cannot distinguish missing, unknown or withheld
qualifiers from complete known absence. Its false matcher result must not certify a negative. At a complete
source/plan boundary essential uncertainty must be `not_proven`, including under NOT. Complete projection,
query privacy/foreign repair, native unknown conformance and measurement schema/scope/eligibility remain separate
requirements; generic fixture vocabulary is no bundled measurement release or capability claim.

Saved definitions come from the release's `filters` map and are parsed with the same grammar. Expansion is one level:
a missing definition, malformed stored filter, or stored filter containing another saved leaf is an unsupported query.
Pass `{ saved: false }` to reject saved leaves, including for validation of release definitions that must not reference
other saved filters. `validateFilter` combines parsing and admission and returns either no errors or the first field
error without throwing.

## Owner context and complete traversal

The [owner predicate contract](../../docs/capabilities/library/owner-queries.md) owns private fact meanings. `OwnerLeaf` is part
of the same `FilterDocument` union and may occur anywhere a leaf is allowed, including below NOT and in saved
expansions. Each owner object selects exactly one family. All operand objects are closed, with no account, route,
client or accepting-pin selector. `DataId` uses the native released Library identifier rule: 1–64 ASCII characters,
first `[a-z]`, remaining `[a-z0-9_.-]`, matched against the entire input. State IDs must be nonempty and distinct and
obey the shared `in` limit. Label IDs are lowercase canonical UUID strings, with no name or global owner lookup.
The holding's optional kind and status remain independent data operands; supplying both refers to the same holding.

Actual entry point signatures are:

```ts
export type FilterAdmissionOptions = {
  saved?: boolean;
  owner?: true;
  inverse?: true;
  spoilerThreshold?: SpoilerThreshold;
};
export function parseFilter(input: unknown): FilterDocument;
export function admitFilter(
  filter: FilterDocument,
  release: FilterRelease,
  options?: FilterAdmissionOptions,
): FilterDocument;
export function validateFilter(
  input: unknown,
  release: FilterRelease,
  options?: FilterAdmissionOptions,
): FilterValidationError[];
export function walkFilter(filter: FilterDocument): IterableIterator<FilterDocument>;
```

Ordinary admission rejects owner predicates with `unsupported_query`, including under NOT and after saved expansion.
Commerce can explicitly pass `{ owner: true }` to the same admitter or validator. This permits only the structural
owner operands; it performs no private IO, kernel/definitions calls or current profile lookup. It grants no permission
and proves no accepted pin. Catalogue type, datatype, unit and qualifier admission still applies to every catalogue
leaf. Search's catalogue compilers and facet admission explicitly reject owner expressions before source/engine IO.

A consuming native owner plan must bind the authenticated viewer-self partition, admit CURRENT scopes/gates for every
private family, and validate each historical accepted pin against its own immutable release. Owner state/session/
holding queries must not reinterpret historical data using current subject type or current release. The owner
indexed/prepared adapters, real Collection/dynamic integration, native user-case drivers, accepted-pin readers,
immutable engine observations, privacy-reduction acknowledgement and composed cost proof remain separate runtime
dependencies. This grammar boundary does not deliver those native outcomes or a public owner-query capability.

For dependency extraction, call `walkFilter` on the actual expanded result from `admitFilter`. It yields every native
node by identity in preorder, including nodes below NOT, without deduplication, projection, interpretation or IO.
Statement nodes retain all same-statement qualifiers; owner nodes retain all family operands. Unexpanded saved nodes
are yielded as references, not resolved by the walker. Never derive dependencies from only positive/matched leaves.
Public query/name/label/alias/fallback/type/order and immutable observation dependencies belong to Source and the
native Search planner. Private owner operands must not enter the public per-home privacy log.

The entry point also retains `FILTER_LIMITS`, `FilterError`, `positiveFilter`, `relationFacetProperty`, `facetProperties`
and the `FieldErrorCode`, `FilterProblem`, `FilterRange`, `FilterQualifier`, `FilterStatement`, `FilterDocument`,
`FilterRelease` and `FilterValidationError` types. `OwnerLeaf` and `FilterAdmissionOptions` are the additive types;
`walkFilter` is the additive structural traversal. The request extensions share the same parser and release admission.

## Execution admission and conformance

[Filtered lists](../../docs/capabilities/search/filtered-lists.md) owns list execution, freshness, current disclosure and cost. This
package admits released **meaning**; `admitFilter` does not establish an executable page plan. Search/Commerce admit
filter + source + order together as direct catalogue index, direct owner index, prepared public result or prepared
owner result plans. These are prose responsibility names, not new executable discriminants. A composed Zone page
also needs aggregate admission. Direct work needs a page-derived bound including engine work; otherwise use bounded
retained preparation on existing infrastructure, or reject 422 before enumeration.

Complete identified indexed observations may execute the same grammar in OpenSearch or typed, parameterized SQL,
including admitted ranges/qualifiers. Preserve release pins, datatypes/units, same-statement qualifier association
and unknown under NOT. The Search pure matcher is the conformance reference, not mandatory request-time raw-fact
replay. A partial sample cannot prove a negative. No universal 256-key proof or whole-selected-slot observation
restricts list execution; existing grammar, scalar and native batch limits retain their units and scope.

Everything disclosed, including membership, NOT harem exclusion, order, fields, source metadata and cursors,
requires current native disclosure and complete dependencies. Query-level privacy-reduction invalidation and
acknowledgement is required in addition to candidate checks. It covers actual refresh-visible local AND dependent
foreign repair; observe safety before execution and revalidate before disclosure. Missing/pending/changed/unsafe
acknowledgement means preparation/readiness. Ordinary checkpoints/securityRevision/generations and returned-ID
checks or omitted counts cannot certify this abstract seam. No certificate store or safety-token ABI is selected.

Successful lists fill the requested page or are genuinely exhausted; sparse inputs use finite retained preparation,
not short/empty success chains. Catalogue healthy lag is 60 seconds, readiness over five minutes of actual pipeline
lag; privacy reductions are immediate and owner writes appear on the owner's next read. The shared acceptance
matrix covers harem light novels, Book wordCount > 1,000,000 (exact threshold/absent excluded), combined, public
Zone/Collection and own library without/with own state. Released Concepts and genuine word/character mappings remain
separate data-producer prerequisites. Owner-only NOT state X includes no entry within the admitted owner population.
These requirements do not claim the current native planner/projection/privacy seam is implemented or tested.

## Cost

Parsing is linear in the input and bounded by the limits: at most 32 leaves, each with at most 64 values and 4
qualifiers of 64 values or one numeric range; at most 16 alternatives per `or`; depth 4. Admission walks the expanded document once; a
saved filter expands at most once per leaf and never recursively, so the expanded document obeys the same limits. The
admitted facets come from at most 64 returnable types with their bases, or from the union over all types, computed once
per release object and cached, so a request never iterates the release's types. A code pattern is compiled once per
property definition. Catalogue code-facet values check at most 128 code units each; string qualifiers check at
most 256 UTF-8 bytes each, with native length constraints counted in Unicode code points. Both retain at most
64 values per list. No I/O. The growth check is the limit tests above: the same refusals at the same pointers
whatever the release size.

## Event timelines

The [event criteria](src/event-search.ts) separate a reader's [selection](src/event-selection.ts) from the
source, Context, calendar and work chosen by a page owner. A relation is an OR of target IDs. All
relations must hold. A Zone can fix up to six relations in its scope. The combined list has at
most twelve, including up to sixteen targets per relation. Clearing a visitor selection leaves every
fixed relation in place. A role must qualify that same participant. Concept expansion requires an explicit
scheme. A well-formed property name grants no permission to index it. The native owner admits effective
facets and targets under the current release and selected Context.

[Calendar intervals](src/calendar-date.ts) retain Gregorian year, month or day precision.
The dependency-free `@rezics/filter/calendar` contract exposes the same native date conversion and
span check to statement admission and [event ordering](src/event-time.ts). Input to Search
uses astronomical years as above. For example, 300 BCE maps to `-0299`, and 1 BCE to `0000`.
Starts and ends overlap a requested window inclusively. A bounded search excludes approximate dates unless
`includeApproximate` is true. Numerical before/after margins use the original precision, while circa alone
has no invented radius. Sort by the recorded start, including when a numerical margin crosses an earlier
start. Unknown dates match an unbounded calendar only. Ties use ascending ID and unknown keys sort last.

A story query must name one work and a positive completed unit. An event is eligible only if its
`revealAt` is at or below that progress, even when it happened earlier in the story. A story can give each event its own numerical position for a fictional calendar
or a yearless month/day and period. For mixed chronologies give every dated event a position, using month
and day as display labels. Without a position, month/day keys form a separate run preceding positions in
ascending order. Reveal order compares the disclosure unit first. Publication is a separate calendar event.
See [the boundary cases](test/event-search.test.ts).
