import { memoizedValue } from '../memoized.ts';
import { capturePublicStampSql, type PublicStamp } from './book-presentation-inputs.ts';
import type { Pool, PoolClient } from 'pg';
import type { Release } from '@rezics/definitions';
import type { AnonymousSubjectRead, AnonymousSubjectReadObservation } from '../access/subject-read-observation.ts';
import { anonymousSubjectObservationSql } from './anonymous-subject-observation.ts';
import { AccessUnavailableError } from '../access/unavailable.ts';
import { hasQueryAccounting } from '../database/pool.ts';
import { routeOf } from '../route/route.ts';
import { bookDetailLabelSql } from './book-detail-label.ts';
import { routeZeroReleasePointer } from './definition-release-read.ts';
import { currentReadSnapshot, withBookDetailObservation } from './read.ts';
import { detailSlotId } from './item.ts';

type Role = 'summary' | 'reference';
type Display = {
  id: string;
  labels: Record<string, string>;
  type: string;
  types: string[];
  allowed: boolean;
  stamp: PublicStamp | null;
};
type Point = {
  id: string;
  route: number;
  deadline: number;
  access: AnonymousSubjectRead;
  active: { digest: string; release: Release };
  resolve(value?: Display): void;
  reject(reason: unknown): void;
};
type Row = Pick<Display, 'id' | 'labels' | 'type' | 'stamp'> & {
  ordinal: number;
  digest: string;
  observation: AnonymousSubjectReadObservation;
};

// Only the current label of a small, native, unedited resource can stand
// alone. Reopen the public state, home, image and representative selection
// and Definitions pointer on this observation. A label set of any other size
// requires the usual original-language and presentation machinery.
function currentDisplaySql() {
  return memoizedValue(
    currentDisplaySql,
    () => `WITH requests AS MATERIALIZED (
  SELECT * FROM jsonb_to_recordset($1::jsonb)
    AS r(ordinal integer, route integer, id uuid, image uuid, original uuid, deadline timestamptz)
), points AS MATERIALIZED (
  SELECT DISTINCT route,id,image,original FROM requests
), live AS MATERIALIZED (
  SELECT key.id,s.type,(${capturePublicStampSql('key.route', 'key.id')}) AS stamp,(
    ${bookDetailLabelSql('key.route', 'key.id', 'key.image', 'key.original', "'{}'")}
  ) AS labels
  FROM points key
  -- The request set has at most four distinct targets. Probe the unique
  -- active home for each one, even when the JSON estimate suggests a scan.
  CROSS JOIN LATERAL (
    SELECT 1 FROM core.partition p
    WHERE p.partition_no=key.route/16 AND p.write_state='active' AND p.moved_to IS NULL
    LIMIT 1
  ) home
  CROSS JOIN LATERAL (
    SELECT s.type FROM semantic.subject s
    WHERE (s.route,s.subject_id)=(key.route,key.id) AND s.visibility='visible' AND s.security_revision=0
      AND NOT EXISTS (SELECT FROM semantic.redirect d WHERE (d.route,d.subject_id)=(key.route,key.id))
      AND NOT EXISTS (SELECT FROM semantic.merge_member m WHERE (m.route,m.subject_id)=(key.route,key.id))
      AND EXISTS (SELECT FROM semantic.revision r WHERE (r.route,r.subject_id,r.revision)=(key.route,key.id,1)
        AND r.kind='create' AND (r.source IS NULL OR r.source='null'::jsonb))
      AND NOT EXISTS (SELECT FROM semantic.revision r WHERE (r.route,r.subject_id)=(key.route,key.id) AND r.revision>1)
    LIMIT 1
  ) s
)
SELECT request.ordinal,live.id::text AS id,live.type,live.labels,live.stamp,definitions.digest,
  ${anonymousSubjectObservationSql('ARRAY[live.id::text]', 'request.deadline')} AS observation
FROM requests request JOIN live ON live.id=request.id
CROSS JOIN (${routeZeroReleasePointer().replace(/;\s*$/, '')}) definitions
WHERE live.labels IS NOT NULL`,
  );
}

