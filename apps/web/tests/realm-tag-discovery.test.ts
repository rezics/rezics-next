import { expect, test } from 'bun:test';
import type { RealmThreadTagPage } from '@rezics/client';
import {
  matchesTagSelection,
  realmTagAddress,
  selectTag,
  tagsHref,
} from '../src/community/realm-community/tag-address';

const path = '/en/realms/by-address/readers';
const realmId = '0192f3a0-6c1e-7b2a-9d4e-000000000050';
const tag = '0192f3a0-6c1e-7b2a-9d4e-000000000051';
const other = '0192f3a0-6c1e-7b2a-9d4e-000000000052';
const address = { tag, tagCursor: 'directory-a', threadCursor: 'results-b' };
const page = {
  realmId,
  tags: [{ id: other, name: 'Travel', minimumTopicCount: 2 }],
  nextTagCursor: 'directory-b',
  selection: { id: tag, name: 'Notes', discussions: [], nextThreadCursor: null },
} satisfies RealmThreadTagPage;

test('the directory cursor and a selection outside that window survive navigation independently', () => {
  const href = tagsHref(path, address);
  expect(href).toBe(`${path}?view=tags&tag=${tag}&tagCursor=directory-a&threadCursor=results-b`);
  expect(realmTagAddress(new URL(href, 'https://web.test').searchParams)).toEqual(address);
  expect(matchesTagSelection(page, realmId, address)).toBe(true);
  expect(tagsHref(path, { ...address, tagCursor: page.nextTagCursor })).toContain(
    'tagCursor=directory-b&threadCursor=results-b',
  );
  expect(selectTag(address, other)).toEqual({ tag: other, tagCursor: 'directory-a' });
  expect(tagsHref(path, selectTag(address, other))).not.toContain('threadCursor');
});

test('malformed, repeated and orphaned positions cannot silently request a different window', () => {
  for (const suffix of [
    'tagCursor=',
    'threadCursor=bad+',
    'threadCursor=a&threadCursor=b',
    'tagCursor=' + 'a'.repeat(4097),
  ])
    expect(realmTagAddress(new URLSearchParams(`tag=${tag}&${suffix}`))).toEqual({ tag, expired: true });
  expect(realmTagAddress(new URLSearchParams('threadCursor=alone'))).toEqual({ expired: true });
  expect(realmTagAddress(new URLSearchParams(`tag=${tag}&tag=${other}`))).toEqual({ expired: true });
});

test('a tag page must belong to this Realm and exact selection and cannot repeat its frontier', () => {
  expect(matchesTagSelection(page, other, address)).toBe(false);
  expect(matchesTagSelection(page, realmId, { tag: other })).toBe(false);
  expect(matchesTagSelection(page, realmId, {})).toBe(false);
  expect(matchesTagSelection({ ...page, nextTagCursor: address.tagCursor }, realmId, address)).toBe(false);
  expect(
    matchesTagSelection(
      { ...page, selection: { ...page.selection, nextThreadCursor: address.threadCursor } },
      realmId,
      address,
    ),
  ).toBe(false);
  expect(matchesTagSelection({ ...page, selection: null }, realmId, address)).toBe(true);
  expect(matchesTagSelection({ ...page, tags: [{ ...page.tags[0]!, minimumTopicCount: 0 }] }, realmId, address)).toBe(
    false,
  );
});
