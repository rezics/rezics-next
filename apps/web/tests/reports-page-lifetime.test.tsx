import { installLayoutGlobals } from './support/dom-globals.ts';
import { afterAll, afterEach, beforeEach, expect, mock, test } from 'bun:test';
import { act, type ReactNode } from 'react';
import userEvent from '@testing-library/user-event';
import { createKernelClient } from '@rezics/client';
import { fromPlainText } from '@rezics/document';
import * as start from '../.storybook/react-start';
import thread from '../src/kernel/recorded/thread.json';
import type { Report } from '../src/moderation/reports-read';
import type { ReportActionInput } from '../src/moderation/actions';

const { Window } = await import('happy-dom');
const window = new Window({ url: 'https://site.test/en/moderation/workbench' });
const restoreDomGlobals = installLayoutGlobals(window, {
  location: window.location,
  HTMLButtonElement: window.HTMLButtonElement,
  HTMLFormElement: window.HTMLFormElement,
  KeyboardEvent: window.KeyboardEvent,
  matchMedia: window.matchMedia.bind(window),
});
const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
const session = { state: 'signed-in', subject: id(1), csrfToken: 'original-session' };
const authorization = 'Bearer original-reader';
const place = id(10);
const post = {
  ...thread.thread.firstPost,
  mediaIds: [],
  body: fromPlainText('Private current native body', 'blocks'),
};
const revision = { ...post, revisionId: id(41), body: fromPlainText('Private exact reported body', 'blocks') };
const report = (n: number): Report => ({
  id: id(100 + n),
  target: { kind: 'post', id: post.id },
  revisionId: revision.revisionId,
  reason: 'spam',
  evidence: 'Private submitted evidence',
  createdAt: '2026-10-28T12:00:00.000Z',
  outcome: null,
  resolvedAt: null,
});
const reports = [report(1), report(2), report(3)];
const queuePath = `/v1/publication-places/${place}/reports`;
const reads: Request[] = [];
const writes: Request[] = [];
let failure: 403 | 409 | 503 | undefined;
let currentState: 'available' | 'withheld' = 'available';
let pending: ReturnType<typeof Promise.withResolvers<Response>> | undefined;
const native = createKernelClient('https://kernel.test', {
  fetch: (async (url, init) => {
    const request = new Request(url, init);
    const path = new URL(request.url).pathname;
    if (request.method === 'POST') {
      writes.push(request);
      if (pending) return pending.promise;
      return Response.json({ securityRevision: '1' });
    }
    reads.push(request);
    if (path === queuePath) {
      if (failure) return Response.json({ code: failure === 409 ? 'stale_cursor' : 'error' }, { status: failure });
      return Response.json({ reports, next: 'later-page' });
    }
    if (path === `/v1/reports/${reports[0]!.id}`)
      return Response.json({
        report: reports[0],
        inspection: {
          reportedRevision: { state: 'available', value: revision, destination: null },
          currentTarget: {
            state: currentState,
            value: currentState === 'available' ? post : null,
            destination: currentState === 'available' ? { placeId: place, threadId: post.threadId } : null,
          },
          viewer: { canDismiss: true, canTakeDown: currentState === 'available' },
        },
      });
    throw new Error(`Unexpected native read: ${request.url}`);
  }) as typeof fetch,
});
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));
const { createRoot } = await import('react-dom/client');
const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
const { sessionQuery } = await import('../src/session/query');
const { sendModerationReportAction } = await import('../src/moderation/actions');
const { privateReaderFingerprint } = await import('../src/moderation/private-reader-origin');
const { readModerationReportPage, prepareModerationReportRead } = await import('../src/moderation/reports-read');
const { WorkbenchPage } = await import('../src/moderation/workbench-queue/page');
const { workbenchSearch, prepareWorkbenchRead, readWorkbenchPage } =
  await import('../src/moderation/workbench-queue/read');
const { WorkbenchCasePage } = await import('../src/moderation/workbench-case');
const { parseWorkbenchCaseSearch, workbenchCaseInput } = await import('../src/moderation/workbench-case/read-model');
const { m } = await import('../src/paraglide/messages.js');
const origin = { subject: session.subject, csrfFingerprint: await privateReaderFingerprint(session.csrfToken) };
const search = workbenchSearch({ place, cursor: 'original/+cursor', targetKind: 'post', order: 'oldest' });
const host = document.body.appendChild(document.createElement('main'));
let root: ReturnType<typeof createRoot>;
let client: InstanceType<typeof QueryClient>;
const refresh = mock(async () => {});
const retry = mock(() => {});
const navigate = mock((_next: typeof search) => {});
const actOnReport = (input: ReportActionInput) => sendModerationReportAction(native, input, authorization);

