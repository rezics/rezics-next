import { authoritativeTimeValue, type AuthoritativeTime } from '../command/command.ts';
import type { AccessClient, Resource } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { grantSubject, type GrantSubject, type StoredGrantSubject } from './grant-subject.ts';

export type CurrentResourceRoleKey = Readonly<{
  grantRole: string;
  subjectKind: 'identity' | 'active_accounts';
  subjectId: string;
  subjectRole: '' | 'owner' | 'member';
  intervalKey: string;
}>;
export type CurrentResourceRoleFrontier = Readonly<{
  resource: Readonly<{ route: number; id: string }>;
  version: string;
  validFrom: string;
  validUntil: string | null;
  roles: readonly string[];
}>;
export type CurrentResourceRoleAfter = Readonly<{
  frontier: CurrentResourceRoleFrontier;
  key: CurrentResourceRoleKey;
}>;
export type CurrentResourceRoleUnavailable = Readonly<{ status: 'unavailable' }>;
export type CurrentResourceRolePage =
  | CurrentResourceRoleUnavailable
  | Readonly<{
      status: 'ready';
      rows: readonly Readonly<CurrentResourceRoleKey & { valid: string }>[];
      frontier: CurrentResourceRoleFrontier;
      after: CurrentResourceRoleAfter | null;
    }>;
export type CurrentResourceRolePageInput = Readonly<{
  resource: Resource;
  roles: readonly string[];
  at: AuthoritativeTime;
  after: CurrentResourceRoleAfter | null;
  limit: number;
}>;
export type CurrentResourceRoleVerificationInput = Readonly<{
  resource: Resource;
  frontier: CurrentResourceRoleFrontier;
  at: AuthoritativeTime;
}>;
export type CurrentResourceRoleVerification = Readonly<{ status: 'ready' }> | CurrentResourceRoleUnavailable;

export type CurrentResourceRoleCandidate = Readonly<{ route: number; resourceId: string; intervalKey: string }>;
export type CurrentResourceRoleCandidateFrontier = Readonly<{
  subject: Readonly<StoredGrantSubject>;
  grantRole: string;
  epoch: string;
  version: string;
  validFrom: string;
  validUntil: string | null;
}>;
export type CurrentResourceRoleCandidateAfter = Readonly<{
  frontier: CurrentResourceRoleCandidateFrontier;
  key: CurrentResourceRoleCandidate;
}>;
export type CurrentResourceRoleCandidatePage =
  | CurrentResourceRoleUnavailable
  | Readonly<{
      status: 'ready';
      items: readonly CurrentResourceRoleCandidate[];
      frontier: CurrentResourceRoleCandidateFrontier;
      after: CurrentResourceRoleCandidateAfter | null;
    }>;

const unavailable: CurrentResourceRoleUnavailable = Object.freeze({ status: 'unavailable' });
function validateResource(resource: Resource) {
  if (!resource || routeOf(resource.id) !== resource.route || routeOf(resource.id) === null)
    throw new TypeError('Invalid current resource role resource');
}
function sameFrontier(a: CurrentResourceRoleFrontier, b: CurrentResourceRoleFrontier): boolean {
  return (
    a.resource.route === b.resource.route &&
    a.resource.id === b.resource.id &&
    a.version === b.version &&
    a.validFrom === b.validFrom &&
    a.validUntil === b.validUntil &&
    JSON.stringify(a.roles) === JSON.stringify(b.roles)
  );
}

const frontierSql = `SELECT f.version::text, f.processed_at::text AS "validFrom",
  (SELECT d.due_at::text FROM access.current_resource_role_due d
   WHERE d.route=f.route AND d.resource_id=f.resource_id ORDER BY d.due_at,d.interval_key LIMIT 1) AS "validUntil",
  f.processed_at <= $3::timestamptz AND i.complete AND NOT EXISTS (
    SELECT 1 FROM access.current_resource_role_due d WHERE d.route=f.route AND d.resource_id=f.resource_id
    AND d.due_at <= $3::timestamptz LIMIT 1) AS ready
  FROM access.current_resource_role_frontier f CROSS JOIN access.current_resource_role_install i
  WHERE f.route=$1 AND f.resource_id=$2 AND i.singleton`;
type FrontierRow = { version: string; validFrom: string; validUntil: string | null; ready: boolean };

/** Internal authorized writer-client read. Missing coverage is unavailable, including an unknown empty resource.
 * A continuation carries its original writer version/horizon. No Account liveness or permission is implied.
 */
