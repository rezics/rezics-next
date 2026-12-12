import { ImportBatchItem, ImportBatchList } from '../../features/import-review/batch-list';
import { ImportComparison } from '../../features/import-review/comparison';
import { m } from '../../paraglide/messages.js';
import { EvidenceDetails } from '../archive-progress-recovery/review';
import type { NativeArchivePreflight } from './native';
import { sectionLabel } from './presentation';

type TransferRecord = NativeArchivePreflight['records'][number];
type HistoryEvidence = NonNullable<NonNullable<TransferRecord['history']>['current']>;

function classificationLabel(classification: TransferRecord['classification']) {
  switch (classification) {
    case 'unbound':
      return m.library_archive_preflight_unbound();
    case 'unsupported':
      return m.library_archive_preflight_unsupported();
    case 'conflict':
      return m.library_archive_preflight_conflict();
    case 'exact_match':
      return m.library_archive_preflight_exact_match();
    case 'new':
      return m.library_archive_preflight_new();
  }
}

function TransferHistory({ title, evidence }: { title: string; evidence: HistoryEvidence }) {
  const dates = [
    [m.library_progress_started(), evidence.startedAt],
    [m.library_progress_state_completed(), evidence.completedAt ?? m.library_progress_measure_absent()],
    [m.library_updated(), evidence.lastChangedAt ?? m.library_rich_source_unknown()],
  ];
  return (
    <div className="min-w-0 space-y-2">
      <h4 className="font-medium">{title}</h4>
      <dl className="grid gap-2 text-sm">
        {dates.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd className="break-all font-mono">{value}</dd>
          </div>
        ))}
        {evidence.editionId !== undefined ? (
          <div>
            <dt>{m.library_copy_edition()}</dt>
            <dd className="break-all font-mono">{evidence.editionId ?? m.library_progress_measure_absent()}</dd>
          </div>
        ) : null}
      </dl>
      <EvidenceDetails value={evidence} />
    </div>
  );
}

export function TransferPreview({
  preview,
  reviewOrdinals,
}: {
  preview: NativeArchivePreflight;
  reviewOrdinals: ReadonlySet<number>;
}) {
  return (
    <div className="space-y-3">
      <p role="status" className="font-medium tabular-nums">
        {m.rw_portability_eligible_count({ count: reviewOrdinals.size, total: preview.records.length })}
      </p>
      <ImportBatchList aria-label={m.library_archive_preflight_run()}>
        {preview.records.map(({ ordinal, section, classification, reasons, history }) => (
          <ImportBatchItem
            key={ordinal}
            title={
              <>
                {sectionLabel(section)} · <code>{ordinal}</code>
              </>
            }
            data-archive-preflight-ordinal={ordinal}
            data-archive-preflight-classification={classification}
          >
            <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
              <span className="font-medium">{classificationLabel(classification)}</span>
              <span className="text-muted-foreground">
                {reviewOrdinals.has(ordinal) ? m.rw_portability_in_review() : m.rw_portability_preview_only()}
              </span>
              <code className="text-xs">{section}</code>
            </p>
            {reasons.length > 0 ? (
              <ul className="list-disc space-y-1 pl-5 text-sm">
                {reasons.map((reason) => (
                  <li key={reason}>
                    <code>{reason}</code>
                  </li>
                ))}
              </ul>
            ) : null}
            {history ? (
              <ImportComparison>
                <TransferHistory title={m.library_archive_progress_source()} evidence={history.source} />
                {history.current ? (
                  <TransferHistory title={m.library_archive_entry_current()} evidence={history.current} />
                ) : null}
              </ImportComparison>
            ) : null}
          </ImportBatchItem>
        ))}
      </ImportBatchList>
    </div>
  );
}
