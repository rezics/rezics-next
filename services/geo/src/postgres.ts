import type { SQL } from 'bun';
import { GeoInputError, GeoProjectionChangedError, GeoQueryUnavailableError } from './contract';
import type {
  GeoCandidate,
  GeoCluster,
  GeoGeometry,
  GeoLocation,
  GeoPort,
  GeoProjectionChange,
  GeoProjectionMarker,
  GeoProjectionObservation,
} from './contract';
import { clusterCursor, featureCursor } from './cursor';
import {
  parseChanges,
  parseEvaluation,
  parseInvalidation,
  parseMarker,
  parseQuery,
  parseScope,
  parseSelection,
} from './input';
import type { ValidQuery } from './input';
import { invalidateGeoLocation, selectGeoLocation } from './projection';
import { windowSql } from './windows';

const MAX_SCOPE = 10_000;
const MAX_UNSCOPED_RADIUS = 5_000;
const MAX_BATCH = 100;
const FEATURE_PAGE_BYTES = 512 * 1_024;
const MARKER_MAX_AGE_MS = 15 * 60 * 1_000;

type Scope = ReturnType<typeof parseScope>;
type LocationRow = { subject_id: string; version_id: string; geometry: GeoGeometry; accuracy_meters: number | null };
type FeatureRow = LocationRow & { distance: number | null };
type ClusterRow = { x: number; y: number; count: number };

