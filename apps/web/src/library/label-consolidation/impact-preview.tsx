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
  titleFor(subjectId: string): string;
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
                <EvidenceValue label={sourceName}>
                  {item.source
                    ? `${item.source.id} · ${item.source.revision} · effective=${item.source.effective}`
                    : '—'}
                </EvidenceValue>
                <EvidenceValue label={targetName}>
                  {item.target
                    ? `${item.target.id} · ${item.target.revision} · effective=${item.target.effective}`
                    : '—'}
                </EvidenceValue>
                <EvidenceValue label={item.selected.subjectId}>
                  {item.selected.assignmentId} · {item.selected.revision}
                </EvidenceValue>
              </dl>
            </details>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function EvidenceValue({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="h-auto break-words text-xs text-muted-foreground">{label}</dt>
      <dd className="break-all">
        <code>{children}</code>
      </dd>
    </div>
  );
}
