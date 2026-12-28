import { sharedCollectionMemberReturn } from '../../../../subject/collection-return';
import { readingDay } from '@rezics/operations/resource';
import { dayBeforeAlarm, foldContentLine, summaryLine } from '../../../calendar-lines';
export type Reading = {
  collectionId: string;
  memberId: string;
  href: string;
  title: string;
  day: string;
  chapter: string;
};

/** A private all-day snapshot. Only the occurrence link resolves later changes. */
export function readingCalendarFile(readings: readonly Reading[], origin: string, reminder?: string) {
  if (!readings.length || readings.length > 12 || new Set(readings.map((row) => row.memberId)).size !== readings.length)
    throw new Error('Invalid reading selection');
  const stamp = new Date()
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//REZICS//Collection reading//EN',
    ...readings.flatMap(({ collectionId, memberId, href, title, day, chapter }) => {
      const link = new URL(href, origin);
      if (
        !readingDay(day) ||
        collectionId !== readings[0]!.collectionId ||
        link.origin !== origin ||
        link.username ||
        link.password ||
        !sharedCollectionMemberReturn(link) ||
        !link.pathname.endsWith('/collections/' + collectionId + '/members/' + memberId)
      )
        throw new Error('Invalid reading date or address');
      link.hash = 'collection-member-' + memberId;
      link.search = '';
      return [
        'BEGIN:VEVENT',
        foldContentLine(`UID:collection-reading-${collectionId}-${memberId}@rezics.com`),
        `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${day.replaceAll('-', '')}`,
        summaryLine(`${title} · ${chapter}`),
        foldContentLine('URL:' + link.href),
        'CLASS:PRIVATE',
        'TRANSP:TRANSPARENT',
        ...(reminder ? dayBeforeAlarm(reminder) : []),
        'END:VEVENT',
      ];
    }),
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}
