import { expect, test } from 'bun:test';
import { loanCalendarEvent, loanCalendarFile } from '../src/library/loan-calendar-export';

const loan = {
  id: '00000000-0000-7000-8000-000000000001',
  revision: 1,
  state: 'due' as const,
  returnedOn: null,
  dueOn: '2028-02-29',
  counterparty: 'Private counterparty',
  copyId: 'Private copy',
};

test('a private all-day loan event keeps the exact Gregorian day and stable UID', () => {
  const output = loanCalendarEvent(loan, '歸還, 書', new Date('2028-02-28T16:00:00Z'))!;
  expect(output).toContain('DTSTART;VALUE=DATE:20280229\r\n');
  expect(output).toContain('DTEND;VALUE=DATE:20280301\r\n');
  expect(output).toContain(`UID:loan-${loan.id}@rezics.com\r\n`);
  expect(output).toContain('SUMMARY:歸還\\, 書\r\n');
  expect(output).not.toContain('\r\nURL:');
  expect(output).not.toContain(loan.counterparty);
  expect(output).not.toContain(loan.copyId);
  const renewed = loanCalendarEvent({ ...loan, revision: 2, dueOn: '2028-12-31' }, 'New title')!;
  expect(renewed).toContain(`UID:loan-${loan.id}@rezics.com\r\n`);
  expect(renewed).toContain('SEQUENCE:1\r\n');
  expect(renewed).toContain('DTEND;VALUE=DATE:20290101\r\n');
});

test('opting in adds only a folded URI for the same exact Loan and interface locale', () => {
  const origin = 'https://lending.example.test';
  const title = '歸還, 書；Return\\\r\n書'.repeat(8);
  const stamp = new Date('2028-02-28T16:00:00Z');
  const output = loanCalendarEvent(loan, title, stamp, { origin, locale: 'zh-Hant' })!;
  const url = `URL:${origin}/zh-Hant/library/loans/${loan.id}\r\n`;
  const encoder = new TextEncoder();
  expect(output).toMatch(/\r\nURL:[^\r]+\r\n [^\r]+\r\n/);
  expect(output.split('\r\n').every((line) => encoder.encode(line).byteLength <= 75)).toBe(true);
  const unfolded = output.replaceAll('\r\n ', '');
  expect(unfolded).toContain(url);
  expect(unfolded.replace(url, '')).toBe(loanCalendarEvent(loan, title, stamp)!.replaceAll('\r\n ', ''));
});

test('unexpected origins and malformed loan addresses never create an event URL', () => {
  const stamp = new Date('2028-02-28T16:00:00Z');
  const ordinary = loanCalendarEvent(loan, 'Loan due', stamp);
  for (const origin of [
    'null',
    '//site.test',
    'capacitor://localhost',
    'file:///private',
    'https://account:credential@site.test',
    'https://site.test/unexpected',
    'https://site.test?session=credential',
    'https://site.test#unexpected',
    'https://site.test\r\nDESCRIPTION:injected',
  ]) {
    expect(loanCalendarEvent(loan, 'Loan due', stamp, { origin, locale: 'en' })).toBe(ordinary);
  }
  const malformed = { ...loan, id: `${loan.id}/unexpected?session=credential` };
  expect(loanCalendarEvent(malformed, 'Loan due', stamp, { origin: 'https://site.test', locale: 'en' })).toBeNull();
});

test('closed, voided, undated, and invalid dates produce no calendar event', () => {
  expect(loanCalendarEvent({ ...loan, state: 'returned' }, 'Loan due')).toBeNull();
  expect(loanCalendarEvent({ ...loan, state: 'voided' }, 'Loan due')).toBeNull();
  expect(loanCalendarEvent({ ...loan, state: 'undated', dueOn: null }, 'Loan due')).toBeNull();
  expect(loanCalendarEvent({ ...loan, state: 'undated' }, 'Loan due')).toBeNull();
  expect(loanCalendarEvent({ ...loan, returnedOn: '2028-02-27' }, 'Loan due')).toBeNull();
  expect(loanCalendarEvent({ ...loan, dueOn: '2029-02-29' }, 'Loan due')).toBeNull();
});

test('same-day loans stay separate and a bad selection never becomes a partial file', () => {
  const first = { loan: { ...loan, dueOn: '9999-12-31' }, title: 'Loan due' };
  const second = { ...first, loan: { ...first.loan, id: '00000000-0000-7000-8000-000000000002' } };
  const file = loanCalendarFile([first, second])!;
  expect(file.match(/BEGIN:VCALENDAR/g)).toHaveLength(1);
  expect(file.match(/BEGIN:VEVENT/g)).toHaveLength(2);
  expect(file.match(/DURATION:P1D/g)).toHaveLength(2);
  expect(file).not.toContain('DTEND');
  expect(file).toContain(`UID:loan-${second.loan.id}@rezics.com`);
  expect(loanCalendarFile([first, first])).toBeNull();
  expect(loanCalendarFile([first, { ...second, loan: { ...second.loan, state: 'returned' } }])).toBeNull();
});
