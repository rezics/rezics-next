import { expect, test } from 'bun:test';
import {
  collectionFilterRoutePath,
  collectionFilterSearch,
  collectionFilterStoryId,
  haremConceptId,
  preparingConceptId,
  routes,
  unmatchedConceptId,
} from '../src/kernel/fake/collection-filters';
import type { FakeRoute } from '../src/kernel/fake-modules';
import type { KernelRecording } from '../src/kernel/fake';

async function dispatch(request: Request, candidates: FakeRoute[] = routes): Promise<KernelRecording | undefined> {
  const path = new URL(request.url).pathname;
  for (const route of candidates) {
    if (route.method !== request.method) continue;
    const match = typeof route.path === 'string' ? null : route.path.exec(path);
    if (typeof route.path === 'string' ? route.path !== path : !match) continue;
    const response = await route.story?.({ request, match, recordings: {} });
    if (response) return response;
  }
}

function membersRequest(document: unknown) {
  const query = new URLSearchParams({ filter: JSON.stringify(document) });
  return new Request(`https://kernel.test/v1/collections/${collectionFilterStoryId}/members?${query}`);
}

test('the combined Collection link carries both the selected concept and the word range', () => {
  const url = new URL(collectionFilterRoutePath(collectionFilterSearch.combined), 'https://site.test');
  expect(url.pathname).toBe(`/collections/${collectionFilterStoryId}`);
  expect(url.searchParams.get('f.schema:keywords')).toBe(haremConceptId);
  expect(url.searchParams.get('l.schema:keywords')).toBe('Harem');
  expect(url.searchParams.get('r.schema:wordCount')).toBe('1000001,999999999999999');
});

test('the filter scenario seam keeps combined, empty, preparing and unsupported members distinct', async () => {
  const header = await dispatch(new Request(`https://kernel.test/v1/collections/${collectionFilterStoryId}`));
  expect(header?.collection.id).toBe(collectionFilterStoryId);
  expect(header?.collection.memberCount).toBe(5);

  const combined = await dispatch(
    membersRequest({
      and: [
        { statement: { property: 'schema:keywords', in: [haremConceptId] } },
        { statement: { property: 'schema:wordCount', range: { gte: 1_000_001, lte: 999_999_999_999_999 } } },
      ],
    }),
  );
  expect(combined?.status).toBe(200);
  expect(combined?.next).toBeNull();
  expect(combined?.members.map((member: { subject: { label: string } }) => member.subject.label)).toEqual([
    'Snow Country',
  ]);

  const empty = await dispatch(
    membersRequest({ statement: { property: 'schema:keywords', in: [unmatchedConceptId] } }),
  );
  expect(empty?.status).toBe(200);
  expect(empty?.members).toEqual([]);
  expect(empty?.next).toBeNull();

  const preparing = await dispatch(
    membersRequest({ statement: { property: 'schema:keywords', in: [preparingConceptId] } }),
  );
  expect(preparing?.status).toBe(202);
  expect(preparing?.preparing).toBe(true);

  const unsupported = await dispatch(
    membersRequest({ statement: { property: 'schema:author', in: [haremConceptId] } }),
  );
  expect(unsupported?.status).toBe(422);
  expect(unsupported?.code).toBe('unsupported_query');

  expect(
    await dispatch(new Request('https://kernel.test/v1/collections/01a17a3b-6d8f-71f2-a0f8-f4ccbb7c7ba2')),
  ).toBeUndefined();
});
