import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { readErasureStatus } from '../../src/access/erasure.ts';
import { noEffect, runCommand } from '../../src/command/command.ts';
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

test('Clearing or expiring Trash conceals private memos while retaining every revision', async () => {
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
    const central = '/v1/accounts/' + owner + '/trash';
    const ticket = (
      await f.pool.query(
        "SELECT ticket FROM core.trash_item WHERE route=$1 AND kind='knowledge_memo' AND resource_id=$2",
        [route, due.memoId],
      )
    ).rows[0].ticket;
    expect((await f.call('POST', central + '/' + ticket + '/clear')).status).toBe(200);
    expect((await f.call('GET', central + '/' + ticket)).status).toBe(404);
    expect((await f.call('POST', central + '/' + ticket + '/restore')).status).toBe(404);
    await f.pool.query('UPDATE content.knowledge_memo SET legal_hold=true WHERE route=$1 AND memo_id=$2', [
      route,
      held.memoId,
    ]);
    await f.pool.query(
      "UPDATE core.trash_item SET restore_until=now()-interval '1 second' WHERE kind='knowledge_memo' AND resource_id=$1",
      [held.memoId],
    );
    for (const memo of [held, due]) {
      const expired = await f.call('POST', `${base}/${memo.memoId}:restore`, { expectedVersionId: memo.versionId });
      expect(expired.status).toBe(404);
    }
    expect((await f.call('GET', base + '?state=trashed')).value.items).toEqual([]);
    expect(await inspect(due.memoId)).toEqual({ present: true, detached: false, revisions: 9 });
    expect(await inspect(held.memoId)).toEqual({ present: true, detached: false, revisions: 1 });
    const partial = await f.command(`${base}:search`, { q: 'Private revision' }, 200);
    expect(partial.items).toEqual([]);
    await f.pool.query('UPDATE content.knowledge_memo SET legal_hold=false WHERE route=$1 AND memo_id=$2', [
      route,
      held.memoId,
    ]);
    await deletePersona(
      { pool: f.pool, auth: accountDeletionRuntime(f.system).auth },
      { accountId: owner, bearer: f.author.bearer },
    );
    const replay = await f.call('POST', base, input, { key });
    expect([401, 403, 404]).toContain(replay.status);
    expect(replay.value).not.toHaveProperty('memoId');
    await checkMemoHistory(f, current.memoId);
  } finally {
    await f.close();
  }
}, 180_000);
