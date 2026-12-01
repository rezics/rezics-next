import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import { changeAcceptedAnswerRequest, type AcceptedAnswerCommand } from './accepted-answer-request';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const isId = (value: unknown): value is string => typeof value === 'string' && uuid.test(value);

function validateAnswer(answer: unknown): AcceptedAnswerCommand['answer'] {
  if (answer === null) return null;
  if (!answer || typeof answer !== 'object' || !('postId' in answer) || !('revisionId' in answer))
    throw new Error('Invalid answer revision');
  const { postId, revisionId } = answer;
  if (!isId(postId) || !isId(revisionId)) throw new Error('Invalid answer revision');
  return { postId, revisionId };
}

function validateChange(input: unknown): AcceptedAnswerCommand {
  if (
    !input ||
    typeof input !== 'object' ||
    !('threadId' in input) ||
    !isId(input.threadId) ||
    !('viewerId' in input) ||
    !isId(input.viewerId) ||
    !('idempotencyKey' in input) ||
    !isId(input.idempotencyKey) ||
    !('expectedSelectionId' in input) ||
    (input.expectedSelectionId !== null && !isId(input.expectedSelectionId)) ||
    !('answer' in input)
  )
    throw new Error('Invalid accepted answer change');
  const { threadId, viewerId, idempotencyKey, expectedSelectionId, answer } = input;
  return { threadId, viewerId, idempotencyKey, expectedSelectionId, answer: validateAnswer(answer) };
}

export const changeAcceptedAnswer = createServerFn({ method: 'POST' })
  .validator(validateChange)
  .handler(({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    return changeAcceptedAnswerRequest(data, getRequest(), env as Partial<SessionEnv>, kernelClient);
  });
