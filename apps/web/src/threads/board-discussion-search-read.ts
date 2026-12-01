import type { KernelClient } from '@rezics/client';
import { notFound } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { kernelClient } from '../kernel/client';
import { readWithin } from '../kernel/read-deadline';
import { recordPageReadCacheControl } from '../security/page-cache';
import { boardDiscussionQuery } from './board-navigation';
import { validBoardPinId } from './board-pins/contract';
import { BOARD_ORDINARY_PAGE_LIMIT, BOARD_READING_CURSOR_LIMIT, boardProblemCode } from './board-reading';

type SearchBoard = { id: string; title: string | null };
export type BoardDiscussionSearchResult =
  | { board: SearchBoard; threads: { id: string; title: string }[]; next: string | null }
  | { board: SearchBoard; state: 'restart' };

function validateSearchInput(input: { id: string; query: string; cursor?: string }) {
  const query = boardDiscussionQuery(input?.query);
  if (
    !validBoardPinId(input?.id) ||
    !query ||
    (input.cursor !== undefined &&
      (typeof input.cursor !== 'string' || !input.cursor || input.cursor.length > BOARD_READING_CURSOR_LIMIT))
  )
    throw notFound();
  return { id: input.id, query, ...(input.cursor === undefined ? {} : { cursor: input.cursor }) };
}

export async function loadBoardDiscussionSearch(
  client: KernelClient,
  data: ReturnType<typeof validateSearchInput>,
  signal: AbortSignal,
): Promise<BoardDiscussionSearchResult> {
  const resource = client.boards({ id: data.id });
  const fetch = { credentials: 'omit', cache: 'no-store', signal } as const;
  const boardRead = await resource.get({ fetch });
  if (boardRead.status === 403 || boardRead.status === 404) throw notFound();
  if (!boardRead.data) throw new Error('Board search read failed');
  const board = boardRead.data.board;
  if (board.id !== data.id || board.availability !== 'available' || board.visibility !== 'published') throw notFound();

  const admitted = { id: board.id, title: board.title };
  const page = await resource.threads.get({
    query: {
      sort: 'newest',
      limit: BOARD_ORDINARY_PAGE_LIMIT,
      query: data.query,
      ...(data.cursor === undefined ? {} : { cursor: data.cursor }),
    },
    fetch,
  });
  if (page.status === 403 || page.status === 404) throw notFound();
  if (data.cursor && page.status === 400 && boardProblemCode(page.error) === 'invalid_request')
    return { board: admitted, state: 'restart' };
  if (!page.data) throw new Error('Board discussion search failed');

  const matches = new Map<string, { id: string; title: string }>();
  for (const thread of [...page.data.pinnedThreads, ...page.data.threads]) {
    if (
      thread.boardId === board.id &&
      thread.availability === 'available' &&
      thread.visibility === 'published' &&
      thread.firstPost.availability === 'available' &&
      thread.firstPost.visibility === 'published' &&
      thread.title
    )
      matches.set(thread.id, { id: thread.id, title: thread.title });
  }
  return { board: admitted, threads: [...matches.values()], next: page.data.next };
}

export const readBoardDiscussionSearchPage = createServerFn({ method: 'GET' })
  .validator(validateSearchInput)
  .handler(async ({ data }) => {
    const request = getRequest();
    setResponseHeader('cache-control', 'private, no-store');
    recordPageReadCacheControl(request, 'private, no-store');
    return readWithin((signal) => loadBoardDiscussionSearch(kernelClient(), data, signal), request.signal, 10_000);
  });
