import { expect, mock, test } from 'bun:test';
import { subjectReadServerFixture } from './subject-read-server-fixture';
import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { createKernelClient } from '@rezics/client';
import {
  subjectOriginalLanguage,
  type SelectedContext,
  type SubjectOverviewAddress,
  type TypeDirectoryFrame,
} from '@rezics/composition';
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
      address?: SubjectOverviewAddress;
      addressOnly?: boolean;
      frame?: TypeDirectoryFrame | null;
      outcome?: number;
      namedViews?: string[];
    }
  | undefined;
let realmView: { context: SelectedContext; missing: boolean; views: (string | undefined)[] } | undefined;
const verification = {
  sitekey: 'realm-test-site-key',
  scriptUrl: 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit',
};
const native = createKernelClient('https://kernel.test', {
  fetch: async (input, init) => {
    const path = new URL(String(input)).pathname;
    calls.push({ path, signal: init!.signal!, authorization: new Headers(init?.headers).get('authorization') });
    const book = bookOverview;
    if (realmView && path === '/v1/pages:read') {
      const { target } = JSON.parse(String(init?.body));
      expect(target.realm).toBe(realmView.context.population.kind === 'realm' ? realmView.context.population.id : null);
      expect(new Headers(init?.headers).get('authorization')).toBe('Bearer token');
      realmView.views.push(target.view);
      if (realmView.missing && target.view) return new Response(null, { status: 404 });
      return Response.json({ ...recordedOverview, context: realmView.context });
    }
    if (book && path === `/v1/subjects/${recordedSubject.subject.id}`) {
      book.canonicalRequestCount = serverSignals.length;
      return Response.json(recordedSubject);
    }
    if (book && path === '/v1/pages:read') {
      const input = JSON.parse(String(init?.body));
      if (book.namedViews && input.target.view) {
        expect(input.overviewAddress).toBeUndefined();
        book.namedViews.push(input.target.view);
        return Response.json(recordedOverview);
      }
      expect(input.overviewAddress).toMatchObject({ locale: 'en' });
      book.started.resolve();
      await book.finish;
      const address = book.address ?? {
        id: recordedSubject.subject.id,
        labels: recordedSubject.subject.labels,
        originalLanguage: subjectOriginalLanguage(recordedSubject.subject.statements),
      };
      if (book.outcome)
        return Response.json(
          { code: 'presentation_not_ready' },
          {
            status: book.outcome,
            headers: { 'retry-after': '1' },
          },
        );
      return Response.json(
        book.addressOnly
          ? { overviewAddress: address }
          : {
              ...recordedOverview,
              overviewAddress: address,
              ...(book.frame === undefined ? {} : { overviewTypeFrame: book.frame }),
            },
      );
    }
    if (book?.frame && path.endsWith('/frame')) return Response.json(book.frame);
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
mock.module('cloudflare:workers', () => ({ env: { TURNSTILE_SITE_KEY: verification.sitekey } }));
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

test('the public Book overview skips separate canonical reading and starts the script-free rating question during composition', async () => {
  const { Route } = await import('../src/routes/subjects/$id_.$slug');
  const load = Route.options.loader;
  if (typeof load !== 'function') throw new Error('Expected the overview route loader');
  const client = new QueryClient();
  const finish = deferred<void>();
  const book = {
    started: deferred<void>(),
    finish: finish.promise,
    canonicalRequestCount: 0,
    frame: {
      typeId: 'schema:Book',
      label: 'book',
      language: 'en',
      coverRatio: '5:7',
      schemaOrgType: 'https://schema.org/Book',
    },
  };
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
    expect(book.canonicalRequestCount).toBe(0);
    expect(calls.filter(({ path }) => path === questionPath)).toMatchObject([{ authorization: null }]);
    finish.resolve();
    expect(await pending).toMatchObject({
      reader: null,
      page: { subject: id },
      type: { label: 'Book', ratio: '5:7', schemaOrgType: 'https://schema.org/Book' },
    });
    expect(calls.filter(({ path }) => path.endsWith('/frame'))).toHaveLength(0);
    expect(calls.filter(({ path }) => path === `/v1/subjects/${id}`)).toHaveLength(0);
    expect(calls.filter(({ path }) => path === questionPath)).toHaveLength(1);
  } finally {
    finish.resolve();
    await Promise.resolve(pending).catch(() => {});
    bookOverview = undefined;
    client.clear();
  }
});

test.each(['current', 'stale-slug'] as const)(
  'the global Book subview reuses its public overview (%s)',
  async (mode) => {
    const { Route } = await import('../src/routes/subjects/$id_.$slug_.$view');
    const load = Route.options.loader;
    if (typeof load !== 'function') throw new Error('Expected the Subject subview route loader');
    const client = new QueryClient();
    const id = recordedSubject.subject.id;
    const { params } = subjectHref({ id, label: recordedSubject.subject.labels.en }, 'en');
    const book = {
      started: deferred<void>(),
      finish: Promise.resolve(),
      frame: {
        typeId: 'schema:Book',
        label: 'book',
        language: 'en',
        coverRatio: '5:7',
        schemaOrgType: 'https://schema.org/Book',
      },
      addressOnly: mode === 'stale-slug',
      namedViews: [] as string[],
    };
    bookOverview = book;
    calls.length = serverSignals.length = 0;
    try {
      const result = Promise.resolve().then(() =>
        load({
          params: { ...params, slug: mode === 'stale-slug' ? 'old-slug' : params.slug, view: 'editions' },
          deps: {},
          location: { searchStr: '?via=recent', hash: '#editions', publicHref: '/editions' },
          context: { queryClient: client },
          abortController: new AbortController(),
        } as never),
      );
      if (mode === 'current') {
        expect(await result).toMatchObject({
          kind: 'composed',
          reader: null,
          type: { label: 'Book', ratio: '5:7', schemaOrgType: 'https://schema.org/Book' },
          verification,
          view: 'editions',
        });
        expect(book.namedViews).toEqual(['editions']);
      } else {
        await expect(result).rejects.toMatchObject({
          options: { href: `/en/subjects/${id}/${params.slug}/editions?via=recent#editions` },
        });
        expect(book.namedViews).toEqual([]);
      }
      expect(serverSignals).toHaveLength(1);
      expect(
        calls.filter(({ path }) => path === '/v1/pages:read').map(({ path, authorization }) => [path, authorization]),
      ).toEqual(Array.from({ length: mode === 'current' ? 2 : 1 }, () => ['/v1/pages:read', null]));
      expect(calls.some(({ path }) => path.startsWith('/v1/subjects/') || path.endsWith('/frame'))).toBe(false);
    } finally {
      bookOverview = undefined;
      client.clear();
    }
  },
);

test('a board-scoped Book subview resolves its request reader before reading the page', async () => {
  const { Route } = await import('../src/routes/subjects/$id_.$slug_.$view');
  const load = Route.options.loader;
  if (typeof load !== 'function') throw new Error('Expected the Subject subview route loader');
  const { params } = subjectHref({ id: recordedSubject.subject.id, label: recordedSubject.subject.labels.en }, 'en');
  const board = recordedSubject.subject.id;
  const book = { started: deferred<void>(), finish: Promise.resolve(), canonicalRequestCount: 0 };
  bookOverview = book;
  calls.length = serverSignals.length = 0;
  try {
    const fetchQuery = mock(async () => ({ kind: 'page', page: recordedOverview, overview: recordedOverview }));
    const ensureQueryData = mock(async () => ({ label: 'Book' }));
    const result = await load({
      params: { ...params, view: 'editions' },
      deps: { board },
      location: { searchStr: '', hash: '', publicHref: '/editions' },
      context: { queryClient: { fetchQuery, ensureQueryData } },
      abortController: new AbortController(),
    } as never);
    expect(result).toMatchObject({ kind: 'composed', reader: 'reader', view: 'editions' });
    expect(book.canonicalRequestCount).toBe(2);
    expect(fetchQuery).toHaveBeenCalledTimes(1);
    expect(ensureQueryData).toHaveBeenCalledTimes(1);
  } finally {
    bookOverview = undefined;
  }
});

test.each(['canonical', 'stale-slug', 'missing-view'] as const)(
  'Realm editions subview keeps signed reads and canonical repair without a verification request (%s)',
  async (mode) => {
    const { Route } = await import('../src/routes/subjects/$id_.$slug_.$view');
    const load = Route.options.loader;
    if (typeof load !== 'function') throw new Error('Expected the Subject subview route loader');
    const client = new QueryClient();
    const realm = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e03';
    const context = {
      id: '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e04',
      population: { kind: 'realm', id: realm, title: 'Reading' },
    } as const;
    const fixture = { context, missing: mode === 'missing-view', views: [] as (string | undefined)[] };
    realmView = fixture;
    calls.length = serverSignals.length = 0;
    const { params, href } = subjectHref(
      { id: recordedSubject.subject.id, label: recordedSubject.subject.labels.en },
      'en',
    );
    const searchStr = `?realm=${realm}`;
    try {
      const result = await Promise.resolve(
        load({
          params: { ...params, slug: mode === 'stale-slug' ? 'old-title' : params.slug, view: 'editions' },
          deps: { realm },
          location: { searchStr, hash: '#reading', publicHref: `${href}/editions${searchStr}#reading` },
          context: { queryClient: client },
          abortController: new AbortController(),
        } as never),
      ).catch((error) => error);
      expect(fixture.views).toEqual(['editions', undefined]);
      expect(calls.filter(({ path }) => path === `/v1/subjects/${params.id}`)).toHaveLength(0);
      if (mode === 'canonical') {
        expect(result).toMatchObject({
          kind: 'composed',
          href,
          reader: 'reader',
          page: { requestedReader: 'reader', context },
          verification,
          communityQueryKey: ['subject-view-pages', params.id, 'en', 'editions', null, realm, null, 'reader', null],
        });
        expect(serverSignals).toHaveLength(3);
      } else {
        if (!(result instanceof Response)) throw new Error('Expected a canonical or overview redirect');
        expect(result.status).toBe(mode === 'stale-slug' ? 301 : 302);
        expect(result.headers.get('location')).toBe(
          `${href}${mode === 'stale-slug' ? '/editions' : ''}${searchStr}#reading`,
        );
        expect(result.headers.get('cache-control')).toBe('private, no-store');
        expect(serverSignals).toHaveLength(mode === 'stale-slug' ? 2 : 3);
      }
    } finally {
      realmView = undefined;
      client.clear();
    }
  },
);

test.each([null, undefined])(
  'the canonical Book frame only falls back when the page did not attempt it (%s)',
  async (frame) => {
    const { Route } = await import('../src/routes/subjects/$id_.$slug');
    const load = Route.options.loader;
    if (typeof load !== 'function') throw new Error('Expected the overview route loader');
    const client = new QueryClient();
    bookOverview = { started: deferred<void>(), finish: Promise.resolve(), ...(frame === null ? { frame } : {}) };
    calls.length = 0;
    try {
      const id = recordedSubject.subject.id;
      const { params } = subjectHref({ id, label: recordedSubject.subject.labels.en }, 'en');
      const result = await load({
        params,
        deps: {},
        location: { searchStr: '', hash: '' },
        context: { queryClient: client },
        abortController: new AbortController(),
      } as never);
      expect(result).toMatchObject({ page: { subject: id }, type: {} });
      expect(calls.filter(({ path }) => path.endsWith('/frame'))).toHaveLength(frame === null ? 0 : 1);
    } finally {
      bookOverview = undefined;
      client.clear();
    }
  },
);

test('the overview address redirects a renamed or merged Book without composing or rereading it', async () => {
  const { Route } = await import('../src/routes/subjects/$id_.$slug');
  const load = Route.options.loader;
  if (typeof load !== 'function') throw new Error('Expected the overview route loader');
  const id = recordedSubject.subject.id;
  const oldId = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e01';
  for (const [requestedId, requestedSlug, label, view] of [
    [id, 'relations', 'The Little Prince', '/relations'],
    [oldId, 'works', 'Works', ''],
  ] as const) {
    const client = new QueryClient();
    const request = {
      started: deferred<void>(),
      finish: Promise.resolve(),
      addressOnly: true,
      address: {
        id,
        labels: { en: label },
      },
    };
    bookOverview = request;
    calls.length = 0;
    try {
      const outcome = await Promise.resolve(
        load({
          params: { id: requestedId, slug: requestedSlug },
          deps: {},
          location: { searchStr: '?via=search%2Fone', hash: '#reading' },
          context: { queryClient: client },
          abortController: new AbortController(),
        } as never),
      ).catch((error) => error);
      if (!(outcome instanceof Response)) throw new Error('Expected the canonical redirect');
      const canonical = subjectHref({ id, label }, 'en').href + view;
      expect(outcome.status).toBe(301);
      expect(outcome.headers.get('location')).toBe(`${canonical}?via=search%2Fone#reading`);
      expect(outcome.headers.get('cache-control')).toBe('private, no-store');
      expect(calls.filter(({ path }) => path === '/v1/pages:read')).toHaveLength(1);
      expect(calls.filter(({ path }) => path.startsWith('/v1/subjects/'))).toHaveLength(0);
    } finally {
      bookOverview = undefined;
      client.clear();
    }
  }
});

test('an unavailable overview still uses independently visible identity for the canonical redirect', async () => {
  const { Route } = await import('../src/routes/subjects/$id_.$slug');
  const load = Route.options.loader;
  if (typeof load !== 'function') throw new Error('Expected the overview route loader');
  const id = recordedSubject.subject.id;
  const client = new QueryClient();
  bookOverview = { started: deferred<void>(), finish: Promise.resolve(), outcome: 503 };
  calls.length = 0;
  const canonical = subjectHref({ id, label: recordedSubject.subject.labels.en }, 'en');
  const read = (slug: string) =>
    Promise.resolve(
      load({
        params: { id, slug },
        deps: {},
        location: { searchStr: '?from=search', hash: '' },
        context: { queryClient: client },
        abortController: new AbortController(),
      } as never),
    ).catch((error) => error);
  try {
    const redirect = await read('old-title');
    if (!(redirect instanceof Response)) throw new Error('Expected the canonical redirect');
    expect(redirect.headers.get('location')).toBe(`${canonical.href}?from=search`);
    expect(await read(canonical.params.slug)).toMatchObject({
      status: 503,
      code: 'presentation_not_ready',
      retryAfter: '1',
    });
    expect(calls.filter(({ path }) => path === `/v1/subjects/${id}`)).toHaveLength(2);
  } finally {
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
