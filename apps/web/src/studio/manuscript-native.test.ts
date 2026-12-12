import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { fromPlainText } from '@rezics/document';
import { editionDocumentDigest } from '../content-editions/edition-model';
import { createManuscriptNative } from './manuscript-native';

const id = (n: number) => `00000000-0000-8000-8000-00100000000${n}`;
const expectedViewer = { accountId: id(1), authnEpoch: 4 };
const catalogueId = id(2);
const documentId = id(3);
const revisionId = id(4);
const expectedRevisionId = id(5);
const address = { expectedViewer, catalogueId, documentId };
const body = {
  title: 'Rain',
  body: fromPlainText('After the storm.'),
  licence: 'LicenseRef-rezics-terms',
  subjectIds: [id(6)],
};
const sha256 = await editionDocumentDigest(body.body);
const receipt = { catalogueId, documentId, revisionId, sha256 };
const opening = { ...receipt, documentId: catalogueId };
const view = {
  ...receipt,
  ...body,
  authorId: expectedViewer.accountId,
  visibility: 'draft' as const,
  headRevisionId: revisionId,
};
const item = { ...receipt, title: body.title, updatedAt: '2026-10-30T12:34:55.123456Z' };
const revise = { ...address, expectedRevisionId, body, idempotencyKey: crypto.randomUUID() };
const visibility = {
  expectedViewer,
  catalogueId,
  expectedRevisionId,
  visibility: 'published',
  idempotencyKey: crypto.randomUUID(),
} as const;
const signal = new AbortController().signal;
const root = '/v1/manuscripts';
const documents = `${root}/${catalogueId}/documents`;
const selected = `${documents}/${documentId}`;
const json = (data: unknown, status = 200) => Response.json(data, { status });
const current = (data: unknown) => Response.json(data, { headers: { etag: JSON.stringify(revisionId) } });

function transport(...responses: (Response | null)[]) {
  const calls: Request[] = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: Object.assign(
      async (...args: Parameters<typeof fetch>) => {
        const request = new Request(...args);
        calls.push(request);
        const reply = responses.shift();
        if (!reply) throw new TypeError('Connection lost after write');
        return reply;
      },
      { preconnect: () => {} },
    ),
  });
  return { calls, native: createManuscriptNative(client, expectedViewer, 'en') };
}

test('creating, editing and making an opening public each issue one independent guarded command', async () => {
  const { calls, native } = transport(json(opening, 201), json(receipt, 201), json(receipt), json(opening));
  const start = { expectedViewer, body, idempotencyKey: crypto.randomUUID() };
  const chapter = { ...start, catalogueId, idempotencyKey: crypto.randomUUID() };
  expect(await native.createBook(start, signal)).toEqual({ ok: true, value: opening });
  expect(await native.createDocument(chapter, signal)).toEqual({ ok: true, value: receipt });
  expect(await native.reviseDocument(revise, signal)).toEqual({ ok: true, value: receipt });
  expect(await native.setVisibility(visibility, signal)).toEqual({ ok: true, value: opening });
  expect(calls.map((request) => [request.method, new URL(request.url).pathname])).toEqual([
    ['POST', root],
    ['POST', documents],
    ['PUT', selected],
    ['PUT', `${root}/${catalogueId}/visibility`],
  ]);
  expect(calls.map((request) => request.headers.get('idempotency-key'))).toEqual(
    [start, chapter, revise, visibility].map((input) => JSON.stringify(input.idempotencyKey)),
  );
  for (const request of calls) {
    expect(request.cache).toBe('no-store');
    expect(request.redirect).toBe('manual');
    expect(request.headers.get('if-match')).toBe(request.method === 'PUT' ? JSON.stringify(expectedRevisionId) : null);
    expect(await request.json()).toEqual(request.url.endsWith('/visibility') ? { visibility: 'published' } : body);
  }
});

test('lost acknowledgement retries the identical save, while stale heads and denied media fail definitively', async () => {
  const { calls, native } = transport(null, json(receipt), json({}, 412), json({}, 409), json({}, 422), json({}, 403));
  expect(await native.reviseDocument(revise, signal)).toMatchObject({ ok: false, error: { kind: 'uncertain' } });
  expect(await native.reviseDocument(revise, signal)).toEqual({ ok: true, value: receipt });
  const [first, retry] = calls;
  expect(retry!.url).toBe(first!.url);
  expect(retry!.headers.get('idempotency-key')).toBe(first!.headers.get('idempotency-key'));
  expect(retry!.headers.get('if-match')).toBe(first!.headers.get('if-match'));
  expect(await retry!.text()).toBe(await first!.text());
  for (const kind of ['stale', 'invalid', 'invalid', 'denied']) {
    expect(await native.reviseDocument(revise, signal)).toMatchObject({ ok: false, error: { kind } });
  }
  expect(calls).toHaveLength(6);
});

