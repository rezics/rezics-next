# Which anime release does a claim describe?

[Current contract](../../../packages/definitions/README.md)

Compare a series, a release of the series and an individual episode before selecting the target for a credit or date. [Definitions](../../../packages/definitions/README.md) owns the released vocabulary.

## Primary vocabulary evidence and rejected fits

The Library of Congress [BIBFRAME model overview, 2016-04-21](https://www.loc.gov/bibframe/docs/bibframe2-model.html)
distinguishes conceptual Work, published-form Instance (publisher, date, format), and individual-copy Item.
The official ontology repository additionally makes MovingImage a Work subtype, so animation is within
its descriptive scope; BIBFRAME is not intrinsically restricted to printed books.
[Pinned vocabulary source](https://github.com/lcnetdev/bibframe-ontology/blob/76753d48e12530eac19ad6091fd6c461eb1bed66/bibframe.rdf)
identifies vocabulary **3.0.1**, version IRI `http://id.loc.gov/ontologies/bibframe-3-0-1/`, issued 2025-12-03,
and CC0-1.0. Inspect the `bf:Instance`, `bf:Item`, `bf:MovingImage`, `bf:instanceOf`, `bf:hasPart` and
`bf:Distribution` elements there. `instanceOf` has Instance domain and Work range; `hasPart` describes
physical/logical inclusion, with suggested use/value Work, Instance, Item or Event. Distribution is a
ProvisionActivity subtype, not the distributed edition itself. These definitions justify the boundary;
they do not migrate native Book identity to a general publication class.

Schema.org sources are the official term definitions and the pinned source listed in the provenance section.
The following comparison concerns semantic fit, not similarity of names:

| Candidate | Decision |
| --- | --- |
| [`schema:Movie`](https://schema.org/Movie), TVSeries, TVSeason, Episode | Retain their native anime creative identities. Schema.org itself allows these types at work/expression granularity (its titleEIDR discussion distinguishes edits); that flexibility does not make the repository's existing Movie work/profile a publication-release witness. An edit identity alone also does not identify its distributed publication. |
| [`wd:Q20631656`](https://www.wikidata.org/wiki/Q20631656) | Wikidata defines software made public. Reject anime reuse; keep actual Game/VN software releases and their current profiles. Wikidata structured data is CC0; this mutable page was inspected on the date above. |
| `bf:Instance` | Standard publication boundary is relevant, but this native IRI is already concrete Book Edition. Reusing it or inheriting Edition would attach Book semantics/profile to anime. Generalizing it would require a separate migration, outside this recommendation. |
| `bf:MovingImage` / `bf:Distribution` | Respectively a Work and distribution activity. Neither is an anime publication class. |
| [`schema:VideoObject`](https://schema.org/VideoObject) / MediaObject | A video file/media encoding can implement playback. It does not establish independently identified publication identity. |
| [`schema:PublicationEvent`](https://schema.org/PublicationEvent) | An event of publication/broadcast/on-demand availability; multiple events may concern a release. Reject as the version itself. |
| [`schema:CreativeWork`](https://schema.org/CreativeWork) / [`exampleOfWork`](https://schema.org/exampleOfWork) | Suitable broad base and realization relation, but neither supplies the missing concrete accepting release type. `exampleOfWork` is also used for derivations, so the class contract must supply the narrower publication meaning. |

The common pattern is separation of intellectual content, its distributed embodiment, individual holding,
and distribution event or encoding. No evaluated source supplies a drop-in native anime-release class
without losing one of the existing boundaries. The local subtype implements that pattern in this
repository's existing definition compiler and generic TypeScript/Bun/PostgreSQL subject API.
