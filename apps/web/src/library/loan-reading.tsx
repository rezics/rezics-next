import { pickText } from '@rezics/composition';
import type { Loan } from '@rezics/client';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import type { LoansPageData, LoanWriteResult } from './loans-read';
import { loanVoidCopy } from './loans-void-copy';

export type LoanItem = LoansPageData['items'][number];
const loanWrap = 'h-auto min-h-11 max-w-full whitespace-normal text-center sm:min-h-9';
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

/** A copy can have several loans over time. Keep the identifiers together even without a work title. */
export function LoanReferences({ loan, id }: { loan: Loan; id?: string }) {
  return (
    <div id={id} className="flex min-w-0 flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground wrap-anywhere">
      <p className="min-w-0">
        {m.library_loans_copy_id()}:{' '}
        <bdi className="font-mono" dir="ltr">
          {loan.copyId}
        </bdi>
      </p>
      <p className="min-w-0">
        {m.rwcopyreceipt_loan_id()}:{' '}
        <bdi className="font-mono" dir="ltr">
          {loan.id}
        </bdi>
      </p>
    </div>
  );
}

/** Supplied identity only: concealed context never becomes a guessed title or destination. */
export function LoanIdentity({ item, id }: { item: LoanItem; id?: string }) {
  const title = loanCopyTitle(item);
  return (
    <div id={id} className="min-w-0 space-y-1 [overflow-wrap:anywhere]">
      <h2 lang={title.lang ?? undefined} className="text-base font-semibold leading-snug tracking-tight sm:text-lg">
        <bdi>{title.text}</bdi>
      </h2>
      <LoanReferences loan={item.loan} />
    </div>
  );
}

export function LoanFacts({ loan, today }: { loan: Loan; today: string | null }) {
  const voidCopy = loanVoidCopy(getLocale());
  const urgency =
    loan.state === 'overdue'
      ? m.library_loans_overdue()
      : loan.state === 'due' && loan.dueOn !== null && loan.dueOn === today
        ? m.library_loans_due_today()
        : null;
  return (
    <div className="min-w-0 space-y-2 [overflow-wrap:anywhere]">
      <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="font-medium">
          {loan.direction === 'lent' ? m.library_loans_lent() : m.library_loans_borrowed()}
        </span>
        <bdi className="min-w-0 whitespace-pre-wrap">{loanCounterparty(loan)}</bdi>
        {urgency ? (
          <span
            className={loan.state === 'overdue' ? 'text-sm font-semibold text-destructive' : 'text-sm font-semibold'}
          >
            {urgency}
          </span>
        ) : null}
      </p>
      <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm tabular-nums [&_dd]:font-medium">
        <div>
          <dt className="text-muted-foreground">{m.library_loans_started()}</dt>
          <dd>
            <time dateTime={loan.startedOn}>{loan.startedOn}</time>
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{m.library_loans_due()}</dt>
          <dd>{loan.dueOn ? <time dateTime={loan.dueOn}>{loan.dueOn}</time> : m.library_loans_undated()}</dd>
        </div>
        {loan.state === 'voided' && loan.voidedOn ? (
          <div>
            <dt className="text-muted-foreground">{voidCopy.voidedOn}</dt>
            <dd>
              <time dateTime={loan.voidedOn}>{loan.voidedOn}</time>
            </dd>
          </div>
        ) : loan.state !== 'voided' && loan.returnedOn ? (
          <div>
            <dt className="text-muted-foreground">{m.library_loans_returned()}</dt>
            <dd>
              <time dateTime={loan.returnedOn}>{loan.returnedOn}</time>
            </dd>
          </div>
        ) : null}
      </dl>
    </div>
  );
}
