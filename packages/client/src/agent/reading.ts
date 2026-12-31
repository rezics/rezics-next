import { emptyReadingPlan, readingPlanInstructions } from '@rezics/operations/reading-choice';
import { Type as t } from 'typebox';
import {
  ChoiceSourceError,
  ReadingSelectionSchema,
  readReadingChoices,
  usesPersonalLibrary,
  previewFacts,
  type ChoiceEvidence,
} from '../reading-choice.ts';
import { BookShelfError } from '../reading-shelf.ts';
import { ReadNextError } from '../read-next.ts';
import { ReadingReportError } from '../reading-report.ts';
import { ReadingSignalsError } from '../reading-signals.ts';
import { readReadingTastePage } from '../reading-taste.ts';
import { AgentError, closed, tool, type AgentContext } from './runtime.ts';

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

// A reader's model can plan, rank and explain locally. No callable model tool can authorize platform spending.
export function readingTools(context: AgentContext, accountBound: boolean) {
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
      async (selection) => {
        if (!accountBound && usesPersonalLibrary(selection))
          throw new AgentError('Choose a public source or connect the reader’s account in the trusted host.', {
            code: 'access_required',
            next: 'check_access',
          });
        try {
          const page = await readReadingChoices(
            context.kernel(),
            selection,
            accountBound ? { accountId: context.account() } : {},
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
      },
      {
        access: accountBound ? 'private' : 'read',
        // These are possible calls across the enabled sources. The guest path rejects personal selections.
        operations: [
          'subject.search',
          'subject.get',
          'subject.links',
          'subject.relations',
          'collection_member.list',
          'reading_signals.summary',
          ...(accountBound
            ? [
                'library_continue.list',
                'library_record.list',
                'collection.list',
                'copy.list',
                'progress_session.discovery',
                'progress_session.list',
              ]
            : []),
        ],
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
  ];
}
