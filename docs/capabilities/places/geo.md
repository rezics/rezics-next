# Geo

Geo attaches an accepted location to a native Subject. Semantic owns Subject identity, canonical names,
administrative relationships, and publication. Geo owns geometry selection and spatial predicates. An accepted
administrative relationship and a geometric containment result are different facts. A venue within a city remains a
separate Subject. Search, Zones, and Collections retain their own membership, ordering, and disclosure.

## Location identity and currentness

An accepted location version has one immutable Geo UUID. It records the native Subject ID, source citation,
observation time, validity interval, uncertainty, geometry, disclosure policy, and acceptance. Provider keys qualify
citations. Import submits a candidate. Acceptance verifies the current native Subject and source binding, then
changes the current selection. The same command key and content replay the decision. A reused key with different
content conflicts. Corrections create a new version and preserve pinned references. Retirement, Subject merge,
split, erasure, and invalidated source bindings fence the old selection. Geometry cannot follow a redirect automatically.

The query projection consumes selections and invalidations with a positive per-Subject monotone revision. It
retains a retirement fence and rejects older events. Identical retries are harmless. Projection output is candidate
data. Kernel verifies the current selection, exact Subject and applicable disclosure before output. If currentness
cannot be verified, the read fails unavailable.

## Coordinate spaces

