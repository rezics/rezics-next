import { selectTrigger, selectValue } from './support/select';
import { afterEach, beforeEach, expect, mock, spyOn, test } from 'bun:test';
import type { LibraryExportStatus } from '@rezics/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import {
  EXPORT_COMPLETENESS,
  EXPORT_FORMAT,
  EXPORT_PAGE_ROWS,
  EXPORT_PRIVACY,
  EXPORT_SECTIONS,
  EXPORT_COVERAGE,
  EXPORT_VERSION,
  type ExportArtifact,
  type ExportCommand,
  type ExportManifest,
  type ExportPage,
  type ExportPort,
  type ExportRecord,
  type ExportStatus,
  type ExportSectionTotals,
  encodedRecordBytes,
  isExportRecord,
  isExportStatus,
} from '../src/library/private-export/contract';
import type { ReactNode } from 'react';
import { exportCallTotal, expectedExportCalls } from '../src/library/private-export/cost';
import { createExportJourney } from '../src/library/private-export/controller';
import { parseAssembledArtifact } from '../src/library/private-export/artifact';
import { libraryNavigation } from '../src/library/navigation';
import type { ExportVisit } from '../src/library/private-export/visit';
import { exportRecording, recordedExportPort } from '../src/library/private-export/recording';
import { completedArchiveFor } from '../src/library/private-export/custody';
import { notebookExample } from '../src/stories/library/private-data/passage-notebook';
import { PassageNotebookDownloadContext, type NotebookDownloadPort } from '../src/library/passage-notebook/download';
import { readPassageNotebook } from '../src/library/passage-notebook/model';

mock.module('cloudflare:workers', () => ({ env: {} }));

const { Window } = await import('happy-dom');
const window = new Window({ url: 'https://site.test/en/library/export' });
for (const [key, value] of Object.entries({
  window,
  document: window.document,
  navigator: window.navigator,
  HTMLElement: window.HTMLElement,
  HTMLButtonElement: window.HTMLButtonElement,
  HTMLInputElement: window.HTMLInputElement,
  Element: window.Element,
  MouseEvent: window.MouseEvent,
  Event: window.Event,
  Node: window.Node,
  MutationObserver: window.MutationObserver,
  Document: window.Document,
  DocumentFragment: window.DocumentFragment,
  ShadowRoot: window.ShadowRoot,
  NodeFilter: window.NodeFilter,
  ResizeObserver: window.ResizeObserver,
  getComputedStyle: window.getComputedStyle.bind(window),
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  scrollTo: window.scrollTo.bind(window),
  URL: window.URL,
  IS_REACT_ACT_ENVIRONMENT: true,
}))
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });

const { act } = await import('react');
const { createRoot } = await import('react-dom/client');
type Root = ReturnType<typeof createRoot>;
const { m } = await import('../src/paraglide/messages.js');
const { LibraryExportPortContext } = await import('../src/library/private-export/port');
const { PrivateLibraryExportPage, ExportVisitView } = await import('../src/library/private-export/page');

const exportId = '0192f3a0-6c1e-7b2a-9d4e-00000000aaaa';
const first = 'cursor-first';
const capturedAt = new Date(Date.now() + 60_000).toISOString();
const expiresAt = new Date(Date.parse(capturedAt) + 15 * 60_000).toISOString();
const omissions = {
  trash: 'excluded',
  providerIdentifiers: 'stored evidence only',
  personalImportEvidence: 'retained rows only',
  commerce: 'excluded',
  publication: 'excluded',
  reimport: 'unavailable',
};

const visit = (viewer = 'alice', csrf = 'csrf-1'): ExportVisit => {
  const controller = new AbortController();
  let retired = false;
  return {
    subject: viewer,
    csrfToken: csrf,
    controller,
    retire() {
      retired = true;
      controller.abort();
    },
    current() {
      return !retired;
    },
  };
};

function coverage(extra: Partial<ExportStatus> = {}): ExportStatus {
  const common = {
    format: EXPORT_FORMAT,
    exportId,
    capturedAt,
    expiresAt,
    privacy: EXPORT_PRIVACY,
    completeness: EXPORT_COMPLETENESS,
    omissions,
    fullExport: false,
    state: 'collecting',
    first,
  };
  return {
    ...common,
    version: EXPORT_VERSION,
    coverage: EXPORT_COVERAGE,
    sections: [...EXPORT_SECTIONS],
    ...extra,
  } as ExportStatus;
}

function manifest(records: readonly ExportRecord[]): ExportManifest {
  const status = coverage({ state: 'ready', first: null });
  const { state: _state, first: _first, ...base } = status;
  const sections = EXPORT_SECTIONS;
  const sectionTotals = Object.fromEntries(
    sections.map((section) => [
      section,
      records.reduce(
        (total, record) =>
          record.section === section
            ? { rows: total.rows + 1, recordBytes: total.recordBytes + encodedRecordBytes(record) }
            : total,
        { rows: 0, recordBytes: 0 },
      ),
    ]),
  ) as ExportSectionTotals;
  const recordBytes = records.reduce((sum, record) => sum + encodedRecordBytes(record), 0);
  return { ...base, rows: records.length, recordBytes, sectionTotals };
}

function recordOf(index: number): ExportRecord {
  return {
    section: 'entries',
    subject_id: `0192f3a0-6c1e-7b2a-9d4e-${index.toString(16).padStart(12, '0')}`,
    state: 'active',
    revision: '1',
    created_at: '2026-01-01 00:00:00+00',
    library_profile_pin: null,
  };
}

function journalRecord(index: number, units?: number | null): ExportRecord {
  const sessionId = `0192f3a0-6c1e-7b2a-9d4e-${index.toString(16).padStart(12, '0')}`;
  return {
    section: 'journals',
    accountId: 'owner-1',
    sessionId,
    subjectId: '0192f3a0-6c1e-7b2a-9d4e-000000000001',
    versionSubjectId: null,
    state: 'active',
    progressRevision: 4,
    libraryProfilePin: null,
    startedAt: '2026-11-04T11:00:00.000Z',
    completedAt: null,
    lastChangedAt: '2026-11-04T11:05:00.000Z',
    journal: {
      sessionId,
      revision: 5,
      startDate: { year: 2024 },
      finishDate: null,
      reflection: '',
      ...(units === undefined ? {} : { assessment: { meaningRevision: 1, units } }),
    },
  };
}

function pageOf(records: ExportRecord[], extra: Partial<ExportPage> = {}): ExportPage {
  return { exportId, state: 'collecting', records, next: null, manifest: null, ...extra };
}

function pagesFor(total: number, emptyAfter = 0): ExportPage[] {
  const pages: ExportPage[] = [];
  const allRecords = Array.from({ length: total }, (_, index) => recordOf(index));
  const finalManifest = manifest(allRecords);
  let remaining = total;
  let index = 0;
  while (remaining > 0) {
    const take = Math.min(EXPORT_PAGE_ROWS, remaining);
    const slice = allRecords.slice(index, index + take);
    remaining -= take;
    index += take;
    const last = remaining === 0;
    pages.push(
      pageOf(slice, {
        next: last && emptyAfter === 0 ? null : `cursor-${pages.length + 1}`,
        state: last && emptyAfter === 0 ? 'ready' : 'collecting',
        manifest: last && emptyAfter === 0 ? finalManifest : null,
      }),
    );
    if (pages.length === 1 && emptyAfter > 0 && remaining > 0) {
      pages.push(pageOf([], { next: `cursor-${pages.length + 1}` }));
    }
  }
  for (let extra = 0; extra < emptyAfter; extra += 1) {
    const last = extra === emptyAfter - 1;
    pages.push(
      pageOf([], {
        next: last ? null : `cursor-empty-${extra}`,
        state: last ? 'ready' : 'collecting',
        manifest: last ? finalManifest : null,
      }),
    );
  }
  if (total === 0) {
    return [pageOf([], { state: 'ready', next: null, manifest: finalManifest })];
  }
  return pages;
}

