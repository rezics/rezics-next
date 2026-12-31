import type { CommandEvent, CommandTransaction } from '../command/command.ts';
import { nativeQueryValues, nativeSourceQuery } from '../database/native-source-query.ts';
import { bindCommandHistoryEvidence, declareEventHistory } from '../history/application/index.ts';
import type {
  HistoryArtifact,
  HistoryBarrier,
  HistoryReadiness,
  HistoryReceivingContext,
  HistoryTransaction,
} from '../history/contract/index.ts';
import { lifecycleRoles } from './lifecycle-history.ts';
import type { MainLifecyclePage } from './main-lifecycle-contract.ts';
import delivery from './main-lifecycle-delivery.sql';
import installed from './main-lifecycle-installed.sql';
import owner from './main-lifecycle-owner.sql';
import projection from './main-lifecycle-projection.sql';

/** The authenticated peer is a service. Each slot refers only to that
 * account and, for a tombstone, the operator carried by its original fence. */
export async function recordMainLifecycleHistory(
  tx: CommandTransaction,
  page: MainLifecyclePage,
  events: readonly CommandEvent[],
) {
  const last = page.rows.at(-1)!;
  const original = last.erasure;
  const terminal = original && original !== 'registration-expired' ? original : null;
  bindCommandHistoryEvidence(tx, []);
  await declareEventHistory(
    tx,
    events.map((event) => {
      const tombstone = event.type === 'com.rezics.access.account-tombstoned.v1';
      if (!event.subject || (tombstone && event.subject !== terminal?.accountId))
        throw new TypeError('Missing original lifecycle event subject');
      return {
        artifactType: 'outbox-event/v1',
        accounts: lifecycleRoles({
          subject: event.subject,
          operator: tombstone ? (terminal?.priorOperatorAccountId ?? null) : null,
        }),
      };
    }),
  );
  const parameters = nativeQueryValues(delivery, {
    partition_no: page.partition,
    source_epoch: page.epoch,
    revision: BigInt(last.revision),
    event_count: events.length,
    terminal_route: terminal?.route ?? null,
    terminal_account: terminal?.accountId ?? null,
  });
  const marker = await tx.query(delivery.sql, parameters);
  if (marker.rowCount !== 1) throw new Error('Missing Main lifecycle checkpoint');
}

export async function lockMainLifecycleProjection(tx: HistoryTransaction, barrier: HistoryBarrier): Promise<boolean> {
  if (!(await nativeSourceQuery(tx, installed, {}))?.installed) return false;
  const row = await nativeSourceQuery(tx, projection, {
    route: barrier.accountRoute,
    account_id: barrier.accountId,
    version: barrier.version,
    at: barrier.at,
  });
  return !!row;
}

/** Undefined leaves non-projection owners to their own receipt checks.
 * The outbox minimizer separately requires each consumer's delivery proof. */
export async function verifyMainLifecycleHistoryReadiness(
  tx: HistoryTransaction,
  artifact: HistoryArtifact,
  barrier: HistoryBarrier,
  _receiving?: HistoryReceivingContext,
): Promise<HistoryReadiness | undefined> {
  const key = artifact.locator;
  if (key.artifactType !== 'outbox-event/v1' || !(await nativeSourceQuery(tx, installed, {}))?.installed) return;
  const source = await nativeSourceQuery(tx, owner, {
    partition_no: key.partitionNo,
    position: BigInt(key.position),
    event_seq: key.eventSeq,
    account_id: barrier.accountId,
  });
  if (!source) return;
  const associated = artifact.accounts.some(
    (a) => a.accountId === barrier.accountId && a.accountRoute === barrier.accountRoute && a.roles !== 0,
  );
  return source.ready && associated ? { ready: true } : { ready: false, gap: 'main-lifecycle-delivery-unverified' };
}
