import { expect } from 'bun:test';
import type { Pool } from 'pg';
import type { Content } from '../../../../../specs/content-disclosure-driver.ts';
import pageRevisions from '../../../src/content/page-revisions.sql';
import { SESSION_HEADER } from '../../../src/http/request.ts';
import { readPartition } from '../../../src/partition/partition.ts';
import { routeOf } from '../../../src/route/route.ts';
import { encodeCursor } from '../../../src/tokens/cursor.ts';
import type { NativeContentSystem } from './native-system.ts';
import { observeSql, type SqlExecution } from './sql-observer.ts';

type Key = { id: string; at: string };
type Selection = { postId: string; after: Key | null; limit: number };

export async function recordedKeys(pool: Pool, postId: string) {
  const result = await pool.query<Key>(
    `SELECT revision_id AS id, to_char(recorded_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS at
     FROM content.revision WHERE route=$1 AND post_id=$2 ORDER BY recorded_at, revision_id`,
    [routeOf(postId), postId],
  );
  return result.rows;
}

// A terminal page has no next token. Sign the persisted final key with the
// mounted route's binding so the actual selector returns an empty window.
export async function emptyContinuation(
  system: NativeContentSystem,
  { post, thread, path }: { post: Content; thread: Content; path: string },
  projection: 'revisions' | 'revision-headers',
) {
  const keys = await recordedKeys(system.database.pool, post.id);
  expect(keys).toHaveLength(1);
  const after = keys[0]!;
  expect(after.id).toBe(post.revision.id);
  const partition = await readPartition(system.database.pool, post.partition);
  if (!partition) throw new Error('History partition missing');
  const viewer = projection === 'revisions' ? null : system.actors.author.actor.accountId;
  const cursor = encodeCursor(
    system.tokenKeys,
    { operation: `content.${projection}`, parameters: { threadId: thread.id, postId: post.id, viewer } },
    { epoch: partition.epoch, after: [after.at, after.id] },
  );
  return { path: `${path}?cursor=${encodeURIComponent(cursor)}`, after, epoch: partition.epoch };
}

export function expectSelection(records: readonly SqlExecution[], { postId, after, limit }: Selection) {
  const selections = records.filter((record) => record.statement === pageRevisions.sql);
  expect(selections).toHaveLength(1);
  const args = selections[0]!.parameters;
  expect(Object.fromEntries(pageRevisions.params.map((name, index) => [name, args[index]]))).toEqual({
    route: String(routeOf(postId)),
    post_id: postId,
    at: after?.at ?? '-infinity',
    revision_id: after?.id ?? postId,
    limit: String(limit + 1),
  });
}

// Mutate from the caller while the read snapshot holds its own connection.
// Never run the second command inside the selector's checkout context.
export async function expectWithheldDuringSelection(
  pool: Pool,
  selection: Selection,
  read: () => Promise<Response>,
  mutate: () => Promise<void>,
) {
  const sql = observeSql(pool);
  try {
    const hold = sql.hold({ statement: pageRevisions.sql }, 'after');
    const pending = read();
    try {
      const hit = await Promise.race([
        hold.entered,
        pending.then((response) => {
          throw new Error(`History returned ${response.status} before revision selection`);
        }),
      ]);
      expectSelection([hit], selection);
      await mutate();
    } finally {
      hold.release();
      await Promise.allSettled([pending]);
    }
    const response = await pending;
    expectSelection(sql.records, selection);
    expect(response.status).toBe(404);
    expect(response.headers.get(SESSION_HEADER)).toBeNull();
    const body = await response.text();
    expect(JSON.parse(body)).toMatchObject({ status: 404, code: 'not_found' });
    expect(body).not.toContain('revisions');
    return body;
  } finally {
    await sql.close();
  }
}
