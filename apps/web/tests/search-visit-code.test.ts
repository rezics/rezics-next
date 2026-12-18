import { expect, test } from 'bun:test';
import { SEARCH_VISIT_ADDRESS_CHARACTER_LIMIT } from '../src/search/search-input/intake';
import { searchPageHref } from '../src/search/search-address';
import { prepareSubmittedSearch } from '../src/search/search-visit-code';

test('a submitted visit starts both code requests even while the first one is pending', async () => {
  const starts: string[] = [];
  const held = Promise.withResolvers<never>();
  const visit = () => {
    starts.push('visit');
    return held.promise;
  };
  const view = async () => {
    starts.push('view');
    throw new Error('A cancelled visit has no consumer');
  };
  const href = searchPageHref('zh-Hant', new URLSearchParams({ q: '賈寶玉' }));
  prepareSubmittedSearch(href, visit, view);
  expect(starts).toEqual(['visit', 'view']);
  held.reject(new Error('Cancelled'));
  await Promise.resolve();
  prepareSubmittedSearch(href, visit, view);
  expect(starts).toEqual(['visit', 'view', 'visit', 'view']);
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
    searchPageHref('en', '?q=first&q=second'),
    searchPageHref('en', '?q=book&syntax=unsupported'),
    searchPageHref('/' + 'x'.repeat(SEARCH_VISIT_ADDRESS_CHARACTER_LIMIT), '?q=book'),
  ])
    prepareSubmittedSearch(href, load, load);
  expect(calls).toBe(0);
});
