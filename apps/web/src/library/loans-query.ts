import { isCalendarDate } from '@rezics/filter';
import { isLocale } from '../paraglide/runtime.js';

export type LoansFilter = 'open' | 'history';
export type LoanDirection = 'borrowed' | 'lent';
export type LoansQuery = { filter?: unknown; direction?: unknown; dueThrough?: unknown; cursor?: unknown };
export type LoansFilters = {
  filter: LoansFilter;
  direction?: LoanDirection;
  dueThrough?: string;
};
export type LoansAddress = LoansFilters & {
  cursor: string | null;
  locale: string;
  issue?: 'filter' | 'direction' | 'dueThrough' | 'cursor';
};

const absent = (value: unknown) => value === undefined || value === '';
const loanIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function loanAddressId(value: unknown): string | undefined {
  return typeof value === 'string' && value.length === 36 && loanIdPattern.test(value)
    ? value.toLowerCase()
    : undefined;
}

export function exactLoanHref(id: unknown, locale: string): string | undefined {
  const loanId = loanAddressId(id);
  return loanId && isLocale(locale) ? `/${locale}/library/loans/${loanId}` : undefined;
}

export function loanCalendarDay(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length !== 10) return undefined;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return undefined;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return year >= 1 && year <= 9999 && isCalendarDate({ year, month, day }) ? value : undefined;
}

export function loansQuery(input: unknown): LoansQuery {
  if (!input || typeof input !== 'object') return {};
  const record = input as Record<string, unknown>;
  return {
    ...(record.filter !== undefined ? { filter: record.filter } : {}),
    ...(record.direction !== undefined ? { direction: record.direction } : {}),
    ...(record.dueThrough !== undefined ? { dueThrough: record.dueThrough } : {}),
    ...(record.cursor !== undefined ? { cursor: record.cursor } : {}),
  };
}

export function loansAddress(input: unknown, locale: string): LoansAddress {
  const query = loansQuery(input);
  const filter = query.filter === 'history' ? 'history' : 'open';
  const filterValid = absent(query.filter) || query.filter === 'open' || query.filter === 'history';
  const direction = query.direction === 'borrowed' || query.direction === 'lent' ? query.direction : undefined;
  const dueThrough = filter === 'open' ? loanCalendarDay(query.dueThrough) : undefined;
  const cursorValid = absent(query.cursor) || (typeof query.cursor === 'string' && query.cursor.length <= 4096);
  const issue = !filterValid
    ? 'filter'
    : !absent(query.direction) && !direction
      ? 'direction'
      : !absent(query.dueThrough) && !dueThrough
        ? 'dueThrough'
        : !cursorValid
          ? 'cursor'
          : undefined;
  return {
    filter,
    ...(direction ? { direction } : {}),
    ...(dueThrough ? { dueThrough } : {}),
    cursor: typeof query.cursor === 'string' && query.cursor !== '' ? query.cursor : null,
    locale,
    ...(issue ? { issue } : {}),
  };
}

export function sameLoansAddress(a: LoansAddress, b: LoansAddress): boolean {
  return (
    a.filter === b.filter &&
    a.direction === b.direction &&
    a.dueThrough === b.dueThrough &&
    a.cursor === b.cursor &&
    a.locale === b.locale &&
    a.issue === b.issue
  );
}

/** The first page for these predicates. History keeps the direction and has no due-day predicate. */
export function loansFirstSearch(address: LoansFilters, filter = address.filter) {
  return {
    ...(filter === 'history' ? { filter } : {}),
    ...(address.direction ? { direction: address.direction } : {}),
    ...(filter === 'open' && address.dueThrough ? { dueThrough: address.dueThrough } : {}),
  };
}

export function loansReadQuery(address: LoansAddress) {
  return {
    ...loansFirstSearch(address),
    filter: address.filter,
    ...(address.cursor ? { cursor: address.cursor } : {}),
  };
}
