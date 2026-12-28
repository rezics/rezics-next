import { sameResource } from '@rezics/operations/resource';
import { contentFavorites } from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { presentSavedTargets } from './subject';
import { kernelClient } from '../kernel/client';
import { isPlatformClosedError } from '../kernel/platform-closed';
import { preparedPrivateReaderOrigin, type PrivateReaderOrigin } from '../moderation/private-reader-origin';
import type { SessionEnv } from '../session/client';
import { discussionReaderSession } from '../threads/discussion-reader-session';
import {
  collectionTarget,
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
  | { kind: 'conflict' | 'saved'; readerOrigin: PrivateReaderOrigin; savedId?: string };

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
    try {
      if (data.kind === 'list' || data.kind === 'review') {
        const result = await client.get({
          ...options,
          query:
            data.kind === 'review'
              ? { favoriteId: data.id }
              : {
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
          !page.collectionId ||
          !Array.isArray(page.entries) ||
          !page.entries.every(
            (entry) => (entry.audience === 'public' || entry.audience === 'private') && isFavoriteNote(entry.note),
          )
        )
          return failure(result.status);
        if (
          data.kind === 'review' &&
          (page.nextCursor !== null || page.entries.length !== 1 || page.entries[0]?.id !== data.id)
        )
          return { kind: 'missing' };
        const entries = page.entries.map(({ target, resource, subjectId, ...entry }) => ({
          ...entry,
          target:
            resource && sameResource(target, resource) && (resource.family !== 'post' || resource.threadId)
              ? resource
              : null,
        }));
        if (data.kind === 'list')
          await presentSavedTargets(entries, options.fetch.signal, options.headers.authorization);
        return { kind: 'list', readerOrigin, page: { ...page, entries } };
      }
      const result = await client.states.get({
        ...options,
        query: { ...data.target, ...(data.postIds?.length ? { postIds: data.postIds.join(',') } : {}) },
      });
      return result.status === 200 && !result.error && result.data?.available && Array.isArray(result.data.posts)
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
    const request = {
      ...options,
      headers: { ...options.headers, 'idempotency-key': JSON.stringify(data.idempotencyKey) },
    };
    const client = contentFavorites(kernelClient());
    try {
      const result =
        data.kind === 'save'
          ? await client.target.put({ target: data.target }, request)
          : data.kind === 'remove'
            ? await client({ id: data.id }).remove.post({ expectedNote: data.expectedNote }, request)
            : await client({ id: data.id }).patch(
                data.kind === 'annotate'
                  ? { note: data.note, expectedNote: data.expectedNote }
                  : data.kind === 'visibility'
                    ? { audience: data.audience }
                    : { moveToFirst: true },
                request,
              );
      const receipt = result.data;
      if (result.status === 409 && (data.kind === 'annotate' || data.kind === 'remove'))
        return { kind: 'conflict', readerOrigin };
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
      if (!confirmed) return { kind: 'unavailable' };
      return { kind: 'saved', readerOrigin, ...(data.kind === 'save' ? { savedId: receipt.id } : {}) };
    } catch (error) {
      return transportFailure(error);
    }
  });

export const placeResource = createServerFn({ method: 'POST' })
  .validator(
    (input: {
      subject: string;
      csrfFingerprint: string;
      idempotencyKey: string;
      collectionId: string;
      target: ReturnType<typeof collectionTarget>;
      expectedVisibility: 'private' | 'public' | 'unlisted';
    }) => {
      if (
        !input.subject ||
        !input.csrfFingerprint ||
        !input.collectionId ||
        !input.idempotencyKey ||
        !['private', 'public', 'unlisted'].includes(input.expectedVisibility)
      )
        throw new Error('Invalid placement');
      return { ...input, target: collectionTarget(input.target) };
    },
  )
  .handler(async ({ data }) => {
    const reader = await prepareReader(data.subject);
    if (reader.kind !== 'ready' || reader.readerOrigin.csrfFingerprint !== data.csrfFingerprint)
      return 'closed' as const;
    const result = await kernelClient()
      .collections({ collectionId: data.collectionId })
      .members.post(
        { target: data.target, expectedVisibility: data.expectedVisibility },
        {
          ...reader.options,
          headers: { ...reader.options.headers, 'idempotency-key': JSON.stringify(data.idempotencyKey) },
        },
      );
    if (!result.error && result.data?.member.id && sameResource(result.data.member.target, data.target))
      return 'added' as const;
    const problem = result.error?.value;
    if (problem && typeof problem === 'object') {
      if ('effect_status' in problem && (problem.effect_status === 'unknown' || problem.effect_status === 'applied'))
        return 'uncertain' as const;
      if ('code' in problem && problem.code === 'collection_full') return 'full' as const;
    }
    if (result.status === 409 || result.status === 412) return 'changed' as const;
    if ([400, 401, 403, 404, 410, 422].includes(result.status)) return 'closed' as const;
    return 'uncertain' as const;
  });
