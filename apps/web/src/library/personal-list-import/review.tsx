import { LibraryDisclosureSummary } from '../disclosure-summary';
import { useId } from 'react';
import { ImportReviewHeader } from './page-navigation';
import { ImportReviewJump } from './review-jump';
import { ImportEmpty } from './presentation';
import { m } from '../../paraglide/messages.js';
import type { VndbJourneySnapshot } from './controller';
import { ImportAction } from '../../features/import-review/controls';
import { VndbRowReview } from './row';
import type { VndbReviewInput } from './contract';
import { VndbPendingReview } from './pending';
import { VndbStage } from './vndb-workspace';

export function VndbReviewPage({
  snap,
  busy,
  onReview,
  onNext,
  onPrevious,
  onRefresh,
  onConfirm,
  onSource,
  onHideSource,
}: {
  snap: VndbJourneySnapshot;
  busy: boolean;
  onReview: (body: VndbReviewInput) => void;
  onNext: () => void;
  onPrevious: () => void;
  onRefresh: () => void;
  onConfirm: () => void;
  onSource: () => void;
  onHideSource: () => void;
}) {
  const sourcePanelId = useId();
  const reviewListId = useId();
  const current = snap.page?.rows ?? [];
  const scoreNotices = new Map(snap.scoreNotices.map((item) => [item.ordinal, item]));
  // The header counts independent decisions. Either recorded choice is enough for the page jump.
  const recorded = new Set<number>();
  let reviewed = 0;
  for (const row of snap.rows) {
    const score = row.scoreDecision;
    const hasScore = score && 'action' in score && (score.action === 'vote' || score.action === 'clear');
    if (row.decision || hasScore) recorded.add(row.ordinal);
    reviewed += Number(!!row.decision) + Number(!!hasScore);
  }
  return (
    <VndbStage
      stage="review"
      actions={
        <div className="min-w-0 space-y-3">
          {snap.offset > 0 ? (
            <ImportAction type="button" variant="outline" disabled={busy} onClick={onPrevious}>
              {m.library_vndb_previous_page()}
            </ImportAction>
          ) : null}
          <ImportAction type="button" variant="outline" disabled={busy} onClick={onRefresh}>
            {m.library_vndb_refresh_page()}
          </ImportAction>
          {snap.page?.next !== null && snap.page ? (
            <ImportAction type="button" variant="outline" disabled={busy} onClick={onNext}>
              {m.library_vndb_next_page()}
            </ImportAction>
          ) : null}
          <ImportAction
            type="button"
            disabled={busy || snap.cancelled || snap.selectedEffects === 0}
            onClick={onConfirm}
          >
            {m.library_vndb_confirm_selection({ count: snap.selectedEffects })}
          </ImportAction>
        </div>
      }
    >
      <ImportReviewHeader
        status={m.library_vndb_page_progress({
          shown: current.length,
          loaded: snap.rows.length,
          total: snap.total,
          reviewed,
        })}
      />
      <VndbPendingReview snap={snap} />
      {snap.page?.state === 'cancelled' ? <p role="status">{m.library_vndb_stopped_cancelled()}</p> : null}
      <div className="flex min-w-0 flex-wrap gap-3">
        <ImportAction
          type="button"
          variant="outline"
          disabled={busy}
          aria-expanded={snap.sourceVisible}
          {...(snap.sourceVisible && snap.sourceXML !== null ? { 'aria-controls': sourcePanelId } : {})}
          onClick={snap.sourceVisible ? onHideSource : onSource}
        >
          {snap.sourceVisible ? m.library_vndb_source_hide() : m.library_vndb_source_button()}
        </ImportAction>
      </div>
      {snap.sourceVisible && snap.sourceXML !== null ? (
        <details id={sourcePanelId} open className="min-w-0 border-t border-border pt-3" data-vndb-source-xml>
          <LibraryDisclosureSummary className="py-2">{m.library_vndb_source_summary()}</LibraryDisclosureSummary>
          <p className="text-sm text-muted-foreground">{m.library_vndb_source_private()}</p>
          <pre className="h-auto max-h-96 overflow-auto whitespace-pre-wrap break-words text-sm">{snap.sourceXML}</pre>
        </details>
      ) : null}
      {current.length === 0 ? <ImportEmpty /> : null}
      <ImportReviewJump
        key={JSON.stringify([snap.uploadId, snap.offset, current.map((row) => row.ordinal)])}
        listId={reviewListId}
        busy={busy || !snap.reviewCurrent || snap.cancelled}
        rows={current.map((row) => ({
          title: row.title || m.library_vndb_untitled(),
          reviewed: recorded.has(row.ordinal),
        }))}
      />
      <ul id={reviewListId} className="min-w-0 space-y-6">
        {current.map((row) => {
          const scoreNotice = scoreNotices.get(row.ordinal);
          return (
            <li key={`${snap.uploadId}:${row.ordinal}`}>
              <VndbRowReview
                row={row}
                busy={
                  busy ||
                  snap.cancelled ||
                  row.decision?.status === 'applying' ||
                  row.scoreDecision?.status === 'applying'
                }
                {...(scoreNotice ? { scoreNotice } : {})}
                onReview={onReview}
              />
            </li>
          );
        })}
      </ul>
    </VndbStage>
  );
}
