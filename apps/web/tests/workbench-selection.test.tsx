import { afterAll, afterEach, expect, mock, test } from 'bun:test';
import { dirname } from 'node:path';
import type { Report } from '../src/moderation/reports-read';
import { m } from '../src/paraglide/messages.js';

mock.module('cloudflare:workers', () => ({ env: {} }));

const { Window } = await import(
  Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
);
const window = new Window({ url: 'https://site.test/en/moderation/workbench' });
const globals = {
  window,
  document: window.document,
  navigator: window.navigator,
  HTMLElement: window.HTMLElement,
  Element: window.Element,
  Node: window.Node,
  MutationObserver: window.MutationObserver,
  getComputedStyle: window.getComputedStyle.bind(window),
  IS_REACT_ACT_ENVIRONMENT: true,
};
const saved = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
for (const [key, value] of Object.entries(globals))
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });

const React = await import('react');
const { act } = React;
const { createRoot } = await import('react-dom/client');
const { workbenchSearch } = await import('../src/moderation/workbench-queue/scope');
const { readWorkbench } = await import('../src/moderation/workbench-queue/read');
const { createWorkbenchSelection, WorkbenchSelection } =
  await import('../src/moderation/workbench-selection');
const { WorkbenchView } = await import('../src/moderation/workbench-queue/view');
const { getLocale, setLocale } = await import('../src/paraglide/runtime.js');

const pending = (id: string, extra: Partial<Report> = {}): Report => ({
  id,
  target: { kind: 'post', id: `post-${id}` },
  revisionId: `revision-${id}`,
  reason: 'spam',
  evidence: null,
  createdAt: '2026-10-01T09:30:00.000Z',
  outcome: null,
  resolvedAt: null,
  ...extra,
});

