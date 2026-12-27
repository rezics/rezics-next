import { reviewStatus } from './review-status';
import { ImportDetails, ImportTarget } from './presentation';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { useEffect, useId, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import type { VndbScoreNotice } from './controller';
import type { VndbReviewInput, VndbRow } from './contract';
import { ImportAction, ImportCheck } from '../../features/import-review/controls';

type ScoreReview = Extract<VndbReviewInput, { action: 'score' }>;

function sourceScore(row: VndbRow) {
  return row.fields.score ?? { kind: 'missing' as const, raw: null };
}

function currentVoteLabel(row: VndbRow): string {
  const vote = row.nativeScore.currentVote;
  if (vote.state === 'set') return m.library_vndb_score_current_set({ units: vote.units, revision: vote.revision });
  if (vote.state === 'cleared') return m.library_vndb_score_current_cleared({ revision: vote.revision });
  if (vote.state === 'absent') return m.library_vndb_score_current_absent();
  return m.library_vndb_score_current_unavailable();
}

function sourceIsSupported(row: VndbRow): boolean {
  const value = sourceScore(row);
  return (
    row.kind === 'vn' &&
    value.kind === 'value' &&
    typeof value.value === 'number' &&
    value.scale?.min === 1 &&
    value.scale.max === 10 &&
    value.scale.step === 0.1
  );
}

function sourceText(row: VndbRow): string {
  const value = sourceScore(row);
  if (value.kind === 'missing') return m.library_vndb_value_missing();
  if (value.kind === 'unknown') return m.library_vndb_value_unknown();
  if (value.kind === 'invalid') return m.library_vndb_value_invalid();
  return value.raw ?? String(value.value ?? '');
}

function noticeText(notice: VndbScoreNotice): string {
  if (notice.reason === 'native-score-basis-changed') return m.library_vndb_score_review_notice_basis();
  if (notice.reason === 'native-current-vote-changed') return m.library_vndb_score_review_notice_changed();
  if (notice.reason === 'native-current-vote-unavailable') return m.library_vndb_score_review_notice_vote();
  return m.library_vndb_score_review_notice_question();
}

export function VndbScoreReview({
  row,
  busy,
  scoreNotice,
  targetId,
  onReview,
}: {
  row: VndbRow;
  busy: boolean;
  scoreNotice?: VndbScoreNotice;
  targetId: string | null;
  onReview: (body: ScoreReview) => void;
}) {
  const id = useId();
  const [choice, setChoice] = useState<'vote' | 'clear' | ''>('');
  const [units, setUnits] = useState('');
  const [consent, setConsent] = useState(false);
  const [replace, setReplace] = useState(false);
  const native = row.nativeScore;
  const question = native.question;
  const source = sourceScore(row);
  const sourceSupported = sourceIsSupported(row);
  const supportedMeaning = row.kind === 'vn' && !!question && !!question.meaning?.trim() && question.grain === 'work';
  const previewTarget = row.target?.targetId ?? null;
  const exactCandidate =
    supportedMeaning &&
    sourceSupported &&
    native.exactUnits !== null &&
    Number.isSafeInteger(native.exactUnits) &&
    native.exactUnits >= question.scale.min &&
    native.exactUnits <= question.scale.max &&
    (native.exactUnits - question.scale.min) % question.scale.step === 0
      ? native.exactUnits
      : null;
  const currentSet = native.currentVote.state === 'set';
  const targetMatchesPreview = !!targetId && targetId === previewTarget;
  const voteAvailable =
    targetMatchesPreview &&
    supportedMeaning &&
    native.admission.status === 'conditional' &&
    native.currentVote.state !== 'unavailable';
  const canReview =
    voteAvailable &&
    ((choice === 'vote' && sourceSupported && units !== '' && (!currentSet || replace)) ||
      (choice === 'clear' && currentSet));
  const scoreValue = row.scoreDecision;
  const scoreDecision =
    scoreValue && 'action' in scoreValue && (scoreValue.action === 'vote' || scoreValue.action === 'clear')
      ? scoreValue
      : null;

  useEffect(() => {
    setChoice('');
    setUnits('');
    setConsent(false);
    setReplace(false);
  }, [row.ordinal, targetId, question?.id, question?.revision, native.currentVote]);

  function review() {
    if (!canReview || !question || !targetId) return;
    const selection = choice === 'vote' ? { kind: 'vote' as const, units: Number(units) } : { kind: 'clear' as const };
    setConsent(false);
    setReplace(false);
    onReview({
      ordinal: row.ordinal,
      action: 'score',
      targetId,
      questionId: question.id,
      questionRevision: question.revision,
      selection,
      consent: choice === 'vote' ? 'adopt-native-vote' : 'clear-native-vote',
    });
  }

  const scoreUnitsOptions = question
    ? [
        { value: null, label: m.library_vndb_score_select_units() },
        ...Array.from(
          { length: Math.floor((question.scale.max - question.scale.min) / question.scale.step) + 1 },
          (_, index) => question.scale.min + index * question.scale.step,
        ).map((value) => ({ value: String(value), label: String(value) })),
      ]
    : [];
  return (
    <section
      className="min-w-0 space-y-3 rounded-md border p-3"
      data-vndb-score-review={scoreDecision?.status ?? (scoreNotice?.reviewId ? 'stale' : 'pending')}
    >
      <h4 className="font-medium">
        {targetMatchesPreview ? m.library_vndb_score_title() : m.library_vndb_field_score()}
      </h4>
      {targetMatchesPreview ? (
        <ImportTarget target={targetId} candidate={!row.decision?.targetId && !scoreDecision} />
      ) : null}
      <p className="h-auto break-words text-sm">{m.library_vndb_score_source({ value: sourceText(row) })}</p>
      {source.scale ? (
        <p className="text-sm text-muted-foreground">
          {m.library_vndb_score_scale({ min: source.scale.min, max: source.scale.max, step: source.scale.step })}
        </p>
      ) : null}
      {!targetMatchesPreview ? (
        <p role="status">{m.library_vndb_score_target_unavailable()}</p>
      ) : question ? (
        <div className="space-y-1 text-sm">
          <p className="h-auto break-words font-medium">{m.library_vndb_score_question({ label: question.label })}</p>
          <p className="h-auto break-words">
            {m.library_vndb_score_meaning({ meaning: question.meaning ?? m.library_vndb_score_meaning_unknown() })}
          </p>
          <p className="h-auto break-words text-muted-foreground">
            {m.library_vndb_score_question_basis({
              grain: question.grain,
              min: question.scale.min,
              max: question.scale.max,
              step: question.scale.step,
            })}
          </p>
        </div>
      ) : (
        <p role="status">{m.library_vndb_score_question_unavailable()}</p>
      )}
      {targetMatchesPreview && question ? <p className="h-auto break-words text-sm">{currentVoteLabel(row)}</p> : null}
      {row.kind === 'vn' && source.kind === 'value' && !sourceSupported ? (
        <p className="h-auto break-words text-sm text-muted-foreground">{m.library_vndb_score_source_unsupported()}</p>
      ) : null}
      {source.kind === 'invalid' && source.raw === '0' ? (
        <p className="h-auto break-words text-sm text-muted-foreground">{m.library_vndb_score_zero_clear()}</p>
      ) : null}
      {row.kind !== 'vn' ? <p>{m.library_vndb_score_not_vn()}</p> : null}
      {voteAvailable && sourceSupported && choice !== 'clear' ? (
        <>
          <p className="h-auto break-words text-sm">
            {exactCandidate !== null
              ? m.library_vndb_score_exact_candidate({ units: exactCandidate })
              : m.library_vndb_score_choose_native_units()}
          </p>
          <p className="h-auto break-words text-sm text-muted-foreground">{m.library_vndb_score_apply_ready()}</p>
        </>
      ) : null}
      {scoreDecision ? (
        <div className="space-y-1 rounded-sm bg-muted/40 p-2 text-sm" data-vndb-score-decision={scoreDecision.reviewId}>
          {scoreDecision.targetId !== targetId ? <ImportTarget target={scoreDecision.targetId} /> : null}
          <p role="status">{m.library_vndb_score_reviewed({ status: reviewStatus(scoreDecision.status) })}</p>
          <p>
            {scoreDecision.action === 'vote'
              ? m.library_vndb_score_selected_vote({ units: scoreDecision.units ?? 0 })
              : m.library_vndb_score_selected_clear()}
          </p>
          <ImportDetails>
            <p>{m.library_vndb_score_receipt({ id: scoreDecision.reviewId })}</p>
            <p>{m.library_vndb_target_id({ id: scoreDecision.targetId })}</p>
          </ImportDetails>
        </div>
      ) : null}
      {scoreNotice ? (
        <div role="status" className="space-y-1">
          <p>{noticeText(scoreNotice)}</p>
          {scoreNotice.reviewId ? (
            <p className="h-auto break-words text-sm">{m.library_vndb_score_receipt({ id: scoreNotice.reviewId })}</p>
          ) : null}
        </div>
      ) : null}
      {voteAvailable && (sourceSupported || currentSet) ? (
        <fieldset className="space-y-3" disabled={busy}>
          <legend className="font-medium">{m.library_vndb_score_choose()}</legend>
          <div className="flex flex-wrap gap-2">
            {sourceSupported ? (
              <ImportAction
                type="button"
                variant={choice === 'vote' ? 'default' : 'outline'}
                aria-pressed={choice === 'vote'}
                onClick={() => {
                  setChoice('vote');
                  setUnits('');
                  setConsent(false);
                  setReplace(false);
                }}
              >
                {m.library_vndb_score_use_candidate()}
              </ImportAction>
            ) : null}
            {currentSet ? (
              <ImportAction
                type="button"
                variant={choice === 'clear' ? 'default' : 'outline'}
                aria-pressed={choice === 'clear'}
                onClick={() => {
                  setChoice('clear');
                  setUnits('');
                  setConsent(false);
                  setReplace(false);
                }}
              >
                {m.library_vndb_score_clear()}
              </ImportAction>
            ) : null}
          </div>
          {choice === 'vote' && question ? (
            <Field>
              <FieldLabel id={`${id}-units-label`} htmlFor={`${id}-units`} className="items-center">
                {m.library_vndb_score_units()}
              </FieldLabel>
              <Select<string, false>
                items={scoreUnitsOptions}
                value={units || null}
                onValueChange={(value) => {
                  setUnits(value ?? '');
                  setConsent(false);
                }}
              >
                <SelectTrigger id={`${id}-units`} aria-labelledby={`${id}-units-label`} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>
                  <SelectGroup>
                    {scoreUnitsOptions.map(({ value, label, ...itemProps }) => (
                      <SelectItem key={value ?? ''} value={value} {...itemProps}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
          ) : null}
          {currentSet && choice === 'vote' ? (
            <ImportCheck
              id={`${id}-replace`}
              checked={replace}
              disabled={busy}
              label={m.library_vndb_score_replace_vote()}
              onToggle={(checked) => {
                setReplace(checked);
                setConsent(false);
              }}
            />
          ) : null}
          {choice ? (
            <ImportCheck
              id={`${id}-consent`}
              checked={consent}
              label={
                choice === 'vote'
                  ? m.library_vndb_score_consent_apply_vote()
                  : m.library_vndb_score_consent_apply_clear()
              }
              onToggle={setConsent}
            />
          ) : null}
          <ImportAction type="button" disabled={!canReview || !consent || busy} onClick={review}>
            {m.library_vndb_score_save_review()}
          </ImportAction>
        </fieldset>
      ) : null}
    </section>
  );
}
