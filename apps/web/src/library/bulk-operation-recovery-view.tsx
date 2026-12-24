import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { ResultEmptyState } from '../search/result-empty-state';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { PageHeading } from '../shell/page-heading';
import { bulkOperationUndoHref } from './bulk-operation-undo';
import { operationAction, OperationDates, operationLayout, OperationReturn } from './bulk-operation-presentation';
import { OperationSummary } from './bulk-operation-recovery-summary';
import { searchWindowFocus } from '../search/search-window/focus';
import {
  canCancelBulkOperation,
  type LibraryBulkRecoveryRead,
  type LibraryBulkOutcome,
} from './bulk-operation-recovery';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { LibraryPageStatus } from './page-status';

type Props = {
  focusOwner?: string;
  addressOperationId: string;
  authorized: boolean;
  read: LibraryBulkRecoveryRead;
  readAgain: (operationId: string) => void;
  readMore: (operationId: string, cursor: string) => void;
  cancel?: () => void;
  retryCancel?: () => void;
  cancelState?: 'idle' | 'capturing' | 'pending' | 'uncertain' | 'refused' | 'accepted';
  cancelAvailable?: boolean;
  busy?: boolean;
  previous?: (() => void) | undefined;
  first?: (() => void) | undefined;
  readRetry?: () => void;
  readFailed?: boolean;
};

type OutcomeState = LibraryBulkOutcome['state'];

const stateLabels: Record<OutcomeState, () => string> = {
  failed: m.library_bulk_recovery_outcome_failed,
  denied: m.library_bulk_status_denied,
  conflict: m.library_bulk_status_conflict,
  pending: m.library_bulk_recovery_outcome_unattempted,
  reconciling: m.library_bulk_recovery_outcome_running,
  cancelled: m.library_bulk_status_cancelled,
  no_effect: m.library_bulk_status_no_change,
  applied: m.library_bulk_recovery_outcome_success,
};

function isIssue({ state }: LibraryBulkOutcome) {
  return state === 'failed' || state === 'denied' || state === 'conflict';
}

function recordedCount(...parts: Array<number | null | undefined>) {
  let total = 0;
  for (const part of parts) {
    if (part == null || !Number.isSafeInteger(part) || part < 0) return m.rwmultiresult_unknown();
    total += part;
  }
  return total;
}

