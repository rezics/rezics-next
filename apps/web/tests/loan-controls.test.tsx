import { installLayoutGlobals } from './support/dom-globals.ts';
import { afterAll, expect, mock, spyOn, test } from 'bun:test';
import { act, type ReactNode } from 'react';
import type { LoansPageData, LoanWriteResult } from '../src/library/loans-read';
import type { OpenCopyLoanRead } from '../src/library/loans-actions';
import type { LoansOrigin } from '../src/library/loan-intent';
import type { LoansAddress } from '../src/library/loans-query';
import { copiesAddress } from '../src/library/copies-query';
import { loanVoidCopy } from '../src/library/loans-void-copy';
import { illustrativeLoan, illustrativeLoanPage, loanStoryBoundary } from '../src/kernel/fake/loans';

// Mounted control tests use a DOM fixture. Browser layout and native receipt proof are separate.
const { Window } = await import('happy-dom');
const window = new Window({ url: 'https://site.test/en/library/loans' });
const restoreDomGlobals = installLayoutGlobals(window, {
  HTMLInputElement: window.HTMLInputElement,
  FormData: window.FormData,
});
let respond: (input: { data: Record<string, unknown>; headers: HeadersInit }) => Promise<LoanWriteResult>;
let readCopyLoan: (input: { data: { copyId: string } }) => Promise<OpenCopyLoanRead> = async () => {
  throw new Error('Unexpected selected-copy loan read');
};
const calls: { data: Record<string, unknown>; headers: HeadersInit }[] = [];
const send = (input: { data: Record<string, unknown>; headers: HeadersInit }) => {
  calls.push(input);
  return respond(input);
};
let readHolding: (id: string) => Promise<unknown> = async () => {
  throw new Error('Unexpected holding inspection');
};
mock.module('../src/library/copies-actions', () => ({
  readCopyDetailCurrent: ({ data }: { data: { id: string } }) => readHolding(data.id),
}));
mock.module('../src/library/loans-actions', () => ({
  createLoan: send,
  updateLoanDue: send,
  completeLoan: send,
  voidRecordedLoan: send,
  readLoanCalendar: async () => {
    const { loan, copy } = source().items[0]!;
    return { sessionSubject: 'owner', open: [{ ...loan, copyRevision: copy.revision }] };
  },
  readOpenCopyLoan: (input: { data: { copyId: string } }) => readCopyLoan(input),
}));
// Admission and navigation have their own lifetime acceptance; exercise the actual loan consumers here.
mock.module('../src/kernel/exposure', () => ({ Exposure: ({ children }: { children: ReactNode }) => children }));
const { createRoot } = await import('react-dom/client');
const { createRootRoute, createRouter, createMemoryHistory, RouterContextProvider } =
  await import('@tanstack/react-router');
const { LoansPage } = await import('../src/library/loans-page');
const { LoanControls } = await import('../src/library/loan-controls');
const { CopyLoanPanel } = await import('../src/library/copy-loan-panel');
const { m } = await import('../src/paraglide/messages.js');
const { setLocale } = await import('../src/paraglide/runtime.js');
setLocale('en', { reload: false });
const origin: LoansOrigin = { isCurrent: () => true, headers: () => ({ 'x-csrf-token': 'original' }) };
const address = { filter: 'open' as const, cursor: null, locale: 'en' };
const source = () => ({ ...illustrativeLoanPage('open'), signedIn: true, requestedCursor: null, next: null });

async function mount(children: ReactNode) {
  calls.length = 0;
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const router = createRouter({
    routeTree: createRootRoute(),
    history: createMemoryHistory({ initialEntries: ['/library/loans'] }),
  });
  const render = async (next: ReactNode) => {
    await act(async () => root.render(<RouterContextProvider router={router}>{next}</RouterContextProvider>));
  };
  await render(children);
  return {
    host,
    render,
    close: async () => {
      await act(async () => root.unmount());
      host.remove();
      router.history.destroy();
    },
  };
}
function button(host: Element, name: string, index = 0) {
  const found = [...host.querySelectorAll('button')].filter((item) => item.textContent === name)[index];
  if (!found) throw new Error(`Missing button: ${name}`);
  return found as HTMLButtonElement;
}
const click = async (node: HTMLElement) => {
  await act(async () => node.click());
};
const commandForm = '[data-slot="loan-command-form"]';
const submit = async (host: Element) => {
  const form = host.querySelector(commandForm);
  if (!form) throw new Error('Missing selected operation form');
  await act(async () => form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));
};
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
}
afterAll(async () => {
  mock.restore();
  await window.happyDOM.close();
  restoreDomGlobals();
});

