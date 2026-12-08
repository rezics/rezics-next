import { expect, test } from 'bun:test';
import { createIllustrativeHostedBook, illustrativeBookIds as ids } from '../src/books/reader/illustrative-source';
import { readHostedBook } from '../src/books/reader/native-mapper';

test('exact chapter starts both one-row navigation reads before either finishes', async () => {
  const book = createIllustrativeHostedBook('moved');
  const { api } = await book.ready;
  const chapter = await book.chapter(true);
  const started: string[] = [];
  const previousStarted = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const pending = readHostedBook(
    {
      ...api,
      async navigate(id, occurrence, query) {
        expect([id, occurrence, query.revisionId, query.limit]).toEqual([ids.catalogue, ids.reused, ids.release, '1']);
        started.push(query.direction);
        if (query.direction === 'previous') previousStarted.resolve();
        await release.promise;
        return api.navigate(id, occurrence, query);
      },
    },
    { address: chapter, locale: 'en', limit: 40, ancestorLimit: 24 },
    'Native book',
    new AbortController().signal,
  );
  await previousStarted.promise;
  try {
    expect(started).toEqual(['previous', 'next']);
  } finally {
    release.resolve();
  }
  const result = await pending;
  expect(result.state === 'ready' && result.page.kind === 'chapter' && result.page.address).toEqual(chapter);
});

test('a fatal previous response keeps precedence over an earlier next error', async () => {
  const book = createIllustrativeHostedBook();
  const { api } = await book.ready;
  const chapter = await book.chapter();
  const previous = Promise.withResolvers<void>();
  const next = Promise.withResolvers<void>();
  const pending = readHostedBook(
    {
      ...api,
      async navigate(_id, _occurrence, query) {
        if (query.direction === 'next') {
          next.resolve();
          return { state: 'changed' };
        }
        await previous.promise;
        return { state: 'denied' };
      },
    },
    { address: chapter, locale: 'en', limit: 40, ancestorLimit: 24 },
    'Native book',
    new AbortController().signal,
  );
  await next.promise;
  previous.resolve();
  expect(await pending).toEqual({ state: 'denied' });
});

test('an aborted visit never renders a chapter after neighbor reads', async () => {
  const book = createIllustrativeHostedBook('unavailable-navigation');
  const { api } = await book.ready;
  const chapter = await book.chapter(true);
  const controller = new AbortController();
  const result = await readHostedBook(
    {
      ...api,
      async navigate(id, occurrence, query) {
        if (query.direction === 'next') controller.abort();
        return api.navigate(id, occurrence, query);
      },
    },
    { address: chapter, locale: 'en', limit: 40, ancestorLimit: 24 },
    'Native book',
    controller.signal,
  );
  expect(result).toEqual({ state: 'unavailable' });
});

test.each(['contents', 'chapter'] as const)(
  '%s overlaps opening and closing publication reads and waits for both before disclosure',
  async (kind) => {
    const book = createIllustrativeHostedBook('moved');
    const { api } = await book.ready;
    const address = kind === 'chapter' ? await book.chapter(true) : book.contents();
    const started: Array<string | null> = [];
    const frozenStarted = Promise.withResolvers<void>();
    const allowFrozen = Promise.withResolvers<void>();
    const closingStarted = Promise.withResolvers<void>();
    const allowClosing = Promise.withResolvers<void>();
    let finished = false;
    let contentReads = 0;
    const pending = readHostedBook(
      {
        ...api,
        async catalogue(id, query) {
          started.push(query.revisionId ?? null);
          if (started.length === 1) {
            frozenStarted.resolve();
            await allowFrozen.promise;
          }
          if (started.length === 3) {
            closingStarted.resolve();
            await allowClosing.promise;
          }
          return api.catalogue(id, query);
        },
        async children(...args) {
          contentReads++;
          return api.children(...args);
        },
        async resolve(...args) {
          contentReads++;
          return api.resolve(...args);
        },
        ...(api.body
          ? {
              async body(...args: Parameters<NonNullable<typeof api.body>>) {
                contentReads++;
                return api.body!(...args);
              },
            }
          : {}),
      },
      { address, locale: 'en', limit: 40, ancestorLimit: 24 },
      'Native book',
      new AbortController().signal,
    ).finally(() => {
      finished = true;
    });
    await frozenStarted.promise;
    const inFlight = [...started];
    const contentWhileWaiting = contentReads;
    allowFrozen.resolve();
    await closingStarted.promise;
    try {
      expect(started).toEqual([ids.release, null, ids.release, null]);
      expect(contentReads).toBe(1);
      expect(finished).toBe(false);
    } finally {
      allowClosing.resolve();
    }
    const result = await pending;
    expect(inFlight).toEqual([ids.release, null]);
    expect(contentWhileWaiting).toBe(0);
    expect(result.state).toBe('ready');
    expect(contentReads).toBe(1);
    expect(started).toEqual([ids.release, null, ids.release, null]);
  },
);

