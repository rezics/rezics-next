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
const discussion = {
  id: '0192f3a0-6c1e-7b2a-9d4e-000000000053',
  boardId: '0192f3a0-6c1e-7b2a-9d4e-000000000054',
  title: null,
};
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
  expect(matchesTagSelection(page, realmId, { ...address, tag: other })).toBe(false);
  const first = { ...page, selection: { ...page.selection, discussions: [discussion] } };
  expect(matchesTagSelection(first, realmId, {})).toBe(false);
  expect(matchesTagSelection({ ...page, nextTagCursor: address.tagCursor }, realmId, address)).toBe(false);
  expect(
    matchesTagSelection(
      { ...page, selection: { ...page.selection, discussions: [discussion], nextThreadCursor: address.threadCursor } },
      realmId,
      address,
    ),
  ).toBe(false);
  expect(matchesTagSelection({ ...page, selection: null }, realmId, address)).toBe(true);
  expect(matchesTagSelection({ ...page, tags: [{ ...page.tags[0]!, minimumTopicCount: 0 }] }, realmId, address)).toBe(
    false,
  );
});

// Exercise untrusted response values before the transport admits a page.
function accepts(candidate: unknown) {
  return matchesTagSelection(candidate as RealmThreadTagPage, realmId, address);
}

test('directory identity follows Concept IDs and agrees with a selected label exactly', () => {
  const notes = { id: tag, name: 'Notes', minimumTopicCount: 1 };
  const namesake = { id: other, name: 'Notes' };
  expect(accepts({ ...page, tags: [notes, namesake] })).toBe(true);
  expect(accepts({ ...page, tags: [notes, notes] })).toBe(false);
  expect(accepts({ ...page, tags: [namesake, ...page.tags] })).toBe(false);
  expect(accepts({ ...page, tags: [{ ...notes, name: 'notes' }] })).toBe(false);
  expect(accepts({ ...page, tags: [{ ...notes, name: 'Notes ' }] })).toBe(false);
});

test('only a resumed selection may have no remaining discussions and neither empty window can advance', () => {
  const empty = { ...page, tags: [], nextTagCursor: null };
  expect(accepts(empty)).toBe(true);
  expect(accepts({ ...empty, selection: null })).toBe(true);
  expect(matchesTagSelection(empty, realmId, { tag })).toBe(false);
  expect(accepts({ ...page, tags: [] })).toBe(false);
  expect(accepts({ ...page, selection: { ...page.selection, nextThreadCursor: 'results-c' } })).toBe(false);
});

test('different discussions can share a Board and title but the same Thread cannot appear twice', () => {
  const second = { ...discussion, id: '0192f3a0-6c1e-7b2a-9d4e-000000000055' };
  const selection = { ...page.selection, discussions: [discussion, second], nextThreadCursor: 'results-c' };
  expect(accepts({ ...page, selection })).toBe(true);
  expect(matchesTagSelection({ ...page, selection }, realmId, { tag })).toBe(true);
  for (const repeated of [discussion, { ...discussion, boardId: second.id, title: 'Revised' }])
    expect(accepts({ ...page, selection: { ...selection, discussions: [discussion, repeated] } })).toBe(false);
});

test('malformed nested rows and coercible primitive values fail closed without throwing', () => {
  const row = page.tags[0]!;
  for (const invalid of [null, 1, {}, [null], [[]], Array(1)]) {
    expect(accepts({ ...page, tags: invalid })).toBe(false);
    expect(accepts({ ...page, selection: { ...page.selection, discussions: invalid } })).toBe(false);
  }
  for (const name of [' \t\n', 'x'.repeat(513), 4, ['Travel']]) {
    expect(accepts({ ...page, tags: [{ ...row, name }] })).toBe(false);
    expect(accepts({ ...page, selection: { ...page.selection, name } })).toBe(false);
  }
  for (const minimumTopicCount of [null, '2', 1.5, 8])
    expect(accepts({ ...page, tags: [{ ...row, minimumTopicCount }] })).toBe(false);
  expect(accepts(null)).toBe(false);
  expect(accepts({ ...page, selection: undefined })).toBe(false);
  expect(accepts({ ...page, tags: [{ ...row, id: [other] }] })).toBe(false);
  expect(accepts({ ...page, selection: { ...page.selection, id: [tag] } })).toBe(false);
  for (const fields of [
    { id: [discussion.id] },
    { boardId: [discussion.boardId] },
    { title: 2 },
    { title: 'x'.repeat(513) },
  ]) {
    const discussions = [{ ...discussion, ...fields }];
    expect(accepts({ ...page, selection: { ...page.selection, discussions } })).toBe(false);
  }
});
