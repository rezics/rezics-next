import { QueryClientContext } from '@tanstack/react-query';
import { useContext, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type SyntheticEvent } from 'react';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { browserObservation, browserSessionOwner, sessionCsrfToken, useReaderAddress } from '../reader/lifetime/index';
import { readSavedDiscussions, type SavedDiscussion } from './saved-discussions-read';
import { threadLocation } from './thread-href';

type Cursor = string | null;
type PageAddress = { cursor: Cursor; predecessors: readonly Cursor[] };
const firstPage: PageAddress = { cursor: null, predecessors: [] };
const maxPredecessors = 8;

type Page = {
  address: PageAddress;
  signal: AbortSignal;
  result: Awaited<ReturnType<typeof readSavedDiscussions>> | { state: 'loading' };
};

type ReturnAddress = (threadId: string) => string | undefined;

/** Only the mounted browser session can open a list. Never hydrate or cache its pages. */
export function SavedDiscussions({ returnFor }: { returnFor: ReturnAddress }) {
  const client = useContext(QueryClientContext);
  const owner = useSyncExternalStore(
    browserSessionOwner.subscribe,
    browserSessionOwner.getSnapshot,
    browserSessionOwner.getServerSnapshot,
  );
  const address = useReaderAddress(null, undefined, getLocale(), getLocale);
  if (!client || owner.client !== client) return null;
  const source = browserObservation(client);
  const reader = source.getSnapshot();
  if (reader.state !== 'signed-in') return null;
  return (
    <SavedDiscussionsDialog
      key={JSON.stringify([owner.revision, reader.observation.id, address.key])}
      viewerId={reader.observation.subject}
      returnFor={returnFor}
      source={source}
      current={() =>
        browserSessionOwner.getSnapshot() === owner && source.getSnapshot() === reader && address.isCurrent()
      }
    />
  );
}

