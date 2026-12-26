import { VndbResultList } from './result-list';
import { useState } from 'react';
import { ImportEmpty, ImportReturn } from './presentation';
import { m } from '../../paraglide/messages.js';
import type { VndbJourneySnapshot } from './controller';
import { ImportAction } from '../../features/import-review/controls';
import { VndbPendingReview } from './pending';
import { vndbResultRows, type VndbResultRow } from './result-export';
import { VndbStage } from './vndb-workspace';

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
  const rows = vndbResultRows(snap);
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
      <VndbResultList
        rows={rows}
        context={
          snap.reviewCurrent
            ? { stage: 'current', titles: new Map(snap.rows.map((row) => [row.ordinal, row.title])) }
            : { stage: 'withdrawn' }
        }
      />
    </VndbStage>
  );
}
