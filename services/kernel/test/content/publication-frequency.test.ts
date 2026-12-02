import { expect, test } from 'bun:test';
import type { Pool } from 'pg';
import { createPublicationFrequencyEffect } from '../../src/content/publication-frequency.ts';
import { prunePublicationFrequencyPage } from '../../src/content/publication-frequency-retention.ts';
import type { CloudEvent } from '../../src/events/log.ts';
import { routeOf } from '../../src/route/route.ts';
import { createReactionRelayBase } from './reaction-relay-convergence-fixture.ts';

async function publishedEvent(db: Pool, postId: string): Promise<CloudEvent> {
  const { rows } = await db.query<{
    id: string;
    partition_no: number;
    epoch: number;
    position: string;
    recorded_at: Date;
    type: string;
    data: unknown;
  }>(
    `SELECT id,partition_no,epoch,position,recorded_at,type,data
     FROM core.outbox WHERE subject=$1 AND type='com.rezics.content.post.published.v1'`,
    [postId],
  );
  expect(rows).toHaveLength(1);
  const row = rows[0]!;
  return {
    id: row.id,
    source: `urn:rezics:log:${row.partition_no}.${row.epoch}`,
    sequence: String(row.position).padStart(19, '0'),
    specversion: '1.0',
    datacontenttype: 'application/json',
    type: row.type,
    subject: postId,
    time: row.recorded_at.toISOString(),
    data: row.data,
  };
}

test('rapid first publication is idempotent and separately visible to a current board moderator', async () => {
  const base = await createReactionRelayBase();
  try {
    const { pool } = base.system.database;
    const { mainBoardId: boardId } = base;
    const path = `/v1/boards/${boardId}/moderation/publicationSignals`;
    const clock = Math.ceil(Date.now() / 60_000) * 60_000 + 500;
    expect((await base.call('GET', path)).response.status).toBe(401);
    expect((await base.call('GET', path, { bearer: base.other.bearer })).response.status).toBe(404);

    const draft = await base.createThread(boardId, 'Unpublished traffic control', 'draft');
    expect(
      (
        await pool.query("SELECT 1 FROM core.outbox WHERE subject=$1 AND type='com.rezics.content.post.published.v1'", [
          draft.postId,
        ])
      ).rowCount,
    ).toBe(0);
    const delivered: string[] = [];
    const effect = createPublicationFrequencyEffect(pool, base.system.routeKey, async (signal) => {
      delivered.push(signal.id);
      if (delivered.length === 1) throw new Error('Injected after-commit enqueue refusal');
    });
    let last: CloudEvent | undefined;
    let target: Awaited<ReturnType<typeof base.createThread>> | undefined;
    for (let count = 1; count <= 7; count++) {
      base.system.clock.setCommandTime(new Date(clock + count).toISOString());
      target = await base.createThread(boardId, 'Publication frequency control');
      const event = await publishedEvent(pool, target.postId);
      if (count === 6) {
        last = event;
        await expect(effect.run(event)).rejects.toThrow('Injected after-commit enqueue refusal');
      }
      await effect.run(event);
      await effect.run(event);
    }
    if (!last) throw new Error('Threshold publication is missing');
    expect(delivered).toEqual([last.id, last.id, last.id]);
    const count = await pool.query<{ count: number }>(
      'SELECT cardinality(post_ids) AS count FROM content.publication_frequency_window WHERE board_id=$1',
      [boardId],
    );
    expect(count.rows).toEqual([{ count: 6 }]);

    await pool.query(
      `INSERT INTO access.resource_grant
       (route,resource_id,subject_id,action,valid,transaction_id)
       VALUES ($1,$2,$3,'moderation:read_reports',tstzrange(NULL,NULL),$4)`,
      [routeOf(boardId), boardId, base.other.accountId, crypto.randomUUID()],
    );
    const visible = await base.call('GET', path, { bearer: base.other.bearer });
    expect(visible.response.status).toBe(200);
    expect(visible.response.headers.get('cache-control')).toBe('private, no-store');
    expect(visible.value).toEqual({
      items: [
        {
          id: last.id,
          boardId,
          postId: last.subject,
          threadId: (last.data as { threadId: string }).threadId,
          revisionId: (last.data as { revisionId: string }).revisionId,
          detectedAt: expect.any(String),
          kind: 'rapid_publication',
          threshold: 6,
          windowSeconds: 60,
        },
      ],
      nextCursor: null,
    });
    expect(visible.text).not.toContain(base.author.accountId);
    expect(visible.text).not.toContain('Publication frequency control');
    expect(visible.text).not.toContain(target?.postId ?? '');
    expect((await base.call('GET', `${path}?cursor=forged`, { bearer: base.other.bearer })).response.status).toBe(400);

    await pool.query(
      `DELETE FROM access.resource_grant WHERE route=$1 AND resource_id=$2 AND subject_id=$3
      AND action='moderation:read_reports'`,
      [routeOf(boardId), boardId, base.other.accountId],
    );
    expect((await base.call('GET', path, { bearer: base.other.bearer })).response.status).toBe(404);

    const tomorrow = new Date(clock + 2 * 24 * 60 * 60 * 1000).toISOString();
    expect(
      await prunePublicationFrequencyPage(pool, 'publication_frequency_window', tomorrow, Date.now() + 30_000),
    ).toBeGreaterThanOrEqual(1);
    expect(
      await prunePublicationFrequencyPage(pool, 'publication_frequency_signal', tomorrow, Date.now() + 30_000),
    ).toBe(0);
    expect(
      await prunePublicationFrequencyPage(
        pool,
        'publication_frequency_signal',
        new Date(clock + 8 * 24 * 60 * 60 * 1000).toISOString(),
        Date.now() + 30_000,
      ),
    ).toBeGreaterThanOrEqual(1);
  } finally {
    await base.system.close();
  }
}, 120_000);
