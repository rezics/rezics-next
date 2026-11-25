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
