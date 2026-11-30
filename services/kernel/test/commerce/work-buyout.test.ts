import { expect, test } from 'bun:test';
import {
  decodeWorkBuyoutTerms,
  sameWorkBuyoutRelease,
  workBuyoutAcquisitionKey,
} from '../../src/commerce/work-buyout.ts';

const id = (n: number, route = '0002') => `00000000-0000-8000-8000-${route}${n.toString(16).padStart(8, '0')}`;
const scope = { workId: id(1), programmeId: id(2) };
const terms = {
  kind: 'work-buyout-v1',
  ...scope,
  phase: 'early-access',
  delivery: 'current-and-future-eligible-releases',
};

test('Work buyout binds exact scoped terms and early access graduates without another acquisition key', () => {
  const early = decodeWorkBuyoutTerms(terms);
  const complete = decodeWorkBuyoutTerms({ ...terms, phase: 'complete' });
  expect(early.phase).not.toBe(complete.phase);
  expect(workBuyoutAcquisitionKey(early)).toBe(workBuyoutAcquisitionKey(complete));
  expect(workBuyoutAcquisitionKey(early)).not.toBe(workBuyoutAcquisitionKey({ ...scope, programmeId: id(3) }));
  expect(() => decodeWorkBuyoutTerms({ ...terms, language: 'en' })).toThrow();
  expect(() => decodeWorkBuyoutTerms({ ...terms, programmeId: id(2, '0003') })).toThrow();
  expect(() => decodeWorkBuyoutTerms({ ...terms, delivery: 'fixed-content-edition' })).toThrow();
});

test('a current translation or future chapter may share acquisition scope but must independently match exact delivery', () => {
  const release = (offset: number) => ({
    ...scope,
    catalogueId: id(offset, '0003'),
    publicationRevisionId: id(offset + 1, '0003'),
    occurrenceId: id(offset + 2, '0003'),
    targetPostId: id(offset + 3, '0004'),
    targetRevisionId: id(offset + 4, '0004'),
    targetSha256: 'a'.repeat(64),
  });
  const original = release(10);
  const subsequent = release(20);
  expect(sameWorkBuyoutRelease(scope, original, { ...original })).toBe(true);
  expect(sameWorkBuyoutRelease(scope, subsequent, { ...subsequent })).toBe(true);
  expect(sameWorkBuyoutRelease(scope, subsequent, original)).toBe(false);
  expect(sameWorkBuyoutRelease(scope, original, { ...original, targetSha256: 'b'.repeat(64) })).toBe(false);
  expect(sameWorkBuyoutRelease(scope, original, { ...original, workId: id(3) })).toBe(false);
  expect(sameWorkBuyoutRelease(scope, original, { ...original, programmeId: id(3) })).toBe(false);
  expect(sameWorkBuyoutRelease(scope, original, { ...original, occurrenceId: id(99) })).toBe(false);
});

test('identical reference claims cannot bypass the native publication and source route requirements', () => {
  const selected = {
    ...scope,
    catalogueId: id(10, '0011'),
    publicationRevisionId: id(11, '0011'),
    occurrenceId: id(12, '0011'),
    targetPostId: id(13, '0091'),
    targetRevisionId: id(14, '0091'),
    targetSha256: 'a'.repeat(64),
  };
  // Catalogue and source need not share either the Work route or one another's route.
  expect(sameWorkBuyoutRelease(scope, selected, { ...selected })).toBe(true);
  for (const conflicting of [
    { publicationRevisionId: id(11, '0012') },
    { occurrenceId: id(12, '0012') },
    { targetRevisionId: id(14, '0092') },
  ]) {
    const impossible = { ...selected, ...conflicting };
    // A Work and Content adapter returning the same impossible tuple is still not valid evidence.
    expect(sameWorkBuyoutRelease(scope, impossible, { ...impossible })).toBe(false);
  }
});
