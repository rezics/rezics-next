import { agentIdentityMaintenance } from './adapters/bind.ts';
import {
  acceptTechnicalSource,
  verifyTechnicalSource,
  readAccountIdentitySource,
  readAccountIdentityTechnicalSource,
} from './agent-verification-identity-retention.ts';
import {
  accountIdentityUnavailable,
  accountRoute,
  keyOf,
  requireOriginalAccountIdentity,
  type AccountIdentitySource,
  type AccountReceipt,
  type Source,
} from './agent-verification-identity-original.ts';
import type { IdentitySourceConsumerReference } from '../semantic/identity-source-consumer-custody.ts';
import { cappedDeadlineFor, deadlineFor, withRequestDeadline } from '../request/deadline.ts';
/** Access-owned source history. These helpers are internal to the native identity bridge. */
import { createHash } from 'node:crypto';
import canonicalize from 'canonicalize';
import type { Pool } from 'pg';
import {
  currentCommand,
  noEffect,
  currentCommandReceipt,
  DEFAULT_REQUEST_DEADLINE_MS,
  type CommandTransaction,
} from '../command/command.ts';
import { partitionOf, routeOf } from '../route/route.ts';

import type {
  IdentityNativeReceipt,
  IdentityAdmissionInput,
  IdentityJobRef,
} from '../semantic/identity-adapters/identity-epoch-contract.ts';
import insert from './agent-verification-identity-insert.sql';
import {
  recoverMissingAccountIdentitySource,
  originalRecoveredAccountIdentitySource,
} from './agent-verification-identity-recovery.ts';
import { declareAgentIdentitySource, recordAgentIdentityWorkSource } from '../history/application/index.ts';
import { type AgentIdentitySourceKey } from '../history/contract/index.ts';

export {
  accountIdentityUnavailable,
  readAccountIdentitySource,
  readAccountIdentityTechnicalSource,
  type AccountIdentitySource,
};
export {
  assertOriginalAgentIdentityDecision,
  publishedAccountIdentityUndo,
  readOriginalAgentIdentityDecision,
  type OriginalAgentIdentityDecision,
} from './agent-verification-identity-original.ts';
export { assertAccountIdentitySource } from './agent-verification-identity-retention.ts';
export {
  ACCOUNT_IDENTITY_ACCEPTED_BINDING_DECLARATION,
  ACCOUNT_IDENTITY_FENCE_DECLARATION,
  ACCOUNT_IDENTITY_INTENT_DECLARATION,
  ACCOUNT_IDENTITY_ORIGINAL_SOURCE_DECLARATION,
  ACCOUNT_IDENTITY_REVERSAL_READ_DECLARATION,
  ACCOUNT_IDENTITY_REVERSAL_SETTLEMENT_DECLARATION,
  ACCOUNT_IDENTITY_REVERSAL_VERIFY_DECLARATION,
  ACCOUNT_IDENTITY_ROLE_INVENTORY_DECLARATION,
  ACCOUNT_IDENTITY_SOURCE_ADMISSION_DECLARATION,
  ACCOUNT_IDENTITY_SOURCE_DECLARATION,
  ACCOUNT_IDENTITY_TECHNICAL_FALLBACK_DECLARATION,
} from './agent-verification-identity-work.ts';

const ACCOUNT_IDENTITY_PUBLICATION_BUDGET_MS = 5_000;

const json = (value: unknown): string =>
  JSON.stringify(value, (_key, entry: unknown) => (typeof entry === 'bigint' ? entry.toString() : entry));
const normalized = (value: unknown) => canonicalize(JSON.parse(json(value)))!;
const digestOf = (input: IdentityAdmissionInput) =>
  createHash('sha256')
    .update(normalized([input.intent, input.receipt]))
    .digest('hex');
type OriginalIdentity = Readonly<{
  /** Identifies the actual serializer whose finite cut History owns. */
  writerKind: 'original' | 'recovery';
  key: AgentIdentitySourceKey;
  digest: string;
  partition: number;
  epoch: number;
  position: bigint;
  transactionId: string;
  workflowId: string;
  deliveryKey: string;
  handoff: Readonly<{
    partition: number;
    epoch: number;
    position: string;
    transactionId: string;
    eventType: string;
  }> | null;
  accounts: readonly import('../history/contract/locator.ts').AccountReference[];
}>;
const originalIdentities = new WeakMap<CommandTransaction, OriginalIdentity>();

