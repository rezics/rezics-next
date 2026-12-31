import { FicIdSchema } from '@rezics/operations/fic';
import {
  isReadingFeedback,
  ReadingFeedbackChangeSchema,
  ReadingFeedbackSchema,
} from '@rezics/operations/reading-signals';
import { Type as t } from 'typebox';
import { Value } from 'typebox/value';
import { putReadingFeedback, readReadingFeedback, ReadingSignalsError } from '../reading-signals.ts';
import { confirmed, invalid, readBack, uncertain, unexpected } from './library-requests.ts';
import { AgentError, closed, tool, type AgentContext } from './runtime.ts';

const site =
  'Use My reading feedback on the Website for that exact book or edition to change or withdraw a shared answer or creator declaration.';

function failed(error: unknown, writing = false): never {
  if (error instanceof ReadingSignalsError) {
    const { status } = error;
    if (status === 401 || status === 403 || status === 404)
      throw new AgentError(
        writing && status === 403
          ? 'Check the host grant. ' + site
          : 'Check the host grant and the exact book or edition. An unavailable answer is unknown.',
        {
          code: 'access_required',
          next: 'check_access',
          status,
        },
      );
    if (status === 409 || status === 410 || status === 422)
      throw new AgentError(
        'Review the saved answers and the original request. Never change the payload under that key.' +
          (writing && status === 409 ? ' ' + site : ''),
        {
          code: status === 409 ? 'conflict' : status === 410 ? 'command_result_erased' : 'idempotency_conflict',
          next: status === 409 ? 'review_state' : 'stop',
          status,
        },
      );
    if (status === 400) invalid('Check the exact edition, revision and complete set of answers.');
  }
  if (writing) uncertain();
  throw new AgentError('Private reading feedback is unavailable. Retry the same read.', {
    code: 'reading_feedback_unavailable',
    next: 'retry_same_request',
  });
}

export function feedbackTools(context: AgentContext) {
  async function read(subjectId: string) {
    const item = await readReadingFeedback(context.kernel(), subjectId).catch(failed);
    if (item?.creatorCreditId && (!item.shared || !item.feedback.warnings)) unexpected();
    return item;
  }

  return [
    tool(
      'library_reading_feedback',
      'Read the owner’s current answers and sharing status for one exact book or edition across rereads. Separate these answers from reader totals, creator declarations and per-session journal scores. Set includeWarnings to true only after spoiler consent.',
      t.Object({ subjectId: FicIdSchema, includeWarnings: t.Optional(t.Boolean()) }, closed),
      async ({ subjectId, includeWarnings }) => {
        const item = await read(subjectId);
        if (item === null) return { state: 'none', subjectId, revision: null };
        const { warnings, ...answers } = item.feedback;
        const warningAnswer =
          warnings === undefined
            ? 'unanswered'
            : !includeWarnings
              ? 'withheld'
              : warnings.length
                ? 'reported'
                : 'none_observed';
        return {
          state: 'saved',
          subjectId,
          revision: item.revision,
          shared: item.shared,
          creatorDeclaration: !!item.creatorCreditId,
          warningAnswer,
          feedback: includeWarnings ? item.feedback : answers,
        };
      },
      { access: 'private', operations: ['reading_feedback.get'] },
    ),
    tool(
      'library_reading_feedback_save',
      'Confirm a complete private answer for this exact edition. Use null revision to create. For a private edit confirm replaceAll to clear omitted answers. Omit warnings for unanswered or send an empty array for none observed. Checks current sharing before writing. ' +
        site,
      t.Object(
        {
          ...confirmed,
          subjectId: FicIdSchema,
          revision: ReadingFeedbackChangeSchema.properties.revision,
          shared: t.Literal(false),
          replaceAll: t.Optional(t.Literal(true)),
          feedback: ReadingFeedbackSchema,
        },
        closed,
      ),
      async ({ subjectId, revision, replaceAll, feedback, key }) => {
        if ((revision !== null) !== (replaceAll === true) || !isReadingFeedback(feedback))
          invalid('Confirm replacement only for an existing revision and choose each warning at most once.');
        const prior = await read(subjectId);
        if (prior?.shared || prior?.creatorCreditId)
          throw new AgentError(site, { code: 'shared_feedback', next: 'review_on_site' });
        // Preflight never advances the reviewed guard. Only Kernel can distinguish a private receipt replay
        // from a stale edit and recheck visibility against a concurrent share.
        const input = { revision, shared: false, feedback };
        const receipt = await putReadingFeedback(context.kernel(), subjectId, input, key).catch((error) =>
          failed(error, true),
        );
        if (!Value.Check(FicIdSchema, receipt.revision) || receipt.revision === revision) uncertain();
        return readBack(
          { subjectId, revision: receipt.revision },
          async () => {
            const current = await read(subjectId);
            // A different device may have changed the warning list. Verification discloses no new answers.
            return {
              revision: current?.revision ?? null,
              shared: current?.shared ?? null,
              matches: current !== null && !current.shared && Value.Equal(current.feedback, feedback),
            };
          },
          (current) => current.revision === receipt.revision && current.matches,
        );
      },
      { access: 'draft', operations: ['reading_feedback.put', 'reading_feedback.get'] },
      'replace',
    ),
  ];
}
