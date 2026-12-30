import { expect, mock, test } from 'bun:test';
import { createKernelClient, withPlatformClosedRecognition } from '@rezics/client';

mock.module('cloudflare:workers', () => ({ env: {} }));

const { readZonePage } = await import('../src/zones/read-page');
const { readZonePageForRoute, validateZonePageInput } = await import('../src/zones/zone-read');

const zoneId = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e11';
const subjectId = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e01';

test('Zone page input accepts exact Subject and supported view targets with bounded native cursors', () => {
  expect(
    validateZonePageInput({
      id: zoneId,
      locale: 'zh-Hant',
      target: { subject: subjectId, view: 'details' },
      cursor: 'next_cursor-1',
      credentialMode: 'session',
      expectedReader: 'reader',
    }),
  ).toEqual({
    id: zoneId,
    locale: 'zh-Hant',
    target: { subject: subjectId, view: 'details' },
    cursor: 'next_cursor-1',
    credentialMode: 'session',
    expectedReader: 'reader',
  });
  expect(validateZonePageInput({ id: zoneId, locale: 'en', target: { subject: subjectId } }).target).toEqual({
    subject: subjectId,
  });
  expect(validateZonePageInput({ id: zoneId, locale: 'en', target: { route: '' } }).target).toEqual({ route: '' });

  for (const invalid of [
    { target: { subject: subjectId, view: 'unknown' } },
    { target: { subject: subjectId, view: 'details', extra: true } },
    { target: { route: 'guide', view: 'details' } },
    { target: { subject: 'not-a-native-id' } },
    { unexpected: true },
    { expectedReader: 'reader' },
    { credentialMode: 'session', expectedReader: '' },
    { credentialMode: 'session', expectedReader: 'a'.repeat(129) },
    { locale: 'en-US' },
    { cursor: '!not-a-cursor!' },
    { cursor: 'a'.repeat(4865) },
  ])
    expect(() =>
      validateZonePageInput({
        id: zoneId,
        locale: 'en',
        target: { subject: subjectId },
        ...invalid,
      }),
    ).toThrow();
});

test('native Zone refusal stops before the common Global Subject read', async () => {
  const requests: string[] = [];
  const client = createKernelClient('https://kernel.example.test', {
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      requests.push(url.pathname);
      if (url.pathname === `/v1/zones/${zoneId}:readPage`) return Response.json({ code: 'not_found' }, { status: 404 });
      return Response.json({}, { status: 500 });
    }) as typeof fetch,
  });

  const outcome = await readZonePageForRoute(client as never, {
    id: zoneId,
    locale: 'en',
    target: { subject: subjectId, view: 'details' },
  });

  expect(outcome).toEqual({ kind: 'missing' });
  for (const target of [{ subject: subjectId }, { route: 'works' }]) {
    const revoked = await readZonePageForRoute(
      client,
      { id: zoneId, locale: 'en', target, cursor: 'page-2', credentialMode: 'session' },
      { kernelSession: 'stale' },
    );
    expect(revoked).toEqual({ kind: 'missing' });
  }
  expect(requests).toEqual([`/v1/zones/${zoneId}:readPage`]);
});

test('a closed native Zone Subject gate conceals both direct routes and leaves other failures intact', async () => {
  const requests: string[] = [];
  let code = 'platform_closed';
  const client = createKernelClient('https://kernel.example.test', {
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      requests.push(new URL(request.url).pathname);
      return Response.json({ code }, { status: 403, headers: { 'content-type': 'application/problem+json' } });
    }) as typeof fetch,
  });
  const wrapped = withPlatformClosedRecognition(client);
  expect(await readZonePageForRoute(wrapped, { id: zoneId, locale: 'en', target: { subject: subjectId } })).toEqual({
    kind: 'missing',
  });
  const details = { id: zoneId, locale: 'en', target: { subject: subjectId, view: 'details' as const } };
  expect(await readZonePageForRoute(client, details)).toEqual({ kind: 'missing' });
  expect(await readZonePageForRoute(wrapped, { id: zoneId, locale: 'en', target: { route: 'guide' } })).toEqual({
    kind: 'error',
  });
  code = 'grant_denied';
  expect(await readZonePageForRoute(wrapped, details)).toEqual({ kind: 'error' });
  expect(requests).toEqual(Array(4).fill(`/v1/zones/${zoneId}:readPage`));
});

test('malformed or cycling native continuations cannot become a retry cursor', async () => {
  const sent: (string | null)[] = [];
  const client = createKernelClient('https://kernel.example.test', {
    fetch: (async (input) => {
      const cursor = new URL(input instanceof Request ? input.url : String(input)).searchParams.get('cursor');
      sent.push(cursor);
      const next = cursor === 'opening' ? 'prepared' : cursor === 'prepared' ? 'opening' : 'bad/cursor';
      return Response.json({ next }, { status: 202 });
    }) as typeof fetch,
  });

  const request = { target: { route: '' } };
  expect(await readZonePage(client, zoneId, request)).toEqual({ kind: 'error' });
  expect(await readZonePage(client, zoneId, request, { cursor: 'opening' })).toEqual({ kind: 'error' });
  expect(sent).toEqual([null, 'opening', 'prepared']);
});

