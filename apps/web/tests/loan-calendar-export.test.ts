import { expect, test } from 'bun:test';
import { loanCalendarEvent } from '../src/library/loan-calendar-export';

const loan = {
  id: '00000000-0000-7000-8000-000000000001',
  state: 'due' as const,
  returnedOn: null,
  dueOn: '2028-02-29',
  counterparty: 'Private counterparty',
  copyId: 'Private copy',
};

test('a private all-day loan event keeps the exact Gregorian day and stable UID', () => {
  const output = loanCalendarEvent(loan, '歸還, 書', new Date('2028-02-28T16:00:00Z'))!;
  expect(output).toContain('DTSTART;VALUE=DATE:20280229\r\n');
  expect(output).toContain(`UID:loan-${loan.id}@rezics.com\r\n`);
  expect(output).toContain('SUMMARY:歸還\\, 書\r\n');
  expect(output).not.toContain(loan.counterparty);
  expect(output).not.toContain(loan.copyId);
  expect(loanCalendarEvent(loan, 'New title', new Date('2028-03-01T00:00:00Z'))).toContain(
    `UID:loan-${loan.id}@rezics.com\r\n`,
  );
});

test('closed, voided, undated, and invalid dates produce no calendar event', () => {
  expect(loanCalendarEvent({ ...loan, state: 'returned' }, 'Loan due')).toBeNull();
  expect(loanCalendarEvent({ ...loan, state: 'voided' }, 'Loan due')).toBeNull();
  expect(loanCalendarEvent({ ...loan, state: 'undated', dueOn: null }, 'Loan due')).toBeNull();
  expect(loanCalendarEvent({ ...loan, state: 'undated' }, 'Loan due')).toBeNull();
  expect(loanCalendarEvent({ ...loan, returnedOn: '2028-02-27' }, 'Loan due')).toBeNull();
  expect(loanCalendarEvent({ ...loan, dueOn: '2029-02-29' }, 'Loan due')).toBeNull();
});