export async function readCurrentResourceRolePage(
  client: AccessClient,
  input: CurrentResourceRolePageInput,
): Promise<CurrentResourceRolePage> {
  const { resource, at, after, limit } = input;
  validateResource(resource);
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    !Array.isArray(input.roles) ||
    input.roles.length < 1 ||
    input.roles.length > 1000 ||
    input.roles.some(
      (role) => typeof role !== 'string' || role.length > 128 || /^[a-z][a-z0-9_.-]*$/.exec(role)?.[0] !== role,
    )
  )
    throw new TypeError('Invalid current resource role page');
  const roles = [...new Set(input.roles)].sort();
  const time = authoritativeTimeValue(at);
  // Frontier and directory are read in ONE statement snapshot. A second statement would allow a mutation
  // between the version read and the page, incorrectly certifying absence with the old version.
  const result = await client.query<FrontierRow & { rows: (CurrentResourceRoleKey & { valid: string | null })[] }>(
    `WITH frontier AS MATERIALIZED (${frontierSql}), page AS MATERIALIZED (
      SELECT c.* FROM unnest($4::text[]) role(grant_role) CROSS JOIN LATERAL (
        SELECT c.* FROM access.current_resource_role_key c, frontier f
        WHERE f.ready AND c.route=$1 AND c.resource_id=$2 AND c.grant_role=role.grant_role
          AND ($5::text IS NULL OR ROW(c.grant_role,c.subject_kind,c.subject_id,c.subject_role,c.interval_key) >
            ROW($5::text,$6::text,$7::uuid,$8::text,$9::bigint))
        ORDER BY c.grant_role,c.subject_kind,c.subject_id,c.subject_role,c.interval_key LIMIT $10
      ) c ORDER BY c.grant_role,c.subject_kind,c.subject_id,c.subject_role,c.interval_key LIMIT $10
    ) SELECT f.*, COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'grantRole',p.grant_role,'subjectKind',p.subject_kind,'subjectId',p.subject_id,
        'subjectRole',p.subject_role,'intervalKey',p.interval_key::text,'valid',g.valid::text)
        ORDER BY p.grant_role,p.subject_kind,p.subject_id,p.subject_role,p.interval_key)
      FROM page p LEFT JOIN LATERAL (
        SELECT source.* FROM access.resource_role_intervals source
        WHERE source.erasure_key >= p.interval_key AND source.erasure_key <= p.interval_key
        ORDER BY source.erasure_key LIMIT 1
      ) g ON g.route=p.route AND g.resource_id=p.resource_id AND g.grant_role=p.grant_role
        AND g.subject_kind=p.subject_kind AND g.subject_id=p.subject_id AND g.subject_role=p.subject_role
        AND g.valid @> $3::timestamptz), '[]'::jsonb) AS rows FROM frontier f`,
    [
      resource.route,
      resource.id,
      time,
      roles,
      after?.key.grantRole ?? null,
      after?.key.subjectKind ?? null,
      after?.key.subjectId ?? null,
      after?.key.subjectRole ?? null,
      after?.key.intervalKey ?? null,
      limit + 1,
    ],
  );
  const row = result.rows[0];
  if (!row?.ready || row.rows.some((key) => key.valid === null)) return unavailable;
  const frontier: CurrentResourceRoleFrontier = {
    resource: { route: resource.route, id: resource.id },
    version: row.version,
    validFrom: row.validFrom,
    validUntil: row.validUntil,
    roles,
  };
  if (after && !sameFrontier(after.frontier, frontier)) return unavailable;
  const more = row.rows.length > limit;
  const rows = row.rows.slice(0, limit) as (CurrentResourceRoleKey & { valid: string })[];
  const last = rows.at(-1);
  return {
    status: 'ready',
    rows,
    frontier,
    after:
      more && last
        ? {
            frontier,
            key: {
              grantRole: last.grantRole,
              subjectKind: last.subjectKind,
              subjectId: last.subjectId,
              subjectRole: last.subjectRole,
              intervalKey: last.intervalKey,
            },
          }
        : null,
  };
}

/** Call on the SAME real Realm writer transaction before concluding a traversal or applying selection.
 * FOR SHARE serializes native role writers through commit. The Realm owner supplies its own serialization.
 * Applying a candidate additionally requires shareAccount(tx,id) / fenceOperationalAccount(tx,id).
 */
export async function verifyCurrentResourceRoleFrontier(
  client: AccessClient,
  input: CurrentResourceRoleVerificationInput,
): Promise<CurrentResourceRoleVerification> {
  validateResource(input.resource);
  const result = await client.query<FrontierRow>(`${frontierSql} FOR SHARE OF f`, [
    input.resource.route,
    input.resource.id,
    authoritativeTimeValue(input.at),
  ]);
  const row = result.rows[0];
  if (
    !row?.ready ||
    !sameFrontier(input.frontier, {
      resource: input.resource,
      version: row.version,
      validFrom: row.validFrom,
      validUntil: row.validUntil,
      roles: input.frontier.roles,
    })
  )
    return unavailable;
  return { status: 'ready' };
}

type CandidateRow = Pick<CurrentResourceRoleCandidateFrontier, 'epoch' | 'version' | 'validFrom' | 'validUntil'> & {
  ready: boolean;
  items: (CurrentResourceRoleCandidate & { current: boolean })[];
};

/** Internal candidate discovery for one exact stored subject and installed action-bearing role name.
 * Callers own the authorized subject operands, role applicability and the final native resource decision.
 */
