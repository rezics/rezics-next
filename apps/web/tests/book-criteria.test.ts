import { expect, test } from 'bun:test';
import { bookCharacterFilter } from '@rezics/filter';
import { searchNeedsAdvanced, searchUsesSession } from '../src/search/scoped-search-lifetime';
import recording from '../src/kernel/recorded/definitions-release.json';
import { bookConditions, bookFields, plainBookSearch } from '../src/search/book-criteria-model';
import { conditionMetadata } from '../src/search/condition-editor-model';
import { changeCharacterScale, rangeFromDraft } from '../src/search/refinement/range-draft';
import { searchLoaderDeps } from '../src/search/search-params';
import { publicCatalogueSearchRequest, discoveryRequest } from '../src/search/search-request';

const tag = {
  id: '018f0000-0000-7000-8000-000000000021',
  scheme: '018f0000-0000-7000-8000-000000000011',
  excluded: false,
  includeChildren: false,
};
const sibling = { ...tag, id: '018f0000-0000-7000-8000-000000000022' };
const otherScheme = '018f0000-0000-7000-8000-000000000012';
const keyword = (id: string, scheme: string, branch = false) => ({
  statement: { property: 'schema:keywords', in: [id], concept: { scheme, ...(branch && { includeChildren: true }) } },
});

test('an exact facet exclusion preserves a separate scheme and the character filter', () => {
  const band = bookCharacterFilter(['1m-plus'])!;
  const scoped = keyword(tag.id, tag.scheme, true);
  const exact = { id: tag.id, includeChildren: false, excluded: true };
  const initial = { and: [band, scoped] };
  const added = bookConditions(initial).add(exact);
  const statement = { property: 'schema:keywords', in: [tag.id] };
  expect(added).toEqual({ and: [band, scoped, { not: { statement } }] });
  const picks = bookConditions(added, { lengths: true });
  expect(picks.matching(exact)?.excluded).toBe(true);
  expect(picks.without(2)).toEqual(initial);
  expect(picks.add({ ...exact, excluded: false })).toEqual({ and: [band, scoped, { statement }] });
});

test('required tags and excluded branches stay independent beside a named alternative', () => {
  const original = { or: [{ saved: 'book/before-2000' }, keyword(tag.id, tag.scheme)] };
  const first = bookConditions(original).add(tag);
  const both = bookConditions(first).add(sibling);
  const third = bookConditions(both).add({ ...tag, scheme: otherScheme, excluded: true });
  const fourth = bookConditions(third).add({ ...sibling, excluded: true, includeChildren: true });
  const expected = [
    original,
    keyword(tag.id, tag.scheme),
    keyword(sibling.id, sibling.scheme),
    { not: keyword(tag.id, otherScheme) },
    { not: keyword(sibling.id, sibling.scheme, true) },
  ];
  const state = searchLoaderDeps({ type: 'schema:Book', q: 'Prince' });
  expect(discoveryRequest({ ...state, condition: fourth }, []).filter).toEqual({
    and: [{ and: expected }, { type: { in: ['schema:Book'] } }],
  });
  expect(bookConditions(fourth).without(3)).toEqual({ and: expected.filter((_, index) => index !== 3) });
  expect(bookConditions(fourth).add({ ...tag, excluded: true })).toEqual({
    and: expected.map((leaf, index) => (index === 1 ? { not: leaf } : leaf)),
  });
});

test('changing a repeated direct tag preserves independent occurrences and removes contradictory copies', () => {
  const a = keyword(tag.id, tag.scheme);
  const nested = { or: [a, keyword(sibling.id, tag.scheme)] };
  const branch = keyword(tag.id, tag.scheme, true);
  const imported = bookConditions({ and: [a, nested, branch, a] });
  expect(imported.without(3)).toEqual({ and: [a, nested, branch] });
  expect(imported.add({ ...tag, excluded: true })).toEqual({ and: [{ not: a }, nested, branch] });
  const mixed = bookConditions({ and: [{ not: a }, a] });
  expect(mixed.matching(tag)).toBeUndefined();
  expect(mixed.add(tag)).toEqual(a);
});

test('one length group can change without rewriting tags, saved alternatives or a negative range', () => {
  const choice = bookCharacterFilter(['100k-200k', '500k-1m'])!;
  const required = keyword(tag.id, tag.scheme);
  const manual = { or: [{ saved: 'book/before-2000' }, keyword(sibling.id, sibling.scheme)] };
  const initial = { and: [required, choice, manual] };
  const grouped = bookConditions(initial, { lengths: true });
  expect(grouped.bands).toEqual(['100k-200k', '500k-1m']);
  expect(grouped.withBands([])).toEqual({ and: [required, manual] });
  expect(grouped.without(0)).toEqual({ and: [choice, manual] });
  expect(grouped.other).toEqual(manual);
  for (const expression of [{ not: choice }, { or: [choice, required] }, { and: [choice, { not: choice }] }]) {
    const advanced = bookConditions(expression, { lengths: true });
    expect(advanced.advancedLength).toBe(true);
    expect(advanced.withBands([])).toEqual(expression);
  }
});

