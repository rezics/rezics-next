import { isCalendarDate } from '@rezics/filter';
import { t } from 'elysia';
import { Compile } from 'typebox/compile';
import {
  accessCheck,
  readItemTypes,
  readSubjectReference,
  readSubjectSummaryObservation,
  SubjectRedirectError,
  subjectReadEligibility,
} from './domain-ports.ts';
import { RealmInputError } from './contract/index.ts';
import type { RealmDependencies } from './realm.ts';
import { routeOf } from '../route/route.ts';

const closed = { additionalProperties: false } as const;
const maxMeetings = 12;
const date = t.String({ pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' });
const nativeId = t.String({
  format: 'uuid',
  pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$',
});
const id = t.String({ format: 'uuid' });
const reading = t.String({ maxLength: 300 });
// Managers can publish exact addresses to members. The destinations recheck disclosure on each visit.
const links = {
  guide: t.Optional(t.Object({ collectionId: nativeId, memberId: nativeId }, closed)),
  discussionThreadId: t.Optional(nativeId),
  pollThreadId: t.Optional(nativeId),
};
const entry = t.Object({ id, date, editionId: nativeId, reading, ...links }, closed);
export const RealmReadingScheduleSchema = t.Array(entry, { maxItems: maxMeetings });
const scheduleEntryView = t.Object(
  {
    id,
    date,
    reading,
    edition: t.Union([t.Object({ id: nativeId, label: t.Union([t.String(), t.Null()]) }, closed), t.Null()]),
    ...links,
  },
  closed,
);
export const RealmReadingScheduleViewSchema = t.Union([
  t.Array(scheduleEntryView, { maxItems: maxMeetings }),
  t.Null(),
]);
export type RealmReadingScheduleEntry = import('typebox').Static<typeof entry>;
export type RealmReadingScheduleEntryView = import('typebox').Static<typeof scheduleEntryView>;
const validator = Compile(RealmReadingScheduleSchema);
const publicEditionActor = { kind: 'anonymous' } as const;

export function realmReadingSchedule(value: unknown): RealmReadingScheduleEntry[] {
  if (!validator.Check(value)) throw new RealmInputError();
  if (new Set(value.map(({ id }) => id)).size !== value.length) throw new RealmInputError();
  const entries = value.map(({ id, date, editionId, reading, guide, discussionThreadId, pollThreadId }) => {
    const year = Number(date.slice(0, 4));
    const month = Number(date.slice(5, 7));
    const day = Number(date.slice(8, 10));
    if (year === 0 || !isCalendarDate({ year, month, day }) || reading.includes('\0')) throw new RealmInputError();
    return {
      id,
      date,
      editionId,
      reading: reading.trim(),
      ...(guide ? { guide: { ...guide } } : {}),
      ...(discussionThreadId ? { discussionThreadId } : {}),
      ...(pollThreadId ? { pollThreadId } : {}),
    };
  });
  return entries.sort((a, b) => a.date.localeCompare(b.date));
}

async function isExactPublicEdition(deps: RealmDependencies, id: string, deadline: number): Promise<boolean> {
  const route = routeOf(id);
  if (route === null) return false;
  const resource = { route, id };
  const check = await accessCheck(
    deps.access,
    publicEditionActor,
    'subject:read',
    { ...resource, eligibility: subjectReadEligibility(resource) },
    { pool: deps.pool, deadline },
  );
  try {
    const reference = await readSubjectReference(
      deps.pool,
      id,
      async (client) => (await check(client)) && (await readItemTypes(client, [id])).get(id) === 'bf:Instance',
      deadline,
    );
    return reference?.id === id;
  } catch (error) {
    if (error instanceof SubjectRedirectError) return false;
    throw error;
  }
}

export async function requireReadingScheduleEditions(
  deps: RealmDependencies,
  entries: readonly RealmReadingScheduleEntry[],
  deadline: number,
) {
  for (const id of new Set(entries.map(({ editionId }) => editionId))) {
    if (!(await isExactPublicEdition(deps, id, deadline))) throw new RealmInputError();
  }
}

/** Membership and management are established by the enclosing Realm home observation. */
export async function presentRealmReadingSchedule(
  deps: RealmDependencies,
  entries: readonly RealmReadingScheduleEntry[],
  languages: readonly string[],
  deadline: number,
): Promise<RealmReadingScheduleEntryView[]> {
  const ids = [...new Set(entries.map(({ editionId }) => editionId))];
  const editions = new Map<string, { id: string; label: string | null }>();
  if (ids.length) {
    const summaries = await readSubjectSummaryObservation({ ...deps, actor: publicEditionActor, deadline }, ids, {
      languages,
    });
    for (const id of ids) {
      const summary = summaries.summaries.get(id);
      if (summary?.type === 'bf:Instance' && (await isExactPublicEdition(deps, id, deadline)))
        editions.set(id, { id, label: summary.label?.value ?? null });
    }
    if (editions.size && !(await summaries.current())) editions.clear();
  }
  return entries.map(({ editionId, ...meeting }) => ({ ...meeting, edition: editions.get(editionId) ?? null }));
}
