import { expect, mock, test } from 'bun:test';
import { subjectReadServerFixture } from './subject-read-server-fixture';
import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { createKernelClient } from '@rezics/client';
import * as start from '../.storybook/react-start';
import { QUESTION } from '../src/features/pages/subject-ratings-ids';
import { subjectHref } from '../src/subject/subject-href';
import recordedSubject from '../src/kernel/recorded/subject.json';
import recordedOverview from '../src/kernel/recorded/subject-page.json';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((yes) => {
    resolve = yes;
  });
  return { promise, resolve };
}
const server = subjectReadServerFixture();
const calls: { signal: AbortSignal; path: string; authorization: string | null }[] = [];
const serverSignals = server.signals;
let preparation = Promise.resolve();
let response = Promise.resolve();
let ownReactionUnavailable = false;
let questionUnavailable = false;
const id = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e01';
let bookOverview:
  | {
      started: ReturnType<typeof deferred<void>>;
      finish: Promise<void>;
      canonicalRequestCount?: number;
    }
  | undefined;
const native = createKernelClient('https://kernel.test', {
  fetch: async (input, init) => {
    const path = new URL(String(input)).pathname;
    calls.push({ path, signal: init!.signal!, authorization: new Headers(init?.headers).get('authorization') });
    const book = bookOverview;
    if (book && path === `/v1/subjects/${recordedSubject.subject.id}`) {
      book.canonicalRequestCount = serverSignals.length;
      return Response.json(recordedSubject);
    }
    if (book && path === '/v1/pages:read') {
      book.started.resolve();
      await book.finish;
      return Response.json(recordedOverview);
    }
    await response; // Deliberately ignores cancellation: admission must still reject it.
    if (path.endsWith('/reaction'))
      return Response.json({ kind: null }, { status: ownReactionUnavailable ? 503 : 200 });
    if (path.endsWith('/reactions')) return Response.json({ counts: [], watermark: null });
    if (path.endsWith('/source-statistics')) return Response.json([]);
    if (path.endsWith(`/rating-questions/${QUESTION}`))
      return Response.json(
        { id: QUESTION, revision: 1, label: 'Rating', grain: 'work', scale: { min: 0, max: 20, displayStep: 1 } },
        { status: questionUnavailable ? 503 : 200 },
      );
    return new Response(null, { status: 404 });
  },
});
const session = await import('../src/session/request');
mock.module('../src/session/request', () => ({
  ...session,
  prepareSession: () => preparation,
  sessionSubject: () => 'reader',
  viewerCredential: () => 'Bearer token',
}));
mock.module('@tanstack/react-start', () => ({ ...start, createServerFn: server.createServerFn }));
mock.module('@tanstack/react-start/server', () => ({ ...start, getRequest: server.getRequest }));
mock.module('cloudflare:workers', () => ({ env: {} }));
const kernel = await import('../src/kernel/client');
mock.module('../src/kernel/client', () => ({ ...kernel, kernelClient: () => native }));
const {
  subjectRatingQuery,
  subjectReactionsQuery,
  subjectReaderQuery,
  subjectOwnRatingQuery,
  subjectOwnReactionQuery,
} = await import('../src/features/pages/subject-queries');
const scope = {
  reader: 'reader',
  admission: 1,
  view: 'overview',
  cacheEpoch: 1,
  scopeKey: 'test',
  isCurrent: () => true,
  hasLiveObserver: () => true,
};
const factories = [
  () => subjectRatingQuery(id, 'en', 'statistics'),
  () => subjectReactionsQuery(id, 'en'),
  () => subjectReaderQuery(id, 'en', scope),
  () => subjectOwnRatingQuery(id, 'en', scope),
  () => subjectOwnReactionQuery(id, 'en', scope),
] as const;
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

