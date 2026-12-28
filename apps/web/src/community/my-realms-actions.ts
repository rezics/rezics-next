import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import { requestCsrfToken, sessionSubject } from '../session/request';
import {
  preparedReviewReader,
  sameReviewReader,
  validateReviewReaderExpectation,
  type ReviewReaderExpectation,
  type ReviewReaderProvenance,
} from '../subject/review-reader';
import { validateCursor } from './realm-action-input';
import { loadMyRealms, type MyRealmsPage } from './realm-page-model';

function validateReviewMyRealmsRead(input: unknown): { expected: ReviewReaderExpectation; cursor?: string } {
  if (
    !input ||
    typeof input !== 'object' ||
    !('expected' in input) ||
    ('cursor' in input &&
      input.cursor !== undefined &&
      (typeof input.cursor !== 'string' || input.cursor.length > 4096))
  )
    throw new Error('Invalid review reader');
  return {
    expected: validateReviewReaderExpectation(input.expected),
    ...('cursor' in input && typeof input.cursor === 'string' && input.cursor ? { cursor: input.cursor } : {}),
  };
}

export const readMyRealmsPage = createServerFn({ method: 'GET' })
  .validator(validateCursor)
  .handler(async ({ data }): Promise<MyRealmsPage> => {
    setResponseHeader('cache-control', 'private, no-store');
    return loadMyRealms(kernelClient(), getRequest(), env as Partial<SessionEnv>, data);
  });

export type ReviewMyRealmsRead =
  | { kind: 'ready'; page: MyRealmsPage; provenance: ReviewReaderProvenance }
  | { kind: 'mismatch' };

/** Adds same-request reader provenance while retaining the original bounded My Realms read. */
export const readMyRealmsPageForReview = createServerFn({ method: 'GET' })
  .validator(validateReviewMyRealmsRead)
  .handler(async ({ data }): Promise<ReviewMyRealmsRead> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    const page = await loadMyRealms(kernelClient(), request, env as Partial<SessionEnv>, {
      ...(data.cursor === undefined ? {} : { cursor: data.cursor }),
      preserveCursorFailure: true,
    });
    const provenance = await preparedReviewReader(sessionSubject(request), requestCsrfToken(request));
    if (!page.signedIn || !provenance || !sameReviewReader(data.expected, provenance)) return { kind: 'mismatch' };
    return { kind: 'ready', page, provenance };
  });
