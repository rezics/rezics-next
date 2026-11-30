import { createHash } from 'node:crypto';
import { authoritativeTimeValue, type AuthoritativeTime } from '../command/command.ts';
import type { AccessClient } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { grantSubject, type GrantSubject, type StoredGrantSubject } from './grant-subject.ts';
import { MEMBERSHIP_LIMIT } from './membership-inverse.ts';

export type GrantCandidateKey = readonly [route: number, resourceId: string];
export type GrantCandidate = Readonly<{ route: number; resourceId: string }>;
export type GrantCandidatePage =
  | { status: 'unavailable' }
  | {
      status: 'ready';
      items: readonly GrantCandidate[];
      next: GrantCandidateKey | null;
      epoch: string;
      validUntil: number | null;
    };

const unavailable = { status: 'unavailable' } as const;

/** Merge bounded keyset seeks from native admitted subject operands. Exact Access checks still own disclosure. */
export async function readActionGrantCandidates(
  client: AccessClient,
  input: Readonly<{
    subjects: readonly GrantSubject[];
    action: string;
    at: AuthoritativeTime;
    after: GrantCandidateKey | null;
    limit: number;
  }>,
): Promise<GrantCandidatePage> {
  const { subjects, action, after, limit } = input;
  if (
    subjects.length > 2 * (1 + 2 * MEMBERSHIP_LIMIT) + 1 ||
    action.length > 128 ||
    /^[a-z][a-z0-9_-]*:[a-z][a-z0-9_-]*$/.exec(action)?.[0] !== action ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 20 ||
    (after !== null && routeOf(after[1]) !== after[0])
  )
    throw new TypeError('Invalid action grant candidate page');

  const keys = new Map<string, StoredGrantSubject & { bucket: number }>();
  for (const subject of subjects) {
    const key = grantSubject(subject);
    if (!key) throw new TypeError('Invalid action grant subject');
    const bucket = key.kind === 'active_accounts' ? 0 : routeOf(key.id)!;
    keys.set(`${key.kind}/${key.id}/${key.role}`, { ...key, bucket });
  }
  const { rows } = await client.query<{
    sourceEpoch: string;
    versions: unknown;
    boundary: string | null;
    ready: boolean;
    items: (GrantCandidate & { current: boolean })[];
  }>(
    `WITH selected AS MATERIALIZED (
       SELECT kind,id,role,bucket FROM jsonb_to_recordset($1::jsonb) AS operand(kind text,id uuid,role text,bucket integer)
     ), observed AS MATERIALIZED (
       SELECT k.*,coalesce(f.version,0) AS version,coalesce(f.processed_at,i.installed_at) AS from_at,d.due_at
       FROM selected k CROSS JOIN access.current_action_grant_install i
       LEFT JOIN access.current_action_grant_frontier f ON f.subject_route=k.bucket
       LEFT JOIN LATERAL (
         SELECT due_at FROM access.current_action_grant_due
         WHERE subject_kind=k.kind AND subject_id=k.id AND subject_role=k.role AND action=$2
         ORDER BY due_at,interval_key LIMIT 1
       ) d ON true WHERE i.singleton
     ), witness AS MATERIALIZED (
       SELECT i.epoch::text AS epoch,
         i.complete AND coalesce(w.current,true) AS ready,w.min_boundary,w.versions
       FROM access.current_action_grant_install i
       CROSS JOIN LATERAL (
         SELECT bool_and(o.from_at <= $3::timestamptz AND (o.due_at IS NULL OR $3::timestamptz < o.due_at)) AS current,
           min(o.due_at) AS min_boundary,
           jsonb_agg(o.version::text ORDER BY o.kind,o.id,o.role) AS versions FROM observed o
       ) w WHERE i.singleton
     ), candidates AS MATERIALIZED (
       SELECT page.* FROM witness w CROSS JOIN selected k CROSS JOIN LATERAL (
         SELECT g.* FROM access.current_action_grant_key g
         WHERE w.ready AND g.subject_kind=k.kind AND g.subject_id=k.id AND g.subject_role=k.role AND g.action=$2
           AND ROW(g.route,g.resource_id) > ROW($4::integer,$5::uuid)
         ORDER BY g.route,g.resource_id,g.interval_key LIMIT $6
       ) page
     ), chosen AS MATERIALIZED (
       SELECT DISTINCT ON (route,resource_id) * FROM candidates ORDER BY route,resource_id,interval_key LIMIT $6
     ) SELECT w.epoch AS "sourceEpoch",w.versions,w.ready,
       floor(extract(epoch FROM w.min_boundary)*1000)::bigint::text AS boundary,
       coalesce((SELECT jsonb_agg(jsonb_build_object(
         'route',c.route,'resourceId',c.resource_id,'current',g.erasure_key IS NOT NULL
       ) ORDER BY c.route,c.resource_id) FROM chosen c LEFT JOIN LATERAL (
         SELECT g.* FROM access.resource_grant g
         WHERE g.erasure_key >= c.interval_key AND g.erasure_key <= c.interval_key
         ORDER BY g.erasure_key LIMIT 1
       ) g ON g.erasure_key=c.interval_key AND g.route=c.route AND g.resource_id=c.resource_id
         AND g.subject_kind=c.subject_kind AND g.subject_id=c.subject_id AND g.subject_role=c.subject_role
         AND g.action=c.action AND g.valid @> $3::timestamptz), '[]'::jsonb) AS items
     FROM witness w`,
    [
      JSON.stringify([...keys.values()]),
      action,
      authoritativeTimeValue(input.at),
      after?.[0] ?? -1,
      after?.[1] ?? '00000000-0000-0000-0000-000000000000',
      limit + 1,
    ],
  );
  const row = rows[0];
  if (!row?.ready || row.items.some((item) => !item.current || routeOf(item.resourceId) !== item.route))
    return unavailable;
  const validUntil = row.boundary === null ? null : Number(row.boundary);
  if (validUntil !== null && !Number.isSafeInteger(validUntil)) return unavailable;
  const items = row.items.slice(0, limit).map(({ route, resourceId }) => ({ route, resourceId }));
  const last = items.at(-1);
  const epoch = createHash('sha256')
    .update(JSON.stringify([action, [...keys.keys()].sort(), row.sourceEpoch, row.versions]))
    .digest('base64url');
  return {
    status: 'ready',
    items,
    next: row.items.length > limit && last ? [last.route, last.resourceId] : null,
    epoch,
    validUntil,
  };
}
