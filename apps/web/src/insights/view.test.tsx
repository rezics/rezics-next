import { readInsightWindow, selectInsightWindow, startInsightWindow } from './windows';
import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { parseWorkbenchCaseSearch } from '../moderation/workbench-case/read-model';
import { workbenchScope, workbenchSearch } from '../moderation/workbench-queue/scope';
import { m } from '../paraglide/messages.js';
import type { Inventory, Result, Scope } from './contract';
import { dates } from './format';
import { bookInsightsHref, caseHref, queueHref } from './links';
import { activityRoute, periodSearch, studioSearch } from './route';
import { InsightsView } from './view';

const id = '01934567-80ac-7e78-9161-000000000111';
const report = '01934567-80ac-7e78-9161-000000000112';
const realm = { kind: 'realm', id } as const;
const observedAt = '2026-12-12T08:15:01Z';
const read = (scope: Scope, result: Result) =>
  renderToStaticMarkup(
    <InsightsView
      request={startInsightWindow(scope)}
      result={result}
      days="7"
      busy={false}
      onRead={() => {}}
      onDays={() => {}}
    />,
  );

test('a return uses the binding that issued that inventory cursor even after coverage changes', () => {
  const first = startInsightWindow({ kind: 'inventory', page: null });
  const inventory: Inventory = {
    kind: 'inventory',
    books: [],
    next: 'second',
    binding: { viewer: { accountId: id, authnEpoch: 4 }, scope: { kind: 'all-homes', route: 1, crossHome: 'partial' } },
  };
  const second = selectInsightWindow(first, inventory, 'second', 'next')!;
  const complete: Inventory = {
    ...inventory,
    binding: { ...inventory.binding, scope: { kind: 'all-homes', route: 1, crossHome: 'complete' } },
    next: 'third',
  };
  const third = selectInsightWindow(second, complete, 'third', 'next')!;
  const back = selectInsightWindow(third, { ...complete, next: null }, 'second', 'previous');
  expect(back?.scope).toEqual({ kind: 'inventory', page: { cursor: 'second', expected: inventory.binding } });
  expect(back?.trail.page).toBe(2);
  expect(selectInsightWindow(third, complete, 'unvisited', 'previous')).toBeUndefined();
  expect(selectInsightWindow(third, { kind: 'denied' }, undefined, 'first')).toBeUndefined();
});

test('a sparse inventory keeps its viewer on expiry and never counts a skipped address as Back', async () => {
  const binding: Inventory['binding'] = {
    viewer: { accountId: id, authnEpoch: 4 },
    scope: { kind: 'all-homes', route: 1, crossHome: 'partial' },
  };
  const first = startInsightWindow({ kind: 'inventory', page: null });
  const opened = await readInsightWindow(
    first,
    new AbortController().signal,
    async (scope) => {
      if (scope.kind !== 'inventory') throw new Error();
      if (scope.page) return { kind: 'stale' };
      return { kind: 'inventory', binding, books: [], next: 'expired' };
    },
    () => true,
  );
  expect(opened.result).toEqual({ kind: 'stale' });
  expect(opened.request.trail).toEqual({ page: 1, prior: [] });
  const replacement = selectInsightWindow(opened.request, opened.result, undefined, 'first');
  expect(replacement?.scope).toEqual({ kind: 'inventory', page: { cursor: null, expected: binding } });
});

test('East Asian period labels keep UTC boundaries and omit only shared date units', () => {
  const period = (from: string, until: string) => ({ from: Date.parse(from), until: Date.parse(until) });
  const week = period('2026-12-05', '2026-12-12');
  for (const locale of ['zh-Hans', 'zh-Hant'] as const) {
    expect(dates(week, locale)).toBe('2026年12月5日 –\u00a011日');
    expect(dates(period('2026-11-28', '2026-12-05'), locale)).toBe('2026年11月28日 –\u00a012月4日');
    expect(dates(period('2026-12-28', '2027-01-04'), locale)).toBe('2026年12月28日 –\u00a02027年1月3日');
    expect(dates(period('2026-12-31', '2027-01-01'), locale)).toBe('2026年12月31日');
  }
  expect(dates(week, 'ja')).toBe('2026年12月5日 ～\u00a011日');
});

