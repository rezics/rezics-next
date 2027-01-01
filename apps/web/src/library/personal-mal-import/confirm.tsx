import { IdentifierDetail } from '../../resource-identifier';
import { ImportBatchItem, ImportBatchList } from '../../features/import-review/batch-list';
import { ImportDetails, ImportTarget } from '../personal-list-import/presentation';
import { useState } from 'react';
import { ArrowUp, TriangleAlert } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import { sourceAdmissionBlock } from '../rich-private-entry/admission';
import { ImportSourceChecks, ImportSourceFields, ImportSourceReference } from '../rich-private-entry/source-confirm';
import type { MalOwnVoteReadback, MalPreviewRow, MalQuestion } from './contract';
import { ImportAction } from '../../features/import-review/controls';
import {
  admittedFields,
  malKindLabel,
  malMatchLabel,
  malOriginalScoreLabel,
  malProposedState,
  malTargetFallback,
  malVoteReadKey,
} from './meaning';
import { MalLabelReasons, MalReviewedLabels } from './labels';
import { malSourcePreview } from './source';
import type { RowDraft } from './row';
import { NativeCheckbox } from '@rezics/ui/native-checkbox';

export function MalConfirmPage({
  rows,
  busy,
  confirmPrivacy,
  confirmTimestamps,
  drafts,
  question,
  voteReadbacks,
  onBack,
  onShowRetry,
  onConfirm,
  onConfirmSource,
}: {
  rows: MalPreviewRow[];
  busy: boolean;
  confirmPrivacy: boolean;
  confirmTimestamps: boolean;
  drafts: Record<number, RowDraft>;
  question: MalQuestion | null;
  voteReadbacks: Map<string, MalOwnVoteReadback>;
  onBack: () => void;
  onShowRetry?: (() => void) | undefined;
  onConfirm: (scoreConsents: Set<string>) => void;
  onConfirmSource: (choice: { privacy?: boolean; timestamps?: boolean }) => void;
}) {
  const [scoreConsents, setScoreConsents] = useState<Set<string>>(() => new Set());
  const ready = rows.filter((row) => row.review);
  const titleFallback = malTargetFallback(
    ready.flatMap(({ review }) => (review?.target && !review.skip ? [review.target] : [])),
  );
  const scoreRows = ready.filter((row) => {
    const score = row.review?.score;
    return (
      score &&
      !row.review?.skip &&
      (score.action !== 'adopt' || score.units !== null) &&
      row.scoreReviewState === 'observations-match' &&
      score.support.status === 'supported' &&
      score.admission.status === 'conditional'
    );
  });
  const gated =
    busy ||
    ready.length === 0 ||
    !confirmPrivacy ||
    !confirmTimestamps ||
    scoreRows.some((row) => {
      const key = scoreConsentKey(row);
      return key !== null && !scoreConsents.has(key);
    });
  return (
    <section className="space-y-4" data-mal-stage="confirm">
      <h2 className="text-xl font-semibold">
        {onShowRetry ? m.library_mal_submitted_changes() : m.library_import_confirm()}
      </h2>
      <p>{m.library_mal_confirm_help({ count: ready.length })}</p>
      <ImportBatchList>
        {ready.map((row) => {
          const review = row.review!;
          const draft = drafts[row.index];
          const fields = review.skip ? [] : (draft?.fields ?? admittedFields(row));
          const stateSelected = fields.includes('status');
          const labels = fields.includes('tags') ? review.labels : undefined;
          const preview = row.sourcePreview ?? malSourcePreview(row);
          const score = review.skip ? undefined : review.score;
          const nativeQuestion = score?.question ?? question;
          const scoreKey = scoreConsentKey(row);
          const scoreAvailable = scoreRows.includes(row);
          const questionText = score
            ? m.library_mal_question_details({
                label: score.question.label,
                revision: score.question.revision,
                grain: score.question.grain,
                meaning: score.question.meaning ?? '',
                min: score.question.scale.minimumUnits,
                max: score.question.scale.maximumUnits,
                step: score.question.scale.stepUnits,
              })
            : question
              ? m.library_mal_question_details({
                  label: question.label,
                  revision: question.revision,
                  grain: question.grain,
                  meaning: question.meaning ?? '',
                  min: question.scale.min,
                  max: question.scale.max,
                  step: question.scale.displayStep,
                })
              : null;
          const target = review.target ?? row.target;
          const questionId = nativeQuestion?.id;
          const readback =
            target && questionId ? voteReadbacks.get(malVoteReadKey(row.index, target, questionId)) : undefined;
          const currentVote = currentVoteLabel(row, score, nativeQuestion?.id, readback);
          const scoreDetails = (
            <div className="space-y-2 rounded-md bg-muted/40 p-3">
              <p className="text-sm">{m.library_mal_source_score({ value: malOriginalScoreLabel(row.score) })}</p>
              {questionText ? (
                <p className="h-auto text-sm [overflow-wrap:anywhere]">{questionText}</p>
              ) : (
                <p role="status">{m.library_mal_question_unavailable()}</p>
              )}
              <p className="text-sm">{m.library_mal_current_vote_label({ value: currentVote })}</p>
            </div>
          );
          return (
            <ImportBatchItem key={row.index} title={row.title}>
              <p className="text-sm text-muted-foreground">
                {malKindLabel(row.kind)}
                {review.skip || row.target === review.target ? ' · ' + malMatchLabel(row.match, review.skip) : null}
              </p>
              {!review.skip ? (
                <ImportTarget target={review.target} context={row.title} titleFallback={titleFallback} />
              ) : null}
              {stateSelected ? (
                <p className="text-sm font-medium">
                  {m.library_mal_state_effect({
                    effect: review.state
                      ? malProposedState(review.state, row.role)
                      : m.library_mal_unsupported_status(),
                  })}
                  {review.replace ? ' · ' + m.library_mal_replace_current() : null}
                </p>
              ) : null}
              {labels?.selections.length ? (
                <section className="space-y-1">
                  <h4 className="text-sm font-medium">{m.library_mal_label_adoption()}</h4>
                  <MalReviewedLabels review={labels} picked={draft?.pickedLabels} />
                </section>
              ) : null}
              {score ? (
                <div className="space-y-2 border-t border-border pt-3">
                  <p className="font-medium">
                    {m.library_mal_score_effect_preview({
                      choice:
                        score.action === 'clear'
                          ? m.library_mal_score_clear()
                          : m.library_mal_score_adopt_units({ units: score.units ?? '' }),
                    })}
                  </p>
                  {score.replaceCurrent ? <p className="text-sm">{m.library_mal_score_replace()}</p> : null}
                  {scoreDetails}
                  {scoreAvailable && scoreKey ? (
                    <label className="h-auto flex items-center gap-3 whitespace-normal [overflow-wrap:anywhere]">
                      <NativeCheckbox
                        className="shrink-0"
                        checked={scoreConsents.has(scoreKey)}
                        disabled={busy || review.skip}
                        onChange={(event) => {
                          const checked = event.currentTarget.checked;
                          setScoreConsents((current) => {
                            const next = new Set(current);
                            if (checked) next.add(scoreKey);
                            else next.delete(scoreKey);
                            return next;
                          });
                        }}
                      />
                      {m.library_mal_score_consent()}
                    </label>
                  ) : (
                    <p role="status">
                      {m.library_mal_score_review_unavailable()}
                      {score.admission.reason ? ` · ${score.admission.reason}` : ''}
                    </p>
                  )}
                  {!scoreAvailable && row.scoreReviewState === 'stale' ? (
                    <p role="status">{m.library_mal_score_review_stale()}</p>
                  ) : null}
                </div>
              ) : null}
              {!review.skip && (!stateSelected || !score) ? (
                <p className="text-sm text-muted-foreground">
                  {[!stateSelected && m.library_mal_state_kept(), !score && m.library_mal_score_effect_none()]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              ) : null}
              <dl
                className="grid gap-x-4 gap-y-1 border-t pt-3 text-sm sm:grid-cols-3 max-sm:[&>div]:grid max-sm:[&>div]:grid-cols-[2fr_3fr] max-sm:[&>div]:gap-2"
                data-import-source-record={preview.recordId}
              >
                <ImportSourceFields preview={preview} />
              </dl>
              {stateSelected && target && !row.sourceAdmission && sourceAdmissionBlock(preview) ? (
                <p className="flex items-start gap-2 text-sm font-medium">
                  <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
                  {preview.sourceCreated.kind === 'unsupported' || preview.sourceUpdated.kind === 'unsupported'
                    ? m.library_mal_source_timestamp_blocked()
                    : m.library_mal_source_blocked()}
                </p>
              ) : null}
              <ImportDetails>
                <dl className="grid gap-3 text-sm sm:grid-cols-3">
                  <ImportSourceReference preview={preview} />
                  <IdentifierDetail label={m.library_import_review_reference()} value={review.version} />
                </dl>
                <MalLabelReasons review={review.labels} />
                <p className="text-sm">
                  {m.library_mal_retained_evidence({
                    fields: row.retained.map((item) => item.field).join(', ') || m.library_mal_none(),
                  })}
                </p>
                {!score ? (
                  <>
                    {scoreDetails}
                    <p className="text-sm">{m.library_mal_not_vote()}</p>
                  </>
                ) : null}
              </ImportDetails>
            </ImportBatchItem>
          );
        })}
      </ImportBatchList>
      <ImportSourceChecks
        prefix="mal"
        help={m.library_mal_source_help()}
        privacy={confirmPrivacy}
        timestamps={confirmTimestamps}
        disabled={busy}
        onPrivacy={(privacy) => onConfirmSource({ privacy })}
        onTimestamps={(timestamps) => onConfirmSource({ timestamps })}
      />
      {onShowRetry ? (
        <ImportAction type="button" variant="outline" onClick={onShowRetry}>
          <ArrowUp aria-hidden />
          {m.library_mal_show_retry()}
        </ImportAction>
      ) : (
        <div className="flex flex-wrap gap-3">
          <ImportAction type="button" variant="outline" disabled={busy} onClick={onBack}>
            {m.library_mal_return_review()}
          </ImportAction>
          <ImportAction
            type="button"
            disabled={gated}
            onClick={() => onConfirm(new Set(scoreConsents))}
            aria-busy={busy}
          >
            {busy ? m.library_mal_confirming() : m.library_mal_confirm()}
          </ImportAction>
        </div>
      )}
    </section>
  );
}

function currentVoteLabel(
  row: MalPreviewRow,
  score: NonNullable<NonNullable<MalPreviewRow['review']>['score']> | undefined,
  questionId: string | undefined,
  readback: MalOwnVoteReadback | undefined,
): string {
  if (readback) return readbackLabel(readback);
  if ((!score || score.question.id === questionId) && row.currentScoreVote !== undefined) {
    if (row.currentScoreVote === null) return score ? m.library_mal_vote_none() : m.library_mal_vote_unavailable();
    if (row.currentScoreVote.units === null) return m.library_mal_vote_cleared();
    return m.library_mal_vote_present({
      units: row.currentScoreVote.units,
      revision: row.currentScoreVote.revision,
      at: row.currentScoreVote.at,
    });
  }
  if (score && score.question.id === questionId) {
    if (score.baseline.state === 'absent') return m.library_mal_vote_none();
    if (score.baseline.state === 'cleared') return m.library_mal_vote_cleared();
    return m.library_mal_vote_present({
      units: score.baseline.units!,
      revision: score.baseline.revision!,
      at: score.baseline.at!,
    });
  }
  return m.library_mal_vote_unavailable();
}

function readbackLabel(readback: MalOwnVoteReadback): string {
  if (readback.kind === 'current')
    return m.library_mal_vote_present({ units: readback.units, revision: readback.revision, at: readback.at });
  if (readback.kind === 'cleared') return m.library_mal_vote_cleared();
  if (readback.kind === 'missing') return m.library_mal_vote_none();
  return m.library_mal_vote_unavailable();
}

export function scoreConsentKey(row: MalPreviewRow): string | null {
  const review = row.review;
  const score = review?.score;
  if (!review || !score || !review.target) return null;
  return JSON.stringify([
    row.index,
    review.target,
    score.question.id,
    score.question.revision,
    score.action,
    score.units,
    score.replaceCurrent === true,
    review.version,
  ]);
}
