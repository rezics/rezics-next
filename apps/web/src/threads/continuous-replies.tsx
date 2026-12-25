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
  const sources = new Map<string, { page: ThreadReadingPage; index: number }>();
  const rows: ThreadPost[] = [];
  const opening = first.thread.firstPost.id;
  const boundaries = new Set<number>();
  for (const page of [first, ...pages]) {
    if (page !== first) boundaries.add(rows.length);
    for (const [index, post] of page.posts.posts.entries()) {
      if (page === first ? dropped && post.id !== opening : post.id === opening || sources.has(post.id)) continue;
      sources.set(post.id, { page, index });
      rows.push(post);
    }
  }
  const tail = pages.at(-1) ?? first;
  const posts = pages.length ? { posts: rows, next: tail.posts.next } : first.posts;
  const authors = pages.length
    ? Object.assign({}, first.authors, ...pages.map((page) => page.authors)) as ThreadReadingPage['authors']
    : first.authors;
  return { sources, posts, authors, boundaries };
}

function sameDiscussion(base: ThreadReadingPage, next: ThreadReadingPage, cursor: string | null) {
  const { thread, composed } = next;
  return !!composed && !!base.composed &&
    composed.query.cursor === cursor &&
    next.viewerId === base.viewerId && threadPageViewerMatches(composed, base.viewerId) &&
    thread.id === base.thread.id && thread.boardId === base.thread.boardId &&
    thread.securityRevision === base.thread.securityRevision &&
    composed.target.boardSecurityRevision === base.composed.target.boardSecurityRevision &&
    thread.firstPost.id === base.thread.firstPost.id &&
    thread.firstPost.availability === base.thread.firstPost.availability &&
    (thread.firstPost.availability !== 'available' || (base.thread.firstPost.availability === 'available' &&
      thread.firstPost.revisionId === base.thread.firstPost.revisionId)) &&
    next.posts.posts.every((post) => post.threadId === thread.id);
}

