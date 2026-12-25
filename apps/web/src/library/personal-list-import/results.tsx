import { ImportBatchItem, ImportBatchList } from '../../features/import-review/batch-list';
import { useState } from 'react';
import { ImportDetails, ImportEmpty, ImportReturn, ImportTarget } from './presentation';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { subjectHref } from '../../subject/subject-href';
import { withSubjectVisitReturn } from '../../features/pages/showcase-work';
import { importLibraryReturnHref } from '../showcase-import-return/navigation';
import type { VndbJourneySnapshot } from './controller';
import { ImportAction } from '../../features/import-review/controls';
import { VndbPendingReview } from './pending';
import { vndbResultRows, type VndbResultRow } from './result-export';
import { VndbStage } from './vndb-workspace';

function resultLabel(status: string): string {
  if (status === 'applied') return m.library_bangumi_result_applied();
  if (status === 'skipped') return m.library_vndb_result_unchanged();
  if (status === 'stale') return m.library_bangumi_result_stale();
  if (status === 'unsupported') return m.library_bangumi_result_unsupported();
  if (status === 'failed') return m.library_vndb_result_rejected();
  if (status === 'unavailable') return m.library_vndb_score_result_unavailable();
  if (status === 'unattempted') return m.library_bangumi_result_unattempted();
  if (status === 'applying') return m.library_vndb_effect_applying();
  if (status === 'refused') return m.library_vndb_apply_refused();
  return m.library_vndb_result_uncertain();
}

export function VndbResultPage({
  snap,
  busy,
  onResume,
  onReview,
  onDiscard,
  onDownload,
}: {
  snap: VndbJourneySnapshot;
  busy: boolean;
  onResume: () => void;
  onReview: () => void;
  onDiscard: () => void;
  onDownload?: (rows: readonly VndbResultRow[]) => boolean;
}) {
  const [downloadFailed, setDownloadFailed] = useState(false);
  const title = new Map(snap.rows.map((row) => [row.ordinal, row.title]));
  const rows = vndbResultRows(snap);
  const renderTarget = (targetId: string | null) => {
    if (!targetId) return null;
    return (
      <ImportTarget
        target={targetId}
        href={withSubjectVisitReturn(
          subjectHref({ id: targetId, label: '' }, getLocale()).href,
          importLibraryReturnHref(getLocale()),
          getLocale(),
        )}
      />
    );
  };
  return (
    <VndbStage
      stage="results"
      actions={
        <div className="min-w-0 space-y-3">
          {onDownload && rows.length > 0 ? (
            <ImportAction type="button" variant="outline" onClick={() => setDownloadFailed(!onDownload(rows))}>
              {m.library_vndb_download_results()}
            </ImportAction>
          ) : null}
          {downloadFailed ? <p role="status">{m.library_vndb_download_results_failed()}</p> : null}
          {snap.stopped === 'deadline' ? (
            <ImportAction type="button" disabled={busy} onClick={onResume}>
              {m.library_vndb_resume()}
            </ImportAction>
          ) : null}
          <ImportAction
            type="button"
            variant="outline"
            disabled={busy || !snap.reviewCurrent || !!snap.retryCommand}
            onClick={onReview}
          >
            {m.library_bangumi_return_review()}
          </ImportAction>
          {snap.uploadId ? (
            <ImportAction type="button" variant="outline" disabled={busy || !!snap.retryCommand} onClick={onDiscard}>
              {m.library_bangumi_discard()}
            </ImportAction>
          ) : null}
          <ImportReturn currentLibrary />
        </div>
      }
    >
      <h2 className="text-xl font-semibold">{m.library_vndb_results_title()}</h2>
      <p role="status">
        {m.library_vndb_effect_progress({
          applied: snap.applied,
          total: snap.outcomes.length + snap.unattemptedEffects.length,
        })}
      </p>
      {snap.reviewCurrent ? <VndbPendingReview snap={snap} /> : null}
      {snap.stopped === 'cancelled' ? <p>{m.library_vndb_stopped_cancelled()}</p> : null}
      {snap.stopped === 'deadline' ? <p>{m.library_vndb_stopped_deadline()}</p> : null}
      <p className="text-sm text-muted-foreground">{m.library_vndb_no_rollback()}</p>
      {!snap.reviewCurrent ? <p role="status">{m.library_vndb_review_withdrawn()}</p> : null}
      {rows.length === 0 ? <ImportEmpty results /> : null}
      <ImportBatchList>
        {rows.map((effect) => (
          <ImportBatchItem
            key={`${effect.ordinal}:${effect.kind}:${effect.reviewId}`}
            title={
              <>
                {title.get(effect.ordinal) ?? `#${effect.ordinal + 1}`} ·{' '}
                {effect.kind === 'score' ? m.library_vndb_score_effect() : m.library_vndb_entry_state_effect()}
              </>
            }
            data-vndb-result={effect.status === 'uncertain' || effect.status === 'refused' ? 'pending' : effect.status}
            data-vndb-row={effect.ordinal}
            data-vndb-effect={effect.settled ? undefined : effect.kind}
            data-vndb-review-id={effect.settled ? undefined : effect.reviewId}
          >
            {renderTarget(effect.targetId)}
            <p>{resultLabel(effect.status)}</p>
            <ImportDetails>
              <p>{m.library_vndb_effect_review_id({ id: effect.reviewId })}</p>
              {effect.targetId ? <p>{m.library_vndb_target_id({ id: effect.targetId })}</p> : null}
            </ImportDetails>
          </ImportBatchItem>
        ))}
      </ImportBatchList>
    </VndbStage>
  );
}
