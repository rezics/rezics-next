import { expect, mock, test } from 'bun:test';
import { dirname } from 'node:path';
import type { WorkbenchNativeSource } from '../src/moderation/workbench-queue/read';

mock.module('cloudflare:workers', () => ({ env: {} }));

const { Window } = await import(
  Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
);
const window = new Window({ url: 'https://site.test/en/moderation/workbench' });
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
const { m } = await import('../src/paraglide/messages.js');
const { isSignedInPath } = await import('../src/session/guard');
const { workbenchCaseHref, workbenchSearch } = await import('../src/moderation/workbench-queue/scope');
const { readWorkbench } = await import('../src/moderation/workbench-queue/read');
const { WorkbenchView, WorkbenchPreparing } = await import('../src/moderation/workbench-queue/view');

const reportId = '0192f3a0-6c1e-7b2a-9d4e-000000000401';
const appealId = '0192f3a0-6c1e-7b2a-9d4e-000000000501';
const boardId = 'board-club';
const report = {
  id: reportId,
  target: { kind: 'post' as const, id: 'post-1' },
  revisionId: null,
  reason: 'other',
  evidence: 'Private evidence for the moderator list.',
  createdAt: '2026-10-28T10:00:00.000Z',
  outcome: null,
  resolvedAt: null,
};
const appeal = {
  id: appealId,
  decisionId: 'decision-1',
  appellantId: 'author-1',
  statement: 'Please restore the post.',
  createdAt: '2026-10-29T10:00:00.000Z',
  decision: { statement: 'Taken down', target: { kind: 'post' as const, id: 'post-1' } },
  canResolve: true,
};

function source(overrides: Partial<WorkbenchNativeSource> = {}): WorkbenchNativeSource & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    async realms() {
      calls.push('realms');
      return { items: [{ id: 'realm-1', title: 'Writers' }], next: null };
    },
    async boards() {
      calls.push('boards');
      return { items: [{ id: boardId, title: 'Club' }], next: null };
    },
    async boardReports(_id, cursor, selection) {
      calls.push(`boardReports:${selection.status}:${cursor ?? ''}`);
      return { reports: [report], next: cursor ? null : 'native-report-cursor' };
    },
    async boardAppeals(_id, cursor) {
      calls.push(`boardAppeals:${cursor ?? ''}`);
      return { appeals: [appeal], next: null };
    },
    async catalogueReports() {
      calls.push('catalogue');
      throw new Error('catalogue must not run for a board queue');
    },
    ...overrides,
  };
}

const ready = {
  state: 'ready' as const,
  realms: [] as [],
  realmsNext: null,
  boards: [] as [],
  boardsNext: null,
  cases: [] as [],
  next: null,
};

async function mount(node: React.ReactNode) {
  const host = document.createElement('main');
  document.body.replaceChildren(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(node);
  });
  return host;
}

test('workbench is a signed-in route and keeps catalogue off a board scope', () => {
  expect(isSignedInPath('/en/moderation/workbench')).toBe(true);
  const board = workbenchSearch({ place: boardId, realm: 'realm-1', queue: 'reports', scope: 'catalogue' });
  expect(board.scope).toBe('catalogue');
  expect(board.place).toBeUndefined();
  expect(workbenchSearch({ place: boardId, queue: 'resolved' }).status).toBe('resolved');
  expect(workbenchSearch({ place: boardId, queue: 'reports' }).status).toBe('pending');
  expect(
    workbenchCaseHref({ kind: 'report', id: reportId }, workbenchSearch({ place: boardId, queue: 'reports' })),
  ).toContain(`/moderation/cases/${reportId}`);
  expect(
    workbenchCaseHref({ kind: 'appeal', id: appealId }, workbenchSearch({ place: boardId, queue: 'appeals' })),
  ).toContain(`case=${appealId}`);
  expect(workbenchCaseHref({ kind: 'report', id: reportId }, workbenchSearch({ scope: 'catalogue' }))).toBe(
    `/moderation/catalogue?reportId=${reportId}`,
  );
});