function SavedDiscussionsDialog({
  viewerId,
  returnFor,
  source,
  current,
}: {
  viewerId: string;
  returnFor: ReturnAddress;
  source: ReturnType<typeof browserObservation>;
  current(): boolean;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const jump = useRef<HTMLElement | null>(null);
  const active = useRef<AbortController | null>(null);
  const [page, setPage] = useState<Page | null>(null);

  function close() {
    active.current?.abort();
    active.current = null;
    setPage(null);
  }

  useLayoutEffect(() => {
    const stop = source.subscribeRetirement(close);
    const hide = () => {
      if (document.visibilityState === 'hidden') close();
    };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', close);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', close);
      active.current?.abort();
    };
  }, [source]);

  async function load(address: PageAddress) {
    if (!trigger.current || !current() || document.visibilityState === 'hidden') return;
    if (page?.result.state === 'loading' || active.current?.signal !== page?.signal) return;
    jump.current = null;
    active.current?.abort();
    active.current = new AbortController();
    const { signal } = active.current;
    content.current?.focus();
    if (signal.aborted || !current()) return;
    // The private read uses POST, so the session middleware requires the current token.
    const csrfToken = sessionCsrfToken();
    if (!csrfToken) {
      setPage({ address: firstPage, signal, result: { state: 'denied' } });
      return;
    }
    // Stage coordinates only. Retry reads the same target without pushing or popping again.
    const { cursor, predecessors } = address;
    setPage({ address, signal, result: { state: 'loading' } });
    try {
      const result = await readSavedDiscussions({
        data: { viewerId, ...(cursor ? { cursor } : {}) },
        headers: { 'X-CSRF-Token': csrfToken },
        signal,
      });
      if (signal.aborted || !current()) return;
      if (
        result.state === 'ready' &&
        result.next !== null &&
        (result.next === cursor || predecessors.includes(result.next))
      ) {
        setPage({ address, signal, result: { state: 'unavailable' } });
        return;
      }
      const reset = result.state === 'denied' || result.state === 'expired';
      setPage({ address: reset ? firstPage : address, signal, result });
    } catch {
      if (!signal.aborted && current()) setPage({ address, signal, result: { state: 'unavailable' } });
    }
  }

  const result = page?.result;
  const address = page?.address ?? firstPage;
  // null is a known first page. undefined means we reached the retained edge.
  const previous = address.predecessors.at(-1);
  const next =
    result?.state === 'ready' && result.next
      ? { cursor: result.next, predecessors: [...address.predecessors, address.cursor].slice(-maxPredecessors) }
      : null;
  const title = m.thread_saved_discussions_title();
  return (
    <>
      <Button
        ref={trigger}
        type="button"
        size="sm"
        variant="outline"
        aria-haspopup="dialog"
        aria-expanded={!!page}
        aria-controls={page ? id : undefined}
        className="h-auto min-h-9 max-w-full whitespace-normal wrap-anywhere"
        onClick={() => void load(firstPage)}
      >
        {title}
      </Button>
      <ResponsiveDialog
        id={id}
        open={!!page}
        onOpenChange={(open) => {
          if (!open) close();
        }}
        title={title}
        description={m.thread_saved_discussions_private()}
        closeLabel={m.post_sections_close()}
        finalFocus={() => {
          if (!current()) return false;
          const post = jump.current;
          return post?.isConnected && !post.closest('[hidden], [inert]') ? post : trigger.current ?? false;
        }}
      >
        {page && result ? (
          <div ref={content} tabIndex={-1} className="min-w-0 space-y-3 text-sm outline-none">
            <p role="status" className={result.state === 'ready' && result.items.length ? 'sr-only' : undefined}>
              {pageStatus(page)}
            </p>
            {result.state === 'ready' && result.items.length > 0 ? (
              <ul className="max-h-[45dvh] divide-y overflow-y-auto overscroll-contain">
                {result.items.map((item) => (
                  <SavedDiscussionLink
                    key={item.threadId}
                    item={item}
                    current={() => !page.signal.aborted && current()}
                    origin={returnFor(item.threadId)}
                    onResume={(post) => {
                      jump.current = post;
                      close();
                    }}
                  />
                ))}
              </ul>
            ) : null}
            {result.state !== 'loading' ? (
              <div className="flex flex-wrap gap-2">
                {(address.cursor && previous !== null) || result.state === 'expired' ? (
                  <Button type="button" size="sm" variant="ghost" onClick={() => void load(firstPage)}>
                    {m.library_collections_first_page()}
                  </Button>
                ) : null}
                {previous !== undefined ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => void load({ cursor: previous, predecessors: address.predecessors.slice(0, -1) })}
                  >
                    {m.public_account_previous_page()}
                  </Button>
                ) : null}
                {result.state !== 'expired' ? (
                  <Button type="button" size="sm" variant="ghost" onClick={() => void load(address)}>
                    {result.state === 'ready' ? m.thread_saved_discussions_refresh() : m.changes_retry()}
                  </Button>
                ) : null}
                {next ? (
                  <Button type="button" size="sm" variant="outline" onClick={() => void load(next)}>
                    {m.threads_next_page()}
                  </Button>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </ResponsiveDialog>
    </>
  );
}

function pageStatus({ result, address }: Page) {
  switch (result.state) {
    case 'loading':
      return m.thread_saved_discussions_loading();
    case 'denied':
      return m.thread_saved_discussions_denied();
    case 'expired':
      return m.thread_review_cursor_expired();
    case 'unavailable':
      return m.thread_saved_discussions_unavailable();
    case 'ready':
      if (result.items.length) return m.thread_saved_discussions_loaded();
      if (result.next) return m.public_read_sparse();
      return address.cursor ? m.thread_saved_discussions_end() : m.thread_saved_discussions_empty();
  }
}

function SavedDiscussionLink({
  item,
  current,
  origin,
  onResume,
}: {
  item: SavedDiscussion;
  current(): boolean;
  origin: string | undefined;
  onResume(post: HTMLElement | null): void;
}) {
  const post = item.position.state === 'saved' ? item.position.postId : undefined;
  function guard(event: SyntheticEvent<HTMLAnchorElement>) {
    if (!current()) event.preventDefault();
  }
  return (
    <li>
      <a
        className="block space-y-1 rounded-sm px-2 py-3 wrap-anywhere hover:bg-muted focus-visible:outline-2"
        href={threadLocation(getLocale(), { id: item.threadId, title: item.title }, undefined, post, undefined, origin)}
        onAuxClick={guard}
        onContextMenu={guard}
        onDragStart={guard}
        onClick={(event) => {
          guard(event);
          if (event.defaultPrevented || event.button !== 0 || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey)
            return;
          const link = event.currentTarget;
          if (link.pathname !== location.pathname || link.search !== location.search) return;
          // A same-page fragment jump leaves the dialog mounted. Hand focus to the admitted occurrence.
          const target = post ? document.getElementById(`post-${post}`) : null;
          const list = target?.closest('ol');
          onResume(list?.id === `thread-${item.threadId}` && list.getAttribute('aria-hidden') !== 'true' ? target : null);
        }}
      >
        <span className="block text-xs text-muted-foreground">
          {item.kind === 'review' ? m.home_feed_kind_review() : m.home_card_kind_discussion()}
        </span>
        <bdi className="block font-medium">{item.title?.trim() || m.threads_untitled()}</bdi>
        <span className="block underline underline-offset-4">
          {post ? m.thread_reading_position_resume() : m.thread_reading_position_restart()}
        </span>
      </a>
    </li>
  );
}
