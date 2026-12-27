import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { readErasureStatus } from '../../src/access/erasure.ts';
import { noEffect, runCommand } from '../../src/command/command.ts';
import { purgeKnowledgeMemoPage } from '../../src/content/knowledge-memo-purge.ts';
import { minimizeHistoryOutbox } from '../../src/history/adapters/outbox.ts';
import { minimizeHistoryReceipt } from '../../src/history/adapters/receipt.ts';
import { registerKnowledgeMemoHistoryConsumers } from '../../src/history/adapters/watch-consumers.ts';
import { COMMAND_HISTORY_KINDS, HistoryRegistry, decodeLocator } from '../../src/history/contract/index.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { accountDeletionRuntime, deletePersona } from '../support/account-deletion.ts';
import { postPublicationFixture } from './support/post-publication-fixture.ts';

async function checkMemoHistory(f: Awaited<ReturnType<typeof postPublicationFixture>>, memoId: string) {
  const accountId = f.author.actor.accountId;
  const route = routeOf(accountId)!;
  const partition = partitionOf(route);
  const status = (await readErasureStatus(f.pool, accountId))!;
  const barrier = { accountId, accountRoute: route, version: status.version, at: status.at };
  const job = { partition_no: partition, account_route: route, account_id: accountId };
  const history = new HistoryRegistry();
  registerKnowledgeMemoHistoryConsumers(history);
  const source = await f.pool.query(
    `SELECT r.position, r.response, e.subject, e.data FROM core.receipt r
     JOIN core.outbox e USING (partition_no, position)
     WHERE r.partition_no=$1 AND r.principal_id=$2 AND r.command_kind='content.knowledge.memo.restore'
       AND e.type='com.rezics.content.knowledge.memo.changed.v1'`,
    [partition, accountId],
  );
  expect(source.rows).toEqual([
    {
      position: expect.any(String),
      response: { memoId, revisionId: expect.any(String), versionId: expect.any(String) },
      subject: memoId,
      data: {},
    },
  ]);
  const { rows } = await f.pool.query<{ artifact_type: 'command-receipt/v1' | 'outbox-event/v1'; locator: Buffer }>(
    `SELECT artifact_type, locator FROM core.history_locator WHERE partition_no=$1 AND account_route=$2
       AND account_id=$3 AND artifact_type IN ('command-receipt/v1','outbox-event/v1')`,
    [partition, route, accountId],
  );
  const copies = rows.map((row) => ({ bytes: row.locator, key: decodeLocator(row.artifact_type, row.locator) }));
  const receipt = copies.find(
    ({ key }) =>
      key.artifactType === 'command-receipt/v1' &&
      key.commandKindId === COMMAND_HISTORY_KINDS['content.knowledge.memo.restore'],
  );
  const event = copies.find(
    ({ key }) => key.artifactType === 'outbox-event/v1' && key.position === BigInt(source.rows[0].position),
  );
  expect(receipt).toBeDefined();
  expect(event).toBeDefined();
  // The receipt has no response consumer. The actual outbox copy still needs effects settlement.
  const result = await runCommand(f.pool, { maintenance: true, partition }, async (tx) =>
    noEffect({
      event: await minimizeHistoryOutbox(tx, job, event!.bytes, history, barrier),
      receipt: await minimizeHistoryReceipt(tx, job, receipt!.bytes, history, barrier),
    }),
  );
  expect(result.value).toEqual({ event: 'outbox-effects-not-dispatched', receipt: null });
}

