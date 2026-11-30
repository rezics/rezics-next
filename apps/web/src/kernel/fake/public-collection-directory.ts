import type { DiscoveryHit, DiscoveryPage } from '../../search/discovery';
import type { FakeRoute } from '../fake-modules';
import shelf from '../recorded/library-collection.json';
import { collectionStoryPaths } from './collection-stories';
import { isRecord } from './languages';

const next = 'story-public-collections-next';
const asOf = '2026-11-21T08:00:00.000Z';

function hit(id: string, title: string, description: string): DiscoveryHit {
  return {
    key: { owner: 'semantic', kind: 'collection', route: 0, id },
    summary: {
      kind: 'subject',
      value: {
        id,
        type: 'collection',
        types: ['collection'],
        label: { language: 'en', value: title },
        creativeWork: false,
        cover: null,
      },
    },
    descriptions: { en: description },
  };
}

const first = [
  hit(shelf.collection.id, shelf.collection.title, 'Books worth returning to and recommending.'),
  hit(collectionStoryPaths.readerPublicMany, 'A reader’s reading shelf', 'A collection of recent reading.'),
];
const continued = [hit(collectionStoryPaths.curatorPublicOnePage, 'A one-page shelf', 'A short public reading list.')];

export const routes: FakeRoute[] = [
  {
    method: 'POST',
    path: '/v1/subjects:search',
    story: async ({ request }) => {
      const body: unknown = await request
        .clone()
        .json()
        .catch(() => undefined);
      if (!isRecord(body) || body.representation !== 'discovery-v1' || !isRecord(body.collectionDirectory)) return;
      if (body.cursor !== undefined && body.cursor !== next) return { status: 409, code: 'search_restart_required' };
      const order = body.collectionDirectory.order;
      const page: DiscoveryPage = {
        hits: body.cursor ? continued : order === 'popular' ? [...first].reverse() : first,
        kinds: { values: [], next: null },
        next: body.cursor ? null : next,
        as_of: asOf,
      };
      return { status: 200, ...page };
    },
  },
];
