import { expect, test } from 'bun:test';
import { progressDefaultUnit } from '../src/library/activity/progress/progress-default-unit.ts';
import { bundledRelease } from '@rezics/definitions/bundled';
import { progressFormChoices } from '../src/library/activity/progress/progress-profile.ts';

test('default progress units follow only published supported declarations', () => {
  expect(progressDefaultUnit(['schema:Book'])).toBe('page');
  expect(progressDefaultUnit(['schema:Text'])).toBe('');
  expect(progressDefaultUnit(['schema:Movie'])).toBe('minute');
  expect(progressDefaultUnit(['schema:VideoGame'])).toBe('minute');
  expect(progressDefaultUnit(['schema:TVSeries'])).toBe('episode');
  expect(progressDefaultUnit(['wd:Q689445'])).toBe('percent');
  expect(progressDefaultUnit(['unknown:Book'])).toBe('');
  expect(progressFormChoices(bundledRelease, 'schema:Text', 'en')).toBeUndefined();
  expect(progressFormChoices(bundledRelease, 'schema:Book', 'en')?.[0]?.units[0]?.id).toBe('page');
});
