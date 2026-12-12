import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { ResultEmptyState } from '../search/result-empty-state';
import { useEffect, useRef } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { PageHeading } from '../shell/page-heading';
import { bulkOperationUndoHref } from './bulk-operation-undo';
import { operationAction, OperationDates, operationLayout, OperationReturn } from './bulk-operation-presentation';
import { OperationSummary } from './bulk-operation-recovery-summary';
import { searchWindowFocus } from '../search/search-window/focus';
import {
  bulkRecoveryStatus,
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

function outcomeLabel(outcome: LibraryBulkOutcome): string {
  switch (bulkRecoveryStatus(outcome)) {
    case 'unattempted':
      return m.library_bulk_recovery_outcome_unattempted();
    case 'running':
      return m.library_bulk_recovery_outcome_running();
    case 'skipped':
      return m.library_bulk_recovery_outcome_skipped();
    case 'failed':
      return m.library_bulk_recovery_outcome_failed();
    case 'success':
      return m.library_bulk_recovery_outcome_success();
  }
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
    { label: m.library_bulk_recovery_target_count(), value: counts.targets },
    { label: m.library_bulk_recovery_count_success(), value: counts.applied },
    { label: m.library_bulk_recovery_count_running(), value: counts.reconciling },
    { label: m.library_bulk_recovery_count_unattempted(), value: counts.pending },
    { label: m.library_bulk_recovery_count_skipped(), value: counts.no_effect + counts.conflict + counts.cancelled },
    { label: m.library_bulk_recovery_count_failed(), value: counts.denied + counts.failed },
  ];
  return (
    <main className={operationLayout}>
      <header className="space-y-2">
        {!cancellationOpen ? <OperationReturn /> : null}
        <PageHeading>{m.library_bulk_recovery_heading()}</PageHeading>
        <OperationSummary operation={operation} canLeave={!cancellationOpen} />
      </header>
      <dl
        aria-label={m.library_bulk_recovery_progress()}
        className="grid grid-cols-3 gap-4 border-y py-4 sm:grid-cols-6"
      >
        {totals.map(({ label, value }) => (
          <div key={label} className="min-w-0">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="text-2xl font-semibold tracking-tight tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="flex min-w-0 flex-wrap items-center gap-3 empty:hidden">
        {cancelState === 'uncertain' ? (
          <p role="status" className="max-w-prose text-sm">
            {cancelAvailable ? m.library_bulk_recovery_cancel_uncertain() : m.rwshelfoperation_cancel_unknown()}
          </p>
        ) : cancelState === 'refused' ? (
          <p role="status">{m.library_bulk_recovery_cancel_refused()}</p>
        ) : cancelState === 'accepted' || (operation.cancelRequested && operation.phase !== 'cancelled') ? (
          <p role="status">
            {operation.phase === 'cancelled' && counts.pending === 0 && counts.reconciling === 0
              ? m.library_bulk_recovery_cancel_accepted()
              : m.bulk_operation_cancelled()}
          </p>
        ) : offerCancel ? (
          <p className="max-w-prose text-sm text-muted-foreground">{m.bulk_operation_cancel_effect()}</p>
        ) : null}
        {cancelState === 'uncertain' && cancelAvailable ? (
          <Button
            className={operationAction}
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
            className={operationAction}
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
        <h2 ref={heading} tabIndex={-1} className="scroll-mt-24 text-xl font-semibold tracking-tight">
          {m.bulk_operation_results()}
        </h2>
        <nav className="flex flex-wrap gap-2" aria-label={m.bulk_operation_results()}>
          {previous ? (
            <Button
              className={operationAction}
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
              className={operationAction}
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
              className={operationAction}
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={(event) => activate(event, () => readMore(addressOperationId, read.next!))}
            >
              {m.library_bulk_recovery_read_more()}
            </Button>
          ) : null}
          <Button
            className={operationAction}
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={(event) => activate(event, () => readAgain(addressOperationId))}
          >
            {m.library_vndb_browse_refresh()}
          </Button>
        </nav>
        {readFailed ? (
          <div className="flex flex-wrap items-center gap-2 border-l-2 pl-3 text-sm">
            <p role="status">{m.rwshelfoperation_read_retry()}</p>
            {readRetry ? (
              <Button
                className={operationAction}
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
          <ol className="divide-y border-y">
            {read.outcomes.map((outcome) => (
              <li
                key={outcome.ordinal}
                className="grid min-w-0 grid-cols-[2.5rem_minmax(0,1fr)] gap-x-3 gap-y-1 py-3 sm:grid-cols-[3rem_minmax(0,1fr)_minmax(0,0.55fr)]"
              >
                <span className="text-sm text-muted-foreground tabular-nums">{outcome.ordinal}</span>
                <code className="text-sm">{outcome.subjectId}</code>
                <div className="col-start-2 min-w-0 text-sm sm:col-start-3">
                  <span className="font-medium">{outcomeLabel(outcome)}</span>
                  <code className="ml-2 text-xs text-muted-foreground">{outcome.state}</code>
                  {outcome.memberId ? (
                    <p className="text-muted-foreground">{m.bulk_operation_member({ id: outcome.memberId })}</p>
                  ) : null}
                  {outcome.reason ? <p className="text-muted-foreground">{outcome.reason}</p> : null}
                </div>
              </li>
            ))}
          </ol>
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
      </section>
    </main>
  );
}
