import { BulkResultUpdates } from './bulk-updates';
import { bulkWorkPending } from './bulk-result-pages';
import { useLayoutEffect, useRef } from 'react';
import { dismissMenuForNavigation } from '@rezics/ui/menu';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import type { BulkLibraryRemovalController, BulkLibraryRemovalReview } from './bulk-library-removal-controller';
import type { BulkLibraryRemovalTargetOutcome } from './bulk-library-removal';
import { SelectionReviewList } from './selection-review-view';
import { OperationDetailsLink, OperationReference, phaseLabel } from './bulk-operation-presentation';
import { hasOutstandingTargets, selectionResultState } from './selection-review';
import { SelectionResultView } from './selection-result-view';

function outcomeText(outcome: BulkLibraryRemovalTargetOutcome): string {
  if (outcome.state === 'applied') return m.library_bulk_entry_remove_removed();
  if (outcome.state === 'no_effect') return m.library_bulk_entry_remove_already_absent();
  if (outcome.state === 'conflict' && outcome.reason === 'incarnation_mismatch')
    return m.library_bulk_entry_remove_recreated();
  if (outcome.state === 'conflict') return m.library_bulk_entry_remove_changed();
  if (outcome.state === 'denied' || outcome.state === 'cancelled') return m.library_bulk_entry_remove_skipped();
  if (outcome.state === 'pending' || outcome.state === 'reconciling') return m.library_bulk_entry_remove_pending();
  return m.library_bulk_entry_remove_failed();
}

export function BulkLibraryRemovalAction({
  controller,
  pending,
}: {
  controller: BulkLibraryRemovalController;
  pending: boolean;
}) {
  const opener = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    // Keep admission errors in the sheet. An accepted preview belongs to the shelf.
    if (controller.review) dismissMenuForNavigation(opener.current);
    opener.current = null;
  }, [controller.review]);
  if (!controller.showAction && !controller.changed && !controller.error) return null;
  return (
    <>
      {controller.showAction ? (
        <Button
          className="ui-control"
          variant="outline"
          disabled={!controller.canPreview || pending || controller.busy}
          onClick={(event) => {
            opener.current = event.currentTarget;
            void controller.preview();
          }}
        >
          {controller.busy && !controller.review
            ? m.library_bulk_entry_remove_previewing()
            : m.library_bulk_entry_remove_action()}
        </Button>
      ) : null}
      {controller.error === 'selection_too_large' ? (
        <p role="alert" className="text-sm">
          {m.library_bulk_entry_remove_selection_too_large()}
        </p>
      ) : null}
      {controller.error === 'preview' && controller.review?.phase !== 'preview-uncertain' ? (
        <p role="alert" className="text-sm">
          {m.library_bulk_entry_remove_preview_error()}
        </p>
      ) : null}
    </>
  );
}

export function BulkLibraryRemovalReviewView({
  controller,
  pending,
}: {
  controller: BulkLibraryRemovalController;
  pending: boolean;
}) {
  const review = controller.review;
  if (!review)
    return controller.changed ? (
      <p role="status" className="text-sm">
        {m.library_bulk_entry_remove_review_required()}
      </p>
    ) : null;
  return <BulkLibraryRemovalReview review={review} controller={controller} pending={pending} />;
}

