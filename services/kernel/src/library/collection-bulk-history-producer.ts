import { GrantDeniedError, LifecycleDeniedError } from '../access/contract/errors.ts';
import { shareAccount } from './access-port.ts';
import { currentCommand, type CommandEvent, type CommandTransaction } from '../command/command.ts';
import {
  commandHistoryIdentityAccounts,
  declareCommandHistory,
  guardHistoryAccounts,
} from '../history/application/records.ts';
import { ACCOUNT_ROLE_BITS, unionHistoryScope } from '../history/contract/index.ts';
import { routeOf } from '../route/route.ts';

export const COLLECTION_BULK_TARGET_HISTORY_KIND = 'library.collectionBulk.target';

function ownerReference(accountId: string) {
  const accountRoute = routeOf(accountId);
  if (accountRoute === null) throw new TypeError('Bulk owner has no account route');
  return { accountRoute, accountId, roles: ACCOUNT_ROLE_BITS.owner };
}

/** Hold both copied account roles against erasure and History's local late fence. */
export async function guardCollectionBulkTargetHistory(
  tx: CommandTransaction,
  curatorAccountId: string | null,
  sourceAccountId: string,
) {
  const curator = curatorAccountId === null ? [] : [ownerReference(curatorAccountId)];
  for (const accountId of [...new Set([curatorAccountId ?? sourceAccountId, sourceAccountId])].sort()) {
    try {
      await shareAccount(tx, accountId);
    } catch (error) {
      if (error instanceof LifecycleDeniedError) throw new GrantDeniedError();
      throw error;
    }
  }
  const identity = commandHistoryIdentityAccounts(tx);
  if (identity.length === 0) throw new TypeError('Missing verified Collection bulk command identity');
  const accounts = unionHistoryScope('command-receipt/v1', identity, curator).accounts;
  await guardHistoryAccounts(tx, currentCommand(tx).partition, accounts);
}

/** Declare the exact event population selected by the locked native target outcome. */
export async function declareCollectionBulkTargetHistory(
  tx: CommandTransaction,
  curatorAccountId: string | null,
  emitsEvent: boolean,
): Promise<void> {
  if (emitsEvent && curatorAccountId === null) throw new TypeError('Collection event requires a curator account');
  const accounts = curatorAccountId === null ? [] : [ownerReference(curatorAccountId)];
  const receipt = { artifactType: 'command-receipt/v1' as const, accounts };
  await declareCommandHistory(tx, COLLECTION_BULK_TARGET_HISTORY_KIND, {
    response: receipt,
    events: emitsEvent ? [{ artifactType: 'outbox-event/v1', accounts }] : [],
  });
}

/** Entry effects can emit an optional implied follow. Guard every copied
 * account before the first shelf write, then declare exactly the slots that
 * the locked transition produced before command serialization. */
export async function guardBulkEntryHistory(tx: CommandTransaction, accountId: string) {
  if (currentCommand(tx).basis?.actorAccountId !== accountId) throw new GrantDeniedError();
  await guardCollectionBulkTargetHistory(tx, accountId, accountId);
  const owner = ownerReference(accountId);
  return (events: readonly CommandEvent[]) =>
    declareCommandHistory(tx, COLLECTION_BULK_TARGET_HISTORY_KIND, {
      response: { artifactType: 'command-receipt/v1', accounts: [owner] },
      events: events.map((event) => {
        if (event.subject !== accountId) throw new TypeError('Foreign bulk entry event');
        const artifactType = 'outbox-event/v1' as const;
        switch (event.type) {
          case 'com.rezics.library.entry.updated.v1':
          case 'com.rezics.library.entry.deleted.v1':
          case 'com.rezics.library.bulk.changed.v1':
            return { artifactType, accounts: [owner] };
          case 'com.rezics.library.follow.updated.v1':
            return { artifactType, accounts: [{ ...owner, roles: owner.roles | ACCOUNT_ROLE_BITS.subject }] };
          default:
            throw new TypeError('Unknown bulk entry event');
        }
      }),
    });
}
