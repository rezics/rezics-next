import type { Loan } from '@rezics/client';
import { isCalendarDate } from '@rezics/filter';

type CalendarLoan = Pick<Loan, 'id' | 'dueOn' | 'returnedOn' | 'state'>;

function summaryLine(title: string) {
  const escaped = title
    .replaceAll('\\', '\\\\')
    .replace(/\r\n?|\n/g, '\\n')
    .replace(/\p{Cc}/gu, '')
    .replace(/[,;]/g, '\\$&');
  const encoder = new TextEncoder();
  let line = 'SUMMARY:';
  let bytesOnLine = line.length;
  // Fold at UTF-8 character boundaries, counting the continuation space.
  for (const character of escaped) {
    const bytes = encoder.encode(character).length;
    if (bytesOnLine + bytes > 75) {
      line += '\r\n ';
      bytesOnLine = 1;
    }
    line += character;
    bytesOnLine += bytes;
  }
  return line;
}

export function loanCalendarDate(loan: CalendarLoan): string | null {
  if ((loan.state !== 'due' && loan.state !== 'overdue') || loan.returnedOn !== null || loan.dueOn?.length !== 10)
    return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(loan.dueOn);
  if (!match) return null;
  const year = Number(match[1]);
  if (year === 0 || !isCalendarDate({ year, month: Number(match[2]), day: Number(match[3]) })) return null;
  return `${match[1]}${match[2]}${match[3]}`;
}

export function loanCalendarEvent(loan: CalendarLoan, title: string, createdAt = new Date()): string | null {
  const date = loanCalendarDate(loan);
  if (!date || !title.trim()) return null;
  const stamp = createdAt
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//REZICS//Library Loans//EN',
    'BEGIN:VEVENT',
    `UID:loan-${encodeURIComponent(loan.id)}@rezics.com`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${date}`,
    summaryLine(title.trim()),
    'CLASS:PRIVATE',
    'TRANSP:TRANSPARENT',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}

export function downloadLoanCalendar(loan: CalendarLoan, title: string) {
  const text = loanCalendarEvent(loan, title);
  if (!text) return;
  const anchor = document.createElement('a');
  const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
  try {
    anchor.href = url;
    anchor.download = 'loan-due.ics';
    document.body.append(anchor);
    anchor.click();
  } finally {
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
