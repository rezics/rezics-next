import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { pageButton } from './support/visited-page';
import { expect, mock, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import type {
  CatalogueReport,
  CatalogueReportKind,
  CatalogueReportsReader,
} from '../src/moderation/catalogue-reports-read';

mock.module('cloudflare:workers', () => ({ env: {} }));

const { Window } = await import('happy-dom');
const window = new Window({ url: 'https://site.test/en/moderation/catalogue' });
for (const [key, value] of Object.entries({
  window,
  document: window.document,
  navigator: window.navigator,
  HTMLElement: window.HTMLElement,
  Element: window.Element,
  Node: window.Node,
  MutationObserver: window.MutationObserver,
  getComputedStyle: window.getComputedStyle.bind(window),
  IS_REACT_ACT_ENVIRONMENT: true,
}))
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });

const React = await import('react');
const { act } = React;
const { createRoot } = await import('react-dom/client');
const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
const { m } = await import('../src/paraglide/messages.js');
const { localizeHref } = await import('../src/paraglide/runtime.js');
const { privateReaderFingerprint } = await import('../src/moderation/private-reader-origin');
const { catalogueReportsReadKey, prepareCatalogueReportsRead, readCatalogueReports, readCatalogueSubject } =
  await import('../src/moderation/catalogue-reports-read');
const { sendCatalogueReportAction } = await import('../src/moderation/catalogue-reports-actions');
const { catalogueReportsSearch } = await import('../src/moderation/catalogue-reports-address');
const { CatalogueReportsCurrent, CatalogueReportsView, catalogueQueueReturn } =
  await import('../src/moderation/catalogue-reports-page');
const { createCatalogueReportsJourney } = await import('../src/moderation/catalogue-reports-journey');
const { submitReport, validateReport } = await import('../src/report/submit.server');

