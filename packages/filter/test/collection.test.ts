import { expect, test } from 'bun:test';
import {
  admitCollectionFilter,
  admitDiscoveryFilter,
  admitFilter,
  FILTER_LIMITS,
  FilterError,
  parseDiscoveryFilter,
  parseFilter,
  parseSubjectFilter,
  type CollectionFilter,
  type DiscoveryFilterDocument,
  type FilterDocument,
  type FilterRelease,
} from '../src/index.ts';

const id = '018f0000-0000-7000-8000-00a000000001';
const anchor = { collection: { id } };
const book = { type: { in: ['schema:Book'] } };
const tag = (value: string) => ({ statement: { property: 'schema:keywords', in: [value] } });
const stargazing = tag('018f0000-0000-8000-a000-00a000000010');
const warfare = tag('018f0000-0000-8000-a000-00a000000011');
const owner = { owner: { presence: true } } as const;
const release: FilterRelease = {
  types: { 'schema:Book': { facets: ['schema:keywords'] } },
  properties: {
    'schema:keywords': {
      datatype: 'wikibase-item',
      relation: { group: 'classification' },
      qualifiers: ['rezics:spoilerLevel'],
    },
    'rezics:spoilerLevel': { datatype: 'quantity', units: ['1'] },
  },
  filters: {
    'works/books': { filter: book },
    'works/many': { filter: { and: Array.from({ length: FILTER_LIMITS.leaves }, () => book) } },
    'works/deep': { filter: { and: [{ or: [{ not: { and: [book] } }] }] } },
    'works/scoped': { filter: { and: [book, anchor] } },
    'works/private': { filter: { not: owner } },
  },
};

function scoped(input: unknown): CollectionFilter {
  const parsed = parseSubjectFilter(input);
  if (parsed.kind !== 'collection') throw new Error('Expected a Collection request');
  return parsed;
}

test('membership alone has no catalogue predicate and uses only an exact native resource ID', () => {
  for (const collectionId of [id, '018f0000-0000-8000-b000-00a000000002']) {
    const filter = { collection: { id: collectionId } };
    const parsed = scoped(filter);
    expect(parsed).toEqual({ kind: 'collection', collectionId, filter, residual: undefined });
    expect(admitCollectionFilter(parsed.filter, release)).toEqual(parsed);
    expect(parsed.filter).not.toBe(filter);
  }
  let read = false;
  const accessor = Object.defineProperty({}, 'id', {
    get: () => {
      read = true;
      return id;
    },
  });
  for (const collection of [
    {},
    { id: null },
    { id, label: 'My books' },
    { id, route: 1 },
    { id: id.toUpperCase() },
    { id: id.replace('-7000-', '-4000-') },
    { id: id.replace('-8000-', '-7000-') },
    { id: id + '\n' },
    Object.create({ id }),
    accessor,
  ])
    expect(() => parseSubjectFilter({ collection })).toThrow(FilterError);
  expect(read).toBe(false);
  expect(() => admitCollectionFilter({ collection: { id: 'invalid' } }, release)).toThrow('/collection/id');
});

test('a necessary nested anchor leaves every sibling, negation and alternative in its original order', () => {
  const choices = { or: [stargazing, { not: warfare }] };
  const saved = { saved: 'works/books' };
  const input = { and: [saved, { and: [choices, { and: [anchor] }] }] };
  const parsed = scoped(input);
  expect(parsed.filter).toEqual(input);
  expect(parsed.residual).toEqual({ and: [saved, choices] });
  const admitted = admitCollectionFilter(parsed.filter, release);
  expect(admitted.filter).toEqual({ and: [book, input.and[1]] });
  expect(admitted.residual).toEqual({ and: [book, choices] });
  expect(admitCollectionFilter({ and: [anchor, { not: warfare }] }, release).residual).toEqual({ not: warfare });
  expect(admitCollectionFilter({ and: [{ and: [anchor] }] }, release).residual).toBeUndefined();
  expect(() => admitCollectionFilter(parsed.filter, release, { saved: false })).toThrow('/and/0/saved');
});

