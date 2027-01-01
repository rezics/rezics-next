import { createKernelClient } from '@rezics/client';
import { expect, test } from 'bun:test';
import { operationIsAdmitted } from '../src/kernel/exposure';
import {
  admitKnowledgeBacklinks,
  parseKnowledgeBacklinksRequest,
  readKnowledgeBacklinks,
} from '../src/knowledge/backlinks-read';

const uuid = (suffix: string) => `0192f3a0-6c1e-7b2a-9d4e-0000000000${suffix}`;
const targetAddress = { accountId: uuid('01'), notebookId: uuid('02'), documentId: uuid('03') };
const expected = { revisionId: uuid('04'), sha256: 'a'.repeat(64), sourceNotebookId: uuid('05'), cursor: null };
const reference = { referenceId: 'exact-note-reference', role: 'uses', sourceBlockId: 'proof-step' };
const backlink = {
  documentId: uuid('06'),
  revisionId: uuid('07'),
  title: 'Uses the original result',
  sha256: 'c'.repeat(64),
  references: [reference],
  copiedFromTarget: false,
};
const copy = { ...backlink, documentId: uuid('08'), references: [], copiedFromTarget: true };
const dto = {
  target: { documentId: targetAddress.documentId, revisionId: expected.revisionId, sha256: expected.sha256 },
  sourceNotebookId: expected.sourceNotebookId,
  items: [backlink, copy],
  next: 'opaque +/= page',
};

test('private backlinks require exact operation admission and request one native metadata window', async () => {
  const operation = 'knowledge_document.backlinks';
  expect(operationIsAdmitted(operation, ['knowledge_document.history', 'knowledge_document.private_read'])).toBe(false);
  expect(operationIsAdmitted(operation, [operation])).toBe(true);

  const reads: Request[] = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: (async (url, init) => {
      reads.push(new Request(url, init));
      return Response.json(reads.length === 1 ? dto : { ...dto, items: [], next: null });
    }) as typeof fetch,
  });
  const authorization = 'Bearer current-reader';
  const cursor = dto.next;
  expect(await readKnowledgeBacklinks(client, { ...targetAddress, authorization, request: expected })).toEqual({
    state: 'ready',
    page: { items: [backlink, copy], next: cursor },
  });
  expect(
    await readKnowledgeBacklinks(client, { ...targetAddress, authorization, request: { ...expected, cursor } }),
  ).toEqual({
    state: 'ready',
    page: { items: [], next: null },
  });
  expect(reads).toHaveLength(2);
  for (const [index, read] of reads.entries()) {
    const url = new URL(read.url);
    expect(url.pathname).toBe(
      `/v1/accounts/${targetAddress.accountId}/knowledge/notebooks/${targetAddress.notebookId}/documents/${targetAddress.documentId}/backlinks`,
    );
    expect(Object.fromEntries(url.searchParams)).toEqual({
      limit: '20',
      revisionId: expected.revisionId,
      sourceNotebookId: expected.sourceNotebookId,
      ...(index === 1 ? { cursor } : {}),
    });
    expect(read.headers.get('authorization')).toBe(authorization);
    expect(read.cache).toBe('no-store');
    expect(read.redirect).toBe('manual');
  }
});

test('backlinks admit the exact observed digest and source and reject substituted or malformed rows in full', () => {
  expect(parseKnowledgeBacklinksRequest(expected)).toEqual(expected);
  expect(parseKnowledgeBacklinksRequest({ ...expected, cursor: dto.next })?.cursor).toBe(dto.next);
  for (const request of [
    { ...expected, cursor: '' },
    { ...expected, cursor: 'x'.repeat(4097) },
    { ...expected, revisionId: 'current' },
    { ...expected, sourceNotebookId: 'all notebooks' },
    { ...expected, sha256: 'bad' },
  ])
    expect(parseKnowledgeBacklinksRequest(request)).toBeNull();
  const cursor = 'frontier';
  for (const value of [
    { ...dto, target: { ...dto.target, documentId: uuid('09') } },
    { ...dto, target: { ...dto.target, revisionId: uuid('09') } },
    { ...dto, target: { ...dto.target, sha256: 'b'.repeat(64) } },
    { ...dto, sourceNotebookId: targetAddress.notebookId },
    { ...dto, next: cursor },
    { ...dto, items: Array(21).fill(backlink) },
    { ...dto, items: [backlink, backlink] },
    { ...dto, items: [{ ...backlink, sha256: 'wrong' }] },
    { ...dto, items: [{ ...backlink, references: [{ ...reference, role: 'unclaimed' }] }] },
    { ...dto, items: [{ ...backlink, references: [reference, reference] }] },
    { ...dto, items: [{ ...backlink, references: [] }] },
  ])
    expect(admitKnowledgeBacklinks(value, targetAddress, { ...expected, cursor })).toEqual({
      state: 'unavailable',
      status: 502,
    });
  expect(admitKnowledgeBacklinks({ ...dto, items: [] }, targetAddress, expected)).toEqual({
    state: 'ready',
    page: { items: [], next: dto.next },
  });
});

test('backlinks distinguish access loss, concealed targets, stale continuations and transient failure', async () => {
  let status = 503;
  const client = createKernelClient('https://kernel.test', {
    fetch: (async () =>
      Response.json({ code: status === 400 ? 'invalid_cursor' : 'stale_cursor' }, { status })) as typeof fetch,
  });
  const input = { ...targetAddress, authorization: 'Bearer owner', request: { ...expected, cursor: dto.next } };
  for (const [next, state] of [
    [400, 'stale'],
    [401, 'denied'],
    [403, 'denied'],
    [404, 'not-found'],
    [409, 'stale'],
    [503, 'unavailable'],
  ] as const) {
    status = next;
    expect(await readKnowledgeBacklinks(client, input)).toEqual({ state, status });
  }
  status = 400;
  expect(await readKnowledgeBacklinks(client, { ...input, request: expected })).toEqual({
    state: 'unavailable',
    status: 400,
  });
});

test('live backlinks never accept an exact response or copy, even when the head matches the pin', async () => {
  const request = { scope: 'live' as const, sourceNotebookId: expected.sourceNotebookId, cursor: null };
  const live = { ...dto, target: { ...dto.target, scope: 'live' }, items: [backlink] };
  expect(parseKnowledgeBacklinksRequest({ ...expected, scope: 'live' })).toBeNull();
  expect(parseKnowledgeBacklinksRequest(request)).toEqual(request);
  const client = createKernelClient('https://kernel.test', {
    fetch: (async (url, init) => {
      const query = new URL(new Request(url, init).url).searchParams;
      expect(query.get('scope')).toBe('live');
      expect(query.has('revisionId')).toBe(false);
      return Response.json(live);
    }) as typeof fetch,
  });
  expect(await readKnowledgeBacklinks(client, { ...targetAddress, authorization: 'Bearer owner', request })).toEqual({
    state: 'ready',
    page: { items: [backlink], liveHead: { revisionId: expected.revisionId, sha256: expected.sha256 }, next: dto.next },
  });
  expect(admitKnowledgeBacklinks(live, targetAddress, expected).state).toBe('unavailable');
  expect(admitKnowledgeBacklinks({ ...dto, items: [backlink] }, targetAddress, request).state).toBe('unavailable');
  expect(admitKnowledgeBacklinks({ ...live, items: [copy] }, targetAddress, request).state).toBe('unavailable');
});
