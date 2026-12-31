import { emptyReadingPlan, readingPlanInstructions } from '@rezics/operations/reading-choice';
import { Type as t } from 'typebox';
import {
  ChoiceSourceError,
  ReadingSelectionSchema,
  readReadingChoices,
  usesPersonalLibrary,
  previewFacts,
  type ChoiceEvidence,
  type ReadingSelection,
} from '../reading-choice.ts';
import { BookShelfError } from '../reading-shelf.ts';
import type { CompletedSubject } from '../reading-sources/continuations.ts';
import { ReadNextError } from '../read-next.ts';
import { ReadingReportError } from '../reading-report.ts';
import { ReadingSignalsError } from '../reading-signals.ts';
import { readReadingTastePage } from '../reading-taste.ts';
import { readingReportTool } from './reading-report.ts';
import { canReadEverything } from './reading-shelf.ts';
import { AgentError, closed, tool, type AgentContext } from './runtime.ts';

// A page can contain editions that need a forward work-link check. Private facts also
// check a possible edition reference on the work's separate progress session.
const identityReads = ['subject.get', 'subject.relations', 'reading_signals.summary'];
const libraryReads = ['library_record.list', 'copy.list', 'progress_session.discovery', 'progress_session.list'];
const publicSources = {
  catalogue: ['subject.search'],
  collection: ['collection_member.list'],
  editions: ['subject.links'],
  series: ['subject.links'],
};
const sourceReads = {
  ...publicSources,
  shelf: libraryReads,
  owned: libraryReads,
  planned: libraryReads,
  next: ['collection.list', 'collection_member.list', ...libraryReads],
  stalled: ['library_continue.list'],
  continuations: ['subject.links', ...libraryReads],
} satisfies Record<ReadingSelection['source']['kind'], string[]>;

type Source = ReadingSelection['source']['kind'];

function canRead(context: AgentContext, kind: Source, includeLibrary = false) {
  if ((kind === 'shelf' || kind === 'owned' || kind === 'planned') && !canReadEverything(context)) return false;
  return [...identityReads, ...sourceReads[kind], ...(includeLibrary ? libraryReads : [])].every((id) =>
    context.allows(id),
  );
}

function evidence(row: ChoiceEvidence) {
  const { book, signals, ...match } = row;
  const { cover: _, ...identity } = book;
  // A match can be explained without returning a list of possible spoilers.
  const votes = signals && {
    readers: signals.readers,
    moods: signals.moods,
    pace: signals.pace,
    difficulty: signals.difficulty,
    focus: signals.focus,
    noWarnings: signals.noWarnings,
  };
  return { book: identity, votes, ...match, preview: previewFacts(row) };
}

export async function readChoiceWindow(
  context: AgentContext,
  selection: ReadingSelection,
  accountBound: boolean,
  completion?: CompletedSubject | null,
) {
  if (
    (!accountBound && usesPersonalLibrary(selection)) ||
    !canRead(context, selection.source.kind, selection.includeLibrary)
  )
    throw new AgentError('Check the host grant for this source and any requested personal facts.', {
      code: 'access_required',
      next: 'check_access',
    });
  try {
    const page = await readReadingChoices(
      context.kernel(),
      selection,
      accountBound ? { accountId: context.account(), ...(completion !== undefined && { completion }) } : {},
    );
    return { ...page, matches: page.matches.map(evidence), uncertain: page.uncertain.map(evidence) };
  } catch (error) {
    if (
      error instanceof ChoiceSourceError ||
      error instanceof BookShelfError ||
      error instanceof ReadNextError ||
      error instanceof ReadingSignalsError
    ) {
      const { status } = error;
      const retryAfterSeconds = error instanceof ChoiceSourceError ? error.retryAfterSeconds : undefined;
      if (status === 401 || status === 403)
        throw new AgentError('Check the host grant and current reader access.', {
          code: 'access_required',
          next: 'check_access',
          status,
        });
      if (status === 202 || status === 429 || status === 503)
        throw new AgentError('Wait before repeating this source window.', {
          code: 'reading_source_busy',
          next: 'retry_selection',
          retryable: true,
          status,
          ...(retryAfterSeconds && { retryAfterSeconds }),
        });
      if (status === 400 || status === 409 || status === 422)
        throw new AgentError('Review this source and start from its first window.', {
          code: 'invalid_selection',
          next: 'restart_selection',
          status,
        });
    }
    throw error;
  }
}

// A reader's model can plan, rank and explain locally. No callable model tool can authorize platform spending.
export function readingTools(context: AgentContext, accountBound: boolean) {
  // Each branch starts with its source read. Advertise only branches with all their supporting reads.
  const sources = Object.keys(accountBound ? sourceReads : publicSources) as Source[];
  const branches = sources.filter((kind) => canRead(context, kind)).map((kind) => sourceReads[kind]);
  return [
    tool(
      'reading_plan',
      'Get the supported criteria and empty plan. Interpret the request yourself. maxCharacters is one inclusive ceiling. For exact catalogue bands use subject_search when available. Keep unsupported wishes in unresolved and ask the reader before changing scope.',
      t.Object({}, closed),
      () => ({ criteria: readingPlanInstructions(), plan: emptyReadingPlan() }),
      'local',
    ),
    tool(
      'reading_choices',
      'Check one selected source window against a plan. Use next as cursor even on empty results. Preserve the other fields. Follow retryAfterSeconds. Language outside plan is the label locale. Keep uncertain results separate from matches. Shortlist up to five. With equal evidence, show the best fit per verified book.workId before alternatives. Keep unlinked books distinct. Never treat silence as evidence of safety. Use only preview for a spoiler-free introduction. Each examinedSubjects row replaces its earlier result.',
      ReadingSelectionSchema,
      (selection) => readChoiceWindow(context, selection, accountBound),
      {
        access: accountBound ? 'private' : 'read',
        operations: branches.length ? [...new Set([...identityReads, ...branches.flat()])] : [],
        anyOf: [...new Set(branches.map((reads) => reads[0]!))],
      },
    ),
    tool(
      'reading_taste',
      'Read one private page of mood and pace counts for a year. Follow next with the same year as cursor input until null. Restart on changed revision. Only suggest values over half the answered denominator. Ask before applying.',
      t.Object(
        {
          year: t.Integer({ minimum: 1, maximum: 9999 }),
          cursor: t.Optional(t.String({ minLength: 1, maxLength: 2048 })),
        },
        closed,
      ),
      async (input) => {
        if (!accountBound)
          throw new AgentError('Connect the reader’s account in the trusted host.', {
            code: 'access_required',
            next: 'check_access',
          });
        try {
          return await readReadingTastePage(context.kernel(), input);
        } catch (error) {
          if (error instanceof ReadingReportError) {
            if (error.reason === 'denied')
              throw new AgentError('Check the host grant and access to private feedback.', {
                code: 'access_required',
                next: 'check_access',
              });
            if (error.reason === 'changed')
              throw new AgentError('The report changed. Start again with the same year.', {
                code: 'report_changed',
                next: 'restart_selection',
              });
            throw new AgentError('The report is unavailable. Try reading it again later.', {
              code: 'reading_source_busy',
              next: 'retry_selection',
              retryable: true,
            });
          }
          throw error;
        }
      },
      { access: 'private', operations: ['library_reading_insights.report'] },
    ),
    readingReportTool(context),
  ];
}
