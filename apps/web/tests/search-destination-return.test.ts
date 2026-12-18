import { afterAll, expect, test } from 'bun:test';
import {
  rememberSearchDestination,
  restoreSearchDestination,
  retireSearchDestination,
} from '../src/search/search-destination-return';
import { parseRetryAfterDeadline } from '../src/kernel/retry-after';
import { narrowSearchRetryAt } from '../src/search/search-recovery';

const previous = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
const memory = new Map<string, string>();
Object.defineProperty(globalThis, 'sessionStorage', {
  configurable: true,
  value: {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => memory.set(key, value),
    removeItem: (key: string) => memory.delete(key),
  },
});

afterAll(() => {
  if (previous) Object.defineProperty(globalThis, 'sessionStorage', previous);
  else Reflect.deleteProperty(globalThis, 'sessionStorage');
});

test('only the exact Search address can restore its cursor across section anchors', () => {
  memory.clear();
  const visit = rememberSearchDestination({
    href: '/en/search?q=lantern&cursor=opaque',
    locale: 'en',
    reader: 'account:reader',
    cursor: 'opaque',
  });
  const owner = { locale: 'en', reader: 'account:reader' };
  for (const href of [
    '/en?cursor=host',
    '/en/search/releases?q=lantern&cursor=opaque',
    '/en/search?q=lantern&cursor=other',
    '/en/search?q=other&cursor=opaque',
  ]) {
    expect(restoreSearchDestination({ ...owner, href })).toBeNull();
  }
  expect(restoreSearchDestination({ ...owner, href: visit.href })).toEqual(visit);
  expect(restoreSearchDestination({ ...owner, href: visit.href + '#search-results' })).toEqual(visit);
});

test('reader or locale replacement retires the remembered destination and late restore', () => {
  memory.clear();
  rememberSearchDestination({ href: '/en/search', locale: 'en', reader: 'account:a' });
  expect(restoreSearchDestination({ href: '/en/search', locale: 'ja', reader: 'account:a' })).toBeNull();
  expect(restoreSearchDestination({ href: '/en/search', locale: 'en', reader: 'account:a' })).toBeNull();
  rememberSearchDestination({ href: '/en/search', locale: 'en', reader: null });
  expect(restoreSearchDestination({ href: '/en/search', locale: 'en', reader: 'account:a' })).toBeNull();
  expect(restoreSearchDestination({ href: '/en/search', locale: 'en', reader: null })).toBeNull();
  rememberSearchDestination({ href: '/en/search', locale: 'en', reader: null });
  retireSearchDestination();
  expect(restoreSearchDestination({ href: '/en/search', locale: 'en', reader: null })).toBeNull();
});

test('overlapping retry delays respect the later deadline', () => {
  expect(narrowSearchRetryAt(2000, 5000)).toBe(5000);
  expect(narrowSearchRetryAt(5000, 2000)).toBe(5000);
  expect(narrowSearchRetryAt(undefined, 2000)).toBe(2000);
  expect(parseRetryAfterDeadline('2', 1000)).toBe(3000);
});
