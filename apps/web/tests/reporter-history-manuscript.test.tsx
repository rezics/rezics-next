import { expect, mock, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { createKernelClient, SESSION_HEADER } from '@rezics/client';
import {
  reporterHistoryPage,
  type ReporterHistoryEntry,
  type ReporterHistoryPage as HistoryPage,
} from '../src/moderation/reporter-history/model';
import type { HostedBookVisit } from '../src/books/reader/visit';
import { openReportedChapter } from '../src/moderation/reporter-history/chapter';
import { loadReporterHistory } from '../src/moderation/reporter-history/read';
import { reporterStatusResponse } from '../src/moderation/reporter-status-model';
import { m } from '../src/paraglide/messages.js';
import { localizeHref } from '../src/paraglide/runtime.js';
import * as start from '../.storybook/react-start';

mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));
const { ReporterHistoryPage } = await import('../src/moderation/reporter-history/view');
const { ReporterStatusView } = await import('../src/moderation/reporter-status-view');
const { loadReporterStatus } = await import('../src/moderation/reporter-status-read');

const id = (n: number) => `11111111-1111-7111-8111-1234${String(n).padStart(8, '0')}`;
const catalogue = id(1);
const documentId = id(2);
const occurrence = id(3);
const opening = `/v1/hostedCatalogues/${catalogue}/opening`;
const reader = `/books/${catalogue}/read?view=opening&openingRevision=${id(22)}`;
const body = `/v1/hostedCatalogues/${catalogue}/occurrences/${occurrence}/body?kind=publication`;
const earlier = `${body}&revisionId=${id(4)}`;
const later = `${body}&revisionId=${id(5)}&language=zh-Hant`;
const query = { cursor: 'same/frontier', reportId: id(10) };

function submission(n: number, targetId: string) {
  return {
    id: id(n),
    target: { kind: 'manuscript', id: targetId },
    revisionId: id(n + 10),
    reason: 'spam',
    evidence: null,
    createdAt: '2026-10-27T08:00:00.000Z',
    outcome: null,
    resolvedAt: null,
  } as const;
}

function entry(n: number, targetId: string, href: string | null): ReporterHistoryEntry {
  const open = { method: 'GET' as const, href: `/v1/reports/${id(n)}` };
  return {
    ...submission(n, targetId),
    targetSummary: href ? { state: 'available', label: null, href } : { state: 'unavailable' },
    viewer: { ownsReport: true },
    actions: { open, follow: open, target: href ? { method: 'GET', href } : null },
  };
}

const page = (...entries: ReporterHistoryEntry[]): HistoryPage => ({
  state: 'ready',
  entries,
  selectedReportId: query.reportId,
  nextCursor: 'next',
  retry: { cursor: query.cursor },
  viewer: { kind: 'reporter' },
});

