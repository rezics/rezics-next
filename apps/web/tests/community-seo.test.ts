import { expect, test } from 'bun:test';
import { communityPageHead } from '../src/community/realm-head-data';

test('Public Realm metadata includes one localized WebPage and breadcrumb graph', () => {
  const page = {
    realm: {
      id: 'realm-1',
      title: 'Atlas Readers Realm',
      summary: 'A reading room in English',
      visibility: 'public' as const,
      boards: [],
      published: [],
      viewer: null,
    },
  };
  const head = communityPageHead(page, 'https://rezics.test', 'en', '/realms/by-address/atlas');
  expect(head.meta).toContainEqual({ title: 'Atlas Readers Realm – REZICS' });
  expect(head.meta).toContainEqual({ name: 'description', content: 'A reading room in English' });
  expect(head.meta).toContainEqual({ property: 'og:image', content: 'https://rezics.test/cards/default.png' });
  expect(head.meta).toContainEqual({ property: 'og:type', content: 'website' });
  expect(head.scripts).toHaveLength(1);
  const graph = JSON.parse(head.scripts[0]!.children);
  expect(graph['@graph'].map((node: { '@type': string }) => node['@type'])).toEqual(['WebPage', 'BreadcrumbList']);
  expect(graph['@graph'][0]).toEqual({
    '@type': 'WebPage',
    name: 'Atlas Readers Realm',
    description: 'A reading room in English',
    url: 'https://rezics.test/en/realms/by-address/atlas',
    inLanguage: 'en',
  });
  expect(graph['@graph'][1].itemListElement).toHaveLength(2);
});

test('Protected Realms are noindex and do not expose protected metadata', () => {
  const page = {
    realm: {
      id: 'realm-1',
      title: 'Private realm title',
      visibility: 'protected' as const,
      boards: [],
      published: [],
      viewer: null,
    },
  };
  const head = communityPageHead(page, 'https://rezics.test', 'en', '/realms/by-address/visible');
  expect(head.meta).toContainEqual({ name: 'robots', content: 'noindex, follow' });
  const serialized = JSON.stringify(head);
  expect(serialized).not.toContain('Private realm title');
});
