import { authoritativeTimeValue, type AuthoritativeTime } from '../command/command.ts';
import type { AccessClient } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { grantSubject, type GrantSubject, type StoredGrantSubject } from './grant-subject.ts';

export type ActionGrantCandidate = Readonly<{ route: number; resourceId: string; intervalKey: string }>;
export type ActionGrantFrontier = Readonly<{
  subject: Readonly<StoredGrantSubject>;
  action: string;
  epoch: string;
  version: string;
  validFrom: string;
  validUntil: string | null;
}>;
type After = Readonly<{ frontier: ActionGrantFrontier; key: ActionGrantCandidate }>;
type Page =
  | { status: 'unavailable' }
  | { status: 'ready'; frontier: ActionGrantFrontier; items: readonly ActionGrantCandidate[]; after: After | null };

const unavailable = { status: 'unavailable' } as const;

function sameSubject(left: Readonly<StoredGrantSubject>, right: Readonly<StoredGrantSubject>): boolean {
  return left.kind === right.kind && left.id === right.id && left.role === right.role;
}

function sameFrontier(left: ActionGrantFrontier, right: ActionGrantFrontier): boolean {
  return (
    sameSubject(left.subject, right.subject) &&
    left.action === right.action &&
    left.epoch === right.epoch &&
    left.version === right.version &&
    left.validFrom === right.validFrom &&
    left.validUntil === right.validUntil
  );
}

type PageRow = Pick<ActionGrantFrontier, 'epoch' | 'version' | 'validFrom' | 'validUntil'> & {
  ready: boolean;
  items: (ActionGrantCandidate & { current: boolean })[];
};

/** Enumerate one exact action-grant subject key. The caller owns subject evidence,
 * source placement, authority, and later disclosure. A candidate never grants access.
 */
export async function readCurrentActionGrantPage(
  client: AccessClient,
  input: Readonly<{
    subject: GrantSubject;
    action: string;
    at: AuthoritativeTime;
    after: After | null;
    limit: number;
  }>,
): Promise<Page> {
  const subject = grantSubject(input.subject);
  const { action, limit } = input;
  const after = input.after && {
    key: { ...input.after.key },
    frontier: { ...input.after.frontier, subject: { ...input.after.frontier.subject } },
  };
  if (
    !subject ||
    typeof action !== 'string' ||
    action.length > 128 ||
    /^[a-z][a-z0-9_-]*:[a-z][a-z0-9_-]*$/.exec(action)?.[0] !== action ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    (after &&
      (routeOf(after.key.resourceId) !== after.key.route ||
        typeof after.key.intervalKey !== 'string' ||
        !/^[1-9][0-9]{0,18}$/.test(after.key.intervalKey) ||
        BigInt(after.key.intervalKey) > 9_223_372_036_854_775_807n))
  )
    throw new TypeError('Invalid action grant candidate selection');
  if (after && (after.frontier.action !== action || !sameSubject(after.frontier.subject, subject))) return unavailable;

  const time = authoritativeTimeValue(input.at);
  const { rows } = await client.query<PageRow>(
    `WITH witness AS MATERIALIZED (
       SELECT i.epoch::text,COALESCE(f.version,0)::text AS version,i.complete,
         COALESCE(f.processed_at,i.installed_at) AS from_at,d.due_at AS until_at
       FROM access.current_action_grant_install i
       LEFT JOIN access.current_action_grant_frontier f ON f.subject_route=$5
       LEFT JOIN LATERAL (
         SELECT due_at FROM access.current_action_grant_due
         WHERE subject_kind=$1 AND subject_id=$2 AND subject_role=$3 AND action=$4
         ORDER BY due_at,interval_key LIMIT 1
       ) d ON true
       WHERE i.singleton
     ), page AS MATERIALIZED (
       SELECT k.* FROM witness w CROSS JOIN LATERAL (
         SELECT k.route,k.resource_id,k.interval_key FROM access.current_action_grant_key k
         WHERE w.complete AND w.from_at <= $6::timestamptz AND (w.until_at IS NULL OR $6::timestamptz < w.until_at)
           AND k.subject_kind=$1 AND k.subject_id=$2 AND k.subject_role=$3 AND k.action=$4
           AND ROW(k.route,k.resource_id,k.interval_key) > ROW($7::integer,$8::uuid,$9::bigint)
         ORDER BY k.route,k.resource_id,k.interval_key LIMIT $10
       ) k
     ) SELECT w.epoch,w.version,w.from_at::text AS "validFrom",w.until_at::text AS "validUntil",
       w.complete AND w.from_at <= $6::timestamptz AND (w.until_at IS NULL OR $6::timestamptz < w.until_at) AS ready,
       COALESCE((SELECT jsonb_agg(jsonb_build_object(
         'route',p.route,'resourceId',p.resource_id,'intervalKey',p.interval_key::text,'current',g.erasure_key IS NOT NULL)
         ORDER BY p.route,p.resource_id,p.interval_key)
       FROM page p LEFT JOIN LATERAL (
         SELECT g.* FROM access.resource_grant g
         WHERE g.erasure_key >= p.interval_key AND g.erasure_key <= p.interval_key
         ORDER BY g.erasure_key LIMIT 1
       ) g ON g.erasure_key=p.interval_key
         AND g.route=p.route AND g.resource_id=p.resource_id AND g.valid @> $6::timestamptz
         AND g.subject_kind=$1 AND g.subject_id=$2 AND g.subject_role=$3 AND g.action=$4), '[]'::jsonb) AS items
     FROM witness w`,
    [
      subject.kind,
      subject.id,
      subject.role,
      action,
      subject.kind === 'active_accounts' ? 0 : routeOf(subject.id),
      time,
      after?.key.route ?? -1,
      after?.key.resourceId ?? '00000000-0000-0000-0000-000000000000',
      after?.key.intervalKey ?? '0',
      limit + 1,
    ],
  );
  const row = rows[0];
  if (
    !row?.ready ||
    row.items.some((candidate) => !candidate.current || routeOf(candidate.resourceId) !== candidate.route)
  )
    return unavailable;
  const frontier = {
    subject,
    action,
    epoch: row.epoch,
    version: row.version,
    validFrom: row.validFrom,
    validUntil: row.validUntil,
  };
  if (after && !sameFrontier(after.frontier, frontier)) return unavailable;
  const items = row.items
    .slice(0, limit)
    .map(({ route, resourceId, intervalKey }) => ({ route, resourceId, intervalKey }));
  const last = items.at(-1);
  return { status: 'ready', frontier, items, after: row.items.length > limit && last ? { frontier, key: last } : null };
}
