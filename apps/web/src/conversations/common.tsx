import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import type { Failure, Outcome } from './actions';

export { useSubjectLabels, SubjectLink } from '../subject/public-labels';

export const layout = 'mx-auto grid w-full min-w-0 max-w-3xl gap-6 px-4 py-6 wrap-anywhere sm:gap-8';
export const textLink =
  'ui-touch-target inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline';
export const row = 'flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2';
export const help = 'text-sm leading-relaxed text-muted-foreground';
export const field = 'grid min-w-0 gap-1.5 text-sm font-medium';

export function failure(reason: Failure) {
  switch (reason) {
    case 'uncertain':
      return m.studio_result_unknown();
    case 'invalid':
      return m.conversation_invalid();
    case 'denied':
      return m.studio_authorization_changed();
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
}: {
  load: (signal: AbortSignal) => Promise<Outcome<T>>;
  children: (value: T) => ReactNode;
  refresh?: boolean;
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
  if (!result) return <Loading />;
  if (result.ok) return children(result.value);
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
    </div>
  );
}
