import { afterEach, expect, test } from 'bun:test';
import type { FakeRoute } from '../src/kernel/fake-modules';
import { routes as settings } from '../src/kernel/fake/account-settings-collections';
import { routes as library, setLibraryNavigationStoryState } from '../src/kernel/fake/library-pins';
import recording from '../src/kernel/recorded/library-collections.json';

afterEach(() => setLibraryNavigationStoryState({}));

function directory(routes: FakeRoute[], query: string) {
  const request = new Request(
    `https://kernel.test/v1/collections?curatorAccountId=story-viewer&ownerManagement=true&${query}`,
    {
      headers: { authorization: 'Bearer viewer' },
    },
  );
  const route = routes.find(({ method, path }) => method === 'GET' && path === '/v1/collections');
  if (!route?.story) throw new Error('Missing directory fixture');
  return route.story({ request, match: null, recordings: {} });
}

test('Library owner reads reach their own empty, preview and later windows alongside Settings privacy', async () => {
  setLibraryNavigationStoryState({ collectionCount: 0 });
  const first = 'view=FULL&limit=100';
  expect(await directory(settings, first)).toBeUndefined();
  expect(await directory(library, first)).toEqual({ status: 200, collections: [], next: null });

  setLibraryNavigationStoryState({ collectionCount: 1, previews: 'pending' });
  const preview = 'view=FULL&limit=20&preview=3';
  expect(await directory(settings, preview)).toBeUndefined();
  expect(await directory(library, preview)).toMatchObject({
    status: 200,
    collections: [{ id: recording.collections[0]!.id, previewStatus: 'pending' }],
  });
  expect(await directory(settings, `${first}&cursor=opaque`)).toBeUndefined();
  expect(await directory(settings, 'limit=20')).toMatchObject({ status: 200, ownerManagement: 'owner' });
  expect(await directory(settings, 'limit=100')).toMatchObject({ status: 400, code: 'invalid_request' });
});
