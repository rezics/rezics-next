import { useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type Ref } from 'react';
import { useBlocker } from '@tanstack/react-router';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@rezics/ui/shadcn/alert-dialog';
import { m } from '../../../../paraglide/messages.js';
import { useLocaleDeparture } from '../../../../router-departure';
import { DownloadProgress } from './resume';
import type { Decisions } from './progress-file';
import type { Ticket } from './diary-file';
import type { Reader } from './adoption';

export type FilmDeparture = {
  protect: (action: 'leave' | 'session', proceed: () => void) => boolean;
};
type Action = 'leave' | 'session' | 'clear' | 'skip';
type Request = {
  action: Action;
  proceed: () => void;
  cancel?: (() => void) | undefined;
};

export function useFilmDeparture({
  handle,
  reader,
  name,
  rows,
  decisions,
  current,
  command,
  progress,
  discard,
}: {
  handle: Ref<FilmDeparture>;
  reader: Reader;
  name: string;
  rows: Ticket[] | undefined;
  decisions: Decisions;
  current: Ticket | undefined;
  command: 'pending' | 'uncertain' | null;
  progress: Decisions;
  discard: () => void;
}) {
  const [request, show] = useState<Request | null>(null);
  const waiting = useRef<Request | null>(null);
  const stayButton = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const locale = useLocaleDeparture();
  const counts = useMemo(() => {
    let drafts = 0;
    let skips = 0;
    for (const choice of progress.values()) {
      if (choice.kind === 'draft' || choice.kind === 'suggestion') drafts++;
      if (choice.kind === 'skip') skips++;
    }
    return { drafts, skips };
  }, [progress]);

  // A confirmed discard before History cancels its continuation also covers the
  // resulting router transition. Do not retain a discarded file or authorize its replacement.
  const [released] = useState(() => new WeakSet<Decisions>());
  function protectedWork() {
    return !released.has(decisions) && (counts.drafts + counts.skips > 0 || command !== null);
  }
  function ask(action: Action, proceed: () => void, cancel?: () => void) {
    if (!reader.current() || waiting.current) return true;
    if (!protectedWork()) return false;
    opener.current =
      locale()?.opener ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    waiting.current = { action, proceed, cancel };
    show(waiting.current);
    return true;
  }
  function stay() {
    waiting.current?.cancel?.();
    waiting.current = null;
    show(null);
  }
  function confirm() {
    if (!request || request !== waiting.current || command === 'pending' || !reader.current()) return;
    waiting.current = null;
    opener.current = null;
    show(null);
    if (request.action !== 'skip') {
      if (request.action !== 'clear') released.add(decisions);
      discard();
    }
    request.proceed();
  }

  useImperativeHandle(handle, () => ({ protect: ask }));
  useLayoutEffect(
    () => () => {
      opener.current = null;
      waiting.current?.cancel?.();
      waiting.current = null;
    },
    [reader],
  );
  // An answer to a pending save can change what would be lost. Keep the result visible.
  useLayoutEffect(() => {
    stay();
  }, [command, decisions, reader]);

  useBlocker({
    shouldBlockFn: ({ current, next }) => {
      if (
        !locale() &&
        current.pathname === next.pathname &&
        JSON.stringify(current.search) === JSON.stringify(next.search)
      )
        return false;
      if (!reader.current() || !protectedWork()) return false;
      if (waiting.current) return true;
      return new Promise<boolean>((resolve) => {
        ask(
          'leave',
          () => resolve(false),
          () => resolve(true),
        );
      });
    },
    withResolver: false,
    enableBeforeUnload: () => reader.current() && protectedWork(),
  });

  const skip = request?.action === 'skip' && current;
  const prompt = (
    <AlertDialog
      open={!!request}
      onOpenChange={(open) => {
        if (!open) stay();
      }}
    >
      {request && rows && (
        <AlertDialogContent
          className="max-h-[90dvh] grid-cols-[minmax(0,1fr)] gap-4 overflow-y-auto wrap-anywhere"
          initialFocus={stayButton}
          finalFocus={() => (reader.current() && opener.current?.isConnected ? opener.current : false)}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>
              {skip
                ? m.library_film_exit_skip({ number: skip.number })
                : request.action === 'clear'
                  ? m.library_film_exit_clear()
                  : m.library_film_exit_leave()}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {skip ? (
                <bdi>
                  {skip.name} {skip.year}
                </bdi>
              ) : (
                <>
                  <bdi>{name}</bdi> · {m.library_film_queue_drafts()} {counts.drafts} · {m.library_scan_skipped()}{' '}
                  {counts.skips}
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {command ? (
            <p>
              {command === 'pending'
                ? m.library_journal_draft_navigation_pending()
                : m.library_journal_draft_navigation_uncertain()}
            </p>
          ) : null}
          {!skip && <p>{m.library_film_exit_help()}</p>}
          {command !== 'pending' && <DownloadProgress reader={reader} rows={rows} decisions={progress} leaving />}
          <AlertDialogFooter className="flex-col sm:flex-wrap">
            <AlertDialogCancel ref={stayButton} className="ui-control">
              {m.library_film_exit_stay()}
            </AlertDialogCancel>
            {command !== 'pending' && (
              <AlertDialogAction variant="destructive" className="ui-control" onClick={confirm}>
                {skip
                  ? m.library_goodreads_skip()
                  : request.action === 'clear'
                    ? m.library_film_exit_erase()
                    : request.action === 'session'
                      ? m.library_film_exit_open()
                      : m.library_film_exit_discard()}
              </AlertDialogAction>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      )}
    </AlertDialog>
  );
  return { ask, prompt };
}
