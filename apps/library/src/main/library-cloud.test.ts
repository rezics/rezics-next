import { fixtureAccess } from '../../scripts/device-access-fixture';
import { expect, mock, test } from 'bun:test';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { readProject } from '@rezics/distribution/project';
import { searchPublicGames, searchPublicPlatforms } from './library-source-reader';
import { createCloud } from './library-cloud';
import type { CloudContext } from './cloud-context';
import type { LibrarySource } from '../shared/library-cloud';

const accountId = '018943aa-abcd-4abc-9abc-0123456789ab';
const manual = '018943aa-abcd-4abc-9abc-0123456789ac';
const dynamic = '018943aa-abcd-4abc-9abc-0123456789ad';
const subjectId = '018943aa-abcd-4abc-9abc-0123456789ae';
const genre = '018943aa-abcd-4abc-9abc-0123456789af';
const gameGenres = { items: [{ id: genre, member: 'visual-novel', labels: { en: 'Visual novel' } }] };
const token = 'synthetic.bearer';
const key = { kind: 'sources', id: 'default' };
const collection = (id: string): LibrarySource => ({ kind: 'collection', id });
const shelf = { kind: 'shelf', id: 'visual-novels' } as const;
const header = (id: string, title: string) => ({
  id,
  title,
  curatorAccountId: accountId,
  membershipKind: id === manual ? 'curated' : 'dynamic',
});
const directory = {
  collections: [header(manual, 'Games'), header(dynamic, 'Recent')],
  next: 'private-directory',
  ownerManagement: 'owner',
  ownerAccountId: accountId,
};
const response = (value: unknown, status = 200) => Response.json(value, { status });

function fixture(sources: LibrarySource[], replies: (Response | Promise<Response>)[], waitFor = 1) {
  const started = Promise.withResolvers<void>();
  const boundary = new AbortController();
  const session = { accountId, signal: boundary.signal };
  const base = { ...key, value: { sources }, generation: 7, revision: 4 };
  const sync = {
    read: mock(async () => ({ ...base, writable: true })),
    enqueue: mock(async (..._args: unknown[]) => {}),
    flush: mock(async (..._args: unknown[]) => ({ ...base, value: null, revision: 5 })),
  };
  const requests: { url: URL; init: RequestInit }[] = [];
  const fetcher = Object.assign(
    async (input: Parameters<typeof fetch>[0], init: RequestInit = {}) => {
      requests.push({ url: new URL(input instanceof Request ? input.url : String(input)), init });
      if (requests.length === waitFor) started.resolve();
      const reply = replies.shift();
      if (!reply) throw new Error('Unexpected request');
      return reply;
    },
    { preconnect: fetch.preconnect },
  );
  const authorize = mock(async (_scopes: readonly string[]) => ({
    ...session,
    ...fixtureAccess('http://127.0.0.1:3310', token),
  }));
  const context = {
    catalogUrl: 'http://127.0.0.1:3310/v1',
    locale: 'zh-TW',
    currentAccount: () => session,
    authorize,
    sync,
  } as unknown as CloudContext;
  const { handlers: api, abandonRendererRequests } = createCloud(context, fetcher);
  return {
    api,
    context,
    sync,
    requests,
    boundary,
    authorize,
    base,
    abandonRendererRequests,
    started: started.promise,
    fetcher,
  };
}

