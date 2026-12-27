import type { PublicationThreadsResponse } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../kernel/client';
import { readWithin } from '../kernel/read-deadline';
import type { SessionEnv } from '../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';
import { receiveBoardQuestions, type BoardQuestion } from './board-question-status';
import { boardRequestSort } from './discussion-filter-values';
import { isPublicationScopeId } from './publication-scope';

export type RelatedDiscussion = {
  id: string;
  title: string;
  subjectIds: string[];
  question: boolean;
  status: BoardQuestion['status'] | null;
};

const limit = 20;

function publicOpenings(page: PublicationThreadsResponse, placeId: string): RelatedDiscussion[] | null {
  if (
    page.placeId !== placeId ||
    !Array.isArray(page.threads) ||
    page.threads.length > limit ||
    !Array.isArray(page.pinnedThreads) ||
    page.pinnedThreads.length > 5
  )
    return null;

  const rows = new Map<string, RelatedDiscussion>();
  const seen = new Set<string>();
  for (const thread of [...page.pinnedThreads, ...page.threads]) {
    const opening = thread.firstPost;
    if (
      thread.placeId !== placeId ||
      thread.kind !== 'discussion' ||
      !isPublicationScopeId(thread.id) ||
      !isPublicationScopeId(thread.boardId) ||
      !isPublicationScopeId(opening.id) ||
      opening.threadId !== thread.id ||
      opening.parentId !== null
    )
      return null;
    if (seen.has(thread.id)) continue;
    seen.add(thread.id);
    if (
      thread.availability !== 'available' ||
      thread.visibility !== 'published' ||
      opening.availability !== 'available' ||
      opening.visibility !== 'published' ||
      opening.boardId !== thread.boardId ||
      !opening.body ||
      typeof thread.title !== 'string' ||
      !thread.title.trim() ||
      thread.title.length > 1024 ||
      !Array.isArray(thread.subjectIds) ||
      thread.subjectIds.length > 128 ||
      !thread.subjectIds.every(isPublicationScopeId)
    )
      continue;
    rows.set(thread.id, {
      id: thread.id,
      title: thread.title,
      subjectIds: [...thread.subjectIds],
      question: thread.question === true,
      status: null,
    });
  }
  for (const question of receiveBoardQuestions(page.questions, seen) ?? []) {
    const row = rows.get(question.threadId);
    if (row) row.status = question.status;
  }
  return [...rows.values()];
}

// Only the place belongs in the GET address. The reader header can reject a changed session.
export const readRelatedDiscussions = createServerFn({ method: 'GET' })
  .validator((placeId: string) => {
    if (!isPublicationScopeId(placeId)) throw new TypeError('Invalid publication place');
    return placeId;
  })
  .handler(async ({ data: placeId }): Promise<RelatedDiscussion[] | null> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    const writer = request.headers.get('x-rezics-reader');
    if (!writer || request.headers.has('authorization')) return null;
    try {
      return await readWithin(
        async (signal) => {
          if (await prepareSession(request, env as Partial<SessionEnv>)) return null;
          const authorization = viewerCredential(request);
          if (!authorization || sessionSubject(request) !== writer) return null;
          signal.throwIfAborted();
          const client = kernelClient(undefined, authorization);
          const fetch = { signal, credentials: 'omit', cache: 'no-store', redirect: 'manual' } as const;
          const result = await client['publication-places']({ placeId }).threads.get({
            query: { kind: 'discussion', sort: boardRequestSort('active'), limit },
            fetch,
          });
          if (result.error || result.status !== 200 || !result.data) return null;
          // The author may still be a member after a Realm stops being public.
          if (placeId !== PAGE_GLOBAL_CONTEXT) {
            const current = await client.realms({ realmId: placeId }).get({ fetch });
            const realm = current.data?.realm;
            if (
              current.error ||
              current.status !== 200 ||
              realm?.realmId !== placeId ||
              realm.state !== 'active' ||
              realm.visibility !== 'public'
            )
              return null;
          }
          return publicOpenings(result.data, placeId);
        },
        request.signal,
        3_000,
      );
    } catch {
      return null;
    }
  });
