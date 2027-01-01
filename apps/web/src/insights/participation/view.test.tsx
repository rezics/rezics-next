import { expect, test } from 'bun:test';
import { QueryClient } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { privateReaderFingerprint } from '../../moderation/private-reader-origin';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { threadLocation } from '../../threads/thread-href';
import { participationHref, participationSearch, type Filters } from './address';
import type { Observation, ParticipationRead, Result } from './contract';
import { ParticipationView } from './view';
import { observeParticipation } from './visit';

const realmId = '01934567-80ac-7e78-9161-000000000111';
const id = '01934567-80ac-7e78-9161-000000000112';
const locale = getLocale();
const selection = { realmId, locale, cursor: null };
const row = { id, publishedAt: '2026-12-09T00:00:00Z', title: 'Through the looking glass', pinned: true };
const page: Observation = {
  kind: 'ready',
  selection,
  title: 'Readers',
  address: 'readers',
  observedAt: '2026-12-12T22:10:00Z',
  discussions: [row],
  next: null,
  missingDates: false,
};
const filters: Filters = { days: '7', window: 'current', from: '/' + locale + '/realms/by-address/readers?view=about' };
function show(result: Result | null, applied = filters, busy = false, previous?: string) {
  return renderToStaticMarkup(
    <ParticipationView
      owner="private"
      realmId={realmId}
      result={result}
      busy={busy}
      filters={applied}
      paging={{
        previous,
        trail: {
          page: result?.kind === 'ready' && result.selection.cursor ? null : 1,
          prior: previous ? [previous] : [],
        },
        track: () => {},
        arrived: () => {},
      }}
      current={() => true}
      onFilter={() => {}}
      onRead={() => {}}
    />,
  );
}

test('the selected period opens only its exact discussions and retains the validated public origin via management', () => {
  const current = show(page);
  expect(current).toContain(threadLocation(locale, row));
  expect(current).toContain(m.board_pin_badge());
  expect(current).toContain('replyStatus=no-replies&amp;questionsOnly=yes');
  expect(current).toContain(m.board_visible_replies());
  expect(current).toContain('/realms/' + realmId + '/manage?from=' + encodeURIComponent(filters.from!));
  expect(current).not.toContain('moderation');
  expect(current).not.toContain('/insights/realms/');
  const previous = show(page, { ...filters, window: 'previous', from: '/' + locale + '/realms/' + id });
  expect(previous).not.toContain(row.title);
  expect(previous).not.toContain('from=');
  expect(previous).toContain(m.rw_insights_empty());
  expect(previous).toContain('>0<');
  expect(show(page, filters, true)).toContain(row.title);
});

test('only statuses observed on this page in the selected period appear in the local selector', () => {
  const other = '01934567-80ac-7e78-9161-000000000113';
  const observation: Observation = {
    ...page,
    next: 'earlier',
    discussions: [row, { ...row, id: other, publishedAt: '2026-12-01T10:00:00Z' }],
    questions: [
      {
        threadId: row.id,
        status: 'answered',
        answer: { postId: '01934567-80ac-7e78-9161-000000000114', revisionId: '01934567-80ac-7e78-9161-000000000115' },
      },
      { threadId: other, status: 'unaccepted' },
    ],
  };
  const current = show(observation);
  expect(current).toContain(m.rwactivityq_filter());
  expect(current).toContain('value="answered"');
  expect(current).not.toContain('value="unaccepted"');
  expect(current).toContain('replyStatus=unaccepted');
  expect(current).toContain(m.rw_activity_partial());
  const previous = show(observation, { ...filters, window: 'previous' });
  expect(previous).toContain('value="unaccepted"');
  expect(previous).not.toContain('value="answered"');
  expect(show(page)).not.toContain(m.rwactivityq_filter());
  expect(show({ ...page, questions: [] })).not.toContain(m.rwactivityq_filter());
  expect(show({ ...observation, discussions: [row] }, { ...filters, window: 'previous' })).not.toContain(
    m.rwactivityq_filter(),
  );
});

test('comparison bars share one scale and never imply a total for missing dates or partial pages', () => {
  const second = { ...row, id: '01934567-80ac-7e78-9161-000000000113', pinned: false };
  const earlier = { ...second, id: '01934567-80ac-7e78-9161-000000000114', publishedAt: '2026-12-01T10:00:00Z' };
  const complete = { ...page, discussions: [row, second, earlier] };
  const widths = (result: Observation, period = filters) =>
    [...show(result, period).matchAll(/style="width:(\d+)%"/g)].map((match) => match[1]);
  expect(widths(complete)).toEqual(['100', '50']);
  expect(widths(complete, { ...filters, window: 'previous' })).toEqual(['100', '50']);
  expect(widths(complete, { ...filters, days: '28' })).toEqual(['100', '0']);
  expect(widths({ ...complete, discussions: [] })).toEqual([]);
  expect(widths({ ...complete, missingDates: true })).toEqual([]);
  expect(widths({ ...complete, next: 'more' })).toEqual([]);
  expect(widths({ ...complete, selection: { ...selection, cursor: 'more' } })).toEqual([]);
});

