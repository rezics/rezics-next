import { afterAll, beforeAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { routeOf } from '../../src/route/route.ts';
import type { CloudEvent } from '../../src/events/log.ts';
import { encodeReceiptKey } from '../../src/command/receipt-key.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';
import { checkGrowth, assertGrowthAccessPaths } from '../support/growth.ts';
import { createGrowthAppealBoundariesFixture } from './support/growth-appeal-boundaries-fixture.ts';

let f: Awaited<ReturnType<typeof createGrowthAppealBoundariesFixture>>;
beforeAll(async () => {
  f = await createGrowthAppealBoundariesFixture();
}, 180_000);
afterAll(async () => {
  await f?.close();
});
const reason = { reason: 'Retained post policy statement' };
const authority = ['moderation:takedown'];
const path = (post: string) => `/v1/posts/${post}:takeDown`;
const history = (placeId: string, selection = 'all') =>
  `/v1/publication-places/${placeId}/moderation-history?kind=discussion&limit=1&targetKind=${selection}`;
async function act(post: string, key: string = randomUUID()) {
  const result = await f.call('POST', path(post), { bearer: f.people.decider.bearer, key, body: reason });
  expect(result.response.status).toBe(200);
  return { ...result, key };
}
async function read(url: string, bearer = f.people.reviewer.bearer) {
  return f.call('GET', url, { bearer });
}
async function source(target: string, key: string, board: string, kind: 'post' | 'thread' = 'post') {
  const { rows } = await f.db.admin.query(
    `SELECT d.*, r.partition_no, r.epoch, r.position, o.id AS event_id, o.type, o.data
     FROM content.moderation_decision d
     JOIN core.receipt r ON r.transaction_id=d.recorded_transaction_id
     JOIN core.outbox o ON o.partition_no=r.partition_no AND o.epoch=r.epoch AND o.position=r.position
       AND o.type='com.rezics.content.moderation.takedown.v1'
     WHERE d.route=$1 AND d.target_id=$2 AND r.idempotency_key=$3`,
    [
      routeOf(target),
      target,
      encodeReceiptKey(
        testReceiptKeys(),
        'content.moderation:takedown',
        { kind: 'account', id: f.people.decider.accountId },
        key,
      ),
    ],
  );
  expect(rows).toHaveLength(1);
  const row = rows[0]!;
  expect(row.board_id).toBe(board);
  expect(row.data).toMatchObject({ targetKind: kind, targetId: target, securityRevision: row.security_revision });
  const event: CloudEvent = {
    specversion: '1.0',
    id: row.event_id,
    source: `urn:rezics:log:${row.partition_no}.${row.epoch}`,
    type: row.type,
    time: new Date(row.decided_at).toISOString(),
    datacontenttype: 'application/json',
    sequence: String(row.position).padStart(19, '0'),
    data: row.data,
  };
  return { row, event, exact: `/v1/moderation-decisions/${row.decision_id}` };
}

test('native post action, authorized replay, durable projection and private inspection share one retained decision', async () => {
  const { boardId: board, realmId, postId: post, postRoute } = f.base.mainTarget;
  await f.grant(realmId, f.people.reviewer.accountId, authority);
  for (const who of [f.people.decider, f.people.reviewer]) await f.grant(post, who.accountId, authority);
  const first = await act(post);
  expect((await act(post, first.key)).body).toEqual(first.body);
  const { row, event, exact } = await source(post, first.key, board);
  await f.completeRegisteredCommand(f.people.decider.accountId, first.key);
  await f.completeRegisteredCommand(f.people.decider.accountId, first.key);
  await f.moderationEffect.run(event); // A duplicate delivery also converges at the native projector.
  const detail = await read(exact);
  expect(detail.response.status).toBe(200);
  if (!detail.body) throw new Error('Expected retained decision body');
  expect(detail.response.headers.get('cache-control')).toBe('private, no-store');
  expect(detail.body).toMatchObject({
    targetKind: 'post',
    targetId: post,
    statement: reason.reason,
    appealDeadline: expect.any(String),
    appeal: null,
  });
  expect(detail.body).not.toHaveProperty('deciderAccountId');
  const page = await read(history(realmId, 'post'));
  expect(page.response.status).toBe(200);
  expect(page.response.headers.get('cache-control')).toBe('private, no-store');
  const { viewer, targetContext: _targetContext, ...retainedDecision } = detail.body;
  expect(viewer).toMatchObject({ affectedAuthor: false, appeal: { state: 'unavailable', reason: 'not_affected_author' } });
  expect(page.body).toEqual({
    entries: [
      {
        ...retainedDecision,
        history: {
          reasonState: 'retained',
          decider: 'withheld',
          receipt: 'permitted',
          target: 'unavailable',
        },
      },
    ],
    nextCursor: null,
    viewer: { kind: 'board-moderator' },
  });
  expect((await f.call('GET', exact)).response.status).toBe(404);
  expect((await read(exact, f.people.reporter.bearer)).response.status).toBe(404);
  expect((await read(`/v1/posts/${post}`, f.people.reporter.bearer)).response.status).toBe(404);
  expect(
    (
      await f.db.admin.query('SELECT 1 FROM content.moderation_decision_board WHERE route=$1 AND board_id=$2', [
        routeOf(board),
        board,
      ])
    ).rowCount,
  ).toBe(1);
  // Simulate the retained native erasure disposition; delayed expiry cleanup must not disclose the old bytes.
  await f.db.admin.query(
    'UPDATE content.moderation_decision SET decider_account_id=NULL WHERE route=$1 AND decision_id=$2',
    [postRoute, row.decision_id],
  );
  expect((await read(exact)).body?.statement).toBe(reason.reason);
  await f.db.admin.query(
    "UPDATE content.moderation_decision SET decided_at=now()-interval '184 days' WHERE route=$1 AND decision_id=$2",
    [postRoute, row.decision_id],
  );
  expect((await read(exact)).body?.statement).toBe('');
  const retired = await read(history(realmId));
  expect(retired.body?.entries[0].statement).toBe('');
  expect(retired.body?.entries[0].history).toMatchObject({
    reasonState: 'retired',
    decider: 'retired',
  });
  await f.revokeTargetModeration(post, f.people.reviewer.accountId);
  expect((await read(exact)).response.status).toBe(404);
  expect((await read(history(realmId))).body?.entries).toEqual([]);
  await f.revokeTargetModeration(realmId, f.people.reviewer.accountId);
  expect((await read(history(realmId))).response.status).toBe(404);
  await f.revokeTargetModeration(post, f.people.decider.accountId);
  expect(
    (await f.call('POST', path(post), { bearer: f.people.decider.bearer, key: first.key, body: reason })).response
      .status,
  ).toBe(403);
}, 180_000);

test('native place history keeps physical work fixed across retained history at 256/1024/4096', async () => {
  const { boardId: board, realmId, postId: post } = await f.base.createRealmTarget('History growth', 'public');
  await f.grant(realmId, f.people.reviewer.accountId, authority);
  for (const who of [f.people.decider, f.people.reviewer]) await f.grant(post, who.accountId, authority);
  const denied = await f.createThread(board, 'Withheld history target');
  await f.grant(denied.threadId, f.people.decider.accountId, authority);
  const first = await act(post);
  await f.completeRegisteredCommand(f.people.decider.accountId, first.key);
  const { event, exact } = await source(post, first.key, board);
  // The reviewer can inspect the place and the post, but has no grant on the newer thread decisions.
  const samples = await checkGrowth(f.db, {
    name: 'native post decision and sparse place history',
    scales: [256, 1024, 4096],
    bounds: { rows: 'constant', statements: 'constant', blocks: 'logarithmic' },
    async grow(_db, scale, previous) {
      for (let index = previous; index < scale; index++) {
        // Dataset construction can outlive native credentials; renew through Auth outside measurement.
        if (index % 256 === 0) {
          for (const person of [f.people.decider, f.people.reviewer]) {
            person.bearer = (
              await f.base.system.auth.issue({
                accountId: person.accountId,
                clientId: f.base.system.auth.ordinaryClient.id,
                scopes: f.base.system.auth.ordinaryScopes,
              })
            ).bearer;
          }
        }
        const key = `retained-thread-${index}`;
        const action = await f.call('POST', `/v1/threads/${denied.threadId}:takeDown`, {
          bearer: f.people.decider.bearer,
          key,
          body: { reason: 'Retained source' },
        });
        expect(action.response.status, action.text).toBe(200);
        const { event } = await source(denied.threadId, key, board, 'thread');
        await f.moderationEffect.run(event);
      }
    },
    async operation(_db, scale, repetition) {
      const action = await act(post, `board-history-${scale}-${repetition}`);
      expect((await act(post, action.key)).body).toEqual(action.body);
      await f.moderationEffect.run(event);
      expect((await read(exact)).response.status).toBe(200);
      const sparse = await read(history(realmId));
      expect(sparse.response.status).toBe(200);
      expect(sparse.body?.entries).toEqual([]);
      expect(typeof sparse.body?.nextCursor).toBe('string');
      const filtered = await read(history(realmId, 'post'));
      expect(filtered.response.status).toBe(200);
      expect(filtered.body?.entries).toHaveLength(1);
      expect(filtered.body?.nextCursor).toBeNull();
      const cursor = encodeURIComponent(sparse.body!.nextCursor);
      expect((await read(`${history(realmId)}&cursor=${cursor}`)).body?.entries).toEqual([]);
      expect((await read(`${history(realmId, 'post')}&cursor=${cursor}`)).response.status).toBe(400);
    },
  });
  assertGrowthAccessPaths('native retained history', samples.samples, [
    'content.moderation_decision',
    'content.moderation_decision_board',
  ]);
}, 1_800_000);
