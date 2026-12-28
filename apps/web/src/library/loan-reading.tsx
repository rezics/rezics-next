import { identityPeers } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../resource-identifier';
import { LibraryDisclosureSummary } from './disclosure-summary';
import type { CopyItem } from './copies-read';
import { HoldingDetails } from './loan-holding';
import { displayLibraryTitle } from './title';
import { subjectOf } from './subject-summary';
import { SubjectCover, rowRatio } from './subject-row';
import { subjectHref } from '../subject/subject-href';
import type { ReactNode } from 'react';
import { listKeyFacts } from '../media/type-presentation';
import { pickText } from '@rezics/composition';
import type { Loan } from '@rezics/client';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import type { LoansPageData, LoanWriteResult } from './loans-read';
import { loanInterval } from './loan-days';
import { loanVoidCopy } from './loans-void-copy';

export type LoanItem = LoansPageData['items'][number];
const loanWrap = 'ui-control text-center';
export const loanButton = cn(buttonVariants(), loanWrap);
export const loanQuiet = cn(buttonVariants({ variant: 'outline' }), loanWrap);

export function loanFailure(reason: Extract<LoanWriteResult, { ok: false }>['reason']) {
  if (reason === 'conflict') return m.library_loans_conflict();
  if (reason === 'invalid') return m.library_loans_invalid();
  if (reason === 'closed') return m.library_loans_closed();
  if (reason === 'forbidden') return m.library_loans_forbidden();
  return m.library_loans_failure();
}

function loanRelationship(loan: Loan) {
  return loan.direction === 'lent' ? m.library_loans_lent_to() : m.library_loans_borrowed_from();
}

export function loanCounterparty(loan: Loan) {
  if (loan.counterparty.kind === 'name') return loan.counterparty.name;
  if (loan.counterparty.state === 'available') return loan.counterparty.displayName;
  return m.library_loans_counterparty_concealed();
}

export function loanCopyTitle(item: LoanItem): { text: string; lang?: string | null } {
  if (item.copy.id !== item.loan.copyId) return { text: m.library_loans_copy_missing() };
  if (item.copy.state === 'deleted') return { text: m.library_loans_copy_deleted() };
  if (item.copy.state === 'missing') return { text: m.library_loans_copy_missing() };
  const context = item.copy.context;
  if (context.state === 'available' && context.work[0]) return pickText(context.work[0].labels, getLocale());
  if (context.state === 'withheld') return { text: m.library_loans_context_withheld() };
  if (context.state === 'scope') return { text: m.library_loans_context_scope() };
  if (context.state === 'unsupported') return { text: m.library_loans_context_unsupported() };
  return { text: m.library_subject_unavailable() };
}

/** Copy labels and the original loan remain available in review, even when the work is gone. */
export function LoanReferences({ loan, id }: { loan: Loan; id?: string | undefined }) {
  return (
    <details id={id} className="min-w-0 text-xs text-muted-foreground wrap-anywhere">
      <LibraryDisclosureSummary>{m.library_copy_compare_identifiers()}</LibraryDisclosureSummary>
      <dl className="grid gap-1">
        <div>
          <dt>{m.library_loans_copy_id()}</dt>
          <dd>
            <ResourceIdentifier full label={m.library_loans_copy_id()} value={loan.copyId} />
          </dd>
        </div>
        <div>
          <dt>{m.rwcopyreceipt_loan_id()}</dt>
          <dd>
            <ResourceIdentifier full label={m.rwcopyreceipt_loan_id()} value={loan.id} />
          </dd>
        </div>
      </dl>
    </details>
  );
}

export function loanTitle(item: LoanItem) {
  const context = item.copy.state === 'available' && item.copy.id === item.loan.copyId ? item.copy.context : undefined;
  const holding = context?.state === 'available' || context?.state === 'unsupported' ? item.copy.holding : null;
  const subject = subjectOf(holding?.subject);
  return {
    context,
    holding,
    subject,
    title: subject ? displayLibraryTitle(subject.label, getLocale()) : loanCopyTitle(item),
  };
}

export function loanPeers(items: readonly LoanItem[]) {
  return identityPeers(
    items,
    (item) => item.loan.id,
    (item) => {
      const { title, holding } = loanTitle(item);
      const { loan } = item;
      return [
        title.text,
        holding?.location,
        holding?.note,
        loan.direction,
        loanCounterparty(loan),
        loan.startedOn,
        loan.dueOn,
        loan.returnedOn,
        loan.voidedOn,
      ];
    },
  );
}

/** Use only the admitted copy. The full references stay available beneath its physical details. */
export function SelectedCopyIdentity({ copy, loan, id }: { copy: CopyItem; loan?: Loan; id: string }) {
  const subject = copy.subject;
  const title = subject ? displayLibraryTitle(subject.label, getLocale()) : null;
  return (
    <div id={id} className="flex min-w-0 items-start gap-3 [overflow-wrap:anywhere]">
      {subject && (
        <div className="w-16 shrink-0 sm:w-20">
          <SubjectCover subject={subject} ratio={rowRatio([subject])} size="fill" />
        </div>
      )}
      <div className="min-w-0 flex-1 space-y-1">
        <p className="font-semibold leading-snug sm:text-lg">
          <bdi lang={title?.lang ?? undefined}>{title?.text ?? m.library_subject_unavailable()}</bdi>
        </p>
        <HoldingDetails holding={copy} />
        {loan && <LoanReferences loan={loan} />}
      </div>
    </div>
  );
}

