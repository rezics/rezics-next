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
import insertDestination from './board-create.sql';
import readDestination from './read-realm-discussion-destination.sql';
import { withSubjectDiscussionReadSnapshot } from './subject-discussion-read-connection.ts';

/** Shared exact default-destination lookup. The caller still admits the Realm and operation. */
export async function readRealmDiscussionDestination(pool: Pool, realmId: string, deadline: number) {
  const route = routeOf(realmId);
  if (route === null) return;
  return withSubjectDiscussionReadSnapshot(pool, deadline, async (client) => {
    const partitionNo = partitionOf(route);
    const partition = await readPartition(client, partitionNo);
    if (!partition) throw new CommandUnavailableError('deadline', partitionNo);
    if (partition.writeState === 'moved') throw new CommandUnavailableError('moved', partitionNo);
    return (await readDestination.run(client, { route, realm_id: realmId }))?.board_id;
  });
}

/** Place policies carry curation and pacing state. The Realm itself grants ordinary publishing. */
export async function createRealmPublicationPolicies(tx: CommandTransaction, realm: Resource, title: string) {
  const command = currentCommand(tx);
  for (const purpose of ['discussion', 'reviews'] as const) {
    await insertDestination.run(tx, {
      route: realm.route,
      realm_id: realm.id,
      board_id: newId(realm.route),
      subject_id: null,
      title,
      visibility: 'published',
      purpose,
      transaction_id: command.transactionId,
      at: authoritativeTimeValue(command.time),
    });
  }
}
