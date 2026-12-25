import { contentFavorites } from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { presentSavedSubjects } from './subject';
import { kernelClient } from '../kernel/client';
import { isPlatformClosedError } from '../kernel/platform-closed';
import { preparedPrivateReaderOrigin, type PrivateReaderOrigin } from '../moderation/private-reader-origin';
import type { SessionEnv } from '../session/client';
import { discussionReaderSession } from '../threads/discussion-reader-session';
import {
  isFavoriteNote,
  validateFavoriteRead,
  validateFavoriteWrite,
  type FavoritePage,
  type FavoriteStates,
} from './contract';

type FavoriteFailure = { kind: 'closed' | 'missing' | 'unavailable' };
type FavoriteResponse =
  | FavoriteFailure
  | { kind: 'list'; readerOrigin: PrivateReaderOrigin; page: FavoritePage }
  | { kind: 'states'; readerOrigin: PrivateReaderOrigin; states: FavoriteStates };
type FavoriteWriteResponse =
  | FavoriteFailure
  | { kind: 'rejected' }
  | { kind: 'conflict' | 'saved'; readerOrigin: PrivateReaderOrigin };

async function prepareReader(subject: string) {
  setResponseHeader('Cache-Control', 'private, no-store');
  const request = getRequest();
  const session = await discussionReaderSession(request, env as Partial<SessionEnv>, subject);
  if (session.kind !== 'ready') return { kind: session.kind === 'denied' ? 'closed' : 'unavailable' } as const;
  const { authorization } = session;
  const readerOrigin = await preparedPrivateReaderOrigin(request, authorization);
  if (!readerOrigin) return { kind: 'closed' } as const;
  return {
    kind: 'ready' as const,
    readerOrigin,
    options: {
      headers: { authorization },
      fetch: { cache: 'no-store', redirect: 'manual', signal: request.signal } as const,
    },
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
    if (reader.kind !== 'ready') return reader;
    const { readerOrigin, options } = reader;
    const client = contentFavorites(kernelClient());
    const destination = data.collectionId ? { collectionId: data.collectionId } : {};
    try {
      if (data.kind === 'list') {
        const result = await client.get({
          ...options,
          query: {
            ...destination,
            sort: data.sort,
            limit: 20,
            ...(data.cursor === undefined ? {} : { cursor: data.cursor }),
          },
        });
        const page = result.data;
        if (
          result.status !== 200 ||
          result.error ||
          !page ||
          page.collectionId !== data.collectionId ||
          !Array.isArray(page.entries) ||
          !page.entries.every(
            (entry) => (entry.audience === 'public' || entry.audience === 'private') && isFavoriteNote(entry.note),
          )
        )
          return failure(result.status);
        await presentSavedSubjects(page.entries, options.fetch.signal, options.headers.authorization);
        return { kind: 'list', readerOrigin, page };
      }
      const scope = data.copies ? { copies: data.copies } : {};
      const result = await client.states.get({
        ...options,
        query:
          data.kind === 'resource'
            ? { ...destination, ...scope, ...data.resource }
            : {
                ...destination,
                ...scope,
                threadId: data.threadId,
                ...(data.postIds.length ? { postIds: data.postIds.join(',') } : {}),
              },
      });
      return result.status === 200 &&
        !result.error &&
        result.data?.available &&
        result.data.collectionId === data.collectionId &&
        Array.isArray(result.data.posts) &&
        (!data.copies ||
          !result.data.copies ||
          (Array.isArray(result.data.copies.entries) &&
            [...result.data.copies.entries, result.data.copies.selected].every(
              (copy) => copy === null || (!!copy.id && (copy.audience === 'public' || copy.audience === 'private')),
            )))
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
    if (reader.kind !== 'ready') return reader;
    if (reader.readerOrigin.csrfFingerprint !== data.csrfFingerprint) return { kind: 'closed' };
    const { readerOrigin, options } = reader;
    const destination =
      data.kind === 'save'
        ? {
            ...(data.collectionId ? { collectionId: data.collectionId } : {}),
            ...(data.audience ? { audience: data.audience } : {}),
          }
        : {};
    const request = {
      ...options,
      headers: { ...options.headers, 'idempotency-key': JSON.stringify(data.idempotencyKey) },
    };
    const client = contentFavorites(kernelClient());
    try {
      const result =
        data.kind === 'save'
          ? await client.target.put(
              'resource' in data
                ? { ...destination, ...data.resource }
                : {
                    ...destination,
                    threadId: data.threadId,
                    ...(data.postId === undefined ? {} : { postId: data.postId }),
                  },
              request,
            )
          : data.kind === 'remove'
            ? await client({ id: data.id }).delete(undefined, request)
            : await client({ id: data.id }).patch(
                data.kind === 'annotate'
                  ? { note: data.note, expectedNote: data.expectedNote }
                  : data.kind === 'visibility'
                    ? { audience: data.audience }
                    : { moveToFirst: true },
                request,
              );
      const receipt = result.data;
      if (data.kind === 'annotate' && result.status === 409) return { kind: 'conflict', readerOrigin };
      if ([400, 410, 413, 422].includes(result.status)) return { kind: 'rejected' };
      if (result.status !== 200 || result.error || !receipt || typeof receipt !== 'object' || Array.isArray(receipt))
        return failure(result.status);
      const confirmed =
        data.kind === 'remove'
          ? Object.keys(receipt).length === 0
          : data.kind === 'save'
            ? typeof receipt.id === 'string' &&
              /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(receipt.id)
            : receipt.id === data.id;
      return confirmed ? { kind: 'saved', readerOrigin } : { kind: 'unavailable' };
    } catch (error) {
      return transportFailure(error);
    }
  });
