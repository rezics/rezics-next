import { Button } from '@rezics/ui/shadcn/button';
import { useQueryClient } from '@tanstack/react-query';
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { browserObservation, useReaderVisit } from '../reader/lifetime';
import { locateThreadTail } from './thread-tail-server';

export function ThreadTailEntry({
  threadId,
  viewerId,
  isCurrent,
  onLocated,
}: {
  threadId: string;
  viewerId: string | null;
  isCurrent: () => boolean;
  onLocated: (cursor: string | null) => void;
}) {
  const readers = browserObservation(useQueryClient());
  const reader = useSyncExternalStore(readers.subscribe, readers.getSnapshot, readers.getServerSnapshot);
  const visit = useReaderVisit(threadId, getLocale(), getLocale);
  const identified =
    viewerId === null
      ? reader.state === 'signed-out'
      : reader.state === 'signed-in' && reader.observation.subject === viewerId;
  const pending = useRef<AbortController | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'failed'>('idle');

  useLayoutEffect(() => {
    setState('idle');
    return () => {
      pending.current?.abort();
      pending.current = null;
    };
  }, [reader, visit, viewerId]);

  const current = () => identified && readers.getSnapshot() === reader && visit.isCurrent() && isCurrent();
  async function locate() {
    if (pending.current || !current()) return;
    const controller = new AbortController();
    pending.current = controller;
    setState('loading');
    const result = await locateThreadTail({
      data: { threadId, viewerId },
      signal: controller.signal,
    }).catch(() => null);
    if (pending.current !== controller) return;
    pending.current = null;
    if (!current()) {
      setState('idle');
      return;
    }
    setState(result ? 'idle' : 'failed');
    if (result) onLocated(result.cursor);
  }

  if (!identified || !visit.isCurrent()) return null;
  return (
    <div className="min-w-0 space-y-2">
      <Button
        type="button"
        variant="outline"
        className="h-auto min-h-11 max-w-full whitespace-normal"
        disabled={state === 'loading'}
        onClick={locate}
      >
        {state === 'loading' ? m.thread_tail_loading() : m.thread_tail_end()}
      </Button>
      {state === 'failed' ? (
        <p role="alert" className="max-w-prose text-sm text-muted-foreground">
          {m.thread_tail_failed()}
        </p>
      ) : null}
    </div>
  );
}
