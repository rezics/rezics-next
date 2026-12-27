import { closeResourceDetails } from './support/resource-details';
import { afterAll, expect, mock, test } from 'bun:test';
import { act } from 'react';
import { createKernelClient } from '@rezics/client';
import * as start from '../.storybook/react-start';
import { PlatformClosedError, withPlatformClosedRecognition } from '../src/kernel/platform-closed';
import { parseSearch, stringifySearch } from '../src/router-search';
import { diaryRouteSearch, diarySearch, diaryReturnContext, historyReturn } from '../src/library/activity/private-diary/address';
import { recordedDayLabel } from '../src/library/activity/private-diary/timeline';
import {
  readDiaryPage,
  readReportedYearSummary,
  type ConsumptionSummary,
  type DiaryOccurrence as KernelDiaryOccurrence,
  type DiaryPage,
  type ReportedYearSummary,
} from '../src/library/activity/private-diary/native';
import type { PrivateDiaryLoad } from '../src/library/activity/private-diary/server';

let sessionRead = true;
mock.module('../src/library/application', () => ({
  useOperation: (operation: string) =>
    operation === 'progress_session.list' || (operation === 'progress_session.read' && sessionRead),
}));
let nativeClient: ReturnType<typeof createKernelClient>;
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => ({
  getRequest: () => new Request('https://site.test/library/history'),
  setResponseHeader: () => {},
}));
mock.module('cloudflare:workers', () => ({ env: {} }));
mock.module('../src/kernel/client', () => ({ kernelClient: () => nativeClient }));
mock.module('../src/library/subject-slot', () => ({
  readSubjectSlotSession: async () => ({
    state: 'signed-in',
    subject: 'owner',
    csrfToken: 'csrf',
    authorization: 'Bearer current',
  }),
}));
const { readPrivateDiary } = await import('../src/library/activity/private-diary/server');
const { Window } = await import('happy-dom');
const window = new Window({ url: 'https://site.test/library/history?year=2020', width: 390 });
const names = [
  'window',
  'document',
  'navigator',
  'HTMLElement',
  'Element',
  'Node',
  'Document',
  'Event',
  'MouseEvent',
  'FormData',
  'MutationObserver',
  'IS_REACT_ACT_ENVIRONMENT',
];
const previous = names.map((key) => Object.getOwnPropertyDescriptor(globalThis, key));
for (const key of names)
  Object.defineProperty(globalThis, key, {
    configurable: true,
    writable: true,
    value: key === 'window' ? window : key === 'IS_REACT_ACT_ENVIRONMENT' ? true : Reflect.get(window, key),
  });
afterAll(async () => {
  mock.restore();
  names.forEach((key, i) =>
    previous[i] ? Object.defineProperty(globalThis, key, previous[i]!) : Reflect.deleteProperty(globalThis, key),
  );
  await window.happyDOM.close();
});
const { createRoot } = await import('react-dom/client');
const { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterContextProvider } =
  await import('@tanstack/react-router');
const { PrivateDiaryPage } = await import('../src/library/activity/private-diary/page');
type PrivateDiaryReadingLoadResult = import('../src/library/activity/private-diary/page').PrivateDiaryReadingLoadResult;
const { m } = await import('../src/paraglide/messages.js');

async function openRecording(root: HTMLElement) {
  const { within } = await import('@testing-library/dom');
  const name = m.library_diary_review_details();
  const button = within(root).getAllByRole('button', { name })[0]!;
  await act(async () => button.click());
  return within(document.body).findByRole('dialog', { name });
}

const { setLocale } = await import('../src/paraglide/runtime.js');
const counts = (n = '0') => ({
  completedOccurrences: n,
  distinctCompletedSubjects: n,
  repeatOccurrences: '0',
  completedOccurrencesWithUnknownProfile: '0',
  finishPrecision: { year: n, month: '0', day: '0' },
});
const summary: ReportedYearSummary = {
  ...counts('9007199254740993'),
  scope: 'retained_native_sessions',
  year: 2020,
  calendar: 'gregorian',
  dateSource: 'explicitly_reported_journal_finish',
  months: Array.from({ length: 12 }, (_, i) => ({ ...counts(), month: i + 1 })),
  monthUnallocated: counts('9007199254740993'),
  coverage: {
    nativeSessions: 'complete',
    initializedSessions: '9007199254740993',
    retainedSessions: '9007199254740993',
    completedOccurrencesWithMissingFinish: '2',
    completedOccurrencesWithUnsupportedFinish: '0',
    otherHistory: 'unavailable',
    unitMeaning: 'not_evaluated',
  },
  currentness: { state: 'snapshot', revision: 'opaque' },
};
const bucket = (
  completedOccurrences: string,
  distinctCompletedSubjects: string,
  repeatOccurrences: string,
  finishPrecision: { year: string; month: string; day: string },
) => ({
  completedOccurrences,
  distinctCompletedSubjects,
  repeatOccurrences,
  completedOccurrencesWithUnknownProfile: '0',
  finishPrecision,
});
const periodSummary: ReportedYearSummary = {
  ...summary,
  ...bucket('7', '2', '5', { year: '2', month: '3', day: '2' }),
  months: Array.from({ length: 12 }, (_, i) => ({
    ...bucket('0', '0', '0', { year: '0', month: '0', day: '0' }),
    month: i + 1,
  })).map((value) =>
    value.month === 2 ? { ...bucket('5', '2', '3', { year: '0', month: '3', day: '2' }), month: 2 } : value,
  ),
  monthUnallocated: bucket('2', '1', '1', { year: '2', month: '0', day: '0' }),
  currentness: { state: 'snapshot', revision: 'period-revision' },
};
const allTimeSummary: ConsumptionSummary = {
  scope: 'retained_native_sessions',
  completedOccurrences: '9007199254740993',
  distinctCompletedSubjects: '2',
  repeatOccurrences: '9007199254740991',
  completedOccurrencesWithUnknownProfile: '1',
  coverage: { nativeSessions: 'complete', otherHistory: 'unavailable', unitMeaning: 'not_evaluated' },
  currentness: { state: 'snapshot', revision: 'all-time-revision' },
};
const loaded: PrivateDiaryLoad = {
  kind: 'ready',
  address: { year: 2020 },
  viewer: 'owner',
  csrfToken: 'csrf',
  reportedYear: { kind: 'ready', value: summary },
  summary: { kind: 'not-selected' },
  diary: {
    kind: 'ready',
    page: {
      occurrences: [],
      order: 'recorded_started_desc_id_desc',
      currentness: summary.currentness,
      next: null,
      continuation: 'retain-on-empty',
      expiresAt: null,
    },
  },
};
async function mount(initialAddress = { year: 2020 } as ReturnType<typeof diarySearch>) {
  setLocale('en', { reload: false });
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const base = createRootRoute();
  const route = createRoute({ getParentRoute: () => base, path: '/library/history', validateSearch: diaryRouteSearch });
  const router = createRouter({
    routeTree: base.addChildren([route]),
    parseSearch,
    stringifySearch,
    history: createMemoryHistory({ initialEntries: [diaryReturnContext(initialAddress)] }),
  });
  await router.load();
  const show = (value: PrivateDiaryReadingLoadResult = loaded, owner = 'owner') =>
    act(async () =>
      root.render(
        <RouterContextProvider router={router}>
          <PrivateDiaryPage
            loaded={value}
            address={diarySearch(router.state.location.search)}
            session={{ state: 'signed-in', subject: owner, csrfToken: 'csrf' }}
          />
        </RouterContextProvider>,
      ),
    );
  return {
    host,
    root,
    navigate: (address: ReturnType<typeof diarySearch>) =>
      act(async () => {
        await router.navigate({ to: '/library/history', search: diaryRouteSearch(address) });
      }),
    currentAddress: () => diarySearch(router.state.location.search),
    back: () =>
      act(async () => {
        router.history.back();
        await router.load();
        await new Promise((resolve) => setTimeout(resolve, 0));
      }),
    forward: () =>
      act(async () => {
        router.history.forward();
        await router.load();
        await new Promise((resolve) => setTimeout(resolve, 0));
      }),
    show,
    close: async () => {
      await act(async () => root.unmount());
      host.remove();
    },
  };
}