test('Memo expiry rechecks the deadline, preserves holds between pages and resumes from native residue', async () => {
  const f = await postPublicationFixture();
  try {
    const owner = f.author.actor.accountId;
    const route = routeOf(owner)!;
    const base = `/v1/accounts/${owner}/knowledge/memos`;
    const create = (text: string) => f.command(base, { body: fromPlainText(text) }, 200);
    const trash = (memo: Record<string, string>) =>
      f.command(`${base}/${memo.memoId}:trash`, { expectedVersionId: memo.versionId }, 200);
    const key = crypto.randomUUID();
    const input = { body: fromPlainText('Preserve this memo'), pinned: true, tags: ['Stored privately'] };
    const saved = await f.call('POST', base, input, { key });
    expect(saved.status).toBe(200);
    const current = saved.value;
    const hidden = await trash(current);
    await f.command(`${base}/${current.memoId}:restore`, { expectedVersionId: hidden.versionId }, 200);
    let long = await create('First private revision');
    for (let i = 1; i <= 8; i++) {
      long = await f.command(
        `${base}/${long.memoId}`,
        { expectedVersionId: long.versionId, body: fromPlainText(`Private revision ${i}`) },
        200,
        'PUT',
      );
    }
    const due = await trash(long);
    const later = await trash(await create('One microsecond later'));
    const held = await trash(await create('Keep this evidence'));
    const inspect = async (id: string) =>
      (
        await f.pool.query(
          `SELECT EXISTS (SELECT 1 FROM content.knowledge_memo WHERE route=$1 AND memo_id=$2) AS present,
             EXISTS (SELECT 1 FROM content.knowledge_memo WHERE route=$1 AND memo_id=$2
                     AND head_revision_id IS NULL AND purge_started_at IS NOT NULL) AS detached,
             (SELECT count(*)::integer FROM content.knowledge_memo_revision WHERE route=$1 AND memo_id=$2) AS revisions`,
          [route, id],
        )
      ).rows[0];
    // Pin retention times independently of the test host and keep one older row on hold.
    const { rows: order } = await f.pool.query<{ memo_id: string; purge_order: string }>(
      `UPDATE content.knowledge_memo SET legal_hold = (memo_id=$4),
         deleted_at = '2020-01-01T00:00:00Z'::timestamptz +
           CASE memo_id WHEN $3 THEN interval '1 microsecond' WHEN $4 THEN interval '-1 day' ELSE interval '0' END
       WHERE route=$1 AND memo_id IN ($2,$3,$4) RETURNING memo_id,purge_order`,
      [route, due.memoId, later.memoId, held.memoId],
    );
    const hold = (id: string, active: boolean) =>
      f.pool.query('UPDATE content.knowledge_memo SET legal_hold=$3 WHERE route=$1 AND memo_id=$2', [
        route,
        id,
        active,
      ]);
    const clock = () => new Date('2020-01-31T00:00:00.000Z');
    const before = () => new Date(clock().getTime() - 1);
    expect(await purgeKnowledgeMemoPage(f.pool, before)).toBeNull();
    const expired = await f.call('POST', `${base}/${held.memoId}:restore`, { expectedVersionId: held.versionId });
    expect(expired.status).toBe(404);
    // Time can change between discovery and the native command.
    let calls = 0;
    await purgeKnowledgeMemoPage(f.pool, () => (calls++ === 0 ? clock() : before()));
    expect(await inspect(due.memoId)).toEqual({ present: true, detached: false, revisions: 9 });
    const cursor = await purgeKnowledgeMemoPage(f.pool, clock);
    expect(cursor).not.toBeNull();
    expect(await inspect(due.memoId)).toEqual({ present: true, detached: true, revisions: 1 });
    const partial = await f.command(`${base}:search`, { q: 'Private revision' }, 200);
    expect(partial.items).toEqual([]);
    await hold(due.memoId, true);
    expect(await purgeKnowledgeMemoPage(f.pool, clock, cursor!)).toBeNull();
    expect(await inspect(due.memoId)).toEqual({ present: true, detached: true, revisions: 1 });
    await hold(due.memoId, false);
    // Lose the previous worker's response and start the next sweep without its cursor.
    const resumed = await purgeKnowledgeMemoPage(f.pool, clock);
    expect(resumed).toEqual({
      cutoff: '2020-01-01T00:00:00.000Z',
      through: expect.any(String),
      after_route: route,
      after_order: order.find((row) => row.memo_id === due.memoId)!.purge_order,
    });
    expect(await purgeKnowledgeMemoPage(f.pool, clock, resumed!)).toBeNull();
    expect(await inspect(due.memoId)).toEqual({ present: false, detached: false, revisions: 0 });
    expect(await inspect(later.memoId)).toEqual({ present: true, detached: false, revisions: 1 });
    expect(await inspect(held.memoId)).toEqual({ present: true, detached: false, revisions: 1 });
    expect((await f.call('GET', `${base}/${current.memoId}`)).status).toBe(200);
    await hold(held.memoId, false);
    await purgeKnowledgeMemoPage(f.pool, clock);
    expect(await inspect(held.memoId)).toEqual({ present: false, detached: false, revisions: 0 });

    await deletePersona(
      { pool: f.pool, auth: accountDeletionRuntime(f.system).auth },
      { accountId: owner, bearer: f.author.bearer },
    );
    const replay = await f.call('POST', base, input, { key });
    expect([401, 403, 404]).toContain(replay.status);
    expect(replay.value).not.toHaveProperty('memoId');
    // The terminal participant must still see the expired memo even if the hourly sweep runs first.
    const next = await purgeKnowledgeMemoPage(f.pool, () => new Date(clock().getTime() + 1));
    expect(next).not.toBeNull();
    expect(await purgeKnowledgeMemoPage(f.pool, clock, next!)).toBeNull();
    expect(await inspect(later.memoId)).toEqual({ present: true, detached: false, revisions: 1 });
    await checkMemoHistory(f, current.memoId);
  } finally {
    await f.close();
  }
}, 180_000);