function OutcomePage({ outcomes, focusOwner }: { outcomes: LibraryBulkOutcome[]; focusOwner: string }) {
  const [status, setStatus] = useState<OutcomeState | 'all'>('all');
  const trigger = useRef<HTMLButtonElement>(null);
  const issue = useRef<HTMLLIElement>(null);
  // Replacing a page clears the local filter. A failed read retains the same admitted rows.
  useLayoutEffect(() => setStatus('all'), [focusOwner, outcomes]);
  const counts = new Map<OutcomeState, number>();
  for (const { state } of outcomes) counts.set(state, (counts.get(state) ?? 0) + 1);
  const states = [...counts].map(([value, count]) => ({
    value,
    label: m.library_bulk_status_result_count({ status: stateLabels[value](), count }),
  }));
  const items = [{ value: 'all', label: m.rwmultiresult_all() }, ...states];
  const visible = status === 'all' ? outcomes : outcomes.filter((outcome) => outcome.state === status);
  const firstIssue = visible.find(isIssue);
  return (
    <>
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 text-sm">
        <p role="status" className="text-muted-foreground tabular-nums">
          {m.rwmultiresult_shown({ shown: visible.length, total: outcomes.length })}
        </p>
        {states.length > 1 ? (
          <Select
            items={items}
            value={status}
            onValueChange={(value) => setStatus(states.find((choice) => choice.value === value)?.value ?? 'all')}
          >
            <SelectTrigger
              ref={trigger}
              aria-label={m.rwmultiresult_filter()}
              className="min-w-0 max-w-full whitespace-normal data-[size=default]:h-auto"
            >
              <SelectValue className="min-w-0 wrap-anywhere" />
            </SelectTrigger>
            <SelectContent align="start" alignItemWithTrigger={false} className="w-max max-w-[min(22rem,85vw)]">
              <SelectGroup>
                {items.map(({ value, label }) => (
                  <SelectItem key={value} value={value} className="[&>span]:min-w-0 [&>span]:whitespace-normal">
                    {label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        ) : null}
        {status !== 'all' ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="ui-control-sm shrink"
            onClick={() => {
              setStatus('all');
              trigger.current?.focus();
            }}
          >
            {m.rwmultiresult_reset()}
          </Button>
        ) : firstIssue && firstIssue !== visible[0] ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="ui-control-sm shrink"
            onClick={() => issue.current?.focus()}
          >
            {m.rwmultiresult_first_issue()}
          </Button>
        ) : null}
      </div>
      <ol className="divide-y border-y">
        {visible.map((outcome) => (
          <li
            key={outcome.ordinal}
            ref={outcome === firstIssue ? issue : null}
            tabIndex={outcome === firstIssue ? -1 : undefined}
            className="grid min-w-0 scroll-mt-24 grid-cols-[2.5rem_minmax(0,1fr)] gap-x-3 gap-y-1 py-3 focus-visible:outline-2 sm:grid-cols-[3rem_minmax(0,1fr)_minmax(0,0.55fr)]"
          >
            <span className="text-sm text-muted-foreground tabular-nums">{outcome.ordinal}</span>
            <code className="text-sm">{outcome.subjectId}</code>
            <div className="col-start-2 min-w-0 text-sm sm:col-start-3">
              <span className={isIssue(outcome) ? 'font-semibold text-destructive' : 'font-medium'}>
                {stateLabels[outcome.state]()}
              </span>
              <code className="ml-2 text-xs text-muted-foreground">{outcome.state}</code>
              {outcome.memberId ? (
                <p className="text-muted-foreground">{m.bulk_operation_member({ id: outcome.memberId })}</p>
              ) : null}
              {outcome.reason || isIssue(outcome) ? (
                <p className="text-muted-foreground">{outcome.reason || m.rwmultiresult_no_reason()}</p>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
    </>
  );
}

function unavailableLabel(state: 'expired' | 'forbidden' | 'invalid' | 'unavailable'): string {
  switch (state) {
    case 'expired':
      return m.library_bulk_recovery_expired();
    case 'forbidden':
      return m.library_bulk_recovery_forbidden();
    case 'invalid':
      return m.library_bulk_recovery_invalid();
    case 'unavailable':
      return m.library_bulk_recovery_unavailable();
  }
}

export function LibraryBulkOperationRecoveryView({
  focusOwner = '',
  addressOperationId,
  authorized,
  read,
  readAgain,
  readMore,
  cancel = () => {},
  retryCancel = () => {},
  cancelState = 'idle',
  cancelAvailable = true,
  busy = false,
  previous,
  first,
  readRetry,
  readFailed = false,
}: Props) {
  const report = useRef<HTMLHeadingElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useLoadingFeedback(busy);
  const focus = useRef(searchWindowFocus());
  const sequence = useRef(0);
  const focusIdentity = useRef(focusOwner);
  if (focusIdentity.current !== focusOwner || !authorized) {
    focus.current.retire();
    focusIdentity.current = focusOwner;
  }
  useEffect(() => {
    if (!authorized) focus.current.retire();
    else if (!busy && !readFailed && read.state === 'available')
      focus.current.settle(String(sequence.current), null, null, heading.current);
  }, [authorized, busy, readFailed, read]);
  useEffect(() => () => focus.current.retire(), []);
  function activate(event: React.MouseEvent<HTMLButtonElement>, run: () => void) {
    if (event.detail === 0) focus.current.capture(String(++sequence.current), null, 'read', event.currentTarget);
    else focus.current.retire();
    run();
  }
  const matchesAddress = (read.state === 'available' ? read.operation.id : read.operationId) === addressOperationId;
  if (!authorized || !matchesAddress || read.state !== 'available') {
    const message = !authorized
      ? m.library_bulk_recovery_forbidden()
      : matchesAddress && read.state !== 'available'
        ? unavailableLabel(read.state)
        : m.library_bulk_recovery_unavailable();
    return (
      <LibraryPageStatus title={m.library_bulk_recovery_heading()} locale={getLocale()}>
        <p role="status">
          {busy && authorized && matchesAddress && read.state === 'unavailable' ? m.bulk_operation_loading() : message}
        </p>
        {authorized && matchesAddress && read.state === 'unavailable' && (!busy || readFailed) ? (
          <Button
            className={operationAction}
            variant="outline"
            type="button"
            disabled={busy}
            onClick={() => (readFailed && readRetry ? readRetry() : readAgain(addressOperationId))}
          >
            {m.library_bulk_recovery_read_again()}
          </Button>
        ) : null}
      </LibraryPageStatus>
    );
  }

  const operation = read.operation;
  const cancellationOpen = cancelState === 'capturing' || cancelState === 'pending' || cancelState === 'uncertain';
  const offerCancel =
    cancelAvailable && canCancelBulkOperation(operation) && cancelState !== 'refused' && cancelState !== 'accepted';
  const { counts } = operation;
  const totals = [
    { label: m.library_bulk_recovery_target_count(), value: recordedCount(counts?.targets) },
    { label: m.library_bulk_recovery_count_success(), value: recordedCount(counts?.applied) },
    { label: m.library_bulk_recovery_count_running(), value: recordedCount(counts?.reconciling) },
    { label: m.library_bulk_recovery_count_unattempted(), value: recordedCount(counts?.pending) },
    {
      label: m.library_bulk_recovery_count_skipped(),
      value: recordedCount(counts?.no_effect, counts?.conflict, counts?.cancelled),
    },
    { label: m.library_bulk_recovery_count_failed(), value: recordedCount(counts?.denied, counts?.failed) },
  ];
  return (
    <main className={operationLayout}>
      <header className="space-y-2">
        {!cancellationOpen ? <OperationReturn /> : null}
        <PageHeading ref={report} tabIndex={-1}>
          {m.library_bulk_recovery_heading()}
        </PageHeading>
        <OperationSummary operation={operation} canLeave={!cancellationOpen} />
      </header>
      <section className="space-y-2 border-y py-3">
        <h2 className="font-semibold">{m.library_bulk_recovery_progress()}</h2>
        <dl aria-label={m.library_bulk_recovery_progress()} className="grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-3">
          {totals.map(({ label, value }) => (
            <div key={label} className="flex min-w-0 flex-row-reverse items-baseline justify-end gap-2">
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd
                className={
                  typeof value === 'number' ? 'min-w-5 text-right font-semibold tabular-nums' : 'text-sm font-semibold'
                }
              >
                {value}
              </dd>
            </div>
          ))}
        </dl>
      </section>
      <div className="flex min-w-0 flex-wrap items-center gap-3 empty:hidden">
        {cancelState === 'uncertain' ? (
          <p role="status" className="max-w-prose border-l-2 border-destructive pl-3 text-sm font-medium">
            {cancelAvailable ? m.library_bulk_recovery_cancel_uncertain() : m.rwshelfoperation_cancel_unknown()}
          </p>
        ) : cancelState === 'refused' ? (
          <p role="status">{m.library_bulk_recovery_cancel_refused()}</p>
        ) : cancelState === 'accepted' || operation.cancelRequested ? (
          <p role="status">
            {operation.phase === 'cancelled' && counts?.pending === 0 && counts?.reconciling === 0
              ? m.library_bulk_recovery_cancel_accepted()
              : m.bulk_operation_cancelled()}
          </p>
        ) : offerCancel ? (
          <p className="max-w-prose text-sm text-muted-foreground">{m.bulk_operation_cancel_effect()}</p>
        ) : null}
        {cancelState === 'uncertain' && cancelAvailable ? (
          <Button
            className="ui-control-sm shrink"
            variant="destructive"
            size="sm"
            type="button"
            disabled={busy}
            onClick={retryCancel}
          >
            {m.library_bulk_recovery_cancel_retry()}
          </Button>
        ) : offerCancel ? (
          <Button
            className="ui-control-sm shrink"
            variant="destructive"
            size="sm"
            type="button"
            disabled={busy}
            onClick={cancel}
          >
            {cancelState === 'capturing' || cancelState === 'pending'
              ? m.library_bulk_recovery_cancel_pending()
              : m.library_bulk_recovery_cancel()}
          </Button>
        ) : null}
        {operation.action === 'remove_from_library' && !cancellationOpen ? (
          <a
            className={buttonVariants({ variant: 'outline', className: operationAction })}
            href={bulkOperationUndoHref(getLocale(), operation.id)}
          >
            {m.library_filtered_entry_remove_restore()}
          </a>
        ) : null}
      </div>
      <OperationDates operation={operation} />
      <section aria-busy={busy} className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 ref={heading} tabIndex={-1} className="scroll-mt-24 text-xl font-semibold tracking-tight">
            {m.bulk_operation_results()}
          </h2>
          <nav className="flex flex-wrap gap-2" aria-label={m.bulk_operation_results()}>
            {previous ? (
              <Button
                className="ui-control-sm shrink"
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={(event) => activate(event, previous)}
              >
                {m.library_window_previous()}
              </Button>
            ) : null}
            {first ? (
              <Button
                className="ui-control-sm shrink"
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={(event) => activate(event, first)}
              >
                {m.library_window_first()}
              </Button>
            ) : null}
            {read.next ? (
              <Button
                className="ui-control-sm shrink"
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={(event) => activate(event, () => readMore(addressOperationId, read.next!))}
              >
                {m.library_bulk_recovery_read_more()}
              </Button>
            ) : null}
            <Button
              className="ui-control-sm shrink"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={(event) => activate(event, () => readAgain(addressOperationId))}
            >
              {m.library_vndb_browse_refresh()}
            </Button>
          </nav>
        </div>
        {readFailed ? (
          <div className="flex flex-wrap items-center gap-2 border-l-2 pl-3 text-sm">
            <p role="status">{m.rwshelfoperation_read_retry()}</p>
            {readRetry ? (
              <Button
                className="ui-control-sm shrink"
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={(event) => activate(event, readRetry)}
              >
                {m.library_bulk_recovery_read_again()}
              </Button>
            ) : null}
          </div>
        ) : null}
        {read.outcomes.length > 0 ? (
          <OutcomePage key={operation.id} outcomes={read.outcomes} focusOwner={focusOwner} />
        ) : read.next ? (
          <ResultEmptyState locale={getLocale()} headingLevel={3} continuation />
        ) : (
          <ResultEmptyState
            locale={getLocale()}
            headingLevel={3}
            title={
              operation.phase === 'completed' || operation.phase === 'completed_with_errors'
                ? m.bulk_operation_empty_completed()
                : m.bulk_operation_empty_page()
            }
          />
        )}
        <div className="flex flex-wrap gap-2">
          {read.outcomes.length > 1 ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="ui-control-sm shrink"
              onClick={() => heading.current?.focus()}
            >
              {m.rwmultiresult_window()}
            </Button>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="ui-control-sm shrink"
            onClick={() => report.current?.focus()}
          >
            {m.rwmultiresult_controls()}
          </Button>
        </div>
      </section>
    </main>
  );
}
