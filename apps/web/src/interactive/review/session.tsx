import type { InteractiveCall } from '@rezics/operations/interactive-post';
import { Button } from '@rezics/ui/shadcn/button';
import { createContext, useContext, useEffectEvent, useLayoutEffect, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import type { Role } from './address';

export const Session = createContext<{
  call: InteractiveCall;
  accountId: string;
  role: Role;
  current: () => boolean;
} | null>(null);

export function useReview() {
  const session = useContext(Session);
  if (!session) throw new Error('Interactive Studio requires a signed-in visit');
  return session;
}

export function queueTitle(role: Role) {
  return role === 'author' ? m.studio_interactive_mine() : m.studio_interactive_queue();
}

export function status(error: unknown) {
  return error && typeof error === 'object' && 'status' in error && typeof error.status === 'number' ? error.status : 0;
}

export function unavailable(error: unknown) {
  return [401, 403, 404, 410].includes(status(error));
}

/** Keep only this address's result. Private source bytes and decisions never enter the shared Query cache. */
export function useReviewRead<T>(scope: string, read: (signal: AbortSignal) => Promise<T>) {
  const { current } = useReview();
  const [attempt, retry] = useState(0);
  const [result, set] = useState<{ scope: string; attempt: number; value?: T; error?: unknown }>();
  const start = useEffectEvent((signal: AbortSignal) => {
    if (!current()) return;
    void read(signal).then(
      (value) => {
        if (!signal.aborted && current()) set({ scope, attempt, value });
      },
      (error) => {
        if (!signal.aborted && current()) set({ scope, attempt, error });
      },
    );
  });
  useLayoutEffect(() => {
    const controller = new AbortController();
    start(controller.signal);
    return () => controller.abort();
  }, [scope, attempt]);
  const shown = result?.scope === scope && result.attempt === attempt ? result : undefined;
  const refresh = () => retry((version) => version + 1);
  const notice = !shown ? (
    <p role="status">{m.candidate_loading()}</p>
  ) : 'error' in shown ? (
    <div role="alert" className="flex flex-wrap items-center gap-3">
      <p>{unavailable(shown.error) ? m.studio_interactive_unavailable() : m.studio_interactive_read_error()}</p>
      <Button type="button" variant="outline" className="ui-control" onClick={refresh}>
        {m.changes_retry()}
      </Button>
    </div>
  ) : null;
  return {
    value: shown?.value,
    busy: !shown,
    refresh,
    notice,
    replace: (value: T) => set({ scope, attempt, value }),
    refuse: (error: unknown) => set({ scope, attempt, error }),
  };
}
