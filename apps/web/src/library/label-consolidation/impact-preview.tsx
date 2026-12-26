import { IdentifierDetail, ResourceIdentifier } from '../../resource-identifier';
import { LibraryDisclosureSummary } from '../disclosure-summary';
import type { ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import type { ReviewPage } from './client';

type ReviewItem = ReviewPage['items'][number];

export function ConsolidationImpactPreview({
  items,
  titleFor,
  sourceName,
  targetName,
  stateLabel,
}: {
  items: readonly ReviewItem[];
  titleFor(subjectId: string): ReactNode;
  sourceName: string;
  targetName: string;
  stateLabel(state: string): string;
}) {
  if (!items.length) return null;
  return (
    <section aria-label={m.library_consolidation_review()}>
      <ol role="list" className="divide-y divide-border">
        {items.map((item) => (
          <li key={item.selected.assignmentId} className="min-w-0 py-3">
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
              <span className="h-auto break-words font-medium">{titleFor(item.selected.subjectId)}</span>
              <span className="text-sm">{stateLabel(item.outcome)}</span>
            </div>
            <details className="text-sm">
              <LibraryDisclosureSummary className="min-h-10 py-2">{m.subject_details()}</LibraryDisclosureSummary>
              <dl className="grid min-w-0 gap-x-4 gap-y-2 rounded bg-muted/50 p-3 sm:grid-cols-2">
                <AssignmentDetail label={sourceName} assignment={item.source} />
                <AssignmentDetail label={targetName} assignment={item.target} />
                <IdentifierDetail label={m.draft_preview_subject_id()} value={item.selected.subjectId} />
                {(item.source?.id !== item.selected.assignmentId ||
                  item.source.revision !== item.selected.revision) && (
                  <AssignmentDetail
                    label={m.library_consolidation_selected_assignment()}
                    assignment={{ id: item.selected.assignmentId, revision: item.selected.revision }}
                  />
                )}
              </dl>
            </details>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function AssignmentDetail({
  label,
  assignment,
}: {
  label: string;
  assignment: { id: string; revision: number; effective?: boolean } | null;
}) {
  return (
    <div className="min-w-0">
      <dt className="wrap-anywhere text-muted-foreground">{label}</dt>
      <dd className="min-w-0">
        {assignment ? (
          <>
            <ResourceIdentifier value={assignment.id} label={label} full />
            <p className="text-xs">
              {m.library_collection_metadata_history_revision({ revision: assignment.revision })}
              {assignment.effective !== undefined && (
                <>
                  {' '}
                  · <code>effective={String(assignment.effective)}</code>
                </>
              )}
            </p>
          </>
        ) : (
          '—'
        )}
      </dd>
    </div>
  );
}
