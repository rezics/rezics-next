import { expect, test } from 'bun:test';
import { canonicalQuantityDecimal, compareDecimals } from '../src/decimal.ts';
import { admitFilter, parseFilter, type FilterDocument } from '../src/filter.ts';

test('decimal order distinguishes amounts that map to the same JavaScript number', () => {
  const amounts = [
    '-12.10',
    '-1.00000000000000001',
    '-1',
    '-0.99999999999999999',
    '-0',
    '+0.00',
    '+0.99999999999999999',
    '+1',
    '+1.00000000000000001',
    '+1.01',
    '+12.10',
  ];
  function scaledInteger(amount: string): bigint {
    const [whole, fraction = ''] = amount.slice(1).split('.');
    const magnitude = BigInt(whole! + fraction.padEnd(17, '0'));
    return amount.startsWith('-') ? -magnitude : magnitude;
  }
  for (const left of amounts) {
    for (const right of amounts) {
      const a = scaledInteger(left);
      const b = scaledInteger(right);
      expect(compareDecimals(left, right)).toBe(a === b ? 0 : a < b ? -1 : 1);
    }
  }
  expect(compareDecimals('1e+21', '1000000000000000000000')).toBe(0);
  expect(compareDecimals('-1.25e-8', '-0.00000001250')).toBe(0);
});

test('canonical native decimals preserve exact magnitude and reject invalid operands', () => {
  expect(canonicalQuantityDecimal('+0001.00000000000000010')).toBe('1.0000000000000001');
  expect(canonicalQuantityDecimal('-0.00')).toBe('0');
  expect(canonicalQuantityDecimal('-0.0001000')).toBe('-0.0001');
  expect(canonicalQuantityDecimal('9'.repeat(127))).toBe('9'.repeat(127));
  for (const raw of [1, '', 'NaN', '1e6', ' 1', '1\n', '1.'.repeat(64), '9'.repeat(128)]) {
    expect(canonicalQuantityDecimal(raw)).toBeUndefined();
  }
  expect(compareDecimals('1e99999999999999999', '1')).toBeUndefined();
});

test('decimal range admission canonicalizes statement and qualifier bounds before identity', () => {
  const range = { type: 'quantity', unit: '1', gte: '+01.000000000000000010', lte: '1.1' } as const;
  const canonical = { type: 'quantity', unit: '1', gte: '1.00000000000000001', lte: '1.1' } as const;
  const release = {
    types: { 'ex:Thing': { facets: ['ex:height', 'ex:classification'] } },
    properties: {
      'ex:height': { datatype: 'quantity', units: ['1'] },
      'ex:classification': { datatype: 'string', value: { pattern: '^[AB]$' }, qualifiers: ['ex:height'] },
    },
  };
  const input = {
    and: [
      { statement: { property: 'ex:height', range } },
      { statement: { property: 'ex:classification', in: ['A'], qualifiers: [{ property: 'ex:height', range }] } },
    ],
  } satisfies FilterDocument;
  const expected = {
    and: [
      { statement: { property: 'ex:height', range: canonical } },
      {
        statement: {
          property: 'ex:classification',
          in: ['A'],
          qualifiers: [{ property: 'ex:height', range: canonical }],
        },
      },
    ],
  };
  expect(parseFilter(input)).toEqual(expected);
  expect(admitFilter(input, release)).toEqual(expected);
  expect(() => admitFilter({ statement: { property: 'ex:height', range: { ...range, lte: '1' } } }, release)).toThrow(
    expect.objectContaining({ problem: 'invalid_request' }),
  );
  expect(() => parseFilter({ statement: { property: 'ex:height', range: { ...range, gte: 1 } } })).toThrow(
    expect.objectContaining({ problem: 'invalid_request' }),
  );
});
