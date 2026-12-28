import { installReactGlobals } from './support/dom-globals.ts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, mock, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as start from '../.storybook/react-start';
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
const { operationGroups } = await import('../src/kernel/exposure');
import { reporterHistoryReturnHref, reporterHistoryStatusHref } from '../src/moderation/reporter-history/navigation';
import { prepareReporterHistoryVisit, type ReporterHistoryReader } from '../src/moderation/reporter-history/journey';
import type {
  ReporterHistoryEntry,
  ReporterHistoryPage as HistoryPage,
  ReporterHistoryQuery,
} from '../src/moderation/reporter-history/model';
import { privateReaderFingerprint } from '../src/moderation/private-reader-origin';
const { ReporterStatusPage } = await import('../src/moderation/reporter-status-view');
const { libraryNavigation } = await import('../src/library/navigation');
import { m } from '../src/paraglide/messages.js';
import { getLocale, localizeHref, locales, setLocale } from '../src/paraglide/runtime.js';
import { ruleRef } from '../src/stories/moderation/reports/rule';

const reportId = '11111111-1111-8111-8111-123411111111';
const secondReportId = '33333333-3333-8333-8333-345633333333';
const targetId = '22222222-2222-7222-8222-234522222222';

function entry(id: string, title: string): ReporterHistoryEntry {
  return {
    id,
    target: { kind: 'thread', id: targetId },
    revisionId: null,
    reason: 'spam',
    evidence: 'Private submission evidence',
    createdAt: '2026-10-27T08:00:00.000Z',
    outcome: null,
    resolvedAt: null,
    targetSummary: { state: 'available', label: title, href: `/v1/threads/${targetId}` },
    viewer: { ownsReport: true },
    actions: {
      open: { method: 'GET', href: `/v1/reports/${id}` },
      follow: { method: 'GET', href: `/v1/reports/${id}` },
      target: { method: 'GET', href: `/v1/threads/${targetId}` },
    },
  };
}

function page(
  entries: readonly ReporterHistoryEntry[],
  cursor: string | undefined,
  selectedReportId: string | null = null,
  nextCursor: string | null = null,
): HistoryPage {
  return {
    state: 'ready',
    entries,
    selectedReportId,
    nextCursor,
    retry: { cursor: cursor ?? null },
    viewer: { kind: 'reporter' },
  };
}

test('My reports is a signed-in Library destination without a private operation gate and provides a fixed local return', () => {
  const destinations = libraryNavigation.filter((item) => item.id === 'library.own-reports');
  expect(destinations).toHaveLength(1);
  expect(destinations[0]).toMatchObject({
    href: '/moderation/reports',
    group: 'personal',
    signedIn: true,
  });
  expect(destinations[0]).not.toHaveProperty('operation');
  expect(Object.hasOwn(operationGroups, 'report.own_history')).toBe(false);
  const label = destinations[0]!.label;
  if (typeof label !== 'function') throw new Error('My reports must use a localized label');
  for (const locale of locales) expect(label({ locale, pathname: '/moderation/reports' })).toBeTruthy();

  const cursor = 'opaque/+%2F cursor';
  const back = reporterHistoryReturnHref(
    { historyCursor: cursor, historyReportId: reportId, returnTo: 'https://untrusted.example/path' },
    reportId,
  );
  const destination = new URL(back!, 'https://site.test');
  expect(destination.origin).toBe('https://site.test');
  expect(destination.pathname).toBe('/moderation/reports');
  expect(destination.searchParams.get('cursor')).toBe(cursor);
  expect(destination.searchParams.get('reportId')).toBeNull();
  expect(destination.hash).toBe(`#report-${reportId}`);
  const fromSelectedPage = new URL(reporterHistoryStatusHref(reportId, cursor, secondReportId), destination);
  const returned = new URL(
    reporterHistoryReturnHref(Object.fromEntries(fromSelectedPage.searchParams), reportId)!,
    destination,
  );
  expect(returned.searchParams.get('reportId')).toBe(secondReportId);
  expect(returned.searchParams.get('cursor')).toBe(cursor);
  expect(returned.hash).toBe(`#report-${reportId}`);
  expect(reporterHistoryReturnHref({ historyReportId: secondReportId }, reportId)).toBeNull();
  expect(
    new URL(reporterHistoryStatusHref(reportId, cursor), 'https://site.test').searchParams.get('historyCursor'),
  ).toBe(cursor);
});

