import { QueryClientContext } from '@tanstack/react-query';
import { useContext, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { browserObservation, browserSessionOwner, sessionCsrfToken, useReaderAddress } from '../reader/lifetime/index';
import { readSavedDiscussions, type SavedDiscussion } from './saved-discussions-read';
import { threadLocation } from './thread-href';

type Page = {
  cursor: string | null;
  result: Awaited<ReturnType<typeof readSavedDiscussions>> | { state: 'loading' };
};

/** Only the mounted browser session can open a list. Never hydrate or cache its pages. */
export function SavedDiscussions() {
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
      source={source}
      current={() =>
        browserSessionOwner.getSnapshot() === owner && source.getSnapshot() === reader && address.isCurrent()
      }
    />
  );
}

function SavedDiscussionsDialog({
  viewerId,
  source,
  current,
}: {
  viewerId: string;
  source: ReturnType<typeof browserObservation>;
  current(): boolean;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const active = useRef<AbortController | null>(null);
  const [page, setPage] = useState<Page | null>(null);

  function close() {
    active.current?.abort();
    setPage(null);
  }

  useLayoutEffect(() => {
    const stop = source.subscribeRetirement(() => active.current?.abort());
    window.addEventListener('pagehide', close);
    return () => {
      stop();
      window.removeEventListener('pagehide', close);
      active.current?.abort();
    };
  }, [source]);

  async function load(cursor: string | null) {
    if (!trigger.current || !current() || page?.result.state === 'loading') return;
    active.current?.abort();
    content.current?.focus();
    if (!current()) return;
    // The private read uses POST, so the session middleware requires the current token.
    const csrfToken = sessionCsrfToken();
    if (!csrfToken) {
      setPage({ cursor: null, result: { state: 'denied' } });
      return;
    }
    active.current = new AbortController();
    const { signal } = active.current;
    setPage({ cursor, result: { state: 'loading' } });
    try {
      const result = await readSavedDiscussions({
        data: { viewerId, ...(cursor ? { cursor } : {}) },
        headers: { 'X-CSRF-Token': csrfToken },
        signal,
      });
      if (signal.aborted || !current()) return;
      setPage({ cursor: result.state === 'denied' || result.state === 'expired' ? null : cursor, result });
    } catch {
      if (!signal.aborted && current()) setPage({ cursor, result: { state: 'unavailable' } });
    }
  }

  const result = page?.result;
  const next = result?.state === 'ready' ? result.next : null;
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
        onClick={() => void load(null)}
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
        finalFocus={() => trigger.current ?? false}
      >
        {page && result ? (
          <div ref={content} tabIndex={-1} className="min-w-0 space-y-3 text-sm outline-none">
            <p role="status" className={result.state === 'ready' && result.items.length ? 'sr-only' : undefined}>
              {pageStatus(page)}
            </p>
            {result.state === 'ready' && result.items.length > 0 ? (
              <ul className="max-h-[45dvh] divide-y overflow-y-auto overscroll-contain">
                {result.items.map((item) => (
                  <SavedDiscussionLink key={item.threadId} item={item} current={current} />
                ))}
              </ul>
            ) : null}
            {result.state !== 'loading' ? (
              <div className="flex flex-wrap gap-2">
                {page.cursor || result.state === 'expired' ? (
                  <Button type="button" size="sm" variant="ghost" onClick={() => void load(null)}>
                    {m.library_collections_first_page()}
                  </Button>
                ) : null}
                {result.state !== 'expired' ? (
                  <Button type="button" size="sm" variant="ghost" onClick={() => void load(page.cursor)}>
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

function pageStatus({ result, cursor }: Page) {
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
      return cursor ? m.thread_saved_discussions_end() : m.thread_saved_discussions_empty();
  }
}

function SavedDiscussionLink({ item, current }: { item: SavedDiscussion; current(): boolean }) {
  const post = item.position.state === 'saved' ? item.position.postId : undefined;
  return (
    <li>
      <a
        className="block space-y-1 rounded-sm px-2 py-3 wrap-anywhere hover:bg-muted focus-visible:outline-2"
        href={threadLocation(getLocale(), { id: item.threadId, title: item.title }, undefined, post)}
        onClick={(event) => {
          if (!current()) event.preventDefault();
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
