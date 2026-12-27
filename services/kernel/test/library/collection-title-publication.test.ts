import { expect, test } from 'bun:test';
import { titlePrefix } from '../../src/library/collection-title-publication.ts';

const key = (i: number) => '018f0000-0000-7000-8000-' + String(i).padStart(12, '0');
const rows = Array.from({ length: 100 }, (_, i) => ({ pos: 2, build: key(i + 1) }));
const changes = [
  { id: key(20), stamp: '4' },
  { id: key(21), stamp: '6' },
];

test('a full reverse page seals only preceding changes and retains the original ceiling after an overwrite', () => {
  const first = titlePrefix('3', '5', changes, null, rows);
  expect(first.stamp).toBe('4');
  expect(first.pending).toEqual({ subject: key(21), mark: '6', through: '5', resume: key(100) });
  const { subject, mark, through, resume } = first.pending!;
  const held = [{ id: subject, stamp: mark }];
  expect(() => titlePrefix(first.stamp, through, held, resume, [{ pos: 1, build: resume }])).toThrow();
  const last = titlePrefix(first.stamp, through, held, resume, [{ pos: 1, build: key(101) }]);
  expect(last).toEqual({ stamp: '5', pending: null, targets: [{ subject, mark: '6', build: key(101) }] });
});

test('a miss-only packet advances once and a full final fibre still owes the empty probe', () => {
  expect(titlePrefix('3', '6', changes, null, [])).toEqual({ stamp: '6', pending: null, targets: [] });
  const exact = titlePrefix('3', '6', changes, null, rows);
  expect(exact.stamp).toBe('4');
  expect(titlePrefix('4', '6', [changes[1]!], exact.pending!.resume, [])).toEqual({
    stamp: '6',
    pending: null,
    targets: [],
  });
});
