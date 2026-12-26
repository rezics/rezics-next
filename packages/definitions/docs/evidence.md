# Statements, evidence and disclosure

Start with the source. Identify what it describes, put its claim on the right
[work, edition or part](works.md), and keep its scope with the claim. A citation backs
one statement. An outgoing link to a work, a recommendation and an article about this
Subject express different relationships.

## Subject reading and citations

[Review summaries](../../../docs/catalogue/community.md#editorial-review-summaries) belong to the Content
review place and are independent of the Subject Type.

Release 1.0.38 admits `rezics:aboutPost` on every Subject type. Types inherit the property from
`schema:Thing`. Video Game Release (`wd:Q20631656`) declares it directly because it has no base type.
The value pairs the exact path `/posts/{postId}/revisions/{revisionId}` with a canonical article language.
[Long introductions](../../../docs/catalogue/text.md#long-introductions) require an existing Subject and a
reviewed selection. The path carries no host, display locale or visit state.

Profiles that admit further reading also allow three independent longer accounts.
Use `rezics:background` for origins or creation, `rezics:history` for developments over time and
`rezics:culturalImpact` for documented reception and influence. Each property has its own language
selection, licence, citations and editorial decisions. Keep the short synopsis in `schema:abstract`.

A Book or Movie can identify a narrative setting with `wdt:P840` targeting a Place, including a
fictional place. Record an award with `wdt:P166` targeting a Concept. Qualify the award date with
`wdt:P585` at the precision supported by the source. A book edition can name its distribution
format with `wdt:P437`, such as a paperback or an ebook. Keep these assertions on the identity
described by the evidence.

Record a short explanation as `rezics:editorialNote` in its original language. It can carry a spoiler
level and its own references. A note on a particular relationship stays on that relationship.

Record a source for one fact in its reference group. Use `schema:citation` for an identified work or
edition, `schema:url` for the web address, `wdt:P1065` for an archive and `wdt:P813` for the date
consulted. Keep `schema:pagination`, `rezics:chapterLocator` and `rezics:timecode` with the specific use.
For example, two facts can cite the same edition at different pages. An explicit main `schema:citation`
statement says that a work itself cites a second work. This association exposes the inverse
`rezics:citedBy`. Citations in reference groups never create that association.

For curated recommendations use `rezics:furtherReading` for a work or `rezics:furtherReadingUrl` for a
web article. A descriptive page uses `wdt:P973`. Either page can include `schema:name` and
`schema:inLanguage` qualifiers. The Subject URL and equivalent identities retain `schema:url` and
`schema:sameAs`. These destinations are independent of a store listing or a reference URL.

Every bundled Type accepts an editorial note. A type may expose up to 104 properties. CreativeAsset
and AssetVersion currently use 99 each, including work uses and both gallery relationships.
[Facet and release limits](authoring.md#inheritance-and-limits) apply independently.

## Public classification and genuine measurements

Consider a search for light novels tagged 后宫 with more than one million words.
Check each predicate independently. A work form, a source’s editorial category and a
measurement have distinct evidence requirements. The
[catalogue filter mapping report](../../../docs/research/index/metadata-filters.md)
records the reviewed sources and revisions.

### Classify a work

`schema:Book` describes a work independently of its `bf:Instance` editions and translations.
Use a Concept for the Japanese literary form “light novel”. Only that deliberately matching
meaning has exact external identity with Q747381. Reuse `workFormat` / `wdt:P7937`
(exact mapping P7937) from [classification.yaml](../catalogue/classification.yaml).
Book, Movie, TVSeries and TVSeason admit it. Do not create a Book subtype or infer form
from novel, language, publisher, title, length or popularity.

For the public harem filter, use `schema:keywords` and the Bangumi editor metadata-tag
后宫 Concept in the scheme `https://rezics.com/schemes/bangumi/public-tags`.
Its correspondence to the canonical media-harem Concept represented by Q690342 stays
**close** until category boundaries and reverse-harem equivalence are reconciled.
The filter must identify the adopted source scope and actual Concept explicitly.
Neither equal labels nor close mappings imply equality or expansion. Keep the exact
P136 genre mapping distinct from keywords. P921 is a close inventory correspondence
only. It supplies no executable exact mapping or automatic second statement.

The Bangumi key is public subject `meta_tags`, exact member `后宫`, maintained by wiki
editors. An explicitly configured trusted source alias may bind it. Alias spelling
alone establishes no identity. Ordinary tags, popularity/votes, personal or private
Collection tags, arbitrary infobox strings and novel platform supply neither public
harem nor light-novel facts. No fuzzy spelling or fallback is allowed when metadata
is missing, empty or withheld. Bangumi has no demonstrated explicit light-novel public
category. Wikidata P7937=Q747381 or a trusted explicit cited assertion can supply that
form only after actual holder and Concept bindings exist. Personal-library import
remains outside first scope.

Concepts and schemes are ordinary native subjects. Create or resolve them through
existing APIs and external claims, propose and adopt their scheme membership and
reviewed correspondence, and record returned real IDs and receipts before conversion.
External QIDs, scheme keys and research evidence are not native IDs. Never derive
UUIDs from QIDs or labels, assume label equality, or make release YAML a second
Concept authority. Use actual `record-bindings` and `resolvedReferences`. The importer’s
optional identifier lookup is not evidence of CLI wiring or already adopted bindings.

### Cite a published chapter total

Use `rezics:chapterCount` once on the `schema:Book` or `bf:Instance` for which a source
reports the total number of published chapters. A serial’s count describes that report
at that time. Record the source and, when known, its retrieval date in the same
[reference group](#subject-reading-and-citations). A known value requires a web or archive URL
(`schema:url` or `wdt:P1065`), an identified publication (`schema:citation`), or an
ISBN-13 (`schema:isbn`). A date, page number or chapter locator alone cannot identify
the source. Editors still need to verify its scope and the reported total.

Store an exact nonnegative integer with unit `1`, for example
`{ "amount": "+100", "unit": "1" }`. Zero requires an explicit report. Leave the count
unset when the evidence consists of a chapter number, a partial index, a planned total,
or the number of readable entries. A print catalogue may report a total without hosting
any chapters. Keep different editions separate even when their titles agree.

### Distinguish a count from a qualified measurement

The [bundle](../release/rezics.json) admits a single `schema:wordCount` per holder
with exact P6570 correspondence for **words**. Write an exact nonnegative integer
as a signed string with unit `1`, for example `{ "amount": "+1000001", "unit": "1" }`.
Reject negative or fractional counts, uncertainty bounds and incompatible units.
The generic exact quantity permits decimal amounts and other units. Neither exactness
nor a mapping establishes who measured what.

The current property admits **no qualifiers**. If the source carries language, method,
version or part qualifiers that cannot be preserved losslessly through reviewed bindings
and the released schema, withhold the entire measurement. This includes qualified P6570.
A bare fixture or automatic Wikidata mapping cannot prove a scoped measurement producer.

For discovery, require a machine-readable declaration of complete whole-holder coverage,
exact holder identity, language and version from an admitted producer. Include the text’s
digest when supplied. For a reported total, preserve the declaration without fabricating
a text digest. A reviewed web-novel platform’s 字数 convention or a publisher’s stated
length can qualify without ingesting or hosting the text only when the declaration meets
the same requirements. Do not infer any of them from a name, alias, title, genre or excerpt.

- An admitted count of 1,000,001 qualifies. Exactly 1,000,000 does not.
- Partial, unknown or unsupported multilingual coverage stays unknown, including under
  `NOT`. A summary measures only that summary. A free-text note, source label or generic
  string qualifier cannot establish eligibility.
- An edition’s count cannot transfer to a work, translation, language or version, combine
  into a series total, or inherit through `representativeEdition`. Preserve
  `appliesToPart` / P518 StoryArc semantics.
- Preserve the reported value and precision. Never estimate words from characters, time,
  pages or title length. Only an explicitly reported or measured zero counts as zero.
  Keep absent, withheld, unavailable or unmeasured values unknown. For unversioned
  sources use `record_revision: unversioned` and the source’s actual SHA-256 digest.
  Do not guess a date or revision.

### Verify the next measurement release

The [association contract](../../../services/kernel/src/semantic/measured-text-contract.md)
specifies multivalued `schema:wordCount` and a distinct `rezics:characterCount` for a
**future release**. Both use the same exact count contract. No external exact mapping
has been adopted for character counts. Keep each selected candidate, its qualifiers
and its references together. For example, English v1 with 1,000,000 words and Japanese
v2 with 1,000,001 can coexist. Never take the latest, maximum or sum by default,
or borrow one candidate’s qualifiers for another. Preserve older scalar facts and
their original release bytes.

Check all existing anime uses of `workFormat`, all eight locales, full package acceptance
and [matching release pins](../README.md#change-and-verify-a-definition). Prove that
native adoption resolves the same IDs on replay. Confirm that characters alone cannot
match words, novel alone cannot match light novel and private or withheld tags cannot
produce a public classification. Confirm the language, text and holder of each count.

A reviewed mapping, a released property, native adoption receipts, a working converter,
adopted measurements, complete projection and indexed execution require separate evidence.
Verify the exact producer signature and trusted admission with the responsible owners
before claiming support. No rule here grants permission to fetch or upload text.

The [shared filtered-list matrix](../../../docs/filtered-lists.md#shared-acceptance-matrix)
requires these predicates separately and together in public Zones/Collections and
a personal library without and with state, including mounted Zones and configured TypeLists.
Check every consumer case, including privacy, preparation, projection, query compilation
and growth. A filter that parses still needs those checks.

## Recipe diet and cooking time

The [Recipe schema](../catalogue/recipe.yaml) admits `schema:suitableForDiet`.
For vegetarian suitability use a reviewed native VegetarianDiet Concept explicitly
corresponding to `https://schema.org/VegetarianDiet`. Resolve or create it and record
the real adopted ID. Do not infer suitability from ingredient names, a private label
or an unreviewed Wikidata mapping.

`schema:cookTime` counts nonnegative whole **minutes** of cooking. Exclude preparation
and rest. The fixture placeholder `MINUTE` stands for `wd:Q7727` in filter input.
Use `http://www.wikidata.org/entity/Q7727` for expanded storage. Publication converts
25 minutes to `PT25M` at the Schema.org boundary. No additional duration parser or
Recipe-specific filter branch is needed.

Check vegetarian recipes at 25, 30 and 31 minutes, nonvegetarian and unknown-diet
controls and the difference between your own and another account’s completed cooking.
Unknown time or diet stays unknown. Public reads and filtering cannot borrow private facts.

Use native released-data fixtures, API cases and a capability manifest to establish coverage.
Review and freeze the shared fixture output and
register the actual producer. Commerce owns completed sessions, what “not cooked”
means and how to query an owner’s records. Neither `state != cooked`, public negation
nor private-index inference can answer that question.

## How-to documents

Any `document` property can carry how-to content. Its steps form one top-level
`orderedList`, starting at 1. Each `listItem` is one step, in document order.
Use the `blocks` profile when a step contains extensions. A duration is an
`extensionInline` with definition `http://schema.org/timeRequired`, version `1`,
an ISO 8601 duration string as its `payload` (for example `"PT30M"`), and readable
`fallback` text (for example `"30 minutes"`). A tip is an `extensionBlock` with
definition `http://schema.org/HowToTip`, version `1`, an empty object payload,
and the tip text as `fallback`. These are document components, not statement
qualifiers. Content owns their representation. Semantic stores a document reference.

The bulk `summary` field group accepts any catalogue property with datatype
`document`, including instructions, with the same rights and source evidence.
Single-subject writes use `{ document, licence, language }` for those properties.
Both routes accept Text and Blocks snapshots. Existing content restrictions on
image and media nodes still apply to these field writes.

Recipes declare structured materials through the general `wdt:P186` relation.
Each target has its own slot. `schema:position` orders the list. `wdt:P1114`
qualifies it with an exact quantity, `rezics:note` with preparation wording and
`rezics:listSection` with a section heading. An unresolved object uses `somevalue`
with `wdt:P1932` preserving its source wording and `schema:sameAs` when an external
IRI is known. Without an IRI, it uses the single property-level slot.
The food type uses Wikidata's [food item, Q2095](https://www.wikidata.org/wiki/Q2095)
as its class URI, verified against that item's English label and definition.

A page uses the structured materials list whenever `wdt:P186` statements exist.
Otherwise `schema:recipeIngredient` preserves unstructured source wording.
`schema:recipeYield` gives the base servings. Clients multiply the structured
amount and any bounds by `servings / recipeYield` with decimal arithmetic. The
API returns amounts exactly as stored and never rounds or scales them.

## Statement disclosure

The slot annotation `disclosure: sourceOrConsent` determines who can make a statement.
Omit it for ordinary rules. Reject any other value.

- A reference makes the statement eligible for ordinary public review.
- Without a reference, only the account linked to the target agent can state the fact.
  It stays private until that account discloses it.

`rezics:penNameOf` links a person or organization representing a pen name or collective
name to each person or organization behind it. Its inverse is `rezics:penNames`,
labelled “pen names”. Keep the named agent’s own credits. Each core presentation locale
supplies the property label, inverse label and `propertyDescriptions` entry.
Optional descriptions compile to `properties[curie].descriptions` under the same locale,
length and duplicate rules as [Type descriptions](presentation.md#type-interface-words-and-descriptions).

### Statement disclosure cost

Validation and compilation traverse the existing bounded property and presentation collections.
The optional enum and localized descriptions add no lookup or data-dependent traversal to
definition reads. [Disclosure tests](../test/disclosure.test.ts) cover valid and invalid release
values, compiler annotations, localized descriptions and unsourced input. Kernel’s
[private-statement growth check](../../../services/kernel/test/semantic/growth-private-statements.test.ts)
checks that public inverse rows stay flat with 64, 512 and 4,096 private pen-name links,
with one warm-up per scale.

## Reviewed classification correspondence

Use `skos:closeMatch` to relate two distinct source and canonical Concepts. It has
eight locale labels and inverse display data. It grants no equivalence, merge or
filter expansion. Keep `schema:sameAs` external identity and exact mapping distinct.

[The seed inventory](../src/reviewed-vocabulary.json) carries citations and metadata
rights. The [public vocabulary entry](../src/reviewed-vocabulary.ts) exports immutable
`reviewed-vocabulary@2` through `@rezics/definitions/reviewed-vocabulary`. Importer
consumes that entry through its vocabulary port. A seed supplies neither a native ID
nor permission to publish.

| Scheme | Reviewed members |
| --- | --- |
| `https://rezics.com/schemes/bangumi/public-tags` and `https://rezics.com/schemes/media-genres` | Source and canonical harem Concepts, kept distinct |
| `https://vndb.org/development-status` | Codes 0, 1 and 2 |
| `https://rezics.com/schemes/vndb/release-types` | Complete, partial and trial. The importer publishes no scheme URI for `releases_vn.rtype`, so this platform URI is the reversible binding for native adoption. |
| `https://rezics.com/schemes/bangumi/episode-types` | Codes 0–6 |
| `https://rezics.com/schemes/vndb/character-traits` | i23 and i30 |
| `https://rezics.com/schemes/vndb/public-tags/cont` | g105 and g249 |
| `https://rezics.com/schemes/bangumi/genres` | Science adventure |
| `https://rezics.com/schemes/chapter-kind` | Main, extra, prologue, epilogue and appendix |

The six VNDB trait and tag entries including their schemes carry ODbL-1.0 metadata
and cite the VNDB dictionary. Seeds use `schema:url` for importer bindings and
`schema:sameAs` for identity correspondence. Keep unreviewed provider codes out
of the published inventory.
