import {
  applyJournalPatch,
  MAX_JOURNAL_REFLECTION_CHARACTERS,
  parseProgressSessionJournalPatch,
  sameJournalValues,
  type ProgressSessionJournalPatch,
} from '@rezics/progress';
import { Type as t } from 'typebox';
import { Value } from 'typebox/value';
import { finishReading } from '../reading-finish.ts';
import {
  checkPage,
  confirmed,
  invalid,
  page,
  readBack,
  requireOperations,
  revision,
  uncertain,
  unexpected,
} from './library-requests.ts';
import { closed, command, id, result, tool, type AgentContext } from './runtime.ts';

const summaries = ['library_consumption.summary', 'library_consumption.reported_year'];
const token = t.String({ minLength: 1, maxLength: 2048 });
const year = t.Integer({ minimum: 1, maximum: 9999 });
const month = t.Integer({ minimum: 1, maximum: 12 });
const date = t.Object(
  { year, month: t.Optional(month), day: t.Optional(t.Integer({ minimum: 1, maximum: 31 })) },
  closed,
);
const reflection = t.String({ maxLength: MAX_JOURNAL_REFLECTION_CHARACTERS });
const assessment = t.Object({ units: t.Integer({ minimum: 0, maximum: 20 }) }, closed);
const journalRevision = t.Integer({ minimum: 0, maximum: 2_147_483_646 });
const fields = {
  startDate: t.Optional(date),
  finishDate: t.Optional(date),
  reflection: t.Optional(reflection),
  assessment: t.Optional(assessment),
};
const target = { ...confirmed, sessionId: id, revision: journalRevision };

