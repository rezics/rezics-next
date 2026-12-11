import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { parseWorkbenchCaseSearch } from '../moderation/workbench-case/read-model';
import { workbenchScope, workbenchSearch } from '../moderation/workbench-queue/scope';
import { m } from '../paraglide/messages.js';
import type { Result, Scope } from './contract';
import { bookInsightsHref, caseHref, queueHref } from './links';
import { periodSearch, studioSearch } from './route';
import { InsightsView } from './view';

const id = '01934567-80ac-7e78-9161-000000000111';
const report = '01934567-80ac-7e78-9161-000000000112';
const realm = { kind: 'realm', id } as const;
const observedAt = '2026-12-12T08:15:01Z';
const read = (scope: Scope, result: Result) =>
  renderToStaticMarkup(
    <InsightsView scope={scope} result={result} days="7" busy={false} onRead={() => {}} onDays={() => {}} />,
  );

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
      withdrawn: true,
      items: [],
      next: null,
    },
  );
  expect(outline).toContain(m.studio_book_history_release_empty());
  expect(outline).toContain('/insights/studio?days=7&amp;catalogueId=' + id);
});
