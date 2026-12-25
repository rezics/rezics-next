import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient, requestLocale } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import { prepareSession, requestCsrfToken, sessionSubject, viewerCredential } from '../session/request';
import { readCopyPage, copySubjectOf } from './copies-read';
import { loanAddressId, loanCalendarDay, loansAddress, loansReadQuery, type LoansAddress } from './loans-query';
import {
  extendLoan,
  loadExactLoan,
  loadLoansPage,
  returnLoan,
  submitLoan,
  voidLoan,
  type ExactLoanResult,
  type LoansPageData,
  type LoanWriteResult,
} from './loans-read';

export type LoansCurrentRead = { sessionSubject: string | null; requested: LoansAddress; page: LoansPageData };
export type ExactLoanCurrentRead = {
  sessionSubject: string | null;
  id: string | null;
  locale: string;
  result: ExactLoanResult;
};

async function loansPageBody(input: unknown): Promise<LoansCurrentRead> {
  const request = getRequest();
  const requested = loansAddress(input, requestLocale(request) ?? 'en');
  const { cursor, ...filters } = loansReadQuery(requested);
  if (requested.issue) {
    const refused = await prepareSession(request, env as Partial<SessionEnv>);
    return {
      sessionSubject: refused ? null : (sessionSubject(request) ?? null),
      requested,
      page: {
        signedIn: !!sessionSubject(request),
        ...filters,
        requestedCursor: requested.cursor,
        boundary: null,
        items: [],
        next: null,
      },
    };
  }
  const page = await loadLoansPage(kernelClient(requested.locale), request, env as Partial<SessionEnv>, {
    ...filters,
    ...(cursor ? { cursor } : {}),
  });
  const subject = sessionSubject(request);
  const credential = viewerCredential(request);
  if (!page.signedIn || !subject || !credential)
    return {
      sessionSubject: null,
      requested,
      page: { ...page, signedIn: false, items: [], next: null, csrfToken: null },
    };
  // One bounded owner window, never a scan or a point read per loan. Exact review still reads independently.
  const visible = page.items.filter(
    ({ copy, loan }) =>
      loan.viewer.state === 'owner' &&
      copy.id === loan.copyId &&
      copy.state === 'available' &&
      copy.context.state === 'available',
  );
  if (visible.length) {
    const inventory = await readCopyPage(kernelClient(requested.locale), credential, {}).catch(() => null);
    for (const item of visible) {
      const copy = inventory?.copies.find((row) => row.id === item.loan.copyId && row.revision === item.copy.revision);
      if (!copy) continue;
      item.holding = { subject: copySubjectOf(copy.subject), location: copy.location, note: copy.note };
    }
  }
  return {
    sessionSubject: subject,
    requested,
    page: { ...page, csrfToken: requestCsrfToken(request) },
  };
}

export const readLoansCurrent = createServerFn({ method: 'GET' })
  .validator((input: unknown) => input)
  .handler(async ({ data }): Promise<LoansCurrentRead> => {
    setResponseHeader('cache-control', 'private, no-store');
    return loansPageBody(data);
  });

export const readExactLoanCurrent = createServerFn({ method: 'GET' })
  .validator((input: unknown) => input)
  .handler(async ({ data }): Promise<ExactLoanCurrentRead> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = new Request(getRequest());
    const locale = requestLocale(request) ?? 'en';
    const id = loanAddressId(data && typeof data === 'object' && 'id' in data ? data.id : null) ?? null;
    if (!id || request.headers.has('authorization')) {
      return { sessionSubject: null, id, locale, result: { state: id ? 'forbidden' : 'unavailable' } };
    }
    const result = await loadExactLoan(kernelClient(locale), request, env as Partial<SessionEnv>, id);
    const subject = viewerCredential(request) ? (sessionSubject(request) ?? null) : null;
    return {
      sessionSubject: subject,
      id,
      locale,
      result: result.state !== 'ready' || subject ? result : { state: 'unavailable' },
    };
  });

export const createLoan = createServerFn({ method: 'POST' })
  .validator((input: unknown) => input)
  .handler(async ({ data }): Promise<LoanWriteResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    return submitLoan(kernelClient(), getRequest(), env as Partial<SessionEnv>, data);
  });

export const updateLoanDue = createServerFn({ method: 'POST' })
  .validator((input: unknown) => input)
  .handler(async ({ data }): Promise<LoanWriteResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    return extendLoan(kernelClient(), getRequest(), env as Partial<SessionEnv>, data);
  });

export const completeLoan = createServerFn({ method: 'POST' })
  .validator((input: unknown) => input)
  .handler(async ({ data }): Promise<LoanWriteResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    return returnLoan(kernelClient(), getRequest(), env as Partial<SessionEnv>, data);
  });

export const voidRecordedLoan = createServerFn({ method: 'POST' })
  .validator((input: unknown) => input)
  .handler(async ({ data }): Promise<LoanWriteResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    return voidLoan(kernelClient(), getRequest(), env as Partial<SessionEnv>, data);
  });

