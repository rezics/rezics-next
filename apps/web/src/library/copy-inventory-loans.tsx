import { useEffect, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import type { CopiesOrigin } from './copies-page';
import type { CopyItem } from './copies-read';
import type { CopyLoanSummary } from './loans-actions';
import { dateText } from './copy-inventory-review/text-reader';

type Window = {
  open: Map<string, CopyLoanSummary>;
  state: 'loading' | 'ready' | 'failed';
  next: string | null;
};
const empty: Window = { open: new Map(), state: 'loading', next: null };

/** Keep only matches on this admitted inventory page. A continuation never implies absence. */
export function useInventoryLoans(origin: CopiesOrigin | undefined, copies: CopyItem[]) {
  const current = origin?.isCurrent;
  const viewer = origin?.viewer;
  const first = { current, viewer, copies, cursor: null, previous: empty };
  const [request, setRequest] = useState<Omit<typeof first, 'cursor'> & { cursor: string | null }>(first);
  if (request.copies !== copies || request.current !== current || request.viewer !== viewer) setRequest(first);
  const [answer, setAnswer] = useState<{ request: typeof request; window: Window }>();
  const refresh = () => setRequest(first);
  useEffect(() => {
    if (!current?.('copy.list') || !viewer || !copies.length) return;
    let active = true;
    const controller = new AbortController();
    const { cursor, previous } = request;
    const finish = (window: Window) => {
      if (active && current('copy.list')) setAnswer({ request, window });
    };
    void (async () => {
      try {
        const { readCopyLoanSummaries } = await import('./loans-actions');
        if (!active || !current('copy.list')) return;
        const result = await readCopyLoanSummaries({ data: cursor ? { cursor } : {}, signal: controller.signal });
        if (result?.sessionSubject === viewer && result.cursor === cursor && (!result.next || result.next !== cursor)) {
          const visible = new Set(copies.map((copy) => copy.id));
          const open = new Map(previous.open);
          for (const loan of result.open) if (visible.has(loan.copyId)) open.set(loan.copyId, loan);
          finish({ open, state: 'ready', next: result.next });
          return;
        }
      } catch {
        /* A loan outage cannot make a holding unreadable. */
      }
      finish({ ...empty, state: 'failed' });
    })();
    return () => {
      active = false;
      controller.abort();
    };
  }, [current, viewer, copies, request]);
  const enabled = !!viewer && copies.length > 0 && current?.('copy.list');
  const page = answer?.request === request ? answer.window : empty;
  return {
    refresh,
    forCopy: (id: string) =>
      enabled ? (page.open.get(id) ?? (page.state === 'ready' && page.next === null ? null : undefined)) : undefined,
    notice: !enabled ? null : page.state === 'loading' ? (
      <p role="status" className="sr-only">
        {m.library_loans_open()} · {m.candidate_loading()}
      </p>
    ) : page.state === 'failed' || page.next ? (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <p role="status">{page.state === 'failed' ? m.library_loans_unavailable() : m.library_copy_more_loans()}</p>
        <Button
          variant="link"
          className="ui-control px-0"
          onClick={() => (page.next ? setRequest({ ...first, cursor: page.next, previous: page }) : refresh())}
        >
          {page.next ? m.library_loans_more() : m.library_loans_refresh()}
        </Button>
      </div>
    ) : null,
  };
}

export function InventoryLoan({ loan }: { loan: CopyLoanSummary | null | undefined }) {
  if (loan === undefined) return null;
  if (loan === null) return <p className="text-sm text-muted-foreground">{m.library_copy_no_loan()}</p>;
  return (
    <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm font-medium text-foreground">
      <span className="rounded-sm bg-muted px-1.5 py-0.5">
        {loan.direction === 'lent' ? m.library_loans_lent() : m.library_loans_borrowed()}
      </span>
      {loan.dueOn ? (
        <span className={loan.overdue ? 'text-destructive' : undefined}>
          {loan.overdue ? m.library_loans_overdue() : m.library_loans_due()}{' '}
          <time dateTime={loan.dueOn}>{dateText(loan.dueOn)}</time>
        </span>
      ) : (
        m.library_loans_undated()
      )}
    </p>
  );
}
