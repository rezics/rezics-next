import { isPlatformClosedError, type KernelClient } from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../kernel/client';
import { MediaProblem } from '../media/kernel';
import type { SessionEnv } from '../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';
import { moderationCommandHeaders, validateModerationKey } from './command-intent';
import { isReporterStatusId } from './reporter-status-model';

export type ReporterWithdrawalResult = 'withdrawn' | 'revalidate' | 'retry';

function withdrawalInput(input: unknown) {
  if (
    !input ||
    typeof input !== 'object' ||
    !('id' in input) ||
    !isReporterStatusId(input.id) ||
    !('subject' in input) ||
    !isReporterStatusId(input.subject) ||
    !('idempotencyKey' in input)
  )
    throw new Error('Invalid report withdrawal');
  return { id: input.id, subject: input.subject, idempotencyKey: validateModerationKey(input.idempotencyKey) };
}

type WithdrawalInput = ReturnType<typeof withdrawalInput>;

async function sendWithdrawal(
  client: KernelClient,
  data: WithdrawalInput,
  authorization: string,
): Promise<ReporterWithdrawalResult> {
  const { $withdraw } = client.reports({ id: data.id });
  const result = await $withdraw.post(
    {},
    {
      headers: moderationCommandHeaders(authorization, data.idempotencyKey),
      fetch: { cache: 'no-store', redirect: 'manual' },
    },
  );
  if (result.status === 401 || result.status === 403 || result.status === 404 || result.status === 409)
    return 'revalidate';
  const receipt = result.data;
  return result.status === 200 &&
    !result.error &&
    receipt &&
    typeof receipt === 'object' &&
    'reportId' in receipt &&
    receipt.reportId === data.id &&
    'outcome' in receipt &&
    receipt.outcome === 'withdrawn'
    ? 'withdrawn'
    : 'retry';
}

export const withdrawReporterStatus = createServerFn({ method: 'POST' })
  .validator(withdrawalInput)
  .handler(async ({ data }): Promise<ReporterWithdrawalResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    try {
      await prepareSession(request, env as Partial<SessionEnv>);
      const authorization = viewerCredential(request);
      if (!authorization || sessionSubject(request) !== data.subject) return 'revalidate';
      return await sendWithdrawal(kernelClient(), data, authorization);
    } catch (error) {
      if (isPlatformClosedError(error) || (error instanceof MediaProblem && error.problem.status === 403))
        return 'revalidate';
      return 'retry';
    }
  });