test('supplied rows keep their order and mount fields only for the deliberately selected operation', async () => {
  const page = source();
  const view = await mount(<LoansPage page={page} address={address} originating={origin} onRefresh={() => {}} />);
  try {
    expect(view.host.querySelectorAll(commandForm)).toHaveLength(0);
    expect(
      [...view.host.querySelectorAll('li a[href*="/library/copies/"]')].map((link) =>
        link.getAttribute('href')?.split('?')[0]?.split('/').at(-1),
      ),
    ).toEqual(page.items.map((item) => item.loan.copyId));
    const review = button(view.host, m.library_loans_inspect());
    await click(review);
    expect(view.host.querySelectorAll(commandForm)).toHaveLength(0);
    expect(view.host.querySelector('[data-slot="loan-calendar-form"]')).not.toBeNull();
    const extend = button(view.host, m.library_loans_extend());
    await click(extend);
    expect(view.host.querySelectorAll(commandForm)).toHaveLength(1);
    expect(document.activeElement?.textContent).toBe(m.library_loans_extend());
    const extension = view.host.querySelector(commandForm)!;
    expect(extension.textContent).toContain(page.items[0]!.loan.copyId);
    expect(extension.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(true);
    await click(button(view.host, m.library_loans_back()));
    expect(document.activeElement).toBe(extend);
    await click(button(view.host, m.library_loans_close()));
    expect(document.activeElement).toBe(review);
    expect(calls).toHaveLength(0);
  } finally {
    await view.close();
  }
});

test('calendar export only adds the exact private loan link after the owner checks the option', async () => {
  const item = source().items[0]!;
  const { loan } = item;
  const view = await mount(
    <LoanControls
      item={item}
      today={loanStoryBoundary.today}
      originating={{ ...origin, viewer: 'owner', isCurrent: (op) => op !== 'copy.get' }}
      onRefresh={() => {}}
    />,
  );
  const blobs: Blob[] = [];
  const createObjectUrl = spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
    blobs.push(blob);
    return 'blob:loan-calendar';
  });
  const activate = spyOn(window.HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  const previousAddress = window.location.href;
  window.history.replaceState(null, '', '/en/library/loans?cursor=private-cursor#private-fragment');
  try {
    const form = view.host.querySelector<HTMLFormElement>('[data-slot="loan-calendar-form"]')!;
    const option = form.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    expect(option.checked).toBe(false);
    const download = async () => {
      await act(async () => form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));
      return (await blobs.at(-1)!.text()).replaceAll('\r\n ', '');
    };
    const ordinary = await download();
    expect(ordinary).not.toContain('\r\nURL:');
    await click(option);
    expect(option.checked).toBe(true);
    const optedIn = await download();
    const link = `URL:https://site.test/en/library/loans/${loan.id}\r\n`;
    expect(optedIn).toContain(link);
    expect(optedIn).not.toContain(loan.copyId);
    expect(optedIn).not.toContain('Camille');
    expect(optedIn).not.toContain(loan.startedOn);
    expect(optedIn).not.toContain('private-cursor');
    expect(optedIn).not.toContain('private-fragment');
    expect(optedIn.replace(link, '').replace(/DTSTAMP:[^\r]*/, '')).toBe(ordinary.replace(/DTSTAMP:[^\r]*/, ''));
    expect(blobs.map((blob) => blob.type)).toEqual(['text/calendar;charset=utf-8', 'text/calendar;charset=utf-8']);
    expect(calls).toHaveLength(0);
  } finally {
    window.history.replaceState(null, '', previousAddress);
    createObjectUrl.mockRestore();
    activate.mockRestore();
    await view.close();
  }
});