test('the picker reads only owner metadata, restricts selection and never enumerates unselected members', async () => {
  const { api, sync, requests } = fixture(
    [],
    [
      response(directory),
      response({ ...directory, collections: [], next: null }),
      response({ collection: header(dynamic, 'Renamed') }),
      response({
        members: [{ subjectId, kind: 'dynamic', subject: { id: subjectId, type: 'schema:VideoGame', label: { value: '遊戲' } } }],
        next: 'private-page',
      }),
      response({ collection: header(dynamic, 'Renamed') }),
      response({ members: [], next: null }),
    ],
  );
  const first = await api.openLibrarySources(accountId, false, crypto.randomUUID());
  expect(sync.read).not.toHaveBeenCalled();
  const picker = await api.listLibraryCollections(first.handle);
  if (picker.status !== 'ready') throw new Error('Expected picker');
  expect(picker.choices.map((item) => item.membership)).toEqual(['curated', 'dynamic']);
  expect(picker.next).not.toBe('private-directory');
  expect(Object.fromEntries(requests[0]!.url.searchParams)).toEqual({
    curatorAccountId: accountId,
    ownerManagement: 'true',
    view: 'BASIC',
    limit: '24',
  });
  await expect(api.readLibrarySource(first.handle, manual)).rejects.toThrow('Select');
  await expect(api.selectLibrarySources(first.handle, [subjectId])).rejects.toThrow('Choose');
  await expect(api.selectLibrarySources(first.handle, [dynamic, dynamic])).rejects.toThrow('different');
  const review = await api.selectLibrarySources(first.handle, [dynamic, shelf.id]);
  await api.listLibraryCollections(review.handle, picker.next!);
  expect(requests[1]!.url.searchParams.get('cursor')).toBe('private-directory');
  await expect(api.readLibrarySource(first.handle, dynamic)).rejects.toThrow('Reopen');
  const page = await api.readLibrarySource(review.handle, dynamic);
  expect(page.choice.title).toBe('Renamed');
  expect(page.entries).toEqual([{ subjectId, title: '遊戲' }]);
  expect(page.next).toBeTruthy();
  expect(JSON.stringify(page)).not.toContain('private-page');
  await expect(api.readLibrarySource(review.handle, shelf.id, page.next!)).rejects.toThrow('first page');
  await api.readLibrarySource(review.handle, dynamic, page.next!);
  await expect(api.readLibrarySource(review.handle, dynamic, page.next!)).rejects.toThrow('first page');
  expect(requests.map(({ url }) => url.pathname)).toEqual([
    '/v1/collections',
    '/v1/collections',
    ...Array(2)
      .fill(['/v1/collections/' + dynamic, '/v1/collections/' + dynamic + '/members'])
      .flat(),
  ]);
  expect(requests[5]!.url.searchParams.get('cursor')).toBe('private-page');
  for (const { init } of requests) {
    expect(init.redirect).toBe('error');
    expect(init.cache).toBe('no-store');
    expect(new Headers(init.headers).get('accept-language')).toBe('zh-TW, zh, zh-Hant, zh-Hans, en');
    expect(new Headers(init.headers).get('authorization')).toBe('DPoP ' + token);
  }
});

test('save uses only ordered IDs and the reviewed revision and generation, then retry belongs to the queue', async () => {
  const { api, base, sync } = fixture(
    [collection(manual), shelf],
    [response({ collection: header(manual, 'Before') })],
  );
  const first = await api.openLibrarySources(accountId, true, crypto.randomUUID());
  const reordered = await api.selectLibrarySources(first.handle, [shelf.id, manual]);
  await expect(api.saveLibrarySources(first.handle)).rejects.toThrow('Reopen');
  expect(sync.enqueue).not.toHaveBeenCalled();
  sync.flush.mockRejectedValueOnce(new Error('lost receipt'));
  expect(await api.saveLibrarySources(reordered.handle)).toBe('queued');
  expect(sync.enqueue).toHaveBeenCalledWith(accountId, base, { sources: [shelf, collection(manual)] });
  expect(sync.flush).toHaveBeenCalledWith(accountId, key);
  await expect(api.saveLibrarySources(reordered.handle)).rejects.toThrow('Reopen');
  expect(sync.enqueue).toHaveBeenCalledTimes(1);
});

test('clear only deletes the reviewed source profile, and a replacement session cannot submit a previous review', async () => {
  const { api, sync, base, boundary } = fixture([shelf], []);
  const first = await api.openLibrarySources(accountId, true, crypto.randomUUID());
  const empty = await api.selectLibrarySources(first.handle, []);
  const cleared = await api.saveLibrarySources(empty.handle);
  expect(cleared).toMatchObject({ saved: { revision: 5, ids: [] } });
  if (cleared === 'queued') throw new Error('Expected a delivery receipt');
  const edited = await api.selectLibrarySources(cleared.handle, ['video-games']);
  expect(edited.saved?.revision).toBe(5);
  expect(sync.enqueue).toHaveBeenCalledWith(accountId, base, null);
  const next = await api.openLibrarySources(accountId, true, crypto.randomUUID());
  const another = await api.selectLibrarySources(next.handle, ['video-games']);
  boundary.abort();
  await expect(api.saveLibrarySources(another.handle)).rejects.toThrow('Reopen');
  expect(sync.enqueue).toHaveBeenCalledTimes(1);
});

