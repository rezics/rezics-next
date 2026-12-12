import { expect, test } from 'bun:test';
import { createIllustrativeHostedBook, illustrativeBookIds as ids } from '../src/books/reader/illustrative-source';
import type { HostedCatalogueApi, HostedQuery } from '../src/books/reader/native-api';
import { readHostedBook } from '../src/books/reader/native-mapper';

const current = { releaseRevisionId: ids.release, structureRevisionId: ids.structure };
const moved = { releaseRevisionId: ids.currentRelease, structureRevisionId: ids.currentStructure };

async function fixture(state: 'nested' | 'moved' = 'nested') {
  const book = createIllustrativeHostedBook(state);
  const { api } = await book.ready;
  const address = await book.chapter(true);
  const calls: string[] = [];
  const bodies: HostedQuery[] = [];
  const controller = new AbortController();
  function read(options: {
    catalogue?: HostedCatalogueApi['catalogue'];
    expected?: { releaseRevisionId: string; structureRevisionId: string };
    rejectBody?: true;
    images?: () => void;
  } = {}) {
    return readHostedBook(
      {
        ...api,
        async catalogue(id, query) {
          calls.push(query.revisionId ?? 'head');
          return (options.catalogue ?? api.catalogue)(id, query);
        },
        async body(id, occurrence, query) {
          calls.push('body');
          bodies.push(query);
          if (options.rejectBody) return { state: 'denied' };
          const result = await api.resolve(id, occurrence, query);
          if (result.state !== 'ready') return result;
          return { state: 'ready', value: { ...result.value, selectedLanguage: null } };
        },
      },
      { address, locale: 'en', limit: 40, ancestorLimit: 24 },
      'Native book',
      controller.signal,
      () => !controller.signal.aborted,
      options.expected ?? current,
      async () => {
        calls.push('images');
        options.images?.();
      },
    );
  }
  return { read, address, api, calls, bodies, controller };
}

test('an admitted current chapter observes both cuts afresh around every exact body', async () => {
  const f = await fixture();
  const closing = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  let finished = false;
  const result = f.read({
    async catalogue(id, query) {
      if (f.calls.includes('images')) {
        closing.resolve();
        await release.promise;
      }
      return f.api.catalogue(id, query);
    },
  }).finally(() => { finished = true; });
  await closing.promise;
  try {
    expect(f.calls).toEqual(['head', 'body', 'images', 'head']);
    expect(finished).toBe(false);
  } finally {
    release.resolve();
  }
  expect((await result).state).toBe('ready');
  expect((await f.read()).state).toBe('ready');
  expect(f.calls).toEqual(['head', 'body', 'images', 'head', 'head', 'body', 'images', 'head']);
  const body = f.address.selection.body;
  expect(f.bodies).toEqual(Array(2).fill({
    kind: 'publication', revisionId: ids.release,
    targetPostId: body.postId, targetRevisionId: body.revisionId, targetSha256: body.sha256,
  }));
});

test('matching release IDs alone never combine different source structures', async () => {
  const f = await fixture();
  expect(await f.read({
    expected: { ...current, structureRevisionId: ids.currentStructure },
  })).toEqual({ state: 'changed' });
  expect(f.calls).toEqual([ids.release, 'head']);
  expect(f.bodies).toHaveLength(0);
});

test('a historical chapter retains independent opening and closing admissions', async () => {
  const f = await fixture('moved');
  const result = await f.read({ expected: moved });
  expect(result.state === 'ready' && result.page.address).toEqual(f.address);
  expect(f.calls).toEqual([ids.release, 'head', 'body', 'images', ids.release, 'head']);
});

test('a stale route expectation cannot authorize an old release or suppress a retained denial', async () => {
  const f = await fixture('moved');
  expect(await f.read()).toEqual({ state: 'changed' });
  expect(await f.read({
    async catalogue(id, query) {
      if (query.revisionId) return { state: 'denied' };
      return f.api.catalogue(id, query);
    },
  })).toEqual({ state: 'denied' });
  expect(f.calls).toEqual(['head', ids.release, 'head', ids.release]);
  expect(f.bodies).toHaveLength(0);
});

test('a private structure cannot satisfy a public release even when all IDs match', async () => {
  const f = await fixture();
  expect(await f.read({
    async catalogue(id, query) {
      const result = await f.api.catalogue(id, query);
      if (query.revisionId || result.state !== 'ready') return result;
      return { state: 'ready', value: { ...result.value, kind: 'structure' } };
    },
  })).toEqual({ state: 'unavailable' });
  expect(f.calls).toEqual(['head', ids.release]);
});

test('current publication evidence cannot override a private body refusal', async () => {
  const f = await fixture();
  expect(await f.read({ rejectBody: true })).toEqual({ state: 'denied' });
  expect(f.calls).toEqual(['head', 'body']);
});

test.each(['denied', 'changed'] as const)('a %s head during image work discards the body', async (failure) => {
  const f = await fixture();
  let withdrawn = false;
  const result = await f.read({
    images() { withdrawn = true; },
    async catalogue(id, query) {
      const value = await f.api.catalogue(id, query);
      if (!withdrawn || query.revisionId || value.state !== 'ready') return value;
      if (failure === 'denied') return { state: 'denied' };
      return { state: 'ready', value: { ...value.value, sourceRevisionId: ids.currentStructure } };
    },
  });
  expect(result).toEqual({ state: failure });
  expect(f.calls).toEqual(['head', 'body', 'images', 'head', ids.release]);
});

test('retirement at the closing read prevents any follow-up dispatch', async () => {
  const f = await fixture();
  const result = await f.read({
    async catalogue(id, query) {
      if (f.calls.includes('images')) f.controller.abort();
      return f.api.catalogue(id, query);
    },
  });
  expect(result).toEqual({ state: 'unavailable' });
  expect(f.calls).toEqual(['head', 'body', 'images', 'head']);
});
