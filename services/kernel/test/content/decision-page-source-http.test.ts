import { afterAll, beforeAll, expect, test } from 'bun:test';
import { CommandUnavailableError, runCommand } from '../../src/command/command.ts';
import insertDecision from '../../src/content/insert-moderation-decision.sql';
import { createModerationDecisionEffect } from '../../src/content/moderation-decisions.ts';
import source from '../../src/content/decision-page-source.sql';
import postHeaders from '../../src/content/read-post-batch.sql';
import { SESSION_HEADER } from '../../src/http/request.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import {
  capturePointEvent,
  createNativePointFixture,
  type NativePointFixture,
} from './moderation-native-point-fixture.ts';
import { observeSql } from './support/sql-observer.ts';

let fixture: NativePointFixture;
beforeAll(async () => {
  fixture = await createNativePointFixture();
}, 120_000);
afterAll(async () => {
  await fixture?.close();
});

async function decide(title: string) {
  const target = await fixture.createThread(fixture.mainBoardId, title);
  const grant = await fixture.grant(target.postId, ['moderation:takedown']);
  const result = await fixture.command<{ securityRevision: string }>(
    'POST',
    `/v1/posts/${target.postId}:takeDown`,
    { reason: 'Retained private statement' },
    { bearer: fixture.moderator.bearer, expectedStatus: 200 },
  );
  const { rows } = await fixture.system.database.pool.query<{
    decision_id: string;
  }>(
    `SELECT decision_id FROM content.moderation_decision
     WHERE route=$1 AND target_id=$2 AND security_revision=$3`,
    [target.postRoute, target.postId, result.securityRevision],
  );
  expect(rows).toHaveLength(1);
  return {
    target,
    grant,
    path: `/v1/moderation-decisions/${rows[0]!.decision_id}`,
  };
}

/** Pause the actual initial selection; the competing outcome uses a mounted command. */
async function changeDuringRead(path: string, bearer: string, change: () => Promise<unknown>) {
  const observer = observeSql(fixture.system.database.pool);
  const barrier = observer.hold({ statement: source.sql }, 'after');
  const reading = fixture.call('GET', path, { bearer });
  try {
    await barrier.entered;
    await change();
    barrier.release();
    const result = await reading;
    expect(result.response.status).toBe(404);
    expect(result.value?.code).toBe('not_found');
    expect(result.response.headers.get(SESSION_HEADER)).toBeNull();
    expect(result.text).not.toContain('Retained private statement');
  } finally {
    barrier.release();
    await reading;
    await observer.close();
  }
}

