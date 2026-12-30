import type { Pool, PoolClient } from 'pg';
import { COMMITTED_CONTINUATION_PURPOSE, type CommittedContinuations } from '../access/committed-continuations.ts';
import { committedContinuationDigest } from '../access/continuation-binding.ts';
import { openNativeErasureInTransaction } from '../access/erasure-native.ts';
import { sessionRevocationContinuation } from '../access/lifecycle-review-source.ts';
import { createOrganizationCloseRunner } from '../access/organization-close-work.ts';
import type { CommittedSessionRevocationWorkflow } from '../access/session-revocation-work.ts';
import { jsonParameter } from '../database/json.ts';
import { beginTransaction, rollbackTransaction, withConnection } from '../database/pool.ts';
import { accountEventTypes } from '../events/account-events.ts';
import { effectWorkflowId } from '../events/effect-workflow-id.ts';
import { projectBatch, type CloudEvent, type Envelope } from '../events/log.ts';
import { createRelayDiscovery } from '../events/relay-discovery.ts';
import { admitSharedHistory } from '../history/adapters/shared-history.ts';
import { partitionOf, routeOf } from '../route/contract.ts';
import { seal, type KeyRing } from '../tokens/seal.ts';
import complete from './platform-effect-complete.sql';
import observed from './platform-effect-observed.sql';
import source from './platform-erasure-source.sql';

const TOMBSTONE = 'com.rezics.access.account-tombstoned.v1';
const SUSPENDED = 'com.rezics.access.account.suspended.v1';
const REINSTATED = 'com.rezics.access.account.reinstated.v1';
const DELETION = ['account_erasure', 'account_erasure_native', 'shared_history'];
const OPERATOR = 'operator_fence';
const SESSIONS = 'suspension_auth';
const ORGANIZATION = 'organization_close';

export type PlatformContinuations = {
  operators: Pick<CommittedContinuations, 'continueCommittedPage'>;
  referenceKeys: KeyRing;
  sessions: CommittedSessionRevocationWorkflow;
};

function requireSource(value: unknown): asserts value {
  if (!value) throw new Error('Platform effect source or receiving proof unavailable');
}

async function record(tx: PoolClient, envelope: Envelope, consumer: string) {
  const id = effectWorkflowId(envelope, 0, consumer);
  const saved = await complete.run(tx, {
    partition_no: envelope.partition,
    position: envelope.position,
    consumer,
    workflow_id: id,
  });
  requireSource(saved?.received);
}

type AccountEffect = {
  accountId: string;
  receiptId: string;
  minimumAuthnEpoch: string;
  continuationOperationKey?: string;
};

