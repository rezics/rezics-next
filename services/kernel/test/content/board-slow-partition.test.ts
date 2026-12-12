import '../../src/http/kernel.ts';
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import fence from '../../src/command/fence.sql';
import { recoverBoardSlowModePage } from '../../src/content/board-slow.ts';
import insertPost from '../../src/content/create-post.sql';
import insertRevision from '../../src/content/create-revision.sql';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { publicationType, type PublicationPost } from './support/post-publication-fixture.ts';
import { slowModeFixture } from './support/slow-mode-fixture.ts';
import { observeSql, type SqlExecution } from './support/sql-observer.ts';

setDefaultTimeout(180_000);
let f: Awaited<ReturnType<typeof slowModeFixture>>;
let threads: Awaited<ReturnType<typeof f.thread>>[];

const key = () => crypto.randomUUID();
const home = (id: string) => partitionOf(routeOf(id)!);
const policySql = /\bcontent\.publication_slow_(?:mode|actor|permit)\b/i;
const ticketSql = /\bcontent\.publication_slow_ticket\b/i;
const contentWrite = /\b(?:INSERT INTO|UPDATE|DELETE FROM)\s+content\.(?:post|thread|revision)\b/i;

// Document nodes receive fresh IDs. Replay the original body for the original key.
const reply = fromPlainText('A cross-home reply');

async function post(threadId: string, requestKey: string) {
  return f.call(
    'POST',
    `/v1/threads/${threadId}/posts`,
    { body: reply, licence: 'MIT' },
    { key: requestKey },
  );
}

function unexpectedResponse(response: Awaited<ReturnType<typeof post>>): never {
  throw new Error(`Post returned HTTP ${response.status} before the expected SQL barrier`);
}

beforeAll(async () => {
  f = await slowModeFixture();
  const used = new Set([home(f.policyId)]);
  threads = [];
  for (let attempt = 0; attempt < 8 && threads.length < 2; attempt++) {
    const candidate = await f.thread();
    if (used.has(home(candidate.id))) continue;
    used.add(home(candidate.id));
    threads.push(candidate);
  }
  expect(used.size).toBe(3);
});

afterAll(async () => {
  await f?.close();
});

// Requests interleave on the pool. A checkout may also serve several successive transactions.
function assertPostingTransaction(records: readonly SqlExecution[], threadId: string, post: PublicationPost) {
  const open = new Map<number, SqlExecution[]>();
  const committed: SqlExecution[][] = [];
  for (const row of records) {
    const { connectionId, statement } = row;
    if (/^BEGIN\b/i.test(statement.trim())) open.set(connectionId, []);
    const tx = open.get(connectionId);
    if (!tx) continue;
    tx.push(row);
    if (!/^(?:COMMIT|ROLLBACK)\b/i.test(statement.trim())) continue;
    open.delete(connectionId);
    if (tx.some((r) => policySql.test(r.statement))) {
      expect(tx.some((r) => ticketSql.test(r.statement) || contentWrite.test(r.statement))).toBe(false);
    }
    if (tx.some((r) => r.statement === insertPost['~standard'].query.text) && statement.trim() === 'COMMIT') committed.push(tx);
  }
  expect(committed).toHaveLength(1);
  const tx = committed[0]!;
  const one = (match: (statement: string) => boolean) => {
    const matches = tx.filter((r) => match(r.statement));
    expect(matches).toHaveLength(1);
    return matches[0]!.parameters;
  };
  const created = one((sql) => sql === insertPost['~standard'].query.text);
  const revision = one((sql) => sql === insertRevision['~standard'].query.text);
  const ticket = one((sql) => sql.includes("UPDATE content.publication_slow_ticket SET state='committed'"));
  const command = one((sql) => sql === fence['~standard'].query.text);
  const route = routeOf(threadId)!;
  for (const row of tx) {
    if (contentWrite.test(row.statement)) expect(Number(row.parameters[0])).toBe(route);
  }
  const transactionId = command[fence.params.indexOf('transaction_id')];
  expect(Number(command[fence.params.indexOf('partition_no')])).toBe(home(threadId));
  expect(created[insertPost.params.indexOf('thread_id')]).toBe(threadId);
  expect(created[insertPost.params.indexOf('post_id')]).toBe(post.id);
  expect(created[insertPost.params.indexOf('transaction_id')]).toBe(transactionId);
  expect(revision[insertRevision.params.indexOf('post_id')]).toBe(post.id);
  expect(revision[insertRevision.params.indexOf('revision_id')]).toBe(post.revisionId);
  expect(revision[insertRevision.params.indexOf('transaction_id')]).toBe(transactionId);
  expect(ticket[0]).toBe(route);
  expect(ticket.slice(4, 7)).toEqual([post.id, post.revisionId, transactionId]);
}

