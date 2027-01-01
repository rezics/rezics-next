import { expect, mock, test } from 'bun:test';
import { safeParse } from 'valibot';
import { createKernelClient } from '@rezics/client';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  hostedCheckpointHref,
  hostedProgressSourceSchema,
  presentHostedCheckpoints,
  readHostedCheckpointPage,
  type HostedCheckpointPage,
  type HostedCheckpointTransport,
} from '../src/library/continue/hosted-checkpoint-source';
import { compareHostedCheckpoint } from '../src/library/continue/hosted-checkpoint-update';
import { hostedBookHref } from '../src/books/reader/address';
import { HostedCheckpointBooksView } from '../src/library/continue/hosted-checkpoint-books';
import { m } from '../src/paraglide/messages.js';
import type { SessionEnv } from '../src/session/client';
import type { SessionStore } from '../src/session/store';

mock.module('cloudflare:workers', () => ({ env: {} }));
const { loadHostedCheckpointState } = await import('../src/library/continue/hosted-checkpoint-read');
const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
const row = (n: number): HostedCheckpointPage['items'][number] => ({
  subjectId: id(n),
  revision: '2',
  activityAt: '2026-11-12T10:00:00.123456Z',
  address: {
    catalogueId: id(100 + n),
    publicationRevisionId: id(200 + n),
    occurrenceId: id(300 + n),
    targetPostId: id(600 + n),
    targetRevisionId: id(400 + n),
    targetSha256: 'a'.repeat(64),
    documentPosition: null,
  },
  metadata: {
    availability: 'available',
    occurrenceId: id(300 + n),
    parentId: null,
    position: n,
    kind: 'chapter',
    title: `Saved chapter ${n}`,
    target: { threadId: id(500 + n), postId: id(600 + n), revisionId: id(400 + n), sha256: 'a'.repeat(64) },
  },
});
const client = createKernelClient('https://kernel.test');
const signal = () => new AbortController().signal;

test('a saved canonical translation only offers a pinned, freshly disclosed successor', async () => {
  const record = row(1);
  const { address, metadata, revision, subjectId } = record;
  if (metadata.availability !== 'available') throw new Error('missing chapter');
  const saved = {
    state: 'saved',
    address: { ...address, documentPosition: { blockId: 'private-anchor', offset: 4 } },
    revision,
    subjectId,
    resume: { availability: 'available', canonicalLanguage: 'fr', title: metadata.title, targetPostId: id(601) },
  } as const;
  const release = {
    catalogueId: address.catalogueId,
    kind: 'publication',
    revisionId: id(701),
    sourceRevisionId: id(702),
  } as const;
  const here = { ...metadata, selectedLanguage: 'fr' };
  const following = { ...here, occurrenceId: id(302), title: 'The next chapter', parentId: id(808) };
  let priorEnd = true;
  let requests = 0;
  let withdrawn = false;
  const api: Parameters<typeof compareHostedCheckpoint>[0] = {
    async metadata(_book, _occurrence, query) {
      requests++;
      expect(query.language).toBe('fr');
      return { state: 'ready', value: { ...release, occurrence: here } };
    },
    async navigate(_book, _occurrence, query) {
      expect(query).toMatchObject({ language: 'fr', direction: 'next', limit: '1' });
      if (query.revisionId === address.publicationRevisionId) {
        return {
          state: 'ready',
          value: { ...release, revisionId: query.revisionId, items: [], nextCursor: priorEnd ? null : 'sparse' },
        };
      }
      expect(query.revisionId).toBe(release.revisionId);
      return { state: 'ready', value: { ...release, items: [following], nextCursor: null } };
    },
    async catalogue() {
      return { state: 'ready', value: withdrawn ? { ...release, revisionId: id(703) } : release };
    },
  };
  const compare = () => compareHostedCheckpoint(api, saved, revision, 'en');
  expect(await compareHostedCheckpoint(api, saved, '3', 'en')).toEqual({ state: 'stale' });
  expect(
    await compareHostedCheckpoint(api, { ...saved, resume: { availability: 'unavailable' } }, revision, 'en'),
  ).toEqual({ state: 'denied' });
  expect(requests).toBe(0);

  const update = await compare();
  if (update.state !== 'ready' || update.next.state !== 'available') throw new Error('expected successor');
  expect(update.chapter.state).toBe('same');
  expect(update.next.change).toBe('appended');
  const target = new URL(update.next.href, 'https://site.test');
  expect(target.searchParams.get('subject')).toBe(subjectId);
  expect(target.searchParams.get('release')).toBe(release.revisionId);
  expect(target.searchParams.get('occurrence')).toBe(following.occurrenceId);
  expect(target.searchParams.get('returnParent')).toBe(following.parentId);
  expect(target.searchParams.get('bodyLanguage')).toBe('fr');
  expect(JSON.stringify(update)).not.toContain('private-anchor');
  priorEnd = false;
  expect(await compare()).toMatchObject({ next: { state: 'available', change: null } });
  following.selectedLanguage = 'en';
  expect(await compare()).toMatchObject({ next: { state: 'unavailable' } });
  here.selectedLanguage = 'en';
  expect(await compare()).toEqual({ state: 'language' });
  here.selectedLanguage = 'fr';
  withdrawn = true;
  expect(await compare()).toEqual({ state: 'changed' });
});

