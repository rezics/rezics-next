import { expect, test } from 'bun:test';
import type { FeedPage } from '../../src/content/feed-contract.ts';
import { createFeedActivityStore, feedRoute } from '../../src/content/feed-activity.ts';
import threads from '../../src/content/read-chain-batch.sql';
import counts from '../../src/content/reaction-count-page.sql';
import slots from '../../src/content/reaction-viewer.sql';
import { exerciseDiscussionPressure } from './support/discussion-pressure.ts';
import { observeSql } from './support/sql-observer.ts';
import { createReactionRelayBase, type ReactionRelayBase } from './reaction-relay-convergence-fixture.ts';

// Only delivery is driven explicitly. Follow checks, thread disclosure and reaction reads stay native.
async function deliverThread(world: ReactionRelayBase, realmId: string, threadId: string) {
  const store = createFeedActivityStore({
    clock: () => new Date(),
    pool: world.system.database.pool,
    tokens: world.system.tokenKeys,
  });
  const {
    rows: [event],
  } = await world.system.database.pool.query<{
    partition_no: number;
    epoch: number;
    position: string;
    event_seq: number;
    data: { activityAt: string };
  }>(
    `SELECT partition_no,epoch,position::text,event_seq,data FROM core.outbox
          WHERE type='com.rezics.content.thread.created.v1' AND data->>'threadId'=$1`,
    [threadId],
  );
  if (!event) throw new Error('Native thread creation event missing');
  const reasonTarget = { type: 'realm' as const, id: realmId };
  await store.applyFollowingActivity(
    {
      accountId: world.other.accountId,
      reasonTarget,
      activity: {
        id: `${event.partition_no}.${event.epoch}.${event.position}.${event.event_seq}:realm:${realmId}`,
        source: {
          partition: event.partition_no,
          epoch: event.epoch,
          position: event.position,
          eventIndex: event.event_seq,
        },
        occurredAt: event.data.activityAt,
        target: reasonTarget,
        object: {
          owner: 'content',
          kind: 'thread',
          route: feedRoute(threadId),
          id: threadId,
          threadId,
        },
      },
    },
    Date.now() + 30_000,
  );
}

test('Realm-selected Following retains native membership, kind conjunction, sparse positions and current disclosure', async () => {
  const world = await createReactionRelayBase();
  try {
    for (const group of ['personal_library', 'reading_progress', 'search'])
      await world.command('POST', `/v1/platform/exposure/${group}:open`, undefined, {
        bearer: world.governance.bearer,
        expectedStatus: 200,
      });
    const selected = await world.createRealmTarget('Selected Realm', 'public');
    const unrelated = await world.createRealmTarget('Unrelated Realm', 'public');
    const realms: string[] = [];
    // Retain references to actual committed source events. Delivery uses the native
    // inbox writer; no replacement reader, summary or membership verdict is supplied.
    for (const target of [selected, unrelated]) {
      const realm = await world.call('GET', `/v1/realms/${target.realmId}`);
      expect(realm.response.status, realm.text).toBe(200);
      const realmId = target.realmId;
      realms.push(realmId);
      await world.command('PUT', `/v1/follows/${realmId}`, undefined, { bearer: world.other.bearer });
      await deliverThread(world, realmId, target.threadId);
    }
    const query = new URLSearchParams({ stream: 'following', realmId: realms[0]!, kind: 'thread', limit: '1' });
    const page = async (parameters = query) => {
      const result = await world.call('GET', `/v1/feedItems?${parameters}`, { bearer: world.other.bearer });
      expect(result.response.status, result.text).toBe(200);
      expect(result.response.headers.get('cache-control')).toBe('private, no-store');
      return result.value as FeedPage;
    };
    const sparse = await page();
    expect(sparse.feedItems).toEqual([]);
    expect(sparse.next).toBeString();
    expect(sparse.sources).toEqual({ following: 'ready', discovery: 'not_requested', continue: 'not_requested' });
    query.set('cursor', sparse.next!);
    const next = await page();
    expect(next.feedItems.map((item) => item.key.id)).toEqual([selected.threadId]);
    expect(next.feedItems[0]).toMatchObject({ source: 'following', key: { kind: 'thread' } });
    const rebound = new URLSearchParams(query);
    rebound.set('realmId', realms[1]!);
    expect((await world.call('GET', `/v1/feedItems?${rebound}`, { bearer: world.other.bearer })).response.status).toBe(
      400,
    );
    query.delete('cursor');
    query.set('limit', '20');
    query.set('kind', 'collection');
    expect((await page()).feedItems).toEqual([]);
    query.set('kind', 'thread');
    query.set('stream', 'home');
    const home = await page();
    expect(home.feedItems.map((item) => item.key.id)).toEqual([selected.threadId]);
    expect(home.sources.following).toBe('ready');
    await world.command(
      'POST',
      `/v1/posts/${selected.postId}:takeDown`,
      { reason: 'Withdraw current opening' },
      {
        bearer: world.governance.bearer,
        expectedStatus: 200,
      },
    );
    expect((await page()).feedItems).toEqual([]);
  } finally {
    await world.system.close();
  }
}, 180_000);

