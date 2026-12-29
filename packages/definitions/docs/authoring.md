# Author and validate a definition

Start with the [field decision](../README.md#bundled-catalogue). If a definition really is missing,
write down one assertion that should pass and one that should fail. A translation credit belongs
on the edition that carries it. The same source does not establish who translated another edition.

## Choose the scope of the change

| Need | Source change | Failure to guard against |
| --- | --- | --- |
| Existing property on another Type | Add the named slot to the class after checking inherited slots and range. | Changing a shared base unintentionally admits it on every descendant. |
| Additional detail about one fact | Define or reuse a qualifier and admit it on the exact property. | A standalone field loses which assertion the detail qualified. |
| Different fact or reusable identity | Add a slot or class with a distinct CURIE and a documented meaning. | Reusing an identifier reinterprets historical statements. |
| Additional way to find or display an admitted value | Choose a [filter field](#choose-filter-fields) or [list hint](presentation.md#type-list-presentation). | A display hint cannot make a value searchable or authorize a read. |
| Relation used only by one community | Check [Context extensions](#term-extensions). | A private convention need not change the global vocabulary. |

A CURIE combines a known prefix and a local name, as in `schema:translator`. Check the
[shared terms](relations.md#shared-terms) and [source inventories](../sources/README.md)
before claiming a mapping. An external label alone cannot establish equivalence. Keep each term’s
meaning stable throughout its lifetime. Preserve published versions and their exact bytes and pins.

## Trace a field from evidence to release

Follow an existing field before introducing another. Suppose a source says
“15 minutes of preparation, 25 minutes cooking” and a reader wants to filter
by cooking time. The claim belongs to the Recipe. Someone’s personal cooking
session cannot establish that value.

1. Look up `schema:cookTime` in [recipe.yaml](../catalogue/recipe.yaml). The slot
   declares one meaning and unit. A duration in seconds for a movie would have
   different semantics.
2. Check `Recipe.slots` for `cookTime`. The class admits this slot independently
   of any decision to display it. In this case `annotations.facets` includes the
   slot name and `list_presentation.keyFacts` includes the full CURIE.
3. Compare [the English presentation](../presentation/recipe/en.yaml) with the
   other locales. The label is short. The description explains actual cooking
   time in whole minutes and excludes preparation and rest.
4. Inspect the compiled property and the Type’s property list. Validate a
   statement with `{ "amount": "+25", "unit": "http://www.wikidata.org/entity/Q7727" }`
   and check that a negative amount, fractions and a seconds unit fail. A value
   of 40 minutes could pass structural validation while misstating the source.
   [Evidence review](evidence.md#recipe-diet-and-cooking-time) catches that error.

This excerpt from the schema shows which constraints the compiler can enforce.

```yaml
slots:
  cookTime:
    slot_uri: schema:cookTime
    description: The time needed to cook the recipe.
    range: integer
    minimum_value: 0
    annotations:
      datatype: quantity
      units: wd:Q7727
```

For a genuinely new field, follow the same path through its own schema, Type
admission, optional display and filter decisions, locale files and
[verification](#verify-a-field-change). Never change a shared unit to fit a
different assertion.

## Edit the owning schema

[The root schema](../catalogue/rezics.yaml) imports shared and domain schemas.
[The bundled source reader](../src/bundled.ts) loads the catalogue, presentation, Context and filter YAML.
A domain supported by the existing model needs data only. Add `catalogue/<domain>.yaml`, register
the import and supply `presentation/<domain>/<tag>.yaml` for each supported locale. A schema with
no terms can consist of metadata and an import of `core`.

The [compiler](../src/compiler/catalogue-compile.ts) accepts up to 256 schemas of 256 KiB UTF-8 each.
Only `linkml:types` and supplied files may be imported. Use LinkML relative paths with optional
`.yaml` or `.yml` extensions. The native host parses with `Bun.YAML.parse`.

| Object | Admitted keys |
| --- | --- |
| Schema | `id`, `name`, `title`, `description`, `version`, `license`, `prefixes`, `default_prefix`, `default_range`, `imports`, `classes`, `slots` |
| Class | `class_uri`, `description`, `is_a`, `abstract`, `slots`, `slot_usage`, `exact_mappings`, `close_mappings`, `annotations` |
| Class annotations | `facets`, `cover_ratio`, `schema_org_type`, `library`, `list_presentation`, `collection` |
| Global slot | `slot_uri`, `description`, `range`, `any_of`, `multivalued`, `pattern`, `minimum_value`, `maximum_value`, `exact_mappings`, `close_mappings`, `annotations` |
| Slot annotations | `datatype`, `units`, `exact`, `minimum_exclusive`, `qualifiers`, `disclosure`, `relation_group`, `inverse`, `symmetric`, `acyclic`, `relation_order`, `relation_filter`, `relation_slot_key`, `relation_facet` (global only) |

The root’s `id` and `version` identify the release catalogue. A concrete class must supply
`class_uri`. Each global slot, including a qualifier, must supply `slot_uri`. Classes and slots
have unique keys in their respective collections. Prefix expansions agree across files.
`slot_usage` accepts the slot keys except `slot_uri`. Each `any_of` entry contains only `range`.
A release cannot carry conflicting field contracts for the same property.

### Inheritance and limits

LinkML derives properties through `is_a` and `slot_usage`. A released Type lists the CURIEs of its
ancestors in `bases`, nearest first, omitting itself, repeats and ancestors without `class_uri`.
An abstract class with a URI can be a target without having its own concrete Type in the release.

The [portable limits](../src/portable.ts) are 4 MiB, 1,024 Types and 4,096 properties per release,
with up to 104 effective properties and 96 facets per Type. [Publication construction](../src/publication-construction-contract.md)
has its own admission and compatibility rules.

### Choose filter fields

Put space-separated slot names in `annotations.facets`. Facets accumulate from root to leaf in display
order. A slot may occur only once in that chain and must be an effective property. Eligible datatypes
are item, time, quantity and a patterned string such as a language code. A free-form string fails
the same unfilterable-facet check as other unsupported datatypes. Type itself is always a facet and
does not appear in this list. [Cover frames, descriptions and JSON-LD](presentation.md) each have
their own inheritance rules.

For a reviewed public relationship that readers should be able to filter on **every holder**,
set `annotations.relation_facet: true` on the global slot. The compiler requires a declared
item relation used by a concrete Type. It rejects this option on a qualifier-only slot or a
field with a disclosure rule such as `rezics:penNameOf`. Leave it absent for a holder-specific
decision. A plain item reference such as `rezics:currentSoftwareRelease` stays outside this path.

For example, a [software component](../catalogue/parts.yaml) can carry both a
[keyword](../catalogue/classification.yaml) and a versioned `rezics:softwarePart` statement.
Filter by Type and both properties. Keep the version constraint on the part statement.
An application holding that part needs its own statements to satisfy any further conditions.
The same rule applies to an edition and its work. A shared facet transfers no values between
Subjects and leaves [current disclosure](../../../docs/capabilities/search/conditions.md#conditions-and-resource-meaning)
and spoiler checks with Search.

The compiler keeps each class facet in place, then appends missing shared facets once.
Classifications come first among the additions, followed by membership and other relationships,
in CURIE order within each group. The combined list must fit the [Type limit](#inheritance-and-limits).
When it appends fields, the compiler records the original length as `cardFacetCount`. Only that
prefix can seed [default Search card facts](../../filter/src/search-card-properties.ts). Zero
contributes no default facts. An omitted count leaves the full list eligible. Year lookup is independent.
[Holder and card cases](../test/work-facets.test.ts) exercise both paths.

### Choose a collection stream

Give a Type one default ordered stream in `annotations.collection`. The nearest declaration
along `is_a` supplies the entire profile. Keep the Type’s actual parent and [part
relationships](works.md#catalogue-parts). For example, the profile on an album reads tracks
directly from the album.

```yaml
collection:
  property: schema:track
  direction: forward
  capabilities: [playlist, album]
```

Use the canonical property CURIE for either direction. A catalogue stream requires an item
relation in group `membership` ordered by `position`. Choose `forward` when the listed Subject
holds the statement. Choose `inverse` when the member holds it and the listed Subject is
an admitted target. A book series reads `wdt:P179` in reverse, so each book has one statement
for its place in that series. The default stream leaves other ordered properties available.

Read the active profile with `collectionProfile(release, type)` from
`@rezics/definitions/contract`. Use `isCollectionMembership(release, type, property, direction)`
to check a specific stream, including secondary ones such as chapters on a comic series.
The distinct capabilities `playlist`, `album`, `series`, `reading` and `gallery` describe available
features. An empty list keeps the ordered stream alone.

`rezics:Collection` uses the reserved forward stream `rezics:member`. Library creates this
Subject with its owner and audience and manages the members as resource references.
A mixed list can include Posts, catalogue Subjects and other visible resources. Keep this
stream out of Wiki statements and bulk catalogue creation. Capabilities confer no access,
ownership or official status.

### Choose a value form

`annotations.datatype` is required. An omitted range uses the supplying schema’s default or
`string`. Exact mappings become release mappings. Close mappings preserve source context.

| Datatype | LinkML range and constraints |
| --- | --- |
| `wikibase-item` | A class range or union of classes. Choose [direction, inverse, ordering and qualifiers](relations.md) explicitly. |
| `string`, `monolingualtext`, `document`, `media` | `string`. Portable document and media shapes have additional route-specific rules. |
| `external-id` | `string` with exactly one exact mapping of the form `wd:P<digits>`. |
| `url` | `uri`. |
| `quantity` | `integer` or `decimal` with declared units. |
| `time` | `date`. Retain precision and calendar. |

Only string, external ID and monolingual text may have a pattern. Use at most 256 characters,
compile with JavaScript’s `u` flag and pass the [safe-pattern policy](../src/pattern-safety.ts).
`qualifiers` lists existing slot names separated by spaces. `disclosure: sourceOrConsent`
adds a [statement disclosure rule](evidence.md#statement-disclosure).

The native pattern checker bounds nesting at 16, repeat endpoints at 64, expansion at
128, NFA transitions at 1,024 and analysis at 8,192 checkpoints. A fixed hex digest
or composed IRI can qualify under its own structural proof. A failed or exhausted
checker run cannot stand in for such a proof. See [compiler layers](#compiler-layers)
for the limited reuse of already checked patterns.

For a quantity, supply `units` as space-separated CURIEs expanded to IRIs or unit `1`.
Use `'*'` alone to admit any absolute IRI or `1`. Only quantities accept finite minimum and maximum
values. `minimum_exclusive: true` requires a minimum. Amounts and optional `lowerBound` and
`upperBound` are signed decimal strings. Preserve them as strings. Bounds must enclose the
amount and respect the property’s limits. `exact: true` excludes both uncertainty bounds.
For [basic book counts](evidence.md#edit-book-and-edition-counts) an estimate uses the same integer shape.

## Context defaults and saved filters

Existing [book settings](../contexts/book.yaml) and [book filters](../filters/book.yaml) illustrate
two independent files. Settings initialize new community Contexts. A saved filter is a reusable
query for readers or a Zone starter. Neither belongs in presentation data.

- Put settings in `contexts/<id>.yaml`. Its only keys are `labels` and `defaults`. Map each released
  property CURIE to `inherit` or `suppress`. Replacement requires a per-Subject selection. A later
  release affects newly created Contexts only. Limit a release to 256 settings and each Context to
  64 defaults.
- Put named filters in `filters/<group>.yaml`. Each slug has `labels` and `filter`. Validate against
  the release under construction with `@rezics/filter`. Reject saved leaves and deployment-specific
  Subject IDs, including Concept IDs. Types, facets, years and amounts remain portable. A request
  or Zone starter uses `{ saved: '<group>/<slug>' }`, expanded before admission. Limit a group to
  64 filters and a release to 1,024.
- IDs, group names and slugs match `^[a-z][a-z0-9-]{0,63}$`. Labels use BCP 47 keys, require English
  and have 1–256 characters each. Compile settings by ID and filters by `<group>/<slug>` in sorted
  order. Empty maps are omitted. Older releases without either field remain valid.

## Library profiles

[The profile format](../src/library-profile-design.md) owns all closed shapes and cardinalities.
A Type can carry `library: {profileId}` pointing into the same release’s optional `libraryProfiles`
registry. The package exports `LibraryProfile`, `LibraryProfileReference`, `LibraryLabels`,
`LibraryProgressMode`, `LibraryProgressUnit`, `LibraryCountForms`, `LibraryUnitCountForms`,
`LibraryProfileSource` and `LibraryProfilePin`. Consumers retain the accepting Type and pin.
[Library](../../../docs/capabilities/library/profile-consumers.md) owns writes and historical reads.

Declare `annotations.library` with `id` and optional `entryStateSet`, `progress`, `copies` and
`importSources`. The nearest whole declaration wins, including empty lists and absent capabilities.
An abstract declaration without a class URI can contribute registry data. Repeated IDs must have
identical fully labelled bodies. No annotations means no registry or implicit defaults. An explicit
empty registry and an ID-only profile are valid. Neither enables an operation.

Put labels in the declaring schema’s presentation group under `libraryProfiles[profileId]`.
Only `states[stateId]`, `units[mode][unitId]`, `copyKinds[kindId]` and
`copyStatuses[kindId][statusId]` are allowed. Leaves require English and 1–80 Unicode code points.
Reject source labels, foreign groups, duplicate contributions and unknown members. A book can say
“Want to read” and a game “Want to play” for the same `planned` state ID and role. A mixed filter
uses neutral wording. A selected profile keeps its label even when empty.

Unit labels accept a string or `{ label, countForms }`. Count forms require `other` and optionally
`zero`, `one`, `two`, `few` and `many`, each 1–80 code points. The compiler emits optional
`LibraryProgressUnit.countForms`. Forms have no independent English requirement. Use the chosen
label’s language for plural rules and numeric display. Fall back to that language’s singular label
if the category or locale has no form. Neither forms nor labels belong in profile source declarations.

Modes are `scalar_amount`, `cursor_position` and `completed_units`. Keep unit IDs, decimal bounds,
precision and total policy on each mode and unit pair. Compare bounds exactly. Omitted precision
retains twelve integer and six fractional digits. Scalar and cursor modes use identity `none`.
Sparse completed sets use `session_local`. Structure is `none`. Import declarations are data.

Compilation visits supplied sources and presentation with memoized ancestry. Charge each registry
entry once plus each Type reference. Reading needs a Type reference and one registry lookup.
The whole release limits apply without an extra per-profile byte cap. The [profile tests](../test/library-profiles.test.ts)
and [expansion cases](../test/library-profile-expansion.test.ts) cover cardinalities, pins, immutable
meaning and 10/100 manifests. Native acceptance still needs real releases and matching consumer pins.

## Term extensions

A custom Context relation lives in `@rezics/definitions/extension` as an immutable
`https://rezics.com/definitions/extension/1` body containing the Context ID and terms. Address
it by `extensionDigest`. Use CURIE `c<context id as 32 hex>:<localName>` and IRI
`https://rezics.com/contexts/<context id>/terms/<localName>`. Supply description, labels, domain,
targets, multiplicity and a relation. Qualifiers, mappings and `deprecated.replacedBy` are optional.
Allowed groups are order, derivation, world, membership and association. Choose inverse or symmetric
direction, with optional acyclicity and order.

- `validateExtension(value, release, { context, sources })` checks up to 64 terms with RFC 6901
  pointers. Missing description, domain or targets fail at that field. Only Global may name terms
  from other Contexts, as copies of terms in `sources`.
- `checkExtensionUpdate(previous, next)` preserves description, domain, targets, multiplicity, group,
  acyclicity and direction. A term cannot disappear or lose its deprecation.
- `applyExtension(release, extension)` composes a validated release, omitting terms whose Types are
  absent. Its digest identifies the composed body.

## Portable input validation

`@rezics/definitions/validate` exports `Violation`, `ItemTarget`, `checkSubjectInput(input, release)`
and `checkStatementInput(statement, release)`. Supply parsed JSON and an immutable validated release.
These pure checks cache compiled value validators per release and return `{ violations, targets }`.
Match Kernel’s codes, order and RFC 6901 pointers with a 16-violation cap. Subject pointers start
at the root. Proposal pointers start at `/statement`.

A target includes the value pointer, Subject ID and allowed Type IDs. The caller must check the actual
Subject and access in its database. Match a Type by its exact key or a declared base. The direction
index preserves abstract targets and rejects anchors absent from both sets. Expanded lists of concrete
Type keys remain valid.

Decimal strings admit at most 127 characters and time years at most 16 digits. Oversized values
return `out_of_range` at the decimal member or `/time` before further checks. Release value schemas
retain [Wikibase shapes](../src/portable.ts).

A time uses `{ time, precision, calendarmodel, timezone?, before?, after? }`.
Use a signed 4–16 digit year in `±YYYY-MM-DDT00:00:00Z` (33 characters maximum).
Precision values 9, 10 and 11 mean year, month and day respectively. Preserve the Gregorian
`http://www.wikidata.org/entity/Q1985727` or Julian
`http://www.wikidata.org/entity/Q1985786` calendar. Timezone minutes are safe integers.
Uncertainty counts are nonnegative safe integers. Preserve explicit zeros, missing
components and source precision through [Wikidata admission](../../../services/kernel/src/semantic/docs/import-values.md#wikidata-time-and-quantity-value-admission).
See a [month-only example](imports.md#assemble-commands).

Single-Subject and single-statement writes accept Text and Blocks snapshots
`{ document, licence, language }` with an SPDX or `LicenseRef-` identifier and a BCP 47 language.
The serialized document may occupy at most 2 MiB. Content restrictions on image and media
nodes still apply. Content stores the document and licence. Semantic stores `{ language, document: id, digest }`.
Media stays `unsupported` on those routes. [Bulk summaries and covers](imports.md#import-field-groups)
have separate rights and provenance requirements.

## Compiler layers

[Package exports](../package.json) distinguish portable reading from native construction.

| Entry | Responsibility |
| --- | --- |
| `@rezics/definitions/contract` and browser root | Release types, constants, value schemas, portable publication inspection, language helpers and synchronous `releaseDigest`. Browser and native entries share the same canonical UTF-8 SHA-256 identity. |
| `/bundled` | Compiled `bundledRelease` and `bundledDigest`. Only native code has `bundledSources`. Browser consumers read no source files. |
| `/bundled-display` | Generated Type descriptions, collection profiles via `bundledCollectionProfile(type)`, Library state labels and completed-unit descriptors. Use the full pinned release for current meaning and capability checks. |
| `/validate`, `/bulk`, `/media-import`, `/slug` | Portable checks and helpers. |
| Native root, `/compile`, `/extension` | Native release validation and publication limits, compilation or Context extension validation. Browser publication uses the Definitions API. |

In the display projection, entry states and completed units prefer the accepting Type’s
profile and fall back to the fixed vocabulary by ID. Keep the label, count forms and
dimension of a count together on one completed unit. The projection also carries fixed
legacy Copy status labels and has no write rules.

`validateRelease`, `releaseAdmission`, `publicationLimits` and `PUBLICATION_LIMITS`
remain native. The portable publication workspace exports `classifyImportedDocument`, `compareReleases`,
`compareExtensions`, `reconcileActivation` and imported-file diagnostics. Inspect documents with
the pure contract and publication limits. Keep compilation off the inspection path. Only the
native validator performs isolated pattern checks and enforces exact analysis limits.

[The compiler application](../src/compiler/application.ts) takes a host for Filter construction,
pattern checking, POSIX paths and YAML parsing. The [native host](../src/adapters/compiler-host.ts)
binds compilation, validation and catalogue admission for the native root, compiler, CLI and file
store. Nested operations keep their supplied host. The lazy native singleton never replaces an
injected compiler. Filter belongs to compilation.

The native stored-release reader initializes its validator by checking the seven exact generated
value patterns with the current checker and Unicode policy. Only complete success enables reuse of
those exact strings in that module instance. Wildcard units still require the structural IRI check.
Every stored schema visits every pattern. Other patterns keep the current checker and per-validation
deduplication. The reader retains no caller data, release or publication authority.

Historical verification materializes both static imports and `import.meta.resolve` from each verified
snapshot. Keep the version-checked `recheck-historical` alias isolated. The cold-process case
compiles the current catalogue before loading the pinned artifact and checks that live imports
retain their identities.

### Compile in memory

[The release script](../scripts/release.ts) supplies all source text at once. Tooling can pass a
smaller complete set to the same `@rezics/definitions/compile` entry.

```ts
import { compileCatalogue } from '@rezics/definitions/compile';

const release = await compileCatalogue({
  root: 'catalogue.yaml',
  schemas: { 'catalogue.yaml': catalogueYaml, 'core.yaml': coreYaml },
  presentation: { en: englishLabelsYaml, ja: japaneseLabelsYaml },
});
```

Check limits and the supported source shape before LinkML loading and linting. Follow with
mapping, labels, Context settings and filters. Stop on the first stage with violations. LinkML
warnings are allowed and errors are refused. Derived JSON supplies classes and induced attributes.
An auxiliary abstract class induces all global slots, retaining qualifier-only properties.

For `wikibase-item`, collect class CURIEs from `range` or `any_of`. A class without a URI
contributes its nearest descendants with URIs across the supplied schemas. An empty result fails.
Sort and deduplicate targets, up to 1,024. Other CURIE lists follow the same ordering except
`bases` and `facets`. Emit prefixes used in keys, mappings, targets, bases and facets. Expand
unit-only prefixes without adding them to the release. Generator metadata uses `LinkML.buildInfo()`.

`CatalogueError.violations` has at most 64 records of `{ file, pointer, code, message }` ordered
by file and RFC 6901 pointer. Codes are `unsupported`, `invalid`, `limit`, `unsafe_pattern`,
`linkml`, `duplicate` and `missing_label`.

- Labels identify their presentation file. Context diagnostics use `contexts/<id>` and
  `/contexts/<id>`. A global count violation points at `/contexts`.
- Filter diagnostics use `filters/<group>`. The pointer begins at
  `/filters/<group>~1<slug>/filter` and appends the offending filter path. The code is
  `limit` for a bound or `invalid` otherwise. Group and global count failures point at
  `/filters/<group>` and `/filters` respectively.
- The compiler validates its final release. A plain `Error` at that point indicates a compiler
  defect.

## Verify a field change

1. Inspect the effective Type. Confirm inherited slots, named range, inverse label, qualifier set,
   multiplicity, units and disclosure. Check one sibling that should remain unaffected.
   [Declared targets](../test/declared-targets.test.ts), [relations](../test/bundled-relations.test.ts)
   and [measurements](../test/exact-quantity.test.ts) illustrate the boundaries.
2. Review a concrete assertion and its inverse. Use an actual holder and a separate target.
   [Portable validation](#portable-input-validation) can name the required lookup. Only current
   native access and identity checks can establish that the target is eligible.
3. Regenerate changed bundled data with the [two repository commands](../README.md#change-and-verify-a-definition).
   Inspect [rezics.json](../release/rezics.json) and [display.json](../release/display.json).
   The recorder’s exact pair `definitions-active definitions-release` uses the bundled release
   without a live stack. Other selections retain their normal runtime requirements.
   [Web recording checks](../../../apps/web/tests/definitions-recording.test.ts) compare both
   digests and the full recorded body.
4. The package verification entry is `bun run --cwd packages/definitions check` from the repository
   root. Choose verification according to the [development workflow](../../../docs/development/README.md).
   [Compiler cases](../test/compile.test.ts) cover source diagnostics and portable inspection.
   [Host cases](../test/compiler-application.test.ts) cover nested host identity.
   [Publication construction](../src/publication-construction-contract.md) owns historical compatibility.
5. For a change affecting discovery or adoption, follow the [released fixture contract](../src/released-discovery-fixtures.md).
   Keep returned native IDs, release pins, receipts, disclosure and readback tied to the same case.
   A compiled release alone cannot establish publication or query results.