const id = (number: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(number).padStart(12, '0')}`;
const reportId = id(401);
const subjectId = id(301);
const reporterId = id(777);
const moderatorId = id(701);
const token = 'catalogue-moderator-session';
const authorization = 'Bearer current-global-moderator';
const idempotencyKey = '0192f3a0-6c1e-4b2a-9d4e-000000000801';
const report = {
  id: reportId,
  partition: 1,
  target: { kind: 'subject' as const, id: subjectId },
  revisionId: null,
  reason: 'other',
  evidence: 'Private evidence for the report.',
  createdAt: '2026-10-28T10:00:00.000Z',
  outcome: null,
  resolvedAt: null,
  transactionId: 'native-transaction-reference',
  reporterId,
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((yes) => (resolve = yes));
  return { promise, resolve };
}

function nativeClient(handler: (request: Request) => Response | Promise<Response>) {
  const requests: Array<{ method: string; url: URL; headers: Headers; body: string }> = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      const record = {
        method: request.method,
        url: new URL(request.url),
        headers: new Headers(request.headers),
        body: await request.clone().text(),
      };
      requests.push(record);
      return handler(request);
    }) as typeof fetch,
  });
  return { client, requests };
}

async function privateCache(subject = moderatorId, csrfToken = token) {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  cache.setQueryData(['session'], { state: 'signed-in', subject, csrfToken });
  return {
    cache,
    origin: { subject, csrfFingerprint: await privateReaderFingerprint(csrfToken) },
  };
}

async function preparedPage(
  cache: InstanceType<typeof QueryClient>,
  origin: { subject: string; csrfFingerprint: string },
  reports: CatalogueReport[] = [report],
  next: string | null = null,
) {
  return prepareCatalogueReportsRead(cache, undefined, async () => ({
    cursor: null,
    readerOrigin: origin,
    result: { state: 'loaded' as const, reports, next },
  }));
}

async function mountCurrent(
  cache: InstanceType<typeof QueryClient>,
  initial: Awaited<ReturnType<typeof preparedPage>>,
  options: {
    readPage?: CatalogueReportsReader;
    readSubject: (id: string) => Promise<Awaited<ReturnType<typeof readCatalogueSubject>>>;
    action: (
      input: Parameters<typeof sendCatalogueReportAction>[1],
    ) => Promise<Awaited<ReturnType<typeof sendCatalogueReportAction>>>;
    next?: (cursor: string) => void;
    selectKind?: (kind: CatalogueReportKind) => void;
  },
) {
  const host = document.createElement('main');
  document.body.append(host);
  const root = createRoot(host);
  const pageReader = async (input: { cursor?: string }) =>
    prepareCatalogueReportsRead(cache, input.cursor, async () => ({
      cursor: input.cursor ?? null,
      readerOrigin: initial.readerOrigin,
      result: {
        state: 'loaded' as const,
        reports: initial.result.state === 'loaded' ? initial.result.reports : [],
        next: null,
      },
    }));
  const readSubject = options.readSubject;
  const action = options.action;
  await act(async () =>
    root.render(
      React.createElement(
        QueryClientProvider,
        { client: cache },
        React.createElement(CatalogueReportsCurrent, {
          initial,
          readPage: options.readPage ?? pageReader,
          readSubject,
          action,
          onNext: options.next ?? (() => {}),
          ...(options.selectKind ? { onSelectKind: options.selectKind } : {}),
          onRestart: () => {},
        }),
      ),
    ),
  );
  await act(async () => Promise.resolve());
  return {
    host,
    root,
    cleanup: async () => {
      await act(async () => root.unmount());
      host.remove();
    },
  };
}

function button(host: HTMLElement, label: string) {
  return [...host.querySelectorAll('button')].find(
    (item) => item.getAttribute('aria-label') === label || item.textContent?.includes(label),
  );
}

test('Catalogue loading, refusal and loaded views reuse the AppShell main landmark', async () => {
  const host = document.createElement('main');
  host.id = 'main-content';
  document.body.append(host);
  const root = createRoot(host);
  const noop = () => {};
  const pages: Parameters<typeof CatalogueReportsView>[0]['page'][] = [
    { state: 'loading', reports: [], next: null },
    { state: 'denied', reports: [], next: null },
    {
      state: 'loaded',
      reports: [],
      next: null,
      selectedId: null,
      subject: { state: 'idle' },
      reason: '',
      action: { state: 'idle' },
    },
  ];
  try {
    for (const page of pages) {
      await act(async () =>
        root.render(
          React.createElement(CatalogueReportsView, {
            page,
            onSelect: noop,
            onReason: noop,
            onAct: noop,
            onRetryAction: noop,
            onRetryPage: noop,
            onRetrySubject: noop,
            onRefresh: noop,
            onNext: noop,
            onRestart: noop,
          }),
        ),
      );
      expect(host.querySelector('main')).toBeNull();
      const section = host.querySelector('section[aria-labelledby="catalogue-reports-heading"]');
      expect(section?.querySelector('h1#catalogue-reports-heading')?.textContent).toBe(m.moderation_reports_heading());
    }
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});

test('Subject report submission uses the delivered native target and returns the real reporter receipt id', async () => {
  const { client, requests } = nativeClient(async (request) =>
    request.method === 'POST' && new URL(request.url).pathname === '/v1/reports'
      ? Response.json({ reportId }, { status: 201 })
      : Response.json({}, { status: 404 }),
  );
  const draft = validateReport({
    target: { kind: 'subject', id: subjectId },
    reason: 'other',
    evidence: 'A reader supplied this evidence.',
    botToken: 'turnstile-token',
    idempotencyKey,
  });
  const receipt = await submitReport(new Request('https://site.test/en/subjects/example'), {}, draft, client);
  expect(receipt).toEqual({ ok: true, reportId });
  expect(JSON.parse(requests[0]!.body)).toMatchObject({
    target: { kind: 'subject', id: subjectId },
    evidence: draft.evidence,
  });
  expect(requests[0]!.headers.get('idempotency-key')).toBe(JSON.stringify(idempotencyKey));
});

test('catalogue and current Subject reads use native response shapes, exact continuation and no reporter identity', async () => {
  const cursor = 'sealed cursor/+ with exact bytes';
  const { client, requests } = nativeClient(async (request) => {
    const url = new URL(request.url);
    if (url.pathname === '/v1/catalogue/reports')
      return Response.json(
        url.searchParams.get('cursor') === cursor
          ? { reports: [], next: 'sparse/+ page' }
          : { reports: [report], next: 'next-native-cursor' },
      );
    if (url.pathname === `/v1/subjects/${subjectId}/reports`) return Response.json({ reports: [report], next: null });
    if (url.pathname === `/v1/subjects/${subjectId}`)
      return Response.json({
        subject: {
          id: subjectId,
          type: 'schema:Thing',
          labels: { en: 'Current entry' },
          descriptions: { en: 'Current Subject description.' },
          aliases: {},
          statements: {},
          sourceRecords: [],
          revision: 1,
          release: 'released',
          context: 'global',
          resolution: {},
          relationCounts: {},
        },
        account: null,
        summary: {},
        related: {},
      });
    return Response.json({}, { status: 404 });
  });
  const origin = { subject: moderatorId, csrfFingerprint: 'current-reader-fingerprint' };
  const page = await readCatalogueReports(client, { cursor }, authorization, origin);
  const current = await readCatalogueSubject(client, subjectId, reportId, authorization, origin);
  expect(page.result).toMatchObject({
    state: 'loaded',
    reports: [{ id: reportId, evidence: report.evidence }],
    next: 'next-native-cursor',
  });
  expect(JSON.stringify(page)).not.toContain(reporterId);
  expect(requests[0]!.url.searchParams.get('limit')).toBe('50');
  expect(
    requests.slice(0, 2).map(({ url }) => [url.searchParams.get('targetKind'), url.searchParams.get('cursor')]),
  ).toEqual([
    ['subject', cursor],
    ['subject', 'sparse/+ page'],
  ]);
  expect(page.cursor).toBe(cursor);
  expect(current.result).toMatchObject({
    state: 'loaded',
    subject: {
      id: subjectId,
      label: 'Current entry',
      description: 'Current Subject description.',
      type: 'schema:Thing',
    },
    report: { id: reportId, outcome: null },
  });
  expect(requests.find((request) => request.url.pathname === `/v1/subjects/${subjectId}`)?.url.pathname).toBe(
    `/v1/subjects/${subjectId}`,
  );
  const subjectReports = requests.find((request) => request.url.pathname === `/v1/subjects/${subjectId}/reports`)!;
  expect(subjectReports.url.searchParams.get('limit')).toBe('50');
  expect(subjectReports.url.searchParams.get('order')).toBe('newest');
  expect(requests.every((request) => request.headers.get('authorization') === authorization)).toBe(true);
  expect(catalogueReportsReadKey(cursor)).not.toBe(catalogueReportsReadKey('next-native-cursor'));
});

test('a Workbench report selection opens only its exact private moderator receipt', async () => {
  const origin = { subject: moderatorId, csrfFingerprint: 'current-reader-fingerprint' };
  const inspection = {
    currentTarget: { state: 'unavailable', value: null, destination: null },
    reportedRevision: { state: 'unavailable', value: null, destination: null },
    viewer: { canDismiss: true, canTakeDown: false },
  };
  const { client, requests } = nativeClient(() => Response.json({ report, inspection }));
  const exact = await readCatalogueReports(
    client,
    { reportId, cursor: 'unrelated-list-cursor' },
    authorization,
    origin,
  );
  expect(exact).toMatchObject({
    reportId,
    cursor: null,
    result: { state: 'loaded', reports: [{ id: reportId, evidence: report.evidence }], next: null },
  });
  expect(exact.result.reports).toHaveLength(1);
  expect(JSON.stringify(exact)).not.toContain(reporterId);
  expect(requests.map(({ method, url }) => [method, url.pathname, url.search])).toEqual([
    ['GET', `/v1/reports/${reportId}`, ''],
  ]);
  expect(requests[0]?.headers.get('authorization')).toBe(authorization);
  expect(catalogueReportsReadKey(undefined, reportId)).not.toBe(catalogueReportsReadKey());
  expect(catalogueReportsReadKey(undefined, reportId)).not.toBe(catalogueReportsReadKey(undefined, id(402)));

  for (const response of [
    { report },
    { report: { ...report, id: id(402) }, inspection },
    { report: { ...report, reason: 'realm_rule' }, inspection },
    { report: { ...report, target: { kind: 'post', id: subjectId } }, inspection },
  ]) {
    const refused = nativeClient(() => Response.json(response));
    const result = await readCatalogueReports(refused.client, { reportId }, authorization, origin);
    expect(result.result).toMatchObject({ reports: [], next: null });
    expect(refused.requests.map(({ url }) => url.pathname)).toEqual([`/v1/reports/${reportId}`]);
  }
  const malformed = nativeClient(() => Response.json({ report, inspection }));
  expect(
    (await readCatalogueReports(malformed.client, { reportId: 'invalid' }, authorization, origin)).result,
  ).toMatchObject({ reports: [], next: null });
  expect(malformed.requests).toHaveLength(0);
});

test('refresh keeps a workbench selection bound to the same exact case instead of the catalogue list', async () => {
  const { cache, origin } = await privateCache();
  const reads: (string | undefined)[] = [];
  const readPage = ({ cursor, reportId: selected }: { cursor?: string; reportId?: string }) =>
    prepareCatalogueReportsRead(
      cache,
      cursor,
      async (input) => {
        reads.push(input.reportId);
        return {
          cursor: null,
          reportId: input.reportId ?? null,
          readerOrigin: origin,
          result: { state: 'loaded', reports: [report], next: null },
        };
      },
      undefined,
      selected,
    );
  const initial = await readPage(catalogueReportsSearch({ reportId, cursor: 'unrelated-list-cursor' }));
  const journey = createCatalogueReportsJourney({
    cache,
    initial,
    readPage,
    readSubject: async (id) => ({ subjectId: id, readerOrigin: origin, result: { state: 'unavailable' } }),
    action: async () => ({ ok: false, state: 'forbidden' }),
  });
  try {
    await journey.refresh();
    expect(reads).toEqual([reportId, reportId]);
    expect(journey.snapshot()).toMatchObject({ state: 'loaded', selectedId: reportId, next: null });
    expect(catalogueReportsSearch({ reportId: ['invalid'], cursor: 'unrelated-list-cursor' })).toEqual({
      reportId: '',
    });
  } finally {
    journey.retire();
  }
});

test('dismissal and Subject visibility adapters expose only native confirmed receipts and keep lost writes uncertain', async () => {
  const { client, requests } = nativeClient(async (request) => {
    const url = new URL(request.url);
    if (url.pathname.includes(reportId)) return Response.json({ reportId, outcome: 'dismissed' });
    if (url.pathname.includes(subjectId))
      return Response.json({ subject: subjectId, visibility: 'hidden', security_revision: 2 });
    return Response.json({}, { status: 404 });
  });
  const dismissed = await sendCatalogueReportAction(
    client,
    { action: 'dismiss', reportId, subjectId, idempotencyKey },
    authorization,
  );
  const hidden = await sendCatalogueReportAction(
    client,
    { action: 'hide', reportId, subjectId, reason: 'The public entry exposes personal data.', idempotencyKey },
    authorization,
  );
  const lost = createKernelClient('https://kernel.test', {
    fetch: (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch,
  });
  const uncertain = await sendCatalogueReportAction(
    lost,
    { action: 'restore', reportId, subjectId, reason: 'The subject is safe to show again.', idempotencyKey },
    authorization,
  );
  expect(dismissed).toEqual({ ok: true, result: { kind: 'dismissed', reportId, outcome: 'dismissed' } });
  expect(hidden).toEqual({ ok: true, result: { kind: 'visibility', subjectId, visibility: 'hidden' } });
  expect(uncertain).toEqual({ ok: false, state: 'uncertain' });
  expect(requests[0]!.headers.get('idempotency-key')).toBe(JSON.stringify(idempotencyKey));
  expect(JSON.parse(requests[1]!.body)).toEqual({ reason: 'The public entry exposes personal data.' });
});

test('mounted queue can dismiss a pending report with an unavailable Subject and retry the exact command', async () => {
  const { cache, origin } = await privateCache();
  const initial = await preparedPage(cache, origin, [report], 'native-cursor / exact');
  const calls: Array<Parameters<typeof sendCatalogueReportAction>[1]> = [];
  const action = async (input: Parameters<typeof sendCatalogueReportAction>[1]) => {
    calls.push(input);
    return calls.length === 1
      ? ({ ok: false, state: 'uncertain' } as const)
      : ({ ok: true, result: { kind: 'dismissed', reportId, outcome: 'dismissed' } } as const);
  };
  let continued = '';
  const mounted = await mountCurrent(cache, initial, {
    readSubject: async (id) => ({
      subjectId: id,
      readerOrigin: origin,
      result: { state: 'unavailable' },
    }),
    action,
    next: (cursor) => (continued = cursor),
  });
  try {
    expect(mounted.host.textContent).toContain(m.moderation_target_unavailable());
    expect(button(mounted.host, m.catalogue_reports_hide_subject())).toBeUndefined();
    await act(async () => pageButton(mounted.host, 2)!.click());
    expect(continued).toBe('native-cursor / exact');
    await act(async () => button(mounted.host, m.moderation_dismiss())?.click());
    expect(mounted.host.textContent).toContain(m.moderation_queue_uncertain());
    expect(button(mounted.host, m.moderation_queue_refresh())).toBeUndefined();
    await act(async () => button(mounted.host, m.moderation_queue_retry_action())?.click());
    expect(calls).toHaveLength(2);
    expect(calls[1]).toEqual(calls[0]);
    expect(calls[0]).toMatchObject({ action: 'dismiss', reportId, subjectId });
    expect(calls[0]!.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/iu);
    expect(mounted.host.textContent).toContain(m.moderation_dismissed());
    const refresh = [...mounted.host.querySelectorAll('button')].filter(
      (item) => item.textContent === m.moderation_queue_refresh(),
    );
    expect(refresh).toHaveLength(1);
    await act(async () => refresh[0]!.click());
    expect(mounted.host.textContent).not.toContain(m.moderation_dismissed());
    expect(calls).toHaveLength(2);
  } finally {
    await mounted.cleanup();
  }
});

test('Account queue keeps exact moderator advice and dismisses the report without a Subject action', async () => {
  const { cache, origin } = await privateCache();
  const accountId = id(302);
  const accountReport = { ...report, target: { kind: 'account', id: accountId } };
  let canDismiss = false;
  let currentProfile = false;
  const { client, requests } = nativeClient(async (request) => {
    const { pathname } = new URL(request.url);
    if (pathname === '/v1/catalogue/reports')
      return Response.json({ reports: [{ ...report, id: id(402) }, accountReport], next: null });
    if (pathname === `/v1/reports/${reportId}` && request.method === 'GET')
      return Response.json({
        report: accountReport,
        inspection: {
          currentTarget: currentProfile
            ? {
                state: 'available',
                value: { id: accountId, handle: 'current-account', displayName: 'Current profile' },
                destination: null,
              }
            : { state: 'unavailable', value: null, destination: null },
          reportedRevision: { state: 'unavailable', value: null, destination: null },
          viewer: { canDismiss, canTakeDown: false },
        },
      });
    if (request.method === 'POST' && pathname === `/v1/reports/${reportId}:dismiss`)
      return Response.json({ reportId, outcome: 'dismissed' });
    return Response.json({}, { status: 404 });
  });
  const readPage: CatalogueReportsReader = (input) =>
    prepareCatalogueReportsRead(
      cache,
      input.cursor,
      (request) => readCatalogueReports(client, request, authorization, origin),
      undefined,
      input.reportId,
      input.targetKind,
    );
  const cursor = 'Account queue cursor / exact';
  const initial = await readPage(catalogueReportsSearch({ targetKind: 'account', cursor }));
  const mounted = await mountCurrent(cache, initial, {
    readPage,
    readSubject: async () => {
      throw new Error('An Account report must not read a Subject');
    },
    action: (input) => sendCatalogueReportAction(client, input, authorization),
  });
  try {
    expect(requests[0]?.url.searchParams.get('targetKind')).toBe('account');
    expect(requests[0]?.url.searchParams.get('cursor')).toBe(cursor);
    expect(mounted.host.textContent).toContain(accountId);
    expect(mounted.host.textContent).toContain(m.moderation_target_unavailable());
    expect(mounted.host.querySelector('a[href$="/@current-account"]')).toBeNull();
    expect(mounted.host.textContent).not.toContain(subjectId);
    expect(button(mounted.host, m.moderation_dismiss())).toBeUndefined();
    expect(button(mounted.host, m.catalogue_reports_hide_subject())).toBeUndefined();
    expect(button(mounted.host, m.catalogue_reports_restore_subject())).toBeUndefined();
    canDismiss = true;
    currentProfile = true;
    await act(async () => button(mounted.host, m.moderation_queue_refresh())!.click());
    expect(requests[2]?.url.searchParams.get('targetKind')).toBe('account');
    expect(requests[2]?.url.searchParams.get('cursor')).toBe(cursor);
    expect(button(mounted.host, m.moderation_dismiss())).toBeDefined();
    canDismiss = false;
    currentProfile = false;
    await act(async () => button(mounted.host, m.moderation_queue_refresh())!.click());
    expect(button(mounted.host, m.moderation_dismiss())).toBeUndefined();
    expect(mounted.host.querySelector('a[href$="/@current-account"]')).toBeNull();
    canDismiss = true;
    currentProfile = true;
    await act(async () => button(mounted.host, shortenIdentifier(reportId))?.click());
    expect(mounted.host.querySelector('a[href$="/@current-account"]')?.textContent).toContain('@current-account');
    await act(async () => button(mounted.host, m.moderation_dismiss())?.click());
    expect(mounted.host.textContent).toContain(m.moderation_dismissed());
    expect(requests.map(({ method, url }) => [method, url.pathname])).toEqual([
      ['GET', '/v1/catalogue/reports'],
      ['GET', `/v1/reports/${reportId}`],
      ['GET', '/v1/catalogue/reports'],
      ['GET', `/v1/reports/${reportId}`],
      ['GET', '/v1/catalogue/reports'],
      ['GET', `/v1/reports/${reportId}`],
      ['GET', `/v1/reports/${reportId}`],
      ['POST', `/v1/reports/${reportId}:dismiss`],
    ]);
  } finally {
    await mounted.cleanup();
  }
});

test('viewer retirement clears mounted evidence and rejects a late target read or stale action', async () => {
  const { cache, origin } = await privateCache();
  const initial = await preparedPage(cache, origin);
  let actions = 0;
  const staleButtonAction = async () => {
    actions++;
    return { ok: true as const, result: { kind: 'dismissed' as const, reportId, outcome: 'dismissed' as const } };
  };
  const mounted = await mountCurrent(cache, initial, {
    readSubject: async (id) => ({
      subjectId: id,
      readerOrigin: origin,
      result: { state: 'loaded', subject: { id, label: 'Current Subject', description: null, type: 'schema:Thing' } },
    }),
    action: staleButtonAction,
  });
  const oldDismissButton = button(mounted.host, m.moderation_dismiss());
  try {
    expect(mounted.host.textContent).toContain(report.evidence);
    await act(async () => {
      cache.setQueryData(['session'], {
        state: 'signed-in',
        subject: id(702),
        csrfToken: 'replacement-credential',
      });
      oldDismissButton?.click();
    });
    expect(actions).toBe(0);
    expect(mounted.host.textContent).not.toContain(report.evidence);
    expect(mounted.host.textContent).toContain(m.moderation_queue_read_denied());
  } finally {
    await mounted.cleanup();
  }
});

test('a late current Subject response cannot restore evidence after viewer replacement', async () => {
  const { cache, origin } = await privateCache();
  const initial = await preparedPage(cache, origin);
  const held = deferred<Awaited<ReturnType<typeof readCatalogueSubject>>>();
  const mounted = await mountCurrent(cache, initial, {
    readSubject: () => held.promise,
    action: async () => ({ ok: false, state: 'unavailable' }),
  });
  try {
    expect(mounted.host.textContent).toContain(report.evidence);
    await act(async () => {
      cache.setQueryData(['session'], { state: 'signed-in', subject: id(702), csrfToken: 'replacement-credential' });
    });
    expect(mounted.host.textContent).not.toContain(report.evidence);
    await act(async () => {
      held.resolve({
        subjectId,
        readerOrigin: origin,
        result: {
          state: 'loaded',
          subject: { id: subjectId, label: 'Late private Subject', description: null, type: 'schema:Thing' },
        },
      });
      await Promise.resolve();
    });
    expect(mounted.host.textContent).not.toContain('Late private Subject');
    expect(mounted.host.textContent).not.toContain(report.evidence);
  } finally {
    await mounted.cleanup();
  }
});

test('restoring current Subject visibility leaves an actioned report actioned', async () => {
  const actioned = { ...report, outcome: 'actioned' as const, resolvedAt: '2026-10-28T11:00:00.000Z' };
  const { cache, origin } = await privateCache();
  const initial = await preparedPage(cache, origin, [actioned]);
  let command: Parameters<typeof sendCatalogueReportAction>[1] | undefined;
  const journey = createCatalogueReportsJourney({
    cache,
    initial,
    readPage: async () => initial,
    readSubject: async (id) => ({
      subjectId: id,
      readerOrigin: origin,
      result: { state: 'unavailable', canRequestRestore: true },
    }),
    action: async (input) => {
      command = input;
      return { ok: true, result: { kind: 'visibility', subjectId, visibility: 'visible' } };
    },
  });
  journey.changeReason('The current entry can be restored.');
  journey.act('restore', reportId);
  expect(command).toBeUndefined();
  await journey.select(reportId);
  journey.changeReason('The current entry can be restored.');
  journey.act('restore', id(402));
  expect(command).toBeUndefined();
  journey.act('restore', reportId);
  await act(async () => Promise.resolve());
  expect(command?.action).toBe('restore');
  expect(journey.snapshot()).toMatchObject({
    state: 'loaded',
    reports: [{ id: reportId, outcome: 'actioned' }],
    subject: { state: 'changed', visibility: 'visible' },
  });
  journey.retire();
});

test('only a previous local catalogue queue contributes return coordinates to an exact visit', () => {
  const path = localizeHref('/moderation/workbench');
  const address = `${path}?scope=catalogue&queue=resolved&cursor=case%2Fpage&order=oldest&directory=true&directoryCursor=list%2Bpage&place=unrelated&return_to=untrusted`;
  const origin = catalogueQueueReturn(address);
  expect(origin?.queue).toEqual({
    scope: 'catalogue',
    queue: 'resolved',
    status: 'resolved',
    targetKind: 'all',
    order: 'oldest',
    cursor: 'case/page',
    directory: true,
    directoryCursor: 'list+page',
  });
  expect(catalogueReportsSearch({ ...origin?.queue, reportId })).toEqual({ reportId });
  for (const unrelated of [
    undefined,
    `https://example.com${address}`,
    `${path}?place=board`,
    `${path}?scope=catalogue&queue=appeals`,
    '/moderation/catalogue',
  ]) {
    expect(catalogueQueueReturn(unrelated)).toBeUndefined();
  }
});

