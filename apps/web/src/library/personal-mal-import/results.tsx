import { LibraryDisclosureSummary } from '../disclosure-summary';
import { ImportBatchItem, ImportBatchList } from '../../features/import-review/batch-list';
import { ImportLabelReferences, ImportDetails, ImportEmpty, ImportTarget } from '../personal-list-import/presentation';
import { ImportReturn } from '../personal-list-import/return';
import { m } from '../../paraglide/messages.js';
import type { SourceAdmissionOutcome } from '../rich-private-entry/admission';
import { ImportSourceEvidence, ImportSourceOutcome } from '../rich-private-entry/source-confirm';
import type { MalApplyPage, MalOutcome, MalOwnVoteReadback, MalPreviewRow } from './contract';
import { MalCurrentAssignments } from './labels';
import { ImportAction } from '../../features/import-review/controls';
import {
  malLabelOutcomeStatus,
  malOriginalScoreLabel,
  malOutcomeLabel,
  malScoreOutcomeLabel,
  malTargetFallback,
  malVoteReadKey,
} from './meaning';
import { malSourcePreview } from './source';

function currentVoteLabel(row: MalPreviewRow | undefined, readback?: MalOwnVoteReadback): string {
  if (readback) {
    if (readback.kind === 'current')
      return m.library_mal_vote_present({ units: readback.units, revision: readback.revision, at: readback.at });
    if (readback.kind === 'cleared') return m.library_mal_vote_cleared();
    if (readback.kind === 'missing') return m.library_mal_vote_none();
    return m.library_mal_vote_unavailable();
  }
  if (row?.currentScoreVote === null)
    return row.review?.score ? m.library_mal_vote_none() : m.library_mal_vote_unavailable();
  if (row?.currentScoreVote !== undefined) {
    if (row.currentScoreVote.units === null) return m.library_mal_vote_cleared();
    return m.library_mal_vote_present({
      units: row.currentScoreVote.units,
      revision: row.currentScoreVote.revision,
      at: row.currentScoreVote.at,
    });
  }
  return m.library_mal_vote_unavailable();
}

function Outcome({
  outcome,
  titles,
  admission,
  row,
  questionId,
  voteReadback,
  busy,
  onReadVote,
}: {
  outcome: MalOutcome;
  titles: Map<number, string>;
  admission: SourceAdmissionOutcome | null | undefined;
  row: MalPreviewRow | undefined;
  questionId: string | null;
  voteReadback?: MalOwnVoteReadback | undefined;
  busy: boolean;
  onReadVote: (row: MalPreviewRow) => void;
}) {
  const score = outcome.score;
  const reviewedScore = row?.review?.score;
  const targetId = row?.review?.target ?? row?.target;
  return (
    <ImportBatchItem
      data-mal-outcome={outcome.status}
      data-mal-row={outcome.row}
      title={titles.get(outcome.row) ?? `#${outcome.row + 1}`}
    >
      <ImportTarget target={targetId} titleFallback={malTargetFallback()} />
      <p>{m.library_mal_row_outcome({ status: malOutcomeLabel(outcome.status) })}</p>
      <p className="text-sm">
        {m.library_mal_state_effect({
          effect: outcome.applied.includes('status') ? m.library_mal_result_applied() : m.library_mal_state_no_effect(),
        })}
      </p>
      {outcome.applied.length ? (
        <p className="text-sm">{m.library_mal_applied_fields({ fields: outcome.applied.join(', ') })}</p>
      ) : null}
      {outcome.retained.length ? (
        <details>
          <LibraryDisclosureSummary className="py-2">{m.library_mal_retained_summary()}</LibraryDisclosureSummary>
          <p className="h-auto text-sm [overflow-wrap:anywhere]">{outcome.retained.join(', ')}</p>
        </details>
      ) : null}
      {outcome.reason ? <p className="text-sm text-muted-foreground">{outcome.reason}</p> : null}
      {outcome.labels ? (
        <ul className="h-auto space-y-2 [overflow-wrap:anywhere]" aria-label={m.library_mal_label_results()}>
          {outcome.labels.map((label) => (
            <li key={label.value}>
              {row?.tagEvidence?.values.find((source) => source.index === label.value)?.value ?? '#' + label.value} ·{' '}
              {malLabelOutcomeStatus(label.status)}
              {label.reason ? ` · ${label.reason}` : null}
              <ImportLabelReferences
                label={label.labelId ? { id: label.labelId } : null}
                assignment={label.assignment}
              />
            </li>
          ))}
        </ul>
      ) : null}
      {outcome.remainingLabels?.length ? (
        <p>{m.library_mal_label_remaining({ values: outcome.remainingLabels.join(', ') })}</p>
      ) : null}
      {score ? (
        <section className="space-y-2 rounded-md bg-muted/40 p-3" aria-label={m.library_mal_score_receipt_label()}>
          <p className="font-medium">
            {m.library_mal_score_receipt({
              action:
                score.action === 'clear'
                  ? m.library_mal_score_clear()
                  : score.action === 'adopt'
                    ? m.library_mal_score_adopt_units({ units: reviewedScore?.units ?? '' })
                    : m.library_mal_score_no_action(),
              status: malScoreOutcomeLabel(score.status),
            })}
          </p>
          {score.vote ? (
            <p className="text-sm">
              {score.vote.units === null
                ? m.library_mal_vote_cleared()
                : m.library_mal_score_receipt_vote({
                    units: score.vote.units,
                    revision: score.vote.revision,
                    at: score.vote.at,
                  })}
            </p>
          ) : (
            <p className="text-sm">{m.library_mal_score_receipt_without_vote()}</p>
          )}
          {score.reason ? <p className="h-auto text-sm [overflow-wrap:anywhere]">{score.reason}</p> : null}
        </section>
      ) : (
        <p className="text-sm">{m.library_mal_score_effect_none()}</p>
      )}
      <section className="space-y-2 border-t border-border pt-3">
        <p className="text-sm">{m.library_mal_current_vote_label({ value: currentVoteLabel(row, voteReadback) })}</p>
        {row && targetId && questionId ? (
          <ImportAction type="button" variant="outline" disabled={busy} onClick={() => onReadVote(row)}>
            {m.library_mal_read_current_vote()}
          </ImportAction>
        ) : null}
      </section>
      {row ? (
        <ImportDetails title={m.library_mal_source_evidence_label()}>
          <p className="text-sm">{m.library_mal_source_score({ value: malOriginalScoreLabel(row.score) })}</p>
          <ImportSourceEvidence preview={row.sourcePreview ?? malSourcePreview(row)} />
        </ImportDetails>
      ) : null}
      {row && outcome.labels?.length && targetId ? (
        <MalCurrentAssignments subjectId={targetId} disabled={busy} />
      ) : null}
      <ImportSourceOutcome outcome={admission} />
    </ImportBatchItem>
  );
}

