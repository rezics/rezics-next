import type { Instance } from '@rezics/launcher-contract';
import { expect, test } from 'bun:test';
import { createRezicsLibraryReader } from '../src/rezics-library.ts';

const catalog = 'https://catalog.example.invalid';
const subjectId = '018943aa-abcd-4abc-9abc-0123456789ab';

const genreId = '018943aa-abcd-4abc-9abc-0123456789ac';
const visualNovel = { id: genreId, member: 'visual-novel', labels: { ja: 'ノベルゲーム' } };

test('the visual novel shelf requests one filtered page per action, even across an empty page', async () => {
  const local: Instance = { id: 'ordinary-game', name: 'Local title', kind: 'local', subjectId };
  const requests: { path: string; query: Record<string, string>; authorization: string | null }[] = [];
  const fetcher = (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(input);
    requests.push({
      path: url.pathname,
      query: Object.fromEntries(url.searchParams),
      authorization: new Headers(init?.headers).get('authorization'),
    });
    if (url.pathname === '/v1/subjects/game-genres') {
      expect(init?.credentials).toBe('omit');
      return Response.json({
        items: [{ id: subjectId, member: 'adventure', labels: { en: 'Visual novel' } }, visualNovel],
      });
    }
    if (!url.searchParams.has('cursor')) return Response.json({ libraryEntries: [], next: 'later' });
    return Response.json({
      libraryEntries: [
        { subjectId, subject: { id: subjectId, type: 'schema:VideoGame', label: { value: 'Night Train' } } },
      ],
      next: null,
    });
  }) as typeof fetch;
  const read = createRezicsLibraryReader(
    catalog,
    async () => [local],
    () => 'reader.fixture',
    'en',
    fetcher,
  );
  const shelf = { kind: 'visual-novels', installedOnly: true } as const;

  expect(await read(shelf)).toEqual({ status: 'ready', entries: [], next: 'later' });
  expect(requests).toHaveLength(2);
  expect(await read({ ...shelf, cursor: 'later' })).toEqual({
    status: 'ready',
    entries: [{ subjectId, title: 'Night Train', installations: [local] }],
    next: null,
  });
  const concepts = { path: '/v1/subjects/game-genres', query: {}, authorization: null };
  const query = {
    type: 'schema:VideoGame',
    genre: genreId,
    view: 'FULL',
    orderBy: 'lastActivity',
    direction: 'desc',
    limit: '24',
  };
  const page = { path: '/v1/libraryEntries', query, authorization: 'Bearer reader.fixture' };
  expect(requests).toEqual([concepts, page, concepts, { ...page, query: { ...query, cursor: 'later' } }]);
});

test('unavailable classification never widens visual novels to all games or to BASIC entries', async () => {
  const calls: string[] = [];
  const replies = [
    Response.json({ items: [] }),
    Response.json({ items: [visualNovel, { ...visualNovel, id: subjectId }] }),
    Response.json({ items: [visualNovel] }),
    Response.json({ code: 'semantic_not_ready' }, { status: 503 }),
    Response.json({ items: [visualNovel] }),
    Response.json({ libraryEntries: [{ subjectId }], next: null }),
  ];
  const fetcher = (async (input: string | URL) => {
    const url = new URL(input);
    calls.push(url.searchParams.get('view') ?? url.pathname);
    return replies.shift()!;
  }) as typeof fetch;
  const read = createRezicsLibraryReader(
    catalog,
    async () => [],
    () => 'reader.fixture',
    'en',
    fetcher,
  );
  for (let step = 0; step < 4; step++) {
    expect(await read({ kind: 'visual-novels' })).toEqual({ status: 'unavailable' });
  }
  const genres = '/v1/subjects/game-genres';
  expect(calls).toEqual([genres, genres, genres, 'FULL', genres, 'FULL']);
});

