import { expect, mock, test } from 'bun:test';
mock.module('cloudflare:workers', () => ({ env: { PUBLIC_ORIGIN: 'https://rezics.com' } }));
const { collectionPageHead } = await import('../src/library/collections/reader/collection-page-head');
const { Route } = await import('../src/routes/collections/$id');
const { collectionPageQuery, viewerCollectionPageQuery } = await import('../src/library/collections/collection-queries');

test('public collection head describes its locale, card, members and breadcrumb graph', () => {
  const head = collectionPageHead(
    {
      id: 'collection-1',
      title: 'Night reading',
      description: 'Stories after dark',
      memberCount: 2,
      updatedAt: '',
      visibility: null,
      disclosedVisibility: 'public',
      memberState: 'ready',
      firstPage: true,
      publicExport: true,
      next: null,
      curator: { handle: 'ada', displayName: 'Ada' },
      members: [
        {
          id: 'member-1',
          note: null,
          addedAt: '',
          subject: {
            id: 'subject-1',
            label: 'Alpha',
            type: 'book',
            types: ['book'],
            cover: {
              media: 'media-1',
              width: 600,
              height: 900,
              withheld: false,
              variants: [{ width: 1200, format: 'webp' }],
            },
          },
        },
        {
          id: 'member-2',
          note: null,
          addedAt: '',
          subject: { id: 'subject-2', label: 'Beta', type: 'book', types: ['book'], cover: null },
        },
      ],
    },
    { origin: 'https://rezics.com', locale: 'en', path: '/collections/collection-1' },
  );
  expect(head.meta).toContainEqual({ title: 'Night reading – REZICS' });
  expect(head.meta).toContainEqual({ name: 'description', content: 'Stories after dark' });
  expect(head.meta).toContainEqual(
    expect.objectContaining({ property: 'og:image', content: expect.stringContaining('/media/media-1/webp-1200') }),
  );
  const graph = JSON.parse(head.scripts![0]!.children!);
  expect(graph['@graph'].map((item: { '@type': string }) => item['@type'])).toEqual([
    'CollectionPage',
    'BreadcrumbList',
  ]);
  const collectionPage = graph['@graph'][0];
  expect(collectionPage.mainEntity).toMatchObject({
    '@type': 'ItemList',
    numberOfItems: 2,
    itemListOrder: 'https://schema.org/ItemListOrderAscending',
  });
  expect(collectionPage.mainEntity.itemListElement).toEqual([
    {
      '@type': 'ListItem',
      position: 1,
      item: { '@id': 'https://rezics.com/en/subjects/subject-1/alpha', name: 'Alpha' },
    },
    {
      '@type': 'ListItem',
      position: 2,
      item: { '@id': 'https://rezics.com/en/subjects/subject-2/beta', name: 'Beta' },
    },
  ]);
  expect(graph['@graph'][1].itemListElement).toEqual([
    { '@type': 'ListItem', position: 1, name: 'REZICS', item: 'https://rezics.com' },
    { '@type': 'ListItem', position: 2, name: 'Ada', item: 'https://rezics.com/en/@ada' },
    { '@type': 'ListItem', position: 3, name: 'Night reading', item: 'https://rezics.com/en/collections/collection-1' },
  ]);
});

test('cursor search is validated and passed to an anonymous collection loader', async () => {
  const head = collectionPageHead(
    {
      id: 'c',
      title: 'T',
      description: null,
      memberCount: 0,
      updatedAt: '',
      visibility: null,
      next: null,
      curator: null,
      members: [],
    },
    { origin: 'https://rezics.com', locale: 'en', path: '/collections/c' },
    true,
  );
  expect(head.meta).toContainEqual({ name: 'robots', content: 'noindex, follow' });

  const options = (
    Route as unknown as {
      options: {
        validateSearch: (search: Record<string, unknown>) => {
          cursor?: string;
          filters?: Record<string, string | string[]>;
        };
        loaderDeps: (input: { search: { cursor?: string; filters?: Record<string, string | string[]> } }) => unknown;
        loader: { handler: (input: unknown) => Promise<unknown> };
      };
    }
  ).options;
  const search = options.validateSearch({ cursor: 'page-two', 'f.schema:genre': 'fantasy', ignored: 'drop' });
  expect(search).toEqual({ cursor: 'page-two', filters: { 'f.schema:genre': 'fantasy' } });
  expect(options.validateSearch({ cursor: '' })).toEqual({});
  const deps = options.loaderDeps({ search });
  expect(deps).toEqual({ cursor: 'page-two', filters: { 'f.schema:genre': 'fantasy' } });

  const reads: { queryKey: readonly unknown[] }[] = [];
  const page = { id: 'collection-1' };
  const loaded = await options.loader.handler({
    params: { id: 'collection-1' },
    deps,
    context: {
      credentialMode: 'anonymous',
      queryClient: {
        fetchQuery: async (query: { queryKey: readonly unknown[] }) => {
          reads.push(query);
          return page;
        },
      },
    },
  });
  expect(loaded).toBe(page);
  expect(reads).toHaveLength(1);
  expect(reads[0]!.queryKey).toContain('anonymous');
  expect(reads[0]!.queryKey).toContain('page-two');
});

test('the anonymous head uses the default card and private collections are noindex', () => {
  const page = {
    id: 'private-one',
    title: 'Private',
    description: null,
    memberCount: 0,
    visibility: 'private' as const,
    curator: { handle: 'ada', displayName: 'Ada' },
    members: [],
  };
  const head = collectionPageHead(page, {
    origin: 'https://rezics.com',
    locale: 'zh-Hans',
    path: '/collections/private-one',
  });
  expect(head.meta).toContainEqual(
    expect.objectContaining({ property: 'og:image', content: 'https://rezics.com/cards/default.png' }),
  );
  expect(head.meta).toContainEqual({ name: 'robots', content: 'noindex, follow' });
});

test('private reads stay separate from public data, other viewers and retired visits', () => {
  const collection = 'collection-1';
  const publicPage = collectionPageQuery(collection, undefined, 'anonymous');
  const privatePage = (viewer: string | null, visit: string) =>
    viewerCollectionPageQuery(collection, undefined, viewer, undefined, undefined, visit);
  const curator = privatePage('curator', 'first');
  expect(curator.queryKey).not.toEqual(publicPage.queryKey);
  expect(curator.queryKey).not.toEqual(privatePage('another', 'first').queryKey);
  expect(curator.queryKey).not.toEqual(privatePage('curator', 'second').queryKey);
  expect(privatePage(null, 'first').enabled).toBe(false);
  expect(curator.enabled).toBe(false);
});
