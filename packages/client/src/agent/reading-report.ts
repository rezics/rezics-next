import {
  isReadingReportPage,
  ReadingReportPageSchema,
  ReadingReportQuerySchema,
  type ReadingObservation,
} from '@rezics/operations/reading-report';
import { parseJournalDate } from '@rezics/progress';
import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import { readingCheckpoint } from '../reading-cursor.ts';
import { invalid, unexpected } from './library-requests.ts';
import { AgentError, closed, result, tool, type AgentContext } from './runtime.ts';

const operation = 'library_reading_insights.report';
// A host read rule can pin the entire disclosure while leaving only paging editable.
const selection = t.Object(
  {
    ...t.Omit(ReadingReportQuerySchema, ['cursor']).properties,
    includeAssessments: t.Optional(t.Literal(true)),
    includeWarnings: t.Optional(t.Literal(true)),
    includePurchases: t.Optional(t.Literal(true)),
  },
  closed,
);
type Selection = Static<typeof selection>;
const native = t.Required(ReadingReportQuerySchema).properties.cursor;
const cursor = t.Object(
  {
    selection,
    revision: ReadingReportPageSchema.properties.revision,
    native,
    checkpoint: t.Union([native, t.Null()]),
    interval: t.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER }),
    sinceCheckpoint: t.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER }),
  },
  closed,
);

function restart(): never {
  throw new AgentError('Discard partial results. Start the same reading report again without a cursor.', {
    code: 'report_changed',
    next: 'restart_selection',
  });
}

function checkAccess(context: AgentContext, request: Selection) {
  const { cohort, scores } = request;
  // On finishes, match only checks version links. The separate owned page reads copies.
  if (
    !context.canUseAction(operation, 'progress_session:list') ||
    (cohort === 'planned' && !context.canUseAction(operation, 'library_entry:list')) ||
    (cohort === 'owned' && !context.canUseAction(operation, 'copy:list')) ||
    (scores && !context.canUseAction(operation, 'rating:vote'))
  )
    throw new AgentError('Check progress access and the separate Library or ratings grants for this selection.', {
      code: 'access_required',
      next: 'check_access',
    });
}

// Activity reads can carry journal assessments. Feedback can contain spoilers and current reasons
// for stopping on other readings of this book. Release only the fields selected for this visit.
function evidence(row: ReadingObservation, request: Selection) {
  const { cohort, includeAssessments, includePurchases, includeWarnings } = request;
  const { month, day, pages, seconds, percent, totalPages, feedback } = row;
  if (day !== null && !parseJournalDate({ year: request.year, month, day })) unexpected();
  return {
    ...(cohort === 'read' && { month, day, pages, seconds, percent, totalPages }),
    ...(includeAssessments && { assessmentUnits: row.score }),
    ...(request.repeat && { repetition: row.repetition }),
    ...(request.titles && { title: row.title, editionCaption: row.editionCaption }),
    ...(row.dimensions && { dimensions: row.dimensions }),
    ...(feedback && {
      feedback: {
        mood: feedback.mood,
        pace: feedback.pace,
        focus: feedback.focus,
        difficulty: feedback.difficulty,
        ...(cohort === 'abandoned' && { reason: feedback.reason }),
        ...(includeWarnings && { warning: feedback.warning }),
      },
    }),
    ...(request.scores && { comparison: row.comparison }),
    ...((request.match || cohort === 'owned') && { key: row.key }),
    ...(includePurchases && { purchased: row.purchased }),
  };
}

export function readingReportTool(context: AgentContext) {
  return tool(
    'reading_report',
    'Read one private book report page. Ask before sharing finish dates and amounts, catalogue labels, feedback, titles, assessments, warnings, purchases or rating comparisons. Pass next as cursor with the same selection even on empty pages. Discard partial results on change. Only read uses the selected finish year.',
    t.Object({ selection, cursor: t.Optional(cursor) }, closed),
    async (input) => {
      const { selection, cursor } = structuredClone(input);
      const { includeAssessments, includePurchases, includeWarnings, ...fields } = selection;
      const { year, cohort, detail } = fields;
      if (cohort !== 'read' && (fields.repeat || fields.match || includeAssessments))
        invalid('Choose read for repeat classification, matching finishes to owned books or journal assessments.');
      if (includePurchases && cohort !== 'owned') invalid('Purchase answers belong to the owned cohort.');
      if (includeWarnings && detail !== 'feedback' && detail !== 'both')
        invalid('Choose feedback or both to include private warnings.');
      if (cursor && (!Value.Equal(selection, cursor.selection) || cursor.sinceCheckpoint >= cursor.interval)) restart();
      checkAccess(context, selection);
      const query = { ...fields, ...(cursor && { cursor: cursor.native }) };
      // Use the typed page call so invalid and stale positions can both restart the walk.
      const response = await context.kernel().libraryReadingReport.get({ query });
      if (response.status === 409 || (response.status === 400 && cursor)) restart();
      const page = result(response);
      if (cursor && page.next === cursor.native) restart();
      if (!isReadingReportPage(page, query)) unexpected();
      const { revision, examined, unsupported, rows } = page;
      if (cursor && revision !== cursor.revision) restart();
      const trail = readingCheckpoint(cursor ?? null, cursor?.native ?? null, page.next);
      if (!trail || !Number.isSafeInteger(trail.interval)) restart();
      const hasEvidence =
        cohort === 'read' || cohort === 'owned' || detail !== 'activity' || fields.titles || fields.scores;
      return {
        year,
        cohort,
        detail,
        revision,
        examined,
        unsupported,
        booksOnPage: rows.length,
        ...(hasEvidence && { rows: rows.map((row) => evidence(row, selection)) }),
        next: page.next === null ? null : { selection, revision, native: page.next, ...trail },
      };
    },
    { access: 'private', operations: [operation] },
  );
}
