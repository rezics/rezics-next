import { notFound } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import type { SessionEnv } from '../../session/client';
import type { WorkRatingVisit } from './work-rating-sources';
import { GLOBAL } from '../../ratings/question-ids';

export type WorkRatingInput = WorkRatingVisit & { expectedReader: string | null; draw: number };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const readWorkRatingSources = createServerFn({ method: 'GET', strict: false })
  .validator((input: WorkRatingInput) => {
    if (
      !input ||
      !uuid.test(input.subjectId) ||
      !Number.isFinite(input.draw) ||
      input.draw < 0 ||
      input.draw >= 1 ||
      !['book', 'screen', 'game', 'asset'].includes(input.domain) ||
      typeof input.locale !== 'string' ||
      input.locale.length < 1 ||
      input.locale.length > 35 ||
      (input.realm !== undefined && (!uuid.test(input.realm) || input.realm === GLOBAL)) ||
      (input.expectedReader !== null &&
        (typeof input.expectedReader !== 'string' || !input.expectedReader || input.expectedReader.length > 128))
    )
      throw notFound();
    return input;
  })
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const { env } = await import('cloudflare:workers');
    const { kernelClient } = await import('../../kernel/client');
    const { readFeaturedWorkRatings } = await import('./work-rating-sources-read');
    return readFeaturedWorkRatings(
      kernelClient(data.locale),
      getRequest(),
      env as Partial<SessionEnv> & { WORK_RATING_SOURCES?: string },
      data,
    );
  });