/** Supplied identity only: concealed context never becomes a guessed title or destination. */
export function LoanIdentity({
  item,
  id,
  reviewed,
  exact,
  confirmation,
  receiptId,
  peers,
  children,
}: {
  item: LoanItem;
  id?: string;
  reviewed?: boolean;
  exact?: boolean;
  confirmation?: boolean;
  receiptId?: string;
  peers?: readonly string[] | undefined;
  children?: ReactNode;
}) {
  const { context, holding, subject, title } = loanTitle(item);
  const locale = getLocale();
  const facts =
    context?.state === 'available' || context?.state === 'unsupported'
      ? listKeyFacts(
          context.facts,
          Object.keys(context.facts).filter((key) => key !== 'schema:exampleOfWork'),
          [],
          locale,
        )
      : [];
  const Title = confirmation ? 'p' : 'h2';
  const work = context?.state === 'available' ? context.work[0] : null;
  const target = subject ?? work;
  const heading = <bdi>{title.text}</bdi>;
  return (
    <div id={receiptId ?? id} className="flex min-w-0 items-start gap-3 [overflow-wrap:anywhere]">
      {subject && (
        <div className="w-16 shrink-0 sm:w-20">
          <SubjectCover subject={subject} ratio={rowRatio([subject])} size="fill" />
        </div>
      )}
      <div className="min-w-0 flex-1 space-y-1">
        <div className={confirmation ? 'grid min-w-0 gap-2 sm:grid-cols-2' : undefined}>
          <div className="min-w-0 space-y-1">
            <Title
              lang={title.lang ?? undefined}
              className="text-base font-semibold leading-snug tracking-tight sm:text-lg"
            >
              {target && !confirmation ? (
                <a
                  className="underline-offset-4 hover:underline"
                  href={subjectHref({ id: target.id, label: title.text }, locale).href}
                >
                  {heading}
                </a>
              ) : (
                heading
              )}
              {peers && (
                <>
                  {' '}
                  <ResourceIdentifier value={item.loan.id} peers={peers} label={m.rwcopyreceipt_loan_id()} />
                </>
              )}
            </Title>
            {context?.state === 'available' &&
              context.work.slice(1).map((work) => {
                const label = pickText(work.labels, locale);
                return (
                  <p key={work.id} className="text-sm font-medium">
                    <bdi lang={label.lang ?? undefined}>{label.text}</bdi>
                  </p>
                );
              })}
            {facts.length > 0 && (
              <p className="text-sm text-muted-foreground">
                {facts.map((fact, index) => (
                  <span key={index}>
                    {index > 0 && ' · '}
                    <bdi lang={fact.lang}>{fact.text}</bdi>
                  </span>
                ))}
              </p>
            )}
          </div>
          {confirmation && (
            <div className="min-w-0 space-y-1">
              {children}
              {!receiptId && (
                <p className="text-sm">
                  {loanRelationship(item.loan)} <bdi className="whitespace-pre-wrap">{loanCounterparty(item.loan)}</bdi>
                </p>
              )}
            </div>
          )}
        </div>
        {holding && !reviewed && (!confirmation || !children) && (
          <div className="space-y-0.5 text-sm">
            {holding.note && <p className="line-clamp-2">{holding.note}</p>}
            {holding.location && <p className="line-clamp-1 text-muted-foreground">{holding.location}</p>}
          </div>
        )}
        {(confirmation || exact) && <LoanReferences loan={item.loan} />}
      </div>
    </div>
  );
}

export function LoanFacts({ loan, today, summary = false }: { loan: Loan; today: string | null; summary?: boolean }) {
  const voidCopy = loanVoidCopy(getLocale());
  const relative =
    today && loan.dueOn && (loan.state === 'overdue' || loan.state === 'due')
      ? loanInterval(loan.dueOn, today, getLocale())
      : undefined;
  const urgency =
    loan.state === 'overdue'
      ? m.library_loans_overdue()
      : loan.state === 'due' && loan.dueOn !== null && loan.dueOn === today
        ? m.library_loans_due_today()
        : null;
  return (
    <div className="min-w-0 space-y-2 [overflow-wrap:anywhere]">
      <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="rounded-sm bg-muted px-1.5 py-0.5 text-sm font-medium">
          {loanRelationship(loan)}
        </span>
        <bdi className="min-w-0 whitespace-pre-wrap font-medium">{loanCounterparty(loan)}</bdi>
      </p>
      <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm tabular-nums [&_dd]:font-medium">
        {(!summary || (loan.state !== 'returned' && loan.state !== 'voided')) && (
          <div>
            <dt
              className={
                urgency
                  ? loan.state === 'overdue'
                    ? 'font-semibold text-destructive'
                    : 'font-semibold'
                  : 'text-muted-foreground'
              }
            >
              <span>{urgency ?? (summary ? m.library_loans_due_new() : m.library_loans_due())}</span>
              {relative && <span className="font-normal"> · {relative}</span>}
            </dt>
            <dd>{loan.dueOn ? <time dateTime={loan.dueOn}>{loan.dueOn}</time> : m.library_loans_undated()}</dd>
          </div>
        )}
        {!summary && (
          <div>
            <dt className="text-muted-foreground">{m.library_loans_started()}</dt>
            <dd>
              <time dateTime={loan.startedOn}>{loan.startedOn}</time>
            </dd>
          </div>
        )}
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
