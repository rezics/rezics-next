import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import { noEffect, runCommand, type CommandTransaction, type MaintenanceCommandOptions } from '../command/command.ts';
import { nativeQueryValues, nativeSourceQuery } from '../database/native-source-query.ts';
import { withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { partitionReadClient } from '../database/read-snapshot.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { GLOBAL_CONTEXT } from '../semantic/definitions.ts';
import type { PostPurgeStep } from './erased-post-cleanup.ts';
import terminal from './discussion-link-terminal.sql';
import purge from './discussion-link-purge.sql';

const size = 100;

/** A Post key locates a possible Realm. Recheck its terminal state from the
 * Realm command before any receipt or change. No linked title or identity
 * crosses the worker boundary. Only the account participant needs to replay
 * the same continuation decision before retiring its authored-item locator. */
export async function purgeDiscussionLinkPage(
  pool: Pool,
  postId: string,
  deadline: number,
  account?: { accountId: string; locator: 'thread' | 'post'; page: number },
): Promise<boolean> {
  const sourceRoute = routeOf(postId);
  if (sourceRoute === null) throw new TypeError('Invalid discussion opening');
  const read = async (tx: CommandTransaction) =>
    nativeSourceQuery(await partitionReadClient(tx, partitionOf(sourceRoute)), terminal, {
      route: sourceRoute,
      post_id: postId,
      global_id: GLOBAL_CONTEXT,
    });
  const opening = await withBoundedReadOnlyTransaction(pool, deadline, read);
  if (!opening) return false;
  const { realm_id, thread_id } = opening;
  const route = routeOf(realm_id);
  if (route === null) throw new TypeError('Invalid discussion Realm');
  const denied = () => new Error('Discussion opening is not permanently erased');
  const options: MaintenanceCommandOptions = {
    maintenance: true,
    partition: partitionOf(route),
    deadline,
    authorization: {
      action: 'content.discussion-links.purge',
      resource: { route, id: realm_id },
      denied,
      async authorize(tx) {
        const current = await read(tx);
        if (current?.realm_id !== realm_id || current.thread_id !== thread_id) throw denied();
        return 'execute';
      },
    },
  };
  const result = await runCommand<boolean>(
    pool,
    account
      ? {
          ...options,
          principal: { kind: 'account', id: account.accountId },
          receipt: {
            kind: 'content.account-erasure.discussion-links.' + account.locator,
            key: postId + '/' + account.page,
            digest: createHash('sha256')
              .update(JSON.stringify([realm_id, thread_id, postId, account.page]))
              .digest(),
          },
        }
      : options,
    async (tx) => {
      const { rowCount } = await tx.query(purge.sql, nativeQueryValues(purge, { route, realm_id, thread_id, size }));
      if (!rowCount) return noEffect(false);
      return {
        value: rowCount === size,
        events: [
          { type: 'com.rezics.content.discussion.links.purged.v1', subject: realm_id, data: { realmId: realm_id } },
        ],
      };
    },
  );
  return result.value;
}

/** Post purge supplies durable steps. Late account delivery retains its
 * obligation until exhaustion. A lost acknowledgement resumes at the first
 * remaining pair, even after a previous worker committed its deletion. */
export async function purgeErasedDiscussionLinks(
  pool: Pool,
  postId: string,
  deadline: () => number,
  step: PostPurgeStep = (_name, action) => action(),
) {
  for (let page = 0; ; page++) {
    const more = await step(`post:${postId}:discussion-links:${page}`, () =>
      purgeDiscussionLinkPage(pool, postId, deadline()),
    );
    if (!more) return;
  }
}