test('browsing another submission retains one uncertain command and keeps its retry on the original report', async () => {
  const { cache, origin } = await privateCache();
  const other = {
    ...report,
    id: id(402),
    target: { ...report.target, id: id(302) },
    reason: 'spam',
    evidence: 'Repeated links to an unrelated sale.',
  };
  const initial = await preparedPage(cache, origin, [report, other], 'next');
  const commands: Parameters<typeof sendCatalogueReportAction>[1][] = [];
  let subjectReads = 0;
  const mounted = await mountCurrent(cache, initial, {
    readSubject: async (subjectId) => {
      subjectReads++;
      return { subjectId, readerOrigin: origin, result: { state: 'unavailable' } };
    },
    action: async (input) => {
      commands.push(input);
      return { ok: false, state: 'uncertain' };
    },
  });
  try {
    const { host } = mounted;
    const initialReads = subjectReads;
    await act(async () => button(host, shortenIdentifier(report.id))!.click());
    expect(document.activeElement).toBe(host.querySelector('article h2'));
    expect(subjectReads).toBe(initialReads);
    await act(async () => button(host, m.moderation_dismiss())!.click());
    expect(pageButton(host, 2)?.getAttribute('aria-disabled')).toBe('true');
    await act(async () => button(host, shortenIdentifier(other.id))!.click());
    const detail = host.querySelector('article')!;
    expect(detail.textContent).toContain(other.evidence);
    expect(detail.textContent).not.toContain(report.evidence);
    expect(document.activeElement === detail.querySelector('h2')).toBe(true);
    expect(detail.querySelector('textarea')).toBeNull();
    const retry = button(host, m.moderation_queue_retry_action())!;
    expect(retry.closest('section')?.textContent).toContain(reportId);
    await act(async () => retry.click());
    expect(commands).toHaveLength(2);
    expect(commands[1]).toBe(commands[0]);
    expect(commands[1]?.reportId).toBe(reportId);
    await act(async () => button(host, m.rw_casework_back_to_list())!.click());
    expect(document.activeElement === button(host, shortenIdentifier(other.id))).toBe(true);
    await act(async () => cache.clear());
    expect(host.textContent).not.toContain(reportId);
    expect(host.textContent).not.toContain(other.evidence);
    expect(host.querySelector('a, textarea, button')).toBeNull();
  } finally {
    await mounted.cleanup();
  }
});

