# Geo

## Outcome

An explicitly admitted person can discover places on the same map and list, find a real city and venue by name
or location, and navigate to existing Subjects. A contributor can submit sourced locations. An operator can accept,
correct and retire them. People can use admitted spatial annotations, saved queries and area subscriptions.

## Done when

- Earth queries support containment, viewport, radius, intersection, batch read and bounded clusters. Search,
  Zone and Collection paths correlate the spatial predicate with native membership before paging.
- A real city and venue exercise source intake, explicit Subject linking, acceptance, Kernel HTTP, typed
  client, Zone, map/list and existing Subject navigation. Native grant and resource revocations remove
  previously accessible data across each surface.
- Corrections, replay, stale projections, merge, split, retirement and unavailable sources preserve native
  identity, current selection and disclosure.
- Private and non-Earth anchors, subscriptions, tiles and cache reads are proved under native Access.

## Scope

Deliver the [Geo contract](../capabilities/places/geo.md) behind independently granted platform groups. This area targets development
source and managed acceptance. [Public scope](../products/scope.md) owns activation.

## Ownership

Geo integration owns the shared contract, gate, Kernel API, generated client and shared composition. Core owns
the query store and transport. Gazetteer owns imports and name/address lookup. Assigned owners provide basemaps,
Web discovery and detail, Search/Zone/Collection composition, spatial annotations and area events. Semantic,
Accounts and Content retain their existing identity, lifecycle and disclosure contracts.

## Dependencies

[Semantic catalogue](semantic.md), [Accounts and platform gates](accounts.md), [Search and composition](search.md),
[Imports](imports.md), [Web](web.md) and [Content](content.md).

## Acceptance

Geo integration owns the integrated revision and native admission witness. Compare plain and granted accounts,
separate import and management grants, delegated principal scopes and revocation through API, discovery, OpenAPI,
Zone, layers and cache using the same city/venue data. Core verifies the antimeridian, poles, invalid shapes, exact
rank, replay and bounded work. Gazetteer verifies ambiguous names, citations and source corrections. Web and
basemaps verify desktop, mobile, text fallback and layer clearing. Spatial and events verify frame separation,
native target disclosure and delivery-time rechecks. Record evidence on its tested revision.

### Integrated location witness

[The native journey](../../services/kernel/test/geo/platform-journey.test.ts) takes the pinned Wikidata records for
Hachiōji and Tokyo Dome through proposal, adoption, the real Geo Work consumer, PostGIS HTTP transport, SDK lookup,
Zone lists, Subject access and clustering. It asserts separate import and management admission, native Subject
disclosure loss while the geometry is still projected, and denial of an old cursor, batch and cluster after the
direct account grant is revoked. It checks viewer-specific OpenAPI discovery and private no-store responses.

Use a migrated isolated Kernel test database (`DATABASE_URL`), its managed Search test endpoint
(`OPENSEARCH_URL`) and a separate PostgreSQL test template on a PostGIS-capable server (`GEO_TEST_DATABASE_URL`).
The test clones the templates it needs and provisions its own Geo loopback server and native Work consumer.
Run `bun test test/geo/platform-journey.test.ts` from `services/kernel` in that prepared environment.
A result with the journey skipped does not prove this outcome.

Qualify static and dynamic map delivery with the [managed basemap and dynamic layer walk](../../tools/geo-basemap/README.md).
Record the exact revision, grants and observed map/list selection before and after revocation. Verify that a
late protected response cannot restore an overlay, and that the independent licensed basemap continues to serve
its versioned asset. Record the scoped cluster journey and production OpenAPI declaration generation separately.

## External conditions

Use rights-reviewed real location fixtures and basemaps. Use isolated or managed database and browser
acceptance. Development increments stay closed by default.
