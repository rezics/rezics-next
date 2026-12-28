import { expect, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import { progressFormChoices } from '../src/library/activity/progress/progress-profile.ts';

test('default progress units follow only published supported declarations', () => {
  expect(progressFormChoices(bundledRelease, 'schema:Movie', 'en')?.[0]?.units[0]?.id).toBe('minute');
  expect(progressFormChoices(bundledRelease, 'schema:VideoGame', 'en')?.[0]?.units[0]?.id).toBe('minute');
  expect(progressFormChoices(bundledRelease, 'schema:TVSeries', 'en')?.[0]?.units[0]?.id).toBe('episode');
  expect(progressFormChoices(bundledRelease, 'wd:Q689445', 'en')?.[0]?.units[0]?.id).toBe('percent');
  expect(progressFormChoices(bundledRelease, 'unknown:Book', 'en')).toBeUndefined();
  expect(progressFormChoices(bundledRelease, 'schema:Text', 'en')).toBeUndefined();
  expect(progressFormChoices(bundledRelease, 'schema:Book', 'en')?.[0]?.units[0]?.id).toBe('page');
});