test('catalogue row links send only their own exact report ID to the localized case page', async () => {
  const anotherReportId = '0192f3a0-6c1e-7b2a-9d4e-000000000402';
  const search = workbenchSearch({
    scope: 'catalogue',
    queue: 'resolved',
    cursor: 'workbench-frontier+/2',
    directory: true,
    directoryCursor: 'discovery-frontier',
  });
  const resolved = { ...report, outcome: 'dismissed' as const, resolvedAt: '2026-10-28T11:00:00.000Z' };
  const native = source({
    async catalogueReports() {
      return {
        reports: [
          { ...resolved, target: { kind: 'subject', id: 'subject-1' } },
          { ...resolved, id: anotherReportId, target: { kind: 'subject', id: 'subject-2' } },
        ],
        next: 'next-workbench-frontier',
      };
    },
  });
  const page = await readWorkbench(native, search);
  const openings: { id: string; href: string }[] = [];
  const loaded = await mount(
    <WorkbenchView page={page} onSearch={() => undefined} onOpenCase={({ id }, href) => openings.push({ id, href })} />,
  );

  for (const id of [reportId, anotherReportId]) {
    const link = [...loaded.querySelectorAll('a')].find(
      (candidate) => candidate.getAttribute('aria-label') === m.moderation_workbench_open_case({ id }),
    );
    expect(link?.getAttribute('href')).toBe(`/en/moderation/catalogue?reportId=${id}`);
    await act(async () => link?.click());
  }
  expect(openings).toEqual([
    { id: reportId, href: `/en/moderation/catalogue?reportId=${reportId}` },
    { id: anotherReportId, href: `/en/moderation/catalogue?reportId=${anotherReportId}` },
  ]);
  expect(workbenchCaseHref({ kind: 'report', id: 'report+/2?#' }, search)).toBe(
    '/moderation/catalogue?reportId=report%2B%2F2%3F%23',
  );
  expect(workbenchCaseHref({ kind: 'appeal', id: appealId }, search)).toBe('/moderation/catalogue');
});

test('board queues stay distinct, continue with the native cursor, and never call catalogue', async () => {
  const native = source();
  const reports = await readWorkbench(native, workbenchSearch({ place: boardId, queue: 'reports' }));
  expect(reports.cases.map((item) => item.id)).toEqual([reportId]);
  expect(reports.cases[0]?.evidence).toBe(report.evidence);
  expect(reports.next).toBe('native-report-cursor');
  const continued = await readWorkbench(
    native,
    workbenchSearch({ place: boardId, queue: 'reports', cursor: 'native-report-cursor' }),
  );
  expect(native.calls.filter((call) => call.startsWith('boardReports'))).toEqual([
    'boardReports:pending:',
    'boardReports:pending:native-report-cursor',
  ]);
  expect(continued.next).toBeNull();
  const appeals = await readWorkbench(native, workbenchSearch({ place: boardId, queue: 'appeals' }));
  expect(appeals.cases.map((item) => [item.kind, item.id])).toEqual([['appeal', appealId]]);
  expect(appeals.cases[0]?.evidence).toBeNull();
  const resolved = await readWorkbench(native, workbenchSearch({ place: boardId, queue: 'resolved' }));
  expect(native.calls).toContain('boardReports:resolved:');
  expect(resolved.cases[0]?.kind).toBe('report');
  expect(native.calls).not.toContain('catalogue');
});

test('catalogue denial stays denied without cases, and catalogue appeals do not invent a list', async () => {
  const denied = source({
    async catalogueReports() {
      const error = new Error('denied') as Error & { state: 'denied' };
      error.state = 'denied';
      throw error;
    },
  });
  await expect(readWorkbench(denied, workbenchSearch({ scope: 'catalogue', queue: 'reports' }))).rejects.toMatchObject({
    state: 'denied',
  });
  const idle = source({
    async catalogueReports() {
      throw new Error('catalogue appeals have no native list');
    },
  });
  const appeals = await readWorkbench(idle, workbenchSearch({ scope: 'catalogue', queue: 'appeals' }));
  expect(appeals.cases).toEqual([]);
  expect(idle.calls).not.toContain('catalogue');
  const host = await mount(<WorkbenchView page={appeals} onSearch={() => {}} onRetry={() => {}} />);
  expect(host.textContent).toContain(m.moderation_workbench_catalogue_appeals());
  expect(host.querySelector('[data-shell-context-navigation], [data-workbench-retry]')).toBeNull();
  expect(host.querySelector('a')?.textContent).toBe(m.moderation_directory_return());
});

