import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { usePreviews } from '../threads/subject-boards/preview-scope';
import { IdentifierDetail } from '../resource-identifier';
import { resourceKindLabel } from '../shell/resource-href';
import { m } from '../paraglide/messages.js';
import type { LibraryBulkOutcome } from './bulk-operation-recovery';

type OutcomeState = LibraryBulkOutcome['state'];

export const stateLabels: Record<OutcomeState, () => string> = {
  failed: m.library_bulk_recovery_outcome_failed,
  denied: m.library_bulk_status_denied,
  conflict: m.library_bulk_status_conflict,
  pending: m.library_bulk_recovery_outcome_unattempted,
  reconciling: m.library_bulk_recovery_outcome_running,
  cancelled: m.library_bulk_status_cancelled,
  no_effect: m.library_bulk_status_no_change,
  applied: m.library_bulk_recovery_outcome_success,
};

export function isIssue({ state }: LibraryBulkOutcome) {
  return state === 'failed' || state === 'denied' || state === 'conflict';
}

function reasonLabel(outcome: LibraryBulkOutcome) {
  switch (outcome.reason) {
    case 'revision_mismatch':
    case 'incarnation_mismatch':
      return m.library_bulk_recovery_reason_changed();
    case 'missing_target':
      return m.library_bulk_recovery_reason_missing();
    case 'authority_lost':
    case 'target_denied':
      return m.library_filtered_add_authority();
    case 'collection_full':
      return m.library_filtered_add_full();
    case 'invalid_subject':
      return m.library_bulk_recovery_reason_invalid();
    case 'dependency_unavailable':
      return m.library_bulk_recovery_reason_dependency();
    case 'deadline':
    case 'execution_expired':
      return m.library_bulk_recovery_reason_timeout();
    case 'cancel_requested':
      return outcome.state === 'cancelled' ? null : m.bulk_operation_cancelled();
    case 'evidence_missing':
      return m.library_bulk_recovery_reason_evidence();
    default:
      return !outcome.reason && isIssue(outcome) ? m.rwmultiresult_no_reason() : null;
  }
}

export function itemLabel(ordinal: string) {
  // The native position is a decimal string and survives page changes and filtering.
  const number = /^\d+$/.test(ordinal) ? String(BigInt(ordinal) + 1n) : ordinal;
  return m.library_archive_present_item({ number });
}

/** Names are current authorized previews, independent of the operation's persisted identity and state. */
export function OutcomeTitle({
  outcome,
}: {
  outcome: { ordinal: string | number; subjectId?: string | null | undefined; state: string };
}) {
  const id = outcome.state === 'denied' ? undefined : outcome.subjectId;
  const preview = usePreviews(id ? [id] : []);
  const name = id && preview.get(id)?.title;
  return (
    <>
      {name && (
        <>
          <bdi className="font-medium wrap-anywhere">{name}</bdi> ·{' '}
        </>
      )}
      {itemLabel(String(outcome.ordinal))}
    </>
  );
}

export function OperationItem({
  outcome,
  labelId,
  appliedLabel,
  noEffectLabel,
  title,
}: {
  outcome: LibraryBulkOutcome;
  labelId?: string;
  appliedLabel?: string;
  noEffectLabel?: string;
  title?: React.ReactNode;
}) {
  const reason = reasonLabel(outcome);
  return (
    <details className="min-w-0 text-sm">
      <NativeDisclosureSummary className="ui-control py-3" id={labelId}>
        <span className="inline-flex min-w-0 flex-1 items-baseline gap-3 align-top">
          <span className={'w-2/5 shrink-0 font-medium tabular-nums wrap-anywhere'}>
            {title ?? <OutcomeTitle outcome={outcome} />}
          </span>
          <span className="flex min-w-0 flex-col items-baseline gap-x-3 sm:flex-row sm:flex-wrap">
            <span className={isIssue(outcome) ? 'font-semibold text-destructive' : 'font-medium'}>
              {outcome.state === 'applied' && appliedLabel
                ? appliedLabel
                : outcome.state === 'no_effect' && noEffectLabel
                  ? noEffectLabel
                  : stateLabels[outcome.state]()}
            </span>
            {reason && <span className="text-muted-foreground">{reason}</span>}
          </span>
        </span>
      </NativeDisclosureSummary>
      <div className="space-y-1 pb-3 pl-4 text-muted-foreground">
        <dl className="grid min-w-0 gap-2 sm:grid-cols-2">
          <IdentifierDetail
            label={outcome.subjectId ? m.draft_preview_subject_id() : resourceKindLabel(outcome.target)}
            value={outcome.target.id}
          />
          {outcome.memberId && <IdentifierDetail label={m.bulk_operation_member()} value={outcome.memberId} />}
        </dl>
        <p>
          <code>ordinal={outcome.ordinal}</code> · <code>{outcome.state}</code>
          {outcome.reason && (
            <>
              {' '}
              · <code>{outcome.reason}</code>
            </>
          )}
        </p>
      </div>
    </details>
  );
}
