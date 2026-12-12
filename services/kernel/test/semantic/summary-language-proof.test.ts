import { expect, test } from 'bun:test';
import { chooseLabel } from '@rezics/definitions/language';
import { boundedLabelLanguages, summaryLanguageProofKeys } from '../../src/semantic/summary-language-proof.ts';

test('a matching explicit range makes the original language irrelevant to the public label and edition choice', () => {
  for (const languages of [['zh-Hant', 'en'], ['fr-CA'], ['en-u-ca-gregory'], ['de', 'ja']]) {
    for (const key of summaryLanguageProofKeys(languages)) {
      const labels = { [key]: 'requested', pl: 'original', ru: 'alternative' };
      expect(chooseLabel(labels, languages, null)).toEqual(chooseLabel(labels, languages, 'pl'));
    }
  }
  expect(summaryLanguageProofKeys(['zh-Hant'])).toContain('zh');
  expect(summaryLanguageProofKeys(['i-klingon'])).not.toContain('i');
  expect(summaryLanguageProofKeys([' en'])).not.toContain('en');
});

test('an original can beat the implicit English fallback when explicit ranges miss', () => {
  const labels = { en: 'English work', fr: 'Ouvrage français' };
  for (const languages of [[], ['ja'], ['*'], ['en_not_a_range']]) {
    expect(summaryLanguageProofKeys(languages).some((key) => Object.hasOwn(labels, key))).toBe(false);
    expect(chooseLabel(labels, languages, 'fr')?.language).toBe('fr');
    expect(chooseLabel(labels, languages, null)?.language).toBe('en');
  }
});

test('bounded observation keys preserve exact scripts, regions and their lookup fallbacks', () => {
  const labels = { en: 'Family', 'zh-Hant': '家庭', 'zh-Hans': '亲属', 'fr-CA': 'Parenté', fr: 'Famille' };
  for (const languages of [['zh-Hant'], ['zh-hant-TW'], ['ZH-tw'], ['FR-ca'], ['zh-CN'], ['fr-CH'], ['*']]) {
    const keys = boundedLabelLanguages(languages);
    const visible = Object.fromEntries(Object.entries(labels).filter(([tag]) => keys.includes(tag)));
    expect(chooseLabel(visible, languages)).toEqual(chooseLabel(labels, languages));
  }
  const stored = { en: 'History', 'pt-br': 'História' };
  for (const languages of [['pt-BR'], ['PT-br'], ['pt-BR-x-local']]) {
    const keys = boundedLabelLanguages(languages);
    const visible = Object.fromEntries(Object.entries(stored).filter(([tag]) => keys.includes(tag)));
    expect(chooseLabel(visible, languages)).toEqual(chooseLabel(stored, languages));
    expect(keys).toContain('pt-br');
  }
  const many = Array.from({ length: 15 }, (_, n) => `fr-CA-x-key-${n}-xtra-test`);
  const keys = boundedLabelLanguages([...many, 'zh-Hant', 'ja']);
  expect(keys).toContain('zh-Hant');
  expect(keys).not.toContain('ja');
  expect(keys.length).toBeLessThanOrEqual(64);
});