for (const [status, expected] of [
  [404, 'missing'],
  [403, 'denied'],
  [401, 'revoked'],
  [202, 'preparing'],
  [409, 'stale'],
] as const) {
  test(`a Collection member failure ${status} clears its data and leaves the typed shelf readable`, async () => {
    const { api, requests } = fixture(
      [collection(manual), shelf],
      [
        response({ collection: header(manual, 'Private') }),
        response({ collection: header(manual, 'Private') }),
        response({ detail: token }, status),
        response(gameGenres),
        response({ libraryEntries: [{ subjectId, subject: { id: subjectId, type: 'schema:VideoGame' } }], next: null }),
      ],
    );
    const { handle } = await api.openLibrarySources(accountId, true, crypto.randomUUID());
    const failed = await api.readLibrarySource(handle, manual);
    expect(failed.choice.problem).toBe(expected);
    expect(failed.entries).toEqual([]);
    expect(JSON.stringify(failed)).not.toContain(token);
    expect(JSON.stringify(failed)).not.toContain('Private');
    const success = await api.readLibrarySource(handle, shelf.id);
    expect(success.entries).toEqual([{ subjectId, title: null }]);
    expect(requests.at(-1)!.url.searchParams.get('type')).toBe('schema:VideoGame');
    expect(requests.at(-1)!.url.searchParams.get('genre')).toBe(genre);
  });
}

test('leaving a review aborts an in-flight read and suppresses late rows', async () => {
  const blocked = Promise.withResolvers<Response>();
  const { api, requests, abandonRendererRequests, started } = fixture([shelf], [blocked.promise]);
  const { handle } = await api.openLibrarySources(accountId, true, crypto.randomUUID());
  const pending = api.readLibrarySource(handle, shelf.id);
  await started;
  abandonRendererRequests();
  expect(requests[0]!.init.signal?.aborted).toBe(true);
  blocked.resolve(response(gameGenres));
  await expect(pending).rejects.toThrow('Reopen');
});

test('closing a pending profile review stops further metadata requests', async () => {
  const blocked = Promise.withResolvers<Response>();
  const sources = Array.from({ length: 5 }, () => collection(crypto.randomUUID()));
  const { api, requests, started } = fixture(sources, Array(5).fill(blocked.promise), 4);
  const request = crypto.randomUUID();
  const pending = api.openLibrarySources(accountId, true, request);
  await started;
  await api.closeLibrarySources(request);
  blocked.resolve(response({}, 404));
  await expect(pending).rejects.toThrow('Could not load');
  expect(requests.length).toBe(4);
  expect(requests.every(({ init }) => init.signal?.aborted)).toBe(true);
});

test('mixed collections keep the private continuation through an empty game page and retain repeated games', async () => {
  const selected = header(manual, 'Weekend');
  const game = { subjectId, subject: { id: subjectId, type: 'schema:VideoGame', label: 'Harbor' } };
  const hidden = { id: crypto.randomUUID(), subjectId: null, target: null, note: 'Private' };
  const { api, requests } = fixture([collection(manual)], [
    response({ collection: selected }),
    response({ collection: selected }),
    response({
      members: [
        { subjectId: null, target: { kind: 'post', id: crypto.randomUUID() } },
        { subjectId, subject: { id: subjectId, type: 'schema:Book', label: 'Book' } },
        hidden,
      ],
      next: 'private-cursor',
    }),
    response({ collection: selected }),
    response({ members: [game, hidden, { ...game, note: 'Secret' }], next: null }),
  ]);
  const { handle } = await api.openLibrarySources(accountId, true, crypto.randomUUID());
  const first = await api.readLibrarySource(handle, manual);
  expect(first.entries).toEqual([]);
  expect(first.next).toBeTruthy();
  expect(first.next).not.toBe('private-cursor');
  const last = await api.readLibrarySource(handle, manual, first.next!);
  expect(last.entries).toEqual(Array(2).fill({ subjectId, title: 'Harbor' }));
  expect(last.next).toBeNull();
  expect(requests.at(-1)?.url.searchParams.get('cursor')).toBe('private-cursor');
});

