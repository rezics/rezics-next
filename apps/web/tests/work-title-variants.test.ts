import { expect, test } from 'bun:test';
import { WORK_NAMES_BYTES, supportsWorkNames, workNames } from '../src/features/catalogue/work-names/model';
import { work } from './work-title-fixture.ts';

test('all supplied languages retain exact spelling and roles without guessing original language', () => {
  const names = workNames(work(), 'en');
  expect(names.state).toBe('ready');
  if (names.state !== 'ready') return;
  expect(names.originalLanguage).toBeUndefined();
  expect(names.original).toBeUndefined();
  expect(names.selected.text).toBe('海の物語');
  expect(names.groups[0]?.names).toEqual([
    { text: '海の物語', roles: ['title', 'alias'] },
    { text: '海ノ物語', roles: ['alias'] },
    { text: '海の物語！', roles: ['alias'] },
  ]);
  expect(names.groups[2]?.names.map((name) => name.text)).toEqual(['La mer', 'La mér']);
  expect(supportsWorkNames('custom:Novel', ['schema:Book'])).toBe(true);
  expect(supportsWorkNames('schema:Person')).toBe(false);
});

test('over-budget admitted terms are unavailable, never silently truncated', () => {
  const subject = work();
  subject.aliases = { ja: ['海'.repeat(WORK_NAMES_BYTES)] };
  expect(workNames(subject, 'ja').state).toBe('unavailable');
});