/** History's data-only declaration verifier. Only this original writer issues the binding;
 * a historical source read, source UUID or a copied query method cannot issue it. */
export function originalAccountIdentitySource(
  tx: CommandTransaction,
  key: AgentIdentitySourceKey,
  digest: string,
): OriginalIdentity {
  const command = currentCommand(tx);
  const original = originalIdentities.get(tx) ?? originalRecoveredAccountIdentitySource(tx);
  if (
    !original ||
    original.transactionId !== command.transactionId ||
    original.digest !== digest ||
    original.key.route !== key.route ||
    original.key.accountId !== key.accountId ||
    original.key.direction !== key.direction ||
    original.key.receiptId !== key.receiptId
  )
    throw new TypeError('Identity association requires its actual original source writer');
  return original;
}

/** Record the immutable source and its SDK handoff in the ORIGINAL eventful account-home command. */
export async function recordAccountIdentitySource(tx: CommandTransaction, source: Source): Promise<void> {
  const command = currentCommand(tx);
  const route = accountRoute(source.receipt);
  if (command.partition !== partitionOf(route) || source.account !== source.receipt.account)
    throw new TypeError('Accounts source requires its original account-home transaction');
  if (source.pendingReceipt !== command.transactionId)
    throw new TypeError('Accounts source requires its original executor receipt');
  if (source.receipt.kind === 'account-agent.unverify' && source.receipt.receipt !== command.transactionId)
    throw new TypeError('Reversal source requires the original reversal transaction');
  requireOriginalAccountIdentity(source);
  const input = { intent: source.intent, receipt: source.receipt };
  if (
    (source.receipt.kind === 'account-agent.verify' &&
      (source.intent.kind !== 'merge' ||
        source.intent.redirected !== agentIdentityMaintenance().accountAgentId(source.account) ||
        source.intent.survivor !== source.catalogue ||
        !source.requestId ||
        !source.decidedBy)) ||
    (source.receipt.kind === 'account-agent.unverify' &&
      (source.intent.kind !== 'unmerge' ||
        source.intent.original !== agentIdentityMaintenance().accountAgentId(source.account) ||
        source.intent.verificationReceipt !== source.verificationReceipt))
  )
    throw new TypeError('Accounts source does not match its original decision');
  const undo = source.intent.kind === 'unmerge' ? source.intent.undoJob : null;
  const workflowId =
    source.receipt.kind === 'account-agent.verify'
      ? `accounts.agent-verification:${source.requestId}:${source.receipt.receipt}`
      : `accounts.agent-verification-reversal:${source.account}:${source.receipt.receipt}`;
  const commandReceipt =
    source.receipt.kind === 'account-agent.verify'
      ? { kind: 'access.agent-verification.pending', key: `${source.requestId}:pending` }
      : source.commandReceipt;
  if (!commandReceipt) throw new TypeError('Reversal source requires its original native command key');
  const actualReceipt = currentCommandReceipt(tx);
  if (
    actualReceipt.kind !== commandReceipt.kind ||
    actualReceipt.key !== commandReceipt.key ||
    actualReceipt.principal.kind !== 'account' ||
    actualReceipt.principal.id !== source.requestedBy
  )
    throw new TypeError('Accounts source requires its actual original native command receipt');
  const nativeReceiptKey = actualReceipt.storageKey;
  const inserted = await tx.query(insert.sql, [
    route,
    source.account,
    source.receipt.kind,
    source.receipt.receipt,
    agentIdentityMaintenance().accountAgentId(source.account),
    source.accountKind,
    source.catalogue,
    source.requestId,
    source.requestedBy,
    source.decidedBy,
    source.requestId ? 0 : null,
    source.requestId ? source.receipt.receipt : null,
    source.pendingReceipt,
    source.verificationReceipt ?? null,
    source.disposition ?? null,
    source.reason ?? null,
    source.intent.release,
    json(source.intent),
    digestOf(input),
    command.transactionId,
    undo?.jobId ?? null,
    undo?.epoch.toString() ?? null,
    keyOf(source.receipt),
    workflowId,
    command.partition,
    source.decision?.epoch ?? null,
    source.decision?.position ?? null,
    source.decision?.transaction_id ?? null,
    commandReceipt.kind,
    nativeReceiptKey,
    source.undo?.source.digest ?? null,
  ]);
  // A duplicate is possible only through the original native command receipt replay, which skips this body.
  // It must never rebind an existing historical source from a new command.
  if (inserted.rowCount !== 1) throw accountIdentityUnavailable(`conflicting original source ${keyOf(source.receipt)}`);
  const row = inserted.rows[0];
  const { ACCOUNT_ROLE_BITS: roles } = await import('../history/contract/contracts.ts');
  const { unionHistoryScope } = await import('../history/contract/record-vocabulary.ts');
  const ref = (accountId: string, mask: number) => ({ accountRoute: routeOf(accountId)!, accountId, roles: mask });
  const undoRoles =
    source.undo?.source.roles.map(({ account_id, role }) => {
      // This is the genuine released undo's closed Accounts vocabulary, not caller role text.
      const mask =
        role === 'subject'
          ? roles.subject
          : role === 'actor'
            ? roles.actor | roles.principal
            : role === 'editor'
              ? roles.reviewer
              : null;
      if (mask === null) throw new TypeError('Unknown original Accounts undo role');
      return ref(account_id, mask);
    }) ?? [];
  const key: AgentIdentitySourceKey = Object.freeze({
    route,
    accountId: source.account,
    direction: source.receipt.kind,
    receiptId: source.receipt.receipt,
  });
  const accounts = unionHistoryScope('command-receipt/v1', [
    ref(source.account, roles.subject),
    ref(source.requestedBy, roles.actor | roles.principal),
    ...(source.decidedBy ? [ref(source.decidedBy, roles.reviewer)] : []),
    ...(command.basis?.requestedBy ? [ref(command.basis.requestedBy, roles['acting-human'])] : []),
    ...undoRoles,
  ]).accounts;
  originalIdentities.set(
    tx,
    Object.freeze({
      writerKind: 'original',
      key,
      digest: row.intent_digest,
      partition: row.source_partition,
      epoch: row.source_epoch,
      position: BigInt(row.source_position),
      transactionId: row.source_transaction_id,
      workflowId,
      deliveryKey: keyOf(source.receipt),
      handoff: Object.freeze(
        source.decision
          ? {
              partition: 0,
              epoch: source.decision.epoch,
              position: source.decision.position,
              transactionId: source.decision.transaction_id,
              eventType: 'com.rezics.access.agent-verification.approved.v1',
            }
          : {
              partition: row.source_partition,
              epoch: row.source_epoch,
              position: String(row.source_position),
              transactionId: row.source_transaction_id,
              eventType: 'com.rezics.access.agent-verification.reversing.v1',
            },
      ),
      accounts: Object.freeze(accounts.map((account) => Object.freeze(account))),
    }),
  );
  await declareAgentIdentitySource(tx, key, digestOf(input));
  await recordAgentIdentityWorkSource(tx, source.receipt, source.decision?.custody_id ?? null);
}

