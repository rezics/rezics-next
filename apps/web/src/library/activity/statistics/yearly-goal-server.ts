import { isYearlyGoalMetric, validYearlyGoalTarget, type YearlyGoalMetric } from '@rezics/progress';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../../../kernel/client';
import type { SessionEnv } from '../../../session/client';
import type { ExpectedReader } from '../../../session/expected-reader';
import { prepareSession, sessionSubject, viewerCredential } from '../../../session/request';
import { originalReadingSender, readingSender, type ReadingPreparation } from './reading-command';
import { readYearlyGoal, writeYearlyGoal } from './yearly-goal-native';
import type { YearlyGoalCommand, YearlyGoalReadResult, YearlyGoalWriteResult } from './yearly-goal-page';

export type YearlyGoalReadRequest = { year: number; metric: YearlyGoalMetric; viewer: string };
export type YearlyGoalDispatch = ExpectedReader & { credential: string; command: YearlyGoalCommand };
export type YearlyGoalPreparation = ReadingPreparation;

function readInput(value: unknown): YearlyGoalReadRequest {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid yearly goal read');
  const input = value as Record<string, unknown>;
  if (
    !isYearlyGoalMetric(input.metric) ||
    !Number.isInteger(input.year) ||
    (input.year as number) < 1 ||
    (input.year as number) > 9999 ||
    typeof input.viewer !== 'string' ||
    input.viewer.length < 1 ||
    input.viewer.length > 128
  )
    throw new Error('Invalid yearly goal read');
  return { year: input.year as number, metric: input.metric, viewer: input.viewer };
}

/** Private payloads enter only a mounted browser visit, never a loader or shared query. */
export const readPrivateYearlyGoal = createServerFn({ method: 'GET' })
  .validator(readInput)
  .handler(async ({ data }): Promise<YearlyGoalReadResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    if (await prepareSession(request, env as Partial<SessionEnv>, { refresh: false })) return { state: 'retired' };
    const authorization = viewerCredential(request);
    if (!authorization || request.headers.has('authorization') || sessionSubject(request) !== data.viewer)
      return { state: 'retired' };
    return readYearlyGoal(kernelClient(), authorization, data.year, request.signal, data.metric);
  });

function dispatchInput(value: unknown): YearlyGoalDispatch {
  const reader = readingSender(value);
  const input = value as Record<string, unknown>;
  if (!input.command || typeof input.command !== 'object' || Array.isArray(input.command))
    throw new Error('Invalid yearly goal dispatch');
  const command = input.command as Record<string, unknown>;
  if (
    Object.keys(command).length !== 5 ||
    !Number.isInteger(command.year) ||
    (command.year as number) < 1 ||
    (command.year as number) > 9999 ||
    !isYearlyGoalMetric(command.metric) ||
    (command.target !== null && !validYearlyGoalTarget(command.metric, command.target)) ||
    !(
      command.expectedRevision === null ||
      (typeof command.expectedRevision === 'string' && /^[1-9][0-9]{0,18}$/.test(command.expectedRevision))
    ) ||
    (command.target === null && command.expectedRevision === null) ||
    typeof command.idempotencyKey !== 'string' ||
    command.idempotencyKey.length < 3 ||
    command.idempotencyKey.length > 1024
  )
    throw new Error('Invalid yearly goal command');
  return { ...reader, command: command as YearlyGoalCommand };
}

export const writePrivateYearlyGoal = createServerFn({ method: 'POST' })
  .validator(dispatchInput)
  .handler(async ({ data }): Promise<YearlyGoalWriteResult> => {
    const sender = await originalReadingSender(data);
    if (!sender) return { state: 'retired' };
    return writeYearlyGoal(kernelClient(), sender.authorization, data.command, sender.signal);
  });