test('only a complete Book and a precise set of bands can use the public catalogue reader', () => {
  const base = searchLoaderDeps({ q: 'Quiet Harbours', language: 'en', cursor: 'page+2' });
  const type = 'schema:Book';
  const condition = bookCharacterFilter(['100k-200k', '500k-1m'])!;
  const filter = { and: [{ type: { in: [type] } }, condition] };
  for (const state of [
    { ...base, type, condition },
    { ...base, condition: filter },
    { ...base, filter: JSON.stringify(filter) },
  ]) {
    expect(searchUsesSession(state)).toBe(false);
    expect(searchNeedsAdvanced(state)).toBe(false);
    expect(publicCatalogueSearchRequest(state, ['fr'])).toEqual({
      text: base.query,
      languages: ['en'],
      filter,
      descriptions: true,
      limit: 20,
      cursor: base.cursor,
    });
  }
  for (const state of [
    { ...base, type: 'bf:Instance', condition },
    { ...base, type, condition, facets: { 'schema:genre': [tag.id] } },
    { ...base, type, condition, resourceScope: { kind: 'realm' as const, id: tag.id } },
    { ...base, type, condition: { and: [condition, keyword(tag.id, tag.scheme)] } },
    {
      ...base,
      type,
      ranges: { 'rezics:characterCount': { type: 'quantity' as const, unit: '1', gte: '100000', lte: '200000' } },
    },
  ])
    expect(publicCatalogueSearchRequest(state, ['fr'])).toBeNull();
});

test('only the selected record’s own released unit-1 counts appear in the length controls', () => {
  const metadata = conditionMetadata(recording.release);
  const fields = ['rezics:characterCount', 'schema:wordCount', 'rezics:chapterCount'];
  for (const type of ['schema:Book', 'bf:Instance']) expect(bookFields(type, metadata)?.counts).toEqual(fields);
  metadata.types['bf:Instance']!.facets = ['schema:numberOfPages', 'rezics:chapterCount'];
  expect(bookFields('bf:Instance', metadata)?.counts).toEqual(['rezics:chapterCount']);
  delete metadata.properties['rezics:characterCount'];
  metadata.properties['schema:wordCount']!.units = ['*'];
  expect(bookFields('schema:Book', metadata)?.counts).toEqual(['rezics:chapterCount']);
});

test('a million characters is an exact threshold and never a word or chapter shortcut', () => {
  const range = (lower: string, upper = '', property = 'rezics:characterCount') =>
    rangeFromDraft({ lower, upper, unit: '1', invalid: false }, { property, datatype: 'quantity', units: ['1'] });
  for (const lower of ['1000000', '100 万字', '100萬'])
    expect(range(lower)).toEqual({ type: 'quantity', unit: '1', gte: '1000000' });
  expect(range('８０万', '１２０．５ 萬字')).toEqual({ type: 'quantity', unit: '1', gte: '800000', lte: '1205000' });
  expect(range('0', '9007199254740993')).toEqual({ type: 'quantity', unit: '1', gte: '0', lte: '9007199254740993' });
  expect(range('100万', '999999')).toBeUndefined();
  for (const key of ['schema:wordCount', 'rezics:chapterCount']) expect(range('100万', '', key)).toBeUndefined();
});

test('editing both character bounds in ten-thousands preserves exact counts, including a single character', () => {
  const definition = { property: 'rezics:characterCount', datatype: 'quantity', units: ['1'] } as const;
  const absolute = { lower: '1', upper: '9007199254740993', unit: '1', invalid: false };
  const scaled = changeCharacterScale(absolute, 'wan');
  expect(scaled).toMatchObject({ lower: '0.0001', upper: '900719925474.0993' });
  expect(changeCharacterScale(scaled, 'characters')).toMatchObject(absolute);
  const edited = { ...scaled, lower: '80', upper: '120.5' };
  expect(rangeFromDraft(edited, definition)).toEqual({ type: 'quantity', unit: '1', gte: '800000', lte: '1205000' });
  expect(rangeFromDraft({ ...edited, lower: '0', upper: '' }, definition)).toEqual({
    type: 'quantity',
    unit: '1',
    gte: '0',
  });
  expect(rangeFromDraft({ ...edited, lower: '', upper: '0.0001' }, definition)).toEqual({
    type: 'quantity',
    unit: '1',
    lte: '1',
  });
  for (const property of ['schema:wordCount', 'rezics:chapterCount']) {
    const range = rangeFromDraft({ ...edited, upper: '' }, { ...definition, property });
    expect(String(range?.gte)).toBe('80');
  }
  expect(rangeFromDraft({ ...edited, lower: '120.5001' }, definition)).toBeUndefined();
  for (const upper of ['120.', '120.50001', '-1', '1e2']) {
    const partial = { ...edited, upper };
    expect(rangeFromDraft(partial, definition)).toBeUndefined();
    expect(changeCharacterScale(partial, 'characters')).toEqual({ ...partial, invalid: true });
  }
});

test('the plain Book action cannot remove other restrictions or redirect an ISBN', () => {
  const state = searchLoaderDeps({ q: 'Prince', syntax: 'advanced', type: 'schema:Book' });
  const condition = keyword(tag.id, tag.scheme);
  const refined = { ...state, condition };
  for (const restricted of [
    state,
    { ...refined, condition: { or: [condition, { saved: 'book/before-2000' }] } },
    { ...refined, filter: JSON.stringify({ saved: 'book/before-2000' }) },
    { ...refined, ranges: { 'schema:datePublished': { gte: 1950 } } },
    { ...refined, resourceScope: { kind: 'realm' as const, id: tag.id } },
    { ...refined, type: 'bf:Instance' },
    { ...refined, query: 'Prince -rose' },
    { ...refined, query: '0-8044-2957-X' },
  ])
    expect(plainBookSearch(restricted)).toBeUndefined();
});