export function MalResultPage({
  result,
  titles,
  admissions,
  rows,
  questionId,
  voteReadbacks,
  busy,
  canRetry,
  canRetrySource,
  onRetry,
  onRetrySource,
  onReview,
  onReadVote,
}: {
  result: MalApplyPage;
  titles: Map<number, string>;
  admissions: Map<number, SourceAdmissionOutcome | null | undefined>;
  rows: MalPreviewRow[];
  questionId: string | null;
  voteReadbacks: Map<string, MalOwnVoteReadback>;
  busy: boolean;
  canRetry: boolean;
  canRetrySource: boolean;
  onRetry: () => void;
  onRetrySource: () => void;
  onReview: () => void;
  onReadVote: (row: MalPreviewRow) => void;
}) {
  const rowByIndex = new Map(rows.map((row) => [row.index, row]));
  return (
    <section className="space-y-4" data-mal-stage="results">
      <h2 className="text-xl font-semibold">{m.library_import_results()}</h2>
      {result.outcomes.length === 0 && result.remaining.length === 0 ? <ImportEmpty results /> : null}
      {result.stopped ? <p role="status">{m.library_mal_stopped()}</p> : <p role="status">{m.library_mal_partial()}</p>}
      <ImportBatchList>
        {result.outcomes.map((outcome) => {
          const row = rowByIndex.get(outcome.row);
          const target = row?.review?.target;
          const rowQuestionId = row?.review?.score?.question.id ?? questionId;
          const voteReadback =
            row && target && rowQuestionId
              ? voteReadbacks.get(malVoteReadKey(row.index, target, rowQuestionId))
              : undefined;
          return (
            <Outcome
              key={outcome.row}
              outcome={outcome}
              titles={titles}
              admission={admissions.get(outcome.row)}
              row={row}
              questionId={rowQuestionId ?? null}
              voteReadback={voteReadback}
              busy={busy}
              onReadVote={onReadVote}
            />
          );
        })}
        {result.remaining.map((row) => (
          <ImportBatchItem
            key={`remaining-${row}`}
            data-mal-outcome="unattempted"
            data-mal-row={row}
            title={titles.get(row) ?? `#${row + 1}`}
          >
            <p>{m.library_mal_result_unattempted()}</p>
          </ImportBatchItem>
        ))}
      </ImportBatchList>
      <div className="flex flex-wrap gap-3">
        <ImportAction type="button" variant="outline" disabled={busy} onClick={onReview}>
          {m.library_mal_return_review()}
        </ImportAction>
        {canRetry ? (
          <ImportAction type="button" disabled={busy} onClick={onRetry}>
            {m.library_mal_retry_command()}
          </ImportAction>
        ) : null}
        {canRetrySource ? (
          <ImportAction type="button" variant="outline" disabled={busy} onClick={onRetrySource}>
            {m.library_mal_retry_source_evidence()}
          </ImportAction>
        ) : null}
        <ImportReturn />
      </div>
    </section>
  );
}
