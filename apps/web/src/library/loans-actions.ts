import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient, requestLocale } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import { prepareSession, requestCsrfToken, sessionSubject, viewerCredential } from '../session/request';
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

export type OpenCopyLoanRead =
  | {
      sessionSubject: string;
      copyId: string;
      boundary: NonNullable<LoansPageData['boundary']>;
      item: LoansPageData['items'][number] | null;
    }
  | { error: 'forbidden' | 'unavailable' };

async function openLoansForCopies(
  request: Request,
  copyIds: string[],
): Promise<
  | { sessionSubject: string; boundary: NonNullable<LoansPageData['boundary']>; items: LoansPageData['items'] }
  | { error: 'forbidden' | 'unavailable' }
> {
  const page = await loadLoansPage(kernelClient(requestLocale(request) ?? 'en'), request, env as Partial<SessionEnv>, {
    filter: 'open',
    copyIds,
  });
  const subject = viewerCredential(request) && sessionSubject(request);
  if (!subject || !page.signedIn || page.inventoryState === 'forbidden') return { error: 'forbidden' };
  if (page.inventoryState || !page.boundary) return { error: 'unavailable' };
  return { sessionSubject: subject, boundary: page.boundary, items: page.items };
}

export const readOpenCopyLoan = createServerFn({ method: 'GET' })
  .validator((input: { copyId: string }) => input)
  .handler(async ({ data }): Promise<OpenCopyLoanRead> => {
    setResponseHeader('cache-control', 'private, no-store');
    const copyId = loanAddressId(data?.copyId);
    if (!copyId) return { error: 'unavailable' };
    const result = await openLoansForCopies(getRequest(), [copyId]);
    if ('error' in result) return result;
    return { sessionSubject: result.sessionSubject, copyId, boundary: result.boundary, item: result.items[0] ?? null };
  });

/** The inventory needs no names, loan IDs or actions. Commands always use a fresh exact review. */
export type CopyLoanSummary = {
  copyId: string;
  direction: 'lent' | 'borrowed';
  dueOn: string | null;
  overdue: boolean;
};

async function selectedOpenLoans(ids: string[]) {
  const request = new Request(getRequest());

  if (
    request.headers.has('authorization') ||
    !Array.isArray(ids) ||
    !ids.length ||
    ids.length > 100 ||
    ids.some((id) => !loanAddressId(id)) ||
    new Set(ids).size !== ids.length
  )
    return null;
  return openLoansForCopies(request, ids);
}

export const readLoanCalendar = createServerFn({ method: 'GET' })
  .validator((input: { copyIds: string[] }) => input)
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const result = await selectedOpenLoans(data?.copyIds);
    if (!result || 'error' in result) return null;
    return {
      sessionSubject: result.sessionSubject,
      open: result.items.map(({ loan, copy }) => ({
        id: loan.id,
        copyId: loan.copyId,
        revision: loan.revision,
        copyRevision: copy.revision,
        direction: loan.direction,
        dueOn: loan.dueOn,
        state: loan.state,
      })),
    };
  });

export const readCopyLoanSummaries = createServerFn({ method: 'GET' })
  .validator((input: { copyIds: string[] }) => input)
  .handler(async ({ data }): Promise<{ sessionSubject: string; open: CopyLoanSummary[] } | null> => {
    setResponseHeader('cache-control', 'private, no-store');
    const result = await selectedOpenLoans(data?.copyIds);
    if (
      !result ||
      'error' in result ||
      result.items.some(
        ({ loan, copy }) =>
          copy.state !== 'available' ||
          (loan.direction !== 'lent' && loan.direction !== 'borrowed') ||
          (loan.dueOn !== null && !loanCalendarDay(loan.dueOn)),
      )
    )
      return null;
    return {
      sessionSubject: result.sessionSubject,
      open: result.items.map(({ loan }) => ({
        copyId: loan.copyId,
        direction: loan.direction,
        dueOn: loan.dueOn,
        overdue: loan.state === 'overdue',
      })),
    };
  });