test('an exact private read retires across appeal creation and resolution, then reopens the actual outcome', async () => {
  const { target, path } = await decide('Exact appeal source');
  const open = () => fixture.call('GET', path, { bearer: fixture.author.bearer });
  expect(
    (
      await fixture.call('GET', `/v1/posts/${target.postId}`, {
        bearer: fixture.author.bearer,
      })
    ).response.status,
  ).toBe(404);
  const first = await open();
  expect(first.response.status).toBe(200);
  expect(first.value).toMatchObject({
    targetId: target.postId,
    statement: 'Retained private statement',
    appeal: null,
    viewer: { affectedAuthor: true, appeal: { state: 'permitted' } },
    targetContext: { state: 'concealed' },
  });
  expect(first.value).not.toHaveProperty('witness');
  expect(first.value).not.toHaveProperty('decider_account_id');
  expect(first.response.headers.get(SESSION_HEADER)).not.toBeNull();
  const contextObserver = observeSql(fixture.system.database.pool);
  try {
    contextObserver.armFault({
      match: { statement: postHeaders.sql },
      boundary: 'before',
      error: new CommandUnavailableError('overloaded', 0),
    });
    const unavailable = await open();
    expect(unavailable.response.status).toBe(200);
    expect(unavailable.value?.targetContext).toEqual({ state: 'unavailable' });
    expect(unavailable.value?.viewer.appeal).toEqual({ state: 'permitted' });
    expect(unavailable.value?.appeal).toBeNull();
  } finally {
    await contextObserver.close();
  }
  expect((await fixture.call('GET', path, { bearer: fixture.other.bearer })).response.status).toBe(404);
  let appealId = '';
  await changeDuringRead(path, fixture.moderator.bearer, async () => {
    const key = crypto.randomUUID();
    const body = { statement: 'Please reconsider' };
    const appeal = await fixture.call('POST', `${path}:appeal`, {
      bearer: fixture.author.bearer,
      key,
      body,
    });
    expect(appeal.response.status).toBe(201);
    const retry = await fixture.call('POST', `${path}:appeal`, {
      bearer: fixture.author.bearer,
      key,
      body,
    });
    expect(retry.response.status).toBe(201);
    expect(retry.value).toEqual(appeal.value);
    appealId = appeal.value!.id;
  });
  const pending = await open();
  expect(pending.value?.appeal).toMatchObject({
    id: appealId,
    outcome: null,
    resolvedAt: null,
  });
  expect(pending.value?.viewer.appeal).toEqual({ state: 'unavailable', reason: 'already_appealed' });
  expect(
    (
      await fixture.call('POST', `${path}:appeal`, {
        bearer: fixture.author.bearer,
        key: crypto.randomUUID(),
        body: { statement: 'Another appeal' },
      })
    ).response.status,
  ).toBe(409);
  const resolution = `/v1/moderation-appeals/${appealId}:resolve`;
  expect(
    (
      await fixture.call('POST', resolution, {
        bearer: fixture.moderator.bearer,
        key: crypto.randomUUID(),
        body: { outcome: 'uphold', statement: 'Original decider' },
      })
    ).response.status,
  ).toBe(403);
  await fixture.grant(target.postId, ['moderation:takedown'], fixture.other.accountId);
  await changeDuringRead(path, fixture.author.bearer, () =>
    fixture.command(
      'POST',
      resolution,
      { outcome: 'uphold', statement: 'Independent resolution' },
      { bearer: fixture.other.bearer, expectedStatus: 200 },
    ),
  );
  const head = () =>
    fixture.system.database.pool
      .query('SELECT epoch,position FROM core.partition WHERE partition_no=$1', [partitionOf(routeOf(target.postId)!)])
      .then(({ rows }) => rows);
  const before = await head();
  const resolved = await open();
  expect(resolved.response.status).toBe(200);
  expect(resolved.value?.appeal).toMatchObject({
    id: appealId,
    outcome: 'upheld',
    statement: 'Independent resolution',
  });
  expect(resolved.value?.appeal.resolvedAt).toBeString();
  expect(resolved.value?.viewer.appeal).toEqual({ state: 'unavailable', reason: 'already_appealed' });
  expect(await head()).toEqual(before);
}, 120_000);

test('current advice uses the command clock at the inclusive boundary and does not consume an appeal', async () => {
  const { path } = await decide('Inclusive native advice');
  const initial = await fixture.call('GET', path, { bearer: fixture.author.bearer });
  const deadline = initial.value!.appealDeadline;
  try {
    await fixture.system.clock.setCommandTime(deadline);
    const at = await fixture.call('GET', path, { bearer: fixture.author.bearer });
    expect(at.response.status).toBe(200);
    expect(at.value?.viewer).toMatchObject({ observedAt: deadline, appeal: { state: 'permitted' } });
    await fixture.system.clock.setCommandTime(new Date(Date.parse(deadline) + 1).toISOString());
    const late = await fixture.call('GET', path, { bearer: fixture.author.bearer });
    expect(late.value?.viewer.appeal).toEqual({ state: 'unavailable', reason: 'deadline_passed' });
    expect(late.value?.appeal).toBeNull();
    expect(
      (
        await fixture.call('POST', `${path}:appeal`, {
          bearer: fixture.author.bearer,
          key: crypto.randomUUID(),
          body: { statement: 'Too late' },
        })
      ).response.status,
    ).toBe(422);
    await fixture.system.clock.setCommandTime(deadline);
    await fixture.command('POST', `${path}:appeal`, { statement: 'At the deadline' });
    expect((await fixture.call('GET', path, { bearer: fixture.author.bearer })).value?.viewer.appeal).toEqual({
      state: 'unavailable',
      reason: 'already_appealed',
    });
  } finally {
    await fixture.system.clock.setCommandTime(new Date().toISOString());
  }
}, 120_000);