test('optional, repeated and mixed scopes cannot fall back to an unscoped request', () => {
  for (const filter of [
    { or: [book, { and: [anchor] }] },
    { not: { and: [book, anchor] } },
    { and: [anchor, { and: [anchor] }] },
    { and: [anchor, { collection: { id: '018f0000-0000-8000-a000-00a000000002' } }] },
    { and: [anchor, { not: owner }] },
    { and: [{ realm: { id } }, anchor] },
    { and: [anchor, { kind: { in: ['schema:Book'] } }] },
    { and: [anchor, { ratingQuestion: { id } }] },
  ])
    expect(() => parseSubjectFilter(filter)).toThrow('unsupported_query');
  const twoOperators = { and: [anchor, book], ...anchor };
  expect(() => admitCollectionFilter(twoOperators, release)).toThrow(FilterError);
  expect(() => admitCollectionFilter({ and: [book] }, release)).toThrow(FilterError);
  expect(() => admitCollectionFilter({ and: [anchor, anchor] }, release)).toThrow('/and/1/collection');
  expect(() => admitCollectionFilter({ and: [anchor, { saved: 'works/private' }] }, release)).toThrow('/and/1/saved');
  expect(parseSubjectFilter(book)).toEqual({ kind: 'catalogue', filter: book });
  expect(() => parseSubjectFilter({ or: [book, { kind: { in: ['account'] } }] })).toThrow('/or/1/kind');
  const realm = { realm: { id } };
  expect(parseSubjectFilter(realm)).toEqual({ kind: 'realm', filter: realm });
});

test('membership never enters catalogue, mixed discovery or saved definitions, including through admission', () => {
  const input = { and: [anchor, book] };
  const kinds = new Set(['schema:Book']);
  expect(() => parseFilter(input)).toThrow('/and/0/collection');
  expect(() => parseDiscoveryFilter(input)).toThrow('/and/0/collection');
  expect(() => admitFilter(input as FilterDocument, release)).toThrow(FilterError);
  expect(() => admitDiscoveryFilter(input as DiscoveryFilterDocument, release, kinds)).toThrow(FilterError);
  const saved = { saved: 'works/scoped' };
  expect(() => admitFilter(saved, release)).toThrow('/saved');
  expect(() => admitDiscoveryFilter(saved, release, kinds)).toThrow('/saved');
  expect(() => admitCollectionFilter({ and: [anchor, saved] }, release)).toThrow('/and/1/saved');
});

test('raw leaves, saved expansions, depth and implicit spoilers are charged before removing membership', () => {
  const siblings = Array.from({ length: FILTER_LIMITS.leaves - 2 }, () => book);
  const maximum = { and: [anchor, ...siblings, stargazing] };
  expect(() => parseSubjectFilter({ and: [...maximum.and, book] })).toThrow('out_of_range');
  const parsed = scoped(maximum);
  expect(admitCollectionFilter(parsed.filter, release).filter).toEqual(maximum);
  expect(() => admitCollectionFilter(parsed.filter, release, { spoilerThreshold: 0 })).toThrow('out_of_range');
  const withSpoiler = admitCollectionFilter({ and: [anchor, stargazing] }, release, { spoilerThreshold: 1 });
  expect(withSpoiler.residual).toEqual({
    statement: { ...stargazing.statement, qualifiers: [{ property: 'rezics:spoilerLevel', in: ['0', '1'] }] },
  });
  const many = scoped({ and: [anchor, { saved: 'works/many' }] });
  expect(() => admitCollectionFilter(many.filter, release)).toThrow('out_of_range');
  const deep = scoped({ and: [anchor, { saved: 'works/deep' }] });
  expect(() => admitCollectionFilter(deep.filter, release)).toThrow('out_of_range at /and/1/saved');
});
