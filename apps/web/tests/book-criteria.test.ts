import { expect, test } from 'bun:test';
import recording from '../src/kernel/recorded/definitions-release.json';
import { bookConditions, bookFields, plainBookSearch } from '../src/search/book-criteria-model';
import { conditionMetadata } from '../src/search/condition-editor-model';
import { searchLoaderDeps } from '../src/search/search-params';
import { discoveryRequest } from '../src/search/search-request';

const tag = {
  id: '018f0000-0000-7000-8000-000000000021',
  scheme: '018f0000-0000-7000-8000-000000000011',
  excluded: false,
  includeChildren: false,
};
const sibling = { ...tag, id: '018f0000-0000-7000-8000-000000000022' };
const otherScheme = '018f0000-0000-7000-8000-000000000012';
const keyword = (id: string, scheme: string, branch = false) => ({
  statement: { property: 'schema:keywords', in: [id], concept: { scheme, ...(branch && { includeChildren: true }) } },
});

test('required tags and excluded branches stay independent beside a named alternative', () => {
  const original = { or: [{ saved: 'book/before-2000' }, keyword(tag.id, tag.scheme)] };
  const first = bookConditions(original).add(tag);
  const both = bookConditions(first).add(sibling);
  const third = bookConditions(both).add({ ...tag, scheme: otherScheme, excluded: true });
  const fourth = bookConditions(third).add({ ...sibling, excluded: true, includeChildren: true });
  const expected = [
    original,
    keyword(tag.id, tag.scheme),
    keyword(sibling.id, sibling.scheme),
    { not: keyword(tag.id, otherScheme) },
    { not: keyword(sibling.id, sibling.scheme, true) },
  ];
  const state = searchLoaderDeps({ type: 'schema:Book', q: 'Prince' });
  expect(discoveryRequest({ ...state, condition: fourth }, []).filter).toEqual({
    and: [{ and: expected }, { type: { in: ['schema:Book'] } }],
  });
  expect(bookConditions(fourth).without(3)).toEqual({ and: expected.filter((_, index) => index !== 3) });
  expect(bookConditions(fourth).add({ ...tag, excluded: true })).toEqual({
    and: expected.map((leaf, index) => (index === 1 ? { not: leaf } : leaf)),
  });
});

test('chapter bounds belong to the released record and never substitute pages or words', () => {
  const metadata = conditionMetadata(recording.release);
  expect(bookFields('bf:Instance', metadata)?.counts).toEqual(['rezics:chapterCount']);
  expect(bookFields('schema:Book', metadata)?.counts).toEqual(['schema:wordCount', 'rezics:chapterCount']);
  delete metadata.properties['rezics:chapterCount'];
  expect(bookFields('bf:Instance', metadata)).toBeUndefined();
  expect(bookFields('schema:Book', metadata)?.counts).toEqual(['schema:wordCount']);
});

test('the plain Book action cannot remove other restrictions or redirect an ISBN', () => {
  const state = searchLoaderDeps({ q: 'Prince', syntax: 'advanced', type: 'schema:Book' });
  const condition = keyword(tag.id, tag.scheme);
  const refined = { ...state, condition };
  for (const restricted of [
    state,
    { ...refined, condition: { or: [condition, { saved: 'book/before-2000' }] } },
    { ...refined, filter: JSON.stringify({ saved: 'book/before-2000' }) },
    { ...refined, ranges: { 'schema:datePublished': { gte: 1950 } } },
    { ...refined, resourceScope: { kind: 'realm' as const, id: tag.id } },
    { ...refined, type: 'bf:Instance' },
    { ...refined, query: 'Prince -rose' },
    { ...refined, query: '0-8044-2957-X' },
  ])
    expect(plainBookSearch(restricted)).toBeUndefined();
});
