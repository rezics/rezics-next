import { resourceAuthorization } from '../../../src/library/access-port.ts';
import { principalCommandIdentity } from '../../../src/command/command.ts';
import { partitionOf, routeOf } from '../../../src/route/route.ts';
import type { AccountActor } from '../../../src/request/access.ts';
import type { NativeProfileFixture } from './profile-entry-fixture.ts';

export function activeCollectionOwnerCommand(f: NativeProfileFixture, actor: AccountActor, id: string) {
  const route = routeOf(id)!;
  const partition = partitionOf(route);
  const deadline = Date.now() + 30_000;
  return {
    ...principalCommandIdentity(actor),
    partition,
    deadline,
    authorization: resourceAuthorization({
      access: f.access,
      actor,
      action: 'collection:update',
      anchor: {
        resource: { route, id },
        async validate(client) {
          const result = await client.query(
            `SELECT 1 FROM library.collection WHERE route=$1 AND collection_id=$2
             AND curator_account_id=$3 AND state='active'`,
            [route, id, actor.accountId],
          );
          return result.rows.length === 1;
        },
      },
      context: { pool: f.pool, partition, deadline },
    }),
  };
}