export function historyTools(context: AgentContext) {
  const journal = (sessionId: string) => context.kernel().progressSessions({ sessionId }).journal;
  async function get(sessionId: string) {
    const row = result(await journal(sessionId).get()).journal;
    const { sessionId: actual, assessment, ...values } = row;
    if (
      sessionId !== actual ||
      assessment?.meaningRevision !== 1 ||
      !parseProgressSessionJournalPatch({
        ...values,
        assessment: assessment.units === null ? null : { units: assessment.units },
      }).ok
    )
      unexpected();
    return row;
  }

  async function update(sessionId: string, key: string, patch: ProgressSessionJournalPatch) {
    if (!parseProgressSessionJournalPatch(patch).ok) invalid('Review the calendar precision, reflection and score.');
    const receipt = result(await journal(sessionId).patch(patch, command(key))).journal;
    if (
      receipt.sessionId !== sessionId ||
      typeof receipt.changed !== 'boolean' ||
      receipt.revision !== patch.revision + Number(receipt.changed)
    )
      uncertain();
    return readBack(
      receipt,
      async () => {
        const row = await get(sessionId);
        return { revision: row.revision, matches: sameJournalValues(row, applyJournalPatch(row, patch)) };
      },
      (current) => current.revision === receipt.revision && current.matches,
    );
  }

  return [
    tool(
      'library_diary',
      'Read actual private occurrences across Subjects, including rereads. Without a year this includes active and abandoned sessions. Filter completions by reported finish year and optional month or unallocated. Start at one sessionId with startAt or follow next as cursor. Retain continuation for cancellation.',
      t.Object(
        {
          limit: page.limit,
          cursor: t.Optional(token),
          startAt: t.Optional(id),
          year: t.Optional(year),
          month: t.Optional(t.Union([month, t.Literal('unallocated')])),
        },
        closed,
      ),
      async ({ limit = 6, ...selection }) => {
        const { startAt, cursor, year, month } = selection;
        if ((startAt && cursor) || (month && !year))
          invalid('Use startAt only without cursor and month only with year.');
        const query = { ...selection, limit };
        const data = result(await context.kernel().libraryDiary.get({ query }));
        const { occurrences, next, continuation, expiresAt } = data;
        checkPage(occurrences, next, query, 2048);
        if (
          data.order !== 'recorded_started_desc_id_desc' ||
          (startAt && occurrences.length && occurrences[0]!.id !== startAt) ||
          (continuation === null
            ? next !== null || expiresAt !== null || !!cursor
            : !Value.Check(token, continuation) || !expiresAt || !Number.isFinite(Date.parse(expiresAt))) ||
          (year && (!data.currentness?.revision || data.currentness.state !== 'snapshot'))
        )
          unexpected();
        for (const row of occurrences) {
          if (
            !Value.Check(id, row.id) ||
            !Value.Check(id, row.subjectId) ||
            (row.versionSubjectId !== null && !Value.Check(id, row.versionSubjectId)) ||
            !Value.Check(revision, row.revision) ||
            !['active', 'completed', 'abandoned'].includes(row.state)
          )
            unexpected();
          if (year) {
            const finish = row.reportedDates.availability === 'available' && row.reportedDates.finishDate;
            if (
              row.state !== 'completed' ||
              !finish ||
              finish.year !== year ||
              (month && month !== (finish.month ?? 'unallocated'))
            )
              unexpected();
          }
        }
        return data;
      },
      { access: 'private', operations: ['library_diary.list'] },
    ),
    tool(
      'library_diary_cancel',
      'Release one diary navigation slot on leaving or replacing a visit. Send its continuation, even on the last page. Safe to repeat. This leaves sessions and journals unchanged.',
      t.Object({ continuation: token }, closed),
      async (input) => {
        const response = result(await context.kernel().libraryDiary.$cancel.post(input));
        if (response.cancelled !== true) unexpected();
        return response;
      },
      { access: 'private', operations: ['library_diary.cancel'] },
    ),
    tool(
      'library_reading_summary',
      'Count completed native occurrences, distinct Subjects and repeats across all media. Supply a year for reported finish buckets and missing-date coverage. Compare its snapshot revision with the filtered diary.',
      t.Object({ year: t.Optional(year) }, closed),
      async ({ year }) => {
        requireOperations(context, year ? 'library_consumption.reported_year' : 'library_consumption.summary');
        const client = context.kernel();
        const data = year
          ? result(await client.libraryReportedYearSummary.get({ query: { year } }))
          : result(await client.libraryConsumptionSummary.get());
        if (
          data.scope !== 'retained_native_sessions' ||
          data.currentness.state !== 'snapshot' ||
          !data.currentness.revision ||
          (year && (!('year' in data) || data.year !== year))
        )
          unexpected();
        return data;
      },
      { access: 'private', operations: summaries, anyOf: summaries },
    ),
    tool(
      'library_journal_get',
      'Open one private journal by exact sessionId. Its revision is independent of progress. Keep partial dates, unknown values and a score of zero distinct. Display assessment.units divided by two.',
      t.Object({ sessionId: id }, closed),
      ({ sessionId }) => get(sessionId),
      { access: 'private', operations: ['progress_session_journal.read'] },
    ),
    tool(
      'library_journal_update',
      'Confirm only the listed fields and the reviewed journal revision. Supply a partial Gregorian date, private reflection or integer half-point units from 0 to 20. This does not complete the reading or change a public rating.',
      t.Object({ ...target, fields: t.Object(fields, { ...closed, minProperties: 1 }) }, closed),
      ({ key, sessionId, revision, fields }) => update(sessionId, key, { revision, ...fields }),
      { access: 'draft', operations: ['progress_session_journal.update', 'progress_session_journal.read'] },
      'replace',
    ),
    tool(
      'library_journal_clear',
      'Confirm each private journal field to erase with null and the journal revision. Omitted fields stay untouched.',
      t.Object(
        {
          ...target,
          fields: t.Object(
            {
              startDate: t.Optional(t.Null()),
              finishDate: t.Optional(t.Null()),
              reflection: t.Optional(t.Null()),
              assessment: t.Optional(t.Null()),
            },
            { ...closed, minProperties: 1 },
          ),
        },
        closed,
      ),
      ({ key, sessionId, revision, fields }) => update(sessionId, key, { revision, ...fields }),
      { access: 'discard', operations: ['progress_session_journal.update', 'progress_session_journal.read'] },
    ),
    tool(
      'library_reading_finish',
      'Confirm a book finish with an optional journal edit. Use existing for an active session or omit it for a distinct past read with journal revision 0. Preserve three distinct UUID keys and exact inputs on uncertainty. Each step can commit independently. Stop on changed or refused.',
      t.Object(
        {
          confirmed: t.Literal(true),
          subjectId: id,
          versionSubjectId: t.Optional(id),
          existing: t.Optional(t.Object({ sessionId: id, revision }, closed)),
          onlyIfNoHistory: t.Optional(t.Literal(true)),
          keys: t.Object({ start: id, complete: id, journal: id }, closed),
          journal: t.Object({ revision: journalRevision, ...fields }, closed),
        },
        closed,
      ),
      ({ confirmed: _, ...input }) => {
        requireOperations(context, 'progress_session.complete', 'progress_session.read');
        if (!input.existing) requireOperations(context, 'progress_session.create');
        if (Object.keys(input.journal).length > 1)
          requireOperations(context, 'progress_session_journal.read', 'progress_session_journal.update');
        return finishReading(context.kernel(), input);
      },
      {
        access: 'draft',
        operations: [
          'progress_session.create',
          'progress_session.read',
          'progress_session.complete',
          'progress_session_journal.read',
          'progress_session_journal.update',
        ],
        anyOf: ['progress_session.complete'],
      },
      'replace',
    ),
  ];
}
