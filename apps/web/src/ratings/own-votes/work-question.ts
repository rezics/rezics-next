import type { KernelClient } from '@rezics/client';
import { isRatingQuestion, validRatingUnits, writeRatingVote } from '../../features/pages/subject-ratings';
import { workQuestionTarget } from '../../features/pages/work-question-domain';
import { validVoteRevision } from '../question-contract';
import type { WorkQuestionRequest, WorkQuestionResult } from '../work-question-vote.server';
import {
  activeRealmQuestion,
  primaryWorkQuestion,
  releaseRatingType,
  workRatingAssignments,
} from '../work-sources-config';
import { readOriginalOwnVote } from './readback';

/** Keep the selected source separate from the voting key. Native Access admits every request afresh. */
export async function resolveWorkQuestionVote(
  client: KernelClient,
  authorization: string,
  configured: string | undefined,
  input: WorkQuestionRequest,
  signal: AbortSignal,
): Promise<WorkQuestionResult> {
  const { subjectId, realmId, questionId, scale, change, releaseType } = input;
  // Configuration only selects invitations. A directory choice is admitted by the current native definition.
  if (
    (releaseType !== undefined && !releaseRatingType(releaseType)) ||
    (input.assigned && primaryWorkQuestion(workRatingAssignments(configured), realmId) !== questionId)
  )
    return { kind: 'stale' };
  const options = {
    headers: { authorization },
    fetch: { signal, redirect: 'manual' as const, cache: 'no-store' as const },
  };
  const [definition, target] = await Promise.all([
    client['rating-questions']({ questionId }).get(options),
    client.subjects({ id: subjectId }).get(options),
  ]).catch(() => []);
  signal.throwIfAborted();
  if (definition?.status !== 200 || target?.status !== 200) return { kind: 'unavailable' };
  const question = definition.data;
  const summary = target.data?.summary;
  if (
    !isRatingQuestion(question, questionId) ||
    !activeRealmQuestion(question, realmId, releaseType ? 'release' : 'work') ||
    question.revision !== input.revision ||
    (question.meaning ?? question.canonicalLabel ?? question.label) !== input.meaning ||
    question.lifecycle?.revision !== input.lifecycleRevision ||
    question.scale.min !== scale.min ||
    question.scale.max !== scale.max ||
    question.scale.displayStep !== scale.displayStep ||
    target.data?.subject?.id !== subjectId ||
    summary?.id !== subjectId ||
    summary.type !== target.data.subject.type ||
    !Array.isArray(summary.types) ||
    (releaseType
      ? summary.type !== releaseType || !!target.data.account
      : !summary.creativeWork || !workQuestionTarget(summary.type, summary.types))
  )
    return { kind: 'stale' };

  if (change) {
    if (change.units !== null && !validRatingUnits(change.units, question.scale)) return { kind: 'rejected' };
    // The standard question alone uses x-rating-observation. Realm votes use native vote admission.
    const outcome = await writeRatingVote(client, {
      authorization,
      subjectId,
      questionId,
      units: change.units,
      idempotencyKey: change.key,
      expectedRevision: change.expectedRevision,
      ...(change.units === null ? {} : { audience: change.audience }),
    });
    if (outcome !== 'successful') return { kind: outcome };
  }
  const answer = await readOriginalOwnVote(
    client,
    authorization,
    subjectId,
    questionId,
    !change ? 'REVIEW' : change.units === null ? 'DELETE' : 'PUT',
    signal,
  );
  return {
    kind: change ? 'acknowledged' : 'read',
    answer:
      answer.kind === 'current' &&
      (!validVoteRevision(answer.revision) || !validRatingUnits(answer.units, question.scale))
        ? { kind: 'unavailable' }
        : answer,
  };
}
