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
import { initializeResourceGrants } from './access-port.ts';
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

export function prepareRealmDiscussionDestination(realm: Resource, creator: string) {
  const resource = { route: realm.route, id: newId(realm.route) };
  const parameters = { route: realm.route, realm_id: realm.id };
  const inserted = new WeakSet<CommandTransaction>();
  const entry = {
    resource,
    type: 'content.board',
    creator,
    creation: {
      async validate(tx: CommandTransaction, target: Readonly<Resource>) {
        if (!inserted.has(tx)) return false;
        const row = await readDestination.run(tx, parameters);
        return row?.board_id === target.id && row.recorded_transaction_id === currentCommand(tx).transactionId;
      },
    },
  };
  return {
    entry,
    async create(tx: CommandTransaction, title: string) {
      const command = currentCommand(tx);
      await insertDestination.run(tx, {
        ...parameters,
        board_id: resource.id,
        subject_id: null,
        title,
        visibility: 'published',
        purpose: 'discussion',
        transaction_id: command.transactionId,
        at: authoritativeTimeValue(command.time),
      });
      inserted.add(tx);
      await initializeResourceGrants(tx, { resource, type: entry.type, creator });
    },
  };
}
