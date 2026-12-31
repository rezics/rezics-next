import {
  currentCommand,
  type CommandAuthorization,
  type CommandEvent,
  type CommandTransaction,
} from '../command/command.ts';
import {
  bindCommandHistoryEvidence,
  declareCommandHistory,
  declareEventHistory,
} from '../history/application/index.ts';
import { ACCOUNT_ROLE_BITS } from '../history/contract/index.ts';
import { partitionOf, routeOf } from '../route/contract.ts';
import { ratingProjectionOpen } from './erasure-guard.ts';
import retired from './history-voter-retired.sql';

export class RetiredRatingProjection extends Error {}

/** Check both the native deletion and the History seal before the executor can
 * replay an older page. The terminal pager owns all remaining removals. */
export function voterProjectionAuthorization(accountId: string): CommandAuthorization {
  const route = routeOf(accountId);
  if (route === null) throw new TypeError('Invalid Rating projection address');
  return {
    action: 'rating:voter-projection',
    resource: { route, id: accountId },
    denied: () => new TypeError('Invalid Rating projection authority'),
    async authorize(tx, attempt) {
      if (attempt.basis !== null || attempt.partition !== partitionOf(route)) throw this.denied();
      const deletion = await retired.run(tx, { route, account_id: accountId });
      if (deletion && !deletion.confirmed) throw new Error('Incomplete Rating voter deletion');
      if (deletion || !(await ratingProjectionOpen(tx, accountId, 'voter', attempt.partition)))
        throw new RetiredRatingProjection();
      return 'execute';
    },
  };
}

/** Maintenance at the voter home copies only the actual voter. It has
 * no human principal or delegate to bind from a different command. */
export async function declareVoterEvents(
  tx: CommandTransaction,
  accountId: string,
  events: readonly CommandEvent[],
  receipt?: 'rating.segment.page' | 'rating.voter-realm.membership',
) {
  const accountRoute = routeOf(accountId);
  const command = currentCommand(tx);
  if (
    accountRoute === null ||
    command.basis !== null ||
    command.partition !== partitionOf(accountRoute) ||
    events.some(
      (event) =>
        ![
          'com.rezics.rating.vote.changed.v1',
          'com.rezics.rating.eligibility.changed.v1',
          'com.rezics.rating.segment.page.v1',
          'com.rezics.rating.voter-realm.changed.v1',
        ].includes(event.type) ||
        event.subject !== accountId ||
        (event.data as { voterId?: string }).voterId !== accountId,
    )
  )
    throw new TypeError('Invalid Rating voter projection');
  const accounts = [{ accountId, accountRoute, roles: ACCOUNT_ROLE_BITS.voter }];
  bindCommandHistoryEvidence(tx, accounts);
  const scopes = events.map(() => ({ artifactType: 'outbox-event/v1' as const, accounts }));
  if (receipt)
    await declareCommandHistory(tx, receipt, {
      response: { artifactType: 'command-receipt/v1', accounts },
      events: scopes,
    });
  else await declareEventHistory(tx, scopes);
}