test('a queue refresh cannot consume an edited reason or a later command receipt', async () => {
  const { cache, origin } = await privateCache();
  const initial = await preparedPage(cache, origin);
  let reads = 0;
  const journey = createCatalogueReportsJourney({
    cache,
    initial,
    readPage: async () => {
      reads++;
      return initial;
    },
    readSubject: async (subjectId) => ({ subjectId, readerOrigin: origin, result: { state: 'unavailable' } }),
    action: async () => ({ ok: false, state: 'forbidden' }),
  });
  try {
    journey.changeReason('  ');
    await journey.refresh();
    expect(journey.snapshot()).toMatchObject({ state: 'loaded', reason: '  ' });
    journey.changeReason('');
    journey.act('dismiss', reportId);
    expect(journey.snapshot()).toMatchObject({ action: { state: 'sending' } });
    await journey.refresh();
    expect(journey.snapshot()).toMatchObject({ action: { state: 'failed' } });
    await journey.refresh();
    expect(journey.snapshot()).toMatchObject({ state: 'loaded', action: { state: 'failed' } });
    expect(reads).toBe(0);
  } finally {
    journey.retire();
  }
});

test('refresh drops private evidence and actions while waiting and hands a stale read to restart', async () => {
  const { cache, origin } = await privateCache();
  const initial = await preparedPage(cache, origin);
  const held = deferred<Awaited<ReturnType<CatalogueReportsReader>>>();
  const mounted = await mountCurrent(cache, initial, {
    readPage: () => held.promise,
    readSubject: async (subjectId) => ({ subjectId, readerOrigin: origin, result: { state: 'unavailable' } }),
    action: async () => ({ ok: false, state: 'uncertain' }),
  });
  const { host } = mounted;
  try {
    const refresh = button(host, m.moderation_queue_refresh())!;
    refresh.focus();
    await act(async () => refresh.click());
    expect(host.textContent).toContain(m.moderation_queue_loading());
    expect(host.textContent).not.toContain(report.evidence);
    expect(button(host, m.moderation_dismiss())).toBeUndefined();
    await act(async () => {
      held.resolve({ cursor: null, readerOrigin: origin, result: { state: 'stale', reports: [], next: null } });
    });
    expect(host.textContent).not.toContain(report.evidence);
    expect(button(host, m.moderation_queue_refresh())).toBeUndefined();
    expect(button(host, m.moderation_queue_restart())).toBeDefined();
    expect(document.activeElement).toBe(host.querySelector('h1'));
  } finally {
    await mounted.cleanup();
  }
});

