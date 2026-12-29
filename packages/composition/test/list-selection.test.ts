// SPDX-License-Identifier: Apache-2.0
import { expect, test } from 'bun:test';
import { Compile } from 'typebox/schema';
import { bundledRelease } from '../../definitions/src/bundled.ts';
import {
  BOOK_THEMED_PREVIEW_LIMIT,
  ListSelectionError,
  bookFeedFilter,
  compositionSchema,
  MAX_BOOK_FILTERS,
  MAX_LIST_GROUPS,
  MAX_LIST_TABS,
  PageContinuationError,
  PageReadLimitError,
  parseListSelection,
  planReads,
  readCost,
  platformRegistry,
  selectListPage,
  validateComposition,
  validateDocumentFilters,
  walkStructuralContent,
  type BookEditorialProps,
  type BookFeedRead,
  type BookFilter,
  type ListSelection,
  type ListTab,
  type ListTabsProps,
  type BookTypeList,
  type CompositionDocument,
  type CompositionNode,
  type CompositionViolation,
} from '@rezics/composition';

const page = (...content: CompositionNode[]): CompositionDocument => ({ root: { props: {} }, content });
const list = (id: string, limit = 12, filter?: string): BookTypeList => ({
  type: 'TypeList',
  props: { id, title: { en: id }, types: ['schema:Book'], sort: 'name', limit, ...(filter ? { filter } : {}) },
});
const native = (id: string, ...types: string[]): ListTab => ({
  type: 'TypeList',
  props: { id, title: id, types, sort: 'collections', limit: 6 },
});
const tabs = (id: string, ...children: ListTab[]) => ({
  type: 'ListTabs',
  props: { id, title: { en: id }, active: children[0]!.props.id, children } satisfies ListTabsProps,
});
const plan = (document: CompositionDocument, node?: string) =>
  planReads(platformRegistry, document, {
    subject: null,
    ...(node ? { continuation: { node, cursor: 'opaque' } } : {}),
  });
const tag: BookFilter = {
  node: 'works',
  property: 'schema:keywords',
  scheme: '018f0000-0000-7000-8000-00a000000001',
  concept: '018f0000-0000-7000-8000-00a000000002',
};
const genre: BookFilter = {
  node: 'works',
  property: 'schema:genre',
  scheme: '018f0000-0000-7000-8000-00a000000003',
  concept: '018f0000-0000-7000-8000-00a000000004',
};
const limit: CompositionViolation[] = [{ pointer: '/content', code: 'limit' }];

test('each group selects its own current list while all declarations remain visible to configuration checks', () => {
  const document = page({
    type: 'Columns',
    props: {
      id: 'columns',
      split: 'even',
      start: [tabs('discover', list('a'), list('b', 6))],
      end: [tabs('serial', list('c', 8), list('d', 10)), tabs('completed', list('e', 4), list('f', 5))],
    },
  });
  const copy = structuredClone(document);
  expect(validateComposition(platformRegistry, document)).toEqual([]);
  expect(plan(document).nodes).toEqual({ a: 'r0', c: 'r1', e: 'r2' });
  const selection: ListSelection = { tabs: { discover: 'b', completed: 'f' } };
  const selected = selectListPage(document, selection);
  expect(plan(selected).nodes).toEqual({ b: 'r0', c: 'r1', f: 'r2' });
  expect(plan(selected, 'b').reads.r0).toMatchObject({ cursor: 'opaque', body: { limit: 6 } });
  expect(() => plan(selected, 'a')).toThrow(PageContinuationError);
  expect(
    [...walkStructuralContent(platformRegistry, selected.content)].filter((n) => n.type === 'TypeList'),
  ).toHaveLength(6);
  expect(document).toEqual(copy);
});

