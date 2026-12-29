import type { Pool } from 'pg';
import { noEffect } from '../command/command.ts';
import { routeOf } from '../route/route.ts';
import { IdentityEpochStoreError } from '../semantic/contract/index.ts';
import type {
  IdentityIntent,
  IdentityJobRef,
  IdentityReceipt,
} from '../semantic/identity-adapters/identity-epoch-contract.ts';
import { agentIdentityMaintenance } from './adapters/bind.ts';

export type AccountReceipt = Exclude<IdentityReceipt, { kind: 'subject.merge' }>;
export type Source = {
  account: string;
  accountKind: 'actor' | 'organization';
  catalogue: string;
  receipt: AccountReceipt;
  intent: IdentityIntent;
  requestedBy: string;
  decidedBy: string | null;
  requestId: string | null;
  pendingReceipt: string;
  commandReceipt?: { kind: string; key: string };
  undo?: Awaited<ReturnType<typeof publishedAccountIdentityUndo>>;
  decision?: Awaited<ReturnType<typeof readOriginalAgentIdentityDecision>>;
  verificationReceipt?: string;
  disposition?: 'released' | 'revoked';
  reason?: string | null;
};
export type AccountIdentitySource = Readonly<{
  input: Readonly<{ intent: IdentityIntent; receipt: AccountReceipt }>;
  partition: number;
  epoch: number;
  position: bigint;
  transactionId: string;
  digest: string;
  workflowId: string;
  roles: readonly import('../semantic/erasure-producer.ts').SemanticCopyRole[];
}>;

export const keyOf = (receipt: AccountReceipt) => JSON.stringify([receipt.kind, receipt.account, receipt.receipt]);

export function accountIdentityUnavailable(detail: string): IdentityEpochStoreError {
  return new IdentityEpochStoreError('identity_epoch_unavailable', `Accounts source: ${detail}`);
}
export function accountRoute(receipt: AccountReceipt): number {
  const route = routeOf(receipt.account);
  if (route === null || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(receipt.receipt))
    throw new TypeError('Accounts source requires exact native UUIDs');
  return route;
}

/** Reversal may name only the actual prior published verification job, after released source verification. */
export async function publishedAccountIdentityUndo(
  pool: Pool,
  account: string,
  verificationReceipt: string,
): Promise<{
  job: IdentityJobRef;
  source: AccountIdentitySource;
}> {
  const receipt: AccountReceipt = { kind: 'account-agent.verify', account, receipt: verificationReceipt };
  const existing = await agentIdentityMaintenance().readUndo(pool, receipt);
  const maintenance = agentIdentityMaintenance();
  const identityEpochStore = maintenance.store();
  const saved = (
    await agentIdentityMaintenance().runTerminalCommand(
      pool,
      { maintenance: true, partition: agentIdentityMaintenance().jobPartition(existing.job) },
      async (tx) => noEffect(await identityEpochStore.readJob(tx, existing.job)),
    )
  ).value;
  const source = existing.source;
  if (
    !saved ||
    saved.state !== 'published' ||
    saved.mapping?.state !== 'complete' ||
    saved.participants['search-canonical-index']?.state !== 'complete' ||
    saved.participants['library-private-follow-counts']?.state !== 'complete'
  )
    throw accountIdentityUnavailable(`prior undo is unpublished ${keyOf(receipt)}`);
  const undo = Object.freeze({ job: Object.freeze(saved.ref), source });
  publishedUndos.add(undo);
  return undo;
}

/** Actual Global decision locator, resolved before the account home is acquired. */
export async function readOriginalAgentIdentityDecision(pool: Pool, requestId: string, receiptId: string) {
  const row = await agentIdentityMaintenance().withReadTransaction(
    pool,
    async (tx) =>
      (
        await tx.query<{
          request_id: string;
          account_id: string;
          account_kind: 'actor' | 'organization';
          catalogue_subject_id: string;
          requested_by: string;
          decided_by: string;
          epoch: number;
          position: string;
          transaction_id: string;
          native_receipt_key: string;
          request_digest: string;
          custody_id: string | null;
        }>(
          `SELECT r.request_id,r.account_id,r.account_kind,r.catalogue_subject_id,r.requested_by,r.decided_by,
        b.epoch,b.position::text,b.transaction_id,c.idempotency_key AS native_receipt_key,
        encode(c.request_digest,'hex') AS request_digest,w.custody_id
      FROM access.agent_verification_request r
      JOIN editorial.write_basis b ON b.partition_no=0 AND b.transaction_id=r.decision_receipt_id
        AND b.principal_kind='account' AND b.principal_id=r.decided_by
      JOIN core.receipt c ON c.partition_no=0 AND c.transaction_id=b.transaction_id
        AND c.principal_kind='account' AND c.principal_id=r.decided_by
        AND c.command_kind='access.agent-verification.approve' AND c.epoch=b.epoch AND c.position=b.position
      LEFT JOIN core.agent_identity_work w ON w.workflow_id=
        'accounts.agent-verification:' || r.request_id::text || ':' || r.decision_receipt_id::text
      JOIN core.partition p ON p.partition_no=0 AND p.write_state='active'
        AND p.epoch=b.epoch AND p.position>=b.position
      WHERE r.route=0 AND r.request_id=$1 AND r.decision_receipt_id=$2
        AND r.relationship='self' AND r.state IN ('approving','approved')`,
          [requestId, receiptId],
        )
      ).rows[0],
  );
  if (!row) throw accountIdentityUnavailable(`missing original Global decision ${requestId}:${receiptId}`);
  const decision = Object.freeze(row);
  originalDecisions.add(decision);
  return decision;
}
export type OriginalAgentIdentityDecision = Awaited<ReturnType<typeof readOriginalAgentIdentityDecision>>;
export function assertOriginalAgentIdentityDecision(decision: OriginalAgentIdentityDecision): void {
  if (!originalDecisions.has(decision)) throw new TypeError('Original Global decision custody required');
}
const originalDecisions = new WeakSet<object>();
const publishedUndos = new WeakSet<object>();

export function requireOriginalAccountIdentity(source: Source): void {
  if (
    source.receipt.kind === 'account-agent.verify' &&
    (!source.decision ||
      !originalDecisions.has(source.decision) ||
      source.decision.transaction_id !== source.receipt.receipt ||
      source.decision.account_id !== source.account ||
      source.decision.request_id !== source.requestId ||
      source.decision.catalogue_subject_id !== source.catalogue ||
      source.decision.requested_by !== source.requestedBy ||
      source.decision.decided_by !== source.decidedBy ||
      source.decision.account_kind !== source.accountKind)
  )
    throw new TypeError('Verification source requires actual released original Global decision custody');
  if (
    source.receipt.kind === 'account-agent.unverify' &&
    (!source.undo ||
      !publishedUndos.has(source.undo) ||
      source.intent.kind !== 'unmerge' ||
      source.undo.job.jobId !== source.intent.undoJob.jobId ||
      source.undo.job.epoch !== source.intent.undoJob.epoch ||
      source.undo.source.input.receipt.kind !== 'account-agent.verify' ||
      source.undo.source.input.receipt.account !== source.account ||
      source.undo.source.input.receipt.receipt !== source.verificationReceipt ||
      source.undo.source.input.intent.kind !== 'merge' ||
      source.undo.source.input.intent.survivor !== source.catalogue ||
      source.undo.source.input.intent.release !== source.intent.release)
  )
    throw new TypeError('Reversal source requires actual released published undo custody');
}
