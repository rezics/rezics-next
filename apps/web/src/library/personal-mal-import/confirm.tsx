import { IdentifierDetail } from '../../resource-identifier';
import { ImportBatchItem, ImportBatchList } from '../../features/import-review/batch-list';
import { ImportDetails, ImportTarget } from '../personal-list-import/presentation';
import { useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { ImportSourceChecks, ImportSourceEvidence } from '../rich-private-entry/source-confirm';
import type { MalOwnVoteReadback, MalPreviewRow, MalQuestion } from './contract';
import { ImportAction } from '../../features/import-review/controls';
import { malKindLabel, malMatchLabel, malOriginalScoreLabel, malVoteReadKey } from './meaning';
import { MalReviewedLabels } from './labels';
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
  onConfirm: (scoreConsents: Set<string>) => void;
  onConfirmSource: (choice: { privacy?: boolean; timestamps?: boolean }) => void;
}) {
  const [scoreConsents, setScoreConsents] = useState<Set<string>>(() => new Set());
  const ready = rows.filter((row) => row.review);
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
      <h2 className="text-xl font-semibold">{m.library_import_confirm()}</h2>
      <p>{m.library_mal_confirm_help({ count: ready.length })}</p>
      <ImportBatchList>
        {ready.map((row) => {
          const review = row.review!;
          const draft = drafts[row.index];
          const stateSelected = !review.skip && !!draft?.fields.includes('status');
          const fields = review.skip ? [] : stateSelected ? ['status'] : [];
          const score = review.score;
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
          return (
            <ImportBatchItem key={row.index} title={row.title}>
              <p className="text-sm">
                {malKindLabel(row.kind)} · {malMatchLabel(row.match, review.skip)}
              </p>
              <p className="text-sm">
                {m.library_mal_state_effect({
                  effect: review.skip
                    ? m.library_mal_match_skipped()
                    : fields.includes('status')
                      ? (review.state ?? m.library_mal_unsupported_status())
                      : m.library_mal_state_kept(),
                })}
              </p>
              <p className="text-sm">
                {m.library_mal_retained_evidence({
                  fields: row.retained.map((item) => item.field).join(', ') || m.library_mal_none(),
                })}
              </p>
              <div className="space-y-2 rounded-md bg-muted/40 p-3">
                <p className="text-sm">{m.library_mal_source_score({ value: malOriginalScoreLabel(row.score) })}</p>
                {questionText ? (
                  <p className="h-auto text-sm [overflow-wrap:anywhere]">{questionText}</p>
                ) : (
                  <p role="status">{m.library_mal_question_unavailable()}</p>
                )}
                <p className="text-sm">{m.library_mal_current_vote_label({ value: currentVote })}</p>
              </div>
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
              ) : (
                <p className="text-sm">{m.library_mal_score_effect_none()}</p>
              )}
              <ImportTarget target={review.target} />
              <ImportDetails>
                <dl>
                  <IdentifierDetail label={m.library_import_review_reference()} value={review.version} />
                </dl>
              </ImportDetails>
              <MalReviewedLabels review={review.labels} picked={draft?.pickedLabels} />
              <ImportDetails title={m.library_mal_source_evidence_label()}>
                <ImportSourceEvidence preview={row.sourcePreview ?? malSourcePreview(row)} />
              </ImportDetails>
            </ImportBatchItem>
          );
        })}
      </ImportBatchList>
      <p className="text-sm text-muted-foreground">{m.library_mal_not_vote()}</p>
      <ImportSourceChecks
        prefix="mal"
        privacy={confirmPrivacy}
        timestamps={confirmTimestamps}
        disabled={busy}
        onPrivacy={(privacy) => onConfirmSource({ privacy })}
        onTimestamps={(timestamps) => onConfirmSource({ timestamps })}
      />
      <div className="flex flex-wrap gap-3">
        <ImportAction type="button" variant="outline" disabled={busy} onClick={onBack}>
          {m.library_mal_return_review()}
        </ImportAction>
        <ImportAction type="button" disabled={gated} onClick={() => onConfirm(new Set(scoreConsents))} aria-busy={busy}>
          {busy ? m.library_mal_confirming() : m.library_mal_confirm()}
        </ImportAction>
      </div>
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
    if (row.currentScoreVote === null) return m.library_mal_vote_none();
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
