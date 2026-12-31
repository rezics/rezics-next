import type { Pool, PoolClient } from 'pg';
import { systemClock } from '../clock.ts';
import { jsonParameter } from '../database/json.ts';
import { beginTransaction, rollbackTransaction, withConnection } from '../database/pool.ts';
import type { CloudEvent, Envelope } from '../events/log.ts';
import type { HistoryComposition } from '../history/contract/index.ts';
import type { Access } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/contract.ts';
import { seal, type KeyRing } from '../tokens/seal.ts';
import { COMMITTED_CONTINUATION_PURPOSE, createCommittedContinuations } from './committed-continuations.ts';
import { committedContinuationDigest } from './continuation-binding.ts';
import { advanceDueErasure } from './erasure-dispatch.ts';
import { openNativeErasureInTransaction } from './erasure-native.ts';
import { openErasureOperationalClient } from './erasure-operational-client.ts';
import { sessionRevocationContinuation } from './lifecycle-review-source.ts';
import { createOrganizationCloseRunner } from './organization-close-work.ts';
import type { CommittedSessionRevocationWorkflow } from './session-revocation-work.ts';
import source from './platform-erasure-source.sql';

const TOMBSTONE = 'com.rezics.access.account-tombstoned.v1';
const SUSPENDED = 'com.rezics.access.account.suspended.v1';
const REINSTATED = 'com.rezics.access.account.reinstated.v1';
const DELETION = ['account_erasure', 'account_erasure_native', 'shared_history'];
const OPERATOR = 'operator_fence';
const SESSIONS = 'suspension_auth';
const ORGANIZATION = 'organization_close';

export type PlatformAuthorities = {
  access: Access;
  referenceKeys: KeyRing;
  sessions: CommittedSessionRevocationWorkflow;
};
type RecordReceipt = (tx: PoolClient, owner: string) => Promise<void>;
type AdmitHistory = HistoryComposition['admitSharedHistory'];

function requireSource(value: unknown): asserts value {
  if (!value) throw new Error('Platform effect source or receiving proof unavailable');
}

type AccountEffect = {
  accountId: string;
  receiptId: string;
  minimumAuthnEpoch: string;
  continuationOperationKey?: string;
};

async function admitDeletion(
  pool: Pool,
  envelope: Envelope,
  route: number,
  data: AccountEffect,
  prior: ReadonlySet<string>,
  record: RecordReceipt,
  admitSharedHistory: AdmitHistory,
) {
  const input = {
    route,
    account_id: data.accountId,
    receipt_id: data.receiptId,
    floor: BigInt(data.minimumAuthnEpoch),
    partition_no: envelope.partition,
    position: envelope.position,
    epoch: envelope.epoch,
    event_id: envelope.events[0]!.id,
    companion_id: envelope.events[1]?.id ?? null,
    payload: jsonParameter(data),
  };
  const closing = await withConnection(pool, async (tx) => {
    await beginTransaction(tx, tx, 'BEGIN');
    try {
      const original = await source.run(tx, input);
      requireSource(original);
      const organization = original.kind === 'organization';
      if (prior.has(ORGANIZATION)) requireSource(organization && original.complete !== false);
      else if (organization) requireSource(original.step !== null);
      // The coordinator already owns the exact locked erasure. Admit the
      // other two durable jobs and their source dispositions in this commit.
      if (prior.has('account_erasure_native')) requireSource(original.hasProgress);
      else await openNativeErasureInTransaction(tx, data.accountId);
      if (prior.has('shared_history')) requireSource(original.hasHistory);
      else await admitSharedHistory(tx, data.accountId, Bun.randomUUIDv7());
      for (const name of DELETION) if (!prior.has(name)) await record(tx, name);
      if (organization && original.complete && !prior.has(ORGANIZATION)) await record(tx, ORGANIZATION);
      await tx.query('COMMIT');
      return organization && !original.complete ? original.step : null;
    } catch (error) {
      await rollbackTransaction(tx);
      throw error;
    }
  });
  if (closing === null) return true;
  // Page receipts and the native close cursor survive a lost checkpoint.
  const result = await createOrganizationCloseRunner({ pool }).step(data.accountId, closing);
  if (result.next !== null) return false;
  await withConnection(pool, (tx) => record(tx, ORGANIZATION));
  return true;
}

