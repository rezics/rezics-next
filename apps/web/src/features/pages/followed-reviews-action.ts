import { parseSubjectReviewQuery } from '@rezics/composition';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { isLocale } from '../../paraglide/runtime.js';
import type { SessionEnv } from '../../session/client';
import { COMMUNITY_PAGE_LIMIT, COMMUNITY_CURSOR_LIMIT, type CommunityRequest } from './subject-community';

const id = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
export type FollowedReviewInput = { request: CommunityRequest; locale: string; viewer: string };

// Keep both the account binding and the private continuation out of address bars and public page reads.
export const readFollowedReviews = createServerFn({ method: 'POST', strict: false })
  .validator(({ request, viewer, locale }: FollowedReviewInput) => {
    if (
      !request ||
      request.kind !== 'subjectThreads' ||
      request.threadKind !== 'review' ||
      !id.test(request.id) ||
      !id.test(request.place) ||
      !isLocale(locale) ||
      typeof viewer !== 'string' ||
      !viewer ||
      viewer.length > 128 ||
      !Number.isInteger(request.limit) ||
      request.limit < 1 ||
      request.limit > COMMUNITY_PAGE_LIMIT ||
      (request.sort !== undefined && request.sort !== 'newest' && request.sort !== 'oldest') ||
      (request.cursor !== undefined &&
        (typeof request.cursor !== 'string' || !request.cursor || request.cursor.length > COMMUNITY_CURSOR_LIMIT))
    )
      throw new TypeError('Invalid followed review window');
    parseSubjectReviewQuery(request.reviewQuery);
    return { request, viewer, locale };
  })
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const { env } = await import('cloudflare:workers');
    const { prepareSession, sessionSubject, viewerCredential } = await import('../../session/request');
    const { kernelClient } = await import('../../kernel/client');
    const { composedCommunityRegion, regionAuthorIds } = await import('./subject-community');
    const { readPageAuthors } = await import('../../identity/read');
    const http = getRequest();
    await prepareSession(http, env as Partial<SessionEnv>);
    const authorization = viewerCredential(http);
    if (!authorization || sessionSubject(http) !== data.viewer) return null;
    const { request } = data;
    const client = kernelClient(data.locale);
    const query = {
      place: request.place,
      kind: 'review' as const,
      following: '1' as const,
      limit: String(request.limit),
      ...request.reviewQuery,
      ...(request.sort ? { sort: request.sort } : {}),
      ...(request.cursor ? { cursor: request.cursor } : {}),
    };
    const response = await client.subjects({ id: request.id }).threads.get({
      headers: { authorization },
      query,
      fetch: { signal: http.signal, cache: 'no-store' },
    });
    const body = response.error ? response.error.value : response.data;
    const region = composedCommunityRegion({ status: response.status, body }, request, 'following');
    const authors = await readPageAuthors(client, regionAuthorIds(region), http.signal);
    return { region, authors };
  });