export async function initializeGeoDatabase(db: SQL): Promise<void> {
  const schema = await Bun.file(new URL('../db/schema.sql', import.meta.url)).text();
  await db.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(hashtextextended('geo-schema', 0))`;
    await tx.unsafe(schema).simple();
  });
}

async function boundedRead<T>(db: SQL, read: (tx: SQL) => Promise<T>): Promise<T> {
  try {
    return await db.begin('isolation level repeatable read read only', async (tx) => {
      await tx`SET LOCAL statement_timeout = '3s'`;
      return read(tx);
    });
  } catch (error) {
    if (error instanceof Error && 'errno' in error && error.errno === '57014') {
      throw new GeoQueryUnavailableError('Geo query exceeded its spatial work budget.');
    }
    throw error;
  }
}

async function currentMarker(tx: SQL, previous?: GeoProjectionMarker): Promise<GeoProjectionMarker> {
  const observedAt = tx`date_trunc('milliseconds', transaction_timestamp())`;
  // A generation fences writes. These indexed ranges also fence time-driven changes.
  const validityChanged =
    previous === undefined
      ? tx`FALSE`
      : tx`EXISTS (
        SELECT 1 FROM geo.location
        WHERE valid_from > ${previous.asOf}::timestamptz AND valid_from <= ${observedAt}
      ) OR EXISTS (
        SELECT 1 FROM geo.location
        WHERE valid_until > ${previous.asOf}::timestamptz AND valid_until <= ${observedAt}
      )`;
  const [state] = await tx<{ generation: string; as_of: Date; validity_changed: boolean }[]>`
    SELECT generation::text, ${observedAt} AS as_of, (${validityChanged}) AS validity_changed
    FROM geo.projection_state WHERE singleton
  `;
  if (!state) throw new Error('Geo projection state is missing.');
  if (!previous) return { generation: state.generation, asOf: state.as_of.toISOString() };
  const ageMs = state.as_of.getTime() - Date.parse(previous.asOf);
  if (state.generation !== previous.generation || state.validity_changed || ageMs < 0 || ageMs >= MARKER_MAX_AGE_MS) {
    throw new GeoProjectionChangedError('Geo projection changed or its observation expired.');
  }
  return previous;
}

async function observeProjection(tx: SQL): Promise<GeoProjectionObservation> {
  // Use the same cutoff as marker verification. The existing validity indexes
  // provide one bounded backward seek each, and formatting in SQL preserves microseconds.
  const observedAt = tx`date_trunc('milliseconds', transaction_timestamp())`;
  const [state] = await tx<{ generation: string; as_of: Date; validity_boundary: string | null }[]>`
    SELECT generation::text, ${observedAt} AS as_of,
      EXTRACT(EPOCH FROM GREATEST(
          (SELECT valid_from FROM geo.location
           WHERE valid_from <= ${observedAt}
           ORDER BY valid_from DESC LIMIT 1),
          (SELECT valid_until FROM geo.location
           WHERE valid_until <= ${observedAt}
           ORDER BY valid_until DESC LIMIT 1)
      ))::text AS validity_boundary
    FROM geo.projection_state WHERE singleton
  `;
  if (!state) throw new Error('Geo projection state is missing.');
  return {
    generation: state.generation,
    asOf: state.as_of.toISOString(),
    validityBoundary: state.validity_boundary,
  };
}

function active(tx: SQL, asOf: string) {
  return tx`(location.valid_from IS NULL OR location.valid_from <= ${asOf}::timestamptz)
    AND (location.valid_until IS NULL OR location.valid_until > ${asOf}::timestamptz)`;
}

function approved(tx: SQL, scope: Scope | null) {
  if (scope === null) return tx`TRUE`;
  const subjects = scope.versions?.map(({ subject_id }) => subject_id) ?? scope.subjectIds;
  // Validated UUIDs bind as one array parameter so PostgreSQL can price exact primary-key points.
  const points = tx`location.subject_id = ANY(${`{${subjects.join(',')}}`}::uuid[])`;
  if (scope.versions !== null)
    return tx`${points} AND (location.subject_id, location.version_id) IN (
    SELECT subject_id, version_id FROM jsonb_to_recordset(${JSON.stringify(scope.versions)}::text::jsonb)
      AS versions(subject_id uuid, version_id uuid)
  )`;
  return points;
}

function formatLocation(row: LocationRow): GeoLocation {
  return {
    subjectId: row.subject_id,
    versionId: row.version_id,
    space: 'earth',
    geometry: row.geometry,
    accuracyMeters: row.accuracy_meters,
  };
}

async function features(tx: SQL, query: ValidQuery, asOf: string, scope: Scope | null) {
  const cursor = featureCursor(query);
  const after = cursor.decode();
  const { predicate, distance } = await windowSql(tx, query.window);
  if (scope === null && query.window.kind === 'radius') {
    // Probe without sorting. The repeatable-read snapshot covers both the probe and the exact page.
    const [overflow] = await tx`
      SELECT 1 FROM geo.location WHERE ${active(tx, asOf)} AND ${predicate}
      LIMIT 1 OFFSET ${MAX_UNSCOPED_RADIUS}
    `;
    if (overflow) throw new GeoQueryUnavailableError('Geo radius exceeds its candidate budget.');
  }
  const seek =
    after === null
      ? tx`TRUE`
      : after.distance === null
        ? tx`subject_id > ${after.subjectId}::uuid`
        : tx`(distance, subject_id) > (${after.distance}::float8, ${after.subjectId}::uuid)`;

  const scopedRadius = scope !== null && query.window.kind === 'radius';
  const admitted = tx`${approved(tx, scope)} AND ${active(tx, asOf)}`;
  // An exact admitted radius prices only the caller's Subject scope even in a dense cell.
  const scoped = scopedRadius
    ? tx`scoped AS MATERIALIZED (
        SELECT subject_id, version_id, shape, accuracy_meters FROM geo.location WHERE ${admitted}
      ),`
    : tx``;
  const matches = scopedRadius
    ? tx`FROM scoped AS location WHERE ${predicate}`
    : tx`FROM geo.location WHERE ${admitted} AND ${predicate}`;
  const rows = await tx<FeatureRow[]>`
    WITH ${scoped} matched AS (
      SELECT subject_id, version_id, shape, accuracy_meters, ${distance} AS distance
      ${matches}
    ), page AS (
      SELECT * FROM matched WHERE ${seek} ORDER BY distance, subject_id LIMIT ${query.limit + 1}
    )
    SELECT subject_id, version_id, accuracy_meters, distance,
      public.ST_AsGeoJSON(shape, 17, 0)::json AS geometry
    FROM page ORDER BY distance, subject_id
  `;

  const items: GeoCandidate[] = [];
  let bytes = 0;
  for (const row of rows.slice(0, query.limit)) {
    const candidate: GeoCandidate = {
      kind: 'feature',
      location: formatLocation(row),
      cursor: cursor.encode({ subjectId: row.subject_id, distance: row.distance }),
      ...(row.distance === null ? {} : { distanceMeters: row.distance }),
    };
    bytes += Buffer.byteLength(JSON.stringify(candidate));
    if (items.length > 0 && bytes > FEATURE_PAGE_BYTES) break;
    items.push(candidate);
  }
  const next = rows.length > items.length ? items.at(-1)!.cursor : null;
  return { items, next };
}

async function clusters(tx: SQL, query: ValidQuery, asOf: string, scope: Scope) {
  if (query.zoom === null) throw new GeoInputError('Clusters require a zoom.');
  const zoom = query.zoom;
  const cells = 2 ** zoom;
  const cursor = clusterCursor(query, cells);
  const after = cursor.decode();
  const { predicate } = await windowSql(tx, query.window);
  const seek = after === null ? tx`TRUE` : tx`(y, x) > (${after.y}::int, ${after.x}::int)`;

  const rows = await tx<ClusterRow[]>`
    WITH assigned AS (
      SELECT
        CASE WHEN public.ST_X(point) = 180 THEN 0
          ELSE least(${cells - 1}::int, floor((public.ST_X(point) + 180) / 360 * ${cells}::int)::int)
        END AS x,
        least(${cells - 1}::int, floor((public.ST_Y(point) + 90) / 180 * ${cells}::int)::int) AS y
      FROM geo.location
      WHERE ${approved(tx, scope)} AND ${active(tx, asOf)} AND ${predicate}
    )
    SELECT x, y, count(*)::int AS count FROM assigned WHERE ${seek}
    GROUP BY x, y ORDER BY y, x LIMIT ${query.limit + 1}
  `;
  const page = rows.slice(0, query.limit);
  const items: GeoCluster[] = page.map(({ x, y, count }) => ({
    kind: 'cluster',
    cellId: `${zoom}/${x}/${y}`,
    center: [((x + 0.5) * 360) / cells - 180, ((y + 0.5) * 180) / cells - 90],
    count,
  }));
  return { items, next: rows.length > page.length ? cursor.encode(page.at(-1)!) : null };
}

export function createPostgresGeoPort(db: SQL): GeoPort {
  return {
    async query(input, inputScope) {
      const query = parseQuery(input);
      const scope = parseScope(inputScope, MAX_SCOPE);
      return boundedRead(db, async (tx) => {
        const { asOf } = await currentMarker(tx);
        if (query.mode === 'clusters') return clusters(tx, query, asOf, scope);
        const { items, next } = await features(tx, query, asOf, scope);
        return { items: items.map(({ cursor: _, ...item }) => item), next };
      });
    },

    async candidates(input, previous) {
      const query = parseQuery(input);
      if (query.mode !== 'features') throw new GeoInputError('Candidate scans require feature mode.');
      const expected = previous === undefined ? undefined : parseMarker(previous);
      return boundedRead(db, async (tx) => {
        const marker = await currentMarker(tx, expected);
        const page = await features(tx, query, marker.asOf, null);
        return { ...page, marker };
      });
    },

    async evaluate(input) {
      const { window, location } = parseEvaluation(input);
      return boundedRead(db, async (tx) => {
        const { predicate } = await windowSql(tx, window, false);
        const [row] = await tx<{ matches: boolean }[]>`
          WITH parsed AS MATERIALIZED (
            SELECT public.ST_SetSRID(public.ST_GeomFromGeoJSON(${JSON.stringify(location.geometry)}::text), 4326) AS shape
          ), location AS MATERIALIZED (
            SELECT shape, public.ST_PointOnSurface(shape) AS point
            FROM parsed WHERE NOT public.ST_IsEmpty(shape) AND public.ST_IsValid(shape, 0)
          )
          SELECT ${predicate} AS matches FROM location
        `;
        if (!row) throw new GeoInputError('Geometry is empty or topologically invalid.');
        return row;
      });
    },

    observeProjection: () => boundedRead(db, observeProjection),

    async verifyProjection(marker) {
      const expected = parseMarker(marker);
      await boundedRead(db, (tx) => currentMarker(tx, expected));
    },

    async readMany(input) {
      const scope = parseScope(input, MAX_BATCH);
      if (scope.subjectIds.length === 0) return { locations: [] };
      return boundedRead(db, async (tx) => {
        const { asOf } = await currentMarker(tx);
        const rows = await tx<LocationRow[]>`
          SELECT subject_id, version_id, accuracy_meters, public.ST_AsGeoJSON(shape, 17, 0)::json AS geometry
          FROM geo.location WHERE ${approved(tx, scope)} AND ${active(tx, asOf)}
        `;
        const byId = new Map(rows.map((row) => [row.subject_id, formatLocation(row)]));
        const locations = scope.subjectIds.flatMap((id) => {
          const location = byId.get(id);
          return location ? [location] : [];
        });
        return { locations };
      });
    },

    async changes(input) {
      const { after, limit } = parseChanges(input);
      return boundedRead(db, async (tx) => {
        const rows = await tx<GeoProjectionChange[]>`
          SELECT c.generation::text AS generation, kind, subject_id AS "subjectId",
            previous_version_id AS "previousVersionId", version_id AS "versionId"
          FROM geo.projection_change c WHERE c.generation > ${after}::bigint
          ORDER BY c.generation LIMIT ${limit + 1}
        `;
        const items = rows.slice(0, limit);
        return { items, next: rows.length > items.length ? items.at(-1)!.generation : null };
      });
    },

    select: async (input) => selectGeoLocation(db, parseSelection(input)),
    invalidate: async (input) => invalidateGeoLocation(db, parseInvalidation(input)),
  };
}
