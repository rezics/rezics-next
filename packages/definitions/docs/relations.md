# Relationships, roles and places

A programme credits the same musician on guitar and piano. Name that musician once.
Record two performer credits on the concert, each with its instrument. The venue is a
separate Place. If a novel is set there, its setting can point to the very same Place.
Every statement keeps its own [source](evidence.md#subject-reading-and-citations).

## Shared terms

Start with an identity that can be cited independently. The property names a claim about that
identity. An item-valued property points to another Subject. A qualifier narrows just that one
claim. A reference group says where the evidence came from.

| Question | Write on | Property and value |
| --- | --- | --- |
| Who performed at the concert? | MusicEvent | `schema:performer` → Person or Organization |
| What instrument did they play? | That performer statement | `wdt:P1303` → instrument (`wd:Q34379`) |
| Where did it take place? | Event | `schema:location` → Place, including a MusicVenue |
| Which city contains the venue? | Venue | `schema:containedInPlace` → City |
| Where is the novel set? | Book Work | `wdt:P840` → Place, including a fictional one |
| Which edition was translated? | Edition | `schema:exampleOfWork` → Work, plus its own `schema:translator` credit |

Two sources may disagree. Preserve the exact statement each supports. The released definition sets
the allowed targets, qualifiers and directions. Semantic records [candidates and corrections](../../../docs/capabilities/catalogue/relationships.md#current-relationship-authority).
An [editorial Context](../../../docs/capabilities/catalogue/context.md#realm-context) selects a reading.

### Reuse a Type

A concrete Type is one admissible identity. An abstract base lets a property accept a family of
identities without enumerating all descendants. The compiler emits the declared range in
`targets` and nearest-first ancestors in the actual Type’s `bases`. An exact target or a matching
base qualifies, subject to the [holder’s restrictions](works.md#catalogue-parts) and native checks.
Adding a subtype can expand the real matches without changing the stored range.

`CreativeWork`, `Character` and `CreativeWorkSeries` are abstract anchors. Book Works and
Editions are separate descendants of CreativeWork. FictionalCharacter and Series refine the other
two anchors. The declared range of `schema:exampleOfWork` is `schema:CreativeWork`.
That range alone cannot tell an editor which Work a specific edition embodies.

### Use a Place or Event

`schema:Place` and `schema:Event` are concrete. Use `schema:MusicVenue` or `schema:MusicEvent`
when the evidence identifies the more specific role of that place or event.
`schema:AdministrativeArea` is a Place. Country and City both descend from AdministrativeArea.
A city can be the setting of a work, the location of an event or the market of a
[platform listing](software.md#platforms-and-distribution). Each claim uses a different property.

Choose [one occurrence clock](events.md). Use `wdt:P585` for a date, `schema:startDate`
and `schema:endDate` for a span, or the `rezics:storyWork` statement for fictional chronology.
The [music schema](../catalogue/music.yaml) uses Wikidata’s instrument Type `wd:Q34379`.
There is no released Schema.org MusicInstrument Type. The instrument belongs to the credited
performance, even if the same person routinely plays it elsewhere.

## Choose direction and multiplicity

Define a relation on an item property when it needs explicit direction, order, grouping or
qualifier-based matching. Check the [actual property](../release/rezics.json) for a `relation`
descriptor. An item range alone implies no inverse. For example, an application may explicitly
identify a current release without generating reverse links.

A relation supplies one group and exactly one of a directed inverse CURIE, `inverse: "none"`
or `symmetric: true`. A declared inverse is mapping and display metadata. Do not publish it as
another writable property or alias. Directed inverses need `inverseProperties` labels in the
defining schema’s presentation group. Use optional `acyclic` where cycles would be invalid.
`wdt:P1889` is an example of a symmetric relation.

| Group | Where readers encounter it |
| --- | --- |
| `order`, `derivation`, `world`, `membership`, `association` | Relations, such as a predecessor, adaptation, fictional setting, series or related work |
| `credit` | Staff, cast and the works credited to a person or organization |
| `appearance` | Characters on a work and works where the character appears |
| `classification` | Genre, tag, form and platform, plus links such as a Concept’s scheme or focus |

Store `wdt:P155` on the later work, `wdt:P144`, `rezics:spinOffOf` or `wdt:P8646` on the derived
work, `schema:exampleOfWork` on the edition or qualifying release and `wdt:P179` on the series member.
`wdt:P361`, `schema:isPartOf` and `wdt:P1433` describe the contained identity. Some ordered lists
use an explicit holder-to-part property instead. Follow the [placement table](works.md#catalogue-parts).

### Ordering, filters and repeated roles

A slot groups the candidates for one editorial selection. The display group and `multivalued`
alone cannot identify that slot. In the bundled vocabulary, the
[classification rule](../src/portable.ts) gives each Concept its own slot for `schema:genre`,
`schema:keywords`, a Person’s occupation (`wdt:P106`), Event type (`rezics:eventKind`) and Event topic (`wdt:P921`). A game release’s
[`schema:gamePlatform`](../catalogue/game.yaml) also accepts several Concepts, but an editor
selects the platforms together.

Graph navigation and candidate selection are separate decisions. An [application
release](software.md) has one `rezics:releaseOfSoftware` slot on the release. Replacing
its application retires the previous inverse link. Story Events, Book editions and single-work anime
releases likewise replace one property-wide parent. Pass the original holder Type to
`statementRelationSlot` for `schema:exampleOfWork`. Each represented game on a compilation
has its own `schema:exampleOfWork` slot. Both kinds of link support forward and inverse reads.
Keep [native addresses](../../../services/kernel/src/semantic/docs/relations.md#candidate-slots)
and the [editor’s field selection](../../../apps/web/src/subject/relation-candidates.ts) aligned.

- `relation_order` defaults to `name`. Use `date` for chronology and edition links. Position ordering
  requires an admitted `schema:position` qualifier. Series members use position.
- `relation_filter` can name one or two distinct admitted item qualifiers. A filter selects matching
  statements. Preserve the same-statement requirement across all qualifiers.
- [`relation_facet`](authoring.md#choose-filter-fields) opts a reviewed public relationship into
  Search for each Type that admits the main property. A qualifier keeps its role on the parent
  assertion. For example, filter a concert by `schema:performer` with an instrument qualifier.
- `relation_slot_key` compiles to `relation.slotKey`. This item qualifier distinguishes repeated
  associations to the same target. The general contributor role is `wdt:P3831`. Keep an unknown
  role in its own unqualified slot. Cast and voice credits use `wdt:P453` for the Character.
  Performer credits use the instrument for both filtering and slot identity and sort by name.
  Correcting the guitar credit leaves the piano credit intact. An editable position does not
  identify a placement.

When [a source inventory](../sources/README.md) declares `inverse: true`, put the canonical
`term` on the related Subject with the source Subject as the value. Otherwise the source Subject
holds it. Keep external `mapping` or `wikidata`, meaning and citations in source direction.
An explicit `term` overrides a vocabulary map key. Omitted mappings stay omitted. For reverse
terms without a standard equivalent, use a justified `rezics:` term with all eight labels.
For example, `rezics:spinOffOf` is the canonical reverse of `wdt:P2512`.

## Credit the right person and role

The job property goes on the work, part or release that received the contribution. Its value is
the credited Person or Organization allowed by the exact property.

- Prefer a dedicated job when the holder admits it. The general `schema:contributor` inherited
  from CreativeWork can carry a more detailed role Concept. Book Works can credit illustrators
  and editors. Translation and publication specific to an edition belong on that edition.
- Applications and upstream releases each support authors, developers, maintainers, publishers and
  contributors. A release can also name translators. Keep a credit for one port, episode or release
  on that exact identity.
- TVAnime admits animator `wdt:P6942`, editor `schema:editor` and lyricist `schema:lyricist`
  as separate staff mappings. Games also support lyricist. Preserve cited role, name, ordinal and
  part qualifiers. Position-ordered credits can filter by detailed role `wdt:P3831` and
  applicable part `wdt:P518` where declared.

Keep credited spelling (`wdt:P1932`), order (`schema:position`), detailed role, team
(`schema:affiliation`), language (`schema:inLanguage`), part, start and end dates, spoiler level
and any permitted identifiers on the cited statement. Check the admitted qualifiers for each
property. A contributor’s current employer and a work’s primary language cannot establish those
facts.

### Character and performer are different claims

Use `wdt:P161` for a cast member (Person) or `wdt:P725` for a voice actor (Person or Organization).
The Character portrayed qualifies that credit through `wdt:P453`. An appearance is independently
recorded with `schema:character` as the main property and the Character as its value.

Appearances sort by name and can filter by role or arc. Keep the source ordinal in
`schema:position`, credited name, spoiler level and work-specific age `wdt:P3629` in years
(`wd:Q577`) where supported. The unitless `rezics:spoilerLevel` runs from 0 (none) through
2 (major). Preserve the released enumeration, exact source value and uncertainty of imported
`spoil_gender`. Never infer it.

VNDB’s `chars.main` supplies `rezics:relatedCharacterIdentity`. A main appearance role is a
different fact. Family, partner and rival links target Characters. Leave unknown Bangumi codes
unmapped.

## Compare or classify a work

`rezics:stylisticallyComparableTo` connects a described Book or VideoGame Work to an exemplar for
style, structure, mechanics, tone or experience. It asserts no influence or derivation. It is a
multivalued, directed, name-ordered association without symmetry or an acyclicity requirement.
`rezics:comparedWork` is inverse metadata. Both the slot and its facet follow Book and VideoGame
bases, with the same target union including subtypes. Keep Editions, releases and Concepts separate.
A comparison can disagree with genre and keywords. Core owns the eight forward and inverse labels.
Use ordinary references, citation policy, Context acceptance and adoption. The relation requires
no special citation, Concept, focus bridge or qualifier.

Genres, tags and detailed roles use SKOS Concepts. Create and adopt both a Concept and its scheme
as Subjects. Link them through `skos:inScheme`. Use `foaf:focus` where a Concept stands for
another Subject. Its `schema:Thing` range admits descendants through their `bases`.
[Classification evidence](evidence.md#public-classification-and-genuine-measurements) controls
which source meanings can be selected or compared.

## Vocabulary references

These references establish the shared term choices and any corresponding Wikidata properties.
[Presentation](presentation.md) owns interface wording and descriptions.

### Works and creators

| Term | Source and meaning |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `schema:CreativeWork` | [CreativeWork](https://schema.org/CreativeWork), the shared work anchor |
| `schema:CreativeWorkSeries` | [CreativeWorkSeries](https://schema.org/CreativeWorkSeries), the shared series anchor |
| `wd:Q95074` | [character](https://www.wikidata.org/wiki/Q95074), the concrete fictional character profile |
| `wd:Q7725310` | [series of creative works](https://www.wikidata.org/wiki/Q7725310), the concrete series profile |
| `schema:exampleOfWork` | [exampleOfWork](https://schema.org/exampleOfWork), mapped to [edition or translation of (P629)](https://www.wikidata.org/wiki/Property:P629) |
| `schema:author` | [author](https://schema.org/author), mapped to [author (P50)](https://www.wikidata.org/wiki/Property:P50) |
| `schema:translator` | [translator](https://schema.org/translator), mapped to [translator (P655)](https://www.wikidata.org/wiki/Property:P655) |
| `schema:publisher` | [publisher](https://schema.org/publisher), mapped to [publisher (P123)](https://www.wikidata.org/wiki/Property:P123) |
| `schema:illustrator` | [illustrator](https://schema.org/illustrator), mapped to [illustrator (P110)](https://www.wikidata.org/wiki/Property:P110) |
| `schema:director` | [director](https://schema.org/director), mapped to [director (P57)](https://www.wikidata.org/wiki/Property:P57) |
| `schema:musicBy` | [musicBy](https://schema.org/musicBy), mapped to [composer (P86)](https://www.wikidata.org/wiki/Property:P86) |
| `schema:producer` | [producer](https://schema.org/producer), mapped to [producer (P162)](https://www.wikidata.org/wiki/Property:P162) |
| `schema:productionCompany` | [productionCompany](https://schema.org/productionCompany), mapped to [production company (P272)](https://www.wikidata.org/wiki/Property:P272) |
| `wdt:P58` | [screenwriter](https://www.wikidata.org/wiki/Property:P58) |
| `wdt:P178` | [developer](https://www.wikidata.org/wiki/Property:P178) |
| `wdt:P725` | [voice actor](https://www.wikidata.org/wiki/Property:P725) |
| `schema:contributor` | [contributor](https://schema.org/contributor), mapped to [contributor to the creative work or subject (P767)](https://www.wikidata.org/wiki/Property:P767) |

### Quotations, people and organizations

| Term | Source and meaning |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `schema:Quotation` | [Quotation](https://schema.org/Quotation), an authored quotation of a work |
| `schema:text` | [text](https://schema.org/text), the exact authored quotation document |
| `schema:spokenByCharacter` | [spokenByCharacter](https://schema.org/spokenByCharacter), the fictional speaker |
| `schema:about` | [about](https://schema.org/about), the cited work. A substring match never creates this relationship |
| `schema:creator` | [creator](https://schema.org/creator), a credited person or organization, never the fictional speaker |
| `schema:actor` | [actor](https://schema.org/actor), an optional performing voice. Naming a speaker gives no actor credit. |
| `wdt:P106` | [occupation](https://www.wikidata.org/wiki/Property:P106), a Concept classifying a person |
| `schema:knowsLanguage` | [knowsLanguage](https://schema.org/knowsLanguage), language Concepts known by a person. Proficiency and a work’s language are independent. |
| `wdt:P749` | [parent organization](https://www.wikidata.org/wiki/Property:P749), stored on the child with optional start and end dates |
| `wdt:P1365` | [replaces](https://www.wikidata.org/wiki/Property:P1365), the predecessor organization, independent of successor |
| `wdt:P1366` | [replaced by](https://www.wikidata.org/wiki/Property:P1366), the successor organization, independent of predecessor |

### Roles, classifications and membership

| Term | Source and meaning |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `wdt:P1932` | [object of statement named as](https://www.wikidata.org/wiki/Property:P1932), the name as credited |
| `schema:position` | [position](https://schema.org/position), mapped to [series ordinal (P1545)](https://www.wikidata.org/wiki/Property:P1545) |
| `wdt:P3831` | [object of statement has role](https://www.wikidata.org/wiki/Property:P3831), a detailed role concept |
| `wdt:P453` | [character role](https://www.wikidata.org/wiki/Property:P453), the character portrayed |
| `schema:character` | [character](https://schema.org/character), mapped to [characters (P674)](https://www.wikidata.org/wiki/Property:P674) |
| `rezics:spoilerLevel` | `https://rezics.com/vocab/spoilerLevel`, the custom disclosure quantity described above |
| `skos:Concept` | [Concept](https://www.w3.org/2009/08/skos-reference/skos.html#Concept), a classification concept |
| `skos:ConceptScheme` | [ConceptScheme](https://www.w3.org/2009/08/skos-reference/skos.html#ConceptScheme), a concept scheme |
| `skos:inScheme` | [inScheme](https://www.w3.org/2009/08/skos-reference/skos.html#inScheme), scheme membership |
| `skos:broader` | [broader](https://www.w3.org/2009/08/skos-reference/skos.html#broader), a broader concept |
| `foaf:focus` | [focus](http://xmlns.com/foaf/spec/#term_focus), the subject a concept stands for |
| `schema:genre` | [genre](https://schema.org/genre), mapped to [genre (P136)](https://www.wikidata.org/wiki/Property:P136) |
| `schema:keywords` | [keywords](https://schema.org/keywords), tag concepts |
| `wdt:P179` | [part of the series](https://www.wikidata.org/wiki/Property:P179), membership on the member |
