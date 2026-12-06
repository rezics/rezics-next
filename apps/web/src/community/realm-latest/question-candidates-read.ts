import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { notFound } from '@tanstack/react-router';
import { kernelClient } from '../../kernel/client';
import { threadTitleCodeUnitLimit } from '../../threads/authoring-limits';
import { boardOpeningMatches } from '../../threads/board-opening';

const contentId = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export type PublicQuestionCandidate = Readonly<{ id: string; title: string; subjectIds: readonly string[] }>;

/** Read one anonymous Board window. The composer sends only the Board ID. */
export const readPublicQuestionCandidates = createServerFn({ method: 'GET' })
  .validator((input: unknown) => {
    if (typeof input !== 'string' || !contentId.test(input)) throw notFound();
    return input;
  })
  .handler(async ({ data: boardId }): Promise<PublicQuestionCandidate[] | null> => {
    setResponseHeader('cache-control', 'private, no-store');
    try {
      const result = await kernelClient()
        .audiences({ id: boardId })
        .page.get({
          query: { sort: 'active' },
          fetch: { signal: getRequest().signal, cache: 'no-store', credentials: 'omit', redirect: 'manual' },
        });
      if (result.status !== 200 || result.error || !result.data) return null;
      const { board, pinnedThreads, threads } = result.data;
      if (
        board.id !== boardId ||
        board.purpose !== 'discussion' ||
        board.visibility !== 'published' ||
        board.availability !== 'available'
      )
        return null;

      const candidates = new Map<string, PublicQuestionCandidate>();
      for (const card of [...pinnedThreads, ...threads]) {
        const { thread, comments } = card;
        if (
          candidates.has(thread.id) ||
          thread.boardId !== boardId ||
          !boardOpeningMatches(card, thread) ||
          thread.kind !== 'discussion' ||
          thread.visibility !== 'published' ||
          thread.availability !== 'available' ||
          thread.firstPost.availability !== 'available' ||
          thread.firstPost.visibility !== 'published' ||
          !thread.title?.trim() ||
          thread.title.length > threadTitleCodeUnitLimit ||
          comments.state !== 'current' ||
          comments.cohort !== 'public' ||
          !Number.isSafeInteger(comments.count.value) ||
          comments.count.value < 1
        )
          continue;
        candidates.set(thread.id, { id: thread.id, title: thread.title, subjectIds: thread.subjectIds });
      }
      return [...candidates.values()];
    } catch {
      return null;
    }
  });
