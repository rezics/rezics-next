import { authoritativeTimeValue, currentCommand, type CommandTransaction } from '../command/command.ts';
import type { Resource } from '../request/access.ts';
import { newId } from '../route/route.ts';
import insertDestination from './create-publication-policy.sql';

/** Create both publication places in the caller's Realm creation transaction. */
export async function createRealmPublicationPolicies(tx: CommandTransaction, realm: Resource, title: string) {
  const command = currentCommand(tx);
  for (const purpose of ['discussion', 'reviews'] as const) {
    await insertDestination.run(tx, {
      route: realm.route,
      realm_id: realm.id,
      board_id: newId(realm.route),
      title,
      visibility: 'published',
      purpose,
      transaction_id: command.transactionId,
      at: authoritativeTimeValue(command.time),
    });
  }
}
