import type { PublicationThreadsResponse } from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { kernelClient } from '../kernel/client';
import { readWithin } from '../kernel/read-deadline';
import { receiveBoardQuestions, type BoardQuestionStatus } from './board-question-status';
import { isPublicationScopeId } from './publication-scope';

export type RelatedDiscussion = {
  id: string;
  title: string;
  subjectIds: string[];
  question: boolean;
  status: BoardQuestionStatus | null;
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

// Only the place crosses this boundary. Read one anonymous window, even for a signed-in writer.
export const readRelatedDiscussions = createServerFn({ method: 'GET' })
  .validator((placeId: string) => {
    if (!isPublicationScopeId(placeId)) throw new TypeError('Invalid publication place');
    return placeId;
  })
  .handler(async ({ data: placeId }): Promise<RelatedDiscussion[] | null> => {
    setResponseHeader('cache-control', 'private, no-store');
    try {
      return await readWithin(
        async (signal) => {
          const result = await kernelClient()['publication-places']({ placeId }).threads.get({
            query: { kind: 'discussion', sort: 'active', limit },
            fetch: { signal, credentials: 'omit', cache: 'no-store', redirect: 'manual' },
          });
          if (result.error || result.status !== 200 || !result.data) return null;
          return publicOpenings(result.data, placeId);
        },
        getRequest().signal,
        3_000,
      );
    } catch {
      return null;
    }
  });