function recordingPort(
  pages: ExportPage[],
  options: {
    create?: ExportPort['create'];
    status?: ExportStatus;
    failCreateOnce?: boolean;
    failPageOnce?: boolean;
    staleOnStatus?: boolean;
  } = {},
): {
  port: ExportPort;
  creates: string[];
  pageCursors: string[];
  cancels: string[];
  statuses: string[];
} {
  const creates: string[] = [];
  const pageCursors: string[] = [];
  const cancels: string[] = [];
  const statuses: string[] = [];
  let createAttempts = 0;
  let pageFailures = 0;
  const byCursor = new Map<string, ExportPage>();
  let cursor = first;
  for (const page of pages) {
    byCursor.set(cursor, page);
    cursor = page.next ?? `done-${byCursor.size}`;
  }
  const port: ExportPort = {
    async create(command) {
      creates.push(command.key);
      createAttempts += 1;
      if (options.failCreateOnce && createAttempts === 1) return { kind: 'unknown', command };
      if (options.create) return options.create(command);
      return { kind: 'status', status: coverage({}) };
    },
    async status(command) {
      statuses.push(command.exportId);
      if (options.staleOnStatus) return { kind: 'status', status: coverage({ state: 'stale', first: null }) };
      return { kind: 'status', status: options.status ?? coverage({ state: 'ready', first }) };
    },
    async page(command) {
      pageCursors.push(command.cursor);
      if (options.failPageOnce && pageFailures++ === 0) return { kind: 'unknown', command };
      const page = byCursor.get(command.cursor);
      if (!page) return { kind: 'unavailable' };
      return { kind: 'page', page };
    },
    async cancel(command) {
      cancels.push(command.exportId);
      return { kind: 'cancelled', status: coverage({ state: 'cancelled', first: null }) };
    },
  };
  return { port, creates, pageCursors, cancels, statuses };
}

let host: HTMLDivElement;
let root: Root;

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function button(label: string) {
  return [...host.querySelectorAll('button')].find((item) => item.textContent === label);
}

async function click(label: string) {
  const target = button(label);
  expect(target).toBeDefined();
  await act(async () => {
    target!.dispatchEvent(new window.MouseEvent('click', { bubbles: true, detail: 1 }));
    await Promise.resolve();
  });
  await settle();
}

async function keyboardClick(label: string) {
  const target = button(label)!;
  expect(target).toBeDefined();
  await act(async () => {
    target.focus();
    target.dispatchEvent(new window.MouseEvent('click', { bubbles: true, detail: 0 }));
    await Promise.resolve();
  });
  await settle();
}

async function waitFor(text: string, container: HTMLElement = host) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (container.textContent?.includes(text)) return;
    await settle();
  }
  expect(container.textContent).toContain(text);
}

async function mount(
  port: ExportPort,
  current: ExportVisit | null = visit(),
  runtime: Parameters<typeof PrivateLibraryExportPage>[0] = {},
  presentation?: ReactNode,
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = createRootRoute({
    component: () => (
      <QueryClientProvider client={client}>
        <LibraryExportPortContext.Provider value={port}>
          <Outlet />
        </LibraryExportPortContext.Provider>
      </QueryClientProvider>
    ),
  });
  const exportRoute = createRoute({
    getParentRoute: () => tree,
    path: '/en/library/export',
    component: () => presentation ?? <PrivateLibraryExportPage visit={current} {...runtime} />,
  });
  const recoveryRoute = createRoute({
    getParentRoute: () => tree,
    path: '/library/recover-archive',
    component: () => <h1>{m.library_archive_title()}</h1>,
  });
  const router = createRouter({
    routeTree: tree.addChildren([exportRoute, recoveryRoute]),
    history: createMemoryHistory({ initialEntries: ['/en/library/export'] }),
    isServer: false,
  });
  await router.load();
  await act(async () => {
    root.render(<RouterProvider router={router} />);
  });
  await settle();
  return router;
}

beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

test('coverage and reimport limits are available before the reader starts an export', async () => {
  expect(libraryNavigation.find((entry) => entry.id === 'library.export')).toMatchObject({
    href: '/library/export',
    signedIn: true,
    operation: 'library_export.create',
  });
  const { port, creates, pageCursors } = recordingPort(pagesFor(16, 1));
  await mount(port);
  expect(host.textContent).toContain(m.library_export_full_false());
  expect(host.textContent).toContain(m.library_export_no_reimport());
  expect(host.textContent).toContain(m.library_export_coverage());
  expect(button(m.library_export_capture())?.disabled).toBe(false);
  expect(creates).toHaveLength(0);
  expect(pageCursors).toHaveLength(0);
});

test('empty continuation reaches a final manifest; missing manifest yields no file', async () => {
  const ready = recordingPort(pagesFor(16, 1));
  const journey = createExportJourney({ port: ready.port, visit: visit() });
  let snap = await journey.capture();
  expect(snap.stage).toBe('ready');
  expect(snap.hasArtifact).toBe(true);
  expect(snap.manifest?.completeness).toBe(EXPORT_COMPLETENESS);
  expect(snap.manifest?.fullExport).toBe(false);
  expect(ready.pageCursors[0]).toBe(first);
  expect(snap.cost.emptyPages).toBeGreaterThan(0);
  const file = parseAssembledArtifact(
    (await (async () => {
      let bytes: Uint8Array | null = null;
      const delivered = createExportJourney({
        port: recordingPort(pagesFor(16, 1)).port,
        visit: visit(),
        deliver(artifact) {
          bytes = artifact.bytes;
          return true;
        },
      });
      await delivered.capture();
      await delivered.download();
      return bytes;
    })())!,
  );
  expect(file?.records).toHaveLength(16);
  expect(file?.manifest.omissions.reimport).toBe('unavailable');

  const partial = recordingPort([pageOf([recordOf(0)], { next: null, state: 'collecting', manifest: null })]);
  const blocked = createExportJourney({ port: partial.port, visit: visit() });
  snap = await blocked.capture();
  expect(snap.hasArtifact).toBe(false);
  expect(snap.stage).toBe('unavailable');
});

