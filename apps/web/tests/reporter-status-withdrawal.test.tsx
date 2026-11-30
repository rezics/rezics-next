import { afterAll, expect, mock, test } from 'bun:test';
import { dirname } from 'node:path';
import type { ReporterStatus } from '../src/moderation/reporter-status-model';
import type { ReporterStatusReader } from '../src/moderation/reporter-status-read-model';
import type { ReporterWithdrawalResult } from '../src/moderation/reporter-withdrawal';

const { Window } = await import(
  Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
);

const report: ReporterStatus = {
  id: '01a17a3b-0884-721b-91ef-d7ffd7bb58f3',
  target: { kind: 'post', id: '22222222-2222-8222-8222-123422222222' },
  revisionId: '33333333-3333-8333-8333-123433333333',
  reason: 'spam',
  evidence: 'The original evidence I submitted.',
  reporterId: '44444444-4444-8444-8444-123444444444',
  createdAt: '2026-10-30T10:00:00.000Z',
  resolvedAt: null,
  outcome: null,
  targetAvailability: 'unavailable',
};

const window = new Window({ url: `https://site.test/en/moderation/reports/${report.id}` });
// Base UI selects its portal layout effect at module evaluation time.
const globals = {
  window,
  document: window.document,
  navigator: window.navigator,
  HTMLElement: window.HTMLElement,
  HTMLButtonElement: window.HTMLButtonElement,
  Element: window.Element,
  Node: window.Node,
  Document: window.Document,
  DocumentFragment: window.DocumentFragment,
  MutationObserver: window.MutationObserver,
  ResizeObserver: window.ResizeObserver,
  getComputedStyle: window.getComputedStyle.bind(window),
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  IS_REACT_ACT_ENVIRONMENT: true,
};
const saved = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
for (const [key, value] of Object.entries(globals))
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
afterAll(async () => {
  await window.happyDOM.close();
  for (const [key, descriptor] of saved) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

const start = await import('../.storybook/react-start');
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);

const { act } = await import('react');
const { createRoot } = await import('react-dom/client');
const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
const { createKernelClient } = await import('@rezics/client');
const { m } = await import('../src/paraglide/messages.js');
const { prepareReporterStatusRead } = await import('../src/moderation/reporter-status-read-model');
const { browserObservation } = await import('../src/session/observation');
const reader = await import('../src/moderation/reporter-status-read');
const withdrawal = await import('../src/moderation/reporter-withdrawal');

test('withdrawal confirms explicitly, keeps a replay key and reconciles refusal and success in place', async () => {
  const viewer = { subject: report.reporterId, csrfToken: 'reporter-session' };
  const cache = new QueryClient();
  cache.setQueryData(['session'], { state: 'signed-in', ...viewer });
  const stopShell = browserObservation(cache).subscribeCache(() => {});
  let nextReport = report;
  let nativeSource = 'native-pending';
  let gate: Promise<void> | undefined;
  let release: (() => void) | undefined;
  let commandResult: ReporterWithdrawalResult = 'retry';
  const calls: Array<{ id: string; subject: string; idempotencyKey: string }> = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: (async () => {
      await gate;
      return Response.json({ report: nextReport }, { headers: { 'rezics-session-token': nativeSource } });
    }) as typeof fetch,
  });
  const read: ReporterStatusReader = ({ id, generation }) =>
    reader.loadPrivateReporterStatus(client, id, generation, 'Bearer reporter', viewer);
  const originalRead = reader.readReporterStatus;
  const originalWithdrawal = withdrawal.withdrawReporterStatus;
  mock.module('../src/moderation/reporter-status-read', () => ({
    ...reader,
    readReporterStatus: ({ data }: { data: Parameters<ReporterStatusReader>[0] }) => read(data),
  }));
  mock.module('../src/moderation/reporter-withdrawal', () => ({
    ...withdrawal,
    withdrawReporterStatus: async ({ data }: { data: (typeof calls)[number] }) => {
      calls.push(data);
      return commandResult;
    },
  }));
  const { ReporterStatusCurrent } = await import('../src/moderation/reporter-status-view');
  const host = document.createElement('main');
  document.body.append(host);
  const root = createRoot(host);
  const settle = (action?: () => void) =>
    act(async () => {
      action?.();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  const button = (container: ParentNode, label: string) => {
    const element = [...container.querySelectorAll('button')].find((node) => node.textContent?.trim() === label);
    if (!element) throw new Error(`Missing button: ${label}`);
    return element;
  };
  const confirm = async () => {
    const label = m.reporter_status_withdraw();
    const before = calls.length;
    await settle(() => button(host, label).click());
    const dialog = document.querySelector('[role="alertdialog"]');
    if (!dialog) throw new Error('Missing withdrawal confirmation');
    expect(dialog.textContent).toContain(m.reporter_status_withdraw_confirm());
    expect(calls).toHaveLength(before);
    await settle(() => button(dialog, label).click());
  };
  try {
    const initial = await prepareReporterStatusRead(cache, report.id, read);
    await settle(() =>
      root.render(
        <QueryClientProvider client={cache}>
          <ReporterStatusCurrent initial={initial} />
        </QueryClientProvider>,
      ),
    );

    await confirm();
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(m.reporter_status_withdraw_unavailable());

    commandResult = 'revalidate';
    nativeSource = 'native-after-refusal';
    gate = new Promise((resolve) => {
      release = resolve;
    });
    await confirm();
    expect(host.textContent).toContain(m.reporter_status_read_loading());
    expect(host.textContent).not.toContain(report.evidence!);
    await settle(() => release?.());
    gate = undefined;
    expect(host.textContent).toContain(m.reporter_status_pending());
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(m.reporter_status_withdraw_unavailable());
    expect(host.textContent).toContain(report.evidence!);

    nativeSource = 'native-after-withdrawal';
    nextReport = { ...report, outcome: 'withdrawn', resolvedAt: '2026-10-31T10:00:00.000Z' };
    await confirm();
    expect(host.textContent).toContain(m.reporter_status_withdrawn());
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(host.textContent).toContain(report.evidence!);
    expect(calls).toEqual(
      Array(3).fill({ id: report.id, subject: viewer.subject, idempotencyKey: expect.any(String) }),
    );
    expect(new Set(calls.map(({ idempotencyKey }) => idempotencyKey)).size).toBe(1);
  } finally {
    release?.();
    await act(async () => root.unmount());
    host.remove();
    stopShell();
    cache.clear();
    mock.module('../src/moderation/reporter-status-read', () => ({ ...reader, readReporterStatus: originalRead }));
    mock.module('../src/moderation/reporter-withdrawal', () => ({
      ...withdrawal,
      withdrawReporterStatus: originalWithdrawal,
    }));
  }
});
