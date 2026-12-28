import { QueryClientContext } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useContext, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type SyntheticEvent } from 'react';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@rezics/ui/shadcn/tabs';
import { Toggle } from '@rezics/ui/shadcn/toggle';
import { choiceGroupClass, choiceItemClass, choiceToggleClass } from '@rezics/ui/choice-controls';
import { ToggleGroup, ToggleGroupItem } from '@rezics/ui/shadcn/toggle-group';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { browserObservation, browserSessionOwner, sessionCsrfToken, useReaderAddress } from '../reader/lifetime/index';
import {
  readSavedDiscussions,
  readTrackedDiscussions,
  type SavedDiscussion,
  type TrackedDiscussion,
} from './saved-discussions-read';
import { threadCommentsHref, threadLocation } from './thread-href';

type Tab = 'saved' | 'tracked';
type Discussion = SavedDiscussion | TrackedDiscussion;
type Cursor = string | null;
type PageAddress = { cursor: Cursor; predecessors: readonly Cursor[] };
const firstPage: PageAddress = { cursor: null, predecessors: [] };
const maxPredecessors = 8;
const searchWindow = 3;

function advance({ cursor, predecessors }: PageAddress, next: string): PageAddress {
  return { cursor: next, predecessors: [...predecessors, cursor].slice(-maxPredecessors) };
}

type Page = {
  tab: Tab;
  address: PageAddress;
  signal: AbortSignal;
  result:
    | Awaited<ReturnType<typeof readSavedDiscussions | typeof readTrackedDiscussions>>
    | { state: 'loading'; step?: number }
    | { state: 'stopped' };
};

type Filters = { title: string; position: SavedDiscussion['position']['state'] | 'unread' | null };
const unfiltered: Filters = { title: '', position: null };
const initialFilters = { saved: unfiltered, tracked: unfiltered };

function displayedTitle(item: Discussion) {
  return item.title?.trim() || m.threads_untitled();
}

function hasUnread(item: Discussion) {
  return 'status' in item && item.status.state === 'unread';
}

function normalizedTitle(title: string) {
  return title.normalize('NFKC').toLocaleLowerCase(getLocale()).replace(/\s+/gu, ' ').trim();
}

// The title stays in the dialog. Only admitted rows from one page are searched.
function matchingRows(items: readonly Discussion[], { title, position }: Filters) {
  const query = normalizedTitle(title);
  return items.filter((item) => {
    if (position === 'unread' && !hasUnread(item)) return false;
    if (position && position !== 'unread' && (!('position' in item) || item.position.state !== position)) return false;
    return !query || normalizedTitle(displayedTitle(item)).includes(query);
  });
}