test('canonical export preserves owner records and assessments, then verifies every section total before saving exact bytes', async () => {
  const records: ExportRecord[] = [
    recordOf(0),
    {
      section: 'annotations',
      accountId: 'owner-1',
      subjectId: '0192f3a0-6c1e-7b2a-9d4e-000000000001',
      entryIncarnationId: null,
      libraryProfilePin: null,
      annotationRevision: 3,
      note: null,
      priority: null,
      annotationUpdatedAt: null,
    },
    {
      section: 'provenance',
      accountId: 'owner-1',
      subjectId: '0192f3a0-6c1e-7b2a-9d4e-000000000001',
      entryIncarnationId: null,
      libraryProfilePin: null,
      observation: {
        provider: 'vndb',
        recordId: 'source-row-1',
        revision: 2,
        privacy: { status: 'known', meaning: 'private' },
        sourceCreated: { status: 'known', value: '2024', precision: 'year', zone: 'unknown' },
        sourceUpdated: { status: 'cleared' },
        recordedAt: '2026-11-04T12:01:00.000Z',
      },
    },
    journalRecord(2, 0),
    journalRecord(3, null),
  ];
  const finalManifest = manifest(records);
  const pages = [
    pageOf(records.slice(0, 2), { next: 'cursor-empty', state: 'collecting' }),
    pageOf([], { next: 'cursor-final', state: 'collecting' }),
    pageOf(records.slice(2), { state: 'ready', manifest: finalManifest }),
  ];
  const ready = recordingPort(pages);
  const delivered: Uint8Array[] = [];
  const journey = createExportJourney({
    port: ready.port,
    visit: visit(),
    deliver(file) {
      delivered.push(file.bytes.slice());
      return true;
    },
  });

  const snap = await journey.capture();
  expect(snap.stage).toBe('ready');
  expect(snap.cost.pagesVisited).toBe(3);
  expect(snap.cost.emptyPages).toBe(1);
  expect(snap.cost.maxPageRecords).toBeLessThanOrEqual(EXPORT_PAGE_ROWS);
  expect(ready.pageCursors).toEqual([first, 'cursor-empty', 'cursor-final']);
  expect(snap.manifest?.version).toBe(1);
  expect(Object.keys(snap.manifest?.sectionTotals ?? {})).toEqual([...EXPORT_SECTIONS]);
  expect(snap.manifest?.sectionTotals.annotations).toEqual({
    rows: 1,
    recordBytes: encodedRecordBytes(records[1]!),
  });
  expect(snap.manifest?.sectionTotals.units).toEqual({
    rows: 0,
    recordBytes: 0,
  });
  expect(snap.manifest?.sectionTotals.journals.rows).toBe(2);
  await journey.download();
  expect(delivered).toHaveLength(1);
  const exactBytes = new TextDecoder().decode(delivered[0]);
  expect(exactBytes).toBe(JSON.stringify({ manifest: finalManifest, records }));
  expect(exactBytes).toContain('"assessment":{"meaningRevision":1,"units":0}');
  expect(exactBytes).toContain('"assessment":{"meaningRevision":1,"units":null}');
  expect(parseAssembledArtifact(delivered[0]!)).toEqual({ manifest: finalManifest, records });
});

test('mounted canonical coverage reaches the completed download state with every section total', async () => {
  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;
  URL.createObjectURL = () => 'blob:https://site.test/private-export';
  URL.revokeObjectURL = () => {};
  try {
    const capture = exportRecording();
    const recording = recordedExportPort(capture);
    const files: Uint8Array[] = [];
    await mount(recording.port, visit(), {
      now: recording.now,
      deliver: (file) => {
        files.push(file.bytes);
        return true;
      },
    });
    expect(host.textContent).toContain(m.library_export_version({ version: 1 }));
    expect(host.textContent).toContain(m.library_export_section_annotations());
    expect(host.textContent).toContain(m.library_export_section_provenance());
    expect(host.textContent).toContain(m.library_export_section_journals());
    expect(host.textContent).toContain(m.library_export_section_vndb());
    expect(host.textContent).toContain(m.library_export_section_anilist());
    expect(host.textContent).toContain(m.library_export_section_hosted_reading());
    await click(m.library_export_capture());
    await waitFor(m.library_export_ready());
    expect(host.textContent).toContain(m.library_export_section_total({ rows: 0, bytes: 0 }));
    const visibleTotals = new Map(
      [...host.querySelectorAll('[data-export-stage="ready"] dt')]
        .filter((label) => !label.closest('details'))
        .map((label) => [label.textContent, label.nextElementSibling?.textContent] as const),
    );
    expect(visibleTotals.get(m.library_export_name_entries())).toBe('0');
    expect(visibleTotals.get(m.library_export_name_sessions())).toBe('2');
    expect(visibleTotals.get(m.library_export_name_uploads({ provider: 'VNDB' }))).toBe('1');
    expect(visibleTotals.get(m.library_export_name_evidence({ provider: 'VNDB' }))).toBe('2');
    expect(host.textContent).toContain(m.library_export_section_vndb_evidence());
    expect(host.textContent).toContain(m.library_export_section_anilist_evidence());
    expect(host.textContent).toContain(m.library_export_no_reimport());
    await click(m.library_export_download());
    await waitFor(m.library_export_downloaded());
    await click(m.library_export_again());
    expect(files).toHaveLength(2);
    expect(files[1]).toBe(files[0]);
    expect(new TextDecoder().decode(files[0])).toBe(capture.artifact);
    expect(recording.commands.map((command) => command.kind)).toEqual(['create', ...capture.pages.map(() => 'page')]);
    const notebook = [...host.querySelectorAll('details')].find(
      (detail) => detail.querySelector('summary')?.textContent === m.library_passage_notebook_title(),
    )!;
    expect(notebook.open).toBe(false);
    expect(notebook.querySelector('button')?.textContent).toBe(m.library_passage_notebook_download());
    expect(
      [...host.querySelectorAll('button')]
        .filter((control) => !control.closest('details:not([open])'))
        .map((control) => control.textContent),
    ).toEqual([m.library_export_again()]);
  } finally {
    URL.createObjectURL = originalCreate;
    URL.revokeObjectURL = originalRevoke;
  }
});

test('a missed file and a lost read retry separately, then the last bookmark is file-local row zero', async () => {
  const current = visit('0192f3a0-6c1e-7b2a-9d4e-000000000001');
  const example = notebookExample(current.subject, true, true);
  const seeks: (string | null)[] = [];
  const files: ExportArtifact[] = [];
  const notebook: NotebookDownloadPort = {
    read(data, live, signal) {
      seeks.push(data.cursor);
      return example.read(data, live, signal);
    },
    deliver(file) {
      files.push(file);
      return example.deliver(file);
    },
  };
  await mount(
    recordedExportPort(exportRecording()).port,
    current,
    {},
    <PassageNotebookDownloadContext.Provider value={notebook}>
      <PrivateLibraryExportPage visit={current} />
    </PassageNotebookDownloadContext.Provider>,
  );
  const download = m.library_passage_notebook_download();
  button(download)!.closest('details')!.open = true;
  expect(seeks).toEqual([]);
  await keyboardClick(download);
  expect(button(m.library_passage_notebook_next({ number: 2 }))).toBeUndefined();
  await click(m.library_export_retry_save());
  expect(files[1]!.bytes).toBe(files[0]!.bytes);
  expect(readPassageNotebook(files[1]!.bytes).rows).toHaveLength(128);
  expect(seeks).toEqual([null]);
  await click(m.library_passage_notebook_next({ number: 2 }));
  expect(files).toHaveLength(2);
  await click(m.library_export_retry_save());
  expect(seeks).toEqual([null, expect.any(String), seeks[1]]);
  expect(files[2]!.filename).not.toBe(files[1]!.filename);
  const final = readPassageNotebook(files[2]!.bytes);
  expect(final.rows).toHaveLength(1);
  expect(final.rows[0]!.name).toBe('The return voyage');
  expect(button(m.library_passage_notebook_next({ number: 3 }))).toBeUndefined();
  await click(m.library_passage_notebook_retry({ number: 2 }));
  expect(files[3]!.bytes).toBe(files[2]!.bytes);
  expect(seeks).toHaveLength(3);
});