test('history keeps each reported release and language separate and follows only the selected receipt', async () => {
  const first = entry(10, documentId, earlier);
  const second = entry(11, documentId, later);
  const book = entry(12, catalogue, opening);
  let history = page(first, second, book);
  const receipt = { ...submission(10, documentId), reporterId: id(30), targetAvailability: 'unavailable' } as const;
  const calls: string[] = [];
  const client = createKernelClient('https://kernel.invalid', {
    fetch: (async (input, init) => {
      const url = new URL(new Request(input, init).url);
      calls.push(url.pathname);
      return Response.json(url.pathname === '/v1/reports/me' ? history : { report: receipt }, {
        headers: { [SESSION_HEADER]: 'native-position' },
      });
    }) as typeof fetch,
  });
  async function render() {
    const result = await loadReporterHistory(client, query);
    if (result.state !== 'loaded') throw new Error('Expected a reporter page');
    expect(result.page).toEqual(history);
    return renderToStaticMarkup(<ReporterHistoryPage result={result} query={query} />);
  }

  const available = await render();
  expect(available.match(/data-reporter-chapter/g)).toHaveLength(2);
  expect(available).toContain(m.book_reader_open_chapter());
  expect(available).not.toContain('/v1/hostedCatalogues/');
  expect(available).toContain(`href="${localizeHref(reader).replaceAll('&', '&amp;')}"`);
  expect(available).toContain(m.reporter_status_manuscript());
  expect(available).not.toContain(opening);
  expect(available).not.toContain('/v1/manuscripts/');
  expect(available.match(/data-reporter-status/g)).toHaveLength(1);

  history = page(entry(10, documentId, null), second, book);
  const partial = await render();
  expect(partial).not.toContain(id(4));
  expect(partial).not.toContain(id(5));
  expect(partial.match(/data-reporter-chapter/g)).toHaveLength(1);
  expect(partial).toContain(m.reporter_history_item_unavailable());

  history = page(entry(10, documentId, null), entry(11, documentId, null), entry(12, catalogue, null));
  const withdrawn = await render();
  for (const hidden of [catalogue, documentId, 'manuscript', '/hostedCatalogues/'])
    expect(withdrawn).not.toContain(hidden);
  expect(withdrawn).not.toContain('data-reporter-chapter');
  expect(withdrawn).toContain(first.revisionId!);
  expect(withdrawn).toContain(`/moderation/reports/${first.id}?`);
  const exact = await loadReporterStatus(client, first.id, 'reporter');
  expect(exact).toEqual(receipt);
  expect(calls).toEqual(['/v1/reports/me', '/v1/reports/me', '/v1/reports/me', first.actions.open.href]);

  history = page({ ...first, actions: { ...first.actions, target: second.actions.target } }, second, book);
  expect(await loadReporterHistory(client, query)).toEqual({ state: 'unavailable' });
});

function chapterVisit(release: string, revisionId: string, language?: string) {
  const publication = { id: catalogue, releaseRevisionId: release, structureRevisionId: id(6) };
  return {
    state: 'ready',
    address: {
      kind: 'chapter',
      publication,
      selection: {
        occurrenceId: occurrence,
        body: { documentId, revisionId, sha256: 'a'.repeat(64) },
        ...(language ? { bodyLanguage: language } : {}),
      },
    },
    contentsReturn: null,
    admission: {
      state: 'current',
      publication,
      currentReleaseRevisionId: id(7),
      currentStructureRevisionId: id(8),
      publicationTitle: 'Current',
      viewer: { kind: 'session', subject: 'reporter' },
    },
  } as const satisfies HostedBookVisit;
}

test('chapter activation resolves only the reported release and pins its exact admitted body in the Reader', async () => {
  for (const [n, href, release, language] of [
    [10, earlier, id(4), undefined],
    [11, later, id(5), 'zh-Hant'],
  ] as const) {
    const revision = id(n + 10);
    const destinations: string[] = [];
    const opened = await openReportedChapter(entry(n, documentId, href), {
      locale: 'fr',
      subject: 'reporter',
      current: () => true,
      read: async (input) => {
        expect(input).toEqual({
          catalogueId: catalogue,
          locale: 'fr',
          search: { view: 'chapter', release, occurrence, ...(language ? { language } : {}) },
        });
        return chapterVisit(release, revision, language);
      },
      navigate: (url) => destinations.push(url),
    });
    expect(opened).toBe(true);
    expect(destinations).toEqual([
      `/fr/books/${catalogue}/read?view=chapter&release=${release}&occurrence=${occurrence}` +
        `&bodyDocument=${documentId}&bodyRevision=${revision}&bodySha256=${'a'.repeat(64)}` +
        (language ? `&bodyLanguage=${language}` : ''),
    ]);
  }
});