export type OpenCopyLoanOutcome =
  | { kind: 'found'; item: LoansPageData['items'][number] }
  | { kind: 'continuation'; cursor: string }
  | { kind: 'exhausted' };

export type OpenCopyLoanRead = {
  sessionSubject: string | null;
  copyId: string | null;
  requestedCursor?: string | null;
  page: LoansPageData;
  item: LoansPageData['items'][number] | null;
  outcome?: OpenCopyLoanOutcome | null;
};

export const readOpenCopyLoan = createServerFn({ method: 'GET' })
  .validator((input: unknown) => input)
  .handler(async ({ data }): Promise<OpenCopyLoanRead> => {
    setResponseHeader('cache-control', 'private, no-store');
    const copyId =
      data && typeof data === 'object' && 'copyId' in data && typeof data.copyId === 'string' ? data.copyId : null;
    const request = getRequest();
    const address = loansAddress(
      {
        filter: 'open',
        ...(data && typeof data === 'object' && 'cursor' in data ? { cursor: data.cursor } : {}),
      },
      requestLocale(request) ?? 'en',
    );
    const requestedCursor = address.issue ? null : address.cursor;
    if (address.issue) {
      const refused = await prepareSession(request, env as Partial<SessionEnv>);
      const subject = sessionSubject(request);
      const credential = viewerCredential(request);
      return {
        sessionSubject: refused || !subject || !credential ? null : subject,
        copyId,
        requestedCursor,
        page: {
          signedIn: !refused && !!subject && !!credential,
          filter: 'open',
          requestedCursor,
          inventoryState: 'unavailable',
          boundary: null,
          items: [],
          next: null,
        },
        item: null,
        outcome: null,
      };
    }
    const page = await loadLoansPage(kernelClient(address.locale), request, env as Partial<SessionEnv>, {
      filter: 'open',
      ...(address.cursor !== null ? { cursor: address.cursor } : {}),
      limit: 100,
    });
    const subject = sessionSubject(request);
    const credential = viewerCredential(request);
    if (!page.signedIn || !subject || !credential)
      return {
        sessionSubject: null,
        copyId,
        requestedCursor,
        page: { ...page, signedIn: false, items: [], next: null },
        item: null,
        outcome: null,
      };
    const item = copyId ? (page.items.find((row) => row.loan.copyId === copyId) ?? null) : null;
    const outcome =
      !page.inventoryState && page.boundary && copyId
        ? item
          ? { kind: 'found' as const, item }
          : page.next !== null
            ? { kind: 'continuation' as const, cursor: page.next }
            : { kind: 'exhausted' as const }
        : null;
    return {
      sessionSubject: subject,
      copyId,
      requestedCursor,
      page: { ...page, csrfToken: requestCsrfToken(request) },
      item,
      outcome,
    };
  });

/** The inventory needs no names, loan IDs or actions. Commands always use a fresh exact review. */
export type CopyLoanSummary = {
  copyId: string;
  direction: 'lent' | 'borrowed';
  dueOn: string | null;
  overdue: boolean;
};

export const readCopyLoanSummaries = createServerFn({ method: 'GET' })
  .validator((input: { cursor?: string }) => input)
  .handler(
    async ({
      data,
    }): Promise<{
      sessionSubject: string;
      cursor: string | null;
      open: CopyLoanSummary[];
      unavailable?: true;
      next: string | null;
    } | null> => {
      setResponseHeader('cache-control', 'private, no-store');
      const request = new Request(getRequest());
      const address = loansAddress({ filter: 'open', cursor: data?.cursor }, requestLocale(request) ?? 'en');
      if (address.issue || request.headers.has('authorization')) return null;
      const page = await loadLoansPage(kernelClient(address.locale), request, env as Partial<SessionEnv>, {
        filter: 'open',
        limit: 100,
        ...(address.cursor ? { cursor: address.cursor } : {}),
      });
      const subject = viewerCredential(request) && sessionSubject(request);
      if (!subject || !page.signedIn || page.requestedCursor !== address.cursor) return null;
      if (page.inventoryState === 'unavailable')
        return { sessionSubject: subject, cursor: address.cursor, unavailable: true, open: [], next: null };
      if (
        page.inventoryState ||
        !page.boundary ||
        page.items.some(
          ({ loan, copy }) =>
            !loanAddressId(loan.copyId) ||
            loan.copyId !== copy.id ||
            copy.state !== 'available' ||
            loan.viewer.state !== 'owner' ||
            (loan.direction !== 'lent' && loan.direction !== 'borrowed') ||
            (loan.dueOn !== null && !loanCalendarDay(loan.dueOn)),
        )
      )
        return null;
      return {
        sessionSubject: subject,
        cursor: address.cursor,
        open: page.items.map(({ loan }) => ({
          copyId: loan.copyId,
          direction: loan.direction,
          dueOn: loan.dueOn,
          overdue: loan.state === 'overdue',
        })),
        next: page.next,
      };
    },
  );
