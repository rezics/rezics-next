import { partitionReadClient, readSnapshotPartitions } from '../database/read-snapshot.ts';
import type { CommandTransaction } from '../command/command.ts';
import { declareCommandHistory } from '../history/application/index.ts';
import { ACCOUNT_ROLE_BITS } from '../history/contract/index.ts';
import type { AccessClient } from '../request/access.ts';
import { anchorRoute, partitionOf, routeOf } from '../route/route.ts';
import { agentIdentityMaintenance } from './adapters/bind.ts';
import { readAccountActionStates } from './account-viewer-actions.ts';
import readClaim from './agent-claim-read.sql';
import heldPenName from './agent-claim-exclusive.sql';
import pendingSelf from './agent-claim-self-pending.sql';
import insert from './agent-claim-insert.sql';

export type ClaimRelationship = 'pen_name' | 'representative';
export type ClaimVisibility = 'private' | 'public';
export type StoredClaim = {
  id: string;
  accountId: string;
  subjectId: string;
  relationship: ClaimRelationship;
  origin: 'created' | 'reviewed';
  visibility: ClaimVisibility;
  visibilityRevision: string;
  createdAt: string;
};

export class AgentVerificationConflictError extends Error {
  constructor() {
    super('The identity or verification request has changed');
    this.name = 'AgentVerificationConflictError';
  }
}

// The public Subject ID includes its route. Keep it independent from the
// public Account ID while retaining two bounded seeks for an owner's page.
export function penNameRoute(routeKey: Uint8Array, accountId: string) {
  return anchorRoute(routeKey, 'access.pen-name.v1/' + accountId);
}

export function claimHomes(route: number): number[] {
  return route === 0 ? [0] : [route, 0];
}

export async function declareAgentHistory(
  tx: CommandTransaction,
  kind: string,
  accountId: string,
  eventCount = 1,
  requester?: string | null,
) {
  const accounts = [{ accountId, accountRoute: routeOf(accountId)!, roles: ACCOUNT_ROLE_BITS.subject as number }];
  if (requester && requester !== accountId)
    accounts.push({
      accountId: requester,
      accountRoute: routeOf(requester)!,
      roles: ACCOUNT_ROLE_BITS['acting-human'],
    });
  await declareCommandHistory(tx, kind, {
    response: { artifactType: 'command-receipt/v1', accounts },
    events: Array.from({ length: eventCount }, () => ({ artifactType: 'outbox-event/v1' as const, accounts })),
  });
}

export function claimChanged(accountId: string, claimId: string) {
  return {
    type: 'com.rezics.access.agent-claim.changed.v1',
    subject: accountId,
    data: { accountId, claimId },
  };
}

export async function findClaim(client: AccessClient, accountId: string, claimId: string): Promise<StoredClaim | null> {
  const route = routeOf(claimId);
  if (route === null || routeOf(accountId) === null) return null;
  await partitionReadClient(client, partitionOf(route));
  const found = await readClaim.run(client, { route, account_id: accountId, claim_id: claimId });
  return ((Array.isArray(found) ? found[0] : found) ?? null) as StoredClaim | null;
}

export async function insertClaim(
  tx: CommandTransaction,
  input: Omit<StoredClaim, 'createdAt' | 'visibilityRevision'>,
  transactionId: string,
): Promise<StoredClaim> {
  const result = await insert.run(tx, {
    route: routeOf(input.id)!,
    claim_id: input.id,
    account_id: input.accountId,
    subject_id: input.subjectId,
    origin: input.origin,
    relationship: input.relationship,
    visibility: input.visibility,
    transaction_id: transactionId,
  });
  const row = Array.isArray(result) ? result[0] : result;
  if (!row) throw new AgentVerificationConflictError();
  return row as StoredClaim;
}

export function validBylineLabel(label: string): boolean {
  return (
    !!label.trim() &&
    Array.from(label).length <= 256 &&
    !/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(label)
  );
}

type Target = { type: string; label: string | null; linked: boolean; verified: boolean };
export function currentClaimLabel(relationship: ClaimRelationship, target: Target | undefined): string | null {
  if (!target?.label || !validBylineLabel(target.label)) return null;
  if (relationship === 'pen_name') return target.type === 'schema:Person' && !target.linked ? target.label : null;
  return !target.linked || target.verified ? target.label : null;
}

/** The Global decision runs SERIALIZABLE. Each exclusive path probes the other
 * path's active index, including real-time self approvals awaiting their merge.
 * No name comparison, profile update or work credit can reserve an identity.
 */
export async function approveAgentRelationship(
  tx: CommandTransaction,
  request: {
    id: string;
    accountId: string;
    accountKind: 'actor' | 'organization';
    catalogueSubjectId: string;
    relationship: 'self' | ClaimRelationship;
    visibility: ClaimVisibility;
  },
  transactionId: string,
): Promise<void> {
  const { relationship, accountId, catalogueSubjectId: subjectId } = request;
  await readSnapshotPartitions(tx, [partitionOf(routeOf(accountId)!), partitionOf(routeOf(subjectId)!)]);
  if (relationship !== 'representative') {
    for (const route of claimHomes(routeOf(subjectId)!)) {
      const held = await heldPenName.run(tx, { route, subject_id: subjectId });
      if (held?.claimed) throw new AgentVerificationConflictError();
    }
    if ((await pendingSelf.run(tx, { subject_id: subjectId }))?.pending) throw new AgentVerificationConflictError();
  }
  if (relationship === 'self') return;
  const [account] = await readAccountActionStates(tx, [accountId]);
  if (
    !account ||
    account.kind !== request.accountKind ||
    account.state !== 'active' ||
    account.fenced ||
    account.operatorAccountId !== null ||
    (relationship === 'pen_name' && account.kind !== 'actor')
  )
    throw new AgentVerificationConflictError();
  const subject = (await agentIdentityMaintenance().readClaimSubjects(tx, [subjectId])).get(subjectId);
  if (!currentClaimLabel(relationship, subject)) throw new AgentVerificationConflictError();
  await insertClaim(
    tx,
    {
      id: request.id,
      accountId,
      subjectId,
      relationship,
      visibility: request.visibility,
      origin: 'reviewed',
    },
    transactionId,
  );
}

/** Private Content port. This is attribution only. The caller independently
 * authenticates the writer and authorizes this particular manuscript change. */
export async function readManuscriptByline(
  client: AccessClient,
  accountId: string,
  claimId: string,
): Promise<{ subjectId: string; label: string } | null> {
  const claim = await findClaim(client, accountId, claimId);
  if (claim?.relationship !== 'pen_name') return null;
  await partitionReadClient(client, partitionOf(routeOf(accountId)!));
  const [account] = await readAccountActionStates(client, [accountId]);
  if (
    !account ||
    account.kind !== 'actor' ||
    account.operatorAccountId !== null ||
    account.state !== 'active' ||
    account.fenced
  )
    return null;
  const subjectId = claim.subjectId;
  const subjects = await agentIdentityMaintenance().readClaimSubjects(client, [subjectId]);
  const label = currentClaimLabel(claim.relationship, subjects.get(subjectId));
  return label ? { subjectId, label } : null;
}
