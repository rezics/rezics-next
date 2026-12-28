import { ratingTargetGrain } from '@rezics/definitions/rating-target';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import type { KernelClient } from '@rezics/client';
import { validVoteRevision } from '../../ratings/question-contract';
import { createOwnVoteClient } from '../../ratings/own-votes/transport';
import { readOriginalOwnVote, type OwnVoteReadback } from '../../ratings/own-votes/readback';
import {
  activeRealmQuestion,
  releaseRatingType,
  type ReleaseRatingType,
  primaryWorkQuestion,
  workRatingAssignments,
  workRealmId,
} from '../../ratings/work-sources-config';
import { QUESTION, isRatingQuestion, validRatingUnits, writeRatingVote, type RatingQuestion } from './subject-ratings';
import { prepareExpectedReader, validExpectedReader, type ExpectedReader } from '../../session/expected-reader';
import type { SessionEnv } from '../../session/client';
import type { RecordAudience } from '../../library/record-audience';
import type { WorkRatingVisit } from './work-rating-sources';
import { showcaseWorkKind } from './showcase-work/model';

type Change = Readonly<
  { key: string } & (
    | { units: number; audience: RecordAudience; expectedRevision: number | null }
    | { units: null; expectedRevision: number }
  )
>;

export type WorkQuestionRequest = ExpectedReader & {
  releaseType?: ReleaseRatingType;
  assigned?: true;
  subjectId: string;
  realmId: string;
  questionId: string;
  meaning: string;
  revision: number;
  lifecycleRevision: number;
  scale: RatingQuestion['scale'];
  change?: Change;
};

export type WorkQuestionResult =
  | { kind: 'read' | 'acknowledged'; answer: OwnVoteReadback }
  | { kind: 'unavailable' | 'stale' | 'rejected' | 'uncertain' };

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

/** A work question never takes the identity of an edition or episode. */
export function workQuestionTarget(type: string | undefined, types: readonly string[] = []) {
  return !!workQuestionDomain(type, types);
}

export function workQuestionDomain(
  type: string | undefined,
  types: readonly string[] = [],
): WorkRatingVisit['domain'] | undefined {
  if (
    ratingTargetGrain(type) !== 'work' ||
    types.some((value) => value === 'bf:Instance' || value === 'schema:Episode')
  )
    return;
  if (type === 'rezics:CreativeAsset') return 'asset';
  const kind = showcaseWorkKind(type, types);
  if (kind === 'visual-novel') return 'game';
  if (kind === 'book' || kind === 'screen' || kind === 'game') return kind;
}

// The reader credential and the attempted private answer stay out of URLs and public query data.
export const workQuestionVote = createServerFn({ method: 'POST' })
  .validator(validate)
  .handler(async ({ data }): Promise<WorkQuestionResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    const { env } = await import('cloudflare:workers');
    const settings = env as Partial<SessionEnv> & { KERNEL_ORIGIN?: string; WORK_RATING_SOURCES?: string };
    const request = getRequest();
    const authorization = await prepareExpectedReader(request, settings, data);
    if (!authorization || !settings.KERNEL_ORIGIN) return { kind: 'unavailable' };
    return resolveWorkQuestionVote(
      createOwnVoteClient(settings.KERNEL_ORIGIN, authorization),
      authorization,
      settings.WORK_RATING_SOURCES,
      data,
      request.signal,
    );
  });
