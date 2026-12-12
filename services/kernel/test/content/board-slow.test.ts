import '../../src/http/kernel.ts';
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { createHmac } from 'node:crypto';
import { fromPlainText } from '@rezics/document';
import { newId, routeOf } from '../../src/route/route.ts';
import { slowModeFixture } from './support/slow-mode-fixture.ts';
import { observeSql } from './support/sql-observer.ts';

setDefaultTimeout(180_000);
let f: Awaited<ReturnType<typeof slowModeFixture>>;
let threads: Awaited<ReturnType<typeof f.thread>>[];
const input = { body: fromPlainText('An ordinary post'), licence: 'MIT' };
const key = (): string => crypto.randomUUID();
const post = (thread = threads[0]!, requestKey = key(), body = input) =>
  f.call('POST', `/v1/threads/${thread.id}/posts`, body, { key: requestKey });

beforeAll(async () => {
  f = await slowModeFixture();
  threads = [await f.thread(), await f.thread(), await f.thread('draft')];
});
afterAll(async () => {
  await f?.close();
});

test('preserves a pre-upgrade board-scoped actor interval during key migration', async () => {
  const route = routeOf(f.policyId)!;
  const actorId = f.author.actor.accountId;
  const legacyKey = createHmac('sha256', f.system.routeKey)
    .update(`content.board.slow-mode\n${f.policyId}\n${actorId}`)
    .digest();
  expect((await f.set(60)).value).toMatchObject({
    intervalSeconds: 60,
    retryAt: null,
    nextEligibleAt: null,
    canChange: true,
    exempt: true,
    admissionState: 'ready',
    retryAfterSeconds: 0,
  });
  await f.pool.query(
    `INSERT INTO content.publication_slow_actor(route,board_id,actor_key,posted_at)
     VALUES ($1,$2,$3,clock_timestamp())`,
    [route, f.policyId, legacyKey],
  );
  try {
    const status = (await f.call('GET', f.path)).value;
    expect(status.retryAt).toBe(status.nextEligibleAt);
    expect(Date.parse(status.retryAt)).toBeGreaterThan(Date.now());
    expect((await post()).status).toBe(429);
    const rows = await f.pool.query<{ actor_key: Buffer }>(
      'SELECT actor_key FROM content.publication_slow_actor WHERE route=$1 AND board_id=$2',
      [route, f.policyId],
    );
    expect(rows.rows.some(({ actor_key }) => actor_key.equals(legacyKey))).toBe(false);
  } finally {
    await f.pool.query('DELETE FROM content.publication_slow_actor WHERE route=$1 AND board_id=$2', [
      route,
      f.policyId,
    ]);
    await f.set(0);
  }
});

