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

    const index = await world.checked('GET', `/v1/realms/${realm.realmId}/boards`, undefined, 200);
    expect(index.items).toEqual([]);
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
    const boardId = initial.entry.board.id;
    expect(initial.entry.request.selectedBoardId).toBe(boardId);

    const opening = {
      title: 'What did the character mean?',
      visibility: 'published',
      body: fromPlainText('A question about the character.'),
      licence: 'MIT',
    };
    const command = { ...opening, realmId: realm.realmId, subjectId: character };
    const threadKey = crypto.randomUUID();
    const { thread } = await world.checked('POST', '/v1/threads', command, 201, { key: threadKey });
    expect(thread.boardId).toBe(boardId);
    expect(thread.subjectIds).toEqual([character]);
    expect(thread.firstPost.subjectIds).toEqual([character]);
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
    await world.checked('POST', '/v1/threads', { ...command, boardId }, 400);
    await world.checked('POST', '/v1/threads', { ...command, kind: 'review' }, 400);
    await world.checked('POST', '/v1/threads', { ...command, realmId: GLOBAL_CONTEXT }, 404);
    await world.checked('POST', '/v1/threads', { ...command, subjectId: realm.realmId }, 404);

    const namesake = await world.subject('wd:Q95074');
    await world.checked('POST', '/v1/subjects:merge', { subjects: [character, namesake] }, 200);
    const redirected = [character, namesake].sort()[1]!;
    await world.checked('POST', '/v1/threads', { ...command, subjectId: redirected }, 404);

    const survivor = [character, namesake].sort()[0]!;
    const survivorPath = `/v1/subjects/${survivor}/threads?place=${realm.realmId}&kind=discussion`;
    const anonymous = await world.kernel.handle(new Request('http://kernel.test' + survivorPath));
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
    await world.checked(
      'POST',
      '/v1/threads',
      { ...command, realmId: privateRealm.realmId, subjectId: survivor },
      404,
      { bearer: outsider.bearer },
    );
    await world.checked(
      'POST',
      '/v1/threads',
      { ...command, realmId: privateRealm.realmId, subjectId: survivor },
      422,
      { key: threadKey },
    );
    const concealed = await world.call(
      'GET',
      `/v1/subjects/${survivor}/threads?place=${privateRealm.realmId}&kind=discussion`,
      undefined,
      { bearer: outsider.bearer },
    );
    expect(concealed.response.status).toBe(404);
    expect(concealed.value).not.toHaveProperty('entry');
  } finally {
    await world.close();
  }
}, 120_000);
