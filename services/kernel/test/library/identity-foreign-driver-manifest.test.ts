import { expect, test } from 'bun:test';
import {
  foreignLibraryDriverManifest,
  readForeignLibraryDriverManifest,
  recordForeignLibraryDriverEffect,
} from '../../src/library/identity-foreign-driver-manifest.ts';

const seal = 'a'.repeat(64);
const native = (partition: number, position: bigint) => ({
  partition,
  epoch: 2,
  position,
  transactionId: '00000000-0000-4000-8000-000000000001',
});

test('the private Everything role manifest retains six fixed lanes and their independent native receipts', () => {
  const manifest = foreignLibraryDriverManifest(seal);
  expect(manifest.drivers.map(({ driver, applicable, effects }) => [driver, applicable, effects])).toEqual([
    ['member', false, '0'],
    ['entry', true, '0'],
    ['label', true, '0'],
    ['session', true, '0'],
    ['copy', true, '0'],
    ['output', false, '0'],
  ]);
  const receipt = {
    role: 'entry' as const,
    disposition: 'NEW' as const,
    effectKey: 'library-native:' + 'b'.repeat(64),
    accepted: native(3, 10n),
    applied: native(3, 11n),
    control: native(1, 12n),
  };
  const recorded = recordForeignLibraryDriverEffect(manifest, receipt)!;
  expect(recorded.drivers[1]?.effects).toBe('1');
  expect(recorded.drivers[1]?.digest).not.toBe(manifest.drivers[1]?.digest);
  expect(recorded.drivers[2]).toBe(manifest.drivers[2]);
  expect(recordForeignLibraryDriverEffect(manifest, { ...receipt, role: 'member' })).toBeNull();
  expect(recordForeignLibraryDriverEffect(manifest, { ...receipt, control: native(1, 13n) })).not.toEqual(recorded);
  expect(readForeignLibraryDriverManifest(recorded, seal)).toEqual(recorded);
  expect(readForeignLibraryDriverManifest(recorded, 'b'.repeat(64))).toBeNull();
  expect(readForeignLibraryDriverManifest({ ...recorded, drivers: recorded.drivers.slice(1) }, seal)).toBeNull();
  const wrongZero = recorded.drivers.map((role) => (role.driver === 'entry' ? { ...role, effects: '0' } : role));
  expect(readForeignLibraryDriverManifest({ ...recorded, drivers: wrongZero }, seal)).toBeNull();
});

test('only committed first-apply receipts advance the first-apply fold for their driver', () => {
  const initial = foreignLibraryDriverManifest(seal);
  const receipt = {
    role: 'entry' as const,
    effectKey: 'library-native:' + 'c'.repeat(64),
    accepted: native(3, 10n),
    applied: native(3, 11n),
    control: native(1, 12n),
  };
  const addition = recordForeignLibraryDriverEffect(initial, { ...receipt, disposition: 'NEW' })!;
  const first = recordForeignLibraryDriverEffect(addition, { ...receipt, disposition: 'first-apply' })!;
  const entry = first.drivers[1]!;
  expect(addition.drivers[1]?.firstApplyDigest).toBe(initial.drivers[1]?.firstApplyDigest);
  expect(entry).toMatchObject({ effects: '2', firstApplyEffects: '1' });
  expect(entry.firstApplyDigest).not.toBe(initial.drivers[1]?.firstApplyDigest);
  expect(first.drivers[2]).toBe(addition.drivers[2]);
  expect(readForeignLibraryDriverManifest(first, seal)).toEqual(first);
  const withEntry = (value: unknown) => ({
    ...first,
    drivers: first.drivers.map((row) => (row === entry ? value : row)),
  });
  expect(readForeignLibraryDriverManifest(withEntry({ ...entry, firstApplyEffects: '3' }), seal)).toBeNull();
  expect(readForeignLibraryDriverManifest(withEntry({ ...entry, firstApplyEffects: '0' }), seal)).toBeNull();
  expect(readForeignLibraryDriverManifest(withEntry({ ...entry, firstApplyDigest: undefined }), seal)).toBeNull();
});
