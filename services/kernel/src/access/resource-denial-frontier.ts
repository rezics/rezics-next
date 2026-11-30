import { createHash } from 'node:crypto';
import { authoritativeTimeValue, type AuthoritativeTime } from '../command/command.ts';
import type { AccessClient } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { grantSubject, type GrantSubject } from './grant-subject.ts';
import { MEMBERSHIP_LIMIT } from './membership-inverse.ts';

export type ResourceDenialFrontier = Readonly<{ epoch: string; validUntil: number | null }>;

/** Cursor currentness for a bounded set of Access formula operands. Never decides permission. */
export async function readResourceDenialFrontier(
  client: AccessClient,
  input: Readonly<{ subjects: readonly GrantSubject[]; action: string; at: AuthoritativeTime }>,
): Promise<ResourceDenialFrontier | null> {
  const { subjects, action } = input;
  // Two identity operands can each contribute one direct key and both roles of each group.
  if (
    subjects.length > 2 * (1 + 2 * MEMBERSHIP_LIMIT) + 1 ||
    action.length > 128 ||
    /^[a-z][a-z0-9_-]*:[a-z][a-z0-9_-]*$/.exec(action)?.[0] !== action
  )
    throw new TypeError('Invalid resource denial frontier selection');
  const keys = new Map<string, { id: string; role: string; route: number }>();
  for (const subject of subjects) {
    const key = grantSubject(subject);
    if (!key) throw new TypeError('Invalid denial subject');
    if (key.kind === 'identity')
      keys.set(`${key.id}/${key.role}`, { id: key.id, role: key.role, route: routeOf(key.id)! });
  }
  const at = authoritativeTimeValue(input.at);
  const { rows } = await client.query<{
    sourceEpoch: string;
    versions: unknown;
    boundary: string | null;
  }>(
    `WITH keys AS MATERIALIZED (
       SELECT DISTINCT id,role,route FROM jsonb_to_recordset($1::jsonb) AS key(id uuid,role text,route integer)
     ), buckets AS (
       SELECT DISTINCT route FROM keys
     ), transitions AS (
       SELECT least(starts.boundary,ends.boundary) AS boundary FROM keys k
       LEFT JOIN LATERAL (
         SELECT lower(valid) AS boundary FROM access.resource_denial
         WHERE lower(valid) IS NOT NULL
           AND ROW(subject_id,subject_role,action,lower(valid)) > ROW(k.id,k.role,$2::text,$3::timestamptz)
           AND ROW(subject_id,subject_role,action,lower(valid)) < ROW(k.id,k.role,$2::text,'infinity'::timestamptz)
         ORDER BY subject_id,subject_role,action,lower(valid) LIMIT 1
       ) starts ON true
       LEFT JOIN LATERAL (
         SELECT upper(valid) AS boundary FROM access.resource_denial
         WHERE upper(valid) IS NOT NULL
           AND ROW(subject_id,subject_role,action,upper(valid)) > ROW(k.id,k.role,$2::text,$3::timestamptz)
           AND ROW(subject_id,subject_role,action,upper(valid)) < ROW(k.id,k.role,$2::text,'infinity'::timestamptz)
         ORDER BY subject_id,subject_role,action,upper(valid) LIMIT 1
       ) ends ON true
     ) SELECT source.epoch::text AS "sourceEpoch",
       (SELECT jsonb_agg(jsonb_build_array(b.route,coalesce(v.version,0)::text) ORDER BY b.route)
        FROM buckets b LEFT JOIN access.resource_denial_version v USING (route)) AS versions,
       (SELECT floor(extract(epoch FROM min(boundary))*1000)::bigint::text FROM transitions) AS boundary
     FROM access.resource_denial_source source WHERE source.singleton`,
    [JSON.stringify([...keys.values()]), action, at],
  );
  const row = rows[0];
  if (!row) return null;
  const validUntil = row.boundary === null ? null : Number(row.boundary);
  if (validUntil !== null && !Number.isSafeInteger(validUntil)) return null;
  const epoch = createHash('sha256')
    .update(JSON.stringify([action, [...keys.keys()].sort(), row.sourceEpoch, row.versions]))
    .digest('base64url');
  return { epoch, validUntil };
}
