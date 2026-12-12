import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { loadRealmShelfPageWithOrigin } from '../src/community/realm-page-model';
import { interfaceRealmHome } from '../src/kernel/fake/realm-home-interface';
import { changePublication, type PublicationChange } from '../src/community/publication-controls';
import { loadSubjectPage } from '../src/features/pages/subject-page-load';
import { validatePageRealm } from '../src/features/pages/view-cursor';

const id = (value: number) => `01a1a000-0000-7000-8000-${String(value).padStart(12, '0')}`;
const realmId = id(2);
const subjectId = id(40);
function clientFor(handle: (request: Request) => Promise<Response> | Response) {
  return createKernelClient('https://kernel.example', {
    fetch: Object.assign(async (input: RequestInfo | URL, init?: RequestInit) => handle(new Request(input, init)), {
      preconnect: fetch.preconnect,
    }),
  });
}
function problem(status: number, code: string) {
  return Response.json(
    {
      code,
      status,
      title: code,
      type: `https://rezics.com/problems/${code}`,
      retryable: false,
      effect_status: 'not_applicable',
      request_id: crypto.randomUUID(),
    },
    { status },
  );
}

test('a Realm shelf keeps the reader and opaque cursor through sparse, populated and failed windows', async () => {
  const home = interfaceRealmHome(false, ['ja']);
  const { realmId } = home.realm;
  const item = home.publications.items[0]!;
  const cursor = 'works:/+?=&版';
  const calls: Request[] = [];
  let status = 200;
  const client = clientFor((request) => {
    calls.push(request);
    if (status === 409) return problem(status, 'stale_cursor');
    if (status === 404) return problem(status, 'not_found');
    if (status === 503) return problem(status, 'dependency_unavailable');
    if (new URL(request.url).searchParams.has('cursor')) return Response.json({ items: [item], next: null });
    return Response.json({ items: [], next: cursor });
  });
  const read = (after?: string) =>
    loadRealmShelfPageWithOrigin(
      client,
      new Request(`https://site.example/ja/realms/${realmId}?view=publications`, {
        headers: { authorization: 'Bearer unrelated-reader' },
      }),
      {},
      { realmId, credentialMode: 'anonymous', languages: ['ja'], ...(after ? { cursor: after } : {}) },
    );

  const readerOrigin = { kind: 'anonymous' };
  expect(await read()).toEqual({ readerOrigin, value: { kind: 'page', items: [], next: cursor, unavailable: 0 } });
  expect(calls).toHaveLength(1);
  expect(await read(cursor)).toMatchObject({
    readerOrigin,
    value: {
      kind: 'page',
      items: [{ id: item.summary.id, publicationId: item.publication.publicationId, cover: item.summary.cover }],
      next: null,
    },
  });
  for (const [code, kind] of [
    [404, 'denied'],
    [503, 'unavailable'],
    [409, 'stale'],
  ] as const) {
    status = code;
    expect(await read(cursor)).toEqual({ readerOrigin, value: { kind } });
  }
  expect(calls).toHaveLength(5);
  for (const [index, request] of calls.entries()) {
    const url = new URL(request.url);
    expect(url.pathname).toBe(`/v1/realms/${realmId}/publicationShelf`);
    expect(url.searchParams.getAll('cursor')).toEqual(index ? [cursor] : []);
    expect(url.searchParams.getAll('languages')).toEqual(['ja']);
    expect(request.headers.has('authorization')).toBe(false);
  }
});

