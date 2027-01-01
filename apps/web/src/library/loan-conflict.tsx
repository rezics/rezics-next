import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { Button } from '@rezics/ui/shadcn/button';
import type { Loan } from '@rezics/client';
import { useLayoutEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { readWithin } from '../kernel/read-deadline';
import { LoanFacts } from './loan-reading';

/** A refused revision remains the basis of the open form until the reader discards it. */
export function LoanConflict({
  original,
  viewer,
  locale,
  current,
  visible,
  onDiscard,
}: {
  original: Loan;
  viewer: string;
  locale: string;
  current: () => boolean;
  visible: boolean;
  onDiscard: (trigger: HTMLButtonElement) => void;
}) {
  const [comparison, setComparison] = useState<{ loan: Loan; today: string } | null>();
  const request = useRef<AbortController | null>(null);
  useLayoutEffect(() => {
    if (!visible) return;
    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, [visible]);
  useVisibleRead(original.id, visible && comparison === undefined ? 0 : null, () => void read());
  async function read() {
    if (request.current || !current()) return;
    const { signal } = (request.current = new AbortController());
    const active = () => !signal.aborted && current();
    try {
      const { readExactLoanCurrent } = await import('./loans-actions');
      if (!active()) return;
      const value = await readWithin(
        (guard) => readExactLoanCurrent({ data: { id: original.id }, signal: guard }),
        signal,
        15_000,
      );
      if (!active()) return;
      const result = value.result;
      if (
        value.sessionSubject !== viewer ||
        value.locale !== locale ||
        value.id !== original.id ||
        result.state !== 'ready'
      )
        return setComparison(null);
      const { loan } = result.item;
      setComparison(
        loan.id === original.id && loan.copyId === original.copyId && loan.revision >= original.revision
          ? { loan, today: result.boundary.today }
          : null,
      );
    } catch {
      if (active()) setComparison(null);
    }
  }
  if (!visible || !current()) return null;
  return (
    <>
      {comparison === undefined ? (
        <p role="status">{m.library_loan_exact_loading()}</p>
      ) : comparison ? (
        <div className="space-y-2 border-s-2 ps-3">
          <p className="font-semibold">{m.library_entry_management_current()}</p>
          <LoanFacts {...comparison} />
        </div>
      ) : (
        <p>{m.library_loans_unavailable()}</p>
      )}
      <Button
        type="button"
        variant="outline"
        className="ui-control"
        onClick={(event) => current() && onDiscard(event.currentTarget)}
      >
        {m.curation_discard_reload()}
      </Button>
    </>
  );
}
