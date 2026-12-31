import { m } from '../src/paraglide/messages.js';
import { getLocale } from '../src/paraglide/runtime.js';
import { bulkOperationUndoHref } from '../src/library/bulk-operation-undo';
import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  appendBulkOutcomePage,
  bulkRecoveryStatus,
  canCancelBulkOperation,
  type LibraryBulkOutcome,
  type LibraryBulkRecoveryRead,
} from '../src/library/bulk-operation-recovery';
import {
  readBulkOperationFromNative,
  readBulkOperationPageFromNative,
  sendCapturedBulkCancelCommand,
  type CapturedCancelCommand,
} from '../src/library/bulk-operation-recovery-native';
import { LibraryBulkOperationRecoveryView } from '../src/library/bulk-operation-recovery-view';

const operationId = '01b5b3de-6ad2-7fc8-a604-e058df922001';
const subjectId = '01b5b3de-6ad2-7fc8-a604-e058df922002';

function operation(phase: 'completed' | 'applying' | 'preview' = 'completed') {
  return {
    id: operationId,
    route: 1,
    action: 'remove_from_library' as const,
    selectionKind: 'explicit' as const,
    selectionSource: null,
    state: null,
    collectionId: null,
    phase,
    selectionComplete: true,
    occurrencesComplete: true,
    cancelRequested: false,
    counts: {
      scannedCandidates: 1,
      selectedSubjects: 1,
      scannedOccurrences: 0,
      capturedOccurrences: 0,
      targets: 1,
      pending: 0,
      reconciling: 0,
      applied: phase === 'completed' ? 1 : 0,
      no_effect: 0,
      conflict: 0,
      denied: 0,
      failed: 0,
      cancelled: 0,
    },
    summary: null,
    admittedAt: '2026-11-03T01:00:00.000Z',
    targetBoundAt: null,
    expiresAt: '2026-11-04T01:00:00.000Z',
    resultsExpireAt: '2026-11-05T01:00:00.000Z',
    finishedAt: null,
    reason: null,
  };
}

function outcome(state: LibraryBulkOutcome['state'], ordinal = '0'): LibraryBulkOutcome {
  return {
    ordinal,
    target: { family: 'subject' as const, id: subjectId },
    subjectId,
    memberId: null,
    state,
    reason: null,
    deletion: null,
    memberDeletion: null,
    resultingMemberId: null,
  };
}

test('renders the captured operation and results without issuing a command', () => {
  const calls: string[] = [];
  const read: LibraryBulkRecoveryRead = {
    state: 'available',
    operation: operation(),
    outcomes: [outcome('applied')],
    next: null,
  };
  const html = renderToStaticMarkup(
    createElement(LibraryBulkOperationRecoveryView, {
      addressOperationId: operationId,
      authorized: true,
      read,
      readAgain: (id) => calls.push(`read:${id}`),
      readPage: (id, cursor) => calls.push(`more:${id}:${cursor}`),
    }),
  );

  expect(html).toContain('Remove from Library');
  expect(html).toContain('Completed');
  expect(html).toContain(m.bulk_operation_identity());
  expect(html).toContain(`>${operationId}</code>`);
  expect(html).toContain(m.rwshelfoperation_explicit());
  expect(html).toContain(subjectId);
  expect(html).toContain('2026-11-04T01:00:00.000Z');
  expect(calls).toEqual([]);
});

test('keeps empty completion distinct from forbidden, expired and unavailable reads', () => {
  const empty = renderToStaticMarkup(
    createElement(LibraryBulkOperationRecoveryView, {
      addressOperationId: operationId,
      authorized: true,
      read: { state: 'available', operation: operation(), outcomes: [], next: null },
      readAgain: () => {},
      readPage: () => {},
    }),
  );
  const labels = (['expired', 'forbidden', 'unavailable'] as const).map((state) =>
    renderToStaticMarkup(
      createElement(LibraryBulkOperationRecoveryView, {
        addressOperationId: operationId,
        authorized: true,
        read: { state, operationId },
        readAgain: () => {},
        readPage: () => {},
      }),
    ),
  );

  expect(empty).toContain('Completed');
  expect(empty).toContain(m.bulk_operation_empty_completed());
  expect(empty).not.toContain(m.library_bulk_recovery_empty());
  expect(empty).toContain(bulkOperationUndoHref(getLocale(), operationId));
  for (const label of labels) expect(label).not.toContain('/undo');
  expect(new Set(labels).size).toBe(3);
  expect(labels.every((label) => label !== empty)).toBe(true);
});

