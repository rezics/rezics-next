import { LifecycleDeniedError } from '../access/contract/errors.ts';
import { authoritativeTimeValue, noEffect, runCommand } from '../command/command.ts';
import { nativeReceiptKeyCandidates } from '../command/receipt-key.ts';
import { jsonParameter } from '../database/json.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import { observeRetiredLibraryBulkReceipts } from '../history/application/index.ts';
import { partitionOf, routeOf, ROUTES } from '../route/route.ts';
import type { WorkContext } from '../work/registry.ts';
import { shareAccount } from './access-port.ts';
import { BULK_CHANGED_EVENT } from './collection-bulk-operation.ts';
import { workStepDeadline } from './collection-command-work.ts';
import { nextMaintenanceRoute } from './maintenance-route-sweep.ts';
import { registerLibrarySweep } from './native-maintenance.ts';
import nextOperation from './collection-bulk-expiry-next.sql';
import lockOperation from './collection-bulk-expiry-lock.sql';
import lockHome from './collection-bulk-expiry-home.sql';
import targets from './collection-bulk-expiry-targets.sql';
import releaseLocal from './collection-bulk-expiry-local.sql';
import releaseRemote from './collection-bulk-expiry-remote.sql';
import finish from './collection-bulk-expiry-finish.sql';

type Position = {
  operationId: string;
  expiresAt: string;
  page?: { ordinal: bigint; revision: bigint };
};

type Sweep = {
  from: number;
  cutoff: string;
  after?: Position;
  selected?: { route: number; operation?: Position };
};

/** One live owner, one locked header, at most 100 raw target keys. Only the
 * executor sees the cursor. Tombstoned accounts stay with terminal erasure. */
export async function expireCollectionBulkPage(
  deps: Pick<WorkContext, 'pool' | 'clock'>,
  route: number,
  after?: Position,
  cutoff = deps.clock().toISOString(),
  selected?: (position: Position) => void,
): Promise<Position | null> {
  const deadline = workStepDeadline();
  const due = await withBoundedReadConnection(deps.pool, deadline, (client) =>
    nativeSourceQuery(client, nextOperation, {
      route,
      cutoff,
      after_at: after?.expiresAt ?? null,
      after_id: after?.operationId ?? null,
      resume: after?.page !== undefined,
    }),
  );
  if (!due) return null;
  const { operationId, expiresAt, accountId } = due;
  const next = { operationId, expiresAt };
  const page = after?.operationId === operationId && after.expiresAt === expiresAt ? after.page : undefined;
  selected?.(next);
  const key = { route, operation_id: operationId, account_id: accountId };
  let live = false;
  const result = await runCommand<Position>(
    deps.pool,
    {
      maintenance: true,
      partition: partitionOf(route),
      clock: deps.clock,
      deadline,
      authorization: {
        action: 'library:bulk-retention',
        resource: { route, id: accountId },
        denied: () => new Error('Bulk retention account fence unavailable'),
        async authorize(tx) {
          live = false;
          try {
            await shareAccount(tx, accountId);
            live = true;
          } catch (error) {
            if (!(error instanceof LifecycleDeniedError)) throw error;
          }
          return 'execute';
        },
      },
    },
    async (tx, command) => {
      if (!live) return noEffect(next);
      const root = await nativeSourceQuery(tx, lockOperation, {
        ...key,
        expires_at: expiresAt,
        now_at: authoritativeTimeValue(command.time),
      });
      if (!root) return noEffect(next);
      const collection = root.action === 'add_to_collection' || root.action === 'remove_from_collection';
      const destination = collection ? routeOf(root.collectionId ?? '') : route;
      if (destination === null) return noEffect(next);
      const partition = partitionOf(destination);
      // Different routes can share a physical partition. A moved or fenced
      // destination stays eligible for a later pass, even on an unused preview.
      if (destination !== route && !(await nativeSourceQuery(tx, lockHome, { partition_no: partition })))
        return noEffect(next);
      const revision = page?.revision ?? root.revision;
      const rows = await nativeSourceQuery(tx, targets, { ...key, after_ordinal: page?.ordinal ?? -1n });
      const ordinals = rows.map(({ ordinal }) => ordinal);
      const retired =
        destination !== route && root.confirmed && ordinals.length
          ? await observeRetiredLibraryBulkReceipts(tx, {
              accountRoute: route,
              accountId,
              operationId,
              partition,
              ordinals,
            })
          : undefined;
      const removed =
        destination === route
          ? await nativeSourceQuery(tx, releaseLocal, { ...key, ordinals })
          : await nativeSourceQuery(tx, releaseRemote, {
              ...key,
              partition_no: partition,
              keys: jsonParameter(
                ordinals.map((ordinal) => ({
                  ordinal: String(ordinal),
                  retired_transaction_id: retired?.get(ordinal) ?? null,
                  candidates: nativeReceiptKeyCandidates(
                    tx,
                    'library.collectionBulk.target',
                    accountId,
                    `${operationId}:${ordinal}`,
                  ),
                })),
              ),
            });
      const ordinal = ordinals.at(-1) ?? page?.ordinal ?? -1n;
      const end = await nativeSourceQuery(tx, finish, { ...key, revision, last_ordinal: ordinal });
      if (!end) throw new Error('Bulk expiry failed to inspect its remaining targets');
      const value = end.more ? { ...next, page: { ordinal, revision } } : next;
      return removed.length || end.removed || end.held
        ? { value, events: [{ type: BULK_CHANGED_EVENT, subject: accountId, data: { operationId } }] }
        : noEffect(value);
    },
  );
  return result.value;
}

function followingRoute(route: number, cutoff: string) {
  return route + 1 < ROUTES ? { from: route + 1, cutoff } : null;
}

export function registerCollectionBulkExpiry(context: WorkContext) {
  return registerLibrarySweep<Sweep>(context, {
    schedule: 'library.collectionBulk.expiry.every-10-minutes',
    workflow: 'library.collectionBulkExpirySweep',
    intervalMinutes: 10,
    start: (at) => ({ from: 0, cutoff: at.toISOString() }),
    onFailure({ cutoff, selected }) {
      if (!selected) return null;
      return selected.operation
        ? { from: selected.route, cutoff, after: selected.operation }
        : followingRoute(selected.route, cutoff);
    },
    async page(input) {
      delete input.selected;
      const route = input.after ? input.from : await nextMaintenanceRoute(context.pool, 'bulk', input.from);
      if (route === undefined) return null;
      input.selected = { route };
      const after = await expireCollectionBulkPage(context, route, input.after, input.cutoff, (operation) => {
        input.selected = { route, operation };
      });
      return after ? { from: route, cutoff: input.cutoff, after } : followingRoute(route, input.cutoff);
    },
  });
}
