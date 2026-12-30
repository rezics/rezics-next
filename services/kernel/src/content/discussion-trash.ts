import type { TrashAdapter } from '../command/trash.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import { retainedKey } from './discussion-retention.ts';
import { setDiscussionList } from './discussion-lists.ts';
import { setThreadReadingPosition } from './thread-reading-position.ts';
import { setThreadFrontier } from './thread-read-frontier.ts';
import mark from './thread-frontier-retained.sql';
import list from './discussion-list-retained.sql';
import position from './thread-position-retained.sql';

export const discussionTrash: TrashAdapter = {
  kinds: ['discussion_list', 'thread_position', 'thread_frontier'],
  async preview(tx, item) {
    const key = retainedKey(item);
    if (item.kind === 'discussion_list') {
      const row = await list.run(tx, key);
      return row ? { title: row.title } : null;
    }
    // The public thread may have become private. The saved locator grants no content read.
    const row = item.kind === 'thread_frontier' ? await mark.run(tx, key) : await position.run(tx, key);
    return row ? { title: item.id } : null;
  },
  async restoreNative(item, ctx) {
    const key = retainedKey(item);
    try {
      if (item.kind === 'discussion_list') {
        const row = await withBoundedReadConnection(ctx.pool, ctx.deadline, (db) => list.run(db, key));
        if (!row) throw new ProblemError('not_found');
        return await setDiscussionList(
          ctx,
          ctx.actor,
          { slot: row.slot, expectedVersion: null, list: { title: row.title, realmIds: row.realm_ids } },
          ctx,
          item,
        );
      }
      if (item.kind === 'thread_frontier') {
        const row = await withBoundedReadConnection(ctx.pool, ctx.deadline, (db) => mark.run(db, key));
        if (!row) throw new ProblemError('not_found');
        return await setThreadFrontier(
          ctx,
          ctx.actor,
          row.thread_id,
          { expectedVersion: null, mark: { postId: row.post_id, edge: row.include_post ? 'from' : 'through' } },
          ctx,
          item,
        );
      }
      const row = await withBoundedReadConnection(ctx.pool, ctx.deadline, (db) => position.run(db, key));
      if (!row) throw new ProblemError('not_found');
      return await setThreadReadingPosition(ctx, ctx.actor, row.thread_id, row.post_id, ctx, item);
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === '23505') throw new ProblemError('conflict');
      throw error;
    }
  },
};