test('native order, repeated Books, withheld rows and sparse continuation survive one-page receiving', () => {
  const hidden = { ...row(2), metadata: { availability: 'unavailable', occurrenceId: id(302), kind: 'unknown' } };
  const result = presentHostedCheckpoints({ items: [row(3), hidden, row(1), row(3)], nextCursor: 'opaque+/next==' });
  expect(result.state).toBe('loaded');
  if (result.state !== 'loaded') throw new Error('expected native page');
  expect(result.items.map((item) => (item.availability === 'available' ? item.subjectId : null))).toEqual([
    id(3),
    null,
    id(1),
    id(3),
  ]);
  expect(result.items[1]).toEqual({ availability: 'unavailable' });
  expect(result.nextCursor).toBe('opaque+/next==');
  expect(presentHostedCheckpoints({ items: [], nextCursor: 'sparse-next' })).toEqual({
    state: 'loaded',
    items: [],
    nextCursor: 'sparse-next',
  });
});

test('exact resume retains the saved publication, occurrence, catalogue, Subject and locale', () => {
  const result = presentHostedCheckpoints({ items: [row(1)], nextCursor: null });
  if (result.state !== 'loaded' || result.items[0]?.availability !== 'available')
    throw new Error('expected available chapter');
  const url = new URL(hostedCheckpointHref(result.items[0], 'zh-Hant', hostedBookHref), 'https://site.test');
  expect(url.pathname).toBe(`/zh-Hant/books/${id(101)}/read`);
  expect([...url.searchParams]).toEqual([
    ['subject', id(1)],
    ['release', id(201)],
    ['occurrence', id(301)],
    ['bodyPost', id(601)],
    ['bodyRevision', id(401)],
    ['bodySha256', 'a'.repeat(64)],
    ['view', 'chapter'],
  ]);
});