test('independent reversal exposes only current header context and keeps the original decision identity', async () => {
  const { path, target } = await decide('Current context after reversal');
  const appeal = await fixture.command<{ id: string }>('POST', `${path}:appeal`, { statement: 'Please restore' });
  await fixture.grant(target.postId, ['moderation:takedown'], fixture.other.accountId);
  await fixture.command(
    'POST',
    `/v1/moderation-appeals/${appeal.id}:resolve`,
    {
      outcome: 'reverse',
      statement: 'Restore this post',
    },
    { bearer: fixture.other.bearer, expectedStatus: 200 },
  );
  const author = await fixture.call('GET', path, { bearer: fixture.author.bearer });
  expect(author.response.status).toBe(200);
  expect(author.value?.targetContext).toEqual({
    state: 'available',
    kind: 'thread',
    threadId: target.threadId,
    postId: target.postId,
    boardId: target.boardId,
    threadTitle: 'Current context after reversal',
    boardTitle: expect.any(String),
  });
  expect(author.value?.targetId).toBe(target.postId);
  expect(author.value?.statement).toBe('Retained private statement');
  expect(author.value?.targetContext).not.toHaveProperty('body');
  expect(
    (await fixture.call('GET', `/v1/posts/${target.postId}`, { bearer: fixture.author.bearer })).response.status,
  ).toBe(200);
  const moderator = await fixture.call('GET', path, { bearer: fixture.moderator.bearer });
  expect(moderator.value?.viewer).toMatchObject({
    affectedAuthor: false,
    appeal: { state: 'unavailable', reason: 'not_affected_author' },
  });
  for (const bearer of [undefined, fixture.system.actors.suspended.bearer]) {
    const denied = await fixture.call('GET', path, bearer === undefined ? {} : { bearer });
    expect([401, 404]).toContain(denied.response.status);
    expect(denied.response.headers.get(SESSION_HEADER)).toBeNull();
    expect(denied.text).not.toContain('Retained private statement');
  }
}, 120_000);

test('a current moderator loses exact disclosure when their native grant is revoked during selection', async () => {
  const { path, grant } = await decide('Revoked exact reader');
  await changeDuringRead(path, fixture.moderator.bearer, () =>
    fixture.command('POST', '/v1/grants:revoke', grant, {
      bearer: fixture.governance.bearer,
      expectedStatus: 200,
    }),
  );
  expect((await fixture.call('GET', path, { bearer: fixture.author.bearer })).response.status).toBe(200);
}, 120_000);

test('failure of the final exact source withholds the retained response and its session provenance', async () => {
  const { path } = await decide('Unavailable exact reader');
  const observer = observeSql(fixture.system.database.pool);
  try {
    observer.armFault({
      match: { statement: source.sql, occurrence: 2 },
      boundary: 'before',
      error: new CommandUnavailableError('deadline', 0),
    });
    const result = await fixture.call('GET', path, {
      bearer: fixture.author.bearer,
    });
    expect(result.response.status).toBe(503);
    expect(result.value?.code).toBe('deadline_exceeded');
    expect(result.response.headers.get(SESSION_HEADER)).toBeNull();
    expect(result.text).not.toContain('Retained private statement');
  } finally {
    await observer.close();
  }
}, 120_000);

