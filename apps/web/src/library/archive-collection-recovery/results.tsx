import { ImportBatchItem, ImportBatchList } from '../../features/import-review/batch-list';
import { localizeHref } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';
import type { MouseEvent } from 'react';
import type { EntityPickerSubject } from '@rezics/ui/entity-picker';
import { EvidenceDetails } from '../archive-progress-recovery/review';
import { actionClass } from '../private-export/controls';
import type { RecoveryOutcomesPage, RecoveryStatus } from './contract';
import type { ReceivingCollectionReadback } from './readback';
import { ArchiveReceivingCollection, type ReceivingCollectionActions } from './receiving';
import type { ReceivingReadWindow } from './receiving-window';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';

function stateText(state: string): string {
  switch (state) {
    case 'applied':
      return m.library_archive_recovery_effect_applied();
    case 'pending':
      return m.library_archive_recovery_effect_pending();
    case 'failed':
      return m.library_archive_recovery_effect_failed();
    case 'unresolved':
      return m.library_archive_recovery_effect_unresolved();
    case 'unsupported':
      return m.library_archive_recovery_effect_unsupported();
    case 'none':
      return m.library_archive_recovery_effect_not_applicable();
    default:
      return m.library_archive_present_unknown();
  }
}

function reasonText(reason: string | null): string | null {
  if (!reason) return null;
  switch (reason) {
    case 'missing_note':
      return m.library_archive_recovery_reason_missing_note();
    case 'order_unavailable':
      return m.library_archive_recovery_reason_order_unavailable();
    case 'subject_unresolved':
    case 'canonical_mapping_changed':
      return m.library_archive_recovery_reason_subject_unresolved();
    default:
      return m.library_archive_recovery_reason_other();
  }
}

function outcomeText(state: string): string {
  switch (state) {
    case 'applied':
      return m.library_archive_recovery_effect_applied();
    case 'partial':
      return m.library_archive_recovery_partial_title();
    case 'pending':
      return m.library_archive_recovery_effect_pending();
    case 'failed':
      return m.library_archive_recovery_effect_failed();
    case 'unresolved':
      return m.library_archive_recovery_effect_unresolved();
    case 'unsupported':
      return m.library_archive_recovery_effect_unsupported();
    case 'none':
      return m.library_archive_recovery_effect_not_applicable();
    default:
      return m.library_archive_present_unknown();
  }
}

function pinText(state: string): string {
  switch (state) {
    case 'applied':
      return m.library_archive_recovery_effect_applied();
    case 'pending':
      return m.library_archive_recovery_effect_pending();
    case 'unsupported':
      return m.library_archive_recovery_effect_unsupported();
    case 'none':
      return m.library_archive_recovery_effect_not_applicable();
    default:
      return m.library_archive_present_unknown();
  }
}

function OutcomeRow({
  item,
  index,
  title,
}: {
  item: RecoveryOutcomesPage['outcomes'][number];
  index: number;
  title: string | undefined;
}) {
  const reason = reasonText(item.outcomeReason);
  return (
    <ImportBatchItem
      title={
        <>
          {m.library_archive_recovery_occurrence_number({ occurrence: index + 1 })} ·{' '}
          {title || m.library_archive_present_title_unavailable()}
        </>
      }
    >
      <p className="text-sm font-medium">{outcomeText(item.outcome)}</p>
      <dl className="grid gap-1 text-sm sm:grid-cols-3">
        <div>
          <dt className="font-medium">{m.library_archive_recovery_add_label()}</dt>
          <dd>{stateText(item.addState)}</dd>
        </div>
        <div>
          <dt className="font-medium">{m.library_archive_recovery_note_label()}</dt>
          <dd>{stateText(item.noteState)}</dd>
        </div>
        <div>
          <dt className="font-medium">{m.library_archive_recovery_order_label()}</dt>
          <dd>{stateText(item.orderState)}</dd>
        </div>
      </dl>
      <p className="h-auto whitespace-pre-wrap [overflow-wrap:anywhere]">
        <span className="font-medium">
          {!item.notePresent
            ? m.library_archive_recovery_note_missing()
            : !item.noteValid
              ? m.library_archive_recovery_note_invalid()
              : item.sourceNoteState === 'cleared'
                ? m.library_archive_recovery_note_cleared()
                : item.sourceNoteState === 'empty'
                  ? m.library_archive_recovery_note_empty()
                  : m.library_archive_recovery_note_value()}
          :{' '}
        </span>
        {item.note}
      </p>
      {reason ? <p className="text-sm text-muted-foreground">{reason}</p> : null}
      <EvidenceDetails value={item} />
    </ImportBatchItem>
  );
}