test('refresh keeps the inspected Subject report when the new queue still admits it', async () => {
  const { cache, origin } = await privateCache();
  const other = { ...report, id: id(402), target: { ...report.target, id: id(302) } };
  const initial = await preparedPage(cache, origin, [report, other]);
  let admitted = [report, other];
  let unavailable = true;
  const journey = createCatalogueReportsJourney({
    cache,
    initial,
    readPage: async () => {
      if (unavailable) throw new Error('Queue unavailable');
      return preparedPage(cache, origin, admitted);
    },
    readSubject: async (subjectId) => ({ subjectId, readerOrigin: origin, result: { state: 'unavailable' } }),
    action: async () => ({ ok: false, state: 'uncertain' }),
  });
  try {
    await journey.select(other.id);
    await journey.refresh();
    expect(journey.snapshot()).toMatchObject({ state: 'error', reports: [] });
    unavailable = false;
    await journey.retryPage();
    expect(journey.snapshot()).toMatchObject({ state: 'loaded', selectedId: other.id });
    admitted = [report];
    await journey.refresh();
    expect(journey.snapshot()).toMatchObject({ state: 'loaded', selectedId: report.id, reports: [report] });
  } finally {
    journey.retire();
  }
});

test('an empty Subject queue can refresh in place and still offers an explicit manuscript selection', async () => {
  const { cache, origin } = await privateCache();
  const initial = await preparedPage(cache, origin, [], 'earlier-page');
  let selection: CatalogueReportKind | undefined;
  const mounted = await mountCurrent(cache, initial, {
    readSubject: async () => {
      throw new Error('Unexpected Subject read');
    },
    action: async () => {
      throw new Error('Unexpected command');
    },
    selectKind: (kind) => {
      selection = kind;
    },
  });
  try {
    const refresh = button(mounted.host, m.moderation_queue_refresh())!;
    refresh.focus();
    await act(async () => refresh.click());
    expect(document.activeElement).toBe(button(mounted.host, m.moderation_queue_refresh()));
    expect(mounted.host.textContent).toContain(m.moderation_reports_empty());
    expect(pageButton(mounted.host, 'next')).toBeUndefined();
    const control = button(mounted.host, m.catalogue_reports_manuscript_reports())!;
    expect(control.getAttribute('aria-pressed')).toBe('false');
    await act(async () => control.click());
    expect(selection).toBe('manuscript');
  } finally {
    await mounted.cleanup();
  }
});

