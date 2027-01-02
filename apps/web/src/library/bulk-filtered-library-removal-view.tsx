import { BulkPreviewUpdates, BulkResultUpdates } from './bulk-updates';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { cursorPageNavigation, firstCursorPage } from '../search/visited-pages';
import { PreviewScope } from '../threads/subject-boards/preview-scope';
import { OutcomeTitle } from './bulk-operation-item';
import { OperationReference } from './bulk-operation-presentation';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useRouter } from '@tanstack/react-router';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { NativeCheckbox } from '@rezics/ui/native-checkbox';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { useCollectionOwnerCurrent } from './collections/collection-owner-current';
import { bulkOperationUndoHref } from './bulk-operation-undo';
import { filteredRemovalTransport } from './bulk-filtered-library-removal-server';
import {
  FilteredLibraryRemoval,
  filteredRemovalRequest,
  type FilteredRemovalSource,
} from './bulk-filtered-library-removal';
import type { BulkUndoOutcome } from './bulk-operation-undo-evidence';

type Props = { source: FilteredRemovalSource; boundary: string; eligible: boolean; isCurrent?: () => boolean };
type FocusStage = 'preview' | 'confirm' | 'read';
type FocusIntent = {
  stage: FocusStage;
  activator: HTMLElement | null;
  beforePhase: string | null;
  beforePage: unknown;
  beforeReadFailure: unknown;
};
type FocusTarget = { current: HTMLElement | null };
export function FilteredLibraryRemovalControl(props: Props) {
  const address = JSON.stringify([getLocale(), props.source, props.boundary]);
  return <FilteredRemovalLifetime key={address} {...props} address={address} />;
}
function FilteredRemovalLifetime({ source, eligible, address, isCurrent = () => true }: Props & { address: string }) {
  const owner = useCollectionOwnerCurrent(address);
  const router = useRouter({ warn: false });
  const [captureFailed, setCaptureFailed] = useState(false);
  const latest = useRef({ owner, eligible, isCurrent });
  latest.current = { owner, eligible, isCurrent };
  const journey = useRef<FilteredLibraryRemoval | null>(null);
  const [, redraw] = useState(0);
  const mounted = useRef(false);
  const focusTarget = useRef<HTMLElement | null>(null);
  const focusIntent = useRef<FocusIntent | null>(null);
  useEffect(() => {
    mounted.current = true;
    const stop = router?.subscribe('onBeforeNavigate', () => {
      mounted.current = false;
      focusIntent.current = null;
      journey.current?.retire();
      redraw((value) => value + 1);
    });
    return () => {
      mounted.current = false;
      focusIntent.current = null;
      journey.current?.retire();
      stop?.();
    };
  }, [router]);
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
    const state = journey.current?.state;
    if (!pending || !state) return;
    if (!mounted.current || state.phase === 'retired') {
      focusIntent.current = null;
      return;
    }
    if (!latest.current.owner.isCurrent() || !latest.current.isCurrent()) {
      focusIntent.current = null;
      return;
    }
    const changed =
      pending.stage === 'read'
        ? !state.reading && (state.page !== pending.beforePage || state.readFailure !== pending.beforeReadFailure)
        : pending.stage === 'confirm'
          ? state.phase !== pending.beforePhase &&
            ['confirming', 'confirmation_uncertain', 'confirmed'].includes(state.phase)
          : state.phase !== pending.beforePhase;
    if (!changed) return;
    const target = focusTarget.current;
    if (!target?.isConnected) return;
    focusIntent.current = null;
    target.focus();
  });
  const captureFocusIntent = (stage: FocusStage, activator: HTMLElement | null) => {
    const state = journey.current?.state;
    focusIntent.current = {
      stage,
      activator,
      beforePhase: state?.phase ?? null,
      beforePage: state?.page,
      beforeReadFailure: state?.readFailure,
    };
  };
  const admitted = (kind: 'preview' | 'confirm' | 'read', origin = latest.current) => {
    if (!origin.isCurrent()) return false;
    if (kind === 'read')
      return (
        origin.owner.operationCurrent('library_operation.get') &&
        origin.owner.operationCurrent('library_operation.outcomes')
      );
    return (
      origin.owner.operationCurrent('library_entry.delete', true) &&
      origin.owner.operationCurrent(
        kind === 'preview' ? 'library_operation.preview' : 'library_operation.confirm',
        true,
      )
    );
  };
  const start = (activator: HTMLElement | null) => {
    if (!mounted.current || !latest.current.eligible || !owner.subject || !admitted('preview') || journey.current)
      return;
    try {
      const intent = new FilteredLibraryRemoval(
        filteredRemovalRequest(source),
        owner.subject,
        getLocale(),
        { 'x-csrf-token': owner.csrfToken },
        filteredRemovalTransport,
        {
          context: () => mounted.current && owner.isOwnerCurrent(),
          allowed: (kind) => admitted(kind),
          capture: (kind) => {
            const origin = latest.current;
            return () => admitted(kind, origin);
          },
        },
        () => {
          if (mounted.current) redraw((value) => value + 1);
        },
      );
      captureFocusIntent('preview', activator);
      journey.current = intent;
      void intent.preview();
    } catch {
      focusIntent.current = null;
      setCaptureFailed(true);
    }
  };
  if (!owner.isCurrent() || !isCurrent()) return null;
  if (!journey.current && !owner.operationCurrent('library_entry.delete')) return null;
  return (
    <div className="space-y-3">
      {captureFailed ? <p role="alert">{m.library_filtered_entry_remove_unavailable()}</p> : null}
      {!journey.current ? (
        <Button
          className="ui-control-sm"
          type="button"
          variant="outline"
          size="sm"
          disabled={!eligible || !admitted('preview')}
          onClick={(event) => start(event.currentTarget)}
        >
          {m.library_filtered_entry_remove_action()}
        </Button>
      ) : (
        <FilteredLibraryRemovalReview
          journey={journey.current}
          focusTarget={focusTarget}
          onFocusIntent={captureFocusIntent}
          canWrite={admitted(
            journey.current.state.phase === 'review' || journey.current.state.phase === 'confirmation_uncertain'
              ? 'confirm'
              : 'preview',
          )}
          canRead={admitted('read')}
        />
      )}
    </div>
  );
}

