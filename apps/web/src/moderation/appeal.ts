import { isPlatformClosedError, SESSION_HEADER, type KernelClient } from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../kernel/client';
import { MediaProblem } from '../media/kernel';
import type { SessionEnv } from '../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';
import { bindDecisionSource, decisionReadAdapters, type ModerationDecision } from './decision-read';
import { moderationCommandHeaders, validateModerationKey } from './command-intent';

type AppealResult = { status: number; error?: unknown; receiptId?: string };
type AppealReads = {
  appeal: (id: string, statement: string) => Promise<AppealResult>;
  decision: (id: string) => Promise<ModerationDecision | null>;
  source?: () => string | null;
};
export type DecisionAppealReadback =
  | { state: 'available'; decision: ModerationDecision; nativeSourceFingerprint: string }
  | { state: 'unavailable' };
export type AppealSubmission =
  | { state: 'acknowledged'; readback: DecisionAppealReadback; receiptId?: string }
  | { state: 'invalid'; text: string }
  | { state: 'denied' }
  | { state: 'refused' }
  | { state: 'conflict'; readback: DecisionAppealReadback }
  | { state: 'failed' };

async function currentReadback(
  id: string,
  reads: AppealReads,
  receiptId?: string,
): Promise<DecisionAppealReadback | 'denied'> {
  // The decision adapter returns null only for an explicit refusal. A failed dependency throws.
  const decision = await reads.decision(id).catch((error) => (isPlatformClosedError(error) ? null : undefined));
  if (decision === null) return 'denied';
  if (!decision || decision.id !== id) return { state: 'unavailable' };
  if (receiptId && decision.appeal && decision.appeal.id !== receiptId) return { state: 'unavailable' };
  const source = await bindDecisionSource(decision, undefined, reads.source?.()).catch(() => ({
    state: 'unavailable' as const,
  }));
  return source.state === 'available'
    ? { state: 'available', decision, nativeSourceFingerprint: source.fingerprint }
    : { state: 'unavailable' };
}

/** The command receipt and the separate current decision readback remain independent results. */
export async function submitDecisionAppeal(id: string, text: string, reads: AppealReads): Promise<AppealSubmission> {
  const result = await reads.appeal(id, text);
  if ((result.status === 201 || result.status === 200) && !result.error) {
    const readback = await currentReadback(id, reads, result.receiptId);
    return readback === 'denied'
      ? { state: 'denied' }
      : { state: 'acknowledged', readback, ...(result.receiptId ? { receiptId: result.receiptId } : {}) };
  }
  if ([401, 403, 404].includes(result.status)) return { state: 'denied' };
  if (result.status === 422 && Array.from(text).length > 2000) return { state: 'invalid', text };
  if (result.status === 409 || result.status === 422) {
    const readback = await currentReadback(id, reads);
    return readback === 'denied' ? { state: 'denied' } : { state: 'conflict', readback };
  }
  return { state: 'failed' };
}

export const appealDecision = createServerFn({ method: 'POST' })
  .validator((input: unknown) => {
    if (
      !input ||
      typeof input !== 'object' ||
      !('id' in input) ||
      typeof input.id !== 'string' ||
      input.id.length > 128 ||
      !('statement' in input) ||
      typeof input.statement !== 'string'
    )
      throw new Error('Invalid appeal');
    return {
      id: input.id,
      statement: input.statement,
      idempotencyKey: validateModerationKey('idempotencyKey' in input ? input.idempotencyKey : undefined),
    };
  })
  .handler(async ({ data }): Promise<AppealSubmission> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    try {
      await prepareSession(request, env as Partial<SessionEnv>);
      const authorization = viewerCredential(request);
      if (!authorization || !sessionSubject(request)) return { state: 'denied' };
      return await sendDecisionAppeal(kernelClient(), data, authorization);
    } catch (error) {
      if (isPlatformClosedError(error) || (error instanceof MediaProblem && error.problem.status === 403))
        return { state: 'denied' };
      return { state: 'failed' };
    }
  });

export async function sendDecisionAppeal(
  client: KernelClient,
  data: { id: string; statement: string; idempotencyKey: string },
  authorization: string,
): Promise<AppealSubmission> {
  return submitDecisionAppeal(data.id, data.statement, {
    ...decisionReadAdapters(client, authorization),
    appeal: async (id, statement) => {
      const response = await client['moderation-decisions']({ id }).$appeal.post(
        {
          statement,
        },
        {
          headers: moderationCommandHeaders(authorization, data.idempotencyKey),
          fetch: { cache: 'no-store', redirect: 'manual' },
        },
      );
      if (response.status >= 200 && response.status < 300) {
        const receiptId = response.data?.id;
        if (
          response.status !== 201 ||
          response.error ||
          !response.response?.headers.get(SESSION_HEADER) ||
          typeof receiptId !== 'string' ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(receiptId)
        )
          return { status: 500 };
        return { status: 201, receiptId };
      }
      const errorStatus =
        response.error && typeof response.error === 'object' && 'status' in response.error
          ? Number(response.error.status)
          : undefined;
      return { status: response.status ?? errorStatus ?? 500, error: response.error };
    },
  });
}
