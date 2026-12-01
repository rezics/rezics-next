import { expect, test } from 'bun:test';
import {
  bindOwnerWinnerSeal,
  readOwnerWinnerSeal,
  type OwnerWinnerSeal,
} from '../../src/library/identity-owner-winner-seal.ts';

test('an owner winner is bound to the exact RAW digest without treating old RAW seals as winner proof', () => {
  const proof: OwnerWinnerSeal = {
    state: 'matched',
    version: 1,
    rawDigest: 'a'.repeat(64),
    digest: 'b'.repeat(64),
  };
  const prefix = ['capture', 'generation', 'done', null, null, '4', 'raw'];
  const frontier = [...prefix, bindOwnerWinnerSeal(proof)];

  expect(readOwnerWinnerSeal(proof, frontier)).toEqual(proof);
  expect(readOwnerWinnerSeal(null, [...prefix, proof.rawDigest])).toBeNull();
  expect(readOwnerWinnerSeal(proof, [...prefix, proof.rawDigest])).toBeNull();
  expect(readOwnerWinnerSeal({ ...proof, digest: 'c'.repeat(64) }, frontier)).toBeNull();
  expect(readOwnerWinnerSeal({ ...proof, rawDigest: 'c'.repeat(64) }, frontier)).toBeNull();
  expect(readOwnerWinnerSeal({ ...proof, version: 2 }, frontier)).toBeNull();
  expect(readOwnerWinnerSeal({ ...proof, state: 'verifying' }, frontier)).toBeNull();
});
