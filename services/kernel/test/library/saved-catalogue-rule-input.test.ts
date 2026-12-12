import { expect, test } from 'bun:test';
import type { GeoSearchCriteria } from '@rezics/geo-contract';
import { ProblemError } from '../../src/http/problem-error.ts';
import { parseCollectionRule } from '../../src/library/collection-rules.ts';

const filter = { type: { in: ['schema:Book'] } };

function refusal(input: unknown): ProblemError {
  try {
    parseCollectionRule(input);
  } catch (error) {
    if (error instanceof ProblemError) return error;
    throw error;
  }
  throw new Error('a closed rule input was accepted');
}

test('an omitted source is the owner compatibility source, and an explicit catalogue source is retained', () => {
  expect(parseCollectionRule({ filter })).toMatchObject({ sort: 'id', source: { kind: 'owner' } });
  expect(parseCollectionRule({ filter, sort: 'id', source: { kind: 'catalogue' } })).toMatchObject({
    sort: 'id',
    source: { kind: 'catalogue' },
  });
});

test('the rule input is closed: source is exactly one owner or catalogue object, and no other field is accepted', () => {
  for (const source of ['catalogue', { kind: 'public' }, { kind: 'catalogue', scope: 'all' }, null]) {
    expect(refusal({ filter, source })).toMatchObject({ code: 'invalid_request' });
  }
  expect(refusal({ filter, publication: 'public' })).toMatchObject({ code: 'invalid_request' });
  expect(refusal({ sort: 'id' })).toMatchObject({ code: 'invalid_request' });
  expect(refusal({ filter, sort: 'name' })).toMatchObject({ code: 'unsupported_query' });
});

test('a catalogue rule stores one Geo selection and its native radius order without a synthetic filter', () => {
  const source = { kind: 'catalogue' } as const;
  const geo: GeoSearchCriteria = { window: { kind: 'radius', center: [139.76, 35.68], radiusMeters: 1500 } };
  expect(parseCollectionRule({ geo, sort: 'distance', source })).toEqual({ geo, sort: 'distance', source });
  expect(parseCollectionRule({ filter, geo, source })).toEqual({ filter, geo, sort: 'id', source });
  expect(parseCollectionRule({ filter, geo, sort: 'distance', source })).toEqual({
    filter,
    geo,
    sort: 'distance',
    source,
  });
  expect(
    refusal({
      source,
      geo: { window: { kind: 'viewport', bbox: [170, 21, -160, 38] } },
      sort: 'distance',
    }),
  ).toMatchObject({ code: 'unsupported_query' });
});
