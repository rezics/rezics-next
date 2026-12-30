import { expect, test } from 'bun:test';
import { createBookTitleSearch, type BookReadRequest, type HostedBookSource } from '@rezics/reader';
import { contentsExample } from '../src/stories/book/reader/reader-contents-source';

test('a common title reaches the last result and returns without copying or replaying earlier pages on retry', async () => {
  const { source, address } = contentsExample('flat', [1]);
  let calls = 0;
  let fail = true;
  let lastCursor: string | null = null;
  const search = createBookTitleSearch(
    {
      ...source,
      async searchContents(request, signal) {
        calls++;
        lastCursor = request.cursor;
        if (fail && lastCursor === '9800') {
          fail = false;
          throw new Error('Interrupted');
        }
        return source.searchContents!(request, signal);
      },
    },
    address,
    'zh-Hant',
    '章',
    () => true,
  );
  const stop = search.connect();
  try {
    let recopied = 0;
    let peak = 0;
    for (let i = 0; i < 500; i++) {
      const previous = search.getSnapshot().pages;
      await search.load('after');
      if (i === 490) {
        expect(search.getSnapshot().after).toBe('failed');
        expect(search.getSnapshot().pages).toBe(previous);
        await search.load('after');
        expect(lastCursor).toBe('9800');
      }
      const { pages } = search.getSnapshot();
      const newest = pages.at(-1)!;
      expect(newest.map((row) => row.occurrenceId)).toEqual(
        Array.from({ length: 20 }, (_, j) => String(i * 20 + j + 1)),
      );
      for (const page of pages) if (page !== newest && !previous.includes(page)) recopied += page.length;
      peak = Math.max(
        peak,
        pages.reduce((total, page) => total + page.length, 0),
      );
      if (i === 249 || i === 499) {
        expect(recopied).toBe(0);
        expect(peak).toBeLessThanOrEqual(120);
      }
    }
    expect(calls).toBe(501);
    expect(search.getSnapshot().after).toBe('end');
    expect(search.getSnapshot().before).toBe('more');
    for (let i = 0; i < 500 && search.getSnapshot().before !== 'end'; i++) await search.load('before');
    expect(search.getSnapshot().before).toBe('end');
    expect(search.getSnapshot().pages[0]?.[0]?.occurrenceId).toBe('1');
    expect(search.getSnapshot().after).toBe('more');
  } finally {
    stop();
  }
});

test('an empty batch offers continuation until the late indexed title appears', async () => {
  const { source, address } = contentsExample('flat', [1]);
  const search = createBookTitleSearch(source, address, 'zh-Hant', '雪夜來信', () => true);
  const stop = search.connect();
  try {
    await search.load('after');
    expect(search.getSnapshot()).toMatchObject({ pages: [], after: 'paused' });
    for (let i = 0; i < 63 && search.getSnapshot().after !== 'end'; i++) await search.load('after');
    expect(search.getSnapshot().after).toBe('end');
    expect(
      search
        .getSnapshot()
        .pages.flat()
        .map((row) => row.occurrenceId),
    ).toEqual(['8000']);
  } finally {
    stop();
  }
});

test('sparse metadata search keeps hits from the interrupted batch and can enter an evicted volume from its tail', async () => {
  const { source: fixture, address } = contentsExample('nested', [2, 2, 2, 3]);
  let calls = 0;
  let failure: BookReadRequest | undefined;
  let retry: BookReadRequest | undefined;
  let previousVolume = false;
  const source: HostedBookSource = {
    ...fixture,
    async read(input, signal) {
      if (input.address.kind !== 'contents') throw new Error('Unexpected body read');
      calls++;
      if (calls === 5) {
        failure = input;
        return { state: 'unavailable' };
      }
      if (calls === 6) retry = input;
      if (input.outlineWindow === 'last' && input.address.parentOccurrenceId === '1.1') previousVolume = true;
      return fixture.read(input, signal);
    },
  };
  const search = createBookTitleSearch(source, address, 'zh-Hant', '第1節', () => true);
  const stop = search.connect();
  const advance = async (side: 'before' | 'after') => {
    const start = calls;
    await search.load(side);
    expect(calls - start).toBeLessThanOrEqual(8);
    const rows = search.getSnapshot().pages.flat();
    expect(rows.length).toBeLessThanOrEqual(120);
    const ids = rows.map((row) => row.occurrenceId);
    expect(new Set(ids).size).toBe(ids.length);
    return ids;
  };
  try {
    expect(await advance('after')).toEqual(['1.1.1.1']);
    expect(search.getSnapshot().after).toBe('failed');
    let ids = await advance('after');
    expect(retry).toEqual(failure);
    expect(ids.slice(0, 2)).toEqual(['1.1.1.1', '1.1.2.1']);
    for (let i = 0; i < 70 && ids[0]!.startsWith('1.1.'); i++) ids = await advance('after');
    expect(ids[0]!).toStartWith('1.2.');
    for (let i = 0; i < 70 && search.getSnapshot().before !== 'end'; i++) ids = await advance('before');
    expect(previousVolume).toBe(true);
    expect(search.getSnapshot().before).toBe('end');
    expect(ids.slice(30, 34)).toEqual(['1.1.31.1', '1.1.32.1', '1.2.1.1', '1.2.2.1']);
  } finally {
    stop();
  }
});

test('readable volumes and repeated titles stay distinct until the admission changes', async () => {
  const { source, address } = contentsExample('mixed', [5]);
  let retire = () => {};
  const search = createBookTitleSearch(
    {
      ...source,
      subscribe(listener) {
        retire = listener;
        return () => {};
      },
    },
    address,
    'zh-Hant',
    '信',
    () => true,
  );
  const stop = search.connect();
  try {
    await search.load('after');
    const result = search.getSnapshot();
    expect(result.after).toBe('end');
    expect(result.pages.flat().map((row) => row.occurrenceId)).toEqual(['2', '4', '5']);
    retire();
    expect(search.getSnapshot()).toMatchObject({ pages: [], retired: true });
  } finally {
    stop();
  }
});
