import { shelfWalkFixture, type WalkMode } from './shelf-walk';
import { scanFixture, type ScanMode } from './shelf-scan';
import accounts from '../recorded/accounts.json';
import { resetCopyKindsStory } from './copies-kinds';
import { storyAccountId, storyViewerId } from './identities';
import type { FakeRoute } from '../fake-modules.ts';
import recording from '../recorded/library-copies.json';

export type CopiesStoryMode =
  | WalkMode
  | ScanMode
  | 'none'
  | 'one'
  | 'many'
  | 'loan-window'
  | 'long'
  | 'unavailable'
  | 'error'
  | 'refusal'
  | 'stale-delete'
  | 'denied-list'
  | 'denied-detail'
  | 'platforms'
  | 'exact-copy';
const created = new Map<string, { id: string; subjectId: string; subject: unknown }>();
let walk: ReturnType<typeof shelfWalkFixture> | undefined;
let scan: ReturnType<typeof scanFixture> | undefined;
let mode: CopiesStoryMode = 'many';
let exactCopyRead: { accountId: string; id: string; status: number } | undefined;

/** Set the copies fixture before mounting a page story. */
export function setCopiesStoryMode(
  next: CopiesStoryMode,
  inventory: readonly ReturnType<typeof holding>[] = platformCopies,
): void {
  resetCopyKindsStory();
  mode = next;
  walk = next.startsWith('walk') ? shelfWalkFixture(next as WalkMode) : undefined;
  scan = next.startsWith('scan') ? scanFixture(next as ScanMode) : undefined;
  holdings = inventory;
  created.clear();
  exactCopyRead = undefined;
}

export function exactCopyStoryRead() {
  return exactCopyRead;
}

const base = recording.copies.map((copy, index) => ({ ...copy, kind: index === 1 ? 'digital' : 'physical' }));
export const exactCopyStoryFixture = {
  ...base[0]!,
  id: '0192f3a0-6c1e-7b2a-9d4e-000000000812',
  location: 'Reading room shelf B',
  source: 'Reading room book sale',
  acquiredOn: '2026-11-23',
  note: 'Keep the fold-out map tucked inside the back cover.',
};
const exactStoryCopies = () => (storyAccountId() === storyViewerId ? [exactCopyStoryFixture] : []);

export const blueBinding = {
  ...base[0]!,
  id: '01a17a3b-7065-7048-8c7f-f4ccfae1f400',
  location: 'Reading room, shelf B',
  note: 'Blue cloth binding, gold star on the spine.',
};

export const readingGroupCopy = {
  ...base[1]!,
  id: '0192f3a0-6c1e-7b2a-9d4e-000000000012',
  kind: 'physical',
  location: 'Reading bag',
  source: null,
  note: 'Library stamp inside the front cover.',
};

const many = [
  ...base,
  blueBinding,
  ...base.slice(1, 2).map((copy) => ({
    ...copy,
    id: '01a17a3b-7065-7048-8c7f-f4ccfae1f401',
    status: 'disposed',
    note: 'Passed along.',
  })),
];

export const holdingPlatforms = [
  { id: '0192f3a0-6c1e-7b2a-9d4e-000000000820', name: 'Juniper Arcade' },
  { id: '0192f3a0-6c1e-7b2a-9d4e-000000000821', name: 'Lantern Quay' },
] as const;
const game = { id: '0192f3a0-6c1e-7b2a-9d4e-000000000822', type: 'schema:VideoGame', label: 'Signals at Dusk' };
const book = { id: '0192f3a0-6c1e-7b2a-9d4e-000000000823', type: 'schema:Book', label: 'A Field Guide to Tides' };
export function holding(
  serial: number,
  subject: typeof game,
  kind: 'physical' | 'digital',
  platform: { id: string; name: string },
  externalItemId: string,
  platformAccount: string,
  status = 'owned',
  disposedOn: string | null = null,
) {
  return {
    id: '0192f3a0-6c1e-7b2a-9d4e-' + String(serial).padStart(12, '0'),
    revision: 1,
    status,
    kind,
    subjectId: subject.id,
    subject: { ...subject, types: [subject.type], cover: null },
    platformId: platform.id,
    platformLabel: platform.name,
    externalItemId,
    platformAccount,
    location: kind === 'physical' && !disposedOn ? 'Window shelf' : null,
    source: null,
    acquiredOn: null,
    disposedOn,
    note: null as string | null,
  };
}
export const platformCopies = [
  holding(824, game, 'digital', holdingPlatforms[0], 'JA-1082', 'Weekend player'),
  holding(825, book, 'physical', holdingPlatforms[0], 'JA-2231', 'Reading club'),
  holding(826, game, 'digital', holdingPlatforms[1], 'LQ-4082', 'Family library'),
  holding(827, book, 'digital', holdingPlatforms[1], 'LQ-9365', 'Family library', 'ordered'),
] as const;

