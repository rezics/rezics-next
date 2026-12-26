# Gazetteer

The directory selects licensed geographic observations for existing Semantic Subjects. Country and City
are AdministrativeArea subtypes, and an independent Place can have a localized postal address. Wikidata
feature types, names, aliases, address lines, postal codes and Earth points arrive as cited observations.
The candidate retains the native Source tuple and revision-pinned citation. Its content stays inside the
gated directory and uses the current Semantic Subject and source-fence authorities.

An import submits a candidate on an explicit Subject. A manager independently reads the proposed snapshot
and adopts it against the observed head. A first selection starts a source correspondence. An update reuses
that correspondence and advances its source revision. An equal revision needs the same digest. An unchanged
proposal receipt is safe to retry with its original idempotency key. The manager chooses each retained
immediate parent by source claim and already-adopted parent identity, and can select a cited Earth Point.
A centroid remains a point. The read model distinguishes name, alias, street address and explicit postal
code matches, filters unreadable parents and surfaces ambiguous or bounded results for conscious selection.

A corrected source match needs retirement and an explicit expected previous Subject before reassignment.
Administrative changes create a new immutable version with its own parent claims. Merge retirement follows
an observed native identity redirect. Split retirement records two or more distinct native successors. Their
directory versions require independent adoption. Old versions and the reason for retirement remain available
to internal replay. Ordinary lookup and geometry reads check current native identity, current source fences
and current selection before returning it.

Selection and retirement write the native outbox in their transaction. The relay calls
`projectPlaceSelection`, which rereads the authoritative current head and uses its generation as the Core
projection revision. Out-of-order work can only replay current authority or encounter a newer generation.
The native and projected version IDs are identical. Every renderer that reads Core first verifies its exact
candidate version against the current pin through `readPlaceGeometryPins`.

The address and alias indexes seek a bounded prefix range, with separate keyed paths for postal or parent
scope. A write replaces the bounded current keys and parent-key fanout in the same transaction. Admin
ancestry review follows at most 128 distinct selected ancestors. Lookup discovers at most 100 raw candidates
and returns at most 100 read-authorized records. The native acceptance scenario is in
[`gazetteer-storage.test.ts`](../../../test/geo/gazetteer-storage.test.ts). The importer owns the
[Wikidata acquisition command](../../../../importer/docs/contribution.md#geographic-place-proposals).

## Administrative boundaries

Japanese municipality boundaries can be proposed separately from place metadata. The MLIT National Land
Numerical Information N03 record retains the archive SHA-256, reference date, five-digit `N03_007` code,
and two-dimensional CRS84 Polygon or MultiPolygon. The reviewed Wikidata item needs a current six-digit
`P429` claim with the matching five-digit prefix. The proposed boundary and the chosen name snapshot must
name the same existing native Subject. Core validates topology through its stateless evaluator before the
candidate is recorded. The Gazetteer version pins either a cited point or a cited area.

Selection records the highest adopted MLIT reference date and digest for the exact provider record. The
same selection event drives durable Core projection of either shape. Current reads check the selected
native version and both exact source fences. Historical version reads retain the geometry source and
shape for authorized internal replay. A retired place or one without approved area geometry cannot
activate a fixed administrative-area subscription. A projected geometry alone supplies no permission.

Bunkyō, Tokyo uses full municipality 13105 geometry from the 2026-01-01 MLIT release. The
[fixture notes and attribution](../../../../importer/src/dev-fixtures/geo/fixtures/README.md) record the
coordinate processing and show how to reproduce the fixed data.