test('a sparse curated page keeps repeated occurrences and strips notes and unrelated metadata', async () => {
  const selected = header(manual, 'Library picks');
  const { api, requests } = fixture(
    [collection(manual)],
    [
      response({ collection: selected }),
      response({ collection: selected }),
      response({ code: 'semantic_not_ready' }, 503),
      response({
        members: [
          { subjectId, note: 'Private', id: crypto.randomUUID() },
          { subjectId, note: 'Also private', id: crypto.randomUUID() },
        ],
        next: 'opaque',
      }),
    ],
  );
  const { handle } = await api.openLibrarySources(accountId, true, crypto.randomUUID());
  const result = await api.readLibrarySource(handle, manual);
  expect(result.metadataUnavailable).toBe(true);
  expect(result.entries).toEqual([
    { subjectId, title: null },
    { subjectId, title: null },
  ]);
  expect(result.next).toBeTruthy();
  expect(requests.slice(2).map((item) => item.url.searchParams.get('view'))).toEqual(['FULL', 'BASIC']);
});

test('public installation search needs no account and projects only a platform ID and display title', async () => {
  const row = { id: manual, type: 'rezics:Platform', labels: { en: 'Harbour' }, secret: 'discard' };
  const { fetcher, requests, authorize } = fixture(
    [],
    [response({ next: null, subjects: [row, { ...row, type: 'schema:VideoGame' }, { ...row, id: 'invalid' }] })],
  );
  const ctx = { catalogUrl: 'https://catalog.example.invalid/v1', locale: 'en' };
  const signal = new AbortController().signal;
  await expect(searchPublicPlatforms(ctx, 'a'.repeat(121), signal, undefined, fetcher)).rejects.toThrow();
  expect(await searchPublicPlatforms(ctx, ' Harbour ', signal, undefined, fetcher)).toEqual({
    matches: [{ id: manual, title: 'Harbour' }],
    next: null,
  });
  expect(authorize).not.toHaveBeenCalled();
  expect(requests).toHaveLength(1);
  const { init } = requests[0]!;
  expect(new Headers(init.headers).has('authorization')).toBe(false);
  expect(init.credentials).toBe('omit');
  expect(JSON.parse(String(init.body))).toEqual({
    text: 'Harbour',
    filter: { type: { in: ['rezics:Platform'] } },
    languages: expect.any(Array),
    descriptions: true,
    limit: 8,
  });
});

test('game pages keep the title and filters through sparse results and a pasted link still reads exactly one record', async () => {
  const row = {
    id: manual,
    type: 'schema:VideoGame',
    labels: { en: 'Night Train' },
    descriptions: { en: 'North Pier' },
  };
  const { fetcher, requests, authorize } = fixture(
    [],
    [
      response({
        subjects: Array.from({ length: 8 }, (_, i) => ({ ...row, id: manual.replace('abcd', 'abc' + i) })),
        next: 'later',
      }),
      response({ subjects: [], next: 'final' }),
      response({ subjects: [row], next: null }),
      response({ subject: row }),
    ],
  );
  const ctx = { catalogUrl: 'https://catalog.example.invalid', locale: 'en' };
  const signal = new AbortController().signal;
  const load = (cursor?: string) => searchPublicGames(ctx, 'Night Train', signal, cursor, fetcher);
  const first = await load();
  expect(first.matches).toHaveLength(8);
  const empty = await load(first.next!);
  expect(empty.matches).toEqual([]);
  const last = await load(empty.next!);
  expect(last).toEqual({ matches: [{ id: manual, type: row.type, title: 'Night Train', description: 'North Pier' }], next: null });
  expect(await searchPublicGames(ctx, 'https://rezics.com/en/subjects/' + manual, signal, undefined, fetcher)).toEqual({
    matches: [{ id: manual, type: row.type, title: 'Night Train' }],
    next: null,
  });
  const [start, after, end] = requests.slice(0, 3).map(({ init }) => JSON.parse(String(init.body)));
  expect(start.filter).toEqual({ type: { in: ['schema:VideoGame', 'wd:Q20631656', 'wd:Q209163'] } });
  expect(after).toEqual({ ...start, cursor: 'later' });
  expect(end).toEqual({ ...start, cursor: 'final' });
  expect(requests[3]?.url.pathname).toBe('/v1/subjects/' + manual);
  expect(authorize).not.toHaveBeenCalled();
});