test('a stale continuation restarts under current authority without the expired cursor', async () => {
  const sent: string[] = [];
  const page = {
    profile: 'sha256:zone',
    template: { scope: 'route', key: '' },
    document: { root: { props: {} }, content: [] },
    reads: {},
    zone: {
      id: zoneId,
      revision: '1',
      labels: { en: 'Field Notes' },
      primaryLanguage: 'en',
      visibility: 'public',
      appearance: {},
      navigation: [],
    },
  };
  const client = createKernelClient('https://kernel.example.test', {
    fetch: (async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      sent.push(`${url.pathname}${url.search}`);
      if (url.searchParams.has('cursor'))
        return Response.json(
          {
            code: 'stale_cursor',
            status: 409,
            title: 'Stale Cursor',
            type: 'https://rezics.com/problems/stale_cursor',
          },
          { status: 409, headers: { 'content-type': 'application/problem+json' } },
        );
      return Response.json(page);
    }) as typeof fetch,
  });

  const outcome = await readZonePage(client as never, zoneId, { target: { route: '' } }, { cursor: 'expired-token' });
  expect(sent).toEqual([`/v1/zones/${zoneId}:readPage?cursor=expired-token`, `/v1/zones/${zoneId}:readPage`]);
  expect(outcome).toEqual({ kind: 'page', page, cursorRestarted: true });
  expect(await readZonePage(client, zoneId, { target: { route: '' } })).toEqual({ kind: 'page', page });
  sent.length = 0;
  expect(await readZonePageForRoute(client, { id: zoneId, locale: 'en', target: { subject: subjectId } })).toEqual({
    kind: 'error',
  });
  expect(sent).toEqual([`/v1/zones/${zoneId}:readPage`]);
});

test('Zone member pages retain the exact recorded subject and related facts across both views', async () => {
  const { createStoryRecordedKernelFetch } = await import('../src/kernel/fake');
  const { default: kokoro } = await import('../src/kernel/recorded/zone-subject-page.json');
  const { default: littlePrince } = await import('../src/kernel/recorded/subject-page.json');
  const { default: littlePrinceZhHans } = await import('../src/kernel/recorded/subject-page-zh-Hans.json');
  const read = createStoryRecordedKernelFetch();
  for (const [page, language] of [
    [kokoro, 'en'],
    [littlePrince, 'en'],
    [littlePrinceZhHans, 'zh-Hans'],
  ] as const) {
    for (const view of ['overview', 'details']) {
      const response = await read(`http://kernel.local/v1/zones/${zoneId}:readPage`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ target: { subject: page.subject, view }, languages: [language] }),
      });
      expect(response.status).toBe(200);
      const result = await response.json();
      expect(result.subject).toBe(page.subject);
      expect(result.reads).toEqual(page.reads);
      expect(result.views).toEqual(['overview', 'details']);
    }
  }
});

test('Book selection travels in the route body on preparation and restart and cannot supply extra authority', async () => {
  const selection = {
    tabs: { shelf: 'fiction' },
    filters: [{ node: 'fiction', property: 'schema:genre' as const, scheme: zoneId, concept: subjectId }],
  };
  const input = { id: zoneId, locale: 'zh-Hant', target: { route: 'works' }, selection, cursor: 'expired' };
  expect(validateZonePageInput(input)).toEqual(input);
  for (const invalid of [
    { target: { subject: subjectId } },
    { cursorRestarted: true },
    { selection: { ...selection, viewer: subjectId } },
    { selection: { filters: [{ ...selection.filters[0], source: zoneId }] } },
    { selection: { tabs: { shelf: '../fiction' } } },
    { selection: { filters: [{ ...selection.filters[0], concept: 'label' }] } },
  ])
    expect(() => validateZonePageInput({ ...input, ...invalid })).toThrow();
  const sent: unknown[] = [];
  const client = createKernelClient('https://kernel.example.test', {
    fetch: (async (resource, init) => {
      const request = new Request(resource, init);
      const cursor = new URL(request.url).searchParams.get('cursor');
      sent.push([cursor, await request.json()]);
      if (cursor === 'expired') return Response.json({ code: 'stale_cursor' }, { status: 409 });
      if (!cursor) return Response.json({ next: 'preparation-2' }, { status: 202 });
      return Response.json({ code: 'semantic_not_ready' }, { status: 503, headers: { 'retry-after': '3' } });
    }) as typeof fetch,
  });
  expect(await readZonePageForRoute(client, input)).toEqual({
    kind: 'unavailable',
    retryCursor: 'preparation-2',
    retryAfter: '3',
    cursorRestarted: true,
  });
  const body = { target: input.target, languages: [input.locale], selection };
  expect(sent).toEqual([
    ['expired', body],
    [null, body],
    ['preparation-2', body],
  ]);
  sent.length = 0;
  expect(await readZonePageForRoute(client, input, { followContinuations: false })).toEqual({
    kind: 'preparing',
    cursor: 'preparation-2',
    retryAfter: '1',
    cursorRestarted: true,
  });
  expect(sent).toEqual([
    ['expired', body],
    [null, body],
  ]);
});
