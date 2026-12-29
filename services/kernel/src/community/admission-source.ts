import type { Pool } from 'pg';
import type { Access, AccessClient, AccountActor } from '../request/access.ts';
import { ProblemError } from '../http/problem-error.ts';
import { routeOf } from '../route/route.ts';
import type { KeyRing } from '../tokens/seal.ts';
import type { WorkClient } from '../work/client.ts';
import { TERMINAL_WORKFLOW_STATUSES } from '../work/retention.ts';
import { readNativeAccountStates } from './domain-ports.ts';
import { withManagementReadConnection } from './management-read-connection.ts';
import type { AdmissionEntry, OwnAdmission } from './admission-contract.ts';
import type { RealmJoinPolicy } from './realm-policy.ts';
import point from './admission-point.sql';
import readStatus from './membership-workflow-status.sql';

export type AdmissionDependencies = {
  pool: Pool;
  clock: () => Date;
  access: Access;
  tokens: KeyRing;
  workClient: () => Promise<WorkClient>;
};
export type AdmissionKey = { route: number; realm_id: string; account_id: string; at: string };
export type AdmissionRow = NonNullable<Awaited<ReturnType<typeof point.run>>>;
export type PositiveDecision = { action: 'invite' } | { action: 'approve'; id: string };

export const missing = () => new ProblemError('not_found');
export const conflict = () => new ProblemError('conflict');
export function realmResource(realmId: string) {
  const route = routeOf(realmId);
  if (route === null) throw missing();
  return { route, id: realmId };
}

export function joinPolicy(policy: string): RealmJoinPolicy {
  if (policy === 'open' || policy === 'approval_required' || policy === 'invite_only' || policy === 'closed')
    return policy;
  throw missing();
}

export function entryKind(kind: string): AdmissionEntry['kind'] {
  if (kind === 'invitation' || kind === 'request') return kind;
  throw missing();
}

export function entryState(row: AdmissionRow): AdmissionEntry['state'] {
  switch (row.state) {
    case 'pending':
      return row.live && (row.kind !== 'invitation' || row.operation_id) ? 'pending' : 'expired';
    case 'approved':
    case 'accepted':
    case 'withdrawn':
    case 'rejected':
    case 'declined':
    case 'revoked':
    case 'expired':
      return row.state;
    default:
      throw missing();
  }
}

export function canApply(policy: string, discoverability: string): boolean {
  return policy === 'approval_required' && (discoverability === 'listed' || discoverability === 'unlisted');
}

export function canInvite(policy: string): boolean {
  return policy === 'approval_required' || policy === 'invite_only';
}

export async function activeAccounts(pool: Pool, ids: readonly string[], deadline: number) {
  if (ids.length === 0) return new Map<string, bigint>();
  const accounts = await withManagementReadConnection(pool, deadline, (client) => readNativeAccountStates(client, ids));
  const active = new Map<string, bigint>();
  for (const account of accounts) {
    if (account.kind === 'actor' && account.state === 'active' && account.fenced === false)
      active.set(account.id, BigInt(account.minimumAuthnEpoch));
  }
  return active;
}

export async function activeAccount(pool: Pool, accountId: string, deadline: number, actor?: AccountActor) {
  if (routeOf(accountId) === null) return false;
  const floor = (await activeAccounts(pool, [accountId], deadline)).get(accountId);
  return (
    floor !== undefined &&
    (!actor ||
      (actor.accountId === accountId &&
        Number.isSafeInteger(actor.authnEpoch) &&
        actor.authnEpoch > 0 &&
        BigInt(actor.authnEpoch) >= floor))
  );
}

/** Membership is established by its current interval. An operation or its
 * terminal status alone never establishes membership, even on a successful retry. */
export async function settlement(
  client: AccessClient,
  row: AdmissionRow | null,
  member: boolean,
): Promise<OwnAdmission['settlement']> {
  if (member) return 'joined';
  if (!row || (row.state !== 'approved' && row.state !== 'accepted')) return 'none';
  if (row.published) return 'ended';
  if (!row.workflow_id) return 'failed';
  const work = await readStatus.run(client, { id: row.workflow_id });
  if (!work) return row.past_enqueue_grace ? 'failed' : 'processing';
  return typeof work.status === 'string' && (TERMINAL_WORKFLOW_STATUSES as readonly string[]).includes(work.status)
    ? 'failed'
    : 'processing';
}

export async function currentEntry(client: AccessClient, key: AdmissionKey, epoch: string) {
  const row = await point.run(client, key);
  return row?.admission_epoch === epoch ? row : null;
}
