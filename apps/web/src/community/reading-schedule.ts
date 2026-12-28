import { isCalendarDate } from '@rezics/filter';
import * as v from 'valibot';
import { isPublicationScopeId } from '../threads/publication-scope';

export const maxReadingMeetings = 12;
export const maxReadingAssignment = 300;
const uuid = v.pipe(v.string(), v.uuid());
const date = v.pipe(
  v.string(),
  v.regex(/^\d{4}-\d{2}-\d{2}$/u),
  v.check((value) => {
    const year = Number(value.slice(0, 4));
    const month = Number(value.slice(5, 7));
    const day = Number(value.slice(8, 10));
    return year > 0 && isCalendarDate({ year, month, day });
  }),
);
const reading = v.pipe(
  v.string(),
  v.maxCodePoints(maxReadingAssignment),
  v.check((value) => !value.includes('\0')),
);

export function validReadingAssignment(value: string) {
  // A code point needs at most two UTF-16 units. Avoid scanning a large paste on each render.
  return value.length <= maxReadingAssignment * 2 && v.is(reading, value);
}

const nativeId = v.pipe(v.string(), v.check(isPublicationScopeId));
const identity = {
  id: uuid,
  date,
  reading,
  guide: v.exactOptional(v.strictObject({ collectionId: nativeId, memberId: nativeId })),
  discussionThreadId: v.exactOptional(nativeId),
  pollThreadId: v.exactOptional(nativeId),
};
const choices = v.pipe(v.array(v.strictObject({ ...identity, editionId: uuid })), v.maxLength(maxReadingMeetings));
const entries = v.pipe(
  v.array(
    v.strictObject({
      ...identity,
      edition: v.nullable(v.strictObject({ id: uuid, label: v.nullable(v.string()) })),
    }),
  ),
  v.maxLength(maxReadingMeetings),
);
export const readingScheduleCommandSchema = v.strictObject({
  realmId: uuid,
  head: uuid,
  key: uuid,
  subject: uuid,
  readingSchedule: choices,
});

export type ReadingScheduleCommand = v.InferOutput<typeof readingScheduleCommandSchema>;
export type ReadingScheduleEntry = v.InferOutput<typeof entries>[number];
export type ScheduledEdition = NonNullable<ReadingScheduleEntry['edition']>;
export type DiscussionMeeting = Pick<ReadingScheduleEntry, 'id' | 'date' | 'reading'> & { title: string | null };
export type ReadingSchedule = ReadingScheduleEntry[] | null;
export type ReadingScheduleSave = 'saved' | 'invalid' | 'conflict' | 'denied' | 'unavailable';

export function isReadingMeetingId(value: unknown): value is string {
  return v.is(uuid, value);
}

export function readReadingSchedule(value: unknown): ReadingSchedule | undefined {
  if (value === undefined) return undefined;
  const result = v.safeParse(entries, value);
  if (!result.success) return null;
  return new Set(result.output.map(({ id }) => id)).size === result.output.length ? result.output : null;
}
