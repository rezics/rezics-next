import { BulkPreviewUpdates, BulkResultUpdates } from './bulk-updates';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { cursorPageNavigation, firstCursorPage } from '../search/visited-pages';
import { PreviewScope } from '../threads/subject-boards/preview-scope';
import { CollectionAudience } from './bulk-collection-audience';
import { OccurrenceRemovalResult } from './bulk-occurrence-remove-review';
import { OperationReference } from './bulk-operation-presentation';
import { ResourceIdentifier } from '../resource-identifier';
import { useId, useLayoutEffect, useRef } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { bulkOccurrenceRemoveResultKind } from './bulk-occurrence-remove';
import type { FilteredOccurrenceRemoval, RemovalOutcome } from './bulk-filtered-occurrence-removal';

type FocusStage = 'preview' | 'confirm' | 'read';
type FocusIntent = {
  stage: FocusStage;
  activator: HTMLElement | null;
  beforePhase: string;
  beforeRead: unknown;
};

const label = (outcome: RemovalOutcome) => {
  switch (bulkOccurrenceRemoveResultKind(outcome)) {
    case 'removed':
      return m.library_filtered_occurrence_remove_removed();
    case 'changed':
      return m.library_filtered_occurrence_remove_changed();
    case 'missing':
      return m.library_filtered_occurrence_remove_missing();
    case 'skipped':
      return m.library_filtered_occurrence_remove_skipped();
    case 'failed':
      return m.library_filtered_occurrence_remove_failed();
    case 'pending':
      return m.library_filtered_occurrence_remove_pending();
  }
};

