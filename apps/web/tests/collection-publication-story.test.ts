import { expect, test } from 'bun:test';
import { answerFakeRoute } from '../src/kernel/fake-modules';
import { publicationStoryIds } from '../src/kernel/fake/collection-publication';

test('publication story kernel answers recorded dynamic membership and only refused publishSelected outcomes', async () => {
  const origin = 'http://kernel.local';
  const read = async (id: string, members = false) =>
    answerFakeRoute('story', new Request(`${origin}/v1/collections/${id}${members ? '/members' : ''}`));
  const write = async (id: string) =>
    answerFakeRoute(
      'story',
      new Request(`${origin}/v1/collections/${encodeURIComponent(id)}:publishSelected`, { method: 'POST' }),
    );

  for (const id of Object.values(publicationStoryIds)) {
    const collection = await read(id);
    expect(collection).toMatchObject({
      status: 200,
      collection: {
        id,
        curatorAccountId: 'story-viewer',
        membershipKind: 'dynamic',
        revision: 7,
      },
    });
    expect(collection).not.toHaveProperty('collection.builtinKind');
    expect(JSON.stringify(collection)).not.toMatch(/note|generation|"ok":true/);
  }

  const members = await read(publicationStoryIds.ready, true);
  expect(members).toMatchObject({ status: 200, next: 'another-native-page' });
  expect(members?.members).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        kind: 'dynamic',
        subjectId: expect.any(String),
        subject: expect.objectContaining({ id: expect.any(String) }),
      }),
    ]),
  );
  expect(JSON.stringify(members)).not.toMatch(/"note"|generation|"ok":true/);
  expect(await read(publicationStoryIds.unavailable, true)).toEqual({
    status: 503,
    code: 'dependency_unavailable',
  });

  expect(await write(publicationStoryIds.ready)).toEqual({ status: 503 });
  expect(await write(publicationStoryIds.denied)).toEqual({ status: 403 });
  expect(await write(publicationStoryIds.stale)).toEqual({ status: 409 });
  expect(await write(publicationStoryIds.retry)).toEqual({ status: 500 });
  expect(await write(publicationStoryIds.unavailable)).toBeUndefined();
});