const place = 'reading-club';
const search = workbenchSearch({ place, queue: 'reports' });
let root: ReturnType<typeof createRoot> | undefined;
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
});
afterAll(async () => {
  mock.restore();
  await window.happyDOM.close();
  for (const [key, descriptor] of saved) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

async function mount(node: React.ReactNode) {
  const host = document.createElement('main');
  document.body.replaceChildren(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(node);
  });
  return host;
}

test('selection keeps original revision fields and excludes appeals, resolved cases and catalogue', async () => {
  const reports = [
    pending('r1'),
    pending('r2', { outcome: 'dismissed', resolvedAt: '2026-10-02T00:00:00.000Z' }),
    ...Array.from({ length: 21 }, (_, index) => pending(`extra-${index}`)),
  ];
  const page = await readWorkbench(
    {
      async boardReports() {
        return { reports: reports.slice(0, 20), next: 'more' };
      },
      async boardAppeals() {
        return { appeals: [], next: null };
      },
      async catalogueReports() {
        return {
          reports: [{ ...pending('cat'), target: { kind: 'subject' as const, id: 'subject-1' } }],
          next: null,
        };
      },
    },
    search,
  );
  expect(page.reports[0]?.revisionId).toBe('revision-r1');
  expect(page.reports[1]?.resolvedAt).toBe('2026-10-02T00:00:00.000Z');
  const selection = createWorkbenchSelection(page.reports, search, () => true);
  selection.selectLoaded();
  expect(selection.getSnapshot().selected).toEqual([
    'r1',
    ...Array.from({ length: 18 }, (_, index) => `extra-${index}`),
  ]);
  await selection.confirm(async () => ({ ok: true }));
  expect(selection.getSnapshot().items).toEqual([]);
  selection.review();
  await selection.confirm(async () => ({ ok: true }));
  expect(selection.getSnapshot().items[1]).toEqual({ reportId: 'extra-0', position: 3, state: 'dismissed' });
  for (const address of [
    { place, queue: 'appeals' },
    { place, queue: 'resolved' },
    { place, history: true },
    { scope: 'catalogue', queue: 'reports' },
    { scope: 'realm', container: place },
  ]) {
    const excluded = createWorkbenchSelection(page.reports, workbenchSearch(address), () => true);
    excluded.selectLoaded();
    expect(excluded.getSnapshot().selected).toEqual([]);
  }
});

test('ambiguous report IDs cannot be dismissed twice', () => {
  const selection = createWorkbenchSelection([pending('same'), pending('other'), pending('same')], search, () => true);
  selection.toggle('same');
  expect(selection.getSnapshot().selected).toEqual([]);
  selection.selectLoaded();
  expect(selection.getSnapshot().selected).toEqual(['other']);
});

test('review identifies the place and selected reports and keeps the original sender on exact retry', async () => {
  const reports = [pending('r1'), pending('r2'), pending('r3')];
  let current = true;
  const commands: unknown[] = [];
  const controller = createWorkbenchSelection(reports, search, () => current);
  controller.toggle('r2');
  controller.toggle('r1');
  controller.review();
  const host = await mount(
    <WorkbenchSelection
      controller={controller}
      boardId={place}
      onAction={async (command) => {
        commands.push(command);
        if (command.reportId === 'r1') return { ok: true };
        return { ok: false, state: 'conflict' };
      }}
    />,
  );
  const review = host.querySelector<HTMLElement>('[role="group"]')!;
  expect(review.textContent).toContain(m.moderation_workbench_selection_identity({ board: place, reports: 'r1, r2' }));
  const confirm = [...review.querySelectorAll('button')].find(
    (button) => button.textContent === m.moderation_bulk_confirm({ count: 2 }),
  )!;
  await act(async () => confirm.click());
  const snapshot = controller.getSnapshot();
  expect(snapshot.items.map((item) => [item.reportId, item.state])).toEqual([
    ['r1', 'dismissed'],
    ['r2', 'conflict'],
  ]);
  expect(commands).toHaveLength(2);
  const retry = createWorkbenchSelection(reports, search, () => current);
  retry.toggle('r1');
  retry.toggle('r2');
  retry.review();
  const keys: string[] = [];
  await retry.confirm(async (command) => {
    keys.push(command.idempotencyKey);
    return keys.length === 2 ? { ok: false, state: 'uncertain' } : { ok: true };
  });
  expect(retry.getSnapshot().items.map((item) => item.state)).toEqual(['dismissed', 'uncertain']);
  await retry.retry('r2', async () => {
    throw new Error('The replacement sender must never dispatch the original command');
  });
  expect(keys).toHaveLength(3);
  expect(keys[2]).toBe(keys[1]);
  expect(keys[1]).not.toBe(keys[0]);
  expect(retry.getSnapshot().items.map((item) => item.state)).toEqual(['dismissed', 'dismissed']);
  current = false;
  const retired = createWorkbenchSelection(reports, search, () => current);
  retired.selectLoaded();
  expect(retired.getSnapshot().selected).toEqual([]);
});

test('replacing the workbench reading retires selection, and locales keep interpolation', async () => {
  const reports = [pending('r1')];
  const controller = createWorkbenchSelection(reports, search, () => true);
  controller.selectLoaded();
  const host = await mount(
    <WorkbenchView
      page={{
        state: 'ready',
        search,
        realms: [],
        realmsNext: null,
        boards: [],
        boardsNext: null,
        cases: [
          {
            kind: 'report',
            id: 'r1',
            createdAt: '2026-10-01T09:30:00.000Z',
            outcome: null,
            reason: 'spam',
            evidence: null,
            statement: null,
            decisionId: null,
            target: { kind: 'post', id: 'post-r1' },
          },
        ],
        reports,
        next: null,
      }}
      onSearch={() => {}}
      selection={controller}
      onAction={async () => ({ ok: true })}
    />,
  );
  expect(host.querySelector('a[href*="/moderation/cases/r1"]')).toBeTruthy();
  expect(host.textContent).toContain(m.moderation_bulk_select_report({ number: 1 }));
  await act(async () => controller.retire());
  expect(controller.selectable('r1')).toBe(false);
  const locale = getLocale();
  try {
    for (const next of ['en', 'de', 'es', 'fr', 'ja', 'ko', 'zh-Hans', 'zh-Hant'] as const) {
      await setLocale(next, { reload: false });
      const text = m.moderation_workbench_selection_identity({ board: place, reports: 'r1' });
      expect(text).toContain(place);
      expect(text).toContain('r1');
    }
  } finally {
    await setLocale(locale, { reload: false });
  }
});
