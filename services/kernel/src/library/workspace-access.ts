import type { PoolClient } from 'pg';
import { GLOBAL_CONTEXT } from '../access/gates/catalogue.ts';
import { ProblemError } from '../http/problem-error.ts';
import { partitionOf, routeOf } from '../route/route.ts';

export type WorkspaceActor = { accountId: string; deadline: number; delegated: boolean; readPurchases: boolean };
export type Visit = {
  ownerId: string;
  actor: WorkspaceActor;
  role: 'owner' | 'curator' | 'member';
  organization: boolean;
  membership: string | null;
  node: string;
};
export function deny(): never {
  throw new ProblemError('forbidden');
}
export function missing(): never {
  throw new ProblemError('not_found');
}
export function conflict(): never {
  throw new ProblemError('conflict');
}
export function invalid(): never {
  throw new ProblemError('invalid_request');
}

async function ensureHomes(tx: Pick<PoolClient, 'query'>, node: string, ids: string[]) {
  const homes = [...new Set(ids.map((id) => partitionOf(routeOf(id) ?? deny())))];
  const owned = await tx.query(
    "SELECT partition_no FROM core.partition WHERE partition_no=ANY($1::integer[]) AND node=$2 AND write_state='active' ORDER BY partition_no FOR SHARE",
    [homes, node],
  );
  if (owned.rowCount !== homes.length) throw new ProblemError('partition_unavailable');
}

// Bind assignments to a particular membership interval. Leaving and later rejoining must
// never revive an old seat. An inactive or suspended account cannot use the current interval.
export async function membership(tx: Pick<PoolClient, 'query'>, ownerId: string, id: string, node: string) {
  await ensureHomes(tx, node, [id]);
  return (
    (
      await tx.query<{ role: string; key: string }>(
        `WITH locked AS MATERIALIZED (
 SELECT m.row_key AS key,m.role,m.valid FROM access.organization_member m
 JOIN access.account a ON a.route=$3 AND a.account_id=m.member_account_id
 WHERE m.route=$1 AND m.organization_id=$2 AND m.member_account_id=$4
 AND a.state='active' AND NOT a.authn_fenced AND m.valid @> statement_timestamp() FOR SHARE OF m,a
 ) SELECT key,role FROM locked WHERE valid @> clock_timestamp() LIMIT 1`,
        [routeOf(ownerId), ownerId, routeOf(id), id],
      )
    ).rows[0] ?? deny()
  );
}

export async function enterWorkspace(
  tx: Pick<PoolClient, 'query'>,
  node: string,
  ownerId: string,
  actor: WorkspaceActor,
): Promise<Visit> {
  const self = ownerId === actor.accountId;
  await ensureHomes(tx, node, [ownerId, actor.accountId, GLOBAL_CONTEXT.id]);
  const accounts = await tx.query<{ account_id: string; kind: string }>(
    `
 SELECT account_id,kind FROM access.account
 WHERE ((route=$1 AND account_id=$2) OR (route=$3 AND account_id=$4))
 AND state='active' AND NOT authn_fenced ORDER BY route,account_id FOR SHARE`,
    [routeOf(ownerId), ownerId, routeOf(actor.accountId), actor.accountId],
  );
  const owner = accounts.rows.find((a) => a.account_id === ownerId);
  if (!owner || accounts.rows.length !== (self ? 1 : 2)) return deny();
  if (self) {
    // Organization authority comes from the current member, never a bare organization ID.
    if (owner.kind === 'organization') return deny();
    return { ownerId, actor, node, role: 'owner', organization: false, membership: null };
  }
  if (owner.kind !== 'organization') return deny();
  const member = await membership(tx, ownerId, actor.accountId, node);
  const curator =
    member.role === 'owner'
      ? false
      : !!(
          await tx.query(
            'SELECT 1 FROM library.test_workspace_curator WHERE owner_id=$1 AND member_id=$2 AND membership=$3 FOR SHARE',
            [ownerId, actor.accountId, member.key],
          )
        ).rowCount;
  return {
    ownerId,
    actor,
    node,
    organization: true,
    membership: member.key,
    role: member.role === 'owner' ? 'owner' : curator ? 'curator' : 'member',
  };
}

export function manage(visit: Visit) {
  if (visit.role !== 'owner' || visit.actor.delegated) deny();
}

export async function purchaseAccess(tx: Pick<PoolClient, 'query'>, visit: Visit) {
  if (!visit.actor.readPurchases || visit.actor.delegated || visit.role !== 'owner') return false;
  const result = await tx.query(
    `WITH locked AS MATERIALIZED (
 SELECT action,valid FROM access.resource_grant WHERE route=0 AND resource_id=$1 AND subject_id=$2
 AND subject_kind='identity' AND subject_role='' AND action IN ('gate:economy','gate:purchases')
 AND valid @> statement_timestamp() FOR SHARE
 ) SELECT DISTINCT action FROM locked WHERE valid @> clock_timestamp()`,
    [GLOBAL_CONTEXT.id, visit.ownerId],
  );
  return result.rowCount === 2;
}
