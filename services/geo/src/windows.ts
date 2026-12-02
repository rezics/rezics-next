import type { SQL } from 'bun';
import { GeoInputError } from './contract';
import type { GeoBbox, GeoPosition, GeoWindow } from './contract';

function point(db: SQL, [lon, lat]: GeoPosition) {
  return db`public.ST_SetSRID(public.ST_MakePoint(${lon}::float8, ${lat}::float8), 4326)`;
}

function viewport(db: SQL, [west, south, east, north]: GeoBbox) {
  function segment(min: number, max: number) {
    const shape =
      min === max
        ? db`public.ST_MakeLine(${point(db, [min, south])}, ${point(db, [max, north])})`
        : db`public.ST_MakeEnvelope(${min}::float8, ${south}::float8, ${max}::float8, ${north}::float8, 4326)`;
    return db`public.ST_Intersects(location.point, ${shape})`;
  }

  if (west > east) return db`(${segment(west, 180)} OR ${segment(-180, east)})`;
  if (west === -180 && east < 180) return db`(${segment(west, east)} OR ${segment(180, 180)})`;
  if (east === 180 && west > -180) return db`(${segment(west, east)} OR ${segment(-180, -180)})`;
  return segment(west, east);
}

function contains(db: SQL, center: GeoPosition, indexed: boolean) {
  const shape = indexed ? db`part.shape` : db`location.shape`;
  const primary = db`public.ST_Covers(${shape}, ${point(db, center)})`;
  const seam =
    Math.abs(center[0]) === 180 ? db`OR public.ST_Covers(${shape}, ${point(db, [-center[0], center[1]])})` : db``;
  if (!indexed) return db`public.GeometryType(location.shape) IN ('POLYGON', 'MULTIPOLYGON') AND (${primary} ${seam})`;
  return db`location.subject_id IN (
    SELECT part.subject_id FROM geo.location_part AS part WHERE ${primary} ${seam}
  )`;
}

async function intersects(db: SQL, geometry: object, indexed: boolean) {
  const [area] = await db<{ hex: string | null }[]>`
    SELECT CASE WHEN NOT public.ST_IsEmpty(shape) AND public.ST_IsValid(shape, 0)
      THEN encode(public.ST_AsEWKB(shape), 'hex') END AS hex
    FROM (SELECT public.ST_SetSRID(public.ST_GeomFromGeoJSON(${JSON.stringify(geometry)}::text), 4326) AS shape) parsed
  `;
  if (!area?.hex) throw new GeoInputError('Intersection area is topologically invalid.');

  // Split the query and stored areas into separately indexed parts. Shift only a query part
  // touching ±180° so the same meridian can match either representation.
  const aliases = db`
    WITH parts AS MATERIALIZED (
      SELECT geom AS shape FROM public.ST_Dump(public.ST_GeomFromEWKB(decode(${area.hex}, 'hex')))
    )
    SELECT shape FROM parts
    UNION ALL SELECT public.ST_Translate(shape, 360, 0) FROM parts WHERE public.ST_XMin(shape) = -180
    UNION ALL SELECT public.ST_Translate(shape, -360, 0) FROM parts WHERE public.ST_XMax(shape) = 180
  `;
  if (!indexed)
    return {
      predicate: db`EXISTS (SELECT 1 FROM (${aliases}) AS aliases WHERE public.ST_Intersects(location.shape, aliases.shape))`,
    };
  return {
    predicate: db`location.subject_id IN (
      WITH aliases AS MATERIALIZED (${aliases})
      SELECT part.subject_id FROM aliases
      JOIN geo.location_part AS part ON public.ST_Intersects(part.shape, aliases.shape)
      UNION ALL
      SELECT other.subject_id FROM aliases
      JOIN geo.location AS other ON public.ST_Intersects(other.shape, aliases.shape)
      WHERE public.GeometryType(other.shape) IN ('POINT', 'MULTIPOINT', 'LINESTRING', 'MULTILINESTRING')
    )`,
  };
}

export async function windowSql(db: SQL, window: GeoWindow, indexed = true) {
  const noDistance = db`NULL::float8`;
  switch (window.kind) {
    case 'viewport':
      return { predicate: viewport(db, window.bbox), distance: noDistance };
    case 'contains':
      return { predicate: contains(db, window.point, indexed), distance: noDistance };
    case 'intersects':
      return { ...(await intersects(db, window.geometry, indexed)), distance: noDistance };
    case 'radius': {
      const center = db`(${point(db, window.center)})::public.geography`;
      return {
        predicate: db`public.ST_DWithin(location.shape::public.geography, ${center}, ${window.radiusMeters}::float8, true)`,
        distance: db`public.ST_Distance(location.shape::public.geography, ${center}, true)`,
      };
    }
  }
}