test('sparse, empty, undated and final continuation pages never confuse lower bounds with a complete count', () => {
  const sparse = show({ ...page, discussions: [], next: 'more' });
  expect(sparse).toContain(m.rw_activity_partial());
  expect(sparse).toContain(m.rw_insights_unknown());
  expect(sparse).toContain(m.library_window_number({ page: 2 }));
  expect(sparse).not.toContain('>0<');
  const undated = show({ ...page, missingDates: true });
  expect(undated).toContain(m.rw_activity_undated());
  expect(undated).toContain(m.rw_insights_at_least({ count: '1' }));
  expect(undated).not.toContain(m.rw_activity_partial());
  const last = show({ ...page, selection: { ...selection, cursor: 'last' } });
  expect(last).toContain(m.library_collections_first_page());
  expect(last).not.toContain('rel="prev"');
  expect(last).toContain(m.rw_activity_partial());
  expect(last).not.toContain(m.rw_insights_covered());
  expect(show({ ...page, discussions: [] })).toContain(m.rw_insights_covered());
});

test('a known previous window keeps the selected period and admitted origin without reusing other cursors', () => {
  const targeted = { ...filters, days: '28', window: 'previous' } as const;
  const result = { ...page, selection: { ...selection, cursor: 'here' }, discussions: [], next: 'after' };
  const html = show(result, targeted, false, 'before/+window=');
  const href = (attribute: string) =>
    html
      .match(/<a [^>]*>/g)
      ?.find((tag) => tag.includes(attribute))
      ?.match(/href="([^"]+)"/)?.[1]
      ?.replaceAll('&amp;', '&');
  expect(href('rel="prev"')).toBe('/' + locale + participationHref(realmId, targeted, 'before/+window='));
  expect(href(`title="${m.library_collections_first_page()}"`)).toBe(
    '/' + locale + participationHref(realmId, targeted, null),
  );
  expect(href('rel="next"')).toBe('/' + locale + participationHref(realmId, targeted, 'after'));
  expect(html).toContain(m.rw_activity_empty_page());
  expect(html).not.toContain(m.rw_insights_covered());
});

test('no retained titles, discussion links or workspace actions after refusal, expiry or failure', () => {
  for (const result of [
    null,
    { kind: 'denied' },
    { kind: 'unavailable' },
    { kind: 'expired' },
    { kind: 'closed' },
  ] as const) {
    const output = show(result, filters, false, 'earlier/+window=');
    expect(output).not.toContain('rel="prev"');
    expect(output).not.toContain('earlier');
    expect(output).not.toContain(row.title);
    expect(output).not.toContain(page.title);
    expect(output).not.toContain('/manage');
    expect(output).not.toContain('/threads/');
    expect(output).not.toContain(m.managed_refresh());
  }
  expect(show({ kind: 'expired' })).toContain(m.board_directory_restart());
  expect(show({ kind: 'unavailable' })).toContain(m.status_retry());
});

test('pagination keeps period, locale-specific reading origin and opaque cursor with no implicit invalid restart', () => {
  const search = { ...filters, window: 'previous', days: '28', cursor: 'next/+page=' } as const;
  const url = new URL(participationHref(realmId, search, search.cursor), 'https://web.test');
  expect(participationSearch(Object.fromEntries(url.searchParams))).toEqual(search);
  for (const bad of [{ days: '8' }, { window: 'other' }, { cursor: '' }, { cursor: ['a', 'b'] }])
    expect(() => participationSearch(bad)).toThrow();
});

test('origin, exact scope, equal-session replacement and departure fence a pending private observation', async () => {
  const client = new QueryClient();
  const session = { state: 'signed-in', subject: id, csrfToken: null };
  client.setQueryData(['session'], session);
  const readerOrigin = { subject: id, csrfFingerprint: await privateReaderFingerprint(null) };
  const receive = (read: ParticipationRead) =>
    observeParticipation(client, selection, async () => read, new AbortController().signal);
  expect(await receive({ result: page, readerOrigin })).toEqual(page);
  for (const origin of [null, { ...readerOrigin, subject: realmId }, { ...readerOrigin, csrfFingerprint: 'foreign' }])
    expect(await receive({ result: page, readerOrigin: origin })).toEqual({ kind: 'denied' });
  for (const wrong of [{ realmId: id }, { cursor: 'another' }, { locale: locale === 'en' ? 'ja' : 'en' } as const]) {
    const result = { ...page, selection: { ...selection, ...wrong } };
    expect(await receive({ result, readerOrigin })).toEqual({ kind: 'unavailable' });
  }
  const deferred = Promise.withResolvers<ParticipationRead>();
  const controller = new AbortController();
  const pending = observeParticipation(client, selection, () => deferred.promise, controller.signal);
  client.setQueryData(['session'], { ...session });
  deferred.resolve({ readerOrigin, result: page });
  expect(await pending).toEqual({ kind: 'denied' });
  const departed = observeParticipation(client, selection, () => deferred.promise, controller.signal);
  controller.abort();
  await expect(departed).rejects.toThrow();
  client.clear();
});
