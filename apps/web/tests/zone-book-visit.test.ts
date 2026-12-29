import { expect, test } from 'bun:test';
import { parseSearch, stringifySearch } from '../src/router-search';
import { advanceZoneCallback } from '../src/zones/callback';
import {
  bookCollectionRow,
  bookCharacterHref,
  bookFilterHref,
  listTabHref,
  parseZoneVisit,
  retainZoneCursor,
  zoneListHref,
  zonePageSearch,
  zoneReadSearch,
  zoneVisitHref,
  zoneVisitIdentity,
  zoneVisitReturn,
  zoneVisitSearch,
  type ZoneVisit,
} from '../src/zones/visit';

const zoneId = '0192f3a0-6c1e-7b2a-9d4e-000000000040';
const tag = {
  node: 'works',
  property: 'schema:keywords' as const,
  scheme: '0192f3a0-6c1e-7b2a-9d4e-000000000041',
  concept: '0192f3a0-6c1e-7b2a-9d4e-000000000042',
};
const genre = { ...tag, property: 'schema:genre' as const, scheme: '0192f3a0-6c1e-7b2a-9d4e-000000000043' };
const first: ZoneVisit = { locale: 'zh-Hant', zoneId, target: { kind: 'route', route: 'works' }, cursor: 'opaque-2' };
const selected = parseZoneVisit(bookFilterHref(first, tag.node, tag))!;
const combined = parseZoneVisit(bookFilterHref(selected, genre.node, genre))!;

test('Book terms round-trip through the Web router, with focus outside the native request', () => {
  const renamed = { ...tag, label: '新名稱' };
  expect(bookFilterHref(first, tag.node, renamed)).toBe(zoneVisitHref(selected));
  expect(selected.cursor).toBeUndefined();
  expect(combined.selection?.filters).toEqual([genre, tag]);
  const href = zoneListHref(combined, 'opaque-3');
  const search = zonePageSearch(parseSearch(new URL(href, 'https://example.org').search));
  const focus = tag.node + '.' + tag.concept;
  const reload = zonePageSearch(parseSearch(stringifySearch({ ...search, focus })));
  expect(zoneReadSearch(reload)).toEqual({ selection: combined.selection, cursor: 'opaque-3' });
  expect(zoneVisitSearch(reload)).toEqual({ ...zoneReadSearch(reload), focus });
  expect(zoneVisitSearch(reload, true)).toEqual({ selection: combined.selection, focus });
  expect(zoneVisitSearch(reload).cursor).toBe('opaque-3');
  expect(parseZoneVisit(bookFilterHref(combined, tag.node, tag))?.selection?.filters).toEqual([genre]);
  expect(parseZoneVisit(bookFilterHref(combined, tag.node))?.selection).toBeUndefined();
});

test('character edits keep a sibling, reset the active cursor and clear only the chosen Work list', () => {
  const visit: ZoneVisit = {
    ...first,
    selection: { ...selected.selection, characterBands: { classic: ['1m-plus'] } },
  };
  const current = parseZoneVisit(
    bookCharacterHref(
      visit,
      'works',
      {
        and: [
          { type: { in: ['schema:Book'] } },
          { statement: { property: tag.property, in: [tag.concept], concept: { scheme: tag.scheme } } },
        ],
      },
      ['500k-1m', '100k-200k'],
    )!,
  )!;
  const characterBands = { classic: ['1m-plus'], works: ['100k-200k', '500k-1m'] };
  expect(current.cursor).toBeUndefined();
  expect(current.selection).toEqual({ filters: [tag], characterBands });
  expect(parseZoneVisit(bookFilterHref(current, 'works', tag))?.selection).toEqual({ characterBands });
  expect(parseZoneVisit(bookFilterHref(current, 'works'))?.selection).toEqual({
    characterBands: { classic: ['1m-plus'] },
  });
  expect(parseZoneVisit(listTabHref(current, 'browse', 'works', 'editions'))?.selection).toEqual({
    tabs: { browse: 'editions' },
    characterBands: { classic: ['1m-plus'] },
  });
});

test('changing one tab retires its list and request while keeping sibling intent', () => {
  const current = {
    ...combined,
    cursor: 'opaque-3',
    selection: { ...combined.selection, tabs: { picks: 'classic', browse: 'works' } },
  };
  const next = parseZoneVisit(listTabHref(current, 'browse', 'works', 'games'))!;
  expect(next.selection).toEqual({ tabs: { picks: 'classic', browse: 'games' } });
  expect(next.cursor).toBeUndefined();
  expect(next.focus).toBe('browse');
  const sibling = parseZoneVisit(listTabHref(current, 'picks', 'classic', 'new'))!;
  expect(sibling.selection).toEqual({ tabs: { picks: 'new', browse: 'works' }, filters: [genre, tag] });
  const original = advanceZoneCallback(undefined, current, '4');
  expect(advanceZoneCallback(original, sibling, '4').key).not.toBe(original.key);
  expect(retainZoneCursor(current, zoneVisitIdentity(sibling, '4'), '4')).toBeUndefined();
});

test('themed return addresses keep the exact member even with full-length editorial keys', () => {
  const entry = 'a'.repeat(64);
  const row = bookCollectionRow(entry, tag.scheme, tag.concept);
  expect(row).toBe([entry, tag.scheme, tag.concept].join('~'));
  expect(bookCollectionRow('other', tag.scheme, tag.concept)).not.toEqual(row);
  const focus = 'themed.' + zoneId + '.' + row;
  expect(parseZoneVisit(zoneVisitHref({ ...combined, focus }))?.focus).toBe(focus);
  expect(zoneVisitReturn(zoneVisitHref({ ...combined, focus: focus + '~extra' }))).toBeUndefined();
  expect(bookCollectionRow(entry + 'b', tag.scheme, tag.concept)).toBeUndefined();
});

test('return locators reject extra claims, duplicate selectors and invalid focus IDs', () => {
  const url = zoneVisitHref(selected);
  for (const suffix of ['&selection=bad', '&focus=bad.subject', '&viewer=a', '&cursor=bad/cursor']) {
    expect(zoneVisitReturn(url + suffix)).toBeUndefined();
  }
  for (const selection of [
    { filters: [{ ...tag, count: 2 }] },
    { filters: [{ ...tag, property: 'schema:name' }] },
    { tabs: { works: [] } },
    { source: zoneId },
  ]) {
    expect(
      zoneVisitReturn(zoneVisitHref(first) + '&' + new URLSearchParams({ selection: JSON.stringify(selection) })),
    ).toBeUndefined();
  }
});