test('an unrelated receipt, changed bytes or an unadvanced visibility revision cannot confirm a write', async () => {
  const { native } = transport(
    json(opening, 201),
    json({ ...receipt, catalogueId: id(7) }),
    json({ ...receipt, sha256: '0'.repeat(64) }),
    json({ ...opening, revisionId: expectedRevisionId }),
    json({ ...opening, title: 'extra' }),
  );
  const unknown = { ok: false, error: { kind: 'uncertain' } };
  expect(
    await native.createDocument({ expectedViewer, catalogueId, body, idempotencyKey: crypto.randomUUID() }, signal),
  ).toMatchObject(unknown);
  expect(await native.reviseDocument(revise, signal)).toMatchObject(unknown);
  expect(await native.reviseDocument(revise, signal)).toMatchObject(unknown);
  expect(await native.setVisibility(visibility, signal)).toMatchObject(unknown);
  expect(await native.setVisibility(visibility, signal)).toMatchObject(unknown);
});

test('head reads require a strong validator and history can select an older exact revision', async () => {
  const history = { ...view, headRevisionId: expectedRevisionId };
  const { calls, native } = transport(current(view), json(history), json(view), current(history), json(view));
  expect(await native.readDocument(address, signal)).toEqual({ ok: true, value: view });
  expect(await native.readDocument({ ...address, revisionId }, signal)).toEqual({ ok: true, value: history });
  expect(new URL(calls[0]!.url).pathname).toBe(selected);
  expect(new URL(calls[0]!.url).search).toBe('');
  expect(new URL(calls[1]!.url).searchParams.get('revisionId')).toBe(revisionId);
  const refused = { ok: false, error: { kind: 'unavailable' } };
  expect(await native.readDocument(address, signal)).toMatchObject(refused);
  expect(await native.readDocument(address, signal)).toMatchObject(refused);
  expect(await native.readDocument({ ...address, revisionId: expectedRevisionId }, signal)).toMatchObject(refused);
});

test('author-private reads withhold foreign, corrupted, redacted and mixed-source documents', async () => {
  for (const response of [
    current({ ...view, authorId: id(7) }),
    current({ ...view, documentId: id(7) }),
    current({ ...view, catalogueId: id(7) }),
    current({ ...view, visibility: 'published' }),
    current({ ...view, sha256: '0'.repeat(64) }),
    current({ ...view, postId: id(8) }),
    json(view, 404),
  ]) {
    const { native } = transport(response);
    const result = await native.readDocument(address, signal);
    expect(result).toMatchObject({ ok: false, error: { kind: 'unavailable' } });
    expect(JSON.stringify(result)).not.toContain(body.title);
    expect(result).not.toHaveProperty('value');
  }
});

test('sparse pages preserve cursors, chapter lists exclude openings and history stays on one document', async () => {
  const cursor = 'opaque+/=';
  const sparse = { items: [], nextCursor: cursor };
  const page = { items: [item], nextCursor: null };
  const wrong = { items: [{ ...item, documentId: catalogueId }], nextCursor: null };
  const { calls, native } = transport(
    json(sparse),
    json(page),
    json(page),
    json(wrong),
    json(wrong),
    json(sparse),
    json({ ...page, items: [item, item] }),
  );
  const first = { catalogueId, expectedViewer, cursor: null };
  expect(await native.listDocuments(first, signal)).toEqual({ ok: true, value: sparse });
  expect(await native.listDocuments({ ...first, cursor }, signal)).toEqual({ ok: true, value: page });
  expect(await native.listRevisions({ ...address, cursor }, signal)).toEqual({ ok: true, value: page });
  expect(calls.map((r) => new URL(r.url).pathname)).toEqual([documents, documents, `${selected}/revisions`]);
  expect(calls.map((r) => new URL(r.url).searchParams.get('cursor'))).toEqual([null, cursor, cursor]);
  expect(calls.every((r) => new URL(r.url).searchParams.get('limit') === '20')).toBe(true);
  const refused = { ok: false, error: { kind: 'unavailable' } };
  expect(await native.listDocuments(first, signal)).toMatchObject(refused);
  expect(await native.listRevisions({ ...address, cursor }, signal)).toMatchObject(refused);
  expect(await native.listDocuments({ ...first, cursor }, signal)).toMatchObject(refused);
  expect(await native.listRevisions({ ...address, cursor }, signal)).toMatchObject(refused);
});

test('guards reject retired visits, changed epochs, cross-home revisions and invalid fields before transport', async () => {
  const { calls, native } = transport();
  const staleViewer = { ...expectedViewer, authnEpoch: 3 };
  const denied = { ok: false, error: { kind: 'denied' } };
  expect(await native.readDocument({ ...address, expectedViewer: staleViewer }, signal)).toMatchObject(denied);
  expect(await native.reviseDocument({ ...revise, expectedViewer: staleViewer }, signal)).toMatchObject(denied);
  expect(await native.setVisibility(visibility, AbortSignal.abort())).toMatchObject({
    ok: false,
    error: { kind: 'unavailable' },
  });
  const invalid = { ok: false, error: { kind: 'invalid' } };
  for (const input of [
    { ...revise, expectedRevisionId: expectedRevisionId.replace('-0010', '-0011') },
    { ...revise, idempotencyKey: '' },
    { ...revise, body: { ...body, subjectIds: [id(6), id(6)] } },
    { ...revise, body: { ...body, title: '🌧'.repeat(257) } },
    { ...revise, body: { ...body, title: '  ' } },
    { ...revise, body: { ...body, threadId: id(8) } },
  ])
    expect(await native.reviseDocument(input, signal)).toMatchObject(invalid);
  expect(calls).toHaveLength(0);
});