function diaryLoad(
  address: ReturnType<typeof diarySearch>,
  next: string | null,
  continuation: string | null,
  revision = address.snapshot ??
    (address.year === undefined ? allTimeSummary.currentness.revision : summary.currentness.revision),
): PrivateDiaryLoad {
  const currentness = { state: 'snapshot' as const, revision };
  return {
    ...loaded,
    address,
    reportedYear:
      address.year === undefined ? null : { kind: 'ready', value: { ...summary, year: address.year, currentness } },
    summary:
      address.year === undefined
        ? { kind: 'ready', value: { ...allTimeSummary, currentness } }
        : { kind: 'not-selected' },
    diary: {
      kind: 'ready',
      page: {
        occurrences: [],
        next,
        continuation,
        expiresAt: null,
        order: 'recorded_started_desc_id_desc',
        currentness,
      },
    },
  };
}

function pageButton(host: HTMLElement, label: string) {
  const found = [...host.querySelectorAll<HTMLButtonElement>('button')].find((item) => item.textContent === label);
  expect(found).toBeDefined();
  return found!;
}

async function clickPageButton(host: HTMLElement, label: string) {
  await act(async () => {
    pageButton(host, label).click();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((yes) => {
    resolve = yes;
  });
  return { promise, resolve };
}

test('native year read uses one addressed summary, retains exact strings and rejects a mismatched year', async () => {
  const requests: Request[] = [];
  let body = summary;
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      requests.push(new Request(input, init));
      return Response.json(body);
    },
  });
  expect(await readReportedYearSummary(client, 'Bearer current', 2020)).toEqual({ kind: 'ready', value: summary });
  expect(requests).toHaveLength(1);
  expect(requests[0]!.url).toBe('https://kernel.test/v1/libraryReportedYearSummary?year=2020');
  expect(requests[0]!.headers.get('authorization')).toBe('Bearer current');
  body = { ...summary, year: 2021 };
  expect(await readReportedYearSummary(client, 'Bearer current', 2020)).toEqual({ kind: 'unavailable' });
});

test('prepared Diary composition preserves native refusals, retirement, stale pages and producer failures', async () => {
  const cases = [
    [403, { code: 'forbidden' }, 'denied'],
    [403, { code: 'platform_closed' }, 'closed'],
    [401, { code: 'platform_closed' }, 'retired'],
    [503, { code: 'platform_closed' }, 'unavailable'],
    [409, { code: 'stale' }, 'unavailable'],
  ] as const;
  for (const wrapped of [false, true])
    for (const [status, body, kind] of cases) {
      const requests: Request[] = [];
      const client = createKernelClient('https://kernel.test', {
        fetch: async (input, init) => {
          requests.push(new Request(input, init));
          return Response.json(body, { status });
        },
      });
      nativeClient = wrapped ? withPlatformClosedRecognition(client) : client;
      for (const address of [{}, { year: 2020 }]) {
        const result = await readPrivateDiary({ data: address });
        expect(result).toMatchObject({
          kind: 'ready',
          viewer: 'owner',
          csrfToken: 'csrf',
          address,
          diary: { kind: status === 409 ? 'stale' : kind },
          summary: { kind: 'year' in address ? 'not-selected' : kind },
          reportedYear: 'year' in address ? { kind } : null,
        });
      }
      expect(requests).toHaveLength(4);
      expect(requests.every((request) => request.headers.get('authorization') === 'Bearer current')).toBe(true);
    }
  for (const [error, kind] of [
    [new PlatformClosedError(403, {}), 'closed'],
    [{ name: 'PlatformClosedError' }, 'closed'],
    [{ message: 'rezics-platform-closed' }, 'closed'],
    [new Error('forbidden'), 'unavailable'],
    [{ code: 'platform_closed' }, 'unavailable'],
  ] as const) {
    // Throw at the installed-client boundary; its fetch layer normalizes transport exceptions.
    nativeClient = new Proxy(nativeClient, {
      get: () => ({
        get: async () => {
          throw error;
        },
      }),
    });
    expect(await readPrivateDiary({ data: {} })).toMatchObject({ diary: { kind }, summary: { kind } });
    expect(await readPrivateDiary({ data: { year: 2020 } })).toMatchObject({ diary: { kind }, reportedYear: { kind } });
  }
});

