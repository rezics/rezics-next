import type { Loan } from '@rezics/client';
import type { Locale } from '../paraglide/runtime.js';
import { exactLoanHref, loanCalendarDay } from './loans-query';

type CalendarLoan = Pick<Loan, 'id' | 'dueOn' | 'returnedOn' | 'state'>;
type CalendarLink = { origin: string; locale: Locale };

function summaryLine(title: string) {
  const escaped = title
    .replaceAll('\\', '\\\\')
    .replace(/\r\n?|\n/g, '\\n')
    .replace(/\p{Cc}/gu, '')
    .replace(/[,;]/g, '\\$&');
  return foldContentLine(`SUMMARY:${escaped}`);
}

function foldContentLine(content: string) {
  const encoder = new TextEncoder();
  let line = '';
  let bytesOnLine = 0;
  // Fold at UTF-8 character boundaries, counting the continuation space.
  for (const character of content) {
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

function calendarLoanUrl(id: string, link: CalendarLink) {
  const path = exactLoanHref(id, link.locale);
  if (!path) return;
  try {
    const origin = new URL(link.origin);
    if ((origin.protocol !== 'http:' && origin.protocol !== 'https:') || origin.origin !== link.origin) return;
    const target = new URL(path, origin);
    if (target.origin === origin.origin && target.pathname === path) return target.href;
  } catch {
    return;
  }
}

export function loanCalendarDate(loan: CalendarLoan): string | null {
  if ((loan.state !== 'due' && loan.state !== 'overdue') || loan.returnedOn !== null) return null;
  return loanCalendarDay(loan.dueOn)?.replaceAll('-', '') ?? null;
}

export function loanCalendarEvent(
  loan: CalendarLoan,
  title: string,
  createdAt = new Date(),
  link?: CalendarLink,
): string | null {
  const date = loanCalendarDate(loan);
  if (!date || !title.trim()) return null;
  const url = link && calendarLoanUrl(loan.id, link);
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
    ...(url ? [foldContentLine(`URL:${url}`)] : []),
    'CLASS:PRIVATE',
    'TRANSP:TRANSPARENT',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}

export function downloadLoanCalendar(loan: CalendarLoan, title: string, link?: CalendarLink) {
  const text = loanCalendarEvent(loan, title, new Date(), link);
  if (!text) return;
  const anchor = document.createElement('a');
  const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
  try {
    anchor.href = url;
    anchor.download = 'loan-due.ics';
    document.body.appendChild(anchor);
    anchor.click();
  } finally {
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
