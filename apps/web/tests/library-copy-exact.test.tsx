import { afterAll, expect, mock, spyOn, test } from 'bun:test';
import { dirname } from 'node:path';
import { act } from 'react';
import type { QueryClient as QueryClientType } from '@tanstack/react-query';
import * as start from '../.storybook/react-start';
import { illustrativeLoanPage, loanStoryBoundary } from '../src/kernel/fake/loans';
import type { CopyDetailCurrentRead } from '../src/library/copies-actions';
import type { CopyItem } from '../src/library/copies-read';

const { Window } = await import(
  Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
);
const window = new Window({ url: 'https://site.test/en/library/copies' });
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
const { copiesAddress } = await import('../src/library/copies-query');
const { loansAddress, loansReadQuery } = await import('../src/library/loans-query');
const actions = await import('../src/library/copies-actions');
const loanActions = await import('../src/library/loans-actions');
const { CopiesPage } = await import('../src/library/copies-page');
const { Route } = await import('../src/routes/library/copies_.$id');
const { Route: LoanRoute } = await import('../src/routes/library/loans_.$id');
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

const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
const selected = id(2);
const sibling = id(1);
const loansReturn = { filter: 'open', direction: 'lent', dueThrough: '2026-12-01', cursor: 'next/loans+==' } as const;
const loanSearch = new URLSearchParams({
  loanFilter: loansReturn.filter,
  loanDirection: loansReturn.direction,
  loanDueThrough: loansReturn.dueThrough,
  loanCursor: loansReturn.cursor,
});
const edition = { id: id(10), type: 'Book', types: ['Book'], label: 'Shared edition', cover: null };
const exampleItem = illustrativeLoanPage('open').items[0]!;
const loanItem = {
  copy: { ...exampleItem.copy, id: selected },
  loan: { ...exampleItem.loan, id: id(30), copyId: selected },
};

function copy(copyId: string, location: string): CopyItem {
  return {
    id: copyId,
    revision: 7,
    kind: 'print',
    status: 'shelf',
    kindLabel: 'Print',
    statusLabel: 'On shelf',
    meaning: 'known',
    location,
    source: null,
    acquiredOn: null,
    disposedOn: null,
    note: null,
    subject: edition,
    idempotencyKey: id(20),
  };
}

const result = (copyId: string, location: string): CopyDetailCurrentRead['result'] => ({
  ok: true,
  copy: copy(copyId, location),
});