test('mounted year counts keep year-only separate, open exact buckets and remove stale owner/year values', async () => {
  const h = await mount();
  try {
    await h.show();
    expect(h.host.textContent).toContain('9,007,199,254,740,993');
    const comparison = h.host.querySelector('[data-reported-months]')!.closest('details')!;
    const toggle = comparison.querySelector('summary')!;
    expect(toggle.textContent).toBe(m.rw_progress_compare_months());
    expect(comparison.open).toBe(false);
    toggle.focus();
    toggle.click();
    expect(document.activeElement).toBe(toggle);
    expect(comparison.open).toBe(true);
    const buckets = h.host.querySelectorAll<HTMLAnchorElement>('[data-reported-months] a');
    expect(buckets).toHaveLength(13);
    expect(new URL(buckets[1]!.href).searchParams.get('month')).toBe('2');
    expect(new URL(buckets[12]!.href).searchParams.get('month')).toBe('unallocated');
    expect(buckets[12]!.textContent).toBe(m.library_diary_year_unallocated());
    await h.show({ ...loaded, reportedYear: { kind: 'unavailable' } });
    expect(h.host.textContent).not.toContain('9,007,199,254,740,993');
    expect(h.host.textContent).toContain(m.library_diary_year_unavailable());
    expect(h.host.querySelector('[data-reported-months]')).toBeNull();
    const retries = [...h.host.querySelectorAll('button')].filter(
      (button) => button.textContent === m.library_progress_retry(),
    );
    expect(retries).toHaveLength(1);
    await h.show({ ...loaded, address: { year: 2021 } });
    expect(h.host.querySelector('dl')).toBeNull();
    await h.show(loaded, 'replacement');
    expect(h.host.querySelector('dl')).toBeNull();
    await h.navigate({ year: 2021 });
    await h.show({ ...loaded, address: { year: 2021 } });
    expect(h.host.querySelector('dl')).toBeNull();
    expect(h.host.textContent).toContain(m.library_diary_year_unavailable());
  } finally {
    await h.close();
  }
});

test('active period reads native all-time, year, month and unallocated counts without deriving page totals', async () => {
  const emptyPage = (revision: string) => ({
    kind: 'ready' as const,
    page: {
      occurrences: [],
      order: 'recorded_started_desc_id_desc' as const,
      currentness: { state: 'snapshot' as const, revision },
      next: null,
      continuation: 'same-slot',
      expiresAt: null,
    },
  });
  const h = await mount({});
  try {
    const allTimeLoad: PrivateDiaryLoad = {
      ...loaded,
      address: {},
      reportedYear: null,
      summary: { kind: 'ready', value: allTimeSummary },
      diary: emptyPage(allTimeSummary.currentness.revision),
    };
    await h.show(allTimeLoad);
    expect(h.host.querySelector('#library-diary-active-period')?.textContent).toBe(m.library_diary_period_all_time());
    expect(h.host.textContent).toContain('9,007,199,254,740,993');
    expect(h.host.textContent).toContain(m.library_diary_period_precision_unavailable());
    expect(h.host.textContent).toContain(m.library_diary_page_empty());

    for (const kind of ['denied', 'closed'] as const) {
      const feedback = kind === 'closed' ? m.platform_closed_message() : m.ctxw_denied();
      await h.show({ ...allTimeLoad, summary: { kind } });
      expect(h.host.textContent).toContain(feedback);
      expect(h.host.querySelector('dl')).toBeNull();
      expect(h.host.textContent).toContain(m.library_diary_page_empty());
      expect(h.host.textContent).not.toContain(m.library_progress_retry());
      await h.show({ ...allTimeLoad, diary: { kind } });
      expect(h.host.textContent).toContain(feedback);
      expect(h.host.textContent).toContain('9,007,199,254,740,993');
      expect(h.host.textContent).not.toContain(m.library_diary_page_empty());
      expect(h.host.textContent).not.toContain(m.library_window_retry());
    }

    await h.navigate({ year: 2020 });
    const yearLoad: PrivateDiaryLoad = {
      ...loaded,
      address: { year: 2020 },
      reportedYear: { kind: 'ready', value: periodSummary },
      summary: { kind: 'not-selected' },
      diary: emptyPage(periodSummary.currentness.revision),
    };
    await h.show(yearLoad);
    expect(h.host.querySelector('#library-diary-active-period')?.textContent).toBe(
      m.library_diary_period_year({ year: 2020 }),
    );
    expect(h.host.textContent).toContain(m.library_diary_year_precision_counts({ year: '2', month: '3', day: '2' }));
    expect(h.host.textContent).toContain(m.library_diary_period_owner_scope());
    expect(h.host.textContent).toContain(m.library_diary_period_coverage_scope());
    expect(h.host.textContent).toContain(
      m.library_diary_year_coverage({
        initialized: '9,007,199,254,740,993',
        retained: '9,007,199,254,740,993',
        missing: '2',
        unsupported: '0',
      }),
    );

    await h.navigate({ year: 2020, month: 1 });
    await h.show({ ...yearLoad, address: { year: 2020, month: 1 } });
    expect(h.host.querySelector<HTMLInputElement>('form[method="get"] input[name="year"]')?.value).toBe('2020');
    const januaryPeriod = h.host.querySelector('#library-diary-active-period')?.closest('section')!;
    expect([...januaryPeriod.querySelectorAll('dd')].slice(0, 3).map((value) => value.textContent)).toEqual([
      '0',
      '0',
      '0',
    ]);
    expect(h.host.textContent).toContain(m.library_diary_page_empty());

    await h.navigate({ year: 2020, month: 2 });
    await h.show({ ...yearLoad, address: { year: 2020, month: 2 } });
    expect(h.host.querySelector('[data-reported-months] a[aria-current="page"]')?.getAttribute('href')).toContain(
      'month=2',
    );
    expect(h.host.querySelector('#library-diary-active-period')?.textContent).toBe(
      m.library_diary_period_month({ month: 'February', year: 2020 }),
    );
    const activePeriod = h.host.querySelector('#library-diary-active-period')!.closest('section')!;
    expect(activePeriod.textContent).toContain(
      m.library_diary_year_precision_counts({ year: '0', month: '3', day: '2' }),
    );

    await h.navigate({ year: 2020, month: 'unallocated' });
    await h.show({ ...yearLoad, address: { year: 2020, month: 'unallocated' } });
    expect(h.host.querySelector('[data-reported-months] a[aria-current="page"]')?.getAttribute('href')).toContain(
      'month=unallocated',
    );
    expect(h.host.querySelector('#library-diary-active-period')?.textContent).toBe(
      m.library_diary_period_unallocated({ year: 2020 }),
    );
    const unallocated = h.host.querySelector('#library-diary-active-period')!.closest('section')!;
    expect(unallocated.textContent).toContain(
      m.library_diary_year_precision_counts({ year: '2', month: '0', day: '0' }),
    );

    await h.navigate({});
    await h.show({ ...allTimeLoad, summary: { kind: 'unavailable' } });
    expect(h.host.textContent).toContain(m.library_diary_statistics_unavailable());
    expect(h.host.textContent).toContain(m.library_diary_page_empty());
    expect(h.host.textContent).not.toContain('9,007,199,254,740,993');
  } finally {
    await h.close();
  }
});