export function ArchiveRecoveryUnknown({ busy, onRetry }: { busy: boolean; onRetry: () => void }) {
  return (
    <section className="space-y-3 rounded-lg border p-4" aria-label={m.library_archive_present_unknown()}>
      <p role="status">{m.library_archive_recovery_uncertain()}</p>
      <Button type="button" variant="outline" className={actionClass} disabled={busy} onClick={onRetry}>
        {m.library_archive_recovery_retry_original()}
      </Button>
    </section>
  );
}

export function ArchiveRecoveryConflict({
  onRefresh,
  busy,
  showRefreshAction = true,
}: {
  onRefresh: () => void;
  busy: boolean;
  showRefreshAction?: boolean;
}) {
  return (
    <section className="grid gap-4 rounded-xl border p-4" data-recovery-state="conflict">
      <h2 className="text-lg font-semibold">{m.library_archive_recovery_conflict_title()}</h2>
      <p role="status">{m.library_archive_recovery_conflict_help()}</p>
      {showRefreshAction ? (
        <Button variant="outline" className={actionClass} type="button" disabled={busy} onClick={onRefresh}>
          {m.library_archive_recovery_refresh()}
        </Button>
      ) : null}
    </section>
  );
}

function presentationOutcomeText(presentation: RecoveryStatus['presentation']): string {
  switch (presentation.state) {
    case 'mixed':
      return m.library_archive_recovery_presentation_mixed();
    case 'adopted':
      return m.library_archive_recovery_presentation_adopted();
    case 'unsupported_or_stale':
      return m.library_archive_recovery_presentation_stale();
    case 'unattempted':
      return m.library_archive_recovery_presentation_unattempted();
  }
}

function PresentationOutcome({ presentation }: { presentation: RecoveryStatus['presentation'] }) {
  return (
    <section
      className="grid min-w-0 gap-3 rounded-xl border p-4"
      aria-labelledby="recovery-presentation-result-title"
      data-recovery-presentation={presentation.state}
    >
      <h3 id="recovery-presentation-result-title" className="font-semibold">
        {m.library_archive_recovery_presentation_result()}
      </h3>
      <p role="status">{presentationOutcomeText(presentation)}</p>
      {presentation.state === 'unsupported_or_stale' ? (
        <p className="text-sm">{m.library_archive_recovery_presentation_stale_help()}</p>
      ) : null}
      <p className="text-sm text-muted-foreground">{m.library_archive_recovery_presentation_partial_scope()}</p>
      <EvidenceDetails value={presentation} title={m.library_archive_progress_exact()} />
    </section>
  );
}

