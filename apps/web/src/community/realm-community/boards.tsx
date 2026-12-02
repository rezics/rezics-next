import type { ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { boardRequestHref } from '../../threads/board-navigation';
import { threadLocation } from '../../threads/thread-href';
import type { RealmBoard } from '../space';
import type { useShelfContinuationFocus } from '../publication-controls-view';
import type { RealmBoardRecent, RealmBoardRecentThread } from './recent';
import { RealmShelfSection } from './shelf-section';

function purposeLabel(purpose: RealmBoard['purpose']): string {
  return purpose === 'reviews' ? m.realm_board_purpose_reviews() : m.realm_board_purpose_discussion();
}

function commentsLabel(comments: RealmBoardRecentThread['comments']): string | null {
  if (comments.state !== 'current') return m.realm_board_recent_replies_unavailable();
  const count = new Intl.NumberFormat(getLocale()).format(comments.value);
  return comments.kind === 'lower-bound'
    ? m.realm_board_recent_replies_more({ count })
    : m.realm_board_recent_replies({ count });
}

function recentRegion(board: RealmBoard, boardHref: string, current: () => boolean, directory: boolean) {
  const recent: RealmBoardRecent | undefined = board.recent;
  if (!recent) return null;
  if (recent.state === 'unavailable') {
    return (
      <p className="text-sm text-muted-foreground" data-slot="realm-board-recent-unavailable">
        {m.realm_board_recent_unavailable()}
      </p>
    );
  }
  if (!recent.threads.length)
    return recent.complete ? (
      <p className="text-sm text-muted-foreground" data-slot="realm-board-recent-empty">
        {m.realm_board_recent_empty()}
      </p>
    ) : null;
  return (
    <div
      className={directory ? 'min-w-0 space-y-2' : 'min-w-0 space-y-2 border-t border-border pt-3'}
      data-slot="realm-board-recent"
    >
      <p
        aria-hidden="true"
        className={
          directory
            ? 'text-xs font-semibold text-muted-foreground md:hidden'
            : 'text-xs font-semibold text-muted-foreground'
        }
      >
        {m.realm_board_recent()}
      </p>
      <ul className="min-w-0 divide-y divide-border" aria-label={m.realm_board_recent()}>
        {recent.threads.slice(0, 3).map((thread) => {
          const href = threadLocation(
            getLocale(),
            { id: thread.id, title: thread.title },
            undefined,
            undefined,
            undefined,
            boardHref,
          );
          const replies = commentsLabel(thread.comments);
          return (
            <li key={thread.id} className="min-w-0 py-1.5 first:pt-0 last:pb-0">
              <a
                href={href}
                data-slot="realm-board-recent-link"
                data-thread-id={thread.id}
                onClick={(event) => {
                  if (!current()) event.preventDefault();
                }}
                onAuxClick={(event) => {
                  if (!current()) event.preventDefault();
                }}
                onContextMenu={(event) => {
                  if (!current()) event.preventDefault();
                }}
                className="inline-flex max-w-full items-center text-sm underline-offset-4 hover:underline"
              >
                {thread.title ?? m.threads_untitled()}
              </a>
              {replies ? <p className="ps-1 text-xs text-muted-foreground">{replies}</p> : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function RealmCommunityBoards({
  boards,
  unavailable,
  continuation,
  complete,
  focus,
  returnFor,
  canonicalLinkFor,
  current,
  directory = false,
}: {
  returnFor: (id: string) => string | undefined;
  canonicalLinkFor: (board: RealmBoard) => boolean;
  current: () => boolean;
  directory?: boolean;
  boards: RealmBoard[];
  unavailable: number;
  continuation: ReactNode;
  complete: boolean;
  focus: ReturnType<typeof useShelfContinuationFocus>;
}) {
  const locale = getLocale();
  return (
    <RealmShelfSection
      node="boards"
      title={directory ? m.realm_view_categories() : m.realm_boards_heading()}
      focus={focus}
      continuation={continuation}
    >
      {directory ? null : (
        <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">{m.community_boards_description()}</p>
      )}
      {directory && boards.length ? (
        <div
          aria-hidden="true"
          className="hidden grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] gap-8 border-b border-border pb-2 text-xs font-medium text-muted-foreground md:grid"
        >
          <span>{m.realm_category_column()}</span>
          <span>{m.realm_board_recent()}</span>
        </div>
      ) : null}
      {boards.length ? (
        <ul role="list" className="min-w-0 divide-y divide-border">
          {boards.map((board) => {
            const returnTo = returnFor(board.id);
            const visitHref = boardRequestHref(locale, board.id, returnTo ? { returnTo } : {});
            const href = canonicalLinkFor(board) ? boardRequestHref(locale, board.id, {}) : visitHref;
            const visibilityLabel = {
              published: m.catalogue_reports_visibility_visible(),
              draft: m.realm_board_draft(),
              protected: m.realm_board_protected(),
              taken_down: m.catalogue_reports_visibility_taken_down(),
            }[board.visibility];
            return (
              <li
                key={board.id}
                id={`realm-board-${board.id}`}
                ref={board.id === focus.firstId ? focus.itemRef : null}
                tabIndex={-1}
                aria-label={board.id === focus.firstId ? focus.regionLabel : undefined}
                className="min-w-0 focus-visible:outline-2 focus-visible:outline-ring"
              >
                <article
                  data-slot="realm-board-card"
                  data-visibility={board.visibility}
                  className={
                    directory
                      ? 'grid min-w-0 items-start gap-3 py-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] md:gap-8'
                      : 'min-w-0 space-y-3 py-4 sm:py-5'
                  }
                >
                  <header className="min-w-0 space-y-2">
                    <h3 className="text-lg leading-snug font-semibold sm:text-xl">
                      <a
                        href={href}
                        onClick={(event) => {
                          if (!current()) {
                            event.preventDefault();
                            return;
                          }
                          if (
                            href === visitHref ||
                            event.defaultPrevented ||
                            event.button !== 0 ||
                            event.metaKey ||
                            event.ctrlKey ||
                            event.shiftKey ||
                            event.altKey
                          )
                            return;
                          // A normal opening keeps the supplying shelf's return and focus.
                          event.preventDefault();
                          window.location.assign(visitHref);
                        }}
                        onAuxClick={(event) => {
                          if (!current()) event.preventDefault();
                        }}
                        onContextMenu={(event) => {
                          if (!current()) event.preventDefault();
                        }}
                        className="inline-flex max-w-full items-center underline-offset-4 hover:underline"
                        data-slot="realm-board-link"
                      >
                        {board.title ?? m.threads_untitled()}
                      </a>
                    </h3>
                    <div className="flex min-w-0 flex-wrap gap-2 text-xs font-medium">
                      <span className="rounded-full bg-muted px-2.5 py-1 text-muted-foreground">
                        {purposeLabel(board.purpose)}
                      </span>
                      {visibilityLabel && (!directory || board.visibility !== 'published') ? (
                        <span className="rounded-full bg-muted px-2.5 py-1 text-muted-foreground">
                          {visibilityLabel}
                        </span>
                      ) : null}
                    </div>
                    {board.description ? (
                      <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">{board.description}</p>
                    ) : null}
                  </header>
                  {recentRegion(board, visitHref, current, directory)}
                </article>
              </li>
            );
          })}
        </ul>
      ) : unavailable === 0 && complete ? (
        <p className="text-muted-foreground">{m.realm_boards_empty()}</p>
      ) : null}
      {unavailable > 0 ? <p className="text-muted-foreground">{m.realm_boards_unavailable()}</p> : null}
    </RealmShelfSection>
  );
}