test('case and queue links preserve the exact place, Realm, status and ordering', () => {
  for (const resolved of [false, true]) {
    const route = new URL(queueHref(id, resolved), 'https://web.test');
    expect(route.pathname).toBe('/moderation/workbench');
    const search = workbenchSearch(Object.fromEntries(route.searchParams));
    expect(workbenchScope(search)).toEqual({ kind: 'board', realmId: id, boardId: id });
    const exact = new URL(caseHref(id, report, resolved, !resolved), 'https://web.test');
    expect(exact.pathname).toBe('/moderation/cases/' + report);
    const parsed = parseWorkbenchCaseSearch(Object.fromEntries(exact.searchParams));
    expect(parsed).toMatchObject({
      boardId: id,
      realm: id,
      status: resolved ? 'resolved' : 'pending',
      order: resolved ? 'newest' : 'oldest',
    });
  }
});

test('the private shell keeps only duration changes within the same observation', () => {
  const { publicCache, readingWindowSearch } = activityRoute.staticData;
  expect(publicCache).toBe(false);
  expect(readingWindowSearch.test('days')).toBe(true);
  for (const key of ['catalogueId', 'revisionId', 'realmId', 'window', 'cursor', 'daysAfter', 'holidays'])
    expect(readingWindowSearch.test(key)).toBe(false);
});

test('scope validation never treats a malformed exact version as author inventory', () => {
  expect(() => studioSearch({ revisionId: report })).toThrow();
  expect(() => studioSearch({ catalogueId: 'bad' })).toThrow();
  expect(() => periodSearch({ days: ['7', '28'] })).toThrow();
  const href = new URL(bookInsightsHref('28', id, report), 'https://web.test');
  expect(studioSearch(Object.fromEntries(href.searchParams))).toEqual({
    catalogueId: id,
    revisionId: report,
    days: '28',
  });
});

test('sparse rows show unknowns, a measured empty period shows zero, and denial removes actions', () => {
  const page = {
    ...realm,
    title: 'Night Train',
    observedAt,
    more: true,
    filings: [],
    pending: { count: 0, more: true, oldest: null },
  };
  const sparse = read(realm, page);
  expect(sparse).toContain(m.rw_insights_unknown());
  expect(sparse).toContain(m.rw_insights_partial_empty());
  expect(sparse).toContain('/realms/' + id + '/manage?section=moderation');
  const empty = read(realm, { ...page, more: false, pending: { ...page.pending, more: false } });
  expect(empty).toContain(m.rw_insights_empty());
  expect(empty).toContain(m.rw_insights_covered());
  expect(empty).toContain('>0<');
  expect(empty).not.toContain(m.rw_insights_unknown());
  const denied = read(realm, { kind: 'denied' });
  expect(denied).not.toContain('Night Train');
  expect(denied).not.toContain('/moderation/workbench');
  expect(denied).not.toContain('/manage');
});

test('creator drill-down carries the pinned publication ID and a return to the Book and Studio', () => {
  const page = read(
    { kind: 'book', id },
    {
      kind: 'book',
      id,
      observedAt,
      title: 'Night Train',
      createdAt: '2026-11-01T09:30:00Z',
      more: false,
      changes: [{ id: report, change: 'withdrawal', createdAt: '2026-12-05T00:00:00Z' }],
    },
  );
  expect(page).toContain('revisionId=' + report);
  expect(page).toContain('/studio?catalogueId=' + id);
  expect(page).toContain(m.rw_insights_withdrawal());
  const outline = read(
    { kind: 'version', id, revisionId: report, cursor: null },
    {
      kind: 'version',
      id,
      revisionId: report,
      title: 'Night Train',
      createdAt: '2026-11-01T09:30:00Z',
      withdrawn: true,
      items: [],
      next: null,
    },
  );
  expect(outline).toContain(m.studio_book_history_release_empty());
  expect(outline).toContain('/insights/studio?days=7&amp;catalogueId=' + id);
});

