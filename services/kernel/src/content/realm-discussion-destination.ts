import { authoritativeTimeValue, currentCommand, type CommandTransaction } from '../command/command.ts';
import type { Resource } from '../request/access.ts';
import { newId } from '../route/route.ts';
import { initializeResourceGrants } from './access-port.ts';
import insertDestination from './board-create.sql';
import readDestination from './read-realm-discussion-destination.sql';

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
