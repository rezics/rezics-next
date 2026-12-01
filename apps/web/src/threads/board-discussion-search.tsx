import { useLocation, useRouter } from '@tanstack/react-router';
import { Button } from '@rezics/ui/shadcn/button';
import { useId, useLayoutEffect, useRef, type FormEvent } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import {
  BOARD_DISCUSSION_QUERY_LIMIT,
  boardDiscussionQuery,
  boardRequestHref,
  boardReturnAnchor,
  boardRowAnchor,
  type BoardSearch,
} from './board-navigation';
import type { BoardDiscussionSearchResult } from './board-discussion-search-read';
import { threadLocation } from './thread-href';
import { BoardQuestionBadge, BoardQuestionStatusNav } from './board-question-controls';

const linkClass = 'font-medium text-primary underline underline-offset-4';

export function BoardDiscussionSearchForm({ boardId, search }: { boardId: string; search: BoardSearch }) {
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const action = boardRequestHref(getLocale(), boardId, {});
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const query = boardDiscussionQuery(input.current?.value);
    if (!query) {
      input.current?.focus();
      return;
    }
    void router.navigate({
      href: boardRequestHref(getLocale(), boardId, {
        query,
        ...(search.returnTo ? { returnTo: search.returnTo } : {}),
        ...(search.questionStatus ? { questionStatus: search.questionStatus } : {}),
      }),
    });
  };
  return (
    <form action={action} method="get" role="search" className="flex flex-wrap items-end gap-2" onSubmit={submit}>
      {search.returnTo ? <input type="hidden" name="returnTo" value={search.returnTo} /> : null}
      {search.questionStatus ? <input type="hidden" name="questionStatus" value={search.questionStatus} /> : null}
      <div className="grid min-w-0 flex-1 basis-52 gap-1 sm:max-w-md">
        <label className="text-sm font-medium" htmlFor={inputId}>
          {m.board_discussion_search_label()}
        </label>
        <input
          key={search.query}
          ref={input}
          className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
          id={inputId}
          name="query"
          type="search"
          required
          maxLength={BOARD_DISCUSSION_QUERY_LIMIT}
          defaultValue={search.query}
        />
      </div>
      <Button type="submit" variant="outline">
        {m.search_submit()}
      </Button>
    </form>
  );
}

export function BoardDiscussionSearchResults({
  result,
  search,
}: {
  result: BoardDiscussionSearchResult;
  search: BoardSearch & { query: string };
}) {
  const { board } = result;
  const hash = useLocation({ select: (location) => location.hash });
  const heading = useRef<HTMLHeadingElement>(null);
  const rows = useRef<HTMLOListElement>(null);
  const locale = getLocale();
  const href = boardRequestHref(locale, board.id, search);
  const returnSearch = {
    ...(search.returnTo ? { returnTo: search.returnTo } : {}),
    ...(search.questionStatus ? { questionStatus: search.questionStatus } : {}),
  };
  const restartSearch = { ...returnSearch, query: search.query };
  const questionStatuses = new Map(
    ('questions' in result ? result.questions : undefined)?.map(({ threadId, status }) => [threadId, status]),
  );

  useLayoutEffect(() => {
    const anchor = boardReturnAnchor(hash);
    if (anchor) {
      const candidates = [...(rows.current?.children ?? [])];
      const identity = anchor.split('--', 1)[0];
      const row =
        candidates.find((candidate) => candidate.id === anchor) ??
        candidates.find((candidate) => candidate.id.split('--', 1)[0] === identity);
      (row instanceof HTMLElement ? row : heading.current)?.focus();
    }
  }, [hash, result]);

  return (
    <section className="min-w-0 space-y-5">
      <a href={boardRequestHref(locale, board.id, returnSearch)} className={linkClass}>
        {m.board_reading_return()}
      </a>
      <h1 className="break-words text-3xl font-semibold">{board.title || m.threads_untitled()}</h1>
      <BoardDiscussionSearchForm boardId={board.id} search={search} />
      {'questions' in result && result.questions !== undefined ? (
        <BoardQuestionStatusNav boardId={board.id} search={restartSearch} />
      ) : null}
      <h2 ref={heading} tabIndex={-1} className="text-xl font-semibold">
        {m.board_discussion_search_results()}
      </h2>
      {'state' in result ? (
        <div role="status" className="space-y-2">
          <p>{m.board_discussion_search_restart_help()}</p>
          <a href={boardRequestHref(locale, board.id, restartSearch)} className={linkClass}>
            {m.search_population_restart()}
          </a>
        </div>
      ) : (
        <>
          {result.threads.length ? (
            <ol ref={rows} className="space-y-3">
              {result.threads.map((thread, index) => {
                const anchor = boardRowAnchor(thread.id, { section: 'ordinary', index });
                const status = questionStatuses.get(thread.id);
                return (
                  <li
                    key={thread.id}
                    id={anchor}
                    tabIndex={-1}
                    className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 [overflow-wrap:anywhere]"
                  >
                    <a
                      href={threadLocation(locale, thread, undefined, undefined, undefined, href + '#' + anchor)}
                      className={linkClass}
                    >
                      {thread.title}
                    </a>
                    {status ? <BoardQuestionBadge status={status} /> : null}
                  </li>
                );
              })}
            </ol>
          ) : (
            <p role="status">
              {result.next
                ? m.board_discussion_search_sparse()
                : search.cursor
                  ? m.board_discussion_search_end()
                  : m.board_discussion_search_empty()}
            </p>
          )}
          {result.next ? (
            <a
              href={boardRequestHref(locale, board.id, { ...restartSearch, cursor: result.next })}
              className={linkClass}
            >
              {m.board_discussion_search_next()}
            </a>
          ) : null}
        </>
      )}
    </section>
  );
}
