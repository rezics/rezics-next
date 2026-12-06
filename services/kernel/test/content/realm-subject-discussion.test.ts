import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { realmBoardWorld } from './realm-board-create-support.ts';

test('a new Realm accepts a discussion about a Character without setting up a Board', async () => {
  const world = await realmBoardWorld();
  try {
    const character = await world.subject('wd:Q95074');
    const { space } = await world.checked('POST', '/v1/spaces', {
      title: 'Character discussions',
      summary: 'Talk about the cast',
    });
    const create = {
      spaceId: space.spaceId,
      title: 'Character discussions',
      visibility: 'public',
      contextId: GLOBAL_CONTEXT,
    };
    const key = crypto.randomUUID();
    const { realm } = await world.checked('POST', '/v1/realms', create, 201, { key });
    const replay = await world.checked('POST', '/v1/realms', create, 201, { key });
    expect(replay.realm.realmId).toBe(realm.realmId);

    await world.checked('GET', `/v1/realms/${realm.realmId}/audiences`, undefined, 404);
    await world.checked('PUT', `/v1/realms/${realm.realmId}/boardScheme`, { schemeId: world.conceptId }, 404);
    const path = `/v1/subjects/${character}/threads?place=${realm.realmId}&kind=discussion`;
    const initial = await world.checked('GET', path, undefined, 200);
    expect(initial).toMatchObject({
      entry: {
        state: 'current',
        request: { subjectId: character, placeId: realm.realmId, kind: 'discussion' },
        actions: { createThread: 'allowed' },
      },
      threads: [],
    });
    expect(initial.entry).toHaveProperty('policy');
    expect(initial.entry).not.toHaveProperty('board');
    expect(initial.entry.request).not.toHaveProperty('selectedBoardId');

    const opening = {
      title: 'What did the character mean?',
      visibility: 'published',
      body: fromPlainText('A question about the character.'),
      licence: 'MIT',
    };
    const command = { ...opening, placeId: realm.realmId, subjectId: character };
    const threadKey = crypto.randomUUID();
    const { thread } = await world.checked('POST', '/v1/threads', command, 201, { key: threadKey });
    expect(thread.placeId).toBe(realm.realmId);
    expect(thread).not.toHaveProperty('audienceId');
    expect(thread.subjectIds).toEqual([character]);
    expect(thread.firstPost.subjectIds).toEqual([character]);
    const home = await world.checked('GET', `/v1/realms/${realm.realmId}/home`, undefined, 200);
    expect(home).not.toHaveProperty('boards');
    expect(home.discussions).toMatchObject({ state: 'current', threads: [{ thread: { id: thread.id } }] });
    const repeated = await world.checked('POST', '/v1/threads', command, 201, { key: threadKey });
    expect(repeated.thread.id).toBe(thread.id);
    await world.checked('POST', '/v1/threads', { ...command, visibility: 'protected' }, 422, { key: threadKey });

    const protectedKey = crypto.randomUUID();
    const protectedCommand = { ...command, visibility: 'protected' };
    const protectedThread = await world.checked('POST', '/v1/threads', protectedCommand, 201, { key: protectedKey });
    const protectedReplay = await world.checked('POST', '/v1/threads', protectedCommand, 201, { key: protectedKey });
    expect(protectedReplay.thread).toMatchObject({
      id: protectedThread.thread.id,
      visibility: 'protected',
      subjectIds: [character],
    });

    const secondary = await world.checked('POST', '/v1/threads', {
      ...command,
      subjectIds: [world.conceptId, character],
    });
    expect(secondary.thread.subjectIds).toEqual([character, world.conceptId]);
    const { post: revised } = await world.checked(
      'POST',
      `/v1/posts/${secondary.thread.firstPost.id}/revisions`,
      { body: fromPlainText('Clarify the original question.'), subjectIds: [] },
      200,
    );
    expect(revised.subjectIds).toEqual([character]);
    await world.checked('POST', '/v1/threads', { ...opening, boardId: thread.boardId }, 400);
    await world.checked('POST', '/v1/threads', { ...command, audienceId: thread.boardId }, 400);
    await world.checked('GET', `${path}&board=${thread.boardId}`, undefined, 400);
    const reviewInput = { ...command, kind: 'review' };
    const review = await world.checked('POST', '/v1/threads', reviewInput);
    expect(review.thread).toMatchObject({ placeId: realm.realmId, kind: 'review', subjectIds: [character] });
    expect(await world.checked('POST', '/v1/threads', reviewInput, 409)).toMatchObject({
      existingThreadId: review.thread.id,
    });
    const global = await world.checked('POST', '/v1/threads', { ...command, placeId: GLOBAL_CONTEXT });
    expect(global.thread).toMatchObject({ placeId: GLOBAL_CONTEXT, subjectIds: [character] });
    const globalReview = await world.checked('POST', '/v1/threads', { ...reviewInput, placeId: GLOBAL_CONTEXT });
    expect(globalReview.thread).toMatchObject({ placeId: GLOBAL_CONTEXT, kind: 'review', subjectIds: [character] });
    await world.checked('POST', '/v1/threads', { ...command, subjectId: realm.realmId }, 404);
    const studioDraft = await world.checked('POST', '/v1/threads', {
      ...opening,
      title: 'Private Studio draft',
      placeId: GLOBAL_CONTEXT,
      visibility: 'draft',
    });
    expect(studioDraft.thread).toMatchObject({
      placeId: GLOBAL_CONTEXT,
      subjectIds: [],
      visibility: 'draft',
    });
    await world.checked('POST', '/v1/threads', { ...opening, placeId: GLOBAL_CONTEXT, kind: 'review' }, 400);


    const anonymous = await world.kernel.handle(new Request('http://kernel.test' + path));
    expect(anonymous.status).toBe(200);
    expect(await anonymous.json()).toMatchObject({
      entry: { state: 'current', actions: { createThread: 'sign-in' } },
    });

    const { space: privateSpace } = await world.checked('POST', '/v1/spaces', { title: 'Private cast' });
    const { realm: privateRealm } = await world.checked('POST', '/v1/realms', {
      ...create,
      spaceId: privateSpace.spaceId,
      visibility: 'protected',
    });
    const outsider = await world.person();
    await world.checked('POST', '/v1/threads', { ...command, placeId: privateRealm.realmId }, 404, {
      bearer: outsider.bearer,
    });
    await world.checked('POST', '/v1/threads', { ...command, placeId: privateRealm.realmId }, 422, { key: threadKey });
    const concealed = await world.call(
      'GET',
      `/v1/subjects/${character}/threads?place=${privateRealm.realmId}&kind=discussion`,
      undefined,
      { bearer: outsider.bearer },
    );
    expect(concealed.response.status).toBe(404);
    expect(concealed.value).not.toHaveProperty('entry');

    const rulesAuthoring = await world.checked('GET', `/v1/realms/${realm.realmId}/rulesAuthoring`, undefined, 200);
    expect(rulesAuthoring).toMatchObject({
      realm: { realmId: realm.realmId, head: realm.headRevisionId },
      actions: { create: { state: 'allowed' } },
    });
    expect(rulesAuthoring).not.toHaveProperty('destinations');
    const rulesPath = `/v1/realms/${realm.realmId}/rules-openings`;
    const rules = { title: 'Community rules', body: fromPlainText('Cite your sources.', 'text'),
      expectedHead: rulesAuthoring.realm.head };
    await world.checked('POST', rulesPath, rules, 403, { bearer: outsider.bearer });
    await world.checked('POST', rulesPath, { ...rules, expectedHead: privateRealm.headRevisionId }, 412);
    await world.checked(
      'POST',
      rulesPath,
      { ...rules, body: fromPlainText('Blocks are outside the rules profile.', 'blocks') },
      400,
    );
    const rulesKey = crypto.randomUUID();
    const publishedRules = await world.checked('POST', rulesPath, rules, 201, { key: rulesKey });
    expect(publishedRules.thread).toMatchObject({
      placeId: realm.realmId, subjectIds: [],
      firstPost: { id: publishedRules.post.id, revisionId: publishedRules.post.revisionId },
    });
    const rulesReplay = await world.checked('POST', rulesPath, rules, 201, { key: rulesKey });
    expect(rulesReplay.post.revisionId).toBe(publishedRules.post.revisionId);
  } finally {
    await world.close();
  }
}, 120_000);
