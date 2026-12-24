import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { GLOBAL_CONTEXT } from '../../src/semantic/contract/global-context.ts';
import { realmBoardWorld } from './realm-board-create-support.ts';

test('a moderator follows one Post in one review place, even when Realms share a catalogue Context', async () => {
  const world = await realmBoardWorld();
  try {
    const { checked } = world;
    const placeId = world.realm.realmId;
    const subjectId = world.conceptId;
    const second = await checked('POST', '/v1/realms', {
      title: 'Second club',
      summary: 'Another reading',
      contextId: GLOBAL_CONTEXT,
      visibility: 'public',
    });
    const path = (place: string) => `/v1/publication-places/${place}/review-summaries/${subjectId}`;
    const here = path(placeId);
    const there = path(second.realm.realmId);
    const reader = { bearer: (await world.person()).bearer };
    const { thread } = await checked('POST', '/v1/threads', {
      placeId,
      subjectId: await world.subject('wd:Q95074'),
      subjectIds: [subjectId],
      title: 'Monthly summary',
      visibility: 'published',
      licence: 'MIT',
      body: fromPlainText('October'),
    });
    const postId = thread.firstPost.id;
    const article = { postId, revisionId: thread.firstPost.revisionId };
    const first = { expectedSelectionId: null, article };
    const preview = here + '?previewPostId=' + postId;
    await checked('GET', preview, undefined, 403, reader);
    await checked('PUT', here, first, 403, reader);
    expect((await checked('GET', preview, undefined, 200)).article).toEqual(article);
    expect((await checked('GET', here, undefined, 200)).article).toBeNull();
    await checked('PUT', there, first, 412);
    await checked('PUT', here, first, 204);
    const { management } = await checked('GET', here, undefined, 200);
    expect(management.canClear).toBe(true);
    const update = async (text: string, subjectIds: string[]) =>
      (await checked('POST', `/v1/posts/${postId}/revisions`, { subjectIds, body: fromPlainText(text) }, 200)).post;
    const november = await update('November', [subjectId]);
    expect(await checked('GET', here, undefined, 200, reader)).toEqual({
      subjectId,
      placeId,
      article: { postId, revisionId: november.revisionId },
    });
    expect((await checked('GET', there, undefined, 200)).article).toBeNull();
    await checked('PUT', here, { ...first, expectedSelectionId: management.selectionId }, 412);
    await update('Off topic', []);
    expect(await checked('GET', here, undefined, 200, reader)).toEqual({ subjectId, placeId, article: null });
    expect((await checked('GET', here, undefined, 200)).management).toEqual(management);
    await checked('PUT', here, { expectedSelectionId: management.selectionId, article: null }, 204);
    const restored = await update('December', [subjectId]);
    await checked('PUT', here, { ...first, article: { postId, revisionId: restored.revisionId } }, 412);
    expect((await checked('GET', here, undefined, 200)).article).toBeNull();
    await checked('GET', `/v1/posts/${postId}/revisions/${article.revisionId}`, undefined, 200);
  } finally {
    await world.close();
  }
});
