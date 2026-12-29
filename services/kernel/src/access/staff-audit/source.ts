import { and, pg } from '../../database/pg-fragment.ts';
import type { AccessClient } from '../../request/access.ts';
import { routeOf } from '../../route/route.ts';
import { readPublicIdentities } from '../account-data.ts';

export type StaffAuditQuery = {
  limit?: number;
  cursor?: string;
  actorId?: string;
  targetId?: string;
  action?: string;
  from?: string;
  until?: string;
};
export type AuditKey = { at: string; transaction: string; partition: number };

type Candidate = AuditKey & {
  actorId: string;
  targetId: string;
  action: string;
  result: 'recorded' | 'unchanged' | 'accepted';
  reason: string | null;
  subjectRole: 'member' | 'owner' | null;
  role: string | null;
  permissions: string[];
  omitted: number;
  tier: string | null;
  revision: string | null;
};

function candidateDecision(action: string | undefined) {
  return action === 'subject.accept_candidate' || action === 'subject.reject_candidate';
}

// One seek on the co-located receipt directory. Pick one indexed prefix before
// LIMIT and narrow the materialized window in memory for compound selections.
function candidates(query: StaffAuditQuery, after: AuditKey | null, window: number, showReasons: boolean) {
  const where = [
    pg`principal_kind='account' AND payload_state='present'
       AND core.staff_audit_target(command_kind, response) IS NOT NULL`,
  ];
  if (query.targetId) where.push(pg`core.staff_audit_target(command_kind, response) = ${query.targetId}`);
  else if (query.actorId) where.push(pg`principal_id = ${query.actorId}::uuid`);
  else if (query.action)
    where.push(pg`command_kind = ${candidateDecision(query.action) ? 'subject.decide' : query.action}`);
  if (query.from) where.push(pg`created_at >= ${query.from}::timestamptz`);
  if (query.until) where.push(pg`created_at < ${query.until}::timestamptz`);
  if (after)
    where.push(pg`(created_at, transaction_id, partition_no) <
      (${after.at}::timestamptz, ${after.transaction}::uuid, ${after.partition}::integer)`);

  return pg`
    WITH candidates AS MATERIALIZED (
      SELECT created_at, transaction_id, partition_no, principal_id, command_kind, response,
             CASE WHEN command_kind LIKE 'access.grant.%' THEN response->'actions' END AS granted
      FROM core.receipt WHERE ${and(where)}
      ORDER BY created_at DESC, transaction_id DESC, partition_no DESC LIMIT ${window + 1}
    )
    SELECT to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS at,
           transaction_id AS transaction, partition_no AS partition,
           principal_id AS "actorId",
           CASE WHEN command_kind = 'subject.decide'
                THEN 'subject.' || (response#>>'{acceptance,decision}') || '_candidate'
                ELSE command_kind END AS action,
           core.staff_audit_target(command_kind, response) AS "targetId",
           CASE WHEN response->'changed'='false'::jsonb OR response->'created'='false'::jsonb THEN 'unchanged'
                WHEN command_kind = 'definition_catalogues.activate' AND response->'head'='null'::jsonb
                  THEN 'accepted'
                WHEN command_kind IN ('access.agent-verification.approve', 'access.agent-verification.revoked', 'access.agent-claim.revoke')
                  THEN 'accepted'
                ELSE 'recorded' END AS result,
           CASE WHEN ${showReasons}::boolean AND command_kind IN
                ('access.agent-verification.approve', 'access.agent-verification.reject', 'access.agent-verification.revoked', 'access.agent-claim.revoke')
                THEN left(response->>'reason', 500) END AS reason,
           CASE WHEN command_kind LIKE 'access.grant.%' OR command_kind LIKE 'access.role-grant.%'
                THEN response#>>'{subject,role}' END AS "subjectRole",
           CASE WHEN command_kind LIKE 'access.role-grant.%' THEN left(response->>'role', 128) END AS role,
           ARRAY(SELECT left(granted->>i, 128)
                 FROM generate_series(0, least(8, coalesce(jsonb_array_length(granted), 0)) - 1) i
                 ORDER BY i) AS permissions,
           greatest(0, jsonb_array_length(granted) - 8) AS omitted,
           CASE WHEN command_kind = 'access.account.set_rate_tier' THEN response->>'tier' END AS tier,
           CASE WHEN command_kind LIKE 'content.%' THEN coalesce(response->>'securityRevision', response->>'revision')
                WHEN command_kind = 'subject.decide' THEN response->>'revision'
                WHEN command_kind IN ('definitions.activate', 'definition_catalogues.activate')
                THEN response->>'head' END AS revision
    FROM candidates ORDER BY created_at DESC, transaction_id DESC, partition_no DESC`.compile();
}

export async function staffAuditPage(
  client: AccessClient,
  query: StaffAuditQuery,
  after: AuditKey | null,
  showReasons: boolean,
) {
  const limit = query.limit ?? 20;
  const compound =
    candidateDecision(query.action) || [query.actorId, query.targetId, query.action].filter(Boolean).length > 1;
  const window = compound ? 100 : limit;
  const { rows } = await client.query<Candidate>(candidates(query, after, window, showReasons));
  const selected: Candidate[] = [];
  let inspected = 0;
  for (const candidate of rows) {
    if (inspected === window || selected.length === limit) break;
    inspected++;
    if (query.actorId && query.actorId.toLowerCase() !== candidate.actorId) continue;
    if (query.action && query.action !== candidate.action) continue;
    selected.push(candidate);
  }
  const last = rows[inspected - 1];
  const continuation = last && rows.length > inspected ? [last.at, last.transaction, last.partition] : null;
  const accountTarget = ({ action, targetId }: Pick<Candidate, 'action' | 'targetId'>) =>
    action.startsWith('access.') && !action.startsWith('access.exposure.') && routeOf(targetId) !== null;
  const ids = [
    ...new Set(selected.flatMap((item) => (accountTarget(item) ? [item.actorId, item.targetId] : [item.actorId]))),
  ];
  const identities = await readPublicIdentities(
    client,
    ids.map((id) => routeOf(id)!),
    ids,
  );
  const handles = new Map(
    identities.flatMap((entry) =>
      entry.state === 'active' && entry.handle ? [[entry.id, entry.handle] as const] : [],
    ),
  );
  const items = selected.map(({ transaction: _transaction, partition: _partition, ...item }) => ({
    ...item,
    actorHandle: handles.get(item.actorId) ?? null,
    targetHandle: accountTarget(item) ? (handles.get(item.targetId) ?? null) : null,
  }));
  return { items, continuation };
}