test('the workbench view covers preparation, empty, denied, unavailable recovery and a case link', async () => {
  const searches: unknown[] = [];
  const retries: number[] = [];
  const moves: string[] = [];
  const search = workbenchSearch({ place: boardId, queue: 'reports' });
  const preparing = await mount(<WorkbenchPreparing />);
  expect(preparing.textContent).toContain(m.moderation_workbench_preparing());
  const empty = await mount(<WorkbenchView page={{ ...ready, search }} onSearch={(value) => searches.push(value)} />);
  expect(empty.textContent).toContain(m.moderation_workbench_empty());
  expect(empty.querySelector('h1')?.textContent).toBe(m.moderation_workbench_queue_reports());
  expect(empty.querySelector('[data-shell-context-navigation] [aria-current=page]')?.textContent).toBe(
    m.moderation_workbench_queue_reports(),
  );
  expect(empty.querySelector('aside, [role=tablist]')).toBeNull();
  expect(empty.querySelector('header a')?.getAttribute('href')).toBe('/en/realms/board-club');
  expect(empty.textContent).not.toContain(m.moderation_workbench_previous());
  const denied = await mount(
    <WorkbenchView page={{ ...ready, state: 'denied', search }} onSearch={(value) => searches.push(value)} />,
  );
  expect(denied.textContent).toContain(m.moderation_workbench_denied());
  expect(denied.textContent).not.toContain(report.evidence);
  expect(denied.querySelector('[data-shell-context-navigation], [role=combobox]')).toBeNull();
  const unavailable = await mount(
    <WorkbenchView
      page={{ ...ready, state: 'unavailable', search }}
      onSearch={(value) => searches.push(value)}
      onRetry={() => retries.push(1)}
    />,
  );
  expect(unavailable.textContent).toContain(m.moderation_workbench_unavailable());
  await act(async () => {
    unavailable.querySelector('button')?.click();
  });
  expect(retries).toEqual([1]);
  const loaded = await mount(
    <WorkbenchView
      page={{
        ...ready,
        search,
        cases: [
          {
            kind: 'report',
            id: reportId,
            createdAt: report.createdAt,
            outcome: null,
            reason: report.reason,
            evidence: report.evidence,
            statement: null,
            decisionId: null,
            target: report.target,
          },
        ],
        next: 'native-report-cursor',
      }}
      onSearch={(value) => searches.push(value)}
      onWindowMove={(move) => moves.push(move)}
    />,
  );
  const link = loaded.querySelector(`a[href*="/moderation/cases/${reportId}"]`);
  expect(link?.textContent).toBe(m.moderation_case_open());
  expect(link?.getAttribute('aria-label')).toContain(reportId);
  expect(loaded.textContent).toContain(report.evidence);
  await act(async () => {
    [...loaded.querySelectorAll('button')].find((button) => button.textContent === m.threads_next_page())?.click();
  });
  expect(moves).toEqual(['next']);
});

test('First returns empty cursor pages to the filtered queue and keeps the directory return', async () => {
  for (const queue of ['reports', 'resolved', 'appeals'] as const) {
    const first = workbenchSearch({
      ...(queue === 'appeals' ? { place: boardId, publicationKind: 'review' } : { scope: 'catalogue' }),
      queue,
      order: 'oldest',
      directory: true,
      directoryRealm: 'realm-1',
      directoryCursor: 'directory-page',
    });
    const searches: unknown[] = [];
    const next = queue === 'reports' ? 'more' : null;
    const host = await mount(
      <WorkbenchView
        page={{ ...ready, search: { ...first, cursor: 'later' }, next }}
        onSearch={(value) => searches.push(value)}
      />,
    );
    const button = (label: string) => [...host.querySelectorAll('button')].find((item) => item.textContent === label);
    expect(Boolean(button(m.threads_next_page()))).toBe(Boolean(next));
    await act(async () => {
      button(m.moderation_workbench_first())?.click();
    });
    expect(searches).toEqual([first]);
  }
});

