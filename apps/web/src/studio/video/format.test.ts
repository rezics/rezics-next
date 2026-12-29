import { expect, test } from 'bun:test';
import { dateInput, dateRange, languagesCover, listCodes } from './format';

test('a UTC release editor preserves licence milliseconds when a field is cleared or the local clock repeats', () => {
  const rights = {
    evidence: 'Opening screening',
    territories: ['FR'],
    languages: ['fr'],
    allowEmbed: false,
    retainMaster: false,
    startsAt: '2026-10-25T01:30:00.125Z',
    endsAt: '2026-10-25T02:00:00.001Z',
  };
  const fields = new FormData();
  fields.set('startsAt', dateInput(rights.startsAt));
  fields.set('endsAt', '');
  expect(dateRange(fields, rights)).toEqual({ startsAt: rights.startsAt, endsAt: rights.endsAt });
  fields.set('endsAt', '2026-10-25T02:00:00.002');
  expect(dateRange(fields, rights)).toBeUndefined();
  fields.set('endsAt', dateInput(rights.startsAt));
  expect(dateRange(fields, rights)).toBeUndefined();
  fields.set('endsAt', '12026-10-25T02:00');
  expect(dateRange(fields, rights)).toBeUndefined();
});

test('container aliases share clearance without widening language, script or region', () => {
  expect(listCodes('eng, jpn, zh-Hant, fr-CA', false)).toEqual(['en', 'ja', 'zh-Hant', 'fr-CA']);
  expect(listCodes('en, eng', false)).toBeUndefined();
  const track = (language: string) => [{ id: 1, kind: 'audio' as const, language }];
  expect(languagesCover(['en'], track('eng'))).toBe(true);
  expect(languagesCover(['jpn'], track('ja'))).toBe(true);
  expect(languagesCover(['zh-Hant'], track('zh-Hans'))).toBe(false);
  expect(languagesCover(['fr-CA'], track('fr'))).toBe(false);
  expect(languagesCover(['en'], track('eng-US'))).toBe(false);
});