type ReturnAddress = (threadId: string) =>
  | {
      placeReturn: string | undefined;
      pollReturn?: string | undefined;
      subjectReturn?: string | undefined;
    }
  | undefined;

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
  // Retain only the inactive tab's page address. Reopening it always makes a fresh, authorized read.
  const otherPage = useRef(firstPage);
  const [page, setPage] = useState<Page | null>(null);
  const [filters, setFilters] = useState(initialFilters);

  function clearVisit() {
    otherPage.current = firstPage;
    setFilters(initialFilters);
  }

  function close() {
    active.current?.abort();
    active.current = null;
    clearVisit();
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

  function stop() {
    if (page?.result.state !== 'loading' || page.signal !== active.current?.signal || !current()) return;
    active.current.abort();
    content.current?.focus();
    setPage({ ...page, result: { state: 'stopped' } });
  }

  async function load(start: PageAddress, tab: Tab = page?.tab ?? 'saved', seek = false) {
    if (!trigger.current || !current() || document.visibilityState === 'hidden') return;
    if ((page?.result.state === 'loading' && page.tab === tab) || active.current?.signal !== page?.signal) return;
    jump.current = null;
    active.current?.abort();
    active.current = new AbortController();
    const { signal } = active.current;
    if (page && tab !== page.tab) otherPage.current = page.address;
    else content.current?.focus();
    if (signal.aborted || !current()) return;
    const read = tab === 'saved' ? readSavedDiscussions : readTrackedDiscussions;
    let address = start;
    // Keep the address of each attempted page so Stop, Retry and Previous do not
    // lose a sparse window or skip an unsuccessful read.
    for (let step = 1; step <= searchWindow; step++) {
      if (signal.aborted || !current() || document.visibilityState === 'hidden') return;
      const csrfToken = sessionCsrfToken();
      if (!csrfToken) {
        clearVisit();
        setPage({ tab, address: firstPage, signal, result: { state: 'denied' } });
        return;
      }
      const { cursor, predecessors } = address;
      setPage({ tab, address, signal, result: seek ? { state: 'loading', step } : { state: 'loading' } });
      try {
        const result = await read({
          data: { viewerId, ...(cursor ? { cursor } : {}) },
          headers: { 'X-CSRF-Token': csrfToken },
          signal,
        });
        if (signal.aborted || !current()) return;
        if (result.state === 'ready' && result.next !== null) {
          if (result.next === cursor || predecessors.includes(result.next)) {
            setPage({ tab, address, signal, result: { state: 'unavailable' } });
            return;
          }
          if (seek && step < searchWindow && !matchingRows(result.items, filters[tab]).length) {
            address = advance(address, result.next);
            continue;
          }
        }
        if (result.state === 'denied') clearVisit();
        const reset = result.state === 'denied' || result.state === 'expired';
        setPage({ tab, address: reset ? firstPage : address, signal, result });
      } catch {
        if (!signal.aborted && current()) setPage({ tab, address, signal, result: { state: 'unavailable' } });
      }
      return;
    }
  }

  const result = page?.result;
  const address = page?.address ?? firstPage;
  // null is a known first page. undefined means we reached the retained edge.
  const previous = address.predecessors.at(-1);
  const next = result?.state === 'ready' && result.next ? advance(address, result.next) : null;
  const tracked = page?.tab === 'tracked';
  const selected = filters[page?.tab ?? 'saved'];
  const filtering = Boolean(normalizedTitle(selected.title) || selected.position);
  const items = result?.state === 'ready' ? result.items : [];
  const matches = matchingRows(items, selected);
  if (tracked) matches.sort((a, b) => Number(hasUnread(b)) - Number(hasUnread(a)));

  const panel =
    page && result ? (
      <div ref={content} tabIndex={-1} className="min-w-0 space-y-3 text-sm outline-none">
        {result.state === 'ready' && (items.length > 0 || filtering || next || address.cursor) ? (
          <PageFilters
            tracked={tracked}
            filters={selected}
            change={(value) => {
              if (page.signal.aborted || !current()) return false;
              setFilters((previous) => ({ ...previous, [page.tab]: value }));
              return true;
            }}
          />
        ) : null}
        <p role="status" className={matches.length && !filtering ? 'sr-only' : undefined}>
          {pageStatus(page, filtering ? matches.length : undefined)}
        </p>
        {result.state === 'loading' && result.step && (
          <Button type="button" variant="outline" className="ui-control-sm" onClick={stop}>
            {m.thread_saved_discussions_stop()}
          </Button>
        )}
        {matches.length > 0 ? (
          <ul className="max-h-[45dvh] divide-y overflow-y-auto overscroll-contain">
            {matches.map((item) => (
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
        {filtering && next && (
          <Button
            type="button"
            variant="outline"
            className="ui-control w-full whitespace-normal"
            onClick={() => void load(next, page.tab, true)}
          >
            {m.thread_saved_discussions_seek({ limit: searchWindow })}
          </Button>
        )}
        {result.state !== 'loading' ? (
          <div className="flex flex-wrap gap-2">
            {(address.cursor && previous !== null) || result.state === 'expired' ? (
              <Button
                type="button"
                size="sm"
                className="ui-control-sm"
                variant="ghost"
                onClick={() => void load(firstPage)}
              >
                {m.library_collections_first_page()}
              </Button>
            ) : null}
            {previous !== undefined ? (
              <Button
                type="button"
                size="sm"
                className="ui-control-sm"
                variant="ghost"
                onClick={() => void load({ cursor: previous, predecessors: address.predecessors.slice(0, -1) })}
              >
                {m.public_account_previous_page()}
              </Button>
            ) : null}
            {result.state !== 'expired' ? (
              <Button
                type="button"
                size="sm"
                className="ui-control-sm"
                variant="ghost"
                onClick={() => void load(address)}
              >
                {result.state === 'ready' ? m.thread_saved_discussions_refresh() : m.changes_retry()}
              </Button>
            ) : null}
            {next ? (
              <Button
                type="button"
                size="sm"
                className="ui-control-sm"
                variant="outline"
                onClick={() => void load(next)}
              >
                {m.threads_next_page()}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    ) : null;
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
        className="ui-control-sm"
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
        description={tracked ? m.gaptracked_private() : m.thread_saved_discussions_private()}
        closeLabel={m.post_sections_close()}
        finalFocus={() => {
          if (!current()) return false;
          const post = jump.current;
          return post?.isConnected && !post.closest('[hidden], [inert]') ? post : (trigger.current ?? false);
        }}
      >
        {page ? (
          <Tabs
            value={page.tab}
            onValueChange={(tab) => {
              if ((tab === 'saved' || tab === 'tracked') && page.tab !== tab) void load(otherPage.current, tab);
            }}
          >
            <TabsList aria-label={title} activateOnFocus={false} className="w-full group-data-horizontal/tabs:h-auto">
              <TabsTrigger value="saved" className="ui-control">
                {m.gaptracked_places()}
              </TabsTrigger>
              <TabsTrigger value="tracked" className="ui-control">
                {m.gaptracked_title()}
              </TabsTrigger>
            </TabsList>
            <TabsContent value="saved">{tracked ? null : panel}</TabsContent>
            <TabsContent value="tracked">{tracked ? panel : null}</TabsContent>
          </Tabs>
        ) : null}
      </ResponsiveDialog>
    </>
  );
}

function PageFilters({
  tracked,
  filters,
  change,
}: {
  tracked: boolean;
  filters: Filters;
  change: (value: Filters) => boolean;
}) {
  const id = useId();
  const search = useRef<HTMLInputElement>(null);
  return (
    <div role="search" aria-label={tracked ? m.gaptracked_title() : m.gaptracked_places()} className="space-y-2">
      <Field className="gap-1">
        <FieldLabel htmlFor={id}>{m.thread_saved_discussions_search()}</FieldLabel>
        <Input
          id={id}
          ref={search}
          type="search"
          className="ui-touch-target"
          dir="auto"
          autoComplete="off"
          spellCheck={false}
          maxLength={1024}
          value={filters.title}
          onChange={(event) => change({ ...filters, title: event.currentTarget.value })}
        />
      </Field>
      <div className="flex flex-wrap items-center gap-2">
        {tracked ? (
          <Toggle
            variant="outline"
            className={choiceToggleClass}
            pressed={filters.position === 'unread'}
            onPressedChange={(pressed) => change({ ...filters, position: pressed ? 'unread' : null })}
          >
            {m.gaptracked_filter()}
          </Toggle>
        ) : (
          <ToggleGroup
            aria-label={m.thread_saved_discussions_position()}
            variant="outline"
            spacing={0}
            className={choiceGroupClass}
            value={filters.position ? [filters.position] : []}
            onValueChange={([value]) =>
              change({ ...filters, position: value === 'saved' || value === 'restart' ? value : null })
            }
          >
            <ToggleGroupItem value="saved" className={choiceItemClass}>
              {m.thread_saved_discussions_resumable()}
            </ToggleGroupItem>
            <ToggleGroupItem value="restart" className={choiceItemClass}>
              {m.thread_saved_discussions_missing()}
            </ToggleGroupItem>
          </ToggleGroup>
        )}
        {filters.title || filters.position ? (
          <Button
            variant="ghost"
            type="button"
            size="sm"
            className="ui-control-sm"
            onClick={() => {
              if (change(unfiltered)) search.current?.focus();
            }}
          >
            {m.thread_find_clear()}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function pageStatus({ tab, result, address }: Page, matches: number | undefined) {
  const tracked = tab === 'tracked';
  switch (result.state) {
    case 'stopped':
      return m.thread_saved_discussions_stopped();
    case 'loading':
      if (result.step) return m.thread_saved_discussions_progress({ step: result.step, limit: searchWindow });
      return tracked ? m.gaptracked_loading() : m.thread_saved_discussions_loading();
    case 'denied':
      return m.thread_saved_discussions_denied();
    case 'expired':
      return m.thread_review_cursor_expired();
    case 'unavailable':
      return tracked ? m.thread_unread_failed() : m.thread_saved_discussions_unavailable();
    case 'ready':
      if (result.items.length) {
        if (matches === undefined) return tracked ? m.gaptracked_loaded() : m.thread_saved_discussions_loaded();
        return matches
          ? m.thread_saved_discussions_matches({ count: matches, total: result.items.length })
          : m.thread_saved_discussions_no_matches();
      }
      if (result.next) return m.public_read_sparse();
      if (tracked) return address.cursor ? m.gaptracked_end() : m.gaptracked_empty();
      return address.cursor ? m.thread_saved_discussions_end() : m.thread_saved_discussions_empty();
  }
}

function linkTarget(item: Discussion) {
  if ('position' in item && item.position.state === 'saved')
    return { post: item.position.postId, action: m.thread_reading_position_resume() };
  if ('position' in item)
    return { notice: m.thread_saved_discussions_missing(), action: m.thread_reading_position_restart() };
  switch (item.status.state) {
    case 'unread':
      return { post: item.status.postId, action: m.thread_unread_jump() };
    case 'caught_up':
      return { notice: m.thread_unread_caught_up(), action: m.board_feed_open_thread() };
    case 'restart':
      return { notice: m.thread_unread_missing(), action: m.thread_reading_position_restart() };
    case 'more':
      return { cursor: item.status.cursor, notice: m.gaptracked_more(), action: m.thread_unread_more() };
  }
}

function SavedDiscussionLink({
  item,
  current,
  origin,
  onResume,
}: {
  item: Discussion;
  current(): boolean;
  origin: ReturnType<ReturnAddress>;
  onResume(post: HTMLElement | null): void;
}) {
  const router = useRouter({ warn: false });
  const { post, cursor, action, notice } = linkTarget(item);
  const thread = { id: item.threadId, title: item.title };
  const locationForItem = () =>
    threadLocation(
      getLocale(),
      thread,
      cursor,
      post,
      undefined,
      origin?.placeReturn,
      origin?.pollReturn,
      origin?.subjectReturn,
    );
  const label = (
    <>
      <span className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
        <span>{item.kind === 'review' ? m.home_feed_kind_review() : m.home_card_kind_discussion()}</span>
        {notice ? <span>{notice}</span> : null}
      </span>
      <bdi className="block font-medium">{displayedTitle(item)}</bdi>
      <span className="block underline underline-offset-4">{action}</span>
    </>
  );
  if (cursor) {
    // Keep the private continuation out of ordinary links and prefetch. It belongs to this signed-in visit.
    return (
      <li>
        <Button
          type="button"
          variant="ghost"
          className="block h-auto w-full space-y-1 rounded-sm px-2 py-3 text-start font-normal whitespace-normal wrap-anywhere"
          disabled={!router}
          onClick={() => {
            if (!router || !current()) return;
            const href = locationForItem();
            onResume(null);
            void router.navigate({ href: threadCommentsHref(href) });
          }}
        >
          {label}
        </Button>
      </li>
    );
  }
  function guard(event: SyntheticEvent<HTMLAnchorElement>) {
    if (!current()) event.preventDefault();
  }
  return (
    <li>
      <a
        className="block space-y-1 rounded-sm px-2 py-3 wrap-anywhere hover:bg-muted focus-visible:outline-2"
        href={locationForItem()}
        onAuxClick={guard}
        onContextMenu={guard}
        onDragStart={guard}
        onClick={(event) => {
          guard(event);
          if (
            event.defaultPrevented ||
            event.button !== 0 ||
            event.altKey ||
            event.metaKey ||
            event.ctrlKey ||
            event.shiftKey
          )
            return;
          const link = event.currentTarget;
          if (link.pathname !== location.pathname || link.search !== location.search) return;
          // A same-page fragment jump leaves the dialog mounted. Hand focus to the admitted occurrence.
          const target = post ? document.getElementById(`post-${post}`) : null;
          const list = target?.closest('ol');
          onResume(
            list?.id === `thread-${item.threadId}` && list.getAttribute('aria-hidden') !== 'true' ? target : null,
          );
        }}
      >
        {label}
      </a>
    </li>
  );
}