test('Selecting a reported year keeps the caller and drops the previous month, frontier and focus', async () => {
  const returnTo = '/en/library/insights?year=2020';
  const address = { year: 2020, month: 2, cursor: 'old-window', snapshot: 'opaque', focus: 'old-entry', returnTo };
  const h = await mount(address);
  try {
    await h.show(diaryLoad(address, null, null));
    const form = h.host.querySelector<HTMLFormElement>('form[method="get"]')!;
    const input = form.querySelector<HTMLInputElement>('input[name="year"]')!;
    expect(form.getAttribute('action')).toBe('/en/library/history');
    expect(input.closest('label')?.textContent).toContain(m.library_diary_year_select());
    expect(input.getAttribute('inputmode')).toBe('numeric');
    expect(input.value).toBe('2020');
    const compare = h.host.querySelector('[data-reported-months]')!.closest('details')!;
    compare.querySelector('summary')!.click();
    expect(compare.open).toBe(true);
    input.value = '2021';
    expect(new FormData(form).get('returnTo')).toBe(returnTo);
    await clickPageButton(h.host, m.library_diary_year_show());
    expect(h.currentAddress()).toEqual({ year: 2021, returnTo });
    await h.show(diaryLoad(h.currentAddress(), null, null, 'new-year'));
    expect(h.host.querySelector('[data-reported-months]')!.closest('details')!.open).toBe(false);
    expect(h.host.querySelector('#library-diary-active-period')?.textContent).toBe(
      m.library_diary_period_year({ year: 2021 }),
    );
  } finally {
    await h.close();
  }
});

test('received occurrences keep repeated identity, supplied labels, date precision and optional assessment meaning', async () => {
  const firstId = '00000000-0000-4000-8000-000000000011';
  const secondId = '00000000-0000-4000-8000-000000000012';
  const thirdId = '00000000-0000-4000-8000-000000000013';
  const common = {
    subjectId: 'same-subject',
    subject: { id: 'same-subject', label: 'Repeated title', language: 'en' },
    recordedStartedAt: '2025-03-04T05:06:07.123456Z',
    recordedCompletedAt: '2025-03-05T06:07:08.654321Z',
    reportedDates: {
      availability: 'available' as const,
      revision: 4,
      startDate: { year: 1 },
      finishDate: { year: 2020, month: 2 },
    },
  };
  const rows: KernelDiaryOccurrence[] = [
    {
      ...common,
      id: firstId,
      versionSubjectId: 'version-one',
      versionSubject: { id: 'version-one', label: 'Supplied version', language: 'ja' },
      state: 'completed',
      revision: 7,
      assessment: { meaningRevision: 1, units: 0 },
    },
    {
      ...common,
      id: secondId,
      versionSubjectId: null,
      versionSubject: null,
      state: 'active',
      revision: 8,
      reportedDates: { availability: 'available', revision: 5, startDate: null, finishDate: null },
      recordedCompletedAt: null,
      assessment: { meaningRevision: 1, units: null },
    },
    {
      ...common,
      id: thirdId,
      versionSubjectId: 'version-three',
      versionSubject: null,
      subject: null,
      state: 'abandoned',
      revision: 9,
      reportedDates: { availability: 'unavailable' },
    },
  ];
  const address = { cursor: 'native-cursor/+?=exact' };
  const value: PrivateDiaryReadingLoadResult = {
    ...loaded,
    address,
    reportedYear: null,
    summary: { kind: 'ready', value: allTimeSummary },
    diary: {
      kind: 'ready',
      page: {
        occurrences: rows,
        order: 'recorded_started_desc_id_desc',
        currentness: { state: 'snapshot', revision: 'received-page-revision' },
        next: null,
        continuation: 'same-slot',
        expiresAt: null,
      },
    },
  };
  const previousFetch = globalThis.fetch;
  let requestCount = 0;
  globalThis.fetch = ((...args: Parameters<typeof fetch>) => {
    requestCount += 1;
    return previousFetch(...args);
  }) as typeof fetch;
  const h = await mount(address);
  try {
    await h.show(value);
    const items = [...h.host.querySelectorAll('ol > li')].filter((item) =>
      item.querySelector('button[aria-haspopup="dialog"]'),
    );
    let facts = '';
    expect(items).toHaveLength(3);
    expect(h.host.textContent).toContain('Repeated title');
    expect(h.host.textContent).toContain('Supplied version');
    expect(h.host.textContent).toContain('0001');
    expect(h.host.textContent).toContain('2020-02');
    expect(h.host.textContent).toContain(m.library_diary_reported_not_reported());
    expect(h.host.textContent).toContain(m.library_diary_reported_unavailable());

    for (const [index, id] of [firstId, secondId, thirdId].entries()) {
      const item = items[index]!;
      const details = await openRecording(item as unknown as HTMLElement);
      facts += details.textContent;
      await closeResourceDetails(details);
      const editor = item.querySelector<HTMLAnchorElement>('[id="diary-occurrence-' + id + '"]')!;
      expect(new URL(editor.href).pathname).toBe('/library/progress/' + id);
      expect(historyReturn(new URL(editor.href).searchParams.get('history'))).toMatchObject({ cursor: address.cursor });
    }
    expect(facts).toContain(m.library_diary_assessment_value({ value: '0' }));
    expect(facts).toContain(m.library_diary_assessment_cleared());
    expect(facts).toContain(m.library_occurrence_assessment_unavailable());
    expect(facts).toContain(m.library_diary_version_not_attached());
    expect(h.host.textContent + facts).toContain(m.library_diary_version_unavailable());
    expect(facts).toContain('received-page-revision');
    expect(facts).toContain(m.library_diary_occurrence_revision());
    expect(facts).toContain('2025-03-04T05:06:07.123456Z');
    expect(window.location.pathname).toBe('/library/history');
    expect(requestCount).toBe(0);
  } finally {
    globalThis.fetch = previousFetch;
    await h.close();
  }
});