function outcomeLabel(outcome: BulkUndoOutcome) {
  if (outcome.state === 'applied') return m.library_filtered_entry_remove_removed();
  if (outcome.state === 'no_effect' && outcome.reason === 'missing_target')
    return m.library_filtered_entry_remove_missing();
  if (outcome.state === 'conflict') return m.library_filtered_entry_remove_changed();
  if (outcome.state === 'pending' || outcome.state === 'reconciling') return m.library_filtered_entry_remove_pending();
  if (outcome.state === 'denied' || outcome.state === 'cancelled') return m.library_filtered_entry_remove_skipped();
  return m.library_filtered_entry_remove_failed();
}
export function FilteredLibraryRemovalReview({
  journey,
  canWrite,
  canRead,
  focusTarget,
  onFocusIntent,
}: {
  journey: FilteredLibraryRemoval;
  canWrite: boolean;
  canRead: boolean;
  focusTarget: FocusTarget;
  onFocusIntent: (stage: FocusStage, activator: HTMLElement | null) => void;
}) {
  const id = useId();
  const [acknowledged, setAcknowledged] = useState(false);
  const { phase, operation, reading, readFailure } = journey.state;
  const page = canRead ? journey.state.page : undefined;
  const observing = (phase === 'review' && !page) || phase === 'running' || phase === 'confirmation_uncertain';
  const progress = (canRead && journey.state.observedOperation) || operation;
  const retryPreview = ['preview_uncertain', 'unavailable', 'refused'].includes(phase);
  if (phase === 'retired') return null;
  return (
    <section
      ref={focusTarget}
      tabIndex={-1}
      className="space-y-3 rounded-lg border border-border p-4 text-sm [overflow-wrap:anywhere]"
      aria-labelledby={`${id}-heading`}
      aria-busy={journey.busy}
      aria-live="polite"
    >
      <h3 id={`${id}-heading`} className="font-semibold">
        {m.library_filtered_entry_remove_action()}
      </h3>
      <p>{m.library_filtered_entry_remove_scope()}</p>
      <p>{m.library_filtered_entry_remove_bounds()}</p>
      {['capturing', 'previewing'].includes(phase) ? (
        <p role="status">{m.library_filtered_entry_remove_previewing()}</p>
      ) : null}
      {retryPreview || phase === 'preparing' || phase === 'unsupported' ? (
        <p role="status">
          {phase === 'preparing'
            ? m.library_filtered_entry_remove_preparing()
            : phase === 'unsupported'
              ? m.library_filtered_entry_remove_unsupported()
              : phase === 'preview_uncertain'
                ? m.library_filtered_entry_remove_preview_uncertain()
                : m.library_filtered_entry_remove_unavailable()}
        </p>
      ) : null}
      {canWrite ? (
        <BulkPreviewUpdates
          retryAfterMs={journey.state.retryAfterMs}
          phase={phase}
          busy={journey.busy}
          update={() => void journey.preview()}
        />
      ) : null}
      {retryPreview ? (
        <Button
          className="ui-control-sm"
          type="button"
          variant="outline"
          size="sm"
          disabled={!canWrite || journey.busy}
          onClick={(event) => {
            onFocusIntent('preview', event.currentTarget);
            void journey.preview();
          }}
        >
          {m.library_filtered_entry_remove_retry_preview()}
        </Button>
      ) : null}
      {operation ? (
        <>
          <p>{m.library_filtered_entry_remove_count({ count: operation.counts.targets })}</p>
          <OperationReference id={operation.id} />
          <p>{m.library_filtered_entry_remove_phase({ phase: phaseLabel(progress!.phase) })}</p>
          <p>
            {m.library_filtered_entry_remove_progress({
              removed: progress!.counts.applied,
              skipped:
                progress!.counts.no_effect +
                progress!.counts.conflict +
                progress!.counts.denied +
                progress!.counts.cancelled,
              failed: progress!.counts.failed,
              pending: progress!.counts.pending + progress!.counts.reconciling,
            })}
          </p>
          {phase === 'review' ? (
            <>
              <label className="flex items-center gap-3">
                <NativeCheckbox checked={acknowledged} onChange={(event) => setAcknowledged(event.target.checked)} />
                {m.library_filtered_entry_remove_acknowledge()}
              </label>
              <Button
                className="ui-control-sm"
                type="button"
                variant="destructive"
                size="sm"
                disabled={!canWrite || !acknowledged || journey.busy}
                onClick={(event) => {
                  if (acknowledged) {
                    onFocusIntent('confirm', event.currentTarget);
                    void journey.confirm();
                  }
                }}
              >
                {m.library_filtered_entry_remove_confirm({ count: operation.counts.targets })}
              </Button>
            </>
          ) : null}
          {phase === 'confirming' ? <p role="status">{m.library_filtered_entry_remove_confirming()}</p> : null}
          {phase === 'confirmation_uncertain' ? (
            <>
              <p role="status">{m.library_filtered_entry_remove_confirmation_uncertain()}</p>
              <Button
                className="ui-control-sm"
                type="button"
                variant="outline"
                size="sm"
                disabled={!canWrite || journey.busy}
                onClick={(event) => {
                  onFocusIntent('confirm', event.currentTarget);
                  void journey.confirm(true);
                }}
              >
                {m.library_filtered_entry_remove_retry_confirmation()}
              </Button>
            </>
          ) : null}
          {canRead && observing && !readFailure ? (
            <BulkResultUpdates
              operation={progress!}
              observed={!!page}
              busy={journey.busy}
              update={() => void journey.read(journey.state.request?.cursor)}
            />
          ) : !page || readFailure ? (
            <Button
              className="ui-control-sm"
              type="button"
              variant="outline"
              size="sm"
              disabled={!canRead || journey.busy}
              onClick={(event) => {
                onFocusIntent('read', event.currentTarget);
                void journey.read(journey.state.request?.cursor);
              }}
            >
              {m.library_filtered_entry_remove_read()}
            </Button>
          ) : null}
          {reading && !page ? <p role="status">{m.library_filtered_entry_remove_reading()}</p> : null}
          {readFailure ? <p role="status">{m.library_filtered_entry_remove_read_failure()}</p> : null}
          {page ? (
            <>
              {page.outcomes.length === 0 ? <p>{m.library_filtered_entry_remove_empty_page()}</p> : null}
              <PreviewScope>
                <ul className="space-y-2">
                  {page.outcomes.map((outcome) => (
                    <li key={outcome.ordinal} className="break-all">
                      <OutcomeTitle outcome={outcome} />
                      {' · '}
                      {outcomeLabel(outcome)}
                      {outcome.deletion ? (
                        <p>
                          {m.library_filtered_entry_remove_deadline()}{' '}
                          <time dateTime={outcome.deletion.restoreUntil}>{outcome.deletion.restoreUntil}</time>
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </PreviewScope>
              <VisitedPageNavigation
                section={m.library_filtered_entry_remove_action()}
                busy={!canRead || journey.busy}
                {...cursorPageNavigation(journey.state.pages ?? firstCursorPage(), page.next, (pages, trigger) => {
                  onFocusIntent('read', trigger);
                  void journey.read(pages.at(-1)?.cursor);
                })}
              />
            </>
          ) : null}
          <a
            className={buttonVariants({ variant: 'link', size: 'sm', className: 'ui-control-sm' })}
            href={bulkOperationUndoHref(journey.locale, operation.id)}
          >
            {m.library_filtered_entry_remove_restore()}
          </a>
        </>
      ) : null}
    </section>
  );
}

function phaseLabel(phase: string) {
  switch (phase) {
    case 'preview':
      return m.library_bulk_recovery_phase_preview();
    case 'queued':
      return m.library_bulk_recovery_phase_queued();
    case 'discovering':
      return m.library_bulk_recovery_phase_discovering();
    case 'expanding':
      return m.library_bulk_recovery_phase_expanding();
    case 'applying':
      return m.library_bulk_recovery_phase_applying();
    case 'reconciling':
      return m.library_bulk_recovery_phase_reconciling();
    case 'completed':
      return m.library_bulk_recovery_phase_completed();
    case 'completed_with_errors':
      return m.library_bulk_recovery_phase_completed_with_errors();
    case 'cancelled':
      return m.library_bulk_recovery_phase_cancelled();
    case 'stopped':
      return m.library_bulk_recovery_phase_stopped();
    case 'expired':
      return m.library_bulk_recovery_phase_expired();
    default:
      return m.library_filtered_entry_remove_pending();
  }
}
