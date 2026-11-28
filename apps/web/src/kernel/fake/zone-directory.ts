import type { ZoneDirectoryPage } from '@rezics/client';
import type { FakeRoute } from '../fake-modules';
import { editions, staticEditionSections } from './zone-static-editions';

export const zoneDirectoryFixtureEntries: ZoneDirectoryPage['zones'] = Object.entries(editions)
  .map(([kind, edition]) => ({
    id: edition.id,
    labels: edition.name,
    primaryLanguage: 'en' as const,
    introductions: kind === 'game' ? edition.observation : edition.deck,
    sections: staticEditionSections(edition),
  }))
  .sort((left, right) => left.id.localeCompare(right.id));
const continuation = 'static-zone-sample-page-2';
const sparseCursor = 'static-zone-sample-sparse';
export const sparseZoneDirectoryPath = `/zones?cursor=${sparseCursor}`;
let active = 0;

type HeldDirectoryRead = {
  withdrawnId: string;
  requested: () => void;
  response: Promise<void>;
};

let heldRead: HeldDirectoryRead | undefined;

export function prepareZoneDirectoryStory() {
  active++;
  return () => {
    active--;
  };
}

export function holdZoneDirectoryStoryRead(withdrawnId: string) {
  const request = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const read: HeldDirectoryRead = { withdrawnId, requested: request.resolve, response: release.promise };
  heldRead = read;
  return {
    requested: request.promise,
    release: release.resolve,
    dispose() {
      release.resolve();
      if (heldRead === read) heldRead = undefined;
    },
  };
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/zones/directory',
    story: async ({ request }) => {
      if (!active) return;
      const cursor = new URL(request.url).searchParams.get('cursor');
      if (cursor === sparseCursor) {
        const { id, name } = editions.visualNovel;
        return { status: 200, zones: [{ id, labels: name, primaryLanguage: 'en', sections: [] }], next: null };
      }
      if (cursor !== null && cursor !== continuation) return { status: 400, code: 'invalid_cursor' };
      const read = heldRead;
      if (read) {
        read.requested();
        await read.response;
      }
      const zones = cursor ? zoneDirectoryFixtureEntries.slice(4) : zoneDirectoryFixtureEntries.slice(0, 4);
      const page: ZoneDirectoryPage = {
        zones: read ? zones.filter(({ id }) => id !== read.withdrawnId) : zones,
        next: cursor ? null : continuation,
      };
      return { status: 200, ...page };
    },
  },
];
