import { expect, test } from 'bun:test';
import { bundledRelease } from '../src/bundled.ts';
import { statementRelationSlot } from '../src/portable.ts';
import { checkStatementInput, checkSubjectInput } from '../src/validate.ts';

const work = '019a1b2c-3d4e-7f00-8a00-5b0000000061';
const role = '019a1b2c-3d4e-7f00-8a00-5b0000000062';
const snak = (id: string, content: unknown) => ({ property: { id }, value: { type: 'value', content } });
const statement = (id: string, content: unknown, ...qualifiers: unknown[]) => ({
  ...snak(id, content),
  qualifiers,
  references: [{ parts: [snak('schema:url', 'https://example.test/event')] }],
});
const time = (time: string, precision: number) => ({
  time: time + 'T00:00:00Z',
  precision,
  calendarmodel: 'http://www.wikidata.org/entity/Q1985727',
});
const initial = (statements: Record<string, unknown[]>) =>
  checkSubjectInput({ type: 'schema:Event', labels: { en: 'An occurrence' }, statements }, bundledRelease).violations;
const progress = (amount: number) => snak('rezics:revealAt', { amount: '+' + amount, unit: '1' });

test('a sourced date preserves BCE precision and uncertainty while incompatible whole-event clocks fail', () => {
  const circa = statement('wdt:P585', time('-0300-00-00', 9), snak('rezics:approximate', 'circa'));
  const from = statement('schema:startDate', { ...time('+1993-06-00', 10), before: 1, after: 2 });
  const through = statement('schema:endDate', time('+1995-05-00', 10));
  expect(initial({ 'wdt:P585': [circa] })).toEqual([]);
  expect(initial({ 'schema:startDate': [from], 'schema:endDate': [through] })).toEqual([]);
  expect(initial({ 'wdt:P585': [circa], 'schema:startDate': [from] })).toContainEqual({
    pointer: '/statements/wdt:P585',
    code: 'unsupported',
  });
  expect(initial({ 'schema:endDate': [through] })).toContainEqual({
    pointer: '/statements/schema:startDate',
    code: 'required',
  });
  expect(
    initial({ 'schema:startDate': [from], 'schema:endDate': [statement('schema:endDate', time('+1990-00-00', 9))] }),
  ).toContainEqual({ pointer: '/statements/schema:endDate/0/value/content', code: 'out_of_range' });
  expect(
    initial({ 'wdt:P585': [circa], 'rezics:storyWork': [statement('rezics:storyWork', work, progress(5))] }),
  ).toContainEqual({ pointer: '/statements/rezics:storyWork', code: 'unsupported' });
});

test('a single story statement binds ordered disclosure even in a yearless or entirely fictional calendar', () => {
  const narrative = (...qualifiers: unknown[]) => statement('rezics:storyWork', work, ...qualifiers);
  const check = (...qualifiers: unknown[]) => checkStatementInput(narrative(...qualifiers), bundledRelease).violations;
  const date = snak('rezics:storyDate', '02-29');
  const evening = snak('rezics:storyPeriod', 'evening');
  const order = snak('rezics:storyPosition', { amount: '+35', unit: '1' });
  expect(check(progress(19), date, evening, order)).toEqual([]);
  expect(check(progress(19), order)).toEqual([]);
  for (const invalid of [
    [date, evening],
    [progress(0)],
    [progress(2147483648)],
    [progress(1), progress(2)],
    [snak('rezics:revealAt', { amount: '+3', unit: '1', upperBound: '+4' })],
    [progress(1), snak('rezics:storyDate', '02-30')],
    [progress(1), evening],
    [progress(1), date, snak('rezics:storyPeriod', 'yesterday')],
  ])
    expect(check(...invalid).length).toBeGreaterThan(0);
  expect(
    statementRelationSlot(
      'rezics:storyWork',
      bundledRelease.properties['rezics:storyWork']!.relation,
      narrative(progress(19)),
      () => true,
      'schema:Event',
    ),
  ).toBeUndefined();
});

test('event role is keyed on the participant statement and expands to a controlled Concept', () => {
  const key = snak('wdt:P3831', role);
  const row = statement('wdt:P710', work, key);
  const accepted = checkStatementInput(row, bundledRelease);
  expect(accepted.violations).toEqual([]);
  expect(accepted.targets.map(({ targets }) => targets)).toEqual([
    ['schema:Organization', 'schema:Person', 'wd:Q95074'],
    ['skos:Concept'],
  ]);
  expect(
    statementRelationSlot('wdt:P710', bundledRelease.properties['wdt:P710']!.relation, row, () => true, 'schema:Event'),
  ).toEqual({ target: work, key: role });
  expect(checkStatementInput(statement('wdt:P710', work, key, key), bundledRelease).violations).toContainEqual({
    pointer: '/statement/qualifiers/1/property/id',
    code: 'out_of_range',
  });
});
