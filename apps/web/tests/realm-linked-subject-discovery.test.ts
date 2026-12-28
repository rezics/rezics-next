import { expect, test } from 'bun:test';
import type { RealmDiscussionSubjectsPage } from '@rezics/client';
import {
  matchesSubjectSelection,
  linkedSubjectAddress,
  selectSubject,
} from '../src/community/realm-community/linked-subject-address';
import { classificationHref } from '../src/community/realm-community/managed-address';

const path = '/en/realms/by-address/readers';
const realmId = '0192f3a0-6c1e-7b2a-9d4e-000000000050';
const subjectId = '0192f3a0-6c1e-7b2a-9d4e-000000000051';
const other = '0192f3a0-6c1e-7b2a-9d4e-000000000052';
const discussion = {
  id: '0192f3a0-6c1e-7b2a-9d4e-000000000053',
  boardId: '0192f3a0-6c1e-7b2a-9d4e-000000000054',
  title: null,
};
const type = 'skos:Concept';
const request = { subjectId, subjectType: type };
const address = { ...request, directoryCursor: 'directory-a', threadCursor: 'results-b' };
const page = {
  realmId,
  coverage: 'current',
  types: [],
  discussions: [],
  nextThreadCursor: null,
  subjects: [{ id: other, type, name: 'Travel', minimumTopicCount: 2 }],
  nextDirectoryCursor: 'directory-b',
  selection: { id: subjectId, type, name: 'Notes' },
} satisfies RealmDiscussionSubjectsPage;

test('the directory cursor and a selection outside that window survive navigation independently', () => {
  const href = classificationHref(path, address);
  expect(href).toBe(
    `${path}?view=classification&type=skos%3AConcept&subject=${subjectId}&directoryCursor=directory-a&threadCursor=results-b`,
  );
  expect(linkedSubjectAddress(new URL(href, 'https://web.test').searchParams)).toEqual(address);
  expect(matchesSubjectSelection(page, realmId, address)).toBe(true);
  expect(classificationHref(path, { ...address, directoryCursor: page.nextDirectoryCursor })).toContain(
    'directoryCursor=directory-b&threadCursor=results-b',
  );
  expect(selectSubject(address, other)).toEqual({
    subjectId: other,
    subjectType: type,
    directoryCursor: 'directory-a',
  });
  expect(classificationHref(path, selectSubject(address, other))).not.toContain('threadCursor');
});

test('malformed, repeated and orphaned positions cannot silently request a different window', () => {
  for (const suffix of [
    'directoryCursor=',
    'threadCursor=bad+',
    'threadCursor=a&threadCursor=b',
    'directoryCursor=' + 'a'.repeat(4097),
  ])
    expect(linkedSubjectAddress(new URLSearchParams(`type=skos%3AConcept&subject=${subjectId}&${suffix}`))).toEqual({
      ...request,
      expired: true,
    });
  for (const query of [`subject=${subjectId}`, 'type=Book', 'type=skos:Concept&type=schema:Book'])
    expect(linkedSubjectAddress(new URLSearchParams(query))).toEqual({ expired: true });
  expect(linkedSubjectAddress(new URLSearchParams('threadCursor=alone'))).toEqual({ expired: true });
  expect(
    linkedSubjectAddress(new URLSearchParams(`type=skos%3AConcept&subject=${subjectId}&subject=${other}`)),
  ).toEqual({ expired: true });
});

test('a Subject page must belong to this Realm and exact selection and cannot repeat its frontier', () => {
  expect(matchesSubjectSelection(page, other, address)).toBe(false);
  expect(matchesSubjectSelection(page, realmId, { ...address, subjectId: other })).toBe(false);
  const first = { ...page, discussions: [discussion] };
  expect(matchesSubjectSelection(first, realmId, {})).toBe(false);
  expect(matchesSubjectSelection({ ...page, nextDirectoryCursor: address.directoryCursor }, realmId, address)).toBe(
    false,
  );
  expect(
    matchesSubjectSelection(
      { ...page, discussions: [discussion], nextThreadCursor: address.threadCursor },
      realmId,
      address,
    ),
  ).toBe(false);
  expect(matchesSubjectSelection({ ...page, selection: null }, realmId, address)).toBe(true);
  expect(
    matchesSubjectSelection({ ...page, subjects: [{ ...page.subjects[0]!, minimumTopicCount: 0 }] }, realmId, address),
  ).toBe(false);
});

