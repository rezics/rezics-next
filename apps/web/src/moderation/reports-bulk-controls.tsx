import { useEffect, useId, useRef, type KeyboardEvent } from 'react';
import type { AuthoringLocation } from '../threads/authoring-departure';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import type { BulkOutcome, BulkItemState, BulkSnapshot, ReportsBulkAction } from './reports-bulk-action';
import type { ReportQueueAction } from './reports-view-action';

export const reportReviewNavigationContext = ({ pathname, search }: AuthoringLocation) =>
  JSON.stringify([pathname, search]);

export const reportReviewDepartureMessages = () => ({
  title: m.moderation_review_leave_title(),
  unsaved: m.moderation_review_leave_unsaved(),
  pending: m.moderation_review_leave_pending(),
});

function outcome(state: BulkItemState) {
  switch (state) {
    case 'unattempted':
      return m.moderation_bulk_unattempted();
    case 'pending':
      return m.moderation_bulk_pending();
    case 'dismissed':
      return m.moderation_bulk_dismissed();
    case 'uncertain':
      return m.moderation_bulk_uncertain();
    case 'conflict':
      return m.moderation_bulk_conflict();
    case 'forbidden':
      return m.moderation_bulk_forbidden();
    case 'sign-in':
      return m.moderation_bulk_sign_in();
    case 'unavailable':
      return m.moderation_bulk_unavailable();
    case 'error':
      return m.moderation_bulk_error();
  }
}

