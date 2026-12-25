import { useContinuousList } from '@rezics/ui/hooks/use-continuous-list';
import { Button } from '@rezics/ui/shadcn/button';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { replaceReadingLocator } from '../shell/reading-history';
import { isThreadPageCursorError } from './thread-page-errors';
import { readThreadPage } from './reads';
import { threadPageViewerMatches } from './thread-page-advice';
import type { ThreadReadingPage } from './thread-reading';
import type { ThreadPost } from './thread-page';

const retainedWindows = 4;
type Stream = {
  owner: object;
  pages: ThreadReadingPage[];
  // After the first eviction the original read supplies only the opening, even on a return.
  detached?: boolean;
  earlier: (string | null)[];
  // A sparse read can advance the cursor without contributing a window.
  skipped?: string | null;
  state: 'ready' | 'pending' | 'failed' | 'earlier-failed' | 'expired';
};
function start(owner: object): Stream {
  return { owner, pages: [], earlier: [], state: 'ready' };
}

// Keep source indexes local. Media, mentions and commands refer to a particular native response.
function collect(first: ThreadReadingPage, pages: ThreadReadingPage[], dropped: boolean) {
  const sources: { page: ThreadReadingPage; index: number }[] = [];
  const seen = new Set<string>();
  const rows: ThreadPost[] = [];
  const opening = first.thread.firstPost.id;
  const boundaries = new Set<number>();
  for (const page of [first, ...pages]) {
    if (page !== first) boundaries.add(rows.length);
    const start = rows.length;
    for (const [index, post] of page.posts.posts.entries()) {
      if (page === first ? dropped && post.id !== opening : post.id === opening || seen.has(post.id)) continue;
      sources.push({ page, index });
      rows.push(post);
    }
    // A duplicate inside one response must still be rejected by the relationship model.
    for (let i = start; i < rows.length; i++) seen.add(rows[i]!.id);
  }
  const tail = pages.at(-1) ?? first;
  const posts = pages.length ? { posts: rows, next: tail.posts.next } : first.posts;
  const firstAuthor = first.thread.firstPost.availability === 'available' ? first.thread.firstPost.authorId : undefined;
  const original = dropped
    ? firstAuthor && first.authors?.[firstAuthor]
      ? { [firstAuthor]: first.authors[firstAuthor] }
      : null
    : first.authors;
  const authors = pages.length
    ? (Object.assign({}, original, ...pages.map((page) => page.authors)) as ThreadReadingPage['authors'])
    : first.authors;
  return { sources, seen, posts, authors, boundaries };
}

function sameDiscussion(base: ThreadReadingPage, next: ThreadReadingPage, cursor: string | null) {
  const { thread, composed } = next;
  return (
    !!composed &&
    !!base.composed &&
    composed.query.cursor === cursor &&
    next.viewerId === base.viewerId &&
    threadPageViewerMatches(composed, base.viewerId) &&
    thread.id === base.thread.id &&
    thread.boardId === base.thread.boardId &&
    thread.securityRevision === base.thread.securityRevision &&
    composed.target.boardSecurityRevision === base.composed.target.boardSecurityRevision &&
    thread.firstPost.id === base.thread.firstPost.id &&
    thread.firstPost.availability === base.thread.firstPost.availability &&
    (thread.firstPost.availability !== 'available' ||
      (base.thread.firstPost.availability === 'available' &&
        thread.firstPost.revisionId === base.thread.firstPost.revisionId)) &&
    next.posts.posts.every((post) => post.threadId === thread.id)
  );
}

