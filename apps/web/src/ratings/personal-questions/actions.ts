import type { KernelClient, PersonalQuestionPage } from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { admitRatingRetryAfter } from '../../features/pages/rating-retry-admission';
import { validVoteRevision } from '../question-contract';
import { createOwnVoteClient } from '../own-votes/transport';
import type { SessionEnv } from '../../session/client';
import { prepareExpectedReader, validExpectedReader, type ExpectedReader } from '../../session/expected-reader';

export type PersonalQuestion = PersonalQuestionPage['questions'][number];
export type PersonalState = PersonalQuestion['lifecycle']['state'];
export type QuestionAction =
  | { kind: 'read'; cursor?: string; questionId?: string; state?: PersonalState }
  | { kind: 'create'; key: string; label: string; meaning: string }
  | { kind: 'lifecycle'; key: string; questionId: string; state: PersonalState; expectedLifecycleRevision: number }
  | {
      kind: 'answer';
      key: string;
      expectedLifecycleRevision: number;
      questionId: string;
      units: number | null;
      expectedRevision: number | null;
    };
type Request = ExpectedReader & { targetId: string; action: QuestionAction };
export type QuestionResult =
  | { kind: 'page'; page: PersonalQuestionPage }
  | { kind: 'saved'; questionId: string; current: PersonalQuestion | null }
  | { kind: 'uncertain'; deferRead?: boolean }
  | { kind: 'unavailable' | 'denied' | 'saved-denied' | 'conflict' | 'rejected' };

function id(value: unknown): value is string {
  return (
    typeof value === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value)
  );
}
function text(value: unknown, max: number) {
  return typeof value === 'string' && value.trim().length > 0 && !value.includes('\0') && [...value].length <= max;
}
function units(value: number | null) {
  return value === null || (Number.isInteger(value) && value >= 0 && value <= 10);
}
function validState(state: unknown): state is PersonalState {
  return state === 'active' || state === 'retired';
}
function validate(input: Request) {
  const action = input?.action;
  if (validExpectedReader(input) && id(input.targetId) && action) {
    if (
      action.kind === 'read' &&
      (action.cursor === undefined || text(action.cursor, 4096)) &&
      (action.state === undefined || validState(action.state)) &&
      (action.questionId === undefined ||
        (action.cursor === undefined && action.state === undefined && id(action.questionId)))
    )
      return input;
    if (action.kind === 'create' && id(action.key) && text(action.label, 200) && text(action.meaning, 2000))
      return input;
    if (
      action.kind === 'lifecycle' &&
      id(action.key) &&
      id(action.questionId) &&
      validState(action.state) &&
      validVoteRevision(action.expectedLifecycleRevision) &&
      action.expectedLifecycleRevision < 2_147_483_647
    )
      return input;
    if (
      action.kind === 'answer' &&
      validVoteRevision(action.expectedLifecycleRevision) &&
      id(action.key) &&
      id(action.questionId) &&
      units(action.units) &&
      (action.expectedRevision === null ? action.units !== null : validVoteRevision(action.expectedRevision))
    )
      return input;
  }
  throw new Error('Invalid personal rating request');
}

