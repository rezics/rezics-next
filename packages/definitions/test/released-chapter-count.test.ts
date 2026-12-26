import { expect, test } from 'bun:test';
import { bundledRelease } from '../src/bundled.ts';
import { checkStatementInput, checkSubjectInput } from '../src/validate.ts';

const property = 'rezics:chapterCount';
const part = (id: string, content: unknown) => ({ property: { id }, value: { type: 'value', content } });
const source = part('schema:url', 'https://publisher.example/chapters');
const count = (content: unknown, citation: unknown = source) => ({
  ...part(property, content),
  references: [{ parts: [citation] }],
});
const subject = (type: string, ...counts: unknown[]) =>
  checkSubjectInput({ type, labels: { en: 'Reported chapters' }, statements: { [property]: counts } }, bundledRelease)
    .violations;

test('a reported chapter count is an exact, single quantity on each released work or edition', () => {
  const hundred = count({ amount: '+100', unit: '1' });
  for (const type of ['schema:Book', 'bf:Instance']) {
    expect(bundledRelease.types[type]!.facets).toContain(property);
    for (const amount of ['+0', '+100', '+9007199254740993'])
      expect(subject(type, count({ amount, unit: '1' }))).toEqual([]);
    expect(subject(type, hundred, count({ amount: '+101', unit: '1' }))).toContainEqual({
      pointer: `/statements/${property}/1`,
      code: 'out_of_range',
    });
  }
  for (const type of ['schema:BookSeries', 'schema:Chapter'])
    expect(subject(type, hundred)).toContainEqual({ pointer: `/statements/${property}`, code: 'unsupported' });
  for (const invalid of [
    { amount: '-1' },
    { amount: '+99.5' },
    { lowerBound: '+99' },
    { upperBound: '+101' },
    { unit: 'http://www.wikidata.org/entity/Q1238720' },
  ])
    expect(
      checkStatementInput(count({ amount: '+100', unit: '1', ...invalid }), bundledRelease).violations,
    ).not.toEqual([]);
});

test('a known count needs an identifiable source on that assertion even at initial creation', () => {
  const value = { amount: '+0', unit: '1' };
  for (const citation of [
    part('schema:citation', '01a17a3b-0884-721b-91ef-d7ffd7bb58e4'),
    part('schema:isbn', '978-0-140-44430-8'),
    part('wdt:P1065', 'https://archive.example/catalogue'),
  ])
    expect(checkStatementInput(count(value, citation), bundledRelease).violations).toEqual([]);

  for (const input of [
    part(property, value),
    count(value, part('schema:pagination', '100')),
    count(value, part('schema:url', 'https://user@example.org/')),
    count(value, { property: { id: 'schema:url' }, value: { type: 'somevalue' } }),
  ]) {
    expect(subject('bf:Instance', input)).toContainEqual({
      pointer: `/statements/${property}/0/references`,
      code: 'required',
    });
    expect(checkStatementInput(input, bundledRelease).violations).toContainEqual({
      pointer: '/statement/references',
      code: 'required',
    });
  }
});