export function useContinuousReplies({
  page,
  source,
  revision,
  list,
  enabled,
  isCurrent,
  restart,
  onChanged,
}: {
  page: ThreadReadingPage;
  source: ThreadReadingPage;
  revision: string;
  list: RefObject<HTMLOListElement | null>;
  enabled: boolean;
  isCurrent: () => boolean;
  restart: string;
  onChanged: () => Promise<unknown>;
}) {
  const locale = getLocale();
  const owner = useMemo(() => ({}), [source, revision, enabled, locale]);
  const [saved, setStream] = useState(() => start(owner));
  const stream = saved.owner === owner ? saved : start(owner);
  if (saved.owner !== owner) setStream(stream);
  const { pages, detached = false, earlier, state, skipped } = stream;
  const { sources, seen, posts, authors, boundaries } = useMemo(
    () => collect(page, pages, detached),
    [page, pages, detached],
  );
  const edge = useRef<HTMLButtonElement>(null);
  const active = useRef<AbortController | null>(null);
  const focus = useRef<string | undefined>(undefined);
  useLayoutEffect(
    () => () => {
      active.current?.abort();
      active.current = null;
      focus.current = undefined;
    },
    [owner],
  );
  useLayoutEffect(() => {
    if (!focus.current) return;
    const target = list.current?.ownerDocument.getElementById('post-' + focus.current);
    focus.current = undefined;
    if (target && list.current?.contains(target)) {
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'nearest' });
    }
  }, [pages, list]);

  const oldest = detached ? pages[0]! : page;
  const retiringKeys =
    pages.length + (detached ? 0 : 1) >= retainedWindows
      ? oldest.posts.posts.filter((post) => post.id !== page.thread.firstPost.id).map((post) => post.id)
      : undefined;
  const candidate = skipped === undefined ? posts.next : skipped;
  const next =
    candidate &&
    candidate !== page.composed?.query.cursor &&
    !pages.some((part) => part.composed?.query.cursor === candidate)
      ? candidate
      : null;
  const previous = earlier.at(-1);
  const pending = state === 'pending';
  const failed = state === 'failed';

  function read(cursor: string | null, signal: AbortSignal) {
    return readThreadPage({
      data: {
        id: page.thread.id,
        ...(cursor === null ? {} : { cursor }),
        ...(page.viewerId
          ? { credentialMode: 'session', expectedReaderSubject: page.viewerId }
          : { credentialMode: 'anonymous' }),
      },
      signal,
    });
  }

  // A delete or restore must re-read the window that owns the command.
  const refreshes = useRef(new Map<string | null, AbortController>());
  useLayoutEffect(
    () => () => {
      for (const request of refreshes.current.values()) request.abort();
      refreshes.current.clear();
    },
    [owner],
  );
  async function refresh(part: ThreadReadingPage) {
    if (!enabled || !isCurrent() || !part.composed) return;
    const cursor = part.composed.query.cursor ?? null;
    refreshes.current.get(cursor)?.abort();
    const request = new AbortController();
    refreshes.current.set(cursor, request);
    try {
      const result = await read(cursor, request.signal);
      if (request.signal.aborted || !isCurrent() || getLocale() !== locale) return;
      if ('redirect' in result || !sameDiscussion(page, result, cursor)) {
        setStream(start(owner));
        await onChanged();
        return;
      }
      setStream((value) =>
        value.owner !== owner
          ? value
          : {
              ...value,
              pages: value.pages.map((item) => (item.composed?.query.cursor === cursor ? result : item)),
            },
      );
      return result;
    } finally {
      if (refreshes.current.get(cursor) === request) refreshes.current.delete(cursor);
    }
  }

  async function extend(cursor: string | null, guard?: () => boolean, prepend = false) {
    if (!enabled || !isCurrent() || active.current || !page.composed) return;
    const request = new AbortController();
    active.current = request;
    setStream((value) => ({ ...value, state: 'pending' }));
    const owns = () => active.current === request && isCurrent() && getLocale() === locale;
    try {
      const result = await read(cursor, request.signal);
      if (!owns()) return;
      if ('redirect' in result || !sameDiscussion(page, result, cursor)) {
        setStream(start(owner));
        await onChanged();
        return;
      }
      const added = result.posts.posts.filter((post) => post.id !== page.thread.firstPost.id && !seen.has(post.id));
      if (!added.length && !prepend) {
        const after = result.posts.next;
        setStream((value) => ({ ...value, skipped: after === cursor ? null : (after ?? null), state: 'ready' }));
        return;
      }
      // A post editor belongs to its row. The movable reply composer is a separate sibling.
      const retiring = prepend ? pages.at(-1) : retiringKeys && oldest;
      if (retiring && list.current) {
        const leaving = new Set(retiring.posts.posts.map((post) => post.id));
        for (const editor of list.current.querySelectorAll<HTMLElement>(
          '[data-reply-id] [data-slot="rich-text-editor"]',
        )) {
          const id = editor.closest<HTMLElement>('[data-reply-id]')?.dataset.replyId;
          if (id && leaving.has(id)) {
            setStream((value) => ({ ...value, state: 'ready' }));
            if (!guard) editor.querySelector<HTMLElement>('[contenteditable="true"]')?.focus();
            return;
          }
        }
      }
      if (guard && !guard()) {
        setStream((value) => ({ ...value, state: 'ready' }));
        return;
      }
      if (!guard && (prepend || edge.current === list.current?.ownerDocument.activeElement))
        focus.current = added.find((post) => post.availability === 'available')?.id;
      setStream((value) => {
        if (value.owner !== owner) return value;
        if (prepend) {
          const restored = value.earlier.slice(0, -1);
          return {
            owner,
            earlier: restored,
            state: 'ready',
            detached: true,
            pages: [result, ...value.pages.slice(0, -1)],
          };
        }
        const discard = !!retiringKeys;
        const keep = discard && value.detached ? value.pages.slice(1) : value.pages;
        return {
          owner,
          detached: discard || detached,
          earlier: discard ? [...value.earlier.slice(-7), oldest.composed?.query.cursor ?? null] : value.earlier,
          pages: [...keep, result],
          state: 'ready',
        };
      });
    } catch (error) {
      if (owns())
        setStream((value) => ({
          ...value,
          state: isThreadPageCursorError(error) ? 'expired' : prepend ? 'earlier-failed' : 'failed',
        }));
    } finally {
      if (active.current === request) active.current = null;
    }
  }

  useContinuousList({
    region: list,
    edge,
    next,
    rowAttribute: 'data-reply-id',
    retiringKeys,
    enabled: enabled && skipped === undefined && (state === 'ready' || pending),
    onNext: (cursor, guard) => void extend(cursor, guard),
  });

  // A short screenful may have no scroll event. Expose an explicit fallback only at a stalled edge.
  const [stalled, setStalled] = useState(false);
  useEffect(() => {
    setStalled(false);
    if (!enabled || !next || pending || !edge.current || typeof IntersectionObserver === 'undefined') return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const observer = new IntersectionObserver(([entry]) => {
      clearTimeout(timer);
      if (entry?.isIntersecting) timer = setTimeout(() => setStalled(true), 650);
      else setStalled(false);
    });
    observer.observe(edge.current);
    return () => {
      observer.disconnect();
      clearTimeout(timer);
    };
  }, [enabled, next, pending]);
  useReplyLocator(list, enabled && pages.length > 0, page.thread.id, isCurrent);

  function update(post: ThreadPost) {
    if (post.id === page.thread.firstPost.id || (!detached && page.posts.posts.some((item) => item.id === post.id)))
      return false;
    setStream((value) => ({
      ...value,
      pages: value.pages.map((part) =>
        part.posts.posts.some((item) => item.id === post.id)
          ? {
              ...part,
              posts: { ...part.posts, posts: part.posts.posts.map((item) => (item.id === post.id ? post : item)) },
            }
          : part,
      ),
    }));
    return true;
  }

  const show =
    failed || stalled || skipped !== undefined || !posts.posts.some((post) => post.id !== page.thread.firstPost.id);
  return {
    posts,
    authors,
    sources,
    boundaries,
    update,
    refresh,
    oldest,
    next,
    before:
      state !== 'expired' && previous !== undefined ? (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={pending}
          onClick={() => void extend(previous, undefined, true)}
        >
          {state === 'earlier-failed' ? m.thread_write_retry() : m.thread_replies_earlier()}
        </Button>
      ) : oldest.composed?.query.cursor && state !== 'expired' ? (
        <a
          href={restart}
          className="ui-touch-target inline-flex items-center text-sm text-muted-foreground hover:underline"
        >
          {m.thread_reading_position_restart()}
        </a>
      ) : null,
    edge:
      state === 'expired' ? (
        <a href={restart} className="ui-control text-sm underline">
          {m.thread_reading_position_restart()}
        </a>
      ) : next && enabled ? (
        <div className="relative flex min-h-2 justify-center" aria-busy={pending}>
          <button
            ref={edge}
            type="button"
            aria-disabled={pending}
            className={
              show || pending
                ? 'ui-control text-sm text-muted-foreground hover:underline'
                : 'sr-only focus:not-sr-only focus:ui-control'
            }
            onClick={() => {
              if (!pending) void extend(next);
            }}
          >
            {pending ? m.thread_replies_loading() : failed ? m.thread_write_retry() : m.thread_replies_more()}
          </button>
        </div>
      ) : null,
  };
}