test('bounded moderator setting, cross-thread concurrent admission, stable retry, replay and ordinary edits', async () => {
  expect((await f.call('GET', f.path)).value).toEqual({
    intervalSeconds: 0,
    retryAt: null,
    nextEligibleAt: null,
    canChange: false,
    exempt: false,
    admissionState: 'ready',
    retryAfterSeconds: 0,
  });
  expect((await f.call('PUT', f.path, { intervalSeconds: 60 }, { other: true })).status).toBe(403);
  for (const intervalSeconds of [-1, 86401, 0.5]) expect((await f.set(intervalSeconds)).status).toBe(400);
  const settingKey = key();
  expect((await f.set(60, settingKey)).status).toBe(200);
  const observer = observeSql(f.pool);
  try {
    const requestKeys = [key(), key()];
    const attempts = await Promise.all([post(threads[0], requestKeys[0]), post(threads[1], requestKeys[1])]);
    expect(attempts.filter((result) => result.status === 201)).toHaveLength(1);
    const winner = attempts.findIndex((result) => result.status === 201);
    const loser = attempts[1 - winner]!;
    // Pending contention can precede finalization. Once the winner returns, the interval must be visible.
    expect([429, 503]).toContain(loser.status);
    expect(loser.value.effect_status).toBe('not_applied');
    const denied = await post(threads[1 - winner], requestKeys[1 - winner]);
    expect(denied.status).toBe(429);
    const retryAt = denied.value.retryAt;
    if (loser.status === 429) expect(loser.value.retryAt).toBe(retryAt);
    expect(denied.value).toMatchObject({
      code: 'board_slow_mode',
      effect_status: 'not_applied',
      intervalSeconds: 60,
    });
    expect(Date.parse(retryAt)).toBeGreaterThan(Date.now());
    const before = observer.records.length;
    const replay = await post(threads[winner], requestKeys[winner]);
    expect(replay.status).toBe(201);
    expect(replay.value.post.id).toBe(attempts[winner]!.value.post.id);
    expect(
      observer.records.slice(before).filter((r) => r.statement.includes('INSERT INTO content.publication_slow_actor')),
    ).toHaveLength(0);
    const deniedStart = observer.records.length;
    expect((await post()).value.retryAt).toBe(retryAt);
    // The idempotent mode/actor initialization probes may run, but denial cannot reserve or charge.
    const deniedSlowWrites = observer.records
      .slice(deniedStart)
      .filter(
        ({ statement }) =>
          /\b(?:INSERT INTO|UPDATE|DELETE FROM)\s+content\.publication_slow_(?:permit|ticket)\b/i.test(statement) ||
          /\b(?:UPDATE|DELETE FROM)\s+content\.publication_slow_mode\b/i.test(statement) ||
          /\bUPDATE\s+content\.publication_slow_actor\s+SET\s+posted_at\b/i.test(statement),
      );
    expect(deniedSlowWrites).toHaveLength(0);
    await f.pool.query("UPDATE access.account SET state='suspended' WHERE route=$1 AND account_id=$2", [
      routeOf(f.author.actor.accountId),
      f.author.actor.accountId,
    ]);
    try {
      expect((await post(threads[winner], requestKeys[winner])).status).toBe(403);
    } finally {
      await f.pool.query("UPDATE access.account SET state='active' WHERE route=$1 AND account_id=$2", [
        routeOf(f.author.actor.accountId),
        f.author.actor.accountId,
      ]);
    }

    expect((await f.call('GET', f.path)).value).toMatchObject({ intervalSeconds: 60, retryAt, exempt: false });
    expect((await f.revise(attempts[winner]!.value.post, {})).status).toBe(429);
    expect((await f.revise(threads[2]!.firstPost, { visibility: 'published' })).status).toBe(429);
    expect(
      (
        await f.call('POST', '/v1/threads', {
          ...input,
          title: 'Another opening',
          subjectIds: [],
          placeId: f.placeId,
          visibility: 'draft',
        })
      ).status,
    ).toBe(429);
    // Another account has its own lane; a draft still reserves that lane.
    expect(
      (await f.call('POST', `/v1/threads/${threads[0]!.id}/posts`, { ...input, visibility: 'draft' }, { other: true }))
        .status,
    ).toBe(201);
    expect((await f.call('POST', `/v1/threads/${threads[1]!.id}/posts`, input, { other: true })).status).toBe(429);
    // Status reports only the actual actor; explicit moderator writes reserve nothing.
    expect((await f.asModerator('GET', f.path)).value).toEqual({
      intervalSeconds: 60,
      retryAt: null,
      nextEligibleAt: null,
      canChange: true,
      exempt: true,
      admissionState: 'ready',
      retryAfterSeconds: 0,
    });
    const exemptStart = observer.records.length;
    for (let i = 0; i < 2; i++) {
      const response = await f.asModerator('POST', `/v1/threads/${threads[0]!.id}/posts`, input);
      expect(response.status).toBe(201);
    }
    expect(
      observer.records
        .slice(exemptStart)
        .some(({ statement }) => /\bcontent\.publication_slow_(?:permit|ticket)\b/i.test(statement)),
    ).toBe(false);
    expect((await f.set(0)).status).toBe(200);
    expect((await post()).status).toBe(201);
    expect((await f.set(60, settingKey)).value.intervalSeconds).toBe(60); // Original receipt, not a new setting write.
    expect((await f.call('GET', f.path)).value.intervalSeconds).toBe(0);
  } finally {
    await observer.close();
  }
});