test('a list switch needs no Work catalogue and never grants a Work filter to another list', () => {
  const games = native('games', 'schema:VideoGame');
  const cast = native('cast', 'wd:Q95074');
  const mixed = native('mixed', 'schema:Book', 'schema:VideoGame');
  const document = page(tabs('media', games, mixed), tabs('people', cast, native('artists', 'schema:Person')));
  expect(validateComposition(platformRegistry, document)).toEqual([]);
  expect(validateDocumentFilters(platformRegistry, document, bundledRelease)).toEqual([]);
  const selection = { tabs: { media: 'mixed', people: 'artists' } };
  const selected = selectListPage(document, selection);
  expect(plan(selected).nodes).toEqual({ mixed: 'r0', artists: 'r1' });
  expect(plan(selected).reads.r0).toMatchObject({
    body: { filter: { type: { in: ['schema:Book', 'schema:VideoGame'] } }, sort: 'collections' },
  });
  for (const node of ['games', 'cast', 'mixed', 'artists'])
    expect(() => selectListPage(document, { ...selection, filters: [{ ...tag, node }] })).toThrow(ListSelectionError);
  expect(() => selectListPage(document, { tabs: { media: 'artists' } })).toThrow(ListSelectionError);
});

test('tags, genres and character ranges refine only the active work list, retaining its type, fixed predicate and native order', () => {
  const fixed = { statement: { property: 'schema:wordCount', range: { gte: 100, unit: '1' } } };
  const works = list('works', 20, JSON.stringify({ and: [fixed] }));
  works.props.sort = 'collections';
  works.props.paged = true;
  const document = page(tabs('group', native('other', 'schema:VideoGame'), works), list('sibling'));
  const input = structuredClone(document);
  const selection = {
    tabs: { group: 'works' },
    filters: [tag, genre],
    characterBands: { works: ['500k-1m', '100k-200k'] },
  };
  const selected = selectListPage(document, selection);
  expect(validateComposition(platformRegistry, selected)).toEqual([]);
  expect(validateDocumentFilters(platformRegistry, selected, bundledRelease)).toEqual([]);
  expect(plan(selected).reads).toEqual({
    r0: {
      kind: 'search',
      body: {
        limit: 12,
        sort: 'collections',
        filter: {
          and: [
            { type: { in: ['schema:Book'] } },
            fixed,
            { statement: { property: genre.property, in: [genre.concept], concept: { scheme: genre.scheme } } },
            { statement: { property: tag.property, in: [tag.concept], concept: { scheme: tag.scheme } } },
            {
              or: [
                {
                  statement: {
                    property: 'rezics:characterCount',
                    range: { type: 'quantity', unit: '1', gte: '100000', lte: '199999' },
                  },
                },
                {
                  statement: {
                    property: 'rezics:characterCount',
                    range: { type: 'quantity', unit: '1', gte: '500000', lte: '999999' },
                  },
                },
              ],
            },
          ],
        },
      },
    },
    r1: { kind: 'search', body: { limit: 12, sort: 'name', filter: { type: { in: ['schema:Book'] } } } },
  });
  expect(plan(selectListPage(document, { ...selection, filters: [genre, tag] }))).toEqual(plan(selected));
  expect(selection.filters).toEqual([tag, genre]);
  expect(document).toEqual(input);
});

test('reject foreign groups, inactive lists, mixed types, incompatible nodes and query programs', () => {
  const document = page(
    tabs('g', list('other'), list('works')),
    { type: 'TypeList', props: { ...list('mixed').props, types: ['schema:Book', 'bf:Instance'] } },
    { type: 'TypeList', props: { ...list('editions').props, types: ['bf:Instance'] } },
  );
  for (const request of [
    null,
    [],
    { sort: 'name' },
    { tabs: null },
    { tabs: [] },
    { tabs: { g: 1 } },
    { tabs: { missing: 'works' } },
    { tabs: { g: 'mixed' } },
    { tabs: { g: 'works\n' } },
    { tabs: { ['x'.repeat(65)]: 'works' } },
    { tabs: { constructor: 'works' } },
    { filters: [tag] },
    { filters: [null] },
    { filters: [tag, tag] },
    ...['works', 'mixed', 'editions', 'g', 'absent'].map((node) => ({ characterBands: { [node]: ['under-100k'] } })),
    ...[[], ['unknown'], ['1m-plus', '1m-plus']].map((other) => ({ characterBands: { other } })),
    { filters: Array.from({ length: MAX_BOOK_FILTERS + 1 }, (_, i) => ({ ...tag, node: 'id' + i })) },
    ...['mixed', 'editions', 'g', 'absent'].map((node) => ({ filters: [{ ...tag, node }] })),
    ...[
      { includeChildren: true },
      { concept: 'family' },
      { scheme: genre.scheme + '\n' },
      { property: 'schema:author' },
      { statement: {} },
      { node: '' },
      { scheme: '' },
    ].map((change) => ({ filters: [{ ...tag, node: 'other', ...change }] })),
  ])
    expect(() => selectListPage(document, request)).toThrow(ListSelectionError);
  expect(() => parseListSelection({ filters: [tag, tag] })).toThrow(ListSelectionError);
  const keys = Object.fromEntries(Array.from({ length: MAX_LIST_GROUPS + 1 }, (_, i) => ['g' + i, 'a']));
  expect(() => parseListSelection({ tabs: keys })).toThrow(ListSelectionError);
});

