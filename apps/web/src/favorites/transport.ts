import { contentFavorites } from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../kernel/client';
import { isPlatformClosedError } from '../kernel/platform-closed';
import { preparedPrivateReaderOrigin, type PrivateReaderOrigin } from '../moderation/private-reader-origin';
import type { SessionEnv } from '../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';
import { validateFavoriteRead, validateFavoriteWrite, type FavoritePage, type FavoriteStates } from './contract';

type FavoriteFailure = { kind: 'closed' | 'missing' | 'unavailable' };
type FavoriteResponse =
  | FavoriteFailure
  | { kind: 'list'; readerOrigin: PrivateReaderOrigin; page: FavoritePage }
  | { kind: 'states'; readerOrigin: PrivateReaderOrigin; states: FavoriteStates };
type FavoriteWriteResponse = FavoriteFailure | { kind: 'saved'; readerOrigin: PrivateReaderOrigin };

async function prepareReader(subject: string) {
  setResponseHeader('Cache-Control', 'private, no-store');
  const request = getRequest();
  await prepareSession(request, env as Partial<SessionEnv>);
  const authorization = viewerCredential(request);
  if (!authorization || sessionSubject(request) !== subject) return null;
  const readerOrigin = await preparedPrivateReaderOrigin(request, authorization);
  if (!readerOrigin) return null;
  return {
    readerOrigin,
    options: { headers: { authorization }, fetch: { cache: 'no-store' as const, signal: request.signal } },
  };
}

function failure(status: number): FavoriteFailure {
  if (status === 401 || status === 403) return { kind: 'closed' };
  if (status === 404) return { kind: 'missing' };
  return { kind: 'unavailable' };
}

function transportFailure(error: unknown): FavoriteFailure {
  return { kind: isPlatformClosedError(error) ? 'closed' : 'unavailable' };
}

export const readFavorites = createServerFn({ method: 'GET' })
  .validator(validateFavoriteRead)
  .handler(async ({ data }): Promise<FavoriteResponse> => {
    const reader = await prepareReader(data.subject);
    if (!reader) return { kind: 'closed' };
    const { readerOrigin, options } = reader;
    const client = contentFavorites(kernelClient());
    try {
      if (data.kind === 'list') {
        const result = await client.get({
          ...options,
          query: { sort: data.sort, limit: 20, ...(data.cursor === undefined ? {} : { cursor: data.cursor }) },
        });
        return result.status === 200 && result.data
          ? { kind: 'list', readerOrigin, page: result.data }
          : failure(result.status);
      }
      const result = await client.states.get({
        ...options,
        query: { threadId: data.threadId, ...(data.postIds.length ? { postIds: data.postIds.join(',') } : {}) },
      });
      return result.status === 200 && result.data?.available
        ? { kind: 'states', readerOrigin, states: result.data }
        : failure(result.status);
    } catch (error) {
      return transportFailure(error);
    }
  });

export const writeFavorite = createServerFn({ method: 'POST' })
  .validator(validateFavoriteWrite)
  .handler(async ({ data }): Promise<FavoriteWriteResponse> => {
    const reader = await prepareReader(data.subject);
    if (!reader || reader.readerOrigin.csrfFingerprint !== data.csrfFingerprint) return { kind: 'closed' };
    const { readerOrigin, options } = reader;
    const request = {
      ...options,
      headers: { ...options.headers, 'idempotency-key': JSON.stringify(data.idempotencyKey) },
    };
    const client = contentFavorites(kernelClient());
    try {
      const result =
        data.kind === 'save'
          ? await client.target.put(
              { threadId: data.threadId, ...(data.postId === undefined ? {} : { postId: data.postId }) },
              request,
            )
          : data.kind === 'remove'
            ? await client({ id: data.id }).delete(undefined, request)
            : await client({ id: data.id }).patch(
                data.kind === 'annotate' ? { note: data.note } : { moveToFirst: true },
                request,
              );
      return result.status === 200 && !result.error ? { kind: 'saved', readerOrigin } : failure(result.status);
    } catch (error) {
      return transportFailure(error);
    }
  });
