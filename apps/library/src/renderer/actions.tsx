import { useGameText, recoveryMessage } from './game-text';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { Alert, AlertDescription } from '@rezics/ui/shadcn/alert';
import { Button } from '@rezics/ui/shadcn/button';
import { Spinner } from '@rezics/ui/shadcn/spinner';
import { CircleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';

type RemoteResult<T> =
  | { pending: true; data?: T; error?: never }
  | { pending: false; data: T; error?: never }
  | { pending: false; data?: T; error: string };

type RemoteRead<T> = { load: () => Promise<T>; scope: object | undefined; result: RemoteResult<T> };

export function useRemote<T>(load: () => Promise<T>, scope?: object) {
  const [read, setRead] = useState<RemoteRead<T>>(() => ({ load, scope, result: { pending: true } }));
  if (read.load !== load || read.scope !== scope) {
    const data = scope && read.scope === scope ? read.result.data : undefined;
    setRead({ load, scope, result: { pending: true, ...(data === undefined ? {} : { data }) } });
  }
  const reload = useCallback(() => {
    setRead(({ load, result, scope }) => ({
      load,
      scope,
      result: { pending: true, ...(result.data !== undefined && { data: result.data }) },
    }));
  }, []);

  useEffect(() => {
    if (!read.result.pending) return;
    let mounted = true;
    const settle = (result: RemoteResult<T>) => {
      if (mounted) setRead((current) => (current === read ? { ...read, result } : current));
    };
    void read.load().then(
      (data) => settle({ data, pending: false }),
      (error: unknown) => settle({ ...read.result, error: message(error), pending: false }),
    );
    return () => {
      mounted = false;
    };
  }, [read]);
  const accept = useCallback((data: T) => {
    setRead((current) => ({ ...current, result: { data, pending: false } }));
  }, []);
  return { ...read.result, reload, accept };
}

/** Catalogue reads are foreground work. Event-driven reads keep using useRemote. */
export function useCatalogueRead<T>(
  load: () => Promise<T>,
  scope?: object,
  feedback: 'activity' | 'cover' | 'hidden' = 'activity',
) {
  const read = useRemote(load, scope);
  useLoadingFeedback(read.pending && feedback !== 'hidden', feedback === 'cover' ? 'cover' : 'activity');
  return read;
}

export function useAction() {
  const running = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  async function run(action: () => Promise<unknown>): Promise<void> {
    if (running.current) return;
    running.current = true;
    setPending(true);
    setError(undefined);
    try {
      await action();
    } catch (failure) {
      setError(message(failure));
    } finally {
      running.current = false;
      setPending(false);
    }
  }
  return { run, pending, error };
}

function revealFailure(node: HTMLDivElement | null) {
  node?.scrollIntoView?.({ block: 'nearest' });
}

export function Failure({
  error,
  retry,
  reveal,
}: {
  reveal?: boolean;
  error?: string | undefined;
  retry?: (() => void) | undefined;
}) {
  const t = useGameText();
  if (!error) return null;
  return (
    <Alert ref={reveal ? revealFailure : undefined} className="failure" variant="destructive">
      <CircleAlert aria-hidden="true" />
      <AlertDescription className="col-start-2 [overflow-wrap:anywhere]">{recoveryMessage(error, t)}</AlertDescription>
      {retry && (
        <Button className="col-start-2 mt-1 justify-self-start" size="sm" variant="outline" onClick={retry}>
          {t('Retry', '重试', '重試')}
        </Button>
      )}
    </Alert>
  );
}

export function Pending({ children }: { children: ReactNode }) {
  return (
    <p className="actions muted" role="status">
      <Spinner aria-hidden="true" />
      {children}
    </p>
  );
}

export function Pager({
  cursor,
  previous,
  next,
}: {
  cursor: string | undefined;
  previous: () => void;
  next: (() => void) | undefined;
}) {
  const t = useGameText();
  if (!cursor && !next) return null;
  return (
    <nav className="actions pager" aria-label={t('Results pagination', '结果分页', '結果分頁')}>
      <Button variant="outline" disabled={!cursor} onClick={previous}>
        {t('Previous page', '上一页', '上一頁')}
      </Button>
      <Button variant="outline" disabled={!next} onClick={next}>
        {t('Next page', '下一页', '下一頁')}
      </Button>
    </nav>
  );
}

export function usePaging() {
  const [pages, setPages] = useState<string[]>([]);
  return {
    cursor: pages.at(-1),
    previous: () => setPages((values) => values.slice(0, -1)),
    next: (cursor: string) => setPages((values) => [...values, cursor]),
    reset: () => setPages([]),
  };
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : 'REZICS Library could not complete the action.';
}
