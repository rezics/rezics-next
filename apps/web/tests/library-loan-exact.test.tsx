import { afterAll, expect, mock, spyOn, test } from 'bun:test';
import { dirname } from 'node:path';
import { act } from 'react';
import type { QueryClient as QueryClientType } from '@tanstack/react-query';
import * as start from '../.storybook/react-start';
import { illustrativeLoan, illustrativeLoanPage, loanStoryBoundary } from '../src/kernel/fake/loans';
import type { ExactLoanCurrentRead } from '../src/library/loans-actions';
import { loanCalendarEvent } from '../src/library/loan-calendar-export';

const { Window } = await import(
  Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
);
const window = new Window({ url: 'https://site.test/en/library/loans' });
const globals = {
  window,
  document: window.document,
  navigator: window.navigator,
  HTMLElement: window.HTMLElement,
  HTMLInputElement: window.HTMLInputElement,
  Element: window.Element,
  Node: window.Node,
  Document: window.Document,
  DocumentFragment: window.DocumentFragment,
  MutationObserver: window.MutationObserver,
  ResizeObserver: window.ResizeObserver,
  getComputedStyle: window.getComputedStyle.bind(window),
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  scrollTo: () => {},
  IS_REACT_ACT_ENVIRONMENT: true,
};
const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
for (const [key, value] of Object.entries(globals))
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });

mock.module('cloudflare:workers', () => ({ env: { PUBLIC_ORIGIN: 'https://site.test' } }));
mock.module('@tanstack/react-start', () => ({
  ...start,
  createIsomorphicFn: () => ({
    server: (handler: (...args: never[]) => unknown) => ({ client: () => handler }),
  }),
}));
mock.module('@tanstack/react-start/server', () => start);

const { createRoot } = await import('react-dom/client');
const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
const { createMemoryHistory, createRootRouteWithContext, createRoute, createRouter, RouterProvider, Outlet } =
  await import('@tanstack/react-router');
const { LibraryApplicationBoundary } = await import('../src/session/library-application');
const { viewerExposureLifetime, viewerExposureQuery } = await import('../src/kernel/viewer-exposure');
const { sessionQueryKey } = await import('../src/session/browser-state');
const actions = await import('../src/library/loans-actions');
const { Route } = await import('../src/routes/library/loans_.$id');
const { m } = await import('../src/paraglide/messages.js');
const { setLocale } = await import('../src/paraglide/runtime.js');
setLocale('en', { reload: false });