beforeEach(() => {
  reads.length = writes.length = 0;
  pending = undefined;
  failure = undefined;
  currentState = 'available';
  refresh.mockClear();
  retry.mockClear();
  navigate.mockClear();
  client = new QueryClient();
  client.setQueryData(sessionQuery.queryKey, session);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  client.clear();
});
afterAll(async () => {
  await window.happyDOM.close();
  restoreDomGlobals();
  mock.restore();
});

const mount = (view: ReactNode) =>
  act(async () => root.render(<QueryClientProvider client={client}>{view}</QueryClientProvider>));
const prepareQueue = () =>
  prepareWorkbenchRead(
    client,
    search,
    (query, signal) => readWorkbenchPage(native, query, authorization, origin, signal),
    new AbortController().signal,
  );
function showQueue(page: Awaited<ReturnType<typeof prepareQueue>>, scope = search) {
  return mount(
    <WorkbenchPage
      page={page}
      search={scope}
      onSearch={navigate}
      onRetry={retry}
      onAction={actOnReport}
      onRefresh={refresh}
    />,
  );
}
function button(label: string) {
  const found = [...host.querySelectorAll('button')].find((node) => node.textContent?.trim() === label);
  expect(found).toBeDefined();
  return found!;
}
const click = (label: string) => act(async () => button(label).click());
async function reviewLoaded() {
  await click(m.moderation_bulk_select_loaded());
  await click(m.moderation_bulk_review());
  return button(m.moderation_bulk_confirm({ count: reports.length }));
}

test('a prepared queue cannot disclose evidence under a different place or publication kind', async () => {
  for (const scope of [
    { ...search, place: id(11) },
    { ...search, publicationKind: 'review' as const },
  ]) {
    await showQueue(await prepareQueue(), scope);
    expect(host.textContent).toContain(m.moderation_workbench_denied());
    expect(host.querySelector('a[href*="/moderation/cases/"]')).toBeNull();
    expect(host.querySelector('[role="checkbox"]')).toBeNull();
  }
  expect(writes).toHaveLength(0);
});

test('a same-account replacement fences a queued confirmation before paint and requires a fresh read', async () => {
  const page = await prepareQueue();
  await showQueue(page);
  const { within } = await import('@testing-library/dom');
  const name = m.moderation_workbench_triage_details();
  await click(name);
  const panel = await within(host.ownerDocument.body).findByRole('dialog', { name });
  expect(panel.textContent).toContain('Private submitted evidence');
  await act(async () => within(panel).getByRole('button', { name: m.post_sections_close() }).click());
  expect(host.textContent).toContain('Private submitted evidence');
  const confirm = await reviewLoaded();
  await act(async () => {
    client.setQueryData(sessionQuery.queryKey, { ...session, csrfToken: 'replacement' });
    client.setQueryData(sessionQuery.queryKey, session);
    confirm.click();
  });
  expect(writes).toHaveLength(0);
  expect(host.textContent).not.toContain('Private submitted evidence');
  expect(host.querySelector('a[href*="/moderation/cases/"]')).toBeNull();
  await showQueue(await prepareQueue());
  expect(host.querySelector(`a[href*="/moderation/cases/${reports[0]!.id}"]`)).toBeTruthy();
  expect(reads).toHaveLength(2);
});

test('late bulk success cannot dismiss the next report or refresh after reader replacement', async () => {
  await showQueue(await prepareQueue());
  const confirm = await reviewLoaded();
  const send = Promise.withResolvers<Response>();
  pending = send;
  await act(async () => confirm.click());
  expect(writes).toHaveLength(1);
  expect(writes[0]!.headers.get('authorization')).toBe(authorization);
  expect(new URL(writes[0]!.url).pathname).toBe(`/v1/reports/${reports[0]!.id}:dismiss`);
  await act(async () => {
    client.setQueryData(sessionQuery.queryKey, { ...session, subject: id(2) });
    send.resolve(Response.json({ reportId: reports[0]!.id, outcome: 'dismissed' }));
  });
  expect(writes).toHaveLength(1);
  expect(refresh).not.toHaveBeenCalled();
  expect(host.textContent).not.toContain(m.moderation_bulk_dismissed());
});