async function assertWitness(threadId: string, post: PublicationPost, state: 'complete' | 'in_flight') {
  const result = await f.pool.query(
    `SELECT p.state, e.type FROM content.publication_slow_ticket t
     JOIN content.publication_slow_permit p ON p.route=t.board_route AND p.board_id=t.board_id
       AND p.thread_route=t.route AND p.command_key=t.command_key AND p.generation=t.generation
       AND p.request_digest=t.request_digest
     JOIN content.revision r ON r.route=t.route AND r.thread_id=$1 AND r.post_id=t.target_post_id
       AND r.board_id=t.board_id AND r.revision_id=t.revision_id AND r.recorded_transaction_id=t.transaction_id
     JOIN core.receipt c ON c.partition_no=$2 AND c.transaction_id=t.transaction_id AND c.command_kind=t.command_kind
     JOIN core.outbox e ON e.partition_no=c.partition_no AND e.position=c.position AND e.epoch=c.epoch
       AND e.subject=t.target_post_id::text AND e.data->>'revisionId'=t.revision_id::text
     WHERE t.route=$3 AND t.board_id=$4 AND t.target_post_id=$5 AND t.revision_id=$6
       AND t.state='committed' AND t.command_kind='content.post.create' ORDER BY e.event_seq`,
    [threadId, home(threadId), routeOf(threadId), f.policyId, post.id, post.revisionId],
  );
  expect(result.rows).toEqual([
    { state, type: 'com.rezics.content.post.created.v1' },
    { state, type: publicationType },
  ]);
}

test('independent thread homes share admission and commit the witness only on the winning thread', async () => {
  expect((await f.set(60)).status).toBe(200);
  const observer = observeSql(f.pool);
  try {
    const requestKeys = [key(), key()];
    const outcomes = await Promise.all(threads.map((thread, index) => post(thread.id, requestKeys[index]!)));
    expect(outcomes.filter((outcome) => outcome.status === 201)).toHaveLength(1);
    const winner = outcomes.findIndex((outcome) => outcome.status === 201);
    const loser = outcomes[1 - winner]!;
    expect([429, 503]).toContain(loser.status);
    expect(loser.value.effect_status).toBe('not_applied');
    const threadId = threads[winner]!.id;
    const reply = outcomes[winner]!.value.post;
    assertPostingTransaction(observer.records, threadId, reply);
    await assertWitness(threadId, reply, 'complete');

    // Retention may remove both admission records before the command receipt expires.
    await f.pool.query('DELETE FROM content.publication_slow_ticket WHERE board_id=$1', [f.policyId]);
    await f.pool.query('DELETE FROM content.publication_slow_permit WHERE route=$1 AND board_id=$2', [
      routeOf(f.policyId),
      f.policyId,
    ]);
    const start = observer.records.length;
    const replay = await post(threadId, requestKeys[winner]!);
    expect(replay.status).toBe(201);
    expect(replay.value.post).toMatchObject({ id: reply.id, revisionId: reply.revisionId });
    expect(
      observer.records.slice(start).some(({ statement }) => policySql.test(statement) || ticketSql.test(statement)),
    ).toBe(false);
  } finally {
    await observer.close();
  }
});

