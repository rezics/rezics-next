import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { useSubjectLabels as useLabels } from '../subject/public-labels';
import type { Failure, Outcome } from './actions';

export { SubjectLink } from '../subject/public-labels';

// A local archive can include untrusted Subject IDs. Do not request them during review.
export const LocalConversation = createContext(true);
export function useSubjectLabels(ids: string[], published = false) {
  const local = useContext(LocalConversation);
  return useLabels(local && !published ? [] : ids);
}

export const layout = 'mx-auto grid w-full min-w-0 max-w-3xl gap-6 px-4 py-6 wrap-anywhere sm:gap-8';
export const textLink =
  'ui-touch-target inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline';
export const row = 'flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2';
export const help = 'text-sm leading-relaxed text-muted-foreground';
export const field = 'grid min-w-0 gap-1.5 text-sm font-medium';

export function draftDepartureMessages() {
  return {
    title: m.thread_authoring_leave_title(),
    unsaved: m.benchmark_leave_unsaved(),
    pending: m.benchmark_leave_pending(),
  };
}

export function failure(reason: Failure) {
  switch (reason) {
    case 'uncertain':
      return m.studio_result_unknown();
    case 'invalid':
      return m.conversation_invalid();
    case 'denied':
      return m.conversation_workspace_access();
    case 'stale':
      return m.conversation_stale();
    case 'missing':
      return m.conversation_missing();
    default:
      return m.conversation_unavailable();
  }
}

export function Loading() {
  return (
    <p role="status" className={help}>
      {m.candidate_loading()}
    </p>
  );
}

/** The parent keys this boundary by viewer and exact address. Do not persist private results in the page cache. */
export function Read<T>({
  load,
  children,
  refresh = false,
  pending,
  recovery,
  restart,
}: {
  load: (signal: AbortSignal) => Promise<Outcome<T>>;
  children: (value: T) => ReactNode;
  refresh?: boolean;
  pending?: string;
  recovery?: ReactNode;
  restart?: (() => void) | undefined;
}) {
  const [result, setResult] = useState<Outcome<T>>();
  const [attempt, setAttempt] = useState(0);
  const latest = useRef(load);
  latest.current = load;
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    void latest
      .current(signal)
      .then((next) => {
        if (!signal.aborted) setResult(next);
      })
      .catch(() => {
        if (!signal.aborted) setResult({ ok: false, reason: 'unavailable' });
      });
    return () => controller.abort();
  }, [attempt]);
  useEffect(() => {
    if (!refresh) return;
    const resume = () => setAttempt((prev) => prev + 1);
    window.addEventListener('focus', resume);
    return () => window.removeEventListener('focus', resume);
  }, [refresh]);
  if (!result)
    return pending ? (
      <p className={help} role="status">
        {pending}
      </p>
    ) : (
      <Loading />
    );
  if (result.ok) return children(result.value);
  if (restart && (result.reason === 'stale' || result.reason === 'invalid')) {
    return (
      <div className={row}>
        <p role="alert">{m.collection_discovery_restart_required()}</p>
        <Button type="button" variant="outline" onClick={restart}>
          {m.library_collections_first_page()}
        </Button>
      </div>
    );
  }
  return (
    <div className={row}>
      <p role="alert">{failure(result.reason)}</p>
      <Button
        type="button"
        variant="outline"
        onClick={() => {
          setResult(undefined);
          setAttempt(attempt + 1);
        }}
      >
        {m.knowledge_retry()}
      </Button>
      {recovery}
    </div>
  );
}