// Back should resolve the visible reply through the ordinary exact-post reader, without replaying cursors.
function useReplyLocator(
  list: RefObject<HTMLOListElement | null>,
  enabled: boolean,
  thread: string,
  current: () => boolean,
) {
  const live = useRef(current);
  live.current = current;
  useEffect(() => {
    const root = list.current;
    const view = root?.ownerDocument.defaultView;
    if (!enabled || !root || !view || !view.location.pathname.includes('/threads/' + thread + '/')) return;
    const key = view.history.state?.__TSR_key;
    const path = view.location.pathname;
    let recorded = false;
    const locate = () => {
      if (
        !live.current() ||
        view.location.pathname !== path ||
        view.history.state?.__TSR_key !== key ||
        !root.isConnected
      )
        return;
      const url = new URL(view.location.href);
      if (url.searchParams.has('historyReturn')) return;
      const opening = root.querySelector('[data-slot="conversation-opening"]');
      if (opening && opening.getBoundingClientRect().bottom > view.innerHeight * 0.22) {
        if (recorded) {
          url.searchParams.delete('post');
          url.hash = '';
          replaceReadingLocator(view, url);
          recorded = false;
        }
        return;
      }
      const row = Array.from(root.querySelectorAll<HTMLElement>('[data-reply-id][data-readable]')).find((node) => {
        const bounds = node.getBoundingClientRect();
        return bounds.bottom > view.innerHeight * 0.22 && bounds.top < view.innerHeight;
      });
      const post = row?.dataset.replyId;
      if (!post || !row?.querySelector('#post-' + CSS.escape(post))) return;
      if (url.searchParams.get('post') === post) return;
      recorded = true;
      url.searchParams.delete('cursor');
      url.searchParams.set('post', post);
      url.hash = 'post-' + post;
      replaceReadingLocator(view, url);
    };
    view.addEventListener('scrollend', locate);
    return () => view.removeEventListener('scrollend', locate);
  }, [enabled, list, thread]);
}
