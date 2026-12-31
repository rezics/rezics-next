import type { Pool } from 'pg';
import { noEffect, runCommand } from '../command/command.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { withConnection } from '../database/pool.ts';
import { partitionReadClient } from '../database/read-snapshot.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import source from './external-contribution-source.sql';
import insert from './external-contribution-index.sql';
import remove from './external-contribution-remove.sql';
import forgetAuthor from './account-erasure-authored-delete.sql';

/** The native enrollment always wins over delayed creation or deletion events.
 * Both inverse homes are independent, idempotent, bounded maintenance steps.
 */
export async function projectExternalContribution(pool: Pool, postId: string, _eventId: string, opening?: boolean) {
  const route = routeOf(postId)!;
  const key = { route, post_id: postId };
  const read = async (client: Parameters<typeof partitionReadClient>[0]) =>
    nativeSourceQuery(await partitionReadClient(client, partitionOf(route)), source, key);
  const proof = await withConnection(pool, read);
  if (!proof) return;
  const options = (home: number) => ({ maintenance: true as const, partition: partitionOf(home) });
  const indexed = {
    value: true,
    events: [{ type: 'com.rezics.content.contribution.indexed.v1', subject: postId, data: {} }],
  };
  await runCommand(pool, options(proof.source_route), async (tx) => {
    const current = await read(tx);
    if (!current || current.source_route !== proof.source_route) throw new Error('Missing contribution enrollment');
    const locator = { route: proof.source_route, post_id: postId };
    const changed = current.source_id
      ? await insert.run(tx, { ...locator, source_id: current.source_id, thread_id: current.thread_id })
      : await remove.run(tx, locator);
    return changed ? indexed : noEffect(false);
  });
  if (opening === undefined || !proof.claimant_id) return;
  const authorRoute = routeOf(proof.publisher_id)!;
  await runCommand(pool, options(authorRoute), async (tx) => {
    const owner = { route: authorRoute, account_id: proof.publisher_id };
    const post = await forgetAuthor.run(tx, { ...owner, item_kind: 'post', item_id: postId });
    const thread = opening && (await forgetAuthor.run(tx, { ...owner, item_kind: 'thread', item_id: proof.thread_id }));
    return post.length || (thread && thread.length) ? indexed : noEffect(false);
  });
}