async function resolvePersonalQuestions(
  client: KernelClient,
  authorization: string,
  { targetId, action }: Request,
  signal: AbortSignal,
): Promise<QuestionResult> {
  const questions = client.me['rating-questions'];
  const fetch = { signal, cache: 'no-store' as const, redirect: 'manual' as const };
  let selected: string | undefined;
  if (action.kind !== 'read') {
    const options = { headers: { authorization, 'idempotency-key': JSON.stringify(action.key) }, fetch };
    try {
      if (action.kind === 'create') {
        const result = await questions.post({ label: action.label, meaning: action.meaning }, options);
        if (result.status === 201 && id(result.data?.id)) selected = result.data.id;
        else return failure(result);
      } else if (action.kind === 'lifecycle') {
        const result = await questions({ questionId: action.questionId }).lifecycle.put(
          { state: action.state, expectedLifecycleRevision: action.expectedLifecycleRevision },
          options,
        );
        if (
          result.status === 200 &&
          result.data?.questionId === action.questionId &&
          result.data.lifecycle.state === action.state &&
          result.data.lifecycle.revision === action.expectedLifecycleRevision + 1
        )
          selected = action.questionId;
        else return failure(result);
      } else {
        const result = await questions({ questionId: action.questionId }).answers({ targetId }).put(
          {
            units: action.units,
            expectedRevision: action.expectedRevision,
            expectedLifecycleRevision: action.expectedLifecycleRevision,
          },
          options,
        );
        // A formerly valid work may have changed type. Read its exact slot before offering another edit.
        if (result.status === 400) return { kind: 'conflict' };
        if (result.status !== 200 || result.data?.revision !== (action.expectedRevision ?? 0) + 1)
          return failure(result);
        selected = action.questionId;
      }
    } catch {
      return { kind: 'uncertain' };
    }
  }
  // Acknowledgement belongs to the write. Its exact readback may already show a later edit.
  const query =
    action.kind === 'read'
      ? {
          targetId,
          ...(action.state && { state: action.state }),
          ...(action.cursor && { cursor: action.cursor }),
          ...(action.questionId && { questionId: action.questionId }),
        }
      : { targetId, questionId: selected! };
  try {
    const { status, data } = await questions.get({ query, headers: { authorization }, fetch });
    // A newly merged Book can lose this exact read after the account already accepted the change.
    if (status === 401 || status === 403 || status === 404) return { kind: selected ? 'saved-denied' : 'denied' };
    if (
      status === 200 &&
      data &&
      data.targetId === targetId &&
      Array.isArray(data.questions) &&
      data.questions.length <= 20 &&
      (data.next === null || text(data.next, 4096)) &&
      new Set(data.questions.map((q) => q.id)).size === data.questions.length &&
      (!query.questionId ||
        (data.questions.length === 1 && data.questions[0]?.id === query.questionId && data.next === null)) &&
      data.questions.every(
        (q) =>
          id(q.id) &&
          text(q.label, 200) &&
          text(q.meaning, 2000) &&
          q.grain === 'work' &&
          (q.targetChanged === false || (q.targetChanged === true && !!query.questionId && q.answer !== null)) &&
          validState(q.lifecycle?.state) &&
          validVoteRevision(q.lifecycle.revision) &&
          (query.questionId ||
            q.lifecycle.state === (action.kind === 'read' ? (action.state ?? 'active') : 'active')) &&
          q.scale?.min === 0 &&
          q.scale.max === 10 &&
          q.scale.displayStep === 1 &&
          (q.answer === null || (validVoteRevision(q.answer?.revision) && units(q.answer.units))),
      )
    ) {
      return selected
        ? { kind: 'saved', questionId: selected, current: data.questions[0]! }
        : { kind: 'page', page: data };
    }
  } catch {
    signal.throwIfAborted();
  }
  return selected ? { kind: 'saved', questionId: selected, current: null } : { kind: 'unavailable' };
}

function failure(result: { status: number }): QuestionResult {
  const { status } = result;
  const headers = 'headers' in result ? result.headers : undefined;
  if (status === 409) return { kind: 'conflict' };
  if (status === 401 || status === 403 || status === 404) return { kind: 'denied' };
  if (status === 400 || status === 422) return { kind: 'rejected' };
  if (status === 429 || admitRatingRetryAfter(headers) !== undefined) return { kind: 'uncertain', deferRead: true };
  return { kind: 'uncertain' };
}

export const personalQuestionAction = createServerFn({ method: 'POST' })
  .validator(validate)
  .handler(async ({ data }): Promise<QuestionResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    const { env } = await import('cloudflare:workers');
    const settings = env as Partial<SessionEnv> & { KERNEL_ORIGIN?: string };
    const request = getRequest();
    const authorization = await prepareExpectedReader(request, settings, data);
    if (!authorization || !settings.KERNEL_ORIGIN) return { kind: 'denied' };
    return resolvePersonalQuestions(
      createOwnVoteClient(settings.KERNEL_ORIGIN, authorization),
      authorization,
      data,
      request.signal,
    );
  });
