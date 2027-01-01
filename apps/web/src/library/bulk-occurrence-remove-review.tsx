import { BulkResultUpdates } from './bulk-updates';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { cursorPageNavigation, firstCursorPage } from '../search/visited-pages';
import { PreviewScope } from '../threads/subject-boards/preview-scope';
import { CollectionAudience } from './bulk-collection-audience';
import { OperationReference } from './bulk-operation-presentation';
import { OutcomeTitle } from './bulk-operation-item';
import { LibraryDisclosureSummary } from './disclosure-summary';
import { IdentifierDetail, ResourceIdentifier } from '../resource-identifier';
import type { CollectionMember } from './reads';
import { memberTitle } from './collections/collection-resource';
import { resourceKindLabel } from '../shell/resource-href';
import { m } from '../paraglide/messages.js';
import { Button } from '@rezics/ui/shadcn/button';
import {
  bulkOccurrenceRemoveResultKind,
  type BulkOccurrenceRemoveCapture,
  type BulkOccurrenceRemoveJourneyState,
} from './bulk-occurrence-remove';
import type { BulkUndoOutcome } from './bulk-operation-undo-evidence';

/** Selection presentation only; the native operation journey owns preview and confirmation controls. */
export function BulkOccurrenceRemoveReview({
  capture,
  members = [],
}: {
  capture: BulkOccurrenceRemoveCapture;
  members?: readonly CollectionMember[];
}) {
  const rows = new Map(members.map((item, index) => [item.id, { item, position: index + 1 }]));
  const peers = capture.targets.map((item) => item.memberId);

  return (
    <section aria-label={m.library_bulk_occurrence_remove_review()} className="space-y-3 rounded-xl border p-3">
      <h2 className="font-semibold">{m.library_bulk_occurrence_remove_review()}</h2>
      <p>{m.library_bulk_occurrence_remove_source({ title: capture.source.title })}</p>
      <p>{m.library_bulk_occurrence_remove_selection({ count: capture.targets.length })}</p>
      <ol className="space-y-2">
        {capture.targets.map(({ memberId, target }) => {
          const row = rows.get(memberId);
          return (
            <li key={memberId} className="text-sm wrap-anywhere">
              {row ? (
                m.library_member_occurrence({ title: memberTitle(row.item), position: row.position })
              ) : (
                <>
                  {resourceKindLabel(target)}{' '}
                  <ResourceIdentifier value={memberId} peers={peers} label={m.bulk_operation_member()} />
                </>
              )}
              {row?.item.note && <p className="whitespace-pre-wrap text-muted-foreground">{row.item.note}</p>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export function OccurrenceRemovalResult({ outcome, label }: { outcome: BulkUndoOutcome; label: string }) {
  const { memberId, subjectId, memberDeletion } = outcome;
  const name = (
    <>
      <OutcomeTitle outcome={outcome} /> · {label}
    </>
  );
  const deadline = memberDeletion && (
    <p className="text-sm text-muted-foreground">
      {m.library_filtered_entry_remove_deadline()}{' '}
      <time dateTime={memberDeletion.purgeAfter}>{memberDeletion.purgeAfter}</time>
    </p>
  );
  return (
    <li className="min-w-0 text-sm wrap-anywhere">
      {memberId || subjectId || memberDeletion ? (
        <details>
          <LibraryDisclosureSummary>{name}</LibraryDisclosureSummary>
          <dl className="grid min-w-0 gap-3 pb-2 ps-4 sm:grid-cols-2">
            {memberId && <IdentifierDetail label={m.bulk_operation_member()} value={memberId} />}
            {subjectId && <IdentifierDetail label={m.draft_preview_subject_id()} value={subjectId} />}
            {memberDeletion && (
              <div className="min-w-0">
                <dt className="text-muted-foreground">{m.library_filtered_occurrence_remove_receipt()}</dt>
                <dd>
                  <ResourceIdentifier
                    value={memberDeletion.deletionId}
                    label={m.library_filtered_occurrence_remove_receipt()}
                    full
                  />
                  <p>{m.library_collection_metadata_history_revision({ revision: memberDeletion.revision })}</p>
                  {outcome.state !== 'applied' && deadline}
                </dd>
              </div>
            )}
          </dl>
        </details>
      ) : (
        name
      )}
      {outcome.state === 'applied' && deadline}
    </li>
  );
}

function resultLabel(outcome: BulkUndoOutcome) {
  switch (bulkOccurrenceRemoveResultKind(outcome)) {
    case 'removed':
      return m.library_bulk_occurrence_remove_result_removed();
    case 'changed':
      return m.library_bulk_occurrence_remove_result_changed();
    case 'missing':
      return m.library_bulk_occurrence_remove_result_missing();
    case 'skipped':
      return m.library_bulk_occurrence_remove_result_skipped();
    case 'failed':
      return m.library_bulk_occurrence_remove_result_failed();
    case 'pending':
      return m.library_bulk_occurrence_remove_result_pending();
  }
}

type JourneyProps = {
  state: BulkOccurrenceRemoveJourneyState;
  source?: BulkOccurrenceRemoveCapture['source'];
  canPreview: boolean;
  canConfirm: boolean;
  canRead: boolean;
  onPreview: () => void;
  onRetryPreview: () => void;
  onConfirm: () => void;
  onRetryConfirm: () => void;
  onRead: () => void;
  onReadMore: (cursor: string) => void;
};

/** The native preview and stored outcomes stay with the Collection selection that created them. */
export function BulkOccurrenceRemoveJourneyControls({
  state,
  source,
  canPreview,
  canConfirm,
  canRead,
  onPreview,
  onRetryPreview,
  onConfirm,
  onRetryConfirm,
  onRead,
  onReadMore,
}: JourneyProps) {
  const busy = state.phase === 'previewing' || state.phase === 'confirming' || state.reading === true;
  const read = canRead ? state.read : undefined;
  const operation = read?.state === 'ready' ? read.operation : state.operation;
  const outcomes = read?.state === 'ready' ? read.page.outcomes : [];
  const next = read?.state === 'ready' ? read.page.next : null;
  const readFailure = read && read.state !== 'ready';
  const cursor = state.request?.cursor;
  const recheck = cursor ? () => onReadMore(cursor) : onRead;
  return (
    <section className="space-y-3" aria-live="polite" data-bulk-occurrence-remove-operation>
      <CollectionAudience
        visibility={operation ? operation.destinationVisibility : source?.visibility}
        previewed={!!operation}
      />
      {state.phase === 'changed' ? <p role="alert">{m.library_bulk_collection_changed()}</p> : null}
      {state.phase === 'review' ? (
        <Button
          className="ui-control"
          type="button"
          variant="outline"
          disabled={!canPreview || busy}
          onClick={onPreview}
        >
          {m.library_bulk_occurrence_remove_preview()}
        </Button>
      ) : null}
      {state.phase === 'previewing' ? <p role="status">{m.library_bulk_occurrence_remove_previewing()}</p> : null}
      {state.phase === 'preview_uncertain' ? (
        <div className="space-y-2">
          <p role="status">{m.library_bulk_occurrence_remove_preview_uncertain()}</p>
          <Button
            className="ui-control"
            type="button"
            variant="outline"
            disabled={!canPreview || busy}
            onClick={onRetryPreview}
          >
            {m.library_bulk_occurrence_remove_retry_preview()}
          </Button>
        </div>
      ) : null}
      {state.phase === 'previewed' ? (
        <div className="space-y-2">
          <p role="status">{m.library_bulk_occurrence_remove_preview_ready()}</p>
          <Button
            className="ui-control"
            type="button"
            variant="destructive"
            disabled={!canConfirm || busy}
            onClick={onConfirm}
          >
            {m.library_bulk_occurrence_remove_confirm()}
          </Button>
        </div>
      ) : null}
      {state.phase === 'confirming' ? <p role="status">{m.library_bulk_occurrence_remove_confirming()}</p> : null}
      {state.phase === 'confirmation_uncertain' ? (
        <div className="space-y-2">
          <p role="status">{m.library_bulk_occurrence_remove_confirmation_uncertain()}</p>
          <Button
            className="ui-control"
            type="button"
            variant="outline"
            disabled={!canConfirm || busy}
            onClick={onRetryConfirm}
          >
            {m.library_bulk_occurrence_remove_retry_confirmation()}
          </Button>
        </div>
      ) : null}
      {canRead && state.reading && !read ? (
        <p role="status">{m.library_bulk_occurrence_remove_reading_results()}</p>
      ) : null}
      {readFailure ? (
        <div className="space-y-2">
          <p role="status">{m.library_bulk_occurrence_remove_read_error()}</p>
          <Button className="ui-control" type="button" variant="outline" disabled={busy} onClick={recheck}>
            {m.library_bulk_occurrence_remove_read_results()}
          </Button>
        </div>
      ) : null}
      {operation ? (
        <>
          <p>{m.library_filtered_occurrence_remove_count({ count: operation.counts.targets })}</p>
          <OperationReference id={operation.id} />
        </>
      ) : null}
      {canRead &&
      operation &&
      !readFailure &&
      (state.phase === 'confirmed' || state.phase === 'confirmation_uncertain') ? (
        <BulkResultUpdates operation={operation} observed={!!read} busy={busy} update={recheck} />
      ) : null}
      {read?.state === 'ready' ? (
        <>
          <PreviewScope>
            <ol className="space-y-2" data-bulk-occurrence-remove-results>
              {outcomes.map((outcome) => (
                <OccurrenceRemovalResult key={outcome.ordinal} outcome={outcome} label={resultLabel(outcome)} />
              ))}
            </ol>
          </PreviewScope>
          {outcomes.length === 0 ? <p>{m.library_bulk_recovery_empty()}</p> : null}
          <VisitedPageNavigation
            section={m.library_bulk_occurrence_remove_read_results()}
            busy={busy}
            {...cursorPageNavigation(state.pages ?? firstCursorPage(), next, (pages) => {
              const cursor = pages.at(-1)?.cursor;
              if (cursor) onReadMore(cursor);
              else onRead();
            })}
          />
          <Button className="ui-control" type="button" variant="outline" disabled={busy} onClick={onRead}>
            {m.library_bulk_occurrence_remove_read_results()}
          </Button>
        </>
      ) : null}
    </section>
  );
}