async function mount(initialId = selected, fromInventory = false, holdings: CopyItem[] = []) {
  const requests: Array<{ data: unknown; settle: (value: CopyDetailCurrentRead) => void }> = [];
  const read = spyOn(actions, 'readCopyDetailCurrent').mockImplementation(
    ({ data }) => new Promise((settle) => requests.push({ data, settle })),
  );
  const list = spyOn(actions, 'readCopiesCurrent').mockRejectedValue(new Error('Exact Copy opened the inventory'));
  const olderList = spyOn(actions, 'readCopiesPage').mockRejectedValue(new Error('Exact Copy opened the inventory'));
  const readOpenLoan = spyOn(loanActions, 'readOpenCopyLoan').mockRejectedValue(new Error('No loan fixture'));
  const readExactLoan = spyOn(loanActions, 'readExactLoanCurrent').mockResolvedValue({
    id: loanItem.loan.id,
    locale: 'en',
    sessionSubject: 'A',
    result: {
      state: 'ready',
      item: { ...loanItem, loan: { ...loanItem.loan, revision: 4, dueOn: '2026-12-01', state: 'due' } },
      boundary: loanStoryBoundary,
    },
  });
  const update = spyOn(actions, 'updateCopy').mockResolvedValue({
    ok: true,
    copy: { ...copy(initialId, 'Reading room shelf'), revision: 8 },
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const viewer = (subject: string) =>
    client.setQueryData(sessionQueryKey, { state: 'signed-in', subject, csrfToken: `csrf-${subject}` });
  viewer('A');
  const exposure = viewerExposureLifetime(client);
  const admit = () => {
    const snapshot = exposure.getSnapshot();
    if (snapshot.state === 'signed-in') {
      client.setQueryData(viewerExposureQuery(snapshot.observation).queryKey, {
        subject: snapshot.observation.subject,
        admitted: ['personal_library'],
        state: 'ready',
      });
    }
  };
  admit();
  const unsubscribe = exposure.subscribe(admit);
  const rootRoute = createRootRouteWithContext<{ queryClient: QueryClientType }>()({ component: Outlet });
  const copyRoute = Route.update({
    id: '/library/copies_/$id',
    getParentRoute: () => rootRoute,
    path: '/library/copies/$id',
  } as never);
  const loanRoute = LoanRoute.update({
    id: '/library/loans_/$id',
    getParentRoute: () => rootRoute,
    path: '/library/loans/$id',
  } as never);
  const router = createRouter({
    context: { queryClient: client },
    routeTree: rootRoute.addChildren([
      copyRoute,
      loanRoute,
      createRoute({
        getParentRoute: () => rootRoute,
        path: '/library/copies',
        component: () => (
          <CopiesPage
            page={{
              signedIn: true,
              subjectId: holdings.length ? edition.id : null,
              copies: holdings,
              next: null,
              addKey: id(20),
            }}
            originating={{
              isCurrent: () => true,
              headers: () => null,
              readDetail: async () => ({ ok: false, reason: 'unavailable' }),
              readSubject: async () => ({ state: 'unavailable' }),
            }}
          />
        ),
      }),
      createRoute({
        getParentRoute: () => rootRoute,
        path: '/library/loans',
        validateSearch: (search: Record<string, unknown>) => loansReadQuery(loansAddress(search, 'en')),
        component: () => <p>Returned to Loans</p>,
      }),
    ]),
    history: createMemoryHistory({
      initialEntries: [
        fromInventory
          ? `/library/copies${holdings.length ? `?subjectId=${edition.id}` : ''}`
          : `/library/copies/${initialId}?${loanSearch}`,
      ],
    }),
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

  const button = (name: string, region: ParentNode = host) =>
    [...region.querySelectorAll('button')].find((control) => control.textContent?.trim() === name);
  const click = async (control: HTMLElement | undefined) => {
    expect(control, host.textContent ?? undefined).toBeDefined();
    await act(async () => control!.click());
    await tick();
  };
  return {
    host,
    requests,
    update,
    readOpenLoan,
    readExactLoan,
    button,
    click,
    async open(copyId: string) {
      await act(async () => void (await router.navigate({ to: '/library/copies/$id', params: { id: copyId } })));
      await tick();
    },
    async replace(subject: string) {
      await act(async () => void viewer(subject));
      await tick();
    },
    async settle(index: number, copyId: string, sessionSubject: string, value: CopyDetailCurrentRead['result']) {
      await act(async () =>
        requests[index]!.settle({ id: copyId, sessionSubject, requested: copiesAddress({}, 'en'), result: value }),
      );
      await tick();
    },
    async close() {
      try {
        expect(list).not.toHaveBeenCalled();
        expect(olderList).not.toHaveBeenCalled();
      } finally {
        await act(async () => root.unmount());
        host.remove();
        unsubscribe();
        client.clear();
        update.mockRestore();
        readExactLoan.mockRestore();
        readOpenLoan.mockRestore();
        olderList.mockRestore();
        list.mockRestore();
        read.mockRestore();
      }
    },
  };
}

test('the selected Copy opens directly and edits its own revision before returning to the exact Loans window', async () => {
  const page = await mount();
  try {
    expect(page.requests.map(({ data }) => data)).toEqual([{ id: selected }]);
    await page.settle(0, selected, 'A', result(selected, 'Shelf beside the window'));
    expect(page.host.textContent).toContain(edition.label);
    expect(page.host.textContent).toContain('Shelf beside the window');
    await page.click(page.button(m.library_copy_edit()));
    const form = document.querySelector('form')!;
    expect(form.querySelector<HTMLInputElement>('[name="idempotencyKey"]')?.value).toBe(id(20));
    expect(page.update).not.toHaveBeenCalled();

    await page.click(page.button(m.library_copy_more(), form));
    const location = form.querySelector<HTMLInputElement>('[name="location"]')!;
    expect(location.value).toBe('Shelf beside the window');
    const setValue = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => {
      setValue.call(location, 'Reading room shelf');
      location.dispatchEvent(new window.Event('input', { bubbles: true }));
      location.dispatchEvent(new window.Event('change', { bubbles: true }));
    });

    await act(async () => form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));
    expect(page.update).toHaveBeenCalledTimes(1);
    const command = page.update.mock.calls[0]![0];
    expect(command.data).toMatchObject({
      id: selected,
      revision: 7,
      idempotencyKey: id(20),
      location: 'Reading room shelf',
    });
    expect(new Headers(command.headers).get('x-csrf-token')).toBe('csrf-A');
    expect(page.host.textContent).toContain('Reading room shelf');

    const back = [...page.host.querySelectorAll('a')].find(
      (link) => link.textContent?.trim() === m.library_copy_exact_back_to_loans(),
    );
    expect(back).toBeDefined();
    expect(new URL(back!.href).pathname).toBe('/library/loans');
    expect(Object.fromEntries(new URL(back!.href).searchParams)).toEqual(loansReturn);
    await page.click(back);
    expect(page.host.textContent).toContain('Returned to Loans');
  } finally {
    await page.close();
  }
});

test('a late copy from the previous viewer or address cannot replace the current denied view', async () => {
  const page = await mount();
  try {
    await page.settle(0, selected, 'A', result(selected, 'Original private shelf'));
    expect(page.host.textContent).toContain('Original private shelf');
    await page.open(sibling);
    expect(page.host.textContent).not.toContain('Original private shelf');
    await page.replace('B');
    expect(page.requests.map(({ data }) => data)).toEqual([{ id: selected }, { id: sibling }, { id: sibling }]);
    await page.settle(2, sibling, 'B', { ok: false, reason: 'forbidden' });
    await page.settle(1, sibling, 'A', result(sibling, 'Late private shelf'));
    expect(page.host.textContent).not.toContain('Original private shelf');
    expect(page.host.textContent).not.toContain('Late private shelf');
    expect(page.host.textContent).not.toContain(edition.label);
    expect(page.button(m.library_copy_edit())).toBeUndefined();
    expect(page.button(m.library_loans_inspect())).toBeUndefined();
    expect(page.readOpenLoan).not.toHaveBeenCalled();
    expect(document.querySelector('form')).toBeNull();
    expect(page.host.textContent).toContain(m.library_copy_detail_forbidden());
    expect(page.button(m.subject_view_retry())).toBeUndefined();
  } finally {
    await page.close();
  }
});

test('an unavailable exact Copy can be retried without broadening to its Edition or the inventory', async () => {
  const page = await mount();
  try {
    await page.settle(0, selected, 'A', { ok: false, reason: 'unavailable' });
    expect(page.button(m.library_copy_edit())).toBeUndefined();
    expect(page.host.textContent).toContain(m.library_copy_exact_unavailable());
    await page.click(page.button(m.subject_view_retry()));
    expect(page.requests.map(({ data }) => data)).toEqual([{ id: selected }, { id: selected }]);
    await page.settle(1, selected, 'A', result(selected, 'Recovered exact shelf'));
    expect(page.host.textContent).toContain('Recovered exact shelf');
    expect(page.button(m.library_copy_edit())).toBeDefined();
  } finally {
    await page.close();
  }
});

test('an invalid Copy address offers recovery without issuing a private read', async () => {
  const page = await mount('invalid-copy');
  try {
    expect(page.host.textContent).toContain(m.library_copy_exact_invalid());
    expect(page.requests).toEqual([]);
    expect(page.button(m.library_copy_edit())).toBeUndefined();
  } finally {
    await page.close();
  }
});

test('a Copy ID from a label opens the matching holding even when the current inventory is empty', async () => {
  const page = await mount(selected, true);
  try {
    const label = [...page.host.querySelectorAll('label')].find(
      (element) => element.textContent?.trim() === m.library_loans_copy_id(),
    );
    const field = label?.control as HTMLInputElement;
    const form = field.form!;
    const submit = () =>
      act(async () => form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));
    field.value = 'bad-copy-id';
    await submit();
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(field);
    expect(page.requests).toEqual([]);

    field.value = `  ${selected.toUpperCase()}  `;
    await submit();
    expect(page.requests.map(({ data }) => data)).toEqual([{ id: selected }]);
    await page.settle(0, selected, 'A', result(selected, 'The labelled copy'));
    expect(page.host.textContent).toContain('The labelled copy');
  } finally {
    await page.close();
  }
});

test('the Edition inventory opens the chosen holding and its current exact Loan', async () => {
  const page = await mount(selected, true, [copy(sibling, 'Sibling location'), copy(selected, 'Selected location')]);
  try {
    const holdingLinks = [...page.host.querySelectorAll('li a')].filter(
      (link) => link.textContent?.trim() === m.library_copy_open_exact(),
    ) as HTMLAnchorElement[];
    expect(holdingLinks.map((link) => new URL(link.href).pathname)).toEqual([
      `/library/copies/${sibling}`,
      `/library/copies/${selected}`,
    ]);
    await page.click(holdingLinks[1]);
    expect(page.requests.map(({ data }) => data)).toEqual([{ id: selected }]);
    await page.settle(0, selected, 'A', result(selected, 'Selected location'));
    expect(page.host.textContent).not.toContain('Sibling location');
    page.readOpenLoan.mockResolvedValue({
      sessionSubject: 'A',
      copyId: selected,
      requestedCursor: null,
      page: { ...illustrativeLoanPage('open'), signedIn: true, requestedCursor: null },
      item: loanItem,
      outcome: { kind: 'found', item: loanItem },
    });
    await page.click(page.button(m.library_copy_edit()));
    expect(page.readOpenLoan.mock.calls.map(([call]) => call.data)).toEqual([{ copyId: selected }]);
    const loanLink = [...document.querySelectorAll('a')].find(
      (link) => link.textContent?.trim() === m.library_loan_exact_heading(),
    );
    expect(loanLink && new URL(loanLink.href).pathname).toBe(`/library/loans/${loanItem.loan.id}`);
    await page.click(loanLink);
    expect(page.readExactLoan.mock.calls.map(([call]) => call.data)).toEqual([{ id: loanItem.loan.id }]);
    expect(page.host.textContent).toContain('2026-12-01');
    expect(page.host.textContent).toContain(selected);
    expect(page.host.textContent).not.toContain(sibling);
  } finally {
    await page.close();
  }
});

test('direct review keeps the exact holding and the original loan command across Close and reopen', async () => {
  const page = await mount();
  const complete = spyOn(loanActions, 'completeLoan').mockRejectedValue(new Error('Lost receipt'));
  try {
    await page.settle(0, selected, 'A', result(selected, 'Window shelf'));
    expect(page.readOpenLoan).not.toHaveBeenCalled();
    page.readOpenLoan.mockResolvedValue({
      sessionSubject: 'A',
      copyId: selected,
      requestedCursor: null,
      page: { ...illustrativeLoanPage('open'), signedIn: true, requestedCursor: null },
      item: loanItem,
      outcome: { kind: 'found', item: loanItem },
    });
    const review = page.button(m.library_loans_inspect())!;
    await page.click(review);
    expect(document.activeElement?.textContent).toBe(m.library_loans_inspect());
    expect(page.host.querySelector('[role="dialog"]')).toBeNull();
    await page.click(page.button(m.library_loans_return()));
    const form = page.host.querySelector('[data-slot="loan-command-form"]')!;
    await act(async () => form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));
    expect(page.button(m.library_copy_edit())!.disabled).toBe(true);
    await page.click(page.button(m.library_loans_close()));
    expect(document.activeElement).toBe(review);
    expect(review.getAttribute('aria-expanded')).toBe('false');
    await page.click(review);
    expect(document.activeElement?.textContent).toBe(m.library_loans_inspect());
    await page.click(page.button(m.library_loans_retry_exact()));
    expect(complete.mock.calls).toHaveLength(2);
    expect(complete.mock.calls[0]![0].data).toMatchObject({
      loanId: loanItem.loan.id,
      revision: loanItem.loan.revision,
    });
    expect(complete.mock.calls[1]![0].data).toEqual(complete.mock.calls[0]![0].data);
    expect(page.readOpenLoan.mock.calls.map(([call]) => call.data)).toEqual([{ copyId: selected }]);
    expect(page.update).not.toHaveBeenCalled();
  } finally {
    complete.mockRestore();
    await page.close();
  }
});

