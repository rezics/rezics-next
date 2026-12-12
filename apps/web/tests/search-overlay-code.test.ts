import { expect, test } from 'bun:test';
import { SEARCH_VISIT_ADDRESS_CHARACTER_LIMIT } from '../src/search/search-input/intake';
import { searchOverlayHref } from '../src/search/search-overlay-address';
import { prepareSubmittedSearch } from '../src/search/search-overlay-code';

test('a submitted overlay starts both code requests even while the first one is pending', async () => {
  const starts: string[] = [];
  const held = Promise.withResolvers<never>();
  const overlay = () => {
    starts.push('overlay');
    return held.promise;
  };
  const view = async () => {
    starts.push('view');
    throw new Error('A cancelled visit has no consumer');
  };
  const href = searchOverlayHref('/zh-Hant/books?tab=all', new URLSearchParams({ q: '賈寶玉' }));
  prepareSubmittedSearch(href, overlay, view);
  expect(starts).toEqual(['overlay', 'view']);
  held.reject(new Error('Cancelled'));
  await Promise.resolve();
  prepareSubmittedSearch(href, overlay, view);
  expect(starts).toEqual(['overlay', 'view', 'overlay', 'view']);
});

test('ordinary navigation and input recovery do not request result code in advance', () => {
  let calls = 0;
  const load = async () => {
    calls++;
    throw new Error('Unexpected load');
  };
  for (const href of [
    '/en/books?q=book',
    '/en/books#chapter',
    searchOverlayHref('/en/books', '?q=first&q=second'),
    searchOverlayHref('/en/books', '?q=book&syntax=unsupported'),
    searchOverlayHref('/' + 'x'.repeat(SEARCH_VISIT_ADDRESS_CHARACTER_LIMIT), '?q=book'),
  ])
    prepareSubmittedSearch(href, load, load);
  expect(calls).toBe(0);
});