test('mounted note export includes only selected owner notes and their exact source references', async () => {
  const owner = '0192f3a0-6c1e-7b2a-9d4e-000000000001';
  const other = '0192f3a0-6c1e-7b2a-9d4e-000000000002';
  const firstTitle = '0192f3a0-6c1e-7b2a-9d4e-000000000010';
  const secondTitle = '0192f3a0-6c1e-7b2a-9d4e-000000000020';
  const firstText = 'First title\nowner note';
  const secondText = 'Second title owner note';
  const annotations: ExportRecord[] = [
    { section: 'annotations', accountId: owner, subjectId: firstTitle, note: firstText, priority: 2 },
    { section: 'annotations', accountId: owner, subjectId: secondTitle, note: secondText, priority: 3 },
  ];
  const provenance: ExportRecord[] = [
    {
      section: 'provenance',
      accountId: owner,
      subjectId: firstTitle,
      observation: { provider: 'vndb', recordId: 'v012', privacy: { status: 'unknown' } },
    },
    {
      section: 'provenance',
      accountId: owner,
      subjectId: secondTitle,
      observation: { provider: 'anilist', recordId: '0024', privacy: { status: 'cleared' } },
    },
    {
      section: 'provenance',
      accountId: other,
      subjectId: firstTitle,
      observation: { provider: 'mal', recordId: 'another-owner' },
    },
  ];
  const records = [recordOf(12), ...annotations, ...provenance];
  const finalManifest = manifest(records);
  const fixture = recordingPort([pageOf(records, { state: 'ready', manifest: finalManifest })]);
  const files: ExportArtifact[] = [];
  await mount(fixture.port, visit(owner), {
    deliver: (file) => {
      files.push(file);
      return true;
    },
  });
  await click(m.library_export_capture());
  await waitFor(m.library_export_ready());
  const original = completedArchiveFor(owner)!;
  expect(host.textContent).not.toContain(firstText);
  const preview = [...host.querySelectorAll('summary')]
    .find((summary) => summary.textContent === m.library_export_notes_preview())!
    .closest('details')!;
  await act(async () => {
    preview.open = true;
    preview.dispatchEvent(new window.Event('toggle'));
  });
  expect(selectValue(selectTrigger(preview))).toBe('annotations');
  await act(async () => preview.querySelector<HTMLInputElement>('input[type=checkbox]')!.click());
  await click(m.library_export_note_download({ count: 1 }));

  expect(preview.textContent).toContain(m.library_export_notes_offered());
  expect(host.textContent).not.toContain(m.library_export_downloaded());

  const firstNote = {
    note: firstText,
    subject: { id: firstTitle, href: `https://rezics.com/subjects/${firstTitle}` },
    sourceRecords: [{ provider: 'vndb', recordId: 'v012' }],
  };
  const secondNote = {
    note: secondText,
    subject: { id: secondTitle, href: `https://rezics.com/subjects/${secondTitle}` },
    sourceRecords: [{ provider: 'anilist', recordId: '0024' }],
  };
  const header = { format: 'rezics-personal-notes', version: 1, privacy: 'private' };
  const readNotes = (file: ExportArtifact) => JSON.parse(new TextDecoder().decode(file.bytes));
  expect(files).toHaveLength(1);
  expect(files[0]).toMatchObject({ filename: 'rezics-personal-notes.json', mediaType: 'application/json' });
  expect(readNotes(files[0]!)).toEqual({ ...header, notes: [firstNote] });

  const row = preview.querySelector<HTMLInputElement>('input[type=number]')!;
  expect(button(m.rw_portability_previous_row())?.disabled).toBe(true);
  await click(m.rw_portability_next_row());
  expect(row.value).toBe('2');
  expect(button(m.rw_portability_next_row())?.disabled).toBe(true);
  await click(m.rw_portability_previous_row());
  expect(row.value).toBe('1');
  expect(preview.querySelector<HTMLInputElement>('input[type=checkbox]')!.checked).toBe(true);
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(row, '3');
    row.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  expect(preview.querySelector('[role=alert]')?.textContent).toBe(m.rw_portability_row_range({ total: 2 }));
  expect(preview.querySelector('dl')).toBeNull();
  expect(button(m.rw_portability_next_row())?.disabled).toBe(true);
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(row, '2');
    row.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  expect(preview.textContent).toContain(secondNote.note);
  await act(async () => preview.querySelector<HTMLInputElement>('input[type=checkbox]')!.click());
  await click(m.library_export_note_download({ count: 2 }));
  expect(files).toHaveLength(2);
  expect(readNotes(files[1]!)).toEqual({ ...header, notes: [firstNote, secondNote] });
  expect(completedArchiveFor(owner)).toBe(original);
  expect(parseAssembledArtifact(original.bytes)).toEqual({ manifest: finalManifest, records });
  expect(fixture.pageCursors).toEqual([first]);
  expect(fixture.statuses).toEqual([]);

  const foreignDelivery = mock(() => true);
  const foreign = createExportJourney({ port: fixture.port, visit: visit(other), deliver: foreignDelivery });
  await foreign.capture();
  expect(foreign.snapshot().stage).toBe('ready');
  expect(await foreign.downloadNotes([0, 1])).toBe(false);
  expect(foreignDelivery).not.toHaveBeenCalled();
});

test('canonical export refuses missing or malformed journal assessment fields', async () => {
  for (const record of [journalRecord(8), journalRecord(9, 21)]) {
    const page = pageOf([record], { state: 'ready', manifest: manifest([record]) });
    const journey = createExportJourney({ port: recordingPort([page]).port, visit: visit() });
    const snap = await journey.capture();
    expect(snap.stage).toBe('unavailable');
    expect(snap.hasArtifact).toBe(false);
  }
});

test('mixed captures and section totals refuse the final artifact', async () => {
  const capture = exportRecording();
  const last = capture.pages.at(-1)!;
  const good = last.manifest!;
  const wrongTotals = {
    ...good,
    sectionTotals: {
      ...good.sectionTotals,
      vndbEvidence: { rows: 0, recordBytes: 0 },
      anilistEvidence: {
        rows: good.sectionTotals.vndbEvidence.rows + good.sectionTotals.anilistEvidence.rows,
        recordBytes: good.sectionTotals.vndbEvidence.recordBytes + good.sectionTotals.anilistEvidence.recordBytes,
      },
    },
  };
  const wrongCapture = {
    ...good,
    exportId: '0192f3a0-6c1e-7b2a-9d4e-00000000bbbb',
  };
  const mismatches: ExportManifest[] = [wrongCapture, wrongTotals];
  for (const mismatched of mismatches) {
    const recording = recordedExportPort({
      ...capture,
      pages: [...capture.pages.slice(0, -1), { ...last, manifest: mismatched }],
    });
    const journey = createExportJourney({ port: recording.port, now: recording.now, visit: visit() });
    const snap = await journey.capture();
    expect(snap.stage).toBe('unavailable');
    expect(snap.hasArtifact).toBe(false);
  }
  const recording = recordedExportPort({
    ...capture,
    pages: [...capture.pages.slice(0, -1), { ...last, state: 'stale', manifest: good }],
  });
  const terminal = createExportJourney({
    port: recording.port,
    now: recording.now,
    visit: visit(),
  });
  const terminalSnap = await terminal.capture();
  expect(terminalSnap.hasArtifact).toBe(false);
});

test('canonical export includes private Fic sessions and reading feedback and rejects superseded coverage', () => {
  const producer = exportRecording();
  expect(producer.status.sections).toEqual([...EXPORT_SECTIONS]);
  const final = producer.pages.at(-1)!.manifest!;
  expect(Object.keys(final.sectionTotals)).toEqual([...EXPORT_SECTIONS]);
  expect(EXPORT_SECTIONS.slice(17, 21).map((section) => final.sectionTotals[section].rows)).toEqual([1, 2, 1, 1]);
  expect(final.sectionTotals.hostedReading.rows).toBe(1);
  expect(final.sectionTotals.fic.rows).toBe(1);
  expect(producer.pages.flatMap((page) => page.records).find((record) => record.section === 'holdings')).toMatchObject({
    kind: 'physical',
    status: 'owned',
    purchase: 'purchased',
  });
  expect(final.sectionTotals.readingFeedback.rows).toBe(1);
  expect(
    producer.pages.flatMap((page) => page.records).find((record) => record.section === 'readingFeedback'),
  ).toMatchObject({ feedback: { moods: ['lighthearted'], warnings: [] }, shared: false });
  expect(producer.pages.flatMap((page) => page.records).find((record) => record.section === 'fic')).toMatchObject({
    note: 'Read again in spring',
    warnings: [],
    readings: [{ status: 'paused', startedAt: '2025-05-10', chapter: 3 }],
  });
  expect(
    producer.pages.flatMap((page) => page.records).find((record) => record.section === 'hostedReading'),
  ).toMatchObject({
    bodyLanguage: 'zh-Hans',
    target_post_id: '0192f3a0-6c1e-7b2a-9d4e-220000000001',
    document_block_id: 'chapter-text',
    document_offset: 12,
  });
  const checkins = producer.pages.flatMap((page) => page.records).filter((record) => record.section === 'readingDays');
  expect(checkins).toEqual([{ section: 'readingDays', day: '2024-02-29', revision: expect.any(String) }]);
  expect(isExportRecord({ ...checkins[0], day: '2023-02-29' })).toBe(false);
  expect(isExportRecord({ ...checkins[0], accountId: producer.status.exportId })).toBe(false);
  const installed: LibraryExportStatus = producer.status;
  expect(isExportStatus(installed)).toBe(true);
  for (const status of [
    { ...coverage(), version: 4 },
    { ...coverage(), coverage: 'private-library-owner-facts-v4' },
    { ...coverage(), sections: EXPORT_SECTIONS.slice(0, 17) },
    { ...coverage(), sections: [...EXPORT_SECTIONS].reverse() },
  ])
    expect(isExportStatus(status)).toBe(false);
});