export function ArchiveRecoveryResults({
  status,
  page,
  receiving,
  busy,
  canPrevious,
  onRead,
  onFirst,
  onPrevious,
  onNext,
  receivingWindow,
  receivingBusy,
  receivingActions,
  targets,
  sourceTitle,
  showReadAction = true,
}: {
  status: RecoveryStatus;
  targets?: ReadonlyMap<string, EntityPickerSubject>;
  sourceTitle?: string | null;
  page: RecoveryOutcomesPage | null;
  receiving: ReceivingCollectionReadback | null;
  busy: boolean;
  canPrevious: boolean;
  onRead: () => void;
  onFirst: (event: MouseEvent<HTMLButtonElement>) => void;
  onPrevious: (event: MouseEvent<HTMLButtonElement>) => void;
  onNext: (cursor: string, event: MouseEvent<HTMLButtonElement>) => void;
  receivingWindow: ReceivingReadWindow;
  receivingBusy: boolean;
  receivingActions: ReceivingCollectionActions;
  showReadAction?: boolean;
}) {
  const collectionId = status.collectionId;
  const state = status.state;
  const titles = new Map<string, string>([...(targets?.values() ?? [])].map((target) => [target.id, target.title]));
  const targetTitle = (id: string | null) => (id ? titles.get(id) : undefined);
  const heading =
    state === 'complete'
      ? m.library_archive_recovery_complete_title()
      : state === 'partial'
        ? m.library_archive_recovery_partial_title()
        : state === 'cancelled'
          ? m.library_archive_recovery_cancelled_title()
          : state === 'expired'
            ? m.library_archive_recovery_expired_title()
            : m.library_archive_recovery_result_title();
  return (
    <section className="grid gap-4" data-recovery-state={state} aria-labelledby="recovery-results-title">
      <div className="grid gap-3 rounded-xl border p-4 sm:p-6">
        <h2 id="recovery-results-title" tabIndex={-1} className="text-lg font-semibold">
          {heading}
        </h2>
        {sourceTitle ? <p className="font-medium">{sourceTitle}</p> : null}
        <p role="status">
          {state === 'complete'
            ? m.library_archive_recovery_complete_help()
            : state === 'partial'
              ? m.library_archive_recovery_partial_help()
              : state === 'cancelled'
                ? m.library_archive_recovery_cancelled_help()
                : state === 'expired'
                  ? m.library_archive_recovery_expired_help()
                  : state === 'applying'
                    ? m.library_archive_recovery_applying_help()
                    : m.library_archive_recovery_result_help()}
        </p>
        <PresentationOutcome presentation={status.presentation} />
        {collectionId ? (
          <a
            className={buttonVariants({ variant: 'link', className: 'w-fit' })}
            href={localizeHref(`/collections/${collectionId}`)}
          >
            {m.library_archive_recovery_open_collection()}
          </a>
        ) : null}
        <p className="text-sm text-muted-foreground">{m.library_archive_recovery_evidence_independence()}</p>
        {status.pin.state === 'unsupported' ? (
          <p>{m.library_archive_recovery_pin_unsupported()}</p>
        ) : (
          <p>{m.library_archive_recovery_pin_state({ state: pinText(status.pin.state) })}</p>
        )}
      </div>
      {state === 'applying' ? <p role="status">{m.library_archive_recovery_continue_apply_help()}</p> : null}
      <section
        className="grid gap-4 rounded-xl border p-4 sm:p-6"
        aria-label={m.library_archive_recovery_evidence_independence()}
      >
        <div className="flex flex-wrap gap-2">
          {showReadAction ? (
            <Button variant="outline" className={actionClass} type="button" disabled={busy} onClick={onRead}>
              {m.library_archive_recovery_read_outcomes()}
            </Button>
          ) : null}
          {page ? (
            <Button variant="outline" className={actionClass} type="button" disabled={busy} onClick={onFirst}>
              {m.library_archive_recovery_first_page()}
            </Button>
          ) : null}
          {canPrevious ? (
            <Button variant="outline" className={actionClass} type="button" disabled={busy} onClick={onPrevious}>
              {m.library_window_previous()}
            </Button>
          ) : null}
          {page?.next ? (
            <Button
              variant="outline"
              className={actionClass}
              type="button"
              disabled={busy}
              onClick={(event) => onNext(page.next!, event)}
            >
              {m.library_archive_recovery_next_results()}
            </Button>
          ) : null}
        </div>
        <EvidenceDetails value={status} />
        {page?.outcomes.length ? (
          <ImportBatchList ordered>
            {page.outcomes.map((item, index) => (
              <OutcomeRow
                key={item.sourceOccurrenceId}
                item={item}
                index={index}
                title={targetTitle(item.targetSubjectId)}
              />
            ))}
          </ImportBatchList>
        ) : page ? (
          <p role="status" className="rounded-lg border p-4">
            {m.library_archive_recovery_no_outcomes()}
          </p>
        ) : null}
      </section>
      {collectionId ? (
        <ArchiveReceivingCollection
          page={receiving}
          window={receivingWindow}
          busy={receivingBusy}
          {...(targets === undefined ? {} : { targets })}
          {...receivingActions}
        />
      ) : null}
    </section>
  );
}
