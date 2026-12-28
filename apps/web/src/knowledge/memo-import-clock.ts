import { memoInstant } from './memo';
import { day, midnight } from './memo-days';

export type ClockChoice = { offset: string; instant: string; journalDay: string };

export function validOffset(value: string) {
  if (!/^[+-]\d\d:[0-5]\d$/.test(value) || value === '-00:00') return false;
  return value.slice(1) <= (value[0] === '-' ? '12:00' : '14:00');
}

/** The validated flomo wall clock has no zone. Only an explicit offset supplies the instant. */
export function interpretClock(clock: string, offset: string): ClockChoice | undefined {
  if (!validOffset(offset)) return;
  const label = clock.replace(' ', 'T') + '.000';
  if (!memoInstant(label + 'Z')) return;
  const time = Date.parse(label + offset);
  if (!Number.isFinite(time) || time > Date.now()) return;
  const instant = new Date(time).toISOString();
  if (!memoInstant(instant)) return;
  const journalDay = day(instant);
  // Match the Journal's first navigable day and its half-open local search interval.
  if (journalDay < '0001-01-02' || instant < midnight(journalDay) || instant >= midnight(journalDay, true)) return;
  return { offset, instant, journalDay };
}

export function currentClock(choice: ClockChoice) {
  return Date.parse(choice.instant) <= Date.now() && day(choice.instant) === choice.journalDay;
}