test('a retained board decision has no affected author, notice or appeal deadline', async () => {
  const { boardId, boardRoute } = fixture.mainTarget;
  await fixture.grant(boardId, ['moderation:takedown']);
  const pool = fixture.system.database.pool;
  const decisionId = newId(boardRoute);
  const readEvent = await capturePointEvent(pool, boardId);
  // Policy takedown is no longer mounted. Exercise the retained source and its projector directly.
  await runCommand(pool, { maintenance: true, partition: partitionOf(boardRoute) }, async (tx, { transactionId }) => {
    await insertDecision.run(tx, {
      route: boardRoute,
      decision_id: decisionId,
      target_kind: 'board',
      target_id: boardId,
      board_id: boardId,
      statement: 'Board decision',
      revision_id: null,
      prior_visibility: null,
      decider_account_id: fixture.moderator.actor.accountId,
      security_revision: '1',
      recorded_transaction_id: transactionId,
      decided_at: new Date().toISOString(),
    });
    return {
      value: null,
      events: [
        {
          type: 'com.rezics.content.moderation.takedown.v1',
          data: { targetKind: 'board', targetId: boardId, securityRevision: '1' },
        },
      ],
    };
  });
  const event = (await readEvent()).events[0]!;
  const effect = createModerationDecisionEffect(pool);
  await effect.run(event);
  await effect.run(event);
  expect((await pool.query('SELECT 1 FROM content.notice WHERE decision_id=$1', [decisionId])).rowCount).toBe(0);
  const projected = await pool.query(
    'SELECT 1 FROM content.moderation_decision_board WHERE route=$1 AND board_id=$2 AND decision_id=$3',
    [boardRoute, boardId, decisionId],
  );
  expect(projected.rowCount).toBe(1);
  const path = `/v1/moderation-decisions/${decisionId}`;
  const result = await fixture.call('GET', path, { bearer: fixture.moderator.bearer });
  expect(result.response.status).toBe(200);
  expect(result.value).toMatchObject({
    targetKind: 'board',
    targetId: boardId,
    statement: 'Board decision',
    appealDeadline: null,
    appeal: null,
    viewer: { affectedAuthor: false, appeal: { state: 'unsupported', reason: 'board' } },
  });
  expect((await fixture.call('GET', path, { bearer: fixture.author.bearer })).response.status).toBe(404);
}, 120_000);

test('removed targets keep the exact decision while ordinary header context becomes unavailable', async () => {
  const { target, path } = await decide('Removed exact target');
  await fixture.command('DELETE', `/v1/posts/${target.postId}`, undefined, {
    bearer: fixture.author.bearer,
    expectedStatus: 204,
  });

  const result = await fixture.call('GET', path, { bearer: fixture.author.bearer });
  expect(result.response.status).toBe(200);
  expect(result.value).toMatchObject({
    targetId: target.postId,
    statement: 'Retained private statement',
    viewer: { affectedAuthor: true },
    targetContext: { state: 'unavailable' },
  });
  expect(result.response.headers.get(SESSION_HEADER)).not.toBeNull();
  expect(
    (await fixture.call('GET', `/v1/posts/${target.postId}`, { bearer: fixture.author.bearer })).response.status,
  ).toBe(404);
}, 120_000);

test('an empty exact source and an account switch remain indistinguishable', async () => {
  const { path } = await decide('Switched account exact source');
  const switched = await fixture.call('GET', path, { bearer: fixture.reader.bearer });
  const empty = await fixture.call('GET', `/v1/moderation-decisions/${fixture.reader.accountId}`, {
    bearer: fixture.author.bearer,
  });

  for (const result of [switched, empty]) {
    expect(result.response.status).toBe(404);
    expect(result.value?.code).toBe('not_found');
    expect(result.response.headers.get(SESSION_HEADER)).toBeNull();
    expect(result.text).not.toContain('Retained private statement');
  }
}, 120_000);

test('suspending the independent author during selection retires disclosure and session provenance', async () => {
  const { path } = await decide('Revoked native author session');
  // Pending appeals bypass advice preparation: independent decision disclosure
  // must still reauthenticate the author rather than depend on that advice gate.
  await fixture.command('POST', `${path}:appeal`, { statement: 'Pending before suspension' });
  await changeDuringRead(path, fixture.author.bearer, () =>
    fixture.command(
      'POST',
      `/v1/accounts/${fixture.author.accountId}:suspend`,
      { reason: 'Revoke current admission' },
      {
        bearer: fixture.governance.bearer,
        expectedStatus: 200,
      },
    ),
  );
  expect((await fixture.call('GET', path, { bearer: fixture.moderator.bearer })).response.status).toBe(200);
}, 120_000);