test('Realm-selected Following stops disclosing a withdrawn Book before inbox cleanup', async () => {
  const world = await createReactionRelayBase();
  try {
    for (const group of ['personal_library', 'reading_progress', 'search'])
      await world.command('POST', `/v1/platform/exposure/${group}:open`, undefined, {
        bearer: world.governance.bearer,
        expectedStatus: 200,
      });
    const { realmId } = world.mainTarget;
    const realm = await world.call('GET', `/v1/realms/${realmId}`);
    expect(realm.response.status, realm.text).toBe(200);
    const { subject } = await world.command<{ subject: { id: string } }>('POST', '/v1/subjects', {
      type: 'schema:Book',
      labels: { en: 'Selected Realm publication' },
    });
    await world.command('PUT', `/v1/follows/${realmId}`, undefined, { bearer: world.other.bearer });
    const { publication } = await world.command<{ publication: { publicationId: string } }>(
      'POST',
      `/v1/realms/${realmId}/publications`,
      { subjectId: subject.id },
    );
    const { pool } = world.system.database;
    const {
      rows: [adoption],
    } = await pool.query<{
      partition: number;
      epoch: number;
      position: string;
      eventIndex: number;
      recorded_at: Date;
    }>(
      `SELECT partition_no AS partition,epoch,position::text,event_seq AS "eventIndex",recorded_at FROM core.outbox
        WHERE type='com.rezics.community.publication.adopted.v1' AND subject=$1 AND data->>'publicationId'=$2`,
      [realmId, publication.publicationId],
    );
    if (!adoption) throw new Error('Native publication adoption event missing');
    const { recorded_at: recordedAt, ...source } = adoption;
    const target = { type: 'realm' as const, id: realmId };
    const store = createFeedActivityStore({ clock: () => new Date(), pool, tokens: world.system.tokenKeys });
    await store.applyFollowingActivity(
      {
        accountId: world.other.accountId,
        reasonTarget: target,
        activity: {
          id: `${source.partition}.${source.epoch}.${source.position}.${source.eventIndex}:realm:${realmId}`,
          source,
          occurredAt: recordedAt.toISOString(),
          target,
          object: {
            owner: 'semantic',
            kind: 'subject',
            route: feedRoute(subject.id),
            id: subject.id,
            realmId,
            publicationId: publication.publicationId,
          },
        },
      },
      Date.now() + 30_000,
    );
    const query = new URLSearchParams({ stream: 'following', realmId, kind: 'schema:Book', limit: '1' });
    const read = (params = query) => world.call('GET', `/v1/feedItems?${params}`, { bearer: world.other.bearer });
    expect((await world.call('GET', `/v1/feedItems?${query}`)).response.status).toBe(401);
    const first = await read();
    expect(first.response.status, first.text).toBe(200);
    expect(first.response.headers.get('cache-control')).toBe('private, no-store');
    const initial = first.value as FeedPage;
    expect(initial.feedItems.map(({ source, key }) => [source, key.kind, key.id])).toEqual([
      ['following', 'schema:Book', subject.id],
    ]);
    expect(initial.next).toBeString();
    const rebound = await read(
      new URLSearchParams({ ...Object.fromEntries(query), kind: 'thread', cursor: initial.next! }),
    );
    expect(rebound.response.status).toBe(400);
    expect(rebound.value).toMatchObject({ code: 'invalid_cursor' });

    await world.command('POST', `/v1/realms/${realmId}/publications/${subject.id}:withdraw`, undefined, {
      headers: { 'if-match': JSON.stringify(publication.publicationId) },
      expectedStatus: 200,
    });
    const inbox = await store.pageFollowingActivity(world.other.accountId, { limit: 1 }, Date.now() + 30_000);
    expect(inbox.activities.map(({ object }) => object.id)).toEqual([subject.id]);
    const revoked = await read();
    expect(revoked.response.status, revoked.text).toBe(200);
    expect(revoked.value).toMatchObject({ feedItems: [], sources: { following: 'ready' } });
    const continuation = await read(new URLSearchParams({ ...Object.fromEntries(query), cursor: initial.next! }));
    expect(continuation.response.status, continuation.text).toBe(200);
    expect(continuation.value).toMatchObject({ feedItems: [] });
  } finally {
    await world.system.close();
  }
}, 180_000);

