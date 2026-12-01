import { afterAll, beforeAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { fromPlainText } from '@rezics/document';
import type { PoolClient } from 'pg';
import {
  closeCommunityPoll,
  eraseCommunityPollBallot,
  insertCommunityPoll,
  readCommunityPoll,
  setCommunityPollBallot,
} from '../../src/content/community-poll-store.ts';
import erasePost from '../../src/content/erase-content.sql';
import restorePost from '../../src/content/restore-post.sql';
import startPurge from '../../src/content/start-post-purge.sql';
import { newId } from '../../src/route/route.ts';
import {
  call,
  createReply,
  createThreadAtomicityWorld,
  type ContentThread,
  type ThreadAtomicityWorld,
} from './thread-transaction-atomicity-fixture.ts';

let world: ThreadAtomicityWorld;
const beforeClose = '2026-12-01T08:00:00.000Z';
const scheduledClose = '2026-12-01T09:00:00.000Z';

beforeAll(async () => {
  world = await createThreadAtomicityWorld(`community_poll_${randomUUID().replaceAll('-', '')}`);
}, 90_000);

afterAll(async () => {
  await world?.system.close();
});

async function transaction<T>(body: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await world.system.database.pool.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
    const result = await body(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function anotherThread(): Promise<ContentThread> {
  const created = await call<{ thread: ContentThread }>(
    world.kernel,
    world.system.actors.author,
    'POST',
    '/v1/threads',
    {
      title: 'Another discussion',
      boardId: world.board.id,
      visibility: 'published',
      body: fromPlainText('Discuss and select one candidate.'),
      licence: 'MIT',
      subjectIds: [],
    },
    randomUUID(),
  );
  expect(created.response.status).toBe(201);
  return created.body.thread;
}

test('native sharded tallies retain option identities across change, withdrawal, and account erasure', async () => {
  const { id, route } = world.thread;
  const actorId = world.system.actors.author.actor.accountId;
  const otherId = world.system.actors.other.actor.accountId;
  const pool = world.system.database.pool;
  const reply = (accountId: string | null) => readCommunityPoll(pool, route, id, accountId);
  expect(await reply(actorId)).toBeNull();
  await transaction((client) =>
    insertCommunityPoll(client, route, id, {
      question: ' Which candidate? ',
      options: [
        { kind: 'subject', subjectId: world.conceptId },
        { kind: 'text', label: ' Other ' },
      ],
      closesAt: scheduledClose,
    }),
  );
  const initial = await reply(actorId);
  expect(initial).toMatchObject({
    question: 'Which candidate?',
    closesAt: scheduledClose,
    closedAt: null,
    ballot: { optionId: null, revision: 0 },
  });
  const [subject, text] = initial!.options;
  expect(subject).toMatchObject({ kind: 'subject', subjectId: world.conceptId, count: 0 });
  expect(text).toMatchObject({ kind: 'text', label: 'Other', count: 0 });
  const select = (accountId: string, expected: number, option: string | null, at = beforeClose) =>
    transaction((client) => setCommunityPollBallot(client, route, id, accountId, expected, option, at));

  expect(await select(actorId, 0, newId(route))).toEqual({ state: 'invalid-option' });
  expect(await select(actorId, 0, subject!.id)).toEqual({ state: 'changed', revision: 1, optionId: subject!.id });
  expect(await select(otherId, 0, subject!.id)).toEqual({ state: 'changed', revision: 1, optionId: subject!.id });
  expect((await reply(null))?.ballot).toBeNull();
  expect((await reply(otherId))?.ballot).toEqual({ revision: 1, optionId: subject!.id });
  expect((await reply(null))?.options.map((option) => option.count)).toEqual([2, 0]);

  expect(await select(actorId, 0, text!.id)).toEqual({ state: 'stale' });
  expect(await select(actorId, 1, subject!.id)).toEqual({ state: 'unchanged', revision: 1, optionId: subject!.id });
  expect(await select(actorId, 1, text!.id)).toEqual({ state: 'changed', revision: 2, optionId: text!.id });
  expect((await reply(actorId))?.options.map((option) => option.count)).toEqual([1, 1]);
  expect(await select(actorId, 2, null)).toEqual({ state: 'changed', revision: 3, optionId: null });
  expect((await reply(actorId))?.options.map((option) => option.count)).toEqual([1, 0]);
  expect(await select(actorId, 3, text!.id, scheduledClose)).toEqual({ state: 'closed' });

  expect(await transaction((client) => eraseCommunityPollBallot(client, route, id, actorId))).toBe(true);
  expect(await transaction((client) => eraseCommunityPollBallot(client, route, id, otherId))).toBe(true);
  expect(await transaction((client) => eraseCommunityPollBallot(client, route, id, otherId))).toBe(false);
  expect((await reply(null))?.options.map((option) => option.count)).toEqual([0, 0]);
});

test('manual close waits on admitted vote transactions and retires the voting window permanently', async () => {
  const { id, route } = await anotherThread();
  const actorId = world.system.actors.author.actor.accountId;
  const pool = world.system.database.pool;
  await transaction((client) =>
    insertCommunityPoll(client, route, id, {
      question: 'Choose before close',
      options: [
        { kind: 'text', label: 'One' },
        { kind: 'text', label: 'Two' },
      ],
    }),
  );
  const poll = (await readCommunityPoll(pool, route, id, actorId))!;
  const option = poll.options[0]!.id;

  await transaction(async (client) => {
    expect(await setCommunityPollBallot(client, route, id, actorId, 0, option, beforeClose)).toMatchObject({
      state: 'changed',
    });
    await expect(
      transaction(async (closing) => {
        await closing.query("SET LOCAL lock_timeout = '200ms'");
        await closeCommunityPoll(closing, route, id, scheduledClose);
      }),
    ).rejects.toMatchObject({ code: '55P03' });
  });
  expect(await transaction((client) => closeCommunityPoll(client, route, id, scheduledClose))).toBe('changed');
  expect(await transaction((client) => closeCommunityPoll(client, route, id, beforeClose))).toBe('unchanged');
  expect(
    await transaction((client) => setCommunityPollBallot(client, route, id, actorId, 1, null, beforeClose)),
  ).toEqual({ state: 'closed' });
  expect(await readCommunityPoll(pool, route, id, actorId)).toMatchObject({
    closedAt: scheduledClose,
    ballot: { optionId: option, revision: 1 },
  });
});

test('permanent opening erasure clears authored poll data and preserves subtractable ballots', async () => {
  const thread = await anotherThread();
  const { id, route } = thread;
  const { system, kernel } = world;
  const author = system.actors.author;
  const voter = system.actors.other.actor.accountId;
  const pool = system.database.pool;
  const reply = await createReply(system, kernel, author, thread, {
    body: fromPlainText('An unrelated reply'),
    licence: 'MIT',
    subjectIds: [],
    parentId: thread.firstPost.id,
  });
  const erase = (target: string, at: string | null) =>
    transaction(async (client) => {
      const input = { kind: 'post', route, id: target, deleted_at: at };
      const result = await client.query(
        erasePost.sql,
        erasePost.params.map((parameter) => input[parameter as keyof typeof input]),
      );
      expect(result.rowCount).toBe(1);
    });
  await transaction((client) =>
    insertCommunityPoll(client, route, id, {
      question: 'Sensitive question',
      options: [
        { kind: 'text', label: 'Sensitive label' },
        { kind: 'subject', subjectId: world.conceptId },
      ],
    }),
  );
  const initial = (await readCommunityPoll(pool, route, id, voter))!;
  const optionId = initial.options[0]!.id;
  expect(
    await transaction((client) => setCommunityPollBallot(client, route, id, voter, 0, optionId, beforeClose)),
  ).toMatchObject({ state: 'changed' });

  await erase(reply.id, null);
  expect((await readCommunityPoll(pool, route, id, voter))?.question).toBe('Sensitive question');
  await erase(thread.firstPost.id, beforeClose);
  await transaction(async (client) => {
    await restorePost.run(client, {
      route,
      post_id: thread.firstPost.id,
      author_id: author.actor.accountId,
      at: scheduledClose,
    });
  });
  expect(await readCommunityPoll(pool, route, id, voter)).toMatchObject({
    question: 'Sensitive question',
    ballot: { revision: 1, optionId },
  });

  await erase(thread.firstPost.id, beforeClose);
  await transaction(async (client) => {
    await startPurge.run(client, { route, post_id: thread.firstPost.id, at: scheduledClose, account_erasure: true });
  });
  expect(await readCommunityPoll(pool, route, id, voter)).toBeNull();
  expect(await transaction((client) => closeCommunityPoll(client, route, id, scheduledClose))).toBe('missing');
  expect(
    await transaction((client) => setCommunityPollBallot(client, route, id, voter, 1, null, scheduledClose)),
  ).toEqual({ state: 'missing' });
  const minimized = await pool.query(
    `SELECT p.question, o.option_id, o.label, o.subject_id,
            (SELECT sum(c.count)::text FROM content.community_poll_count c
             WHERE (c.route, c.thread_id, c.option_id) = (o.route, o.thread_id, o.option_id)) AS count
       FROM content.community_poll p JOIN content.community_poll_option o USING (route, thread_id)
       WHERE p.route=$1 AND p.thread_id=$2 ORDER BY o.ordinal`,
    [route, id],
  );
  expect(minimized.rows).toEqual(
    initial.options.map((option, index) => ({
      question: null,
      option_id: option.id,
      label: null,
      subject_id: null,
      count: index === 0 ? '1' : null,
    })),
  );
  expect(await transaction((client) => eraseCommunityPollBallot(client, route, id, voter))).toBe(true);
  expect(
    (
      await pool.query(
        'SELECT sum(count)::text AS count FROM content.community_poll_count WHERE route=$1 AND thread_id=$2',
        [route, id],
      )
    ).rows,
  ).toEqual([{ count: '0' }]);
});