test('return context preserves exact opaque page/year/caller and refuses external destinations', () => {
  const address = {
    year: 1,
    month: 'unallocated' as const,
    focus: 'exact-session',
    cursor: 'original/+?q=原文#一% &==',
    snapshot: 'native/+?revision=原文#一% &==',
    returnTo: '/library?context=exact#item',
  };
  expect(historyReturn(diaryReturnContext(address))).toEqual(address);
  const anchored = { ...address, cursor: undefined, startAt: '0192f3a0-6c1e-7b2a-9d4e-000000002001' };
  const adjacent = historyReturn(diaryReturnContext(anchored));
  expect(adjacent?.startAt).toBe(anchored.startAt);
  expect(adjacent?.focus).toBe(address.focus);
  expect(adjacent?.cursor).toBeUndefined();
  expect(historyReturn('//outside.test/library/history')).toBeUndefined();
  expect(historyReturn('/library/history-extra?year=2020')).toBeUndefined();
  expect(diarySearch({ year: '0001' }).year).toBe(1);
  expect(diarySearch({ year: '0' }).year).toBeUndefined();
  expect(diarySearch({ year: 10000 }).year).toBeUndefined();
  expect(diarySearch({ snapshot: 'native' }).snapshot).toBeUndefined();
});

test('native filtered first/middle/final/sparse pages repeat exact filters and stay bounded', async () => {
  const requests: URL[] = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      const url = new URL(new Request(input, init).url);
      requests.push(url);
      const cursor = url.searchParams.get('cursor');
      return Response.json({
        ...(loaded.diary.kind === 'ready' ? loaded.diary.page : {}),
        occurrences: [],
        next: cursor === 'middle' ? 'final' : cursor === 'final' ? null : 'middle',
      });
    },
  });
  for (const month of [2, 'unallocated'] as const) {
    for (const cursor of [undefined, 'middle', 'final']) {
      expect((await readDiaryPage(client, 'Bearer current', cursor, { year: 2020, month })).kind).toBe('ready');
      expect(requests.at(-1)!.searchParams.get('month')).toBe(String(month));
      expect(requests.at(-1)!.searchParams.get('year')).toBe('2020');
      expect(requests.at(-1)!.searchParams.get('limit')).toBe('25');
      expect(requests.at(-1)!.searchParams.get('cursor')).toBe(cursor ?? null);
    }
  }
  expect(requests).toHaveLength(6);
  expect(diarySearch({ month: 2 }).month).toBeUndefined();
  expect(diarySearch({ year: 2020, month: 13 }).month).toBeUndefined();
  expect(diarySearch({ year: 2020, month: true }).month).toBeUndefined();
});