// Exercise untrusted response values before the transport admits a page.
function accepts(candidate: unknown) {
  return matchesSubjectSelection(candidate as RealmDiscussionSubjectsPage, realmId, address);
}

test('directory identity follows Concept IDs and agrees with a selected label exactly', () => {
  const notes = { id: subjectId, type, name: 'Notes', minimumTopicCount: 1 };
  const namesake = { id: other, type, name: 'Notes', minimumTopicCount: 1 };
  expect(accepts({ ...page, subjects: [notes, namesake] })).toBe(true);
  expect(accepts({ ...page, subjects: [notes, notes] })).toBe(false);
  expect(accepts({ ...page, subjects: [namesake, ...page.subjects] })).toBe(false);
  expect(accepts({ ...page, subjects: [{ ...notes, name: 'notes' }] })).toBe(false);
  expect(accepts({ ...page, subjects: [{ ...notes, name: 'Notes ' }] })).toBe(false);
});

test('an empty directory and an unnamed selection can both advance without implying exhaustion', () => {
  const empty = { ...page, subjects: [], selection: null, coverage: 'incomplete' as const, nextThreadCursor: 'more' };
  expect(matchesSubjectSelection(empty, realmId, request)).toBe(true);
  expect(matchesSubjectSelection(empty, realmId, { subjectType: type })).toBe(false);
  expect(matchesSubjectSelection({ ...empty, selection: page.selection }, realmId, request)).toBe(false);
  expect(accepts({ ...empty, discussions: [discussion] })).toBe(false);
  expect(accepts({ ...empty, coverage: undefined })).toBe(false);
  expect(accepts({ ...empty, types: [type] })).toBe(false);
  const root = { ...empty, nextThreadCursor: null, types: [type, 'schema:Book'] };
  expect(matchesSubjectSelection(root, realmId, {})).toBe(true);
  expect(matchesSubjectSelection({ ...root, types: [type, type] }, realmId, {})).toBe(false);
  expect(matchesSubjectSelection(page, realmId, { ...address, subjectType: 'schema:Person' })).toBe(false);
});

test('different discussions can share a Board and title but the same Thread cannot appear twice', () => {
  const second = { ...discussion, id: '0192f3a0-6c1e-7b2a-9d4e-000000000055' };
  const result = { ...page, discussions: [discussion, second], nextThreadCursor: 'results-c' };
  expect(accepts(result)).toBe(true);
  expect(matchesSubjectSelection(result, realmId, request)).toBe(true);
  for (const repeated of [discussion, { ...discussion, boardId: second.id, title: 'Revised' }])
    expect(accepts({ ...page, discussions: [discussion, repeated] })).toBe(false);
});

test('malformed nested rows and coercible primitive values fail closed without throwing', () => {
  const row = page.subjects[0]!;
  for (const invalid of [null, 1, {}, [null], [[]], Array(1)]) {
    expect(accepts({ ...page, subjects: invalid })).toBe(false);
    expect(accepts({ ...page, discussions: invalid })).toBe(false);
  }
  for (const name of [' \t\n', 'x'.repeat(513), 4, ['Travel']]) {
    expect(accepts({ ...page, subjects: [{ ...row, name }] })).toBe(false);
    expect(accepts({ ...page, selection: { ...page.selection, name } })).toBe(false);
  }
  for (const minimumTopicCount of [null, '2', 1.5, 8])
    expect(accepts({ ...page, subjects: [{ ...row, minimumTopicCount }] })).toBe(false);
  expect(accepts(null)).toBe(false);
  expect(accepts({ ...page, selection: undefined })).toBe(false);
  expect(accepts({ ...page, subjects: [{ ...row, id: [other] }] })).toBe(false);
  expect(accepts({ ...page, selection: { ...page.selection, id: [subjectId] } })).toBe(false);
  for (const fields of [
    { id: [discussion.id] },
    { boardId: [discussion.boardId] },
    { title: 2 },
    { title: 'x'.repeat(513) },
  ]) {
    const discussions = [{ ...discussion, ...fields }];
    expect(accepts({ ...page, discussions })).toBe(false);
  }
});
