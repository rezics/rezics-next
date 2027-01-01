import type { PageCommand, PageQuery, PageQueryFor, PageReceipt, PageResultFor } from '@rezics/blog';
import { Button } from '@rezics/ui/shadcn/button';
import { useEffect, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { resolvedCursorPages } from '../../search/read-sparse-windows';
import { useSparseNavigation } from '../../search/use-sparse-navigation';
import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { cursorPageNavigation, firstCursorPage, type CursorPage } from '../../search/visited-pages';
import type { BlogPrivateProps } from '../bridge';

type Client = BlogPrivateProps['api'];
type Outcome<T> = { api: Client; key: string } & ({ data: T } | { error: unknown });

function problem(error: unknown) {
  const status = error && typeof error === 'object' && 'status' in error ? error.status : undefined;
  if (status === 401 || status === 403 || status === 404) return m.blog_admin_denied();
  if (status === 409 || status === 412) return m.blog_admin_conflict();
  if (status === 400 || status === 422) return m.blog_admin_invalid();
  return m.blog_admin_failure();
}

export function useDeskRead<Q extends PageQuery>(api: Client, query: Q) {
  type Data = PageResultFor<Q['op']>;
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Outcome<Data>>();
  const key = JSON.stringify([query, attempt]);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void api.read(query, signal).then(
      (data) => {
        if (!signal.aborted) setResult({ api, key, data });
      },
      (error: unknown) => {
        if (!signal.aborted) setResult({ api, key, error });
      },
    );
    return () => controller.abort();
  }, [api, key]);
  const current = result?.api === api && result.key === key ? result : undefined;
  const refresh = () => setAttempt((value) => value + 1);
  return {
    error: current && 'error' in current ? current.error : undefined,
    data: current && 'data' in current ? current.data : undefined,
    refresh,
    replace: (data: Data) => setResult({ api, key, data }),
    notice: !current ? (
      <p role="status">{m.blog_admin_loading()}</p>
    ) : 'error' in current ? (
      <div role="alert" className="flex flex-wrap items-center gap-3">
        {problem(current.error)}
        <Button variant="outline" onClick={refresh}>
          {m.status_retry()}
        </Button>
      </div>
    ) : null,
  };
}

// The API can filter every candidate in a Page or comment window. Keep the
// effective cursor as the current position, including when the next read fails.
export function useDeskWindow<Q extends PageQueryFor<'mine' | 'moderation' | 'comments'>>(
  api: Client,
  query: Q,
  { pages, setPages }: { pages: CursorPage[]; setPages: (pages: CursorPage[]) => void },
) {
  const visit = useDeskRead(api, query);
  const { data } = visit;
  const cursor = pages.at(-1);
  const sparse = useSparseNavigation({
    cursor: cursor?.cursor ?? null,
    next: data && !data.items.length ? data.next : null,
    prior: [...pages.map((page) => page.cursor), cursor?.checkpoint?.anchor],
    replace: (target) => setPages(resolvedCursorPages(pages, target)),
  });
  if (!sparse.pending && !sparse.cycle) return visit;
  return {
    ...visit,
    data: undefined,
    notice: sparse.pending ? (
      <p role="status">{m.blog_admin_loading()}</p>
    ) : (
      <div className="flex flex-wrap items-center gap-2" role="alert">
        {m.blog_bridge_expired()}
        <Button type="button" className="ui-control" variant="outline" onClick={() => setPages(firstCursorPage())}>
          {m.board_directory_restart()}
        </Button>
      </div>
    ),
  };
}

export function useDeskWrite({ api, subject }: BlogPrivateProps) {
  const pending = useRef<AbortController | null>(null);
  const retry = useRef<{ body: string; key: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => () => pending.current?.abort(), [api, subject]);
  type Complete = (result: PageReceipt, signal: AbortSignal) => void | Promise<void>;
  type Conflict = (signal: AbortSignal) => Promise<void>;
  async function send(
    body: string,
    change: (key: string, signal: AbortSignal) => Promise<PageReceipt>,
    done: Complete,
    onConflict?: Conflict,
  ) {
    if (pending.current) return false;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError('');
    // An interrupted response may already have committed. Replay the same request with its original key.
    if (retry.current?.body !== body) retry.current = { body, key: crypto.randomUUID() };
    try {
      const result = await change(retry.current.key, controller.signal);
      if (controller.signal.aborted) return false;
      retry.current = null;
      await done(result, controller.signal);
      return !controller.signal.aborted;
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(problem(cause));
        const status = cause && typeof cause === 'object' && 'status' in cause ? cause.status : undefined;
        if ((status === 409 || status === 412) && onConflict) await onConflict(controller.signal);
      }
      return false;
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return {
    submit(command: PageCommand, done: Complete, onConflict?: Conflict) {
      return send(
        JSON.stringify(command),
        (key, signal) => api.change(subject, command, key, signal),
        done,
        onConflict,
      );
    },
    follow(pageId: string, following: boolean, subscribed: boolean, done: Complete) {
      return send(
        JSON.stringify([pageId, following, subscribed]),
        (key, signal) => api.setFollow(subject, pageId, following, subscribed, key, signal),
        done,
      );
    },
    busy,
    notice: error ? (
      <p role="alert" className="text-destructive">
        {error}
      </p>
    ) : null,
  };
}

export function useDeskPager(section: string, initial?: CursorPage[]) {
  const [pages, setPages] = useState(initial ?? firstCursorPage());
  const top = useRef<HTMLDivElement>(null);
  const cursor = pages.at(-1)?.cursor;
  return {
    pages,
    setPages,
    top,
    query: cursor ? { cursor } : {},
    reset: () => setPages(firstCursorPage()),
    controls: (next: string | null | undefined) => (
      <VisitedPageNavigation
        section={section}
        footer
        {...cursorPageNavigation(pages, next, (target) => {
          setPages(target);
          top.current?.focus();
          top.current?.scrollIntoView({ block: 'start' });
        })}
      />
    ),
  };
}
