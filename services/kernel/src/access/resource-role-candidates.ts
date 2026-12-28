import { authoritativeTimeValue, type AuthoritativeTime } from '../command/command.ts';
import type { AccessClient } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { grantSubject, type GrantSubject } from './grant-subject.ts';
import { MEMBERSHIP_LIMIT } from './membership-inverse.ts';

type Position = readonly [route: number, resourceId: string];
type Candidate = Readonly<{ route: number; resourceId: string }>;
type Page =
  | Readonly<{ status: 'unavailable' }>
  | Readonly<{
      status: 'ready';
      items: readonly Candidate[];
      next: Position | null;
      epoch: string;
      validUntil: number | null;
    }>;
type ResultRow = {
  ready: boolean;
  epoch: string;
  validUntil: string | null;
  items: (Candidate & { current: boolean })[];
};

const unavailable = { status: 'unavailable' } as const;
let subjectLimit: number;
const unstarted = [-1, '00000000-0000-0000-0000-000000000000'] as const;

/** Private Access candidate merge. Every exact subject and applicable role has
 * a bounded index seek and contributes to the shared witness, including empty
 * lanes. This evidence must accompany continuation and final Access decisions.
 */
export async function readResourceRoleCandidates(
  client: AccessClient,
  {
    subjects,
    grantRoles,
    at,
    after,
    limit,
  }: Readonly<{
    subjects: readonly GrantSubject[];
    grantRoles: readonly string[];
    at: AuthoritativeTime;
    after: Position | null;
    limit: number;
  }>,
): Promise<Page> {
  const time = authoritativeTimeValue(at);
  // Native actor discovery admits both roles for the account and its assigned principal.
  subjectLimit ??= 4 * MEMBERSHIP_LIMIT + 3;
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 20 ||
    subjects.length > subjectLimit ||
    grantRoles.length > 1000 ||
    grantRoles.some(
      (role) => typeof role !== 'string' || role.length > 128 || /^[a-z][a-z0-9_.-]*$/.exec(role)?.[0] !== role,
    ) ||
    (after !== null && routeOf(after[1]) !== after[0])
  )
    throw new TypeError('Invalid resource role candidate operands');
  const keys = subjects.map((subject) => {
    const selector = grantSubject(subject);
    if (!selector) throw new TypeError('Invalid resource role candidate subject');
    return { ...selector, route: selector.kind === 'active_accounts' ? 0 : routeOf(selector.id) };
  });
  if (!keys.length || !grantRoles.length)
    return { status: 'ready', items: [], next: null, epoch: 'none', validUntil: null };
  const cursor = after ?? unstarted;
  const { rows } = await client.query<ResultRow>(
    `WITH install AS MATERIALIZED (
       SELECT i.epoch, i.initialized_at, i.complete AND native.complete AS complete
       FROM access.current_resource_role_subject_install i CROSS JOIN access.current_resource_role_install native
       WHERE i.singleton AND native.singleton
     ), lanes AS MATERIALIZED (
       SELECT s.kind,s.id,s.role,r.grant_role,COALESCE(f.version,0) AS version,
         COALESCE(f.processed_at,i.initialized_at) AS from_at,d.due_at AS until_at
       FROM install i
       CROSS JOIN (SELECT DISTINCT * FROM jsonb_to_recordset($1::jsonb) s(kind text,id uuid,role text,route integer)) s
       CROSS JOIN (SELECT DISTINCT unnest($2::text[]) AS grant_role) r
       LEFT JOIN access.current_resource_role_subject_frontier f ON f.subject_route=s.route
       LEFT JOIN LATERAL (
         SELECT due_at FROM access.current_resource_role_due d
         WHERE d.subject_kind=s.kind AND d.subject_id=s.id AND d.subject_role=s.role AND d.grant_role=r.grant_role
           AND d.due_at < 'infinity'::timestamptz
         ORDER BY d.due_at,d.interval_key LIMIT 1
       ) d ON true
     ), witness AS MATERIALIZED (
       SELECT i.complete AND bool_and(l.from_at <= $3::timestamptz
         AND (l.until_at IS NULL OR $3::timestamptz < l.until_at)) AS ready,
         encode(sha256(convert_to(jsonb_build_array(i.epoch,
           jsonb_agg(jsonb_build_array(l.kind,l.id,l.role,l.grant_role,l.version,l.from_at,l.until_at)
             ORDER BY l.kind,l.id,l.role,l.grant_role))::text,'UTF8')),'hex') AS epoch,
         min(l.until_at)::text AS "validUntil"
       FROM install i CROSS JOIN lanes l GROUP BY i.epoch,i.complete
     ), page AS MATERIALIZED (
       SELECT DISTINCT ON (k.route,k.resource_id) k.route,k.resource_id,k.interval_key,l.kind,l.id,l.role,l.grant_role
       FROM witness w CROSS JOIN lanes l CROSS JOIN LATERAL (
         SELECT k.route,k.resource_id,k.interval_key FROM access.current_resource_role_key k
         WHERE w.ready AND k.subject_kind=l.kind AND k.subject_id=l.id
           AND k.subject_role=l.role AND k.grant_role=l.grant_role
           AND ROW(k.route,k.resource_id) > ROW($4::integer,$5::uuid)
         ORDER BY k.route,k.resource_id,k.interval_key LIMIT $6
       ) k ORDER BY k.route,k.resource_id,k.interval_key LIMIT $6
     )
     SELECT w.*,COALESCE((SELECT jsonb_agg(jsonb_build_object(
       'route',p.route,'resourceId',p.resource_id,'current',g.erasure_key IS NOT NULL) ORDER BY p.route,p.resource_id)
     FROM page p LEFT JOIN LATERAL (
       SELECT * FROM access.resource_role_intervals g
       WHERE g.erasure_key >= p.interval_key AND g.erasure_key <= p.interval_key
       ORDER BY g.erasure_key LIMIT 1
     ) g ON g.erasure_key=p.interval_key AND g.route=p.route AND g.resource_id=p.resource_id
       AND g.subject_kind=p.kind AND g.subject_id=p.id AND g.subject_role=p.role AND g.grant_role=p.grant_role
       AND g.valid @> $3::timestamptz),'[]'::jsonb) AS items
     FROM witness w`,
    [JSON.stringify(keys), [...grantRoles], time, ...cursor, limit + 1],
  );
  const row = rows[0];
  if (!row?.ready || row.items.some((item) => !item.current || routeOf(item.resourceId) !== item.route))
    return unavailable;
  const validUntil = row.validUntil === null ? null : Date.parse(row.validUntil);
  if (Number.isNaN(validUntil)) return unavailable;
  const items = row.items.slice(0, limit).map(({ route, resourceId }) => ({ route, resourceId }));
  const last = items.at(-1);
  return {
    status: 'ready',
    items,
    next: row.items.length > limit && last ? [last.route, last.resourceId] : null,
    epoch: row.epoch,
    validUntil,
  };
}