const manuscriptReport = {
  ...report,
  target: { kind: 'manuscript' as const, id: id(303) },
  revisionId: id(304),
};

function manuscriptInspection(available: boolean, canDismiss: boolean, canTakeDown: boolean) {
  const source = { state: available ? 'available' : 'unavailable', value: null, destination: null };
  return { currentTarget: source, reportedRevision: source, viewer: { canDismiss, canTakeDown } };
}

test('the manuscript filter keeps its own continuation, exact inspection and dismissal with no content link', async () => {
  const { cache, origin } = await privateCache();
  const cursor = 'sealed / manuscript+page';
  const next = 'more / manuscript+page';
  const filter = { targetKind: 'manuscript' } as const;
  const search = catalogueReportsSearch({ ...filter, cursor });
  expect(search).toEqual({ ...filter, cursor });
  expect(catalogueReportsSearch({ ...search, reportId })).toEqual({ ...filter, reportId });
  expect(catalogueReportsReadKey(cursor, undefined, 'manuscript')).not.toBe(catalogueReportsReadKey(cursor));
  expect(catalogueReportsReadKey(undefined, reportId, 'manuscript')).not.toBe(
    catalogueReportsReadKey(undefined, reportId, 'account'),
  );
  let inspection = manuscriptInspection(true, false, false);
  const raw = { ...manuscriptReport, manuscript: { title: 'Private title' }, headRevisionId: id(888) };
  const { client, requests } = nativeClient((request) => {
    const path = new URL(request.url).pathname;
    if (path === '/v1/catalogue/reports')
      return Response.json({ reports: [report, { ...raw, revisionId: null }, raw], next });
    if (path === `/v1/reports/${reportId}`) return Response.json({ report: raw, inspection });
    if (path === `/v1/reports/${reportId}:dismiss`) return Response.json({ reportId, outcome: 'dismissed' });
    throw new Error('Unexpected read');
  });
  const readPage = (input: Parameters<CatalogueReportsReader>[0]) =>
    prepareCatalogueReportsRead(
      cache,
      input.cursor,
      (data) => readCatalogueReports(client, data, authorization, origin),
      undefined,
      input.reportId,
      input.targetKind,
    );
  const initial = await readPage(search);
  expect(initial.result.reports).toHaveLength(1);
  expect(JSON.stringify(initial)).not.toContain('Private title');
  expect(JSON.stringify(initial)).not.toContain(id(888));
  expect(JSON.stringify(initial)).not.toContain(reporterId);
  let continued: string | undefined;
  let filterSelection: CatalogueReportKind | undefined;
  const mounted = await mountCurrent(cache, initial, {
    readPage,
    readSubject: async () => {
      throw new Error('Unexpected Subject read');
    },
    action: (input) => sendCatalogueReportAction(client, input, authorization),
    next: (value) => {
      continued = value;
    },
    selectKind: (value) => {
      filterSelection = value;
    },
  });
  const { host } = mounted;
  try {
    expect(requests[0]?.url.searchParams.get('targetKind')).toBe('manuscript');
    expect(requests[0]?.url.searchParams.get('cursor')).toBe(cursor);
    expect(button(host, m.catalogue_reports_manuscript_reports())?.getAttribute('aria-pressed')).toBe('true');
    expect(host.textContent).toContain(m.catalogue_reports_manuscript_available());
    expect(host.textContent).toContain(manuscriptReport.revisionId);
    expect(button(host, m.moderation_appeals_tab())).toBeDefined();
    expect(host.textContent).not.toContain('Private title');
    expect(
      host.querySelector('article a[href*="/subjects/"], article a[href*="/@"], article a[href*="/studio"]'),
    ).toBeNull();
    expect(button(host, m.moderation_dismiss())).toBeUndefined();
    expect(button(host, m.catalogue_reports_take_down_manuscript())).toBeUndefined();
    expect(pageButton(host, 2)).toBeUndefined();
    expect(pageButton(host, 'first')).toBeDefined();
    await act(async () => pageButton(host, 'next')!.click());
    expect(continued).toBe(next);
    await act(async () => button(host, m.catalogue_reports_subject_reports())!.click());
    expect(filterSelection).toBe('subject');
    inspection = manuscriptInspection(false, true, true);
    await act(async () => button(host, shortenIdentifier(manuscriptReport.id))!.click());
    expect(host.textContent).toContain(m.moderation_target_unavailable());
    expect(button(host, m.catalogue_reports_take_down_manuscript())).toBeUndefined();
    expect(button(host, m.catalogue_reports_restore_subject())).toBeUndefined();
    expect(button(host, m.catalogue_reports_hide_subject())).toBeUndefined();
    await act(async () => button(host, m.moderation_dismiss())!.click());
    expect(host.textContent).toContain(m.moderation_dismissed());
    expect(requests.map(({ method, url }) => [method, url.pathname])).toEqual([
      ['GET', '/v1/catalogue/reports'],
      ['GET', `/v1/reports/${reportId}`],
      ['GET', `/v1/reports/${reportId}`],
      ['POST', `/v1/reports/${reportId}:dismiss`],
    ]);
  } finally {
    await mounted.cleanup();
  }
});