test('fixed filters still require release admission on inactive tabs and refinements cannot overflow the grammar', () => {
  const missing = list('invalid', 2, JSON.stringify({ statement: { property: 'schema:missing', in: ['x'] } }));
  const document = page(tabs('group', list('works'), missing));
  expect(validateComposition(platformRegistry, document)).toEqual([]);
  expect(validateDocumentFilters(platformRegistry, document, bundledRelease).length).toBeGreaterThan(0);
  const full = page(
    list('works', 1, JSON.stringify({ and: Array.from({ length: 31 }, () => ({ saved: 'books/works' })) })),
  );
  expect(validateComposition(platformRegistry, full)).toEqual([]);
  expect(() => selectListPage(full, { filters: [tag] })).toThrow(ListSelectionError);
  expect(() => selectListPage(full, { characterBands: { works: ['1m-plus'] } })).toThrow(ListSelectionError);
});

test('tab declarations are bounded, closed and point to a direct list', () => {
  const group = tabs('group', list('a'), list('b'));
  for (const change of [
    { active: 'other' },
    { active: 'a\n' },
    { active: null },
    { query: {} },
    { children: [list('a')] },
    { children: [list('a'), list('a')] },
    { children: [list('a'), { type: 'Text', props: { id: 'text', text: 'other' } }] },
    { children: [list('a'), tabs('nested', list('c'), list('d'))] },
    { children: [list('a'), ...Array.from({ length: MAX_LIST_TABS }, (_, i) => list('x' + i))] },
  ])
    expect(
      validateComposition(platformRegistry, page({ ...group, props: { ...group.props, ...change } })).length,
    ).toBeGreaterThan(0);
});

test('the most expensive combination may require moving a shared read to a different group', () => {
  const groups = [tabs('first', list('a', 24), list('b', 23)), tabs('second', list('c', 24), list('d', 1))];
  const fixed = [22, 21, 20, 18].map((n) => list('fixed' + n, n));
  // 81 fixed + 23 + 24 = 128. Counting all alternatives would incorrectly add one.
  expect(validateComposition(platformRegistry, page(...groups, ...fixed))).toEqual([]);
  const over = page(...groups, ...fixed, list('one', 1));
  expect(Object.keys(plan(over).reads)).toHaveLength(6);
  expect(validateComposition(platformRegistry, over)).toEqual(limit);
  expect(() => plan(selectListPage(over, { tabs: { first: 'b' } }))).toThrow(PageReadLimitError);
});

test('all independent choices count toward the distinct-read limit without enumerating the product', () => {
  const groups = Array.from({ length: MAX_LIST_GROUPS }, (_, g) =>
    tabs(
      'g' + g,
      ...Array.from({ length: MAX_LIST_TABS }, (_, i) =>
        list(`g${g}-t${i}`, 1, i === 0 ? undefined : JSON.stringify({ saved: `books/g${g}-t${i}` })),
      ),
    ),
  );
  expect(validateComposition(platformRegistry, page(...groups))).toEqual([]);
  const over = page(...groups, list('fixed', 1));
  expect(Object.keys(plan(over).reads)).toHaveLength(1);
  expect(validateComposition(platformRegistry, over)).toEqual(limit);
});