test('keeps native cursor paging on the same operation and rejects obsolete or unauthorized pages', () => {
  const current: LibraryBulkRecoveryRead = {
    state: 'available',
    operation: operation('applying'),
    outcomes: [outcome('pending')],
    next: 'native-cursor',
  };
  const page = { outcomes: [outcome('applied', '1')], next: null };
  const accepted = appendBulkOutcomePage({
    addressOperationId: operationId,
    authorized: true,
    requestedOperationId: operationId,
    requestedCursor: 'native-cursor',
    current,
    page,
  });

  expect(bulkRecoveryStatus(current.outcomes[0]!)).toBe('unattempted');
  expect(bulkRecoveryStatus(accepted.state === 'available' ? accepted.outcomes[0]! : outcome('pending'))).toBe(
    'success',
  );
  expect(accepted.state === 'available' && accepted.next).toBeNull();
  expect(accepted.state === 'available' && accepted.outcomes).toHaveLength(1);
  expect(
    appendBulkOutcomePage({
      addressOperationId: '01b5b3de-6ad2-7fc8-a604-e058df922099',
      authorized: true,
      requestedOperationId: operationId,
      requestedCursor: 'native-cursor',
      current,
      page,
    }),
  ).toBe(current);
  expect(
    appendBulkOutcomePage({
      addressOperationId: operationId,
      authorized: false,
      requestedOperationId: operationId,
      requestedCursor: 'native-cursor',
      current,
      page,
    }),
  ).toBe(current);
});

test('reads only bounded native operation results and keeps later pages on their native cursor', async () => {
  const requests: Array<{ method: string; path: string; query: URLSearchParams; authorization: string | null }> = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      requests.push({
        method: request.method,
        path: url.pathname,
        query: url.searchParams,
        authorization: request.headers.get('authorization'),
      });
      return url.pathname.endsWith('/outcomes')
        ? Response.json({ outcomes: [outcome('pending')], next: 'native-cursor' })
        : Response.json({ operation: operation('applying') });
    },
  });

  const first = await readBulkOperationFromNative(client, operationId, 'Bearer viewer');
  const later = await readBulkOperationPageFromNative(client, operationId, 'native-cursor', 'Bearer viewer');

  expect(first.state).toBe('available');
  expect(later.state).toBe('available');
  expect(requests.map(({ method, path }) => [method, path])).toEqual([
    ['GET', `/v1/libraryOperations/${operationId}`],
    ['GET', `/v1/libraryOperations/${operationId}/outcomes`],
    ['GET', `/v1/libraryOperations/${operationId}/outcomes`],
  ]);
  expect(requests.every((request) => request.method === 'GET' && request.authorization === 'Bearer viewer')).toBe(true);
  expect(requests[1]?.query.get('limit')).toBe('20');
  expect(requests[2]?.query.get('limit')).toBe('20');
  expect(requests[2]?.query.get('cursor')).toBe('native-cursor');
});

test('a missing count leaves its whole group unknown while reported zeroes and the page stay visible', async () => {
  const report = operation();
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      const url = new URL(new Request(input, init).url);
      return url.pathname.endsWith('/outcomes')
        ? Response.json({ outcomes: [outcome('applied')], next: null })
        : Response.json({ operation: { ...report, counts: { ...report.counts, denied: undefined, conflict: null } } });
    },
  });
  const read = await readBulkOperationFromNative(client, operationId, 'Bearer viewer');
  const html = renderToStaticMarkup(
    <LibraryBulkOperationRecoveryView
      addressOperationId={operationId}
      authorized
      read={read}
      readAgain={() => {}}
      readPage={() => {}}
    />,
  );
  expect(html.split(m.rwmultiresult_unknown())).toHaveLength(3);
  expect(html.split('>0</dd>')).toHaveLength(3);
  expect(html).not.toContain('NaN');
  expect(html).toContain(m.rwmultiresult_shown({ shown: 1, total: 1 }));
  expect(html).not.toContain(m.rwmultiresult_filter());
  expect(html).toContain(subjectId);
});

