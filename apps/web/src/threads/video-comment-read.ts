import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../kernel/client';
import { reportVerificationConfig } from '../report/verification-config';
import type { SessionEnv } from '../session/client';
import { discussionListReader } from './discussion-list-reader';
import { isPublicationScopeId, type SubjectPublicationScope } from './publication-scope';

type Window = SubjectPublicationScope & {
  viewerId: string | null;
  cursor?: string;
  sort: 'newest' | 'oldest';
};

const limit = 3;

/** Read the explicit comment range. Related discussions and Post appearances have separate owners. */
export const readVideoComments = createServerFn({ method: 'GET' })
  .validator(({ subjectId, placeId, viewerId, cursor, sort }: Window) => {
    if (
      !isPublicationScopeId(subjectId) ||
      !isPublicationScopeId(placeId) ||
      (viewerId !== null && !isPublicationScopeId(viewerId)) ||
      (cursor !== undefined && (typeof cursor !== 'string' || !cursor.length || cursor.length > 4096)) ||
      (sort !== 'newest' && sort !== 'oldest')
    )
      throw new TypeError('Invalid comment window');
    return { subjectId, placeId, viewerId, sort, ...(cursor ? { cursor } : {}) };
  })
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    const { subjectId, placeId, viewerId, sort, cursor } = data;
    const reader = await discussionListReader(request, env as Partial<SessionEnv>, viewerId);
    if (reader.kind !== 'ready') throw new Error('Comment reader changed');
    const result = await kernelClient()
      .subjects({ id: subjectId })
      .threads.get({
        query: {
          place: placeId,
          kind: 'discussion',
          comments: '1',
          sort,
          limit: String(limit),
          ...(cursor ? { cursor } : {}),
        },
        ...(reader.authorization ? { headers: { authorization: reader.authorization } } : {}),
        fetch: { signal: request.signal, cache: 'no-store' },
      });
    if (result.error || !result.data) throw new Error('Comments unavailable');
    const { context, entry, threads, next } = result.data;
    if (
      context.subject.id !== subjectId ||
      context.kind !== 'discussion' ||
      context.place.id !== placeId ||
      (context.place.kind === 'global') !== (placeId === PAGE_GLOBAL_CONTEXT) ||
      (next !== null && (!next || next === cursor || next.length > 4096)) ||
      threads.length > limit ||
      new Set(threads.map((thread) => thread.id)).size !== threads.length ||
      threads.some((thread) => {
        const post = thread.firstPost;
        return (
          thread.kind !== 'discussion' ||
          thread.title !== null ||
          !('comment' in thread && thread.comment === true) ||
          thread.placeId !== placeId ||
          thread.subjectIds.length !== 1 ||
          thread.subjectIds[0] !== subjectId ||
          thread.visibility !== 'published' ||
          post.threadId !== thread.id ||
          post.parentId !== null ||
          post.availability === 'withheld' ||
          (post.availability === 'available' &&
            (post.visibility !== 'published' ||
              post.boardId !== thread.boardId ||
              post.subjectIds.length !== 1 ||
              post.subjectIds[0] !== subjectId))
        );
      })
    )
      throw new Error('Comment source changed');
    const create =
      entry?.state === 'current' &&
      entry.request.subjectId === subjectId &&
      entry.request.placeId === placeId &&
      entry.request.kind === 'discussion'
        ? entry.actions.createThread
        : ('unavailable' as const);
    return {
      protectedRealm: context.place.kind === 'realm' && context.place.visibility === 'protected',
      threads,
      next,
      create,
      viewerId,
      now: new Date().toISOString(),
      verification: reportVerificationConfig(env as Parameters<typeof reportVerificationConfig>[0]),
    };
  });
export type CommentWindow = Awaited<ReturnType<typeof readVideoComments>>;