async function admitDeletion(pool: Pool, envelope: Envelope, route: number, data: AccountEffect, prior: Set<string>) {
  const input = {
    route,
    account_id: data.accountId,
    receipt_id: data.receiptId,
    floor: BigInt(data.minimumAuthnEpoch),
    partition_no: envelope.partition,
    position: envelope.position,
    epoch: envelope.epoch,
    event_id: envelope.events[0]!.id,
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
      for (const name of DELETION) if (!prior.has(name)) await record(tx, envelope, name);
      if (organization && original.complete && !prior.has(ORGANIZATION)) await record(tx, envelope, ORGANIZATION);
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
  await withConnection(pool, (tx) => record(tx, envelope, ORGANIZATION));
  return true;
}

function needsApplication(event: CloudEvent) {
  return event.type === TOMBSTONE || event.type === SUSPENDED || event.type === REINSTATED;
}

/** No Kernel executor runs here. Consume only the installed Account producer
 * set, including during recovery where a wider catalogue may be loaded. */
export function createPlatformEffectsStep(pool: Pool, continuations?: PlatformContinuations) {
  const discover = createRelayDiscovery(pool);
  const types = new Set([...Object.keys(accountEventTypes()), 'com.rezics.history.minimized.v1']);
  let pending: number[] = [];
  // At most one page hint per home. Losing it replays immutable native pages
  // from the root. Each continuation revalidates the preceding page.
  const pages = new Map<number, { id: string; cursor: string; previous: string }>();

  async function apply(envelopes: readonly Envelope[]) {
    const first = envelopes[0]!;
    const partition = first.partition;
    const next = envelopes.findIndex(({ events }) =>
      events.some((event) => !types.has(event.type) || needsApplication(event)),
    );
    const length = next < 0 ? envelopes.length : Math.max(1, next);
    const receipts = await observed.run(pool, {
      partition_no: partition,
      first: first.position,
      last: envelopes[length - 1]!.position,
    });
    if (next !== 0) {
      const prefix = receipts[0] ? Number(receipts[0].position - first.position) : length;
      requireSource(prefix > 0);
      return { appliedEnvelopes: prefix };
    }
    const event = first.events[0]!;
    requireSource(first.events.length === 1 && types.has(event.type));
    const data = event.data as AccountEffect;
    const { accountId, receiptId, continuationOperationKey: operationKey } = data;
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
    const prior = new Set<string>();
    for (const row of receipts) {
      requireSource(
        row.event_seq === 0 &&
          owners.includes(row.consumer) &&
          row.state === 'completed' &&
          row.coordinate_only &&
          row.workflow_id === effectWorkflowId(first, 0, row.consumer),
      );
      prior.add(row.consumer);
    }
    if (event.type === TOMBSTONE) {
      const done = await admitDeletion(pool, first, route, data, prior);
      return { appliedEnvelopes: done ? 1 : 0 };
    }
    if (!operationKey || prior.size === owners.length) return { appliedEnvelopes: 1 };
    requireSource(continuations);
    const input = { accountId, operationKey };
    // Read the fixed original only. The public continuation view also
    // materializes all derived children, which may span many operator pages.
    const root = await sessionRevocationContinuation(pool, Date.now() + 10_000, input);
    requireSource(root && root.barrierReceiptId === receiptId && root.minimumAuthnEpoch === data.minimumAuthnEpoch);
    let sessionsPending = false;
    if (event.type === SUSPENDED && !prior.has(SESSIONS)) {
      try {
        await continuations.sessions.resumeCommittedSessionRevocation(input);
        await withConnection(pool, (tx) => record(tx, first, SESSIONS));
      } catch {
        // The operator's subjects still need their fences during an Auth outage.
        sessionsPending = true;
      }
    }
    if (!prior.has(OPERATOR)) {
      const reference = seal(continuations.referenceKeys, COMMITTED_CONTINUATION_PURPOSE, {
        route,
        continuationId: root.continuationId,
        digest: committedContinuationDigest(root),
      });
      const hint = pages.get(partition);
      const page = hint?.id === event.id ? hint : undefined;
      const result = await continuations.operators.continueCommittedPage(reference, page?.cursor, page?.previous);
      if (result.next) {
        pages.set(partition, { id: event.id, cursor: result.next, previous: result.pageKey });
        return { appliedEnvelopes: 0 };
      }
      pages.delete(partition);
      await withConnection(pool, (tx) => record(tx, first, OPERATOR));
    }
    requireSource(!sessionsPending);
    return { appliedEnvelopes: 1 };
  }

  return async () => {
    if (!pending.length) {
      const homes = (await discover(['effects'])).get('effects')!;
      pending = homes.map((home) => home.partition_no).reverse();
    }
    // Retire the scheduling hint before attempting the home. A damaged
    // envelope cannot starve other homes or move its own checkpoint.
    const partition = pending.pop();
    if (partition === undefined) return false;
    const result = await projectBatch(pool, { partition, consumer: 'effects', envelopes: 32, apply });
    if (result.status === 'stopped' && result.envelopes === 0)
      throw new Error('Platform effects stopped at an invalid source envelope');
    return result.status !== 'busy' && result.envelopes > 0;
  };
}
