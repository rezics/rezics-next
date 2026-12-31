import { expect, mock, test } from 'bun:test';
import type { RecordChanges } from '../src/features/catalogue/recent-subject-changes';
import type { RevisionWindow } from '../src/library/shelf/received-entry-reading/revision-window';

mock.module('cloudflare:workers', () => ({ env: {} }));
const { revisionAfter, revisionWindow } = await import('../src/library/shelf/received-entry-reading/revision-window');
const id = '0192f3a0-6c1e-7b2a-9d4e-000000000001';
const href = '/en/subjects/' + id + '/the-harbor-lanterns';

function read(revisions: number[], next: string | null, head = 12): RecordChanges {
  return {
    kind: 'ready',
    page: {
      id,
      href,
      head,
      next,
      title: { text: 'The Harbor Lanterns', lang: undefined },
      revisions: revisions.map((revision) => ({ revision, kind: 'terms' })),
    },
  };
}

function admitted(result: ReturnType<typeof revisionWindow>): RevisionWindow {
  if (result.state !== 'ready') throw new Error('Expected a disclosed revision window');
  return result.page;
}

test('only an explicit earlier revision narrows the range, including when the new head changed', () => {
  expect(revisionAfter('')).toBe(0);
  expect(revisionAfter(' 6 ')).toBe(6);
  for (const input of ['0', '6.5', '01', '2026-03-02', '1e2', '0x20', '2147483648'])
    expect(revisionAfter(input)).toBeUndefined();
  const first = admitted(revisionWindow(read([12, 11, 10], 'older'), id, 'en', 6));
  const empty = admitted(revisionWindow(read([], 'retry-this', 13), id, 'en', 6, first));
  expect(empty).toMatchObject({ through: 12, latest: 13, added: 0, gap: false, next: 'retry-this' });
  expect(revisionWindow({ kind: 'unavailable' }, id, 'en', 6, empty)).toEqual({ state: 'retry' });
  const last = admitted(revisionWindow(read([8, 7, 6], 'below-bound', 13), id, 'en', 6, empty));
  expect(last).toMatchObject({ through: 12, latest: 13, gap: true, next: null });
  expect(last.rows.map((row) => row.revision)).toEqual([12, 11, 10, 8, 7]);
  expect(last.rows.at(-1)?.href).toBe(href + '/changes?revision=7');
});

test('absence, an older head, a repeated continuation or a changed selection cannot certify completion', () => {
  const range = admitted(revisionWindow(read([12], 'one'), id, 'en', 10));
  expect(revisionWindow({ kind: 'missing' }, id, 'en', 10, range)).toEqual({ state: 'denied' });
  for (const page of [read([11], 'one'), read([12], null), read([11], null, 11)])
    expect(revisionWindow(page, id, 'en', 10, range)).toEqual({ state: 'restart' });
  expect(revisionWindow(read([11], null), id, 'en', 9, range)).toEqual({ state: 'restart' });
  expect(revisionWindow(read([11], null), crypto.randomUUID(), 'en', 10, range)).toEqual({ state: 'restart' });
  expect(admitted(revisionWindow(read([], null), id, 'en', 10, range)).gap).toBe(true);
  expect(admitted(revisionWindow(read([11], 'already-complete'), id, 'en', 10, range))).toMatchObject({
    gap: false,
    next: null,
  });
  expect(admitted(revisionWindow(read([12], 'older'), id, 'en', 12))).toMatchObject({
    rows: [],
    gap: false,
    next: null,
  });
  expect(revisionWindow(read([12], null), id, 'en', 13)).toEqual({ state: 'ahead', head: 12 });
});
