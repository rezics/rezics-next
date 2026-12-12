import { expect, test } from 'bun:test';
import { countFromLinks, formatCount, sumCounts } from '../src/features/count';

test('one formatter renders exact and lower-bound semantic counts in every locale', () => {
  for (const locale of ['en', 'ja', 'zh-Hant', 'es', 'fr', 'de', 'pt-BR', 'ko']) {
    expect(formatCount({ value: 1234, relation: 'exact' }, locale)).toBe(new Intl.NumberFormat(locale).format(1234));
    expect(formatCount({ value: 1234, relation: 'lower_bound' }, locale)).toBe(
      `${new Intl.NumberFormat(locale).format(1234)}+`,
    );
    expect(formatCount(undefined, locale)).toBe('');
  }
});

test('semantic link counts preserve supplied values and exactness', () => {
  expect(countFromLinks({ value: 2, exact: true }, 4)).toEqual({ value: 2, relation: 'exact' });
  expect(countFromLinks({ value: 7, exact: false }, 4)).toEqual({ value: 7, relation: 'lower_bound' });
  expect(countFromLinks(undefined, 4)).toBeUndefined();
});

test('sums require a count for every part and are exact only when all parts are exact', () => {
  expect(
    sumCounts([
      { value: 2, relation: 'exact' },
      { value: 3, relation: 'exact' },
    ]),
  ).toEqual({
    value: 5,
    relation: 'exact',
  });
  expect(
    sumCounts([
      { value: 2, relation: 'exact' },
      { value: 3, relation: 'lower_bound' },
    ]),
  ).toEqual({
    value: 5,
    relation: 'lower_bound',
  });
  expect(sumCounts([{ value: 2, relation: 'exact' }, undefined])).toBeUndefined();
});
