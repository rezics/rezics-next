import { expect, test } from 'bun:test';
import {
  admittedPollDirectoryReturn,
  pollDirectoryAnchor,
  pollDirectoryHref,
  pollDirectoryReturnHref,
  pollDirectorySearch,
} from '../src/community/realm-community/polls-address';
import { threadHref, threadLocation, threadSearch } from '../src/threads/thread-href';

const realmId = '0192f3a0-6c1e-7b2a-9d4e-000000000001';
const otherRealmId = '0192f3a0-6c1e-7b2a-9d4e-000000000002';
const thread = { id: '0192f3a0-6c1e-7b2a-9d4e-000000000003', title: 'Choose the next book' };
const origin = 'https://web.test';

test('the canonical Thread and renamed slug preserve the exact directory filter and cursor on return', () => {
  const cursor = 'v1.opaque-frontier_b4';
  const supplied = pollDirectoryReturnHref('en', realmId, { status: 'closed', cursor });
  const fromDirectory = new URL(
    threadLocation('en', thread, undefined, undefined, undefined, undefined, supplied),
    origin,
  );

  expect(fromDirectory.pathname).toBe(`/en${threadHref(thread)}`);
  expect(fromDirectory.hash).toBe(`#${pollDirectoryAnchor}`);
  const search = threadSearch(Object.fromEntries(fromDirectory.searchParams));
  expect(search).toEqual({ pollReturn: supplied });
  const renamed = { ...thread, title: 'Choose a short book' };
  const canonical = new URL(
    threadLocation('en', renamed, undefined, undefined, undefined, undefined, search.pollReturn),
    origin,
  );
  expect(canonical.pathname).toBe(`/en${threadHref(renamed)}`);
  const returned = admittedPollDirectoryReturn(canonical.searchParams.get('pollReturn'), { locale: 'en', realmId });
  expect(returned).toBe(supplied);
  expect(pollDirectorySearch(Object.fromEntries(new URL(returned!, origin).searchParams))).toEqual({
    status: 'closed',
    cursor,
  });
});

test('poll navigation drops the old frontier on filtering and keeps the mounted Space path', () => {
  const path = '/en/realms/by-address/readers';
  expect(pollDirectoryHref(path, { status: 'open' })).toBe(`${path}?view=polls&pollStatus=open`);
  expect(pollDirectorySearch({ node: 'boards', cursor: 'realm-shelf' })).toEqual({ status: 'open' });
});

test('a Thread accepts a poll return only for its current native Realm and locale', () => {
  const location = pollDirectoryReturnHref('en', realmId, { status: 'open' });
  expect(admittedPollDirectoryReturn(location, { locale: 'en', realmId })).toBe(location);
  expect(admittedPollDirectoryReturn(location, { locale: 'en', realmId: otherRealmId })).toBeUndefined();
  expect(admittedPollDirectoryReturn(location, { locale: 'ja', realmId })).toBeUndefined();
  expect(admittedPollDirectoryReturn(location, { locale: 'en', realmId: null })).toBeUndefined();

  for (const invalid of [
    `${origin}${location}`,
    `//web.test${location}`,
    `${location}&pollStatus=closed`,
    `${location}&returnTo=%2Fsettings`,
    `${location}&pollCursor=%0A`,
    `${location}&pollCursor=${'x'.repeat(4097)}`,
    `${location}#other`,
  ]) {
    expect(threadSearch({ pollReturn: invalid }).pollReturn).toBeUndefined();
  }
});