test('bucket return restores exact frontier/focus and rejects old bucket or changed native summary', async () => {
  const id = '00000000-0000-4000-8000-000000000002';
  const row: DiaryPage['occurrences'][number] = {
    id,
    subjectId: 'same-subject',
    versionSubjectId: null,
    state: 'completed',
    revision: 7,
    recordedStartedAt: '2021-01-01T00:00:00Z',
    recordedCompletedAt: '2021-01-02T00:00:00Z',
    reportedDates: { availability: 'available', revision: 3, startDate: null, finishDate: { year: 2020, month: 2 } },
    assessment: { meaningRevision: 1, units: 0 },
    subject: null,
    versionSubject: null,
  };
  for (const cursor of [undefined, 'middle/+==']) {
    const address = { year: 2020, month: 2, ...(cursor ? { cursor, focus: id } : { startAt: id }) };
    const value: PrivateDiaryLoad = {
      ...loaded,
      address,
      diary: {
        kind: 'ready',
        page: {
          occurrences: [row],
          next: 'final',
          continuation: 'same-slot',
          expiresAt: null,
          order: 'recorded_started_desc_id_desc',
          currentness: summary.currentness,
        },
      },
    };
    const h = await mount(address);
    try {
      await h.show(value);
      const open = h.host.querySelector<HTMLAnchorElement>('[id="diary-occurrence-' + id + '"]')!;
      expect(document.activeElement).toBe(open);
      const timeline = open.closest('[aria-labelledby="library-diary-occurrences"]')!;
      expect(timeline.textContent).toContain(m.library_diary_period_order());
      expect(timeline.textContent?.includes(m.library_diary_anchored())).toBe(!cursor);
      const day = timeline.querySelector('time[datetime="2021-01-01"]')!;
      expect(day.textContent).toContain(m.library_diary_recorded_start());
      expect(day.textContent).toContain('UTC');
      const finish = open.closest('li')!.querySelector('dl')!;
      expect(finish.textContent).toContain(m.library_diary_reported_finish_month());
      expect(finish.textContent).toContain('2020-02');
      expect(new URL(open.href).pathname).toBe('/library/progress/' + id);
      const returned = historyReturn(new URL(open.href).searchParams.get('history'))!;
      expect(returned).toMatchObject({ ...address, focus: id, snapshot: summary.currentness.revision });
      await h.navigate(returned);
      await h.show({ ...value, address: returned });
      expect(h.host.querySelector('ol')).not.toBeNull();

      for (const kind of ['denied', 'closed'] as const) {
        const refused = { ...value, address: returned, reportedYear: { kind } };
        await h.show(refused);
        expect(h.host.textContent).toContain(kind === 'closed' ? m.platform_closed_message() : m.ctxw_denied());
        expect(h.host.querySelector('ol, dl, details')).toBeNull();
        expect(h.host.textContent).not.toContain(m.library_progress_retry());
        expect(h.host.textContent).not.toContain(m.library_diary_page_empty());
        expect(h.host.querySelector('li a')).toBeNull();
        await h.show(refused, 'replacement');
        expect(h.host.textContent).not.toContain(m.ctxw_denied());
        expect(h.host.textContent).not.toContain(m.platform_closed_message());
        await h.show({ ...value, address: returned });
        expect(document.querySelector('[role="dialog"]')).toBeNull();
      }
      await openRecording(h.host as unknown as HTMLElement);
      const receivedPage = value.diary.kind === 'ready' ? value.diary.page : undefined;
      await h.navigate({ year: 2020, month: 'unallocated' });
      await h.show({
        ...value,
        address: { year: 2020, month: 'unallocated' },
        diary: receivedPage ? { kind: 'ready', page: { ...receivedPage, occurrences: [] } } : value.diary,
      });
      expect(h.host.querySelector<HTMLDetailsElement>('li details')).toBeNull();
      await h.navigate(returned);
      await h.show({ ...value, address: returned });
      expect(document.querySelector('[role="dialog"]')).toBeNull();

      await openRecording(h.host as unknown as HTMLElement);
      await h.show({
        ...value,
        address: returned,
        diary: receivedPage ? { kind: 'ready', page: { ...receivedPage } } : value.diary,
      });
      expect(document.querySelector('[role="dialog"]')).toBeNull();
      await openRecording(h.host as unknown as HTMLElement);
      await h.show({
        ...value,
        address: returned,
        reportedYear: {
          kind: 'ready',
          value: { ...summary, currentness: { state: 'snapshot', revision: 'corrected' } },
        },
      });
      expect(h.host.textContent).toContain(m.library_diary_stale());
      expect(h.host.querySelector('ol')).toBeNull();
      const originalAssign = window.location.assign;
      window.location.assign = (() => {}) as typeof window.location.assign;
      try {
        await h.show({ ...value, address: returned, diary: { kind: 'retired' } });
        expect(h.host.querySelector('details')).toBeNull();
      } finally {
        window.location.assign = originalAssign;
      }
      await h.show({
        ...value,
        address: returned,
        diary:
          value.diary.kind === 'ready'
            ? {
                kind: 'ready',
                page: { ...value.diary.page, currentness: { state: 'snapshot', revision: 'corrected' } },
              }
            : value.diary,
        reportedYear: {
          kind: 'ready',
          value: { ...summary, currentness: { state: 'snapshot', revision: 'corrected' } },
        },
      });
      expect(h.host.textContent).toContain(m.library_diary_stale());
      expect(h.host.querySelector('[id="diary-occurrence-' + id + '"]')).toBeNull();
      const restart = [...h.host.querySelectorAll('a')].find((a) => a.textContent === m.library_diary_restart())!;
      expect(new URL(restart.href).searchParams.get('month')).toBe('2');
      expect(new URL(restart.href).searchParams.has('cursor')).toBe(false);
      expect(new URL(restart.href).searchParams.has('snapshot')).toBe(false);
      await h.navigate({ year: 2020, month: 'unallocated' });
      await h.show(value);
      expect(h.host.querySelector('ol')).toBeNull();
    } finally {
      await h.close();
    }
  }
});

test('a moved entry can reopen by ID across all time or restart its original month', async () => {
  const address = { year: 2020, month: 2, startAt: '0192f3a0-6c1e-7b2a-9d4e-000000002001', returnTo: '/library' };
  const h = await mount(address);
  try {
    await h.show(diaryLoad(address, null, null));
    expect(h.host.textContent).toContain(m.library_diary_anchor_missing());
    expect(h.host.textContent).not.toContain(m.library_history_first_use());
    const find = new URL(h.host.querySelector<HTMLAnchorElement>('a[href*="startAt="]')!.href);
    expect(historyReturn(find.pathname + find.search)).toEqual({
      startAt: address.startAt,
      returnTo: address.returnTo,
    });
    await clickPageButton(h.host, m.library_continue_first_window());
    expect(h.currentAddress()).toEqual({ year: 2020, month: 2, returnTo: address.returnTo });
  } finally {
    await h.close();
  }
});