test('only available loans open their exact copy and retain the admitted Loans address', async () => {
  const cursor = 'opaque/loans+==';
  const filteredAddress = { ...address, direction: 'lent', dueThrough: '2026-11-14', cursor } as const;
  const page = source();
  const open = {
    ...page,
    direction: filteredAddress.direction,
    dueThrough: filteredAddress.dueThrough,
    requestedCursor: cursor,
    items: [page.items[0]!],
  };
  let copyReadable = true;
  const originating: LoansOrigin = {
    ...origin,
    isCurrent: (operation) => operation !== 'copy.get' || copyReadable,
  };
  const visit = (page: LoansPageData, address: LoansAddress) => (
    <LoansPage page={page} address={address} originating={originating} onRefresh={() => {}} />
  );
  const view = await mount(visit(open, filteredAddress));
  try {
    const links = () => [...view.host.querySelectorAll('li a')];
    expect(links()).toHaveLength(1);
    expect(links()[0]!.textContent).toBe(m.library_copy_open_exact());
    const exact = new URL(links()[0]!.href);
    expect(exact.pathname).toBe(`/library/copies/${open.items[0]!.loan.copyId}`);
    expect(Object.fromEntries(exact.searchParams)).toEqual({
      loanFilter: 'open',
      loanDirection: 'lent',
      loanDueThrough: '2026-11-14',
      loanCursor: cursor,
    });

    const review = button(view.host, m.library_loans_inspect());
    await click(review);
    const details = view.host.querySelector<HTMLAnchorElement>('li a[href*="/library/loans/"]')!;
    expect(new URL(details.href).pathname).toBe(`/library/loans/${open.items[0]!.loan.id}`);
    expect(Object.fromEntries(new URL(details.href).searchParams)).toEqual({
      filter: 'open',
      direction: 'lent',
      dueThrough: '2026-11-14',
      cursor,
    });
    await click(review);
    expect(review.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(review);

    const historyAddress = { ...address, filter: 'history', direction: 'lent', cursor } as const;
    const history = {
      ...page,
      ...illustrativeLoanPage('history'),
      direction: 'lent',
      requestedCursor: cursor,
    } as const;
    await view.render(visit(history, historyAddress));
    expect([...view.host.querySelectorAll('li')].map((row) => !!row.querySelector('a'))).toEqual([false, false, true]);
    const available = links()[0]!;
    const returnedCopy = new URL(available.href);
    expect(returnedCopy.pathname).toBe(`/library/copies/${history.items[2]!.loan.copyId}`);
    expect(Object.fromEntries(returnedCopy.searchParams)).toEqual({
      loanFilter: 'history',
      loanDirection: 'lent',
      loanCursor: cursor,
    });

    copyReadable = false;
    const activation = new window.MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true });
    await act(async () => void available.dispatchEvent(activation));
    expect(activation.defaultPrevented).toBe(true);
    await view.render(visit(history, historyAddress));
    expect(links()).toHaveLength(0);
  } finally {
    await view.close();
  }
});

test('initial Copy read preserves an edited field and deliberate refresh returns to its current controls', async () => {
  const initial = deferred<OpenCopyLoanRead>();
  const refreshed = deferred<OpenCopyLoanRead>();
  const initialStarted = deferred<void>();
  const refreshStarted = deferred<void>();
  let reads = 0;
  readCopyLoan = () => {
    if (++reads === 1) {
      initialStarted.resolve(undefined);
      return initial.promise;
    }
    refreshStarted.resolve(undefined);
    return refreshed.promise;
  };
  const unavailable: OpenCopyLoanRead = { error: 'unavailable' };
  const current: OpenCopyLoanRead = {
    sessionSubject: 'viewer',
    copyId: 'selected-copy',
    boundary: loanStoryBoundary,
    item: null,
  };
  const copy = {
    id: 'selected-copy',
    revision: 7,
    kind: 'physical',
    status: 'owned',
    disposedOn: null,
  } as Parameters<typeof CopyLoanPanel>[0]['copy'];
  const view = await mount(
    <>
      <input aria-label="Copy field" />
      <CopyLoanPanel copy={copy} originating={origin} disabled={false} />
    </>,
  );
  try {
    const field = view.host.querySelector('input')!;
    await act(async () => field.focus());
    await act(async () => {
      await initialStarted.promise;
      initial.resolve(unavailable);
      for (let turn = 0; turn < 4; turn++) await Promise.resolve();
    });
    expect(document.activeElement).toBe(field);
    await click(button(view.host, m.library_loans_refresh()));
    await act(async () => {
      await refreshStarted.promise;
      refreshed.resolve(current);
      for (let turn = 0; turn < 4; turn++) await Promise.resolve();
    });
    expect(document.activeElement).toBe(button(view.host, m.library_loans_inspect()));
  } finally {
    await view.close();
  }
});