function needsApplication(event: CloudEvent) {
  return event.type === TOMBSTONE || event.type === SUSPENDED || event.type === REINSTATED;
}

/** Standalone Account has durable dispatch rows and no Kernel executor. */
export function createPlatformErasureAccess(
  pool: Pool,
  admitSharedHistory: AdmitHistory,
  authorities?: PlatformAuthorities,
) {
  const operators =
    authorities &&
    createCommittedContinuations({
      pool,
      access: authorities.access,
      referenceKeys: authorities.referenceKeys,
      clock: systemClock,
    });
  // At most one page hint per home. Losing it replays immutable native pages
  // from the root. Each continuation revalidates the preceding page.
  const pages = new Map<number, { id: string; cursor: string; previous: string }>();

  async function receive(first: Envelope, prior: ReadonlySet<string>, record: RecordReceipt) {
    const { partition } = first;
    const event = first.events[0]!;
    // Slot zero is the native command. Only organization deletion has a
    // companion. The source lock verifies its identity and bytes below.
    requireSource(first.events.length === 1 || (event.type === TOMBSTONE && first.events.length === 2));
    const data = event.data as AccountEffect;
    const { accountId, receiptId, continuationOperationKey: operationKey } = data;
    const companion = first.events[1];
    if (companion) {
      requireSource(
        companion.type === 'com.rezics.access.account-updated.v1' &&
          companion.subject === accountId &&
          companion.id !== event.id &&
          companion.data !== null &&
          typeof companion.data === 'object' &&
          Object.keys(companion.data).length === 1 &&
          'accountId' in companion.data &&
          companion.data.accountId === accountId,
      );
    }
    const route = routeOf(accountId);
    requireSource(route !== null && partitionOf(route) === partition && event.subject === accountId);
    const owners =
      event.type === TOMBSTONE
        ? [...DELETION, ORGANIZATION]
        : !operationKey
          ? []
          : event.type === SUSPENDED
            ? [OPERATOR, SESSIONS]
            : [OPERATOR];
    for (const name of prior) requireSource(owners.includes(name));
    if (event.type === TOMBSTONE) return admitDeletion(pool, first, route, data, prior, record, admitSharedHistory);
    if (!operationKey || prior.size === owners.length) return true;
    requireSource(authorities && operators);
    const input = { accountId, operationKey };
    // Read the fixed original only. The public continuation view also
    // materializes all derived children, which may span many operator pages.
    const root = await sessionRevocationContinuation(pool, Date.now() + 10_000, input);
    requireSource(root && root.barrierReceiptId === receiptId && root.minimumAuthnEpoch === data.minimumAuthnEpoch);
    let sessionsPending = false;
    if (event.type === SUSPENDED && !prior.has(SESSIONS)) {
      try {
        await authorities.sessions.resumeCommittedSessionRevocation(input);
        await withConnection(pool, (tx) => record(tx, SESSIONS));
      } catch {
        // The operator's subjects still need their fences during an Auth outage.
        sessionsPending = true;
      }
    }
    if (!prior.has(OPERATOR)) {
      const reference = seal(authorities.referenceKeys, COMMITTED_CONTINUATION_PURPOSE, {
        route,
        continuationId: root.continuationId,
        digest: committedContinuationDigest(root),
      });
      const hint = pages.get(partition);
      const page = hint?.id === event.id ? hint : undefined;
      const result = await operators.continueCommittedPage(reference, page?.cursor, page?.previous);
      if (result.next) {
        pages.set(partition, { id: event.id, cursor: result.next, previous: result.pageKey });
        return false;
      }
      pages.delete(partition);
      await withConnection(pool, (tx) => record(tx, OPERATOR));
    }
    requireSource(!sessionsPending);
    return true;
  }

  return {
    handles: needsApplication,
    receive,
    native: () => advanceDueErasure(pool, 'native'),
    coordinator: () => advanceDueErasure(pool, 'coordinator'),
  };
}

export function openPlatformErasureClient(pool: Pool) {
  return openErasureOperationalClient(pool, { preserveSchedules: true });
}
