import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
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

test('requested-language SQL preserves the ordinary fallback, addressed Subjects and display choices', () => {
  const read = (name: string) => readFileSync(new URL(`../../src/semantic/${name}`, import.meta.url), 'utf8');
  const stock = read('summaries-read.sql');
  const narrow = read('summaries-requested-language.sql');
  function region(sql: string, first: string, after?: string) {
    const start = sql.indexOf(first);
    expect(start).toBeGreaterThanOrEqual(0);
    const end = after === undefined ? sql.length : sql.indexOf(after, start + first.length);
    expect(end).toBeGreaterThan(start);
    return sql
      .slice(start, end)
      .trim()
      .split('\n')
      .map((line) => line.trim());
  }
  const original = 'WITH language_slot AS MATERIALIZED (';
  expect(region(narrow, original, ')\n       END AS original')).toEqual(
    region(stock, original, ') AS original ON true'),
  );
  const from = 'FROM jsonb_to_recordset(:subjects';
  expect(region(narrow, from, 'LEFT JOIN LATERAL')).toEqual(region(stock, from, 'LEFT JOIN LATERAL'));
  const choices = "SELECT jsonb_agg(jsonb_build_object('property', slots.property";
  const savedSlots = 'FROM jsonb_to_recordset(requested.representatives)';
  const endSlots = ') AS slots(property, slot, ordinal)';
  expect(region(narrow, choices, savedSlots)).toEqual(region(stock, choices, savedSlots));
  expect(region(narrow, savedSlots, endSlots)).toEqual([
    ...region(stock, savedSlots, endSlots),
    'UNION ALL',
    "SELECT 'rezics:representativeEdition', ordered.slot_id,",
    'row_number() OVER (ORDER BY ordered.order_key, ordered.target_subject_id, ordered.statement_id)::integer',
    'FROM (',
    'SELECT slot_id, order_key, target_subject_id, statement_id',
    'FROM semantic.outbound_link',
    'WHERE requested.representatives IS NULL',
    'AND route = requested.route AND subject_id = requested.id',
    "AND context_id = input.context_id AND property = 'rezics:representativeEdition'",
    "AND filter_value = '00000000-0000-0000-0000-000000000000'::uuid AND present",
    'AND route >= requested.partition_no * 16 AND route < (requested.partition_no + 1) * 16',
    'ORDER BY order_key, target_subject_id, statement_id',
    'LIMIT 12',
    ') AS ordered',
  ]);
  expect(region(narrow, endSlots)).toEqual(region(stock, endSlots));
  const labels = 'FROM semantic.current_label_fact AS label';
  expect(region(narrow, labels, ') AS labels ON true')).toEqual(region(stock, labels, 'AND (NOT :bounded_labels'));
});