test('identical edition and borrower rows keep the second copy and loan together through return', async () => {
  const page = { ...source(), ...illustrativeLoanPage('paired') };
  const [first, second] = page.items;
  if (!first || !second) throw new Error('Missing paired loans');
  const other = second.loan;
  const viewer = 'owner';
  const delayed = deferred<unknown>();
  const detail = (id: string, note: string) => ({
    id,
    sessionSubject: viewer,
    requested: copiesAddress({}, 'en'),
    result: { ok: true, copy: { id, revision: second.copy.revision, note, subject: second.copy.holding?.subject } },
  });
  readHolding = async (id) => (id === first.copy.id ? delayed.promise : detail(id, 'Blue binding'));
  respond = async () => ({
    ok: true,
    loan: illustrativeLoan({
      id: second.loan.id,
      copyId: second.loan.copyId,
      revision: second.loan.revision + 1,
      returnedOn: loanStoryBoundary.today,
      state: 'returned',
    }),
    boundary: loanStoryBoundary,
  });
  const view = await mount(
    <LoansPage page={page} address={address} originating={{ ...origin, viewer }} onRefresh={() => {}} />,
  );
  try {
    await click(button(view.host, m.library_loans_inspect()));
    const review = button(view.host, m.library_loans_inspect(), 1);
    const identity = document.getElementById(review.getAttribute('aria-describedby')!)!;
    expect(identity.textContent).toContain('Blue cloth binding');
    expect(identity.textContent).not.toContain(other.copyId);
    expect(identity.textContent).not.toContain(other.id);
    await click(review);
    const mark = button(view.host, m.library_loans_return());
    await click(mark);
    const form = view.host.querySelector(commandForm)!;
    await act(async () => delayed.resolve(detail(first.copy.id, 'Paperback')));
    expect(form.textContent).toContain('Blue binding');
    expect(form.textContent).toContain(m.library_loans_lent_to());
    expect(form.textContent).toContain(m.library_loans_received_back_on());
    expect(form.textContent).not.toContain('Paperback');
    expect(form.textContent).toContain(other.copyId);
    expect(form.textContent).toContain(other.id);
    await click(button(form, m.library_loans_back()));
    expect(document.activeElement).toBe(mark);
    expect(calls).toHaveLength(0);
    await click(mark);
    await submit(view.host);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.data).toMatchObject({ loanId: other.id, revision: second.loan.revision });
    const receipt = document.activeElement!;
    expect(receipt.textContent).toBe(m.library_loans_receipt());
    const references = document.getElementById(receipt.getAttribute('aria-describedby')!)!;
    expect(references.textContent).toContain(other.copyId);
    expect(references.textContent).toContain(other.id);
    expect(references.textContent).not.toContain(first.loan.copyId);
    expect(references.textContent).not.toContain(first.loan.id);
    await click(button(view.host, m.library_loans_close()));
    expect(document.activeElement).toBe(review);

    // Check the collapsed row itself, not the receipt in its hidden panel.
    const row = review.closest('li')!;
    const summary = row.firstElementChild!;
    expect(summary.textContent).toContain(m.library_loans_returned());
    expect(summary.textContent).toContain(loanStoryBoundary.today);
    expect(summary.textContent).not.toContain(m.library_loans_overdue());
    const sibling = button(view.host, m.library_loans_inspect()).closest('li')!;
    expect(sibling.textContent).toContain(m.library_loans_overdue());
    await click(button(sibling, m.library_loans_inspect()));
    expect(row.querySelector('section')).toBeNull();
    await click(review);
    expect(row.textContent).toContain(m.library_loans_receipt());
    expect(row.textContent).toContain(other.id);
    expect(row.textContent).not.toContain(m.library_loans_return());
    expect(calls).toHaveLength(1);
  } finally {
    await view.close();
  }
});