/** Display one native manifest/result page at a time, in its supplied occurrence order. */
export function FilteredOccurrenceRemovalReview({
  journey,
  canPreview,
  canConfirm,
  canRead,
}: {
  journey: FilteredOccurrenceRemoval;
  canPreview: boolean;
  canConfirm: boolean;
  canRead: boolean;
}) {
  const id = useId();
  const { state, source, busy } = journey;
  const focusRegion = useRef<HTMLElement | null>(null);
  const focusIntent = useRef<FocusIntent | null>(null);
  const launchedIntoPreview = useRef(state.phase === 'previewing');
  useLayoutEffect(() => {
    if (!launchedIntoPreview.current) return;
    launchedIntoPreview.current = false;
    const active = document.activeElement;
    if (active === document.body || active === document.documentElement) focusRegion.current?.focus();
  }, []);
  useLayoutEffect(() => {
    const retireOnMove = (event: FocusEvent) => {
      const pending = focusIntent.current;
      const next = event.target;
      if (
        !pending ||
        !(next instanceof HTMLElement) ||
        next === document.body ||
        next === document.documentElement ||
        next === pending.activator
      )
        return;
      focusIntent.current = null;
    };
    document.addEventListener('focusin', retireOnMove);
    return () => document.removeEventListener('focusin', retireOnMove);
  }, []);
  useLayoutEffect(() => {
    const pending = focusIntent.current;
    if (!pending) return;
    if (state.phase === 'retired') {
      focusIntent.current = null;
      return;
    }
    const changed =
      pending.stage === 'read'
        ? !state.reading && state.read !== pending.beforeRead
        : pending.stage === 'confirm'
          ? state.phase !== pending.beforePhase &&
            ['confirming', 'confirmation_uncertain', 'confirmed'].includes(state.phase)
          : state.phase !== pending.beforePhase;
    if (!changed) return;
    const target = focusRegion.current;
    if (!target?.isConnected) return;
    focusIntent.current = null;
    target.focus();
  });
  const captureFocusIntent = (stage: FocusStage, activator: HTMLElement | null) => {
    focusIntent.current = {
      stage,
      activator,
      beforePhase: state.phase,
      beforeRead: state.read,
    };
  };
  if (!source || state.phase === 'retired') return null;
  const operation = state.operation;
  const read = canRead ? state.read : undefined;
  const result = read?.state === 'ready' ? read : null;
  const observing =
    (state.phase === 'previewed' && !read) || state.phase === 'confirmed' || state.phase === 'confirmation_uncertain';
  const retryPreview = ['unavailable', 'preview_uncertain'].includes(state.phase);
  return (
    <section
      ref={focusRegion}
      tabIndex={-1}
      className="space-y-3 rounded-xl border p-4 [overflow-wrap:anywhere]"
      aria-labelledby={`${id}-heading`}
      aria-busy={busy}
    >
      <h3 id={`${id}-heading`} className="font-medium">
        {m.library_filtered_occurrence_remove_title()}
      </h3>
      <p className="flex flex-wrap items-baseline gap-x-3">
        {m.library_bulk_occurrence_remove_source({ title: source.title })}
        <CollectionAudience visibility={source.visibility} previewed={!!operation} />
      </p>
      <p className="text-sm text-muted-foreground">{m.library_filtered_occurrence_remove_scope()}</p>
      {operation ? (
        <>
          <p>{m.library_filtered_occurrence_remove_count({ count: operation.counts.targets })}</p>
          <OperationReference id={operation.id}>
            <p>
              {m.library_filtered_add_source()}{' '}
              <ResourceIdentifier label={m.library_filtered_add_source()} value={source.id} full />
            </p>
            <p>{m.collection_save_native_revision({ revision: operation.selectionSource!.revision })}</p>
            {operation.selectionSource?.filter && (
              <pre className="whitespace-pre-wrap break-all text-xs">{operation.selectionSource.filter}</pre>
            )}
          </OperationReference>
          {operation.counts.targets === 0 ? <p role="status">{m.library_filtered_occurrence_remove_empty()}</p> : null}
        </>
      ) : null}
      {state.phase === 'previewing' ? <p role="status">{m.library_filtered_occurrence_remove_preparing()}</p> : null}
      {state.phase === 'changed' ? <p role="alert">{m.library_bulk_collection_changed()}</p> : null}
      {state.phase === 'preparing' ? (
        <p role="status">{m.library_filtered_occurrence_remove_source_preparing()}</p>
      ) : null}
      {state.phase === 'unavailable' ? <p role="status">{m.library_filtered_occurrence_remove_unavailable()}</p> : null}
      {state.phase === 'refused' ? <p role="alert">{m.library_filtered_occurrence_remove_refused()}</p> : null}
      {state.phase === 'preview_uncertain' ? (
        <p role="status">{m.library_filtered_occurrence_remove_preview_uncertain()}</p>
      ) : null}
      {canPreview ? (
        <BulkPreviewUpdates
          retryAfterMs={state.retryAfterMs}
          phase={state.phase}
          busy={busy}
          update={() => void journey.preview(true)}
        />
      ) : null}
      {retryPreview ? (
        <Button
          className="ui-control-sm"
          type="button"
          variant="outline"
          size="sm"
          disabled={busy || !canPreview}
          onClick={(event) => {
            captureFocusIntent('preview', event.currentTarget);
            void journey.preview(true);
          }}
        >
          {m.library_filtered_occurrence_remove_retry_preview()}
        </Button>
      ) : null}
      {state.phase === 'previewed' && operation && operation.counts.targets > 0 ? (
        <Button
          className="ui-control-sm"
          type="button"
          variant="destructive"
          size="sm"
          disabled={busy || !canConfirm || !(Date.parse(operation.expiresAt) > Date.now())}
          onClick={(event) => {
            captureFocusIntent('confirm', event.currentTarget);
            void journey.confirm();
          }}
        >
          {m.library_filtered_occurrence_remove_confirm()}
        </Button>
      ) : null}
      {state.phase === 'confirming' ? <p role="status">{m.library_filtered_occurrence_remove_confirming()}</p> : null}
      {state.phase === 'confirmation_uncertain' ? (
        <>
          <p role="status">{m.library_filtered_occurrence_remove_confirmation_uncertain()}</p>
          <Button
            className="ui-control-sm"
            type="button"
            variant="outline"
            size="sm"
            disabled={busy || !canConfirm}
            onClick={(event) => {
              captureFocusIntent('confirm', event.currentTarget);
              void journey.confirm(true);
            }}
          >
            {m.library_filtered_occurrence_remove_retry_confirmation()}
          </Button>
        </>
      ) : null}
      {canRead && operation && observing && (!read || result) ? (
        <BulkResultUpdates
          operation={result?.operation ?? operation}
          observed={!!result}
          busy={busy}
          update={() => void journey.read(state.request?.cursor)}
        />
      ) : canRead && operation && !result ? (
        <Button
          className="ui-control-sm"
          type="button"
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={(event) => {
            captureFocusIntent('read', event.currentTarget);
            void journey.read(state.request?.cursor);
          }}
        >
          {m.library_filtered_occurrence_remove_read()}
        </Button>
      ) : null}
      {canRead && state.reading && !result ? (
        <p role="status">{m.library_filtered_occurrence_remove_reading()}</p>
      ) : null}
      {read && read.state !== 'ready' ? (
        <p role="status">{m.library_filtered_occurrence_remove_read_failed()}</p>
      ) : null}
      {result ? (
        <>
          <PreviewScope>
            <ol className="space-y-2" data-filtered-occurrence-remove-results>
              {result.page.outcomes.map((outcome) => (
                <OccurrenceRemovalResult key={outcome.ordinal} outcome={outcome} label={label(outcome)} />
              ))}
            </ol>
          </PreviewScope>
          <VisitedPageNavigation
            section={m.library_filtered_occurrence_remove_title()}
            busy={!!busy}
            {...cursorPageNavigation(state.pages ?? firstCursorPage(), result.page.next, (pages, trigger) => {
              captureFocusIntent('read', trigger);
              void journey.read(pages.at(-1)?.cursor);
            })}
          />
        </>
      ) : null}
    </section>
  );
}
