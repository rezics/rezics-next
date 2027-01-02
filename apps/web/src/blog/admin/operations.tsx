import type { PageCommand, PageQuery, PageQueryFor, PageReceipt, PageResultFor } from '@rezics/blog';
import { BlogClientError } from '@rezics/client/blog';
import { nextVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { Button } from '@rezics/ui/shadcn/button';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { resolvedCursorPages } from '../../search/read-sparse-windows';
import { useSparseNavigation } from '../../search/use-sparse-navigation';
import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { cursorPageNavigation, firstCursorPage, type CursorPage } from '../../search/visited-pages';
import type { BlogPrivateProps } from '../bridge';

type Client = BlogPrivateProps['api'];
type Outcome<T> = { api: Client; key: string } & ({ data: T } | { error: unknown });

function statusOf(error: unknown) {
  return error && typeof error === 'object' && 'status' in error && typeof error.status === 'number' ? error.status : 0;
}

function problem(error: unknown) {
  const status = statusOf(error);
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
    reject: (error: unknown) => setResult({ api, key, error }),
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
export function useDeskWindow<Q extends PageQueryFor<'mine' | 'moderation' | 'comments' | 'entries'>>(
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

export type ReadCurrent = (signal: AbortSignal) => void | Promise<void>;
type Complete = (result: PageReceipt, signal: AbortSignal, replayed: boolean) => void | Promise<void>;
type Change = (key: string, signal: AbortSignal) => Promise<PageReceipt>;
type Recovery = { retry: () => void; sameCommand: boolean };

export function useDeskWrite({ api, subject }: BlogPrivateProps, role?: string) {
  const pending = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [recovery, setRecovery] = useState<Recovery>();
  useLayoutEffect(() => {
    setBusy(false);
    setRecovery(undefined);
    setError('');
    return () => {
      pending.current?.abort();
    };
  }, [api, subject, role]);

  // Each attempt owns its frozen command. A current projection cannot prove that command ran.
  function send(change: Change, done: Complete, readCurrent?: ReadCurrent) {
    if (pending.current || recovery) return Promise.resolve(false);
    const key = crypto.randomUUID();
    let receipt: PageReceipt | undefined;
    let rejected = false;
    async function run(replayed: boolean): Promise<boolean> {
      if (pending.current) return false;
      const controller = new AbortController();
      const { signal } = controller;
      pending.current = controller;
      setBusy(true);
      setError('');
      setRecovery(undefined);
      const retry = () => void run(true);
      try {
        if (!receipt && !rejected) {
          try {
            receipt = await change(key, signal);
          } catch (cause) {
            if (signal.aborted) return false;
            const status = statusOf(cause);
            if (!status || status === 408 || status === 429 || status >= 500) {
              setError(m.blog_admin_uncertain());
              setRecovery({ retry, sameCommand: true });
              if (status === 429 || (cause instanceof BlogClientError && cause.failure.retryAfter)) return false;
            } else if ((status === 409 || status === 412) && readCurrent) {
              rejected = true;
            } else {
              setError(problem(cause));
              return false;
            }
          }
        }
        if (signal.aborted) return false;
        if (receipt) {
          await done(receipt, signal, replayed);
          return !signal.aborted;
        }
        if (readCurrent) {
          await nextVisibleRead(signal);
          await readCurrent(signal);
          if (!signal.aborted && rejected) setError(m.blog_admin_conflict());
        }
      } catch {
        if (!signal.aborted && (receipt || rejected)) {
          setError(receipt ? m.blog_editor_readback() : m.blog_admin_failure());
          setRecovery({ retry, sameCommand: false });
        }
      } finally {
        pending.current = null;
        if (!signal.aborted) setBusy(false);
      }
      return false;
    }
    return run(false);
  }
  return {
    submit(command: PageCommand, done: Complete, readCurrent?: ReadCurrent) {
      return send((key, signal) => api.change(subject, command, key, signal), done, readCurrent);
    },
    follow(pageId: string, following: boolean, subscribed: boolean, done: Complete, readCurrent: ReadCurrent) {
      return send(
        (key, signal) => api.setFollow(subject, pageId, following, subscribed, key, signal),
        done,
        readCurrent,
      );
    },
    busy: busy || !!recovery,
    notice: error ? (
      <div role="alert" className="flex flex-wrap items-center gap-2">
        <p>{error}</p>
        {recovery && (
          <Button type="button" variant="outline" className="ui-control" disabled={busy} onClick={recovery.retry}>
            {recovery.sameCommand ? m.studio_workspace_retry() : m.status_retry()}
          </Button>
        )}
      </div>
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
