import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { isPlatformClosedError, type KernelClient } from '@rezics/client';
import { kernelClient } from '../../kernel/client';
import { readWithin } from '../../kernel/read-deadline';
import type { SessionEnv } from '../../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../../session/request';
import { boardProblemCode } from '../../threads/board-reading';
import { pollDirectoryCursor, pollDirectoryId, pollDirectoryStatus, type PollDirectorySearch } from './polls-address';

export type PollDirectoryRead = PollDirectorySearch & { realmId: string; viewerId: string };
type PollDirectoryRoute = ReturnType<KernelClient['realms']>['polls'];
export type PollDirectoryPage = NonNullable<Awaited<ReturnType<PollDirectoryRoute['get']>>['data']>;
export type PollDirectoryResult =
  | { state: 'ready'; page: PollDirectoryPage }
  | { state: 'denied'; refreshExposure?: true }
  | { state: 'unavailable' | 'expired' };

function pollDirectoryRequest(input: unknown): PollDirectoryRead {
  if (!input || typeof input !== 'object') throw new Error('Invalid poll directory request');
  const candidate = input as Record<string, unknown>;
  const { realmId, viewerId, status, cursor } = candidate;
  if (
    !pollDirectoryId(realmId) ||
    !pollDirectoryId(viewerId) ||
    !pollDirectoryStatus(status) ||
    (cursor !== undefined && !pollDirectoryCursor(cursor))
  )
    throw new Error('Invalid poll directory request');
  return { realmId, viewerId, status, ...(cursor === undefined ? {} : { cursor }) };
}

export const readRealmPollDirectory = createServerFn({ method: 'GET' })
  .validator(pollDirectoryRequest)
  .handler(async ({ data: { realmId, viewerId, status, cursor } }): Promise<PollDirectoryResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    try {
      return await readWithin(
        async (signal): Promise<PollDirectoryResult> => {
          await prepareSession(request, env as Partial<SessionEnv>);
          const authorization = viewerCredential(request);
          if (!authorization || sessionSubject(request) !== viewerId) return { state: 'denied', refreshExposure: true };
          signal.throwIfAborted();
          const result = await kernelClient()
            .realms({ realmId })
            .polls.get({
              query: { status, ...(cursor === undefined ? {} : { cursor }) },
              headers: { authorization },
              fetch: { cache: 'no-store', redirect: 'manual', signal },
            });
          if (result.status === 401 || result.status === 403) return { state: 'denied', refreshExposure: true };
          if (result.status === 404) return { state: 'denied' };
          if (cursor !== undefined && (result.status === 400 || result.status === 409)) {
            const code = boardProblemCode(result.error);
            if (code === 'invalid_cursor' || code === 'stale_cursor') return { state: 'expired' };
          }
          if (result.status !== 200 || result.error || !result.data) return { state: 'unavailable' };
          return { state: 'ready', page: result.data };
        },
        request.signal,
        2_000,
      );
    } catch (error) {
      return isPlatformClosedError(error) ? { state: 'denied', refreshExposure: true } : { state: 'unavailable' };
    }
  });
