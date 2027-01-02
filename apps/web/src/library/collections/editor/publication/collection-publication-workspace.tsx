import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../../../paraglide/messages.js';
import { PageHeading } from '../../../../shell/page-heading';

export type CollectionPublicationWorkspaceMode = 'selected' | 'query';

type CollectionPublicationWorkspaceProps = {
  mode: CollectionPublicationWorkspaceMode;
  modeNavigation?: ReactNode;
  backLink?: ReactNode;
  sourceIdentity?: ReactNode;
  help?: ReactNode;
  busy?: boolean;
  sourceKey?: string | null;
  refreshingReview?: boolean;
  unavailable?: ReactNode;
  selection?: ReactNode;
  review?: ReactNode;
  queryAction?: ReactNode;
  continuation?: ReactNode;
  result?: ReactNode;
  details?: ReactNode;
};

/** Presentation frame only; command, selection and recovery state remain with their existing owners. */
export function CollectionPublicationWorkspace({
  mode,
  modeNavigation,
  backLink,
  sourceIdentity,
  help,
  busy = false,
  sourceKey,
  refreshingReview = false,
  unavailable,
  selection,
  review,
  queryAction,
  continuation,
  result,
  details,
}: CollectionPublicationWorkspaceProps) {
  const [mobileReview, setMobileReview] = useState(false);
  const mobileReviewTrigger = useRef<HTMLButtonElement>(null);
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const focusAfterTransition = useRef<'selection' | 'review' | null>(null);
  const resetReview = useEffectEvent(() => {
    focusAfterTransition.current = null;
    // The status and the revised confirmation must remain in the visible pane.
    if (mode === 'selected' && refreshingReview && mobileReview) {
      if (sourceKey && document.activeElement === document.body) reviewHeading.current?.focus();
      return;
    }
    setMobileReview(false);
  });
  useEffect(() => {
    resetReview();
  }, [mode, sourceKey]);
  useLayoutEffect(() => {
    if (mobileReview && focusAfterTransition.current === 'review') reviewHeading.current?.focus();
    if (!mobileReview && focusAfterTransition.current === 'selection') mobileReviewTrigger.current?.focus();
    focusAfterTransition.current = null;
  }, [mobileReview]);

  function showReview() {
    focusAfterTransition.current = 'review';
    setMobileReview(true);
  }

  function showSelection() {
    focusAfterTransition.current = 'selection';
    setMobileReview(false);
  }

  const hasSelection = selection !== undefined && review !== undefined;
  return (
    <article
      className="mx-auto w-full min-w-0 max-w-6xl space-y-4 py-2 text-foreground sm:space-y-6 sm:px-4 sm:py-5"
      aria-busy={mode === 'selected' ? busy : undefined}
      data-publication-workspace
      data-publication-mode={mode}
    >
      {mode === 'selected' ? (
        <header className="space-y-3">
          {backLink}
          <PageHeading>{m.library_publication_heading()}</PageHeading>
          {sourceIdentity}
          {help ? <div className="max-w-prose text-sm leading-relaxed text-muted-foreground">{help}</div> : null}
        </header>
      ) : null}
      {modeNavigation}

      {/* The owner-scoped action must survive chooser switches and source refetches even without tab storage. */}
      <div
        className={
          mode === 'query' ? 'grid min-w-0 items-start gap-6 lg:grid-cols-2' : 'min-w-0 has-[>div:empty]:hidden'
        }
        data-publication-query-action
      >
        {mode === 'query' ? sourceIdentity : null}
        <div
          className={
            mode === 'query'
              ? 'min-w-0 border-t border-border pt-5 lg:border-t-0 lg:border-s lg:pt-0 lg:ps-6'
              : 'max-w-prose border-s-2 border-primary ps-4'
          }
        >
          {queryAction}
        </div>
      </div>
      {mode !== 'selected' ? null : unavailable !== undefined ? (
        <section className="min-w-0 space-y-4" aria-labelledby="publication-source-state">
          <h2 id="publication-source-state" className="text-xl font-semibold">
            {m.library_publication_current()}
          </h2>
          {unavailable}
        </section>
      ) : hasSelection ? (
        <>
          <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,24rem)]">
            <section
              id="publication-candidate-panel"
              aria-labelledby="publication-selection"
              aria-busy={busy}
              data-publication-current
              className={`min-w-0 space-y-4 ${mobileReview ? 'hidden lg:block' : 'block'}`}
            >
              <h2 id="publication-selection" className="text-xl font-semibold">
                {m.library_publication_current()}
              </h2>
              {selection}
              {continuation}
              <Button
                ref={mobileReviewTrigger}
                type="button"
                variant="outline"
                className="ui-control w-full text-start lg:hidden"
                aria-controls="publication-review-panel"
                onClick={showReview}
              >
                {m.collection_workbench_review()}
              </Button>
            </section>
            <aside
              id="publication-review-panel"
              aria-labelledby="publication-review-heading"
              className={`min-w-0 space-y-4 lg:sticky lg:top-4 lg:border-s lg:border-border lg:ps-5 ${mobileReview ? 'block' : 'hidden lg:block'}`}
              data-publication-confirmation
            >
              <h2
                id="publication-review-heading"
                ref={reviewHeading}
                tabIndex={-1}
                className="scroll-mt-20 text-lg font-semibold"
              >
                {m.collection_workbench_review()}
              </h2>
              <Button
                type="button"
                variant="outline"
                className="ui-control w-full text-start lg:hidden"
                aria-controls="publication-candidate-panel"
                onClick={showSelection}
              >
                {m.library_publication_choose()}
              </Button>
              {review}
            </aside>
          </div>
        </>
      ) : null}

      {result ? (
        <section className="min-w-0 space-y-4 border-t border-border pt-4" data-publication-result>
          {result}
        </section>
      ) : null}
      {details}
    </article>
  );
}