test('three admitted windows retain exact predecessors through a failed terminal read and replace only at the first window', async () => {
  const cancelled: string[] = [];
  nativeClient = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      const request = new Request(input, init);
      if (request.method === 'POST') {
        const body = (await request.json()) as { continuation: string };
        cancelled.push(body.continuation);
        return Response.json({ cancelled: true });
      }
      return Response.json({});
    },
  });
  const firstAddress = {
    year: 2020,
    month: 2,
    snapshot: 'opaque',
    returnTo: '/library?from=diary',
  };
  const secondCursor = 'cursor/+?q=原文#% &==';
  const thirdCursor = 'next/+?q=別頁#% &==';
  const h = await mount(firstAddress);
  try {
    await h.show(diaryLoad(firstAddress, secondCursor, 'native-slot'));
    await clickPageButton(h.host, m.library_diary_next());
    const secondAddress = h.currentAddress();
    expect(secondAddress).toMatchObject({ ...firstAddress, cursor: secondCursor });
    await h.show(diaryLoad(secondAddress, thirdCursor, 'native-slot'));
    await clickPageButton(h.host, m.library_diary_next());
    const thirdAddress = h.currentAddress();
    expect(thirdAddress).toMatchObject({ ...firstAddress, cursor: thirdCursor });

    await h.show({ ...diaryLoad(thirdAddress, null, 'native-slot'), diary: { kind: 'unavailable' } });
    expect(h.host.textContent).toContain(m.library_diary_read_unavailable());
    await clickPageButton(h.host, m.library_window_retry());
    expect(h.currentAddress()).toMatchObject(thirdAddress);
    await h.show(diaryLoad(thirdAddress, null, 'native-slot'));
    expect(h.host.textContent).toContain(m.library_diary_page_empty());
    expect(document.activeElement).toBe(h.host.querySelector('#library-diary-occurrences'));
    expect(pageButton(h.host, m.library_continue_previous_window())).toBeDefined();
    expect(pageButton(h.host, m.library_continue_first_window())).toBeDefined();

    await clickPageButton(h.host, m.library_continue_previous_window());
    expect(h.currentAddress()).toMatchObject({ ...firstAddress, cursor: secondCursor });
    await h.show(diaryLoad(secondAddress, thirdCursor, 'native-slot'));
    expect(cancelled).toEqual([]);

    await clickPageButton(h.host, m.library_continue_previous_window());
    const returnedFirst = h.currentAddress();
    expect(returnedFirst).toMatchObject(firstAddress);
    expect(returnedFirst.cursor).toBeUndefined();
    await h.show(diaryLoad(returnedFirst, secondCursor, 'fresh-slot'));
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(cancelled).toEqual(['native-slot']);
    expect(
      [...h.host.querySelectorAll('button')].some((item) => item.textContent === m.library_continue_previous_window()),
    ).toBe(false);
  } finally {
    await h.close();
  }
});

test('direct later entry has no invented predecessor; First and period Back/Forward use fresh admitted bases', async () => {
  const cancelled: string[] = [];
  nativeClient = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      const request = new Request(input, init);
      if (request.method === 'POST') {
        const body = (await request.json()) as { continuation: string };
        cancelled.push(body.continuation);
        return Response.json({ cancelled: true });
      }
      return Response.json({});
    },
  });
  const direct = { year: 2020, month: 2, cursor: 'direct-later', snapshot: 'opaque', returnTo: '/library' };
  const h = await mount(direct);
  try {
    await h.show(diaryLoad(direct, null, 'direct-slot'));
    expect(h.host.querySelectorAll('button').length).toBeGreaterThan(0);
    expect(
      [...h.host.querySelectorAll('button')].some((item) => item.textContent === m.library_continue_previous_window()),
    ).toBe(false);
    await clickPageButton(h.host, m.library_continue_first_window());
    const first = h.currentAddress();
    expect(first).toMatchObject({ year: 2020, month: 2, snapshot: 'opaque', returnTo: '/library' });
    expect(first.cursor).toBeUndefined();
    await h.show(diaryLoad(first, null, 'first-slot'));
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(cancelled).toEqual(['direct-slot']);
    expect(
      [...h.host.querySelectorAll('button')].some((item) => item.textContent === m.library_continue_first_window()),
    ).toBe(false);

    const nextPeriod = { year: 2021, month: 3, returnTo: '/library' };
    await h.navigate(nextPeriod);
    expect(h.host.querySelector('ol')).toBeNull();
    await h.show(diaryLoad(nextPeriod, null, 'period-slot', 'period-2021'));
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(h.host.querySelector('#library-diary-active-period')?.textContent).toBe(
      m.library_diary_period_month({ month: 'March', year: 2021 }),
    );
    expect(
      [...h.host.querySelectorAll('button')].some((item) => item.textContent === m.library_continue_previous_window()),
    ).toBe(false);

    await h.back();
    expect(h.currentAddress()).toMatchObject(first);
    await h.show(diaryLoad(first, null, 'back-slot'));
    expect(
      [...h.host.querySelectorAll('button')].some((item) => item.textContent === m.library_continue_previous_window()),
    ).toBe(false);
    await h.forward();
    expect(h.currentAddress()).toMatchObject(nextPeriod);
    await h.show(diaryLoad(nextPeriod, null, 'forward-slot', 'period-2021'));
    expect(h.host.querySelector('#library-diary-active-period')?.textContent).toBe(
      m.library_diary_period_month({ month: 'March', year: 2021 }),
    );
  } finally {
    await h.close();
  }
});

test('Close retries the exact failed continuation before returning', async () => {
  const cancelled: string[] = [];
  let attempt = 0;
  nativeClient = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      const request = new Request(input, init);
      if (request.method === 'POST') {
        const body = (await request.json()) as { continuation: string };
        cancelled.push(body.continuation);
        attempt += 1;
        if (attempt === 1) return Response.json({ code: 'dependency_unavailable' }, { status: 503 });
        return Response.json({ cancelled: true });
      }
      return Response.json({});
    },
  });
  const returnTo = '/library?selected=origin';
  const address = { year: 2020, returnTo };
  const h = await mount(address);
  const assigned: string[] = [];
  const originalAssign = window.location.assign;
  window.location.assign = ((value: string | URL) => assigned.push(String(value))) as typeof window.location.assign;
  try {
    await h.show(diaryLoad(address, null, 'close-exact'));
    await clickPageButton(h.host, m.library_diary_return());
    expect(h.host.textContent).toContain(m.library_diary_cancel_unavailable());
    await clickPageButton(h.host, m.library_bulk_recovery_cancel_retry());
    expect(cancelled).toEqual(['close-exact', 'close-exact']);
    expect(assigned).toEqual([returnTo]);
  } finally {
    window.location.assign = originalAssign;
    await h.close();
  }
});