test('a manuscript point inspection rejects a different kind, missing revision, invalid advice or private payload', async () => {
  const { origin } = await privateCache();
  const inspection = manuscriptInspection(true, true, true);
  for (const response of [
    { report, inspection },
    { report: { ...manuscriptReport, revisionId: null }, inspection },
    { report: manuscriptReport, inspection: { ...inspection, viewer: {} } },
    {
      report: manuscriptReport,
      inspection: {
        ...inspection,
        currentTarget: { ...inspection.currentTarget, value: { title: 'Private working copy' } },
      },
    },
  ]) {
    const { client, requests } = nativeClient(() => Response.json(response));
    const point = await readCatalogueReports(client, { targetKind: 'manuscript', reportId }, authorization, origin);
    expect(point.result).toEqual({ state: 'denied', reports: [], next: null });
    expect(requests).toHaveLength(1);
  }
});

test('a manuscript takedown pins the reported revision, retries only that intent and never fabricates report resolution', async () => {
  const { cache, origin } = await privateCache();
  const { client, requests } = nativeClient((request) => {
    if (request.method === 'GET') {
      const resolved = requests.length === 5;
      return Response.json({
        report: resolved
          ? { ...manuscriptReport, outcome: 'actioned', resolvedAt: '2026-10-28T10:00:00.000Z' }
          : manuscriptReport,
        inspection: manuscriptInspection(!resolved, false, !resolved),
      });
    }
    if (requests.length === 2) throw new Error('Lost response');
    return Response.json({ securityRevision: '41' });
  });
  const initial = await prepareCatalogueReportsRead(
    cache,
    undefined,
    (input) => readCatalogueReports(client, input, authorization, origin),
    undefined,
    reportId,
    'manuscript',
  );
  const journey = createCatalogueReportsJourney({
    cache,
    initial,
    readPage: async (input, check) => {
      expect(new Headers(check?.headers).has('X-Moderation-Visit')).toBe(true);
      return readCatalogueReports(client, input, authorization, origin);
    },
    readSubject: async () => {
      throw new Error('Unexpected Subject read');
    },
    action: (input) => sendCatalogueReportAction(client, input, authorization),
  });
  try {
    await journey.select(reportId);
    journey.changeReason('Reviewed report');
    for (const action of ['hide', 'restore', 'dismiss'] as const) journey.act(action, reportId);
    expect(journey.snapshot()).toMatchObject({ state: 'loaded', action: { state: 'idle' } });
    journey.changeReason(' ');
    journey.act('take-down', reportId);
    expect(journey.snapshot()).toMatchObject({ action: { state: 'invalid' } });
    journey.changeReason('  Reviewed report  ');
    const settled = () =>
      new Promise<void>((resolve) => {
        const stop = journey.subscribe(() => {
          const page = journey.snapshot();
          if (
            page.state === 'loaded' &&
            (page.action.state === 'sending' ||
              (page.action.state === 'confirmed' && page.action.check?.state === 'checking'))
          )
            return;
          stop();
          resolve();
        });
      });
    const lost = settled();
    journey.act('take-down', reportId);
    await lost;
    expect(journey.snapshot()).toMatchObject({ action: { state: 'uncertain' } });
    const retry = settled();
    journey.retryAction();
    await retry;
    expect(journey.snapshot()).toMatchObject({
      action: { state: 'confirmed', result: { kind: 'taken-down', securityRevision: '41' } },
      reports: [{ id: reportId, outcome: null }],
    });
    const lagging = journey.snapshot();
    if (lagging.state !== 'loaded') throw new Error('Lost report');
    await journey.checkOutcome(lagging.action);
    await journey.checkOutcome(lagging.action);
    expect(journey.snapshot()).toMatchObject({
      action: { state: 'confirmed' },
      reports: [{ id: reportId, outcome: 'actioned' }],
    });
    expect(requests.slice(3).map(({ method, url }) => [method, url.pathname])).toEqual([
      ['GET', `/v1/reports/${reportId}`],
      ['GET', `/v1/reports/${reportId}`],
    ]);
    expect(requests[1]!.headers.get('idempotency-key')).toBeTruthy();
    for (const request of requests.slice(1, 3)) {
      expect(request.url.pathname).toBe(`/v1/manuscript-documents/${manuscriptReport.target.id}:takeDown`);
      expect(request.headers.get('idempotency-key')).toBe(requests[1]!.headers.get('idempotency-key'));
      expect(JSON.parse(request.body)).toEqual({
        reason: 'Reviewed report',
        expectedRevisionId: manuscriptReport.revisionId,
      });
    }
    const stale = nativeClient(() => Response.json({ code: 'precondition_failed' }, { status: 412 }));
    const page = journey.snapshot();
    if (page.state !== 'loaded' || !page.command) throw new Error('Missing original attempt');
    expect(await sendCatalogueReportAction(stale.client, page.command.input, authorization)).toEqual({
      ok: false,
      state: 'conflict',
    });
  } finally {
    journey.retire();
  }
});

