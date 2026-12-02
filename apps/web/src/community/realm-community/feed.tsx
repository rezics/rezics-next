import { MessageSquare } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import { boardRequestHref } from '../../threads/board-navigation';
import { threadLocation } from '../../threads/thread-href';
import type { RealmHome } from '../space';
import { realmViewHref } from './views';

export function RealmDiscussionFeed({
  realm,
  locale,
  path,
  current,
}: {
  realm: RealmHome;
  locale: string;
  path: string;
  current: () => boolean;
}) {
  const rows = realm.boards
    .flatMap((board) =>
      board.recent?.state === 'current' ? board.recent.threads.map((thread) => ({ board, thread })) : [],
    )
    .sort((a, b) => (b.thread.createdAt ?? '').localeCompare(a.thread.createdAt ?? ''));
  const unavailable =
    Boolean(realm.unavailableBoards) || realm.boards.some((board) => board.recent?.state !== 'current');
  const partial =
    Boolean(realm.boardNext) ||
    realm.boards.some((board) => board.recent?.state === 'current' && !board.recent.complete);
  const home = realmViewHref(path, 'home');
  const dates = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
  const numbers = new Intl.NumberFormat(locale);
  return (
    <section aria-labelledby="realm-feed-heading" data-slot="realm-discussion-feed" className="min-w-0">
      <h2 id="realm-feed-heading" className="pb-3 text-lg font-semibold">
        {m.realm_board_recent()}
      </h2>
      {rows.length ? (
        <ul role="list" className="min-w-0 divide-y divide-border border-y border-border">
          {rows.map(({ board, thread }) => {
            const boardHref = boardRequestHref(locale, board.id, { returnTo: home });
            const href = threadLocation(locale, thread, undefined, undefined, undefined, boardHref);
            const count = thread.comments.state === 'current' ? numbers.format(thread.comments.value) : null;
            const replies =
              thread.comments.state !== 'current' || count === null
                ? m.realm_board_recent_replies_unavailable()
                : thread.comments.kind === 'lower-bound'
                  ? m.realm_board_recent_replies_more({ count })
                  : m.realm_board_recent_replies({ count });
            const date = thread.createdAt && Date.parse(thread.createdAt);
            return (
              <li key={thread.id}>
                <article className="min-w-0 space-y-2 py-4 sm:py-5" data-thread-id={thread.id}>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <a
                      href={boardHref}
                      className="font-semibold text-foreground underline-offset-4 hover:underline"
                      onClick={(event) => {
                        if (!current()) event.preventDefault();
                      }}
                    >
                      {board.title ?? m.threads_untitled()}
                    </a>
                    {typeof date === 'number' && Number.isFinite(date) ? (
                      <time dateTime={thread.createdAt}>{dates.format(date)}</time>
                    ) : null}
                  </div>
                  <h3 className="text-lg leading-snug font-semibold sm:text-xl">
                    <a
                      href={href}
                      className="underline-offset-4 hover:underline"
                      onClick={(event) => {
                        if (!current()) event.preventDefault();
                      }}
                    >
                      {thread.title ?? m.threads_untitled()}
                    </a>
                  </h3>
                  {thread.preview ? (
                    <p className="line-clamp-3 text-sm leading-relaxed text-muted-foreground">{thread.preview}</p>
                  ) : null}
                  <a
                    href={href}
                    className="inline-flex min-h-8 items-center gap-1.5 rounded-full bg-muted px-2.5 text-xs text-muted-foreground hover:text-foreground pointer-coarse:min-h-11"
                    aria-label={m.realm_feed_open_replies({ title: thread.title ?? m.threads_untitled(), replies })}
                    onClick={(event) => {
                      if (!current()) event.preventDefault();
                    }}
                  >
                    <MessageSquare className="size-3.5" aria-hidden="true" />
                    {replies}
                  </a>
                </article>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="border-t border-border pt-4 text-sm text-muted-foreground">
          {unavailable || partial ? m.realm_board_recent_unavailable() : m.realm_board_recent_empty()}
        </p>
      )}
      {rows.length && unavailable ? (
        <p className="pt-3 text-sm text-muted-foreground">{m.realm_board_recent_unavailable()}</p>
      ) : null}
      {partial ? (
        <a
          href={realmViewHref(path, 'categories')}
          className="mt-4 inline-flex min-h-10 items-center text-sm font-medium underline underline-offset-4"
        >
          {m.realm_view_categories()}
        </a>
      ) : null}
    </section>
  );
}