test('publication commands preserve their target, revision and retry identity under current authority', async () => {
  const writes: { path: string; head: string | null; key: string | null; body: string }[] = [];
  let head = 50;
  let status = 201;
  let lostReply = false;
  const client = clientFor(async (request) => {
    const url = new URL(request.url);
    expect(request.headers.get('authorization')).toBe('Bearer curator');
    expect(request.method).toBe('POST');
    writes.push({
      path: url.pathname,
      head: request.headers.get('if-match'),
      key: request.headers.get('idempotency-key'),
      body: await request.text(),
    });
    if (lostReply) {
      lostReply = false;
      throw new Error('No response to the publication request');
    }
    if (status >= 400) return problem(status, status === 412 ? 'precondition_failed' : 'forbidden');
    return Response.json({ publication: { subjectId, publicationId: id(++head) } }, { status });
  });
  const publish: PublicationChange = { realmId, subjectId, action: 'publish', idempotencyKey: id(60) };
  expect(await changePublication(client, 'Bearer curator', publish)).toEqual({ kind: 'saved', head: id(51) });
  expect(writes[0]).toEqual({
    path: `/v1/realms/${realmId}/publications`,
    head: null,
    key: JSON.stringify(id(60)),
    body: JSON.stringify({ subjectId }),
  });
  const withdraw: PublicationChange = { ...publish, action: 'withdraw', expectedHead: id(51), idempotencyKey: id(61) };
  status = 200;
  expect(await changePublication(client, 'Bearer curator', withdraw)).toEqual({ kind: 'saved', head: id(52) });
  expect(writes.at(-1)).toMatchObject({
    path: `/v1/realms/${realmId}/publications/${subjectId}:withdraw`,
    head: JSON.stringify(id(51)),
  });
  status = 412;
  expect(await changePublication(client, 'Bearer curator', { ...withdraw, idempotencyKey: id(63) })).toEqual({
    kind: 'conflict',
    currentHead: null,
  });
  status = 200;
  expect(
    await changePublication(client, 'Bearer curator', {
      ...withdraw,
      action: 'reject',
      expectedHead: id(52),
      idempotencyKey: id(62),
    }),
  ).toEqual({ kind: 'saved', head: id(53) });
  expect(writes.at(-1)).toMatchObject({
    path: `/v1/realms/${realmId}/publications/${subjectId}:reject`,
    head: JSON.stringify(id(52)),
    key: JSON.stringify(id(62)),
  });
  const republish = { ...publish, expectedHead: id(53), idempotencyKey: id(64) };
  lostReply = true;
  expect(await changePublication(client, 'Bearer curator', republish)).toEqual({ kind: 'unavailable' });
  expect(await changePublication(client, 'Bearer curator', republish)).toEqual({ kind: 'saved', head: id(54) });
  expect(writes.at(-1)).toEqual(writes.at(-2));
  // A previously successful request remains subject to the command's current denial, even on replay.
  for (const denied of [401, 403, 404]) {
    status = denied;
    expect(await changePublication(client, 'Bearer curator', publish)).toEqual({ kind: 'denied' });
  }
  const before = writes.length;
  expect(await changePublication(client, null, publish)).toEqual({ kind: 'denied' });
  expect(await changePublication(client, 'Bearer curator', { ...publish, action: 'withdraw' })).toEqual({
    kind: 'invalid',
  });
  expect(writes.length).toBe(before);
});

test('a denied Realm Subject read keeps its reader and never retries in Global', async () => {
  const calls: { path: string; authorization: string | null; body: unknown }[] = [];
  const kernel = clientFor(async (request) => {
    calls.push({
      path: new URL(request.url).pathname,
      authorization: request.headers.get('authorization'),
      body: await request.json(),
    });
    return problem(404, 'not_found');
  });
  const selector = validatePageRealm(
    new URL(`https://site.example/ja/subjects/${subjectId}/book?realm=${realmId}`).searchParams.get('realm'),
  );
  expect(
    await loadSubjectPage(kernel, subjectId, undefined, 'ja', {
      realm: selector,
      authorization: 'Bearer current-reader',
    }),
  ).toEqual({ kind: 'missing' });
  expect(calls).toEqual([
    {
      path: '/v1/pages:read',
      authorization: 'Bearer current-reader',
      body: { target: { subject: subjectId, realm: realmId }, languages: ['ja'] },
    },
  ]);
});
