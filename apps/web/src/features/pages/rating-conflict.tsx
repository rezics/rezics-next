import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { Button } from '@rezics/ui/shadcn/button';
import { useId, useLayoutEffect, useRef } from 'react';
import { audienceLabel, type RecordAudience } from '../../library/record-audience';
import { m } from '../../paraglide/messages.js';
import { voteDisplayNumber, type RatingQuestion } from '../../ratings/question-contract';

type RatingDraft = { units: number | null; audience?: RecordAudience | undefined };
export type RatingConflict = {
  question: RatingQuestion;
  draft: RatingDraft;
  reading: 'idle' | 'loading' | 'failed' | 'changed' | 'ready';
};

/** The same definition owns an open draft and any later decision to save it after a conflict. */
export function ratingDraftKey(question: RatingQuestion) {
  return JSON.stringify([
    question.id,
    question.grain,
    question.revision,
    question.meaning ?? question.canonicalLabel ?? question.label,
    question.scale.min,
    question.scale.max,
    question.scale.displayStep,
    question.lifecycle?.revision,
    question.lifecycle?.state,
  ]);
}

export function RatingConflictView({
  conflict,
  current,
  updatedQuestion,
  locale,
  onRead,
  onKeep,
  onSave,
}: {
  conflict: RatingConflict;
  current: RatingDraft | undefined;
  updatedQuestion?: RatingQuestion;
  locale: string;
  onRead: () => void;
  onKeep: () => void;
  onSave: () => void;
}) {
  const options = { locale: locale as never };
  const { question, draft, reading } = conflict;
  useVisibleRead(conflict, reading === 'idle' ? 0 : null, onRead);
  const busy = reading === 'idle' || reading === 'loading';
  const changed = reading === 'changed';
  const number = voteDisplayNumber(locale, changed && updatedQuestion ? updatedQuestion : question);
  const saved = reading === 'ready' ? current : undefined;
  const differs = saved && (draft.units !== saved.units || draft.audience !== saved.audience);
  const notice = useId();
  const action = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const opener = action.current;
    if (!opener) return;
    const focused = opener.ownerDocument.activeElement;
    if (focused === opener.ownerDocument.body || focused === opener.closest('[role="dialog"]'))
      opener.focus({ preventScroll: true });
  }, []);
  return (
    <div data-slot="rating-conflict" className="min-w-0 space-y-3 text-sm wrap-anywhere" aria-busy={busy}>
      <div id={notice} className="space-y-1" role="status">
        <p className="font-semibold">
          {changed ? m.rating_conflict_changed({}, options) : m.rating_conflict_notice({}, options)}
        </p>
        {changed && updatedQuestion && (
          <p>
            {updatedQuestion.meaning ?? updatedQuestion.canonicalLabel ?? updatedQuestion.label}
            {' · '}
            {m.rating_native_scale({ min: number.min, max: number.max, step: number.step }, options)}
          </p>
        )}
        {!changed && (
          <>
            <p>{question.meaning ?? question.canonicalLabel ?? question.label}</p>
            <p className="tabular-nums" data-slot="rating-conflict-draft">
              {draft.units === null
                ? m.subject_rating_control_original_clear({}, options)
                : m.subject_rating_control_original_save(
                    { score: number.value(draft.units), max: number.max },
                    options,
                  )}
              {draft.audience && <> · {audienceLabel(draft.audience, options)}</>}
            </p>
          </>
        )}
        {differs && draft.units === null && <p>{m.library_my_ratings_confirm_clear_title({}, options)}</p>}
        {reading === 'failed' && <p>{m.subject_rating_control_unavailable({}, options)}</p>}
        {saved && (
          <p className="font-medium tabular-nums" data-slot="rating-conflict-current">
            {saved.units === null
              ? m.subject_rating_control_current_clear({}, options)
              : m.subject_rating_control_current_save({ score: number.value(saved.units), max: number.max }, options)}
            {saved.audience && <> · {audienceLabel(saved.audience, options)}</>}
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          className="ui-control h-auto min-h-11 max-w-full whitespace-normal"
          ref={action}
          aria-describedby={notice}
          disabled={busy}
          focusableWhenDisabled
          variant={saved || changed ? 'outline' : 'default'}
          onClick={changed || saved ? onKeep : onRead}
        >
          {busy
            ? m.subject_rating_control_reading({}, options)
            : changed
              ? m.rating_conflict_review({}, options)
              : saved
                ? m.rating_conflict_keep({}, options)
                : m.rating_conflict_reload({}, options)}
        </Button>
        {differs && (
          <Button
            type="button"
            className="ui-control h-auto min-h-11 max-w-full whitespace-normal"
            aria-describedby={notice}
            onClick={onSave}
          >
            {draft.units === null
              ? m.library_my_ratings_confirm_clear({}, options)
              : draft.audience === 'public'
                ? m.subject_rating_control_save_public({}, options)
                : m.subject_rating_control_save({}, options)}
            {draft.units !== null && ' · ' + number.value(draft.units) + ' / ' + number.max}
          </Button>
        )}
      </div>
    </div>
  );
}