test('a changed reader, fallback or different public selection cannot redirect a reporter', async () => {
  const row = entry(11, documentId, later);
  const valid = chapterVisit(id(5), id(21), 'zh-Hant');
  const { address, admission } = valid;
  const { selection } = address;
  const { body } = selection;
  const refused: HostedBookVisit[] = [
    { state: 'denied' },
    { ...valid, admission: { ...admission, viewer: { kind: 'anonymous' } } },
    { ...valid, admission: { ...admission, viewer: { kind: 'session', subject: 'other' } } },
    chapterVisit(id(4), id(21), 'zh-Hant'),
    chapterVisit(id(5), id(20), 'zh-Hant'),
    chapterVisit(id(5), id(21), 'zh-Hans'),
    chapterVisit(id(5), id(21)),
    { ...valid, address: { ...address, selection: { ...selection, occurrenceId: id(9) } } },
    { ...valid, address: { ...address, publication: { ...address.publication, id: id(9) } } },
    ...[
      { ...body, documentId: id(9) },
      { ...body, sha256: '' },
      { postId: documentId, revisionId: body.revisionId, sha256: body.sha256 },
    ].map((other) => ({ ...valid, address: { ...address, selection: { ...selection, body: other } } })),
  ];
  const navigate = mock(() => {});
  const visit = { locale: 'fr', subject: 'reporter', current: () => true, navigate } as const;
  for (const result of refused)
    expect(await openReportedChapter(row, { ...visit, read: async () => result })).toBe(false);

  let current = true;
  const read = mock(async () => {
    current = false;
    return valid;
  });
  const retiring = { ...visit, current: () => current, read };
  expect(await openReportedChapter(row, retiring)).toBe(false);
  expect(await openReportedChapter(row, retiring)).toBe(false);
  expect(read).toHaveBeenCalledTimes(1);
  expect(navigate).not.toHaveBeenCalled();
});

test('history rejects author links, incomplete or changed public selections and leaked working fields', () => {
  const row = (href: string | null) => entry(10, documentId, href);
  const current = row(earlier);
  const otherRoute = id(99).replace('-1234', '-4321');
  for (const href of [
    opening,
    earlier.replace(catalogue, documentId),
    earlier.replace(catalogue, otherRoute),
    earlier.replace(occurrence, otherRoute),
    earlier.replace(id(4), otherRoute),
    earlier.replace('publication', 'structure'),
    body,
    `${earlier}&revisionId=${id(5)}`,
    `${earlier}&language=`,
    `${earlier}&language=zh-hant`,
    `${later}&language=fr`,
    `${later}#private`,
    `${earlier}&sha256=${'a'.repeat(64)}`,
    `/v1/manuscripts/${catalogue}/documents/${documentId}`,
    `https://untrusted.invalid${earlier}`,
  ])
    expect(() => reporterHistoryPage(page(row(href)), query)).toThrow();
  for (const bad of [
    entry(10, catalogue, `/v1/hostedCatalogues/${catalogue}?kind=publication`),
    entry(10, catalogue, `${opening}?revisionId=${id(4)}`),
    entry(10, catalogue, `${opening}#metadata`),
    entry(10, catalogue, reader),
    { ...current, revisionId: null },
    { ...current, revisionId: otherRoute },
    { ...current, targetSummary: { ...current.targetSummary, label: 'Private working title' } },
    { ...current, manuscript: { catalogueId: catalogue } },
    { ...current, actions: row(later).actions },
    { ...current, actions: row(null).actions },
    { ...row(null), actions: current.actions },
  ])
    expect(() => reporterHistoryPage({ ...page(), entries: [bad] }, query)).toThrow();
});

test('the exact receipt keeps submitted references and availability without exposing draft evidence or a target link', () => {
  for (const targetAvailability of ['available', 'unavailable'] as const) {
    const receipt = { ...submission(10, documentId), reporterId: id(30), targetAvailability };
    const report = reporterStatusResponse({
      report: { ...receipt, title: 'Private working title', manuscript: { sha256: 'digest' }, href: earlier },
    });
    expect(report).toEqual(receipt);
    const html = renderToStaticMarkup(<ReporterStatusView report={report} />);
    expect(html).toContain(m.reporter_status_manuscript());
    expect(html).toContain(
      targetAvailability === 'available' ? m.reporter_status_available() : m.moderation_target_unavailable(),
    );
    expect(html).toContain(documentId);
    expect(html).toContain(report.revisionId!);
    expect(html).not.toContain('href=');
    for (const revisionId of [null, id(99).replace('-1234', '-4321')])
      expect(() => reporterStatusResponse({ report: { ...receipt, revisionId } })).toThrow();
  }
});