export async function loadAccountIdentitySource(pool: Pool, receipt: AccountReceipt): Promise<AccountIdentitySource> {
  const deadline = deadlineFor(DEFAULT_REQUEST_DEADLINE_MS);
  return withRequestDeadline(deadline, async () => {
    const load = async () =>
      (
        await agentIdentityMaintenance().runTerminalCommand(
          pool,
          { maintenance: true, partition: partitionOf(accountRoute(receipt)), deadline },
          async (tx) => noEffect(await readAccountIdentitySource(tx, receipt)),
        )
      ).value;
    try {
      return await load();
    } catch (error) {
      if (!(await recoverMissingAccountIdentitySource(pool, receipt, error, deadline))) throw error;
      return load();
    }
  });
}

/** One bounded delivery/probe invocation. The original DBOS workflow owns durable sleeps/redrive. */
export function deliverAccountIdentity(pool: Pool, receipt: AccountReceipt): Promise<IdentityJobRef> {
  return withRequestDeadline(cappedDeadlineFor(ACCOUNT_IDENTITY_PUBLICATION_BUDGET_MS), () =>
    deliverAccountIdentityBounded(pool, receipt),
  );
}
async function deliverAccountIdentityBounded(pool: Pool, receipt: AccountReceipt): Promise<IdentityJobRef> {
  const source = await loadAccountIdentitySource(pool, receipt);
  const maintenance = agentIdentityMaintenance();
  const identityEpochStore = maintenance.store();
  const job = await identityEpochStore.prepareAdmission(pool, { maintenance: true }, source.input);
  await maintenance.resume(pool, job);
  await maintenance.waitPublished(pool, job);
  // Completion is independently read from actual native custody, never inferred from adapter return.
  const binding = await identityEpochStore.bindReceipt(pool, { maintenance: true }, source.input);
  const published = (
    await agentIdentityMaintenance().runTerminalCommand(
      pool,
      { maintenance: true, partition: agentIdentityMaintenance().jobPartition(job) },
      async (tx) => noEffect(await identityEpochStore.findJob(tx, receipt, binding)),
    )
  ).value;
  if (
    !published ||
    published.ref.jobId !== job.jobId ||
    published.ref.epoch !== job.epoch ||
    published.state !== 'published' ||
    published.mapping?.state !== 'complete' ||
    published.participants['search-canonical-index']?.state !== 'complete' ||
    published.participants['library-private-follow-counts']?.state !== 'complete'
  )
    throw accountIdentityUnavailable(`publication pending ${keyOf(receipt)}`);
  return job;
}