test('only the public platform page currently under review can start a private Owned read', async () => {
  const platform = { type: 'rezics:Platform', labels: { en: 'Steam' } };
  const { api, requests, authorize } = fixture(
    [],
    [
      response({ subjects: [{ ...platform, id: manual }], next: 'later' }),
      response({ subjects: [{ ...platform, id: dynamic }], next: null }),
      response({ copies: [], next: null }),
    ],
  );
  const { handle } = await api.openLibrarySources(accountId, false, crypto.randomUUID());
  const first = await api.searchLibraryPlatforms(handle, 'Steam');
  const last = await api.searchLibraryPlatforms(handle, 'Steam', first.next!);
  expect(last).toEqual({ matches: [{ id: dynamic, title: 'Steam' }], next: null });
  expect(JSON.parse(String(requests[1]?.init.body))).toMatchObject({ cursor: 'later', text: 'Steam' });
  await expect(api.readOwnedGames(handle, manual)).rejects.toThrow('Select a platform');
  expect(authorize).not.toHaveBeenCalled();
  expect((await api.readOwnedGames(handle, dynamic)).status).toBe('ready');
  expect(requests[2]?.url.searchParams.get('platformId')).toBe(dynamic);
});

test('owned games use one private platform and status query, redact copy details and retain sparse cursors', async () => {
  const platform = { id: manual, type: 'rezics:Platform', labels: { en: 'Steam' } };
  const game = {
    platformId: manual,
    platformAccount: 'private account',
    externalItemId: 'private item',
    note: 'private note',
    status: 'owned',
    subjectId,
    subject: { id: subjectId, label: { value: 'Adventure' }, type: 'schema:VideoGame' },
  };
  const { api, sync, authorize, requests, boundary } = fixture(
    [],
    [
      response({ next: null, subjects: [platform, { ...platform, type: 'schema:VideoGame', id: dynamic }] }),
      response({ copies: [], next: 'private-window' }),
      response({
        copies: [
          game,
          { ...game, id: 'second' },
          { ...game, subjectId: dynamic, subject: { id: dynamic, type: 'schema:Book', label: 'Book' } },
          { ...game, subjectId: accountId, subject: null },
        ],
        next: 'next-private-window',
      }),
      response({ copies: [{ ...game, status: 'disposed' }], next: null }),
      response({ copies: [{ ...game, platformId: dynamic }], next: null }),
    ],
  );
  const { handle } = await api.openLibrarySources(accountId, false, crypto.randomUUID());
  expect(await api.searchLibraryPlatforms(handle, 'Steam')).toEqual({
    matches: [{ id: manual, title: 'Steam' }],
    next: null,
  });
  expect(authorize).not.toHaveBeenCalled();
  await expect(api.readOwnedGames(handle, dynamic)).rejects.toThrow('Select a platform');
  const first = await api.readOwnedGames(handle, manual);
  expect(authorize).toHaveBeenCalledWith(['copy:list', 'subject:read']);
  expect(Object.fromEntries(requests[1]!.url.searchParams)).toEqual({
    platformId: manual,
    status: 'owned',
    limit: '24',
    view: 'FULL',
  });
  expect(requests[1]!.url.pathname).toBe('/v1/copies');
  expect(requests[1]!.init.cache).toBe('no-store');
  if (first.status !== 'ready') throw new Error('Expected owned games.');
  expect(first.page.entries).toEqual([]);
  expect(first.page.next).toBeTruthy();
  expect(first.page.next).not.toBe('private-window');
  const second = await api.readOwnedGames(handle, manual, first.page.next!);
  expect(requests[2]!.url.searchParams.get('cursor')).toBe('private-window');
  expect(second).toMatchObject({
    status: 'ready',
    page: { entries: [{ subjectId, title: 'Adventure', type: 'schema:VideoGame' }], metadataUnavailable: true },
  });
  expect(JSON.stringify(second)).not.toContain('private');
  await expect(api.readOwnedGames(handle, manual, first.page.next!)).rejects.toThrow('first page');
  for (const _case of ['wrong status', 'wrong platform']) {
    expect(await api.readOwnedGames(handle, manual)).toEqual({ status: 'unavailable' });
  }
  expect(sync.enqueue).not.toHaveBeenCalled();
  boundary.abort();
  await expect(api.readOwnedGames(handle, manual)).rejects.toThrow('Reopen');
});

const everything = {
  ...directory,
  collections: [{ ...header(dynamic, 'Everything'), builtinKind: 'everything' }],
};
const version = { id: subjectId, type: 'rezics:AssetVersion', label: { value: 'Beacon' } };
const savedAsset = { kind: 'dynamic', subjectId, subject: version };