test('an unavailable loan read cannot present a new loan or infer availability from owned status', async () => {
  const page = await mount();
  try {
    await page.settle(0, selected, 'A', { ok: true, copy: { ...copy(selected, 'Desk'), status: 'owned' } });
    await page.click(page.button(m.library_loans_inspect()));
    expect(page.host.textContent).toContain(m.library_loans_unavailable());
    expect(page.button(m.library_loans_create())).toBeUndefined();
    expect(page.button(m.library_loans_return())).toBeUndefined();
    expect(page.button(m.library_loans_refresh())).toBeDefined();
  } finally {
    await page.close();
  }
});

test('review withholds a valid loan from a different owner or holding', async () => {
  for (const mismatch of ['viewer', 'copy']) {
    const page = await mount();
    try {
      await page.settle(0, selected, 'A', result(selected, 'Desk'));
      const item = mismatch === 'copy' ? exampleItem : loanItem;
      page.readOpenLoan.mockResolvedValue({
        sessionSubject: mismatch === 'viewer' ? 'B' : 'A',
        copyId: selected,
        requestedCursor: null,
        page: { ...illustrativeLoanPage('open'), signedIn: true, requestedCursor: null },
        item,
        outcome: { kind: 'found', item },
      });
      await page.click(page.button(m.library_loans_inspect()));
      expect(page.host.textContent).toContain(m.library_loans_unavailable());
      expect(page.host.textContent).not.toContain('Camille');
      expect(page.button(m.library_loans_return())).toBeUndefined();
      expect(page.host.querySelector('a[href*="/library/loans/"]')).toBeNull();
    } finally {
      await page.close();
    }
  }
});
