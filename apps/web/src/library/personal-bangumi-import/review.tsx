import { useId } from 'react';
import {
  ImportPageNavigation,
  importReviewPages,
  ImportReviewHeader,
  useImportPageFocus,
} from '../personal-list-import/page-navigation';
import { ImportEmpty, ReviewedChoices } from '../personal-list-import/presentation';
import { ImportReviewJump } from '../personal-list-import/review-jump';
import { m } from '../../paraglide/messages.js';
import type { BangumiJourneySnapshot } from './controller';
import { BANGUMI_PAGE, type BangumiImportPort, type BangumiLabelPanelState } from './contract';
import { ImportAction } from '../../features/import-review/controls';
import { bangumiTitle } from './meaning';
import { BangumiRowReview, type RowDraft } from './row';
import type { BangumiVisit } from './visit';

export function BangumiReviewPage({
  snap,
  busy,
  navigationLocked = busy,
  port,
  visit,
  labelPanels,
  onLabelPanelChange,
  onSave,
  onChoose,
  onNext,
  onPrevious,
  onFirst,
  onOffset,
  onConfirm,
}: {
  snap: BangumiJourneySnapshot;
  busy: boolean;
  navigationLocked?: boolean;
  port: BangumiImportPort;
  visit: BangumiVisit;
  labelPanels: Record<string, BangumiLabelPanelState>;
  onLabelPanelChange: (
    key: string,
    update: (previous: BangumiLabelPanelState | undefined) => BangumiLabelPanelState,
  ) => void;
  onSave: (draft: RowDraft) => void;
  onChoose: (draft: RowDraft) => void;
  onNext: () => void;
  onPrevious: () => void;
  onFirst: () => void;
  onOffset: (offset: number) => void;
  onConfirm: () => void;
}) {
  const reviewListId = useId();
  const pageStatus = useImportPageFocus(snap.pageRevision);
  const metadata = new Map(snap.meta.map((row) => [row.ordinal, row]));
  const reviewed = snap.meta.filter((row) => row.reviewToken).length;
  const pages = importReviewPages({
    offset: snap.after + 1,
    size: BANGUMI_PAGE,
    shown: snap.page.length,
    total: snap.count,
    nextOffset: snap.next === null ? null : snap.next + 1,
    busy: navigationLocked || snap.cancelled,
    onOffset,
  });
  return (
    <section className="space-y-6" data-bangumi-stage="review">
      <ImportReviewHeader
        statusRef={pageStatus}
        help={m.library_import_review_help()}
        status={snap.count === 0 ? m.library_import_retained_page({ shown: snap.page.length }) : pages.range}
      />
      {pages.top}
      {snap.cancelled ? <p role="status">{m.library_bangumi_canceled()}</p> : null}
      {snap.page.length === 0 ? <ImportEmpty /> : null}
      <ImportReviewJump
        key={JSON.stringify([visit.identity, snap.uploadId, snap.pageRevision])}
        listId={reviewListId}
        offset={snap.after + 1}
        busy={busy || navigationLocked || snap.cancelled}
        rows={snap.page.map((row) => ({
          title: bangumiTitle(row.evidence.source, m.library_bangumi_untitled()),
          reviewed: !!metadata.get(row.ordinal)?.reviewToken,
        }))}
      />
      <ul id={reviewListId} className="space-y-6">
        {snap.page.map((row) => {
          const meta = metadata.get(row.ordinal);
          return (
            <li key={row.ordinal}>
              <BangumiRowReview
                row={row}
                {...(meta ? { meta } : {})}
                uploadId={snap.uploadId}
                port={port}
                visit={visit}
                labelPanel={labelPanels[`${snap.uploadId}:${row.ordinal}`]}
                onLabelPanelChange={(update) => onLabelPanelChange(`${snap.uploadId}:${row.ordinal}`, update)}
                busy={busy || snap.cancelled}
                onSave={onSave}
                onChoose={onChoose}
              />
            </li>
          );
        })}
      </ul>
      {pages.numbered ? (
        pages.bottom
      ) : (
        <ImportPageNavigation
          position={snap.position}
          hasNext={snap.next !== null}
          nextLabel={m.library_bangumi_next_page()}
          busy={navigationLocked || snap.cancelled}
          onFirst={onFirst}
          onPrevious={onPrevious}
          onNext={onNext}
        />
      )}
      <div className="flex flex-wrap items-center gap-3 border-t pt-4">
        <ReviewedChoices count={reviewed} />
        <ImportAction type="button" disabled={navigationLocked || snap.cancelled || reviewed === 0} onClick={onConfirm}>
          {m.library_bangumi_continue_confirm()}
        </ImportAction>
      </div>
    </section>
  );
}
