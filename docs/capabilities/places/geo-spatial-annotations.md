# Spatial annotations

A spatial annotation attaches an exact published Post revision or discussion opening to an exact Anchor and Frame.
The native Post and Thread retain the text, moderation, and discussion. Open the annotation in the ordinary Web
list at `/geo/annotations` to read its location description and follow the original revision or discussion link.
The list accepts a Frame ID or a Post ID. Use the Discussion opening filter with the opening Post's ID.

The Web list keeps the lookup beside its results. Changing the lookup kind clears the draft ID. Submitting a
lookup starts at the first page. Continuation and restart links keep the applied lookup. Each row pairs the
Frame scope and coordinate space with the location description and separate revision and discussion links.
On a phone these actions wrap beneath the text. A denial removes the lookup, rows and continuation together.

## Coordinates and scope

- Earth Frames use two-dimensional OGC CRS84 and longitude followed by latitude. Geometry uses degrees and
  uncertainty uses metres. A numeric uncertainty is explicit, including zero. Null records unknown uncertainty.
- Cartesian Frames declare space and epoch IDs, a frame-relative axis order, two or three dimensions, and a unit.
  Equal coordinate values can refer to separate Frames, spaces or epochs. The platform applies no inferred
  transforms. An epoch change and an explicit pin give a new interpretation while preserving old pins.
- Selectors support points, paths, areas, and their homogeneous multi variants. Three-dimensional Cartesian
  selectors support positions and paths. Area selectors use two dimensions. Earth geometries that cross the
  antimeridian use cut multipart parts. Each selector admits up to 512 positions and optional validity bounds.
  Validity describes when coordinates apply; the list preserves that description when reading older evidence.
- Public Frames are Earth Frames owned by the acting Account and require an independently readable anonymous
  source. Private Frames require the direct owning Account. Realm Frames require the current native Realm read
  decision and a source in the same Realm. Every displayed binding also passes the ordinary current source
  disclosure for the viewer and the exact retained revision. All annotation reads and writes require explicit
  platform `geo_read` admission. Annotation candidates stay outside Earth Subject, map tile and proximity indexes.

## Versioning and API

Frame, Anchor and binding commands return stable IDs and immutable versions. A Frame has one lifetime scope and
coordinate space. Each Anchor keeps its Frame lineage, and each binding keeps its Anchor and source lineages.
Revisions can explicitly select another exact version within the same lineage. Creation or revision of a binding
requires the adopted source head and native Post revision authority. An existing binding keeps its original Post
revision when a Post receives a new head. A hidden, removed or unreadable source suppresses the whole item.
Account writes require native self-update authority. Realm writes require native Realm management and continuity.

- Web accepts a link to a Post, a revision or a filtered annotation page, as well as exact references.
  A discussion opening requires the first Post. A thread link without a selected Post cannot identify it.
  Source titles come only from the visible annotation page.
- List through `GET /v1/geo/annotations` with `frameId`, or with `sourceKind` and `postId`. The limit
  defaults to 10 and is at most 20. The signed cursor is bound to the viewer and filter, and follows a disclosed
  item only. Capacity is 64 live bindings per Frame and per exact source key.
- Read an exact retained binding through `GET /v1/geo/annotations/{id}?versionId=...`. Omitting
  `versionId` reads the current binding. Both forms keep the same current source and Frame disclosure checks.
- Create at `POST /v1/geo/annotation-frames`, `POST /v1/geo/annotation-anchors` and
  `POST /v1/geo/annotations`. Revise with `PATCH` on the matching ID path and supply the expected head
  `versionId`. Retire with `DELETE` on that path and pass `versionId` in the query. Commands use the
  native idempotency key. Retiring a Frame or Anchor removes associated bindings from disclosure. Tombstones
  keep lineage and prevent reuse. A scope manager can retire a binding whose source has become unavailable.

The PostgreSQL tables are in the `geo_spatial` schema. Public API and Web responses are private and no-store.
Production opening, game adapter assurance, and any Earth sensitive-location rollout belong to the platform Geo
decision. This capability supplies no device position, overlays or GeoSPARQL operations.

## Acceptance

Use the mounted annotation operations with explicitly granted Accounts and native published Content. Verify that
equal numbers in independent Frames stay distinct, mixed dimensions and invalid selectors fail, and text preserves
uncertainty. Revise the Frame, Anchor and Post, then follow both the historical binding and its exact text link.
Protect or remove the source, revoke the platform grant, and retire an Anchor or Frame. Repeat the direct and list
reads and check that the former item and its continuation do not disclose protected references.

Focused fixtures are under `services/kernel/test/geo/spatial-*.test.ts`.