test('uncertain return survives close and ignores a receipt for another copy on retry', async () => {
  const page = source();
  let attempts = 0;
  respond = async () =>
    ++attempts === 1
      ? { ok: false, reason: 'unavailable' }
      : {
          ok: true,
          loan: illustrativeLoan({
            copyId: page.items[attempts === 2 ? 1 : 0]!.loan.copyId,
            returnedOn: loanStoryBoundary.today,
            state: 'returned',
            revision: 4,
          }),
          boundary: loanStoryBoundary,
        };
  const view = await mount(<LoansPage page={page} address={address} originating={origin} onRefresh={() => {}} />);
  try {
    const review = button(view.host, m.library_loans_inspect());
    await click(review);
    await click(button(view.host, m.library_loans_return()));
    await submit(view.host);
    const row = view.host.querySelector('li')!;
    expect(row.textContent).toContain(m.library_loans_unknown());
    expect(button(view.host, m.library_loans_inspect(), 1).disabled).toBe(true);
    await click(button(view.host, m.library_loans_close()));
    expect(document.activeElement).toBe(review);
    expect(row.querySelector('section')!.hidden).toBe(true);
    await click(review);
    await click(button(row, m.library_loans_retry_exact()));
    expect(row.textContent).toContain(m.library_loans_unknown());
    expect(row.textContent).not.toContain(m.library_loans_receipt());
    expect(button(view.host, m.library_loans_inspect(), 1).disabled).toBe(true);
    await click(button(row, m.library_loans_retry_exact()));
    expect(calls).toHaveLength(3);
    expect(calls[2]!.data).toEqual(calls[0]!.data);
    expect(calls[1]!.data).toEqual(calls[0]!.data);
    expect(calls[0]!.data).toMatchObject({
      loanId: page.items[0]!.loan.id,
      revision: 3,
      returnedOn: loanStoryBoundary.today,
    });
    expect(new Headers(calls[1]!.headers).get('x-csrf-token')).toBe('original');
    expect(row.textContent).toContain(m.library_loans_receipt());
    expect(row.textContent).toContain(m.library_loans_read_distinct());
    expect(document.activeElement?.textContent).toBe(m.library_loans_receipt());
    expect((document.activeElement as HTMLElement).closest('[hidden]')).toBeNull();
  } finally {
    await view.close();
  }
});

test('void review is cancellable and its exact retry renders a voided receipt without a return date', async () => {
  const copy = loanVoidCopy('en');
  const page = source();
  const item = page.items[0]!;
  const loan = { ...item.loan, actions: { ...item.loan.actions, void: { allowed: true, reason: null } } };
  const terminal = { allowed: false, reason: 'voided' } as const;
  const voided = illustrativeLoan({
    ...loan,
    revision: loan.revision + 1,
    state: 'voided',
    voidedOn: loanStoryBoundary.today,
    actions: { extend: terminal, return: terminal },
  });
  let attempts = 0;
  respond = async () =>
    ++attempts === 1 ? { ok: false, reason: 'unavailable' } : { ok: true, loan: voided, boundary: loanStoryBoundary };
  const open = { ...page, items: [{ ...item, loan }] };
  const view = await mount(<LoansPage page={open} address={address} originating={origin} onRefresh={() => {}} />);
  try {
    const row = view.host.querySelector('li')!;
    await click(button(row, m.library_loans_inspect()));
    const voidTrigger = button(row, copy.voidLoan);
    await click(voidTrigger);
    expect(row.textContent).toContain(copy.explanation);
    expect(row.querySelector(commandForm)!.querySelector('[aria-haspopup="dialog"]')).toBeNull();
    expect(calls).toHaveLength(0);
    await click(button(row, m.library_loans_back()));
    expect(document.activeElement).toBe(voidTrigger);
    await click(voidTrigger);
    await submit(row);
    expect(row.textContent).toContain(m.library_loans_unknown());
    await click(button(row, m.library_loans_retry_exact()));
    expect(calls).toHaveLength(2);
    expect(calls[1]!.data).toEqual(calls[0]!.data);
    expect(calls[0]!.data).toEqual({ loanId: loan.id, revision: loan.revision, idempotencyKey: expect.any(String) });
    expect(row.textContent).toContain(copy.voidedOn);
    expect(row.textContent).not.toContain(m.library_loans_returned());
    expect(document.activeElement?.textContent).toBe(m.library_loans_receipt());

    const historyAddress = { ...address, filter: 'history' as const };
    const history = { ...page, filter: 'history' as const, items: [{ ...item, loan: voided }] };
    await view.render(<LoansPage page={history} address={historyAddress} originating={origin} onRefresh={() => {}} />);
    const retained = view.host.querySelector('li')!;
    expect(retained.textContent).toContain(copy.voidedOn);
    expect(retained.textContent).not.toContain(m.library_loans_returned());
    await click(button(retained, m.library_loans_inspect()));
    expect(retained.textContent).not.toContain(copy.voidLoan);
  } finally {
    await view.close();
  }
});