// The two pages separate a busy Realm from a tail that crosses Library's three-target bound.
test('Following checks each shared Realm again after enrichment and retries failed votes at the same cursor', async () => {
  const world = await createReactionRelayBase(undefined, { includeRetainedReactionSets: false });
  const { pool } = world.system.database;
  const { bearer } = world.other;
  const reader = (cursor?: string) => {
    const query = new URLSearchParams({ stream: 'following', kind: 'thread', limit: '20' });
    if (cursor) query.set('cursor', cursor);
    return world.call('GET', `/v1/feedItems?${query}`, { bearer });
  };
  const page = (result: Awaited<ReturnType<typeof reader>>) => {
    expect(result.response.status, result.text).toBe(200);
    expect(result.response.headers.get('cache-control')).toBe('private, no-store');
    return result.value as FeedPage;
  };
  try {
    await world.command('POST', '/v1/platform/exposure/personal_library:open', undefined, {
      bearer: world.governance.bearer,
      expectedStatus: 200,
    });
    const busy = world.mainTarget;
    const tail = [busy];
    for (let i = 1; i < 4; i++) tail.push(await world.createRealmTarget(`Other Realm ${i}`, 'public'));
    for (const { realmId, threadId } of tail) {
      await world.command('PUT', `/v1/follows/${realmId}`, undefined, { bearer });
      await deliverThread(world, realmId, threadId);
    }
    const latest: string[] = [];
    for (let i = 0; i < 20; i++) {
      const { threadId } = await world.createThread(busy.boardId, `Busy Realm thread ${i}`);
      await deliverThread(world, busy.realmId, threadId);
      latest.unshift(threadId);
    }
    const older = tail.map(({ threadId }) => threadId).reverse();
    const verify = (result: FeedPage, ids: string[]) => {
      expect(result.sources.following).toBe('ready');
      expect(result.feedItems.map(({ key }) => key.id)).toEqual(ids);
      for (const item of result.feedItems) {
        expect(item.summary).toMatchObject({
          reactionTarget: { targetId: item.key.id },
          reactions: {},
          viewerReaction: null,
        });
      }
    };
    const profiled = process.env.REZICS_DISCUSSION_TIMING === '1';
    const inspect = async (ids: string[], expectedChecks: number, cursor?: string) => {
      const trace = observeSql(pool);
      try {
        const result = page(await reader(cursor));
        verify(result, ids);
        const checks = trace.records.filter(({ statement }) =>
          statement.includes('SELECT target_id,target_type,state,reason FROM library.follow '),
        );
        // One admission, then three independent observations of one or two native batches.
        expect(checks).toHaveLength(expectedChecks);
        if (profiled)
          console.info(
            'following-sql',
            JSON.stringify({ cards: ids.length, statements: trace.records.length, support: checks.length }),
          );
        return result;
      } finally {
        await trace.close();
      }
    };
    const first = await inspect(latest, 4);
    expect(first.next).toBeString();
    expect((await inspect(older, 7, first.next!)).next).toBeNull();
    if (profiled) {
      const samples = [];
      for (let i = 0; i < 24; i++) {
        let cursor: string | undefined;
        for (const ids of [latest, older]) {
          const startCpu = process.cpuUsage();
          const start = performance.now();
          const result = await reader(cursor);
          const ms = performance.now() - start;
          const cpu = process.cpuUsage(startCpu);
          const current = page(result);
          verify(current, ids);
          samples.push({
            cards: ids.length,
            ms,
            cpuMs: (cpu.user + cpu.system) / 1000,
            bytes: Buffer.byteLength(result.text),
          });
          cursor = current.next ?? undefined;
        }
      }
      console.info('following-samples', JSON.stringify(samples));
      await exerciseDiscussionPressure(world, latest, reader);
    }

    // Failure in either native reaction dependency must permit retry at the original page.
    const failures = [];
    for (const [component, statement] of [
      ['counts', counts.sql],
      ['viewer', slots.sql],
    ] as const) {
      const trace = observeSql(pool);
      try {
        trace.armFault({
          match: { statement },
          boundary: 'before',
          error: new Error('Reaction dependency unavailable'),
        });
        const start = performance.now();
        const result = await reader(first.next!);
        failures.push({ operation: component, ms: performance.now() - start, status: result.response.status });
        const missing = page(result);
        expect(missing.sources.following).toBe('unavailable');
        expect(missing.feedItems).toEqual([]);
        expect(missing).not.toHaveProperty('reactionsAsOf');
      } finally {
        await trace.close();
      }
      const start = performance.now();
      const result = await reader(first.next!);
      failures.push({ operation: component + '-retry', ms: performance.now() - start, status: result.response.status });
      verify(page(result), older);
    }
    if (profiled) console.info('fault-samples', JSON.stringify(failures));

    // A follow is withdrawn after the initial checks. No cached answer can authorize a second disclosure.
    const trace = observeSql(pool);
    const hold = trace.hold({ statement: counts.sql }, 'after');
    const pending = reader();
    try {
      await Promise.race([
        hold.entered,
        pending.then(() => {
          throw new Error('Read did not reach reaction enrichment');
        }),
      ]);
      await world.command('DELETE', `/v1/follows/${busy.realmId}`, undefined, { bearer, expectedStatus: 200 });
    } finally {
      hold.release();
      await trace.close();
    }
    const withdrawn = page(await pending);
    expect(withdrawn.sources.following).toBe('ready');
    expect(withdrawn.feedItems).toEqual([]);
    const stale = observeSql(pool);
    try {
      const empty = page(await reader());
      verify(empty, []);
      expect(empty.next).toBeString();
      expect(stale.records.some(({ statement }) => statement === threads.sql)).toBe(false);
    } finally {
      await stale.close();
    }
    verify(
      page(await reader(first.next!)),
      older.filter((id) => id !== busy.threadId),
    );
  } finally {
    await world.system.close();
  }
}, 240_000);