test('Insights and task links enter the selected publication queue without carrying a sibling cursor', async () => {
  const search = workbenchSearch({
    place: boardId,
    tab: 'appeals',
    publicationKind: 'review',
    cursor: 'private-appeals',
    targetKind: 'post',
    order: 'oldest',
    directory: true,
    directoryCursor: 'original+/=',
    directoryRealm: 'source',
  });
  expect(search.queue).toBe('appeals');
  expect(workbenchSearch({ place: boardId, tab: 'appeals', queue: 'resolved' }).queue).toBe('resolved');
  expect(workbenchSearch({ scope: 'catalogue', tab: 'appeals' }).queue).toBe('reports');
  const native = source();
  const page = await readWorkbench(native, search);
  expect(native.calls).toEqual(['boardAppeals:private-appeals']);
  let current = true;
  const moves: unknown[] = [];
  const host = await mount(
    <WorkbenchView page={page} isCurrent={() => current} onSearch={(next) => moves.push(next)} />,
  );
  const navigation = host.querySelector('[data-shell-context-navigation]')!;
  const link = (label: string) =>
    [...navigation.querySelectorAll('a')].find((element) => element.textContent === label)!;
  expect(navigation.querySelectorAll('[aria-current=page]')).toHaveLength(1);
  expect(link(m.moderation_workbench_queue_appeals()).getAttribute('aria-current')).toBe('page');
  expect(host.querySelector('h1')?.textContent).toBe(m.moderation_workbench_queue_appeals());
  expect(host.querySelector('[role=combobox]')).toBeNull();
  expect(link(m.moderation_signals_title()).getAttribute('href')).toBe(
    '/en/moderation/publication-signals/board-club?publicationKind=review',
  );
  const back = new URL(link(m.moderation_directory_return()).href);
  expect(back.searchParams.get('realm')).toBe('source');
  expect(back.searchParams.get('directoryCursor')).toBe('original+/=');
  expect(back.searchParams.has('place')).toBe(false);
  const history = new URL(link(m.moderation_workbench_history()).href);
  expect(history.searchParams.get('cursor')).toBe('private-appeals');
  expect(history.searchParams.get('history')).toBe('true');
  const reports = link(m.moderation_workbench_queue_reports());
  const next = Object.fromEntries(new URL(reports.href).searchParams);
  expect(next).toMatchObject({
    place: boardId,
    queue: 'reports',
    publicationKind: 'review',
    order: 'oldest',
    targetKind: 'post',
    directoryCursor: 'original+/=',
  });
  expect(next).not.toHaveProperty('cursor');
  await act(async () => reports.click());
  expect(moves).toEqual([workbenchSearch(next)]);
  current = false;
  await act(async () => reports.click());
  expect(moves).toHaveLength(1);
});

test('Realm and catalogue reports offer only their own tasks', async () => {
  for (const search of [
    workbenchSearch({ scope: 'realm', container: 'realm-one' }),
    workbenchSearch({ scope: 'catalogue' }),
  ]) {
    const host = await mount(<WorkbenchView page={{ ...ready, search }} onSearch={() => {}} />);
    const rail = host.querySelector('[data-shell-context-navigation]')!;
    expect(rail.textContent).toContain(m.moderation_workbench_queue_resolved());
    for (const label of [
      m.moderation_workbench_queue_appeals(),
      m.moderation_workbench_history(),
      m.moderation_signals_title(),
    ])
      expect(rail.textContent).not.toContain(label);
    expect(Boolean(rail.querySelector('a[href*="targetKind=account"]'))).toBe(search.scope === 'catalogue');
  }
});