test('producer retains exact cursors, sections and file bytes across unknown create/page and save retry', async () => {
  const capture = exportRecording();
  const recording = recordedExportPort(capture);
  let createFailed = false,
    pageFailed = false;
  const calls: ExportCommand[] = [];
  const port: ExportPort = {
    ...recording.port,
    async create(command) {
      calls.push(command);
      if (!createFailed) {
        createFailed = true;
        return { kind: 'unknown', command };
      }
      return recording.port.create(command);
    },
    async page(command) {
      calls.push(command);
      if (!pageFailed) {
        pageFailed = true;
        return { kind: 'unknown', command };
      }
      return recording.port.page(command);
    },
  };
  const files: Uint8Array[] = [];
  const journey = createExportJourney({
    port,
    visit: visit(),
    now: recording.now,
    deliver: (file) => {
      files.push(file.bytes);
      return files.length > 1;
    },
  });
  expect((await journey.capture()).hasArtifact).toBe(false);
  expect((await journey.retryUnknown()).hasArtifact).toBe(false);
  expect((await journey.retryUnknown()).stage).toBe('ready');
  expect(calls[0]).toEqual(calls[1]);
  expect(calls[2]).toEqual(calls[3]);
  expect(recording.commands.filter((command) => command.kind === 'page').map((command) => command.cursor)).toEqual([
    capture.status.first,
    ...capture.pages.slice(0, -1).map((page) => page.next),
  ]);
  expect((await journey.download()).stage).toBe('save-failed');
  await journey.download();
  expect(files[0]).toBe(files[1]);
  expect(new TextDecoder().decode(files[0])).toBe(capture.artifact);
  const journals = capture.pages.flatMap((page) => page.records).filter((record) => record.section === 'journals');
  for (const units of [null, 0])
    expect(journals.map((record) => record.journal)).toContainEqual(
      expect.objectContaining({ assessment: { meaningRevision: 1, units } }),
    );
  expect(capture.status.sections).toEqual([...EXPORT_SECTIONS]);
});

test('failure, source invalidation, expiry and viewer or credential retirement clear incomplete producer bytes', async () => {
  for (const outcome of ['unavailable', 'retire', 'stale', 'expiry', 'viewer', 'csrf'] as const) {
    const current = visit();
    const capture = exportRecording();
    const recording = recordedExportPort(capture);
    let clock = recording.now();
    let journey: ReturnType<typeof createExportJourney>;
    const port: ExportPort = {
      ...recording.port,
      async page(command) {
        if (journey.snapshot().records === 0) return recording.port.page(command);
        expect(journey.snapshot().cost.retainedBytes).toBeGreaterThan(0);
        if (outcome === 'retire') current.retire();
        if (outcome === 'viewer') current.subject = 'replacement-viewer';
        if (outcome === 'csrf') current.csrfToken = 'replacement-credential';
        if (outcome === 'expiry') clock = Date.parse(capture.status.expiresAt);
        if (outcome === 'stale')
          return {
            kind: 'page',
            page: { exportId: capture.status.exportId, state: 'stale', records: [], next: null, manifest: null },
          };
        return { kind: 'unavailable' };
      },
    };
    journey = createExportJourney({ port, visit: current, now: () => clock });
    const snap = await journey.capture();
    expect(snap.records).toBe(0);
    expect(snap.cost.retainedBytes).toBe(0);
    expect(snap.hasArtifact).toBe(false);
  }
});

test('fixed expiry and viewer retirement discard late private pages', async () => {
  const records = [recordOf(4)];
  const deadline = 900_000;
  let clock = deadline - 1;
  const status = coverage({
    capturedAt: new Date(0).toISOString(),
    expiresAt: new Date(deadline).toISOString(),
  });
  const finalManifest = {
    ...manifest(records),
    capturedAt: status.capturedAt,
    expiresAt: status.expiresAt,
  };
  const expiringPort: ExportPort = {
    async create() {
      return { kind: 'status', status };
    },
    async status() {
      return { kind: 'status', status };
    },
    async page() {
      clock = deadline;
      return { kind: 'page', page: pageOf(records, { state: 'ready', manifest: finalManifest }) };
    },
    async cancel() {
      return { kind: 'cancelled', status: coverage({ state: 'cancelled', first: null }) };
    },
  };
  const expired = await createExportJourney({ port: expiringPort, visit: visit(), now: () => clock }).capture();
  expect(expired.stage).toBe('expired');
  expect(expired.hasArtifact).toBe(false);

  let finishPage!: (result: Awaited<ReturnType<ExportPort['page']>>) => void;
  const latePage = new Promise<Awaited<ReturnType<ExportPort['page']>>>((resolve) => {
    finishPage = resolve;
  });
  const pendingPort: ExportPort = {
    async create() {
      return { kind: 'status', status: coverage() };
    },
    async status() {
      return { kind: 'status', status: coverage() };
    },
    async page() {
      return latePage;
    },
    async cancel() {
      return { kind: 'cancelled', status: coverage({ state: 'cancelled', first: null }) };
    },
  };
  const current = visit('alice', 'csrf-a');
  const journey = createExportJourney({ port: pendingPort, visit: current });
  const pending = journey.capture();
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  current.retire();
  finishPage({ kind: 'page', page: pageOf(records, { state: 'ready', manifest: manifest(records) }) });
  await pending;
  expect(journey.live()).toBe(false);
  expect(journey.snapshot().hasArtifact).toBe(false);
  expect(journey.snapshot().records).toBe(0);
});

test('uncertain create retries the original key; save retry keeps identical bytes', async () => {
  const pages = pagesFor(16, 0);
  const ready = recordingPort(pages, { failCreateOnce: true });
  const held: Uint8Array[] = [];
  let failSave = true;
  const journey = createExportJourney({
    port: ready.port,
    visit: visit(),
    deliver(file) {
      held.push(file.bytes);
      if (failSave) {
        failSave = false;
        return false;
      }
      return true;
    },
  });
  let snap = await journey.capture();
  expect(snap.notice?.kind).toBe('unknown');
  expect(ready.creates).toHaveLength(1);
  const key = ready.creates[0]!;
  snap = await journey.retryUnknown();
  expect(ready.creates).toEqual([key, key]);
  expect(snap.stage).toBe('ready');
  snap = await journey.download();
  expect(snap.stage).toBe('save-failed');
  snap = await journey.download();
  expect(snap.notice?.kind).toBe('saved');
  expect(held).toHaveLength(2);
  expect(held[0]).toEqual(held[1]);
  expect(ready.creates).toHaveLength(2);
});