export const regionalReleases = [
  { id: '0192f3a0-6c1e-7b2a-9d4e-000000000830', type: 'wd:Q20631656', label: 'Signals at Dusk · Japan' },
  { id: '0192f3a0-6c1e-7b2a-9d4e-000000000831', type: 'wd:Q20631656', label: 'Signals at Dusk · Europe' },
] as const;

export function regionalCopies() {
  const [japan, europe] = regionalReleases;
  const physical = (serial: number, subject: typeof game, note: string) => ({
    ...holding(serial, subject, 'physical', holdingPlatforms[0], 'JA-' + serial, 'Archive'),
    note,
  });
  // On a platform-filtered shelf the next raw window can hold the only matching copy.
  return [
    physical(832, japan, 'JP 12 · Complete, including the map.'),
    physical(833, japan, 'JP 12 · Missing the map.'),
    ...Array.from({ length: 98 }, (_, index) =>
      holding(834 + index, book, 'digital', holdingPlatforms[0], 'JA-' + (834 + index), 'Reading club'),
    ),
    physical(932, europe, 'EU 30 · Missing the manual. Registration card unverified.'),
  ];
}

let holdings: readonly ReturnType<typeof holding>[] = platformCopies;

function platformInventory(request: Request) {
  const query = new URL(request.url).searchParams;
  const owner = storyAccountId() === storyViewerId;
  const matches = (copy: (typeof holdings)[number]) =>
    (['platformId', 'subjectId', 'kind', 'status', 'location'] as const).every(
      (key) => !query.has(key) || query.get(key) === copy[key],
    ) &&
    (query.get('locationState') !== 'unassigned' || copy.location === null);
  const platform = query.get('platformId');
  const rows = owner ? holdings.filter((copy) => (platform ? copy.platformId === platform : matches(copy))) : [];
  const start = Number(query.get('cursor'));
  const end = start + Number(query.get('limit') ?? 100);
  const facet = (ids: string[]) => ({
    state: 'available',
    choices: owner
      ? ids.map((id) => ({
          id,
          label: id[0]!.toUpperCase() + id.slice(1),
          labelLanguage: 'en',
          meaning: 'available',
        }))
      : [],
  });
  return {
    status: 200,
    copies: rows.slice(start, end).filter(matches),
    next: rows.length > end ? String(end) : null,
    filterOptions: {
      kinds: facet(['physical', 'digital']),
      statuses: facet([...new Set(holdings.map((copy) => copy.status))].sort()),
    },
  };
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/copy-loans',
    story: ({ request }) => (mode === 'scan-retry' ? scan?.(request) : walk?.(request)),
  },
  {
    method: 'GET',
    path: /^\/v1\/subjects\/[^/]+$/,
    story: ({ request }) => {
      if (mode !== 'platforms') return;
      const url = new URL(request.url);
      const preview = url.pathname === '/v1/subjects/previews';
      const target = preview ? url.searchParams.get('ids') : url.pathname.split('/').at(-1);
      const release = regionalReleases.find(({ id }) => id === target);
      if (release) {
        const { id, type, label } = release;
        if (!preview) return { status: 200, subject: { id, type, labels: { en: label } } };
        const summary = {
          id,
          type,
          types: [type],
          label: { value: label, language: 'en' },
          creativeWork: true,
          cover: null,
        };
        return { status: 200, previews: [{ original: id, summary, artwork: [], typeLabel: 'Video game release' }] };
      }
      if (preview) return;
      const platform = holdingPlatforms.find(({ id }) => id === target);
      if (!platform) return;
      return { status: 200, subject: { id: platform.id, type: 'rezics:Platform', labels: { en: platform.name } } };
    },
  },
  {
    method: 'PATCH',
    path: /^\/v1\/copies\/[^/]+$/,
    story: ({ request }) => (mode === 'walk-move' || mode === 'walk-partial' ? walk?.(request) : undefined),
  },
  {
    method: 'DELETE',
    path: /^\/v1\/copies\/[^/]+$/,
    story: () =>
      mode === 'stale-delete'
        ? { status: 409, code: 'conflict', type: 'https://rezics.com/problems/conflict' }
        : undefined,
  },
  {
    method: 'GET',
    path: '/v1/copies',
    story: ({ request }) => {
      if (walk) return walk(request);
      if (scan) return scan(request);
      if (mode === 'platforms') return platformInventory(request);
      if (mode === 'exact-copy') return { status: 200, copies: exactStoryCopies(), next: null };
      if (mode === 'denied-list') return { status: 403, code: 'forbidden' };
      if (mode === 'unavailable')
        return { status: 503, type: 'https://rezics.com/problems/unavailable', code: 'unavailable' };
      if (mode === 'error')
        return { status: 500, type: 'https://rezics.com/problems/internal_error', code: 'internal_error' };
      if (mode === 'loan-window') {
        const later = new URL(request.url).searchParams.get('cursor') === 'next-holding';
        if (later) return { status: 200, copies: [blueBinding, readingGroupCopy], next: null };
        return { status: 200, copies: base, next: 'next-holding' };
      }
      if (mode === 'long') {
        const template = many[0]!;
        const copies = Array.from({ length: 12 }, (_, index) => ({
          ...template,
          id: `0192f3a0-6c1e-7b2a-9d4e-${String(index + 1).padStart(12, '0')}`,
          note: `Library copy story ${index + 1}`,
        }));
        return { status: 200, copies, next: null };
      }
      const subjectId = new URL(request.url).searchParams.get('subjectId');
      const copies =
        mode === 'none'
          ? storyAccountId() === accounts.accounts[0]!.id
            ? [...created.values()]
            : []
          : mode === 'one' || mode === 'stale-delete' || mode === 'denied-detail'
            ? base.slice(0, 1)
            : many;
      return {
        status: 200,
        copies: subjectId ? copies.filter((copy) => copy.subjectId === subjectId) : copies,
        next: null,
      };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/copies\/[^/]+$/,
    story: ({ request }) => {
      if (walk) return walk(request);
      if (scan) return scan(request);
      if (mode === 'denied-detail') return { status: 403, code: 'forbidden' };
      const id = new URL(request.url).pathname.split('/').at(-1);
      if (mode === 'none') {
        const copy = storyAccountId() === accounts.accounts[0]!.id && id ? created.get(id) : undefined;
        return copy ? { status: 200, copy } : { status: 404, code: 'not_found' };
      }
      if (mode === 'platforms') {
        const copy = storyAccountId() === storyViewerId ? holdings.find((copy) => copy.id === id) : undefined;
        return copy ? { status: 200, copy } : { status: 404, code: 'not_found' };
      }
      if (mode === 'loan-window' && id === readingGroupCopy.id) return { status: 200, copy: readingGroupCopy };
      const copy = (mode === 'exact-copy' ? exactStoryCopies() : many).find((copy) => copy.id === id);
      const result = copy ? { status: 200, copy } : { status: 404, code: 'not_found' };
      if (mode === 'exact-copy' && id) exactCopyRead = { accountId: storyAccountId(), id, status: result.status };
      return result;
    },
  },
  {
    method: 'POST',
    path: '/v1/copies',
    story: async ({ request }) => {
      if (scan) return scan(request);
      if (mode === 'none' && storyAccountId() === accounts.accounts[0]!.id) {
        const input = (await request.json()) as { subjectId: string };
        const { isGameShowcase, gameSummary } = await import('../fixtures/game-showcase');
        if (!isGameShowcase(input.subjectId)) return;
        const copy = {
          ...input,
          id: crypto.randomUUID(),
          revision: 1,
          subject: gameSummary(input.subjectId, request.headers.get('accept-language')?.split(',')[0]),
        };
        created.set(copy.id, copy);
        return { status: 201, copy };
      }
      return mode === 'refusal'
        ? { status: 422, type: 'https://rezics.com/problems/invalid_request', code: 'invalid_request' }
        : undefined;
    },
  },
];
