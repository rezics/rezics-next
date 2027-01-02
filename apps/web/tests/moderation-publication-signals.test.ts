import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import {
  publicationSignalsHref,
  decodePublicationSignalReview,
  decodePublicationSignalsPage,
  publicationSignalsReadKey,
} from '../src/moderation/publication-signals/model';
import { sendNativePublicationSignalReview } from '../src/moderation/publication-signals/action';
import {
  preparePublicationSignalsRead,
  readNativePublicationSignals,
} from '../src/moderation/publication-signals/read';
import { QueryClient } from '@tanstack/react-query';
import { privateReaderFingerprint } from '../src/moderation/private-reader-origin';

const placeId = '0192f3a0-6c1e-7b2a-9d4e-000000000100';
const row = {
  id: '0192f3a0-6c1e-7b2a-9d4e-000000000104',
  placeId,
  postId: '0192f3a0-6c1e-7b2a-9d4e-000000000101',
  revisionId: '0192f3a0-6c1e-7b2a-9d4e-000000000102',
  threadId: '0192f3a0-6c1e-7b2a-9d4e-000000000103',
  detectedAt: '2026-11-24T14:35:05.000Z',
  kind: 'rapid_publication' as const,
  windowSeconds: 60,
  threshold: 6,
  reviewedAt: null,
};
const pending = { state: 'pending' as const, viewer: { markReviewed: 'permitted' as const } };
const reviewedAt = '2026-11-24T14:36:00.000Z';

test('a native page keeps sparse continuation and cannot disclose mixed or duplicate rows', () => {
  expect(decodePublicationSignalsPage({ ...pending, items: [], nextCursor: 'opaque' }, { placeId })).toEqual({
    state: 'ready',
    queue: 'pending',
    viewer: pending.viewer,
    items: [],
    nextCursor: 'opaque',
  });
  const failures = [
    { items: [{ ...row, placeId: row.postId }], nextCursor: null },
    { items: [row, row], nextCursor: null },
    { items: [row], nextCursor: 'opaque' },
    { items: [{ ...row, threshold: 0 }], nextCursor: null },
    { items: [{ ...row, detectedAt: 'yesterday' }], nextCursor: null },
    { items: [{ ...row, reviewedAt }], nextCursor: null },
  ];
  for (const value of failures)
    expect(decodePublicationSignalsPage({ ...pending, ...value }, { placeId, cursor: 'opaque' })).toEqual({
      state: 'unavailable',
    });
});

test('empty signal windows follow only fresh cursors in the original queue within a shared budget', async () => {
  const seen: string[] = [];
  const client = createKernelClient('https://kernel.invalid', {
    fetch: async (input, init) => {
      const request = new Request(input, init);
      const query = new URL(request.url).searchParams;
      expect(request.method).toBe('GET');
      expect(query.get('kind')).toBe('review');
      expect(query.get('state')).toBe('reviewed');
      const cursor = query.get('cursor')!;
      seen.push(cursor);
      const nextCursor = cursor === 'back' ? 'loop' : cursor === 'loop' ? 'back' : cursor + '+';
      const items = cursor === 'page+' ? [{ ...row, reviewedAt }] : [];
      return Response.json({ state: 'reviewed', viewer: pending.viewer, items, nextCursor });
    },
  });
  const read = (cursor: string) =>
    readNativePublicationSignals(
      client,
      'Bearer review-fixture',
      { placeId, publicationKind: 'review', state: 'reviewed', cursor },
      new AbortController().signal,
    );
  expect(await read('page')).toMatchObject({ state: 'ready', items: [{ ...row, reviewedAt }], nextCursor: 'page++' });
  expect(await read('loop')).toEqual({ state: 'unavailable' });
  expect(await read('cap')).toMatchObject({ state: 'ready', items: [], nextCursor: 'cap++++' });
  expect(seen).toEqual(['page', 'page+', 'loop', 'back', 'cap', 'cap+', 'cap++', 'cap+++']);
});

test('reviewed reads keep their exact frontier and native read-only advice', async () => {
  const cursor = 'reviewed+/frontier';
  const viewer = { markReviewed: 'denied' as const };
  const client = createKernelClient('https://kernel.invalid', {
    fetch: async (input, init) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      expect(url.searchParams.get('cursor')).toBe(cursor);
      expect(url.searchParams.get('state')).toBe('reviewed');
      return Response.json({ state: 'reviewed', items: [{ ...row, reviewedAt }], nextCursor: null, viewer });
    },
  });
  const input = { placeId, state: 'reviewed' as const, cursor };
  expect(
    await readNativePublicationSignals(client, 'Bearer review-fixture', input, new AbortController().signal),
  ).toEqual({
    state: 'ready',
    queue: 'reviewed',
    items: [{ ...row, reviewedAt }],
    nextCursor: null,
    viewer,
  });
  expect(decodePublicationSignalsPage({ ...pending, items: [], nextCursor: null }, input)).toEqual({
    state: 'unavailable',
  });
  expect(publicationSignalsReadKey(input)).not.toBe(publicationSignalsReadKey({ placeId, cursor }));
  expect(new URL(publicationSignalsHref(placeId, cursor, 'reviewed'), 'https://site.invalid').searchParams).toEqual(
    new URLSearchParams({ state: 'reviewed', cursor }),
  );
});

