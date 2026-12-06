import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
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

    async function recordedEvent(type: string, subject: string) {
      let publication: CloudEvent | undefined;
      const partition = partitionOf(routeOf(subject)!);
      const consumer = `place_watch_${crypto.randomUUID().replaceAll('-', '')}`;
      while (!publication) {
        const batch = await readBatch(world.db.pool, {
          consumer,
          partition,
          async apply(envelopes) {
            publication =
              envelopes
                .flatMap(({ events }) => events)
                .find((event) => event?.type === type && event.subject === subject) ?? undefined;
          },
        });
        if (batch.status !== 'read' || batch.envelopes === 0) break;
      }
      if (!publication) throw new Error(`Missing event: ${type}`);
      return publication;
    }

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
      const publication = await recordedEvent('com.rezics.content.post.published.v1', thread.firstPost.id);
      await processBoardWatchNoticePage(world.db.pool, world.kernel.testAccess, publication);
      return thread;
    }

    async function notices(postId: string) {
      const result = await world.db.admin.query(
        "SELECT kind FROM content.notice WHERE recipient_id=$1 AND post_id=$2 AND kind='publication_activity'",
        [reader.accountId, postId],
      );
      return result.rows;
    }

    const first = await opening('A new discussion in the Realm');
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
    const reported = await recordedEvent('com.rezics.content.report.created.v1', report.reportId);
    await createReportEffect(world.db.pool).run(reported);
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
    const advice = await world.checked(
      'POST',
      `${base}/pin-advice${selection}`,
      { selected: [{ placeId, threadId: first.id, sourceRevisionId: first.firstPost.revisionId }] },
      200,
    );
    expect(advice).toMatchObject({ placeId, threads: [{ threadId: first.id, pinned: true, actions: ['unpin'] }] });
    expect(advice).not.toHaveProperty('boardId');
    const home = await world.checked('GET', `/v1/realms/${placeId}/home`, undefined, 200);
    expect(home.discussions).toMatchObject({
      pinRevision: advice.pinRevision,
      threads: [
        { thread: { id: first.id }, pinned: true },
        { thread: { id: second.id }, pinned: false },
      ],
    });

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