test('a Post revision charges the interval while hosted structure and exact consent changes reserve nothing', async () => {
  const catalogue = threads[0]!;
  const catalogueId = catalogue.firstPost.id;
  const source = threads[2]!;
  expect((await f.set(60)).status).toBe(200);
  const current = await f.call('GET', f.path);
  expect(current.status).toBe(200);
  if (current.value.retryAt) await f.system.clock.setCommandTime(current.value.retryAt);

  const observer = observeSql(f.pool);
  try {
    const edit = await f.revise(source.firstPost, { visibility: 'draft' });
    expect(edit.status).toBe(200);
    const { id: postId, revisionId, sha256 } = edit.value.post;
    const target = { threadId: source.id, postId, revisionId, sha256 };
    expect(
      observer.records.filter(({ statement }) => statement.includes('INSERT INTO content.publication_slow_permit')),
    ).toHaveLength(1);
    const interval = await f.call('GET', f.path);
    expect(interval.value.admissionState).toBe('interval');

    const start = observer.records.length;
    const chapter = {
      occurrenceId: newId(routeOf(catalogueId)!),
      parentId: null,
      position: 0,
      title: 'Chapter one',
      kind: 'chapter',
      target,
    };
    const created = await f.command('/v1/hostedCatalogues', {
      postId: catalogueId,
      threadId: catalogue.id,
      placements: [chapter],
    });
    await f.command(
      `/v1/hostedCatalogues/${catalogueId}:revise`,
      {
        expectedRevisionId: created.revisionId,
        placements: [{ ...chapter, title: 'The first chapter' }],
      },
      200,
    );
    const consent = { catalogueId, target };
    const issued = await f.command(`/v1/posts/${postId}:issueRevisionDisclosure`, consent, 200);
    expect(issued.state).toBe('issued');
    const revoked = await f.command(
      `/v1/posts/${postId}:revokeRevisionDisclosure`,
      {
        ...consent,
        disclosureId: issued.disclosureId,
      },
      200,
    );
    expect(revoked.state).toBe('revoked');
    expect(
      observer.records
        .slice(start)
        .some(({ statement }) => /\bcontent\.publication_slow_(?:mode|actor|permit|ticket)\b/i.test(statement)),
    ).toBe(false);
    expect(await f.revise(edit.value.post, {})).toMatchObject({
      status: 429,
      value: { code: 'board_slow_mode', retryAt: interval.value.retryAt, effect_status: 'not_applied' },
    });
  } finally {
    await observer.close();
  }
});

test('late write failure rolls back the reservation; same key can retry and successful replay charges once', async () => {
  // Reset only this discussion policy before the independent rollback outcome.
  await f.pool.query('DELETE FROM content.publication_slow_actor WHERE route=$1 AND board_id=$2', [
    routeOf(f.policyId),
    f.policyId,
  ]);
  expect((await f.set(60)).status).toBe(200);
  await f.pool.query(`CREATE FUNCTION public.reject_slow_post() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF NEW.type='com.rezics.content.post.created.v1' THEN RAISE EXCEPTION 'slow rollback fault'; END IF; RETURN NEW; END $$`);
  await f.pool.query(
    'CREATE TRIGGER reject_slow_post BEFORE INSERT ON core.outbox FOR EACH ROW EXECUTE FUNCTION public.reject_slow_post()',
  );
  const requestKey = key();
  try {
    expect(await post(threads[0], requestKey)).toMatchObject({ status: 500, value: { effect_status: 'not_applied' } });
  } finally {
    await f.pool.query('DROP TRIGGER reject_slow_post ON core.outbox');
    await f.pool.query('DROP FUNCTION public.reject_slow_post()');
  }
  expect((await f.call('GET', f.path)).value).toMatchObject({ admissionState: 'ready', retryAt: null });
  const attempt = async () =>
    (
      await f.pool.query(
        `SELECT p.state AS permit, t.state AS ticket, p.generation::int AS generation
     FROM content.publication_slow_permit p JOIN content.publication_slow_ticket t
       ON t.route=p.thread_route AND t.board_id=p.board_id AND t.command_key=p.command_key AND t.generation=p.generation
     WHERE p.route=$1 AND p.board_id=$2`,
        [routeOf(f.policyId), f.policyId],
      )
    ).rows;
  expect(await attempt()).toEqual([{ permit: 'cancelled', ticket: 'cancelled', generation: 1 }]);
  const retry = await post(threads[0], requestKey);
  expect(retry.status).toBe(201);
  expect(await post(threads[0], requestKey)).toMatchObject({
    status: 201,
    value: { post: { id: retry.value.post.id } },
  });
  expect(await attempt()).toEqual([{ permit: 'complete', ticket: 'committed', generation: 2 }]);
  const denied = await post();
  expect(denied.status).toBe(429);
  // At the exposed retry boundary, an ordinary request is admitted again.
  await f.system.clock.setCommandTime(denied.value.retryAt);
  expect((await post()).status).toBe(201);
});