export function useContinuousReplies({
  page, source, revision, list, enabled, isCurrent, restart, onChanged,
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
  const { pages, earlier, state, skipped } = stream;
  const { sources, posts, authors, boundaries } = useMemo(
    () => collect(page, pages, !!earlier.length), [page, pages, earlier],
  );
  const edge = useRef<HTMLButtonElement>(null);
  const active = useRef<AbortController | null>(null);
  const focus = useRef<string | undefined>(undefined);
  useLayoutEffect(() => () => {
    active.current?.abort();
    active.current = null;
    focus.current = undefined;
  }, [owner]);
  useLayoutEffect(() => {
    if (!focus.current) return;
    const target = list.current?.ownerDocument.getElementById('post-' + focus.current);
    focus.current = undefined;
    if (target && list.current?.contains(target)) {
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'nearest' });
    }
  }, [pages, list]);

  const oldest = earlier.length ? pages[0]! : page;
  const retiringKeys = pages.length + (earlier.length ? 0 : 1) >= retainedWindows
    ? oldest.posts.posts.filter((post) => post.id !== page.thread.firstPost.id).map((post) => post.id)
    : undefined;
  const candidate = skipped === undefined ? posts.next : skipped;
  const next = candidate && candidate !== page.composed?.query.cursor &&
    !pages.some((part) => part.composed?.query.cursor === candidate) ? candidate : null;
  const previous = earlier.at(-1);
  const pending = state === 'pending';
  const failed = state === 'failed';

  async function extend(cursor: string | null, guard?: () => boolean, prepend = false) {
    if (!enabled || !isCurrent() || active.current || !page.composed) return;
    const request = new AbortController();
    active.current = request;
    setStream((value) => ({ ...value, state: 'pending' }));
    const owns = () => active.current === request && isCurrent() && getLocale() === locale;
    try {
      const result = await readThreadPage({
        data: {
          id: page.thread.id,
          ...(cursor === null ? {} : { cursor }),
          ...(page.viewerId ? { credentialMode: 'session', expectedReaderSubject: page.viewerId } : { credentialMode: 'anonymous' }),
        },
        signal: request.signal,
      });
      if (!owns()) return;
      if ('redirect' in result || !sameDiscussion(page, result, cursor)) {
        setStream(start(owner));
        await onChanged();
        return;
      }
      const added = result.posts.posts.filter((post) => post.id !== page.thread.firstPost.id && !sources.has(post.id));
      if (!added.length && !prepend) {
        const after = result.posts.next;
        setStream((value) => ({ ...value, skipped: after === cursor ? null : after ?? null, state: 'ready' }));
        return;
      }
      if (guard && !guard()) {
        setStream((value) => ({ ...value, state: 'ready' }));
        return;
      }
      if (!guard) focus.current = added.find((post) => post.availability === 'available')?.id;
      setStream((value) => {
        if (value.owner !== owner) return value;
        if (prepend) {
          const restored = value.earlier.slice(0, -1);
          return {
            owner, earlier: restored, state: 'ready',
            pages: restored.length ? [result, ...value.pages.slice(0, -1)] : value.pages.slice(0, -1),
          };
        }
        const discard = !!retiringKeys;
        const keep = discard && value.earlier.length ? value.pages.slice(1) : value.pages;
        return {
          owner,
          earlier: discard ? [...value.earlier.slice(-7), oldest.composed?.query.cursor ?? null] : value.earlier,
          pages: [...keep, result],
          state: 'ready',
        };
      });
    } catch (error) {
      if (owns()) setStream((value) => ({ ...value,
        state: isThreadPageCursorError(error) ? 'expired' : prepend ? 'earlier-failed' : 'failed',
      }));
    } finally {
      if (active.current === request) active.current = null;
    }
  }

  useContinuousList({
    region: list, edge, next, rowAttribute: 'data-reply-id', retiringKeys,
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
    return () => { observer.disconnect(); clearTimeout(timer); };
  }, [enabled, next, pending]);
  useReplyLocator(list, enabled && pages.length > 0, page.thread.id, isCurrent);

  function update(post: ThreadPost) {
    if (sources.get(post.id)?.page === page) return false;
    setStream((value) => ({
      ...value,
      pages: value.pages.map((part) => part.posts.posts.some((item) => item.id === post.id)
        ? { ...part, posts: { ...part.posts, posts: part.posts.posts.map((item) => item.id === post.id ? post : item) } }
        : part),
    }));
    return true;
  }

  const show = failed || stalled || skipped !== undefined || !posts.posts.some((post) => post.id !== page.thread.firstPost.id);
  return {
    posts, authors, sources, boundaries, update, oldest,
    before: state !== 'expired' && previous !== undefined ? (
      <Button type="button" size="sm" variant="ghost" disabled={pending}
        onClick={() => void extend(previous, undefined, true)}>{state === 'earlier-failed' ? m.thread_write_retry() : m.thread_replies_earlier()}</Button>
    ) : page.composed?.query.cursor && state !== 'expired' ? (
      <a href={restart} className="ui-touch-target inline-flex items-center text-sm text-muted-foreground hover:underline">
        {m.thread_reading_position_restart()}
      </a>
    ) : null,
    edge: state === 'expired' ? (
      <a href={restart} className="ui-control text-sm underline">{m.thread_reading_position_restart()}</a>
    ) : next && enabled ? (
      <div className="relative flex min-h-2 justify-center" aria-busy={pending}>
        <button ref={edge} type="button" aria-disabled={pending}
          className={show || pending ? 'ui-control text-sm text-muted-foreground hover:underline' : 'sr-only focus:not-sr-only focus:ui-control'}
          onClick={() => { if (!pending) void extend(next); }}>
          {pending ? m.thread_replies_loading() : failed ? m.thread_write_retry() : m.thread_replies_more()}
        </button>
      </div>
    ) : null,
  };
}

// Back should resolve the visible reply through the ordinary exact-post reader, without replaying cursors.
function useReplyLocator(list: RefObject<HTMLOListElement | null>, enabled: boolean, thread: string, current: () => boolean) {
  const live = useRef(current);
  live.current = current;
  useEffect(() => {
    const root = list.current;
    const view = root?.ownerDocument.defaultView;
    if (!enabled || !root || !view || !view.location.pathname.includes('/threads/' + thread + '/')) return;
    const key = view.history.state?.__TSR_key;
    const locate = () => {
      if (!live.current() || view.history.state?.__TSR_key !== key || !root.isConnected) return;
      const row = Array.from(root.querySelectorAll<HTMLElement>('[data-reply-id]')).find((node) => {
        const bounds = node.getBoundingClientRect();
        return bounds.bottom > view.innerHeight * 0.22 && bounds.top < view.innerHeight;
      });
      const post = row?.dataset.replyId;
      if (!post || !row?.querySelector('#post-' + CSS.escape(post))) return;
      const url = new URL(view.location.href);
      if (url.searchParams.has('historyReturn') || url.searchParams.get('post') === post) return;
      url.searchParams.delete('cursor');
      url.searchParams.set('post', post);
      url.hash = 'post-' + post;
      replaceReadingLocator(view, url);
    };
    view.addEventListener('scrollend', locate);
    return () => view.removeEventListener('scrollend', locate);
  }, [enabled, list, thread]);
}