/** Effects-free publication probe; retained history and unrelated jobs are never scanned. */
export function probeAccountIdentityPublication(pool: Pool, receipt: AccountReceipt): Promise<IdentityJobRef> {
  return withRequestDeadline(cappedDeadlineFor(ACCOUNT_IDENTITY_PUBLICATION_BUDGET_MS), () =>
    probeAccountIdentityPublicationBounded(pool, receipt),
  );
}
async function probeAccountIdentityPublicationBounded(pool: Pool, receipt: AccountReceipt): Promise<IdentityJobRef> {
  const source = await loadAccountIdentitySource(pool, receipt);
  const maintenance = agentIdentityMaintenance();
  const identityEpochStore = maintenance.store();
  const binding = await maintenance.lookupBinding(pool, { maintenance: true }, source.input);
  if (!binding) throw accountIdentityUnavailable(`missing published binding ${keyOf(receipt)}`);
  const saved = (
    await agentIdentityMaintenance().runTerminalCommand(
      pool,
      { maintenance: true, partition: agentIdentityMaintenance().jobPartition(binding.job) },
      async (tx) => noEffect(await identityEpochStore.findJob(tx, receipt, binding)),
    )
  ).value;
  if (
    !saved ||
    saved.state !== 'published' ||
    saved.mapping?.state !== 'complete' ||
    saved.participants['search-canonical-index']?.state !== 'complete' ||
    saved.participants['library-private-follow-counts']?.state !== 'complete'
  )
    throw accountIdentityUnavailable(`publication pending ${keyOf(receipt)}`);
  return saved.ref;
}

/** Same-home accepted technical custody; never admission, erasure completion or permission. */
export async function acceptAccountIdentityTechnicalSource(
  tx: CommandTransaction,
  reference: IdentitySourceConsumerReference,
): Promise<IdentityNativeReceipt | null> {
  return acceptTechnicalSource(tx, reference);
}

/** Re-lock the durable receiver in the enclosing source-home command. */
export async function verifyAccountIdentityTechnicalSource(
  tx: CommandTransaction,
  reference: IdentitySourceConsumerReference,
  receiving: IdentityNativeReceipt,
): Promise<boolean> {
  return verifyTechnicalSource(tx, reference, receiving);
}

export {
  readAccountIdentityReversalSettlement,
  verifyAccountIdentityReversalSettlement,
  type AccountIdentityReversalSettlement,
} from './agent-verification-identity-reversal.ts';
