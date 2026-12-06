import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { processBoardWatchNoticePage } from '../../src/content/board-watch-notices.ts';
import { readPublicationPolicy } from '../../src/content/publication-policy.ts';
import { readBatch, type CloudEvent } from '../../src/events/log.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/contract/global-context.ts';
import { realmBoardWorld } from './realm-board-create-support.ts';
import { seedGovernanceAuthority } from './support/disclosure-fixtures.ts';

test('publication controls keep inherited audience permissions and watches within their exact policy', async () => {
  const world = await realmBoardWorld();
  try {
    const placeId = world.realm.realmId as string;
    const inherited = (await world.directBoard(world.conceptId)).value.boardId;
    const reader = await world.person();
    const readerOptions = { bearer: reader.bearer };
    const base = `/v1/publication-places/${placeId}`;
    const selection = '?kind=discussion';
    const audienceSelection = `${selection}&audienceId=${inherited}`;
    const watch = `${base}/watch${selection}`;
    const audienceWatch = `${base}/watch${audienceSelection}`;
    const slow = `${base}/slow-mode${selection}`;
    const policyId = await readPublicationPolicy(world.db.pool, { placeId, kind: 'discussion' }, Date.now() + 10_000);
    expect(policyId).toBeDefined();
    expect(policyId).not.toBe(inherited);

    const setWatching = { watching: true, expectedRevision: 0 };
    expect(await world.checked('PUT', audienceWatch, setWatching, 200, readerOptions)).toEqual({
      watching: true,
      revision: 1,
    });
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
    await world.checked('GET', `${watch}&audienceId=${policyId}`, undefined, 404, readerOptions);
    await world.checked('GET', `${watch}&kind=review`, undefined, 400, readerOptions);
    await world.checked('GET', `${base}/watch?kind=review&audienceId=${inherited}`, undefined, 404, readerOptions);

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
      let publication: CloudEvent | undefined;
      const partition = partitionOf(routeOf(thread.id)!);
      const consumer = `place_watch_${crypto.randomUUID().replaceAll('-', '')}`;
      while (!publication) {
        const batch = await readBatch(world.db.pool, {
          consumer,
          partition,
          async apply(envelopes) {
            publication =
              envelopes
                .flatMap(({ events }) => events)
                .find(
                  (event) =>
                    event?.type === 'com.rezics.content.post.published.v1' && event.subject === thread.firstPost.id,
                ) ?? undefined;
          },
        });
        if (batch.status !== 'read' || batch.envelopes === 0) break;
      }
      if (!publication) throw new Error('The opening publication was not recorded');
      await processBoardWatchNoticePage(world.db.pool, world.kernel.testAccess, publication);
      return thread;
    }

    async function notices(postId: string) {
      const result = await world.db.admin.query(
        "SELECT kind FROM content.notice WHERE recipient_id=$1 AND post_id=$2 AND kind='board_activity'",
        [reader.accountId, postId],
      );
      return result.rows;
    }

    const first = await opening('A new discussion in the Realm');
    expect(await notices(first.firstPost.id)).toEqual([]);
    await world.checked('PUT', watch, setWatching, 200, readerOptions);
    const second = await opening('Another discussion in the Realm');
    expect(await notices(second.firstPost.id)).toEqual([{ kind: 'board_activity' }]);

    const pin = `${base}/pins/${first.id}`;
    await world.checked('PUT', `${pin}${audienceSelection}`, { pinned: true }, 404);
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
    expect(home.boards.defaultDiscussion.recent).toMatchObject({
      pinRevision: advice.pinRevision,
      threads: [
        { thread: { id: first.id }, pinned: true },
        { thread: { id: second.id }, pinned: false },
      ],
    });

    await world.checked('PUT', slow, { intervalSeconds: 45 }, 403, readerOptions);
    await seedGovernanceAuthority(world.db.pool, routeOf(policyId!)!, policyId!, reader.accountId, [
      'moderation:takedown',
    ]);
    const slowOptions = { ...readerOptions, key: crypto.randomUUID() };
    const changed = await world.checked('PUT', slow, { intervalSeconds: 45 }, 200, slowOptions);
    expect(changed).toMatchObject({ intervalSeconds: 45, canChange: true, exempt: true });
    expect(
      await world.checked('GET', `${base}/slow-mode${audienceSelection}`, undefined, 200, readerOptions),
    ).toMatchObject({ intervalSeconds: 0, canChange: false, exempt: false });
    await world.db.admin.query(
      "DELETE FROM access.resource_grant WHERE route=$1 AND resource_id=$2 AND subject_id=$3 AND action='moderation:takedown'",
      [routeOf(policyId!)!, policyId!, reader.accountId],
    );
    await world.checked('PUT', slow, { intervalSeconds: 45 }, 403, slowOptions);
    expect(await world.checked('GET', slow, undefined, 200, readerOptions)).toMatchObject({
      intervalSeconds: 45,
      canChange: false,
      exempt: false,
    });

    await world.db.admin.query(
      "UPDATE content.board SET visibility='protected', security_revision=security_revision+1 WHERE route=$1 AND board_id=$2",
      [routeOf(inherited), inherited],
    );
    await world.checked('GET', audienceWatch, undefined, 404, readerOptions);
    await world.checked('PUT', audienceWatch, { watching: false, expectedRevision: 1 }, 200, readerOptions);
    expect(await world.checked('GET', watch, undefined, 200, readerOptions)).toMatchObject({
      viewer: { watching: true, revision: 1 },
    });
  } finally {
    await world.close();
  }
}, 120_000);
