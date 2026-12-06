import { Link } from '@tanstack/react-router';
import { Avatar, AvatarFallback } from '@rezics/ui/shadcn/avatar';
import { m } from '../paraglide/messages.js';
import type { BoardRealm } from './board-context';
import { admittedBoardReturn, boardReturnMatches } from './board-navigation';
import { getLocale } from '../paraglide/runtime.js';
import { initials } from './initials';
import type { ThreadPost } from './thread-page';
import { ThreadReviewContext, type ThreadReviewContextValue } from './thread-review-context';
import { ConversationContextBreadcrumb, type ConversationContextCrumb } from './conversation-context-breadcrumb';

/** The quiet line above a page title: the Realm, then the board, each linked to its page. */
export function BoardContext({
  realm,
  board,
  global = false,
  audience = false,
  prominent = false,
  boardReturn,
  reviewContext,
  thread,
  posts,
  cursor,
}: {
  realm?: BoardRealm | undefined;
  board?: { id: string; title: string | null } | undefined;
  global?: boolean;
  audience?: boolean;
  prominent?: boolean;
  boardReturn?: string | undefined;
  reviewContext?: ThreadReviewContextValue | undefined;
  thread?: { id: string; title: string | null } | undefined;
  posts?: readonly ThreadPost[] | undefined;
  cursor?: string | null | undefined;
}) {
  if (!realm && !global && !board && !(reviewContext && thread && posts)) return null;
  const origin = admittedBoardReturn(boardReturn);
  const boardHref = origin && boardReturnMatches(origin, board?.id, getLocale()) ? origin : undefined;
  const items: ConversationContextCrumb[] = [];
  if (realm)
    items.push({
      key: 'place',
      label: realm.title,
      link: { render: <Link to="/realms/$id" params={{ id: realm.id }} /> },
    });
  if (global)
    items.push({
      key: 'place',
      label: m.board_directory_global(),
      link: { render: <Link to="/discussions" /> },
    });
  if (board)
    items.push({
      key: 'board',
      label: audience
        ? `${m.work_rating_audience()}${board.title ? ` · ${board.title}` : ''}`
        : (board.title ?? m.threads_untitled()),
      link: boardHref ? { href: boardHref } : { render: <Link to="/audiences/$id" params={{ id: board.id }} /> },
    });

  return (
    <div className="min-w-0 space-y-2">
      <ConversationContextBreadcrumb
        items={items}
        leading={
          prominent ? (
            <Avatar aria-hidden="true" size="sm">
              <AvatarFallback>
                {initials(realm?.title ?? board?.title ?? (global ? m.board_directory_global() : ''))}
              </AvatarFallback>
            </Avatar>
          ) : null
        }
      />
      {reviewContext && thread && posts ? (
        <ThreadReviewContext
          context={reviewContext}
          thread={thread}
          posts={posts}
          cursor={cursor}
          boardReturn={boardReturn}
          locale={getLocale()}
        />
      ) : null}
    </div>
  );
}