test('a refinement or cursor splitting a previously shared read must fit the current slot budget', () => {
  const document = page(...[24, 23, 22, 21, 20, 18].map((n) => list('n' + n, n)), list('works', 24));
  expect(validateComposition(platformRegistry, document)).toEqual([]);
  expect(() => plan(document, 'works')).toThrow(PageReadLimitError);
  expect(() => plan(selectListPage(document, { filters: [tag] }))).toThrow(PageReadLimitError);
});

test('a feed tab inherits its standalone work list even when it precedes the source', () => {
  const feed: ListTab = {
    type: 'BookFeed',
    props: { id: 'updates', source: 'works', title: 'Latest chapters', order: 'latestChapters', limit: 6 },
  };
  const group = tabs('serial', list('browse'), feed);
  const document = page(group, list('works'));
  expect(validateComposition(platformRegistry, document)).toEqual([]);
  expect(plan(document).nodes).toEqual({ browse: 'r0', works: 'r0' });
  const selected = selectListPage(document, { tabs: { serial: 'updates' }, filters: [tag] });
  const { reads, nodes } = plan(selected);
  expect(nodes).toEqual({ updates: 'r0', works: 'r1' });
  const read = reads.r0;
  expect(read).toEqual({ kind: 'bookFeed', source: 'works', order: 'latestChapters', limit: 6 });
  if (read?.kind !== 'bookFeed' || reads.r1?.kind !== 'search') throw new Error('Missing feed or source');
  expect(bookFeedFilter(selected, read)).toEqual(reads.r1.body.filter);
  expect(() => plan(selected, 'updates')).toThrow(PageContinuationError);
  expect(() =>
    selectListPage(document, {
      tabs: { serial: 'updates' },
      filters: [{ ...tag, node: 'updates' }],
    }),
  ).toThrow(ListSelectionError);
  for (const source of ['missing', 'browse']) {
    const invalid = page(tabs('serial', list('browse'), { ...feed, props: { ...feed.props, source } }));
    expect(validateComposition(platformRegistry, invalid)).toEqual([
      { pointer: '/content/0/props/children/1/props/source', code: 'invalid' },
    ]);
  }
});

test('all editorial slots share one UTC schedule and charge at most one selected daily work per read', () => {
  function daily(id: string, day: string) {
    const props: BookEditorialProps = {
      id,
      section: 'daily',
      entries: [{ id: 'pick', workId: tag.concept, day, note: { en: 'For today.' } }],
    };
    return { type: 'BookEditorial', props };
  }
  const first = daily('first', '2028-02-29');
  const second = daily('second', '2028-03-01');
  expect(validateComposition(platformRegistry, page(first, second))).toEqual([]);
  const schedule = first.props.entries;
  expect(plan(page(first)).reads.r0).toEqual({ kind: 'bookEditorial', section: 'daily', entries: schedule, limit: 1 });
  expect(validateComposition(platformRegistry, page(first, daily('other', '2028-02-29')))).toEqual([
    { pointer: '/content/1/props/entries/0/day', code: 'duplicate' },
  ]);
});

test('schema and composition keep geography outside list tabs, including inactive choices', () => {
  const group = tabs('group', native('games', 'schema:VideoGame'), native('editions', 'bf:Instance'));
  const validator = Compile(compositionSchema(platformRegistry) as never);
  expect(validator.Check(page(group))).toBe(true);
  expect(validateComposition(platformRegistry, page(group))).toEqual([]);
  const geo = { window: { kind: 'radius', center: [0, 0], radiusMeters: 500 } };
  const nearby = { type: 'TypeList', props: { ...list('nearby').props, geo } };
  expect(validateComposition(platformRegistry, page(nearby))).toEqual([]);
  expect(() => selectListPage(page(nearby), { filters: [{ ...tag, node: 'nearby' }] })).toThrow(ListSelectionError);
  const withGeo = page({ ...group, props: { ...group.props, children: [list('games'), nearby] } });
  expect(validator.Check(withGeo)).toBe(false);
  expect(validateComposition(platformRegistry, withGeo)).toContainEqual({
    pointer: '/content/0/props/children/1',
    code: 'invalid',
  });
  expect(validator.Check(page({ ...group, props: { ...group.props, active: 'a/b' } }))).toBe(false);
  expect(validator.Check(page(tabs('group', list('a'))))).toBe(false);
  const component = platformRegistry.components.find((item) => item.type === 'ListTabs');
  expect(component?.props).toMatchObject({ properties: { active: { '~safety': 'plainText', maxLength: 64 } } });
});