afterAll(async () => {
  mock.restore();
  await window.happyDOM.close();
  for (const [key, descriptor] of previous) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

const [original, sibling] = illustrativeLoanPage('open').items;
const originalLoan = original!;
const siblingLoan = sibling!;
const loanId = originalLoan.loan.id;
const counterparty = originalLoan.loan.counterparty.kind === 'name' ? originalLoan.loan.counterparty.name.trim() : '';
const returned = illustrativeLoan({ state: 'returned', returnedOn: loanStoryBoundary.today, revision: 4 });
const ready = (item = originalLoan): ExactLoanCurrentRead['result'] => ({
  state: 'ready',
  item,
  boundary: loanStoryBoundary,
});

async function mount(initialPath = `/library/loans/${loanId}`) {
  const requests: Array<{
    data: unknown;
    signal?: AbortSignal | undefined;
    settle: (value: ExactLoanCurrentRead) => void;
  }> = [];
  const read = spyOn(actions, 'readExactLoanCurrent').mockImplementation(
    ({ data, signal }) => new Promise((settle) => requests.push({ data, signal, settle })),
  );
  const list = spyOn(actions, 'readLoansCurrent').mockRejectedValue(new Error('Exact Loan opened the list'));
  const complete = spyOn(actions, 'completeLoan')
    .mockRejectedValueOnce(new Error('Lost acknowledgement'))
    .mockResolvedValue({ ok: true, loan: returned, boundary: loanStoryBoundary });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const viewer = (subject: string) =>
    client.setQueryData(sessionQueryKey, { state: 'signed-in', subject, csrfToken: `csrf-${subject}` });
  viewer('reader-a');
  const exposure = viewerExposureLifetime(client);
  const admit = () => {
    const snapshot = exposure.getSnapshot();
    if (snapshot.state === 'signed-in')
      client.setQueryData(viewerExposureQuery(snapshot.observation).queryKey, {
        subject: snapshot.observation.subject,
        admitted: ['personal_library'],
        state: 'ready',
      });
  };
  admit();
  const unsubscribe = exposure.subscribe(admit);
  const rootRoute = createRootRouteWithContext<{ queryClient: QueryClientType }>()({ component: Outlet });
  const exactRoute = Route.update({
    id: '/library/loans_/$id',
    getParentRoute: () => rootRoute,
    path: '/library/loans/$id',
  } as never);
  const router = createRouter({
    context: { queryClient: client },
    routeTree: rootRoute.addChildren([
      exactRoute,
      createRoute({
        getParentRoute: () => rootRoute,
        path: '/library/loans',
        component: () => <p>Returned to Loans</p>,
      }),
    ]),
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  });
  const host = document.createElement('main');
  document.body.append(host);
  const root = createRoot(host);
  const tick = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 0))));
  await act(async () => {
    await router.load();
    root.render(
      <QueryClientProvider client={client}>
        <LibraryApplicationBoundary>
          <RouterProvider router={router} />
        </LibraryApplicationBoundary>
      </QueryClientProvider>,
    );
  });
  await tick();
  const button = (name: string) =>
    [...host.querySelectorAll('button')].find((control) => control.textContent?.trim() === name);
  return {
    host,
    button,
    requests,
    complete,
    async click(control: HTMLElement | undefined) {
      expect(control, host.textContent ?? undefined).toBeDefined();
      await act(async () => {
        control!.focus();
        control!.click();
      });
      await tick();
    },
    async submitReturn() {
      const form = host.querySelector('[data-slot="loan-command-form"]')!;
      expect(form).toBeDefined();
      await act(async () => form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));
      await tick();
    },
    async changeViewer(subject: string) {
      await act(async () => void viewer(subject));
      await tick();
    },
    async settle(index: number, result: ExactLoanCurrentRead['result'], sessionSubject = 'reader-a') {
      await act(async () => requests[index]!.settle({ id: loanId, locale: 'en', sessionSubject, result }));
      await tick();
    },
    async close() {
      try {
        expect(list).not.toHaveBeenCalled();
      } finally {
        await act(async () => root.unmount());
        host.remove();
        router.history.destroy();
        unsubscribe();
        client.clear();
        complete.mockRestore();
        list.mockRestore();
        read.mockRestore();
      }
    },
  };
}

test('an exact loan retries its original return and refreshes the same record into terminal history', async () => {
  const page = await mount();
  try {
    expect(page.requests.map(({ data }) => data)).toEqual([{ id: loanId }]);
    await page.settle(0, ready());
    expect(page.host.textContent).toContain(counterparty);
    expect(page.host.textContent).toContain(originalLoan.loan.copyId);
    expect(page.host.textContent).not.toContain(siblingLoan.loan.copyId);
    await page.click(page.button(m.library_loans_return()));
    await page.submitReturn();
    expect(page.host.textContent).toContain(m.library_loans_unknown());
    expect(page.requests).toHaveLength(1);
    await page.click(page.button(m.library_loans_retry_exact()));

    expect(page.complete).toHaveBeenCalledTimes(2);
    const [first, retry] = page.complete.mock.calls;
    expect(first![0].data).toMatchObject({
      loanId,
      revision: originalLoan.loan.revision,
      returnedOn: loanStoryBoundary.today,
    });
    expect(retry![0].data).toEqual(first![0].data);
    expect((first![0].data as { idempotencyKey?: string }).idempotencyKey).toBeTruthy();
    expect(new Headers(first![0].headers).get('x-csrf-token')).toBe('csrf-reader-a');
    expect(new Headers(retry![0].headers).get('x-csrf-token')).toBe('csrf-reader-a');
    expect(page.host.textContent).toContain(m.library_loans_receipt());
    expect(page.requests).toHaveLength(1);
    await page.click(page.button(m.library_loan_exact_refresh()));
    expect(page.requests.map(({ data }) => data)).toEqual([{ id: loanId }, { id: loanId }]);
    await page.settle(1, ready({ ...originalLoan, loan: returned }));
    expect(page.host.textContent).toContain(m.library_loans_returned());
    expect(page.host.textContent).not.toContain(m.library_loans_receipt());
    expect(page.button(m.library_loans_return())).toBeUndefined();
    expect(page.host.querySelector('[data-slot="loan-calendar-form"]')).toBeNull();
    expect(document.activeElement).toBe(page.host.querySelector('h1'));
  } finally {
    await page.close();
  }
});

