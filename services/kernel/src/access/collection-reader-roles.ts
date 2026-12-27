import type { PoolClient } from 'pg';
import { roleBatchParameters, roleBatchWorkBound } from '../community/membership-access-work.ts';
import roleBatch from '../community/membership-role-batch.sql';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { correlateSql } from '../database/pg-parameters.ts';
import { statementBytes } from '../database/statement-bytes.ts';
import { routeOf } from '../route/route.ts';
import { EMPTY_ACCESS_WORK_DIMENSIONS as zero, type AccessWorkDimensions } from './contract/bounds.ts';
import { MEMBERSHIP_LIMIT } from './membership-inverse.ts';
import inverse from './permission-inverse.sql';

/** Both cuts and both disclosure batches run the installed Community plan on their own snapshot.
 * A gap starts at the observation itself. Only its end belongs in the comparable evidence.
 * Probe the entire recipient prefix for absence. Both bounds of a real denial can be infinite.
 */
export function collectionRolesSql(at: string, pairs: string) {
  const roles = correlateSql(roleBatch, { at, pairs });
  return `WITH role_facts AS MATERIALIZED (
    SELECT r."realmId"::uuid AS realm, r.role, r.member, r.valid::tstzrange AS span,
      CASE WHEN r.member THEN (SELECT count(*) FROM (
        SELECT 1 FROM access.resource_denial d WHERE d.subject_id = r."realmId"::uuid LIMIT 1
      ) hit) > 0 ELSE false END AS probe
    FROM (${roles}) r
  )
  SELECT jsonb_agg(jsonb_build_array(realm,role,member,probe,
              CASE WHEN member THEN span::text ELSE upper(span)::text END) ORDER BY realm,role)::text AS witness,
         array_agg(realm ORDER BY realm) FILTER (WHERE role='member') AS realms,
         coalesce(array_agg(realm ORDER BY realm) FILTER (WHERE member),'{}'::uuid[]) AS active,
         coalesce(array_agg(realm ORDER BY realm) FILTER (WHERE probe),'{}'::uuid[]) AS probes,
         floor(extract(epoch FROM (min(upper(span)) FILTER (WHERE isfinite(upper(span)))))*1000)::bigint::text AS boundary
  FROM role_facts
  HAVING count(*)=2*jsonb_array_length(${pairs}::jsonb)
     AND bool_and(span @> ${at}::timestamptz AND (role='member' OR (role='owner' AND NOT member)))`;
}

export type CollectionRoles = Readonly<{
  pairs: string;
  witness: string;
  active: readonly string[];
  probeCount: number;
  validUntil: number | null;
  work: AccessWorkDimensions;
}>;

type Projection = {
  witness: string;
  realms: string[];
  active: string[];
  probes: string[];
  boundary: string | null;
};

export async function readCollectionRoles(
  client: Pick<PoolClient, 'query'>,
  accountId: string,
  at: string,
  charge: (work: AccessWorkDimensions) => void,
): Promise<CollectionRoles | null> {
  // Same complete account and both inverse ranges as permission preparation.
  charge({
    ...zero,
    statements: 1,
    nativeRows: 4 + 4 * MEMBERSHIP_LIMIT,
    nativePoints: 3,
    emptySeeks: 2,
    bytes: statementBytes(inverse) + 256 + 160 * MEMBERSHIP_LIMIT,
  });
  const groups = await nativeSourceQuery(client, inverse, { route: routeOf(accountId)!, account_id: accountId });
  if (!groups.length || groups.length > MEMBERSHIP_LIMIT) return null;
  const ids: string[] = [];
  for (const group of groups) {
    if (
      !group.complete ||
      group.accountId !== accountId ||
      group.kind !== 'realm' ||
      !group.id ||
      group.id === accountId ||
      routeOf(group.id) === null
    )
      return null;
    ids.push(group.id);
  }
  if (new Set(ids).size !== ids.length) return null;
  ids.sort();
  const input = { pairs: ids.map((realmId) => ({ realmId, accountId })), at };
  const bound = roleBatchWorkBound(input);
  if (!bound) return null;
  const pairs = JSON.stringify(roleBatchParameters(input).pairs);
  const sql = collectionRolesSql('$1', '$2');
  // Include the possible denial-prefix seek and aggregate per pair. The caller pays for
  // the containing statement separately when this subplan is inside Subject disclosure.
  const work = Object.freeze({
    ...zero,
    nativePoints: bound.points + ids.length,
    nativeRows: bound.rows + 8 * ids.length + 4,
    emptySeeks: bound.emptySeeks + ids.length,
    witnessKeys: ids.length * 2,
    bytes: bound.bytes + 1024 * ids.length,
  });
  charge({ ...work, statements: 1, bytes: work.bytes + statementBytes(sql) });
  const row = (await client.query<Projection>(sql, [at, pairs])).rows[0];
  if (!row?.witness || row.realms.length !== ids.length || row.realms.some((id, i) => id !== ids[i])) return null;
  const validUntil = row.boundary === null ? null : Number(row.boundary);
  if (validUntil !== null && !Number.isSafeInteger(validUntil)) return null;
  return Object.freeze({
    pairs,
    witness: row.witness,
    active: row.active,
    probeCount: row.probes.length,
    validUntil,
    work,
  });
}
