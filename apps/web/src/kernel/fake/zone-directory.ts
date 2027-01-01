import type { ZoneDirectoryPage } from '@rezics/client';
import { validDirectoryLanguage } from '../../zones/directory/role';
import type { FakeRoute } from '../fake-modules';
import { directoryPageSize, editions, largeDirectoryEditions, staticEditionSections } from './zone-static-editions';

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
const emptyCursor = 'static-zone-sample-empty';
export const sparseZoneDirectoryPath = `/zones?cursor=${emptyCursor}`;
let active = 0;
let large = 0;
const largeFrontiers = Array.from(
  { length: Math.ceil(largeDirectoryEditions.length / directoryPageSize) - 1 },
  (_, index) => `zone-directory-archive-page-${index + 2}`,
);

type HeldDirectoryRead = {
  withdrawnId: string | undefined;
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

export function prepareLargeZoneDirectoryStory() {
  large++;
  return () => {
    large--;
  };
}

export function holdZoneDirectoryStoryRead(withdrawnId?: string) {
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
      if (!active && !large) return;
      const query = new URL(request.url).searchParams;
      const primaryLanguage = query.get('primaryLanguage');
      const token = query.get('cursor');
      if (primaryLanguage !== null && !validDirectoryLanguage(primaryLanguage))
        return { status: 400, code: 'invalid_request' };
      if (primaryLanguage && primaryLanguage !== 'en') {
        if (token !== null) return { status: 400, code: 'invalid_cursor' };
        return { status: 200, zones: [], next: null };
      }
      const prefix = primaryLanguage ? `${primaryLanguage}-` : '';
      if (token !== null && !token.startsWith(prefix)) return { status: 400, code: 'invalid_cursor' };
      const cursor = token?.slice(prefix.length) ?? null;
      if (cursor === 'expired') return { status: 409, code: 'stale_cursor' };
      const continuationFor = (frontier: string | undefined) => (frontier ? `${prefix}${frontier}` : null);
      if (large) {
        const frontier = cursor ? largeFrontiers.indexOf(cursor) : -1;
        if (cursor && frontier === -1) return { status: 400, code: 'invalid_cursor' };
        const start = (frontier + 1) * directoryPageSize;
        const zones: ZoneDirectoryPage['zones'] = largeDirectoryEditions
          .slice(start, start + directoryPageSize)
          .map((edition, index) => ({
            id: edition.id,
            labels: edition.name,
            primaryLanguage: 'en',
            ...(index % 3 !== 2 ? { introductions: edition.deck } : {}),
            sections: index % 2 ? staticEditionSections(edition) : [],
          }));
        return { status: 200, zones, next: continuationFor(largeFrontiers[frontier + 1]) };
      }
      if (cursor === emptyCursor) return { status: 200, zones: [], next: sparseCursor };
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
        next: cursor ? null : continuationFor(continuation),
      };
      return { status: 200, ...page };
    },
  },
];