test('Book feeds budget each returned chapter or review together with its work', () => {
  function slots(order: BookFeedRead['order']) {
    return readCost({ kind: 'bookFeed', source: 'works', order, limit: 6 });
  }
  expect(slots('latestChapters')).toBe(12);
  expect(slots('updated')).toBe(12);
  expect(slots('recentReviews')).toBe(12);
  expect(slots('newSerials')).toBe(12);
  expect(slots('new')).toBe(6);
  expect(slots('recentlyCompleted')).toBe(6);
  expect(slots('topRatedCompleted')).toBe(6);
});

test('editorial slots include chapter targets, linked Collections and each native occurrence preview', () => {
  const work = { id: 'w', workId: tag.concept, note: { en: 'Introduction' } };
  const chapter = { ...work, catalogueId: tag.scheme, chapterId: genre.concept };
  const collection = { id: 'c', collectionId: genre.scheme, note: work.note };
  const scheduled = ['2028-02-29', '2028-03-01'].map((day) => ({ ...work, id: day, day }));
  const document = page(
    { type: 'BookEditorial', props: { id: 'pick', section: 'daily', entries: scheduled } },
    {
      type: 'BookEditorial',
      props: { id: 'links', section: 'featured', entries: [{ ...work, collectionId: genre.scheme }] },
    },
    {
      type: 'BookEditorial',
      props: {
        id: 'guide',
        section: 'guide',
        entries: [
          ...Array.from({ length: 4 }, (_, i) => ({ ...chapter, id: 'chapter-' + i })),
          ...Array.from({ length: 3 }, (_, i) => ({ ...work, id: 'classic-' + i })),
        ],
      },
    },
    {
      type: 'BookEditorial',
      props: {
        id: 'lists',
        section: 'themed',
        entries: [collection, { ...collection, id: 'repeat' }],
      },
    },
  );
  expect(BOOK_THEMED_PREVIEW_LIMIT).toBe(6);
  expect(validateComposition(platformRegistry, document)).toEqual([]);
  expect(Object.values(plan(document).reads).map(readCost)).toEqual([1, 2, 11, 14]);
});

test('only the active feed is charged at runtime, and the largest reachable plan must fit at publication', () => {
  const feed = (id: string, order: BookFeedRead['order']): ListTab => ({
    type: 'BookFeed',
    props: { id, source: 'works', title: id, order, limit: 12 },
  });
  const group = tabs('discovery', feed('new', 'new'), feed('updates', 'updated'));
  const fixed = Array.from({ length: 4 }, (_, i) =>
    list('fixed-' + i, 24, JSON.stringify({ saved: 'books/list-' + i })),
  );
  const full = page(list('works', 8), ...fixed, group);
  const select = (document: CompositionDocument) => selectListPage(document, { tabs: { discovery: 'updates' } });
  const slots = (document: CompositionDocument) =>
    Object.values(plan(document).reads).reduce((total, read) => total + readCost(read), 0);
  expect(slots(full)).toBe(116);
  expect(slots(select(full))).toBe(128);
  expect(validateComposition(platformRegistry, full)).toEqual([]);
  const over = page(list('works', 9), ...fixed, group);
  expect(slots(over)).toBe(117);
  expect(validateComposition(platformRegistry, over)).toEqual(limit);
  expect(() => plan(select(over))).toThrow(PageReadLimitError);
});