test('keeps the authorized typed shelf and local matches when only full metadata is unavailable', async () => {
  const local: Instance = { id: 'local-instance', kind: 'visual-novel', name: 'Local title', subjectId };
  const requests: { url: URL; authorization: string | null }[] = [];
  const fetcher = (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(input);
    requests.push({ url, authorization: new Headers(init?.headers).get('authorization') });
    if (url.searchParams.get('view') === 'FULL') {
      return Response.json({ code: 'semantic_not_ready' }, { status: 503 });
    }
    return Response.json({ libraryEntries: [{ subjectId }], next: 'next-page' });
  }) as typeof fetch;
  const read = createRezicsLibraryReader(
    catalog,
    async () => [local],
    () => 'reader.fixture',
    'en',
    fetcher,
  );

  const result = await read({ kind: 'video-games', cursor: 'page', installedOnly: true });
  expect(result).toEqual({
    status: 'ready',
    entries: [{ subjectId, title: null, installations: [local] }],
    next: 'next-page',
    metadataUnavailable: true,
  });
  expect(
    requests.map(({ url, authorization }) => ({
      path: url.pathname,
      authorization,
      query: Object.fromEntries(url.searchParams),
    })),
  ).toEqual(
    ['FULL', 'BASIC'].map((view) => ({
      path: '/v1/libraryEntries',
      authorization: 'Bearer reader.fixture',
      query: {
        type: 'schema:VideoGame',
        view,
        orderBy: 'lastActivity',
        direction: 'desc',
        limit: '24',
        cursor: 'page',
      },
    })),
  );
});

test('keeps the online page when local annotations fail and requires them for Installed', async () => {
  const fetcher = (async (input: string | URL) => {
    expect(new URL(input).pathname).toBe('/v1/libraryEntries');
    return Response.json({
      libraryEntries: [{ subjectId, subject: { id: subjectId, label: { value: 'Online title' } } }],
      next: 'next-page',
    });
  }) as typeof fetch;
  const read = createRezicsLibraryReader(
    catalog,
    async () => {
      throw new Error('Profile unavailable');
    },
    () => 'reader.fixture',
    'en',
    fetcher,
  );

  expect(await read({ kind: 'video-games' })).toEqual({
    status: 'ready',
    entries: [{ subjectId, title: 'Online title', installations: [] }],
    next: 'next-page',
    installationsUnavailable: true,
  });
  expect(await read({ kind: 'video-games', installedOnly: true })).toEqual({ status: 'installations-unavailable' });
});

test.each([
  { httpStatus: 403, code: 'forbidden', result: 'denied' },
  { httpStatus: 503, code: 'temporarily_unavailable', result: 'unavailable' },
])('keeps $code without reading the basic shelf or local profile', async ({ httpStatus, code, result }) => {
  const views: (string | null)[] = [];
  const fetcher = (async (input: string | URL) => {
    views.push(new URL(input).searchParams.get('view'));
    return Response.json({ code }, { status: httpStatus });
  }) as typeof fetch;
  let localReads = 0;
  const read = createRezicsLibraryReader(
    catalog,
    async () => {
      localReads++;
      return [];
    },
    () => 'reader.fixture',
    'en',
    fetcher,
  );

  expect(await read({ kind: 'video-games' })).toEqual({ status: result });
  expect(views).toEqual(['FULL']);
  expect(localReads).toEqual(0);
});

test('the host narrows links by installation source without sending local filters or IDs to REZICS', async () => {
  const local: Instance = { id: 'game-local', name: 'Unknown', kind: 'local', subjectId };
  const steam: Instance = { ...local, id: 'game-steam', installSource: { platform: 'steam', steamAppId: '12345' } };
  const platformId = '018943aa-abcd-4abc-9abc-0123456789ad';
  const custom: Instance = {
    ...local,
    id: 'game-custom',
    installSource: { platform: 'custom', platformId, title: 'Harbour' },
  };
  const requests: string[] = [];
  const read = createRezicsLibraryReader(
    catalog,
    async () => [local, steam, custom],
    () => 'reader.fixture',
    'en',
    (async (url: string) => {
      requests.push(url);
      return Response.json({ libraryEntries: [{ subjectId }], next: 'next-page' });
    }) as typeof fetch,
  );
  expect(await read({ kind: 'video-games', installedOnly: true })).toMatchObject({
    entries: [{ installations: [local, steam, custom] }],
  });
  expect(await read({ kind: 'video-games', installPlatform: `platform:${platformId}` })).toMatchObject({
    entries: [{ installations: [custom] }],
  });
  expect(await read({ kind: 'video-games', installPlatform: 'steam' })).toMatchObject({
    entries: [{ installations: [steam] }],
  });
  expect(await read({ kind: 'video-games', installPlatform: 'gog' })).toEqual({
    status: 'ready',
    entries: [],
    next: 'next-page',
  });
  expect(new Set(requests).size).toBe(1);
  expect(requests[0]).not.toContain('12345');
  expect(requests[0]).not.toContain(platformId);
});
