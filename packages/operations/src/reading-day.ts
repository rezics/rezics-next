import type { Static } from 'typebox';
import * as T from 'typebox/type';
import { Value } from 'typebox/value';
import { readingDay } from './reading-schedule.ts';
import { FicIdSchema } from './fic.ts';

const closed = { additionalProperties: false } as const;
const day = T.String({ pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' });
const optionalDay = T.Union([day, T.Null()]);
const revision = T.Union([FicIdSchema, T.Null()]);
const cursor = T.String({ minLength: 1, maxLength: 2048 });
const source = T.Union([T.Literal('checkins'), T.Literal('journal')]);
export const readingDayPageLimit = 128;
export const ReadingDayQuerySchema = T.Object({ source, cursor: T.Optional(cursor) }, closed);
export const ReadingDayPageSchema = T.Object(
  {
    source,
    rows: T.Array(
      T.Object(
        { day, kind: T.Union([T.Literal('checkin'), T.Literal('started'), T.Literal('finished')]), revision },
        closed,
      ),
      { maxItems: readingDayPageLimit * 2 },
    ),
    examined: T.Integer({ minimum: 0, maximum: readingDayPageLimit }),
    generation: T.String({ pattern: '^[a-f0-9]{64}$' }),
    observedAt: T.Integer({ minimum: 0, maximum: 8640000000000000 }),
    canEdit: T.Boolean(),
    next: T.Union([cursor, T.Null()]),
  },
  closed,
);
export const ReadingDayReceiptSchema = T.Object({ from: optionalDay, to: optionalDay, revision }, closed);
export const ReadingDayChangeSchema = T.Object(
  {
    ...ReadingDayReceiptSchema.properties,
    zone: T.String({ minLength: 1, maxLength: 80, pattern: '^[A-Za-z][A-Za-z0-9_+./-]*$' }),
  },
  closed,
);
export type ReadingDayQuery = Static<typeof ReadingDayQuerySchema>;
export type ReadingDayPage = Static<typeof ReadingDayPageSchema>;
export type ReadingDayChange = Static<typeof ReadingDayChangeSchema>;
export type ReadingDayReceipt = Static<typeof ReadingDayReceiptSchema>;

export function isReadingDay(value: unknown): value is string {
  return typeof value === 'string' && value.length === 10 && readingDay(value);
}

/** Only the boundary of today depends on a time zone. Stored Gregorian days never shift. */
export function todayInZone(zone: string, now: Date): string | null {
  if (!zone || zone.length > 80 || !/^[A-Za-z][A-Za-z0-9_+./-]*$/.test(zone)) return null;
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      calendar: 'iso8601',
      numberingSystem: 'latn',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now);
    const value = (name: string) => parts.find((part) => part.type === name)?.value ?? '';
    const date = value('year').padStart(4, '0') + '-' + value('month') + '-' + value('day');
    return isReadingDay(date) ? date : null;
  } catch {
    return null;
  }
}
export function isReadingDayChange(value: unknown): value is ReadingDayChange {
  return (
    Value.Check(ReadingDayChangeSchema, value) &&
    value.from !== value.to &&
    (value.from === null) === (value.revision === null) &&
    (value.from === null || isReadingDay(value.from)) &&
    (value.to === null || isReadingDay(value.to)) &&
    todayInZone(value.zone, new Date(0)) !== null
  );
}
export function isReadingDayReceipt(value: unknown, change: ReadingDayChange): value is ReadingDayReceipt {
  return (
    Value.Check(ReadingDayReceiptSchema, value) &&
    value.from === change.from &&
    value.to === change.to &&
    (value.to === null) === (value.revision === null) &&
    value.revision !== change.revision
  );
}
export function isReadingDayQuery(value: unknown): value is ReadingDayQuery {
  return Value.Check(ReadingDayQuerySchema, value);
}
export function isReadingDayPage(value: unknown, query: ReadingDayQuery): value is ReadingDayPage {
  if (
    !Value.Check(ReadingDayPageSchema, value) ||
    value.source !== query.source ||
    (value.next !== null && (value.examined === 0 || query.cursor === value.next))
  )
    return false;
  const checkins = value.source === 'checkins';
  return (
    (checkins ? value.rows.length === value.examined : value.rows.length <= value.examined * 2) &&
    value.rows.every(
      (row) => isReadingDay(row.day) && checkins === (row.kind === 'checkin') && checkins === (row.revision !== null),
    )
  );
}