test('a different revision on the exact read retires the list before moderator advice can be used', async () => {
  const { cache, origin } = await privateCache();
  const { client, requests } = nativeClient((request) =>
    new URL(request.url).pathname === '/v1/catalogue/reports'
      ? Response.json({ reports: [manuscriptReport], next: null })
      : Response.json({
          report: { ...manuscriptReport, revisionId: id(305) },
          inspection: manuscriptInspection(true, true, true),
        }),
  );
  const readPage = (input: Parameters<CatalogueReportsReader>[0]) =>
    prepareCatalogueReportsRead(
      cache,
      input.cursor,
      (data) => readCatalogueReports(client, data, authorization, origin),
      undefined,
      input.reportId,
      input.targetKind,
    );
  const journey = createCatalogueReportsJourney({
    cache,
    initial: await readPage({ targetKind: 'manuscript' }),
    readPage,
    readSubject: async () => {
      throw new Error('Unexpected Subject read');
    },
    action: (input) => sendCatalogueReportAction(client, input, authorization),
  });
  try {
    await journey.select(reportId);
    journey.act('dismiss', reportId);
    expect(journey.snapshot()).toEqual({ state: 'denied', reports: [], next: null });
    expect(requests.map(({ method }) => method)).toEqual(['GET', 'GET']);
  } finally {
    journey.retire();
  }
});