test('mounted history replaces one page, retries the exact cursor, links exact status and retires on exposure replacement', async () => {
  const { Window } = await import('happy-dom');
  const window = new Window({ url: 'https://site.test/en/moderation/reports?cursor=start%2Ffrontier' });
  const restoreDomGlobals = installReactGlobals(window, {
    MutationObserver: window.MutationObserver,
    getComputedStyle: window.getComputedStyle.bind(window),
  });

  const { ReporterHistoryCurrent, ReporterHistoryPage } = await import('../src/moderation/reporter-history/view');
  const { sessionQuery } = await import('../src/session/query');
  const { viewerExposureQuery } = await import('../src/kernel/viewer-exposure');
  const { browserObservation } = await import('../src/reader/lifetime/index');
  const previousLocale = getLocale();
  setLocale('en', { reload: false });
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  cache.setQueryData(sessionQuery.queryKey, {
    state: 'signed-in',
    subject: 'reporter-account',
    csrfToken: 'credential',
  });
  const exposureOwner = browserObservation(cache);
  const releaseExposure = exposureOwner.subscribe(() => {});
  const admission = exposureOwner.getSnapshot();
  if (admission.state !== 'signed-in') throw new Error('The mounted test needs its prepared browser account');
  cache.setQueryData(viewerExposureQuery(admission.observation).queryKey, {
    subject: 'reporter-account',
    admitted: [],
  });
  const origin = {
    subject: 'reporter-account',
    csrfFingerprint: await privateReaderFingerprint('credential'),
  };
  const first = entry(reportId, 'First private report');
  const second = entry(secondReportId, 'Selected private report');
  const initial = await prepareReporterHistoryVisit(cache, { cursor: 'start/frontier' }, 'en', async (query) => ({
    readerOrigin: origin,
    result: {
      state: 'loaded',
      nativeSourceFingerprint: 'native-source',
      page: { ...page([first], query.cursor, null, 'next/frontier'), retry: { cursor: query.cursor ?? null } },
    },
  }));
  const reads: ReporterHistoryQuery[] = [];
  let continuationAttempts = 0;
  const read: ReporterHistoryReader = async (query) => {
    reads.push({ ...query });
    if (query.cursor === 'next/frontier' && query.reportId === undefined && continuationAttempts++ === 0)
      throw new Error('Retry the same cursor');
    const selected = query.reportId === secondReportId;
    return {
      readerOrigin: origin,
      result: {
        state: 'loaded',
        nativeSourceFingerprint: 'native-source',
        page: {
          ...page([second], query.cursor, selected ? secondReportId : null),
          retry: { cursor: query.cursor ?? null },
        },
      },
    };
  };
  const container = window.document.createElement('div');
  window.document.body.append(container);
  const { act } = await import('react');
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(container);
  const draw = () =>
    createElement(QueryClientProvider, { client: cache }, createElement(ReporterHistoryCurrent, { initial, read }));

  try {
    await act(async () => {
      root.render(draw());
    });
    expect(container.textContent).toContain('First private report');
    const firstRow = container.querySelector('ol > li')!;
    expect(firstRow.querySelector('h2')?.textContent).toBe('First private report');
    expect(firstRow.textContent?.split(m.reporter_status_pending())).toHaveLength(2);
    expect(firstRow.querySelector('a[data-reporter-status]')?.getAttribute('data-report-id')).toBe(reportId);
    const target = firstRow.querySelector<HTMLAnchorElement>('a:not([data-reporter-status])')!;
    expect(target.getAttribute('href')).toBe(`/${getLocale()}/threads/${targetId}`);
    expect(firstRow.querySelector('a[href^="/v1/"]')).toBeNull();
    target.addEventListener('click', (event) => event.preventDefault(), { once: true });
    await act(() => target.click());
    expect(reads).toEqual([]);

    const continueButton = [...container.querySelectorAll('button')].find((button) =>
      button.textContent?.includes('Load more'),
    );
    if (!continueButton) throw new Error('The first page should offer its sparse continuation');
    await act(async () => {
      continueButton.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(container.textContent).toContain('next page could not be loaded');

    const retryButton = [...container.querySelectorAll('button')].find((button) =>
      button.textContent?.includes('Try again'),
    );
    if (!retryButton) throw new Error('The failed continuation should expose retry');
    await act(async () => {
      retryButton.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(reads.slice(0, 2)).toEqual([{ cursor: 'next/frontier' }, { cursor: 'next/frontier' }]);
    expect(container.textContent).toContain('Selected private report');
    expect(container.textContent).not.toContain('First private report');

    const statusLink = container.querySelector<HTMLAnchorElement>('a[href*="historyReportId"]');
    if (!statusLink) throw new Error('The continuation should open the receipt directly');
    expect(container.querySelectorAll('a[data-reporter-status]')).toHaveLength(1);
    expect(statusLink.getAttribute('role')).toBeNull();
    const statusUrl = new URL(statusLink.href);
    expect(statusUrl.pathname).toBe(`/en/moderation/reports/${secondReportId}`);
    expect(statusUrl.searchParams.get('historyCursor')).toBe('next/frontier');
    expect(statusUrl.searchParams.get('historyReportId')).toBe(secondReportId);

    await act(async () => {
      cache.setQueryData(viewerExposureQuery(admission.observation).queryKey, {
        subject: 'reporter-account',
        admitted: ['personal_library'],
      });
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(container.textContent).not.toContain('Selected private report');
    expect(container.textContent).not.toContain('spam');
  } finally {
    await act(async () => root.unmount());
    releaseExposure();
    cache.clear();
    setLocale(previousLocale, { reload: false });
    restoreDomGlobals();
    window.close();
  }
});

test('localized page states distinguish preparation, completion, denial, continuation retry, selection and expiry', async () => {
  const { ReporterHistoryPage } = await import('../src/moderation/reporter-history/view');
  const currentLocale = getLocale();
  setLocale('en', { reload: false });
  const render = (result: Parameters<typeof ReporterHistoryPage>[0]['result'], query: ReporterHistoryQuery = {}) =>
    renderToStaticMarkup(createElement(ReporterHistoryPage, { result, query }));
  try {
    const preparing = render({
      state: 'loaded',
      nativeSourceFingerprint: 'source',
      page: { ...page([], undefined), state: 'preparing' },
    });
    expect(preparing).toContain('report history is being prepared');
    expect(preparing).not.toContain('You have not submitted any reports');
    expect(render({ state: 'loaded', nativeSourceFingerprint: 'source', page: page([], undefined) })).toContain(
      'You have not submitted any reports',
    );
    const sparse = render({
      state: 'loaded',
      nativeSourceFingerprint: 'source',
      page: page([], undefined, null, 'next'),
    });
    expect(sparse).toContain('continue to the next page');
    expect(sparse).not.toContain('You have not submitted any reports');
    expect(render({ state: 'denied' })).toContain('not available for this session');
    expect(render({ state: 'loading' })).toContain(m.reporter_history_loading());
    expect(render({ state: 'unavailable' }, { cursor: 'same-frontier' })).toContain('next page could not be loaded');
    expect(
      render({ state: 'loaded', nativeSourceFingerprint: 'source', page: page([], undefined) }, { reportId }),
    ).toContain(m.reporter_history_selected_unavailable());
    expect(render({ state: 'expired' }, { cursor: 'expired-frontier', reportId })).toContain('Start over');

    const cursor = 'opaque/+%2F cursor';
    const back = reporterHistoryReturnHref({ historyCursor: cursor, historyReportId: reportId }, reportId)!;
    const status = renderToStaticMarkup(
      createElement(ReporterStatusPage, { state: 'closed', returnHref: localizeHref(back) }),
    );
    expect(status).toContain(m.reporter_history_return());

    for (const locale of locales) {
      setLocale(locale, { reload: false });
      const sparse = render({
        state: 'loaded',
        nativeSourceFingerprint: 'source',
        page: page([], undefined, null, 'next'),
      });
      expect(sparse).toContain(m.reporter_history_sparse());
      expect(sparse).not.toContain(m.reporter_history_empty());
      expect(render({ state: 'denied' })).toContain(m.reporter_history_denied());
      const withheldTarget = '55555555-5555-8555-8555-456755555555';
      const withheldReport = entry('66666666-6666-8666-8666-567866666666', 'Never disclose this label');
      const reportedRules = entry('77777777-7777-8777-8777-678977777777', 'Reported rules');
      const withheld: ReporterHistoryEntry = {
        ...withheldReport,
        target: { kind: 'realm', id: withheldTarget },
        reason: 'native_reason_retained',
        targetSummary: { state: 'unavailable' },
        actions: { ...withheldReport.actions, target: null },
      };
      const markup = render(
        {
          state: 'loaded',
          nativeSourceFingerprint: 'source',
          page: page(
            [
              entry(reportId, 'A recognizable public title'),
              {
                ...entry(secondReportId, 'Another public title'),
                outcome: 'actioned',
                resolvedAt: '2026-10-28T08:00:00.000Z',
              },
              withheld,
              {
                ...reportedRules,
                target: { kind: 'post', id: ruleRef.postId },
                reason: 'realm_rule',
                ruleRef,
                targetSummary: { state: 'unavailable' },
                actions: { ...reportedRules.actions, target: null },
              },
            ],
            'same/frontier',
            secondReportId,
          ),
        },
        { cursor: 'same/frontier', reportId: secondReportId },
      );
      expect(markup.match(/data-reporter-status/g)).toHaveLength(4);
      expect(markup.match(/<time /g)).toHaveLength(5);
      expect(markup.split(m.moderation_actioned())).toHaveLength(2);
      expect(markup).toContain('A recognizable public title');
      expect(markup).toContain('native_reason_retained');
      expect(markup).not.toContain('Private submission evidence');
      expect(markup).toContain('UTC');
      expect(markup).toContain(m.reporter_history_item_unavailable());
      expect(markup).not.toContain(withheldTarget);
      expect(markup).toContain(m.report_realm_rule());
      expect(markup).toContain(ruleRef.blockId);
      expect(markup).not.toContain(ruleRef.postId);
      expect(markup).not.toContain('Never disclose this label');
      expect(markup.split(`data-report-id="${secondReportId}"`)).toHaveLength(2);
    }
  } finally {
    setLocale(currentLocale, { reload: false });
  }
});
