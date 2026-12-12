import { createKernelClient } from '@rezics/client';
import { expect, test } from 'bun:test';
import { submitReport, validateReport } from '../src/report/submit.server';

const id = (n: number) => '00000000-0000-7000-8000-' + String(n).padStart(12, '0');
const opening = { catalogueId: id(1), sha256: 'a'.repeat(64) };
const chapter = { ...opening, publicationId: id(2), occurrenceId: id(3) };
const draft = {
  target: { kind: 'manuscript', id: id(4) },
  revisionId: id(5),
  manuscript: { ...chapter, language: 'zh-Hant' },
  reason: 'other',
  evidence: 'Reported passage',
  botToken: 'test-proof',
  idempotencyKey: '10203040-5060-4070-8090-102030405060',
} as const;

test('a public opening and a frozen chapter use separate exact manuscript selectors on the existing report operation', async () => {
  for (const input of [
    { ...draft, target: { ...draft.target, id: opening.catalogueId }, manuscript: opening },
    { ...draft, manuscript: chapter },
    draft,
  ]) {
    const data = validateReport(input);
    expect(data).toEqual(input);
    expect(data.manuscript).not.toBe(input.manuscript);
    const { idempotencyKey, ...body } = input;
    const calls: Request[] = [];
    const client = createKernelClient('https://kernel.test', {
      fetch: (async (url, init) => {
        calls.push(new Request(url, init));
        return Response.json({ reportId: id(6) }, { status: 201 });
      }) as typeof fetch,
    });
    const request = new Request('https://site.test/report', { method: 'POST', headers: { 'x-csrf-token': '' } });
    expect(await submitReport(request, {}, data, client)).toEqual({ ok: true, reportId: id(6) });
    expect(calls).toHaveLength(1);
    const call = calls[0]!;
    expect(call.method).toBe('POST');
    expect(new URL(call.url).pathname).toBe('/v1/reports');
    expect(call.headers.get('authorization')).toBeNull();
    expect(call.headers.get('idempotency-key')).toBe(JSON.stringify(idempotencyKey));
    expect(await call.json()).toEqual(body);
  }
});

test('a vanished signed-in session cannot turn a retained manuscript report into an anonymous write', async () => {
  let calls = 0;
  const client = createKernelClient('https://kernel.test', {
    fetch: (async (_input, _init) => {
      calls++;
      return Response.json({ reportId: id(6) }, { status: 201 });
    }) as typeof fetch,
  });
  const request = new Request('https://site.test/report', { method: 'POST', headers: { 'x-csrf-token': 'previous' } });
  expect(await submitReport(request, {}, validateReport(draft), client)).toEqual({ ok: false, reason: 'forbidden' });
  expect(calls).toBe(0);
});

test('mixed, incomplete and private selections, invalid evidence and unsupported revisions are refused', () => {
  const foreign = id(7).replace('-000000000007', '-000100000007');
  const { manuscript, ...withoutSelector } = draft;
  const { revisionId, ...withoutRevision } = draft;
  const book = { ...draft.target, id: opening.catalogueId };
  for (const bad of [
    withoutSelector,
    withoutRevision,
    { ...draft, target: book },
    { ...draft, target: book, manuscript: { ...opening, language: 'de' } },
    { ...draft, target: { ...draft.target, postId: id(8) } },
    { ...draft, target: { kind: 'post', id: id(4) } },
    { ...draft, target: { kind: 'account', id: id(4) }, profileVersion: opening.sha256 },
    { ...draft, revisionId: foreign },
    { ...draft, profileVersion: opening.sha256 },
    { ...draft, title: 'Private working title' },
    { ...draft, evidence: '   ' },
    { ...draft, reason: 'illegal', evidence: '' },
    { ...draft, evidence: 'x'.repeat(4097) },
    { ...draft, botToken: '' },
    { ...draft, idempotencyKey: revisionId },
    ...[
      opening,
      { ...opening, publicationId: id(2) },
      { ...opening, occurrenceId: id(3) },
      { ...chapter, catalogueId: foreign },
      { ...chapter, publicationId: foreign },
      { ...chapter, occurrenceId: foreign },
      { ...chapter, language: 'zh-hant' },
      { ...chapter, language: '' },
      { ...chapter, language: 'en,fr' },
      { ...chapter, sha256: manuscript.sha256.toUpperCase() },
      { ...chapter, sha256: manuscript.sha256.slice(1) },
      { ...chapter, body: 'Draft text' },
      { ...chapter, revisionId },
    ].map((selector) => ({ ...draft, manuscript: selector })),
  ])
    expect(() => validateReport(bad)).toThrow('Invalid report');

  for (const kind of ['post', 'thread'] as const) {
    const existing = { ...withoutSelector, target: { kind, id: id(4) } };
    expect(validateReport(existing)).toEqual(existing);
  }
  for (const kind of ['subject', 'realm', 'account'])
    expect(() => validateReport({ ...withoutSelector, target: { kind, id: id(4) } })).toThrow('Invalid report');
});