function BulkLibraryRemovalReview({
  review,
  controller,
  pending,
}: {
  review: BulkLibraryRemovalReview;
  controller: BulkLibraryRemovalController;
  pending: boolean;
}) {
  const section = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const frame = requestAnimationFrame(() => {
      section.current?.focus({ preventScroll: true });
      section.current?.scrollIntoView?.({ block: 'start' });
    });
    return () => cancelAnimationFrame(frame);
  }, [review.manifest]);
  const changed = review.targets.flatMap((target, index) =>
    review.conflict?.changedIds.includes(target.subjectId) ? [{ ...target, number: index + 1 }] : [],
  );
  const pendingWork = !!review.operation && bulkWorkPending(review.operation);
  const observe = review.phase === 'complete' || review.phase === 'uncertain' || review.phase === 'recovering';
  const targetTitles = new Map(review.targets.map((target) => [target.subjectId, target.title]));
  const results = review.outcomes.map((outcome) => ({
    key: `${outcome.ordinal}:${outcome.subjectId}`,
    subjectId: outcome.subjectId,
    title: targetTitles.get(outcome.subjectId) ?? outcome.subjectId,
    state: selectionResultState(outcome.state),
    detail: outcomeText(outcome),
    source: 'bulk-removal' as const,
    sourceState: outcome.state,
  }));
  return (
    <section
      ref={section}
      tabIndex={-1}
      aria-label={m.library_bulk_entry_remove_journey()}
      className="scroll-mt-20 space-y-2 rounded-lg border p-3 text-sm"
      data-bulk-library-removal-phase={review.phase}
    >
      {review.operationId && review.phase === 'complete' && controller.canRecover ? (
        <OperationDetailsLink id={review.operationId} />
      ) : review.operationId && review.phase !== 'ready' ? (
        <OperationReference id={review.operationId} />
      ) : null}
      {hasOutstandingTargets(review.targets, review.outcomes) ? (
        <>
          <p>{m.library_bulk_entry_remove_review_summary({ count: review.targets.length })}</p>
          <p>{m.library_bulk_entry_remove_kept()}</p>
          <SelectionReviewList items={review.targets} labelledBy={m.library_selection_heading()} />
        </>
      ) : null}
      {review.phase === 'stale' ? (
        <div role="alert" className="space-y-2">
          <p>{m.library_bulk_entry_remove_review_required()}</p>
          {review.conflict && changed.length ? (
            <SelectionReviewList
              items={changed}
              peers={review.targets.filter((target) => !review.conflict?.changedIds.includes(target.subjectId))}
              labelledBy={m.library_bulk_entry_remove_changed_sample({ count: review.conflict.sampled })}
              summary={
                <p className="font-medium">
                  {m.library_bulk_entry_remove_changed_sample({ count: review.conflict.sampled })}
                </p>
              }
            />
          ) : null}
        </div>
      ) : null}
      {review.phase === 'previewing' ? <p role="status">{m.library_bulk_entry_remove_previewing()}</p> : null}
      {review.phase === 'preview-uncertain' ? (
        <>
          <p role="alert">{m.library_bulk_entry_remove_preview_error()}</p>
          <Button
            className="ui-control"
            variant="outline"
            disabled={!controller.canRetryPreview || pending || controller.busy}
            onClick={() => void controller.retryPreview()}
          >
            {m.library_bulk_entry_remove_retry_preview()}
          </Button>
        </>
      ) : null}
      {review.operationId && (review.phase === 'ready' || review.phase === 'uncertain') ? (
        <Button
          className="ui-control"
          disabled={!controller.canConfirm || pending || controller.busy}
          onClick={() => void controller.confirm()}
        >
          {review.phase === 'uncertain'
            ? m.library_bulk_entry_remove_retry_confirmation()
            : m.library_bulk_entry_remove_confirm({ count: review.targets.length })}
        </Button>
      ) : null}
      {review.phase === 'confirming' ? <p role="status">{m.library_bulk_entry_remove_confirming()}</p> : null}
      {review.phase === 'uncertain' ? <p role="alert">{m.library_bulk_entry_remove_confirmation_uncertain()}</p> : null}
      {pendingWork && review.operation ? (
        <p role="status">
          {phaseLabel(review.operation.phase)} ·{' '}
          {m.library_bulk_status_result_count({
            status: m.library_bulk_recovery_count_success(),
            count: review.operation.counts.applied,
          })}
        </p>
      ) : review.phase === 'recovering' ? (
        <p role="status">{m.library_bulk_entry_remove_recovering()}</p>
      ) : null}
      {review.readError ? <p role="alert">{m.library_bulk_entry_remove_read_error()}</p> : null}
      {review.operation && observe && !review.readError ? (
        <BulkResultUpdates
          operation={review.operation}
          observed={!!review.observed}
          busy={pending || controller.busy || !controller.canRecover}
          update={() => void controller.recover()}
        />
      ) : review.operationId && review.readError ? (
        <Button
          className="ui-control"
          variant="outline"
          disabled={!controller.canRecover || pending || controller.busy}
          onClick={() => void controller.recover()}
        >
          {m.library_bulk_entry_remove_recover()}
        </Button>
      ) : null}
      {controller.retryShelf ? (
        <div className="flex flex-wrap items-center gap-2">
          {review.phase !== 'stale' ? <p role="status">{m.library_bulk_status_result_shelf()}</p> : null}
          <Button
            className="ui-control"
            variant="outline"
            disabled={pending || controller.busy}
            onClick={controller.retryShelf}
          >
            {m.library_window_retry()}
          </Button>
        </div>
      ) : null}
      {review.outcomes.length ? (
        <SelectionResultView results={results} />
      ) : review.phase === 'complete' && review.observed && !pendingWork && !review.readError ? (
        <p>{m.library_bulk_entry_remove_empty()}</p>
      ) : null}
    </section>
  );
}
