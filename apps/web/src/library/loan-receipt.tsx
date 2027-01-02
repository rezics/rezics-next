import { useId, useLayoutEffect, useRef } from 'react';
import { m } from '../paraglide/messages.js';
import type { CopyItem } from './copies-read';
import { CalendarCorrection } from './loan-calendar-download';
import { loanCalendarDate } from './loan-calendar-export';
import { LoanFacts, LoanIdentity, LoanReferences, SelectedCopyIdentity, type LoanItem } from './loan-reading';
import type { LoanSaved } from './loans-read';

export type RecordedLoan = {
  saved: LoanSaved;
  previous: LoanItem | undefined;
  focus: boolean;
};

/** The receipt belongs to the command. The owner reads current advice independently. */
export function LoanReceipt({
  recorded,
  item,
  copy,
}: {
  recorded: RecordedLoan;
  item?: LoanItem | undefined;
  copy?: CopyItem | undefined;
}) {
  const id = useId();
  const heading = useRef<HTMLParagraphElement>(null);
  const { saved, previous } = recorded;
  const { loan } = saved;
  const matching = item && item.loan.id === loan.id && item.loan.copyId === loan.copyId;
  useLayoutEffect(() => {
    const target = heading.current;
    if (recorded.focus && target && !target.closest('[hidden]')) target.focus();
  }, [saved]);
  return (
    <div
      data-slot="loan-receipt"
      className="min-w-0 space-y-3 rounded-lg bg-muted/50 p-4 group-has-[[data-slot=loan-command-form]]/loan:hidden"
    >
      <p
        ref={heading}
        tabIndex={-1}
        role="status"
        aria-describedby={id}
        className="font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {m.library_loans_receipt()}
      </p>
      {matching ? (
        <LoanIdentity item={item} confirmation receiptId={id} />
      ) : copy && copy.id === loan.copyId ? (
        <SelectedCopyIdentity copy={copy} loan={loan} id={id} />
      ) : (
        <LoanReferences id={id} loan={loan} />
      )}
      <LoanFacts loan={loan} today={saved.boundary.today} />
      {previous?.loan.dueOn && (
        <CalendarCorrection
          day={previous.loan.dueOn}
          id={loan.id}
          next={loanCalendarDate(loan) ? (loan.dueOn ?? undefined) : undefined}
        />
      )}
    </div>
  );
}