const width = 4;
const pending = {
  summary: new WeakMap<Pool, Point[]>(),
  reference: new WeakMap<Pool, Point[]>(),
};

/** Distinct ready requests may address the same reference. Deduplicate only
 * its source rows. Each Access callback supplies and consumes its own clock. */
async function observe(client: PoolClient, role: Role, points: readonly Point[]) {
  const inputs: object[] = [];
  const rows = Promise.withResolvers<Map<number, Row>>();
  const results = Promise.allSettled(
    points.map(({ id, route, access, active }, ordinal) =>
      access.read(
        client,
        async (bounded, deadline) => {
          if (bounded !== client) return { row: undefined };
          inputs.push({
            ordinal,
            route,
            id,
            image: detailSlotId(id, 'schema:image'),
            original: detailSlotId(id, 'schema:inLanguage'),
            deadline,
          });
          const row = (await rows.promise).get(ordinal);
          return { row, ...(row && { observation: row.observation }) };
        },
        async (row, decide): Promise<Display | undefined> => {
          if (!row || row.id !== id || row.digest !== active.digest || !decide || Object.keys(row.labels).length !== 1)
            return;
          const definition = active.release.types[row.type];
          if (!definition) return;
          const types = [...new Set([row.type, ...definition.bases])];
          if (role === 'summary' ? row.type !== 'schema:Book' : types.includes('schema:CreativeWork')) return;
          const allowed = decide([id], new Set([id]))?.get(id);
          if (allowed !== undefined)
            return { id, labels: row.labels, type: row.type, types, allowed, stamp: row.stamp };
        },
      ),
    ),
  );
  // The native anonymous reader enters load before its first await. An
  // unrecognized reader cannot add a late member to an issued statement.
  if (!inputs.length) {
    rows.resolve(new Map());
    return results;
  }
  try {
    const result = await client.query<Row>({
      name: 'semantic_book_detail_display_points_v1',
      text: currentDisplaySql(),
      values: [JSON.stringify(inputs)],
    });
    rows.resolve(new Map(result.rows.map((row) => [row.ordinal, row])));
  } catch (error) {
    rows.reject(error);
    await results;
    throw error;
  }
  return results;
}

async function dispatch(pool: Pool, role: Role, points: Point[]) {
  if (pending[role].get(pool) !== points) return;
  pending[role].delete(pool);
  const ready = points.filter((point) => point.deadline > Date.now());
  for (const point of points) if (!ready.includes(point)) point.reject(new AccessUnavailableError('deadline'));
  if (!ready.length) return;
  try {
    const results = await withBookDetailObservation(
      pool,
      (client) => observe(client, role, ready),
      Math.min(...ready.map((p) => p.deadline)),
    );
    for (const [i, result] of results.entries()) {
      if (result.status === 'rejected') ready[i]!.reject(result.reason);
      else ready[i]!.resolve(result.value);
    }
  } catch (error) {
    for (const point of ready) {
      if (error instanceof AccessUnavailableError && error.reason === 'deadline' && point.deadline > Date.now())
        point.resolve();
      else point.reject(error);
    }
  }
}

/** Summary and reference enroll independently. The reference cannot join
 * any observation dispatched before its own Summary has closed. */
export function readBookDisplayPoint(
  pool: Pool,
  role: Role,
  id: string,
  active: Point['active'],
  access: AnonymousSubjectRead,
  deadline: number,
) {
  const route = routeOf(id);
  if (route === null || currentReadSnapshot(pool) || hasQueryAccounting(pool)) return;
  const result = Promise.withResolvers<Display | undefined>();
  let group = pending[role].get(pool);
  if (!group) {
    group = [];
    pending[role].set(pool, group);
    setImmediate(dispatch, pool, role, group);
  }
  group.push({ id, route, deadline, active, access, resolve: result.resolve, reject: result.reject });
  if (group.length === width) void dispatch(pool, role, group);
  return result.promise;
}