test('keeps missing results, missing operations and native denial distinct', async () => {
  async function readWith(operationStatus: number, outcomesStatus: number) {
    const client = createKernelClient('https://kernel.test', {
      fetch: async (input, init) => {
        const request = new Request(input, init);
        const status = new URL(request.url).pathname.endsWith('/outcomes') ? outcomesStatus : operationStatus;
        return status === 200
          ? Response.json(
              new URL(request.url).pathname.endsWith('/outcomes')
                ? { outcomes: [], next: null }
                : { operation: operation() },
            )
          : Response.json({ status, code: status === 403 ? 'forbidden' : 'not_found' }, { status });
      },
    });
    return readBulkOperationFromNative(client, operationId, 'Bearer viewer');
  }

  expect(await readWith(404, 200)).toMatchObject({ state: 'unavailable', operationId });
  expect(await readWith(200, 404)).toMatchObject({ state: 'expired', operationId });
  expect(await readWith(403, 200)).toMatchObject({ state: 'forbidden', operationId });
});

test('retries an uncertain cancellation with the same captured native command identity', async () => {
  const requests: Request[] = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      requests.push(new Request(input, init));
      return Response.json({ operation: operation('applying') });
    },
  });
  const command: CapturedCancelCommand = {
    version: 1,
    operationId,
    sender: 'viewer-1',
    method: 'POST',
    path: `/v1/libraryOperations/${operationId}:cancel`,
    locale: 'en',
    headers: {
      authorization: 'Bearer viewer',
      'idempotency-key': 'cancel-command-identity',
      'accept-language': 'en',
      'content-type': 'application/json',
    },
    body: {},
  };

  await sendCapturedBulkCancelCommand(client, command);
  await sendCapturedBulkCancelCommand(client, command);

  expect(requests).toHaveLength(2);
  expect(requests.map((request) => [request.method, new URL(request.url).pathname])).toEqual([
    ['POST', `/v1/libraryOperations/${operationId}:cancel`],
    ['POST', `/v1/libraryOperations/${operationId}:cancel`],
  ]);
  expect(requests.map((request) => request.headers.get('idempotency-key'))).toEqual([
    'cancel-command-identity',
    'cancel-command-identity',
  ]);
  expect(requests.every((request) => request.headers.get('authorization') === 'Bearer viewer')).toBe(true);
  expect(requests.every((request) => request.headers.get('accept-language') === 'en')).toBe(true);
  expect(requests.every((request) => request.headers.get('content-type') === 'application/json')).toBe(true);
  expect(await Promise.all(requests.map((request) => request.clone().text()))).toEqual(['{}', '{}']);
});

test('offers cancellation only for an active native operation phase and current cancellation state', () => {
  expect(canCancelBulkOperation(operation('preview'))).toBe(true);
  expect(canCancelBulkOperation(operation('applying'))).toBe(true);
  expect(canCancelBulkOperation(operation())).toBe(false);
  expect(canCancelBulkOperation({ ...operation('applying'), cancelRequested: true })).toBe(false);
});

test('refresh reads native progress at the exact current cursor and rejects oversized external pages', async () => {
  const requests: URL[] = [];
  let oversized = false;
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      requests.push(url);
      expect(request.cache).toBe('no-store');
      return Response.json(
        url.pathname.endsWith('/outcomes')
          ? {
              outcomes: Array.from({ length: oversized ? 21 : 20 }, (_, i) => outcome('applied', String(i))),
              next: null,
            }
          : { operation: operation('applying') },
      );
    },
  });
  const refreshed = await readBulkOperationFromNative(client, operationId, 'Bearer viewer', 'exact+/=');
  expect(refreshed.state).toBe('available');
  expect(requests).toHaveLength(2);
  expect(requests[1]?.searchParams.get('cursor')).toBe('exact+/=');
  oversized = true;
  expect(await readBulkOperationPageFromNative(client, operationId, 'exact+/=', 'Bearer viewer')).toEqual({
    state: 'unavailable',
    operationId,
  });
});