export function ReportsBulkControls({
  controller,
  snapshot,
  reviewContext,
  onAction,
  onRefresh,
}: {
  controller: ReportsBulkAction;
  snapshot: BulkSnapshot;
  reviewContext?: string;
  onAction: ReportQueueAction;
  onRefresh?: (keyboard?: boolean) => Promise<void>;
}) {
  type FocusTarget = 'review' | 'results' | 'trigger';
  type FocusIntent = {
    controller: ReportsBulkAction;
    source: HTMLButtonElement;
    target: FocusTarget;
    accepted: boolean;
  };
  const id = useId();
  const review = useRef<HTMLDivElement>(null);
  const selectLoaded = useRef<HTMLButtonElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const focusIntent = useRef<FocusIntent | null>(null);
  const currentController = useRef(controller);
  const mounted = useRef(false);
  currentController.current = controller;

  function rememberKeyboardIntent(event: KeyboardEvent<HTMLButtonElement>, target: FocusTarget) {
    if (event.repeat || (event.key !== 'Enter' && event.key !== ' ')) return;
    focusIntent.current = controller.isCurrent()
      ? { controller, source: event.currentTarget, target, accepted: false }
      : null;
  }
  function acceptKeyboardIntent(source: HTMLButtonElement, target: FocusTarget) {
    const intent = focusIntent.current;
    if (
      intent?.controller === controller &&
      intent.source === source &&
      intent.target === target &&
      currentController.current === controller &&
      controller.isCurrent() &&
      source.ownerDocument.activeElement === source
    ) {
      intent.accepted = true;
      return true;
    }
    focusIntent.current = null;
    return false;
  }
  function refreshResults(source: HTMLButtonElement) {
    const accepted = acceptKeyboardIntent(source, 'results');
    const intent = focusIntent.current;
    return onRefresh && (() => onRefresh(accepted && focusIntent.current === intent));
  }
  useEffect(() => {
    mounted.current = true;
    const ownerDocument =
      selectLoaded.current?.ownerDocument ?? review.current?.ownerDocument ?? results.current?.ownerDocument;
    const invalidate = () => {
      focusIntent.current = null;
    };
    const invalidateOnFocus = (event: FocusEvent) => {
      const intent = focusIntent.current;
      const target =
        intent?.target === 'review' ? review.current : intent?.target === 'results' ? results.current : trigger.current;
      if (intent && event.target !== intent.source && event.target !== target && event.target !== ownerDocument?.body)
        invalidate();
    };
    ownerDocument?.addEventListener('pointerdown', invalidate, true);
    ownerDocument?.addEventListener('focusin', invalidateOnFocus, true);
    return () => {
      mounted.current = false;
      invalidate();
      ownerDocument?.removeEventListener('pointerdown', invalidate, true);
      ownerDocument?.removeEventListener('focusin', invalidateOnFocus, true);
    };
  }, []);
  useEffect(() => {
    const intent = focusIntent.current;
    if (!intent) return;
    if (intent.controller !== controller) {
      focusIntent.current = null;
      return;
    }
    if (!intent.accepted) return;
    if (currentController.current !== controller || !mounted.current || !controller.isCurrent()) {
      focusIntent.current = null;
      return;
    }
    const target =
      intent.target === 'review' && snapshot.phase === 'review'
        ? review.current
        : intent.target === 'results' && snapshot.phase === 'complete'
          ? results.current
          : intent.target === 'trigger' && snapshot.phase === 'selecting'
            ? trigger.current
            : null;
    if (target) {
      target.focus();
      focusIntent.current = null;
    }
  }, [controller, snapshot.phase]);
  const idle = snapshot.phase === 'selecting' && !snapshot.selected.length;
  return (
    <ContentItemFrame
      as="article"
      aria-labelledby={`${id}-title`}
      className={
        idle
          ? 'flex min-w-0 flex-wrap items-center justify-between gap-2 py-2'
          : 'min-w-0 max-w-full space-y-3 py-3 text-start leading-relaxed wrap-anywhere'
      }
    >
      <ContentItemHeading
        id={`${id}-title`}
        level={2}
        className={idle ? 'text-sm font-medium' : 'text-lg font-semibold'}
      >
        {m.moderation_bulk_title()}
      </ContentItemHeading>
      <div className="flex min-w-0 flex-col gap-3">
        {snapshot.phase === 'selecting' ? (
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            <p aria-live="polite" className={idle ? 'sr-only' : 'text-sm'}>
              {m.moderation_bulk_selected({ count: snapshot.selected.length })}
            </p>
            <div className="flex min-w-0 flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                className="ui-control text-start"
                ref={selectLoaded}
                onClick={controller.selectLoaded}
              >
                {m.moderation_bulk_select_loaded()}
              </Button>
              {!idle ? (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    className="ui-control text-start"
                    onClick={(event) => {
                      if (event.detail === 0 && event.currentTarget.ownerDocument.activeElement === event.currentTarget)
                        selectLoaded.current?.focus();
                      controller.clear();
                    }}
                  >
                    {m.moderation_bulk_clear()}
                  </Button>
                  <Button
                    ref={trigger}
                    type="button"
                    className="ui-control text-start"
                    onKeyDown={(event) => rememberKeyboardIntent(event, 'review')}
                    onClick={(event) => {
                      acceptKeyboardIntent(event.currentTarget, 'review');
                      controller.review();
                    }}
                  >
                    {m.moderation_bulk_review()}
                  </Button>
                </>
              ) : null}
            </div>
          </div>
        ) : snapshot.phase === 'review' ? (
          <div
            ref={review}
            tabIndex={-1}
            role="group"
            aria-labelledby={`${id}-review`}
            aria-describedby={reviewContext ? `${id}-selection` : undefined}
            className="flex min-w-0 flex-col gap-3 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
          >
            <ContentItemHeading id={`${id}-review`} level={3} className="text-base font-medium">
              {m.moderation_bulk_confirmation({ count: snapshot.selected.length })}
            </ContentItemHeading>
            {reviewContext ? (
              <p id={`${id}-selection`} className="select-text text-sm leading-relaxed wrap-anywhere">
                {reviewContext}
              </p>
            ) : null}
            <div className="flex min-w-0 flex-wrap gap-2">
              <Button
                type="button"
                className="ui-control text-start"
                onKeyDown={(event) => rememberKeyboardIntent(event, 'results')}
                onClick={(event) => {
                  void controller.confirm(onAction, refreshResults(event.currentTarget));
                }}
              >
                {m.moderation_bulk_confirm({ count: snapshot.selected.length })}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="ui-control text-start"
                onKeyDown={(event) => rememberKeyboardIntent(event, 'trigger')}
                onClick={(event) => {
                  acceptKeyboardIntent(event.currentTarget, 'trigger');
                  controller.cancel();
                }}
              >
                {m.moderation_bulk_cancel()}
              </Button>
            </div>
          </div>
        ) : (
          <div
            ref={results}
            tabIndex={-1}
            aria-labelledby={`${id}-results`}
            className="flex min-w-0 flex-col gap-3 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
          >
            <ContentItemHeading id={`${id}-results`} level={3} role="status" className="text-base font-medium">
              {snapshot.phase === 'running' ? m.moderation_bulk_running() : m.moderation_bulk_results()}
            </ContentItemHeading>
            <ol aria-live="polite" className="flex min-w-0 flex-col gap-3">
              {snapshot.items.map((item) => (
                <li key={item.reportId} className="flex min-w-0 flex-wrap items-start gap-2 text-sm leading-relaxed">
                  <span className="min-w-0 max-w-full whitespace-pre-wrap">
                    {m.moderation_bulk_item({ number: item.position })} {outcome(item.state)}
                  </span>
                  {item.state === 'uncertain' ? (
                    <Button
                      type="button"
                      variant="outline"
                      className="ui-control text-start"
                      disabled={snapshot.phase === 'running'}
                      onKeyDown={(event) => rememberKeyboardIntent(event, 'results')}
                      onClick={(event) => {
                        void controller.retry(item.reportId, onAction, refreshResults(event.currentTarget));
                      }}
                    >
                      {m.moderation_bulk_retry()}
                    </Button>
                  ) : null}
                </li>
              ))}
            </ol>
            {snapshot.refreshing ? <p role="status">{m.moderation_bulk_refreshing()}</p> : null}
            {snapshot.stale ? (
              <p role="alert">
                {snapshot.items.some((item) => item.state === 'dismissed')
                  ? m.moderation_bulk_stale()
                  : m.moderation_queue_error()}
              </p>
            ) : null}
            {onRefresh &&
            snapshot.phase === 'complete' &&
            (!snapshot.retired || snapshot.stale) &&
            !snapshot.refreshing &&
            !snapshot.items.some((item) => item.state === 'uncertain') ? (
              <Button
                type="button"
                variant="outline"
                className="ui-control self-start text-start"
                onClick={() => void controller.refresh(onRefresh)}
              >
                {m.moderation_bulk_refresh()}
              </Button>
            ) : null}
          </div>
        )}
      </div>
    </ContentItemFrame>
  );
}

/** Results describe the submitted positions, independent of any replacement rows. */
export function ReportsBulkReceipt({ items, stale = false }: { items: readonly BulkOutcome[]; stale?: boolean }) {
  const id = useId();
  return (
    <ContentItemFrame
      as="article"
      role={stale ? 'alert' : 'status'}
      tabIndex={-1}
      data-bulk-receipt
      aria-labelledby={`${id}-title`}
      className="min-w-0 max-w-full space-y-2 border-s-2 border-foreground ps-4 text-start leading-relaxed wrap-anywhere focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <ContentItemHeading id={`${id}-title`} level={2} className="text-base font-semibold">
        {stale && items.some((item) => item.state === 'dismissed')
          ? m.moderation_bulk_stale()
          : m.moderation_bulk_previous()}
      </ContentItemHeading>
      <ol className="grid min-w-0 gap-1.5 text-sm leading-relaxed sm:grid-cols-2 lg:grid-cols-3">
        {items.map((item) => (
          <li key={item.position} className="min-w-0 whitespace-pre-wrap">
            {m.moderation_bulk_item({ number: item.position })} {outcome(item.state)}
          </li>
        ))}
      </ol>
    </ContentItemFrame>
  );
}
