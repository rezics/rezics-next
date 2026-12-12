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

const encoder = new TextEncoder();

// RFC 5545 §3.1 counts the continuation space in the next line's 75 octets.
function fold(line: string) {
  let output = '';
  let bytes = 0;
  for (const character of line) {
    const size = encoder.encode(character).length;
    if (bytes + size > 75) {
      output += '\r\n ';
      bytes = 1;
    }
    output += character;
    bytes += size;
  }
  return output;
}

export function downloadAgenda({ realmId, meetings }: NonNullable<ReturnType<typeof calendarSelection>>) {
  const created = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//REZICS//Reading Club//EN'];
  for (const { id, date, title, reading } of meetings) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:reading-${realmId}-${id}@rezics.com`,
      `DTSTAMP:${created}`,
      `DTSTART;VALUE=DATE:${date.replaceAll('-', '')}`,
      `SUMMARY:${calendarText(title)}`,
      ...(reading ? [`DESCRIPTION:${calendarText(reading)}`] : []),
      'CLASS:PRIVATE',
      'TRANSP:TRANSPARENT',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR', '');
  const file = new Blob([lines.map(fold).join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const link = document.createElement('a');
  const url = URL.createObjectURL(file);
  try {
    link.href = url;
    link.download = 'reading-agenda.ics';
    document.body.appendChild(link);
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
