import { loanCalendarDay } from './loans-query';

// Validated Gregorian days at UTC midnight, including four-digit years below 0100.
const midnight = (day: string) => Date.parse(`${day}T00:00:00Z`);
const dayLength = 86_400_000;

export function shiftLoanDay(day: string, offset: number) {
  if (!loanCalendarDay(day)) return;
  const target = new Date(midnight(day) + offset * dayLength);
  if (target.getUTCFullYear() < 1 || target.getUTCFullYear() > 9999) return;
  return target.toISOString().slice(0, 10);
}

export function loanInterval(day: string, today: string, locale: string) {
  if (!loanCalendarDay(day) || !loanCalendarDay(today) || day === today) return;
  return new Intl.RelativeTimeFormat(locale).format((midnight(day) - midnight(today)) / dayLength, 'day');
}

export function loanWeek(today: string, saved: string) {
  if (!loanCalendarDay(today) || !loanCalendarDay(saved)) return;
  return shiftLoanDay(saved > today ? saved : today, 7);
}