test('original checkpoints and Progress retain one exact manuscript source, without a Post or position in the link', () => {
  const post = row(1);
  if (post.metadata.availability !== 'available') throw new Error('Expected available Post');
  const source = {
    catalogueId: id(101),
    publicationRevisionId: id(201),
    occurrenceId: id(301),
    bodyLanguage: 'fr',
    targetDocumentId: id(601),
    targetRevisionId: id(401),
    targetSha256: 'a'.repeat(64),
  };
  const target = { catalogueId: id(101), documentId: id(601), revisionId: id(401), sha256: 'a'.repeat(64) };
  const address = { ...source, documentPosition: { blockId: 'paragraph', offset: 7 } };
  const metadata = { ...post.metadata, bodyLanguage: 'fr', target };
  const original = { ...post, address, metadata } satisfies HostedCheckpointPage['items'][number];
  const receive = (item: unknown) => presentHostedCheckpoints({ items: [item], nextCursor: null });
  const result = receive(original);
  if (result.state !== 'loaded' || result.items[0]?.availability !== 'available') throw new Error('Expected chapter');
  const item = result.items[0];
  expect(item).toEqual({
    ...source,
    subjectId: id(1),
    revision: '2',
    availability: 'available',
    title: metadata.title,
    activityAt: original.activityAt,
    hasSavedPosition: true,
  });
  const href = new URL(hostedCheckpointHref(item, 'fr', hostedBookHref), 'https://site.test');
  expect(href.pathname).toBe(`/fr/books/${source.catalogueId}/read`);
  expect(Object.fromEntries(href.searchParams)).toEqual({
    subject: id(1),
    release: id(201),
    occurrence: id(301),
    view: 'chapter',
    bodyLanguage: 'fr',
    bodyDocument: id(601),
    bodyRevision: id(401),
    bodySha256: target.sha256,
  });
  expect(
    receive({ ...original, metadata: { availability: 'unavailable', occurrenceId: id(301), kind: 'chapter' } }),
  ).toEqual({
    state: 'loaded',
    items: [{ availability: 'unavailable' }],
    nextCursor: null,
  });

  expect(safeParse(hostedProgressSourceSchema, source).success).toBe(true);
  expect(safeParse(hostedProgressSourceSchema, address).success).toBe(false);
  const { targetDocumentId, ...incomplete } = source;
  for (const invalid of [
    incomplete,
    { ...source, targetPostId: targetDocumentId },
    { ...source, targetDocumentId: source.catalogueId },
    { ...source, targetSha256: '' },
    { ...source, targetRevisionId: undefined },
  ]) {
    expect(safeParse(hostedProgressSourceSchema, invalid).success).toBe(false);
    expect(receive({ ...original, address: { ...invalid, documentPosition: null } })).toEqual({ state: 'unavailable' });
  }
  for (const mismatch of [
    post.metadata.target,
    { ...target, postId: target.documentId, threadId: id(501) },
    { ...target, catalogueId: id(102) },
    { ...target, documentId: id(602) },
    { ...target, revisionId: id(402) },
    { ...target, sha256: 'b'.repeat(64) },
  ]) {
    expect(receive({ ...original, metadata: { ...metadata, target: mismatch } })).toEqual({ state: 'unavailable' });
  }
  expect(receive({ ...post, metadata: { ...post.metadata, target } })).toEqual({ state: 'unavailable' });
});

test('a saved language keeps the exact full body key and refuses metadata for another language', () => {
  const original = row(1);
  const selected = {
    ...original,
    address: { ...original.address, bodyLanguage: 'zh-Hant' },
    metadata: { ...original.metadata, bodyLanguage: 'zh-Hant' },
  };
  const resolved = presentHostedCheckpoints({
    items: [{ ...original, metadata: selected.metadata }],
    nextCursor: null,
  });
  if (resolved.state !== 'loaded' || resolved.items[0]?.availability !== 'available')
    throw new Error('Expected chapter');
  expect(resolved.items[0].resolvedLanguage).toBe('zh-Hant');
  expect(hostedCheckpointHref(resolved.items[0], 'en', hostedBookHref)).not.toContain('bodyLanguage');
  const result = presentHostedCheckpoints({ items: [selected], nextCursor: null });
  if (result.state !== 'loaded' || result.items[0]?.availability !== 'available') throw new Error('Expected chapter');
  const href = new URL(hostedCheckpointHref(result.items[0], 'en', hostedBookHref), 'https://site.test');
  expect(href.searchParams.get('bodyLanguage')).toBe('zh-Hant');
  expect(href.searchParams.get('bodyPost')).toBe(id(601));
  expect(href.searchParams.get('bodyRevision')).toBe(id(401));
  expect(href.searchParams.get('bodySha256')).toBe('a'.repeat(64));
  expect(presentHostedCheckpoints({ items: [{ ...selected, metadata: original.metadata }], nextCursor: null })).toEqual(
    {
      state: 'unavailable',
    },
  );
  for (const bodyLanguage of ['zh-hant', 'en_US', '', 'x'.repeat(64)])
    expect(
      presentHostedCheckpoints({
        items: [{ ...selected, address: { ...selected.address, bodyLanguage } }],
        nextCursor: null,
      }),
    ).toEqual({ state: 'unavailable' });
});

