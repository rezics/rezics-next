import { useEffect, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import type { CopiesOrigin } from './copies-page';
import type { CopyItem } from './copies-read';
import type { CopyLoanSummary } from './loans-actions';
import { LIBRARY_PAGE_LIMIT } from './read-query';
import { dateText } from './copy-inventory-review/text-reader';

/** One batch for exactly this inventory page. No match is conclusive only on a successful read. */
export function useInventoryLoans(origin: CopiesOrigin | undefined, copies: CopyItem[]) {
  const current = origin?.isCurrent;
  const viewer = origin?.viewer;
  const [attempt, setAttempt] = useState(0);
  const [answer, setAnswer] = useState<{
    current: typeof current;
    viewer: typeof viewer;
    copies: CopyItem[];
    attempt: number;
    open: Map<string, CopyLoanSummary> | null;
  }>();
  const enabled = !!viewer && copies.length > 0 && current?.('copy.list');
  useEffect(() => {
    if (!enabled || !current || !viewer) return;
    const controller = new AbortController();
    const finish = (open: Map<string, CopyLoanSummary> | null) => {
      if (!controller.signal.aborted && current('copy.list')) setAnswer({ current, viewer, copies, attempt, open });
    };
    void (async () => {
      try {
        const { readCopyLoanSummaries } = await import('./loans-actions');
        if (controller.signal.aborted || !current('copy.list')) return;
        // A full page can grow when a new copy is added without leaving this visit.
        const open = new Map<string, CopyLoanSummary>();
        for (let offset = 0; offset < copies.length; offset += LIBRARY_PAGE_LIMIT) {
          const copyIds = copies.slice(offset, offset + LIBRARY_PAGE_LIMIT).map((copy) => copy.id);
          const result = await readCopyLoanSummaries({ data: { copyIds }, signal: controller.signal });
          if (controller.signal.aborted || !current('copy.list')) return;
          if (result?.sessionSubject !== viewer) return finish(null);
          for (const loan of result.open) {
            if (!copyIds.includes(loan.copyId) || open.has(loan.copyId)) return finish(null);
            open.set(loan.copyId, loan);
          }
        }
        finish(open);
      } catch {
        finish(null);
      }
    })();
    return () => controller.abort();
  }, [enabled, current, viewer, copies, attempt]);
  const open =
    enabled &&
    answer &&
    answer.copies === copies &&
    answer.viewer === viewer &&
    answer.current === current &&
    answer.attempt === attempt
      ? answer.open
      : undefined;
  const refresh = () => setAttempt((value) => value + 1);
  return {
    refresh,
    forCopy: (id: string) => (open ? (open.get(id) ?? null) : undefined),
    notice: !enabled ? null : open === null ? (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <p role="status">{m.library_loans_unavailable()}</p>
        <Button variant="link" className="ui-control px-0" onClick={() => current?.('copy.list') && refresh()}>
          {m.library_loans_refresh()}
        </Button>
      </div>
    ) : !open ? (
      <p role="status" className="sr-only">
        {m.library_loans_open()} · {m.candidate_loading()}
      </p>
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