test('a changed and restored interval fences an unactivated permit and allows a fresh generation', async () => {
  expect((await f.set(0)).status).toBe(200);
  const observer = observeSql(f.pool);
  try {
    const threadId = threads[0]!.id;
    expect((await post(threadId, key())).status).toBe(201);
    const prepare = observer.records.find((r) => r.statement.includes('INSERT INTO content.publication_slow_ticket'));
    expect(prepare).toBeDefined();
    const requestKey = key();
    const barrier = observer.hold({ statement: prepare!.statement }, 'before');
    const pending = post(threadId, requestKey);
    const held = await Promise.race([barrier.entered, pending.then(unexpectedResponse)]);
    try {
      expect((await f.set(45)).status).toBe(200);
      expect((await f.set(0)).status).toBe(200);
    } finally {
      barrier.release();
    }
    expect(await pending).toMatchObject({
      status: 503,
      value: { code: 'dependency_unavailable', effect_status: 'not_applied' },
    });
    const start = observer.records.length;
    const retry = await post(threadId, requestKey);
    expect(retry.status).toBe(201);
    const retried = observer.records.slice(start).find((r) => r.statement === held.statement);
    expect(retried?.parameters[1]).toEqual(held.parameters[1]);
    expect(Number(retried?.parameters[2])).toBeGreaterThan(Number(held.parameters[2]));
    await assertWitness(threadId, retry.value.post, 'complete');
  } finally {
    await observer.close();
  }
});

test('uncertain commit replays its receipt and missed finalization recovers the exact interval', async () => {
  expect((await f.set(0)).status).toBe(200);
  const observer = observeSql(f.pool);
  try {
    const threadId = threads[1]!.id;
    const requestKey = key();
    const barrier = observer.hold({ statement: fence['~standard'].query.text }, 'after');
    const pending = post(threadId, requestKey);
    try {
      const held = await Promise.race([barrier.entered, pending.then(unexpectedResponse)]);
      expect(Number(held.parameters[fence.params.indexOf('partition_no')])).toBe(home(threadId));
      expect((await f.call('GET', f.path)).value.admissionState).toBe('pending');
      expect(await f.set(60)).toMatchObject({
        status: 503,
        value: { code: 'dependency_unavailable', effect_status: 'not_applied' },
      });
      observer.armFault({
        match: { statement: 'COMMIT' },
        boundary: 'after',
        error: new Error('simulated lost commit acknowledgement'),
      });
    } finally {
      barrier.release();
    }
    expect(await pending).toMatchObject({
      status: 500,
      value: { code: 'internal_error', effect_status: 'unknown', retryable: false },
    });
    const replay = await post(threadId, requestKey);
    expect(replay.status).toBe(201);
    const replayAgain = await post(threadId, requestKey);
    expect(replayAgain.status).toBe(201);
    expect(replayAgain.value.post.id).toBe(replay.value.post.id);
    assertPostingTransaction(observer.records, threadId, replay.value.post);
    await assertWitness(threadId, replay.value.post, 'complete');

    expect((await f.set(60)).status).toBe(200);
    const postedAt = Date.now() + 60_000;
    await f.system.clock.setCommandTime(new Date(postedAt).toISOString());
    const finalization = observer.records.find(
      ({ statement }) =>
        statement.includes('UPDATE content.publication_slow_permit SET state=$6') &&
        statement.includes('completed_at=clock_timestamp()'),
    );
    expect(finalization).toBeDefined();
    observer.armFault({
      match: { statement: finalization!.statement },
      boundary: 'before',
      error: new Error('simulated finalization outage'),
    });
    const committed = await post(threads[0]!.id, key());
    expect(committed.status).toBe(201);
    await assertWitness(threads[0]!.id, committed.value.post, 'in_flight');
    expect((await f.call('GET', f.path)).value).toMatchObject({ admissionState: 'pending', retryAfterSeconds: 1 });

    const aged = await f.pool.query(
      `UPDATE content.publication_slow_permit SET updated_at=clock_timestamp()-interval '31 seconds'
       WHERE route=$1 AND board_id=$2 AND state='in_flight'`,
      [routeOf(f.policyId), f.policyId],
    );
    expect(aged.rowCount).toBe(1);
    expect(await recoverBoardSlowModePage(f.pool)).toBe(1);
    expect(await recoverBoardSlowModePage(f.pool)).toBe(0);
    await assertWitness(threads[0]!.id, committed.value.post, 'complete');
    const retryAt = new Date(postedAt + 60_000).toISOString();
    expect((await f.call('GET', f.path)).value).toMatchObject({ admissionState: 'interval', retryAt });
    expect(await post(threadId, key())).toMatchObject({ status: 429, value: { code: 'board_slow_mode', retryAt } });
  } finally {
    await observer.close();
  }
});
