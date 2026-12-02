import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { countFromLinks, type Count } from '../count';

import type { SessionEnv } from '../../session/client';

type AuthorCounts = { books: Count | undefined; followers: number | undefined };

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export const readBookOverviewAuthorCounts = createServerFn({ method: 'GET', strict: false })
  .validator((input: { id: string; locale: string; viewer: string | null }) => {
    if (!uuid.test(input.id) || typeof input.locale !== 'string' || input.locale.length > 35)
      throw new Error('Invalid author address');
    return input;
  })
  .handler(async ({ data }): Promise<AuthorCounts> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    const { kernelClient } = await import('../../kernel/client');
    const { readTargetFollowCount } = await import('../../library/private-follow-counts');
    const { prepareSession, sessionSubject, viewerCredential } = await import('../../session/request');
    const { env } = await import('cloudflare:workers');
    const client = kernelClient(data.locale);
    const books = client
      .subjects({ id: data.id })
      .links.get({
        query: { property: 'schema:author', type: 'schema:Book', limit: 1 },
        fetch: { signal: request.signal },
      })
      .then(({ data, status, error }) => (status === 200 && !error ? countFromLinks(data?.count, 0) : undefined))
      .catch(() => undefined);
    const followers = async () => {
      if (
        data.viewer === null ||
        (await prepareSession(request, env as Partial<SessionEnv>)) ||
        sessionSubject(request) !== data.viewer
      )
        return undefined;
      const authorization = viewerCredential(request);
      if (!authorization) return undefined;
      const result = await readTargetFollowCount(client, authorization, { targetType: 'subject', targetId: data.id });
      return result.state === 'ready' ? result.count : undefined;
    };
    const [bookCount, followerCount] = await Promise.all([books, followers().catch(() => undefined)]);
    return { books: bookCount, followers: followerCount };
  });
