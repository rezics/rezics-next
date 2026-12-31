import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import {
  readNativeOperation,
  readBulkOperationFromNative,
  cancelNativeOperation,
  type BulkOperation,
  type CancelCommand,
} from '../src/library/bulk-operation-recovery-native';

const id = '12345678-1234-4234-8234-123456789abc';
const other = '22345678-1234-4234-8234-123456789abc';
const operation: BulkOperation = {
  id,
  route: 1,
  action: 'set_status',
  state: 'planned',
  collectionId: null,
  selectionKind: 'explicit',
  selectionSource: null,
  phase: 'applying',
  selectionComplete: true,
  occurrencesComplete: true,
  cancelRequested: false,
  counts: {
    scannedCandidates: 2,
    selectedSubjects: 2,
    scannedOccurrences: 0,
    capturedOccurrences: 0,
    targets: 2,
    applied: 1,
    pending: 1,
    no_effect: 0,
    reconciling: 0,
    conflict: 0,
    denied: 0,
    failed: 0,
    cancelled: 0,
  },
  summary: null,
  admittedAt: '2026-11-03T00:00:00Z',
  targetBoundAt: null,
  expiresAt: '2099-11-04T00:00:00Z',
  resultsExpireAt: '2099-11-05T00:00:00Z',
  finishedAt: null,
  reason: null,
};
const outcome = {
  ordinal: '0',
  target: { family: 'subject' as const, id: 'committed' },
  subjectId: 'committed',
  memberId: null,
  state: 'applied',
  reason: null,
  deletion: null,
  memberDeletion: null,
  resultingMemberId: null,
};
function native(handler: (request: Request) => Response | Promise<Response>) {
  return createKernelClient('https://kernel.test', {
    fetch: (async (url, init) => handler(new Request(url, init))) as typeof fetch,
  });
}
const json = (body: unknown, status = 200) => Response.json(body, { status });

test('a stored Collection action without a destination and audience cannot expose outcomes', async () => {
  for (const fields of [
    { collectionId: other },
    { collectionId: other, destinationVisibility: 'unknown' },
    { collectionId: null, destinationVisibility: 'public' },
  ]) {
    const paths: string[] = [];
    const client = native((request) => {
      paths.push(new URL(request.url).pathname);
      return json({ operation: { ...operation, state: null, action: 'add_to_collection', ...fields } });
    });
    expect((await readNativeOperation(client, 'Bearer viewer', { id, viewer: 'viewer' })).state).toBe('unavailable');
    expect((await readBulkOperationFromNative(client, id, 'Bearer viewer')).state).toBe('unavailable');
    expect(paths).toEqual([`/v1/libraryOperations/${id}`, `/v1/libraryOperations/${id}`]);
  }
});

test('authorized GET reads captured action, progress and native bounded cursor pages without commands', async () => {
  const requests: Request[] = [];
  const client = native((request) => {
    requests.push(request);
    const url = new URL(request.url);
    return json(
      url.pathname.endsWith('/outcomes')
        ? {
            outcomes: url.searchParams.has('cursor') ? [] : [outcome],
            next: url.searchParams.has('cursor') ? null : 'native+/cursor==',
          }
        : { operation },
    );
  });
  const first = await readNativeOperation(client, 'Bearer original', { id, viewer: 'alice' });
  expect(first).toMatchObject({
    state: 'ready',
    operation: { action: 'set_status', counts: { applied: 1 } },
    page: { outcomes: [outcome] },
  });
  const second = await readNativeOperation(client, 'Bearer original', {
    id,
    viewer: 'alice',
    cursor: 'native+/cursor==',
  });
  expect(second).toMatchObject({ state: 'ready', operation: { id }, page: { outcomes: [], next: null } });
  expect(
    requests.every((request) => request.method === 'GET' && request.headers.get('authorization') === 'Bearer original'),
  ).toBe(true);
  expect(requests.map((request) => new URL(request.url).pathname)).toEqual([
    `/v1/libraryOperations/${id}`,
    `/v1/libraryOperations/${id}/outcomes`,
    `/v1/libraryOperations/${id}`,
    `/v1/libraryOperations/${id}/outcomes`,
  ]);
  const query = new URL(requests[3]!.url).searchParams;
  expect(query.get('limit')).toBe('20');
  expect(query.get('cursor')).toBe('native+/cursor==');
});

test('expired, forbidden, unavailable and invalid pages cannot become an empty completed operation', async () => {
  for (const [status, state] of [
    [403, 'forbidden'],
    [404, 'unavailable'],
    [503, 'unavailable'],
    [410, 'expired'],
    [400, 'invalid'],
  ] as const) {
    expect(
      await readNativeOperation(
        native(() => json({ code: 'refused' }, status)),
        'Bearer a',
        { id, viewer: 'alice' },
      ),
    ).toEqual({ state });
    expect(
      await readNativeOperation(
        native((r) =>
          json(
            new URL(r.url).pathname.endsWith('/outcomes') ? { code: 'refused' } : { operation },
            new URL(r.url).pathname.endsWith('/outcomes') ? status : 200,
          ),
        ),
        'Bearer a',
        { id, viewer: 'alice' },
      ),
    ).toEqual({ state });
  }
  expect(
    await readNativeOperation(
      native(() => json({ operation: { ...operation, resultsExpireAt: '2000-01-01T00:00:00Z' } })),
      'Bearer a',
      { id, viewer: 'alice' },
    ),
  ).toEqual({ state: 'expired' });
  const completed = await readNativeOperation(
    native((r) =>
      json(
        new URL(r.url).pathname.endsWith('/outcomes')
          ? { outcomes: [], next: null }
          : { operation: { ...operation, phase: 'completed' } },
      ),
    ),
    'Bearer a',
    { id, viewer: 'alice' },
  );
  expect(completed).toMatchObject({ state: 'ready', operation: { phase: 'completed' }, page: { outcomes: [] } });
});

test('native cancellation uses the captured idempotency key and viewer credential', async () => {
  const command: CancelCommand = {
    id,
    viewer: 'alice',
    key: '32345678-1234-4234-8234-123456789abc',
    csrf: 'original-csrf',
  };
  const requests: Request[] = [];
  const client = native((r) => {
    requests.push(r);
    return json({ operation: { ...operation, cancelRequested: true } });
  });
  expect(await cancelNativeOperation(client, 'Bearer original', command)).toMatchObject({
    state: 'ready',
    operation: { counts: { applied: 1 } },
  });
  expect(requests[0]!.method).toBe('POST');
  expect(new URL(requests[0]!.url).pathname).toBe(`/v1/libraryOperations/${id}:cancel`);
  expect(requests[0]!.headers.get('idempotency-key')).toBe(JSON.stringify(command.key));
  expect(requests[0]!.headers.get('authorization')).toBe('Bearer original');
  expect(await requests[0]!.json()).toEqual({});
});

test('a wrong operation response cannot replace the addressed operation', async () => {
  expect(
    await readNativeOperation(
      native(() => json({ operation: { ...operation, id: other } })),
      'Bearer a',
      { id, viewer: 'alice' },
    ),
  ).toEqual({ state: 'unavailable' });
});
