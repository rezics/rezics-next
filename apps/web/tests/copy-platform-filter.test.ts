import { expect, test } from 'bun:test';
import { copiesAddress, copiesLocationSearch, matchesInventory, sameCopiesAddress } from '../src/library/copies-query';
import { copyInventoryReturnHref } from '../src/library/copy-reading-context/navigation';

test('private platform filters cannot be dropped on invalid input or escape through public return links', () => {
  const steam = '00000000-0000-7000-8000-112200000004';
  const gog = '00000000-0000-7000-8000-112200000005';
  const filter = copiesAddress({ platformId: steam, status: 'owned', location: 'Desk', cursor: 'private' }, 'en');
  const copy = { platformId: steam, status: 'owned', location: 'Desk' };
  expect(copiesLocationSearch(filter)).toEqual({ platformId: steam, location: 'Desk' });
  expect(sameCopiesAddress(filter, { ...filter, platformId: gog })).toBe(false);
  expect(matchesInventory(copy, filter)).toBe(true);
  expect(matchesInventory({ ...copy, platformId: gog }, filter)).toBe(false);
  expect(matchesInventory({ ...copy, status: 'ordered' }, filter)).toBe(false);
  expect(copyInventoryReturnHref(filter, 'en')).toBe('/en/library/copies?status=owned');
  expect(copiesAddress({ platformId: 'Steam' }, 'en').issue).toBe('platform');
});