Earth uses two-dimensional [RFC 7946](https://www.rfc-editor.org/rfc/rfc7946) geometry in CRS84 order
`[longitude, latitude]`, bounded by ±180 and ±90 degrees. Positions use finite numbers. Geometry crossing the
antimeridian is split at ±180. Earth distances use meters on the WGS 84 spheroid. Distance is to the accepted
geometry. Containment includes its boundary. A separate representative point can assist rendering. The source
supplies `accuracyMeters` or an explicit unknown, independently of coordinate digit count. Directions use an
admitted display location and require a user action before navigation.

Other spaces use an explicit space, immutable frame revision, and applicable instance epoch. The frame declares
axes, origin, dimension, units and transform semantics. Equal coordinates across frames identify different
positions. An unevidenced reset, restore or transform leaves the pinned anchor unresolved. Earth queries exclude
non-Earth frames. Spatial annotation bindings pin the exact native content revision and anchor meaning. Map and
text views navigate to the same content and discussions and apply their native Access. Device location is ephemeral
and opt-in. The [spatial annotation contract](geo-spatial-annotations.md) owns native frame and binding
operations.

## Earth API

Read operations use the [shared contract](../../../packages/geo/src/index.ts).

| Endpoint                          | Input                                                          | Output         |
| --------------------------------- | -------------------------------------------------------------- | -------------- |
| `POST /v1/geo/query`              | `window`, optional `mode`, `zoom`, `limit` and opaque `cursor` | `{items,next}` |
| `POST /v1/geo/locations:batchGet` | `{subjectIds}`                                                 | `{locations}`  |

A viewport uses `{kind:"viewport",bbox:[west,south,east,north]}`. West greater than east crosses the
antimeridian. Radius uses `{kind:"radius",center,radiusMeters}` with a radius from 1 through 100,000 meters.
Containment uses `{kind:"contains",point}`. Intersection uses `{kind:"intersects",geometry}` with a
Polygon or MultiPolygon. Inputs have explicit coordinate and vertex limits. The default page limit is 50 and
the maximum is 100. Features are ordered by Subject ID, or by distance and Subject ID for radius. A batch
accepts up to 100 IDs and returns admitted locations once per Subject in request order. Viewport and cluster
membership use the same projected representative point. Missing, retired, stale and
hidden locations are omitted.

A feature carries `{kind:"feature",location,distanceMeters?}`. Location carries `subjectId`, `versionId`,
`space:"earth"`, `geometry`, and `accuracyMeters`. Kernel derives `subject: {label,type}` from the native Subject summary when
publishing location results. Existing Subject routes own links and full presentation. Provenance details use separate source disclosure. Cluster mode requires a viewport and zoom.
Clusters carry `{kind:"cluster",cellId,center,count}`. Cell identity is specific to the clustering profile and
zoom. Membership, clusters, counts, returned distances and pagination use only currently disclosed geometry.
Results never include raw candidate positions or counts. A cursor pins the normalized query, viewer, projection
and sort position. Resume rechecks native permission and currentness. A radius feature read can return a sealed continuation after eight batches of up to 100
candidates. This promises another scan, even on an empty page. It makes no claim about additional
readable places. Each step verifies the projection, disclosure and account before returning. Other
modes fail unavailable when bounded candidate work cannot prove a disclosure-safe result.

Zone, Search and Collection composition correlate the spatial predicate with native candidates before
pagination and aggregation. An owner can pass a bounded, currently admitted Subject cohort to Geo. The same
normalized selection serves map and list. Native membership, rank and continuation still apply.

Scoped Search and authored Zone maps request cells by adding `geoClusters` with a `viewport`, integer `zoom`
and optional cell `limit` and `cursor` to `POST /v1/subjects:search` or `POST /v1/zones/{id}:readPage`.
Search takes the original `geo` criterion and its native filter, text, sort, language and spoiler operands.
Zone takes the authored page route and the quoted revision of the current Zone in `If-Match`.
A changed Zone revision returns 412. Search and Zone keep separate opaque cell continuations.

The aggregate uses the complete current native list membership and exact Geo versions. The initial profile
proves membership to the end of the list within 100 selected Subjects. It clips cells to the requested map
viewport after membership is established. After proving a 101st currently readable member, a fresh request
returns `422 geo_cohort_limit` with `retryable: false` and only the problem fields. A cohort whose membership
is still being established returns `503 index_not_ready` with retry advice.
A stale continuation returns 409. Success and problem responses retain private no-store.

## Exposure and cache

Global Context groups `geo_read`, `geo_import` and `geo_manage` each require a current direct identity grant
to the acting account and, for delegated calls, the principal. Platform-wide opening, wildcard and broad grants
cannot admit them. Their base client scopes are `geo:read`, `geo:import` and `geo:manage`. The groups
are independent. Each operation still needs its exact scope and native resource authority. Route admission,
internal consumers, Zone and notifications apply the same current native gate. Discovery and OpenAPI use mounted
operations. Disclosure and queued delivery repeat current checks before emitting data.

Geo-specific responses, including errors, use `Cache-Control: private, no-store`. Clients partition in-memory
state by identity and clear it after denial, identity change or grant revocation. An active request cannot repopulate
a cleared layer after such a change. Dynamic tiles, snapshots and subscription events inherit native source
disclosure and the current gate. Licensed, version-addressed basemap assets independent of REZICS locations and
users may use shared immutable caching. The basemap owner maintains its active manifest and attribution.

The local Kernel HTTP and work processes share a private Geo service origin and credential through
`KERNEL_GEO_SERVICE_URL` and `KERNEL_GEO_SERVICE_TOKEN`. Keep credentials in the local vault. The query
service hosts its own [PostGIS projection](../../../services/geo/README.md). The Kernel worker replays the current
Gazetteer head on every committed change and sends an idempotent versioned select or retirement. A missing
transport rejects Geo reads and mutations. Durable projection work retains failed delivery for recovery.
The [basemap tools](../../../tools/geo-basemap/README.md) own versioned regional archive delivery.

Operators need their applicable native Global Context action in addition to the direct platform gate and
matching client scope. Governance can delegate those native actions through the ordinary grant interface.

Directory and geometry acceptance use separate cited claims. The [Gazetteer owner contract](../../../services/kernel/src/geo/gazetteer/README.md)
covers Wikidata place points and licensed Japanese MLIT administrative boundaries. Search and area subscriptions
resolve exact selected geometry and native parent claims through the same current selection reader.

Geo is closed by default. [Public scope](../../products/scope.md) owns production exposure. The [Geo area](../../areas/geo.md)
records cross-owner acceptance.
