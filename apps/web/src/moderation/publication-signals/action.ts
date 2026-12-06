import type { KernelClient } from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { withVerificationDeadline } from '../../account-verification/deadline';
import { configuredKernelOrigin, kernelClient } from '../../kernel/client';
import type { SessionEnv } from '../../session/client';
import { prepareSession, viewerCredential } from '../../session/request';
import { moderationCommandHeaders } from '../command-intent';
import {
  decodePublicationSignalReview,
  parsePublicationSignalReviewInput,
  type PublicationSignalReviewInput,
  type PublicationSignalReviewResult,
} from './model';

export async function sendNativePublicationSignalReview(
  client: KernelClient,
  authorization: string,
  input: PublicationSignalReviewInput,
  signal: AbortSignal,
): Promise<PublicationSignalReviewResult> {
  try {
    return await withVerificationDeadline(async (deadline) => {
      const response = await client
        ['publication-places']({ placeId: input.placeId })
        .moderation.publicationSignals({ signalId: input.signalId })
        .$markReviewed.post(
          {},
          {
            query: { kind: input.publicationKind ?? 'discussion' },
            headers: moderationCommandHeaders(authorization, input.idempotencyKey),
            fetch: { cache: 'no-store', redirect: 'manual', signal: deadline },
          },
        );
      if (response.status === 200) return decodePublicationSignalReview(response.data, input);
      if (response.status === 401 || response.status === 403) return { state: 'forbidden' };
      if (response.status === 0 || response.status === 408 || response.status >= 500) return { state: 'uncertain' };
      return { state: 'unavailable' };
    }, signal);
  } catch {
    return { state: 'uncertain' };
  }
}

export const markPublicationSignalReviewed = createServerFn({ method: 'POST' })
  .validator(parsePublicationSignalReviewInput)
  .handler(async ({ data }): Promise<PublicationSignalReviewResult> => {
    const request = getRequest();
    setResponseHeader('cache-control', 'private, no-store');
    try {
      await prepareSession(request, env as Partial<SessionEnv>);
      const authorization = viewerCredential(request);
      if (!authorization) return { state: 'forbidden' };
      if (!configuredKernelOrigin()) return { state: 'unavailable' };
      return await sendNativePublicationSignalReview(kernelClient(), authorization, data, request.signal);
    } catch {
      return { state: 'uncertain' };
    }
  });
