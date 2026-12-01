import { pickText } from '@rezics/composition';
import type { Loan } from '@rezics/client';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import type { LoansPageData, LoanWriteResult } from './loans-read';
import { loanVoidCopy } from './loans-void-copy';

export type LoanItem = LoansPageData['items'][number];
const loanWrap = 'h-auto min-h-7 max-w-full whitespace-normal text-center';
export const loanButton = cn(buttonVariants(), loanWrap);
export const loanQuiet = cn(buttonVariants({ variant: 'outline' }), loanWrap);

export function loanFailure(reason: Extract<LoanWriteResult, { ok: false }>['reason']) {
  if (reason === 'conflict') return m.library_loans_conflict();
  if (reason === 'invalid') return m.library_loans_invalid();
  if (reason === 'closed') return m.library_loans_closed();
  if (reason === 'forbidden') return m.library_loans_forbidden();
  return m.library_loans_failure();
}

export function loanCounterparty(loan: Loan) {
  if (loan.counterparty.kind === 'name') return loan.counterparty.name;
  if (loan.counterparty.state === 'available') return loan.counterparty.displayName;
  return m.library_loans_counterparty_concealed();
}

export function loanCopyTitle(item: LoanItem): { text: string; lang?: string | null } {
  if (item.copy.state === 'deleted') return { text: m.library_loans_copy_deleted() };
  if (item.copy.state === 'missing') return { text: m.library_loans_copy_missing() };
  const context = item.copy.context;
  if (context.state === 'available' && context.work[0]) return pickText(context.work[0].labels, getLocale());
  if (context.state === 'withheld') return { text: m.library_loans_context_withheld() };
  if (context.state === 'scope') return { text: m.library_loans_context_scope() };
  if (context.state === 'unsupported') return { text: m.library_loans_context_unsupported() };
  return { text: m.library_subject_unavailable() };
}

/** Supplied identity only: concealed context never becomes a guessed title or destination. */
export function LoanIdentity({ item }: { item: LoanItem }) {
  const title = loanCopyTitle(item);
  return (
    <div className="min-w-0 space-y-1 [overflow-wrap:anywhere]">
      <p lang={title.lang ?? undefined} className="font-medium">
        {title.text}
      </p>
      <p className="text-sm text-muted-foreground">
        {m.library_loans_copy_id()}: <span className="font-mono">{item.loan.copyId}</span>
      </p>
    </div>
  );
}

export function LoanFacts({ loan, today }: { loan: Loan; today: string | null }) {
  const voidCopy = loanVoidCopy(getLocale());
  const state =
    loan.state === 'voided'
      ? voidCopy.voided
      : loan.state === 'returned'
        ? m.library_loans_returned()
        : loan.state === 'overdue'
          ? m.library_loans_overdue()
          : loan.state === 'undated'
            ? m.library_loans_undated()
            : loan.dueOn === today
              ? m.library_loans_due_today()
              : m.library_loans_due();
  return (
    <div className="min-w-0 space-y-3 [overflow-wrap:anywhere]">
      <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="font-medium">
          {loan.direction === 'lent' ? m.library_loans_lent() : m.library_loans_borrowed()}
        </span>
        <span className="whitespace-pre-wrap">{loanCounterparty(loan)}</span>
        <span
          className={
            loan.state === 'overdue'
              ? 'rounded-md bg-destructive/10 px-2 py-0.5 text-sm font-medium text-destructive'
              : 'rounded-md bg-muted px-2 py-0.5 text-sm font-medium'
          }
        >
          {state}
        </span>
      </p>
      <dl className="grid gap-3 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-muted-foreground">{m.library_loans_started()}</dt>
          <dd>{loan.startedOn}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{m.library_loans_due()}</dt>
          <dd>{loan.dueOn ?? m.library_loans_undated()}</dd>
        </div>
        {loan.state === 'voided' && loan.voidedOn ? (
          <div>
            <dt className="text-muted-foreground">{voidCopy.voidedOn}</dt>
            <dd>{loan.voidedOn}</dd>
          </div>
        ) : loan.state !== 'voided' && loan.returnedOn ? (
          <div>
            <dt className="text-muted-foreground">{m.library_loans_returned()}</dt>
            <dd>{loan.returnedOn}</dd>
          </div>
        ) : null}
      </dl>
    </div>
  );
}