test('asset pages continue through a concealed row and recheck the owner’s Everything Collection', async () => {
  const { api, authorize, requests } = fixture(
    [],
    [
      response(everything),
      response({ members: [{ ...savedAsset, subject: null }], next: 'private-position' }),
      response(everything),
      response({ members: [savedAsset], next: 'later' }),
      response({ ...everything, ownerAccountId: manual }),
    ],
  );
  const { handle } = await api.openLibrarySources(accountId, false, crypto.randomUUID());
  const page = await api.readLibraryAssets(handle);
  expect(authorize).toHaveBeenCalledWith(['collection:read', 'subject:read']);
  const members = requests[1]!.url;
  expect(members.pathname).toBe('/v1/collections/' + dynamic + '/members');
  expect(JSON.parse(members.searchParams.get('filter')!)).toEqual({
    type: { in: ['rezics:CreativeAsset', 'rezics:AssetVersion', 'rezics:Package', 'rezics:PackageRelease'] },
  });
  if (page.status !== 'ready' || !page.next) throw new Error('Missing asset continuation.');
  expect(page.entries).toEqual([]);
  expect(page.next).not.toBe('private-position');
  const later = await api.readLibraryAssets(handle, page.next);
  expect(requests[3]!.url.searchParams.get('cursor')).toBe('private-position');
  if (later.status !== 'ready' || !later.next) throw new Error('Missing asset result.');
  expect(later.entries).toEqual([{ subjectId, type: version.type, title: 'Beacon' }]);
  expect(await api.readLibraryAssets(handle, later.next)).toEqual({ status: 'unavailable' });
  await expect(api.reviewLibraryAsset(handle, subjectId)).rejects.toThrow('Choose a saved version');
  expect(requests).toHaveLength(5);
});

test('a project receives exactly the reviewed file for the selected version, or no copy if its bytes change', async () => {
  const scratch = resolve(import.meta.dir, '../../.temp');
  await mkdir(scratch, { recursive: true });
  const root = await mkdtemp(join(scratch, 'project-'));
  try {
    const folder = join(root, 'source');
    const project = join(root, 'project');
    const path = join(folder, 'beacon.obj');
    await mkdir(folder);
    await mkdir(project);
    const model = 'v 0 0 0\n';
    await writeFile(path, model);
    const hash = createHash('sha256').update(model).digest('hex');
    const record = {
      ...version,
      revision: 3,
      release: 'fixture',
      context: PAGE_GLOBAL_CONTEXT,
      labels: { en: 'Beacon' },
      statements: {
        'schema:contentUrl': [
          {
            id: 'file',
            rank: 'normal',
            rezics: { release: 'fixture' },
            property: { id: 'schema:contentUrl', data_type: 'url' },
            value: { type: 'value', content: 'https://files.example.org/model.obj' },
            qualifiers: [{ property: { id: 'schema:sha256' }, value: { type: 'value', content: hash } }],
          },
        ],
      },
    };
    const review = () => [
      response({ subject: record }),
      response({ relations: [], next: null }),
      response({ subject: record }),
    ];
    const { api, context } = fixture(
      [],
      [response(everything), response({ members: [savedAsset], next: null }), ...review(), ...review(), ...review()],
    );
    context.pickAssetPath = async (kind) => (kind === 'file' ? path : project);
    const { handle } = await api.openLibrarySources(accountId, false, crypto.randomUUID());
    await api.readLibraryAssets(handle);
    const original = await api.reviewLibraryAsset(handle, subjectId);
    expect(original?.evidence).toBe('matched');
    await writeFile(path, 'v 1 1 1\n');
    await expect(api.addAssetToProject(handle, original!.ticket)).rejects.toThrow('Could not copy');
    expect(await readdir(project)).toEqual([]);
    await expect(api.reviewLibraryAsset(handle, subjectId)).rejects.toThrow('checksums');
    await writeFile(path, model);
    const confirmed = await api.reviewLibraryAsset(handle, subjectId);
    const output = await api.addAssetToProject(handle, confirmed!.ticket);
    if (!output) throw new Error('Missing project copy.');
    const snapshot = await readProject(await Bun.file(join(output, 'project.json')).json());
    expect(snapshot.local).toEqual([{ path: 'files/beacon.obj', size: model.length, sha256: hash }]);
    expect(await Bun.file(join(output, 'source.json')).json()).toMatchObject({
      subjectId,
      project: snapshot.sha256,
      match: { id: subjectId, revision: 3 },
    });
    expect(await Bun.file(join(output, 'files/beacon.obj')).text()).toBe(model);
    await expect(api.addAssetToProject(handle, confirmed!.ticket)).rejects.toThrow('Choose the local file again');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
