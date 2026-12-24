import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { realmBoardWorld } from './realm-board-create-support.ts';

test('review themes follow the exact opening head without expanding the review target', async () => {
  const world = await realmBoardWorld();
  try {
    const subjectId = await world.subject('wd:Q95074');
    const tag = world.conceptId;
    await world.checked('POST', '/v1/grants', {
      resource: { id: GLOBAL_CONTEXT, route: 0 },
      subject: { kind: 'account', id: world.owner.accountId },
      actions: ['thread:create'],
      valid: '(,)',
    });
    const body = fromPlainText('A careful reading');
    const { thread } = await world.checked('POST', '/v1/threads', {
      title: 'Harbour',
      subjectId,
      placeId: GLOBAL_CONTEXT,
      kind: 'review',
      body,
      licence: 'MIT',
      visibility: 'published',
      reviewTagIds: [tag],
    });
    expect(thread.subjectIds).toEqual([subjectId]);
    // Supply only the asynchronous locator. Disclosure must follow the current revision after replacement.
    await world.db.admin.query(
      `INSERT INTO content.subject_thread
       (route,subject_id,thread_route,thread_id,place_id,kind,last_activity_at,source_epoch,source_position,published_at)
       VALUES ($1,$2,$3,$4,$5,'review',now(),1,1,now())`,
      [routeOf(subjectId), subjectId, routeOf(thread.id), thread.id, GLOBAL_CONTEXT],
    );
    const path = '/v1/subjects/' + subjectId + '/threads?kind=review&place=' + GLOBAL_CONTEXT + '&reviewTotal=1';
    const filtered = path + '&reviewTagId=' + tag;
    expect((await world.checked('GET', path, undefined, 200)).reviewTags).toEqual([
      { id: tag, name: 'Fixed native board reference', count: 1 },
    ]);
    expect((await world.checked('GET', filtered, undefined, 200)).threads).toMatchObject([{ id: thread.id }]);
    await world.checked('POST', '/v1/posts/' + thread.firstPost.id + '/revisions', { body, reviewTagIds: [] }, 200, {
      headers: { 'if-match': JSON.stringify(thread.firstPost.revisionId) },
    });
    expect((await world.checked('GET', filtered, undefined, 200)).threads).toEqual([]);
    expect(await world.checked('GET', path, undefined, 200)).not.toHaveProperty('reviewTags');
  } finally {
    await world.close();
  }
});
