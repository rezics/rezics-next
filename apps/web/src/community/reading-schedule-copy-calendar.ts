import { downloadLocalBlob } from '../shell/local-download';
import { dayBeforeAlarm, foldContentLine } from '../library/calendar-lines';
import * as v from 'valibot';
import { readReadingSchedule, type ReadingScheduleEntry } from './reading-schedule';

export type AgendaMeeting = Pick<ReadingScheduleEntry, 'id' | 'date' | 'reading'> & { title: string };

// Validate the same bounded dates and distinct meeting IDs as the schedule, without needing Edition IDs.
export function calendarSelection(realmId: string | null, meetings: readonly AgendaMeeting[] | undefined) {
  if (!realmId || !v.is(v.pipe(v.string(), v.uuid()), realmId) || !meetings?.length) return;
  const entries = meetings.map(({ id, date, reading }) => ({ id, date, reading, edition: null }));
  if (!readReadingSchedule(entries)) return;
  // Keep the preview's links and the rest of each source row out of the download.
  return { realmId, meetings: meetings.map(({ id, date, title, reading }) => ({ id, date, title, reading })) };
}

function calendarText(value: string) {
  return value
    .replaceAll('\\', '\\\\')
    .replace(/\r\n?|[\n\u0085\u2028\u2029]/gu, '\\n')
    .replace(/\p{Cc}/gu, ' ')
    .replace(/[,;]/gu, '\\$&');
}

export function readingAgendaFile(
  { realmId, meetings }: NonNullable<ReturnType<typeof calendarSelection>>,
  reminder?: string,
) {
  const created = new Date()
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//REZICS//Reading Club//EN'];
  for (const { id, date, title, reading } of meetings) {
    lines.push(
      'BEGIN:VEVENT',
      foldContentLine(`UID:reading-${realmId}-${id}@rezics.com`),
      `DTSTAMP:${created}`,
      `DTSTART;VALUE=DATE:${date.replaceAll('-', '')}`,
      foldContentLine(`SUMMARY:${calendarText(title)}`),
      ...(reading ? [foldContentLine(`DESCRIPTION:${calendarText(reading)}`)] : []),
      'CLASS:PRIVATE',
      'TRANSP:TRANSPARENT',
      ...(reminder ? dayBeforeAlarm(reminder) : []),
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR', '');
  return lines.join('\r\n');
}

export function downloadAgenda(calendar: NonNullable<ReturnType<typeof calendarSelection>>, reminder?: string) {
  const file = new Blob([readingAgendaFile(calendar, reminder)], { type: 'text/calendar;charset=utf-8' });
  downloadLocalBlob(file, 'reading-agenda.ics');
}
