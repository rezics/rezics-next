import { foldContentLine, summaryLine } from './calendar-lines';
import type { Loan } from '@rezics/client';
import type { Locale } from '../paraglide/runtime.js';
import { exactLoanHref, loanAddressId, loanCalendarDay } from './loans-query';
import { shiftLoanDay } from './loan-days';

type CalendarLoan = Pick<Loan, 'id' | 'dueOn' | 'returnedOn' | 'state' | 'revision'>;
type CalendarLink = { origin: string; locale: Locale };
export const calendarLimit = 100;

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

export function loanCalendarFile(
  events: readonly { loan: CalendarLoan; title: string }[],
  createdAt = new Date(),
  link?: CalendarLink,
): string | null {
  if (!events.length || events.length > calendarLimit) return null;
  const stamp = createdAt
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//REZICS//Library Loans//EN'];
  const seen = new Set<string>();
  for (const { loan, title } of events) {
    const date = loanCalendarDate(loan);
    const id = loanAddressId(loan.id);
    if (!date || !loan.dueOn || !id || seen.has(id) || !title.trim()) return null;
    if (!Number.isSafeInteger(loan.revision) || loan.revision < 1 || loan.revision > 2147483647) return null;
    seen.add(id);
    const url = link && calendarLoanUrl(id, link);
    const end = shiftLoanDay(loan.dueOn, 1);
    lines.push(
      'BEGIN:VEVENT',
      `UID:loan-${id}@rezics.com`,
      `SEQUENCE:${loan.revision - 1}`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${date}`,
      // An exclusive year 10000 is not an iCalendar DATE.
      end ? `DTEND;VALUE=DATE:${end.replaceAll('-', '')}` : 'DURATION:P1D',
      summaryLine(title.trim()),
      ...(url ? [foldContentLine(`URL:${url}`)] : []),
      'CLASS:PRIVATE',
      'TRANSP:TRANSPARENT',
      'END:VEVENT',
    );
  }
  return [...lines, 'END:VCALENDAR', ''].join('\r\n');
}

export function loanCalendarEvent(loan: CalendarLoan, title: string, createdAt = new Date(), link?: CalendarLink) {
  return loanCalendarFile([{ loan, title }], createdAt, link);
}