test('external response defects cannot disclose a title for a different exact target or masquerade as empty', () => {
  const available = row(1);
  if (available.metadata.availability !== 'available') throw new Error('fixture');
  for (const value of [
    {},
    { items: [], nextCursor: '' },
    { items: [], nextCursor: 'x'.repeat(4097) },
    { items: Array.from({ length: 21 }, () => available), nextCursor: null },
    { items: [{ ...available, metadata: { ...available.metadata, occurrenceId: id(999) } }], nextCursor: null },
    {
      items: [
        {
          ...available,
          metadata: { ...available.metadata, target: { ...available.metadata.target, revisionId: id(999) } },
        },
      ],
      nextCursor: null,
    },
    {
      items: [
        {
          ...available,
          metadata: { availability: 'unavailable', occurrenceId: id(301), kind: 'unknown', title: 'Withheld title' },
        },
      ],
      nextCursor: null,
    },
  ])
    expect(presentHostedCheckpoints(value)).toEqual({ state: 'unavailable' });
});

test('one bounded native read forwards the opaque cursor and private transport policy unchanged', async () => {
  let reads = 0;
  const transport: HostedCheckpointTransport = async (received, options) => {
    reads++;
    expect(received).toBe(client);
    expect(options).toEqual({
      query: { limit: 20, cursor: 'opaque+/cursor==' },
      headers: { authorization: 'Bearer owner' },
      fetch: { signal: currentSignal, cache: 'no-store', redirect: 'manual' },
    });
    return { status: 200, error: null, data: { items: [row(1)], nextCursor: null } };
  };
  const currentSignal = signal();
  expect(
    (await readHostedCheckpointPage(client, 'Bearer owner', { cursor: 'opaque+/cursor==' }, currentSignal, transport))
      .state,
  ).toBe('loaded');
  expect(reads).toBe(1);
});

test('the default generated Client reads one private checkpoint page with the exact opaque cursor', async () => {
  const calls: Request[] = [];
  const currentSignal = signal();
  const page: HostedCheckpointPage = { items: [row(1)], nextCursor: 'opaque+/next==' };
  const client = createKernelClient('https://kernel.test', {
    fetch: (async (input, init) => {
      calls.push(new Request(input, init));
      expect(init?.signal).toBe(currentSignal);
      return Response.json(page);
    }) as typeof fetch,
  });
  const result = await readHostedCheckpointPage(client, 'Bearer owner', { cursor: 'opaque+/cursor==' }, currentSignal);
  expect(result).toEqual(presentHostedCheckpoints(page));
  expect(calls).toHaveLength(1);
  const request = calls[0]!;
  const url = new URL(request.url);
  expect(request.method).toBe('GET');
  expect(url.origin).toBe('https://kernel.test');
  expect(url.pathname).toBe('/v1/libraryHostedReading/checkpoints');
  expect([...url.searchParams]).toEqual([
    ['limit', '20'],
    ['cursor', 'opaque+/cursor=='],
  ]);
  expect(request.headers.get('authorization')).toBe('Bearer owner');
  expect(request.cache).toBe('no-store');
  expect(request.redirect).toBe('manual');
});