test('denial, stale continuation and transient failure offer distinct queue recovery', async () => {
  for (const status of [403, 409, 503] as const) {
    failure = status;
    await showQueue(await prepareQueue());
    expect(host.querySelector('a[href*="/moderation/cases/"]')).toBeNull();
    if (status === 403) expect(host.textContent).toContain(m.moderation_workbench_denied());
    if (status === 409) await click(m.moderation_queue_restart());
    if (status === 503) await click(m.moderation_queue_retry());
  }
  expect(navigate.mock.calls).toEqual([[workbenchSearch({ place, targetKind: 'post', order: 'oldest' })]]);
  expect(retry).toHaveBeenCalledTimes(1);
  expect(reads).toHaveLength(3);
  for (const request of reads) {
    const url = new URL(request.url);
    expect(url.pathname).toBe(queuePath);
    expect(url.searchParams.get('cursor')).toBe(search.cursor);
    expect(url.searchParams.get('kind')).toBe('discussion');
    expect(request.headers.get('authorization')).toBe(authorization);
  }
});

async function openCase() {
  await showQueue(await prepareQueue());
  const reportId = reports[0]!.id;
  const link = host.querySelector<HTMLAnchorElement>(`a[href*="/moderation/cases/${reportId}"]`)!;
  const address = parseWorkbenchCaseSearch(Object.fromEntries(new URL(link.href).searchParams))!;
  const input = workbenchCaseInput(address, reportId);
  const page = await prepareModerationReportRead(
    client,
    input,
    (query) => readModerationReportPage(native, query, authorization, session.subject, origin),
    new AbortController().signal,
  );
  await mount(
    <WorkbenchCasePage
      reportId={reportId}
      input={input}
      search={address}
      page={page}
      onAction={actOnReport}
      read={(query, options) => {
        expect(new Headers(options.headers).has('X-Moderation-Visit')).toBe(true);
        return readModerationReportPage(native, query, authorization, session.subject, origin, {
          signal: options.signal,
          checking: true,
        });
      }}
    />,
  );
  expect(reads.map((request) => new URL(request.url).pathname)).toEqual([queuePath, `/v1/reports/${reportId}`]);
  expect(new URL(reads[1]!.url).search).toBe('');
  expect(host.textContent).toContain('Private exact reported body');
  expect(host.querySelector('form')?.getAttribute('aria-label')).toBe(m.moderation_queue_review());
}

test('a withheld current target leaves only the admitted dismissal and loses its evidence on sign-out', async () => {
  currentState = 'withheld';
  await openCase();
  expect(host.textContent).not.toContain('Private current native body');
  expect(host.querySelector('textarea[name=reason]')).toBeNull();
  const dismiss = button(m.moderation_dismiss());
  expect(dismiss.disabled).toBe(false);
  await act(async () => {
    client.setQueryData(sessionQuery.queryKey, { state: 'signed-out' });
    dismiss.click();
  });
  expect(host.textContent).not.toContain('Private exact reported body');
  expect(writes).toHaveLength(0);
});

test('a lost takedown retries only the reviewed current revision and its original reason and key', async () => {
  await openCase();
  expect(host.textContent).toContain('Private current native body');
  const user = userEvent.setup({ document });
  await act(async () =>
    user.type(host.querySelector<HTMLTextAreaElement>('textarea[name=reason]')!, 'Original decision reason'),
  );
  await act(async () => user.type(host.querySelector<HTMLTextAreaElement>('textarea[id^=note-]')!, 'Unsent team note'));
  const send = Promise.withResolvers<Response>();
  pending = send;
  await click(m.moderation_take_down());
  await act(async () => {
    send.reject(new TypeError('Failed to fetch'));
  });
  expect(refresh).not.toHaveBeenCalled();
  pending = undefined;
  await click(m.moderation_queue_retry_action());
  expect(writes).toHaveLength(2);
  const original = writes[0]!.headers.get('idempotency-key');
  expect(original).toBeTruthy();
  for (const request of writes) {
    expect(new URL(request.url).pathname).toBe(`/v1/posts/${post.id}:takeDown`);
    expect(request.headers.get('authorization')).toBe(authorization);
    expect(request.headers.get('idempotency-key')).toBe(original);
    expect(await request.json()).toEqual({ reason: 'Original decision reason', expectedRevisionId: post.revisionId });
  }
  const { waitFor } = await import('@testing-library/dom');
  await waitFor(() => expect(reads).toHaveLength(3), { container: host });
  expect(new URL(reads[2]!.url).pathname).toBe(`/v1/reports/${reports[0]!.id}`);
  expect(refresh).not.toHaveBeenCalled();
  expect(host.textContent).toContain(m.moderation_queue_takedown_confirmed());
  expect(host.textContent).toContain(m.moderation_queue_projection_pending());
  const note = host.querySelector<HTMLTextAreaElement>('textarea[id^=note-]')!;
  expect(note.value).toBe('Unsent team note');
  expect(note.readOnly).toBe(true);
  expect(host.querySelector('textarea[name=reason]')).toBeNull();
});