test('a retained revision change keeps precedence over the concurrent current denial', async () => {
  const book = createIllustrativeHostedBook('moved');
  const { api } = await book.ready;
  const releaseRetained = Promise.withResolvers<void>();
  const retainedStarted = Promise.withResolvers<void>();
  let reads = 0;
  const pending = readHostedBook(
    {
      ...api,
      async catalogue(id, query) {
        if (++reads <= 2) return api.catalogue(id, query);
        if (!query.revisionId) return { state: 'denied' };
        retainedStarted.resolve();
        await releaseRetained.promise;
        return api.catalogue(id, { kind: 'publication' });
      },
    },
    { address: book.contents(), locale: 'en', limit: 40, ancestorLimit: 24 },
    'Native book',
    new AbortController().signal,
  );
  await retainedStarted.promise;
  try {
    expect(reads).toBe(4);
  } finally {
    releaseRetained.resolve();
  }
  expect(await pending).toEqual({ state: 'changed' });
});

test('initial frozen denial takes precedence over an earlier failure of the concurrent current read', async () => {
  const book = createIllustrativeHostedBook('moved');
  const { api } = await book.ready;
  const started: Array<string | null> = [];
  const allowFrozen = Promise.withResolvers<void>();
  const pending = readHostedBook(
    {
      ...api,
      async catalogue(_id, query) {
        started.push(query.revisionId ?? null);
        if (!query.revisionId) return { state: 'changed' };
        await allowFrozen.promise;
        return { state: 'denied' };
      },
      async children() {
        throw new Error('Content cannot start before publication admission');
      },
    },
    { address: book.contents(), locale: 'en', limit: 40, ancestorLimit: 24 },
    'Native book',
    new AbortController().signal,
  );
  allowFrozen.resolve();
  expect(await pending).toEqual({ state: 'denied' });
  expect(started).toEqual([ids.release, null]);
});

test('exact chapter reads frozen neighbors while the first ancestor is still pending', async () => {
  const book = createIllustrativeHostedBook();
  const { api } = await book.ready;
  const chapter = await book.chapter(true);
  const started: string[] = [];
  const ancestorStarted = Promise.withResolvers<void>();
  const releaseAncestor = Promise.withResolvers<void>();
  const pending = readHostedBook(
    {
      ...api,
      async metadata(id, occurrenceId, query) {
        if (occurrenceId === ids.nested) {
          started.push('ancestor');
          ancestorStarted.resolve();
          await releaseAncestor.promise;
        }
        return api.metadata(id, occurrenceId, query);
      },
      async navigate(id, occurrenceId, query) {
        started.push(query.direction);
        return api.navigate(id, occurrenceId, query);
      },
    },
    { address: chapter, locale: 'en', limit: 40, ancestorLimit: 24 },
    'Native book',
    new AbortController().signal,
  );
  await ancestorStarted.promise;
  const inFlight = [...started];
  releaseAncestor.resolve();
  const result = await pending;
  expect(inFlight).toEqual(['ancestor', 'previous', 'next']);
  expect(result.state === 'ready' && result.page.kind === 'chapter' && result.page.address).toEqual(chapter);
});
