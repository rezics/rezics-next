import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import type { HostedOwnedBook } from './hosted-contract';
import { manuscriptImport } from './hosted-import-manuscript';
import type { ManuscriptView } from './manuscript-contract';

const catalogueId = '00000000-0000-8000-8000-001000000001';
const documentId = '00000000-0000-8000-8000-001000000002';
const revisionId = '00000000-0000-8000-8000-001000000003';
const headRevisionId = '00000000-0000-8000-8000-001000000004';
const openingRevisionId = '00000000-0000-8000-8000-001000000005';
const viewer = { accountId: '00000000-0000-8000-8000-001000000006', authnEpoch: 3 };
const owner: HostedOwnedBook = {
  scope: { kind: 'same-home', route: 0, crossHome: 'unavailable' },
  viewer,
  item: {
    catalogueId,
    threadId: null,
    headRevisionId,
    documentRevisionId: openingRevisionId,
    title: 'The Crossing',
    visibility: 'draft',
    publicationId: null,
    createdAt: '2026-12-02T00:00:00Z',
  },
};
const body = fromPlainText('Mara counted the lights.');
const metadata = { licence: 'LicenseRef-rezics-terms', subjectIds: ['00000000-0000-8000-8000-001000000007'] };
const address = { catalogueId, expectedViewer: viewer };
const input = {
  ...address,
  ...metadata,
  placeId: null,
  document: body,
  title: 'Ferry',
  createKey: crypto.randomUUID(),
};
const target = { catalogueId, documentId, revisionId, sha256: '1'.repeat(64) };
const chapter: ManuscriptView = {
  ...target,
  ...metadata,
  visibility: 'draft',
  title: input.title,
  body,
  authorId: viewer.accountId,
  headRevisionId: revisionId,
};
const opening: ManuscriptView = {
  ...chapter,
  documentId: catalogueId,
  title: 'The Crossing',
  revisionId: openingRevisionId,
  headRevisionId: openingRevisionId,
};

test('private opening supplies metadata, chapter creation has no forum fields and confirmation reads the pin', async () => {
  const calls: unknown[] = [];
  const signal = new AbortController().signal;
  const source = manuscriptImport(
    {
      readDocument: async (data, received) => {
        calls.push(data);
        expect(received).toBe(signal);
        return { ok: true, value: data.documentId === catalogueId ? opening : { ...chapter, headRevisionId } };
      },
      createDocument: async (data, received) => {
        calls.push(data);
        expect(received).toBe(signal);
        return { ok: true, value: target };
      },
    },
    owner,
    signal,
  );
  expect(await source.destination()).toEqual({ ok: true, value: { ...metadata, placeId: null, headRevisionId } });
  expect(await source.create(input)).toEqual({ ok: true, value: target });
  expect(await source.confirm(target)).toEqual({ ok: true, value: target });
  expect(calls).toEqual([
    { ...address, documentId: catalogueId },
    { ...address, idempotencyKey: input.createKey, body: { ...metadata, title: input.title, body } },
    { ...address, documentId, revisionId },
  ]);
});

test('an opening change, wrong save address or unavailable exact chapter stops import', async () => {
  let reads = 0;
  let value: ManuscriptView = opening;
  const source = manuscriptImport(
    {
      readDocument: async () => {
        reads++;
        return { ok: true, value };
      },
      createDocument: async () => ({ ok: true, value: { ...target, catalogueId: headRevisionId } }),
    },
    owner,
    new AbortController().signal,
  );
  expect((await source.confirm({ ...target, catalogueId: headRevisionId })).ok).toBe(false);
  expect((await source.confirm({ ...target, documentId: catalogueId })).ok).toBe(false);
  expect(reads).toBe(0);
  for (const change of [{ visibility: 'published' as const }, { headRevisionId }, { authorId: documentId }]) {
    value = { ...opening, ...change };
    expect((await source.destination()).ok).toBe(false);
  }
  expect(await source.create(input)).toMatchObject({ ok: false, error: { kind: 'uncertain' } });
  for (const change of [{ revisionId: headRevisionId }, { sha256: '0'.repeat(64) }, { authorId: documentId }]) {
    value = { ...chapter, ...change };
    expect((await source.confirm(target)).ok).toBe(false);
  }
});
