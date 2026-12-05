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
    expect(index.boards).toEqual([]);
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

    const { thread } = await world.checked('POST', '/v1/threads', {
      boardId,
      title: 'What did the character mean?',
      visibility: 'published',
      subjectIds: [character],
      body: fromPlainText('A question about the character.'),
      licence: 'MIT',
    });
    expect(thread.subjectIds).toEqual([character]);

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
    const concealed = await world.call(
      'GET',
      `/v1/subjects/${character}/threads?place=${privateRealm.realmId}&kind=discussion`,
      undefined,
      { bearer: outsider.bearer },
    );
    expect(concealed.response.status).toBe(404);
    expect(concealed.value).not.toHaveProperty('entry');
  } finally {
    await world.close();
  }
}, 120_000);
