import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { AccessUnavailableError } from '../../src/access/unavailable.ts';
import { eraseAccountNoticesPage } from '../../src/content/notices.ts';
import { readContentReadingPage } from '../../src/content/reading-page.ts';
import chain from '../../src/content/read-chain.sql';
import discussionHeads from '../../src/content/read-discussion-heads.sql';
import counts from '../../src/content/reaction-count-page.sql';
import { routeOf } from '../../src/route/route.ts';
import { createReactionRelayBase, type CallResult } from './reaction-relay-convergence-fixture.ts';
import { observeSql, type SqlMatch } from './support/sql-observer.ts';

test('private Watch points bracket hydration and the closing Thread still gates the mounted page', async () => {
  const world = await createReactionRelayBase(undefined, { includeRetainedReactionSets: false });
  const { system, other, mainTarget } = world;
  const { pool } = system.database;
  const viewer = { bearer: other.bearer };
  const base = '/v1/threads/' + mainTarget.threadId;
  const watch = base + '/watch';
  const read = (path = base) => world.call('GET', path + '/reading-page', viewer);
  const trace = observeSql(pool);
  const during = async (path: string, match: SqlMatch, change: () => Promise<void>): Promise<CallResult> => {
    const paused = trace.hold(match, 'after');
    const pending = read(path);
    try {
      await Promise.race([
        paused.entered,
        pending.then((result) => {
          throw new Error('Mounted reader missed its disclosure boundary with status ' + result.response.status);
        }),
      ]);
      await change();
    } finally {
      paused.release();
      await pending.catch(() => {});
    }
    return pending;
  };
  const takeDown = async (path: string) => {
    await world.command('POST', path + ':takeDown', { reason: 'Withdraw during private hydration' }, {
      bearer: world.governance.bearer,
      expectedStatus: 200,
    });
  };
  try {
    const { post } = await world.command('POST', base + '/posts', {
      body: fromPlainText('Current public reply'),
      subjectIds: [],
      licence: 'CC0-1.0',
    });
    await world.command('PUT', watch, undefined, { ...viewer, expectedStatus: 204 });
    const start = trace.records.length;
    const current = await read();
    expect(current.response.status, current.text).toBe(200);
    expect(current.response.headers.get('cache-control')).toBe('private, no-store');
    expect(current.value?.watch).toEqual({ state: 'current', watching: true });
    const signed = trace.records.slice(start);
    const points = signed.filter(({ statement }) => statement.startsWith('SELECT 1 FROM content.thread_watch'));
    const key = [routeOf(other.accountId), mainTarget.threadId, other.accountId];
    expect(points.map((point) => point.parameters)).toEqual([key, key]);
    const point = points[0]!.statement;
    const edges = () => trace.records.filter(({ statement }) => statement === point).length;
    const roots = signed.filter(({ statement, parameters }) =>
      statement === chain.sql && parameters[chain.params.indexOf('kind')] === 'opening',
    );
    expect(roots).toHaveLength(2);
    const total = signed.findIndex(({ statement }) => statement === counts.sql);
    expect(signed.indexOf(roots[0]!)).toBeLessThan(signed.indexOf(points[0]!));
    expect(signed.indexOf(points[0]!)).toBeLessThan(total);
    expect(total).toBeLessThan(signed.indexOf(roots[1]!));
    expect(signed.indexOf(roots[1]!)).toBeLessThan(signed.indexOf(points[1]!));
    // After the second Watch point the complete opening closes in the reply set.
    const closing = signed.slice(signed.indexOf(points[1]!) + 1);
    expect(closing.filter(({ statement }) => statement === discussionHeads.sql)).toHaveLength(2);

    const deadline = Date.now() + 30_000;
    const actor = await system.access.authenticate(other.bearer, { pool, deadline });
    expect(actor).toMatchObject({ kind: 'account', accountId: other.accountId });
    const native = await readContentReadingPage(
      { pool, access: system.access, tokens: system.tokenKeys, clock: () => new Date(), routeKey: system.routeKey },
      mainTarget.threadId,
      actor,
      deadline,
    );
    // No invented account-home position. The Watch witness is the exact fresh second Thread anchor.
    expect(native.anchors.at(-1)).toBe(native.anchors[0]);
    const beforeGuest = edges();
    const guest = await world.call('GET', base + '/reading-page');
    expect(guest.value?.watch).toEqual({ state: 'sign_in_required' });
    expect(edges()).toBe(beforeGuest);
    const author = await world.call('GET', base + '/reading-page', { bearer: world.author.bearer });
    expect(author.value?.watch).toEqual({ state: 'current', watching: false });

    // A failed point never implies an absent edge. A first failure cannot earn a second attempt.
    for (const occurrence of [1, 2]) {
      const before = edges();
      trace.armFault({
        match: { statement: point, occurrence },
        boundary: 'after',
        error: new AccessUnavailableError('overloaded'),
      });
      const failed = await read();
      expect(failed.response.status, failed.text).toBe(200);
      expect(failed.value?.watch).toEqual({ state: 'unavailable', retryable: true });
      expect(failed.value?.currentness.watch).toBe('unavailable');
      expect(edges()).toBe(before + occurrence);
    }
    // The standalone path still discloses the Thread itself. Neither failure becomes 200 false.
    for (const statement of [chain.sql, point]) {
      const before = edges();
      trace.armFault({ match: { statement }, boundary: 'before', error: new AccessUnavailableError('overloaded') });
      const failed = await world.call('GET', watch, viewer);
      expect(failed.response.status, failed.text).toBe(503);
      expect(failed.value).not.toHaveProperty('watching');
      expect(edges()).toBe(before + Number(statement === point));
    }
    expect((await world.call('GET', watch, viewer)).value).toEqual({ watching: true });

    // Isolate the actual edge-erasure participant while the reader remains entitled.
    const beforeErasure = edges();
    const erased = await during(base, { statement: counts.sql }, async () => {
      let cursor: string | null = null;
      do {
        cursor = (await eraseAccountNoticesPage({ pool }, other.accountId, cursor)).next;
      } while (cursor !== null);
    });
    expect(erased.response.status, erased.text).toBe(200);
    expect(erased.value?.watch).toEqual({ state: 'unavailable', retryable: true });
    expect(edges()).toBe(beforeErasure + 2);
    expect((await world.call('GET', watch, viewer)).value).toEqual({ watching: false });

    // A selected reply erased before the second selection still changes the source witness.
    const removed = await during(base, { statement: counts.sql }, async () => {
      await world.command('DELETE', '/v1/posts/' + post.id, undefined);
    });
    expect(removed.response.status, removed.text).toBe(503);
    expect(removed.value?.code).toBe('dependency_unavailable');
    expect(removed.text).not.toContain('Current public reply');
    expect(removed.value).not.toHaveProperty('watch');

    // A denial during hydration stops the second point. A later denial still stops the response.
    const early = await world.createThread(world.mainBoardId, 'Concealed before Watch');
    const late = await world.createThread(world.mainBoardId, 'Concealed after Watch');
    for (const [target, match, expected] of [
      [early, { statement: counts.sql }, 1],
      [late, { statement: point, occurrence: 2 }, 2],
    ] as const) {
      const path = '/v1/threads/' + target.threadId;
      const before = edges();
      const hidden = await during(path, match, () => takeDown(path));
      expect(hidden.response.status, hidden.text).toBe(404);
      expect(hidden.value).not.toHaveProperty('watch');
      expect(hidden.value).not.toHaveProperty('thread');
      expect(edges()).toBe(before + expected);
      expect((await world.call('GET', path + '/watch', viewer)).response.status).toBe(404);
      expect(edges()).toBe(before + expected);
    }
  } finally {
    await trace.close();
    await system.close();
  }
}, 240_000);
