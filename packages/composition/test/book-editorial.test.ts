// SPDX-License-Identifier: Apache-2.0
import { expect, test } from 'bun:test';
import {
  bookEditorialComponent,
  selectBookEditorial,
  validateBookEditorial,
  type BookEditorialEntry,
} from '../src/book-editorial.ts';
import { defineRegistry, platformRegistry, validateComposition, type CompositionViolation } from '../src/index.ts';

const workId = '018f0000-0000-7000-8000-00a000000001';
const collectionId = '018f0000-0000-7000-8000-00a000000002';
const catalogueId = '018f0000-0000-7000-8000-00a000000003';
const chapterId = '018f0000-0000-7000-8000-00a000000004';
const work = { id: 'intro', workId, note: { en: 'Start here.', ja: 'ここから。' } };
const daily = { ...work, day: '2028-02-29' };
const tomorrow = { ...work, id: 'next', day: '2028-03-01' };

function violations(section: string, entries: unknown[], days?: Set<string>) {
  const errors: CompositionViolation[] = [];
  validateBookEditorial({ section, entries }, '/props', (pointer, code) => errors.push({ pointer, code }), days);
  return errors;
}

test('a scheduled pick changes at midnight UTC using only the supplied server observation', () => {
  const read = bookEditorialComponent.read({ id: 'schedule', section: 'daily', entries: [tomorrow, daily] });
  expect(read.limit).toBe(1);
  expect(selectBookEditorial(read, new Date('2028-03-01T07:59:59.999+08:00'))).toEqual([daily]);
  expect(selectBookEditorial(read, new Date('2028-02-29T16:00:00-08:00'))).toEqual([tomorrow]);
  expect(selectBookEditorial(read, new Date('2028-03-02T00:00:00Z'))).toEqual([]);
  expect(read.entries).toEqual([tomorrow, daily]);
});

test('editors cannot overlap dates across slots or save an impossible or ambiguous day', () => {
  const days = new Set<string>();
  expect(violations('daily', [daily, tomorrow], days)).toEqual([]);
  expect(violations('daily', [daily], days)).toEqual([{ pointer: '/props/entries/0/day', code: 'duplicate' }]);
  for (const day of [undefined, '2027-02-29', '2028-3-1', '2028-03-01T00:00Z', '2028-03-01\n'])
    expect(violations('daily', [{ ...daily, day }])).toEqual([{ pointer: '/props/entries/0/day', code: 'invalid' }]);
  const read = { section: 'daily' as const, entries: [daily, { ...daily, id: 'other' }] };
  expect(selectBookEditorial(read, new Date('2028-02-29T12:00Z'))).toEqual([]);
});

test('work order and repeated guide targets retain distinct entry identities and notes', () => {
  const chapter = { ...work, chapterId, catalogueId };
  const entries = [chapter, { ...chapter, id: 'again', note: { en: 'Read again.' } }, { ...work, id: 'classic' }];
  expect(violations('guide', entries)).toEqual([]);
  expect(selectBookEditorial({ section: 'guide', entries }, new Date(0))).toEqual(entries);
  expect(violations('guide', [chapter, chapter])).toContainEqual({ pointer: '/props/entries/1/id', code: 'duplicate' });
  expect(violations('featured', [{ ...work, collectionId }])).toEqual([]);
  expect(violations('featured', [work, { ...work, id: 'again' }])).toContainEqual({
    pointer: '/props/entries/1/workId',
    code: 'duplicate',
  });
  expect(violations('themed', [{ id: 'list', collectionId, note: work.note }])).toEqual([]);
  for (const [section, entry] of [
    ['guide', { ...work, chapterId }],
    ['guide', { ...work, catalogueId }],
    ['daily', { ...daily, collectionId }],
    ['featured', daily],
    ['featured', chapter],
    ['themed', work],
    ['guide', { ...work, note: { en: ' ' } }],
  ] as const)
    expect(violations(section, [entry])).not.toEqual([]);
  expect(
    violations(
      'guide',
      Array.from({ length: 5 }, (_, i) => ({ ...chapter, id: String(i) })),
    ),
  ).toEqual([{ pointer: '/props/entries/4', code: 'limit' }]);
});

test('the closed registry shape rejects copied metadata, calculated outputs and unsafe notes', () => {
  const registry = defineRegistry({
    root: platformRegistry.root,
    components: [{ type: 'BookEditorial', props: bookEditorialComponent.props }],
  });
  const validate = (entry: BookEditorialEntry) =>
    validateComposition(registry, {
      root: { props: {} },
      content: [{ type: 'BookEditorial', props: { id: 'books', section: 'featured', entries: [entry] } }],
    });
  expect(validate(work)).toEqual([]);
  for (const patch of [
    { title: 'Copy' },
    { coverUrl: '/image' },
    { rank: 1 },
    { workId: 'slug' },
    { note: { en: '<script>' } },
  ])
    expect(validate({ ...work, ...patch })).not.toEqual([]);
});
