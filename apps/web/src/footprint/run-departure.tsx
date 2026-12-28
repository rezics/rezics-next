import { useLayoutEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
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
import { m } from '../paraglide/messages.js';
import { useLocaleDeparture } from '../router-departure';
import { sameReader } from './run-timeline';
import type { ImportProps } from './launcher-import';

type Decision = { resolve: (stay: boolean) => void; closeFile: boolean };

// Keep a single pending decision across router, language and local departures, as in Film transfer.
export function useRunDeparture(
  owner: ImportProps,
  name: string,
  dirty: boolean,
  pending: boolean,
  uncertain: boolean,
  close: () => void,
) {
  const client = useQueryClient();
  const locale = useLocaleDeparture();
  const waiting = useRef<Decision | null>(null);
  const [decision, show] = useState<Decision | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const stayButton = useRef<HTMLButtonElement>(null);
  const protectedWork = () => (dirty || pending || uncertain) && sameReader(client, owner);
  function ask(request: Decision) {
    if (waiting.current) return request.resolve(true);
    opener.current =
      locale()?.opener ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    waiting.current = request;
    show(request);
  }
  function stay() {
    waiting.current?.resolve(true);
    waiting.current = null;
    show(null);
  }
  useLayoutEffect(
    () => () => {
      waiting.current?.resolve(true);
      waiting.current = null;
      opener.current = null;
    },
    [],
  );
  useLayoutEffect(() => {
    stay();
  }, [pending, uncertain]);
  useBlocker({
    shouldBlockFn: ({ current, next }) => {
      if (
        !protectedWork() ||
        (!locale() &&
          current.pathname === next.pathname &&
          JSON.stringify(current.search) === JSON.stringify(next.search))
      )
        return false;
      return new Promise<boolean>((resolve) => ask({ resolve, closeFile: false }));
    },
    withResolver: false,
    enableBeforeUnload: protectedWork,
  });
  function closeFile() {
    if (!protectedWork()) return close();
    ask({ resolve: () => {}, closeFile: true });
  }
  function discard() {
    if (!decision || decision !== waiting.current || pending || !sameReader(client, owner)) return;
    waiting.current = null;
    opener.current = null;
    show(null);
    close();
    decision.resolve(false);
  }
  const prompt = (
    <AlertDialog
      open={!!decision}
      onOpenChange={(open) => {
        if (!open) stay();
      }}
    >
      {decision && (
        <AlertDialogContent
          className="max-h-[90dvh] grid-cols-[minmax(0,1fr)] overflow-y-auto wrap-anywhere"
          initialFocus={stayButton}
          finalFocus={() => (sameReader(client, owner) && opener.current?.isConnected ? opener.current : false)}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>{m.footprint_run_leave()}</AlertDialogTitle>
            <AlertDialogDescription>
              <bdi>{name}</bdi> · {m.footprint_run_discard()}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {pending ? <p>{m.footprint_run_pending()}</p> : uncertain && <p>{m.footprint_run_uncertain()}</p>}
          <AlertDialogFooter className="flex-col sm:flex-wrap">
            <AlertDialogCancel ref={stayButton} className="ui-control">
              {m.library_film_exit_stay()}
            </AlertDialogCancel>
            {!pending && (
              <AlertDialogAction variant="destructive" className="ui-control" onClick={discard}>
                {decision.closeFile ? m.footprint_run_close() : m.library_film_exit_discard()}
              </AlertDialogAction>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      )}
    </AlertDialog>
  );
  return { closeFile, prompt };
}
