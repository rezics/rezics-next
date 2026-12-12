import { expect, test } from 'bun:test';
import { documentText, fromPlainText } from '@rezics/document';
import { createBoardEffect } from '../../src/content/board-projection.ts';
import { createReportEffect } from '../../src/content/report-effect.ts';
import { processBoardWatchNoticePage } from '../../src/content/board-watch-notices.ts';
import { readPublicationPolicy } from '../../src/content/publication-policy.ts';
import { readBatch, type CloudEvent } from '../../src/events/log.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/contract/global-context.ts';
import { realmBoardWorld } from './realm-board-create-support.ts';
import { seedGovernanceAuthority } from './support/disclosure-fixtures.ts';

test('a Realm owns its publication pins, slow mode and opening watches', async () => {
  const world = await realmBoardWorld();
  try {
    const placeId = world.realm.realmId as string;
    const reader = await world.person();
    const readerOptions = { bearer: reader.bearer };
    const base = `/v1/publication-places/${placeId}`;
    const selection = '?kind=discussion';
    const watch = `${base}/watch${selection}`;
    const slow = `${base}/slow-mode${selection}`;
    const policyId = await readPublicationPolicy(world.db.pool, { placeId, kind: 'discussion' }, Date.now() + 10_000);
    expect(policyId).toBeDefined();

    const setWatching = { watching: true, expectedRevision: 0 };
    const initial = await world.call('GET', watch, undefined, readerOptions);
    expect(initial.response.headers.get('cache-control')).toBe('private, no-store');
    expect(initial.value).toMatchObject({ placeId, viewer: { watching: false, revision: 0 } });
    expect(initial.value).not.toHaveProperty('boardId');
    expect(
      await world.checked(
        'GET',
        `/v1/publication-places/${GLOBAL_CONTEXT}/slow-mode?kind=review`,
        undefined,
        200,
        readerOptions,
      ),
    ).toMatchObject({ intervalSeconds: 0, canChange: false, exempt: false });
    await world.checked('GET', `${watch}&audienceId=${policyId}`, undefined, 400, readerOptions);
    await world.checked('GET', `${watch}&kind=review`, undefined, 400, readerOptions);

    async function recordedEvents(subject: string, ...types: string[]) {
      const found = new Map<string, CloudEvent>();
      const partition = partitionOf(routeOf(subject)!);
      const consumer = `place_watch_${crypto.randomUUID().replaceAll('-', '')}`;
      while (found.size < types.length) {
        const batch = await readBatch(world.db.pool, {
          consumer,
          partition,
          async apply(envelopes) {
            for (const { events } of envelopes) {
              for (const event of events) {
                if (event?.subject === subject && types.includes(event.type)) found.set(event.type, event);
              }
            }
          },
        });
        if (batch.status !== 'read' || batch.envelopes === 0) break;
      }
      return types.map((type) => {
        const event = found.get(type);
        if (!event) throw new Error(`Missing event: ${type}`);
        return event;
      });
    }

    const discussionIndex = createBoardEffect(world.db.pool);
    async function opening(text: string) {
      const { thread } = await world.checked('POST', '/v1/threads', {
        placeId,
        kind: 'discussion',
        subjectId: world.conceptId,
        title: text,
        body: fromPlainText(text),
        licence: 'MIT',
        visibility: 'published',
      });
      // The creation and first publication both name the opening Post as their subject.
      const [created, publication] = await recordedEvents(
        thread.firstPost.id,
        'com.rezics.content.thread.created.v1',
        'com.rezics.content.post.published.v1',
      );
      await discussionIndex.run(created!);
      await processBoardWatchNoticePage(world.db.pool, world.kernel.testAccess, publication!);
      return thread;
    }

    async function notices(postId: string) {
      const result = await world.db.admin.query(
        "SELECT kind FROM content.notice WHERE recipient_id=$1 AND post_id=$2 AND kind='publication_activity'",
        [reader.accountId, postId],
      );
      return result.rows;
    }

    const firstText = 'A new discussion in the Realm';
    const first = await opening(firstText);
    expect(await notices(first.firstPost.id)).toEqual([]);
    await world.checked('PUT', watch, setWatching, 200, readerOptions);
    const second = await opening('Another discussion in the Realm');
    expect(await notices(second.firstPost.id)).toEqual([{ kind: 'publication_activity' }]);

    const inventory = await world.checked(
      'GET',
      `/v1/accounts/${reader.accountId}/watches?kind=publication`,
      undefined,
      200,
      readerOptions,
    );
    expect(inventory.items).toMatchObject([{ kind: 'publication', place: { placeId } }]);

    const report = await world.checked(
      'POST',
      '/v1/reports',
      {
        target: { kind: 'thread', id: second.id },
        reason: 'spam',
      },
      201,
      readerOptions,
    );
    await seedGovernanceAuthority(world.db.pool, routeOf(placeId)!, placeId, world.owner.accountId, [
      'moderation:read_reports',
    ]);
    await seedGovernanceAuthority(world.db.pool, routeOf(second.id)!, second.id, world.owner.accountId, [
      'moderation:read_reports',
    ]);
    const [reported] = await recordedEvents(report.reportId, 'com.rezics.content.report.created.v1');
    await createReportEffect(world.db.pool).run(reported!);
    await world.checked('GET', `${base}/reports${selection}`, undefined, 404, readerOptions);
    const queue = await world.checked('GET', `${base}/reports${selection}`, undefined, 200);
    expect(queue.reports).toMatchObject([{ id: report.reportId, target: { kind: 'thread', id: second.id } }]);

    const pin = `${base}/pins/${first.id}`;
    await world.checked('PUT', `${pin}${selection}`, { pinned: true }, 403, readerOptions);
    expect(await world.checked('PUT', `${pin}${selection}`, { pinned: true }, 200)).toEqual({
      placeId,
      threadId: first.id,
      pinned: true,
      pinPosition: 1,
    });
    const homePath = `/v1/realms/${placeId}/home`;
    const { discussions } = await world.checked('GET', homePath, undefined, 200);
    expect(discussions).toMatchObject({
      state: 'current',
      pinRevision: '1',
      threads: [
        { thread: { id: first.id }, pinned: true },
        { thread: { id: second.id }, pinned: false },
      ],
    });
    const advicePath = `${base}/pin-advice${selection}`;
    const selected = discussions.threads.map(
      ({ thread }: { thread: { id: string; firstPost: { revisionId: string } } }) => ({
        placeId,
        threadId: thread.id,
        sourceRevisionId: thread.firstPost.revisionId,
      }),
    );
    const input = { selected, pinRevision: discussions.pinRevision };
    const advice = await world.checked('POST', advicePath, input, 200);
    expect(advice).toMatchObject({
      state: 'ready',
      placeId,
      viewer: { kind: 'account', id: world.owner.accountId },
      pinRevision: '1',
      management: 'allowed',
      threads: [
        { threadId: first.id, pinned: true, actions: ['unpin'] },
        { threadId: second.id, pinned: false, actions: ['pin'] },
      ],
    });
    expect(advice).not.toHaveProperty('boardId');

    // A grant on one Thread exposes its reports without giving the reader any curation authority.
    await seedGovernanceAuthority(world.db.pool, routeOf(first.id)!, first.id, reader.accountId, [
      'moderation:read_reports',
    ]);
    const inspected = await world.checked('POST', advicePath, input, 200, readerOptions);
    expect(inspected).toMatchObject({
      state: 'ready',
      management: 'denied',
      viewer: { kind: 'account', id: reader.accountId },
    });
    expect(inspected.threads).toEqual([
      { threadId: first.id, pinned: true, actions: [], reportsReadable: true },
      { threadId: second.id, pinned: false, actions: [] },
    ]);
    const readingPath = `/v1/threads/${first.id}/reading-page`;
    const reading = await world.checked('GET', readingPath, undefined, 200);
    expect(reading.thread.id).toBe(first.id);
    expect(reading.thread.firstPost.id).toBe(first.firstPost.id);
    expect(documentText(reading.thread.firstPost.body)).toBe(firstText);
    expect(reading.documentMedia).toMatchObject({ state: 'available' });
    expect(reading).toHaveProperty('mentions');
    expect(reading).toHaveProperty('conversationActivity');
    expect(reading).not.toHaveProperty('reviewContext');

    await world.checked('PUT', `${pin}${selection}`, { pinned: false }, 200);
    const after = await world.checked('GET', homePath, undefined, 200);
    expect(after.discussions).toMatchObject({ pinRevision: '2', threads: [{ pinned: false }, { pinned: false }] });
    expect(await world.checked('POST', advicePath, input, 200)).toEqual({ state: 'stale' });
    const reopened = await world.checked('GET', readingPath, undefined, 200);
    expect(reopened.thread.firstPost.id).toBe(first.firstPost.id);
    expect(documentText(reopened.thread.firstPost.body)).toBe(firstText);

    await world.checked('PUT', slow, { intervalSeconds: 45 }, 403, readerOptions);
    await seedGovernanceAuthority(world.db.pool, routeOf(placeId)!, placeId, reader.accountId, ['moderation:takedown']);
    const slowOptions = { ...readerOptions, key: crypto.randomUUID() };
    const changed = await world.checked('PUT', slow, { intervalSeconds: 45 }, 200, slowOptions);
    expect(changed).toMatchObject({ intervalSeconds: 45, canChange: true, exempt: true });
    await world.db.admin.query(
      "DELETE FROM access.resource_grant WHERE route=$1 AND resource_id=$2 AND subject_id=$3 AND action='moderation:takedown'",
      [routeOf(placeId)!, placeId, reader.accountId],
    );
    await world.checked('PUT', slow, { intervalSeconds: 45 }, 403, slowOptions);
    expect(await world.checked('GET', slow, undefined, 200, readerOptions)).toMatchObject({
      intervalSeconds: 45,
      canChange: false,
      exempt: false,
    });

    expect(await world.checked('GET', watch, undefined, 200, readerOptions)).toMatchObject({
      viewer: { watching: true, revision: 1 },
    });
  } finally {
    await world.close();
  }
}, 120_000);