test('pending local save admits one delivery and retries the exact artifact after false or throw', async () => {
  const ready = recordingPort(pagesFor(1));
  const attempts: Array<ReturnType<typeof Promise.withResolvers<boolean>>> = [];
  const bytes: Uint8Array[] = [];
  const reentries: Promise<unknown>[] = [];
  let journey!: ReturnType<typeof createExportJourney>;
  let reenteredFromChange = false;
  journey = createExportJourney({
    port: ready.port,
    visit: visit(),
    onChange(snapshot) {
      if (snapshot.busy && ['ready', 'empty', 'save-failed'].includes(snapshot.stage) && !reenteredFromChange) {
        reenteredFromChange = true;
        reentries.push(journey.download(), journey.replay());
      }
    },
    deliver(file) {
      bytes.push(file.bytes);
      const pending = Promise.withResolvers<boolean>();
      attempts.push(pending);
      if (attempts.length === 1) reentries.push(journey.download(), journey.replay());
      return pending.promise;
    },
  });
  const complete = await journey.capture();
  const key = complete.requestKey;
  const pages = [...ready.pageCursors];
  const delivery = journey.download();
  expect(journey.snapshot()).toMatchObject({ busy: true, hasArtifact: true });
  await Promise.all(reentries);
  expect(attempts).toHaveLength(1);
  expect(ready.statuses).toEqual([]);
  expect(ready.pageCursors).toEqual(pages);
  attempts[0]!.resolve(false);
  expect(await delivery).toMatchObject({ stage: 'save-failed', busy: false, hasArtifact: true });
  const retryAfterFalse = journey.download();
  attempts[1]!.reject(new Error('local save failed'));
  expect(await retryAfterFalse).toMatchObject({ stage: 'save-failed', busy: false, hasArtifact: true });
  const retryAfterThrow = journey.download();
  attempts[2]!.resolve(true);
  expect(await retryAfterThrow).toMatchObject({ stage: 'ready', busy: false, notice: { kind: 'saved' } });
  expect(bytes[0]).toBe(bytes[1]);
  expect(bytes[1]).toBe(bytes[2]);
  expect(journey.snapshot().requestKey).toBe(key);
  expect(ready.creates).toEqual([key]);
  expect(ready.statuses).toEqual([]);
  expect(ready.pageCursors).toEqual(pages);

  const mounted = recordingPort(pagesFor(1));
  const handoff = Promise.withResolvers<boolean>();
  let deliveries = 0;
  await mount(mounted.port, visit(), {
    deliver: () => {
      deliveries += 1;
      return handoff.promise;
    },
  });
  await click(m.library_export_capture());
  await waitFor(m.library_export_ready());
  await click(m.library_export_download());
  expect(button(m.library_export_download())?.disabled).toBe(true);
  expect(deliveries).toBe(1);
  await act(async () => handoff.resolve(true));
  await waitFor(m.library_export_downloaded());
  expect(button(m.library_export_again())?.disabled).toBe(false);
});

test('retired, replaced and expired visits discard pending delivery completion', async () => {
  for (const outcome of ['retire', 'viewer', 'csrf', 'expiry'] as const) {
    const ready = recordingPort(pagesFor(1));
    const current = visit();
    const pending = Promise.withResolvers<boolean>();
    let clock = Date.now();
    const journey = createExportJourney({
      port: ready.port,
      visit: current,
      now: () => clock,
      deliver: () => pending.promise,
    });
    expect((await journey.capture()).hasArtifact).toBe(true);
    const pages = [...ready.pageCursors];
    const delivery = journey.download();
    expect(journey.snapshot()).toMatchObject({ busy: true, hasArtifact: true });
    if (outcome === 'retire') current.retire();
    if (outcome === 'viewer') current.subject = 'replacement-viewer';
    if (outcome === 'csrf') current.csrfToken = 'replacement-credential';
    if (outcome === 'expiry') clock = Date.parse(expiresAt);
    pending.resolve(true);
    expect(await delivery).toMatchObject({
      stage: outcome === 'expiry' ? 'expired' : 'coverage',
      busy: false,
      notice: null,
      hasArtifact: false,
      cost: { retainedBytes: 0 },
    });
    expect(ready.creates).toHaveLength(1);
    expect(ready.statuses).toEqual([]);
    expect(ready.pageCursors).toEqual(pages);
  }
});

test('stale replay, cancellation, retirement and signed-out stay distinct', async () => {
  const ready = recordingPort(pagesFor(16, 0), { staleOnStatus: true });
  const journey = createExportJourney({ port: ready.port, visit: visit() });
  let snap = await journey.capture();
  expect(snap.hasArtifact).toBe(true);
  snap = await journey.replay();
  expect(snap.stage).toBe('stale');
  expect(snap.hasArtifact).toBe(false);

  const live = recordingPort(pagesFor(128, 1));
  let cancelling: ReturnType<typeof createExportJourney>;
  cancelling = createExportJourney({
    port: live.port,
    visit: visit(),
    onChange(current) {
      if (current.stage === 'capturing' && current.pages >= 1 && live.cancels.length === 0) void cancelling.cancel();
    },
  });
  snap = await cancelling.capture();
  expect(snap.stage).toBe('cancelled');
  expect(snap.hasArtifact).toBe(false);
  expect(live.cancels).toEqual([exportId]);

  const { port } = recordingPort(pagesFor(1, 0));
  await mount(port, visit('alice', 'csrf-a'));
  await click(m.library_export_capture());
  await waitFor(m.library_export_ready());
  await mount(port, visit('bob', 'csrf-b'));
  expect(host.textContent).toContain(m.library_export_capture());
  expect(host.textContent).not.toContain(m.library_export_ready());

  await mount(port, null);
  expect(host.textContent).toContain(m.library_export_sign_in());
});

test('growth at 16, 128 and 1,024 records stays linear in pages and bounded per page', async () => {
  for (const total of [16, 128, 1_024]) {
    const pages = pagesFor(total, 1);
    const { port, pageCursors } = recordingPort(pages);
    const held: Uint8Array[] = [];
    const journey = createExportJourney({
      port,
      visit: visit(),
      deliver(file) {
        held.push(file.bytes);
        return true;
      },
    });
    const snap = await journey.capture();
    expect(snap.hasArtifact).toBe(true);
    expect(snap.cost.maxPageRecords).toBeLessThanOrEqual(EXPORT_PAGE_ROWS);
    expect(snap.cost.pagesVisited).toBe(pages.length);
    expect(snap.cost.emptyPages).toBeGreaterThan(0);
    expect(snap.cost.recordsProcessed).toBe(total);
    expect(snap.cost.prefixCopies).toBe(0);
    expect(snap.cost.finalizeCount).toBe(1);
    expect(exportCallTotal(snap.cost)).toBe(
      expectedExportCalls({
        pages: snap.cost.pagesVisited,
        create: snap.cost.calls.create,
        status: snap.cost.calls.status,
        cancel: snap.cost.calls.cancel,
        retries: snap.cost.retries,
      }),
    );
    expect(pageCursors).toHaveLength(pages.length);
    expect(pageCursors.length).not.toBe(Math.ceil(total / EXPORT_PAGE_ROWS));
    await journey.download();
    await journey.download();
    expect(held).toHaveLength(2);
    expect(held[0]).toEqual(held[1]);
    expect(snap.cost.calls.create).toBe(1);
    const limited = recordingPort([pageOf([], { state: 'limit' })]);
    const rejected = createExportJourney({ port: limited.port, visit: visit() });
    const terminal = await rejected.capture();
    expect(terminal.stage).toBe('limit');
    expect(terminal.hasArtifact).toBe(false);
  }
});

