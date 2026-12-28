import { createServerFn } from '@tanstack/react-start';
import { setResponseHeader } from '@tanstack/react-start/server';
import { validVoteRevision } from '../../ratings/question-contract';
import { QUESTION } from '../../ratings/question-ids';
import type { WorkQuestionRequest, WorkQuestionResult } from '../../ratings/work-question-vote.server';
import { releaseRatingType, workRealmId } from '../../ratings/work-sources-config';
import { validExpectedReader } from '../../session/expected-reader';

export type { WorkQuestionRequest, WorkQuestionResult };

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function validate(input: WorkQuestionRequest) {
  if (
    !validExpectedReader(input) ||
    typeof input.subjectId !== 'string' ||
    !uuid.test(input.subjectId) ||
    !workRealmId(input.realmId) ||
    (input.releaseType !== undefined && !releaseRatingType(input.releaseType)) ||
    (input.assigned !== undefined && (input.assigned !== true || input.releaseType !== undefined)) ||
    typeof input.questionId !== 'string' ||
    !uuid.test(input.questionId) ||
    input.questionId === QUESTION ||
    typeof input.meaning !== 'string' ||
    !input.meaning.trim() ||
    [...input.meaning].length > 2000 ||
    !input.scale ||
    !Number.isSafeInteger(input.revision) ||
    !Number.isSafeInteger(input.lifecycleRevision)
  )
    throw new Error('Invalid work rating question');
  const change = input.change;
  if (
    change !== undefined &&
    (!change ||
      typeof change.key !== 'string' ||
      !uuid.test(change.key) ||
      (change.units === null
        ? !validVoteRevision(change.expectedRevision)
        : (change.audience !== 'public' && change.audience !== 'private') ||
          !Number.isSafeInteger(change.units) ||
          (change.expectedRevision !== null && !validVoteRevision(change.expectedRevision))))
  )
    throw new Error('Invalid work rating change');
  return input;
}

// The reader credential and the attempted private answer stay out of URLs and public query data.
export const workQuestionVote = createServerFn({ method: 'POST' })
  .validator(validate)
  .handler(async ({ data }): Promise<WorkQuestionResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    const { handleWorkQuestionVote } = await import('../../ratings/work-question-vote.server');
    return handleWorkQuestionVote(data);
  });
