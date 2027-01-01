import { expect, test } from 'bun:test';
import { readResourceWindow, type ResourceRead } from './read-window';

test('empty scans stop at the budget and cannot return a consumed folder token on a later page', async () => {
  const consumed = new Set<string>();
  const signal = new AbortController().signal;
  const visits: string[] = [];
  const scan: ResourceRead<string> = async (cursor = '0') => {
    visits.push(cursor);
    return { items: [], next: cursor === '4' ? '2' : String(Number(cursor) + 1) };
  };
  const first = await readResourceWindow(scan, [], signal, consumed);
  expect(first.next).toBe('4');
  await expect(readResourceWindow(scan, [first.next!], signal, consumed)).rejects.toThrow('page repeated');
  await expect(readResourceWindow(scan, [first.next!], signal, consumed)).rejects.toThrow('moved on');
  expect(visits).toEqual(['0', '1', '2', '3', '4']);
});

test('the next team, incomplete scan and retired picker never authorize another IPC', async () => {
  const visit = new AbortController();
  const calls: (string | undefined)[] = [];
  for (const stop of [{ nextTeam: true }, { incomplete: true }]) {
    const page = { items: [], next: 'hold', ...stop };
    expect(
      await readResourceWindow(
        async (cursor) => {
          calls.push(cursor);
          return page;
        },
        [],
        visit.signal,
      ),
    ).toEqual(page);
  }
  const reply = Promise.withResolvers<{ items: string[]; next: string }>();
  const result = readResourceWindow(
    (cursor) => {
      calls.push(cursor);
      return reply.promise;
    },
    ['held'],
    visit.signal,
  );
  visit.abort();
  reply.resolve({ items: [], next: 'elsewhere' });
  await expect(result).rejects.toThrow();
  expect(calls).toEqual([undefined, undefined, 'held']);
});