test('mounted cancellation retries its uncertain command once and ignores late pages before and after acknowledgement', async () => {
  const fixture = recordingPort(pagesFor(32));
  const page = Promise.withResolvers<Awaited<ReturnType<ExportPort['page']>>>();
  let attempt = Promise.withResolvers<Awaited<ReturnType<ExportPort['cancel']>>>();
  const commands: ExportCommand[] = [];
  const port: ExportPort = {
    ...fixture.port,
    page: (command) => (fixture.pageCursors.length === 0 ? fixture.port.page(command) : page.promise),
    cancel(command) {
      commands.push(command);
      return attempt.promise;
    },
  };
  await mount(port);
  await keyboardClick(m.library_export_capture());
  await waitFor(m.library_export_progress({ records: 16, pages: 1 }));
  await keyboardClick(m.library_export_cancel());
  expect(host.textContent).toContain(m.library_export_cancelling());
  expect(document.activeElement).toBe(host.querySelector('h2'));
  const destination = host.querySelector<HTMLAnchorElement>('a[href$="/library/recover-archive"]')!;
  destination.focus();
  expect(button(m.library_export_cancel())).toBeUndefined();
  expect(commands).toHaveLength(1);
  await act(async () => attempt.resolve({ kind: 'unknown', command: commands[0]! }));
  await waitFor(m.library_export_cancel_uncertain());
  expect(document.activeElement).toBe(destination);
  expect(button(m.library_export_capture())).toBeUndefined();
  expect(button(m.library_export_download())).toBeUndefined();
  attempt = Promise.withResolvers();
  await keyboardClick(m.library_export_retry_command());
  expect(document.activeElement).toBe(host.querySelector('h2'));
  destination.focus();
  expect(commands).toHaveLength(2);
  expect(commands[1]).toBe(commands[0]);
  await act(async () => page.resolve({ kind: 'unknown', command: { kind: 'page', exportId, cursor: first } }));
  expect(host.textContent).toContain(m.library_export_cancelling());
  await act(async () => attempt.resolve({ kind: 'cancelled', status: coverage({ state: 'cancelled', first: null }) }));
  await waitFor(m.library_export_cancelled());
  expect(document.activeElement).toBe(destination);
  expect(button(m.library_export_download())).toBeUndefined();
  expect(fixture.creates).toHaveLength(1);
  await keyboardClick(m.library_export_restart());
  expect(document.activeElement).toBe(host.querySelector('h2'));
  expect(document.activeElement?.textContent).toBe(m.library_export_review_heading());
  expect(button(m.library_export_capture())).toBeDefined();
  expect(fixture.creates).toHaveLength(1);
});

test('in-flight cancel and retry coalesce; late final pages cannot restore cancelled or retired bytes', async () => {
  for (const retire of [false, true]) {
    const page = Promise.withResolvers<Awaited<ReturnType<ExportPort['page']>>>();
    let ack = Promise.withResolvers<Awaited<ReturnType<ExportPort['cancel']>>>();
    const fixture = recordingPort(pagesFor(1));
    const commands: ExportCommand[] = [];
    const current = visit();
    const journey = createExportJourney({
      visit: current,
      port: {
        ...fixture.port,
        page: () => page.promise,
        cancel(command) {
          commands.push(command);
          return ack.promise;
        },
      },
    });
    const capture = journey.capture();
    await settle();
    const cancelling = journey.cancel();
    const duplicate = journey.cancel();
    await settle();
    expect(commands).toHaveLength(1);
    expect(journey.snapshot()).toMatchObject({ stage: 'cancelling', records: 0, hasArtifact: false });
    ack.resolve({ kind: 'unknown', command: commands[0]! });
    await Promise.all([cancelling, duplicate]);
    const key = journey.snapshot().requestKey;
    expect(journey.restart().requestKey).toBe(key);
    await journey.replay();
    ack = Promise.withResolvers();
    const retry = journey.retryUnknown();
    const repeated = journey.retryUnknown();
    await settle();
    expect(commands).toHaveLength(2);
    expect(commands[1]).toBe(commands[0]);
    if (retire) current.csrfToken = 'replacement';
    ack.resolve({ kind: 'cancelled', status: coverage({ state: 'cancelled', first: null }) });
    await Promise.all([retry, repeated]);
    page.resolve({ kind: 'page', page: pagesFor(1)[0]! });
    await capture;
    expect(journey.snapshot()).toMatchObject({
      stage: retire ? 'coverage' : 'cancelled',
      records: 0,
      hasArtifact: false,
    });
    expect(journey.snapshot().cost.retainedBytes).toBe(0);
    expect(fixture.creates).toHaveLength(1);
    expect(fixture.statuses).toHaveLength(0);
  }
});

test('cancellation distinguishes native refusal and expiry; pending create cannot be abandoned', async () => {
  for (const kind of ['denied', 'unavailable', 'expired'] as const) {
    const fixture = recordingPort(pagesFor(1));
    const journey = createExportJourney({
      visit: visit(),
      port: {
        ...fixture.port,
        page: async (command) => ({ kind: 'unknown', command }),
        cancel: async () =>
          kind === 'expired' ? { kind: 'cancelled', status: coverage({ state: 'expired', first: null }) } : { kind },
      },
    });
    await journey.capture();
    expect((await journey.cancel()).stage).toBe(kind);
    expect(journey.snapshot().hasArtifact).toBe(false);
  }
  const created = Promise.withResolvers<Awaited<ReturnType<ExportPort['create']>>>();
  const fixture = recordingPort(pagesFor(1), { create: () => created.promise });
  const journey = createExportJourney({ port: fixture.port, visit: visit() });
  const capture = journey.capture();
  const key = journey.snapshot().requestKey;
  await journey.cancel();
  expect(journey.restart().requestKey).toBe(key);
  expect(fixture.cancels).toHaveLength(0);
  created.resolve({ kind: 'unknown', command: { kind: 'create', key } });
  await capture;
  await journey.capture();
  expect(journey.restart().requestKey).toBe(key);
  expect(fixture.creates).toEqual([key]);
  await journey.retryUnknown();
  expect(fixture.creates).toEqual([key, key]);
});