test('a partial timeline never turns an unobserved day into zero or marks a case as oldest', () => {
  const page = read(realm, {
    ...realm,
    title: 'Translation workshop',
    observedAt,
    more: true,
    pending: { count: 0, more: true, oldest: null },
    filings: [
      {
        id: report,
        target: 'post',
        createdAt: '2026-12-09T22:00:00Z',
        resolvedAt: '2026-12-09T23:00:00Z',
        outcome: 'dismissed',
      },
    ],
  });
  expect(page).toContain('role="toolbar"');
  expect(page).toContain('aria-current="page"');
  expect(page).toContain('/insights/realms/' + id + '?days=7');
  expect(page).toContain(m.rw_insights_bounds());
  expect(page).not.toContain('>0<');
  expect(page).not.toContain(m.rw_insights_oldest());
  expect(page.match(/>\?</g)).toHaveLength(6);
  expect(page).toContain('≥2');
  expect(page).toContain(m.rw_insights_filed() + ' ' + m.rw_insights_at_least({ count: '1' }));
  expect(page).toContain(m.rw_insights_resolved() + ' ' + m.rw_insights_at_least({ count: '1' }));
  expect(page.match(new RegExp('/moderation/cases/' + report, 'g'))).toHaveLength(2);
});

test('a known change with an unclassified outline preserves its date, link and uncertainty', () => {
  const page = read(
    { kind: 'book', id },
    {
      kind: 'book',
      id,
      observedAt,
      title: 'Workshop notes',
      createdAt: '2026-11-01T09:30:00Z',
      more: false,
      changes: [{ id: report, change: 'unclassified', createdAt: '2026-12-07T09:00:00Z' }],
    },
  );
  expect(page).toContain(m.rw_insights_unchecked());
  expect(page).toContain(m.rw_insights_unclassified());
  expect(page).not.toContain(m.rw_insights_covered());
  expect(page).toContain(m.rw_insights_unknown());
  expect(page).toContain('revisionId=' + report);
  expect(page).toContain('aria-current="page"');
  expect(page).toContain('/insights/studio?days=7&amp;catalogueId=' + id);
  expect(page).toContain(m.rw_insights_switch_book());
  expect(page).toContain(m.rw_studio_overview());
  expect(page).not.toContain('≥1');
});

test('a returning Studio day follows UTC rollover and shows only freshly disclosed revisions for that date', () => {
  const day = Date.parse('2026-12-05T00:00:00Z');
  const other = '01934567-80ac-7e78-9161-000000000113';
  const page = renderToStaticMarkup(
    <InsightsView
      request={startInsightWindow({ kind: 'book', id })}
      days="7"
      busy={false}
      onDays={() => {}}
      onRead={() => {}}
      visit={{
        root: { current: null },
        selection: { range: 'current', day, action: 'publication:' + report },
        open() {},
        back() {},
      }}
      result={{
        kind: 'book',
        id,
        title: 'Workshop notes',
        createdAt: '2026-11-01T09:30:00Z',
        observedAt: '2026-12-13T00:01:00Z',
        more: true,
        changes: [
          { id: other, change: 'release', createdAt: '2026-12-11T09:00:00Z' },
          { id: report, change: 'unclassified', createdAt: '2026-12-05T09:00:00Z' },
        ],
      }}
    />,
  );
  expect(page).toContain(dates({ from: day, until: day + 86_400_000 }) + ' · UTC');
  expect(page).toContain('revisionId=' + report);
  expect(page).not.toContain('revisionId=' + other);
  expect(page).toContain(m.rw_insights_unknown());
  expect(page).toContain(m.rw_insights_partial());
  expect(page).toContain(m.rw_insights_unclassified());
});
