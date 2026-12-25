import {
  ImportPageNavigation,
  importReviewPages,
  ImportReviewHeader,
  useImportPageFocus,
} from '../personal-list-import/page-navigation';
import { useId, type ReactNode } from 'react';
import { ImportReviewJump } from '../personal-list-import/review-jump';
import { ANILIST_PAGE, type AniListRow, type AniListRowMeta } from './contract';
import { ImportDetails, ImportEmpty } from '../personal-list-import/presentation';
import { m } from '../../paraglide/messages.js';
import type { AniListJourneySnapshot } from './controller';
import { ImportAction } from '../../features/import-review/controls';
import { AniListRowReview, type RowDraft } from './row';
import { aniListTitle } from './meaning';

export function AniListReviewPage({
  snap,
  busy,
  onSave,
  onChoose,
  onNext,
  onPrevious,
  onFirst,
  onOffset,
  onRefreshQuestion,
  renderLabels,
}: {
  snap: AniListJourneySnapshot;
  busy: boolean;
  onSave: (draft: RowDraft) => void;
  onChoose: (draft: RowDraft) => void;
  onNext: () => void;
  onPrevious: () => void;
  onFirst: () => void;
  onOffset: (offset: number) => void;
  onRefreshQuestion: () => void;
  renderLabels?: (row: AniListRow, meta: AniListRowMeta | undefined) => ReactNode;
}) {
  const reviewListId = useId();
  const pageStatus = useImportPageFocus(snap.pageRevision);
  const metadata = new Map(snap.meta.map((row) => [row.ordinal, row]));
  const pages = importReviewPages({
    offset: snap.after + 1,
    size: ANILIST_PAGE,
    shown: snap.page.length,
    total: snap.count,
    nextOffset: snap.next === null ? null : snap.next + 1,
    busy: busy || snap.cancelled,
    onOffset,
  });
  return (
    <section className="space-y-6" data-anilist-stage="review">
      <ImportReviewHeader statusRef={pageStatus} status={pages.range} />
      {pages.top}
      {snap.cancelled ? <p role="status">{m.library_anilist_canceled()}</p> : null}
      <ImportDetails title={m.library_import_score()}>
        <div className="flex flex-wrap items-start justify-between gap-3" data-anilist-standard-question>
          <div className="min-w-0 space-y-1">
            {snap.question ? (
              <>
                <p className="font-medium">{snap.question.label}</p>
                <p className="h-auto [overflow-wrap:anywhere]">
                  {snap.question.meaning ?? m.library_anilist_question_meaning_unavailable()}
                </p>
                <p className="text-sm text-muted-foreground">
                  {m.library_anilist_question_scale({
                    min: snap.question.scale.min,
                    max: snap.question.scale.max,
                    step: snap.question.scale.displayStep,
                  })}{' '}
                  · {m.library_anilist_question_revision({ revision: snap.question.revision })}
                </p>
              </>
            ) : (
              <p role="status">
                {snap.questionPending ? m.library_anilist_question_loading() : m.library_anilist_question_unavailable()}
              </p>
            )}
          </div>
          <ImportAction type="button" variant="outline" disabled={busy} onClick={onRefreshQuestion}>
            {m.library_anilist_question_refresh()}
          </ImportAction>
        </div>
      </ImportDetails>
      {snap.page.length === 0 ? <ImportEmpty /> : null}
      <ImportReviewJump
        key={snap.after}
        key={`${snap.owner}:${snap.importId}:${snap.pageRevision}`}
        listId={reviewListId}
        offset={snap.after + 1}
        busy={busy || snap.cancelled}
        rows={snap.page.map((row) => ({
          title: aniListTitle(row.source.evidence, m.library_anilist_untitled()),
          reviewed: Boolean(metadata.get(row.ordinal)?.reviewId),
        }))}
      />
      <ul id={reviewListId} className="grid min-w-0 gap-4 xl:grid-cols-2">
        {snap.page.map((row) => {
          const meta = metadata.get(row.ordinal);
          return (
            <li key={row.ordinal} className="min-w-0">
              <AniListRowReview
                row={row}
                {...(meta ? { meta } : {})}
                scoreFormat={snap.scoreFormat}
                question={snap.question}
                questionPending={snap.questionPending}
                questionNotice={snap.questionNotice}
                busy={busy || snap.cancelled}
                onSave={onSave}
                onChoose={onChoose}
              >
                {renderLabels?.(row, meta)}
              </AniListRowReview>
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
          nextLabel={m.library_anilist_next_page()}
          busy={busy || snap.cancelled}
          onFirst={onFirst}
          onPrevious={onPrevious}
          onNext={onNext}
        />
      )}
    </section>
  );
}
