import { expect, test } from 'bun:test';
import { favoriteAddress } from '../src/favorites/address';
import { validateFavoriteRead } from '../src/favorites/contract';
import { afterFootprintWrite, footprintAddress, footprintDays } from '../src/footprint/model';

test('a favorite return carries only the applied order and opaque continuation', () => {
  const address = favoriteAddress({
    sort: 'oldest',
    cursor: 'next+page==',
    title: 'Private',
    note: 'Private',
    post: 'hidden',
  });
  expect(address).toEqual({ sort: 'oldest', cursor: 'next+page==' });
  expect(validateFavoriteRead({ kind: 'list', subject: 'current', ...address })).toEqual({
    kind: 'list',
    subject: 'current',
    sort: 'oldest',
    cursor: 'next+page==',
  });
  expect(favoriteAddress({ sort: ['newest'], cursor: 'a'.repeat(4097) })).toEqual({});
  expect(favoriteAddress({ sort: 'manual', cursor: '' })).toEqual({});
});

test('footprints keep UTC starts, reported days and undated records at native grain', () => {
  const overnight = { startedAt: '2026-12-01T23:59:00Z', endedAt: '2026-12-02T00:01:00Z', durationSeconds: 120 };
  const dated = { day: '2026-12-01', durationSeconds: 0 };
  const unknown = { day: undefined, recordedAt: '2026-12-02T12:00:00Z' };
  expect(footprintDays([overnight, dated, unknown])).toEqual([
    { day: '2026-12-01', entries: [overnight, dated] },
    { day: undefined, entries: [unknown] },
  ]);
  expect(footprintDays([])).toEqual([]);
});

test('provider and activity mutations reset only their own continuation, retaining full scope', () => {
  const address = footprintAddress({
    targetId: '019b37c0-182e-7000-8000-000000000401',
    deviceId: '019b37c0-182e-7000-8000-000000000402',
    fromDay: '2026-11-01',
    beforeDay: '2026-12-01',
    cursor: 'records',
    providerCursor: 'totals',
    add: true,
  });
  expect(afterFootprintWrite(address, true)).toEqual({ ...address, add: undefined, providerCursor: undefined });
  expect(afterFootprintWrite(address, false)).toEqual({ ...address, add: undefined, cursor: undefined });
});
