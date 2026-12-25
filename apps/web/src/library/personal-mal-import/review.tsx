import { useId } from 'react';
import { ImportReviewJump } from '../personal-list-import/review-jump';
import { ReviewedChoices } from '../personal-list-import/presentation';
import {
  ImportPageNavigation,
  importReviewPages,
  ImportReviewHeader,
  useImportPageFocus,
  type ImportPagePosition,
} from '../personal-list-import/page-navigation';
import { ImportDetails, ImportEmpty } from '../personal-list-import/presentation';
import { m } from '../../paraglide/messages.js';
import type { MalOwnVoteReadback, MalPage, MalQuestion } from './contract';
import { ImportAction } from '../../features/import-review/controls';
import { malVoteReadKey } from './meaning';
import { MalRowReview, draftFromRow, draftMatchesReview, type RowDraft } from './row';

export function MalReviewPage({
  page,
  drafts,
  question,
  questionLoading,
  questionUnavailable,
  voteReadbacks,
  after,
  pageRevision,
  position,
  busy,
  onReadQuestion,
  onReadVote,
  onChangeDraft,
  onSave,
  onNext,
  onPrevious,
  onFirst,
  onOffset,
  onConfirm,
}: {
  page: MalPage;
  drafts: Record<number, RowDraft>;
  question: MalQuestion | null;
  questionLoading: boolean;
  questionUnavailable: boolean;
  voteReadbacks: Map<string, MalOwnVoteReadback>;
  after: number;
  pageRevision: number;
  position: ImportPagePosition;
  busy: boolean;
  onReadQuestion: () => void;
  onReadVote: (row: MalPage['rows'][number], draft: RowDraft) => void;
  onChangeDraft: (draft: RowDraft) => void;
  onSave: (draft: RowDraft) => void;
  onNext: () => void;
  onPrevious: () => void;
  onFirst: () => void;
  onOffset: (offset: number) => void;
  onConfirm: () => void;
}) {
  const reviewListId = useId();
  const pageStatus = useImportPageFocus(pageRevision);
  const reviewRows = page.rows.map((row) => ({ title: row.title, reviewed: Boolean(row.review) }));
  const reviewed = reviewRows.filter((row) => row.reviewed).length;
  // pageRevision is a focus signal that returns to zero on ordinary edits.
  const windowKey = JSON.stringify([
    page.id,
    after,
    page.canceled,
    page.rows.map((row) => [row.kind, row.identifier.value, row.index]),
  ]);
  const hasUnsavedReview = page.rows.some((row) => {
    const draft = drafts[row.index];
    return draft ? !draftMatchesReview(row, draft) : false;
  });
  const pages = importReviewPages({
    offset: after,
    size: page.limits.page,
    shown: page.rows.length,
    total: page.total,
    nextOffset: page.next,
    busy: busy || page.canceled,
    onOffset,
  });
  return (
    <section className="space-y-6" data-mal-stage="review">
      <ImportReviewHeader statusRef={pageStatus} help={m.library_import_review_help()} status={pages.range} />
      {pages.top}
      <ImportDetails title={m.library_mal_native_score_question()}>
        <div className="space-y-2">
          {question ? (
            <p role="status">{m.library_mal_question_loaded({ label: question.label, revision: question.revision })}</p>
          ) : questionUnavailable ? (
            <p role="status">{m.library_mal_question_unavailable()}</p>
          ) : null}
          <ImportAction type="button" variant="outline" disabled={busy || questionLoading} onClick={onReadQuestion}>
            {questionLoading ? m.library_mal_reading_question() : m.library_mal_read_question()}
          </ImportAction>
        </div>
      </ImportDetails>
      {page.rows.length === 0 ? <ImportEmpty /> : null}
      {page.canceled ? <p role="status">{m.library_mal_canceled()}</p> : null}
      <ImportReviewJump
        key={windowKey}
        listId={reviewListId}
        offset={after}
        busy={busy || page.canceled}
        rows={reviewRows}
      />
      <ul id={reviewListId} className="space-y-6">
        {page.rows.map((row) => (
          <li key={`${row.kind}:${row.identifier.value}:${row.index}`}>
            <MalRowReview
              row={row}
              draft={drafts[row.index] ?? draftFromRow(row)}
              question={question}
              voteReadback={voteReadbacks.get(
                malVoteReadKey(
                  row.index,
                  drafts[row.index]?.target ?? row.target ?? '',
                  question?.id ?? row.review?.score?.question.id ?? '',
                ),
              )}
              busy={busy || page.canceled}
              onChange={onChangeDraft}
              onSave={onSave}
              onReadCurrent={() => onReadVote(row, drafts[row.index] ?? draftFromRow(row))}
            />
          </li>
        ))}
      </ul>
      {pages.numbered ? (
        pages.bottom
      ) : (
        <ImportPageNavigation
          position={position}
          hasNext={page.next !== null}
          nextLabel={m.library_mal_next_page()}
          busy={busy || page.canceled}
          onFirst={onFirst}
          onPrevious={onPrevious}
          onNext={onNext}
        />
      )}
      <p className="text-sm text-muted-foreground">{m.library_import_page_confirm_local()}</p>
      <div className="flex flex-wrap items-center gap-3 border-t pt-4">
        <ReviewedChoices count={reviewed} />
        <ImportAction
          type="button"
          disabled={busy || page.canceled || reviewed === 0 || hasUnsavedReview}
          onClick={onConfirm}
        >
          {m.library_mal_continue_confirm()}
        </ImportAction>
      </div>
      {hasUnsavedReview ? <p role="status">{m.library_mal_review_unsaved()}</p> : null}
    </section>
  );
}