test('review and download keep all omission summaries visible with exact evidence available on inspection', async () => {
  const fixture = recordingPort(pagesFor(1));
  const files: ExportArtifact[] = [];
  await mount(fixture.port, visit(), {
    deliver: (file) => {
      files.push(file);
      return files.length > 1;
    },
  });
  expect(host.contains(document.activeElement)).toBe(false);
  const restore = host.querySelector('nav')!;
  expect(
    button(m.library_export_capture())!.compareDocumentPosition(restore) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  const coverageDetails = host.querySelector('details')!;
  expect(coverageDetails.open).toBe(false);
  expect(coverageDetails.querySelectorAll('ul:first-child > li')).toHaveLength(EXPORT_SECTIONS.length);
  await click(m.library_export_capture());
  await waitFor(m.library_export_ready());
  const download = button(m.library_export_download())!;
  const disclosures = [...host.querySelectorAll('details')];
  const inspection = disclosures.find(
    (detail) => detail.querySelector('summary')?.textContent === m.library_export_inspect_manifest(),
  )!;
  const rowPreview = disclosures.find(
    (detail) => detail.querySelector('summary')?.textContent === m.library_export_preview_rows(),
  )!;
  expect(inspection.open).toBe(false);
  expect(rowPreview.open).toBe(false);
  expect(rowPreview.querySelector('dl')).toBeNull();
  expect(download.closest('details')).toBeNull();
  expect(download.compareDocumentPosition(inspection) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(inspection.compareDocumentPosition(restore) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(inspection.querySelectorAll('section li')).toHaveLength(EXPORT_SECTIONS.length);
  const summaries = [...host.querySelectorAll('li')].filter((item) => !item.closest('details'));
  expect(summaries.map((item) => item.textContent)).toEqual(
    expect.arrayContaining([
      m.library_export_omission_trash(),
      m.library_export_omission_identifiers(),
      m.library_export_omission_imports(),
      m.library_export_omission_commerce(),
      m.library_export_omission_publication(),
      m.library_export_omission_reimport(),
    ]),
  );
  const omissionDetails = inspection.querySelector('dl')!;
  for (const [key, value] of Object.entries(omissions)) {
    const label = [...omissionDetails.querySelectorAll('dt')].find((item) => item.textContent === key);
    expect(label?.nextElementSibling?.textContent).toBe(value);
  }
  expect(host.textContent).toContain(m.library_export_restore_separate());
  await act(() => {
    rowPreview.open = true;
    rowPreview.dispatchEvent(new Event('toggle'));
  });
  expect(
    Object.fromEntries(
      [...rowPreview.querySelectorAll('dt')].map((field) => [
        field.textContent,
        JSON.parse(field.nextElementSibling!.textContent!),
      ]),
    ),
  ).toEqual(pagesFor(1)[0]!.records[0]);
  await act(() => {
    rowPreview.open = false;
    rowPreview.dispatchEvent(new Event('toggle'));
  });
  const cursors = [...fixture.pageCursors];
  await click(m.library_export_download());
  await waitFor(m.library_export_save_failed());
  const retry = button(m.library_export_retry_save())!;
  expect(retry.compareDocumentPosition(inspection) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  await click(m.library_export_retry_save());
  await waitFor(m.library_export_downloaded());
  expect(files).toHaveLength(2);
  expect(files[1]).toBe(files[0]);
  expect(files[1]!.bytes).toBe(files[0]!.bytes);
  expect(fixture.creates).toHaveLength(1);
  expect(fixture.statuses).toEqual([]);
  expect(fixture.pageCursors).toEqual(cursors);
});

test('keyboard capture orients once; late progress, completion and local save failure preserve moved focus', async () => {
  const fixture = recordingPort(pagesFor(1));
  const creation = Promise.withResolvers<Awaited<ReturnType<ExportPort['create']>>>();
  const page = Promise.withResolvers<Awaited<ReturnType<ExportPort['page']>>>();
  const save = Promise.withResolvers<boolean>();
  await mount({ ...fixture.port, create: () => creation.promise, page: () => page.promise }, visit(), {
    deliver: () => save.promise,
  });
  await keyboardClick(m.library_export_capture());
  const heading = host.querySelector('h2')!;
  expect(document.activeElement).toBe(heading);
  expect(heading.textContent).toBe(m.library_export_preparing());
  const elsewhere = host.querySelector<HTMLAnchorElement>('a[href$="/library/recover-progress"]')!;
  elsewhere.focus();
  await act(async () => creation.resolve({ kind: 'status', status: coverage() }));
  await waitFor(m.library_export_progress({ records: 0, pages: 0 }));
  expect(document.activeElement).toBe(elsewhere);
  await act(async () => page.resolve({ kind: 'page', page: pagesFor(1)[0]! }));
  await waitFor(m.library_export_ready());
  expect(document.activeElement).toBe(elsewhere);
  const status = host.querySelector('[role="status"]')!;
  expect(status.getAttribute('tabindex')).toBeNull();
  expect(status.getAttribute('aria-live')).toBe('polite');
  await keyboardClick(m.library_export_download());
  expect(document.activeElement).toBe(heading);
  elsewhere.focus();
  await act(async () => save.resolve(false));
  await waitFor(m.library_export_save_failed());
  expect(document.activeElement).toBe(elsewhere);
  expect(
    [...host.querySelectorAll('[role="status"]')].filter((status) => !status.closest('details:not([open])')),
  ).toHaveLength(1);
});

test('focus movement before the keyboard transition commits revokes its orientation intent', async () => {
  const fixture = recordingPort(pagesFor(1));
  const creation = Promise.withResolvers<Awaited<ReturnType<ExportPort['create']>>>();
  await mount({ ...fixture.port, create: () => creation.promise });
  const source = button(m.library_export_capture())!;
  const elsewhere = host.querySelector<HTMLAnchorElement>('a[href$="/library/recover-archive"]')!;
  await act(async () => {
    source.focus();
    source.dispatchEvent(new window.MouseEvent('click', { bubbles: true, detail: 0 }));
    elsewhere.focus();
  });
  expect(document.activeElement).toBe(elsewhere);
  await act(async () => creation.resolve({ kind: 'status', status: coverage() }));
  await waitFor(m.library_export_ready());
  expect(document.activeElement).toBe(elsewhere);
});

test('bytes-lost presentation offers original replay rather than download and retains its manifest identity', async () => {
  const fixture = recordingPort(pagesFor(1));
  const journey = createExportJourney({ port: fixture.port, visit: visit() });
  const complete = await journey.capture();
  const originalCursors = [...fixture.pageCursors];
  const actions: string[] = [];
  await mount(
    fixture.port,
    visit(),
    {},
    <ExportVisitView
      snapshot={{ ...complete, hasArtifact: false, notice: { kind: 'bytes-lost' } }}
      onAction={(_event, action) => {
        actions.push(action);
        if (action === 'replay') void journey.replay();
      }}
      onLeave={() => journey.retire()}
    />,
  );
  expect(button(m.library_export_download())).toBeUndefined();
  expect(host.textContent).toContain(m.library_export_bytes_lost());
  await click(m.library_export_replay());
  expect(actions).toEqual(['replay']);
  expect(journey.snapshot().exportId).toBe(complete.exportId);
  expect(journey.snapshot().requestKey).toBe(complete.requestKey);
  expect(fixture.creates).toHaveLength(1);
  expect(fixture.statuses).toEqual([complete.exportId!]);
  expect(fixture.pageCursors).toEqual([...originalCursors, ...originalCursors]);
});

test('restore navigation uses the router and keeps the completed original archive for the same owner', async () => {
  const fixture = recordingPort(pagesFor(1));
  const router = await mount(fixture.port);
  const blockers = spyOn(router.history, 'block');
  await click(m.library_export_capture());
  await waitFor(m.library_export_ready());
  const original = completedArchiveFor('alice')!;
  const originalText = new TextDecoder().decode(original.bytes);
  const destination = host.querySelector<HTMLAnchorElement>('a[href$="/library/recover-archive"]')!;
  const activation = new window.MouseEvent('click', { bubbles: true, cancelable: true, button: 0, detail: 1 });
  await act(async () => {
    destination.focus();
    destination.dispatchEvent(activation);
  });
  expect(activation.defaultPrevented).toBe(true);
  await waitFor(m.library_export_leave_completed(), document.body).catch((cause) => {
    throw new Error(
      `Export departure state: ${JSON.stringify({
        isServer: router.isServer,
        location: router.state.location.pathname,
        history: router.history.location.pathname,
        status: router.state.status,
        routes: router.state.matches.map((match) => match.routeId),
        blockerSubscriptions: blockers.mock.calls.length,
        stage: host.querySelector('[data-export-stage]')?.getAttribute('data-export-stage'),
        dialogs: document.querySelectorAll('[role="alertdialog"]').length,
      })}`,
      { cause },
    );
  });
  const leave = [...document.querySelectorAll('button')].find((item) => item.textContent === m.library_export_leave())!;
  await act(async () => {
    leave.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
  });
  await settle();
  expect(router.state.location.pathname).toBe('/library/recover-archive');
  expect(host.textContent).toContain(m.library_archive_title());
  expect(host.querySelector('[data-export-stage]')).toBeNull();
  expect(completedArchiveFor('alice')).toBe(original);
  expect(new TextDecoder().decode(original.bytes)).toBe(originalText);
  expect(fixture.creates).toHaveLength(1);
});
