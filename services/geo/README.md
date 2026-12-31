# Geo service

The [Geo contract](../../docs/capabilities/places/geo.md) owns spatial behavior and disclosure. This service is the Earth query
projection. Native owners retain authoritative Subject identity, acceptance, source disclosure and immutable
historical source geometry.

## Runtime

Provision a dedicated PostgreSQL database with PostGIS in the `public` schema. The current Kernel
`postgres:19.0` image has no PostGIS extension. The independent Geo fixture uses PostgreSQL 19.0 with
PostGIS 3.7.0 from the [PostGIS image](https://github.com/postgis/docker-postgis). The tested Linux amd64 image is
`postgis/postgis:19-3.7@sha256:69f4cb18ec13509d1f0c6888c72000c6326bfd62e35bea636c93076f0c4b4156`.

Apply [db/schema.sql](db/schema.sql) with a provisioning role before starting the service. Reapply it to an
existing Geo database to install the validity indexes. The running role needs read and write access to the
`geo` projection and access to the PostGIS functions. Use a separate database and connection pool from Kernel. Kernel can inject a local `createPostgresGeoPort(db)` or an HTTP
`createHttpGeoPort({ baseUrl, token, timeoutMs })` through the same typed `GeoPort`.
The HTTP client uses one deadline for the request and response body. It defaults to 12 seconds.

Run `bun run services/geo/src/server.ts` with `GEO_DATABASE_URL` and `GEO_SERVICE_TOKEN` supplied through the
deployment environment. It listens at `127.0.0.1:3838` by default. Set `GEO_HOST` and `GEO_PORT` for a different
private address. Build the service image with `docker build -t rezics-geo services/geo`. The
`BUN_IMAGE` build argument selects the runtime. Container networking can bind `GEO_HOST=0.0.0.0` behind
private ingress. Use TLS across hosts. Bearer-authenticated `GET /internal/geo/v1/ready` verifies the extension
and projection state. The JSON operations under `/internal/geo/v1/` accept POST and always use `no-store`.

## Projection and queries

Writes carry the native immutable version UUID and positive per-Subject revision as a decimal bigint string.
Each committed write advances the generation. A retirement deletes the readable row and retains a revision fence.
An identical retry leaves the generation unchanged. An older revision is stale. Reusing a revision or immutable
version for different content conflicts. The same transaction records a change containing the Subject and prior
and new version IDs. Consumers resume `changes` from the last processed generation, including at the end of a page.
The cursor is a decimal string on the wire. Selection and ordering use the numeric generation.
Historical matching uses `evaluate` on exact geometry supplied by the native owner.

Feature and cluster viewports use the same deterministic representative point. Equal-angle cluster cells assign
each point once and use `zoom/x/y` identifiers, ordered by y then x. Radius uses the accepted geometry's WGS84
spheroidal distance and breaks ties by Subject ID. Area coverage and intersection honor boundaries and equate
the two longitude spellings of the antimeridian. The validity interval begins at `validFrom` and ends before
`validUntil`. Missing bounds are open.

An exact query admits up to 10,000 scoped Subjects. Public callers must supply current approved
Subject/version pairs before computing counts or paging the exact cohort. Scoped reads supply the approved
UUIDs as typed primary-key operands and still match each approved version. A scoped radius materializes
the selected current locations before computing exact geography distance. Batch reads admit up to 100
requested Subjects and preserve their order. Internal candidate scans carry a keyset per result. Their generation
and evaluation timestamp pin the traversal for up to 15 minutes. Resuming or verifying a marker fails
if the generation changes or a selected validity interval begins or ends between that timestamp and the
current database time. Kernel checks the exact version and native Subject visibility before disclosing
candidates. A broad radius that exceeds 5,000 matching locations or a read that reaches the spatial SQL timeout
returns `GeoQueryUnavailableError`. A changed or expired observation returns `GeoProjectionChangedError`.

## Focused checks

Set `GEO_TEST_DATABASE_URL` to a disposable PostGIS database with provisioning rights, then run
`bun test services/geo/tests` from the repository root. The HTTP tests exercise the private boundary and can run
without a database. The integration cases cover the antimeridian, poles, boundaries, accepted-shape distance,
invalid input, replay and retirement, authorized aggregate density and PostGIS transport.