test('successful empty, sign-out, denied, stale and unavailable responses remain distinct', async () => {
  for (const [status, state] of [
    [200, 'loaded'],
    [401, 'signed-out'],
    [403, 'denied'],
    [400, 'stale'],
    [409, 'stale'],
    [503, 'unavailable'],
  ] as const) {
    const result = await readHostedCheckpointPage(client, 'Bearer owner', {}, signal(), async () => ({
      status,
      error: null,
      data: { items: [], nextCursor: null },
    }));
    expect(result.state).toBe(state);
  }
  await expect(
    readHostedCheckpointPage(client, 'Bearer owner', {}, signal(), async () => {
      throw new Error('unexpected defect');
    }),
  ).rejects.toThrow('unexpected defect');
});

function privateRequest() {
  const stub = {
    credentialIfFresh: async () => ({
      status: 'active',
      subject: id(1),
      accessToken: 'fresh-token',
      csrfToken: 'test-csrf',
    }),
  };
  const env = {
    AUTH_ISSUER: 'https://auth.test',
    API_RESOURCE: 'https://kernel.test',
    WEBSITE_SCOPES: 'openid',
    WEBSITE_CLIENT_ID: 'web',
    WEBSITE_CLIENT_KEY: 'test-key',
    SITE_ORIGINS: 'https://site.test',
    SESSIONS: {
      idFromName: (name: string) => name,
      get: () => stub,
    } as unknown as DurableObjectNamespace<SessionStore>,
  } as Partial<SessionEnv>;
  const request = () =>
    new Request('https://site.test/en/library/continue', {
      headers: { cookie: `__Host-rezics_session=${'c'.repeat(43)}` },
    });
  return { request, env };
}

test('prepared viewer mismatch and sign-out stop before connecting; admitted reads use the fresh credential', async () => {
  const { request, env } = privateRequest();
  let connections = 0;
  const connect = (authorization: string) => {
    connections++;
    expect(authorization).toBe('Bearer fresh-token');
    return client;
  };
  expect(
    await loadHostedCheckpointState(new Request('https://site.test'), env, { viewer: id(1), locale: 'en' }, connect),
  ).toEqual({ state: 'signed-out' });
  expect(await loadHostedCheckpointState(request(), env, { viewer: id(2), locale: 'en' }, connect)).toEqual({
    state: 'denied',
  });
  expect(connections).toBe(0);
  expect(
    await loadHostedCheckpointState(request(), env, { viewer: id(1), locale: 'en' }, connect, async () => ({
      status: 200,
      error: null,
      data: { items: [], nextCursor: null },
    })),
  ).toEqual({ state: 'loaded', items: [], nextCursor: null });
  expect(connections).toBe(1);
});

test('the Library omits exhausted previews but keeps sparse saved chapters reachable through Continue', () => {
  const preview = (nextCursor: string | null) =>
    renderToStaticMarkup(
      <HostedCheckpointBooksView
        preview
        locale="en"
        bookHref={hostedBookHref}
        snapshot={{
          result: { state: 'loaded', items: [], nextCursor },
          busy: false,
          cursor: null,
          previous: false,
          first: false,
        }}
      />,
    );
  expect(preview(null)).toBe('');
  const sparse = preview('sparse-next');
  expect(sparse).toContain('href="/en/library/continue"');
  expect(sparse).not.toContain('sparse-next');
});