export async function readCurrentResourceRoleCandidates(
  client: AccessClient,
  input: Readonly<{
    subject: GrantSubject;
    grantRole: string;
    at: AuthoritativeTime;
    after: CurrentResourceRoleCandidateAfter | null;
    limit: number;
  }>,
): Promise<CurrentResourceRoleCandidatePage> {
  const subject = grantSubject(input.subject);
  const { grantRole, limit } = input;
  const after = input.after && {
    key: { ...input.after.key },
    frontier: { ...input.after.frontier, subject: { ...input.after.frontier.subject } },
  };
  if (
    !subject ||
    typeof grantRole !== 'string' ||
    grantRole.length > 128 ||
    /^[a-z][a-z0-9_.-]*$/.exec(grantRole)?.[0] !== grantRole ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    (after &&
      (routeOf(after.key.resourceId) !== after.key.route ||
        typeof after.key.intervalKey !== 'string' ||
        !/^[1-9][0-9]{0,18}$/.test(after.key.intervalKey) ||
        BigInt(after.key.intervalKey) > 9_223_372_036_854_775_807n))
  )
    throw new TypeError('Invalid resource role candidate selection');
  if (
    after &&
    (after.frontier.grantRole !== grantRole ||
      after.frontier.subject.kind !== subject.kind ||
      after.frontier.subject.id !== subject.id ||
      after.frontier.subject.role !== subject.role)
  )
    return unavailable;

  const time = authoritativeTimeValue(input.at);
  const { rows } = await client.query<CandidateRow>(
    `WITH witness AS MATERIALIZED (
       SELECT i.epoch::text,COALESCE(f.version,0)::text AS version,
         i.complete AND native.complete AS complete,
         COALESCE(f.processed_at,i.initialized_at) AS from_at,d.due_at AS until_at
       FROM access.current_resource_role_subject_install i
       CROSS JOIN access.current_resource_role_install native
       LEFT JOIN access.current_resource_role_subject_frontier f ON f.subject_route=$5
       LEFT JOIN LATERAL (
         SELECT due_at FROM access.current_resource_role_due
         WHERE subject_kind=$1 AND subject_id=$2 AND subject_role=$3 AND grant_role=$4
           AND due_at < 'infinity'::timestamptz
         ORDER BY due_at,interval_key LIMIT 1
       ) d ON true
       WHERE i.singleton AND native.singleton
     ), page AS MATERIALIZED (
       SELECT k.* FROM witness w CROSS JOIN LATERAL (
         SELECT k.route,k.resource_id,k.interval_key FROM access.current_resource_role_key k
         WHERE w.complete AND w.from_at <= $6::timestamptz AND (w.until_at IS NULL OR $6::timestamptz < w.until_at)
           AND k.subject_kind=$1 AND k.subject_id=$2 AND k.subject_role=$3 AND k.grant_role=$4
           AND ROW(k.route,k.resource_id,k.interval_key) > ROW($7::integer,$8::uuid,$9::bigint)
         ORDER BY k.route,k.resource_id,k.interval_key LIMIT $10
       ) k
     ) SELECT w.epoch,w.version,w.from_at::text AS "validFrom",w.until_at::text AS "validUntil",
       w.complete AND w.from_at <= $6::timestamptz AND (w.until_at IS NULL OR $6::timestamptz < w.until_at) AS ready,
       COALESCE((SELECT jsonb_agg(jsonb_build_object(
         'route',p.route,'resourceId',p.resource_id,'intervalKey',p.interval_key::text,'current',g.erasure_key IS NOT NULL)
         ORDER BY p.route,p.resource_id,p.interval_key)
       FROM page p LEFT JOIN LATERAL (
         SELECT g.* FROM access.resource_role_intervals g
         WHERE g.erasure_key >= p.interval_key AND g.erasure_key <= p.interval_key
         ORDER BY g.erasure_key LIMIT 1
       ) g ON g.erasure_key=p.interval_key
         AND g.route=p.route AND g.resource_id=p.resource_id AND g.valid @> $6::timestamptz
         AND g.subject_kind=$1 AND g.subject_id=$2 AND g.subject_role=$3 AND g.grant_role=$4), '[]'::jsonb) AS items
     FROM witness w`,
    [
      subject.kind,
      subject.id,
      subject.role,
      grantRole,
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
  const frontier: CurrentResourceRoleCandidateFrontier = {
    subject,
    grantRole,
    epoch: row.epoch,
    version: row.version,
    validFrom: row.validFrom,
    validUntil: row.validUntil,
  };
  if (
    after &&
    (after.frontier.epoch !== frontier.epoch ||
      after.frontier.version !== frontier.version ||
      after.frontier.validFrom !== frontier.validFrom ||
      after.frontier.validUntil !== frontier.validUntil)
  )
    return unavailable;
  const items = row.items
    .slice(0, limit)
    .map(({ route, resourceId, intervalKey }) => ({ route, resourceId, intervalKey }));
  const last = items.at(-1);
  return { status: 'ready', frontier, items, after: row.items.length > limit && last ? { frontier, key: last } : null };
}