test('one private exact native GET preserves an opaque cursor and strips unknown evidence', async () => {
  let requests = 0;
  const cursor = 'native+/frontier';
  const fetcher: typeof fetch = async (input, init) => {
    requests++;
    const request = new Request(input, init);
    const url = new URL(request.url);
    expect(url.pathname).toBe(`/v1/publication-places/${placeId}/moderation/publicationSignals`);
    expect(url.searchParams.get('cursor')).toBe(cursor);
    expect(url.searchParams.get('kind')).toBe('discussion');
    expect(url.searchParams.get('limit')).toBeNull();
    expect(request.method).toBe('GET');
    expect(request.cache).toBe('no-store');
    expect(request.redirect).toBe('manual');
    expect(request.headers.get('authorization')).toBe('Bearer review-fixture');
    return Response.json({
      ...pending,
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
      placeId,
      cursor,
    },
    new AbortController().signal,
  );
  expect(result).toEqual({
    state: 'ready',
    queue: 'pending',
    viewer: pending.viewer,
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
  const url = new URL(publicationSignalsHref(placeId, cursor), 'https://site.invalid');
  expect(url.pathname).toBe(`/moderation/publication-signals/${placeId}`);
  expect(url.searchParams.get('cursor')).toBe(cursor);
});

test('the installed command keeps the exact place, signal, receipt and replay key', async () => {
  const signalId = row.id;
  const idempotencyKey = '57b14988-cf11-4533-9876-4a520b250114';
  const input = { placeId, publicationKind: 'review' as const, signalId, idempotencyKey };
  const receipt = { placeId, signalId, reviewedAt };
  let count = 0;
  const client = createKernelClient('https://kernel.invalid', {
    fetch: async (requestInput, init) => {
      const request = new Request(requestInput, init);
      expect(new URL(request.url).pathname).toBe(
        `/v1/publication-places/${placeId}/moderation/publicationSignals/${signalId}:markReviewed`,
      );
      expect(new URL(request.url).searchParams.get('kind')).toBe('review');
      expect(request.method).toBe('POST');
      expect(request.headers.get('authorization')).toBe('Bearer review-fixture');
      expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(idempotencyKey));
      expect(await request.json()).toEqual({});
      if (++count === 1) return Response.json(null, { status: 503 });
      if (count === 2) return Response.json(null, { status: 403 });
      return Response.json({ ...receipt, internalAudit: 'not sent to the browser' });
    },
  });
  const send = () =>
    sendNativePublicationSignalReview(client, 'Bearer review-fixture', input, new AbortController().signal);
  expect(await send()).toEqual({ state: 'uncertain' });
  expect(await send()).toEqual({ state: 'forbidden' });
  expect(await send()).toEqual({ state: 'reviewed', receipt });
  expect(decodePublicationSignalReview({ ...receipt, placeId: row.postId }, input)).toEqual({ state: 'uncertain' });
  expect(decodePublicationSignalReview({ ...receipt, signalId: row.postId }, input)).toEqual({ state: 'uncertain' });
  expect(decodePublicationSignalReview({ ...receipt, reviewedAt: 'yesterday' }, input)).toEqual({ state: 'uncertain' });
});

test('a denied native response does not publish response evidence', async () => {
  const result = await readNativePublicationSignals(
    createKernelClient('https://kernel.invalid', {
      fetch: async () => Response.json({ items: [row], nextCursor: 'opaque' }, { status: 404 }),
    }),
    'Bearer review-fixture',
    { placeId },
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
  const result = await preparePublicationSignalsRead(client, { placeId }, new AbortController().signal, async () => {
    client.setQueryData(['session'], { state: 'signed-in', subject: 'another-moderator', csrfToken: 'replacement' });
    return {
      readerOrigin: firstOrigin,
      page: { state: 'ready', queue: 'pending', viewer: pending.viewer, items: [row], nextCursor: 'opaque' },
    };
  });
  expect(result.readerBinding.retired).toBe(true);
  expect(result.page).toEqual({ state: 'denied' });
});