test('separates the source list, repeated Subjects, cancellation progress and the original retry', () => {
  const collectionId = '01b5b3de-6ad2-7fc8-a604-e058df922003';
  const source = `/${getLocale()}/collections/${collectionId}`;
  const members = ['membership-one', 'membership-two'];
  const render = (cancelState: 'idle' | 'accepted' | 'uncertain', cancelAvailable = true, authorized = true) =>
    renderToStaticMarkup(
      <LibraryBulkOperationRecoveryView
        addressOperationId={operationId}
        authorized={authorized}
        cancelState={cancelState}
        cancelAvailable={cancelAvailable}
        read={{
          state: 'available',
          operation: {
            ...operation('applying'),
            action: 'remove_from_collection',
            collectionId,
            destinationVisibility: 'unlisted',
            cancelRequested: cancelState === 'accepted',
            counts: {
              ...operation('applying').counts,
              scannedOccurrences: 2,
              capturedOccurrences: 2,
              targets: 2,
              pending: 1,
              applied: 1,
            },
          },
          outcomes: members.map((memberId, index) => ({
            ...outcome(index === 0 ? 'applied' : 'pending'),
            ordinal: String(index),
            memberId,
          })),
          next: null,
        }}
        readAgain={() => {}}
        readPage={() => {}}
      />,
    );
  const report = render('idle');
  expect(report).toContain(source);
  expect(report).toContain(m.bulk_operation_cancel_effect());
  for (const id of members) expect(report).toContain([m.resource_id_copy(), m.bulk_operation_member(), id].join(' · '));
  const unresolved = render('uncertain');
  expect(unresolved).toContain(collectionId);
  expect(unresolved).toContain(
    m.library_bulk_collection_preview_audience({ visibility: m.library_visibility_unlisted() }),
  );
  expect(unresolved).not.toContain(source);
  expect(unresolved).toContain(m.library_bulk_recovery_cancel_retry());
  expect(unresolved).not.toContain(m.library_bulk_recovery_cancel());
  const unavailable = render('uncertain', false);
  expect(unavailable).toContain(m.rwshelfoperation_cancel_unknown());
  expect(unavailable).not.toContain(m.library_bulk_recovery_cancel_retry());
  const accepted = render('accepted');
  expect(accepted).toContain(source);
  expect(accepted).toContain(m.bulk_operation_cancelled());
  expect(accepted).not.toContain(m.library_bulk_recovery_cancel_accepted());
  const denied = render('idle', true, false);
  expect(denied).not.toContain(collectionId);
  expect(denied).not.toContain(operationId);
});

test('only the authorized removal report links to receipt review, never to an automatic restore', () => {
  const render = (
    action: 'remove_from_library' | 'set_status',
    authorized: boolean,
    cancelState: 'idle' | 'pending' | 'uncertain' = 'idle',
  ) =>
    renderToStaticMarkup(
      <LibraryBulkOperationRecoveryView
        addressOperationId={operationId}
        authorized={authorized}
        cancelState={cancelState}
        read={{ state: 'available', operation: { ...operation(), action }, outcomes: [outcome('applied')], next: null }}
        readAgain={() => {}}
        readPage={() => {}}
      />,
    );
  const removal = render('remove_from_library', true);
  expect(removal).toContain(bulkOperationUndoHref(getLocale(), operationId));
  expect(removal).not.toContain('<form');
  expect(render('set_status', true)).not.toContain('/undo');
  expect(render('remove_from_library', true, 'pending')).not.toContain('/undo');
  expect(render('remove_from_library', true, 'uncertain')).not.toContain('/undo');
  const denied = render('remove_from_library', false);
  expect(denied).not.toContain('/undo');
  expect(denied).not.toContain(subjectId);
});