test('compact presentation lists disclosed chapter titles and keeps withheld targets without open actions', () => {
  const result = presentHostedCheckpoints({
    items: [{ ...row(2), metadata: { availability: 'unavailable', occurrenceId: id(302), kind: 'unknown' } }],
    nextCursor: null,
  });
  const html = renderToStaticMarkup(
    <HostedCheckpointBooksView
      locale="en"
      bookHref={hostedBookHref}
      snapshot={{ result, busy: false, cursor: null, previous: false, first: false }}
    />,
  );
  expect(html).toContain(m.book_reader_checkpoint_withheld({}, { locale: 'en' }));
  expect(html).not.toContain('<a ');
  expect(html).not.toContain(id(102));
  const available = presentHostedCheckpoints({ items: [row(1)], nextCursor: null });
  const visible = renderToStaticMarkup(
    <HostedCheckpointBooksView
      locale="en"
      bookHref={hostedBookHref}
      snapshot={{ result: available, busy: false, cursor: null, previous: false, first: false }}
    />,
  );
  expect(visible).toContain('Saved chapter 1');
  expect(visible).toContain(`release=${id(201)}`);
  expect(visible).toContain(`occurrence=${id(301)}`);
  expect(visible).toContain('start=chapter');
  const sparse = renderToStaticMarkup(
    <HostedCheckpointBooksView
      locale="en"
      bookHref={hostedBookHref}
      snapshot={{
        result: { state: 'loaded', items: [], nextCursor: 'sparse-next' },
        busy: false,
        cursor: null,
        previous: false,
        first: false,
      }}
      actions={{ next() {}, previous() {}, first() {}, retry() {}, refresh() {} }}
    />,
  );
  expect(sparse).toContain(m.library_hosted_empty_page({}, { locale: 'en' }));
  expect(sparse).not.toContain(m.library_hosted_empty({}, { locale: 'en' }));
  expect(sparse).toContain(m.library_next_page({}, { locale: 'en' }));
  for (const state of ['loading', 'signed-out', 'denied', 'stale', 'unavailable'] as const) {
    const failure = renderToStaticMarkup(
      <HostedCheckpointBooksView
        locale="en"
        bookHref={hostedBookHref}
        snapshot={{ result: { state }, busy: state === 'loading', cursor: null, previous: false, first: false }}
      />,
    );
    expect(failure).not.toContain('Saved chapter 1');
    expect(failure).not.toContain(m.library_hosted_empty({}, { locale: 'en' }));
    expect(failure).not.toContain('<a ');
  }
});

test('one private batch labels only disclosed works, and an absent or redirected label cannot replace the chapter', async () => {
  const { request, env } = privateRequest();
  const requests: Request[] = [];
  const earlier = row(1);
  const hidden = { ...row(2), metadata: { availability: 'unavailable', kind: 'unknown', occurrenceId: id(302) } };
  const page = { items: [earlier, hidden, row(3)], nextCursor: 'next' };
  const data = { viewer: id(1), locale: 'en', preview: true } as const;
  const owner = createKernelClient('https://kernel.test', {
    fetch: (async (input, init) => {
      const received = new Request(input, init);
      requests.push(received);
      if (new URL(received.url).pathname.endsWith('/checkpoints')) return Response.json(page);
      return Response.json({
        previews: [
          { original: id(3), summary: { id: id(4), label: { value: 'Different edition', language: 'en' } } },
          { original: id(2), summary: { id: id(2), label: { value: 'Private title', language: 'en' } } },
          { original: id(1), summary: { id: id(1), label: { value: 'Northbound', language: 'en' } } },
        ],
      });
    }) as typeof fetch,
  });
  const result = await loadHostedCheckpointState(request(), env, data, () => owner);
  expect(requests).toHaveLength(2);
  expect(new URL(requests[0]!.url).searchParams.get('limit')).toBe('3');
  const batch = requests[1]!;
  expect(batch.headers.get('authorization')).toBe('Bearer fresh-token');
  expect(new URL(batch.url).pathname).toBe('/v1/subjects/previews');
  expect(new URL(batch.url).searchParams.get('ids')).toBe([id(1), id(3)].join(','));
  const expected = presentHostedCheckpoints(page);
  if (expected.state !== 'loaded' || expected.items[0]?.availability !== 'available')
    throw new Error('Expected a chapter');
  expected.items[0].work = { value: 'Northbound', language: 'en' };
  expect(result).toEqual(expected);
});
