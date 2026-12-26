import { expect, test } from 'bun:test';
import { shortenIdentifier } from '../src/components/short-identifier';

test('a reader can distinguish IDs with the same prefix, or even the same two ends', () => {
  const first = '00000000-0000-4000-8000-000000000c402';
  const next = '00000000-0000-4000-8000-000000000c403';
  const middle = '00000000-0000-4000-9000-000000000c402';
  const short = shortenIdentifier(first, [first, next]);
  expect(short.length).toBeLessThan(first.length);
  expect(short).not.toBe(shortenIdentifier(next, [first, next]));
  const distinct = shortenIdentifier(first, [middle]);
  expect(distinct).not.toBe(shortenIdentifier(middle, [first]));
  expect(distinct.length).toBeLessThan(first.length);
  expect(shortenIdentifier(first, [middle, distinct])).not.toBe(distinct);
  expect(shortenIdentifier(first, [short])).not.toBe(short);
  expect(shortenIdentifier('reading-companion-zh-hant')).toBe('reading-companion-zh-hant');
});