test.each([false, true])('a delayed receipt preserves focus after leaving the loan controls', async (closeReview) => {
  const write = deferred<LoanWriteResult>();
  respond = () => write.promise;
  const view = await mount(
    <>
      <button type="button">Later destination</button>
      <LoansPage page={source()} address={address} originating={origin} onRefresh={() => {}} />
    </>,
  );
  try {
    const review = button(view.host, m.library_loans_inspect());
    await click(review);
    await click(button(view.host, m.library_loans_return()));
    await submit(view.host);
    const row = view.host.querySelector('li')!;
    const destination = closeReview ? review : button(view.host, 'Later destination');
    if (closeReview) {
      await click(button(view.host, m.library_loans_close()));
    } else await act(async () => destination.focus());
    expect(document.activeElement === destination).toBe(true);
    await act(async () => {
      write.resolve({
        ok: true,
        loan: illustrativeLoan({ returnedOn: loanStoryBoundary.today, state: 'returned', revision: 4 }),
        boundary: loanStoryBoundary,
      });
      await Promise.resolve();
    });
    expect(row.textContent).toContain(m.library_loans_receipt());
    expect(row.querySelector('section')?.hidden).toBe(closeReview);
    expect(document.activeElement === destination).toBe(true);
  } finally {
    await view.close();
  }
});

test('first conflict offers an explicit fresh read; a changed source clears the selected draft', async () => {
  let refreshed = 0;
  respond = async () => ({ ok: false, reason: 'conflict' });
  const page = source();
  const view = await mount(
    <LoansPage
      page={page}
      address={address}
      originating={origin}
      onRefresh={() => {
        refreshed++;
      }}
    />,
  );
  try {
    await click(button(view.host, m.library_loans_inspect()));
    await click(button(view.host, m.library_loans_return()));
    await submit(view.host);
    expect(view.host.querySelector('li')!.textContent).toContain(m.library_loans_conflict());
    expect(view.host.textContent).not.toContain(m.library_loans_retry_exact());
    await click(button(view.host, m.library_loans_refresh()));
    expect(refreshed).toBe(1);
    // Accepting a fresh read replaces the per-read guard in the same visit.
    const nextOrigin = { ...origin, isCurrent: () => true };
    await view.render(<LoansPage page={source()} address={address} originating={nextOrigin} onRefresh={() => {}} />);
    expect(document.activeElement).toBe(view.host.querySelector('h2'));
    expect(view.host.querySelectorAll(commandForm)).toHaveLength(0);
    expect(view.host.textContent).not.toContain(m.library_loans_conflict());
  } finally {
    await view.close();
  }
});

