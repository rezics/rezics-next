import type { Pool } from 'pg';
import {
  authoritativeTimeValue,
  CommandUnavailableError,
  currentCommand,
  type CommandTransaction,
} from '../command/command.ts';
import { readPartition } from '../partition/partition.ts';
import type { Resource } from '../request/access.ts';
import { newId, partitionOf, routeOf } from '../route/route.ts';
import insertDestination from './create-publication-policy.sql';
import { withSubjectDiscussionReadSnapshot } from './subject-discussion-read-connection.ts';

/** Shared exact default-destination lookup. The caller still admits the Realm and operation. */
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