test('a late loan response is retired on viewer replacement and a different loan cannot supply detail', async () => {
  const page = await mount();
  try {
    expect(page.requests).toHaveLength(1);
    await page.changeViewer('reader-b');
    expect(page.requests).toHaveLength(2);
    expect(page.requests[0]?.signal?.aborted).toBe(true);
    await page.settle(1, ready(siblingLoan), 'reader-b');
    await page.settle(0, ready());
    expect(page.host.textContent).toContain(m.library_loans_unavailable());
    expect(page.host.textContent).not.toContain(counterparty);
    expect(page.host.textContent).not.toContain(siblingLoan.loan.copyId);
    expect(page.button(m.library_loans_return())).toBeUndefined();
    await page.click(page.button(m.subject_view_retry()));
    await page.settle(2, { state: 'forbidden' }, 'reader-b');
    expect(page.host.textContent).toContain(m.library_loan_exact_forbidden());
    expect(page.complete).not.toHaveBeenCalled();
  } finally {
    await page.close();
  }
});

test('a malformed loan address sends no point or list request', async () => {
  const page = await mount('/library/loans/invalid-loan');
  try {
    expect(page.host.querySelector('[role="alert"]')?.textContent).toBe(m.library_loan_exact_invalid());
    expect(page.requests).toHaveLength(0);
    expect(page.complete).not.toHaveBeenCalled();
  } finally {
    await page.close();
  }
});

test('the same exported reminder opens the renewed loan and its later return in fresh app sessions', async () => {
  const originalDue = '2026-11-08';
  const reminder = loanCalendarEvent(
    illustrativeLoan({ revision: 2, dueOn: originalDue }),
    'Loan reminder',
    new Date('2026-11-07T00:00Z'),
    { origin: 'https://site.test', locale: 'en' },
  );
  const address = reminder
    ?.replace(/\r\n /g, '')
    .split('\r\n')
    .find((line) => line.startsWith('URL:'))
    ?.slice(4);
  expect(new URL(address!).pathname).toBe(`/en/library/loans/${loanId}`);
  const routePath = new URL(address!).pathname.slice('/en'.length);
  const renewed = await mount(routePath);
  try {
    expect(renewed.requests.map(({ data }) => data)).toEqual([{ id: loanId }]);
    await renewed.settle(0, ready());
    expect(renewed.host.textContent).toContain(originalLoan.loan.dueOn!);
    expect(renewed.host.textContent).not.toContain(originalDue);
    expect(renewed.button(m.library_loans_return())).toBeDefined();
  } finally {
    await renewed.close();
  }
  const reopened = await mount(routePath);
  try {
    const readOnlyAction = { allowed: false, reason: null } as const;
    const readOnly = { ...originalLoan.loan, actions: { extend: readOnlyAction, return: readOnlyAction } };
    await reopened.settle(0, ready({ ...originalLoan, loan: readOnly }));
    expect(reopened.host.textContent).toContain(m.library_loan_exact_read_only());
    expect(reopened.button(m.library_loans_return())).toBeUndefined();
    await reopened.click(reopened.button(m.library_loan_exact_refresh()));
    expect(reopened.requests.map(({ data }) => data)).toEqual([{ id: loanId }, { id: loanId }]);
    await reopened.settle(1, ready({ ...originalLoan, loan: returned }));
    expect(reopened.host.textContent).toContain(loanStoryBoundary.today);
    expect(reopened.host.textContent).toContain(m.library_loans_returned());
    expect(reopened.button(m.library_loans_return())).toBeUndefined();
    expect(reopened.complete).not.toHaveBeenCalled();
  } finally {
    await reopened.close();
  }
});

test('only admitted loan predicates return to the list and the point read still sends just the loan ID', async () => {
  const search = { filter: 'open', direction: 'lent', dueThrough: '2026-11-14', cursor: 'window/2+==' };
  const page = await mount(`/library/loans/${loanId}?${new URLSearchParams(search)}&location=private`);
  try {
    expect(page.requests.map(({ data }) => data)).toEqual([{ id: loanId }]);
    await page.settle(0, ready());
    const back = page.host.querySelector<HTMLAnchorElement>('a[href^="/library/loans?"]')!;
    expect(Object.fromEntries(new URL(back.href).searchParams)).toEqual(search);
    await page.click(back);
    expect(page.host.textContent).toContain('Returned to Loans');
  } finally {
    await page.close();
  }
  const invalid = await mount(`/library/loans/${loanId}?filter=history&dueThrough=2026-11-14&cursor=wrong`);
  try {
    expect(invalid.host.querySelector('a')?.getAttribute('href')).toBe('/library/loans');
  } finally {
    await invalid.close();
  }
});
