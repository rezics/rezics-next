import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { boardPublicationSignalsHref, decodePublicationSignalsPage } from '../src/moderation/publication-signals/model';
import {
  preparePublicationSignalsRead,
  readNativePublicationSignals,
} from '../src/moderation/publication-signals/read';
import { QueryClient } from '@tanstack/react-query';
import { privateReaderFingerprint } from '../src/moderation/private-reader-origin';

const boardId = '0192f3a0-6c1e-7b2a-9d4e-000000000100';
const row = {
  id: '0192f3a0-6c1e-7b2a-9d4e-000000000104',
  boardId,
  postId: '0192f3a0-6c1e-7b2a-9d4e-000000000101',
  revisionId: '0192f3a0-6c1e-7b2a-9d4e-000000000102',
  threadId: '0192f3a0-6c1e-7b2a-9d4e-000000000103',
  detectedAt: '2026-11-24T14:35:05.000Z',
  kind: 'rapid_publication' as const,
  windowSeconds: 60,
  threshold: 6,
};

test('a native page keeps sparse continuation and cannot disclose mixed or duplicate rows', () => {
  expect(decodePublicationSignalsPage({ items: [], nextCursor: 'opaque' }, { boardId })).toEqual({
    state: 'ready',
    items: [],
    nextCursor: 'opaque',
  });
  const failures = [
    { items: [{ ...row, boardId: row.postId }], nextCursor: null },
    { items: [row, row], nextCursor: null },
    { items: [row], nextCursor: 'opaque' },
    { items: [{ ...row, threshold: 0 }], nextCursor: null },
    { items: [{ ...row, detectedAt: 'yesterday' }], nextCursor: null },
  ];
  for (const value of failures)
    expect(decodePublicationSignalsPage(value, { boardId, cursor: 'opaque' })).toEqual({ state: 'unavailable' });
});

test('one private exact native GET preserves an opaque cursor and strips unknown evidence', async () => {
  let requests = 0;
  const cursor = 'native+/frontier';
  const fetcher: typeof fetch = async (input, init) => {
    requests++;
    const request = new Request(input, init);
    const url = new URL(request.url);
    expect(url.pathname).toBe(`/v1/boards/${boardId}/moderation/publicationSignals`);
    expect(url.searchParams.get('cursor')).toBe(cursor);
    expect(url.searchParams.get('limit')).toBeNull();
    expect(request.method).toBe('GET');
    expect(request.cache).toBe('no-store');
    expect(request.redirect).toBe('manual');
    expect(request.headers.get('authorization')).toBe('Bearer review-fixture');
    return Response.json({
      items: [
        {
          ...row,
          leakedEvidence: 'must not reach the browser',
          assessment: {
            category: 'spam',
            disposition: 'prioritize',
            confidence: 0.8,
            policy: 'public-post-v1',
            assessedAt: row.detectedAt,
            model: 'internal label',
          },
        },
      ],
      nextCursor: null,
    });
  };
  const result = await readNativePublicationSignals(
    createKernelClient('https://kernel.invalid', { fetch: fetcher }),
    'Bearer review-fixture',
    {
      boardId,
      cursor,
    },
    new AbortController().signal,
  );
  expect(result).toEqual({
    state: 'ready',
    items: [
      {
        ...row,
        assessment: {
          category: 'spam',
          disposition: 'prioritize',
          confidence: 0.8,
          policy: 'public-post-v1',
          assessedAt: row.detectedAt,
        },
      },
    ],
    nextCursor: null,
  });
  expect(requests).toBe(1);
  expect(new URL(boardPublicationSignalsHref(boardId, cursor), 'https://site.invalid').searchParams.get('cursor')).toBe(
    cursor,
  );
});

test('a denied native response does not publish response evidence', async () => {
  const result = await readNativePublicationSignals(
    createKernelClient('https://kernel.invalid', {
      fetch: async () => Response.json({ items: [row], nextCursor: 'opaque' }, { status: 404 }),
    }),
    'Bearer review-fixture',
    { boardId },
    new AbortController().signal,
  );
  expect(result).toEqual({ state: 'denied' });
});

test('account replacement during preparation retires the old signal rows', async () => {
  const client = new QueryClient();
  client.setQueryData(['session'], { state: 'signed-in', subject: 'moderator', csrfToken: 'original' });
  const firstOrigin = {
    subject: 'moderator',
    csrfFingerprint: await privateReaderFingerprint('original'),
  };
  const result = await preparePublicationSignalsRead(client, { boardId }, new AbortController().signal, async () => {
    client.setQueryData(['session'], { state: 'signed-in', subject: 'another-moderator', csrfToken: 'replacement' });
    return { readerOrigin: firstOrigin, page: { state: 'ready', items: [row], nextCursor: 'opaque' } };
  });
  expect(result.readerBinding.retired).toBe(true);
  expect(result.page).toEqual({ state: 'denied' });
});
