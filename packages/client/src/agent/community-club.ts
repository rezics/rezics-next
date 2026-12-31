import { isCalendarDate } from '@rezics/filter';
import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import { invalid, resourceId } from './community-common.ts';
import { AgentError, closed, command, id, result, tool, type AgentContext } from './runtime.ts';

const meeting = {
  date: t.String({ pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' }),
  reading: t.String({ maxLength: 300 }),
  guide: t.Optional(t.Object({ collectionId: resourceId, memberId: resourceId }, closed)),
  discussionThreadId: t.Optional(resourceId),
  pollThreadId: t.Optional(resourceId),
};
const range = { maxItems: 12 };
const edition = t.Union([t.Null(), t.Object({ id, label: t.Union([t.String(), t.Null()]) }, closed)]);
const currentSchedule = t.Array(t.Object({ ...meeting, id, edition }, closed), range);
const schedule = { realmId: resourceId, headRevisionId: id };
export const scheduleChange = t.Object(
  {
    kind: t.Literal('schedule'),
    ...schedule,
    readingSchedule: t.Array(t.Object({ ...meeting, id, editionId: resourceId }, closed), range),
  },
  closed,
);

export async function realmHome(context: AgentContext, realmId: string) {
  const { actions, viewer, realm, presentation } = result(await context.kernel().realms({ realmId }).home.get());
  if (
    realm.realmId !== realmId ||
    realm.state !== 'active' ||
    !Value.Check(id, realm.headRevisionId) ||
    presentation.realmId !== realmId ||
    actions.state !== 'current' ||
    !('readability' in viewer) ||
    viewer.readability !== 'allowed'
  )
    throw invalid();
  return { actions, viewer, realm, presentation };
}

async function readClub(context: AgentContext, realmId: string) {
  const { realm, presentation, viewer, actions } = await realmHome(context, realmId);
  const canManage =
    actions.manage.state === 'available' && realm.ownershipState === 'owned' && !realm.governanceReadOnly;
  if (!canManage && !(viewer.membership.state === 'member' && viewer.participation === 'allowed'))
    throw new AgentError('Reading meetings require current participation as a member or management access.');
  const { readingSchedule } = presentation;
  const { title, visibility, headRevisionId } = realm;
  if (readingSchedule === null) throw new AgentError('The current schedule is unavailable. Try again before editing.');
  if (readingSchedule === undefined && !canManage)
    return { realmId, title, visibility, headRevisionId, canManage, readingSchedule: undefined };
  if (
    !Value.Check(currentSchedule, readingSchedule) ||
    new Set(readingSchedule.map((item) => item.id)).size !== readingSchedule.length
  )
    throw invalid();
  return { realmId, title, visibility, headRevisionId, canManage, readingSchedule };
}

type Schedule = Static<typeof scheduleChange>;

function checkSchedule({ readingSchedule }: Schedule) {
  if (new Set(readingSchedule.map((item) => item.id)).size !== readingSchedule.length)
    throw new AgentError('Keep one unique meeting ID per date and assignment.');
  let previous = '';
  for (const { date, reading } of readingSchedule) {
    if (date < previous || reading !== reading.trim()) throw new AgentError('Use the prepared dates and assignments.');
    previous = date;
    const year = Number(date.slice(0, 4));
    const month = Number(date.slice(5, 7));
    const day = Number(date.slice(8));
    if (!year || !isCalendarDate({ year, month, day }) || !reading.isWellFormed() || reading.includes('\0'))
      throw new AgentError('Check meeting dates and assignments.');
  }
}

export function clubTools(context: AgentContext) {
  return [
    tool(
      'club_read',
      'Read the current member or manager schedule, exact Edition and meeting links for one Realm. A missing schedule means none was disclosed. A null Edition is unavailable.',
      t.Object({ realmId: id }, closed),
      ({ realmId }) => readClub(context, realmId),
      { access: 'private', operations: ['realm.home'] },
    ),
    tool(
      'club_prepare',
      'Review a complete replacement of up to 12 meetings as the current manager. Preserve existing meeting IDs and any retained links. Omit id for a new meeting. Omitted meetings are removed. An empty schedule clears all meetings.',
      t.Object(
        {
          ...schedule,
          readingSchedule: t.Array(t.Object({ ...meeting, id: t.Optional(id), editionId: resourceId }, closed), range),
        },
        closed,
      ),
      async ({ realmId, headRevisionId, readingSchedule }) => {
        const previous = await readClub(context, realmId);
        if (!previous.canManage || !previous.readingSchedule || previous.headRevisionId !== headRevisionId)
          throw new AgentError('Refresh the Realm and check current management access before replacing meetings.');
        const existing = new Set(previous.readingSchedule.map(({ id }) => id));
        if (readingSchedule.some((entry) => entry.id !== undefined && !existing.has(entry.id)))
          throw new AgentError('Use existing meeting IDs only. Omit the ID for a new meeting.');
        const change: Schedule = {
          kind: 'schedule',
          realmId,
          headRevisionId,
          readingSchedule: readingSchedule
            .map((entry) => ({ ...entry, id: entry.id ?? crypto.randomUUID(), reading: entry.reading.trim() }))
            .sort((a, b) => a.date.localeCompare(b.date)),
        };
        checkSchedule(change);
        return { change, managerId: context.account(), previous };
      },
      { access: 'private', operations: ['realm.home'] },
    ),
  ];
}

export function clubApply(context: AgentContext, approved: Schedule, key: string, current: () => void) {
  checkSchedule(approved);
  return tool(
    'club_apply',
    'Replace only the exact host-approved reading schedule. The Realm checks management authority and the selected head. Read club_read again after receipt.',
    t.Object({ change: scheduleChange }, closed),
    async ({ change }) => {
      if (!Value.Equal(change, approved)) throw new AgentError('Use the exact schedule selected by the host.');
      current();
      const { realmId, headRevisionId, readingSchedule } = approved;
      // Kernel reauthorizes receipt replay. Checking the old head locally would reject a successful lost response.
      const { realm } = result(
        await context
          .kernel()
          .realms({ realmId })
          .patch(
            { readingSchedule },
            { headers: { ...command(key).headers, 'if-match': JSON.stringify(headRevisionId) } },
          ),
      );
      if (realm.realmId !== realmId || realm.predecessor !== headRevisionId || !Value.Check(id, realm.headRevisionId))
        throw new AgentError('Unexpected Realm receipt. Read the schedule before retrying.');
      return { realmId, headRevisionId: realm.headRevisionId };
    },
    { access: 'publish', operations: ['realm.update'] },
  );
}