test('late replacement cancellation cannot show stale retry state after the period changes', async () => {
  const oldCancellation = deferred<Response>();
  const cancelled: string[] = [];
  nativeClient = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      const request = new Request(input, init);
      if (request.method === 'POST') {
        const body = (await request.json()) as { continuation: string };
        cancelled.push(body.continuation);
        if (cancelled.length === 1) return oldCancellation.promise;
        return Response.json({ cancelled: true });
      }
      return Response.json({});
    },
  });
  const later = { year: 2020, month: 2, cursor: 'later', snapshot: 'opaque', returnTo: '/library' };
  const h = await mount(later);
  try {
    await h.show(diaryLoad(later, null, 'old-slot'));
    await clickPageButton(h.host, m.library_continue_first_window());
    const first = h.currentAddress();
    await h.show(diaryLoad(first, null, 'new-slot'));
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(cancelled).toEqual(['old-slot']);

    const nextPeriod = { year: 2021, month: 3, returnTo: '/library' };
    await h.navigate(nextPeriod);
    await h.show(diaryLoad(nextPeriod, null, 'period-slot', 'period-2021'));
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
    oldCancellation.resolve(Response.json({ code: 'dependency_unavailable' }, { status: 503 }));
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(cancelled).toEqual(['old-slot', 'new-slot']);
    expect(h.host.textContent).not.toContain(m.library_diary_cancel_unavailable());
    expect(
      [...h.host.querySelectorAll('button')].some((item) => item.textContent === m.library_bulk_recovery_cancel_retry()),
    ).toBe(false);
  } finally {
    await h.close();
  }
});

test('history groups supplied occurrences by recorded day and distinguishes sparse continuation from first use', async () => {
  const h = await mount({});
  const row: DiaryPage['occurrences'][number] = {
    id: '00000000-0000-4000-8000-000000000011',
    subjectId: 'retained-subject',
    versionSubjectId: null,
    state: 'completed',
    revision: 4,
    recordedStartedAt: '2026-11-13T23:00:00Z',
    recordedCompletedAt: '2026-11-14T01:00:00Z',
    reportedDates: { availability: 'available', revision: 2, startDate: { year: 2026 }, finishDate: null },
    subject: { id: 'retained-subject', label: '夜の記録', language: 'ja' },
    versionSubject: null,
  };
  const value: PrivateDiaryLoad = {
    ...loaded,
    address: {},
    reportedYear: null,
    summary: { kind: 'ready', value: allTimeSummary },
    diary: {
      kind: 'ready',
      page: {
        order: 'recorded_started_desc_id_desc',
        next: 'opaque-sparse-frontier',
        continuation: 'retained-slot',
        expiresAt: null,
        occurrences: [
          row,
          {
            ...row,
            id: '00000000-0000-4000-8000-000000000012',
            state: 'active',
            recordedStartedAt: '2026-11-13T08:00:00Z',
            recordedCompletedAt: null,
          },
          {
            ...row,
            id: '00000000-0000-4000-8000-000000000013',
            state: 'abandoned',
            recordedStartedAt: '2026-11-02T08:00:00Z',
            recordedCompletedAt: null,
            subject: null,
          },
        ],
      },
    },
  };
  try {
    await h.show(value);
    expect([...h.host.querySelectorAll('ol > li h3')].map((heading) => heading.textContent)).toEqual([
      '夜の記録',
      '夜の記録',
      m.library_diary_subject_unavailable(),
    ]);
    expect(h.host.querySelectorAll('time[datetime="2026-11-13"]')).toHaveLength(1);
    expect(h.host.querySelectorAll('time[datetime="2026-11-02"]')).toHaveLength(1);
    expect(h.host.querySelector<HTMLHeadingElement>('ol > li h3')?.lang).toBe('ja');
    expect([...h.host.querySelectorAll('details')].every((detail) => !detail.open)).toBe(true);
    expect(h.host.querySelector('textarea')).toBeNull();
    const chooser = h.host.querySelector('time[datetime="2026-11-13"]')!.closest('details')!;
    chooser.querySelector('summary')!.click();
    const choices = [...chooser.querySelectorAll('button')];
    expect(choices.map((choice) => choice.querySelector('time')?.getAttribute('datetime'))).toEqual([
      row.recordedStartedAt,
      '2026-11-13T08:00:00Z',
    ]);
    expect(choices.map((choice) => choice.querySelector('bdi')?.textContent)).toEqual(['夜の記録', '夜の記録']);
    const { within } = await import('@testing-library/dom');
    const body = within(document.body);
    await act(async () => choices[1]!.click());
    const review = await body.findByRole('dialog', { name: m.library_diary_review_details() });
    expect(chooser.open).toBe(false);
    expect(review.textContent).toContain('00000000-0000-4000-8000-000000000012');
    const back = within(review).getByRole('button', {
      name: m.rwdiaryspot_back({ date: recordedDayLabel('2026-11-13', 'en') }),
    });
    await act(async () => back.click());
    expect(chooser.open).toBe(true);
    expect(document.activeElement).toBe(choices[1]!);

    sessionRead = false;
    await h.show(value);
    expect(h.host.querySelector('ol a')).toBeNull();
    await act(async () => choices[0]!.click());
    const earlier = await body.findByRole('dialog', { name: m.library_diary_review_details() });
    expect(earlier.textContent).toContain(row.recordedStartedAt);
    expect(h.host.querySelector('ol > li dl')?.textContent).toContain(
      m.library_diary_reported_not_reported(),
    );
    const page = value.diary.kind === 'ready' ? value.diary.page : null;
    await h.show({ ...value, diary: { kind: 'ready', page: { ...page!, occurrences: [] } } });
    expect(h.host.textContent).not.toContain(m.rwdiaryspot_choose());
    expect(h.host.textContent).not.toContain('夜の記録');
    expect(h.host.textContent).not.toContain(m.library_history_first_use());
    expect([...h.host.querySelectorAll('button')].some((button) => button.textContent === m.library_diary_next())).toBe(
      true,
    );
    await h.show({ ...value, diary: { kind: 'ready', page: { ...page!, occurrences: [], next: null } } });
    expect(h.host.textContent).toContain(m.library_history_first_use());
    expect(
      [...h.host.querySelectorAll('a')].some((link) => link.textContent === m.library_history_open_library()),
    ).toBe(true);
  } finally {
    sessionRead = true;
    await h.close();
  }
});