test('returned and concealed context use supplied facts without new commands or guessed identity', async () => {
  const page = { ...source(), ...illustrativeLoanPage('history') };
  const history = await mount(
    <LoansPage page={page} address={{ ...address, filter: 'history' }} originating={origin} onRefresh={() => {}} />,
  );
  try {
    expect(history.host.textContent).toContain(m.library_loans_copy_deleted());
    expect(history.host.textContent).toContain(m.library_loans_copy_missing());
    await click(button(history.host, m.library_loans_inspect()));
    expect(history.host.querySelectorAll(commandForm)).toHaveLength(0);
    expect(
      [...history.host.querySelectorAll('button')].some((item) => item.textContent === m.library_loans_return()),
    ).toBe(false);
  } finally {
    await history.close();
  }
  const concealed = await mount(
    <LoansPage
      page={{ ...source(), ...illustrativeLoanPage('concealed') }}
      address={address}
      originating={origin}
      onRefresh={() => {}}
    />,
  );
  try {
    expect(concealed.host.textContent).toContain(m.library_loans_counterparty_concealed());
    expect(concealed.host.textContent).toContain(m.library_loans_context_withheld());
    await click(button(concealed.host, m.library_loans_inspect(), 1));
    await click(button(concealed.host, m.library_loans_return()));
    const form = concealed.host.querySelector(commandForm)!;
    expect(form.textContent).toContain(m.library_loans_borrowed_from());
    expect(form.textContent).toContain(m.library_loans_counterparty_concealed());
    expect(form.textContent).toContain(m.library_loans_gave_back_on());
    expect(concealed.host.querySelector('a[href*="/people/"]')).toBeNull();
  } finally {
    await concealed.close();
  }
});

test('create snapshots the supplied exact copy and response day without trimming the private name', async () => {
  const first = deferred<LoanWriteResult>();
  const retry = deferred<LoanWriteResult>();
  respond = () => (calls.length === 1 ? first.promise : retry.promise);
  const view = await mount(
    <LoanControls
      copy={{
        id: 'exact-copy',
        revision: 19,
        status: 'owned',
        kind: 'physical',
        subject: null,
        location: 'Reading room',
        note: 'Cloth binding',
        source: null,
        acquiredOn: null,
        disposedOn: null,
        idempotencyKey: 'copy-key',
      }}
      today="2026-11-14"
      originating={origin}
      onRefresh={() => {}}
    />,
  );
  try {
    await click(button(view.host, m.library_loans_create()));
    const input = view.host.querySelector('input:not([type="hidden"])') as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(
        input,
        '  Private name 雪  ',
      );
      input.dispatchEvent(new window.Event('input', { bubbles: true }));
      input.dispatchEvent(new window.Event('change', { bubbles: true }));
    });
    const heading = view.host.querySelector(`${commandForm} h4`);
    expect(view.host.querySelector(commandForm)?.textContent).toContain('Cloth binding');
    const save = button(view.host, m.library_loans_submit());
    await act(async () => save.focus());
    await submit(view.host);
    expect(save.isConnected).toBe(false);
    expect(document.activeElement === heading).toBe(true);
    await act(async () => first.resolve({ ok: false, reason: 'unavailable' }));
    const retryButton = button(view.host, m.library_loans_retry_exact());
    await act(async () => retryButton.focus());
    await click(retryButton);
    expect(retryButton.isConnected).toBe(false);
    expect(document.activeElement === heading).toBe(true);
    expect(calls[0]!.data).toMatchObject({
      copyId: 'exact-copy',
      copyRevision: 19,
      startedOn: '2026-11-14',
      counterparty: { kind: 'name', name: '  Private name 雪  ' },
    });
    expect(calls[1]!.data).toEqual(calls[0]!.data);
    await act(async () =>
      retry.resolve({
        ok: true,
        loan: illustrativeLoan({ copyId: 'exact-copy' }),
        boundary: loanStoryBoundary,
      }),
    );
    expect(document.activeElement?.textContent).toBe(m.library_loans_receipt());
  } finally {
    await view.close();
  }
});

test('denial retires visible rows and paging even when the prior window was populated', async () => {
  const page = source();
  const view = await mount(
    <LoansPage
      page={{ ...page, inventoryState: 'forbidden', next: 'private-next' }}
      address={address}
      originating={origin}
      onRefresh={() => {}}
    />,
  );
  try {
    expect(view.host.textContent).toContain(m.library_loans_forbidden());
    expect(view.host.textContent).not.toContain(page.items[0]!.loan.copyId);
    expect(view.host.querySelector('li')).toBeNull();
    expect(view.host.innerHTML).not.toContain('private-next');
    expect(view.host.textContent).not.toContain(m.library_loans_create());
  } finally {
    await view.close();
  }
});
