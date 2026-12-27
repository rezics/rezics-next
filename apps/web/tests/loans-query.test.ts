import { expect, test } from 'bun:test';
import { loanWeek, shiftLoanDay } from '../src/library/loan-days';
import {
  loansAddress,
  loansFirstSearch,
  loansQuery,
  loansReadQuery,
  sameLoansAddress,
} from '../src/library/loans-query';

test('loan addresses keep open/history filters and refuse unknown predicates without widening', () => {
  expect(loansQuery({ filter: 'history', cursor: 'next+page' })).toEqual({
    filter: 'history',
    cursor: 'next+page',
  });
  expect(loansAddress({}, 'en')).toEqual({ filter: 'open', cursor: null, locale: 'en' });
  expect(loansAddress({ filter: 'history' }, 'ja')).toEqual({
    filter: 'history',
    cursor: null,
    locale: 'ja',
  });
  expect(loansAddress({ filter: 'secret' }, 'en').issue).toBe('filter');
  expect(loansAddress({ cursor: 'x'.repeat(4097) }, 'en').issue).toBe('cursor');
  const current = loansAddress({ filter: 'open', cursor: 'held' }, 'en');
  expect(sameLoansAddress(current, loansAddress({ filter: 'open', cursor: 'held' }, 'en'))).toBe(true);
  expect(sameLoansAddress(current, loansAddress({ filter: 'history', cursor: 'held' }, 'en'))).toBe(false);
});

test('loan directions and exact due days stay in the address and the native request', () => {
  const input = { direction: 'lent', dueThrough: '2028-02-29', cursor: 'opaque+next' };
  const current = loansAddress(input, 'en');
  expect(loansReadQuery(current)).toEqual({ filter: 'open', ...input });
  expect(loansFirstSearch(current)).toEqual({ direction: 'lent', dueThrough: '2028-02-29' });
  expect(loansFirstSearch(current, 'history')).toEqual({ filter: 'history', direction: 'lent' });
  expect(loansAddress({ ...input, filter: 'history' }, 'en').issue).toBe('dueThrough');
  expect(loansAddress({ ...input, dueThrough: '2027-02-29' }, 'en').issue).toBe('dueThrough');
  expect(loansAddress({ ...input, direction: ['lent', 'borrowed'] }, 'en').issue).toBe('direction');
  expect(sameLoansAddress(current, loansAddress({ ...input, direction: 'borrowed' }, 'en'))).toBe(false);
  expect(sameLoansAddress(current, loansAddress({ ...input, dueThrough: '2028-03-01' }, 'en'))).toBe(false);
});

test('loan shortcuts keep complete UTC days and advance from the later agreement', () => {
  expect(shiftLoanDay('0001-01-01', -1)).toBeUndefined();
  expect(shiftLoanDay('0100-01-01', -1)).toBe('0099-12-31');
  expect(shiftLoanDay('2028-03-01', -1)).toBe('2028-02-29');
  expect(loanWeek('2026-11-14', '2026-11-10')).toBe('2026-11-21');
  expect(loanWeek('2026-11-14', '2026-12-28')).toBe('2027-01-04');
  expect(loanWeek('9999-12-10', '9999-12-25')).toBeUndefined();
});
