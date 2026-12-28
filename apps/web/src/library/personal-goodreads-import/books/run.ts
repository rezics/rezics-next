import { useEffect, useRef, useState } from 'react';
import { parseRetryAfterDeadline } from '@rezics/client';
import {
  bookLookup,
  bookTransferBatches,
  BookTransferError,
  recordBookOutcomes,
  reliableBookChoices,
  type BookMatch,
  type BookChoice,
  type BookOutcome,
  type BookSelection,
  type BookSourceRow,
} from '@rezics/client/book-transfer';
import type { VndbVisit } from '../../personal-list-import/visit';
import { useBookTransfer } from './port';

type Step = 'matching' | 'review' | 'confirm' | 'applying' | 'results' | 'denied';
type Progress = { step: Step; count: number; state: 'running' | 'paused' | 'waiting' | 'failed' | 'idle' };

export function useTransferRun(rows: BookSourceRow[], visit: VndbVisit) {
  const port = useBookTransfer();
  const [run] = useState(() => ({
    matches: [] as BookMatch[],
    reliable: new Map<number, BookChoice>(),
    batches: [] as BookSelection[][],
    index: 0,
    outcomes: new Map<number, BookOutcome>(),
    retryAt: 0,
  }));
  const [progress, setProgress] = useState<Progress>({ step: 'matching', count: 0, state: 'running' });
  const pause = useRef(false);
  const running = useRef(false);
  const live = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wake = useRef<(() => void) | null>(null);
  const current = () => live.current && visit.current();

  function stop() {
    pause.current = true;
    if (timer.current !== null) clearTimeout(timer.current);
    wake.current?.();
  }
  function show(step: Step) {
    setProgress({ step, count: 0, state: 'idle' });
  }

  async function advance(step: 'matching' | 'applying', selected?: BookSelection[]) {
    if (running.current || !current()) return;
    if (selected) run.batches = bookTransferBatches(selected);
    running.current = true;
    pause.current = false;
    function mark(state: Progress['state']) {
      if (current()) setProgress({ step, count: step === 'matching' ? run.matches.length : run.outcomes.size, state });
    }
    try {
      let delays = 0;
      while (current() && !pause.current) {
        if (run.retryAt > Date.now()) {
          mark('waiting');
          await new Promise<void>((resolve) => {
            wake.current = resolve;
            timer.current = setTimeout(resolve, Math.min(run.retryAt - Date.now(), 60_000));
          });
          wake.current = null;
          timer.current = null;
          continue;
        }
        mark('running');
        try {
          if (step === 'matching') {
            const start = run.matches.length;
            const page = rows.slice(start, start + 8).map(bookLookup);
            if (!page.length) {
              run.reliable = reliableBookChoices(rows, run.matches);
              show('review');
              return;
            }
            const response = await port.preview(page, visit);
            if (!current()) return;
            if (response.length !== page.length || response.some((row, i) => row.ordinal !== page[i]?.ordinal))
              throw new BookTransferError(503);
            run.matches.push(...response);
          } else {
            const batch = run.batches[run.index];
            if (!batch) {
              show('results');
              return;
            }
            const response = await port.apply(batch, visit);
            if (!current()) return;
            recordBookOutcomes(run.outcomes, batch, response);
            run.index++;
          }
          delays = 0;
        } catch (error) {
          if (!current()) return;
          if (error instanceof BookTransferError) {
            if (error.status === 401 || error.status === 403) {
              show('denied');
              return;
            }
            const now = Date.now();
            const retry = parseRetryAfterDeadline(error.retryAfter, now);
            if (retry && retry > now) {
              run.retryAt = retry;
              if (error.status === 429 && ++delays <= 3) continue;
            }
          }
          mark('failed');
          return;
        }
      }
      mark('paused');
    } finally {
      running.current = false;
    }
  }

  useEffect(() => {
    live.current = true;
    // Start only after the selected file has been admitted. Retire on account or route change.
    queueMicrotask(() => void advance('matching'));
    return () => {
      live.current = false;
      stop();
    };
  }, [run]);

  return { run, progress, show, advance, stop };
}