test('the public Book overview skips reader lookup and starts the script-free rating question during composition', async () => {
  const { Route } = await import('../src/routes/subjects/$id_.$slug');
  const load = Route.options.loader;
  if (typeof load !== 'function') throw new Error('Expected the overview route loader');
  const client = new QueryClient();
  const finish = deferred<void>();
  const book = { started: deferred<void>(), finish: finish.promise, canonicalRequestCount: 0 };
  bookOverview = book;
  calls.length = serverSignals.length = 0;
  const id = recordedSubject.subject.id;
  const { params } = subjectHref({ id, label: recordedSubject.subject.labels.en }, 'en');
  const pending = load({
    params,
    deps: {},
    location: { searchStr: '', hash: '' },
    context: { queryClient: client },
    abortController: new AbortController(),
  } as never);
  try {
    await Promise.race([
      book.started.promise,
      Promise.resolve(pending).then(() => {
        throw new Error('The route resolved without reading the native overview');
      }),
    ]);
    await tick();
    const questionPath = `/v1/rating-questions/${QUESTION}`;
    expect(book.canonicalRequestCount).toBe(1);
    expect(calls.filter(({ path }) => path === questionPath)).toMatchObject([{ authorization: null }]);
    finish.resolve();
    expect(await pending).toMatchObject({ reader: null, page: { subject: id } });
    expect(calls.filter(({ path }) => path === questionPath)).toHaveLength(1);
  } finally {
    finish.resolve();
    await Promise.resolve(pending).catch(() => {});
    bookOverview = undefined;
    client.clear();
  }
});

test('public rating questions share ready data across works but not locales, and a failed read is stale', async () => {
  calls.length = 0;
  const client = new QueryClient();
  const other = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e02';
  const en = subjectRatingQuery(id, 'en', 'question');
  try {
    expect((await client.fetchQuery(en)).question.kind).toBe('ready');
    await client.invalidateQueries({ queryKey: subjectRatingQuery(id, 'en').queryKey });
    expect((await client.fetchQuery(subjectRatingQuery(other, 'en', 'question'))).question.kind).toBe('ready');
    expect(calls).toHaveLength(1);

    questionUnavailable = true;
    expect((await client.fetchQuery(subjectRatingQuery(id, 'fr', 'question'))).question.kind).toBe('failed');
    questionUnavailable = false;
    expect((await client.fetchQuery(subjectRatingQuery(other, 'fr', 'question'))).question.kind).toBe('ready');
    expect(calls.map(({ path }) => path)).toEqual(Array(3).fill(`/v1/rating-questions/${QUESTION}`));
  } finally {
    questionUnavailable = false;
    client.clear();
  }
});

test('retiring during private preparation prevents native scheduling and produces no successful empty outcome', async () => {
  for (const factory of factories.slice(2)) {
    calls.length = 0;
    const gate = deferred<void>();
    preparation = gate.promise;
    const client = new QueryClient();
    const options = factory() as ReturnType<typeof subjectReaderQuery>;
    const pending = client.fetchQuery(options).catch(() => undefined);
    await tick();
    await client.cancelQueries({ queryKey: options.queryKey, exact: true });
    gate.resolve();
    await pending;
    await tick();
    expect(calls).toHaveLength(0);
    expect(client.getQueryData(options.queryKey)).toBeUndefined();
    client.clear();
    preparation = Promise.resolve();
  }
});

test('an exact live observer retains shared work; a fresh return replaces abandoned ignored-abort work', async () => {
  for (const factory of factories) {
    calls.length = serverSignals.length = 0;
    const gate = deferred<void>();
    response = gate.promise;
    const client = new QueryClient();
    const options = factory() as ReturnType<typeof subjectRatingQuery>;
    const first = new QueryObserver(client, { ...options, enabled: true });
    const second = new QueryObserver(client, { ...options, enabled: true });
    const detachFirst = first.subscribe(() => {});
    const detachSecond = second.subscribe(() => {});
    await tick();
    expect(calls).toHaveLength(1);
    expect(calls[0]!.signal).toBe(serverSignals[0]!);
    detachFirst();
    expect(calls[0]!.signal.aborted).toBe(false);
    detachSecond();
    expect(calls[0]!.signal.aborted).toBe(true);
    response = Promise.resolve();
    const fresh = await client.fetchQuery(options);
    expect(calls).toHaveLength(2);
    gate.resolve();
    await tick();
    expect(client.getQueryData(options.queryKey)).toBe(fresh);
    client.clear();
  }
});

test('an own-reaction write settling before an unavailable old read keeps the current vote', async () => {
  const client = new QueryClient();
  const gate = deferred<void>();
  response = gate.promise;
  let revision = 0;
  const options = subjectOwnReactionQuery(id, 'en', { ...scope, getWriteRevision: () => revision });
  const pending = client.fetchQuery(options);
  await tick();
  revision++;
  ownReactionUnavailable = true;
  const written = { reader: 'reader', value: 'like' as const };
  client.setQueryData(options.queryKey, written);
  gate.resolve();
  expect(await pending).toEqual(written);
  expect(client.getQueryData(options.queryKey)).toEqual(written);
  response = Promise.resolve();
  ownReactionUnavailable = false;
  client.clear();
});
